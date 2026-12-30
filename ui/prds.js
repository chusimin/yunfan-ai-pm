'use strict';
function blockedDraft(o) {
  return (
    !!o.needs ||
    (!o.template &&
      (Advisor.undecided(o.text) ||
        (isPRD(o) && /(?:待补充|未确认|待确认|尚未确定|待填写|待定)/.test(o.text))))
  );
}
function isPRD(o) {
  return (
    !!o.prd ||
    /ai-agent-prd-writer/i.test(o.name || o.skill || '') ||
    /PRD|产品需求文档/i.test((o.title || '') + '\n' + (o.text || '').split('\n')[0])
  );
}
function prdEntries(p) {
  const list = [],
    seen = new Set();
  (p.outputs || []).forEach((o, i) => {
    seen.add(o.id);
    if (isPRD(o)) list.push({ o, i, id: o.id });
  });
  for (const scope of [p, ...(p.chatHistory || [])]) {
    for (const t of Object.values(scope.threads || {})) {
      t.turns.slice(t.contextStart || 0).forEach((row) => {
        const meta = row[2];
        meta?.artifacts?.forEach((o, j) => {
          const id = meta.id + '-' + j;
          if (o.needs || seen.has(id) || !isPRD(o)) return;
          seen.add(id);
          list.push({ o, id, meta, archived: scope !== p });
        });
      });
    }
  }
  return list;
}
const versionKey = () => 'v:' + (P?.version || 'V1.0');
function prdLabel(key) {
  if (!key) return '待归类';
  if (key.startsWith('v:')) return '版本 · ' + key.slice(2);
  return P?.fs[+key.slice(1)] ? '功能 · ' + docName(key) : '待归类';
}
// A clarification belongs to the current conversation, even when the user changes tabs.
function pendingPRD(t) {
  if (!t || t.turns.length <= (t.contextStart || 0)) return;
  const key = t.turns.at(-1)?.[2]?.resumePrd;
  if (key && (key.startsWith('v:') || (P && P.fs[+key.slice(1)]))) return key;
}
function stopPRD(s) {
  return /^(?:取消|暂停|算了|(?:先不|暂不|不要|先别|不用|别)(?:写|生成|继续)(?:了|吧|[，。！,!\s]|$)|先聊|讨论《|先分析|换个话题)|(?:先不|不要|不用|不必|无需|先别|别|暂不)(?:再|帮我|急着|直接)?(?:生成|输出|写|起草|制作|做|继续)[^。！？，；\n]{0,12}(?:PRD|产品需求文档|评审稿)|(?:PRD|产品需求文档)(?:先|暂时)?不写/i.test(
    s,
  );
}
function inferPRD(s, intake, prior) {
  if (stopPRD(s) || /(?:怎么写|如何写|要不要写)\s*(?:PRD|产品需求文档)/i.test(s)) return;
  if (
    /^讨论《|(?:问题|分析|评价|点评|检查|比较|解释|判断|看看).{0,20}(?:PRD|产品需求文档).{0,15}(?:问题|写得|质量|缺什么|怎么样|合格|怎么改)|(?:PRD|产品需求文档).{0,5}(?:怎么写|是什么|有什么用)/i.test(
      s,
    )
  )
    return;
  if (
    !(
      /PRD|产品需求文档/i.test(s) &&
      (/写|起草|整理|生成|输出|产出|给我一|撰|修改|完善|补全|做一|设计|来一|编制|编一|出一|出个|做个|给出/.test(
        s,
      ) ||
        /^PRD$/i.test(s))
    )
  ) {
    if (prior && !/另一个|其他项目|给我建议|[?？]|^查|分析一下|如何|什么是|怎么|解释|不写了|换个/.test(s)) {
      const change = s.match(/(?:改成|换成|改为|写|用)\s*(V\d+(?:\.\d+){0,3})/i);
      return change ? 'v:' + change[1].toUpperCase() : prior;
    }
    if (
      mdPreview?.prd &&
      !/别|不要|怎么|如何/.test(s) &&
      /续写|修改|改写|重写|润色|补充|调整|继续写|完善|更新/.test(s)
    )
      return mdPreview.prd;
    return;
  }
  const version = s.match(/V\d+(?:\.\d+){0,3}/i);
  if (version) return 'v:' + version[0].toUpperCase();
  if (/当前版本|本期|这版|这个版本|版本的?\s*PRD/i.test(s)) return versionKey();
  if (!intake) {
    const matches = P.fs.flatMap((f, i) => (s.includes(f.name) ? ['f' + i] : []));
    if (
      prior &&
      !/换个|换成|另一个|其他(?:功能|版本|项目)|其它(?:功能|版本)|新版本/.test(s) &&
      !matches.some((i) => ['的', '功能', ' PRD', 'PRD'].some((suffix) => s.includes(docName(i) + suffix)))
    )
      return prior;
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return null;
    if (
      /(?:给|为|针对|关于|帮我写|写一份|输出)[「《“]?[^\s」》”]{2,20}[」》”]?的?(?:功能|模块)\s*(?:PRD|产品需求文档)/i.test(
        s,
      ) &&
      !/这[个项]|当前|一份功能/.test(s)
    )
      return null;
    if (mdPreview?.prd) return mdPreview.prd;
    if (v === 'design') return P.focus;
    if (!P.fs.length && !/其他版本|其它版本|新版本|另一(?:个)?版本|功能\s*PRD/i.test(s)) return versionKey();
    if (v === 'scope' || v === 'review' || (v === 'document' && a == 1)) return versionKey();
  }
  return intake && prior ? prior : null;
}
let selectPRD;
function choosePRD(callback, request = '') {
  const thread = $('.thread');
  if (!thread) return;
  $('#prdScope')?.remove();
  selectPRD = callback;
  const fs = P?.fs || [];
  const box = $('#say') || $('#intro');
  if (request && box) box.value = request;
  thread.insertAdjacentHTML(
    'beforeend',
    '<section class="choiceList" id="prdScope" aria-label="选择 PRD 范围">' +
      '<div class="between"><strong>' +
      E(P?.name || '本次建项') +
      ' · 这份 PRD 要写什么？</strong>' +
      ib('close', 'prd.dismiss', '收起') +
      '</div>' +
      '<small class="dim">选好后，我会先核对已有决定。遇到冲突会停下来问你。</small>' +
      fs
        .slice(0, 2)
        .map((f, i) =>
          B('<strong>' + E(f.name) + '</strong><small>只写这个功能</small>', 'prd.choose:f' + i, 'choice'),
        )
        .join('') +
      B(
        '<strong>' + E(P?.version || 'V1.0') + '</strong><small>写这一版的功能</small>',
        'prd.choose:v',
        'choice',
      ) +
      '<details><summary>其他功能或版本</summary>' +
      fs
        .slice(2)
        .map((f, i) => B(E(f.name), 'prd.choose:f' + (i + 2), 'choice'))
        .join('') +
      '<div class="flex">' +
      input('其他版本', 'otherVersion', '', '例如 V2.0', 'maxlength="24"') +
      B('使用这个版本', 'prd.choose:other', 'secondary') +
      '</div></details></section>',
  );
  document.body.classList.add('chatOn');
  thread.scrollTop = thread.scrollHeight;
}
function savedPrd(key) {
  return (P.outputs || []).findIndex((o) => o.prd === key);
}
function savePrd(o, id, title, key, meta) {
  if (!key || !title || blockedDraft(o)) return toast('先补齐文档内容和名称。');
  const existing = (P.outputs || []).findIndex((x) => x.id === id);
  if (existing >= 0) return workAction('work.saved:' + existing);
  (P.outputs ??= []).unshift({
    id,
    title,
    text: o.text,
    prd: key,
    template: o.template,
    review: o.review,
    gaps: o.gaps,
    skill: o.name,
    format: 'markdown',
    sources: meta.sources,
    date: new Date().toLocaleDateString('zh-CN'),
  });
  change('保存 PRD · ' + title);
  render(true);
  workAction('work.saved:0');
  toast('已保存到「项目总览 → 以前的内容 → 历史 PRD 稿」');
}
function prds() {
  const list = prdEntries(P);
  const draw = (key) => {
    const entries = list
      .map(({ o, i }, idx) => {
        if ((o.prd || '') !== key) return '';
        return (
          '<div class="prdRow">' +
          item(
            I('file'),
            mdName(o.title || '产品需求文档'),
            (o.review ? '评审稿 · ' : '') + (i == null ? '对话草稿 · 未保存' : '已保存 · ' + o.date),
            'prd.open:' + idx,
          ) +
          (key ? '' : B('归类', 'prd.bind:' + idx, 'ghost mini')) +
          '</div>'
        );
      })
      .join('');
    const live = !!P.pages?.[key === versionKey() ? 'report-1' : 'prd-' + key];
    const auto =
      live || P.pages?.['prd-' + key]
        ? item(
            I('file'),
            mdName((key.startsWith('f') ? docName(key) : key.slice(2)) + ' · PRD'),
            '手动编辑稿',
            'prd.live:' + key,
          )
        : '';
    if (!entries && !auto) return '';
    return (
      '<section class="prdGroup"><div class="between"><h3>' +
      E(prdLabel(key)) +
      '</h3></div>' +
      entries +
      auto +
      '</section>'
    );
  };
  const keys = new Set([
    versionKey(),
    ...Object.keys(P.pages || {})
      .filter((x) => x.startsWith('prd-v:'))
      .map((x) => x.slice(4)),
    ...P.fs.map((_, i) => 'f' + i),
    ...list.map((x) => x.o.prd || ''),
  ]);
  return (
    head(
      '历史 PRD 稿',
      '以前分功能、分版本写的稿子都在这里。现在每个项目只写一份 PRD。',
      Pgo('打开 PRD', 'prd', 'primary'),
    ) +
    poolTabs(2) +
    ([...keys].map(draw).join('') || '<p class="mdEmpty">没有历史稿。现在的 PRD 在“PRD 正文”里。</p>')
  );
}
function prdWrite(key) {
  if (!config.enabled) return nav(rel('prd'));
  toMain(
    key?.startsWith('f')
      ? '把「' + docName(key) + '」这个功能写进 PRD。'
      : prdOf(P).sections.length
        ? ''
        : '写 PRD 初稿',
  );
}
function prdAction(cmd) {
  const [kind, ...parts] = cmd.split(':'),
    key = parts.join(':');
  if (kind === 'prd.direct') {
    workAction('work.open:' + key);
    if (mdPreview?.saveCmd === 'work.save:' + key) return workAction(mdPreview.saveCmd);
    return;
  }
  if (kind === 'prd.dismiss') {
    selectPRD = null;
    $('#prdScope')?.remove();
    return;
  }
  if (kind === 'prd.choose') {
    let k = key === 'v' ? versionKey() : key;
    if (k === 'other') {
      const number = val('otherVersion').replace(/^v/i, '');
      if (!/^\d+(\.\d+){0,3}$/.test(number)) return toast('请填写版本号，如 V2.0');
      k = 'v:V' + number;
    }
    const run = selectPRD;
    selectPRD = null;
    $('#prdScope')?.remove();
    return run?.(k);
  }
  if (kind === 'prd.resume') {
    const prior = pendingPRD(currentThread());
    if (!prior || !config.enabled) return;
    const text = $('#say').value.trim();
    if (text) return agentSend(text, false);
    return agentSend('按刚才已定的需求直接写 PRD 评审稿，未定的技术细节留空。', false, prior);
  }
  if (kind === 'prd.new') return prdWrite();
  if (kind === 'prd.write') return prdWrite(key);
  if (kind === 'prd.live') {
    const index = savedPrd(key);
    if (index >= 0 && !P.pages?.[key === versionKey() ? 'report-1' : 'prd-' + key])
      return workAction('work.saved:' + index);
    const base = Documents.prd(P, key);
    if (!base.edited && config.enabled) return prdWrite(key);
    openMarkdown({
      ...base,
      prd: key,
      ref: { prd: key },
      back: true,
      auto: true,
      source: prdLabel(key) + ' · 已确认内容',
    });
    return;
  }
  const row = prdEntries(P)[+key];
  if (!row) return;
  const { o, i, id, meta } = row;
  if (kind === 'prd.bind')
    return choosePRD((k) => {
      o.prd = k;
      change('归类 PRD · ' + prdLabel(k));
      render(true);
    });
  if (kind === 'prd.open') {
    if (i != null) return workAction('work.saved:' + i);
    const readonly = blockedDraft(o);
    openMarkdown({
      title: o.text.match(/^#\s+(.+)$/m)?.[1] || o.title,
      text: o.text,
      prd: o.prd,
      back: true,
      source:
        prdLabel(o.prd) +
        (readonly ? ' · 旧稿含未确认信息，仅供回看，请重新起草' : o.review ? ' · 评审稿' : ' · 对话草稿'),
      proposal: readonly,
      saveCmd: readonly ? '' : 'prd.keep:' + key,
      ref: { prdDraft: id },
      label: o.review ? '保存评审稿' : '保存到 PRD 文档',
    });
  }
  if (kind === 'prd.keep' && mdPreview?.ref?.prdDraft === id) {
    const title = val('outputName');
    if (!title) return toast('请填写文档名');
    const put = (k) => savePrd(o, id, title, k, meta);
    return o.prd ? put(o.prd) : choosePRD(put);
  }
}
