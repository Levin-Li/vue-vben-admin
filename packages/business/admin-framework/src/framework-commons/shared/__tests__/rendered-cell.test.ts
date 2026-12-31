import { it, expect, vi } from 'vitest';
import { matchesRenderedCell } from '../rendered-cell';

it('插槽仅可核对唯一可见行的完全一致值，遮罩、敏感区和重复行均不匹配', () => {
  const root = document.createElement('section');
  root.innerHTML =
    '<table><tbody><tr data-row-key="a"><td data-crud-column="title"><i></i>海棠</td></tr></tbody></table>';
  document.body.append(root);
  try {
    const cell = root.querySelector('td')!;
    vi.spyOn(cell, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 20, 20),
    ] as unknown as DOMRectList);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({
      visibility: 'visible',
      display: 'block',
      opacity: '1',
    } as CSSStyleDeclaration);
    const check = () => matchesRenderedCell(root, 'a', 'title', '海棠');
    expect(check()).toBe(true);
    expect(matchesRenderedCell(root, 'b', 'title', '海棠')).toBe(false);
    cell.innerText = '***';
    expect(check()).toBe(false);
    cell.innerText = '海棠';
    cell.setAttribute('data-sensitive', 'true');
    expect(check()).toBe(false);
    cell.removeAttribute('data-sensitive');
    root.appendChild(root.querySelector('table')!.cloneNode(true));
    expect(check()).toBe(false);
  } finally {
    root.remove();
    vi.restoreAllMocks();
  }
});
