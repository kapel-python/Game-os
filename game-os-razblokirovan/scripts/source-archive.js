import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const excludedDirs = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.cache', '.vite']);
// Never package local secrets or generated archives; everything else in the project is included.
function excluded(relative, name, isDirectory) {
  return (isDirectory && excludedDirs.has(name)) || relative === 'public/files' ||
    name === '.env' || name.startsWith('.env.') || name === '.npmrc' ||
    /\.(?:pem|key|p12|pfx)$/i.test(name) || name === '.DS_Store';
}

export async function createSourceArchive() {
  const entries = {};
  const files = [];
  async function walk(dir, prefix = '') {
    const children = await readdir(dir, { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const child of children) {
      const relative = prefix ? `${prefix}/${child.name}` : child.name;
      if (excluded(relative, child.name, child.isDirectory())) continue;
      if (child.isDirectory()) await walk(path.join(dir, child.name), relative);
      else if (child.isFile()) {
        const content = await readFile(path.join(dir, child.name));
        entries[`game-os/${relative}`] = [new Uint8Array(content), { mtime: new Date('2020-01-01T00:00:00Z') }];
        files.push(relative);
      } else {
        throw new Error(`Unsupported project entry (e.g. symbolic link): ${relative}`);
      }
    }
  }
  await walk(root);
  const zip = Buffer.from(zipSync(entries, { level: 6 }));
  return { zip, manifest: { sha256: createHash('sha256').update(zip).digest('hex'), srcSize: zip.length, fileCount: files.length, files } };
}

export async function writeSourceArchive() {
  const { zip, manifest } = await createSourceArchive();
  const dest = path.join(root, 'public/files');
  await mkdir(dest, { recursive: true });
  await writeFile(path.join(dest, 'game-os-source.zip'), zip);
  await writeFile(path.join(dest, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Source archive: ${manifest.fileCount} files, SHA-256 ${manifest.sha256}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writeSourceArchive();
}
