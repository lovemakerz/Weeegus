# Weeegus Launcher — Édition Rust (V0.5.16)

Portage natif **Rust** de Weeegus Launcher, basé sur la référence Windows stable **V0.4.295**.
Même interface, mêmes animations, mêmes effets et mêmes données (schéma v6) ; le moteur applicatif
(processus principal) est entièrement réécrit en Rust et fonctionne sous **Linux** et **Windows**.

> Version distincte de la référence Windows V0.4.295 : **Weeegus Rust V0.5.16** (aucun numéro de release existant réutilisé).

---

> **V0.5.16 (mise à jour Linux réparée, tarball + AppImage)** : le service de mise à jour est réparé pour la version
> Rust — le manifeste `version.json` est désormais un **manifeste multi-paquets** publié depuis le dépôt public
> `lovemakerz/Weeegus` (tarball Linux, AppImage, ZIP Windows), et l'application **détecte son canal d'installation** :
> Flatpak et paquets système délèguent leurs mises à jour à leur gestionnaire (aucun téléchargement in-app), le
> tarball et l'AppImage se mettent à jour automatiquement (téléchargement vérifié SHA-256 + empreinte de référence,
> remplacement atomique du binaire, icônes/raccourci et redémarrage ; AppImage auto-remplacée), une version de
> développement refuse l'installation automatique. `scripts/build-release.sh` génère les livrables et le manifeste,
> `scripts/publish-release.sh` publie sur GitHub Releases (stable `vX.Y.Z` ou canal beta roulant). Détails :
> `docs/CONTINUITE_RUST_V0.5.16.md`.

> **V0.5.15 (Lossless Scaling / génération d’images LSFG-VK)** : l’option **Lossless Scaling (Frame Generation /
> LSFG-VK)** rejoint les options Linux / Proton : activation par jeu, **détection automatique** de `lsfg-vk.dll` /
> `Lossless.dll` dans les bibliothèques Steam (y compris celles listées dans `libraryfolders.vdf`), détection de
> la **couche Vulkan LSFG-VK** (installation standard ou runtime privé, p. ex. `mpv-lsfg`), **sélection manuelle du
> fichier .dll**, multiplicateur d’images, échelle de flux, mode performance, mode HDR et mode de présentation.
> Les variables d’environnement `LSFG_*` / `LSFGVK_*` sont injectées au lancement (comme Faugus Launcher) et la
> couche `VK_LAYER_LSFGVK_frame_generation` est activée automatiquement. Traduit dans les 14 langues.
> Détails : `docs/CONTINUITE_RUST_V0.5.15.md`.

> **V0.5.14 (traduction complète Linux / Proton dans les 14 langues)** : toute la section « Options de
> lancement Linux / Proton » est désormais traduite dans les 14 langues (fr, en, es, de, pt-BR, it, pl, tr, ru,
> uk, cs, zh-CN, ja, ko) : libellés, infos UMU/Proton/Wine, listes déroulantes, placeholders, cases à cocher,
> boutons de préfixe, dialogues et toasts, messages d’erreur, actions « Lancer en admin / dans le préfixe » et
> dialogues de retrait (y compris suppression du préfixe). Un contrôle automatique (`scripts/check-locales.py`,
> intégré à `scripts/build-release.sh`) vérifie la parité des 14 catalogues et l’absence de clé non traduite.
> Détails : `docs/CONTINUITE_RUST_V0.5.14.md`.

> **V0.5.13 (plantage au survol d’une cover animée corrigé)** : si le dossier local de greffons GStreamer
> avait disparu (réinitialisation des données) et que `gst-plugins-good` n’était pas installé sur le système,
> WebKitGTK s’arrêtait brutalement au démarrage de la lecture (`GStreamer element autoaudiosink not found`,
> `SIGABRT` du processus web). Les **73 greffons officiels `gst-plugins-good`** (autodetect, matroska, vpx,
> audio…) sont désormais **embarqués dans le binaire** et extraits automatiquement dans le cache utilisateur
> (`~/.cache/weegus/gstreamer-1.0-<empreinte>`) s’ils manquent, hors dossier de données : le plantage ne peut
> plus se reproduire après une réinitialisation. Détails : `docs/CONTINUITE_RUST_V0.5.13.md`.

> **V0.5.12 (nom au glisser-déposer, covers animées en boucle)** : **détection du nom d’un jeu glissé**
> fidèle à la référence V0.4.295 — analyse récursive du chemin (jusqu’à 8 dossiers parents), remontée des
> sous-dossiers Unreal Engine (`Binaries/Win64/Content/Engine` ignorés), nettoyage des suffixes techniques
> (`Win64`, `Shipping`, `Launcher`…), noms d’exécutables génériques ou trop courts écartés au profit du nom
> du dossier, candidats de recherche SteamGridDB ordonnés (ex. `ANNO - Mutationem/Anno.exe` →
> « ANNO - Mutationem » et non « Anno ») ; **covers animées lues en boucle** — le protocole média local
> gère désormais les requêtes HTTP `Range` (206/416, `Accept-Ranges`), ce qui permet à WebKitGTK/GStreamer
> de revenir au début de la vidéo sans erreur : la carte ne se fige plus après la première lecture.
> Détails : `docs/CONTINUITE_RUST_V0.5.12.md`.

> **V0.5.11 (effet étoilé d’origine restauré)** : les deux calques d’étoiles supplémentaires ajoutés en
> V0.5.9 rendaient l’effet plus visible/présent que dans la V0.5.8 ; ils sont retirés (markup, CSS, images).
> `.card-holo-sparkles` retrouve exactement le rendu d’origine (bokeh `holo-overlay.webp` + dégradé + reflets
> Holo, opacité et filtres d’origine), toujours sans clignotement (le GIF animé instable sous WebKitGTK n’est
> pas remis ; 30 captures `std = 0,00`). Détails : `docs/CONTINUITE_RUST_V0.5.11.md`.

> **V0.5.10 (vrais coins arrondis, retrait des jeux de launchers)** : **vrais coins de fenêtre arrondis** —
> le fond du thème était peint sur `body`, propagé au canevas CSS et ignorait donc l’arrondi (carré sombre
> derrière le coin) ; il est désormais peint sur `.app-shell` (vraiment découpé), `html`/`body` sont
> transparents et les coins laissent réellement voir le bureau (vérifié sur fond vert vif, modale ouverte
> découpée, coins carrés en maximisé) ; **suppression d’un jeu ajouté depuis un launcher** (Steam, Heroic,
> Lutris, Faugus, Quiver, Decomp Buddy, RecompLauncher…) : le menu propose « Retirer de Weeegus » et le
> dialogue unique précise que fichiers et données restent gérés par le launcher ; les canaux destructeurs
> (fichiers, préfixe, tout supprimer) sont refusés côté backend pour ces jeux. Détails :
> `docs/CONTINUITE_RUST_V0.5.10.md`.

> **V0.5.9 (étoiles, coins arrondis, 120 Hz, lancements Quiver)** : **clignotement restant de l’effet étoilé
> corrigé** — le GIF animé est retiré du calque blendé/filtré (cause des disparitions de couche sous
> WebKitGTK/Skia) et remplacé par deux images fixes d’étoiles en calques séparés avec **fondu croisé CSS**
> (scintillement conservé, 30 captures stables `std=0,02`) ; **coins de fenêtre légèrement arrondis**
> (fenêtre native transparente + `border-radius`/`clip-path` 12 px, coins carrés en maximisé) ; **rendu aligné
> sur l’écran 120 Hz** (préférence WebKit 60 i/s désactivée, correctif vblank NVIDIA et horloge de frames GTK 3,
> `requestAnimationFrame` mesuré à **120,0 i/s** au lieu de 60,0) ; **lancement des ports Quiver corrigé** via
> `recomplauncher.json` (Run and Gun / Run and Gun 2 → `Jouer.sh`, Donkey Kong Bananza → `play.sh`, DBZ →
> `DBZLegends`, Mortal Kombat → `triunit`, Super Mario 3D World → `Super3D --play` + `NX_DATA_ROOT`) ;
> **vraies erreurs de lancement affichées** (fini le générique « Lancement impossible »), verrous de carte
> libérés à la fin de session et identification des cartes de sources fiabilisée (fini « Jeu introuvable »).
> Détails : `docs/CONTINUITE_RUST_V0.5.9.md`.

> **V0.5.8 (stabilité survol, médias, Steam)** : **clignotement au bord des cartes résolu** — la zone
> de survol de la carte reste fixe et le mouvement 3D (soulèvement + inclinaison) est porté par un calque
> interne, donc la carte ne sort plus de sous le curseur près des bords ; **récupération en masse des médias
> corrigée** (repli automatique sur les covers statiques quand aucune cover animée n’existe, et choix
> automatique du meilleur résultat pour les titres ambigus comme Star Fox / Run and Gun / Ocarina of Time) ;
> **message explicite après ajout/retrait d’un jeu dans Steam** invitant à redémarrer Steam pour prendre en
> compte le changement. Détails : `docs/CONTINUITE_RUST_V0.5.8.md`.

> **V0.5.7 (launchers, icônes, favoris)** : **Quiver Launcher affiche les vrais noms de jeux** (catalogue
> Quiver : titre du jeu au lieu du slug/nom de projet) avec migration automatique du cache et mise à jour de
> `artworkSearchName` pour un scraping SteamGridDB efficace ; **toutes les icônes de launchers sont
> monochromes et teintées par le thème** via `currentColor`/masques (Steam, Heroic, Lutris, **Faugus corrigé
> avec son logo officiel actuel manchot + manette**, Quiver, Decomp Buddy, RecompLauncher, Ubisoft, etc.) ;
> le bouton **favori actif retrouve son dégradé rose/accent** (la règle Linux sans blur n'écrase plus le fond
> `.on`) ; correction du bug **« 0 jeu » après clic sur un favori** (le shim déballe désormais la réponse
> `{sources}` de `sources.favorite`/`sources.hide`, qui remplaçait `scan` par une enveloppe vide). Détails :
> `docs/CONTINUITE_RUST_V0.5.7.md`.

> **V0.5.6 (correctifs)** : **effet étoilé des cartes stabilisé** (les couches Holo ne sont plus démontées/remontées
> au survol et la carte n'isole plus sa mise en page : plus de clignotement sous WebKitGTK ; le défilement reste
> fluide grâce au fond animé composé, au blur retiré des favoris et au zoom Ctrl + molette lissé) ; **options
> Linux / Proton masquées pour les jeux détectés dans les launchers** (Steam, Heroic, Lutris, Faugus, Quiver,
> Decomp Buddy, RecompLauncher) — un message indique que la configuration se fait dans le launcher d'origine ;
> elles restent disponibles pour les jeux ajoutés manuellement à la bibliothèque. Détails :
> `docs/CONTINUITE_RUST_V0.5.6.md`.

> **V0.5.5 (finition interface, fluidité, launchers Linux)** : coins des cartes arrondis garantis aussi au
> survol (arrondi appliqué à l'image et aux calques) ; défilement molette à **60 i/s** (animation de fond
> starlight en transform/opacity, blur retiré des boutons favoris) et **Ctrl + molette lissé** (zoom interpolé
> et quantifié, plus de rendu complet de la grille) ; menus raccourcis (« Lancer en Admin », « Lancer dans le
> préfixe ») ; **Quiver Launcher** et **Decomp Buddy** ajoutés comme launchers (scan des apps/jeux installés) ;
> **icônes officielles** pour Lutris, Faugus, Quiver et Decomp Buddy ; explorateur de fichiers classique
> (Annuler / Ouvrir en bas à droite, dernier dossier mémorisé). Détails : `docs/CONTINUITE_RUST_V0.5.5.md`.

> **V0.5.4 (confort de navigation, préfixes, launchers Linux)** : halo rétabli (retrait de `content-visibility`),
> molette **lissée** + **clic maintenu = prise de la page (grab)**, menu « Lancer dans le préfixe », localisation
> **RecompLauncher Linux** (AppImage/binaire/script), launchers Linux nettoyés (Steam, Heroic, Lutris, Faugus,
> RecompLauncher) avec scan Lutris/Faugus, launchers activés visibles même sans détection. Détails :
> `docs/CONTINUITE_RUST_V0.5.4.md`.

> **V0.5.3 (performances, mémoire, préfixes)** : médias SteamGridDB volumineux convertis en vignettes légères
> (610 Mo → 25 Mo), grille de 77 jeux **1,3 → 54–60 i/s**, mémoire WebKit stabilisée, coins arrondis au survol
> (clip-path + rendu 3D aplati), préfixes par défaut `~/Weeegus/Prefixes`, retrait Linux en 3 choix,
> notifications Survival centrées, section Manettes/Steam Input masquée sous Linux. Détails :
> `docs/CONTINUITE_RUST_V0.5.3.md`.

> **V0.5.2 (médias, fenêtre)** : greffons GStreamer « good » installés localement sans root
> (`scripts/setup-gstreamer-linux.sh`), annulation immédiate de la récupération des médias, redimensionnement
> confortable de la fenêtre sans cadre, options Linux pleine largeur, feux d'artifice Easter Egg à 60 i/s.
> Détails : `docs/CONTINUITE_RUST_V0.5.2.md`.

## 1. Ce qui est identique

- **Interface** : le renderer d'origine (HTML/CSS/JS, 14 langues, 1092 clés) est conservé à l'identique
  (sous Linux : section « Manettes » / Steam Input Bridge retirée ; launchers limités à Steam, Heroic,
  Lutris, Faugus et RecompLauncher ; molette lissée et clic maintenu pour faire défiler comme du tactile) :
  jaquettes, effet de vague, Glow, Workspace Stack, aperçu LIVE, Artwork Manager, Weeegus Music/Radio,
  Weeegus Game, Survival et Easter Eggs, onboarding guidé, menus contextuels, thèmes et animations.
- **Données** : `data/launcher_data.json`, schéma **v6**, migrations v0→v6, normalisation des réglages,
  reset unique **Weeegus Default 0.4.257**, conservation des champs inconnus, écritures atomiques.
- **Sauvegardes** : format **ZIP/ZIP64 en flux (format 3)** avec manifeste versionné, SHA-256 par fichier,
  validation des chemins, détection des doublons, staging + rollback. **Corrige l'incident
  `RangeError: Invalid string length`** (plus de document JSON/Base64 monolithique). Les anciennes
  sauvegardes JSON v1/v2 restent importables.
- **Sources** : Steam (VDF/ACF réels, jaquettes locales), Heroic (Epic/GOG/Amazon), **Lutris**
  (`~/.local/share/lutris/games/*.yml`), **Faugus Launcher** (`~/.local/share/faugus-launcher/games.json`
  et ancien `~/.config/faugus-launcher/games.json`), **Quiver Launcher** (`~/.local/share/com.quiverlauncher.app` :
  `installs.json` + `library.json`, apps natives ou via Wine/Proton), **Decomp Buddy** (`~/.config/Decomp Buddy/settings.json`
  + dossiers de jeux `decomp-buddy.json`), RecompLauncher (Windows `.exe` et **Linux** AppImage/binaire/script,
  bibliothèque `~/.config/com.recomplauncher.app/library.json`) — icônes officielles pour Lutris, Faugus,
  Quiver et Decomp Buddy, toutes en **monochrome teinté par le thème** (`currentColor` ou masques CSS,
  logo Faugus actuel manchot + manette). Quiver utilise les **noms de jeux du catalogue** (pas les slugs de
  projets). Sous Linux, les launchers Windows-only (Epic/GOG/Amazon/EA/Ubisoft/Battle.net/Rockstar/
  Riot/Xbox/itch) sont retirés. Cache `cache/source-discovery.json`, favoris/masquage/alias, ajout à la
  bibliothèque, médias.
- **Artworks** : SteamGridDB (recherche, choix, scraping cover/hero/header/logo/icon, covers animées
  priorisées), cache local, aperçus, extraction d'icônes `.ico`/`.exe` (ressources PE), fonds animés V3
  (poster WebP + WebM VP9 via ffmpeg).
- **Raccourcis Steam** : lecture/écriture binaire `shortcuts.vdf`, comptes Steam, artworks `grid/`.

## 2. Nouveautés Linux (parité Faugus Launcher)

Chaque jeu **ajouté manuellement** à la bibliothèque possède une section **« Options de lancement Linux / Proton »**
dans l'éditeur (même design). Pour les **jeux détectés dans un launcher** (Steam, Heroic, Lutris, Faugus,
Quiver Launcher, Decomp Buddy, RecompLauncher), cette section est remplacée par un message : leur lancement et
leur configuration Linux/Proton restent gérés par le launcher d'origine.

| Option | Détail |
|---|---|
| Moteur | `Auto` (UMU + Proton recommandé), `UMU-Launcher`, `Proton direct`, `Wine`, `Linux natif`, `Steam` |
| Build Proton | détection automatique : `compatibilitytools.d` (Steam utilisateur, Flatpak, `/usr/share/steam`), `steamapps/common/Proton*`, Heroic, Lutris + builds « Latest » ; choix par jeu |
| Préfixe Wine | préfixe dédié par jeu (`<données>/prefixes/<jeu>`) ou chemin personnalisé (`~/...` accepté) |
| Arguments de lancement | variables d'environnement, wrappers, syntaxe `%command%` (ex. `PROTON_LOG=1 gamemoderun %command%`) |
| Arguments du jeu | champ « Arguments de lancement » existant |
| MangoHud | wrapper `mangohud` (ou `MANGOHUD=1`) |
| GameMode | wrapper `gamemoderun` si installé |
| SDL | `PROTON_PREFER_SDL=1` |
| Pilote Wayland | `PROTON_ENABLE_WAYLAND=1` |
| WOW64 | `PROTON_USE_WOW64=1` |
| OptiScaler | `PROTON_USE_OPTISCALER=nightly` |
| Lossless Scaling | génération d’images LSFG-VK : `LSFG_LEGACY=1`, `LSFGVK_ENV=1`, `LSFGVK_DLL_PATH`/`LSFG_DLL_PATH` (auto ou chemin manuel), multiplicateur, flow scale, performance, HDR, présentation ; couche `VK_LAYER_LSFGVK_frame_generation` activée |
| GPU | sélection via `DRI_PRIME`, `MESA_VK_DEVICE_SELECT`, Prime NVIDIA (`__NV_PRIME_RENDER_OFFLOAD`, etc.) |
| No Sleep | `systemd-inhibit --what=sleep:idle` pendant le jeu |
| Journaux Proton | `PROTON_LOG=1`, `UMU_LOG=1`, logs dans `logs/game-logs/<jeu>/` |
| Pré / post-lancement | commandes shell exécutées avant et à la fermeture du jeu |
| GAMEID UMU | automatique (`umu-<crc32>`) ou personnalisé (ex. `umu-1091500` pour un AppID Steam) |
| Outils de préfixe | Initialiser, `winecfg`, `winetricks`, ouvrir le dossier |

Autres comportements Linux :
- lancement natif : binaires ELF/AppImage, scripts `.sh` (bash), `steam://`, protocoles (`heroic://`, etc.), `.url` ;
- suivi de session : PID, **temps de jeu cumulé** (`linux.playtimeSeconds`) et date du dernier lancement ;
- événements radio : `game-launch`, `game-foreground` (perte de focus), `app-focus` (retour), `game-session-ended`
  → pause/muet/reprise de Weeegus Music ;
- comportement de fenêtre après lancement (réduire / quitter) identique ;
- préfixes par défaut : `~/Weeegus/Prefixes/<jeu>` (les anciens préfixes de `~/.local/share/Weeegus/prefixes`
  sont déplacés automatiquement au premier lancement ; un chemin personnalisé reste possible par jeu) ;
- **lancer dans le préfixe** : menu ⋮ d'un jeu Linux → « Lancer dans le préfixe » ouvre un sélecteur
  (dernier dossier visité, sinon `drive_c` du préfixe) puis lance l'exécutable choisi avec le Proton/UMU/Wine,
  le préfixe et les options Linux du jeu ;
- **navigation** : molette lissée (interpolation temporelle), **Ctrl + molette** lissé (zoom interpolé par
  paliers, sans rendu complet de la grille) et clic maintenu sur la page → curseur `grabbing`, glissement
  haut/bas pour défiler comme sur écran tactile (les clics sur boutons/cartes sans déplacement restent
  normaux ; un glissement n'active pas la carte) ;
- **explorateur de fichiers** : boutons Annuler / Ouvrir (ou Enregistrer) en **bas à droite** comme un
  explorateur classique, et **dernier dossier visité mémorisé** (`cache/dialog-last-dir.txt`) d'une ouverture
  à l'autre ;
- suppression sécurisée (Linux) : trois choix explicites — **Enlever de Weeegus uniquement** (conserve jeu et
  préfixe), **Supprimer le Préfixe** (supprime le préfixe Wine, retire de Weeegus, conserve les fichiers du jeu),
  **Tout supprimer** (dossier du jeu mis à la **Corbeille** + préfixe supprimé + retrait de Weeegus) — double
  confirmation avec chemins affichés et protections (dossier personnel, données Weeegus, liens symboliques) ;
- radio : proxy HTTP local en flux (direct + HLS/m3u8 réécrit, playlists M3U/PLS, métadonnées) ;
- démarrage **direct** : pas de splash vidéo (choix validé pour l'édition Rust) → lancement plus rapide.

## 3. Prérequis Linux

- Rust ≥ 1.77, `gcc`, `pkg-config`, `make`.
- Paquets de développement : `webkit2gtk-4.1`, `gtk3`, `libsoup3` (Arch : `webkit2gtk-4.1 gtk3 libsoup3` ;
  Debian/Ubuntu : `libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev`).
- Runtime recommandé : `umu-launcher` (UMU), un build Proton (GE-Proton, Proton-CachyOS, DW-Proton…),
  `wine` (secours), `winetricks` (outils de préfixe), `mangohud`, `gamemode`, `ffmpeg` (covers animées),
  `systemd-inhibit` (No Sleep).
- **Médias dans la WebView (audio, radio, covers animées WebM)** : WebKitGTK utilise GStreamer. Sans son
  greffon `autoaudiosink`, WebKit plantait dès qu'un son ou une cover animée démarrait. Depuis la V0.5.13,
  Weeegus **embarque les 73 greffons officiels `gst-plugins-good`** (autodetect/autoaudiosink, matroska, vpx,
  audio…) dans son binaire et les extrait automatiquement **sans root ni réseau** dans
  `~/.cache/weegus/gstreamer-1.0-<empreinte>` si aucun dossier complet n'est présent sur le système ou dans
  `~/.local/share/Weeegus/runtime/gstreamer-1.0`. Une réinitialisation des données ne supprime plus ces
  greffons. Le script facultatif `./scripts/setup-gstreamer-linux.sh` peut aussi les installer dans
  `runtime/gstreamer-1.0` (depuis le paquet embarqué du dépôt, sinon depuis le paquet officiel Arch/CachyOS
  avec vérification de signature ; `--uninstall` pour retirer). Sur Debian/Ubuntu :
  `sudo apt install gstreamer1.0-plugins-good gstreamer1.0-plugins-bad gstreamer1.0-libav` ; Fedora :
  `sudo dnf install gstreamer1-plugins-good gstreamer1-plugins-bad-free gstreamer1-libav`.
- **Affichage** : sous Wayland, le rendu GPU (DMA-BUF) de WebKitGTK est actif par défaut → 60 i/s.
  Sur une session X11/XWayland, il est automatiquement désactivé (sinon page noire) : l'interface reste
  fonctionnelle mais plus lente. Forçage possible : `WEEGUS_DISABLE_DMABUF=1` ou `WEEGUS_ENABLE_DMABUF=1`.

## 4. Compilation, lancement, installation

```bash
# Dépendances + compilation
cargo build --release

# Lancement direct (profil XDG : ~/.local/share/Weeegus)
./target/release/weeegus

# Mode portable (données à côté de l'exécutable ou racine imposée)
WEEGUS_PORTABLE_ROOT=/chemin/weeegus ./target/release/weeegus --portable

# Tests automatisés + vérification des traductions (14 langues)
cargo test
python3 scripts/check-locales.py
```

Installation utilisateur (réversible, sans root) :

```bash
./scripts/install-linux.sh            # installe ~/.local/bin/weeegus + icône + entrée KDE/menu
                                      # (les greffons GStreamer utiles sont embarqués dans le binaire)
./scripts/setup-gstreamer-linux.sh    # facultatif : copie les greffons GStreamer locaux dans runtime/ ; --uninstall pour retirer
./scripts/uninstall-linux.sh          # retire uniquement l'application (les données sont conservées)
```

Emplacements des données :

| Élément | Linux (XDG) | Windows |
|---|---|---|
| Profil, bibliothèque, médias, caches | `~/.local/share/Weeegus/` | `%LOCALAPPDATA%\Weeegus\` |
| Données | `data/launcher_data.json` | idem |
| Artworks / caches | `artworks/`, `cache/` | idem |
| Préfixes Wine par défaut | `prefixes/<jeu>/` | — |
| Journaux (app + jeux) | `logs/`, `logs/game-logs/` | idem |

`WEEGUS_PORTABLE_ROOT` force la racine (mode portable, tests). Le bouton « Ouvrir le dossier des données »
des paramètres ouvre cet emplacement.

## 5. Architecture

```
weeegus-rust/
├── Cargo.toml / build.rs / tauri.conf.json / capabilities/
├── src/                     # Backend 100 % Rust (Tauri 2 : WebView2 Windows, WebKitGTK Linux)
│   ├── main.rs / lib.rs     # Fenêtre sans cadre, protocole weegus-media, single-instance
│   ├── dialogs.rs           # Dialogues de fichiers natifs (GTK asynchrone Linux / rfd Windows)
│   ├── handlers.rs          # Tous les canaux IPC (weegus:*)
│   ├── data.rs              # Schéma v6, migrations, normalisation, CRUD, chemins portables
│   ├── settings_schema.rs   # Réglages, presets, reset 0.4.257, thèmes intégrés
│   ├── backup.rs            # Sauvegarde ZIP/ZIP64 en flux + import v1/v2
│   ├── launch.rs            # Lancement Linux (UMU/Proton/Wine/natif/Steam) + Windows
│   ├── providers.rs         # Steam (VDF/ACF), Heroic, RecompLauncher
│   ├── sources.rs           # Cache, décoration UI, favoris/masquage/alias, médias
│   ├── steamgriddb.rs       # Recherche, scoring, scraping, téléchargement artworks
│   ├── animated_covers.rs   # Moteur covers animées V3 (posters WebP + WebM VP9)
│   ├── media.rs             # Copie artworks, icônes ICO/PE, aperçus, signatures
│   ├── radio.rs             # Radio : proxy HTTP local en flux + HLS/playlists/métadonnées
│   ├── survival.rs          # Règles Survival + état signé HMAC
│   ├── steam_shortcuts.rs   # shortcuts.vdf binaire, comptes, artworks Steam
│   ├── updates.rs           # Canal stable/beta, vérification manifeste, téléchargement vérifié
│   ├── window.rs            # État fenêtre, dispositions LIVE/modal
│   └── paths.rs / atomic.rs / util.rs / state.rs
├── ui/                      # Renderer d'origine V0.4.295 (identique) + pont `weegus-shim.js`
├── tests/                   # Tests d'intégration Rust (données, sauvegarde, lancement, médias)
├── scripts/                 # Installation Linux, build de release, lancement dev
├── docs/                    # Continuité et limites
└── icons/
```

Le renderer appelle toujours `window.weegus.*` : `ui/src/renderer/weegus-shim.js` traduit ces appels vers
les commandes Rust (`weegus_ipc`) et les événements Tauri. Les ajouts Rust-only sont exposés sous
`window.weegus.linux.*` (environnement Proton, actions de préfixe).

## 6. Tests et état de validation

- `cargo test` : **14 tests** (réglages/reset/migrations, CRUD jeux + profil Linux, sauvegarde ZIP aller-retour
  + rejet d'archive corrompue + ancien format JSON, parseur VDF, détection animée binaire, lancement natif,
  commande Proton/UMU + variables d'environnement, moteur covers animées avec ffmpeg, VDF binaire Steam).
- Mesures réelles sur cette machine (Linux Wayland, RTX 3090, 1556×1080), binaire release :
  - cache `source-artworks` : **610 Mo → 25 Mo** (214 fichiers convertis, 0 image animée restante) ;
  - grille Steam de 73–77 jeux : **1,3 i/s → 54–60 i/s** au premier affichage puis 60 i/s au défilement,
    grâce aux vignettes statiques 360×540 (le `content-visibility` essayé en V0.5.3 a été retiré : il rognait
    le halo des cartes et provoquait un crash WebKit au premier défilement) ; réglages 60 i/s depuis cette vue ;
  - mémoire : processus Web ~400 Mo au repos, ~590 Mo après une grille de 73–77 jeux (contre plusieurs Go
    avec les covers animées, 12,4 Go signalés par l'utilisateur) ; **stable après 40 changements de
    catégorie** (pas de fuite) ; total ~0,9 Go RSS pour les 3 processus, WebKitGTK multi-process ;
  - fluidité générale : accueil 60 i/s, catégories 54–61 i/s, radio 57–60 i/s, feux d'artifice Easter Egg
    56–62 i/s, éditeur de jeu ~200 ms puis 60 i/s ;
  - audio : son Easter Egg, radio SomaFM en direct, WebM VP9 via `weegus-media://` — aucun plantage ;
  - récupération des médias Steam : annulation 0 ms / arrêt effectif 25 ms, parcours UI complet validé ;
  - fenêtre : 8 poignées de redimensionnement, déplacement, maximisation/restauration (X11 vérifié) ;
  - navigation : molette lissée testée (600 px : 0 → 108 → 437 → 563 → 598 → 600 ; 3×120 px = 360 px) ;
    glisser vertical testé (100 → 280 px, retour 300 → 100 px, clic après glissement neutralisé) ; 70
    événements de molette + 12 changements de catégorie avec radio en lecture : aucun crash, 0 coredump ;
    V0.5.5 : défilement molette **60,0 i/s** (p95 18 ms), accueil 60,8 i/s, Ctrl + molette 49 i/s (contre
    32 i/s avant, zoom par paliers sans rendu complet) ; V0.5.6 : défilement molette conservé (~56–60 i/s)
    après retrait du masquage des couches Holo et de `contain` (cause du clignotement de l'effet étoilé) ;
  - V0.5.8 — clignotement étoilé : reproduit au pointeur réel Wayland (souris virtuelle uinput) en stationnant
    sur le bord bas d’une carte : avant correctif 4 survols/4 sorties en 1,6 s (carte éteinte) ; après
    correctif 0/0, survol continu, plus aucun clignotement ; captures de la carte inclinée + halo conformes ;
  - V0.5.8 — médias en masse Quiver (copie réelle, covers animées préférées) : Dragon Ball Z
    (pas de cover animée) → cover statique récupérée ; Run and Gun et Star Fox (homonymes, choix auto du
    meilleur résultat) → cover + hero + logo récupérés ; 3/3 jeux traités, 0 échec ;
  - V0.5.8 — Steam : toast/messages mis à jour pour demander le redémarrage de Steam après ajout/retrait
    (non testé en opération réelle pour ne pas modifier Steam) ;
  - V0.5.9 — clignotement étoilé restant : reproduit en forçant l’intensité Holo (`.72`) sur une carte Steam
    au pointeur Wayland réel → moyenne `44,77 ↔ 49,28` alternée (`std=2,07`, calque étoilé absent 1 image/3) ;
    après correctif (deux calques d’étoiles fixes en fondu croisé CSS) : **30 captures, `50,29–50,35`,
    `std=0,02`**, aucun drop de calque, captures bokeh + étoiles conformes ; en intensité normale 30 captures
    `45,96–45,99`, `std=0,01` ;
  - V0.5.9 — 120 Hz : `requestAnimationFrame` mesuré dans Weeegus (vue normale, radio active) **60,0 i/s**
    (`avg=16,67 ms`) avant, **120,0 i/s** (`avg=8,34 ms`, `med=8,00 ms`, `p95=9,00 ms`) après sur binaire debug
    puis release ; correctif vblank NVIDIA + horloge GTK actifs dans les journaux ;
  - V0.5.9 — coins arrondis : captures écran complètes sous KDE Wayland → transparence réelle des coins
    (bureau visible), modale Paramètres ouverte → backdrop découpé par les coins arrondis, maximisé testé
    (`2560×1400`, `body.is-maximized`, coins carrés) ;
  - V0.5.9 — Quiver (scan réel, 18 jeux) : Run and Gun et Run and Gun 2 → `Jouer.sh` natif, Donkey Kong
    Bananza → `play.sh`, Ultimate Mortal Kombat 3 → `triunit`, Dragon Ball Z → `DBZLegends`, Super Mario 3D
    World → `Super3D` avec `args="--play"` et `NX_DATA_ROOT=…/data` (chemins avec espaces et `&` gérés) ;
    `./Jouer.sh --test` vérifié séparément (code 0, `game.log` valide) ;
  - V0.5.9 — erreurs de lancement : rejets Tauri vérifiés en chaîne (`"Jeu introuvable."`,
    `"Jeu détecté introuvable. Actualisez les sources."`) et désormais affichés tels quels ; verrou de carte
    libéré en fin de session (`WeeegusLaunchGuard.releaseAll`) et sur erreur ;
  - V0.5.10 — coins arrondis réels : avec un fond vert vif derrière Weeegus, les 4 coins laissent voir le
    vert (`(0,255,0)` sur les premiers pixels) contrairement à la V0.5.9 (carré sombre `(22,21,34)`) ;
    modale Paramètres ouverte → backdrop découpé (vert visible aux 4 coins) ; maximisé → `2560×1400`,
    `body.is-maximized`, coins carrés ;
  - V0.5.10 — suppression d’un jeu de launcher (faux jeu lié à Quiver dans une copie portable, dossier et
    préfixe factices avec fichiers témoins) : menu « Retirer de Weeegus », dialogue unique avec mention
    « Quiver Launcher » et boutons Annuler / Retirer de Weeegus uniquement, jeu retiré de la bibliothèque,
    dossier du jeu et préfixe intacts ; les 4 canaux destructeurs (`trash-and-delete`, `trash-and-delete-all`,
    `remove-prefix`, `prefix-action delete`) renvoient le refus attendu ;
  - V0.5.15 — Lossless Scaling (LSFG-VK) : détection automatique de `lsfg-vk.dll` (Steam, y compris via
    `libraryfolders.vdf`) et de la couche Vulkan LSFG-VK (`mpv-lsfg/runtime-current/implicit`) ; interface EN/JA :
    statut « prêt », chemin prérempli, sélection manuelle via le dialogue natif (crochet de test), valeurs
    multiplicateur/flow/présentation appliquées et sauvegardées ; statut d’avertissement vérifié sans DLL/couche ;
    variables `LSFG_*`/`LSFGVK_*` et activation de couche vérifiées par tests ; couche 2.0.0 chargée par `vulkaninfo`
    (`VK_ADD_IMPLICIT_LAYER_PATH`, `VK_LOADER_LAYERS_ENABLE`) ;
  - V0.5.14 — traduction complète Linux / Proton : les 14 langues (fr, en, es, de, pt-BR, it, pl, tr, ru,
    uk, cs, zh-CN, ja, ko) contiennent les 1190 clés ; section Proton vérifiée en anglais puis basculée à chaud en
    japonais (titre, infos UMU/Proton/Wine, moteur, options, cases, boutons, placeholders, aide) ; dialogues de
    retrait et de suppression de préfixe vérifiés en japonais et en anglais ; `python3 scripts/check-locales.py`
    intégré à `build-release.sh` : 926 clés utilisées vérifiées, aucune manquante ;
  - V0.5.13 — plantage WebKit au survol d’une cover animée : reproduit en l’absence des greffons locaux
    et système (`SIGABRT`, `GStreamer element autoaudiosink not found`), puis corrigé — extraction automatique
    des 73 greffons embarqués dans `~/.cache/weegus/gstreamer-1.0-…` ; cover réelle *Gears of War: E-Day*
    (VP9 480×720, 10,584 s) lue en mode survol puis bouclée à 10,58 s, aucune erreur ni plantage ;
  - V0.5.12 — nom au glisser-déposer : `anno.exe` dans « Anno Mutationem » → titre **Anno Mutationem**
    (source `FOLDER`) ; structure Unreal `MonJeu/Binaries/Win64/MonJeu-Win64-Shipping.exe` → **Mon Jeu**
    (dossiers techniques ignorés) et `Anno Mutationem/Binaries/Win64/Anno-Win64-Shipping.exe` →
    **Anno Mutationem** ; `hollow_knight.exe` → **Hollow Knight** ; dialogue d’ajout alimenté par le
    glisser-déposer (titre + champ de recherche + `searchCandidates` transmis au scraping) ; recherche
    SteamGridDB réelle « Anno Mutationem » → **ANNO: Mutationem** ;
  - V0.5.12 — covers animées en boucle : vidéo WebM de 2 s lue en mode « toujours » → 4 boucles consécutives
    (retours au début répétés, images 3→15→27→39 à chaque boucle), aucune erreur ni pause ; avant correction,
    le seek de fin déclenchait `error` puis `pause` et la carte restait figée ;
  - V0.5.11 — effet étoilé d’origine : 30 captures au pointeur réel (intensité forcée `.72`) → moyenne
    `49,02`, `std = 0,00` (contre 49,67–49,74 avec les calques supplémentaires en V0.5.10 ; référence V0.5.8
    image brillante d’origine : 49,28) ; comparaison visuelle conforme (bokeh + petits points discrets, sans
    les croix/points supplémentaires) ;
  - V0.5.7 — Quiver : scan de 18 jeux installés → 18 noms de jeux du catalogue (ex. « The Legend of Zelda:
    Ocarina of Time », « Donkey Kong Bananza », « Mario Kart World ») et `artworkSearchName` identique (plus
    aucun slug) ; migration du cache vérifiée au lancement sans rescan ; copie réelle : 18/18 titres corrigés ;
  - V0.5.7 — favoris : clic favori sur Steam → 74 cartes avant/après, `favoriteKeys=["steam:1492310"]`,
    bouton `on` avec dégradé rose/accent visible (capture) ; clic favori sur Quiver → 18 cartes avant/après ;
    le bug « 0 jeu » venait de `scan = await sources.favorite()` qui recevait `{sources: scan}` ;
  - V0.5.7 — icônes : captures barre de catégories → icônes monochromes teintées (Steam bleu, Heroic turquoise,
    Lutris orange, Faugus violet manchot + manette, Quiver bleu) ; masques CSS `source-lutris.svg`,
    `source-faugus.svg`, `source-quiver.png`, `source-decompbuddy.png` chargés ; RecompLauncher/Ubisoft passés
    en `currentColor` ;
  - options Linux : jeux manuels (Abathor, 30XX) → section « Options de lancement Linux / Proton » visible ;
    jeux Steam/Lutris/Faugus et copies ajoutées à la bibliothèque → section masquée, message « Options de
    lancement gérées par <launcher> » ; valeurs Linux existantes préservées à l'enregistrement ;
  - explorateur de fichiers : capture vérifiée (Annuler / Ouvrir en bas à droite), dernier dossier mémorisé
    (réouverture directement dans `Program Files` après sélection de `tool.exe`) ;
  - launchers Quiver & Decomp Buddy : configs de test → 7 launchers Linux affichés avec icônes officielles
    (Lutris 256×256, Faugus 128×128, Quiver 96×96, Decomp Buddy 128×128), 1 jeu Quiver + 1 jeu Decomp Buddy
    détectés, catégories et cartes OK ;
  - launchers Linux : seuls Steam, Heroic, Lutris, Faugus, RecompLauncher sont listés ; Lutris/Faugus
    (installés sur ce poste) et RecompLauncher Linux (fichier de test) sont détectés et scannés ; le bouton
    « Localiser RecompLauncher » accepte les exécutables Linux sans extension ; « Lancer un programme dans
    le préfixe… » testé avec un faux Proton (commande, WINEPREFIX et STEAM_COMPAT_DATA_PATH vérifiés) ;
  - retrait Linux : les 3 choix testés sur jeux factices (préfixe supprimé / jeu conservé, jeu + préfixe
    supprimés et retirés de Weeegus, retrait simple) ; notifications Survival centrées (capture vérifiée) ;
  - autres parcours : recherche, 9 sections de paramètres (Manettes absente sous Linux), radio + dock,
    export/import de sauvegarde, éditeur + options Linux, ajout de jeu et lancement natif.
- **Non testés ici** : build Windows (pas de chaîne de compilation Windows sur ce poste ; workflow CI fourni),
  lancement réel d'un `.exe` via UMU/Proton (nécessite un jeu), ajout de raccourci Steam sur un vrai compte
  (testé uniquement en test unitaire sur `shortcuts.vdf`), glisser-déposer natif de la fenêtre Wayland à la
  souris (le redimensionnement Wayland repose sur le même mécanisme GDK que le déplacement, validé sous X11).

## 7. Limites connues de cette version (V0.5.16)

- **Retro Hub** (branche V0.4.305) : volontairement reporté, conformément à la demande (« secondaire, plus tard »).
- **Steam Input Bridge** (SISR/VIIPER/USBIP, Windows) : non porté ; la section « Manettes » est masquée sous
  Linux (spécifique Windows) et affiche « non pris en charge » sous Windows.
- **Fournisseurs Windows natifs** (Epic, GOG, Amazon, EA, Ubisoft, Xbox, Battle.net, Rockstar, Riot, itch) :
  non réimplémentés côté Rust ; Steam, Heroic (Epic/GOG/Amazon) et RecompLauncher fonctionnent. Les tuiles
  restent visibles avec le bouton « Découvrir ce launcher ».
- **SteamGridDB** : le repli « artworks Steam officiels » et les logos SVG complexes ne sont pas repris ;
  le scraping principal (5 familles, covers animées) fonctionne.
- **Mise à jour Linux** : automatique pour l'installation par tarball (`~/.local/bin/weeegus`) et pour
  l'AppImage (téléchargement HTTPS vérifié SHA-256 + empreinte de référence, remplacement atomique, redémarrage) ;
  Flatpak et paquets système sont mis à jour par leur gestionnaire (Flatpak, apt/dnf/pacman) et l'application
  l'indique sans rien télécharger. Une version de développement (`target/release`) refuse l'installation
  automatique. La publication GitHub (`scripts/publish-release.sh`) nécessite que le dépôt public
  `lovemakerz/Weeegus` existe et que `gh` soit authentifié.
  Sous Windows, `updater.exe` n'est pas fourni dans cette édition.
- **Options Faugus non reprises** : AddApp (`addapp.bat`), Discord RPC (champ conservé mais inactif),
  synchronisation cloud, téléchargement automatique des builds Proton (la détection des builds installés
  fonctionne). **Lossless Scaling (LSFG-VK)** est pris en charge depuis la V0.5.15. Le préfixe par défaut est `~/Weeegus/Prefixes/<jeu>` (non configurable
  globalement dans l'UI pour l'instant, chemin personnalisé possible par jeu).
- **GStreamer** : les greffons locaux (`runtime/gstreamer-1.0`) sont extraits du paquet officiel Arch/CachyOS
  et suivent la version système de GStreamer ; un jeu de secours `gst-plugins-good` (73 greffons, paquet
  officiel 1.28.10) est embarqué dans le binaire et extrait dans `~/.cache/weegus/gstreamer-1.0-…` si aucun
  dossier complet n’est trouvé. Sur une autre distribution, installer les paquets `good`/`bad`/`libav`.
- **Session X11** : le rendu WebKitGTK reste logiciel (DMA-BUF désactivé automatiquement pour éviter une page
  noire) ; privilégier Wayland pour la fluidité maximale.
- **Moniteur de jeu** : le suivi repose sur le processus lancé (et le focus de fenêtre) ; la détection fine
  des processus enfants Windows (`.bat` → moteur) n'est pas réimplémentée à l'identique.
- **Mémoire** : WebKitGTK reste un moteur multi-processus (Web + Network + UI) ; le total mesuré est
  d'environ 0,8–0,9 Go RSS (~0,55–0,65 Go PSS), loin des ~50–80 Mo d'un launcher GTK natif comme Faugus.
  Les covers de sources animées/géantes sont toujours converties en vignettes statiques.
- **Launchers** : la détection Lutris/Faugus/Quiver/Decomp Buddy/RecompLauncher lit leurs fichiers de
  configuration locaux ; les jeux Lutris d'autres runners que wine/linux (émulateurs) ne sont pas repris ;
  pour Decomp Buddy, seuls les jeux dont un exécutable est trouvé sont listés ; pour Quiver, les couvertures
  locales (catalogue `games[].art` / `libraryArt`) ne sont pas encore importées automatiquement mais les noms
  de jeux corrects permettent à SteamGridDB de les récupérer. Les icônes monochromes sont des masques
  (SVG ou PNG alpha) : Decomp Buddy utilise un masque nuancé du raton laveur officiel. Les options Linux/Proton ne sont plus
  affichées pour ces jeux : Steam, Heroic et RecompLauncher lancent via leur propre commande ; Lutris, Faugus,
  Quiver et Decomp Buddy utilisent la configuration importée lors du dernier scan (relancer un scan après
  modification dans le launcher).

- **120 Hz (V0.5.9)** : le rendu à la fréquence de l’écran repose sur le correctif C embarqué
  (`native/weeegus_vblank.c`) et l’API WebKitFeature. Sous WebKitGTK 2.54.5 avec NVIDIA, `drmWaitVBlank`
  est refusé par le pilote : Weeegus simule un vblank à la fréquence de l’écran principal (limite : écrans
  multiples de fréquences différentes). Sur AMD/Intel, le vrai vblank noyau est utilisé. Désactivation
  possible : `WEEGUS_DISABLE_VBLANK_SHIM=1` ou `WEEGUS_KEEP_60FPS_CAP=1`. La transparence des coins n’a pas
  été testée sous Windows.
- **Effet étoilé (V0.5.11)** : le GIF animé d’origine n’est pas remis (il provoquait la disparition
  intermittente du calque sous WebKitGTK/Skia) ; le rendu d’origine stable (bokeh + reflets Holo) est conservé
  tel quel, sans calques d’étoiles supplémentaires.

- **Jeux de launchers (V0.5.10)** : la suppression des fichiers/préfixe est réservée aux jeux ajoutés
  manuellement à Weeegus. Pour un jeu provenant d’un launcher, Weeegus ne fait que le retirer de sa
  bibliothèque ; toute désinstallation doit se faire dans le launcher d’origine.

Voir `docs/CONTINUITE_RUST_V0.5.16.md` pour le détail exhaustif.

## Licence

Weeegus Launcher — édition Rust est distribué sous licence **MIT** (voir `LICENSE`).
