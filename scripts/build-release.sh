#!/usr/bin/env bash
# Construit les livrables : archive binaire Linux (tarball), archive source complète, AppImage si
# l'outil Tauri est disponible, manifeste de mise à jour (version.json) et empreintes SHA-256.
#
# Prérequis : Rust/Cargo, python3, tar. AppImage : `cargo install tauri-cli --version "^2"`,
# `patchelf` et plugins GStreamer (good/bad/libav). Construire l'AppImage dans un rootfs Arch Linux
# officiel x86_64 (dépôts core/extra, sans dépôts CachyOS znver4/v4) : les bibliothèques copiées
# dans l'AppImage doivent être compilées pour x86-64 de base, pas AVX2/AVX-512.
# Usage : scripts/build-release.sh [--channel stable|beta] [--skip-tests] [--skip-appimage] [--no-appimage]
set -euo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

CHANNEL="stable"
SKIP_TESTS=0
SKIP_APPIMAGE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --channel) CHANNEL="${2:-stable}"; shift 2 ;;
    --channel=*) CHANNEL="${1#*=}"; shift ;;
    --skip-tests) SKIP_TESTS=1; shift ;;
    --skip-appimage|--no-appimage) SKIP_APPIMAGE=1; shift ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "Option inconnue : $1" >&2; exit 1 ;;
  esac
done
if [ "$CHANNEL" != "stable" ] && [ "$CHANNEL" != "beta" ]; then
  echo "Canal invalide : $CHANNEL (stable ou beta)" >&2
  exit 1
fi

VERSION="$(python3 -c "import json;print(json.load(open('version.json'))['version'])")"
NAME="Weeegus_Rust_V${VERSION}"
DIST="$ROOT_DIR/dist"
mkdir -p "$DIST"

# --- Compatibilité CPU x86-64 ---
# Sur certaines distributions (CachyOS/Arch 2026), les objets de démarrage glibc
# (Scrt1.o/crt1.o) déclarent « x86 ISA needed: baseline, v2, v3, v4 » dans
# .note.gnu.property. ld.so refuse alors le binaire sur les CPU plus anciens avec
# « CPU ISA level is lower than required ». Le code est compilé pour la base x86-64 :
# on retire cette note après chaque édition de liens via un wrapper de linker.
if [ "$(uname -m)" = "x86_64" ] && command -v objcopy >/dev/null 2>&1; then
  LINKER_WRAPPER_DIR="$ROOT_DIR/target/weeegus-link-tools"
  mkdir -p "$LINKER_WRAPPER_DIR"
  LINKER_WRAPPER="$LINKER_WRAPPER_DIR/weeegus-link-clean.sh"
  REAL_LINKER="${CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER:-${CC:-cc}}"
  cat > "$LINKER_WRAPPER" <<WRAPPER
#!/bin/sh
"$REAL_LINKER" "\$@" || exit \$?
out=""
want_out=0
for arg in "\$@"; do
  if [ "\$want_out" = "1" ]; then out="\$arg"; want_out=0; continue; fi
  if [ "\$arg" = "-o" ]; then want_out=1; fi
done
if [ -n "\$out" ] && [ -f "\$out" ]; then
  objcopy --remove-section .note.gnu.property "\$out" 2>/dev/null || true
fi
exit 0
WRAPPER
  chmod +x "$LINKER_WRAPPER"
  export CARGO_TARGET_X86_64_UNKNOWN_LINUX_GNU_LINKER="$LINKER_WRAPPER"
fi

echo "→ Vérification des traductions (14 langues)…"
python3 scripts/check-locales.py

if [ "$SKIP_TESTS" = "0" ]; then
  echo "→ Tests Rust…"
  cargo test --quiet
fi

echo "→ Compilation release…"
cargo build --release --quiet
if [ "$(uname -m)" = "x86_64" ] && command -v objcopy >/dev/null 2>&1; then
  objcopy --remove-section .note.gnu.property target/release/weeegus 2>/dev/null || true
fi

STAGE="$DIST/stage-linux"
rm -rf "$STAGE"
mkdir -p "$STAGE/bin" "$STAGE/icons" "$STAGE/scripts"
cp "$ROOT_DIR/target/release/weeegus" "$STAGE/bin/weeegus"
strip "$STAGE/bin/weeegus" 2>/dev/null || true
cp "$ROOT_DIR"/icons/32x32.png "$ROOT_DIR"/icons/128x128.png "$ROOT_DIR"/icons/128x128@2x.png "$ROOT_DIR"/icons/icon.png "$ROOT_DIR"/icons/icon.ico "$STAGE/icons/"
cp "$ROOT_DIR/scripts/install-linux.sh" "$ROOT_DIR/scripts/uninstall-linux.sh" "$ROOT_DIR/scripts/setup-gstreamer-linux.sh" "$STAGE/scripts/"
chmod +x "$STAGE/scripts/"*.sh
cp "$ROOT_DIR/README.md" "$ROOT_DIR/version.json" "$STAGE/"
if [ -f "$ROOT_DIR/docs/CONTINUITE_RUST_V${VERSION}.md" ]; then
  cp "$ROOT_DIR/docs/CONTINUITE_RUST_V${VERSION}.md" "$STAGE/"
fi
for f in "$ROOT_DIR"/LICENSE*; do
  if [ -f "$f" ]; then cp "$f" "$STAGE/"; fi
done
TARBALL="$DIST/${NAME}_Linux_x86_64.tar.gz"
tar -C "$STAGE" -czf "$TARBALL" .
rm -rf "$STAGE"

echo "→ Archive source (sans target ni dist)…"
python3 - "$ROOT_DIR" "$DIST/${NAME}_Source.zip" <<'PY'
import os, sys, zipfile
root, out = sys.argv[1], sys.argv[2]

def keep_dir(rel_dir):
    parts = [p for p in rel_dir.split('/') if p]
    if parts and parts[0] in ('target', 'dist', 'gen', '.git'):
        return False
    if len(parts) >= 2 and parts[0] == 'ui' and parts[1] == 'node_modules':
        if len(parts) == 2:
            return True
        if parts[2] != 'hls.js':
            return False
        if len(parts) == 3:
            return True
        return parts[3] == 'dist'
    return True

with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for base, dirs, files in os.walk(root):
        rel = os.path.relpath(base, root).replace(os.sep, '/')
        rel = '' if rel == '.' else rel
        dirs[:] = sorted(d for d in dirs if keep_dir((rel + '/' + d) if rel else d))
        for f in sorted(files):
            full = os.path.join(base, f)
            if f.endswith('.tmp') or f.endswith('.log'):
                continue
            arc = os.path.relpath(full, root).replace(os.sep, '/')
            z.write(full, arc)
print('ok')
PY

# ---- AppImage (optionnelle : nécessite cargo-tauri) -------------------------------------------
APPIMAGE_SRC=""
APPIMAGE_DEST="$DIST/${NAME}_x86_64.AppImage"
if [ "$SKIP_APPIMAGE" = "0" ]; then
  TAURI_CLI=""
  if command -v cargo-tauri >/dev/null 2>&1; then
    TAURI_CLI="cargo-tauri"
  elif cargo tauri --version >/dev/null 2>&1; then
    TAURI_CLI="cargo tauri"
  fi
  if [ -n "$TAURI_CLI" ]; then
    rm -f "$APPIMAGE_DEST"
    echo "→ Construction de l'AppImage (tauri build --bundles appimage)…"
    # Le bundler Tauri refuse un frontendDist contenant node_modules : on empaquette une copie
    # propre de l'interface (sans node_modules), le temps du build AppImage uniquement.
    STAGE_UI="$ROOT_DIR/target/tauri-appimage-ui"
    rm -rf "$STAGE_UI"
    mkdir -p "$STAGE_UI"
    cp -a "$ROOT_DIR/ui/." "$STAGE_UI/"
    rm -rf "$STAGE_UI/node_modules"
    # Scanner GStreamer : le plugin Tauri (linuxdeploy-plugin-gstreamer) cherche les helpers dans un
    # chemin Debian (/usr/lib/x86_64-linux-gnu/gstreamer1.0/gstreamer-1.0) ; sur Arch ils sont dans
    # /usr/lib/gstreamer-1.0. Sans GSTREAMER_HELPERS_DIR, le hook AppRun pointe vers un scanner absent
    # (« External plugin loader failed »). On fournit un dossier temporaire ne contenant que les helpers.
    GST_HELPERS_TMP="$ROOT_DIR/target/gstreamer-helpers"
    rm -rf "$GST_HELPERS_TMP"
    mkdir -p "$GST_HELPERS_TMP"
    for h in /usr/lib/gstreamer-1.0/gst-plugin-scanner /usr/lib/gstreamer-1.0/gst-ptp-helper; do
      if [ -x "$h" ]; then cp "$h" "$GST_HELPERS_TMP/"; fi
    done
    GST_HELPERS_ENV=()
    if [ -n "$(ls -A "$GST_HELPERS_TMP" 2>/dev/null)" ]; then
      GST_HELPERS_ENV=(GSTREAMER_HELPERS_DIR="$GST_HELPERS_TMP")
    fi
    # `tauri build` reconstruit le binaire release puis empaquette ; les outils linuxdeploy/AppRun
    # sont téléchargés automatiquement par le bundler Tauri s'ils manquent.
    if env "${GST_HELPERS_ENV[@]}" $TAURI_CLI build --bundles appimage --config '{"build":{"frontendDist":"target/tauri-appimage-ui"}}'; then
      APPIMAGE_SRC="$(ls -t "$ROOT_DIR"/target/release/bundle/appimage/*.AppImage 2>/dev/null | head -1 || true)"
      if [ -n "$APPIMAGE_SRC" ] && [ -f "$APPIMAGE_SRC" ]; then
        cp "$APPIMAGE_SRC" "$APPIMAGE_DEST"
        chmod +x "$APPIMAGE_DEST"
        echo "   AppImage : $APPIMAGE_DEST"
      else
        echo "   ⚠ Aucune AppImage produite par tauri build." >&2
      fi
    else
      echo "   ⚠ Échec de la construction AppImage (le tarball reste produit)." >&2
    fi
  else
    echo "→ AppImage ignorée : cargo-tauri absent (cargo install tauri-cli --version \"^2\")."
  fi
fi

# ---- Manifeste de mise à jour ------------------------------------------------------------------
NOTES_FILE="docs/RELEASE_NOTES_V${VERSION}.md"
MANIFEST_ARGS=(--version "$VERSION" --channel "$CHANNEL" --output "$DIST/update/version.json"
  --artifact "linux-tarball=$TARBALL")
if [ -f "$APPIMAGE_DEST" ]; then MANIFEST_ARGS+=(--artifact "linux-appimage=$APPIMAGE_DEST"); fi
WINDOWS_ZIP="$DIST/${NAME}_Windows_x86_64.zip"
if [ -f "$WINDOWS_ZIP" ]; then MANIFEST_ARGS+=(--artifact "windows-zip=$WINDOWS_ZIP"); fi
if [ -f "$NOTES_FILE" ]; then MANIFEST_ARGS+=(--notes-file "$NOTES_FILE"); fi
echo "→ Génération du manifeste de mise à jour ($CHANNEL)…"
python3 "$ROOT_DIR/scripts/make-update-manifest.py" "${MANIFEST_ARGS[@]}"

cd "$DIST"
SUM_FILES=("${NAME}_Linux_x86_64.tar.gz" "${NAME}_Source.zip")
if [ -f "$APPIMAGE_DEST" ]; then SUM_FILES+=("${NAME}_x86_64.AppImage"); fi
if [ -f "$WINDOWS_ZIP" ]; then SUM_FILES+=("${NAME}_Windows_x86_64.zip"); fi
SUM_FILES+=("update/version.json")
sha256sum "${SUM_FILES[@]}" > "${NAME}_SHA256SUMS.txt"

echo "✔ Livrables dans $DIST :"
ls -lh "${SUM_FILES[@]}" "${NAME}_SHA256SUMS.txt" | sed 's/^/   /'
echo "→ Publication GitHub (plus tard) : scripts/publish-release.sh --channel $CHANNEL"
