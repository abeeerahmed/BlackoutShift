import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const androidDir = path.join(root, 'android');
const distDir = path.join(root, 'dist');
const buildApkToo = process.argv.includes('--apk');

function detectJavaHome() {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  const res = spawnSync('java', ['-XshowSettings:properties', '-version'], { encoding: 'utf8' });
  const text = `${res.stdout || ''}\n${res.stderr || ''}`;
  const m = text.match(/^\s*java\.home\s*=\s*(.+)$/m);
  if (!m) throw new Error('JAVA_HOME not set and could not detect java.home from java -XshowSettings');
  return m[1].trim();
}

function detectSdkRoot() {
  return (
    process.env.ANDROID_HOME ||
    process.env.ANDROID_SDK_ROOT ||
    path.join(process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local'), 'Android', 'Sdk')
  );
}

async function hasKeystoreConfig() {
  const propPath = path.join(androidDir, 'keystore.properties');
  try {
    await fs.access(propPath);
    return true;
  } catch {
    return Boolean(
      process.env.BLACKOUT_KEYSTORE_PATH &&
      process.env.BLACKOUT_KEYSTORE_PASSWORD &&
      process.env.BLACKOUT_KEY_ALIAS &&
      process.env.BLACKOUT_KEY_PASSWORD
    );
  }
}

const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version || '1.1.0';
const signed = await hasKeystoreConfig();
if (!signed) {
  console.warn(
    '[WARN] No android/keystore.properties or BLACKOUT_KEYSTORE_* env vars found. ' +
    'Gradle will produce an UNSIGNED release bundle. Copy android/keystore.properties.example to sign for Google Play Console.'
  );
}

const javaHome = detectJavaHome();
const sdkRoot = detectSdkRoot();
const sdkForProps = sdkRoot.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
await fs.writeFile(path.join(androidDir, 'local.properties'), `sdk.dir=${sdkForProps}\n`, 'utf8');

const isWin = process.platform === 'win32';
const gradleCmd = isWin ? 'cmd.exe' : './gradlew';
const tasks = buildApkToo ? ['bundleRelease', 'assembleRelease'] : ['bundleRelease'];
const gradleArgs = isWin ? ['/c', 'gradlew.bat', ...tasks] : tasks;

console.log(`Building Google Play release (${tasks.join(', ')}) v${version} [signed=${signed}]`);
execFileSync(gradleCmd, gradleArgs, {
  cwd: androidDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    JAVA_HOME: javaHome,
    ANDROID_HOME: sdkRoot,
    ANDROID_SDK_ROOT: sdkRoot,
  },
});

await fs.mkdir(distDir, { recursive: true });
const aabSrc = path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
const aabDst = path.join(distDir, `BLACKOUT-SHIFT-v${version}-${signed ? 'signed' : 'unsigned'}.aab`);
await fs.copyFile(aabSrc, aabDst);
const aabStat = await fs.stat(aabDst);
console.log(`PLAY_STORE_AAB_OK -> ${aabDst} (${(aabStat.size / (1024 * 1024)).toFixed(2)} MB)`);

if (buildApkToo) {
  const apkSrc = path.join(
    androidDir,
    'app',
    'build',
    'outputs',
    'apk',
    'release',
    signed ? 'app-release.apk' : 'app-release-unsigned.apk'
  );
  const apkDst = path.join(distDir, `BLACKOUT-SHIFT-v${version}-${signed ? 'signed' : 'unsigned'}.apk`);
  await fs.copyFile(apkSrc, apkDst);
  const apkStat = await fs.stat(apkDst);
  console.log(`RELEASE_APK_OK -> ${apkDst} (${(apkStat.size / (1024 * 1024)).toFixed(2)} MB)`);
}
