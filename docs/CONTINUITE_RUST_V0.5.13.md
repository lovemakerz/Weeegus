# Continuité — Weeegus Launcher édition Rust V0.5.13

**Date** : 28 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.13** (Linux + Windows). **Précédente version livrée** : V0.5.12.

---

## 0. Correctif V0.5.13 — plantage de WebKitGTK au survol d’une cover animée

### Retour utilisateur
« Gros plantage au survol d’une cover animée systématiquement » (carte *Gears of War: E-Day*, réglage
des covers animées sur « survol »).

### Cause racine (confirmée par les journaux et coredumps)
- `coredumpctl` : `SIGABRT` répétés de `/usr/lib/webkit2gtk-4.1/WebKitWebProcess` à chaque survol.
- Journal système juste avant chaque plantage :
  - `GStreamer element autoaudiosink not found. Please install it`
  - `invalid (NULL) pointer instance`
  - `g_signal_connect_data: assertion 'G_TYPE_CHECK_INSTANCE (instance)' failed`
- Le paquet système `gst-plugins-good` n’est pas installé sur ce poste (seuls `gstreamer`,
  `gst-plugins-base`, `gst-plugins-bad` et `gst-plugins-ugly` le sont). Weeegus compensait depuis la
  V0.5.2 avec les greffons officiels extraits sans root dans
  `~/.local/share/Weeegus/runtime/gstreamer-1.0` (73 greffons, paquet
  `gst-plugins-good-1.28.10-2-x86_64`).
- Après la recréation du dossier de données `~/.local/share/Weeegus` (les anciennes données et
  l’ancien `runtime/gstreamer-1.0` sont dans `Weeegus_old`), ce dossier `runtime` n’existait plus.
  WebKitGTK ne trouvait donc plus `autoaudiosink` ; dès qu’une vidéo (cover animée WebM, même sans
  piste audio) démarrait, GStreamer émettait une erreur et WebKitWebProcess s’arrêtait en `SIGABRT`.
- Reproduit à l’identique dans une copie portable sans greffons locaux : mêmes messages
  `autoaudiosink not found` puis coredump `SIGABRT` au démarrage de la vidéo.
- Le plantage n’était donc pas causé par la boucle des covers (V0.5.12) : il survenait dès que les
  greffons GStreamer locaux manquaient, quel que soit le mode de lecture (« survol » ou « toujours »).

### Correctif
1. **Greffons embarqués dans le binaire** : les 73 plugins officiels `gst-plugins-good` (7,1 Mo
   décompressés, 2,8 Mo compressés en `.tar.gz`) sont intégrés au binaire Linux via
   `include_bytes!` (`native/gstreamer-good.tar.gz`, `GST_GOOD_BUNDLE` dans `src/lib.rs`).
   Ils contiennent notamment `libgstautodetect.so` (`autoaudiosink`), `libgstmatroska.so`
   (démultiplexage WebM) et `libgstvpx.so` (décodage VP9 des covers animées).
2. **Extraction automatique au démarrage** (`prepare_environment`, `ensure_bundled_gstreamer_plugins`) :
   - vérifie si un dossier complet (greffons portables, `Weeegus/runtime/gstreamer-1.0`, chemins de
     `GST_PLUGIN_PATH` / `GST_PLUGIN_PATH_1_0`, ou dossiers système GStreamer standards) contient
     `libgstautodetect.so`, `libgstmatroska.so` et `libgstvpx.so` ;
   - sinon, extrait le paquet embarqué dans le **cache utilisateur**
     `${XDG_CACHE_HOME:-~/.cache}/weegus/gstreamer-1.0-<empreinte CRC32>` (ici
     `~/.cache/weegus/gstreamer-1.0-bf69a9f7`), **hors du dossier de données** : une réinitialisation
     des données ne peut plus le supprimer ;
   - ajoute ce dossier à `GST_PLUGIN_PATH` avant l’initialisation de WebKit (les processus WebKit
     enfants en héritent) ;
   - journalise `[weeegus] greffons GStreamer embarqués extraits : …` au premier lancement seulement.
3. **Scripts** :
   - `scripts/pack-gstreamer-linux.sh` (nouveau) régénère `native/gstreamer-good.tar.gz` depuis un
     dossier de greffons `gst-plugins-good` extraits (paquet officiel Arch/CachyOS, licence LGPL) ;
   - `scripts/setup-gstreamer-linux.sh` utilise ce paquet embarqué s’il est présent dans le dépôt (sans
     réseau) ; `scripts/install-linux.sh` ne tente plus de téléchargement (il signale simplement que les
     greffons embarqués seront utilisés si `autoaudiosink` manque sur le système) ;
   - `scripts/uninstall-linux.sh` retire aussi le cache `gstreamer-1.0-*` (ré-extrait au besoin) ;
   - `build.rs` surveille `native/gstreamer-good.tar.gz`.

### Vérifications
- **Reproduction avant correctif** (copie portable, sans greffons locaux ni système) :
  `GStreamer element autoaudiosink not found` puis `SIGABRT` de WebKitWebProcess.
- **Après correctif** (même copie portable, cache vierge) :
  - extraction automatique des 73 greffons dans le cache, sans téléchargement ni droits root ;
  - vidéo WebM de test (2 s, mode « toujours ») : **plusieurs boucles consécutives** (`seeking` à
    2,00 s, images qui repartent), aucune erreur, aucun coredump ;
  - **cover réelle Gears of War: E-Day** (VP9 480×720, 10,584 s) en mode « survol » : lecture
    déclenchée au `pointerover` (`videoHover=true`), position 4,50 s à mi-parcours, **retour au début
    à 10,58 s** (`seeking`) et lecture qui continue, `paused=false`, `errors=0`, aucun nouveau
    coredump ;
  - deuxième lancement : pas de nouvelle extraction (cache réutilisé).
- `cargo test` : **25 réussis / 0 échec** (dont nouveau test d’intégrité du paquet GStreamer embarqué :
  présence de `autodetect`, `matroska`, `vpx` et des 73 greffons).
- Non-régressions : V0.5.12 (détection du nom au glisser-déposer, boucle des covers), V0.5.11 (effet
  étoilé), V0.5.10 (coins arrondis, retrait de Weeegus uniquement), V0.5.9 (120 Hz, Quiver), schéma v6.

### Limites / non testé
- Build Windows non testé ici (le paquet GStreamer embarqué est compilé uniquement sous Linux).
- Si l’utilisateur vide aussi son cache `~/.cache/weegus`, les greffons sont simplement ré-extraits
  au lancement suivant (2,8 Mo décompressés localement, aucune connexion réseau).
- Le paquet embarqué correspond à `gst-plugins-good` 1.28.10 (GStreamer 1.28.10) sous Linux x86_64 ;
  sur une installation système avec `gst-plugins-good`, ce sont les greffons système qui restent
  utilisés en priorité.

## 1. Fichiers modifiés depuis V0.5.12

- `native/gstreamer-good.tar.gz` (nouveau, 73 greffons officiels `gst-plugins-good` 1.28.10).
- `src/lib.rs` : `GST_GOOD_BUNDLE`, `ensure_bundled_gstreamer_plugins`, intégration dans
  `prepare_environment`, test `embedded_gstreamer_bundle_contains_required_plugins`.
- `build.rs` : dépendance de reconstruction sur `native/gstreamer-good.tar.gz`.
- `scripts/pack-gstreamer-linux.sh` (nouveau), `scripts/setup-gstreamer-linux.sh`, `scripts/install-linux.sh`,
  `scripts/uninstall-linux.sh`.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.13.md`, notes V0.5.4/V0.5.6/V0.5.7,
  `version.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `scripts/build-release.sh`,
  `scripts/install-linux.sh`, `scripts/install-windows.ps1`.
- Données utilisateur : aucune modification (le dossier `Weeegus_old` et les données actuelles sont
  intacts) ; le correctif n’exige aucune action manuelle.

## 2. Livrables V0.5.13

- `dist/Weeegus_Rust_V0.5.13_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.13_Source.zip`
- `dist/Weeegus_Rust_V0.5.13_SHA256SUMS.txt`
