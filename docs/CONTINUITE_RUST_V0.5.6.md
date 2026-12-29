# Continuité — Weeegus Launcher édition Rust V0.5.6

> Note : cette note décrit la V0.5.6. La version courante est la **V0.5.15** (voir `CONTINUITE_RUST_V0.5.15.md`).

**Date** : 27 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.6** (Linux + Windows). **Précédente version livrée** : V0.5.5.

---

## 0. Correctifs V0.5.6 (retour utilisateur après V0.5.5)

### 1. Effet étoilé des cartes qui clignote
- Cause : la V0.5.5 masquait les couches Holo (`.card-holo-gradient`, `.card-holo-sparkles`) en
  `display: none` hors survol puis les remontait au survol, et ajoutait `contain: layout style` sur
  `.game-card`. Sous WebKitGTK 2.54, ce démontage/remontage du calque mix-blend-mode contenant le GIF
  d'étoiles (`holo-sparkles.gif`) et l'isolation de mise en page provoquaient un clignotement.
- Correctif (`ui/src/renderer/styles/cards.css`) :
  - suppression de la règle `display: none` hors survol → les couches Holo restent montées en permanence
    comme en V0.5.4 (opacité 0 au repos, affichage au survol via les règles d'origine) ;
  - suppression de `contain: layout style` sur `.game-card`.
- Conservés de la V0.5.5 : fond starlight animé en `transform`/`opacity`, blur retiré des boutons favoris
  sous Linux, arrondis des coins, zoom Ctrl + molette lissé et quantifié, molette lissée + grab.
- Mesures après correctif (grille Steam 74 jeux, Wayland) : molette **56–60 i/s** (p95 ~20–26 ms), accueil
  ~60 i/s, Ctrl + molette ~49 i/s, retour 60 i/s après zoom.

### 2. Options Linux / Proton sur les jeux des launchers
- Constat : dans l'éditeur d'un jeu détecté (page launcher ou copie ajoutée à la bibliothèque), la section
  « Options de lancement Linux / Proton » affichait des valeurs par défaut et les modifications n'étaient
  **pas enregistrées** (`saveSource()` n'envoie que titre/artworks). Le lancement utilisait soit la
  commande du launcher (Steam/Heroic/RecompLauncher), soit le profil importé du launcher au scan
  (Lutris/Faugus/Quiver/Decomp Buddy). Les champs affichés n'avaient donc aucun effet de priorité.
- Correctif :
  - `ui/src/renderer/ui/addGameDialog.js` : détection d'un jeu issu d'un launcher (`source.providerId` /
    `source.storeId`, ou mode `source-edit`) → section `#gameLinuxOptions` masquée et note
    `#gameLinuxManagedNote` : « Options de lancement gérées par <launcher> : configurez le moteur, le préfixe
    et les arguments dans ce launcher. » ; le profil Linux existant d'une copie bibliothèque est préservé
    (`buildPayload` renvoie `editingLinuxProfile`). Les jeux ajoutés manuellement (ex. Abathor, 30XX)
    conservent toutes leurs options Linux/Proton.
  - `ui/src/renderer/index.html` et `ui/src/renderer/styles/linux-options.css` : note stylée à la place de
    la section, masquage propre `[hidden]`.
- Comportement de lancement inchangé : Steam/Heroic/RecompLauncher via le launcher ; Lutris/Faugus/Quiver/
  Decomp Buddy avec la configuration importée au dernier scan (relancer un scan après modification dans le
  launcher).

## 1. Fichiers modifiés depuis V0.5.5

- Renderer : `ui/src/renderer/styles/cards.css`, `linux-options.css`, `ui/src/renderer/index.html`,
  `ui/src/renderer/ui/addGameDialog.js`.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.6.md`, `docs/CONTINUITE_RUST_V0.5.5.md` (note),
  `version.json`, `Cargo.toml`, `tauri.conf.json`, `.github/workflows/ci.yml`, scripts d'installation/build.

## 2. Vérifications V0.5.6

- `cargo test` : 14 réussis / 0 échec.
- Effet étoilé : règles V0.5.5 de masquage et `contain` absentes du CSS embarqué ; survol X11 stable
  (`:hover` continu, couches Holo `display: block`, GIF/opacité conformes).
- Options Linux : Abathor/30XX (jeux manuels) → section visible ; jeu Steam en édition → section masquée +
  note « gérées par Steam » ; jeu Lutris/Faugus → note avec le nom du launcher ; copie bibliothèque liée →
  section masquée et profil Linux conservé.
- Performances : molette ~56–60 i/s, accueil ~60 i/s, Ctrl + molette ~49 i/s.
- Non testés ici : build Windows, clignotement Wayland visuel (pas d'injection de pointeur Wayland), lancement
  réel de jeux Lutris/Faugus/Quiver/Decomp Buddy.

## 3. Livrables V0.5.6

- `dist/Weeegus_Rust_V0.5.6_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.6_Source.zip`
- `dist/Weeegus_Rust_V0.5.6_SHA256SUMS.txt`
