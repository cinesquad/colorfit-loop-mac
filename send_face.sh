#!/bin/sh
# Queue a watch face for the running watch_daemon.py: ./send_face.sh faces/classic.dial
set -e
mkdir -p "$(dirname "$0")/faces/inbox"
cp "$1" "$(dirname "$0")/faces/inbox/$(basename "$1")"
echo "queued $(basename "$1") - watch_daemon will upload it in a few seconds"
