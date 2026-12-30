import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run, endpoint } from '../src/harness.mjs';
import { parseSkill, catalog, scope } from '../src/workflow.mjs';
import open from '../src/store.cjs';
import rules from '../ui/rules.js';
const opts = {
  config: { model: 'fixture' },
  skill: catalog[1],
  input: { fields: ['问题'] },
  reads: { memory_find: { description: '读取记忆', value: ['项目甲'] } },
};
const call = (name = 'memory_find', args = '{}') => ({ id: 'r1', function: { name, arguments: args } });
test('DSH 工具往返、来源和模型输出校验', async () => {
  const r = await run({
    ...opts,
    request: async (c, m, t) => {
      assert.equal(t.length, 1);
      if (m.length === 2) return { tool_calls: [call()] };
      assert.equal(m.at(-1).tool_call_id, 'r1');
      assert.match(m.at(-1).content, /项目甲/);
      return { content: '{"reply":"请核对","values":["提议"]}' };
    },
  });
  assert.equal(r.steps, 2);
  assert.equal(r.calls, 1);
  assert.deepEqual(r.sources, ['读取记忆']);
});
for (const [name, reply, err] of [
  ['禁止文件写入', { tool_calls: [call('write_file')] }, /拦截/],
  ['禁止传入任意项目参数', { tool_calls: [call('memory_find', '{"pid":4}')] }, /参数/],
  ['单轮工具上限', { tool_calls: Array(9).fill(call()) }, /8 次/],
  ['推理轮数上限', { tool_calls: [call()] }, /6 次/],
  ['无效结构', { content: '{}' }, /校验/],
  ['非 JSON', { content: 'bad' }, /JSON/],
])
  test(name, async () => assert.rejects(run({ ...opts, request: async () => reply }), err));
test('取消不会产生回复', async () => {
  const ctl = new AbortController();
  await assert.rejects(
    run({
      ...opts,
      signal: ctl.signal,
      request: async () => {
        ctl.abort();
        return { content: '{"reply":"abc","values":[]}' };
      },
    }),
    /abort/i,
  );
});
test('服务地址限制', () => {
  for (const s of ['http://example.org', 'file:///usr', 'https://u:p@host', 'https://example.org?token=1'])
    assert.throws(() => endpoint(s));
  assert.equal(endpoint('http://localhost:1024/v1/'), 'http://localhost:1024/v1');
});
test('Skill 绑定与工作区隔离', () => {
  const x = parseSkill(readFileSync('skills/SKILL.md', 'utf8'), 'pm-opportunity');
  assert.equal(x.enabled, false);
  assert.throws(() => parseSkill('no frontmatter', 'pm-intake'));
  const p = {
    ws: 0,
    id: 0,
    stage: 0,
    at: 0,
    focus: 'p',
    fs: [],
    d: [[]],
    ok: [],
    threads: { p_0: { turns: [['u', '这次']], values: [] } },
    memory: ['A'],
  };
  const s = { ws: 0, ps: [p, { name: 'secret' }] },
    target = { id: 0, n: 0, key: 'p', view: 'proposal' };
  const task = scope(s, target, [{ ...x, enabled: true }]);
  assert.match(task.skill.content, /interview-baseline/);
  assert.doesNotMatch(JSON.stringify(task), /secret/);
  assert.throws(() => scope({ ...s, ws: 1 }, target, []));
});
test('数据库重开和旧版本拒绝', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'yunfan-db-')), 'test.sqlite');
  let db = open(file);
  const data = { json: JSON.stringify({ ps: [], people: ['我'], todo: [] }), rev: 0 };
  db.store(data);
  db.close();
  db = open(file);
  assert.throws(() => db.store(data), /版本/);
  assert.equal(db.load().rev, 1);
  db.close();
});
test('正式授权、共享工作和 AI 验收门槛', () => {
  const p = {
    fs: [4, 3].map((days) => ({ days, in: true, mods: [['a', 'b', 'c', 'd']] })),
    shared: [{ days: 2, features: [0, 1] }],
    dec: '只批准验证',
    log: [],
  };
  assert.equal(rules.scopeCost(p).total, 9);
  assert.match(rules.freezeProblem(p, 9), /正式/);
  p.dec = '正式立项';
  assert.match(rules.freezeProblem(p, 8), /资源/);
  p.fs[1].in = false;
  assert.equal(rules.scopeCost(p).total, 6);
  assert.equal(rules.freezeProblem(p, 8), '');
  p.fs[0].ai = true;
  assert.match(rules.freezeProblem(p, 8), /接管/);
  rules.invalidateDecision(p);
  assert.equal(p.dec, '待重新决策');
});
