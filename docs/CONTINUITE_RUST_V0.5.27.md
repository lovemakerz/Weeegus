# Continuité — Weeegus Launcher édition Rust V0.5.27

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.27** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.26.

## 0. V0.5.27 — notification de mise à jour tronquée en haut de la fenêtre

### Signalement utilisateur
Capture : pastille verte en haut « Mise à jour Weeegus disponible : 0.5 » coupée avant la fin de la version.

### Diagnostic
- Le toast de mise à jour (`update.toastAvailableVersion`, variante `update-available`) est affiché dans
  `.titlebar-drag-space` avec `.toast-titlebar`.
- Deux limitations le tronquaient :
  - `app.js` : `element.style.maxWidth = Math.max(120, Math.floor(topbarSlot.getBoundingClientRect().width - 12))`
    → largeur plafonnée par le petit espace de glissement central de la barre supérieure ;
  - `base.css` : `.toast-titlebar { max-width: calc(100% - .6rem) }` → pourcentage relatif à ce même conteneur étroit.
- `.toast` force `white-space: nowrap; overflow: hidden; text-overflow: ellipsis` : le texte était coupé net.

### Implémentation
- `ui/src/renderer/app.js` : pour un toast dans `.titlebar-drag-space`, `maxWidth` = `clamp(160, window.innerWidth - 24, 560)` px
  au lieu de la largeur du conteneur.
- `ui/src/renderer/styles/base.css` : `.toast-titlebar { max-width: min(560px, calc(100vw - 1.5rem)); }`.
- `ui/src/renderer/styles/update-indicator.css` : `.toast.toast-update-available` autorise le retour à la ligne
  (`white-space: normal`, `text-overflow: clip`, `overflow-wrap: anywhere`, `line-height: 1.25`, `padding-block: .26rem`)
  et reprend `max-width: min(560px, calc(100vw - 1.5rem))`.
- Version 0.5.27 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.


## 0 bis. V0.5.27 — CRITIQUE : aucun jeu ne se lance dans l'AppImage (UMU/Python)

### Signalement utilisateur
« CRITIQUE j'ai aucun jeu qui se lance sur mon Weeegus AppImage ! »

### Diagnostic
- Journaux `~/.local/share/Weeegus/logs/game-logs/*/output.log` de plusieurs jeux (Akatori, Five Dates, Forbidden
  Solitaire, Ground Zero Texas) : `Fatal Python error: Failed to import encodings module` / `ModuleNotFoundError:
  No module named 'encodings'`, thread `[umu-run]`, `sys.prefix = '/tmp/.mount_…/usr/'`.
- L'AppImage (Tauri/linuxdeploy `AppRun.wrapped`) exporte `PYTHONHOME=/tmp/.mount_…/usr/`,
  `PYTHONPATH=/tmp/.mount_…/usr/share/pyshared/:…` et préfixe `PATH`/`LD_LIBRARY_PATH` par les chemins du montage.
  L'AppImage ne contient pas de Python : `umu-run` (`#!/usr/sbin/python3`) lancé comme enfant héritait de
  `PYTHONHOME`, donc le Python de l'hôte cherchait sa bibliothèque standard dans le montage → échec avant tout
  lancement de Proton/Wine.
- Le nettoyage existant `scrub_child_environment()` ne retirait que `LD_PRELOAD` et `WEEGUS_VBLANK_PRELOADED`.

### Implémentation
- `src/launch.rs` — `scrub_child_environment()` (utilisée par `spawn_spec`, `spawn_shell_hook`, `prefix_action`,
  `run_program_in_prefix`) :
  - dans une AppImage (`APPDIR`/`APPIMAGE` défini), retire `PYTHONHOME`, `PYTHONPATH`, `PYTHONDONTWRITEBYTECODE`,
    les variables internes AppImage (`APPDIR`, `APPIMAGE`, `ARGV0`, `OWD`) et les variables GTK/GStreamer/GSettings
    injectées par les hooks AppRun ;
  - filtre les entrées `/tmp/.mount_…` et `APPDIR` de `PATH`, `LD_LIBRARY_PATH` et `XDG_DATA_DIRS` en conservant
    les chemins de l'hôte (fonction pure `strip_appimage_path_entries()` + `path_entry_is_appimage()`).
- Test unitaire ajouté : `strip_appimage_path_entries_removes_mount_paths_and_keeps_host_paths` → **55 tests**.

### Vérifications
- `cargo test` : **55 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Vérification dans l'AppImage V0.5.27 (jeu factice shell `fake-env` lancé via `weegus:game:launch`) :
  `PYTHONHOME=<absent>`, `PYTHONPATH=<absent>`, `LD_LIBRARY_PATH=<absent>`, `APPDIR=<absent>`, `APPIMAGE=<absent>`,
  `PATH` = chemins hôte uniquement ; `/usr/sbin/python3 -c "import encodings"` → `python_ok` ;
  `/usr/bin/umu-run --version` → `umu-launcher version 1.4.3`.

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **55 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Sonde UI AppImage V0.5.27 (toast `update-available`, version `0.5.99`) :
  - fenêtre 1830×1080 : une ligne, largeur 284,8 px, `max-width: 560px`, `scrollWidth 288 = clientWidth 288`,
    `CLIPPED=false`, texte complet « ↑ Mise à jour Weeegus disponible : 0.5.99 » ;
  - fenêtre 900 px : retour à la ligne (hauteur 39,2 px), `scrollHeight 38 = clientHeight 38`, `CLIPPED=false`,
    texte complet.

### Limites / non testé
- Windows toujours mis de côté.

### Livrables V0.5.27
- `dist/Weeegus_Rust_V0.5.27_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.27_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.27_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.27_SHA256SUMS.txt`
