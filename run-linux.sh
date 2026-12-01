#!/bin/sh
# Runs the hxtWeb demo on an x86_64 Linux machine with no display.
#
# It needs a Linux engine, so on first run it downloads the released
# HyperXTalk AppImage, unpacks it next to this script (no FUSE needed) and
# uses the standalone engine inside. Nothing is installed system-wide:
# delete the .linux-engine folder to remove every trace.
#
#   HXTWEB_PORT=8765 ./run-linux.sh
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
WORK="$HERE/.linux-engine"
URL="https://github.com/emily-elizabeth/HyperXTalk/releases/download/0.9.15/HyperXTalk-0.9.15-x86_64.AppImage"

if [ "$(uname -m)" != "x86_64" ]; then
    echo "This needs an x86_64 machine; this one is $(uname -m)." >&2
    exit 1
fi

mkdir -p "$WORK"
cd "$WORK"
if [ ! -d squashfs-root ]; then
    if [ ! -f hxt.AppImage ]; then
        echo "Downloading the HyperXTalk 0.9.15 AppImage (about 170 MB)..."
        curl -fL -o hxt.AppImage "$URL"
    fi
    chmod +x hxt.AppImage
    # An AppImage carries the marker "AI\002" inside its ELF header. Emulators
    # (Rosetta, qemu-user) then refuse to run it, so blank the marker; the
    # unpacker does not need it.
    printf '\000\000\000' | dd of=hxt.AppImage bs=1 seek=8 conv=notrunc 2> /dev/null
    ./hxt.AppImage --appimage-extract > /dev/null
fi

ENGINE="$WORK/squashfs-root/usr/bin/Runtime/Linux/x86-64/Standalone"
if [ ! -x "$ENGINE" ]; then
    echo "No standalone engine at $ENGINE" >&2
    exit 1
fi

LD_LIBRARY_PATH="$WORK/squashfs-root/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LD_LIBRARY_PATH

MISSING=$(ldd "$ENGINE" | grep 'not found' || true)
if [ -n "$MISSING" ]; then
    echo "The engine needs libraries this machine does not have:" >&2
    echo "$MISSING" | sort -u >&2
    echo "On Debian or Ubuntu:" >&2
    echo "  apt install libx11-6 libxi6 libxext6 libxfixes3 libxinerama1 libxrender1 libxcb-render0 libxcb-shm0" >&2
    exit 1
fi

# With no font configuration at all the engine crashes at start-up.
if [ ! -f /etc/fonts/fonts.conf ]; then
    echo "No fonts are set up on this machine, and the engine needs at least one." >&2
    echo "On Debian or Ubuntu:  apt install fontconfig-config fonts-dejavu-core" >&2
    exit 1
fi

exec "$ENGINE" -ui "$HERE/demo.hyperxtalkscript"
