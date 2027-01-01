import {
  validChartTheme,
  type ChartTheme,
} from '../report-view/visuals/official-themes';

// 兼容官方导出配置与主题 JSON。只映射公开支持的值，不注册外部脚本或回调。
function color(input: unknown) {
  if (typeof input !== 'string') throw Error('颜色无效');
  const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(input);
  if (short)
    return (
      '#' +
      short
        .slice(1)
        .map((c) => c + c)
        .join('')
    );
  const rgba =
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|1)\s*)?\)$/i.exec(
      input,
    );
  if (rgba)
    return rgba[4] === '0'
      ? 'transparent'
      : '#' +
          rgba
            .slice(1, 4)
            .map((c) => Number(c).toString(16).padStart(2, '0'))
            .join('');
  return input;
}
export function importTheme(text: string): ChartTheme {
  if (text.length > 65536) throw Error('文件过大');
  const raw = JSON.parse(text);
  if (validChartTheme(raw)) return raw;
  const source = raw?.theme ?? raw;
  if (!Array.isArray(source?.color)) throw Error('缺少配色');
  const theme: ChartTheme = {
    preset: 'default',
    name: raw.themeName || '导入主题',
    colors: source.color.map(color),
  };
  if (source.backgroundColor != null)
    theme.background = color(source.backgroundColor);
  const ink =
    source.textStyle?.color ??
    (source.textColorShow === false ? undefined : source.textColor);
  if (ink) theme.text = color(ink);
  if (source.legend?.show === false || source.legendShow === false)
    theme.legend = 'none';
  else if (source.legend?.bottom != null || source.legendPosition === 'bottom')
    theme.legend = 'bottom';
  else if (source.legend?.top != null || source.legendPosition === 'top')
    theme.legend = 'top';
  if (!validChartTheme(theme)) throw Error('主题配置不合法');
  return theme;
}
export function exportTheme(theme: ChartTheme) {
  if (!validChartTheme(theme)) return;
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(theme, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = 'report-theme.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
