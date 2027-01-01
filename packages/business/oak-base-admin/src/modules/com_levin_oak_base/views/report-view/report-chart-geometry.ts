// 输入均为所属文档的布局像素，不叠加宿主 zoom 或模拟器展示比例。
export function pieGeometry(
  width: number,
  height: number,
  root: number,
  label: number,
  count: number,
  hole: number,
) {
  const legend = Math.min(height * 0.28, 2.5 * root);
  const usable = Math.max(0, height - legend);
  const outside = Math.min(
    width * 0.25,
    Math.max(label, root * 2.8) + root * 1.5,
  );
  const short = Math.min(width, usable);
  const dense = count * root * 1.8 > usable * 2;
  const outer = Math.max(
    1,
    Math.min(short * (dense ? 0.34 : 0.39), width / 2 - outside, usable * 0.46),
  );
  return {
    outer,
    inner: (outer * hole) / 100,
    center: usable / 2,
    labelWidth: Math.max(root * 2, outside - root),
    legend,
  };
}

export function chartDensity(
  width: number,
  height: number,
  root: number,
  count: number,
  label: number,
  series: number,
) {
  const usable = Math.max(root * 2, width * 0.91 - root * 3.5);
  const slot = usable / Math.max(1, count);
  const capacity = Math.max(
    3,
    Math.floor(usable / Math.max(root * 1.4, root * 0.5 * series)),
  );
  const zoom = count > capacity;
  const visible = Math.min(capacity, count);
  const step = usable / Math.max(1, visible);
  const rotate =
    slot >= label + root * 0.6 || height < root * 10
      ? 0
      : step > root * 3
        ? 30
        : 45;
  const textWidth = Math.max(
    root * 1.5,
    Math.min(rotate ? height * 0.28 : step - root * 0.3, 10 * root),
  );
  return {
    zoom,
    visible,
    rotate,
    textWidth,
    interval: Math.max(
      0,
      Math.ceil(
        ((Math.min(label, textWidth) + root * 0.35) * (rotate ? 0.74 : 1)) /
          step,
      ) - 1,
    ),
    barWidth: Math.min(root * 3, (step * 0.68) / Math.max(1, series)),
    symbol: Math.max(root * 0.2, Math.min(root * 0.44, step * 0.25)),
  };
}

// 横条的容量由可用高度决定，名称占用的是宽度。优先让十行在普通卡片中完整可读，
// 长名称按实际宽度折行，额外行高计入缩放窗口，不能用跳过刻度的方式省空间。
export function horizontalGeometry(
  width: number,
  height: number,
  root: number,
  count: number,
  label: number,
  series: number,
  interactive: boolean,
) {
  const top = root * 1.9;
  const usable = Math.max(root, height - top - root * 1.9);
  const textWidth = Math.max(root, Math.min(width * 0.45, label + root * 0.6));
  const fontSize = Math.max(
    root * 0.64,
    Math.min(
      root * 0.75,
      usable / (Math.max(1, Math.min(10, count)) * 1.35),
      (root * 0.75 * textWidth) / Math.max(1, label + root * 0.5),
    ),
  );
  const lines = Math.max(
    1,
    Math.ceil((label * fontSize) / (root * 0.75 * textWidth)),
  );
  const row = Math.max(
    fontSize * 1.15 * lines + root * 0.12,
    series * root * 0.4,
  );
  const capacity = Math.max(1, Math.floor(usable / row));
  const visible = interactive ? Math.min(count, capacity) : count;
  const step = usable / Math.max(1, visible);
  const size = interactive
    ? fontSize
    : Math.min(fontSize, step / (lines * 1.2));
  return {
    top,
    visible,
    zoom: count > visible,
    barWidth: Math.min(root * 3, (step * 0.68) / Math.max(1, series)),
    axisLabel: {
      interval: 0,
      hideOverlap: false,
      rotate: 0,
      width: textWidth,
      fontSize: size,
      lineHeight: size * 1.15,
      overflow: 'breakAll' as const,
    },
  };
}

// 同一组内比较实际绘图值的绝对峰值。负值参与判断，空组和全零组无需独立量程。
export function separateComboAxes(
  series: (number | null)[][],
  isLine: (index: number) => boolean,
) {
  let bars = 0;
  let lines = 0;
  series.forEach((values, index) => {
    const peak = values.reduce<number>(
      (max, value) => Math.max(max, Math.abs(value ?? 0)),
      0,
    );
    if (isLine(index)) lines = Math.max(lines, peak);
    else bars = Math.max(bars, peak);
  });
  return (
    bars > 0 && lines > 0 && Math.max(bars, lines) / Math.min(bars, lines) >= 5
  );
}
