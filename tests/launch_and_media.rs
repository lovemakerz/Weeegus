use serde_json::json;
use std::path::PathBuf;
use std::process::Command;
use weeegus_lib::animated_covers::{AnimatedCoverEngine, ProgressSink};
use weeegus_lib::launch::{build_spec, normalize_profile};
use weeegus_lib::paths::StoragePaths;
use weeegus_lib::util::*;

fn make_paths(name: &str) -> StoragePaths {
    let dir = std::env::temp_dir().join(format!("weeegus-test-{}-{}-{}", name, std::process::id(), now_ms()));
    std::fs::create_dir_all(&dir).unwrap();
    StoragePaths::from_root(dir.clone(), dir.clone(), dir, "portable".into())
}

#[cfg(not(target_os = "windows"))]
#[test]
fn native_linux_spec_with_launch_args() {
    let paths = make_paths("native");
    let script = paths.portable_root.join("run.sh");
    std::fs::write(&script, "#!/bin/sh\necho ok\n").unwrap();
    let game = json!({
        "title": "Natif",
        "launch": { "type": "shell-script", "target": script.to_string_lossy(), "args": "--hello" },
        "linux": { "runner": "auto", "launchArgs": "WEEGUS_TEST=1 /bin/echo %command% --after" }
    });
    let spec = build_spec(&paths, &game, "natif").unwrap();
    assert_eq!(spec.mode, "native-script");
    assert_eq!(spec.program, "/bin/echo");
    assert_eq!(spec.args[0], "bash");
    assert_eq!(spec.args[1], script.to_string_lossy());
    assert!(spec.args.contains(&"--hello".to_string()));
    assert!(spec.args.contains(&"--after".to_string()));
    assert_eq!(spec.env.get("WEEGUS_TEST").map(|s| s.as_str()), Some("1"));
}

#[cfg(not(target_os = "windows"))]
#[test]
fn exe_spec_with_proton_and_prefix() {
    let paths = make_paths("proton");
    let proton_dir = paths.portable_root.join("GE-Proton-Test");
    std::fs::create_dir_all(&proton_dir).unwrap();
    std::fs::write(proton_dir.join("proton"), "#!/usr/bin/env python3\n").unwrap();
    let exe = paths.portable_root.join("Game.exe");
    std::fs::write(&exe, b"MZ fake").unwrap();
    let prefix = paths.portable_root.join("prefix-test");
    let game = json!({
        "title": "Jeu Windows",
        "launch": { "type": "exe", "target": exe.to_string_lossy(), "args": "--windowed" },
        "linux": {
            "runner": "proton", "proton": proton_dir.to_string_lossy(), "prefix": prefix.to_string_lossy(),
            "useUmu": false, "wayland": true, "wow64": true, "sdl": true, "logging": true
        }
    });
    let profile = normalize_profile(game.get("linux"));
    assert_eq!(profile["runner"], "proton");
    let spec = build_spec(&paths, &game, "jeu-windows").unwrap();
    // selon la présence d'umu-run : direct Proton (useUmu false imposé)
    assert_eq!(spec.mode, "proton-direct", "mode obtenu: {}", spec.mode);
    assert!(spec.program.ends_with("python3") || spec.program.ends_with("proton"));
    assert!(spec.args.iter().any(|a| a.ends_with("proton")));
    assert!(spec.args.contains(&"run".to_string()));
    assert!(spec.args.iter().any(|a| a.ends_with("Game.exe")));
    assert_eq!(spec.env.get("PROTON_ENABLE_WAYLAND").map(|s| s.as_str()), Some("1"));
    assert_eq!(spec.env.get("PROTON_USE_WOW64").map(|s| s.as_str()), Some("1"));
    assert_eq!(spec.env.get("PROTON_PREFER_SDL").map(|s| s.as_str()), Some("1"));
    assert_eq!(spec.env.get("WINEPREFIX").map(|s| s.as_str()), Some(prefix.to_string_lossy().as_ref()));
    assert_eq!(spec.env.get("STEAM_COMPAT_DATA_PATH").map(|s| s.as_str()), Some(prefix.to_string_lossy().as_ref()));
}

#[test]
fn animated_cover_engine_generates_poster_and_webm() {
    if which::which("ffmpeg").is_err() {
        eprintln!("ffmpeg absent : test moteur covers animées ignoré");
        return;
    }
    let paths = make_paths("anim");
    std::fs::create_dir_all(&paths.artwork_dir).unwrap();
    let source = paths.artwork_dir.join("clip.webm");
    let status = Command::new("ffmpeg")
        .args(["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=0.6:size=96x64:rate=8", "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "40"])
        .arg(&source)
        .status()
        .expect("ffmpeg");
    assert!(status.success(), "génération vidéo de test");
    let engine = AnimatedCoverEngine::new(paths.clone());
    assert!(engine.converter_ready());
    let src_str = source.to_string_lossy().to_string();
    let result = engine.prepare_one(&src_str, false, &ProgressSink::none());
    assert_eq!(result["ok"], true, "résultat: {}", result);
    let poster = result["posterPath"].as_str().unwrap();
    let anim = result["animationPath"].as_str().unwrap();
    assert!(std::path::Path::new(poster).is_file());
    assert!(std::path::Path::new(anim).is_file());
    let lookup = engine.lookup_one(&src_str);
    assert_eq!(lookup["ok"], true);
    assert_eq!(lookup["cached"], true);
    let stats = engine.stats();
    assert!(stats["diskBytes"].as_u64().unwrap() > 0);
    assert_eq!(stats["converter"], "ffmpeg");
    // suspendre / reprendre
    assert_eq!(engine.set_game_mode(true)["active"], true);
    assert_eq!(engine.set_game_mode(false)["active"], false);
    let cleared = engine.clear();
    assert_eq!(cleared["files"], 0);
    let _ = std::fs::remove_dir_all(paths.portable_root);
}
