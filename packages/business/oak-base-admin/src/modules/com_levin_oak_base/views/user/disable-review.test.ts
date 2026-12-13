import { expect, it, vi } from 'vitest';

import { confirmDisableReview } from './disable-review';

it('只提醒停用账号，用户取消后不继续提交', async () => {
  const ask = vi.fn().mockResolvedValue(false);
  expect(await confirmDisableReview({ enable: true }, ask)).toBe(true);
  expect(await confirmDisableReview({ name: '员工' }, ask)).toBe(true);
  expect(ask).not.toHaveBeenCalled();
  expect(await confirmDisableReview({ enable: false }, ask)).toBe(false);
  expect(ask).toHaveBeenCalledOnce();
  ask.mockResolvedValue(true);
  expect(await confirmDisableReview({ enable: false }, ask)).toBe(true);
});
