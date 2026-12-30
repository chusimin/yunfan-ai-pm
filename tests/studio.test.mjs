import test from 'node:test';
import assert from 'node:assert/strict';
import Advisor from '../ui/advisor.js';
import Documents from '../ui/documents.js';
import { analyse, segments, extract } from '../src/research.mjs';
import { scope } from '../src/workflow.mjs';
test('空白、占位、待用户选择都不能通过写入检查，描述写报告的困难不是写作请求', () => {
  const labels = ['目标用户', '当前障碍', '用户任务'];
  for (const v of [
    '',
    undefined,
    '   ',
    '待补充',
    '【待用户补充】',
    '未明确（来源：项目）',
    '尚未确定',
    'TBD',
    '还没想好',
    '-',
    '用户任务',
  ])
    assert.equal(Advisor.gap(['研究员', '查询困难', v], labels), 2);
  assert.equal(Advisor.gap(['研究员', '查询困难', '写报告时核对原文'], labels), -1);
  assert.equal(Advisor.intent('研究员写报告的时候要反复翻页'), '');
  assert.equal(Advisor.intent('请写一份功能 PRD'), 'document');
  assert.deepEqual(Advisor.tasks(['待补充', '读访谈时标记原话', '读访谈时标记原话', null]), []);
});
test('手改 Markdown 在结构化内容补充和 PRD 引用后保留，版本只汇总已选功能', () => {
  const p = {
    name: '访谈',
    version: 'V1.0',
    hist: [],
    ok: [],
    d: [[]],
    memory: [],
    fs: [
      { name: '书签', ok: [0], d: [['研究员', '翻页', '引用原话']], in: true },
      { name: '导出', ok: [], d: [], in: false },
    ],
  };
  const doc = Documents.chapter(p, 'f0');
  p.pages = { [doc.pageId]: { base: doc.base, text: doc.text + '\n\n## 格式\n\n只支持文本' } };
  p.fs[0].ok.push(1);
  p.fs[0].d.push(['快速查找', '2 分钟内', '试用']);
  for (const key of ['f0', 'v:V1.0']) {
    const result = Documents.prd(p, key);
    assert.match(result.text, /只支持文本/);
    assert.match(result.text, /2 分钟内/);
    assert.doesNotMatch(result.text, /导出/);
  }
  assert.throws(() => Documents.prd(p, 'f7'));
  assert.doesNotMatch(Documents.prd(p, 'v:V2.0').text, /研究员/);
});
test('建项 PRD 只允许具体版本，跨项目功能引用被拒绝', () => {
  const d = { items: [], turns: [['u', '帮我写 PRD']] };
  const state = { ws: 0, drafts: [d] };
  assert.throws(() => scope(state, { intake: true, prd: 'f0' }, []));
  assert.equal(scope(state, { intake: true, prd: 'v:V2.1' }, []).input.context.prd.version, 'V2.1');
});
test('长访谈分段编号，分析只保留可回查的原文片段', async () => {
  const text = '访谈里需要回查原话\n' + 'a'.repeat(18000) + '\n第二段的用户反馈';
  const { chunks, lines } = segments(text);
  assert.equal(chunks.length, 2);
  const signal = new AbortController().signal;
  const result = await analyse(
    text,
    async (m, i) => ({
      content: JSON.stringify({
        findings: [
          {
            category: '任务',
            line: i ? lines.length : 1,
            quote: i ? '用户反馈' : '需要回查原话',
            summary: '有效',
          },
          { line: 1, quote: '模型虚构内容', summary: '忽略' },
        ],
      }),
    }),
    signal,
  );
  assert.equal(result.length, 2);
  assert.equal(result[1].line, lines.length);
  await assert.rejects(
    analyse(text, async () => ({ content: '{"findings":[]}' }), signal),
    /核对/,
  );
});
test('只提取授权格式，不执行文档内容', async () => {
  const text = '访谈原文\n# 使用场景';
  const data = new TextEncoder().encode(text),
    signal = new AbortController().signal;
  assert.equal((await extract('访谈.md', data, signal)).text, text);
  await assert.rejects(extract('本地脚本.sh', data, signal), /请选择/);
});
