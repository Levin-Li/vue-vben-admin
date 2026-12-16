import * as library from 'jspdf';
import { svg2pdf } from 'svg2pdf.js';
import { fonts } from './print-fonts';
import { compose } from './print-compose';
import { graphSvg } from './print-svg';
import type { Sheet, PrintTemplate } from './print-types';
export async function createPdf(
  pages: Sheet[],
  t: PrintTemplate,
  progress: (s: string) => void,
  valid: () => boolean,
) {
  const images = new Map<string, HTMLCanvasElement>();
  return compose(library, pages, t, progress, valid, fonts(), async (doc, d) => {
    const { x, y, w: width, h: height } = d;
    if (d.chart) {
      const svg = graphSvg(d.chart, width, height, t.gray);
      await svg2pdf(svg, doc, {
        x,
        y,
        width,
        height,
        loadExternalStyleSheets: false,
      });
      return;
    }
    if (d.image) {
      if (!/^data:image\/(png|jpeg);base64,/.test(d.image))
        throw Error('图片无效');
      if (!images.has(d.image)) {
        const image = new Image();
        image.src = d.image;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d')!;
        if (t.gray) ctx.filter = 'grayscale(1)';
        ctx.drawImage(image, 0, 0);
        images.set(d.image, canvas);
      }
      const image = images.get(d.image)!,
        scale = Math.min(width / image.width, height / image.height);
      doc.addImage(
        image,
        'PNG',
        x + (width - image.width * scale) / 2,
        y + (height - image.height * scale) / 2,
        image.width * scale,
        image.height * scale,
      );
      return;
    }
  });
}
