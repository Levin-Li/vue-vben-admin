import { afterEach, expect, it, vi } from 'vitest';
import { fieldDisplay, formElements, pageWindow } from '../crud/page-state';
import { pageMetadata, registerPage, type Navigation } from '../page';
import { initializeAgentSensitiveFields } from '../../../shared/agent-field-policy';
import {
  bindFieldHints,
  ordinaryDisplay,
  restrictedField,
} from '../../../shared/control-state';

afterEach(() => {
  document.body.replaceChildren();
  initializeAgentSensitiveFields([]);
  vi.restoreAllMocks();
});

it('不把枚举原值当作标签，不猜选项，不投影敏感字段、主键、复杂对象和凭据', () => {
  const field = { key: 'channel', label: '通道', type: 'select' as const };
  const options = [{ value: 'internal', label: '外部' }];
  expect(fieldDisplay(field, 'internal', options)).toBe('外部');
  expect(fieldDisplay(field, 'internal')).toBeUndefined();
  expect(
    fieldDisplay(field, 'internal', [...options, ...options]),
  ).toBeUndefined();
  expect(
    fieldDisplay(field, 'internal', [
      { value: 'internal', label: 'secret-key' },
    ]),
  ).toBeUndefined();
  expect(fieldDisplay({ key: 'limit', label: '限额' }, 0)).toBe(0);
  expect(fieldDisplay({ key: 'active', label: '启用' }, false)).toBe(false);
  expect(fieldDisplay({ key: 'keyId', label: '序号' }, 'xxx')).toBeUndefined();
  expect(
    fieldDisplay({ key: 'item', label: '项目' }, { x: 2 }),
  ).toBeUndefined();
  initializeAgentSensitiveFields(['chan*']);
  expect(fieldDisplay(field, 'internal', options)).toBeUndefined();
});

it('仅当前前景的唯一字段容器可用于回读，重名、隐藏及口令不能混入', () => {
  document.body.innerHTML =
    '<div role="dialog"><form><div data-crud-form-field="size"></div><div data-crud-form-field="dup"></div><div data-crud-form-field="dup"></div><div data-crud-form-field="old" hidden></div><div data-crud-form-field="x"><input type=password></div></form></div><main></main>';
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    visibility: 'visible',
    display: 'block',
    opacity: '1',
  } as CSSStyleDeclaration);
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([
    new DOMRect(),
  ] as unknown as DOMRectList);
  const form = document.querySelector('form')!;
  expect(formElements(form, document.querySelector('main')!)).toBeUndefined();
  const boxes = formElements(form, form.parentElement!);
  expect(boxes?.get('size')).toBeTruthy();
  for (const key of ['dup', 'old', 'x'])
    expect(boxes?.get(key)).toBeUndefined();
});

it('按需分段，不在撤权、离开页面或同路径多实例时读取组件', () => {
  const fields = Array.from({ length: 33 }, (_, i) => ({
    key: 'k' + i,
    label: '颜色' + i,
  }));
  const read = vi.fn((_root: HTMLElement, offset: number) =>
    pageWindow('edit', fields, offset),
  );
  const nav: Navigation = {
    path: '/f',
    menus: [{ name: '目录', path: '/f' }],
    open: vi.fn(),
    captureSessionGuard: () => async () => {},
  };
  const reg = () =>
    registerPage('/f', '/sample', {
      metadata: read,
      active: () => true,
      context: vi.fn(),
      act: vi.fn(),
    });
  const clear = reg();
  try {
    const a = pageMetadata(nav, document.body, 0)!;
    const b = pageMetadata(nav, document.body, a.next!)!;
    const c = pageMetadata(nav, document.body, b.next!)!;
    expect([...a.fields, ...b.fields, ...c.fields]).toEqual(fields);
    expect(c.next).toBeUndefined();
    const remove = reg();
    try {
      expect(pageMetadata(nav, document.body, 0)).toBeUndefined();
    } finally {
      remove();
    }
    nav.menus = [];
    expect(pageMetadata(nav, document.body, 0)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(3);
  } finally {
    clear();
  }
});

it('编译关联随容器更新，DOM 缺少字段名也不能回退读取受保护内容', () => {
  const owner = document.createElement('div');
  owner.innerHTML = '<section><input value="明文"></section>';
  document.body.append(owner);
  const input = owner.querySelector('input')!;
  bindFieldHints(owner, { fieldKey: 'password', fieldLabel: '备用项' });
  expect(restrictedField(input, '备用项')).toBe(true);
  expect(ordinaryDisplay(input, '备用项')).toBeUndefined();
  bindFieldHints(owner, { fieldKey: 'color' });
  expect(ordinaryDisplay(input, '颜色')).toBe('明文');
  bindFieldHints(owner);
  input.setAttribute('data-sensitive', 'true');
  expect(ordinaryDisplay(input, '颜色')).toBeUndefined();
});

it('候选重名、禁用和确认期间变化均不进入原处理函数', async () => {
  const { registerOperationSurface, operationSession } =
    await import('../../../shared/page-operations');
  let labels = ['铅灰', '苍蓝', '苍蓝'];
  const run = vi.fn();
  const stop = registerOperationSurface(() => ({
    path: '/colors',
    title: '色卡',
    revision: 'test',
    dialog: true,
    actions: [
      {
        key: 'shade',
        label: '色号',
        kind: '选择',
        accepts: (value) => labels.filter((x) => x === value).length === 1,
        run,
      },
    ],
  }));
  const approve = vi.fn(async () => {
    labels = [];
    return true;
  });
  const session = operationSession(
    () => ({ path: '/colors', captureSessionGuard: () => async () => {} }),
    approve,
  );
  try {
    for (const value of ['苍蓝', '未知', '铅灰']) {
      const [item] = session.inspect().actions;
      await expect(session.execute(item!.id, value)).rejects.toThrow();
    }
    expect(approve).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it('跨包装层合并字段关联，外层敏感规则不被内部模型名覆盖', async () => {
  const { fieldHints } = await import('../../../shared/control-state');
  const owner = document.createElement('div');
  owner.innerHTML = '<div><input value="内部值"></div>';
  document.body.append(owner);
  const input = owner.querySelector('input')!;
  bindFieldHints(owner, {
    fieldKey: 'credential',
    fieldLabel: '备用项',
    required: true,
  });
  bindFieldHints(input, { fieldKey: 'draft' });
  expect(fieldHints(input)).toMatchObject({
    required: true,
    fieldLabel: '备用项',
  });
  expect(ordinaryDisplay(input, '备用项')).toBeUndefined();
});
