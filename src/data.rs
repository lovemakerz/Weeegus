//! Gestionnaire de données Weeegus : schéma v6, migrations, normalisation, chemins portables, CRUD,
//! réglages, radio, états UI des sources et références d'artworks.
//! Portage fidèle de `src/main/dataManager.js` + `dataMigrations.js`.

use crate::atomic;
use crate::paths::StoragePaths;
use crate::settings_schema::*;
use crate::survival;
use crate::util::*;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::path::{Path, PathBuf};

pub const CURRENT_SCHEMA_VERSION: i64 = 6;
pub const ARTWORK_KINDS: [&str; 5] = ["cover", "hero", "header", "logo", "icon"];
const BACKUP_KIND: &str = "weegus-full-backup";
const BACKUP_FORMAT_VERSION: i64 = 2;
pub const BACKUP_ALLOWED_ROOTS: [&str; 5] = [
    "data",
    "artworks",
    "cache/scraped-artworks",
    "cache/prepared-artworks",
    "cache/animated-covers-v3",
];
pub const MANAGED_ARTWORK_EXTENSIONS: [&str; 9] = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".webm", ".ico", ".svg"];

pub fn art_extension(path: &str) -> String {
    extension_of(path)
}

pub fn is_managed_artwork_extension(value: &str) -> bool {
    MANAGED_ARTWORK_EXTENSIONS.contains(&art_extension(value).as_str())
}

pub fn create_default_radio_data() -> Value {
    json!({
        "version": 1,
        "favorites": [],
        "userStations": [],
        "history": [],
        "lastStationId": "",
        "lastView": "stations",
        "lastGenre": "all",
        "resumeOnStartup": false,
        "volume": 0.72,
        "muted": false,
        "colorMode": "dynamic",
        "customColor": "#6c63ff"
    })
}

pub fn create_default_source_ui_data() -> Value {
    json!({ "version": 1, "hiddenKeys": [], "favoriteKeys": [] })
}

pub fn create_default_data() -> Value {
    let now = now_iso();
    json!({
        "schemaVersion": CURRENT_SCHEMA_VERSION,
        "appVersion": crate::paths::app_version(),
        "createdAt": now,
        "updatedAt": now,
        "settings": create_default_settings(),
        "categories": [],
        "games": [],
        "recentLaunches": [],
        "radio": create_default_radio_data(),
        "sourceUi": create_default_source_ui_data()
    })
}

// ---------------------------------------------------------------------------
// Migrations
// ---------------------------------------------------------------------------

fn schema_version_of(input: &Value) -> i64 {
    if !input.is_object() {
        return 0;
    }
    let v = get(input, "schemaVersion");
    match v {
        None | Some(Value::Null) => 0,
        Some(v) => {
            if let Some(s) = v.as_str() {
                if s.trim().is_empty() {
                    return 0;
                }
            }
            match js_number(v) {
                Some(n) if n >= 0.0 && n.fract() == 0.0 && n <= i64::MAX as f64 => n as i64,
                _ => 0,
            }
        }
    }
}

fn ensure_object<'a>(parent: &'a mut Value, key: &str) -> &'a mut Map<String, Value> {
    if !parent.get(key).map(|v| v.is_object()).unwrap_or(false) {
        if let Some(m) = parent.as_object_mut() {
            m.insert(key.to_string(), json!({}));
        }
    }
    parent.get_mut(key).and_then(|v| v.as_object_mut()).unwrap()
}

fn set_default(target: &mut Map<String, Value>, key: &str, value: Value) {
    if !target.contains_key(key) || target.get(key).map(|v| v.is_null()).unwrap_or(true) {
        target.insert(key.to_string(), value);
    }
}

fn migrate_v0_v1(input: &Value) -> Value {
    let mut data = if input.is_object() { input.clone() } else { json!({}) };
    if !data.get("games").map(|v| v.is_array()).unwrap_or(false) {
        let replacement = if let Some(lib) = data.get("library").filter(|v| v.is_array()) {
            Some(lib.clone())
        } else {
            data.get("items").filter(|v| v.is_array()).cloned()
        };
        if let Some(m) = data.as_object_mut() {
            m.insert("games".into(), replacement.unwrap_or_else(|| json!([])));
        }
    }
    if !data.get("categories").map(|v| v.is_array()).unwrap_or(false) {
        let replacement = data.get("gameCategories").filter(|v| v.is_array()).cloned().unwrap_or_else(|| json!([]));
        if let Some(m) = data.as_object_mut() {
            m.insert("categories".into(), replacement);
        }
    }
    if !data.get("recentLaunches").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("recentLaunches".into(), json!([]));
        }
    }
    if !data.get("settings").map(|v| v.is_object()).unwrap_or(false) {
        let replacement = data.get("config").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
        if let Some(m) = data.as_object_mut() {
            m.insert("settings".into(), replacement);
        }
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("schemaVersion".into(), json!(1));
    }
    data
}

fn migrate_v1_v2(input: &Value) -> Value {
    let mut data = input.clone();
    if !data.get("settings").map(|v| v.is_object()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("settings".into(), json!({}));
        }
    }
    let mut settings_val = data.get("settings").cloned().unwrap_or_else(|| json!({}));
    {
        let sources = ensure_object(&mut settings_val, "sources");
        set_default(sources, "enabledStores", json!([]));
        set_default(sources, "storeOrder", json!(["steam", "heroic", "epic", "gog", "amazon", "ea", "ubisoft", "battlenet", "rockstar", "riot", "xbox", "itch", "recomplauncher", "lutris", "faugus", "quiver", "decompbuddy"]));
        set_default(sources, "categoryPosition", json!("right"));
        set_default(sources, "homeTab", json!("recent"));
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("settings".into(), settings_val);
    }
    if !data.get("recentLaunches").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("recentLaunches".into(), json!([]));
        }
    }
    if !data.get("games").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("games".into(), json!([]));
        }
    }
    if let Some(games) = data.get_mut("games").and_then(|v| v.as_array_mut()) {
        for game in games.iter_mut() {
            if !game.is_object() {
                continue;
            }
            let title_raw = get(game, "title").map(js_string_or_empty).filter(|s| !s.is_empty())
                .or_else(|| get(game, "name").map(js_string_or_empty).filter(|s| !s.is_empty()))
                .unwrap_or_else(|| "Jeu sans nom".into());
            let title = if truthy(get(game, "title").unwrap_or(&Value::Null)) { title_raw.clone() } else { "Jeu sans nom".into() };
            let _ = title_raw;
            let search_name = get(game, "searchName").map(js_string_or_empty).filter(|s| !s.is_empty()).unwrap_or_else(|| title.clone());
            if let Some(obj) = game.as_object_mut() {
                set_default(obj, "artworkSearchName", json!(search_name));
            }
            if !game.get("source").map(|v| v.is_object()).unwrap_or(false) {
                let pick = |keys: &[&str]| -> String {
                    for k in keys {
                        if let Some(v) = game.get(*k) {
                            if !v.is_null() {
                                return js_string_or_empty(v).trim().to_lowercase();
                            }
                        }
                    }
                    String::new()
                };
                let provider_id = pick(&["providerId", "launcherId"]);
                let store_id_raw = pick(&["storeId"]);
                let store_id = if store_id_raw.is_empty() { provider_id.clone() } else { store_id_raw };
                let external_id = pick(&["externalId", "appId"]);
                if !provider_id.is_empty() || !store_id.is_empty() || !external_id.is_empty() {
                    let install_path = game.get("installPath").map(js_string_or_empty).unwrap_or_default();
                    let launch_target = game.get("launchTarget").map(js_string_or_empty).unwrap_or_default();
                    if let Some(obj) = game.as_object_mut() {
                        obj.insert("source".into(), json!({
                            "providerId": provider_id,
                            "storeId": store_id,
                            "externalId": external_id,
                            "installPath": install_path,
                            "launchTarget": launch_target
                        }));
                    }
                }
            }
        }
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("schemaVersion".into(), json!(2));
    }
    data
}

fn migrate_v2_v3(input: &Value) -> Value {
    let mut data = input.clone();
    let mut settings = data.get("settings").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    if !settings.get("survival").map(|v| v.is_object()).unwrap_or(false) {
        let enabled = match settings.get("hp_mode_enabled") {
            Some(v) if !v.is_null() => truthy(v),
            _ => data.get("hp_mode_enabled").map(truthy).unwrap_or(false),
        };
        let hp = match settings.get("hp_value") {
            Some(v) if !v.is_null() => js_number(v).unwrap_or(100.0),
            _ => data.get("hp_value").and_then(js_number).unwrap_or(100.0),
        };
        if let Some(m) = settings.as_object_mut() {
            m.insert("survival".into(), json!({ "enabled": enabled, "hp": hp, "maxHp": 100, "categoryBonusCount": 0 }));
        }
    }
    if !settings.get("easterEggs").map(|v| v.is_object()).unwrap_or(false) {
        if let Some(m) = settings.as_object_mut() {
            m.insert("easterEggs".into(), json!({}));
        }
    }
    {
        let survival_enabled = settings.get("survival").map(|s| get_bool(s, "enabled")).unwrap_or(false);
        if let Some(eggs) = settings.get_mut("easterEggs").and_then(|v| v.as_object_mut()) {
            set_default(eggs, "total", json!(3));
            let mut disc = eggs.get("discovered").and_then(|v| v.as_object()).cloned().unwrap_or_default();
            if !eggs.get("discovered").map(|v| v.is_object()).unwrap_or(false) {
                // setDefault sur discovered: on crée l'objet
            }
            set_default(&mut disc, "weegusSound", json!(false));
            set_default(&mut disc, "survival", json!(survival_enabled));
            set_default(&mut disc, "weegusGame", json!(false));
            eggs.insert("discovered".into(), Value::Object(disc));
            let mut wg = eggs.get("weegusGame").and_then(|v| v.as_object()).cloned().unwrap_or_default();
            set_default(&mut wg, "bestScore", json!(0));
            eggs.insert("weegusGame".into(), Value::Object(wg));
        }
        if !settings.get("onboarding").map(|v| v.is_object()).unwrap_or(false) {
            if let Some(m) = settings.as_object_mut() {
                m.insert("onboarding".into(), json!({ "guideVersion": 1, "status": "completed", "currentStep": "" }));
            }
        }
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("settings".into(), settings);
    }
    if !data.get("recentLaunches").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("recentLaunches".into(), json!([]));
        }
    }
    if !data.get("games").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("games".into(), json!([]));
        }
    }
    if let Some(games) = data.get_mut("games").and_then(|v| v.as_array_mut()) {
        for game in games.iter_mut() {
            if !game.is_object() {
                continue;
            }
            let shortcut = game.get("shortcutPath").map(js_string_or_empty).unwrap_or_default();
            let picked = game.get("pickedPath").map(js_string_or_empty).unwrap_or_default();
            let icon_src = game.get("iconSourcePath").map(js_string_or_empty).unwrap_or_default();
            {
                let launch = ensure_object(game, "launch");
                set_default(launch, "shortcutPath", json!(shortcut));
                set_default(launch, "pickedPath", json!(picked));
                set_default(launch, "iconSourcePath", json!(icon_src));
            }
            {
                let arts = ensure_object(game, "artworks");
                for kind in ARTWORK_KINDS {
                    set_default(arts, kind, json!(""));
                }
            }
            if let Some(obj) = game.as_object_mut() {
                set_default(obj, "executableIconFallbackAttempted", json!(false));
                set_default(obj, "executableIconFallbackSourceKey", json!(""));
            }
        }
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("schemaVersion".into(), json!(3));
    }
    data
}

fn migrate_v3_v4(input: &Value) -> Value {
    let mut data = input.clone();
    let mut settings = data.get("settings").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    {
        let general = ensure_object(&mut settings, "general");
        set_default(general, "language", json!("auto"));
        set_default(general, "launchAtWindowsStartup", json!(false));
        set_default(general, "minimizeOnGameLaunch", json!(false));
        set_default(general, "closeOnGameLaunch", json!(false));
        if general.get("closeOnGameLaunch").map(truthy).unwrap_or(false) {
            general.insert("minimizeOnGameLaunch".into(), json!(false));
        }
    }
    {
        let sources = ensure_object(&mut settings, "sources");
        set_default(sources, "mediaKeepExistingCovers", json!(true));
        set_default(sources, "mediaPreferAnimatedCovers", json!(false));
    }
    {
        let arts = ensure_object(&mut settings, "artworks");
        set_default(arts, "activeSource", json!("steamgriddb"));
        set_default(arts, "animatedCovers", json!("hover"));
        set_default(arts, "steamgriddbApiKey", json!(""));
    }
    {
        let cats = ensure_object(&mut settings, "categories");
        set_default(cats, "homeIcon", json!("home"));
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("settings".into(), settings);
    }
    if !data.get("recentLaunches").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("recentLaunches".into(), json!([]));
        }
    }
    if !data.get("games").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("games".into(), json!([]));
        }
    }
    if let Some(games) = data.get_mut("games").and_then(|v| v.as_array_mut()) {
        for game in games.iter_mut() {
            if !game.is_object() {
                continue;
            }
            let arts = ensure_object(game, "artworks");
            set_default(arts, "header", json!(""));
        }
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("schemaVersion".into(), json!(4));
    }
    data
}

fn migrate_v4_v5(input: &Value) -> Value {
    let mut data = input.clone();
    let mut settings = data.get("settings").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    {
        let arts = ensure_object(&mut settings, "artworks");
        set_default(arts, "animatedCoverPerformance", json!("performance"));
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("settings".into(), settings);
        m.insert("schemaVersion".into(), json!(5));
    }
    data
}

fn migrate_v5_v6(input: &Value) -> Value {
    let mut data = input.clone();
    let mut settings = data.get("settings").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    {
        let arts = ensure_object(&mut settings, "artworks");
        set_default(arts, "preferAnimatedCovers", json!(true));
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("settings".into(), settings);
    }
    if !data.get("games").map(|v| v.is_array()).unwrap_or(false) {
        if let Some(m) = data.as_object_mut() {
            m.insert("games".into(), json!([]));
        }
    }
    if let Some(games) = data.get_mut("games").and_then(|v| v.as_array_mut()) {
        for game in games.iter_mut() {
            if !game.is_object() {
                continue;
            }
            let arts = ensure_object(game, "artworks");
            if !arts.get("animatedCover").map(|v| v.is_object()).unwrap_or(false) {
                arts.insert("animatedCover".into(), json!({}));
            }
        }
    }
    if let Some(m) = data.as_object_mut() {
        m.insert("schemaVersion".into(), json!(6));
    }
    data
}

/// Retourne (data, from_version, migrated, applied).
pub fn migrate_data(input: &Value) -> Result<(Value, i64, bool, Vec<Value>), String> {
    let source_version = schema_version_of(input);
    if source_version > CURRENT_SCHEMA_VERSION {
        return Err(format!(
            "Le fichier de données utilise le schéma {}, plus récent que le schéma {} pris en charge par cette version de Weeegus.",
            source_version, CURRENT_SCHEMA_VERSION
        ));
    }
    let mut data = if input.is_object() { input.clone() } else { json!({}) };
    let mut version = source_version;
    let mut applied = Vec::new();
    while version < CURRENT_SCHEMA_VERSION {
        let (next, id) = match version {
            0 => (migrate_v0_v1(&data), "legacy-root-to-v1"),
            1 => (migrate_v1_v2(&data), "sources-and-library-v2"),
            2 => (migrate_v2_v3(&data), "survival-easter-eggs-v3"),
            3 => (migrate_v3_v4(&data), "windows-options-and-artworks-v4"),
            4 => (migrate_v4_v5(&data), "animated-cover-engine-v2-settings-v5"),
            5 => (migrate_v5_v6(&data), "animated-cover-engine-v3-prepared-media-v6"),
            _ => return Err(format!("Migration de données manquante pour le schéma {} vers {}.", version, version + 1)),
        };
        data = next;
        let next_version = schema_version_of(&data);
        if next_version != version + 1 {
            return Err(format!("La migration {} n’a pas produit le schéma attendu {}.", id, version + 1));
        }
        applied.push(json!({ "id": id, "fromVersion": version, "toVersion": next_version }));
        version = next_version;
    }
    Ok((data, source_version, !applied.is_empty(), applied))
}

// ---------------------------------------------------------------------------
// Normalisations
// ---------------------------------------------------------------------------

pub fn normalize_animated_cover_record(value: Option<&Value>, cover_path: &str) -> Value {
    let record = value.filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let source_path = get_str(&record, "sourcePath");
    let poster_path = get_str(&record, "posterPath");
    let animation_path = get_str(&record, "animationPath");
    let engine_version = get_f64(&record, "engineVersion").unwrap_or(0.0);
    let status = get_str(&record, "status");
    let ready = engine_version == 3.0 && status == "ready" && !source_path.is_empty() && !poster_path.is_empty() && !animation_path.is_empty();
    if !ready && source_path.is_empty() && poster_path.is_empty() && animation_path.is_empty() {
        return json!({});
    }
    let int = |key: &str| -> i64 { get_f64(&record, key).map(|n| if n.is_nan() { 0.0 } else { n.trunc() }).unwrap_or(0.0) as i64 };
    json!({
        "engineVersion": get_f64(&record, "engineVersion").filter(|n| !n.is_nan()).unwrap_or(0.0) as i64,
        "posterRevision": int("posterRevision"),
        "animationRevision": int("animationRevision"),
        "failureRevision": int("failureRevision"),
        "sourcePath": if source_path.is_empty() { cover_path.to_string() } else { source_path },
        "sourceHash": get_str(&record, "sourceHash"),
        "sourceSize": get_f64(&record, "sourceSize").unwrap_or(0.0),
        "sourceMtimeMs": int("sourceMtimeMs"),
        "posterPath": poster_path,
        "animationPath": animation_path,
        "preparedAt": get_str(&record, "preparedAt"),
        "failedAt": get_str(&record, "failedAt"),
        "status": if ready { "ready".to_string() } else if status.is_empty() { "pending".to_string() } else { status },
        "errorCode": get_str(&record, "errorCode"),
        "error": get_str(&record, "error")
    })
}

pub fn normalize_source_title_overrides(value: &Value) -> Value {
    let mut out = Map::new();
    if let Some(map) = value.as_object() {
        for (key, title) in map {
            if out.len() >= 5000 {
                break;
            }
            if !key.contains(':') || key.chars().count() > 240 || key.chars().any(|c| (c as u32) < 0x20) {
                continue;
            }
            if let Some(t) = title.as_str() {
                let trimmed: String = t.trim().chars().take(180).collect();
                if !trimmed.is_empty() {
                    out.insert(key.clone(), Value::String(trimmed));
                }
            }
        }
    }
    Value::Object(out)
}

pub fn normalize_source_ui_data(value: &Value, initialized: bool) -> Value {
    let source = if value.is_object() { value } else { &json!({}) };
    let clean_list = |key: &str| -> Vec<Value> {
        let mut seen: Vec<String> = Vec::new();
        if let Some(arr) = get(source, key).and_then(|v| v.as_array()) {
            for entry in arr {
                let s = js_string_or_empty(entry).trim().to_string();
                if !s.is_empty() && !seen.contains(&s) && seen.len() < 5000 {
                    seen.push(s);
                }
            }
        }
        seen.into_iter().map(Value::String).collect()
    };
    let title_overrides = normalize_source_title_overrides(get(source, "titleOverrides").unwrap_or(&json!({})));
    let version = if initialized && get_f64(source, "version").unwrap_or(1.0) >= 1.0 { 1 } else { 0 };
    let mut out = Map::new();
    out.insert("version".into(), json!(version));
    out.insert("hiddenKeys".into(), Value::Array(clean_list("hiddenKeys")));
    out.insert("favoriteKeys".into(), Value::Array(clean_list("favoriteKeys")));
    if let Some(obj) = title_overrides.as_object() {
        if !obj.is_empty() {
            out.insert("titleOverrides".into(), title_overrides);
        }
    }
    Value::Object(out)
}

fn is_private_host(host: &str) -> bool {
    let h = host.trim_matches(|c| c == '[' || c == ']').to_lowercase();
    if h == "localhost" || h.ends_with(".localhost") || h.ends_with(".local") || h == "::1" || h == "0.0.0.0" {
        return true;
    }
    if let Some(rest) = h.strip_prefix("127.") {
        return rest.parse::<u8>().is_ok() || true;
    }
    if h.starts_with("10.") || h.starts_with("192.168.") {
        return true;
    }
    if let Some(rest) = h.strip_prefix("172.") {
        if let Some(first) = rest.split('.').next().and_then(|s| s.parse::<u8>().ok()) {
            if (16..=31).contains(&first) {
                return true;
            }
        }
    }
    for prefix in ["fc", "fd", "fe8", "fe9", "fea", "feb"] {
        if h.starts_with(prefix) {
            return true;
        }
    }
    false
}

/// Validation/normalisation d'URL distante (radio). Retourne Err(message) si invalide.
pub fn normalize_remote_url(value: &str) -> Result<String, String> {
    let raw = value.trim();
    if raw.is_empty() || raw.chars().count() > 2048 {
        return Err("Adresse de radio absente ou trop longue.".into());
    }
    let mut parsed = url::Url::parse(raw).map_err(|_| "Adresse de radio invalide.".to_string())?;
    if parsed.scheme() != "http" && parsed.scheme() != "https" {
        return Err("Seules les adresses HTTP et HTTPS sont autorisées.".into());
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err("Les adresses contenant un identifiant ou un mot de passe sont interdites.".into());
    }
    let host = parsed.host_str().unwrap_or("").to_string();
    if is_private_host(&host) {
        return Err("Les adresses locales ou privées ne sont pas autorisées pour une web radio.".into());
    }
    parsed.set_fragment(None);
    Ok(parsed.to_string())
}

pub fn normalize_radio_data(value: &Value) -> Value {
    let source = if value.is_object() { value } else { &json!({}) };
    let clean_id = |input: &str| -> String {
        input
            .trim()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == ':' || *c == '_' || *c == '-')
            .take(120)
            .collect()
    };
    let mut favorites: Vec<Value> = Vec::new();
    if let Some(arr) = get(source, "favorites").and_then(|v| v.as_array()) {
        for entry in arr {
            if favorites.len() >= 500 {
                break;
            }
            let id = clean_id(&js_string_or_empty(entry));
            if !id.is_empty() && !favorites.iter().any(|f| f.as_str() == Some(id.as_str())) {
                favorites.push(Value::String(id));
            }
        }
    }
    let mut user_stations = Vec::new();
    if let Some(arr) = get(source, "userStations").and_then(|v| v.as_array()) {
        for station in arr.iter().take(500) {
            if !station.is_object() {
                continue;
            }
            let name: String = get_str(station, "name").trim().chars().take(120).collect();
            let stream_raw = get_str(station, "streamUrl");
            let stream_url = match normalize_remote_url(&stream_raw) {
                Ok(u) => u,
                Err(_) => continue,
            };
            if name.is_empty() {
                continue;
            }
            let website = if get_str(station, "website").trim().is_empty() {
                String::new()
            } else {
                normalize_remote_url(&get_str(station, "website")).unwrap_or_default()
            };
            let mut id = clean_id(&get_str(station, "id"));
            if id.is_empty() {
                id = random_id("radio");
            }
            let provider: String = {
                let p = get_str(station, "provider");
                let p = if p.trim().is_empty() { "Ma radio".to_string() } else { p };
                p.trim().chars().take(80).collect()
            };
            let genres: Value = {
                let raw = get(station, "genres").and_then(|v| v.as_array()).cloned().unwrap_or_else(|| vec![Value::String("other".into())]);
                let mut seen: Vec<String> = Vec::new();
                for g in raw {
                    let s = js_string_or_empty(&g).trim().to_lowercase();
                    if !s.is_empty() && !seen.contains(&s) && seen.len() < 8 {
                        seen.push(s);
                    }
                }
                Value::Array(seen.into_iter().map(Value::String).collect())
            };
            let color = normalize_hex_js(get(station, "color"), "#6c63ff");
            let created = {
                let c = get_str(station, "createdAt");
                if c.is_empty() { now_iso() } else { c }
            };
            let updated = {
                let c = get_str(station, "updatedAt");
                if c.is_empty() { now_iso() } else { c }
            };
            user_stations.push(json!({
                "id": id,
                "name": name,
                "provider": provider,
                "streamUrl": stream_url,
                "website": website,
                "genres": genres,
                "color": color,
                "userAdded": true,
                "createdAt": created,
                "updatedAt": updated
            }));
        }
    }
    let mut history = Vec::new();
    if let Some(arr) = get(source, "history").and_then(|v| v.as_array()) {
        for entry in arr.iter().take(50) {
            let id = clean_id(&get_str(entry, "id"));
            let name: String = get_str(entry, "name").trim().chars().take(120).collect();
            if id.is_empty() || name.is_empty() {
                continue;
            }
            history.push(json!({ "id": id, "name": name, "listenedAt": get_str(entry, "listenedAt") }));
        }
    }
    let requested_view = get_str(source, "lastView").trim().to_lowercase();
    let last_view = if ["stations", "favorites", "mine", "history"].contains(&requested_view.as_str()) { requested_view } else { "stations".into() };
    let requested_genre = get_str(source, "lastGenre").trim().to_lowercase();
    let valid_genre = !requested_genre.is_empty() && requested_genre.len() <= 60
        && requested_genre.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == ':' || c == '-');
    let last_genre = if valid_genre { requested_genre } else { "all".into() };
    let volume = get_f64(source, "volume").filter(|n| !n.is_nan()).map(|v| v.clamp(0.0, 1.0)).unwrap_or(0.72);
    json!({
        "version": 1,
        "favorites": favorites,
        "userStations": user_stations,
        "history": history,
        "lastStationId": clean_id(&get_str(source, "lastStationId")),
        "lastView": last_view,
        "lastGenre": last_genre,
        "resumeOnStartup": get_bool(source, "resumeOnStartup"),
        "volume": volume,
        "muted": get_bool(source, "muted"),
        "colorMode": if get_str(source, "colorMode") == "custom" { "custom" } else { "dynamic" },
        "customColor": normalize_hex_js(get(source, "customColor"), "#6c63ff")
    })
}

pub fn normalize_source_link(value: &Value) -> Value {
    let source = if value.is_object() { value } else { &json!({}) };
    let provider_id = get_str(source, "providerId").trim().to_lowercase();
    let mut store_id = get_str(source, "storeId").trim().to_lowercase();
    if store_id.is_empty() {
        store_id = provider_id.clone();
    }
    let external_id = get_str(source, "externalId").trim().to_string();
    if provider_id.is_empty() && store_id.is_empty() && external_id.is_empty() {
        return json!({});
    }
    json!({
        "providerId": provider_id,
        "storeId": store_id,
        "externalId": external_id,
        "installPath": get_str(source, "installPath").trim(),
        "launchTarget": get_str(source, "launchTarget").trim(),
        "detectedAt": get_str(source, "detectedAt")
    })
}

fn normalize_recent_target(value: &str) -> String {
    let raw = value.trim();
    if raw.is_empty() {
        return String::new();
    }
    let is_proto = scheme_of(raw).is_empty() == false && !is_windows_drive_path(raw);
    if is_proto {
        return raw.to_lowercase();
    }
    let norm = lexical_normalize(Path::new(raw)).to_string_lossy().to_string();
    if cfg!(windows) { norm.to_lowercase() } else { norm }
}

fn same_recent_identity(left: &Value, right: &Value) -> bool {
    let lk = get_str(left, "key");
    let rk = get_str(right, "key");
    if !lk.is_empty() && lk == rk {
        return true;
    }
    let lg = get_str(left, "gameId");
    let rg = get_str(right, "gameId");
    if !lg.is_empty() && lg == rg {
        return true;
    }
    let le = get_str(left, "externalId").trim().to_string();
    let re = get_str(right, "externalId").trim().to_string();
    if !le.is_empty() && le == re {
        let lp = get_str(left, "providerId").trim().to_lowercase();
        let rp = get_str(right, "providerId").trim().to_lowercase();
        let ls = {
            let s = get_str(left, "storeId").trim().to_lowercase();
            if s.is_empty() { lp.clone() } else { s }
        };
        let rs = {
            let s = get_str(right, "storeId").trim().to_lowercase();
            if s.is_empty() { rp.clone() } else { s }
        };
        if (!lp.is_empty() && lp == rp) || (!ls.is_empty() && ls == rs) {
            return true;
        }
    }
    let lt = normalize_recent_target(&get_str(left, "launchTarget"));
    let rt = normalize_recent_target(&get_str(right, "launchTarget"));
    !lt.is_empty() && lt == rt
}

pub fn normalize_recent_launches(value: &Value) -> Value {
    let mut entries: Vec<Value> = Vec::new();
    if let Some(arr) = value.as_array() {
        for item in arr {
            if !item.is_object() {
                continue;
            }
            let game_id = get_str(item, "gameId").trim().to_string();
            let provider_id = get_str(item, "providerId").trim().to_lowercase();
            let store_id = {
                let s = get_str(item, "storeId").trim().to_lowercase();
                if s.is_empty() { provider_id.clone() } else { s }
            };
            let external_id = get_str(item, "externalId").trim().to_string();
            let mut key = get_str(item, "key").trim().to_string();
            if key.is_empty() {
                if !game_id.is_empty() {
                    key = format!("library:{}", game_id);
                } else if !provider_id.is_empty() && !external_id.is_empty() {
                    key = format!("{}:{}", provider_id, external_id);
                }
            }
            if key.is_empty() {
                continue;
            }
            let launched_at = {
                let v = get_str(item, "launchedAt");
                if v.is_empty() { now_iso() } else { v }
            };
            let entry = json!({
                "key": key,
                "gameId": game_id,
                "providerId": provider_id,
                "storeId": store_id,
                "externalId": external_id,
                "title": get_str(item, "title").trim(),
                "launchTarget": get_str(item, "launchTarget").trim(),
                "artworkPath": get_str(item, "artworkPath").trim(),
                "launchedAt": launched_at
            });
            if entries.iter().any(|existing| same_recent_identity(existing, &entry)) {
                continue;
            }
            entries.push(entry);
            if entries.len() >= 10 {
                break;
            }
        }
    }
    Value::Array(entries)
}

fn normalize_steam_fields(game: &mut Map<String, Value>) {
    let has = |keys: &[&str]| -> bool {
        keys.iter().any(|k| game.get(*k).map(|v| !v.is_null() && !js_string_or_empty(v).trim().is_empty()).unwrap_or(false))
    };
    let raw_artwork = game
        .get("steamArtworkFiles")
        .or_else(|| game.get("steam_artwork_files"))
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let artwork_files: Vec<Value> = raw_artwork.iter().map(|x| Value::String(js_string_or_empty(x).trim().to_string())).filter(|v| v.as_str().map(|s| !s.is_empty()).unwrap_or(false)).collect();
    let any = has(&[
        "steamAccountId", "steam_account_id", "steamAccountName", "steam_account_name", "steamShortcutId", "steam_shortcut_id", "steamAppId", "steam_appid",
    ]) || !artwork_files.is_empty();
    if !any {
        return;
    }
    let pick_str = |a: &str, b: &str| -> String {
        match game.get(a) {
            Some(v) if !v.is_null() => js_string_or_empty(v).trim().to_string(),
            _ => match game.get(b) {
                Some(v) if !v.is_null() => js_string_or_empty(v).trim().to_string(),
                _ => String::new(),
            },
        }
    };
    let account_id = pick_str("steamAccountId", "steam_account_id");
    let account_name = pick_str("steamAccountName", "steam_account_name");
    let shortcut_id = pick_str("steamShortcutId", "steam_shortcut_id");
    let raw_app_id = game.get("steamAppId").filter(|v| !v.is_null()).or_else(|| game.get("steam_appid").filter(|v| !v.is_null())).cloned();
    let app_id_value: Value = match raw_app_id {
        None => Value::Null,
        Some(Value::String(s)) if s.is_empty() => Value::Null,
        Some(v) => match js_number(&v) {
            Some(n) if !n.is_nan() => {
                if n.fract() == 0.0 { json!(n as i64) } else { json!(n) }
            }
            _ => v,
        },
    };
    let app_id_value = if app_id_value.is_null() {
        if let Some(v) = game.get("steamAppId").cloned() { v } else { json!("") }
    } else {
        app_id_value
    };
    game.insert("steamAccountId".into(), json!(account_id));
    game.insert("steamAccountName".into(), json!(account_name));
    game.insert("steamShortcutId".into(), json!(shortcut_id));
    game.insert("steamAppId".into(), app_id_value.clone());
    game.insert("steamArtworkFiles".into(), Value::Array(artwork_files.clone()));
    game.insert("steam_account_id".into(), json!(account_id));
    game.insert("steam_account_name".into(), json!(account_name));
    game.insert("steam_shortcut_id".into(), json!(shortcut_id));
    game.insert("steam_appid".into(), app_id_value);
    game.insert("steam_artwork_files".into(), Value::Array(artwork_files));
}

fn has_untouched_legacy_starter_categories(categories: &[Value], games: &[Value]) -> bool {
    if !games.is_empty() || categories.len() != 2 {
        return false;
    }
    let mut norm: Vec<(String, String, String)> = categories
        .iter()
        .map(|c| (
            get_str(c, "id").to_lowercase(),
            get_str(c, "name").to_lowercase(),
            get_str(c, "color").to_lowercase(),
        ))
        .collect();
    norm.sort_by(|a, b| a.0.cmp(&b.0));
    norm[0] == ("arcade".into(), "arcade".into(), "#6c63ff".into())
        && norm[1] == ("pc".into(), "pc".into(), "#3f7a4d".into())
}

pub fn normalize_data(input: &Value) -> Result<Value, String> {
    let fallback = create_default_data();
    let source = if input.is_object() { input.clone() } else { fallback.clone() };
    let (mut data, _from, _migrated, _applied) = migrate_data(&source)?;
    let now = now_iso();

    if let Some(obj) = data.as_object_mut() {
        obj.insert("schemaVersion".into(), json!(CURRENT_SCHEMA_VERSION));
        obj.insert("appVersion".into(), json!(crate::paths::app_version()));
        let created = raw_str(obj.get("createdAt"));
        if created.is_empty() {
            obj.insert("createdAt".into(), json!(now));
        }
        let updated = raw_str(obj.get("updatedAt"));
        if updated.is_empty() {
            obj.insert("updatedAt".into(), json!(now));
        }
    }

    let raw_settings = data.get("settings").cloned().unwrap_or_else(|| fallback["settings"].clone());
    let normalized_settings = normalize_settings(&raw_settings);
    let (settings_after_reset, reset_applied) = apply_mandatory_default_theme_reset(&normalized_settings, &now);

    let categories_arr: Vec<Value> = data.get("categories").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let games_arr: Vec<Value> = data.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    let remove_starter = has_untouched_legacy_starter_categories(&categories_arr, &games_arr);

    let global_color_after = get(&settings_after_reset, "categories").and_then(|c| c.get("globalColor")).map(js_string_or_empty).unwrap_or_else(|| "#8a2be2".into());

    let mut new_categories: Vec<Value> = Vec::new();
    for category in categories_arr {
        if !category.is_object() {
            continue;
        }
        let id = {
            let raw = get_str(&category, "id");
            if raw.is_empty() { random_id("cat") } else { raw }
        };
        let name = {
            let raw = get_str(&category, "name");
            if raw.is_empty() { "Catégorie".to_string() } else { raw }
        };
        let color = if reset_applied {
            global_color_after.clone()
        } else {
            let raw = get_str(&category, "color");
            if raw.is_empty() { "#6c63ff".to_string() } else { raw }
        };
        let color_explicit = if reset_applied { false } else { get_bool(&category, "colorExplicit") };
        let created = { let v = get_str(&category, "createdAt"); if v.is_empty() { now.clone() } else { v } };
        let updated = { let v = get_str(&category, "updatedAt"); if v.is_empty() { now.clone() } else { v } };
        let mut obj = category.as_object().cloned().unwrap_or_default();
        obj.insert("id".into(), json!(id));
        obj.insert("name".into(), json!(name));
        obj.insert("color".into(), json!(color));
        obj.insert("colorExplicit".into(), json!(color_explicit));
        obj.insert("createdAt".into(), json!(created));
        obj.insert("updatedAt".into(), json!(updated));
        new_categories.push(Value::Object(obj));
    }
    if remove_starter {
        new_categories.clear();
    }

    let mut used_ids: Vec<String> = Vec::new();
    let mut new_games: Vec<Value> = Vec::new();
    for game in games_arr {
        if !game.is_object() {
            continue;
        }
        let title = {
            let raw = get_str(&game, "title");
            if raw.is_empty() { "Jeu sans nom".to_string() } else { raw }
        };
        let raw_id = get_str(&game, "id");
        let id = if !raw_id.is_empty() && !used_ids.contains(&raw_id) {
            raw_id
        } else {
            unique_id_from_title(&title, &used_ids)
        };
        used_ids.push(id.clone());

        let launch_in = get(&game, "launch").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
        let target = {
            let t = get_str(&launch_in, "target");
            if t.is_empty() { get_str(&game, "path") } else { t }
        };
        let mut launch_obj = launch_in.as_object().cloned().unwrap_or_default();
        let launch_type = {
            let t = get_str(&launch_in, "type");
            if t.is_empty() { infer_launch_type(&target) } else { t }
        };
        launch_obj.insert("type".into(), json!(launch_type));
        launch_obj.insert("target".into(), json!(target));
        launch_obj.insert("args".into(), json!(get_str(&launch_in, "args")));
        let cwd = {
            let c = get_str(&launch_in, "cwd");
            if c.is_empty() { dirname_or_empty(&target) } else { c }
        };
        launch_obj.insert("cwd".into(), json!(cwd));
        for (key, legacy_key) in [("shortcutPath", "shortcutPath"), ("pickedPath", "pickedPath"), ("iconSourcePath", "iconSourcePath")] {
            let v = {
                let a = get_str(&launch_in, key);
                if a.is_empty() { get_str(&game, legacy_key) } else { a }
            };
            launch_obj.insert(key.into(), json!(v));
        }

        let arts_in = get(&game, "artworks").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
        let mut arts_obj = arts_in.as_object().cloned().unwrap_or_default();
        for kind in ARTWORK_KINDS {
            let v = get_str(&arts_in, kind);
            arts_obj.insert(kind.into(), json!(v));
        }
        let cover = get_str(&arts_in, "cover");
        arts_obj.insert("animatedCover".into(), normalize_animated_cover_record(get(&arts_in, "animatedCover"), &cover));

        let mut obj = game.as_object().cloned().unwrap_or_default();
        let search = {
            let a = get_str(&game, "artworkSearchName").trim().to_string();
            if !a.is_empty() { a } else {
                let b = get_str(&game, "searchName").trim().to_string();
                if !b.is_empty() { b } else { title.clone() }
            }
        };
        obj.insert("artworkSearchName".into(), json!(if search.is_empty() { title.clone() } else { search }));
        obj.insert("favorite".into(), json!(get_bool(&game, "favorite")));
        let category_id = get_str(&game, "categoryId");
        obj.insert("categoryId".into(), json!(category_id));
        obj.insert("launch".into(), Value::Object(launch_obj));
        obj.insert("artworks".into(), Value::Object(arts_obj));
        obj.insert("executableIconFallbackAttempted".into(), json!(get_bool(&game, "executableIconFallbackAttempted")));
        obj.insert("executableIconFallbackSourceKey".into(), json!(get_str(&game, "executableIconFallbackSourceKey")));
        if game.get("linux").map(|v| v.is_object()).unwrap_or(false) {
            obj.insert("linux".into(), crate::launch::normalize_profile(game.get("linux")));
        }
        obj.insert("source".into(), normalize_source_link(get(&game, "source").unwrap_or(&json!({}))));
        normalize_steam_fields(&mut obj);
        let created = { let v = get_str(&game, "createdAt"); if v.is_empty() { now.clone() } else { v } };
        let updated = { let v = get_str(&game, "updatedAt"); if v.is_empty() { now.clone() } else { v } };
        obj.insert("createdAt".into(), json!(created));
        obj.insert("updatedAt".into(), json!(updated));
        new_games.push(Value::Object(obj));
    }

    let recent = normalize_recent_launches(data.get("recentLaunches").unwrap_or(&json!([])));
    let radio_raw = data.get("radio").filter(|v| v.is_object()).cloned().unwrap_or_else(|| fallback["radio"].clone());
    let radio = normalize_radio_data(&radio_raw);
    let source_ui_initialized = data.get("sourceUi").and_then(|v| v.get("version")).and_then(js_number).unwrap_or(0.0) >= 1.0;
    let source_ui = normalize_source_ui_data(data.get("sourceUi").unwrap_or(&json!({})), source_ui_initialized);

    if let Some(obj) = data.as_object_mut() {
        obj.insert("settings".into(), settings_after_reset);
        obj.insert("categories".into(), Value::Array(new_categories));
        obj.insert("games".into(), Value::Array(new_games));
        obj.insert("recentLaunches".into(), recent);
        obj.insert("radio".into(), radio);
        obj.insert("sourceUi".into(), source_ui);
    }
    Ok(data)
}

fn raw_str(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        _ => String::new(),
    }
}

fn normalize_category_list(value: &[Value], existing_categories: &[Value]) -> Value {
    let now = now_iso();
    let mut existing_by_id: Map<String, Value> = Map::new();
    for cat in existing_categories {
        if let Some(obj) = cat.as_object() {
            existing_by_id.insert(get_str(cat, "id"), Value::Object(obj.clone()));
        }
    }
    let mut used_ids: Vec<String> = Vec::new();
    let blocked = ["favorites", "all", "uncategorized"];
    let mut out = Vec::new();
    for category in value {
        if !category.is_object() {
            continue;
        }
        let name = {
            let n = get_str(category, "name").trim().to_string();
            if n.is_empty() { "Catégorie".to_string() } else { n }
        };
        let raw_id = get_str(category, "id").trim().to_lowercase();
        let fallback = {
            let s = slugify(&name);
            if s.is_empty() { "categorie".to_string() } else { s }
        };
        let base_clean: String = (if raw_id.is_empty() { fallback.clone() } else { raw_id })
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
        let base = if base_clean.is_empty() { fallback } else { base_clean };
        let mut id = if blocked.contains(&base.as_str()) { format!("cat-{}", base) } else { base };
        if used_ids.contains(&id) {
            let mut index = 2;
            loop {
                let cand = format!("{}-{}", id, index);
                if !used_ids.contains(&cand) {
                    id = cand;
                    break;
                }
                index += 1;
            }
        }
        used_ids.push(id.clone());

        let original_id = get_str(category, "id");
        let previous = existing_by_id
            .get(&original_id)
            .or_else(|| existing_by_id.get(&id))
            .and_then(|v| v.as_object())
            .cloned()
            .unwrap_or_default();
        let created = {
            let c = get_str(category, "createdAt");
            if !c.is_empty() { c } else {
                let p = get_str(&Value::Object(previous.clone()), "createdAt");
                if !p.is_empty() { p } else { now.clone() }
            }
        };
        let color = normalize_hex_js(
            get(category, "color").filter(|v| truthy(v)).or_else(|| previous.get("color")),
            "#8a2be2",
        );
        let mut obj = previous;
        if let Some(m) = category.as_object() {
            for (k, v) in m {
                obj.insert(k.clone(), v.clone());
            }
        }
        obj.insert("id".into(), json!(id));
        obj.insert("name".into(), json!(name));
        obj.insert("color".into(), json!(color));
        obj.insert("createdAt".into(), json!(created));
        obj.insert("updatedAt".into(), json!(now));
        out.push(Value::Object(obj));
    }
    Value::Array(out)
}

// ---------------------------------------------------------------------------
// Backup helpers (validation des chemins)
// ---------------------------------------------------------------------------

pub fn normalize_archive_separators(value: &str) -> String {
    value.replace('\\', "/").trim_start_matches('/').to_string()
}

pub fn is_allowed_backup_relative_path(relative: &str) -> bool {
    let clean = normalize_archive_separators(relative);
    if clean.is_empty() || clean.contains('\0') {
        return false;
    }
    if clean.split('/').any(|part| part == "..") {
        return false;
    }
    BACKUP_ALLOWED_ROOTS.iter().any(|root| clean == *root || clean.starts_with(&format!("{}/", root)))
}

pub fn managed_backup_relative_candidate(value: &str) -> String {
    let raw = value.trim();
    if raw.is_empty() {
        return String::new();
    }
    let decoded = if raw.to_ascii_lowercase().starts_with("file://") {
        url::Url::parse(raw).ok().and_then(|u| u.to_file_path().ok()).map(|p| p.to_string_lossy().to_string()).unwrap_or_else(|| raw.to_string())
    } else {
        raw.to_string()
    };
    let normalized = decoded.replace('\\', "/");
    let normalized = normalized.trim_end_matches('/').to_string();
    let without_leading = normalized.trim_start_matches('/');
    if is_allowed_backup_relative_path(without_leading) {
        return without_leading.to_string();
    }
    let lower = normalized.to_lowercase();
    let mut roots: Vec<&str> = BACKUP_ALLOWED_ROOTS.to_vec();
    roots.sort_by(|a, b| b.len().cmp(&a.len()));
    for root in roots {
        let marker = format!("/{}", root.to_lowercase());
        if let Some(index) = lower.rfind(&marker) {
            let candidate = normalize_archive_separators(&normalized[index + 1..]);
            if is_allowed_backup_relative_path(&candidate) {
                return candidate;
            }
        }
    }
    String::new()
}

// ---------------------------------------------------------------------------
// DataManager
// ---------------------------------------------------------------------------

pub struct DataManager {
    pub paths: StoragePaths,
}

impl DataManager {
    pub fn new(paths: StoragePaths) -> Self {
        paths.ensure_dirs();
        Self { paths }
    }

    pub fn get_paths(&self) -> Value {
        self.paths.to_ipc_json()
    }

    pub fn scraped_artwork_dir(&self) -> PathBuf {
        self.paths.scraped_artwork_dir()
    }
    pub fn prepared_artwork_dir(&self) -> PathBuf {
        self.paths.prepared_artwork_dir()
    }

    fn legacy_storage_root(&self) -> String {
        std::fs::read_to_string(self.paths.portable_root.join("migration-v1.json"))
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .and_then(|v| get(&v, "source").and_then(|s| s.as_str()).map(|s| s.to_string()))
            .unwrap_or_default()
    }

    pub fn rebase_moved_portable_path(&self, value: &str) -> String {
        let val = value.trim();
        if val.is_empty() {
            return String::new();
        }
        if Path::new(val).exists() {
            return val.to_string();
        }
        let legacy = self.legacy_storage_root();
        if !legacy.is_empty() {
            if let Ok(rel) = Path::new(val).strip_prefix(&legacy) {
                let moved = self.paths.portable_root.join(rel);
                if moved.exists() {
                    return moved.to_string_lossy().to_string();
                }
            }
        }
        if is_absolute_path_like(val) {
            let abs = lexical_normalize(Path::new(val));
            if self.paths.is_inside_root(&abs) {
                return val.to_string();
            }
        }
        let normalized = val.replace('\\', "/");
        let segments: Vec<&str> = normalized.split('/').filter(|s| !s.is_empty()).collect();
        let managed = ["artworks", "cache", "data", "backups", "logs"];
        if let Some(idx) = segments.iter().position(|s| managed.contains(&s.to_lowercase().as_str())) {
            let mut candidate = self.paths.portable_root.clone();
            for seg in &segments[idx..] {
                candidate.push(seg);
            }
            if candidate.exists() {
                return lexical_normalize(&candidate).to_string_lossy().to_string();
            }
        }
        val.to_string()
    }

    pub fn resolve_portable_path(&self, file_path: &str) -> String {
        let value = file_path.trim();
        if value.is_empty() || is_special_launch_target(value) || is_windows_store_target(value, "") {
            return value.to_string();
        }
        if value.to_ascii_lowercase().starts_with("file://") {
            if let Ok(url) = url::Url::parse(value) {
                if let Ok(path) = url.to_file_path() {
                    return self.rebase_moved_portable_path(&path.to_string_lossy());
                }
            }
            return value.to_string();
        }
        if is_absolute_path_like(value) {
            return lexical_normalize(Path::new(&self.rebase_moved_portable_path(value))).to_string_lossy().to_string();
        }
        let joined = self.paths.portable_root.join(value);
        if !joined.exists() {
            let legacy = self.legacy_storage_root();
            if !legacy.is_empty() {
                let previous = Path::new(&legacy).join(value);
                if previous.exists() {
                    return previous.to_string_lossy().to_string();
                }
            }
        }
        lexical_normalize(&joined).to_string_lossy().to_string()
    }

    pub fn to_portable_stored_path(&self, file_path: &str) -> String {
        let value = file_path.trim();
        if value.is_empty() || is_special_launch_target(value) || is_windows_store_target(value, "") {
            return value.to_string();
        }
        let resolved = self.resolve_portable_path(value);
        if resolved.is_empty() || is_special_launch_target(&resolved) {
            return resolved;
        }
        let resolved_path = PathBuf::from(&resolved);
        if self.paths.is_inside_root(&resolved_path) {
            if let Ok(rel) = resolved_path.strip_prefix(&self.paths.portable_root) {
                return to_forward_slashes(&rel.to_string_lossy());
            }
        }
        resolved
    }

    fn hydrate_game_paths(&self, game: &Value) -> Value {
        let mut obj = game.as_object().cloned().unwrap_or_default();
        let launch = obj.get("launch").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let mut l = launch;
        for key in ["target", "cwd", "shortcutPath", "pickedPath", "iconSourcePath"] {
            let val = l.get(key).map(js_string_or_empty).unwrap_or_default();
            l.insert(key.into(), json!(self.resolve_portable_path(&val)));
        }
        obj.insert("launch".into(), Value::Object(l));

        let arts = obj.get("artworks").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let cover_raw = arts.get("cover").map(js_string_or_empty).unwrap_or_default();
        let animated = normalize_animated_cover_record(arts.get("animatedCover"), &cover_raw);
        let mut a = arts.clone();
        for kind in ARTWORK_KINDS {
            let val = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
            a.insert(kind.into(), json!(self.resolve_portable_path(&val)));
        }
        if animated.as_object().map(|m| !m.is_empty()).unwrap_or(false) {
            let mut anim = animated.as_object().cloned().unwrap_or_default();
            for key in ["sourcePath", "posterPath", "animationPath"] {
                let val = anim.get(key).map(js_string_or_empty).unwrap_or_default();
                anim.insert(key.into(), json!(self.resolve_portable_path(&val)));
            }
            a.insert("animatedCover".into(), Value::Object(anim));
        } else {
            a.insert("animatedCover".into(), json!({}));
        }
        obj.insert("artworks".into(), Value::Object(a));

        if let Some(source) = obj.get("source").filter(|v| v.is_object()).cloned() {
            let mut s = source.as_object().cloned().unwrap_or_default();
            for key in ["installPath", "launchTarget"] {
                let val = s.get(key).map(js_string_or_empty).unwrap_or_default();
                s.insert(key.into(), json!(self.resolve_portable_path(&val)));
            }
            obj.insert("source".into(), Value::Object(s));
        }
        Value::Object(obj)
    }

    fn serialize_game_paths(&self, game: &Value) -> Value {
        let mut obj = game.as_object().cloned().unwrap_or_default();
        let launch = obj.get("launch").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let mut l = launch;
        for key in ["target", "cwd", "shortcutPath", "pickedPath", "iconSourcePath"] {
            let val = l.get(key).map(js_string_or_empty).unwrap_or_default();
            l.insert(key.into(), json!(self.to_portable_stored_path(&val)));
        }
        obj.insert("launch".into(), Value::Object(l));

        let arts = obj.get("artworks").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let cover_raw = arts.get("cover").map(js_string_or_empty).unwrap_or_default();
        let animated = normalize_animated_cover_record(arts.get("animatedCover"), &cover_raw);
        let mut a = arts.clone();
        for kind in ARTWORK_KINDS {
            let val = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
            a.insert(kind.into(), json!(self.to_portable_stored_path(&val)));
        }
        if animated.as_object().map(|m| !m.is_empty()).unwrap_or(false) {
            let mut anim = animated.as_object().cloned().unwrap_or_default();
            for key in ["sourcePath", "posterPath", "animationPath"] {
                let val = anim.get(key).map(js_string_or_empty).unwrap_or_default();
                anim.insert(key.into(), json!(self.to_portable_stored_path(&val)));
            }
            a.insert("animatedCover".into(), Value::Object(anim));
        } else {
            a.insert("animatedCover".into(), json!({}));
        }
        obj.insert("artworks".into(), Value::Object(a));

        if let Some(source) = obj.get("source").filter(|v| v.is_object()).cloned() {
            let mut s = source.as_object().cloned().unwrap_or_default();
            for key in ["installPath", "launchTarget"] {
                let val = s.get(key).map(js_string_or_empty).unwrap_or_default();
                s.insert(key.into(), json!(self.to_portable_stored_path(&val)));
            }
            obj.insert("source".into(), Value::Object(s));
        }
        Value::Object(obj)
    }

    pub fn hydrate_data_paths(&self, data: &Value) -> Value {
        let mut out = data.as_object().cloned().unwrap_or_default();
        let games = data.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let hydrated: Vec<Value> = games.iter().map(|g| self.hydrate_game_paths(g)).collect();
        out.insert("games".into(), Value::Array(hydrated));
        if let Some(backup) = data.get("settings").and_then(|s| s.get("backup")).filter(|b| b.is_object()).cloned() {
            let mut b = backup.as_object().cloned().unwrap_or_default();
            let val = b.get("lastExportPath").map(js_string_or_empty).unwrap_or_default();
            b.insert("lastExportPath".into(), json!(self.resolve_portable_path(&val)));
            if let Some(settings) = out.get_mut("settings").and_then(|s| s.as_object_mut()) {
                settings.insert("backup".into(), Value::Object(b));
            }
        }
        Value::Object(out)
    }

    pub fn serialize_data_paths(&self, data: &Value) -> Value {
        let mut out = data.as_object().cloned().unwrap_or_default();
        let games = data.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let serialized: Vec<Value> = games.iter().map(|g| self.serialize_game_paths(g)).collect();
        out.insert("games".into(), Value::Array(serialized));
        if let Some(backup) = data.get("settings").and_then(|s| s.get("backup")).filter(|b| b.is_object()).cloned() {
            let mut b = backup.as_object().cloned().unwrap_or_default();
            let val = b.get("lastExportPath").map(js_string_or_empty).unwrap_or_default();
            b.insert("lastExportPath".into(), json!(self.to_portable_stored_path(&val)));
            if let Some(settings) = out.get_mut("settings").and_then(|s| s.as_object_mut()) {
                settings.insert("backup".into(), Value::Object(b));
            }
        }
        Value::Object(out)
    }

    pub fn recover_managed_media_path(&self, file_path: &str) -> String {
        let value = file_path.trim();
        if value.is_empty() {
            return String::new();
        }
        let resolved = self.resolve_portable_path(value);
        if !resolved.is_empty() && Path::new(&resolved).exists() {
            return lexical_normalize(Path::new(&resolved)).to_string_lossy().to_string();
        }
        let relative = managed_backup_relative_candidate(value);
        if relative.is_empty() {
            return resolved;
        }
        let candidate = self.paths.portable_root.join(relative);
        if candidate.exists() {
            return lexical_normalize(&candidate).to_string_lossy().to_string();
        }
        resolved
    }

    pub fn repair_hydrated_artwork_references(&self, data: &Value, detect_untracked_animated: bool, reset_animated_failures: bool) -> Value {
        let mut out = data.as_object().cloned().unwrap_or_default();
        let games = data.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let mut repaired = Vec::new();
        for game in games {
            let mut g = game.as_object().cloned().unwrap_or_default();
            let arts_in = g.get("artworks").and_then(|v| v.as_object()).cloned().unwrap_or_default();
            let mut arts = arts_in.clone();
            for kind in ARTWORK_KINDS {
                let raw = arts_in.get(kind).map(js_string_or_empty).unwrap_or_default();
                arts.insert(kind.into(), json!(self.recover_managed_media_path(&raw)));
            }
            let cover_path = arts.get("cover").map(js_string_or_empty).unwrap_or_default();
            let cover_exists = !cover_path.is_empty() && Path::new(&cover_path).exists();
            let mut animated = normalize_animated_cover_record(arts.get("animatedCover"), &cover_path);
            let has_record = animated.as_object().map(|m| !m.is_empty()).unwrap_or(false);
            let should_inspect = cover_exists && (detect_untracked_animated || has_record);
            let source_is_animated = if should_inspect {
                crate::animated_covers::is_animated_cover_path(&cover_path)
            } else {
                has_record
            };

            if cover_exists && !source_is_animated {
                animated = json!({});
            } else if source_is_animated {
                let poster_path = self.recover_managed_media_path(&get_str(&animated, "posterPath"));
                let anim_path = self.recover_managed_media_path(&get_str(&animated, "animationPath"));
                let poster_ready = !poster_path.is_empty() && Path::new(&poster_path).exists();
                let anim_ready = !anim_path.is_empty() && Path::new(&anim_path).exists();
                let status = get_str(&animated, "status");
                let preserved_failure = status == "error" && !reset_animated_failures;
                let mut a = animated.as_object().cloned().unwrap_or_default();
                a.insert("engineVersion".into(), json!(3));
                a.insert("sourcePath".into(), json!(cover_path));
                a.insert("posterPath".into(), json!(if poster_ready { poster_path } else { String::new() }));
                a.insert("animationPath".into(), json!(if anim_ready { anim_path } else { String::new() }));
                a.insert("status".into(), json!(if preserved_failure { "error" } else if poster_ready && anim_ready && status == "ready" { "ready" } else { "pending" }));
                a.insert(
                    "preparedAt".into(),
                    json!(if poster_ready && anim_ready && status == "ready" { get_str(&animated, "preparedAt") } else { String::new() }),
                );
                a.insert("errorCode".into(), json!(if preserved_failure { get_str(&animated, "errorCode") } else { String::new() }));
                a.insert("error".into(), json!(if preserved_failure { get_str(&animated, "error") } else { String::new() }));
                animated = Value::Object(a);
            } else if has_record {
                let mut a = animated.as_object().cloned().unwrap_or_default();
                let src = {
                    let s = get_str(&animated, "sourcePath");
                    if s.is_empty() { cover_path.clone() } else { s }
                };
                a.insert("sourcePath".into(), json!(self.recover_managed_media_path(&src)));
                a.insert("posterPath".into(), json!(self.recover_managed_media_path(&get_str(&animated, "posterPath"))));
                a.insert("animationPath".into(), json!(self.recover_managed_media_path(&get_str(&animated, "animationPath"))));
                animated = Value::Object(a);
            }
            arts.insert("animatedCover".into(), animated);
            g.insert("artworks".into(), Value::Object(arts));
            repaired.push(Value::Object(g));
        }
        out.insert("games".into(), Value::Array(repaired));
        if let Some(recent) = data.get("recentLaunches").and_then(|v| v.as_array()).cloned() {
            let repaired_recent: Vec<Value> = recent
                .iter()
                .map(|entry| {
                    let mut e = entry.as_object().cloned().unwrap_or_default();
                    let raw = e.get("artworkPath").map(js_string_or_empty).unwrap_or_default();
                    e.insert("artworkPath".into(), json!(self.recover_managed_media_path(&raw)));
                    Value::Object(e)
                })
                .collect();
            out.insert("recentLaunches".into(), Value::Array(repaired_recent));
        }
        Value::Object(out)
    }

    fn create_pre_migration_backup(&self, raw_text: &str, from_version: i64, to_version: i64, applied: &[Value]) -> Option<PathBuf> {
        if raw_text.is_empty() || from_version == to_version {
            return None;
        }
        let backup_dir = self.paths.portable_root.join("backups").join("migrations");
        let _ = std::fs::create_dir_all(&backup_dir);
        let token = format!("{:06x}", rand::random::<u32>() & 0xffffff);
        let stamp = now_iso().replace([':', '.'], "-");
        let file_name = format!("launcher_data.schema-v{}-before-v{}-{}-{}.json", from_version, to_version, stamp, token);
        let backup_path = backup_dir.join(&file_name);
        use sha2::{Digest, Sha256};
        let sha = hex::encode(Sha256::digest(raw_text.as_bytes()));
        let _ = std::fs::write(&backup_path, raw_text);
        let _ = std::fs::write(backup_path.with_extension("json.sha256"), format!("{}  {}\n", sha, file_name));
        let meta = json!({
            "kind": "weegus-data-migration-backup",
            "formatVersion": 1,
            "appVersion": crate::paths::app_version(),
            "createdAt": now_iso(),
            "sourceFile": "launcher_data.json",
            "backupFile": file_name,
            "sourceSha256": sha,
            "fromSchemaVersion": from_version,
            "toSchemaVersion": to_version,
            "appliedMigrations": applied
        });
        let _ = atomic::write_json_atomic(&backup_path.with_file_name(format!("{}.migration.json", file_name)), &meta);
        Some(backup_path)
    }

    fn read_stored_for_load(&self) -> Result<(bool, String, Value), String> {
        if !self.paths.data_file.exists() {
            return Ok((false, String::new(), create_default_data()));
        }
        let raw = match std::fs::read_to_string(&self.paths.data_file) {
            Ok(r) => r,
            Err(e) => {
                // tenter la récupération via la copie précédente
                match atomic::recover_json_file(&self.paths.data_file) {
                    Some(r) => r,
                    None => return Err(format!("Le fichier de données Weeegus est illisible et a été conservé sans être écrasé : {} ({})", self.paths.data_file.display(), e)),
                }
            }
        };
        match serde_json::from_str::<Value>(&raw) {
            Ok(data) => Ok((true, raw, data)),
            Err(_) => {
                if let Some(recovered) = atomic::recover_json_file(&self.paths.data_file) {
                    if let Ok(data) = serde_json::from_str::<Value>(&recovered) {
                        return Ok((true, recovered, data));
                    }
                }
                Err(format!("Le fichier de données Weeegus est illisible et a été conservé sans être écrasé : {}", self.paths.data_file.display()))
            }
        }
    }

    pub fn commit_stored_data(&self, stored: &Value) -> Result<(), String> {
        atomic::write_json_atomic(&self.paths.data_file, stored).map_err(|e| format!("Écriture des données impossible : {}", e))
    }

    pub fn load(&self) -> Result<Value, String> {
        let (exists, raw_text, parsed) = self.read_stored_for_load()?;
        let (migrated_data, from_version, migrated, applied) = migrate_data(&parsed)?;
        if exists && migrated {
            let _ = self.create_pre_migration_backup(&raw_text, from_version, CURRENT_SCHEMA_VERSION, &applied);
        }
        let normalized = normalize_data(&migrated_data)?;
        let hydrated = self.hydrate_data_paths(&normalized);
        let repaired = self.repair_hydrated_artwork_references(&hydrated, true, false);
        let stored = self.serialize_data_paths(&repaired);
        let canonical_text = atomic::json_text(&stored);
        if !exists || raw_text != canonical_text {
            self.commit_stored_data(&stored)?;
        }
        Ok(self.hydrate_data_paths(&stored))
    }

    pub fn save(&self, data: &Value) -> Result<Value, String> {
        let normalized = normalize_data(data)?;
        let repaired = self.repair_hydrated_artwork_references(&normalized, false, false);
        let mut stored = self.serialize_data_paths(&repaired);

        // Comparaison au contenu déjà présent (hors updatedAt)
        if let Ok((true, _, current_parsed)) = self.read_stored_for_load() {
            if let Ok(current_norm) = normalize_data(&current_parsed) {
                let current_repaired = self.repair_hydrated_artwork_references(&current_norm, false, false);
                let current_stored = self.serialize_data_paths(&current_repaired);
                let mut a = current_stored.clone();
                let mut b = stored.clone();
                if let Some(m) = a.as_object_mut() {
                    m.remove("updatedAt");
                }
                if let Some(m) = b.as_object_mut() {
                    m.remove("updatedAt");
                }
                if a == b {
                    return Ok(self.hydrate_data_paths(&current_stored));
                }
            }
        }
        if let Some(m) = stored.as_object_mut() {
            m.insert("updatedAt".into(), json!(now_iso()));
        }
        self.commit_stored_data(&stored)?;
        Ok(self.hydrate_data_paths(&stored))
    }

    pub fn reset(&self) -> Result<Value, String> {
        let safe_clear = |dir: &Path| {
            if dir.exists() {
                if let Ok(entries) = std::fs::read_dir(dir) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        if p.is_dir() {
                            let _ = std::fs::remove_dir_all(&p);
                        } else {
                            let _ = std::fs::remove_file(&p);
                        }
                    }
                }
            }
            let _ = std::fs::create_dir_all(dir);
        };
        safe_clear(&self.paths.data_dir);
        safe_clear(&self.paths.artwork_dir);
        safe_clear(&self.scraped_artwork_dir());
        safe_clear(&self.prepared_artwork_dir());
        let data = create_default_data();
        self.commit_stored_data(&data)?;
        Ok(self.hydrate_data_paths(&data))
    }

    // ---------- Artworks cleanup ----------

    pub fn artwork_paths_from_game(&self, game: &Value) -> Vec<String> {
        let arts = get(game, "artworks").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
        ARTWORK_KINDS.iter().map(|k| get_str(&arts, k).trim().to_string()).filter(|s| !s.is_empty()).collect()
    }

    pub fn referenced_artwork_path_set(&self, data: &Value) -> HashSet<String> {
        let mut refs = HashSet::new();
        if let Some(games) = data.get("games").and_then(|v| v.as_array()) {
            for game in games {
                for p in self.artwork_paths_from_game(game) {
                    let n = self.resolve_portable_path(&p);
                    if !n.is_empty() {
                        refs.insert(if cfg!(windows) { n.to_lowercase() } else { n });
                    }
                }
            }
        }
        refs
    }

    pub fn is_managed_artwork_path(&self, file_path: &str) -> bool {
        if file_path.is_empty() || !is_managed_artwork_extension(file_path) {
            return false;
        }
        let resolved = self.resolve_portable_path(file_path);
        let p = Path::new(&resolved);
        path_is_inside(p, &self.paths.artwork_dir)
            || path_is_inside(p, &self.scraped_artwork_dir())
            || path_is_inside(p, &self.prepared_artwork_dir())
    }

    fn remove_empty_dirs_up_to(&self, start_dir: &Path, stop_dir: &Path) {
        let mut current = lexical_normalize(start_dir);
        let stop = lexical_normalize(stop_dir);
        while current != stop && current.starts_with(&stop) {
            match std::fs::read_dir(&current) {
                Ok(mut entries) => {
                    if entries.next().is_some() {
                        break;
                    }
                    if std::fs::remove_dir(&current).is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
            if !current.pop() {
                break;
            }
        }
    }

    pub fn delete_managed_artwork_if_unreferenced(&self, file_path: &str, data: &Value, extra_keep: &[String], refs: &HashSet<String>) -> bool {
        if file_path.is_empty() || !self.is_managed_artwork_path(file_path) || !Path::new(file_path).exists() {
            return false;
        }
        let normalized = self.resolve_portable_path(file_path);
        let key = if cfg!(windows) { normalized.to_lowercase() } else { normalized.clone() };
        if refs.contains(&key) {
            return false;
        }
        for keep in extra_keep {
            if self.resolve_portable_path(keep) == normalized {
                return false;
            }
        }
        if std::fs::remove_file(file_path).is_err() {
            return false;
        }
        let parent = Path::new(file_path).parent().unwrap_or(Path::new(""));
        if path_is_inside(Path::new(file_path), &self.paths.artwork_dir) {
            self.remove_empty_dirs_up_to(parent, &self.paths.artwork_dir);
        }
        if path_is_inside(Path::new(file_path), &self.scraped_artwork_dir()) {
            self.remove_empty_dirs_up_to(parent, &self.scraped_artwork_dir());
        }
        if path_is_inside(Path::new(file_path), &self.prepared_artwork_dir()) {
            self.remove_empty_dirs_up_to(parent, &self.prepared_artwork_dir());
        }
        true
    }

    fn list_managed_artwork_files(&self, root: &Path) -> Vec<PathBuf> {
        let mut files = Vec::new();
        if !root.exists() {
            return files;
        }
        for entry in walkdir::WalkDir::new(root).follow_links(false).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_file() {
                let p = entry.path().to_string_lossy().to_string();
                if is_managed_artwork_extension(&p) {
                    files.push(entry.path().to_path_buf());
                }
            }
        }
        files
    }

    pub fn cleanup_unused_artwork_media(&self, data: &Value, extra_keep: &[String]) -> usize {
        let refs = self.referenced_artwork_path_set(data);
        let mut removed = 0;
        for root in [self.paths.artwork_dir.clone(), self.scraped_artwork_dir(), self.prepared_artwork_dir()] {
            for file in self.list_managed_artwork_files(&root) {
                let file_str = file.to_string_lossy().to_string();
                if self.delete_managed_artwork_if_unreferenced(&file_str, data, extra_keep, &refs) {
                    removed += 1;
                }
            }
        }
        removed
    }

    pub fn cleanup_temporary_artwork_paths(&self, paths: &[String], keep: &[String]) -> Value {
        let data = self.load().unwrap_or_else(|_| create_default_data());
        let refs = self.referenced_artwork_path_set(&data);
        let mut removed = 0;
        for file_path in paths {
            let p = Path::new(file_path);
            if !path_is_inside(p, &self.scraped_artwork_dir()) && !path_is_inside(p, &self.prepared_artwork_dir()) {
                continue;
            }
            if self.delete_managed_artwork_if_unreferenced(file_path, &data, keep, &refs) {
                removed += 1;
            }
        }
        json!({ "removed": removed })
    }

    // ---------- CRUD ----------

    pub fn add_game(&self, payload: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let title_raw = get_str(payload, "title");
        let title = if title_raw.trim().is_empty() { "Jeu sans nom".to_string() } else { title_raw.trim().to_string() };
        let target = get_str(payload, "target").trim().to_string();
        let now = now_iso();
        let existing_ids: Vec<String> = data["games"].as_array().map(|a| a.iter().map(|g| get_str(g, "id")).collect()).unwrap_or_default();
        let id = unique_id_from_title(&title, &existing_ids);
        let artwork_paths = get(payload, "artworkPaths").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
        let cover_source = {
            let a = get_str(&artwork_paths, "cover");
            if a.is_empty() { get_str(payload, "coverPath") } else { a }
        };
        let cover_source = self.resolve_portable_path(&cover_source);

        let copy_kind = |kind: &str, src: &str| -> String {
            crate::media::copy_artwork_to_library(src, &self.paths.artwork_dir, &id, kind).unwrap_or_default()
        };
        let mut artworks = Map::new();
        artworks.insert("cover".into(), json!(copy_kind("cover", &cover_source)));
        for kind in ["hero", "header", "logo", "icon"] {
            let src = self.resolve_portable_path(&get_str(&artwork_paths, kind));
            artworks.insert(kind.into(), json!(copy_kind(kind, &src)));
        }

        let launch_type = {
            let t = get_str(payload, "type");
            if t.is_empty() { infer_launch_type(&target) } else { t }
        };
        let launch_cwd = {
            let c = get_str(payload, "cwd");
            if c.is_empty() { dirname_or_empty(&target) } else { c }
        };
        let search_name = {
            let s = get_str(payload, "artworkSearchName").trim().to_string();
            if s.is_empty() { title.clone() } else { s }
        };
        let launch = json!({
            "type": launch_type,
            "target": target,
            "args": get_str(payload, "args"),
            "cwd": launch_cwd,
            "shortcutPath": get_str(payload, "shortcutPath"),
            "pickedPath": get_str(payload, "pickedPath"),
            "iconSourcePath": get_str(payload, "iconSourcePath")
        });

        let mut game = json!({
            "id": id,
            "title": title,
            "artworkSearchName": search_name,
            "favorite": get_bool(payload, "favorite"),
            "categoryId": get_str(payload, "categoryId"),
            "launch": launch,
            "source": normalize_source_link(get(payload, "source").unwrap_or(&json!({}))),
            "artworks": Value::Object(artworks),
            "createdAt": now,
            "updatedAt": now
        });
        // Profil de lancement Linux/Proton fourni par l'éditeur
        if let Some(linux) = payload.get("linux").filter(|v| v.is_object()) {
            if let Some(obj) = game.as_object_mut() {
                obj.insert("linux".into(), crate::launch::normalize_profile(Some(linux)));
            }
        }
        // Options de lancement étendues (Linux/Proton) fournies par l'éditeur
        if let Some(extra) = get(payload, "launchExtras") {
            if let Some(launch) = game.get_mut("launch").and_then(|l| l.as_object_mut()) {
                if let Some(extras) = extra.as_object() {
                    for (k, v) in extras {
                        launch.insert(k.clone(), v.clone());
                    }
                }
            }
        }
        self.ensure_executable_icon_fallback(&mut game);

        let mut data_mut = data.clone();
        if let Some(games) = data_mut.get_mut("games").and_then(|v| v.as_array_mut()) {
            games.push(game);
        }
        let saved = self.save(&data_mut)?;
        let _ = self.cleanup_unused_artwork_media(&saved, &[]);
        Ok(saved)
    }

    pub fn ensure_executable_icon_fallback(&self, game: &mut Value) {
        let cover = get(game, "artworks").map(|a| get_str(a, "cover")).unwrap_or_default();
        if !cover.is_empty() {
            return;
        }
        let launch = get(game, "launch").cloned().unwrap_or_else(|| json!({}));
        let parts: Vec<String> = ["iconSourcePath", "shortcutPath", "pickedPath", "target"]
            .iter()
            .map(|k| get_str(&launch, k).trim().to_lowercase())
            .filter(|s| !s.is_empty())
            .collect();
        let source_key = parts.join("|");
        if source_key.is_empty() {
            return;
        }
        let attempted = get_bool(game, "executableIconFallbackAttempted");
        let prev_key = get_str(game, "executableIconFallbackSourceKey");
        if attempted && prev_key == source_key {
            return;
        }
        let id = get_str(game, "id");
        let fallback = crate::media::extract_executable_icon_to_library(
            &get_str(&launch, "target"),
            &get_str(&launch, "shortcutPath"),
            &get_str(&launch, "pickedPath"),
            &get_str(&launch, "iconSourcePath"),
            &self.paths.artwork_dir,
            &id,
            "executable-icon-cover.png",
        );
        if let Some(obj) = game.as_object_mut() {
            obj.insert("executableIconFallbackAttempted".into(), json!(true));
            obj.insert("executableIconFallbackSourceKey".into(), json!(source_key));
        }
        if let Some(path) = fallback {
            if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                arts.insert("cover".into(), json!(path));
            }
        }
    }

    pub fn update_game(&self, game_id: &str, patch: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let games = data["games"].as_array().cloned().unwrap_or_default();
        let index = games.iter().position(|g| get_str(g, "id") == game_id).ok_or_else(|| "Jeu introuvable.".to_string())?;
        let current = &games[index];
        let keep_artworks: Vec<String> = get(patch, "__keepArtworkPaths")
            .and_then(|v| v.as_array())
            .map(|a| a.iter().map(|x| js_string_or_empty(x).trim().to_string()).filter(|s| !s.is_empty()).collect())
            .unwrap_or_default();
        let mut clean_patch = patch.as_object().cloned().unwrap_or_default();
        clean_patch.remove("__keepArtworkPaths");
        let clean_patch_val = Value::Object(clean_patch.clone());

        let current_launch = current.get("launch").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let launch_patch = clean_patch.get("launch").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let has_target_patch = launch_patch.contains_key("target");
        let next_target = if has_target_patch {
            launch_patch.get("target").map(js_string_or_empty).unwrap_or_default().trim().to_string()
        } else {
            current_launch.get("target").map(js_string_or_empty).unwrap_or_default()
        };
        let mut next_launch = current_launch.clone();
        for (k, v) in &launch_patch {
            next_launch.insert(k.clone(), v.clone());
        }
        next_launch.insert("target".into(), json!(next_target));
        let str_patch_or_current = |key: &str, current_val: String| -> String {
            if launch_patch.contains_key(key) {
                launch_patch.get(key).map(js_string_or_empty).unwrap_or_default()
            } else {
                current_val
            }
        };
        next_launch.insert("args".into(), json!(str_patch_or_current("args", current_launch.get("args").map(js_string_or_empty).unwrap_or_default())));
        for key in ["shortcutPath", "pickedPath", "iconSourcePath"] {
            next_launch.insert(key.into(), json!(str_patch_or_current(key, current_launch.get(key).map(js_string_or_empty).unwrap_or_default())));
        }
        if has_target_patch {
            let lt = launch_patch.get("type").map(js_string_or_empty).unwrap_or_default();
            next_launch.insert("type".into(), json!(if lt.is_empty() { infer_launch_type(&next_target) } else { lt }));
            let cwd = if launch_patch.contains_key("cwd") {
                launch_patch.get("cwd").map(js_string_or_empty).unwrap_or_default()
            } else {
                dirname_or_empty(&next_target)
            };
            next_launch.insert("cwd".into(), json!(cwd));
        }

        let mut next = current.as_object().cloned().unwrap_or_default();
        for (k, v) in &clean_patch {
            next.insert(k.clone(), v.clone());
        }
        if clean_patch.contains_key("title") {
            let t = get_str(&clean_patch_val, "title").trim().to_string();
            let fallback = get_str(current, "title");
            next.insert("title".into(), json!(if t.is_empty() { fallback } else { t }));
        }
        if clean_patch.contains_key("artworkSearchName") {
            let a = get_str(&clean_patch_val, "artworkSearchName").trim().to_string();
            let t = if clean_patch.contains_key("title") { get_str(&clean_patch_val, "title").trim().to_string() } else { String::new() };
            let fallback = {
                let cur = get_str(current, "artworkSearchName");
                if cur.is_empty() { get_str(current, "title") } else { cur }
            };
            let chosen = if !a.is_empty() { a } else if !t.is_empty() { t } else { fallback };
            next.insert("artworkSearchName".into(), json!(chosen));
        } else if !next.contains_key("artworkSearchName") || next.get("artworkSearchName").map(js_string_or_empty).unwrap_or_default().is_empty() {
            let cur = get_str(current, "artworkSearchName");
            let chosen = if cur.is_empty() { get_str(current, "title") } else { cur };
            next.insert("artworkSearchName".into(), json!(chosen));
        }
        if clean_patch.contains_key("categoryId") {
            next.insert("categoryId".into(), json!(get_str(&clean_patch_val, "categoryId")));
        }
        if clean_patch.contains_key("favorite") {
            next.insert("favorite".into(), json!(truthy(get(&clean_patch_val, "favorite").unwrap_or(&Value::Null))));
        }
        next.insert("launch".into(), Value::Object(next_launch));
        if clean_patch.contains_key("linux") {
            let current_linux = current.get("linux").cloned().unwrap_or_else(|| json!({}));
            let merged_linux = deep_merge(&current_linux, get(&clean_patch_val, "linux").unwrap_or(&json!({})));
            next.insert("linux".into(), crate::launch::normalize_profile(Some(&merged_linux)));
        }
        if clean_patch.contains_key("source") {
            next.insert("source".into(), normalize_source_link(get(&clean_patch_val, "source").unwrap_or(&json!({}))));
        } else {
            next.insert("source".into(), normalize_source_link(current.get("source").unwrap_or(&json!({}))));
        }

        let current_arts = current.get("artworks").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        let patch_arts = clean_patch.get("artworks").and_then(|v| v.as_object()).cloned();
        let mut next_arts = current_arts.clone();
        if let Some(pa) = &patch_arts {
            for (k, v) in pa {
                next_arts.insert(k.clone(), v.clone());
            }
        }
        let cover_patched = patch_arts.as_ref().map(|m| m.contains_key("cover")).unwrap_or(false);
        if cover_patched {
            let prev_cover = current_arts.get("cover").map(js_string_or_empty).unwrap_or_default();
            let next_cover = next_arts.get("cover").map(js_string_or_empty).unwrap_or_default();
            if prev_cover != next_cover {
                next_arts.insert("animatedCover".into(), json!({}));
            }
        }
        let next_cover = next_arts.get("cover").map(js_string_or_empty).unwrap_or_default();
        next_arts.insert("animatedCover".into(), normalize_animated_cover_record(next_arts.get("animatedCover"), &next_cover));
        next.insert("artworks".into(), Value::Object(next_arts));
        next.insert("updatedAt".into(), json!(now_iso()));

        let mut next_val = Value::Object(next);
        self.ensure_executable_icon_fallback(&mut next_val);

        let mut data_mut = data.clone();
        if let Some(arr) = data_mut.get_mut("games").and_then(|v| v.as_array_mut()) {
            arr[index] = next_val;
        }
        let saved = self.save(&data_mut)?;
        let artwork_refs_changed = patch_arts.is_some() || !keep_artworks.is_empty();
        if artwork_refs_changed {
            let _ = self.cleanup_unused_artwork_media(&saved, &keep_artworks);
        }
        Ok(saved)
    }

    pub fn record_recent_launch(&self, entry: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let games = data["games"].as_array().cloned().unwrap_or_default();
        let game_id = get_str(entry, "gameId").trim().to_string();
        let game = games.iter().find(|g| !game_id.is_empty() && get_str(g, "id") == game_id);
        let empty_source = json!({});
        let source = normalize_source_link(if let Some(s) = entry.get("source").filter(|v| v.is_object() && !v.as_object().unwrap().is_empty()) {
            s
        } else {
            game.and_then(|g| g.get("source")).unwrap_or(&empty_source)
        });
        let source_provider = get_str(&source, "providerId");
        let source_store = get_str(&source, "storeId");
        let source_external = get_str(&source, "externalId");
        let provider_id = {
            let p = get_str(entry, "providerId");
            if p.is_empty() { source_provider } else { p }
        }.trim().to_lowercase();
        let store_id = {
            let s = get_str(entry, "storeId");
            if s.is_empty() {
                if !source_store.is_empty() { source_store } else { provider_id.clone() }
            } else { s }
        }.trim().to_lowercase();
        let external_id = {
            let e = get_str(entry, "externalId");
            if e.is_empty() { source_external } else { e }
        }.trim().to_string();
        let mut key = get_str(entry, "key").trim().to_string();
        if key.is_empty() {
            if !game_id.is_empty() {
                key = format!("library:{}", game_id);
            } else if !provider_id.is_empty() && !external_id.is_empty() {
                key = format!("{}:{}", provider_id, external_id);
            }
        }
        if key.is_empty() {
            return Ok(data);
        }
        let title = {
            let t = get_str(entry, "title").trim().to_string();
            if t.is_empty() { game.map(|g| get_str(g, "title")).unwrap_or_default() } else { t }
        };
        let launch_target = {
            let t = get_str(entry, "launchTarget").trim().to_string();
            if t.is_empty() {
                game.map(|g| get_str(g, "launch").is_empty().then(String::new).unwrap_or_else(|| get(&g["launch"], "target").map(js_string_or_empty).unwrap_or_default()))
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| get_str(&source, "launchTarget"))
            } else { t }
        };
        let artwork_path = {
            let a = get_str(entry, "artworkPath").trim().to_string();
            if !a.is_empty() { a } else {
                game.map(|g| {
                    let arts = g.get("artworks").cloned().unwrap_or_else(|| json!({}));
                    let c = get_str(&arts, "cover");
                    if c.is_empty() { get_str(&arts, "icon") } else { c }
                }).unwrap_or_default()
            }
        };
        let next_entry = json!({
            "key": key,
            "gameId": game_id,
            "providerId": provider_id,
            "storeId": store_id,
            "externalId": external_id,
            "title": title,
            "launchTarget": launch_target,
            "artworkPath": artwork_path,
            "launchedAt": now_iso()
        });
        let mut recent: Vec<Value> = vec![next_entry.clone()];
        for item in data["recentLaunches"].as_array().cloned().unwrap_or_default() {
            if !same_recent_identity(&item, &next_entry) {
                recent.push(item);
            }
        }
        recent.truncate(10);
        let mut data_mut = data.clone();
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("recentLaunches".into(), Value::Array(recent));
        }
        self.save(&data_mut)
    }

    pub fn remove_recent_launch(&self, identity: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let (key, game_id, provider_id, external_id) = if let Some(s) = identity.as_str() {
            (s.to_string(), String::new(), String::new(), String::new())
        } else {
            let key = get_str(identity, "key").trim().to_string();
            let game_id = get_str(identity, "gameId").trim().to_string();
            let provider_id = get_str(identity, "providerId").trim().to_lowercase();
            let external_id = get_str(identity, "externalId").trim().to_string();
            if let Some(gid) = identity.get("game_id").and_then(|v| v.as_str()) {
                let _ = gid;
            }
            (key, game_id, provider_id, external_id)
        };
        if key.is_empty() && game_id.is_empty() && (provider_id.is_empty() || external_id.is_empty()) {
            return Ok(data);
        }
        let list = data["recentLaunches"].as_array().cloned().unwrap_or_default();
        let filtered: Vec<Value> = list
            .into_iter()
            .filter(|entry| {
                if !key.is_empty() && get_str(entry, "key") == key {
                    return false;
                }
                if !game_id.is_empty() && get_str(entry, "gameId") == game_id {
                    return false;
                }
                if !provider_id.is_empty() && !external_id.is_empty()
                    && get_str(entry, "providerId").to_lowercase() == provider_id
                    && get_str(entry, "externalId") == external_id
                {
                    return false;
                }
                true
            })
            .collect();
        let mut data_mut = data.clone();
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("recentLaunches".into(), Value::Array(filtered));
        }
        self.save(&data_mut)
    }

    pub fn delete_game(&self, game_id: &str) -> Result<Value, String> {
        let data = self.load()?;
        let mut data_mut = data.clone();
        let games: Vec<Value> = data["games"].as_array().cloned().unwrap_or_default().into_iter().filter(|g| get_str(g, "id") != game_id).collect();
        let recent: Vec<Value> = data["recentLaunches"].as_array().cloned().unwrap_or_default().into_iter().filter(|e| get_str(e, "gameId") != game_id).collect();
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("games".into(), Value::Array(games));
            m.insert("recentLaunches".into(), Value::Array(recent));
        }
        let saved = self.save(&data_mut)?;
        let _ = self.cleanup_unused_artwork_media(&saved, &[]);
        Ok(saved)
    }

    pub fn add_category(&self, name: &str) -> Result<Value, String> {
        let clean = name.trim().to_string();
        if clean.is_empty() {
            return Err("Nom de catégorie vide.".into());
        }
        let data = self.load()?;
        let existing: Vec<String> = data["categories"].as_array().map(|a| a.iter().map(|c| get_str(c, "id")).collect()).unwrap_or_default();
        let id = unique_id_from_title(&clean, &existing);
        let now = now_iso();
        let cat = json!({ "id": id, "name": clean, "color": "#6c63ff", "createdAt": now, "updatedAt": now });
        let mut data_mut = data;
        if let Some(cats) = data_mut.get_mut("categories").and_then(|v| v.as_array_mut()) {
            cats.push(cat);
        }
        self.save(&data_mut)
    }

    pub fn update_settings(&self, patch: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let settings = data.get("settings").cloned().unwrap_or_else(create_default_settings);
        let merged = merge_settings_patch(&settings, patch);
        let mut data_mut = data;
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("settings".into(), merged);
        }
        self.save(&data_mut)
    }

    pub fn update_radio(&self, patch: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let mut radio = data.get("radio").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        if let Some(p) = patch.as_object() {
            for (k, v) in p {
                radio.insert(k.clone(), v.clone());
            }
        }
        let normalized = normalize_radio_data(&Value::Object(radio));
        let mut data_mut = data;
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("radio".into(), normalized);
        }
        self.save(&data_mut)
    }

    pub fn update_source_ui_state(&self, patch: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let mut source_ui = data.get("sourceUi").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        if let Some(p) = patch.as_object() {
            for (k, v) in p {
                source_ui.insert(k.clone(), v.clone());
            }
        }
        source_ui.insert("version".into(), json!(1));
        let normalized = normalize_source_ui_data(&Value::Object(source_ui), true);
        let mut data_mut = data;
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("sourceUi".into(), normalized);
        }
        self.save(&data_mut)
    }

    pub fn update_settings_and_categories(&self, patch: &Value, categories: Option<&Vec<Value>>) -> Result<Value, String> {
        let data = self.load()?;
        let settings = data.get("settings").cloned().unwrap_or_else(create_default_settings);
        let mut merged = merge_settings_patch(&settings, patch);
        let mut data_mut = data;
        if let Some(cats) = categories {
            let normalized = normalize_category_list(cats, data_mut["categories"].as_array().map(|v| v.as_slice()).unwrap_or(&[]));
            let valid_ids: HashSet<String> = normalized.as_array().map(|a| a.iter().map(|c| get_str(c, "id")).collect()).unwrap_or_default();
            if let Some(games) = data_mut.get_mut("games").and_then(|v| v.as_array_mut()) {
                for game in games.iter_mut() {
                    if !valid_ids.contains(&get_str(game, "categoryId")) {
                        if let Some(m) = game.as_object_mut() {
                            m.insert("categoryId".into(), json!(""));
                            m.insert("updatedAt".into(), json!(now_iso()));
                        }
                    }
                }
            }
            let mut allowed: HashSet<String> = valid_ids.clone();
            allowed.insert("home".into());
            allowed.insert("all".into());
            allowed.insert("uncategorized".into());
            if let Some(colors) = merged.get_mut("categories").and_then(|c| c.get_mut("colors")).and_then(|v| v.as_object_mut()) {
                colors.retain(|id, _| allowed.contains(id) || id.starts_with("source:"));
            }
            if let Some(m) = data_mut.as_object_mut() {
                m.insert("categories".into(), normalized);
            }
        }
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("settings".into(), merged);
        }
        self.save(&data_mut)
    }

    // ---------- Animated covers (records) ----------

    pub fn set_prepared_animated_cover(&self, game_id: &str, record: &Value) -> Result<Value, String> {
        let data = self.load()?;
        let games = data["games"].as_array().cloned().unwrap_or_default();
        let index = games.iter().position(|g| get_str(g, "id") == game_id).ok_or_else(|| "Jeu introuvable.".to_string())?;
        let mut game = games[index].clone();
        let cover = game.get("artworks").map(|a| get_str(a, "cover")).unwrap_or_default();
        let normalized = normalize_animated_cover_record(Some(record), &cover);
        if let Some(arts) = game.get_mut("artworks").and_then(|a| a.as_object_mut()) {
            arts.insert("animatedCover".into(), normalized);
        }
        if let Some(m) = game.as_object_mut() {
            m.insert("updatedAt".into(), json!(now_iso()));
        }
        let mut data_mut = data;
        if let Some(arr) = data_mut.get_mut("games").and_then(|v| v.as_array_mut()) {
            arr[index] = game;
        }
        self.save(&data_mut)
    }

    pub fn clear_prepared_animated_cover_records(&self) -> Result<Value, String> {
        let data = self.load()?;
        let games = data["games"].as_array().cloned().unwrap_or_default();
        let mut changed = false;
        let updated: Vec<Value> = games
            .into_iter()
            .map(|mut g| {
                let len = g.get("artworks").and_then(|a| a.get("animatedCover")).and_then(|v| v.as_object()).map(|m| m.len()).unwrap_or(0);
                if len > 0 {
                    changed = true;
                    if let Some(arts) = g.get_mut("artworks").and_then(|a| a.as_object_mut()) {
                        arts.insert("animatedCover".into(), json!({}));
                    }
                }
                g
            })
            .collect();
        if !changed {
            return Ok(data);
        }
        let mut data_mut = data;
        if let Some(m) = data_mut.as_object_mut() {
            m.insert("games".into(), Value::Array(updated));
        }
        self.save(&data_mut)
    }

    pub fn set_game_artworks(&self, game_id: &str, artwork_patch: &Value) -> Result<Value, String> {
        let data = self.load()?;
        if !data["games"].as_array().map(|a| a.iter().any(|g| get_str(g, "id") == game_id)).unwrap_or(false) {
            return Err("Jeu introuvable.".into());
        }
        let requested = if artwork_patch.is_object() { artwork_patch } else { &json!({}) };
        let mut resolved_patch: Map<String, Value> = Map::new();
        let mut missing: Vec<String> = Vec::new();
        for kind in ARTWORK_KINDS {
            if let Some(v) = get(requested, kind) {
                let source_path = js_string_or_empty(v).trim().to_string();
                if source_path.is_empty() {
                    resolved_patch.insert(kind.into(), json!(""));
                    continue;
                }
                let resolved = self.resolve_portable_path(&source_path);
                let ok = std::fs::metadata(&resolved).map(|m| m.is_file() && m.len() > 0).unwrap_or(false);
                if ok {
                    resolved_patch.insert(kind.into(), json!(resolved));
                } else {
                    missing.push(kind.to_string());
                }
            }
        }
        if !missing.is_empty() {
            return Err(format!("WEEGUS_ARTWORK_BATCH_MISSING:{}", missing.join(",")));
        }
        if resolved_patch.is_empty() {
            return Ok(data);
        }
        let mut stored_patch = Map::new();
        let mut installed: Vec<String> = Vec::new();
        for (kind, source) in &resolved_patch {
            let source_path = js_string_or_empty(source);
            if source_path.is_empty() {
                stored_patch.insert(kind.clone(), json!(""));
                continue;
            }
            let dest = crate::media::copy_artwork_to_library(&source_path, &self.paths.artwork_dir, game_id, kind)
                .map_err(|e| format!("Installation artwork impossible : {}", e))?;
            if dest.is_empty() || std::fs::metadata(&dest).map(|m| m.len() == 0).unwrap_or(true) {
                // rollback des copies
                let current = self.load().unwrap_or_else(|_| create_default_data());
                let refs = self.referenced_artwork_path_set(&current);
                for p in &installed {
                    let _ = self.delete_managed_artwork_if_unreferenced(p, &current, &[], &refs);
                }
                return Err("WEEGUS_ARTWORK_BATCH_COPY_FAILED".into());
            }
            installed.push(dest.clone());
            stored_patch.insert(kind.clone(), json!(dest));
        }
        let result = self.update_game(game_id, &json!({ "artworks": Value::Object(stored_patch) }));
        if result.is_err() {
            let current = self.load().unwrap_or_else(|_| create_default_data());
            let refs = self.referenced_artwork_path_set(&current);
            for p in &installed {
                let _ = self.delete_managed_artwork_if_unreferenced(p, &current, &[], &refs);
            }
        }
        result
    }

    pub fn set_game_artwork(&self, game_id: &str, kind: &str, source_path: &str) -> Result<Value, String> {
        let k = if kind.is_empty() { "cover" } else { kind };
        if !ARTWORK_KINDS.contains(&k) {
            return Err("Type artwork invalide.".into());
        }
        self.set_game_artworks(game_id, &json!({ k: source_path }))
    }

    pub fn set_game_cover(&self, game_id: &str, source_path: &str) -> Result<Value, String> {
        self.set_game_artworks(game_id, &json!({ "cover": source_path }))
    }

    // ---------- Survival (service intégré) ----------

    fn survival_load_state(&self) -> Result<(Value, Value), String> {
        let data = self.load()?;
        let fallback = data.get("settings").and_then(|s| s.get("survival")).cloned().unwrap_or_else(|| json!({}));
        let state = survival::load_state(&self.paths.data_dir, &fallback);
        let canonical = survival::normalize_rules(Some(&state), &json!({}));
        let stored = survival::normalize_rules(Some(&fallback), &json!({}));
        let final_data = if canonical != stored {
            self.update_settings(&json!({ "survival": canonical }))?
        } else {
            data
        };
        Ok((canonical, final_data))
    }

    pub fn survival_status(&self) -> Result<Value, String> {
        let (state, data) = self.survival_load_state()?;
        Ok(json!({ "survival": state, "data": data }))
    }

    pub fn survival_reset(&self, fallback: &Value) -> Result<Value, String> {
        let state = survival::reset_state(&self.paths.data_dir, fallback);
        let normalized = survival::normalize_rules(Some(&state), &json!({}));
        let data = self.update_settings(&json!({ "survival": normalized }))?;
        Ok(json!({ "survival": normalized, "data": data }))
    }

    pub fn survival_persist(&self, next_state: &Value, patch: &Value) -> Result<Value, String> {
        let state = survival::load_state(&self.paths.data_dir, &json!({}));
        let _ = state;
        // save_state n'est pas public : on repasse par l'API reset/load ? On expose via survival.
        let saved = crate::survival::save_state_public(&self.paths.data_dir, next_state, true);
        let normalized = survival::normalize_rules(Some(&saved), &json!({}));
        let mut full_patch = patch.as_object().cloned().unwrap_or_default();
        full_patch.insert("survival".into(), normalized.clone());
        let data = self.update_settings(&Value::Object(full_patch))?;
        Ok(json!({ "survival": normalized, "data": data }))
    }

    pub fn survival_set_enabled(&self, enabled: bool) -> Result<Value, String> {
        let (current, data) = self.survival_load_state()?;
        let mut easter = data.get("settings").and_then(|s| s.get("easterEggs")).cloned().unwrap_or_else(|| json!({}));
        if enabled {
            let mut disc = easter.get("discovered").and_then(|v| v.as_object()).cloned().unwrap_or_default();
            disc.insert("survival".into(), json!(true));
            if let Some(m) = easter.as_object_mut() {
                m.insert("discovered".into(), Value::Object(disc));
            }
        }
        let mut next = current.as_object().cloned().unwrap_or_default();
        next.insert("enabled".into(), json!(enabled));
        self.survival_persist(&Value::Object(next), &json!({ "easterEggs": easter }))
    }

    pub fn survival_report_event(&self, event_id: &str) -> Result<Value, String> {
        let (state, _data) = self.survival_load_state()?;
        let (next, delta, old_hp, ignored) = survival::apply_event(&state, event_id)?;
        let persisted = if ignored {
            self.survival_status()?
        } else {
            self.survival_persist(&next, &json!({}))?
        };
        let mut out = persisted.as_object().cloned().unwrap_or_default();
        out.insert("eventId".into(), json!(event_id));
        out.insert("delta".into(), json!(delta));
        out.insert("oldHp".into(), json!(old_hp));
        Ok(Value::Object(out))
    }

    pub fn assert_survival_allowed(&self, action: &str) -> Result<(), String> {
        let (state, _) = self.survival_load_state()?;
        if survival::can_perform(&state, action) {
            Ok(())
        } else {
            Err("WEEGUS_SURVIVAL_NO_HP:0 HP — action Survival non disponible.".into())
        }
    }

    pub fn survival_discover(&self, id: &str) -> Result<Value, String> {
        let data = self.load()?;
        let key = survival::resolve_discovery_key(id);
        if key.is_empty() {
            let easter = data.get("settings").and_then(|s| s.get("easterEggs")).cloned().unwrap_or_else(|| json!({}));
            return Ok(json!({ "data": data, "easterEggs": easter }));
        }
        let current = data.get("settings").and_then(|s| s.get("easterEggs")).cloned().unwrap_or_else(|| json!({}));
        let mut easter = current.clone();
        let mut disc = current.get("discovered").and_then(|v| v.as_object()).cloned().unwrap_or_default();
        disc.insert(key, json!(true));
        if let Some(m) = easter.as_object_mut() {
            m.insert("discovered".into(), Value::Object(disc));
        }
        let next_data = self.update_settings(&json!({ "easterEggs": easter }))?;
        let next_easter = next_data.get("settings").and_then(|s| s.get("easterEggs")).cloned().unwrap_or_else(|| json!({}));
        Ok(json!({ "data": next_data, "easterEggs": next_easter }))
    }

    pub fn survival_record_score(&self, game_id: &str, score: f64) -> Result<Value, String> {
        let data = self.load()?;
        let current = data.get("settings").and_then(|s| s.get("easterEggs")).cloned().unwrap_or_else(|| json!({}));
        match survival::build_score_patch(&current, game_id, score) {
            Some(easter) => {
                let next_data = self.update_settings(&json!({ "easterEggs": easter }))?;
                let next_easter = next_data.get("settings").and_then(|s| s.get("easterEggs")).cloned().unwrap_or_else(|| json!({}));
                Ok(json!({ "data": next_data, "easterEggs": next_easter }))
            }
            None => Ok(json!({ "data": data, "easterEggs": current })),
        }
    }

    // ---------- Divers utilitaires ----------

    pub fn get_last_game_browse_directory(&self) -> String {
        let data = self.load().unwrap_or_else(|_| create_default_data());
        let raw = data.get("settings").and_then(|s| s.get("dialogs")).and_then(|d| d.get("lastGameDirectory")).map(js_string_or_empty).unwrap_or_default();
        let value = raw.trim().to_string();
        if value.is_empty() || !is_absolute_path_like(&value) || !Path::new(&value).is_dir() {
            return String::new();
        }
        lexical_normalize(Path::new(&value)).to_string_lossy().to_string()
    }

    pub fn remember_last_game_browse_directory(&self, file_path: &str) -> String {
        let selected = file_path.trim();
        if selected.is_empty() {
            return String::new();
        }
        let parent = Path::new(selected).parent().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
        if parent.is_empty() || !Path::new(&parent).is_dir() {
            return String::new();
        }
        let _ = self.update_settings(&json!({ "dialogs": { "lastGameDirectory": parent } }));
        parent
    }

    pub fn backup_default_file_name(&self) -> String {
        let stamp = now_iso().replace([':', '.'], "-");
        format!("weegus-sauvegarde-complete-{}.weegusbackup", stamp)
    }

    pub fn backup_managed_root_descriptors(&self) -> Vec<(&'static str, PathBuf)> {
        vec![
            ("data", self.paths.data_dir.clone()),
            ("artworks", self.paths.artwork_dir.clone()),
            ("cache/scraped-artworks", self.scraped_artwork_dir()),
            ("cache/prepared-artworks", self.prepared_artwork_dir()),
            ("cache/animated-covers-v3", self.paths.animated_covers_dir()),
        ]
    }

    pub fn rebase_backup_document_managed_paths(&self, data: &Value, validated_paths: &[String]) -> Value {
        let mut lookup: std::collections::HashMap<String, String> = std::collections::HashMap::new();
        for p in validated_paths {
            let clean = normalize_archive_separators(p);
            if is_allowed_backup_relative_path(&clean) {
                lookup.insert(if cfg!(windows) { clean.to_lowercase() } else { clean.clone() }, clean);
            }
        }
        let restore = |value: &str| -> String {
            let candidate = managed_backup_relative_candidate(value);
            if candidate.is_empty() {
                return value.to_string();
            }
            let key = if cfg!(windows) { candidate.to_lowercase() } else { candidate.clone() };
            lookup.get(&key).cloned().unwrap_or_else(|| value.to_string())
        };
        let mut out = data.as_object().cloned().unwrap_or_default();
        let games = data.get("games").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let mapped: Vec<Value> = games
            .into_iter()
            .map(|game| {
                let mut g = game.as_object().cloned().unwrap_or_default();
                let mut arts = g.get("artworks").and_then(|v| v.as_object()).cloned().unwrap_or_default();
                for kind in ARTWORK_KINDS {
                    let v = arts.get(kind).map(js_string_or_empty).unwrap_or_default();
                    arts.insert(kind.into(), json!(restore(&v)));
                }
                if let Some(anim) = arts.get("animatedCover").filter(|v| v.is_object()).cloned() {
                    let mut a = anim.as_object().cloned().unwrap_or_default();
                    let cover = arts.get("cover").map(js_string_or_empty).unwrap_or_default();
                    let sp = {
                        let s = a.get("sourcePath").map(js_string_or_empty).unwrap_or_default();
                        if s.is_empty() { cover } else { s }
                    };
                    a.insert("sourcePath".into(), json!(restore(&sp)));
                    a.insert("posterPath".into(), json!(restore(&a.get("posterPath").map(js_string_or_empty).unwrap_or_default())));
                    a.insert("animationPath".into(), json!(restore(&a.get("animationPath").map(js_string_or_empty).unwrap_or_default())));
                    arts.insert("animatedCover".into(), Value::Object(a));
                }
                g.insert("artworks".into(), Value::Object(arts));
                Value::Object(g)
            })
            .collect();
        out.insert("games".into(), Value::Array(mapped));
        if let Some(recent) = data.get("recentLaunches").and_then(|v| v.as_array()).cloned() {
            let mapped_recent: Vec<Value> = recent
                .into_iter()
                .map(|entry| {
                    let mut e = entry.as_object().cloned().unwrap_or_default();
                    let v = e.get("artworkPath").map(js_string_or_empty).unwrap_or_default();
                    e.insert("artworkPath".into(), json!(restore(&v)));
                    Value::Object(e)
                })
                .collect();
            out.insert("recentLaunches".into(), Value::Array(mapped_recent));
        }
        Value::Object(out)
    }

    pub fn validate_backup_document(&self, document: &Value) -> Result<Value, String> {
        if get_str(document, "kind") != BACKUP_KIND {
            return Err("Sauvegarde Weeegus complète invalide.".into());
        }
        let data = get(document, "data").filter(|v| v.is_object()).ok_or_else(|| "Sauvegarde Weeegus sans données restaurables.".to_string())?;
        let format_version = get_f64(document, "formatVersion").unwrap_or(1.0);
        if format_version.fract() != 0.0 || format_version < 1.0 || format_version > BACKUP_FORMAT_VERSION as f64 {
            return Err(format!("Version de sauvegarde non prise en charge : {}.", format_version));
        }
        let format_version = format_version as i64;
        let files = document.get("files").and_then(|v| v.as_array()).cloned().unwrap_or_default();
        let mut seen: HashSet<String> = HashSet::new();
        let mut validated_files = Vec::new();
        for file in files {
            let relative = normalize_archive_separators(&get_str(&file, "path"));
            if !is_allowed_backup_relative_path(&relative) {
                return Err(format!("Chemin interdit dans la sauvegarde : {}.", if relative.is_empty() { "(vide)" } else { &relative }));
            }
            let key = if cfg!(windows) { relative.to_lowercase() } else { relative.clone() };
            if seen.contains(&key) {
                return Err(format!("Fichier dupliqué dans la sauvegarde : {}.", relative));
            }
            let sha = get_str(&file, "sha256").trim().to_lowercase();
            if format_version >= 2 && (sha.len() != 64 || !sha.chars().all(|c| c.is_ascii_hexdigit())) {
                return Err(format!("SHA-256 absent ou invalide pour {}.", relative));
            }
            seen.insert(key);
            let buffer = decode_backup_file(&file, &relative)?;
            validated_files.push(json!({
                "relativePath": relative,
                "modifiedAt": get_str(&file, "modifiedAt"),
                "buffer": buffer
            }));
        }
        let source_ui_included = data.get("sourceUi").map(|s| s.is_object() && get_f64(s, "version").unwrap_or(0.0) >= 1.0).unwrap_or(false);
        let rel_paths: Vec<String> = validated_files.iter().map(|f| get_str(f, "relativePath")).collect();
        let rebased = self.rebase_backup_document_managed_paths(data, &rel_paths);
        let hydrated = self.hydrate_data_paths(&rebased);
        let normalized = normalize_data(&hydrated)?;
        let stored = self.serialize_data_paths(&normalized);
        if !stored.get("settings").map(|v| v.is_object()).unwrap_or(false)
            || !stored.get("games").map(|v| v.is_array()).unwrap_or(false)
            || !stored.get("categories").map(|v| v.is_array()).unwrap_or(false)
        {
            return Err("Les données principales de la sauvegarde sont incohérentes.".into());
        }
        Ok(json!({
            "formatVersion": format_version,
            "validatedFiles": validated_files,
            "storedData": stored,
            "sourceUiIncluded": source_ui_included
        }))
    }

    pub fn swap_staged_backup_roots(&self, stage_root: &Path) -> Result<(), String> {
        let token = format!("{}-{:08x}", now_ms(), rand::random::<u32>());
        let rollback_root = self.paths.portable_root.join(format!(".weegus-import-rollback-{}", token));
        let _ = std::fs::create_dir_all(&rollback_root);
        let mut operations: Vec<(PathBuf, PathBuf, bool)> = Vec::new();
        let result: Result<(), String> = (|| {
            for (relative, target) in self.backup_managed_root_descriptors() {
                let staged = stage_root.join(relative);
                let rollback = rollback_root.join(relative);
                let had_target = target.exists();
                if had_target {
                    if let Some(parent) = rollback.parent() {
                        let _ = std::fs::create_dir_all(parent);
                    }
                    std::fs::rename(&target, &rollback).map_err(|e| format!("Déplacement impossible : {}", e))?;
                }
                operations.push((target.clone(), rollback, had_target));
                if let Some(parent) = target.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                if staged.exists() {
                    std::fs::rename(&staged, &target).map_err(|e| format!("Déplacement impossible : {}", e))?;
                } else {
                    let _ = std::fs::create_dir_all(&target);
                }
            }
            let installed_raw = std::fs::read_to_string(&self.paths.data_file).map_err(|e| format!("La vérification finale des données installées a échoué : {}", e))?;
            let installed: Value = serde_json::from_str(&installed_raw).map_err(|e| format!("La vérification finale des données installées a échoué : {}", e))?;
            if !installed.get("games").map(|v| v.is_array()).unwrap_or(false) || !installed.get("categories").map(|v| v.is_array()).unwrap_or(false) {
                return Err("La vérification finale des données installées a échoué.".into());
            }
            normalize_data(&installed)?;
            Ok(())
        })();
        if let Err(err) = result {
            let mut rollback_errors = 0;
            for (target, rollback, had_target) in operations.into_iter().rev() {
                if target.exists() {
                    if std::fs::remove_dir_all(&target).is_err() {
                        rollback_errors += 1;
                    }
                }
                if had_target && rollback.exists() {
                    if std::fs::rename(&rollback, &target).is_err() {
                        rollback_errors += 1;
                    }
                }
            }
            let _ = std::fs::remove_dir_all(stage_root);
            if rollback_errors == 0 {
                let _ = std::fs::remove_dir_all(&rollback_root);
                return Err(format!("Import annulé sans perte de données : {}", err));
            }
            return Err(format!("Échec critique pendant l’import. La sauvegarde automatique doit être restaurée manuellement. {}", err));
        }
        let _ = std::fs::remove_dir_all(stage_root);
        let _ = std::fs::remove_dir_all(&rollback_root);
        Ok(())
    }
}

fn decode_backup_file(file: &Value, relative: &str) -> Result<Vec<u8>, String> {
    use base64::Engine;
    let encoding = {
        let e = get_str(file, "encoding");
        if e.is_empty() { "base64".to_string() } else { e.to_lowercase() }
    };
    let content = get_str(file, "content");
    let buffer: Vec<u8> = if encoding == "base64" {
        let compact: String = content.chars().filter(|c| !c.is_whitespace()).collect();
        if !compact.is_empty() && (compact.len() % 4 != 0 || !compact.chars().all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '/' || c == '=')) {
            return Err(format!("Contenu Base64 invalide pour {}.", relative));
        }
        base64::engine::general_purpose::STANDARD
            .decode(compact.as_bytes())
            .map_err(|_| format!("Contenu Base64 corrompu pour {}.", relative))?
    } else if encoding == "utf8" || encoding == "utf-8" {
        content.into_bytes()
    } else {
        return Err(format!("Encodage de sauvegarde non pris en charge : {}.", encoding));
    };
    if let Some(declared) = get_f64(file, "size") {
        if declared >= 0.0 && buffer.len() as f64 != declared.round() {
            return Err(format!("Taille incohérente pour {}.", relative));
        }
    }
    let expected = get_str(file, "sha256").trim().to_lowercase();
    if !expected.is_empty() {
        if expected.len() != 64 || !expected.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(format!("SHA-256 invalide pour {}.", relative));
        }
        use sha2::{Digest, Sha256};
        let actual = hex::encode(Sha256::digest(&buffer));
        if actual != expected {
            return Err(format!("SHA-256 incorrect pour {}.", relative));
        }
    }
    Ok(buffer)
}

/// Exporte les données au format JSON d'origine (v2) — utilisé par le lecteur de sauvegardes héritées.
pub fn legacy_document_summary(document: &Value) -> (i64, usize) {
    let games = document.get("data").and_then(|d| d.get("games")).and_then(|g| g.as_array()).map(|a| a.len()).unwrap_or(0);
    (get_f64(document, "formatVersion").unwrap_or(1.0) as i64, games)
}
