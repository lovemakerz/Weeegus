//! État partagé de l'application Rust.

use crate::animated_covers::AnimatedCoverEngine;
use crate::data::DataManager;
use crate::paths::StoragePaths;
use crate::radio::RadioStreamService;
use serde_json::{json, Value};
use std::sync::atomic::AtomicBool;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

pub struct ActiveSession {
    pub session_id: String,
    pub game_id: String,
    pub title: String,
    pub pid: Option<u32>,
    pub started_at: std::time::Instant,
    pub post_launch: String,
    pub playtime_before: i64,
    pub is_library_game: bool,
}

pub struct TrackingState {
    pub active: Option<ActiveSession>,
    pub window_focused: bool,
    pub sequence: u64,
    pub app_focus_lost_since_game: bool,
}

pub struct AppState {
    pub paths: StoragePaths,
    pub data: DataManager,
    pub data_lock: Mutex<()>,
    pub animated: AnimatedCoverEngine,
    pub radio: tokio::sync::Mutex<RadioStreamService>,
    pub tracking: Mutex<TrackingState>,
    pub renderer_ready: AtomicBool,
}

impl AppState {
    pub fn new(paths: StoragePaths) -> Self {
        paths.ensure_dirs();
        let data = DataManager::new(paths.clone());
        let animated = AnimatedCoverEngine::new(paths.clone());
        let radio = RadioStreamService::new();
        Self {
            paths,
            data,
            data_lock: Mutex::new(()),
            animated,
            radio: tokio::sync::Mutex::new(radio),
            tracking: Mutex::new(TrackingState {
                active: None,
                window_focused: true,
                sequence: 0,
                app_focus_lost_since_game: false,
            }),
            renderer_ready: AtomicBool::new(false),
        }
    }
}

pub fn emit_radio(app: &AppHandle, event_type: &str, mut payload: Value) {
    if let Some(obj) = payload.as_object_mut() {
        obj.insert("type".into(), json!(event_type));
    } else {
        payload = json!({ "type": event_type });
    }
    let _ = app.emit("weegus:radio:event", payload);
}

pub fn emit_game_mode(app: &AppHandle, active: bool) {
    let _ = app.emit("weegus:animated-covers:game-mode", active);
}

pub fn emit_migration_progress(app: &AppHandle, payload: Value) {
    let _ = app.emit("weegus:animated-covers:migration-progress", payload);
}

pub fn emit_add_progress(app: &AppHandle, payload: Value) {
    let _ = app.emit("weegus:game:add-progress", payload);
}

pub fn emit_media_progress(app: &AppHandle, payload: Value) {
    let _ = app.emit("weegus:sources:media-progress", payload);
}

pub fn emit_update_progress(app: &AppHandle, downloaded: u64, total: u64) {
    let _ = app.emit("weegus:update:download-progress", json!({ "downloaded": downloaded, "total": total }));
}

pub fn emit_navigation(app: &AppHandle, direction: &str) {
    let _ = app.emit("weegus:navigation-command", direction.to_string());
}

pub fn log_line(paths: &StoragePaths, category: &str, message: &str) {
    let _ = std::fs::create_dir_all(&paths.logs_dir);
    let file = paths.logs_dir.join("weeegus.log");
    let line = format!("[{}] [{}] {}\n", crate::util::now_iso(), category, message);
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&file) {
        let _ = f.write_all(line.as_bytes());
    }
}
