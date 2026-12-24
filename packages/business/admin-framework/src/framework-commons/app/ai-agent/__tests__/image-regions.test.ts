import { it, expect } from 'vitest';
import { imageRegions } from '../image-regions';
it('仅从位图识别颜色、几何及重排，忽略背景和噪点', () => {
  const data = new Uint8ClampedArray(160 * 80 * 4).fill(255);
  for (let y = 0; y < 80; y++)
    for (let x = 0; x < 160; x++) {
      if ((x - 36) ** 2 + (y - 35) ** 2 <= 400)
        data.set([30, 105, 224, 255], (y * 160 + x) * 4);
      if (x > 90 && x <= 130 && y >= 10 && y < 50)
        data.set([245, 145, 20, 255], (y * 160 + x) * 4);
    }
  data[0] = 0;
  const result = imageRegions(data, 160, 80);
  expect(result.map((r) => r.color + r.shape)).toEqual([
    '蓝色圆形',
    '橙色方形',
  ]);
  expect(result[0]?.x).toBeCloseTo(36 / 160, 2);
  expect(imageRegions(data, 161, 80)).toEqual([]);
});
