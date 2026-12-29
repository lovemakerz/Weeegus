#!/usr/bin/env bash
# Publie le dépôt Flatpak auto-hébergé sur GitHub Pages (branche gh-pages du dépôt public).
#
# Prérequis : scripts/build-flatpak.sh exécuté (dist/flatpak/repo + .flatpakrepo), gh authentifié.
# La branche gh-pages est régénérée à chaque publication (contenu statique : repo/ + index.html),
# puis Pages est activé si nécessaire. URL publique : https://lovemakerz.github.io/Weeegus/repo/
#
# Usage : scripts/publish-flatpak-pages.sh [--dry-run]
set -euo pipefail
ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1
APP_ID="io.github.lovemakerz.Weeegus"
REPO_SLUG="${WEEGUS_REPO:-lovemakerz/Weeegus}"
OWNER="${REPO_SLUG%%/*}"
REPO_NAME="${REPO_SLUG##*/}"
OWNER_LOWER="$(echo "$OWNER" | tr '[:upper:]' '[:lower:]')"
REPO_NAME_LOWER="$(echo "$REPO_NAME" | tr '[:upper:]' '[:lower:]')"
PAGES_URL="https://${OWNER_LOWER}.github.io/${REPO_NAME_LOWER}/"
REMOTE_URL="https://github.com/${REPO_SLUG}.git"
SRC_REPO="$ROOT_DIR/dist/flatpak/repo"
FLATPAKREPO="$ROOT_DIR/dist/flatpak/${APP_ID}.flatpakrepo"
VERSION="$(python3 -c "import json;print(json.load(open('version.json'))['version'])")"

[ -f "$SRC_REPO/summary" ] || { echo "✖ Dépôt Flatpak absent : lancez scripts/build-flatpak.sh" >&2; exit 1; }
[ -f "$FLATPAKREPO" ] || { echo "✖ ${APP_ID}.flatpakrepo absent" >&2; exit 1; }

WORK="$(mktemp -d "${TMPDIR:-/tmp}/weeegus-pages-XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

echo "→ Préparation de la branche gh-pages (${REPO_SLUG})…"
cp -a "$SRC_REPO" "$WORK/repo"
cp "$FLATPAKREPO" "$WORK/repo/"
cat > "$WORK/index.html" <<EOF
<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Weeegus Launcher — dépôt Flatpak</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 760px; margin: 3rem auto; padding: 0 1.2rem; line-height: 1.55; color: #1d1b2e; }
  code, pre { background: #f1effa; border-radius: 6px; }
  code { padding: .1rem .35rem; }
  pre { padding: .9rem 1rem; overflow-x: auto; }
  h1 { margin-bottom: .2rem; }
  .muted { color: #5b5870; }
  a { color: #4b3bd6; }
</style>
</head>
<body>
<h1>Weeegus Launcher — dépôt Flatpak</h1>
<p class="muted">Version native Rust · version ${VERSION} · <code>${APP_ID}</code></p>
<p>Dépôt Flatpak auto-hébergé (non signé GPG) pour Linux x86_64. Prérequis : Flatpak et le runtime
<code>org.gnome.Platform//51</code> (installé automatiquement par Flatpak).</p>
<h2>Ajouter le dépôt et installer</h2>
<pre>flatpak remote-add --user --if-not-exists weeegus ${PAGES_URL}repo/${APP_ID}.flatpakrepo
flatpak install --user weeegus ${APP_ID}</pre>
<h2>Mettre à jour</h2>
<pre>flatpak update --user ${APP_ID}</pre>
<p>Les mises à jour sont aussi proposées par votre magasin de logiciels (GNOME Software, Discover, Bazaar…).</p>
<h2>Dépôt brut</h2>
<p>Index OSTree : <a href="repo/">repo/</a> · Descriptif : <a href="repo/${APP_ID}.flatpakrepo">${APP_ID}.flatpakrepo</a></p>
<p class="muted">Projet : <a href="https://github.com/${REPO_SLUG}">github.com/${REPO_SLUG}</a> — licence MIT. Les jeux et outils de l'hôte (Steam, UMU, Proton, Wine) sont lancés via flatpak-spawn.</p>
</body>
</html>
EOF

if [ "$DRY_RUN" = "1" ]; then
  echo "→ Simulation : contenu prêt dans $WORK (non poussé)."
  ls "$WORK" | head
  exit 0
fi

command -v gh >/dev/null 2>&1 || { echo "✖ gh requis" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "✖ gh non authentifié" >&2; exit 1; }

(
  cd "$WORK"
  git init -q -b gh-pages
  git config user.name "LoVeMaKeRz"
  git config user.email "19786231+lovemakerz@users.noreply.github.com"
  git add -A
  git commit -q -m "Dépôt Flatpak Weeegus ${VERSION}"
  git remote add origin "$REMOTE_URL"
  echo "→ Envoi de la branche gh-pages…"
  git -c credential.helper= -c credential.helper='!gh auth git-credential' push --force -q origin gh-pages 2>/dev/null
)

# Activer GitHub Pages sur la branche gh-pages si ce n'est pas déjà fait (409 = déjà activé).
if ! gh api "repos/${REPO_SLUG}/pages" >/dev/null 2>&1; then
  echo "→ Activation de GitHub Pages (branche gh-pages)…"
  if ! gh api --method POST "repos/${REPO_SLUG}/pages" -f "source[branch]=gh-pages" -f "source[path]=/" >/dev/null 2>&1; then
    # Le push de la branche a pu activer Pages automatiquement (HTTP 409) : on vérifie.
    gh api "repos/${REPO_SLUG}/pages" >/dev/null 2>&1 || { echo "✖ Activation de GitHub Pages impossible" >&2; exit 1; }
  fi
  echo "   Pages activé (le premier déploiement peut prendre une minute)."
fi

echo "✔ Dépôt Flatpak publié : ${PAGES_URL}repo/"
echo "   Ajout : flatpak remote-add --user --if-not-exists weeegus ${PAGES_URL}repo/${APP_ID}.flatpakrepo"
