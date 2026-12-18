# Scheda winget di RoomCurve

- `genera.py` crea la scheda (manifest multi-file, schema 1.10.0) per una versione: `python3 winget/genera.py --version 3.16.1 --sha256 <hash>`.
- `manifests/` contiene la scheda della versione attuale, già controllata.
- Il workflow **Scheda winget** (`.github/workflows/winget.yml`) a ogni release stabile genera la scheda aggiornata e la prova su Windows pulito
  (installazione e disinstallazione silenziose, App installate, aggiornamento dalla versione precedente). Il risultato è un artefatto
  da rivedere: **non apre pull request e non invia niente a microsoft/winget-pkgs**.
