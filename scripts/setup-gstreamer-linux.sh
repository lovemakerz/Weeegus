#!/usr/bin/env bash
# Installe localement les greffons GStreamer « good » manquants pour Weeegus (sans root, réversible).
#
# Pourquoi : sous Linux, WebKitGTK utilise GStreamer pour tout le son et la vidéo.
# Sans le greffon « autoaudiosink » (paquet gst-plugins-good), WebKitWebProcess s'arrête
# brutalement dès qu'un son est joué (radio, Easter Egg, couvertures animées WebM).
#
# Ce script télécharge le paquet officiel de la distribution (Arch / CachyOS), vérifie sa
# signature, puis extrait uniquement les greffons dans :
#   ${XDG_DATA_HOME:-~/.local/share}/Weeegus/runtime/gstreamer-1.0
# Weeegus ajoute automatiquement ce dossier à GST_PLUGIN_PATH au démarrage.
#
# Usage :
#   ./scripts/setup-gstreamer-linux.sh              installe les greffons locaux
#   ./scripts/setup-gstreamer-linux.sh --uninstall  retire uniquement les greffons locaux
set -euo pipefail

DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}"
RUNTIME_DIR="$DATA_HOME/Weeegus/runtime/gstreamer-1.0"

if [ "${1:-}" = "--uninstall" ]; then
  if [ -d "$RUNTIME_DIR" ]; then
    rm -rf "$RUNTIME_DIR"
    echo "✔ Greffons GStreamer locaux retirés : $RUNTIME_DIR"
  else
    echo "Aucun greffon local à retirer ($RUNTIME_DIR absent)."
  fi
  exit 0
fi

if ! command -v gst-inspect-1.0 >/dev/null 2>&1; then
  echo "GStreamer (gst-inspect-1.0) est introuvable. Installez d'abord gstreamer et webkit2gtk-4.1." >&2
  exit 1
fi

if [ -f "$RUNTIME_DIR/.source-package" ] && GST_PLUGIN_PATH="$RUNTIME_DIR" gst-inspect-1.0 autoaudiosink >/dev/null 2>&1; then
  echo "✔ Greffons GStreamer locaux déjà installés : $RUNTIME_DIR ($(cat "$RUNTIME_DIR/.source-package"))."
  exit 0
fi

if gst-inspect-1.0 autoaudiosink >/dev/null 2>&1; then
  echo "✔ Le greffon audio autoaudiosink est déjà disponible sur le système : rien à faire."
  [ -d "$RUNTIME_DIR" ] && echo "  (Des greffons locaux existent aussi dans $RUNTIME_DIR ; supprimez-les avec --uninstall si inutiles.)"
  exit 0
fi

# Si le dépôt contient le paquet embarqué (native/gstreamer-good.tar.gz), l'utiliser sans réseau.
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
EMBEDDED_BUNDLE="$SCRIPT_DIR/../native/gstreamer-good.tar.gz"
if [ -f "$EMBEDDED_BUNDLE" ]; then
  BUNDLE_TMP="$(mktemp -d "${TMPDIR:-/tmp}/weeegus-gst-bundle.XXXXXX")"
  if tar -xzf "$EMBEDDED_BUNDLE" -C "$BUNDLE_TMP" 2>/dev/null && [ -f "$BUNDLE_TMP/libgstautodetect.so" ]; then
    mkdir -p "$(dirname "$RUNTIME_DIR")"
    rm -rf "$RUNTIME_DIR"
    mv "$BUNDLE_TMP" "$RUNTIME_DIR"
    if [ ! -f "$RUNTIME_DIR/.source-package" ]; then
      printf '%s\n' "gst-plugins-good embarqué (native/gstreamer-good.tar.gz)" > "$RUNTIME_DIR/.source-package"
    fi
    echo "✔ Greffons GStreamer embarqués installés localement : $RUNTIME_DIR (sans réseau)"
    exit 0
  fi
  rm -rf "$BUNDLE_TMP"
fi


if ! command -v pacman >/dev/null 2>&1; then
  echo "Ce script automatise l'installation sans root sur Arch Linux / CachyOS uniquement." >&2
  echo "Sur une autre distribution, installez le paquet « good » de GStreamer avec votre gestionnaire :" >&2
  echo "  • Debian / Ubuntu : sudo apt install gstreamer1.0-plugins-good" >&2
  echo "  • Fedora          : sudo dnf install gstreamer1-plugins-good" >&2
  echo "  • openSUSE        : sudo zypper install gstreamer-plugins-good" >&2
  exit 1
fi

for tool in curl bsdtar gpg awk ldd; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    echo "Outil requis introuvable : $tool" >&2
    exit 1
  fi
done

URL="$(pacman -Sp gst-plugins-good 2>/dev/null | tail -n 1 || true)"
if [ -z "$URL" ] || ! printf '%s' "$URL" | grep -q '\.pkg\.tar\.zst$'; then
  echo "Impossible de déterminer l'URL du paquet gst-plugins-good via pacman -Sp." >&2
  echo "Vérifiez votre connexion ou installez-le avec : sudo pacman -S gst-plugins-good" >&2
  exit 1
fi

CORE_VERSION="$(pacman -Q gstreamer 2>/dev/null | awk '{print $2}' || true)"
PKG_FILE="$(basename "$URL")"
if [ -n "$CORE_VERSION" ] && ! printf '%s' "$PKG_FILE" | grep -q -- "-${CORE_VERSION}-"; then
  echo "Version incompatible : GStreamer installé = $CORE_VERSION, paquet proposé = $PKG_FILE." >&2
  echo "Mettez d'abord le système à jour (sudo pacman -Syu), puis relancez ce script." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/weeegus-gst.XXXXXX")"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

echo "→ Téléchargement de $PKG_FILE …"
curl -fsSL --retry 2 "$URL" -o "$TMP_DIR/$PKG_FILE"
curl -fsSL --retry 2 "$URL.sig" -o "$TMP_DIR/$PKG_FILE.sig"

if [ -r /etc/pacman.d/gnupg/pubring.kbx ]; then
  echo "→ Vérification de la signature du paquet officiel …"
  if ! gpg --homedir /etc/pacman.d/gnupg --batch --status-fd 1 --verify \
      "$TMP_DIR/$PKG_FILE.sig" "$TMP_DIR/$PKG_FILE" >/dev/null 2>&1; then
    echo "Signature du paquet invalide : installation annulée par sécurité." >&2
    exit 1
  fi
else
  echo "⚠ Trousseau pacman illisible : signature non vérifiée (téléchargement HTTPS depuis le miroir configuré)."
fi

STAGE="$TMP_DIR/plugins"
mkdir -p "$STAGE"
bsdtar -xf "$TMP_DIR/$PKG_FILE" -C "$TMP_DIR" \
  'usr/lib/gstreamer-1.0/*.so' 2>/dev/null || bsdtar -xf "$TMP_DIR/$PKG_FILE" -C "$TMP_DIR"
SRC_PLUGINS="$TMP_DIR/usr/lib/gstreamer-1.0"
if [ ! -d "$SRC_PLUGINS" ]; then
  echo "Le paquet ne contient pas le dossier de greffons attendu." >&2
  exit 1
fi
cp -a "$SRC_PLUGINS"/. "$STAGE"/

# Retire les greffons dont une bibliothèque manque sur ce système (évite des avertissements au scan).
removed=0
for so in "$STAGE"/*.so; do
  [ -e "$so" ] || continue
  if ldd "$so" 2>/dev/null | grep -q "not found"; then
    rm -f "$so"
    removed=$((removed + 1))
  fi
done

if ! ls "$STAGE"/*.so >/dev/null 2>&1; then
  echo "Aucun greffon compatible extrait : installation annulée." >&2
  exit 1
fi

mkdir -p "$(dirname "$RUNTIME_DIR")"
NEW_DIR="$RUNTIME_DIR.new.$$"
rm -rf "$NEW_DIR"
mv "$STAGE" "$NEW_DIR"
rm -rf "$RUNTIME_DIR"
mv "$NEW_DIR" "$RUNTIME_DIR"
printf '%s\n' "$PKG_FILE" > "$RUNTIME_DIR/.source-package"

echo "✔ Greffons GStreamer installés localement : $RUNTIME_DIR"
if [ "$removed" -gt 0 ]; then ignored=" (${removed} ignorés car dépendance absente)"; else ignored=""; fi
echo "   • $(ls "$RUNTIME_DIR"/*.so | wc -l) greffons actifs${ignored}"
if GST_PLUGIN_PATH="$RUNTIME_DIR" gst-inspect-1.0 autoaudiosink >/dev/null 2>&1; then
  echo "   • autoaudiosink : disponible"
else
  echo "⚠ autoaudiosink reste indisponible : utilisez plutôt l'installation système (sudo pacman -S gst-plugins-good)." >&2
  exit 1
fi
echo "Relancez Weeegus : le son (radio, Easter Egg, vidéos WebM) sera pris en charge."
