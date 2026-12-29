//! Petits utilitaires partagés (manipulation JSON fidèle au comportement JS d'origine).

use serde_json::{Map, Number, Value};
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn is_plain_object(v: &Value) -> bool {
    v.is_object()
}

pub fn as_object(v: &Value) -> Option<&Map<String, Value>> {
    v.as_object()
}

pub fn as_object_mut(v: &mut Value) -> Option<&mut Map<String, Value>> {
    v.as_object_mut()
}

pub fn empty_object() -> Value {
    Value::Object(Map::new())
}

pub fn get<'a>(v: &'a Value, key: &str) -> Option<&'a Value> {
    v.as_object().and_then(|m| m.get(key))
}

pub fn get_or_null<'a>(v: &'a Value, key: &str) -> &'a Value {
    static NULL: Value = Value::Null;
    get(v, key).unwrap_or(&NULL)
}

pub fn get_str(v: &Value, key: &str) -> String {
    get(v, key).map(js_string_or_empty).unwrap_or_default()
}

pub fn get_string_opt(v: &Value, key: &str) -> Option<String> {
    get(v, key).and_then(|x| x.as_str()).map(|s| s.to_string())
}

pub fn get_bool(v: &Value, key: &str) -> bool {
    get(v, key).map(truthy).unwrap_or(false)
}

pub fn get_f64(v: &Value, key: &str) -> Option<f64> {
    get(v, key).and_then(js_number)
}

pub fn get_array<'a>(v: &'a Value, key: &str) -> Option<&'a Vec<Value>> {
    get(v, key).and_then(|x| x.as_array())
}

/// Équivalent de `String(v || '')` en JS (les valeurs falsy donnent une chaîne vide).
pub fn js_string_or_empty(v: &Value) -> String {
    match v {
        Value::Null => String::new(),
        Value::Bool(b) => {
            if *b {
                "true".into()
            } else {
                String::new()
            }
        }
        Value::Number(n) => {
            if n.as_f64() == Some(0.0) {
                String::new()
            } else {
                js_number_to_string(n)
            }
        }
        Value::String(s) => s.clone(),
        Value::Array(a) => a
            .iter()
            .map(|item| match item {
                Value::Null => String::new(),
                other => js_string_or_empty(other),
            })
            .collect::<Vec<_>>()
            .join(","),
        Value::Object(_) => "[object Object]".into(),
    }
}

/// Équivalent de `String(v ?? '')` (n'écrase que null/undefined).
pub fn js_string_or_null_empty(v: Option<&Value>) -> String {
    match v {
        None | Some(Value::Null) => String::new(),
        Some(Value::Bool(b)) => b.to_string(),
        Some(Value::Number(n)) => js_number_to_string(n),
        Some(Value::String(s)) => s.clone(),
        Some(other) => js_string_or_empty(other),
    }
}

pub fn js_number_to_string(n: &Number) -> String {
    if let Some(i) = n.as_i64() {
        i.to_string()
    } else if let Some(u) = n.as_u64() {
        u.to_string()
    } else if let Some(f) = n.as_f64() {
        if f.fract() == 0.0 && f.abs() < 1e15 {
            format!("{}", f as i64)
        } else {
            format!("{}", f)
        }
    } else {
        String::new()
    }
}

/// `Number(value)` JS simplifié : renvoie None pour NaN.
pub fn js_number(v: &Value) -> Option<f64> {
    match v {
        Value::Null => Some(0.0),
        Value::Bool(b) => Some(if *b { 1.0 } else { 0.0 }),
        Value::Number(n) => n.as_f64(),
        Value::String(s) => {
            let t = s.trim();
            if t.is_empty() {
                Some(0.0)
            } else {
                t.parse::<f64>().ok()
            }
        }
        Value::Array(a) => {
            if a.is_empty() {
                Some(0.0)
            } else if a.len() == 1 {
                js_number(&a[0])
            } else {
                None
            }
        }
        _ => None,
    }
}

/// `Boolean(v)` JS.
pub fn truthy(v: &Value) -> bool {
    match v {
        Value::Null => false,
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().map(|f| f != 0.0 && !f.is_nan()).unwrap_or(false),
        Value::String(s) => !s.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

pub fn deep_merge(target: &Value, patch: &Value) -> Value {
    let mut output = match target {
        Value::Object(m) => m.clone(),
        _ => Map::new(),
    };
    if let Value::Object(patch_map) = patch {
        for (key, value) in patch_map {
            if value.is_object() && output.get(key).map(|v| v.is_object()).unwrap_or(false) {
                let merged = deep_merge(output.get(key).unwrap(), value);
                output.insert(key.clone(), merged);
            } else {
                output.insert(key.clone(), value.clone());
            }
        }
    }
    Value::Object(output)
}

pub fn clone_json(v: &Value) -> Value {
    v.clone()
}

pub fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

pub fn normalize_hex(value: &str, fallback: &str) -> String {
    let raw = value.trim();
    let bytes = raw.as_bytes();
    if bytes.len() == 7 && bytes[0] == b'#' && bytes[1..].iter().all(|c| c.is_ascii_hexdigit()) {
        raw.to_ascii_lowercase()
    } else {
        fallback.to_string()
    }
}

pub fn normalize_hex_value(value: Option<&Value>, fallback: &str) -> String {
    match value {
        Some(Value::String(s)) => normalize_hex(s, fallback),
        Some(v) if truthy(v) && !v.is_string() => normalize_hex(&js_string_or_empty(v), fallback),
        _ => fallback.to_string(),
    }
}

/// Translittération approximative NFD + suppression des diacritiques pour les ids.
pub fn slugify(value: &str) -> String {
    let mut out = String::new();
    for ch in value.chars() {
        let lower = ch.to_lowercase().next().unwrap_or(ch);
        let mapped: Option<&str> = match lower {
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => Some("a"),
            'ç' | 'ć' | 'č' => Some("c"),
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ė' | 'ę' => Some("e"),
            'ì' | 'í' | 'î' | 'ï' | 'ĩ' | 'ī' | 'į' => Some("i"),
            'ñ' | 'ń' | 'ň' => Some("n"),
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' | 'ő' => Some("o"),
            'ù' | 'ú' | 'û' | 'ü' | 'ũ' | 'ū' | 'ů' | 'ű' | 'ų' => Some("u"),
            'ý' | 'ÿ' | 'ŷ' => Some("y"),
            'ž' | 'ź' | 'ż' => Some("z"),
            'š' | 'ś' | 'ş' => Some("s"),
            'ť' | 'ţ' => Some("t"),
            'ď' | 'đ' => Some("d"),
            'ľ' | 'ł' => Some("l"),
            'ř' => Some("r"),
            'ň' => Some("n"),
            'æ' => Some("ae"),
            'œ' => Some("oe"),
            'ß' => Some("ss"),
            _ => None,
        };
        if let Some(m) = mapped {
            out.push_str(m);
        } else {
            out.push(lower);
        }
    }
    out.chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .to_string()
}

pub fn unique_id_from_title(title: &str, existing: &[String]) -> String {
    let base = {
        let s = slugify(title);
        if s.is_empty() {
            "jeu".to_string()
        } else {
            s.chars().take(64).collect()
        }
    };
    if !existing.iter().any(|id| id == &base) {
        return base;
    }
    let mut i = 2;
    loop {
        let candidate = format!("{}-{}", base, i);
        if !existing.iter().any(|id| id == &candidate) {
            return candidate;
        }
        i += 1;
    }
}

pub fn random_id(prefix: &str) -> String {
    let id = uuid::Uuid::new_v4().simple().to_string();
    format!("{}-{}", prefix, &id[..10])
}

/// Normalisation lexicale d'un chemin absolu (équivalent de path.normalize/resolve).
pub fn lexical_normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::CurDir => {}
            Component::ParentDir => {
                if !out.pop() {
                    out.push("..");
                }
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

pub fn is_absolute_path_like(value: &str) -> bool {
    value.starts_with('/') || is_windows_drive_path(value) || value.starts_with("\\\\")
}

pub fn is_windows_drive_path(value: &str) -> bool {
    let b = value.as_bytes();
    b.len() >= 3 && b[0].is_ascii_alphabetic() && b[1] == b':' && (b[2] == b'\\' || b[2] == b'/')
}

pub fn to_forward_slashes(value: &str) -> String {
    value.replace('\\', "/")
}

pub fn path_is_inside(candidate: &Path, root: &Path) -> bool {
    let c = lexical_normalize(candidate);
    let r = lexical_normalize(root);
    if cfg!(windows) {
        let cs = c.to_string_lossy().to_lowercase();
        let rs = r.to_string_lossy().to_lowercase();
        cs == rs || cs.starts_with(&format!("{}\\", rs.trim_end_matches('\\'))) || cs.starts_with(&format!("{}/", rs.trim_end_matches('/')))
    } else {
        c == r || c.starts_with(&r)
    }
}

pub fn str_is_inside(candidate: &str, root: &str) -> bool {
    path_is_inside(Path::new(candidate), Path::new(root))
}

pub fn saturating_slice(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

pub fn cmp_ci(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

pub fn comparable_path(p: &str) -> String {
    let norm = lexical_normalize(Path::new(p));
    let s = norm.to_string_lossy().to_string();
    if cfg!(windows) {
        s.to_lowercase()
    } else {
        s
    }
}

pub fn dirname_or_empty(value: &str) -> String {
    let target = clean_target(value);
    if target.is_empty() || is_special_launch_target(&target) {
        return String::new();
    }
    let normalized = target.trim_end_matches(['/', '\\']);
    let index = normalized.rfind(['/', '\\']);
    match index {
        None => String::new(),
        Some(0) if normalized.starts_with('/') && !is_windows_drive_path(&normalized) => "/".to_string(),
        Some(i) => {
            if i == 2 && is_windows_drive_path(&normalized) && normalized.as_bytes()[2] == b'\\' || (i == 2 && normalized.as_bytes()[2] == b'/') {
                normalized[..3].to_string()
            } else {
                normalized[..i].to_string()
            }
        }
    }
}

pub fn clean_target(value: &str) -> String {
    value.trim().trim_matches(|c| c == '"' || c == '\'').to_string()
}

pub fn scheme_of(value: &str) -> String {
    let target = clean_target(value);
    if target.is_empty() || is_windows_drive_path(&target) {
        return String::new();
    }
    let bytes = target.as_bytes();
    if bytes.is_empty() || !bytes[0].is_ascii_alphabetic() {
        return String::new();
    }
    let mut i = 1;
    while i < bytes.len() && (bytes[i].is_ascii_alphanumeric() || matches!(bytes[i], b'+' | b'.' | b'-')) {
        i += 1;
    }
    if i < bytes.len() && bytes[i] == b':' {
        target[..i].to_ascii_lowercase()
    } else {
        String::new()
    }
}

pub fn is_file_url(value: &str) -> bool {
    let t = clean_target(value).to_ascii_lowercase();
    t.starts_with("file://")
}

pub fn is_shell_apps_folder_target(value: &str) -> bool {
    let t = clean_target(value).to_ascii_lowercase();
    t.starts_with("shell:appsfolder\\") || t.starts_with("shell:appsfolder/") || t == "shell:appsfolder"
}

pub fn is_protocol_target(value: &str) -> bool {
    let target = clean_target(value);
    if target.is_empty() || is_windows_drive_path(&target) || is_file_url(&target) {
        return false;
    }
    !scheme_of(&target).is_empty()
}

pub fn looks_like_app_user_model_id(value: &str) -> bool {
    let target = clean_target(value);
    !target.is_empty() && target.contains('_') && target.contains('!') && !target.contains('/') && !target.contains('\\')
}

pub fn is_windows_store_target(value: &str, launch_type: &str) -> bool {
    let target = clean_target(value).to_ascii_lowercase();
    let lt = launch_type.trim().to_ascii_lowercase();
    lt == "windows-store"
        || is_shell_apps_folder_target(&target)
        || target.starts_with("ms-windows-store:")
        || target.starts_with("xbox:")
        || target.starts_with("ms-xbl")
        || looks_like_app_user_model_id(&target)
}

pub fn is_special_launch_target(value: &str) -> bool {
    let target = clean_target(value);
    if target.is_empty() || is_file_url(&target) || is_windows_drive_path(&target) {
        return false;
    }
    is_protocol_target(&target) || looks_like_app_user_model_id(&target)
}

pub fn extension_of(value: &str) -> String {
    let clean = clean_target(value);
    let clean = clean.split(['?', '#']).next().unwrap_or("").to_string();
    let base = clean.rsplit(['/', '\\']).next().unwrap_or(&clean);
    match base.rfind('.') {
        Some(i) if i > 0 => base[i..].to_ascii_lowercase(),
        _ => String::new(),
    }
}

pub fn infer_launch_type(value: &str) -> String {
    let target = clean_target(value).to_ascii_lowercase();
    let ext = extension_of(&target);
    if target.starts_with("steam://") {
        return "steam-url".into();
    }
    if ["heroic://", "com.epicgames.launcher://", "goggalaxy://", "amazon-games://", "origin://", "origin2://", "ealink://", "uplay://", "ubisoftconnect://"]
        .iter()
        .any(|p| target.starts_with(p))
    {
        return "protocol".into();
    }
    if target.starts_with("msgamelaunch://") || target.starts_with("ms-xbl") || target.starts_with("xbox:") {
        return "xbox-url".into();
    }
    if is_windows_store_target(&target, "") {
        return "windows-store".into();
    }
    if target.starts_with("http://") || target.starts_with("https://") {
        return "url".into();
    }
    match ext.as_str() {
        ".bat" => "bat".into(),
        ".cmd" => "cmd".into(),
        ".lnk" => "shortcut".into(),
        ".url" => "internet-shortcut".into(),
        ".sh" => "shell-script".into(),
        _ => "exe".into(),
    }
}

pub fn js_trim(v: &Value) -> String {
    v.as_str().map(|s| s.trim().to_string()).unwrap_or_default()
}
