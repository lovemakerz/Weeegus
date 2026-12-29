use std::path::Path;

/// Déclare chaque fichier de l'interface comme dépendance du build : sans cela, Cargo ne
/// relance pas `tauri_build` quand seul un CSS/JS/HTML change et l'ancienne carte d'assets
/// (embarquée dans le binaire) reste utilisée.
fn register_frontend_reruns(dir: &Path) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                register_frontend_reruns(&path);
            } else {
                println!("cargo:rerun-if-changed={}", path.display());
            }
        }
    }
}

fn build_vblank_shim() {
    // Correctif 120 Hz Linux (WebKitGTK/NVIDIA) embarqué dans le binaire puis extrait
    // au démarrage. Ignoré sur Windows.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("linux") {
        return;
    }
    let source = Path::new("native/weeegus_vblank.c");
    println!("cargo:rerun-if-changed={}", source.display());
    println!("cargo:rerun-if-changed=native/gstreamer-good.tar.gz");
    if !source.is_file() {
        return;
    }
    let out_dir = std::env::var("OUT_DIR").expect("OUT_DIR manquant");
    let output = Path::new(&out_dir).join("libweeegus_vblank.so");
    let compiler = std::env::var("CC").unwrap_or_else(|_| "cc".to_string());
    let status = std::process::Command::new(&compiler)
        .args(["-O2", "-shared", "-fPIC", "-o"])
        .arg(&output)
        .arg(source)
        .arg("-ldl")
        .status();
    match status {
        Ok(s) if s.success() => {}
        other => panic!("compilation du correctif vblank impossible : {:?}", other),
    }
}

fn main() {
    println!("cargo:rerun-if-changed=build.rs");
    println!("cargo:rerun-if-changed=tauri.conf.json");
    register_frontend_reruns(Path::new("ui"));
    build_vblank_shim();
    tauri_build::build()
}
