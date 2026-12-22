#!/usr/bin/env bash
# This is a build check only. The archive is unsigned and stays on the build machine.
set -euo pipefail
app="$PWD/DerivedData/HHFamily.xcarchive/Products/Applications/App.app"
info() { plutil -extract "$1" raw -o - "$app/Info.plist"; }
test "$(info CFBundleIdentifier)" = 'ca.hhfamily.app'
test "$(info CFBundleDisplayName)" = 'HH Family'
test "$(info DTPlatformName)" = iphoneos
test -f "$app/Assets.car"
test ! -f "$app/embedded.mobileprovision"
xcrun lipo "$app/$(info CFBundleExecutable)" -verify_arch arm64
cmp www/index.html "$app/public/index.html"
grep -q 'noindex' "$app/public/index.html"
test ! -f "$app/public/admin.html"
test ! -f "$app/public/sw.js"
test ! -d "$app/public/test"
# Validate the intended export settings without invoking an export or contacting App Store Connect.
options=TestFlightInternal.plist
plutil -lint "$options"
test "$(plutil -extract method raw -expect string -o - "$options")" = app-store-connect
test "$(plutil -extract destination raw -expect string -o - "$options")" = upload
test "$(plutil -extract testFlightInternalTestingOnly raw -expect bool -o - "$options")" = true
test "$(plutil -extract manageAppVersionAndBuildNumber raw -expect bool -o - "$options")" = false
xcodebuild -help > DerivedData/xcode-help.txt 2>&1
grep -q 'testFlightInternalTestingOnly' DerivedData/xcode-help.txt
grep -q 'app-store-connect' DerivedData/xcode-help.txt
echo "Internal TestFlight options validated against this Xcode version. No export or upload performed."
node --input-type=module - "$app" <<'JS'
import {readFileSync, readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const app = process.argv[2];
const config = JSON.parse(readFileSync(app + '/capacitor.config.json', 'utf8'));
assert.equal(config.appId, 'ca.hhfamily.app');
assert.equal(config.appName, 'HH Family');
assert.equal(config.loggingBehavior, 'none');
assert.deepEqual(config.server, {iosScheme:'hhfamily'});
const assets = app + '/public/assets';
for (const name of readdirSync('www/assets')) {
  assert.deepEqual(readFileSync('www/assets/' + name), readFileSync(assets + '/' + name));
  assert(!readFileSync(assets + '/' + name,'utf8').includes('alex@example.invalid'));
}
JS
echo "Verified unsigned HH Family for iPhone (arm64), $(info CFBundleShortVersionString) build $(info CFBundleVersion), $(info DTSDKName)."
