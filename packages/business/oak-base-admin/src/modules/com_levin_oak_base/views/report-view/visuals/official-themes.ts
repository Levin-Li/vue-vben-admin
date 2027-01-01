// Apache ECharts 6.0.0 visual/tokens 与 Apache Theme Builder。来源及许可见 THIRD-PARTY-LICENSES.txt。
// 静态数据与主题编辑器分离，打印线程和运行页均不依赖网络。
export const officialThemes = {
  default: {
    name: 'ECharts 默认',
    background: 'transparent',
    colors: [
      '#5070dd',
      '#b6d634',
      '#505372',
      '#ff994d',
      '#0ca8df',
      '#ffd10a',
      '#fb628b',
      '#785db0',
      '#3fbe95',
    ],
  },
  v5: {
    name: '经典 V5',
    background: 'transparent',
    colors: [
      '#5470c6',
      '#91cc75',
      '#fac858',
      '#ee6666',
      '#73c0de',
      '#3ba272',
      '#fc8452',
      '#9a60b4',
      '#ea7ccc',
    ],
  },
  vintage: {
    name: 'Vintage',
    background: '#fef8ef',
    colors: [
      '#d87c7c',
      '#919e8b',
      '#d7ab82',
      '#6e7074',
      '#61a0a8',
      '#efa18d',
      '#787464',
      '#cc7e63',
      '#724e58',
      '#4b565b',
    ],
  },
  dark: {
    name: 'Dark',
    background: '#333333',
    colors: [
      '#dd6b66',
      '#759aa0',
      '#e69d87',
      '#8dc1a9',
      '#ea7e53',
      '#eedd78',
      '#73a373',
      '#73b9bc',
      '#7289ab',
      '#91ca8c',
      '#f49f42',
    ],
  },
  westeros: {
    name: 'Westeros',
    background: 'transparent',
    colors: ['#516b91', '#59c4e6', '#edafda', '#93b7e3', '#a5e7f0', '#cbb0e3'],
  },
  essos: {
    name: 'Essos',
    background: '#f2eabf26',
    colors: ['#893448', '#d95850', '#eb8146', '#ffb248', '#f2d643', '#ebdba4'],
  },
  wonderland: {
    name: 'Wonderland',
    background: 'transparent',
    colors: ['#4ea397', '#22c3aa', '#7bd9a5', '#d0648a', '#f58db2', '#f2b3c9'],
  },
  walden: {
    name: 'Walden',
    background: 'transparent',
    colors: ['#3fb1e3', '#6be6c1', '#626c91', '#a0a7e6', '#c4ebad', '#96dee8'],
  },
  chalk: {
    name: 'Chalk',
    background: '#293441',
    colors: [
      '#fc97af',
      '#87f7cf',
      '#f7f494',
      '#72ccff',
      '#f7c5a0',
      '#d4a4eb',
      '#d2f5a6',
      '#76f2f2',
    ],
  },
  infographic: {
    name: 'Infographic',
    background: 'transparent',
    colors: [
      '#C1232B',
      '#27727B',
      '#FCCE10',
      '#E87C25',
      '#B5C334',
      '#FE8463',
      '#9BCA63',
      '#FAD860',
      '#F3A43B',
      '#60C0DD',
      '#D7504B',
      '#C6E579',
      '#F4E001',
      '#F0805A',
      '#26C0C0',
    ],
  },
  macarons: {
    name: 'Macarons',
    background: 'transparent',
    colors: [
      '#2ec7c9',
      '#b6a2de',
      '#5ab1ef',
      '#ffb980',
      '#d87a80',
      '#8d98b3',
      '#e5cf0d',
      '#97b552',
      '#95706d',
      '#dc69aa',
      '#07a2a4',
      '#9a7fd1',
      '#588dd5',
      '#f5994e',
      '#c05050',
      '#59678c',
      '#c9ab00',
      '#7eb00a',
      '#6f5553',
      '#c14089',
    ],
  },
  roma: {
    name: 'Roma',
    background: 'transparent',
    colors: [
      '#E01F54',
      '#001852',
      '#f5e8c8',
      '#b8d2c7',
      '#c6b38e',
      '#a4d8c2',
      '#f3d999',
      '#d3758f',
      '#dcc392',
      '#2e4783',
      '#82b6e9',
      '#ff6347',
      '#a092f1',
      '#0a915d',
      '#eaf889',
      '#6699FF',
      '#ff6666',
      '#3cb371',
      '#d5b158',
      '#38b6b6',
    ],
  },
  shine: {
    name: 'Shine',
    background: 'transparent',
    colors: [
      '#c12e34',
      '#e6b600',
      '#0098d9',
      '#2b821d',
      '#005eaa',
      '#339ca8',
      '#cda819',
      '#32a487',
    ],
  },
  'purple-passion': {
    name: 'Purple Passion',
    background: '#5b5c6e',
    colors: ['#8a7ca8', '#e098c7', '#8fd3e8', '#71669e', '#cc70af', '#7cb4cc'],
  },
} as const;

export const shapeControls = {
  bar: ['柱宽', 1, 100, 26, 'px'],
  line: ['线宽', 1, 8, 2, 'px'],
  pie: ['空心比例', 0, 80, 60, '%'],
  scatter: ['散点大小', 2, 48, 10, 'px'],
  radar: ['填充不透明度', 0, 85, 12, '%'],
  funnel: ['分段间距', 0, 16, 3, 'px'],
  treemap: ['区块间距', 0, 14, 3, 'px'],
  sunburst: ['空心比例', 0, 55, 15, '%'],
  graph: ['节点大小', 12, 52, 22, 'px'],
  boxplot: ['线宽', 1, 6, 2, 'px'],
  gauge: ['进度条宽度', 4, 26, 12, 'px'],
  sankey: ['节点宽度', 5, 28, 12, 'px'],
} as const;
export type SeriesKind = keyof typeof shapeControls;
export type Preset = keyof typeof officialThemes;
export interface ChartTheme {
  preset: Preset;
  name?: string;
  colors?: string[];
  text?: string;
  background?: string;
  legend?: 'top' | 'bottom' | 'none';
  settings?: Partial<Record<SeriesKind, { size?: number; labels?: boolean }>>;
}
export const defaultTheme: ChartTheme = { preset: 'default' };
export const presetKeys = Object.keys(officialThemes) as Preset[];
const hex = (value: unknown) =>
  typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const record = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);
export function validChartTheme(x: unknown): x is ChartTheme {
  if (
    !record(x) ||
    typeof x.preset !== 'string' ||
    !Object.hasOwn(officialThemes, x.preset)
  )
    return false;
  return Object.entries(x).every(([key, value]) => {
    switch (key) {
      case 'preset':
        return true;
      case 'name':
        return (
          typeof value === 'string' &&
          !!value.trim() &&
          value.length <= 24 &&
          !/[<>\u0000-\u001f\u007f-\u009f]/u.test(value)
        );
      case 'background':
        return value === 'transparent' || hex(value);
      case 'text':
        return hex(value);
      case 'legend':
        return value === 'top' || value === 'bottom' || value === 'none';
      case 'colors':
        return (
          Array.isArray(value) &&
          value.length >= 2 &&
          value.length <= 20 &&
          value.every(hex)
        );
      case 'settings':
        return (
          record(value) &&
          Object.entries(value).every(([kind, item]) => {
            if (!Object.hasOwn(shapeControls, kind) || !record(item))
              return false;
            const [, min, max] = shapeControls[kind as SeriesKind];
            return Object.entries(item).every(([k, v]) =>
              k === 'labels'
                ? typeof v === 'boolean'
                : k === 'size' &&
                  typeof v === 'number' &&
                  Number.isInteger(v) &&
                  v >= min &&
                  v <= max,
            );
          })
        );
      default:
        return false;
    }
  });
}
export function themeColors(theme: ChartTheme) {
  return theme.colors ?? officialThemes[theme.preset].colors;
}
export function themeBackground(theme?: ChartTheme) {
  const value =
    theme?.background ?? (theme && officialThemes[theme.preset].background);
  return value === 'transparent' ? '#00000000' : value;
}
// 不向 ECharts 或浏览器透传任意输入，只有允许的样式数据能进入渲染器。
export function chartInk(theme: ChartTheme, background?: string) {
  if (theme.text) return theme.text;
  const color = background ?? themeBackground(theme);
  if (!color || !hex(color)) return undefined;
  const [r, g, b] = [1, 3, 5].map((i) =>
    Number.parseInt(color.slice(i, i + 2), 16),
  );
  return r! * 0.299 + g! * 0.587 + b! * 0.114 < 145 ? '#eef2fa' : '#333844';
}
