'use strict';
function card(t) {
  let { key: k, n } = t,
    labels = fields[isFt(k)][n],
    o = docSubject(k),
    has = o.ok.includes(n) && !t.add;
  if (!t.edit && !canCommit(t)) return '';
  let values = t.edit ? t.editValues : t.values;
  let items = values
    .map((x, i) =>
      t.edit
        ? ta(labels[i], 'editPart' + i, x, '确认后写入', 'data-revise="' + i + '" rows="2"')
        : '<div class="points"><b>' + E(labels[i]) + '</b>' + E(x || '待补充') + '</div>',
    )
    .join('');
  let more = '';
  if (t.edit && isFt(k) && n === 2)
    more =
      '<div class="two strict"><label>优先级' +
      sel('chatPriority', ['P0', 'P1', 'P2'], t.prio ?? o.prio[1]) +
      '</label>' +
      input('研发人天', 'chatDays', t.days ?? o.days, '', 'type="number" min="0" step=".5"') +
      '</div>';
  if (isFt(k) && n === 2 && !t.edit)
    more = '<p class="dim">P' + (t.prio ?? o.prio[1]) + ' · 研发 ' + (t.days ?? o.days) + ' 人天</p>';
  if (t.edit && isFt(k) && n === 1)
    more =
      ta('AI 质量标准（按需）', 'chatQuality', t.quality ?? o.criteria, '仅涉及模型时填写。') +
      ta('拒答与人工接管', 'chatFallback', t.fallback ?? o.fallback ?? '', '涉及 AI 时必填');
  if (!t.edit && isFt(k) && n === 1 && (t.quality ?? o.criteria))
    more =
      '<div class="points"><b>AI 质量</b>' +
      E(t.quality ?? o.criteria) +
      ' · ' +
      E(t.fallback ?? o.fallback ?? '') +
      '</div>';
  if (!isFt(k) && n === 1)
    more = t.edit
      ? '<label>选定做法' + sel('chatChoice', labels, t.choice ?? P.choice) + '</label>'
      : '<div class="dim">选定做法　' + labels[t.choice ?? P.choice] + '</div>';
  return `<div class="proposalCard"><div class="cardtop"><span class="flex">${I('file', 15)}${t.edit ? '修改提议' : '待你确认'}</span><small>${has ? '替换原段落' : '新增内容'}</small></div><div class="cardbody">
 <div class="path"><span class="cut">${E(docName(k))}</span>${I('right', 13)}<b>${sectionName(k, n)}</b></div>
 ${has ? '<details><summary>对照已确认的原文</summary><p class="pre">' + E(readValue(k, n).join('\n')) + '</p></details>' : ''}${items + more}${t.edit ? '' : '<p class="askWrite">信息已经齐了。要把这段内容写入《' + E(docName(k)) + '》吗？</p>'}</div><div class="cardfoot">
 ${t.edit ? B('取消修改', 'triCancel', 'ghost') + B('预览修改', 'triPreview', 'primary') : B('预览全文', 'triDoc', 'ghost') + B('暂不写入', 'triPause', 'ghost') + B('修改', 'triEdit', 'secondary') + B(I('check', 15) + '确认写入', 'triWrite', 'primary')}</div></div>`;
}
function nextQuestion(t) {
  let { key: k, n } = t,
    o = docSubject(k),
    f = isFt(k),
    notes = t.add ? [] : n === 3 ? o.ideaMods[0] : o.ideas[n],
    hint = notes?.[t.step];
  if (t.ready)
    return (
      '<div class="cluster">' +
      fields[f][n].map((s, i) => B('调整' + s, 'triField:' + i, 'tryReply')).join('') +
      (n === 3 ? B('新增模块', 'triAdd', 'tryReply') : '') +
      '</div>'
    );
  if (k === 'p' && n === 0 && t.field == null) {
    let known = introLabels.slice(1, 4).map(memoryOf);
    if (t.step === 0 && known.every(Boolean))
      return (
        B(I('spark', 15) + '用项目记忆整理立项草稿', 'memOutline', 'tryReply') +
        '<div class="dim">可以先看草稿，确认后再写入立项书。</div>'
      );
    if (known[t.step]) hint = known[t.step];
  }
  let stuff = hint ? B(I('spark') + '<span>' + E(hint) + '</span>', 'triSuggest', 'tryReply') : '';
  return (
    stuff +
    '<div class="cluster">' +
    (n === 3 ? '' : B(I('user', 13) + ' 指派补充', 'assign', 'thinbtn')) +
    (t.step > 0 && t.field == null ? B('整理现有内容', 'triSummarize', 'thinbtn') : '') +
    '</div>'
  );
}
function discussionHere() {
  if (['proposal', 'design', 'overview'].includes(v) && !mdPreview?.back) return '';
  if (mdPreview?.proposal && mdPreview.saveCmd) return '';
  return mdPreview?.title || titleOf(v);
}
function tabGuide() {
  const hints = {
    scope: '我可以结合用户最想做的事，帮你判断先做哪几个功能。',
    research: '把资料拖到中间。整理后，可以问我哪些困难反复出现。',
    evidence: '你可以选中原话继续聊，或让我从这份资料里找出具体的用户任务。',
    prds: '这里是以前的稿子，只供查看。新的内容都写在项目的 PRD 里。',
    features: '说一个你想解决的麻烦，我可以帮你拆成几个值得做的功能。',
  };
  return hints[v] || '可以接着刚才的话题聊，也可以直接问我当前页面的内容。';
}
// Earlier builds saved the timeout message without a typed error.
function interruptedConnection(t) {
  const [who, message, meta] = t.turns.at(-1) || [];
  if (who !== 'a' || !['failed', 'timeout'].includes(meta?.trace?.state)) return;
  if (meta.connection) return meta.connection.view === hash ? meta.connection : undefined;
  if (/^连接模型服务超时/.test(message) && meta.trace.events.some((x) => x.name === 'pm-opportunity'))
    return {};
}
function threadBody(t) {
  repairProposal(t);
  let { key: k, n } = t,
    f = isFt(k),
    o = docSubject(k);
  let turns = t.turns
    .map(([who, content, meta], j) => {
      const log = traceBlock(meta?.trace);
      if (discussionHere() && who === 'a' && j === 0 && !meta && t.turns.length === 1) return '';
      if (who === 'a' && meta?.resumePrd && j === t.turns.length - 1 && /还没生成完整的 PRD/.test(content))
        content = '上次没有生成正文。可以沿用已选范围继续写评审稿，技术细节稍后再补。';
      if (who === 'a' && meta?.resumePrd && j < t.turns.length - 1 && Advisor.options(content).length)
        return (
          log + '<details class="dim"><summary>查看当时的选项</summary>' + workText(content) + '</details>'
        );
      if (who === 'a' && !meta?.artifacts && Advisor.options(content).length)
        return log + choiceMarkup(content, j);
      if (who === 'notice') return log;
      if (who === 'a' && meta?.artifacts) return log + workCard(meta, j);
      if (
        !f &&
        n === 0 &&
        !o.ok.includes(n) &&
        j === 0 &&
        who === 'a' &&
        t.turns.length === 1 &&
        P.memory.length
      ) {
        content = introLabels.slice(1, 4).every(memoryOf)
          ? '我可以用已确认的用户问题、目标和首版范围，整理一版立项草稿。要先看看吗？'
          : '已有 ' + P.memory.length + ' 条记忆。' + questions[0][0][0];
      }
      if (who === 'trace') return '<div class="dim runreceipt">' + E(content) + '</div>';
      if (who === 'done')
        return (
          '<div class="piece">' +
          I('circle', 15) +
          '<span class="grow">已写入「' +
          sectionName(k, n) +
          '」</span>' +
          B('定位', 'triLocate', 'link') +
          (P.revisions[0]?.id === content ? B('撤销', 'triUndo', 'ghost') : '') +
          '</div>'
        );
      return (
        (who === 'u' ? '' : log) +
        '<div class="turn ' +
        (who === 'u' ? 'human' : 'robot') +
        '">' +
        (who === 'a' ? AI : '') +
        (who === 'a' ? workText(content) : '<span>' + E(content) + '</span>') +
        '</div>' +
        (who === 'u' ? log : '')
      );
    })
    .join('');
  let rest = '';
  const tab = discussionHere();
  const last = t.turns.at(-1)?.[2];
  if (
    !t.edit &&
    !busy &&
    config.enabled &&
    pendingPRD(t) &&
    !Advisor.options(t.turns.at(-1)[1]).length &&
    (last.retryPrd || /还没生成完整的 PRD/.test(t.turns.at(-1)[1]))
  )
    return (
      turns +
      '<div class="cluster recovery">' +
      B('继续生成 ' + E(prdLabel(last.resumePrd)) + ' 评审稿', 'prd.resume', 'primary mini') +
      '</div>'
    );
  if (!t.edit && (last?.resumePrd || last?.artifacts?.at(-1)?.template)) return turns;
  if (!t.edit && Advisor.options(t.turns.at(-1)?.[1] || '').length) return turns + recallCard(t);
  const connection = interruptedConnection(t);
  if (connection && !t.edit && !t.pending && !t.completed && !tab && !busy) {
    const local = !connection.prd && k === 'p' && n === 0 && !o.ok.includes(n);
    return (
      turns +
      '<div class="cluster recovery">' +
      (config.enabled ? B('重新发送', 'triReconnect', 'secondary mini') : '') +
      (local ? B('直接填写立项书', 'triOffline', 'ghost mini') : '') +
      '</div>'
    );
  }
  if (tab && !t.edit) {
    const button =
      v === 'scope' && config.enabled && P.fs.length
        ? B('分析功能先后顺序', 'rankExplain', 'tryReply')
        : v === 'prds'
          ? B('打开 PRD', 'prd.new', 'tryReply')
          : '';
    return (
      '<div class="slice">' +
      E(tab) +
      '</div>' +
      recentCarry(t) +
      turns +
      '<div class="turn robot">' +
      AI +
      '<span>' +
      E(tabGuide()) +
      '</span></div>' +
      button +
      recallCard(t)
    );
  }
  if (t.edit) rest = card(t);
  else if (t.collecting && !t.paused && needsTask(t)) rest = taskPicker(t);
  else if (t.collecting && !t.paused)
    rest = '<div class="missingQuestion">' + E(questions[f][n][t.step]) + '</div>' + nextQuestion(t);
  else if (canCommit(t))
    rest =
      (t.lastWork ? '<div class="slice">此前的章节提议 · ' + E(sectionName(t.key, t.n)) + '</div>' : '') +
      card(t);
  else if (t.paused) rest = B(I('file') + '重新查看待确认内容', 'triResume', 'tryReply');
  else if (t.completed) {
    let next = chapterNames[f].findIndex((x, i) => !o.ok.includes(i));
    rest =
      '<div class="cluster">' +
      (next >= 0
        ? B('继续梳理 · ' + sectionName(k, next) + I('arrow'), 'triSection:' + next, 'tryReply')
        : f
          ? Pgo('去规划版本 ' + I('arrow'), 'scope', 'tryReply')
          : Pgo('去规划资源 ' + I('arrow'), 'resource', 'tryReply')) +
      B('继续修改', 'triAmend', 'thinbtn') +
      (n === 3 ? B('新增模块', 'triAdd', 'thinbtn') : '') +
      '</div>';
  } else rest = nextQuestion(t);
  return `<div class="slice">${E(sectionName(k, n))}</div>${recentCarry(t) + turns + rest + (t.collecting || t.edit ? '' : recallCard(t) + coachTools())}`;
}
function chatMarkup() {
  let t = currentThread();
  const scope = mdPreview?.prd || pendingPRD(t);
  const hint = scope ? 'PRD · ' + prdLabel(scope) : '写入前确认';
  return `<div class="chatbar"><span class="headingAI flex">${B(I('left') + '文档', 'triRead', 'mini chatOpen')}${AI}项目助手</span><div class="hstack">${B(I('spark', 14) + '记忆 ' + P.memory.length, 'memPick', 'contextPick', '引用项目记忆') + ib('history', 'chat.history', '历史对话') + ib('plus', 'chat.new', '新对话')}</div></div>
 ${recallBar()}<div class="thread" role="log" aria-label="讨论记录" aria-live="polite">${threadBody(t)}</div>
 <div class="chatfoot"><div class="composer"><textarea id="say" aria-label="向项目助手发消息" rows="2" placeholder="${t.pending ? '继续补充，或告诉我哪里需要修改…' : '说说你的想法…'}">${E(t.input)}</textarea>
 <div class="between">${B(I('file') + '<span class="cut">' + E(discussionHere() || mdPreview?.title || docName(t.key)) + '</span>' + I('down', 13), 'triThreads', 'binding', '切换讨论文档') + ib('up', 'triSend', '发送', 'send')}</div></div>
 <div class="hintline"><span class="flex">${I('circle', 13)}${E(hint)}</span>${agentBadge()}</div></div>`;
}
function scrollChat() {
  let node = $('.thread');
  if (!node) return;
  node.scrollTop = node.scrollHeight;
  const editor = node.querySelector('#editPart0')?.closest('.proposalCard');
  if (currentThread().edit && editor)
    node.scrollTop += editor.getBoundingClientRect().top - node.getBoundingClientRect().top - 8;
}
function redrawChat() {
  if (
    mdPreview?.proposal &&
    mdPreview?.saveCmd &&
    (!canCommit(currentThread()) || mdPreview.text !== Documents.chapter(P, P.focus, currentThread()).text)
  ) {
    render(true);
    return;
  }
  syncConversation(P, currentThread());
  save();
  $('.companion').innerHTML = chatMarkup();
  const badge = $('.subnav [data-do="go:memory/' + P.id + '"] .cut');
  if (badge)
    badge.textContent = '项目记忆' + (waitingMemories().length ? ' · ' + waitingMemories().length : '');
  scrollChat();
  refreshAgentUI();
}
function readerScroll(n, mark = false) {
  const headings =
    P.focus === 'p'
      ? ['背景与目标', '选定做法', '可行性与风险']
      : ['用户场景', '目标与验收', '方案与取舍', '模块设计'];
  let node = $$('.mdReader h2').find((h) => h.textContent === headings[n]),
    reader = $('.reader');
  if (!node || !reader) return;
  if (mark) node.classList.add('marked');
  if (
    mark ||
    node.getBoundingClientRect().bottom > reader.getBoundingClientRect().bottom ||
    node.getBoundingClientRect().top < reader.getBoundingClientRect().top
  )
    node.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
function refreshPart(n, flash = false) {
  if (v === 'proposal' || v === 'design') {
    const root = $('.reader'),
      prev = root.scrollTop;
    $('.sheet').innerHTML = readerDoc();
    root.scrollTop = prev;
    readerScroll(n, flash);
  } else if (flash) {
    jumpDoc(P.focus, n, true);
    return;
  }
  redrawChat();
}
let afterJump = null;
function jumpDoc(k, n, mark = false, showChat = false) {
  let path = docUrl(k, n);
  afterJump = { n, mark, showChat };
  nav(path);
}
function onDisplay() {
  if (!$('.thread')) return;
  if (afterJump) {
    let { showChat, n, mark } = afterJump;
    afterJump = null;
    document.body.classList.toggle('chatOn', showChat);
    readerScroll(n, mark);
  } else if (((v === 'proposal' && a !== undefined) || (v === 'design' && b !== undefined)) && step() >= 2)
    readerScroll(step());
  scrollChat();
}
function selectChapter(n) {
  let k = P.focus;
  docSubject(k).at = n;
  makeThread(k, n);
  jumpDoc(k, n, false, true);
}
function startCard(t) {
  t.step = missingPart(t);
  t.collecting = t.step >= 0;
  t.pending = !t.collecting;
  t.paused = false;
  t.edit = false;
  t.completed = false;
  t.ready = false;
  t.field = null;
  if (t.collecting) {
    repairProposal(t);
    return;
  }
  t.values = t.values.map((s) => s.trim());
  t.step = t.values.length;
}
function sendTurn(raw) {
  let t = currentThread(),
    k = t.key,
    n = t.n,
    f = isFt(k),
    o = docSubject(k),
    s = raw.trim();
  if (!s) {
    $('#say').focus();
    return;
  }
  if (t.edit) return toast('请先预览或取消卡片中的修改');
  if (s.length > 12000) return toast('单条消息请控制在 12000 字以内');
  if (
    /^(?:请|帮我|请帮我)?(?:把|将)?(?:这份|这篇|刚才的|这个)?\s*(?:PRD|文档|草稿)?\s*(?:确认写入|保存|写入|存入)(?:到|至)?(?:中间|中栏|项目|PRD|当前|的|文档|模块|里|这份|草稿|\s)*[！。!]*$/i.test(
      s,
    )
  ) {
    const artifact = t.turns.at(-1)?.[2]?.artifacts?.at(-1);
    if (!mdPreview?.saveCmd && artifact?.template)
      workAction('work.open:' + (t.turns.length - 1) + ':' + (t.turns.at(-1)[2].artifacts.length - 1));
    if (mdPreview?.prd && mdPreview.saveCmd) {
      t.input = '';
      return act(mdPreview.saveCmd);
    }
    if (mdPreview?.prd && mdPreview.ref?.saved) return toast('这份 PRD 已经保存。');
  }
  if (config.enabled && pendingPRD(t) && inferPRD(s, false, pendingPRD(t))) return agentSend(s, false);
  repairProposal(t);
  if (/^讨论《/.test(s)) {
    if (!config.enabled) return toast('请先开启模型对话，选中的内容已保留。');
    return agentSend(s, false);
  }
  if (discussionHere()) {
    if (recallLocal(t, s)) return;
    if (config.enabled) return agentSend(s, false);
    if (localAdvice(t, s, false)) return;
    return toast('请开启模型对话，或打开功能设计、立项书继续本地引导。');
  }
  if (taskResponse(t, s)) return;
  if (!canCommit(t) && /^(?:确认|确定|确认写入|写入本文|可以写入)[。！! ]*$/.test(s)) {
    t.input = '';
    redrawChat();
    return toast('还有内容没说清楚，暂时不会写入。');
  }
  if (recallLocal(t, s) || localAdvice(t, s, false)) return;
  if (canCommit(t) && /^(?:确认|确定|确认写入|写入本文|写入|可以写入)[。！! ]*$/.test(s)) return commit();
  if (config.enabled && !/^(确认|确定|确认写入|暂不写入|取消)$/.test(s)) return agentSend(s, false);
  t.input = '';
  t.receipt = null;
  t.turns.push(['u', s, localTrace('继续当前章节', '应用本地引导规则，确认卡由你决定是否写入。')]);
  if (t.pending || t.paused) {
    if (/^(确认|确定|就这样|可以|确认写入|好的?|同意|没问题)[！。! ]*$/.test(s)) {
      t.turns.push(['a', '请核对下面这版文字，点「确认写入」后正文才会更新。']);
      t.paused = false;
      t.pending = true;
    } else if (/^(先不写|暂不写入|暂缓|取消|不写)[。！! ]*$/.test(s)) {
      pause(t);
    } else {
      let ind = fields[f][n].findIndex((x) => s.startsWith(x));
      let text = s;
      if (ind >= 0)
        text = s
          .slice(fields[f][n][ind].length)
          .replace(/^[：:， ]+|^改为|^改成/g, '')
          .trim();
      if (ind < 0 && f && n === 1)
        ind = /时间|抽样|测试|样本|周/.test(s) ? 2 : /失败|超时|达标|算成功|通过/.test(s) ? 1 : 0;
      if (ind < 0) ind = t.values.length - 1;
      if (s.startsWith('补充'))
        t.values[ind] = (t.values[ind] || '') + ' ' + s.slice(2).replace(/^[：: ]+/, '');
      else t.values[ind] = text.replace(/^改为|^改成|^换成/, '') || s;
      startCard(t);
    }
  } else if (t.completed || t.ready || t.field != null) {
    if (t.field == null) {
      let ind = fields[f][n].findIndex((x) => s.startsWith(x));
      if (ind < 0) {
        t.ready = true;
        t.completed = false;
        t.waiting = s;
        t.turns.push(['a', '这段补充应该放在哪一项？选好后我会先展示修改前后的内容。']);
      } else {
        t.values = readValue(k, n);
        t.values[ind] = s.slice(fields[f][n][ind].length).replace(/^[：:， ]+/, '') || s;
        startCard(t);
      }
    } else {
      t.values = readValue(k, n);
      t.values[t.field] = s;
      startCard(t);
    }
  } else {
    t.values[t.step] = s;
    startCard(t);
  }
  if (t.turns.at(-1)?.[0] === 'u')
    t.turns.push(['a', t.pending ? '这一段整理好了。' : '这部分先记在草稿里。']);
  rememberLast(t);
  redrawChat();
  $('#say').focus({ preventScroll: true });
}
function pause(t) {
  t.pending = false;
  t.paused = true;
  t.turns.push(['a', '先保留在这段对话里。你可以继续补充，文档保持原样。']);
}
const clone = (x) => JSON.parse(JSON.stringify(x));
function commit() {
  const t = currentThread(),
    { key: k, n } = t,
    o = docSubject(k),
    ft = isFt(k);
  if (!canCommit(t)) return toast('请先补全这段内容。');
  let before = { d: clone(o.d), ok: o.ok.slice(), edits: o.edits || 0 };
  if (ft)
    Object.assign(before, {
      mods: clone(o.mods),
      rev: o.rev,
      ai: o.ai,
      criteria: o.criteria,
      fallback: o.fallback || '',
      days: o.days,
      prio: o.prio,
    });
  else before.choice = P.choice;
  if (!ft && o.ok.includes(n)) invalidateDecision(P);
  if (n === 3) {
    if (t.add) o.mods.push(t.values.slice());
    else o.mods[0] = t.values.slice();
  } else o.d[n] = t.values.slice();
  if (!o.ok.includes(n)) o.ok.push(n);
  if (ft) {
    if (n === 2) {
      o.prio = 'P' + (t.prio ?? o.prio[1]);
      o.days = t.days ?? o.days;
    }
    if (n === 1 && t.quality != null) {
      o.criteria = t.quality;
      o.fallback = t.fallback;
      o.ai = !!t.quality;
    }
    o.rev++;
    if (o.in && P.locked) setLock();
  } else if (n === 1) P.choice = t.choice ?? P.choice;
  o.edits = (o.edits || 0) + 1;
  let id = ++P.serial;
  let label = '我确认写入《' + docName(k) + '》 · ' + sectionName(k, n);
  P.revisions.unshift({
    id,
    k,
    n,
    label,
    receipt: t.receipt,
    values: t.values.slice(),
    before,
    add: !!t.add,
    reopen: S.todo.map((item, i) => (item[1] === docUrl(k, n) && !item[3] ? i : -1)).filter((i) => i >= 0),
  });
  taskDone(docUrl(k, n));
  t.turns.push(['done', id]);
  t.pending = false;
  t.edit = false;
  t.completed = true;
  t.add = false;
  t.input = '';
  for (const x of waitingMemories()) {
    if (x.topic === chapterKey(k, n) && t.values.some((v) => Recall.normal(v) === Recall.normal(x.value)))
      x.status = 'documented';
  }
  change(label);
  document.body.classList.remove('chatOn');
  refreshPart(n, true);
  save();
  let count = $('.reading .area>button:nth-of-type(3) .count');
  if (count) count.textContent = todo().length || '';
}
function undo() {
  let t = currentThread(),
    r = P.revisions[0];
  if (!r || r.k !== t.key || r.n !== t.n) return toast('本次写入之后已有其他更新');
  let o = docSubject(r.k);
  if (r.k === 'p') invalidateDecision(P);
  else if (o.in) setLock();
  Object.assign(o, r.before);
  P.revisions.shift();
  (r.reopen || []).forEach((i) => {
    if (S.todo[i]) S.todo[i][3] = false;
  });
  let i = t.turns.findIndex(([who, id]) => who === 'done' && id === r.id);
  if (i >= 0) t.turns.splice(i, 1);
  t.turns.push(['a', '已撤销这次写入。提议还在这里，可以再改。']);
  t.pending = true;
  t.completed = false;
  t.values = r.values.slice();
  t.add = r.add;
  t.edit = false;
  change('撤销写入《' + docName(r.k) + '》 · ' + sectionName(r.k, r.n));
  refreshPart(r.n);
  let count = $('.reading .area>button:nth-of-type(3) .count');
  if (count) count.textContent = todo().length || '';
}
function topics() {
  let html = ['p', ...P.fs.map((_, i) => 'f' + i)]
    .map((k) => {
      const f = isFt(k);
      return (
        '<div><h4 class="wrap">' +
        E(docName(k)) +
        '</h4><div class="cluster" style="margin-top:8px">' +
        chapterNames[f]
          .map((name, j) => {
            let t = P.threads[chapterKey(k, j)];
            return B(
              name + (t?.pending || t?.paused ? ' · 待确认' : docSubject(k).ok.includes(j) ? ' ✓' : ''),
              'triJump:' + chapterKey(k, j),
              'mini secondary ' + (t === currentThread() ? 'blue' : ''),
            );
          })
          .join('') +
        '</div></div>'
      );
    })
    .join('');
  modal('切换讨论', html + B(I('plus') + '新建功能', 'newf', 'secondary'));
}
function trioAct(cmd, el) {
  const [c, x] = cmd.split(':'),
    t = currentThread(),
    k = t.key,
    o = docSubject(k),
    n = t.n;
  switch (c) {
    case 'triChat':
      document.body.classList.add('chatOn');
      scrollChat();
      break;
    case 'triRead':
      document.body.classList.remove('chatOn');
      readerScroll(n);
      break;
    case 'triThreads':
      topics();
      break;
    case 'triJump': {
      let [dest, ch] = x.split('_');
      jumpDoc(dest, +ch, false, true);
      break;
    }
    case 'triSection':
      selectChapter(+x);
      break;
    case 'triNew':
      modal(
        '发起讨论',
        item(I('file'), '梳理立项需求', P.name, 'triJump:p_' + chapterIndex('p')) +
          item(I('plus'), '设计新功能', '从一个想法开始', 'newf') +
          item(I('history'), '继续已有讨论', '按文档选择话题', 'triThreads'),
      );
      break;
    case 'triReconnect': {
      const failed = interruptedConnection(t);
      if (!failed || !config.enabled) break;
      const text = $('#say').value.trim();
      if (!text) return $('#say').focus();
      if (text === t.turns.at(-2)?.[1]) return agentSend(text, false, failed.prd);
      return sendTurn(text);
    }
    case 'triOffline':
      if (!interruptedConnection(t) || k !== 'p' || n !== 0 || o.ok.includes(n)) break;
      t.editValues = proposalLabels(t).map((_, i) => t.editValues?.[i] || t.values[i] || '');
      t.edit = true;
      redrawChat();
      $('#editPart0')?.focus();
      break;
    case 'triSend':
      sendTurn($('#say').value);
      break;
    case 'triSuggest':
      sendTurn(el.innerText);
      break;
    case 'triField':
      if (t.waiting) {
        t.values = readValue(k, n);
        t.values[+x] = t.waiting;
        t.waiting = '';
        startCard(t);
        redrawChat();
        break;
      }
      t.ready = false;
      t.completed = false;
      t.field = +x;
      t.step = +x;
      t.turns.push(['a', questions[isFt(k)][n][+x]]);
      redrawChat();
      break;
    case 'triEdit':
      if (!canCommit(t)) break;
      t.edit = true;
      t.editValues = t.values.slice();
      redrawChat();
      break;
    case 'triCancel':
      t.edit = false;
      redrawChat();
      break;
    case 'triPreview':
      if (Advisor.gap(t.editValues, proposalLabels(t)) >= 0)
        return toast('请填写具体内容，暂时不确定可以先取消修改。');
      if ($('#chatDays')) {
        if (num('chatDays') <= 0) return toast('请填写有效的研发人天');
        t.days = num('chatDays');
        t.prio = num('chatPriority');
      }
      if ($('#chatQuality')) {
        t.quality = val('chatQuality');
        t.fallback = val('chatFallback');
        if (!!t.quality !== !!t.fallback) return toast('AI 质量标准和接管规则请同时填写');
      }
      if ($('#chatChoice')) t.choice = num('chatChoice');
      t.values = t.editValues.map((x) => x.trim());
      startCard(t);
      redrawChat();
      break;
    case 'triPause':
      pause(t);
      redrawChat();
      break;
    case 'triResume':
      startCard(t);
      redrawChat();
      break;
    case 'triAmend':
      t.completed = false;
      t.ready = true;
      t.turns.push(['a', '需要调整哪一项？']);
      redrawChat();
      break;
    case 'triAdd':
      t.completed = false;
      t.ready = false;
      t.add = true;
      t.values = [];
      t.step = 0;
      t.field = null;
      t.turns.push(['a', questions[1][3][0]]);
      redrawChat();
      break;
    case 'triSummarize':
      if (t.field != null) {
        t.values = readValue(k, n);
        t.field = null;
      } else t.values = fields[isFt(k)][n].map((_, i) => t.values[i] || '');
      startCard(t);
      t.edit = true;
      t.editValues = t.values.slice();
      redrawChat();
      break;
    case 'triWrite':
      commit();
      break;
    case 'triLocate':
      jumpDoc(k, n, true);
      break;
    case 'triUndo':
      undo();
      break;
    case 'triLog': {
      let rev = P.revisions.filter((r) => r.k === k);
      modal(
        '文档修订',
        rev
          .map(
            (r) =>
              '<div class="box"><b>' +
              E(r.label) +
              '</b><p class="dim pre">' +
              E(r.values.join('\n')) +
              (r.receipt ? '<br>' + E([r.receipt.skill, ...r.receipt.sources].join(' · ')) : '') +
              '</p></div>',
          )
          .join('') || '<p class="hint">当前为初始版本，确认写入后会在这里保留记录。</p>',
      );
      break;
    }
  }
}
