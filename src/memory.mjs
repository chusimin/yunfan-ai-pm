import Recall from '../ui/recall.js';
const { cost, clip } = Recall;
export function contextFor(owner, t, query, todo) {
  const { blocks, selected, summaries, warning, original } = Recall.prepare(owner, t, query);
  const { rows, tool } = owner.threads
    ? Recall.facts(owner, query, t.key || owner.focus, todo)
    : { rows: [], tool: [] };
  const status = new Map();
  for (const x of owner.suggestions || []) {
    const m = owner.memory?.find((y) => y.source === '对话第 ' + x.round + ' 轮' && y.title === x.title);
    const state =
      x.status === 'documented'
        ? '以已确认文档为准'
        : x.status === 'accepted'
          ? m
            ? '已确认，以当前项目记录为准'
            : '旧版本，仅供回溯'
          : x.status === 'rejected'
            ? '已驳回'
            : '未确认';
    if (x.status !== 'expired')
      status.set(
        x.round,
        status.has(x.round) && status.get(x.round) !== state ? '多项结论，以当前有效记录为准' : state,
      );
  }
  const history = selected.flatMap((r) => [
    ['u', r.q],
    r.advice && !r.source.localOnly
      ? ['a', r.a, { 未采纳的建议: r.advice }]
      : ['a', r.source.localOnly ? '本地查询，按最新记录重新核对' : r.a],
  ]);
  const annotated = summaries.map((e) => (status.has(e.id) ? { ...e, state: status.get(e.id) } : e));
  const ids = selected.map((r) => r.id);
  const range = blocks.length ? blocks[0].from + '–' + blocks.at(-1).to : '无';
  const previous = selected.findLast((r) => r.work && r.a === t.lastWork?.text);
  return {
    history,
    ids,
    tool,
    previous: previous?.a,
    memory: {
      facts: rows,
      summaries: annotated,
      rounds: ids,
      status: Object.fromEntries(ids.filter((id) => status.has(id)).map((id) => [id, status.get(id)])),
    },
    range,
    warning,
    requested: original?.id,
  };
}
// Fit the actual wire payload on every transmission, including tool returns and the second Skill.
export function metered(request, progress, context) {
  let spent = 0;
  return async (config, messages, tools, signal, options) => {
    const route = options?.maxTokens === 350;
    const wire = structuredClone(messages);
    const user = wire.find((m) => m.role === 'user');
    const data = JSON.parse(user.content);
    const budget = Math.min(route ? 480 : 4000, 8000 - spent);
    let used = 0;
    const take = (v, limit = budget) => {
      const n = cost(v) + 2;
      if (n + used > limit) return false;
      used += n;
      return true;
    };
    const toolsById = new Map(wire.flatMap((m) => (m.tool_calls || []).map((c) => [c.id, c.function.name])));
    for (const m of wire)
      if (m.role === 'tool' && toolsById.get(m.tool_call_id) === 'memory_find') {
        if (!take(m.content)) throw Error('项目记忆返回超出剩余额度，请缩小查询范围');
      }
    const facts = [],
      summaries = [],
      rounds = [],
      history = [];
    const info = data.memory || {};
    const entries = info.facts || [];
    const source = data.history || [];
    const ids = info.rounds || context.ids.slice(-source.length / 2);
    const reserved = used;
    // Reserve tokens for memory keys, delimiters and any omission notices.
    if (
      budget - used < 100 &&
      (entries.length || ids.length || data.previousResult || info.summaries?.length)
    )
      throw Error('本轮记忆额度已用完，请缩小任务范围后继续');
    if (entries.length || ids.length || data.previousResult || info.summaries?.length) used += 100;
    const omissions = [];
    if (data.previousResult) {
      if (!take(data.previousResult, Math.min(budget, used + 1800))) {
        if (/改写|润色|上轮|上一|上面|缩成|接着写/.test(data.message))
          throw Error('上轮草稿超出记忆预算，请指定需要处理的段落');
        delete data.previousResult;
        omissions.push('未带入超长上轮草稿');
      }
    }
    const base = used;
    for (const m of entries) if (take(m, base + Math.floor((budget - base) * 0.43))) facts.push(m);
    const candidates = info.summaries || [];
    const digestLimit = used + Math.floor((budget - used) * 0.33);
    for (const m of candidates) if (take(m, digestLimit)) summaries.push(m);
    const indexes = ids
      .map((_, i) => i)
      .reverse()
      .sort((a, b) => Number(ids[b] === context.requested) - Number(ids[a] === context.requested));
    const included = [];
    for (const i of indexes) {
      const pair = source.slice(i * 2, i * 2 + 2);
      if (pair.length !== 2) continue;
      const [u, a] = pair;
      if (a[1] === data.activeDocument?.text) pair[1] = ['a', '见 activeDocument', ...a.slice(2)];
      else if (a[1] === data.previousResult) pair[1] = ['a', '见 previousResult', ...a.slice(2)];
      if (take([ids[i], info.status?.[ids[i]], ...pair])) included.push({ i, pair });
      else {
        const digest = Recall.digest({ q: u[1], a: a[1], id: ids[i] });
        if (info.status?.[ids[i]]) digest.state = info.status[ids[i]];
        if (take(digest)) summaries.push(digest);
      }
    }
    for (const { i, pair } of included.sort((a, b) => a.i - b.i)) {
      rounds.push(ids[i]);
      history.push(...pair);
    }
    for (const row of entries) if (!facts.includes(row) && take(row)) facts.push(row);
    for (const row of candidates) if (!summaries.includes(row) && take(row)) summaries.push(row);
    if (rounds.length < ids.length) omissions.push('预算内精简 ' + (ids.length - rounds.length) + ' 轮');
    if (facts.length < entries.length) omissions.push('部分项目条目未带入');
    data.history = history;
    if (!route)
      data.memory = {
        facts,
        summaries,
        rounds,
        status: Object.fromEntries(
          rounds.filter((id) => info.status?.[id]).map((id) => [id, info.status[id]]),
        ),
        omissions,
      };
    else if (summaries.length) data.summaries = summaries;
    user.content = JSON.stringify(data);
    const total = cost(wire) + cost(tools || []) + (options?.maxTokens || 2800);
    if (total > 64000) throw Error('本次请求材料过长，请缩小文档范围后重试');
    spent += used;
    const nums = rounds.join('、');
    progress({
      kind: 'memory',
      title:
        (route ? '路由' : '执行') + ' · 读取 ' + rounds.length + ' 轮原文 / ' + summaries.length + ' 条摘要',
      detail: [
        '记忆估算 ' + used + '，累计 ' + spent + '/8000 token · 本请求含输出预留约 ' + total,
        nums && '历史轮次 ' + nums,
        summaries.length && '摘要来源 ' + summaries.map((x) => x.id).join('、'),
        facts.length &&
          '依据 ' + facts.map((x) => clip(x.title, 14) + '（' + clip(x.source, 18) + '）').join('、'),
        ...omissions,
        reserved && '含记忆工具回传',
      ]
        .filter(Boolean)
        .join('。'),
    });
    return request(config, wire, tools, signal, options);
  };
}
