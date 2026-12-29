# Continuité — Weeegus Launcher édition Rust V0.5.21

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.21** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.20.

## 0. V0.5.21 — supprimer le gel de plusieurs secondes au premier média en AppImage

### Signalement utilisateur
« En AppImage, le 1er clic sur Live, ou le clic sur l'image du Easter Egg 2 (dans À propos), ça fait freezer Weeegus
plusieurs secondes, pénible, et sûrement d'autres endroits, à corriger. »

### Diagnostic
- Mesures dans l'AppImage V0.5.20 avec un cache GStreamer froid (`XDG_CACHE_HOME` neuf) et un sondeur
  `requestAnimationFrame` injecté dans le renderer : clic sur le hotspot Easter Egg → **maxGap = 2092 ms**.
- Deuxième lancement avec registre déjà présent dans le cache : **maxGap = 1762 ms**, et le registre était
  **recréé** (`mtime` mis à jour). Cause : AppImage monte l'application dans `/tmp/.mount_XXXXXX` (chemin différent à
  chaque lancement) ; AppRun exporte `GST_PLUGIN_PATH` vers ce chemin, donc GStreamer voit des chemins de plugins
  différents et reconstruit son registre (`~1,8–2,1 s`) au premier média, sur le thread de l'interface (Live =
  WebAudio, clic Easter Egg = `new Audio(...)`).
- Les greffons `gst-plugins-good` extraits séparément étaient déjà dans un cache stable, mais les 196 plugins
  embarqués de l'AppImage restaient dans `/tmp/.mount_…`.

### Implémentation (`src/lib.rs`, `src/main.rs`)
- `stabilize_appimage_gstreamer_plugins()` : en AppImage, copie une fois les plugins embarqués (et le scanner
  GStreamer / helper PTP) dans `~/.cache/weegus/gstreamer-1.0-appimage-<signature>` (signature = version + noms et
  tailles des fichiers, donc renouvelée à chaque version), puis pointe `GST_PLUGIN_SYSTEM_PATH(_1_0)` et
  `GST_PLUGIN_PATH(_1_0)` vers ce dossier stable.
- `configure_gstreamer_registry()` : registre GStreamer dédié `~/.cache/weegus/gstreamer-registry-x86_64.bin`
  (`GST_REGISTRY`), indépendant du cache système.
- `spawn_gstreamer_prewarm()` + `gstreamer_prewarm_process()` : au démarrage (dans `run()`, **après**
  `ensure_linux_vblank_shim()` pour éviter un double lancement lors d'un exec du shim vblank), un processus enfant
  (`--weeegus-gst-prewarm`) appelle `gst_init()` pour construire/actualiser le registre en arrière-plan pendant que
  l'interface s'affiche ; le processus se termine aussitôt et un thread `child.wait()` le rejette (aucun zombie).
- Les greffons `gst-plugins-good` de secours restent dans leur cache stable existant
  (`~/.cache/weegus/gstreamer-1.0-bf69a9f7`).
- Version 0.5.21 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation, README
  (52 tests, ligne « médias sans gel »).

### Vérifications
- `cargo test` : **52 réussis / 0 échec** (+ 2 tests réseau `#[ignore]`) — dont un nouveau test unitaire sur la
  signature du dossier de plugins.
- Mesures AppImage V0.5.21 (sondeur `requestAnimationFrame` dans le renderer, logs `probe —`) :
  - cache totalement froid (`XDG_CACHE_HOME` neuf) : clic Easter Egg du haut **maxGap = 49 ms** (avant :
    2092 ms) ; registre dédié créé (1 528 773 octets), dossier stable `gstreamer-1.0-appimage-37ca9827` créé ;
  - cache chaud : Live (settings) **maxGap = 76 ms**, image Survival de « À propos » **maxGap = 32 ms**,
    aucune erreur GStreamer/audio dans les logs ;
  - processus : 1 seul enfant de préchauffage, **0 zombie** après sa sortie ;
  - `bench_app.sh` : **120,0 i/s** sur 5 s.
- `scripts/build-release.sh --channel stable --skip-tests` : OK (AppImage + tarball + source + manifeste + SHA256SUMS).
- `sha256sum -c` sur les livrables : OK.

### Limites / non testé
- Windows toujours mis de côté.
- Le préchauffage est un processus enfant : si la machine est extrêmement lente, le premier média pourrait
  attendre la fin du préchauffage (~1 s) ; dans ce cas le gel est réduit mais pas totalement nul.
- Les mesures de gel ont été faites sur session Wayland/X11 de la machine de développement ; d'autres machines
  plus lentes verront un préchauffage un peu plus long, sans blocage de l'interface.

### Livrables V0.5.21
- `dist/Weeegus_Rust_V0.5.21_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.21_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.21_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.21_SHA256SUMS.txt`
