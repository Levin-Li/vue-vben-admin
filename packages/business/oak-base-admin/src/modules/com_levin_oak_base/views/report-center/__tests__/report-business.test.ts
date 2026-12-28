import { expect, it, vi } from 'vitest';
import { operations, stepError, type BusinessStep } from '../report-business';
import {
  createReportRuntime,
  type ReportRuntimePage,
} from '../../report-view/report-runtime';

const step = (op: BusinessStep['op']) => ({
  op,
  n: 30,
  a: 0,
  b: 1,
  name: operations[op][0],
});
it('17 种业务步骤只配置参数和依赖，页面始终展示服务端最终结果', async () => {
  const operationsList = Object.keys(operations) as BusinessStep['op'][];
  expect(operationsList).toHaveLength(17);
  for (const op of operationsList) {
    const steps = [step(op)];
    expect(stepError(steps, 2)).toBeUndefined();
    const page: ReportRuntimePage = {
      layout: 'GRID',
      background: {},
      title: '业务分析',
      parameters: [],
      components: [
        {
          id: 'A',
          title: '结果',
          type: 'TABLE',
          columns: ['客户', '指标'],
          position: { x: 0, y: 0, width: 2, height: 1 },
        },
      ],
      combinations: {
        A: {
          database: true,
          mode: 'LOCAL',
          source: 'A',
          keys: [],
          columns: [],
          steps,
        },
      },
    };
    const query = vi.fn(async () => ({
      rows: [['甲', '20.00']],
      hasMore: true,
    }));
    const runtime = createReportRuntime(page, query);
    await runtime.refresh({});
    expect(runtime.displayComponents.value.A?.result).toEqual({
      rows: [['甲', '20.00']],
      hasMore: true,
    });
    expect(query).toHaveBeenCalledTimes(1);
  }
});
it('保留非法操作、列、步骤数的配置检查', () => {
  expect(stepError([{ ...step('RATE'), b: 0 }], 2)).toBeTruthy();
  expect(
    stepError([{ ...step('RATE'), op: 'UNKNOWN' as BusinessStep['op'] }], 2),
  ).toBeTruthy();
  expect(stepError(Array(17).fill(step('TOTAL')), 2)).toContain('16');
});
