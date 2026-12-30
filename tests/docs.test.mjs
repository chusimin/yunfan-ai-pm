import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import PrdDoc from '../ui/prddoc.js';
import { completion } from '../src/harness.mjs';
import {
  asks,
  brief,
  CHECK,
  draft,
  parts,
  questions,
  readEdit,
  readPart,
  readScout,
  revise,
  scout,
} from '../src/writer.mjs';
const require = createRequire(import.meta.url);
globalThis.PrdDoc = PrdDoc;
const DocView = require('../ui/docview.js');
const reply = require('./docs-fixture.cjs');
const { CORE, EXTRA, ORDER, MARK } = PrdDoc;
const project = (more = {}) => ({
  name: '新项目',
  memory: [],
  outputs: [],
  threads: {},
  fs: [],
  ok: [],
  ev: [],
  pages: {},
  docs: [],
  mainPrd: { sections: [], chat: [{ who: 'u', text: '给运营写菜品介绍，不要直接编' }], history: [] },
  ...more,
});
const wait = async () => {};
const model =
  (seen = [], options = []) =>
  async (_, messages, __, ___, opt) => {
    const r = reply(messages);
    seen.push(r);
    options.push(opt);
    return { content: r.content };
  };

test('章节按固定顺序合并，主体章节不能删，可选章节为空就去掉', () => {
  const start = [
    { name: '功能规划', body: '旧规划' },
    { name: '验收标准', body: '旧验收' },
  ];
  const next = PrdDoc.merge(start, [
    { name: '技术与接口', body: '一个接口' },
    { name: '功能规划', body: '' },
    { name: '项目背景', body: '背景' },
  ]);
  assert.deepEqual(
    next.map((s) => s.name),
    ['项目背景', '功能规划', '技术与接口', '验收标准'],
  );
  assert.equal(next[1].body, '旧规划');
  assert.equal(start.length, 2);
  assert.ok(!PrdDoc.merge(next, [{ name: '技术与接口', body: '' }]).some((s) => s.name === '技术与接口'));
  const own = PrdDoc.merge([{ name: '看哪几家', body: '甲' }], [{ name: '看哪几家', body: '' }], true);
  assert.deepEqual(own, []);
});

test('每一步要求的章节合起来是完整的 PRD，界面上的步骤名和它一致', () => {
  assert.deepEqual(new Set(parts.flatMap((p) => p.names)), new Set(CORE));
  assert.deepEqual(new Set(parts.flatMap((p) => p.may || [])), new Set(EXTRA));
  for (const name of [...CORE, ...EXTRA]) assert.ok(ORDER.includes(name), name);
  const list = fs.readFileSync(new URL('../ui/docs.js', import.meta.url), 'utf8').match(/DOC_STEPS = \[([\s\S]*?)\]/);
  const shown = [...list[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(shown.slice(0, parts.length), parts.map((p) => p.title));
  assert.equal(shown.length, CHECK + 1);
});

test('导出的正文带章节和小节编号、变更记录，读回来内容不变', () => {
  const sections = [
    { name: '项目背景', body: '第一段\n\n### 需求背景\n\n- 一条' },
    { name: '功能详细设计', body: '### F1 上传\n\n### 页面与交互\n\n```markdown\n### 不是小节\n## 也不是章节\n```' },
  ];
  const changes = PrdDoc.record([], '初稿', '我', '2026-12-29');
  const text = PrdDoc.join('【PRD】测试', sections, changes);
  assert.match(text, /^# 【PRD】测试\n\n## 变更记录\n\n\| 版本 \| 日期 \| 变更内容 \| 变更人 \|/);
  assert.match(text, /### 1\.1 需求背景/);
  assert.match(text, /### F1 上传\n\n### 2\.1 页面与交互/);
  assert.match(text, /\n### 不是小节\n/);
  assert.deepEqual(PrdDoc.split(PrdDoc.join('测试', sections)).sections, sections);
  assert.equal(PrdDoc.outline(sections)[1].subs.length, 2);
  // 编号不会被当成名字的一部分。
  assert.equal(PrdDoc.canon('### 1.2 项目目标'), '项目目标');
  assert.equal(PrdDoc.canon('## 三、功能规划'), '功能规划');
});

test('变更记录同一天合成一行，换一天升一个小版本', () => {
  const list = [];
  PrdDoc.record(list, '初稿', '我', '2026-12-29');
  PrdDoc.record(list, '改了评分', '我', '2026-12-29');
  PrdDoc.record(list, '改了评分', '我', '2026-12-29');
  PrdDoc.record(list, '加了兜底', '我', '2026-12-30');
  assert.deepEqual(
    list.map((c) => [c.ver, c.what.join('；')]),
    [
      ['v0.1', '初稿；改了评分'],
      ['v0.2', '加了兜底'],
    ],
  );
  assert.match(PrdDoc.logTable(list).split('\n')[2], /v0\.2/);
});

test('待确认可以逐条采纳，表格里只显示那一格', () => {
  const sections = PrdDoc.merge([], [
    { name: '项目背景', body: '先查库。查不到就停下【待确认】。再打分，按平均算。【待确认】' },
    { name: '功能规划', body: '| 编号 | 功能 | 程度 |\n| --- | --- | --- |\n| F2 | 低分标记 | 高亮，排最前【待确认】 |' },
  ]);
  assert.match(sections[0].body, /查不到就停下。【待确认】再打分/);
  assert.deepEqual(
    PrdDoc.marks(sections).map((m) => m.text),
    ['查不到就停下。', '再打分，按平均算。', 'F2 低分标记：高亮，排最前'],
  );
  const one = PrdDoc.accept(sections, 0);
  assert.equal(PrdDoc.marks(one).length, 2);
  assert.equal(PrdDoc.marks(PrdDoc.accept(sections, 'all')).length, 0);
  assert.equal(PrdDoc.marks(sections).length, 3);
  assert.ok(!PrdDoc.tidy('```markdown\n写介绍【待确认】\n```').includes(MARK));
});

test('分步结果缺章节、缺小节或太短就要求重写，后一步不能覆盖前面写好的', () => {
  assert.throws(() => readPart('## 功能规划\n太短', 1), /缺少「功能规划」/);
  assert.throws(() => readPart('## 功能规划\n这一章有足够长的内容，但是没有分小节。', 1), /缺少小节「主流程、功能清单、本版不做」/);
  const text = reply([{ content: '资深 AI 产品经理 现在只写第 5 步' }, { content: '{}' }]).content;
  const out = readPart('## 项目背景\n想把前面写好的背景改掉，这不应该生效。\n\n' + text, 4);
  assert.deepEqual(
    out.sections.map((s) => s.name),
    ['验收标准', '兜底策略', '名词解释'],
  );
  assert.equal(out.questions.length, 2);
  const first = readPart(reply([{ content: '资深 AI 产品经理 现在只写第 1 步' }, { content: '{}' }]).content, 0);
  assert.equal(first.name, '异地特色菜介绍');
  assert.deepEqual(first.remember[1], { title: '低分怎么显示', value: '低于 3.0 分高亮' });
  assert.ok(!first.sections[0].body.includes('<记住'));
  assert.deepEqual(readPart('无。', 3).sections, []);
  assert.throws(() => readPart('这个产品用到了模型，要好好设计。', 3), /格式/);
});

test('问题最多三个，每个至少两个不同选项', () => {
  const body = [1, 2, 3, 4].map((n) => `问题：第 ${n} 个？\n- 做法甲\n- 做法乙${MARK}`).join('\n');
  const list = questions(body + '\n问题：只有一个选项？\n- 只有这个');
  assert.equal(list.length, 3);
  assert.deepEqual(list[0].options, ['做法甲', '做法乙']);
  const long = '问题：谁来改？\n- 正文里已经采用的做法：运营改\n- 另一种做法：退回重写';
  assert.deepEqual(questions(long)[0].options, ['运营改', '退回重写']);
  assert.equal(questions('问题：选项重复？\n- 一样\n- 一样').length, 0);
});

test('按行修改时，没点到的行一字不动', () => {
  const sections = [
    { name: '项目背景', body: '一句话目标。\n\n- 甲\n- 乙' },
    { name: '验收标准', body: '| 编号 | 结果 |\n| --- | --- |\n| 1 | 150 到 300 字 |\n| 2 | 有出处 |' },
  ];
  const { text } = PrdDoc.number('测试', sections);
  assert.match(text, /^# 测试\n\n## 一、项目背景\n\n\[1\] 一句话目标。\n\n\[2\] - 甲\n\[3\] - 乙/);
  const edit = (s) => readEdit('<回复>好</回复>' + s, sections).sections;
  assert.deepEqual(
    edit(
      '<改 行="3" 原="- 乙">[3] - 乙改了</改><加 行="7" 原="| 2 | 有出处">[8] | 3 | 新增 |</加><加 行="1" 原="一句话目标">再补一段。</加>',
    ),
    [
      { name: '项目背景', body: '一句话目标。\n\n再补一段。\n\n- 甲\n- 乙改了' },
      { name: '验收标准', body: sections[1].body + '\n| 3 | 新增 |' },
    ],
  );
  assert.equal(edit('<改 行="2" 原="- 甲"></改>')[0].body, '一句话目标。\n\n- 乙');
  assert.throws(() => edit('<改 行="2">没写完'), /没有写完整/);
  assert.throws(() => edit('<改 行="2-3" 原="- 甲">x</改>'), /一次一行/);
  assert.throws(() => edit('<改 行="2" 原="甲">x</改><改 行="2" 原="甲">y</改>'), /改了两次/);
  assert.throws(() => edit('<章节 名="项目背景">新</章节><改 行="1" 原="一句话">x</改>'), /改了两遍/);
  assert.throws(() => edit('<改 行="99" 原="没有这句话">x</改>'), /对不上/);
  assert.throws(() => edit('<加 行="7" 原="| 2 | 有出处">| 3 | 多 | 一列 |</加>'), /列数/);
  // 行号报错时，按抄下来的开头找回那一行。
  assert.ok(edit('<加 行="1" 原="| 2 | 有出处">| 3 | 低分 |</加>')[0].body.endsWith('| 3 | 低分 |'));
});

test('自查时个别地方对不上原文，跳过那几处并说明，其余照改；引号写成 &quot; 也认得', () => {
  const sections = [{ name: '功能规划', body: '第一条是五分制\n第二条是十分制\n```json\n{\n  "来历": 4\n}\n```' }];
  const raw = `<回复>改了 3 处。</回复>
<改 行="3" 原="第二条是十">第二条是五分制</改>
<改 行="99" 原="正文里没有这句">随便</改>
<改 行="6" 原="  &quot;来历&quot;: 4">  &quot;来历与地域&quot;: 4</改>`;
  assert.throws(() => readEdit(raw, sections, { linesOnly: true }), /对不上/);
  const r = readEdit(raw, sections, { linesOnly: true, skip: true });
  assert.equal(r.missed, 1);
  assert.equal(r.sections[0].body, '第一条是五分制\n第二条是五分制\n```json\n{\n  "来历与地域": 4\n}\n```');
});

test('代码块里加行不会多出空行', () => {
  const sections = [{ name: 'Agent 设计', body: '#### 写介绍\n```markdown\n# Role\n你是编辑。\n```\n后面一段。' }];
  const out = readEdit('<回复>好</回复><加 行="4" 原="你是编辑">只写有依据的。</加>', sections).sections[0];
  assert.match(out.body, /你是编辑。\n只写有依据的。\n```/);
});

test('可以只重写一个小节，其他小节原样留着', () => {
  const sections = [
    { name: '项目背景', body: '### 需求背景\n\n旧背景\n\n### 项目目标\n\n旧目标' },
    { name: '功能规划', body: '### 主流程\n\n旧流程' },
  ];
  const out = readEdit(
    '<回复>改好了【待确认】</回复><章节 名="1.2 项目目标">\n### 项目目标\n新目标\n</章节><变更>改了目标</变更><记住 名="目标">新目标</记住>',
    sections,
  );
  assert.equal(out.reply, '改好了');
  assert.deepEqual(out.sections, [{ name: '项目背景', body: '### 需求背景\n\n旧背景\n\n### 项目目标\n\n新目标' }]);
  assert.equal(out.note, '改了目标');
  assert.deepEqual(out.remember, [{ title: '目标', value: '新目标' }]);
  assert.throws(() => readEdit('<章节 名="主流程">新\n（其余不变）</章节>', sections), /省略了原文/);
  assert.equal(readEdit('<章节 名="主流程">其他内容不变时提示用户</章节>', sections).sections.length, 1);
  const more = readEdit('<回复>加一章</回复><章节 名="十、风险">\n| 风险 | 应对 |\n</章节>', sections).sections;
  assert.equal(more[0].name, '风险与应对');
  const own = readEdit('<章节 名="数据看板">放三个数</章节>', [...sections, { name: '数据与知识库', body: '甲' }]);
  assert.deepEqual(own.sections, [{ name: '数据看板', body: '放三个数' }]);
  assert.equal(readEdit('<章节 名="风险">x</章节>', sections, { free: true }).sections[0].name, '风险');
});

test('让助手另写一份文档时，不动正文', () => {
  const out = readEdit('<回复>好</回复><新文档 名="竞品分析">重点看出处</新文档>', [{ name: '项目背景', body: '甲' }]);
  assert.deepEqual(out.create, { title: '竞品分析', ask: '重点看出处' });
  assert.deepEqual(out.sections, []);
});

test('只是提问或让人检查时，模型就算给了改动也不采用', async () => {
  for (const s of ['还缺什么？帮我检查一遍', '站在研发角度挑问题', '为什么 3.0 不高亮？', '这样合理吗', '这个项目还差什么？'])
    assert.ok(asks(s), s);
  for (const s of ['检查一遍，有问题直接改', '整份精简一点', '人工打分也放到这一期，改分要有原因', '就按你说的改'])
    assert.ok(!asks(s), s);
  const p = project();
  p.mainPrd.sections = [{ name: '项目背景', body: '目标' }];
  const out = await revise({ project: p, message: '还缺什么？帮我检查一遍', wait, request: model() });
  assert.equal(out.ask, true);
  assert.deepEqual(out.sections, []);
  assert.ok(!out.reply.includes('不该生效'));
});

test('初稿分步写，后一步能看到前面的正文，最后核对一遍并只改有问题的那一行', async () => {
  const seen = [],
    events = [],
    options = [];
  const out = await draft({
    project: project(),
    wait,
    progress: (e) => events.push(e),
    request: model(seen, options),
  });
  assert.deepEqual(new Set(seen.map((r) => r.kind)), new Set(['step1', 'step2', 'step3', 'step4', 'step5', 'check']));
  assert.match(seen[0].input.用户说过的话.join(), /不要直接编/);
  assert.match(seen[4].input.已写好的部分, /检索后生成/);
  assert.deepEqual(options.map((o) => o.lane || 0).sort(), [0, 0, 0, 0, 0, 1]);
  for (const name of CORE) assert.ok(out.sections.some((s) => s.name === name), name);
  assert.deepEqual(events.filter((e) => e.type === 'part').map((e) => e.index).sort(), [0, 1, 2, 3, 4]);
  assert.equal(out.check.sections.length, 1);
  assert.match(out.check.sections[0].body, /\| 3 \| 总分正好 3\.0 \| 打开结果列表 \| 不高亮 \|/);
});

test('连接失败自动重试，接着写不会重写前面的步骤，核对失败不丢正文', async () => {
  const p = project();
  let calls = 0;
  const events = [],
    good = model();
  await draft({
    project: p,
    wait,
    progress: (e) => {
      events.push(e.type);
      if (e.type === 'part') p.mainPrd.sections = PrdDoc.merge(p.mainPrd.sections, e.sections);
    },
    request: async (...x) => {
      if (++calls === 2) throw Error('模型服务返回 HTTP 503');
      return good(...x);
    },
  });
  assert.equal(calls, 7);
  assert.ok(events.includes('retry'));
  p.mainPrd.sections = PrdDoc.merge(p.mainPrd.sections, [{ name: '项目背景', body: '我手改过的背景' }]);
  const seen = [];
  const out = await draft({
    project: p,
    done: [0, 1, 2, 3],
    wait,
    request: async (...x) => {
      if (x[1][0].content.includes('从头到尾核对')) throw Error('模型服务返回 HTTP 401');
      return model(seen)(...x);
    },
  });
  assert.deepEqual(seen.map((r) => r.kind), ['step5']);
  assert.equal(out.check.failed, true);
  assert.equal(out.sections.find((s) => s.name === '项目背景').body, '我手改过的背景');
});

test('模型两次都漏了小节时，用已有的内容接着写', async () => {
  const good = model();
  let second = 0;
  const out = await draft({
    project: project(),
    wait,
    request: async (...x) => {
      if (!x[1][0].content.includes('现在只写第 2 步')) return good(...x);
      second++;
      return { content: '## 功能规划\n### 功能清单\n| 编号 | 功能 |\n| --- | --- |\n| F1 | 检索后生成 |\n| F2 | 低分标记 |' };
    },
  });
  assert.equal(second, 2);
  assert.match(out.sections.find((s) => s.name === '功能规划').body, /低分标记/);
  assert.ok(out.sections.some((s) => s.name === '兜底策略'));
});

test('密钥错误不重试，停止后立即结束', async () => {
  let calls = 0;
  await assert.rejects(
    draft({
      project: project(),
      wait,
      request: async () => {
        calls++;
        throw Error('模型服务返回 HTTP 401，请检查地址、密钥、额度和模型名称');
      },
    }),
    /401/,
  );
  assert.equal(calls, 1);
  const stop = new AbortController();
  await assert.rejects(
    draft({
      project: project(),
      wait,
      signal: stop.signal,
      request: async () => {
        calls++;
        stop.abort();
        throw Error('fetch failed');
      },
    }),
  );
  assert.equal(calls, 2);
});

test('问过一次后重写不再提问', async () => {
  const p = project();
  p.mainPrd.asked = true;
  const events = [],
    systems = [],
    good = model();
  await draft({
    project: p,
    wait,
    progress: (e) => events.push(e),
    request: async (...x) => {
      systems.push(x[1][0].content);
      return good(...x);
    },
  });
  assert.ok(!systems.join().includes('最多 3 个问题'));
  assert.deepEqual(events.find((e) => e.type === 'part' && e.index === 4).questions, []);
});

test('普通文档一步写完，章节名自己定，写的时候看得到 PRD', async () => {
  const p = project({ docs: [{ id: 'd1', title: '竞品分析', kind: 'doc', sections: [] }] });
  p.mainPrd.sections = [{ name: '项目背景', body: '涮牛肚的来历常写错' }];
  const seen = [];
  const out = await draft({ project: p, doc: p.docs[0], ask: '重点看出处', wait, request: model(seen) });
  assert.equal(seen.length, 1);
  assert.match(seen[0].input.主PRD, /涮牛肚/);
  assert.equal(seen[0].input.这份文档的要求, '重点看出处');
  assert.deepEqual(out.sections.map((s) => s.name), ['看哪几家', '怎么判断']);
});

const full = { scope: '做', who: '运营', when: '每周三', now: '人工查', pain: '太慢', want: '3 分钟' };
test('捋需求时读出场景和问题，没说过的留空，不带推荐', () => {
  const r = readScout(
    `<项目名>菜品介绍</项目名>
<回复>看到两个场景。</回复>
<场景 名="上架前写介绍" 本期="做">
谁：运营，一个人管 40 家店
什么时候：（还没说）
**现在怎么做**：先问大模型
再逐条上网查
卡在哪：待确认
想要的结果：
还差：错了会怎样
</场景>
<场景 名="主管抽查" 本期=""></场景>
<问题 场景="上架前写介绍">
问：上一次写错是什么情况？
为什么：看清代价
例：把烧饼写成北京的
问：先保哪个？
- 先保准（推荐）
- 先保快
- 没想好
问：要不要导出？
- 要
</问题>`,
  );
  const [a, b] = PrdDoc.mergeScenes([], r.scenes);
  assert.equal(r.name, '菜品介绍');
  assert.equal(a.who, '运营，一个人管 40 家店');
  assert.equal(a.now, '先问大模型 再逐条上网查');
  assert.deepEqual(PrdDoc.sceneGaps(a), ['什么时候', '卡在哪', '想要的结果', '错了会怎样']);
  assert.equal(PrdDoc.sceneGaps(b).length, 6);
  assert.equal(r.focus, '上架前写介绍');
  assert.equal(r.done, false);
  assert.deepEqual(
    r.questions.map((q) => q.options),
    [[], ['先保准', '先保快'], []],
  );
  assert.equal(r.questions[0].sample, '把烧饼写成北京的');
  assert.throws(() => readScout('<回复>好</回复><场景 名="甲" 本期="做">谁：运营'), /没有写完整/);
  assert.throws(() => readScout('<回复>好</回复>'), /没有列出场景/);
});

test('有场景没想清楚、或没和用户当面捋过，模型不能自己收工', () => {
  const stop = '<回复>都清楚了。</回复><捋完>帮运营写介绍</捋完>';
  const lack = { scenes: [{ name: '甲', ...full, talked: true, want: '' }], round: 2 };
  assert.throws(() => readScout(stop, lack), /「甲」还缺：想要的结果/);
  const again = readScout(stop, lack, true);
  assert.equal(again.done, false);
  assert.equal(again.focus, '甲');
  assert.match(again.questions[0].q, /做到什么程度/);
  const quiet = { scenes: [{ name: '甲', ...full, talked: true }, { name: '乙', ...full }], round: 2 };
  assert.throws(() => readScout(stop, quiet), /「乙」还没和用户当面捋过/);
  assert.match(readScout(stop, quiet, true).questions[0].q, /上一次/);
  const clear = { scenes: [{ name: '甲', ...full, talked: true }, { name: '乙', scope: '以后' }], round: 2 };
  assert.equal(readScout(stop, clear).done, true);
});

test('捋需求有轮数上限，最后一轮一定收尾', () => {
  assert.equal(PrdDoc.scoutLimit({ scenes: [] }), 5);
  assert.equal(PrdDoc.scoutLimit({ scenes: Array(4).fill(full) }), 7);
  assert.equal(PrdDoc.scoutLimit({ scenes: Array(20).fill(full) }), 8);
  assert.equal(PrdDoc.scoutLimit({ scenes: [{ scope: '以后' }], extra: 3 }), 8);
  const r = readScout('<回复>先到这。</回复><问题 场景="甲">\n问：还有吗？\n</问题>', {
    scenes: [{ name: '甲', ...full }],
    round: 5,
  });
  assert.equal(r.done, true);
  assert.deepEqual(r.questions, []);
});

test('助手推测的内容不算说清，用户说过或认可才算', () => {
  const heard = { said: '运营每周三上新，要写菜品介绍，经常写错', message: '运营每周三上新，要写菜品介绍，经常写错' };
  const one = (body, scenes = [], h = heard) => {
    const r = readScout('<回复>好。</回复><场景 名="甲" 本期="做">' + body + '</场景><问题 场景="全部">\n问：还有谁用？\n</问题>', { scenes, round: 1 }, false, h);
    return PrdDoc.mergeScenes(scenes, r.scenes)[0];
  };
  // 编的一套，标没标“猜”都要认出来
  const a = one('\n谁：运营\n什么时候：每周三上新\n现在怎么做：猜：先问大模型【待确认】\n卡在哪：没人拦得住，主管也看不出依据\n想要的结果：三分钟出稿【待确认】\n');
  assert.deepEqual(a.guess, ['now', 'pain', 'want']);
  assert.equal(a.now, '先问大模型');
  assert.equal(a.want, '三分钟出稿');
  assert.deepEqual(PrdDoc.sceneGaps(a), ['现在怎么做', '卡在哪', '想要的结果']);
  assert.match(PrdDoc.scenesText([a]), /现在怎么做：猜：先问大模型（用户还没确认）/);
  // 原样再写一遍不算认可，问过他、他认了才算
  const b = one('\n现在怎么做：先问大模型\n卡在哪：没人拦得住，主管也看不出依据\n', [a], { said: '', message: '现在怎么做？我猜是：先问大模型\n→ 对' });
  assert.deepEqual(b.guess, ['want', 'pain']);
  // 用户让助手定的，才能带待确认
  assert.deepEqual(one('\n想要的结果：三分钟出稿【待确认】\n', [], { said: '', message: '没想好，你替我定' }).guess, []);
  // “还没说”混在内容里，不能当成说清了
  const c = one('\n谁：运营（管多少家店还没说）\n说定的：每周三上新\n');
  assert.equal(c.who, '运营');
  assert.equal(c.gap, '管多少家店');
  assert.equal(c.note, '每周三上新');
});

test('一轮里漏问的几项由程序补上，最多三题，猜的直接让用户点头', () => {
  const scenes = [{ name: '甲', scope: '做', who: '运营', when: '每周三', guess: ['when'] }];
  const r = readScout('<回复>好。</回复><问题 场景="甲">\n问：现在怎么弄？\n问的是：现在怎么做、卡在哪\n例：比如：先问大模型\n</问题>', { scenes, round: 1 });
  assert.equal(r.questions.length, 3);
  assert.equal(r.questions[0].sample, '先问大模型');
  assert.deepEqual(r.questions[1].options, ['我猜是：每周三']);
  assert.match(r.questions[2].q, /做到什么程度/);
  assert.ok(!('about' in r.questions[0]));
});

test('一个场景捋满两轮就换下一个没捋过的', () => {
  const scenes = [{ name: '甲', ...full, talked: 2 }, { name: '乙', scope: '做', who: '主管' }],
    raw = '<回复>好。</回复><问题 场景="甲">\n问：还有别的例外吗？\n</问题>';
  assert.throws(() => readScout(raw, { scenes, round: 3 }), /「甲」已经捋了两轮，这一轮换「乙」/);
  const r = readScout(raw, { scenes, round: 3 }, true);
  assert.equal(r.focus, '乙');
  assert.match(r.questions[0].q, /什么时候会碰到/);
  assert.equal(readScout(raw, { scenes: [scenes[0]], round: 3 }).focus, '甲');
});

test('没提到的场景和已经填好的内容原样留着，可以改名和去掉', () => {
  const old = [
    { name: '甲', ...full, gap: '多久一次' },
    { name: '乙', ...full },
    { name: '丙', ...full },
  ];
  const next = PrdDoc.mergeScenes(old, [
    { name: '甲甲', from: '甲', when: '每周五', who: '' },
    { name: '丙', from: '', drop: true },
  ]);
  assert.deepEqual(
    next.map((s) => s.name),
    ['甲甲', '乙'],
  );
  assert.equal(next[0].who, '运营');
  assert.equal(next[0].when, '每周五');
  assert.equal(next[0].gap, '');
  assert.equal(old[0].name, '甲');
});

test('只有明说要直接写才跳过捋需求，回答里提到“写”不算', () => {
  for (const s of ['直接写', '不用问我这么多，直接帮我写', '先写一版再说', '好了，写吧', '别问了', '写 PRD', '跳过'])
    assert.ok(PrdDoc.hurry(s), s);
  for (const s of [
    '运营可以写备注',
    '不用问店长',
    '先别开始写',
    '直接写进表格里',
    '可以',
    '没有',
    '跳过没有图片的菜',
    '先出库再上架',
    '',
  ])
    assert.ok(!PrdDoc.hurry(s), s);
});

test('捋需求时带上场景、上一轮的问题和还没捋过的，只读不写', async () => {
  const seen = [],
    p = project();
  p.mainPrd.chat.push({ who: 'a', text: '先对清单' }, { who: 'u', text: '先捋甲' });
  p.mainPrd.scout = {
    scenes: [{ name: '甲', ...full, talked: true }, { name: '乙', scope: '', who: '主管' }],
    round: 1,
    questions: [{ q: '先捋哪个？', options: [] }],
    focus: '',
  };
  const before = structuredClone(p),
    r = await scout({
      project: p,
      message: '先捋甲',
      config: {},
      wait,
      request: async (_, messages) => {
        seen.push(JSON.parse(messages[1].content));
        return { content: '<回复>好。</回复><问题 场景="乙">\n问：主管多久看一次？\n例：每周五\n</问题>' };
      },
    });
  assert.deepEqual(p, before);
  assert.equal(seen[0].还没和用户当面捋过的, '乙');
  assert.match(seen[0].刚才问用户的, /先捋哪个/);
  assert.match(seen[0].需求场景, /【乙】本期：还没定[\s\S]*什么时候：（还没说）/);
  assert.equal(seen[0].用户这次说, '先捋甲');
  assert.equal(r.focus, '乙');
});

test('旧稿里标着待确认的是助手编的，不能算用户说过', async () => {
  const p = project();
  const go = (old) =>
    scout({
      project: p,
      message: '',
      old,
      config: {},
      wait,
      request: async () => ({
        content: '<回复>好。</回复><场景 名="甲" 本期="做">\n什么时候：每逢周四盘点库存\n</场景><问题 场景="全部">\n问：还有谁用？\n</问题>',
      }),
    });
  assert.deepEqual((await go('| 每逢周四盘点库存【待确认】 |')).scenes[0].guess, ['when']);
  assert.deepEqual((await go('| 每逢周四盘点库存 |')).scenes[0].guess, []);
});

test('场景捋完后写初稿，场景要带进去，不再另外提问', async () => {
  const run = async (scenes) => {
    const seen = [],
      p = project();
    p.mainPrd.scout = { scenes, round: 3, questions: [], focus: '', done: true };
    let ask;
    const r = await draft({
      project: p,
      config: {},
      wait,
      request: model(seen),
      progress: (e) => e.type === 'part' && e.questions && (ask = e.questions),
    });
    return { r, seen, ask };
  };
  const clear = await run([{ name: '上架前写介绍', ...full, talked: true }]);
  assert.ok(clear.seen.every((x) => /上架前写介绍/.test(x.input.需求场景)));
  assert.deepEqual(clear.ask, []);
  assert.ok(!clear.seen.some((x) => x.system?.includes('最多 3 个问题')));
  assert.match(clear.r.sections.find((s) => s.name === '项目背景').body, /需求场景/);
});

test('修改时带上当前正文、最近的对话和用户在看的页面', async () => {
  const p = project();
  await draft({
    project: p,
    wait,
    progress: (e) => {
      if (e.type === 'part') p.mainPrd.sections = PrdDoc.merge(p.mainPrd.sections, e.sections);
    },
    request: model(),
  });
  const seen = [];
  p.mainPrd.chat.push({ who: 'a', text: '初稿写好了' }, { who: 'u', text: '低分退回重写' });
  const out = await revise({ project: p, message: '低分退回重写', place: '项目总览', wait, request: model(seen) });
  assert.equal(seen[0].input.用户这次说, '低分退回重写');
  assert.equal(seen[0].input.用户所在的页面, '项目总览');
  assert.match(seen[0].input.当前正文, /## 三、功能规划/);
  assert.match(seen[0].input.最近的对话.join(), /初稿写好了/);
  assert.deepEqual(out.sections.map((s) => s.name), ['功能规划']);
  assert.equal(out.note, '低分改为自动退回重写');
});

test('上传的资料放得下就给全文，放不下就挑最相关的几段', () => {
  const noise = '天气晴朗，适合出门散步，路上遇到很多人。'.repeat(400);
  const ev = (title, text) => ['e', title, '访谈', text, '', { original: text }];
  const p = project({ ev: [ev('短资料', '准确率要到 85%')] });
  assert.deepEqual(PrdDoc.passages(p, '准确率', 5000), [{ 资料: '短资料', 内容: '准确率要到 85%' }]);
  p.ev.push(ev('长资料', noise + '\n菜品来历要逐条核对出处，写错会被投诉。\n' + noise));
  const got = PrdDoc.passages(p, '菜品介绍的出处怎么核对', 3000);
  const long = got.find((f) => f.资料.startsWith('长资料'));
  assert.match(long.资料, /节选/);
  assert.match(long.内容, /逐条核对出处/);
  assert.ok(got.reduce((n, f) => n + f.内容.length, 0) <= 3000);
  assert.match(JSON.stringify(brief(p).用户上传的资料), /短资料/);
});

test('旧对话的选择带着问题一起读，口令不算想法', () => {
  const p = project({
    mainPrd: undefined,
    threads: {
      p_0: {
        key: 'p',
        n: 0,
        turns: [
          ['a', '按哪种方式验收？\n选项 A｜人工核对\n选项 B｜自动评分'],
          ['u', '我选择 A「人工核对」。请按这一项继续核对并写 PRD。'],
          ['u', '帮我写一份 PRD'],
        ],
      },
    },
  });
  const { said } = PrdDoc.material(p);
  assert.equal(said.length, 1);
  assert.match(said[0], /按哪种方式验收[\s\S]*人工核对/);
  assert.ok(PrdDoc.hasIdea(p));
  assert.ok(!PrdDoc.hasIdea(project({ mainPrd: { sections: [], chat: [{ who: 'u', text: '帮我写一份 PRD' }] } })));
  assert.deepEqual(brief(p).用户说过的话, said);
});

test('正文画成表格、高亮块和代码块，不执行里面的 HTML', () => {
  const html = DocView.html(
    [
      '### 需求背景',
      '> 📌 先保证**不写错**',
      '| 版本 | 日期 | 变更内容 |',
      '| --- | --- | --- |',
      '| v0.1 | 2026-12-29 | 初稿 |',
      '',
      '<img src=x onerror=alert(1)> [官网](https://example.com) [坏链接](javascript:alert(1))',
      '```markdown',
      '# Role <b>',
      '```',
    ].join('\n'),
    { num: 2 },
  );
  assert.match(html, /data-sub="2\.1 需求背景"/);
  assert.match(html, /<aside class="callout pin">.*<strong>不写错<\/strong>/);
  assert.match(html, /<td class="tight"[^>]*>2026-12-29<\/td><td data-ln="4" data-col="2">初稿/);
  assert.match(html, /# Role &lt;b&gt;/);
  assert.ok(!/<img|href="javascript|data-do="main\.link:javascript/.test(html));
  assert.match(html, /main\.link:https:\/\/example\.com/);
});

test('流程图文字里有括号、斜杠时补上引号，去掉样式行', () => {
  const out = DocView.repair(
    'flowchart TD\n  A[输入菜名（可带地域）] --> B{库里有(这道)菜?}\n  B -->|有/没有| C["已有引号"]\n  style A fill:#f00',
  );
  assert.match(out, /A\["输入菜名（可带地域）"\] --> B\{"库里有\(这道\)菜\?"\}/);
  assert.match(out, /-->\|"有\/没有"\| C\["已有引号"\]/);
  assert.ok(!out.includes('style'));
});

test('模型边写边返回，服务不支持时也能用普通方式读', async (t) => {
  let stream = true,
    cut = false;
  const server = http.createServer(async (req, res) => {
    for await (const _ of req);
    if (!stream) return res.end(JSON.stringify({ choices: [{ message: { content: '普通返回' }, finish_reason: 'stop' }] }));
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (x) => res.write('data: ' + JSON.stringify(x) + '\n\n');
    send({ choices: [{ delta: { role: 'assistant', content: '边写' } }] });
    await new Promise((done) => setTimeout(done, 260));
    send({ choices: [{ delta: { content: '边看' } }] });
    if (!cut) send({ choices: [{ delta: {}, finish_reason: 'stop' }] });
    res.end(cut ? '' : 'data: [DONE]\n\n');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const config = { base: 'http://127.0.0.1:' + server.address().port + '/v1', model: 'm', key: 'k' };
  const call = async () => {
    const seen = [];
    const out = await completion(config, [{ role: 'user', content: '写' }], [], AbortSignal.timeout(5000), {
      onText: (s) => seen.push(s),
    });
    return { content: out.content, seen };
  };
  assert.deepEqual(await call(), { content: '边写边看', seen: ['边写', '边写边看'] });
  cut = true;
  await assert.rejects(call(), /响应不完整/);
  stream = false;
  assert.equal((await call()).content, '普通返回');
});
