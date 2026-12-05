#!/bin/sh
# Runs on the server (deploy.sh copies it there and calls it). It makes what
# is running match what is in this folder:
#
#   image/         the server image's ingredients
#   apps/NAME/     one folder per app: its stack, app.conf and libs/
#
# An app's folder is read-only to it. What it saves (in its home or
# documents folder) lives in a Docker volume, hxtweb_data-NAME, which
# survives deploying again and removing the app.
#
# Every app gets its own container; one Caddy container in front gives each
# its web address and HTTPS certificate. Safe to run again at any time.
#
#   hxtweb-up.sh [app-to-restart]
#   hxtweb-up.sh list            what is deployed: "APP name|address|state"
#   hxtweb-up.sh log NAME        the last lines an app has written
#   hxtweb-up.sh remove NAME     delete an app and stop serving it
set -eu

cd "$(dirname "$0")"

app_domain() {
    sed -n 's/^ *domain *= *//p' "apps/$1/app.conf" 2> /dev/null | head -1 | tr -d ' \r'
}

case "${1:-}" in
    list)
        for dir in apps/*/; do
            [ -d "$dir" ] || continue
            name=$(basename "$dir")
            state=$(docker ps --filter "name=hxtweb-app-$name-1" --format '{{.Status}}' 2> /dev/null | head -1)
            echo "APP $name|$(app_domain "$name")|${state:-not running}"
        done
        exit 0
        ;;
    log)
        docker logs --tail 80 "hxtweb-app-${2:-}-1" 2>&1 || true
        exit 0
        ;;
    remove)
        # only ever a plain app name: nothing that could point outside apps/
        case "${2:-}" in
            "" | *[!a-z0-9-]*) echo "Not an app name: ${2:-}" >&2; exit 1 ;;
        esac
        if [ ! -d "apps/$2" ]; then
            echo "There is no app called $2 here." >&2
            exit 1
        fi
        rm -rf "apps/$2"
        echo "Removed $2. Anything it had saved is kept in the Docker volume hxtweb_data-$2."
        set --
        ;;
esac

if ! docker compose version > /dev/null 2>&1; then
    echo "Docker is not installed on this machine. Install it once with:" >&2
    echo "  curl -fsSL https://get.docker.com | sh" >&2
    exit 1
fi

echo "Building the server image (the first time takes a few minutes)..."
docker build --quiet -t hxtweb-engine \
    ${UBUNTU_MIRROR:+--build-arg UBUNTU_MIRROR="$UBUNTU_MIRROR"} image > /dev/null

# Two apps cannot share a web address: the front end would refuse its whole
# configuration and no change would take effect. Say so before touching
# anything. (It usually means the same stack was deployed under two names.)
clash=$(for dir in apps/*/; do
    [ -d "$dir" ] || continue
    domain=$(sed -n 's/^ *domain *= *//p' "$dir/app.conf" 2> /dev/null | head -1 | tr -d ' \r')
    [ -n "$domain" ] && echo "$domain $(basename "$dir")"
done | sort | awk '{ if ($1 == last) print "  " $1 ": " lastname " and " $2; last = $1; lastname = $2 }')
if [ -n "$clash" ]; then
    echo "Two apps are set to the same web address:" >&2
    echo "$clash" >&2
    echo "Give one a different address, or remove the one you do not want:" >&2
    echo "  rm -r $(pwd)/apps/NAME   and then run   sh $(pwd)/hxtweb-up.sh" >&2
    exit 1
fi

# One web address and one container per app.
: > Caddyfile
cat > docker-compose.yml <<EOF
# Written by hxtweb-up.sh; edits here are overwritten.
services:
  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "${HXTWEB_HTTP_PORT:-80}:80"
      - "${HXTWEB_HTTPS_PORT:-443}:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
EOF

count=0
volumes=""
for dir in apps/*/; do
    [ -d "$dir" ] || continue
    name=$(basename "$dir")
    domain=$(sed -n 's/^ *domain *= *//p' "$dir/app.conf" 2> /dev/null | head -1 | tr -d ' \r')
    if [ -z "$domain" ]; then
        echo "Skipping $name: its app.conf has no 'domain = ...' line." >&2
        continue
    fi
    # A name with no dot, or under .localhost, cannot have a certificate.
    case "$domain" in
        *.localhost | localhost) address="http://$domain" ;;
        *.*) address="$domain" ;;
        *) address="http://$domain" ;;
    esac
    cat >> Caddyfile <<EOF
$address {
    reverse_proxy app-$name:8765 {
        # updates are streamed to the browser; they must not be held back
        flush_interval -1
    }
}

EOF
    cat >> docker-compose.yml <<EOF
  app-$name:
    image: hxtweb-engine
    platform: linux/amd64
    restart: unless-stopped
    volumes:
      - ./apps/$name:/site:ro
      - data-$name:/home/hxtweb
EOF
    volumes="$volumes  data-$name:
"
    count=$((count + 1))
    echo "  $name -> $address"
done

cat >> docker-compose.yml <<EOF
volumes:
  caddy_data:
  caddy_config:
$volumes
EOF

if [ "$count" -eq 0 ]; then
    # the last app has gone: stop everything, front end included
    docker compose -p hxtweb down > /dev/null 2>&1 || true
    echo "No apps to serve; everything is stopped."
    exit 0
fi

# An app reads its stack when it starts, so one that is already running has
# to be restarted to pick up a new version. A new one just starts.
was_running=""
if [ -n "${1:-}" ]; then
    was_running=$(docker compose -p hxtweb ps -q --status running "app-$1" 2> /dev/null || true)
fi

if ! docker compose -p hxtweb up -d --remove-orphans --quiet-pull > up.log 2>&1; then
    cat up.log >&2
    exit 1
fi
rm -f up.log
# Caddy picks up new addresses without dropping the other apps.
docker compose -p hxtweb exec -T caddy caddy reload --config /etc/caddy/Caddyfile > /dev/null 2>&1 || true
if [ -n "$was_running" ]; then
    docker compose -p hxtweb restart "app-$1" > /dev/null 2>&1 || true
fi
echo "Serving $count app(s)."
