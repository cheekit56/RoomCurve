'use strict';
// Static checks for the RoomCurve OS Ansible provisioning files.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

const site = read('ansible', 'site.yml');
const serverUnit = read('ansible', 'roles', 'roomcurve_server', 'templates', 'roomcurve-server.service.j2');
const envFile = read('ansible', 'roles', 'roomcurve_server', 'templates', 'server.env.j2');
const audioTasks = read('ansible', 'roles', 'roomcurve_audio', 'tasks', 'main.yml');
const camillaTasks = read('ansible', 'roles', 'roomcurve_camilladsp', 'tasks', 'main.yml');

assert.match(site, /hosts: roomcurve_os/);
for (const role of ['roomcurve_base', 'roomcurve_audio', 'roomcurve_camilladsp', 'roomcurve_server']) {
  assert.match(site, new RegExp(`- ${role}`), `site.yml includes ${role}`);
}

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

console.log('roomcurve-os: PASS');
