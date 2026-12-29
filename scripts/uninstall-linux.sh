#!/usr/bin/env bash
# Désinstalle Weeegus Launcher (édition Rust) sans toucher aux données personnelles.
set -euo pipefail

BIN_DIR="${XDG_BIN_HOME:-$HOME/.local/bin}"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
ICON_BASE="$DATA_HOME/icons/hicolor"
APPS_DIR="$DATA_HOME/applications"

rm -f "$BIN_DIR/weeegus" "$APPS_DIR/weeegus.desktop"
for size in 32x32 128x128 256x256; do rm -f "$ICON_BASE/$size/apps/weeegus.png"; done
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$APPS_DIR" >/dev/null 2>&1 || true
# Correctif 120 Hz extrait au cache utilisateur (sans effet sur les données personnelles).
rm -f "${XDG_CACHE_HOME:-$HOME/.cache}/weegus/native"/libweeegus-vblank-*.so 2>/dev/null || true
# Greffons GStreamer de secours extraits au cache (ré-extraits automatiquement au prochain lancement).
rm -rf "${XDG_CACHE_HOME:-$HOME/.cache}/weegus"/gstreamer-1.0-* 2>/dev/null || true
command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q -f -t "$ICON_BASE" >/dev/null 2>&1 || true

echo "✔ Application désinstallée."
echo "Les données personnelles sont conservées dans : ${XDG_DATA_HOME:-$HOME/.local/share}/Weeegus"
echo "Pour les supprimer manuellement (irréversible) : rm -rf \"${XDG_DATA_HOME:-$HOME/.local/share}/Weeegus\""
