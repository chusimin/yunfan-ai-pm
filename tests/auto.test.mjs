import { test } from 'node:test';
import assert from 'node:assert/strict';
import { methods, methodText, dispatch, decodeRoute } from '../src/auto.mjs';
import { scope } from '../src/workflow.mjs';
const config = { model: 'fixture', skills: [] };
function project() {
  const t = { turns: [['u', '先整理反馈，再出评审稿']], values: [] };
  const p = {
    name: '访谈',
    id: 0,
    ws: 0,
    fs: [],
    ok: [],
    d: [[], [], []],
    focus: 'p',
    at: 0,
    threads: { p_0: t },
    memory: [{ title: '隐私', value: '不要进入路由' }],
    ev: [],
  };
  return scope({ ws: 0, ps: [p] }, { id: 0, key: 'p', n: 0, view: 'proposal' }, []);
}
const call = (plan, fn, extra = {}) =>
  dispatch({
    config,
    task: project(),
    signal: new AbortController().signal,
    request: async (c, m, t) =>
      m[0].content.includes('任务路由器') ? { content: JSON.stringify(plan) } : fn(m, t),
    ...extra,
  });
test('六个仓库方法、两个内置方法及选定参考文本可用', () => {
  assert.equal(methods.length, 8);
  assert.equal(methods.filter((m) => m.origin === 'AIPM-Skills').length, 6);
  for (const m of methods) {
    const body = methodText(m);
    assert.ok(body.length > 60);
    for (const r of m.refs) assert.ok(body.includes('## ' + r));
  }
});
test('拒绝不在白名单的名称、回环、超长计划和错误结构', () => {
  for (const ids of [['shell'], ['brd', 'brd'], ['brd', 'mrd', 'pm-edit'], [], ['../mrd']]) {
    assert.throws(() => decodeRoute(JSON.stringify({ mode: 'work', plan: ids }), methods));
  }
  assert.throws(() => decodeRoute('bad', methods));
  assert.throws(() => decodeRoute('{"mode":"ask","plan":[]}', methods));
});
test('明确任务覆盖当前立项章节，工具按需授权，先 MRD 再 PRD，保留草稿', async () => {
  let step = 0,
    grants = 0;
  const r = await call(
    { mode: 'work', plan: ['mrd', 'ai-agent-prd-writer'] },
    (m, t) => {
      const input = JSON.parse(m[1].content);
      assert.deepEqual(input.fields, []);
      if (!step++) {
        assert.match(m[0].content, /MRD Writer/);
        assert.ok(t.some((o) => o.name === 'evidence_read'));
        return { content: '<正文>上游分析稿</正文><建议>请检查来源</建议>' };
      }
      assert.equal(input.upstream, '上游分析稿');
      assert.ok(!t.some((o) => o.name === 'evidence_read'));
      assert.match(m[0].content, /module-specs/);
      return { content: '<正文># PRD\n验收路径</正文>' };
    },
    {
      approve: async (names, extra) => {
        grants++;
        return !!extra.document_read;
      },
    },
  );
  assert.equal(grants, 1);
  assert.equal(step, 2);
  assert.equal(r.steps, 3);
  assert.equal(r.artifacts[0].text, '上游分析稿');
  assert.deepEqual(r.values, []);
  assert.match(r.reply, /验收路径/);
});
test('拒绝额外读取，终止专业执行', async () => {
  const r = await call({ mode: 'work', plan: ['pm-edit'] }, () => assert.fail('should not execute'));
  assert.equal(r.declined, true);
});
test('澄清不执行、普通问题不调用读工具、不传记忆给路由', async () => {
  const r = await call({ mode: 'ask', plan: [], question: '比较哪两款产品？' }, () => assert.fail());
  assert.equal(r.steps, 1);
  let n = 0;
  const chat = await call({}, null, {
    request: async (c, m, t) => {
      assert.doesNotMatch(JSON.stringify(m), /不要进入路由/);
      assert.equal(t?.length || 0, 0);
      return { content: n++ ? '概念解释' : '{"mode":"chat","plan":[]}' };
    },
  });
  assert.equal(chat.reply, '概念解释');
  assert.deepEqual(chat.values, []);
});
test('无足够材料时停止后续工作，追问一个问题', async () => {
  const r = await call(
    { mode: 'work', plan: ['pm-compare', 'mrd'] },
    () => ({ content: '[待补充]先比较哪两款产品？' }),
    { approve: async () => true },
  );
  assert.equal(r.mode, 'ask');
  assert.equal(r.artifacts.length, 1);
});
test('停用方法无权执行，关闭自动路由时保持原有字段模式', async () => {
  await assert.rejects(
    call({ mode: 'work', plan: ['brd'] }, () => assert.fail(), {
      config: { ...config, disabledMethods: ['brd'] },
    }),
    /停用/,
  );
  const legacy = await call({}, () => ({ content: '{"reply":"字段模式","values":["用户"]}' }), {
    config: { ...config, autoSkills: false },
  });
  assert.equal(legacy.steps, 1);
  assert.equal(legacy.values[0], '用户');
});
test('导入 Skill 可独立选用，续接同一话题的上轮草稿', async () => {
  const r = await call(
    { mode: 'work', plan: ['custom-0'] },
    (m) => {
      assert.match(m[0].content, /自定义检查项/);
      assert.equal(JSON.parse(m[1].content).previousResult, '上轮概要');
      return { content: '<正文>完成检查</正文>' };
    },
    {
      task: { ...project(), previous: '上轮概要' },
      config: {
        ...config,
        skills: [{ enabled: true, name: 'my-review', description: '复核', content: '自定义检查项' }],
      },
    },
  );
  assert.equal(r.skill, 'my-review');
});
