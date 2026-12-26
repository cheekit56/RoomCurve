#!/bin/bash
# Boots the Raspberry Pi image on an emulated Raspberry Pi 3B (QEMU, no real hardware): same kernel, same first start, wired network over USB. Slow: everything is emulated.
set -uo pipefail; IMG=$1; O=$(dirname "$IMG"); W=$(mktemp -d); bad=0
S=$(sfdisk -J "$IMG" | python3 -c 'import json,sys;print(json.load(sys.stdin)["partitiontable"]["partitions"][0]["start"]*512)')
ls_() { mdir -b -i "$IMG@@$S" ::; }; ls_ | tr '\n' ' '; echo; mcopy -i "$IMG@@$S" ::kernel8.img ::bcm2710-rpi-3-b-plus.dtb ::cmdline.txt "$W/"; cat "$W/cmdline.txt"
R=$(grep -o 'root=[^ ]*' "$W/cmdline.txt"); file "$W/kernel8.img"; if file "$W/kernel8.img" | grep -q gzip; then zcat "$W/kernel8.img" > "$W/k"; else mv "$W/kernel8.img" "$W/k"; fi
qemu-img create -q -f qcow2 -F raw -b "$(realpath "$IMG")" "$W/sd.qcow2" 16G
qemu-system-aarch64 -M raspi3b -m 1G -smp 4 -kernel "$W/k" -dtb "$W/bcm2710-rpi-3-b-plus.dtb" -append "rw console=ttyAMA0,115200 console=ttyAMA1,115200 $R rootfstype=ext4 rootwait dwc_otg.fiq_fsm_enable=0 loglevel=4 systemd.show_status=1" \
  -drive "if=sd,file=$W/sd.qcow2,format=qcow2" -display none -serial "file:$O/avvio-rpi.log" -netdev user,id=n,hostfwd=tcp::9080-:80,hostfwd=tcp::9780-:8780 -device usb-net,netdev=n & P=$!
T0=$(date +%s); L=; for i in $(seq 240); do L=$(curl -s -m 5 -o /dev/null -w '%{redirect_url}' http://127.0.0.1:9080/ || true); [ -n "$L" ] && break; kill -0 $P 2>/dev/null || break; sleep 5; done
echo "Raspberry Pi 3 (emulated): page after $(( $(date +%s) - T0 )) s"; k=${L##*k=}; [ -n "$k" ] || { echo "NO PAGE"; bad=1; }
[ -n "$k" ] && { C=$(curl -s -m 60 -o "$W/p.html" -w '%{http_code}' "http://127.0.0.1:9780/?k=$k"); echo "server answers $C, $(wc -c < "$W/p.html") bytes"; [ "$C" = 200 ] || bad=1; }
tail -c 6000 "$O/avvio-rpi.log"; kill $P; wait $P 2>/dev/null; rm -rf "$W"; exit $bad
