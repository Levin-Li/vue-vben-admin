import {
  MAX_PAGES,
  singleColumns,
  type Cell,
  type Draw,
  type Part,
  type PrintTemplate,
  type Sheet,
  type Values,
} from './print-types';
const mm = 72 / 25.4;
export function paper(t: PrintTemplate, parts: Part[]) {
  const [short, long] =
    t.paper === 'CUSTOM'
      ? [t.width, t.height]
      : (
          {
            A4: [210, 297],
            A3: [297, 420],
            A5: [148, 210],
            Letter: [215.9, 279.4],
          } as const
        )[t.paper];
  const wide =
    t.direction === 'LANDSCAPE' ||
    (t.direction === 'AUTO' &&
      (t.paper === 'CUSTOM'
        ? short > long
        : parts.some((p) => p.columns.length >= 7 || p.share < 1)));
  const [a, b] = [Math.min(short, long), Math.max(short, long)];
  return { w: mm * (wide ? b : a), h: mm * (wide ? a : b) };
}
export function wrap(text: string, width: number, size: number) {
  const lines: string[] = [];
  let line = '',
    used = 0;
  for (const ch of text.replaceAll('\r', '')) {
    const advance =
      size *
      (/[\u0020-\u007e]/.test(ch)
        ? /[il1.,: ]/.test(ch)
          ? 0.4
          : /[MW@%]/.test(ch)
            ? 1
            : 0.67
        : 1.04);
    if (ch === '\n' || (used + advance > width && line)) {
      lines.push(line);
      line = '';
      used = 0;
    }
    if (ch !== '\n') {
      line += ch;
      used += advance;
    }
  }
  lines.push(line);
  return lines;
}
function bands(part: Part, width: number, t: PrintTemplate) {
  const sizes = part.columns.map((c) => c.width * 0.75);
  const sum = (cols: number[]) => cols.reduce((n, i) => n + sizes[i]!, 0);
  const all = sizes.map((_, i) => i);
  const scale = t.scale
    ? t.scale / 100
    : Math.max(0.72, Math.min(1, width / (sum(all) || 1)));
  const fixed = all.filter((i) => part.columns[i]!.repeat);
  const groups: number[][] = [];
  if (sum(all) * scale <= width + 0.01) groups.push(all);
  else {
    const space = width / scale - sum(fixed);
    if (space < 24)
      throw Error(part.title + ' 的重复列过宽，请减少关键列或改用大纸张');
    let group = [...fixed],
      used = 0;
    for (const i of all.filter((x) => !fixed.includes(x))) {
      sizes[i] = Math.min(space, sizes[i]!);
      if (used + sizes[i]! > space + 0.01) {
        groups.push(group);
        group = [...fixed];
        used = 0;
      }
      group.push(i);
      used += sizes[i]!;
    }
    groups.push(group);
  }
  return groups.map((cols) => ({
    cols,
    widths: cols.map(
      (i) => sizes[i]! * (t.scale ? scale : width / (sum(cols) || 1)),
    ),
    scale,
  }));
}
export function paginate(parts: Part[], t: PrintTemplate, v: Values): Sheet[] {
  const { w, h } = paper(t, parts);
  const margin = t.margin * mm,
    width = w - 2 * margin;
  if (
    width < 140 ||
    h - 2 * margin < 170 ||
    ![w, h, margin, t.font, t.headerFont, t.line, t.scale].every(
      Number.isFinite,
    )
  )
    throw Error('纸张或边距无效，请调整尺寸');
  const sheets: Sheet[] = [];
  let commands = 0;
  function sheet(n: number) {
    if (n >= MAX_PAGES) throw Error('超过 600 页，请减少打印内容');
    while (sheets.length <= n) sheets.push({ w, h, draw: [] });
    return sheets[n]!;
  }
  function add(n: number, draw: Draw) {
    if (++commands > 240000) throw Error('排版内容过多，请拆分打印');
    sheet(n).draw.push(draw);
  }
  function variable(text: string, n: number, total: number) {
    const vars: Record<string, string> = {
      报表名称: v.title,
      当前用户: v.user,
      所属组织: v.org,
      打印时间: v.time,
      筛选条件: v.filters,
      当前页码: String(n + 1),
      总页数: String(total),
    };
    return text.replace(
      /\$\{([^}]+)\}/g,
      (_, name: string) => vars[name] ?? '',
    );
  }
  const footer =
    t.footerRight ||
    (t.pageNumbers ? '第 ${当前页码} 页 / 共 ${总页数} 页' : '');
  const headers = [t.headerLeft, t.headerCenter, t.headerRight];
  const footers = [t.footerLeft, t.footerCenter, footer];
  const height = (cells: string[]) =>
    Math.max(
      ...cells.map((s) => wrap(variable(s, 599, 600), width / 3 - 6, 8).length),
    ) *
      11 +
    5;
  const top = margin + height(headers),
    bottom = h - margin - height(footers);
  const content = bottom - top;
  let page = 0,
    y = top;
  function intro(text: string, size: number, bold = false) {
    if (!text) return;
    const lines = wrap(text, width - (t.logo ? 66 : 0), size);
    const dy = lines.length * size * 1.4 + 4;
    if (y + dy > bottom)
      throw Error('标题或筛选摘要过长，请缩短文字或关闭摘要');
    add(page, {
      x: margin + (t.logo ? 66 : 0),
      y,
      w: width - (t.logo ? 66 : 0),
      h: dy,
      size,
      lines,
      bold,
      align: bold ? 'center' : 'left',
    });
    y += dy;
  }
  if (t.logo) add(0, { x: margin, y, w: 60, h: 36, image: t.logo });
  intro(t.company, 10);
  if (t.showTitle) intro(t.title || v.title, 17, true);
  intro(t.subtitle, 11);
  if (t.filters && v.filters) intro('筛选条件  ' + v.filters, 9);
  if (t.metadata)
    intro([v.user, v.org, v.time].filter(Boolean).join('    '), 9);
  y = Math.max(y, t.logo ? top + 40 : top) + 8;
  if (y >= bottom - 55) {
    page++;
    y = top;
  }
  function place(
    part: Part,
    left: number,
    room: number,
    start: number,
    firstY: number,
  ) {
    let n = start,
      cy = firstY;
    const next = () => {
      n++;
      cy = top;
    };
    const items = bands(part, room, t);
    for (const [section, band] of items.entries()) {
      if (section) next();
      const font = t.font * band.scale,
        head = t.headerFont * band.scale,
        line = (font * t.line) / 100;
      const columns = band.cols;
      const title =
        part.title +
        (items.length > 1
          ? '  ·  分栏 ' + (section + 1) + '/' + items.length
          : '');
      const titleLines = title ? wrap(title, room - 4, 12) : [];
      const titleH = titleLines.length * 17 + 4;
      function heading() {
        if (titleLines.length)
          add(n, {
            x: left,
            y: cy,
            w: room,
            h: titleH,
            lines: titleLines,
            size: 12,
            bold: true,
            paint: { color: part.titleColor || '#233b69' },
          });
        cy += titleH;
      }
      if (titleH + 40 > content) throw Error('组件标题过长或纸张太小');
      if (cy + titleH + 48 > bottom) next();
      if (part.chart && 'indicators' in part.chart) {
        // 一行指标不可跨页。只在数据表第一栏前画一次组合图。
        const { indicators } = part.chart;
        const cols = singleColumns(indicators.length, room);
        const available = content - titleH - 6;
        if (available < 100 || room < 84)
          throw Error(
            part.title + ' 的打印区域过小，请选择较大纸张或纵向排列组件',
          );
        const lines = Math.min(
          Math.ceil(indicators.length / cols),
          Math.max(1, Math.floor(available / 116)),
        );
        const capacity = lines * cols;
        for (let i = 0; !section && i < indicators.length; i += capacity) {
          const batch = indicators.slice(i, i + capacity);
          const chartH = Math.min(
            available,
            Math.ceil(batch.length / cols) * 156,
          );
          if (cy + chartH + titleH > bottom) next();
          heading();
          add(n, {
            x: left,
            y: cy,
            w: room,
            h: chartH,
            chart: { indicators: batch },
          });
          cy += chartH + 6;
        }
      } else if (part.chart || part.image) {
        const chartH = Math.min(
          content - titleH - 6,
          part.chart && 'symbol' in part.chart
            ? 24
            : part.chart
              ? Math.max(150, Math.min(room * 0.58, 310))
              : 100,
        );
        if (cy + chartH + titleH > bottom) next();
        heading();
        add(n, {
          x: left,
          y: cy,
          w: room,
          h: chartH,
          chart: part.chart,
          image: part.image,
        });
        cy += chartH + 6;
      }
      if (!columns.length) {
        if (!part.chart && !part.image) heading();
        continue;
      }
      if (part.metric) {
        const cell = part.rows[0]?.[0] ?? { text: '—' };
        const lines = wrap(cell.text, room - 10, 20);
        const mh = lines.length * 27 + 14;
        if (mh + titleH > content) throw Error('指标内容过长，请调整纸张');
        if (cy + mh + titleH > bottom) next();
        heading();
        add(n, {
          x: left,
          y: cy,
          w: room,
          h: mh,
          lines,
          size: 20,
          bold: true,
          paint: cell.paint,
          align: 'center',
          grid: true,
        });
        cy += mh + 5;
        continue;
      }
      function row(cells: Cell[], header: boolean) {
        let x = left,
          max = 1;
        const entries: (Draw & { depth?: number })[] = [];
        for (let k = 0; k < columns.length; ) {
          const index = columns[k]!;
          let cell = cells[index] ?? { text: '' };
          let span = 1;
          if (header || cell.span != null) {
            let anchor = index;
            while (anchor > 0 && cells[anchor]?.span === 0) anchor--;
            const owner = cells[anchor];
            if (owner && anchor + (owner.span ?? 1) > index) {
              cell = owner;
              while (
                k + span < columns.length &&
                columns[k + span]! >= anchor &&
                columns[k + span]! < anchor + (owner.span ?? 1)
              )
                span++;
            } else if (cell.span === 0) {
              x += band.widths[k]!;
              k++;
              continue;
            }
          }
          const cw = band.widths.slice(k, k + span).reduce((a, b) => a + b, 0);
          const size = header ? head : font;
          const lines = wrap(
            (cell.paint?.icon ? cell.paint.icon + ' ' : '') + cell.text,
            cw - 9,
            size,
          );
          max = Math.max(max, lines.length);
          entries.push({
            x,
            y: 0,
            w: cw,
            h: 0,
            depth: cell.depth,
            lines,
            size,
            bold: header || !!cell.paint?.bold,
            grid: !part.overlay,
            align: header ? 'center' : 'left',
            paint: header ? { background: '#e5ebf3' } : cell.paint,
          });
          x += cw;
          k += span;
        }
        return {
          entries,
          max,
          dy: max * (header ? (head * t.line) / 100 : line) + 7,
        };
      }
      const rows = part.headers.map((cells) => row(cells, true));
      const headerH = rows.reduce((a, b) => a + b.dy, 0);
      if (titleH + headerH + line + 8 > content)
        throw Error('表头超出纸张可用高度，请调整字号或页边距');
      function repeat() {
        heading();
        for (const [ri, r] of rows.entries()) {
          for (const entry of r.entries)
            add(n, {
              ...entry,
              y: cy,
              h: rows
                .slice(ri, ri + (entry.depth ?? 1))
                .reduce((s, item) => s + item.dy, 0),
            });
          cy += r.dy;
        }
      }
      const firstRow = part.rows.length
        ? row(part.rows[0]!, false).dy
        : line + 7;
      if (
        cy + titleH + headerH + Math.min(firstRow, content - titleH - headerH) >
        bottom
      )
        next();
      repeat();
      if (!part.rows.length) {
        add(n, {
          x: left,
          y: cy,
          w: room,
          h: line + 7,
          lines: ['暂无数据'],
          size: font,
        });
        cy += line + 7;
      }
      const breaks = new Set(part.breaks);
      for (let i = 0; i < part.rows.length; i++) {
        if (i && breaks.has(i)) {
          next();
          repeat();
        }
        const r = row(part.rows[i]!, false);
        const pair = part.totals?.[i + 1]
          ? row(part.rows[i + 1]!, false).dy
          : 0;
        const maxH = content - headerH - titleH;
        if (
          (cy + r.dy > bottom && cy > top + headerH + titleH + 0.01) ||
          (pair && r.dy + pair <= maxH && cy + r.dy + pair > bottom)
        ) {
          next();
          repeat();
        }
        let from = 0;
        while (from < r.max) {
          const take = Math.min(
            r.max - from,
            Math.floor((bottom - cy - 7 + 0.001) / line),
          );
          if (take < 1) throw Error('页面可用高度不足');
          const dy = take * line + 7;
          for (const entry of r.entries)
            add(n, {
              ...entry,
              y: cy,
              h: dy,
              lines: entry.lines!.slice(from, from + take),
              bold: entry.bold || !!part.totals?.[i],
            });
          cy += dy;
          from += take;
          if (from < r.max) {
            next();
            repeat();
          }
        }
      }
    }
    return { n, y: cy + 10 };
  }
  for (let i = 0; i < parts.length; ) {
    const group = [parts[i++]!];
    while (
      i < parts.length &&
      t.layout === 'ORIGINAL' &&
      parts[i]!.band === group[0]!.band &&
      !parts[i]!.breakBefore
    )
      group.push(parts[i++]!);
    const together =
      group.length > 1 &&
      group.every(
        (p) =>
          p.share * width >= 155 &&
          p.columns
            .filter((c) => c.repeat)
            .reduce((s, c) => s + c.width * 0.75, 0) +
            42 <
            p.share * width,
      );
    if (
      (group[0]!.breakBefore || t.layout === 'EACH') &&
      sheets[page]?.draw.some(
        (d) => d.grid || d.chart || (d.image && d.y !== top),
      )
    ) {
      page++;
      y = top;
    }
    if (together) {
      const results = group.map((part) =>
        place(
          part,
          margin + width * part.left,
          width * part.share - 5,
          page,
          y,
        ),
      );
      page = Math.max(...results.map((x) => x.n));
      y = Math.max(...results.filter((x) => x.n === page).map((x) => x.y));
    } else
      for (const part of group) {
        const end = place(part, margin, width, page, y);
        page = end.n;
        y = end.y;
      }
  }
  if (t.signatures) {
    const lines = wrap(
      t.signatures
        .split(/[,，、]/)
        .filter(Boolean)
        .map((s) => s + ' __________')
        .join('      '),
      width,
      10,
    );
    const dy = lines.length * 16 + 12;
    if (dy > content) throw Error('签字栏超出可用高度');
    if (y + dy > bottom) {
      page++;
      y = top;
    }
    add(page, { x: margin, y, w: width, h: dy, lines, size: 10 });
  }
  if (!sheets.length) throw Error('没有可打印内容');
  for (const [i, s] of sheets.entries()) {
    for (const [texts, yy] of [
      [headers, margin],
      [footers, bottom],
    ] as const) {
      texts.forEach((text, k) => {
        if (text)
          add(i, {
            x: margin + (k * width) / 3,
            y: yy,
            w: width / 3,
            h: height(texts),
            size: 8,
            lines: wrap(variable(text, i, sheets.length), width / 3 - 6, 8),
            align: k === 0 ? 'left' : k === 1 ? 'center' : 'right',
          });
      });
    }
    if (t.pageNumbers && t.footerRight)
      add(i, {
        x: margin,
        y: h - margin - 5,
        w: width,
        h: 10,
        size: 7,
        align: 'right',
        lines: [i + 1 + ' / ' + sheets.length],
      });
    if (t.watermark) {
      const mark = variable(t.watermark, i, sheets.length);
      if (!mark.trim() && t.forced) throw Error('强制水印所需的用户信息不可用');
      const size = Math.min(
        44,
        width / (Math.max(1, Array.from(mark).length) * 1.05),
      );
      if (size < 7) throw Error('水印过长，请缩短文字或调整纸张');
      add(i, {
        x: margin,
        y: s.h / 2 - size,
        w: width,
        h: size * 2,
        size,
        lines: [mark],
        opacity: t.opacity / 100,
        angle: t.angle,
        align: 'center',
        paint: { color: '#465568' },
      });
    }
  }
  return sheets;
}
