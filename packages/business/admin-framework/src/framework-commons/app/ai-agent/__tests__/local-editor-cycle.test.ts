import { afterEach, expect, it } from 'vitest';
import { taskJournal } from '../action-task';
import {
  localEditorCycle,
  captureEditorOpen,
  vLocalEditor,
} from '../../../shared/ui-semantics';

afterEach(() => {
  document.body.replaceChildren();
  sessionStorage.clear();
});
it('受控本地编辑只有关闭后且结果可核对才可重开，未知操作不解锁', () => {
  const el = document.createElement('button');
  el.type = 'button';
  document.body.append(el);
  const state = { value: 1 };
  const cycle = localEditorCycle(() => state);
  (vLocalEditor as any).mounted(el, { value: cycle });
  const j = taskJournal();
  const open = () => {
    j.begin('same', el);
    const proof = captureEditorOpen(el);
    cycle.open();
    state.value++;
    const restored = proof?.();
    j.finish(undefined, restored && { signature: 'same', restored });
  };
  open();
  expect(() => j.check('same', el)).toThrow();
  state.value--;
  cycle.close(false);
  expect(() => j.check('same', document.createElement('button'))).toThrow();
  open();
  cycle.close(true);
  open();
  cycle.close(false);
  expect(() => j.check('same', el)).toThrow();
  j.begin('persisted');
  j.finish();
  expect(() => j.check('persisted', el)).toThrow();
  j.begin('unknown');
  j.unknown();
  expect(() => j.check('unknown', el)).toThrow();
});

it('编辑器可读初始化不等于业务提交，失败、未知方法或写入不获得恢复资格', async () => {
  const { observeReceipts } = await import('../mission');
  const { emitApiRequestEvent } = await import('../../api/request-events');
  const session = observeReceipts(() => ({ path: '/demo' }));
  try {
    const send = (method: string) =>
      emitApiRequestEvent({
        config: { method, url: '/sample' },
        response: { status: 200 },
        data: {},
      });
    send('get');
    expect(session.read().nonReadEvent).toBeFalsy();
    send('POST');
    send('get');
    expect(session.read().nonReadEvent).toBe(true);
  } finally {
    session.close();
  }
});

it('条件渲染重建入口后只认原编辑会话，不接受同名替代或已切换的对象', () => {
  let owner = { value: 1 };
  const editor = localEditorCycle(() => owner);
  const button = () => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = '相同标题';
    document.body.append(el);
    return el;
  };
  const old = button(),
    next = button();
  (vLocalEditor as any).mounted(old, { value: editor });
  const captured = captureEditorOpen(old)!;
  editor.open();
  owner.value++;
  (vLocalEditor as any).unmounted(old);
  old.remove();
  const restored = captured()!;
  owner.value--;
  editor.close(false);
  expect(restored(next)).toBe(false);
  (vLocalEditor as any).mounted(next, { value: localEditorCycle(() => owner) });
  expect(restored(next)).toBe(false);
  (vLocalEditor as any).mounted(next, { value: editor });
  expect(restored(next)).toBe(true);
  owner = { value: 1 };
  expect(restored(next)).toBe(false);
});

it('本地关闭回执不能改变其他已派发写入的签名', () => {
  const j = taskJournal();
  j.begin('saved');
  j.finish();
  j.begin('edit');
  j.finish('saved', { signature: 'saved', restored: () => true });
  expect(() => j.check('saved')).toThrow();
  expect(() => j.check('edit')).toThrow();
});
