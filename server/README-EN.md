# RoomCurve Server (headless)

Separate package for an always-on Linux mini PC or Raspberry Pi.
The normal RoomCurve desktop app for Windows, Mac and Linux is unchanged.

RoomCurve runs on the mini PC with no monitor as a pure Node process: no
Electron and no Xvfb. From a phone or another PC on the same home network,
open the browser and control all of RoomCurve.

## Requirements
- Updated Linux, home network, USB audio device.
- Node 20+, CamillaDSP 4 and `pulseaudio-utils` (`pactl`).
- No Electron and no Xvfb needed.
- True 6 output channels for 5.1, true 8 for 7.1.
- First test at low volume.

## Run directly
From the repository root:
```bash
npm install                 # once
npm run server              # or: node server/headless.js
```
Optional environment: `ROOMCURVE_SERVER_PORT` (default 8780), `ROOMCURVE_SERVER_KEY`
(secret code) and `ROOMCURVE_DATA_DIR` (default `~/.config/RoomCurve`).
Stable port and secret code are saved in `~/.config/RoomCurve/server.json`;
open `http://MINI-PC-ADDRESS:8780/?k=CODE` from your phone. Home network only;
do not forward router ports.

## systemd (recommended first test)
```bash
mkdir -p ~/.config/systemd/user
cp roomcurve-server.service ~/.config/systemd/user/
# edit ExecStart if RoomCurve is not at /opt/roomcurve/server/headless.js
systemctl --user daemon-reload
systemctl --user enable --now roomcurve-server.service
loginctl enable-linger "$USER"
journalctl --user -u roomcurve-server.service -f
```

## Docker Compose
`docker-compose.yml` plus `Dockerfile` (CamillaDSP 4 included) run
`node server/headless.js` with host networking and `/dev/snd` access:
`docker compose -f server/docker-compose.yml up --build`. Multichannel USB audio in Docker must be field-tested;
systemd is recommended for the first trial.

## Honest limits
- USB 5.1/7.1 devices must be verified on the real model: channel count,
  order and sample rate differ.
- Control, configuration, CamillaDSP and audio output run on the server.
  Browser Web Audio tests and measurements use the browser's own audio
  devices (microphone access over LAN usually needs HTTPS or localhost).
- Unplug/reconnect recovery from 3.16.7/3.16.8 must be verified on the server.
