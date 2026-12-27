import { z } from 'zod';
import { AgentPlanError } from '../app/ai-agent/skills';
import type { PageOperation, OperationSurface } from './page-operations';

export type SettingsView = 'query' | 'create' | 'edit' | 'detail' | 'list';
export interface SettingsAgentContext {
  path: string;
  authorized: () => boolean;
  save: (payload: {
    config: import('./types').CrudPageDisplayConfig;
    displayBaseOverride?: Record<string, any>;
    displayDefaultOverride?: Record<string, any>;
    scope: Record<string, unknown>;
  }) => Promise<{ verified: boolean; message: string }>;
}
const text = z.string().max(300);
const resetText = text.nullable();
const flag = z.boolean().nullable();
const order = z.number().int().min(0).max(10000);
const keys = z.array(text).max(80);
const rule = z
  .object({
    dependsOn: z.object({ fieldKeys: keys }).strict().optional(),
    exclusiveWith: z.object({ fieldKeys: keys }).strict().optional(),
    expression: text.optional(),
  })
  .strict();
const visible = z
  .object({
    mode: z.enum(['always', 'hidden', 'script']),
    expression: text.optional(),
  })
  .strict();
const display = z
  .object({ mode: z.enum(['default', 'script']), expression: text.optional() })
  .strict();
const width = z
  .union([z.number().min(0).max(1000), z.literal('auto')])
  .nullable();
const lines = z.number().int().min(1).max(4);
const rows = z.union([z.number().int().min(1).max(10), z.literal('all')]);
const sharedColumn = {
  title: resetText.optional(),
  order: order.optional(),
  width: width.optional(),
  minWidth: z.number().min(0).max(1000).nullable().optional(),
  maxWidth: z.number().min(0).max(1000).nullable().optional(),
  overflowStrategy: z.enum(['ellipsis', 'wrap']).nullable().optional(),
  visibleRoleCodes: keys.optional(),
  visible: visible.optional(),
  valueDisplay: display.optional(),
};
// 补丁只接受界面已有属性，不能替换字段集合、键、任意回调或请求地址。
const schemas = {
  field: z
    .object({
      label: resetText.optional(),
      placeholder: resetText.optional(),
      rangeStartPlaceholder: resetText.optional(),
      rangeEndPlaceholder: resetText.optional(),
      emptyQueryLabel: resetText.optional(),
      order: order.optional(),
      layoutGroup: resetText.optional(),
      forceUpdate: flag.optional(),
      defaultValue: z.unknown().optional(),
      hidden: z.boolean().optional(),
      inputDisplay: z.enum(['default', 'inline-options']).optional(),
      visibleForPlatformUser: z.boolean().optional(),
      visibleRoleCodes: keys.optional(),
      titleVisibility: z.enum(['default', 'hidden', 'visible']).optional(),
      trimTextInput: z.boolean().optional(),
      emptyTextAsNull: z.boolean().optional(),
      visibility: rule.optional(),
    })
    .strict(),
  column: z
    .object({
      ...sharedColumn,
      taggingDisplay: z.enum(['default', 'on']).optional(),
      fixed: z.enum(['left', 'none', 'right']).nullable().optional(),
      sortable: flag.optional(),
      sortField: resetText.optional(),
      wrapLines: lines.optional(),
      visibleForPlatformUser: z.boolean().optional(),
    })
    .strict(),
  action: z.object(sharedColumn).strict(),
  group: z
    .object({
      title: resetText.optional(),
      order: order.optional(),
      showSubmitCheckbox: z.boolean().optional(),
      displayStyle: z.enum(['border', 'card', 'divider']).optional(),
      defaultExpanded: z.boolean().optional(),
      defaultExpandedRows: rows.optional(),
      visibleRoleCodes: keys.optional(),
      visibility: rule.optional(),
    })
    .strict(),
  query: z
    .object({
      autoSearch: z.boolean().optional(),
      trimTextInput: z.boolean().optional(),
      addAllOption: z.boolean().optional(),
      multiRowLayout: z.enum(['equal', 'natural']).optional(),
      defaultHideFieldTitle: z.boolean().optional(),
      collapsedRows: rows.optional(),
      defaultExpanded: z.boolean().optional(),
      unassignedExpandedRows: rows.optional(),
    })
    .strict(),
  create: z
    .object({
      modalMaxWidth: resetText.optional(),
      modalMaxHeight: resetText.optional(),
      initialMode: z
        .enum(['auto', 'brief', 'wizard', 'quick', 'normal'])
        .optional(),
      trimTextInput: z.boolean().optional(),
      emptyTextAsNull: z.boolean().optional(),
      unassignedExpandedRows: rows.optional(),
    })
    .strict(),
  edit: z
    .object({
      modalMaxWidth: resetText.optional(),
      modalMaxHeight: resetText.optional(),
      initialMode: z
        .enum(['auto', 'brief', 'wizard', 'quick', 'normal'])
        .optional(),
      autoForceUpdateField: z.boolean().optional(),
      trimTextInput: z.boolean().optional(),
      emptyTextAsNull: z.boolean().optional(),
      unassignedExpandedRows: rows.optional(),
    })
    .strict(),
  detail: z
    .object({
      modalMaxWidth: resetText.optional(),
      modalMaxHeight: resetText.optional(),
      showEmptyValues: z.boolean().optional(),
      unassignedExpandedRows: rows.optional(),
    })
    .strict(),
  list: z
    .object({
      taggingDisplay: z.enum(['default', 'off']).optional(),
      clickRowDetail: z.boolean().optional(),
      actionDisplay: z.enum(['auto', 'fixed']).optional(),
      visibleActionCount: order.optional(),
      defaultMinColumnWidth: z.number().min(0).max(1000).optional(),
      defaultMaxColumnWidth: z.number().min(0).max(1000).optional(),
      defaultOverflowStrategy: z.enum(['ellipsis', 'wrap']).optional(),
      defaultWrapLines: lines.optional(),
      showAllPageRows: z.boolean().optional(),
    })
    .strict(),
};
export type SettingsPatchKind = keyof typeof schemas;
export function parseSettingsPatch(
  kind: SettingsPatchKind,
  value = '',
): Record<string, unknown> {
  if (value.length > 500)
    throw new AgentPlanError('一次配置补丁最多500字符，请分步修改');
  let raw: unknown;
  try {
    raw = JSON.parse(value);
  } catch {
    throw new AgentPlanError('配置补丁必须是JSON对象');
  }
  const inspect = (item: unknown, depth = 0) => {
    if (depth > 8) throw new AgentPlanError('配置嵌套过深');
    if (!item || typeof item !== 'object') return;
    for (const [key, child] of Object.entries(item)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key))
        throw new AgentPlanError('配置含非法属性');
      inspect(child, depth + 1);
    }
  };
  inspect(raw);
  const result = schemas[kind].safeParse(raw);
  if (!result.success || !Object.keys(result.data).length)
    throw new AgentPlanError('配置属性或类型不合法，请按当前配置说明分步修改');
  // null 表示恢复继承；默认值的 null 仍按字段约束校验，不能变成“缺少补丁”。
  return Object.fromEntries(
    Object.entries(result.data).map(([key, item]) => [
      key,
      item === null && key !== 'defaultValue' ? undefined : item,
    ]),
  );
}

export const settingsGuide =
  '这里是页面展示配置草稿，不是业务数据表单。先切换视图并选择字段/分组，再修改；每步重新观察。展示提交可见可填，隐藏提交不可见仍提交，置灰提交普通字段可见不可编辑，接口必填的置灰提交也隐藏；必填不允许不提交，隐藏/置灰须合法默认值。forceUpdate三态为null跟随、true强制、false不强制，仅编辑有效。填写模式auto默认、brief简要、wizard分步、quick快捷、normal普通。尺寸用rem，列宽数字为rem。预览不持久化，上传须确认且核对回读；结果不明不可重试。';

export function settingsOperationSurface(options: {
  context: SettingsAgentContext;
  active: boolean;
  revision: string;
  summary: string;
  actions: PageOperation[];
}): OperationSurface | undefined {
  if (!options.active || !options.context.authorized()) return;
  return {
    path: options.context.path,
    title: '页面展示设置',
    purpose: 'page-display-settings',
    dialog: true,
    revision: options.revision,
    summary: settingsGuide + '\n' + options.summary,
    actions: options.actions,
  };
}
