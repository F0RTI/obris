import { copyFile, writeFile } from 'node:fs/promises';
import { packager } from '@electron/packager';
import project from '../package.json' with { type: 'json' };
import electron from 'electron/package.json' with { type: 'json' };

const dir = 'desktop-build';
await copyFile('desktop/main.cjs', `${dir}/main.cjs`);
await writeFile(
  `${dir}/package.json`,
  JSON.stringify({ name: 'Obris', version: project.version, main: 'main.cjs' }),
);

await packager({
  dir,
  out: 'release',
  platform: 'win32',
  arch: 'x64',
  electronVersion: electron.version,
  overwrite: true,
  prune: false,
});
