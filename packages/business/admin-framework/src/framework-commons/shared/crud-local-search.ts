import { matchesPinyinFuzzySearch } from './pinyin-fuzzy-search';

export function filterCrudLocalSelectOption(
  input: string,
  option?: { label?: unknown; value?: unknown; enumFullLabel?: unknown },
) {
  const label = String(option?.label ?? '');
  const value = String(option?.value ?? '');

  // 选项值只作既有兜底；显示文本始终参与匹配。
  return (
    matchesPinyinFuzzySearch(input, label) ||
    (!!option?.enumFullLabel && matchesPinyinFuzzySearch(input, String(option.enumFullLabel))) ||
    value.toLowerCase().includes(input.trim().toLowerCase())
  );
}

/** 级联候选的每一级分别匹配，保留完整候选路径。 */
export function filterCrudLocalCascaderOption(input: string, path: Array<{ label?: unknown; value?: unknown }>) {
  return path.some(option => filterCrudLocalSelectOption(input, option));
}
