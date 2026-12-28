import { linePositions, tint } from './print-paint';
import type { Chart, PrintTemplate, Sheet } from './print-types';
import { init, use } from 'echarts/core';
import { BarChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
use([
  BarChart,
  LineChart,
  PieChart,
  GridComponent,
  LegendComponent,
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
  const chart = init(null, undefined, {
    renderer: 'svg',
    ssr: true,
    width: w,
    height: h,
  });
  try {
    const pie = data.kind === 'PIE';
    const labels = data.labels.map((v) => v.replace(/[{}|\r\n]/g, ' '));
    const color = [
      '#5468c6',
      '#22987d',
      '#d78923',
      '#b85673',
      '#1d86a7',
      '#8156b3',
    ].map((x, i) =>
      gray
        ? ['#222222', '#777777', '#444444', '#aaaaaa', '#555555', '#888888'][i]!
        : x,
    );
    const series = data.series.map((s) => ({
      name: s.name,
      type: data.kind.toLowerCase(),
      symbolSize: 5,
      ...(data.stacked?{stack:'total'}:{}),
      ...(pie
        ? {
            radius: ['24%', '60%'],
            center: ['50%', '58%'],
            label: { fontSize: 8, overflow: 'truncate', width: w * 0.16 },
          }
        : {}),
      data: s.values.map((value, i) => ({
        value,
        ...(pie ? { name: labels[i] } : {}),
        itemStyle: s.colors[i]
          ? { color: tint(s.colors[i]!, gray) }
          : undefined,
      })),
    }));
    chart.setOption({
      animation: false,
      color,
      textStyle: { fontSize: 9, fontFamily: 'NotoSC' },
      legend: {
        top: 0,
        textStyle: { fontSize: 9 },
        itemWidth: 12,
        itemHeight: 7,
      },
      ...(pie
        ? {}
        : {
            grid: {
              top: 30,
              bottom: 12,
              left: 10,
              right: 15,
              containLabel: true,
            },
            xAxis: {
              type: 'category',
              data: labels,
              axisLabel: { fontSize: 8, hideOverlap: true },
            },
            yAxis: { type: 'value', axisLabel: { fontSize: 8 } },
          }),
      series,
    });
    const xml = new DOMParser().parseFromString(
      chart.renderToSVGString({ useViewBox: true }),
      'image/svg+xml',
    );
    if (xml.querySelector('parsererror,script,foreignObject,image,use'))
      throw Error('图表无法安全输出');
    const svg = xml.documentElement;
    svg.querySelectorAll('style').forEach((el) => el.remove());
    svg.querySelectorAll('text').forEach((el) => {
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
