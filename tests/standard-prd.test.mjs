import { test } from 'node:test';
import assert from 'node:assert/strict';
import Advisor from '../ui/advisor.js';
import { renderPRD, clarify, decode } from '../src/prd.mjs';
import { dispatch } from '../src/auto.mjs';
import sample from './prd-fixture.cjs';
import reviewSample from './review-fixture.cjs';
const context = { project: '访谈', prd: { feature: '书签' } };
const approved = {
  ok: true,
  project: '访谈',
  scope: '书签',
  task: '写报告时核对原话',
  acceptance: '两分钟内找到原话',
  conflict: '',
};
const generate = (responses, brief = {}, autoSkills = true) =>
  dispatch({
    task: {
      skill: { name: 'page' },
      input: { context, history: [], fields: [], message: '帮我输出书签的PRD', brief },
      reads: {},
      requirePrdScope: true,
    },
    config: { autoSkills, model: 'fixture', skills: [] },
    request: async () => {
      assert.ok(responses.length > 0, '不应继续调用模型');
      return { content: JSON.stringify(responses.shift()) };
    },
  });
test('飞书第300版全章顺序、标题级别、表格、引用和代码块，聊天建议不入正文', () => {
  const { text, advice } = renderPRD(sample(), context);
  assert.equal(text.match(/^# /gm).length, 1);
  assert.equal(text.match(/^### /gm).length, 9);
  assert.equal(text.match(/^\| ---/gm).length, 11);
  assert.equal(text.match(/^> /gm).length, 5);
  assert.deepEqual(
    text.match(/^## .+$/gm).map((x) => x.slice(3)),
    [
      '变更记录：',
      '一、项目概述',
      '二、团队成员',
      '三、技术选型',
      '四、功能清单',
      '五、知识库构建方案',
      '六、原话定位流程',
      '七、AI 评测方案',
      '八、后台 vs. 应用 （仅展示）',
      '九、接口清单',
      '十、风险与应对',
      '十一、核心数据指标',
      '十二、验收标准',
      '十三、原始资料',
    ],
  );
  assert.match(text, /\x60{3}text/);
  assert.match(text, /\| 风险 \| 概率 \| 影响 \| 应对措施 \|/);
  assert.ok(advice && !text.includes(advice));
  assert.doesNotMatch(text, /菜品|FRIDAY|美团/);
});
test('空字段、建议、标题注入、无效列、评分占比和范围矛盾都不能发布', () => {
  for (const patch of [
    { features: [] },
    { goal: '待确认' },
    { background: '\\n## 假章节'.replace('\\n', '\n') },
    { ui: '我建议先做入口' },
    { scores: [['事实', '10%', '分值', '4']] },
    { api: [['接口']] },
    { features: [['别的功能', '添加一条书签', 'P0']] },
    { acceptance: '' },
  ]) {
    assert.ok(renderPRD({ ...sample(), ...patch }, context).missing?.length);
  }
  assert.ok(renderPRD(sample(), context, { priorities: { 书签: 'P1' } }).missing.length);
  assert.ok(
    renderPRD(
      sample(),
      { project: '访谈', prd: { version: 'V1.0' } },
      { included: ['导出'], excluded: ['书签'] },
    ).missing.length,
  );
});
test('无知识库、无 AI 评测、无网络接口时保留章节和已知原因', () => {
  const data = sample();
  for (const k of [
    'sources',
    'sourcing',
    'stores',
    'cleaning',
    'images',
    'tags',
    'judge',
    'scores',
    'rules',
    'api',
  ])
    delete data[k];
  const { text } = renderPRD(
    { ...data, noKB: '仅在本地记录段落位置', noJudge: '人工对照段落编号', noApi: '操作仅涉及本机文件' },
    context,
  );
  assert.equal(text.match(/^## /gm).length, 14);
  assert.match(text, /不适用。人工对照段落编号/);
  assert.doesNotMatch(text, /undefined|未确定/);
});
test('项目不符不发请求，核对发现冲突、缺任务、缺验收或返回异常时不调用写作', async () => {
  assert.equal((await generate([], { mismatch: true })).steps, 0);
  for (const patch of [
    { project: '其他项目' },
    { scope: '其他功能' },
    { task: '' },
    { acceptance: '待补充' },
    { conflict: '前后不一致' },
    { ok: false },
    { ok: 'yes' },
  ]) {
    const result = await generate([{ ...approved, ...patch }]);
    assert.equal(result.mode, 'ask');
    assert.equal(result.artifacts.length, 0);
  }
});
test('自动选用开关都要先核对，再按模板排版，生成不全不能保存', async () => {
  for (const auto of [false, true]) {
    const r = await generate([approved, sample()], {}, auto);
    assert.equal(r.steps, 2);
    assert.equal(r.artifacts[0].template, 300);
    assert.equal((await generate([approved, { ...sample(), goal: '' }], {}, auto)).mode, 'ask');
  }
});
test('识别常见选项格式，保留普通步骤和代码示例，正确处理 Markdown 外壳', () => {
  assert.equal(Advisor.options('怎么选？\n1. 文字\n2. 录音\n3. 两者').length, 3);
  assert.equal(Advisor.options('**A.** 用文字\nB、用录音\nC：两者').length, 3);
  assert.equal(Advisor.options('1. 打开页面\n2. 输入内容\n3. 保存').length, 0);
  assert.equal(Advisor.options('\x60\x60\x60txt\nA. 打开\nB. 保存\n\x60\x60\x60').length, 0);
  assert.equal(Advisor.options(clarify({ question: '哪种？', choices: ['一种', '两种', '三种'] })).length, 3);
  assert.equal(Advisor.markdown('\x60\x60\x60markdown\n## 内容\n\x60\x60\x60'), '## 内容');
  assert.equal(Advisor.markdown('# 内容\\n\\n**重要**'), '# 内容\n\n**重要**');
  assert.deepEqual(decode('非法数据'), {});
});

test('缺负责人、溯源规则、接口或选型时可交付评审稿，保留权重、验收边界，建议不进正文', () => {
  const data = reviewSample();
  const scope = { project: '异地特色菜介绍', prd: { version: 'V1.0' } };
  const result = renderPRD(data, scope, {}, undefined, true);
  assert.ok(result.review);
  assert.ok(result.gaps.includes('资料如何选取和追溯'));
  assert.ok(result.gaps.includes('功能优先级'));
  assert.equal(result.text.match(/^\| ---/gm).length, 11);
  assert.equal(result.text.match(/^## /gm).length, 14);
  assert.match(result.text, /40%/);
  assert.match(result.text, /3.0 本身不触发/);
  assert.match(result.text, /85%，未实测/);
  assert.doesNotMatch(result.text, /undefined|待补充|待确认|建议评审|P0/);
  assert.ok(renderPRD(data, scope).missing);
});
test('预核通过后不为可选项重复提问，不因未排期强填优先级', async () => {
  const data = {
    ...sample(),
    sourcing: '',
    question: '负责人是谁？',
    features: [['书签', '点击返回原话', '']],
    api: [],
    team: [],
    scores: [['定位准确性', 100, '按编号核对', '未实测']],
  };
  const response = await generate([approved, data]);
  assert.equal(response.steps, 2);
  assert.ok(response.artifacts[0].review);
  assert.match(response.artifacts[0].text, /点击返回原话 \| —/);
  assert.doesNotMatch(response.artifacts[0].text, /负责人是谁/);
  const known = await generate([approved, data], { priorities: { 书签: 'P1' } });
  assert.match(known.artifacts[0].text, /点击返回原话 \| P1/);
});
test('评审稿仍检查功能、已定优先级、占比、核心内容和错误回复', async () => {
  for (const patch of [
    { features: [] },
    { features: [['书签', '点击查看原话', 'P2']] },
    { scores: [['定位', '60%', '正确', '']] },
    { acceptance: '' },
    { flow: '' },
    { background: '待定' },
  ]) {
    const result = await generate([approved, { ...sample(), ...patch }], { priorities: { 书签: 'P0' } });
    assert.ok(result.resumePrd);
    assert.equal(result.artifacts.length, 0);
  }
  const failed = await generate([approved, { question: '数据取舍和溯源原则' }]);
  assert.match(failed.reply, /重新生成/);
  assert.doesNotMatch(failed.reply, /溯源/);
});
