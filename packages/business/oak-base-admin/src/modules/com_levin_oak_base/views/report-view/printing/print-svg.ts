import { visualOption } from '../visuals/build';
import { kinds } from '../visuals/options';
import { metricSvg, singleSvg } from './print-metric';
import { chartOption } from '../report-chart-option';
import { linePositions, tint } from './print-paint';
import type { Chart, PrintTemplate, Sheet } from './print-types';
import { init, use } from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent } from 'echarts/components';
import { LegacyGridContainLabel } from 'echarts/features';
import { SVGRenderer } from 'echarts/renderers';
use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
  LegacyGridContainLabel,
  SVGRenderer,
]);
const ns = 'http://www.w3.org/2000/svg';
function node(tag: string, attributes: Record<string, string | number>) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attributes))
    el.setAttribute(k, String(v));
  return el;
}
export function graphSvg(data: Chart, w: number, h: number, gray: boolean) {
  if ('indicators' in data) return singleSvg(data, w, h, gray);
  if ('visual' in data && kinds[data.visual.kind!][1] === '指标')
    return metricSvg(data, w, h, gray);
  const chart = init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width: w,
    height: h,
  });
  try {
    // PDF 使用磅，按 96 CSS px = 72 pt 换算页面的 1rem。
    const option =
      'visual' in data
        ? visualOption(data.visual, data.rows, true, false, data.formats)
        : chartOption(
            data.props,
            data.value,
            data.multi,
            1,
            w,
            h,
            12,
            document.documentElement,
          );
    const { tooltip, dataZoom, ...drawing } = option;
    chart.setOption({
      ...drawing,
      animation: false,
      progressive: 0,
      textStyle: { fontFamily: 'NotoSC', fontSize: 9 },
    });
    const xml = new DOMParser().parseFromString(
      // 静态输出不使用悬停样式，解析前移除渲染器的 CSS CDATA。
      chart
        .renderToSVGString({ useViewBox: true })
        .replace(/<style *>[\s\S]*?<\/style>/g, ''),
      'image/svg+xml',
    );
    if (xml.querySelector('parsererror,script,foreignObject,image,use'))
      throw Error('图表无法安全输出');
    const svg = xml.documentElement;
    svg.querySelectorAll('style').forEach((el) => el.remove());
    if (gray)
      for (const el of svg.querySelectorAll('[fill],[stroke],[stop-color]')) {
        for (const attr of ['fill', 'stroke', 'stop-color']) {
          const color = el.getAttribute(attr);
          if (!color || color === 'none' || color.startsWith('url(')) continue;
          const rgb = color.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
          const hex = rgb
            ? '#' +
              rgb
                .slice(1)
                .map((x) => Number(x).toString(16).padStart(2, '0'))
                .join('')
            : color.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
          if (hex.startsWith('#')) el.setAttribute(attr, tint(hex, true));
        }
      }
    svg.querySelectorAll('text').forEach((el) => {
      // PDF 内嵌字体只有常规与粗体，ECharts 的相对字重无法直接映射。
      const weight =
        el.style.fontWeight || el.getAttribute('font-weight') || '';
      el.style.fontWeight = /^(bold|bolder|[6-9]00)$/.test(weight)
        ? 'bold'
        : 'normal';
      el.style.fontFamily = 'NotoSC, sans-serif';
      el.setAttribute('font-family', 'NotoSC');
    });
    svg.setAttribute('width', String(w));
    svg.setAttribute('height', String(h));
    return document.importNode(svg, true) as unknown as SVGSVGElement;
  } finally {
    chart.dispose();
  }
}
export function renderPage(s: Sheet, t: PrintTemplate) {
  const root = node('svg', {
    viewBox: '0 0 ' + s.w + ' ' + s.h,
    width: s.w,
    height: s.h,
  });
  root.append(
    node('rect', {
      width: s.w,
      height: s.h,
      fill: s.color ? tint(s.color, t.gray) : '#ffffff',
    }),
  );
  for (const d of s.draw) {
    const { x, y, w: width, h: height, paint } = d;
    if (d.chart) {
      const chart = graphSvg(d.chart, width, height, t.gray);
      chart.setAttribute('x', String(x));
      chart.setAttribute('y', String(y));
      root.append(chart);
      continue;
    }
    if (d.image) {
      if (!/^data:image\/(png|jpeg);base64,/.test(d.image))
        throw Error('打印图片格式无效');
      root.append(
        node('image', {
          x,
          y,
          width,
          height,
          href: d.image,
          filter: t.gray ? 'grayscale(1)' : 'none',
        }),
      );
      continue;
    }
    if (d.grid) {
      const fill =
        t.background && paint?.background
          ? tint(paint.background, t.gray)
          : '#ffffff';
      root.append(
        node('rect', {
          x,
          y,
          width,
          height,
          fill,
          stroke: '#c5cbd3',
          'stroke-width': 0.55,
        }),
      );
      if (t.background && paint?.bar && paint.fill)
        root.append(
          node('rect', {
            x,
            y,
            width: (width * paint.bar) / 100,
            height,
            fill: tint(paint.fill, t.gray),
          }),
        );
    }
    for (const line of linePositions(d, t)) {
      const text = node('text', {
        x: line.x,
        y: line.y,
        'font-family': 'NotoSC, PingFang SC, Microsoft YaHei, sans-serif',
        'font-size': d.size ?? 10,
        'font-weight': d.bold || paint?.bold ? 700 : 400,
        fill: tint(paint?.color || '#202733', t.gray),
        'text-anchor':
          d.align === 'center'
            ? 'middle'
            : d.align === 'right'
              ? 'end'
              : 'start',
        opacity: d.opacity ?? 1,
      });
      if (d.angle)
        text.setAttribute(
          'transform',
          `rotate(${d.angle} ${line.x} ${line.y})`,
        );
      text.textContent = line.text;
      root.append(text);
    }
  }
  return root;
}
export async function browserPrint(
  sheets: Sheet[],
  t: PrintTemplate,
  check: () => Promise<void>,
  valid: () => boolean,
) {
  const frame = document.createElement('iframe');
  frame.title = '报表打印';
  frame.style.cssText =
    'position:fixed;left:-20000px;top:0;width:1200px;height:1000px;border:none';
  document.body.append(frame);
  const doc = frame.contentDocument!,
    win = frame.contentWindow!;
  try {
    const style = doc.createElement('style');
    const first = sheets[0]!;
    style.textContent = `@page{size:${first.w}pt ${first.h}pt;margin:0}html,body{padding:0;margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact}body>svg{display:block;width:${first.w}pt;height:${first.h - 0.25}pt;break-after:page}body>svg:last-child{break-after:auto}`;
    doc.head.append(style);
    for (const [i, s] of sheets.entries()) {
      if (!valid()) throw Error('已取消打印');
      doc.body.append(doc.importNode(renderPage(s, t), true));
      if (i % 5 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    await doc.fonts.ready;
    await check();
    if (!valid()) throw Error('已取消打印');
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 60000);
  } catch (e) {
    frame.remove();
    throw e;
  }
}
