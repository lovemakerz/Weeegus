//! Gestion de fenêtre : état persistant, dispositions LIVE/modal, contrôles de fenêtre.

use crate::state::AppState;
use crate::util::*;
use once_cell::sync::Lazy;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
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
        maximized: false,
    })
});

struct LayoutState {
    live: Option<LiveState>,
    modal: Option<ModalFitState>,
    paused: bool,
    /// Dernières dimensions/position « normales » (jamais celles du mode Live, modal ou maximisé).
    last_normal: Option<Bounds>,
    /// Dernier état maximisé connu (persisté avec last_normal).
    maximized: bool,
}

struct LiveState {
    original: Bounds,
    original_min: (f64, f64),
    was_resizable: bool,
    was_maximized: bool,
}

/// Demande d'agrandissement (maximisé) mémorisée, appliquée après l'affichage de la fenêtre.
static PENDING_STARTUP_MAXIMIZE: AtomicBool = AtomicBool::new(false);

pub fn request_startup_maximize() {
    PENDING_STARTUP_MAXIMIZE.store(true, Ordering::SeqCst);
}

pub fn take_startup_maximize() -> bool {
    PENDING_STARTUP_MAXIMIZE.swap(false, Ordering::SeqCst)
}

/// Vrai si la session graphique est Wayland (le compositeur gère la position globale :
/// un client Wayland ne peut ni lire ni fixer sa position à l'écran).
fn session_is_wayland() -> bool {
    if let Ok(backend) = std::env::var("GDK_BACKEND") {
        let b = backend.to_ascii_lowercase();
        if b.contains("wayland") {
            return true;
        }
        if b.split(',').any(|p| p.trim() == "x11") {
            return false;
        }
    }
    std::env::var_os("WAYLAND_DISPLAY").map(|v| !v.is_empty()).unwrap_or(false)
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

fn monitor_area(monitor: &tauri::Monitor) -> MonitorArea {
    let scale = monitor.scale_factor();
    let pos = monitor.position();
    let size = monitor.size();
    MonitorArea {
        x: pos.x as f64 / scale,
        y: pos.y as f64 / scale,
        width: size.width as f64 / scale,
        height: size.height as f64 / scale,
    }
}

fn monitor_for(window: &WebviewWindow) -> MonitorArea {
    let monitor = window.current_monitor().ok().flatten().or_else(|| window.primary_monitor().ok().flatten());
    match monitor {
        Some(m) => monitor_area(&m),
        None => MonitorArea { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 },
    }
}

fn primary_monitor_area(app: &AppHandle) -> MonitorArea {
    match app.primary_monitor().ok().flatten() {
        Some(m) => monitor_area(&m),
        None => MonitorArea { x: 0.0, y: 0.0, width: 1920.0, height: 1080.0 },
    }
}

/// Moniteur contenant le centre de la fenêtre (sinon le plus proche).
fn monitor_for_bounds(app: &AppHandle, bounds: &Bounds) -> MonitorArea {
    let monitors: Vec<MonitorArea> = app
        .available_monitors()
        .map(|list| list.iter().map(monitor_area).collect())
        .unwrap_or_default();
    if monitors.is_empty() {
        return primary_monitor_area(app);
    }
    let cx = bounds.x + bounds.width / 2.0;
    let cy = bounds.y + bounds.height / 2.0;
    if let Some(found) = monitors.iter().find(|m| cx >= m.x && cx <= m.x + m.width && cy >= m.y && cy <= m.y + m.height) {
        return found.clone();
    }
    monitors
        .iter()
        .min_by(|a, b| {
            let da = ((a.x + a.width / 2.0) - cx).powi(2) + ((a.y + a.height / 2.0) - cy).powi(2);
            let db = ((b.x + b.width / 2.0) - cx).powi(2) + ((b.y + b.height / 2.0) - cy).powi(2);
            da.partial_cmp(&db).unwrap_or(std::cmp::Ordering::Equal)
        })
        .cloned()
        .unwrap_or_else(|| primary_monitor_area(app))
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
    // Wayland ne permet pas à un client de fixer sa position globale ; on ne restaure que la taille.
    if !session_is_wayland() && b.valid_position {
        let _ = window.set_position(Position::Logical(tauri::LogicalPosition::new(b.x, b.y)));
    }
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
    json!({ "width": 960, "height": 650, "x": null, "y": null, "maximized": false })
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

/// Charge l'état de fenêtre (borné au moniteur principal, avant création de la fenêtre).
pub fn load_window_state(app: &AppHandle, state: &AppState) -> Value {
    let monitor = primary_monitor_area(app);
    let raw = std::fs::read_to_string(&state.paths.window_state_file)
        .ok()
        .and_then(|r| serde_json::from_str::<Value>(&r).ok())
        .unwrap_or_else(default_window_state);
    let maximized = raw.get("maximized").and_then(|v| v.as_bool()).unwrap_or(false);
    let mut clamped = clamp_to_work_area(&monitor, &raw);
    clamped["maximized"] = json!(maximized);
    // Wayland : la position globale n'est ni lisible ni imposable par l'application.
    if session_is_wayland() {
        clamped["x"] = Value::Null;
        clamped["y"] = Value::Null;
    }
    clamped
}

/// Enregistre l'état de fenêtre : dimensions/position normales + indicateur maximisé.
/// Sur Wayland, x/y sont écrits à null (position gérée par le compositeur) ; sur X11, la
/// position est bornée au moniteur contenant la fenêtre.
pub fn save_window_state_ex(app: &AppHandle, state: &AppState, bounds: &Bounds, maximized: bool) {
    if bounds.width < 1.0 || bounds.height < 1.0 {
        return;
    }
    let wayland = session_is_wayland();
    if !wayland && !bounds.valid_position {
        return;
    }
    let monitor = if wayland {
        main_window(app).map(|w| monitor_for(&w)).unwrap_or_else(|| primary_monitor_area(app))
    } else {
        monitor_for_bounds(app, bounds)
    };
    let input = if wayland {
        json!({ "width": bounds.width, "height": bounds.height, "x": null, "y": null })
    } else {
        json!({ "width": bounds.width, "height": bounds.height, "x": bounds.x, "y": bounds.y })
    };
    let mut clamped = clamp_to_work_area(&monitor, &input);
    clamped["maximized"] = json!(maximized);
    let _ = crate::atomic::write_json_atomic(&state.paths.window_state_file, &clamped);
}

pub fn save_window_state(app: &AppHandle, state: &AppState, bounds: &Bounds) {
    save_window_state_ex(app, state, bounds, false);
}

/// Initialise l'état mémoire (dernier état normal + maximisé) à partir du fichier chargé.
pub fn prime_layout_from_state(state: &Value) {
    let width = state.get("width").and_then(js_number).unwrap_or(960.0);
    let height = state.get("height").and_then(js_number).unwrap_or(650.0);
    let x = state.get("x").and_then(js_number);
    let y = state.get("y").and_then(js_number);
    let mut layout = LAYOUT.lock().unwrap();
    layout.last_normal = Some(Bounds {
        x: x.unwrap_or(0.0),
        y: y.unwrap_or(0.0),
        width,
        height,
        valid_position: x.is_some() && y.is_some(),
    });
    layout.maximized = state.get("maximized").and_then(|v| v.as_bool()).unwrap_or(false);
}

/// Persiste le dernier état normal connu (utilisé à la sortie du mode Live, des modales, etc.).
fn persist_last_normal(app: &AppHandle) {
    let (normal, maximized) = {
        let layout = LAYOUT.lock().unwrap();
        (layout.last_normal.clone(), layout.maximized)
    };
    if let (Some(normal), Some(state)) = (normal, app.try_state::<std::sync::Arc<AppState>>()) {
        save_window_state_ex(app, &state, &normal, maximized);
    }
}

struct SaveDebounce {
    last_change_ms: i64,
    timer_running: bool,
}

static SAVE_DEBOUNCE: Lazy<Mutex<SaveDebounce>> = Lazy::new(|| {
    Mutex::new(SaveDebounce { last_change_ms: 0, timer_running: false })
});

/// Capture l'état courant et l'écrit, sans jamais enregistrer les dimensions du mode Live,
/// d'une modale ou d'une fenêtre maximisée comme dimensions « normales ».
fn capture_window_state(app: &AppHandle, state: &AppState) -> Option<()> {
    let window = main_window(app)?;
    if window.is_minimized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false) {
        return None;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let special = {
        let layout = LAYOUT.lock().unwrap();
        layout.live.is_some() || layout.modal.is_some() || layout.paused
    };
    if special {
        // Pendant le mode Live / une modale étendue, on conserve le dernier état normal.
        persist_last_normal(app);
        return Some(());
    }
    let b = current_bounds(&window);
    if b.width < 1.0 || b.height < 1.0 {
        return None;
    }
    if maximized {
        let mut layout = LAYOUT.lock().unwrap();
        layout.maximized = true;
        let normal = layout.last_normal.clone().unwrap_or_else(|| Bounds { width: 960.0, height: 650.0, x: 0.0, y: 0.0, valid_position: false });
        drop(layout);
        save_window_state_ex(app, state, &normal, true);
    } else {
        let mut layout = LAYOUT.lock().unwrap();
        layout.last_normal = Some(b.clone());
        layout.maximized = false;
        drop(layout);
        save_window_state_ex(app, state, &b, false);
    }
    Some(())
}

/// Enregistre l'état de fenêtre de façon différée (350 ms après le dernier déplacement/redimensionnement).
/// Évite toute écriture disque pendant le glissement ou le redimensionnement (fluide).
pub fn note_window_moved_or_resized(app: &AppHandle, state: &AppState) {
    {
        let layout = LAYOUT.lock().unwrap();
        if layout.paused || layout.live.is_some() || layout.modal.is_some() {
            return;
        }
    }
    let start_timer = {
        let mut pending = SAVE_DEBOUNCE.lock().unwrap();
        pending.last_change_ms = now_ms();
        if pending.timer_running {
            false
        } else {
            pending.timer_running = true;
            true
        }
    };
    let _ = state;
    if start_timer {
        let app_handle = app.clone();
        std::thread::spawn(move || loop {
            std::thread::sleep(std::time::Duration::from_millis(110));
            let ready = {
                let mut pending = SAVE_DEBOUNCE.lock().unwrap();
                if now_ms() - pending.last_change_ms >= 350 {
                    pending.timer_running = false;
                    true
                } else {
                    false
                }
            };
            if ready {
                if let Some(state) = app_handle.try_state::<std::sync::Arc<AppState>>() {
                    capture_window_state(&app_handle, &state);
                }
                break;
            }
        });
    }
}

/// Écrit immédiatement l'état de fenêtre (fermeture, mise à jour, sortie de l'application).
pub fn flush_window_state(app: &AppHandle, state: &AppState) {
    let _ = capture_window_state(app, state);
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
        let mut opened = false;
        if layout.live.is_none() {
            let was_maximized = window.is_maximized().unwrap_or(false);
            let original = if was_maximized {
                layout.last_normal.clone().unwrap_or_else(|| current_bounds(&window))
            } else {
                current_bounds(&window)
            };
            let original_min = *CURRENT_MIN.lock().unwrap();
            let was_resizable = window.is_resizable().unwrap_or(true);
            layout.paused = true;
            layout.live = Some(LiveState { original: original.clone(), original_min, was_resizable, was_maximized });
            if was_maximized {
                layout.maximized = true;
            } else {
                layout.last_normal = Some(original);
                layout.maximized = false;
            }
            opened = true;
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
            if opened {
                persist_last_normal(app);
            }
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
        if opened {
            persist_last_normal(app);
        }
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
            layout.maximized = live.was_maximized;
            let keep_paused = layout.modal.is_some();
            layout.paused = keep_paused;
            drop(layout);
            if live.was_maximized {
                let _ = window.maximize();
            }
            persist_last_normal(app);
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
        let mut opened = false;
        if layout.modal.is_none() {
            let was_maximized = window.is_maximized().unwrap_or(false);
            let original = if was_maximized {
                layout.last_normal.clone().unwrap_or_else(|| current_bounds(&window))
            } else {
                current_bounds(&window)
            };
            let was_resizable = window.is_resizable().unwrap_or(true);
            layout.paused = true;
            layout.modal = Some(ModalFitState { original: original.clone(), was_resizable, requests: Vec::new() });
            if layout.live.is_none() && !was_maximized {
                layout.last_normal = Some(original);
                layout.maximized = false;
            }
            opened = true;
        }
        if let Some(modal) = layout.modal.as_mut() {
            modal.requests.retain(|r| r.scope != request.scope);
            modal.requests.push(request);
        }
        let result = apply_modal_fit(app, &mut layout);
        drop(layout);
        if opened {
            persist_last_normal(app);
        }
        return result;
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
        layout.maximized = false;
    }
    layout.paused = layout.live.is_some();
    let response = json!({
        "enabled": false,
        "restoredBounds": { "x": modal.original.x, "y": modal.original.y, "width": modal.original.width, "height": modal.original.height }
    });
    drop(layout);
    persist_last_normal(app);
    response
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
