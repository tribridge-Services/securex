#!/usr/bin/env bash
# Generates a bare React Native (no Expo) Android project, overlays ./mobile, patches native bits, builds the APK.
set -euo pipefail
: "${SUPABASE_URL:?add the SUPABASE_URL secret in GitHub}"
: "${SUPABASE_ANON_KEY:?add the SUPABASE_ANON_KEY secret in GitHub}"
: "${WEB_HOST:?add the WEB_HOST secret in GitHub (your Render host, e.g. securex-1-8mr1.onrender.com: copy it from your Render service page, no https://)}"
# People paste the address with https:// or a trailing slash, or with spaces. Keep only the bare host so links never come out as https://https://...
WEB_HOST="$(printf '%s' "$WEB_HOST" | tr -d '[:space:]' | sed -E 's#^https?://##; s#/.*$##')"
echo "Website host baked into this APK: $WEB_HOST"
CONTACT_EMAIL="${CONTACT_EMAIL:-servicestribridge@gmail.com}"
APP=build/SecureX
PKG=com/ashrafabdalla/securex
rm -rf build && mkdir -p build

npx --yes @react-native-community/cli@latest init SecureX --version 0.76.5 \
  --package-name com.ashrafabdalla.securex --directory "$APP" --pm npm --skip-git-init

cp -r mobile/src "$APP/src" && cp mobile/App.tsx "$APP/App.tsx"
cat > "$APP/src/config.ts" <<CFG
export const SUPABASE_URL = '${SUPABASE_URL}';
export const SUPABASE_ANON_KEY = '${SUPABASE_ANON_KEY}';
export const WEB_HOST = '${WEB_HOST}';
export const CONTACT_EMAIL = '${CONTACT_EMAIL}';
CFG
CONTACT_EMAIL="$CONTACT_EMAIL" node -e "
const fs=require('fs');const o={};
for(const n of ['about','terms','privacy']) o[n]=fs.readFileSync('legal/'+n+'.md','utf8').split('[contact email]').join(process.env.CONTACT_EMAIL);
fs.writeFileSync('$APP/src/legal.ts','export const LEGAL: Record<string,string> = '+JSON.stringify(o)+';');"

mkdir -p "$APP/android/app/src/main/java/$PKG"
cp mobile/android/kotlin/*.kt "$APP/android/app/src/main/java/$PKG/"
cp -r mobile/android/res/. "$APP/android/app/src/main/res/"
python3 scripts/patch_android.py "$APP" "$WEB_HOST"

cd "$APP"
# react-native-svg is pinned on purpose. The app is built on React Native 0.76.5, and "react-native-svg@15" means
# "newest 15.x": 15.13.0 dropped React Native below 0.78 and 15.16.0 dropped below 0.80, and on 0.76 their native
# specs make the bundling step fail with: Unknown prop type for "opacity": "undefined" (ClipPathNativeComponent.ts).
# 15.8.0 is the release that shipped with React Native 0.76. Raise this only together with the React Native version above.
npm install --save @supabase/supabase-js@2 react-native-url-polyfill@2 react-native-svg@15.8.0 qrcode-generator@1.4.4
cd android && ./gradlew assembleRelease --no-daemon
