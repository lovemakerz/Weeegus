# Continuité — Weeegus Launcher édition Rust V0.5.9

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.9** (Linux + Windows). **Précédente version livrée** : V0.5.8.

---

## 0. Correctifs V0.5.9 (retour utilisateur après V0.5.8)

### 1. Clignotement restant de l’effet étoilé des cartes
- **Reproduction réelle** : au pointeur Wayland (souris virtuelle uinput), en forçant l’intensité Holo (`.72`)
  sur une carte Steam survolée, les captures `spectacle` montrent la moyenne de la carte alterner
  **49,28 ↔ 44,77** (30 captures, `std=2,07`) : le calque `.card-holo-sparkles` disparaissait complètement
  une image sur trois. Cause : le **GIF animé** `holo-sparkles.gif` placé dans le fond multi-calques blendé
  (`background-blend-mode: overlay`, `mix-blend-mode: color-dodge`) et filtré (`filter`) est démonté par le
  compositeur WebKitGTK 2.54.5 (Skia). Déplacer le GIF dans un pseudo-élément, même séparé, laissait encore
  des disparitions partielles ; un GIF ou WebP animé dans ce type de calque n’est pas fiable sous WebKitGTK.
- **Correctif** :
  - L’animation d’étoiles est maintenant composée de **deux images fixes** extraites du GIF d’origine
    (`ui/src/renderer/assets/holo-sparkles-stars.webp` = image 20, `holo-sparkles-stars-b.webp` = image 2,
    les phases les plus contrastées), placées dans **deux calques frères dédiés** `.card-holo-stars` et
    `.card-holo-stars-alt` (dans `gameCard.js`, après `.card-holo-sparkles`), avec `mix-blend-mode: color-dodge`.
  - Le scintillement est obtenu par **fondu croisé CSS** de l’opacité des deux calques
    (`@keyframes weegus-holo-stars-a/b`, 1,08 s, en sens inverse), à intensité pilotée par les variables Holo
    existantes (`--holo-intensity`, `--holo-foil-x/y`, `--holo-stars-gain`). Respect de `reduce-motion` et
    `prefers-reduced-motion` (opacité fixe en mode réduit).
  - Le GIF animé est retiré de `.card-holo-sparkles` (et supprimé des assets, il n’était utilisé que là) ;
    le fond `holo-overlay.webp` + dégradé reste inchangé dans `.card-holo-sparkles`.
  - Le thème `holo-collector` et le thème `holo-collector-adaptive` bénéficient tous deux du correctif.
- **Vérification après correctif** (même test, intensité forcée `.72`) : **30 captures, `50,29–50,35`,
  `std=0,02`** ; captures visuelles : bokeh + étoiles colorées conformes, plus aucune disparition de calque.
  En intensité normale : 30 captures `45,96–45,99`, `std=0,01`. Les images qui diffèrent entre deux instants
  montrent bien les étoiles qui scintillent (fondu croisé), pas un clignotement de calque.

### 2. Coins de fenêtre légèrement arrondis
- **Fenêtre native transparente** : `src/lib.rs` remplace `.background_color(...)` par `.transparent(true)`
  (la fenêtre reste sans décoration, redimensionnable, déplaçable par la barre de titre).
- **CSS** : nouveau fichier `ui/src/renderer/styles/window-frame.css` chargé en dernier :
  - `:root, html` en fond transparent ; `body` conserve le fond du thème mais est découpé par
    `border-radius: 12px` + `clip-path: inset(0 round 12px)` (et `overflow: hidden`) ;
  - en mode maximisé (`body.is-maximized`, déjà synchronisé par `weegus-shim.js`), les coins redeviennent
    carrés et le `clip-path` est retiré.
- **Vérifications** (capture écran complète sous KDE Wayland) : les coins du bureau apparaissent à travers
  l’arrondi de la fenêtre (vraie transparence) ; le backdrop pleine page des paramètres reste correctement
  découpé par les coins arrondis ; en maximisé la fenêtre occupe `2560×1400` avec coins carrés
  (`body.is-maximized`). Le rendu de la grille et des effets Holo n’est pas altéré.

### 3. Rendu aligné sur la fréquence de l’écran (120 Hz)
- **Trois verrous identifiés** sur WebKitGTK 2.54.5 / GTK 3 / Wayland / NVIDIA (RTX 3090, écran 2560×1440
  à 119,99 Hz) :
  1. la préférence WebKit `PreferPageRenderingUpdatesNear60FPS` (activée par défaut) plafonne
     `requestAnimationFrame` à ~60 i/s ;
  2. les pilotes NVIDIA refusent `drmWaitVBlank` (`EOPNOTSUPP`) : WebKitGTK 2.54.5 retombe alors sur un
     minuteur interne **fixé à 60 Hz** (corrigé en amont dans WebKit 2.55+, absent de 2.54.5/2.54.6) ;
  3. sur Wayland + OpenGL, l’horloge de frames GTK 3 reste bloquée à `FRAME_INTERVAL = 16667 µs` (60 Hz)
     faute de frame callbacks Wayland (correctif GTK en cours en amont, absent de GTK 3.24.52).
- **Correctifs** :
  - `src/lib.rs` : désactivation de `PreferPageRenderingUpdatesNear60FPS` via l’API WebKitFeature
    (symboles résolus dynamiquement, compatible WebKit < 2.42), puis réapplication forcée des réglages à la
    page (bascule temporaire sur un objet `WebKitSettings` neuf puis retour aux réglages modifiés, 1,1 s
    après création — `webkit_web_view_set_settings` ignorant le même objet). Désactivable avec
    `WEEGUS_KEEP_60FPS_CAP=1`.
  - **Correctif C embarqué** `native/weeegus_vblank.c`, compilé en `.so` par `build.rs`, intégré au binaire
    (`include_bytes!`), extrait dans le cache utilisateur (`~/.cache/weegus/native/libweeegus-vblank-<hash>.so`
    ou `$XDG_CACHE_HOME`) et préchargé par ré-exécution du binaire (`LD_PRELOAD`, marqueur
    `WEEGUS_VBLANK_PRELOADED=1`) :
    - `drmWaitVBlank` : laisse passer le vrai appel noyau s’il réussit (AMD/Intel) ; s’il échoue (NVIDIA),
      simule un vblank logiciel à la fréquence réelle de l’écran lue via GDK (`gdk_monitor_get_refresh_rate`),
      avec échéances absolues `clock_nanosleep` (119,99 Hz ici) ;
    - horloge de frames GTK 3 : un tick callback sur la WebView écrit l’intervalle réel (8334 µs) dans
      `GdkFrameTimings.refresh_interval` (champ privé repéré dynamiquement, offset 56 sur GTK 3.24 x86_64),
      ce qui débloque la présentation au-delà de 60 Hz ;
    - le préchargement est retiré de l’environnement des jeux et hooks lancés par Weeegus
      (`launch::scrub_child_environment`, `spawn_shell_hook`) pour ne jamais l’imposer aux jeux.
    - Désactivable avec `WEEGUS_DISABLE_VBLANK_SHIM=1` ; surcharge possible `WEEGUS_VBLANK_SHIM=/chemin.so`
      et `WEEGUS_VBLANK_HZ=120` (diagnostic).
- **Mesures** (binaire debug puis release, vue normale avec radio active, `raf_probe`) :
  - avant : **60,0 i/s** (`avg=16,67 ms`, `med=17,00 ms`, `p95=18,00 ms`) ;
  - après : **120,0 i/s** (`avg=8,34 ms`, `med=8,00 ms`, `p95=9,00 ms`).
  - Journaux de démarrage : `drmWaitVBlank indisponible : vblank logiciel à 119,99 Hz`,
    `horloge de frames GTK réglée à 119,99 Hz`, `plafond 60 i/s désactivé` puis `retiré de la page`.

### 4. Lancement de Run and Gun et des ports Quiver
- **Cause** : `scan_quiver` (`src/providers.rs`) choisissait le premier exécutable trouvé dans le dossier
  (ex. binaire brut `RunAndGun`, qui sort en code 2 sans argument) au lieu de suivre le manifeste
  `recomplauncher.json` du port (`start.program: ["Start.cmd", "Jouer.sh"]`). `Jouer.sh` fonctionne
  (`./Jouer.sh --test` : code 0, `game.log` valide).
- **Correctif** :
  - `quiver_recomp_start` lit `recomplauncher.json` : `start.program` (avec jokers `*`/`?`), choisit en
    priorité un programme natif existant sous Linux (et Windows sous Windows) dans l’ordre du manifeste,
    récupère `start.args` et les variables `start.env` résolubles (substitution `{install}`, les entrées
    `{input:…}` étant laissées au script du port).
  - Les arguments sont transmis via `launchArgs` et les variables d’environnement via `linux.launchArgs`
    (format `NOM="valeur"`). `split_args` gère désormais les guillemets au milieu d’un jeton
    (`NX_DATA_ROOT="/mnt/SSD JEUX & VR/..."`), nécessaire pour les chemins avec espaces.
- **Vérification sur les données réelles (scan Quiver, 18 jeux)** :
  - Run and Gun → `Jouer.sh` (`native`) ; Run and Gun 2 → `Jouer.sh` ;
  - Donkey Kong Bananza → `play.sh` ; Ultimate Mortal Kombat 3 → `triunit` ;
  - Dragon Ball Z → `DBZLegends` ; Super Mario 3D World → `Super3D` avec `args="--play"` et
    `NX_DATA_ROOT=…/Super3D/data` ; Enter the Matrix → `EnterTheMatrix.exe` avec `--no-launcher` (exe/UMU) ;
  - test unitaire ajouté (`quiver_recomp_manifest_resolves_program_args_and_env`).

### 5. Erreurs « Lancement impossible » après fermeture d’un jeu
- **Vraies erreurs affichées** : le backend Rust rejette ses échecs sous forme de **chaîne** ; le renderer
  lisait `error.message` (indéfini) et affichait le générique « Lancement impossible. ». `gameActions.launch`
  et `sourceRail.launchSourceGame` lisent maintenant la chaîne (ou `error.message`) et affichent le motif réel
  (ex. « Cible introuvable… »). Vérifié : rejets Tauri renvoyés en chaîne (`"Jeu introuvable."`,
  `"Jeu détecté introuvable. Actualisez les sources."`).
- **« Jeu introuvable » sur cartes de sources** : `sourceRail.getDisplayGame` ne consultait que le cache
  `displayGames`, vidé à chaque recomposition de liste (accueil, recherche, page launcher) ; une carte déjà
  rendue retombait alors sur `weegus:game:launch` avec un identifiant `detected:…` inconnu de la bibliothèque.
  Un repli recherche désormais l’élément dans `scan.games` par identifiant d’affichage et le normalise à la
  demande. `launchSourceGame` vérifie aussi que le jeu bibliothèque lié existe encore avant de lancer par id.
- **Verrou anti-double-clic de 8 s** : `WeeegusLaunchGuard.releaseAll()` libère tous les verrous et retire
  `is-launching` dès que le mode jeu redescend (fin de session, y compris fermeture rapide d’un jeu ou échec de
  lancement) ; les erreurs de lancement libèrent aussi le verrou de la carte concernée pour permettre un
  nouvel essai immédiat.

## 1. Fichiers modifiés depuis V0.5.8

- Rust : `src/lib.rs` (fenêtre transparente, WebKitFeature, ré-exécution + extraction du correctif vblank),
  `src/providers.rs` (manifeste recomplauncher Quiver + test), `src/launch.rs` (`split_args` avec guillemets
  internes, `scrub_child_environment`, nettoyage env des jeux), `src/handlers.rs` (nettoyage env hook shell),
  `build.rs` (compilation du correctif C), `native/weeegus_vblank.c` (nouveau), `Cargo.toml`, `Cargo.lock`.
- Renderer : `ui/src/renderer/styles/cards.css` (calques étoiles + fondu croisé, retrait GIF),
  `ui/src/renderer/styles/window-frame.css` (nouveau), `ui/src/renderer/ui/gameCard.js` (calques
  `.card-holo-stars`), `ui/src/renderer/ui/launchGuard.js` (`releaseAll`), `ui/src/renderer/ui/gameGrid.js`
  (libération en fin de session), `ui/src/renderer/ui/gameActions.js` et `ui/src/renderer/ui/sourceRail.js`
  (messages d’erreur réels, verrou, repli `getDisplayGame`), `ui/src/renderer/index.html` (lien CSS),
  assets `holo-sparkles-stars.webp`, `holo-sparkles-stars-b.webp` (GIF retiré).
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.9.md`, notes V0.5.4/V0.5.6/V0.5.7,
  `version.json`, `Cargo.toml`, `tauri.conf.json`, `scripts/build-release.sh`, `scripts/install-linux.sh`,
  `scripts/install-windows.ps1`, `scripts/uninstall-linux.sh`.

## 2. Vérifications V0.5.9

- `cargo test` : **15 réussis / 0 échec** (dont le nouveau test manifeste Quiver et le test de découpage
  d’arguments avec guillemets internes).
- Clignotement étoilé : 30 captures avant/après à intensité forcée `.72` (std `2,07 → 0,02`), 30 captures en
  intensité normale (std `0,01`), captures visuelles conformes (bokeh + étoiles colorées).
- 120 Hz : `requestAnimationFrame` mesuré à **120,0 i/s** (avant 60,0 i/s) sur binaire debug puis release ;
  journaux du correctif présents ; `WEEGUS_DISABLE_VBLANK_SHIM=1` non requis par défaut.
- Coins arrondis : capture écran complète (transparence réelle des coins), capture modale paramètres ouverte
  (backdrop découpé), test maximisé `2560×1400` (`is-maximized`, coins carrés).
- Quiver : scan réel 18 jeux, cibles et arguments conformes au manifeste (Run and Gun → `Jouer.sh`,
  DKB → `play.sh`, etc.) ; test unitaire.
- Erreurs de lancement : rejets Tauri vérifiés de type chaîne ; `WeeegusLaunchGuard.releaseAll` exposé.
- **Non testés ici** : build Windows (pas de chaîne de compilation Windows sur ce poste ; workflow CI fourni) ;
  lancement réel du jeu Run and Gun depuis l’interface (le script `Jouer.sh --test` a été vérifié
  séparément, le scan fournit désormais la bonne cible) ; scénario de clic complet « fermer puis relancer le
  même jeu » (corrigé par libération des verrous + repli d’identification, vérifié par lecture et tests des
  messages backend) ; transparence de la fenêtre sous Windows ; écrans multiples de fréquences différentes
  (le correctif utilise la fréquence de l’écran principal).

## 3. Livrables V0.5.9

- `dist/Weeegus_Rust_V0.5.9_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.9_Source.zip`
- `dist/Weeegus_Rust_V0.5.9_SHA256SUMS.txt`
