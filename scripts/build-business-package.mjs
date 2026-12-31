import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { transformOptionSources } from '../packages/business/admin-framework/scripts/option-sources.mjs';
import { pageDocuments } from './page-documents.mjs';
import { convertPackageStyles } from './build-design-rem.mjs';

export async function prepareBusinessPackage(context) {
  pageDocuments(context.options.rootDir);
  await convertPackageStyles(context);
  const dir = join(context.options.rootDir, 'dist');
  for (const name of await readdir(dir, { recursive: true })) {
    if (!/\.(?:[cm]?js|vue)$/.test(name)) continue;
    const file = join(dir, name);
    const output = transformOptionSources(await readFile(file, 'utf8'), file);
    if (output) await writeFile(file, output.code);
  }
}
