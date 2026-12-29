//! Fournisseurs de sources (launchers) — Steam, Heroic (Epic/GOG/Amazon), RecompLauncher.
//! Scan passif : aucune donnée externe n'est modifiée.

use crate::data::DataManager;
use crate::paths::StoragePaths;
use crate::util::*;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

// ---------------------------------------------------------------------------
// VDF texte
// ---------------------------------------------------------------------------

fn tokenize_vdf(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    let n = chars.len();
    while i < n {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '/' && i + 1 < n && chars[i + 1] == '/' {
            while i < n && chars[i] != '\n' {
                i += 1;
            }
            continue;
        }
        if c == '{' || c == '}' {
            tokens.push(c.to_string());
            i += 1;
            continue;
        }
        if c == '"' {
            i += 1;
            let mut s = String::new();
            while i < n && chars[i] != '"' {
                if chars[i] == '\\' && i + 1 < n {
                    let next = chars[i + 1];
                    match next {
                        'n' => s.push('\n'),
                        't' => s.push('\t'),
                        '"' => s.push('"'),
                        '\\' => s.push('\\'),
                        other => {
                            s.push('\\');
                            s.push(other);
                        }
                    }
                    i += 2;
                    continue;
                }
                s.push(chars[i]);
                i += 1;
            }
            if i < n {
                i += 1;
            }
            tokens.push(s);
            continue;
        }
        // jeton non quoté (surtout [ ... ] des sections VDF)
        let mut s = String::new();
        while i < n && !chars[i].is_whitespace() && chars[i] != '{' && chars[i] != '}' && chars[i] != '"' {
            s.push(chars[i]);
            i += 1;
        }
        if !s.is_empty() {
            tokens.push(s);
        }
    }
    tokens
}

pub fn parse_text_vdf(text: &str) -> Value {
    let tokens = tokenize_vdf(text);
    let mut pos = 0usize;

    fn parse_object(tokens: &[String], pos: &mut usize, stop_on_brace: bool) -> Value {
        let mut out = Map::new();
        while *pos < tokens.len() {
            let key = tokens[*pos].clone();
            *pos += 1;
            if key == "}" {
                if stop_on_brace {
                    return Value::Object(out);
                }
                continue;
            }
            if key.is_empty() || key == "{" {
                continue;
            }
            if *pos >= tokens.len() {
                break;
            }
            let token = tokens[*pos].clone();
            *pos += 1;
            if token == "{" {
                let child = parse_object(tokens, pos, true);
                out.insert(key, child);
            } else if token == "}" {
                return Value::Object(out);
            } else {
                out.insert(key, Value::String(token));
            }
        }
        Value::Object(out)
    }

    parse_object(&tokens, &mut pos, false)
}

fn vdf_get<'a>(root: &'a Value, key: &str) -> Option<&'a Value> {
    let map = root.as_object()?;
    if let Some(v) = map.get(key) {
        return Some(v);
    }
    let lower = key.to_lowercase();
    map.iter().find(|(k, _)| k.to_lowercase() == lower).map(|(_, v)| v)
}

fn vdf_get_str(root: &Value, key: &str) -> String {
    vdf_get(root, key).map(js_string_or_empty).unwrap_or_default()
}

fn app_state<'a>(parsed: &'a Value) -> &'a Value {
    vdf_get(parsed, "AppState").or_else(|| vdf_get(parsed, "appstate")).unwrap_or(parsed)
}

fn app_value(parsed: &Value, key: &str) -> String {
    vdf_get_str(app_state(parsed), key)
}

// ---------------------------------------------------------------------------
// Utilitaires fichiers
// ---------------------------------------------------------------------------

fn home_dir() -> PathBuf {
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
}

fn env_path(name: &str) -> Option<PathBuf> {
    std::env::var_os(name).filter(|v| !v.is_empty()).map(PathBuf::from)
}

fn is_dir(p: &Path) -> bool {
    p.is_dir()
}

fn is_file(p: &Path) -> bool {
    p.is_file()
}

fn unique_paths(list: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for p in list {
        let s = p.to_string_lossy().to_string();
        if !s.is_empty() && !out.iter().any(|x: &PathBuf| x.to_string_lossy() == s) {
            out.push(p);
        }
    }
    out
}

fn safe_copy_file(source: &Path, dest: &Path) -> Option<PathBuf> {
    if !is_file(source) || dest.as_os_str().is_empty() {
        return None;
    }
    if let Some(parent) = dest.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let src_meta = std::fs::metadata(source).ok()?;
    let needs_copy = match std::fs::metadata(dest) {
        Ok(dst_meta) => {
            let src_m = src_meta.modified().ok();
            let dst_m = dst_meta.modified().ok();
            dst_meta.len() != src_meta.len() || (src_m.is_some() && dst_m.is_some() && dst_m < src_m)
        }
        Err(_) => true,
    };
    if needs_copy {
        std::fs::copy(source, dest).ok()?;
    }
    Some(dest.to_path_buf())
}

fn push_unique_string(list: &mut Vec<String>, value: String) {
    let v = value.trim().to_string();
    if !v.is_empty() && !list.contains(&v) {
        list.push(v);
    }
}

fn normalize_display_path(value: &str) -> String {
    let raw = value.trim().trim_matches('"');
    if raw.is_empty() {
        return String::new();
    }
    lexical_normalize(Path::new(&raw.replace("\\\\", "\\"))).to_string_lossy().to_string()
}

// ---------------------------------------------------------------------------
// Steam
// ---------------------------------------------------------------------------

pub fn steam_install_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        for (root, key, value) in [
            ("HKCU", "Software\\Valve\\Steam", "SteamPath"),
            ("HKCU", "Software\\Valve\\Steam", "InstallPath"),
            ("HKLM", "SOFTWARE\\WOW6432Node\\Valve\\Steam", "InstallPath"),
            ("HKLM", "SOFTWARE\\WOW6432Node\\Valve\\Steam", "SteamPath"),
        ] {
            if let Ok(out) = std::process::Command::new("reg").args(["query", &format!("{}\\{}", root, key), "/v", value]).creation_flags(0x08000000).output() {
                let text = String::from_utf8_lossy(&out.stdout);
                for line in text.lines() {
                    if line.to_lowercase().contains(&value.to_lowercase()) {
                        if let Some(pos) = line.to_lowercase().find("reg_") {
                            let rest = &line[pos..];
                            let mut parts = rest.splitn(2, char::is_whitespace);
                            let _ = parts.next();
                            if let Some(path) = parts.next() {
                                let dir = PathBuf::from(path.trim().trim_matches('"'));
                                if dir.exists() {
                                    return Some(dir);
                                }
                            }
                        }
                    }
                }
            }
        }
        for guess in ["C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam"] {
            let p = PathBuf::from(guess);
            if p.exists() {
                return Some(p);
            }
        }
        None
    }
    #[cfg(not(target_os = "windows"))]
    {
        let home = home_dir();
        let candidates = vec![
            home.join(".local/share/Steam"),
            home.join(".steam/steam"),
            home.join(".steam/root"),
            home.join(".var/app/com.valvesoftware.Steam/data/Steam"),
            home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"),
            home.join(".var/app/com.valvesoftware.Steam/.steam/steam"),
            PathBuf::from("/usr/share/steam"),
            PathBuf::from("/usr/lib/steam"),
        ];
        for c in candidates {
            if c.join("steamapps").is_dir() || c.join("steamapps").is_file() || c.join("config").is_dir() || c.join("steam.sh").exists() {
                return Some(c);
            }
        }
        None
    }
}

pub fn steam_library_paths(steam_root: &Path) -> Vec<PathBuf> {
    let mut candidates = vec![steam_root.to_path_buf()];
    let library_file = steam_root.join("steamapps").join("libraryfolders.vdf");
    if let Ok(text) = std::fs::read_to_string(&library_file) {
        let parsed = parse_text_vdf(&text);
        let root = vdf_get(&parsed, "libraryfolders").or_else(|| vdf_get(&parsed, "LibraryFolders")).unwrap_or(&parsed);
        if let Some(map) = root.as_object() {
            for (key, value) in map {
                if !key.chars().all(|c| c.is_ascii_digit()) || key.is_empty() {
                    continue;
                }
                let path = match value {
                    Value::String(s) => s.clone(),
                    Value::Object(_) => vdf_get_str(value, "path"),
                    _ => String::new(),
                };
                push_unique_string(&mut candidates.iter().map(|p| p.to_string_lossy().to_string()).collect::<Vec<_>>().clone(), path.clone());
                if !path.trim().is_empty() {
                    candidates.push(PathBuf::from(path.trim()));
                }
            }
        }
    }
    unique_paths(candidates).into_iter().filter(|c| c.join("steamapps").is_dir()).collect()
}

fn steam_copy_artwork(steam_root: &Path, app_id: &str, cache_dir: &Path) -> Value {
    let library_cache = steam_root.join("appcache").join("librarycache");
    let mut out = Map::new();
    let first_existing = |list: Vec<PathBuf>| -> Option<PathBuf> { list.into_iter().find(|p| is_file(p)) };
    let cover_candidates = {
        let mut v = vec![
            library_cache.join(format!("{}_library_600x900.jpg", app_id)),
            library_cache.join(format!("{}_library_600x900_2x.jpg", app_id)),
            library_cache.join(format!("{}_library_600x900.png", app_id)),
        ];
        // couvertures dans un sous-dossier
        let app_dir = library_cache.join(app_id);
        if app_dir.is_dir() {
            if let Ok(rd) = std::fs::read_dir(&app_dir) {
                let mut files: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.is_file()).collect();
                files.sort();
                let name_of = |p: &Path| p.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
                let is_img = |p: &Path| matches!(extension_of(&p.to_string_lossy()).as_str(), ".jpg" | ".jpeg" | ".png" | ".webp");
                let imgs: Vec<PathBuf> = files.iter().filter(|p| is_img(p)).cloned().collect();
                if let Some(p) = imgs.iter().find(|p| { let n = name_of(p); n.contains("library_600x900") || n.contains("vertical") || n.contains("portrait") }) {
                    v.push(p.clone());
                } else if let Some(p) = imgs.iter().find(|p| { let n = name_of(p); n.contains("library") || n.contains("cover") }) {
                    v.push(p.clone());
                }
            }
        }
        v
    };
    let cover_source = first_existing(cover_candidates);
    let header_source = first_existing(vec![
        library_cache.join(format!("{}_header.jpg", app_id)),
        library_cache.join(format!("{}_header.png", app_id)),
    ]);
    let icon_source = first_existing(vec![
        library_cache.join(format!("{}_icon.jpg", app_id)),
        library_cache.join(format!("{}_icon.png", app_id)),
    ]);
    for (kind, source) in [("cover", cover_source), ("header", header_source), ("icon", icon_source)] {
        let Some(src) = source else { continue };
        let ext = {
            let e = extension_of(&src.to_string_lossy());
            if e.is_empty() { ".jpg".to_string() } else { e }
        };
        let dest = cache_dir.join("source-artworks").join("steam").join(format!("{}-{}{}", app_id, kind, ext));
        if let Some(copied) = safe_copy_file(&src, &dest) {
            // Les librarycache Steam peuvent contenir des covers animées très lourdes :
            // on ne garde qu'une vignette statique légère pour les cartes de sources.
            crate::media::optimize_source_artwork_file(&copied);
            out.insert(kind.to_string(), Value::String(copied.to_string_lossy().to_string()));
        }
    }
    Value::Object(out)
}

fn is_excluded_steam_title(title: &str) -> bool {
    let t = title.to_lowercase();
    if t.contains("steamworks common redistributables") {
        return true;
    }
    if regex::Regex::new(r"proton\s+\d").unwrap().is_match(&t) {
        return true;
    }
    t.contains("steam linux runtime")
}

fn parse_steam_manifest(manifest_path: &Path, library_root: &Path, steam_root: &Path, cache_dir: &Path) -> Option<Value> {
    let text = std::fs::read_to_string(manifest_path).ok()?;
    let parsed = parse_text_vdf(&text);
    let app_id = {
        let v = app_value(&parsed, "appid");
        if !v.is_empty() {
            v
        } else {
            let name = manifest_path.file_name()?.to_string_lossy().to_string();
            let re = regex::Regex::new(r"(?i)appmanifest_(\d+)\.acf").ok()?;
            re.captures(&name)?.get(1)?.as_str().to_string()
        }
    };
    let title = app_value(&parsed, "name").trim().to_string();
    let install_dir = app_value(&parsed, "installdir").trim().to_string();
    let install_path = if install_dir.is_empty() { PathBuf::new() } else { library_root.join("steamapps").join("common").join(&install_dir) };
    if app_id.is_empty() || title.is_empty() || install_dir.is_empty() || !is_dir(&install_path) {
        return None;
    }
    if app_id == "228980" || is_excluded_steam_title(&title) {
        return None;
    }
    let artworks = steam_copy_artwork(steam_root, &app_id, cache_dir);
    let size_on_disk = app_value(&parsed, "SizeOnDisk").parse::<i64>().unwrap_or(0);
    let last_updated = app_value(&parsed, "LastUpdated").parse::<i64>().unwrap_or(0);
    let state_flags = app_value(&parsed, "StateFlags").parse::<i64>().unwrap_or(0);
    Some(json!({
        "key": format!("steam:{}", app_id),
        "providerId": "steam",
        "storeId": "steam",
        "externalId": app_id,
        "title": title,
        "installPath": normalize_display_path(&install_path.to_string_lossy()),
        "executablePath": "",
        "launchTarget": format!("steam://rungameid/{}", app_id),
        "launchType": "protocol",
        "sizeOnDisk": size_on_disk,
        "lastUpdatedAt": last_updated,
        "artworks": artworks,
        "metadata": {
            "manifestPath": normalize_display_path(&manifest_path.to_string_lossy()),
            "libraryPath": normalize_display_path(&library_root.to_string_lossy()),
            "stateFlags": state_flags
        }
    }))
}

pub fn scan_steam(cache_dir: &Path) -> Value {
    let Some(steam_root) = steam_install_dir() else {
        return json!({
            "provider": { "id": "steam", "storeId": "steam", "installed": false, "available": true, "gameCount": 0, "status": "not-installed", "installPath": "" },
            "games": []
        });
    };
    let libraries = steam_library_paths(&steam_root);
    let mut games: Vec<Value> = Vec::new();
    let mut errors: Vec<String> = Vec::new();
    for library in &libraries {
        let steamapps = library.join("steamapps");
        let Ok(rd) = std::fs::read_dir(&steamapps) else {
            errors.push(format!("Lecture impossible : {}", steamapps.display()));
            continue;
        };
        let mut entries: Vec<PathBuf> = rd.flatten().map(|e| e.path()).collect();
        entries.sort();
        for entry in entries {
            let name = entry.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            if !is_file(&entry) || !regex::Regex::new(r"(?i)^appmanifest_\d+\.acf$").unwrap().is_match(&name) {
                continue;
            }
            match parse_steam_manifest(&entry, library, &steam_root, cache_dir) {
                Some(g) => games.push(g),
                None => {}
            }
        }
    }
    // dédoublonnage par clé + tri alphabétique
    let mut seen: Vec<String> = Vec::new();
    games.retain(|g| {
        let k = get_str(g, "key");
        if seen.contains(&k) {
            false
        } else {
            seen.push(k);
            true
        }
    });
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    json!({
        "provider": {
            "id": "steam", "storeId": "steam", "installed": true, "available": true,
            "gameCount": games.len(),
            "status": if errors.is_empty() { "ready" } else { "partial" },
            "installPath": normalize_display_path(&steam_root.to_string_lossy()),
            "libraryCount": libraries.len(),
            "errors": errors.into_iter().take(10).collect::<Vec<_>>()
        },
        "games": games
    })
}

// ---------------------------------------------------------------------------
// Heroic
// ---------------------------------------------------------------------------

fn heroic_root() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        env_path("APPDATA").unwrap_or_default().join("heroic")
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Some(xdg) = std::env::var_os("XDG_CONFIG_HOME") {
            if !xdg.is_empty() {
                return PathBuf::from(xdg).join("heroic");
            }
        }
        home_dir().join(".config").join("heroic")
    }
}

fn heroic_launcher_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(target_os = "windows")]
    {
        if let Some(local) = env_path("LOCALAPPDATA") {
            out.push(local.join("Programs").join("heroic").join("Heroic.exe"));
            out.push(local.join("Programs").join("heroic-games-launcher").join("Heroic.exe"));
        }
        if let Some(pf) = env_path("ProgramFiles") {
            out.push(pf.join("Heroic").join("Heroic.exe"));
        }
        if let Some(pf86) = env_path("ProgramFiles(x86)") {
            out.push(pf86.join("Heroic").join("Heroic.exe"));
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Some(p) = crate::flatpak::host_tool("heroic") {
            out.push(PathBuf::from(p));
        }
        out.push(PathBuf::from("/usr/bin/heroic"));
        out.push(PathBuf::from("/usr/bin/heroic-games-launcher"));
        out.push(PathBuf::from("/var/lib/flatpak/exports/bin/com.heroicgameslauncher.hgl"));
        out.push(home_dir().join(".local/share/flatpak/exports/bin/com.heroicgameslauncher.hgl"));
    }
    unique_paths(out)
}

fn heroic_protocol(app_name: &str, runner: &str) -> String {
    let enc = |s: &str| percent_encoding::utf8_percent_encode(s, percent_encoding::NON_ALPHANUMERIC).to_string();
    format!("heroic://launch?appName={}&runner={}&gui=false", enc(app_name), enc(runner))
}

fn read_json_file(path: &Path) -> Option<Value> {
    if !is_file(path) {
        return None;
    }
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&raw).ok()
}

fn object_values(input: &Value) -> Vec<Value> {
    match input {
        Value::Array(a) => a.clone(),
        Value::Object(map) => {
            for key in ["installed", "games", "items"] {
                if let Some(v) = map.get(key) {
                    match v {
                        Value::Array(a) => return a.clone(),
                        Value::Object(m) => return m.values().cloned().collect(),
                        _ => {}
                    }
                }
            }
            map.values().filter(|v| v.is_object()).cloned().collect()
        }
        _ => Vec::new(),
    }
}

fn heroic_game(store_id: &str, runner: &str, id: &str, title: &str, install_path: &str, executable_path: &str, size_on_disk: f64, metadata: Value) -> Option<Value> {
    let app_id = id.trim();
    let clean_title = {
        let t = title.trim();
        if t.is_empty() { app_id } else { t }
    };
    let clean_install = normalize_display_path(install_path);
    if app_id.is_empty() || clean_title.is_empty() || !is_dir(Path::new(&clean_install)) {
        return None;
    }
    let mut meta = metadata.as_object().cloned().unwrap_or_default();
    meta.insert("heroicRunner".into(), json!(runner));
    meta.insert("originalStoreId".into(), json!(store_id));
    Some(json!({
        "key": format!("heroic:{}:{}", store_id, app_id),
        "providerId": "heroic",
        "storeId": store_id,
        "externalId": app_id,
        "title": clean_title,
        "installPath": clean_install,
        "executablePath": if !executable_path.is_empty() && is_file(Path::new(executable_path)) { normalize_display_path(executable_path) } else { String::new() },
        "launchTarget": heroic_protocol(app_id, runner),
        "launchType": "protocol",
        "sizeOnDisk": size_on_disk,
        "lastUpdatedAt": 0,
        "artworks": {},
        "metadata": Value::Object(meta)
    }))
}

fn str_field(item: &Value, keys: &[&str]) -> String {
    for k in keys {
        if let Some(v) = item.get(*k) {
            match v {
                Value::String(s) => return s.clone(),
                Value::Number(n) => return js_number_to_string(n),
                _ => {}
            }
        }
    }
    String::new()
}

fn parse_epic_installed(input: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    for item in object_values(input) {
        let install_path = str_field(&item, &["install_path", "installPath"]);
        let executable = str_field(&item, &["executable"]);
        let exe_full = if executable.is_empty() { String::new() } else { Path::new(&normalize_display_path(&install_path)).join(&executable).to_string_lossy().to_string() };
        let size = get_f64(&item, "install_size").unwrap_or(0.0);
        if let Some(g) = heroic_game(
            "epic", "legendary",
            &str_field(&item, &["app_name", "appName"]),
            &str_field(&item, &["title", "app_title", "app_name"]),
            &install_path, &exe_full, size,
            json!({ "version": str_field(&item, &["version"]), "platform": str_field(&item, &["platform"]) }),
        ) {
            out.push(g);
        }
    }
    out
}

fn read_gog_info(install_path: &str, app_id: &str) -> (String, String, String) {
    let dir = Path::new(install_path);
    let mut candidates: Vec<PathBuf> = vec![dir.join(format!("goggame-{}.info", app_id))];
    if let Ok(rd) = std::fs::read_dir(dir) {
        let re = regex::Regex::new(r"(?i)^goggame-\d+\.info$").unwrap();
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            if re.is_match(&name) {
                candidates.push(e.path());
            }
        }
    }
    for cand in unique_paths(candidates) {
        let Some(info) = read_json_file(&cand) else { continue };
        let empty = Vec::new();
        let tasks = info.get("playTasks").and_then(|t| t.as_array()).unwrap_or(&empty);
        let task = tasks.iter().find(|t| t.get("isPrimary").map(truthy).unwrap_or(false)).or_else(|| tasks.first());
        let executable = task.map(|t| str_field(t, &["path", "executable"])).unwrap_or_default();
        let title = str_field(&info, &["name", "title"]);
        let exe_full = if executable.is_empty() { String::new() } else { dir.join(&executable).to_string_lossy().to_string() };
        return (title, exe_full, cand.to_string_lossy().to_string());
    }
    (String::new(), String::new(), String::new())
}

fn parse_gog_installed(input: &Value) -> Vec<Value> {
    let mut out = Vec::new();
    for item in object_values(input) {
        let id = str_field(&item, &["app_name", "appName", "id"]);
        let install_path = normalize_display_path(&str_field(&item, &["install_path", "installPath", "path"]));
        let (info_title, info_exe, info_path) = read_gog_info(&install_path, &id);
        let title = {
            let t = str_field(&item, &["title", "name"]);
            if t.is_empty() {
                if info_title.is_empty() { id.clone() } else { info_title }
            } else { t }
        };
        let size = get_f64(&item, "install_size").or_else(|| get_f64(&item, "size")).unwrap_or(0.0);
        if let Some(g) = heroic_game(
            "gog", "gog", &id, &title, &install_path, &info_exe, size,
            json!({ "version": str_field(&item, &["version"]), "infoPath": normalize_display_path(&info_path) }),
        ) {
            out.push(g);
        }
    }
    out
}

fn parse_amazon_installed(installed: &Value, library: &Value) -> Vec<Value> {
    let mut titles: Map<String, Value> = Map::new();
    for item in object_values(library) {
        let product = item.get("product").filter(|p| p.is_object()).unwrap_or(&item);
        let id = str_field(product, &["id"]);
        let id = if id.is_empty() { str_field(&item, &["id"]) } else { id };
        let title = {
            let t = str_field(product, &["title"]);
            if t.is_empty() { str_field(&item, &["title"]) } else { t }
        };
        if !id.is_empty() && !title.is_empty() {
            titles.insert(id, json!(title));
        }
    }
    let mut out = Vec::new();
    for item in object_values(installed) {
        let mut id = str_field(&item, &["id"]);
        if id.is_empty() {
            id = str_field(&item, &["app_name"]);
        }
        let title = {
            let t = titles.get(&id).map(js_string_or_empty).unwrap_or_default();
            if !t.is_empty() { t } else {
                let t2 = str_field(&item, &["title"]);
                if t2.is_empty() { id.clone() } else { t2 }
            }
        };
        let install_path = {
            let p = str_field(&item, &["path"]);
            if p.is_empty() { str_field(&item, &["install_path"]) } else { p }
        };
        let size = get_f64(&item, "size").unwrap_or(0.0);
        if let Some(g) = heroic_game("amazon", "nile", &id, &title, &install_path, "", size, json!({ "version": str_field(&item, &["version"]) })) {
            out.push(g);
        }
    }
    out
}

pub fn scan_heroic() -> Value {
    let root = heroic_root();
    let launcher_path = heroic_launcher_candidates().into_iter().find(|p| is_file(p)).unwrap_or_default();
    let epic_file = root.join("legendaryConfig").join("legendary").join("installed.json");
    let gog_files = [root.join("gog_store").join("installed.json"), root.join("gogdlConfig").join("heroic_gogdl").join("installed.json")];
    let amazon_installed = root.join("nile_config").join("nile").join("installed.json");
    let amazon_library = root.join("nile_config").join("nile").join("library.json");
    let gog_file = gog_files.iter().find(|p| is_file(p)).cloned().unwrap_or_default();

    let mut games: Vec<Value> = Vec::new();
    if let Some(v) = read_json_file(&epic_file) {
        games.extend(parse_epic_installed(&v));
    }
    if !gog_file.as_os_str().is_empty() {
        if let Some(v) = read_json_file(&gog_file) {
            games.extend(parse_gog_installed(&v));
        }
    }
    if let (Some(inst), Some(lib)) = (read_json_file(&amazon_installed), read_json_file(&amazon_library)) {
        games.extend(parse_amazon_installed(&inst, &lib));
    }
    let mut seen: Vec<String> = Vec::new();
    games.retain(|g| {
        let k = get_str(g, "key");
        if seen.contains(&k) { false } else { seen.push(k); true }
    });
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    let config_detected = is_dir(&root) || [&epic_file, &gog_file, &amazon_installed].iter().any(|p| is_file(p));
    let installed = is_file(&launcher_path) || config_detected;
    let install_path = if is_file(&launcher_path) { launcher_path.to_string_lossy().to_string() } else { root.to_string_lossy().to_string() };
    json!({
        "provider": {
            "id": "heroic", "storeId": "heroic", "installed": installed, "available": true,
            "gameCount": games.len(),
            "status": if installed { "ready" } else { "not-installed" },
            "installPath": normalize_display_path(&install_path),
            "errors": []
        },
        "games": games
    })
}

// ---------------------------------------------------------------------------
// RecompLauncher
// ---------------------------------------------------------------------------

fn is_launcher_filename(filename: &str) -> bool {
    let lower = Path::new(filename).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    if cfg!(windows) {
        return lower == "recomplauncher.exe";
    }
    if lower.contains("recomp") {
        return !lower.ends_with(".json") && !lower.ends_with(".txt") && !lower.ends_with(".md")
            && !lower.ends_with(".yml") && !lower.ends_with(".yaml") && !lower.ends_with(".png")
            && !lower.ends_with(".jpg") && !lower.ends_with(".svg") && !lower.ends_with(".desktop")
            && !lower.ends_with(".log") && !lower.ends_with(".zip");
    }
    false
}

fn validate_launcher_path(filename: &str) -> Option<PathBuf> {
    let candidate = filename.trim().trim_matches('"');
    let p = PathBuf::from(candidate);
    if !is_file(&p) {
        return None;
    }
    #[cfg(windows)]
    {
        if is_launcher_filename(candidate) { Some(p) } else { None }
    }
    #[cfg(not(windows))]
    {
        if is_launcher_filename(candidate) {
            return Some(p);
        }
        // Exécutable Linux choisi manuellement (AppImage, binaire, script éventuellement renommé).
        use std::os::unix::fs::PermissionsExt;
        let executable = std::fs::metadata(&p).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false);
        let ext = extension_of(candidate);
        if executable || matches!(ext.as_str(), ".appimage" | ".sh" | ".run" | ".bin") {
            Some(p)
        } else {
            None
        }
    }
}

fn recomp_launcher_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(target_os = "windows")]
    {
        if let Some(local) = env_path("LOCALAPPDATA") {
            out.push(local.join("RecompLauncher").join("RecompLauncher.exe"));
            out.push(local.join("Programs").join("RecompLauncher").join("RecompLauncher.exe"));
            out.push(local.join("Programs").join("com.recomplauncher.app").join("RecompLauncher.exe"));
        }
        if let Some(pf) = env_path("ProgramFiles") {
            out.push(pf.join("RecompLauncher").join("RecompLauncher.exe"));
        }
        if let Some(pf86) = env_path("ProgramFiles(x86)") {
            out.push(pf86.join("RecompLauncher").join("RecompLauncher.exe"));
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let home = home_dir();
        out.push(home.join(".local/share/RecompLauncher/RecompLauncher.exe"));
        out.push(home.join("RecompLauncher/RecompLauncher.exe"));
        out.push(home.join(".wine/drive_c/RecompLauncher/RecompLauncher.exe"));
        out.push(home.join("Applications/RecompLauncher.AppImage"));
        out.push(home.join(".local/bin/RecompLauncher"));
        out.push(home.join(".local/bin/recomplauncher"));
        out.push(home.join(".local/bin/RecompLauncher.AppImage"));
        out.push(home.join("RecompLauncher/RecompLauncher"));
        out.push(PathBuf::from("/opt/RecompLauncher/RecompLauncher"));
        out.push(PathBuf::from("/opt/RecompLauncher/RecompLauncher.AppImage"));
    }
    unique_paths(out)
}

fn recomp_data_file(launcher: &Path) -> Option<PathBuf> {
    if launcher.as_os_str().is_empty() {
        return None;
    }
    let folder = launcher.parent()?;
    if is_file(&folder.join("portable")) || is_file(&folder.join("portable.txt")) {
        return Some(folder.join("data").join("library.json"));
    }
    #[cfg(target_os = "windows")]
    {
        return env_path("APPDATA").map(|a| a.join("com.recomplauncher.app").join("library.json"));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let config_base = std::env::var_os("XDG_CONFIG_HOME").filter(|v| !v.is_empty()).map(PathBuf::from).unwrap_or_else(|| home_dir().join(".config"));
        let data_base = std::env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()).map(PathBuf::from).unwrap_or_else(|| home_dir().join(".local").join("share"));
        let candidates = [
            folder.join("data").join("library.json"),
            folder.join("library.json"),
            config_base.join("com.recomplauncher.app").join("library.json"),
            config_base.join("RecompLauncher").join("library.json"),
            config_base.join("recomplauncher").join("library.json"),
            data_base.join("com.recomplauncher.app").join("library.json"),
            data_base.join("RecompLauncher").join("library.json"),
        ];
        if let Some(found) = candidates.iter().find(|p| is_file(p)) {
            return Some(found.clone());
        }
        Some(config_base.join("com.recomplauncher.app").join("library.json"))
    }
}

fn sanitize_game_title(value: &str) -> String {
    value.chars().filter(|c| !c.is_control()).collect::<String>().trim().chars().take(240).collect()
}

fn recomp_game_from_record(id_key: &str, value: &Value, launcher: &Path, catalog: &Map<String, Value>) -> Option<Value> {
    if !value.is_object() {
        return None;
    }
    let mut id = str_field(value, &["id"]);
    if id.is_empty() {
        id = id_key.to_string();
    }
    let id = id.trim().to_string();
    let valid_id = regex::Regex::new(r"^[a-z0-9][a-z0-9_-]{0,79}$").unwrap();
    if !valid_id.is_match(&id) || launcher.as_os_str().is_empty() {
        return None;
    }
    let catalog_entry = catalog.get(&id);
    let cat_game = catalog_entry.map(|c| get_str(c, "game")).unwrap_or_default();
    let cat_name = catalog_entry.map(|c| get_str(c, "name")).unwrap_or_default();
    let original_game = {
        let g = sanitize_game_title(&str_field(value, &["game"]));
        if g.is_empty() { sanitize_game_title(&cat_game) } else { g }
    };
    let project_name = {
        let n = sanitize_game_title(&str_field(value, &["name"]));
        if n.is_empty() { sanitize_game_title(&cat_name) } else { n }
    };
    let title = if !original_game.is_empty() { original_game.clone() } else if !project_name.is_empty() { project_name.clone() } else { id.clone() };
    let install_path = {
        let p = str_field(value, &["path"]);
        normalize_display_path(&p)
    };
    if title.is_empty() || !is_dir(Path::new(&install_path)) {
        return None;
    }
    let updated_seconds = get_f64(value, "updated_at").or_else(|| get_f64(value, "installed_at")).unwrap_or(0.0);
    Some(json!({
        "key": format!("recomplauncher:{}", id),
        "providerId": "recomplauncher",
        "storeId": "recomplauncher",
        "externalId": id,
        "title": title,
        "artworkSearchName": if original_game.is_empty() { title.clone() } else { original_game.clone() },
        "installPath": install_path,
        "executablePath": "",
        "launchTarget": launcher.to_string_lossy(),
        "launchType": if cfg!(windows) || launcher.to_string_lossy().to_lowercase().ends_with(".exe") { "exe" } else { "native" },
        "launchArgs": format!("--play {}", id),
        "launchCwd": launcher.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default(),
        "lastUpdatedAt": (updated_seconds * 1000.0) as i64,
        "artworks": {},
        "metadata": { "recompGame": original_game, "recompProject": project_name, "release": str_field(value, &["tag"]) }
    }))
}

pub fn scan_recomp(manual_launcher: &str) -> Value {
    let launcher = validate_launcher_path(manual_launcher).or_else(|| recomp_launcher_candidates().into_iter().find(|p| is_file(p) && is_launcher_filename(&p.to_string_lossy()))).unwrap_or_default();
    let mut games: Vec<Value> = Vec::new();
    let mut errors: Vec<String> = Vec::new();
    let data_file = if launcher.as_os_str().is_empty() { None } else { recomp_data_file(&launcher) };
    if let Some(df) = &data_file {
        if is_file(df) {
            match read_json_file(df) {
                Some(data) => {
                    if let Some(installed) = data.get("installed").and_then(|v| v.as_object()) {
                        // catalogue local
                        let mut catalog: Map<String, Value> = Map::new();
                        let data_dir = df.parent().unwrap_or(Path::new(""));
                        let valid_id = regex::Regex::new(r"^[a-z0-9][a-z0-9_-]{0,79}$").unwrap();
                        for file in [data_dir.join("cache").join("pc-catalog.json"), data_dir.join("my-recomps.json")] {
                            if let Some(doc) = read_json_file(&file) {
                                let entries: Vec<Value> = if let Some(a) = doc.as_array() {
                                    a.clone()
                                } else if let Some(a) = doc.get("apps").and_then(|v| v.as_array()) {
                                    a.clone()
                                } else {
                                    doc.get("apps_min").and_then(|v| v.as_array()).cloned().unwrap_or_default()
                                };
                                for rec in entries.into_iter().take(20000) {
                                    if !rec.is_object() {
                                        continue;
                                    }
                                    let rid = str_field(&rec, &["id"]);
                                    if valid_id.is_match(&rid) && !catalog.contains_key(&rid) {
                                        catalog.insert(rid, json!({ "game": sanitize_game_title(&str_field(&rec, &["game"])), "name": sanitize_game_title(&str_field(&rec, &["name"])) }));
                                    }
                                }
                            }
                        }
                        for (key, record) in installed.iter().take(10000) {
                            if let Some(g) = recomp_game_from_record(key, record, &launcher, &catalog) {
                                games.push(g);
                            }
                        }
                    } else {
                        errors.push("Format de bibliothèque RecompLauncher non reconnu.".into());
                    }
                }
                None => errors.push("Bibliothèque RecompLauncher temporairement illisible.".into()),
            }
        }
    }
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    let portable = data_file.as_ref().map(|df| launcher.parent().map(|p| df == &p.join("data").join("library.json")).unwrap_or(false)).unwrap_or(false);
    let installed = !launcher.as_os_str().is_empty();
    json!({
        "provider": {
            "id": "recomplauncher", "storeId": "recomplauncher", "installed": installed, "available": true,
            "gameCount": games.len(),
            "status": if !installed { "not-installed" } else if !errors.is_empty() { "error" } else { "ready" },
            "installPath": launcher.to_string_lossy(),
            "portable": portable,
            "errors": errors
        },
        "games": games
    })
}

// ---------------------------------------------------------------------------
// Scan global
// ---------------------------------------------------------------------------

pub fn future_store_providers(existing: &[Value]) -> Vec<Value> {
    ["battlenet", "rockstar", "riot", "itch"]
        .iter()
        .filter(|id| !existing.iter().any(|p| get_str(p, "id") == **id))
        .map(|id| json!({
            "id": id, "storeId": id, "installed": false, "available": false, "gameCount": 0, "status": "planned",
            "installPath": "", "detectedThroughProvider": false
        }))
        .collect()
}

pub fn scan_all(paths: &StoragePaths, data: &DataManager, requested: &[String], recomp_path: &str, _force: bool, existing: &Value) -> Result<Value, String> {
    let previous_providers = existing.get("providers").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let previous_games = existing.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    #[cfg(target_os = "windows")]
    let all_providers = ["steam", "heroic", "recomplauncher"];
    #[cfg(not(target_os = "windows"))]
    let all_providers = ["steam", "heroic", "lutris", "faugus", "quiver", "decompbuddy", "recomplauncher"];
    let selected: Vec<&str> = if requested.is_empty() {
        all_providers.to_vec()
    } else {
        all_providers.iter().filter(|p| requested.iter().any(|r| r == *p)).cloned().collect()
    };
    let recomp_manual = if !recomp_path.trim().is_empty() {
        recomp_path.to_string()
    } else {
        data.load().ok().and_then(|d| d.pointer("/settings/sources/recompLauncherPath").map(js_string_or_empty)).unwrap_or_default()
    };

    let mut scanned_providers: Vec<Value> = Vec::new();
    let mut scanned_games: Vec<Value> = Vec::new();
    for id in &selected {
        let result = match *id {
            "steam" => scan_steam(&paths.cache_dir),
            "heroic" => scan_heroic(),
            #[cfg(not(target_os = "windows"))]
            "lutris" => scan_lutris(&paths.cache_dir),
            #[cfg(not(target_os = "windows"))]
            "faugus" => scan_faugus(&paths.cache_dir),
            #[cfg(not(target_os = "windows"))]
            "quiver" => scan_quiver(&paths.cache_dir),
            #[cfg(not(target_os = "windows"))]
            "decompbuddy" => scan_decompbuddy(&paths.cache_dir),
            "recomplauncher" => scan_recomp(&recomp_manual),
            _ => continue,
        };
        if let Some(p) = result.get("provider") {
            scanned_providers.push(p.clone());
        }
        if let Some(g) = result.get("games").and_then(|v| v.as_array()) {
            scanned_games.extend(g.clone());
        }
    }

    // Fusion avec les fournisseurs non rescannés
    let mut final_providers: Vec<Value> = Vec::new();
    if !requested.is_empty() {
        for p in &previous_providers {
            let pid = get_str(p, "id").to_lowercase();
            if !selected.iter().any(|s| *s == pid) && !scanned_providers.iter().any(|sp| get_str(sp, "id") == pid) {
                final_providers.push(p.clone());
            }
        }
    }
    final_providers.extend(scanned_providers.iter().cloned());
    // Windows : fournisseurs "planned" pour les stores non encore disponibles.
    // Linux : uniquement les launchers réellement disponibles sous Linux (Steam, Heroic, Lutris, Faugus, RecompLauncher).
    #[cfg(target_os = "windows")]
    for id in ["battlenet", "rockstar", "riot", "itch"] {
        if !final_providers.iter().any(|p| get_str(p, "id") == id) {
            final_providers.push(json!({
                "id": id, "storeId": id, "installed": false, "available": false, "gameCount": 0, "status": "planned",
                "installPath": "", "detectedThroughProvider": false
            }));
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        final_providers.retain(|p| {
            let pid = get_str(p, "id").to_lowercase();
            all_providers.contains(&pid.as_str())
        });
    }

    // Fusion des jeux : conserve artworks existants, titres et métadonnées précédentes
    let prev_by_key: std::collections::HashMap<String, Value> = previous_games.iter().map(|g| (get_str(g, "key"), g.clone())).collect();
    let mut final_games: Vec<Value> = Vec::new();
    if !requested.is_empty() {
        for g in &previous_games {
            let pid = { let p = get_str(g, "providerId"); if p.is_empty() { get_str(g, "storeId") } else { p } }.to_lowercase();
            if !selected.iter().any(|s| *s == pid) && !scanned_games.iter().any(|sg| get_str(sg, "key") == get_str(g, "key")) {
                final_games.push(g.clone());
            }
        }
    }
    for g in scanned_games {
        let key = get_str(&g, "key");
        let mut merged = prev_by_key.get(&key).cloned().unwrap_or_else(|| json!({}));
        if !merged.is_object() {
            merged = json!({});
        }
        let previous = merged.as_object().cloned().unwrap_or_default();
        let mut obj = g.as_object().cloned().unwrap_or_default();
        // conserve les champs précédents non fournis
        for (k, v) in &previous {
            if !obj.contains_key(k) {
                obj.insert(k.clone(), v.clone());
            }
        }
        // artworks : précédent s'il existe encore, sinon détecté
        let prev_arts = previous.get("artworks").and_then(|a| a.as_object()).cloned().unwrap_or_default();
        let det_arts = obj.get("artworks").and_then(|a| a.as_object()).cloned().unwrap_or_default();
        let mut arts = Map::new();
        for kind in ["cover", "hero", "header", "logo", "icon"] {
            let prev_path = prev_arts.get(kind).map(js_string_or_empty).unwrap_or_default();
            let det_path = det_arts.get(kind).map(js_string_or_empty).unwrap_or_default();
            let chosen = if !prev_path.trim().is_empty() && is_file(Path::new(prev_path.trim())) { prev_path } else { det_path };
            arts.insert(kind.to_string(), json!(self_resolve(&chosen)));
        }
        let prev_cover = prev_arts.get("cover").map(js_string_or_empty).unwrap_or_default();
        let prev_anim = prev_arts.get("animatedCover").cloned().unwrap_or_else(|| json!({}));
        let det_anim = det_arts.get("animatedCover").cloned().unwrap_or_else(|| json!({}));
        let candidate = if det_anim.as_object().map(|m| !m.is_empty()).unwrap_or(false) { det_anim } else { prev_anim };
        let source_matches = get_str(&candidate, "sourcePath") == arts.get("cover").map(js_string_or_empty).unwrap_or_default();
        arts.insert("animatedCover".into(), if source_matches { candidate } else { json!({}) });
        obj.insert("artworks".into(), Value::Object(arts));
        let search = {
            let prev_search = previous.get("artworkSearchName").map(js_string_or_empty).unwrap_or_default();
            let prev_title = previous.get("title").map(js_string_or_empty).unwrap_or_default();
            let detected_search = obj.get("artworkSearchName").map(js_string_or_empty).unwrap_or_default();
            let detected_title = obj.get("title").map(js_string_or_empty).unwrap_or_default();
            // Conserve une recherche personnalisée, mais remplace une recherche auto restée
            // calée sur l'ancien titre quand le scan fournit désormais un vrai nom de jeu
            // (ex. Quiver : slug du projet -> titre du jeu).
            let auto_stale = !prev_search.trim().is_empty()
                && prev_search.trim() == prev_title.trim()
                && !detected_title.trim().is_empty()
                && prev_title.trim() != detected_title.trim();
            if !auto_stale && !prev_search.trim().is_empty() {
                prev_search
            } else if !detected_search.trim().is_empty() {
                detected_search
            } else {
                detected_title
            }
        };
        obj.insert("artworkSearchName".into(), json!(search));
        let mut media = previous.get("media").and_then(|m| m.as_object()).cloned().unwrap_or_default();
        if let Some(m) = obj.get("media").and_then(|m| m.as_object()) {
            for (k, v) in m {
                media.insert(k.clone(), v.clone());
            }
        }
        obj.insert("media".into(), Value::Object(media));
        let mut metadata = previous.get("metadata").and_then(|m| m.as_object()).cloned().unwrap_or_default();
        if let Some(m) = obj.get("metadata").and_then(|m| m.as_object()) {
            for (k, v) in m {
                metadata.insert(k.clone(), v.clone());
            }
        }
        obj.insert("metadata".into(), Value::Object(metadata));
        // Le titre affiché reste le titre d'origine : les alias utilisateur sont appliqués par decorate.
        if let Some(prev_title) = previous.get("originalTitle").and_then(|v| v.as_str()) {
            if !prev_title.trim().is_empty() && obj.get("title").map(js_string_or_empty).is_some() {
                // on garde le titre scanné (source)
            }
        }
        final_games.push(Value::Object(obj));
    }

    #[cfg(not(target_os = "windows"))]
    {
        final_games.retain(|g| {
            let pid = { let p = get_str(g, "providerId"); if p.is_empty() { get_str(g, "storeId") } else { p } }.to_lowercase();
            all_providers.contains(&pid.as_str())
        });
    }
    // Recalcule gameCount des fournisseurs
    for p in final_providers.iter_mut() {
        let pid = get_str(p, "id").to_lowercase();
        if ["battlenet", "rockstar", "riot", "itch"].contains(&pid.as_str()) {
            continue;
        }
        let count = final_games.iter().filter(|g| {
            let gid = { let x = get_str(g, "providerId"); if x.is_empty() { get_str(g, "storeId") } else { x } }.to_lowercase();
            gid == pid
        }).count();
        if let Some(m) = p.as_object_mut() {
            m.insert("gameCount".into(), json!(count));
        }
    }

    Ok(json!({
        "scannedAt": now_iso(),
        "providers": final_providers,
        "games": final_games
    }))
}

fn self_resolve(value: &str) -> String {
    value.to_string()
}

// ---------------------------------------------------------------------------
// Fournisseurs Linux supplémentaires : Lutris et Faugus Launcher
// ---------------------------------------------------------------------------

fn xdg_config_home_dir() -> PathBuf {
    // Dans un Flatpak, XDG_CONFIG_HOME pointe vers ~/.var/app/<id>/config : les configurations
    // des launchers de l'hôte (Lutris, Faugus, Quiver…) restent dans ~/.config.
    if crate::flatpak::is_flatpak() {
        return home_dir().join(".config");
    }
    std::env::var_os("XDG_CONFIG_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| home_dir().join(".config"))
}

fn xdg_data_home_dir() -> PathBuf {
    if crate::flatpak::is_flatpak() {
        return home_dir().join(".local").join("share");
    }
    std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| home_dir().join(".local").join("share"))
}

fn expand_tilde_path(raw: &str) -> PathBuf {
    let value = raw.trim().trim_matches('"').trim_matches('\'');
    if value == "~" {
        return home_dir();
    }
    if let Some(rest) = value.strip_prefix("~/") {
        return home_dir().join(rest);
    }
    PathBuf::from(value)
}

fn safe_slug(value: &str) -> String {
    let slug: String = value
        .trim()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '-' })
        .collect();
    let slug = slug.trim_matches('-').to_string();
    if slug.is_empty() { "game".to_string() } else { slug.chars().take(80).collect() }
}

fn lutris_scalar(raw: &str) -> String {
    let v = raw.trim();
    let v = v.split(" #").next().unwrap_or(v).trim();
    if v.len() >= 2 && ((v.starts_with('\'') && v.ends_with('\'')) || (v.starts_with('"') && v.ends_with('"'))) {
        v[1..v.len() - 1].replace("''", "'")
    } else {
        v.to_string()
    }
}

fn lutris_flow_entries(raw: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let body = raw.trim().trim_start_matches('{').trim_end_matches('}');
    let mut parts: Vec<String> = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    for c in body.chars() {
        match quote {
            Some(q) => {
                current.push(c);
                if c == q { quote = None; }
            }
            None => {
                if c == '\'' || c == '"' {
                    quote = Some(c);
                    current.push(c);
                } else if c == ',' {
                    parts.push(current.clone());
                    current.clear();
                } else {
                    current.push(c);
                }
            }
        }
    }
    if !current.trim().is_empty() { parts.push(current); }
    for part in parts {
        if let Some((k, v)) = part.split_once(':') {
            out.push((k.trim().to_string(), lutris_scalar(v)));
        }
    }
    out
}

/// Parse minimal YAML Lutris (champs scalaires du jeu + maps `game:` / `wine:` en ligne ou blocs).
fn read_lutris_fields(path: &Path) -> Vec<(String, String)> {
    let Ok(text) = std::fs::read_to_string(path) else { return Vec::new() };
    let mut fields: Vec<(String, String)> = Vec::new();
    let mut section = String::new();
    for raw_line in text.lines() {
        let trimmed_start = raw_line.trim_start();
        if trimmed_start.is_empty() || trimmed_start.starts_with('#') || trimmed_start == "---" {
            continue;
        }
        let indent = raw_line.len() - trimmed_start.len();
        let line = trimmed_start.trim_end();
        let Some((key_raw, val_raw)) = line.split_once(':') else { continue };
        let key = key_raw.trim().trim_start_matches("- ").to_string();
        if key.is_empty() { continue; }
        let val = val_raw.trim();
        if indent == 0 {
            if val.is_empty() {
                section = key;
                continue;
            }
            if val.starts_with('{') {
                for (k, v) in lutris_flow_entries(val) {
                    fields.push((format!("{}.{}", key, k), v));
                }
                section.clear();
            } else {
                fields.push((key, lutris_scalar(val)));
                section.clear();
            }
        } else if !section.is_empty() {
            if val.starts_with('{') {
                for (k, v) in lutris_flow_entries(val) {
                    fields.push((format!("{}.{}.{}", section, key, k), v));
                }
            } else {
                fields.push((format!("{}.{}", section, key), lutris_scalar(val)));
            }
        }
    }
    fields
}

fn field_get<'a>(fields: &'a [(String, String)], key: &str) -> &'a str {
    fields.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str()).unwrap_or("")
}

fn copy_detected_source_cover(cache_dir: &Path, provider: &str, id: &str, candidates: &[PathBuf]) -> String {
    let Some(src) = candidates.iter().find(|p| is_file(p)) else { return String::new() };
    let ext = {
        let e = extension_of(&src.to_string_lossy());
        if matches!(e.as_str(), ".png" | ".jpg" | ".jpeg" | ".webp") { e } else { return String::new() }
    };
    let dir = cache_dir.join("source-artworks").join(provider).join("detected");
    let _ = std::fs::create_dir_all(&dir);
    let dest = dir.join(format!("{}-cover{}", safe_slug(id), ext));
    if std::fs::copy(src, &dest).is_err() {
        return String::new();
    }
    crate::media::optimize_source_artwork_file(&dest);
    self_resolve(&dest.to_string_lossy())
}

fn lutris_launcher_path() -> String {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = crate::flatpak::host_tool("lutris") { candidates.push(PathBuf::from(p)); }
    candidates.push(PathBuf::from("/usr/bin/lutris"));
    candidates.push(PathBuf::from("/var/lib/flatpak/exports/bin/net.lutris.Lutris"));
    candidates.push(home_dir().join(".local/share/flatpak/exports/bin/net.lutris.Lutris"));
    candidates.into_iter().find(|p| is_file(p)).map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
}

pub fn scan_lutris(cache_dir: &Path) -> Value {
    let mut dirs: Vec<PathBuf> = vec![
        xdg_data_home_dir().join("lutris").join("games"),
        xdg_config_home_dir().join("lutris").join("games"),
        home_dir().join(".var/app/net.lutris.Lutris/data/lutris/games"),
        home_dir().join(".var/app/net.lutris.Lutris/config/lutris/games"),
    ];
    dirs.sort();
    dirs.dedup();
    let launcher = lutris_launcher_path();
    let mut games: Vec<Value> = Vec::new();
    let mut seen_keys: std::collections::HashSet<String> = std::collections::HashSet::new();
    for dir in &dirs {
        let Ok(rd) = std::fs::read_dir(dir) else { continue };
        let mut files: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| {
            is_file(p) && matches!(extension_of(&p.to_string_lossy()).as_str(), ".yml" | ".yaml")
        }).collect();
        files.sort();
        for file in files {
            let fields = read_lutris_fields(&file);
            let title = field_get(&fields, "name").trim().to_string();
            let runner = field_get(&fields, "runner").trim().to_lowercase();
            let exe_raw = field_get(&fields, "game.exe").trim().to_string();
            if title.is_empty() || exe_raw.is_empty() {
                continue;
            }
            let supported_runner = matches!(runner.as_str(), "" | "wine" | "linux" | "winesteam" | "proton" | "wine-ge" | "wine-staging");
            if !supported_runner {
                continue;
            }
            let exe_path = expand_tilde_path(&exe_raw);
            let exe = normalize_display_path(&exe_path.to_string_lossy());
            let mut prefix = field_get(&fields, "game.prefix").trim().to_string();
            if prefix.is_empty() { prefix = field_get(&fields, "wine.prefix").trim().to_string(); }
            let directory = field_get(&fields, "directory").trim().to_string();
            let prefix = if !prefix.is_empty() {
                normalize_display_path(&expand_tilde_path(&prefix).to_string_lossy())
            } else if !directory.is_empty() && runner != "linux" {
                normalize_display_path(&expand_tilde_path(&directory).to_string_lossy())
            } else { String::new() };
            let install_path = if !directory.is_empty() {
                normalize_display_path(&expand_tilde_path(&directory).to_string_lossy())
            } else {
                exe_path.parent().map(|p| normalize_display_path(&p.to_string_lossy())).unwrap_or_default()
            };
            let slug = {
                let s = field_get(&fields, "slug").trim().to_string();
                if s.is_empty() {
                    file.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| title.clone())
                } else { s }
            };
            let external = safe_slug(&slug);
            let key = format!("lutris:{}", external);
            if !seen_keys.insert(key.clone()) { continue; }
            let args = field_get(&fields, "game.args").trim().to_string();
            let working_dir = {
                let w = field_get(&fields, "game.working_dir").trim().to_string();
                if w.is_empty() { exe_path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default() } else { normalize_display_path(&expand_tilde_path(&w).to_string_lossy()) }
            };
            let ext_lower = extension_of(&exe.to_lowercase());
            let launch_type = if matches!(ext_lower.as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com") { "exe" } else { "native" };
            let runner_profile = if runner == "linux" { "native" } else { "auto" };
            let cover = copy_detected_source_cover(cache_dir, "lutris", &external, &[
                home_dir().join(".cache/lutris/coverart").join(format!("{}.jpg", slug)),
                home_dir().join(".cache/lutris/coverart").join(format!("{}.png", slug)),
                home_dir().join(".cache/lutris/coverart").join(format!("{}.webp", slug)),
                home_dir().join(".local/share/lutris/coverart").join(format!("{}.jpg", slug)),
                xdg_data_home_dir().join("lutris/coverart").join(format!("{}.jpg", slug)),
            ]);
            let updated = std::fs::metadata(&file).ok().and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
            games.push(json!({
                "key": key,
                "providerId": "lutris",
                "storeId": "lutris",
                "externalId": external,
                "title": title,
                "artworkSearchName": title,
                "installPath": install_path,
                "executablePath": exe,
                "launchTarget": exe,
                "launchType": launch_type,
                "launchArgs": args,
                "launchCwd": working_dir,
                "lastUpdatedAt": updated,
                "artworks": { "cover": cover },
                "linux": {
                    "runner": runner_profile,
                    "prefix": prefix,
                    "useUmu": runner_profile != "native",
                    "gameId": if runner_profile != "native" { format!("umu-lutris-{}", external) } else { String::new() },
                    "launchArgs": ""
                },
                "metadata": { "lutrisRunner": runner, "slug": slug }
            }));
        }
    }
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    let installed = !launcher.is_empty() || !games.is_empty();
    json!({
        "provider": {
            "id": "lutris", "storeId": "lutris", "installed": installed, "available": true,
            "gameCount": games.len(),
            "status": if !installed { "not-installed" } else { "ready" },
            "installPath": launcher
        },
        "games": games
    })
}

fn faugus_games_json_paths() -> Vec<PathBuf> {
    let mut paths = vec![
        // Faugus récent : XDG_DATA_HOME/faugus-launcher/games.json
        xdg_data_home_dir().join("faugus-launcher").join("games.json"),
        home_dir().join(".local/share/faugus-launcher/games.json"),
        // Faugus ancien : ~/.config/faugus-launcher/games.json
        xdg_config_home_dir().join("faugus-launcher").join("games.json"),
        home_dir().join(".config/faugus-launcher/games.json"),
        // Flatpak
        home_dir().join(".var/app/io.github.Faugus.faugus-launcher/data/faugus-launcher/games.json"),
        home_dir().join(".var/app/io.github.Faugus.faugus-launcher/config/faugus-launcher/games.json"),
    ];
    paths.sort();
    paths.dedup();
    paths
}

fn faugus_launcher_path() -> String {
    let mut candidates: Vec<PathBuf> = Vec::new();
    for name in ["faugus-launcher", "faugus"] {
        if let Some(p) = crate::flatpak::host_tool(name) { candidates.push(PathBuf::from(p)); }
    }
    candidates.push(PathBuf::from("/usr/bin/faugus-launcher"));
    candidates.push(PathBuf::from("/usr/bin/faugus"));
    candidates.push(PathBuf::from("/var/lib/flatpak/exports/bin/io.github.Faugus.faugus-launcher"));
    candidates.push(home_dir().join(".local/share/flatpak/exports/bin/io.github.Faugus.faugus-launcher"));
    candidates.into_iter().find(|p| is_file(p)).map(|p| p.to_string_lossy().to_string()).unwrap_or_default()
}

pub fn scan_faugus(cache_dir: &Path) -> Value {
    let launcher = faugus_launcher_path();
    let mut games: Vec<Value> = Vec::new();
    let mut seen_keys: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut found_file = false;
    for file in faugus_games_json_paths() {
        if !is_file(&file) { continue; }
        found_file = true;
        let Some(Value::Array(items)) = read_json_file(&file) else { continue };
        for item in items {
            if !item.is_object() || truthy(&item["hidden"]).then_some(true).unwrap_or(false) {
                continue;
            }
            let title = sanitize_game_title(&get_str(&item, "title"));
            let raw_path = get_str(&item, "path").trim().to_string();
            if title.is_empty() || raw_path.is_empty() {
                continue;
            }
            let prefix_raw = get_str(&item, "prefix").trim().to_string();
            let prefix = if prefix_raw.is_empty() { String::new() } else { normalize_display_path(&expand_tilde_path(&prefix_raw).to_string_lossy()) };
            let exe_path = {
                let p = expand_tilde_path(&raw_path);
                if p.is_absolute() { p } else if !prefix.is_empty() { PathBuf::from(&prefix).join(p) } else { p }
            };
            let exe = normalize_display_path(&exe_path.to_string_lossy());
            let gameid = get_str(&item, "gameid").trim().to_string();
            let external = safe_slug(if gameid.is_empty() { &title } else { &gameid });
            let key = format!("faugus:{}", external);
            if !seen_keys.insert(key.clone()) { continue; }
            let launch_arguments = get_str(&item, "launch_arguments").trim().to_string();
            let game_arguments = get_str(&item, "game_arguments").trim().to_string();
            let ext_lower = extension_of(&exe.to_lowercase());
            let launch_type = if matches!(ext_lower.as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com") { "exe" } else { "native" };
            let runner_lower = get_str(&item, "runner").trim().to_lowercase();
            let runner_profile = if runner_lower == "wine" { "wine" } else if launch_type == "native" { "native" } else { "auto" };
            let umu_game_id = if gameid.is_empty() { String::new() } else if gameid.to_lowercase().starts_with("umu-") { gameid.clone() } else { format!("umu-{}", safe_slug(&gameid)) };
            let working_dir = exe_path.parent().map(|p| normalize_display_path(&p.to_string_lossy())).unwrap_or_default();
            let banner = {
                let b = get_str(&item, "banner").trim().to_string();
                let cover = get_str(&item, "cover").trim().to_string();
                let mut cands: Vec<PathBuf> = Vec::new();
                for raw in [&cover, &b] {
                    if raw.is_empty() { continue; }
                    let bp = expand_tilde_path(raw);
                    if bp.is_absolute() { cands.push(bp); }
                }
                let base_dirs = [
                    xdg_data_home_dir().join("faugus-launcher"),
                    home_dir().join(".local/share/faugus-launcher"),
                    xdg_config_home_dir().join("faugus-launcher"),
                    home_dir().join(".config/faugus-launcher"),
                    home_dir().join(".var/app/io.github.Faugus.faugus-launcher/data/faugus-launcher"),
                    home_dir().join(".var/app/io.github.Faugus.faugus-launcher/config/faugus-launcher"),
                ];
                for base in &base_dirs {
                    for sub in ["covers", "banners"] {
                        for ext in ["png", "jpg", "jpeg", "webp"] {
                            cands.push(base.join(sub).join(format!("{}.{}", external, ext)));
                            if !gameid.is_empty() {
                                cands.push(base.join(sub).join(format!("{}.{}", safe_slug(&gameid), ext)));
                                cands.push(base.join(sub).join(format!("{}.{}", gameid, ext)));
                            }
                        }
                    }
                }
                copy_detected_source_cover(cache_dir, "faugus", &external, &cands)
            };
            games.push(json!({
                "key": key,
                "providerId": "faugus",
                "storeId": "faugus",
                "externalId": external,
                "title": title,
                "artworkSearchName": title,
                "installPath": prefix.clone(),
                "executablePath": exe,
                "launchTarget": exe,
                "launchType": launch_type,
                "launchArgs": game_arguments,
                "launchCwd": working_dir,
                "lastUpdatedAt": std::fs::metadata(&file).ok().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0),
                "artworks": { "cover": banner },
                "linux": {
                    "runner": runner_profile,
                    "prefix": prefix,
                    "useUmu": runner_profile != "wine" && runner_profile != "native",
                    "gameId": umu_game_id,
                    "launchArgs": launch_arguments
                },
                "metadata": { "faugusGameId": gameid, "faugusRunner": get_str(&item, "runner") }
            }));
        }
    }
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    let installed = !launcher.is_empty() || found_file || !games.is_empty();
    json!({
        "provider": {
            "id": "faugus", "storeId": "faugus", "installed": installed, "available": true,
            "gameCount": games.len(),
            "status": if !installed { "not-installed" } else { "ready" },
            "installPath": launcher
        },
        "games": games
    })
}

// ---------------------------------------------------------------------------
// Quiver Launcher et Decomp Buddy (Linux)
// ---------------------------------------------------------------------------

fn resolve_any_path(raw: &str, base: &Path) -> String {
    let value = raw.trim();
    if value.is_empty() {
        return String::new();
    }
    let p = expand_tilde_path(value);
    if p.is_absolute() {
        normalize_display_path(&p.to_string_lossy())
    } else {
        normalize_display_path(&base.join(p).to_string_lossy())
    }
}

fn path_is_executable_file(p: &Path) -> bool {
    let Ok(meta) = std::fs::metadata(p) else { return false };
    if !meta.is_file() {
        return false;
    }
    let lower = p.to_string_lossy().to_lowercase();
    if lower.ends_with(".exe") || lower.ends_with(".bat") || lower.ends_with(".cmd") {
        return true;
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if meta.permissions().mode() & 0o111 == 0 {
            return false;
        }
        !matches!(extension_of(&lower).as_str(), ".txt" | ".json" | ".ini" | ".png" | ".jpg" | ".jpeg" | ".ico" | ".dll" | ".so" | ".md" | ".cue" | ".iso" | ".zip" | ".7z" | ".pdf" | ".xml" | ".yml" | ".yaml")
    }
    #[cfg(not(unix))]
    {
        lower.ends_with(".exe") || lower.ends_with(".bat") || lower.ends_with(".cmd")
    }
}

fn find_program_in_folder(folder: &Path, hint: Option<&str>, prefer_windows: bool) -> Option<PathBuf> {
    if !folder.is_dir() {
        return None;
    }
    let mut files: Vec<(usize, usize, String, PathBuf)> = Vec::new();
    let mut stack: Vec<(PathBuf, usize)> = vec![(folder.to_path_buf(), 0)];
    while let Some((dir, depth)) = stack.pop() {
        if depth > 3 {
            continue;
        }
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for entry in rd.flatten() {
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            let lower = name.to_lowercase();
            if path.is_dir() {
                if name.starts_with('.') || matches!(lower.as_str(), "source" | "game files" | "mods" | "node_modules" | "redist" | "_commonredist") {
                    continue;
                }
                stack.push((path, depth + 1));
                continue;
            }
            if !path.is_file() {
                continue;
            }
            let ext = extension_of(&lower);
            let windows_file = matches!(ext.as_str(), ".exe" | ".bat" | ".cmd");
            let ok = if prefer_windows { windows_file } else { windows_file || path_is_executable_file(&path) };
            if !ok {
                continue;
            }
            if !prefer_windows && matches!(ext.as_str(), ".sh" | ".py") && hint.is_none() {
                // Les scripts restent acceptés s'ils sont le seul programme, mais moins prioritaires.
            }
            let penalty = if ["launcher", "setup", "uninstall", "crash", "rexiso", "vcredist", "dxsetup"].iter().any(|w| lower.contains(w)) { 1 } else { 0 };
            let script_penalty = if !prefer_windows && matches!(ext.as_str(), ".sh" | ".py") { 1 } else { 0 };
            files.push((penalty + script_penalty, depth * 1000 + path.components().count(), lower, path));
        }
    }
    if let Some(h) = hint.map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty()) {
        if let Some(hit) = files.iter().find(|(_, _, lower, _)| *lower == h) {
            return Some(hit.3.clone());
        }
        let stem = h.trim_end_matches(".exe");
        if let Some(hit) = files.iter().find(|(_, _, lower, _)| lower.starts_with(stem)) {
            return Some(hit.3.clone());
        }
    }
    files.sort_by(|a, b| a.0.cmp(&b.0).then(a.1.cmp(&b.1)));
    files.into_iter().next().map(|f| f.3)
}

fn scan_launcher_executable(candidates: &[PathBuf]) -> bool {
    candidates.iter().any(|p| is_file(p))
}

fn appimage_candidates_in(folder: &Path, needle: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(folder) else { return out };
    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let lower = name.to_lowercase();
        if lower.ends_with(".appimage") && lower.contains(needle) {
            out.push(entry.path());
        }
    }
    out.sort();
    out
}

fn quiver_data_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![
        xdg_data_home_dir().join("com.quiverlauncher.app"),
        home_dir().join(".local/share/com.quiverlauncher.app"),
        home_dir().join(".var/app/com.quiverlauncher.QuiverLauncher/data/com.quiverlauncher.app"),
        home_dir().join(".var/app/com.quiverlauncher.QuiverLauncher/config/com.quiverlauncher.app"),
        xdg_data_home_dir().join("QuiverLauncher"),
    ];
    dirs.sort();
    dirs.dedup();
    dirs
}

fn quiver_launcher_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for name in ["quiver-launcher", "quiver", "QuiverLauncher"] {
        if let Some(p) = crate::flatpak::host_tool(name) { out.push(PathBuf::from(p)); }
    }
    out.extend(appimage_candidates_in(&home_dir().join("Applications"), "quiver"));
    out.extend(appimage_candidates_in(&home_dir().join("AppImages"), "quiver"));
    out.push(PathBuf::from("/opt/QuiverLauncher/QuiverLauncher"));
    out.push(PathBuf::from("/var/lib/flatpak/exports/bin/com.quiverlauncher.QuiverLauncher"));
    out.push(home_dir().join(".local/share/flatpak/exports/bin/com.quiverlauncher.QuiverLauncher"));
    out
}

fn quiver_catalog_game_title(entry: &Value) -> String {
    let games = entry.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let wanted_id = get_str(entry, "gameId").trim().to_string();
    let picked = if !wanted_id.is_empty() {
        games.iter().find(|g| get_str(g, "id").trim() == wanted_id).cloned()
    } else { None };
    let mut found = picked.map(|g| get_str(&g, "title")).unwrap_or_default();
    if found.trim().is_empty() {
        if let Some(first) = games.first() {
            found = get_str(first, "title");
        }
    }
    if found.trim().is_empty() { found = get_str(entry, "name"); }
    if found.trim().is_empty() { found = get_str(entry, "projectName"); }
    found.trim().to_string()
}

fn quiver_catalog_map(data_dir: &Path) -> Map<String, Value> {
    match read_json_file(&data_dir.join("catalog.json")) {
        Some(Value::Object(o)) => o,
        _ => Map::new(),
    }
}

/// Migration douce du cache : remplace les anciens titres Quiver (slugs de projet)
/// par les noms de jeux du catalogue, sans écraser une recherche personnalisée.
pub fn migrate_quiver_titles(cache: &mut Value) -> bool {
    let mut titles: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for data_dir in quiver_data_dirs() {
        let catalog = quiver_catalog_map(&data_dir);
        if catalog.is_empty() { continue; }
        for (id, entry) in catalog {
            let title = sanitize_game_title(&quiver_catalog_game_title(&entry));
            if !title.is_empty() {
                titles.entry(id).or_insert(title);
            }
        }
        if !titles.is_empty() { break; }
    }
    if titles.is_empty() { return false; }
    let mut changed = false;
    if let Some(games) = cache.get_mut("games").and_then(|v| v.as_array_mut()) {
        for g in games.iter_mut() {
            let is_quiver = g.get("providerId").and_then(|v| v.as_str()).map(|p| p.eq_ignore_ascii_case("quiver")).unwrap_or(false);
            if !is_quiver { continue; }
            let qid = g.pointer("/metadata/quiverId").and_then(|v| v.as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty())
                .or_else(|| g.get("externalId").and_then(|v| v.as_str()).map(|s| s.trim().to_string()))
                .unwrap_or_default();
            let new_title = match titles.get(&qid) { Some(t) => t.clone(), None => continue };
            let old_title = g.get("title").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
            let old_search = g.get("artworkSearchName").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
            let mut update_title = false;
            let mut update_search = false;
            if old_title != new_title { update_title = true; }
            if old_search.is_empty() || old_search == old_title {
                if old_search != new_title { update_search = true; }
            }
            if let Some(obj) = g.as_object_mut() {
                if update_title { obj.insert("title".into(), json!(new_title)); changed = true; }
                if update_search { obj.insert("artworkSearchName".into(), json!(new_title)); changed = true; }
            }
        }
    }
    changed
}

/// Joker simple (`*`, `?`) pour les noms de programmes du manifeste recomplauncher.json.
fn quiver_wildcard_match(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.chars().collect();
    let t: Vec<char> = text.chars().collect();
    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star: Option<usize> = None;
    let mut mark = 0usize;
    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star = Some(pi);
            mark = ti;
            pi += 1;
        } else if let Some(s) = star {
            pi = s + 1;
            mark += 1;
            ti = mark;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' { pi += 1; }
    pi == p.len()
}

fn quiver_resolve_program(folder: &Path, candidate: &str) -> Option<PathBuf> {
    let c = candidate.trim();
    if c.is_empty() { return None; }
    let raw = if Path::new(c).is_absolute() { PathBuf::from(c) } else { folder.join(c) };
    if raw.is_file() { return Some(raw); }
    if c.contains('*') || c.contains('?') {
        let dir = raw.parent().unwrap_or(folder);
        let pattern = raw.file_name()?.to_string_lossy().to_string();
        let mut matches: Vec<PathBuf> = std::fs::read_dir(dir).ok()?.flatten()
            .map(|e| e.path())
            .filter(|p| p.is_file() && quiver_wildcard_match(&pattern, &p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()))
            .collect();
        matches.sort();
        return matches.into_iter().next();
    }
    None
}

fn quiver_quote_arg(arg: &str) -> String {
    let a = arg.trim();
    if !a.is_empty() && a.chars().all(|c| c.is_ascii_alphanumeric() || "-_./:=@%+,^".contains(c)) {
        a.to_string()
    } else if !a.contains('\'') {
        format!("'{}'", a)
    } else {
        format!("\"{}\"", a.replace('"', ""))
    }
}

/// Manifeste `recomplauncher.json` d'un port Quiver : `start.program` liste les
/// programmes de lancement (souvent Windows puis Linux) et `start.args`/`start.env`
/// complètent la commande. Sans cela, Weeegus choisissait le premier binaire brut
/// du dossier (ex. RunAndGun, inutilisable sans son script Jouer.sh).
fn quiver_recomp_start(folder: &Path) -> (Option<PathBuf>, Vec<String>, Vec<(String, String)>) {
    let Some(manifest) = read_json_file(&folder.join("recomplauncher.json")) else {
        return (None, Vec::new(), Vec::new());
    };
    let Some(start) = manifest.get("start") else {
        return (None, Vec::new(), Vec::new());
    };
    let programs: Vec<String> = start.get("program").and_then(|v| v.as_array())
        .map(|a| a.iter().map(js_string_or_empty).filter(|s| !s.trim().is_empty()).collect())
        .unwrap_or_default();
    let args: Vec<String> = start.get("args").and_then(|v| v.as_array())
        .map(|a| a.iter().map(js_string_or_empty).filter(|s| !s.trim().is_empty()).collect())
        .unwrap_or_default();
    let mut env_out: Vec<(String, String)> = Vec::new();
    if let Some(env) = start.get("env").and_then(|v| v.as_object()) {
        let install = folder.to_string_lossy().to_string();
        for (key, value) in env {
            let raw = js_string_or_empty(value);
            if raw.trim().is_empty() { continue; }
            let resolved = raw.replace("{install}", &install);
            // Les entrées `{input:...}` dépendent des fichiers fournis à Quiver : on ne
            // devine pas leur emplacement, le script de lancement du port s'en charge.
            if resolved.contains('{') || resolved.contains('}') { continue; }
            if key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && key.chars().next().map(|c| c.is_ascii_alphabetic() || c == '_').unwrap_or(false) {
                env_out.push((key.clone(), resolved));
            }
        }
    }
    let is_win_candidate = |p: &str| matches!(extension_of(&p.to_lowercase()).as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com");
    let mut existing: Vec<(bool, usize, PathBuf)> = Vec::new();
    for (idx, cand) in programs.iter().enumerate() {
        if let Some(path) = quiver_resolve_program(folder, cand) {
            existing.push((is_win_candidate(cand), idx, path));
        }
    }
    let prefer_windows = cfg!(target_os = "windows");
    existing.sort_by(|a, b| {
        let a_pref = if prefer_windows { a.0 } else { !a.0 };
        let b_pref = if prefer_windows { b.0 } else { !b.0 };
        b_pref.cmp(&a_pref).then(a.1.cmp(&b.1))
    });
    (existing.into_iter().next().map(|e| e.2), args, env_out)
}

pub fn scan_quiver(cache_dir: &Path) -> Value {
    let _ = cache_dir;
    let launcher = quiver_launcher_candidates().into_iter().find(|p| is_file(p)).map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    let mut games: Vec<Value> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut found_data = false;
    for data_dir in quiver_data_dirs() {
        let installs_path = data_dir.join("installs.json");
        let library_path = data_dir.join("library.json");
        if !is_file(&installs_path) && !is_file(&library_path) {
            continue;
        }
        found_data = true;
        // Base portable : <racine>/data + portable.txt
        let base = if data_dir.file_name().map(|n| n == "data").unwrap_or(false) && data_dir.parent().map(|p| p.join("portable.txt").exists()).unwrap_or(false) {
            data_dir.parent().map(|p| p.to_path_buf()).unwrap_or_else(|| data_dir.clone())
        } else {
            data_dir.clone()
        };
        let apps_dir = read_json_file(&data_dir.join("apps-folder.json"))
            .and_then(|v| v.get("path").map(js_string_or_empty))
            .filter(|s| !s.trim().is_empty())
            .map(|s| PathBuf::from(resolve_any_path(&s, &base)))
            .unwrap_or_else(|| data_dir.join("apps"));
        let library_items: Vec<Value> = match read_json_file(&library_path) {
            Some(Value::Array(a)) => a,
            Some(Value::Object(o)) => o.get("items").and_then(|v| v.as_array()).cloned().unwrap_or_default(),
            _ => Vec::new(),
        };
        let installs = match read_json_file(&installs_path) {
            Some(Value::Object(o)) => o,
            _ => Map::new(),
        };
        let catalog = quiver_catalog_map(&data_dir);
        for (id, install) in installs {
            let obj = match install.as_object() { Some(o) => o, None => continue };
            let item = library_items.iter().find(|it| get_str(it, "id") == id);
            let local = item.and_then(|it| it.get("local"));
            let overrides = item.and_then(|it| it.get("overrides"));
            let title = {
                let mut t = overrides.map(|o| get_str(o, "name")).unwrap_or_default();
                if t.trim().is_empty() { t = local.map(|l| get_str(l, "name")).unwrap_or_default(); }
                // Nom du jeu (et non le nom du projet/slug) : indispensable pour le scraping SteamGridDB.
                if t.trim().is_empty() {
                    if let Some(entry) = catalog.get(&id) {
                        t = quiver_catalog_game_title(entry);
                    }
                }
                if t.trim().is_empty() { t = item.map(|it| get_str(it, "slug")).unwrap_or_default(); }
                if t.trim().is_empty() { t = get_str(&Value::Object(obj.clone()), "folder"); }
                if t.trim().is_empty() { t = id.rsplit(':').next().unwrap_or(&id).to_string(); }
                sanitize_game_title(&t)
            };
            if title.is_empty() { continue; }
            let launch = obj.get("launch").cloned().unwrap_or_else(|| json!({}));
            let folder_raw = get_str(&Value::Object(obj.clone()), "dir");
            let mut folder = if !folder_raw.trim().is_empty() {
                PathBuf::from(resolve_any_path(&folder_raw, &base))
            } else {
                let folder_name = get_str(&Value::Object(obj.clone()), "folder");
                let safe_folder = if folder_name.trim().is_empty() { safe_slug(id.rsplit(':').next().unwrap_or(&id)) } else { folder_name };
                apps_dir.join(safe_folder)
            };
            if let Some(l) = local {
                if get_str(l, "kind") == "folder" {
                    let lf = get_str(l, "folder");
                    if !lf.trim().is_empty() { folder = PathBuf::from(resolve_any_path(&lf, &base)); }
                }
            }
            let runner_kind = launch.get("runner").and_then(|r| r.get("kind")).map(js_string_or_empty).unwrap_or_default().to_lowercase();
            let proton_path = launch.get("runner").and_then(|r| r.get("path")).map(js_string_or_empty).unwrap_or_default();
            let mut program = String::new();
            let mut launch_args = String::new();
            let mut launch_env_spec = String::new();
            if let Some(l) = local {
                if get_str(l, "kind") == "program" {
                    program = resolve_any_path(&get_str(l, "path"), &base);
                }
            }
            if program.trim().is_empty() {
                let (recomp_program, recomp_args, recomp_env) = quiver_recomp_start(&folder);
                if let Some(p) = recomp_program {
                    program = p.to_string_lossy().to_string();
                    launch_args = recomp_args.iter().map(|a| quiver_quote_arg(a)).collect::<Vec<_>>().join(" ");
                    launch_env_spec = recomp_env.iter()
                        .map(|(k, v)| format!("{}=\"{}\"", k, v.replace('"', "'")))
                        .collect::<Vec<_>>().join(" ");
                }
            }
            if program.trim().is_empty() {
                let chosen = get_str(&launch, "executable");
                if !chosen.trim().is_empty() {
                    program = if Path::new(&chosen).is_absolute() || chosen.starts_with('~') {
                        resolve_any_path(&chosen, &base)
                    } else {
                        resolve_any_path(&chosen, &folder)
                    };
                }
            }
            if program.trim().is_empty() {
                let p = get_str(&Value::Object(obj.clone()), "program");
                if !p.trim().is_empty() {
                    program = resolve_any_path(&p, &base);
                }
            }
            let installs_wine = obj.get("wine").map(truthy).unwrap_or(false);
            let prefer_windows = installs_wine || matches!(runner_kind.as_str(), "wine" | "proton");
            let mut program_path = PathBuf::from(&program);
            if program.trim().is_empty() || !program_path.is_file() {
                if let Some(exes) = obj.get("executables").and_then(|v| v.as_array()) {
                    for exe in exes.iter().map(js_string_or_empty) {
                        if let Some(cand) = quiver_resolve_program(&folder, exe.trim()) {
                            program = cand.to_string_lossy().to_string();
                            program_path = cand;
                            break;
                        }
                    }
                }
            }
            if program.trim().is_empty() || !program_path.is_file() {
                if let Some(found) = find_program_in_folder(&folder, None, prefer_windows) {
                    program_path = found.clone();
                    program = found.to_string_lossy().to_string();
                }
            }
            if program.trim().is_empty() || !program_path.is_file() {
                continue;
            }
            let ext = extension_of(&program.to_lowercase());
            let is_windows_program = installs_wine || matches!(runner_kind.as_str(), "wine" | "proton") || matches!(ext.as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com");
            let direct = runner_kind == "direct";
            let launch_type = if is_windows_program && !direct { "exe" } else { "native" };
            let mut prefix = resolve_any_path(&get_str(&launch, "prefix"), &folder);
            if prefix.is_empty() && is_windows_program && runner_kind == "proton" {
                let p = data_dir.join("proton").join(safe_slug(&get_str(&Value::Object(obj.clone()), "folder")));
                prefix = p.to_string_lossy().to_string();
            }
            if prefix.is_empty() && is_windows_program && runner_kind == "wine" {
                prefix = home_dir().join(".wine").to_string_lossy().to_string();
            }
            let runner = if direct {
                "native"
            } else if runner_kind == "wine" {
                "wine"
            } else if runner_kind == "proton" {
                "proton"
            } else if is_windows_program {
                "auto"
            } else {
                "native"
            };
            let proton = if runner_kind == "proton" { resolve_any_path(&proton_path, &base) } else { String::new() };
            let command = get_str(&launch, "command");
            let linux_launch_args = [launch_env_spec.trim(), command.trim()]
                .iter().filter(|s| !s.is_empty()).cloned().collect::<Vec<_>>().join(" ");
            let external = safe_slug(&id.replace(':', "-"));
            let key = format!("quiver:{}", external);
            if !seen.insert(key.clone()) { continue; }
            let updated = obj.get("installedAt").and_then(js_number).or_else(|| obj.get("updatedAt").and_then(js_number)).map(|n| n as i64).unwrap_or(0);
            games.push(json!({
                "key": key,
                "providerId": "quiver",
                "storeId": "quiver",
                "externalId": external,
                "title": title,
                "artworkSearchName": title,
                "installPath": folder.to_string_lossy(),
                "executablePath": program,
                "launchTarget": program,
                "launchType": launch_type,
                "launchArgs": launch_args,
                "launchCwd": folder.to_string_lossy(),
                "lastUpdatedAt": updated,
                "artworks": {},
                "linux": {
                    "runner": runner,
                    "proton": proton,
                    "prefix": prefix,
                    "useUmu": runner == "auto",
                    "launchArgs": linux_launch_args
                },
                "metadata": { "quiverId": id, "quiverVersion": get_str(&Value::Object(obj.clone()), "version") }
            }));
        }
    }
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    let installed = !launcher.is_empty() || found_data || !games.is_empty();
    json!({
        "provider": {
            "id": "quiver", "storeId": "quiver", "installed": installed, "available": true,
            "gameCount": games.len(), "status": if !installed { "not-installed" } else { "ready" },
            "installPath": launcher
        },
        "games": games
    })
}

fn decompbuddy_userdata_dirs() -> Vec<PathBuf> {
    let config = xdg_config_home_dir();
    let mut dirs = vec![
        config.join("Decomp Buddy"),
        config.join("decomp-buddy"),
        home_dir().join(".config/Decomp Buddy"),
        home_dir().join(".config/decomp-buddy"),
        home_dir().join(".var/app/com.tanookistudios.decompbuddy/config/Decomp Buddy"),
        home_dir().join(".var/app/com.tanookistudios.decompbuddy/config/decomp-buddy"),
        home_dir().join(".var/app/com.tanookistudios.decompbuddy/config"),
    ];
    dirs.sort();
    dirs.dedup();
    dirs
}

fn decompbuddy_launcher_candidates() -> Vec<PathBuf> {
    let mut out = Vec::new();
    for name in ["decomp-buddy", "decompbuddy", "DecompBuddy"] {
        if let Some(p) = crate::flatpak::host_tool(name) { out.push(PathBuf::from(p)); }
    }
    out.extend(appimage_candidates_in(&home_dir().join("Applications"), "decomp"));
    out.extend(appimage_candidates_in(&home_dir().join("AppImages"), "decomp"));
    out.push(PathBuf::from("/opt/Decomp Buddy/decomp-buddy"));
    out.push(PathBuf::from("/var/lib/flatpak/exports/bin/com.tanookistudios.decompbuddy"));
    out.push(home_dir().join(".local/share/flatpak/exports/bin/com.tanookistudios.decompbuddy"));
    out
}

pub fn scan_decompbuddy(cache_dir: &Path) -> Value {
    let launcher = decompbuddy_launcher_candidates().into_iter().find(|p| is_file(p)).map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    let mut settings: Option<Value> = None;
    for dir in decompbuddy_userdata_dirs() {
        if let Some(v) = read_json_file(&dir.join("settings.json")) {
            if v.is_object() { settings = Some(v); break; }
        }
    }
    let home = home_dir();
    let install_dir = settings.as_ref().and_then(|s| s.get("installDir").map(js_string_or_empty)).filter(|v| !v.trim().is_empty())
        .map(|v| PathBuf::from(resolve_any_path(&v, &home))).unwrap_or_else(|| home.join("Games").join("Decomp Buddy"));
    let transfer_dir = settings.as_ref().and_then(|s| {
        let t = s.get("transferDir").map(js_string_or_empty).unwrap_or_default();
        let chosen = if t.trim().is_empty() { s.get("outDir").map(js_string_or_empty).unwrap_or_default() } else { t };
        if chosen.trim().is_empty() { None } else { Some(chosen) }
    }).map(|v| PathBuf::from(resolve_any_path(&v, &home)))
        .unwrap_or_else(|| home.join("Downloads").join("Transfer to PC"));
    let mut library_dirs: Vec<PathBuf> = vec![install_dir.clone(), transfer_dir, install_dir.join("Console Games")];
    if let Some(folders) = settings.as_ref().and_then(|s| s.get("libraryFolders")).and_then(|v| v.as_array()) {
        for f in folders.iter().map(js_string_or_empty) {
            if !f.trim().is_empty() { library_dirs.push(PathBuf::from(resolve_any_path(&f, &home))); }
        }
    }
    library_dirs.sort();
    library_dirs.dedup();
    let mut games: Vec<Value> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    for dir in &library_dirs {
        let Ok(rd) = std::fs::read_dir(dir) else { continue };
        for entry in rd.flatten() {
            let folder = entry.path();
            if !folder.is_dir() { continue; }
            let manifest_path = folder.join("decomp-buddy.json");
            let Some(manifest) = read_json_file(&manifest_path) else { continue };
            let folder_name = folder.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            let title = {
                let mut t = get_str(&manifest, "displayName");
                if t.trim().is_empty() { t = manifest.pointer("/plan/game_title").map(js_string_or_empty).unwrap_or_default(); }
                if t.trim().is_empty() { t = folder_name.clone(); }
                sanitize_game_title(&t)
            };
            if title.is_empty() { continue; }
            let target = get_str(&manifest, "target").to_lowercase();
            let target = if target.is_empty() { "windows".to_string() } else { target };
            let hint = manifest.pointer("/plan/build/executable").map(js_string_or_empty).unwrap_or_default();
            let prefer_windows = target == "windows" || !hint.trim().is_empty() && hint.to_lowercase().ends_with(".exe");
            let Some(program) = find_program_in_folder(&folder, if hint.trim().is_empty() { None } else { Some(&hint) }, prefer_windows) else { continue };
            let program_str = normalize_display_path(&program.to_string_lossy());
            let ext = extension_of(&program_str.to_lowercase());
            let is_windows_program = target == "windows" || matches!(ext.as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com");
            let launch_args = get_str(&manifest, "launchArgs");
            let slug = safe_slug(&format!("{}-{:x}", folder_name, crc32fast::hash(folder.to_string_lossy().as_bytes())));
            let key = format!("decompbuddy:{}", slug);
            if !seen.insert(key.clone()) { continue; }
            let cover = copy_detected_source_cover(cache_dir, "decompbuddy", &slug, &[
                folder.join("artwork.png"), folder.join("artwork.jpg"), folder.join("folder.ico"),
            ]);
            let updated = std::fs::metadata(&manifest_path).ok().and_then(|m| m.modified().ok()).and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
            games.push(json!({
                "key": key,
                "providerId": "decompbuddy",
                "storeId": "decompbuddy",
                "externalId": slug,
                "title": title,
                "artworkSearchName": title,
                "installPath": folder.to_string_lossy(),
                "executablePath": program_str,
                "launchTarget": program_str,
                "launchType": if is_windows_program { "exe" } else { "native" },
                "launchArgs": launch_args,
                "launchCwd": folder.to_string_lossy(),
                "lastUpdatedAt": updated,
                "artworks": { "cover": cover },
                "linux": {
                    "runner": if is_windows_program { "auto" } else { "native" },
                    "useUmu": is_windows_program,
                    "prefix": "",
                    "launchArgs": ""
                },
                "metadata": { "decompStatus": get_str(&manifest, "status"), "decompTarget": target, "repo": get_str(&manifest, "repo"), "repoUrl": get_str(&manifest, "repoUrl") }
            }));
        }
    }
    games.sort_by(|a, b| get_str(a, "title").to_lowercase().cmp(&get_str(b, "title").to_lowercase()));
    let installed = !launcher.is_empty() || settings.is_some() || library_dirs.iter().any(|d| d.is_dir()) || !games.is_empty();
    json!({
        "provider": {
            "id": "decompbuddy", "storeId": "decompbuddy", "installed": installed, "available": true,
            "gameCount": games.len(), "status": if !installed { "not-installed" } else { "ready" },
            "installPath": launcher
        },
        "games": games
    })
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quiver_recomp_manifest_resolves_program_args_and_env() {
        let dir = std::env::temp_dir().join(format!("weeegus-quiver-recomp-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("data")).unwrap();
        std::fs::write(dir.join("Start.cmd"), "echo off").unwrap();
        std::fs::write(dir.join("Jouer.sh"), "#!/bin/sh\n").unwrap();
        std::fs::write(
            dir.join("recomplauncher.json"),
            r#"{ "format": 1, "start": { "program": ["Start.cmd", "Jouer.sh"], "args": ["--play"], "env": { "NX_DATA_ROOT": "{install}/data", "RG_GAME": "{input:game}" } } }"#,
        ).unwrap();
        let (program, args, env) = quiver_recomp_start(&dir);
        let program = program.expect("programme de lancement introuvable");
        if cfg!(target_os = "windows") {
            assert_eq!(program.file_name().unwrap(), "Start.cmd");
        } else {
            assert_eq!(program.file_name().unwrap(), "Jouer.sh");
        }
        assert_eq!(args, vec!["--play".to_string()]);
        assert!(env.iter().any(|(k, v)| k == "NX_DATA_ROOT" && v.contains("data")));
        assert!(!env.iter().any(|(k, _)| k == "RG_GAME"));
        assert!(quiver_wildcard_match("mkw-recomp-*-x86_64.AppImage", "mkw-recomp-v1.2-x86_64.AppImage"));
        assert!(!quiver_wildcard_match("mkw-recomp-*-x86_64.AppImage", "mkw-recomp-v1.2-x86_64.zip"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
