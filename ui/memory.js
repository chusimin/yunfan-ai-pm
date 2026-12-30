'use strict';
function syncConversation(owner, t) {
  const active = t.turns.at(-1)?.[0] === 'u';
  const result = Recall.prepare(owner, t, '', active);
  if (result.warning) toast(result.warning);
}
function rememberLast(t, force = false) {
  const last = Recall.rounds(P).at(-1);
  if (last && last.q === t.turns.findLast((x) => x[0] === 'u')?.[1]) Recall.propose(P, last, force);
}
function waitingMemories() {
  return (P.suggestions || []).filter((x) => ['pending', 'later'].includes(x.status));
}
function recallBar() {
  const g = Recall.progress(P, S.todo),
    count = waitingMemories().length;
  const key = mdPreview?.prd || pendingPRD(currentThread());
  const status = key ? '项目进度 · ' + g.summary.split(' · ')[0] : g.summary;
  return (
    '<div class="recallBar">' +
    B(
      I('flag', 14) + '<span class="cut">' + E(status) + '</span>' + I('down', 13),
      'recall.status',
      'recallStatus',
      g.summary,
    ) +
    B(count ? count + ' 待确认' : '回看', 'recall.index', 'link mini', '查看近期问答与项目记忆') +
    '</div>'
  );
}
function recallStatus() {
  const g = Recall.progress(P, S.todo);
  return (
    note('flag', g.summary, '下一步 · ' + g.next) +
    g.features.map((f) => note('box', f.name, f.info)).join('') +
    g.blockers.map((x) => note('todo', '阻塞', x)).join('') +
    g.tasks.map((x) => note('clock', '待办', x)).join('') +
    '<div class="cluster">' +
    Pgo('项目记忆', 'memory', 'secondary mini') +
    Pgo('版本范围', 'scope', 'ghost mini') +
    Pgo('验收用例', 'tests', 'ghost mini') +
    '</div>'
  );
}
function recallCard(t) {
  const key = chapterKey(t.key, t.n);
  const pending = waitingMemories().filter((x) => x.status === 'pending' && x.topic === key);
  if (!pending.length) return '';
  const first = pending.at(-1);
  const changes = pending.filter((x) => x.round === first.round);
  return (
    '<section class="proposalCard recallCard"><div class="cardtop"><b>建议记入项目</b>' +
    tag('第 ' + first.round + ' 轮 · 待确认', 'orange') +
    '</div><div class="cardbody">' +
    changes
      .map(
        (x) =>
          '<div class="points"><b>' +
          E(x.title) +
          '</b>' +
          (x.base ? '<div class="dim">原值 · ' + E(Recall.clip(x.base, 90)) + '</div>' : '') +
          E(Recall.clip(x.value, 160)) +
          '</div>',
      )
      .join('') +
    '</div><div class="cardfoot">' +
    B('核对并确认', 'recall.review:' + first.round, 'primary') +
    B('暂存', 'recall.later:' + first.round, 'ghost') +
    B('驳回', 'recall.reject:' + first.round, 'ghost') +
    '</div></section>'
  );
}
function recallLocal(t, s) {
  const memory = /^(?:查看|看看|列出|显示|有哪些)?(?:当前|本)?项目记忆(?:有哪些|是什么)?[？?。]*$/.test(s);
  const status =
    /^(?:请|帮我)?(?:查看|看看|列出|显示|总结一下|汇报一下)?(?:当前|本|这个)?(?:项目)?(?:进度|进展|做完了什么|还有哪些没做|做到哪了|做到哪一步了|完成情况|进度如何|进度怎么样|进展如何|现在做到哪了|现在做完哪些了)[？?。]*$/.test(
      s,
    );
  const explicit = /^(?:请|帮我)?(?:记住|记下|记录一下|记一下|保存到项目记忆)[：:， ,]*\S/.test(s);
  const lookup = s.match(
    /^(?:请|帮我)?(?:查看|回看|查一下)?第\s*(\d+)\s*轮(?:的)?(?:原文|原话|内容|说了什么|我说了什么|对话)?[？?。]*$/,
  );
  if (!memory && !status && !explicit && !lookup) return false;
  const g = Recall.progress(P, S.todo);
  let reply;
  if (explicit) reply = '我会列出需要确认的内容。只有你确认后才会写入项目记忆。';
  else if (lookup) {
    const r = Recall.rounds(P).find((x) => x.id === Number(lookup[1]));
    reply = r ? '第 ' + r.id + ' 轮 · 你\n' + r.q + '\n\n助手\n' + r.a : '当前上下文中找不到这一轮。';
  } else if (status) {
    reply = [
      P.name + ' · ' + g.summary,
      ...g.features.map((x) => x.name + ' · ' + x.info),
      ...g.blockers.map((x) => '阻塞 · ' + x),
      ...g.tasks.map((x) => '待办 · ' + x),
      '下一步 · ' + g.next,
      '依据 · 版本范围、评审与验收记录、项目分工',
    ].join('\n');
  } else
    reply = [
      '「' + P.name + '」已确认的记忆',
      ...P.memory.map((x) => x.title + ' · ' + x.value),
      ...Recall.records(P, S.todo).map((x) => x.title + ' · ' + x.value + '（' + x.source + '）'),
    ].join('\n');
  t.input = '';
  t.turns.push(
    ['u', s, explicit ? {} : { localOnly: true }],
    [
      'a',
      reply,
      localTrace(explicit ? '提取项目记忆' : '查阅本地记录', '仅在本机处理，不向模型重复发送查询结果。'),
    ],
  );
  if (explicit) {
    rememberLast(t, true);
    if (!waitingMemories().some((x) => x.round === P.roundCounter))
      t.turns.at(-1)[1] = '已核对现有记录，没有新的变更。';
  }
  redrawChat();
  return true;
}
function recallArchive(owner) {
  const all = Recall.rounds(owner);
  const blocks = owner.summaries || [];
  const waiting = owner === P ? waitingMemories() : [];
  const list = (r) =>
    '<details><summary>第 ' +
    r.id +
    ' 轮 · ' +
    E(Recall.clip(r.q, 42)) +
    '</summary><p>' +
    E(r.q) +
    '</p><p>' +
    E(r.a) +
    '</p>' +
    (owner === P
      ? B('提取我的提问', 'recall.extract:' + r.id, 'secondary mini') +
        (!r.source.localOnly ? B('提取助手答复', 'recall.answer:' + r.id, 'ghost mini') : '')
      : '') +
    '</details>';
  const archived = new Set(blocks.flatMap((b) => b.entries.map((e) => e.id)));
  const lookup = new Map(all.map((r) => [r.id, r]));
  return (
    '<div class="recallHistory">' +
    (waiting.length ? '<h3>待确认与暂存</h3>' : '') +
    [...new Set(waiting.map((x) => x.round))]
      .reverse()
      .map((id) =>
        item(
          I('spark'),
          '第 ' + id + ' 轮',
          waiting
            .filter((x) => x.round === id)
            .map((x) => x.title)
            .join('、'),
          'recall.review:' + id,
        ),
      )
      .join('') +
    '<h3>分段摘要 · ' +
    blocks.length +
    ' 组</h3><p class="dim">按完整问答计轮，最多带入 19 轮历史与当前提问。展开可查原文。</p>' +
    blocks
      .slice()
      .reverse()
      .map(
        (b) =>
          '<details><summary>第 ' +
          b.from +
          '–' +
          b.to +
          ' 轮 · 已压缩</summary>' +
          b.entries
            .filter((e) => lookup.has(e.id))
            .map(
              (e) =>
                '<p>' +
                E(e.kind + ' · ' + e.user) +
                '<br>' +
                E('助手 · ' + e.assistant) +
                '</p>' +
                (owner === P ? B('纠正摘要', 'recall.correct:' + e.id, 'ghost mini') : '') +
                list(lookup.get(e.id)),
            )
            .join('') +
          '</details>',
      )
      .join('') +
    '<h3>近期问答</h3>' +
    all
      .filter((r) => !archived.has(r.id))
      .reverse()
      .map(list)
      .join('') +
    '</div>' +
    (owner === P ? B('重新开始上下文', 'recall.reset', 'ghost mini') : '')
  );
}
function recallReview(id) {
  const items = waitingMemories().filter((x) => x.round === id);
  if (!items.length) return toast('没有新的待确认内容');
  const source = Recall.rounds(P).find((r) => r.id === id);
  const body = items
    .map((x) => {
      const i = P.suggestions.indexOf(x),
        old = P.memory.find((m) => m.title === x.title);
      return (
        '<section class="recallReview"><label><input type="checkbox" id="keep' +
        i +
        '" checked> ' +
        E(x.kind === '历史陈述' ? '用户陈述' : x.kind) +
        ' · 记入项目</label>' +
        (old ? '<p class="dim">当前 v' + (old.version || 1) + ' · ' + E(old.value) + '</p>' : '') +
        (Recall.check(P, x, x.title, x.value) ? '<p>原记录已变化，请核对以上最新内容。</p>' : '') +
        input('标题', 'topic' + i, x.title, '', 'maxlength="30"') +
        ta('拟写入内容', 'content' + i, x.value, '', 'rows="3"') +
        '</section>'
      );
    })
    .join('');
  modal(
    '核对项目记忆 · 第 ' + id + ' 轮',
    (source
      ? '<details><summary>查看对话来源</summary>' +
        workText(source.q) +
        '<b>助手</b>' +
        workText(source.a) +
        '</details>'
      : '') +
      body +
      '<p class="dim">未勾选项将暂存。只更新项目记忆，正文保持原样。已锁定的验收标准或范围如需调整，将单独提示复审。</p><div class="cluster">' +
      B('全部暂存', 'recall.later:' + id, 'ghost mini') +
      B('全部驳回', 'recall.reject:' + id, 'ghost mini') +
      '</div>',
    '确认写入所选',
    'recall.apply:' + id,
  );
  for (const x of items) {
    const m = P.memory.find((m) => m.title === x.title);
    const node = $('#keep' + P.suggestions.indexOf(x));
    node.dataset.base = JSON.stringify([m?.value ?? null, m?.version || 0]);
  }
}
function needsReview(title) {
  return P.locked && /验收|通过标准|响应时间|生成时间|时间目标|首版范围|本期范围/.test(title);
}
function recallAct(cmd) {
  const [c, k] = cmd.split(':'),
    id = Number(k);
  if (c === 'recall.draft') return modal('建项对话 · 本地回看', recallArchive(draft()), '', '', true);
  if (!P || P.stage === 7 || (P.ws || 0) !== S.ws) return;
  const group = waitingMemories().filter((x) => x.round === id);
  switch (c) {
    case 'recall.status':
      return modal('项目进度', recallStatus());
    case 'recall.checks':
      return modal(
        '历史验收 · 不计入当前进度',
        P.checkHistory
          .map((row) => {
            const snap = P.snapshots?.find((x) => x.at === row.snapshot);
            const labels = snap ? Recall.cases({ fs: snap.features }) : [];
            return (
              note('history', row.version + ' · ' + new Date(row.date).toLocaleString('zh-CN'), row.reason) +
              '<div>' +
              row.tests
                .map(
                  (v, i) =>
                    '<p>' +
                    E(
                      'T' +
                        (i + 1) +
                        ' ' +
                        (labels[i]?.[0] || '') +
                        ' · ' +
                        ['未验证', '通过', '未通过'][v || 0],
                    ) +
                    '</p>',
                )
                .join('') +
              workText(row.note) +
              '</div>'
            );
          })
          .join(''),
      );
    case 'recall.index':
      return modal('项目记忆与对话', recallArchive(P), '', '', true);
    case 'recall.versions': {
      const m = P.memory[id];
      return modal(
        m.title + ' · 版本记录',
        [m, ...m.history.slice().reverse()]
          .map((v) => note('history', 'v' + v.version + ' · ' + v.source, v.value))
          .join(''),
      );
    }
    case 'recall.reset':
      return modal(
        '重新开始对话？',
        '旧对话原文留在讨论记录里，旧摘要、未确认提议和未写入的章节草稿不再用于后续讨论。已确认的项目记录保持不变。',
        '重新开始',
        'recall.clear',
      );
    case 'recall.clear':
      if (activeModal !== 'recall.clear') return;
      resetSourceContext();
      again();
      return;
    case 'recall.correct':
    case 'recall.corrected': {
      const r = Recall.rounds(P).find((x) => x.id === id);
      if (!r || !P.summaries?.some((b) => b.entries.some((e) => e.id === id))) return;
      if (c === 'recall.correct')
        return modal(
          '纠正第 ' + id + ' 轮摘要',
          ta(
            '用户表述 · 只调整对话回忆',
            'corrected',
            Recall.digest(r).user,
            '',
            'maxlength="160" rows="4"',
          ) + workText(r.q),
          '保存摘要',
          'recall.corrected:' + id,
        );
      if (activeModal !== cmd || !val('corrected')) return;
      r.source.correction = val('corrected');
      for (const block of P.summaries)
        block.entries = block.entries.map((e) => (e.id === id ? Recall.digest(r) : e));
      save();
      return recallAct('recall.index');
    }
    case 'recall.answer':
    case 'recall.extract': {
      const r = Recall.rounds(P).find((x) => x.id === id);
      if (!r) return;
      if (c === 'recall.answer') {
        P.suggestions ??= [];
        if (!group.some((x) => x.kind === '助手草稿'))
          P.suggestions.push({
            title: '讨论纪要 · 第 ' + id + ' 轮',
            value: r.a,
            round: id,
            topic: r.topic,
            kind: '助手草稿',
            base: null,
            version: 0,
            status: 'pending',
          });
      } else Recall.propose(P, r, true);
      save();
      return recallReview(id);
    }
    case 'recall.later':
    case 'recall.reject':
      for (const x of group) x.status = c === 'recall.later' ? 'later' : 'rejected';
      again();
      return;
    case 'recall.review':
      return recallReview(id);
    case 'recall.apply': {
      if (activeModal !== cmd || !group.length) return;
      const changes = [],
        titles = new Set();
      for (const x of group) {
        const i = P.suggestions.indexOf(x),
          box = $('#keep' + i);
        if (!box?.checked) continue;
        const title = val('topic' + i),
          value = val('content' + i);
        const [base, version] = JSON.parse(box.dataset.base);
        const error = Recall.check(P, { ...x, base, version }, title, value);
        if (error) return toast(error);
        if (titles.has(title)) return toast('请核对同名条目，每次只确认一个版本');
        titles.add(title);
        const index = P.memory.findIndex((m) => m.title === title);
        changes.push({ x, index, title, value });
      }
      if (!changes.length) return toast('请勾选要写入的内容');
      const impact = changes.some((y) => needsReview(y.title));
      if (impact && !$('#approveImpact')?.checked) {
        if (!$('#approveImpact'))
          $('.recallReview').insertAdjacentHTML(
            'beforebegin',
            '<label><input type="checkbox" id="approveImpact"> 确认解除当前版本锁定，原验收结果失效，返回功能设计复审</label>',
          );
        $('#approveImpact').scrollIntoView();
        return;
      }
      for (const x of group) x.status = 'later';
      for (const { x, index, title, value } of changes) {
        Recall.write(P, index, title, value, '对话第 ' + id + ' 轮');
        x.status = 'accepted';
      }
      if (impact) setLock('项目记忆调整 · ' + [...titles].join('、'));
      if (v === 'tests' && impact) {
        change('确认项目记忆并返回复审');
        nav(rel('scope'));
        return;
      }
      change('确认项目记忆 · ' + [...titles].join('、'));
      again();
      toast('已写入项目记忆');
      return;
    }
  }
}
