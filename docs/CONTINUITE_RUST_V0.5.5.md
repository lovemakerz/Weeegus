# Continuité — Weeegus Launcher édition Rust V0.5.5

> Note : cette note décrit la V0.5.5. La version courante est la **V0.5.6** (voir `CONTINUITE_RUST_V0.5.6.md`).

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.5** (Linux + Windows). **Précédente version livrée** : V0.5.4.

---

## 0. Correctifs V0.5.5 (retour utilisateur après V0.5.4)

### 1. Menus raccourcis (texte tronqué)
- `ui/src/renderer/ui/gameActions.js` : « Toujours lancer en administrateur » → **« Lancer en Admin »** ;
  « Lancer un programme dans le préfixe… » → **« Lancer dans le préfixe »**. Les deux libellés tiennent
  entièrement dans le menu (206 px).

### 2. Coins arrondis au survol (malgré le retour du halo)
- En plus du `clip-path` du viewport, l'arrondi est désormais appliqué directement aux éléments peints :
  `.cover-image { border-radius: inherit }`, idem `.cover-media-placeholder`, `.cover-video`,
  `.cover-video-poster`, `.cover-animated-poster`, `.cover-animated-image` ; `border-radius: inherit` sur
  `.card-cover::before/::after`, arrondi bas sur `.cover-gradient-band`, `.card-shine`.
- Les styles Holo restent aplatis (`transform-style: flat`, `perspective: none`).
- Objectif : même si le compositeur GPU WebKitGTK ignore le clip du parent pendant une transformation 3D,
  l'image et chaque calque sont eux-mêmes arrondis.

### 3. Fluidité du défilement et de Ctrl + molette
- `ui/src/renderer/styles/themes.css` : l'animation `weegus-bg-starlight-bloom` (fond `.content::before`)
  n'anime plus `background-position` (repeinture plein écran) mais **`transform: translate3d` + `opacity`**
  (composé GPU).
- `ui/src/renderer/styles/cards.css` :
  - couches Holo à mix-blend-mode (`.card-holo-gradient`, `.card-holo-sparkles`) **masquées hors survol**
    (`display: none` quand la carte n'est ni `:hover` ni `:focus-within`) ;
  - blur d'arrière-plan retiré des boutons favoris sous Linux (`html.platform-linux .fav-button`) ;
  - `contain: layout style` sur `.game-card` (isolation de mise en page sans découpage peinture).
- `ui/src/renderer/app.js` : **Ctrl + molette lissé** : la direction/le pas sont accumulés dans une cible,
  le facteur `--game-scale` (ou `--home-game-scale`) est interpolé par `requestAnimationFrame`
  (`1 - exp(-dt/70 ms)`), quantifié par paliers de 0,02 (une écriture CSS/recalc de grille au plus toutes
  les ~2 images) ; le zoom n'est validé (state + localStorage + `renderGames` pour l'accueil) qu'à la fin
  du geste. Plus de `bumpHomeZoom`/`bumpGameZoom` ni de rendu complet de la grille à chaque cran.
- Mesures (grille Steam 74 jeux, Wayland) : accueil 60,8 i/s ; molette **60,0 i/s** p95 18 ms (contre
  40–57 i/s avant) ; Ctrl + molette **49 i/s** (contre 32 i/s) ; après zoom 60 i/s.

### 4. Nouveaux launchers Linux : Quiver Launcher et Decomp Buddy
- `src/providers.rs` :
  - **`scan_quiver()`** (id `quiver`) : lit `installs.json`, `library.json`, `apps-folder.json` dans
    `~/.local/share/com.quiverlauncher.app` (XDG, Flatpak `~/.var/app/com.quiverlauncher.QuiverLauncher/...`,
    legacy `QuiverLauncher`). Reprend les apps installées (dossier `dir`/`apps/<folder>`, `launch.executable`,
    `program`, `executables`, recherche d'exécutable dans le dossier), les apps locales (`local.kind=program/folder`),
    les runners `direct`/`wine`/`proton` (chemin Proton, préfixe, `STEAM_COMPAT_DATA_PATH` via notre moteur),
    la commande de lancement Quiver (`launch.command` → `linux.launchArgs`), `wine` + `.exe` → lancement UMU/Proton.
    Titre : `overrides.name`, `local.name`, `slug`, dossier ou id.
  - **`scan_decompbuddy()`** (id `decompbuddy`) : lit `~/.config/Decomp Buddy/settings.json` (et
    `decomp-buddy`, Flatpak `com.tanookistudios.decompbuddy`), dossiers `installDir` (défaut
    `~/Games/Decomp Buddy`), `transferDir`/`outDir` (défaut `~/Downloads/Transfer to PC`), `Console Games`,
    `libraryFolders`. Parcourt chaque dossier contenant `decomp-buddy.json`, reprend `displayName` /
    `plan.game_title`, `launchArgs`, cible Windows → exécutable `.exe` (UMU/Proton) ou cible Linux →
    exécutable natif (recherche récursive à la manière de Decomp Buddy, indice `plan.build.executable`),
    cover locale `artwork.png/jpg` ou `folder.ico` copiée en vignette.
  - `scan_all` Linux : liste `steam, heroic, lutris, faugus, quiver, decompbuddy, recomplauncher`.
  - `decorate_scan` : plus aucun fournisseur « planned » Windows-only sous Linux.
- `src/settings_schema.rs`, `src/data.rs`, `ui/src/shared/settingsSchema.js` : `SUPPORTED_STORE_IDS` inclut
  `quiver` et `decompbuddy` (17 ids).

### 5. Icônes officielles des launchers
- `ui/src/renderer/assets/stores/` : `lutris.svg` (dépôt Lutris, 256 px), `faugus.png` (Faugus 512→128),
  `quiver.png` (Quiver 96), `decompbuddy.png` (Decomp Buddy 1024→128).
- `ui/src/renderer/ui/sourceRail.js` : définitions Linux dans l'ordre `steam, heroic, lutris, faugus, quiver,
  decompbuddy, recomplauncher` avec `icon: '<img class="storemark-img" src="assets/stores/…">'`.
- `ui/src/renderer/styles/source-rail.css` : `.storemark-img` (26 px, 30 px dans les tuiles, 18 px en
  catégorie). Vérifié : images chargées (256×256, 128×128, 96×96, 128×128) dans « Mes launchers ».

### 6. Explorateur de fichiers classique + mémoire du dernier dossier
- `src/dialogs.rs` : `use_header_bar(0)` → boutons **Annuler / Ouvrir (ou Enregistrer / Choisir) en bas à
  droite** (plus dans les coins hauts). Vérifié par capture.
- Mémoire du dernier dossier : fichier `cache/dialog-last-dir.txt` (enregistré via
  `dialogs::set_last_dir_file()` dans `lib.rs`). À chaque réponse du dialogue, le dossier courant est
  mémorisé ; à l'ouverture suivante, il est utilisé en priorité (sinon `start_dir` fourni par l'appelant,
  ex. `drive_c` du préfixe pour « Lancer dans le préfixe »). Également implémenté pour le chemin rfd
  (Windows/macOS, non testé ici). Vérifié : après sélection de `tool.exe`, la réouverture démarre dans
  `Program Files`.

### 7. Vérifications V0.5.5

- `cargo test` : 14 réussis / 0 échec.
- Perf (voir §3) ; défilement 60 i/s, Ctrl + molette 49 i/s.
- Launchers : 7 tuiles Linux, toutes actives, icônes officielles chargées ; configs de test Quiver
  (`installs.json`/`library.json`) et Decomp Buddy (`settings.json` + `decomp-buddy.json`) → 1 jeu chacun,
  cartes et catégories OK, cover Decomp Buddy chargée.
- Dialogue : capture boutons bas droite + test mémoire dernier dossier.
- Menu : libellés courts « Lancer en Admin », « Lancer dans le préfixe » (présents dans le menu).
- Non testés ici : Wayland souris réelle (même limite), lancement réel d'un jeu Quiver/Decomp Buddy via
  Proton/UMU, build Windows.

## 1. Fichiers modifiés depuis V0.5.4

- Rust : `Cargo.toml`, `src/providers.rs`, `src/settings_schema.rs`, `src/data.rs`, `src/dialogs.rs`, `src/lib.rs`.
- Renderer : `ui/src/renderer/app.js`, `ui/src/renderer/ui/gameActions.js`, `ui/src/renderer/ui/sourceRail.js`,
  `ui/src/renderer/styles/cards.css`, `themes.css`, `source-rail.css`, `ui/src/shared/settingsSchema.js`,
  `ui/src/renderer/assets/stores/*` (nouveaux).
- Docs / version : `README.md`, `docs/CONTINUITE_RUST_V0.5.5.md`, `docs/CONTINUITE_RUST_V0.5.4.md` (note),
  `version.json`, `.github/workflows/ci.yml`, scripts d'installation/build.

## 2. Livrables V0.5.5

- `dist/Weeegus_Rust_V0.5.5_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.5_Source.zip`
- `dist/Weeegus_Rust_V0.5.5_SHA256SUMS.txt`
