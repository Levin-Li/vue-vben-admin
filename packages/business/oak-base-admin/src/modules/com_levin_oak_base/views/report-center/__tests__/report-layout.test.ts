import { describe, expect, it } from 'vitest';

import { addComponent, addDataset, newReportDesign } from '../report-design';
import { appendLayoutItem, layoutAlignment, layoutHasChart, layoutRowsForDesign, nextContainerId, removeLayoutItem, setLayoutDirection, setLayoutPadding, setLayoutRadius, validateLayoutRows } from '../report-layout';

describe('报表按行与容器布局', () => {
  it('标题仅在布局子树无图表时显示，对齐按布局方向换算', () => {
    const row = { id: 'row1', type: 'HORIZONTAL' as const, children: [], horizontalAlign: 'END' as const, verticalAlign: 'CENTER' as const };
    expect(layoutHasChart(row)).toBe(false);
    expect(layoutAlignment(row)).toEqual({ justifyContent: 'flex-end', alignItems: 'center' });
    expect(layoutHasChart({ ...row, children: [{ type: 'VERTICAL', id: 'child', children: [{ type: 'CHART', componentId: 'c1' }] }] })).toBe(true);
    expect(layoutAlignment({ ...row, type: 'VERTICAL' })).toEqual({ justifyContent: 'center', alignItems: 'flex-end' });
  });
  it('空布局允许装饰尺寸，并拒绝非法尺寸', () => {
    const row = { id: 'row1', type: 'HORIZONTAL' as const, children: [], width: 320, height: 40 };
    expect(validateLayoutRows([row], new Set())).toBe(true);
    expect(validateLayoutRows([{ ...row, height: 10001 }], new Set())).toBe(false);
  });
  it('根部添加布局只生成一个空的顶层布局', () => {
    const design = newReportDesign('布局');
    expect(appendLayoutItem(design, { id: 'container1', type: 'HORIZONTAL', children: [] })).toBe(true);
    expect(design.layoutRows).toEqual([{ id: 'container1', type: 'HORIZONTAL', children: [] }]);
  });
  it('切换根布局方向时保留图表，并可再次切换', () => {
    const design = newReportDesign('布局');
    const chart = addComponent(design, addDataset(design, 'users').id);
    const row = layoutRowsForDesign(design)[0]!;
    expect(setLayoutPadding(design, row.id, 'left', 17)).toBe(true);
    expect(setLayoutRadius(design, row.id, 8)).toBe(true);
    expect(setLayoutDirection(design, row.id, 'VERTICAL')).toBe(true);
    expect(design.layoutRows?.[0]).toMatchObject({ type: 'VERTICAL', radius: 8, padding: { left: 17 }, children: [{ componentId: chart.id }] });
    expect(setLayoutDirection(design, row.id, 'HORIZONTAL')).toBe(true);
    expect(design.layoutRows?.[0]).toMatchObject({ type: 'HORIZONTAL', children: [{ componentId: chart.id }] });
  });
  it('旧网格按位置投影成行，查看不修改原设计', () => {
    const design = newReportDesign('布局');
    const dataset = addDataset(design, 'users');
    const first = addComponent(design, dataset.id);
    const second = addComponent(design, dataset.id);
    second.position = { ...second.position, x: 6, y: first.position.y };
    const rows = layoutRowsForDesign(design);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.children).toEqual([
      { type: 'CHART', componentId: first.id, weight: 6 },
      { type: 'CHART', componentId: second.id, weight: 6 },
    ]);
    expect(design.layoutRows).toBeUndefined();
  });

  it('新图表可加入指定容器，删除末项自动移除该行', () => {
    const design = newReportDesign('布局');
    const dataset = addDataset(design, 'users');
    const first = addComponent(design, dataset.id);
    const second = { ...first, id: 'component2' };
    const id = nextContainerId(design);
    expect(appendLayoutItem(design, { id, type: 'VERTICAL', children: [] })).toBe(true);
    expect(appendLayoutItem(design, { type: 'CHART', componentId: second.id }, id)).toBe(true);
    design.components.push(second);
    expect(validateLayoutRows(design.layoutRows!, new Set([first.id, second.id]))).toBe(true);
    expect(removeLayoutItem(design, { id, type: 'VERTICAL', children: [] })).toEqual([second.id]);
    expect(design.components.map((item) => item.id)).toEqual([first.id]);
    expect(design.layoutRows).toHaveLength(1);
  });

  it('重复图表、未知图表及过深的容器不进入设计', () => {
    const design = newReportDesign('布局');
    const first = addComponent(design, addDataset(design, 'users').id);
    expect(appendLayoutItem(design, { type: 'CHART', componentId: first.id })).toBe(false);
    expect(design.layoutRows).toBeUndefined();
    expect(validateLayoutRows([{ id: 'row', type: 'HORIZONTAL', children: [
      { type: 'CHART', componentId: 'missing' },
    ] }], new Set([first.id]))).toBe(false);
    let node: any = { type: 'CHART', componentId: first.id };
    for (let i = 0; i < 7; i += 1) node = { id: `group${i}`, type: 'VERTICAL', children: [node] };
    expect(validateLayoutRows([{ id: 'row', type: 'HORIZONTAL', children: [node] }], new Set([first.id]))).toBe(false);
  });
});
