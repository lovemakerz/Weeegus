# Continuité — Weeegus Launcher édition Rust V0.5.11

**Date** : 28 décembre 2026
**Référence fonctionnelle** : Weeegus Launcher Windows stable **V0.4.295**
**Branche** : portage Rust natif **V0.5.11** (Linux + Windows). **Précédente version livrée** : V0.5.10.

---

## 0. Correctif V0.5.11 (retour utilisateur après V0.5.10)

### Effet étoilé remis comme à l’origine (moins présent)
- **Retour utilisateur** : « l’effet des étoiles est plus visible / présent qu’avant notre correction de
  clignotement, tu peux la remettre comme d’origine ? ».
- **Cause** : en V0.5.9, pour supprimer le clignotement sans le GIF animé, deux calques d’étoiles fixes
  (`.card-holo-stars` et `.card-holo-stars-alt`, images extraites du GIF) avaient été ajoutés en
  `mix-blend-mode: color-dodge` directement sur la carte, avec fondu croisé CSS. Ce rendu était plus
  contrasté et plus dense que le rendu d’origine : les étoiles en croix et points colorés devenaient
  nettement plus visibles que dans la V0.5.8 (où le GIF était blendé dans `.card-holo-sparkles` avec
  `background-blend-mode: overlay`, `filter` et l’opacité Holo).
- **Correctif** :
  - suppression complète des deux calques `.card-holo-stars` / `.card-holo-stars-alt` (markup dans
    `ui/src/renderer/ui/gameCard.js`, règles et animations dans `ui/src/renderer/styles/cards.css`) et de
    leurs images (`holo-sparkles-stars.webp`, `holo-sparkles-stars-b.webp`) ;
  - `.card-holo-sparkles` conserve exactement le rendu d’origine : `holo-overlay.webp` + dégradé Holo,
    `background-size: 160%`, `background-blend-mode: overlay`, `mix-blend-mode: color-dodge`, `filter` et
    opacité Holo d’origine (aucune surcouche d’étoiles) ;
  - le GIF animé d’origine n’est pas remis (c’est lui qui provoquait la disparition intermittente du calque
    sous WebKitGTK/Skia). Le rendu stable correspond aux images « brillantes » d’origine (bokeh + reflets),
    sans clignotement.
- **Vérification** (pointeur Wayland réel, intensité forcée `.72`, carte Steam) :
  - 30 captures : moyenne **49,02**, `std = 0,00` (aucun clignotement) ; avant retrait des calques en V0.5.10 :
    49,67–49,74 avec les étoiles supplémentaires ; référence V0.5.8 image d’origine brillante : 49,28 ;
  - comparaison visuelle : le rendu correspond à l’image d’origine (bokeh et petits points colorés discrets,
    sans les croix et points supplémentaires ajoutés en V0.5.9).

## 1. Fichiers modifiés depuis V0.5.10

- Renderer : `ui/src/renderer/styles/cards.css` (retrait du bloc `.card-holo-stars`, commentaires mis à jour),
  `ui/src/renderer/ui/gameCard.js` (retrait des deux `div.card-holo-stars`), suppression des assets
  `ui/src/renderer/assets/holo-sparkles-stars.webp` et `holo-sparkles-stars-b.webp`.
- Version / docs : `README.md`, `docs/CONTINUITE_RUST_V0.5.11.md`, notes V0.5.4/V0.5.6/V0.5.7, `version.json`,
  `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `scripts/build-release.sh`, `scripts/install-linux.sh`,
  `scripts/install-windows.ps1`.

## 2. Vérifications V0.5.11

- `cargo test` : **16 réussis / 0 échec**.
- Effet étoilé : 30 captures stables (`std = 0,00`), rendu conforme à l’image d’origine (capture comparative).
- Non-régressions conservées : `requestAnimationFrame` **120,0 i/s** en release ; coins réellement arrondis
  et transparents ; retrait de Weeegus uniquement pour les jeux de launchers (menu, dialogue, garde-fous
  backend) ; scan Quiver et lancements inchangés.
- **Non testés ici** : build Windows.

## 3. Livrables V0.5.11

- `dist/Weeegus_Rust_V0.5.11_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.11_Source.zip`
- `dist/Weeegus_Rust_V0.5.11_SHA256SUMS.txt`
