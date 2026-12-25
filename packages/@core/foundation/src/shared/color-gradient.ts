import { TinyColor } from './color';

// 颜色占比是相对数值，渲染时统一求和归一化。
export interface GradientColor {
  color: string;
  weight: number;
  transparency?: number;
}
export interface GradientPreset {
  name: string;
  colors: GradientColor[];
  angle: number;
  transparency: number;
}
// 所有消费者共享同一份输入边界与加权规则。
export function normalizedGradientColors(
  colors: GradientColor[],
): GradientColor[] {
  if (!Array.isArray(colors) || colors.length < 2 || colors.length > 32)
    return [];
  if (
    colors.some(
      (item) =>
        !item ||
        !/^#[\da-f]{6}$/i.test(item.color) ||
        !Number.isFinite(item.weight) ||
        item.weight <= 0 ||
        item.weight > 1000 ||
        (item.transparency !== undefined &&
          !Number.isFinite(item.transparency)),
    )
  )
    return [];
  return colors.map((item) => ({ ...item }));
}

// 每个颜色的宽度等于自身数值除以总和，相邻色带的中心平滑过渡。
export function gradientColorPositions(colors: GradientColor[]): number[] {
  const valid = normalizedGradientColors(colors);
  const total = valid.reduce((sum, item) => sum + item.weight, 0);
  let consumed = 0;
  return valid.map((item) => {
    const position = ((consumed + item.weight / 2) / total) * 100;
    consumed += item.weight;
    return Math.round(position * 10000) / 10000;
  });
}

export function colorGradientImage(
  value: Omit<GradientPreset, 'name'>,
): string {
  const colors = normalizedGradientColors(value.colors);
  if (
    !colors.length ||
    !Number.isFinite(value.angle) ||
    !Number.isFinite(value.transparency)
  )
    return '';
  const positions = gradientColorPositions(colors);
  const alpha = 1 - Math.min(100, Math.max(0, value.transparency)) / 100;
  const stops = colors.map((item, index) => {
    const colorAlpha =
      1 - Math.min(100, Math.max(0, item.transparency ?? 0)) / 100;
    return `${new TinyColor(item.color).setAlpha(alpha * colorAlpha).toRgbString()} ${positions[index]}%`;
  });
  // 两端延伸到边缘，避免占比被首尾裁切改变。
  const first = new TinyColor(colors[0]!.color)
    .setAlpha(
      alpha *
        (1 - Math.min(100, Math.max(0, colors[0]!.transparency ?? 0)) / 100),
    )
    .toRgbString();
  const last = new TinyColor(colors.at(-1)!.color)
    .setAlpha(
      alpha *
        (1 -
          Math.min(100, Math.max(0, colors.at(-1)!.transparency ?? 0)) / 100),
    )
    .toRgbString();
  return `linear-gradient(${Math.min(360, Math.max(0, value.angle))}deg, ${first} 0%, ${stops.join(', ')}, ${last} 100%)`;
}

// 无标识的初始列表随偏好保存，用户可添加、修改或全部删除。
export const DEFAULT_GRADIENT_PRESETS: GradientPreset[] = [
  {
    name: '蓝紫粉',
    colors: [
      { color: '#dbeafe', weight: 1 },
      { color: '#ddd6fe', weight: 1 },
      { color: '#fce7f3', weight: 1 },
    ],
    angle: 135,
    transparency: 0,
  },
  {
    name: '暖橙',
    colors: [
      { color: '#fef3c7', weight: 1 },
      { color: '#fecaca', weight: 1 },
    ],
    angle: 135,
    transparency: 0,
  },
  {
    name: '薄荷绿',
    colors: [
      { color: '#d1fae5', weight: 1 },
      { color: '#cffafe', weight: 1 },
    ],
    angle: 90,
    transparency: 0,
  },
  {
    name: '柔和灰白',
    colors: [
      { color: '#e2e8f0', weight: 1 },
      { color: '#ffffff', weight: 1 },
    ],
    angle: 180,
    transparency: 0,
  },
];

// 主题默认材质仅作只读预览，不接受资源地址、转义或可拼接声明。
export function safeGradientPreview(value?: string): string | undefined {
  if (
    !value ||
    value.length > 20000 ||
    /(?:url|image(?:-set)?|paint|cross-fade|element|expression|var)\s*\(|[\\;{}@'"]/i.test(
      value,
    )
  )
    return undefined;
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === '(') depth++;
    else if (char === ')' && --depth < 0) return undefined;
    else if (char === ',' && depth === 0) {
      parts.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  if (depth !== 0) return undefined;
  parts.push(value.slice(start).trim());
  for (const part of parts) {
    if (!/^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(part))
      return undefined;
    let nested = 0;
    for (let index = part.indexOf('('); index < part.length; index++) {
      if (part[index] === '(') nested++;
      else if (
        part[index] === ')' &&
        --nested === 0 &&
        part.slice(index + 1).trim()
      )
        return undefined;
    }
  }
  return value;
}
