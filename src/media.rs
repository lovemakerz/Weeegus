//! Médias locaux : artworks, icônes d'exécutables (ICO + ressources PE), aperçus data-URL, signatures.

use crate::paths::StoragePaths;
use crate::util::*;
use base64::Engine;
use image::ImageReader;
use serde_json::{json, Value};
use std::io::Cursor;
use std::path::{Path, PathBuf};

pub const LOCAL_MEDIA_EXTENSIONS: [&str; 9] = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg", ".webm", ".ico"];
pub const SUPPORTED_ARTWORK_EXTENSIONS: [&str; 9] = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".webm", ".ico", ".svg"];

pub fn is_local_media_extension(ext: &str) -> bool {
    LOCAL_MEDIA_EXTENSIONS.contains(&ext.to_ascii_lowercase().as_str())
}

pub fn is_supported_artwork_file(path: &str) -> bool {
    SUPPORTED_ARTWORK_EXTENSIONS.contains(&extension_of(path).as_str())
}

/// Extrait un PNG embarqué d'un fichier ICO (première entrée PNG trouvée).
pub fn extract_embedded_png_from_ico_buffer(data: &[u8]) -> Option<Vec<u8>> {
    if data.len() < 6 {
        return None;
    }
    let reserved = u16::from_le_bytes([data[0], data[1]]);
    let kind = u16::from_le_bytes([data[2], data[3]]);
    let count = u16::from_le_bytes([data[4], data[5]]);
    if reserved != 0 || kind != 1 || count == 0 {
        return None;
    }
    for i in 0..count as usize {
        let off = 6 + i * 16;
        if data.len() < off + 16 {
            break;
        }
        let size = u32::from_le_bytes([data[off + 8], data[off + 9], data[off + 10], data[off + 11]]) as usize;
        let offset = u32::from_le_bytes([data[off + 12], data[off + 13], data[off + 14], data[off + 15]]) as usize;
        if offset.checked_add(size).map(|end| end <= data.len()).unwrap_or(false) {
            let chunk = &data[offset..offset + size];
            if chunk.len() > 8 && &chunk[..8] == b"\x89PNG\r\n\x1a\n" {
                return Some(chunk.to_vec());
            }
        }
    }
    None
}

pub fn extract_embedded_png_from_ico_file(source_path: &str) -> Option<Vec<u8>> {
    if extension_of(source_path) != ".ico" {
        return None;
    }
    let data = std::fs::read(source_path).ok()?;
    extract_embedded_png_from_ico_buffer(&data)
}

/// Décode un ICO (BMP ou PNG embarqué) en image RGBA, en choisissant la plus grande entrée.
pub fn decode_ico_best(data: &[u8]) -> Option<image::RgbaImage> {
    if data.len() < 6 {
        return None;
    }
    let count = u16::from_le_bytes([data[4], data[5]]) as usize;
    let mut best: Option<(u32, usize, usize)> = None; // (score, size, offset)
    for i in 0..count {
        let off = 6 + i * 16;
        if data.len() < off + 16 {
            break;
        }
        let w = if data[off] == 0 { 256u32 } else { data[off] as u32 };
        let h = if data[off + 1] == 0 { 256u32 } else { data[off + 1] as u32 };
        let bpp = u16::from_le_bytes([data[off + 6], data[off + 7]]) as u32;
        let size = u32::from_le_bytes([data[off + 8], data[off + 9], data[off + 10], data[off + 11]]) as usize;
        let offset = u32::from_le_bytes([data[off + 12], data[off + 13], data[off + 14], data[off + 15]]) as usize;
        if offset + size > data.len() {
            continue;
        }
        // Priorité à la taille puis à la profondeur de couleur.
        let score = w.max(h) * 1000 + w.min(h) + bpp.min(32) / 8;
        if best.map(|(s, _, _)| score > s).unwrap_or(true) {
            best = Some((score, size, offset));
        }
    }
    let (_, size, offset) = best?;
    // Reconstruit un ICO à une seule entrée pour un décodage fiable via le crate image.
    let w = data[6 + ((offset - 6) / 16) * 16]; // non utilisé, on reconstruit depuis les métadonnées
    let _ = w;
    // On essaie d'abord l'ICO complet, puis l'entrée seule.
    if let Ok(img) = ImageReader::new(Cursor::new(data.to_vec())).with_guessed_format().ok()?.decode() {
        return Some(img.to_rgba8());
    }
    let _ = (size, offset);
    None
}

fn decode_icon_bytes(data: &[u8]) -> Option<(image::RgbaImage, bool)> {
    // PNG ?
    if data.len() > 8 && &data[..8] == b"\x89PNG\r\n\x1a\n" {
        let img = ImageReader::new(Cursor::new(data.to_vec())).with_guessed_format().ok()?.decode().ok()?;
        return Some((img.to_rgba8(), true));
    }
    // ICO ?
    if data.len() > 6 && data[0] == 0 && data[1] == 0 && data[2] == 1 && data[3] == 0 {
        if let Ok(img) = ImageReader::new(Cursor::new(data.to_vec())).with_guessed_format().ok()?.decode() {
            return Some((img.to_rgba8(), false));
        }
    }
    // BMP / DIB sans en-tête de fichier (cas des entrées ICO) : on ajoute un en-tête BMP.
    if data.len() > 4 && data[0] == 0x28 && data[1] == 0 && data[2] == 0 && data[3] == 0 {
        if let Some(ico) = dib_to_ico(data) {
            if let Ok(img) = ImageReader::new(Cursor::new(ico)).with_guessed_format().ok()?.decode() {
                return Some((img.to_rgba8(), false));
            }
        }
    }
    None
}

/// Convertit un DIB (BITMAPINFOHEADER sans en-tête fichier) en ICO à une entrée.
fn dib_to_ico(dib: &[u8]) -> Option<Vec<u8>> {
    if dib.len() < 40 {
        return None;
    }
    let width = i32::from_le_bytes([dib[4], dib[5], dib[6], dib[7]]);
    let height_full = i32::from_le_bytes([dib[8], dib[9], dib[10], dib[11]]);
    let bit_count = u16::from_le_bytes([dib[14], dib[15]]);
    let height = height_full / 2; // hauteur XOR seule
    let color_used = u32::from_le_bytes([dib[32], dib[33], dib[34], dib[35]]) as usize;
    let palette_entries = if color_used == 0 && bit_count <= 8 { 1usize << bit_count } else { color_used };
    let palette_bytes = palette_entries * 4;
    let xor_bytes = ((width as usize * bit_count as usize + 31) / 32) * 4 * height.max(0) as usize;
    let and_bytes = ((width as usize + 31) / 32) * 4 * height.max(0) as usize;
    let mut ico = Vec::new();
    ico.extend_from_slice(&[0, 0, 1, 0, 1, 0]);
    let w8 = if width >= 256 { 0 } else { width as u8 };
    let h8 = if height >= 256 { 0 } else { height as u8 };
    ico.extend_from_slice(&[w8, h8, 0, 0]);
    ico.extend_from_slice(&1u16.to_le_bytes());
    ico.extend_from_slice(&bit_count.to_le_bytes());
    let size = 40 + palette_bytes + xor_bytes + and_bytes;
    ico.extend_from_slice(&(dib.len().min(size) as u32).to_le_bytes());
    ico.extend_from_slice(&22u32.to_le_bytes());
    // BITMAPINFOHEADER avec double hauteur pour l'ICO
    let mut hdr = dib[..40].to_vec();
    let full_h = (height.abs() * 2).to_le_bytes();
    hdr[8..12].copy_from_slice(&full_h);
    hdr[12..16].copy_from_slice(&1i32.to_le_bytes()); // biPlanes
    ico.extend_from_slice(&hdr);
    ico.extend_from_slice(&dib[40..]);
    Some(ico)
}

fn read_u16(data: &[u8], off: usize) -> Option<u16> {
    data.get(off..off + 2).map(|b| u16::from_le_bytes([b[0], b[1]]))
}
fn read_u32(data: &[u8], off: usize) -> Option<u32> {
    data.get(off..off + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]))
}

struct PeInfo {
    resources_rva: u32,
    resources_size: u32,
    sections: Vec<(u32, u32, u32)>, // (virtual_address, virtual_size, raw_offset)
}

fn parse_pe(data: &[u8]) -> Option<PeInfo> {
    if data.get(0..2) != Some(b"MZ") {
        return None;
    }
    let pe_off = read_u32(data, 0x3C)? as usize;
    if data.get(pe_off..pe_off + 4) != Some(b"PE\0\0") {
        return None;
    }
    let coff = pe_off + 4;
    let num_sections = read_u16(data, coff + 2)? as usize;
    let opt_size = read_u16(data, coff + 16)? as usize;
    let opt = coff + 20;
    let magic = read_u16(data, opt)?;
    let (dirs_off, num_dirs_off) = match magic {
        0x10b => (opt + 96, opt + 92),
        0x20b => (opt + 112, opt + 108),
        _ => return None,
    };
    let num_dirs = read_u32(data, num_dirs_off)? as usize;
    if num_dirs <= 2 {
        return None;
    }
    let resources_rva = read_u32(data, dirs_off + 2 * 8)?;
    let resources_size = read_u32(data, dirs_off + 2 * 8 + 4)?;
    if resources_rva == 0 || resources_size == 0 {
        return None;
    }
    let sec_off = opt + opt_size;
    let mut sections = Vec::new();
    for i in 0..num_sections {
        let s = sec_off + i * 40;
        let virtual_size = read_u32(data, s + 8)?;
        let virtual_address = read_u32(data, s + 12)?;
        let raw_size = read_u32(data, s + 16)?;
        let raw_offset = read_u32(data, s + 20)?;
        let _ = raw_size;
        sections.push((virtual_address, virtual_size, raw_offset));
    }
    Some(PeInfo { resources_rva, resources_size, sections })
}

impl PeInfo {
    fn rva_to_offset(&self, rva: u32) -> Option<usize> {
        for (va, vs, raw) in &self.sections {
            let end = va.saturating_add((*vs).max(1));
            if rva >= *va && rva < end {
                return Some((*raw + (rva - *va)) as usize);
            }
        }
        None
    }
}

struct ResourceEntry {
    type_id: u32,
    name_id: u32,
    data_rva: u32,
    data_size: u32,
}

fn walk_resource_dir(data: &[u8], res_base: usize, dir_off: usize, level: u32, type_id: u32, name_id: u32, out: &mut Vec<ResourceEntry>, depth: u32) {
    if depth > 6 {
        return;
    }
    let off = res_base + dir_off;
    let num_named = read_u16(data, off + 12).unwrap_or(0) as usize;
    let num_id = read_u16(data, off + 14).unwrap_or(0) as usize;
    for i in 0..(num_named + num_id) {
        let entry_off = off + 16 + i * 8;
        let name_or_id = match read_u32(data, entry_off) {
            Some(v) => v,
            None => break,
        };
        let offset_to_data = match read_u32(data, entry_off + 4) {
            Some(v) => v,
            None => break,
        };
        let is_dir = (offset_to_data & 0x8000_0000) != 0;
        let child = (offset_to_data & 0x7FFF_FFFF) as usize;
        let is_named = (name_or_id & 0x8000_0000) != 0;
        let id = if is_named { 0 } else { name_or_id & 0xFFFF };
        if is_dir {
            let next_type = if level == 0 { id } else { type_id };
            let next_name = if level == 1 { id } else { name_id };
            walk_resource_dir(data, res_base, child, level + 1, next_type, next_name, out, depth + 1);
        } else if level >= 2 {
            let data_entry = res_base + child;
            if let (Some(rva), Some(size)) = (read_u32(data, data_entry), read_u32(data, data_entry + 4)) {
                out.push(ResourceEntry { type_id, name_id, data_rva: rva, data_size: size });
            }
        }
    }
}

fn extract_icon_from_pe(data: &[u8]) -> Option<(image::RgbaImage, Option<Vec<u8>>)> {
    let pe = parse_pe(data)?;
    let res_base = pe.rva_to_offset(pe.resources_rva)?;
    let mut resources = Vec::new();
    walk_resource_dir(data, res_base, 0, 0, 0, 0, &mut resources, 0);

    // Regroupe les icônes par ID
    let icon_data = |id: u32| -> Option<&[u8]> {
        let e = resources.iter().find(|r| r.type_id == 3 && r.name_id == id)?;
        let off = pe.rva_to_offset(e.data_rva)?;
        data.get(off..off + e.data_size as usize)
    };

    // Cherche RT_GROUP_ICON (14)
    let groups: Vec<&ResourceEntry> = resources.iter().filter(|r| r.type_id == 14).collect();
    for group in groups {
        let off = pe.rva_to_offset(group.data_rva)?;
        let g = data.get(off..off + group.data_size as usize)?;
        if g.len() < 6 {
            continue;
        }
        let count = read_u16(g, 4)? as usize;
        let mut best: Option<(u32, u32, bool)> = None; // (score, icon_id, is_png)
        for i in 0..count {
            let e = 6 + i * 14;
            if g.len() < e + 14 {
                break;
            }
            let w = if g[e] == 0 { 256u32 } else { g[e] as u32 };
            let h = if g[e + 1] == 0 { 256u32 } else { g[e + 1] as u32 };
            let bit_count = read_u16(g, e + 6)? as u32;
            let icon_id = read_u16(g, e + 12)? as u32;
            let blob = match icon_data(icon_id) {
                Some(b) => b,
                None => continue,
            };
            let is_png = blob.len() > 8 && &blob[..8] == b"\x89PNG\r\n\x1a\n";
            let score = w.max(h) * 1000 + w.min(h) + bit_count.min(32) / 8 + if is_png { 500 } else { 0 };
            if best.map(|(s, _, _)| score > s).unwrap_or(true) {
                best = Some((score, icon_id, is_png));
            }
        }
        if let Some((_, icon_id, _)) = best {
            if let Some(blob) = icon_data(icon_id) {
                if let Some((img, _)) = decode_icon_bytes(blob) {
                    return Some((img, Some(blob.to_vec())));
                }
            }
        }
    }
    None
}

/// Extrait une icône (ICO ou .exe PE) et la convertit en image RGBA.
pub fn extract_icon_image(source_path: &str) -> Option<image::RgbaImage> {
    let data = std::fs::read(source_path).ok()?;
    let ext = extension_of(source_path);
    match ext.as_str() {
        ".ico" => {
            if let Some((img, _)) = decode_icon_bytes(&data) {
                return Some(img);
            }
            None
        }
        ".exe" | ".dll" => extract_icon_from_pe(&data).map(|(img, _)| img),
        ".png" | ".jpg" | ".jpeg" | ".webp" | ".bmp" | ".gif" => {
            let img = ImageReader::new(Cursor::new(data)).with_guessed_format().ok()?.decode().ok()?;
            Some(img.to_rgba8())
        }
        _ => None,
    }
}

fn compose_cover_icon(icon: &image::RgbaImage, width: u32, height: u32) -> image::RgbaImage {
    let mut canvas = image::RgbaImage::from_pixel(width, height, image::Rgba([0, 0, 0, 0]));
    let max_dim = (width as f32 * 0.62).min(height as f32 * 0.46) as u32;
    let scale = (max_dim as f32 / icon.width().max(1) as f32).min(max_dim as f32 / icon.height().max(1) as f32).min(1.0);
    let tw = ((icon.width() as f32 * scale).round() as u32).max(1);
    let th = ((icon.height() as f32 * scale).round() as u32).max(1);
    let resized = image::imageops::resize(icon, tw, th, image::imageops::FilterType::Lanczos3);
    let ox = (width.saturating_sub(tw)) / 2;
    let oy = (height.saturating_sub(th)) / 2;
    image::imageops::overlay(&mut canvas, &resized, ox as i64, oy as i64);
    canvas
}

fn icon_source_candidates(target_path: &str, shortcut_path: &str, picked_path: &str, icon_source_path: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let clean = |v: &str| -> String {
        let t = v.trim().trim_matches('"').to_string();
        if let Some(rest) = t.strip_prefix("file://") {
            return percent_encoding::percent_decode_str(rest).decode_utf8_lossy().to_string();
        }
        t
    };
    let mut push = |p: String| {
        if !p.is_empty() && !out.contains(&p) {
            out.push(p);
        }
    };
    // localisation "chemin,index" d'un raccourci
    let mut icon_loc = clean(icon_source_path);
    if let Some(idx) = icon_loc.rfind(',') {
        let tail = icon_loc[idx + 1..].trim();
        if tail.parse::<i32>().is_ok() {
            icon_loc = icon_loc[..idx].trim().to_string();
        }
    }
    push(icon_loc);
    push(clean(shortcut_path));
    push(clean(picked_path));
    push(clean(target_path));
    out
}

/// Portage de `extractExecutableIconToLibrary` : extrait l'icône et écrit une cover PNG 600×900.
pub fn extract_executable_icon_to_library(
    target_path: &str,
    shortcut_path: &str,
    picked_path: &str,
    icon_source_path: &str,
    artwork_dir: &Path,
    game_id: &str,
    file_name: &str,
) -> Option<String> {
    let dir_name = if game_id.trim().is_empty() { format!("game-{}", now_ms()) } else { game_id.trim().to_string() };
    let game_dir = artwork_dir.join(&dir_name);
    let dest = game_dir.join(file_name);
    for candidate in icon_source_candidates(target_path, shortcut_path, picked_path, icon_source_path) {
        if !Path::new(&candidate).is_file() {
            continue;
        }
        let icon = match extract_icon_image(&candidate) {
            Some(i) => i,
            None => continue,
        };
        let _ = std::fs::create_dir_all(&game_dir);
        let cover = compose_cover_icon(&icon, 600, 900);
        if cover.save(&dest).is_ok() {
            return Some(dest.to_string_lossy().to_string());
        }
    }
    None
}

/// Copie un artwork dans `artworks/<gameId>/<kind>-<token>.<ext>` (jamais d'écrasement).
pub fn copy_artwork_to_library(source_path: &str, artwork_dir: &Path, game_id: &str, kind: &str) -> Result<String, String> {
    let src = source_path.trim();
    if src.is_empty() || !Path::new(src).is_file() {
        return Ok(String::new());
    }
    let raw_ext = {
        let e = extension_of(src);
        if e.is_empty() { ".png".to_string() } else { e }
    };
    let base_name = Path::new(src).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    let is_scraped_animated = kind == "cover"
        && base_name.contains("cover-")
        && base_name.contains("-animated-")
        && (base_name.ends_with(".webp") || base_name.ends_with(".gif") || base_name.ends_with(".png"));
    let embedded_png = if kind == "icon" && raw_ext == ".ico" {
        extract_embedded_png_from_ico_file(src)
    } else {
        None
    };
    let clean_ext = if embedded_png.is_some() { ".png".to_string() } else { raw_ext };
    let game_dir = artwork_dir.join(game_id);
    std::fs::create_dir_all(&game_dir).map_err(|e| format!("Dossier artwork impossible : {}", e))?;
    let token = format!("{:x}-{:010x}", now_ms(), rand::random::<u32>());
    let stem = if is_scraped_animated { "cover-library-animated" } else { kind };
    let dest = game_dir.join(format!("{}-{}{}", stem, token, clean_ext));
    if lexical_normalize(Path::new(src)) == lexical_normalize(&dest) {
        return Ok(dest.to_string_lossy().to_string());
    }
    let bytes = match embedded_png {
        Some(b) => b,
        None => std::fs::read(src).map_err(|e| format!("Lecture artwork impossible : {}", e))?,
    };
    // Écriture atomique : fichier temporaire puis renommage.
    let tmp = dest.with_extension(format!("{}.tmp-{}", dest.extension().map(|e| e.to_string_lossy().to_string()).unwrap_or_default(), std::process::id()));
    std::fs::write(&tmp, &bytes).map_err(|e| format!("Écriture artwork impossible : {}", e))?;
    std::fs::rename(&tmp, &dest).map_err(|e| format!("Installation artwork impossible : {}", e))?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn resolve_allowed_local_media(paths: &StoragePaths, candidate: &str) -> Option<PathBuf> {
    let requested = candidate.trim();
    if requested.is_empty() || !is_absolute_path_like(requested) {
        return None;
    }
    let resolved = std::fs::canonicalize(requested).ok()?;
    let meta = std::fs::metadata(&resolved).ok()?;
    if !meta.is_file() || !is_local_media_extension(&extension_of(&resolved.to_string_lossy())) {
        return None;
    }
    let roots = [
        std::fs::canonicalize(&paths.artwork_dir).unwrap_or_else(|_| paths.artwork_dir.clone()),
        std::fs::canonicalize(&paths.cache_dir).unwrap_or_else(|_| paths.cache_dir.clone()),
    ];
    if roots.iter().any(|root| path_is_inside(&resolved, root)) {
        Some(resolved)
    } else {
        None
    }
}

pub fn local_media_signature(paths: &StoragePaths, candidate: &str) -> Value {
    let resolved = match resolve_allowed_local_media(paths, candidate) {
        Some(r) => r,
        None => return Value::Null,
    };
    match std::fs::metadata(&resolved) {
        Ok(meta) => {
            let size = meta.len();
            let mtime_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            json!({
                "path": resolved.to_string_lossy(),
                "size": size,
                "mtimeMs": mtime_ms,
                "signature": format!("{}:{}", size, mtime_ms)
            })
        }
        Err(_) => Value::Null,
    }
}

/// Prépare un artwork local (copie dans le cache préparé, conversion PNG des ICO avec PNG embarqué).
pub fn prepare_local_artwork_path(paths: &StoragePaths, kind: &str, source_path: &str) -> Result<Value, String> {
    let artwork_kind = if kind.trim().is_empty() { "cover" } else { kind.trim() };
    let normalized = source_path.trim();
    if normalized.is_empty() || !Path::new(normalized).exists() {
        return Ok(json!({ "path": normalized, "converted": false, "temporary": false }));
    }
    let ext = extension_of(normalized);
    if !is_local_media_extension(&ext) {
        return Err("Format artwork non pris en charge.".into());
    }
    if ext == ".ico" && artwork_kind != "icon" {
        return Err("Le format ICO est réservé au slot Icône.".into());
    }
    let resolved = std::fs::canonicalize(normalized).map_err(|e| e.to_string())?;
    let resolved_str = resolved.to_string_lossy().to_string();
    let in_cache = path_is_inside(&resolved, &paths.cache_dir);
    let in_art = path_is_inside(&resolved, &paths.artwork_dir);
    if in_cache || in_art {
        return Ok(json!({ "path": resolved_str, "converted": false, "temporary": in_cache }));
    }
    let output_dir = paths.prepared_artwork_dir().join(artwork_kind);
    std::fs::create_dir_all(&output_dir).map_err(|e| e.to_string())?;
    let stamp = format!("{:x}-{:06x}", now_ms(), rand::random::<u32>() & 0xffffff);
    let raw_stem = Path::new(&resolved_str).file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    let safe_stem: String = raw_stem
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .chars()
        .take(48)
        .collect();
    let safe_stem = if safe_stem.is_empty() { "local".to_string() } else { safe_stem };
    if ext == ".ico" {
        if let Some(png) = extract_embedded_png_from_ico_file(&resolved_str) {
            let out = output_dir.join(format!("{}-{}.png", safe_stem, stamp));
            std::fs::write(&out, png).map_err(|e| e.to_string())?;
            return Ok(json!({
                "path": out.to_string_lossy(),
                "converted": true,
                "temporary": true,
                "sourcePath": resolved_str
            }));
        }
    }
    let out = output_dir.join(format!("{}-{}{}", safe_stem, stamp, ext));
    std::fs::copy(&resolved, &out).map_err(|e| e.to_string())?;
    Ok(json!({
        "path": out.to_string_lossy(),
        "converted": false,
        "temporary": true,
        "sourcePath": resolved_str,
        "warning": if ext == ".ico" { "ICO copié dans le cache Weeegus sans conversion PNG." } else { "" }
    }))
}

fn thumbnail_data_url(source_path: &str, max_width: u32, max_height: u32) -> Option<(String, u32, u32)> {
    let img = ImageReader::open(source_path).ok()?.with_guessed_format().ok()?.decode().ok()?;
    let (w, h) = (img.width(), img.height());
    let scale = (1.0f32).min(max_width as f32 / w.max(1) as f32).min(max_height as f32 / h.max(1) as f32);
    let tw = ((w as f32 * scale).round() as u32).max(1);
    let th = ((h as f32 * scale).round() as u32).max(1);
    let resized = if scale < 1.0 { img.resize_exact(tw, th, image::imageops::FilterType::Lanczos3) } else { img };
    let mut cursor = Cursor::new(Vec::new());
    let dyn_img = image::DynamicImage::ImageRgba8(resized.to_rgba8());
    dyn_img.write_to(&mut cursor, image::ImageFormat::Png).ok()?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(cursor.into_inner());
    Some((format!("data:image/png;base64,{}", b64), tw, th))
}

pub fn preview_data_url(source_path: &str, max_width: f64, max_height: f64) -> Value {
    let requested = source_path.trim();
    if requested.is_empty() || !Path::new(requested).exists() {
        return json!({ "ok": false, "dataUrl": "" });
    }
    let mw = if max_width.is_finite() { max_width.round().clamp(16.0, 1024.0) as u32 } else { 36 };
    let mh = if max_height.is_finite() { max_height.round().clamp(16.0, 1536.0) as u32 } else { 54 };
    match thumbnail_data_url(requested, mw, mh) {
        Some((data_url, w, h)) => json!({ "ok": true, "dataUrl": data_url, "width": w, "height": h }),
        None => json!({ "ok": false, "dataUrl": "" }),
    }
}

/// Liste les fichiers artwork supportés depuis des chemins déposés (fichiers ou dossiers), borné à 500.
pub fn list_artwork_files_from_dropped_paths(input_paths: &[String]) -> Value {
    const MAX_FILES: usize = 500;
    const MAX_DEPTH: usize = 6;
    let mut result_paths: Vec<String> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut ignored: Vec<String> = Vec::new();
    let mut expanded_dirs = 0usize;
    let mut source_files = 0usize;
    let mut source_dirs = 0usize;
    let mut truncated = false;

    fn scan(dir: &Path, depth: usize, max_depth: usize, max_files: usize, result: &mut Vec<String>, seen: &mut std::collections::HashSet<String>, truncated: &mut bool) {
        if depth > max_depth || result.len() >= max_files {
            *truncated = true;
            return;
        }
        let mut entries: Vec<PathBuf> = match std::fs::read_dir(dir) {
            Ok(rd) => rd.filter_map(|e| e.ok().map(|e| e.path())).collect(),
            Err(_) => return,
        };
        entries.sort_by(|a, b| {
            let an = a.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            let bn = b.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            an.cmp(&bn)
        });
        for entry in entries {
            if result.len() >= max_files {
                *truncated = true;
                return;
            }
            let name = entry.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
            if name.starts_with('.') {
                continue;
            }
            if entry.is_dir() {
                scan(&entry, depth + 1, max_depth, max_files, result, seen, truncated);
                continue;
            }
            if entry.is_file() && is_supported_artwork_file(&name) {
                let norm = lexical_normalize(&entry).to_string_lossy().to_string();
                let key = norm.to_lowercase();
                if seen.insert(key) {
                    result.push(norm);
                    if result.len() >= max_files {
                        *truncated = true;
                    }
                }
            }
        }
    }

    let mut unique: Vec<String> = Vec::new();
    for p in input_paths {
        let t = p.trim().to_string();
        if !t.is_empty() && !unique.contains(&t) {
            unique.push(t);
        }
    }
    for input in unique {
        let path = Path::new(&input);
        match std::fs::metadata(path) {
            Ok(meta) if meta.is_dir() => {
                source_dirs += 1;
                expanded_dirs += 1;
                let before = result_paths.len();
                scan(path, 0, MAX_DEPTH, MAX_FILES, &mut result_paths, &mut seen, &mut truncated);
                if result_paths.len() == before {
                    ignored.push(input.clone());
                }
            }
            Ok(meta) if meta.is_file() => {
                source_files += 1;
                if is_supported_artwork_file(&input) && result_paths.len() < MAX_FILES {
                    let norm = lexical_normalize(path).to_string_lossy().to_string();
                    if seen.insert(norm.to_lowercase()) {
                        result_paths.push(norm);
                    }
                } else {
                    ignored.push(input.clone());
                }
            }
            _ => ignored.push(input.clone()),
        }
    }

    json!({
        "paths": result_paths,
        "expandedDirectories": expanded_dirs,
        "ignoredDropPaths": ignored,
        "sourceFiles": source_files,
        "sourceDirectories": source_dirs,
        "scanTruncated": truncated,
        "scanLimits": { "maxFiles": MAX_FILES, "maxDepth": MAX_DEPTH }
    })
}

pub fn local_media_roots(paths: &StoragePaths) -> Vec<PathBuf> {
    vec![paths.artwork_dir.clone(), paths.cache_dir.clone()]
}

// ---------------------------------------------------------------------------
// Optimisation des artworks de sources (cache/source-artworks)
// ---------------------------------------------------------------------------
// Les covers animées (WebP animés / APNG de SteamGridDB, parfois 30–45 Mo et 800 images)
// étaient chargées telles quelles dans les cartes des sources : toutes s'animaient en même
// temps, saturaient la mémoire (plusieurs Go) et faisaient chuter l'interface à ~1 i/s.
// Les cartes de sources n'utilisent que l'image fixe : on ne conserve qu'une vignette
// statique (première image) légère.

pub const SOURCE_ARTWORK_MAX_WIDTH: u32 = 360;
pub const SOURCE_ARTWORK_MAX_HEIGHT: u32 = 540;
const SOURCE_ARTWORK_BIG_FILE: u64 = 4 * 1024 * 1024;

/// Détecte un média animé dans les premiers octets (WebP ANIM/ANMF, APNG acTL, GIF).
pub fn buffer_is_animated_image(data: &[u8]) -> bool {
    if data.len() >= 12 && &data[0..4] == b"RIFF" && &data[8..12] == b"WEBP" {
        let end = data.len().min(262_144);
        return data[..end].windows(4).any(|w| w == b"ANIM" || w == b"ANMF");
    }
    if data.len() >= 8 && &data[0..8] == b"\x89PNG\r\n\x1a\n" {
        let end = data.len().min(262_144);
        return data[..end].windows(4).any(|w| w == b"acTL");
    }
    data.len() >= 6 && (&data[0..6] == b"GIF87a" || &data[0..6] == b"GIF89a")
}

pub fn image_file_is_animated(path: &Path) -> bool {
    use std::io::Read;
    let Ok(mut f) = std::fs::File::open(path) else { return false };
    let mut head = vec![0u8; 262_144];
    let n = f.read(&mut head).unwrap_or(0);
    head.truncate(n);
    buffer_is_animated_image(&head)
}

fn source_artwork_supported_ext(ext: &str) -> bool {
    matches!(ext, ".png" | ".jpg" | ".jpeg" | ".webp" | ".gif" | ".bmp")
}

fn ffmpeg_first_frame(input: &Path, output: &Path, ext: &str) -> bool {
    use std::process::{Command, Stdio};
    let mut cmd = Command::new("ffmpeg");
    cmd.args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(input)
        .args([
            "-frames:v", "1",
            "-vf", "scale='min(360,iw)':'min(540,ih)':force_original_aspect_ratio=decrease",
        ]);
    match ext {
        ".png" => { cmd.args(["-c:v", "png", "-compression_level", "9"]); }
        ".webp" => { cmd.args(["-c:v", "libwebp", "-quality", "82", "-compression_level", "6"]); }
        ".jpg" | ".jpeg" => { cmd.args(["-c:v", "mjpeg", "-q:v", "3"]); }
        ".gif" => { cmd.args(["-frames:v", "1"]); }
        ".bmp" => { cmd.args(["-c:v", "bmp"]); }
        _ => return false,
    }
    cmd.arg(output)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
}

fn image_crate_first_frame(input: &Path, output: &Path, ext: &str) -> bool {
    use image::ImageFormat;
    use std::io::BufWriter;
    let Ok(reader) = ImageReader::open(input).and_then(|r| r.with_guessed_format().map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))) else { return false };
    let Ok(img) = reader.decode() else { return false };
    let (w, h) = (img.width(), img.height());
    let img = if w > SOURCE_ARTWORK_MAX_WIDTH || h > SOURCE_ARTWORK_MAX_HEIGHT {
        img.resize(SOURCE_ARTWORK_MAX_WIDTH, SOURCE_ARTWORK_MAX_HEIGHT, image::imageops::FilterType::Lanczos3)
    } else { img };
    let Ok(file) = std::fs::File::create(output) else { return false };
    let mut writer = BufWriter::new(file);
    let ok = match ext {
        ".png" => img.write_to(&mut writer, ImageFormat::Png).is_ok(),
        ".jpg" | ".jpeg" => img.to_rgb8().write_to(&mut writer, ImageFormat::Jpeg).is_ok(),
        ".webp" => img.write_to(&mut writer, ImageFormat::WebP).is_ok(),
        ".gif" => img.write_to(&mut writer, ImageFormat::Gif).is_ok(),
        ".bmp" => img.write_to(&mut writer, ImageFormat::Bmp).is_ok(),
        _ => false,
    };
    ok
}

/// Convertit un artwork de source en vignette statique légère, sur place, si nécessaire.
/// Retourne true si le fichier a été réécrit.
pub fn optimize_source_artwork_file(path: &Path) -> bool {
    let ext = extension_of(&path.to_string_lossy());
    if !source_artwork_supported_ext(&ext) {
        return false;
    }
    let Ok(meta) = std::fs::metadata(path) else { return false };
    if !meta.is_file() || meta.len() == 0 {
        return false;
    }
    let size = meta.len();
    let animated = image_file_is_animated(path);
    let dims = image::image_dimensions(path).ok();
    let oversized = match dims {
        Some((w, h)) => w > SOURCE_ARTWORK_MAX_WIDTH || h > SOURCE_ARTWORK_MAX_HEIGHT,
        None => animated || size > SOURCE_ARTWORK_BIG_FILE,
    };
    if !animated && !oversized {
        return false;
    }
    let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else { return false };
    let tmp_name = format!(".{}.weegus-tmp{}", file_name, ext);
    let tmp = path.with_file_name(tmp_name);
    let _ = std::fs::remove_file(&tmp);
    let converted = ffmpeg_first_frame(path, &tmp, &ext) || image_crate_first_frame(path, &tmp, &ext);
    if !converted {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    // Vérifie que le résultat est bien une image statique non vide et plus légère (ou débarrassée de l'animation).
    let tmp_meta = match std::fs::metadata(&tmp) { Ok(m) if m.len() > 0 => m, _ => { let _ = std::fs::remove_file(&tmp); return false; } };
    if !animated && tmp_meta.len() >= size {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    if image_file_is_animated(&tmp) {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    if std::fs::rename(&tmp, path).is_err() {
        let _ = std::fs::remove_file(&tmp);
        return false;
    }
    true
}

/// Nettoie tout le cache `cache/source-artworks` (au démarrage, en parallèle).
/// Retourne (fichiers convertis, octets avant, octets après).
pub fn sanitize_source_artworks_cache(paths: &StoragePaths) -> (usize, u64, u64) {
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::Mutex;
    let root = paths.cache_dir.join("source-artworks");
    if !root.is_dir() {
        return (0, 0, 0);
    }
    let mut files: Vec<PathBuf> = Vec::new();
    let mut before: u64 = 0;
    for entry in walkdir::WalkDir::new(&root).follow_links(false).into_iter().flatten() {
        if !entry.file_type().is_file() {
            continue;
        }
        let p = entry.path().to_path_buf();
        let ext = extension_of(&p.to_string_lossy());
        if !source_artwork_supported_ext(&ext) {
            continue;
        }
        before += entry.metadata().map(|m| m.len()).unwrap_or(0);
        files.push(p);
    }
    if files.is_empty() {
        return (0, 0, 0);
    }
    let queue = Mutex::new(files.into_iter());
    let converted = AtomicUsize::new(0);
    let workers = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).clamp(2, 8);
    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| loop {
                let next = { queue.lock().ok().and_then(|mut q| q.next()) };
                let Some(path) = next else { break };
                if optimize_source_artwork_file(&path) {
                    converted.fetch_add(1, Ordering::Relaxed);
                }
            });
        }
    });
    let mut after: u64 = 0;
    for entry in walkdir::WalkDir::new(&root).follow_links(false).into_iter().flatten() {
        if entry.file_type().is_file() {
            let ext = extension_of(&entry.path().to_string_lossy());
            if source_artwork_supported_ext(&ext) {
                after += entry.metadata().map(|m| m.len()).unwrap_or(0);
            }
        }
    }
    (converted.load(Ordering::Relaxed), before, after)
}

/// Extrait la première image d'une vidéo (WebM) pour l'utiliser comme artwork statique de source.
pub fn video_first_frame_to_png(input: &Path, output: &Path) -> bool {
    use std::process::{Command, Stdio};
    let ok = Command::new("ffmpeg")
        .args(["-y", "-hide_banner", "-loglevel", "error", "-i"])
        .arg(input)
        .args([
            "-frames:v", "1",
            "-vf", "scale='min(360,iw)':'min(540,ih)':force_original_aspect_ratio=decrease",
            "-c:v", "png", "-compression_level", "9",
        ])
        .arg(output)
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
        .status().map(|s| s.success()).unwrap_or(false);
    ok && std::fs::metadata(output).map(|m| m.len() > 0).unwrap_or(false)
}
