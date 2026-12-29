#!/usr/bin/env python3
"""Vérifie la règle de traduction Weeegus : chaque clé existe dans les 14 langues,
les catalogues sont à jour et toutes les clés littérales utilisées dans l'interface existent."""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES_DIR = os.path.join(ROOT, 'ui', 'src', 'renderer', 'locales')
EXPECTED = ['fr', 'en', 'es', 'de', 'pt-BR', 'it', 'pl', 'tr', 'ru', 'uk', 'cs', 'zh-CN', 'ja', 'ko']

def fail(message):
    print('✖ ' + message, file=sys.stderr)
    sys.exit(1)

catalogs = {}
for loc in EXPECTED:
    path = os.path.join(LOCALES_DIR, loc + '.json')
    if not os.path.isfile(path):
        fail('catalogue manquant : ' + path)
    with open(path, encoding='utf-8') as f:
        catalogs[loc] = json.load(f)

reference = set(catalogs['fr'])
for loc in EXPECTED:
    keys = set(catalogs[loc])
    missing = sorted(reference - keys)
    extra = sorted(keys - reference)
    if missing or extra:
        fail(f'{loc}.json : {len(missing)} clé(s) manquante(s) {missing[:5]}, {len(extra)} en trop {extra[:5]}')
    empty = [k for k, v in catalogs[loc].items() if not isinstance(v, str) or not v.strip()]
    if empty:
        fail(f'{loc}.json : valeur vide pour {empty[:5]}')

# Toutes les clés littérales utilisées dans le renderer doivent exister.
renderer = os.path.join(ROOT, 'ui', 'src', 'renderer')
used = set()
for pattern in ('**/*.js', '*.html'):
    for path in glob.glob(os.path.join(renderer, pattern), recursive=True):
        norm = path.replace('\\', '/')
        if '/locales/' in norm:
            continue
        text = open(path, encoding='utf-8').read()
        for regex in (
            r"\bt\(\s*['\"]([^'\"]+)['\"]",
            r"\btKey\(\s*['\"]([^'\"]+)['\"]",
            r"\btr\(\s*['\"]([^'\"]+)['\"]",
            r"data-i18n(?:-[a-z-]+)?=\"([^\"]+)\"",
        ):
            used.update(re.findall(regex, text))
missing_used = sorted(k for k in used if k not in reference)
if missing_used:
    fail('clés utilisées absentes des catalogues : ' + ', '.join(missing_used[:10]))

# catalogs.js doit correspondre exactement aux JSON (sinon l'interface charge d'anciennes chaînes).
lines = ['window.WeeegusLocaleCatalogs = {']
for idx, loc in enumerate(EXPECTED):
    dumped = json.dumps(catalogs[loc], ensure_ascii=False, indent=2)
    indented = '\n'.join('  ' + line for line in dumped.splitlines())
    lines.append(f'  "{loc}": {indented}' + (',' if idx < len(EXPECTED) - 1 else ''))
lines.append('};')
expected_catalogs = '\n'.join(lines) + '\n'
catalogs_js = os.path.join(LOCALES_DIR, 'catalogs.js')
if not os.path.isfile(catalogs_js) or open(catalogs_js, encoding='utf-8').read() != expected_catalogs:
    fail('locales/catalogs.js ne correspond pas aux fichiers JSON (régénérer catalogs.js).')

print(f'✔ Traductions OK : {len(reference)} clés × {len(EXPECTED)} langues, {len(used)} clés utilisées vérifiées.')
