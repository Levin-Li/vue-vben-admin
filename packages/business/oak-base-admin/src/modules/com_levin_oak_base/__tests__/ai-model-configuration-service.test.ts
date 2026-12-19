import { beforeEach, expect, it, vi } from 'vitest';

import { aiModelConfigurationService } from '../api/ai-model-configuration-service';

const post = vi.hoisted(() => vi.fn());
vi.mock('../api/_module', () => ({ oakBasePost: post }));
beforeEach(() => post.mockReset());
it('仅使用本人加密接口，不发送身份或范围', async () => {
  post.mockResolvedValue({ settings: [], version: 3 });
  await aiModelConfigurationService.list();
  await aiModelConfigurationService.remove('web-1', 3);
  expect(post).toHaveBeenCalledWith(
    '/UserPersonalSetting/webAgentConfig',
    { operation: 'list' },
    expect.objectContaining({ __sensitiveResponse: true }),
  );
  expect(post).toHaveBeenLastCalledWith(
    '/UserPersonalSetting/webAgentConfig',
    { operation: 'delete', configId: 'web-1', expectedVersion: 3 },
    expect.objectContaining({ __sensitiveResponse: true }),
  );
});
