# Continuité — Weeegus Launcher édition Rust V0.5.29

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.29** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.28.

## 0. V0.5.29 — second icône dans la barre des tâches quand Weeegus est épinglé

### Signalement utilisateur
Capture de la barre des tâches KDE : « quand j'attache Weeegus à la barre des tâches et que je l'ouvre, ça se met dans
un deuxième icône. »

### Diagnostic
- Entrée épinglée par AppImageLauncher : `~/.local/share/applications/weeegus_launcher.desktop`
  (`StartupWMClass=weeegus`, `Exec=env DESKTOPINTEGRATION=1 /home/…/weeegus_launcher.appimage`).
- Sonde `WAYLAND_DEBUG=1` sur Weeegus : la fenêtre annonce `xdg_toplevel.set_app_id("weeegus")` et sous X11
  `WM_CLASS = "weeegus", "Weeegus"` (nom du binaire). KDE Wayland rattache les fenêtres à l'icône épinglée par
  l'identifiant du `.desktop` (`weeegus_launcher`) → pas de correspondance, d'où un second icône.
- Le fichier `.desktop` embarqué par Tauri s'appelle `Weeegus Launcher.desktop` ; AppImageLauncher le réinstalle
  sous le nom du fichier AppImage (`weeegus_launcher.desktop`).

### Implémentation (`src/lib.rs`, Linux uniquement)
- `resolve_linux_desktop_entry()` :
  1. utilise `GIO_LAUNCHED_DESKTOP_FILE` s'il est fourni par le lanceur ;
  2. sinon scanne `$XDG_DATA_HOME/applications` puis `$XDG_DATA_DIRS/*/applications` pour trouver le `.desktop`
     dont `Exec=`/`TryExec=` référence `$APPIMAGE` (ou le binaire courant) ; priorité au nom de fichier correspondant
     au nom de l'AppImage / du binaire, puis `weeegus`.
- `prepare_environment()` (avant toute initialisation GTK) : `glib::set_prgname(app_id)` → `app_id` Wayland = nom
  du `.desktop` (ex. `weeegus_launcher`), et mise à jour de `StartupWMClass=<id>` dans l'entrée utilisateur
  (`rewrite_desktop_startup_wm_class`, écriture atomique).
- `create_main_window()` : `gdk::set_program_class(app_id)` (après init GTK) → `WM_CLASS X11` aligné
  (`"weeegus_launcher", "weeegus_launcher"`).
- Repli inchangé (`weeegus`) si aucune entrée `.desktop` n'est trouvée.
- Test unitaire : `desktop_entry_matching_and_startup_wmclass_rewrite` (56 tests au total).

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **56 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Vérification AppImage V0.5.29 (entrée de test `weeegus_launcher.desktop` avec `Exec` pointant sur l'AppImage) :
  - Wayland (`WAYLAND_DEBUG=1`, lancement via `dbus-run-session`, AppImage réelle) : la fenêtre émet
    `xdg_toplevel.set_app_id("weeegus_launcher")` ; le fichier `.desktop` passe de `StartupWMClass=weeegus` à
    `StartupWMClass=weeegus_launcher` ;
  - X11 (`GDK_BACKEND=x11`) : `xprop WM_CLASS` = `"weeegus_launcher", "weeegus_launcher"` et `StartupWMClass`
    synchronisé ;
  - lancement/arrêt de l'AppImage OK, version `0.5.29` dans le manifeste.

### Limites / non testé
- Test visuel dans le panneau KDE non automatisé (vérification par app_id/WM_CLASS/StartupWMClass, qui sont les
  clés de correspondance utilisées par KDE/GNOME).
- Windows toujours mis de côté.

### Livrables V0.5.29
- `dist/Weeegus_Rust_V0.5.29_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.29_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.29_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.29_SHA256SUMS.txt`
