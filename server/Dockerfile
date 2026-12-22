# RoomCurve Server - expert starting point, field-test required.
# Build from the repository root:
#   docker build -f server/Dockerfile -t roomcurve-server:local .
# Or simply: docker compose -f server/docker-compose.yml up --build
# Host networking and /dev/snd are set in docker-compose.yml.
FROM node:20-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl libasound2 alsa-utils pulseaudio-utils \
    && rm -rf /var/lib/apt/lists/*

# CamillaDSP 4 (audio engine on Linux). Pin a known 4.x release;
# check https://github.com/HEnquist/camilladsp/releases for updates.
ARG CAMILLADSP_VERSION=4.1.3
RUN arch="$(dpkg --print-architecture)" \
    && case "$arch" in \
         amd64) asset="camilladsp-linux-pulseaudio-amd64.tar.gz" ;; \
         arm64) asset="camilladsp-linux-pulseaudio-aarch64.tar.gz" ;; \
         *) echo "Unsupported architecture: $arch" >&2; exit 1 ;; \
       esac \
    && curl -fsSL "https://github.com/HEnquist/camilladsp/releases/download/v${CAMILLADSP_VERSION}/${asset}" -o /tmp/camilladsp.tar.gz \
    && tar -xzf /tmp/camilladsp.tar.gz -C /usr/local/bin camilladsp \
    && chmod +x /usr/local/bin/camilladsp \
    && rm /tmp/camilladsp.tar.gz

RUN userdel -r node && useradd --create-home --uid 1000 roomcurve
WORKDIR /opt/roomcurve
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY main.js preload.js updater.js ./
COPY server/headless.js ./server/headless.js
COPY app ./app
COPY LICENSE.txt THIRD-PARTY.txt LEGGIMI.txt ./
RUN chown -R roomcurve:roomcurve /opt/roomcurve /home/roomcurve

USER roomcurve
ENV ROOMCURVE_SERVER=1 \
    HOME=/home/roomcurve
RUN mkdir -p /home/roomcurve/.config/RoomCurve
# Browser control: http://MINI-PC-ADDRESS:8780/?k=CODE
# Stable port/code are saved in ~/.config/RoomCurve/server.json
# (persisted by the roomcurve-data volume in docker-compose.yml).
EXPOSE 8780
CMD ["node", "server/headless.js"]
