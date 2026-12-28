import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dialog from '../page-display-save-as-dialog.vue';
import { requestClient } from '../../runtime';

vi.mock('../../runtime', () => ({ requestClient: { get: vi.fn(), post: vi.fn() } }));
const get = vi.mocked(requestClient.get);
const post = vi.mocked(requestClient.post);
let wrapper: ReturnType<typeof mount>;
let assign: ReturnType<typeof vi.fn>;

function button(text: string) {
  const item = [...document.querySelectorAll('button')].find((el) => el.textContent?.replaceAll(/\s/g, '') === text);
  if (!item) throw new Error(`找不到按钮：${text}`);
  return item;
}
async function input(label: string, value: string) {
  const el = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  await flushPromises();
}
async function open() {
  wrapper = mount(Dialog, { attachTo: document.body, props: {
    open: true, menuId: 'org-menu', code: '/clob/V1/Org',
    config: { version: 1, query: { autoSearch: false, fields: [] } },
  } });
  await flushPromises();
}

beforeEach(() => {
  vi.clearAllMocks();
  assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, assign });
  get.mockImplementation(async (url, options) => {
    if (url === '/Menu/retrieve') return (options?.params as any)?.id === 'group'
      ? { id: 'group', label: '组织管理' }
      : { id: 'org-menu', label: '组织机构', parentId: 'group', viewPath: 'org/index', requireAuthorizations: ['org:view'], opButtonList: ['edit'], displayBaseSettingId: 'old-base' };
    return { items: [] };
  });
  post.mockResolvedValue({ id: 'new-menu' });
});
afterEach(() => {
  wrapper?.unmount();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('另存为新页面', () => {
  it('默认只需名称，自动生成地址并展示同级菜单；保存完整草稿后清缓存导航', async () => {
    await open();
    expect(document.querySelector<HTMLInputElement>('input[aria-label="页面名称"]')?.value).toBe('组织机构（副本）');
    expect(document.body.textContent).toContain('组织管理');
    expect(document.querySelector('input[aria-label="路径短名"]')).toBeNull();
    button('保存并打开').click();
    await flushPromises();
    expect(post).toHaveBeenCalledTimes(1);
    const payload = post.mock.calls[0]![1];
    expect(payload).toMatchObject({ label: '组织机构（副本）', parentId: 'group', displaySettings: { query: { autoSearch: false } }, requireAuthorizations: ['org:view'], opButtonList: ['edit'] });
    expect(payload.path).toMatch(/^\/clob\/V1\/Org_page_[a-f0-9]{12}$/);
    expect(payload.name).toBe(payload.path.replaceAll('/', '_'));
    expect(payload).not.toHaveProperty('displayBaseSettingId');
    expect(payload).not.toHaveProperty('id');
    expect(get).toHaveBeenCalledWith('/Menu/clearCache');
    expect(assign).toHaveBeenCalledWith(payload.path);
  });

  it('允许修改短名并即时预览，重复路径不创建且保留输入', async () => {
    await open();
    button('修改页面地址').click();
    await flushPromises();
    await input('路径短名', 'lite');
    expect(document.querySelector('[data-test="save-as-path"]')?.textContent).toContain('/clob/V1/Org_lite');
    get.mockResolvedValueOnce({ items: [{ path: '/clob/V1/Org_lite' }] });
    button('保存并打开').click();
    await flushPromises();
    expect(post).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('页面地址已存在');
    expect(document.querySelector<HTMLInputElement>('input[aria-label="路径短名"]')?.value).toBe('lite');
  });

  it('校验名称与短名，创建失败保留输入和草稿', async () => {
    await open();
    await input('页面名称', ' ');
    button('保存并打开').click();
    await flushPromises();
    expect(document.body.textContent).toContain('请输入页面名称');
    await input('页面名称', '组织简版');
    button('修改页面地址').click();
    await flushPromises();
    await input('路径短名', '中文');
    button('保存并打开').click();
    await flushPromises();
    expect(document.body.textContent).toContain('路径短名只能使用');
    await input('路径短名', 'lite');
    post.mockRejectedValueOnce(new Error('没有创建权限'));
    button('保存并打开').click();
    await flushPromises();
    expect(document.body.textContent).toContain('没有创建权限');
    expect(document.querySelector<HTMLInputElement>('input[aria-label="页面名称"]')?.value).toBe('组织简版');
    expect(assign).not.toHaveBeenCalled();
  });

  it('创建成功但缓存失败只重试打开，连续点击不重复创建', async () => {
    await open();
    const original = get.getMockImplementation()!;
    let fail = true;
    get.mockImplementation(async (url, options) => {
      if (url === '/Menu/clearCache' && fail) throw new Error('缓存暂不可用');
      return original(url, options);
    });
    button('保存并打开').click();
    button('保存并打开').click();
    await flushPromises();
    expect(post).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain('页面已创建');
    fail = false;
    button('重试打开').click();
    await flushPromises();
    expect(post).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('取消不创建页面', async () => {
    await open();
    button('取消').click();
    expect(wrapper.emitted('update:open')).toEqual([[false]]);
    expect(post).not.toHaveBeenCalled();
  });
});
