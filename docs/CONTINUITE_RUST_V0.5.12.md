# Continuité — Weeegus Launcher édition Rust V0.5.12

**Date** : 28 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.12** (Linux + Windows). **Précédente version livrée** : V0.5.11.

---

## 0. Correctifs V0.5.12 (retours utilisateur après V0.5.11)

### 1. Détection du nom d’un jeu glissé-déposé (Anno Mutationem, jeux Unreal Engine…)

- **Retour utilisateur** : « J’ai glissé un jeu dans Weeegus et il n’a pas détecté le nom du jeu
  correctement. Normalement […] pour le jeu Anno Mutationem, l’exe s’appelle anno.exe […] il y a une
  vérification du chemin récursif […] il regarde le nom de dossier ou même si c’est un jeu Unreal Engine
  détecte qu’il est dans des sous-répertoires et remonte jusqu’au dossier du jeu […] prend le bon nom et
  fait une recherche. »
- **Cause** : le portage Rust de `inspect_launch_file` se contentait du nom de l’exécutable
  (`pretty_title_from_path`, ex. `anno.exe` → « Anno ») et n’ajoutait que le dossier parent immédiat comme
  second candidat. Les algorithmes de la référence V0.4.295 (`steamGridDbScraper.js` :
  `initialGameNameFromPath`, `gameFolderCandidatesFromPath`, `shouldPreferFolderName`,
  `artworkSearchCandidates`…) n’avaient pas été portés.
- **Correctif** : portage fidèle dans `src/steamgriddb.rs` des fonctions de la référence :
  - `split_compact_game_words` : découpe `AnnoMutationem` → `Anno Mutationem`, `Win64` → `Win 64`,
    `1000Days` → `1000 Days`, sans casser les ordinaux (`20th`, `1st`, `2nd`, `3rd`) ;
  - `clean_game_display_name` en deux passes (suffixes techniques `win64`, `shipping`, `launcher`,
    `binary`, `dx11`, `vulkan`, `game`, `client`… retirés avant **et** après découpage) ;
  - `clean_trusted_display_name`, `clean_artwork_query_name`, `normalize_game_name` (diacritiques,
    ponctuation, mots techniques), `name_compare_key`, `name_tokens`, `names_look_concordant`,
    `display_name_quality`, `is_weak_exe_game_name` (noms génériques : `game`, `launcher`, `start`,
    `ue4game`, `installer`…), `should_prefer_folder_name` ;
  - `game_folder_candidates_from_path` : remonte jusqu’à **8 dossiers parents**, ignore les dossiers
    techniques (`bin`, `binaries`, `win64`, `win32`, `shipping`, `content`, `engine`, `plugins`,
    `windowsnoeditor`, `steamapps`, `common`, `goggames`, `epicgames`…) ainsi que les racines système
    Linux (`mnt`, `home`, `media`, `opt`, `usr`…) et le nom d’utilisateur, puis classe les dossiers par
    score (profondeur, espaces, tirets, chiffres romains, qualité du nom) ;
  - `initial_game_name_from_path` : retourne le nom retenu et sa source (`FOLDER` / `EXE` / `PROVIDED`) ;
    le nom de fichier seul n’est plus traité comme un nom fiable lorsqu’il contient encore des suffixes
    techniques (`MonJeu-Win64-Shipping.exe` → « Mon Jeu ») ; à nom logique égal, un dossier mieux
    capitalisé est préféré (`hollow_knight.exe` dans « Hollow Knight » → « Hollow Knight ») ;
  - `artwork_search_candidates_for_path` : ordonne les candidats de recherche SteamGridDB (dossier
    prioritaire si l’exe est faible ou ambigu, puis nom de l’exe nettoyé, puis autres dossiers parents,
    avec variantes chiffres romains / arabes).
- `src/handlers.rs` (`inspect_launch_file`) utilise ces fonctions pour `suggestedTitle`,
  `gameNameSource` et `searchCandidates` ; ces champs sont déjà consommés par le dialogue d’ajout et
  transmis au scraping SteamGridDB (`searchCandidates` inclus dans la requête).
- **Vérifications** (copie portable, sans toucher aux données réelles) :
  - `.../Anno Mutationem/anno.exe` → titre **Anno Mutationem** (`FOLDER`), candidats
    `["Anno Mutationem", "anno", …]` ;
  - chemin réel de l’utilisateur `/mnt/SSD JEUX/Jeux/ANNO - Mutationem/Anno.exe` → titre
    **ANNO - Mutationem** (`FOLDER`), candidats `["ANNO Mutationem", "Anno", "SSD JEUX"]` ;
  - structure Unreal `MonJeu/Binaries/Win64/MonJeu-Win64-Shipping.exe` → **Mon Jeu** (dossiers
    `Binaries`/`Win64` ignorés, aucun candidat avec `Win 64`) ;
  - structure Unreal `Anno Mutationem/Binaries/Win64/Anno-Win64-Shipping.exe` → **Anno Mutationem**
    (`FOLDER`, remontée jusqu’au dossier du jeu) ;
  - `Hollow Knight/hollow_knight.exe` → **Hollow Knight** (`FOLDER`) ;
  - glisser-déposer simulé par l’événement Tauri d’origine : le dialogue d’ajout s’ouvre avec le titre
    et le champ de recherche renseignés, et le scraping automatique reçoit bien
    `title`/`providedName`/`nameSource`/`searchCandidates` ;
  - recherche SteamGridDB réelle « Anno Mutationem » → jeu **ANNO: Mutationem** trouvé sans choix
    ambigu.

### 2. Covers animées lues une seule fois puis figées (boucle manquante)

- **Retour utilisateur** : « les covers animés sont lus une seule fois mais pas en boucle, donc une fois
  que l’animation est faite, la carte s’arrête et elle reste figée. »
- **Cause** : le protocole local `weegus-media` (`media_protocol_handler` dans `src/lib.rs`) renvoyait
  toujours le fichier entier en HTTP 200, sans en-tête `Accept-Ranges` ni prise en charge de `Range`.
  La première lecture fonctionnait ; à la fin de la vidéo, WebKitGTK/GStreamer tentait de revenir au
  début pour boucler (`loop`), le seek échouait, un événement `error` était émis et
  `handleVideoError` marquait la vidéo cassée puis la mettait en pause → carte figée sur la dernière
  image. La sonde a confirmé la séquence fautive : `EVENT seeking t=7.92` suivi de
  `CALL pause … handleVideoError` puis `currentTime = 0`, `paused = true`.
- **Correctif** : `media_protocol_handler` implémente les plages HTTP (RFC 7233) :
  - en-tête `Accept-Ranges: bytes` sur toutes les réponses ;
  - `Range: bytes=start-end`, `bytes=start-` et suffixe `bytes=-N` → réponse **206 Partial Content**
    avec `Content-Range: bytes start-end/total` et `Content-Length` partiel ;
  - plage hors limites → **416 Range Not Satisfiable** avec `Content-Range: bytes */total` ;
  - en-tête absent, invalide ou multi-plages → réponse 200 complète (ignorance autorisée par la RFC) ;
  - `HEAD` géré (en-têtes sans corps) ; lecture ciblée par `seek` + `take` pour ne pas charger tout le
    fichier lors d’une requête partielle.
- **Vérifications** : vidéo WebM de test de 2 s en mode « toujours » → 4 boucles consécutives
  (`seeking` à 2,00 s répété 4 fois, images 3 → 15 → 27 → 39 à chaque boucle), aucun événement `error`,
  `videoBroken` absent, `paused = false` ; avant correction la vidéo s’arrêtait à la première fin.
  Tests unitaires ajoutés pour l’analyse des plages (plages ouvertes, bornées, suffixes, hors limites,
  multi-plages, fichier vide).

## 1. Fichiers modifiés depuis V0.5.11

- `src/steamgriddb.rs` : algorithmes de détection de nom et de candidats de recherche (portage V0.4.295)
  + tests `path_name_tests`, `inspect_drop_tests`.
- `src/handlers.rs` : `inspect_launch_file` branché sur `initial_game_name_from_path` et
  `artwork_search_candidates_for_path`.
- `src/lib.rs` : `parse_http_range`, `read_file_slice`, `media_protocol_handler` avec support Range
  + tests `media_range_tests`.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.12.md`, notes V0.5.4/V0.5.6/V0.5.7,
  `version.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `scripts/build-release.sh`,
  `scripts/install-linux.sh`, `scripts/install-windows.ps1`.
- Aucun changement de schéma de données (v6) ni des réglages utilisateur.

## 2. Vérifications V0.5.12

- `cargo test` : **24 réussis / 0 échec** (15 bibliothèque : 7 handlers + 3 noms + 2 plages HTTP +
  3 inspection glisser-déposer ; 6 fournisseurs ; 3 lancement).
- Détection du nom : tests unitaires + exécution réelle dans la copie portable (backend et dialogue),
  recherche SteamGridDB réelle.
- Covers animées : boucle vérifiée par sonde dans l’application (mode « toujours »), protocole Range
  couvert par tests unitaires.
- Non-régressions conservées : V0.5.11 effet étoilé, V0.5.10 coins arrondis et retrait de Weeegus
  uniquement pour les jeux de launchers, V0.5.9 120 Hz et lancements Quiver, données schéma v6.
- **Non testés ici** : build Windows (pas de chaîne de compilation Windows sur ce poste ; workflow CI
  fourni), glisser-déposer natif Wayland à la souris (l’événement Tauri et tout le parcours associé ont
  été vérifiés par sonde), cover animée en mode « survol » observée visuellement (le correctif porte
  sur le protocole média commun aux modes « survol » et « toujours »).

## 3. Livrables V0.5.12

- `dist/Weeegus_Rust_V0.5.12_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.12_Source.zip`
- `dist/Weeegus_Rust_V0.5.12_SHA256SUMS.txt`
