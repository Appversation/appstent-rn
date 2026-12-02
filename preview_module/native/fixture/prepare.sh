#!/bin/bash
set -euo pipefail

module=$(cd "$(dirname "$0")/../.." && pwd)
repo=$(dirname "$module")
template="$repo/packages/appstent-rn-framework"
if [[ $# == 1 ]]; then
  set -- "$repo/dist/sdk/appstent-react-native-0.0.5.tgz" "$1"
elif [[ $# != 2 ]]; then
  echo "Usage: $0 [sdk-tarball] new-fixture-directory" >&2
  exit 2
fi

fixture=$(node "$module/native/delivery/stage-mobile.cjs" "$1" "$2")
rsync -a --exclude Pods --exclude '*.xcworkspace' --exclude .xcode.env.local "$template/ios/" "$fixture/ios/"
rsync -a --exclude .gradle --exclude .cxx --exclude build --exclude local.properties "$template/android/" "$fixture/android/"
cp "$module/native/fixture/ios/AppDelegate.swift" "$fixture/ios/AppstentRNFramework/"
cp "$module/native/fixture/ios/Podfile.lock" "$fixture/ios/"
cp "$module/native/fixture/android/MainActivity.kt" "$fixture/android/app/src/main/java/com/appstentrnframework/"
mkdir -p "$fixture/native/fixture/ios"
cp "$module/native/fixture/verify.py" "$fixture/native/fixture/"
cp "$module/native/fixture/ios/VerifyMedia.swift" "$fixture/native/fixture/ios/"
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
npm ci --ignore-scripts --no-audit --no-fund
printf '%s\n' "$fixture"
