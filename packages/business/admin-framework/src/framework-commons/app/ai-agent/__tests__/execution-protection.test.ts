import type { AgentInputItem } from '@openai/agents-core';
import { it, expect, vi } from 'vitest';
import { executionProtection, transportFailure } from '../execution-protection';
import { formatDiagnostic } from '../turn-cost';

function fixture() {
  const measure = vi.fn();
  const p = executionProtection(measure);
  const history: AgentInputItem[] = [];
  function step(name: string, args: string, text: string) {
    const id = 'c' + history.length;
    history.push(
      {
        type: 'function_call',
        name,
        arguments: args,
        callId: id,
        status: 'completed',
      },
      {
        type: 'function_call_result',
        name,
        callId: id,
        status: 'completed',
        output: { type: 'text', text },
      },
    );
    return p.review(history);
  }
  return { measure, p, step, history };
}

it('SDK 解析失败与多工具交替失败经过同一保护，保留调用和原始回执', () => {
  const { step, history, measure } = fixture();
  const error =
    'An error occurred while parsing tool arguments. Please try again with valid JSON.';
  const first = step('structured_input', '{"secret":"private",', error);
  expect(JSON.stringify(first.input.at(-1))).toContain('invalid_json');
  expect(JSON.stringify(history.at(-1))).toContain(error);
  expect(first.input[0]).toEqual(history[0]);
  let stopped = false;
  for (let i = 1; i < 20 && !stopped; i++) {
    stopped = step(
      i % 2 ? 'act' : 'structured_input',
      i % 2 ? '{"unknown":true}' : '{',
      '[validation:invalid_arguments] 格式有误',
    ).stop;
  }
  expect(stopped).toBe(true);
  expect(JSON.stringify(measure.mock.calls)).not.toMatch(
    /private|secret|unknown"|格式有误/,
  );
  expect(measure.mock.calls.some(([x]) => x.code === 'no_progress')).toBe(true);
});

it('冻结失败分支的等价输入，允许修正、不同目标和新证据，不按总轮数中断', () => {
  const { step, p } = fixture();
  const bad = '{"id":"@甲","value":"wrong"}';
  for (let i = 0; i < 3; i++)
    expect(step('act', bad, '[control:control_rejected] 未接受').stop).toBe(
      false,
    );
  expect(p.paused('act', '{"value":"wrong","id":"@甲"}')).toBe(true);
  expect(p.paused('act', '{"id":"@甲","value":"correct"}')).toBe(false);
  expect(p.paused('act', '{"id":"@乙","value":"wrong"}')).toBe(false);
  for (let i = 0; i < 110; i++)
    expect(
      step(
        'act',
        JSON.stringify({ id: '@甲', value: i }),
        JSON.stringify({
          effect: 'field',
          page: { actions: [], summary: String(i) },
        }),
      ).stop,
    ).toBe(false);
  expect(p.paused('act', bad)).toBe(false);
});

it('变化的临时编号、计划、页码回跳与时间戳不能无限续跑', () => {
  const { step } = fixture();
  let stopped = false;
  for (let i = 0; i < 25 && !stopped; i++) {
    const [name, data] =
      i % 3 === 0
        ? [
            'observe',
            {
              revision: i,
              title: '相同页面',
              actions: [{ id: String(i), label: '读取' }],
            },
          ]
        : i % 3 === 1
          ? ['context', { time: i, menus: ['甲'] }]
          : ['progress', { remaining: ['重复' + i] }];
    stopped = step(String(name), '{}', JSON.stringify(data)).stop;
  }
  expect(stopped).toBe(true);
});

it('旧回执不能重复计数，新用户目标清空保护，诊断不显示未知工具名和文本', () => {
  const { step, p, history } = fixture();
  step('lookup', '{}', '[validation:invalid_arguments] 错误');
  for (let i = 0; i < 15; i++) expect(p.review(history).stop).toBe(false);
  p.reset();
  expect(p.paused('lookup', '{}')).toBe(false);
  expect(
    formatDiagnostic({
      kind: 'diagnostic',
      stage: 'protocol',
      code: 'invalid_json',
      tool: 'private' as never,
    }),
  ).not.toContain('private');
});

it('预算、超时、权限拒绝和取消优先于普通断流', () => {
  expect(
    transportFailure({ cause: { cause: { code: 'AGENT_REQUEST_BUDGET' } } }),
  ).toBe('over_limit');
  expect(transportFailure({ cause: { name: 'AbortError' } })).toBe(
    'transport_abort',
  );
  expect(transportFailure({ name: 'APIConnectionTimeoutError' })).toBe(
    'timeout',
  );
  expect(transportFailure({ status: 402 })).toBe('refused');
  expect(transportFailure(Error('stream ended'))).toBe('interrupted');
});

it('新证据只解除对应分支，编号和 since 变化不会绕过，独立分支仍可执行', () => {
  const { p, step } = fixture();
  for (let i = 0; i < 3; i++) {
    step(
      'act',
      JSON.stringify({ id: 'abc12345-op' + i + ' 甲', value: 'x', since: i }),
      '[control:control_rejected] 未接受',
    );
    step(
      'act',
      JSON.stringify({ id: '@乙', value: i }),
      JSON.stringify({ effect: 'field', page: { summary: String(i) } }),
    );
  }
  expect(
    p.paused('act', '{"id":"abc12345-op12 甲","value":"x","since":10}'),
  ).toBe(true);
  expect(p.paused('act', '{"id":"@乙","value":4}')).toBe(false);
});
it('只有配置引用或临时编号变化不代表新进展，真实版本变化支持长任务', () => {
  const { step } = fixture();
  let stopped = false;
  for (let i = 0; i < 18; i++) {
    stopped = step(
      'structured_input',
      JSON.stringify({ id: '@表单', ref: 'cfg-' + i }),
      JSON.stringify({ effect: 'working-copy', page: { summary: '同一结果' } }),
    ).stop;
    if (stopped) break;
  }
  expect(stopped).toBe(true);
  const more = fixture();
  for (let i = 1; i <= 18; i++)
    expect(
      more.step(
        'act',
        '{}',
        JSON.stringify({ effect: 'verified', evidence: ['回读'], version: i }),
      ).stop,
    ).toBe(false);
});

it('重复观察提示仍是有效的结构化结果，不能破坏调用协议', () => {
  const { step } = fixture();
  let result;
  for (let i = 0; i < 6; i++)
    result = step(
      'observe',
      '{}',
      JSON.stringify({ title: '现场', summary: '页面稳定', actions: [] }),
    );
  const latest = result!.input.at(-1) as { output: { text: string } };
  expect(JSON.parse(latest.output.text)).toMatchObject({
    title: '现场',
    summary: '页面稳定',
    progressNotice: expect.stringContaining('新证据'),
  });
});

it('当前目标出现新的控件校验原因可供纠正，重复原因不会一直续跑', () => {
  const { step } = fixture();
  for (let i = 0; i < 12; i++) {
    expect(
      step(
        'act',
        '{"id":"@设置"}',
        '[control:control_rejected] 校验项' + i + '不满足',
      ).stop,
    ).toBe(false);
  }
  let stopped = false;
  for (let i = 0; i < 12 && !stopped; i++)
    stopped = step(
      'act',
      '{"id":"@设置"}',
      '[control:control_rejected] 校验项11不满足',
    ).stop;
  expect(stopped).toBe(true);
});

it('观察修正与首页恢复不受错误目标影响，动作不因 since 改写绕过判重', () => {
  const { step, p } = fixture();
  for (let i = 0; i < 3; i++)
    step(
      'observe',
      '{"detail":"@甲","since":1}',
      '[validation:invalid_arguments] 冲突',
    );
  expect(p.paused('observe', '{"detail":"@甲"}')).toBe(false);
  expect(p.paused('observe', '{"target":"乙"}')).toBe(false);
  for (let i = 0; i < 3; i++)
    step('observe', '{"since":-1}', '[validation:invalid_arguments] 负数');
  expect(p.paused('observe', '{}')).toBe(false);
  for (let i = 0; i < 3; i++)
    step('act', '{"id":"@甲","value":"错"}', '[control:control_rejected] 拒绝');
  expect(p.paused('act', '{"id":"@甲","value":"错","since":2}')).toBe(true);
});

it('失效的执行编号不会冻结同名的其他行或修正后的名称', () => {
  const { step, p } = fixture();
  const stale = '{"target":"deadbeef-op1 金额","value":"1"}';
  for (let i = 0; i < 3; i++)
    step('execute', stale, '{"executed":false,"error":"stale_target"}');
  expect(p.paused('execute', stale)).toBe(true);
  expect(p.paused('execute', stale.replace('op1', 'op2'))).toBe(false);
  expect(p.paused('execute', '{"target":"金额","value":"1"}')).toBe(false);
});

it('B27 不可解析输入按原文隔离，跨执行会话拦截，合法修正放行', () => {
  const { step, p } = fixture();
  const raw = '{"target":"示例","value":[1]]}';
  for (let i = 0; i < 3; i++) step('execute', raw, 'bad JSON');
  expect(p.paused('execute', raw)).toBe(true);
  p.newSession();
  expect(p.paused('execute', raw)).toBe(true);
  expect(p.paused('execute', raw.replace('示例', '另一项'))).toBe(false);
  expect(p.paused('execute', '{"target":"示例","value":"1"}')).toBe(false);
});
it('不断改变输入回显而没有新结果不会无限续跑', () => {
  const { step } = fixture();
  let stop = false;
  for (let i = 0; i < 12 && !stop; i++) {
    const value = '条件' + i;
    stop = step(
      'execute',
      JSON.stringify({ target: '检索', value }),
      JSON.stringify({
        effect: 'field',
        page: {
          feedback: '未匹配',
          actions: [{ label: '检索', display: value }],
        },
      }),
    ).stop;
  }
  expect(stop).toBe(true);
});
