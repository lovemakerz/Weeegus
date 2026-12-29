# Continuité — Weeegus Launcher édition Rust V0.5.4

> Note : cette note décrit la V0.5.4. La version courante est la **V0.5.15** (voir `CONTINUITE_RUST_V0.5.15.md`).

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295** (renderer HTML/CSS/JS conservé)
**Branche** : portage Rust natif **V0.5.4** (Linux + Windows). Numéro distinct de la série Windows.
**Précédente version livrée** : V0.5.3.

---

## 0. Correctifs V0.5.4 (retour utilisateur après V0.5.3)

### 1. Halo des cartes + crash au premier défilement
- `content-visibility: auto` ajouté en V0.5.3 sur `.game-card` appliquait une peinture contenue (paint
  containment) : le halo (`box-shadow` des covers, pseudo-éléments `::before/::after` de glow) était rogné,
  et le chargement différé des cartes pendant un vrai défilement molette faisait planter `WebKitWebProcess`
  (coredump SIGABRT constaté à 12:25). **Retiré** de `ui/src/renderer/styles/cards.css`.
- Vérifié : `content-visibility` = `visible`, halos/box-shadows présents, 70 événements de molette + 12
  changements de catégorie avec radio en lecture → aucun crash, 0 coredump.
- La cause du crash correspond aussi à un arrêt WebKit pendant la lecture radio (threads GStreamer) ;
  les greffons locaux restent chargés (73 plugins).

### 2. Défilement parfaitement lissé et « grab » au clic maintenu
- `ui/src/renderer/weegus-shim.js` :
  - **molette lissée** : interception des événements `wheel` sur tout conteneur défilable vertical,
    accumulation de la cible et interpolation exponentielle temporelle (`1 - exp(-dt/65 ms)`) via
    `requestAnimationFrame` ; fonctionne à 60/120/144 Hz ; respecte « Réduction des animations » ; laisse
    remonter l'événement aux extrémités ; s'arrête si l'utilisateur utilise la barre de défilement.
    Mesures : molette 600 px → 0, 108, 437, 563, 598, 600 px ; 3 × 120 px → 360 px exactement.
  - **clic maintenu = grab** : sur `mousedown` (hors boutons/champs/barres/contrôles), curseur `grabbing`,
    glissement vertical = `scrollTop = départ - Δy` (comme du tactile) ; les événements sans bouton enfoncé
    sont ignorés (pas de saut), un glissement supprime le clic suivant (pas de lancement de jeu involontaire).
    Mesures : 100 → 280 px vers le bas, 300 → 100 px vers le haut, clic post-glissement neutralisé.
- Aucun impact sur le glisser-déposer de fichiers, le déplacement de fenêtre ni les contrôles (sliders).

### 3. Lancer un programme dans le préfixe (menu d'un jeu Linux)
- `src/launch.rs` : `run_program_in_prefix()` clone le jeu, remplace la cible par le programme choisi
  (type `exe` pour .exe/.bat/.cmd/.msi/.com, `native` sinon), conserve le préfixe et les options Linux du
  jeu, construit la commande via `build_spec` et la lance détachée (journal `logs/game-logs/<jeu>-programme-prefixe/`).
  Si le runner du jeu était `native`/`steam` et que le programme est un exécutable Windows, le runner passe
  à `auto` (UMU/Proton/Wine).
- `src/handlers.rs` : canal `weegus:game:run-in-prefix` → boîte de dialogue (départ : `<préfixe>/drive_c`,
  filtre « Tous les fichiers ») puis lancement. Retour `{ok, pid, program, command}` ou `{cancelled:true}`.
- `weegus-shim.js` : `game.runInPrefix(gameId)`. `ui/src/renderer/ui/gameActions.js` : entrée de menu
  Linux « ▶ Lancer un programme dans le préfixe… » avec toast de résultat.
- Testé avec un faux Proton : menu présent, dialogue auto-accepté, commande
  `python3 fake-proton/proton run <prefix>/drive_c/Program Files/tool.exe`, `WINEPREFIX` et
  `STEAM_COMPAT_DATA_PATH` = préfixe du jeu, toast « Programme lancé : … ».

### 4. RecompLauncher Linux localisable
- `src/handlers.rs` `locate_recomp_dialog` : sous Linux, plus de filtre `.exe` — filtre « Tous les fichiers »
  (les exécutables Linux sont souvent sans extension) et validation élargie (nom contenant `recomp`, ou
  fichier exécutable, ou extension `.appimage/.sh/.run/.bin`). Sous Windows, comportement inchangé.
- `src/providers.rs` : `is_launcher_filename`/`validate_launcher_path` acceptent AppImage/binaire/script
  Linux ; candidats automatiques ajoutés (`~/Applications/RecompLauncher.AppImage`, `~/.local/bin/RecompLauncher`,
  `/opt/RecompLauncher/…`) ; emplacements de `library.json` élargis (`data/` portable, `X11 config
  com.recomplauncher.app/RecompLauncher/recomplauncher`, data XDG) ; `launchType` = `native` sous Linux
  pour un lanceur non `.exe` (évite de le passer à Proton).

### 5. Launchers Linux : nettoyage + ajout de Lutris et Faugus
- `src/providers.rs` :
  - `scan_lutris()` : lit `~/.local/share/lutris/games/*.yml` (et XDG/Flatpak), parse YAML minimal
    (`name`, `slug`, `runner`, `directory`, `game.exe/args/prefix/working_dir`, `wine.prefix`), reprend
    les runners wine/linux/proton/winesteam, copie la cover Lutris si présente, expose le profil Linux
    (préfixe, runner, GAMEID stable `umu-lutris-<slug>`), lancement `exe` ou `native`.
  - `scan_faugus()` : lit `~/.local/share/faugus-launcher/games.json` (nouveau chemin), l'ancien
    `~/.config/faugus-launcher/games.json` et le Flatpak ; reprend `gameid/title/path/prefix/
    launch_arguments/game_arguments/runner/cover/banner`, crée le profil Linux (préfixe, UMU, GAMEID
    `umu-<id>`), utilise la cover Faugus si trouvée.
  - `scan_all` sous Linux : liste active `steam, heroic, lutris, faugus, recomplauncher` uniquement ;
    les fournisseurs « planned » Windows-only ne sont plus ajoutés (cache et décoration `decorate_scan`).
  - `scan_recomp` : lanceur Linux natif (voir §4).
- `src/sources.rs` : `add_to_library` transmet désormais le profil `linux` du jeu source (préfixe/runner
  Lutris-Faugus conservé à l'ajout dans Weeegus).
- `src/settings_schema.rs` + `ui/src/shared/settingsSchema.js` : `SUPPORTED_STORE_IDS` inclut `lutris` et
  `faugus` (sinon la normalisation des réglages effaçait ces launchers de `enabledStores`/`storeOrder`).
- `ui/src/renderer/ui/sourceRail.js` : définitions filtrées par plateforme (Linux : Steam, Heroic, Lutris,
  Faugus, RecompLauncher ; Windows : liste d'origine), ordre Linux fixe, `getSourceCategories` utilise cet
  ordre, icônes/monogrammes L et F, URL de découverte Lutris/Faugus.
- **Launchers activés persistants** : un magasin activé n'est plus affiché comme désactivé lorsque la
  détection est momentanément indisponible (`visuallyActive = active && !userHidden`, tuile non grisée,
  clic toujours possible pour désactiver).

### 6. Vérifications V0.5.4

- `cargo test` : 14 réussis / 0 échec.
- Halo : `content-visibility: visible`, `contain: none`, box-shadow des covers présent.
- Molette lissée : 0→108→437→563→598→600 px ; 3×120 = 360 px.
- Glisser vertical : 100→280 px, 300→100 px, clic post-glissement neutralisé.
- 70 événements de molette + 12 changements de catégorie avec radio en lecture : vivant, 0 coredump.
- Faux HOME avec configs Lutris/Faugus/RecompLauncher : 5 tuiles Linux, toutes actives, Lutris/Faugus/
  RecompLauncher détectés avec 1 jeu chacun, catégories source et cartes visibles.
- Programme dans le préfixe : voir §3 (faux Proton).
- Non testés ici : Wayland souris réelle (même limite d'injection uinput), lancement réel d'un jeu Lutris/
  Faugus via Proton/UMU (commandes couvertes par les tests unitaires), build Windows.

## 1. Fichiers modifiés depuis V0.5.3

- Rust : `Cargo.toml`, `src/providers.rs`, `src/sources.rs`, `src/launch.rs`, `src/handlers.rs`,
  `src/settings_schema.rs`, `src/data.rs`.
- Renderer : `ui/src/renderer/weegus-shim.js`, `ui/src/renderer/ui/sourceRail.js`,
  `ui/src/renderer/ui/gameActions.js`, `ui/src/renderer/styles/cards.css`,
  `ui/src/shared/settingsSchema.js`.
- Docs / version : `README.md`, `docs/CONTINUITE_RUST_V0.5.4.md`, `docs/CONTINUITE_RUST_V0.5.3.md` (note),
  `version.json`, `.github/workflows/ci.yml`, `scripts/install-linux.sh`, `scripts/install-windows.ps1`,
  `scripts/build-release.sh`.

## 2. Limites

- WebKitGTK multi-processus : ~0,8–0,9 Go RSS au total (~0,55–0,65 Go PSS) ; pas comparable aux 50–80 Mo
  d'un launcher GTK natif.
- Launchers Windows-only retirés sous Linux ; les jeux Lutris d'émulateurs ne sont pas repris.
- Wayland : le geste souris réel (survol, glisser, molette) reste à confirmer par l'utilisateur ; les
  fonctions sont testées par événements DOM et sous X11.
- Windows non compilé sur ce poste (workflow CI fourni).

## 3. Livrables V0.5.4

- `dist/Weeegus_Rust_V0.5.4_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.4_Source.zip`
- `dist/Weeegus_Rust_V0.5.4_SHA256SUMS.txt`
