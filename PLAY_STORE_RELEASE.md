# Google Play Store Release Guide — BLACKOUT SHIFT (v1.1.0)

Package ID: `com.blackoutshift.game` · Version: `1.1.0` (`versionCode: 2`)

## 1. Included Play Store Assets
- **512x512 App Icon**: `store/play_store_icon_512x512.png` (also baked into all Android `mipmap-*` adaptive & legacy launcher icons)
- **1024x500 Feature Graphic**: `store/feature_graphic_1024x500.png`
- **Store Listing Copy & Metadata**: `store/play_store_listing.json`
- **Privacy Policy Page**: `privacy-policy.html` (host on your website / GitHub Pages and link in Play Console)

## 2. Generate Your Play Store Upload Keystore (First Time Only)
Run once on your release machine and keep the `.jks` file backed up safely (never commit it to git):

```bash
keytool -genkeypair -v \
  -keystore android/upload-keystore.jks \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -alias blackoutshift
```

Copy `android/keystore.properties.example` to `android/keystore.properties` and fill in your passwords (or export `BLACKOUT_KEYSTORE_PATH`, `BLACKOUT_KEYSTORE_PASSWORD`, `BLACKOUT_KEY_ALIAS`, `BLACKOUT_KEY_PASSWORD`).

## 3. Build Signed Android App Bundle (`.aab`)
```bash
npm run check:playstore
npm test
npm run build:playstore
```
The Play Console-ready bundle is written to `dist/BLACKOUT-SHIFT-v1.1.0-signed.aab` (with R8 minification, resource shrinking, Capacitor ProGuard keep rules, ABI/density splits, and full native debug symbols).

## 4. Google Play Console Declarations
- **App Category**: Game → Action (manifest declares `android:isGame="true"` and `android:appCategory="game"`)
- **Data Safety**: Does not collect or share any user data (100% offline local storage; players can export/import local save codes inside Settings → Privacy & Save)
- **Ads**: No ads
- **Content Rating**: Teen / PEGI 12 (atmospheric horror tension, non-graphic monster jumpscares)
- **Supported Devices**: Phones (landscape), Tablets, Foldables, Chromebooks, and Android Bluetooth/USB gamepads
