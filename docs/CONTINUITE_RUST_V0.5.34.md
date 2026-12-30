# Continuité — Weeegus Launcher édition Rust V0.5.34

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.34** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.33.

## 0. V0.5.34 — Correctif de gel de l'interface après un jeu plein écran (Alt+F4)

### Signalement utilisateur
« J'ai lancé un jeu et fait Alt+F4, là mon Weeegus est planté » — jeu concerné : **The Daedalus Encounter**
(lancé via UMU/GE-Proton par Weeegus).

### Diagnostic sur l'instance vivante
- Le processus Weeegus (PID 527822) tournait toujours, sans crash ni core dump (`coredumpctl` : aucun core Weeegus,
  aucun panic dans les journaux) ; 38 threads, ~465 Mo RSS. La fenêtre existait, non minimisée, non masquée
  (1830×1080), avec la bibliothèque FMV affichée normalement (capture de la fenêtre active).
- Les deux sessions de jeu lancées à 12:19 (The Daedalus Encounter 18 s, At Dead Of Night 10 s) s'étaient bien
  terminées : `playtimeSeconds` mis à jour, `emit_game_mode(false)` et `game-session-ended` exécutés, aucun processus
  Proton/Wine résiduel. Le backend n'était donc ni bloqué ni en attente du jeu.
- Après réactivation de la fenêtre via KWin (script D-Bus), l'interface a repris et l'utilisateur a poursuivi
  (ajout d'un jeu visible dans `launcher_data.json`). Aucune trace de crash : il s'agissait d'un **gel de rendu
  jusqu'à réactivation**, pas d'un crash.
- Cause identifiée : la V0.5.33 gelait/réveillait manuellement l'horloge de frames GTK (`vfuncs freeze/thaw` de
  `GdkFrameClockIdle`) à chaque frame de la sous-surface témoin Wayland. Or GDK Wayland gère déjà son propre gel
  interne (après commit, en attente du callback `wl_surface.frame`) ; quand un jeu plein écran occultait la fenêtre,
  les deux gelés se combinaient (freeze_count > 1) et le watchdog du shim ne surveillait que son propre gel, pas
  celui de GDK. Au retour du jeu, l'horloge GTK pouvait rester gelée (aucun repeint) jusqu'à ce qu'une réactivation
  provoque le callback Wayland manquant. Par ailleurs, si la chaîne de callbacks de la sous-surface témoin
  s'interrompait à l'occlusion, elle n'était jamais réarmée tant que DisplayLink appelait le minuteur de repli.

### Implémentation (`native/weeegus_vblank.c`)
- Suppression complète du gel/réveil de l'horloge GTK : plus d'appel aux vfuncs `freeze`/`thaw`, plus de connexion
  `after-paint`, plus de flag `clock_frozen_by_us`. GTK garde son horloge native et l'injection d'intervalle dans
  `GdkFrameTimings.refresh_interval` (comme en V0.5.31/32).
- La sous-surface témoin Wayland (1×1 transparente, sans entrée ni région opaque) reste en place et pilote le
  vblank émulé de WebKit (DisplayLink/rAF) sur les frames réelles du compositeur (144/240 Hz).
- Récupération automatique des callbacks : watchdog 15 ms ; si DisplayLink est actif (`dl_last_call < 50 ms`) mais
  qu'aucun callback Wayland n'est arrivé depuis 200 ms, la sous-surface témoin est réarmée et un commit est émis
  (au plus toutes les 250 ms) pour relancer la chaîne ; après 250 ms sans animation, la sous-surface est mise en
  pause et reprise à la demande.
- Version 0.5.34 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `cargo test` : **56 réussis / 0 échec** (+ 2 tests réseau ignorés) ; `python3 scripts/check-locales.py` : OK.
- Shim V0.5.34 testé sur le binaire (Wayland, écran physique 120 Hz) :
  - `WEEGUS_VBLANK_HZ=120` : radio complète — survol **120,4 i/s** (max 10 ms, 0 frame > 20 ms), lecture
    **120,0 i/s** (max 9 ms, 0 > 20 ms), défilement **120,0 i/s** (écart max 11 ms) ;
  - `WEEGUS_VBLANK_HZ=240` forcé : borné aux 120 frames/s réelles du compositeur — survol **120,3 i/s** (max 9 ms,
    0 > 20 ms), lecture **120,0 i/s** (max 10 ms, 0 > 20 ms), défilement **120,0 i/s** (écart max 10 ms) ;
  - 0 erreur console, journal `horloge vsync Wayland active (sous-surface témoin)`.
- Test de minimization/restauration avec compteur visuel dans la page : le rendu et les timers reprennent
  normalement après restauration.
- Repli X11 (`GDK_BACKEND=x11`) : pas de synchronisation Wayland, ancien minuteur.
- AppImage V0.5.34 (rootfs Arch officiel x86-64, cache XDG neuf) :
  - `VERSION=0.5.34`, 235 cartes, 133 tags `is-overflowing` calculés avant tout survol, 0 erreur console ;
  - Wayland par défaut (119,99 Hz) : journal `horloge vsync Wayland active (sous-surface témoin)` ; survol
    **120,4 i/s** (médiane 8 ms, p95 9 ms, max 11 ms, 0 frame > 20 ms), lecture **119,2 i/s** (max 27 ms,
    1 frame > 20 ms), défilement **119,8 i/s** (écart max 13 ms) ;
  - Wayland `WEEGUS_VBLANK_HZ=240` forcé : borné aux 120 frames/s réelles du compositeur — survol **120,2 i/s**
    (max 10 ms, 0 > 20 ms), lecture **120,0 i/s** (max 9 ms, 0 > 20 ms), défilement **120,0 i/s** (écart max 10 ms) ;
  - repli X11 (`GDK_BACKEND=x11`) : pas de synchronisation Wayland, ancien minuteur (119,95 Hz), sonde OK ;
  - checksums SHA-256 validés ; binaire `weeegus` sans note ISA ; `libglib-2.0.so.0` 0 instruction `%zmm`/`%ymm`
    (`x86 ISA used: x86-64-baseline`).

### Limites / non testé
- Le gel n'a pas pu être reproduit à volonté en local (le test minimize/restore simple n'a pas gelé) ; le correctif
  supprime le mécanisme fautif introduit en V0.5.33 (gel manuel GTK) et ajoute la récupération des callbacks.
- Pas d'écran physique 240 Hz sur la machine de test ; validation sur le rythme réel 120 Hz du compositeur avec
  240 Hz forcés.
- Windows toujours mis de côté.

### Livrables V0.5.34
- `dist/Weeegus_Rust_V0.5.34_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.34_x86_64.AppImage` (rootfs Arch officiel x86-64)
- `dist/Weeegus_Rust_V0.5.34_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.34_SHA256SUMS.txt`
