# Continuité — Weeegus Launcher édition Rust V0.5.1

> Note : cette note décrit la V0.5.1. La version courante est la **V0.5.2** (voir `CONTINUITE_RUST_V0.5.2.md`).

**Date** : 27 décembre 2026 — LoVeMaKeRz
**Base de référence** : Weeegus Launcher Windows **V0.4.295** (référence stable gelée, SHA-256 de l'archive source
`86e9e8922a471c6c9c20ad564854455627ae49c1ade55ef13d5910978dc4ff7a`, vérifiée avant travail).
**Branche** : portage Rust natif **V0.5.1** (Linux + Windows). Numéro volontairement distinct de la série
Windows `0.4.x` : aucun numéro de release existant n'est réutilisé. La correspondance fonctionnelle avec
V0.4.295 est explicite ci-dessous. La branche Retro Hub V0.4.305 n'est pas incluse (demande explicite de
l'utilisateur : « secondaire, plus tard »).

## 0. Correctif V0.5.1
- **Symptôme** : clic sur « Parcourir » (tutoriel de départ / éditeur de jeu) → l'application fige puis plante.
- **Cause** : le dialogue de fichiers `rfd` (backend GTK synchrone) était exécuté sur le thread principal et bloquait la boucle GTK/WebKitGTK pendant l'ouverture du dialogue.
- **Correction** : `src/dialogs.rs` utilise désormais un `GtkFileChooserDialog` **asynchrone** (signal `response`, dialogue non bloquant, parent de la fenêtre principale, filtres, dossiers de départ, confirmation d'écrasement). Chemin Windows inchangé (rfd natif).
- **Vérifié** : clic sur « Parcourir » → dialogue GTK visible, application réactive pendant l'ouverture, sélection d'un fichier → cible et titre remplis automatiquement dans l'éditeur ; sélection de dossier pour le préfixe Linux OK ; allers-retours stables sans plantage.

## 1. Décision d'architecture

- **Interface** : renderer HTML/CSS/JS d'origine V0.4.295 **conservé à l'identique** (design, animations,
  effets, 14 langues, accessibilité). Toute réécriture du renderer en Rust aurait fait perdre le rendu exact.
- **Moteur** : réécrit intégralement en **Rust** avec **Tauri 2** (WebKitGTK 4.1 sous Linux, WebView2 sous
  Windows). Aucun code Node/Electron n'est utilisé à l'exécution.
- **Pont** : `ui/src/renderer/weegus-shim.js` expose `window.weegus` (même contrat que l'ancien preload) au-dessus
  d'un canal IPC unique (`weegus_ipc`) et des événements Tauri. Le shim gère aussi : glisser-déposer Tauri →
  événements DOM, déplacement de fenêtre sans cadre (`start_dragging`), dialogues de confirmation/saisie
  (remplacement des `window.confirm/prompt`), retrait des jeux avec double confirmation.
- **Médias locaux** : protocole `weegus-media://` (Linux) / `http://weegus-media.localhost/local/…` (Windows),
  restreint aux dossiers `artworks/` et `cache/`, extensions autorisées uniquement.
- **Radio** : proxy HTTP local en flux (`127.0.0.1:<port aléatoire>/radio/<token>?k=<secret>`) : direct, HLS
  (manifeste m3u8 réécrit), playlists M3U/PLS, métadonnées, validation des URL (HTTP/HTTPS uniquement, hôtes
  privés refusés). `Range` transmis (testé : HTTP 206 `audio/mpeg`).
- **Stockage** : Linux `~/.local/share/Weeegus/` (XDG_DATA_HOME), Windows `%LOCALAPPDATA%\Weeegus\`, mode
  portable via `--portable` ou `WEEGUS_PORTABLE_ROOT`. `package.json`/Node ne sont plus nécessaires.

## 2. Fonctionnalités portées (état vérifié)

### Données et réglages (testé unitairement)
- Schéma **v6**, migrations 0→6, sauvegarde pré-migration dans `backups/migrations/`.
- `settingsSchema.js` : valeurs par défaut, normalisations (général, apparence, catégories, sources, artworks,
  accessibilité, survie, Easter Eggs, presets personnalisés + `buildPresetCustomization`), fusion de patchs
  (remplacement des couleurs de catégories), **reset unique 0.4.257**.
- Champs inconnus conservés (ex. `dialogs.lastGameDirectory`), écritures atomiques + `.previous`.
- Chemins portables : stockage relatif dans `launcher_data.json`, résolution à la lecture.
- CRUD jeux/catégories, favoris, récents, radio, état UI des sources, nettoyage des artworks orphelins.
- Survival : règles (`survivalRules.js`), état signé HMAC-SHA256, protection des actions, événements,
  découvertes Easter Eggs, score Weeegus Game.

### Sauvegarde (testé unitairement et en smoke)
- **Nouveau format 3 : ZIP/ZIP64 en flux** — écrit chaque fichier en streaming (jamais chargé en mémoire),
  manifeste JSON versionné, SHA-256 par fichier, entrées non déclarées/doublons/chemins interdits/liens
  symboliques refusés, limites de taille, vérification SHA-256 à l'import, staging, sauvegarde automatique
  ZIP avant import, échange de dossiers avec rollback.
- Import des anciennes sauvegardes **JSON v1/v2** (Base64) conservé. Correction de l'incident
  `RangeError: Invalid string length` documenté dans `03_Documentation/05_INCIDENT_SAUVEGARDE_RANGEERROR.md`.
- Testé : aller-retour export/import (jeu + cover + radio), rejet d'archive corrompue sans perte, import
  d'un document JSON v2. Test de très gros volume (fichier > 384 Mio) non exécuté ici (le flux disque évite
  par construction la limite de chaîne JS).

### Artworks et médias (testé unitairement et en smoke réel)
- Copie versionnée dans `artworks/<jeu>/`, jamais d'écrasement.
- Préparation locale, conversion ICO→PNG (PNG embarqué), extraction d'icônes `.exe` (ressources PE
  RT_GROUP_ICON/RT_ICON) et `.ico` → composition 600×900, aperçu data-URL, signatures de médias.
- **Moteur covers animées V3** : détection binaire, index SHA-256, cache `cache/animated-covers-v3/<2>/<hash>/`
  (poster WebP 720px + WebM VP9 480px/24 fps via ffmpeg), révisions 3/2/2, reprise/cache, progression,
  suspension en mode jeu, purge. Testé avec ffmpeg réel (génération d'un WebM de test).
- **SteamGridDB** : endpoints réels, clé par défaut d'origine, recherche autocomplete + mapping Steam Store,
  scoring Levenshtein/tokens, choix ambigu (`needsChoice`/`candidates`), 5 familles, priorité covers animées
  (requêtes animées puis repli statique), validations binaires/dimensions, rotation `assetOffset`, browse
  paginé, scraping en lot par boutique (`sources:scrape-media`), annulation. Smoke réel Hollow Knight OK.
- **Non repris** : repli « artworks Steam officiels » (Steam CDN), cas SVG avancés.

### Sources
- **Steam** : racines Linux/Windows, `libraryfolders.vdf`, `appmanifest_*.acf`, exclusions (228980,
  redistribuables, Proton, Steam Linux Runtime), copie des jaquettes locales `appcache/librarycache`.
  Smoke réel : 73 jeux détectés, covers copiées.
- **Heroic** : `legendary/installed.json` (Epic), `gog_store`/`gogdlConfig` (GOG + `goggame-*.info`),
  `nile_config` (Amazon), lancement `heroic://launch?...`. Smoke réel : 2 jeux Epic.
- **RecompLauncher** : détection portable/classique, `library.json`, catalogue local (`pc-catalog.json`,
  `my-recomps.json`), lancement `--play <id>`, titre réel.
- Cache `cache/source-discovery.json` v3 avec `decorateScan` (title/originalTitle, inLibrary, hidden,
  sourceFavorite, libraryGameId…), favoris/masquage/alias dans `data.sourceUi`, ajout à la bibliothèque,
  `ensure-covers`, `media-stores`, `delete-media`.
- **Non repris** : fournisseurs Windows natifs (Epic/GOG/Amazon hors Heroic, EA, Ubisoft, Xbox, Battle.net,
  Rockstar, Riot, itch) ; tuiles « Découvrir ce launcher » conservées.

### Lancement Linux (parité Faugus — testé unitairement + smoke natif)
- Moteurs : Auto, UMU-Launcher (`umu-run`), Proton direct (`python3 <proton>/proton run`), Wine, Linux natif,
  Steam. Détection des builds Proton (Steam utilisateur/Flatpak/système, `steamapps/common`, Heroic, Lutris,
  `/usr/share/steam/compatibilitytools.d`), dédoublonnage, choix par jeu.
- Préfixe par jeu (`<données>/prefixes/<id>`) ou personnalisé, `WINEPREFIX`/`STEAM_COMPAT_DATA_PATH`.
- Variables `GAMEID`, `PROTONPATH`, `PROTON_PREFER_SDL`, `PROTON_ENABLE_WAYLAND`, `PROTON_USE_WOW64`,
  `PROTON_USE_OPTISCALER`, `PROTON_LOG`/`UMU_LOG`/`PROTON_LOG_DIR`, sélection GPU (DRI_PRIME / MESA_VK_DEVICE_SELECT /
  Prime NVIDIA), wrappers `gamemoderun`, `mangohud`, `systemd-inhibit` (No Sleep), anciens `%command%` et
  variables d'environnement dans « Arguments de lancement ».
- Hooks pré/post-lancement (testés : fichiers écrits), journaux de lancement, PID, temps de jeu cumulé,
  récents, mode jeu covers animées, événements radio (testés), réduction/fermeture de Weeegus après lancement.
- Outils de préfixe : initialiser (wineboot via UMU ou Wine), winecfg, winetricks (verbes), ouvrir, supprimer.
- **Non repris** : AddApp, Lossless Scaling, Discord RPC effectif, cloud saves, téléchargement auto des
  builds Proton (détection uniquement), préfixe par défaut global paramétrable dans l'UI.

### Lancement Windows
- Code écrit (`build_windows_spec`, `runAsAdmin` via PowerShell, `cmd /c`, cibles Windows Store, `.lnk`/`.url`
  via ouverture Shell, repli `open`), démarrage automatique via registre `HKCU\...\Run`. **Compilation et
  exécution Windows non testées sur ce poste** (pas de chaîne Windows) ; workflow GitHub Actions fourni.

### Radio, raccourcis Steam, mises à jour
- Radio : `resolve`/`test`/`metadata` réels (testé : Radio Paradise `audio/mpeg`, test `ok`), proxy local.
- Raccourcis Steam : `shortcuts.vdf` binaire (parse/write, types 0/1/2/8), comptes `userdata/*`,
  PersonaName, artworks grid, sauvegarde `.weegus-bak`, vérification avant écriture. Testé unitairement ;
  pas d'écriture sur le vrai compte Steam de l'utilisateur pendant les tests.
- Mises à jour : canal stable/beta persisté, vérification de manifeste, téléchargement HTTPS avec SHA-256 et
  progression, refus si canal/format incompatible. Installation automatique : Windows si `updater.exe` présent ;
  Linux non activée (paquet vérifié déposé dans `cache/update/`).

### Ce qui n'est pas dans cette version
- **Retro Hub V0.4.305** (interface, catalogues, import ROM, émulateurs, BIOS) : chantier suivant.
- **Steam Input Bridge** : statut « non pris en charge » (le reste de la section Manettes est intact).
- **Steam officiel artwork fallback**, **gros test > 512 Mio**, **Windows réel** : à valider.

## 3. Environnement et dépendances

- Rust 1.100.1 / Cargo (CachyOS), Tauri 2.13.1, WebKitGTK 2.54.5.
- Crates principaux : tauri, serde_json (preserve_order), reqwest (rustls), axum, tokio, zip, image,
  ffmpeg (externe), rfd (dialogues), trash, open, walkdir, regex, sha2/hmac, crc32fast.
- Vérifié sur ce poste : `cargo test` = 14 réussis / 0 échec ; `cargo build --release` OK ; smokes réels
  décrits au README §6 (liste précise des canaux testés).
- Non testé : build Windows, `gst-plugins-good` absent (vidéo WebM/audio WebKitGTK), vrais lancements
  Proton/UMU d'un exe de jeu, écriture réelle `shortcuts.vdf` d'un compte Steam.

## 4. Prochaines étapes recommandées

1. Tester sur Windows via le workflow CI (ou un PC Windows) : compilation, lancement, fournisseurs, runAsAdmin.
2. Valider un lancement réel d'un jeu Windows via UMU (préfixe, Proton-CachyOS) et d'un jeu Steam/Heroic.
3. Ajouter les options globales (dossier de préfixes par défaut, gestionnaire Proton/téléchargement) et
   les options Faugus restantes si souhaité (AddApp, Lossless, Discord RPC).
4. Reprendre **Retro Hub** (V0.4.305) dans cette base Rust (catalogues, profils, import, émulateurs, BIOS).
5. Installer `gst-plugins-good` (ou l'équivalent) pour la lecture animée et le son dans la WebView.

## 5. Fichiers de livraison

- `Weeegus_Rust_V0.5.1_Source.zip` : sources complètes (backend Rust, renderer, tests, scripts, docs).
- `Weeegus_Rust_V0.5.1_Linux_x86_64.tar.gz` : binaire release + script d'installation + icônes + README.
- Empreintes SHA-256 fournies séparément (`.sha256`).
