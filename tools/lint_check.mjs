import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

async function collectJsFiles(dir, out = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const ent of entries) {
    if (ent.name === 'node_modules' || ent.name === 'www' || ent.name === 'android' || ent.name === '.git') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      await collectJsFiles(full, out);
    } else if (ent.isFile() && (ent.name.endsWith('.js') || ent.name.endsWith('.mjs'))) {
      out.push(full);
    }
  }
  return out;
}

const files = [
  path.join(root, 'server.js'),
  path.join(root, 'sw.js'),
  ...(await collectJsFiles(path.join(root, 'src'))),
  ...(await collectJsFiles(path.join(root, 'tools'))),
];

const seen = new Set();
let checkedCount = 0;
for (const file of files) {
  if (seen.has(file)) continue;
  seen.add(file);
  try {
    await fs.access(file);
  } catch {
    continue;
  }
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  checkedCount++;
}

// Validate manifest.json & service worker precache list
const manifestRaw = await fs.readFile(path.join(root, 'manifest.json'), 'utf8');
const manifest = JSON.parse(manifestRaw);
if (!manifest.name || !manifest.short_name) {
  throw new Error('manifest.json missing name or short_name');
}

const swRaw = await fs.readFile(path.join(root, 'sw.js'), 'utf8');
const precacheMatch = swRaw.match(/PRECACHE_URLS\s*=\s*\[([\s\S]*?)\]/);
if (!precacheMatch) {
  throw new Error('sw.js missing PRECACHE_URLS array');
}
const urls = [...precacheMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
for (const url of urls) {
  if (url === './') continue;
  const rel = url.replace(/^\.\//, '');
  await fs.access(path.join(root, rel));
}

console.log(`LINT_OK (${checkedCount} JS/MJS files syntax-checked, manifest & ${urls.length} SW assets verified)`);
