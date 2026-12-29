#!/usr/bin/env bash
# Régénère le paquet de secours GStreamer embarqué dans le binaire Weeegus.
# Source : dossier de greffons gst-plugins-good extraits par setup-gstreamer-linux.sh
# (paquet officiel Arch/CachyOS, licence LGPL). Le binaire extrait ce paquet dans le cache
# utilisateur si aucun dossier de greffons complet n'est trouvé au démarrage.
# Usage : ./scripts/pack-gstreamer-linux.sh [dossier_source]
set -euo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="${1:-${XDG_DATA_HOME:-$HOME/.local/share}/Weeegus/runtime/gstreamer-1.0}"
OUT="$ROOT_DIR/native/gstreamer-good.tar.gz"
for f in libgstautodetect.so libgstmatroska.so libgstvpx.so; do
  [ -f "$SRC/$f" ] || { echo "Greffon introuvable : $SRC/$f" >&2; exit 1; }
done
mkdir -p "$ROOT_DIR/native"
tar --sort=name --mtime='2026-12-14 00:00:00Z' --owner=0 --group=0 --numeric-owner \
  -C "$SRC" -czf "$OUT" .
echo "✔ Paquet GStreamer embarqué mis à jour : $OUT ($(du -h "$OUT" | cut -f1))"
