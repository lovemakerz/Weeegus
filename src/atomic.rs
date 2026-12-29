//! Écritures JSON atomiques durables (fichier temporaire + fsync + renommage + copie précédente).

use serde_json::Value;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

pub fn json_text(value: &Value) -> String {
    format!("{}\n", serde_json::to_string_pretty(value).unwrap_or_else(|_| "null".into()))
}

pub fn backup_path_for(path: &Path) -> PathBuf {
    let mut name = path.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(".previous");
    path.with_file_name(name)
}

pub fn temp_path_for(path: &Path) -> PathBuf {
    let mut name = path.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(format!(".tmp-{}", std::process::id()));
    path.with_file_name(name)
}

/// Écrit un fichier de façon durable (fsync). Crée les dossiers parents.
pub fn write_bytes_durable(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = temp_path_for(path);
    {
        let mut f = File::create(&tmp)?;
        f.write_all(bytes)?;
        let _ = f.sync_all();
    }
    // conserve l'ancienne version valide avant remplacement
    if path.exists() {
        let prev = backup_path_for(path);
        let _ = fs::copy(path, &prev);
    }
    fs::rename(&tmp, path)?;
    if let Some(parent) = path.parent() {
        if let Ok(dir) = File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

pub fn write_json_atomic(path: &Path, value: &Value) -> std::io::Result<()> {
    write_bytes_durable(path, json_text(value).as_bytes())
}

/// Récupération : si le fichier principal est absent/corrompu et que la copie précédente est valide, la restaure.
pub fn recover_json_file(path: &Path) -> Option<String> {
    if let Ok(raw) = fs::read_to_string(path) {
        if serde_json::from_str::<Value>(&raw).is_ok() {
            return Some(raw);
        }
    }
    let prev = backup_path_for(path);
    if let Ok(raw) = fs::read_to_string(&prev) {
        if serde_json::from_str::<Value>(&raw).is_ok() {
            let _ = fs::copy(&prev, path);
            return Some(raw);
        }
    }
    None
}
