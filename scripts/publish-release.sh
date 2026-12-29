#!/usr/bin/env bash
# Publie les livrables construits par scripts/build-release.sh sur GitHub Releases.
#
# Prérequis : GitHub CLI (`gh`) authentifié sur le dépôt public lovemakerz/Weeegus, et livrables
# présents dans dist/ (tarball, archive source, AppImage optionnelle, update/version.json).
#
#   scripts/publish-release.sh --channel stable   # release vX.Y.Z (marquée « latest »)
#   scripts/publish-release.sh --channel beta     # release roulante « beta » (pré-version, assets écrasés)
#   scripts/publish-release.sh --dry-run          # affiche les commandes sans rien publier
#
# Cette action publie publiquement des fichiers : elle n'est jamais lancée automatiquement par
# l'agent. Vérifiez le dépôt cible (WEEGUS_REPO) avant toute publication.
set -euo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

CHANNEL="stable"
DRY_RUN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --channel) CHANNEL="${2:-stable}"; shift 2 ;;
    --channel=*) CHANNEL="${1#*=}"; shift ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 1 ;;
  esac
done
if [ "$CHANNEL" != "stable" ] && [ "$CHANNEL" != "beta" ]; then
  echo "Canal invalide : $CHANNEL (stable ou beta)" >&2
  exit 1
fi

REPO="${WEEGUS_REPO:-lovemakerz/Weeegus}"
VERSION="$(python3 -c "import json;print(json.load(open('version.json'))['version'])")"
NAME="Weeegus_Rust_V${VERSION}"
DIST="$ROOT_DIR/dist"
GIT_TAG="v${VERSION}"
RELEASE_TAG="$GIT_TAG"
[ "$CHANNEL" = "beta" ] && RELEASE_TAG="beta"

[ -f "$DIST/${NAME}_Linux_x86_64.tar.gz" ] || { echo "✖ Tarball absent : lancez scripts/build-release.sh" >&2; exit 1; }
[ -f "$DIST/${NAME}_Source.zip" ] || { echo "✖ Archive source absente : lancez scripts/build-release.sh" >&2; exit 1; }
[ -f "$DIST/update/version.json" ] || { echo "✖ Manifeste absent : lancez scripts/build-release.sh --channel $CHANNEL" >&2; exit 1; }
MANIFEST_CHANNEL="$(python3 -c "import json;print(json.load(open('dist/update/version.json'))['channel'])")"
[ "$MANIFEST_CHANNEL" = "$CHANNEL" ] || { echo "✖ Le manifeste dist/update/version.json est pour le canal « $MANIFEST_CHANNEL », pas « $CHANNEL »" >&2; exit 1; }

ASSETS=("$DIST/${NAME}_Linux_x86_64.tar.gz" "$DIST/${NAME}_Source.zip")
if [ -f "$DIST/${NAME}_x86_64.AppImage" ]; then ASSETS+=("$DIST/${NAME}_x86_64.AppImage"); fi
if [ -f "$DIST/${NAME}_Windows_x86_64.zip" ]; then ASSETS+=("$DIST/${NAME}_Windows_x86_64.zip"); fi
if [ -f "$DIST/flatpak/${NAME}_x86_64.flatpak" ]; then ASSETS+=("$DIST/flatpak/${NAME}_x86_64.flatpak"); fi
cp "$DIST/update/version.json" "$DIST/version.json"
ASSETS+=("$DIST/version.json")
if [ -f "$DIST/${NAME}_SHA256SUMS.txt" ]; then ASSETS+=("$DIST/${NAME}_SHA256SUMS.txt"); fi

NOTES_FILE="docs/RELEASE_NOTES_V${VERSION}.md"
TMP_NOTES="$(mktemp)"
trap 'rm -f "$TMP_NOTES"' EXIT
if [ -f "$NOTES_FILE" ]; then cp "$NOTES_FILE" "$TMP_NOTES"; else python3 -c "import json;print(json.load(open('version.json')).get('notes',''))" > "$TMP_NOTES"; fi

run() {
  echo "+ $*"
  [ "$DRY_RUN" = "1" ] || "$@"
}

if ! command -v gh >/dev/null 2>&1 && [ "$DRY_RUN" = "0" ]; then
  echo "✖ GitHub CLI (gh) est requis : https://cli.github.com/" >&2
  exit 1
fi

echo "→ Publication $CHANNEL V$VERSION vers $REPO (tag $RELEASE_TAG)"
if [ "$DRY_RUN" = "0" ]; then
  gh auth status >/dev/null 2>&1 || { echo "✖ gh n'est pas authentifié (gh auth login)." >&2; exit 1; }
fi

release_exists() {
  [ "$DRY_RUN" = "0" ] && gh release view "$1" --repo "$REPO" >/dev/null 2>&1
}
if [ "$CHANNEL" = "stable" ]; then
  if ! release_exists "$RELEASE_TAG"; then
    run gh release create "$RELEASE_TAG" --repo "$REPO" --title "Weeegus Rust V$VERSION" --notes-file "$TMP_NOTES" --latest
  fi
  run gh release upload "$RELEASE_TAG" --repo "$REPO" --clobber "${ASSETS[@]}"
else
  if ! release_exists "beta"; then
    run gh release create "beta" --repo "$REPO" --prerelease --title "Weeegus Rust — Beta" --notes "Canal beta : versions candidates, remplacées à chaque publication."
  fi
  # Le manifeste beta doit être servi à l'URL .../releases/download/beta/version.json
  run gh release upload "beta" --repo "$REPO" --clobber "${ASSETS[@]}"
fi

if [ "$DRY_RUN" = "1" ]; then echo "✔ Simulation terminée (aucune publication)."; else echo "✔ Publication $CHANNEL terminée."; fi
echo "   Manifeste : https://github.com/$REPO/releases/$([ "$CHANNEL" = "beta" ] && echo "download/beta" || echo "latest/download")/version.json"
