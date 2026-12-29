//! SteamGridDB : recherche de jeux, classement des assets, scraping et téléchargement des artworks
//! (portage de `steamGridDbScraper.js` — chemins principaux : cover/hero/header/logo/icon, covers animées).

use crate::paths::StoragePaths;
use crate::state::{emit_media_progress, AppState};
use crate::util::*;
use base64::Engine;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::AppHandle;

const API_BASE: &str = "https://www.steamgriddb.com/api/v2";
const STEAM_STORE_SEARCH: &str = "https://store.steampowered.com/api/storesearch/";
const STEAM_APP_DETAILS: &str = "https://store.steampowered.com/api/appdetails/";
const STEAMCMD_INFO_API: &str = "https://api.steamcmd.net/v1/info";
const SGDB_DEFAULT_KEY: &str = "6a797914ed13a13d4092b3eaefd86147";
const MAX_DOWNLOAD_BYTES: usize = 96 * 1024 * 1024;
const ARTWORK_KINDS: [&str; 5] = ["cover", "hero", "header", "logo", "icon"];

pub struct MediaJobControl {
    pub cancelled: AtomicBool,
    pub notify: tokio::sync::Notify,
}

impl MediaJobControl {
    fn new() -> Self {
        Self { cancelled: AtomicBool::new(false), notify: tokio::sync::Notify::new() }
    }
    fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        self.notify.notify_waiters();
    }
    fn is_cancelled(&self) -> bool {
        self.cancelled.load(Ordering::SeqCst)
    }
}

static ACTIVE_SCRAPES: once_cell::sync::Lazy<Mutex<HashMap<String, Arc<MediaJobControl>>>> = once_cell::sync::Lazy::new(|| Mutex::new(HashMap::new()));

/// Exécute une opération réseau/IO annulable immédiatement (réveil via Notify, sans attendre le timeout).
async fn cancellable<T>(control: &MediaJobControl, fut: impl std::future::Future<Output = T>) -> Option<T> {
    let notified = control.notify.notified();
    tokio::pin!(notified);
    notified.as_mut().enable();
    if control.is_cancelled() {
        return None;
    }
    tokio::select! {
        biased;
        _ = &mut notified => None,
        result = fut => Some(result),
    }
}

fn endpoint_for(kind: &str) -> Option<&'static str> {
    match kind {
        "cover" | "header" => Some("grids"),
        "hero" => Some("heroes"),
        "logo" => Some("logos"),
        "icon" => Some("icons"),
        _ => None,
    }
}

fn active_api_key(user_key: &str) -> String {
    let k = user_key.trim();
    if k.is_empty() { SGDB_DEFAULT_KEY.to_string() } else { k.to_string() }
}

fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent("WeeegusLauncher/0.5 (Rust)")
        .timeout(std::time::Duration::from_secs(25))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

// ---------------------------------------------------------------------------
// Noms de jeux / score de correspondance
// ---------------------------------------------------------------------------

fn strip_launchable_extension(value: &str) -> String {
    let text = value.trim().trim_matches(|c| c == '"' || c == '\'').to_string();
    if regex::Regex::new(r"(?i)\.(exe|bat|cmd|sh|lnk|url)$").unwrap().is_match(&text) {
        let base = text.rsplit(['/', '\\']).next().unwrap_or(&text);
        return base.rsplit_once('.').map(|(a, _)| a.to_string()).unwrap_or_else(|| base.to_string());
    }
    text
}

/// Équivalent sans dépendance de `ascii()` JavaScript (NFKD sans diacritiques)
/// pour les lettres latines courantes des titres de jeux.
fn ascii_fold(value: &str) -> String {
    value
        .chars()
        .map(|c| match c {
            'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' | 'Ā' | 'Ă' | 'Ą' => 'A',
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => 'a',
            'Æ' => 'A', 'æ' => 'a',
            'Ç' | 'Ć' | 'Č' => 'C', 'ç' | 'ć' | 'č' => 'c',
            'Ð' | 'Ď' => 'D', 'ð' | 'ď' => 'd',
            'È' | 'É' | 'Ê' | 'Ë' | 'Ē' | 'Ĕ' | 'Ė' | 'Ę' | 'Ě' => 'E',
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => 'e',
            'Ğ' | 'Ĝ' | 'Ġ' | 'Ģ' => 'G', 'ğ' | 'ĝ' | 'ġ' | 'ģ' => 'g',
            'Ì' | 'Í' | 'Î' | 'Ï' | 'Ĩ' | 'Ī' | 'Ĭ' | 'Į' | 'İ' => 'I',
            'ì' | 'í' | 'î' | 'ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' | 'ı' => 'i',
            'Ł' => 'L', 'ł' => 'l',
            'Ñ' | 'Ń' | 'Ņ' | 'Ň' => 'N', 'ñ' | 'ń' | 'ņ' | 'ň' => 'n',
            'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' | 'Ø' | 'Ō' | 'Ŏ' | 'Ő' => 'O',
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ŏ' | 'ő' => 'o',
            'Œ' => 'O', 'œ' => 'o',
            'Ŕ' | 'Ř' => 'R', 'ŕ' | 'ř' => 'r',
            'Ś' | 'Ŝ' | 'Ş' | 'Š' => 'S', 'ś' | 'ŝ' | 'ş' | 'š' => 's',
            'ß' => 's',
            'Ţ' | 'Ť' => 'T', 'ţ' | 'ť' => 't',
            'Ù' | 'Ú' | 'Û' | 'Ü' | 'Ũ' | 'Ū' | 'Ŭ' | 'Ů' | 'Ű' | 'Ų' => 'U',
            'ù' | 'ú' | 'û' | 'ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => 'u',
            'Ý' | 'Ŷ' | 'Ÿ' => 'Y', 'ý' | 'ÿ' | 'ŷ' => 'y',
            'Ź' | 'Ż' | 'Ž' => 'Z', 'ź' | 'ż' | 'ž' => 'z',
            other => other,
        })
        .collect()
}

/// Découpe les mots collés (AnnoMutationem → Anno Mutationem, Win64 → Win 64, 1000Days → 1000 Days)
/// sans casser les ordinaux anglais (20th, 1st, 2nd, 3rd), comme la référence V0.4.295.
fn split_compact_words(value: &str) -> String {
    let chars: Vec<char> = value.chars().collect();
    let mut out = String::new();
    for i in 0..chars.len() {
        let c = chars[i];
        if i > 0 {
            let prev = chars[i - 1];
            let mut split = (prev.is_ascii_lowercase() && c.is_ascii_uppercase())
                || (prev.is_ascii_alphabetic() && c.is_ascii_digit());
            if prev.is_ascii_digit() && c.is_ascii_alphabetic() {
                let rest: String = chars[i..].iter().collect::<String>().to_ascii_lowercase();
                let ordinal = ["st", "nd", "rd", "th"].iter().any(|suffix| {
                    rest.starts_with(suffix)
                        && rest[suffix.len()..]
                            .chars()
                            .next()
                            .map(|next| !(next.is_ascii_alphanumeric() || next == '_'))
                            .unwrap_or(true)
                });
                if !ordinal {
                    split = true;
                }
            }
            if split {
                out.push(' ');
            }
        }
        out.push(c);
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn clean_game_display_name(value: &str) -> String {
    let mut text = strip_launchable_extension(value).replace('_', " ");
    let technical = regex::Regex::new(r"(?i)\b(win64|win32|x64|x86|shipping|launcher|binary|binaries|dx11|dx12|vulkan|opengl|game|app|client)\b").unwrap();
    text = technical.replace_all(&text, " ").to_string();
    text = split_compact_words(&text);
    // Deuxième passe après découpage : « Win64 » est devenu « Win 64 », etc.
    let split_technical = regex::Regex::new(r"(?i)\b(?:win\s*64|win\s*32|x\s*64|x\s*86|dx\s*11|dx\s*12|shipping|launcher|binary|binaries|vulkan|opengl)\b").unwrap();
    text = split_technical.replace_all(&text, " ").to_string();
    text.split_whitespace().collect::<Vec<_>>().join(" ").trim_matches(|c: char| c == '-' || c == '.' || c == '_' || c.is_whitespace()).to_string()
}

fn clean_trusted_display_name(value: &str) -> String {
    let text = split_compact_words(&strip_launchable_extension(value).replace('_', " "));
    text.split_whitespace().collect::<Vec<_>>().join(" ").trim_matches(|c: char| c == '-' || c == '.' || c == '_' || c.is_whitespace()).to_string()
}

fn clean_artwork_query_name(value: &str, trusted: bool) -> String {
    let base = if trusted {
        clean_trusted_display_name(value)
    } else {
        clean_game_display_name(value)
    };
    let replaced = regex::Regex::new(r"[_\-.:]+").unwrap().replace_all(&base, " ");
    replaced.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn normalize_game_name(value: &str) -> String {
    let mut text = ascii_fold(&split_compact_words(value)).to_lowercase();
    text = regex::Regex::new(r"[_\-.:]+").unwrap().replace_all(&text, " ").to_string();
    text = regex::Regex::new(r"\b(win64|win32|shipping|launcher|game|app|exe|x64|x86|dx11|dx12|vulkan|opengl)\b")
        .unwrap()
        .replace_all(&text, " ")
        .to_string();
    text = regex::Regex::new(r"[^a-z0-9]+").unwrap().replace_all(&text, " ").to_string();
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn normalized_names_equal(a: &str, b: &str) -> bool {
    let na = normalize_game_name(a);
    let nb = normalize_game_name(b);
    !na.is_empty() && na == nb
}

fn levenshtein_ratio(a: &str, b: &str) -> f64 {
    let left: Vec<char> = a.chars().collect();
    let right: Vec<char> = b.chars().collect();
    let m = left.len();
    let n = right.len();
    if m == 0 && n == 0 {
        return 1.0;
    }
    if m == 0 || n == 0 {
        return 0.0;
    }
    let mut prev: Vec<usize> = (0..=n).collect();
    let mut cur = vec![0usize; n + 1];
    for i in 1..=m {
        cur[0] = i;
        for j in 1..=n {
            let cost = if left[i - 1] == right[j - 1] { 0 } else { 1 };
            cur[j] = (prev[j] + 1).min(cur[j - 1] + 1).min(prev[j - 1] + cost);
        }
        prev.copy_from_slice(&cur);
    }
    1.0 - (prev[n] as f64) / (m.max(n) as f64)
}

pub fn score_game_candidate(query: &str, candidate: &str) -> f64 {
    let q = normalize_game_name(query);
    let c = normalize_game_name(candidate);
    if q.is_empty() || c.is_empty() {
        return 0.0;
    }
    if normalized_names_equal(query, candidate) {
        return 100.0;
    }
    let mut score = levenshtein_ratio(&q, &c) * 70.0;
    let q_tokens: std::collections::HashSet<&str> = q.split_whitespace().collect();
    let c_tokens: std::collections::HashSet<&str> = c.split_whitespace().collect();
    if !q_tokens.is_empty() {
        let matched = q_tokens.iter().filter(|t| c_tokens.contains(**t)).count();
        let overlap = matched as f64 / q_tokens.len().max(1) as f64;
        score += overlap * 25.0;
        if q_tokens.len() == 1 && matched == 1 && q_tokens.iter().next().map(|t| t.len() >= 4).unwrap_or(false) {
            score = score.max(if c == q { 100.0 } else { 78.0 });
        } else if matched == q_tokens.len() && q_tokens.len() >= 2 {
            score = score.max(72.0);
        }
    }
    if c.starts_with(&q) {
        score += 12.0;
    }
    if c.contains(&q) {
        score += 8.0;
    }
    let extra = c_tokens.iter().filter(|t| !q_tokens.contains(**t)).count();
    if !q_tokens.is_empty() && q_tokens.iter().all(|t| c_tokens.contains(*t)) && extra > 0 {
        let penalty = if q_tokens.len() == 1 { (extra as f64 * 2.0).min(8.0) } else { (extra as f64 * 8.0).min(24.0) };
        score -= penalty;
    }
    score
}

fn should_prompt_game_picker(query: &str, ranked: &[Value]) -> bool {
    if ranked.len() <= 1 {
        return false;
    }
    let best = &ranked[0];
    let best_name = get_str(best, "name");
    if normalized_names_equal(query, &best_name) && !ranked.iter().skip(1).take(2).any(|c| normalized_names_equal(query, &get_str(c, "name"))) {
        return false;
    }
    let best_score = get_f64(best, "_score").unwrap_or_else(|| score_game_candidate(query, &best_name));
    let second_score = get_f64(&ranked[1], "_score").unwrap_or_else(|| score_game_candidate(query, &get_str(&ranked[1], "name")));
    let q_norm = normalize_game_name(query);
    let q_tokens: Vec<&str> = q_norm.split_whitespace().collect();
    if q_tokens.len() == 1 && q_tokens[0].len() >= 4 {
        let token = q_tokens[0];
        let broad = ranked.iter().filter(|item| {
            normalize_game_name(&get_str(item, "name")).split_whitespace().any(|t| t == token) && get_f64(item, "_score").unwrap_or(0.0) >= 55.0
        }).count();
        if broad > 1 {
            return true;
        }
    }
    let extra_tokens = normalize_game_name(&best_name).split_whitespace().filter(|t| !q_tokens.contains(t)).count();
    if (q_tokens.len() == 1 || q_tokens.len() == 2) && extra_tokens > 0 {
        return true;
    }
    best_score < 86.0 || (best_score - second_score) < 14.0
}

/// Variantes de recherche (chiffres romains / arabes).
fn artwork_name_variants(value: &str, trusted: bool) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut push = |v: String| {
        let cleaned = clean_artwork_query_name(&v, trusted);
        let cleaned = cleaned.trim().to_string();
        if !cleaned.is_empty() && !out.iter().any(|x| x.eq_ignore_ascii_case(&cleaned)) {
            out.push(cleaned);
        }
    };
    let base = clean_artwork_query_name(value, trusted);
    if base.is_empty() {
        return out;
    }
    push(base.clone());
    // romains -> chiffres
    let romans = [("VIII", "8"), ("VII", "7"), ("III", "3"), ("IV", "4"), ("VI", "6"), ("IX", "9"), ("II", "2"), ("V", "5"), ("X", "10")];
    let mut replaced = base.clone();
    for (r, n) in romans {
        let re = regex::Regex::new(&format!(r"(?i)\b{}\b", r)).unwrap();
        replaced = re.replace_all(&replaced, n).to_string();
    }
    push(replaced);
    // chiffres -> romains (seulement 2..10)
    let nums = [(10, "X"), (9, "IX"), (8, "VIII"), (7, "VII"), (6, "VI"), (5, "V"), (4, "IV"), (3, "III"), (2, "II")];
    let mut replaced2 = base.clone();
    for (n, r) in nums {
        let re = regex::Regex::new(&format!(r"\b{}\b", n)).unwrap();
        replaced2 = re.replace_all(&replaced2, r).to_string();
    }
    push(replaced2);
    out
}

fn path_is_urlish(value: &str) -> bool {
    let raw = value.trim().to_ascii_lowercase();
    let low = raw.replace('/', "\\");
    raw.contains("://")
        || raw.starts_with("msgamelaunch:")
        || raw.starts_with("ms-xbl")
        || raw.starts_with("xbox:")
        || raw.starts_with("steam:")
        || raw.starts_with("heroic:")
        || raw.starts_with("goggalaxy:")
        || raw.starts_with("com.epicgames.launcher:")
        || raw.starts_with("epicgameslauncher:")
        || raw.starts_with("ms-windows-store:")
        || raw.starts_with("shell:")
        || low.starts_with("shell:appsfolder")
}

fn path_parts_for_name_resolution(value: &str) -> Vec<String> {
    let raw = value.trim().trim_matches(|c| c == '"' || c == '\'').to_string();
    if raw.is_empty() || path_is_urlish(&raw) {
        return Vec::new();
    }
    let normalized = raw.replace('/', "\\");
    normalized.split('\\').filter(|part| !part.is_empty()).map(|part| part.to_string()).collect()
}

fn name_compare_key(value: &str) -> String {
    ascii_fold(&clean_artwork_query_name(value, false))
        .to_ascii_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect()
}

fn name_tokens(value: &str) -> Vec<String> {
    ascii_fold(&clean_artwork_query_name(value, false))
        .to_ascii_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|token| !token.is_empty())
        .map(|token| token.to_string())
        .collect()
}

fn names_look_concordant(left: &str, right: &str) -> bool {
    let a = name_compare_key(left);
    let b = name_compare_key(right);
    if a.is_empty() || b.is_empty() {
        return false;
    }
    if a == b {
        return true;
    }
    if a.chars().count() >= 4 && b.chars().count() >= 4 && (a.contains(&b) || b.contains(&a)) {
        return true;
    }
    score_game_candidate(left, right) >= 72.0
}

fn display_name_quality(value: &str) -> i32 {
    let text = clean_game_display_name(value);
    let key = name_compare_key(&text);
    let tokens = name_tokens(&text);
    let mut score = ((tokens.len() as i32) * 5).min(18);
    if text.contains(' ') {
        score += 8;
    }
    if text.chars().any(|c| matches!(c, '-' | ':' | '’' | '\'')) {
        score += 4;
    }
    if regex::Regex::new(r"(?i)\b(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\b").map(|re| re.is_match(&text)).unwrap_or(false) {
        score += 7;
    }
    if key.chars().count() <= 3 {
        score -= 25;
    }
    let raw = value.trim();
    if raw.chars().count() >= 2
        && raw.chars().count() <= 5
        && raw.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit())
    {
        score -= 8;
    }
    score
}

fn is_weak_exe_game_name(value: &str) -> bool {
    let key = name_compare_key(value);
    if key.is_empty() {
        return true;
    }
    const GENERIC: &[&str] = &[
        "game", "launcher", "start", "play", "client", "shipping", "win64", "win32",
        "ssr", "app", "run", "main", "project", "bootstrap", "helper", "unityplayer",
        "ue4game", "ue5game", "explorer", "steam", "epicgameslauncher", "galaxyclient",
        "goggalaxy", "heroic", "xbox", "xboxpcapp", "eadesktop", "ealink", "ubisoftconnect",
        "upc", "battle", "battlenet", "itch", "applicationframehost", "crashreportclient",
        "unins", "unins000", "setup", "install", "installer",
    ];
    key.chars().count() <= 3 || GENERIC.contains(&key.as_str())
}

fn should_prefer_folder_name(primary: &str, folder: &str) -> bool {
    if folder.is_empty() {
        return false;
    }
    if primary.is_empty() || is_weak_exe_game_name(primary) {
        return true;
    }
    let p_key = name_compare_key(primary);
    let f_key = name_compare_key(folder);
    if p_key.is_empty() || f_key.is_empty() {
        return !folder.is_empty() && primary.is_empty();
    }
    if !names_look_concordant(primary, folder) {
        return true;
    }
    // Même nom logique, mais le dossier porte une casse plus lisible
    // (« Hollow Knight » vs exécutable « hollow_knight.exe ») : on garde le dossier.
    if p_key == f_key && folder != primary {
        let folder_has_upper = folder.chars().any(|c| c.is_uppercase());
        let primary_has_upper = primary.chars().any(|c| c.is_uppercase());
        if folder_has_upper && !primary_has_upper {
            return true;
        }
    }
    let p_tokens = name_tokens(primary);
    let f_tokens = name_tokens(folder);
    if p_key != f_key
        && f_key.chars().count() > p_key.chars().count() + 3
        && f_key.contains(&p_key)
        && f_tokens.len() > p_tokens.len()
    {
        return true;
    }
    display_name_quality(folder) >= display_name_quality(primary) + 5
}

/// Remonte le chemin d'un exécutable pour proposer des noms de dossier exploitables
/// (jeux Unreal Engine : .../NomDuJeu/Binaries/Win64/... ; dossiers techniques ignorés).
pub fn game_folder_candidates_from_path(target_path: &str) -> Vec<String> {
    let parts = path_parts_for_name_resolution(target_path);
    if parts.is_empty() {
        return Vec::new();
    }
    let parent_parts: Vec<&String> = parts[..parts.len() - 1].iter().rev().collect();
    const BAD_KEYS: &[&str] = &[
        "bin", "binaries", "win64", "win32", "x64", "x86", "release", "debug", "shipping",
        "content", "windows", "windowsnoeditor", "engine", "plugins", "redist", "redistributables",
        "support", "commonredist", "data", "managed", "extras", "tools", "games", "game", "jeux",
        "library", "libraries", "steam", "steamapps", "common", "steamlibrary", "epicgames",
        "epicgameslauncher", "goggames", "heroic", "oculus", "quest", "metaquest", "vr", "desktop",
        "bureau", "downloads", "download", "telechargements", "documents", "pictures", "images",
        "videos", "music", "musique", "users", "utilisateurs", "public", "default", "defaultuser",
        "onedrive", "appdata", "local", "locallow", "roaming", "temp", "tmp", "windows",
        "programfiles", "programfilesx86", "programdata",
        "mnt", "home", "media", "run", "opt", "srv", "var", "usr", "root", "boot",
        "proc", "sys", "dev", "etc",
    ];
    let user_key = std::env::var("USER")
        .or_else(|_| std::env::var("USERNAME"))
        .map(|v| name_compare_key(&v))
        .unwrap_or_default();
    let mut scored: Vec<(i32, usize, String)> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let roman_re = regex::Regex::new(r"(?i)\b(?:I|II|III|IV|V|VI|VII|VIII|IX|X)\b").unwrap();
    for (depth, raw) in parent_parts.into_iter().take(8).enumerate() {
        let display = clean_game_display_name(raw);
        let key_source = if display.is_empty() { raw.as_str() } else { display.as_str() };
        let key = name_compare_key(key_source);
        if display.is_empty() || key.is_empty() || BAD_KEYS.contains(&key.as_str()) || seen.contains(&key) || key.chars().count() <= 1
            || (!user_key.is_empty() && key == user_key)
        {
            continue;
        }
        seen.insert(key);
        let mut score: i32 = 100 - (depth as i32) * 8;
        if raw.chars().any(|c| c.is_whitespace()) {
            score += 12;
        }
        if raw.chars().any(|c| matches!(c, '-' | ':' | '’' | '\'')) {
            score += 5;
        }
        if raw.contains('_') {
            score -= 4;
        }
        let chars: Vec<char> = raw.chars().collect();
        if chars.windows(2).any(|w| w[0].is_lowercase() && w[1].is_uppercase()) {
            score -= 3;
        }
        if roman_re.is_match(&display) {
            score += 8;
        }
        score += display_name_quality(&display);
        scored.push((score, depth, display));
    }
    scored.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    scored.into_iter().map(|(_, _, display)| display).collect()
}

fn exe_stem_from_path(target_path: &str) -> String {
    let parts = path_parts_for_name_resolution(target_path);
    let Some(last) = parts.last() else { return String::new(); };
    let stem = last.rsplit_once('.').map(|(before, _)| before).unwrap_or(last.as_str());
    clean_game_display_name(stem)
}

/// Détection du nom de jeu à partir du chemin (portage de `initialGameNameFromPath`).
/// Retourne (nom, source) avec source = "FOLDER" | "PROVIDED" | "EXE".
pub fn initial_game_name_from_path(target_path: &str, provided_name: &str) -> (String, &'static str) {
    let trusted = clean_trusted_display_name(provided_name);
    let provided = if trusted.is_empty() { clean_game_display_name(provided_name) } else { trusted };
    let has_provided = !provided.is_empty();
    let stem = exe_stem_from_path(target_path);
    let primary = if !provided.is_empty() { provided.clone() } else { stem.clone() };
    let folders = game_folder_candidates_from_path(target_path);
    let folder = folders.first().cloned().unwrap_or_default();
    if !folder.is_empty() && should_prefer_folder_name(&primary, &folder) {
        return (folder, "FOLDER");
    }
    if !primary.is_empty() {
        return (primary, if has_provided { "PROVIDED" } else { "EXE" });
    }
    (folder.clone(), if folder.is_empty() { "EXE" } else { "FOLDER" })
}

/// Candidats de recherche d'artworks à partir du titre, du chemin et du nom fourni
/// (portage de `artworkSearchCandidates`).
pub fn artwork_search_candidates_for_path(title: &str, target_path: &str, provided_name: &str, name_source: &str) -> Vec<String> {
    let mut candidates: Vec<String> = Vec::new();
    let trusted_priority = ["USER", "PROVIDED", "USER_ARTWORK_SEARCH", "USER_BROWSER"]
        .contains(&name_source.trim().to_ascii_uppercase().as_str());
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut add = |value: &str, out: &mut Vec<String>| {
        for variant in artwork_name_variants(value, trusted_priority) {
            let key = variant.to_lowercase();
            if !variant.is_empty() && !seen.contains(&key) {
                seen.insert(key);
                out.push(variant);
            }
        }
    };
    let title_or_provided = if title.trim().is_empty() { provided_name } else { title };
    let primary_trusted = clean_trusted_display_name(title_or_provided);
    let primary = if trusted_priority {
        if primary_trusted.is_empty() { clean_game_display_name(title_or_provided) } else { primary_trusted }
    } else {
        clean_game_display_name(title_or_provided)
    };
    let stem = exe_stem_from_path(target_path);
    let folders = game_folder_candidates_from_path(target_path);
    let main_folder = folders.first().cloned().unwrap_or_default();
    let user_name_priority = name_source.trim().eq_ignore_ascii_case("USER");
    let prefer_folder = !main_folder.is_empty() && should_prefer_folder_name(&primary, &main_folder);
    if user_name_priority {
        add(&primary, &mut candidates);
        if prefer_folder {
            add(&main_folder, &mut candidates);
        }
    } else if prefer_folder {
        add(&main_folder, &mut candidates);
        add(&primary, &mut candidates);
    } else {
        add(&primary, &mut candidates);
        add(&main_folder, &mut candidates);
    }
    if !stem.is_empty() && !stem.eq_ignore_ascii_case(&primary) {
        add(&stem, &mut candidates);
    }
    for folder in folders.iter().skip(1) {
        add(folder, &mut candidates);
    }
    if candidates.is_empty() {
        let fallback = title.trim().to_string();
        let fallback = if fallback.is_empty() { provided_name.trim().to_string() } else { fallback };
        if !fallback.is_empty() {
            candidates.push(fallback);
        }
    }
    candidates
}

pub fn artwork_search_candidates(title: &str, provided_name: &str, name_source: &str) -> Vec<String> {
    artwork_search_candidates_for_path(title, "", provided_name, name_source)
}

// ---------------------------------------------------------------------------
// API SteamGridDB
// ---------------------------------------------------------------------------

async fn sgdb_get(client: &reqwest::Client, api_key: &str, endpoint: &str) -> Result<Value, String> {
    let url = format!("{}{}", API_BASE, endpoint);
    let response = client
        .get(&url)
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Erreur réseau SteamGridDB : {}", e))?;
    let status = response.status();
    let text = response.text().await.unwrap_or_default();
    let payload: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    if !status.is_success() {
        let msg = payload.pointer("/errors/0/message").map(js_string_or_empty).filter(|s| !s.is_empty())
            .or_else(|| payload.get("message").map(js_string_or_empty).filter(|s| !s.is_empty()))
            .unwrap_or_else(|| format!("Erreur SteamGridDB {}", status.as_u16()));
        return Err(msg);
    }
    if payload.get("success").and_then(|v| v.as_bool()) == Some(false) {
        let msg = payload.pointer("/errors/0/message").map(js_string_or_empty).filter(|s| !s.is_empty())
            .or_else(|| payload.get("message").map(js_string_or_empty).filter(|s| !s.is_empty()))
            .unwrap_or_else(|| "SteamGridDB a refusé la requête.".into());
        return Err(msg);
    }
    Ok(payload.get("data").cloned().unwrap_or(Value::Null))
}

async fn steam_store_search(client: &reqwest::Client, title: &str, limit: usize) -> Vec<Value> {
    let query = clean_artwork_query_name(title, true);
    if query.is_empty() {
        return Vec::new();
    }
    let url = format!("{}?term={}&l=english&cc=US", STEAM_STORE_SEARCH, percent_encoding::utf8_percent_encode(&query, percent_encoding::NON_ALPHANUMERIC));
    let Ok(response) = client.get(&url).send().await else { return Vec::new() };
    let Ok(data) = response.json::<Value>().await else { return Vec::new() };
    data.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default().into_iter().take(limit.max(1)).collect()
}

async fn sgdb_game_from_steam_appid(client: &reqwest::Client, api_key: &str, appid: &str) -> Option<Value> {
    let id = appid.trim();
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let data = sgdb_get(client, api_key, &format!("/games/steam/{}", id)).await.ok()?;
    let game = if let Some(arr) = data.as_array() { arr.first().cloned() } else { Some(data) };
    game.filter(|g| g.get("id").is_some())
}

async fn search_games(client: &reqwest::Client, api_key: &str, name: &str, limit: usize) -> Vec<Value> {
    let query = name.trim();
    if query.is_empty() {
        return Vec::new();
    }
    let mut candidates: Vec<Value> = Vec::new();
    if let Ok(data) = sgdb_get(client, api_key, &format!("/search/autocomplete/{}", percent_encoding::utf8_percent_encode(query, percent_encoding::NON_ALPHANUMERIC))).await {
        if let Some(arr) = data.as_array() {
            for item in arr.iter().filter(|i| i.get("id").is_some()).take(limit.max(1)) {
                candidates.push(item.clone());
            }
        }
    }
    // Enrichissement Steam Store si la meilleure correspondance n'est pas déjà excellente.
    let excl = candidates.first().map(|c| score_game_candidate(query, &get_str(c, "name")) >= 86.0).unwrap_or(false);
    if !excl {
        let store_items = steam_store_search(client, query, 10).await;
        for (index, item) in store_items.iter().enumerate() {
            let appid = get_str(item, "id");
            if appid.is_empty() || !appid.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            let Some(mut mapped) = sgdb_game_from_steam_appid(client, api_key, &appid).await else { continue };
            if let Some(m) = mapped.as_object_mut() {
                m.insert("_steamAppid".into(), json!(appid));
                m.insert("_storeName".into(), json!(get_str(item, "name")));
                m.insert("_storeIndex".into(), json!(index));
            }
            let id = get_str(&mapped, "id");
            if let Some(existing) = candidates.iter_mut().find(|c| get_str(c, "id") == id) {
                if let Some(m) = existing.as_object_mut() {
                    m.insert("_steamAppid".into(), json!(appid));
                    m.insert("_storeName".into(), json!(get_str(item, "name")));
                    m.insert("_storeIndex".into(), json!(index));
                }
            } else {
                candidates.push(mapped);
            }
        }
    }
    candidates
}

fn rank_games(query: &str, candidates: Vec<Value>) -> Vec<Value> {
    let mut scored: Vec<(f64, usize, Value)> = Vec::new();
    for (index, item) in candidates.into_iter().enumerate() {
        let base = score_game_candidate(query, &get_str(&item, "name"));
        let store_name = get_str(&item, "_storeName");
        let store_score = if store_name.is_empty() { 0.0 } else { score_game_candidate(query, &store_name) };
        let boost = if !get_str(&item, "_steamAppid").is_empty() {
            let idx = get_f64(&item, "_storeIndex").unwrap_or(0.0);
            (28.0 - idx * 2.0).max(10.0)
        } else { 0.0 };
        let total = base.max(store_score) + boost;
        if item.get("id").is_some() && total >= 35.0 {
            let mut obj = item;
            if let Some(m) = obj.as_object_mut() {
                m.insert("_score".into(), json!(total));
                m.insert("_index".into(), json!(index));
            }
            scored.push((total, index, obj));
        }
    }
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(a.1.cmp(&b.1)));
    scored.into_iter().map(|(_, _, v)| v).collect()
}

enum ResolvedGame {
    Matched { search_name: String, game: Value },
    NeedsChoice { search_name: String, candidates: Vec<Value> },
    NotFound,
}

async fn resolve_best_game(client: &reqwest::Client, api_key: &str, names: &[String], force_game_id: &str, force_game_name: &str, force_steam_appid: &str) -> ResolvedGame {
    if !force_game_id.trim().is_empty() {
        let mut game = json!({ "id": force_game_id.trim(), "name": if force_game_name.trim().is_empty() { names.first().cloned().unwrap_or_default() } else { force_game_name.trim().to_string() } });
        if let Some(m) = game.as_object_mut() {
            m.insert("_steamAppid".into(), json!(force_steam_appid.trim()));
        }
        return ResolvedGame::Matched { search_name: if force_game_name.trim().is_empty() { names.first().cloned().unwrap_or_default() } else { force_game_name.trim().to_string() }, game };
    }
    for name in names {
        let candidates = search_games(client, api_key, name, 12).await;
        if candidates.is_empty() {
            continue;
        }
        let ranked = rank_games(name, candidates);
        if ranked.is_empty() {
            continue;
        }
        if should_prompt_game_picker(name, &ranked) {
            let list: Vec<Value> = ranked.iter().take(10).map(|item| {
                let types: Vec<Value> = match item.get("types") {
                    Some(Value::Array(a)) if !a.is_empty() => a.clone(),
                    _ => {
                        let steam = get_str(item, "_steamAppid");
                        if steam.is_empty() { vec![] } else { vec![json!("steam")] }
                    }
                };
                let release_date = {
                    let a = get_str(item, "release_date");
                    if a.is_empty() { get_str(item, "releaseDate") } else { a }
                };
                json!({
                    "id": item.get("id").cloned().unwrap_or(Value::Null),
                    "name": get_str(item, "name"),
                    "score": get_f64(item, "_score").unwrap_or(0.0).round().clamp(0.0, 100.0) as i64,
                    "releaseDate": release_date,
                    "types": types,
                    "steamAppid": get_str(item, "_steamAppid"),
                    "storeName": get_str(item, "_storeName")
                })
            }).collect();
            return ResolvedGame::NeedsChoice { search_name: name.clone(), candidates: list };
        }
        return ResolvedGame::Matched { search_name: name.clone(), game: ranked[0].clone() };
    }
    // Repli : jeu absent de SteamGridDB mais présent sur le Steam Store (les artworks
    // officiels Steam pourront être récupérés via l'AppID Steam).
    for name in names {
        if let Some((appid, store_name)) = steam_store_best_match(client, name).await {
            return ResolvedGame::Matched {
                search_name: name.clone(),
                game: json!({
                    "id": "",
                    "name": store_name,
                    "_steamAppid": appid,
                    "steamAppid": appid,
                    "types": ["steam"]
                }),
            };
        }
    }
    ResolvedGame::NotFound
}

async fn steam_appid_for_game(client: &reqwest::Client, game: &Value, forced: &str) -> String {
    let f = forced.trim();
    if !f.is_empty() && f.chars().all(|c| c.is_ascii_digit()) {
        return f.to_string();
    }
    let from_game = {
        let a = get_str(game, "_steamAppid");
        if a.is_empty() {
            let b = get_str(game, "steamAppid");
            if b.is_empty() { get_str(game, "steam_appid") } else { b }
        } else { a }
    };
    if !from_game.is_empty() && from_game.chars().all(|c| c.is_ascii_digit()) {
        return from_game;
    }
    let name = get_str(game, "name");
    if name.is_empty() {
        return String::new();
    }
    steam_store_best_match(client, &name).await.map(|(id, _)| id).unwrap_or_default()
}

/// Meilleure correspondance Steam Store pour un titre (AppID + nom officiel).
async fn steam_store_best_match(client: &reqwest::Client, title: &str) -> Option<(String, String)> {
    let query = clean_artwork_query_name(title, true);
    if query.is_empty() {
        return None;
    }
    let mut ranked = steam_store_search(client, title, 10).await;
    if ranked.is_empty() {
        return None;
    }
    ranked.sort_by(|a, b| score_game_candidate(&query, &get_str(b, "name")).partial_cmp(&score_game_candidate(&query, &get_str(a, "name"))).unwrap_or(std::cmp::Ordering::Equal));
    let best = ranked.first()?;
    let name = get_str(best, "name");
    let id = get_str(best, "id");
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let score = score_game_candidate(&query, &name);
    if score >= 86.0 || normalized_names_equal(&query, &name) {
        Some((id, name))
    } else {
        None
    }
}

// ---------------------------------------------------------------------------
// Assets
// ---------------------------------------------------------------------------

fn value_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(a)) => a.iter().map(|v| js_string_or_empty(v).to_lowercase()).filter(|s| !s.is_empty()).collect(),
        Some(Value::Object(m)) => m.values().map(|v| js_string_or_empty(v).to_lowercase()).filter(|s| !s.is_empty()).collect(),
        Some(Value::String(s)) => s.split(',').map(|p| p.trim().to_lowercase()).filter(|s| !s.is_empty()).collect(),
        _ => Vec::new(),
    }
}

fn asset_types(asset: &Value) -> Vec<String> {
    let mut out = value_list(asset.get("type"));
    out.extend(value_list(asset.get("types")));
    out.extend(value_list(asset.get("tags")));
    out
}

fn asset_is_safe(asset: &Value) -> bool {
    let url = get_str(asset, "url");
    let mime = get_str(asset, "mime").to_lowercase();
    let supported_mime = mime.is_empty() || mime.starts_with("image/") || mime == "video/webm";
    !url.trim().is_empty() && supported_mime && asset.get("nsfw").and_then(|v| v.as_bool()) != Some(true) && asset.get("humor").and_then(|v| v.as_bool()) != Some(true)
}

fn asset_is_animated(asset: &Value) -> bool {
    let mime = get_str(asset, "mime").to_lowercase();
    let types = asset_types(asset);
    let url = get_str(asset, "url");
    asset.get("animated").map(truthy).unwrap_or(false)
        || asset.get("isAnimated").map(truthy).unwrap_or(false)
        || asset.get("is_animated").map(truthy).unwrap_or(false)
        || asset.get("__weegusAnimatedAsset").map(truthy).unwrap_or(false)
        || types.iter().any(|t| t == "animated")
        || mime == "video/webm"
        || url.to_lowercase().split(['?', '#']).next().unwrap_or("").ends_with(".webm")
}

fn ratio_score(width: f64, height: f64, target: f64) -> f64 {
    if !width.is_finite() || !height.is_finite() || width <= 0.0 || height <= 0.0 {
        return 0.0;
    }
    (180.0 - ((width / height - target).abs() * 260.0).round()).max(0.0)
}

fn asset_score(asset: &Value, kind: &str, prefer_animated: bool) -> f64 {
    let dim = asset.get("dimensions");
    let width = get_f64(asset, "width").or_else(|| dim.and_then(|d| get_f64(d, "width"))).unwrap_or(0.0);
    let height = get_f64(asset, "height").or_else(|| dim.and_then(|d| get_f64(d, "height"))).unwrap_or(0.0);
    let score = get_f64(asset, "score").or_else(|| get_f64(asset, "likes")).unwrap_or(0.0);
    let mut total = score.clamp(0.0, 120.0);
    let mime = get_str(asset, "mime").to_lowercase();
    let types = asset_types(asset);
    let animated = asset_is_animated(asset);
    if mime == "image/png" {
        total += if kind == "logo" { 80.0 } else { 18.0 };
    }
    if mime == "image/webp" {
        total += if animated { 42.0 } else { 12.0 };
    }
    if types.iter().any(|t| t == "static") {
        total += if prefer_animated && kind == "cover" { 4.0 } else { 34.0 };
    }
    if prefer_animated && kind == "cover" && animated {
        total += 520.0;
        total += 180.0;
    }
    if get_str(asset, "style") == "alternate" {
        total += 4.0;
    }
    let lang = get_str(asset, "language");
    if lang == "fr" || lang == "en" {
        total += 8.0;
    }
    match kind {
        "cover" => {
            total += ratio_score(width, height, 600.0 / 900.0);
            if width == 600.0 && height == 900.0 { total += 90.0; }
            if width == 342.0 && height == 482.0 { total += 30.0; }
        }
        "hero" => {
            total += ratio_score(width, height, 1920.0 / 620.0);
            if width >= 1600.0 && height >= 500.0 { total += 60.0; }
        }
        "header" => {
            total += ratio_score(width, height, 460.0 / 215.0);
            if (width == 920.0 && height == 430.0) || (width == 460.0 && height == 215.0) { total += 90.0; }
            if width >= 460.0 && height >= 215.0 { total += 34.0; }
        }
        "logo" => {
            if mime == "image/png" { total += 100.0; }
            if width >= 400.0 || height >= 200.0 { total += 30.0; }
        }
        "icon" => {
            total += ratio_score(width, height, 1.0);
            if width >= 128.0 && height >= 128.0 { total += 40.0; }
        }
        _ => {}
    }
    total
}

fn unique_assets(assets: Vec<Value>) -> Vec<Value> {
    let mut seen: Vec<String> = Vec::new();
    let mut out = Vec::new();
    for asset in assets {
        if !asset_is_safe(&asset) {
            continue;
        }
        let id = get_str(&asset, "id");
        let key = if id.is_empty() { format!("url:{}", get_str(&asset, "url")) } else { format!("id:{}", id) };
        if seen.contains(&key) {
            continue;
        }
        seen.push(key);
        out.push(asset);
    }
    out
}

fn ranked_assets(assets: Vec<Value>, kind: &str, prefer_animated: bool) -> Vec<Value> {
    let unique = unique_assets(assets);
    let mut scored: Vec<(f64, usize, Value)> = unique.into_iter().enumerate().map(|(i, a)| (asset_score(&a, kind, prefer_animated), i, a)).collect();
    scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then(a.1.cmp(&b.1)));
    scored.into_iter().map(|(_, _, a)| a).collect()
}

fn endpoint_query(kind: &str, prefer_animated: bool, animated_branch: bool, dims: bool, limit: usize, types: Option<&str>, mimes: Option<&str>) -> String {
    let mut parts: Vec<String> = Vec::new();
    parts.push(format!("limit={}", limit));
    if dims && (kind == "cover" || kind == "header") {
        let d = if kind == "header" { "920x430,460x215" } else { "600x900" };
        parts.push(format!("dimensions={}", d));
    }
    if let Some(t) = types {
        parts.push(format!("types={}", t));
    } else if kind == "cover" && prefer_animated {
        parts.push("types=animated,static".into());
    }
    if let Some(m) = mimes {
        parts.push(format!("mimes={}", m));
    }
    let _ = animated_branch;
    format!("?{}", parts.join("&"))
}

async fn fetch_assets_for_kind(client: &reqwest::Client, api_key: &str, kind: &str, game_id: &str, prefer_animated: bool) -> Result<Value, String> {
    let Some(endpoint) = endpoint_for(kind) else { return Ok(json!({ "assets": [], "animatedCandidates": 0, "animatedLookupTried": false })) };
    if game_id.trim().is_empty() {
        // Jeu résolu uniquement via le Steam Store (absent de SteamGridDB) : pas d'appel SGDB.
        return Ok(json!({ "assets": [], "animatedCandidates": 0, "animatedLookupTried": false }));
    }
    let gid = percent_encoding::utf8_percent_encode(game_id, percent_encoding::NON_ALPHANUMERIC).to_string();
    if kind == "cover" && prefer_animated {
        let mut fallback_safe: Vec<Value> = Vec::new();
        let queries = [
            endpoint_query(kind, true, true, true, 192, Some("animated"), Some("image/webp")),
            endpoint_query(kind, true, true, false, 192, Some("animated"), Some("image/webp")),
            endpoint_query(kind, true, true, true, 192, Some("animated"), None),
            endpoint_query(kind, true, true, false, 192, Some("animated"), None),
        ];
        for q in queries {
            if let Ok(data) = sgdb_get(client, api_key, &format!("/{}/game/{}{}", endpoint, gid, q)).await {
                if let Some(arr) = data.as_array() {
                    let safe: Vec<Value> = arr.iter().filter(|a| asset_is_safe(a)).map(|a| { let mut a = a.clone(); if let Some(m) = a.as_object_mut() { m.insert("__weegusAnimatedAsset".into(), json!(true)); } a }).collect();
                    if !safe.is_empty() {
                        fallback_safe = safe;
                        break;
                    }
                }
            }
        }
        if !fallback_safe.is_empty() {
            let count = fallback_safe.len();
            return Ok(json!({ "assets": fallback_safe, "animatedCandidates": count, "animatedLookupTried": true }));
        }
    }
    let q = endpoint_query(kind, false, false, true, if kind == "cover" { 72 } else { 48 }, None, None);
    let mut assets: Vec<Value> = match sgdb_get(client, api_key, &format!("/{}/game/{}{}", endpoint, gid, q)).await {
        Ok(data) => data.as_array().cloned().unwrap_or_default(),
        Err(e) => {
            if kind == "cover" && prefer_animated {
                Vec::new()
            } else {
                return Err(e);
            }
        }
    };
    if kind == "cover" && !assets.iter().any(asset_is_safe) {
        if let Ok(data) = sgdb_get(client, api_key, &format!("/{}/game/{}{}", endpoint, gid, endpoint_query(kind, false, false, false, 128, None, None))).await {
            if let Some(arr) = data.as_array() {
                assets = arr.clone();
            }
        }
    }
    let animated_count = assets.iter().filter(|a| asset_is_safe(a) && asset_is_animated(a)).count();
    Ok(json!({ "assets": assets, "animatedCandidates": animated_count, "animatedLookupTried": kind == "cover" && prefer_animated }))
}

// ---------------------------------------------------------------------------
// Validation & téléchargement
// ---------------------------------------------------------------------------

fn extension_from_buffer(bytes: &[u8]) -> &'static str {
    if bytes.len() >= 4 && bytes[0] == 0x1a && bytes[1] == 0x45 && bytes[2] == 0xdf && bytes[3] == 0xa3 { return ".webm"; }
    if bytes.len() >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4e && bytes[3] == 0x47 { return ".png"; }
    if bytes.len() >= 6 && bytes[0] == 0x00 && bytes[1] == 0x00 && bytes[2] == 0x01 && bytes[3] == 0x00 { return ".ico"; }
    if bytes.len() >= 3 && bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff { return ".jpg"; }
    if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" { return ".webp"; }
    if bytes.len() >= 6 && (&bytes[..6] == b"GIF87a" || &bytes[..6] == b"GIF89a") { return ".gif"; }
    if bytes.len() >= 2 && bytes[0] == 0x42 && bytes[1] == 0x4d { return ".bmp"; }
    let prefix_len = bytes.len().min(256);
    let text = String::from_utf8_lossy(&bytes[..prefix_len]).trim_start().to_lowercase();
    if text.starts_with("<svg") || (text.starts_with("<?xml") && text.contains("<svg")) { return ".svg"; }
    ""
}

fn image_dimensions_from_buffer(bytes: &[u8]) -> Option<(u32, u32)> {
    let ext = extension_from_buffer(bytes);
    match ext {
        ".png" if bytes.len() >= 24 => {
            let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
            let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
            Some((w, h))
        }
        ".gif" if bytes.len() >= 10 => Some((u16::from_le_bytes([bytes[6], bytes[7]]) as u32, u16::from_le_bytes([bytes[8], bytes[9]]) as u32)),
        ".bmp" if bytes.len() >= 26 => {
            let w = i32::from_le_bytes([bytes[18], bytes[19], bytes[20], bytes[21]]).unsigned_abs();
            let h = i32::from_le_bytes([bytes[22], bytes[23], bytes[24], bytes[25]]).unsigned_abs();
            Some((w, h))
        }
        ".ico" if bytes.len() >= 8 => Some((if bytes[6] == 0 { 256 } else { bytes[6] as u32 }, if bytes[7] == 0 { 256 } else { bytes[7] as u32 })),
        ".jpg" => {
            let mut offset = 2usize;
            while offset + 9 < bytes.len() {
                if bytes[offset] != 0xff {
                    offset += 1;
                    continue;
                }
                let marker = bytes[offset + 1];
                if marker == 0xd8 || marker == 0xd9 {
                    offset += 2;
                    continue;
                }
                if offset + 4 > bytes.len() {
                    break;
                }
                let length = u16::from_be_bytes([bytes[offset + 2], bytes[offset + 3]]) as usize;
                if length < 2 || offset + 2 + length > bytes.len() {
                    break;
                }
                if matches!(marker, 0xc0 | 0xc1 | 0xc2 | 0xc3 | 0xc5 | 0xc6 | 0xc7 | 0xc9 | 0xca | 0xcb | 0xcd | 0xce | 0xcf) {
                    let h = u16::from_be_bytes([bytes[offset + 5], bytes[offset + 6]]) as u32;
                    let w = u16::from_be_bytes([bytes[offset + 7], bytes[offset + 8]]) as u32;
                    return Some((w, h));
                }
                offset += 2 + length;
            }
            None
        }
        ".webp" if bytes.len() >= 30 => {
            let chunk = &bytes[12..16];
            if chunk == b"VP8X" {
                let w = 1 + (bytes[24] as u32 | (bytes[25] as u32) << 8 | (bytes[26] as u32) << 16);
                let h = 1 + (bytes[27] as u32 | (bytes[28] as u32) << 8 | (bytes[29] as u32) << 16);
                Some((w, h))
            } else if chunk == b"VP8 " {
                Some(((u16::from_le_bytes([bytes[26], bytes[27]]) & 0x3fff) as u32, (u16::from_le_bytes([bytes[28], bytes[29]]) & 0x3fff) as u32))
            } else if chunk == b"VP8L" {
                let bits = u32::from_le_bytes([bytes[21], bytes[22], bytes[23], bytes[24]]);
                Some(((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1))
            } else {
                None
            }
        }
        ".svg" => {
            let text = String::from_utf8_lossy(&bytes[..bytes.len().min(8192)]).to_string();
            let viewbox = regex::Regex::new(r#"(?i)viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)"#).unwrap();
            if let Some(c) = viewbox.captures(&text) {
                return Some((c[1].parse::<f64>().unwrap_or(0.0) as u32, c[2].parse::<f64>().unwrap_or(0.0) as u32));
            }
            let w = regex::Regex::new(r#"(?i)\bwidth\s*=\s*["']([\d.]+)"#).unwrap().captures(&text).and_then(|c| c[1].parse::<f64>().ok()).unwrap_or(0.0);
            let h = regex::Regex::new(r#"(?i)\bheight\s*=\s*["']([\d.]+)"#).unwrap().captures(&text).and_then(|c| c[1].parse::<f64>().ok()).unwrap_or(0.0);
            if w > 0.0 && h > 0.0 { Some((w as u32, h as u32)) } else { None }
        }
        _ => None,
    }
}

fn artwork_buffer_looks_valid(kind: &str, bytes: &[u8], asset: &Value) -> bool {
    if bytes.is_empty() {
        return false;
    }
    let ext = extension_from_buffer(bytes);
    if asset_is_animated(asset) {
        if ext == ".webm" {
            return bytes.len() >= 512;
        }
        if ext == ".webp" && !crate::animated_covers::buffer_is_animated_webp_public(bytes) {
            return false;
        }
        if ext == ".png" && !crate::animated_covers::buffer_is_animated_png_public(bytes) {
            return false;
        }
        if ![".gif", ".webp", ".png", ".webm"].contains(&ext) {
            return false;
        }
    }
    if ![".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".ico", ".svg"].contains(&ext) {
        return false;
    }
    if ext == ".webm" {
        return true;
    }
    let Some((w, h)) = image_dimensions_from_buffer(bytes) else { return false };
    if w == 0 || h == 0 {
        return false;
    }
    let (min_w, min_h) = match kind {
        "cover" => (120, 180),
        "hero" => (480, 140),
        "header" => (300, 120),
        "logo" => (32, 16),
        "icon" => (16, 16),
        _ => (8, 8),
    };
    w >= min_w && h >= min_h
}

async fn download_artwork(client: &reqwest::Client, asset: &Value, kind: &str, game_name: &str, cache_dir: &Path) -> Result<PathBuf, String> {
    let url = get_str(asset, "url");
    if url.is_empty() {
        return Err("Asset sans URL.".into());
    }
    if !url.to_ascii_lowercase().starts_with("https://") && !url.to_ascii_lowercase().starts_with("http://") {
        return Err("URL d'asset invalide.".into());
    }
    let response = client
        .get(&url)
        .header("Accept", "video/webm,image/avif,image/webp,image/apng,image/gif,image/*,*/*;q=0.8")
        .send()
        .await
        .map_err(|e| format!("Téléchargement {} impossible : {}", kind, e))?;
    if !response.status().is_success() {
        return Err(format!("Téléchargement {} impossible ({}).", kind, response.status().as_u16()));
    }
    if let Some(len) = response.content_length() {
        if len as usize > MAX_DOWNLOAD_BYTES {
            return Err(format!("{} trop lourd pour le cache Weeegus.", kind));
        }
    }
    let bytes = response.bytes().await.map_err(|e| format!("Téléchargement {} interrompu : {}", kind, e))?;
    if bytes.len() > MAX_DOWNLOAD_BYTES {
        return Err(format!("{} trop lourd pour le cache Weeegus.", kind));
    }
    if !artwork_buffer_looks_valid(kind, &bytes, asset) {
        return Err(format!("Asset SteamGridDB {} invalide, miniature ou réponse non-image.", kind));
    }
    let ext = extension_from_buffer(&bytes);
    let ext = if ext.is_empty() { if asset_is_animated(asset) && kind == "cover" { ".webm" } else { ".png" } } else { ext };
    let slug = slugify(game_name);
    let slug = if slug.is_empty() { "game".to_string() } else { slug.chars().take(64).collect() };
    let output_dir = cache_dir.join("scraped-artworks").join(slug);
    std::fs::create_dir_all(&output_dir).map_err(|e| format!("Dossier artwork impossible : {}", e))?;
    let id = { let i = get_str(asset, "id"); if i.is_empty() { format!("{:x}", now_ms()) } else { i.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect() } };
    let unique = format!("{:08x}", rand::random::<u32>());
    let animated_flag = if kind == "cover" && asset_is_animated(asset) { "animated-" } else { "" };
    let source_tag = if get_str(asset, "source") == "steam_original" { "steam" } else { "sgdb" };
    let output_path = output_dir.join(format!("{}-{}-{}{}-{}{}", kind, source_tag, animated_flag, id, unique, ext));
    std::fs::write(&output_path, &bytes).map_err(|e| format!("Écriture artwork impossible : {}", e))?;
    Ok(output_path)
}

async fn download_best_available(client: &reqwest::Client, assets: Vec<Value>, kind: &str, game_name: &str, cache_dir: &Path, prefer_animated: bool, asset_offset: usize) -> (Value, String, Option<String>) {
    let ranked_base = if prefer_animated {
        ranked_assets(assets.into_iter().filter(asset_is_animated).collect(), kind, true)
    } else {
        ranked_assets(assets, kind, prefer_animated)
    };
    if ranked_base.is_empty() {
        return (Value::Null, String::new(), None);
    }
    let offset = asset_offset % ranked_base.len();
    let ranked: Vec<Value> = ranked_base[offset..].iter().cloned().chain(ranked_base[..offset].iter().cloned()).collect();
    let mut last_error: Option<String> = None;
    for asset in ranked {
        match download_artwork(client, &asset, kind, game_name, cache_dir).await {
            Ok(path) => return (asset, path.to_string_lossy().to_string(), None),
            Err(e) => last_error = Some(e),
        }
    }
    (Value::Null, String::new(), last_error)
}

fn eligible_kinds(existing: &Value, replace_existing: bool, refresh_steam_original: bool) -> Vec<String> {
    let mut kinds = Vec::new();
    for kind in ARTWORK_KINDS {
        let current = get_str(existing, kind);
        let usable = !current.trim().is_empty() && std::fs::metadata(current.trim()).map(|m| m.is_file() && m.len() > 0).unwrap_or(false);
        if !usable || replace_existing || (refresh_steam_original && kind == "cover") {
            kinds.push(kind.to_string());
        }
    }
    kinds
}

// ---------------------------------------------------------------------------
// Artworks officiels Steam (repli quand SteamGridDB n'a aucun média)
// ---------------------------------------------------------------------------

fn steam_original_dimensions(kind: &str, url: &str) -> (f64, f64) {
    let lower = url.split(['?', '#']).next().unwrap_or(url).rsplit('/').next().unwrap_or("").to_lowercase();
    let two_x = lower.contains("_2x");
    match kind {
        "cover" => if two_x || lower.contains("600x900") { (600.0, 900.0) } else { (300.0, 450.0) },
        "hero" => if two_x { (3840.0, 1240.0) } else { (1920.0, 620.0) },
        "header" => if two_x { (920.0, 430.0) } else { (460.0, 215.0) },
        "icon" => (184.0, 184.0),
        _ => (0.0, 0.0),
    }
}

fn steam_original_mime(url: &str) -> &'static str {
    let lower = url.split(['?', '#']).next().unwrap_or(url).to_lowercase();
    if lower.ends_with(".png") { "image/png" }
    else if lower.ends_with(".ico") { "image/x-icon" }
    else if lower.ends_with(".webp") { "image/webp" }
    else if lower.ends_with(".svg") { "image/svg+xml" }
    else { "image/jpeg" }
}

fn push_steam_asset(map: &mut HashMap<String, Vec<Value>>, seen: &mut HashMap<String, Vec<String>>, kind: &str, appid: &str, url: &str, origin: &str) {
    if !ARTWORK_KINDS.contains(&kind) {
        return;
    }
    let clean = url.trim().replace("&amp;", "&");
    let lower = clean.to_lowercase();
    if !lower.starts_with("https://") || !lower.contains(".steamstatic.com/") {
        return;
    }
    let urls = seen.entry(kind.to_string()).or_default();
    if urls.iter().any(|u| u == &clean) {
        return;
    }
    urls.push(clean.clone());
    let (width, height) = steam_original_dimensions(kind, &clean);
    let digest = format!("{:08x}", crc32fast::hash(clean.as_bytes()));
    map.entry(kind.to_string()).or_default().push(json!({
        "id": format!("steam-original-{}-{}-{}-{}", appid, kind, origin, digest),
        "kind": kind,
        "url": clean,
        "source": "steam_original",
        "origin": origin,
        "mime": steam_original_mime(&clean),
        "type": "static",
        "width": width,
        "height": height,
        "score": if origin == "legacy" { 0 } else { 50 },
        "animated": false,
        "nsfw": false,
        "humor": false
    }));
}

/// Valeurs d'un nœud Steam (`{ "english": "hash/fichier.jpg" }` ou chaîne) : langues préférées d'abord.
fn ordered_steam_lang_paths(value: &Value) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut push = |raw: &str| {
        let text = raw.trim();
        if !text.is_empty() && !out.iter().any(|v| v == text) {
            out.push(text.to_string());
        }
    };
    match value {
        Value::String(s) => push(s),
        Value::Object(map) => {
            for lang in ["french", "english", "schinese", "tchinese", "german", "spanish", "brazilian"] {
                if let Some(Value::String(s)) = map.get(lang) {
                    push(s);
                }
            }
            for item in map.values() {
                if let Value::String(s) = item {
                    push(s);
                }
            }
        }
        _ => {}
    }
    out
}

fn steam_store_item_url(appid: &str, relative: &str) -> String {
    let clean = relative.trim();
    if clean.starts_with("https://") {
        clean.to_string()
    } else {
        format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/{}", appid, clean.trim_start_matches('/'))
    }
}

/// Extrait les artworks officiels du payload `api.steamcmd.net/v1/info/{appid}`
/// (`common.library_assets_full` : capsule/cover, hero, header, logo + header_image + icônes).
pub(crate) fn collect_steamcmd_assets(payload: &Value, appid: &str, map: &mut HashMap<String, Vec<Value>>, seen: &mut HashMap<String, Vec<String>>) {
    let data = payload.get("data").unwrap_or(payload);
    let app_owned = data.get(appid).cloned().or_else(|| payload.get(appid).cloned());
    let fallback = payload.clone();
    let app = app_owned.as_ref().unwrap_or(&fallback);
    let Some(common) = app.get("common") else { return };
    if let Some(full) = common.get("library_assets_full") {
        let mappings: [(&str, &[&str]); 4] = [
            ("cover", &["library_capsule", "library_600x900"]),
            ("hero", &["library_hero"]),
            ("header", &["library_header"]),
            ("logo", &["library_logo"]),
        ];
        for (kind, keys) in mappings {
            for key in keys {
                let Some(node) = full.get(*key) else { continue };
                if let Some(text) = node.as_str() {
                    push_steam_asset(map, seen, kind, appid, &steam_store_item_url(appid, text), "steamcmd");
                    continue;
                }
                for variant in ["image2x", "image"] {
                    if let Some(value) = node.get(variant) {
                        for rel in ordered_steam_lang_paths(value) {
                            let url = steam_store_item_url(appid, &rel);
                            push_steam_asset(map, seen, kind, appid, &url, &format!("steamcmd-{}-{}", key, variant));
                        }
                    }
                }
            }
        }
    }
    if let Some(header) = common.get("header_image") {
        for rel in ordered_steam_lang_paths(header) {
            let url = steam_store_item_url(appid, &rel);
            push_steam_asset(map, seen, "header", appid, &url, "steamcmd-header-image");
        }
    }
    if let Some(hash) = common.get("clienticon").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
        let url = format!("https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/{}/{}.ico", appid, hash);
        push_steam_asset(map, seen, "icon", appid, &url, "steamcmd-clienticon");
    }
    if let Some(hash) = common.get("icon").and_then(|v| v.as_str()).map(str::trim).filter(|s| !s.is_empty()) {
        let url = format!("https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/{}/{}.jpg", appid, hash);
        push_steam_asset(map, seen, "icon", appid, &url, "steamcmd-icon");
    }
}

/// Extrait header + arrière-plan (hero) du payload `store.steampowered.com/api/appdetails`.
pub(crate) fn collect_appdetails_assets(payload: &Value, appid: &str, map: &mut HashMap<String, Vec<Value>>, seen: &mut HashMap<String, Vec<String>>) {
    let Some(data) = payload.get(appid).and_then(|v| v.get("data")) else { return };
    for (field, kind) in [("header_image", "header"), ("background_raw", "hero"), ("background", "hero"), ("capsule_imagev5", "header")] {
        if let Some(url) = data.get(field).and_then(|v| v.as_str()) {
            push_steam_asset(map, seen, kind, appid, url, &format!("appdetails-{}", field));
        }
    }
}

fn steam_original_file_names(kind: &str) -> &'static [&'static str] {
    match kind {
        "cover" => &[
            "library_capsule_2x.jpg", "library_capsule.jpg", "library_600x900_2x.jpg", "library_600x900.jpg",
            "library_capsule_2x.png", "library_capsule.png", "library_600x900_2x.png", "library_600x900.png",
        ],
        "hero" => &["library_hero_2x.jpg", "library_hero.jpg", "library_hero_2x.png", "library_hero.png"],
        "header" => &[
            "library_header_2x.jpg", "library_header.jpg", "library_header_2x.png", "library_header.png",
            "header_2x.jpg", "header.jpg", "header_2x.png", "header.png",
            "capsule_616x353_2x.jpg", "capsule_616x353.jpg",
        ],
        "logo" => &["library_logo_2x.png", "library_logo.png", "logo_2x.png", "logo.png", "library_logo_2x.svg", "library_logo.svg", "logo_2x.svg", "logo.svg"],
        "icon" => &["clienticon.ico", "icon.ico", "clienticon.png", "icon.png"],
        _ => &[],
    }
}

/// Chemins historiques sans hash (CDN Steam) : dernier recours pour les jeux anciens ou
/// dont les assets ne sont pas exposés par l'API SteamCMD.
fn add_legacy_steam_assets(appid: &str, map: &mut HashMap<String, Vec<Value>>, seen: &mut HashMap<String, Vec<String>>) {
    for kind in ARTWORK_KINDS {
        for name in steam_original_file_names(kind) {
            let shared = format!("https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{}/{}", appid, name);
            push_steam_asset(map, seen, kind, appid, &shared, "legacy");
            let cdn = format!("https://cdn.cloudflare.steamstatic.com/steam/apps/{}/{}", appid, name);
            push_steam_asset(map, seen, kind, appid, &cdn, "legacy");
        }
    }
}

/// Découvre les artworks officiels Steam d'un AppID : API SteamCMD + appdetails + chemins historiques.
pub(crate) async fn discover_steam_official_assets(client: &reqwest::Client, appid: &str) -> HashMap<String, Vec<Value>> {
    let id = appid.trim();
    let mut map: HashMap<String, Vec<Value>> = HashMap::new();
    let mut seen: HashMap<String, Vec<String>> = HashMap::new();
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return map;
    }
    let details_url = format!("{}?appids={}&l=english&cc=US", STEAM_APP_DETAILS, id);
    let steamcmd_url = format!("{}/{}", STEAMCMD_INFO_API, id);
    let details_fut = async {
        let resp = client.get(&details_url).send().await.ok()?;
        if !resp.status().is_success() { return None; }
        resp.json::<Value>().await.ok()
    };
    let steamcmd_fut = async {
        let resp = client.get(&steamcmd_url).send().await.ok()?;
        if !resp.status().is_success() { return None; }
        resp.json::<Value>().await.ok()
    };
    let (details, steamcmd) = tokio::join!(details_fut, steamcmd_fut);
    if let Some(payload) = steamcmd {
        collect_steamcmd_assets(&payload, id, &mut map, &mut seen);
    }
    if let Some(payload) = details {
        collect_appdetails_assets(&payload, id, &mut map, &mut seen);
    }
    add_legacy_steam_assets(id, &mut map, &mut seen);
    map
}

// ---------------------------------------------------------------------------
// API publique (handlers)
// ---------------------------------------------------------------------------

pub async fn scrape_steamgriddb(state: &Arc<AppState>, payload: Value) -> Result<Value, String> {
    let api_key = {
        let _g = state.data_lock.lock().unwrap();
        let user = state.data.load().ok().and_then(|d| d.pointer("/settings/artworks/steamgriddbApiKey").map(js_string_or_empty)).unwrap_or_default();
        active_api_key(&user)
    };
    let title = get_str(&payload, "title");
    let target_path = get_str(&payload, "targetPath");
    let provided_name = get_str(&payload, "providedName");
    let name_source = get_str(&payload, "nameSource");
    let game_id = get_str(&payload, "gameId");
    let game_name = get_str(&payload, "gameName");
    let steam_appid = {
        let a = get_str(&payload, "steamAppid");
        if a.is_empty() { get_str(&payload, "steamAppId") } else { a }
    };
    let existing = payload.get("existingArtworks").cloned().unwrap_or_else(|| json!({}));
    let replace_existing = payload.get("replaceExisting").map(truthy).unwrap_or(false);
    let refresh_steam = payload.get("refreshSteamOriginalExisting").map(truthy).unwrap_or(false);
    let prefer_animated = payload.get("preferAnimatedCovers").map(truthy).unwrap_or(false);
    let asset_offset = get_f64(&payload, "assetOffset").unwrap_or(0.0).max(0.0) as usize;
    let kinds = match payload.get("kinds").and_then(|v| v.as_array()) {
        Some(arr) if !arr.is_empty() => arr.iter().map(js_string_or_empty).filter(|k| ARTWORK_KINDS.contains(&k.as_str())).collect::<Vec<_>>(),
        _ => eligible_kinds(&existing, replace_existing, refresh_steam),
    };
    let clean_title = if title.trim().is_empty() { provided_name.trim().to_string() } else { title.trim().to_string() };
    if clean_title.is_empty() && target_path.trim().is_empty() && provided_name.trim().is_empty() && game_name.trim().is_empty() {
        return Ok(json!({ "ok": false, "error": "Error: Nom du jeu obligatoire pour le scraping." }));
    }
    if kinds.is_empty() {
        return Ok(json!({ "ok": true, "title": clean_title, "game": null, "assignments": {}, "skippedKinds": ARTWORK_KINDS, "message": "Tous les slots sont déjà remplis." }));
    }
    let names: Vec<String> = match payload.get("searchCandidates").and_then(|v| v.as_array()) {
        Some(arr) if !arr.is_empty() => arr.iter().flat_map(|c| artwork_name_variants(&js_string_or_empty(c), true)).collect(),
        _ => artwork_search_candidates(if clean_title.is_empty() { &game_name } else { &clean_title }, &provided_name, &name_source),
    };
    let client = http_client();
    let resolved = resolve_best_game(&client, &api_key, &names, &game_id, if game_name.is_empty() { &clean_title } else { &game_name }, &steam_appid).await;
    let (search_name, game) = match resolved {
        ResolvedGame::NeedsChoice { search_name, candidates } => {
            return Ok(json!({ "ok": false, "needsChoice": true, "searchName": search_name, "candidates": candidates, "searchCandidates": names }));
        }
        ResolvedGame::Matched { search_name, game } => (search_name, game),
        ResolvedGame::NotFound => {
            return Ok(json!({ "ok": false, "error": format!("Error: Aucun jeu trouvé sur SteamGridDB pour “{}”.", names.first().cloned().unwrap_or_else(|| clean_title.clone())) }));
        }
    };
    let official_name = {
        let n = get_str(&game, "name");
        if !n.is_empty() { n } else if !game_name.is_empty() { game_name.clone() } else if !clean_title.is_empty() { clean_title.clone() } else { search_name.clone() }
    };
    let mut resolved_steam_appid = steam_appid_for_game(&client, &game, &steam_appid).await;
    if resolved_steam_appid.is_empty() && !search_name.trim().is_empty() {
        if let Some((id, _)) = steam_store_best_match(&client, &search_name).await {
            resolved_steam_appid = id;
        }
    }
    let sgdb_game_id = get_str(&game, "id");

    let mut assignments = Map::new();
    let mut sources = Map::new();
    let mut candidates = Map::new();
    let mut errors = Map::new();
    let cache_dir = state.paths.cache_dir.clone();

    for kind in &kinds {
        let result: Result<(), String> = async {
            if kind == "cover" && prefer_animated {
                let fetched = fetch_assets_for_kind(&client, &api_key, kind, &sgdb_game_id, true).await.unwrap_or_else(|_| json!({ "assets": [] }));
                let safe: Vec<Value> = fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default().into_iter().filter(asset_is_safe).collect();
                candidates.insert(kind.clone(), json!(safe.len()));
                sources.insert("animatedCoverCandidates".into(), json!(get_f64(&fetched, "animatedCandidates").unwrap_or(0.0) as i64));
                sources.insert("animatedCoverLookupTried".into(), json!(fetched.get("animatedLookupTried").map(truthy).unwrap_or(true)));
                let animated_assets: Vec<Value> = safe.iter().filter(|a| asset_is_animated(a)).cloned().collect();
                let had_animated = !animated_assets.is_empty();
                if had_animated {
                    let (asset, path, err) = download_best_available(&client, animated_assets, "cover", &official_name, &cache_dir, true, asset_offset).await;
                    if !path.is_empty() {
                        assignments.insert("cover".into(), json!(path));
                        sources.insert("cover".into(), json!("steamgriddb"));
                        sources.insert("animatedCoverSelected".into(), json!(true));
                        let controllable = crate::animated_covers::is_animated_cover_path(&path);
                        sources.insert("animatedCoverControllable".into(), json!(controllable));
                        return Ok(());
                    }
                    sources.insert("animatedCoverDownloadFailed".into(), json!(true));
                    if let Some(e) = err {
                        errors.insert("animatedCover".into(), json!(e));
                    }
                }
                let mut static_assets: Vec<Value> = safe.iter().filter(|a| !asset_is_animated(a)).cloned().collect();
                if static_assets.is_empty() || had_animated {
                    if let Ok(static_fetched) = fetch_assets_for_kind(&client, &api_key, kind, &sgdb_game_id, false).await {
                        static_assets = static_fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default().into_iter().filter(|a| asset_is_safe(a) && !asset_is_animated(a)).collect();
                        let prev = get_f64(&Value::Object(candidates.clone()), kind).unwrap_or(0.0) as usize;
                        candidates.insert(kind.clone(), json!(prev.max(static_assets.len())));
                    }
                }
                let (_, path, err) = download_best_available(&client, static_assets, kind, &official_name, &cache_dir, false, asset_offset).await;
                if !path.is_empty() {
                    assignments.insert(kind.clone(), json!(path));
                    sources.insert(kind.clone(), json!("steamgriddb"));
                    sources.insert("animatedCoverFallbackStatic".into(), json!(true));
                    return Ok(());
                }
                if let Some(e) = err {
                    errors.insert("coverStaticFallback".into(), json!(e));
                }
                return Ok(());
            }
            let fetched = fetch_assets_for_kind(&client, &api_key, kind, &sgdb_game_id, false).await?;
            let assets: Vec<Value> = fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            let safe_count = assets.iter().filter(|a| asset_is_safe(a)).count();
            candidates.insert(kind.clone(), json!(safe_count));
            let (_, path, err) = download_best_available(&client, assets, kind, &official_name, &cache_dir, false, asset_offset).await;
            if !path.is_empty() {
                assignments.insert(kind.clone(), json!(path));
                sources.insert(kind.clone(), json!("steamgriddb"));
                return Ok(());
            }
            if let Some(e) = err {
                errors.insert(kind.clone(), json!(e));
            }
            Ok(())
        }.await;
        if let Err(e) = result {
            errors.insert(kind.clone(), json!(e));
        }
    }

    // Repli « artworks officiels Steam » : quand SteamGridDB ne fournit aucun média
    // (ex. Aim Assault : fiche SGDB existante mais 0 grid/hero/logo/icon), on récupère
    // les assets officiels du Steam Store via l'AppID Steam.
    let missing: Vec<String> = kinds.iter().filter(|k| !assignments.contains_key(*k)).cloned().collect();
    if !missing.is_empty() && !resolved_steam_appid.is_empty() {
        let official = discover_steam_official_assets(&client, &resolved_steam_appid).await;
        for kind in &missing {
            let assets = official.get(kind).cloned().unwrap_or_default();
            if assets.is_empty() {
                continue;
            }
            let count = assets.iter().filter(|a| asset_is_safe(a)).count();
            let previous = get_f64(&Value::Object(candidates.clone()), kind).unwrap_or(0.0) as usize;
            candidates.insert(kind.clone(), json!(previous.max(count)));
            let (_, path, err) = download_best_available(&client, assets, kind, &official_name, &cache_dir, false, asset_offset).await;
            if !path.is_empty() {
                assignments.insert(kind.clone(), json!(path));
                sources.insert(kind.clone(), json!("steam_original"));
                errors.remove(kind);
                if kind == "cover" {
                    errors.remove("coverStaticFallback");
                }
            } else if let Some(e) = err {
                errors.entry(kind.clone()).or_insert(json!(e));
            }
        }
    }

    let skipped: Vec<String> = ARTWORK_KINDS.iter().filter(|k| !kinds.contains(&k.to_string())).map(|k| k.to_string()).collect();
    let release_date = { let d = get_str(&game, "release_date"); if d.is_empty() { get_str(&game, "releaseDate") } else { d } };
    Ok(json!({
        "ok": true,
        "title": clean_title,
        "usedSearchName": search_name,
        "searchedNames": names,
        "game": {
            "id": sgdb_game_id,
            "name": official_name,
            "releaseDate": release_date,
            "steamAppid": resolved_steam_appid
        },
        "assignments": Value::Object(assignments),
        "sources": Value::Object(sources.clone()),
        "candidates": Value::Object(candidates),
        "errors": Value::Object(errors),
        "skippedKinds": skipped,
        "replaceExisting": replace_existing,
        "refreshSteamOriginalExisting": refresh_steam,
        "preferAnimatedCovers": prefer_animated,
        "animatedCoverSelected": sources.get("animatedCoverSelected").map(truthy).unwrap_or(false),
        "animatedCoverCandidates": sources.get("animatedCoverCandidates").map(truthy).unwrap_or(false),
        "animatedCoverLookupTried": sources.get("animatedCoverLookupTried").map(truthy).unwrap_or(false),
        "animatedCoverDownloadFailed": sources.get("animatedCoverDownloadFailed").map(truthy).unwrap_or(false),
        "animatedCoverControllable": sources.get("animatedCoverControllable").map(truthy).unwrap_or(false),
        "animatedCoverFallbackStatic": sources.get("animatedCoverFallbackStatic").map(truthy).unwrap_or(false),
        "assetOffset": asset_offset
    }))
}

pub async fn browse_steamgriddb(state: &Arc<AppState>, payload: Value) -> Result<Value, String> {
    let api_key = {
        let _g = state.data_lock.lock().unwrap();
        let user = state.data.load().ok().and_then(|d| d.pointer("/settings/artworks/steamgriddbApiKey").map(js_string_or_empty)).unwrap_or_default();
        active_api_key(&user)
    };
    let kind = {
        let k = get_str(&payload, "kind").to_lowercase();
        if ARTWORK_KINDS.contains(&k.as_str()) { k } else { "cover".to_string() }
    };
    let clean_title = {
        let t = get_str(&payload, "title");
        if t.trim().is_empty() { get_str(&payload, "providedName") } else { t.trim().to_string() }
    };
    let target_path = get_str(&payload, "targetPath");
    let provided_name = get_str(&payload, "providedName");
    let name_source = get_str(&payload, "nameSource");
    let game_id = get_str(&payload, "gameId");
    let game_name = get_str(&payload, "gameName");
    let steam_appid = {
        let a = get_str(&payload, "steamAppid");
        if a.is_empty() { get_str(&payload, "steamAppId") } else { a }
    };
    let offset = get_f64(&payload, "offset").unwrap_or(0.0).max(0.0) as usize;
    let limit = get_f64(&payload, "limit").unwrap_or(6.0).clamp(1.0, 12.0) as usize;
    let prefer_animated = payload.get("preferAnimatedCovers").map(truthy).unwrap_or(false);
    let names: Vec<String> = match payload.get("searchCandidates").and_then(|v| v.as_array()) {
        Some(arr) if !arr.is_empty() => arr.iter().flat_map(|c| artwork_name_variants(&js_string_or_empty(c), true)).collect(),
        _ => artwork_search_candidates(if clean_title.is_empty() { &game_name } else { &clean_title }, &provided_name, &name_source),
    };
    let client = http_client();
    let resolved = resolve_best_game(&client, &api_key, &names, &game_id, if game_name.is_empty() { &clean_title } else { &game_name }, &steam_appid).await;
    let (search_name, game) = match resolved {
        ResolvedGame::NeedsChoice { search_name, candidates } => {
            return Ok(json!({ "ok": false, "needsChoice": true, "kind": kind, "searchName": search_name, "candidates": candidates, "searchCandidates": names }));
        }
        ResolvedGame::Matched { search_name, game } => (search_name, game),
        ResolvedGame::NotFound => {
            return Ok(json!({ "ok": false, "error": format!("Error: Aucun jeu trouvé sur SteamGridDB pour “{}”.", names.first().cloned().unwrap_or_else(|| clean_title.clone())) }));
        }
    };
    let official_name = {
        let n = get_str(&game, "name");
        if !n.is_empty() { n } else { clean_title.clone() }
    };
    let sgdb_game_id = get_str(&game, "id");
    let mut resolved_steam_appid = steam_appid_for_game(&client, &game, &steam_appid).await;
    if resolved_steam_appid.is_empty() && !search_name.trim().is_empty() {
        if let Some((id, _)) = steam_store_best_match(&client, &search_name).await {
            resolved_steam_appid = id;
        }
    }
    let mut all_assets: Vec<Value> = Vec::new();
    if kind == "cover" && prefer_animated {
        if let Ok(fetched) = fetch_assets_for_kind(&client, &api_key, &kind, &sgdb_game_id, true).await {
            let anim: Vec<Value> = fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default().into_iter().filter(|a| asset_is_safe(a) && asset_is_animated(a)).collect();
            all_assets.extend(anim);
        }
    }
    if let Ok(fetched) = fetch_assets_for_kind(&client, &api_key, &kind, &sgdb_game_id, false).await {
        all_assets.extend(fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default());
    }
    // Artworks officiels Steam ajoutés après les créations SteamGridDB (comme dans la
    // version Windows/Electron : « View Original Steam Assets »).
    let sgdb_ranked = ranked_assets(all_assets, &kind, prefer_animated);
    let official_ranked = if resolved_steam_appid.is_empty() {
        Vec::new()
    } else {
        let official = discover_steam_official_assets(&client, &resolved_steam_appid).await;
        ranked_assets(official.get(&kind).cloned().unwrap_or_default(), &kind, false)
    };
    let ranked = unique_assets(sgdb_ranked.into_iter().chain(official_ranked).collect());
    let total = ranked.len();
    let start = offset.min(total);
    let cache_dir = state.paths.cache_dir.clone();
    let mut results: Vec<Value> = Vec::new();
    let mut errors: Vec<String> = Vec::new();
    // Certains chemins officiels historiques n'existent pas (404) : on continue au-delà de la
    // première page jusqu'à obtenir `limit` résultats valides (ou épuiser un nombre d'essais borné).
    let max_attempts = (limit * 4).max(limit);
    let mut cursor = start;
    let mut attempts = 0usize;
    while cursor < total && results.len() < limit && attempts < max_attempts {
        let asset = &ranked[cursor];
        cursor += 1;
        attempts += 1;
        match download_artwork(&client, asset, &kind, &official_name, &cache_dir).await {
            Ok(path) => {
                let dim = asset.get("dimensions");
                let source = if get_str(asset, "source") == "steam_original" { "steam_original" } else { "steamgriddb" };
                results.push(json!({
                    "path": path.to_string_lossy(),
                    "assetId": get_str(asset, "id"),
                    "source": source,
                    "url": get_str(asset, "url"),
                    "mime": get_str(asset, "mime"),
                    "width": get_f64(asset, "width").or_else(|| dim.and_then(|d| get_f64(d, "width"))).unwrap_or(0.0),
                    "height": get_f64(asset, "height").or_else(|| dim.and_then(|d| get_f64(d, "height"))).unwrap_or(0.0),
                    "animated": asset_is_animated(asset)
                }));
            }
            Err(e) => errors.push(e),
        }
    }
    let end = cursor;
    let release_date = { let d = get_str(&game, "release_date"); if d.is_empty() { get_str(&game, "releaseDate") } else { d } };
    Ok(json!({
        "ok": true,
        "kind": kind,
        "game": {
            "id": sgdb_game_id,
            "name": official_name,
            "releaseDate": release_date,
            "steamAppid": resolved_steam_appid
        },
        "usedSearchName": search_name,
        "searchedNames": names,
        "offset": start,
        "loadedUntil": end,
        "batchSize": end - start,
        "total": total,
        "hasMore": end < total,
        "results": results,
        "errors": errors,
        "preferAnimatedCovers": prefer_animated
    }))
}

/// Scraping en lot pour les sources (bouton « Médias » par boutique).
pub async fn scrape_all_media(app: &AppHandle, state: &Arc<AppState>, store_id: &str, options: Value) -> Result<Value, String> {
    let api_key = {
        let key = get_str(&options, "apiKey");
        if !key.is_empty() {
            key
        } else {
            let _g = state.data_lock.lock().unwrap();
            state.data.load().ok().and_then(|d| d.pointer("/settings/artworks/steamgriddbApiKey").map(js_string_or_empty)).unwrap_or_default()
        }
    };
    let key = active_api_key(&api_key);
    let keep_existing = options.get("keepExistingCovers").map(truthy).unwrap_or(true);
    let prefer_animated = options.get("preferAnimatedCovers").map(truthy).unwrap_or(false);
    let game_keys: Vec<String> = options.get("gameKeys").and_then(|v| v.as_array()).map(|a| a.iter().map(|v| js_string_or_empty(v).trim().to_string()).filter(|s| !s.is_empty()).collect()).unwrap_or_default();
    let normalized_store = {
        let s = store_id.trim().to_lowercase();
        if s.is_empty() { "steam".to_string() } else { s }
    };

    let jobs: Vec<Value> = {
        let _g = state.data_lock.lock().unwrap();
        let decorated = crate::sources::cached(&state.paths, &state.data)?;
        decorated
            .get("games")
            .and_then(|g| g.as_array())
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .filter(|g| {
                let store = { let s = get_str(g, "storeId"); if s.is_empty() { get_str(g, "providerId") } else { s } }.to_lowercase();
                let provider = get_str(g, "providerId").to_lowercase();
                let key = get_str(g, "key");
                (store == normalized_store || provider == normalized_store) && (game_keys.is_empty() || game_keys.contains(&key))
            })
            .collect()
    };
    let total = jobs.len();
    let control = Arc::new(MediaJobControl::new());
    ACTIVE_SCRAPES.lock().unwrap().insert(normalized_store.clone(), control.clone());

    let mut completed = 0usize;
    let mut skipped = 0usize;
    let mut failures: Vec<String> = Vec::new();
    let mut changed_keys: Vec<String> = Vec::new();
    let cache_dir = state.paths.cache_dir.clone();
    let client = http_client();
    let mut cancelled = false;

    emit_media_progress(app, json!({
        "storeId": normalized_store, "status": "progress", "completed": 0, "total": total, "current": 0,
        "skipped": 0, "title": "", "failures": 0
    }));

    'jobs: for job in &jobs {
        if control.is_cancelled() {
            cancelled = true;
            break;
        }
        let job_key = get_str(job, "key");
        let title = get_str(job, "title");
        let existing_artworks = job.get("artworks").cloned().unwrap_or_else(|| json!({}));
        let mut kinds: Vec<String> = Vec::new();
        for kind in ARTWORK_KINDS {
            let current = get_str(&existing_artworks, kind);
            let usable = !current.trim().is_empty() && std::fs::metadata(current.trim()).map(|m| m.is_file() && m.len() > 0).unwrap_or(false);
            let should_refresh_cover = kind == "cover" && prefer_animated && !crate::animated_covers::is_animated_cover_path(current.trim());
            if !usable || (!keep_existing && kind == "cover") || should_refresh_cover {
                kinds.push(kind.to_string());
            }
        }
        if kinds.is_empty() {
            skipped += 1;
            completed += 1;
            emit_media_progress(app, json!({
                "storeId": normalized_store, "status": "progress", "completed": completed, "total": total, "current": completed,
                "skipped": skipped, "title": title, "key": job_key, "failures": failures.len()
            }));
            continue;
        }
        emit_media_progress(app, json!({
            "storeId": normalized_store, "status": "progress", "completed": completed, "total": total, "current": completed,
            "skipped": skipped, "title": title, "key": job_key, "failures": failures.len()
        }));

        let search_title = {
            let s = get_str(job, "artworkSearchName");
            if s.trim().is_empty() { title.clone() } else { s.trim().to_string() }
        };
        let names = artwork_search_candidates(&search_title, "", "");
        let resolved = match cancellable(&control, resolve_best_game(&client, &key, &names, "", "", "")).await {
            Some(r) => r,
            None => {
                cancelled = true;
                break;
            }
        };
        let game = match resolved {
            ResolvedGame::Matched { game, .. } => game,
            ResolvedGame::NeedsChoice { candidates, .. } => {
                // Récupération en masse : pas de boîte de choix par jeu, on prend la
                // meilleure correspondance classée (ex. Star Fox, Ocarina of Time…).
                match candidates.first() {
                    Some(c) if !get_str(c, "id").trim().is_empty() => json!({
                        "id": c.get("id").cloned().unwrap_or(Value::Null),
                        "name": get_str(c, "name"),
                    }),
                    _ => {
                        completed += 1;
                        failures.push(format!("{} : jeu introuvable sur SteamGridDB", title));
                        emit_media_progress(app, json!({
                            "storeId": normalized_store, "status": "progress", "completed": completed, "total": total, "current": completed,
                            "skipped": skipped, "title": title, "key": job_key, "failures": failures.len()
                        }));
                        continue;
                    }
                }
            }
            ResolvedGame::NotFound => {
                completed += 1;
                failures.push(format!("{} : jeu introuvable sur SteamGridDB", title));
                emit_media_progress(app, json!({
                    "storeId": normalized_store, "status": "progress", "completed": completed, "total": total, "current": completed,
                    "skipped": skipped, "title": title, "key": job_key, "failures": failures.len()
                }));
                continue;
            }
        };
        let official_name = {
            let n = get_str(&game, "name");
            if n.is_empty() { title.clone() } else { n }
        };
        let gid = get_str(&game, "id");
        let mut resolved_steam_appid = steam_appid_for_game(&client, &game, "").await;
        if resolved_steam_appid.is_empty() {
            if let Some((id, _)) = steam_store_best_match(&client, &search_title).await {
                resolved_steam_appid = id;
            }
        }
        let mut official_assets: Option<HashMap<String, Vec<Value>>> = None;
        let mut assignments = Map::new();
        for kind in &kinds {
            if control.is_cancelled() {
                cancelled = true;
                break 'jobs;
            }
            let want_animated = kind == "cover" && prefer_animated;
            let fetched = match cancellable(&control, fetch_assets_for_kind(&client, &key, kind, &gid, want_animated)).await {
                Some(Ok(v)) => v,
                Some(Err(_)) => json!({ "assets": [] }),
                None => {
                    cancelled = true;
                    break 'jobs;
                }
            };
            let assets = fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default();
            let mut chosen_path = String::new();
            let mut last_error: Option<String> = None;
            if want_animated {
                // 1) Covers animées si SteamGridDB en propose.
                let animated_assets: Vec<Value> = assets.iter().filter(|a| asset_is_animated(a)).cloned().collect();
                if !animated_assets.is_empty() {
                    let downloaded = match cancellable(&control, download_best_available(&client, animated_assets, kind, &official_name, &cache_dir, true, 0)).await {
                        Some(v) => v,
                        None => { cancelled = true; break 'jobs; }
                    };
                    if !downloaded.1.is_empty() {
                        chosen_path = downloaded.1;
                    } else {
                        last_error = downloaded.2;
                    }
                }
                // 2) Repli sur les covers statiques quand aucune cover animée n'est
                // disponible (ou si son téléchargement échoue).
                if chosen_path.is_empty() {
                    let mut static_assets: Vec<Value> = assets.iter().filter(|a| !asset_is_animated(a)).cloned().collect();
                    if static_assets.is_empty() {
                        if let Ok(static_fetched) = fetch_assets_for_kind(&client, &key, kind, &gid, false).await {
                            static_assets = static_fetched.get("assets").and_then(|v| v.as_array()).cloned().unwrap_or_default().into_iter().filter(|a| asset_is_safe(a) && !asset_is_animated(a)).collect();
                        }
                    }
                    if !static_assets.is_empty() {
                        let downloaded = match cancellable(&control, download_best_available(&client, static_assets, kind, &official_name, &cache_dir, false, 0)).await {
                            Some(v) => v,
                            None => { cancelled = true; break 'jobs; }
                        };
                        if !downloaded.1.is_empty() {
                            chosen_path = downloaded.1;
                        } else if last_error.is_none() {
                            last_error = downloaded.2;
                        }
                    }
                }
            } else {
                let downloaded = match cancellable(&control, download_best_available(&client, assets, kind, &official_name, &cache_dir, false, 0)).await {
                    Some(v) => v,
                    None => {
                        cancelled = true;
                        break 'jobs;
                    }
                };
                if !downloaded.1.is_empty() {
                    chosen_path = downloaded.1;
                } else {
                    last_error = downloaded.2;
                }
            }
            if chosen_path.is_empty() && !resolved_steam_appid.is_empty() {
                if official_assets.is_none() {
                    official_assets = Some(discover_steam_official_assets(&client, &resolved_steam_appid).await);
                }
                let assets = official_assets.as_ref().and_then(|m| m.get(kind)).cloned().unwrap_or_default();
                if !assets.is_empty() {
                    let downloaded = match cancellable(&control, download_best_available(&client, assets, kind, &official_name, &cache_dir, false, 0)).await {
                        Some(v) => v,
                        None => { cancelled = true; break 'jobs; }
                    };
                    if !downloaded.1.is_empty() {
                        chosen_path = downloaded.1;
                    } else if last_error.is_none() {
                        last_error = downloaded.2;
                    }
                }
            }
            if !chosen_path.is_empty() {
                assignments.insert(kind.clone(), json!(chosen_path));
            } else if let Some(e) = last_error {
                failures.push(format!("{} ({}): {}", title, kind, e));
            }
        }
        if cancelled {
            break;
        }
        if !assignments.is_empty() {
            let assignments_value = Value::Object(assignments);
            let _ = crate::sources::update_game_artworks(&state.paths, &state.data, &job_key, &assignments_value, &title, &Value::Null);
            changed_keys.push(job_key.clone());
        }
        completed += 1;
        emit_media_progress(app, json!({
            "storeId": normalized_store, "status": "progress", "completed": completed, "total": total, "current": completed,
            "skipped": skipped, "title": title, "key": job_key, "failures": failures.len()
        }));
    }

    ACTIVE_SCRAPES.lock().unwrap().remove(&normalized_store);
    let status = if cancelled || control.is_cancelled() { "cancelled" } else { "done" };
    let (sources, data) = {
        let _g = state.data_lock.lock().unwrap();
        (crate::sources::cached(&state.paths, &state.data)?, state.data.load()?)
    };
    let result = json!({
        "status": status,
        "storeId": normalized_store,
        "completed": completed,
        "total": total,
        "skipped": skipped,
        "failures": failures,
        "changedKeys": changed_keys,
        "data": data,
        "sources": sources
    });
    // Événement final : l'interface passe immédiatement l'overlay en « terminé » ou « annulé ».
    emit_media_progress(app, json!({
        "storeId": normalized_store, "status": status, "completed": completed, "total": total, "current": completed,
        "skipped": skipped, "title": "", "failures": failures.len()
    }));
    Ok(result)
}

pub fn cancel_media(store_id: &str) -> Result<Value, String> {
    let map = ACTIVE_SCRAPES.lock().unwrap();
    let wanted = store_id.trim().to_lowercase();
    if wanted.is_empty() {
        for control in map.values() {
            control.cancel();
        }
        return Ok(json!({ "cancelled": !map.is_empty(), "storeId": store_id }));
    }
    if let Some(control) = map.get(&wanted) {
        control.cancel();
        return Ok(json!({ "cancelled": true, "storeId": wanted }));
    }
    // Tolérance : certains jeux Heroic portent le storeId de la boutique (epic/gog/amazon) sous le provider heroic.
    for (key, control) in map.iter() {
        if key.contains(&wanted) || wanted.contains(key.as_str()) {
            control.cancel();
            return Ok(json!({ "cancelled": true, "storeId": key.clone() }));
        }
    }
    Ok(json!({ "cancelled": false, "storeId": wanted }))
}

pub async fn ensure_primary_covers(_app: &AppHandle, state: &Arc<AppState>, store_id: &str, api_key: &str, force: bool) -> Result<Value, String> {
    // Complète uniquement les covers manquantes des jeux de la boutique (équivalent ensurePrimaryCovers).
    let opts = json!({ "apiKey": api_key, "keepExistingCovers": true, "preferAnimatedCovers": false, "gameKeys": [] });
    let _ = force;
    let store = if store_id.trim().is_empty() { "steam" } else { store_id };
    // Filtre les jeux sans cover en construisant la liste de clés.
    let missing_keys: Vec<String> = {
        let _g = state.data_lock.lock().unwrap();
        let decorated = crate::sources::cached(&state.paths, &state.data)?;
        decorated.get("games").and_then(|g| g.as_array()).cloned().unwrap_or_default().into_iter().filter(|g| {
            let s = { let s = get_str(g, "storeId"); if s.is_empty() { get_str(g, "providerId") } else { s } };
            let cover = g.pointer("/artworks/cover").map(js_string_or_empty).unwrap_or_default();
            s == store && (cover.trim().is_empty() || !Path::new(cover.trim()).exists())
        }).map(|g| get_str(&g, "key")).collect()
    };
    if missing_keys.is_empty() {
        let (sources, data) = { let _g = state.data_lock.lock().unwrap(); (crate::sources::cached(&state.paths, &state.data)?, state.data.load()?) };
        return Ok(json!({ "sources": sources, "data": data, "ok": true, "updated": 0 }));
    }
    let mut o = opts;
    if let Some(m) = o.as_object_mut() {
        m.insert("gameKeys".into(), json!(missing_keys));
    }
    let result = scrape_all_media(_app, state, store, o).await?;
    let mut out = result.as_object().cloned().unwrap_or_default();
    out.insert("ok".into(), json!(true));
    Ok(Value::Object(out))
}

// base64 helper conservé pour compat future (assets locaux)
#[allow(dead_code)]
fn encode_b64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

#[cfg(test)]
mod path_name_tests {
    use super::*;

    #[test]
    fn detects_folder_name_for_generic_or_short_exe() {
        // Exemple utilisateur : anno.exe dans un dossier « Anno Mutationem ».
        let (name, source) = initial_game_name_from_path("/mnt/Jeux/Anno Mutationem/anno.exe", "anno");
        assert_eq!(name, "Anno Mutationem");
        assert_eq!(source, "FOLDER");
        let candidates = artwork_search_candidates_for_path(&name, "/mnt/Jeux/Anno Mutationem/anno.exe", "anno", source);
        assert_eq!(candidates.first().map(|s| s.as_str()), Some("Anno Mutationem"));
        assert!(candidates.iter().any(|c| c.eq_ignore_ascii_case("anno")));
    }

    #[test]
    fn detects_unreal_game_folder_from_binaries_win64() {
        let path = "/mnt/SSD/Jeux/AnnoMutationem/Binaries/Win64/Anno-Win64-Shipping.exe";
        let (name, source) = initial_game_name_from_path(path, "Anno-Win64-Shipping");
        assert_eq!(name, "Anno Mutationem");
        assert_eq!(source, "FOLDER");
        let folders = game_folder_candidates_from_path(path);
        assert_eq!(folders.first().map(|s| s.as_str()), Some("Anno Mutationem"));
        assert!(!folders.iter().any(|f| f.eq_ignore_ascii_case("Win64") || f.eq_ignore_ascii_case("Binaries")));
    }

    #[test]
    fn keeps_clear_exe_name_when_folder_matches() {
        let path = "/mnt/Jeux/Hades II/Hades II.exe";
        let (name, source) = initial_game_name_from_path(path, "Hades II");
        assert_eq!(name, "Hades II");
        assert_eq!(source, "PROVIDED");
        let folders = game_folder_candidates_from_path("/mnt/SteamLibrary/steamapps/common/Hollow Knight/hollow_knight.exe");
        assert_eq!(folders.first().map(|s| s.as_str()), Some("Hollow Knight"));
    }
}

#[cfg(test)]
mod inspect_drop_tests {
    use super::*;

    #[test]
    fn detects_anno_mutationem_from_short_exe() {
        let v = crate::handlers::inspect_launch_file("/mnt/Jeux/Anno Mutationem/anno.exe");
        assert_eq!(get_str(&v, "suggestedTitle"), "Anno Mutationem");
        assert_eq!(get_str(&v, "gameNameSource"), "FOLDER");
        let candidates = v.get("searchCandidates").and_then(|c| c.as_array()).cloned().unwrap_or_default();
        assert_eq!(candidates.first().and_then(|c| c.as_str()), Some("Anno Mutationem"));
    }

    #[test]
    fn detects_unreal_game_from_binaries_win64_subfolders() {
        for path in [
            "/mnt/Jeux/MonJeu/Binaries/Win64/MonJeu-Win64-Shipping.exe",
            "D:\\Jeux\\MonJeu\\Binaries\\Win64\\MonJeu-Win64-Shipping.exe",
        ] {
            let v = crate::handlers::inspect_launch_file(path);
            assert_eq!(get_str(&v, "suggestedTitle"), "Mon Jeu");
            let candidates: Vec<String> = v.get("searchCandidates").and_then(|c| c.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(|s| s.to_string())).collect()).unwrap_or_default();
            assert_eq!(candidates.first().map(|s| s.as_str()), Some("Mon Jeu"));
            assert!(!candidates.iter().any(|c| c.to_ascii_lowercase().contains("win 64") || c.eq_ignore_ascii_case("Win64")));
        }
        let v = crate::handlers::inspect_launch_file("/mnt/Jeux/Anno Mutationem/Binaries/Win64/Anno-Win64-Shipping.exe");
        assert_eq!(get_str(&v, "suggestedTitle"), "Anno Mutationem");
        assert_eq!(get_str(&v, "gameNameSource"), "FOLDER");
    }

    #[test]
    fn prefers_readable_folder_case_over_lowercase_exe() {
        let v = crate::handlers::inspect_launch_file("/mnt/Jeux/Hollow Knight/hollow_knight.exe");
        assert_eq!(get_str(&v, "suggestedTitle"), "Hollow Knight");
        assert_eq!(get_str(&v, "gameNameSource"), "FOLDER");
        let v = crate::handlers::inspect_launch_file("/mnt/Jeux/Hades II/Hades II.exe");
        assert_eq!(get_str(&v, "suggestedTitle"), "Hades II");
    }
}


#[cfg(test)]
mod steam_official_tests {
    use super::*;

    #[test]
    fn steamcmd_payload_maps_official_asset_kinds() {
        let payload = json!({
            "data": {
                "3047310": {
                    "common": {
                        "library_assets_full": {
                            "library_capsule": {
                                "image": {"english": "64fdb3cb9368fe5d3492adfd89cb0433f4169ba8/library_600x900.jpg"},
                                "image2x": {"english": "64fdb3cb9368fe5d3492adfd89cb0433f4169ba8/library_600x900_2x.jpg"}
                            },
                            "library_hero": {"image": {"english": "6633a7b96901014a9bd42cbdafa03bfa4b89078f/library_hero.jpg"}},
                            "library_header": {"image": {"english": "814cdd4aad25292481ac42e8cf7bec3ff4c13503/library_header.jpg"}},
                            "library_logo": {"image": {"english": "745511b793e86245178875e236d2ebb44ff60c77/logo.png"}}
                        },
                        "header_image": {"english": "814cdd4aad25292481ac42e8cf7bec3ff4c13503/header.jpg"},
                        "clienticon": "02949a61f552c8970510a5530512a4ac58a42333"
                    }
                }
            }
        });
        let mut map = HashMap::new();
        let mut seen = HashMap::new();
        collect_steamcmd_assets(&payload, "3047310", &mut map, &mut seen);
        for kind in ["cover", "hero", "header", "logo", "icon"] {
            let list = map.get(kind).cloned().unwrap_or_default();
            assert!(!list.is_empty(), "aucun asset officiel pour {}", kind);
            for asset in &list {
                let url = get_str(asset, "url");
                assert!(url.starts_with("https://") && url.contains(".steamstatic.com/"), "URL invalide: {}", url);
                assert_eq!(get_str(asset, "source"), "steam_original");
                assert_ne!(asset["score"], 0);
            }
        }
        let cover = map.get("cover").unwrap();
        assert!(cover.iter().any(|a| get_str(a, "url").contains("64fdb3cb9368fe5d3492adfd89cb0433f4169ba8/library_600x900_2x.jpg")));
        assert_eq!(get_f64(&cover[0], "width"), Some(600.0));
        assert_eq!(get_f64(&cover[0], "height"), Some(900.0));
        let icon_urls: Vec<String> = map.get("icon").unwrap().iter().map(|a| get_str(a, "url")).collect();
        assert!(icon_urls.iter().any(|u| u.ends_with("02949a61f552c8970510a5530512a4ac58a42333.ico")));
    }

    #[test]
    fn appdetails_payload_maps_header_and_hero() {
        let payload = json!({
            "3047310": {
                "success": true,
                "data": {
                    "header_image": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3047310/814cdd/header.jpg?t=1",
                    "background_raw": "https://store.akamai.steamstatic.com/images/storepagebackground/app/3047310?t=1",
                    "capsule_image": "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3047310/x/capsule_231x87.jpg"
                }
            }
        });
        let mut map = HashMap::new();
        let mut seen = HashMap::new();
        collect_appdetails_assets(&payload, "3047310", &mut map, &mut seen);
        assert_eq!(map.get("header").map(|v| v.len()), Some(1));
        assert!(map.get("hero").map(|v| !v.is_empty()).unwrap_or(false));
        assert!(map.get("cover").is_none());
    }

    #[test]
    fn official_steam_assets_rank_discovered_before_legacy() {
        let mut map = HashMap::new();
        let mut seen = HashMap::new();
        push_steam_asset(&mut map, &mut seen, "cover", "3047310", "https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/3047310/64fdb3cb/library_600x900_2x.jpg", "steamcmd-library_capsule-image2x");
        add_legacy_steam_assets("3047310", &mut map, &mut seen);
        let ranked = ranked_assets(map.get("cover").cloned().unwrap_or_default(), "cover", false);
        assert!(get_str(&ranked[0], "url").contains("/store_item_assets/steam/apps/3047310/64fdb3cb/"), "le chemin découvert doit passer avant les chemins legacy : {}", get_str(&ranked[0], "url"));
    }

    #[test]
    #[ignore = "réseau requis : découvre les artworks officiels Steam de Aim Assault (AppID 3047310)"]
    fn live_discover_steam_official_assets_for_aim_assault() {
        let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();
        let map = rt.block_on(async {
            let client = http_client();
            discover_steam_official_assets(&client, "3047310").await
        });
        for kind in ["cover", "hero", "header", "logo"] {
            assert!(!map.get(kind).map(|v| v.is_empty()).unwrap_or(true), "aucun candidat officiel pour {}", kind);
        }
    }
}
