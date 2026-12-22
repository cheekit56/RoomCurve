# RoomCurve Server (senza schermo)

Pacchetto separato per mini PC o Raspberry Pi Linux sempre acceso.
Il programma normale RoomCurve per Windows, Mac e Linux non cambia.

## Idea semplice
RoomCurve gira sul mini PC senza monitor come processo Node puro: niente
Electron e niente Xvfb. Dal telefono o da un altro PC, sulla stessa rete di
casa, apri il browser e comandi tutto RoomCurve.

## Prima di iniziare
- Linux aggiornato, rete di casa, scheda audio USB.
- Node 20+, CamillaDSP 4 e `pulseaudio-utils` (`pactl`).
- Non servono Electron né Xvfb.
- Per 5.1 servono 6 canali d'uscita veri; per 7.1 ne servono 8.
- Prima prova a volume basso.

## Avvio diretto
Dalla cartella del progetto:
```bash
npm install                 # una volta sola
npm run server              # oppure: node server/headless.js
```
Variabili facoltative: `ROOMCURVE_SERVER_PORT` (predefinita 8780),
`ROOMCURVE_SERVER_KEY` (codice segreto) e `ROOMCURVE_DATA_DIR`
(predefinita `~/.config/RoomCurve`).
Porta e codice stabile sono salvati in `~/.config/RoomCurve/server.json`;
apri dal telefono `http://INDIRIZZO-DEL-MINI-PC:8780/?k=CODICE`.
Solo rete di casa: non aprire porte sul router.

## Avvio automatico con systemd
1. Copia `roomcurve-server.service` in `~/.config/systemd/user/`.
2. Controlla il percorso di `/opt/roomcurve/server/headless.js` nel file.
3. Attiva il servizio utente e l'avvio senza login grafico.
4. Nessun monitor serve, nemmeno la prima volta.

Comandi esatti nella guida inglese, uguali per tutti.

## Docker Compose
`docker-compose.yml` e `Dockerfile` (CamillaDSP 4 incluso) avviano
`node server/headless.js` con rete host e accesso a `/dev/snd`:
`docker compose -f server/docker-compose.yml up --build`. Docker su Raspberry Pi e schede USB multicanale va provato
sul campo; systemd è la strada consigliata per la prima prova.

## Limiti onesti
- Schede USB 5.1/7.1: canali, ordine e frequenza vanno verificati sul
  modello vero. Non tutte espongono 6/8 canali su Linux.
- Controllo, configurazione, CamillaDSP e uscita audio girano sul server.
  Prove e misure con Web Audio usano i dispositivi audio del browser (per il
  microfono da rete locale di solito serve HTTPS o localhost).
- Accesso solo rete di casa, con codice segreto. Non aprire porte sul router.
- Se la scheda sparisce, RoomCurve 3.16.8 prova a riprendersi da solo;
  sul server va verificato staccando e ricollegando la USB.
