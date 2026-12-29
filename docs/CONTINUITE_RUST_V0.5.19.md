# Continuité — Weeegus Launcher édition Rust V0.5.19

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.19** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.18 (AppImage lente).

---

## 0. Nouveautés V0.5.19 — AppImage rapide + mémorisation fiable de la fenêtre

### Demandes utilisateur
1. « Sur la dernière version en AppImage Weeegus est extrêmement lent, c'est une catastrophe même pour déplacer
   la fenêtre. »
2. « Ajoute en même temps la mémorisation de l'emplacement de la fenêtre, ce n'est pas le cas quand on fait
   une mise à jour, quand on sort du mode Live, etc. »

### 0.1 Diagnostic de la lenteur (mesuré)
- Banc `requestAnimationFrame` sur 5 s + CPU du processus WebKit :
  | Build | FPS | CPU WebKitWebProcess |
  |---|---|---|
  | AppImage V0.5.18 (Ubuntu 22.04, WebKitGTK 2.44 + GTK 3.24.33 + GStreamer 1.20) | **9,8 i/s** | **92 %** |
  | AppImage V0.5.16/V0.5.17 (CachyOS/Arch, WebKitGTK 2.54.5) | 120,0 i/s | 17 % |
  | Binaire natif V0.5.18 (WebKitGTK 2.54.5 de l'hôte) | 120,0 i/s | 12,6 % |
- Tests avec `WEEGUS_DISABLE_VBLANK_SHIM=1`, `WEEGUS_KEEP_60FPS_CAP=1`, `WEEGUS_ENABLE_DMABUF=1`, `GDK_BACKEND=x11` :
  toujours ~10 i/s / ~92 % CPU → le WebKitGTK 2.44 d'Ubuntu 22.04 embarqué est intrinsèquement très lent sur
  ce système (RTX 3090, Wayland, Mesa récent), indépendamment du shim 120 Hz ou de DMA-BUF.
- `GDK_BACKEND=x11` sur le binaire natif (WebKit 2.54.5) : 12,3 i/s / 93 % CPU (rendu logiciel) → forcer
  XWayland n'est pas une option (Wayland reste à 120 i/s).

### 0.2 Correctif performance
- **AppImage reconstruite sur CachyOS/Arch** (comme les versions 0.5.16/0.5.17) avec `bundleMediaFramework: true`
  (déjà activé en 0.5.18) : WebKitGTK 4.1 **2.54.5** + GStreamer **1.28.10** embarqués, plugins de l'hôte
  (201 plugins : base/bad/ugly/libav/pipewire/alsa…) + secours `gst-plugins-good` embarqué.
- `scripts/build-release.sh` : fournit `GSTREAMER_HELPERS_DIR` au bundler Tauri à partir d'un dossier
  temporaire contenant `gst-plugin-scanner` et `gst-ptp-helper` de l'hôte (`/usr/lib/gstreamer-1.0` sur Arch,
  chemin non détecté par le plugin Tauri qui cherche le chemin Debian) → le hook AppRun pointe vers un scanner
  présent, plus d'avertissement « External plugin loader failed ».
- `src/lib.rs` : fusion des variables `GST_PLUGIN_PATH` et `GST_PLUGIN_PATH_1_0` (GStreamer 1.0 priorise les
  variables versionnées ; AppRun exporte `GST_PLUGIN_PATH_1_0` vers les plugins embarqués). Le processus
  WebKit reçoit donc à la fois les plugins embarqués dans l'AppImage et le secours extrait dans le cache.
- Dépendance système de l'AppImage : **glibc ≥ 2.44** (CachyOS/Arch et distributions récentes) ; WebKitGTK
  et GStreamer sont embarqués (pas besoin de les installer). La construction Ubuntu 22.04 est abandonnée
  (trop lente) et retirée de la CI/release.

### 0.3 Mémorisation de la fenêtre (`src/window.rs`, `src/lib.rs`, `src/handlers.rs`, `src/updates.rs`)
**Causes trouvées**
- `note_window_moved_or_resized` ignorait les événements en mode Live / modale / maximisé et `flush_window_state`
  enregistrait les dimensions courantes : fermer ou mettre à jour pendant le mode Live ou une modale sauvait les
  dimensions étendues ; le fichier local contenait `{width:1920,height:1080,x:0,y:0}` (taille/position fausses).
- Aucun indicateur `maximized` : une fenêtre maximisée pouvait être enregistrée comme taille normale.
- `load_window_state` bornait avec un moniteur par défaut 1920×1080 avant création de la fenêtre.
- Aucune sauvegarde sur `RunEvent::ExitRequested` ni dans le redémarrage de mise à jour.
- `apply_bounds` forçait `x.max(0.0)` / `y.max(0.0)` (multi-écrans négatifs cassés).
- **Wayland** : `outerPosition()` renvoie toujours `{0,0}` et `set_position` est ignoré par le compositeur
  (vérifié par sonde : `GEOM outerPos={"x":0,"y":0}`) — le protocole Wayland interdit à un client de lire/fixer
  sa position globale.

**Implémentation**
- État `window_state.json` : `{ width, height, x, y, maximized }` ; `maximized` persisté avec les dimensions
  **normales**.
- `last_normal` + `maximized` suivis dans `LayoutState` ; `capture_window_state()` n'enregistre jamais les
  dimensions Live / modale / maximisée / plein écran comme dimensions normales.
- Sauvegarde différée (350 ms) sur `Moved`/`Resized` via une vérification au moment du timer (l'état
  maximisé/minimisé/plein écran est relu à ce moment-là).
- **Flush immédiat** : fermeture de fenêtre (`CloseRequested`, bouton fermer), `RunEvent::ExitRequested`,
  et avant le redémarrage déclenché par une mise à jour (`schedule_app_exit`).
- **Mode Live** : capture de l'état normal avant extension (et de `was_maximized`), persistance immédiate de
  cet état normal, restauration + re-maximisation si nécessaire à la sortie, puis persistance du nouvel état
  normal. Idem pour les **modales** (`set_modal_fit_layout`).
- **Démarrage** : bornage sur le moniteur principal réel (`primary_monitor_area`), restauration de la taille,
  de la position (X11 uniquement) et de l'état maximisé (appliqué après affichage).
- **Wayland** : `x`/`y` enregistrés à `null` (la position est gérée par KWin) ; taille + état maximisé sont
  mémorisés et restaurés. **X11/XWayland** : position bornée au moniteur contenant la fenêtre, mémorisée et
  restaurée (coordonnées négatives multi-écrans gérées). `apply_bounds` ne force plus de position sur Wayland.

### Fichiers modifiés / créés
- `src/lib.rs`, `src/window.rs`, `src/handlers.rs`, `src/updates.rs`
- `scripts/build-release.sh`, `.github/workflows/ci.yml`, `.github/workflows/release.yml`
- `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, `README.md`
- `scripts/install-linux.sh`, `scripts/install-windows.ps1`
- `docs/CONTINUITE_RUST_V0.5.19.md`, `docs/RELEASE_NOTES_V0.5.19.md`

### Vérifications
- `cargo test` : **48 réussis / 0 échec** ; `scripts/check-locales.py` : 1219 clés × 14 langues OK.
- **AppImage V0.5.19** (CachyOS/Arch, 201 660 920 octets) :
  - banc FPS : **120,0 i/s**, WebKitWebProcess **12,7 % CPU** (contre 9,8 i/s / 92 % en 0.5.18) ;
  - mode Live (sonde UI, clic « Aperçu en live ») : classes `settings-live-preview workspace-settings-preview`
    actives, processus stable, **0 avertissement GStreamer**, aucun coredump, pas de message
    « Failed to start the audio device » ;
  - scanner `gst-plugin-scanner` + `gst-ptp-helper` présents dans
    `usr/lib/gstreamer1.0/gstreamer-1.0`, hook AppRun correct, 201 plugins dans `usr/lib/gstreamer-1.0`.
- **Fenêtre** (binaire natif, session KDE Wayland, données portables) :
  - maximiser (`toggleMaximize`) → état `{width:960,height:650,x:null,y:null,maximized:true}` ;
  - relance → fenêtre relancée **maximisée** (2560×1400) ; démximisation → retour 960×650, état `maximized:false` ;
  - mode Live : taille réelle 1952×650 pendant l'aperçu, fichier `window_state.json` conservé à 960×650 ;
    sortie du mode Live → `settings-live-preview` retiré, état 960×650 ;
  - fermeture pendant le mode Live → état final 960×650 (pas 1952×650).
- Préparation côté poste : ancien `~/.local/share/Weeegus/data/window_state.json` (1920×1080 à 0,0 issu du bug)
  sauvegardé en `.bak-0.5.18` et remis à l'état par défaut `{960×650, x:null, y:null, maximized:false}`.

### Limites / non testé
- **Position sous Wayland** : non mémorisable par une application (protocole Wayland) ; KWin place la fenêtre.
  Taille et état maximisé sont mémorisés ; la position l'est sous X11/XWayland.
- La **mise à jour automatique en place** (remplacement de l'AppImage + redémarrage) n'a pas été déclenchée
  en conditions réelles ; le flush de fenêtre est appelé dans `schedule_app_exit` et `RunEvent::ExitRequested`.
- AppImage construite sur CachyOS/Arch : **glibc ≥ 2.44** requise (pas de build Ubuntu 22.04, trop lent).
- Windows toujours mis de côté ; Flatpak retiré.

### Livrables V0.5.19
- `dist/Weeegus_Rust_V0.5.19_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.19_x86_64.AppImage` (201 660 920 octets, CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer 1.28.10)
- `dist/Weeegus_Rust_V0.5.19_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.19_SHA256SUMS.txt`
