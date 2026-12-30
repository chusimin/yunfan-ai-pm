import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Recall from '../ui/recall.js';
import { contextFor, metered } from '../src/memory.mjs';
import { scope } from '../src/workflow.mjs';
import { dispatch } from '../src/auto.mjs';
import open from '../src/store.cjs';
function project() {
  const t = { key: 'p', n: 0, turns: [['a', '欢迎']], values: [] };
  const p = {
    id: 0,
    ws: 0,
    version: 'V1',
    fs: [],
    name: '访谈',
    ok: [],
    d: [[], [], []],
    focus: 'p',
    at: 0,
    stage: 0,
    threads: { p_0: t },
    memory: [],
    ev: [],
  };
  return {
    p,
    t,
    state: { ws: 0, people: ['本机'], ps: [p], todo: [] },
    target: { id: 0, key: 'p', n: 0, view: 'proposal' },
  };
}
const add = (t, i, q = '问题' + i) => t.turns.push(['u', q], ['a', '答复' + i]);
test('20/21/25/26/101 轮滚动压缩，整轮保留，同组复用，可精确替换回查', () => {
  const { p, t } = project();
  for (let i = 1; i <= 101; i++) {
    const prev = p.summaries?.[0]?.entries;
    const { selected, blocks, summaries } = Recall.prepare(p, t, '继续');
    if (prev) assert.equal(prev, blocks[0].entries);
    const end = Math.max(0, Math.ceil((i - 20) / 5)) * 5;
    assert.equal(blocks.at(-1)?.to || 0, end);
    assert.equal(selected.length, i - 1 - end);
    assert.ok(selected.length <= 19);
    assert.ok(summaries.length <= 7);
    if (i === 25) {
      const memory = Recall.prepare(p, t, '回忆第 3 轮原话');
      assert.equal(memory.selected.length, 19);
      assert.equal(memory.selected[0].q, '问题3');
      assert.ok(!memory.summaries.some((x) => x.id === 3));
    }
    add(t, i);
  }
  assert.equal(Recall.rounds(p).length, 101);
  assert.equal(t.turns[1][1], '问题1');
});
test('首轮提示、提议附言、失败、停止和重试只形成一次有效问答', () => {
  const { p, t } = project();
  for (const state of ['failed', 'cancelled', 'declined', 'done']) {
    t.turns.push(['u', '重试'], ['a', state, { trace: { state } }]);
  }
  t.turns.push(['a', '提议'], ['done', 1], ['u', '未完成']);
  assert.deepEqual(
    Recall.rounds(p).map((r) => r.a),
    ['done'],
  );
});
test('同项目跨章节选择与上下文清空，工作区、归档和草稿隔离', () => {
  const { p, t, state, target } = project();
  const second = (p.threads.p_1 = { key: 'p', n: 1, turns: [], values: [] });
  add(t, 1, '仅在当前会话');
  Recall.rounds(p);
  add(second, 2, '跨页材料');
  Recall.rounds(p);
  assert.equal(contextFor(p, t, '无关').ids.length, 1);
  assert.deepEqual(contextFor(p, t, '接着上次').ids, [1, 2]);
  t.contextStart = t.turns.length;
  second.contextStart = second.turns.length;
  t.lastWork = { text: '过期草稿', skill: 'a' };
  t.turns.push(['u', '接着上次']);
  assert.doesNotMatch(JSON.stringify(scope(state, target, [])), /跨页材料|过期草稿/);
  state.drafts = [{ turns: [['u', '建项']], items: [] }];
  p.memory = [{ title: '项目目标', value: '正式项目独有' }];
  assert.doesNotMatch(JSON.stringify(scope(state, { intake: true }, [])), /正式项目独有/);
  assert.throws(() => scope({ ...state, ws: 1 }, target, []));
  p.stage = 7;
  assert.throws(() => scope(state, target, []));
});
test('提议不会直接改事实，等价单位、冲突、重复确认与版本追溯', () => {
  const { p, t } = project();
  add(t, 1, '先做需求优先级，再写评审PRD');
  Recall.propose(p, Recall.rounds(p)[0]);
  assert.equal(p.suggestions.length, 0);
  add(t, 2, '记住：生成时间：120秒');
  Recall.propose(p, Recall.rounds(p)[1]);
  const item = p.suggestions[0];
  assert.equal(p.memory.length, 0);
  assert.equal(Recall.check(p, item, item.title, item.value), '');
  Recall.write(p, -1, item.title, item.value, '对话第 2 轮');
  assert.match(Recall.check(p, item, item.title, item.value), /变化/);
  item.status = 'accepted';
  assert.match(Recall.check(p, item, item.title, item.value), /已处理/);
  add(t, 3, '记住：生成时间改为2分钟');
  Recall.propose(p, Recall.rounds(p)[2]);
  assert.equal(p.suggestions.length, 1);
  Recall.write(p, 0, item.title, '60秒', '手动确认');
  assert.equal(p.memory[0].history[0].value, '120秒');
  assert.doesNotMatch(JSON.stringify(Recall.facts(p, '项目进度', 'p')), /120秒/);
});
test('锁定范围，模块及异常用例，复审后排除旧通过记录', () => {
  const { p } = project();
  p.fs = ['导入', '纪要', '录音'].map((name, i) => ({
    name,
    ok: [0, 1, 2, 3],
    d: [['用户'], ['结果', '达标', '检查'], ['方法']],
    rev: 2,
    mods: [['模块', '规则', '异常', '测试']],
    in: i !== 2,
  }));
  p.locked = true;
  p.test = [1, 1, 1, 1, 1, 2];
  assert.match(Recall.progress(p).summary, /1\/2/);
  assert.deepEqual(Recall.progress(p).blockers, ['纪要 验收未通过']);
  assert.match(Recall.progress(p).features[0].info, /开发进度未知/);
  assert.ok(Recall.records(p).some((x) => x.value.includes('规则 · 异常')));
  p.locked = false;
  p.test = [];
  assert.match(Recall.progress(p).summary, /范围待定/);
  assert.ok(!Recall.progress(p).features[0].passed);
});
test('SQLite 关闭后重开，摘要和生效版本可被真实 Harness 的普通聊天读取', async () => {
  const { p, t, state, target } = project();
  for (let i = 1; i <= 20; i++) add(t, i, i === 1 ? '本期不支持录音' : '访谈' + i);
  t.turns.push(['u', '项目目标与上次的约定']);
  Recall.write(p, -1, '项目目标', '旧目标', '建项');
  Recall.write(p, 0, '项目目标', '新目标', '确认');
  Recall.prepare(p, t, '');
  const path = join(mkdtempSync(join(tmpdir(), 'yf-memory-')), 'work.sqlite');
  let db = open(path);
  db.store({ json: JSON.stringify(state), rev: 0 });
  db.close();
  db = open(path);
  const loaded = db.load().state;
  db.close();
  assert.equal(loaded.ps[0].summaries[0].entries[0].user, '本期不支持录音');
  const task = scope(loaded, target, []);
  let count = 0;
  await dispatch({
    task,
    config: { skills: [], model: 'fixture' },
    request: async (c, m) => {
      count++;
      if (count === 1) return { content: '{"mode":"chat","plan":[]}' };
      const x = JSON.parse(m[1].content);
      assert.equal(x.history.length, 30);
      assert.equal(x.memory.summaries.length, 5);
      assert.match(JSON.stringify(x.memory), /新目标/);
      assert.doesNotMatch(JSON.stringify(x.memory), /旧目标/);
      return { content: '测试' };
    },
  });
  assert.equal(count, 2);
});
test('长问答提前压缩，路由与工具回传共享累计预算，当前问题原样保留', async () => {
  const { p, t } = project();
  for (let i = 1; i < 20; i++) add(t, i, '内容'.repeat(950));
  const recall = contextFor(p, t, '当前问题');
  const events = [],
    payloads = [];
  const request = metered(
    async (_, m) => payloads.push(JSON.parse(m[1].content)),
    (e) => events.push(e),
    recall,
  );
  const base = [
    { role: 'system', content: '测试' },
    {
      role: 'user',
      content: JSON.stringify({ message: '当前问题', memory: recall.memory, history: recall.history }),
    },
  ];
  for (let i = 0; i < 3; i++) await request({}, base, [], null, { maxTokens: i ? 6000 : 350 });
  await assert.rejects(request({}, base, [], null, { maxTokens: 6000 }), /额度/);
  assert.equal(payloads.length, 3);
  assert.ok(payloads.every((x) => x.message === '当前问题' && x.history.length % 2 === 0));
  assert.ok(payloads[1].memory.summaries.length);
  for (const e of events) {
    const [, current, spent] = e.detail.match(/估算 (\d+)，累计 (\d+)/);
    assert.ok(+current <= 4000 && +spent <= 8000);
  }
  await assert.rejects(
    request(
      {},
      [
        ...base,
        { role: 'assistant', tool_calls: [{ id: '1', function: { name: 'memory_find' } }] },
        { role: 'tool', tool_call_id: '1', content: '过长'.repeat(3000) },
      ],
      [],
    ),
    /额度/,
  );
});

test('摘要缓存损坏时不放宽历史上限，自动恢复并从原始来源重建', () => {
  const { p, t } = project();
  for (let i = 1; i <= 20; i++) add(t, i);
  p.summaries = [{}];
  assert.equal(Recall.prepare(p, t, '继续').blocks[0].entries[0].user, '问题1');
  Object.defineProperty(p.summaries[0], 'entries', {
    get() {
      throw Error('simulate local read failure');
    },
  });

  const fallback = Recall.prepare(p, t, '继续');
  assert.match(fallback.warning, /失败/);
  assert.equal(fallback.selected.length, 15);
  assert.equal(t.turns[1][1], '问题1');
  const retry = Recall.prepare(p, t, '继续');
  assert.equal(retry.blocks[0].entries[0].user, '问题1');
  t.contextStart = t.turns.length;
  assert.equal(Recall.prepare(p, t, '回忆第1轮').summaries.length, 0);
  assert.equal(p.summaries.length, 0);
});
test('已驳回的提议和已替代的旧值标明状态，正文与记忆差异可追溯', () => {
  const { p, t } = project();
  add(t, 1, '要不要支持录音？');
  add(t, 2, '记住：项目目标：旧目标');
  const rows = Recall.rounds(p);
  for (const row of rows) Recall.propose(p, row);
  p.suggestions[0].status = 'rejected';
  p.suggestions[1].status = 'accepted';
  Recall.write(p, -1, '项目目标', '新目标', '手动确认');
  p.ok = [0];
  p.d[0] = ['产品经理', '旧正文', '文字'];
  const c = contextFor(p, t, '项目目标');
  assert.equal(c.memory.status[1], '已驳回');
  assert.match(c.memory.status[2], /旧版本/);
  assert.match(JSON.stringify(c.memory.facts), /待复核/);
});
