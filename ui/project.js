'use strict';
// 项目总览、项目记忆和上传的资料。
const materialTypes =
  '.pdf,.docx,.doc,.txt,.md,.markdown,.csv,.rtf,.srt,.vtt,.mp3,.wav,.m4a,.aif,.aiff,.flac,.ogg,.aac,.webm,.mp4';
const amount = (n) => (n < 10000 ? n + ' 字' : (n / 10000).toFixed(1) + ' 万字');
const materialText = (e) => String(e[5]?.original || e[3] || '');
// 一句话说清这个项目：先用 PRD 里的解决方案，没有就用最早的想法。
function projectLead(p) {
  const d = prdOf(p),
    at = PrdDoc.findSub(d.sections, '解决方案');
  const text = at
    ? d.sections[at.i].body.split('\n').slice(at.from + 1, at.to).join(' ')
    : d.sections.find((s) => s.name === '目标')?.body.split('\n')[0] ||
      p.initialIdea ||
      p.memory.find((m) => m.title === '项目目标')?.value ||
      '';
  return PrdDoc.clip(
    text
      .replaceAll(PrdDoc.MARK, '')
      .replace(/[>*`#]|\p{Extended_Pictographic}\uFE0F?/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
    180,
  );
}
// 只给一件最该做的事。
function nextStep() {
  const d = prdOf(P),
    docs = docsOf(P);
  const run = prdRunning();
  if (run) return [(run.mode === 'scout' ? '正在捋《' : '正在写《') + docLabel(run.d) + '》' + (run.mode === 'scout' ? '的需求' : ''), run.mode === 'scout' ? '马上就有几个问题要问你。' : '写好的部分可以先看。', '去看看', 'main.open:' + (run.d.id || '')];
  if (!config.enabled) return ['先连接模型', '连上以后，助手才能帮你写文档。', '去连接', 'go:settings'];
  const half = docs.find((x) => x.pending);
  if (half) return ['《' + docLabel(half) + '》写到一半', '前面写好的都在，可以接着写' + (isPrdDoc(half) && !half.scout ? '，也可以先捋清楚需求再写。' : '。'), '去看看', 'main.open:' + (half.id || '')];
  if (!d.sections.length)
    return PrdDoc.hasIdea(P)
      ? scenesReady(d)
        ? ['需求捋清楚了', scenesOf(d).length + ' 个场景都对过了，可以动笔。', '写出 PRD', 'main.write']
        : scenesOf(d).length
          ? ['接着捋需求', '已经想清楚 ' + clearScenes(d) + ' / ' + scenesOf(d).length + ' 个场景，都清楚了再写 PRD。', '接着捋', 'main.open:']
          : ['先把需求捋清楚', '助手会从你说过的话和资料里找出用户场景，一个一个跟你对，想清楚了再写 PRD。', '开始捋需求', 'main.scout']
      : ['先说一句你想做什么', '在右边告诉助手，或者先把现成的资料传上来。', '去说说想法', 'main.focus'];
  const ask = docs.find((x) => x.questions?.length);
  if (ask) return ['有 ' + ask.questions.length + ' 件事想请你定', '来自《' + docLabel(ask) + '》，不回答也能用。', '去看看', 'main.open:' + (ask.id || '')];
  const open = docs.find((x) => PrdDoc.marks(x.sections).length);
  if (open)
    return [
      '《' + docLabel(open) + '》还有 ' + PrdDoc.marks(open.sections).length + ' 处待确认',
      '这些是助手替你想的，核对完就能拿去评审。',
      '逐条核对',
      'main.review:' + (open.id || ''),
    ];
  return ['PRD 都确认过了', '可以拿去评审，也可以接着写别的文档。', '新建文档', 'main.newDoc'];
}
function projectHome() {
  const [title, tip, label, cmd] = nextStep(),
    lead = projectLead(P);
  const rows = docsOf(P)
    .map((d) => {
      const last = d.changes?.at(-1);
      return (
        '<div class="docRow" role="link" tabindex="0" data-do="main.open:' +
        (d.id || '') +
        '">' +
        I('file', 17) +
        '<b class="cut">' +
        E(docLabel(d)) +
        '</b>' +
        tag(...docState(P, d), true) +
        '<span class="dim">' +
        (last ? last.ver + ' · ' + E(last.date) : '') +
        '</span></div>'
      );
    })
    .join('');
  const files = P.ev
    .map(
      (e, i) =>
        '<div class="docRow" role="link" tabindex="0" data-do="main.file:' +
        i +
        '">' +
        I('book', 17) +
        '<b class="cut">' +
        E(e[1]) +
        '</b><span class="dim">' +
        amount(materialText(e).length) +
        '</span>' +
        ib('close', 'main.fileDrop:' + i, '移除' + e[1]) +
        '</div>',
    )
    .join('');
  const old = olderParts(P);
  return (
    '<section class="projPage"><header class="prdTitle"><h1 class="docTitle">' +
    E(P.name) +
    '</h1>' +
    B(I('edit', 15), 'rename:' + P.id, 'icon', '修改项目名称') +
    '</header>' +
    (lead ? '<p class="projLead">' + E(lead) + '</p>' : '') +
    '<div class="nextStep"><div class="grow"><small>接下来</small><h2>' +
    E(title) +
    '</h2><p>' +
    E(tip) +
    '</p></div>' +
    B(label, cmd, 'primary') +
    '</div>' +
    '<div class="between projHead"><h3>文档</h3>' +
    B(I('plus', 14) + '新建文档', 'main.newDoc', 'mini ghost') +
    '</div>' +
    rows +
    '<div class="between projHead"><h3>资料</h3>' +
    B(I('plus', 14) + '上传资料', 'main.attach', 'mini ghost') +
    '</div>' +
    (files ||
      '<p class="dim">需求说明、访谈记录、会议录音、旧文档都可以传，也可以直接拖进来。助手写的时候会从里面找依据。</p>') +
    (P.log.length
      ? '<details class="projMore"><summary>最近动态</summary>' + logList(12) + '</details>'
      : '') +
    (old.length
      ? '<details class="projMore"><summary>以前的内容</summary><p class="dim">旧版功能里留下的记录都在，需要时从这里打开。</p>' +
        old.map(([icon, name, note, act]) => item(I(icon), name, note, act)).join('') +
        '</details>'
      : '') +
    '</section>'
  );
}
// 旧模块不再占目录。只有里面真有内容时，才在总览最下面列出来。
function olderParts(p) {
  const talks = [p, ...(p.chatHistory || [])].some((s) =>
    Object.values(s.threads || {}).some((t) => t.turns.some((x) => x[0] === 'u')),
  );
  const drafts = prdEntries(p).length,
    saved = (p.outputs || []).filter((o) => !isPRD(o)).length;
  return [
    (p.ok.length || p.pages?.['chapter-p']) && ['file', '项目立项书', '', 'go:' + rel('proposal')],
    p.fs.length && ['stack', '功能设计', p.fs.length + ' 个功能', 'go:' + rel('features')],
    drafts && ['folder', '历史 PRD 稿', drafts + ' 份', 'go:' + rel('prds')],
    saved && ['file', '以前保存的文档', saved + ' 份', 'go:' + rel('docs')],
    p.dec && ['flag', '立项决定', p.dec, 'go:' + rel('decision')],
    (p.locked || p.stage >= 3) && ['clock', '版本、评审与验收', p.version, 'go:' + rel('scope')],
    (p.stage >= 3 || p.results.length) && ['todo', '评审与验收', '', 'go:' + rel('review')],
    p.checkHistory?.length && ['history', '历史验收记录', p.checkHistory.length + ' 次', 'recall.checks'],
    talks && ['chat', '以前的对话', '', 'go:' + rel('proposal')],
    ...(p.docs || [])
      .filter((d) => d.gone)
      .map((d) => ['archive', d.title, '已删除，点击恢复', 'main.docBack:' + d.id]),
  ].filter(Boolean);
}
function memoryPage() {
  const waiting = waitingMemories().length;
  return (
    '<section class="projPage"><header class="prdTitle"><h1 class="docTitle">项目记忆</h1></header>' +
    '<p class="projLead">助手写每份文档、回答每个问题之前，都会先看这里。你在对话里说定的事会自动记进来，写错了可以直接改。</p>' +
    '<div class="between projHead"><h3>已记住 ' +
    P.memory.length +
    ' 条</h3>' +
    B(I('plus', 14) + '添加一条', 'memAdd', 'mini ghost') +
    '</div>' +
    (P.memory
      .map(
        (m, i) =>
          '<div class="factRow"><div class="grow"><b>' +
          E(m.title) +
          '</b><p>' +
          E(m.value) +
          '</p><small>' +
          E(m.source || '手动添加') +
          (m.date ? ' · ' + E(new Date(m.date).toLocaleDateString('zh-CN')) : '') +
          (m.history?.length ? ' · ' + B('改过 ' + m.history.length + ' 次', 'recall.versions:' + i, 'link mini') : '') +
          '</small></div>' +
          ib('edit', 'memChange:' + i, '编辑' + m.title) +
          ib('close', 'memRemove:' + i, '移除' + m.title) +
          '</div>',
      )
      .join('') || '<p class="dim">还没有。聊着聊着就会有，也可以自己加一条，比如“全文不超过 2 万字”。</p>') +
    (waiting
      ? '<div class="projHead">' + B('以前的对话里还有 ' + waiting + ' 条没确认', 'recall.index', 'mini secondary') + '</div>'
      : '') +
    '</section>'
  );
}

// —— 资料：只在本机读出文字，写文档时再挑相关的段落 ——
async function addMaterials(files) {
  if (!files.length || !P || prdBusy()) return;
  const p = P,
    job = (studyJob = {}),
    added = [],
    failed = [];
  try {
    for (const file of files) {
      if (job.stop || S.out) break;
      try {
        if (file.size > 200 * 1024 ** 2) throw Error('超过 200 MB');
        studyState('正在读《' + file.name + '》');
        const bytes = new Uint8Array(await file.arrayBuffer());
        const r = await window.yunfan.extract({ id: p.id, name: file.name, bytes });
        if (job.stop || S.out) break;
        if (r.error) throw Error(r.error);
        const title = file.name.replace(/\.[^.]+$/, '');
        p.ev.unshift([
          3,
          title,
          file.name,
          r.text,
          '项目资料',
          { id: crypto.randomUUID(), original: r.text, audio: r.audio, status: '原文已保存' },
        ]);
        added.push('《' + title + '》' + amount(r.text.length));
        change('上传资料 · ' + title, p);
      } catch (e) {
        failed.push('《' + file.name + '》没读成：' + e.message);
      }
    }
  } finally {
    studyJob = null;
    $('#studyState')?.remove();
  }
  if (added.length)
    openPrd(p).chat.push({
      who: 'a',
      text:
        '读完了 ' +
        added.join('、') +
        '。' +
        (prdOf(p).sections.length ? '之后写和改都会用上，要按资料调整哪里就告诉我。' : '写 PRD 时会从里面找依据。'),
    });
  if (failed.length) openPrd(p).chat.push({ who: 'x', text: failed.join('\n') });
  save();
  redrawPrd(p);
}
function projectAct(op, arg) {
  const i = Number(arg);
  switch (op) {
    case 'attach':
      if (!prdBusy()) $('#mainFiles').click();
      return true;
    case 'file': {
      const e = P.ev[i],
        text = materialText(e);
      modal(
        e[1],
        '<p class="dim">' + E(e[2]) + ' · ' + amount(text.length) + '</p><pre class="mdRaw">' + E(text.slice(0, 60000)) + '</pre>',
        '',
        '',
        true,
      );
      return true;
    }
    case 'fileDrop':
      modal(
        '移除《' + P.ev[i][1] + '》？',
        '<p>移除后助手不再引用它。已经写进文档的内容不受影响，你电脑上的原文件也还在。</p>',
        '移除',
        'main.fileDropOk:' + i,
      );
      return true;
    case 'fileDropOk': {
      const [e] = P.ev.splice(i, 1);
      change('移除资料 · ' + e[1]);
      again();
      return true;
    }
    case 'docBack': {
      const d = P.docs.find((x) => x.id === arg);
      delete d.gone;
      change('恢复文档 · ' + d.title);
      nav(rel('prd', d.id));
      return true;
    }
  }
}
