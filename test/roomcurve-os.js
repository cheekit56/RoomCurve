'use strict';
// Static checks for the RoomCurve OS Ansible provisioning files.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

const site = read('ansible', 'site.yml');
const receiversPlay = read('ansible', 'receivers.yml');
const airplayTasks = read('ansible', 'roles', 'roomcurve_airplay', 'tasks', 'main.yml');
const airplayConfig = read('ansible', 'roles', 'roomcurve_airplay', 'templates', 'airplay.conf.j2');
const airplayUnit = read('ansible', 'roles', 'roomcurve_airplay', 'templates', 'roomcurve-airplay.service.j2');
const spotifyTasks = read('ansible', 'roles', 'roomcurve_spotify', 'tasks', 'main.yml');
const spotifyUnit = read('ansible', 'roles', 'roomcurve_spotify', 'templates', 'roomcurve-spotify.service.j2');
const spotifyEnv = read('ansible', 'roles', 'roomcurve_spotify', 'templates', 'spotify.env.j2');
const serverUnit = read('ansible', 'roles', 'roomcurve_server', 'templates', 'roomcurve-server.service.j2');
const envFile = read('ansible', 'roles', 'roomcurve_server', 'templates', 'server.env.j2');
const baseTasks = read('ansible', 'roles', 'roomcurve_base', 'tasks', 'main.yml');
const userManagerUnit = read('ansible', 'roles', 'roomcurve_base', 'templates', 'roomcurve-user-manager.service.j2');
const userManagerDropin = read('ansible', 'roles', 'roomcurve_base', 'templates', 'user@.service.conf.j2');
const audioTasks = read('ansible', 'roles', 'roomcurve_audio', 'tasks', 'main.yml');
const camillaTasks = read('ansible', 'roles', 'roomcurve_camilladsp', 'tasks', 'main.yml');

assert.match(site, /hosts: roomcurve_os/);
for (const role of ['roomcurve_base', 'roomcurve_audio', 'roomcurve_camilladsp', 'roomcurve_server']) {
  assert.match(site, new RegExp(`- ${role}`), `site.yml includes ${role}`);
}

for (const [role, tag] of [['roomcurve_airplay', 'airplay'], ['roomcurve_spotify', 'spotify']]) {
  assert.match(receiversPlay, new RegExp(`role: ${role}[\\s\\S]{0,80}tags: \\[${tag}\\]`), `receivers.yml includes ${role} under tag ${tag}`);
}
assert.doesNotMatch(site, /roomcurve_(bluetooth|airplay|spotify)/, 'site.yml does not enable receivers by default');
assert.match(airplayTasks, /--with-airplay-2 --with-apple-alac/);
assert.match(airplayTasks, /--with-pa/);
assert.match(airplayTasks, /shairport-sync -V/);
assert.match(airplayConfig, /output_backend = "pa"/);
assert.match(airplayConfig, /sink = \{\{ roomcurve_airplay_sink \| to_json \}\}/);
assert.match(airplayUnit, /shairport-sync -c/);
assert.match(spotifyTasks, /raspotify/);
assert.match(spotifyTasks, /dest: \/etc\/systemd\/system\/raspotify\.service/);
assert.match(spotifyUnit, /ExecStart=\/usr\/bin\/librespot/);
assert.match(spotifyUnit, /EnvironmentFile=/);
assert.match(spotifyEnv, /LIBRESPOT_BACKEND=pulseaudio/);
assert.match(spotifyEnv, /LIBRESPOT_DEVICE=\{\{ roomcurve_spotify_sink \}\}/);
assert.match(spotifyEnv, /PULSE_SINK=\{\{ roomcurve_spotify_sink \}\}/);
for (const [name, txt] of [['airplay', airplayTasks], ['spotify', spotifyTasks]]) {
  assert.doesNotMatch(txt, /CamillaDSP|SetConfigFilePath/, `${name} role does not drive CamillaDSP directly`);
}

assert.match(baseTasks, /loginctl enable-linger/);
assert.match(baseTasks, /roomcurve-user-manager\.service/);
assert.match(userManagerUnit, /Requires=user-runtime-dir@\{\{ roomcurve_uid \}\}\.service user@\{\{ roomcurve_uid \}\}\.service/);
assert.match(userManagerDropin, /PAMName=/);
assert.match(userManagerDropin, /XDG_RUNTIME_DIR=\/run\/user\/\{\{ roomcurve_uid \}\}/);
assert.match(serverUnit, /ExecStart=\{\{ roomcurve_node_bin \}\} \{\{ roomcurve_install_dir \}\}\/server\/headless\.js/);
assert.match(serverUnit, /Environment=ROOMCURVE_DATA_DIR=\{\{ roomcurve_data_dir \}\}/);
assert.match(serverUnit, /EnvironmentFile=-/);
assert.match(serverUnit, /WantedBy=default\.target/);
assert.doesNotMatch(serverUnit, /electron|xvfb/i);
assert.match(serverUnit, /LimitRTPRIO=95/);
assert.match(envFile, /ROOMCURVE_SERVER_KEY/);
assert.match(audioTasks, /pipewire-pulse\.socket/);
assert.match(audioTasks, /wireplumber\.service/);
assert.match(camillaTasks, /camilladsp-linux-pulseaudio-/);
assert.match(camillaTasks, /checksum: >-\s+sha256:/);

// chi non usa RoomCurve OS non deve avere niente di diverso: scheda virtuale all'avvio e controllo dell'uscita solo con ROOMCURVE_OS=1
const headless = read('server', 'headless.js');
assert.match(serverUnit, /^Environment=ROOMCURVE_OS=1$/m);
assert.match(headless, /const OS = process\.env\.ROOMCURVE_OS === '1';/);
assert.match(headless, /startHeadless\(\{ ensureSink: OS \}\)/);
assert.match(headless, /'pulse-route': \(target, fix\) => OS \? Pulse\.route/);
for (const f of ['main.js', 'preload.js']) assert.doesNotMatch(read(f), /pulse-route|pulseRoute/, `${f}: the desktop program keeps its behaviour`);
// l'ingresso Toslink non c'è ancora: nessun testo deve prometterlo
for (const f of [['server', 'README-EN.md'], ['server', 'README-IT.md'], ['ansible', 'README.md'], ['ansible', 'DEVELOPERS.md'], ['ansible', 'site.yml'], ['ansible', 'receivers.yml']]) assert.doesNotMatch(read(...f), /toslink|cm620\d/i, f.join('/') + ': no Toslink yet');

console.log('roomcurve-os: PASS');
