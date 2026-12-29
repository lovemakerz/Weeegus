use serde_json::{json, Value};
use std::path::PathBuf;
use weeegus_lib::animated_covers::is_animated_cover_path;
use weeegus_lib::backup;
use weeegus_lib::data::{create_default_data, DataManager};
use weeegus_lib::paths::StoragePaths;
use weeegus_lib::providers::parse_text_vdf;
use weeegus_lib::settings_schema::{apply_mandatory_default_theme_reset, merge_settings_patch, normalize_settings};
use weeegus_lib::util::*;

fn temp_root(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("weeegus-test-{}-{}-{}", name, std::process::id(), now_ms()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn make_paths(name: &str) -> StoragePaths {
    let root = temp_root(name);
    StoragePaths::from_root(root.clone(), root.clone(), root, "portable".into())
}

fn tiny_png(w: u32, h: u32) -> Vec<u8> {
    let img = image::RgbaImage::from_pixel(w, h, image::Rgba([120, 60, 220, 255]));
    let mut cursor = std::io::Cursor::new(Vec::new());
    image::DynamicImage::ImageRgba8(img).write_to(&mut cursor, image::ImageFormat::Png).unwrap();
    cursor.into_inner()
}

#[test]
fn settings_defaults_and_reset_version() {
    let paths = make_paths("settings");
    let dm = DataManager::new(paths.clone());
    let data = dm.load().unwrap();
    assert_eq!(data["schemaVersion"], 6);
    assert_eq!(data["settings"]["appearance"]["theme"], "weegus-dev");
    assert_eq!(data["settings"]["appearance"]["accentColor"], "#6c63ff");
    assert_eq!(data["settings"]["categories"]["globalColor"], "#8a2be2");
    assert_eq!(data["settings"]["personalization"]["defaultThemeResetVersion"], "0.4.257");
    assert_eq!(data["settings"]["artworks"]["animatedCovers"], "hover");
    assert_eq!(data["settings"]["artworks"]["animatedCoverPerformance"], "performance");
    assert!(data["settings"]["artworks"]["preferAnimatedCovers"].as_bool().unwrap());
    assert_eq!(data["settings"]["onboarding"]["status"], "pending");
    assert_eq!(data["radio"]["volume"], 0.72);
    assert_eq!(data["sourceUi"]["version"], 1);
    // fichier réellement écrit
    assert!(paths.data_file.is_file());
}

#[test]
fn settings_hidden_fields_and_reset_once() {
    let mut settings = normalize_settings(&json!({
        "general": { "language": "fr", "customHidden": "keep-me" },
        "dialogs": { "lastGameDirectory": "/tmp" }
    }));
    assert_eq!(settings["general"]["customHidden"], "keep-me");
    assert_eq!(settings["general"]["language"], "fr");
    // le reset unique conserve les champs inconnus mais applique Weeegus Default
    settings["appearance"]["accentColor"] = json!("#ff0000");
    let (reset, applied) = apply_mandatory_default_theme_reset(&settings, "2026-01-01T00:00:00.000Z");
    assert!(applied);
    assert_eq!(reset["appearance"]["accentColor"], "#6c63ff");
    assert_eq!(reset["general"]["customHidden"], "keep-me");
    assert_eq!(reset["general"]["language"], "fr");
    // deuxième passage : pas de nouveau reset
    let (again, applied2) = apply_mandatory_default_theme_reset(&reset, "2026-02-01T00:00:00.000Z");
    assert!(!applied2);
    assert_eq!(again["personalization"]["defaultThemeResetAt"], "2026-01-01T00:00:00.000Z");
    // patch : les couleurs de catégories remplacent entièrement la table
    let patched = merge_settings_patch(&reset, &json!({ "categories": { "colors": { "all": "#112233" } } }));
    let colors = patched["categories"]["colors"].as_object().unwrap();
    assert_eq!(colors.len(), 1);
    assert_eq!(colors["all"], "#112233");
}

#[test]
fn data_manager_crud_and_linux_profile() {
    let paths = make_paths("crud");
    let dm = DataManager::new(paths.clone());
    let cover_src = paths.portable_root.join("source-cover.png");
    std::fs::write(&cover_src, tiny_png(60, 90)).unwrap();

    let saved = dm.add_game(&json!({
        "title": "Ma Super Aventure",
        "target": "/usr/bin/true",
        "type": "exe",
        "args": "--foo bar",
        "artworkPaths": { "cover": cover_src.to_string_lossy() },
        "linux": { "runner": "proton", "proton": "/opt/Proton/GE-Proton", "prefix": "~/prefixes/test", "mangohud": true, "launchArgs": "PROTON_LOG=1 %command%" }
    })).unwrap();
    assert_eq!(saved["games"].as_array().unwrap().len(), 1);
    let game = &saved["games"][0];
    let id = game["id"].as_str().unwrap().to_string();
    assert_eq!(game["title"], "Ma Super Aventure");
    assert_eq!(game["linux"]["runner"], "proton");
    assert_eq!(game["linux"]["mangohud"], true);
    let cover = game["artworks"]["cover"].as_str().unwrap().to_string();
    assert!(std::path::Path::new(&cover).is_file(), "cover copiée dans la bibliothèque");
    // le chemin est stocké relatif dans le fichier
    let raw: Value = serde_json::from_str(&std::fs::read_to_string(&paths.data_file).unwrap()).unwrap();
    let stored_cover = raw["games"][0]["artworks"]["cover"].as_str().unwrap();
    assert!(stored_cover.starts_with("artworks/"), "chemin portable stocké : {}", stored_cover);

    let updated = dm.update_game(&id, &json!({ "favorite": true, "linux": { "runner": "wine", "wow64": true } })).unwrap();
    assert_eq!(updated["games"][0]["favorite"], true);
    assert_eq!(updated["games"][0]["linux"]["runner"], "wine");
    assert_eq!(updated["games"][0]["linux"]["wow64"], true);
    // conservation des autres champs du profil
    assert_eq!(updated["games"][0]["linux"]["prefix"], "~/prefixes/test");

    let cat = dm.add_category("Action RPG").unwrap();
    assert_eq!(cat["categories"][0]["id"], "action-rpg");
    let cat_id = cat["categories"][0]["id"].as_str().unwrap().to_string();
    let with_cat = dm.update_game(&id, &json!({ "categoryId": cat_id })).unwrap();
    assert_eq!(with_cat["games"][0]["categoryId"], "action-rpg");
    // suppression catégorie → jeu décatégorisé
    let no_cat = dm.update_settings_and_categories(&json!({}), Some(&vec![])).unwrap();
    assert_eq!(no_cat["games"][0]["categoryId"], "");

    let recent = dm.record_recent_launch(&json!({ "gameId": id })).unwrap();
    assert_eq!(recent["recentLaunches"].as_array().unwrap().len(), 1);
    assert_eq!(recent["recentLaunches"][0]["key"], format!("library:{}", id));

    let deleted = dm.delete_game(&id).unwrap();
    assert!(deleted["games"].as_array().unwrap().is_empty());
    // le média orphelin est nettoyé
    assert!(!std::path::Path::new(&cover).exists());
}

#[test]
fn backup_zip_roundtrip_and_rejection() {
    let paths = make_paths("backup");
    let dm = DataManager::new(paths.clone());
    let cover_src = paths.portable_root.join("src.png");
    std::fs::write(&cover_src, tiny_png(80, 120)).unwrap();
    let saved = dm.add_game(&json!({
        "title": "Jeu Sauvegarde", "target": "/usr/bin/true", "artworkPaths": { "cover": cover_src.to_string_lossy() }, "favorite": true
    })).unwrap();
    let game_id = saved["games"][0]["id"].as_str().unwrap().to_string();
    dm.add_category("Test").unwrap();
    dm.update_radio(&json!({ "favorites": ["station-1"], "volume": 0.5 })).unwrap();

    let backup_file = paths.portable_root.join("export-test.weegusbackup");
    let exported = backup::export_full_backup(&paths, &dm, &backup_file).unwrap();
    assert_eq!(exported["formatVersion"], 3);
    assert_eq!(exported["games"], 1);
    assert!(backup_file.is_file());
    assert!(exported["files"].as_i64().unwrap() >= 2);
    // pas de `.tmp` résiduel
    assert!(!paths.portable_root.join("export-test.weegusbackup.tmp").exists());

    // modifie les données après export
    dm.delete_game(&game_id).unwrap();
    dm.add_category("Autre").unwrap();
    assert_eq!(dm.load().unwrap()["games"].as_array().unwrap().len(), 0);

    let imported = backup::import_full_backup(&paths, &dm, &backup_file).unwrap();
    assert_eq!(imported["games"], 1);
    let after = dm.load().unwrap();
    assert_eq!(after["games"][0]["title"], "Jeu Sauvegarde");
    assert_eq!(after["games"][0]["favorite"], true);
    let cover_path = after["games"][0]["artworks"]["cover"].as_str().unwrap();
    assert!(std::path::Path::new(cover_path).is_file(), "cover restaurée : {}", cover_path);
    assert_eq!(after["radio"]["favorites"][0], "station-1");
    let auto_backup = imported["automaticBackupPath"].as_str().unwrap();
    assert!(std::path::Path::new(auto_backup).is_file(), "sauvegarde automatique pré-import");

    // archive corrompue refusée sans destruction
    let corrupted = paths.portable_root.join("corrupt.weegusbackup");
    std::fs::write(&corrupted, b"not a zip nor json").unwrap();
    let err = backup::import_full_backup(&paths, &dm, &corrupted).unwrap_err();
    assert!(!err.is_empty());
    assert_eq!(dm.load().unwrap()["games"].as_array().unwrap().len(), 1);

    // ancienne sauvegarde JSON v2 (format monolithique) toujours importable
    let legacy = json!({
        "kind": "weegus-full-backup", "formatVersion": 2, "schemaVersion": 6, "appVersion": "0.4.295",
        "exportedAt": "2026-01-01T00:00:00.000Z",
        "data": { "schemaVersion": 6, "games": [{ "id": "jeu-json", "title": "Jeu JSON", "launch": { "target": "/usr/bin/true", "type": "exe" } }], "categories": [] },
        "files": []
    });
    let legacy_path = paths.portable_root.join("legacy.weegusbackup");
    std::fs::write(&legacy_path, serde_json::to_string(&legacy).unwrap()).unwrap();
    let imported_legacy = backup::import_full_backup(&paths, &dm, &legacy_path).unwrap();
    assert_eq!(imported_legacy["formatVersion"], 2);
    let after_legacy = dm.load().unwrap();
    assert_eq!(after_legacy["games"][0]["title"], "Jeu JSON");
}

#[test]
fn vdf_parser_and_animated_detection() {
    let vdf = r#"
        "libraryfolders"
        {
            "0"
            {
                "path"      "/home/user/.local/share/Steam"
                "label"     ""
                "apps"
                {
                    "228980"  "1234"
                }
            }
            "1" { "path" "/mnt/games/SteamLibrary" }
        }
    "#;
    let parsed = parse_text_vdf(vdf);
    assert_eq!(parsed["libraryfolders"]["0"]["path"], "/home/user/.local/share/Steam");
    assert_eq!(parsed["libraryfolders"]["1"]["path"], "/mnt/games/SteamLibrary");
    assert_eq!(parsed["libraryfolders"]["0"]["apps"]["228980"], "1234");

    let dir = temp_root("animated");
    let gif = dir.join("a.gif");
    std::fs::write(&gif, b"GIF89a\x01\x00\x01\x00\x00\x00\x00;").unwrap();
    assert!(is_animated_cover_path(&gif.to_string_lossy()));
    let png = dir.join("b.png");
    std::fs::write(&png, tiny_png(40, 40)).unwrap();
    assert!(!is_animated_cover_path(&png.to_string_lossy()));
    let webm = dir.join("c.webm");
    std::fs::write(&webm, [0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]).unwrap();
    assert!(is_animated_cover_path(&webm.to_string_lossy()));
    let fake = dir.join("d.gif");
    std::fs::write(&fake, b"not a gif at all").unwrap();
    assert!(!is_animated_cover_path(&fake.to_string_lossy()));
}

#[test]
fn default_data_is_valid_json_shape() {
    let data = create_default_data();
    assert_eq!(data["schemaVersion"], 6);
    assert!(data["games"].is_array());
    assert!(data["categories"].is_array());
    assert_eq!(data["settings"]["updates"]["channel"], "stable");
}
