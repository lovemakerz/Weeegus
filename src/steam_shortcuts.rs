//! Raccourcis Steam non-Steam : lecture/écriture binaire de `shortcuts.vdf`, comptes Steam,
//! artworks grid et intégration IPC (`steam:add-shortcut` / `steam:remove-shortcut`).
//! Portage fidèle de `steamShortcutService.js`.

use crate::paths::StoragePaths;
use crate::providers::steam_install_dir;
use crate::state::AppState;
use crate::util::*;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::Arc;

// ---------------------------------------------------------------------------
// Comptes Steam
// ---------------------------------------------------------------------------

fn read_text_fallback(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_default()
}

pub fn steam_accounts() -> Vec<Value> {
    let Some(steam_dir) = steam_install_dir() else { return Vec::new() };
    let userdata = steam_dir.join("userdata");
    let Ok(rd) = std::fs::read_dir(&userdata) else { return Vec::new() };
    let mut accounts: Vec<Value> = Vec::new();
    for entry in rd.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !entry.path().is_dir() || name.is_empty() || !name.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let account_dir = entry.path();
        let localconfig = account_dir.join("config").join("localconfig.vdf");
        let text = read_text_fallback(&localconfig);
        let persona = regex::Regex::new(r#"(?i)"PersonaName"\s*"([^"]+)""#).unwrap().captures(&text).map(|c| c[1].to_string()).unwrap_or_else(|| name.clone());
        accounts.push(json!({
            "id": name,
            "name": persona,
            "shortcuts": account_dir.join("config").join("shortcuts.vdf").to_string_lossy(),
            "gridDir": account_dir.join("config").join("grid").to_string_lossy()
        }));
    }
    accounts.sort_by(|a, b| get_str(a, "name").to_lowercase().cmp(&get_str(b, "name").to_lowercase()));
    accounts
}

pub fn steam_is_running() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(out) = std::process::Command::new("tasklist").args(["/FO", "CSV", "/NH"]).creation_flags(0x08000000).output() {
            let text = String::from_utf8_lossy(&out.stdout).to_lowercase();
            return text.contains("steam.exe") || text.contains("steamwebhelper.exe");
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

pub fn steam_shutdown() -> bool {
    #[cfg(target_os = "windows")]
    {
        let steam_exe = steam_install_dir().map(|d| d.join("steam.exe"));
        match steam_exe {
            Some(exe) if exe.is_file() => {
                use std::os::windows::process::CommandExt;
                let _ = std::process::Command::new(exe).arg("-shutdown").creation_flags(0x08000000).spawn();
            }
            _ => {
                use std::os::windows::process::CommandExt;
                let _ = std::process::Command::new("taskkill").args(["/IM", "steam.exe"]).creation_flags(0x08000000).spawn();
            }
        }
        let start = std::time::Instant::now();
        while start.elapsed().as_secs() < 18 {
            if !steam_is_running() {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(350));
        }
        for proc_name in ["steam.exe", "steamwebhelper.exe"] {
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new("taskkill").args(["/F", "/T", "/IM", proc_name]).creation_flags(0x08000000).output();
        }
        let start = std::time::Instant::now();
        while start.elapsed().as_secs() < 7 {
            if !steam_is_running() {
                return true;
            }
            std::thread::sleep(std::time::Duration::from_millis(350));
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        true
    }
}

// ---------------------------------------------------------------------------
// VDF binaire (shortcuts.vdf)
// ---------------------------------------------------------------------------

fn read_cstr(buf: &[u8], pos: usize) -> Result<(String, usize), String> {
    let end = buf[pos..].iter().position(|b| *b == 0).map(|i| pos + i).ok_or_else(|| "Fichier Steam invalide.".to_string())?;
    let s = String::from_utf8_lossy(&buf[pos..end]).to_string();
    Ok((s, end + 1))
}

fn parse_object(buf: &[u8], mut pos: usize) -> Result<(Map<String, Value>, usize), String> {
    let mut obj = Map::new();
    while pos < buf.len() {
        let typ = buf[pos];
        pos += 1;
        if typ == 8 {
            return Ok((obj, pos));
        }
        let (key, next) = read_cstr(buf, pos)?;
        pos = next;
        match typ {
            0 => {
                let (child, next) = parse_object(buf, pos)?;
                obj.insert(key, Value::Object(child));
                pos = next;
            }
            1 => {
                let (value, next) = read_cstr(buf, pos)?;
                obj.insert(key, Value::String(value));
                pos = next;
            }
            2 => {
                if pos + 4 > buf.len() {
                    return Err("Fichier Steam invalide.".into());
                }
                let v = i32::from_le_bytes([buf[pos], buf[pos + 1], buf[pos + 2], buf[pos + 3]]);
                obj.insert(key, json!(v));
                pos += 4;
            }
            _ => return Err("Format Steam non reconnu.".into()),
        }
    }
    Err("Fichier Steam invalide : fin d’objet manquante.".into())
}

fn load_shortcuts(file_path: &Path) -> Result<Value, String> {
    if file_path.as_os_str().is_empty() || !file_path.exists() {
        return Ok(json!({ "shortcuts": {} }));
    }
    let wrap_err = |e: String| format!("Lecture de shortcuts.vdf impossible. Aucune modification Steam n’a été effectuée. {}", e);
    let buffer = std::fs::read(file_path).map_err(|e| wrap_err(e.to_string()))?;
    if buffer.is_empty() {
        return Err(wrap_err("Le fichier shortcuts.vdf est vide.".into()));
    }
    let (root, end) = parse_object(&buffer, 0).map_err(&wrap_err)?;
    if buffer[end..].iter().any(|b| *b != 0x00) {
        return Err(wrap_err("Données Steam supplémentaires non reconnues.".into()));
    }
    let mut root_map = root;
    match root_map.get("shortcuts") {
        Some(v) if v.is_object() => {}
        Some(_) => return Err(wrap_err("Collection shortcuts Steam invalide.".into())),
        None => {
            root_map.insert("shortcuts".into(), json!({}));
        }
    }
    Ok(Value::Object(root_map))
}

fn write_object(obj: &Map<String, Value>, out: &mut Vec<u8>) {
    for (key, value) in obj {
        match value {
            Value::Object(child) => {
                out.push(0);
                out.extend_from_slice(key.as_bytes());
                out.push(0);
                write_object(child, out);
            }
            Value::Number(n) if n.is_i64() || n.is_u64() => {
                let v = n.as_i64().unwrap_or(0) as i32;
                out.push(2);
                out.extend_from_slice(key.as_bytes());
                out.push(0);
                out.extend_from_slice(&v.to_le_bytes());
            }
            other => {
                out.push(1);
                out.extend_from_slice(key.as_bytes());
                out.push(0);
                let s = js_string_or_empty(other);
                out.extend_from_slice(s.as_bytes());
                out.push(0);
            }
        }
    }
    out.push(8);
}

fn save_shortcuts(file_path: &Path, root: &Value) -> Result<(), String> {
    if let Some(parent) = file_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let mut buffer = Vec::new();
    if let Some(obj) = root.as_object() {
        write_object(obj, &mut buffer);
    }
    // vérifie notre propre sérialisation
    let (verified, end) = parse_object(&buffer, 0).map_err(|e| format!("Sérialisation Steam invalide. Aucune modification n’a été effectuée. {}", e))?;
    if !verified.get("shortcuts").map(|v| v.is_object()).unwrap_or(false) || end != buffer.len() {
        return Err("Sérialisation Steam invalide. Aucune modification n’a été effectuée.".into());
    }
    let stamp = format!("{:x}", now_ms());
    let temp_path = file_path.with_file_name(format!("{}.{}.tmp", file_path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(), stamp));
    let previous_path = file_path.with_file_name(format!("{}.{}.previous", file_path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default(), stamp));
    let had_existing = file_path.exists();
    std::fs::write(&temp_path, &buffer).map_err(|e| format!("Écriture de shortcuts.vdf impossible. {}", e))?;
    load_shortcuts(&temp_path)?;

    let mut original_moved = false;
    let mut new_installed = false;
    let install = (|| -> Result<(), String> {
        if had_existing {
            let backup = file_path.with_file_name(format!("{}.weegus-bak", file_path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()));
            std::fs::copy(file_path, &backup).map_err(|e| e.to_string())?;
            std::fs::rename(file_path, &previous_path).map_err(|e| e.to_string())?;
            original_moved = true;
        }
        std::fs::rename(&temp_path, file_path).map_err(|e| e.to_string())?;
        new_installed = true;
        Ok(())
    })();
    if let Err(error) = install {
        let _ = std::fs::remove_file(&temp_path);
        if new_installed {
            let _ = std::fs::remove_file(file_path);
        }
        if original_moved && previous_path.exists() {
            let _ = std::fs::rename(&previous_path, file_path);
        }
        return Err(format!("Écriture de shortcuts.vdf impossible. Le fichier précédent a été conservé. {}", error));
    }
    if had_existing && previous_path.exists() {
        let _ = std::fs::remove_file(&previous_path);
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// Logique raccourcis + artworks
// ---------------------------------------------------------------------------

fn game_title(game: &Value) -> String {
    let t = { let a = get_str(game, "title"); if a.trim().is_empty() { get_str(game, "name") } else { a } };
    let t = t.trim();
    if t.is_empty() { "Jeu Weeegus".to_string() } else { t.to_string() }
}

fn game_target(game: &Value) -> String {
    let t = game.pointer("/launch/target").map(js_string_or_empty).unwrap_or_default();
    if !t.trim().is_empty() { return t.trim().to_string(); }
    let a = get_str(game, "exe_path");
    if !a.trim().is_empty() { return a.trim().to_string(); }
    get_str(game, "path").trim().to_string()
}

fn game_args(game: &Value) -> String {
    let a = game.pointer("/launch/args").map(js_string_or_empty).unwrap_or_default();
    if !a.trim().is_empty() { a.trim().to_string() } else { get_str(game, "launch_args").trim().to_string() }
}

fn game_cwd(game: &Value) -> String {
    let cwd = game.pointer("/launch/cwd").map(js_string_or_empty).unwrap_or_default();
    if !cwd.trim().is_empty() {
        return cwd.trim().to_string();
    }
    let target = game_target(game);
    if is_absolute_path_like(&target) {
        return dirname_or_empty(&target);
    }
    String::new()
}

pub fn is_native_steam_game(game: &Value) -> bool {
    let source = game.get("source").cloned().unwrap_or_else(|| json!({}));
    let provider = {
        let p = get_str(&source, "providerId");
        if p.trim().is_empty() { get_str(game, "providerId") } else { p }
    }.trim().to_lowercase();
    let store = {
        let s = get_str(&source, "storeId");
        if s.is_empty() {
            let s2 = get_str(game, "sourceStoreId");
            if s2.is_empty() { get_str(game, "storeId") } else { s2 }
        } else { s }
    }.trim().to_lowercase();
    let target = {
        let t = get_str(&source, "launchTarget");
        if t.trim().is_empty() { game_target(game) } else { t }
    }.trim().to_lowercase();
    provider == "steam" || store == "steam" || target.starts_with("steam://")
}

pub fn shortcut_app_id(game: &Value) -> i32 {
    let exe = to_forward_slashes(&game_target(game)).to_lowercase();
    let name = game_title(game).to_lowercase();
    let crc = crc32fast::hash(format!("{}{}", exe, name).as_bytes());
    (crc | 0x8000_0000) as i32
}

fn normalize_text(value: &str) -> String {
    slugify(value).replace('-', "")
}

fn is_vr_game(game: &Value, data: &Value) -> bool {
    let category_id = get_str(game, "categoryId").trim().to_string();
    let category = data.get("categories").and_then(|c| c.as_array()).and_then(|a| a.iter().find(|c| get_str(c, "id") == category_id));
    let name = category.map(|c| get_str(c, "name")).unwrap_or_default();
    let name = if name.is_empty() { category_id } else { name };
    normalize_text(&name) == "vr"
}

fn artwork_path(game: &Value, kind: &str) -> String {
    game.pointer(&format!("/artworks/{}", kind)).map(js_string_or_empty).unwrap_or_default().trim().to_string()
}

fn app_id_variants(appid: i32) -> Vec<String> {
    let unsigned = appid as u32;
    let mut values = Vec::new();
    for v in [appid.to_string(), unsigned.to_string()] {
        if !values.contains(&v) {
            values.push(v);
        }
    }
    values
}

fn artwork_targets(appid: i32) -> Vec<(&'static str, Vec<String>)> {
    let mut cover = Vec::new();
    let mut header = Vec::new();
    let mut hero = Vec::new();
    let mut logo = Vec::new();
    let mut icon = Vec::new();
    for id in app_id_variants(appid) {
        cover.push(format!("{}p.png", id));
        header.push(format!("{}.png", id));
        hero.push(format!("{}_hero.png", id));
        logo.push(format!("{}_logo.png", id));
        icon.push(format!("{}_icon.png", id));
        icon.push(format!("{}.ico", id));
        icon.push(format!("{}_icon.ico", id));
    }
    vec![("cover", cover), ("header", header), ("hero", hero), ("logo", logo), ("icon", icon)]
}

fn image_buffer_for_steam(source_path: &str, target_file_name: &str) -> Option<Vec<u8>> {
    let src = source_path.trim();
    if src.is_empty() || !Path::new(src).is_file() {
        return None;
    }
    let src_ext = extension_of(src);
    let dst_ext = extension_of(target_file_name);
    if dst_ext == ".webm" && src_ext == ".webm" {
        return std::fs::read(src).ok();
    }
    if dst_ext == ".ico" && src_ext == ".ico" {
        return std::fs::read(src).ok();
    }
    if dst_ext == ".ico" {
        return None;
    }
    // Conversion en PNG via le crate image.
    if let Ok(img) = image::ImageReader::open(src).and_then(|r| r.with_guessed_format().map_err(std::io::Error::other)) {
        if let Ok(decoded) = img.decode() {
            let mut cursor = std::io::Cursor::new(Vec::new());
            if decoded.write_to(&mut cursor, image::ImageFormat::Png).is_ok() {
                return Some(cursor.into_inner());
            }
        }
    }
    if dst_ext == ".png" && src_ext == ".png" {
        return std::fs::read(src).ok();
    }
    if (dst_ext == ".jpg" || dst_ext == ".jpeg") && (src_ext == ".jpg" || src_ext == ".jpeg") {
        return std::fs::read(src).ok();
    }
    None
}

fn write_steam_artwork(source_path: &str, destination: &Path) -> bool {
    let Some(bytes) = image_buffer_for_steam(source_path, &destination.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default()) else {
        return false;
    };
    if let Some(parent) = destination.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    std::fs::write(destination, bytes).is_ok() && destination.exists()
}

fn apply_artworks(game: &mut Value, account: &Value) -> Value {
    let raw_appid = {
        let a = get_str(game, "steamAppId");
        if a.is_empty() { get_str(game, "steam_appid") } else { a }
    };
    let appid = raw_appid.parse::<i32>().unwrap_or_else(|_| shortcut_app_id(game));
    let grid_dir = {
        let g = get_str(account, "gridDir");
        if !g.is_empty() { PathBuf::from(g) } else {
            let sc = get_str(account, "shortcuts");
            Path::new(&sc).parent().map(|p| p.join("grid")).unwrap_or_default()
        }
    };
    let sources: [(&str, String); 5] = [
        ("cover", artwork_path(game, "cover")),
        ("header", { let h = artwork_path(game, "header"); if h.is_empty() { artwork_path(game, "cover") } else { h } }),
        ("hero", artwork_path(game, "hero")),
        ("logo", artwork_path(game, "logo")),
        ("icon", { let i = artwork_path(game, "icon"); if i.is_empty() { artwork_path(game, "cover") } else { i } }),
    ];
    let mut written = 0usize;
    let mut missing: Vec<String> = Vec::new();
    let mut written_files: Vec<Value> = Vec::new();
    for (kind, filenames) in artwork_targets(appid) {
        let source = sources.iter().find(|(k, _)| *k == kind).map(|(_, v)| v.clone()).unwrap_or_default();
        if source.is_empty() {
            missing.push(kind.to_string());
            continue;
        }
        let mut ok_any = false;
        for filename in filenames {
            let dest = grid_dir.join(&filename);
            if write_steam_artwork(&source, &dest) {
                ok_any = true;
                written += 1;
                written_files.push(json!(dest.to_string_lossy()));
            }
        }
        if !ok_any {
            missing.push(kind.to_string());
        }
    }
    if let Some(m) = game.as_object_mut() {
        m.insert("steamArtworkFiles".into(), Value::Array(written_files.clone()));
        m.insert("steam_artwork_files".into(), Value::Array(written_files.clone()));
    }
    json!({ "written": written, "missing": missing, "files": written_files })
}

fn remove_artworks(game: &Value, account: &Value) -> usize {
    let raw_appid = {
        let a = get_str(game, "steamAppId");
        if a.is_empty() { get_str(game, "steam_appid") } else { a }
    };
    let appid = raw_appid.parse::<i32>().unwrap_or_else(|_| shortcut_app_id(game));
    let grid_dir = {
        let g = get_str(account, "gridDir");
        if !g.is_empty() { PathBuf::from(g) } else {
            let sc = get_str(account, "shortcuts");
            Path::new(&sc).parent().map(|p| p.join("grid")).unwrap_or_default()
        }
    };
    let mut removed = 0usize;
    for (_, filenames) in artwork_targets(appid) {
        for filename in filenames {
            let p = grid_dir.join(filename);
            if p.is_file() && std::fs::remove_file(&p).is_ok() {
                removed += 1;
            }
        }
    }
    removed
}

fn shortcut_entry(game: &Value, data: &Value) -> Value {
    let target = game_target(game);
    let cwd = {
        let c = game_cwd(game);
        if !c.is_empty() { c } else if is_absolute_path_like(&target) { dirname_or_empty(&target) } else { String::new() }
    };
    let vr = is_vr_game(game, data);
    let exe = if target.is_empty() { "\"\"".to_string() } else { format!("\"{}\"", target) };
    let start_dir = if cwd.is_empty() { "\"\"".to_string() } else { format!("\"{}\"", cwd) };
    let icon = {
        let i = artwork_path(game, "icon");
        if i.is_empty() { artwork_path(game, "cover") } else { i }
    };
    let mut tags = Map::new();
    if vr {
        tags.insert("0".into(), json!("VR"));
    }
    let mut obj = Map::new();
    obj.insert("appid".into(), json!(shortcut_app_id(game)));
    obj.insert("AppName".into(), json!(game_title(game)));
    obj.insert("Exe".into(), json!(exe));
    obj.insert("StartDir".into(), json!(start_dir));
    obj.insert("icon".into(), json!(icon));
    obj.insert("ShortcutPath".into(), json!(""));
    obj.insert("LaunchOptions".into(), json!(game_args(game)));
    obj.insert("IsHidden".into(), json!(0));
    obj.insert("AllowDesktopConfig".into(), json!(1));
    obj.insert("AllowOverlay".into(), json!(1));
    obj.insert("OpenVR".into(), json!(if vr { 1 } else { 0 }));
    obj.insert("Devkit".into(), json!(0));
    obj.insert("DevkitGameID".into(), json!(""));
    obj.insert("LastPlayTime".into(), json!(0));
    obj.insert("tags".into(), Value::Object(tags));
    Value::Object(obj)
}

fn find_shortcut(root: &Value, game: &Value) -> Option<String> {
    let shortcuts = root.get("shortcuts").and_then(|s| s.as_object()).cloned().unwrap_or_default();
    let target_id = {
        let a = get_str(game, "steamShortcutId");
        if a.is_empty() { get_str(game, "steam_shortcut_id") } else { a }
    };
    let target_appid = {
        let a = get_str(game, "steamAppId");
        if a.is_empty() { get_str(game, "steam_appid") } else { a }
    }.parse::<i32>().unwrap_or_else(|_| shortcut_app_id(game));
    let exe = format!("\"{}\"", game_target(game)).to_lowercase();
    let name = game_title(game).to_lowercase();
    for (key, entry) in &shortcuts {
        if !target_id.is_empty() && key == &target_id {
            return Some(key.clone());
        }
        if get_f64(entry, "appid").map(|v| v as i32) == Some(target_appid) {
            return Some(key.clone());
        }
        if get_str(entry, "Exe").to_lowercase() == exe && get_str(entry, "AppName").to_lowercase() == name {
            return Some(key.clone());
        }
    }
    None
}

fn add_shortcut(game: &mut Value, data: &Value, account: &Value) -> Result<Value, String> {
    if is_native_steam_game(game) {
        return Ok(json!({ "ok": false, "message": "Ce jeu provient déjà de Steam." }));
    }
    let target = game_target(game);
    if target.is_empty() {
        return Ok(json!({ "ok": false, "message": "Cible de lancement introuvable." }));
    }
    let shortcuts_path = PathBuf::from(get_str(account, "shortcuts"));
    let mut root = load_shortcuts(&shortcuts_path)?;
    let mut shortcuts = root.get("shortcuts").and_then(|s| s.as_object()).cloned().unwrap_or_default();
    let key = match find_shortcut(&root, game) {
        Some(k) => k,
        None => {
            let mut index = 0i64;
            while shortcuts.contains_key(&index.to_string()) {
                index += 1;
            }
            index.to_string()
        }
    };
    let entry = shortcut_entry(game, data);
    shortcuts.insert(key.clone(), entry.clone());
    if let Some(m) = root.as_object_mut() {
        m.insert("shortcuts".into(), Value::Object(shortcuts));
    }
    save_shortcuts(&shortcuts_path, &root)?;

    let appid = get_f64(&entry, "appid").unwrap_or(0.0) as i32;
    if let Some(m) = game.as_object_mut() {
        m.insert("steamAccountId".into(), json!(get_str(account, "id")));
        m.insert("steamAccountName".into(), json!(get_str(account, "name")));
        m.insert("steamShortcutId".into(), json!(key));
        m.insert("steamAppId".into(), json!(appid));
        m.insert("steam_account_id".into(), json!(get_str(account, "id")));
        m.insert("steam_account_name".into(), json!(get_str(account, "name")));
        m.insert("steam_shortcut_id".into(), json!(key));
        m.insert("steam_appid".into(), json!(appid));
    }
    let art = apply_artworks(game, account);
    let vr = is_vr_game(game, data);
    let mut message = format!("Jeu ajouté à Steam — {}.", get_str(account, "name"));
    if vr {
        message.push_str(" Tag VR appliqué.");
    }
    if get_f64(&art, "written").unwrap_or(0.0) > 0.0 {
        message.push_str(&format!(" {} média(s) appliqué(s).", get_f64(&art, "written").unwrap_or(0.0) as i64));
    } else {
        message.push_str(" Aucun média Steam appliqué.");
    }
    message.push_str(" Redémarrez Steam si besoin.");
    Ok(json!({ "ok": true, "message": message, "account": account, "appid": appid, "shortcutId": key, "artworks": art }))
}

fn remove_shortcut(game: &mut Value, account: Option<&Value>) -> Value {
    if is_native_steam_game(game) {
        return json!({ "ok": false, "message": "Ce jeu Steam natif ne peut pas être retiré comme raccourci non-Steam." });
    }
    let accounts: Vec<Value> = match account {
        Some(a) => vec![a.clone()],
        None => steam_accounts(),
    };
    let mut removed = false;
    let mut artwork_removed = 0usize;
    for acc in &accounts {
        let shortcuts_path = PathBuf::from(get_str(acc, "shortcuts"));
        if shortcuts_path.as_os_str().is_empty() {
            continue;
        }
        let mut root = match load_shortcuts(&shortcuts_path) {
            Ok(r) => r,
            Err(_) => continue,
        };
        let mut shortcuts = root.get("shortcuts").and_then(|s| s.as_object()).cloned().unwrap_or_default();
        if let Some(key) = find_shortcut(&root, game) {
            if shortcuts.contains_key(&key) {
                artwork_removed += remove_artworks(game, acc);
                shortcuts.remove(&key);
                if let Some(m) = root.as_object_mut() {
                    m.insert("shortcuts".into(), Value::Object(shortcuts));
                }
                if save_shortcuts(&shortcuts_path, &root).is_ok() {
                    removed = true;
                }
            }
        }
    }
    if let Some(m) = game.as_object_mut() {
        for k in ["steamAccountId", "steamAccountName", "steamShortcutId", "steamAppId", "steamArtworkFiles", "steam_account_id", "steam_account_name", "steam_shortcut_id", "steam_appid", "steam_artwork_files"] {
            m.remove(k);
        }
    }
    if !removed {
        return json!({ "ok": false, "message": "Ce jeu n’était pas présent dans Steam." });
    }
    let mut message = "Jeu retiré de Steam.".to_string();
    if artwork_removed > 0 {
        message.push_str(" Artworks Steam supprimés.");
    }
    message.push_str(" Redémarrez Steam si les changements n’apparaissent pas immédiatement.");
    json!({ "ok": true, "message": message, "artworkRemoved": artwork_removed })
}

fn clean_error(message: &str) -> String {
    if message.starts_with("Error:") { message.to_string() } else { format!("Error: {}", message) }
}

fn steam_ready_or_confirmation(options: &Value) -> Value {
    if !steam_is_running() {
        return json!({ "ok": true, "steamWasRunning": options.get("steamWasRunning").map(truthy).unwrap_or(false) });
    }
    if !options.get("closeSteamConfirmed").map(truthy).unwrap_or(false) {
        return json!({ "ok": false, "requiresConfirmation": "closeSteam", "steamWasRunning": true });
    }
    if !steam_shutdown() {
        return json!({ "ok": false, "steamWasRunning": true, "error": clean_error("Steam ne s’est pas fermé correctement. Fermez Steam manuellement, puis réessayez.") });
    }
    json!({ "ok": true, "steamWasRunning": true })
}

fn resolve_account(accounts: &[Value], options: &Value) -> Value {
    if accounts.is_empty() {
        return json!({ "ok": false, "error": clean_error("Aucun compte Steam trouvé.") });
    }
    if accounts.len() == 1 {
        return json!({ "ok": true, "account": accounts[0] });
    }
    let requested = get_str(options, "accountId").trim().to_string();
    if !requested.is_empty() {
        if let Some(acc) = accounts.iter().find(|a| get_str(a, "id") == requested) {
            return json!({ "ok": true, "account": acc });
        }
        return json!({ "ok": false, "error": clean_error("Compte Steam introuvable. Réessayez en sélectionnant un profil valide.") });
    }
    json!({
        "ok": false, "requiresConfirmation": "chooseAccount",
        "accounts": accounts.iter().map(|a| { let id = get_str(a, "id"); let name = get_str(a, "name"); json!({ "id": id, "name": if name.is_empty() { id.clone() } else { name } }) }).collect::<Vec<_>>()
    })
}

fn steam_result_payload(result: &Value, data: Value, steam_ready: &Value) -> Value {
    if result.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        let message = get_str(result, "message");
        return json!({ "ok": false, "error": clean_error(if message.is_empty() { "Opération Steam impossible." } else { &message }), "data": data });
    }
    let account = result.get("account").cloned().unwrap_or_else(|| json!({}));
    let appid = result.get("appid").cloned().unwrap_or(Value::Null);
    let art = result.get("artworks").cloned().unwrap_or_else(|| json!({}));
    let message = { let m = get_str(result, "message"); if m.is_empty() { "Opération Steam terminée.".to_string() } else { m } };
    json!({
        "ok": true,
        "message": message,
        "data": data,
        "steamWasRunning": steam_ready.get("steamWasRunning").map(truthy).unwrap_or(false),
        "steam": {
            "accountName": get_str(&account, "name"),
            "accountId": get_str(&account, "id"),
            "appid": appid,
            "shortcutId": get_str(result, "shortcutId"),
            "artworkCount": get_f64(&art, "written").unwrap_or(0.0) as i64,
            "artworkMissing": art.get("missing").cloned().unwrap_or_else(|| json!([])),
            "artworkRemoved": get_f64(result, "artworkRemoved").unwrap_or(0.0) as i64
        }
    })
}

fn steam_fields_patch(game: &Value) -> Value {
    let mut p = Map::new();
    for key in ["steamAccountId", "steamAccountName", "steamShortcutId", "steamAppId", "steamAccountIdOld"] {
        let _ = key;
    }
    let keys = ["steamAccountId", "steamAccountName", "steamShortcutId", "steamAppId", "steamArtworkFiles"];
    for k in keys {
        if let Some(v) = game.get(k) {
            p.insert(k.into(), v.clone());
        }
    }
    Value::Object(p)
}

pub async fn add_shortcut_ipc(state: &Arc<AppState>, game_id: String, options: Value) -> Result<Value, String> {
    let data = { let _g = state.data_lock.lock().unwrap(); state.data.load()? };
    let Some(mut game) = data.get("games").and_then(|g| g.as_array()).and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned() else {
        return Ok(json!({ "ok": false, "error": clean_error("Jeu introuvable."), "data": data }));
    };
    if is_native_steam_game(&game) {
        return Ok(json!({ "ok": false, "error": clean_error("Ce jeu provient déjà de Steam."), "data": data }));
    }
    let accounts = steam_accounts();
    if accounts.is_empty() {
        return Ok(json!({ "ok": false, "error": clean_error("Aucun compte Steam trouvé. Lancez Steam une fois avec votre compte, puis réessayez."), "data": data }));
    }
    let ready = steam_ready_or_confirmation(&options);
    if ready.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        let mut out = ready.as_object().cloned().unwrap_or_default();
        out.insert("data".into(), data);
        return Ok(Value::Object(out));
    }
    let account_result = resolve_account(&accounts, &options);
    if account_result.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        let mut out = account_result.as_object().cloned().unwrap_or_default();
        out.insert("data".into(), data);
        out.insert("steamWasRunning".into(), json!(ready.get("steamWasRunning").map(truthy).unwrap_or(false)));
        return Ok(Value::Object(out));
    }
    let account = account_result.get("account").cloned().unwrap_or_else(|| json!({}));
    let result = add_shortcut(&mut game, &data, &account);
    let result = match result {
        Ok(r) => r,
        Err(e) => return Ok(json!({ "ok": false, "error": clean_error(&e), "data": data })),
    };
    let saved = {
        let _g = state.data_lock.lock().unwrap();
        match state.data.update_game(&game_id, &steam_fields_patch(&game)) {
            Ok(d) => d,
            Err(e) => return Ok(json!({ "ok": false, "error": clean_error(&e), "data": data })),
        }
    };
    let mut payload = steam_result_payload(&result, saved, &ready);
    if get_bool(&result, "ok") {
        if let Some(m) = payload.as_object_mut() {
            m.insert("message".into(), json!(get_str(&result, "message")));
        }
    }
    Ok(payload)
}

pub async fn remove_shortcut_ipc(state: &Arc<AppState>, game_id: String, options: Value) -> Result<Value, String> {
    let data = { let _g = state.data_lock.lock().unwrap(); state.data.load()? };
    let Some(mut game) = data.get("games").and_then(|g| g.as_array()).and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned() else {
        return Ok(json!({ "ok": false, "error": clean_error("Jeu introuvable."), "data": data }));
    };
    if is_native_steam_game(&game) {
        return Ok(json!({ "ok": false, "error": clean_error("Ce jeu Steam natif ne peut pas être retiré comme raccourci non-Steam."), "data": data }));
    }
    let ready = steam_ready_or_confirmation(&options);
    if ready.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        let mut out = ready.as_object().cloned().unwrap_or_default();
        out.insert("data".into(), data);
        return Ok(Value::Object(out));
    }
    let account_id = { let a = get_str(&game, "steamAccountId"); if a.is_empty() { get_str(&game, "steam_account_id") } else { a } }.trim().to_string();
    let account = if account_id.is_empty() { None } else { steam_accounts().into_iter().find(|a| get_str(a, "id") == account_id) };
    let result = remove_shortcut(&mut game, account.as_ref());
    let saved = {
        let _g = state.data_lock.lock().unwrap();
        match state.data.update_game(&game_id, &json!({
            "steamAccountId": "", "steamAccountName": "", "steamShortcutId": "", "steamAppId": "",
            "steam_account_id": "", "steam_account_name": "", "steam_shortcut_id": "", "steam_appid": "",
            "steamArtworkFiles": [], "steam_artwork_files": []
        })) {
            Ok(d) => d,
            Err(e) => return Ok(json!({ "ok": false, "error": clean_error(&e), "data": data })),
        }
    };
    let mut payload = steam_result_payload(&result, saved, &ready);
    if get_bool(&result, "ok") {
        if let Some(m) = payload.as_object_mut() {
            m.insert("message".into(), json!(get_str(&result, "message")));
        }
    }
    Ok(payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shortcuts_vdf_binary_roundtrip() {
        let root = json!({
            "shortcuts": {
                "0": {
                    "appid": -123456789,
                    "AppName": "Mon Jeu",
                    "Exe": "\"/home/user/game.exe\"",
                    "StartDir": "\"/home/user\"",
                    "icon": "",
                    "ShortcutPath": "",
                    "LaunchOptions": "--foo",
                    "IsHidden": 0,
                    "AllowDesktopConfig": 1,
                    "AllowOverlay": 1,
                    "OpenVR": 0,
                    "Devkit": 0,
                    "DevkitGameID": "",
                    "LastPlayTime": 0,
                    "tags": {}
                }
            }
        });
        let mut buffer = Vec::new();
        write_object(root.as_object().unwrap(), &mut buffer);
        let (parsed, end) = parse_object(&buffer, 0).unwrap();
        assert_eq!(end, buffer.len());
        assert_eq!(parsed["shortcuts"]["0"]["AppName"], "Mon Jeu");
        assert_eq!(parsed["shortcuts"]["0"]["appid"], -123456789);
        assert_eq!(parsed["shortcuts"]["0"]["LaunchOptions"], "--foo");

        let dir = std::env::temp_dir().join(format!("weeegus-vdf-{}-{}", std::process::id(), now_ms()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = dir.join("shortcuts.vdf");
        save_shortcuts(&file, &Value::Object(parsed.clone())).unwrap();
        let loaded = load_shortcuts(&file).unwrap();
        assert_eq!(loaded["shortcuts"]["0"]["Exe"], "\"/home/user/game.exe\"");
        // fichier absent → racine vide
        let empty = load_shortcuts(&dir.join("missing.vdf")).unwrap();
        assert!(empty["shortcuts"].as_object().unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn shortcut_appid_is_stable_signed() {
        let game = json!({ "title": "Test", "launch": { "target": "/home/user/Test.exe" } });
        let id1 = shortcut_app_id(&game);
        let id2 = shortcut_app_id(&game);
        assert_eq!(id1, id2);
        assert!(id1 < 0);
        assert_eq!(app_id_variants(id1).len(), 2);
    }
}
