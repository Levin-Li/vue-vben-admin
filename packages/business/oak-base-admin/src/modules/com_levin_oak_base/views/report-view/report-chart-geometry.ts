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
