# Continuité — Weeegus Launcher édition Rust V0.5.30

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.30** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.29.

## 0. V0.5.30 — « illegal hardware instruction » : bibliothèques AppImage CachyOS v4

### Signalement utilisateur
Après la V0.5.28 (note ISA retirée du binaire principal), un utilisateur sur CPU plus ancien obtient toujours une
erreur « illegal hardware instruction » ; en extravant l'AppImage et en lançant `usr/bin/weeegus` directement (donc
avec les bibliothèques de son système Fedora), l'application démarre normalement. Diagnostic fourni : le coupable
est `libglib-2.0.so.0` embarquée dans l'AppImage (bibliothèques copiées du Linux de build optimisées v4).

### Diagnostic
- Machine de build : CachyOS avec les dépôts `cachyos-znver4`, `cachyos-core-znver4`, `cachyos-extra-znver4`
  prioritaires ; `pacman -Qi glib2` → `Architecture : x86_64_v4` (paquet `2.90.3-1.1`).
- `objdump` sur `libglib-2.0.so.0` embarquée dans l'AppImage V0.5.29 : **870 instructions `%zmm` (AVX-512) et
  406 `%ymm`** — code compilé pour Zen4/AVX-512 sans dispatch CPU, d'où `SIGILL` sur CPU non v4.
- Cause de la V0.5.22 → V0.5.23 : l'AppImage a été reconstruite sur la machine CachyOS après la mise à jour système
  (dépôts v4) ; linuxdeploy/le plugin GStreamer copient les bibliothèques de l'hôte dans l'AppImage.
- Les dépôts Arch officiels contiennent les **mêmes versions** des paquets mais en `x86_64` de base :
  `glib2 2.90.3-1`, `gtk3 3.24.52-2`, `webkit2gtk-4.1 2.54.6-1`, `gstreamer 1.28.10-3`, etc. `libglib` officielle
  Arch : **0 instruction `%zmm`/`%ymm`**.

### Implémentation (build uniquement, aucun changement du code applicatif)
- Création d'un rootfs Arch Linux officiel isolé dans `~/.cache/weeegus-build-tools/archroot` via le bootstrap
  officiel (`archlinux-bootstrap-x86_64.tar.zst`) + `pacman-key`, dépôts `core`/`extra` officiels uniquement
  (miroirs `mirror.sahil.world` / `geo.mirror.pkgbuild.com`), `DisableSandbox` pour le fonctionnement en
  user namespace.
- Paquets installés dans le rootfs : `base-devel python rust patchelf file gtk3 webkit2gtk-4.1 gstreamer
  gst-plugins-base gst-plugins-good gst-plugins-bad gst-plugins-bad-libs gst-plugins-ugly gst-libav
  gst-plugin-dav1d gst-plugin-pipewire`.
- Build exécuté dans `bwrap` (user namespace, `--uid 0 --gid 0`) :
  - rootfs Arch officiel en `/` ;
  - projet monté dans `/work`, `target` vierge séparé (`~/.cache/weeegus-build-tools/arch-target`) ;
  - `cargo-tauri` (2.13.1) monté en `/usr/local/bin/cargo-tauri` ; cache Tauri `~/.cache/tauri` monté ;
  - `APPIMAGE_EXTRACT_AND_RUN=1` (pas de FUSE nécessaire) ;
  - exécution de `scripts/build-release.sh --channel stable --skip-tests` dans le rootfs.
- Le wrapper linker de la V0.5.28 reste actif (suppression `.note.gnu.property`), et le build utilise désormais le
  gcc/glibc/CRT officiels Arch x86-64.
- Version 0.5.30 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` (hôte) : **56 réussis / 0 échec** (+ 2 tests réseau ignorés).
- AppImage V0.5.30 extraite (`dist/Weeegus_Rust_V0.5.30_x86_64.AppImage`, 192 088 568 octets) :
  - binaire `usr/bin/weeegus` : aucune note `x86 ISA needed` ; seuls 4 `gst-plugin-scanner` en `x86-64-baseline` ;
  - `libglib-2.0.so.0` (1 516 977 octets, paquet Arch officiel) : **0 `%zmm`, 0 `%ymm`** ; idem `libgio-2.0`,
    `libgobject-2.0`, `libgtk-3`, `libgdk-3`, `libgstreamer-1.0` ; (les paquets officiels WebKit/JavaScriptCore
    gardent leurs chemins SIMD à détection CPU comme dans la distribution Arch standard) ;
  - 270 plugins GStreamer embarqués, dont `libgstautodetect.so`, `libgstmatroska.so`, `libgstvpx.so` ;
  - lancement de l'AppImage (`dbus-run-session`, racine portable temporaire) : « À propos » = `0.5.30` ;
    jeu factice `fake-env` → `LAUNCH_ENV_OK`, `PYTHONHOME`/`PYTHONPATH` absents, `python3 -c "import encodings"`
    → `python_ok`, `umu-run --version` → `umu-launcher 1.4.3`.

### Limites / non testé
- Test matériel sur un vrai CPU sans AVX2/AVX-512 non réalisé (vérification par désassemblage des bibliothèques
  embarquées : plus aucune bibliothèque de base compilée v4).
- L'AppImage nécessite toujours un hôte avec glibc ≥ 2.44.
- Windows toujours mis de côté.

### Livrables V0.5.30
- `dist/Weeegus_Rust_V0.5.30_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.30_x86_64.AppImage` (rootfs Arch officiel x86-64, WebKitGTK 2.54.6 + GStreamer 1.28.10)
- `dist/Weeegus_Rust_V0.5.30_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.30_SHA256SUMS.txt`
