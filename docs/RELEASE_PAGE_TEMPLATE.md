# Modèle de page GitHub Releases

> **Utilisation** : copier ce fichier vers `docs/RELEASE_NOTES_V{{VERSION}}.md`, remplacer tous les
> `{{...}}`, puis publier avec `scripts/publish-release.sh --channel stable` (le script lit
> `docs/RELEASE_NOTES_V${VERSION}.md` comme corps de la release).
>
> - `{{VERSION}}` : version sans `v` (ex. `0.5.23`)
> - `{{TAG}}` : tag de la release (ex. `v0.5.23`)
> - `{{APPIMAGE_PRESENT}}` : ligne du tableau AppImage, ou vide si pas d'AppImage
> - `{{WINDOWS_PRESENT}}` : ligne du tableau Windows, ou vide
> - `{{APPIMAGE_SHA256}}` : sortie de `sha256sum` (ou retirer le bloc si pas d'AppImage)
> - `{{CHANGELOG}}` : liste à puces des nouveautés de la version
> - `{{ALSO_INCLUDED}}` : résumé des versions incluses (facultatif)
> - `{{HIGHLIGHTS}}` : rappel court des points forts (ou conserver la section générique)
> - `{{COMPAT}}` : tableau de compatibilité à jour
> - `{{TESTS_WANTED}}` : ce que les testeurs doivent valider
> - `{{LIMITS}}` : limites connues à jour

---

**Weeegus V{{VERSION}} — {{ACCROCHE_EN_UNE_PHRASE}}.**

Weeegus réunit tes jeux Linux (Steam, Lutris, Heroic, Faugus…) dans une interface unique, locale et sans compte : jaquettes automatiques, catégories persistantes, options Proton/UMU, raccourcis Steam et suppression sécurisée. Cette version est une **bêta publique** : tes retours sont les bienvenus.

## 📥 Télécharger

| Fichier | Taille | Usage |
|---|---:|---|
{{APPIMAGE_PRESENT}}
| [Weeegus_Rust_V{{VERSION}}_Linux_x86_64.tar.gz](https://github.com/lovemakerz/Weeegus/releases/download/{{TAG}}/Weeegus_Rust_V{{VERSION}}_Linux_x86_64.tar.gz) | {{TAILLE_TARBALL}} | Installation utilisateur classique |
{{WINDOWS_PRESENT}}
| [Weeegus_Rust_V{{VERSION}}_Source.zip](https://github.com/lovemakerz/Weeegus/releases/download/{{TAG}}/Weeegus_Rust_V{{VERSION}}_Source.zip) | {{TAILLE_SOURCE}} | Code source (Rust, licence MIT) |
| [Weeegus_Rust_V{{VERSION}}_SHA256SUMS.txt](https://github.com/lovemakerz/Weeegus/releases/download/{{TAG}}/Weeegus_Rust_V{{VERSION}}_SHA256SUMS.txt) | — | Empreintes SHA-256 |
| [version.json](https://github.com/lovemakerz/Weeegus/releases/download/{{TAG}}/version.json) | — | Manifeste de mise à jour |

**Lancer l'AppImage :**

```bash
chmod +x Weeegus_Rust_V{{VERSION}}_x86_64.AppImage
./Weeegus_Rust_V{{VERSION}}_x86_64.AppImage
```

**Empreinte SHA-256 de l'AppImage :**

```text
{{APPIMAGE_SHA256}}  Weeegus_Rust_V{{VERSION}}_x86_64.AppImage
```

**Tarball (installation utilisateur, réversible, sans root) :**

```bash
mkdir weeegus && tar -xzf Weeegus_Rust_V{{VERSION}}_Linux_x86_64.tar.gz -C weeegus
cd weeegus && ./scripts/install-linux.sh
# désinstallation : ./scripts/uninstall-linux.sh (les données sont conservées)
```

## 🆕 Nouveautés de la V{{VERSION}}

{{CHANGELOG}}

## 📌 Aussi dans cette version

{{ALSO_INCLUDED}}

## ✨ L'essentiel de Weeegus

{{HIGHLIGHTS}}

## 💻 Compatibilité

{{COMPAT}}

## 🧪 Aide à tester

{{TESTS_WANTED}}

Pour un retour utile : **distro + version**, **GPU et session (Wayland/X11)**, le **launcher concerné**, les **étapes** et les logs (`~/.local/share/Weeegus/logs/`).

## ⚠️ Limites connues

{{LIMITS}}

## 💬 Retours

- **Bugs / suggestions** : [issues GitHub](https://github.com/lovemakerz/Weeegus/issues)
- **Documentation technique** : [docs/README_TECHNIQUE.md](https://github.com/lovemakerz/Weeegus/blob/main/docs/README_TECHNIQUE.md)
- **Toutes les versions** : [github.com/lovemakerz/Weeegus/releases](https://github.com/lovemakerz/Weeegus/releases)

Weeegus est un projet libre sous **licence MIT**. Merci pour votre aide !
