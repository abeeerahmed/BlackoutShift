import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

async function exists(relPath) {
  try {
    await fs.access(path.join(root, relPath));
    return true;
  } catch {
    return false;
  }
}

const checks = [];
function assertCheck(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
}

const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const cap = JSON.parse(await fs.readFile(path.join(root, 'capacitor.config.json'), 'utf8'));
const gradle = await fs.readFile(path.join(root, 'android/app/build.gradle'), 'utf8');
const manifestXml = await fs.readFile(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
const proguard = await fs.readFile(path.join(root, 'android/app/proguard-rules.pro'), 'utf8');
const mainActivity = await fs.readFile(path.join(root, 'android/app/src/main/java/com/blackoutshift/game/MainActivity.java'), 'utf8');

assertCheck('Application ID configured', cap.appId === 'com.blackoutshift.game', cap.appId);
assertCheck('Gradle versionName matches package.json', gradle.includes(`versionName "${pkg.version}"`), `v${pkg.version}`);
assertCheck('Release signing config wired', gradle.includes('signingConfigs') && gradle.includes('keystore.properties'));
assertCheck('R8 minification & resource shrinking enabled', gradle.includes('minifyEnabled true') && gradle.includes('shrinkResources true'));
assertCheck('App Bundle splits configured', gradle.includes('bundle {') && gradle.includes('enableSplit = true'));
assertCheck('Capacitor ProGuard keep rules present', proguard.includes('com.getcapacitor.**') && proguard.includes('JavascriptInterface'));
assertCheck('Manifest declares game category & cleartext disabled', manifestXml.includes('android:appCategory="game"') && manifestXml.includes('android:usesCleartextTraffic="false"'));
assertCheck('MainActivity handles back button & notch cutouts', mainActivity.includes('OnBackPressedCallback') && mainActivity.includes('layoutInDisplayCutoutMode'));
assertCheck('Play Store 512x512 icon baked', await exists('store/play_store_icon_512x512.png'));
assertCheck('Play Store 1024x500 feature graphic baked', await exists('store/feature_graphic_1024x500.png'));
assertCheck('Privacy Policy HTML present', await exists('privacy-policy.html'));
assertCheck('Play Store listing kit present', await exists('store/play_store_listing.json') && await exists('PLAY_STORE_RELEASE.md'));
assertCheck('Keystore template present', await exists('android/keystore.properties.example'));

const failed = checks.filter((c) => !c.ok);
for (const c of checks) {
  console.log(`${c.ok ? '[PASS]' : '[FAIL]'} ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
}

if (failed.length > 0) {
  console.error(`PLAY_STORE_PREFLIGHT_FAILED: ${failed.length} check(s) failed`);
  process.exit(1);
}
console.log(`PLAY_STORE_PREFLIGHT_OK (${checks.length}/${checks.length} checks passed)`);
