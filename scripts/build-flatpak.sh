#!/usr/bin/env bash
# Construit le Flatpak Weeegus (canal auto-hébergé) :
#   - dépôt ostree local     → dist/flatpak/repo
#   - bundle installable     → dist/flatpak/Weeegus_Rust_V<version>_x86_64.flatpak
#   - descriptif de dépôt    → dist/flatpak/io.github.lovemakerz.Weeegus.flatpakrepo
#
# Prérequis : flatpak-builder, flatpak, runtime org.gnome.Platform//51, SDK org.gnome.Sdk//51,
#             extension org.freedesktop.Sdk.Extension.rust-stable//26.08.
#   flatpak install --user flathub org.gnome.Platform//51 org.gnome.Sdk//51 \
#       org.freedesktop.Sdk.Extension.rust-stable//26.08
#
# Usage : scripts/build-flatpak.sh [--local] [--skip-repo-update]
#   --local  construit depuis l'arborescence courante (sources non commitées) au lieu du tag git
#            du manifeste ; pratique pour tester avant de taguer.
# Variables : FLATPAK_PUBLIC_URL (URL du dépôt hébergé, défaut : GitHub Pages du dépôt).
set -euo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

APP_ID="io.github.lovemakerz.Weeegus"
LOCAL=0
SKIP_REPO_UPDATE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --local) LOCAL=1; shift ;;
    --skip-repo-update) SKIP_REPO_UPDATE=1; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 1 ;;
  esac
done

VERSION="$(python3 -c "import json;print(json.load(open('version.json'))['version'])")"
OUT_DIR="$ROOT_DIR/dist/flatpak"
REPO_DIR="${FLATPAK_REPO_DIR:-$OUT_DIR/repo}"
BUNDLE="$OUT_DIR/Weeegus_Rust_V${VERSION}_x86_64.flatpak"
PUBLIC_URL="${FLATPAK_PUBLIC_URL:-https://lovemakerz.github.io/Weeegus/repo/}"
MANIFEST="$ROOT_DIR/flatpak/${APP_ID}.yml"

for tool in flatpak flatpak-builder python3; do
  command -v "$tool" >/dev/null 2>&1 || { echo "✖ Outil manquant : $tool" >&2; exit 1; }
done
[ -f "$MANIFEST" ] || { echo "✖ Manifeste introuvable : $MANIFEST" >&2; exit 1; }
[ -f "$ROOT_DIR/flatpak/cargo-sources.json" ] || { echo "✖ flatpak/cargo-sources.json manquant" >&2; exit 1; }

mkdir -p "$OUT_DIR"
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/weeegus-flatpak-XXXXXX")"
trap 'rm -rf "$WORK_DIR"' EXIT

BUILD_MANIFEST="$MANIFEST"
if [ "$LOCAL" = "1" ]; then
  echo "→ Mode local : copie des sources de travail (hors target/dist/gen/.git)…"
  SRC_DIR="$WORK_DIR/src"
  mkdir -p "$SRC_DIR"
  git ls-files -z -co --exclude-standard | tar --null -T - -cf - | tar -xf - -C "$SRC_DIR"
  BUILDE_MANIFEST="$WORK_DIR/${APP_ID}.yml"
  cp "$ROOT_DIR/flatpak/cargo-sources.json" "$WORK_DIR/cargo-sources.json"
  MANIFEST="$MANIFEST" OUT_MANIFEST="$BUILDE_MANIFEST" SRC_DIR="$SRC_DIR" python3 -c '
import os, re
from pathlib import Path
text = Path(os.environ["MANIFEST"]).read_text()
replacement = "      - type: dir\n        path: " + os.environ["SRC_DIR"] + "\n      - cargo-sources.json\n"
new_text, count = re.subn(r"      - type: git\n(?:        [^\n]*\n)+      - cargo-sources\.json\n", replacement, text, count=1)
if count != 1:
    raise SystemExit("bloc de sources git introuvable dans le manifeste")
Path(os.environ["OUT_MANIFEST"]).write_text(new_text)
'
  BUILD_MANIFEST="$BUILDE_MANIFEST"
fi

BUILD_DIR="$ROOT_DIR/target/flatpak-build"
echo "→ Construction Flatpak (flatpak-builder)…"
rm -rf "$REPO_DIR"
flatpak-builder --user --force-clean --install-deps-from=flathub --default-branch=stable --state-dir="$ROOT_DIR/target/flatpak-builder-state" --repo="$REPO_DIR" "$BUILD_DIR" "$BUILD_MANIFEST"

if [ "$SKIP_REPO_UPDATE" = "0" ]; then
  echo "→ Finalisation du dépôt ostree (résumé, deltas statiques)…"
  flatpak build-update-repo --generate-static-deltas --prune "$REPO_DIR"
fi

echo "→ Création du bundle $BUNDLE…"
rm -f "$BUNDLE"
flatpak build-bundle "$REPO_DIR" "$BUNDLE" "$APP_ID" stable

cat > "$OUT_DIR/${APP_ID}.flatpakrepo" <<EOF
[Flatpak Repo]
Title=Weeegus Launcher
Url=${PUBLIC_URL}
Homepage=https://github.com/lovemakerz/Weeegus
Comment=Weeegus Launcher — version native Rust (Linux)
Description=Bibliothèque de jeux, launchers, préfixes Proton/Wine, artworks, radio et Weeegus Music.
GPGVerify=false
EOF

SUMS_FILE="$ROOT_DIR/dist/Weeegus_Rust_V${VERSION}_SHA256SUMS.txt"
if [ -f "$SUMS_FILE" ]; then
  (cd "$ROOT_DIR/dist" && sha256sum "flatpak/${BUNDLE##*/}" >> "$SUMS_FILE")
fi

echo "✔ Flatpak construit :"
echo "   • dépôt    : $REPO_DIR"
echo "   • bundle   : $BUNDLE"
echo "   • descriptif : $OUT_DIR/${APP_ID}.flatpakrepo (URL $PUBLIC_URL)"
echo "Installation locale du bundle : flatpak install --user \"$BUNDLE\""
echo "Dépôt auto-hébergé : publier $REPO_DIR sur $PUBLIC_URL puis « flatpak remote-add --user --if-not-exists weeegus $OUT_DIR/${APP_ID}.flatpakrepo »"
