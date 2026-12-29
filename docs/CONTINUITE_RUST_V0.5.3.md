# Continuité — Weeegus Launcher édition Rust V0.5.3

> Note : cette note décrit la V0.5.3. La version courante est la **V0.5.4** (voir `CONTINUITE_RUST_V0.5.4.md`).

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295** (renderer HTML/CSS/JS conservé)
**Branche** : portage Rust natif **V0.5.3** (Linux + Windows). Numéro distinct de la série Windows.
**Précédente version livrée** : V0.5.2.

---

## 0. Correctifs V0.5.3 (retour utilisateur après V0.5.2)

### 1. Fluidité, mémoire et animations des cartes de sources — cause racine identifiée

- Le cache `cache/source-artworks` contenait **610 Mo** pour 297 fichiers, dont 23+ **covers animées**
  (WebP animés / APNG de SteamGridDB : jusqu'à 45 Mo et 800 images chacune) téléchargées lors de
  « Récupérer tous les médias » avec l'option covers animées. Les cartes de sources les affichaient
  comme simples `<img>` : **toutes les animations jouaient simultanément**, la mémoire WebKit explosait
  (plusieurs Go, 12,4 Go signalés) et la grille Steam (77 cartes) tombait à **1,3 i/s** (gel de 1,3 s).
- `src/media.rs` :
  - `optimize_source_artwork_file()` convertit toute image de source animée ou trop grande en **vignette
    statique** (première image, max 360×540) via ffmpeg (repli `image` crate) ;
  - `sanitize_source_artworks_cache()` nettoie tout le cache au démarrage (threads parallèles) ;
    mesure réelle : **606,4 Mo → 22,4 Mo**, 214 fichiers convertis, 0 image animée restante (cache total 25 Mo) ;
  - `video_first_frame_to_png()` extrait la première image d'un éventuel artwork `.webm`.
- `src/sources.rs` (`apply_artwork_assignments`) : les artworks de sources sont toujours convertis en
  vignettes statiques après copie ; un artwork vidéo devient un PNG fixe.
- `src/providers.rs` (`steam_copy_artwork`) : les images du librarycache Steam sont optimisées après copie.
- `build.rs` : déclare chaque fichier de `ui/` dans `cargo:rerun-if-changed` — auparavant, modifier un CSS/JS
  sans toucher au Rust pouvait laisser l'ancienne carte d'assets embarquée dans le binaire.
- `ui/src/renderer/styles/cards.css` : `content-visibility: auto` + `contain-intrinsic-size` sur `.game-card` :
  les cartes hors écran ne sont ni peintes ni décodées (21 covers chargées au lieu de 77, ~100 Mo économisés).
- Résultat mesuré (grille Steam 77 jeux) : **1,3 i/s → 51–54 i/s au premier affichage, 60 i/s ensuite**,
  défilement 60 i/s ; 40 changements de catégorie d'affilée sans croissance mémoire (WebKitWebProcess
  ~527 Mo RSS / ~415 Mo PSS après la grille, ~397 Mo au repos ; total 3 processus ~0,8 Go RSS / ~0,55 Go PSS).
- Les cartes de sources n'étant plus animées, l'option « covers animées désactivées » est respectée et les
  animations ne se déclenchent plus que sur les covers animées V3 des jeux de la bibliothèque (au survol par
  défaut). La section « Manettes » (Steam Input Bridge) est retirée de l'interface sous Linux.

### 2. Coins arrondis des cartes au survol

- Sous rendu GPU WebKitGTK, le contexte 3D (`transform-style: preserve-3d` + `perspective`) des styles
  Holo faisait perdre le découpage arrondi de la cover au moment du survol incliné.
- `ui/src/renderer/styles/cards.css` : styles Holo (`holo-prism`, `holo-collector`, `holo-collector-adaptive`)
  aplatis (`transform-style: flat; perspective: none`) — l'inclinaison reste assurée par
  `transform: perspective(...) rotateX/Y(...)` ; variable `--weegus-cover-radius` (10 px ou
  `16px * --app-scale` pour `soft-cover`) et `clip-path: inset(0 round ...)` sur `.cover-media-viewport`.
- `artwork-style-styles.css` : même rayon/clip pour les covers `has-cover`.
- Vérifié sous X11 avec pointeur réel (XTest) : coins arrondis conservés même en survol incliné, styles
  calculés `cardStyle=flat`, `vpClip=inset(0px round 16.92px)`.

### 3. Préfixes par défaut : `~/Weeegus/Prefixes`

- `src/paths.rs` : `prefixes_dir` vaut désormais `~/Weeegus/Prefixes` sous Linux (surcharge de test
  `WEEGUS_PREFIXES_DIR`). Les préfixes existants de `~/.local/share/Weeegus/prefixes` sont **déplacés
  automatiquement** (renommage) vers `~/Weeegus/Prefixes` au premier lancement (mode utilisateur).
- Placeholder de l'éditeur : `Exemple : ~/Weeegus/Prefixes/MonJeu` ; l'indication sous les boutons de
  préfixe affiche la racine réelle renvoyée par le backend (`prefixBase`).
- `launch.rs` (`default_prefix`, `resolve_prefix`, `prefix_action`) utilise automatiquement la nouvelle racine.

### 4. Notifications centrées sur la barre du haut

- `ui/src/renderer/index.html` : les deux pastilles Survival (`#survivalTopNotice`, `#survivalStatus`) sont
  déplacées de `.topbar-actions` (à droite) vers `.topbar-notices`.
- `layout.css` : `.topbar-notices` en position absolue, centrée horizontalement et verticalement dans la barre.
  Vérifié : topbar 0..1200 (centre 600), groupe de notifications 456..744 (centre 600), y 14..44 dans la barre.

### 5. Retrait d'un jeu sous Linux : trois choix explicites

- `src/handlers.rs` : nouveaux canaux IPC
  - `weegus:game:prefix` : préfixe effectif du jeu + existence ;
  - `weegus:game:remove-prefix` : supprime le préfixe (après contrôles de sécurité), retire le jeu de Weeegus,
    conserve les fichiers du jeu ;
  - `weegus:game:trash-and-delete-all` : supprime le préfixe, met le dossier du jeu à la **Corbeille** et retire
    le jeu de Weeegus.
  - `delete_prefix_safely()` : refuse liens symboliques, dossiers protégés (dossier personnel, données Weeegus,
    racine des préfixes, dossier du jeu pour l'option « préfixe » seule) et tout parent de ces dossiers.
- `ui/src/renderer/ui/confirmDialog.js` : support d'une liste de choix (`choices`) avec tons
  primary/warning/danger, clavier (Tab/Entrée/Échap) et focus initial.
- `ui/src/renderer/weegus-shim.js` (`removeWithOptions`) : sous Linux, dialogue « Comment retirer ce jeu ? »
  avec le dossier du jeu et le préfixe affichés, puis choix :
  1. **Enlever de Weeegus uniquement** (jeu + préfixe conservés) ;
  2. **Supprimer le Préfixe** (confirmation rappelant que le préfixe est supprimé et le jeu conservé) ;
  3. **Tout supprimer** (confirmation avec chemins : dossier du jeu → Corbeille, préfixe supprimé, retrait Weeegus).
  Windows conserve le dialogue existant à deux choix.
- Testé sur jeux factices : préfixe supprimé/jeu conservé, jeu + préfixe supprimés et retirés (dossier à la
  Corbeille), retrait simple avec fichiers conservés ; garde-fous vérifiés (jeu dans le dossier de données
  refusé).

### 6. Section « Manettes » / Steam Controller retirée sous Linux

- `app.js` `applyPlatformUiAdjustments()` : suppression des nœuds `[data-settings-nav="controllers"]` et
  `[data-settings-section="controllers"]` quand `window.weegus.platform === 'linux'` ; `openOptions` du pont
  Steam Input neutralisé sous Linux. Vérifié : 9 sections de paramètres au lieu de 10.

---

## 1. Fichiers modifiés depuis V0.5.2

- Rust : `Cargo.toml`, `src/lib.rs`, `src/paths.rs`, `src/media.rs`, `src/handlers.rs`, `src/sources.rs`,
  `src/providers.rs`, `build.rs` (nouveau contenu).
- Renderer : `ui/src/renderer/weegus-shim.js`, `ui/src/renderer/app.js`,
  `ui/src/renderer/ui/confirmDialog.js`, `ui/src/renderer/index.html`,
  `ui/src/renderer/styles/cards.css`, `ui/src/renderer/styles/artwork-style-styles.css`,
  `ui/src/renderer/styles/layout.css`.
- Docs / version : `README.md`, `docs/CONTINUITE_RUST_V0.5.3.md`, `docs/CONTINUITE_RUST_V0.5.2.md` (note),
  `version.json`, `.github/workflows/ci.yml`, `scripts/install-linux.sh`, `scripts/install-windows.ps1`,
  `scripts/build-release.sh`.

## 2. Vérifications V0.5.3

- `cargo test` : 14 réussis / 0 échec.
- Cache sources : 606,4 Mo → 22,4 Mo (25 Mo dossier complet), 0 image animée.
- Grille Steam 77 jeux : 54 i/s au premier affichage (maxGap 50 ms), 60 i/s au défilement et aux changements
  suivants ; réglages 60 i/s ; éditeur de jeu ~200 ms d'ouverture puis 60 i/s.
- Mémoire : accueil RSS 228+67+397 Mo (PSS 116+32+287) ; après grille 226+69+527 Mo (PSS 114+34+415) ;
  stable après 40 changements de catégorie (pas de fuite) ; jusqu'à ~1,1 Go RSS après ouverture de l'éditeur
  de jeu (allocations conservées par le moteur WebKit).
- Coins arrondis au survol incliné : capture X11 + styles calculés (`flat`, `clip-path inset round 16.92px`).
- Notifications Survival centrées : positions mesurées et capture d'écran.
- Retrait Linux : 3 parcours UI complets testés + fichiers vérifiés sur disque.
- Préfixe : racine `~/Weeegus/Prefixes`, placeholder mis à jour, migration automatique codée.

## 3. Limites et points à confirmer

- **Wayland souris réelle** : le survol incliné et le redimensionnement Wayland n'ont pas pu être simulés par
  outil (injection uinput refusée sans ACL) ; vérifiés sous X11 avec le même code JS/CSS.
- **Mémoire** : WebKitGTK reste multi-processus (Web + Network + UI). Plancher mesuré ~0,4–0,55 Go PSS /
  ~0,7–0,8 Go RSS ; Faugus (~50–80 Mo) est un launcher GTK natif sans moteur web, l'égaler est impossible ici.
- **Windows** : compilation non testée sur ce poste (workflow CI fourni) ; nouveaux canaux Linux sans effet Windows.
- **GStreamer** : greffons locaux `good` extraits du paquet Arch/CachyOS (voir V0.5.2) ; autres distributions :
  paquets système `good`/`bad`/`libav`.
- **Retro Hub**, Steam Input Bridge Windows, fournisseurs Windows natifs, AddApp/Lossless/Discord RPC : inchangés.

## 4. Livrables V0.5.3

- `dist/Weeegus_Rust_V0.5.3_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.3_Source.zip`
- `dist/Weeegus_Rust_V0.5.3_SHA256SUMS.txt`
