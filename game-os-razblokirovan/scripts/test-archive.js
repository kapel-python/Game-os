import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { unzipSync } from 'fflate';
import { createSourceArchive } from './source-archive.js';

const { zip, manifest } = await createSourceArchive();
const unzipped = unzipSync(zip);
assert.equal(createHash('sha256').update(zip).digest('hex'), manifest.sha256);
assert.equal(manifest.srcSize, zip.length);
assert.equal(manifest.fileCount, manifest.files.length);
assert.deepEqual(Object.keys(unzipped).sort(), manifest.files.map(f => `game-os/${f}`).sort());
for (const file of manifest.files) {
  assert.deepEqual(Buffer.from(unzipped[`game-os/${file}`]), await readFile(file), file);
}
for (const required of ['index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'src/main.js', 'public/download/index.html', 'scripts/source-archive.js']) {
  assert.ok(manifest.files.includes(required), `Missing ${required}`);
}
assert.ok(!manifest.files.some(f => /(^|\/)(node_modules|dist|\.git|\.env)(\/|$)/.test(f)));
console.log(`Verified ${manifest.fileCount} files and SHA-256`);
