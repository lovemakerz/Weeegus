# Continuité — Weeegus Launcher édition Rust V0.5.26

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.26** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.25.

## 0. V0.5.26 — « À propos » : retrait du lien Itch.io sous Linux, lien GitHub corrigé

### Signalement utilisateur
« Sur la version Linux, enlève le lien Itch.io (sauf si tu sais publier là-bas également la version Linux). Le lien
GitHub pointe le dépôt de la version Windows, à corriger. »

### Diagnostic
- `ui/src/renderer/index.html` (fenêtre « À propos ») :
  - bouton Itch.io : `data-open-external="https://lovemakerz.itch.io/weeegus"` affiché sur toutes les plateformes ;
  - bouton GitHub : `data-open-external="https://github.com/lovemakerz/Weeegus_Launcher"` (ancien dépôt de la
    version Windows/Electron) au lieu du dépôt actuel `lovemakerz/Weeegus`.
- Aucun compte ni outil `butler` Itch.io configuré ne permet de publier la version Linux sur Itch.io → retrait du
  lien côté Linux uniquement, comme demandé.
- L'application ajoute déjà `html.platform-linux` à la racine du document sous Linux (`app.js`).

### Implémentation
- `ui/src/renderer/index.html` : URL GitHub remplacée par `https://github.com/lovemakerz/Weeegus`.
- `ui/src/renderer/styles/layout.css` : ajout de `html.platform-linux .about-itchio-link { display: none !important; }`
  (le bouton Itch.io reste présent sous Windows, masqué et non focusable sous Linux).
- Version 0.5.26 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **54 réussis / 0 échec** (+ 2 tests réseau ignorés).
- Sonde UI AppImage V0.5.26 : `html.platform-linux` présent, bouton `.about-itchio-link` avec `display: none`,
  bouton GitHub avec `data-open-external="https://github.com/lovemakerz/Weeegus"`.

### Limites / non testé
- Publication Itch.io Linux non réalisée (pas de compte/butler disponible).
- Windows toujours mis de côté ; le lien Itch.io y reste affiché.

### Livrables V0.5.26
- `dist/Weeegus_Rust_V0.5.26_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.26_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.26_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.26_SHA256SUMS.txt`
