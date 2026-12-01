#!/bin/bash
set -euo pipefail

if [[ $# != 1 || -e "$1" ]]; then
  echo "Pass a new absolute directory for the disposable native fixture." >&2
  exit 1
fi

module=$(cd "$(dirname "$0")/../.." && pwd)
repo=$(dirname "$module")
template="$repo/packages/appstent-rn-framework"
candidate="$repo/dist/sdk/appstent-react-native-0.0.5.tgz"
test -f "$candidate"
mkdir -p "$1"
fixture=$(cd "$1" && pwd)
rsync -a --exclude node_modules "$module/" "$fixture/"
rsync -a --exclude Pods --exclude '*.xcworkspace' --exclude .xcode.env.local "$template/ios/" "$fixture/ios/"
rsync -a --exclude .gradle --exclude .cxx --exclude build --exclude local.properties "$template/android/" "$fixture/android/"
cp "$module/native/fixture/ios/AppDelegate.swift" "$fixture/ios/AppstentRNFramework/"
cp "$module/native/fixture/android/MainActivity.kt" "$fixture/android/app/src/main/java/com/appstentrnframework/"
/usr/bin/python3 - "$fixture" <<'PY'
from pathlib import Path
import plistlib
import sys
root = Path(sys.argv[1])

def patch(path, before, after):
    file = root / path
    source = file.read_text()
    if before not in source:
        raise ValueError(f'Expected template setting in {file}: {before}')
    file.write_text(source.replace(before, after))

info = root / 'ios/AppstentRNFramework/Info.plist'
plist = plistlib.loads(info.read_bytes())
plist['UIApplicationSceneManifest'] = {'UIApplicationSupportsMultipleScenes': False}
info.write_bytes(plistlib.dumps(plist))

patch('ios/Podfile', '  config = use_native_modules!',
      "  pod 'AppstentPreviewBridge', :path => '../native/ios', :modular_headers => true\n  config = use_native_modules!")
patch('ios/AppstentRNFramework.xcodeproj/project.pbxproj',
      'org.reactjs.native.example.$(PRODUCT_NAME:rfc1034identifier)', 'com.appstent.rn2fixture')
patch('ios/Podfile', '    )\n  end',
      '''    )
    installer.pods_project.native_targets.select { |target| target.product_type == 'com.apple.product-type.bundle' }.each do |target|
      target.build_configurations.each do |config|
        config.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '15.1'
      end
    end
  end''')
patch('android/gradle/wrapper/gradle-wrapper.properties', 'gradle-8.13-bin.zip', 'gradle-8.14.3-bin.zip')
patch('android/build.gradle', 'kotlinVersion = "2.0.21"', 'kotlinVersion = "2.1.20"')
patch('android/build.gradle', 'buildToolsVersion = "35.0.0"', 'buildToolsVersion = "36.0.0"')
patch('android/build.gradle', 'compileSdkVersion = 35', 'compileSdkVersion = 36')
patch('android/build.gradle', 'targetSdkVersion = 35', 'targetSdkVersion = 36')
patch('android/app/build.gradle', '        applicationId "com.appstentrnframework"',
      '        applicationId "com.appstent.rn2fixture"')
patch('android/app/build.gradle', '    signingConfigs {',
      '    sourceSets.main.java.srcDir("../../native/android")\n    signingConfigs {')
patch('android/app/src/main/java/com/appstentrnframework/MainApplication.kt',
      '  override val reactNativeHost',
      '  val previewBridge = com.appstent.preview.PreviewBridgePackage()\n\n  override val reactNativeHost')
patch('android/app/src/main/java/com/appstentrnframework/MainApplication.kt',
      '// add(MyReactNativePackage())', 'add(previewBridge)')
PY
bash "$module/native/fixture/media.sh" "$fixture"
cd "$fixture"
npm ci --no-audit --no-fund
npm install --no-save --ignore-scripts --no-audit --no-fund "$candidate" \
  @react-native-community/cli@20.0.0 @react-native-community/cli-platform-ios@20.0.0 \
  @react-native-community/cli-platform-android@20.0.0
printf '%s\n' "$fixture"
