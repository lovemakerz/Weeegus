**Weeegus V0.5.23 — le panneau « Options de lancement Linux / Proton » passe au premier plan, et la version affichée est enfin la bonne.**

Weeegus réunit tes jeux Linux (Steam, Lutris, Heroic, Faugus…) dans une interface unique, locale et sans compte : jaquettes automatiques, catégories persistantes, options Proton/UMU, raccourcis Steam et suppression sécurisée. Cette version est une **bêta publique** : tes retours sont les bienvenus.

## 📥 Télécharger

| Fichier | Taille | Usage |
|---|---:|---|
| **[Weeegus_Rust_V0.5.23_x86_64.AppImage](https://github.com/lovemakerz/Weeegus/releases/download/v0.5.23/Weeegus_Rust_V0.5.23_x86_64.AppImage)** | ≈ 193 Mio | **Recommandé** — portable, rien à installer |
| [Weeegus_Rust_V0.5.23_Linux_x86_64.tar.gz](https://github.com/lovemakerz/Weeegus/releases/download/v0.5.23/Weeegus_Rust_V0.5.23_Linux_x86_64.tar.gz) | ≈ 26 Mio | Installation utilisateur classique |
| [Weeegus_Rust_V0.5.23_Source.zip](https://github.com/lovemakerz/Weeegus/releases/download/v0.5.23/Weeegus_Rust_V0.5.23_Source.zip) | ≈ 20 Mio | Code source (Rust, licence MIT) |
| [Weeegus_Rust_V0.5.23_SHA256SUMS.txt](https://github.com/lovemakerz/Weeegus/releases/download/v0.5.23/Weeegus_Rust_V0.5.23_SHA256SUMS.txt) | — | Empreintes SHA-256 |
| [version.json](https://github.com/lovemakerz/Weeegus/releases/download/v0.5.23/version.json) | — | Manifeste de mise à jour |

**Lancer l'AppImage :**

```bash
chmod +x Weeegus_Rust_V0.5.23_x86_64.AppImage
./Weeegus_Rust_V0.5.23_x86_64.AppImage
```

**Empreinte SHA-256 de l'AppImage :**

```text
2912d555dc0c45c3692e56854af3229691e240d42983d0f2ce177c26527f3007  Weeegus_Rust_V0.5.23_x86_64.AppImage
```

**Tarball (installation utilisateur, réversible, sans root) :**

```bash
mkdir weeegus && tar -xzf Weeegus_Rust_V0.5.23_Linux_x86_64.tar.gz -C weeegus
cd weeegus && ./scripts/install-linux.sh
# désinstallation : ./scripts/uninstall-linux.sh (les données sont conservées)
```

## 🆕 Nouveautés de la V0.5.23

- « Options de lancement Linux / Proton » s'ouvre désormais en surcouche ancrée en bas : l'Artwork Manager (zone média) n'est plus redimensionné (même taille au pixel près avant/après ouverture), il reste en arrière-plan derrière un voile assombri pendant que le panneau Linux passe au premier plan.
- Fermeture du panneau Linux par clic sur le voile (extérieur) ou touche Échap, en plus du clic sur son en-tête.
- La « Version installée » dans « À propos » est maintenant dynamique : elle affiche la version réelle de Weeegus (0.5.23) au lieu de « 0.4.295 » codé en dur, et se synchronise avec le contrôle de mise à jour.
- Inclut les V0.5.22 (Lancement au démarrage Linux), V0.5.21 (médias sans gel en AppImage) et V0.5.20 (artworks officiels Steam).

## 📌 Aussi dans cette version (V0.5.22 → V0.5.20)

- **V0.5.22 — Lancement au démarrage Linux** : l'option crée ou retire `~/.config/autostart/weeegus.desktop` et resynchronise le chemin de l'AppImage à chaque lancement.
- **V0.5.21 — Médias sans gel en AppImage** : les greffons GStreamer embarqués sont copiés vers un cache stable et préchauffés au démarrage. Premier média à froid : **2 092 ms → 49 ms**.
- **V0.5.20 — Artworks officiels Steam en repli** : quand SteamGridDB ne fournit aucun média, Weeegus récupère cover, hero, header, logo et icône depuis les artworks officiels Steam (AppID Steam).

## ✨ L'essentiel de Weeegus

- **Une seule bibliothèque** : Steam, Heroic (Epic/GOG/Amazon), Lutris, Faugus, Quiver Launcher, Decomp Buddy, RecompLauncher, plus tes jeux ajoutés à la main (`.exe`, `.sh`, AppImage, raccourcis).
- **Jaquettes automatiques** : SteamGridDB, repli artworks officiels Steam, covers animées, icônes extraites des `.exe`.
- **Catégories persistantes** : classe un jeu Lutris dans une catégorie Weeegus, désactive Lutris, le jeu reste classé. Catégorie « VR » → tag VR automatique dans Steam.
- **Options Linux / Proton** : UMU-Launcher, Proton direct, Wine, natif, Steam ; préfixe par jeu ; MangoHud, GameMode, Wayland, WOW64, OptiScaler, Lossless Scaling (LSFG-VK), choix du GPU, No Sleep, journaux, commandes avant/après, `winecfg`, `winetricks`.
- **Intégration Steam** : ajout/retrait de raccourcis (`shortcuts.vdf`), artworks dans la grille Steam.
- **Sécurité** : suppression en 3 choix (retirer de Weeegus / supprimer le préfixe / mettre le jeu à la corbeille), sauvegardes ZIP vérifiées SHA-256, mises à jour automatiques vérifiées.
- **Vie privée** : aucun compte, aucun identifiant, aucune télémétrie. Tout reste local.
- **Confort** : 14 langues, thèmes, 60/120 i/s sous Wayland, molette lissée, mode portable, radio & musique intégrées.

## 💻 Compatibilité

- **Architecture** : x86_64 uniquement.
- **Système** : Linux avec **glibc ≥ 2.44** (vérifier avec `ldd --version`).
- **Distributions attendues** : Arch et dérivés (CachyOS, EndeavourOS…), openSUSE Tumbleweed, Fedora récent et rolling releases à jour.
- **Pas encore prises en charge** : Ubuntu 22.04/24.04, Debian 12/13, SteamOS / Steam Deck (glibc < 2.44 → erreur `GLIBC_2.44 not found`).
- **Affichage** : Wayland recommandé (rendu GPU) ; X11/XWayland fonctionne en rendu logiciel plus lent.
- **Embarqué dans l'AppImage** : WebKitGTK 4.1, GTK3, GStreamer + plugins — rien à installer.
- **Pour les jeux Windows** : `umu-launcher` (recommandé) et un build Proton (GE-Proton, Proton-CachyOS, DW-Proton…) ou Wine. Facultatif : `mangohud`, `gamemode`, `winetricks`, `ffmpeg`, `systemd-inhibit`.

## 🧪 Aide à tester

Ce que j'aimerais valider avec vous :

- lancement réel de jeux Windows via **UMU/Proton** (NVIDIA/AMD, Wayland/X11) ;
- détection de vos bibliothèques **Steam, Lutris, Heroic, Faugus, Quiver, Decomp Buddy, RecompLauncher** ;
- **ajout de raccourci Steam** sur un vrai compte (tag VR, artworks) ;
- ergonomie, lenteurs, bugs graphiques.

Pour un retour utile : **distro + version**, **GPU et session (Wayland/X11)**, le **launcher concerné**, les **étapes** et les logs (`~/.local/share/Weeegus/logs/`).

## ⚠️ Limites connues

- Options Linux/Proton disponibles pour les jeux **ajoutés manuellement** ; les jeux détectés dans un launcher restent configurés et lancés par ce launcher.
- Version **Windows** présente dans le code mais non validée en conditions réelles ; priorité Linux.
- Non pris en charge : Steam Input Bridge, Retro Hub (reporté).
- WebKitGTK reste multi-processus : ≈ 0,8–0,9 Go RSS en usage.

## 💬 Retours

- **Bugs / suggestions** : [issues GitHub](https://github.com/lovemakerz/Weeegus/issues)
- **Documentation technique** : [docs/README_TECHNIQUE.md](https://github.com/lovemakerz/Weeegus/blob/main/docs/README_TECHNIQUE.md)
- **Toutes les versions** : [github.com/lovemakerz/Weeegus/releases](https://github.com/lovemakerz/Weeegus/releases)

Weeegus est un projet libre sous **licence MIT**. Merci pour votre aide !
