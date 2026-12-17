import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

// 只记录明确的字号声明，不把边框、行高和 DOM 测量当作字号。
const declaration =
  /\bfont(?:-?size)?['"]?\s*[:=]\s*[^;\n,]{0,120}?(?:(?:\d+(?:\.\d+)?|\.\d+)px\b|\$\{[^}\n]+\}px|\+\s*['"]px['"]|toFixedPx\([^)]*\))|\btext-\[(?:\d+(?:\.\d+)?|\.\d+)px\]|\bfontSize['"]?\s*:\s*\d+(?:\.\d+)?(?=\s*[,}])/gi;

export function fixedFonts(file, source) {
  const errors = [];
  const cleaned = source.replaceAll(
    /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g,
    (comment) =>
      comment.startsWith('/*! design-rem:')
        ? comment
        : comment.replaceAll(/[^\n]/g, ' '),
  );
  let canvas = false;
  for (const [i, line] of cleaned.split('\n').entries()) {
    if (line.includes('design-rem: off')) canvas = true;
    if (line.includes('design-rem: on')) canvas = false;
    if (line.trimStart().startsWith('//')) continue;
    if (
      file === 'packages/@core/foundation/src/vendor/preferences/config.ts' &&
      line.trim() === 'fontSize: 16,'
    )
      continue;
    if (
      canvas &&
      file === 'packages/business/bpm-designer/src/workflow-graph-canvas.vue'
    )
      continue;
    if (
      /^packages\/@core\/foundation\/src\/vendor\/design\/design-tokens\/(?:dark|default)\.css$/.test(
        file,
      ) &&
      line.trim() === '--font-size-base: 16px;'
    )
      continue;
    if (
      /--[\w-]*(?:title-size|font-size)['"]?\s*:\s*(?:toFixedPx\(|['"]?\d+(?:\.\d+)?px)/i.test(
        line,
      )
    )
      errors.push([file, i + 1, '字号变量使用固定像素'].join(':'));
    for (const [value] of line.matchAll(declaration)) {
      // 打印版 ECharts 在纸张坐标内绘制 SVG，输入为数值。
      if (
        file.endsWith('/report-view/printing/print-svg.ts') &&
        /^fontSize: [89]$/.test(value)
      )
        continue;
      errors.push([file, i + 1, value].join(':'));
    }
  }
  return errors;
}

export function checkFontUnits() {
  const files = execFileSync(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      'apps',
      'report-center-preview',
      'internal',
      'playground',
      'docs',
      'packages',
    ],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  ).split('\0');
  const errors = [];
  for (const file of files) {
    if (
      !/\.(?:vue|html|[cm]?[jt]sx?|s?css|sass|less)$/.test(file) ||
      /\/(?:__tests__|tests?|fixtures|third-party|node_modules|dist|target|test-results)\/|\.(?:test|spec|stories|d)\.[cm]?[jt]sx?$/.test(
        file,
      ) ||
      !existsSync(file)
    )
      continue;
    const source = readFileSync(file, 'utf8');
    if (/(?:form-field|avatar|back-top|ellipsis-text)\.vue$/.test(file) &&
        /toFixedPx\((?:props\.)?(?:size|labelWidth|tooltipFontSize|tooltipMaxWidth|maxWidth|bottom|right)\)/.test(source))
      errors.push(`${file}: 公共设计尺寸必须随根字号调整`);
    if (/px|fontSize/i.test(source)) errors.push(...fixedFonts(file, source));
  }
  if (errors.length > 0)
    throw new Error(['请将设计字号转换为 rem', ...errors].join('\n'));
}
