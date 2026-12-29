#!/usr/bin/env bash
# Builds and signs the Android app without Gradle or Android Studio.
# On Ubuntu or Debian: sudo apt install default-jdk aapt apksigner zipalign dalvik-exchange libandroid-23-java zip
# The signing key is not part of the source. Set KEYSTORE and KEYPASS, or a test key is made for you.
# Keep one key for ever: a phone only updates the app when the key is the same.
set -euo pipefail
cd "$(dirname "$0")"
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}
V=$(grep -o 'versionName="[^"]*"' AndroidManifest.xml | cut -d'"' -f2)
rm -rf build && mkdir -p build/classes build/assets/www ../release
cp -r ../app/. build/assets/www/
javac -nowarn -Xlint:-options -source 8 -target 8 -bootclasspath "$JAR" -d build/classes $(find src -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A build/assets -I "$JAR" -F build/app.apk
(cd build && zip -q app.apk classes.dex)
zipalign -f 4 build/app.apk build/aligned.apk
if [ -z "${KEYSTORE:-}" ]; then
  KEYSTORE=build/test.p12; KEYPASS=testing
  keytool -genkeypair -keystore "$KEYSTORE" -storetype PKCS12 -storepass "$KEYPASS" -alias pearl -keyalg RSA -keysize 3072 -validity 36500 -dname "CN=Test build" 2>/dev/null
  echo "Signed with a throwaway test key."
fi
export KEYPASS
apksigner sign --ks "$KEYSTORE" --ks-key-alias pearl --ks-pass env:KEYPASS --out "../release/Pearl-ERP-One-Traders-$V.apk" build/aligned.apk
rm -f "../release/Pearl-ERP-One-Traders-$V.apk.idsig"
apksigner verify --verbose "../release/Pearl-ERP-One-Traders-$V.apk" 2>/dev/null | head -6
ls -lh "../release/Pearl-ERP-One-Traders-$V.apk"
