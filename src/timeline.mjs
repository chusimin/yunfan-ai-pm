// The UI receives only typed summaries, never the provider envelope, raw tool data or prompt.
const kinds = new Set([
  'memory',
  'scope',
  'access',
  'model',
  'plan',
  'skill',
  'tool',
  'step',
  'finish',
  'blocked',
  'link',
]);
function clean(s) {
  return String(s ?? '')
    .replace(/Bearer\s+\S+|sk-[\w-]{8,}|(?:https?:\/\/)[^\s]+/gi, '[已隐藏]')
    .slice(0, 480);
}
export function timeline(id, notify, now = Date.now) {
  const started = now(),
    events = [];
  function emit({ kind, title, detail, name }) {
    if (!kinds.has(kind)) return;
    const e = {
      kind,
      title: clean(title),
      detail: clean(detail),
      name: clean(name),
      ms: Math.max(0, now() - started),
      seq: events.length + 1,
    };
    events.push(e);
    notify({ id, event: e });
  }
  function finish(state, title, detail) {
    emit({ kind: state === 'done' ? 'finish' : 'blocked', title, detail });
    return { id, started, state, events };
  }
  return { emit, finish, history: events };
}
export function readSummary(name, v, limit) {
  if (limit) return '超过 9,000 字符，本次仅返回超限提示，未加载材料。';
  const n = (x) => (Array.isArray(x) ? x.length : 0);
  const count = (x) => x?.filter(Boolean).length || 0;
  const amount = (x) => (Array.isArray(x) ? x.reduce((s, d) => s + (Number(d) || 0), 0) : 0);
  switch (name) {
    case 'memory_find':
      return '返回 ' + n(v) + ' 条已确认项目记忆';
    case 'evidence_read':
      return '返回 ' + n(v) + ' 条调研材料及来源';
    case 'object_read':
      return (
        '已确认的项目章节 ' +
        count(v.project) +
        ' 节，功能章节 ' +
        count(v.feature) +
        ' 节，模块 ' +
        n(v.modules) +
        ' 个'
      );
    case 'document_read':
      return (
        '项目章节 ' +
        count(v.project) +
        ' 节，功能 ' +
        n(v.features) +
        ' 项，已另存文档 ' +
        n(v.documents) +
        ' 份'
      );
    case 'capacity_check':
      return (
        '共需 ' +
        amount(v.required || v.budget) +
        ' 人天，可用 ' +
        amount(v.available || v.supply) +
        ' 人天' +
        (v.gap ? '，按角色合计缺口 ' + amount(v.gap) + ' 人天' : '')
      );
    case 'coverage_check':
      return '返回 ' + n(v) + ' 项功能的验收资料';
    case 'dependency_check':
      return '返回 ' + n(v.features) + ' 项功能与依赖信息';
    case 'evaluation_read':
      return '返回 ' + n(v.tests) + ' 项验收记录和 ' + n(v.results) + ' 次复盘';
    default:
      return '已返回只读结果';
  }
}
export function routeEvent(mode, available, plan, task, manual = false) {
  const map = {
    page: [
      '继续当前步骤',
      manual ? '自动选用已关闭，沿用当前页面的方法。' : '按当前章节处理，返回回答或候选字段，正文等待确认。',
    ],
    chat: ['直接回答', '按普通问答处理，无需专业文档或项目工具。'],
    ask: ['需要澄清', '尚缺关键信息，先提出一个问题，暂不执行专业任务。'],
    work: ['生成独立成果', ''],
  };
  const items = plan.map((id) => available.find((x) => x.name === id));
  const [title, detail] = map[mode];
  const signals = [
    '优先级',
    '需求',
    '用户反馈',
    'PRD',
    '评审',
    '竞品',
    '拆解',
    '对比',
    '立项',
    '改写',
    '精简',
    '压缩',
    '润色',
    'Codex',
    'Cursor',
    '验收',
  ]
    .filter((x) => task.input.message?.toLowerCase().includes(x.toLowerCase()))
    .slice(0, 5);
  const label = items.map((x) => x.title).join(' → ');
  return {
    kind: 'plan',
    title: label || title,
    detail: [
      signals.length ? '本轮提到「' + signals.join('、') + '」' : '',
      detail || items.map((x) => x.description).join(' '),
      mode === 'page'
        ? '适用步骤 · ' +
          task.skill.description +
          (task.input.context?.focus ? '，当前关注「' + task.input.context.focus + '」' : '')
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}
export function resultText(r, fields = []) {
  if (r.retryPrd) return ['可重新生成', '正文没有通过检查，已保留本次需求和范围。'];
  if (r.artifacts?.at(-1)?.review) return ['已生成评审稿', '可预览和保存。稍后再补充未定细节。'];
  if (r.mode === 'ask') return ['等待补充', '已返回澄清问题，未启动后续步骤。'];
  if (r.mode === 'work')
    return ['成果已返回', '生成 ' + r.artifacts.length + ' 份草稿，可逐步预览。尚未另存到项目文档。'];
  const count = r.values.filter((x) => x.trim()).length;
  if (count) {
    const names = fields.filter((_, i) => r.values[i]?.trim());
    return [
      '已提取 ' + count + ' 项候选内容',
      (names.length ? names.join('、') + '。' : '') + '已返回本轮建议，未写入正式文档。',
    ];
  }
  return ['已返回答复', '未更改正文或项目记忆。'];
}
