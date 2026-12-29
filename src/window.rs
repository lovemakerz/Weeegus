//! Gestion de fenêtre : état persistant, dispositions LIVE/modal, contrôles de fenêtre.

use crate::state::AppState;
use crate::util::*;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow};

#[derive(Clone)]
pub struct Bounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub valid_position: bool,
}

#[derive(Clone)]
struct MonitorArea {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

static LAYOUT: Lazy<Mutex<LayoutState>> = Lazy::new(|| {
    Mutex::new(LayoutState {
        live: None,
        modal: None,
        paused: false,
        last_normal: None,
    })
});

struct LayoutState {
    live: Option<LiveState>,
    modal: Option<ModalFitState>,
    paused: bool,
    last_normal: Option<Bounds>,
}

struct LiveState {
    original: Bounds,
    original_min: (f64, f64),
    was_resizable: bool,
}

struct ModalRequest {
    scope: String,
    min_width: f64,
    min_height: f64,
    margin: f64,
}

struct ModalFitState {
    original: Bounds,
    was_resizable: bool,
    requests: Vec<ModalRequest>,
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

fn monitor_for(window: &WebviewWindow) -> MonitorArea {
    let monitor = window.current_monitor().ok().flatten().or_else(|| window.primary_monitor().ok().flatten());
    match monitor {
        Some(m) => {
            let scale = m.scale_factor();
            let pos = m.position();
            let size = m.size();
            MonitorArea {
                x: pos.x as f64 / scale,
                y: pos.y as f64 / scale,
                width: size.width as f64 / scale,
                height: size.height as f64 / scale,
            }
        }
        None => MonitorArea { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 },
    }
}

pub fn current_bounds(window: &WebviewWindow) -> Bounds {
    let scale = window.scale_factor().unwrap_or(1.0);
    let pos = window.outer_position().unwrap_or(PhysicalPosition::new(0, 0));
    let size = window.inner_size().unwrap_or(PhysicalSize::new(960, 650));
    Bounds {
        x: pos.x as f64 / scale,
        y: pos.y as f64 / scale,
        width: size.width as f64 / scale,
        height: size.height as f64 / scale,
        valid_position: true,
    }
}

static CURRENT_MIN: Lazy<Mutex<(f64, f64)>> = Lazy::new(|| Mutex::new((900.0, 560.0)));

fn set_min_size_logical(window: &WebviewWindow, w: f64, h: f64) {
    *CURRENT_MIN.lock().unwrap() = (w, h);
    let _ = window.set_min_size(Some(Size::Logical(tauri::LogicalSize::new(w.max(1.0), h.max(1.0)))));
}

fn apply_bounds(window: &WebviewWindow, b: &Bounds) {
    let _ = window.set_position(Position::Logical(tauri::LogicalPosition::new(b.x.max(0.0), b.y.max(0.0))));
    let _ = window.set_size(Size::Logical(tauri::LogicalSize::new(b.width.max(1.0), b.height.max(1.0))));
}

fn apply_bounds_xy(window: &WebviewWindow, x: f64, y: f64, width: f64, height: f64) {
    apply_bounds(
        window,
        &Bounds { x, y, width, height, valid_position: true },
    );
}

fn clamp_number(value: Option<f64>, min: f64, max: f64, fallback: f64) -> f64 {
    match value {
        Some(n) if n.is_finite() => n.round().max(min).min(max),
        _ => fallback,
    }
}

// ---------------------------------------------------------------------------
// État persistant de fenêtre (data/window_state.json)
// ---------------------------------------------------------------------------

pub fn default_window_state() -> Value {
    json!({ "width": 960, "height": 650, "x": null, "y": null })
}

fn clamp_to_work_area(monitor: &MonitorArea, state: &Value) -> Value {
    let min_w = 900.0f64.min(monitor.width.max(1.0));
    let min_h = 560.0f64.min(monitor.height.max(1.0));
    let to_int = |v: Option<&Value>, fallback: f64| -> f64 {
        match v.and_then(js_number) {
            Some(n) if n.is_finite() => n.round(),
            _ => fallback,
        }
    };
    let mut width = to_int(state.get("width"), 960.0).max(min_w).min(monitor.width);
    let mut height = to_int(state.get("height"), 650.0).max(min_h).min(monitor.height);
    if width < 1.0 {
        width = monitor.width.max(1.0);
    }
    if height < 1.0 {
        height = monitor.height.max(1.0);
    }
    let x_val = state.get("x").filter(|v| !v.is_null()).and_then(js_number);
    let y_val = state.get("y").filter(|v| !v.is_null()).and_then(js_number);
    match (x_val, y_val) {
        (Some(x), Some(y)) => {
            let max_x = (monitor.x + monitor.width - width).max(monitor.x);
            let max_y = (monitor.y + monitor.height - height).max(monitor.y);
            json!({
                "width": width,
                "height": height,
                "x": x.round().max(monitor.x).min(max_x),
                "y": y.round().max(monitor.y).min(max_y)
            })
        }
        _ => json!({ "width": width, "height": height, "x": null, "y": null }),
    }
}

pub fn load_window_state(app: &AppHandle, state: &AppState) -> Value {
    let monitor = main_window(app).map(|w| monitor_for(&w)).unwrap_or(MonitorArea { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 });
    let raw = std::fs::read_to_string(&state.paths.window_state_file)
        .ok()
        .and_then(|r| serde_json::from_str::<Value>(&r).ok())
        .unwrap_or_else(default_window_state);
    clamp_to_work_area(&monitor, &raw)
}

pub fn save_window_state(app: &AppHandle, state: &AppState, bounds: &Bounds) {
    if !bounds.valid_position {
        return;
    }
    let monitor = main_window(app).map(|w| monitor_for(&w)).unwrap_or(MonitorArea { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 });
    let clamped = clamp_to_work_area(
        &monitor,
        &json!({ "width": bounds.width, "height": bounds.height, "x": bounds.x, "y": bounds.y }),
    );
    let _ = crate::atomic::write_json_atomic(&state.paths.window_state_file, &clamped);
}

struct SaveDebounce {
    generation: u64,
    last_change_ms: i64,
    pending_bounds: Option<Bounds>,
    timer_running: bool,
}

static SAVE_DEBOUNCE: Lazy<Mutex<SaveDebounce>> = Lazy::new(|| {
    Mutex::new(SaveDebounce { generation: 0, last_change_ms: 0, pending_bounds: None, timer_running: false })
});

/// Enregistre l'état de fenêtre de façon différée (350 ms après le dernier déplacement/redimensionnement).
/// Évite toute écriture disque pendant le glissement ou le redimensionnement (fluide).
pub fn note_window_moved_or_resized(app: &AppHandle, state: &AppState) {
    let (bounds, start_timer) = {
        let mut layout = LAYOUT.lock().unwrap();
        if layout.paused || layout.live.is_some() || layout.modal.is_some() {
            return;
        }
        let Some(window) = main_window(app) else { return };
        if window.is_minimized().unwrap_or(false) || window.is_maximized().unwrap_or(false) {
            return;
        }
        let b = current_bounds(&window);
        if !b.valid_position || b.width < 1.0 || b.height < 1.0 {
            return;
        }
        layout.last_normal = Some(b.clone());
        let mut pending = SAVE_DEBOUNCE.lock().unwrap();
        pending.generation += 1;
        pending.last_change_ms = now_ms();
        pending.pending_bounds = Some(b.clone());
        let start = !pending.timer_running;
        if start {
            pending.timer_running = true;
        }
        (b, start)
    };
    let _ = (bounds, &state);
    if start_timer {
        let app_handle = app.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_millis(110));
            let ready: Option<Bounds> = {
                let mut pending = SAVE_DEBOUNCE.lock().unwrap();
                let elapsed = now_ms() - pending.last_change_ms;
                if elapsed >= 350 {
                    pending.timer_running = false;
                    pending.pending_bounds.take()
                } else {
                    None
                }
            };
            if let Some(bounds) = ready {
                if let Some(state) = app_handle.try_state::<std::sync::Arc<crate::state::AppState>>() {
                    save_window_state(&app_handle, &state, &bounds);
                }
                break;
            }
        });
    }
}

pub fn set_tracking_paused(paused: bool) {
    if let Ok(mut layout) = LAYOUT.lock() {
        layout.paused = paused;
    }
}

// ---------------------------------------------------------------------------
// Dispositions LIVE / modal (portage de main.js)
// ---------------------------------------------------------------------------

fn opt_num(options: &Value, key: &str) -> Option<f64> {
    options.get(key).and_then(|v| if v.is_null() { None } else { js_number(v) })
}

pub fn set_live_preview_layout(app: &AppHandle, enabled: bool, options: Value) -> Value {
    let Some(window) = main_window(app) else { return json!({ "enabled": false }) };
    let scale = window.scale_factor().unwrap_or(1.0);
    if enabled {
        let mut layout = LAYOUT.lock().unwrap();
        if layout.live.is_none() {
            let original = current_bounds(&window);
            let original_min = *CURRENT_MIN.lock().unwrap();
            let was_resizable = window.is_resizable().unwrap_or(true);
            layout.paused = true;
            layout.last_normal = Some(original.clone());
            layout.live = Some(LiveState { original, original_min, was_resizable });
        }
        let (original, original_min, was_resizable) = {
            let live = layout.live.as_ref().unwrap();
            (live.original.clone(), live.original_min, live.was_resizable)
        };
        let monitor = monitor_for(&window);
        let gap = clamp_number(opt_num(&options, "gap"), 10.0, 40.0, 16.0);
        let workspace_dual = options.get("workspaceDual").and_then(|v| v.as_bool()).unwrap_or(false);
        if workspace_dual {
            let edge = clamp_number(opt_num(&options, "edge"), 6.0, 24.0, 8.0);
            let requested_settings = clamp_number(opt_num(&options, "settingsWidth"), 720.0, monitor.width.max(720.0), original.width.max(900.0));
            let requested_preview = clamp_number(opt_num(&options, "previewWidth"), 720.0, monitor.width.max(720.0), original.width.max(900.0));
            let desired = requested_settings + requested_preview + gap + edge * 2.0;
            let target_width = monitor.width.min(original.width.max(desired));
            let available_surface = (target_width - gap - edge * 2.0).max(2.0);
            let settings_width = (available_surface / 2.0).floor();
            let preview_width = (available_surface - settings_width).max(1.0);
            let target_height = original.height.max(650.0).min(monitor.height);
            let original_center = original.x + original.width / 2.0;
            let centered_x = (original_center - target_width / 2.0).round();
            let target_x = centered_x.max(monitor.x).min(monitor.x + monitor.width - target_width);
            let preferred_y = if original.valid_position { original.y } else { current_bounds(&window).y };
            let target_y = preferred_y.round().max(monitor.y).min(monitor.y + monitor.height - target_height);
            drop(layout);
            let _ = window.set_resizable(true);
            set_min_size_logical(&window, target_width, target_height.min(original_min.1));
            apply_bounds_xy(&window, target_x, target_y, target_width, target_height);
            return json!({
                "enabled": true,
                "mode": "workspace-dual",
                "windowBounds": { "x": target_x, "y": target_y, "width": target_width, "height": target_height },
                "panelWidth": settings_width,
                "mainWidth": preview_width,
                "settingsWidth": settings_width,
                "previewWidth": preview_width,
                "edge": edge,
                "gap": gap
            });
        }
        let panel_requested = clamp_number(opt_num(&options, "panelWidth"), 728.0, 1066.0, 858.0);
        let max_window_width = monitor.width.max(1.0);
        let main_requested = clamp_number(opt_num(&options, "mainWidth"), 780.0f64.min(max_window_width), max_window_width, original.width);
        let target_width = max_window_width.min(main_requested + panel_requested + gap * 2.0);
        let available = (target_width - gap * 2.0).max(1.0);
        let minimum_main = 420.0f64.min((available * 0.42).round().max(1.0));
        let max_panel = (available - minimum_main).max(1.0);
        let preferred_main_share = main_requested.min((target_width * 0.54).round());
        let adaptive_panel_floor = 676.0f64.min(max_panel);
        let panel_width = max_panel.min((available - preferred_main_share).max(adaptive_panel_floor)).min(panel_requested);
        let main_width = (available - panel_width).max(1.0);
        let target_height = original.height.max(650.0).min(monitor.height);
        let centered_x = (monitor.x + (monitor.width - target_width) / 2.0).round();
        let preferred_y = if original.valid_position { original.y } else { current_bounds(&window).y };
        let target_x = centered_x.max(monitor.x).min(monitor.x + monitor.width - target_width);
        let target_y = preferred_y.round().max(monitor.y).min(monitor.y + monitor.height - target_height);
        drop(layout);
        let _ = window.set_resizable(true);
        apply_bounds_xy(&window, target_x, target_y, target_width, target_height);
        json!({
            "enabled": true,
            "mode": "legacy-detached",
            "windowBounds": { "x": target_x, "y": target_y, "width": target_width, "height": target_height },
            "panelWidth": panel_width,
            "mainWidth": main_width,
            "gap": gap
        })
    } else {
        let mut layout = LAYOUT.lock().unwrap();
        let restored = layout.live.take();
        if let Some(live) = restored {
            apply_bounds(&window, &live.original);
            set_min_size_logical(&window, live.original_min.0, live.original_min.1);
            let _ = window.set_resizable(live.was_resizable);
            layout.last_normal = Some(live.original.clone());
            let keep_paused = layout.modal.is_some();
            layout.paused = keep_paused;
            drop(layout);
            return json!({
                "enabled": false,
                "restoredBounds": { "x": live.original.x, "y": live.original.y, "width": live.original.width, "height": live.original.height }
            });
        }
        let keep_paused = layout.modal.is_some();
        layout.paused = keep_paused;
        json!({ "enabled": false })
    }
}

fn apply_modal_fit(app: &AppHandle, state: &mut LayoutState) -> Value {
    let Some(window) = main_window(app) else { return json!({ "enabled": false }) };
    let Some(modal) = state.modal.as_ref() else { return json!({ "enabled": false }) };
    if modal.requests.is_empty() {
        return json!({ "enabled": false });
    }
    if window.is_maximized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return json!({ "enabled": true, "skipped": "maximized" });
    }
    let monitor = monitor_for(&window);
    let original = modal.original.clone();
    let margin = modal.requests.iter().map(|r| r.margin).fold(0.0f64, f64::max);
    let requested_width = modal.requests.iter().map(|r| r.min_width).fold(0.0f64, f64::max);
    let requested_height = modal.requests.iter().map(|r| r.min_height).fold(0.0f64, f64::max);
    let max_width = (monitor.width - margin * 2.0).max(1.0);
    let max_height = (monitor.height - margin * 2.0).max(1.0);
    let target_width = max_width.min(original.width.max(requested_width));
    let target_height = max_height.min(original.height.max(requested_height));
    let centered_x = (monitor.x + (monitor.width - target_width) / 2.0).round();
    let preferred_y = if original.valid_position { original.y } else { current_bounds(&window).y };
    let target_x = centered_x.max(monitor.x + margin).min(monitor.x + monitor.width - target_width - margin);
    let target_y = preferred_y.round().max(monitor.y + margin).min(monitor.y + monitor.height - target_height - margin);
    let current = current_bounds(&window);
    if (current.x - target_x).abs() > 0.5 || (current.y - target_y).abs() > 0.5 || (current.width - target_width).abs() > 0.5 || (current.height - target_height).abs() > 0.5 {
        apply_bounds_xy(&window, target_x, target_y, target_width, target_height);
    }
    json!({
        "enabled": true,
        "windowBounds": { "x": target_x, "y": target_y, "width": target_width, "height": target_height },
        "requests": modal.requests.len()
    })
}

pub fn set_modal_fit_layout(app: &AppHandle, enabled: bool, options: Value) -> Value {
    let Some(window) = main_window(app) else { return json!({ "enabled": false }) };
    let request = ModalRequest {
        scope: {
            let s = options.get("scope").map(js_string_or_empty).unwrap_or_default();
            if s.is_empty() { "default".into() } else { s }
        },
        min_width: clamp_number(opt_num(&options, "minWidth"), 520.0, 2400.0, 960.0),
        min_height: clamp_number(opt_num(&options, "minHeight"), 420.0, 1600.0, 640.0),
        margin: clamp_number(opt_num(&options, "margin"), 8.0, 48.0, 14.0),
    };
    let mut layout = LAYOUT.lock().unwrap();
    if enabled {
        if layout.modal.is_none() {
            let original = current_bounds(&window);
            let was_resizable = window.is_resizable().unwrap_or(true);
            layout.paused = true;
            layout.last_normal = Some(original.clone());
            layout.modal = Some(ModalFitState { original, was_resizable, requests: Vec::new() });
        }
        if let Some(modal) = layout.modal.as_mut() {
            modal.requests.retain(|r| r.scope != request.scope);
            modal.requests.push(request);
        }
        return apply_modal_fit(app, &mut layout);
    }
    let Some(modal) = layout.modal.as_mut() else { return json!({ "enabled": false }) };
    modal.requests.retain(|r| r.scope != request.scope);
    if !modal.requests.is_empty() {
        return apply_modal_fit(app, &mut layout);
    }
    let Some(modal) = layout.modal.take() else { return json!({ "enabled": false }) };
    if layout.live.is_none() && !window.is_maximized().unwrap_or(false) && !window.is_fullscreen().unwrap_or(false) {
        apply_bounds(&window, &modal.original);
        let _ = window.set_resizable(modal.was_resizable);
        layout.last_normal = Some(modal.original.clone());
    }
    layout.paused = layout.live.is_some();
    json!({
        "enabled": false,
        "restoredBounds": { "x": modal.original.x, "y": modal.original.y, "width": modal.original.width, "height": modal.original.height }
    })
}

pub fn window_minimize(app: &AppHandle) -> bool {
    if let Some(w) = main_window(app) {
        return w.minimize().is_ok();
    }
    false
}

pub fn window_toggle_maximize(app: &AppHandle) -> bool {
    if let Some(w) = main_window(app) {
        let maximized = w.is_maximized().unwrap_or(false);
        if maximized {
            let _ = w.unmaximize();
        } else {
            let _ = w.maximize();
        }
        return w.is_maximized().unwrap_or(!maximized);
    }
    false
}

pub fn window_is_maximized(app: &AppHandle) -> bool {
    main_window(app).map(|w| w.is_maximized().unwrap_or(false)).unwrap_or(false)
}

pub fn window_close(app: &AppHandle) -> bool {
    let _ = crate::handlers::flush_window_state(app);
    app.exit(0);
    true
}
