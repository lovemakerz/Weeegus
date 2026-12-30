# Continuité — Weeegus Launcher édition Rust V0.5.33

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.33** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.32.

## 0. V0.5.33 — Synchronisation Wayland sur les frames réelles du compositeur (144/240 Hz)

### Signalement utilisateur
« L'utilisateur a fait la maj [V0.5.32] mais a toujours des soucis de fluidité au-delà de 120 Hz et le pire est à 240 Hz. »

### Diagnostic
- La V0.5.32 avait supprimé le coût de repeinte du survol radio (8 i/s → ~148 i/s mesurés, lecture ~141 i/s), et le
  rendu radio atteignait 240 i/s en test forcé. Le problème restant était le **rythme des frames** :
  - le vblank émulé de WebKit (`drmWaitVBlank`, nécessaire sur NVIDIA où l'ioctl renvoie EOPNOTSUPP) utilisait un
    `clock_nanosleep` sur période fixe (fichier `vblank-refresh.hz`), sans aucune phase avec le vrai vblank de l'écran ;
  - l'horloge de frames GTK3 était un minuteur logiciel (`GdkFrameClockIdle`, intervalle injecté dans
    `GdkFrameTimings.refresh_interval`) lui aussi libre par rapport au compositeur ;
  - à 120 Hz (8,33 ms/frame), la marge masque la gigue (~±1 ms) et la dérive de phase ; à 144 Hz (6,94 ms) et surtout
    240 Hz (4,17 ms), ces deux horloges dérivent et saturent la gigue → frames présentées en retard ou dupliquées,
    rafales de rattrapage, saccades. Mesure sur la machine de test (écran physique 120 Hz, 240 Hz forcé) : les vrais
    callbacks Wayland du compositeur n'arrivaient qu'à ~120/s alors que WebKit/GTK tournaient librement à 240/s.
  - WebKitGTK expose aussi une fréquence nominale tronquée à l'entier (`gdk_monitor_get_refresh_rate()/1000`), mais
    le point bloquant principal était l'absence de synchronisation de phase avec le compositeur.

### Implémentation (`native/weeegus_vblank.c`)
- **Horloge vsync Wayland réelle** : sur Wayland (GDK), le shim crée une minuscule **sous-surface témoin 1×1
  transparente** (`wl_subcompositor` + `wl_shm`, 8 buffers ARGB8888, région d'entrée vide, pas de région opaque,
  `set_desync`) attachée à la surface du widget WebKit. Elle reçoit les callbacks `wl_surface.frame` du compositeur
  à la fréquence physique réelle de l'écran, indépendamment des commits de WebKit (contrairement à un callback posé
  sur la surface applicative, qui s'arrêtait quand WebKit ne commitait pas).
- Tous les symboles Wayland/GTK sont résolus dynamiquement (`dlopen`/`dlsym`), sans nouvelle dépendance de build
  (le shim reste compilé avec `-ldl -lpthread` uniquement) ; la création se fait dans un `g_idle_add` (roundtrip
  Wayland hors tick GTK).
- **WebKit** : `drmWaitVBlank` émulé attend le prochain callback de la sous-surface (condition + timeout de repli)
  avant de rendre la main au DisplayLink ; le rAF et le rendu WebKit sont donc cadencés par le compositeur.
- **GTK** : l'horloge de frames est gelée après peinture (`after-paint`) et réveillée à chaque frame réelle du
  compositeur (`gdk_frame_clock` vfuncs freeze/thaw, offsets validés par `dladdr`), pour que la peinture/commit GTK
  se fasse juste après la frame du compositeur (pipeline 1 frame). Le watchdog 15 ms libère l'horloge après 50 ms
  sans callback pour ne jamais figer l'interface.
- **Repli sûr** : hors Wayland (X11), si GDK n'est pas Wayland, si les globals Wayland manquent ou si l'horloge GTK
  est incompatible, aucun changement : ancien cadencement par minuteur. La sous-surface témoin est mise en pause
  après 250 ms sans animation (DisplayLink inactif) et reprise à la demande, pour ne pas réveiller le compositeur
  inutilement.
- Version 0.5.33 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `cargo test` : **56 réussis / 0 échec** (+ 2 tests réseau ignorés) ; `python3 scripts/check-locales.py` : OK.
- Machine de test (Wayland KDE, écran physique 120 Hz), shim de production compilé et testé avant build :
  - 240 Hz forcés (`WEEGUS_VBLANK_HZ=240`) : les callbacks réels restent à ~121/s et le rAF est désormais borné à
    **120,4 i/s** (médiane 8 ms, p95 9 ms, max 10 ms, 0 frame > 20 ms), au lieu de tourner librement à 240 i/s en
    dérive par rapport au compositeur ;
  - application complète (radio ouverte, survol synthétique, lecture simulée, défilement) à 240 Hz forcés :
    survol **119,8 i/s** (p95 9 ms, max 18 ms, 0 frame > 20 ms), lecture **120,1 i/s** (max 10 ms, 0 > 20 ms),
    défilement **114–117 i/s** (écart max 17 ms) ; ~121 callbacks/s, 0 dépassement du watchdog, 0 timeout ;
  - même résultat à 120 Hz forcé ; journal : `[weeegus-vblank] horloge vsync Wayland active (sous-surface témoin)` ;
  - repli X11 (`GDK_BACKEND=x11`) : pas de synchronisation Wayland, ancien minuteur, application fonctionnelle.
- AppImage V0.5.33 (rootfs Arch officiel x86-64), cache XDG neuf :
  - `VERSION=0.5.33`, 235 cartes, 133 tags `is-overflowing` calculés avant tout survol, 0 erreur console ;
  - Wayland (écran physique 120 Hz), défaut 119,99 Hz : journal `horloge vsync Wayland active (sous-surface témoin)` ;
    survol **119,7 i/s** (médiane 8 ms, p95 9 ms, 1 frame à 21 ms), lecture **120,0 i/s** (max 10 ms, 0 frame > 20 ms),
    défilement **115,4 i/s** (écart max 17 ms) ;
  - Wayland, `WEEGUS_VBLANK_HZ=240` forcé : le rAF suit les 120 frames/s réelles du compositeur (au lieu de dériver
    à 240 i/s) — survol **120,0 i/s** (max 14 ms, 0 frame > 20 ms), lecture **120,1 i/s** (max 10 ms, 0 > 20 ms),
    défilement **117,3 i/s** (écart max 16 ms) ;
  - repli X11 (`GDK_BACKEND=x11`) : pas de ligne de synchronisation Wayland, ancien minuteur vblank (119,95 Hz),
    démarrage et sonde OK ;
  - binaire `weeegus` sans note `.note.gnu.property`/ISA ; `libglib-2.0.so.0` : 0 instruction `%zmm`/`%ymm`
    (`x86 ISA used: x86-64-baseline`) ; checksums SHA-256 validés.

### Limites / non testé
- Pas d'écran physique 240 Hz sur la machine de test : la synchronisation est validée sur le rythme réel 120 Hz du
  compositeur avec 240 Hz forcés (le shim suit désormais les callbacks réels, donc 240 callbacks/s sur un écran
  240 Hz) ; le ressenti réel 240 Hz reste à confirmer par l'utilisateur Bazzite.
- Le budget de rendu par frame à 240 Hz (4,17 ms) dépend du GPU/CPU de l'utilisateur ; la V0.5.32 a déjà allégé la
  vue radio (cartes plates, sans animations continues) et la V0.5.33 garantit le rythme, pas la puissance de rendu.
- X11 (XWayland) reste sur l'ancien cadencement par minuteur (pas de callbacks Wayland utilisés dans ce mode).
- Windows toujours mis de côté.

### Livrables V0.5.33
- `dist/Weeegus_Rust_V0.5.33_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.33_x86_64.AppImage` (rootfs Arch officiel x86-64)
- `dist/Weeegus_Rust_V0.5.33_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.33_SHA256SUMS.txt`
