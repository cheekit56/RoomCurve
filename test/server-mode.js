// RoomCurve Server: controlli statici, niente desktop toccato senza ROOMCURVE_SERVER
const fs=require('fs'),assert=require('assert');
const main=fs.readFileSync('main.js','utf8'),app=fs.readFileSync('app/app.js','utf8');
assert(/ROOMCURVE_SERVER/.test(main),'env server');
assert(/let hidden = SERVER \|\|/.test(main),'finestra nascosta in server');
assert(/if \(!SERVER\) createTray\(\)/.test(main),'niente tray headless');
assert(/server\.json/.test(main)&&/0o600/.test(main),'porta/codice stabili salvati protetti');
assert(/server: SERVER \? serverCfg\(\) : null/.test(main),'desktop normale: server null');
assert(/i\.server/.test(app)&&/D\.remote=\{on:true/.test(app),'UI accende controllo browser in server');
for(const f of ['server/README-IT.md','server/README-EN.md','server/roomcurve-server.service','server/docker-compose.yml'])assert(fs.existsSync(f),f);
assert(/ROOMCURVE_SERVER=1/.test(fs.readFileSync('server/roomcurve-server.service','utf8')));
assert(/if \(SERVER\) process\.stdout\.on\('error'/.test(main)&&/if \(SERVER\) \{ try \{ process\.stdout\.write/.test(main),'registro su stdout solo in server, senza fermarsi');
// modalità leggera (Jordan Koehn): in più, non al posto di quella di sempre
for(const f of ['server/headless.js','app/cabina.js','server/Dockerfile.light','server/docker-compose.light.yml','server/roomcurve-server-light.service'])assert(fs.existsSync(f),f);
assert(/node", "server\/headless\.js/.test(fs.readFileSync('server/Dockerfile.light','utf8'))&&/Dockerfile\.light/.test(fs.readFileSync('server/docker-compose.light.yml','utf8')),'modalità leggera: file giusti');
assert(!/cabina\.js/.test(fs.readFileSync('app/index.html','utf8')),'il programma normale non carica il ponte del browser');
console.log('server-mode: PASS');
