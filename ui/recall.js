'use strict';
// Shared by the renderer and the main process. No network or storage access.
const Recall = (() => {
  const stages = ['立项分析', '验证中', '功能设计', '待评审', '验收中', '已复盘', '待补证', '已归档'];
  const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…');
  const cost = (s) =>
    Math.ceil(new TextEncoder().encode(typeof s === 'string' ? s : JSON.stringify(s)).length / 2);
  const normal = (s) =>
    s.replace(/(\d+(?:\.\d+)?)\s*分钟/g, (_, x) => Number(x) * 60 + '秒').replace(/[\s。！!]+/g, '');
  const label = (s) =>
    /[?？]|要不要|是否|考虑|建议|可以吗|暂定|提议/.test(s)
      ? '待讨论'
      : /暂缓|不做|不支持|不要|取消/.test(s)
        ? '限制或否定'
        : '历史陈述';
  function excerpt(s) {
    const parts = s
      .split(/(?<=[。？！!?\n])/)
      .map((x) => x.trim())
      .filter(Boolean);
    const key = parts.find((x) => /决定|不做|不支持|只做|仅限|目标|改为|暂缓|必须|待确认|不能|验收/.test(x));
    return clip(key || parts[0] || '', 92);
  }
  // Attach numbers only to completed exchanges. Existing unnumbered conversations migrate on use.
  function rounds(owner) {
    let counter = owner.roundCounter || 0;
    const rows = [];
    for (const [topic, t] of Object.entries(owner.threads || { draft: owner })) {
      let u;
      for (let j = t.contextStart || 0; j < t.turns.length; j++) {
        const row = t.turns[j],
          [who, text, meta] = row;
        if (who === 'u') u = row;
        else if (who === 'notice') u = null;
        else if (who === 'a' && u) {
          if (!meta?.trace || meta.trace.state === 'done') {
            u[2] ??= {};
            u[2].round ??= ++counter;
            rows.push({
              id: u[2].round,
              topic,
              q: u[1],
              a: text,
              advice: meta?.artifacts?.at(-1)?.advice,
              work: meta?.skill,
              source: u[2],
            });
          }
          u = null;
        }
      }
    }
    owner.roundCounter = counter;
    return rows.sort((a, b) => a.id - b.id);
  }
  function digest(r) {
    return {
      id: r.id,
      topic: r.topic,
      kind: label(r.q),
      user: r.source?.correction || excerpt(r.q),
      assistant: r.source?.localOnly ? '本地查询，按最新记录重新核对' : excerpt(r.a),
    };
  }
  function prepare(owner, current, query, active = true) {
    const all = rounds(owner);
    // Do not evict a block just for viewing the previous reply.
    const count = Math.max(0, Math.ceil((all.length + (active ? 1 : 0) - 20) / 5) * 5);
    let blocks = [],
      warning = '';
    try {
      for (let i = 0; i < count; i += 5) {
        const group = all.slice(i, i + 5);
        const prev = owner.summaries?.[i / 5];
        const entries =
          Array.isArray(prev?.entries) &&
          prev.entries.length === group.length &&
          group.every((r, j) => {
            const e = prev.entries[j];
            return (
              e?.id === r.id &&
              e.topic === r.topic &&
              typeof e.user === 'string' &&
              typeof e.assistant === 'string'
            );
          })
            ? prev.entries
            : group.map(digest);
        blocks.push({ from: group[0].id, to: group.at(-1).id, entries });
      }
      owner.summaries = blocks;
    } catch {
      warning = '摘要生成失败，已保留原文，下次重试。';
      owner.summaries = [];
      blocks = [];
    }
    const cross = /上次|之前|接着|前面|刚才|我们聊|上一|提过|当时|原话|第\s*\d+\s*轮/.test(query);
    const topic =
      current.key == null && owner.threads
        ? Object.keys(owner.threads).find((k) => owner.threads[k] === current)
        : current.key == null
          ? 'draft'
          : current.key + '_' + current.n;
    const wanted = Number(query.match(/第\s*(\d+)\s*轮/)?.[1]);
    const score = ranker(query);
    const relevant = (r) =>
      (owner.continueChat && all.slice(-3).includes(r)) ||
      r.topic === topic ||
      cross ||
      score(r.q || r.user) >= 2;
    const remaining = all.slice(count).filter(relevant);
    const selected = remaining.slice(-19);
    const original = all.find((r) => r.id === wanted);
    if (original && !selected.includes(original)) {
      if (selected.length === 19) selected.shift();
      selected.unshift(original);
    }
    const ids = new Set(selected.map((r) => r.id));
    const summaries = blocks
      .flatMap((x) => x.entries)
      .filter((r) => !ids.has(r.id) && relevant(r))
      .sort((a, b) => score(b.user) - score(a.user) || b.id - a.id)
      .slice(0, 7);
    return { selected, summaries, blocks, warning, original };
  }
  function ranker(query) {
    const grams = new Set();
    for (const m of query.toLowerCase().matchAll(/(?=([\u4e00-\u9fff]{2}))|[a-z0-9]{2,}/g)) {
      grams.add(m[1] || m[0]);
      if (grams.size >= 100) break;
    }
    return (s) => {
      let n = 0;
      const str = s.toLowerCase();
      for (const x of grams) if (str.includes(x)) n++;
      return n;
    };
  }
  function cases(p) {
    return (p.fs || []).flatMap((f, j) =>
      !f.in
        ? []
        : [
            [f.name + ' · 目标验收', f.d[1].slice(1).join(' · '), j],
            ...f.mods.flatMap((m) => [
              [f.name + ' · ' + m[0], m[3], j],
              [m[0] + ' · 异常处理', m[2], j],
            ]),
            ...(f.ai ? [[f.name + ' · AI 质量', f.criteria + ' · ' + f.fallback, j]] : []),
          ],
    );
  }
  function progress(p, todo = []) {
    const tests = p.locked ? cases(p) : [];
    const blockers = (p.replies || []).filter((r) => r[3] && !r[2]).map((r) => r[0]);
    const tasks = todo.filter((r) => r[2] === p.id && !r[3]).map((r) => r[0]);
    const features = (p.fs || []).map((f, j) => {
      const ids = tests.flatMap((t, i) => (t[2] === j ? [i] : []));
      const fail = ids.some((i) => p.test?.[i] === 2);
      const passed = !!ids.length && ids.every((i) => p.test?.[i] === 1);
      if (fail) blockers.push(f.name + ' 验收未通过');
      const acceptance = !ids.length
        ? '尚未纳入验收'
        : passed
          ? '用例全部通过'
          : fail
            ? '验收未通过'
            : '待验收';
      const design = f.ok.length === 4 ? '设计已确认' : f.ok.length ? '设计中' : '设计待开始';
      const scope = !f.in ? '未选入' : p.locked ? '已锁定' : '拟纳入';
      return {
        name: f.name,
        passed,
        in: f.in,
        info: [
          scope,
          f.prio,
          design,
          p.passed && passed ? '交付已验证' : '开发进度未知',
          acceptance,
          ids.length ? '用例 T' + (ids[0] + 1) + '–T' + (ids.at(-1) + 1) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      };
    });
    const chosen = features.filter((f) => f.in);
    const summary = [
      stages[p.stage] || '立项分析',
      p.version,
      p.locked && chosen.length
        ? '用例全通过 ' + chosen.filter((f) => f.passed).length + '/' + chosen.length + ' 项'
        : '范围待定',
      p.passed === true ? '已确认交付通过' : p.passed === false ? '交付未通过' : '',
      blockers.length ? blockers.length + ' 项阻塞' : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const next =
      blockers[0] ||
      tasks[0] ||
      (p.stage === 5 && p.nextPlan) ||
      (!p.dec || p.dec === '待重新决策'
        ? '核对立项依据'
        : p.dec === '只批准验证'
          ? '完成验证任务并记录结果'
          : !p.locked
            ? '完善设计并确认版本范围'
            : p.review !== '通过'
              ? '完成评审'
              : p.passed == null
                ? '核对验收用例并记录结果'
                : '跟进复盘');
    return { summary, features, blockers, tasks, next };
  }
  function records(p, todo = []) {
    const g = progress(p, todo),
      rows = [];
    const add = (title, value, source) => {
      if (value) rows.push({ title, value, source });
    };
    add('项目进度', g.summary + '。下一步：' + g.next, '项目概览');
    add('立项决定', p.dec, '立项决策');
    if (['正式立项', '只批准验证'].includes(p.dec) && p.hist?.[0]) {
      const [, why, goal, days, scope, by] = p.hist[0];
      add('批准依据', [why, goal, scope, days + ' 研发人天', by].join(' · '), '立项决策');
    }
    for (const [i, title] of ['用户与问题 / 项目目标 / 首版范围', '路径比较', '可行性与风险'].entries())
      if (p.ok.includes(i)) {
        if (i === 0)
          p.d[i].forEach((value, j) => add(['用户与问题', '项目目标', '首版范围'][j], value, '立项书 §1'));
        else add(title, p.d[i].join(' · '), '立项书 §' + (i + 1));
      }
    if (p.ok.includes(3) && p.budget)
      add(
        '人天计划',
        p.budget.map((n, i) => ['产品', '研发', '测试', '业务'][i] + n).join(' · '),
        '资源规划',
      );
    g.features.forEach((f, i) => {
      const x = p.fs[i],
        source = 'F' + (i + 1) + ' ' + x.name + ' v' + x.rev;
      add(f.name, f.info, source);
      for (const [j, title] of ['用户场景', '验收标准', '方案与取舍'].entries())
        if (x.ok.includes(j))
          add(title, x.d[j].concat(j === 1 && x.ai ? [x.criteria, x.fallback] : []).join(' · '), source);
      if (x.ok.includes(3)) x.mods.forEach((m) => add('模块做法', m.join(' · '), source));
    });
    g.blockers.forEach((x) => add('阻塞', x, '评审与验收'));
    g.tasks.forEach((x) => add('待办', x, '项目分工'));
    (p.ev || []).forEach((r, i) => add('资料索引', r[1], '调研记录 ' + (i + 1)));
    (p.outputs || []).forEach((x) => add('文档索引', x.title, '项目文档'));
    if (p.stage === 5 && p.results?.[0]) add('复盘', p.results[0].join(' · '), '效果复盘');
    if (p.passed != null && p.testNote) add('验收证据', p.testNote, '验收用例');
    return rows;
  }
  function facts(p, q, key, todo) {
    const score = ranker(q);
    const focus = key !== 'p' ? p.fs[Number(key.slice(1))]?.name : null;
    const relevant = (m) => score([m.title, m.value, m.source].join(' '));
    const sort = (a, b) => b.rank - a.rank;
    const manual = (p.memory || [])
      .filter((m) => m.title && m.value)
      .map((m) => ({ title: m.title, value: m.value, source: '项目记忆 v' + (m.version || 1) }));
    const tool = [];
    for (const { rank, ...m } of manual
      .map((m) => ({ ...m, rank: relevant(m) }))
      .sort(sort)
      .slice(0, 12)) {
      const entry = { ...m, value: clip(m.value, 300) };
      if (cost([...tool, entry]) <= 1500) tool.push(entry);
    }
    const rows = records(p, todo).map((m, i) => ({
      ...m,
      rank: i === 0 ? 100 : relevant(m) * 3 + (focus && m.source.includes(focus) ? 5 : 0) + (i < 4 ? 2 : 0),
    }));
    const general =
      /怎么做|下一步|接下来|本期|这期|项目|接着|我们|进度|范围|目标|需求|功能|场景|用户|哪个|验收|记忆|决定|之前|上次|已定|当前|方案|优先级/.test(
        q,
      );
    for (const m of manual) {
      const doc = rows.find((row) => row.title === m.title && row.source === '立项书 §1');
      if (doc && normal(doc.value) === normal(m.value)) continue;
      if (doc) {
        doc.source += '（与项目记忆有差异，待复核）';
        doc.rank = 8 + relevant(doc) * 3;
      }
      if (doc || general || relevant(m) || ['项目目标', '用户与问题', '首版范围'].includes(m.title))
        rows.push({ ...m, rank: (doc ? 8 : 4) + relevant(m) * 3 });
    }
    return {
      tool,
      rows: rows
        .sort(sort)
        .slice(0, 14)
        .map(({ rank, ...m }) => ({ ...m, value: clip(m.value, 360) })),
    };
  }

  function propose(p, r, force = false) {
    if (!r || (r.source.checked && !force)) return;
    r.source.checked = true;
    const items = (p.suggestions ??= []);
    if (
      !force &&
      /^(?:请|帮我|麻烦|先|能否|能不能|我们先){0,4}(?:做|整理|写|列出|分析|查看|总结|对比|生成一|输出一|解释|评估|梳理|完善|给我|说明|查一下|不要记|别记)/.test(
        r.q.trim(),
      )
    )
      return;
    for (let part of r.q.split(/[；;\n]+/).slice(0, 12)) {
      const explicit = /^(?:请|帮我)?(?:记住|记下|记录一下|记一下|请记录|保存到项目记忆)/.test(part.trim());
      let value = part
        .trim()
        .replace(/^(?:请|帮我)?(?:记住|记下|记录一下|记一下|请记录|保存到项目记忆)[：:， ,]*/, '');
      if (!force && p.memory.some((m) => normal(m.value) === normal(value))) continue;
      if (
        !value ||
        (!explicit &&
          !force &&
          (!/决定|确定|确认|改为|改成|调整到|本期|首版|目标是|要不要|暂缓|只做|不做|已完成|阻塞|需求是|用户场景|验收标准|已上线|优先级[是为：:]|下一步[是为：:]|这期|暂不|核心功能|只支持|我们要|用户需要|确定采用|调整为/.test(
            value,
          ) ||
            /^(查看|总结|请问|分析|帮我分析|列出|现在做完)/.test(value)))
      )
        continue;
      const match = value.match(/^(.{1,30}?)(?:[：:]|改为|改成|调整到|调整为|设为)\s*(.+)$/);
      let title = match?.[1]?.replace(/^(请|把|将|我们|确定|确认)+/, '').trim();
      if (match && title) value = match[2].trim();
      if (title === '目标' || title === '业务目标') title = '项目目标';
      if (title === '范围' || title === '本期范围') title = '首版范围';
      if (!title)
        title =
          label(value) === '待讨论'
            ? '待讨论事项'
            : /本期|首版|这期|只做|不做|暂不/.test(value)
              ? '首版范围'
              : /目标/.test(value)
                ? '项目目标'
                : /用户场景|需求是/.test(value)
                  ? '用户与问题'
                  : /验收/.test(value)
                    ? '验收标准'
                    : /已完成|已上线|阻塞|下一步/.test(value)
                      ? '进度说明'
                      : /要不要|建议|考虑/.test(value)
                        ? '待讨论事项'
                        : /确定|决定/.test(value)
                          ? '关键决策 · ' + clip(value, 18)
                          : clip(value, 24);
      const old = p.memory.find((x) => x.title === title);
      if (
        (old && normal(old.value) === normal(value)) ||
        items.some(
          (x) =>
            x.title === title &&
            normal(x.value) === normal(value) &&
            x.status !== 'expired' &&
            x.status !== 'accepted' &&
            !(force && x.status === 'rejected'),
        )
      )
        continue;
      items.push({
        title,
        value,
        round: r.id,
        topic: r.topic,
        kind: label(part),
        base: old?.value ?? null,
        version: old?.version || 0,
        status: 'pending',
      });
    }
  }
  function check(p, item, title, value) {
    const m = p.memory.find((x) => x.title === title);
    if (!['pending', 'later'].includes(item.status)) return '这项提议已处理';
    if (title !== item.title && m) return '已有同名记忆，请修改标题或在项目记忆中编辑';
    if (title === item.title && ((m?.value ?? null) !== item.base || (m?.version || 0) !== item.version))
      return '原记录已变化，请重新核对';
    if (!title || !value) return '请填写标题和内容';
    return '';
  }
  function write(p, index, title, value, source, now = new Date().toISOString()) {
    const old = p.memory[index];
    const entry = {
      title,
      value,
      source,
      by: '本机用户',
      date: now,
      version: old ? (old.version || 1) + 1 : 1,
    };
    entry.history = old
      ? [
          ...(old.history || []),
          {
            title: old.title,
            value: old.value,
            source: old.source || '历史记录',
            date: old.date,
            version: old.version || 1,
          },
        ]
      : [];
    if (old) p.memory[index] = entry;
    else p.memory.push(entry);
    return entry;
  }
  return {
    rounds,
    prepare,
    progress,
    records,
    facts,
    cases,
    propose,
    check,
    write,
    cost,
    clip,
    normal,
    digest,
  };
})();
if (typeof module !== 'undefined') module.exports = Recall;
