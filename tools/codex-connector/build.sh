#!/bin/bash
# Run on macOS with Xcode Command Line Tools and Go 1.26+.
set -euo pipefail
cd "$(dirname "$0")"
umask 022
out="$PWD/build/connection-assistant"
mkdir -p "$out" build
work=$(mktemp -d "$PWD/build/pack.XXXXXXXX")
trap 'rm -r -- "$work"' EXIT
app="$work/Levin Connector.app"
mkdir -p "$app/Contents/MacOS"
cp Info.plist "$app/Contents/"
flags="-s -w"
for arch in arm64 amd64;do
 GOOS=darwin GOARCH=$arch CGO_ENABLED=1 MACOSX_DEPLOYMENT_TARGET=13.0 CGO_CFLAGS="-O2 -mmacosx-version-min=13.0" CGO_LDFLAGS="-mmacosx-version-min=13.0" go build -p 4 -buildvcs=false -trimpath -ldflags="$flags" -o "$work/mac-$arch" .
done
lipo -create "$work/mac-arm64" "$work/mac-amd64" -output "$app/Contents/MacOS/connector"
codesign --force --sign - "$app"
codesign --verify --strict "$app"
COPYFILE_DISABLE=1 ditto -c -k --norsrc --keepParent "$app" "$work/LevinConnector-macOS.zip"
for arch in amd64 arm64;do
 GOOS=windows GOARCH=$arch CGO_ENABLED=0 go build -p 4 -buildvcs=false -trimpath -ldflags="$flags -H=windowsgui" -o "$work/LevinConnector-Windows-$arch.exe" .
done
version=${1:-$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' Info.plist)}
node assets.mjs "$work" "$out" "$version" ${CONNECTOR_CDN_URL:+"$CONNECTOR_CDN_URL"}
