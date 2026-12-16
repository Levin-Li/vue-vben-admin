import type { jsPDF } from 'jspdf';
import { linePositions, tint } from './print-paint';
import { MAX_BYTES, type Sheet, type PrintTemplate } from './print-types';
async function font(doc: jsPDF, url: string, weight: 'normal' | 'bold') {
  const response = await fetch(url);
  if (!response.ok) throw Error('中文字体未加载，请重试');
  const data = new Uint8Array(await response.arrayBuffer());
  const name = 'NotoSC-' + weight + '.ttf';
  const chunks: string[] = [];
  for (let i = 0; i < data.length; i += 16384)
    chunks.push(String.fromCharCode(...data.subarray(i, i + 16384)));
  doc.addFileToVFS(name, btoa(chunks.join('')));
  doc.addFont(name, 'NotoSC', weight);
}
export async function compose(
  library: typeof import('jspdf'),
  pages: Sheet[],
  t: PrintTemplate,
  progress: (s: string) => void,
  valid: () => boolean,
  { regular, bold }: { regular: string; bold: string },
  graphic?: (doc: jsPDF, d: import('./print-types').Draw) => Promise<void>,
) {
  const { jsPDF, GState } = library;
  const { w, h } = pages[0]!;
  const orientation = w > h ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    unit: 'pt',
    format: [w, h],
    orientation,
    compress: true,
    putOnlyUsedFonts: true,
    precision: 4,
  });
  progress('正在嵌入中文字体');
  await font(doc, regular, 'normal');
  if (!valid()) throw Error('已取消');
  await font(doc, bold, 'bold');

  for (const [i, page] of pages.entries()) {
    if (!valid()) throw Error('已取消');
    if (i) doc.addPage([w, h], orientation);
    if (page.color)
      doc.setFillColor(tint(page.color, t.gray)).rect(0, 0, w, h, 'F');
    progress('正在生成 PDF · ' + (i + 1) + ' / ' + pages.length);
    for (const d of page.draw) {
      const { paint: p, x, y, w: width, h: height } = d;
      if (d.chart || d.image) {
        if (!graphic) throw Error('图形处理不可用');
        await graphic(doc, d);
        continue;
      }
      if (d.grid) {
        doc
          .setFillColor(
            t.background && p?.background
              ? tint(p.background, t.gray)
              : '#ffffff',
          )
          .rect(x, y, width, height, 'F');
        if (t.background && p?.fill && p.bar)
          doc
            .setFillColor(tint(p.fill, t.gray))
            .rect(x, y, (width * p.bar) / 100, height, 'F');
        doc
          .setLineWidth(0.5)
          .setDrawColor('#c5cbd3')
          .rect(x, y, width, height, 'S');
      }
      doc
        .setFont('NotoSC', d.bold || p?.bold ? 'bold' : 'normal')
        .setFontSize(d.size ?? 10)
        .setTextColor(tint(p?.color || '#202733', t.gray));
      if (d.opacity)
        doc.saveGraphicsState().setGState(new GState({ opacity: d.opacity }));
      for (const line of linePositions(d, t)) {
        if (!line.text) continue;
        const actual = doc.getTextWidth(line.text);
        doc.text(line.text, line.x, line.y, {
          align: d.align ?? 'left',
          angle: -(d.angle ?? 0),
          horizontalScale: Math.min(1, (width - 6) / (actual || 1)),
        });
      }
      if (d.opacity) doc.restoreGraphicsState();
    }
    await new Promise((r) => setTimeout(r, 0));
  }
  if (!valid()) throw Error('已取消');
  const file = doc.output('blob');
  if (!file.size || file.size > MAX_BYTES)
    throw Error('PDF 超过 80 MiB，请减少页数');
  return file;
}
