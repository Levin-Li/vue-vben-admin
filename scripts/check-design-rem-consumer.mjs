import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import process from 'node:process';

import { build } from 'vite';
import { convertStyleSource } from './build-design-rem.mjs';

// Run after building the UI packages. Test published exports without workspace aliases.
const root = process.cwd();
const temp = await mkdtemp(join(root, 'node_modules/rem-consumer-'));
try {
  for (const path of [
    '@core/foundation',
    '@core/ui',
    'runtime',
    'effects/common-ui',
    'effects/layouts',
    'business/admin-framework',
    'business/bpm-designer',
    'business/bpm-runtime-ui',
    'business/oak-base-admin',
  ]) {
    const cwd = resolve(root, 'packages', path);
    const { name } = JSON.parse(
      await readFile(join(cwd, 'package.json'), 'utf8'),
    );
    const { filename } = JSON.parse(
      execFileSync(
        'pnpm',
        [
          '--config.ignore-scripts=true',
          'pack',
          '--json',
          '--pack-destination',
          temp,
        ],
        { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
      ),
    );
    const dir = join(temp, 'node_modules', name);
    await mkdir(dir, { recursive: true });
    execFileSync('tar', [
      '-xf',
      resolve(temp, filename),
      '-C',
      dir,
      '--strip-components=1',
    ]);
    const manifest = JSON.parse(
      await readFile(join(dir, 'package.json'), 'utf8'),
    );
    for (const [key, target] of Object.entries(manifest.exports)) {
      assert.ok(
        !target.development,
        name + ' ' + key + ' resolves development source',
      );
    }
    const dist = join(dir, 'dist');
    let count = 0;
    for (const path of await readdir(dist, { recursive: true })) {
      if (!/\.(css|scss|vue)$/.test(path)) continue;
      const source = await readFile(join(dist, path), 'utf8');
      const converted = await convertStyleSource(source, path);
      assert.ok(
        converted === source,
        name + ' contains unconverted styles: ' + path,
      );
      count++;
    }
    assert.ok(count > 0, name + ' contains no styles');
    console.log('packed', name, count);
  }
  const require = createRequire(join(temp, 'index.cjs'));
  const framework = '@levin/admin-framework';
  const file = require.resolve(
    framework + '/framework-commons/app/interface-scale-control.vue',
  );
  assert.ok(file.startsWith(join(temp, 'node_modules', framework, 'dist')));
  assert.match(await readFile(file, 'utf8'), /width:\s*13\.75rem/);
  const plugin = framework + '/postcss-design-rem';
  assert.ok(
    require.resolve(plugin).startsWith(join(temp, 'node_modules', framework)),
  );
  for (const file of ['AGENTS.md', 'README.md']) {
    assert.match(
      await readFile(join(temp, 'node_modules', framework, file), 'utf8'),
      /docs\/interface-scale\.md/,
    );
  }
  await readFile(
    join(temp, 'node_modules', framework, 'docs/interface-scale.md'),
  );
  await writeFile(
    join(temp, 'index.html'),
    '<link rel="stylesheet" href="./host.css">',
  );
  await writeFile(
    join(temp, 'host.css'),
    '.consumer{width:220px;padding:8px;border:1px solid;border-inline-start:3px solid;outline:2px dashed;font-size:1rem}',
  );
  await writeFile(
    join(temp, 'postcss.config.cjs'),
    `module.exports={plugins:{'${plugin}':{}}}`,
  );
  const result = await build({
    root: temp,
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false },
  });
  const css = result.output.find((item) =>
    item.fileName.endsWith('.css'),
  ).source;
  assert.match(css, /13\.75rem/);
  assert.match(css, /0?\.5rem/);
  assert.match(css, /border:1px solid/);
  assert.match(css, /border-inline-start:3px solid/);
  assert.match(css, /outline:2px dashed/);
  assert.match(css, /1rem/);
  console.log('Consumer CSS:', css);
} finally {
  await rm(temp, { recursive: true, force: true });
}
