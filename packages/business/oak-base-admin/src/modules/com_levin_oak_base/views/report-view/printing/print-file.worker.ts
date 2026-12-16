import { jsPDF, GState } from 'jspdf/dist/jspdf.umd.min.js';
import { compose } from './print-compose';
import type { Sheet, PrintTemplate } from './print-types';
self.onmessage = async ({
  data,
}: MessageEvent<{ sheets: Sheet[]; template: PrintTemplate; fonts: {regular:string;bold:string} }>) => {
  try {
    const file = await compose(
      { jsPDF, GState } as typeof import('jspdf'),
      data.sheets,
      data.template,
      (progress) => self.postMessage({ progress }),
      () => true,
      data.fonts,
    );
    self.postMessage({ file });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
