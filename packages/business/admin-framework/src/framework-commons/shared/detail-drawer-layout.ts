import type { CrudFieldConfig } from './types';

export interface DetailLayoutContent {
  text: string;
  imageCount?: number;
  expanded?: boolean;
  groupHeading?: boolean;
}

/** 打开前测算布局，以下计算统一使用未缩放的设计像素。 */
export function planDetailDrawer(options: {
  fields: CrudFieldConfig[];
  content?: Record<string, DetailLayoutContent>;
  actionCount: number;
  sectionOverhead?: number;
  actionWidths?: number[];
  configuredMaxColumns?: number;
  configuredMaxWidth?: number;
  rootSize: number;
  viewportHeight: number;
  viewportWidth: number;
  measureText?: (text: string) => number;
}) {
  const root =
    Number.isFinite(options.rootSize) && options.rootSize > 0
      ? options.rootSize
      : 16;
  const scale = root / 16;
  const viewport = Math.max(0, options.viewportWidth);
  const minimum = viewport * 0.25;
  const maximum = Math.max(
    minimum,
    Math.min(viewport * 0.6, options.configuredMaxWidth || Infinity),
  );
  const maxColumns = Math.max(
    1,
    Math.min(3, Math.floor(options.configuredMaxColumns || 3)),
  );
  const widths = [560, 960, 1120];
  const measure =
    options.measureText ||
    ((text: string) =>
      Array.from(text).reduce(
        (n, ch) => n + (ch.charCodeAt(0) > 255 ? 14 : 7),
        0,
      ));
  let chosen = {
    columns: 1,
    width: Math.max(minimum, Math.min(maximum, widths[0]! * scale)),
    height: 0,
  };
  for (let columns = 1; columns <= maxColumns; columns++) {
    const width = Math.max(
      minimum,
      Math.min(maximum, widths[columns - 1]! * scale),
    );
    const bodyWidth = Math.max(1, width / scale - 48);
    const cell = (bodyWidth - (columns - 1) * 16) / columns;
    if (columns > 1 && cell < 200) break;
    let footerRows = 0,
      footerUsed = 0;
    for (const size of options.actionWidths ||
      Array.from({ length: options.actionCount }, () => 96)) {
      if (!footerRows) footerRows = 1;
      if (footerUsed && footerUsed + 12 + size > bodyWidth) {
        footerRows++;
        footerUsed = 0;
      }
      footerUsed += (footerUsed ? 12 : 0) + size;
    }
    const footer = footerRows ? 16 + footerRows * 32 + (footerRows - 1) * 8 : 0;
    const available = Math.max(
      0,
      options.viewportHeight / scale - 64 - 48 - footer,
    );
    let height = options.sectionOverhead || 0,
      used = 0,
      row = 0;
    const flush = () => {
      height += row;
      used = row = 0;
    };
    for (const field of options.fields) {
      const value = options.content?.[field.key];
      if (field.layoutNewRow && used) flush();
      if (value?.groupHeading) height += 24;
      const span =
        field.fullRow || field.span === -1
          ? columns
          : Math.min(columns, Math.max(1, field.span || 1));
      if (used + span > columns) flush();
      const fieldWidth = cell * span + (span - 1) * 16;
      const labelWidth = viewport / scale < 768 ? 80 : 112;
      const valueWidth = Math.max(30, fieldWidth - labelWidth - 16);
      const lines = (value?.text || '')
        .slice(0, 50000)
        .split('\n')
        .reduce(
          (n, line) => n + Math.max(1, Math.ceil(measure(line) / valueWidth)),
          0,
        );
      const isJson =
        field.type === 'json' ||
        field.type === 'code' ||
        field.type === 'css' ||
        field.type === 'html';
      let valueHeight =
        (value?.expanded || isJson ? lines : Math.min(lines, 2)) * 24;
      if (!value?.expanded && !isJson && lines > 2) valueHeight += 24;
      if (value?.imageCount) {
        const mediaRows = Math.ceil(
          value.imageCount / Math.max(1, Math.floor((valueWidth + 8) / 96)),
        );
        valueHeight = Math.max(
          valueHeight,
          mediaRows * 88 + (mediaRows - 1) * 8,
        );
      }
      if (field.type === 'qrcode') valueHeight = Math.max(valueHeight, 160);
      const labelHeight =
        Math.max(1, Math.ceil(measure(field.label || '') / labelWidth)) * 24;
      row = Math.max(row, Math.max(labelHeight, valueHeight) + 33);
      used += span;
      if (used >= columns) flush();
    }
    if (used) flush();
    chosen = { columns, width, height: height * scale };
    if (height <= available) break;
  }
  return { columns: chosen.columns, width: `${chosen.width / root}rem` };
}
