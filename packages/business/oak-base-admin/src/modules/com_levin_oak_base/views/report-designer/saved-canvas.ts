import type { InjectionKey, ShallowRef } from 'vue';
import type { ReportReader, ReportRuntimePage, ReportRuntimeQuery } from '../report-view/report-runtime';

import { shallowRef, watch } from 'vue';
import { reportHint } from '../report-view/report-errors';
import { createReportRuntime } from '../report-view/report-runtime';

// 仅已回读的设计持有读取函数，未保存的数据不能作为真实预览请求传出。
export type CanvasSource = 'sample' | 'denied' | 'unavailable' | {
  version: string;
  page: () => Promise<ReportRuntimePage>;
  query: ReportRuntimeQuery;
  reader?: ReportReader;
};

type CanvasState = {
  mode: 'sample' | 'denied' | 'unavailable' | 'loading' | 'failed' | 'real';
  label: string;
  runtime?: ReturnType<typeof createReportRuntime>;
  page?: ReportRuntimePage;
};

export const canvasKey: InjectionKey<ShallowRef<CanvasState>> = Symbol('saved-report-canvas');

export function useSavedCanvas(source: () => CanvasSource) {
  const canvas = shallowRef<CanvasState>({mode:'loading',label:'正在读取真实数据…'});
  watch(source, async (value, _, cleanup) => {
    if (typeof value === 'string') {
      const labels = {
        sample: '示例数据 · 当前设计未保存',
        denied: '无权预览真实数据',
        unavailable: '暂时无法读取已保存版本',
      };
      canvas.value = {mode:value,label:labels[value]};
      return;
    }

    // 复用整张预览的授权投影、并发限制和取消机制，不跨版本保留结果。
    let active = true;
    let runtime: CanvasState['runtime'];
    cleanup(() => {
      active = false;
      runtime?.dispose();
    });
    canvas.value = {mode:'loading',label:'正在读取真实数据…'};
    try {
      const page = await value.page();
      if (!active) return;
      // 草稿目录已由服务端按版本和乐观锁读取，部分响应未带 snapshotId。
      // 实际结果仍逐片比对请求版本，禁止不同版本的数据回填。
      if (page.snapshotId != null && page.snapshotId !== value.version) {
        canvas.value = {mode:'failed',label:'报表版本已变化，请重新打开'};
        return;
      }
      runtime = createReportRuntime({...page, snapshotId:value.version}, value.query, value.reader);
      canvas.value = {mode:'real', label:'真实数据', runtime, page};
      await runtime.applyPreset();
    } catch (error) {
      if (!active) return;
      runtime?.dispose();
      runtime = undefined;
      canvas.value = {mode:'failed',label:reportHint(error) || '读取真实数据失败，请检查报表版本和数据集'};
    }
  }, { immediate:true, flush:'sync' });
  return canvas;
}
