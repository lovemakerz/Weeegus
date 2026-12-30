# Continuité — Weeegus Launcher édition Rust V0.5.25

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.25** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.24.

## 0. V0.5.25 — retirer « Lancer en admin » sous Linux

### Signalement utilisateur
« Sur la version Linux, retire sur les jeux la possibilité de “Lancer en admin”, je pense que c'est en effet inutile. »

### Diagnostic
- Le moteur de lancement Linux (`build_linux_spec` dans `src/launch.rs`) n'utilise jamais `launch.runAsAdmin` ;
  seul `build_windows_spec` l'interprète (PowerShell `Start-Process -Verb RunAs`, mode `runas`).
- Deux menus affichaient pourtant l'action sous Linux pour les cibles `.exe` :
  - `ui/src/renderer/ui/gameActions.js` → `contextMenuItems()` : entrée `admin` « Lancer en Admin » ;
  - `ui/src/renderer/ui/sourceRail.js` → `showGameMenu()` : entrée `admin` « Toujours lancer en administrateur »
    pour les jeux liés à un launcher.

### Implémentation
- `gameActions.js` : constante `IS_LINUX` (comme `sourceRail.js`, `weegus.platform === 'linux'` ou UA Linux) et
  condition `!IS_LINUX` autour de l'entrée `admin`.
- `sourceRail.js` : condition `!IS_LINUX` ajoutée autour de l'entrée `admin` (réutilise l'`IS_LINUX` existant).
- Aucun changement sous Windows ; le champ `launch.runAsAdmin` reste ignoré par `build_linux_spec` (aucune
  suppression de données existantes).

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **54 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Sonde UI Linux (binaire V0.5.25, jeu `.exe` factice `fake-exe`) : menu contextuel de la carte =
  `edit:✎ Modifier | steam:Ajouter à Steam | run-in-prefix:▶ Lancer dans le préfixe | folder:📁 Ouvrir le dossier |
  delete:✕ Supprimer`, `ADMIN_ENTRIES=0` (aucune entrée `admin`) ; « À propos » = `0.5.25`.
- Le code `sourceRail.js` (menu des jeux liés à un launcher) utilise la même garde `!IS_LINUX` (vérifié par relecture
  et compilation des assets UI).

### Limites / non testé
- Windows toujours mis de côté.

### Livrables V0.5.25
- `dist/Weeegus_Rust_V0.5.25_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.25_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.25_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.25_SHA256SUMS.txt`
