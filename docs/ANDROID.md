# Android app

The APK is a Trusted Web Activity: Chrome runs the live site full screen inside an app called HackNexus. Sign-in, the QR camera, file uploads and push alerts are the website's own code, and **a website deploy updates the app**. You only need a new APK to change the app's name, icon, address or Android version support.

## How the site and app trust each other

`public/.well-known/assetlinks.json` lists the fingerprint of the key that signed the APK. Chrome checks it on the phone. If it's missing, blocked by a firewall rule, or for a different key, the app still works but shows a browser address bar.

## The signing key

Android only installs an update signed with the same key. The key and its password are **not** in this repository, which is public. Keep two private copies (for example a password manager and a USB drive). If the key is lost, people have to uninstall the app before they can install a newer one.

## Build a new APK

Needs JDK 21, the Android SDK (platform 36) and Gradle 8.14.

1. Raise `versionCode` and `versionName` in `android/app/build.gradle.kts`.
2. Build with the signing key. `keystore.properties` has `storeFile` (a full path), `storePassword`, `keyAlias` and `keyPassword`.

   ```bash
   cd android
   HNX_KEYSTORE_PROPERTIES=/private/path/keystore.properties gradle assembleRelease
   cp app/build/outputs/apk/release/app-release.apk ../public/hacknexus.apk
   ```

3. Check the fingerprint matches `assetlinks.json`: `apksigner verify --print-certs public/hacknexus.apk`.

## Google Play later

Play wants an app bundle (`gradle bundleRelease`) and signs it with its own key. Add that key's fingerprint, from Play Console under App integrity, as a second entry in `assetlinks.json`, or the Play version shows an address bar.
