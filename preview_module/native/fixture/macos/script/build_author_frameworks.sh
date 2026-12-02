#!/bin/bash
set -euo pipefail

if [[ $# != 1 ]]; then
  echo "Usage: $0 output-directory" >&2
  exit 2
fi
fixture=$(cd "$(dirname "$0")/.." && pwd)
shell=$(cd "$fixture/../../.." && pwd)
output=$1
mkdir -p "$output"
output=$(cd "$output" && pwd)
stage="$output/source"
mkdir -p "$stage"
rsync -a --exclude=build --exclude=node_modules --exclude=Pods --exclude=main.jsbundle \
  --exclude=RN3Fixture.xcodeproj --exclude=RN3Fixture.xcworkspace "$fixture/" "$stage/"
APPSTENT_PREVIEW_MODULE="$shell" APPSTENT_RN_HOST_FRAMEWORK=1 bash "$stage/script/build_and_run.sh" --build-only
renderer="$stage/build/DerivedData/Build/Products/Release/AppstentRNPreview.framework"
hermes="$stage/Pods/hermes-engine/destroot/Library/Frameworks/macosx/hermes.framework"
for framework in "$renderer" "$hermes"; do
  name=$(basename "$framework")
  rm -rf "$output/$name"
  /usr/bin/ditto "$framework" "$output/$name"
done
