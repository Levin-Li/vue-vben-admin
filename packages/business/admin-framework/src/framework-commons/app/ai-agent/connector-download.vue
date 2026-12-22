<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

import { IconifyIcon } from '@vben/runtime/icons';

import { ConnectorDownloadError, downloads, fetchConnector } from './connector-download';

const currentSite = window.location.origin;
const dialog = ref<HTMLDialogElement>();
const loading = ref('');
const feedback = ref('');
let active: AbortController | undefined;
function close() {
  active?.abort();
  active = undefined;
  loading.value = '';
  dialog.value?.close();
  feedback.value = '';
}
onBeforeUnmount(close);
async function download(file: string) {
  if (loading.value) return;
  feedback.value = '正在检查安装包…';
  loading.value = file;
  const operation = new AbortController();
  active = operation;
  const timeout = setTimeout(() => operation.abort(), 90_000);
  try {
    const blob = await fetchConnector(file,operation.signal);
    if (operation.signal.aborted) return;
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = file;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    feedback.value = '已开始下载。完成后打开文件，按提示操作。';
  } catch (error) {
    if (active !== operation) return;
    feedback.value = operation.signal.aborted
      ? '下载超时，请检查网络后重试。'
      : error instanceof ConnectorDownloadError
        ? error.message
        : '无法连接下载地址，请检查网络或站点配置。';
  } finally {
    clearTimeout(timeout);
    if (active === operation) {
      loading.value = '';
      active = undefined;
    }
  }
}
</script>
<template>
  <button
    type="button"
    class="download"
    aria-label="下载连接助手"
    @click="dialog?.showModal()"
  >
    <IconifyIcon icon="lucide:download" aria-hidden="true" />下载连接助手
  </button>
  <Teleport to="body">
    <dialog
      ref="dialog"
      aria-label="下载连接助手"
      class="download-dialog"
      @cancel.prevent="close"
    >
      <header>
        <h3>下载连接助手</h3>
        <button type="button" aria-label="关闭下载窗口" @click="close">
          <IconifyIcon icon="lucide:x" />
        </button>
      </header>
      <p>请在使用浏览器的这台电脑上安装，并先登录 Codex。</p>
      <button
        v-for="item in downloads"
        :key="item.file"
        class="version"
        type="button"
        :disabled="!!loading"
        @click="download(item.file)"
      >
        <div>
          <strong>{{ item.label }}</strong> <small>{{ item.note }}</small>
        </div>
        <IconifyIcon
          :icon="loading === item.file ? 'lucide:loader' : 'lucide:download'"
          aria-hidden="true"
        />
      </button>
      <p>
        Mac 解压后把“连接助手”拖入“应用程序”。Windows
        打开下载的程序，按提示安装或直接运行。
      </p>
      <p>
        如果系统提示无法验证发布者，请联系管理员。启动后核对网站和数字，再点“允许连接”。
      </p>
      <p>
        请确认申请网站是 {{ currentSite }}，并核对六位数字。陌生请求请拒绝。
      </p>
      <p v-if="feedback" role="status">{{ feedback }}</p>
    </dialog>
  </Teleport>
</template>
<style scoped>
.download,
.version,
header {
  display: flex;
  align-items: center;
  gap: 0.3rem;
}
.download {
  white-space: nowrap;
  color: hsl(var(--primary));
  font-weight: 500;
  padding: 0.3rem;
}
.download-dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(26rem, 92vw);
  max-height: 90dvh;
  overflow: auto;
  border: none;
  border-radius: 0.875rem;
  padding: 1.25rem;
  background: hsl(var(--card));
  color: hsl(var(--foreground));
  box-shadow: 0 1rem 4rem #0003;
}
.download-dialog::backdrop {
  background: #11182766;
}
header,
.version {
  justify-content: space-between;
}
header {
  font-size: 1.05rem;
}
header button,
.version > svg {
  font-size: 1.15rem;
}
p,
small {
  font-size: 0.8125rem;
  line-height: 1.6;
  color: hsl(var(--muted-foreground));
  margin: 0.625rem 0;
}
.version {
  border: thin solid hsl(var(--border));
  width: 100%;
  padding: 0.6rem 0.875rem;
  margin: 0.5rem 0;
  border-radius: 0.5rem;
  text-align: left;
  font-size: 0.875rem;
}
.version:hover,
.version > svg,
p[role='status'] {
  color: hsl(var(--primary));
  border-color: currentColor;
}
small {
  display: block;
  margin: 0;
}
</style>
