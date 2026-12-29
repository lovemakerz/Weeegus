# Continuité — Weeegus Launcher édition Rust V0.5.8

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.8** (Linux + Windows). **Précédente version livrée** : V0.5.7.

---

## 0. Correctifs V0.5.8 (retour utilisateur après V0.5.7)

### 1. Clignotement aléatoire de l’effet étoilé au survol des cartes
- **Cause réelle identifiée** (reproduite au pointeur réel sous Wayland grâce à une souris virtuelle uinput) :
  le `transform` 3D de survol (soulèvement `translateY(-8px)` + inclinaison `rotateX/rotateY`) était appliqué
  directement à `.game-card`. Près d’un bord (surtout le bas), la carte se déplaçait sous le curseur :
  `:hover` se perdait → la carte retombait sous le curseur → `:hover` revenait → boucle infinie
  survol/non-survol et donc clignotement de l’effet étoilé. Mesure avant correctif en stationnant le pointeur
  à 3 px du bord bas : **4 `pointerover` / 4 `pointerout` en 1,6 s**, carte finalement non survolée.
  C’est aussi pourquoi mettre Weeegus dans la barre des tâches « réparait » : le clic déplaçait le curseur.
- **Correctif structurel** :
  - `ui/src/renderer/ui/gameCard.js` : ajout d’un calque interne `<div class="game-card-visual">` autour
    du contenu de la carte.
  - Toutes les règles CSS de survol qui appliquaient un `transform` à `.game-card:hover` /
    `.game-card:focus-within` (dans `cards.css`, `artwork-style-styles.css`, `motion-styles.css`,
    `style-composition.css` — 50 règles) ciblent désormais `> .game-card-visual`.
  - `.game-card` reste immobile : sa boîte sert de **zone de survol stable** ; le mouvement 3D, le halo, le
    titre et les boutons sont portés par le calque visuel. `will-change: transform` déplacé sur le calque.
  - Transitions harmonisées : retour fluide `--weegus-hover-return-card`, styles Holo (Collector/Adaptive)
    sans délai au survol comme avant, Holo Prism `.10s linear`, respect de `reduce-motion`.
  - Les pseudo-éléments de halo restent sur `.game-card` (zone fixe) ; vérifié visuellement : rendu incliné,
    halo et effets Holo conformes.
- **Vérification après correctif** : même test au bord bas → **0 `pointerover` / 0 `pointerout` en 1,6 s**,
  carte toujours survolée (`hoverCount=1`), plus aucun clignotement.

### 2. Récupération en masse des médias (covers manquantes)
- **Deux causes** dans `src/steamgriddb.rs` (`scrape_all_media`) :
  1. Avec « covers animées » activé (réglage utilisateur `mediaPreferAnimatedCovers=true`), le téléchargement
     filtrait uniquement les assets animés (`download_best_available(..., prefer_animated=true)`). Pour un jeu
     sans cover animée sur SteamGridDB (ex. Dragon Ball Z: Idainaru Dragon Ball Densetsu), la liste devenait
     vide et **aucune cover statique n’était prise**, alors que hero/header/logo/icon (traités sans filtre
     animé) réussissaient. La cover manquait donc et la carte affichait l’icône de repli.
     → Désormais : tentative cover animée puis **repli automatique sur les covers statiques** (y compris si
     le téléchargement animé échoue), comme le faisait déjà le scraping manuel.
  2. Les titres ambigus renvoyant `ResolvedGame::NeedsChoice` (plusieurs jeux homonymes : Run and Gun,
     Star Fox, The Legend of Zelda: Ocarina of Time, Link’s Awakening…) étaient traités comme « jeu
     introuvable » et sautaient tous les médias. → En récupération en masse, Weeegus prend maintenant le
     **meilleur résultat classé** (`candidates[0]`).
  - Utilise aussi `artworkSearchName` du jeu (au lieu du seul titre) pour la recherche.
- **Vérification** (copie réelle, `preferAnimatedCovers=true`, 3 jeux Quiver) : Dragon Ball Z → cover statique
  récupérée (fallback) ; Run and Gun et Star Fox → cover + hero + logo récupérés (choix automatique) ;
  `completed=3/3`, `failures=[]`.

### 3. Ajout / retrait d’un jeu dans Steam : message de redémarrage
- `ui/src/renderer/ui/gameActions.js` : après un ajout ou retrait réussi, le toast affiche désormais
  « Jeu ajouté à Steam — Redémarrez Steam pour prendre en compte ce changement. » (ou retiré) ; si Steam a
  été fermé temporairement : « Steam a été fermé temporairement. Relancez-le pour prendre en compte ce
  changement. ». Le second toast différé qui écrasait le message a été supprimé.
- `ui/src/renderer/locales/catalogs.js` : détail des confirmations ajouté/retiré complété (FR + EN) :
  « Steam devra être redémarré pour le voir / prendre en compte le retrait ».
- Aucune opération réelle sur Steam effectuée pendant les tests pour ne pas modifier les raccourcis de
  l’utilisateur ; logique vérifiée à la lecture et compilation.

## 1. Fichiers modifiés depuis V0.5.7

- Renderer : `ui/src/renderer/ui/gameCard.js`, `ui/src/renderer/ui/gameActions.js`,
  `ui/src/renderer/locales/catalogs.js`, styles `cards.css`, `artwork-style-styles.css`,
  `motion-styles.css`, `style-composition.css`.
- Rust : `src/steamgriddb.rs`.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.8.md`, notes V0.5.7/V0.5.6/V0.5.4,
  `version.json`, `Cargo.toml`, `tauri.conf.json`, `.github/workflows/ci.yml`, scripts.

## 2. Vérifications V0.5.8

- `cargo test` : 14 réussis / 0 échec (via `build-release.sh`).
- Clignotement : test pointeur réel Wayland avant/après, bords bas/gauche/droite/haut (voir §1) ;
  capture du rendu incliné + halo + effet Holo conforme ; aucun `pointerout` parasite.
- Médias en masse : test réseau réel sur 3 jeux Quiver (3/3, 0 échec).
- Non testés ici : opération réelle d’ajout/retrait Steam (message vérifié dans le code), build Windows,
  autres styles de survol au pointeur réel (transforms migrés de façon homogène).

## 3. Livrables V0.5.8

- `dist/Weeegus_Rust_V0.5.8_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.8_Source.zip`
- `dist/Weeegus_Rust_V0.5.8_SHA256SUMS.txt`
