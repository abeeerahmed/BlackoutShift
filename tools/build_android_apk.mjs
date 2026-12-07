import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const androidDir = path.join(root, 'android');
const distDir = path.join(root, 'dist');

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

const javaHome = detectJavaHome();
const sdkRoot = detectSdkRoot();
const sdkForProps = sdkRoot.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
await fs.writeFile(path.join(androidDir, 'local.properties'), `sdk.dir=${sdkForProps}\n`, 'utf8');

console.log(`Building Android APK with JAVA_HOME=${javaHome} ANDROID_HOME=${sdkRoot}`);

const isWin = process.platform === 'win32';
const gradleCmd = isWin ? 'cmd.exe' : './gradlew';
const gradleArgs = isWin ? ['/c', 'gradlew.bat', 'assembleDebug'] : ['assembleDebug'];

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

const apkSrc = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
const apkDst = path.join(distDir, 'BLACKOUT-SHIFT-debug.apk');
await fs.mkdir(distDir, { recursive: true });
await fs.copyFile(apkSrc, apkDst);
const stat = await fs.stat(apkDst);
console.log(`ANDROID_APK_OK -> ${apkDst} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
