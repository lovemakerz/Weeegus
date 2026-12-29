#!/usr/bin/env bash
# Lancement de développement (profil XDG par défaut ou dossier portable passé en argument).
set -euo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
export WEBKIT_DISABLE_DMABUF_RENDERER="${WEBKIT_DISABLE_DMABUF_RENDERER:-1}"
if [ -n "${1:-}" ]; then
  export WEEGUS_PORTABLE_ROOT="$1"
  echo "→ Mode portable : $WEEGUS_PORTABLE_ROOT"
fi
exec cargo run -- "$@"
