import test from 'node:test';
import assert from 'node:assert/strict';
import Advisor from '../ui/advisor.js';
import Documents from '../ui/documents.js';
import { dispatch } from '../src/auto.mjs';
import { scope } from '../src/workflow.mjs';

function draft(message, opt = {}) {
  const t = {
    draftId: 'current',
    items: [{ title: '项目名称', value: '' }],
    turns: [['u', message]],
    ...opt,
  };
  return { ws: 0, drafts: [t], parked: [[{ draftId: 'old', outputs: [{ id: 'saved', text: '不能读取' }] }]] };
}
function run(message, reply, autoSkills = true) {
  const task = scope(draft(message), { intake: true, draftId: 'current' }, []);
  return dispatch({
    task,
    config: { skills: [], model: 'fixture', autoSkills },
    request: async (_, m) => {
      if (m[0].content.includes('任务路由器')) return { content: '{"mode":"page","plan":[]}' };
      assert.match(m[0].content, /第一次做产品/);
      return { content: reply };
    },
  });
}
test('恢复草案时只接受当前会话里的文档引用', () => {
  const s = draft('续写', { outputs: [{ id: 'new', text: '选中正文' }] });
  assert.throws(() => scope(s, { intake: true, draftId: 'old' }, []), /已切换/);
  assert.equal(scope(s, { intake: true, document: { saved: 'saved' } }, []).input.activeDocument, undefined);
  assert.equal(
    scope(s, { intake: true, document: { saved: 'new' } }, []).input.activeDocument.text,
    '选中正文',
  );
});
test('拿不准时只给选择，不更新建项信息；问法只保留一句日常问题', async () => {
  const reply = '先试一次。\n选项 A｜先看时间｜容易观察。\n选项 B｜检查错漏｜更细致。';
  const r = await run('不知道怎么定目标，你给我建议', reply);
  assert.equal(r.mode, 'chat');
  assert.deepEqual(r.values, []);
  assert.deepEqual(
    Advisor.options(r.reply).map((x) => x.title),
    ['先看时间', '检查错漏'],
  );
  const q = await run(
    '我想做访谈助手',
    JSON.stringify({ reply: '提效指标的基线是多少？验收口径呢？', values: ['建议先做语音识别'] }),
  );
  assert.equal(q.values[0], '');
  assert.match(q.reply, /做一次大概要多久/);
  assert.doesNotMatch(q.reply, /口径|基线/);
  assert.equal(q.reply.split('？').length, 2);
});
test('开关自动 Skill 都只把正文交给预览，方案建议独立返回', async () => {
  for (const auto of [true, false]) {
    const r = await run(
      '帮我写一份 PRD，其他想法给我建议',
      '<正文># 产品需求\n\n首版支持查原话。</正文><建议>可以试试录音。</建议>',
      auto,
    );
    assert.equal(r.artifacts[0].text, '# 产品需求\n\n首版支持查原话。');
    assert.equal(r.artifacts[0].advice, '可以试试录音。');
    assert.doesNotMatch(r.reply, /录音/);
  }
});
test('未区分正文、混入待定选项或仅给建议的回复不会生成可保存文档', async () => {
  for (const raw of [
    '# 混在一起\n我的建议：支持录音',
    '<正文># 已定\n## 建议\n增加录音</正文>',
    '<正文># 项目\n- **选项 A**｜录音</正文>',
    '<正文></正文><建议>请试用</建议>',
  ]) {
    const r = await run('起草项目立项书', raw);
    assert.equal(r.artifacts.length, 0);
    assert.equal(r.mode, 'chat');
    assert.ok(r.reply);
  }
});
test('整篇 Markdown 仅包含选中的做法，已有项目记忆保留，未定的章节留在讨论里', () => {
  const p = {
    name: '测试项目',
    d: [['访谈', '节约时间', '检索'], ['维持做法', '关键词', '自动摘要'], ['未核实']],
    ok: [0, 1],
    choice: 1,
    memory: [],
    ev: [],
    fs: [],
  };
  for (const doc of [Documents.chapter(p, 'p'), Documents.projectDoc(p, 0, [])]) {
    assert.match(doc.text, /^# 测试项目/);
    assert.match(doc.text, /关键词/);
    assert.doesNotMatch(doc.text, /维持做法|自动摘要|未核实|建议/);
  }
  p.ok = [];
  p.memory = [{ title: '项目目标', value: '两分钟找到原话' }];
  assert.match(Documents.chapter(p, 'p').text, /两分钟找到原话/);
  assert.doesNotMatch(Documents.chapter(p, 'p').text, /关键词/);
});
