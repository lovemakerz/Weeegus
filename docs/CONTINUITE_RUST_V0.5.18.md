# Continuité — Weeegus Launcher édition Rust V0.5.18

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.18** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.16 (AppImage).
**Hors périmètre** : Flatpak (retiré), Windows (mis de côté).

---

## 0. Nouveauté V0.5.18 — correctif AppImage : plantage en mode Live

### Signalement utilisateur
« Vérifier la version AppImage, car dès que je rentre en mode “Live” Weeegus plante et reste figé, il faut
tout vérifier. »

### Diagnostic (vérifié sur le poste)
- Coredumps : `SIGSEGV` dans `/tmp/.mount_Weeegu…/usr/lib/webkit2gtk-4.1/WebKitWebProcess`, thread
  `webaudioSrcTask`, pile `libwebkit2gtk-4.1.so.0` ← `libgstreamer-1.0.so.0` ← `libglib-2.0.so.0`.
  L'interface restait figée car le processus web (rendu de l'UI) était mort, le processus principal tenant
  toujours la fenêtre.
- Reproduction automatisée (sonde `WEEGUS_UI_PROBE` + `PointerEvent('pointerdown')` sur la case
  « Aperçu en live » des Paramètres, données portables de test) : crash systématique ~3 s après le clic.
  Journal WebKit : `GStreamer element autoaudiosink not found`, `autoaudiosink0 … READY instead of NULL`,
  `gst_app_src_push_internal: assertion 'GST_IS_APP_SRC' failed` → SIGSEGV.
- Cause : l'AppImage Tauri embarque les bibliothèques WebKitGTK/GStreamer/GLib mais **pas les plugins
  GStreamer** (`bundleMediaFramework` désactivé par défaut), et `AppRun` (AppImageKit) exporte
  inconditionnellement `GST_PLUGIN_SYSTEM_PATH_1_0=$APPDIR/usr/lib/gstreamer-1.0` (dossier inexistant).
  GStreamer ne cherche donc plus ses plugins système ; le secours Rust n'extrait que les 73 plugins
  `gst-plugins-good` embarqués (pas `gst-plugins-base` : `appsrc`, `autoaudiosink`…). En entrant en mode Live,
  l'aperçu de la radio/visualiseur crée un contexte WebAudio (`AudioContext` + `createMediaElementSource`) :
  le pipeline audio WebKit échoue et le processus web plante. En natif (hors AppImage), les plugins système
  sont trouvés et le mode Live fonctionne.
- Test du contournement : lancement de l'AppImage avec `GST_PLUGIN_PATH_1_0=/usr/lib/gstreamer-1.0` →
  plus de crash, mode Live actif (`settings-live-preview`), mais `autoaudiosink not found` subsistait
  (le paquet `gst-plugins-good` de CachyOS ne fournit pas `libgstautodetect.so` dans le dossier système,
  d'où le recours au paquet embarqué).

### Correctif appliqué
1. **`src/lib.rs`** :
   - `repair_gstreamer_system_paths()` (appelée au début de `prepare_environment`, avant toute init
     GTK/WebKit) : si `GST_PLUGIN_SYSTEM_PATH_1_0` ou `GST_PLUGIN_SYSTEM_PATH` (exportées par AppRun) ne
     contiennent **aucun dossier existant**, elles sont retirées → GStreamer revient à ses chemins par
     défaut (plugins de l'hôte) ; si l'AppImage embarque ses plugins (dossier existant), rien n'est modifié ;
   - `gst_system_plugin_dirs()` : ne retourne plus immédiatement sur `GST_PLUGIN_SYSTEM_PATH` (non versionné) ;
     collecte les variables versionnées **et** non versionnées (`GST_PLUGIN_SYSTEM_PATH_1_0`,
     `GST_PLUGIN_PATH_1_0`, `GST_PLUGIN_SYSTEM_PATH`, `GST_PLUGIN_PATH`) puis toujours les dossiers standard
     (`/usr/lib/gstreamer-1.0`, `/usr/lib64/…`, `/usr/local/lib/…`, `/usr/lib/<triplet>/gstreamer-1.0`) ;
     ainsi le dossier de plugins embarqué de l'AppImage est vu et le secours `gst-plugins-good` n'est pas
     extrait/forcé quand l'AppImage fournit déjà ses plugins.
   - test unitaire ajouté : `plugin_env_existing_directory_detection`.
2. **`tauri.conf.json`** : `bundle.linux.appimage.bundleMediaFramework = true` → le bundler Tauri
   (`linuxdeploy-plugin-gstreamer`) embarque les plugins GStreamer (good/bad/libav) et les helpers
   (`gst-plugin-scanner`) dans `usr/lib/gstreamer-1.0`, et installe le hook AppRun
   `GST_PLUGIN_SYSTEM_PATH_1_0=$APPDIR/usr/lib/gstreamer-1.0`.
3. **Build Ubuntu 22.04** : l'AppImage officielle est construite sur `ubuntu-22.04` (CI / release) avec
   `webkit2gtk-4.1`, `gstreamer1.0-plugins-good/bad/libav`, `gstreamer1.0-tools`, `patchelf` et `tauri-cli` :
   WebKitGTK 4.1 et GStreamer sont embarqués → l'AppImage ne dépend plus de WebKitGTK/GStreamer de l'hôte
   (glibc ≥ 2.35 requise : Ubuntu 22.04+, Debian 12+, Fedora, Arch/CachyOS, SteamOS).
4. **CI** : `.github/workflows/ci.yml` accepte `workflow_dispatch` avec `build_appimage: true`
   (installe `tauri-cli`, construit l'AppImage, publie l'artefact `weeegus-linux-appimage`) ;
   `.github/workflows/release.yml` installe `patchelf` + `gstreamer1.0-tools` (déjà `tauri-cli` et build
   AppImage sur Ubuntu 22.04).
5. **Version 0.5.18** : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`,
   `scripts/install-linux.sh`, `scripts/install-windows.ps1`, `README.md` (48 tests, AppImage Ubuntu 22.04
   avec WebKitGTK/GStreamer embarqués, glibc ≥ 2.35).

### Fichiers modifiés / créés
- `src/lib.rs`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `version.json`, `README.md`
- `.github/workflows/ci.yml`, `.github/workflows/release.yml`
- `scripts/build-release.sh` (commentaire prérequis), `scripts/install-linux.sh`, `scripts/install-windows.ps1`
- `docs/CONTINUITE_RUST_V0.5.18.md`, `docs/RELEASE_NOTES_V0.5.18.md`

### Vérifications
- `cargo test` : **48 réussis / 0 échec** (21 bibliothèque dont le nouveau test GStreamer, 6 fournisseurs,
  3 lancement, 18 mise à jour).
- Reproduction avant correctif : AppImage V0.5.16, sonde Live → `WebKitWebProcess` SIGSEGV
  (`coredump` 1499498, thread `webaudioSrcTask`).
- Après correctif : AppImage V0.5.18 (173 464 056 octets) construite sur Ubuntu 22.04 par la CI
  (`workflow_dispatch` run 52508999627, job Linux en succès ; 244 plugins GStreamer embarqués dont
  `autodetect`, `matroska`, `vpx`, `app`, `coreelements`, `playback`, `pulseaudio` ; hook AppRun
  `GST_PLUGIN_SYSTEM_PATH_1_0=$APPDIR/usr/lib/gstreamer-1.0` + scanner embarqué).
- Test de l'AppImage V0.5.18 sur CachyOS avec la même sonde Live : `AFTER_LIVE` → classes
  `settings-live-preview workspace-settings-preview` actives, processus `WebKitWebProcess` toujours vivant
  après 33 s (aucun SIGSEGV, aucun nouveau coredump), aucune erreur GStreamer dans le journal, plus de
  message « radio:visualizer — Failed to start the audio device » ; l'environnement du processus WebKit
  utilise bien `$APPDIR/usr/lib/gstreamer-1.0` et le scanner embarqués.
- `python3 scripts/check-locales.py` : 1219 clés × 14 langues OK.

### Limites / non testé
- Test du mode Live effectué avec la sonde UI (clic programmatique sur « Aperçu en live ») et une radio
  visuelle/visualiseur ; lecture audio réelle (haut-parleurs) non écoutée.
- L'AppImage Ubuntu 22.04 embarque WebKitGTK 4.1 2.44/2.46 (version d'Ubuntu 22.04) et ses helpers ; le
  correctif 120 Hz/vblank reste compilé dans le binaire ; comportement à confirmer visuellement par
  l'utilisateur sur son écran (mode Live, radio, covers animées, 120 Hz).
- Windows toujours mis de côté ; Flatpak retiré.

### Livrables V0.5.18
- `dist/Weeegus_Rust_V0.5.18_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.18_x86_64.AppImage` (Ubuntu 22.04, WebKitGTK 4.1 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.18_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.18_SHA256SUMS.txt`
