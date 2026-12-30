#!/usr/bin/env bash
# Installation utilisateur de Weeegus Launcher (édition Rust) — réversible, sans root.
# Usage : ./scripts/install-linux.sh [--no-build]
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
NO_BUILD=0
[ "${1:-}" = "--no-build" ] && NO_BUILD=1

# Localisation du binaire : tarball release (bin/weeegus) sinon build local (target/release/weeegus)
ROOT_DIR="$(cd -- "$SCRIPT_DIR/.." && pwd)"
if [ -x "$ROOT_DIR/bin/weeegus" ]; then
  BIN_SRC="$ROOT_DIR/bin/weeegus"
  ICON_DIR="$ROOT_DIR/icons"
elif [ -f "$ROOT_DIR/target/release/weeegus" ]; then
  BIN_SRC="$ROOT_DIR/target/release/weeegus"
  ICON_DIR="$ROOT_DIR/icons"
else
  if [ "$NO_BUILD" = "1" ]; then
    echo "Binaire introuvable. Retirez --no-build ou compilez avec : cargo build --release" >&2
    exit 1
  fi
  echo "→ Compilation release (cargo build --release)…"
  (cd "$ROOT_DIR" && cargo build --release)
  BIN_SRC="$ROOT_DIR/target/release/weeegus"
  ICON_DIR="$ROOT_DIR/icons"
fi

BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
ICON_BASE="$DATA_HOME/icons/hicolor"
APPS_DIR="$DATA_HOME/applications"
mkdir -p "$BIN_DIR" "$APPS_DIR" "$ICON_BASE/32x32/apps" "$ICON_BASE/128x128/apps" "$ICON_BASE/256x256/apps"

install -m 755 "$BIN_SRC" "$BIN_DIR/weeegus"
[ -f "$ICON_DIR/32x32.png" ] && install -m 644 "$ICON_DIR/32x32.png" "$ICON_BASE/32x32/apps/weeegus.png"
[ -f "$ICON_DIR/128x128.png" ] && install -m 644 "$ICON_DIR/128x128.png" "$ICON_BASE/128x128/apps/weeegus.png"
[ -f "$ICON_DIR/128x128@2x.png" ] && install -m 644 "$ICON_DIR/128x128@2x.png" "$ICON_BASE/256x256/apps/weeegus.png"

cat > "$APPS_DIR/weeegus.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Weeegus Launcher
Name[fr]=Weeegus Launcher
Comment=Weeegus Launcher — édition Rust native
Exec=$BIN_DIR/weeegus
Icon=weeegus
Terminal=false
Categories=Game;
StartupNotify=true
StartupWMClass=weeegus
EOF

command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -f -t "$ICON_BASE" >/dev/null 2>&1 || true

# Audio/vidéo WebKitGTK : depuis la V0.5.13, Weeegus embarque les greffons gst-plugins-good et les
# extrait automatiquement dans le cache utilisateur si le système n'en fournit pas. Aucun
# téléchargement ni droit administrateur n'est nécessaire ici.
if command -v gst-inspect-1.0 >/dev/null 2>&1 && ! gst-inspect-1.0 autoaudiosink >/dev/null 2>&1; then
  echo "ℹ Greffon audio GStreamer système absent : Weeegus utilisera automatiquement ses greffons embarqués."
fi

echo "✔ Weeegus Rust V0.5.25 installé :"
echo "   • binaire  : $BIN_DIR/weeegus"
echo "   • menu    : $APPS_DIR/weeegus.desktop (KDE / application launcher)"
echo "   • données  : ${XDG_DATA_HOME:-$HOME/.local/share}/Weeegus (créé au premier lancement)"
echo "Lancement : weeegus   (ou depuis le menu des applications)"
echo "Désinstallation : $SCRIPT_DIR/uninstall-linux.sh (les données sont conservées)"
