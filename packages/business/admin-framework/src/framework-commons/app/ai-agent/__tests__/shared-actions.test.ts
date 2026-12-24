import { expect, it, vi } from 'vitest';
import {
  registerOperationSurface,
  operationSession,
} from '../../../shared/page-operations';

it('任意新业务动作从当前控件发现并执行，换记录、撤权、换账号、重复调用均不执行', async () => {
  const run = vi.fn();
  let version = 0,
    permitted = true,
    actor = '甲';
  const surface = () => ({
    path: '/sales',
    revision: String(version),
    title: '结算',
    actions: permitted
      ? [{ key: 'settle', label: '重新结算', target: '订单甲', run }]
      : [],
  });
  const off = registerOperationSurface(surface);
  const nav = () => ({
    path: '/sales',
    captureSessionGuard: () => {
      const previous = actor;
      return async () => {
        if (actor !== previous) throw Error('账号已变化');
      };
    },
  });
  const approve = vi.fn(async () => true);
  const session = operationSession(nav, approve);
  try {
    const inspect = () => session.inspect().actions[0]!.id;
    const old = inspect();
    version++;
    await expect(session.execute(old)).rejects.toThrow();
    const revoked = inspect();
    permitted = false;
    await expect(session.execute(revoked)).rejects.toThrow();
    expect(session.inspect().actions).toEqual([]);
    permitted = true;
    const stale = inspect();
    actor = '乙';
    await expect(session.execute(stale)).rejects.toThrow();
    expect(run).not.toHaveBeenCalled();
    const id = inspect();
    await session.execute(id);
    await expect(session.execute(id)).rejects.toThrow();
    expect(run).toHaveBeenCalledOnce();
  } finally {
    off();
  }
});
it('弹窗覆盖列表，确认中撤权或取消后不能执行，关闭弹窗后恢复列表', async () => {
  let dialog = true,
    allow = true;
  const run = vi.fn();
  const off = registerOperationSurface(() => ({
    path: '/a',
    title: '列表',
    revision: '1',
    actions: [{ key: 'a', label: '查看', run, readOnly: true }],
  }));
  const close = registerOperationSurface(() =>
    dialog
      ? {
          path: '/a',
          title: '复核',
          revision: '2',
          dialog: true,
          actions: allow ? [{ key: 'b', label: '通过', run }] : [],
        }
      : undefined,
  );
  try {
    const session = operationSession(
      () => ({ path: '/a', captureSessionGuard: () => async () => {} }),
      async () => {
        allow = false;
        return true;
      },
    );
    const view = session.inspect();
    expect(view.actions.map((x) => x.label)).toEqual(['通过']);
    await expect(session.execute(view.actions[0]!.id)).rejects.toThrow();
    expect(run).not.toHaveBeenCalled();
    dialog = false;
    await session.execute(session.inspect().actions[0]!.id);
    expect(run).toHaveBeenCalledOnce();
  } finally {
    off();
    close();
  }
});

it('取消后不触发事件，失效引用不复用，批量页面状态更新不重复提交', async () => {
  const run = vi.fn();
  const off = registerOperationSurface(() => ({
    path: '/orders',
    title: '批量',
    revision: 'A',
    actions: [{ key: 'send', label: '发送', run }],
  }));
  try {
    const session = operationSession(
      () => ({ path: '/orders', captureSessionGuard: () => async () => {} }),
      async () => false,
    );
    const stale = session.inspect().actions[0]!.id;
    const current = session.inspect().actions[0]!.id;
    await expect(session.execute(stale)).rejects.toThrow();
    await expect(session.execute(current)).resolves.toContain('取消');
    expect(run).not.toHaveBeenCalled();
  } finally {
    off();
  }
});

it('页面操作分页与典型 500 个动作投影耗时', () => {
  const off = registerOperationSurface(() => ({
    path: '/bench',
    title: '测量',
    revision: '1',
    actions: Array.from({ length: 500 }, (_, i) => ({
      key: String(i),
      label: '操作' + i,
      run: () => {},
    })),
  }));
  try {
    const session = operationSession(
      () => ({ path: '/bench', captureSessionGuard: () => async () => {} }),
      async () => false,
    );
    const ms = Array.from({ length: 200 }, () => {
      const start = performance.now();
      session.inspect();
      return performance.now() - start;
    }).sort((a, b) => a - b);
    console.info('500 个模拟操作，首批 32 项，投影 P95 毫秒', ms[189]);
    expect(session.inspect(480).actions).toHaveLength(20);
  } finally {
    off();
  }
});
