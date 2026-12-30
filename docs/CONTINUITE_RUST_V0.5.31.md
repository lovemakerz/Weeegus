# Continuité — Weeegus Launcher édition Rust V0.5.31

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.31** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.30.

## 0. V0.5.31 — 240 Hz / multi-écrans 144-240 Hz et métriques cache/RAM

### Signalement utilisateur
« Sur mon setup U7 265K / 5070 Ti / 64 Go sur Bazzite 45 : interface lourde, animations pas à fréquence suffisante,
Weeegus Radio très lente (~0,5 s au survol entre deux cartes), transitions launcher ↔ paramètres peu fluides,
détection cache/RAM dans les paramètres incorrecte. Performances covers au maximum (4 Go) sans effet, 160 Mo RAM /
160 Mo VRAM. EDIT : sur l'écran 144 Hz les covers s'animent correctement, sur l'écran 240 Hz tout est ultra saccadé. »

### Diagnostic
- Le correctif vblank (`native/weeegus_vblank.c`) lisait la fréquence de l'écran **principal** au premier appel
  (`gdk_display_get_primary_monitor`) et la mémorisait (`refresh_interval_us` figé, `next_deadline_ns`) : sur un
  setup 144 Hz (principal) + 240 Hz, la fenêtre déplacée sur l'écran 240 Hz restait cadencée en vblank logiciel à
  144 Hz → frames non alignées sur le compositeur 240 Hz, saccades sur toutes les animations CSS/JS (covers, radio,
  transitions paramètres). Sur l'écran 144 Hz, la fréquence correspondait → fluide.
- Le processus WebKit (qui exécute le display-link/rAF) hérite du `LD_PRELOAD` mais pas des réglages du processus
  principal : il fallait un canal partagé pour la fréquence courante.
- `frame_clock_tick` ne remplaçait `GdkFrameTimings.refresh_interval` que si le champ valait 0 ou 16667, et gardait
  `refresh_interval_us` en cache : un changement d'écran 144 ↔ 240 Hz ne mettait jamais à jour l'horloge GTK.
- Paramètres : « RAM utilisée » venait d'une estimation JS (`estimateRuntimeBytes`) ne comptant que les posters du
  pool et les `<video>` actifs → « 0 o » dans la plupart des cas, perçue comme une détection cassée. Le backend
  exposait seulement `totalMemoryBytes` (RAM totale système, non affichée).

### Implémentation
- `native/weeegus_vblank.c` :
  - `weeegus_vblank_set_refresh(double hz)` exporté : met à jour `period_ns`, `refresh_interval_us`, remet
    `next_deadline_ns` à zéro et journalise `[weeegus-vblank] fréquence du moniteur : X Hz` ;
  - lecture d'un fichier de fréquence partagé `WEEGUS_VBLANK_REFRESH_FILE` (`vblank-refresh.hz`, **milli-Hz
    entiers** ex. `119989` pour éviter tout problème de locale) au probe et vérification toutes les 250 ms dans
    `drmWaitVBlank` et `frame_clock_tick` (mise à jour du vblank du processus WebKit et de l'horloge GTK, journal
    `fréquence du moniteur : X Hz (N mHz)`) ; surcharge `WEEGUS_VBLANK_HZ` toujours prioritaire ;
  - `frame_clock_tick` lit dynamiquement `refresh_interval_us` (sous mutex) et écrit toujours la fréquence courante
    dans `GdkFrameTimings.refresh_interval` (plus de valeur figée).
- `src/lib.rs` :
  - `apply_linux_refresh_rate()` : `gtk_window.window()` → `gdk_display_get_monitor_at_window()` →
    `gdk_monitor_get_refresh_rate()` (moniteur réel de la fenêtre, avec repli sur l'écran principal puis le
    moniteur 0 si GDK renvoie -1), écrit `vblank-refresh.hz` en milli-Hz entiers (atomique) ; évite les écritures
    si la fréquence n'a pas changé ; les deux processus relisent ce fichier toutes les 250 ms ;
  - `prepare_environment()` : définit `WEEGUS_VBLANK_REFRESH_FILE` dans le cache Weeegus et supprime un ancien
    fichier au démarrage ;
  - `create_main_window()` : appel initial + timer GLib toutes les 400 ms (Wayland ne notifie pas toujours le
    déplacement entre écrans) ; `show_main_window()` : appel après affichage/maximisation.
- `src/launch.rs` : `WEEGUS_VBLANK_REFRESH_FILE` retiré de l'environnement des jeux/hooks.
- `src/animated_covers.rs` : ajout `process_tree_rss_bytes()` (somme VmRSS de Weeegus + descendants via `/proc`) et
  champ `rssBytes` dans `stats()`.
- `ui/src/renderer/ui/animatedCoverCache.js` : `refreshCacheMetrics()` affiche `rssBytes` réel (repli estimation JS
  si indisponible), met à jour RAM + cache disque dans un seul appel `stats()`.
- `ui/src/renderer/ui/settingsDialog.js` : `refreshCacheMetrics()` appelé à l'ouverture des paramètres.
- Version 0.5.31 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `cargo test` (hôte) : **56 réussis / 0 échec** (+ 2 tests réseau ignorés).
- `python3 scripts/check-locales.py` : OK.
- AppImage V0.5.31 (rootfs Arch officiel, cache XDG neuf) :
  - `vblank-refresh.hz` initial = `119989` (mHz) ; journal `drmWaitVBlank indisponible : vblank logiciel à
    119,99 Hz` ; `requestAnimationFrame` sur l'accueil = **120,2 i/s** (moy. 8,32 ms, méd. 8,00 ms, p95 9,00 ms) ;
  - simulation d'un changement d'écran en remplaçant le contenu du fichier par `90000` (90 Hz) : journal
    `fréquence du moniteur : 90,00 Hz (90000 mHz)` dans les 500 ms (propagation fichier → vblank/GTK) ;
  - métriques : backend `rssBytes = 763 011 072` (≈ 728 Mo réels, processus + WebKit), UI `RAM utilisée = 727,9 Mo`
    (au lieu de `0 o`), `Taille du cache disque = 0 o` (cache vide dans le test), profil `performance` ;`
    « À propos » = `0.5.31`.

### Limites / non testé
- Pas de second écran 240 Hz sur la machine de test : validation du suivi dynamique par logs/fichier partagé et
  simulation de changement de fréquence ; le ressenti 240 Hz réel reste à confirmer par l'utilisateur Bazzite.
- Windows toujours mis de côté.

### Livrables V0.5.31
- `dist/Weeegus_Rust_V0.5.31_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.31_x86_64.AppImage` (rootfs Arch officiel x86-64)
- `dist/Weeegus_Rust_V0.5.31_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.31_SHA256SUMS.txt`
