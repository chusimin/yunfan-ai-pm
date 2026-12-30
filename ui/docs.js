'use strict';
// 项目文档和项目助手。每个项目有一份 PRD，还可以有别的文档；右侧始终是同一个助手。
let prdRun = null; // 正在写的一轮。切换页面不会中断。
let markAt = -1; // 正在逐条核对第几处
let gotoAfter = null;
let inlineEdit = null; // 双击正在改的那一处
const DOC_STEPS = [
  '背景、目标和用户',
  '功能规划和主流程',
  '每个功能怎么做',
  '数据、Agent 和评测',
  '指标、验收和兜底',
  '从头核对一遍',
];
const assistantViews = ['prd', 'overview', 'memory'];
const emptyDoc = () => ({ sections: [], chat: [], history: [], questions: [] });
const prdOf = (p) => p?.mainPrd || emptyDoc();
const openPrd = (p) => (p.mainPrd ??= { ...emptyDoc(), rev: 0, input: '' });
const prdHome = (p) => (p.stage === 7 ? 'overview/' : 'prd/') + p.id;
const docsOf = (p) => [prdOf(p), ...(p.docs || []).filter((d) => !d.gone)];
const docAt = (p, id) => (id ? (p.docs || []).find((d) => d.id === id && !d.gone) : prdOf(p));
const isPrdDoc = (d) => !d.id || d.kind === 'prd';
const docLabel = (d) => (d.id ? d.title : 'PRD');
const docTitle = (p, d) => (d.id ? d.title : '【PRD】' + p.name);
// 正在看的那一份。在总览和记忆页上，说的话默认针对 PRD。
const shownDoc = () => (v === 'prd' && docAt(P, a)) || prdOf(P);
const openShown = () => (v === 'prd' && a && docAt(P, a)) || openPrd(P);
const prdRunning = (p = P, d) => (prdRun?.p === p && (!d || prdRun.d.id === d.id) ? prdRun : null);
const today = () =>
  new Date().toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const dateOnly = () => new Date().toLocaleDateString('sv-SE');
const quicks = () => {
  const m = prdOf(P);
  if (v !== 'prd') return ['这个项目还差什么？', '接下来先做什么？'];
  if (m.chat.at(-1)?.ask) return ['就按你说的改', '站在研发角度挑问题', '整份精简一点'];
  return ['还缺什么？帮我检查一遍', '站在研发角度挑问题', '整份精简一点'];
};
// 写 PRD 之前，先和用户把需求场景一个个捋清楚。正文还没动笔时都在这一步。
const unwritten = (d) => isPrdDoc(d) && !d.sections.length && !d.pending;
const scenesOf = (d) => d.scout?.scenes || [];
const clearScenes = (d) => scenesOf(d).filter((s) => !PrdDoc.sceneGaps(s).length).length;
const scenesReady = (d) => unwritten(d) && !!scenesOf(d).length && (d.scout.done || !d.scout.questions.length) && clearScenes(d) === scenesOf(d).length;
function docState(p, d) {
  const n = PrdDoc.marks(d.sections).length;
  if (unwritten(d) && scenesOf(d).length && prdRunning(p, d)?.mode !== 'draft')
    return scenesReady(d) ? ['需求捋清楚了', 'green'] : ['捋需求 ' + clearScenes(d) + '/' + scenesOf(d).length, 'blue'];
  if (prdRunning(p, d)) return ['正在写', 'blue'];
  if (d.pending) return ['写到一半', 'orange'];
  if (!d.sections.length) return ['还没写', ''];
  return n ? [n + ' 处待确认', 'orange'] : ['已写好', 'green'];
}
const prdState = (p) => docState(p, prdOf(p));
// 以前版式写的 PRD。继续能看能改，也可以换成新版式。
const oldStyle = (d) =>
  isPrdDoc(d) &&
  d.sections.some((s) => ['背景与问题', '功能'].includes(s.name)) &&
  !d.sections.some((s) => s.name === '功能规划');

// —— 左侧目录：总览、记忆、各份文档 ——
let solo = false; // 收起助手，只看文档
function setSolo(on) {
  const reader = $('.reader'),
    top = reader.getBoundingClientRect().top,
    // 宽度变了，正在看的那一段留在原来的位置。
    seen = $$('.docText > *').find((x) => x.getBoundingClientRect().bottom > top + 60),
    from = seen?.getBoundingClientRect().top;
  solo = on;
  document.body.classList.toggle('solo', solo);
  const button = $('[data-do="main.solo"]');
  for (const name of ['title', 'aria-label']) button?.setAttribute(name, solo ? '打开助手' : '收起助手，只看文档');
  if (seen && reader.scrollTop) reader.scrollTop += seen.getBoundingClientRect().top - from;
}
function showChat() {
  document.body.classList.add('chatOn');
  if (solo) setSolo(false);
}
function docNav() {
  const legacy = !assistantViews.includes(v);
  const row = (icon, name, url, active, extra = '') =>
    go(I(icon) + '<span class="cut">' + E(name) + '</span>' + extra, url, active ? 'active' : '');
  return (
    '<div class="docNav">' +
    row('grid', '项目总览', rel('overview'), v === 'overview' || legacy) +
    row('spark', '项目记忆', rel('memory'), v === 'memory') +
    docsOf(P)
      .map((d) =>
        row(
          'file',
          docLabel(d),
          rel('prd', d.id || ''),
          v === 'prd' && (a || '') === (d.id || ''),
          prdRunning(P, d) ? '<i class="spin"></i>' : '',
        ),
      )
      .join('') +
    B(I('plus') + '新建文档', 'main.newDoc', 'addF') +
    '</div>'
  );
}

// —— 正文 ——
function docEmpty(d) {
  let body;
  const m = PrdDoc.material(P),
    has = d.id || PrdDoc.hasIdea(P);
  const used = [
    m.said.length && '你说过的 ' + m.said.length + ' 段话',
    m.memory.length && m.memory.length + ' 条项目记忆',
    m.drafts.length && !d.id && '1 份旧稿',
    P.ev?.length && P.ev.length + ' 份资料',
    d.id && prdOf(P).sections.length && 'PRD',
  ].filter(Boolean);
  const uses = used.length ? '会用到' + used.join('、') + '。' : '';
  if (!config.enabled)
    body =
      '<h2>连接模型后，助手就能帮你写</h2><p>没有模型时，也可以自己写。</p><div class="cluster">' +
      go('去连接模型', 'settings', 'primary') +
      B('自己写', 'main.blank', 'secondary') +
      '</div>';
  else if (d.id)
    body =
      '<h2>这份文档还没写</h2><p>' +
      (d.ask ? '要求：' + E(PrdDoc.clip(d.ask, 200)) + '<br>' : '') +
      uses +
      '</p><div class="cluster">' +
      B(I('spark', 15) + '让助手写', 'main.draft', 'primary') +
      B('自己写', 'main.blank', 'secondary') +
      '</div>';
  else if (has)
    body =
      '<h2>先一起把需求捋清楚，再写</h2><p>' +
      uses +
      '我先从里面找出用户场景，再一个一个跟你对：谁、什么时候、现在怎么做、卡在哪、要什么结果。都想清楚了才动笔。</p><div class="cluster">' +
      B(I('spark', 15) + '开始捋需求', 'main.scout', 'primary') +
      B('我再补充几句', 'main.focus', 'secondary') +
      B('不捋了，直接写', 'main.skip', 'ghost') +
      '</div>';
  else
    body =
      '<h2>先说一句你想做什么</h2><p>在右边告诉我就行。比如：给门店运营用，输入菜名就能写出有出处的菜品介绍。有现成的资料，也可以先传上来。</p><div class="cluster">' +
      B('去说说想法', 'main.focus', 'primary') +
      B('上传资料', 'main.attach', 'secondary') +
      '</div>';
  return '<div class="prdEmpty">' + body + '</div>';
}
function sectionView(s, i, first) {
  let n = first;
  const text = s.body.replace(/【待确认】/g, () => '【待确认#' + n++ + '】');
  const html = DocView.html(text, { num: i + 1 }).replace(/【待确认#(\d+)】/g, (_, k) =>
    B('待确认', 'main.mark:' + k, 'markPill' + (+k === markAt ? ' now' : ''), '这里是助手替你想的，点击核对'),
  );
  return (
    '<section class="prdSec" data-sec="' +
    E(s.name) +
    '" data-at="' +
    i +
    '"><div class="secHead"><h2>' +
    E(PrdDoc.heading(s, i)) +
    '</h2><div class="secTools">' +
    (config.enabled ? B('让助手改', 'main.about:' + i, 'mini ghost') : '') +
    B('编辑', 'main.edit:' + i, 'mini ghost') +
    '</div></div>' +
    (s.body ? '<div class="docText">' + html + '</div>' : '<p class="mdEmpty">这一章还没写。</p>') +
    '</section>'
  );
}
function prdEditor(title, text) {
  return (
    '<section class="prdSec prdEditing"><div class="secHead"><h2>' +
    E(title) +
    '</h2><div class="cluster">' +
    B('取消', 'main.editCancel', 'mini ghost') +
    B('保存', 'main.editSave', 'mini primary') +
    '</div></div><textarea id="prdEditor" aria-label="编辑' +
    E(title) +
    '" spellcheck="false">' +
    E(text) +
    '</textarea><p class="dim">用 Markdown 写。改到一半离开也会保留。</p></section>'
  );
}
function prdBar(d, open, run) {
  const tools =
    d.sections.length && !run
      ? '<div class="cluster barTools">' +
        B('大纲', 'main.outline', 'mini ghost') +
        B('历史版本', 'main.versions', 'mini ghost') +
        B('导出', 'main.export', 'mini secondary') +
        ib('more', 'main.more', '更多操作') +
        '</div>'
      : '';
  let state;
  if (run)
    state =
      '<span class="barState busy"><i class="spin"></i>' +
      (run.mode !== 'draft'
        ? '助手正在看这份文档'
        : isPrdDoc(d)
          ? '正在写第 ' + Math.min(run.done.size + 1, DOC_STEPS.length) + ' 步，共 ' + DOC_STEPS.length + ' 步'
          : '正在写') +
      '</span>' +
      B('停止', 'main.stop', 'mini ghost');
  else if (d.pending)
    state =
      '<span class="barState">写到一半停了，前面的都在</span>' +
      (config.enabled
        ? (isPrdDoc(d) && !d.scout ? B('先捋清楚再写', 'main.resort', 'mini ghost') : '') + B('接着写', 'main.resume', 'mini primary')
        : '');
  else if (markAt >= 0 && open[markAt]) {
    const x = open[markAt];
    return (
      '<div class="prdBar reviewing"><div class="markNow"><small>第 ' +
      (markAt + 1) +
      ' / ' +
      open.length +
      ' 处 · ' +
      E(x.name) +
      '</small><p>' +
      E(PrdDoc.clip(x.text, 150)) +
      '</p></div><div class="cluster">' +
      B('采纳', 'main.accept', 'mini primary') +
      (config.enabled ? B('改成别的', 'main.change', 'mini secondary') : '') +
      B('跳过', 'main.next', 'mini ghost') +
      ib('close', 'main.markDone', '退出核对') +
      '</div></div>'
    );
  } else if (open.length)
    state =
      '<span class="barState"><b>' +
      open.length +
      ' 处</b>是助手替你想的</span>' +
      B('逐条核对', 'main.next', 'mini primary') +
      B('全部采纳', 'main.acceptAll', 'mini ghost');
  else state = '<span class="barState ok">' + I('circle', 15) + '内容都确认过了</span>';
  return '<div class="prdBar"><div class="cluster">' + state + '</div>' + tools + '</div>';
}
// 还没写完的几步：边写边显示，没开始出字的先占个位置。
function liveHtml(run) {
  if (run?.mode !== 'draft') return '';
  const whole = isPrdDoc(run.d);
  return [...run.active]
    .sort((x, y) => x - y)
    .map((i) => {
      if (whole && i >= DOC_STEPS.length - 1) return '';
      const text = (run.live.get(i) || '').replace(/^\s*(?:\*\*)?项目名[^\n]*\n?/, '').replace(/<记住[\s\S]*$/, '');
      const list = PrdDoc.split(text, whole).sections.filter((s) => !/需要你定/.test(s.name));
      return list.length
        ? list
            .map(
              (s) =>
                '<section class="prdSec writing"><div class="secHead"><h2>' +
                E(s.name) +
                '</h2></div><div class="docText">' +
                DocView.html(s.body, { live: true }).replaceAll('【待确认】', '<span class="markPill">待确认</span>') +
                '</div></section>',
            )
            .join('')
        : '<section class="prdSec ghostSec"><h2>' +
            E(whole ? DOC_STEPS[i] : '正在想怎么写') +
            '</h2><i></i><i></i><i></i></section>';
    })
    .join('');
}
function byLine(d) {
  const last = d.changes?.at(-1);
  if (!d.sections.length) return '';
  return (
    '<div class="docMeta">' +
    [
      people[P.owner] && av(P.owner, 20) + E(people[P.owner]),
      last && last.ver,
      d.created && '创建于 ' + E(d.created),
      last && '最近更新 ' + E(last.date),
    ]
      .filter(Boolean)
      .map((x) => '<span>' + x + '</span>')
      .join('') +
    '</div>'
  );
}
// 中间的场景清单：捋到哪了、每个场景还差什么，一眼能看到。
function scoutPage(d, run) {
  const list = scenesOf(d),
    clear = clearScenes(d),
    ready = scenesReady(d);
  const state = run
    ? '<span class="barState busy"><i class="spin"></i>' + (list.length ? '助手正在想' : '正在找用户场景') + '</span>' + B('停止', 'main.stop', 'mini ghost')
    : '<span class="barState' + (ready ? ' ok' : '') + '">' +
      (ready
        ? I('circle', 15) + '场景都想清楚了，可以动笔'
        : '<b>' + clear + ' / ' + list.length + '</b>个场景想清楚了') +
      '</span>';
  const bar =
    '<div class="prdBar"><div class="cluster">' +
    state +
    '</div>' +
    (run || !list.length
      ? ''
      : '<div class="cluster barTools">' +
        (ready ? '' : B('不捋了，直接写', 'main.skip', 'mini ghost')) +
        (ready && config.enabled ? B('写出 PRD', 'main.write', 'mini primary') : '') +
        '</div>') +
    '</div>';
  if (!list.length)
    return (
      bar +
      '<section class="ghostSec scoutWait"><h2>先把用户场景列出来</h2><i></i><i></i><i></i></section>'
    );
  const card = (s, i) => {
    const gaps = PrdDoc.sceneGaps(s),
      now = !d.scout.done && d.scout.focus === s.name;
    const tags = !PrdDoc.inScope(s)
      ? tag(s.scope === '以后' ? '以后再说' : '本期不做')
      : gaps.length
        ? tag('还差 ' + gaps.length + ' 处', 'orange', true)
        : tag('想清楚了', 'green', true);
    const pill = (text) =>
      E(text).replaceAll(PrdDoc.MARK, '<span class="markPill" title="你说没想好，助手替你定的">助手定的</span>');
    return (
      '<section class="useCase' +
      (now ? ' now' : '') +
      (PrdDoc.inScope(s) ? '' : ' off') +
      '"><header><b>' +
      (i + 1) +
      '. ' +
      E(s.name) +
      '</b>' +
      (now ? tag('正在捋', 'blue') : '') +
      tags +
      '<span class="sceneTools">' +
      ib('edit', 'main.scene:' + i, '修改这个场景') +
      ib('close', 'main.sceneDrop:' + i, '去掉这个场景') +
      '</span></header><dl>' +
      PrdDoc.PARTS.filter(([k]) => k !== 'note' || s[k]).map(
        ([k, name]) =>
          '<dt>' +
          name +
          '</dt><dd' +
          (!s[k]
            ? ' class="lack">还没说'
            : PrdDoc.guessed(s, k)
              ? ' class="guess"><span>' + E(s[k]) + '</span><small>我猜的</small>' + B('说得对', 'main.sceneSure:' + i + ':' + k, 'chip')
              : '>' + pill(s[k])) +
          '</dd>',
      ).join('') +
      (s.gap && PrdDoc.inScope(s) ? '<dt>还差</dt><dd class="lack">' + E(s.gap) + '</dd>' : '') +
      '</dl><footer><span class="dim">这个场景本期</span>' +
      [
        ['做', '做'],
        ['以后', '以后再说'],
        ['不做', '不做'],
      ]
        .map(([k, name]) => B(name, 'main.sceneScope:' + i + ':' + k, 'chip' + (s.scope === k ? ' on' : '')))
        .join('') +
      '</footer></section>'
    );
  };
  return (
    bar +
    '<div class="scenes">' +
    list.map(card).join('') +
    B(I('plus', 14) + '加一个场景', 'main.scene:-1', 'mini ghost') +
    (d.scout.back
      ? '<p class="dim scoutBack">原来那份 PRD 还在。' + B('不重写了，退回去', 'main.scoutBack', 'link') + '</p>'
      : '') +
    '</div>'
  );
}
function prdPage() {
  const d = shownDoc(),
    run = prdRunning(P, d),
    open = PrdDoc.marks(d.sections);
  if (markAt >= open.length) markAt = open.length - 1;
  const title =
    '<header class="prdTitle"><h1 class="docTitle">' +
    E(docTitle(P, d)) +
    '</h1>' +
    B(I('edit', 15), d.id ? 'main.rename' : 'rename:' + P.id, 'icon', d.id ? '修改文档名称' : '修改项目名称') +
    '</header>' +
    byLine(d);
  if (unwritten(d) && (run?.mode === 'scout' || scenesOf(d).length) && run?.mode !== 'draft') return title + scoutPage(d, run);
  if (!d.sections.length && !run && !d.pending) return title + docEmpty(d);
  if (d.editing?.at === -1) return title + prdEditor('编辑全文', d.editing.text);
  let first = 0;
  const body = d.sections
    .map((s, i) => {
      const at = first;
      first += open.filter((x) => x.section === i).length;
      return d.editing?.at === i ? prdEditor(PrdDoc.heading(s, i), d.editing.text) : sectionView(s, i, at);
    })
    .join('');
  const notice =
    oldStyle(d) && !run && !d.keepOld && config.enabled
      ? '<div class="styleTip"><p><b>这份是以前的版式。</b>可以换成新版式：功能清单、流程图、提示词、评测和兜底都会补上，原来的内容会沿用。旧的一版留在历史版本里。</p><div class="cluster">' +
        B('换成新版式', 'main.rewrite', 'mini primary') +
        B('先不用', 'main.keepOld', 'mini ghost') +
        '</div></div>'
      : '';
  const log =
    d.changes?.length && !run
      ? '<section class="prdSec logSec"><div class="secHead"><h2>变更记录</h2></div><div class="docText">' +
        DocView.html(PrdDoc.logTable(d.changes)) +
        '</div></section>'
      : '';
  return (
    title +
    prdBar(d, open, run) +
    notice +
    '<div class="prdBody">' +
    log +
    body +
    '<div id="liveDoc">' +
    liveHtml(run) +
    '</div></div>'
  );
}

// —— 右侧助手 ——
function prdTurn(t, i, m) {
  if (t.who === 'u') return '<div class="turn human"><span>' + E(t.text) + '</span></div>';
  if (t.who === 'x')
    return (
      '<div class="prdNotice"><span>' +
      E(t.text) +
      '</span>' +
      (t.retry && i === m.chat.length - 1 && !prdRunning() && config.enabled
        ? B(t.retry === 'main.resume' ? '接着写' : '再试一次', t.retry, 'mini secondary')
        : '') +
      '</div>'
    );
  const d = docAt(P, t.doc),
    here = d && v === 'prd' && (a || '') === (t.doc || '');
  const change =
    t.changed?.length && d
      ? '<div class="piece">' +
        I('circle', 15) +
        '<span class="grow">' +
        (t.undone ? '已撤销' : '已改') +
        (here ? '' : '《' + E(docLabel(d)) + '》') +
        '「' +
        E(t.changed.join('、')) +
        '」</span>' +
        (here ? '' : B('去看看', 'main.open:' + (t.doc || ''), 'link')) +
        B('看改动', 'main.diff:' + i, 'link') +
        (t.rev === d.rev && !t.undone ? B('撤销', 'main.undo:' + i, 'ghost') : '') +
        '</div>'
      : '';
  const made = t.made && docAt(P, t.made);
  const extra =
    (made
      ? '<div class="piece">' +
        I('file', 15) +
        '<span class="grow">新建了《' +
        E(made.title) +
        '》</span>' +
        B('打开', 'main.open:' + made.id, 'link') +
        '</div>'
      : '') +
    (t.kept?.length
      ? '<div class="piece">' +
        I('spark', 15) +
        '<span class="grow">记进了项目记忆：' +
        E(t.kept.join('、')) +
        '</span>' +
        (v === 'memory' ? '' : go('看看', rel('memory'), 'link')) +
        '</div>'
      : '');
  return '<div class="turn robot">' + AI + workText(t.text) + '</div>' + change + extra;
}
function askCard(d) {
  if (!d.questions?.length || prdRunning()) return '';
  return (
    '<section class="proposalCard askCard"><div class="cardtop"><span>有 ' +
    d.questions.length +
    ' 件事想请你定</span><small>不回答也能用</small></div><div class="cardbody">' +
    d.questions
      .map(
        (x, i) =>
          '<fieldset><legend>' +
          (i + 1) +
          '. ' +
          E(x.q) +
          '</legend>' +
          x.options
            .map(
              (o, j) =>
                '<label class="askOption"><input type="radio" name="ask' +
                i +
                '" data-ask="' +
                i +
                '" value="' +
                j +
                '" ' +
                (!x.own && (x.pick ?? 0) === j ? 'checked' : '') +
                '><span>' +
                E(o) +
                (j ? '' : ' <small>现在是这样写的</small>') +
                '</span></label>',
            )
            .join('') +
          '<input class="askOwn" data-own="' +
          i +
          '" value="' +
          E(x.own || '') +
          '" placeholder="或者写你的想法" maxlength="200" aria-label="' +
          E(x.q) +
          '，写你的想法"></fieldset>',
      )
      .join('') +
    '</div><div class="cardfoot">' +
    B('就按现在写的', 'main.askSkip', 'ghost') +
    (config.enabled ? B('按我选的改', 'main.ask', 'primary') : '') +
    '</div></section>'
  );
}
// 捋需求时的问题。不预选、不标推荐，每题都得自己答，没想好可以明说。
function scoutCard(d) {
  const x = d.scout;
  if (!unwritten(d) || !x || prdRunning()) return '';
  const ready = scenesReady(d);
  if (x.done || ready)
    return (
      '<section class="proposalCard askCard"><div class="cardtop"><span>' +
      (ready ? '需求捋清楚了' : '先捋到这里') +
      '</span><small>' +
      scenesOf(d).filter((s) => s.scope === '做').length +
      ' 个场景本期做</small></div><div class="cardbody"><p>' +
      (ready
        ? '中间的场景清单就是 PRD 的依据。再看一遍，哪里不对直接改，或者告诉我。'
        : '问了 ' + x.round + ' 轮，还有没说清的地方。建议接着捋完。现在就写的话，这些地方由助手替你定，正文里标“待确认”。') +
      '</p></div><div class="cardfoot">' +
      (!config.enabled
        ? ''
        : ready
          ? B(I('spark', 15) + '写出 PRD', 'main.write', 'primary')
          : B('现在就写', 'main.skip', 'ghost') + B('接着捋', 'main.scout', 'primary')) +
      '</div></section>'
    );
  if (!x.questions.length)
    return scenesOf(d).length && config.enabled
      ? '<div class="prdNotice scoutNext"><span>还有没想清楚的地方。</span>' + B('接着捋', 'main.scout', 'mini secondary') + '</div>'
      : '';
  const left = PrdDoc.scoutLimit(x);
  return (
    '<section class="proposalCard askCard scoutCard"><div class="cardtop"><span>' +
    (x.focus ? '捋「' + E(x.focus) + '」' : '先对一下场景清单') +
    '</span><small>第 ' +
    x.round +
    ' 轮，最多 ' +
    left +
    ' 轮</small></div><div class="cardbody">' +
    x.questions
      .map(
        (q, i) =>
          '<fieldset><legend>' +
          (i + 1) +
          '. ' +
          E(q.q) +
          (q.why ? '<small>' + E(q.why) + '</small>' : '') +
          '</legend>' +
          q.options
            .concat(null)
            .map(
              (o, j) =>
                '<label class="askOption' +
                (o === null ? ' unsure' : '') +
                '"><input type="radio" name="ask' +
                i +
                '" data-ask="' +
                i +
                '" value="' +
                (o === null ? -1 : j) +
                '" ' +
                (!q.own && q.pick === (o === null ? -1 : j) ? 'checked' : '') +
                '><span>' +
                E(o === null ? '没想好，你替我定' : o) +
                '</span></label>',
            )
            .join('') +
          '<textarea class="askOwn" rows="' +
          (q.options.length ? 1 : 2) +
          '" data-own="' +
          i +
          '" placeholder="' +
          E(q.sample ? '例如：' + q.sample : q.options.length ? '都不是？写你的实际情况' : '说说实际情况，越具体越好') +
          '" maxlength="600" aria-label="' +
          E(q.q) +
          '">' +
          E(q.own || '') +
          '</textarea></fieldset>',
      )
      .join('') +
    '</div><div class="cardfoot">' +
    B('答好了', 'main.scoutAnswer', 'primary') +
    '</div></section>'
  );
}
const liveReply = (run) => {
  const text = run.live.get(0) || '',
    tagged = text.match(/<回复>([\s\S]*?)(?:<\/?[^>]*>?|$)/)?.[1];
  return tagged ?? (/^\s*</.test(text) ? '' : text);
};
function runCard(run) {
  if (!run) return '';
  const note = run.note ? '<small>' + E(run.note) + '</small>' : '';
  if (run.mode !== 'draft') {
    const text = liveReply(run);
    return (
      '<div class="turn robot runCard">' +
      AI +
      (text.trim() ? workText(text) : '') +
      '<span class="runLine"><i class="spin"></i>' +
      (run.mode === 'scout'
        ? text.trim()
          ? '正在想接下来问什么…'
          : '正在对照你说过的话…'
        : /<\/回复>/.test(run.live.get(0) || '')
          ? '正在改正文…'
          : '正在看文档…') +
      note +
      '</span></div>'
    );
  }
  if (!isPrdDoc(run.d))
    return (
      '<div class="turn robot runCard">' +
      AI +
      '<span class="runLine"><i class="spin"></i>正在写《' +
      E(run.d.title) +
      '》…' +
      note +
      '</span></div>'
    );
  return (
    '<section class="proposalCard runCard"><div class="cardtop"><span>正在写 PRD</span><small>左边能看到写到哪了</small></div><div class="cardbody">' +
    DOC_STEPS.map((name, i) => {
      const state = run.done.has(i) ? 'done' : run.active.has(i) ? 'doing' : '';
      return (
        '<div class="runStep ' +
        state +
        '">' +
        (state === 'done' ? I('check', 14) : '<i class="' + (state ? 'spin' : 'tocDot') + '"></i>') +
        '<span>' +
        E(name) +
        (run.skipped.has(i) ? '<small>这个产品用不到，跳过了</small>' : '') +
        (state === 'doing' ? note : '') +
        '</span></div>'
      );
    }).join('') +
    '</div></section>'
  );
}
function prdThread() {
  const m = prdOf(P),
    d = shownDoc(),
    run = prdRunning();
  const hello =
    m.chat.length || run
      ? ''
      : '<div class="turn robot">' +
        AI +
        '<span>' +
        (d.sections.length
          ? '想改哪里，直接告诉我。比如“低于 3 分改成退回重写”。也可以让我再写一份别的文档。'
          : PrdDoc.hasIdea(P)
            ? '之前聊过的内容我都看得到。我们先把用户场景一个个捋清楚，再写 PRD。'
            : '说说你想做什么，几句话就够。我会先和你把用户场景一个个捋清楚，再写 PRD。') +
        '</span></div>';
  return hello + m.chat.map((t, i) => prdTurn(t, i, m)).join('') + askCard(d) + scoutCard(d) + runCard(run);
}
const sendButton = () =>
  prdRunning() ? B('停止', 'main.stop', 'mini secondary', '停止') : ib('up', 'main.send', '发送', 'send');
function quickRow() {
  const d = shownDoc();
  return d.sections.length && !d.pending && !prdRun && config.enabled
    ? quicks()
        .map((s, i) => B(E(s), 'main.quick:' + i, 'thinbtn'))
        .join('')
    : '';
}
const sayHint = () => {
  const d = shownDoc();
  return unwritten(d) && d.scout
    ? '也可以直接在这里说，或者反过来问我…'
    : d.sections.length
    ? '改哪里、补什么、问什么，直接说…'
    : d.id
      ? '这份文档要写什么？重点是什么…'
      : '说说你想做什么…';
};
const looking = () => I('file', 13) + '<span class="cut">' + E(docLabel(shownDoc())) + '</span>';
function prdChat() {
  return (
    '<div class="chatbar"><span class="headingAI flex">' +
    B(I('left') + '正文', 'main.read', 'mini chatOpen') +
    AI +
    '项目助手</span></div><div class="thread" role="log" aria-label="和助手的对话" aria-live="polite">' +
    prdThread() +
    '</div><div class="chatfoot"><div class="quickRow">' +
    quickRow() +
    '</div><div class="composer"><textarea id="mainSay" aria-label="告诉助手怎么写或怎么改" rows="2" placeholder="' +
    sayHint() +
    '">' +
    E(prdOf(P).input || '') +
    '</textarea><div class="between"><span class="sayTools">' +
    ib('plus', 'main.attach', '上传资料，助手写的时候会看') +
    '<span class="dim looking" title="说的话默认针对这份文档">' +
    looking() +
    '</span></span><span id="mainSend">' +
    sendButton() +
    '</span></div></div><input type="file" id="mainFiles" hidden multiple accept="' +
    materialTypes +
    '"></div>'
  );
}
function redrawPrd(p = P, { flash = [], bottom = true } = {}) {
  if (!assistantViews.includes(v) || P !== p || !$('#mainSay')) return;
  const reader = $('.reader'),
    top = reader.scrollTop;
  inlineEdit = null;
  $('.sheet').innerHTML = (v === 'prd' ? prdPage : v === 'memory' ? memoryPage : projectHome)();
  reader.scrollTop = top;
  $('.docNav').outerHTML = docNav();
  const thread = $('.thread');
  thread.innerHTML = prdThread();
  if (bottom) chatEnd();
  $('.quickRow').innerHTML = quickRow();
  $('#mainSend').innerHTML = sendButton();
  $('#mainSay').placeholder = sayHint();
  if (v !== 'prd') return;
  for (const name of flash) secNode(name)?.classList.add('flash');
  if (flash.length) secNode(flash[0])?.scrollIntoView({ block: 'start' });
  DocView.draw();
}
// 停在最新一条。有问题要回答时，从第一题开始看。
function chatEnd() {
  const thread = $('.thread');
  if (!thread) return;
  thread.scrollTop = thread.scrollHeight;
  let card = $('.askCard');
  if (!card) return;
  if (card.matches('.scoutCard') && card.previousElementSibling) card = card.previousElementSibling;
  const over = thread.getBoundingClientRect().top + 14 - card.getBoundingClientRect().top;
  if (over > 0) thread.scrollTop -= over;
}
const secNode = (name) => $$('.prdSec').find((x) => x.dataset.sec === name);
const subNode = (name) => $$('.docText [data-sub]').find((x) => x.dataset.sub === name);
function prdShown() {
  chatEnd();
  if (v !== 'prd') return;
  DocView.draw();
  if (gotoAfter === '#mark') mainAct('main.next');
  else if (gotoAfter) secNode(gotoAfter)?.scrollIntoView({ block: 'start' });
  gotoAfter = null;
}

// —— 保存与版本 ——
function snapshot(d, why) {
  d.rev ??= 0;
  d.history.unshift({ rev: d.rev, why, at: today(), sections: clone(d.sections) });
  d.history.length = Math.min(d.history.length, 20);
  d.rev++;
}
// 连着做同一类小改动只留一个可以退回的版本。
function snapshotOnce(d, why) {
  if (d.history[0]?.why !== why || d.history[0].rev !== d.rev - 1) snapshot(d, why);
}
function logDoc(p, d, what) {
  if (!d.changes?.length && d.history.length > 1)
    d.changes = [
      { ver: 'v0.1', date: d.history.at(-1).at.split(' ')[0], what: ['初稿'], who: people[p.owner] || '' },
    ];
  PrdDoc.record((d.changes ??= []), what, people[p.owner] || '', dateOnly());
  d.created ??= dateOnly();
}
function takeMark(which) {
  const d = openShown();
  snapshotOnce(d, '采纳推荐的写法');
  d.sections = PrdDoc.accept(d.sections, which);
  P.updated = '刚刚';
  save();
}
function showMark() {
  redrawPrd(P, { bottom: false });
  $('.markPill.now')?.scrollIntoView({ block: 'center' });
}
function keepFacts(p, list) {
  const kept = [];
  for (const { title, value } of list || []) {
    const i = p.memory.findIndex((m) => m.title === title);
    if (p.locked || (i >= 0 && Recall.normal(p.memory[i].value) === Recall.normal(value))) continue;
    Recall.write(p, i, title, value, '你在对话里说的');
    kept.push(title);
  }
  return kept;
}
function addDoc(p, { title, kind, ask = '' }) {
  let name = title.trim().slice(0, 40) || '新文档',
    n = 1;
  const base = name;
  while (docsOf(p).some((d) => docLabel(d) === name)) name = base + ' ' + ++n;
  const d = {
    id: crypto.randomUUID().slice(0, 8),
    title: name,
    kind: kind || (/PRD|产品需求文档/i.test(name) ? 'prd' : 'doc'),
    ask,
    sections: [],
    history: [],
    questions: [],
    rev: 0,
    created: dateOnly(),
  };
  (p.docs ??= []).push(d);
  p.log.unshift('新建文档 · ' + name);
  return d;
}

// —— 生成与修改 ——
window.yunfan.prdProgress((e) => {
  const run = prdRun;
  if (!run || run.runId !== e.runId) return;
  if (e.type === 'text') {
    run.live.set(e.index, e.text);
    return paintLive(run);
  }
  run.note = e.type === 'retry' ? e.why + '，正在重试' : '';
  if (e.type === 'retry') run.live.delete(e.index);
  if (e.type === 'start') run.active.add(e.index);
  if (e.type === 'part') {
    takePart(run, e);
    save();
  }
  redrawPrd(run.p);
});
function paintLive(run) {
  if (P !== run.p || !assistantViews.includes(v)) return;
  if (run.mode === 'draft') {
    const box = v === 'prd' && (a || '') === (run.d.id || '') && $('#liveDoc');
    if (box) box.innerHTML = liveHtml(run);
    return;
  }
  const card = $('.thread .runCard');
  if (!card) return;
  const thread = $('.thread'),
    near = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80;
  card.outerHTML = runCard(run);
  if (near) thread.scrollTop = thread.scrollHeight;
}
function takePart(run, e) {
  if (run.done.has(e.index)) return;
  run.done.add(e.index);
  run.active.delete(e.index);
  run.live.delete(e.index);
  if (!e.sections.length) run.skipped.add(e.index);
  const { d, p } = run;
  d.sections = PrdDoc.merge(d.sections, e.sections, !isPrdDoc(d));
  d.pending = { done: [...run.done] };
  if (e.questions?.length) {
    d.questions = e.questions;
    d.asked = true;
  }
  run.kept.push(...keepFacts(p, e.remember));
  if (e.name && !d.id) renameAuto(p, e.name);
}
function renameAuto(p, name) {
  if (!p.autoName && !/^新项目(?: \d+)?$/.test(p.name)) return;
  let title = name.slice(0, 45),
    n = 1;
  while (S.ps.some((x) => x !== p && (x.ws || 0) === (p.ws || 0) && x.name === title))
    title = name.slice(0, 40) + ' ' + ++n;
  p.name = title;
  delete p.autoName;
  if (P === p && assistantViews.includes(v)) {
    $('.side').outerHTML = tree();
    const crumb = $('.readbar .projectName .cut');
    if (crumb) crumb.textContent = title;
    document.title = title + ' · 云帆';
  }
}
async function runPrd(p, d, mode, { done = [], old, ask, message } = {}) {
  const m = openPrd(p);
  const run = (prdRun = {
    p,
    d,
    mode,
    message,
    runId: crypto.randomUUID(),
    note: '',
    done: new Set(done),
    active: new Set(),
    skipped: new Set(),
    live: new Map(),
    kept: [],
  });
  if (mode === 'draft') d.pending = { done };
  markAt = -1;
  save();
  redrawPrd(p);
  const place = { overview: '项目总览', memory: '项目记忆' }[v];
  const r = await window.yunfan
    .prd({ id: p.id, doc: d.id, rev: stateRev, runId: run.runId, mode, done, old, ask, message, place })
    .catch(() => ({ error: '本机服务没有响应' }));
  if (prdRun !== run) return;
  prdRun = null;
  if (r.trace) m.trace = r.trace;
  r.parts?.forEach((e) => takePart(run, e));
  let flash = [],
    next;
  if (r.error || r.cancelled)
    m.chat.push({
      who: 'x',
      doc: d.id,
      text:
        (r.error ? modelFault(r.error) : '已停止') +
        (mode === 'draft'
          ? '。写好的部分都在，可以接着写。'
          : mode === 'scout'
            ? '。捋好的场景和你的回答都在。'
            : '。正文没有改动。'),
      retry: mode === 'draft' ? 'main.resume' : 'main.retry',
    });
  else if (mode === 'scout') {
    const x = d.scout;
    x.scenes = PrdDoc.mergeScenes(x.scenes, r.scenes);
    Object.assign(x, { questions: r.questions, focus: r.focus, done: r.done });
    if (r.questions.length) x.round++;
    if (r.name && !d.id) renameAuto(p, r.name);
    m.chat.push({ who: 'a', doc: d.id, text: r.reply });
  } else if (mode === 'draft') {
    delete d.pending;
    logDoc(p, d, d.history.length && old ? '整份重写' : '初稿');
    const turn = { who: 'a', doc: d.id, kept: run.kept };
    let checked = '';
    if (r.check?.failed) checked = '最后的自查没跑成，可以点“帮我检查一遍”再查一次。';
    else if (r.check?.sections.length) {
      snapshot(d, '自查之前');
      d.sections = PrdDoc.merge(d.sections, r.check.sections);
      Object.assign(turn, { changed: r.check.sections.map((s) => s.name), rev: d.rev });
      checked = '写完我又从头核对了一遍：' + r.check.reply;
    } else if (r.check) checked = '写完我又从头核对了一遍：' + r.check.reply;
    const n = PrdDoc.marks(d.sections).length;
    turn.text =
      (d.id ? '《' + d.title + '》' : '初稿') +
      '写好了，一共 ' +
      d.sections.length +
      ' 章。' +
      (n ? '有 ' + n + ' 处是我替你想的，正文里标了“待确认”。同意就采纳，不同意直接告诉我怎么改。' : '') +
      (checked ? '\n\n' + checked : '');
    m.chat.push(turn);
    p.log.unshift('写出《' + docLabel(d) + '》');
  } else {
    const turn = { who: 'a', doc: d.id, text: r.reply, ask: r.ask, kept: keepFacts(p, r.remember) };
    if (r.sections.length) {
      const what = r.note || PrdDoc.clip(message.replace(/\s+/g, ' '), 24);
      snapshot(d, what);
      d.sections = PrdDoc.merge(d.sections, r.sections, !isPrdDoc(d));
      flash = r.sections.map((s) => s.name).filter((n) => d.sections.some((s) => s.name === n));
      logDoc(p, d, what);
      p.log.unshift('修改《' + docLabel(d) + '》 · ' + what);
      Object.assign(turn, { changed: r.sections.map((s) => s.name), rev: d.rev, what });
    }
    if (r.create) {
      next = addDoc(p, { ...r.create, ask: [r.create.ask, message].filter(Boolean).join('\n') });
      turn.made = next.id;
    }
    m.chat.push(turn);
  }
  if (m.chat.length > 200) m.chat.splice(0, m.chat.length - 200);
  p.updated = new Date().toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  save();
  redrawPrd(p, { flash: v === 'prd' && (a || '') === (d.id || '') ? flash : [] });
  if (next) {
    if (P === p && assistantViews.includes(v)) nav(rel('prd', next.id));
    return P === p && isPrdDoc(next) ? startScout('', next) : startDraft({ p, d: next });
  }
  if (!assistantViews.includes(v) || P !== p)
    toast(
      '「' + p.name + '」' + (r.error
          ? '没写完，可以回去接着写'
          : r.cancelled
            ? '已停止'
            : mode === 'scout'
              ? d.scout.done
                ? '的需求捋清楚了'
                : '有几个问题等你回答'
              : '的《' + docLabel(d) + '》好了'),
    );
}
const modelFault = (s) =>
  s
    .replace(/^模型服务返回 HTTP (5\d\d).*$/, '模型服务暂时不可用（$1），过一会儿再试')
    .replace(/^模型服务返回 HTTP 429.*$/, '模型服务说请求太多或额度不够（429），过一会儿再试');
function stopPrd() {
  if (!prdRun) return;
  const { p, d, mode } = prdRun;
  window.yunfan.cancel();
  prdRun = null;
  openPrd(p).chat.push({
    who: 'x',
    doc: d.id,
    text:
      mode === 'draft' ? '停下了，写好的部分都在。' : mode === 'scout' ? '停下了，捋好的场景都在。' : '已停止，正文没有改动。',
    retry: mode === 'draft' ? 'main.resume' : 'main.retry',
  });
  save();
  redrawPrd(p);
}
function prdBusy() {
  if (prdRun)
    toast(prdRun.p === P ? '正在写，稍等或先点停止。' : '「' + prdRun.p.name + '」的文档还在写，稍等一下。');
  else if (busy || studyJob) toast('另一项任务还没结束，稍等一下。');
  else if (v === 'prd' && shownDoc().editing) toast('先保存或取消正在编辑的内容。');
  else return false;
  return true;
}
// 说了什么都先算进需求里。正在问的那个场景，答过就算和用户当面捋过了。
function startScout(message = '', d = openShown()) {
  const x = (d.scout ??= { scenes: [], round: 0, questions: [], focus: '', done: false });
  const now = x.questions.length && x.scenes.find((s) => s.name === x.focus);
  if (now && message) now.talked = +(now.talked || 0) + 1;
  if (x.done) Object.assign(x, { done: false, extra: (x.extra || 0) + 2 });
  return runPrd(P, d, 'scout', { message, old: x.old });
}
// 正在问的场景被去掉或者本期不做了，那几个问题就不用答了。
function dropFocus(x, name) {
  if (x.focus === name) Object.assign(x, { focus: '', questions: [] });
}
// 动笔。没捋完就写的，记下来，正文里会标“待确认”。
function writeFromScenes(d = openShown()) {
  if (d.scout) Object.assign(d.scout, { skipped: !scenesReady(d), done: true, questions: [], focus: '' });
  const old = d.scout?.old;
  if (d.scout) for (const k of ['old', 'back', 'pending']) delete d.scout[k];
  return startDraft({ d, old });
}
function startDraft({ p = P, d = openShown(), done = [], why = '重写前的版本', ask = d.ask, old } = {}) {
  if (!done.length) {
    if (d.sections.length) {
      old = PrdDoc.join(docTitle(p, d), d.sections);
      if (!d.pending) snapshot(d, why);
    }
    d.sections = [];
    d.questions = [];
  }
  return runPrd(p, d, 'draft', { done, old, ask });
}
function mainSend(raw) {
  const s = raw.trim(),
    box = $('#mainSay');
  if (!s) return box?.focus();
  if (!config.enabled) return toast('先在“模型与 Skill 设置”里连接模型。');
  if (prdBusy()) return;
  if (s.length > 12000) return toast('一次最多 12000 字，请分开发。');
  const m = openPrd(P),
    d = openShown();
  m.input = '';
  if (box) box.value = '';
  m.chat.push({ who: 'u', text: s, doc: d.id });
  if (d.sections.length && !d.pending) return runPrd(P, d, 'revise', { message: s });
  const toDoc = () => {
    if (v === 'prd') return;
    history.pushState(null, '', '#' + rel('prd'));
    render();
  };
  if (unwritten(d) && (d.id || PrdDoc.hasIdea(P))) {
    toDoc();
    if (d.scout && PrdDoc.hurry(s)) return writeFromScenes(d);
    return startScout(s, d);
  }
  if (PrdDoc.asks(s) && PrdDoc.hasIdea(P)) return runPrd(P, d, 'revise', { message: s });
  if (d.id) d.ask = [d.ask, s].filter(Boolean).join('\n');
  else if (!PrdDoc.hasIdea(P)) {
    m.chat.push({
      who: 'a',
      text: '好，先告诉我想做什么。一两句话就行：给谁用，帮他做什么。比如“给门店运营用，输入菜名就能写出有出处的菜品介绍”。',
    });
    save();
    return redrawPrd();
  }
  toDoc();
  return startDraft({ d, done: d.pending && PrdDoc.substance(s).length < 2 ? d.pending.done || [] : [] });
}
// 旧页面里说“写 PRD”，统一写到主 PRD。
function toMain(text) {
  const p = P;
  if (prdBusy()) return;
  if ($('#say')) {
    currentThread().input = '';
    $('#say').value = '';
  }
  document.body.classList.remove('chatOn');
  history.pushState(null, '', '#prd/' + p.id);
  render();
  if (text) mainSend(text);
}

// —— 双击直接改 ——
function lineParts(line) {
  const m =
    line.match(/^(\s*>\s?(?:\p{Extended_Pictographic}\uFE0F?\s*)?)(.*)$/u) ||
    line.match(/^(\s*(?:[-*+]|\d+[.)、])\s+)(.*)$/);
  return m ? [m[1], m[2]] : ['', line];
}
function startInline(el) {
  const at = +el.closest('.prdSec').dataset.at,
    ln = +el.dataset.ln,
    col = el.dataset.col,
    d = openShown(),
    line = d.sections[at].body.split('\n')[ln];
  const text =
    col === undefined ? lineParts(line)[1] : (DocView.cells(line)[col] || '').replace(/<br\s*\/?>/gi, '\n');
  inlineEdit = { el, at, ln, col, d, text };
  el.textContent = text;
  el.classList.add('inlineEdit');
  el.contentEditable = 'plaintext-only';
  el.focus();
  getSelection().selectAllChildren(el);
  getSelection().collapseToEnd();
}
function endInline(keep) {
  const job = inlineEdit;
  if (!job) return;
  inlineEdit = null;
  const { d, at, ln, col, el } = job,
    text = el.innerText.replace(/\u00a0/g, ' ').trim();
  if (keep && text !== job.text.trim()) {
    const rows = d.sections[at].body.split('\n');
    if (col === undefined) {
      const [lead] = lineParts(rows[ln]);
      if (text) rows[ln] = lead + (lead ? text.replace(/\s*\n\s*/g, ' ') : text);
      else rows.splice(ln, 1);
    } else {
      const list = DocView.cells(rows[ln]);
      list[col] = text.replace(/\s*\n\s*/g, '<br>');
      rows[ln] = '| ' + list.map((x) => (x || '').replace(/(?<!\\)\|/g, '\\|')).join(' | ') + ' |';
    }
    snapshotOnce(d, '直接修改');
    d.sections = d.sections.map((s, i) => (i === at ? { ...s, body: PrdDoc.tidy(rows.join('\n')).trim() } : s));
    logDoc(P, d, '手动修改「' + d.sections[at].name + '」');
    change('手动修改《' + docLabel(d) + '》');
  }
  redrawPrd(P, { bottom: false });
}
document.addEventListener('dblclick', (e) => {
  const el = e.target.closest?.('.prdSec[data-at] [data-ln]');
  if (v !== 'prd' || !el || inlineEdit || e.target.closest('button,a') || prdBusy()) return;
  startInline(el);
});
document.addEventListener('focusout', (e) => {
  if (inlineEdit?.el === e.target) endInline(true);
});

// —— 选中一段，交给助手 ——
function hidePick() {
  $('#pickBar')?.remove();
}
document.addEventListener('mouseup', () =>
  setTimeout(() => {
    hidePick();
    const sel = getSelection(),
      text = sel.toString().trim();
    if (v !== 'prd' || inlineEdit || prdRun || !config.enabled || text.length < 2 || text.length > 600) return;
    const body = $('.prdBody');
    if (!body?.contains(sel.anchorNode) || !body.contains(sel.focusNode)) return;
    const box = sel.getRangeAt(0).getBoundingClientRect();
    if (!box.width) return;
    const bar = document.createElement('div');
    bar.id = 'pickBar';
    bar.innerHTML = B(I('spark', 14) + '让助手改这段', 'main.quote', 'mini');
    document.body.appendChild(bar);
    bar.style.left = Math.min(Math.max(8, box.left), innerWidth - bar.offsetWidth - 8) + 'px';
    bar.style.top = Math.max(8, box.top - bar.offsetHeight - 6) + 'px';
    bar.dataset.text = text;
  }, 0),
);
document.addEventListener('mousedown', (e) => {
  if (e.target.closest('#pickBar')) e.preventDefault();
  else hidePick();
});

// —— 对照与导出 ——
const plain = (line) =>
  line
    .replace(/\*\*/g, '')
    .replace(/^#{3,6}\s+/, '')
    .replace(/<br\s*\/?>/gi, '；')
    .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
    .replace(/\s*\|\s*/g, ' ｜ ');
function diffHtml(before, after) {
  const names = [...new Set([...before, ...after].map((s) => s.name))],
    body = (list, n) => list.find((s) => s.name === n)?.body || '';
  return (
    names
      .map((n) => {
        const rows = PrdDoc.diff(body(before, n), body(after, n)).filter(([, line]) => !/^[\s|:-]+$/.test(line));
        if (rows.every(([k]) => k === 'same')) return '';
        const near = (i) => rows.slice(Math.max(0, i - 1), i + 2).some(([k]) => k !== 'same');
        return (
          '<h4>' +
          E(n) +
          '</h4><div class="diffRows">' +
          rows
            .map(([k, line], i) => (near(i) ? '<div class="diff-' + k + '">' + E(plain(line)) + '</div>' : ''))
            .join('') +
          '</div>'
        );
      })
      .join('') || '<p class="dim">内容一样。</p>'
  );
}
function versionPair(d, rev) {
  const at = d.history.findIndex((h) => h.rev === rev - 1);
  if (at < 0) return;
  return [d.history[at].sections, at ? d.history[at - 1].sections : d.sections];
}
async function exportPrd(title, text) {
  const r = await window.yunfan.exportMarkdown({ title, text });
  if (!r.cancelled) toast(r.error || '已导出');
}
async function copyDoc(d) {
  const title = docTitle(P, d),
    root = document.createElement('div');
  root.innerHTML =
    '<h1>' +
    E(title) +
    '</h1>' +
    (d.changes?.length ? '<h2>变更记录</h2>' + DocView.html(PrdDoc.logTable(d.changes)) : '') +
    d.sections
      .map((s, i) => '<h2>' + E(PrdDoc.heading(s, i)) + '</h2>' + DocView.html(s.body, { num: i + 1 }))
      .join('');
  for (const x of root.querySelectorAll('.codeHead')) x.remove();
  for (const x of root.querySelectorAll('.callout')) {
    const quote = document.createElement('blockquote');
    quote.textContent = x.querySelector('i').textContent + ' ' + x.querySelector('div').innerText.trim();
    x.replaceWith(quote);
  }
  for (const x of root.querySelectorAll('.cellItem,.cellLine')) x.after(document.createElement('br'));
  for (const x of root.querySelectorAll('a')) {
    const link = document.createElement('a');
    link.href = x.dataset.do.slice('main.link:'.length);
    link.textContent = x.textContent;
    x.replaceWith(link);
  }
  for (const x of root.querySelectorAll('th,td')) x.style.cssText = 'border:1px solid #dee0e3;padding:6px 10px';
  for (const x of root.querySelectorAll('.chart')) {
    const shown = $$('.prdBody .chart').find((c) => c.dataset.src === x.dataset.src),
      pic = shown && (await DocView.picture(shown).catch(() => null));
    if (pic) {
      const img = document.createElement('img');
      Object.assign(img, { src: pic.src, width: pic.width, alt: '流程图' });
      x.replaceWith(img);
    } else {
      const pre = document.createElement('pre');
      pre.textContent = x.dataset.src;
      x.replaceWith(pre);
    }
  }
  const r = await window.yunfan.copy({ html: root.innerHTML, text: PrdDoc.join(title, d.sections, d.changes || []) });
  toast(r.error || '已复制整份文档，可以粘贴到飞书或 Word');
}

// —— 新建、改名、删除 ——
const docIdeas = ['竞品分析', '知识库方案', '评测集', '上线计划', '会议纪要'];
function newDocDialog() {
  modal(
    '新建文档',
    '<label>这是什么文档' +
      '<select id="docKind"><option value="doc">普通文档，章节按内容来定</option><option value="prd">另一份 PRD，结构和主 PRD 一样</option></select></label>' +
      input('文档名称', 'docName', '', '例如，竞品分析', 'maxlength="40"') +
      '<div class="cluster docIdeas">' +
      docIdeas.map((x) => B(x, 'main.docIdea:' + x, 'thinbtn')).join('') +
      '</div>' +
      ta('要写什么（可以不填）', 'docAsk', '', '给谁看、重点写什么。不填就按名称和 PRD 来写。', 'rows="3"') +
      '<div class="foot">' +
      B('先建空白的', 'main.docMake:blank', 'ghost') +
      (config.enabled ? B(I('spark', 15) + '让助手写', 'main.docMake:write', 'primary') : '') +
      '</div>',
  );
}

function mainAct(cmd, el) {
  const cut = cmd.indexOf(':'),
    op = (cut < 0 ? cmd : cmd.slice(0, cut)).slice(5),
    arg = cut < 0 ? '' : cmd.slice(cut + 1),
    i = Number(arg);
  if (op === 'idea') {
    draft().input = $('#intro').value = el.innerText;
    save();
    return $('#intro').focus();
  }
  if (op === 'link')
    return window.yunfan.openLink(arg).then((r) => {
      if (r.error) toast(r.error);
    });
  if (op === 'copyCode')
    return window.yunfan
      .copy({ text: el.closest('.codeBox').querySelector('code').textContent })
      .then((r) => toast(r.error || '已复制'));
  if (!P) return;
  if (projectAct(op, arg, el)) return;
  const m = prdOf(P),
    d = shownDoc(),
    box = $('#mainSay');
  const compose = (text) => {
    showChat();
    box.value = text;
    openPrd(P).input = text;
    save();
    box.focus();
    box.setSelectionRange(text.length, text.length);
  };
  switch (op) {
    case 'send':
      return mainSend(box.value);
    case 'stop':
      return stopPrd();
    case 'draft':
    case 'scout':
    case 'write':
      if (prdBusy()) return;
      if (v !== 'prd') {
        history.pushState(null, '', '#' + rel('prd'));
        render();
      }
      return op === 'draft' ? startDraft() : op === 'scout' ? startScout() : writeFromScenes();
    case 'skip': {
      if (prdBusy()) return;
      const open = scenesOf(d).filter((s) => PrdDoc.sceneGaps(s).length);
      return modal(
        '还没想清楚，确定现在就写？',
        (open.length
          ? '<p>这几个场景还有没说清的：</p><ul class="skipList">' +
            open.map((s) => '<li><b>' + E(s.name) + '</b>　' + E(PrdDoc.sceneGaps(s).join('、')) + '</li>').join('') +
            '</ul>'
          : '') +
          '<p>现在写的话，没说清的地方由助手替你定，正文里标“待确认”，评审前要逐条核对。</p>' +
          '<div class="foot">' +
          B('直接写', 'main.skipOk', 'ghost') +
          B(scenesOf(d).length ? '接着捋' : '先捋清楚', 'main.skipNo', 'primary') +
          '</div>',
      );
    }
    case 'skipNo':
      hide();
      return d.scout ? showChat() : mainAct('main.scout');
    case 'skipOk':
      hide();
      if (v !== 'prd') {
        history.pushState(null, '', '#' + rel('prd'));
        render();
      }
      return writeFromScenes();
    case 'scoutAnswer': {
      if (prdBusy()) return;
      const list = d.scout.questions,
        miss = list.findIndex((q) => !q.own?.trim() && q.pick === undefined);
      if (miss >= 0) {
        $$('.scoutCard fieldset')[miss].querySelector('.askOwn').focus();
        return toast('第 ' + (miss + 1) + ' 题还没答。没想好就选“你替我定”。');
      }
      const text = list
        .map((q, j) => j + 1 + '. ' + q.q + '\n→ ' + (q.own?.trim() || (q.pick < 0 ? '没想好，你替我定' : q.options[q.pick])))
        .join('\n');
      m.chat.push({ who: 'u', text, doc: d.id });
      return startScout(text);
    }
    case 'scene': {
      if (prdBusy()) return;
      const s = scenesOf(d)[i] || {};
      return modal(
        i < 0 ? '加一个场景' : '修改场景',
        input('场景', 'sceneName', s.name, '例如，新菜上架前写介绍', 'maxlength="40"') +
          PrdDoc.PARTS.map(([k, name]) => ta(name, 'scene-' + k, (s[k] || '').replaceAll(PrdDoc.MARK, ''), '', 'rows="2" maxlength="400"')).join(''),
        '保存',
        'main.sceneSave:' + i,
      );
    }
    case 'sceneSave': {
      const x = openShown().scout,
        name = val('sceneName');
      if (!name) return toast('先给场景起个名字');
      if (x.scenes.some((s, j) => s.name === name && j !== i)) return toast('已有同名的场景');
      const s = x.scenes[i] || {};
      if (x.focus && x.focus === s.name) x.focus = name;
      for (const [k] of PrdDoc.PARTS) {
        const value = val('scene-' + k);
        if (value !== (s[k] || '').replaceAll(PrdDoc.MARK, '')) s[k] = value;
      }
      Object.assign(s, { name, talked: true, guess: [], scope: s.scope || (i < 0 ? '做' : '') });
      if (i < 0) x.scenes.push(s);
      hide();
      change('修改需求场景 · ' + name);
      return redrawPrd(P, { bottom: false });
    }
    case 'sceneDrop': {
      if (prdBusy()) return;
      const [s] = d.scout.scenes.splice(i, 1);
      dropFocus(d.scout, s.name);
      change('去掉需求场景 · ' + s.name);
      return redrawPrd(P, { bottom: false });
    }
    case 'sceneSure': {
      if (prdBusy()) return;
      const s = d.scout.scenes[parseInt(arg)];
      s.guess = s.guess.filter((k) => k !== arg.split(':')[1]);
      save();
      return redrawPrd(P, { bottom: false });
    }
    case 'sceneScope': {
      if (prdBusy()) return;
      const s = d.scout.scenes[parseInt(arg)];
      s.scope = arg.split(':')[1];
      if (s.scope !== '做') dropFocus(d.scout, s.name);
      save();
      return redrawPrd(P, { bottom: false });
    }
    case 'resort': {
      if (prdBusy()) return;
      const x = openShown();
      // 写到一半的稿子不拿来当依据，但退得回去。
      const pending = x.pending,
        old = pending ? '' : PrdDoc.join(docTitle(P, x), x.sections);
      snapshot(x, '重新捋需求之前');
      delete x.pending;
      x.sections = [];
      x.questions = [];
      markAt = -1;
      x.scout = { scenes: (x.scout?.scenes || []).map((s) => ({ ...s, talked: false })), round: 0, questions: [], focus: '', done: false, old, back: true, pending };
      return startScout('', x);
    }
    case 'scoutBack': {
      if (prdBusy()) return;
      const x = openShown();
      if (x.scout.pending) x.pending = x.scout.pending;
      delete x.scout;
      x.sections = x.history.shift().sections;
      x.rev--;
      save();
      return redrawPrd(P, { bottom: false });
    }
    case 'resume': {
      if (prdBusy()) return;
      const t = m.chat.at(-1),
        target = (t?.who === 'x' && docAt(P, t.doc)) || d;
      if (!target.pending) return;
      return startDraft({ d: target, done: target.pending.done || [] });
    }
    case 'retry': {
      if (prdBusy() || m.chat.at(-1)?.who !== 'x') return;
      const last = m.chat.findLast((t) => t.who === 'u');
      const target = docAt(P, (last || m.chat.at(-1)).doc) || openPrd(P);
      if (!last && !unwritten(target)) return;
      m.chat.pop();
      return unwritten(target)
        ? startScout(last?.text, target)
        : runPrd(P, target, 'revise', { message: last.text });
    }
    case 'quick':
      return mainSend(quicks()[i]);
    case 'fixChart':
      return mainSend('有一张流程图画不出来，帮我改成正确的 mermaid 写法，内容不变。');
    case 'quote': {
      const text = $('#pickBar').dataset.text;
      hidePick();
      return compose('把“' + PrdDoc.clip(text.replace(/\s+/g, ' '), 300) + '”这段改成：');
    }
    case 'focus':
      showChat();
      return box.focus();
    case 'solo':
      return setSolo(!solo);
    case 'read':
      return document.body.classList.remove('chatOn');
    case 'open':
      return nav(rel('prd', arg));
    case 'review':
      gotoAfter = '#mark';
      return nav(rel('prd', arg));
    case 'goto':
    case 'gotoSub':
      document.body.classList.remove('chatOn');
      return (op === 'goto' ? secNode : subNode)(arg)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    case 'outline':
      return pop(
        el,
        '<div class="outline">' +
          PrdDoc.outline(d.sections)
            .map(
              (s) =>
                B(E(s.title), 'main.goto:' + s.name, 'strong') +
                s.subs.map((x) => B(E(x), 'main.gotoSub:' + x, 'sub')).join(''),
            )
            .join('') +
          '</div>',
      );
    case 'about':
      return compose('修改「' + d.sections[i].name + '」：');
    case 'mark':
      if (prdBusy()) return;
      markAt = i;
      return showMark();
    case 'next': {
      if (prdBusy()) return;
      const n = PrdDoc.marks(d.sections).length;
      markAt = n ? (markAt + 1) % n : -1;
      return showMark();
    }
    case 'markDone':
      markAt = -1;
      return redrawPrd(P, { bottom: false });
    case 'accept': {
      if (prdBusy() || markAt < 0) return;
      takeMark(markAt);
      const n = PrdDoc.marks(d.sections).length;
      if (markAt >= n) markAt = n ? 0 : -1;
      if (!n) toast('都核对完了');
      return showMark();
    }
    case 'acceptAll':
      if (prdBusy()) return;
      takeMark('all');
      markAt = -1;
      redrawPrd(P, { bottom: false });
      return toast('已全部采纳，可以在历史版本里退回');
    case 'change': {
      const x = PrdDoc.marks(d.sections)[markAt];
      return x && compose('「' + x.name + '」里的“' + PrdDoc.clip(x.text, 200) + '”改成：');
    }
    case 'keepOld':
      openShown().keepOld = true;
      save();
      return redrawPrd(P, { bottom: false });
    case 'edit':
      if (prdBusy()) return;
      openShown().editing = {
        at: i,
        text: i < 0 ? PrdDoc.join(docTitle(P, d), d.sections) : d.sections[i].body,
      };
      markAt = -1;
      save();
      redrawPrd(P, { bottom: false });
      $('#prdEditor').scrollIntoView({ block: 'nearest' });
      return $('#prdEditor').focus({ preventScroll: true });
    case 'editCancel':
      delete d.editing;
      save();
      return redrawPrd(P, { bottom: false });
    case 'editSave': {
      const { at } = d.editing,
        free = !isPrdDoc(d),
        { lead, sections } = PrdDoc.split($('#prdEditor').value);
      let next;
      if (at < 0) {
        if (!sections.length) return toast('请至少保留一个以 ## 开头的章节。');
        next = sections.filter((s) => s.name !== '变更记录');
        if (lead) next[0].body = (lead + '\n\n' + next[0].body).trim();
      } else {
        const { name } = d.sections[at];
        if (!lead && !sections.length && !free && PrdDoc.KEEP.includes(name)) return toast('这一章不能留空。');
        next = d.sections.map((s) => ({ ...s }));
        if (lead) next[at].body = lead;
        else if (!sections.length) next.splice(at, 1);
        next = PrdDoc.merge(next, sections, free);
      }
      delete d.editing;
      if (JSON.stringify(next) !== JSON.stringify(d.sections)) {
        snapshot(d, '手动编辑');
        const name = at < 0 ? '' : '「' + d.sections[at].name + '」';
        d.sections = next;
        logDoc(P, d, '手动编辑' + name);
        change('编辑《' + docLabel(d) + '》');
      }
      save();
      redrawPrd(P, { bottom: false });
      return toast('已保存');
    }
    case 'blank': {
      const x = openShown();
      x.sections = isPrdDoc(x)
        ? PrdDoc.CORE.map((name) => ({ name, body: '' }))
        : [{ name: '正文', body: '' }];
      save();
      return mainAct('main.edit:0');
    }
    case 'askSkip':
    case 'ask': {
      if (prdBusy() || !d.questions.length) return;
      const same = op === 'askSkip' || d.questions.every((x) => !x.own?.trim() && !(x.pick > 0));
      const list = d.questions
        .map(
          (x, j) =>
            j + 1 + '. ' + x.q + '\n→ ' + (same ? x.options[0] : x.own?.trim() || x.options[x.pick ?? 0]),
        )
        .join('\n');
      d.questions = [];
      if (!same) return mainSend('我定了：\n' + list);
      openPrd(P).chat.push(
        { who: 'u', text: '就按现在写的：\n' + list, doc: d.id },
        { who: 'a', text: '好，正文不用动。' },
      );
      save();
      return redrawPrd();
    }
    case 'undo': {
      const t = m.chat[i],
        x = t && docAt(P, t.doc);
      if (prdBusy() || !x || t.rev !== x.rev || x.history[0]?.rev !== x.rev - 1) return;
      const last = x.history.shift();
      t.before = last.sections.filter((s) => t.changed.includes(s.name));
      t.after = x.sections.filter((s) => t.changed.includes(s.name));
      x.sections = last.sections;
      x.rev = last.rev;
      t.undone = true;
      const day = x.changes?.at(-1);
      if (t.what && day?.what.includes(t.what)) {
        day.what = day.what.filter((w) => w !== t.what);
        if (!day.what.length) x.changes.pop();
      }
      change('撤销一次修改 · ' + docLabel(x));
      return redrawPrd(P, { flash: v === 'prd' && x === d ? t.changed : [], bottom: false });
    }
    case 'diff': {
      const t = m.chat[i],
        x = t && docAt(P, t.doc),
        pair = t?.undone ? [t.before, t.after] : x && versionPair(x, t.rev);
      if (!pair) return toast('这次改动太早，已经不再保留。');
      return modal('改动对照', diffHtml(...pair), '', '', true);
    }
    case 'versions':
      return modal(
        '历史版本',
        d.history
          .map(
            (h, j) =>
              '<div class="versionRow"><div class="grow"><b>' +
              E(h.why) +
              '</b><span class="dim">' +
              (j ? '' : '最近一次改动之前 · ') +
              E(h.at) +
              '</span></div>' +
              B('和现在对照', 'main.compare:' + j, 'mini ghost') +
              B('退回到这里', 'main.restore:' + j, 'mini secondary') +
              '</div>',
          )
          .join('') || '<p class="dim">每次修改前都会自动留一份，改过之后就能在这里看到。</p>',
      );
    case 'compare':
      return modal('和现在对照', diffHtml(d.history[i].sections, d.sections), '', '', true);
    case 'restore': {
      hide();
      if (prdBusy()) return;
      const kept = clone(d.history[i].sections);
      snapshot(d, '退回之前的版本');
      d.sections = kept;
      markAt = -1;
      logDoc(P, d, '退回到之前的版本');
      change('退回《' + docLabel(d) + '》的历史版本');
      redrawPrd();
      return toast('已退回');
    }
    case 'export': {
      const list = isPrdDoc(d) ? PrdDoc.features(d.sections) : [];
      return pop(
        el,
        B(I('copy') + '复制整份，贴到飞书或 Word', 'main.copy') +
          B(I('file') + '导出 Markdown 文件', 'main.exportAll') +
          B(I('print') + '打印或存为 PDF', 'print') +
          (list.length ? '<hr><div class="dim">只导出一个功能</div>' : '') +
          list.map((f, j) => B(E(f.name), 'main.exportOne:' + j)).join(''),
      );
    }
    case 'copy':
      return copyDoc(d);
    case 'exportAll': {
      const title = docTitle(P, d);
      return exportPrd(title, PrdDoc.join(title, d.sections, d.changes || []));
    }
    case 'exportOne': {
      const f = PrdDoc.features(d.sections)[i],
        title = docTitle(P, d) + ' · ' + f.name;
      return exportPrd(title, '# ' + title + '\n\n' + f.text.replace(/^###[^\n]*\n+/, '') + '\n');
    }
    case 'more':
      return pop(
        el,
        B(I('edit') + '编辑全文', 'main.edit:-1') +
          (config.enabled && isPrdDoc(d) ? B(I('chat') + '重新捋一遍需求，再重写', 'main.resort') : '') +
          (config.enabled ? B(I('spark') + '按现有资料重写', 'main.rewrite') : '') +
          (d.id ? B(I('text') + '改名', 'main.rename') + B(I('archive') + '删除这份文档', 'main.remove') : '') +
          (m.trace ? B(I('history') + '上次的执行过程', 'main.trace') : ''),
      );
    case 'rewrite':
      return prdBusy() || startDraft({ why: oldStyle(d) ? '换新版式之前' : '重写前的版本' });
    case 'rename':
      return modal('修改文档名称', input('文档名称', 'docName', d.title, '', 'maxlength="40"'), '保存', 'main.renameSave');
    case 'renameSave': {
      const name = val('docName');
      if (!name) return toast('请填写名称');
      if (docsOf(P).some((x) => x !== d && docLabel(x) === name)) return toast('已有同名文档');
      d.title = name;
      change('文档改名 · ' + name);
      return again();
    }
    case 'remove':
      return modal(
        '删除《' + d.title + '》？',
        '<p>删除后左边不再显示。想找回时，在项目总览最下面的“以前的内容”里点恢复。</p>',
        '删除',
        'main.removeOk',
      );
    case 'removeOk':
      if (prdBusy()) return hide();
      d.gone = true;
      change('删除文档 · ' + d.title);
      return nav(rel('overview'));
    case 'trace':
      return modal('执行过程', traceBlock(m.trace, true), '', '', true);
    case 'newDoc':
      return newDocDialog();
    case 'docIdea':
      $('#docName').value = arg;
      return $('#docAsk').focus();
    case 'docMake': {
      if (!val('docName')) return toast('先给文档起个名字');
      if (arg === 'write' && prdBusy()) return;
      const x = addDoc(P, { title: val('docName'), kind: $('#docKind').value, ask: val('docAsk') });
      hide();
      nav(rel('prd', x.id));
      history.replaceState(null, '', '#' + rel('prd', x.id));
      render();
      return arg !== 'write' ? mainAct('main.blank') : isPrdDoc(x) ? startScout('', x) : startDraft({ d: x });
    }
  }
}
const askList = () => (unwritten(shownDoc()) ? shownDoc().scout.questions : shownDoc().questions);
document.addEventListener('input', ({ target: el }) => {
  if (!P || !assistantViews.includes(v)) return;
  if (el.id === 'mainSay') openPrd(P).input = el.value;
  if (el.id === 'prdEditor' && shownDoc().editing) shownDoc().editing.text = el.value;
  if (el.dataset.own !== undefined) {
    const q = askList()[el.dataset.own];
    q.own = el.value;
    if (el.value.trim() && el.closest('.scoutCard')) {
      delete q.pick;
      for (const x of el.closest('fieldset').querySelectorAll('input')) x.checked = false;
    }
  }
});
document.addEventListener('change', ({ target: el }) => {
  if (!P || !assistantViews.includes(v)) return;
  if (el.id === 'mainFiles') {
    const files = [...el.files];
    el.value = '';
    return addMaterials(files);
  }
  if (el.dataset.ask === undefined) return;
  const x = askList()[el.dataset.ask];
  x.pick = Number(el.value);
  x.own = '';
  el.closest('fieldset').querySelector('.askOwn').value = '';
});
document.addEventListener(
  'keydown',
  (e) => {
    if (inlineEdit) {
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.isComposing)) {
        e.preventDefault();
        e.stopPropagation();
        endInline(e.key === 'Enter');
      }
      return;
    }
    if (e.key !== 'Enter' || e.target.id !== 'mainSay' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    mainSend(e.target.value);
  },
  true,
);
