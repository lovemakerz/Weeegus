# Continuité — Weeegus Launcher édition Rust V0.5.10

**Date** : 28 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.10** (Linux + Windows). **Précédente version livrée** : V0.5.9.

---

## 0. Correctifs V0.5.10 (retour utilisateur après V0.5.9)

### 1. « Faux » coins ronds (carré sombre derrière l’arrondi)
- **Symptôme** : le coin arrondi de la fenêtre laissait apparaître un carré sombre (fond du thème) au lieu
  de laisser voir le bureau, visible surtout sur un fond clair.
- **Cause** : en CSS, quand `html` a un fond transparent, le fond peint sur `body` est **propagé au canevas**
  (viewport) par le navigateur. Ce fond propagé ignore `border-radius` et `clip-path` appliqués à `body` :
  le dégradé du thème peignait donc un carré plein derrière le coin arrondi de `.app-shell`. La fenêtre
  native était déjà transparente, mais ce carré la masquait.
- **Correctif** (`ui/src/renderer/styles/window-frame.css`) :
  - `html` **et** `body` entièrement transparents, avec une spécificité supérieure
    (`html body[data-theme]`) pour neutraliser le `background` `!important` de `themes.css` ;
  - le fond du thème (`var(--theme-window-background)`) est peint sur **`.app-shell`**, un vrai élément
    enfant, avec `border-radius: 12px` et `overflow: hidden` : son fond est réellement découpé ;
  - `body` conserve `border-radius` + `clip-path: inset(0 round 12px)` pour découper les pseudo-éléments
    fixes (grille/vignette) et les modales/backdrops ; arrondi retiré en maximisé (`body.is-maximized`).
- **Vérifications** avec un fond d’écran vert vif placé derrière Weeegus :
  - avant : pixels du coin `(22,21,34)` (carré sombre opaque) ;
  - après : pixels du coin `(0,255,0)` (vert du bureau visible) sur les 4 coins, bord arrondi anti-aliasé ;
  - modale Paramètres ouverte : backdrop découpé par les coins arrondis (vert visible aux 4 coins) ;
  - maximisé : fenêtre `2560×1400`, `body.is-maximized`, coins carrés.

### 2. Suppression d’un jeu venant d’un launcher : retrait de Weeegus uniquement
- **Demande** : un jeu présent dans une catégorie Weeegus mais provenant d’un launcher (quel qu’il soit)
  doit seulement être retiré de Weeegus ; ses fichiers, son préfixe et ses données appartiennent au
  launcher et ne doivent jamais être supprimés par Weeegus.
- **Correctif renderer** :
  - `ui/src/renderer/weegus-shim.js` (`removeWithOptions`) : détecte un jeu lié à un launcher
    (`source.providerId`/`storeId`/`externalId`, `providerId`/`storeId`, ou cible de protocole
    `steam://`, `heroic://`, `goggalaxy://`, `com.epicgames.launcher://`, etc.). Pour ces jeux, il n’affiche
    **plus jamais** les choix « Supprimer le préfixe » / « Tout supprimer » / « Supprimer les fichiers » :
    une seule confirmation « Retirer de Weeegus » (clés i18n `sources.remove.*`), avec un texte précisant
    que le jeu provient de *<launcher>* et que ses fichiers et données restent installés et gérés par lui.
    L’action appelle uniquement `weegus:game:delete` (retrait de la bibliothèque, aucun fichier touché).
  - `ui/src/renderer/ui/gameActions.js` : le menu contextuel d’un jeu lié affiche « Retirer de Weeegus »
    (icône `−`, ton `warning`) au lieu de « Supprimer » (`danger`) ; le toast de confirmation utilise
    `sources.removed` ; le dialogue de repli (si `removeWithOptions` absent) utilise aussi les textes
    « Retirer de Weeegus » sans danger.
  - La page launcher/source (`sourceRail.js`) utilisait déjà « Retirer de Weeegus » et passe désormais par
    le même dialogue sûr.
- **Garde-fous backend** (`src/handlers.rs`) : pour tout jeu lié à un launcher, les canaux destructeurs
  `weegus:game:trash-and-delete`, `weegus:game:trash-and-delete-all`, `weegus:game:remove-prefix` et
  `weegus:linux:prefix-action` avec l’action `delete` sont refusés avec le message : « Ce jeu provient d’un
  launcher : ses fichiers et données appartiennent au launcher. Retirez-le uniquement de Weeegus. ».
  Seul `weegus:game:delete` (retrait des données Weeegus) reste autorisé. Détection : `source`
  (`providerId`/`storeId`/`externalId`), champs `providerId`/`storeId` ou cible de protocole de launcher.
- **Vérification** (copie portable, faux jeu lié à Quiver, dossier et préfixe factices avec fichiers témoins) :
  - menu contextuel : « Retirer de Weeegus » présent (pas « Supprimer ») ;
  - dialogue : titre « Retirer ce jeu de Weeegus ? », détail citant Quiver Launcher, boutons uniquement
    « Annuler » et « Retirer de Weeegus » (aucun choix préfixe/fichiers) ;
  - après confirmation : jeu retiré de la bibliothèque Weeegus, **dossier du jeu et préfixe intacts**
    (fichiers témoins présents) ;
  - les 4 canaux destructeurs testés directement renvoient tous le refus attendu ;
  - test unitaire ajouté : `detects_launcher_linked_games_but_not_manual_games`.

## 1. Fichiers modifiés depuis V0.5.9

- Renderer : `ui/src/renderer/styles/window-frame.css` (fond sur `.app-shell`, transparence réelle),
  `ui/src/renderer/weegus-shim.js` (retrait seul pour jeu de launcher), `ui/src/renderer/ui/gameActions.js`
  (libellé, toast, dialogue de repli), `ui/src/renderer/ui/cards.css` (inchangé depuis V0.5.9).
- Rust : `src/handlers.rs` (détection jeu de launcher + garde-fous destructeurs + test unitaire).
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.10.md`, notes précédentes, `version.json`,
  `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `scripts/build-release.sh`, `scripts/install-linux.sh`,
  `scripts/install-windows.ps1`.

## 2. Vérifications V0.5.10

- `cargo test` : **16 réussis / 0 échec**.
- Coins arrondis : test fond vert vif derrière la fenêtre (4 coins transparents), modale ouverte (backdrop
  découpé), maximisé (coins carrés, `2560×1400`).
- Suppression jeu de launcher : parcours UI complet + 4 garde-fous backend + fichiers témoins conservés.
- Non régressions V0.5.9 : `requestAnimationFrame` **120,0 i/s** en release (correctif vblank/GTK toujours
  actif), clignotement étoilé stable (`std=0,02`, 30 captures à intensité forcée `.72` ; `std=0,01` en
  intensité normale), scan Quiver 18 jeux inchangé.
- **Non testés ici** : build Windows et transparence sous Windows ; suppression réelle d’un jeu d’un autre
  launcher que Quiver (détection générique couverte par test unitaire et le même chemin de code).

## 3. Livrables V0.5.10

- `dist/Weeegus_Rust_V0.5.10_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.10_Source.zip`
- `dist/Weeegus_Rust_V0.5.10_SHA256SUMS.txt`
