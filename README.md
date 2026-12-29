<div align="center">

# Weeegus

**Le launcher Linux qui rassemble tous tes jeux, sans te demander de compte.**

Steam · Lutris · Heroic · Faugus · Quiver · Decomp Buddy · RecompLauncher · jeux manuels

[![Version](https://img.shields.io/github/v/release/lovemakerz/Weeegus?label=version&color=6C5CE7)](https://github.com/lovemakerz/Weeegus/releases/latest)
![Linux x86_64](https://img.shields.io/badge/Linux-x86_64-2ea44f?logo=linux&logoColor=white)
![Rust + Tauri 2](https://img.shields.io/badge/backend-Rust%20%2B%20Tauri%202-000000?logo=rust&logoColor=white)
![Licence MIT](https://img.shields.io/badge/licence-MIT-blue)

[**⬇️ Télécharger l'AppImage**](https://github.com/lovemakerz/Weeegus/releases/latest) · [Signaler un bug](https://github.com/lovemakerz/Weeegus/issues) · [Documentation technique](docs/README_TECHNIQUE.md)

</div>

---

Weeegus réunit tes jeux **déjà installés** dans une interface moderne : il lit les bibliothèques de tes launchers, ajoute tes jeux manuels et récupère automatiquement jaquettes, logos et fonds. **Aucun compte, aucun identifiant, aucune télémétrie** : tout reste en local. Seuls les artworks, les mises à jour (et la radio si tu l'écoutes) utilisent le réseau.

> **Bêta publique — testeurs bienvenus.** Dis ce qui marche ou ce qui casse dans les [issues GitHub](https://github.com/lovemakerz/Weeegus/issues).

## 📸 Aperçu

> **À compléter avant diffusion :** dépose les médias dans `docs/media/` (voir la check-list `docs/media/README.md`), puis décommente le bloc ci-dessous.

<!--
<p align="center">
  <img src="docs/media/demo.gif" alt="Weeegus : bibliothèque de jeux, jaquettes et lancement" width="820">
</p>

| Options Linux / Proton | Catégories & tags Steam | Suppression sécurisée |
|:---:|:---:|:---:|
| <img src="docs/media/linux-options.png" alt="Options de lancement Linux / Proton" width="280"> | <img src="docs/media/categories.png" alt="Catégories Weeegus et tags Steam" width="280"> | <img src="docs/media/safe-delete.png" alt="Suppression sécurisée en trois choix" width="280"> |
-->

## 🎯 Ce que Weeegus change

- **Une seule bibliothèque** — Steam, Heroic (Epic/GOG/Amazon), Lutris, Faugus, Quiver Launcher, Decomp Buddy, RecompLauncher, plus tes jeux ajoutés à la main (`.exe`, `.sh`, AppImage, raccourcis). Favoris, masquage, alias et temps de jeu cumulé.
- **Des jaquettes sans effort** — SteamGridDB (cover, hero, header, logo, icône, covers animées), repli sur les artworks officiels Steam, icônes extraites des `.exe`. Tu ajoutes un fichier, Weeegus déduit le nom du jeu et va chercher le reste.
- **Tes catégories te suivent** — classe un jeu Lutris dans une catégorie Weeegus, désactive Lutris : le jeu reste classé. À l'ajout dans Steam, la catégorie « VR » devient automatiquement le tag VR.
- **Le confort Linux** — UMU-Launcher, Proton, Wine ou natif ; préfixe par jeu ; MangoHud, GameMode, Wayland, WOW64, OptiScaler, Lossless Scaling (LSFG-VK), choix du GPU, No Sleep, journaux Proton, commandes avant/après. Pour les jeux détectés dans un launcher, les options Linux/Proton restent gérées par ce launcher.
- **Sans mauvaise surprise** — suppression sécurisée en 3 choix (retirer de Weeegus / supprimer le préfixe / mettre le jeu à la corbeille), sauvegardes ZIP vérifiées, mises à jour automatiques vérifiées (AppImage et tarball).

## 🧩 Fonctionnalités en détail

| Domaine | Ce que ça fait |
|---|---|
| **Bibliothèque** | Détection Steam (VDF/ACF), Heroic, Lutris, Faugus, Quiver Launcher, Decomp Buddy, RecompLauncher ; ajout manuel `.exe`, `.bat`, `.cmd`, `.sh`, `.desktop`, `.AppImage`, `.url`, `.lnk` ; favoris, masquage, alias ; temps de jeu cumulé (Linux). |
| **Artworks** | Recherche SteamGridDB (5 familles + covers animées WebM/WebP), repli sur les artworks officiels Steam, extraction d'icônes `.ico`/`.exe` (ressources PE), Artwork Manager, cache local. |
| **Catégories & Steam** | Catégories Weeegus persistantes même si le launcher d'origine est désactivé ; ajout/retrait de raccourcis Steam (`shortcuts.vdf`) ; tag VR automatique ; artworks déposés dans la grille Steam. |
| **Linux / Proton** | Moteur `Auto` (UMU recommandé), UMU-Launcher, Proton direct, Wine, natif, Steam ; détection des builds Proton (Steam, Heroic, Lutris) ; préfixe dédié ou personnalisé ; MangoHud, GameMode, SDL, Wayland, WOW64, OptiScaler, LSFG-VK ; sélection GPU (DRI_PRIME, MESA_VK_DEVICE_SELECT, Prime NVIDIA) ; No Sleep ; journaux Proton ; commandes pré/post-lancement ; GAMEID UMU ; outils de préfixe (`winecfg`, `winetricks`, initialisation) ; « Lancer dans le préfixe ». |
| **Sécurité & données** | Suppression sécurisée avec protections (dossier personnel, données Weeegus, liens symboliques) ; sauvegarde/restauration ZIP/ZIP64 avec manifeste, SHA-256 par fichier, staging + rollback ; sauvegardes automatiques ; mode portable. |
| **Confort** | 14 langues, thèmes et animations, rendu fluide 60/120 i/s sous Wayland, molette lissée et défilement tactile, lancement au démarrage, mise à jour intégrée, radio & Weeegus Music avec pause automatique en jeu, quelques extras (mini-jeux, easter eggs). |

## 🚀 Comment ça marche

1. **Lance l'AppImage** — rien à installer d'autre : WebKitGTK et GStreamer sont embarqués.
2. **Active tes launchers** (Steam, Lutris, Heroic, Faugus…) ou **ajoute un jeu** en choisissant son exécutable.
3. **Weeegus détecte, nomme et illustre** — jaquettes et logos sont récupérés automatiquement, puis rangés dans tes catégories.
4. **Configure et joue** — options Linux/Proton par jeu, préfixe dédié, puis lancement en un clic.

## ⬇️ Télécharger et installer

**[Dernière version sur GitHub Releases](https://github.com/lovemakerz/Weeegus/releases/latest)** — version actuelle : **V0.5.23**.

| Fichier | Usage |
|---|---|
| `Weeegus_Rust_V*_x86_64.AppImage` | **Recommandé.** Portable, rien à installer (~200 Mo). |
| `Weeegus_Rust_V*_Linux_x86_64.tar.gz` | Installation utilisateur classique (`~/.local/bin` + menu KDE, réversible, sans root). |
| `Weeegus_Rust_V*_Source.zip` / dépôt | Code source (Rust, licence MIT). |
| `Weeegus_Rust_V*_SHA256SUMS.txt` | Empreintes SHA-256 des fichiers. |

**AppImage :**

```bash
chmod +x Weeegus_Rust_V*_x86_64.AppImage
./Weeegus_Rust_V*_x86_64.AppImage
```

**Tarball (installation utilisateur) :**

```bash
mkdir weeegus && tar -xzf Weeegus_Rust_V*_Linux_x86_64.tar.gz -C weeegus
cd weeegus && ./scripts/install-linux.sh
# désinstallation : ./scripts/uninstall-linux.sh (les données sont conservées)
```

**Vérifier l'empreinte :**

```bash
sha256sum Weeegus_Rust_V*_x86_64.AppImage
# comparer avec la ligne correspondante de Weeegus_Rust_V*_SHA256SUMS.txt
```

### Compatibilité de l'AppImage

| Élément | Compatibilité |
|---|---|
| Architecture | **x86_64** uniquement |
| Système | Linux avec **glibc ≥ 2.44** — vérifier avec `ldd --version` |
| Distributions attendues | Arch et dérivés (CachyOS, EndeavourOS…), openSUSE Tumbleweed, Fedora récent et rolling releases à jour |
| **Pas encore pris en charge** | Ubuntu 22.04/24.04, Debian 12/13, SteamOS / Steam Deck (glibc < 2.44 → erreur `GLIBC_2.44 not found`) |
| Affichage | **Wayland recommandé** (rendu GPU, 60/120 i/s) ; X11/XWayland fonctionne en rendu logiciel plus lent |
| Embarqué dans l'AppImage | WebKitGTK 4.1, GTK3, GStreamer + plugins : rien à installer |
| Fourni par l'hôte | glibc / libstdc++ / libgcc, pilotes graphiques (Mesa ou NVIDIA), serveur Wayland ou X11, audio PipeWire / PulseAudio / ALSA |

Pour lancer des jeux Windows, Weeegus s'appuie sur ce qui est installé sur ta machine : **`umu-launcher`** (recommandé) et un build **Proton** (GE-Proton, Proton-CachyOS, DW-Proton…), ou **Wine** en secours. Facultatif : `mangohud`, `gamemode`, `winetricks`, `ffmpeg`, `systemd-inhibit`.

## 🧪 Bêta : ce que j'aimerais valider avec vous

- le **lancement réel de jeux Windows via UMU/Proton** sur différentes configurations (NVIDIA/AMD, Wayland/X11) ;
- la **détection de vos bibliothèques** Steam, Lutris, Heroic, Faugus, Quiver, Decomp Buddy, RecompLauncher ;
- l'**ajout de raccourci Steam sur un vrai compte** (tag VR, artworks dans la grille) ;
- le ressenti général : lisibilité, ergonomie, lenteurs, bugs graphiques.

Pour un retour utile, indiquez : **distro + version**, **GPU et session (Wayland/X11)**, le **launcher concerné**, les **étapes** et le message d'erreur ou les logs (`~/.local/share/Weeegus/logs/`). Ouvrez une [issue GitHub](https://github.com/lovemakerz/Weeegus/issues).

## 🦀 Sous le capot

- **Backend Rust**, application **Tauri 2** (WebKitGTK sous Linux) — pas d'Electron.
- Interface HTML/CSS/JS, **14 langues** (1 219 clés par langue, 939 clés utilisées vérifiées).
- **54 tests Rust** (données, sauvegardes, parseurs de launchers, lancement, médias, mises à jour).
- Détails techniques, architecture et résultats de tests : [`docs/README_TECHNIQUE.md`](docs/README_TECHNIQUE.md).

## ⚠️ Limites connues

- **AppImage** : limitée aux distributions avec **glibc ≥ 2.44** (pas Ubuntu/Debian/Steam Deck pour l'instant) ; le tarball nécessite les paquets système (`webkit2gtk-4.1`, `gtk3`, `libsoup3`, GStreamer).
- **Options Linux/Proton** : disponibles pour les jeux ajoutés manuellement ; pour les jeux issus d'un launcher, la configuration reste celle du launcher d'origine.
- **Windows** : une base de code existe, mais elle n'est pas validée en conditions réelles ; la priorité actuelle est Linux.
- **Non pris en charge** : Steam Input Bridge (SISR/VIIPER/USBIP) et Retro Hub (reporté).
- **Mémoire** : WebKitGTK reste multi-processus (≈ 0,8–0,9 Go RSS en usage), plus gourmand qu'un launcher GTK natif.

## 📄 Licence

Weeegus est distribué sous licence **MIT** — voir [LICENSE](LICENSE). Les marques, jaquettes et artworks appartiennent à leurs propriétaires respectifs.

<details>
<summary><strong>English summary</strong></summary>

Weeegus is a local-first **Linux game launcher written in Rust** (Tauri 2 backend, AppImage). It gathers games from Steam, Heroic, Lutris, Faugus, Quiver, Decomp Buddy and RecompLauncher, plus manually added `.exe`/`.sh`/AppImage games, fetches artwork automatically (SteamGridDB, official Steam fallback) and keeps your Weeegus categories even when a source launcher is disabled. It includes Linux/Proton options (UMU, Proton, Wine, MangoHud, GameMode, LSFG-VK, OptiScaler…), Steam shortcut integration, safe deletion and verified backups. **No account, no login, no telemetry.** Current AppImage requires x86_64 Linux with **glibc ≥ 2.44** (Arch/CachyOS, openSUSE Tumbleweed, recent Fedora); Ubuntu 22.04/24.04, Debian 12/13 and SteamOS are not supported yet. MIT licensed.

</details>
