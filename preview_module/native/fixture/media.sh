#!/bin/bash
set -euo pipefail

fixture=$1
sources=$(cd "$(dirname "$0")" && pwd)
clips=$(mktemp -d)
trap 'rm -rf "$clips"' EXIT
xcrun swift -module-cache-path "$clips/module-cache" "$sources/ios/MakeMedia.swift" "$clips"
raw="$fixture/android/app/src/main/res/raw"
assets="$fixture/ios/AppstentRNFramework/Images.xcassets"
mkdir -p "$raw"
for clip in "$clips"/*.mp4; do
  name=$(basename "$clip" .mp4)
  cp "$clip" "$raw/$name.mp4"
  catalog="$assets/$name.dataset"
  mkdir -p "$catalog"
  cp "$clip" "$catalog/clip.mp4"
  printf '%s\n' '{"info":{"version":1,"author":"xcode"},"data":[{"filename":"clip.mp4","idiom":"universal"}]}' > "$catalog/Contents.json"
done
