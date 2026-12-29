//! Tests réseau des artworks officiels Steam (repli quand SteamGridDB n'a aucun média).
//! Exécution manuelle : `cargo test --test steam_official -- --ignored --nocapture`

use serde_json::json;
use std::sync::Arc;
use weeegus_lib::paths::StoragePaths;
use weeegus_lib::state::AppState;
use weeegus_lib::steamgriddb::{browse_steamgriddb, scrape_steamgriddb};

fn temp_state(name: &str) -> (Arc<AppState>, std::path::PathBuf) {
    let root = std::env::temp_dir().join(format!("weeegus-official-test-{}-{}", std::process::id(), name));
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    let paths = StoragePaths::from_root(root.clone(), root.clone(), root.clone(), "portable".into());
    paths.ensure_dirs();
    (Arc::new(AppState::new(paths)), root)
}

#[test]
#[ignore = "réseau requis : vérifie le repli artworks officiels Steam pour Aim Assault (AppID 3047310)"]
fn aim_assault_scrape_et_browse_utilisent_les_artworks_officiels_steam() {
    let (state, root) = temp_state("aim-assault");
    let rt = tokio::runtime::Builder::new_multi_thread().enable_all().build().unwrap();

    let scrape = rt.block_on(scrape_steamgriddb(&state, json!({
        "title": "Aim Assault",
        "targetPath": "/mnt/SSD JEUX & VR/VR/Aim Assault/AimAssault.exe",
        "providedName": "",
        "nameSource": "",
        "preferAnimatedCovers": true,
        "replaceExisting": false,
        "existingArtworks": {}
    }))).expect("scrape Aim Assault");
    println!("SCRAPE = {}", serde_json::to_string_pretty(&scrape).unwrap());
    assert_eq!(scrape["ok"], true, "scrape en échec: {}", scrape);
    assert_eq!(scrape["game"]["steamAppid"], "3047310");
    let assignments = scrape["assignments"].as_object().expect("assignments");
    for kind in ["cover", "hero", "header", "logo"] {
        let path = assignments.get(kind).and_then(|v| v.as_str()).unwrap_or("");
        assert!(!path.is_empty(), "artwork officiel manquant pour {} : {}", kind, scrape);
        assert!(std::path::Path::new(path).is_file(), "fichier absent: {}", path);
        assert!(path.contains("-steam-"), "fichier non marqué steam: {}", path);
        assert_eq!(scrape["sources"][kind], "steam_original", "source incorrecte pour {}", kind);
    }

    let browse = rt.block_on(browse_steamgriddb(&state, json!({
        "kind": "cover",
        "title": "Aim Assault",
        "limit": 6,
        "offset": 0,
        "preferAnimatedCovers": false
    }))).expect("browse Aim Assault");
    println!("BROWSE = {}", serde_json::to_string_pretty(&browse).unwrap());
    assert_eq!(browse["ok"], true, "browse en échec: {}", browse);
    let results = browse["results"].as_array().cloned().unwrap_or_default();
    assert!(!results.is_empty(), "aucun résultat de browse: {}", browse);
    assert!(results.iter().any(|r| r["source"] == "steam_original"), "aucune source steam_original: {}", browse);
    for result in results.iter().filter(|r| r["source"] == "steam_original") {
        let path = result["path"].as_str().unwrap_or("");
        assert!(std::path::Path::new(path).is_file(), "fichier browse absent: {}", path);
    }
    let _ = std::fs::remove_dir_all(&root);
}

