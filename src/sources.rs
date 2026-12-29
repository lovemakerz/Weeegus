//! Découverte des sources (launchers) — cache `cache/source-discovery.json`, décoration pour l'interface,
//! favoris/masquage/alias, artworks, ajout à la bibliothèque et médias.

use crate::data::*;
use crate::paths::StoragePaths;
use crate::util::*;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

pub const CACHE_VERSION: i64 = 3;
pub const FUTURE_STORES: [&str; 4] = ["battlenet", "rockstar", "riot", "itch"];

fn cache_path(paths: &StoragePaths) -> PathBuf {
    paths.cache_dir.join("source-discovery.json")
}

fn hydrate_path(paths: &StoragePaths, value: &str) -> String {
    if value.trim().is_empty() {
        return String::new();
    }
    if is_absolute_path_like(value) {
        let p = Path::new(value);
        if p.exists() {
            return lexical_normalize(p).to_string_lossy().to_string();
        }
        return value.to_string();
    }
    let joined = paths.portable_root.join(value);
    lexical_normalize(&joined).to_string_lossy().to_string()
}

fn serialize_path(paths: &StoragePaths, value: &str) -> String {
    let v = value.trim();
    if v.is_empty() {
        return String::new();
    }
    let p = Path::new(v);
    if p.is_absolute() && path_is_inside(p, &paths.portable_root) {
        if let Ok(rel) = p.strip_prefix(&paths.portable_root) {
            return to_forward_slashes(&rel.to_string_lossy());
        }
    }
    v.to_string()
}

fn hydrate_cache(paths: &StoragePaths, mut cache: Value) -> Value {
    if let Some(games) = cache.get_mut("games").and_then(|g| g.as_array_mut()) {
        for game in games.iter_mut() {
            if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                for kind in ARTWORK_KINDS {
                    let val = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
                    arts.insert(kind.to_string(), json!(hydrate_path(paths, &val)));
                }
                if let Some(anim) = arts.get("animatedCover").filter(|v| v.is_object()).cloned() {
                    let mut a = anim.as_object().cloned().unwrap_or_default();
                    for k in ["sourcePath", "posterPath", "animationPath"] {
                        let val = a.get(k).map(js_string_or_empty).unwrap_or_default();
                        a.insert(k.to_string(), json!(hydrate_path(paths, &val)));
                    }
                    arts.insert("animatedCover".into(), Value::Object(a));
                }
            }
        }
    }
    cache
}

fn serialize_cache(paths: &StoragePaths, cache: &Value) -> Value {
    let mut out = cache.as_object().cloned().unwrap_or_default();
    if let Some(games) = out.get_mut("games").and_then(|g| g.as_array_mut()) {
        for game in games.iter_mut() {
            if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                for kind in ARTWORK_KINDS {
                    let val = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
                    arts.insert(kind.to_string(), json!(serialize_path(paths, &val)));
                }
                if let Some(anim) = arts.get("animatedCover").filter(|v| v.is_object()).cloned() {
                    let mut a = anim.as_object().cloned().unwrap_or_default();
                    for k in ["sourcePath", "posterPath", "animationPath"] {
                        let val = a.get(k).map(js_string_or_empty).unwrap_or_default();
                        a.insert(k.to_string(), json!(serialize_path(paths, &val)));
                    }
                    arts.insert("animatedCover".into(), Value::Object(a));
                }
            }
        }
    }
    Value::Object(out)
}

pub fn empty_cache() -> Value {
    json!({
        "cacheVersion": CACHE_VERSION,
        "scannedAt": "",
        "providers": [],
        "games": [],
        "ui": { "hiddenKeys": [], "favoriteKeys": [] }
    })
}

pub fn read_cache(paths: &StoragePaths) -> Value {
    let raw = std::fs::read_to_string(cache_path(paths)).ok().and_then(|r| serde_json::from_str::<Value>(&r).ok());
    match raw {
        Some(cached) => {
            let version = get_f64(&cached, "cacheVersion").unwrap_or(-1.0) as i64;
            if ![1, 2, CACHE_VERSION].contains(&version) {
                return empty_cache();
            }
            let mut c = cached;
            if let Some(m) = c.as_object_mut() {
                m.insert("cacheVersion".into(), json!(CACHE_VERSION));
            }
            hydrate_cache(paths, c)
        }
        None => empty_cache(),
    }
}

fn write_cache(paths: &StoragePaths, cache: &Value, ui: &Value) -> Result<(), String> {
    let mut out = cache.as_object().cloned().unwrap_or_default();
    out.insert("cacheVersion".into(), json!(CACHE_VERSION));
    out.insert("ui".into(), normalize_source_ui_data(ui, true));
    crate::atomic::write_json_atomic(&cache_path(paths), &serialize_cache(paths, &Value::Object(out)))
        .map_err(|e| format!("Écriture du cache des sources impossible : {}", e))
}

fn normalize_ui_state(value: &Value) -> Value {
    let source = if value.is_object() { value } else { &json!({}) };
    let clean_list = |key: &str| -> Vec<Value> {
        let mut seen: Vec<String> = Vec::new();
        if let Some(arr) = get(source, key).and_then(|v| v.as_array()) {
            for e in arr {
                let s = js_string_or_empty(e).trim().to_string();
                if !s.is_empty() && !seen.contains(&s) {
                    seen.push(s);
                }
            }
        }
        seen.into_iter().map(Value::String).collect()
    };
    let overrides = normalize_source_title_overrides(get(source, "titleOverrides").unwrap_or(&json!({})));
    let mut out = Map::new();
    out.insert("hiddenKeys".into(), Value::Array(clean_list("hiddenKeys")));
    out.insert("favoriteKeys".into(), Value::Array(clean_list("favoriteKeys")));
    if let Some(o) = overrides.as_object() {
        if !o.is_empty() {
            out.insert("titleOverrides".into(), overrides);
        }
    }
    Value::Object(out)
}

/// État UI autoritaire : `data.sourceUi` (v1+) sinon migré depuis le cache puis écrit dans les données.
pub fn get_ui_state(paths: &StoragePaths, data: &DataManager) -> Value {
    let loaded = data.load().ok();
    if let Some(source_ui) = loaded.as_ref().and_then(|d| d.get("sourceUi")) {
        if get_f64(source_ui, "version").unwrap_or(0.0) >= 1.0 {
            return normalize_ui_state(source_ui);
        }
    }
    let cache = read_cache(paths);
    let migrated = normalize_ui_state(cache.get("ui").unwrap_or(&json!({})));
    let _ = data.update_source_ui_state(&migrated);
    migrated
}


fn normalize_comparable_target(value: &str) -> String {
    let raw = value.trim();
    if raw.is_empty() {
        return String::new();
    }
    if !scheme_of(raw).is_empty() && !is_windows_drive_path(raw) {
        return raw.to_lowercase();
    }
    comparable_path(raw)
}

fn library_keys(data: &Value) -> (Vec<(String, String)>, Vec<(String, String)>, Vec<(String, String)>) {
    // listes de tuples (clé, gameId) pour externes, cibles, chemins d'installation
    let mut by_external: Vec<(String, String)> = Vec::new();
    let mut by_target: Vec<(String, String)> = Vec::new();
    let mut by_install: Vec<(String, String)> = Vec::new();
    if let Some(games) = data.get("games").and_then(|g| g.as_array()) {
        for game in games {
            let id = get_str(game, "id");
            let source = game.get("source").cloned().unwrap_or_else(|| json!({}));
            let provider = get_str(&source, "providerId").to_lowercase();
            let external = get_str(&source, "externalId");
            if !external.is_empty() && !provider.is_empty() {
                let key = format!("{}|{}", provider, external);
                if !by_external.iter().any(|(k, _)| *k == key) {
                    by_external.push((key, id.clone()));
                }
            }
            let target = normalize_comparable_target(&game.pointer("/launch/target").map(js_string_or_empty).unwrap_or_default());
            if !target.is_empty() && !by_target.iter().any(|(k, _)| *k == target) {
                by_target.push((target, id.clone()));
            }
            let install_src = {
                let s = get_str(&source, "installPath");
                if s.is_empty() { game.pointer("/launch/cwd").map(js_string_or_empty).unwrap_or_default() } else { s }
            };
            let install = normalize_comparable_target(&install_src);
            if !install.is_empty() && !by_install.iter().any(|(k, _)| *k == install) {
                by_install.push((install, id.clone()));
            }
        }
    }
    (by_external, by_target, by_install)
}

fn find_library_match(source_game: &Value, data: &Value, keys: &(Vec<(String, String)>, Vec<(String, String)>, Vec<(String, String)>)) -> Option<Value> {
    let provider = {
        let p = get_str(source_game, "providerId").to_lowercase();
        if p.is_empty() { get_str(source_game, "storeId").to_lowercase() } else { p }
    };
    let external = get_str(source_game, "externalId");
    let games = data.get("games").and_then(|g| g.as_array()).cloned().unwrap_or_default();
    let find_by_id = |id: &str| games.iter().find(|g| get_str(g, "id") == id).cloned();
    if !external.is_empty() && !provider.is_empty() {
        let key = format!("{}|{}", provider, external);
        if let Some((_, id)) = keys.0.iter().find(|(k, _)| *k == key) {
            if let Some(g) = find_by_id(id) {
                return Some(g);
            }
        }
    }
    if provider == "recomplauncher" {
        return None;
    }
    let target = normalize_comparable_target(&get_str(source_game, "launchTarget"));
    if !target.is_empty() {
        if let Some((_, id)) = keys.1.iter().find(|(k, _)| *k == target) {
            if let Some(g) = find_by_id(id) {
                return Some(g);
            }
        }
    }
    let install = normalize_comparable_target(&get_str(source_game, "installPath"));
    if !install.is_empty() {
        if let Some((_, id)) = keys.2.iter().find(|(k, _)| *k == install) {
            if let Some(g) = find_by_id(id) {
                return Some(g);
            }
        }
    }
    None
}

fn decorate_scan(scan: &Value, data: &Value, ui: &Value) -> Value {
    let normalized_ui = normalize_ui_state(ui);
    let hidden: Vec<String> = get(&normalized_ui, "hiddenKeys").and_then(|v| v.as_array()).map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
    let favorites: Vec<String> = get(&normalized_ui, "favoriteKeys").and_then(|v| v.as_array()).map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
    let overrides = get(&normalized_ui, "titleOverrides").and_then(|v| v.as_object()).cloned().unwrap_or_default();
    let keys = library_keys(data);

    let mut games_out: Vec<Value> = Vec::new();
    if let Some(games) = scan.get("games").and_then(|g| g.as_array()) {
        for game in games {
            let mut g = game.as_object().cloned().unwrap_or_default();
            let key = g.get("key").map(js_string_or_empty).unwrap_or_default();
            let linked = find_library_match(game, data, &keys);
            let original_title = g.get("title").map(js_string_or_empty).unwrap_or_default().trim().to_string();
            let custom_title = overrides.get(&key).map(js_string_or_empty).unwrap_or_default().trim().to_string();
            g.insert("title".into(), json!(if !custom_title.is_empty() { custom_title } else { original_title.clone() }));
            g.insert("originalTitle".into(), json!(original_title));
            g.insert("libraryGameId".into(), json!(linked.as_ref().map(|l| get_str(l, "id")).unwrap_or_default()));
            g.insert("libraryCategoryId".into(), json!(linked.as_ref().map(|l| get_str(l, "categoryId")).unwrap_or_default()));
            g.insert("inLibrary".into(), json!(linked.is_some()));
            g.insert("hidden".into(), json!(hidden.contains(&key)));
            g.insert("sourceFavorite".into(), json!(favorites.contains(&key)));
            games_out.push(Value::Object(g));
        }
    }
    let mut providers_out: Vec<Value> = scan.get("providers").and_then(|p| p.as_array()).cloned().unwrap_or_default();
    // Les launchers « planned » Windows-only ne sont exposés que sous Windows.
    #[cfg(target_os = "windows")]
    for id in FUTURE_STORES {
        if !providers_out.iter().any(|p| get_str(p, "id") == id) {
            providers_out.push(json!({
                "id": id, "storeId": id, "installed": false, "available": false, "gameCount": 0, "status": "planned",
                "installPath": "", "detectedThroughProvider": false
            }));
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = FUTURE_STORES;
    json!({
        "cacheVersion": CACHE_VERSION,
        "scannedAt": get_str(scan, "scannedAt"),
        "providers": providers_out,
        "games": games_out,
        "ui": normalized_ui
    })
}

fn clean_cache_for_ui(scan: &Value) -> Value {
    // retire les champs décorés avant persistance
    let mut out = scan.as_object().cloned().unwrap_or_default();
    if let Some(games) = out.get_mut("games").and_then(|g| g.as_array_mut()) {
        for g in games.iter_mut() {
            if let Some(m) = g.as_object_mut() {
                for k in ["libraryGameId", "libraryCategoryId", "inLibrary", "hidden", "sourceFavorite"] {
                    m.remove(k);
                }
            }
        }
    }
    Value::Object(out)
}

pub fn cached(paths: &StoragePaths, data: &DataManager) -> Result<Value, String> {
    let mut scan = read_cache(paths);
    let ui = get_ui_state(paths, data);
    if crate::providers::migrate_quiver_titles(&mut scan) {
        let _ = write_cache(paths, &scan, &ui);
    }
    let loaded = data.load()?;
    Ok(decorate_scan(&scan, &loaded, &ui))
}

pub fn scan(paths: &StoragePaths, data: &DataManager, options: Value) -> Result<Value, String> {
    let requested: Vec<String> = options
        .get("providerIds")
        .and_then(|v| v.as_array())
        .map(|a| a.iter().map(|v| js_string_or_empty(v).trim().to_lowercase()).filter(|s| !s.is_empty()).collect())
        .unwrap_or_default();
    let force = options.get("force").map(truthy).unwrap_or(false);
    let existing = read_cache(paths);
    let loaded = data.load()?;
    let ui = get_ui_state(paths, data);
    if !force && !get_str(&existing, "scannedAt").is_empty() {
        let mut existing = existing;
        if crate::providers::migrate_quiver_titles(&mut existing) {
            let _ = write_cache(paths, &existing, &ui);
        }
        return Ok(decorate_scan(&existing, &loaded, &ui));
    }
    let recomp_path = loaded.pointer("/settings/sources/recompLauncherPath").map(js_string_or_empty).unwrap_or_default();
    let result = crate::providers::scan_all(paths, data, &requested, &recomp_path, force, &existing)?;
    let mut cache = clean_cache_for_ui(&result);
    if let Some(m) = cache.as_object_mut() {
        m.insert("cacheVersion".into(), json!(CACHE_VERSION));
    }
    write_cache(paths, &cache, &ui)?;
    let reloaded = read_cache(paths);
    Ok(decorate_scan(&reloaded, &loaded, &ui))
}

pub fn toggle_favorite(paths: &StoragePaths, data: &DataManager, key: &str) -> Result<Value, String> {
    let cache = read_cache(paths);
    let exists = cache.get("games").and_then(|g| g.as_array()).map(|a| a.iter().any(|g| get_str(g, "key") == key)).unwrap_or(false);
    if !exists {
        return Err("Jeu détecté introuvable.".into());
    }
    let ui = get_ui_state(paths, data);
    let mut favorites: Vec<String> = ui.get("favoriteKeys").and_then(|v| v.as_array()).map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
    if favorites.iter().any(|k| k == key) {
        favorites.retain(|k| k != key);
    } else {
        favorites.push(key.to_string());
    }
    let updated_ui = data.update_source_ui_state(&json!({ "favoriteKeys": favorites }))?;
    let ui_state = updated_ui.get("sourceUi").cloned().unwrap_or_else(create_default_source_ui_data);
    write_cache(paths, &cache, &ui_state)?;
    let data_now = data.load()?;
    Ok(decorate_scan(&cache, &data_now, &ui_state))
}

pub fn hide_game(paths: &StoragePaths, data: &DataManager, key: &str, hidden: bool) -> Result<Value, String> {
    let cache = read_cache(paths);
    let exists = cache.get("games").and_then(|g| g.as_array()).map(|a| a.iter().any(|g| get_str(g, "key") == key)).unwrap_or(false);
    if !exists {
        return Err("Jeu détecté introuvable.".into());
    }
    let ui = get_ui_state(paths, data);
    let mut hidden_keys: Vec<String> = ui.get("hiddenKeys").and_then(|v| v.as_array()).map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
    if hidden {
        if !hidden_keys.iter().any(|k| k == key) {
            hidden_keys.push(key.to_string());
        }
    } else {
        hidden_keys.retain(|k| k != key);
    }
    let updated_ui = data.update_source_ui_state(&json!({ "hiddenKeys": hidden_keys }))?;
    let ui_state = updated_ui.get("sourceUi").cloned().unwrap_or_else(create_default_source_ui_data);
    write_cache(paths, &cache, &ui_state)?;
    let data_now = data.load()?;
    Ok(decorate_scan(&cache, &data_now, &ui_state))
}

fn source_artwork_root(paths: &StoragePaths, store_id: &str) -> PathBuf {
    let slug: String = if store_id.trim().is_empty() { "unknown".to_string() } else { store_id.trim().to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' { c } else { '-' }).collect() };
    paths.cache_dir.join("source-artworks").join(slug)
}

fn source_artwork_dir(paths: &StoragePaths, game: &Value) -> PathBuf {
    let store = {
        let p = get_str(game, "providerId");
        if p.is_empty() { get_str(game, "storeId") } else { p }
    };
    let external = {
        let e = get_str(game, "externalId");
        if e.is_empty() { get_str(game, "key") } else { e }
    };
    let slug: String = external.trim().to_lowercase().chars().map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-' { c } else { '-' }).collect();
    source_artwork_root(paths, &store).join(if slug.is_empty() { "game".into() } else { slug })
}

fn owned_source_artwork(paths: &StoragePaths, file_path: &str, store_id: &str) -> bool {
    if file_path.trim().is_empty() {
        return false;
    }
    path_is_inside(Path::new(file_path), &source_artwork_root(paths, store_id))
}

fn usable_artwork_file(p: &Path) -> bool {
    std::fs::metadata(p).map(|m| m.is_file() && m.len() > 0).unwrap_or(false)
}

fn apply_artwork_assignments(paths: &StoragePaths, game: &mut Value, assignments: &Value, allow_clear: bool) {
    let Some(assign_obj) = assignments.as_object() else { return };
    let store = { let p = get_str(game, "providerId"); if p.is_empty() { get_str(game, "storeId") } else { p } };
    let dir = source_artwork_dir(paths, game);
    let mut arts = game.get("artworks").and_then(|a| a.as_object()).cloned().unwrap_or_default();
    for kind in ARTWORK_KINDS {
        if !assign_obj.contains_key(kind) {
            continue;
        }
        let source_path = assign_obj.get(kind).map(js_string_or_empty).unwrap_or_default().trim().to_string();
        let previous_path = arts.get(kind).map(js_string_or_empty).unwrap_or_default().trim().to_string();
        if source_path.is_empty() {
            if !allow_clear {
                continue;
            }
            arts.insert(kind.into(), json!(""));
            if kind == "cover" {
                arts.insert("animatedCover".into(), json!({}));
            }
            if !previous_path.is_empty() && owned_source_artwork(paths, &previous_path, &store) {
                let _ = std::fs::remove_file(&previous_path);
            }
            continue;
        }
        let src = Path::new(&source_path);
        if !usable_artwork_file(src) {
            continue;
        }
        if previous_path.eq_ignore_ascii_case(&source_path) {
            arts.insert(kind.into(), json!(previous_path));
            continue;
        }
        let src_ext = { let e = extension_of(&source_path); if e.is_empty() { ".png".to_string() } else { e } };
        let is_video = matches!(src_ext.as_str(), ".webm" | ".mp4" | ".mov" | ".mkv");
        let ext = if is_video { ".png".to_string() } else { src_ext };
        let token = format!("{:x}-{:08x}", now_ms(), rand::random::<u32>());
        let dest = dir.join(format!("{}-{}{}", kind, token, ext));
        let _ = std::fs::create_dir_all(&dir);
        let copied_ok = if is_video {
            crate::media::video_first_frame_to_png(src, &dest)
        } else {
            std::fs::copy(src, &dest).map(|_| usable_artwork_file(&dest)).unwrap_or(false)
        };
        if !copied_ok {
            let _ = std::fs::remove_file(&dest);
            continue;
        }
        // Vignette statique légère : jamais d'image animée de plusieurs dizaines de Mo dans les cartes.
        crate::media::optimize_source_artwork_file(&dest);
        let dest_str = dest.to_string_lossy().to_string();
        arts.insert(kind.into(), json!(dest_str.clone()));
        if kind == "cover" && !previous_path.eq_ignore_ascii_case(&dest_str) {
            arts.insert("animatedCover".into(), json!({}));
        }
        if !previous_path.is_empty() && !previous_path.eq_ignore_ascii_case(&dest_str) && owned_source_artwork(paths, &previous_path, &store) {
            let _ = std::fs::remove_file(&previous_path);
        }
        // supprime le fichier temporaire scraped s'il diffère de la destination
        let scraped_root = paths.scraped_artwork_dir();
        if path_is_inside(src, &scraped_root) && !previous_path.eq_ignore_ascii_case(&source_path) {
            let _ = std::fs::remove_file(src);
        }
    }
    if let Some(m) = game.as_object_mut() {
        m.insert("artworks".into(), Value::Object(arts));
    }
}

pub fn update_game_artworks(paths: &StoragePaths, data: &DataManager, key: &str, artworks: &Value, artwork_search_name: &str, title: &Value) -> Result<Value, String> {
    let mut cache = read_cache(paths);
    let ui = get_ui_state(paths, data);
    {
        let Some(games) = cache.get_mut("games").and_then(|g| g.as_array_mut()) else {
            return cached(paths, data);
        };
        let Some(game) = games.iter_mut().find(|g| get_str(g, "key") == key) else {
            return Err("Jeu détecté introuvable.".into());
        };
        apply_artwork_assignments(paths, game, artworks, true);
        if !artwork_search_name.trim().is_empty() {
            if let Some(m) = game.as_object_mut() {
                m.insert("artworkSearchName".into(), json!(artwork_search_name.trim()));
            }
        }
    }
    if let Some(t) = title.as_str() {
        if !t.trim().is_empty() {
            let mut ui_mut = ui.as_object().cloned().unwrap_or_default();
            let mut overrides = ui_mut.get("titleOverrides").and_then(|v| v.as_object()).cloned().unwrap_or_default();
            overrides.insert(key.to_string(), json!(t.trim().chars().take(180).collect::<String>()));
            let patch = json!({ "titleOverrides": Value::Object(overrides) });
            let updated = data.update_source_ui_state(&patch)?;
            let ui_state = updated.get("sourceUi").cloned().unwrap_or_else(create_default_source_ui_data);
            write_cache(paths, &cache, &ui_state)?;
            return cached(paths, data);
        }
    }
    write_cache(paths, &cache, &ui)?;
    cached(paths, data)
}

pub fn sanitize_segment(value: &str) -> String {
    value.chars().map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' { c } else { '_' }).collect()
}

pub fn add_to_library(paths: &StoragePaths, data: &DataManager, current: &Value, key: &str, category_id: &str) -> Result<(), String> {
    let cache = read_cache(paths);
    let game = cache.get("games").and_then(|g| g.as_array()).and_then(|a| a.iter().find(|g| get_str(g, "key") == key)).cloned().ok_or_else(|| "Jeu détecté introuvable. Actualisez les sources.".to_string())?;
    let provider = {
        let p = get_str(&game, "providerId").to_lowercase();
        if p.is_empty() { get_str(&game, "storeId").to_lowercase() } else { p }
    };
    let external = get_str(&game, "externalId");
    let already = current.get("games").and_then(|g| g.as_array()).map(|lib| lib.iter().any(|entry| {
        let s = normalize_source_link(entry.get("source").unwrap_or(&json!({})));
        get_str(&s, "providerId") == provider && !external.is_empty() && get_str(&s, "externalId") == external
    })).unwrap_or(false);
    if already {
        return Ok(());
    }
    let arts = game.get("artworks").cloned().unwrap_or_else(|| json!({}));
    let mut artwork_paths = Map::new();
    for kind in ARTWORK_KINDS {
        let p = get_str(&arts, kind);
        if !p.is_empty() && Path::new(&p).is_file() {
            artwork_paths.insert(kind.to_string(), json!(p));
        }
    }
    let launch_type = {
        let t = get_str(&game, "launchType");
        if t.is_empty() { "protocol".to_string() } else { t }
    };
    let launch_cwd = {
        let c = get_str(&game, "launchCwd");
        if c.is_empty() { get_str(&game, "installPath") } else { c }
    };
    let search_name = {
        let a = get_str(&game, "artworkSearchName");
        if a.is_empty() { get_str(&game, "title") } else { a }
    };
    let payload = json!({
        "title": get_str(&game, "title"),
        "artworkSearchName": search_name,
        "categoryId": category_id,
        "target": get_str(&game, "launchTarget"),
        "args": get_str(&game, "launchArgs"),
        "type": launch_type,
        "cwd": launch_cwd,
        "source": {
            "providerId": get_str(&game, "providerId"),
            "storeId": get_str(&game, "storeId"),
            "externalId": external,
            "installPath": get_str(&game, "installPath"),
            "launchTarget": get_str(&game, "launchTarget"),
            "detectedAt": get_str(&game, "detectedAt")
        },
        "artworkPaths": Value::Object(artwork_paths),
        "favorite": false,
        "linux": game.get("linux").cloned().unwrap_or(Value::Null)
    });
    data.add_game(&payload)?;
    Ok(())
}

fn find_source_index(cache: &Value, source_link: &Value) -> Option<usize> {
    let provider = get_str(source_link, "providerId").to_lowercase();
    let external = get_str(source_link, "externalId");
    let target = normalize_comparable_target(&get_str(source_link, "launchTarget"));
    let install = normalize_comparable_target(&get_str(source_link, "installPath"));
    let games = cache.get("games").and_then(|g| g.as_array())?;
    games.iter().position(|g| {
        let gid = { let p = get_str(g, "providerId"); if p.is_empty() { get_str(g, "storeId") } else { p } }.to_lowercase();
        if !provider.is_empty() && gid == provider && !external.is_empty() && get_str(g, "externalId") == external {
            return true;
        }
        if provider == "recomplauncher" {
            return false;
        }
        let gtarget = normalize_comparable_target(&get_str(g, "launchTarget"));
        if !target.is_empty() && gtarget == target {
            return true;
        }
        let ginstall = normalize_comparable_target(&get_str(g, "installPath"));
        !install.is_empty() && ginstall == install
    })
}

pub fn sync_library_game_to_source(paths: &StoragePaths, data: &DataManager, game: &Value, _ui: Value) -> Result<(), String> {
    let source_link = normalize_source_link(game.get("source").unwrap_or(&json!({})));
    if get_str(&source_link, "providerId").is_empty() && get_str(&source_link, "externalId").is_empty() {
        return Ok(());
    }
    let mut cache = read_cache(paths);
    let Some(index) = find_source_index(&cache, &source_link) else {
        return Ok(());
    };
    let ui = get_ui_state(paths, data);
    let mut game_artworks = Map::new();
    if let Some(arts) = game.get("artworks").and_then(|a| a.as_object()) {
        for kind in ARTWORK_KINDS {
            let v = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
            if !v.trim().is_empty() && usable_artwork_file(Path::new(v.trim())) {
                game_artworks.insert(kind.to_string(), json!(v));
            }
        }
    }
    if let Some(games) = cache.get_mut("games").and_then(|g| g.as_array_mut()) {
        if let Some(sg) = games.get_mut(index) {
            if !game_artworks.is_empty() {
                let assignments = Value::Object(game_artworks);
                apply_artwork_assignments(paths, sg, &assignments, false);
            }
            let search = get_str(game, "artworkSearchName");
            if !search.trim().is_empty() {
                if let Some(m) = sg.as_object_mut() {
                    m.insert("artworkSearchName".into(), json!(search));
                }
            }
            let mut media = sg.get("media").and_then(|m| m.as_object()).cloned().unwrap_or_default();
            media.insert("librarySyncedAt".into(), json!(now_iso()));
            if let Some(m) = sg.as_object_mut() {
                m.insert("media".into(), Value::Object(media));
            }
        }
    }
    write_cache(paths, &cache, &ui)
}

pub fn reload_persisted_ui_state(_paths: &StoragePaths, _data: &DataManager) -> Result<(), String> {
    Ok(())
}

pub fn set_prepared_animated_cover(paths: &StoragePaths, data: &DataManager, key: &str, record: &Value) -> Result<(), String> {
    let mut cache = read_cache(paths);
    let ui = get_ui_state(paths, data);
    if let Some(games) = cache.get_mut("games").and_then(|g| g.as_array_mut()) {
        if let Some(game) = games.iter_mut().find(|g| get_str(g, "key") == key) {
            let cover = game.pointer("/artworks/cover").map(js_string_or_empty).unwrap_or_default();
            let normalized = normalize_animated_cover_record(Some(record), &cover);
            if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                arts.insert("animatedCover".into(), normalized);
            }
        }
    }
    write_cache(paths, &cache, &ui)
}

pub fn clear_prepared_animated_cover_records(paths: &StoragePaths) -> Result<(), String> {
    let mut cache = read_cache(paths);
    if let Some(games) = cache.get_mut("games").and_then(|g| g.as_array_mut()) {
        for game in games.iter_mut() {
            if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                arts.insert("animatedCover".into(), json!({}));
            }
        }
    }
    let ui = cache.get("ui").cloned().unwrap_or_else(create_default_source_ui_data);
    write_cache(paths, &cache, &ui)
}

// ---------------------------------------------------------------------------
// Médias des sources
// ---------------------------------------------------------------------------

pub async fn ensure_primary_covers(app: &tauri::AppHandle, state: &std::sync::Arc<crate::state::AppState>, options: Value) -> Result<Value, String> {
    let store_id = { let s = get_str(&options, "storeId"); if s.is_empty() { "steam".to_string() } else { s } };
    let force = options.get("force").map(truthy).unwrap_or(false);
    let api_key = {
        let s = get_str(&options, "apiKey");
        if !s.is_empty() { s } else {
            let _g = state.data_lock.lock().unwrap();
            state.data.load().ok().and_then(|d| d.pointer("/settings/artworks/steamgriddbApiKey").map(js_string_or_empty)).unwrap_or_default()
        }
    };
    if api_key.trim().is_empty() {
        let (sources, data) = { let _g = state.data_lock.lock().unwrap(); (cached(&state.paths, &state.data)?, state.data.load()?) };
        return Ok(json!({ "sources": sources, "data": data, "ok": false, "message": "Clé API SteamGridDB absente." }));
    }
    crate::steamgriddb::ensure_primary_covers(app, state, &store_id, &api_key, force).await
}

pub async fn scrape_all_media(app: &tauri::AppHandle, state: &std::sync::Arc<crate::state::AppState>, store_id: &str, options: Value) -> Result<Value, String> {
    crate::steamgriddb::scrape_all_media(app, state, store_id, options).await
}

pub fn cancel_media_scrape(store_id: &str) -> Result<Value, String> {
    crate::steamgriddb::cancel_media(store_id)
}

pub fn media_stores(paths: &StoragePaths, data: &DataManager) -> Result<Value, String> {
    let cache = read_cache(paths);
    let ui = get_ui_state(paths, data);
    let decorated = decorate_scan(&cache, &data.load()?, &ui);
    let mut counts: std::collections::BTreeMap<String, (i64, i64, i64)> = std::collections::BTreeMap::new();
    if let Some(games) = decorated.get("games").and_then(|g| g.as_array()) {
        for game in games {
            let store = { let s = get_str(game, "storeId"); if s.is_empty() { get_str(game, "providerId") } else { s } };
            if store.is_empty() {
                continue;
            }
            let e = counts.entry(store).or_insert((0, 0, 0));
            e.0 += 1;
            let arts = game.get("artworks").cloned().unwrap_or_else(|| json!({}));
            if usable_artwork_file(Path::new(&get_str(&arts, "cover"))) {
                e.1 += 1;
            }
            if ARTWORK_KINDS.iter().any(|k| usable_artwork_file(Path::new(&get_str(&arts, k)))) {
                e.2 += 1;
            }
        }
    }
    let stores: Vec<Value> = counts.into_iter().map(|(store, (total, cover, media))| json!({ "storeId": store, "total": total, "withCover": cover, "withMedia": media })).collect();
    Ok(json!({ "stores": stores }))
}

pub fn delete_media(paths: &StoragePaths, data: &DataManager, store_id: &str) -> Result<Value, String> {
    let mut cache = read_cache(paths);
    let mut cleared_games = 0usize;
    let mut cleared_media = 0usize;
    if let Some(games) = cache.get_mut("games").and_then(|g| g.as_array_mut()) {
        for game in games.iter_mut() {
            let store = { let s = get_str(game, "storeId"); if s.is_empty() { get_str(game, "providerId") } else { s } };
            if !store_id.is_empty() && store != store_id {
                continue;
            }
            let mut touched = false;
            let owned_roots = [paths.scraped_artwork_dir(), paths.prepared_artwork_dir(), paths.cache_dir.join("source-artworks")];
            if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                for kind in ARTWORK_KINDS {
                    let val = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
                    if !val.is_empty() && owned_roots.iter().any(|root| path_is_inside(Path::new(&val), root)) {
                        let _ = std::fs::remove_file(&val);
                        arts.insert(kind.into(), json!(""));
                        cleared_media += 1;
                        touched = true;
                    }
                }
                arts.insert("animatedCover".into(), json!({}));
            }
            if touched {
                cleared_games += 1;
            }
        }
    }
    let ui = get_ui_state(paths, data);
    write_cache(paths, &cache, &ui)?;
    let sources = cached(paths, data)?;
    Ok(json!({ "storeId": store_id, "clearedGames": cleared_games, "clearedMedia": cleared_media, "sources": sources }))
}
