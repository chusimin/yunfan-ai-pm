'use strict';
function autoSetup(d, s) {
  if (
    d.existing ||
    d.manual ||
    d.review ||
    /^(你好|嗨|在吗|测试|你是谁|你能做什么|给我建议|先聊聊)[！。？! ?]*$/.test(s)
  )
    return false;
  const id = S.ps.length,
    p = project(id, null, 0, 0, id % 6);
  const labeled = s.match(/(?:项目名称|项目名|项目叫|项目叫做|名字叫)[：:是为叫\s]*([^，；。\n,;]{1,45})/);
  const inferred = s
    .replace(/^(?:我|我们)?(?:想要|想|打算|准备|要|希望)?(?:开发|做|创建|新建|设计)(?:一款|一个|个)?/, '')
    .split(/[，。；\n,;！]/)[0]
    .trim();
  const base =
    d.items[0].value ||
    labeled?.[1] ||
    (/^新建项目$|^项目$|PRD|起草|建议|Markdown/i.test(inferred) ? '新项目' : inferred.slice(0, 20)) ||
    '新项目';
  let name = base,
    j = 1;
  while (projects().some((x) => x.name === name)) name = base + ' ' + ++j;
  Object.assign(p, {
    name,
    initialIdea: s,
    ws: S.ws,
    outputs: d.outputs || [],
    roundCounter: d.roundCounter || 0,
  });
  prime(p);
  S.ps.push(p);
  delete S.drafts[S.ws];
  if (config.enabled) {
    // 有模型时直接写 PRD。之前聊过的内容一起带过去。
    p.autoName = !labeled && !d.items[0].value;
    openPrd(p).chat = d.turns
      .filter(([who, text]) => (who === 'u' || who === 'a') && typeof text === 'string')
      .map(([who, text]) => ({ who, text }));
    change('建立项目', p);
    history.replaceState(null, '', '#prd/' + id);
    render();
    mainSend(s);
    return true;
  }
  change('开始讨论，自动建立项目文件夹', p);
  history.replaceState(null, '', '#proposal/' + id);
  render();
  const t = currentThread();
  t.turns = [
    ...d.turns,
    ['a', '已经为「' + name + '」建好项目。我会把你确定的内容和建议分开，文档可以随时修改。'],
  ];
  t.values = d.items.slice(1, 4).map((x) => x.value);
  if (!t.values.some(Boolean)) t.values = [];
  parseReply(d, s, 0);
  t.turns.push(['u', s, localTrace('自动创建项目', '已建立项目文件夹，尚未批准立项。')]);
  t.values = d.items.slice(1, 4).map((x) => x.value);
  if (!t.values.some(Boolean) && s !== name && s.length > 15) t.values[0] = s;
  startCard(t);
  t.turns.push(['a', '想法已经记下，我们可以接着聊。']);
  redrawChat();
  return true;
}
function priorities(p) {
  const goal = [
    p.initialIdea,
    p.pages?.['chapter-p']?.text,
    p.hist.find((x) => x[0] === '正式立项')?.[2],
    ...(p.d[0] || []),
    ...p.memory.filter((m) => ['项目目标', '首版范围'].includes(m.title)).map((m) => m.value),
  ]
    .filter(Boolean)
    .join(' ');
  return p.fs
    .map((f, i) => {
      const text = [f.name, f.seed, ...f.d[0], ...f.d[2].slice(0, 2)].filter(Boolean).join(' ');
      const dependent = p.fs.find((o) => o !== f && f.name && o.d[2][2]?.includes(f.name));
      const match = Array.from(
        new Set(Array.from(f.name.matchAll(/(?=([\u4e00-\u9fff]{2}))/g), (x) => x[1])),
      ).find((word) => goal.includes(word));
      const optional = /可选|以后再做|非必需|锦上添花|能手动|有替代|美化|主题色|暂不|背景色|换肤/.test(text);
      const task = f.d[0][2] || '';
      const goalTask = [
        ...new Set(Array.from(task.matchAll(/(?=([\u4e00-\u9fff]{2}))/g), (x) => x[1])),
      ].filter(
        (word) =>
          ![
            '因为',
            '时候',
            '可以',
            '一个',
            '用户',
            '需要',
            '任务',
            '能够',
            '之前',
            '时候',
            '希望',
            '直接',
          ].includes(word) && goal.includes(word),
      );
      const critical = /必须|不可缺|无法完成|缺少.*不能|阻塞|首要|核心任务|唯一途径/.test(text);
      const p0 =
        !!dependent ||
        (!optional && (critical || match || goalTask.length >= 2 || (f.name && goal.includes(f.name))));
      const reason = dependent
        ? '「' + dependent.name + '」要用到它，先做才能继续。'
        : optional
          ? '有替代做法或可以稍后补上，先保证主要任务能完成。'
          : critical
            ? '现有记录显示，缺了它会影响主要任务。'
            : p0
              ? goalTask.length >= 2
                ? '用户要做的是“' + Recall.clip(task, 44) + '”，与项目希望解决的事直接相关。'
                : '它直接对应项目目标里的「' + (match || f.name) + '」。'
              : '还没看到缺少它就做不完任务的依据，可以先放到下一步。';
      return { i, name: f.name, prio: p0 ? 'P0' : 'P1', reason, days: f.days };
    })
    .sort((a, b) => a.prio.localeCompare(b.prio) || a.days - b.days);
}
function priorityPanel() {
  if (!P.fs.length)
    return note(
      'flag',
      '先添加一个功能',
      '告诉我用户要做什么，我会帮你排先后。',
      B('添加功能', 'newf', 'secondary mini'),
    );
  const rows = priorities(P);
  return (
    '<section class="ranked"><div class="between"><h3>建议先做什么</h3>' +
    (config.enabled ? B('让助手详细分析', 'rankExplain', 'secondary mini') : '') +
    '</div><p class="dim">P0 是缺了就没法完成主要任务的功能，P1 可以稍后做。这是根据目标、任务和依赖关系给出的初步建议，同级先列耗时短的。</p>' +
    rows
      .map(
        (r) =>
          '<div class="rankRow">' +
          tag(r.prio, r.prio === 'P0' ? 'orange' : 'blue') +
          '<div class="grow"><b>' +
          E(r.name) +
          '</b><div class="dim">' +
          E(r.reason) +
          '</div></div>' +
          (P.fs[r.i].prio === r.prio
            ? '<span class="dim">一致</span>'
            : B('采用 ' + r.prio, 'rank:' + r.i, 'secondary mini')) +
          '</div>',
      )
      .join('') +
    (cap() > 0 && rows.filter((x) => x.prio === 'P0').reduce((n, x) => n + x.days, 0) > cap()
      ? '<p class="danger">仅优先项已超出可用时间，建议先缩小范围。</p>'
      : '') +
    '</section>'
  );
}
function recentCarry(t) {
  const rounds = Recall.rounds(P),
    last = rounds.at(-1);
  if (!last || last.topic === chapterKey(t.key, t.n)) return '';
  return (
    '<details class="carry"><summary>接着刚才聊 · ' +
    E(Recall.clip(last.q, 26)) +
    '</summary><p>' +
    E(last.q) +
    '</p>' +
    workText(last.a) +
    '</details>'
  );
}
function switchChat(index) {
  const previous = (P.chatHistory ??= []);
  const prior = index == null ? null : previous.splice(index, 1)[0];
  if (index != null && !prior) return;
  const turns = Recall.rounds(P);
  if (
    turns.length ||
    Object.values(P.threads).some(
      (t) => t.input || t.turns.some((row) => row[0] === 'u') || t.collecting || t.pending || t.edit,
    )
  )
    previous.unshift({
      threads: P.threads,
      summaries: P.summaries,
      suggestions: P.suggestions,
      label: turns.at(-1)?.q || '未完成对话',
      focus: P.focus,
      n: currentThread().n,
    });
  P.threads = prior?.threads || {};
  P.summaries = prior?.summaries || [];
  P.suggestions = prior?.suggestions || [];
  if (prior) {
    docSubject(prior.focus).at = prior.n;
    P.focus = prior.focus;
    return nav(docUrl(prior.focus, prior.n));
  }
  save();
  hide();
  render(true);
  $('#say')?.focus();
}
function chatHistory() {
  modal(
    '项目对话',
    B(I('plus') + ' 新对话', 'chat.new', 'secondary') +
      (P.chatHistory || [])
        .map((s, i) => item(I('chat'), Recall.clip(s.label, 60), '恢复这段对话', 'chat.load:' + i))
        .join('') +
      B('按文档切换讨论', 'triThreads', 'ghost'),
  );
}
