import { describe, expect, it, vi } from 'vitest';

import { buildDetailDisplayEntries } from '../detail-display';

describe('详情字段格式化', () => {
  it('只格式化可见字段并输出简短文本，不恢复被隐藏的数据', () => {
    const format = vi.fn((value: unknown) =>
      Array.isArray(value) ? `共 ${value.length} 方` : '',
    );
    const data = {
      parties: [{ name: '甲' }, { name: '乙' }],
      secret: 'private',
    };
    const visible = [
      {
        key: 'parties',
        label: '签约双方',
        type: 'json' as const,
        detailFormatter: format,
      },
    ];
    const all = [...visible, { key: 'secret', label: '受限信息' }];
    const result = buildDetailDisplayEntries(data, visible, all, true, false);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      key: 'parties',
      kind: 'scalar',
      value: '共 2 方',
    });
    expect(format).toHaveBeenCalledOnce();
    expect(format.mock.calls[0]).toHaveLength(1);
  });
});
