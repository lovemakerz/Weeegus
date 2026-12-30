//! Weeegus Launcher — édition Rust native (Windows + Linux).
//! Interface identique à la référence V0.4.295, moteur applicatif réécrit en Rust.
//!
//! Démarrage direct (sans splash vidéo) : la fenêtre principale s'affiche dès que le renderer est prêt.

pub mod animated_covers;
pub mod atomic;
pub mod backup;
pub mod data;
pub mod dialogs;
pub mod handlers;
pub mod launch;
pub mod media;
pub mod paths;
pub mod providers;
pub mod radio;
pub mod settings_schema;
pub mod sources;
pub mod state;
pub mod steam_shortcuts;
pub mod steamgriddb;
pub mod survival;
pub mod updates;
pub mod util;
pub mod window;

use crate::paths::StoragePaths;
use crate::state::AppState;
use crate::util::*;
use serde_json::Value;
use std::borrow::Cow;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

static MAIN_REVEALED: AtomicBool = AtomicBool::new(false);

#[cfg(target_os = "linux")]
static GST_GOOD_BUNDLE: &[u8] = include_bytes!("../native/gstreamer-good.tar.gz");

/// Greffons indispensables au bon fonctionnement des médias WebKitGTK :
/// `autodetect` fournit `autoaudiosink` (sans lui WebKitWebProcess fait un SIGABRT),
/// `matroska` démultiplexe les WebM et `vpx` décode le VP9 des covers animées.
#[cfg(target_os = "linux")]
fn gst_dir_has_required_plugins(dir: &std::path::Path) -> bool {
    ["libgstautodetect.so", "libgstmatroska.so", "libgstvpx.so"]
        .iter()
        .all(|name| dir.join(name).is_file())
}

#[cfg(target_os = "linux")]
fn extend_plugin_dirs(dirs: &mut Vec<std::path::PathBuf>, raw: &std::ffi::OsStr) {
    for part in std::env::split_paths(raw) {
        if !part.as_os_str().is_empty() && !dirs.contains(&part) {
            dirs.push(part);
        }
    }
}

/// Vrai si la variable d'environnement GStreamer contient au moins un dossier existant.
#[cfg(target_os = "linux")]
fn plugin_env_has_existing_dir(raw: &std::ffi::OsStr) -> bool {
    std::env::split_paths(raw).any(|p| !p.as_os_str().is_empty() && p.is_dir())
}

/// AppRun (AppImageKit) exporte systématiquement `GST_PLUGIN_SYSTEM_PATH(_1_0)` vers
/// `$APPDIR/usr/lib/gstreamer(-1.0)`. Si l'AppImage n'embarque pas les plugins GStreamer
/// (`bundleMediaFramework` désactivé), ces dossiers n'existent pas : GStreamer ne cherche plus
/// aucun plugin système et WebKitGTK plante en WebAudio (mode Live, radio, sons). On retire
/// ces variables uniquement lorsqu'elles ne pointent vers aucun dossier existant ; GStreamer
/// revient alors à ses chemins par défaut (plugins de l'hôte) et notre secours embarqué reste
/// disponible. Si l'AppImage embarque ses plugins (dossier existant), rien n'est modifié.
#[cfg(target_os = "linux")]
fn repair_gstreamer_system_paths() {
    for var in ["GST_PLUGIN_SYSTEM_PATH_1_0", "GST_PLUGIN_SYSTEM_PATH"] {
        let Some(raw) = std::env::var_os(var) else { continue };
        if !plugin_env_has_existing_dir(&raw) {
            std::env::remove_var(var);
        }
    }
}

#[cfg(target_os = "linux")]
fn gst_system_plugin_dirs() -> Vec<std::path::PathBuf> {
    let mut dirs: Vec<std::path::PathBuf> = Vec::new();
    // Variables versionnées ET non versionnées : GStreamer 1.0 donne la priorité à `*_1_0`,
    // qu'AppRun renseigne avec le dossier embarqué de l'AppImage.
    for var in ["GST_PLUGIN_SYSTEM_PATH_1_0", "GST_PLUGIN_PATH_1_0", "GST_PLUGIN_SYSTEM_PATH", "GST_PLUGIN_PATH"] {
        if let Some(raw) = std::env::var_os(var) {
            extend_plugin_dirs(&mut dirs, &raw);
        }
    }
    // Toujours vérifier aussi les dossiers système standard (hôte ou runtime).
    for dir in ["/usr/lib/gstreamer-1.0", "/usr/lib64/gstreamer-1.0", "/usr/local/lib/gstreamer-1.0"] {
        let path = std::path::PathBuf::from(dir);
        if !dirs.contains(&path) {
            dirs.push(path);
        }
    }
    let arch = match std::env::consts::ARCH {
        "x86_64" => Some("x86_64-linux-gnu"),
        "aarch64" => Some("aarch64-linux-gnu"),
        "arm" => Some("arm-linux-gnueabihf"),
        "x86" => Some("i386-linux-gnu"),
        _ => None,
    };
    if let Some(triple) = arch {
        let path = std::path::PathBuf::from(format!("/usr/lib/{}/gstreamer-1.0", triple));
        if !dirs.contains(&path) {
            dirs.push(path);
        }
    }
    dirs
}

#[cfg(target_os = "linux")]
fn gst_bundle_cache_base() -> std::path::PathBuf {
    if let Some(cache) = std::env::var_os("XDG_CACHE_HOME")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .filter(|p| p.is_absolute())
    {
        cache.join("weegus")
    } else if let Some(home) = std::env::var_os("HOME").filter(|v| !v.is_empty()) {
        std::path::PathBuf::from(home).join(".cache").join("weegus")
    } else {
        std::env::temp_dir().join("weegus")
    }
}

/// Si aucun dossier de greffons (local, environnement ou système) ne contient le nécessaire,
/// extrait dans le cache utilisateur le paquet `gst-plugins-good` embarqué dans le binaire.
/// Le cache est volontairement hors du dossier de données : il survit à une réinitialisation.
#[cfg(target_os = "linux")]
fn ensure_bundled_gstreamer_plugins(checked_dirs: &[std::path::PathBuf]) -> Option<std::path::PathBuf> {
    if checked_dirs.iter().any(|dir| gst_dir_has_required_plugins(dir))
        || gst_system_plugin_dirs().iter().any(|dir| gst_dir_has_required_plugins(dir))
    {
        return None;
    }
    let hash = crc32fast::hash(GST_GOOD_BUNDLE);
    let dir = gst_bundle_cache_base().join(format!("gstreamer-1.0-{:08x}", hash));
    let marker = dir.join(".weegus-bundle-complete");
    if gst_dir_has_required_plugins(&dir) && marker.is_file() {
        return Some(dir);
    }
    let parent = dir.parent()?;
    if std::fs::create_dir_all(parent).is_err() {
        return None;
    }
    let tmp = parent.join(format!(".gstreamer-1.0-{}.tmp", std::process::id()));
    let _ = std::fs::remove_dir_all(&tmp);
    let extracted = (|| -> std::io::Result<()> {
        std::fs::create_dir_all(&tmp)?;
        let decoder = flate2::read::GzDecoder::new(GST_GOOD_BUNDLE);
        let mut archive = tar::Archive::new(decoder);
        archive.unpack(&tmp)?;
        std::fs::write(
            tmp.join(".weegus-bundle-complete"),
            format!("gst-plugins-good embarqué ({} octets compressés)\n", GST_GOOD_BUNDLE.len()),
        )?;
        Ok(())
    })();
    if extracted.is_err() {
        let _ = std::fs::remove_dir_all(&tmp);
        eprintln!("[weeegus] extraction des greffons GStreamer embarqués impossible");
        return None;
    }
    if dir.exists() {
        let _ = std::fs::remove_dir_all(&dir);
    }
    if std::fs::rename(&tmp, &dir).is_err() {
        let _ = std::fs::remove_dir_all(&tmp);
        if !(gst_dir_has_required_plugins(&dir) && marker.is_file()) {
            eprintln!("[weeegus] installation des greffons GStreamer embarqués impossible : {}", dir.display());
            return None;
        }
    }
    if gst_dir_has_required_plugins(&dir) {
        eprintln!("[weeegus] greffons GStreamer embarqués extraits : {}", dir.display());
        Some(dir)
    } else {
        None
    }
}

/// Dans un AppImage, AppRun exporte les plugins GStreamer vers `/tmp/.mount_XXXX/usr/lib/gstreamer-1.0`,
/// chemin qui change à chaque lancement : le registre GStreamer est alors reconstruit à chaque fois,
/// ce qui gèle l'interface ~2 s au premier média (Live, sons Easter Egg, radio…). On copie une fois
/// les plugins embarqués dans un dossier de cache stable (signature par version/hash) et on redirige
/// les variables GStreamer + un registre dédié à Weeegus vers ce dossier stable.
#[cfg(target_os = "linux")]
fn gst_tree_signature(dir: &std::path::Path) -> u32 {
    let mut entries: Vec<(String, u64)> = Vec::new();
    if let Ok(rd) = std::fs::read_dir(dir) {
        for entry in rd.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    entries.push((name.to_string(), std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0)));
                }
            }
        }
    }
    entries.sort();
    let mut input = String::from(env!("CARGO_PKG_VERSION"));
    for (name, size) in entries {
        input.push_str(&format!("|{}:{}", name, size));
    }
    crc32fast::hash(input.as_bytes())
}

#[cfg(target_os = "linux")]
fn copy_file_if_missing(source: &std::path::Path, dest: &std::path::Path) -> bool {
    if dest.is_file() {
        return true;
    }
    if std::fs::copy(source, dest).is_ok() {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(dest, std::fs::Permissions::from_mode(0o755));
        true
    } else {
        false
    }
}

#[cfg(target_os = "linux")]
fn stabilize_appimage_gstreamer_plugins() -> Option<std::path::PathBuf> {
    let appdir = std::env::var_os("APPDIR").map(std::path::PathBuf::from)?;
    let is_appimage = std::env::var_os("APPIMAGE").map(|v| !v.is_empty()).unwrap_or(false) || appdir.is_dir();
    if !is_appimage {
        return None;
    }
    let source = std::env::var_os("GST_PLUGIN_SYSTEM_PATH_1_0")
        .and_then(|raw| std::env::split_paths(&raw).find(|p| p.is_dir() && p.starts_with(&appdir)))
        .or_else(|| {
            let candidate = appdir.join("usr").join("lib").join("gstreamer-1.0");
            if candidate.is_dir() { Some(candidate) } else { None }
        })?;
    if !source.starts_with(&appdir) {
        return None;
    }
    let signature = gst_tree_signature(&source);
    let cache_base = gst_bundle_cache_base();
    let stable = cache_base.join(format!("gstreamer-1.0-appimage-{:08x}", signature));
    let marker = stable.join(".weegus-appimage-plugins");
    if !marker.is_file() {
        let _ = std::fs::create_dir_all(&cache_base);
        let tmp = cache_base.join(format!(".gstreamer-1.0-appimage-{}.tmp", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        if std::fs::create_dir_all(&tmp).is_ok() {
            let mut copied = 0usize;
            if let Ok(rd) = std::fs::read_dir(&source) {
                for entry in rd.flatten() {
                    let path = entry.path();
                    if path.is_file() {
                        if let Some(name) = path.file_name() {
                            if std::fs::copy(&path, tmp.join(name)).is_ok() {
                                copied += 1;
                            }
                        }
                    }
                }
            }
            if copied > 0 {
                let _ = std::fs::write(tmp.join(".weegus-appimage-plugins"), format!("{}\n", signature));
                if stable.exists() {
                    let _ = std::fs::remove_dir_all(&stable);
                }
                if std::fs::rename(&tmp, &stable).is_err() {
                    let _ = std::fs::remove_dir_all(&tmp);
                }
            } else {
                let _ = std::fs::remove_dir_all(&tmp);
            }
        }
    }
    if !marker.is_file() {
        return None;
    }
    // Scanner GStreamer + helper PTP : copiés dans le dossier stable pour des chemins constants.
    if let Ok(scanner) = std::env::var("GST_PLUGIN_SCANNER_1_0") {
        let src = std::path::PathBuf::from(&scanner);
        if src.starts_with(&appdir) && src.is_file() {
            if let Some(name) = src.file_name() {
                let dst = stable.join(name);
                if copy_file_if_missing(&src, &dst) {
                    std::env::set_var("GST_PLUGIN_SCANNER_1_0", &dst);
                }
            }
        }
    }
    if let Ok(helper) = std::env::var("GST_PTP_HELPER_1_0") {
        let src = std::path::PathBuf::from(&helper);
        if src.starts_with(&appdir) && src.is_file() {
            if let Some(name) = src.file_name() {
                let dst = stable.join(name);
                if copy_file_if_missing(&src, &dst) {
                    std::env::set_var("GST_PTP_HELPER_1_0", &dst);
                }
            }
        }
    }
    let stable_text = stable.to_string_lossy().to_string();
    std::env::set_var("GST_PLUGIN_SYSTEM_PATH_1_0", &stable_text);
    std::env::set_var("GST_PLUGIN_SYSTEM_PATH", &stable_text);
    std::env::set_var("GST_PLUGIN_PATH_1_0", &stable_text);
    std::env::set_var("GST_PLUGIN_PATH", &stable_text);
    Some(stable)
}

/// Registre GStreamer dédié à Weeegus (chemin stable, indépendant du cache système).
#[cfg(target_os = "linux")]
fn configure_gstreamer_registry() -> std::path::PathBuf {
    let base = gst_bundle_cache_base();
    let _ = std::fs::create_dir_all(&base);
    let registry = base.join(format!("gstreamer-registry-{}.bin", std::env::consts::ARCH));
    std::env::set_var("GST_REGISTRY", &registry);
    registry
}

/// Processus enfant : initialise GStreamer (donc construit/actualise le registre) en arrière-plan
/// pendant le démarrage de l'interface, pour que le premier média ne gèle pas l'application.
#[cfg(target_os = "linux")]
pub fn gstreamer_prewarm_process() {
    use std::ffi::{c_char, c_int, CString};
    type GstInit = unsafe extern "C" fn(*mut c_int, *mut *mut *mut c_char);
    unsafe {
        let Ok(soname) = CString::new("libgstreamer-1.0.so.0") else { return };
        let handle = libc::dlopen(soname.as_ptr(), libc::RTLD_NOW | libc::RTLD_GLOBAL);
        if handle.is_null() {
            return;
        }
        let symbol = libc::dlsym(handle, b"gst_init\0".as_ptr() as *const c_char);
        if !symbol.is_null() {
            let init: GstInit = std::mem::transmute(symbol);
            init(std::ptr::null_mut(), std::ptr::null_mut());
        }
        // Pas de dlclose : le processus se termine immédiatement après.
    }
}

#[cfg(not(target_os = "linux"))]
pub fn gstreamer_prewarm_process() {}

#[cfg(target_os = "linux")]
fn spawn_gstreamer_prewarm() {
    if std::env::args().any(|a| a == "--weeegus-gst-prewarm") {
        return;
    }
    let Ok(exe) = std::env::current_exe() else { return };
    let Ok(mut child) = std::process::Command::new(exe)
        .arg("--weeegus-gst-prewarm")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn() else { return };
    // Rejeter le processus enfant dès sa sortie (sinon il reste zombie jusqu'à la fermeture).
    std::thread::spawn(move || {
        let _ = child.wait();
    });
}

#[cfg(target_os = "linux")]
static LINUX_APP_ID: OnceLock<String> = OnceLock::new();

/// Vrai si une ligne `Exec=`/`TryExec=` du fichier `.desktop` référence la cible lancée
/// (AppImage via `$APPIMAGE`, ou binaire courant).
#[cfg(target_os = "linux")]
fn desktop_exec_matches(content: &str, target: &str, canonical: Option<&str>) -> bool {
    if target.trim().is_empty() {
        return false;
    }
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('#') {
            continue;
        }
        let Some(rest) = trimmed.strip_prefix("Exec=").or_else(|| trimmed.strip_prefix("TryExec=")) else {
            continue;
        };
        let value = rest.trim();
        for candidate in [Some(target), canonical].into_iter().flatten() {
            if !candidate.trim().is_empty() && value.contains(candidate) {
                return true;
            }
        }
    }
    false
}

/// Réécrit (ou ajoute) `StartupWMClass=` dans un fichier `.desktop`.
#[cfg(target_os = "linux")]
fn rewrite_desktop_startup_wm_class(content: &str, id: &str) -> String {
    let line = format!("StartupWMClass={}", id);
    let mut out: Vec<String> = Vec::new();
    let mut replaced = false;
    for existing in content.lines() {
        if existing.trim_start().starts_with("StartupWMClass=") {
            if !replaced {
                out.push(line.clone());
                replaced = true;
            }
        } else {
            out.push(existing.to_string());
        }
    }
    if !replaced {
        out.push(line);
    }
    let mut result = out.join("\n");
    result.push('\n');
    result
}

#[cfg(target_os = "linux")]
fn user_applications_dir() -> Option<std::path::PathBuf> {
    let data_home = std::env::var_os("XDG_DATA_HOME")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")))?;
    Some(data_home.join("applications"))
}

/// Retrouve le fichier `.desktop` correspondant au lancement courant et son identifiant
/// (nom de fichier sans `.desktop`) : c'est cet identifiant que KDE Wayland attend comme
/// `app_id` pour rattacher la fenêtre à l'icône épinglée.
#[cfg(target_os = "linux")]
fn resolve_linux_desktop_entry() -> Option<(String, std::path::PathBuf)> {
    let raw_target = std::env::var_os("APPIMAGE")
        .filter(|v| !v.is_empty())
        .map(std::path::PathBuf::from)
        .or_else(|| std::env::current_exe().ok())?;
    let raw_str = raw_target.to_string_lossy().to_string();
    let canonical = std::fs::canonicalize(&raw_target).ok();
    let canonical_str = canonical.as_ref().map(|p| p.to_string_lossy().to_string());

    // 1) Lancement depuis un menu/icône : GLib/KDE fournit le fichier .desktop exact.
    if let Some(path) = std::env::var_os("GIO_LAUNCHED_DESKTOP_FILE")
        .map(std::path::PathBuf::from)
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("desktop"))
    {
        if let Some(stem) = path.file_stem().and_then(|s| s.to_str()).map(str::trim).filter(|s| !s.is_empty()) {
            return Some((stem.to_string(), path));
        }
    }

    // 2) Sinon, retrouver l'entrée installée qui référence l'AppImage ou le binaire courant.
    let mut dirs: Vec<std::path::PathBuf> = Vec::new();
    if let Some(user) = user_applications_dir() {
        dirs.push(user);
    }
    let data_dirs = std::env::var("XDG_DATA_DIRS").unwrap_or_else(|_| "/usr/local/share:/usr/share".into());
    for dir in data_dirs.split(':').filter(|d| !d.is_empty()) {
        let candidate = std::path::PathBuf::from(dir).join("applications");
        if !dirs.contains(&candidate) {
            dirs.push(candidate);
        }
    }
    let preferred_stem = raw_target.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let mut best: Option<(i32, String, std::path::PathBuf)> = None;
    for (dir_idx, dir) in dirs.iter().enumerate() {
        let Ok(entries) = std::fs::read_dir(dir) else { continue };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("desktop") {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()).map(|s| s.trim().to_string()) else {
                continue;
            };
            if stem.is_empty() {
                continue;
            }
            let Ok(content) = std::fs::read_to_string(&path) else { continue };
            if !desktop_exec_matches(&content, &raw_str, canonical_str.as_deref()) {
                continue;
            }
            let score = if stem == preferred_stem { 0 } else if stem == "weeegus" { 1 } else { 2 };
            let rank = score * 100 + dir_idx as i32;
            if best.as_ref().map(|(r, _, _)| rank < *r).unwrap_or(true) {
                best = Some((rank, stem, path));
            }
        }
    }
    best.map(|(_, stem, path)| (stem, path))
}

/// Met à jour `StartupWMClass` dans l'entrée utilisateur (X11 + GNOME/KDE) pour qu'elle
/// corresponde au nouvel `app_id`/`WM_CLASS`.
#[cfg(target_os = "linux")]
fn update_linux_desktop_startup_wm_class(path: &std::path::Path, id: &str) {
    let Some(apps_dir) = user_applications_dir() else { return };
    if !path.starts_with(&apps_dir) {
        return;
    }
    let Ok(content) = std::fs::read_to_string(path) else { return };
    let updated = rewrite_desktop_startup_wm_class(&content, id);
    if updated == content {
        return;
    }
    let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else { return };
    let tmp = path.with_file_name(format!(".{}.tmp-{}", file_name, std::process::id()));
    if std::fs::write(&tmp, updated).is_ok() {
        if let Ok(meta) = std::fs::metadata(path) {
            let _ = std::fs::set_permissions(&tmp, meta.permissions());
        }
        if std::fs::rename(&tmp, path).is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
    }
}

#[cfg(target_os = "linux")]
static LINUX_REFRESH_MHZ: AtomicU64 = AtomicU64::new(0);

#[cfg(target_os = "linux")]
fn vblank_refresh_file_path() -> std::path::PathBuf {
    if let Some(custom) = std::env::var_os("WEEGUS_VBLANK_REFRESH_FILE").filter(|v| !v.is_empty()) {
        return std::path::PathBuf::from(custom);
    }
    gst_bundle_cache_base().join("vblank-refresh.hz")
}

#[cfg(target_os = "linux")]
fn write_vblank_refresh_file(mhz: i32) {
    let path = vblank_refresh_file_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let tmp = path.with_extension(format!("hz.tmp-{}", std::process::id()));
    if std::fs::write(&tmp, format!("{}\n", mhz)).is_ok()
        && std::fs::rename(&tmp, &path).is_err()
    {
        let _ = std::fs::remove_file(&tmp);
    }
}

/// Met à jour la fréquence du moniteur contenant réellement la fenêtre (Wayland/X11 :
/// 144 Hz ↔ 240 Hz sur écrans multiples). Le processus WebKit lit la même valeur via
/// le fichier `vblank-refresh.hz`, car il hérite de `LD_PRELOAD` mais pas de nos variables.
#[cfg(target_os = "linux")]
fn apply_linux_refresh_rate(window: &tauri::WebviewWindow) {
    if std::env::var("WEEGUS_VBLANK_HZ").ok().map(|v| !v.trim().is_empty()).unwrap_or(false) {
        return;
    }
    use gtk::prelude::*;
    let Ok(gtk_window) = window.gtk_window() else { return };
    let Some(gdk_window) = gtk_window.window() else { return };
    let display = gdk_window.display();
    // Certains moniteurs GDK (Wayland) renvoient -1 pour l'écran « principal » : on essaie
    // le moniteur de la fenêtre, puis l'écran principal, puis le moniteur 0.
    let candidates = [
        display.monitor_at_window(&gdk_window),
        display.primary_monitor(),
        display.monitor(0),
    ];
    let Some(mhz) = candidates.into_iter().flatten().map(|monitor| monitor.refresh_rate())
        .find(|mhz| (10_000..=1_000_000).contains(mhz)) else { return };
    // Fichier en milli-Hz entiers : lisible sans ambiguïté de locale par le shim C.
    // Les deux processus (principal et WebKit) relisent ce fichier périodiquement.
    if LINUX_REFRESH_MHZ.swap(mhz as u64, Ordering::SeqCst) == mhz as u64 {
        return;
    }
    write_vblank_refresh_file(mhz);
}

/// Prépare l'environnement avant l'initialisation de GTK/WebKit.
/// Sous Linux :
/// - ajoute les greffons GStreamer installés localement (runtime/gstreamer-1.0) au chemin
///   de GStreamer, ce qui répare le son (radio, Easter Egg, vidéos) sans droits administrateur ;
/// - laisse le renderer DMA-BUF de WebKitGTK actif par défaut (accélération GPU : 60 i/s).
///   En cas de fenêtre noire ou d'artefacts avec un ancien pilote, définir
///   WEEGUS_DISABLE_DMABUF=1 pour revenir au rendu logiciel (plus lent).
pub fn prepare_environment() {
    #[cfg(target_os = "linux")]
    {
        // Identité de l'application pour KDE/GNOME : reprend l'identifiant du .desktop qui a
        // lancé Weeegus (ex. « weeegus_launcher » pour une AppImage intégrée) afin que la
        // fenêtre Wayland/X11 soit rattachée à l'icône épinglée (pas de second icône).
        if let Some((app_id, desktop_path)) = resolve_linux_desktop_entry() {
            let _ = gtk::glib::set_prgname(Some(app_id.as_str()));
            update_linux_desktop_startup_wm_class(&desktop_path, &app_id);
            let _ = LINUX_APP_ID.set(app_id);
        }
        // Fréquence vblank partagée avec le processus WebKit (fichier sans ancienne valeur).
        if std::env::var_os("WEEGUS_VBLANK_REFRESH_FILE").is_none() {
            let refresh_file = gst_bundle_cache_base().join("vblank-refresh.hz");
            let _ = std::fs::remove_file(&refresh_file);
            std::env::set_var("WEEGUS_VBLANK_REFRESH_FILE", refresh_file);
        }
        // À faire avant toute initialisation GStreamer/WebKit : corrige l'environnement AppRun.
        repair_gstreamer_system_paths();
        configure_gstreamer_registry();
        // AppImage : chemins de plugins stables (sinon registre reconstruit à chaque lancement).
        stabilize_appimage_gstreamer_plugins();
        let paths = StoragePaths::resolve();
        let mut plugin_dirs: Vec<std::path::PathBuf> = Vec::new();
        let portable_plugins = paths.portable_root.join("runtime").join("gstreamer-1.0");
        if portable_plugins.is_dir() {
            plugin_dirs.push(portable_plugins);
        }
        if let Some(data_home) = std::env::var_os("XDG_DATA_HOME").map(std::path::PathBuf::from)
            .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")))
        {
            let user_plugins = data_home.join("Weeegus").join("runtime").join("gstreamer-1.0");
            if user_plugins.is_dir() && !plugin_dirs.contains(&user_plugins) {
                plugin_dirs.push(user_plugins);
            }
        }
        // V0.5.13 — Filet de sécurité : si les greffons locaux ont disparu (réinitialisation
        // des données, dossier runtime supprimé…) et que le système n'a pas gst-plugins-good,
        // WebKitGTK plante en SIGABRT dès qu'une cover animée ou un son démarre
        // (`GStreamer element autoaudiosink not found`). On vérifie donc aussi les dossiers
        // déjà présents dans l'environnement, puis on extrait si besoin le paquet embarqué.
        let mut checked_dirs: Vec<std::path::PathBuf> = plugin_dirs.clone();
        for var in ["GST_PLUGIN_PATH", "GST_PLUGIN_PATH_1_0"] {
            if let Some(existing) = std::env::var_os(var) {
                for part in std::env::split_paths(&existing) {
                    if !part.as_os_str().is_empty() && !checked_dirs.contains(&part) {
                        checked_dirs.push(part);
                    }
                }
            }
        }
        if let Some(fallback) = ensure_bundled_gstreamer_plugins(&checked_dirs) {
            plugin_dirs.insert(0, fallback);
        }
        if !plugin_dirs.is_empty() {
            let mut entries: Vec<String> = plugin_dirs.iter().map(|d| d.to_string_lossy().to_string()).collect();
            // GStreamer 1.0 donne la priorité aux variables versionnées (`*_1_0`) : AppRun
            // d'AppImage exporte GST_PLUGIN_PATH_1_0 vers les plugins embarqués. On fusionne
            // donc les deux variables et on réécrit les deux pour que WebKitWebProcess voie
            // à la fois les plugins embarqués dans l'AppImage et ceux extraits (secours).
            for var in ["GST_PLUGIN_PATH", "GST_PLUGIN_PATH_1_0"] {
                if let Some(existing) = std::env::var_os(var) {
                    for part in std::env::split_paths(&existing) {
                        let text = part.to_string_lossy().to_string();
                        if !text.is_empty() && !entries.contains(&text) {
                            entries.push(text);
                        }
                    }
                }
            }
            let joined = entries.join(":");
            std::env::set_var("GST_PLUGIN_PATH", &joined);
            std::env::set_var("GST_PLUGIN_PATH_1_0", &joined);
        }

        // WebKitGTK : le renderer DMA-BUF est très rapide (60 i/s) mais rend une page noire
        // lorsqu'on force X11/XWayland. On le laisse actif sur Wayland (session normale) et on
        // le désactive automatiquement sur X11. WEEGUS_ENABLE_DMABUF=1 / WEEGUS_DISABLE_DMABUF=1
        // permettent de forcer l'un ou l'autre.
        let explicit_disable = std::env::var("WEEGUS_DISABLE_DMABUF")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        let explicit_enable = std::env::var("WEEGUS_ENABLE_DMABUF")
            .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
            .unwrap_or(false);
        let wayland_display = std::env::var("WAYLAND_DISPLAY").map(|v| !v.trim().is_empty()).unwrap_or(false);
        let gdk_backend = std::env::var("GDK_BACKEND").unwrap_or_default().to_lowercase();
        let session_type = std::env::var("XDG_SESSION_TYPE").unwrap_or_default().to_lowercase();
        let using_x11 = gdk_backend == "x11" || session_type == "x11" || !wayland_display;
        let disable_dmabuf = explicit_disable || (using_x11 && !explicit_enable);
        if disable_dmabuf {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
}

fn install_panic_logger(logs_dir: std::path::PathBuf) {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let payload = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "panic".to_string()
        };
        let location = info.location().map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column())).unwrap_or_default();
        let line = format!("[{}] [panic] {} ({})\n", now_iso(), payload, location);
        eprintln!("[weeegus] {}", line.trim());
        use std::io::Write;
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(logs_dir.join("weeegus.log")) {
            let _ = f.write_all(line.as_bytes());
        }
        default_hook(info);
    }));
}

#[tauri::command]
async fn weegus_ipc(app: AppHandle, state: tauri::State<'_, Arc<AppState>>, channel: String, args: Vec<Value>) -> Result<Value, String> {
    handlers::handle_ipc(app, state.inner().clone(), channel, args).await
}

fn show_main_window(app: &AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        if !main.is_visible().unwrap_or(false) {
            let _ = main.show();
        }
        if window::take_startup_maximize() {
            let _ = main.maximize();
        }
        let _ = main.set_focus();
        #[cfg(target_os = "linux")]
        apply_linux_refresh_rate(&main);
    }
    MAIN_REVEALED.store(true, Ordering::SeqCst);
}

/// Appelé quand le renderer principal est prêt : affiche la fenêtre (démarrage direct sans splash).
pub fn release_splash_if_needed(app: &AppHandle) {
    if !MAIN_REVEALED.load(Ordering::SeqCst) {
        show_main_window(app);
    }
}

/// V0.5.9 — Débride le rendu WebKitGTK au-delà de 60 i/s (écrans 120 Hz et plus).
/// La préférence `PreferPageRenderingUpdatesNear60FPSEnabled` est active par défaut
/// dans WebKitGTK et plafonne requestAnimationFrame à ~60 Hz même sur un écran 120 Hz.
/// Les symboles WebKitFeature (API 2.42+) sont résolus dynamiquement pour rester
/// compatible avec une version plus ancienne de WebKitGTK.
/// WEEGUS_KEEP_60FPS_CAP=1 permet de conserver l'ancien plafond (dépannage).
#[cfg(target_os = "linux")]
unsafe fn tune_webkit_for_high_refresh(settings: &webkit2gtk::Settings) -> bool {
    use webkit2gtk::glib::translate::ToGlibPtr;
    type CStrPtr = *const std::os::raw::c_char;
    unsafe fn load_sym<T>(name: &[u8]) -> Option<T> {
        let raw = libc::dlsym(libc::RTLD_DEFAULT, name.as_ptr() as *const std::os::raw::c_char);
        if raw.is_null() { None } else { Some(std::mem::transmute_copy(&raw)) }
    }
    let keep_cap = std::env::var("WEEGUS_KEEP_60FPS_CAP")
        .map(|v| v == "1" || v.eq_ignore_ascii_case("true"))
        .unwrap_or(false);
    if keep_cap {
        return false;
    }
    let Some(get_all) = load_sym::<unsafe extern "C" fn() -> *mut std::ffi::c_void>(b"webkit_settings_get_all_features\0") else {
        eprintln!("[weeegus] WebKitGTK : API WebKitFeature indisponible (version antérieure à 2.42)");
        return false;
    };
    let Some(list_len) = load_sym::<unsafe extern "C" fn(*mut std::ffi::c_void) -> usize>(b"webkit_feature_list_get_length\0") else { return false; };
    let Some(list_get) = load_sym::<unsafe extern "C" fn(*mut std::ffi::c_void, usize) -> *mut std::ffi::c_void>(b"webkit_feature_list_get\0") else { return false; };
    let Some(list_unref) = load_sym::<unsafe extern "C" fn(*mut std::ffi::c_void)>(b"webkit_feature_list_unref\0") else { return false; };
    let Some(get_identifier) = load_sym::<unsafe extern "C" fn(*mut std::ffi::c_void) -> CStrPtr>(b"webkit_feature_get_identifier\0") else { return false; };
    let Some(get_enabled) = load_sym::<unsafe extern "C" fn(*mut std::ffi::c_void, *mut std::ffi::c_void) -> i32>(b"webkit_settings_get_feature_enabled\0") else { return false; };
    let Some(set_enabled) = load_sym::<unsafe extern "C" fn(*mut std::ffi::c_void, *mut std::ffi::c_void, i32)>(b"webkit_settings_set_feature_enabled\0") else { return false; };

    let raw = <webkit2gtk::Settings as ToGlibPtr<'_, *mut webkit2gtk::ffi::WebKitSettings>>::to_glib_none(settings).0 as *mut std::ffi::c_void;
    let list = get_all();
    if list.is_null() {
        return false;
    }
    let len = list_len(list);
    let mut changed = false;
    let mut found = false;
    for i in 0..len {
        let feature = list_get(list, i);
        if feature.is_null() {
            continue;
        }
        let id = get_identifier(feature);
        if id.is_null() {
            continue;
        }
        let name = std::ffi::CStr::from_ptr(id).to_string_lossy();
        if name == "PreferPageRenderingUpdatesNear60FPSEnabled" || name == "PreferPageRenderingUpdatesNear60FPS" {
            found = true;
            if get_enabled(raw, feature) != 0 {
                set_enabled(raw, feature, 0);
                changed = true;
                eprintln!("[weeegus] WebKitGTK : plafond 60 i/s désactivé ({})", name);
            } else {
                eprintln!("[weeegus] WebKitGTK : plafond 60 i/s déjà désactivé ({})", name);
            }
            break;
        }
    }
    if !found {
        eprintln!("[weeegus] WebKitGTK : préférence de plafond 60 i/s introuvable");
    }
    list_unref(list);
    changed
}

fn create_main_window(app: &AppHandle, state: &Arc<AppState>) {
    let window_state = window::load_window_state(app, state);
    let width = get_f64(&window_state, "width").unwrap_or(960.0);
    let height = get_f64(&window_state, "height").unwrap_or(650.0);
    let x = window_state.get("x").and_then(js_number);
    let y = window_state.get("y").and_then(js_number);
    window::prime_layout_from_state(&window_state);

    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("src/renderer/index.html".into()))
        .title("Weeegus Launcher")
        .inner_size(width, height)
        .min_inner_size(900.0, 560.0)
        .decorations(false)
        .resizable(true)
        .visible(false)
        // Fenêtre native transparente : permet les coins arrondis peints en CSS
        // (le fond du thème est découpé par border-radius/clip-path sur body).
        .transparent(true);
    if let (Some(x), Some(y)) = (x, y) {
        builder = builder.position(x, y);
    } else {
        builder = builder.center();
    }
    if std::env::var("WEEGUS_DEBUG").map(|v| v == "1").unwrap_or(false) {
        builder = builder.on_page_load(|_webview, payload| {
            eprintln!("[weeegus] page {:?} {}", payload.event(), payload.url());
            if format!("{:?}", payload.event()).contains("Finished") && std::env::var("WEEGUS_UI_PROBE").map(|v| v == "1").unwrap_or(false) {
                // Sonde de développement : vérifications automatisées côté interface (jamais active par défaut).
                if let Ok(script) = std::env::var("WEEGUS_UI_PROBE_SCRIPT") {
                    let wv = _webview.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(Duration::from_millis(3500));
                        let wrapped = format!(
                            "try {{ (function(){{ {} }})(); }} catch (e) {{ window.__TAURI_INTERNALS__.invoke('weegus_ipc', {{ channel: 'weegus:diagnostics:report', args: [{{ level: 'fatal', source: 'probe', message: 'ERR ' + (e && e.stack || e) }}] }}); }}",
                            script
                        );
                        let _ = wv.eval(&wrapped);
                    });
                }
            }
        });
    }

    #[cfg(target_os = "linux")]
    if let Some(app_id) = LINUX_APP_ID.get() {
        // GTK est initialisé ici : aligne aussi le WM_CLASS X11 sur l'identifiant .desktop.
        gtk::gdk::set_program_class(app_id);
    }
    let main = match builder.build() {
        Ok(w) => w,
        Err(e) => {
            eprintln!("Création de la fenêtre principale impossible : {}", e);
            return;
        }
    };
    let _ = main.set_theme(Some(tauri::Theme::Dark));
    if window_state.get("maximized").and_then(|v| v.as_bool()).unwrap_or(false) {
        window::request_startup_maximize();
    }
    #[cfg(target_os = "linux")]
    {
        apply_linux_refresh_rate(&main);
        // Wayland ne signale pas toujours le déplacement entre deux écrans : on vérifie
        // périodiquement le moniteur de la fenêtre (coût négligeable, 2,5 fois/s).
        let app_for_refresh = app.clone();
        gtk::glib::timeout_add_local(Duration::from_millis(400), move || {
            if let Some(window) = app_for_refresh.get_webview_window("main") {
                apply_linux_refresh_rate(&window);
            }
            gtk::glib::ControlFlow::Continue
        });
    }

    // WebKitGTK : autorise la lecture audio sans geste utilisateur (reprise de la radio au démarrage)
    #[cfg(target_os = "linux")]
    {
        let _ = main.with_webview(|webview| {
            use webkit2gtk::WebViewExt;
            use webkit2gtk::SettingsExt;
            let wk = webview.inner();
            // Correctif 120 Hz : installe l'horloge de frames GTK3 à la fréquence réelle
            // de l'écran (le correctif C préchargé expose cette fonction).
            unsafe {
                let symbol = libc::dlsym(
                    libc::RTLD_DEFAULT,
                    b"weeegus_install_frame_clock_fix\0".as_ptr() as *const libc::c_char,
                );
                if !symbol.is_null() {
                    let install: extern "C" fn(*mut std::ffi::c_void) = std::mem::transmute(symbol);
                    let widget_ptr = <webkit2gtk::WebView as webkit2gtk::glib::translate::ToGlibPtr<'_, *mut webkit2gtk::ffi::WebKitWebView>>::to_glib_none(&wk).0;
                    install(widget_ptr as *mut std::ffi::c_void);
                }
            }
            if let Some(settings) = wk.settings() {
                settings.set_media_playback_requires_user_gesture(false);
                settings.set_enable_developer_extras(cfg!(debug_assertions));
                // Les préférences de fonctionnalité (WebKitFeature) ne sont pas propagées
                // automatiquement à la page : on applique le réglage une fois la page créée,
                // puis on force WebKitGTK à transmettre le WebPreferences mis à jour.
                let wk_high_refresh = wk.clone();
                let settings_high_refresh = settings.clone();
                webkit2gtk::glib::timeout_add_local_once(std::time::Duration::from_millis(1100), move || {
                    if unsafe { tune_webkit_for_high_refresh(&settings_high_refresh) } {
                        // webkit_web_view_set_settings ignore le même objet : on bascule
                        // brièvement sur un objet temporaire pour forcer la mise à jour.
                        let temporary = webkit2gtk::Settings::new();
                        wk_high_refresh.set_settings(&temporary);
                        wk_high_refresh.set_settings(&settings_high_refresh);
                        eprintln!("[weeegus] WebKitGTK : plafond 60 i/s retiré de la page");
                    }
                });
            }
        });
    }

    // Événements de fenêtre : focus/blur (radio + suivi de jeu), déplacement/redimensionnement, fermeture.
    let app_for_events = app.clone();
    let state_for_events = state.clone();
    main.on_window_event(move |event| {
        let app = &app_for_events;
        let state = &state_for_events;
        match event {
            tauri::WindowEvent::Focused(focused) => {
                let active_session: Option<String> = {
                    let mut tracking = state.tracking.lock().unwrap();
                    tracking.window_focused = *focused;
                    if *focused {
                        if tracking.app_focus_lost_since_game {
                            tracking.app_focus_lost_since_game = false;
                            tracking.active.as_ref().map(|a| a.session_id.clone())
                        } else {
                            None
                        }
                    } else {
                        tracking.app_focus_lost_since_game = true;
                        tracking.active.as_ref().map(|a| a.session_id.clone())
                    }
                };
                if let Some(session_id) = active_session {
                    if *focused {
                        state::emit_radio(app, "app-focus", serde_json::json!({ "sessionId": session_id, "temporary": true }));
                    } else {
                        state::emit_radio(app, "game-foreground", serde_json::json!({ "sessionId": session_id }));
                    }
                }
            }
            tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
                window::note_window_moved_or_resized(app, state);
            }
            tauri::WindowEvent::CloseRequested { .. } => {
                handlers::flush_window_state(app);
            }
            tauri::WindowEvent::Destroyed => {
                let app2 = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(120));
                    app2.exit(0);
                });
            }
            _ => {}
        }
    });

    // Filet de sécurité : si le renderer n'appelle jamais rendererReady, on révèle quand même la fenêtre.
    let app_fallback = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(900));
        if !MAIN_REVEALED.load(Ordering::SeqCst) {
            let app2 = app_fallback.clone();
            let _ = app_fallback.run_on_main_thread(move || show_main_window(&app2));
        }
    });
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ByteRange {
    /// En-tête absent, invalide ou multi-plages : répondre tout le fichier en 200.
    Full,
    /// Plage inclusive [start, end] (end inclus).
    Partial(u64, u64),
    /// Plage hors limites : répondre 416.
    Unsatisfiable,
}

/// Analyse un en-tête HTTP `Range` (RFC 7233) pour un fichier de `total` octets.
/// Les plages multiples sont volontairement ignorées (réponse 200 complète), ce que
/// permet la spécification et ce que GStreamer/WebKitGTK n'utilise jamais pour une vidéo.
fn parse_http_range(header: &str, total: u64) -> ByteRange {
    let raw = header.trim();
    let Some(spec) = raw.strip_prefix("bytes=") else {
        return ByteRange::Full;
    };
    if spec.contains(',') {
        return ByteRange::Full;
    }
    let spec = spec.trim();
    let Some((start_part, end_part)) = spec.split_once('-') else {
        return ByteRange::Full;
    };
    let start_part = start_part.trim();
    let end_part = end_part.trim();
    if total == 0 {
        return ByteRange::Unsatisfiable;
    }
    if start_part.is_empty() {
        // Suffixe : bytes=-N (les N derniers octets).
        let Ok(suffix) = end_part.parse::<u64>() else {
            return ByteRange::Full;
        };
        if suffix == 0 {
            return ByteRange::Unsatisfiable;
        }
        let start = total.saturating_sub(suffix);
        return ByteRange::Partial(start, total - 1);
    }
    let Ok(start) = start_part.parse::<u64>() else {
        return ByteRange::Full;
    };
    if start >= total {
        return ByteRange::Unsatisfiable;
    }
    let end = if end_part.is_empty() {
        total - 1
    } else {
        let Ok(parsed_end) = end_part.parse::<u64>() else {
            return ByteRange::Full;
        };
        if parsed_end < start {
            return ByteRange::Unsatisfiable;
        }
        parsed_end.min(total - 1)
    };
    ByteRange::Partial(start, end)
}

fn read_file_slice(path: &std::path::Path, start: u64, len: u64) -> std::io::Result<Vec<u8>> {
    use std::io::{Read, Seek, SeekFrom};
    let mut file = std::fs::File::open(path)?;
    file.seek(SeekFrom::Start(start))?;
    let mut buffer = Vec::with_capacity(len.min(16 * 1024 * 1024) as usize);
    file.take(len).read_to_end(&mut buffer)?;
    Ok(buffer)
}

fn media_protocol_handler(paths: StoragePaths) -> impl Fn(tauri::UriSchemeContext<'_, tauri::Wry>, tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Cow<'static, [u8]>> + Send + Sync + 'static {
    move |_ctx, request| {
        let uri = request.uri().clone();
        let raw_path = uri.path().to_string();
        let method = request.method().as_str().to_ascii_uppercase();
        let range_header = request
            .headers()
            .get(tauri::http::header::RANGE)
            .and_then(|value| value.to_str().ok())
            .map(|value| value.to_string());
        // Linux/macOS : weegus-media://local/<enc> → path = "/<enc>"
        // Windows : http://weegus-media.localhost/local/<enc> → path = "/local/<enc>"
        let mut path_part = raw_path.trim_start_matches('/').to_string();
        if let Some(rest) = path_part.strip_prefix("local/") {
            path_part = rest.to_string();
        }
        let decoded = percent_encoding::percent_decode_str(&path_part).decode_utf8_lossy().to_string();
        let not_found = || -> tauri::http::Response<Cow<'static, [u8]>> {
            tauri::http::Response::builder()
                .status(404)
                .header("content-type", "text/plain; charset=utf-8")
                .header("access-control-allow-origin", "*")
                .body(Cow::Borrowed("Média Weeegus introuvable ou non autorisé.".as_bytes()))
                .unwrap()
        };
        let Some(resolved) = media::resolve_allowed_local_media(&paths, &decoded) else {
            return not_found();
        };
        let Ok(metadata) = std::fs::metadata(&resolved) else {
            return not_found();
        };
        let total = metadata.len();
        let mtime = metadata.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
        let mime = mime_guess::from_path(&resolved).first_raw().unwrap_or("application/octet-stream").to_string();
        let etag = format!("\"weegus-{}-{}\"", total, mtime);

        let (status, start, len) = match range_header.as_deref().map(|value| parse_http_range(value, total)) {
            Some(ByteRange::Partial(start, end)) => (206u16, start, end - start + 1),
            Some(ByteRange::Unsatisfiable) => {
                return tauri::http::Response::builder()
                    .status(416)
                    .header("content-type", "text/plain; charset=utf-8")
                    .header("accept-ranges", "bytes")
                    .header("content-range", format!("bytes */{}", total))
                    .header("access-control-allow-origin", "*")
                    .body(Cow::Borrowed("Plage demandée hors limites.".as_bytes()))
                    .unwrap();
            }
            // V0.5.12 — Sans support des plages HTTP (206), GStreamer/WebKitGTK ne peut pas
            // revenir au début en fin de vidéo : la boucle échoue et la carte reste figée.
            _ => (200u16, 0, total),
        };
        let body: Cow<'static, [u8]> = if method == "HEAD" {
            Cow::Borrowed(&[][..])
        } else if start == 0 && len == total && status == 200 {
            match std::fs::read(&resolved) {
                Ok(bytes) => Cow::Owned(bytes),
                Err(_) => return not_found(),
            }
        } else {
            match read_file_slice(&resolved, start, len) {
                Ok(bytes) => Cow::Owned(bytes),
                Err(_) => return not_found(),
            }
        };
        let body_len = if method == "HEAD" { len } else { body.len() as u64 };
        let mut builder = tauri::http::Response::builder()
            .status(status)
            .header("content-type", mime)
            .header("content-length", body_len.to_string())
            .header("accept-ranges", "bytes")
            .header("access-control-allow-origin", "*")
            .header("cross-origin-resource-policy", "cross-origin")
            .header("cache-control", "private, max-age=60")
            .header("etag", etag);
        if status == 206 {
            builder = builder.header("content-range", format!("bytes {}-{}/{}", start, start + len - 1, total));
        }
        builder.body(body).unwrap_or_else(|_| not_found())
    }
}

#[cfg(test)]
mod media_range_tests {
    use super::{parse_http_range, ByteRange};

    #[test]
    fn parses_open_ended_and_bounded_ranges() {
        assert_eq!(parse_http_range("bytes=0-", 1000), ByteRange::Partial(0, 999));
        assert_eq!(parse_http_range("bytes=100-199", 1000), ByteRange::Partial(100, 199));
        assert_eq!(parse_http_range("bytes=900-5000", 1000), ByteRange::Partial(900, 999));
        assert_eq!(parse_http_range("bytes=-200", 1000), ByteRange::Partial(800, 999));
        assert_eq!(parse_http_range("bytes=-5000", 1000), ByteRange::Partial(0, 999));
    }

    #[test]
    fn handles_unsatisfiable_and_ignored_ranges() {
        assert_eq!(parse_http_range("bytes=1000-", 1000), ByteRange::Unsatisfiable);
        assert_eq!(parse_http_range("bytes=50-10", 1000), ByteRange::Unsatisfiable);
        assert_eq!(parse_http_range("bytes=-0", 1000), ByteRange::Unsatisfiable);
        assert_eq!(parse_http_range("bytes=0-1,5-6", 1000), ByteRange::Full);
        assert_eq!(parse_http_range("items=0-10", 1000), ByteRange::Full);
        assert_eq!(parse_http_range("bytes=0-", 0), ByteRange::Unsatisfiable);
    }
}

/// V0.5.9 — Correctif 120 Hz Linux : WebKitGTK 2.54 sur pilote NVIDIA retombe sur un
/// minuteur vblank figé à 60 Hz (drmWaitVBlank non supporté). Le petit correctif C
/// embarqué (native/weeegus_vblank.c) est extrait dans le cache utilisateur puis
/// préchargé via LD_PRELOAD après ré-exécution du binaire. Désactivable avec
/// WEEGUS_DISABLE_VBLANK_SHIM=1.
#[cfg(target_os = "linux")]
static VBLANK_SHIM_BYTES: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/libweeegus_vblank.so"));

#[cfg(target_os = "linux")]
fn vblank_shim_path() -> Option<std::path::PathBuf> {
    let file_name = format!("libweeegus-vblank-{:08x}.so", crc32fast::hash(VBLANK_SHIM_BYTES));
    let mut candidates: Vec<std::path::PathBuf> = Vec::new();
    if let Some(cache) = std::env::var_os("XDG_CACHE_HOME").filter(|v| !v.is_empty()).map(std::path::PathBuf::from).filter(|p| p.is_absolute()) {
        candidates.push(cache.join("weegus").join("native"));
    } else if let Some(home) = std::env::var_os("HOME") {
        candidates.push(std::path::PathBuf::from(home).join(".cache").join("weegus").join("native"));
    }
    candidates.push(std::env::temp_dir().join("weegus-native"));
    use std::os::unix::fs::PermissionsExt;
    for dir in candidates {
        let path = dir.join(&file_name);
        if let Ok(meta) = std::fs::metadata(&path) {
            if meta.len() == VBLANK_SHIM_BYTES.len() as u64 && meta.permissions().mode() & 0o111 != 0 {
                return Some(path);
            }
        }
        if std::fs::create_dir_all(&dir).is_err() {
            continue;
        }
        let tmp = dir.join(format!(".{}.{}.tmp", file_name, std::process::id()));
        if std::fs::write(&tmp, VBLANK_SHIM_BYTES).is_err() {
            continue;
        }
        if std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o755)).is_err() {
            let _ = std::fs::remove_file(&tmp);
            continue;
        }
        if std::fs::rename(&tmp, &path).is_err() {
            let _ = std::fs::remove_file(&tmp);
            if !path.is_file() {
                continue;
            }
        }
        return Some(path);
    }
    None
}

#[cfg(target_os = "linux")]
fn ensure_linux_vblank_shim() {
    if std::env::var("WEEGUS_VBLANK_PRELOADED").map(|v| v == "1").unwrap_or(false) {
        // Déjà ré-exécuté avec le correctif : retirer le marqueur de l'environnement.
        std::env::remove_var("WEEGUS_VBLANK_PRELOADED");
        return;
    }
    if std::env::var("WEEGUS_DISABLE_VBLANK_SHIM").map(|v| v == "1" || v.eq_ignore_ascii_case("true")).unwrap_or(false) {
        return;
    }
    let shim = match std::env::var("WEEGUS_VBLANK_SHIM") {
        Ok(path) if !path.trim().is_empty() => std::path::PathBuf::from(path),
        _ => match vblank_shim_path() {
            Some(path) => path,
            None => return,
        },
    };
    if !shim.is_file() {
        return;
    }
    let shim_text = shim.to_string_lossy().to_string();
    let existing = std::env::var("LD_PRELOAD").unwrap_or_default();
    let preload = if existing.trim().is_empty() {
        shim_text
    } else if existing.split(':').any(|part| part == shim_text) {
        existing
    } else {
        format!("{}:{}", shim_text, existing)
    };
    let Ok(exe) = std::env::current_exe() else { return; };
    let args: Vec<std::ffi::OsString> = std::env::args_os().skip(1).collect();
    use std::os::unix::process::CommandExt;
    let error = std::process::Command::new(&exe)
        .args(&args)
        .env("LD_PRELOAD", preload)
        .env("WEEGUS_VBLANK_PRELOADED", "1")
        .exec();
    eprintln!("[weeegus] Correctif vblank 120 Hz non chargé : {}", error);
}

pub fn run() {
    #[cfg(target_os = "linux")]
    ensure_linux_vblank_shim();
    // Préchauffage du registre GStreamer en arrière-plan (processus enfant, sans bloquer l'UI).
    // Après ensure_linux_vblank_shim() : un éventuel exec du shim ne doit pas dupliquer l'enfant.
    #[cfg(target_os = "linux")]
    spawn_gstreamer_prewarm();
    let paths = StoragePaths::resolve();
    paths.ensure_dirs();
    install_panic_logger(paths.logs_dir.clone());
    // Cache des artworks de sources : conversion unique des anciennes covers animées/géantes
    // en vignettes statiques (mémoire, fluidité). Idempotent et rapide ensuite.
    let (optimized, bytes_before, bytes_after) = crate::media::sanitize_source_artworks_cache(&paths);
    if optimized > 0 {
        eprintln!(
            "[weeegus] artworks de sources optimisés : {} fichier(s), {:.1} Mo → {:.1} Mo",
            optimized,
            bytes_before as f64 / 1_048_576.0,
            bytes_after as f64 / 1_048_576.0
        );
    }
    let app_state = Arc::new(AppState::new(paths.clone()));

    let protocol_paths = paths.clone();
    let state_for_setup = app_state.clone();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(main) = app.get_webview_window("main") {
                if main.is_minimized().unwrap_or(false) {
                    let _ = main.unminimize();
                }
                let _ = main.show();
                let _ = main.set_focus();
            }
        }))
        .register_uri_scheme_protocol("weegus-media", move |ctx, request| media_protocol_handler(protocol_paths.clone())(ctx, request))
        .invoke_handler(tauri::generate_handler![weegus_ipc])
        .setup(move |app| {
            let handle = app.handle().clone();
            app.manage(state_for_setup.clone());
            crate::dialogs::set_last_dir_file(state_for_setup.paths.cache_dir.join("dialog-last-dir.txt"));
            // Linux : applique l'option « Lancement au démarrage » (et met à jour le chemin de
            // l'AppImage après une mise à jour ou un déplacement du fichier).
            #[cfg(target_os = "linux")]
            {
                let startup_enabled = {
                    let _g = state_for_setup.data_lock.lock().unwrap();
                    state_for_setup
                        .data
                        .load()
                        .ok()
                        .and_then(|data| data.pointer("/settings/general/launchAtWindowsStartup").map(truthy))
                        .unwrap_or(false)
                };
                if startup_enabled {
                    crate::handlers::apply_startup_setting(true);
                }
            }
            create_main_window(&handle, &state_for_setup);
            Ok(())
        });

    let app = builder
        .build(tauri::generate_context!())
        .expect("Erreur au lancement de Weeegus Launcher");
    app.run(|app_handle, event| {
        if let tauri::RunEvent::ExitRequested { .. } = event {
            let _ = crate::handlers::flush_window_state(app_handle);
        }
    });
}

#[cfg(all(test, target_os = "linux"))]
mod gstreamer_bundle_tests {
    use super::{gst_tree_signature, plugin_env_has_existing_dir, GST_GOOD_BUNDLE};
    use std::collections::HashSet;

    #[test]
    fn embedded_gstreamer_bundle_contains_required_plugins() {
        let decoder = flate2::read::GzDecoder::new(GST_GOOD_BUNDLE);
        let mut archive = tar::Archive::new(decoder);
        let mut plugins: HashSet<String> = HashSet::new();
        for entry in archive.entries().expect("archive GStreamer embarqué illisible") {
            let entry = entry.expect("entrée GStreamer embarquée illisible");
            let path = entry.path().expect("chemin GStreamer invalide").to_string_lossy().to_string();
            if path.ends_with(".so") {
                plugins.insert(path.rsplit('/').next().unwrap_or(&path).to_string());
            }
        }
        for required in ["libgstautodetect.so", "libgstmatroska.so", "libgstvpx.so"] {
            assert!(plugins.contains(required), "greffon GStreamer embarqué manquant : {}", required);
        }
        assert!(plugins.len() >= 73, "bundle GStreamer incomplet : {} greffons", plugins.len());
    }

    #[test]
    fn plugin_env_existing_directory_detection() {
        let missing = std::ffi::OsString::from("/chemin/inexistant/weeegus-gst:/tmp/weeegus-gst-absent");
        assert!(!plugin_env_has_existing_dir(&missing));
        let empty = std::ffi::OsString::from("");
        assert!(!plugin_env_has_existing_dir(&empty));
        let mut existing = std::ffi::OsString::from("/chemin/inexistant:");
        existing.push(std::env::temp_dir().as_os_str());
        assert!(plugin_env_has_existing_dir(&existing));
    }

    #[test]
    fn gst_tree_signature_changes_with_directory_content() {
        let root = std::env::temp_dir().join(format!("weeegus-gst-signature-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("a.so"), b"1234").unwrap();
        let first = gst_tree_signature(&root);
        let again = gst_tree_signature(&root);
        assert_eq!(first, again, "signature instable pour un même dossier");
        std::fs::write(root.join("a.so"), b"12345").unwrap();
        let grown = gst_tree_signature(&root);
        assert_ne!(first, grown, "la signature doit changer avec la taille des greffons");
        std::fs::write(root.join("b.so"), b"x").unwrap();
        let added = gst_tree_signature(&root);
        assert_ne!(grown, added, "la signature doit changer quand un greffon est ajouté");
        let _ = std::fs::remove_dir_all(&root);
        assert_ne!(first, gst_tree_signature(&root), "un dossier absent doit avoir une signature distincte");
    }

}

#[cfg(all(test, target_os = "linux"))]
mod linux_desktop_identity_tests {
    use super::*;

    #[test]
    fn desktop_entry_matching_and_startup_wmclass_rewrite() {
        let desktop = "[Desktop Entry]\nType=Application\nExec=env DESKTOPINTEGRATION=1 /home/user/AppImages/weeegus_launcher.appimage\nTryExec=/home/user/AppImages/weeegus_launcher.appimage\nStartupWMClass=weeegus\n";
        assert!(desktop_exec_matches(desktop, "/home/user/AppImages/weeegus_launcher.appimage", None));
        assert!(!desktop_exec_matches(desktop, "/home/user/AppImages/autre.appimage", None));
        assert!(!desktop_exec_matches("[Desktop Entry]\nExec=/usr/bin/autre\n", "/home/user/AppImages/weeegus_launcher.appimage", None));
        let updated = rewrite_desktop_startup_wm_class(desktop, "weeegus_launcher");
        assert!(updated.contains("StartupWMClass=weeegus_launcher\n"));
        assert_eq!(updated.matches("StartupWMClass=").count(), 1);
        let appended = rewrite_desktop_startup_wm_class("[Desktop Entry]\nExec=weeegus\n", "weeegus");
        assert!(appended.ends_with("StartupWMClass=weeegus\n"));
    }
}
