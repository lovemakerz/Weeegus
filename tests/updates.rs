//! Tests du service de mise à jour (évaluation des manifestes, canaux d'installation,
//! extraction d'archive, vérification d'empreinte) — sans réseau.

use serde_json::json;
use std::path::{Path, PathBuf};
use weeegus_lib::updates::*;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("weeegus-updates-test-{}-{}", std::process::id(), name));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn sample_manifest() -> serde_json::Value {
    let sha = "a".repeat(64);
    json!({
        "app": "weeegus-rust",
        "version": "0.6.0",
        "channel": "stable",
        "release_date": "2027-01-15",
        "release_url": "https://github.com/lovemakerz/Weeegus/releases/tag/v0.6.0",
        "mandatory": false,
        "minimum_version": "0.5.0",
        "changelog": ["Mise à jour Linux", ""],
        "packages": {
            "linux-tarball": {
                "package_type": "linux-rust-tar-gz",
                "download_url": "https://github.com/lovemakerz/Weeegus/releases/download/v0.6.0/Weeegus_Rust_V0.6.0_Linux_x86_64.tar.gz",
                "file_name": "Weeegus_Rust_V0.6.0_Linux_x86_64.tar.gz",
                "sha256": sha,
                "size": 12345678,
                "crc32": "deadbeef"
            },
            "linux-appimage": {
                "package_type": "linux-appimage",
                "download_url": "https://github.com/lovemakerz/Weeegus/releases/download/v0.6.0/Weeegus_Rust_V0.6.0_x86_64.AppImage",
                "file_name": "Weeegus_Rust_V0.6.0_x86_64.AppImage",
                "sha256": sha,
                "size": 22345678,
                "crc32": "cafebabe"
            },
            "windows-zip": {
                "package_type": "windows-rust-zip",
                "download_url": "https://github.com/lovemakerz/Weeegus/releases/download/v0.6.0/Weeegus_Rust_V0.6.0_Windows_x86_64.zip",
                "file_name": "Weeegus_Rust_V0.6.0_Windows_x86_64.zip",
                "sha256": sha,
                "size": 32345678,
                "crc32": "0badf00d"
            }
        }
    })
}

#[test]
fn compare_versions_orders_numeric_segments() {
    assert_eq!(compare_versions("0.5.16", "0.5.15"), 1);
    assert_eq!(compare_versions("0.5.15", "0.5.16"), -1);
    assert_eq!(compare_versions("v0.5.15", "0.5.15"), 0);
    assert_eq!(compare_versions("0.6", "0.5.99"), 1);
    assert_eq!(compare_versions("0.5.15.1", "0.5.15"), 1);
}

#[test]
fn classify_install_channel_covers_all_channels() {
    let home = Path::new("/home/alice");
    let user_bin = Path::new("/home/alice/.local/bin/weeegus");
    assert_eq!(classify_install_channel(true, Some("/tmp/x.AppImage"), true, user_bin, Some(home)), "flatpak");
    assert_eq!(classify_install_channel(false, Some("/tmp/x.AppImage"), false, user_bin, Some(home)), "appimage");
    assert_eq!(classify_install_channel(false, Some("  "), false, user_bin, Some(home)), "tarball");
    assert_eq!(classify_install_channel(false, None, true, user_bin, Some(home)), "portable");
    assert_eq!(classify_install_channel(false, None, false, Path::new("/home/alice/src/weeegus/target/release/weeegus"), Some(home)), "dev");
    assert_eq!(classify_install_channel(false, None, false, Path::new("/usr/bin/weeegus"), Some(home)), "system");
    assert_eq!(classify_install_channel(false, None, false, Path::new("/opt/weeegus/weeegus"), Some(home)), "system");
}

#[test]
fn package_keys_match_expected_types() {
    assert_eq!(package_key_for_channel("tarball"), Some("linux-tarball"));
    assert_eq!(package_key_for_channel("portable"), Some("linux-tarball"));
    assert_eq!(package_key_for_channel("appimage"), Some("linux-appimage"));
    assert_eq!(package_key_for_channel("windows"), Some("windows-zip"));
    assert_eq!(package_key_for_channel("flatpak"), None);
    assert_eq!(package_key_for_channel("system"), None);
    assert_eq!(expected_package_type("linux-tarball"), "linux-rust-tar-gz");
    assert_eq!(expected_package_type("linux-appimage"), "linux-appimage");
    assert_eq!(expected_package_type("windows-zip"), "windows-rust-zip");
}

#[test]
fn evaluate_manifest_selects_tarball_package_for_tarball_install() {
    let result = evaluate_manifest(&sample_manifest(), "stable", "0.5.15", "tarball");
    assert_eq!(result["ok"], true);
    assert_eq!(result["updateAvailable"], true);
    assert_eq!(result["latestVersion"], "0.6.0");
    assert_eq!(result["currentVersion"], "0.5.15");
    assert_eq!(result["packageType"], "linux-rust-tar-gz");
    assert_eq!(result["packageCompatible"], true);
    assert_eq!(result["downloadReady"], true);
    assert_eq!(result["fileName"], "Weeegus_Rust_V0.6.0_Linux_x86_64.tar.gz");
    assert!(result["downloadUrl"].as_str().unwrap().ends_with(".tar.gz"));
    assert_eq!(result["size"], 12345678.0);
    assert_eq!(result["changelog"], json!(["Mise à jour Linux"]));
    assert!(result["messageKey"].is_null());
}

#[test]
fn evaluate_manifest_selects_appimage_package_for_appimage_install() {
    let result = evaluate_manifest(&sample_manifest(), "stable", "0.5.15", "appimage");
    assert_eq!(result["ok"], true);
    assert_eq!(result["packageType"], "linux-appimage");
    assert_eq!(result["downloadReady"], true);
    assert!(result["downloadUrl"].as_str().unwrap().ends_with(".AppImage"));
    assert_eq!(result["fileName"], "Weeegus_Rust_V0.6.0_x86_64.AppImage");
}

#[test]
fn evaluate_manifest_selects_windows_package_on_windows() {
    let result = evaluate_manifest(&sample_manifest(), "stable", "0.5.15", "windows");
    assert_eq!(result["packageType"], "windows-rust-zip");
    assert_eq!(result["downloadReady"], true);
    assert!(result["downloadUrl"].as_str().unwrap().ends_with(".zip"));
}

#[test]
fn evaluate_manifest_reports_up_to_date_and_ahead_of_channel() {
    let same = evaluate_manifest(&sample_manifest(), "stable", "0.6.0", "tarball");
    assert_eq!(same["ok"], true);
    assert_eq!(same["updateAvailable"], false);
    assert_eq!(same["aheadOfChannel"], false);
    assert_eq!(same["downloadReady"], false);

    let ahead = evaluate_manifest(&sample_manifest(), "stable", "0.7.0", "tarball");
    assert_eq!(ahead["updateAvailable"], false);
    assert_eq!(ahead["aheadOfChannel"], true);
    assert_eq!(ahead["latestVersion"], "0.6.0");
}

#[test]
fn evaluate_manifest_flatpak_and_system_never_offer_download() {
    for channel in ["flatpak", "system"] {
        let result = evaluate_manifest(&sample_manifest(), "stable", "0.5.15", channel);
        assert_eq!(result["ok"], true, "canal {}", channel);
        assert_eq!(result["updateAvailable"], false, "canal {}", channel);
        assert_eq!(result["downloadReady"], false, "canal {}", channel);
        assert_eq!(result["managedBy"], channel);
        let expected_key = if channel == "flatpak" { "update.managedByFlatpak" } else { "update.managedBySystem" };
        assert_eq!(result["messageKey"], expected_key);
        assert_eq!(result["latestVersion"], "0.6.0");
    }
}

#[test]
fn evaluate_manifest_missing_package_for_channel_is_not_downloadable() {
    let mut manifest = sample_manifest();
    manifest["packages"].as_object_mut().unwrap().remove("linux-tarball");
    let result = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(result["ok"], true);
    assert_eq!(result["updateAvailable"], true);
    assert_eq!(result["packageCompatible"], false);
    assert_eq!(result["downloadReady"], false);
    assert_eq!(result["messageKey"], "update.packageMissingForChannel");
}

#[test]
fn evaluate_manifest_rejects_wrong_package_type_or_bad_sha() {
    let mut manifest = sample_manifest();
    manifest["packages"]["linux-tarball"]["package_type"] = json!("linux-appimage");
    let result = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(result["packageCompatible"], false);
    assert_eq!(result["downloadReady"], false);
    assert_eq!(result["messageKey"], "update.packageMissingForChannel");

    let mut manifest = sample_manifest();
    manifest["packages"]["linux-tarball"]["sha256"] = json!("pas-un-sha");
    let result = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(result["packageCompatible"], true);
    assert_eq!(result["downloadReady"], false);
    assert_eq!(result["messageKey"], "update.packageIncomplete");

    let mut manifest = sample_manifest();
    manifest["packages"]["linux-tarball"]["download_url"] = json!("http://example.org/weeegus.tar.gz");
    let result = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(result["downloadReady"], false);
    assert_eq!(result["messageKey"], "update.packageIncomplete");
}

#[test]
fn evaluate_manifest_rejects_foreign_app_and_channel_mismatch() {
    let mut manifest = sample_manifest();
    manifest["app"] = json!("weeegus-electron");
    let result = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(result["ok"], false);
    assert_eq!(result["updateAvailable"], false);
    assert_eq!(result["messageKey"], "update.checkFailedWithDetail");

    let mut manifest = sample_manifest();
    manifest["channel"] = json!("beta");
    let wrong_channel = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(wrong_channel["ok"], false);
    let beta = evaluate_manifest(&manifest, "beta", "0.5.15", "tarball");
    assert_eq!(beta["ok"], true);
    assert_eq!(beta["channel"], "beta");
    assert_eq!(beta["updateAvailable"], true);
}

#[test]
fn evaluate_manifest_accepts_missing_app_field_for_local_tests() {
    let mut manifest = sample_manifest();
    manifest.as_object_mut().unwrap().remove("app");
    let result = evaluate_manifest(&manifest, "stable", "0.5.15", "tarball");
    assert_eq!(result["ok"], true);
    assert_eq!(result["downloadReady"], true);
}

fn raw_header(name: &str, data: &[u8]) -> tar::Header {
    let mut header = tar::Header::new_gnu();
    {
        let gnu = header.as_gnu_mut().expect("header gnu");
        let bytes = name.as_bytes();
        gnu.name[..bytes.len()].copy_from_slice(bytes);
    }
    header.set_size(data.len() as u64);
    header.set_mode(0o755);
    header.set_entry_type(tar::EntryType::Regular);
    header.set_cksum();
    header
}

fn make_tar_gz(path: &Path, entries: &[(&str, &[u8])]) {
    let file = std::fs::File::create(path).unwrap();
    let encoder = flate2::write::GzEncoder::new(file, flate2::Compression::fast());
    let mut builder = tar::Builder::new(encoder);
    for (name, data) in entries {
        let header = raw_header(name, data);
        builder.append(&header, *data).unwrap();
    }
    builder.into_inner().unwrap().finish().unwrap();
}

#[test]
fn extract_tarball_update_reads_binary_and_icons_only() {
    let dir = temp_dir("extract-ok");
    let archive = dir.join("Weeegus_Rust_V0.6.0_Linux_x86_64.tar.gz");
    let elf = b"\x7fELF\x02\x01\x01\x00fake-binary";
    make_tar_gz(
        &archive,
        &[
            ("./bin/weeegus", elf),
            ("./icons/32x32.png", b"png32"),
            ("./icons/128x128@2x.png", b"png256"),
            ("./icons/icon.ico", b"ico"),
            ("./scripts/install-linux.sh", b"#!/bin/sh\necho hi\n"),
            ("./README.md", b"readme"),
            ("./bin/autre-chose", b"ignore"),
        ],
    );
    let staging = dir.join("staging");
    let extracted = extract_tarball_update(&archive, &staging).unwrap();
    assert_eq!(std::fs::read(&extracted.binary).unwrap(), elf);
    assert!(extracted.binary.ends_with("weeegus"));
    assert_eq!(extracted.icons.len(), 2);
    let names: Vec<&str> = extracted.icons.iter().map(|(n, _)| n.as_str()).collect();
    assert!(names.contains(&"32x32.png"));
    assert!(names.contains(&"128x128@2x.png"));
    assert!(!staging.join("install-linux.sh").exists());
    assert!(!staging.join("README.md").exists());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn extract_tarball_update_rejects_traversal_and_non_elf_binary() {
    let dir = temp_dir("extract-bad");
    let traversal = dir.join("traversal.tar.gz");
    make_tar_gz(
        &traversal,
        &[
            ("./bin/weeegus", b"\x7fELFxxxx"),
            ("../evil.txt", b"nope"),
        ],
    );
    let err = extract_tarball_update(&traversal, &dir.join("staging1")).unwrap_err();
    assert!(err.contains("refusé"), "erreur inattendue : {}", err);

    let not_elf = dir.join("not-elf.tar.gz");
    make_tar_gz(&not_elf, &[("./bin/weeegus", b"#!/bin/sh\nrm -rf /")]);
    let err = extract_tarball_update(&not_elf, &dir.join("staging2")).unwrap_err();
    assert!(err.contains("ELF"), "erreur inattendue : {}", err);

    let missing = dir.join("missing.tar.gz");
    make_tar_gz(&missing, &[("./README.md", b"readme")]);
    let err = extract_tarball_update(&missing, &dir.join("staging3")).unwrap_err();
    assert!(err.contains("bin/weeegus"), "erreur inattendue : {}", err);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn verify_sidecar_detects_missing_invalid_and_mismatch() {
    let dir = temp_dir("sidecar");
    let archive = dir.join("package.tar.gz");
    std::fs::write(&archive, b"contenu quelconque").unwrap();

    assert_eq!(verify_update_sidecar(&archive), Err(SidecarError::Missing));
    let sidecar = PathBuf::from(format!("{}.sha256", archive.to_string_lossy()));
    std::fs::write(&sidecar, "pas-un-sha\n").unwrap();
    assert_eq!(verify_update_sidecar(&archive), Err(SidecarError::Invalid));
    std::fs::write(&sidecar, format!("{}  package.tar.gz\n", "b".repeat(64))).unwrap();
    assert_eq!(verify_update_sidecar(&archive), Err(SidecarError::Mismatch));

    let digest = sha256_file(&archive).unwrap();
    assert_eq!(digest.len(), 64);
    std::fs::write(&sidecar, format!("{}  package.tar.gz\n", digest)).unwrap();
    assert_eq!(verify_update_sidecar(&archive), Ok(digest));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn rewrite_desktop_exec_updates_or_adds_exec_line() {
    let exe = Path::new("/home/alice/.local/bin/weeegus");
    let original = "[Desktop Entry]\nType=Application\nExec=/old/path/weeegus\nIcon=weeegus\nName=Weeegus Launcher\n";
    let rewritten = rewrite_desktop_exec(original, exe);
    assert!(rewritten.contains("Exec=/home/alice/.local/bin/weeegus\n"));
    assert!(!rewritten.contains("/old/path"));
    assert!(rewritten.contains("Icon=weeegus\n"));
    assert!(rewritten.ends_with('\n'));

    let without_exec = "[Desktop Entry]\nType=Application\nName=Weeegus\n";
    let rewritten = rewrite_desktop_exec(without_exec, exe);
    assert!(rewritten.contains("Exec=/home/alice/.local/bin/weeegus\n"));

    let spaced = rewrite_desktop_exec(original, Path::new("/home/alice/Mes applications/weeegus"));
    assert!(spaced.contains("Exec=\"/home/alice/Mes applications/weeegus\"\n"));
}

#[test]
fn manifest_url_uses_rust_repository_and_override() {
    std::env::remove_var("WEEGUS_UPDATE_MANIFEST_URL");
    assert_eq!(manifest_url("stable"), "https://github.com/lovemakerz/Weeegus/releases/latest/download/version.json");
    assert_eq!(manifest_url("beta"), "https://github.com/lovemakerz/Weeegus/releases/download/beta/version.json");
    std::env::set_var("WEEGUS_UPDATE_MANIFEST_URL", "http://127.0.0.1:9999/version.json");
    assert_eq!(manifest_url("stable"), "http://127.0.0.1:9999/version.json");
    assert_eq!(manifest_url("beta"), "http://127.0.0.1:9999/version.json");
    std::env::remove_var("WEEGUS_UPDATE_MANIFEST_URL");
}

#[test]
fn replace_file_atomically_replaces_content_and_permissions() {
    let dir = temp_dir("replace");
    let target = dir.join("weeegus");
    let source = dir.join("nouveau");
    std::fs::write(&target, b"ancien binaire").unwrap();
    std::fs::write(&source, b"\x7fELFnouveau").unwrap();
    replace_file_atomically(&source, &target, 0o755).unwrap();
    assert_eq!(std::fs::read(&target).unwrap(), b"\x7fELFnouveau");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&target).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o755);
    }
    // Aucun fichier temporaire ne doit rester dans le dossier.
    let leftovers: Vec<String> = std::fs::read_dir(&dir)
        .unwrap()
        .flatten()
        .map(|e| e.file_name().to_string_lossy().to_string())
        .filter(|n| n.contains(".update-"))
        .collect();
    assert!(leftovers.is_empty(), "temporaires restants : {:?}", leftovers);
    let _ = std::fs::remove_dir_all(&dir);
}
