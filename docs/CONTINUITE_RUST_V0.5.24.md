# Continuité — Weeegus Launcher édition Rust V0.5.24

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.24** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.23.

## 0. V0.5.24 — icône Faugus Launcher mise à jour (nouveau logo officiel, colorable)

### Signalement utilisateur
Capture du nouveau logo Faugus Launcher (carré bleu arrondi, deux plumes/ailes blanches) : « Faugus Launcher a bien
changé d'icône après une maj, tu peux la mettre à jour, comme les autres icônes, il faut que ça puisse être
“coloré”, c'est la règle. »

### Diagnostic
- L'icône Weeegus `ui/src/renderer/assets/source-faugus.svg` (4,5 Ko, ancien tracé complexe) n'était plus le logo
  actuel de Faugus Launcher.
- Faugus Launcher 2.7.2 installé fournit le nouveau masque officiel `/usr/share/icons/hicolor/scalable/apps/faugus-mono.svg`
  (24×24, 2 tracés) et l'icône colorée `faugus-launcher.svg` (mêmes tracés blancs sur fond `#145374`).
- Dans Weeegus, `.storemark-icon` utilise un masque CSS (`mask-image`) et `background: currentColor` : les icônes
  de launchers sont monochromes et prennent la couleur de la catégorie/du thème. Le nouveau SVG doit donc rester un
  masque monochrome, pas embarquer le fond bleu.

### Implémentation
- `ui/src/renderer/assets/source-faugus.svg` remplacé par les 2 tracés officiels `faugus-mono` sur `viewBox="0 0 24 24"`
  avec `fill="currentColor"` (267 octets au lieu de 4 552). Le CSS existant `.storemark-icon-faugus` n'a pas changé :
  `mask-image: url("../assets/source-faugus.svg")`, coloration via `background: currentColor`.
- Version 0.5.24 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- SVG valide (XML) : `viewBox 0 0 24 24`, 2 `path`.
- Rendu de contrôle `rsvg-convert` : tracé identique à l'icône officielle `faugus-launcher.svg` (fond retiré).
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **54 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Vérification UI sur le binaire V0.5.24 (UI embarquée, sonde `WEEGUS_UI_PROBE`) :
  - `.storemark-icon-faugus` : `mask-image` = `url("tauri://localhost/src/renderer/assets/source-faugus.svg")`,
    taille 28×28 px ; avec `color: #ff2aa8`, `background-color` calculé = `rgb(255, 42, 168)` (teinte
    `currentColor` appliquée) ;
  - `fetch('assets/source-faugus.svg')` → HTTP 200, 275 octets, 2 `<path>`, `currentColor` présent,
    `viewBox="0 0 24 24"` ;
  - « À propos » : version installée dynamique = `0.5.24`.

### Limites / non testé
- Windows toujours mis de côté.

### Livrables V0.5.24
- `dist/Weeegus_Rust_V0.5.24_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.24_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.24_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.24_SHA256SUMS.txt`
