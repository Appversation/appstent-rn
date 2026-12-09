#!/bin/bash
set -euo pipefail

if [[ $# -ne 0 && !( $# -eq 1 && "$1" == --build-only ) && !( $# -eq 2 && "$1" == --verify ) ]]; then
  echo "Usage: $0 [--build-only | --verify new-evidence-directory]" >&2
  exit 2
fi
if [[ ${1:-} == --verify ]]; then
  mkdir "$2"
  evidence=$(cd "$2" && pwd)
fi

fixture=$(cd "$(dirname "$0")/.." && pwd)
cd "$fixture"

shell=${APPSTENT_PREVIEW_MODULE:-"$(cd "$fixture/../../.." && pwd)"}
sdk=${APPSTENT_SDK_ARCHIVE:-"$shell/../dist/sdk/appstent-react-native-0.0.10.tgz"}
mkdir -p build/shell
cp "$sdk" build/sdk.tgz
echo "86616933ee454aaf7b27823976f472ed6de8b51084eae4ff29f7e8d536f9e019  build/sdk.tgz" | shasum -a 256 -c -
cp "$shell/index.js" build/shell/
rsync -a --delete "$shell/src/" build/shell/src/

# The immutable 0.0.10 archive declares React 19.1.0. Only this private
# fixture accepts its older peer declaration and tests it on React 19.1.4.
npm ci --legacy-peer-deps --ignore-scripts --no-audit --no-fund
node script/check-runtime.cjs
bash script/prepare-media.sh "$shell"
ruby script/generate-project.rb
pod install --deployment --no-repo-update

# Work around fmt 11.0.2 constant evaluation on Apple Clang 21 and later.
ruby -rpathname -e '
  header = Pathname.new("Pods/fmt/include/fmt/base.h")
  source = header.read
  guard = "#if defined(__apple_build_version__) && __apple_build_version__ >= 21000000L"
  unless source.include?(guard)
    updated = source.sub(
      "#if !defined(__cpp_lib_is_constant_evaluated)",
      "#{guard}\n#  define FMT_USE_CONSTEVAL 0\n#elif !defined(__cpp_lib_is_constant_evaluated)"
    )
    abort "Expected fmt 11.0.2 compiler guard" if updated == source
    header.chmod(header.stat.mode | 0200)
    header.write(updated)
  end
'

mkdir -p build
./node_modules/.bin/metro build index.js --platform macos --dev false --minify true \
  --max-workers 2 --out build/main
mv build/main.js main.jsbundle

xcodebuild -workspace "$fixture/RN3Fixture.xcworkspace" -scheme RN3Fixture -configuration Release \
  -destination 'platform=macOS,arch=arm64' -derivedDataPath "$fixture/build/DerivedData" ARCHS=arm64

if [[ ${APPSTENT_RN_HOST_FRAMEWORK:-} == 1 ]]; then
  framework="$fixture/build/DerivedData/Build/Products/Release/AppstentRNPreview.framework"
  codesign --verify --strict "$framework"
  exit
fi
app="$fixture/build/DerivedData/Build/Products/Release/RN3Fixture.app"
codesign --verify --deep --strict "$app"
if [[ ${1:-} == --verify ]]; then
  killall -q RN3Fixture || true
  open -n "$app" --args --verify "$evidence"
  for _ in {1..45}; do
    if [[ -f "$evidence/result.txt" ]]; then
      cat "$evidence/result.txt"
      /usr/bin/grep -q '^PASS:' "$evidence/result.txt"
      exit
    fi
    sleep 1
  done
  echo "Timed out waiting for verification in $evidence" >&2
  exit 1
elif [[ ${1:-} != --build-only ]]; then
  killall -q RN3Fixture || true
  open -n "$app"
fi
