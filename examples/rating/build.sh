#!/bin/bash
# Compiles the example widget into build/com.hyperxtalk.widget.rating/, a
# folder that can go into an app's extensions/ folder as it is.
# HXT points at a HyperXTalk checkout with a built lc-compile.
set -e
cd "$(dirname "$0")"
HXT=${HXT:-$HOME/Developer/HyperXTalk}
KIND=com.hyperxtalk.widget.rating
mkdir -p "build/$KIND" build/lci
"$HXT/_build/mac/Release/lc-compile" --modulepath build/lci --modulepath "$HXT/_build/mac/Release/modules/lci" \
  --manifest "build/$KIND/manifest.xml" --output "build/$KIND/module.lcm" rating.lcb
cp web.js "build/$KIND/"
echo "built build/$KIND"
