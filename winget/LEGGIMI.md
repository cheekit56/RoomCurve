# Scheda winget di RoomCurve

- `genera.py` crea la scheda (manifest multi-file, schema 1.10.0) per una versione:
  `python3 winget/genera.py --version 3.16.2 --sha256 <hash> --date AAAA-MM-GG`.
- `manifests/` contiene la scheda della versione attuale, provata su Windows pulito.
- Il workflow **Scheda winget** (`.github/workflows/winget.yml`), a ogni release stabile (o a mano con il numero di versione):
  1. aspetta l'installer di Windows nella release e genera la scheda con lo SHA-256 vero (artefatto `winget-vX.Y.Z`);
  2. `winget validate`;
  3. su tre Windows puliti: installazione/disinstallazione silenziose con winget e voce in App installate (nome, editore,
     versione, codice prodotto); aggiornamento con winget dalla versione stabile precedente; disinstalla e reinstalla
     con l'installer normale. Rapporto nel riepilogo del workflow e nell'artefatto `winget-prova-vX.Y.Z`.
- **Non apre pull request e non invia niente a microsoft/winget-pkgs.**

Nota: l'installer non è firmato. Su Windows pulito, lanciato da winget con la scheda locale, si ferma sulla finestra
«Open File - Security Warning»: la prova lo registra e poi lo spegne solo sulla macchina di prova per controllare il resto.
