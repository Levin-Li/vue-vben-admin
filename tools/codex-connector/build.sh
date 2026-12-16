#!/bin/bash
# Run on macOS with Xcode Command Line Tools and Go 1.26+.
set -euo pipefail
cd "$(dirname "$0")"
umask 022
origin="${CONNECTOR_ORIGIN:-http://127.0.0.1:15671}"
if ! [[ "$origin" =~ ^(http://(127\.0\.0\.1|localhost)|https://[A-Za-z0-9.-]+)(:[0-9]{1,5})?$ ]]; then
 echo 'Set CONNECTOR_ORIGIN to a single HTTPS origin or localhost without path.' >&2; exit 2
fi
out="$PWD/../../apps/bootstrap-app/public/connection-assistant"
mkdir -p "$out" build
work=$(mktemp -d "$PWD/build/pack.XXXXXXXX")
trap 'rm -r -- "$work"' EXIT
app="$work/Levin Connector.app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/"
flags="-s -w -X main.site=$origin"
for arch in arm64 amd64;do
 GOOS=darwin GOARCH=$arch CGO_ENABLED=1 MACOSX_DEPLOYMENT_TARGET=13.0 CGO_CFLAGS="-O2 -mmacosx-version-min=13.0" CGO_LDFLAGS="-mmacosx-version-min=13.0" go build -p 4 -buildvcs=false -trimpath -ldflags="$flags" -o "$work/mac-$arch" .
done
lipo -create "$work/mac-arm64" "$work/mac-amd64" -output "$app/Contents/MacOS/connector"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
ditto -c -k --keepParent "$app" "$work/LevinConnector-macOS.zip"
for arch in amd64 arm64;do
 GOOS=windows GOARCH=$arch CGO_ENABLED=0 go build -p 4 -buildvcs=false -trimpath -ldflags="$flags -H=windowsgui" -o "$work/LevinConnector-Windows-$arch.exe" .
done
python3 - "$work" "$origin" <<'PY'
from pathlib import Path
import sys,hashlib,json
work=Path(sys.argv[1])
files={}
for p in sorted(work.glob("LevinConnector-*")):
 files[p.name]={"sha256":hashlib.sha256(p.read_bytes()).hexdigest(),"size":p.stat().st_size}
(work/'manifest.json').write_text(json.dumps({"origin":sys.argv[2],"files":files},indent=2)+'\n')
PY
mv "$work"/LevinConnector-* "$out"/
mv "$work/manifest.json" "$out/"
cat "$out/manifest.json"
