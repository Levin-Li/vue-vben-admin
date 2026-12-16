import { prepare } from './print-data';
import { paginate } from './print-layout';
import type { Job } from './print-types';
self.onmessage = ({ data }: MessageEvent<Job>) => {
  try {
    const parts = prepare(data);
    self.postMessage({ progress: '正在计算分页' });
    const sheets = paginate(parts, data.template, data.values);
    if (data.color) for (const sheet of sheets) sheet.color = data.color;
    self.postMessage({ sheets });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
