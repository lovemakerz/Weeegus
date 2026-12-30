//! Animated Covers Engine V3 (portage de `animatedCoverEngineService.js`) :
//! détection binaire des covers animées, cache par hash SHA-256 dans `cache/animated-covers-v3`,
//! poster WebP + animation WebM VP9 générés via ffmpeg.

use crate::media;
use crate::paths::StoragePaths;
use crate::util::*;
use regex::Regex;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;

pub const ENGINE_VERSION: i64 = 3;
pub const POSTER_REVISION: i64 = 3;
pub const ANIMATION_REVISION: i64 = 2;
pub const WEBP_BRIDGE_REVISION: i64 = 2;
pub const FAILURE_RETRY_REVISION: i64 = 2;
const CACHE_FOLDER: &str = "animated-covers-v3";
const METADATA_FILE: &str = "metadata.json";
const SOURCE_INDEX_FILE: &str = "source-index.json";
const POSTER_FILE: &str = "poster.webp";
const ANIMATION_FILE: &str = "animation.webm";
const OUTPUT_MAX_WIDTH: u32 = 480;
const OUTPUT_MAX_FPS: u32 = 24;

fn buffer_is_animated_png(bytes: &[u8]) -> bool {
    if bytes.len() < 33 || &bytes[..8] != b"\x89PNG\r\n\x1a\n" {
        return false;
    }
    let mut offset = 8usize;
    while offset + 12 <= bytes.len() {
        let len = u32::from_be_bytes([bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]]) as usize;
        let chunk_type = &bytes[offset + 4..offset + 8];
        if chunk_type == b"acTL" {
            return true;
        }
        if chunk_type == b"IDAT" || chunk_type == b"IEND" {
            return false;
        }
        offset = offset.saturating_add(12).saturating_add(len);
    }
    false
}

fn buffer_is_animated_webp(bytes: &[u8]) -> bool {
    if bytes.len() < 20 || &bytes[0..4] != b"RIFF" || &bytes[8..12] != b"WEBP" {
        return false;
    }
    let mut offset = 12usize;
    while offset + 8 <= bytes.len() {
        let chunk_type = &bytes[offset..offset + 4];
        let chunk_len = u32::from_le_bytes([bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]]) as usize;
        let data_offset = offset + 8;
        if chunk_type == b"ANIM" || chunk_type == b"ANMF" {
            return true;
        }
        if chunk_type == b"VP8X" && chunk_len >= 1 && data_offset < bytes.len() && (bytes[data_offset] & 0x02) != 0 {
            return true;
        }
        let padded = chunk_len + (chunk_len % 2);
        offset = data_offset.saturating_add(padded);
    }
    false
}

fn read_head(path: &Path, max: usize) -> Option<Vec<u8>> {
    let mut f = std::fs::File::open(path).ok()?;
    let mut buf = vec![0u8; max];
    let n = f.read(&mut buf).ok()?;
    buf.truncate(n);
    Some(buf)
}

fn detect_animated(path: &str, ext: &str) -> bool {
    let clean = path.split(['?', '#']).next().unwrap_or("");
    let p = Path::new(clean);
    match ext {
        ".webm" => read_head(p, 4).map(|b| b == [0x1a, 0x45, 0xdf, 0xa3]).unwrap_or(false),
        ".gif" => read_head(p, 6).map(|b| b == b"GIF87a" || b == b"GIF89a").unwrap_or(false),
        ".webp" => read_head(p, 64 * 1024).map(|b| buffer_is_animated_webp(&b)).unwrap_or(false),
        ".png" => read_head(p, 64 * 1024).map(|b| buffer_is_animated_png(&b)).unwrap_or(false),
        _ => false,
    }
}

/// Détection binaire réelle (le nom du fichier n'est jamais une preuve).
pub fn is_animated_cover_path(file_path: &str) -> bool {
    let clean = file_path.split(['?', '#']).next().unwrap_or("");
    let ext = extension_of(clean);
    if ![".gif", ".webp", ".webm", ".png"].contains(&ext.as_str()) {
        return false;
    }
    match std::fs::metadata(clean) {
        Ok(meta) if meta.is_file() => detect_animated(clean, &ext),
        _ => false,
    }
}

pub fn resolve_ffmpeg() -> Option<String> {
    if let Ok(explicit) = std::env::var("WEEGUS_FFMPEG_PATH") {
        if !explicit.trim().is_empty() && Path::new(explicit.trim()).exists() {
            return Some(explicit.trim().to_string());
        }
    }
    which::which("ffmpeg").ok().map(|p| p.to_string_lossy().to_string())
}

pub struct AnimatedCoverEngine {
    pub paths: StoragePaths,
    pub root_dir: PathBuf,
    source_index_path: PathBuf,
    source_index: Mutex<Value>,
    pub cancelled: AtomicBool,
    pub game_mode: AtomicBool,
    cancellation_epoch: AtomicU64,
    active_children: Mutex<Vec<u32>>,
    run_lock: Mutex<()>,
    ffmpeg: Option<String>,
}

#[derive(Clone)]
pub struct ProgressSink {
    pub callback: std::sync::Arc<dyn Fn(Value) + Send + Sync>,
}

impl ProgressSink {
    pub fn none() -> Self {
        Self { callback: std::sync::Arc::new(|_| {}) }
    }
    pub fn emit(&self, stage: &str, percent: f64, details: Value) {
        let mut obj = details.as_object().cloned().unwrap_or_default();
        obj.insert("stage".into(), json!(stage));
        obj.insert("percent".into(), json!(percent.clamp(0.0, 100.0)));
        (self.callback)(Value::Object(obj));
    }
}

impl AnimatedCoverEngine {
    pub fn new(paths: StoragePaths) -> Self {
        let root = paths.cache_dir.join(CACHE_FOLDER);
        let _ = std::fs::create_dir_all(&root);
        let source_index_path = root.join(SOURCE_INDEX_FILE);
        let index = std::fs::read_to_string(&source_index_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .filter(|v| get_f64(v, "version").unwrap_or(0.0) == 2.0 && v.get("items").map(|i| i.is_object()).unwrap_or(false))
            .unwrap_or_else(|| json!({ "version": 2, "items": {} }));
        Self {
            paths,
            root_dir: root,
            source_index_path,
            source_index: Mutex::new(index),
            cancelled: AtomicBool::new(false),
            game_mode: AtomicBool::new(false),
            cancellation_epoch: AtomicU64::new(0),
            active_children: Mutex::new(Vec::new()),
            run_lock: Mutex::new(()),
            ffmpeg: resolve_ffmpeg(),
        }
    }

    pub fn converter_ready(&self) -> bool {
        self.ffmpeg.is_some()
    }

    fn canonical_source_key(&self, file_path: &str) -> String {
        let resolved = lexical_normalize(Path::new(file_path)).to_string_lossy().to_string();
        if cfg!(windows) { resolved.to_lowercase() } else { resolved }
    }

    fn persist_source_index(&self) {
        if let Ok(index) = self.source_index.lock() {
            let _ = crate::atomic::write_json_atomic(&self.source_index_path, &index);
        }
    }

    fn hash_for_source(&self, source_path: &str, size: u64, mtime_ms: i64) -> (String, bool) {
        let key = self.canonical_source_key(source_path);
        {
            let idx = self.source_index.lock().unwrap();
            if let Some(item) = idx.get("items").and_then(|i| i.get(&key)) {
                let indexed_hash = get_str(item, "hash");
                let indexed_size = get_f64(item, "size").unwrap_or(-1.0);
                let indexed_mtime = get_f64(item, "mtimeMs").unwrap_or(-1.0);
                if !indexed_hash.is_empty() && indexed_size == size as f64 && indexed_mtime == mtime_ms as f64 {
                    return (indexed_hash, false);
                }
            }
        }
        let hash = match std::fs::read(source_path) {
            Ok(bytes) => hex::encode(Sha256::digest(&bytes)),
            Err(_) => {
                use std::io::Read as _;
                let mut f = match std::fs::File::open(source_path) {
                    Ok(f) => f,
                    Err(_) => return (String::new(), false),
                };
                let mut hasher = Sha256::new();
                let mut buf = vec![0u8; 1024 * 1024];
                loop {
                    match f.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => hasher.update(&buf[..n]),
                    }
                }
                hex::encode(hasher.finalize())
            }
        };
        {
            let mut idx = self.source_index.lock().unwrap();
            if let Some(items) = idx.get_mut("items").and_then(|i| i.as_object_mut()) {
                items.insert(key, json!({ "hash": hash, "size": size, "mtimeMs": mtime_ms, "sourcePath": source_path }));
            }
        }
        (hash, true)
    }

    fn record_paths(&self, hash: &str) -> (PathBuf, PathBuf, PathBuf, PathBuf) {
        let record_dir = self.root_dir.join(&hash[..2.min(hash.len())]).join(hash);
        (
            record_dir.clone(),
            record_dir.join(METADATA_FILE),
            record_dir.join(POSTER_FILE),
            record_dir.join(ANIMATION_FILE),
        )
    }

    fn resolve_source(&self, candidate: &str) -> Result<(PathBuf, String), (String, String)> {
        let resolved = media::resolve_allowed_local_media(&self.paths, candidate)
            .ok_or_else(|| ("Cover animée absente ou non autorisée.".to_string(), "WEEGUS_ANIMATED_COVER_SOURCE_MISSING".to_string()))?;
        let resolved_str = resolved.to_string_lossy().to_string();
        let ext = extension_of(&resolved_str);
        if !is_animated_cover_path(&resolved_str) {
            return Err(("Format animé non pris en charge.".to_string(), "WEEGUS_ANIMATED_COVER_FORMAT_UNSUPPORTED".to_string()));
        }
        Ok((resolved, ext))
    }

    fn metadata_for(&self, hash: &str, source_path: &str, size: u64, mtime_ms: i64, source_ext: &str, meta_path: &Path, poster: &Path, anim: &Path) -> Value {
        if let Ok(raw) = std::fs::read_to_string(meta_path) {
            if let Ok(existing) = serde_json::from_str::<Value>(&raw) {
                if get_f64(&existing, "engineVersion").unwrap_or(0.0) == ENGINE_VERSION as f64 && get_str(&existing, "sourceHash") == hash {
                    let mut m = existing.as_object().cloned().unwrap_or_default();
                    let status = m.get("status").map(js_string_or_empty).unwrap_or_default();
                    m.insert("engineVersion".into(), json!(ENGINE_VERSION));
                    m.insert("posterRevision".into(), json!(get_f64(&Value::Object(m.clone()), "posterRevision").unwrap_or(0.0) as i64));
                    m.insert("animationRevision".into(), json!(get_f64(&Value::Object(m.clone()), "animationRevision").unwrap_or(0.0) as i64));
                    let fr = {
                        let cur = get_f64(&Value::Object(m.clone()), "failureRevision").unwrap_or(0.0);
                        if cur == 0.0 && status == "error" { FAILURE_RETRY_REVISION as f64 } else { cur }
                    };
                    m.insert("failureRevision".into(), json!(fr as i64));
                    m.insert("sourcePath".into(), json!(source_path));
                    m.insert("sourceSize".into(), json!(size));
                    m.insert("sourceMtimeMs".into(), json!(mtime_ms));
                    m.insert("sourceExtension".into(), json!(source_ext));
                    m.insert("posterReady".into(), json!(poster.exists()));
                    m.insert("animationReady".into(), json!(anim.exists()));
                    return Value::Object(m);
                }
            }
        }
        let now = now_iso();
        json!({
            "engineVersion": ENGINE_VERSION,
            "posterRevision": 0,
            "animationRevision": 0,
            "failureRevision": 0,
            "sourceHash": hash,
            "sourcePath": source_path,
            "sourceSize": size,
            "sourceMtimeMs": mtime_ms,
            "sourceExtension": source_ext,
            "createdAt": now,
            "updatedAt": now,
            "converter": "ffmpeg",
            "status": "pending",
            "posterReady": poster.exists(),
            "animationReady": anim.exists(),
            "lastError": ""
        })
    }

    fn record_payload(&self, meta: &Value, record_dir: &Path, poster: &Path, anim: &Path) -> Value {
        let poster_ok = poster.exists();
        let anim_ok = anim.exists();
        let ready = poster_ok && anim_ok;
        let status = if ready { "ready".to_string() } else { let s = get_str(meta, "status"); if s.is_empty() { "pending".into() } else { s } };
        let fr = {
            let cur = get_f64(meta, "failureRevision").unwrap_or(0.0) as i64;
            if cur == 0 && get_str(meta, "status") == "error" { FAILURE_RETRY_REVISION } else { cur }
        };
        let prepared_at = {
            let a = get_str(meta, "preparedAt");
            if a.is_empty() { get_str(meta, "updatedAt") } else { a }
        };
        let converter = {
            let c = get_str(meta, "converter");
            if c.is_empty() { "ffmpeg".to_string() } else { c }
        };
        json!({
            "ok": ready,
            "engineVersion": ENGINE_VERSION,
            "posterRevision": get_f64(meta, "posterRevision").unwrap_or(0.0) as i64,
            "animationRevision": get_f64(meta, "animationRevision").unwrap_or(0.0) as i64,
            "failureRevision": fr,
            "sourceHash": get_str(meta, "sourceHash"),
            "sourcePath": get_str(meta, "sourcePath"),
            "recordDir": record_dir.to_string_lossy(),
            "posterPath": if poster_ok { poster.to_string_lossy().to_string() } else { String::new() },
            "animationPath": if anim_ok { anim.to_string_lossy().to_string() } else { String::new() },
            "preparedAt": prepared_at,
            "failedAt": get_str(meta, "failedAt"),
            "sourceSize": get_f64(meta, "sourceSize").unwrap_or(0.0),
            "sourceMtimeMs": get_f64(meta, "sourceMtimeMs").unwrap_or(0.0) as i64,
            "status": status,
            "needsPreparation": !ready,
            "converter": converter,
            "inputBridge": get_str(meta, "inputBridge"),
            "error": get_str(meta, "lastError")
        })
    }

    fn operation_cancelled(&self, epoch: u64) -> bool {
        self.game_mode.load(Ordering::SeqCst) || epoch != self.cancellation_epoch.load(Ordering::SeqCst)
    }

    fn run_ffmpeg(&self, args: &[String], epoch: u64, timeout_secs: u64) -> Result<(), (String, String)> {
        let exe = match &self.ffmpeg {
            Some(e) => e.clone(),
            None => return Err(("Le convertisseur de covers animées est absent.".into(), "WEEGUS_ANIMATED_COVER_CONVERTER_MISSING".into())),
        };
        if self.operation_cancelled(epoch) {
            return Err((
                "Préparation des covers interrompue.".into(),
                if self.game_mode.load(Ordering::SeqCst) { "WEEGUS_ANIMATED_COVER_SUSPENDED".into() } else { "WEEGUS_ANIMATED_COVER_CANCELLED".into() },
            ));
        }
        let mut cmd = Command::new(&exe);
        cmd.args(args)
            .current_dir(&self.root_dir)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let child = cmd.spawn().map_err(|e| (format!("Lancement du convertisseur impossible : {}", e), "WEEGUS_ANIMATED_COVER_CONVERTER_MISSING".into()))?;
        let pid = child.id();
        self.active_children.lock().unwrap().push(pid);
        let start = std::time::Instant::now();
        let mut child = child;
        // lecture stderr pour éviter tout blocage de pipe
        let stderr_handle = child.stderr.take().map(|mut err| {
            std::thread::spawn(move || {
                use std::io::Read;
                let mut out = Vec::new();
                let mut buf = [0u8; 4096];
                loop {
                    match err.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            if out.len() < 64 * 1024 {
                                out.extend_from_slice(&buf[..n]);
                            }
                        }
                    }
                }
                out
            })
        });
        let status = loop {
            match child.try_wait() {
                Ok(Some(st)) => break Ok(st),
                Ok(None) => {
                    if self.operation_cancelled(epoch) {
                        let _ = child.kill();
                        break Err(("Préparation des covers interrompue.".to_string(), "WEEGUS_ANIMATED_COVER_CANCELLED".to_string()));
                    }
                    if start.elapsed().as_secs() > timeout_secs {
                        let _ = child.kill();
                        break Err(("Conversion animée interrompue après expiration du délai.".to_string(), "WEEGUS_ANIMATED_COVER_TIMEOUT".to_string()));
                    }
                    std::thread::sleep(std::time::Duration::from_millis(40));
                }
                Err(e) => break Err((format!("Conversion animée échouée : {}", e), "WEEGUS_ANIMATED_COVER_CONVERSION_FAILED".to_string())),
            }
        };
        self.active_children.lock().unwrap().retain(|p| *p != pid);
        let stderr = stderr_handle.and_then(|h| h.join().ok()).map(|b| String::from_utf8_lossy(&b).to_string()).unwrap_or_default();
        match status {
            Ok(st) if st.success() => Ok(()),
            Ok(st) => {
                let clean: String = stderr
                    .lines()
                    .filter(|l| {
                        let t = l.trim();
                        let re = Regex::new(r"^(?:frame|fps|stream_|bitrate|total_size|out_time|dup_frames|drop_frames|speed|progress)=").unwrap();
                        !re.is_match(t)
                    })
                    .collect::<Vec<_>>()
                    .join("\n");
                let clean = clean.trim();
                let tail: String = clean.chars().rev().take(1200).collect::<String>().chars().rev().collect();
                Err((
                    format!("Conversion animée échouée ({}){}", st.code().unwrap_or(-1), if tail.is_empty() { String::new() } else { format!(" : {}", tail) }),
                    if self.operation_cancelled(epoch) { "WEEGUS_ANIMATED_COVER_CANCELLED".into() } else { "WEEGUS_ANIMATED_COVER_CONVERSION_FAILED".into() },
                ))
            }
            Err(e) => Err(e),
        }
    }

    fn probe_duration_ms(&self, source_path: &str) -> f64 {
        let exe = match &self.ffmpeg {
            Some(e) => e.clone(),
            None => return 0.0,
        };
        let output = Command::new(exe)
            .args(["-hide_banner", "-i", source_path])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .output();
        let text = match output {
            Ok(o) => String::from_utf8_lossy(&o.stderr).to_string(),
            Err(_) => return 0.0,
        };
        let re = Regex::new(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)").unwrap();
        match re.captures(&text) {
            Some(caps) => {
                let h: f64 = caps[1].parse().unwrap_or(0.0);
                let m: f64 = caps[2].parse().unwrap_or(0.0);
                let s: f64 = caps[3].parse().unwrap_or(0.0);
                ((h * 3600.0 + m * 60.0 + s) * 1000.0).round().max(0.0)
            }
            None => 0.0,
        }
    }

    fn atomic_replace(tmp: &Path, dest: &Path) -> Result<(), (String, String)> {
        let ok = std::fs::metadata(tmp).map(|m| m.len() > 0).unwrap_or(false);
        if !ok {
            return Err((format!("Média préparé vide ou absent : {}", tmp.display()), "WEEGUS_ANIMATED_COVER_CONVERSION_FAILED".into()));
        }
        let _ = std::fs::remove_file(dest);
        std::fs::rename(tmp, dest).map_err(|e| (format!("Installation du média préparé impossible : {}", e), "WEEGUS_ANIMATED_COVER_CONVERSION_FAILED".into()))
    }

    fn generate_poster(&self, source_path: &str, poster_path: &Path, epoch: u64, progress: &ProgressSink) -> Result<(), (String, String)> {
        progress.emit("poster", 28.0, json!({}));
        let tmp = poster_path.with_file_name(format!("{}.tmp-{}-{:x}.webp", poster_path.file_name().unwrap().to_string_lossy(), std::process::id(), rand::random::<u32>()));
        let duration_ms = self.probe_duration_ms(source_path);
        let duration_s = duration_ms / 1000.0;
        let seek = if duration_s > 0.0 {
            (duration_s * 0.45).min(6.0).min((duration_s - 0.15).max(0.0)).max(0.0)
        } else {
            0.9
        };
        let window = if duration_s >= 10.0 { 180 } else if duration_s >= 4.0 { 120 } else { 60 };
        let improved: Vec<String> = vec![
            "-y", "-hide_banner", "-loglevel", "error", "-ss", &format!("{:.3}", seek), "-i", source_path, "-vf",
            &format!("thumbnail={},scale='min(720,iw)':-2:flags=lanczos", window), "-frames:v", "1", "-c:v", "libwebp", "-quality", "86",
            &tmp.to_string_lossy(),
        ].into_iter().map(|s| s.to_string()).collect();
        let mut created = self.run_ffmpeg(&improved, epoch, 300).is_ok() && std::fs::metadata(&tmp).map(|m| m.len() > 0).unwrap_or(false);
        if !created {
            let legacy: Vec<String> = vec![
                "-y", "-hide_banner", "-loglevel", "error", "-i", source_path, "-vf", "thumbnail=60,scale='min(720,iw)':-2:flags=lanczos",
                "-frames:v", "1", "-c:v", "libwebp", "-quality", "86", &tmp.to_string_lossy(),
            ].into_iter().map(|s| s.to_string()).collect();
            created = self.run_ffmpeg(&legacy, epoch, 300).is_ok() && std::fs::metadata(&tmp).map(|m| m.len() > 0).unwrap_or(false);
        }
        let result = if created {
            Self::atomic_replace(&tmp, poster_path).map(|_| progress.emit("poster", 40.0, json!({})))
        } else {
            Err((format!("Poster V3 introuvable après conversion : {}", Path::new(source_path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()), "WEEGUS_ANIMATED_COVER_CONVERSION_FAILED".into()))
        };
        let _ = std::fs::remove_file(&tmp);
        result
    }

    fn generate_animation(&self, source_path: &str, animation_path: &Path, epoch: u64, progress: &ProgressSink) -> Result<(), (String, String)> {
        progress.emit("video", 42.0, json!({}));
        let tmp = animation_path.with_file_name(format!("{}.tmp-{}-{:x}.webm", animation_path.file_name().unwrap().to_string_lossy(), std::process::id(), rand::random::<u32>()));
        let args: Vec<String> = vec![
            "-y", "-hide_banner", "-loglevel", "error", "-i", source_path, "-an", "-vf",
            &format!("scale='min({},iw)':-2:flags=lanczos,fps={}", OUTPUT_MAX_WIDTH, OUTPUT_MAX_FPS),
            "-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "32", "-b:v", "0", "-deadline", "good", "-cpu-used", "5", "-row-mt", "1", "-threads", "2",
            &tmp.to_string_lossy(),
        ].into_iter().map(|s| s.to_string()).collect();
        let result = self.run_ffmpeg(&args, epoch, 300).and_then(|_| Self::atomic_replace(&tmp, animation_path));
        let _ = std::fs::remove_file(&tmp);
        if result.is_ok() {
            progress.emit("video", 95.0, json!({}));
        }
        result
    }

    pub fn prepare_one(&self, candidate: &str, force: bool, progress: &ProgressSink) -> Value {
        let _guard = self.run_lock.lock().unwrap();
        let (resolved_path, ext) = match self.resolve_source(candidate) {
            Ok(v) => v,
            Err((error, code)) => return json!({ "ok": false, "sourcePath": candidate, "status": "error", "error": error, "code": code }),
        };
        let resolved = resolved_path.to_string_lossy().to_string();
        progress.emit("analyzing", 3.0, json!({ "sourcePath": resolved }));
        let meta = match std::fs::metadata(&resolved_path) {
            Ok(m) => m,
            Err(e) => return json!({ "ok": false, "sourcePath": resolved, "status": "error", "error": format!("Cover animée illisible : {}", e), "code": "WEEGUS_ANIMATED_COVER_SOURCE_MISSING" }),
        };
        let size = meta.len();
        let mtime_ms = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
        let (hash, index_changed) = self.hash_for_source(&resolved, size, mtime_ms);
        if index_changed {
            self.persist_source_index();
        }
        if hash.len() < 2 {
            return json!({ "ok": false, "sourcePath": resolved, "status": "error", "error": "Empreinte de la cover impossible.", "code": "WEEGUS_ANIMATED_COVER_HASH_FAILED" });
        }
        let (record_dir, meta_path, poster_path, anim_path) = self.record_paths(&hash);
        let _ = std::fs::create_dir_all(&record_dir);
        let mut metadata = self.metadata_for(&hash, &resolved, size, mtime_ms, &ext, &meta_path, &poster_path, &anim_path);
        let current = self.record_payload(&metadata, &record_dir, &poster_path, &anim_path);
        let poster_outdated = get_f64(&metadata, "posterRevision").unwrap_or(0.0) as i64 != POSTER_REVISION;
        let animation_outdated = get_f64(&metadata, "animationRevision").unwrap_or(0.0) as i64 != ANIMATION_REVISION;
        if current["ok"].as_bool().unwrap_or(false) && !poster_outdated && !animation_outdated && !force {
            progress.emit("cached", 100.0, json!({ "sourcePath": resolved }));
            return current;
        }
        let epoch = self.cancellation_epoch.load(Ordering::SeqCst);
        if self.operation_cancelled(epoch) {
            return json!({ "ok": false, "sourcePath": resolved, "status": "error", "error": "Préparation des covers interrompue.", "code": "WEEGUS_ANIMATED_COVER_CANCELLED" });
        }
        if let Some(m) = metadata.as_object_mut() {
            m.insert("status".into(), json!("preparing"));
            m.insert("lastError".into(), json!(""));
            m.insert("updatedAt".into(), json!(now_iso()));
        }
        let _ = crate::atomic::write_json_atomic(&meta_path, &metadata);

        let needs_poster = !poster_path.exists() || poster_outdated || force;
        let needs_anim = !anim_path.exists() || animation_outdated || force;
        let outcome: Result<(), (String, String)> = (|| {
            if needs_poster {
                self.generate_poster(&resolved, &poster_path, epoch, progress)?;
            }
            if needs_anim {
                self.generate_animation(&resolved, &anim_path, epoch, progress)?;
            }
            Ok(())
        })();
        let now = now_iso();
        match outcome {
            Ok(()) => {
                if let Some(m) = metadata.as_object_mut() {
                    m.insert("status".into(), json!("ready"));
                    m.insert("posterRevision".into(), json!(POSTER_REVISION));
                    m.insert("animationRevision".into(), json!(ANIMATION_REVISION));
                    m.insert("failureRevision".into(), json!(0));
                    m.insert("posterReady".into(), json!(true));
                    m.insert("animationReady".into(), json!(true));
                    m.insert("preparedAt".into(), json!(now));
                    m.insert("updatedAt".into(), json!(now));
                    m.insert("lastError".into(), json!(""));
                    m.insert("failedAt".into(), json!(""));
                    m.insert("converter".into(), json!("ffmpeg"));
                    m.insert("inputBridge".into(), json!(""));
                }
                let _ = crate::atomic::write_json_atomic(&meta_path, &metadata);
                progress.emit("finalizing", 98.0, json!({ "sourcePath": resolved }));
                let payload = self.record_payload(&metadata, &record_dir, &poster_path, &anim_path);
                progress.emit("completed", 100.0, json!({ "sourcePath": resolved }));
                payload
            }
            Err((error, code)) => {
                let cancelled = code == "WEEGUS_ANIMATED_COVER_CANCELLED";
                if let Some(m) = metadata.as_object_mut() {
                    m.insert("status".into(), json!(if cancelled { "pending" } else { "error" }));
                    m.insert("failureRevision".into(), json!(if cancelled { 0 } else { FAILURE_RETRY_REVISION }));
                    m.insert("lastError".into(), json!(error));
                    m.insert("failedAt".into(), json!(if cancelled { "" } else { now.as_str() }));
                    m.insert("updatedAt".into(), json!(now));
                }
                let _ = crate::atomic::write_json_atomic(&meta_path, &metadata);
                let poster_ok = poster_path.exists();
                json!({
                    "ok": false,
                    "engineVersion": ENGINE_VERSION,
                    "sourceHash": hash,
                    "sourcePath": resolved,
                    "recordDir": record_dir.to_string_lossy(),
                    "posterPath": if poster_ok { poster_path.to_string_lossy().to_string() } else { String::new() },
                    "animationPath": "",
                    "status": "error",
                    "error": error,
                    "code": code,
                    "needsPreparation": true
                })
            }
        }
    }

    pub fn lookup_one(&self, candidate: &str) -> Value {
        let resolved_path = match media::resolve_allowed_local_media(&self.paths, candidate) {
            Some(p) => p,
            None => return json!({ "ok": false, "sourcePath": candidate, "cached": false, "status": "missing" }),
        };
        let resolved = resolved_path.to_string_lossy().to_string();
        if !is_animated_cover_path(&resolved) {
            return json!({ "ok": false, "sourcePath": resolved, "cached": false, "status": "missing", "error": "Format animé non pris en charge." });
        }
        let meta = match std::fs::metadata(&resolved_path) {
            Ok(m) => m,
            Err(_) => return json!({ "ok": false, "sourcePath": resolved, "cached": false, "status": "missing" }),
        };
        let size = meta.len();
        let mtime_ms = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
        let key = self.canonical_source_key(&resolved);
        let indexed_hash = {
            let idx = self.source_index.lock().unwrap();
            match idx.get("items").and_then(|i| i.get(&key)) {
                Some(item) if get_f64(item, "size") == Some(size as f64) && get_f64(item, "mtimeMs").map(|m| m as i64) == Some(mtime_ms) => get_str(item, "hash"),
                _ => String::new(),
            }
        };
        if indexed_hash.len() < 2 {
            return json!({ "ok": false, "sourcePath": resolved, "cached": false, "status": "missing" });
        }
        let (record_dir, meta_path, poster, anim) = self.record_paths(&indexed_hash);
        let metadata = match std::fs::read_to_string(&meta_path).ok().and_then(|r| serde_json::from_str::<Value>(&r).ok()) {
            Some(m) if !get_str(&m, "sourceHash").is_empty() => m,
            _ => return json!({ "ok": false, "sourcePath": resolved, "cached": false, "status": "missing" }),
        };
        let mut payload = self.record_payload(&metadata, &record_dir, &poster, &anim);
        if let Some(m) = payload.as_object_mut() {
            m.insert("cached".into(), json!(true));
        }
        payload
    }

    pub fn lookup_many(&self, paths: &[String]) -> Value {
        let mut unique: Vec<String> = Vec::new();
        for p in paths {
            let t = p.trim().to_string();
            if !t.is_empty() && !unique.contains(&t) && unique.len() < 5000 {
                unique.push(t);
            }
        }
        Value::Array(unique.iter().map(|p| self.lookup_one(p)).collect())
    }

    pub fn prepare_many(&self, paths: &[String], force: bool, progress_cb: impl Fn(Value) + Send + Sync + 'static) -> Value {
        let mut unique: Vec<String> = Vec::new();
        for p in paths {
            let t = p.trim().to_string();
            if !t.is_empty() && !unique.contains(&t) && unique.len() < 5000 {
                unique.push(t);
            }
        }
        self.cancelled.store(false, Ordering::SeqCst);
        let total = unique.len();
        let mut results = Vec::new();
        for (index, p) in unique.iter().enumerate() {
            let sink = ProgressSink::none();
            let result = self.prepare_one(p, force, &sink);
            progress_cb(json!({ "index": index + 1, "total": total, "sourcePath": p, "result": result }));
            results.push(result);
        }
        Value::Array(results)
    }

    pub fn set_game_mode(&self, active: bool) -> Value {
        self.game_mode.store(active, Ordering::SeqCst);
        if active {
            self.cancel_active_processes();
        } else {
            self.cancelled.store(false, Ordering::SeqCst);
        }
        json!({ "active": active })
    }

    pub fn reset_cancellation(&self) -> Value {
        self.cancelled.store(false, Ordering::SeqCst);
        json!({ "cancelled": false, "cancellationEpoch": self.cancellation_epoch.load(Ordering::SeqCst) as i64 })
    }

    pub fn resume_for_interactive_preparation(&self) -> Value {
        self.game_mode.store(false, Ordering::SeqCst);
        self.cancelled.store(false, Ordering::SeqCst);
        json!({ "active": false, "cancellationEpoch": self.cancellation_epoch.load(Ordering::SeqCst) as i64 })
    }

    pub fn cancel_active_processes(&self) -> Value {
        self.cancelled.store(true, Ordering::SeqCst);
        self.cancellation_epoch.fetch_add(1, Ordering::SeqCst);
        let children = self.active_children.lock().unwrap().clone();
        for pid in &children {
            #[cfg(unix)]
            unsafe {
                libc::kill(*pid as i32, libc::SIGKILL);
            }
            #[cfg(windows)]
            {
                let _ = Command::new("taskkill").args(["/F", "/PID", &pid.to_string()]).output();
            }
        }
        json!({
            "cancelled": true,
            "cancellationEpoch": self.cancellation_epoch.load(Ordering::SeqCst) as i64,
            "activeProcesses": children.len(),
            "activeInputs": 0
        })
    }

    pub fn directory_size(&self) -> (u64, u64) {
        let mut bytes = 0u64;
        let mut files = 0u64;
        if !self.root_dir.exists() {
            return (0, 0);
        }
        for entry in walkdir::WalkDir::new(&self.root_dir).into_iter().filter_map(|e| e.ok()) {
            if entry.file_type().is_file() {
                if let Ok(meta) = entry.metadata() {
                    bytes += meta.len();
                    files += 1;
                }
            }
        }
        (bytes, files)
    }

    pub fn stats(&self) -> Value {
        let (bytes, files) = self.directory_size();
        json!({
            "engineVersion": ENGINE_VERSION,
            "cacheDir": self.root_dir.to_string_lossy(),
            "diskBytes": bytes,
            "files": files,
            "totalMemoryBytes": total_memory_bytes(),
            "rssBytes": process_tree_rss_bytes(),
            "converter": if self.ffmpeg.is_some() { "ffmpeg" } else { "missing" },
            "converterReady": self.ffmpeg.is_some(),
            "animatedWebpDecoder": "ffmpeg-webp-anim",
            "suspended": self.game_mode.load(Ordering::SeqCst),
            "activeProcesses": self.active_children.lock().map(|v| v.len()).unwrap_or(0)
        })
    }

    pub fn clear(&self) -> Value {
        self.cancel_active_processes();
        let _ = std::fs::remove_dir_all(&self.root_dir);
        let _ = std::fs::create_dir_all(&self.root_dir);
        if let Ok(mut idx) = self.source_index.lock() {
            *idx = json!({ "version": 2, "items": {} });
        }
        self.cancelled.store(false, Ordering::SeqCst);
        self.stats()
    }
}

/// Somme des RSS (VmRSS) du processus Weeegus et de ses descendants directs/indirects
/// (WebKitWebProcess, WebKitNetworkProcess, etc.). Lecture /proc sous Linux ; 0 ailleurs.
fn process_tree_rss_bytes() -> u64 {
    #[cfg(target_os = "linux")]
    {
        let mut entries: Vec<(u32, u32, u64)> = Vec::new();
        if let Ok(proc_dir) = std::fs::read_dir("/proc") {
            for entry in proc_dir.flatten() {
                let Some(pid) = entry.file_name().to_str().and_then(|s| s.parse::<u32>().ok()) else { continue };
                let Ok(status) = std::fs::read_to_string(entry.path().join("status")) else { continue };
                let mut ppid = 0u32;
                let mut rss_kb = 0u64;
                for line in status.lines() {
                    if let Some(rest) = line.strip_prefix("PPid:") {
                        ppid = rest.trim().parse().unwrap_or(0);
                    } else if let Some(rest) = line.strip_prefix("VmRSS:") {
                        rss_kb = rest.split_whitespace().next().and_then(|v| v.parse().ok()).unwrap_or(0);
                    }
                }
                entries.push((pid, ppid, rss_kb));
            }
        }
        let root = std::process::id();
        let mut included = std::collections::HashSet::new();
        included.insert(root);
        loop {
            let mut changed = false;
            for (pid, ppid, _) in &entries {
                if !included.contains(pid) && included.contains(ppid) {
                    included.insert(*pid);
                    changed = true;
                }
            }
            if !changed {
                break;
            }
        }
        entries.iter().filter(|(pid, _, _)| included.contains(pid)).map(|(_, _, kb)| kb * 1024).sum()
    }
    #[cfg(not(target_os = "linux"))]
    {
        0
    }
}

fn total_memory_bytes() -> u64 {
    #[cfg(target_os = "linux")]
    {
        if let Ok(raw) = std::fs::read_to_string("/proc/meminfo") {
            for line in raw.lines() {
                if let Some(rest) = line.strip_prefix("MemTotal:") {
                    if let Some(num) = rest.split_whitespace().next().and_then(|v| v.parse::<u64>().ok()) {
                        return num * 1024;
                    }
                }
            }
        }
    }
    0
}

/// Enregistre des métadonnées de record prêtes pour un jeu (utilisé par les handlers).
pub fn payload_to_record(payload: &Value) -> Value {
    if !payload["ok"].as_bool().unwrap_or(false) || get_str(payload, "posterPath").is_empty() || get_str(payload, "animationPath").is_empty() {
        return json!({});
    }
    let prepared_at = {
        let a = get_str(payload, "preparedAt");
        if a.is_empty() { now_iso() } else { a }
    };
    json!({
        "engineVersion": ENGINE_VERSION,
        "posterRevision": get_f64(payload, "posterRevision").unwrap_or(POSTER_REVISION as f64) as i64,
        "animationRevision": get_f64(payload, "animationRevision").unwrap_or(ANIMATION_REVISION as f64) as i64,
        "sourcePath": get_str(payload, "sourcePath"),
        "sourceHash": get_str(payload, "sourceHash"),
        "posterPath": get_str(payload, "posterPath"),
        "animationPath": get_str(payload, "animationPath"),
        "preparedAt": prepared_at,
        "status": "ready",
        "error": ""
    })
}

pub fn failure_record(source_path: &str, payload: &Value, signature: Option<&Value>) -> Value {
    let signature = signature.cloned().unwrap_or(Value::Null);
    let error_code = {
        let c = get_str(payload, "code");
        if c.is_empty() { get_str(payload, "errorCode") } else { c }
    };
    let error_message = {
        let e = get_str(payload, "error");
        if !e.is_empty() { e } else {
            let m = get_str(payload, "message");
            if m.is_empty() { "La préparation de la cover animée a échoué.".to_string() } else { m }
        }
    };
    json!({
        "engineVersion": ENGINE_VERSION,
        "posterRevision": POSTER_REVISION,
        "animationRevision": ANIMATION_REVISION,
        "failureRevision": FAILURE_RETRY_REVISION,
        "sourcePath": source_path.trim(),
        "sourceHash": get_str(payload, "sourceHash"),
        "sourceSize": get_f64(&signature, "size").unwrap_or_else(|| get_f64(payload, "sourceSize").unwrap_or(0.0)),
        "sourceMtimeMs": get_f64(&signature, "mtimeMs").unwrap_or_else(|| get_f64(payload, "sourceMtimeMs").unwrap_or(0.0)) as i64,
        "posterPath": get_str(payload, "posterPath"),
        "animationPath": get_str(payload, "animationPath"),
        "preparedAt": "",
        "failedAt": now_iso(),
        "status": "error",
        "errorCode": error_code,
        "error": error_message
    })
}

pub fn failure_still_current(record: &Value, source_path: &str, signature: Option<&Value>) -> bool {
    if get_str(record, "status") != "error" {
        return false;
    }
    if get_f64(record, "failureRevision").unwrap_or(0.0) as i64 != FAILURE_RETRY_REVISION {
        return false;
    }
    if get_f64(record, "posterRevision").unwrap_or(0.0) as i64 != POSTER_REVISION {
        return false;
    }
    if get_f64(record, "animationRevision").unwrap_or(0.0) as i64 != ANIMATION_REVISION {
        return false;
    }
    if get_str(record, "sourcePath") != source_path {
        return false;
    }
    match signature {
        Some(sig) if !sig.is_null() => {
            get_f64(record, "sourceSize").unwrap_or(0.0) == get_f64(sig, "size").unwrap_or(0.0)
                && get_f64(record, "sourceMtimeMs").unwrap_or(0.0).trunc() == get_f64(sig, "mtimeMs").unwrap_or(0.0).trunc()
        }
        _ => get_f64(record, "sourceSize").unwrap_or(0.0) == 0.0 && get_f64(record, "sourceMtimeMs").unwrap_or(0.0) == 0.0,
    }
}

pub fn normalize_prepared_record(record: &Value) -> Value {
    let poster_rev = {
        let v = get_f64(record, "posterRevision").unwrap_or(0.0);
        if v == 0.0 { POSTER_REVISION } else { v as i64 }
    };
    let animation_rev = {
        let v = get_f64(record, "animationRevision").unwrap_or(0.0);
        if v == 0.0 { ANIMATION_REVISION } else { v as i64 }
    };
    let prepared_at = {
        let a = get_str(record, "preparedAt");
        if a.is_empty() { now_iso() } else { a }
    };
    json!({
        "engineVersion": ENGINE_VERSION,
        "posterRevision": poster_rev,
        "animationRevision": animation_rev,
        "sourcePath": get_str(record, "sourcePath"),
        "sourceHash": get_str(record, "sourceHash"),
        "posterPath": get_str(record, "posterPath"),
        "animationPath": get_str(record, "animationPath"),
        "preparedAt": prepared_at,
        "status": if get_str(record, "status") == "ready" { "ready" } else { "pending" }
    })
}

pub fn buffer_is_animated_webp_public(bytes: &[u8]) -> bool {
    buffer_is_animated_webp(bytes)
}

pub fn buffer_is_animated_png_public(bytes: &[u8]) -> bool {
    buffer_is_animated_png(bytes)
}
