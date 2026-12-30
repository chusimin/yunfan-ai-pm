'use strict';

// Each workspace has an active draft and a list of resumable conversations.
function byline(s) {
  return '<span class="sep">·</span>' + s;
}
function mast(icon, label, title, info, actions = '', owner = null) {
  return `<header class="mast"><div class="doclabel flex">${I(icon, 16) + E(label)}</div><div class="between"><h1 class="docTitle">${E(title)}</h1>${actions ? '<div class="cluster">' + actions + '</div>' : ''}</div>
 <div class="docby flex">${owner == null ? '' : av(+owner, 23) + people[owner]}${info}</div></header>`;
}
const freshStart = () => {
  const d = v === 'start' && config.enabled && !S.out && draft();
  return !!d && !d.manual && !d.existing && !d.turns.length;
};
const startIdeas = [
  '我想做一个访谈助手，写报告时能很快找到受访者说过的原话。',
  '给门店运营用，输入菜名就能写出菜品介绍，要有出处，不能编。',
  '做一个客服自动回复工具，先回答常见的退换货问题，拿不准的转人工。',
];
const introLabels = ['项目名称', '用户与问题', '项目目标', '首版范围', '研发人天上限'];
const introQuestions = [
  '你想做一个什么项目？可以直接说项目名称，也可以讲讲你的想法。',
  '谁会用它？比如，每周都得整理访谈的同事。',
  '你最希望哪件事变容易？比如，几分钟就能找到原话。',
  '先做好哪一件事就够用了？',
  '团队最多能花多少时间开发？比如，一个人做 8 天就是 8 人天。',
];
const example = [
  '访谈整理助手',
  '产品经理每周要回听多场访谈，找一句用户原话常常要翻半小时。',
  '让产品经理在 2 分钟内找到带出处的原话。',
  '先整理中文访谈逐字稿，保留时间戳。暂不处理录音。',
  '8 人天',
];
function draft() {
  S.drafts ??= {};
  const active = (S.drafts[S.ws] ??= {
    draftId: crypto.randomUUID(),
    turns: [],
    items: introLabels.map((title) => ({ title, value: '', keep: true })),
    input: '',
    review: false,
    existing: false,
    skips: [],
  });
  active.draftId ??= crypto.randomUUID();
  return active;
}
function hasDraft(d) {
  return (
    !!d &&
    (d.turns.length || d.input?.trim() || d.items.some((x) => x.value) || d.outputs?.length || d.existing)
  );
}
function parkedDrafts() {
  return ((S.parked ??= {})[S.ws] ??= []);
}
function draftMenu() {
  const d = S.drafts?.[S.ws],
    n = (S.parked?.[S.ws]?.length || 0) + Number(!!hasDraft(d));
  return n ? B(I('history') + '继续草案' + (n > 1 ? ' · ' + n : ''), 'memList', 'resumeDraft') : '';
}
function switchDraft(id) {
  const current = draft(),
    list = parkedDrafts();
  if (current.draftId === id) return;
  const i = list.findIndex((x) => x.draftId === id);
  if (id && i < 0) return false;
  const next = id ? list.splice(i, 1)[0] : null;
  if (hasDraft(current)) list.unshift(current);
  if (next) S.drafts[S.ws] = next;
  else delete S.drafts[S.ws];
  draft();
}
function openDraft(id) {
  if (switchDraft(id) === false) return toast('该草案已不在列表中');
  nav('start/' + draft().draftId);
}
const memoryOf = (title) => P.memory.find((m) => m.title === title)?.value || '';
const countDraft = (d) =>
  d.items.filter((m, i) => i > 0 && m.value && m.keep && (i !== 4 || d.existing)).length;
const isRequired = (d, i) => i === 0 || (d.existing && i >= 2 && i <= 4);
const pendingIndex = (d) =>
  d.ask ?? d.items.findIndex((m, i) => i < (d.existing ? 5 : 4) && !m.value && !d.skips.includes(i));
const answerText = (q, d) =>
  q === 0
    ? introQuestions[0]
    : q === 2 && d.existing
      ? '已批准的项目目标是什么？'
      : q === 3 && d.existing
        ? '批准的项目范围是什么？可以附上决策依据。'
        : introQuestions[q];
function memoLine(title, value, commands = '', cls = '') {
  return `<div class="memoLine ${cls}"><span class="memoKey">${E(title)}</span><div class="grow pre">${value}</div><div class="hstack">${commands}</div></div>`;
}
function draftPage() {
  const d = draft(),
    name = d.items[0].value,
    q = pendingIndex(d);
  if (freshStart())
    return (
      '<div class="startPage"><h1>想做什么？说说看</h1><p>几句话就够。我先和你把用户场景一个个捋清楚：谁、什么时候、现在怎么做、卡在哪、要什么结果。想清楚了再写 PRD。</p>' +
      '<div class="composer"><textarea id="intro" rows="5" aria-label="说说你想做什么" placeholder="给谁用，帮他解决什么麻烦，已经定了什么。想到哪写到哪。">' +
      E(d.input) +
      '</textarea><div class="between"><span class="dim">Enter 发送，Shift + Enter 换行</span>' +
      B('开始捋需求' + I('arrow', 15), 'memSend', 'primary') +
      '</div></div><div class="startIdeas"><span class="dim">没想好怎么说？点一句改改看</span>' +
      startIdeas.map((s, i) => B(E(s), 'main.idea:' + i, 'tryReply')).join('') +
      '</div><details><summary>其他方式</summary><div class="cluster">' +
      B('先聊聊，稍后建项目', 'memManual', 'mini ghost') +
      B('补录已立项的项目', 'memMode', 'mini ghost') +
      '</div></details></div>'
    );
  if (!d.manual && !d.existing && !d.turns.length)
    return (
      mast('folder', '新建项目', '从一句话开始', '发送后自动创建项目，名称可以随时修改。') +
      '<div class="stageSummary"><h3>先说说你想解决什么麻烦</h3><p>比如，我想做一个访谈助手，写报告时可以快速找到受访者说过的原话。</p>' +
      B('试试这个例子', 'memExample', 'secondary') +
      '</div>'
    );
  let rows = d.items
    .map(({ title, value, keep }, i) => {
      if (!i || (i === 4 && !d.existing)) return '';
      return memoLine(
        title,
        value
          ? E(value)
          : B(I('chat', 14) + (q === i ? '正在讨论' : '通过对话补充'), 'memAsk:' + i, 'mutelink'),
        value ? ib('edit', 'memFix:' + i, '修改' + title) : '',
        !keep ? 'omit' : q === i && !d.review ? 'asking' : '',
      );
    })
    .join('');
  let feedback = d.review ? '等待你确认' : '对话草案';
  return (
    mast(
      'folder',
      '新建项目',
      name || '未命名项目',
      byline(tag(feedback, 'blue') + '<span class="sep">·</span>' + (d.existing ? '已有立项' : '从想法开始')),
      name ? ib('edit', 'memFix:0', '修改项目名称') : '',
      0,
    ) +
    `
 <div class="docpanel draftWrap"><section class="docpart">
 <div class="between"><h2 class="flex">${I('folder', 18)}项目文件夹</h2><span class="dim">尚未创建</span></div>
 <div class="folderPreview">${I('grid', 15) + nm() + I('right', 14) + I('folder', 16)}<b class="cut">${E(name || '等待命名')}</b></div></section>
 <section class="docpart"><div class="between"><h2 class="flex">${I('spark', 18)}项目记忆</h2><span class="dim" id="previewCount">${countDraft(d)} 条待保存</span></div>
 <div id="draftRows">${rows}</div>
 ${(d.outputs || []).map((o, i) => item(I('file'), mdName(o.title), '建项时保留', 'work.saved:' + i)).join('')}
 <p class="draftTip">${d.existing ? '确认后将目标、范围和人天写入已有立项记录。' : '创建后，选中的信息会用于项目对话和立项书。助手的建议留在聊天里。'}</p>
 <div class="cluster draftActions">${name ? B(I('chat', 15) + (d.review ? '查看确认卡' : '预览并创建'), 'memReview', 'secondary mini') : B(I('chat', 15) + '开始对话', 'memChat', 'secondary mini')}${go('稍后继续', 'home', 'mini ghost')}</div></section></div>`
  );
}
const enableExample = (d) => !d.turns.length || d.example;
function reviewDraft(d) {
  let lines = d.items
    .map(({ title, value, keep }, i) => {
      if (!value || (i === 4 && !d.existing)) return '';
      return `<div class="reviewItem"><label>${i ? ' <input type="checkbox" data-keep="' + i + '" ' + (keep ? 'checked' : '') + ' aria-label="保存' + E(title) + '">' : I('folder', 15)}<span><b>${E(title)}</b>${E(value)}</span></label>${ib('edit', 'memFix:' + i, '调整' + title)}</div>`;
    })
    .join('');
  return `<div class="proposalCard introCard"><div class="cardtop"><span class="flex">${I('folder', 15)}确认创建项目</span><small id="checkedTotal">已选 ${countDraft(d)} 条记忆</small></div>
 <div class="cardbody">${lines}${d.existing ? input('批准依据与确认人', 'approvedBy', d.approvedBy || '', '例如，审批单号与审批人') : ''}<div class="dim">${d.existing ? '同时补录已批准的目标、范围和人天。' : ''}仅保存勾选的记忆。${localOK ? '项目保存在本机。' : '本地存储受限，刷新后会丢失。'}</div></div>
 <div class="cardfoot">${B('继续聊', 'memMore', 'ghost') + B(I('check', 15) + '确认创建文件夹', 'memCreate', 'primary')}</div></div>`;
}
function intakeChat() {
  if (freshStart()) return '';
  let d = draft(),
    q = pendingIndex(d),
    here = v === 'start',
    resume = d.turns.length > 0;
  let opening =
      '说说你想解决的问题。还没定方向的话，我可以先比较几种方案，或直接起草一份文档。' +
      (d.existing ? ' 我会和你核对已有的目标、范围和人天。' : ''),
    body = '',
    buttons = '';
  if (!here && !resume) {
    let r = todo()[0];
    body = `<div class="turn robot">${AI}<span>${resume ? '上次的新建对话还在，想接着聊「' + E(d.items[0].value || '未命名项目') + '」吗？' : config.enabled ? '有新想法，就在下面说一句想做什么。我会建好项目，先和你把用户场景捋清楚，再写 PRD。要改已有的文档，点进那个项目再告诉我。' : '有新的产品想法吗？说说你想做什么，我会和你一起梳理用户、目标和首版范围。'}</span></div>`;
    if (!config.enabled)
      body += B(I('chat', 15) + '对话新建项目' + I('arrow', 14), 'memContinue', 'tryReply') + coachTools();
    if (r)
      body +=
        '<div class="slice">待你确认</div><div class="proposalCard followup">' +
        item(I('file', 17), r[0], S.ps[r[2]].name + ' · ' + titleOf(r[1].split('/')[0]), 'go:' + r[1]) +
        '</div>';
  } else {
    const turns = [['a', opening], ...d.turns];
    body = turns
      .map(([who, msg, meta], index) =>
        who === 'a' && index > 0 && Advisor.options(msg).length && !meta?.artifacts
          ? traceBlock(meta?.trace) + choiceMarkup(msg, index - 1)
          : who === 'notice'
            ? traceBlock(meta.trace)
            : meta?.artifacts
              ? traceBlock(meta.trace) + workCard(meta, index - 1)
              : (who === 'u' ? '' : traceBlock(meta?.trace)) +
                '<div class="turn ' +
                (who === 'u' ? 'human' : 'robot') +
                '">' +
                (who === 'a' ? AI : '') +
                (who === 'a' ? workText(msg) : '<span>' + E(msg) + '</span>') +
                '</div>' +
                (who === 'u' ? traceBlock(meta?.trace) : ''),
      )
      .join('');
    if (d.review) body += reviewDraft(d) + coachTools();
    else {
      if (enableExample(d) && q >= 0)
        body += B(
          I('spark', 15) + '<span>' + E(!resume ? '我想做一个访谈整理助手。' : example[q]) + '</span>',
          'memExample',
          'tryReply',
        );
      if (!resume)
        buttons +=
          B(I('file', 15) + '一次说完', 'memFormat', 'thinbtn') +
          B(I('folder', 15) + (d.existing ? '从新想法开始' : '补录已立项项目'), 'memMode', 'thinbtn');
      if (!resume && !d.existing)
        buttons += B(d.manual ? '改为自动建档' : '先聊聊，稍后建档', 'memManual', 'thinbtn');
      if (q >= 0 && !isRequired(d, q)) buttons += B('跳过这一步', 'memSkip', 'thinbtn');
      if (resume) buttons += B(I('file', 14) + '查看全部信息', 'memSummary', 'thinbtn');
      if (d.items[0].value) buttons += B('整理并确认' + I('arrow', 14), 'memReview', 'thinbtn');
      body += coachTools();
      if (buttons) body += '<div class="cluster">' + buttons + '</div>';
    }
  }
  return `<div class="chatbar"><span class="headingAI flex">${B(I('left') + (here ? '草案' : '返回'), 'memRead', 'mini chatOpen') + AI}项目助手</span><div class="hstack">${(resume ? B('回看', 'recall.draft', 'mini ghost') : '') + ib('history', 'memList', '继续其他草案') + ib('plus', 'new', '新建空白对话')}</div></div>
 <div class="thread" role="log" aria-live="polite" aria-label="新建项目对话"><div class="slice">${here ? (d.existing ? '补录已有项目' : '新建项目') : resume ? '继续草案 · ' + E(d.items[0].value || '未命名项目') : '项目空间'}</div>${body}</div>
 <div class="chatfoot"><div class="composer"><textarea id="intro" aria-label="和助手聊新项目" rows="2" placeholder="${d.review ? '告诉我想修改或补充什么…' : q === 0 ? '说说你想做的项目…' : q < 0 ? '继续补充已定好的信息…' : '聊聊' + introLabels[q] + '…'}">${E(d.input)}</textarea><div class="between">
 ${B(I('folder', 14) + '<span class="cut">' + E(d.items[0].value || '新建项目') + '</span>', here ? 'memRead' : 'memContinue', 'binding', here ? '查看项目草案' : '打开新建对话') + ib('up', 'memSend', '发送', 'send')}</div></div>
 <div class="hintline"><span class="flex">${I('circle', 13)}${d.existing || d.manual ? '确认后创建' : '发送想法自动建档'}</span>${agentBadge()}</div></div>`;
}

function positionDraft(focus = false) {
  if (freshStart()) return void $('#intro')?.focus({ preventScroll: true });
  let feed = $('.thread');
  if (!feed) return;
  if (v === 'start' || draft().turns.length) {
    feed.scrollTop = feed.scrollHeight;
    let card = $('.introCard');
    if (card && card.getBoundingClientRect().top < feed.getBoundingClientRect().top)
      feed.scrollTop += card.getBoundingClientRect().top - feed.getBoundingClientRect().top - 12;
  }
  if (focus && innerWidth > 760) $('#intro')?.focus({ preventScroll: true });
}
function showDraft(focus = true) {
  syncConversation(draft(), draft());
  save();
  if (v !== 'start') {
    nav('start/' + draft().draftId);
    return;
  }
  hide();
  document.body.classList.toggle('freshStart', freshStart());
  $('.sheet').innerHTML = mdPreview?.back ? markdownPage(mdPreview) : draftPage();
  $('.companion').innerHTML = intakeChat();
  document.body.classList.add('chatOn');
  $('.draftNav').innerHTML = draftMenu();
  positionDraft(focus);
  refreshAgentUI();
}
function toggleMemory(i, on) {
  let d = draft();
  d.items[i].keep = on;
  let before = $('.reader').scrollTop;
  mdPreview = null;
  $('.sheet').innerHTML = draftPage();
  $('.reader').scrollTop = before;
  $('#checkedTotal').textContent = '已选 ' + countDraft(d) + ' 条记忆';
  save();
}
function mustAsk(d) {
  return d.items.findIndex(
    ({ value }, i) => isRequired(d, i) && (!value || (i === 4 && !parseCapacity(value))),
  );
}
function parseCapacity(value) {
  let amt = value.match(/^(?:上限|不超过|最多|约|共)?\s*(\d+(?:\.\d+)?)\s*(?:个?人天|天)?[。！]?$/);
  return amt ? Number(amt[1]) : 0;
}
function askDraft(d, idx, lead = '') {
  d.ask = idx;
  d.review = false;
  d.turns.push([
    'a',
    lead +
      (idx === 4 && d.items[4].value ? '请用数字告诉我批准的人天上限，例如「8 人天」。' : answerText(idx, d)),
  ]);
  showDraft();
}
function reviewProject(d) {
  let q = mustAsk(d);
  if (q >= 0) return askDraft(d, q, q === 0 ? '先给项目起个名字吧。' : '');
  d.ask = null;
  if (!d.review)
    d.turns.push([
      'a',
      d.existing
        ? '把这些信息补录为已有立项，并创建文件夹吗？请勾选还要保留为记忆的内容。'
        : '建项信息整理好了。可以取消勾选不想保存的内容。',
    ]);
  d.review = true;
  showDraft(false);
}
function put(d, i, s) {
  let text = s.trim();
  if (!text) return;
  if (i === 0) text = text.replace(/^[「“《"『]+|[。.！!」”》"』]+$/g, '').trim();
  if (i === 4 && parseCapacity(text)) text = parseCapacity(text) + ' 人天';
  d.items[i].value = text;
  d.skips = d.skips.filter((idx) => idx !== i);
}
function parseReply(d, s, q) {
  let labels = {
    项目名: 0,
    项目名称: 0,
    名称: 0,
    名字: 0,
    文件夹名: 0,
    用户与问题: 1,
    目标用户: 1,
    用户: 1,
    痛点: 1,
    用户场景: 1,
    场景: 1,
    需求: 1,
    用户问题: 1,
    问题: 1,
    业务目标: 2,
    项目目标: 2,
    目标: 2,
    首版范围: 3,
    首版: 3,
    范围: 3,
    一期范围: 3,
    首期范围: 3,
    边界: 3,
    投入: 4,
    研发人天上限: 4,
    人天: 4,
    研发人天: 4,
  };
  let parts = [
    ...s.matchAll(
      new RegExp(
        '(?:^|[\\n。；;，,、 ]+|(?:请)?把)(' +
          Object.keys(labels).join('|') +
          ')\\s*(?:[:：]|改成|改为|换成|叫做|叫|是|为)[ \\t]*',
        'g',
      ),
    ),
  ];
  let first = parts.length ? s.slice(0, parts[0].index).trim() : s;
  function storeFree(txt) {
    if (!txt) return;
    if (q === 0) {
      let chunks = txt.split(/[，,。\n；;！!]/).filter(Boolean);
      let name =
        chunks[0]
          ?.trim()
          .replace(
            /^(?:我|我们)?(?:现在)?(?:想要?|要|准备|希望|打算|计划)?(?:新建|创建|开发|设计|做|搭建|启动|上线)(?:一个|一款|个|款)?\s*/,
            '',
          ) || '';
      let long = name.length > 30 || /^(?:为|帮助|帮|给|让|解决|针对|最近)/.test(name);
      if (long) {
        put(d, 1, txt);
        return;
      }
      put(d, 0, name);
      if (chunks.length > 1) put(d, 1, txt.slice(chunks[0].length).replace(/^[，,。；;！!\s]+/, ''));
    } else if (q >= 0) put(d, q, txt);
    else {
      let add = txt.replace(/^(?:补充|再加一条|还要记住|请记住|记住|另外)[，：: ]*/, '') || txt;
      let match = add.match(/^([^：:\n]{1,12})[：:]\s*(.+)$/s);
      storeExtra(d, match ? match[1] : '补充约定', match ? match[2] : add);
    }
  }
  if (
    !parts.length ||
    (q === 0 && first.length >= 2 && !/^(?:把|请把|请将|我想把|另外|补充|修正)$/.test(first))
  )
    storeFree(first);
  let seen = [];
  for (let [j, m] of parts.entries()) {
    let i = labels[m[1]],
      txt = s.slice(m.index + m[0].length, parts[j + 1]?.index).trim();
    if (!txt) continue;
    if (i === 4 && !d.existing) {
      storeExtra(d, '投入约束', txt);
      continue;
    }
    if (i === 1 && seen.includes(i)) txt = d.items[i].value + '，' + txt;
    put(d, i, txt);
    seen.push(i);
  }
}
function storeExtra(d, title, value) {
  let name = title,
    index = 1;
  while (d.items.some((m) => m.title === name)) name = title + ' ' + ++index;
  d.items.push({ title: name, value, keep: true });
}
function summarizeDraft(d) {
  let rows = d.items
    .filter((m, i) => i !== 4 || d.existing)
    .map((m) => m.title + '　' + (m.value || '待讨论') + (m.keep ? '' : '（不保存）'));
  let next = pendingIndex(d);
  d.turns.push(
    ['u', '查看全部信息'],
    [
      'a',
      '目前聊到的项目草案如下。\n\n' +
        rows.join('\n') +
        '\n\n' +
        (d.review
          ? '可以继续修改，核对后再创建文件夹。'
          : next >= 0
            ? answerText(next, d)
            : '还有哪些约定需要补充？'),
      localTrace('汇总建项草案', '读取本机当前草案与记忆勾选状态。'),
    ],
  );
  showDraft();
}
function speak(raw) {
  let s = raw.trim(),
    d = draft(),
    q = pendingIndex(d);
  if (!s) return $('#intro')?.focus();
  d.input = '';
  if (
    /^(?:查看全部信息|查看项目草案|查看草案|总结一下|所有信息|目前聊了什么|查看项目记忆)[？?。!！]*$/.test(s)
  )
    return summarizeDraft(d);
  if (d.review && v === 'start' && /^(?:确认创建文件夹|确认创建|创建项目|确认)[。！! ]*$/.test(s))
    return createFolder(d);
  if (/^(?:整理一下|整理并确认|可以创建了|确认创建文件夹|确认创建|确认|聊完了|先这样)[。！! ]*$/.test(s)) {
    d.turns.push(['u', s, localTrace('核对建项草案', '使用已有字段，准备创建预览。')]);
    return reviewProject(d);
  }
  if (s.length > 12000) return toast('单条消息请控制在 12000 字以内');
  // 已经要 PRD 了，就不再停在建项草案里。
  if (config.enabled && !d.existing && inferPRD(s, true) !== undefined) d.manual = d.review = false;
  if (autoSetup(d, s)) return;
  if (localAdvice(d, s, true)) return;
  if (q >= 0 && !isRequired(d, q) && /^(?:跳过|下一个|先跳过)[。！! ]*$/.test(s)) return skipDraft(d);
  if (config.enabled) return agentSend(s, true);
  d.turns.push(['u', s, localTrace('本地建项', '按当前问题或字段标签整理草案。')]);
  let prior = d.review;
  d.ask = null;
  d.review = false;
  if (/^(?:补充|请记住|还要记住|再加一条|记住)[：:， ]/.test(s)) q = -1;
  parseReply(d, s, q);
  if (d.items[0].value.length > 45) {
    put(d, 1, s);
    d.items[0].value = '';
  }
  let next = pendingIndex(d);
  if (prior || next < 0) return reviewProject(d);
  let lead = next === 0 && d.items[1].value ? '我先记下这个场景。文件夹叫什么名字？' : null;
  if (lead) {
    d.turns.push(['a', lead]);
    showDraft();
    return;
  }
  if (q === 0 && d.items[0].value) lead = '暂时叫「' + d.items[0].value + '」。';
  askDraft(d, next, lead || '');
}
function skipDraft(d) {
  let q = pendingIndex(d);
  if (q < 0 || isRequired(d, q)) return;
  d.ask = null;
  d.skips.push(q);
  d.turns.push(['u', '先跳过「' + introLabels[q] + '」。', localTrace('跳过当前字段', '仅在本机更新草案。')]);
  let next = pendingIndex(d);
  if (next < 0) return reviewProject(d);
  askDraft(d, next);
}
function createFolder(d) {
  if (!d.review || v !== 'start' || mustAsk(d) >= 0) return;
  if (d.input.trim()) {
    $('#intro').focus();
    return toast('还有未发送的内容，请先发送或清空输入框。');
  }
  let name = d.items[0].value.trim();
  if (!name || name.length > 45) return toast('项目名称应为 1 至 45 个字');
  if (projects().some((p) => p.name.trim().toLowerCase() === name.toLowerCase()))
    return toast('已有同名项目，请在确认卡上修改名称');
  let id = S.ps.length,
    np = project(id, null, 0, 0, id % 6);
  np.ws = S.ws;
  np.team = [0];
  np.name = name;
  np.time = '';
  np.dep = '';
  np.spend = '';
  np.budget = [0, 0, 0, 0];
  np.supply = [0, 0, 0, 0];
  np.memory = d.items
    .filter((x, i) => i > 0 && x.value && x.keep && (i !== 4 || d.existing))
    .map(({ title, value }) => ({
      title,
      value,
      version: 1,
      date: new Date().toISOString(),
      source: '建项确认',
    }));
  if (d.existing) {
    if (!d.approvedBy?.trim()) return toast('请先补录批准依据与确认人');
    let [, problem, goal, scope, cost] = d.items.map((m) => m.value);
    np.d[0] = [d.items[1].keep ? problem : '', goal, scope];
    np.budget[1] = np.supply[1] = parseCapacity(cost);
    np.dec = '正式立项';
    np.hist.push(['正式立项', '补录已有决策 · ' + d.approvedBy, goal, np.budget[1], scope, people[0]]);
    np.stage = 2;
    if (np.d[0][0]) np.ok = [0];
  }
  if (d.outputs?.length) np.outputs = d.outputs;
  S.ps.push(np);
  delete S.drafts[S.ws];
  change('创建项目文件夹，保存了 ' + np.memory.length + ' 条项目记忆', np);
  filter = 0;
  query = '';
  showFind = false;
  history.replaceState(null, '', (config.enabled ? '#prd/' : '#memory/') + id);
  render();
  toast(
    localOK
      ? '已创建「' + name + '」，保存了 ' + np.memory.length + ' 条记忆'
      : '已创建，本地存储受限，本次内容仅在当前页面有效',
  );
}

function resetSourceContext() {
  P.summaries = [];
  for (const x of waitingMemories()) x.status = 'expired';
  for (const past of P.chatHistory || []) {
    past.summaries = [];
    past.suggestions = [];
    for (const t of Object.values(past.threads)) {
      t.contextStart = t.turns.length;
      t.values = [];
      t.pending = t.paused = t.edit = t.collecting = false;
      t.step = 0;
      t.lastWork = null;
    }
  }
  for (const t of Object.values(P.threads || {})) {
    t.contextStart = t.turns.length;
    t.receipt = null;
    t.lastWork = null;
    t.waiting = null;
    if (t.pending || t.paused || (!t.completed && t.values.length)) {
      Object.assign(t, {
        pending: false,
        collecting: false,
        taskOptions: [],
        paused: false,
        values: [],
        edit: false,
        step: 0,
        field: null,
        input: '',
        ready: docSubject(t.key).ok.includes(t.n),
      });
      t.turns.push(['a', '引用依据已变化，旧提议已失效。请重新整理后确认。']);
    }
  }
}
function memoryAct(cmd, el) {
  const [c, x] = cmd.split(':'),
    i = Number(x),
    d = draft();
  switch (c) {
    case 'memContinue':
      openDraft(d.draftId);
      break;
    case 'memList': {
      const list = [d, ...parkedDrafts()].filter(hasDraft);
      return modal(
        '继续建项草案',
        B(I('plus') + '新建空白对话', 'new', 'secondary') +
          (list
            .map((x) =>
              item(
                I('chat'),
                x.items[0].value ||
                  x.turns.find((row) => row[0] === 'u')?.[1]?.slice(0, 38) ||
                  x.input.slice(0, 38) ||
                  '未命名项目',
                (x === d ? '当前 · ' : '') +
                  x.turns.filter((row) => row[0] === 'u').length +
                  ' 条提问 · ' +
                  (x.turns.findLast((row) => row[0] === 'u')?.[1] || x.input).slice(0, 45),
                'memOpen:' + x.draftId,
              ),
            )
            .join('') || '<p class="dim">还没有建项草案</p>'),
      );
    }
    case 'memOpen':
      return openDraft(x);
    case 'memChat':
      document.body.classList.add('chatOn');
      positionDraft();
      $('#intro').focus();
      break;
    case 'memRead':
      if (mdPreview?.back) render(true);
      document.body.classList.remove('chatOn');
      $('.reader').scrollTop = 0;
      break;
    case 'memSend':
      speak($('#intro').value);
      break;
    case 'memManual':
      d.manual = !d.manual;
      showDraft();
      break;
    case 'memMode':
      d.existing = !d.existing;
      showDraft();
      toast(d.existing ? '将补录已批准的目标、范围和人天' : '从想法开始梳理');
      break;
    case 'memSummary':
      summarizeDraft(d);
      break;
    case 'memFormat': {
      let specs = introLabels
        .slice(0, d.existing ? 5 : 4)
        .map((label) => label + '：')
        .join('\n');
      d.turns.push(
        ['u', '我想一次说完。'],
        ['a', '可以把这些信息写在同一条消息里。还没确定的地方可以先留空，我们接着聊。'],
      );
      if (!d.input) d.input = specs;
      showDraft();
      let box = $('#intro');
      box.style.minHeight = d.existing ? '120px' : '100px';
      box.focus();
      box.setSelectionRange(5, 5);
      break;
    }
    case 'memExample':
      d.example = true;
      speak(
        el.innerText === '试试这个例子'
          ? '我想做一个访谈助手，写报告时可以快速找到受访者说过的原话。'
          : el.innerText,
      );
      break;
    case 'memReview':
      reviewProject(d);
      break;
    case 'memSkip':
      skipDraft(d);
      break;
    case 'memAsk':
      askDraft(d, i);
      break;
    case 'memFix': {
      let m = d.items[i];
      modal(
        '调整' + m.title,
        i
          ? ta(E(m.title), 'correction', m.value, '', 'rows="4"')
          : input('项目名称', 'correction', m.value, '', 'maxlength="45"'),
        '更新草案',
        'memApply:' + i,
      );
      break;
    }
    case 'memApply': {
      let content = val('correction');
      if (!content) return toast('请填写' + d.items[i].title);
      if (i === 4 && !parseCapacity(content)) return toast('请输入大于 0 的人天数');
      put(d, i, content);
      d.turns.push(['u', d.items[i].title + '改为「' + content + '」。'], ['a', '已更新草案，请核对。']);
      showDraft(false);
      break;
    }
    case 'memMore': {
      d.review = false;
      d.skips = [];
      d.ask = null;
      let q = pendingIndex(d);
      d.turns.push(['a', q < 0 ? '还有哪些约定要记住？也可以直接说「项目目标改为……」。' : answerText(q, d)]);
      showDraft();
      break;
    }
    case 'memCreate':
      createFolder(d);
      break;
    case 'memAdd':
    case 'memChange': {
      let m = c === 'memAdd' ? null : P.memory[i];
      modal(
        m ? '编辑项目记忆' : '添加项目记忆',
        input('记忆标题', 'keyName', m?.title, '例如，数据来源', 'maxlength="30"') +
          ta('确认保留的内容', 'fact', m?.value, '后续对话可引用此内容', 'rows="4"'),
        '保存记忆',
        'memSave:' + (m ? i : -1),
      );
      break;
    }
    case 'memSave': {
      let m = { title: val('keyName'), value: val('fact') };
      if (!m.title || !m.value) return toast('请补充记忆标题和内容');
      if (P.memory.some((other, j) => j !== i && other.title === m.title))
        return toast('已有同名记忆，请选择不同标题');
      if (activeModal !== cmd) return;
      if (
        i >= 0 &&
        P.memory[i].title === m.title &&
        Recall.normal(P.memory[i].value) === Recall.normal(m.value)
      ) {
        hide();
        return toast('记忆内容没有变化');
      }
      if (needsReview(m.title) || needsReview(P.memory[i]?.title || '')) {
        if (!$('#approveImpact'))
          $('.modal .stack').insertAdjacentHTML(
            'beforeend',
            '<label><input type="checkbox" id="approveImpact"> 确认解除版本锁定并复审验收结果</label>',
          );
        if (!$('#approveImpact').checked) return toast('请确认变更影响');
        setLock('项目记忆调整 · ' + m.title);
      }
      Recall.write(P, i, m.title, m.value, '手动确认');
      if (i >= 0) resetSourceContext();
      change((i < 0 ? '添加' : '更新') + '了项目记忆「' + m.title + '」');
      again();
      toast(localOK ? '项目记忆已更新' : '暂时无法保存到本机');
      break;
    }
    case 'memRemove':
      modal(
        '移除这条项目记忆？',
        '<p>「' + E(P.memory[i].title) + '」将不再用于新对话。已引用的内容会留在原对话和文档里。</p>',
        '确认移除',
        'memDrop:' + i,
      );
      break;
    case 'memDrop':
      if (activeModal !== cmd) return;
      P.memory.splice(i, 1);
      resetSourceContext();
      change('移除了一条项目记忆');
      again();
      break;
    case 'memPick': {
      modal(
        '引用项目记忆',
        (!P.memory.length ? '<p class="dim">还没有已确认的项目记忆。</p>' : '') +
          P.memory.map((m, j) => item(I('spark'), m.title, m.value, 'memQuote:' + j)).join('') +
          Pgo('管理项目记忆', 'memory', 'secondary') +
          '<div class="dim">选择一条放入输入框，发送前可以修改。</div>',
      );
      break;
    }
    case 'memQuote': {
      let t = currentThread();
      t.input = (t.input ? t.input + '\n' : '') + P.memory[i].value;
      hide();
      save();
      $('#say').value = t.input;
      $('#say').focus();
      break;
    }
    case 'memOutline': {
      let t = currentThread();
      if (t.key !== 'p' || t.n !== 0 || t.pending || t.step !== 0) break;
      t.values = introLabels.slice(1, 4).map(memoryOf);
      if (t.values.every(Boolean)) {
        t.turns.push([
          'u',
          '根据项目记忆整理「问题与价值」。',
          localTrace('从记忆整理提议', '将用户问题、目标与范围填入确认卡。'),
        ]);
        startCard(t);
        redrawChat();
      }
      break;
    }
  }
}
