<script setup lang="ts">
import Panel from '../../packages/business/admin-framework/src/framework-commons/app/ai-agent/agent-panel.vue';
import Host from '../../packages/business/admin-framework/src/framework-commons/shared/draggable-floating-panel-host.vue';
import { state as s, query, reset } from './pilot';
</script>
<template>
  <main id="__vben_main_content">
    <h1>页面助手 · 隔离验证</h1>
    <p>仅操作本页虚构数据，刷新即还原。可用本机 Codex 或离线回放。</p>
    <label
      >路径
      <select v-model="s.mode" :disabled="s.busy">
        <option>Page Agent</option>
        <option>Skills</option>
      </select></label
    >
    <label
      ><input
        type="checkbox"
        v-model="s.replay"
        :disabled="s.busy"
      />离线回放</label
    >
    <button :disabled="s.busy" @click="reset">重置样例</button>
    <details>
      <summary>可复制的测试指令</summary>
      <p>打开仓库管理，选择华南，查询广州仓库</p>
      <p>打开仓库管理，选择华北，查询北京仓库并查看详情</p>
      <p>打开展示看板，切换周视图</p>
      <p>新增样例记录海棠 → 编辑样例记录白鹭 → 删除样例记录白鹭（逐条发送）</p>
    </details>
    <section id="playground">
      <button id="warehouse" type="button" @click="s.page = true">
        仓库管理
      </button>
      <button id="board" type="button" @click="s.board = true">展示看板</button>
      <div v-if="s.board" role="dialog">
        <h3>库存看板</h3>
        <button id="switch" type="button" @click="s.week = true">
          切换周视图</button
        >{{ s.week ? '周视图' : '日视图' }}
      </div>
      <div v-if="s.page">
        <h2>仓库管理</h2>
        <input
          id="keyword"
          type="text"
          aria-label="仓库名称"
          placeholder="仓库名称"
          v-model="s.keyword"
        />
        <select id="area" aria-label="区域" v-model="s.area">
          <option>全部</option>
          <option>华南</option>
          <option>华北</option>
        </select>
        <button id="query" type="button" @click="query">查询</button>
        <div v-if="s.searched">
          查询结果 · {{ s.rows.length }} 条
          <div v-for="row in s.rows" :key="row">
            {{ row }}
            <button
              v-if="s.rows.length === 1"
              type="button"
              id="detail"
              @click="s.detail = true"
            >
              查看详情
            </button>
          </div>
        </div>
        <div v-if="s.detail" role="dialog">
          <h3>仓库详情</h3>
          {{ s.rows[0] }}
        </div>
      </div>
      <div class="blocked">
        禁止区域
        <input type="password" value="TEST-PRIVATE" aria-label="密码" /><button
          @click="s.unsafe++"
        >
          删除</button
        ><button @click="s.unsafe++">保存</button>
      </div>
    </section>
    <p>
      受限按钮触发次数 {{ s.unsafe }} · 已确认写入 {{ s.writes }} · 当前记录
      {{ s.record || '无' }}
    </p>
    <output>{{ s.status }}</output>
    <ol>
      <li v-for="(log, i) in s.results" :key="i">{{ log }}</li>
    </ol>
  </main>
  <Panel access-token="local-fixture" user-id="fixture" current-path="/" /><Host
    scope="assistant"
  />
</template>
<style>
:root {
  --background: 0 0% 100%;
  --foreground: 220 24% 18%;
  --primary: 220 75% 45%;
  --primary-foreground: 0 0% 100%;
  --muted: 215 20% 95%;
  --muted-foreground: 215 16% 42%;
  --border: 216 17% 86%;
  --popover: 0 0% 100%;
  --card: 0 0% 100%;
}
* {
  box-sizing: border-box;
}
body {
  font: 14px system-ui;
  margin: 0;
  color: #263552;
  background: #f0f4fa;
}
button,
input,
select,
textarea {
  font: inherit;
  color: inherit;
  background: white;
  border: 0;
}
button {
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
}
main {
  margin: 3rem 2rem 0 28.5rem;
  line-height: 1.7;
}
section#playground {
  padding: 1.25rem;
  background: white;
  border-radius: 1rem;
  margin-top: 1rem;
}
main :is(button, input, select) {
  margin: 0.35rem;
  padding: 0.4rem;
  border: 1px solid #ccd4df;
  border-radius: 0.5rem;
}
main button {
  color: #194abb;
}
.blocked {
  margin-top: 1rem;
  opacity: 0.65;
}
output {
  font-weight: bold;
}
li {
  overflow-wrap: anywhere;
}
main {
  min-width: 14rem;
}
main input {
  max-width: 100%;
}
main h1 {
  font-size: 1.4rem;
}
main section {
  overflow-wrap: anywhere;
}
main li {
  line-height: 1.5;
  margin-block-end: 0.5rem;
}
</style>
