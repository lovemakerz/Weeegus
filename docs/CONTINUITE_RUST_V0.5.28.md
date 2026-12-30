# Continuité — Weeegus Launcher édition Rust V0.5.28

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.28** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.27.

## 0. V0.5.28 — « CPU ISA level is lower than required » au lancement

### Signalement utilisateur
« Plusieurs utilisateurs ont ce souci au lancement : CPU ISA level is lower than required. Notre version Linux n'a
pas l'air de prendre en charge beaucoup de processeurs… »

### Diagnostic
- `readelf -n target/release/weeegus` (V0.5.27) : `.note.gnu.property` contient
  `x86 ISA needed: x86-64-baseline, x86-64-v2, x86-64-v3, x86-64-v4`. Le chargeur glibc (`ld.so`) refuse donc le
  binaire sur tout CPU sans AVX-512 (`CPU ISA level is lower than required`).
- Origine : `/usr/lib/Scrt1.o` et `/usr/lib/crt1.o` de la glibc CachyOS/Arch installée après la mise à jour système
  du 29/12 déclarent toutes les ISA (`x86-64-baseline, v2, v3, v4`) dans leur `.note.gnu.property` ; l'éditeur de
  liens recopie cette note dans le binaire final. Le binaire V0.5.22 (compilé avant cette mise à jour) n'avait
  aucune note ISA et ces mêmes bibliothèques AppImage n'en contiennent pas non plus (hors 4 `gst-plugin-scanner`
  en `x86-64-baseline`, compatibles).
- Le code Rust est compilé pour la cible x86-64 de base (`rustc --print cfg` : `sse`, `sse2` uniquement) ; les
  instructions AVX présentes dans le binaire sont les mêmes qu'en V0.5.22 (chemins à détection CPU des dépendances).

### Implémentation
- `scripts/build-release.sh` :
  - création d'un wrapper de linker `target/weeegus-link-tools/weeegus-link-clean.sh` (sur x86_64, si `objcopy`
    est disponible) qui appelle le linker réel puis exécute
    `objcopy --remove-section .note.gnu.property` sur le binaire produit ;
  - export de `CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER` vers ce wrapper avant `cargo build` et
    `cargo-tauri build` (tarball + AppImage), afin que les deux livrables soient propres ;
  - `objcopy --remove-section .note.gnu.property target/release/weeegus` de sécurité après `cargo build`.
- Aucun changement du code applicatif ni des options de compilation ; Windows inchangé.
- Version 0.5.28 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation.

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **55 réussis / 0 échec** (+ 2 tests réseau ignorés).
- AppImage V0.5.28 extraite : `readelf -n usr/bin/weeegus` sans `x86 ISA needed` ; scan de tous les ELF de
  l'AppImage : seuls 4 `gst-plugin-scanner` en `x86-64-baseline`, aucun binaire exigeant v2/v3/v4 ; lancement de
  l'AppImage et sonde de version = `0.5.28` ; lancement du jeu factice `fake-env` (environnement UMU/Python propre)
  revérifié.

### Limites / non testé
- Test matériel sur un vrai CPU sans AVX2/AVX-512 non réalisé (vérification par inspection des notes ELF et du
  chargeur glibc) ; l'AppImage nécessite toujours un hôte avec glibc ≥ 2.44.
- Windows toujours mis de côté.

### Livrables V0.5.28
- `dist/Weeegus_Rust_V0.5.28_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.28_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.28_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.28_SHA256SUMS.txt`
