//! Survival : règles (portage de `shared/survivalRules.js`) et état signé HMAC (`survivalStateStore.js`).

use crate::util::*;
use hmac::{Hmac, Mac};
use rand::RngCore;
use serde_json::{json, Value};
use sha2::Sha256;
use std::path::Path;

type HmacSha256 = Hmac<Sha256>;

pub const MAX_HP: i64 = 100;
pub const STATE_VERSION: i64 = 1;

pub fn clamp_hp(value: Option<&Value>) -> i64 {
    match value.and_then(js_number) {
        Some(n) if !n.is_nan() => n.round().clamp(0.0, 100.0) as i64,
        _ => MAX_HP,
    }
}

pub fn normalize_rules(input: Option<&Value>, legacy: &Value) -> Value {
    let source = match input {
        Some(v) if v.is_object() => v.clone(),
        _ => json!({}),
    };
    let mut out = source.as_object().cloned().unwrap_or_default();
    let enabled = match get(&source, "enabled") {
        Some(v) if !v.is_null() => truthy(v),
        _ => match get(legacy, "hp_mode_enabled") {
            Some(v) if !v.is_null() => truthy(v),
            _ => false,
        },
    };
    let hp = match get(&source, "hp") {
        Some(v) if !v.is_null() => clamp_hp(Some(v)),
        _ => match get(legacy, "hp_value") {
            Some(v) if !v.is_null() => clamp_hp(Some(v)),
            _ => MAX_HP,
        },
    };
    let bonus = match get(&source, "categoryBonusCount").and_then(js_number) {
        Some(n) if !n.is_nan() => n.round().clamp(0.0, 999.0) as i64,
        _ => 0,
    };
    out.insert("enabled".into(), Value::Bool(enabled));
    out.insert("hp".into(), json!(hp));
    out.insert("maxHp".into(), json!(MAX_HP));
    out.insert("categoryBonusCount".into(), json!(bonus));
    Value::Object(out)
}

pub fn event_delta(event_id: &str) -> Option<i64> {
    match event_id {
        "favorite-added" => Some(2),
        "favorite-removed" => Some(-3),
        "game-launched" => Some(15),
        "game-deleted" => Some(-20),
        "game-added" => Some(10),
        "easter-egg" => Some(1),
        "miss-click" => Some(-15),
        _ => None,
    }
}

pub fn can_perform(state: &Value, action: &str) -> bool {
    let current = normalize_rules(Some(state), &json!({}));
    if !["launch", "add", "delete"].contains(&action) {
        return true;
    }
    !get_bool(&current, "enabled") || get_f64(&current, "hp").unwrap_or(100.0) > 0.0
}

/// Retourne (state, delta, old_hp, ignored) ou Err si événement inconnu.
pub fn apply_event(state: &Value, event_id: &str) -> Result<(Value, i64, i64, bool), String> {
    let current = normalize_rules(Some(state), &json!({}));
    let delta = event_delta(event_id).ok_or_else(|| "Événement Survival non autorisé.".to_string())?;
    if !get_bool(&current, "enabled") {
        let hp = get_f64(&current, "hp").unwrap_or(100.0) as i64;
        return Ok((current, 0, hp, true));
    }
    let old_hp = get_f64(&current, "hp").unwrap_or(100.0) as i64;
    let hp = (old_hp + delta).clamp(0, 100);
    let mut next = current.as_object().cloned().unwrap_or_default();
    next.insert("hp".into(), json!(hp));
    next.insert("maxHp".into(), json!(MAX_HP));
    Ok((Value::Object(next), delta, old_hp, false))
}

fn state_path(data_dir: &Path) -> std::path::PathBuf {
    data_dir.join(".weegus-survival-state.json")
}
fn key_path(data_dir: &Path) -> std::path::PathBuf {
    data_dir.join(".weegus-survival-key.json")
}

fn load_key(data_dir: &Path) -> Vec<u8> {
    let kp = key_path(data_dir);
    if let Ok(raw) = std::fs::read_to_string(&kp) {
        if let Ok(record) = serde_json::from_str::<Value>(&raw) {
            if let Some(payload) = get(&record, "payload").and_then(|v| v.as_str()) {
                use base64::Engine;
                if let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(payload) {
                    if bytes.len() >= 32 {
                        return bytes;
                    }
                }
            }
        }
    }
    let mut key = vec![0u8; 32];
    rand::thread_rng().fill_bytes(&mut key);
    let record = json!({
        "version": 1,
        "protected": false,
        "payload": base64::Engine::encode(&base64::engine::general_purpose::STANDARD, &key)
    });
    let _ = std::fs::create_dir_all(data_dir);
    let _ = crate::atomic::write_json_atomic(&kp, &record);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&kp, std::fs::Permissions::from_mode(0o600));
    }
    key
}

fn canonical_payload(state: &Value) -> String {
    let enabled = get_bool(state, "enabled");
    let hp = clamp_hp(get(state, "hp"));
    let bonus = match get(state, "categoryBonusCount").and_then(js_number) {
        Some(n) if !n.is_nan() => n.round().clamp(0.0, 999.0) as i64,
        _ => 0,
    };
    let sequence = match get(state, "sequence").and_then(js_number) {
        Some(n) if !n.is_nan() => n.floor().max(0.0) as i64,
        _ => 0,
    };
    let updated_at = get_str(state, "updatedAt");
    // Ordre exact du JSON.stringify d'origine.
    serde_json::to_string(&serde_json::json!({
        "version": STATE_VERSION,
        "enabled": enabled,
        "hp": hp,
        "maxHp": MAX_HP,
        "categoryBonusCount": bonus,
        "sequence": sequence,
        "updatedAt": updated_at,
    }))
    .unwrap_or_default()
}

fn sign_state(state: &Value, key: &[u8]) -> String {
    let mut mac = HmacSha256::new_from_slice(key).expect("hmac key");
    mac.update(canonical_payload(state).as_bytes());
    hex::encode(mac.finalize().into_bytes())
}

fn verify_state(state: &Value, key: &[u8]) -> bool {
    let mac = match get(state, "mac").and_then(|v| v.as_str()) {
        Some(m) => m,
        None => return false,
    };
    if get_f64(state, "version").unwrap_or(0.0) != STATE_VERSION as f64 {
        return false;
    }
    let expected = sign_state(state, key);
    if mac.len() != expected.len() {
        return false;
    }
    let mut diff = 0u8;
    for (a, b) in mac.as_bytes().iter().zip(expected.as_bytes()) {
        diff |= a ^ b;
    }
    diff == 0
}

fn normalize_state(source: &Value, sequence: i64, touch_updated_at: bool) -> Value {
    let normalized = normalize_rules(Some(source), &json!({}));
    let mut out = serde_json::Map::new();
    out.insert("version".into(), json!(STATE_VERSION));
    for key in ["enabled", "hp", "maxHp", "categoryBonusCount"] {
        out.insert(key.into(), get(&normalized, key).cloned().unwrap_or(Value::Null));
    }
    out.insert("maxHp".into(), json!(MAX_HP));
    out.insert("sequence".into(), json!(sequence.max(0)));
    let updated = if touch_updated_at {
        now_iso()
    } else {
        let raw = get_str(source, "updatedAt");
        if raw.is_empty() { now_iso() } else { raw }
    };
    out.insert("updatedAt".into(), Value::String(updated));
    Value::Object(out)
}

pub fn save_state(data_dir: &Path, source: &Value, increment: bool) -> Value {
    save_state_inner(data_dir, source, increment)
}

fn save_state_inner(data_dir: &Path, source: &Value, increment: bool) -> Value {
    let current_sequence = match get(source, "sequence").and_then(js_number) {
        Some(n) if !n.is_nan() => n.floor().max(0.0) as i64,
        _ => 0,
    };
    let mut state = normalize_state(source, current_sequence + if increment { 1 } else { 0 }, true);
    let key = load_key(data_dir);
    let mac = sign_state(&state, &key);
    if let Some(m) = state.as_object_mut() {
        m.insert("mac".into(), Value::String(mac));
    }
    let _ = crate::atomic::write_json_atomic(&state_path(data_dir), &state);
    state
}

pub fn load_state(data_dir: &Path, fallback: &Value) -> Value {
    let key = load_key(data_dir);
    let sp = state_path(data_dir);
    if !sp.exists() {
        return save_state(data_dir, &normalize_state(fallback, 0, false), false);
    }
    if let Ok(raw) = std::fs::read_to_string(&sp) {
        if let Ok(candidate) = serde_json::from_str::<Value>(&raw) {
            if verify_state(&candidate, &key) {
                let seq = get_f64(&candidate, "sequence").unwrap_or(0.0) as i64;
                return normalize_state(&candidate, seq, false);
            }
        }
    }
    // État altéré ou illisible : préservé puis réinitialisé borné.
    let stamp = now_iso().replace([':', '.'], "-");
    let _ = std::fs::rename(&sp, data_dir.join(format!(".weegus-survival-state.json.tampered-{}", stamp)));
    let mut fb = fallback.as_object().cloned().unwrap_or_default();
    fb.insert("hp".into(), json!(MAX_HP));
    fb.insert("maxHp".into(), json!(MAX_HP));
    fb.insert("sequence".into(), json!(0));
    save_state(data_dir, &Value::Object(fb), false)
}

pub fn save_state_public(data_dir: &Path, source: &Value, increment: bool) -> Value {
    save_state_inner(data_dir, source, increment)
}

pub fn reset_state(data_dir: &Path, fallback: &Value) -> Value {
    let stamp = now_iso().replace([':', '.'], "-");
    for file in [state_path(data_dir), key_path(data_dir)] {
        if file.exists() {
            let _ = std::fs::remove_file(&file);
        }
    }
    let _ = stamp;
    save_state(data_dir, &normalize_state(fallback, 0, false), false)
}

/// Applique un patch de score pour Weeegus Game (registre minigame).
pub fn build_score_patch(easter_eggs: &Value, game_id: &str, score: f64) -> Option<Value> {
    if game_id != "weeegus-game" {
        return None;
    }
    let current = easter_eggs.as_object().cloned().unwrap_or_default();
    let next_score = if score.is_finite() { score.floor().max(0.0) } else { 0.0 };
    let existing_wg = current.get("weegusGame").and_then(|v| v.as_object()).cloned().unwrap_or_default();
    let current_best = existing_wg.get("bestScore").and_then(js_number).unwrap_or(0.0).max(0.0).floor();
    let mut out = current;
    let total = out.get("total").and_then(js_number).unwrap_or(0.0).max(3.0);
    out.insert("total".into(), json!(total as i64));
    let mut discovered = out.get("discovered").and_then(|v| v.as_object()).cloned().unwrap_or_default();
    discovered.insert("weegusGame".into(), Value::Bool(true));
    out.insert("discovered".into(), Value::Object(discovered));
    let mut wg = existing_wg;
    wg.insert("bestScore".into(), json!(current_best.max(next_score) as i64));
    out.insert("weegusGame".into(), Value::Object(wg));
    Some(Value::Object(out))
}

pub fn resolve_discovery_key(id: &str) -> String {
    let key = id.trim();
    match key {
        "weegusSound" | "survival" => key.to_string(),
        "weegus-game" | "weegusGame" => "weegusGame".to_string(),
        _ => String::new(),
    }
}
