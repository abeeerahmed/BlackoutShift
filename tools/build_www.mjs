import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'www');

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

for (const file of ['index.html', 'style.css', 'manifest.json', 'sw.js', 'privacy-policy.html']) {
  await fs.copyFile(path.join(root, file), path.join(outDir, file));
}

await fs.cp(path.join(root, 'src'), path.join(outDir, 'src'), {
  recursive: true,
  filter: (src) => !src.endsWith('.test.js') && !src.includes(`${path.sep}assets${path.sep}images`),
});
await fs.cp(path.join(root, 'assets'), path.join(outDir, 'assets'), {
  recursive: true,
  filter: (src) => !src.endsWith('player_25d_preview.png'),
});

console.log(`WWW_BUILD_OK -> ${outDir}`);
