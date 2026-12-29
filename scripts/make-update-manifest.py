#!/usr/bin/env python3
"""Génère le manifeste de mise à jour Weeegus Rust (version.json) à partir des artefacts construits.

Exemple :
  python3 scripts/make-update-manifest.py \
      --version 0.5.16 --channel stable \
      --artifact linux-tarball=dist/Weeegus_Rust_V0.5.16_Linux_x86_64.tar.gz \
      --artifact linux-appimage=dist/Weeegus_Rust_V0.5.16_x86_64.AppImage \
      --notes-file docs/RELEASE_NOTES_V0.5.16.md \
      --output dist/update/version.json

Le manifeste produit est multi-paquets : l'application choisit le paquet correspondant à son canal
d'installation (tarball, AppImage, zip Windows) et Flatpak / les paquets système ne téléchargent rien.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import sys
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_REPO = 'lovemakerz/Weeegus'
APP_ID = 'weeegus-rust'

PACKAGE_TYPES = {
    'linux-tarball': 'linux-rust-tar-gz',
    'linux-appimage': 'linux-appimage',
    'windows-zip': 'windows-rust-zip',
}


def fail(message):
    print('✖ ' + message, file=sys.stderr)
    sys.exit(1)


def sha256_file(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def crc32_file(path):
    value = 0
    with open(path, 'rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            value = zlib.crc32(chunk, value)
    return format(value & 0xFFFFFFFF, '08x')


def read_changelog(notes_file, fallback):
    lines = []
    if notes_file and os.path.isfile(notes_file):
        with open(notes_file, encoding='utf-8') as handle:
            for raw in handle:
                line = raw.strip()
                if not line or line.startswith('#'):
                    continue
                if line.startswith(('- ', '* ')):
                    line = line[2:].strip()
                if line:
                    lines.append(line)
    if not lines and fallback:
        lines.append(str(fallback).strip())
    return lines


def main():
    parser = argparse.ArgumentParser(description='Génère version.json (manifeste de mise à jour Weeegus Rust).')
    parser.add_argument('--version', required=True)
    parser.add_argument('--channel', choices=['stable', 'beta'], default='stable')
    parser.add_argument('--repo', default=DEFAULT_REPO)
    parser.add_argument('--tag', default='')
    parser.add_argument('--artifact', action='append', default=[], metavar='KEY=PATH',
                        help='KEY parmi : ' + ', '.join(PACKAGE_TYPES) + ' (répétable)')
    parser.add_argument('--notes-file', default='')
    parser.add_argument('--changelog', action='append', default=[],
                        help='Ligne de journal des modifications (prioritaire sur --notes-file)')
    parser.add_argument('--mandatory', action='store_true')
    parser.add_argument('--minimum-version', default='')
    parser.add_argument('--release-date', default=dt.date.today().isoformat())
    parser.add_argument('--output', required=True)
    args = parser.parse_args()

    version = args.version.strip().lstrip('vV')
    if not version:
        fail('version vide')
    tag = args.tag.strip() or (f'v{version}' if args.channel == 'stable' else 'beta')
    base_url = f'https://github.com/{args.repo}/releases/download/{tag}'

    packages = {}
    for spec in args.artifact:
        if '=' not in spec:
            fail('artefact invalide (attendu KEY=PATH) : ' + spec)
        key, path = spec.split('=', 1)
        if key not in PACKAGE_TYPES:
            fail(f'clé de paquet inconnue « {key} » (attendu : {", ".join(PACKAGE_TYPES)})')
        if key in packages:
            fail('paquet fourni deux fois : ' + key)
        if not os.path.isfile(path):
            fail('artefact introuvable : ' + path)
        filename = os.path.basename(path)
        packages[key] = {
            'package_type': PACKAGE_TYPES[key],
            'file_name': filename,
            'download_url': f'{base_url}/{filename}',
            'sha256': sha256_file(path),
            'size': os.path.getsize(path),
            'crc32': crc32_file(path),
        }
    if not packages:
        fail('aucun artefact fourni (--artifact)')

    project_meta = {}
    meta_path = os.path.join(ROOT, 'version.json')
    if os.path.isfile(meta_path):
        try:
            with open(meta_path, encoding='utf-8') as handle:
                project_meta = json.load(handle)
        except Exception as error:  # noqa: BLE001
            fail(f'version.json illisible : {error}')

    changelog = [line.strip() for line in args.changelog if line and line.strip()]
    if not changelog:
        changelog = read_changelog(args.notes_file, project_meta.get('notes', ''))

    manifest = {
        'app': APP_ID,
        'version': version,
        'channel': args.channel,
        'release_date': args.release_date,
        'release_url': f'https://github.com/{args.repo}/releases/tag/{tag}',
        'mandatory': bool(args.mandatory or project_meta.get('mandatory', False)),
        'minimum_version': args.minimum_version or str(project_meta.get('minimum_version', '0.0.0')),
        'changelog': changelog,
        'packages': packages,
    }

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, 'w', encoding='utf-8') as handle:
        json.dump(manifest, handle, ensure_ascii=False, indent=2)
        handle.write('\n')
    print(f'✔ Manifeste {args.channel} V{version} : {args.output}')
    for key, package in packages.items():
        print(f'   • {key:<15} {package["file_name"]} ({package["size"]} octets, sha256 {package["sha256"][:12]}…)')


if __name__ == '__main__':
    main()
