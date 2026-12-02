#!/bin/bash
set -euo pipefail

fixture=$(cd "$(dirname "$0")/.." && pwd)
source_app="$fixture/build/DerivedData/Build/Products/Release/RN3Fixture.app"
team=${RN3_TEAM_ID:-33VFWX82LD}
profile=${RN3_NOTARY_PROFILE:-Appstent-RN3}

check_credentials() {
  local identities failed=0
  identities=$(/usr/bin/security find-identity -v -p codesigning)
  identity=$(awk -v team="$team" -v requested="${RN3_DEVELOPER_ID:-}" '
    /"Developer ID Application: / && index($0, "(" team ")\"") && (requested == "" || $2 == requested) { print $2 }
  ' <<< "$identities")
  if [[ -z "$identity" || "$identity" == *$'\n'* ]]; then
    echo "Expected one valid Developer ID Application identity for team $team. Set RN3_DEVELOPER_ID to its SHA-1 if several match." >&2
    failed=1
  fi
  if ! /usr/bin/xcrun notarytool history --keychain-profile "$profile" --no-progress --output-format json >/dev/null; then
    echo "Could not authenticate the notarization keychain profile $profile." >&2
    failed=1
  fi
  return "$failed"
}

if [[ $# == 1 && "$1" == --check ]]; then
  check_credentials
  exit
fi
if [[ $# != 1 || "$1" == -* ]]; then
  echo "Usage: $0 --check | new-output-directory" >&2
  exit 2
fi
check_credentials
if [[ ! -d "$source_app/Contents/Frameworks/hermes.framework" ]]; then
  echo "Build the Release fixture with script/build_and_run.sh --build-only first." >&2
  exit 1
fi

mkdir "$1"
output=$(cd "$1" && pwd)
app="$output/RN3Fixture.app"
/usr/bin/ditto "$source_app" "$app"
/usr/bin/codesign --force --sign "$identity" --timestamp --options runtime "$app/Contents/Frameworks/hermes.framework"
/usr/bin/codesign --force --sign "$identity" --timestamp --options runtime "$app"
/usr/bin/codesign --verify --deep --strict --verbose=2 "$app"

submission="$output/submission.zip"
/usr/bin/ditto -c -k --keepParent "$app" "$submission"
submit_status=0
/usr/bin/xcrun notarytool submit "$submission" --keychain-profile "$profile" --wait --timeout 20m \
  --output-format json > "$output/notary-submission.json" || submit_status=$?
submission_id=$(/usr/bin/plutil -extract id raw -o - "$output/notary-submission.json" 2>/dev/null || true)
status=$(/usr/bin/plutil -extract status raw -o - "$output/notary-submission.json" 2>/dev/null || true)
if [[ -n "$submission_id" && ( "$status" == Accepted || "$status" == Invalid || "$status" == Rejected ) ]]; then
  /usr/bin/xcrun notarytool log "$submission_id" --keychain-profile "$profile" "$output/notary-log.json"
fi
if [[ "$submit_status" != 0 || "$status" != Accepted ]]; then
  echo "Notarization did not complete with Accepted status. See $output/notary-submission.json." >&2
  exit 1
fi

/usr/bin/xcrun stapler staple "$app"
release="$output/RN3Fixture-notarized.zip"
/usr/bin/ditto -c -k --keepParent "$app" "$release"
/usr/bin/ditto -x -k "$release" "$output/extracted"
extracted="$output/extracted/RN3Fixture.app"
{
  /usr/bin/codesign --verify --deep --strict --verbose=2 "$extracted"
  /usr/bin/codesign -dvv "$extracted"
  /usr/bin/xcrun stapler validate "$extracted"
  gatekeeper_status=0
  /usr/bin/syspolicy_check distribution "$extracted" || gatekeeper_status=$?
  /usr/sbin/spctl --assess --type execute -vv "$extracted" || gatekeeper_status=$?
  if [[ "$gatekeeper_status" != 0 ]]; then exit "$gatekeeper_status"; fi
} 2>&1 | tee "$output/gatekeeper.txt"
/usr/bin/shasum -a 256 "$release"
