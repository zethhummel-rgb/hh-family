#!/usr/bin/env bash
# A fresh, hosted macOS runner. No signing identity, Apple team or publishing credentials.
set -euo pipefail
mkdir -p results DerivedData
# A simulator snapshot from this run must never involve a previous app's session.
test "${GITHUB_ACTIONS:-}" = true && test "${RUNNER_ENVIRONMENT:-}" = github-hosted || {
  echo 'Use a disposable GitHub-hosted simulator for this automation.' >&2; exit 1;
}
if [[ "$1" == build ]]; then
  xcodebuild -version
  device=$(xcrun simctl list devices available -j | node -e '
  const {devices}=JSON.parse(require("node:fs").readFileSync(0,"utf8"));
  const candidates=Object.entries(devices).filter(([key])=>key.includes(".iOS-"))
    .sort(([a],[b])=>b.localeCompare(a,"en",{numeric:true}))
    .flatMap(([, value])=>value.filter(d=>d.isAvailable && d.name.startsWith("iPhone")));
  const phone=candidates.find(d=>/^iPhone \d+$/.test(d.name))??candidates[0];
  if (!phone) throw Error("No iPhone simulator installed");
  console.error("Simulator:",phone.name);
  console.log(phone.udid);
  ')
  echo "HH_SIMULATOR_ID=$device" >> "$GITHUB_ENV"
  # Let the cold simulator start during the compile. Limit build concurrency
  # so the runner has room for SpringBoard and the runtime's initial migration.
  xcrun simctl boot "$device"
  echo "Building for $(uname -m)"
  xcodebuild -quiet -jobs 2 -project ios/App/App.xcodeproj -scheme App -configuration Debug \
    -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$PWD/DerivedData" CODE_SIGNING_ALLOWED=NO ARCHS="$(uname -m)" \
    COMPILER_INDEX_STORE_ENABLE=NO ONLY_ACTIVE_ARCH=YES build
  xcrun swiftc verify-screen.swift -o DerivedData/verify-screen
  exit 0
fi

device="${HH_SIMULATOR_ID:?No iPhone was selected}"
app="$PWD/DerivedData/Build/Products/Debug-iphonesimulator/App.app"
test "$(plutil -extract CFBundleIdentifier raw -o - "$app/Info.plist")" = ca.hhfamily.app
test ! -f "$app/public/admin.html"
test ! -f "$app/public/sw.js"
if [[ "$1" == groceries ]]; then
  node --test smoke.test.mjs
  xcrun simctl uninstall "$device" ca.hhfamily.app
  xcrun simctl install "$device" "$app"
  echo "HH Family launched. Simulated sign-in and cross-client shopping checks passed with synthetic data." >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi

test "$1" = launch
xcrun simctl bootstatus "$device"
xcrun simctl install "$device" "$app"
xcrun simctl launch "$device" ca.hhfamily.app
# Ensure the screen is really showing the app, beyond the default launch screen.
for attempt in {1..5}; do
  sleep 4
  xcrun simctl io "$device" screenshot results/sign-in.png
  if DerivedData/verify-screen results/sign-in.png 'welcome home' 'email address'; then
    echo 'HH Family sign-in screen visible'
    exit 0
  fi
done
echo 'HH Family sign-in did not appear' >&2
exit 1
