#!/bin/sh
# Puts an app on a server and starts it.
#
#   ./deploy.sh <app-folder> <user@host>     over SSH
#   ./deploy.sh <app-folder> --local         on this machine (to try it out)
#
# The app folder holds the stack, an app.conf with at least
#     domain = myapp.example.com
# and, if the stack needs libraries the IDE normally supplies from your own
# collection, a libs/ folder with copies of them. The data grid library and
# the geometry manager are supplied automatically.
#
# The server needs Docker and nothing else; hxtweb-up.sh says how to install
# it if it is missing. Point the domain's DNS at the server before deploying
# and the HTTPS certificate is obtained by itself.
#
# Deploying again replaces the app and restarts it. Several apps can share a
# server, each with its own folder name and domain.
set -eu

if [ $# -ne 2 ]; then
    sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//' >&2
    exit 2
fi

HERE=$(cd "$(dirname "$0")" && pwd)
APP=$(cd "$1" && pwd)
TARGET=$2
# The folder name becomes the app's name: lower case, letters, digits, "-".
NAME=$(basename "$APP" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9\n' '-' | sed 's/--*/-/g; s/^-//; s/-$//')

if ! grep -q '^ *domain *=' "$APP/app.conf" 2> /dev/null; then
    echo "$APP/app.conf needs a line such as:  domain = myapp.example.com" >&2
    exit 2
fi

# What the server needs: the image's ingredients and the set-up script.
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/image"
cp "$HERE/deploy/image/Dockerfile" "$HERE/deploy/image/serve.hyperxtalkscript" \
   "$HERE/hxtweb.hyperxtalkscript" "$HERE/hxtweb.js" "$STAGE/image/"
cp "$HERE/deploy/hxtweb-up.sh" "$STAGE/"
chmod +x "$STAGE/hxtweb-up.sh"

if [ "$TARGET" = "--local" ]; then
    HOME_DIR=${HXTWEB_HOME:-$HOME/hxtweb}
    mkdir -p "$HOME_DIR/apps/$NAME"
    rsync -a --delete "$STAGE/image/" "$HOME_DIR/image/"
    cp "$STAGE/hxtweb-up.sh" "$HOME_DIR/"
    rsync -a --delete --exclude '.DS_Store' "$APP/" "$HOME_DIR/apps/$NAME/"
    "$HOME_DIR/hxtweb-up.sh" "$NAME"
else
    echo "Copying $NAME to $TARGET..."
    ssh "$TARGET" "mkdir -p hxtweb/apps/$NAME hxtweb/image"
    rsync -az --delete "$STAGE/image/" "$TARGET:hxtweb/image/"
    rsync -az "$STAGE/hxtweb-up.sh" "$TARGET:hxtweb/"
    rsync -az --delete --exclude '.DS_Store' "$APP/" "$TARGET:hxtweb/apps/$NAME/"
    ssh "$TARGET" "hxtweb/hxtweb-up.sh $NAME"
fi
