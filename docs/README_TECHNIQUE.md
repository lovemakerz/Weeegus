# Weeegus Launcher — Version native Rust

> **Documentation technique détaillée** (architecture, options, tests, limites connues).
> Pour la présentation rapide, les captures et l'installation : voir le [README principal](../README.md).

**Version native Rust de Weeegus Launcher**, application de bureau pour **Linux** et **Windows** : bibliothèque de jeux, launchers, préfixes Proton/Wine, artworks, radio, Weeegus Music et jeux intégrés.

---

## 1. Fonctionnalités

- **Interface** : HTML/CSS/JS, 14 langues, jaquettes, effet de vague, Glow, Workspace Stack, aperçu LIVE,
  Artwork Manager, Weeegus Music/Radio, Weeegus Game, Survival et Easter Eggs, onboarding guidé, menus
  contextuels, thèmes et animations. Sous Linux : section « Manettes » / Steam Input Bridge retirée,
  launchers limités à Steam, Heroic, Lutris, Faugus et RecompLauncher, molette lissée et clic maintenu pour
  faire défiler comme du tactile.
- **Données** : `data/launcher_data.json`, schéma **v6**, migrations v0→v6, normalisation des réglages,
  reset unique **Weeegus Default 0.4.257**, conservation des champs inconnus, écritures atomiques.
- **Sauvegardes** : format **ZIP/ZIP64 en flux (format 3)** avec manifeste versionné, SHA-256 par fichier,
  validation des chemins, détection des doublons, staging + rollback. Les anciennes sauvegardes JSON v1/v2
  restent importables.
- **Sources** : Steam (VDF/ACF réels, jaquettes locales), Heroic (Epic/GOG/Amazon), **Lutris**
  (`~/.local/share/lutris/games/*.yml`), **Faugus Launcher** (`~/.local/share/faugus-launcher/games.json`
  et ancien `~/.config/faugus-launcher/games.json`), **Quiver Launcher** (`~/.local/share/com.quiverlauncher.app` :
  `installs.json` + `library.json`, apps natives ou via Wine/Proton), **Decomp Buddy** (`~/.config/Decomp Buddy/settings.json`
  + dossiers de jeux `decomp-buddy.json`), RecompLauncher (Windows `.exe` et **Linux** AppImage/binaire/script,
  bibliothèque `~/.config/com.recomplauncher.app/library.json`) — icônes officielles pour Lutris, Faugus,
  Quiver et Decomp Buddy, toutes en **monochrome teinté par le thème** (`currentColor` ou masques CSS,
  nouveau logo Faugus officiel `faugus-mono` à deux ailes/plumes, mis à jour en V0.5.24). Quiver utilise les **noms de jeux du catalogue** (pas les slugs de
  projets). Sous Linux, les launchers Windows-only (Epic/GOG/Amazon/EA/Ubisoft/Battle.net/Rockstar/
  Riot/Xbox/itch) sont retirés. Cache `cache/source-discovery.json`, favoris/masquage/alias, ajout à la
  bibliothèque, médias.
- **Artworks** : SteamGridDB (recherche, choix, scraping cover/hero/header/logo/icon, covers animées
  priorisées) et **repli sur les artworks officiels Steam** (AppID Steam : SteamCMD `library_assets_full`,
  `appdetails`, CDN historique) quand SteamGridDB ne fournit rien, cache local, aperçus, extraction
  d'icônes `.ico`/`.exe` (ressources PE), fonds animés V3 (poster WebP + WebM VP9 via ffmpeg).
- **Raccourcis Steam** : lecture/écriture binaire `shortcuts.vdf`, comptes Steam, artworks `grid/`.

## 2. Spécificités Linux (parité Faugus Launcher)

Chaque jeu **ajouté manuellement** à la bibliothèque possède une section **« Options de lancement Linux / Proton »**
dans l'éditeur. Pour les **jeux détectés dans un launcher** (Steam, Heroic, Lutris, Faugus,
Quiver Launcher, Decomp Buddy, RecompLauncher), cette section est remplacée par un message : leur lancement et
leur configuration Linux/Proton restent gérés par le launcher d'origine.

| Option | Détail |
|---|---|
| Moteur | `Auto` (UMU + Proton recommandé), `UMU-Launcher`, `Proton direct`, `Wine`, `Linux natif`, `Steam` |
| Build Proton | détection automatique : `compatibilitytools.d` (Steam utilisateur, `/usr/share/steam`), `steamapps/common/Proton*`, Heroic, Lutris + builds « Latest » ; choix par jeu |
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
- comportement de fenêtre après lancement (réduire / quitter) ;
- préfixes par défaut : `~/Weeegus/Prefixes/<jeu>` (les anciens préfixes de `~/.local/share/Weeegus/prefixes`
  sont déplacés automatiquement au premier lancement ; un chemin personnalisé reste possible par jeu) ;
- **lancer dans le préfixe** : menu ⋮ d'un jeu Linux → « Lancer dans le préfixe » ouvre un sélecteur
  (dernier dossier visité, sinon `drive_c` du préfixe) puis lance l'exécutable choisi avec le Proton/UMU/Wine,
  le préfixe et les options Linux du jeu ;
- **navigation** : molette lissée (interpolation temporelle), **Ctrl + molette** lissé (zoom interpolé par
  paliers, sans rendu complet de la grille) et clic maintenu sur la page → curseur `grabbing`, glissement
  haut/bas pour défiler comme sur écran tactile (les clics sur boutons/cartes sans déplacement restent
  normaux ; un glissement n'active pas la carte) ;
- **explorateur de fichiers** : boutons Annuler / Ouvrir (ou Enregistrer) en **bas à droite**, et **dernier
  dossier visité mémorisé** (`cache/dialog-last-dir.txt`) d'une ouverture à l'autre ;
- suppression sécurisée (Linux) : trois choix explicites — **Enlever de Weeegus uniquement** (conserve jeu et
  préfixe), **Supprimer le Préfixe** (supprime le préfixe Wine, retire de Weeegus, conserve les fichiers du jeu),
  **Tout supprimer** (dossier du jeu mis à la **Corbeille** + préfixe supprimé + retrait de Weeegus) — double
  confirmation avec chemins affichés et protections (dossier personnel, données Weeegus, liens symboliques) ;
- radio : proxy HTTP local en flux (direct + HLS/m3u8 réécrit, playlists M3U/PLS, métadonnées) ;
- démarrage **direct** : pas de splash vidéo → lancement plus rapide ;
- **lancement au démarrage** : l'option « Général → Lancement au démarrage » crée ou retire le fichier XDG
  `~/.config/autostart/weeegus.desktop` (cible l'AppImage ou le binaire installé, mis à jour à chaque lancement) ;
- **médias sans gel** : en AppImage, les greffons GStreamer sont copiés vers un cache stable et le registre
  GStreamer est préchauffé en arrière-plan au démarrage (chemin de montage de l'AppImage différent à chaque
  lancement) — plus de blocage de plusieurs secondes au premier Live, à l'Easter Egg 2 de « À propos » ou au
  premier son.

## 3. Prérequis Linux

- Rust ≥ 1.77, `gcc`, `pkg-config`, `make`.
- Paquets de développement : `webkit2gtk-4.1`, `gtk3`, `libsoup3` (Arch : `webkit2gtk-4.1 gtk3 libsoup3` ;
  Debian/Ubuntu : `libwebkit2gtk-4.1-dev libgtk-3-dev libsoup-3.0-dev`).
- Runtime recommandé : `umu-launcher` (UMU), un build Proton (GE-Proton, Proton-CachyOS, DW-Proton…),
  `wine` (secours), `winetricks` (outils de préfixe), `mangohud`, `gamemode`, `ffmpeg` (covers animées),
  `systemd-inhibit` (No Sleep).
- **Médias dans la WebView (audio, radio, covers animées WebM)** : WebKitGTK utilise GStreamer. Sans son
  greffon `autoaudiosink`, WebKit plantait dès qu'un son ou une cover animée démarrait. Weeegus **embarque les
  73 greffons officiels `gst-plugins-good`** (autodetect/autoaudiosink, matroska, vpx, audio…) dans son binaire
  et les extrait automatiquement **sans root ni réseau** dans `~/.cache/weegus/gstreamer-1.0-<empreinte>` si
  aucun dossier complet n'est présent sur le système ou dans `~/.local/share/Weeegus/runtime/gstreamer-1.0`.
  Une réinitialisation des données ne supprime pas ces greffons. Le script facultatif
  `./scripts/setup-gstreamer-linux.sh` peut aussi les installer dans `runtime/gstreamer-1.0` (depuis le paquet
  embarqué du dépôt, sinon depuis le paquet officiel Arch/CachyOS avec vérification de signature ;
  `--uninstall` pour retirer). Sur Debian/Ubuntu :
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

**Livrable Linux** : l'**AppImage** (`dist/Weeegus_Rust_V*_x86_64.AppImage`, publiée dans les releases GitHub)
est le format de distribution recommandé ; le tarball ci-dessous reste disponible pour une installation
utilisateur classique. L'AppImage est construite sur CachyOS/Arch avec WebKitGTK 4.1 (2.54.5) et les plugins GStreamer
embarqués (`bundleMediaFramework`) : elle fonctionne sur les distributions disposant de glibc ≥ 2.44
(CachyOS/Arch et distributions récentes) sans installer WebKitGTK ni GStreamer. Le build Ubuntu 22.04
(WebKitGTK 2.44) s'est révélé beaucoup trop lent (~10 i/s) et n'est pas utilisé.

#### Compatibilité de l'AppImage Linux

| Élément | Compatibilité |
|---|---|
| Architecture | **x86_64** uniquement |
| Système | Linux avec **glibc ≥ 2.44** (vérifier avec `ldd --version`) |
| Distributions attendues | Arch et dérivés (CachyOS, EndeavourOS…), openSUSE Tumbleweed, dernières Fedora / rolling releases à jour |
| Non prises en charge actuellement | Ubuntu 22.04 et 24.04, Debian 12 et 13, SteamOS / Steam Deck, toute distribution avec glibc < 2.44 (erreur `GLIBC_2.44 not found`) |
| Affichage | Wayland recommandé (rendu GPU WebKitGTK) ; X11/XWayland fonctionne mais en rendu logiciel plus lent. **Écran 60 Hz** : animations à 60 i/s (la fréquence réelle est détectée automatiquement) ; écran 120 Hz : jusqu'à 120 i/s. Variables de secours : `WEEGUS_VBLANK_HZ=60`, `WEEGUS_DISABLE_VBLANK_SHIM=1` |
| Embarqué dans l'AppImage | WebKitGTK 4.1 2.54.5, GTK3, GStreamer 1.28.10, 196 plugins GStreamer + 73 `gst-plugins-good` de secours extraits au cache — rien à installer |
| Fourni par l'hôte | glibc / libstdc++ / libgcc, pilotes graphiques (Mesa ou NVIDIA : libgbm, libdrm, EGL/GL), serveur Wayland ou X11, audio PipeWire / PulseAudio / ALSA |
| Tarball (`install-linux.sh`) | Installation native : nécessite les paquets de la distribution (`webkit2gtk-4.1`, `gtk3`, `libsoup3`, GStreamer `good`/`bad`/`libav`) — voir Prérequis Linux |

Installation utilisateur (réversible, sans root) :

```bash
./scripts/install-linux.sh            # installe ~/.local/bin/weeegus + icône + entrée KDE/menu
./scripts/setup-gstreamer-linux.sh    # facultatif : copie les greffons GStreamer locaux dans runtime/ ; --uninstall pour retirer
./scripts/uninstall-linux.sh          # retire uniquement l'application (les données sont conservées)
```

Construction des livrables :

```bash
./scripts/build-release.sh                  # tarball Linux, archive source, AppImage (si cargo-tauri), manifeste de mise à jour, SHA256SUMS
./scripts/publish-release.sh --channel stable   # publication GitHub Releases (gh authentifié)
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
│   ├── updates.rs           # Canaux stable/beta, manifeste multi-paquets, téléchargement vérifié, installation Linux
│   ├── window.rs            # État fenêtre, dispositions LIVE/modal
│   └── paths.rs / atomic.rs / util.rs / state.rs
├── ui/                      # Interface (HTML/CSS/JS, 14 langues) + pont `weegus-shim.js`
├── tests/                   # Tests d'intégration Rust (données, sauvegarde, lancement, médias, mise à jour)
├── scripts/                 # Installation Linux, build de release, publication, lancement dev
├── docs/                    # Continuité et notes de version
└── icons/
```

L'interface appelle `window.weegus.*` : `ui/src/renderer/weegus-shim.js` traduit ces appels vers
les commandes Rust (`weegus_ipc`) et les événements Tauri. Les ajouts Rust-only sont exposés sous
`window.weegus.linux.*` (environnement Proton, actions de préfixe).

## 6. Tests et validation

- `cargo test` : **54 tests** — données/réglages/migrations, CRUD jeux + profil Linux, sauvegarde ZIP
  aller-retour et rejet d'archive corrompue, parseurs Steam/Heroic/RecompLauncher, lancement natif et
  commandes Proton/UMU, covers animées, radio/médias, et mise à jour (comparaison de versions, canaux
  d'installation AppImage/tarball/système/développement, manifeste multi-paquets, extraction
  d'archive contrôlée, empreinte SHA-256, remplacement atomique).
- `python3 scripts/check-locales.py` : **1219 clés × 14 langues**, 939 clés utilisées vérifiées.
- **Fenêtre** : taille, état maximisé et position (X11) mémorisés dans `data/window_state.json` ;
  sauvegarde à la fermeture, lors d'une mise à jour et à la sortie du mode Live / des modales ; les
  dimensions du mode Live ou maximisé ne remplacent jamais les dimensions normales. Sous Wayland, la
  position globale est gérée par le compositeur (non lisible/imposable par l'application) : la taille
  et l'état maximisé sont mémorisés, la position l'est sous X11/XWayland.
- Validations en conditions réelles (Linux Wayland, RTX 3090) :
  - performances : grille de 73–77 jeux à 54–60 i/s après conversion des médias en vignettes statiques
    (cache `source-artworks` 610 Mo → 25 Mo), accueil ~60 i/s, catégories 54–61 i/s, radio 57–60 i/s ;
  - mémoire : ~0,9 Go RSS pour les 3 processus WebKitGTK, stable après 40 changements de catégorie ;
  - affichage : rendu aligné sur écran 120 Hz (`requestAnimationFrame` à 120,0 i/s), vrais coins arrondis
    sous KDE Wayland, maximisation/restauration et 8 poignées de redimensionnement ;
  - interface : 14 langues vérifiées, section « Options de lancement Linux / Proton » (UMU, Proton, Wine,
    Lossless Scaling/LSFG-VK avec couche Vulkan 2.0.0 chargée), menus de retrait et suppression de préfixe,
    explorateur de fichiers, molette lissée et glissement tactile ;
  - médias : lecture des covers animées WebM VP9 en boucle, extraction automatique des greffons GStreamer
    embarqués, radio SomaFM en direct ;
  - launchers : scan réel Steam, Lutris, Faugus, Quiver (18 jeux, noms du catalogue), Decomp Buddy,
    RecompLauncher ; lancement de ports Quiver (`Jouer.sh`, `play.sh`, `triunit`…) ;
  - suppressions sécurisées : les 3 choix testés sur jeux factices ; les canaux destructeurs refusent les
    jeux provenant d'un launcher ;
  - mise à jour : manifeste public, paquets tarball et AppImage vérifiés (URL, tailles, SHA-256),
    installation/extraction testées unitairement.
- **Non testés ici** : exécution réelle de la version Windows (compilation CI Linux + Windows validée),
  lancement réel d'un `.exe` via UMU/Proton (nécessite un jeu), ajout de raccourci Steam sur un vrai compte,
  glisser-déposer natif sous Wayland, clic réel « Télécharger et installer » avec redémarrage automatique.

## 7. Limites connues

- **Retro Hub** : volontairement reporté (secondaire pour l'instant).
- **Steam Input Bridge** (SISR/VIIPER/USBIP, Windows) : non pris en charge ; la section « Manettes » est
  masquée sous Linux et affiche « non pris en charge » sous Windows.
- **Fournisseurs Windows natifs** (Epic, GOG, Amazon, EA, Ubisoft, Xbox, Battle.net, Rockstar, Riot, itch) :
  non pris en charge ; Steam, Heroic (Epic/GOG/Amazon) et RecompLauncher fonctionnent. Les tuiles restent
  visibles avec le bouton « Découvrir ce launcher ».
- **Artworks** : les logos SVG complexes ne sont pas repris ; le scraping SteamGridDB (5 familles,
  covers animées) et le repli sur les artworks officiels Steam (cover/hero/header/logo/icône) fonctionnent.
- **Position de fenêtre sous Wayland** : le protocole Wayland ne permet pas à une application de lire ou
  fixer sa position globale (c'est le compositeur KWin qui place la fenêtre). La taille, l'état maximisé
  et (sous X11/XWayland) la position sont mémorisés ; sous Wayland, la position est choisie par KWin.
- **Mise à jour** : automatique pour l'installation par tarball (`~/.local/bin/weeegus`) et pour l'AppImage
  (téléchargement HTTPS vérifié SHA-256 + empreinte de référence, remplacement atomique, redémarrage) ;
  Les paquets système sont mis à jour par leur gestionnaire et l'application l'indique sans rien
  télécharger. Une version de développement (`target/release`) refuse l'installation automatique.
  Sous Windows, l'installation automatique des mises à jour n'est pas encore disponible.
- **Options Faugus non reprises** : AddApp (`addapp.bat`), Discord RPC (champ conservé mais inactif),
  synchronisation cloud, téléchargement automatique des builds Proton (la détection des builds installés
  fonctionne). Le préfixe par défaut est `~/Weeegus/Prefixes/<jeu>` (non configurable globalement dans l'UI
  pour l'instant, chemin personnalisé possible par jeu).
- **GStreamer** : les greffons locaux (`runtime/gstreamer-1.0`) sont extraits du paquet officiel Arch/CachyOS
  et suivent la version système de GStreamer ; un jeu de secours `gst-plugins-good` (73 greffons, paquet
  officiel 1.28.10) est embarqué dans le binaire et extrait dans `~/.cache/weegus/gstreamer-1.0-…` si aucun
  dossier complet n'est trouvé. Sur une autre distribution, installer les paquets `good`/`bad`/`libav`.
- **Session X11** : le rendu WebKitGTK reste logiciel (DMA-BUF désactivé automatiquement pour éviter une page
  noire) ; privilégier Wayland pour la fluidité maximale.
- **Moniteur de jeu** : le suivi repose sur le processus lancé (et le focus de fenêtre) ; la détection fine
  des processus enfants Windows (`.bat` → moteur) n'est pas disponible.
- **Mémoire** : WebKitGTK reste un moteur multi-processus (Web + Network + UI) ; le total mesuré est
  d'environ 0,8–0,9 Go RSS (~0,55–0,65 Go PSS), loin des ~50–80 Mo d'un launcher GTK natif comme Faugus.
  Les covers de sources animées/géantes sont converties en vignettes statiques.
- **Launchers** : la détection Lutris/Faugus/Quiver/Decomp Buddy/RecompLauncher lit leurs fichiers de
  configuration locaux ; les jeux Lutris d'autres runners que wine/linux (émulateurs) ne sont pas repris ;
  pour Decomp Buddy, seuls les jeux dont un exécutable est trouvé sont listés ; pour Quiver, les couvertures
  locales (catalogue `games[].art` / `libraryArt`) ne sont pas importées automatiquement mais les noms de jeux
  corrects permettent à SteamGridDB de les récupérer. Les icônes monochromes sont des masques (SVG ou PNG
  alpha) : Decomp Buddy utilise un masque nuancé du raton laveur officiel. Les options Linux/Proton ne sont
  pas affichées pour ces jeux : Steam, Heroic et RecompLauncher lancent via leur propre commande ; Lutris,
  Faugus, Quiver et Decomp Buddy utilisent la configuration importée lors du dernier scan (relancer un scan
  après modification dans le launcher).
- **120 Hz** : le rendu à la fréquence de l'écran repose sur le correctif C embarqué
  (`native/weeegus_vblank.c`) et l'API WebKitFeature. Sous WebKitGTK 2.54.5 avec NVIDIA, `drmWaitVBlank`
  est refusé par le pilote : Weeegus simule un vblank à la fréquence de l'écran principal (limite : écrans
  multiples de fréquences différentes). Sur AMD/Intel, le vrai vblank noyau est utilisé. Désactivation
  possible : `WEEGUS_DISABLE_VBLANK_SHIM=1` ou `WEEGUS_KEEP_60FPS_CAP=1`. La transparence des coins n'a pas
  été testée sous Windows.
- **Effet étoilé** : le GIF animé d'origine n'est pas utilisé (il provoquait la disparition intermittente
  du calque sous WebKitGTK/Skia) ; le rendu stable (bokeh + reflets Holo) est conservé tel quel.

## Licence

Weeegus Launcher — Version native Rust est distribué sous licence **MIT** (voir `LICENSE`).
