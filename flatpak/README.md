# Flatpak — Weeegus Launcher (édition Rust native)

- **ID** : `io.github.lovemakerz.Weeegus` (dépôt public : https://github.com/lovemakerz/Weeegus)
- **Runtime** : `org.gnome.Platform//51` + SDK `org.gnome.Sdk//51` + `org.freedesktop.Sdk.Extension.rust-stable//26.08`
- **Architecture** : `x86_64` uniquement (`flathub.json`)

## Construire et tester en local

```bash
flatpak install --user flathub org.gnome.Platform//51 org.gnome.Sdk//51 \
    org.freedesktop.Sdk.Extension.rust-stable//26.08
scripts/build-flatpak.sh --local      # depuis l'arborescence courante (avant tag)
scripts/build-flatpak.sh              # depuis le tag git du manifeste
```

Résultat dans `dist/flatpak/` : dépôt ostree `repo/`, bundle `Weeegus_Rust_V<version>_x86_64.flatpak`,
descriptif `io.github.lovemakerz.Weeegus.flatpakrepo` (URL GitHub Pages par défaut).
`flatpak/cargo-sources.json` est généré depuis `Cargo.lock` avec
`flatpak-cargo-generator.py` (flatpak-builder-tools) ; le régénérer après toute modification de `Cargo.lock`.

## Ce que fait le mode Flatpak

- `src/flatpak.rs` détecte `/.flatpak-info`, résout les outils de **l'hôte** (`steam`, `umu-run`, `wine`,
  `mangohud`, `gamemoderun`, `systemd-inhibit`, `winetricks`, `python3`) via `flatpak-spawn --host` et
  lance jeux/outils sur l'hôte (permission `org.freedesktop.Flatpak`).
- Les configurations des launchers (Steam, Lutris, Faugus, Quiver, Decomp Buddy, RecompLauncher) sont lues
  dans `~/.local/share` et `~/.config` de l'hôte (`--filesystem=home`).
- Les préfixes restent dans `~/Weeegus/Prefixes` (partagés avec l'installation native).
- Les données propres à Weeegus sont dans `~/.var/app/io.github.lovemakerz.Weeegus/data/Weeegus`
  (non migrées automatiquement depuis `~/.local/share/Weeegus` : utiliser l'export/import de sauvegarde
  ou copier le dossier avant le premier lancement).
- Les mises à jour sont gérées par Flatpak (`flatpak update`, magasin de logiciels) : l'application
  l'indique et ne télécharge rien.

## Dépôt auto-hébergé (GitHub Pages)

Le contenu de `dist/flatpak/repo/` est publié sur la branche `gh-pages` (dossier `repo/`) du dépôt
`lovemakerz/Weeegus` ; le descriptif est servi à
`https://lovemakerz.github.io/Weeegus/repo/io.github.lovemakerz.Weeegus.flatpakrepo`.
Le dépôt est **non signé** (`GPGVerify=false`) ; une clé GPG pourra être ajoutée plus tard.

```bash
flatpak remote-add --user --if-not-exists weeegus \
  https://lovemakerz.github.io/Weeegus/repo/io.github.lovemakerz.Weeegus.flatpakrepo
flatpak install --user weeegus io.github.lovemakerz.Weeegus
```

## Flathub

La soumission Flathub se fait dans un dépôt séparé (`flathub/io.github.lovemakerz.Weeegus`) avec le
manifeste et `cargo-sources.json` à la racine. Politique Flathub à respecter : le manifeste et la PR de
soumission ne doivent pas être générés par une IA (à rédiger par le mainteneur), les métadonnées
doivent être complètes (captures d'écran notamment) et l'application doit être maintenue par l'éditeur.
