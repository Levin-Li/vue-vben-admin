import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectPage, checkRoutes } from './check-shared-actions.mjs';
import {
  connectButtons,
  businessActions,
} from '../packages/business/admin-framework/scripts/business-actions.mjs';
test('原模板无需重复绑定，禁用条件和唯一点击处理函数保留', () => {
  const code =
    '<template><!-- <Button @click="x"/> --><Button v-if="allowed" :disabled="busy" @click="settle(row)">结算</Button></template>';
  const next = connectButtons(code, 'Order.vue');
  assert.equal(
    next,
    code.replace('--><Button ', '--><Button v-business-action:button '),
  );
  assert.equal(connectButtons(next, 'Order.vue'), next);
  assert.equal(inspectPage(code).missing.length, 0);
});
test('非业务文件、动态 HTML、表单原生提交及普通容器不自动开放', () => {
  const code =
    '<template><div v-html="raw" @click="handler"/><button type="submit" @click="submit"/></template>';
  assert.equal(connectButtons(code, 'X.vue'), code);
  assert.equal(
    businessActions(() => false).transform(
      '<template><Button @click="save"/></template>',
      'Outside.vue',
    ),
    undefined,
  );
});
test('无绑定、非按钮、不存在的页面均不能通过检查', () => {
  assert.equal(
    inspectPage('<template><Button v-business-action /></template>').invalid
      .length,
    1,
  );
  assert.equal(
    inspectPage('<template><div v-business-action @click="save"/></template>')
      .invalid.length,
    1,
  );
  assert.equal(
    checkRoutes([
      { view: './absent.vue', resource: 'absent', classification: 'tree' },
    ]).failures.length,
    1,
  );
});
test('静态覆盖、拒绝、观察和真实操作证据独立统计', async () => {
  const { runtimeCoverage } = await import('./check-shared-actions.mjs');
  const pages = [{ resource: 'User' }, { resource: 'Role' }];
  const run = {
    resource: 'User',
    actor: 'test',
    result: 'denied',
    calls: 2,
    elapsedMs: 2500,
    evidence: '菜单不可见',
  };
  assert.equal(runtimeCoverage(pages, [run]).verified, 0);
  assert.equal(
    runtimeCoverage(pages, [
      run,
      { ...run, result: 'verified', actor: 'admin' },
    ]).verified,
    1,
  );
  assert.throws(() => runtimeCoverage(pages, [{ ...run, calls: 0 }]));
  assert.throws(() =>
    runtimeCoverage(pages, [{ ...run, resource: 'unknown' }]),
  );
});

test('受控选择框能复用原始 change，未监听变更的展示控件不注入', () => {
  const source =
    '<template><Select :value="selected" :options="items" @change="change"/><Select :value="fixed" /></template>';
  assert.equal(
    connectButtons(source, 'Editor.vue'),
    source.replace('<Select ', '<Select v-business-action:field '),
  );
});

test('同名按钮使用已有的静态工具提示消歧，动态提示不二次执行', () => {
  const code =
    '<template><Tooltip title="新建一行"><Button @click="add()">添加</Button></Tooltip><Tooltip :title="describe()"><Button @click="insert()">添加</Button></Tooltip></template>';
  const result = connectButtons(code);
  assert.match(result, /v-business-action:button=.*新建一行/);
  assert.equal(result.match(/describe\(\)/g).length, 1);
});
test('追加型选择器使用原事件，保留确认，不作为普通输入', () => {
  const source =
    '<template><Select :options="choices" @change="add" /><Select @change="unknown" /></template>';
  assert.equal(
    connectButtons(source, 'Editor.vue'),
    source.replace('<Select ', '<Select v-business-action:choice '),
  );
});

test('分组页签和展开开关可重复操作，具有调用副作用的按钮继续确认', () => {
  const source =
    '<template><button :aria-pressed="chosen[row.id]===item.value" @click="chosen[row.id] = item.value">分区</button><button :aria-expanded="expanded" @click="open = !expanded">展开</button><button :aria-pressed="enabled" @click="submit(row)">提交</button></template>';
  const compiled = connectButtons(source, 'ordinary.vue');
  assert.equal(compiled.match(/v-business-action:local/g)?.length, 2);
  assert.equal(compiled.match(/v-business-action:button/g)?.length, 1);
});

test('静态隔离区域不注入，动态授权区域保留运行时判断', () => {
  const code =
    '<template><div data-agent-exclude="private"><button @click="hide">甲</button></div><div :data-agent-exclude="blocked"><button @click="show">乙</button></div></template>';
  const next = connectButtons(code, 'Demo.vue');
  assert.equal(
    next,
    code.replace(
      '<button @click="show"',
      '<button v-business-action:button @click="show"',
    ),
  );
});

test('自动关联静态表单约束，不重放绑定、动态说明或业务处理器', () => {
  const source =
    '<template><FormItem label="水位" required help="只接受厘米"><Input v-model:value="form.level" :placeholder="describe()"/></FormItem><Button @click="save(form)" :title="explain()">确认</Button></template>';
  const compiled = connectButtons(source);
  assert.match(compiled, /v-business-action:field=.*只接受厘米/);
  assert.match(compiled, /required.*true/);
  for (const text of ['form.level', 'describe()', 'explain()', 'save(form)'])
    assert.equal(compiled.split(text).length, 2);
  assert.equal(connectButtons(compiled), compiled);
});

test('静态工具提示的无事件普通按钮可以读取，不为真实点击、动态属性或提交按钮开放此能力', () => {
  const source =
    '<template><Tooltip title="说明"><button aria-label="字段说明" type="button">?</button></Tooltip><Tooltip title="说明"><button type="button" aria-label="甲" @click="go">?</button><button type="submit" aria-label="乙">?</button><button type="button" aria-label="丙" v-bind="attrs">?</button></Tooltip><Tooltip :title="hint"><button type="button" aria-label="丁">?</button></Tooltip></template>';
  const code = connectButtons(source, 'Fixture.vue');
  assert.equal(code.match(/v-business-action:hint/g)?.length, 1);
  assert.equal(code.match(/v-business-action:button/g)?.length, 1);
  assert.equal(code.match(/@click="go"/g)?.length, 1);
});

test('表单项为嵌套控件提供静态上下文，不把自定义组件变成可执行操作', () => {
  const input =
    '<template><FormItem label="规格" name="size" help="单位厘米" required><section><MySelector v-model="x"/></section></FormItem><FormItem :label="lookup()"><Input.Search v-model="y"/></FormItem></template>';
  const code = connectButtons(input);
  assert.match(code, /FormItem v-business-action:context=.*单位厘米/);
  assert.match(code, /Input.Search v-business-action:field/);
  assert.doesNotMatch(code, /MySelector v-business-action/);
  assert.equal(code.split('lookup()').length, 2);
  assert.equal(connectButtons(code), code);
});

test('挂载关系覆盖异步组件、组件别名和包导出，未挂载的导入不计入', () => {
  const source = `<script setup>
import { WorkflowRuntimeWorkbench as AliasBoard } from '@levin/bpm-runtime-ui'
const FlightLog = defineAsyncComponent(() => import('./log.vue'))
const NotMounted = defineAsyncComponent(() => import('./unused.vue'))
</script><template><flight-log/><AliasBoard/></template>`;
  assert.deepEqual(inspectPage(source).mounted, [
    ['flight-log', './log.vue', 'default'],
    ['AliasBoard', '@levin/bpm-runtime-ui', 'WorkflowRuntimeWorkbench'],
  ]);
});
test('跨包挂载和异步页面组件与当前路由关联，报告保留静态未覆盖的项', () => {
  const { pages } = checkRoutes([
    { resource: 'flow', view: './views/workflow-definition/index.vue' },
    { resource: 'ddl', view: './views/domain-data-dynamic-model/index.vue' },
  ]);
  assert.ok(
    pages[0].dependencies.some((p) => p.endsWith('workflow-graph-canvas.vue')),
  );
  assert.ok(pages[1].dependencies.some((p) => p.endsWith('publish-roles.vue')));
});

test('只有具有点击处理的受信卡片或图形可关联，静态隔离、动态 HTML 和修饰事件不提升权限', () => {
  const code =
    '<template><article @click="show(item)"><strong>{{item.name}}</strong></article><div @click.stop/><div @click="toggle" v-html="text"/><svg><rect @click.stop="choose(item)"><title>{{item.name}}</title></rect></svg><div data-agent-exclude><article @click="hide"/></div></template>';
  const next = connectButtons(code);
  assert.equal(next.split('v-business-action:activate').length - 1, 2);
  assert.equal(connectButtons(next), next);
  assert.equal(
    inspectPage(code).unsupported.find((x) => x.tag === 'div').kind,
    'modifier',
  );
});

test('只有已导入组件库的开关且无处理器时使用实际事件，保留原监听和同名自定义控件', () => {
  const source = `<script setup>import { Switch as Lamp } from 'ant-design-vue'</script>
 <template><Lamp @click.stop @change="changed"/><Switch @click.stop/><Lamp @click.stop="run"/><div @click.stop/></template>`;
  const code = connectButtons(source);
  assert.match(code, /<Lamp @click="[^"]*stopPropagation/);
  assert.ok(code.includes('@change="changed"'));
  assert.ok(
    code.includes(
      '<Switch @click.stop/><Lamp @click.stop="run"/><div @click.stop/>',
    ),
  );
  assert.equal(connectButtons(code), code);
});

test('按组件库导入识别局部别名，保留偏移、幂等和同名业务组件边界',()=>{
 const code=`<script setup lang="ts">import {Input as Entry, Textarea as Note} from 'ant-design-vue';import FreeText from './free.vue'</script>
 <template><Entry v-model:value="draft.subject"/><Note v-model:value="draft.note"/><FreeText v-model="other"/></template>`;
 const compiled=connectButtons(code);
 assert.match(compiled,/<Entry v-business-action:field/);
 assert.match(compiled,/<Note v-business-action:field/);
 assert.doesNotMatch(compiled,/<FreeText v-business-action/);
 assert.equal(connectButtons(compiled),compiled);
});
