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
{const dk=fs.readFileSync('server/Dockerfile','utf8'),sv=fs.readFileSync('server/roomcurve-server.service','utf8');
 assert(/CMD \["node", "server\/headless\.js"\]/.test(dk),'Docker: server Node headless');
 assert(!/xvfb-run/.test(dk)&&!/electron@|npm install[^\n]*electron/i.test(dk),'Docker: niente Xvfb/Electron');
 assert(!/xvfb-run/.test(sv)&&/server\/headless\.js/.test(sv),'systemd: server Node headless');}
console.log('server-mode: PASS');
