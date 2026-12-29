# Continuité — Weeegus Launcher édition Rust V0.5.15

**Date** : 29 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.15** (Linux + Windows). **Précédente version livrée** : V0.5.14.

---

## 0. Nouveauté V0.5.15 — Lossless Scaling / génération d’images (Frame Gen, LSFG-VK)

### Demande utilisateur
« Il manque un élément important qui est présent sur Faugus Launcher : l’ajout de l’option de Frame Gen avec
Lossless Scaling. Il faut l’intégrer, faire une détection automatique de la .dll et offrir la possibilité de
définir le chemin manuellement. »

### Ce qui a été intégré
1. **Bloc « Lossless Scaling (Frame Generation / LSFG-VK) »** dans les options Linux / Proton de l’éditeur
   de jeu (même logique que le panneau Lossless Scaling de Faugus) :
   - case d’activation par jeu (`losslessEnabled`) ;
   - fichier DLL (`losslessDll`) avec **détection automatique** et **bouton Parcourir** pour choisir
     manuellement `lsfg-vk.dll` ou `Lossless.dll` (dialogue natif GTK/rfd filtré sur `*.dll`) ;
   - **multiplicateur d’images** (2 à 20, défaut 2) ;
   - **échelle de flux** (25 à 100 %, défaut 100 → `0.25` à `1.00`) ;
   - **mode performance** (`LSFGVK_PERFORMANCE_MODE`) ;
   - **mode HDR** (`LSFG_HDR_MODE`) ;
   - **mode de présentation** : VSync/FIFO (défaut), Mailbox, Immediate ;
   - ligne de statut en direct : DLL + couche LSFG-VK détectées / manquantes (vert ou avertissement).
2. **Détection automatique de la DLL** (`src/launch.rs`, `detect_lossless_dll`) :
   - parcourt les racines Steam connues (native, `~/.steam`, Flatpak Steam, `/usr/share/steam`…) puis les
     bibliothèques déclarées dans `steamapps/libraryfolders.vdf` (autres disques inclus) ;
   - cherche `steamapps/common/Lossless Scaling/lsfg-vk.dll` (attendu par LSFG-VK 2.x) puis
     `Lossless.dll` (LSFG-VK 1.x / Faugus) ;
   - sur ce poste : `/home/lovemakerz/.steam/root/steamapps/common/Lossless Scaling/lsfg-vk.dll`.
3. **Détection de la couche Vulkan LSFG-VK** (`detect_lsfg_layer`) :
   - dossiers implicites standard (`/usr/share/vulkan/implicit_layer.d`,
     `~/.local/share/vulkan/implicit_layer.d`, `XDG_DATA_DIRS`, etc.) ;
   - runtime privés dans `~/.local/share` (ex. `mpv-lsfg/runtime-current/implicit`, `runtime-*/implicit`
     ou tout dossier contenant un manifeste `VK_LAYER_LSFGVK_frame_generation` valide dont la bibliothèque
     existe) ;
   - sur ce poste : `~/.local/share/mpv-lsfg/runtime-current/implicit/VkLayer_LSFGVK_frame_generation.json`
     (couche 2.0.0).
4. **Injection au lancement** (`apply_lossless_environment` / `insert_lossless_env` dans `build_linux_spec`) :
   - variables Faugus-compatibles : `LSFG_LEGACY=1`, `LSFGVK_ENV=1`,
     `LSFGVK_DLL_PATH` + `LSFG_DLL_PATH`, `LSFGVK_MULTIPLIER` + `LSFG_MULTIPLIER`,
     `LSFGVK_FLOW_SCALE` + `LSFG_FLOW_SCALE` (format `0.85`, `1.00`…),
     `LSFGVK_PERFORMANCE_MODE` + `LSFG_PERFORMANCE_MODE` (`0`/`1`), `LSFG_HDR_MODE`,
     `LSFG_EXPERIMENTAL_PRESENT_MODE` ;
   - couche moderne : `LSFGVK_OVERRIDE_PRESENT_MODE` (`1` en FIFO, `0` pour Mailbox/Immediate) et
     activation explicite via `VK_LOADER_LAYERS_ENABLE` (ajout de `VK_LAYER_LSFGVK_frame_generation` sans
     écraser d’éventuelles autres couches) ;
   - si la couche provient d’un runtime privé : ajout de son dossier `implicit` à
     `VK_ADD_IMPLICIT_LAYER_PATH` (sans écraser les chemins existants) ;
   - suppression de `DISABLE_LSFGVK` et de `VK_LOADER_LAYERS_DISABLE` pour le processus du jeu ;
   - si l’option est désactivée, aucune variable Lossless n’est injectée.
   - validation : si aucune DLL ou aucune couche n’est trouvée, le lancement s’arrête avec un message
     traduit (`game.linux.error.losslessDllMissing` / `losslessLayerMissing`) au lieu d’un échec silencieux.
5. **Persistance** : champs ajoutés au profil `linux` du jeu par `normalize_profile` :
   `losslessEnabled`, `losslessDll`, `losslessMultiplier` (borné 2–20), `losslessFlow` (borné 25–100),
   `losslessPerformance`, `losslessHdr`, `losslessPresent` (`fifo`/`mailbox`/`immediate`). Aucun changement
   de schéma v6 : les jeux existants reçoivent les valeurs par défaut.
6. **Traductions** : 19 nouvelles clés dans les **14 langues** (libellés, statuts, erreurs, titre du
   dialogue de sélection) ; `scripts/check-locales.py` vérifie 1209 clés × 14 langues et 939 clés utilisées.
7. **Erreurs de lancement localisées** : `gameActions.js` et `sourceRail.js` traduisent désormais les
   erreurs `i18n:…` (dont celles de Lossless) au lieu d’afficher le code brut.

### Vérifications
- `cargo test` : **29 réussis / 0 échec** (20 bibliothèque dont 7 tests lancement : normalisation des champs
  Lossless et bornes, variables d’environnement Faugus/LSFG-VK, validation de manifeste Vulkan, injection
  réelle dans `build_linux_spec` quand DLL + couche sont présentes ; 6 fournisseurs ; 3 lancement).
- `python3 scripts/check-locales.py` : **1209 clés × 14 langues**, **939 clés utilisées**, OK.
- **Sonde réelle** (copie portable, langue `en`) :
  - `weegus.linux.environment()` renvoie `dllPath = …/Lossless Scaling/lsfg-vk.dll`, `layerPath =
    ~/.local/share/mpv-lsfg/runtime-current/implicit/VkLayer_LSFGVK_frame_generation.json`, `available = true` ;
  - dialogue d’ajout : statut « Lossless Scaling ready: … — LSFG-VK layer detected. », chemin prérempli ;
  - clic sur **Browse** avec le crochet de test du dialogue natif (`WEEGUS_DIALOG_TEST_ACCEPT`) : le champ
    passe au chemin manuel `/tmp/opencode/Manuel/Lossless.dll`, statut mis à jour, `autoFilled=false` ;
  - bascule à chaud `en → ja` : libellés, placeholder, options de présentation et statut traduits ;
  - sans DLL ni couche (HOME/XDG vide) : statut d’avertissement
    « Lossless Scaling not found: select the .dll file manually (LSFG-VK layer required). » ;
  - édition d’un jeu existant : valeurs `lossless*` relues (activé, DLL manuelle, ×4, flux 85 %, performance,
    mailbox), modifiées (×6, 90 %, fifo) puis sauvegardées correctement dans le JSON.
- **Couche Vulkan** : `vulkaninfo --summary` avec les variables générées (`VK_ADD_IMPLICIT_LAYER_PATH`,
  `VK_LOADER_LAYERS_ENABLE`, `LSFGVK_ENV=1`, `LSFGVK_DLL_PATH=…/lsfg-vk.dll`) charge bien
  `lsfg-vk layer version 2.0.0`, crée le profil `(environment)` avec multiplicateur/flux/performance et
  expose `VK_LAYER_LSFGVK_frame_generation` (Lossless Scaling frame generation layer, version 2).

### Limites / non testé
- **Génération d’images dans un jeu réel** non mesurée ici (pas de session de jeu Vulkan Proton/Wine
  lancée) : le chargement de la couche 2.0.0 est confirmé par `vulkaninfo`, les variables de lancement
  et l’interface sont vérifiées ; le rendu effectif dépend du jeu, du pilote Vulkan et de la version de
  Lossless Scaling (`lsfg-vk.dll` / `Lossless.dll`).
- **Couche LSFG-VK standard** : si `lsfg-vk` est installé système (manifeste dans un dossier Vulkan
  standard), aucun `VK_ADD_IMPLICIT_LAYER_PATH` n’est ajouté ; seules les variables `LSFG_*`/`LSFGVK_*` et
  `VK_LOADER_LAYERS_ENABLE` sont posées.
- **Mode HDR** : transmis via `LSFG_HDR_MODE` comme dans Faugus ; le support effectif dépend de la version
  de la couche LSFG-VK (la 2.0.0 installée ici ne l’expose pas).
- Build Windows non testé (les options Lossless sont spécifiques à Linux/Proton ; le profil reste normalisé
  sans effet sous Windows).

## 1. Fichiers modifiés depuis V0.5.14

- `src/launch.rs` : détection DLL Steam + couche Vulkan (standard/privée), `insert_lossless_env` /
  `apply_lossless_environment`, champs `lossless*` dans `normalize_profile`, informations `lossless` dans
  `linux_environment_info`, 4 nouveaux tests.
- `src/handlers.rs` : canal `weegus:dialog:pick-lossless-dll` (dialogue natif filtré `*.dll`).
- `ui/src/renderer/index.html` : bloc Lossless Scaling dans les options Linux / Proton.
- `ui/src/renderer/styles/linux-options.css` : styles du bloc Lossless (statut, grille, responsive).
- `ui/src/renderer/ui/addGameDialog.js` : lecture/écriture des champs, statut, préremplissage auto,
  sélection manuelle, mise à jour à chaud au changement de langue.
- `ui/src/renderer/weegus-shim.js` : `dialog.pickLosslessDll`.
- `ui/src/renderer/ui/gameActions.js`, `ui/src/renderer/ui/sourceRail.js` : traduction des erreurs de
  lancement `i18n:…`.
- `ui/src/renderer/locales/*.json` (14 fichiers) et `locales/catalogs.js` : 19 nouvelles clés.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.15.md`, notes V0.5.4/V0.5.6/V0.5.7,
  `version.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `scripts/install-linux.sh`,
  `scripts/install-windows.ps1`, `scripts/build-release.sh`.

## 2. Livrables V0.5.15

- `dist/Weeegus_Rust_V0.5.15_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.15_Source.zip`
- `dist/Weeegus_Rust_V0.5.15_SHA256SUMS.txt`
