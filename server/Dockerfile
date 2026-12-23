# RoomCurve Server - expert starting point, field-test required.
# Build from the repository root:
#   docker build -f server/Dockerfile -t roomcurve-server:local .
# Or simply: docker compose -f server/docker-compose.yml up --build
# Host networking and /dev/snd are set in docker-compose.yml.
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xvfb \
      libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
      libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 \
      libgbm1 libasound2 libpango-1.0-0 libcairo2 libgtk-3-0 \
      alsa-utils pulseaudio-utils libasound2-plugins xauth \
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

RUN (! id node >/dev/null 2>&1 || userdel -r node) && useradd --create-home --uid 1000 roomcurve
WORKDIR /opt/roomcurve
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund \
    && npm install --no-audit --no-fund electron@45.8.2 \
    && npx install-electron --no
COPY main.js preload.js updater.js ./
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
CMD ["xvfb-run", "-a", "npx", "electron", ".", "--no-sandbox"]
