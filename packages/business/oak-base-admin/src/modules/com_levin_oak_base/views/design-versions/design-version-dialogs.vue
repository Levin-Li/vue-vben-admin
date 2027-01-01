<script lang="ts" setup>
import type { DesignVersion, VersionActions } from './index';

import {
  computed,
  onBeforeUnmount,
  onDeactivated,
  ref,
  shallowRef,
  useId,
} from 'vue';

import { notifyApiErrorOnce } from '@levin/admin-framework/framework-commons/app/api';
import { Button, Empty, Modal, Tag, Textarea } from 'ant-design-vue';

import { formatVersionLabel } from './version-time';

// 选版返回已确认的正式版本，提审只返回变更说明。业务页面负责取数、授权与提交。
type VersionList = readonly DesignVersion[];
type Preview = Pick<VersionActions, 'preview'>;
type Submit = (note: string) => Promise<void>;
type Dialog =
  | {
      actions: VersionActions;
      kind: 'base' | 'history' | 'online';
      labels: Map<number, string>;
      resolve?: (row?: DesignVersion) => void;
      rows: VersionList;
    }
  | {
      initial: string;
      kind: 'note';
      resolve: (note?: string) => void;
      submit?: Submit;
      title: string;
    };

const dialog = shallowRef<Dialog>();
const selected = ref<number>();
const note = ref('');
const busy = ref(false);
const rollbackTarget = shallowRef<DesignVersion>();
const discarding = ref(false);
const groupId = useId();

// 强制关闭用于身份变化或离开页面。所有待选操作均以取消结束。
function close() {
  dialog.value?.resolve?.();
  reset();
}

function reset() {
  dialog.value = undefined;
  selected.value = undefined;
  rollbackTarget.value = undefined;
  discarding.value = false;
  busy.value = false;
  note.value = '';
}

function cancel() {
  if (busy.value || rollbackTarget.value || discarding.value) return;
  if (dialog.value?.kind === 'note' && dialog.value.initial !== note.value) {
    discarding.value = true;
    return;
  }
  close();
}

onDeactivated(close);
onBeforeUnmount(close);

// 正式版本号单调递增。基于全部已审核版本设计，上线时才排除当前版本。
function ordered(versions: VersionList) {
  return versions.toSorted((a, b) => b.revision - a.revision);
}

// 上线候选会过滤当前版本；提前保留完整版本标签，以便准确标明候选的基础版本。
function versionLabels(versions: VersionList) {
  return new Map(
    versions.map((row) => [
      row.revision,
      formatVersionLabel(row.revision, row.recordedAt),
    ]),
  );
}

function history(versions: VersionList, actions: VersionActions = {}) {
  close();
  dialog.value = {
    kind: 'history',
    rows: ordered(versions),
    labels: versionLabels(versions),
    actions,
  };
}

async function pick(
  kind: 'base' | 'online',
  versions: VersionList,
  actions: Preview = {},
) {
  close();
  const rows = ordered(versions).filter(
    (row) => kind === 'base' || !row.online,
  );
  if (rows.length === 0 || (kind === 'online' && rows.length === 1))
    return rows[0];
  selected.value = rows[0]?.revision;
  return new Promise<DesignVersion | undefined>((resolve) => {
    dialog.value = {
      kind,
      rows,
      actions,
      labels: versionLabels(versions),
      resolve,
    };
  });
}

function changeNote(
  initialNote?: null | string,
  title = '提交审核',
  submit?: Submit,
) {
  close();
  note.value = initialNote ?? '';
  return new Promise<string | undefined>((resolve) => {
    dialog.value = {
      kind: 'note',
      title,
      initial: note.value,
      submit,
      resolve,
    };
  });
}

defineExpose({
  changeNote,
  close,
  history,
  isOpen: () => !!dialog.value,
  pickBase: (rows: VersionList, actions?: Preview) =>
    pick('base', rows, actions),
  pickOnline: (rows: VersionList, actions?: Preview) =>
    pick('online', rows, actions),
});

// 同一窗口只执行一个动作。已关闭窗口的迟到响应不得影响新窗口。
async function run(action: () => Promise<void> | void, done?: () => void) {
  const active = dialog.value;
  if (!active || busy.value) return;
  busy.value = true;
  try {
    await action();
    if (dialog.value === active) done?.();
  } catch (error) {
    if (dialog.value === active) notifyApiErrorOnce(error);
  } finally {
    if (dialog.value === active) busy.value = false;
  }
}

// 历史回滚仅对非线上版本开放，确认后交给页面按当前授权和并发条件切换。
const list = computed(() =>
  dialog.value?.kind === 'note' ? undefined : dialog.value,
);
const online = computed(() => list.value?.rows.find((row) => row.online));
function preview(row: DesignVersion) {
  const show = list.value?.actions.preview;
  if (show) void run(() => show(row));
}

function rollback() {
  const target = rollbackTarget.value;
  const apply = list.value?.actions.rollback;
  if (!apply || !target || target.online || list.value?.kind !== 'history')
    return;
  void run(() => apply(target), close);
}

// 提审按两端统一的说明长度校验，只有成功才清除输入。
const maxLength = 512;
const invalidNote = computed(
  () => !note.value.trim() || note.value.length > maxLength,
);

function confirm() {
  const active = dialog.value;
  if (!active || busy.value || discarding.value || rollbackTarget.value) return;
  if (active.kind === 'note') {
    if (invalidNote.value) return;
    const value = note.value.trim();
    void run(
      () => active.submit?.(value),
      () => {
        active.resolve(value);
        reset();
      },
    );
    return;
  }
  const row = active.rows.find((item) => item.revision === selected.value);
  if (row) {
    active.resolve?.(row);
    reset();
  }
}

// 统一展示审批时分配的版本号和审核时间，切换时仍传递原始编号。
function showBase(row: DesignVersion) {
  return (
    list.value?.kind === 'history' || !!row.baseVersion || !!row.baseVersionAt
  );
}

function baseLabel(row: DesignVersion) {
  if (row.baseVersionAt)
    return formatVersionLabel(row.baseVersion, row.baseVersionAt);
  if (!row.baseVersion) return '无';
  return (
    list.value?.labels.get(row.baseVersion) ??
    formatVersionLabel(row.baseVersion)
  );
}

const rollbackQuestion = computed(() => {
  const target = formatVersionLabel(
    rollbackTarget.value?.revision,
    rollbackTarget.value?.recordedAt,
  );
  return online.value
    ? `确认将线上版本从 ${formatVersionLabel(online.value.revision, online.value.recordedAt)} 切换到 ${target}？`
    : `当前未上线，确认切换到 ${target}？`;
});

const titles = {
  base: '选择基础版本',
  history: '历史版本',
  online: '发布上线',
};
</script>

<template>
  <!-- 同一版本行用于历史查看和选版，预览按钮位于单选标签外。 -->
  <Modal
    :open="!!dialog"
    destroy-on-close
    centered
    :title="dialog?.kind === 'note' ? dialog.title : list && titles[list.kind]"
    :width="dialog?.kind === 'note' ? '32rem' : '48rem'"
    :mask-closable="false"
    :closable="!busy"
    :keyboard="!busy"
    @cancel="cancel"
  >
    <template v-if="list">
      <Empty v-if="list.rows.length === 0" description="暂无已审核版本" />
      <div
        v-else
        class="versions"
        :role="list.kind === 'history' ? 'list' : 'radiogroup'"
        :aria-label="titles[list.kind]"
      >
        <div
          v-for="row in list.rows"
          :key="row.revision"
          class="version"
          :class="{ selected: row.revision === selected }"
          :role="list.kind === 'history' ? 'listitem' : undefined"
        >
          <component
            :is="list.kind === 'history' ? 'div' : 'label'"
            class="details"
          >
            <input
              v-if="list.kind !== 'history'"
              :checked="selected === row.revision"
              type="radio"
              :name="groupId"
              @change="selected = row.revision"
              :disabled="busy"
            />
            <span class="summary">
              <span class="heading">
                <strong>{{ list.labels.get(row.revision) }}</strong>
                <Tag v-if="row.online" color="success">当前线上</Tag>
                <Tag v-if="row.latest && !row.online">最新审核</Tag>
              </span>
              <span
                v-if="list.kind === 'history' || row.changeDescription"
                class="description"
              >
                <span class="metadata">变更说明</span>
                <span>{{ row.changeDescription || '—' }}</span>
              </span>
              <span
                v-if="list.kind === 'history' || row.reviewDescription"
                class="description"
              >
                <span class="metadata">审核描述</span>
                <span>{{ row.reviewDescription || '—' }}</span>
              </span>
              <span
                v-if="showBase(row) || row.operator"
                class="metadata heading"
              >
                <span v-if="list.kind === 'history' || row.operator">
                  审核人 {{ row.operator || '—' }}
                </span>
                <span v-if="showBase(row)">
                  基础版本 {{ baseLabel(row) }}
                </span>
              </span>
            </span>
          </component>
          <div
            v-if="list.actions.preview || list.actions.rollback"
            class="actions"
          >
            <Button
              v-if="list.actions.preview"
              type="link"
              size="small"
              :aria-label="`预览 ${list.labels.get(row.revision)}`"
              :disabled="busy"
              @click="preview(row)"
            >
              预览
            </Button>
            <Button
              v-if="list.kind === 'history' && list.actions.rollback"
              type="link"
              size="small"
              :aria-label="`回滚到此版本 ${list.labels.get(row.revision)}`"
              :disabled="busy || row.online"
              @click="rollbackTarget = row"
            >
              回滚到此版本
            </Button>
          </div>
        </div>
      </div>
    </template>

    <!-- 多行输入允许换行，空白、超长说明均不能提交。 -->
    <template v-else-if="dialog?.kind === 'note'">
      <label :for="groupId" class="note-label">变更说明（必填）</label>
      <Textarea
        :id="groupId"
        v-model:value="note"
        :rows="4"
        :maxlength="maxLength"
        :disabled="busy"
        aria-required="true"
        placeholder="请简述本次修改"
        show-count
      />
      <div v-if="note.length > maxLength" class="text-destructive" role="alert">
        变更说明不能超过 {{ maxLength }} 个字符
      </div>
    </template>
    <template v-if="dialog" #footer>
      <Button :disabled="busy" @click="cancel">
        {{ dialog.kind === 'history' ? '关闭' : '取消' }}
      </Button>
      <Button
        v-if="dialog.kind !== 'history'"
        type="primary"
        :loading="busy && dialog.kind === 'note'"
        :disabled="busy || (dialog.kind === 'note' && invalidNote)"
        @click="confirm"
      >
        {{
          dialog.kind === 'note'
            ? dialog.title
            : dialog.kind === 'base'
              ? '开始设计'
              : '发布上线'
        }}
      </Button>
    </template>
  </Modal>

  <!-- 独立二次确认保留原窗口与滚动位置，取消不触发写入。 -->
  <Modal
    :open="!!rollbackTarget"
    destroy-on-close
    centered
    title="回滚到此版本"
    ok-text="确认回滚"
    cancel-text="取消"
    :mask-closable="false"
    :confirm-loading="busy"
    :closable="!busy"
    :cancel-button-props="{ disabled: busy }"
    @ok="rollback"
    @cancel="!busy && (rollbackTarget = undefined)"
  >
    <strong>{{ rollbackQuestion }}</strong>
    <div>切换后立即生效，当前草稿不会被覆盖。</div>
  </Modal>
  <Modal
    :open="discarding"
    destroy-on-close
    centered
    title="放弃修改？"
    ok-text="放弃修改"
    cancel-text="继续填写"
    :mask-closable="false"
    @ok="close"
    @cancel="discarding = false"
  >
    本次修改的变更说明将不会保留。
  </Modal>
</template>

<style scoped>
/* 长说明完整换行，列表独立滚动，操作区在窄屏自然换到下一行。 */
.versions {
  max-height: 60vh;
  overflow: auto;
  overscroll-behavior: contain;
}

.version,
.details,
.heading,
.actions {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.version {
  flex-wrap: wrap;
  padding: 0.75rem;
  border-bottom: 1px solid hsl(var(--border));
}

.details {
  flex: 1 1 23rem;
  gap: 0.75rem;
  min-width: 0;
}

.heading,
.actions {
  flex-wrap: wrap;
}

.actions {
  margin-inline-start: auto;
}

.summary {
  display: grid;
  gap: 0.25rem;
  min-width: 0;
  overflow-wrap: anywhere;
}

.description {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.5rem;
  align-items: baseline;
  white-space: pre-wrap;
}

.metadata {
  font-size: 0.8125rem;
  color: hsl(var(--muted-foreground));
}

.note-label {
  display: block;
  margin-bottom: 0.5rem;
}

/* 原生同名单选组支持方向键，焦点框和选中底色跟随主题。 */
label.details {
  cursor: pointer;
}

input[type='radio'] {
  flex: none;
  width: 1rem;
  height: 1rem;
  accent-color: hsl(var(--primary));
}

.version.selected {
  background: hsl(var(--primary) / 7%);
}

.version:has(input:focus-visible) {
  outline: 0.125rem solid hsl(var(--ring));
  outline-offset: -0.125rem;
}
</style>
