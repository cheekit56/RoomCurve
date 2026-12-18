#!/usr/bin/env python3
"""Scheda winget di RoomCurve (manifest multi-file, schema 1.10.0), solo da rivedere: non invia niente a Microsoft.

Uso: python3 winget/genera.py --version 3.16.1 --sha256 <hash> [--date 2026-12-18] [--out winget/manifests]

I dati dell'installazione vengono dal programma vero (electron-builder, NSIS per utente):
- editore in «App installate» = autore di package.json («RoomCurve contributors»)
- nome in «App installate» = «RoomCurve <versione>»
- chiave di disinstallazione = GUID di electron-builder (UUID v5 dell'appId)
"""
import argparse, json, os, uuid

ID = 'AlessandroOrlandini.RoomCurve'
REPO = 'https://github.com/orlandinialle12/RoomCurve'
SCHEMA = '1.10.0'
HDR = '# yaml-language-server: $schema=https://aka.ms/winget-manifest.{t}.{v}.schema.json\n'


def q(s):
    return json.dumps(s, ensure_ascii=False)   # stringa YAML sicura (JSON è YAML valido)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--version', required=True)
    ap.add_argument('--sha256', required=True)
    ap.add_argument('--date', default='')
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), 'manifests'))
    a = ap.parse_args()
    v = a.version.lstrip('v')
    sha = a.sha256.replace('sha256:', '').upper()
    if len(sha) != 64:
        raise SystemExit('SHA-256 non valido')
    pkg = json.load(open(os.path.join(os.path.dirname(__file__), '..', 'package.json'), encoding='utf-8'))
    publisher = pkg['author']['name'] if isinstance(pkg.get('author'), dict) else pkg.get('author')
    guid = str(uuid.uuid5(uuid.UUID('50e065bc-3134-11e6-9bab-38c9862bdaf3'), pkg['build']['appId']))
    url = f'{REPO}/releases/download/v{v}/RoomCurve-Windows.exe'
    d = os.path.join(a.out, 'a', 'AlessandroOrlandini', 'RoomCurve', v)
    os.makedirs(d, exist_ok=True)
    base = f'{ID}'

    files = {}
    files[f'{base}.yaml'] = HDR.format(t='version', v=SCHEMA) + f"""
PackageIdentifier: {ID}
PackageVersion: {v}
DefaultLocale: en-US
ManifestType: version
ManifestVersion: {SCHEMA}
"""
    files[f'{base}.installer.yaml'] = HDR.format(t='installer', v=SCHEMA) + f"""
PackageIdentifier: {ID}
PackageVersion: {v}
InstallerType: nullsoft
Scope: user
InstallModes:
- interactive
- silent
- silentWithProgress
InstallerSwitches:
  Silent: /S /currentuser
  SilentWithProgress: /S /currentuser
UpgradeBehavior: install
{f'ReleaseDate: {a.date}' if a.date else ''}
AppsAndFeaturesEntries:
- DisplayName: {q('RoomCurve ' + v)}
  Publisher: {q(publisher)}
  DisplayVersion: {q(v)}
  ProductCode: {q(guid)}
Installers:
- Architecture: x64
  InstallerUrl: {url}
  InstallerSha256: {sha}
  ProductCode: {q(guid)}
ManifestType: installer
ManifestVersion: {SCHEMA}
"""
    common = f"""PackageIdentifier: {ID}
PackageVersion: {v}
Publisher: {q(publisher)}
PublisherUrl: https://github.com/orlandinialle12
PublisherSupportUrl: {REPO}/issues
Author: Alessandro Orlandini, Mauro Ottonello
PackageName: RoomCurve
PackageUrl: {REPO}
License: GPL-3.0-or-later
LicenseUrl: {REPO}/blob/main/LICENSE.txt
ReleaseNotesUrl: {REPO}/releases/tag/v{v}
"""
    files[f'{base}.locale.en-US.yaml'] = HDR.format(t='defaultLocale', v=SCHEMA) + f"""
PackageLocale: en-US
{common}Copyright: Copyright (c) RoomCurve contributors
ShortDescription: Room correction for PC audio with measured, multi-point calibration (levels, delays, EQ).
Description: |-
  RoomCurve corrects the sound of your PC in your room, from stereo up to 7.1 with up to 6 subwoofers.
  With a measurement microphone (e.g. UMIK-1) it guides you through the measurements at several listening points and
  calculates levels, delays, phase and equalization (parametric EQ or FIR), with an X-curve or room-based target.
  The correction runs live on all the PC audio. Free and open source. Atmos/height channels are not supported.
Moniker: roomcurve
Tags:
- audio
- room-correction
- equalizer
- eq
- fir
- calibration
- home-theater
- surround
- subwoofer
- measurement
ManifestType: defaultLocale
ManifestVersion: {SCHEMA}
"""
    files[f'{base}.locale.it-IT.yaml'] = HDR.format(t='locale', v=SCHEMA) + f"""
PackageLocale: it-IT
{common}ShortDescription: Correzione acustica dell'audio del PC con calibrazione misurata in più punti (livelli, ritardi, EQ).
Description: |-
  RoomCurve corregge il suono del PC nella tua stanza, dallo stereo al 7.1 con fino a 6 subwoofer.
  Con un microfono di misura (es. UMIK-1) ti guida nelle misure in più punti d'ascolto e calcola livelli, ritardi,
  fase ed equalizzazione (EQ parametrica o FIR), con curva X o curva calcolata per la stanza.
  La correzione funziona in tempo reale su tutto l'audio del PC. Gratuito e open source. Atmos e canali in altezza non sono supportati.
Tags:
- audio
- correzione-acustica
- equalizzatore
- calibrazione
- home-theater
- surround
- subwoofer
ManifestType: locale
ManifestVersion: {SCHEMA}
"""
    for n, t in files.items():
        t = '\n'.join(l for l in t.split('\n') if l.strip() != '' or False)  # niente righe vuote
        with open(os.path.join(d, n), 'w', encoding='utf-8', newline='\n') as f:
            f.write(t.strip() + '\n')
    print(d)


if __name__ == '__main__':
    main()
