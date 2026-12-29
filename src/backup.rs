//! Sauvegarde complète Weeegus — format ZIP/ZIP64 en flux (format 3) avec manifeste versionné,
//! SHA-256 par fichier, validation des chemins et import des anciennes sauvegardes JSON v1/v2.
//! Corrige l'incident `RangeError: Invalid string length` (document JSON/Base64 monolithique).

use crate::data::*;
use crate::paths::StoragePaths;
use crate::util::*;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const BACKUP_FORMAT_VERSION_V3: i64 = 3;
pub const BACKUP_KIND: &str = "weegus-full-backup";
const MAX_ENTRIES: usize = 1_000_000;
const MAX_ENTRY_UNCOMPRESSED: u64 = 8 * 1024 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED: u64 = 128 * 1024 * 1024 * 1024;

fn should_skip_entry(name: &str) -> bool {
    let re = regex::Regex::new(r"(?i)^\.weegus-(?:write\.tmp|swap-old|previous(?:\.tmp)?|lock)$").unwrap();
    if re.is_match(name) {
        return true;
    }
    let surv = regex::Regex::new(r"(?i)^\.weegus-survival-(?:state|key)\.json(?:\.|$)").unwrap();
    if surv.is_match(name) {
        return true;
    }
    // fichiers temporaires de notre ZIP d'export
    if name.ends_with(".tmp") || name.contains(".tmp-") {
        return true;
    }
    false
}

fn managed_roots(paths: &StoragePaths) -> Vec<(String, PathBuf)> {
    vec![
        ("data".to_string(), paths.data_dir.clone()),
        ("artworks".to_string(), paths.artwork_dir.clone()),
        ("cache/scraped-artworks".to_string(), paths.scraped_artwork_dir()),
        ("cache/prepared-artworks".to_string(), paths.prepared_artwork_dir()),
        ("cache/animated-covers-v3".to_string(), paths.animated_covers_dir()),
    ]
}

fn collect_backup_files(paths: &StoragePaths, exclude: Option<&Path>) -> Vec<(String, PathBuf, u64, String)> {
    // (relative, absolute, size, modifiedAt iso)
    let mut files: Vec<(String, PathBuf, u64, String)> = Vec::new();
    for (rel_root, root) in managed_roots(paths) {
        if !root.exists() {
            continue;
        }
        for entry in walkdir::WalkDir::new(&root).follow_links(false).into_iter().filter_map(|e| e.ok()) {
            if !entry.file_type().is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            if should_skip_entry(&name) {
                continue;
            }
            let abs = entry.path().to_path_buf();
            if let Some(ex) = exclude {
                if lexical_normalize(&abs) == lexical_normalize(ex) {
                    continue;
                }
            }
            // exclut le fichier de sauvegarde en cours s'il est dans un dossier géré
            let Ok(rel) = abs.strip_prefix(&root) else { continue };
            let rel_str = format!("{}/{}", rel_root, to_forward_slashes(&rel.to_string_lossy()));
            if !is_allowed_backup_relative_path(&rel_str) {
                continue;
            }
            let Ok(meta) = fs::metadata(&abs) else { continue };
            if !meta.is_file() {
                continue;
            }
            let modified = meta
                .modified()
                .ok()
                .map(|t| chrono::DateTime::<chrono::Utc>::from(t).to_rfc3339_opts(chrono::SecondsFormat::Millis, true))
                .unwrap_or_default();
            files.push((rel_str, abs, meta.len(), modified));
        }
    }
    files.sort_by(|a, b| a.0.cmp(&b.0));
    files
}

fn hash_file_streaming(path: &Path) -> std::io::Result<String> {
    let mut f = File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 1024 * 1024];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(hex::encode(hasher.finalize()))
}

/// Exporte une sauvegarde complète ZIP (format 3) en flux, sans jamais charger les médias en mémoire.
pub fn export_full_backup(paths: &StoragePaths, data_manager: &DataManager, target_path: &Path) -> Result<Value, String> {
    let target = lexical_normalize(target_path);
    if target.as_os_str().is_empty() {
        return Err("Chemin de sauvegarde invalide.".into());
    }
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Dossier de sauvegarde impossible : {}", e))?;
    }
    let data = data_manager.load()?;
    let stored_for_manifest = data_manager.serialize_data_paths(&data);
    let files = collect_backup_files(paths, Some(&target));
    let exported_at = now_iso();

    let mut entries_manifest: Vec<Value> = Vec::new();
    for (rel, abs, _size, modified) in &files {
        let sha = hash_file_streaming(abs).map_err(|e| format!("Lecture impossible pour {} : {}", rel, e))?;
        entries_manifest.push(json!({
            "path": rel,
            "size": fs::metadata(abs).map(|m| m.len()).unwrap_or(0),
            "sha256": sha,
            "modifiedAt": modified
        }));
    }

    let games = data.get("games").and_then(|g| g.as_array()).cloned().unwrap_or_default();
    let manifest = json!({
        "kind": BACKUP_KIND,
        "formatVersion": BACKUP_FORMAT_VERSION_V3,
        "schemaVersion": CURRENT_SCHEMA_VERSION,
        "appVersion": crate::paths::app_version(),
        "exportedAt": exported_at,
        "policy": {
            "mode": "complete-portable-user-data",
            "note": "Sauvegarde complète Weeegus : JSON normalisé, réglages, catégories, jeux, favoris des launchers, Weeegus Radio, états Steam, Easter Eggs, presets, artworks et médias gérés. Archive ZIP/ZIP64 en flux avec empreintes SHA-256 par fichier.",
            "roots": BACKUP_ALLOWED_ROOTS,
            "integrity": "sha256-per-file",
            "archive": "zip-streaming-zip64"
        },
        "summary": {
            "games": games.len(),
            "gameFavorites": games.iter().filter(|g| get_bool(g, "favorite")).count(),
            "launcherFavorites": data.pointer("/sourceUi/favoriteKeys").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
            "radioFavorites": data.pointer("/radio/favorites").and_then(|v| v.as_array()).map(|a| a.len()).unwrap_or(0),
            "categories": data.get("categories").and_then(|c| c.as_array()).map(|a| a.len()).unwrap_or(0),
            "settingsSections": data.get("settings").and_then(|s| s.as_object()).map(|m| { let mut k: Vec<String> = m.keys().cloned().collect(); k.sort(); k }).unwrap_or_default(),
            "files": entries_manifest.len(),
            "uncompressedBytes": files.iter().map(|f| f.2).sum::<u64>()
        },
        "entries": entries_manifest
    });

    let tmp_path = {
        let mut name = target.file_name().map(|n| n.to_os_string()).unwrap_or_else(|| "backup.weegusbackup".into());
        name.push(format!(".tmp-{}", std::process::id()));
        target.with_file_name(name)
    };
    let _ = fs::remove_file(&tmp_path);

    let write_result: Result<(), String> = (|| {
        let tmp_file = File::create(&tmp_path).map_err(|e| format!("Création de la sauvegarde impossible : {}", e))?;
        let mut zip = ZipWriter::new(tmp_file);
        let options = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .large_file(false);
        // manifest.json d'abord
        zip.start_file("manifest.json", options)
            .map_err(|e| format!("Écriture du manifeste impossible : {}", e))?;
        zip.write_all(crate::atomic::json_text(&manifest).as_bytes())
            .map_err(|e| format!("Écriture du manifeste impossible : {}", e))?;

        // données normalisées sérialisées (petit fichier JSON)
        let data_text = crate::atomic::json_text(&stored_for_manifest);
        zip.start_file("data/launcher_data.json", options.large_file(data_text.len() as u64 >= 4 * 1024 * 1024 * 1024))
            .map_err(|e| format!("Écriture des données impossible : {}", e))?;
        zip.write_all(data_text.as_bytes())
            .map_err(|e| format!("Écriture des données impossible : {}", e))?;

        let mut written_paths: Vec<String> = vec!["manifest.json".into(), "data/launcher_data.json".into()];
        for (rel, abs, size, _modified) in &files {
            // le fichier de données est déjà écrit depuis la version normalisée
            if rel == "data/launcher_data.json" {
                continue;
            }
            if written_paths.contains(rel) {
                continue;
            }
            written_paths.push(rel.clone());
            let opts = SimpleFileOptions::default()
                .compression_method(CompressionMethod::Deflated)
                .large_file(*size >= 4 * 1024 * 1024 * 1024);
            zip.start_file(rel.as_str(), opts)
                .map_err(|e| format!("Écriture de {} impossible : {}", rel, e))?;
            let mut src = File::open(abs).map_err(|e| format!("Lecture de {} impossible : {}", rel, e))?;
            let mut buf = vec![0u8; 1024 * 1024];
            loop {
                let n = src.read(&mut buf).map_err(|e| format!("Lecture de {} impossible : {}", rel, e))?;
                if n == 0 {
                    break;
                }
                zip.write_all(&buf[..n]).map_err(|e| format!("Écriture de {} impossible : {}", rel, e))?;
            }
        }
        let mut out_file = zip.finish().map_err(|e| format!("Finalisation de la sauvegarde impossible : {}", e))?;
        out_file.flush().map_err(|e| e.to_string())?;
        out_file.sync_all().map_err(|e| e.to_string())?;
        Ok(())
    })();

    if let Err(err) = write_result {
        let _ = fs::remove_file(&tmp_path);
        return Err(err);
    }
    // remplacement atomique
    let _ = fs::remove_file(&target);
    fs::rename(&tmp_path, &target).map_err(|e| format!("Installation de la sauvegarde impossible : {}", e))?;

    // mémorise le dernier chemin d'export dans les réglages
    let _ = data_manager.update_settings(&json!({ "backup": { "lastExportPath": target.to_string_lossy() } }));

    let summary = &manifest["summary"];
    Ok(json!({
        "filePath": target.to_string_lossy(),
        "games": summary["games"],
        "gameFavorites": summary["gameFavorites"],
        "launcherFavorites": summary["launcherFavorites"],
        "radioFavorites": summary["radioFavorites"],
        "categories": summary["categories"],
        "files": summary["files"],
        "exportedAt": exported_at,
        "formatVersion": BACKUP_FORMAT_VERSION_V3,
        "sizeBytes": fs::metadata(&target).map(|m| m.len()).unwrap_or(0)
    }))
}

fn validate_zip_relative_path(rel: &str) -> Result<String, String> {
    let clean = rel.replace('\\', "/");
    if clean.starts_with('/') || clean.contains('\0') || clean.contains(':') {
        return Err(format!("Chemin interdit dans la sauvegarde : {}.", rel));
    }
    let parts: Vec<&str> = clean.split('/').collect();
    if parts.iter().any(|p| *p == ".." || *p == "." || p.is_empty()) {
        return Err(format!("Chemin interdit dans la sauvegarde : {}.", rel));
    }
    if clean != "manifest.json" && clean != "data/launcher_data.json" && !is_allowed_backup_relative_path(&clean) {
        return Err(format!("Chemin interdit dans la sauvegarde : {}.", rel));
    }
    Ok(clean)
}

struct StagedBackup {
    stage_root: PathBuf,
    validated_files: Vec<String>,
    files_count: usize,
    source_ui_included: bool,
    document_data: Option<Value>,
    format_version: i64,
}

fn import_zip_backup(paths: &StoragePaths, archive_path: &Path) -> Result<StagedBackup, String> {
    let file = File::open(archive_path).map_err(|e| format!("Ouverture de la sauvegarde impossible : {}", e))?;
    let mut archive = ZipArchive::new(file).map_err(|_| "La sauvegarde Weeegus n’est pas une archive ZIP valide.".to_string())?;
    if archive.len() > MAX_ENTRIES {
        return Err("Sauvegarde refusée : nombre de fichiers excessif.".into());
    }
    // 1) manifeste
    let manifest: Value = {
        let mut mf = archive.by_name("manifest.json").map_err(|_| "Sauvegarde Weeegus sans manifeste.".to_string())?;
        if mf.size() > 16 * 1024 * 1024 {
            return Err("Manifeste de sauvegarde trop volumineux.".into());
        }
        let mut text = String::new();
        mf.read_to_string(&mut text).map_err(|e| format!("Manifeste illisible : {}", e))?;
        serde_json::from_str(&text).map_err(|_| "Manifeste de sauvegarde JSON invalide.".to_string())?
    };
    if get_str(&manifest, "kind") != BACKUP_KIND {
        return Err("Sauvegarde Weeegus complète invalide.".into());
    }
    let format_version = get_f64(&manifest, "formatVersion").unwrap_or(0.0) as i64;
    if format_version < 1 || format_version > BACKUP_FORMAT_VERSION_V3 {
        return Err(format!("Version de sauvegarde non prise en charge : {}.", format_version));
    }
    let entries = manifest.get("entries").and_then(|v| v.as_array()).cloned().unwrap_or_default();
    if entries.len() > MAX_ENTRIES {
        return Err("Sauvegarde refusée : nombre de fichiers excessif.".into());
    }

    let token = format!("{:x}-{:08x}", now_ms(), rand::random::<u32>());
    let stage_root = paths.portable_root.join(format!(".weegus-import-stage-{}", token));
    fs::create_dir_all(&stage_root).map_err(|e| format!("Dossier de staging impossible : {}", e))?;

    let result: Result<StagedBackup, String> = (|| {
        let mut expected: std::collections::HashMap<String, (String, u64)> = std::collections::HashMap::new();
        let mut validated_files: Vec<String> = Vec::new();
        for entry in &entries {
            let rel = validate_zip_relative_path(&get_str(entry, "path"))?;
            let sha = get_str(entry, "sha256").trim().to_lowercase();
            if sha.len() != 64 || !sha.chars().all(|c| c.is_ascii_hexdigit()) {
                return Err(format!("SHA-256 absent ou invalide pour {}.", rel));
            }
            if expected.contains_key(&rel) {
                return Err(format!("Fichier dupliqué dans la sauvegarde : {}.", rel));
            }
            expected.insert(rel.clone(), (sha, get_f64(entry, "size").unwrap_or(0.0) as u64));
            validated_files.push(rel);
        }
        // manifest et données principales doivent être couverts
        if !expected.contains_key("data/launcher_data.json") {
            return Err("Sauvegarde Weeegus sans données restauratrices.".into());
        }

        // 2) extraction contrôlée, en flux, avec vérification SHA-256
        let mut extracted: std::collections::HashSet<String> = std::collections::HashSet::new();
        let mut total_bytes: u64 = 0;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i).map_err(|e| format!("Archive corrompue : {}", e))?;
            let raw_name = entry.name().to_string();
            let rel = validate_zip_relative_path(&raw_name)?;
            if rel == "manifest.json" {
                continue;
            }
            // refuse les liens symboliques
            if let Some(mode) = entry.unix_mode() {
                if mode & 0o170000 == 0o120000 {
                    return Err(format!("Lien symbolique interdit dans la sauvegarde : {}.", rel));
                }
            }
            let (sha_expected, size_expected) = expected.get(&rel).cloned().ok_or_else(|| format!("Fichier non déclaré dans le manifeste : {}.", rel))?;
            if entry.size() > MAX_ENTRY_UNCOMPRESSED {
                return Err(format!("Fichier trop volumineux dans la sauvegarde : {}.", rel));
            }
            if entry.size() != size_expected {
                return Err(format!("Taille incohérente pour {}.", rel));
            }
            let out_path = stage_root.join(&rel);
            if !path_is_inside(&out_path, &stage_root) {
                return Err(format!("Chemin de staging invalide : {}.", rel));
            }
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("Staging impossible : {}", e))?;
            }
            let mut out = File::create(&out_path).map_err(|e| format!("Écriture de staging impossible pour {} : {}", rel, e))?;
            let mut hasher = Sha256::new();
            let mut buf = vec![0u8; 1024 * 1024];
            let mut written: u64 = 0;
            loop {
                let n = entry.read(&mut buf).map_err(|e| format!("Lecture de {} impossible : {}", rel, e))?;
                if n == 0 {
                    break;
                }
                written += n as u64;
                total_bytes += n as u64;
                if written > MAX_ENTRY_UNCOMPRESSED || total_bytes > MAX_TOTAL_UNCOMPRESSED {
                    return Err("Sauvegarde refusée : limites de décompression dépassées.".into());
                }
                hasher.update(&buf[..n]);
                out.write_all(&buf[..n]).map_err(|e| format!("Écriture de {} impossible : {}", rel, e))?;
            }
            out.flush().map_err(|e| e.to_string())?;
            let sha_actual = hex::encode(hasher.finalize());
            if sha_actual != sha_expected {
                return Err(format!("SHA-256 incorrect pour {}.", rel));
            }
            extracted.insert(rel);
        }
        for rel in expected.keys() {
            if !extracted.contains(rel) {
                return Err(format!("Fichier manquant dans l’archive : {}.", rel));
            }
        }

        // 3) validation des données
        let staged_data_text = fs::read_to_string(stage_root.join("data/launcher_data.json")).map_err(|e| format!("Données de sauvegarde illisibles : {}", e))?;
        let staged_data: Value = serde_json::from_str(&staged_data_text).map_err(|_| "Les données de la sauvegarde ne sont pas un JSON valide.".to_string())?;
        if !staged_data.get("games").map(|v| v.is_array()).unwrap_or(false) || !staged_data.get("categories").map(|v| v.is_array()).unwrap_or(false) {
            return Err("Les données principales de la sauvegarde sont incohérentes.".into());
        }
        let source_ui_included = staged_data.get("sourceUi").map(|s| s.is_object() && get_f64(s, "version").unwrap_or(0.0) >= 1.0).unwrap_or(false);

        // rebase des chemins gérés
        let dm = DataManager::new(paths.clone());
        let file_list: Vec<String> = extracted.iter().cloned().filter(|p| p != "data/launcher_data.json").collect();
        let rebased = dm.rebase_backup_document_managed_paths(&staged_data, &file_list);
        let hydrated = dm.hydrate_data_paths(&rebased);
        let normalized = normalize_data(&hydrated)?;
        let stored = dm.serialize_data_paths(&normalized);
        crate::atomic::write_json_atomic(&stage_root.join("data/launcher_data.json"), &stored).map_err(|e| format!("Écriture des données de staging impossible : {}", e))?;
        // relit et renormalise pour valider
        let verify = fs::read_to_string(stage_root.join("data/launcher_data.json")).map_err(|e| e.to_string())?;
        let verify_val: Value = serde_json::from_str(&verify).map_err(|e| e.to_string())?;
        normalize_data(&verify_val)?;

        Ok(StagedBackup {
            stage_root: stage_root.clone(),
            files_count: validated_files.len(),
            validated_files,
            source_ui_included,
            document_data: None,
            format_version,
        })
    })();

    match result {
        Ok(s) => Ok(s),
        Err(e) => {
            let _ = fs::remove_dir_all(&stage_root);
            Err(e)
        }
    }
}

fn import_legacy_json_backup(paths: &StoragePaths, json_path: &Path) -> Result<StagedBackup, String> {
    let raw = fs::read_to_string(json_path).map_err(|e| format!("Lecture de la sauvegarde impossible : {}", e))?;
    let document: Value = serde_json::from_str(&raw).map_err(|_| "La sauvegarde Weeegus n’est pas un JSON valide.".to_string())?;
    let dm = DataManager::new(paths.clone());
    let validated = dm.validate_backup_document(&document)?;
    let format_version = get_f64(&validated, "formatVersion").unwrap_or(1.0) as i64;
    let source_ui_included = get_bool(&validated, "sourceUiIncluded");
    let files = validated.get("validatedFiles").and_then(|v| v.as_array()).cloned().unwrap_or_default();

    let token = format!("{:x}-{:08x}", now_ms(), rand::random::<u32>());
    let stage_root = paths.portable_root.join(format!(".weegus-import-stage-{}", token));
    fs::create_dir_all(&stage_root).map_err(|e| format!("Dossier de staging impossible : {}", e))?;
    let result: Result<StagedBackup, String> = (|| {
        let mut rel_paths = Vec::new();
        for file in &files {
            let rel = get_str(file, "relativePath");
            let out_path = stage_root.join(&rel);
            if !path_is_inside(&out_path, &stage_root) {
                return Err(format!("Chemin de staging invalide : {}.", rel));
            }
            if let Some(parent) = out_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let bytes = decode_legacy_buffer(file)?;
            fs::write(&out_path, &bytes).map_err(|e| format!("Écriture de staging impossible : {}", e))?;
            rel_paths.push(rel);
        }
        let stored = validated.get("storedData").cloned().unwrap_or_else(|| json!({}));
        crate::atomic::write_json_atomic(&stage_root.join("data/launcher_data.json"), &stored).map_err(|e| e.to_string())?;
        Ok(StagedBackup {
            stage_root: stage_root.clone(),
            validated_files: rel_paths,
            files_count: files.len(),
            source_ui_included,
            document_data: None,
            format_version,
        })
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&stage_root);
    }
    result
}

fn decode_legacy_buffer(file: &Value) -> Result<Vec<u8>, String> {
    use base64::Engine;
    let rel = get_str(file, "relativePath");
    let encoding = {
        let e = get_str(file, "encoding");
        if e.is_empty() { "base64".into() } else { e.to_lowercase() }
    };
    let content = get_str(file, "content");
    let buffer: Vec<u8> = if encoding == "base64" {
        let compact: String = content.chars().filter(|c| !c.is_whitespace()).collect();
        if !compact.is_empty() && (compact.len() % 4 != 0 || !compact.chars().all(|c| c.is_ascii_alphanumeric() || c == '+' || c == '/' || c == '=')) {
            return Err(format!("Contenu Base64 invalide pour {}.", rel));
        }
        base64::engine::general_purpose::STANDARD.decode(compact.as_bytes()).map_err(|_| format!("Contenu Base64 corrompu pour {}.", rel))?
    } else if encoding == "utf8" || encoding == "utf-8" {
        content.into_bytes()
    } else {
        return Err(format!("Encodage de sauvegarde non pris en charge : {}.", encoding));
    };
    if let Some(declared) = get_f64(file, "size") {
        if declared >= 0.0 && buffer.len() as f64 != declared.round() {
            return Err(format!("Taille incohérente pour {}.", rel));
        }
    }
    let expected = get_str(file, "sha256").trim().to_lowercase();
    if !expected.is_empty() {
        let actual = hex::encode(Sha256::digest(&buffer));
        if actual != expected {
            return Err(format!("SHA-256 incorrect pour {}.", rel));
        }
    }
    Ok(buffer)
}

/// Importe une sauvegarde Weeegus (ZIP format 3 ou JSON v1/v2). Retourne les métadonnées d'import.
pub fn import_full_backup(paths: &StoragePaths, data_manager: &DataManager, source_path: &Path) -> Result<Value, String> {
    if !source_path.is_file() {
        return Err("Fichier de sauvegarde introuvable.".into());
    }
    // détection du format par signature
    let mut magic = [0u8; 4];
    {
        let mut f = File::open(source_path).map_err(|e| e.to_string())?;
        let n = f.read(&mut magic).unwrap_or(0);
        if n == 0 {
            return Err("Fichier de sauvegarde vide.".into());
        }
    }
    let staged = if magic == [0x50, 0x4b, 0x03, 0x04] || magic == [0x50, 0x4b, 0x05, 0x06] {
        import_zip_backup(paths, source_path)?
    } else {
        import_legacy_json_backup(paths, source_path)?
    };
    let result: Result<Value, String> = (|| {
        // sauvegarde automatique préalable (ZIP format 3) avant tout remplacement
        let backup_dir = paths.portable_root.join("backups");
        fs::create_dir_all(&backup_dir).map_err(|e| format!("Dossier de sauvegarde automatique impossible : {}", e))?;
        let stamp = now_iso().replace([':', '.'], "-");
        let auto_backup = backup_dir.join(format!("auto-avant-import-{}.weegusbackup", stamp));
        let auto_meta = export_full_backup(paths, data_manager, &auto_backup)
            .map_err(|e| format!("Sauvegarde automatique préalable impossible : {}", e))?;
        let automatic_backup_path = get_str(&auto_meta, "filePath");

        data_manager.swap_staged_backup_roots(&staged.stage_root)?;

        let saved = data_manager.load()?;
        let repaired = data_manager.repair_hydrated_artwork_references(&saved, true, true);
        let mut repaired = repaired;
        if !staged.source_ui_included {
            if let Some(obj) = repaired.as_object_mut() {
                obj.insert("sourceUi".into(), create_default_source_ui_data());
            }
        }
        let saved = data_manager.save(&repaired)?;
        let games = saved.get("games").and_then(|g| g.as_array()).map(|a| a.len()).unwrap_or(0);
        let categories = saved.get("categories").and_then(|c| c.as_array()).map(|a| a.len()).unwrap_or(0);
        Ok(json!({
            "filePath": source_path.to_string_lossy(),
            "data": saved,
            "games": games,
            "categories": categories,
            "files": staged.files_count,
            "automaticBackupPath": automatic_backup_path,
            "importedAt": now_iso(),
            "formatVersion": staged.format_version,
            "validatedFiles": staged.validated_files
        }))
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&staged.stage_root);
    }
    result
}
