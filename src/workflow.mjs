import { contextFor } from './memory.mjs';
import Documents from '../ui/documents.js';
import Recall from '../ui/recall.js';
import rules from '../ui/rules.js';
export const catalog = [
  ['pm-intake', '对话建项', '提取名称、用户问题、目标、首版边界。未定内容保持为空，补录时另外核对获批人天。'],
  ['pm-opportunity', '问题与价值', '核对谁在什么场景遇到问题、基线、可验证目标和最小范围，标出未验证假设。'],
  [
    'pm-feasibility',
    '路径与可行性',
    '比较现状、轻量替代与 AI 方案的增量价值。检查样本可用性、失败方式、应对与停止条件。',
  ],
  [
    'pm-resourcing',
    '资源规划',
    '调用 capacity_check，按产品、研发、测试、业务计算缺口，给出验证与正式投入建议，缺单价不估现金。',
  ],
  [
    'pm-decision-brief',
    '立项汇报',
    '围绕风险、证据、选项和投入上限，形成一页建议并明确待拍板事项和复审条件。',
  ],
  ['pm-feature-scenario', '用户场景', '锁定具体用户和触发时刻、障碍、任务终点及例外，区分需求与解决方案。'],
  [
    'pm-acceptance',
    '目标与验收',
    '核对指标分母、阈值、失败定义、样本、观察周期和责任人。涉及 AI 时追问拒答、接管、延迟和成本。',
  ],
  [
    'pm-priority',
    '方案与优先级',
    '按目标贡献、依赖与可用人天比较取舍，指出本期最小闭环、被延后项和重新考虑的条件。',
  ],
  ['pm-module-design', '模块详设', '逐一明确模块输入输出、规则、权限、异常回退与可执行的验收用例。'],
  ['pm-review', '评审与复盘', '对照版本和验收标准，分开分析功能、模型和业务效果，列出阻塞项和建议负责人。'],
  ['pm-impact', '变更影响', '对比已确认内容与变化，列出可能受影响的功能、版本和需复审的事项。'],
  ['pm-research', '调研分析', '仅以项目提供的材料为证，注明来源、日期、适用边界、反例和仍待核实的问题。'],
].map(([name, description, content]) => ({ name, description, content }));
export const pages = {
  features: 7,
  prds: 7,
  docs: 7,
  document: 7,
  resource: 3,
  report: 4,
  decision: 4,
  experiment: 2,
  scope: 7,
  review: 9,
  tests: 9,
  outcome: 9,
  history: 10,
  research: 11,
  evidence: 11,
};
export function parseSkill(text, route) {
  if (!catalog.some((s) => s.name === route) || Buffer.byteLength(text) > 65536 || text.includes('\0'))
    throw Error('Skill 需为 64 KB 以内的 Markdown');
  const m = text
    .replace(/\r/g, '')
    .trim()
    .match(/^---\n([\s\S]+?)\n---\n([\s\S]+)$/);
  const prop = (k) =>
    m?.[1]
      .match(new RegExp('^' + k + ':\\s*(.+)$', 'm'))?.[1]
      .replace(/^['"]|['"]$/g, '')
      .trim();
  const name = prop('name'),
    content = m?.[2].trim();
  if (
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name || '') ||
    name.length > 64 ||
    !content ||
    content.length > 16000 ||
    !prop('description')
  )
    throw Error('请使用含 name、description 的 SKILL.md，名称用小写英文、数字和连字符，正文不超过 16000 字');
  return { name, content, description: prop('description').slice(0, 180), route, enabled: false };
}
export function scope(s, { id, key, n, intake, view, draftId, document, prd }, imports) {
  if (!s || s.out) throw Error('请进入工作区');
  let resources,
    t,
    idx,
    fields,
    values,
    context = { task: '对话建项', view: 'start' },
    reads = {};
  if (intake) {
    t = s.drafts[s.ws];
    if (!t || (draftId && t.draftId !== draftId)) throw Error('建项对话已切换');
    idx = 0;
    const items = t.items.slice(0, t.existing ? 5 : 4);
    fields = items.map((m) => m.title);
    values = items.map((m) => m.value);
  } else {
    const p = s.ps[id];
    if (!p || p.id !== id || p.stage === 7 || p.ws !== s.ws || p.focus !== key) throw Error('项目不可用');
    const f = key !== 'p',
      o = f ? p.fs[Number(key.slice(1))] : p;
    if (o.at !== n) throw Error('讨论已切换');
    t = p.threads[key + '_' + n];
    const advice =
      Object.hasOwn(pages, view) ||
      !!(document?.saved || document?.prd || document?.artifact || document?.prdDraft);
    idx = advice ? (pages[view] ?? 7) : (f ? [5, 6, 7, 8] : [1, 2, 2])[n];
    fields = advice ? [] : labels[+f][n];
    values = advice
      ? []
      : fields.map((_, i) => t.values[i] || (!t.add && (n === 3 ? o.mods[0] : o.d[n])?.[i]) || '');
    context = {
      project: p.name,
      feature: f ? o.name : undefined,
      view,
      decision: p.dec,
      version: p.version,
      locked: p.locked,
      task: advice ? '针对当前页面提供咨询，不提取字段' : '整理当前章节',
      focus: fields[t.field ?? t.step],
    };
    const confirmed = (x) => x.d.map((row, i) => (x.ok.includes(i) ? row : null));
    const add = (name, description, value) => (reads[name] = { description, value });
    add('object_read', '读取本项目已确认文档', {
      project: confirmed(p),
      feature: f ? confirmed(o) : null,
      modules: f ? o.mods : [],
    });

    const evidence = (p.ev || []).map((e) => e.slice(0, 5));
    if ([1, 2, 4, 5, 6, 11].includes(idx)) add('evidence_read', '查阅本项目证据', evidence);
    if ([3, 4, 7, 10].includes(idx)) {
      add('capacity_check', '核算本项目人天', {
        roles: ['产品', '研发', '测试', '业务'],
        required: p.budget,
        available: p.supply,
        gap: p.budget.map((x, i) => Math.max(0, x - p.supply[i])),
        committed: rules.scopeCost(p).total,
        shared: rules.scopeCost(p).shared,
      });
      add('dependency_check', '核对范围及依赖', {
        dependencies: p.dep,
        features: p.fs.map((x) => [x.name, x.prio, x.in, x.days, x.d[2][2]]),
      });
    }
    if ([6, 8, 9, 10].includes(idx))
      add(
        'coverage_check',
        '核对验收覆盖',
        p.fs.map((x) => [x.name, x.ok, x.d[1], x.criteria, x.mods]),
      );
    resources = {
      evidence_read: { description: '读取本项目调研材料及来源', value: evidence },
      document_read: {
        description: '读取当前项目目标、功能和已确认的助手文档',
        value: {
          project: confirmed(p),
          features: p.fs.map((x) => ({
            name: x.name,
            in: x.in,
            priority: x.prio,
            items: confirmed(x),
            modules: x.mods,
          })),
          documents: (p.outputs || []).slice(0, 3).map(({ title, text, prd }) => ({ title, text, prd })),
        },
      },
      coverage_check: {
        description: '核对各功能的验收与回退约定',
        value: p.fs.map((x) => [x.name, x.d[1], x.criteria, x.fallback]),
      },
      capacity_check: {
        description: '核对当前预算与供给人天',
        value: { budget: p.budget, supply: p.supply, selected: rules.scopeCost(p) },
      },
    };
    if (['features', 'scope', 'prds'].includes(view)) {
      context.feature = undefined;
      context.features = p.fs.map((f) => ({
        name: f.name,
        priority: f.prio,
        inVersion: f.in,
        task: f.ok.includes(0) ? f.d[0][2] : undefined,
      }));
    }
    if (idx === 9)
      add('evaluation_read', '读取验收与复盘', { tests: p.test, results: p.results, notes: p.notes });
  }
  const base = catalog[idx],
    extra = imports.find((x) => x.enabled && x.route === base.name);
  const skill = extra
    ? {
        ...base,
        supplement: extra.name,
        content: base.content + '\n补充方法 ' + extra.name + '\n' + extra.content,
      }
    : base;
  if (t.turns.at(-1)?.[0] !== 'u') throw Error('本轮缺少提问');
  const message = t.turns.at(-1)[1];
  if (message.length > 12000) throw Error('当前提问超过 12000 字，请分段发送');
  const recall = contextFor(intake ? t : s.ps[id], t, message, s.todo);
  if (!intake) reads.memory_find = { description: '核对已确认项目记忆', value: recall.tool };
  const owner = intake ? t : s.ps[id];
  let activeDocument;
  if (document) {
    if (!intake && document.study) {
      const row = owner.ev.find((e) => e[5]?.id === document.study);
      if (row) activeDocument = { title: row[1], text: row[3] };
    } else if (document.saved) activeDocument = owner.outputs?.find((x) => x.id === document.saved);
    else if (!intake && document.prd) activeDocument = Documents.prd(owner, document.prd);
    else if (!intake && document.prdDraft) {
      for (const th of Object.values(owner.threads)) {
        const row = th.turns
          .slice(th.contextStart || 0)
          .find((r) => r[2]?.id && document.prdDraft.startsWith(r[2].id + '-'));
        if (row) activeDocument = row[2].artifacts?.[Number(document.prdDraft.split('-').at(-1))];
      }
    } else if (document.artifact) {
      const row = t.turns.slice(t.contextStart || 0, -1).find((x) => x[2]?.id === document.artifact);
      activeDocument = row?.[2].artifacts?.[document.index];
    } else if (!intake && document.chapter === key) activeDocument = Documents.chapter(owner, key);
    else if (!intake && Number.isInteger(document.report) && Documents.titles[document.report])
      activeDocument = Documents.projectDoc(owner, document.report, Recall.cases(owner));
  }
  let brief;
  if (prd) {
    if (intake && !/^v:V\d+(\.\d+){0,3}$/i.test(prd)) throw Error('请指定版本');
    const target = intake ? null : Documents.prd(owner, prd);
    if (
      !activeDocument ||
      (!document?.saved && !document?.artifact && !document?.prdDraft) ||
      (activeDocument.prd && activeDocument.prd !== prd)
    )
      activeDocument = target;
    context.prd = prd.startsWith('f') ? { feature: owner.fs[+prd.slice(1)].name } : { version: prd.slice(2) };
    context.task = '只写指定功能或版本的 PRD';
    if (intake) context.project = t.items[0]?.value || '本次建项草案';
    const selected = intake
      ? []
      : owner.fs.filter((f, i) =>
          prd.startsWith('f') ? 'f' + i === prd : prd === 'v:' + owner.version && f.in,
        );
    const excluded =
      !intake && (prd.startsWith('f') || prd === 'v:' + owner.version)
        ? owner.fs.filter((f) => !selected.includes(f)).map((f) => f.name)
        : [];
    const saved = owner.outputs?.find((x) => x.prd === prd);
    brief = {
      proposal: intake
        ? t.items.filter((x) => x.keep).map((x) => [x.title, x.value])
        : Documents.chapter(owner, 'p').text,
      design: target?.text,
      included: selected.map((f) => f.name),
      excluded,
      priorities: Object.fromEntries(
        selected.filter((f) => f.ok.includes(2) || owner.locked).map((f) => [f.name, f.prio]),
      ),
      original: saved && saved !== activeDocument && activeDocument !== target ? saved.text : undefined,
      evidence: owner.ev?.map((e) => e[1]),
    };
    if (activeDocument && activeDocument !== target && activeDocument.prd !== prd) activeDocument = target;
    if (saved && activeDocument === target) activeDocument = saved;
    if (
      !intake &&
      Object.values(s.ps).some(
        (p) =>
          p &&
          p !== owner &&
          p.ws === owner.ws &&
          p.name &&
          p.name !== owner.name &&
          message.includes(p.name) &&
          !message.includes(owner.name),
      )
    ) {
      brief.mismatch = true;
    }
    delete context.focus;
    delete context.features;
    context.feature = context.prd.feature;
    context.version = context.prd.version;
    fields = [];
    values = [];
  }
  const last =
    !prd && recall.previous && !activeDocument?.text?.includes(recall.previous) ? t.lastWork : null;
  if (activeDocument) context.documentTitle = activeDocument.title;
  return {
    resources,
    recall,
    topic: last?.skill,
    previous: last?.text,
    skill,
    input: {
      context,
      fields,
      values,
      brief,
      activeDocument: activeDocument ? { title: activeDocument.title, text: activeDocument.text } : undefined,
      history: recall.history,
      memory: recall.memory,
      message,
    },
    reads,
  };
}
const labels = [
  [
    ['用户与问题', '业务目标', '首版范围'],
    ['维持现状', '轻量方案', 'AI 方案'],
    ['数据条件', '风险与应对', '停止条件'],
  ],
  [
    ['目标用户', '当前障碍', '用户任务'],
    ['用户结果', '通过标准', '验证方式'],
    ['设计方案', '取舍理由', '依赖与边界'],
    ['模块名称', '输入与规则', '异常处理', '验收用例'],
  ],
];
