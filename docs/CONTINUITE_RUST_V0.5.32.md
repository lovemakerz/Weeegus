# Continuité — Weeegus Launcher édition Rust V0.5.32

**Date** : 30 décembre 2026
**Branche** : version native Rust **V0.5.32** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.31.

## 0. V0.5.32 — Weeegus Radio fluide (survol des cartes, lecture, défilement, ouverture)

### Signalement utilisateur
« Ok maintenant la partie web radio, car effectivement le survol lag à mort, analyse et dis moi ce qui peut être
fait, ça doit être smooth ! »

### Diagnostic (mesures réelles dans l'application)
- Survol réel des cartes (235 stations) mesuré à **~8 i/s** (médiane **137 ms/frame**, p95 161 ms) alors que
  l'accueil tourne à ~120 i/s : chaque changement de carte survolée déclenche la repeinte de visuels très coûteux
  en WebKitGTK (rastérisation logicielle) :
  - `::after` de chaque carte avec `filter: blur(24px)` (235 flous) animé en opacité/transformation au survol ;
  - fond à deux dégradés (`radial-gradient` + `linear-gradient` avec `color-mix`) sur la carte ;
  - `filter: brightness(1.07)` + transitions `box-shadow`/`border-color`/`filter`/`transform` au survol ;
  - `backdrop-filter: blur(20px)` sur toute la vue radio et `filter: blur(7px)` sur le champ genre.
- Le gestionnaire JS `pointerover`/`focusin` recalculait `track.scrollWidth`/`tags.clientWidth` (lecture de layout
  forcée) et réécrivait les variables CSS de chaque carte **à chaque événement de survol** (plusieurs par
  déplacement de souris). Coût mesuré du handler : ~0,7 ms/événement, mais invalidation de style/paint à répétition.
- Animations continues dans la vue radio : l'égaliseur de la carte en lecture (4 barres animées) faisait tomber
  le rendu à **~15 i/s** (médiane 63 ms/frame) même sans survol ; la pulsation du lecteur (`filter: brightness`)
  et les autres animations internes aux cartes/panneaux repeignent des surfaces coûteuses en boucle.
- Ouverture radio : `beforeOpen` appelait systématiquement `searchController.clearAndClose()` (→ reconstruction de
  la barre de catégories + `onClose`) et attendait deux `requestAnimationFrame` avant d'afficher la vue, soit
  ~160 ms mesurés avant `radioView.hidden = false`. L'animation plein écran `radio-rise` et le motif quadrillé
  masqué (`mask-image`) ajoutaient des frames de 100–180 ms.
- Défilement de la grille (235 cartes) ~50 i/s à cause du fond dégradé + motif plein écran repeint sous la grille.

### Implémentation
- `ui/src/renderer/styles/radio.css` :
  - cartes `.radio-station-card` : surface solide `color-mix(--station-color 8%, #16141f)`, bordure teintée,
    plus de `::before`/`::after` flouté, plus de dégradés/ombres/filtres animés ; survol par changement instantané
    de fond/bordure (aucune transition repeinte) ; `content-visibility: auto; contain-intrinsic-size: auto 224px 94px` ;
  - icône de station (`.radio-card-signal`) et barres en couleurs solides, sans ombres portées ;
  - suppression des animations coûteuses : égaliseur (`@keyframes radio-card-eq`), pulsation du lecteur
    (`radio-breathe` avec `filter`), point lecture (`radio-live-pulse`), rotation du spinner, rebond de clic ;
  - `.radio-view` : fond solide `#0c0b12`, suppression du `::before` quadrillé masqué, de `backdrop-filter` et de
    l'animation plein écran `radio-rise` ;
  - panneaux/onglets/champs/lecteur : surfaces solides et ombres simplifiées (plus de grands dégradés ni halos
    `box-shadow`/`drop-shadow` dans la vue radio), menu genre sans `backdrop-filter` ;
  - tags : masque de fondu statique uniquement sur `.is-overflowing`, animation de défilement au survol conservée.
- `ui/src/renderer/ui/radioPlayer.js` :
  - suppression des listeners `pointerover`/`focusin` sur la grille ;
  - mesure du débordement des tags par lot (`queueCardTagOverflowMeasure`, lectures d'abord/écritures ensuite),
    déclenchée après l'insertion d'un lot de cartes et par `ResizeObserver` sur la grille (rAF) ; plus aucun
    calcul de layout pendant le survol ;
  - suppression du retour visuel de clic par animation (`playStationCardClickFeedback`) devenu inutile.
- `ui/src/renderer/app.js` : `beforeOpen` radio ne ferme la recherche que si elle est ouverte (ou non vide),
  ne reconstruit plus la barre de catégories inutilement, et n'attend les deux frames que si un panneau
  (recherche/paramètres/espace de travail) a réellement été fermé.

### Vérifications
- Mesures sur le binaire compilé (WebKitGTK 2.54.6, écran 120 Hz de la machine de test, cache XDG neuf) :
  - survol réel des cartes (X11/XTest, souris traversant les cartes) : **148,4 i/s**, médiane 8 ms, p95 12 ms,
    p99 15 ms, 4 frames > 20 ms sur 7 s (contre 8 i/s et médiane 137 ms avant) ; 368 événements de survol,
    handler 0,0 ms (plus de listener sur la grille), 125+ tags `is-overflowing` calculés avant tout survol ;
  - état « lecture en cours » simulé (carte active + `is-playing` + lecteur `playing`) : **141,5 i/s**,
    médiane 7 ms, p95 12 ms (contre ~15 i/s avant) ;
  - ouverture radio : `radioView.hidden=false` à **2 ms** après le clic (contre 166 ms avant), plus de frame
    > 42 ms (contre 160–185 ms avant) ;
  - défilement complet de la grille : **75 à 81 i/s** (médiane 12–16 ms, p95 16 ms, 0 frame > 20 ms) ;
  - test de survol synthétique (changement de carte toutes les 2 frames) dans l'AppImage finale V0.5.32 :
    **113 i/s**, médiane 9 ms, p95 16 ms, max 17 ms, **0 frame > 20 ms** ; en état lecture : 62 i/s
    (médiane 16 ms, max 17 ms, 0 frame > 20 ms) ; défilement complet : **81,4 i/s**, écart max 17 ms ;
    235 cartes, **138 tags `is-overflowing` déjà calculés avant tout survol**, 0 erreur console.
- `cargo test` : **56 réussis / 0 échec** (+ 2 tests réseau ignorés) ; `python3 scripts/check-locales.py` : OK
  (1219 clés × 14 langues).
- AppImage V0.5.32 reconstruite dans le rootfs Arch officiel x86-64, checksums validés :
  binaire `weeegus` sans note `.note.gnu.property`/ISA, `libglib-2.0.so.0` avec 0 instruction `%zmm`/`%ymm`
  (propriété `x86 ISA used: x86-64-baseline`), `#aboutInstalledVersion` = `0.5.32`, `appVersion` = `0.5.32`,
  journal vblank `horloge de frames GTK réglée à 120,00 Hz`.

### Limites / non testé
- Le ressenti sur écran 240 Hz et le GPU de l'utilisateur Bazzite restent à confirmer (pas d'écran 240 Hz
  physique sur la machine de test) ; le survol réel a été mesuré sur l'écran 120 Hz de test.
- Windows toujours mis de côté.

### Livrables V0.5.32
- `dist/Weeegus_Rust_V0.5.32_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.32_x86_64.AppImage` (rootfs Arch officiel x86-64)
- `dist/Weeegus_Rust_V0.5.32_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.32_SHA256SUMS.txt`
