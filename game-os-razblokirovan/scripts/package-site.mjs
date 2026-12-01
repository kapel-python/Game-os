import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';

const filesIn = (dir, prefix = '') => Object.fromEntries(readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  const key = `${prefix}${entry.name}`;
  return entry.isDirectory() ? Object.entries(filesIn(path, `${key}/`)) : [[key, readFileSync(path)]];
}));

const output = 'dist/files';
rmSync(output, { recursive: true, force: true });
const site = { 'index.html': readFileSync('dist/index.html'), ...filesIn('dist/assets', 'assets/') };
const source = {
  ...Object.fromEntries(['index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json', 'playwright.config.js', 'README.md', 'SCENARIO.md', 'ROADMAP.md'].map((file) => [file, readFileSync(file)])),
  ...Object.fromEntries(['src', 'public', 'scripts', 'tests'].flatMap((dir) => Object.entries(filesIn(dir, `${dir}/`)))),
};
mkdirSync(output, { recursive: true });
writeFileSync(`${output}/game-os-source.zip`, zipSync(source));
writeFileSync(`${output}/game-os-standalone-dist.zip`, zipSync(site));
