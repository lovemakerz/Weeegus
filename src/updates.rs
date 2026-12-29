//! Service de mise à jour (canal stable/beta, vérification du manifeste, téléchargement vérifié).
//!
//! Chaque canal de distribution garde la main sur ses mises à jour :
//! - `flatpak` : géré par Flatpak (Flathub ou dépôt auto-hébergé) → aucun téléchargement in-app ;
//! - `tarball` / `portable` : auto-remplacement du binaire (archive `.tar.gz` signée par SHA-256) ;
//! - `appimage` : auto-remplacement du fichier AppImage ;
//! - `system` (paquet `.deb`/`.rpm`/AUR installé hors du dossier utilisateur) : géré par le gestionnaire de paquets ;
//! - `dev` (binaire `target/debug` ou `target/release`) : jamais de mise à jour automatique.

use crate::state::AppState;
use crate::util::*;
use serde_json::{json, Value};
use std::io::Read;
use std::path::{Component, Path, PathBuf};
use std::sync::Arc;
use tauri::AppHandle;

/// Dépôt public qui héberge les versions Rust (assets + manifestes `version.json`).
pub const UPDATE_REPO: &str = "lovemakerz/Weeegus";
/// Identifiant attendu dans le champ `app` du manifeste.
pub const APP_ID: &str = "weeegus-rust";

pub const CHANNEL_FLATPAK: &str = "flatpak";
pub const CHANNEL_APPIMAGE: &str = "appimage";
pub const CHANNEL_TARBALL: &str = "tarball";
pub const CHANNEL_PORTABLE: &str = "portable";
pub const CHANNEL_SYSTEM: &str = "system";
pub const CHANNEL_DEV: &str = "dev";
pub const CHANNEL_WINDOWS: &str = "windows";

fn current_version() -> String {
    crate::paths::app_version()
}

pub fn normalize_channel(value: &str) -> &'static str {
    if value.trim().eq_ignore_ascii_case("beta") { "beta" } else { "stable" }
}

pub fn compare_versions(a: &str, b: &str) -> i32 {
    let parse = |v: &str| -> Vec<i64> {
        v.trim().trim_start_matches(['v', 'V']).split('.').map(|p| p.parse::<i64>().unwrap_or(0)).collect()
    };
    let pa = parse(a);
    let pb = parse(b);
    for i in 0..pa.len().max(pb.len()) {
        let x = pa.get(i).copied().unwrap_or(0);
        let y = pb.get(i).copied().unwrap_or(0);
        if x != y {
            return if x > y { 1 } else { -1 };
        }
    }
    0
}

/// URL du manifeste de mise à jour pour le canal demandé.
/// `WEEGUS_UPDATE_MANIFEST_URL` reste prioritaire (tests locaux, dépannage).
pub fn manifest_url(channel: &str) -> String {
    if let Ok(explicit) = std::env::var("WEEGUS_UPDATE_MANIFEST_URL") {
        let value = explicit.trim();
        if !value.is_empty() {
            return value.to_string();
        }
    }
    if normalize_channel(channel) == "beta" {
        format!("https://github.com/{}/releases/download/beta/version.json", UPDATE_REPO)
    } else {
        format!("https://github.com/{}/releases/latest/download/version.json", UPDATE_REPO)
    }
}

/// Détermine le canal d'installation à partir d'observations (fonction pure, testable).
pub fn classify_install_channel(
    flatpak_info: bool,
    appimage_env: Option<&str>,
    portable: bool,
    exe: &Path,
    home: Option<&Path>,
) -> &'static str {
    if flatpak_info {
        return CHANNEL_FLATPAK;
    }
    if appimage_env.map(|v| !v.trim().is_empty()).unwrap_or(false) {
        return CHANNEL_APPIMAGE;
    }
    if portable {
        return CHANNEL_PORTABLE;
    }
    let parent_name = exe.parent().and_then(|p| p.file_name()).and_then(|n| n.to_str()).unwrap_or("");
    let in_target = exe.components().any(|c| c.as_os_str() == "target") && (parent_name == "debug" || parent_name == "release");
    if in_target {
        return CHANNEL_DEV;
    }
    if let Some(home) = home {
        if !home.as_os_str().is_empty() && exe.starts_with(home) {
            return CHANNEL_TARBALL;
        }
    }
    CHANNEL_SYSTEM
}

fn is_portable_launch(exe: &Path) -> bool {
    if let Ok(root) = std::env::var("WEEGUS_PORTABLE_ROOT") {
        if !root.trim().is_empty() {
            return true;
        }
    }
    if std::env::var("WEEGUS_PORTABLE").map(|v| v == "1" || v.eq_ignore_ascii_case("true")).unwrap_or(false) {
        return true;
    }
    if std::env::args().any(|a| a == "--portable" || a == "--weegus-portable") {
        return true;
    }
    exe.parent().map(|dir| dir.join("portable.flag").exists()).unwrap_or(false)
}

/// Canal d'installation réel du processus courant.
pub fn install_channel() -> &'static str {
    if cfg!(windows) {
        return CHANNEL_WINDOWS;
    }
    let exe = std::env::current_exe().ok();
    let exe_path = exe.as_deref().unwrap_or_else(|| Path::new("weeegus"));
    let flatpak = Path::new("/.flatpak-info").is_file()
        || std::env::var_os("FLATPAK_ID").map(|v| !v.is_empty()).unwrap_or(false);
    let appimage = std::env::var("APPIMAGE").ok();
    let portable = is_portable_launch(exe_path);
    let home = dirs::home_dir();
    classify_install_channel(flatpak, appimage.as_deref(), portable, exe_path, home.as_deref())
}

/// Clé du paquet à télécharger dans le manifeste pour un canal donné.
pub fn package_key_for_channel(channel: &str) -> Option<&'static str> {
    match channel {
        CHANNEL_APPIMAGE => Some("linux-appimage"),
        CHANNEL_TARBALL | CHANNEL_PORTABLE => Some("linux-tarball"),
        CHANNEL_WINDOWS => Some("windows-zip"),
        _ => None,
    }
}

/// `package_type` attendu dans le manifeste pour une clé de paquet.
pub fn expected_package_type(package_key: &str) -> &'static str {
    match package_key {
        "linux-appimage" => "linux-appimage",
        "linux-tarball" => "linux-rust-tar-gz",
        "windows-zip" => "windows-rust-zip",
        _ => "",
    }
}

fn is_sha256_hex(value: &str) -> bool {
    value.len() == 64 && value.chars().all(|c| c.is_ascii_hexdigit())
}

/// Évalue un manifeste (fonction pure, testable sans réseau) et produit la réponse IPC `weegus:update:check`.
pub fn evaluate_manifest(manifest: &Value, requested_channel: &str, current_version: &str, install_channel: &str) -> Value {
    let requested = normalize_channel(requested_channel);
    let failure = |detail: String| -> Value {
        json!({
            "ok": false,
            "channel": requested,
            "requestedChannel": requested,
            "aheadOfChannel": false,
            "updateAvailable": false,
            "currentVersion": current_version,
            "latestVersion": "",
            "changelog": [],
            "installChannel": install_channel,
            "managedBy": "",
            "message": detail,
            "messageKey": "update.checkFailedWithDetail",
            "messageVars": { "detail": detail }
        })
    };

    let app = get_str(manifest, "app");
    if !app.trim().is_empty() && app.trim() != APP_ID {
        return failure(format!("Le manifeste cible « {} » au lieu de « {} ».", app.trim(), APP_ID));
    }
    let latest = get_str(manifest, "version").trim().trim_start_matches(['v', 'V']).to_string();
    if latest.is_empty() {
        return failure("Le manifeste de mise à jour est invalide.".into());
    }
    let declared_channel = get_str(manifest, "channel");
    if !declared_channel.trim().is_empty() && normalize_channel(&declared_channel) != requested {
        return failure(format!("Le manifeste publié ne correspond pas au canal demandé ({}).", requested));
    }

    let cmp = compare_versions(&latest, current_version);
    let update_available = cmp > 0;
    let changelog: Vec<String> = manifest
        .get("changelog")
        .and_then(|c| c.as_array())
        .map(|a| a.iter().map(js_string_or_empty).filter(|s| !s.is_empty()).collect())
        .unwrap_or_default();

    let mut payload = json!({
        "ok": true,
        "channel": requested,
        "requestedChannel": requested,
        "aheadOfChannel": cmp < 0,
        "updateAvailable": update_available,
        "currentVersion": current_version,
        "latestVersion": latest,
        "downloadUrl": "",
        "releaseUrl": get_str(manifest, "release_url"),
        "mandatory": get_bool(manifest, "mandatory"),
        "minimumVersion": get_str(manifest, "minimum_version"),
        "releaseDate": get_str(manifest, "release_date"),
        "sha256": "",
        "crc32": "",
        "size": 0.0,
        "packageType": "",
        "packageCompatible": false,
        "downloadReady": false,
        "fileName": "",
        "installChannel": install_channel,
        "managedBy": "",
        "changelog": changelog,
        "message": ""
    });

    // Canaux dont les mises à jour sont gérées en dehors de l'application : on informe, on ne télécharge jamais.
    if install_channel == CHANNEL_FLATPAK || install_channel == CHANNEL_SYSTEM {
        payload["updateAvailable"] = json!(false);
        payload["managedBy"] = json!(install_channel);
        payload["messageKey"] = json!(if install_channel == CHANNEL_FLATPAK { "update.managedByFlatpak" } else { "update.managedBySystem" });
        return payload;
    }

    let package_key = package_key_for_channel(install_channel);
    let package = package_key.and_then(|key| manifest.get("packages").and_then(|packages| packages.get(key)));
    let package_type = package.map(|p| get_str(p, "package_type")).unwrap_or_default();
    let download_url = package.map(|p| get_str(p, "download_url")).unwrap_or_default();
    let sha = package.map(|p| get_str(p, "sha256").trim().to_lowercase()).unwrap_or_default();
    let crc32 = package.map(|p| get_str(p, "crc32")).unwrap_or_default();
    let size = package.and_then(|p| get_f64(p, "size")).unwrap_or(0.0);
    let file_name = package.map(|p| get_str(p, "file_name")).unwrap_or_default();

    let expected_type = package_key.map(expected_package_type).unwrap_or("");
    let package_compatible = package.is_some() && !expected_type.is_empty() && package_type == expected_type;
    let sha_ok = is_sha256_hex(&sha);
    let url_ok = download_url.to_ascii_lowercase().starts_with("https://");
    let download_ready = update_available && package_compatible && sha_ok && url_ok;

    payload["downloadUrl"] = json!(download_url);
    payload["sha256"] = json!(sha);
    payload["crc32"] = json!(crc32);
    payload["size"] = json!(size);
    payload["packageType"] = json!(package_type);
    payload["packageCompatible"] = json!(package_compatible);
    payload["downloadReady"] = json!(download_ready);
    payload["fileName"] = json!(file_name);

    if update_available && !package_compatible {
        payload["messageKey"] = json!("update.packageMissingForChannel");
    } else if update_available && !download_ready {
        payload["messageKey"] = json!("update.packageIncomplete");
    }
    payload
}

pub async fn check(_app: &AppHandle, _state: &Arc<AppState>, channel: &str) -> Result<Value, String> {
    let requested = normalize_channel(channel);
    let current = current_version();
    let install = install_channel();
    let network_failure = |detail: String| -> Value {
        json!({
            "ok": false,
            "channel": requested,
            "requestedChannel": requested,
            "aheadOfChannel": false,
            "updateAvailable": false,
            "currentVersion": current,
            "latestVersion": "",
            "changelog": [],
            "installChannel": install,
            "managedBy": "",
            "message": detail,
            "messageKey": "update.checkFailedWithDetail",
            "messageVars": { "detail": detail }
        })
    };

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("WeeegusLauncher-Rust-Updater/0.6")
        .build()
        .map_err(|e| e.to_string())?;
    let url = manifest_url(requested);
    let response = match client.get(&url).header("Cache-Control", "no-cache").send().await {
        Ok(r) => r,
        Err(e) => return Ok(network_failure(format!("Vérification impossible : {}", e))),
    };
    if !response.status().is_success() {
        return Ok(network_failure(format!("Vérification impossible : HTTP {}.", response.status().as_u16())));
    }
    let data: Value = match response.json().await {
        Ok(v) => v,
        Err(_) => return Ok(network_failure("Le manifeste de mise à jour n’est pas un JSON valide.".into())),
    };
    Ok(evaluate_manifest(&data, requested, &current, install))
}

fn sanitize_component(value: &str) -> String {
    value
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' { c } else { '_' })
        .collect()
}

/// Nom de fichier sûr pour le paquet téléchargé (jamais de séparateur de chemin ni de `..`).
fn safe_package_file_name(info: &Value, version: &str, ext: &str) -> String {
    let declared = get_str(info, "fileName").trim().to_string();
    if !declared.is_empty() {
        let safe = sanitize_component(&declared);
        if !safe.starts_with('.') && !safe.contains("..") && safe.to_ascii_lowercase().ends_with(&format!(".{}", ext.to_ascii_lowercase())) {
            return safe;
        }
    }
    let safe_version = sanitize_component(version);
    let version_part = if safe_version.trim_matches('_').is_empty() { "update".to_string() } else { safe_version };
    format!("Weeegus_Rust_{}.{}", version_part, ext)
}

fn package_extension(package_type: &str) -> Option<&'static str> {
    match package_type {
        "linux-rust-tar-gz" => Some("tar.gz"),
        "linux-appimage" => Some("AppImage"),
        "windows-rust-zip" | "windows-packaged-zip" => Some("zip"),
        _ => None,
    }
}

fn download_install_available(channel: &str, package_type: &str) -> bool {
    match channel {
        CHANNEL_APPIMAGE => package_type == "linux-appimage",
        CHANNEL_TARBALL | CHANNEL_PORTABLE => package_type == "linux-rust-tar-gz",
        _ => false,
    }
}

fn platform_channel() -> &'static str {
    if cfg!(windows) { CHANNEL_WINDOWS } else { install_channel() }
}

pub async fn download(app: &AppHandle, state: &Arc<AppState>, info: Value) -> Result<Value, String> {
    let channel = platform_channel();
    if channel == CHANNEL_FLATPAK || channel == CHANNEL_SYSTEM {
        let key = if channel == CHANNEL_FLATPAK { "update.managedByFlatpak" } else { "update.managedBySystem" };
        return Ok(json!({ "ok": false, "managedBy": channel, "messageKey": key, "message": "" }));
    }
    let url = get_str(&info, "downloadUrl");
    let version = get_str(&info, "latestVersion").trim().to_string();
    let sha = get_str(&info, "sha256").trim().to_lowercase();
    let package_type = get_str(&info, "packageType");
    if !url.to_ascii_lowercase().starts_with("https://") {
        return Ok(json!({ "ok": false, "messageKey": "update.service.httpsRequired", "message": "Le téléchargement de mise à jour doit utiliser HTTPS." }));
    }
    if !is_sha256_hex(&sha) {
        return Ok(json!({ "ok": false, "messageKey": "update.service.shaMissing", "message": "Le SHA-256 du package est absent ou invalide." }));
    }
    let Some(ext) = package_extension(&package_type) else {
        return Ok(json!({ "ok": false, "messageKey": "update.packageMissingForChannel", "message": "Ce type de paquet de mise à jour n’est pas pris en charge." }));
    };
    if channel == CHANNEL_APPIMAGE && package_type != "linux-appimage" {
        return Ok(json!({ "ok": false, "messageKey": "update.packageMissingForChannel", "message": "Le paquet publié ne correspond pas à cette installation AppImage." }));
    }
    if (channel == CHANNEL_TARBALL || channel == CHANNEL_PORTABLE) && package_type != "linux-rust-tar-gz" {
        return Ok(json!({ "ok": false, "messageKey": "update.packageMissingForChannel", "message": "Le paquet publié ne correspond pas à cette installation." }));
    }

    let dir = state.paths.update_dir();
    let _ = std::fs::create_dir_all(&dir);
    let file_name = safe_package_file_name(&info, &version, ext);
    let final_path = dir.join(&file_name);
    let part_path = dir.join(format!("{}.part", file_name));
    let sidecar_path = dir.join(format!("{}.sha256", file_name));
    let client = reqwest::Client::builder()
        .user_agent("WeeegusLauncher-Rust-Updater/0.6")
        .build()
        .map_err(|e| e.to_string())?;
    let response = client.get(&url).send().await.map_err(|e| format!("Téléchargement impossible : {}", e))?;
    if !response.status().is_success() {
        return Ok(json!({
            "ok": false,
            "messageKey": "update.service.downloadHttp",
            "message": format!("Téléchargement impossible (HTTP {}).", response.status().as_u16()),
            "messageVars": { "status": response.status().as_u16() }
        }));
    }
    let total = response.content_length().unwrap_or(0);
    use futures_util::StreamExt;
    use sha2::{Digest, Sha256};
    use std::io::Write;
    let mut file = std::fs::File::create(&part_path).map_err(|e| format!("Écriture impossible : {}", e))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Téléchargement interrompu : {}", e))?;
        hasher.update(&bytes);
        file.write_all(&bytes).map_err(|e| format!("Écriture impossible : {}", e))?;
        downloaded += bytes.len() as u64;
        let _ = app.emit_update_progress(downloaded, total.max(downloaded));
    }
    file.sync_all().ok();
    drop(file);
    let actual = hex::encode(hasher.finalize());
    if actual != sha {
        let _ = std::fs::remove_file(&part_path);
        return Ok(json!({ "ok": false, "messageKey": "update.installChecksumMismatch", "message": "Le SHA-256 du package téléchargé ne correspond pas au manifeste." }));
    }
    std::fs::rename(&part_path, &final_path).map_err(|e| e.to_string())?;
    // Empreinte de référence pour l'installation : `install` refuse tout paquet dont l'empreinte ne correspond plus.
    let _ = std::fs::write(&sidecar_path, format!("{}  {}\n", actual, file_name));
    let install_available = download_install_available(channel, &package_type);
    Ok(json!({
        "ok": true,
        "filePath": final_path.to_string_lossy(),
        "bytesDownloaded": downloaded,
        "totalBytes": total.max(downloaded),
        "sha256": actual,
        "installAvailable": install_available,
        "message": if install_available { "" } else { "Installation automatique non disponible pour ce format : le package vérifié est prêt dans le dossier de mise à jour." }
    }))
}

/// Empreinte SHA-256 d'un fichier (lecture en flux).
pub fn sha256_file(path: &Path) -> Result<String, String> {
    use sha2::{Digest, Sha256};
    let mut file = std::fs::File::open(path).map_err(|e| e.to_string())?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file.read(&mut buffer).map_err(|e| e.to_string())?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hex::encode(hasher.finalize()))
}

#[derive(Debug, PartialEq, Eq)]
pub enum SidecarError {
    Missing,
    Invalid,
    Mismatch,
}

/// Vérifie qu'un paquet téléchargé correspond bien à l'empreinte écrite lors du téléchargement.
pub fn verify_update_sidecar(archive: &Path) -> Result<String, SidecarError> {
    let sidecar = PathBuf::from(format!("{}.sha256", archive.to_string_lossy()));
    let content = std::fs::read_to_string(&sidecar).map_err(|_| SidecarError::Missing)?;
    let expected = content.split_whitespace().next().unwrap_or("").to_lowercase();
    if !is_sha256_hex(&expected) {
        return Err(SidecarError::Invalid);
    }
    let actual = sha256_file(archive).map_err(|_| SidecarError::Invalid)?;
    if actual != expected {
        return Err(SidecarError::Mismatch);
    }
    Ok(actual)
}

/// Contenu utile extrait d'une archive de mise à jour.
#[derive(Debug)]
pub struct TarballUpdate {
    pub binary: PathBuf,
    pub icons: Vec<(String, PathBuf)>,
}

const MAX_BINARY_BYTES: u64 = 320 * 1024 * 1024;
const MAX_ICON_BYTES: u64 = 8 * 1024 * 1024;

fn copy_entry_limited<R: Read>(reader: &mut R, dest: &Path, expected: u64, limit: u64) -> Result<(), String> {
    if expected > limit {
        return Err("Fichier trop volumineux dans l’archive de mise à jour.".into());
    }
    let mut out = std::fs::File::create(dest).map_err(|e| e.to_string())?;
    let copied = std::io::copy(reader, &mut out).map_err(|e| e.to_string())?;
    out.sync_all().ok();
    if copied != expected {
        return Err("Archive de mise à jour tronquée.".into());
    }
    Ok(())
}

/// Extrait uniquement les éléments nécessaires d'une archive `Weeegus_Rust_*_Linux_x86_64.tar.gz` :
/// le binaire `bin/weeegus` (vérifié ELF) et les icônes connues. Tout chemin absolu ou remontant (`..`)
/// est refusé ; les autres fichiers de l'archive sont ignorés.
pub fn extract_tarball_update(archive: &Path, staging: &Path) -> Result<TarballUpdate, String> {
    std::fs::create_dir_all(staging).map_err(|e| e.to_string())?;
    let file = std::fs::File::open(archive).map_err(|e| e.to_string())?;
    let decoder = flate2::read::GzDecoder::new(file);
    let mut tar = tar::Archive::new(decoder);
    let entries = tar.entries().map_err(|e| e.to_string())?;
    let mut binary: Option<PathBuf> = None;
    let mut icons: Vec<(String, PathBuf)> = Vec::new();
    for entry in entries {
        let mut entry = entry.map_err(|e| e.to_string())?;
        if !entry.header().entry_type().is_file() {
            continue;
        }
        let raw_path = entry.path().map_err(|e| e.to_string())?.into_owned();
        let mut clean = PathBuf::new();
        for component in raw_path.components() {
            match component {
                Component::CurDir => {}
                Component::Normal(part) => clean.push(part),
                _ => return Err("Chemin d’archive refusé (absolu ou remontant).".into()),
            }
        }
        let name = clean.to_string_lossy().replace('\\', "/");
        let size = entry.header().size().map_err(|e| e.to_string())?;
        if name == "bin/weeegus" {
            let dest = staging.join("weeegus");
            copy_entry_limited(&mut entry, &dest, size, MAX_BINARY_BYTES)?;
            let mut magic = [0u8; 4];
            let mut probe = std::fs::File::open(&dest).map_err(|e| e.to_string())?;
            probe.read_exact(&mut magic).map_err(|_| "Le binaire de mise à jour est vide ou illisible.".to_string())?;
            if &magic != b"\x7fELF" {
                return Err("Le binaire de mise à jour n’est pas un exécutable ELF Linux valide.".into());
            }
            binary = Some(dest);
        } else if let Some(icon_name) = name.strip_prefix("icons/") {
            if matches!(icon_name, "32x32.png" | "128x128.png" | "128x128@2x.png" | "icon.png") {
                let dest = staging.join(format!("icon-{}", icon_name));
                copy_entry_limited(&mut entry, &dest, size, MAX_ICON_BYTES)?;
                icons.push((icon_name.to_string(), dest));
            }
        }
    }
    let binary = binary.ok_or_else(|| "Le paquet de mise à jour ne contient pas bin/weeegus.".to_string())?;
    Ok(TarballUpdate { binary, icons })
}

/// Réécrit la ligne `Exec=` d'un fichier `.desktop` pour pointer vers le binaire courant.
pub fn rewrite_desktop_exec(content: &str, exec_path: &Path) -> String {
    let exec_value = exec_path.to_string_lossy();
    let needs_quotes = exec_value.chars().any(|c| c.is_whitespace() || c == '"' || c == '\'' || c == '\\');
    let exec_line = if needs_quotes {
        format!("Exec=\"{}\"", exec_value.replace('\\', "\\\\").replace('"', "\\\""))
    } else {
        format!("Exec={}", exec_value)
    };
    let mut lines: Vec<String> = content
        .lines()
        .map(|line| if line.starts_with("Exec=") { exec_line.clone() } else { line.to_string() })
        .collect();
    if !lines.iter().any(|line| line.starts_with("Exec=")) {
        lines.push(exec_line);
    }
    let mut out = lines.join("\n");
    out.push('\n');
    out
}

/// Remplace un fichier de façon atomique : copie vers un fichier temporaire voisin, permissions,
/// synchronisation sur disque, puis `rename` sur la cible. En cas d'échec, aucun fichier temporaire ne reste.
pub fn replace_file_atomically(source: &Path, target: &Path, mode: u32) -> std::io::Result<()> {
    let parent = target
        .parent()
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "dossier cible introuvable"))?;
    let name = target.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "weeegus".into());
    let tmp = parent.join(format!(".{}.update-{}", name, std::process::id()));
    let result = (|| -> std::io::Result<()> {
        std::fs::copy(source, &tmp)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(mode))?;
        }
        #[cfg(not(unix))]
        let _ = mode;
        if let Ok(file) = std::fs::File::open(&tmp) {
            let _ = file.sync_all();
        }
        std::fs::rename(&tmp, target)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&tmp);
    }
    result
}

#[cfg(not(target_os = "windows"))]
fn update_user_desktop_files(icons: &[(String, PathBuf)], exe: &Path) -> Result<(), String> {
    let data_home = std::env::var_os("XDG_DATA_HOME")
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| dirs::home_dir().map(|h| h.join(".local").join("share")));
    let Some(data_home) = data_home else { return Ok(()) };
    let icon_root = data_home.join("icons").join("hicolor");
    for (name, staged) in icons {
        let subdir = match name.as_str() {
            "32x32.png" => "32x32",
            "128x128.png" => "128x128",
            "128x128@2x.png" | "icon.png" => "256x256",
            _ => continue,
        };
        let dir = icon_root.join(subdir).join("apps");
        if std::fs::create_dir_all(&dir).is_ok() {
            let _ = std::fs::copy(staged, dir.join("weeegus.png"));
        }
    }
    let desktop = data_home.join("applications").join("weeegus.desktop");
    if let Ok(content) = std::fs::read_to_string(&desktop) {
        let rewritten = rewrite_desktop_exec(&content, exe);
        let tmp = desktop.with_extension("desktop.update-tmp");
        if std::fs::write(&tmp, rewritten).is_ok() && std::fs::rename(&tmp, &desktop).is_err() {
            let _ = std::fs::remove_file(&tmp);
        }
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn spawn_restart_after_exit(exe: PathBuf, pid: u32) {
    use std::os::unix::process::CommandExt;
    let mut command = std::process::Command::new("/bin/sh");
    command
        .arg("-c")
        .arg("while kill -0 \"$1\" 2>/dev/null; do sleep 0.2; done; exec \"$2\" >/dev/null 2>&1")
        .arg("weeegus-restart")
        .arg(pid.to_string())
        .arg(&exe)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null());
    // Détache le processus de redémarrage pour qu'il survive à la fermeture de Weeegus.
    unsafe {
        command.pre_exec(|| {
            libc::setsid();
            Ok(())
        });
    }
    if let Err(err) = command.spawn() {
        crate::state::log_line(&crate::paths::StoragePaths::resolve(), "update", &format!("redémarrage impossible : {}", err));
    }
}

#[cfg(not(target_os = "windows"))]
fn schedule_app_exit(app: &AppHandle) {
    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(700));
        handle.exit(0);
    });
}

#[cfg(not(target_os = "windows"))]
fn install_appimage(app: &AppHandle, archive: &Path) -> Result<Value, String> {
    let Some(target) = std::env::var_os("APPIMAGE").map(PathBuf::from).filter(|p| !p.as_os_str().is_empty()) else {
        return Ok(json!({ "ok": false, "messageKey": "update.installArchiveInvalid", "message": "Chemin de l’AppImage introuvable." }));
    };
    let Some(parent) = target.parent() else {
        return Ok(json!({ "ok": false, "messageKey": "update.installWriteFailed", "message": "Dossier de l’AppImage introuvable." }));
    };
    let _ = parent;
    if let Err(err) = replace_file_atomically(archive, &target, 0o755) {
        return Ok(json!({
            "ok": false,
            "messageKey": "update.installWriteFailed",
            "message": format!("Écriture impossible : {}", err),
            "messageVars": { "detail": err.to_string() }
        }));
    }
    spawn_restart_after_exit(target, std::process::id());
    schedule_app_exit(app);
    Ok(json!({
        "ok": true,
        "messageKey": "update.installSuccessRestart",
        "message": "Mise à jour installée. Weeegus redémarre…",
        "restarted": true,
        "channel": CHANNEL_APPIMAGE
    }))
}

#[cfg(not(target_os = "windows"))]
fn install_tarball(app: &AppHandle, state: &Arc<AppState>, archive: &Path) -> Result<Value, String> {
    if !archive.to_string_lossy().to_ascii_lowercase().ends_with(".tar.gz") {
        return Ok(json!({ "ok": false, "messageKey": "update.installArchiveInvalid", "message": "Le paquet de mise à jour n’est pas une archive .tar.gz." }));
    }
    let update_dir = state.paths.update_dir();
    let staging = update_dir.join(format!("staging-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&staging);
    let extracted = match extract_tarball_update(archive, &staging) {
        Ok(value) => value,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&staging);
            crate::state::log_line(&state.paths, "update", &format!("archive refusée : {}", err));
            return Ok(json!({
                "ok": false,
                "messageKey": "update.installArchiveInvalid",
                "message": format!("Archive de mise à jour invalide : {}", err),
                "messageVars": { "detail": err }
            }));
        }
    };
    let channel = install_channel();
    let exe = match std::env::current_exe() {
        Ok(path) => std::fs::canonicalize(&path).unwrap_or(path),
        Err(err) => {
            let _ = std::fs::remove_dir_all(&staging);
            return Ok(json!({ "ok": false, "messageKey": "update.installWriteFailed", "message": format!("Binaire courant introuvable : {}", err) }));
        }
    };
    if exe.parent().is_none() {
        let _ = std::fs::remove_dir_all(&staging);
        return Ok(json!({ "ok": false, "messageKey": "update.installWriteFailed", "message": "Dossier d’installation introuvable." }));
    }
    // Remplacement atomique : l'ancien binaire reste valide tant que le processus courant vit.
    if let Err(err) = replace_file_atomically(&extracted.binary, &exe, 0o755) {
        let _ = std::fs::remove_dir_all(&staging);
        crate::state::log_line(&state.paths, "update", &format!("remplacement du binaire impossible : {}", err));
        return Ok(json!({
            "ok": false,
            "messageKey": "update.installWriteFailed",
            "message": format!("Écriture impossible : {}", err),
            "messageVars": { "detail": err.to_string() }
        }));
    }
    if channel == CHANNEL_TARBALL {
        if let Err(err) = update_user_desktop_files(&extracted.icons, &exe) {
            crate::state::log_line(&state.paths, "update", &format!("mise à jour des icônes/raccourci ignorée : {}", err));
        }
    }
    let _ = std::fs::remove_dir_all(&staging);
    crate::state::log_line(&state.paths, "update", &format!("mise à jour installée (canal {}) : {}", channel, exe.display()));
    spawn_restart_after_exit(exe, std::process::id());
    schedule_app_exit(app);
    Ok(json!({
        "ok": true,
        "messageKey": "update.installSuccessRestart",
        "message": "Mise à jour installée. Weeegus redémarre…",
        "restarted": true,
        "channel": channel
    }))
}

pub fn install(app: &AppHandle, state: &Arc<AppState>, file_path: String, _options: Value) -> Result<Value, String> {
    let path = PathBuf::from(&file_path);
    #[cfg(target_os = "windows")]
    {
        if !path.is_file() {
            return Ok(json!({ "ok": false, "messageKey": "update.installArchiveMissing", "message": "Package de mise à jour introuvable." }));
        }
        // Lancement de l'updater compagnon s'il est présent à côté de l'exécutable.
        let updater = state.paths.app_root.join("updater.exe");
        if updater.is_file() {
            std::process::Command::new(&updater).arg(&file_path).spawn().map_err(|e| e.to_string())?;
            return Ok(json!({ "ok": true, "message": "Updater lancé." }));
        }
        return Ok(json!({ "ok": false, "messageKey": "update.service.updaterMissing", "message": "updater.exe est absent du dossier d'installation." }));
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = &path;
        let channel = install_channel();
        match channel {
            CHANNEL_FLATPAK | CHANNEL_SYSTEM => {
                let key = if channel == CHANNEL_FLATPAK { "update.managedByFlatpak" } else { "update.managedBySystem" };
                return Ok(json!({ "ok": false, "managedBy": channel, "messageKey": key, "message": "" }));
            }
            CHANNEL_DEV => {
                return Ok(json!({
                    "ok": false,
                    "pendingExternalUpdater": false,
                    "messageKey": "update.installDevBuild",
                    "message": "L’installation automatique n’est pas disponible pour une version de développement."
                }));
            }
            _ => {}
        }
        if !path.is_file() {
            return Ok(json!({ "ok": false, "messageKey": "update.installArchiveMissing", "message": "Package de mise à jour introuvable." }));
        }
        // Le paquet doit provenir du dossier de mise à jour de Weeegus (jamais un chemin arbitraire).
        let update_dir = state.paths.update_dir();
        let canonical_path = match std::fs::canonicalize(&path) {
            Ok(value) => value,
            Err(_) => return Ok(json!({ "ok": false, "messageKey": "update.installArchiveMissing", "message": "Package de mise à jour introuvable." })),
        };
        let canonical_dir = match std::fs::canonicalize(&update_dir) {
            Ok(value) => value,
            Err(_) => return Ok(json!({ "ok": false, "messageKey": "update.installArchiveInvalid", "message": "Dossier de mise à jour introuvable." })),
        };
        if !canonical_path.starts_with(&canonical_dir) {
            return Ok(json!({ "ok": false, "messageKey": "update.installArchiveInvalid", "message": "Le paquet de mise à jour doit provenir du dossier de mise à jour de Weeegus." }));
        }
        if let Err(err) = verify_update_sidecar(&canonical_path) {
            let (key, message) = match err {
                SidecarError::Missing => ("update.installChecksumMissing", "L’empreinte SHA-256 du paquet téléchargé est introuvable. Relancez le téléchargement."),
                SidecarError::Invalid => ("update.installChecksumMismatch", "L’empreinte SHA-256 du paquet téléchargé est invalide. Relancez le téléchargement."),
                SidecarError::Mismatch => ("update.installChecksumMismatch", "Le paquet téléchargé ne correspond plus à l’empreinte SHA-256 vérifiée."),
            };
            return Ok(json!({ "ok": false, "messageKey": key, "message": message }));
        }
        if channel == CHANNEL_APPIMAGE {
            return install_appimage(app, &canonical_path);
        }
        install_tarball(app, state, &canonical_path)
    }
}

trait EmitExt {
    fn emit_update_progress(&self, downloaded: u64, total: u64) -> Result<(), String>;
}
impl EmitExt for AppHandle {
    fn emit_update_progress(&self, downloaded: u64, total: u64) -> Result<(), String> {
        crate::state::emit_update_progress(self, downloaded, total);
        Ok(())
    }
}
