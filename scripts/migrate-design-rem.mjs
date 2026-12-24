import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

import postcss from 'postcss';
import pxToRem from 'postcss-pxtorem';
import scss from 'postcss-scss';

import designRem from '../packages/business/admin-framework/scripts/postcss-design-rem.cjs';
import {
  convertStyleSource,
  transformStyleBlocks,
} from './build-design-rem.mjs';
import { checkFontUnits } from './check-font-units.mjs';

const publicConverter = postcss([
  pxToRem({
    rootValue: 16,
    propList: ['*'],
    mediaQuery: false,
    minPixelValue: 1 + Number.EPSILON,
    unitPrecision: 10,
  }),
]);
const baseline = postcss([designRem()]);
// 两份主题保留阴影原值。按仓库相对路径和声明筛选，普通布局尺寸仍参与检查。
const themeDir = 'packages/@core/foundation/src/vendor/design/css';
const preservedShadows = new Map([
  [`${themeDir}/galaxy.css`, new Set(['--galaxy-glow', '--galaxy-shadow', '--galaxy-inset', 'box-shadow'])],
  [`${themeDir}/jade.css`, new Set(['--jade-shadow', 'box-shadow'])],
]);
// Tailwind arbitrary values encode spaces as underscores, including grid tracks.
const units = /(?:\d*\.?\d+|\})px(?:\b|(?=_[^\s\[\]]*\]))/g;

function declarations(root) {
  const list = [];
  root.walkDecls((decl) => {
    list.push(decl);
  });
  return list;
}

// Accept a public converter edit only when the framework already emits that exact value.
export async function migrateSource(source, file) {
  if (!/\.(vue|s?css)$/.test(file) || !source.includes('px')) return source;
  const output = await transformStyleBlocks(source, file, async (css, lang) => {
    const opts = {
      from: file,
      map: false,
      syntax: lang === 'scss' ? scss : undefined,
    };
    const root = (lang === 'scss' ? scss : postcss).parse(css, { from: file });
    const expected = declarations(
      (await baseline.process(root.clone(), opts)).root,
    );
    const proposed = declarations(
      (await publicConverter.process(root.clone(), opts)).root,
    );
    const actual = declarations(root);
    assert.equal(actual.length, proposed.length, file);
    assert.equal(actual.length, expected.length, file);
    const preserved = preservedShadows.get(file);
    for (const [i, decl] of actual.entries()) {
      if (preserved?.has(decl.prop)) continue;
      if (decl.prop.startsWith('$') || /\$|#\{/.test(decl.value)) continue;
      // postcss-pxtorem skips var() fallbacks. Use the existing token parser there.
      const next = decl.value.includes('var(')
        ? expected[i].value
        : proposed[i].value;
      if (next !== decl.value && next === expected[i].value) decl.value = next;
    }
    return root.toString(lang === 'scss' ? scss.stringify : postcss.stringify);
  });
  if (output !== source) {
    const mask = (text) => text.replace(/\d*\.?\d+(?:px|rem)\b/g, '#');
    assert.equal(
      mask(output),
      mask(source),
      'Unexpected non-length edit: ' + file,
    );
    assert.ok(
      (await convertStyleSource(source, file)) ===
        (await convertStyleSource(output, file)),
      'Non-equivalent output: ' + file,
    );
  }
  return output;
}

function group(file) {
  if (/^packages\/(?:@core|effects\/layouts|runtime|styles)\//.test(file))
    return 'layout';
  if (
    /\/shared\/[^/]*(?:crud|table|form|query|page-display|pagination|modal)/.test(
      file,
    )
  )
    return 'crud';
  if (/^packages\/(?:effects|business\/admin-framework)\//.test(file))
    return 'components';
  return 'business';
}

function protectedPath(file) {
  for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) {
    if (existsSync(dir + '/code-gen.md')) return true;
  }
  return false;
}

export function inventory(file, source, locked) {
  let style = /\.s?css$/.test(file);
  let canvas = false;
  let comment = false;
  const rows = [];
  for (const [i, line] of source.split('\n').entries()) {
    if (/<style\b/.test(line)) style = true;
    if (line.includes('design-rem: off')) canvas = true;
    const inComment = comment || /^\s*(\/\*|\/\/|\*)/.test(line);
    if (style && line.includes('/*')) comment = true;
    if (line.includes('*/')) comment = false;
    for (const match of line.matchAll(units)) {
      const unit = match[0];
      const prefix = line.slice(0, match.index);
      const lineWidth =
        /(?:\bborder(?:-(?:top|bottom|left|right|inline-start))?|\boutline|\bstroke-width|\bborder(?:Width|Right)|--[\w-]+-line-width):\s*['"]?$/.test(
          prefix,
        ) ||
        /(?:^|[\s,])0 0 0 $/.test(prefix) ||
        /(?:border|stroke)-\[$|shadow-\[0_0_0_$/.test(prefix);
      let reason;
      if (locked) reason = '生成保护区';
      else if (inComment) reason = '注释';
      else if (lineWidth && !canvas) reason = '固定线宽';
      else if (!style && unit === '}px') reason = '动态拼接，需核对';
      else if (!style && /-\[[^\]]*px/.test(line)) reason = 'Tailwind 工具类';
      else if (!style) reason = '脚本或模板，需核对';
      else if (canvas) reason = '画布坐标';
      else if (/^\s*(@media|@container)/.test(line)) reason = '响应式断点';
      else if (/^\s*@apply/.test(line)) reason = 'Tailwind 指令';
      else if (line.includes('--font-size-base')) reason = '根字号';
      else if (parseFloat(unit) <= 1) reason = '零值或细线';
      else reason = '其他保留值，需核对';
      rows.push([file, i + 1, match.index + 1, unit, reason].join('\t'));
    }
    if (line.includes('design-rem: on')) canvas = false;
    if (line.includes('</style>')) style = false;
  }
  return rows;
}

// 组件属性和 TS 配置不经过样式转换；显式表格列宽与画布尺寸仍按原单位。
export function fixedDesignSizes(source) {
  const matches = [];
  for (const tag of source.matchAll(
    /<(?:Modal|Drawer|ReportChart)\b(?:[^"<>]|"[^"]*")*>/g,
  )) {
    if (
      /\s:?width="\d+(?:px)?"/.test(tag[0]) ||
      (tag[0].startsWith('<ReportChart') &&
        /\s:?height="\d+(?:px)?"/.test(tag[0]))
    )
      matches.push(tag.index);
  }
  for (const config of source.matchAll(
    /\bmodalWidth\s*:\s*['"]?\d+(?:px)?['"]?\s*[,}]/g,
  ))
    matches.push(config.index);
  return matches.map((index) => source.slice(0, index).split('\n').length);
}

async function main() {
  const { values } = parseArgs({
    options: {
      write: { type: 'boolean' },
      check: { type: 'boolean' },
      report: { type: 'boolean' },
      stage: { type: 'string' },
    },
  });
  if (values.stage && values.report)
    throw new Error('Generate the inventory without --stage');
  if (values.check && (values.write || values.report))
    throw new Error('check is read-only');
  if (values.check && !values.stage) checkFontUnits();
  const groups = ['layout', 'crud', 'components', 'business'];
  if (values.stage && !groups.includes(values.stage))
    throw new Error('Unknown stage');
  const files = execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      'apps/bootstrap-app/src',
      'packages',
    ],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
    .split('\0')
    .filter(
      (f) =>
        /\/src\/.*\.(?:vue|s?css|[jt]sx?)$/.test(f) &&
        !/(?:\/(?:__tests__|tests|fixtures|third-party|node_modules|dist)\/|\.(?:test|spec|d)\.ts$)/.test(
          f,
        ),
    )
    .sort();
  const pending = [];
  const report = [];
  for (const file of files) {
    if (values.stage && group(file) !== values.stage) continue;
    if (!existsSync(file) || !(await lstat(file)).isFile()) continue;
    const source = await readFile(file, 'utf8');
    if (values.check && file.startsWith('packages/business/')) {
      for (const line of fixedDesignSizes(source)) {
        console.error(`${file}:${line} 请使用 rem 设计宽度或图表高度`);
        process.exitCode = 1;
      }
    }
    if (!source.includes('px')) continue;
    const locked = protectedPath(file);
    const output = locked ? source : await migrateSource(source, file);
    if (source !== output) {
      const count =
        (source.match(units) || []).length - (output.match(units) || []).length;
      pending.push({ file, source, output, count });
    }
    if (values.report)
      report.push(...inventory(file, values.write ? output : source, locked));
  }
  for (const stage of groups) {
    const batch = pending.filter((x) => group(x.file) === stage);
    if (batch.length)
      console.log(
        stage,
        batch.length,
        'files',
        batch.reduce((n, x) => n + x.count, 0),
        'lengths',
      );
  }
  if (values.write) {
    for (const { file, source, output } of pending) {
      assert.ok(
        (await readFile(file, 'utf8')) === source,
        'Changed during migration: ' + file,
      );
      await writeFile(file, output);
    }
  }
  if (values.report) {
    await writeFile(
      'scripts/design-rem-remaining.tsv',
      ['文件\t行\t列\t原值\t分类', ...report, ''].join('\n'),
    );
    console.log(report.length, 'remaining');
  }
  if (!pending.length) console.log('No convertible declarations');
  if (values.check && pending.length) {
    for (const { file, count } of pending) console.error(file, count);
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
