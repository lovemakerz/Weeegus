# Continuité — Weeegus Launcher édition Rust V0.5.14

**Date** : 28 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.14** (Linux + Windows). **Précédente version livrée** : V0.5.13.

---

## 0. Correctif V0.5.14 — traduction complète de la partie Linux / Proton

### Retour utilisateur
« J’ai mis Weeegus en anglais, toute la partie Proton est en français. Ne pas oublier la règle : TOUT ce
qui est ajouté à Weeegus doit être traduit dans toutes les langues mises en place. »

### Cause
- La section `#gameLinuxOptions` de `ui/src/renderer/index.html` (Options de lancement Linux / Proton)
  était écrite en dur en français, sans attributs `data-i18n`.
- Les textes dynamiques de `addGameDialog.js` (liste des builds Proton, GPU, info UMU/Proton/Wine,
  aide des préfixes, note « géré par le launcher », actions de préfixe, dialogues Winetricks/init,
  toasts) étaient également en français en dur.
- Plusieurs ajouts récents (actions « Lancer en admin », « Lancer dans le préfixe », toasts de
  lancement, dialogues de retrait / suppression du préfixe dans `weegus-shim.js`) n’avaient que des
  variantes français/anglais (`fr ? … : …`) au lieu de passer par les 14 langues.

### Correctif
1. **Section HTML entièrement traduite** (`index.html`) : titre, sous-titre d’info, moteur de lancement
   et ses 6 choix, build Proton, GPU, préfixe Wine, GAMEID UMU, arguments, pré/post-lancement,
   placeholder, cases avancées (MangoHud, GameMode, SDL, Wayland, WOW64, OptiScaler, veille, journaux
   Proton, UMU-Launcher), 4 boutons d’action de préfixe, `aria-label` et textes d’aide.
2. **Textes dynamiques** (`addGameDialog.js`) : `refreshLinuxEnvironmentUi` reconstruit les listes
   Proton/GPU avec `t(...)`, traduit l’info (UMU disponible/absent, nombre de Proton/Wine, MangoHud,
   GameMode) et l’aide des préfixes ; la note « géré par le launcher » est traduite et se met à jour au
   changement de langue ; `refreshTranslations` réapplique la section et rafraîchit l’environnement
   Linux à chaud.
3. **Actions et erreurs de préfixe** :
   - `index.html`/`addGameDialog.js` : confirmations d’initialisation, prompt Winetricks, toasts de
     lancement/échec entièrement via `t(...)`.
   - `src/launch.rs` : les erreurs de `prefix_action` et `run_program_in_prefix` renvoient un code
     `i18n:game.linux.error.*` (avec détail technique éventuel après `|`), traduit côté interface dans
     la langue active (`localizedErrorMessage`), au lieu de phrases françaises codées en dur.
4. **Autres ajouts récents alignés sur la règle** :
   - `gameActions.js` : « Lancer en Admin », « Lancer dans le préfixe », « Programme lancé : … »,
     « Lancement impossible. » via `t(...)`.
   - `sourceRail.js` : « Toujours lancer en administrateur » via `t(...)`.
   - `weegus-shim.js` : tous les dialogues de retrait (jeu de launcher, choix Linux retrait simple /
     suppression du préfixe / tout supprimer, confirmation préfixe, mise à la Corbeille, erreurs)
     passent par les clés `sources.remove.*` et `common.cancel` dans les 14 langues.
5. **Traductions** : 98 nouvelles clés ajoutées aux 14 catalogues (fr, en, es, de, pt-BR, it, pl, tr,
   ru, uk, cs, zh-CN, ja, ko) → **1190 clés par langue**, `catalogs.js` régénéré.
6. **Garde-fou automatique** : `scripts/check-locales.py` (nouveau) vérifie :
   - la présence des 14 catalogues et la parité exacte des clés avec le français ;
   - l’absence de valeur vide ;
   - que toutes les clés littérales utilisées (`t('…')`, `tKey('…')`, `tr('…')`, `data-i18n*`)
     existent dans les catalogues ;
   - que `locales/catalogs.js` correspond exactement aux JSON.
   Le script est appelé par `scripts/build-release.sh` avant les tests et le build.

### Vérifications
- `python3 scripts/check-locales.py` : **1190 clés × 14 langues**, **926 clés utilisées vérifiées**,
  aucune manquante, `catalogs.js` conforme.
- Sonde réelle dans l’application (copie portable, langue `en`) : la section Proton affiche
  « Linux / Proton launch options », « Automatic (detected) », « Prevent sleep », « Proton logs »,
  « Initialize prefix », « Open prefix folder », etc. ; l’info affiche
  « UMU-Launcher available · 6 Proton build(s) detected · 2 Wine · MangoHud » et l’aide
  « Default prefixes: …/<game> ».
- Bascule à chaud `en → de → ja` dans le dialogue ouvert : tous les libellés, listes et aides se
  mettent à jour (`Linux / Proton 起動オプション`, `起動エンジン`, `スリープを防止`, etc.).
- Dialogues de retrait testés en japonais et en anglais (message, détail avec dossier/préfixe,
  choix « Weeegus からのみ削除 / プレフィックスを削除 / すべて削除 », « Cancel ») sans suppression
  réelle (réponse `false` au dialogue).
- `cargo test` : **25 réussis / 0 échec**.
- Non-régressions : V0.5.13 (greffons GStreamer embarqués), V0.5.12 (nom au glisser-déposer, covers
  en boucle), V0.5.11 (étoiles), V0.5.10 (coins arrondis, retrait Weeegus uniquement), V0.5.9 (120 Hz,
  Quiver), schéma v6.

### Limites / non testé
- Build Windows non testé ici.
- Les 12 autres langues sont couvertes par la vérification de parité et de clés ; les bascules
  dynamiques ont été observées en direct en anglais, allemand et japonais (les autres catalogues
  suivent le même mécanisme `t(...)`).

## 1. Fichiers modifiés depuis V0.5.13

- `ui/src/renderer/index.html` : attributs `data-i18n*` sur toute la section Linux / Proton.
- `ui/src/renderer/ui/addGameDialog.js` : textes dynamiques Proton/préfixe, `localizedErrorMessage`,
  rafraîchissement à chaud au changement de langue.
- `ui/src/renderer/ui/gameActions.js`, `ui/src/renderer/ui/sourceRail.js` : libellés d’actions et
  toasts traduits.
- `ui/src/renderer/weegus-shim.js` : dialogues de retrait et suppression de préfixe traduits.
- `src/launch.rs` : erreurs de préfixe / programme introuvable renvoyées en codes `i18n:`.
- `ui/src/renderer/locales/*.json` (14 fichiers) et `locales/catalogs.js` : 98 nouvelles clés.
- `scripts/check-locales.py` (nouveau), `scripts/build-release.sh`.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.14.md`, notes V0.5.4/V0.5.6/V0.5.7,
  `version.json`, `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `scripts/install-linux.sh`,
  `scripts/install-windows.ps1`.

## 2. Livrables V0.5.14

- `dist/Weeegus_Rust_V0.5.14_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.14_Source.zip`
- `dist/Weeegus_Rust_V0.5.14_SHA256SUMS.txt`
