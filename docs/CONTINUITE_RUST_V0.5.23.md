# Continuité — Weeegus Launcher édition Rust V0.5.23

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.23** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.22.

## 0. V0.5.23 — menu Linux en surcouche sans redimensionner la zone média + version affichée dynamique

### Signalements utilisateur
1. Capture du dialogue « Modifier le jeu » : « le menu linux une fois ouvert écrase la fenêtre de média, on peut
   simplement faire en sorte de ne pas redimensionner la fenêtre de média ? et qu'elle soit en arrière-plan quand
   le menu linux est ouvert ? »
2. Capture de « À propos » : « Version installée : 0.4.295 » avec « Weeegus est déjà à jour. » → « le numéro de
   version ne change pas dans Weeegus, à corriger ».

### Diagnostic
- **Mise en page** : le dialogue utilise une grille `grid-template-rows: minmax(0, 1fr) auto` ; l'ouverture du
  `<details id="gameLinuxOptions">` agrandit la 2e rangée et réduit d'autant la 1re (Artwork Manager).
  Mesure avant correctif (fenêtre 960×650) : Artwork Manager **506,2 px fermé → 245,2 px ouvert** (-261 px).
- **Version** : `ui/src/renderer/index.html` contenait `Version installée : 0.4.295` en dur. Le backend de mise à
  jour utilisait déjà la vraie version (`CARGO_PKG_VERSION`), d'où le message « déjà à jour » correct mais
  l'affichage figé sur la version de référence Windows.

### Implémentation
- `ui/src/renderer/styles/linux-options.css` :
  - 2e rangée réservée à hauteur fixe (`--linux-panel-summary-h: 41px`) quand `#gameLinuxOptions` est visible
    (jeu manuel) ; résumé fermé calé à 39 px + bordures ;
  - `.game-linux-options[open]` : `position: absolute` ancré en bas (`left/right/bottom` = marges de la grille),
    `z-index: 40`, fond opaque dégradé, ombre portée, corps scrollable en flex ;
  - voile `#gameDialog .game-editor-layout:has(> .game-linux-options[open])::after` (`z-index: 30`,
    `rgba(5,6,14,.52)`) : le contenu (Artwork Manager + formulaire) reste en arrière-plan, assombri et non
    interactif ;
  - variables `--linux-panel-inset-x/y` alignées sur les paddings responsive existants (≤1120 px, ≤680 px de haut) ;
  - repli ≤820 px : le panneau redevient un bloc normal dans la page défilante (pas de surcouche).
- `ui/src/renderer/ui/addGameDialog.js` : un clic sur le voile (`event.target === .game-editor-layout`) referme le
  panneau ; Échap le referme en priorité avant de fermer le dialogue.
- `ui/src/renderer/ui/workspaceStack.js` : le gestionnaire global Échap (mode Workspace) laisse passer la touche
  quand `#gameLinuxOptions[open]` est ouvert, afin que seul le panneau se ferme sans quitter « Modifier le jeu ».
- **Version dynamique** :
  - `index.html` : `Version installée : <span id="aboutInstalledVersion">—</span>` (plus de numéro en dur) ;
  - `app.js` : `syncInstalledVersion(data)` appelé dans `setData()` → renseigne le span depuis `data.appVersion`
    (normalisé par le backend avec `CARGO_PKG_VERSION`) ;
  - `updateDialog.js` : `renderInfo()` met aussi à jour ce span avec `currentInfo.currentVersion`.
- Version 0.5.23 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **54 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Vérifications sur le binaire V0.5.23 (UI embarquée, fenêtre 960×650, `XDG_CONFIG_HOME`/racine temporaires) :
  - « À propos » : `#aboutInstalledVersion` = **0.5.23**, plus aucune occurrence de `0.4.295` ;
  - Artwork Manager : **506,2 × 613,0 px** fermé comme ouvert (aucun redimensionnement) ;
  - panneau Linux fermé : hauteur 41,0 px (résumé 39 px) ; ouvert : hauteur 301,0 px, corps 260,0 px,
    `position: absolute`, `z-index: 40`, écarts bas/gauche/droite 0,00/-0,01/-0,01 px par rapport à la zone utile ;
  - voile `::after` actif (`z-index: 30`) quand le panneau est ouvert ;
  - clic sur le voile → panneau fermé ; Échap → panneau fermé sans fermer le dialogue (après garde Workspace).

### Limites / non testé
- Windows toujours mis de côté.
- Le dialogue reste pensé pour la souris/clavier ; sur écran ≤820 px le panneau reprend le flux normal.

### Livrables V0.5.23
- `dist/Weeegus_Rust_V0.5.23_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.23_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.23_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.23_SHA256SUMS.txt`
