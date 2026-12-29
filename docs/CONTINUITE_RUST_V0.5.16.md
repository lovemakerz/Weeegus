# Continuité — Weeegus Launcher édition Rust V0.5.16

**Date** : 29 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.16** (Linux + Windows). **Précédente version livrée** : V0.5.15.

---

## 0. Nouveauté V0.5.16 — mise à jour Linux réparée, distribution tarball + AppImage

### Demande utilisateur
« Comment distribuer notre projet Weeegus ? Comment on “rentre” dans les logiciels Flatpak ? Notre système
de mise à jour doit être complètement HS pour la version Linux, je pense… il faudra voir comment la mettre
en place. »

Décisions prises par l'utilisateur :
- nouveau dépôt public dédié au Rust, avec licence (nom retenu : `lovemakerz/Weeegus` → ID Flatpak
  `io.github.lovemakerz.Weeegus`) ;
- priorité : **mise à jour + tarball/AppImage d'abord**, Flatpak ensuite ;
- canal Flatpak : **auto-hébergé puis Flathub**.

Cette version livre la phase 1 (mise à jour Linux + chaîne de publication). Le Flatpak (manifeste,
métadonnées, adaptation sandbox) reste la phase 2.

### Audit de départ (constaté)
- Seul livrable Linux : tarball + `install-linux.sh` (dépôt local), aucune AppImage/`.deb`/Flatpak produite.
- `updates.rs` n'acceptait sous Linux que `linux-rust-tar-gz` / `linux-appimage`, alors que `version.json`
  indiquait `package_type: "source"` sans `download_url` ni `sha256`.
- Les URL interrogeaient les releases du dépôt **Electron** (`lovemakerz/Weeegus_Launcher`) : stable = v0.4.288
  (`weeegus-electron`, paquet Windows), beta = URL inexistante (HTTP 404).
- `install()` Linux retournait toujours « installation automatique pas encore activée ».
- UI : textes Windows (`updater.exe`, « Autorisation Windows »), aucune détection Flatpak/AppImage/système.
- CI figée en V0.5.8 (noms codés en dur), sans publication ; `build-release.sh` sans manifeste de MAJ.

### Ce qui a été intégré

1. **Service de mise à jour Rust réécrit** (`src/updates.rs`) :
   - dépôt cible `UPDATE_REPO = "lovemakerz/Weeegus"`, `app = "weeegus-rust"` exigé (un manifeste étranger
     est refusé), canaux stable (`releases/latest/download/version.json`) et beta
     (`releases/download/beta/version.json`), surcharge de test `WEEGUS_UPDATE_MANIFEST_URL` conservée ;
   - **manifeste multi-paquets** : `packages.linux-tarball`, `packages.linux-appimage`,
     `packages.windows-zip` (type, nom de fichier, URL, SHA-256, taille, CRC32) ; l'application choisit le
     paquet correspondant à son canal d'installation ;
   - **détection du canal d'installation** : `flatpak` (`/.flatpak-info` ou `FLATPAK_ID`), `appimage`
     (`APPIMAGE`), `portable`, `tarball` (binaire sous le dossier utilisateur), `system` (hors dossier
     utilisateur), `dev` (`target/debug|release`), `windows` ;
   - **Flatpak et paquets système** : `updateAvailable` forcé à faux, `managedBy` renseigné, message dédié
     (`update.managedByFlatpak` / `update.managedBySystem`), aucun téléchargement ni installation in-app ;
   - **téléchargement** : HTTPS obligatoire, SHA-256 vérifié, nom de fichier assaini, extension selon le type
     de paquet, **écriture d'une empreinte de référence** `<paquet>.sha256` à côté du fichier téléchargé ;
   - **installation Linux réelle** :
     - le paquet doit provenir du dossier `cache/update/` de Weeegus et son empreinte de référence est
       revérifiée avant toute opération ;
     - tarball : extraction contrôlée de `bin/weeegus` (magic ELF obligatoire, 320 Mo max) et des icônes
       connues (8 Mo max), tout chemin absolu ou remontant (`..`) fait échouer l'archive, le reste est ignoré ;
     - remplacement **atomique** du binaire (copie temporaire voisine + `rename`), permissions 755 ;
     - mise à jour des icônes hicolor et de la ligne `Exec=` du raccourci `.desktop` (installation tarball) ;
     - **redémarrage automatique** : processus `/bin/sh` détaché (`setsid`) qui attend la fin du PID courant
       puis relance le nouveau binaire ; l'application quitte 700 ms après avoir répondu ;
     - AppImage : remplacement atomique du fichier pointé par `$APPIMAGE` puis relance ;
     - version de développement : refus explicite (`update.installDevBuild`) ; aucun paquet système modifié ;
     - journalisation dans `logs/weeegus.log` (catégorie `update`).
   - `check()` renvoie désormais `messageVars.detail` pour les erreurs réseau/HTTP/JSON (le placeholder
     `{{detail}}` est traduit côté interface).

2. **Interface** (`ui/src/renderer/ui/updateDialog.js`) :
   - `normalizeInfo` transporte `fileName`, `installChannel`, `managedBy` ;
   - canal géré (Flatpak / système) : message informatif dans « À propos », aucune notification automatique,
     aucun dialogue d'installation ;
   - le dialogue d'élévation Windows n'est plus demandé que sous Windows (`window.weegus.platform === 'windows'`) ;
   - les messages d'échec/statut viennent du `messageKey` renvoyé par le backend (archive invalide, empreinte,
     paquet indisponible, etc.).

3. **Traductions** : 13 clés ajoutées ou reformulées dans les **14 langues** (fr, en, es, de, pt-BR, it, pl, tr,
   ru, uk, cs, zh-CN, ja, ko) : `about.updates.description` neutralisé (plus de `updater.exe`/ZIP Windows),
   `update.packageUnavailable` neutralisé, et nouvelles clés `update.managedByFlatpak`, `update.managedBySystem`,
   `update.packageMissingForChannel`, `update.packageIncomplete`, `update.installDevBuild`,
   `update.installArchiveMissing`, `update.installArchiveInvalid`, `update.installChecksumMissing`,
   `update.installChecksumMismatch`, `update.installWriteFailed`, `update.installSuccessRestart`.
   `catalogs.js` régénéré ; `scripts/check-locales.py` : **1220 clés × 14 langues**, 939 clés utilisées.

4. **Chaîne de publication** :
   - `scripts/make-update-manifest.py` : génère `version.json` (multi-paquets) depuis les artefacts, avec SHA-256,
     taille, CRC32, URL GitHub Releases, journal des modifications (`docs/RELEASE_NOTES_V<version>.md` ou
     `--changelog`), `mandatory`, `minimum_version` ; tag stable `vX.Y.Z`, tag beta roulant `beta` ;
   - `scripts/build-release.sh` : vérifie les traductions, lance les tests, compile, produit le tarball
     (avec `CONTINUITE_RUST_V<version>.md` et licence si présente), l'archive source, **l'AppImage si
     `cargo-tauri` est disponible** (`tauri build --bundles appimage`, sinon ignorée avec message),
     `dist/update/version.json` et `Weeegus_Rust_V<version>_SHA256SUMS.txt` ; options `--channel`, `--skip-tests`,
     `--skip-appimage` ;
   - `scripts/publish-release.sh` : publie via `gh` sur `lovemakerz/Weeegus` (release stable `vX.Y.Z` marquée
     latest, ou release roulante `beta` pré-versionnée dont les assets sont écrasés) ; `--dry-run` disponible ;
     **non exécuté** (publication externe laissée à l'utilisateur) ;
   - `.github/workflows/ci.yml` réécrit : noms de fichiers dynamiques (plus de V0.5.8), lance
     `scripts/build-release.sh --skip-tests --skip-appimage` côté Linux, archive Windows dynamique ;
   - `.github/workflows/release.yml` ajouté : sur tag `v*` (stable) ou lancement manuel (`beta`), construit
     Linux + Windows, fusionne le manifeste multi-paquets et publie la release via `gh`.

### Fichiers modifiés / créés
- `src/updates.rs` (réécrit), `ui/src/renderer/ui/updateDialog.js`
- `ui/src/renderer/locales/*.json` (14) + `locales/catalogs.js`
- `tests/updates.rs` (nouveau, 18 tests)
- `scripts/make-update-manifest.py` (nouveau), `scripts/build-release.sh` (réécrit),
  `scripts/publish-release.sh` (nouveau), `scripts/install-linux.sh`, `scripts/install-windows.ps1`
- `.github/workflows/ci.yml` (réécrit), `.github/workflows/release.yml` (nouveau)
- `Cargo.toml` (licence `MIT`), `Cargo.lock`, `tauri.conf.json`, `version.json` (licence `MIT`), `README.md`
  (section Licence), `LICENSE` (MIT, copyright 2026 LoVeMaKeRz), `.gitignore`
- `docs/CONTINUITE_RUST_V0.5.16.md`, `docs/RELEASE_NOTES_V0.5.16.md`

### Vérifications
- `cargo test` : **47 réussis / 0 échec** — 20 bibliothèque, 6 fournisseurs, 3 lancement, **18 nouveaux tests
  mise à jour** (comparaison de versions, classification des canaux, sélection du paquet tarball/AppImage/
  Windows, canaux gérés Flatpak/système, paquet manquant ou incomplet, mauvais `app`/canal, extraction
  d'archive avec rejet de traversée et de binaire non-ELF, vérification d'empreinte, réécriture `.desktop`,
  remplacement atomique, URL des manifestes).
- `python3 scripts/check-locales.py` : 1220 clés × 14 langues, 939 clés utilisées, OK.
- `scripts/make-update-manifest.py` : manifeste généré et relu (structure multi-paquets conforme).
- `scripts/build-release.sh --channel stable` (avec `cargo-tauri` 2.13.1 installé dans `/tmp/opencode/tauri-cli`,
  hors projet) : tarball V0.5.16 + archive source + **AppImage** + manifeste multi-paquets (tarball + AppImage)
  + SHA256SUMS générés dans `dist/` ; `sha256sum -c` OK sur les 4 fichiers.
- AppImage : 138 893 816 octets, SHA-256 `6fea9c284016…`, extraction `--appimage-extract` vérifiée
  (`AppRun`, `usr/bin/weeegus`, `Weeegus Launcher.desktop`).
- `scripts/publish-release.sh --channel stable --dry-run` : commandes `gh` affichées sans publication.
- `bash -n` sur les scripts, YAML des workflows validé (PyYAML).

### Limites / non testé
- **Dépôt public** : créé le 29 décembre 2026 sous `lovemakerz/Weeegus` (licence MIT) ; sources poussées sur
  `main`, release `v0.5.16` publiée avec `scripts/publish-release.sh --channel stable` (tarball, AppImage,
  archive source, `version.json`, SHA256SUMS). `release.yml` (workflow CI de publication) n'a pas été déclenché
  lors de cette première publication effectuée en local.
- **AppImage** : construite (via `cargo-tauri` installé temporairement dans `/tmp/opencode/tauri-cli`, pas
  dans le système) ; `scripts/build-release.sh` l'ignore proprement si `cargo-tauri` est absent. Validée par
  extraction et vérification du contenu, **pas lancée graphiquement** ici. L'auto-remplacement AppImage
  (copie atomique + relance) n'a pas été testé sur un vrai fichier AppImage en cours d'exécution.
  L'AppImage Tauri n'embarque pas WebKitGTK : `webkit2gtk-4.1` et GTK3 doivent être présents sur le système
  (c'est le cas sur CachyOS/Arch ; pas sur une distribution sans WebKitGTK 4.1).
- **Redémarrage automatique** : logique écrite et compilée, non déclenchée en conditions réelles (remplacement
  du binaire + relance après sortie) pour ne pas modifier l'installation V0.5.15 du poste.
- **Mise à jour de bout en bout via l'interface** non jouée (nécessiterait une publication ou un serveur
  local + clic dans l'interface) ; les briques (manifeste, extraction, empreinte, remplacement) sont testées
  séparément.
- **Windows** : le chemin `updater.exe` est inchangé (absent de cette édition) ; les nouveaux champs du
  manifeste (`windows-zip`, `windows-rust-zip`) sont couverts par les tests unitaires mais aucun build Windows
  n'a été lancé ici.
- **Flatpak** : phase 2 non commencée (manifeste, `metainfo.xml`, `cargo-sources.json`, permissions, adaptation
  du lancement des jeux dans le sandbox, dépôt auto-hébergé puis Flathub). La détection `flatpak` et le message
  « géré par Flatpak » sont déjà en place.

### Livrables V0.5.16
- `dist/Weeegus_Rust_V0.5.16_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.16_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets, canal stable)
- `dist/Weeegus_Rust_V0.5.16_SHA256SUMS.txt`
- `dist/Weeegus_Rust_V0.5.16_x86_64.AppImage` (138 893 816 octets)
