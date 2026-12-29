# Continuité — Weeegus Launcher édition Rust V0.5.7

> Note : cette note décrit la V0.5.7. La version courante est la **V0.5.15** (voir `CONTINUITE_RUST_V0.5.15.md`).

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.7** (Linux + Windows). **Précédente version livrée** : V0.5.6.

---

## 0. Correctifs V0.5.7 (retour utilisateur après V0.5.6)

### 1. Quiver Launcher : noms de jeux au lieu des slugs de projets
- `src/providers.rs` (`scan_quiver`) : lecture de `catalog.json` à côté de `installs.json` / `library.json`.
  Résolution du titre : `overrides.name` → `local.name` → **titre du jeu du catalogue** (`games[]` dont
  `id == gameId`, sinon premier `games[].title`) → `name` du projet → `slug` → dossier → id.
  `artworkSearchName` = ce titre de jeu (fin des slugs type `longshot-launcher`,
  `donkey-kong-bananza-dkb-recomp-3`…), ce qui rend le scraping SteamGridDB efficace.
- Migration du cache existant (`providers::migrate_quiver_titles`, appelée par `sources::cached()` et par
  `sources::scan()` sans force) : les parties `providerId == "quiver"` reçoivent le titre du catalogue ;
  `artworkSearchName` est remplacé s'il était vide ou égal à l'ancien titre (une recherche personnalisée
  reste conservée). Le cache est réécrit une fois, donc les noms sont corrigés dès le lancement suivant
  sans devoir cliquer « Actualiser ».
- `src/providers.rs` (`scan_all`) : lors d'un scan, une recherche artworks restée calée sur l'ancien titre
  automatique est remplacée par le nouveau titre détecté ; une recherche personnalisée reste prioritaire.
- Vérifié sur les données réelles de l'utilisateur (copie) : 18 jeux installés → 18 titres de jeux
  (« The Legend of Zelda: Ocarina of Time », « Donkey Kong Bananza », « Mario Kart World »,
  « Super Mario 3D World + Bowser's Fury », etc.), aucun slug restant, `artworkSearchName` = titre.

### 2. Icônes de launchers monochromes et teintées par le thème
- Toutes les icônes de launchers utilisent désormais `currentColor` (SVG inline) ou un masque CSS
  (`storemark-icon` + `background: currentColor`), comme Steam/Heroic/Epic/GOG/Amazon/Xbox/EA existants :
  - **Lutris** : `ui/src/renderer/assets/source-lutris.svg` (loutre officielle extraite du SVG Lutris,
    formes sombres uniquement, sans le disque orange).
  - **Faugus** : `ui/src/renderer/assets/source-faugus.svg` — **logo officiel actuel** (manchot + manette,
    `/usr/share/icons/hicolor/scalable/apps/faugus-launcher.svg`), converti en masque monochrome avec trous
    pour le visage/boutons. L'ancien logo plume du dépôt (`faugus-launcher-raster.png`) est supprimé.
  - **Quiver Launcher** : `ui/src/renderer/assets/source-quiver.png` (masque alpha du cristal officiel,
    seuil de luminance pour retirer le fond et le halo).
  - **Decomp Buddy** : `ui/src/renderer/assets/source-decompbuddy.png` (masque alpha teinté du raton laveur
    officiel `renderer/mascot.png`, alpha modulé par la luminance pour conserver les détails en une seule
    teinte).
  - **RecompLauncher** et **Ubisoft** : dégradés retirés, SVG `fill="currentColor"`.
- `ui/src/renderer/ui/sourceRail.js` : définitions `lutris/faugus/quiver/decompbuddy` en
  `<i class="storemark-icon storemark-icon-…">` ; suppression des `<img>` PNG et du compteur d'ID de dégradés.
- `ui/src/renderer/styles/source-rail.css` : masques `storemark-icon-lutris/faugus/quiver/decompbuddy` ;
  suppression des règles `.storemark-img` ; ancien dossier `assets/stores/` supprimé.
- Vérifié par capture de la barre de catégories : icônes monochromes teintées par les couleurs de catégorie
  (Steam bleu, Heroic turquoise, Lutris orange, Faugus violet manchot + manette, Quiver bleu) ; calcul CSS
  `mask-image` correct pour chaque masque.

### 3. Favori actif qui restait blanc
- Cause : la règle V0.5.5 `html.platform-linux .fav-button { background: rgba(0,0,0,.44); }` avait une
  spécificité supérieure à `.fav-button.on` et écrasait le dégradé rose/accent du favori actif en style
  « classic-halo ».
- Correctif (`ui/src/renderer/styles/cards.css`) : le fond sombre ne s'applique plus qu'aux boutons non
  actifs (`html.platform-linux .fav-button:not(.on)`), `backdrop-filter: none` reste sur tous.
- Vérifié : favori inactif → `background rgba(0,0,0,.44)`, cœur gris-blanc ; favori actif → classe `on`,
  `background-image: linear-gradient(...)` rose/accent et ombre, visible sur capture.

### 4. Bug « 0 jeu » dans tous les launchers après clic sur un favori
- Cause : les handlers Rust `weegus:sources:favorite` et `weegus:sources:hide` renvoient
  `{ "sources": scan }`, mais le shim les exposait tels quels et `sourceRail.js` faisait
  `scan = await window.weegus.sources.favorite(...)`. `scan` devenait donc une enveloppe sans `games` :
  toutes les catégories de launchers affichaient 0 jeu (les catégories restaient visibles car issues des
  définitions de stores). Le cache sur disque restait intact (95 jeux).
- Correctif (`ui/src/renderer/weegus-shim.js`) : `favorite()` et `hide()` déballent `result?.sources ?? result`
  et renvoient le scan, conformément au contrat attendu par le renderer (favori bibliothèque synchronisé et
  source, masquage, etc.).
- Vérifié : Steam 74 cartes avant/après clic favori, `favoriteKeys=["steam:1492310"]`, scan 95 jeux ;
  Quiver 18 cartes avant/après, favori enregistré ; plus aucune perte de jeux.

## 1. Fichiers modifiés depuis V0.5.6

- Rust : `src/providers.rs` (titres catalogue Quiver, migration cache, `artworkSearchName`), `src/sources.rs`
  (appel migration dans `cached`/`scan`).
- Renderer : `ui/src/renderer/weegus-shim.js`, `ui/src/renderer/ui/sourceRail.js`,
  `ui/src/renderer/styles/source-rail.css`, `ui/src/renderer/styles/cards.css`.
- Assets : ajout `ui/src/renderer/assets/source-lutris.svg`, `source-faugus.svg`, `source-quiver.png`,
  `source-decompbuddy.png` ; suppression de `ui/src/renderer/assets/stores/` (`lutris.svg`, `faugus.png`,
  `quiver.png`, `decompbuddy.png`).
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.7.md`, notes V0.5.6/V0.5.4, `version.json`,
  `Cargo.toml`, `tauri.conf.json`, `.github/workflows/ci.yml`, scripts d'installation/build.

## 2. Vérifications V0.5.7

- `cargo test` : 14 réussis / 0 échec (via `build-release.sh`).
- Quiver : 18/18 titres de jeux (scan et migration du cache sans rescan), `artworkSearchName` mis à jour.
- Favoris : 74→74 cartes (Steam), 18→18 cartes (Quiver) après clic ; bouton `.on` avec dégradé visible.
- Icônes : 5 launchers actifs sur ce poste (Steam, Heroic, Lutris, Faugus, Quiver) tous monochromes teintés ;
  Decomp Buddy/RecompLauncher/Ubisoft vérifiés par masque/SVG (Decomp Buddy non activé sur le poste).
- Non testés ici : build Windows, rendu Wayland natif des masques (capture X11/XWayland), activation de
  Decomp Buddy dans la barre de catégories réelle.

## 3. Livrables V0.5.7

- `dist/Weeegus_Rust_V0.5.7_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.7_Source.zip`
- `dist/Weeegus_Rust_V0.5.7_SHA256SUMS.txt`
