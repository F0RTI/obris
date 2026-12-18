import { copyFile, cp, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { packager } from '@electron/packager';
import project from '../package.json' with { type: 'json' };
import electron from 'electron/package.json' with { type: 'json' };

const dir = 'desktop-build';
await copyFile('desktop/main.cjs', `${dir}/main.cjs`);
await writeFile(
  `${dir}/package.json`,
  JSON.stringify({ name: 'Obris', version: project.version, main: 'main.cjs' }),
);

if (process.platform === 'win32' && process.arch === 'x64') {
  // Avoid resedit allocating another full copy of the Electron executable.
  const { default: executable } = await import('electron');
  const out = 'release/Obris-win32-x64';
  await rm(out, { recursive: true, force: true });
  await cp(path.dirname(executable), out, { recursive: true });
  await rm(`${out}/resources/default_app.asar`, { force: true });
  await cp(dir, `${out}/resources/app`, { recursive: true });
  await rename(`${out}/electron.exe`, `${out}/Obris.exe`);
  console.log(`Built ${out}/Obris.exe`);
} else {
  await packager({
    dir,
    out: 'release',
    platform: 'win32',
    arch: 'x64',
    electronVersion: electron.version,
    overwrite: true,
    prune: false,
  });
}
