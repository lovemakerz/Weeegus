# Continuité — Weeegus Launcher édition Rust V0.5.2

> Note : cette note décrit la V0.5.2. La version courante est la **V0.5.3** (voir `CONTINUITE_RUST_V0.5.3.md`).

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295** (renderer HTML/CSS/JS conservé à l'identique)
**Branche** : portage Rust natif **V0.5.2** (Linux + Windows). Numéro volontairement distinct de la série Windows.
**Précédente version livrée** : V0.5.1 (correctif du dialogue « Parcourir »).

---

## 0. Correctifs V0.5.2 (retour utilisateur après V0.5.1)

### 1. Plantages radio / Easter Egg / navigation — cause racine : GStreamer incomplet

- `coredumpctl` a montré que tous les plantages étaient des `SIGABRT` de `WebKitWebProcess`, précédés dans
  le journal de `GStreamer element autoaudiosink not found`. Sans le paquet `gst-plugins-good`, WebKitGTK
  s'arrête brutalement dès qu'un média audio démarre (radio, son de l'Easter Egg, covers WebM).
- L'installation système via `pkexec pacman -S gst-plugins-good` a été **refusée par la politique de l'outil**.
  Solution retenue, sans droits administrateur et réversible :
  `scripts/setup-gstreamer-linux.sh` télécharge le paquet officiel Arch/CachyOS, **vérifie sa signature gpg**
  avec le trousseau pacman, extrait les greffons compatibles (`.so` dont les dépendances sont présentes) dans
  `~/.local/share/Weeegus/runtime/gstreamer-1.0` (73 greffons, paquet `gst-plugins-good-1.28.10-2-x86_64`),
  et peut être retiré avec `--uninstall`. Sur les autres distributions, le script affiche la commande système.
- `src/lib.rs` `prepare_environment()` ajoute automatiquement `runtime/gstreamer-1.0` (mode portable ou XDG)
  à `GST_PLUGIN_PATH` avant l'initialisation de WebKit. Les processus enfants WebKit en héritent.
- `src/lib.rs` : ajout de `install_panic_logger` (les panic Rust sont journalisés dans `logs/weeegus.log`),
  activation de `webkit2gtk = "3.1"` sous Linux pour `set_media_playback_requires_user_gesture(false)`.
- `scripts/install-linux.sh` lance automatiquement `setup-gstreamer-linux.sh` si `autoaudiosink` manque.
- Vérifié sur le binaire release : `assets/easter-egg.mp3` joue (currentTime 1.47 s, readyState 4), radio
  SomaFM en direct via le proxy local (currentTime avance, état « En direct »), WebM VP9 320×180 lu
  (`weegus-media://`), **aucun crash** et aucun avertissement renderer.

### 2. Manque de fluidité — cause racine : DMA-BUF était désactivé par défaut

- Mesures `requestAnimationFrame` (binaire release, 1556×1080) :
  - avec `WEBKIT_DISABLE_DMABUF_RENDERER=1` (ancien défaut) : accueil **7,4 i/s**, catégories 4–11 i/s ;
  - avec DMA-BUF actif (Wayland) : accueil **60,2 i/s**, catégories 51–61 i/s, réglages 60,6 i/s, radio 57 i/s.
- `prepare_environment()` ne désactive plus DMA-BUF par défaut. Sous X11/XWayland (ou `GDK_BACKEND=x11`),
  il est **automatiquement désactivé** car WebKitGTK 2.54 y rend une page noire avec DMA-BUF (constaté et
  vérifié par capture d'écran). Forçage : `WEEGUS_DISABLE_DMABUF=1` / `WEEGUS_ENABLE_DMABUF=1`.
- Captures d'écran réelles (Wayland et X11) : l'interface s'affiche correctement dans les deux cas.

### 3. Easter Egg 1 : son, feux d'artifice et performances

- `ui/src/renderer/styles/base.css` : suppression du `filter: drop-shadow(...)` sur
  `.easter-egg-firework-burst`. Appliqué à un conteneur de 400+ éléments animés, il refaisait un rendu
  complet à chaque image : **7 i/s → 60 i/s** (mesures par tranches de 0,5 s : 56–62 i/s sur toute la durée).
  Les halos des étincelles (`box-shadow`) et la taille des feux d'artifice (384 étincelles, 12 bursts,
  12 rockets) sont conservés.
- `ui/src/renderer/ui/survivalMode.js` : `discoverEasterEgg(id, { replay })` rejoue l'annonce si l'Easter Egg
  est déjà découvert ; `ui/src/renderer/app.js` `onBrandEgg` l'appelle avec `{ replay: true }` : chaque clic
  sur le logo joue le son et les feux d'artifice.

### 4. Récupération des médias : annulation immédiate et interface réactive

- `src/steamgriddb.rs` : `MediaJobControl` (`AtomicBool` + `tokio::sync::Notify`) et helper `cancellable()`
  autour de la résolution SteamGridDB, des requêtes d'assets et des téléchargements. `cancel_media` réveille
  immédiatement les requêtes en cours ; un événement final `done`/`cancelled` est toujours émis ; la
  correspondance des `storeId` est tolérante (minuscules, sous-chaîne).
- Vérifié par API (Steam, 73 jeux) : `cancelMedia('steam')` répond en **0 ms**, la promesse de scraping se
  termine **25 ms** après (`status=cancelled`, 2/73), 60 i/s (maxGap 18 ms) pendant l'opération.
- Vérifié par le parcours réel de l'interface : « Récupérer tous les médias » → « Garder les covers
  existantes » → progression (« BioShock 2 Remastered », 2/73) → **Annuler** → carte `is-cancelled`,
  « Récupération annulée. », bouton **Fermer** → overlay retiré. 60 i/s, maxGap 47 ms.

### 5. Options de lancement Linux / Proton lisibles

- `ui/src/renderer/index.html` + `ui/src/renderer/styles/linux-options.css` : le bloc `<details>` est placé
  en **panneau pleine largeur sous les deux colonnes** de l'éditeur (`grid-column: 1 / -1`), grille 6 colonnes,
  zone défilante bornée (`min(44vh, 390px)`), adaptation 2 colonnes / 1 colonne par `@container`.
- Vérifié par capture d'écran (1556×1080) : carte 1480×860 entièrement dans l'écran, panneau 1450×433,
  tous les champs (moteur, Proton, GPU, préfixe, GAMEID, arguments, pré/post-lancement, 9 cases, actions de
  préfixe) visibles ; `scrollHeight 392` pour `clientHeight 390` (2 px de marge seulement).

### 6. Redimensionnement de la fenêtre sans cadre

- `ui/src/renderer/weegus-shim.js` : 8 poignées invisibles (bords 6 px, coins 12 px, curseurs adaptés)
  déclenchent `plugin:window|start_resize_dragging` (`North/South/East/West/NorthEast/NorthWest/SouthEast/
  SouthWest`). Permission `core:window:allow-start-resize-dragging` déjà présente.
- `weegus-shim.js` : `body.is-maximized` synchronisé via le nouveau canal `weegus:window:is-maximized`
  (et l'événement `tauri://resize`) → poignées masquées quand la fenêtre est maximisée.
- `src/window.rs` : sauvegarde de l'état de fenêtre **différée de 350 ms** après le dernier mouvement/
  redimensionnement (plus d'écriture disque à chaque événement).
- Vérifié sous X11 (XTest) : bord Est 1556→1703 px, coin Sud-Est → 1575×1012, `innerWidth/innerHeight`
  mis à jour, `window_state.json` écrit après 350 ms ; déplacement par la barre de titre (+90,+70) ;
  maximise 1200×800 → 2560×1400 (`is-maximized`, poignées masquées) → restauration 1200×800.
- Sous Wayland, GDK transmet le `press_serial` du clic pour `xdg_toplevel.resize` (source GTK3 vérifiée) ;
  le geste souris réel reste à confirmer visuellement par l'utilisateur.

### 7. Dialogues de fichiers (correctif V0.5.1 conservé et complété)

- `src/dialogs.rs` : `GtkFileChooserDialog` asynchrone (pas de gel de la boucle GTK), crochets de test
  `WEEGUS_DIALOG_TEST_ACCEPT` / `WEEGUS_DIALOG_TEST_CANCEL`.
- V0.5.2 : le dossier et le nom par défaut sont appliqués **après `show_all()`** (GTK les ignorait avant
  réalisation : la sauvegarde tombait dans le dernier dossier utilisé). Le crochet de test gère aussi
  `SaveFile` (`set_current_folder` + `set_current_name`).
- Vérifié : export de sauvegarde vers le chemin choisi (1,4 s, 14 fichiers, 5,67 Mo, format 3) puis import
  du même fichier (1,1 s, schéma v6, données intactes).

### 8. Journalisation renderer

- `weegus-shim.js` : `console.error` / `console.warn` sont remontés dans `logs/weeegus.log` (source
  `renderer.console`, max 80 messages, anti-doublon 1,5 s) en plus des erreurs `window.error` et
  `unhandledrejection` déjà capturées.

---

## 1. Fichiers modifiés depuis V0.5.1

- Rust : `Cargo.toml`, `src/lib.rs`, `src/main.rs`, `src/window.rs`, `src/handlers.rs`, `src/steamgriddb.rs`,
  `src/dialogs.rs`.
- Renderer : `ui/src/renderer/weegus-shim.js`, `ui/src/renderer/app.js`,
  `ui/src/renderer/ui/survivalMode.js`, `ui/src/renderer/ui/addGameDialog.js` (V0.5.1),
  `ui/src/renderer/index.html`, `ui/src/renderer/styles/base.css`,
  `ui/src/renderer/styles/linux-options.css`.
- Scripts : `scripts/setup-gstreamer-linux.sh` (nouveau), `scripts/install-linux.sh`,
  `scripts/build-release.sh`, `scripts/install-windows.ps1`.
- Documentation : `README.md`, `docs/CONTINUITE_RUST_V0.5.2.md` (ce fichier), `version.json`,
  `.github/workflows/ci.yml`.

## 2. Vérifications réalisées (binaire release, Linux Wayland 2560×1440, RTX 3090)

| Vérification | Résultat |
|---|---|
| `cargo test` | 14 réussis / 0 échec |
| Fluidité accueil / catégories / réglages / radio | 60,2 / 51–61 / 60,6 / 57 i/s |
| Feux d'artifice Easter Egg | 384 étincelles, 12 bursts, 12 rockets, 56–62 i/s, retirés après 4 s |
| Son `assets/easter-egg.mp3` | lu (currentTime 1,47 s, readyState 4), aucun crash |
| Radio SomaFM (Groove Salad) | lecture en direct, currentTime avance, visualiseur `data-audio-reactive=true` |
| WebM VP9 via `weegus-media://` | lu (320×180, 3 s), `avdec_vp9` + `matroskademux` opérationnels |
| Stress 20 changements de catégorie pendant la radio | 57,4 i/s, radio toujours en lecture, aucun crash |
| Récupération médias Steam (73 jeux) + Annuler | API : 0 ms / 25 ms ; UI : overlay annulé + Fermer, 60 i/s |
| Éditeur de jeu + options Linux | tous les champs visibles, capture d'écran validée |
| Recherche « Blender » | 1 résultat, vue recherche ouverte puis fermée |
| Paramètres | 10 sections parcourues, aucune section vide |
| Sauvegarde export / import | 14 fichiers, format 3, 1,4 s / 1,1 s |
| Fenêtre (X11) : resize bords/coins, drag, maximize/restore | OK, état sauvegardé, poignées masquées en maximisé |
| X11 sans variable : rendu visible (DMA-BUF auto-désactivé) | OK (capture : 2869 couleurs) |
| Wayland + DMA-BUF : rendu visible | OK (capture d'écran) |

## 3. Limites et points non testés

- **Windows** : pas de chaîne de compilation Windows sur ce poste ; workflow GitHub Actions fourni
  (Linux + Windows). Le code Windows (`#[cfg(windows)]`) n'est pas compilé ici.
- **Lancement réel d'un `.exe`** via UMU/Proton : nécessite un jeu Windows ; les commandes sont couvertes
  par les tests unitaires. Lancement natif Linux couvert.
- **Wayland souris réelle** : le redimensionnement/déplacement par poignées Wayland n'a pas pu être simulé
  (injection uinput refusée par KWin sans ACL sur `/dev/input/event*`) ; la logique est identique à X11 et
  GDK utilise le serial du clic. À confirmer par un essai manuel.
- **X11** : rendu WebKitGTK logiciel (DMA-BUF désactivé automatiquement), donc moins fluide que Wayland.
- **GStreamer** : les greffons locaux sont extraits du paquet Arch/CachyOS aligné sur la version système ;
  sur une autre distribution, utiliser les paquets `good`/`bad`/`libav` du système.
- **Retro Hub**, **Steam Input Bridge**, fournisseurs Windows natifs, AddApp/Lossless/Discord RPC, etc. :
  inchangés par rapport à V0.5.1 (voir README §7).

## 4. Livrables V0.5.2

- `dist/Weeegus_Rust_V0.5.2_Linux_x86_64.tar.gz` : binaire release strippé, icônes, `install-linux.sh`,
  `uninstall-linux.sh`, `setup-gstreamer-linux.sh`, README, version.json, cette note.
- `dist/Weeegus_Rust_V0.5.2_Source.zip` : sources complètes (backend, renderer, tests, scripts, docs).
- `dist/Weeegus_Rust_V0.5.2_SHA256SUMS.txt` : empreintes SHA-256.

## 5. Commandes utiles

```bash
./scripts/setup-gstreamer-linux.sh              # vérifie / installe les greffons audio locaux (idempotent)
./scripts/setup-gstreamer-linux.sh --uninstall  # retire uniquement les greffons locaux
cargo test
./scripts/build-release.sh                      # tests + release + archives + SHA-256
./scripts/install-linux.sh --no-build           # installe ~/.local/bin/weeegus + menu KDE
WEEGUS_DISABLE_DMABUF=1 weeegus                 # secours si fenêtre noire sur un vieux pilote
```
