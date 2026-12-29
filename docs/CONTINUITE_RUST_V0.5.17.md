# Continuité — Weeegus Launcher édition Rust V0.5.17

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.17** (Linux + Windows). **Précédente version livrée** : V0.5.16.
**Hors périmètre** : version Windows mise de côté à la demande (« on met de côté la version Windows pour le moment »).

---

## 0. Nouveauté V0.5.17 — Flatpak (phase 2)

### Demande utilisateur
« On met de côté la version Windows pour le moment, continue celle de Linux, go pour le Flatpak. »
Décisions précédentes appliquées : dépôt public `lovemakerz/Weeegus` (licence MIT), ID Flatpak
`io.github.lovemakerz.Weeegus`, canal **auto-hébergé puis Flathub**, priorité mise à jour/tarball/AppImage
déjà livrée en V0.5.16.

### Ce qui a été intégré

1. **Module Rust `src/flatpak.rs`** :
   - `is_flatpak()` : détection `/.flatpak-info` ou `FLATPAK_ID` ;
   - `host_tool(nom)` : hors Flatpak, `which::which` ; dans Flatpak, résolution sur le **PATH de l'hôte** via
     `flatpak-spawn --host /bin/sh -c 'command -v "$1"'` avec cache mémoire (les chemins retournés sont des
     chemins d'hôte utilisables avec `flatpak-spawn`) ;
   - `host_command(programme, args, env, env_remove, cwd)` : construit `flatpak-spawn --host` avec
     `--env=CLÉ=VALEUR`, `--unset-env=CLÉ` et, si `cwd` est fourni, `sh -c 'cd "$1" || exit 125; shift; exec "$@"'` ;
   - `open_target(cible)` : ouvre URL/dossiers via `flatpak-spawn --host xdg-open` dans le sandbox, sinon `open`.
   - 3 tests unitaires (commande hôte avec/sans cwd, résolution hors Flatpak).

2. **Adaptation du lancement (`src/launch.rs`)** :
   - outils résolus sur l'hôte via `flatpak::host_tool` : `wine`/`wine64`/`wine-stable`/`wine-cachyos`,
     `umu-run`, `systemd-inhibit`, `gamemoderun`, `mangohud`, `steam`, `python3` (Proton direct),
     `winetricks` (outils de préfixe) — les outils du runtime GNOME (python3, ffmpeg) ne sont pas utilisés
     pour lancer les jeux ;
   - `spawn_spec` : dans Flatpak, le lancement (UMU, Proton, Wine, natif, wrappers) est enveloppé dans
     `flatpak-spawn --host` avec les variables calculées (`PROTONPATH`, `WINEPREFIX`, `GAMEID`, `LSFG_*`…),
     le dossier de travail et les variables à retirer (`DISABLE_LSFGVK`, `VK_LOADER_LAYERS_DISABLE`) ;
     les URL/protocoles et `steam://` sont ouverts sur l'hôte (`xdg-open` / `steam`) ;
   - `run_program_in_prefix` : `open` → `flatpak::open_target`, `init`/`winecfg`/`winetricks` → enveloppés
     `flatpak-spawn --host` (ou hôte) ;
   - couche LSFG-VK privée : en Flatpak, `~/.local/share` de l'hôte est aussi scanné
     (`mpv-lsfg/runtime-current/implicit` et `runtime-*/implicit`).
3. **Configurations des launchers (`src/providers.rs`)** : `xdg_config_home_dir()` / `xdg_data_home_dir()`
   pointent vers `~/.config` et `~/.local/share` de l'hôte dans Flatpak (au lieu de `~/.var/app/<id>/…`),
   résolution des binaires Heroic/Lutris/Faugus/Quiver/Decomp Buddy via `host_tool`.
4. **Ouvertures et hooks (`src/handlers.rs`)** : `open::that_detached` remplacé par `flatpak::open_target`
   (liens externes, dossier de données, dossier de mise à jour, révélation de fichier) ; hooks shell
   pré/post-lancement exécutés sur l'hôte en Flatpak.
5. **Mises à jour** : le canal `flatpak` déjà géré par `src/updates.rs` (détecté via `/.flatpak-info`) ne
   télécharge rien et affiche « mises à jour gérées par Flatpak ».
6. **Fichiers Flatpak (`flatpak/`)** :
   - `io.github.lovemakerz.Weeegus.yml` : runtime `org.gnome.Platform//51`, SDK `org.gnome.Sdk`, extension
     `org.freedesktop.Sdk.Extension.rust-stable//26.08`, source git `lovemakerz/Weeegus` tag `v0.5.17`,
     `cargo-sources.json`, build `cargo build --release --offline --locked`, installation binaire/icônes
     32/128/256/512 `.desktop`/metainfo/licence ;
   - `finish-args` : réseau, IPC, Wayland + fallback X11, pulseaudio, `device=dri`, `device=all`,
     `filesystem=home`, `/mnt`, `/run/media`, pipewire (ro), `talk-name=org.freedesktop.Flatpak`,
     `allow=devel`, `allow=multiarch`, `allow=per-app-dev-shm` ;
   - `io.github.lovemakerz.Weeegus.metainfo.xml` (AppStream, licence MIT, branding, release 0.5.17) ;
   - `io.github.lovemakerz.Weeegus.desktop` (validé `desktop-file-validate`) ;
   - `cargo-sources.json` : 1035 sources générées depuis `Cargo.lock` par `flatpak-cargo-generator.py` ;
   - `flathub.json` : `only-arches: ["x86_64"]` ; `flatpak/README.md` (build, dépôt, Flathub).
7. **Script `scripts/build-flatpak.sh`** : `flatpak-builder --default-branch=stable --repo=dist/flatpak/repo`,
   `flatpak build-update-repo --generate-static-deltas --prune`, bundle
   `dist/flatpak/Weeegus_Rust_V<version>_x86_64.flatpak`, `.flatpakrepo` (`GPGVerify=false`, URL GitHub Pages
   `https://lovemakerz.github.io/Weeegus/repo/`), option `--local` (sources de travail via `git ls-files`),
   ajout de l'empreinte du bundle au fichier `SHA256SUMS`.
8. **Publication** : `scripts/publish-release.sh` inclut le bundle Flatpak ; `.github/workflows/release.yml`
   n'est plus déclenché par les tags (publication manuelle via `workflow_dispatch` ou script local) pour
   éviter qu'une release soit écrasée par le workflow après publication locale.
9. **Documentation** : README public réécrit (voir V0.5.16/commit `f8ed88c`) — « Version native Rust de
   Weeegus Launcher », sans historique de versions ni référence Windows ; section Flatpak ajoutée
   (bundle, dépôt auto-hébergé, construction, données `~/.var/app/...`, préfixes partagés).

### Fichiers modifiés / créés
- `src/flatpak.rs` (nouveau), `src/lib.rs`, `src/launch.rs`, `src/providers.rs`, `src/handlers.rs`
- `flatpak/io.github.lovemakerz.Weeegus.yml`, `.metainfo.xml`, `.desktop`, `cargo-sources.json`,
  `flathub.json`, `README.md`
- `scripts/build-flatpak.sh` (nouveau), `scripts/build-release.sh`, `scripts/publish-release.sh`,
  `scripts/install-linux.sh`, `scripts/install-windows.ps1`
- `.github/workflows/release.yml`, `.gitignore`
- `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, `README.md`
- `docs/CONTINUITE_RUST_V0.5.17.md`, `docs/RELEASE_NOTES_V0.5.17.md`

### Vérifications
- `cargo test` : **50 réussis / 0 échec** (23 bibliothèque dont 3 Flatpak, 6 fournisseurs, 3 lancement, 18 mise à jour).
- `python3 scripts/check-locales.py` : 1220 clés × 14 langues OK.
- `desktop-file-validate` et `appstreamcli validate` : OK.
- **Build Flatpak** (`flatpak-builder`, GNOME 51 + rust-stable 26.08) : succès (compilation release 2 min 13 s).
- **Bundle** : `Weeegus_Rust_V0.5.17_x86_64.flatpak` (≈ 25 Mo) construit et installé en utilisateur.
- **Sandbox** : `HOME=/home/lovemakerz`, `XDG_DATA_HOME=/home/lovemakerz/.var/app/io.github.lovemakerz.Weeegus/data` ;
  `flatpak-spawn --host sh -c 'echo HOST_OK; command -v steam; command -v umu-run; command -v wine; command -v mangohud'`
  renvoie `HOST_OK` et `/usr/bin/steam`, `/usr/bin/umu-run`, `/usr/bin/wine`, `/usr/bin/mangohud`.
- **Lancement applicatif** (mode portable de test `WEEGUS_PORTABLE_ROOT=~/.cache/weeegus-flatpak-test`) :
  processus `weeegus` + `WebKitNetworkProcess` + `WebKitWebProcess` actifs dans le sandbox, correctif vblank
  chargé (`vblank logiciel à 119,99 Hz`), données/caches créés dans la racine portable, fermeture propre
  (`flatpak kill`).
- **Dépôt non signé** : `flatpak remote-add --user --if-not-exists weeegus-test <fichier .flatpakrepo>`
  (GPGVerify=false) puis `flatpak remote-ls` liste l'application.
- **Publication GitHub** : V0.5.17 publiée (release *latest*) avec 6 assets — tarball 27 395 059 o,
  AppImage 138 897 912 o, source 21 013 997 o, bundle Flatpak 25 443 128 o, `version.json` (2 357 o,
  identique au manifeste local, paquets `linux-tarball` + `linux-appimage`, HEAD 200 et tailles conformes),
  `SHA256SUMS` (504 o). `scripts/publish-release.sh` inclut le bundle Flatpak.
- **Dépôt auto-hébergé (GitHub Pages)** : branche `gh-pages` poussée (`repo/` + `index.html` + `.flatpakrepo`),
  Pages actif sur `https://lovemakerz.github.io/Weeegus/` ; `repo/summary` et
  `repo/io.github.lovemakerz.Weeegus.flatpakrepo` répondent HTTP 200. Test réel :
  `flatpak remote-add --user weeegus https://lovemakerz.github.io/Weeegus/repo/io.github.lovemakerz.Weeegus.flatpakrepo`
  → `remote-ls` liste `io.github.lovemakerz.Weeegus` branche `stable` → `flatpak install --user weeegus
  io.github.lovemakerz.Weeegus` installe la 0.5.17 (Origin `weeegus`) → lancement dans le sandbox OK
  (processus unique, WebKitGTK, logs vblank). Le remote `weeegus` est ajouté sur le poste et l'application
  y est installée depuis le dépôt public.

### Limites / non testé
- **Lancement réel d'un jeu depuis l'interface Flatpak** (UMU/Proton/Wine) non joué : la résolution des
  outils hôte, `flatpak-spawn --host` et le lancement de l'application dans le sandbox sont vérifiés
  séparément ; le parcours complet clic « Jouer » → jeu sur l'hôte reste à valider.
- **Dialogue de fichiers GTK** dans le sandbox non testé ; **migration automatique** des données natives
  (`~/.local/share/Weeegus`) vers `~/.var/app/io.github.lovemakerz.Weeegus/data/Weeegus` non implémentée
  (copie manuelle ou export/import de sauvegarde).
- **Flathub** : non soumis (le dépôt auto-hébergé est en place). Rappel politique : le manifeste et la PR
  de soumission ne doivent pas être générés par une IA (à rédiger par le mainteneur) ; captures d'écran et
  métadonnées complètes à ajouter dans le dépôt de soumission. Le dépôt auto-hébergé est **non signé GPG**
  (`GPGVerify=false`) ; une clé GPG pourra être ajoutée plus tard.
- **Windows** : mis de côté (aucune modification Windows dans cette version en dehors de la compilation
  déjà validée en CI).
- AppImage : construite avec `cargo-tauri` (installé dans `/tmp/opencode/tauri-cli`) ; toujours dépendante
  de `webkit2gtk-4.1`/GTK3 sur le système cible.

### Livrables V0.5.17
- `dist/Weeegus_Rust_V0.5.17_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.17_x86_64.AppImage`
- `dist/Weeegus_Rust_V0.5.17_Source.zip`
- `dist/flatpak/Weeegus_Rust_V0.5.17_x86_64.flatpak`
- `dist/flatpak/repo/` (dépôt ostree auto-hébergé) et `dist/flatpak/io.github.lovemakerz.Weeegus.flatpakrepo`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.17_SHA256SUMS.txt`
- Dépôt Flatpak en ligne : https://lovemakerz.github.io/Weeegus/repo/io.github.lovemakerz.Weeegus.flatpakrepo
- Release GitHub : https://github.com/lovemakerz/Weeegus/releases/tag/v0.5.17
