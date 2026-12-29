# Continuité — Weeegus Launcher édition Rust V0.5.20

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.20** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.19.

## 0. V0.5.20 — artworks officiels Steam (repli quand SteamGridDB n'a rien)

### Signalement utilisateur
« Le jeu Aim Assault sur Weeegus ne trouve aucun média alors qu'il existe bien, et je l'avais déjà mis sur Weeegus dans
la version Windows. Quel est le souci ? Ça touchera forcément d'autres jeux. »

### Diagnostic
- Données utilisateur : `Aim Assault` n'était plus dans la bibliothèque au moment de l'analyse (seul `Akatori` présent,
  `lastGameDirectory` = `/mnt/SSD JEUX & VR/VR/Aim Assault`) ; le cache `scraped-artworks` ne contenait aucun dossier Aim Assault.
- **SteamGridDB** : la fiche existe (`Aim Assault`, id `5462579`, types `steam`, vérifiée) mais **0 artwork** :
  `/grids`, `/heroes`, `/logos`, `/icons` renvoient tous `total: 0`. La recherche SGDB ne peut donc rien fournir.
- **Steam officiel** : le jeu existe sur le Steam Store (AppID `3047310`) avec header, background, et l'API SteamCMD
  expose `library_assets_full` (capsule 600×900, header, hero, logo) + `clienticon` ; les URL CDN répondent 200.
- **Version Windows/Electron (V0.4.295)** : `steamGridDbScraper.js` implémente `scrapeSteamOriginalArtworks`,
  `steamAppIdForOfficialAssets`, `discoverSteamOriginalAssetSpecs` (SteamCMD `api.steamcmd.net/v1/info/{appid}`,
  `store.steampowered.com/api/appdetails`, page magasin, cache Steam local, URL CDN historiques) et ajoute ces assets
  en secours après SteamGridDB. L'interface Rust gère déjà la source `steam_original` (« Steam Original ») mais
  **le backend Rust n'avait jamais porté ce repli** (limite documentée dans le README).
- Bug secondaire constaté pendant l'implémentation : dans le navigateur d'artworks, les 6 premiers assets classés
  pouvaient être des chemins CDN legacy 404 → page vide ; le navigateur ne tentait pas les suivants.

### Implémentation (`src/steamgriddb.rs`)
- `steam_store_best_match()` : meilleure correspondance Steam Store (score ≥ 86 ou égalité normalisée) → AppID + nom.
- `steam_appid_for_game()` refactoré sur ce helper ; repli sur le nom de recherche si le nom SGDB ne donne rien.
- `resolve_best_game()` : si aucun résultat SteamGridDB, tente le Steam Store et renvoie un jeu « pseudo »
  (`id` vide, `_steamAppid`, `types: ["steam"]`) ; `fetch_assets_for_kind()` n'appelle plus SGDB quand `id` est vide.
- **Découverte des artworks officiels** :
  - `collect_steamcmd_assets()` : `common.library_assets_full` (library_capsule/library_600x900 → cover,
    library_hero → hero, library_header → header, library_logo → logo), `header_image`, `clienticon`/`icon` →
    icône ; variantes `image2x` puis `image`, langues préférées d'abord ; URL
    `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/{appid}/{chemin}` ;
  - `collect_appdetails_assets()` : `header_image` → header, `background_raw`/`background` → hero ;
  - `add_legacy_steam_assets()` : noms historiques (`library_600x900_2x.jpg`, `library_hero.jpg`, `header.jpg`,
    `logo.png`, etc.) sur CDN `shared.akamai.steamstatic.com` et `cdn.cloudflare.steamstatic.com` ;
  - `discover_steam_official_assets()` : `tokio::join!` SteamCMD + appdetails puis legacy ; assets normalisés
    (`source: "steam_original"`, dimensions/mime devinés, score 50 pour les chemins découverts, 0 pour legacy).
- Intégration :
  - `scrape_steamgriddb()` : après la boucle SGDB, pour chaque slot sans assignment et si AppID Steam résolu,
    télécharge le meilleur asset officiel (`sources[kind] = "steam_original"`), complète `candidates`, retire l'erreur ;
  - `browse_steamgriddb()` : assets officiels classés **après** SteamGridDB (ordre préservé) et source
    `steam_original` dans les résultats ; la pagination saute les assets en échec (max `limit × 4` essais) ;
  - `scrape_all_media()` : même repli par slot pour le scraping en lot (découverte mise en cache par jeu) ;
  - `download_artwork()` : nom de fichier `{kind}-steam-…` pour les assets officiels (`{kind}-sgdb-…` inchangé sinon).
- Version 0.5.20 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`, scripts d'installation, README
  (51 tests, limite « repli Steam officiel » retirée, fonctionnalité documentée).

### Vérifications
- `cargo test` : **51 réussis / 0 échec** (+ 2 tests réseau `#[ignore]`) — dont 3 nouveaux tests unitaires :
  parsing SteamCMD (`library_assets_full`, header, clienticon), parsing appdetails (header/background), classement
  découvert avant legacy.
- Test réseau (exécuté) `cargo test --test steam_official -- --ignored --nocapture` :
  - `scrape_steamgriddb` sur « Aim Assault » → `ok: true`, `game.steamAppid = 3047310` (SGDB 5462579),
    `assignments` cover/hero/header/logo/icon non vides, fichiers `*-steam-*.jpg/png/ico` valides dans
    `cache/scraped-artworks/aim-assault/`, `sources.* = "steam_original"`, `errors: {}` ;
  - `browse_steamgriddb` (cover, `preferAnimatedCovers: true`) → 6 résultats `source: "steam_original"`, total 18 ;
  - `discover_steam_official_assets("3047310")` → candidats cover/hero/header/logo présents.
- Test live interne (ignoré) de découverte officielle ajouté dans `src/steamgriddb.rs`.

### Limites / non testé
- Le scraping en lot (`scrape_all_media`) n'a pas été joué en conditions réelles avec une bibliothèque complète
  (code compilé, même helper que le scraping unitaire testé).
- Les artworks officiels dépendent de la disponibilité des API non officielles `api.steamcmd.net` et du Steam Store ;
  si elles échouent, les URL CDN historiques restent tentées en dernier recours.
- Windows toujours mis de côté.

### Livrables V0.5.20
- `dist/Weeegus_Rust_V0.5.20_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.20_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.20_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.20_SHA256SUMS.txt`
