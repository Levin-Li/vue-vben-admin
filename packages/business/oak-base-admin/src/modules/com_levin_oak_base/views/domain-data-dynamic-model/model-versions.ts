import type { ShallowRef } from 'vue';

import type { DataModelDefinition } from '../../api/data-model-service';
import type { DesignVersion, DesignVersionDialogs } from '../design-versions';

import { ref, shallowRef } from 'vue';

import {
  notifyApiErrorOnce,
  showApiErrorMessage,
} from '@levin/admin-framework/framework-commons/app/api';
import { message } from 'ant-design-vue';

import { dataModelService as service } from '../../api/data-model-service';
import { formatVersionLabel } from '../design-versions';

type ReviewAction = 'approve' | 'approveAndOnline' | 'reject';

function invalidVersion(reason: string): never {
  const error = new Error(reason);
  showApiErrorMessage(reason, error);
  throw error;
}

function target(model: DataModelDefinition) {
  if (!Number.isInteger(model.version) || Number(model.version) < 1)
    invalidVersion('定义已变化，请刷新列表后重试');
  return { key: model.key, expectedVersion: Number(model.version) };
}

export function useModelVersions(options: {
  allowed: (method: string) => boolean;
  context: () => string;
  dialogs: ShallowRef<InstanceType<typeof DesignVersionDialogs> | undefined>;
  refresh: () => Promise<void>;
  submitted: () => void;
  switched: (before: DataModelDefinition, after: DataModelDefinition) => void;
}) {
  const { allowed, context, dialogs } = options;
  const snapshot = shallowRef<DataModelDefinition>();
  const snapshotLabel = ref<string>();
  const reviewing = shallowRef<DataModelDefinition>();
  const opinion = ref('');
  const busy = ref(false);

  function reset() {
    dialogs.value?.close();
    snapshot.value = reviewing.value = undefined;
    opinion.value = '';
  }

  async function refresh() {
    try {
      await options.refresh();
    } catch {
      message.warning('操作已完成，列表刷新失败，请重新查询');
    }
  }

  function versionPreview(key: string) {
    const scope = context();
    if (!allowed('versionDetail')) return;
    return async ({ revision, recordedAt }: DesignVersion) => {
      if (scope !== context() || !allowed('versionDetail')) return;
      const detail = await service.versionDetail(key, revision);
      if (scope !== context()) return;
      snapshotLabel.value = formatVersionLabel(revision, recordedAt);
      snapshot.value = detail;
    };
  }

  // 已有草稿无需再选基础。只有确认选择后才创建工作副本。
  async function design(key: string) {
    if (!allowed('getDefinition')) return;
    const scope = context();
    const current = await service.getDefinition(key);
    if (scope !== context()) return;
    if (current.status === 'Draft') return current;
    if (current.status === 'Review') {
      snapshotLabel.value = undefined;
      snapshot.value = current;
      return;
    }
    if (
      current.status !== 'Approved' ||
      !allowed('beginDesign') ||
      !allowed('versions')
    )
      return;
    const versions = await service.versions(key);
    if (scope !== context()) return;
    const base = await dialogs.value?.pickBase(versions, {
      preview: versionPreview(key),
    });
    if (!base || scope !== context() || !allowed('beginDesign')) return;
    const draft = await service.beginDesign({
      ...target(current),
      versionNo: base.revision,
    });
    if (scope !== context()) return;
    await refresh();
    if (scope === context() && draft.status === 'Draft') return draft;
  }

  async function submit(
    model: DataModelDefinition,
    save?: (changeNote: string) => Promise<DataModelDefinition>,
  ) {
    if (model.status !== 'Draft' || !allowed('submit')) return;
    const scope = context();
    const identity = target(model);
    await dialogs.value?.changeNote(
      model.changeDescription ?? '',
      save ? '保存并提审' : '提交审核',
      async (changeNote) => {
        if (scope !== context() || !allowed('submit')) return;
        await (save
          ? save(changeNote)
          : service.submit({ ...identity, changeNote }));
        if (scope !== context()) return;
        options.submitted();
        message.success('已提交审核');
        await refresh();
      },
    );
  }

  function canOnline(model: DataModelDefinition) {
    return (
      model.enabled === true &&
      !model.requiresNamingMigration &&
      allowed('online') &&
      allowed('previewOnline')
    );
  }

  // 不以新查到的并发版本替代用户实际确认的版本。
  async function checkStructure(
    model: DataModelDefinition,
    versionNo?: number,
  ) {
    const checked = await service.previewOnline(model.key, versionNo);
    if (
      checked.key !== model.key ||
      checked.definitionVersion !== model.version ||
      !checked.fingerprint
    )
      invalidVersion('定义已变化，请刷新后重新检查变更');
    if (checked.risks.length > 0) invalidVersion(checked.risks.join('；'));
    return checked.fingerprint;
  }

  async function activate(model: DataModelDefinition, version: DesignVersion) {
    if (
      !canOnline(model) ||
      version.online ||
      version.revision === model.onlineVersion
    )
      return;
    const scope = context();
    const identity = target(model);
    const fingerprint = await checkStructure(model, version.revision);
    if (scope !== context() || !canOnline(model)) return;
    const result = await service.online({
      ...identity,
      versionNo: version.revision,
      fingerprint,
    });
    if (scope !== context()) return;
    options.switched(model, result);
    message.success(
      `${formatVersionLabel(version.revision, version.recordedAt)} 已上线`,
    );
    await refresh();
  }

  async function publish(model: DataModelDefinition) {
    if (!canOnline(model) || !allowed('versions')) return;
    const scope = context();
    const versions = await service.versions(model.key);
    if (scope !== context()) return;
    const selected = await dialogs.value?.pickOnline(versions, {
      preview: versionPreview(model.key),
    });
    if (scope === context() && selected) await activate(model, selected);
  }

  async function history(model: DataModelDefinition) {
    if (!allowed('versions')) return;
    const scope = context();
    try {
      const versions = await service.versions(model.key);
      if (scope !== context()) return;
      dialogs.value?.history(versions, {
        preview: versionPreview(model.key),
        rollback: canOnline(model)
          ? async (version) => {
              if (scope === context()) await activate(model, version);
            }
          : undefined,
      });
    } catch (error) {
      notifyApiErrorOnce(error);
    }
  }

  async function offline(model: DataModelDefinition) {
    if (!model.onlineVersion || !allowed('offline')) return;
    await service.offline(target(model));
    message.success('模型已下线');
    await refresh();
  }

  async function openReview(key: string) {
    if (!allowed('getDefinition') || !allowed('approve')) return;
    const scope = context();
    const frozen = await service.getDefinition(key);
    if (scope !== context()) return;
    if (frozen.status !== 'Review') {
      message.warning('待审核内容已变化，请重新查看列表');
      await refresh();
      return;
    }
    reviewing.value = frozen;
    opinion.value = '';
  }

  async function review(action: ReviewAction) {
    const model = reviewing.value;
    if (busy.value || model?.status !== 'Review' || !allowed(action)) return;
    const reason = opinion.value.trim();
    if (action === 'reject' && !reason) {
      message.warning('请填写打回原因');
      return;
    }
    const scope = context();
    busy.value = true;
    try {
      const data = { ...target(model), opinion: reason };
      if (action === 'approveAndOnline') {
        if (!canOnline(model)) return;
        const fingerprint = await checkStructure(model);
        if (scope !== context() || !canOnline(model) || !allowed(action))
          return;
        await service.approveAndOnline({ ...data, fingerprint });
      } else await service[action](data);
      if (scope !== context()) return;
      reviewing.value = undefined;
      message.success(
        {
          approve: '审核通过',
          reject: '已打回',
          approveAndOnline: '审核通过并已上线',
        }[action],
      );
      await refresh();
    } catch (error) {
      notifyApiErrorOnce(error);
    } finally {
      busy.value = false;
    }
  }

  return {
    busy,
    canOnline,
    design,
    history,
    offline,
    openReview,
    opinion,
    publish,
    reset,
    review,
    reviewing,
    snapshot,
    snapshotLabel,
    submit,
  };
}
