#!/usr/bin/env bash
# RoomCurve - FFmpeg ridotto per l'uscita codificata AC3 / E-AC-3 (IEC 61937), solo Windows x64.
# Compilato da Linux con mingw-w64 (GitHub Actions). Contiene solo: lettura PCM float da pipe, conversione di formato,
# codificatori ac3 ed eac3, muxer spdif (IEC 61937). Licenza: LGPL 2.1 o successiva (niente --enable-gpl, niente nonfree).
# Sorgente usato: https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz (lo stesso indicato in THIRD-PARTY.txt).
# Uso: build/ffmpeg-ac3.sh <cartella di uscita>   -> <uscita>/ffmpeg.exe e <uscita>/FFmpeg-LICENSE.txt
set -euo pipefail
VER="${FFMPEG_VERSION:-6.1.2}"   # 6.1: riga di comando senza le code fra thread della 7.x, circa 100 ms di ritardo in meno in tempo reale
OUT="$(mkdir -p "${1:-ffmpeg-out}" && cd "${1:-ffmpeg-out}" && pwd)"
WORK="$(mktemp -d)"
cd "$WORK"
curl -sSfL -o ffmpeg.tar.xz "https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz"
tar -xJf ffmpeg.tar.xz
cd "ffmpeg-$VER"
./configure \
  --enable-cross-compile --target-os=mingw32 --arch=x86_64 --cross-prefix=x86_64-w64-mingw32- \
  --enable-w32threads \
  --enable-static --disable-shared --pkg-config=false \
  --disable-debug --disable-doc --disable-network --disable-autodetect --disable-x86asm \
  --disable-everything --disable-ffplay --disable-ffprobe --enable-ffmpeg \
  --enable-avcodec --enable-avformat --enable-avfilter --enable-swresample \
  --enable-protocol=pipe,file \
  --enable-demuxer=pcm_f32le --enable-decoder=pcm_f32le \
  --enable-encoder=ac3,eac3 --enable-muxer=spdif \
  --enable-filter=aresample,aformat,anull,abuffer,abuffersink \
  --extra-ldflags="-static -static-libgcc" \
  --extra-version=roomcurve-ac3
make -j"$(nproc)"
x86_64-w64-mingw32-strip ffmpeg.exe
cp ffmpeg.exe "$OUT/ffmpeg.exe"
{ echo "FFmpeg $VER (https://ffmpeg.org), versione ridotta per RoomCurve: solo codifica AC3 / E-AC-3 in IEC 61937."
  echo "Licenza: GNU Lesser General Public License 2.1 o successiva. Sorgente: https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz"
  echo "Compilato con lo script build/ffmpeg-ac3.sh di RoomCurve (https://github.com/orlandinialle12/RoomCurve)."
  echo; cat COPYING.LGPLv2.1; } > "$OUT/FFmpeg-LICENSE.txt"
ls -l "$OUT"
