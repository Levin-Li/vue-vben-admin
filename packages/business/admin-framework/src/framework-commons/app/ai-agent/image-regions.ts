/** 在有界的局部位图上提取连通色块。坐标只在本机用于命中测试。 */
export interface Region {
  color: string;
  shape: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
function colorName(r: number, g: number, b: number) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    delta = hi - lo;
  if (hi < 42) return '黑色';
  if (delta < 28) return lo > 222 ? '白色' : '灰色';
  const h =
    ((hi === r
      ? (g - b) / delta
      : hi === g
        ? 2 + (b - r) / delta
        : 4 + (r - g) / delta) *
      60 +
      360) %
    360;
  return h < 15 || h >= 345
    ? '红色'
    : h < 45
      ? '橙色'
      : h < 70
        ? '黄色'
        : h < 162
          ? '绿色'
          : h < 197
            ? '青色'
            : h < 255
              ? '蓝色'
              : h < 292
                ? '紫色'
                : '粉色';
}
export function imageRegions(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
): Region[] {
  const n = w * h;
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    n > 512 * 512 ||
    pixels.length !== 4 * n
  )
    return [];
  const visited = new Uint8Array(n),
    queue = new Int32Array(n);
  const regions: Region[] = [];
  for (let i = 0; i < n; i++) {
    if (visited[i] || pixels[i * 4 + 3]! < 160) continue;
    const r = pixels[i * 4]!,
      g = pixels[i * 4 + 1]!,
      b = pixels[i * 4 + 2]!;
    let left = w,
      right = 0,
      top = h,
      bottom = 0,
      sx = 0,
      sy = 0,
      tail = 1;
    queue[0] = i;
    visited[i] = 1;
    function push(k: number) {
      if (
        visited[k] ||
        pixels[k * 4 + 3]! < 160 ||
        Math.abs(pixels[k * 4]! - r) > 32 ||
        Math.abs(pixels[k * 4 + 1]! - g) > 32 ||
        Math.abs(pixels[k * 4 + 2]! - b) > 32
      )
        return;
      queue[tail++] = k;
      visited[k] = 1;
    }
    for (let j = 0; j < tail; j++) {
      const k = queue[j]!,
        x = k % w,
        y = Math.floor(k / w);
      sx += x;
      sy += y;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x > 0) push(k - 1);
      if (x + 1 < w) push(k + 1);
      if (y > 0) push(k - w);
      if (y + 1 < h) push(k + w);
    }
    const width = right - left + 1,
      height = bottom - top + 1,
      area = width * height;
    if (
      tail < 64 ||
      width < 8 ||
      height < 8 ||
      area > n * 0.95 ||
      tail / area < 0.36
    )
      continue;
    const fill = tail / area,
      square = Math.abs(width - height) < 0.14 * Math.max(width, height);
    const shape =
      fill > 0.9
        ? square
          ? '方形'
          : '矩形'
        : fill > 0.69 && fill < 0.86
          ? square
            ? '圆形'
            : '椭圆形'
          : fill > 0.42 &&
              fill < 0.58 &&
              Math.abs(sy / tail - (top + bottom) / 2) > height * 0.09
            ? '三角形'
            : '不规则区域';
    // 中心为空时使用离质心最近的内部像素，避免落在相邻图形。
    let closest = Infinity,
      index = i;
    for (let j = 0; j < tail; j++) {
      const k = queue[j]!,
        dist =
          ((k % w) - sx / tail) ** 2 + (Math.floor(k / w) - sy / tail) ** 2;
      if (dist < closest) {
        closest = dist;
        index = k;
      }
    }
    regions.push({
      color: colorName(r, g, b),
      shape,
      x: ((index % w) + 0.5) / w,
      y: (Math.floor(index / w) + 0.5) / h,
      width: width / w,
      height: height / h,
    });
  }
  return regions
    .sort((a, b) => b.width * b.height - a.width * a.height)
    .slice(0, 24)
    .sort((a, b) => a.x - b.x);
}
