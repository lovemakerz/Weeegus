//! Moteur de lancement Weeegus — Linux (Proton/UMU, Wine, préfixes, options Faugus) et Windows.

use crate::paths::StoragePaths;
use crate::util::*;
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub const EXTERNAL_SCHEMES: [&str; 15] = [
    "steam", "heroic", "com.epicgames.launcher", "goggalaxy", "amazon-games", "origin", "origin2", "ealink", "uplay",
    "ubisoftconnect", "http", "https", "msgamelaunch", "ms-xbl", "xbox",
];

pub fn is_external_url_target(value: &str) -> bool {
    let scheme = scheme_of(value);
    !scheme.is_empty() && EXTERNAL_SCHEMES.contains(&scheme.as_str())
}

/// Découpage d'arguments façon shell (équivalent de `splitArgs` JS : guillemets doubles/simples, espaces).
pub fn split_args(text: &str) -> Vec<String> {
    let input = text.trim();
    if input.is_empty() {
        return Vec::new();
    }
    let mut out = Vec::new();
    let chars: Vec<char> = input.chars().collect();
    let mut token = String::new();
    let mut in_token = false;
    let mut quote: Option<char> = None;
    for c in chars {
        if let Some(q) = quote {
            if c == q {
                quote = None;
            } else {
                token.push(c);
            }
            in_token = true;
        } else if c == '"' || c == '\'' {
            quote = Some(c);
            in_token = true;
        } else if c.is_whitespace() {
            if in_token {
                out.push(std::mem::take(&mut token));
                in_token = false;
            }
        } else {
            token.push(c);
            in_token = true;
        }
    }
    if in_token {
        out.push(token);
    }
    out
}

pub fn expand_tilde(value: &str) -> String {
    let v = value.trim();
    if v == "~" {
        return dirs::home_dir().map(|h| h.to_string_lossy().to_string()).unwrap_or_else(|| v.to_string());
    }
    if let Some(rest) = v.strip_prefix("~/") {
        if let Some(home) = dirs::home_dir() {
            return home.join(rest).to_string_lossy().to_string();
        }
    }
    v.to_string()
}

pub fn normalize_profile(raw: Option<&Value>) -> Value {
    let src = raw.filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let runner = get_str(&src, "runner");
    let runner = if ["auto", "umu", "proton", "wine", "native", "steam"].contains(&runner.as_str()) { runner } else { "auto".into() };
    let opt_bool = |key: &str, def: bool| -> bool {
        match get(&src, key) {
            None | Some(Value::Null) => def,
            Some(v) => truthy(v),
        }
    };
    json!({
        "runner": runner,
        "proton": get_str(&src, "proton").trim(),
        "prefix": get_str(&src, "prefix").trim(),
        "wine": get_str(&src, "wine").trim(),
        "gameId": get_str(&src, "gameId").trim(),
        "useUmu": opt_bool("useUmu", true),
        "launchArgs": get_str(&src, "launchArgs"),
        "mangohud": opt_bool("mangohud", false),
        "gamemode": opt_bool("gamemode", false),
        "sdl": opt_bool("sdl", false),
        "wayland": opt_bool("wayland", false),
        "wow64": opt_bool("wow64", false),
        "optiscaler": opt_bool("optiscaler", false),
        "losslessEnabled": opt_bool("losslessEnabled", false),
        "losslessDll": get_str(&src, "losslessDll").trim(),
        "losslessMultiplier": get_f64(&src, "losslessMultiplier").unwrap_or(2.0).round().clamp(2.0, 20.0) as i64,
        "losslessFlow": get_f64(&src, "losslessFlow").unwrap_or(100.0).round().clamp(25.0, 100.0) as i64,
        "losslessPerformance": opt_bool("losslessPerformance", false),
        "losslessHdr": opt_bool("losslessHdr", false),
        "losslessPresent": match get_str(&src, "losslessPresent").to_lowercase().as_str() {
            "mailbox" => "mailbox",
            "immediate" => "immediate",
            _ => "fifo",
        },
        "noSleep": opt_bool("noSleep", false),
        "logging": opt_bool("logging", false),
        "discordRpc": opt_bool("discordRpc", false),
        "gpu": get_str(&src, "gpu").trim(),
        "preLaunch": get_str(&src, "preLaunch"),
        "postLaunch": get_str(&src, "postLaunch"),
        "steamAppId": get_str(&src, "steamAppId").trim(),
        "playtimeSeconds": get_f64(&src, "playtimeSeconds").unwrap_or(0.0) as i64,
        "lastLaunchedAt": get_str(&src, "lastLaunchedAt")
    })
}

pub fn default_prefix(paths: &StoragePaths, game_id: &str) -> PathBuf {
    let safe_id: String = game_id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '_' })
        .collect();
    let safe_id = if safe_id.is_empty() { "game".to_string() } else { safe_id };
    paths.prefixes_dir.join(safe_id)
}

pub fn resolve_prefix(paths: &StoragePaths, profile: &Value, game_id: &str) -> PathBuf {
    let raw = expand_tilde(&get_str(profile, "prefix"));
    if raw.is_empty() {
        default_prefix(paths, game_id)
    } else {
        PathBuf::from(raw)
    }
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    let mut add = |p: PathBuf| {
        if p.is_dir() && !roots.contains(&p) {
            roots.push(p);
        }
    };
    if let Some(home) = dirs::home_dir() {
        add(home.join(".local/share/Steam"));
        add(home.join(".steam/steam"));
        add(home.join(".steam/root"));
        add(home.join(".var/app/com.valvesoftware.Steam/data/Steam"));
        add(home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"));
        add(home.join(".var/app/com.valvesoftware.Steam/.steam/steam"));
    }
    add(PathBuf::from("/usr/share/steam"));
    add(PathBuf::from("/usr/lib/steam"));
    roots
}

#[derive(Clone, Debug)]
pub struct ProtonInstall {
    pub name: String,
    pub path: String,
    pub source: String,
}

pub fn detect_protons() -> Vec<ProtonInstall> {
    let mut out: Vec<ProtonInstall> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    let mut scan_dir = |dir: &Path, source: &str, out: &mut Vec<ProtonInstall>, seen: &mut Vec<String>| {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        let mut entries: Vec<PathBuf> = rd.filter_map(|e| e.ok().map(|e| e.path())).collect();
        entries.sort();
        for entry in entries {
            if !entry.is_dir() {
                continue;
            }
            let has_proton = entry.join("proton").exists() || entry.join("compatibilitytool.vdf").exists() || entry.join("proton").is_file();
            if !has_proton {
                continue;
            }
            let path_str = entry.to_string_lossy().to_string();
            let canonical = std::fs::canonicalize(&entry).map(|p| p.to_string_lossy().to_string()).unwrap_or_else(|_| path_str.clone());
            let name = entry.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            let name_key = name.to_lowercase();
            if seen.contains(&canonical) || seen.contains(&format!("name:{}", name_key)) {
                continue;
            }
            seen.push(canonical.clone());
            seen.push(format!("name:{}", name_key));
            out.push(ProtonInstall { name, path: path_str, source: source.to_string() });
        }
    };

    // Variable explicite
    if let Ok(explicit) = std::env::var("WEEGUS_PROTON_PATH") {
        let p = PathBuf::from(explicit.trim());
        if p.join("proton").exists() {
            let path_str = p.to_string_lossy().to_string();
            let name = p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "Proton".into());
            out.push(ProtonInstall { name, path: path_str.clone(), source: "env".into() });
            seen.push(path_str);
        }
    }
    // compat tools utilisateur et système
    if let Some(home) = dirs::home_dir() {
        scan_dir(&home.join(".local/share/Steam/compatibilitytools.d"), "steam-user", &mut out, &mut seen);
        scan_dir(&home.join(".steam/steam/compatibilitytools.d"), "steam-user", &mut out, &mut seen);
        scan_dir(&home.join(".steam/root/compatibilitytools.d"), "steam-user", &mut out, &mut seen);
        scan_dir(&home.join(".var/app/com.valvesoftware.Steam/data/Steam/compatibilitytools.d"), "flatpak", &mut out, &mut seen);
        scan_dir(&home.join(".config/heroic/tools/proton"), "heroic", &mut out, &mut seen);
        scan_dir(&home.join(".local/share/lutris/runners/proton"), "lutris", &mut out, &mut seen);
    }
    for root in steam_roots() {
        scan_dir(&root.join("compatibilitytools.d"), "steam", &mut out, &mut seen);
        scan_dir(&root.join("steamapps/common"), "steam", &mut out, &mut seen);
    }
    scan_dir(Path::new("/usr/share/steam/compatibilitytools.d"), "system", &mut out, &mut seen);
    // Certains paquets système installent directement /usr/share/steam/compatibilitytools.d/<build>
    for name in ["GE-Proton Latest", "Proton-GE Latest", "Proton-CachyOS Latest", "DW-Proton Latest", "Proton-Wineland Latest"] {
        if let Some(home) = dirs::home_dir() {
            let p = home.join(".local/share/Steam/compatibilitytools.d").join(name);
            if p.join("proton").exists() {
                let s = p.to_string_lossy().to_string();
                if !seen.contains(&s) {
                    seen.push(s.clone());
                    out.push(ProtonInstall { name: name.to_string(), path: s, source: "steam-user".into() });
                }
            }
        }
    }
    // dédoublonnage final (chemins canoniques et noms identiques via liens symboliques)
    let mut seen_canon: Vec<String> = Vec::new();
    let mut seen_names: Vec<String> = Vec::new();
    let deduped: Vec<ProtonInstall> = out
        .into_iter()
        .filter(|p| {
            let canon = std::fs::canonicalize(&p.path).map(|c| c.to_string_lossy().to_string()).unwrap_or_else(|_| p.path.clone());
            let name_key = p.name.to_lowercase();
            if seen_canon.contains(&canon) || seen_names.contains(&name_key) {
                return false;
            }
            seen_canon.push(canon);
            seen_names.push(name_key);
            true
        })
        .collect();
    sort_protons(deduped)
}

fn proton_rank(name: &str, path: &str) -> (u8, String) {
    let n = name.to_lowercase();
    let p = path.to_lowercase();
    let score = if p.contains("ge-proton") || n.contains("ge-proton") {
        10
    } else if p.contains("cachyos") || n.contains("cachyos") {
        20
    } else if n.contains("experimental") {
        40
    } else if n.contains("dw-proton") {
        30
    } else if n.contains("wineland") {
        35
    } else {
        50
    };
    (score, n)
}

fn sort_protons(mut list: Vec<ProtonInstall>) -> Vec<ProtonInstall> {
    list.sort_by(|a, b| {
        let (sa, na) = proton_rank(&a.name, &a.path);
        let (sb, nb) = proton_rank(&b.name, &b.path);
        sa.cmp(&sb).then_with(|| nb.cmp(&na))
    });
    list
}

pub fn detect_wines() -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    let mut seen: Vec<String> = Vec::new();
    for name in ["wine", "wine64", "wine-stable", "wine-cachyos"] {
        if let Ok(p) = which::which(name) {
            let s = p.to_string_lossy().to_string();
            if !seen.contains(&s) {
                seen.push(s.clone());
                out.push((name.to_string(), s));
            }
        }
    }
    if let Some(home) = dirs::home_dir() {
        let lutris = home.join(".local/share/lutris/runners/wine");
        if let Ok(rd) = std::fs::read_dir(&lutris) {
            for entry in rd.flatten() {
                for sub in ["bin/wine", "bin/wine64"] {
                    let p = entry.path().join(sub);
                    if p.is_file() {
                        let s = p.to_string_lossy().to_string();
                        if !seen.contains(&s) {
                            seen.push(s.clone());
                            let label = entry.file_name().to_string_lossy().to_string();
                            out.push((format!("Lutris — {}", label), s));
                        }
                        break;
                    }
                }
            }
        }
    }
    for p in ["/opt/wine-cachyos/bin/wine", "/opt/wine-cachyos/bin/wine64", "/opt/wine-staging/bin/wine", "/usr/lib/wine/wine64"] {
        let path = Path::new(p);
        if path.is_file() && !seen.contains(&p.to_string()) {
            seen.push(p.to_string());
            out.push((p.to_string(), p.to_string()));
        }
    }
    out
}

pub fn steam_root_for_proton() -> Option<PathBuf> {
    steam_roots().into_iter().next()
}

fn find_proton_by_name_or_path(selector: &str, protons: &[ProtonInstall]) -> Option<ProtonInstall> {
    let sel = selector.trim();
    if sel.is_empty() {
        return None;
    }
    let expanded = expand_tilde(sel);
    let p = PathBuf::from(&expanded);
    if p.join("proton").exists() {
        return Some(ProtonInstall {
            name: p.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| expanded.clone()),
            path: p.to_string_lossy().to_string(),
            source: "custom".into(),
        });
    }
    protons
        .iter()
        .find(|pr| pr.name.eq_ignore_ascii_case(sel) || pr.path.eq_ignore_ascii_case(sel))
        .cloned()
        .or_else(|| {
            let lower = sel.to_lowercase();
            protons.iter().find(|pr| pr.name.to_lowercase().contains(&lower)).cloned()
        })
}

fn find_wine(selector: &str) -> Option<String> {
    let sel = expand_tilde(selector.trim());
    if !sel.is_empty() {
        let p = PathBuf::from(&sel);
        if p.is_file() {
            return Some(sel);
        }
        if let Ok(found) = which::which(&sel) {
            return Some(found.to_string_lossy().to_string());
        }
        return None;
    }
    which::which("wine")
        .or_else(|_| which::which("wine64"))
        .ok()
        .map(|p| p.to_string_lossy().to_string())
        .or_else(|| detect_wines().into_iter().next().map(|(_, p)| p))
}

pub fn has_umu() -> bool {
    which::which("umu-run").is_ok() || Path::new("/usr/bin/umu-run").exists()
}

// ---------------------------------------------------------------------------
// Lossless Scaling (génération d'images via LSFG-VK)
// ---------------------------------------------------------------------------

/// Racines Steam connues + bibliothèques déclarées dans `steamapps/libraryfolders.vdf`.
fn steam_library_roots() -> Vec<PathBuf> {
    let mut pending = steam_roots();
    let mut libraries: Vec<PathBuf> = Vec::new();
    let re = regex::Regex::new(r#"(?i)"path"\s+"([^"]+)""#).ok();
    let mut guard = 0;
    while let Some(root) = pending.pop() {
        guard += 1;
        if guard > 64 || libraries.contains(&root) {
            continue;
        }
        libraries.push(root.clone());
        let Ok(content) = std::fs::read_to_string(root.join("steamapps").join("libraryfolders.vdf")) else {
            continue;
        };
        let Some(re) = &re else { continue; };
        for caps in re.captures_iter(&content) {
            let raw = caps.get(1).map(|m| m.as_str().replace("\\\\", "\\")).unwrap_or_default();
            if raw.is_empty() {
                continue;
            }
            let lib = PathBuf::from(raw);
            if lib.is_dir() && !libraries.contains(&lib) && !pending.contains(&lib) {
                pending.push(lib);
            }
        }
    }
    libraries
}

/// Détecte le fichier DLL de Lossless Scaling dans les bibliothèques Steam.
/// Préfère `lsfg-vk.dll` (attendu par LSFG-VK 2.x) puis `Lossless.dll` (LSFG-VK 1.x / Faugus).
pub fn detect_lossless_dll() -> Option<PathBuf> {
    for lib in steam_library_roots() {
        let dir = lib.join("steamapps").join("common").join("Lossless Scaling");
        for name in ["lsfg-vk.dll", "Lossless.dll"] {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

#[derive(Clone, Debug)]
struct LsfgLayer {
    manifest: PathBuf,
    needs_layer_path: bool,
}

fn lsfg_layer_manifest_valid(manifest: &Path) -> bool {
    let Ok(raw) = std::fs::read_to_string(manifest) else { return false; };
    let Ok(value) = serde_json::from_str::<Value>(&raw) else { return false; };
    let Some(layer) = value.get("layer") else { return false; };
    if layer.get("name").and_then(|v| v.as_str()) != Some("VK_LAYER_LSFGVK_frame_generation") {
        return false;
    }
    let Some(lib) = layer.get("library_path").and_then(|v| v.as_str()) else { return false; };
    let lib_path = if Path::new(lib).is_absolute() {
        PathBuf::from(lib)
    } else {
        manifest.parent().unwrap_or_else(|| Path::new(".")).join(lib)
    };
    lib_path.is_file()
}

fn find_lsfg_manifest_in_dir(dir: &Path) -> Option<PathBuf> {
    let rd = std::fs::read_dir(dir).ok()?;
    let mut files: Vec<PathBuf> = rd
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("json")).unwrap_or(false))
        .collect();
    files.sort();
    for file in files {
        if lsfg_layer_manifest_valid(&file) {
            return Some(file);
        }
    }
    None
}

fn lsfg_standard_layer_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![
        PathBuf::from("/usr/share/vulkan/implicit_layer.d"),
        PathBuf::from("/usr/local/share/vulkan/implicit_layer.d"),
        PathBuf::from("/etc/vulkan/implicit_layer.d"),
    ];
    if let Some(data_home) = std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
    {
        dirs.push(data_home.join("vulkan").join("implicit_layer.d"));
    } else if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".local").join("share").join("vulkan").join("implicit_layer.d"));
    }
    if let Some(raw) = std::env::var_os("XDG_DATA_DIRS") {
        for part in std::env::split_paths(&raw) {
            if !part.as_os_str().is_empty() {
                dirs.push(part.join("vulkan").join("implicit_layer.d"));
            }
        }
    }
    dirs
}

/// Couches privées (ex. runtime `mpv-lsfg` ou autre dossier utilisateur contenant `implicit/`).
fn lsfg_private_layer_dirs() -> Vec<PathBuf> {
    let data_home = std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")));
    let Some(data_home) = data_home else { return Vec::new(); };
    let mut dirs = vec![data_home.join("mpv-lsfg").join("runtime-current").join("implicit")];
    if let Ok(rd) = std::fs::read_dir(&data_home) {
        let mut children: Vec<PathBuf> = rd.flatten().map(|e| e.path()).filter(|p| p.is_dir()).collect();
        children.sort();
        for child in children {
            dirs.push(child.join("runtime-current").join("implicit"));
            dirs.push(child.join("implicit"));
            if child.file_name().and_then(|n| n.to_str()) == Some("mpv-lsfg") {
                if let Ok(rd2) = std::fs::read_dir(&child) {
                    let mut runtimes: Vec<PathBuf> = rd2
                        .flatten()
                        .map(|e| e.path())
                        .filter(|p| p.is_dir() && p.file_name().and_then(|n| n.to_str()).map(|n| n.starts_with("runtime-")).unwrap_or(false))
                        .collect();
                    runtimes.sort();
                    for rt in runtimes {
                        dirs.push(rt.join("implicit"));
                    }
                }
            }
        }
    }
    let mut unique: Vec<PathBuf> = Vec::new();
    for dir in dirs {
        if !unique.contains(&dir) {
            unique.push(dir);
        }
    }
    unique
}

fn detect_lsfg_layer() -> Option<LsfgLayer> {
    for dir in lsfg_standard_layer_dirs() {
        if let Some(manifest) = find_lsfg_manifest_in_dir(&dir) {
            return Some(LsfgLayer { manifest, needs_layer_path: false });
        }
    }
    for dir in lsfg_private_layer_dirs() {
        if let Some(manifest) = find_lsfg_manifest_in_dir(&dir) {
            return Some(LsfgLayer { manifest, needs_layer_path: true });
        }
    }
    None
}

fn append_env_list(env: &mut HashMap<String, String>, key: &str, value: &str, separator: char) {
    let existing = env
        .get(key)
        .cloned()
        .or_else(|| std::env::var(key).ok())
        .unwrap_or_default();
    let trimmed = existing.trim();
    if trimmed.split(separator).any(|part| part.trim() == value) {
        env.entry(key.to_string()).or_insert_with(|| existing);
        return;
    }
    let next = if trimmed.is_empty() {
        value.to_string()
    } else {
        format!("{}{}{}", trimmed, separator, value)
    };
    env.insert(key.to_string(), next);
}

fn insert_lossless_env(
    profile: &Value,
    dll: &Path,
    layer: &LsfgLayer,
    env: &mut HashMap<String, String>,
    env_remove: &mut Vec<String>,
) {
    let dll_path = dll.to_string_lossy().to_string();
    let multiplier = get_f64(profile, "losslessMultiplier").unwrap_or(2.0).round().clamp(2.0, 20.0) as i64;
    let flow = get_f64(profile, "losslessFlow").unwrap_or(100.0).round().clamp(25.0, 100.0) as i64;
    let mult = multiplier.to_string();
    let flow_value = format!("{:.2}", flow as f64 / 100.0);
    let performance = if get_bool(profile, "losslessPerformance") { "1" } else { "0" };
    let hdr = if get_bool(profile, "losslessHdr") { "1" } else { "0" };
    let present = match get_str(profile, "losslessPresent").to_lowercase().as_str() {
        "mailbox" => "mailbox",
        "immediate" => "immediate",
        _ => "fifo",
    };
    let entries: [(&str, &str); 13] = [
        ("LSFG_LEGACY", "1"),
        ("LSFGVK_ENV", "1"),
        ("LSFGVK_DLL_PATH", dll_path.as_str()),
        ("LSFG_DLL_PATH", dll_path.as_str()),
        ("LSFGVK_MULTIPLIER", mult.as_str()),
        ("LSFG_MULTIPLIER", mult.as_str()),
        ("LSFGVK_FLOW_SCALE", flow_value.as_str()),
        ("LSFG_FLOW_SCALE", flow_value.as_str()),
        ("LSFGVK_PERFORMANCE_MODE", performance),
        ("LSFG_PERFORMANCE_MODE", performance),
        ("LSFG_HDR_MODE", hdr),
        ("LSFG_EXPERIMENTAL_PRESENT_MODE", present),
        ("LSFGVK_OVERRIDE_PRESENT_MODE", if present == "fifo" { "1" } else { "0" }),
    ];
    for (key, value) in entries {
        env.insert(key.to_string(), value.to_string());
    }
    if layer.needs_layer_path {
        if let Some(dir) = layer.manifest.parent() {
            append_env_list(env, "VK_ADD_IMPLICIT_LAYER_PATH", &dir.to_string_lossy(), ':');
        }
    }
    append_env_list(env, "VK_LOADER_LAYERS_ENABLE", "VK_LAYER_LSFGVK_frame_generation", ',');
    if !env_remove.iter().any(|v| v == "DISABLE_LSFGVK") {
        env_remove.push("DISABLE_LSFGVK".into());
    }
}

fn apply_lossless_environment(
    env: &mut HashMap<String, String>,
    profile: &Value,
    env_remove: &mut Vec<String>,
) -> Result<(), String> {
    let configured = expand_tilde(&get_str(profile, "losslessDll"));
    let dll = if !configured.is_empty() && Path::new(&configured).is_file() {
        PathBuf::from(configured)
    } else if let Some(found) = detect_lossless_dll() {
        found
    } else {
        return Err("i18n:game.linux.error.losslessDllMissing".into());
    };
    let Some(layer) = detect_lsfg_layer() else {
        return Err("i18n:game.linux.error.losslessLayerMissing".into());
    };
    insert_lossless_env(profile, &dll, &layer, env, env_remove);
    Ok(())
}

/// Informations exposées à l'interface (options de lancement Linux).
pub fn linux_environment_info(paths: &StoragePaths) -> Value {
    let protons = detect_protons();
    let wines = detect_wines();
    let selected_default = protons.first().cloned();
    let umu = which::which("umu-run").ok().map(|p| p.to_string_lossy().to_string());
    let lossless_dll = detect_lossless_dll();
    let lossless_layer = detect_lsfg_layer();
    let lossless_dll_path = lossless_dll.as_ref().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
    let lossless_dll_name = lossless_dll.as_ref().and_then(|p| p.file_name()).map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let lossless_layer_path = lossless_layer.as_ref().map(|l| l.manifest.to_string_lossy().to_string()).unwrap_or_default();
    let lossless_layer_available = lossless_layer.is_some();
    let lossless_dll_available = lossless_dll.is_some();
    json!({
        "platform": if cfg!(windows) { "windows" } else { "linux" },
        "protons": protons.iter().map(|p| json!({ "name": p.name, "path": p.path, "source": p.source })).collect::<Vec<_>>(),
        "defaultProton": selected_default.as_ref().map(|p| json!({ "name": p.name, "path": p.path })),
        "wines": wines.iter().map(|(n, p)| json!({ "name": n, "path": p })).collect::<Vec<_>>(),
        "umuRun": umu,
        "umuAvailable": umu.is_some(),
        "mangohud": which::which("mangohud").ok().map(|p| p.to_string_lossy().to_string()),
        "gamemoderun": which::which("gamemoderun").ok().map(|p| p.to_string_lossy().to_string()),
        "systemdInhibit": which::which("systemd-inhibit").ok().map(|p| p.to_string_lossy().to_string()),
        "winetricks": which::which("winetricks").ok().map(|p| p.to_string_lossy().to_string()),
        "protontricks": which::which("protontricks").ok().map(|p| p.to_string_lossy().to_string()),
        "steamRoot": steam_root_for_proton().map(|p| p.to_string_lossy().to_string()),
        "prefixBase": paths.prefixes_dir.to_string_lossy(),
        "gpus": detect_gpus(),
        "lossless": {
            "dllPath": lossless_dll_path,
            "dllName": lossless_dll_name,
            "dllAvailable": lossless_dll_available,
            "layerPath": lossless_layer_path,
            "layerAvailable": lossless_layer_available,
            "available": lossless_dll_available && lossless_layer_available
        }
    })
}

fn detect_gpus() -> Vec<Value> {
    let mut out = Vec::new();
    #[cfg(target_os = "linux")]
    {
        let base = Path::new("/sys/class/drm");
        if let Ok(rd) = std::fs::read_dir(base) {
            let mut names: Vec<String> = rd.flatten().map(|e| e.file_name().to_string_lossy().to_string()).collect();
            names.sort();
            for name in names {
                if !name.starts_with("card") || name.contains('-') {
                    continue;
                }
                let dev = base.join(&name).join("device");
                let vendor = std::fs::read_to_string(dev.join("vendor")).map(|s| s.trim().trim_start_matches("0x").to_lowercase()).unwrap_or_default();
                let device = std::fs::read_to_string(dev.join("device")).map(|s| s.trim().trim_start_matches("0x").to_lowercase()).unwrap_or_default();
                if vendor.is_empty() {
                    continue;
                }
                let slot = std::fs::canonicalize(&dev).ok().and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string())).unwrap_or_default();
                let vendor_name = match vendor.as_str() {
                    "10de" => "NVIDIA",
                    "1002" | "1022" => "AMD",
                    "8086" => "Intel",
                    _ => "GPU",
                };
                out.push(json!({
                    "id": slot,
                    "slot": slot,
                    "vendor": vendor,
                    "device": device,
                    "name": format!("{} ({})", vendor_name, name)
                }));
            }
        }
    }
    out
}

// ---------------------------------------------------------------------------
// Construction de commande
// ---------------------------------------------------------------------------

pub struct LaunchSpec {
    pub program: String,
    pub args: Vec<String>,
    pub env: HashMap<String, String>,
    pub env_remove: Vec<String>,
    pub cwd: Option<String>,
    pub mode: &'static str,
    pub prefix: Option<PathBuf>,
    pub resolved_target: String,
    pub log_path: Option<PathBuf>,
    pub use_wine_for_prefix: Option<(String, PathBuf, Option<String>)>,
}

fn looks_like_env_assignment(token: &str) -> Option<(String, String)> {
    let idx = token.find('=')?;
    if idx == 0 {
        return None;
    }
    let key = &token[..idx];
    if key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') && key.chars().next().map(|c| c.is_ascii_alphabetic() || c == '_').unwrap_or(false) {
        Some((key.to_string(), token[idx + 1..].to_string()))
    } else {
        None
    }
}

/// Interprète les "arguments de lancement" façon Faugus : variables d'environnement et wrappers,
/// avec support de `%command%`.
fn parse_launch_arguments(raw: &str) -> (HashMap<String, String>, Vec<String>, Vec<String>) {
    let tokens = split_args(raw);
    let mut env: HashMap<String, String> = HashMap::new();
    let mut wrappers: Vec<String> = Vec::new();
    let mut extra_args: Vec<String> = Vec::new();
    let command_index = tokens.iter().position(|t| t.contains("%command%"));
    match command_index {
        Some(idx) => {
            for token in &tokens[..idx] {
                if let Some((k, v)) = looks_like_env_assignment(token) {
                    env.insert(k, v);
                } else {
                    wrappers.push(token.clone());
                }
            }
            for token in &tokens[idx + 1..] {
                extra_args.push(token.clone());
            }
            // "%command%" peut être accolé à d'autres tokens : on garde le reste comme argument
            let cmd_token = &tokens[idx];
            if cmd_token != "%command%" {
                let suffix = cmd_token.replace("%command%", "");
                if !suffix.is_empty() {
                    extra_args.insert(0, suffix);
                }
            }
        }
        None => {
            for token in &tokens {
                if let Some((k, v)) = looks_like_env_assignment(token) {
                    env.insert(k, v);
                } else {
                    wrappers.push(token.clone());
                }
            }
        }
    }
    (env, wrappers, extra_args)
}

fn is_probably_windows_exe(target: &str, launch_type: &str) -> bool {
    let ext = extension_of(target);
    matches!(ext.as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com") || matches!(launch_type, "exe" | "bat" | "cmd" | "windows-store" | "shortcut")
}

fn native_target_kind(target: &str) -> &'static str {
    let ext = extension_of(target);
    match ext.as_str() {
        ".sh" => "shell",
        ".bat" | ".cmd" => "bat",
        ".exe" => "exe",
        _ => "native",
    }
}

#[cfg(not(target_os = "windows"))]
pub fn build_linux_spec(paths: &StoragePaths, game: &Value, game_id: &str) -> Result<LaunchSpec, String> {
    let launch = get(game, "launch").cloned().unwrap_or_else(|| json!({}));
    let stored_target = clean_target(&get_str(&launch, "target"));
    let target = if stored_target.is_empty() { String::new() } else { stored_target };
    let launch_type = get_str(&launch, "type").to_lowercase();
    let game_args = split_args(&get_str(&launch, "args"));
    let cwd_raw = get_str(&launch, "cwd").trim().to_string();
    let profile = normalize_profile(game.get("linux"));
    let runner = get_str(&profile, "runner");
    let launch_args_raw = get_str(&profile, "launchArgs");
    let (mut env, mut wrappers, extra_args) = parse_launch_arguments(&launch_args_raw);

    let mut mode: &'static str = "native";
    let mut prefix_out: Option<PathBuf> = None;
    let mut use_wine_for_prefix: Option<(String, PathBuf, Option<String>)> = None;

    let mut spec = LaunchSpec {
        program: String::new(),
        args: Vec::new(),
        env: HashMap::new(),
        env_remove: vec!["VK_LOADER_LAYERS_DISABLE".into()],
        cwd: if cwd_raw.is_empty() { None } else { Some(cwd_raw.clone()) },
        mode,
        prefix: None,
        resolved_target: target.clone(),
        log_path: None,
        use_wine_for_prefix: None,
    };

    if target.is_empty() {
        return Err("Aucune cible de lancement définie.".into());
    }

    // Options communes (Proton/Wine/umu)
    if get_bool(&profile, "sdl") {
        env.insert("PROTON_PREFER_SDL".into(), "1".into());
    }
    if get_bool(&profile, "wayland") {
        env.insert("PROTON_ENABLE_WAYLAND".into(), "1".into());
    }
    if get_bool(&profile, "wow64") {
        env.insert("PROTON_USE_WOW64".into(), "1".into());
    }
    if get_bool(&profile, "optiscaler") {
        env.insert("PROTON_USE_OPTISCALER".into(), "nightly".into());
    }
    if get_bool(&profile, "logging") {
        env.insert("PROTON_LOG".into(), "1".into());
        env.insert("UMU_LOG".into(), "1".into());
    }
    if get_bool(&profile, "discordRpc") {
        env.insert("WEEGUS_DISCORD_RPC".into(), "1".into());
    }
    if get_bool(&profile, "losslessEnabled") {
        apply_lossless_environment(&mut env, &profile, &mut spec.env_remove)?;
    }
    let gpu = get_str(&profile, "gpu");
    if !gpu.is_empty() {
        // format "vendor:device:slot"
        let parts: Vec<&str> = gpu.split(':').collect();
        if parts.len() == 3 {
            let (vendor, device, slot) = (parts[0], parts[1], parts[2]);
            env.insert("DRI_PRIME".into(), format!("pci-{}", slot.replace(':', "_").replace('.', "_")));
            env.insert("MESA_VK_DEVICE_SELECT".into(), format!("{}:{}", vendor, device));
            env.insert("MESA_VK_DEVICE_SELECT_FORCE_DEFAULT_DEVICE".into(), "1".into());
            if vendor == "10de" {
                env.insert("__NV_PRIME_RENDER_OFFLOAD".into(), "1".into());
                env.insert("__GLX_VENDOR_LIBRARY_NAME".into(), "nvidia".into());
                env.insert("__VK_LAYER_NV_optimus".into(), "NVIDIA_only".into());
            } else {
                env.insert("__GLX_VENDOR_LIBRARY_NAME".into(), "mesa".into());
            }
        }
    }

    // Wrappers système
    let mut final_wrappers: Vec<String> = Vec::new();
    if get_bool(&profile, "noSleep") {
        if let Ok(inhibit) = which::which("systemd-inhibit") {
            final_wrappers.push(inhibit.to_string_lossy().to_string());
            final_wrappers.push("--what=sleep:idle".into());
            final_wrappers.push("--why=Weeegus Launcher — jeu en cours".into());
            final_wrappers.push("--".into());
        }
    }
    if get_bool(&profile, "gamemode") {
        if let Ok(gm) = which::which("gamemoderun") {
            final_wrappers.push(gm.to_string_lossy().to_string());
        }
    }
    if get_bool(&profile, "mangohud") {
        if let Ok(mh) = which::which("mangohud") {
            final_wrappers.push(mh.to_string_lossy().to_string());
        } else {
            env.insert("MANGOHUD".into(), "1".into());
        }
    }

    let is_windows_binary = is_probably_windows_exe(&target, &launch_type);

    match launch_type.as_str() {
        "steam-url" => {
            // steam://rungameid/... : ouvrir via Steam (ou xdg-open)
            let steam = which::which("steam").ok().map(|p| p.to_string_lossy().to_string());
            if let Some(steam) = steam {
                spec.program = steam;
                spec.args = vec![target.clone()];
            } else {
                return Err("Steam est introuvable pour ouvrir ce lien steam://.".into());
            }
            mode = "steam-url";
        }
        "url" | "protocol" => {
            spec.program = "xdg-open".into();
            spec.args = vec![target.clone()];
            mode = "external-url";
        }
        "xbox-url" | "windows-store" => {
            return Err("Cette cible Windows Store / Xbox n'est pas disponible sous Linux.".into());
        }
        "shortcut" | "internet-shortcut" => {
            // .url : lire l'URL cible ; .lnk : tenter via wine si configuré
            if target.to_lowercase().ends_with(".url") && Path::new(&target).is_file() {
                let content = std::fs::read_to_string(&target).unwrap_or_default();
                let url = content
                    .lines()
                    .find_map(|l| l.strip_prefix("URL=").map(|s| s.trim().to_string()))
                    .unwrap_or_default();
                if !url.is_empty() {
                    spec.program = "xdg-open".into();
                    spec.args = vec![url.clone()];
                    spec.resolved_target = url;
                    mode = "external-url";
                } else {
                    return Err(format!("Raccourci Internet illisible : {}", target));
                }
            } else {
                return Err("Les raccourcis .lnk Windows ne sont pas pris en charge sous Linux. Choisissez l'exécutable cible.".into());
            }
        }
        _ if !is_windows_binary && runner != "steam" => {
            // Jeu natif Linux (.sh, binaire ELF, AppImage…) — ou lancement via umu-sniper si demandé
            if !Path::new(&target).exists() {
                return Err(format!("Cible introuvable : {}", target));
            }
            let native_kind = native_target_kind(&target);
            let lower = target.to_lowercase();
            let native_args: Vec<String> = game_args.iter().cloned().chain(extra_args.iter().cloned()).collect();
            let use_runtime = runner == "umu" || (runner == "native" && get_bool(&profile, "useUmu") && has_umu() && get_str(&profile, "launchArgs").to_lowercase().contains("umu"));
            let _ = use_runtime;
            if lower.ends_with(".sh") && native_kind == "shell" {
                spec.program = "bash".into();
                spec.args = vec![target.clone()];
                spec.args.extend(native_args);
                mode = "native-script";
            } else {
                // vérifie le bit exécutable
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    let meta = std::fs::metadata(&target).map_err(|e| format!("Cible introuvable : {} ({})", target, e))?;
                    if meta.permissions().mode() & 0o111 == 0 {
                        return Err(format!("Le fichier n'est pas exécutable (chmod +x à effectuer) : {}", target));
                    }
                }
                spec.program = target.clone();
                spec.args = native_args;
                mode = "native";
            }
            if let Some(dir) = Path::new(&target).parent() {
                if spec.cwd.is_none() {
                    spec.cwd = Some(dir.to_string_lossy().to_string());
                }
            }
        }
        _ => {
            // Binaire Windows : exe / bat / cmd ou raccourci
            if !Path::new(&target).exists() {
                return Err(format!("Cible introuvable : {}", target));
            }
            let prefix = resolve_prefix(paths, &profile, game_id);
            let protons = detect_protons();
            let umu_bin = which::which("umu-run").ok().map(|p| p.to_string_lossy().to_string());

            let mut effective_runner = runner.clone();
            if effective_runner == "native" {
                return Err("Un exécutable Windows ne peut pas être lancé en mode « Linux natif ». Choisissez Proton (UMU), Proton direct ou Wine.".into());
            }
            if effective_runner == "auto" || effective_runner == "umu" || effective_runner == "proton" {
                let selected_proton = {
                    let sel = get_str(&profile, "proton");
                    find_proton_by_name_or_path(&sel, &protons)
                };
                let use_umu = (effective_runner == "umu" || get_bool(&profile, "useUmu")) && umu_bin.is_some();
                if use_umu {
                    let proton = selected_proton.or_else(|| protons.first().cloned()).ok_or_else(|| {
                        "Aucun Proton installé trouvé. Installez GE-Proton / Proton-CachyOS dans ~/.local/share/Steam/compatibilitytools.d ou choisissez un build dans les options du jeu.".to_string()
                    })?;
                    let _ = std::fs::create_dir_all(&prefix);
                    env.insert("WINEPREFIX".into(), prefix.to_string_lossy().to_string());
                    env.insert("PROTONPATH".into(), proton.path.clone());
                    let custom_game_id = get_str(&profile, "gameId");
                    let game_id_umu = if !custom_game_id.is_empty() {
                        custom_game_id
                    } else {
                        let steam_app = get_str(&profile, "steamAppId");
                        if !steam_app.is_empty() {
                            format!("umu-{}", steam_app)
                        } else {
                            format!("umu-{}", crc32fast::hash(game_id.as_bytes()) % 1_000_000_000)
                        }
                    };
                    env.entry("GAMEID".into()).or_insert(game_id_umu);
                    env.insert("STORE".into(), env.get("STORE").cloned().unwrap_or_default());
                    env.remove("STORE");
                    if get_bool(&profile, "logging") {
                        let log_dir = paths.logs_dir.join("game-logs").join(sanitize_file_component(game_id));
                        let _ = std::fs::create_dir_all(&log_dir);
                        env.insert("PROTON_LOG_DIR".into(), log_dir.to_string_lossy().to_string());
                    }
                    spec.program = umu_bin.unwrap();
                    spec.args = vec![target.clone()];
                    spec.args.extend(game_args.iter().cloned());
                    spec.args.extend(extra_args.iter().cloned());
                    mode = "umu-proton";
                    prefix_out = Some(prefix.clone());
                } else if let Some(proton) = selected_proton.or_else(|| if effective_runner == "proton" || effective_runner == "auto" { protons.first().cloned() } else { None }) {
                    // Proton direct
                    let _ = std::fs::create_dir_all(&prefix);
                    let steam_root = steam_root_for_proton().or_else(|| Path::new(&proton.path).parent().map(|p| p.to_path_buf()));
                    env.insert("STEAM_COMPAT_DATA_PATH".into(), prefix.to_string_lossy().to_string());
                    if let Some(sr) = steam_root {
                        env.insert("STEAM_COMPAT_CLIENT_INSTALL_PATH".into(), sr.to_string_lossy().to_string());
                    }
                    env.insert("WINEPREFIX".into(), prefix.to_string_lossy().to_string());
                    if get_bool(&profile, "logging") {
                        let log_dir = paths.logs_dir.join("game-logs").join(sanitize_file_component(game_id));
                        let _ = std::fs::create_dir_all(&log_dir);
                        env.insert("PROTON_LOG_DIR".into(), log_dir.to_string_lossy().to_string());
                    }
                    let proton_script = Path::new(&proton.path).join("proton");
                    if proton_script.is_file() {
                        if let Some(py) = which::which("python3").ok() {
                            spec.program = py.to_string_lossy().to_string();
                            spec.args = vec![proton_script.to_string_lossy().to_string(), "run".into(), target.clone()];
                        } else {
                            spec.program = proton_script.to_string_lossy().to_string();
                            spec.args = vec!["run".into(), target.clone()];
                        }
                        spec.args.extend(game_args.iter().cloned());
                        spec.args.extend(extra_args.iter().cloned());
                        mode = "proton-direct";
                        prefix_out = Some(prefix.clone());
                    } else {
                        effective_runner = "wine".into();
                    }
                } else if effective_runner == "proton" {
                    return Err("Aucun Proton sélectionné ou installé.".into());
                } else {
                    effective_runner = "wine".into();
                }
            }
            if effective_runner == "wine" {
                let wine = find_wine(&get_str(&profile, "wine")).ok_or_else(|| {
                    "Aucun Proton ni Wine utilisable trouvé. Installez wine, umu-launcher et un build Proton.".to_string()
                })?;
                let _ = std::fs::create_dir_all(&prefix);
                env.insert("WINEPREFIX".into(), prefix.to_string_lossy().to_string());
                if ext_of(&target) == ".bat" || ext_of(&target) == ".cmd" {
                    spec.program = wine.clone();
                    spec.args = vec!["cmd".into(), "/c".into(), target.clone()];
                } else {
                    spec.program = wine.clone();
                    spec.args = vec![target.clone()];
                }
                spec.args.extend(game_args.iter().cloned());
                spec.args.extend(extra_args.iter().cloned());
                mode = "wine";
                prefix_out = Some(prefix.clone());
                use_wine_for_prefix = Some((wine, prefix.clone(), None));
            }
            if let Some(dir) = Path::new(&target).parent() {
                if spec.cwd.is_none() {
                    spec.cwd = Some(dir.to_string_lossy().to_string());
                }
            }
        }
    }

    // Wrappers : ceux de l'utilisateur d'abord (comme Faugus, insérés devant la commande), puis système
    let mut program = spec.program.clone();
    let mut args = spec.args.clone();
    let mut prefix_cmd: Vec<String> = Vec::new();
    for w in wrappers.drain(..) {
        prefix_cmd.push(w);
    }
    for w in final_wrappers {
        prefix_cmd.push(w);
    }
    if !prefix_cmd.is_empty() {
        // On enveloppe : [wrappers...] program args...
        let mut all = prefix_cmd;
        all.push(program.clone());
        program = all.remove(0);
        let mut new_args = all;
        new_args.extend(args);
        args = new_args;
    }
    spec.program = program;
    spec.args = args;
    spec.env = env;
    spec.mode = mode;
    spec.prefix = prefix_out;
    spec.use_wine_for_prefix = use_wine_for_prefix;
    Ok(spec)
}

fn ext_of(target: &str) -> String {
    extension_of(target)
}

pub fn sanitize_file_component(value: &str) -> String {
    let s: String = value
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '_' })
        .collect();
    if s.is_empty() { "game".into() } else { s }
}

#[cfg(target_os = "windows")]
pub fn build_windows_spec(paths: &StoragePaths, game: &Value, game_id: &str) -> Result<LaunchSpec, String> {
    let launch = get(game, "launch").cloned().unwrap_or_else(|| json!({}));
    let target = clean_target(&get_str(&launch, "target"));
    let launch_type = get_str(&launch, "type").to_lowercase();
    let game_args = split_args(&get_str(&launch, "args"));
    let cwd = {
        let c = get_str(&launch, "cwd").trim().to_string();
        if c.is_empty() { None } else { Some(c) }
    };
    if target.is_empty() {
        return Err("Aucune cible de lancement définie.".into());
    }
    let mut spec = LaunchSpec {
        program: target.clone(),
        args: game_args,
        env: HashMap::new(),
        env_remove: vec![],
        cwd: cwd.clone(),
        mode: "spawn",
        prefix: None,
        resolved_target: target.clone(),
        log_path: None,
        use_wine_for_prefix: None,
    };
    if is_external_url_target(&target) {
        spec.mode = "external-url";
        return Ok(spec);
    }
    if is_windows_store_target(&target, &launch_type) {
        let explorer = std::env::var("WINDIR").map(|w| Path::new(&w).join("explorer.exe")).unwrap_or_else(|_| PathBuf::from("C:\\Windows\\explorer.exe"));
        let shell_target = if target.to_lowercase().starts_with("shell:appsfolder") { target.clone() } else { format!("shell:AppsFolder\\{}", target) };
        spec.program = if explorer.exists() { explorer.to_string_lossy().to_string() } else { "explorer.exe".into() };
        spec.args = vec![shell_target];
        spec.mode = "windows-store";
        return Ok(spec);
    }
    let ext = extension_of(&target);
    if !Path::new(&target).exists() {
        return Err(format!("Cible introuvable : {}", target));
    }
    match ext.as_str() {
        ".lnk" | ".url" => {
            spec.mode = "shell-open-path";
            return Ok(spec);
        }
        ".bat" | ".cmd" => {
            spec.program = "cmd.exe".into();
            spec.args = vec!["/c".into(), target.clone()];
            spec.args.extend(split_args(&get_str(&launch, "args")));
            spec.mode = "cmd";
            return Ok(spec);
        }
        _ => {}
    }
    if ext == ".exe" && get(&launch, "runAsAdmin").map(truthy).unwrap_or(false) {
        let args_line = get_str(&launch, "args");
        let ps = format!(
            "$p = Start-Process -FilePath '{}' -WorkingDirectory '{}' -Verb RunAs -PassThru{}{}",
            target.replace('\'', "''"),
            cwd.clone().unwrap_or_default().replace('\'', "''"),
            if args_line.trim().is_empty() { String::new() } else { format!(" -ArgumentList '{}'", args_line.replace('\'', "''")) },
            ""
        );
        spec.program = "powershell.exe".into();
        spec.args = vec!["-NoLogo".into(), "-NoProfile".into(), "-NonInteractive".into(), "-Command".into(), ps];
        spec.mode = "runas";
        return Ok(spec);
    }
    let _ = (paths, game_id);
    Ok(spec)
}

pub fn build_spec(paths: &StoragePaths, game: &Value, game_id: &str) -> Result<LaunchSpec, String> {
    #[cfg(target_os = "windows")]
    {
        build_windows_spec(paths, game, game_id)
    }
    #[cfg(not(target_os = "windows"))]
    {
        build_linux_spec(paths, game, game_id)
    }
}

/// Retire le préchargement interne de Weeegus (correctif 120 Hz) de l'environnement
/// des jeux et outils externes : seuls le processus principal et ses sous-processus
/// WebKit doivent l'utiliser.
/// Indique si une entrée de chemin appartient à l'AppImage (montage `/tmp/.mount_…` ou APPDIR).
fn path_entry_is_appimage(entry: &Path, appdir: Option<&str>) -> bool {
    let text = entry.to_string_lossy();
    if text.trim().is_empty() {
        return true;
    }
    if text.starts_with("/tmp/.mount_") {
        return true;
    }
    if let Some(dir) = appdir {
        let dir = dir.trim_end_matches('/');
        if !dir.is_empty() && (text == dir || text.starts_with(&format!("{}/", dir))) {
            return true;
        }
    }
    false
}

/// Retire d'une liste `PATH`/`LD_LIBRARY_PATH`/`XDG_DATA_DIRS` les entrées propres à l'AppImage,
/// en conservant les chemins de l'hôte (et sans doublon). `None` si la liste devient vide.
fn strip_appimage_path_entries(raw: &std::ffi::OsStr, appdir: Option<&str>) -> Option<std::ffi::OsString> {
    let mut kept: Vec<PathBuf> = Vec::new();
    for part in std::env::split_paths(raw) {
        if path_entry_is_appimage(&part, appdir) {
            continue;
        }
        if kept.iter().any(|existing| existing == &part) {
            continue;
        }
        kept.push(part);
    }
    if kept.is_empty() {
        None
    } else {
        std::env::join_paths(kept).ok()
    }
}

/// Prépare l'environnement d'un processus enfant (jeu, UMU/Proton, outil de préfixe, hook).
/// Dans une AppImage, AppRun exporte `PYTHONHOME`/`PYTHONPATH` vers `/tmp/.mount_…/usr` (sans
/// bibliothèque Python) et préfixe `PATH`/`LD_LIBRARY_PATH`/`XDG_DATA_DIRS` par les chemins du
/// montage : les scripts hôtes comme `umu-run` (`#!/usr/sbin/python3`) échouaient alors avec
/// « Failed to import encodings module ». On retire ces variables AppImage pour que les jeux et
/// UMU/Proton retrouvent l'environnement propre de l'hôte.
pub fn scrub_child_environment(cmd: &mut std::process::Command) {
    cmd.env_remove("LD_PRELOAD");
    cmd.env_remove("WEEGUS_VBLANK_PRELOADED");
    let appdir = std::env::var("APPDIR").ok().filter(|v| !v.trim().is_empty());
    let in_appimage = appdir.is_some() || std::env::var_os("APPIMAGE").map(|v| !v.is_empty()).unwrap_or(false);
    if !in_appimage {
        return;
    }
    for key in [
        "PYTHONHOME", "PYTHONPATH", "PYTHONDONTWRITEBYTECODE",
        "APPDIR", "APPIMAGE", "ARGV0", "OWD",
        "GTK_DATA_PREFIX", "GTK_EXE_PREFIX", "GTK_PATH", "GTK_THEME", "GTK_IM_MODULE_FILE",
        "GDK_PIXBUF_MODULE_FILE", "GSETTINGS_SCHEMA_DIR", "GI_TYPELIB_PATH", "GIO_MODULE_DIR",
        "GST_REGISTRY", "GST_REGISTRY_REUSE_PLUGIN_SCANNER",
        "GST_PLUGIN_SYSTEM_PATH", "GST_PLUGIN_SYSTEM_PATH_1_0",
        "GST_PLUGIN_PATH", "GST_PLUGIN_PATH_1_0",
        "GST_PLUGIN_SCANNER_1_0", "GST_PTP_HELPER_1_0",
        "WEEGUS_VBLANK_REFRESH_FILE",
    ] {
        cmd.env_remove(key);
    }
    for key in ["PATH", "LD_LIBRARY_PATH", "XDG_DATA_DIRS"] {
        if let Some(raw) = std::env::var_os(key) {
            match strip_appimage_path_entries(&raw, appdir.as_deref()) {
                Some(clean) => { cmd.env(key, clean); }
                None if key == "PATH" => { cmd.env("PATH", "/usr/local/bin:/usr/bin:/bin"); }
                None => { cmd.env_remove(key); }
            }
        }
    }
}

/// Lance un jeu. Retourne immédiatement après le démarrage du processus.
/// `on_started(pid, log_path)` est appelé pour le suivi ; le thread de surveillance est lancé ici.
pub fn spawn_spec(spec: LaunchSpec, paths: &StoragePaths, game_id: &str) -> Result<(u32, Option<std::process::Child>, String), String> {
    let description = format!("{} {}", spec.program, spec.args.join(" "));
    // journal de lancement
    let log_dir = paths.logs_dir.join("game-logs").join(sanitize_file_component(game_id));
    let _ = std::fs::create_dir_all(&log_dir);
    let stamp = now_iso().replace([':', '.'], "-");
    let launch_log = log_dir.join(format!("launch-{}.log", stamp));
    let _ = std::fs::write(&launch_log, format!("[{}] {}\n", now_iso(), description));

    // Hooks de pré-lancement (best effort, non bloquant)
    // (exécutés par l'appelant qui possède les options)

    // Commande externe : URL, protocole, raccourci → ouverture système (xdg-open / ShellExecute)
    if matches!(spec.mode, "external-url" | "shell-open-path" | "steam-url") {
        let program_ok = spec.mode == "steam-url" && !spec.program.contains("://") && Path::new(&spec.program).exists();
        if program_ok {
            let mut c = std::process::Command::new(&spec.program);
            scrub_child_environment(&mut c);
            c.args(&spec.args).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                c.creation_flags(0x08000000);
            }
            c.spawn().map_err(|e| format!("Lancement impossible : {}", e))?;
        } else {
            let target = if spec.mode == "steam-url" && spec.resolved_target.contains("://") {
                spec.resolved_target.clone()
            } else if !spec.resolved_target.is_empty() {
                spec.resolved_target.clone()
            } else {
                spec.args.first().cloned().unwrap_or_default()
            };
            open::that_detached(&target).map_err(|e| format!("Ouverture impossible : {}", e))?;
        }
        return Ok((0, None, description));
    }

    let mut cmd = std::process::Command::new(&spec.program);
    scrub_child_environment(&mut cmd);
    cmd.args(&spec.args);
    for key in &spec.env_remove {
        cmd.env_remove(key);
    }
    for (k, v) in &spec.env {
        cmd.env(k, v);
    }
    if let Some(cwd) = &spec.cwd {
        if Path::new(cwd).is_dir() {
            cmd.current_dir(cwd);
        }
    }
    cmd.stdin(std::process::Stdio::null());
    #[cfg(not(target_os = "windows"))]
    {
        use std::os::unix::process::CommandExt;
        unsafe {
            cmd.pre_exec(|| {
                libc::setsid();
                Ok(())
            });
        }
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x00000008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;
        cmd.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }

    // Journalisation stdout/stderr
    if let Some(spec_log) = &spec.log_path {
        if let Ok(f) = std::fs::OpenOptions::new().create(true).append(true).open(spec_log) {
            if let Ok(f2) = f.try_clone() {
                cmd.stdout(std::process::Stdio::from(f));
                cmd.stderr(std::process::Stdio::from(f2));
            }
        }
    } else {
        let game_log = log_dir.join("output.log");
        if let Ok(f) = std::fs::OpenOptions::new().create(true).append(true).open(&game_log) {
            if let Ok(f2) = f.try_clone() {
                cmd.stdout(std::process::Stdio::from(f));
                cmd.stderr(std::process::Stdio::from(f2));
            }
        } else {
            cmd.stdout(std::process::Stdio::null());
            cmd.stderr(std::process::Stdio::null());
        }
    }

    let child = cmd.spawn().map_err(|e| {
        let _ = std::fs::write(&launch_log, format!("[{}] ERREUR: {}\n", now_iso(), e));
        format!("Impossible de lancer « {} » : {}", spec.program, e)
    })?;
    let pid = child.id();
    let _ = std::fs::write(&launch_log, format!("[{}] PID {}\n", now_iso(), pid));
    Ok((pid, Some(child), description))
}

/// Lance un programme (exécutable, outil Windows, installateur…) dans le préfixe Wine/Proton
/// du jeu, avec ses options de lancement Linux (Proton/UMU/Wine, préfixe, wrappers…).
pub fn run_program_in_prefix(paths: &StoragePaths, game: &Value, game_id: &str, program: &str) -> Result<Value, String> {
    let program_path = Path::new(program.trim());
    if program.trim().is_empty() || !program_path.is_file() {
        return Err("i18n:game.linux.error.programMissing".into());
    }
    let ext = extension_of(&program.to_lowercase());
    let is_window_program = matches!(ext.as_str(), ".exe" | ".bat" | ".cmd" | ".msi" | ".com");
    let mut patched = game.clone();
    if !patched.is_object() {
        patched = json!({});
    }
    let launch_obj = patched.as_object_mut().unwrap().entry("launch").or_insert_with(|| json!({}));
    if let Some(l) = launch_obj.as_object_mut() {
        l.insert("target".into(), json!(program.trim()));
        l.insert("args".into(), json!(""));
        l.insert("type".into(), json!(if is_window_program { "exe" } else { "native" }));
        let cwd = program_path.parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
        if !cwd.is_empty() {
            l.insert("cwd".into(), json!(cwd));
        }
    }
    let mut profile = normalize_profile(patched.get("linux"));
    if is_window_program {
        let runner = get_str(&profile, "runner");
        if runner == "native" || runner == "steam" || runner.is_empty() {
            if let Some(o) = profile.as_object_mut() {
                o.insert("runner".into(), json!("auto"));
            }
        }
    }
    if let Some(o) = patched.as_object_mut() {
        o.insert("linux".into(), profile);
    }
    let spec = build_spec(paths, &patched, game_id)?;
    let log_id = format!("{}-programme-prefixe", sanitize_file_component(game_id));
    let (pid, _child, command) = spawn_spec(spec, paths, &log_id)?;
    Ok(json!({ "ok": true, "pid": pid, "program": program.trim(), "command": command }))
}

/// Action sur un préfixe (init, winecfg, winetricks, suppression…).
pub fn prefix_action(paths: &StoragePaths, game_id: &str, prefix_value: &str, proton_selector: &str, action: &str, args: &str) -> Result<Value, String> {
    let prefix = if prefix_value.trim().is_empty() {
        default_prefix(paths, game_id)
    } else {
        PathBuf::from(expand_tilde(prefix_value))
    };
    match action {
        "open" => {
            let _ = std::fs::create_dir_all(&prefix);
            open::that_detached(&prefix).map_err(|e| format!("i18n:game.linux.error.openFolder|{}", e))?;
            Ok(json!({ "ok": true, "prefix": prefix.to_string_lossy() }))
        }
        "delete" => {
            let protected = [paths.portable_root.clone(), paths.data_dir.clone(), paths.artwork_dir.clone(), paths.cache_dir.clone()];
            if prefix.as_os_str().is_empty() || protected.iter().any(|p| path_is_inside(p, &prefix)) || prefix.parent().is_none() {
                return Err("i18n:game.linux.error.deleteProtected".into());
            }
            if prefix.exists() {
                std::fs::remove_dir_all(&prefix).map_err(|e| format!("i18n:game.linux.error.deleteFailed|{}", e))?;
            }
            Ok(json!({ "ok": true, "deleted": true, "prefix": prefix.to_string_lossy() }))
        }
        "init" | "winecfg" | "winetricks" => {
            #[cfg(target_os = "windows")]
            {
                return Err("i18n:game.linux.error.windowsOnly".into());
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = std::fs::create_dir_all(&prefix);
                let protons = detect_protons();
                let proton = find_proton_by_name_or_path(proton_selector, &protons).or_else(|| protons.first().cloned());
                let umu = which::which("umu-run").ok().map(|p| p.to_string_lossy().to_string());
                let wine = find_wine("");
                let mut env: HashMap<String, String> = HashMap::new();
                let (program, cmd_args): (String, Vec<String>) = match action {
                    "winetricks" => {
                        let wt = which::which("winetricks").map(|p| p.to_string_lossy().to_string()).ok().ok_or_else(|| "i18n:game.linux.error.winetricksMissing".to_string())?;
                        let mut wt_args: Vec<String> = Vec::new();
                        if args.trim() == "-q" || args.trim().split_whitespace().any(|a| a == "-q" || a == "--unattended") {
                            wt_args.push("-q".into());
                        }
                        wt_args.extend(args.split_whitespace().filter(|a| *a != "-q" && *a != "--unattended").map(|s| s.to_string()));
                        if wt_args.is_empty() {
                            wt_args.push("--gui".into());
                        }
                        (wt, wt_args)
                    }
                    "winecfg" => {
                        if let (Some(umu), Some(proton)) = (&umu, &proton) {
                            env.insert("PROTONPATH".into(), proton.path.clone());
                            (umu.clone(), vec!["winecfg".into()])
                        } else if let Some(umu) = &umu {
                            return Err("i18n:game.linux.error.noProtonWinecfg".into());
                        } else if let Some(wine) = &wine {
                            (wine.clone(), vec!["winecfg".into()])
                        } else {
                            return Err("i18n:game.linux.error.noWineTools".into());
                        }
                    }
                    _ => {
                        if let (Some(umu), Some(proton)) = (&umu, &proton) {
                            env.insert("PROTONPATH".into(), proton.path.clone());
                            (umu.clone(), vec!["wineboot".into(), "-u".into()])
                        } else if let Some(umu) = &umu {
                            return Err("i18n:game.linux.error.noProtonInit".into());
                        } else if let Some(wine) = &wine {
                            (wine.clone(), vec!["wineboot".into(), "-u".into()])
                        } else {
                            return Err("i18n:game.linux.error.noWineInit".into());
                        }
                    }
                };
                env.insert("WINEPREFIX".into(), prefix.to_string_lossy().to_string());
                let log = paths.logs_dir.join("game-logs").join(sanitize_file_component(game_id)).join("prefix-tools.log");
                if let Some(parent) = log.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                let mut cmd = std::process::Command::new(&program);
                scrub_child_environment(&mut cmd);
                cmd.args(&cmd_args).envs(&env);
                if let Ok(f) = std::fs::OpenOptions::new().create(true).append(true).open(&log) {
                    if let Ok(f2) = f.try_clone() {
                        cmd.stdout(std::process::Stdio::from(f));
                        cmd.stderr(std::process::Stdio::from(f2));
                    }
                }
                cmd.stdin(std::process::Stdio::null());
                let child = cmd.spawn().map_err(|e| format!("i18n:game.linux.error.spawnTool|{}", e))?;
                Ok(json!({ "ok": true, "started": true, "pid": child.id(), "prefix": prefix.to_string_lossy(), "log": log.to_string_lossy() }))
            }
        }
        _ => Err("i18n:game.linux.error.unknownAction".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_args_handles_quotes() {
        assert_eq!(split_args(r#""C:\Program Files\Game\game.exe" --foo 'bar baz'"#), vec!["C:\\Program Files\\Game\\game.exe", "--foo", "bar baz"]);
        assert!(split_args("   ").is_empty());
        assert_eq!(split_args("a  b\tc"), vec!["a", "b", "c"]);
    }

    #[test]
    fn launch_arguments_parse_env_and_wrappers() {
        let (env, wrappers, extra) = parse_launch_arguments("PROTON_LOG=1 gamemoderun %command% --fullscreen");
        assert_eq!(env.get("PROTON_LOG").map(|s| s.as_str()), Some("1"));
        assert_eq!(wrappers, vec!["gamemoderun"]);
        assert_eq!(extra, vec!["--fullscreen"]);
        // Variable d'environnement avec guillemets au milieu du jeton (chemins avec espaces).
        let (env3, wrappers3, extra3) = parse_launch_arguments("NX_DATA_ROOT=\"/mnt/SSD JEUX & VR/data\" %command% --play");
        assert_eq!(env3.get("NX_DATA_ROOT").map(|s| s.as_str()), Some("/mnt/SSD JEUX & VR/data"));
        assert!(wrappers3.is_empty());
        assert_eq!(extra3, vec!["--play"]);
        let (env2, wrappers2, extra2) = parse_launch_arguments("DXVK_HUD=fps MANGOHUD=1");
        assert_eq!(env2.len(), 2);
        assert!(wrappers2.is_empty());
        assert!(extra2.is_empty());
    }

    #[test]
    fn profile_normalization_defaults() {
        let p = normalize_profile(Some(&json!({ "runner": "bogus", "mangohud": 1 })));
        assert_eq!(p["runner"], "auto");
        assert_eq!(p["mangohud"], true);
        assert_eq!(p["useUmu"], true);
        assert_eq!(p["wow64"], false);
        assert_eq!(p["playtimeSeconds"], 0);
        assert_eq!(p["losslessEnabled"], false);
        assert_eq!(p["losslessDll"], "");
        assert_eq!(p["losslessMultiplier"], 2);
        assert_eq!(p["losslessFlow"], 100);
        assert_eq!(p["losslessPerformance"], false);
        assert_eq!(p["losslessHdr"], false);
        assert_eq!(p["losslessPresent"], "fifo");
    }

    #[test]
    fn lossless_profile_normalization_clamps_values() {
        let p = normalize_profile(Some(&json!({
            "losslessEnabled": true,
            "losslessDll": "  ~/jeux/Lossless.dll  ",
            "losslessMultiplier": 99,
            "losslessFlow": 5,
            "losslessPerformance": 1,
            "losslessHdr": true,
            "losslessPresent": "MAILBOX"
        })));
        assert_eq!(p["losslessEnabled"], true);
        assert_eq!(p["losslessDll"], "~/jeux/Lossless.dll");
        assert_eq!(p["losslessMultiplier"], 20);
        assert_eq!(p["losslessFlow"], 25);
        assert_eq!(p["losslessPerformance"], true);
        assert_eq!(p["losslessHdr"], true);
        assert_eq!(p["losslessPresent"], "mailbox");
        let q = normalize_profile(Some(&json!({ "losslessMultiplier": 1, "losslessFlow": 999, "losslessPresent": "bogus" })));
        assert_eq!(q["losslessMultiplier"], 2);
        assert_eq!(q["losslessFlow"], 100);
        assert_eq!(q["losslessPresent"], "fifo");
    }

    #[cfg(not(target_os = "windows"))]
    #[test]
    fn strip_appimage_path_entries_removes_mount_paths_and_keeps_host_paths() {
        let raw = std::ffi::OsString::from(
            "/tmp/.mount_abc/usr/bin:/home/user/.local/bin:/usr/bin:/tmp/.mount_old/usr/lib:/usr/bin:",
        );
        let cleaned = strip_appimage_path_entries(&raw, Some("/tmp/.mount_abc")).expect("chemins hôte conservés");
        assert_eq!(cleaned, std::ffi::OsString::from("/home/user/.local/bin:/usr/bin"));
        let cleaned = strip_appimage_path_entries(
            &std::ffi::OsString::from("/opt/mon-appimage/usr/lib:/usr/lib"),
            Some("/opt/mon-appimage"),
        ).expect("APPDIR retiré");
        assert_eq!(cleaned, std::ffi::OsString::from("/usr/lib"));
        assert!(strip_appimage_path_entries(&std::ffi::OsString::from("/tmp/.mount_x/usr/bin"), None).is_none());
    }

    #[test]
    fn lossless_env_variables_match_faugus_and_lsfg_vk() {
        let profile = json!({
            "losslessEnabled": true,
            "losslessMultiplier": 4,
            "losslessFlow": 85,
            "losslessPerformance": true,
            "losslessHdr": true,
            "losslessPresent": "mailbox"
        });
        let layer = LsfgLayer {
            manifest: PathBuf::from("/tmp/weegus-test-implicit/VkLayer_LSFGVK_frame_generation.json"),
            needs_layer_path: true,
        };
        let mut env: HashMap<String, String> = HashMap::new();
        let mut env_remove: Vec<String> = Vec::new();
        insert_lossless_env(&profile, Path::new("/jeux/Lossless Scaling/lsfg-vk.dll"), &layer, &mut env, &mut env_remove);
        assert_eq!(env.get("LSFG_LEGACY").map(String::as_str), Some("1"));
        assert_eq!(env.get("LSFGVK_ENV").map(String::as_str), Some("1"));
        assert_eq!(env.get("LSFGVK_DLL_PATH").map(String::as_str), Some("/jeux/Lossless Scaling/lsfg-vk.dll"));
        assert_eq!(env.get("LSFG_DLL_PATH").map(String::as_str), Some("/jeux/Lossless Scaling/lsfg-vk.dll"));
        assert_eq!(env.get("LSFGVK_MULTIPLIER").map(String::as_str), Some("4"));
        assert_eq!(env.get("LSFG_MULTIPLIER").map(String::as_str), Some("4"));
        assert_eq!(env.get("LSFGVK_FLOW_SCALE").map(String::as_str), Some("0.85"));
        assert_eq!(env.get("LSFG_FLOW_SCALE").map(String::as_str), Some("0.85"));
        assert_eq!(env.get("LSFGVK_PERFORMANCE_MODE").map(String::as_str), Some("1"));
        assert_eq!(env.get("LSFG_PERFORMANCE_MODE").map(String::as_str), Some("1"));
        assert_eq!(env.get("LSFG_HDR_MODE").map(String::as_str), Some("1"));
        assert_eq!(env.get("LSFG_EXPERIMENTAL_PRESENT_MODE").map(String::as_str), Some("mailbox"));
        assert_eq!(env.get("LSFGVK_OVERRIDE_PRESENT_MODE").map(String::as_str), Some("0"));
        assert_eq!(env.get("VK_ADD_IMPLICIT_LAYER_PATH").map(String::as_str), Some("/tmp/weegus-test-implicit"));
        assert_eq!(env.get("VK_LOADER_LAYERS_ENABLE").map(String::as_str), Some("VK_LAYER_LSFGVK_frame_generation"));
        assert!(env_remove.iter().any(|v| v == "DISABLE_LSFGVK"));
        // Couche déjà dans un dossier Vulkan standard : pas de chemin supplémentaire, valeur existante préservée.
        let standard = LsfgLayer { manifest: PathBuf::from("/usr/share/vulkan/implicit_layer.d/VkLayer_LSFGVK_frame_generation.json"), needs_layer_path: false };
        let mut env2: HashMap<String, String> = HashMap::new();
        env2.insert("VK_ADD_IMPLICIT_LAYER_PATH".into(), "/déjà/là".into());
        env2.insert("VK_LOADER_LAYERS_ENABLE".into(), "VK_LAYER_OTHER".into());
        let mut remove2: Vec<String> = Vec::new();
        insert_lossless_env(&json!({ "losslessPresent": "fifo" }), Path::new("/x/Lossless.dll"), &standard, &mut env2, &mut remove2);
        assert_eq!(env2.get("VK_ADD_IMPLICIT_LAYER_PATH").map(String::as_str), Some("/déjà/là"));
        assert_eq!(env2.get("VK_LOADER_LAYERS_ENABLE").map(String::as_str), Some("VK_LAYER_OTHER,VK_LAYER_LSFGVK_frame_generation"));
        assert_eq!(env2.get("LSFGVK_MULTIPLIER").map(String::as_str), Some("2"));
        assert_eq!(env2.get("LSFGVK_FLOW_SCALE").map(String::as_str), Some("1.00"));
        assert_eq!(env2.get("LSFGVK_OVERRIDE_PRESENT_MODE").map(String::as_str), Some("1"));
    }

    #[test]
    #[cfg(target_os = "linux")]
    fn linux_spec_injects_lossless_environment_when_available() {
        if detect_lossless_dll().is_none() || detect_lsfg_layer().is_none() {
            return; // environnement sans Lossless Scaling / LSFG-VK : test ignoré
        }
        let tmp = std::env::temp_dir().join(format!("weegus-lossless-spec-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        let script = tmp.join("run.sh");
        std::fs::write(&script, "#!/bin/sh\nexit 0\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let paths = StoragePaths::from_root(tmp.clone(), tmp.clone(), tmp.clone(), "portable".into());
        let game = json!({
            "launch": { "type": "native", "target": script.to_string_lossy(), "args": "", "cwd": tmp.to_string_lossy() },
            "linux": {
                "runner": "native",
                "useUmu": false,
                "losslessEnabled": true,
                "losslessMultiplier": 4,
                "losslessFlow": 85,
                "losslessPerformance": true,
                "losslessPresent": "mailbox"
            }
        });
        let spec = build_linux_spec(&paths, &game, "lossless-test").unwrap();
        assert_eq!(spec.env.get("LSFGVK_ENV").map(String::as_str), Some("1"));
        assert_eq!(spec.env.get("LSFG_LEGACY").map(String::as_str), Some("1"));
        let dll = detect_lossless_dll().unwrap().to_string_lossy().to_string();
        assert_eq!(spec.env.get("LSFGVK_DLL_PATH").map(String::as_str), Some(dll.as_str()));
        assert_eq!(spec.env.get("LSFGVK_MULTIPLIER").map(String::as_str), Some("4"));
        assert_eq!(spec.env.get("LSFGVK_FLOW_SCALE").map(String::as_str), Some("0.85"));
        assert_eq!(spec.env.get("LSFGVK_PERFORMANCE_MODE").map(String::as_str), Some("1"));
        assert!(spec.env.get("VK_LOADER_LAYERS_ENABLE").map(|v| v.contains("VK_LAYER_LSFGVK_frame_generation")).unwrap_or(false));
        assert!(spec.env_remove.iter().any(|v| v == "DISABLE_LSFGVK"));
        // Option désactivée : aucune variable Lossless injectée.
        let off = json!({
            "launch": { "type": "native", "target": script.to_string_lossy(), "args": "", "cwd": tmp.to_string_lossy() },
            "linux": { "runner": "native", "useUmu": false, "losslessEnabled": false }
        });
        let spec_off = build_linux_spec(&paths, &off, "lossless-test").unwrap();
        assert!(!spec_off.env.contains_key("LSFG_LEGACY"));
        assert!(!spec_off.env.contains_key("LSFGVK_DLL_PATH"));
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn lsfg_manifest_validation_checks_layer_and_library() {
        let dir = std::env::temp_dir().join(format!("weegus-lsfg-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let lib = dir.join("liblsfg-vk-layer.so");
        std::fs::write(&lib, b"fake").unwrap();
        let manifest = dir.join("VkLayer_LSFGVK_frame_generation.json");
        let valid = json!({
            "file_format_version": "1.1.0",
            "layer": {
                "name": "VK_LAYER_LSFGVK_frame_generation",
                "library_path": lib.to_string_lossy()
            }
        });
        std::fs::write(&manifest, valid.to_string()).unwrap();
        assert!(lsfg_layer_manifest_valid(&manifest));
        assert_eq!(find_lsfg_manifest_in_dir(&dir), Some(manifest.clone()));
        // Nom de couche incorrect ou bibliothèque absente → refusé.
        let invalid = json!({ "layer": { "name": "VK_LAYER_OTHER", "library_path": lib.to_string_lossy() } });
        std::fs::write(&manifest, invalid.to_string()).unwrap();
        assert!(!lsfg_layer_manifest_valid(&manifest));
        let invalid2 = json!({ "layer": { "name": "VK_LAYER_LSFGVK_frame_generation", "library_path": dir.join("absent.so").to_string_lossy() } });
        std::fs::write(&manifest, invalid2.to_string()).unwrap();
        assert!(!lsfg_layer_manifest_valid(&manifest));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
