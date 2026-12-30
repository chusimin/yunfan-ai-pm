import test from 'node:test';
import assert from 'node:assert/strict';
import { timeline, readSummary, resultText } from '../src/timeline.mjs';
import { dispatch } from '../src/auto.mjs';
import { catalog } from '../src/workflow.mjs';
import { completion } from '../src/harness.mjs';

const task = {
  skill: catalog[1],
  input: { message: '帮我做需求优先级再写评审PRD', history: [], fields: ['范围'] },
  reads: { memory_find: { description: '读取记忆', value: [{ title: '项目', value: 'PRIVATE-VALUE' }] } },
};
const base = { task, config: { model: 'fixture', key: 'PRIVATE-KEY', skills: [] } };
test('执行事件与真实工具结果对应，记录没有模型隐藏字段、密钥和原始记忆', async () => {
  const packets = [];
  const log = timeline('r1', (packet) => packets.push(packet));
  await dispatch({
    ...base,
    task: { ...task, input: { ...task.input, message: '整理当前讨论' } },
    progress: log.emit,
    request: async (c, m) => {
      if (m[0].content.includes('任务路由器'))
        return { content: '{"mode":"page","plan":[],"reason":"PRIVATE-REASON"}' };
      if (m.at(-1).role === 'user')
        return { tool_calls: [{ id: 'demo', function: { name: 'memory_find', arguments: '{}' } }] };
      return { content: '{"reply":"完成","values":["首版"]}', reasoning_content: 'PRIVATE-REASON' };
    },
  });
  assert.equal(packets.filter((p) => p.event.kind === 'model').length, 3);
  assert.equal(packets.filter((p) => p.event.kind === 'tool').length, 1);
  assert.ok(packets.some((p) => p.event.name === 'memory_find' && p.event.detail.includes('1 条')));
  assert.doesNotMatch(JSON.stringify(packets), /PRIVATE-/);
  assert.ok(packets.every((p, i) => p.id === 'r1' && p.event.seq === i + 1));
});
test('计划与实际加载分开，等待补充时第二个 Skill 不记为执行', async () => {
  const log = timeline('r2', () => {});
  await dispatch({
    ...base,
    progress: log.emit,
    request: async (c, m) =>
      m[0].content.includes('任务路由器')
        ? { content: '{"mode":"work","plan":["mrd","ai-agent-prd-writer"]}' }
        : { content: '[待补充]请提供反馈。' },
  });
  assert.ok(log.history.some((x) => x.kind === 'plan' && x.title.includes('团队 PRD')));
  assert.deepEqual(
    log.history.filter((x) => x.kind === 'skill').map((x) => x.name),
    ['mrd'],
  );
  assert.equal(log.history.filter((x) => x.kind === 'tool').length, 0);
});
test('跨步骤交接可追踪，关闭或拒绝时不得伪造事件', async () => {
  const log = timeline('r3', () => {});
  await dispatch({
    ...base,
    progress: log.emit,
    request: async (c, m) =>
      m[0].content.includes('任务路由器')
        ? { content: '{"mode":"work","plan":["mrd","ai-agent-prd-writer"]}' }
        : { content: '<正文>可见内容</正文>' },
  });
  const h = log.history;
  assert.deepEqual(
    h.filter((x) => x.kind === 'skill').map((x) => x.name),
    ['mrd', 'ai-agent-prd-writer'],
  );
  assert.equal(h.filter((x) => x.kind === 'link').length, 1);
  const refused = timeline('r4', () => {});
  const r = await dispatch({
    ...base,
    task: { ...task, resources: { document_read: { value: {}, description: '项目文档' } } },
    progress: refused.emit,
    request: async () => ({ content: '{"mode":"work","plan":["pm-edit"]}' }),
  });
  assert.ok(r.declined);
  assert.equal(refused.history.filter((x) => x.kind === 'skill' || x.kind === 'tool').length, 0);
});
test('超限、无结果与正常数据有明确区别', () => {
  assert.match(readSummary('memory_find', [], false), /0 条/);
  assert.match(readSummary('memory_find', [1], true), /未加载/);
  assert.match(resultText({ mode: 'page', values: ['', '目标'] }, ['用户', '业务目标'])[1], /业务目标/);
  const log = timeline('id', () => {});
  log.emit({ kind: 'model', title: '请求', detail: 'Bearer private-secret', secret: 'hush' });
  assert.doesNotMatch(JSON.stringify(log.history), /private-secret|hush/);
});
test('模型适配器仅放行公开回复及工具请求', async (t) => {
  let content = '公开答复';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content, reasoning_content: 'PRIVATE', private: 'token' } }] }),
  );
  const request = () => completion({ base: 'http://localhost:1234/v1', model: 'test' }, [], []);
  assert.deepEqual(await request(), { content, tool_calls: undefined });
  content = '<think>hidden</think>公开答复';
  await assert.rejects(request(), /未分离/);
});
