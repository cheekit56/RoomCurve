// RoomCurve Server: modalità headless in puro Node, desktop Electron normale e separato
// RoomCurve Server: pure Node headless mode, normal separate Electron desktop app
const fs=require('fs'),assert=require('assert');
const main=fs.readFileSync('main.js','utf8'),app=fs.readFileSync('app/app.js','utf8');
const dk=fs.readFileSync('server/Dockerfile','utf8'),sv=fs.readFileSync('server/roomcurve-server.service','utf8'),dc=fs.readFileSync('server/docker-compose.yml','utf8');
assert(!/ROOMCURVE_SERVER[^_]/.test(main),'main.js: niente vecchia modalità server via ambiente');
assert(!/serverCfg/.test(main),'main.js: niente serverCfg del vecchio server Electron');
assert(/let hidden = process\.argv\.includes\('--nascosto'\)/.test(main),'desktop: solo avvio nascosto con Windows');
assert(/createWindow\(\); createTray\(\); startEngine\(\);/.test(main),'desktop: finestra, tray e motore sempre attivi');
assert(/require\('\.\/server\/headless\.js'\)\.run\(\)/.test(main),'node main.js avvia il server headless');
assert(!/i&&i\.server/.test(app),'UI: niente auto-attivazione del vecchio server Electron');
for(const f of ['server/README-IT.md','server/README-EN.md','server/roomcurve-server.service','server/docker-compose.yml','server/headless.js'])assert(fs.existsSync(f),f);
for(const [name,txt] of [['Dockerfile',dk],['service',sv],['compose',dc]]){
 assert(!/ROOMCURVE_SERVER[^_]/.test(txt),name+': niente ROOMCURVE_SERVER');
 assert(!/xvfb-run/.test(txt),name+': niente xvfb-run');
}
assert(/CMD \["node", "server\/headless\.js"\]/.test(dk),'Docker: avvia il server Node headless');
assert(!/electron@|npm install[^\n]*electron/i.test(dk),'Docker: niente Electron');
assert(/server\/headless\.js/.test(sv),'systemd: avvia il server Node headless');
assert(/npm run server/.test(fs.readFileSync('server/README-EN.md','utf8'))&&/node server\/headless\.js/.test(fs.readFileSync('server/README-EN.md','utf8')),'documentazione: come avviare il server');
console.log('server-mode: PASS');
