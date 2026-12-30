'use strict';
let mdPreview = null;
const mdName = (s) => s.replace(/\.md$/i, '') + '.md';
function workText(text) {
  const lines = Advisor.markdown(text).split('\n');
  const inline = (s) =>
    E(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
      .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
  const out = [];
  let fence = false,
    list = '';
  function closeList() {
    if (list) out.push('</' + list + '>');
    list = '';
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      trim = line.trim();
    if (/^```/.test(trim)) {
      closeList();
      out.push(fence ? '</code></pre>' : '<pre><code>');
      fence = !fence;
      continue;
    }
    if (fence) {
      out.push(E(line) + '\n');
      continue;
    }
    const bullet = line.match(/^\s*(?:([-*+])|\d+[.)])\s+(.+)/);
    if (bullet) {
      const kind = bullet[1] ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        list = kind;
        out.push('<' + kind + '>');
      }
      out.push('<li>' + inline(bullet[2].replace(/^\[ \]/, '☐').replace(/^\[x\]/i, '☑')) + '</li>');
      continue;
    }
    closeList();
    const h = trim.match(/^(#{1,6})(?:\s+|(?=[\u4e00-\u9fff]))(.+)/);
    if (h) {
      const tag = 'h' + h[1].length;
      out.push('<' + tag + '>' + inline(h[2]) + '</' + tag + '>');
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(trim)) {
      out.push('<hr>');
      continue;
    }
    if (/^>/.test(trim)) {
      const quotes = [inline(trim.slice(1).trim())];
      while (/^\s*>/.test(lines[i + 1] || '')) quotes.push(inline(lines[++i].trim().slice(1).trim()));
      out.push('<blockquote>' + quotes.join('<br>') + '</blockquote>');
      continue;
    }
    if (line.includes('|') && /^\s*\|?\s*:?-{1,}:?\s*\|[ |:-]+$/.test(lines[i + 1] || '')) {
      const row = (s, tag) =>
        '<tr>' +
        s
          .trim()
          .replace(/^\||\|$/g, '')
          .split(/(?<!\\)\|/)
          .map((c) => c.replaceAll('\\|', '|'))
          .map((c) => '<' + tag + '>' + inline(c.trim()) + '</' + tag + '>')
          .join('') +
        '</tr>';
      out.push('<div class="tbl"><table><thead>' + row(line, 'th') + '</thead><tbody>');
      i++;
      while (lines[i + 1]?.includes('|')) out.push(row(lines[++i], 'td'));
      out.push('</tbody></table></div>');
      continue;
    }
    if (trim) out.push('<p>' + inline(line) + '</p>');
  }
  closeList();
  if (fence) out.push('</code></pre>');
  return '<article class="outputText">' + out.join('') + '</article>';
}
function openMarkdown(doc) {
  mdPreview = doc;
  const binding = $('#say') && $('.chatfoot .binding .cut');
  if (binding) binding.textContent = doc.title;
  document.body.classList.remove('chatOn');
  $('.sheet').innerHTML = markdownPage(doc);
  $('.reader').scrollTop = 0;
  if (P && $('#say')) {
    $('.companion').innerHTML = chatMarkup();
    scrollChat();
    refreshAgentUI();
  }
}
function markdownPage(doc) {
  const { title, text, source, saveCmd, back, mode, tail } = doc;
  if (mode === 'edit') return editorView(doc);
  const empty = !text.includes('\n') && text.startsWith('# ');
  const actions =
    (!back ? printBtn() : '') +
    (back ? B(I('left', 14) + '返回', 'md.back', 'mini ghost') : '') +
    editControls(doc) +
    B(mode === 'raw' ? '阅读' : 'MD 源码', 'md.toggle', 'mini secondary') +
    (doc.proposal ? '' : B('导出 .md', 'md.export', 'mini secondary')) +
    (saveCmd ? B(doc.label || '保存到项目文档', saveCmd, 'mini primary') : '');
  return (
    '<div class="mdReader"><div class="mdTools"><span class="cut">' +
    I('file', 15) +
    ' ' +
    E(mdName(title)) +
    '</span><div class="cluster">' +
    actions +
    '</div></div>' +
    (source ? '<div class="mdSource">' + E(source) + '</div>' : '') +
    (mode === 'raw' ? '<pre class="mdRaw">' + E(text) + '</pre>' : workText(text)) +
    (empty ? '<p class="mdEmpty">这里会呈现整篇文档。可以在右侧描述一个想法，或让助手先起草一版。</p>' : '') +
    (doc.auto && config.enabled
      ? '<div class="cluster">' +
        B(I('spark', 14) + ' 帮我起草', 'coach.write', 'tryReply') +
        B('先给建议', 'coach.advise', 'tryReply') +
        '</div>'
      : '') +
    (saveCmd && !doc.proposal
      ? '<div class="mdSave">' + input('文档名称', 'outputName', title, '', 'maxlength="120"') + '</div>'
      : '') +
    (tail || '') +
    '</div>'
  );
}
async function mdAction(cmd) {
  const doc = mdPreview;
  if (!doc) return;
  if (['md.edit', 'md.quote', 'md.cancel', 'md.save'].includes(cmd)) return editAction(cmd, doc);
  if (cmd === 'md.back') {
    render(true);
    return;
  }
  if (cmd === 'md.toggle') {
    const title = val('outputName');
    doc.mode = doc.mode === 'raw' ? 'read' : 'raw';
    openMarkdown(doc);
    if (title && $('#outputName')) $('#outputName').value = title;
  }
  if (cmd === 'md.export' && !doc.proposal) {
    const r = await window.yunfan.exportMarkdown({ title: val('outputName') || doc.title, text: doc.text });
    if (!r.cancelled) toast(r.error || '已导出 Markdown');
  }
}
function workAction(cmd) {
  const [action, k, pos] = cmd.split(':');
  const inProject = P && P.stage !== 7 && !!$('#say');
  const owner = inProject ? P : draft(),
    t = inProject ? currentThread() : owner;
  if (action === 'work.saved') {
    const o = owner.outputs?.[+k];
    if (o)
      openMarkdown({
        title: o.title,
        text: o.text,
        prd: o.prd,
        source:
          (o.prd ? prdLabel(o.prd) + ' · ' : '') +
          (o.review ? 'PRD 评审稿' : o.template ? '标准 PRD' : o.skill) +
          ' · ' +
          o.date,
        ref: { saved: o.id },
        tail: o.prd && inProject ? Pgo('返回 PRD 文档', 'prds', 'secondary mini') : '',
        back: true,
      });
    return;
  }
  const meta = t.turns[+k]?.[2],
    a = meta?.artifacts?.[+pos];
  if (!a) return toast('请重新打开当前结果');
  if (blockedDraft(a)) {
    return openMarkdown({
      title: '讨论记录',
      text: a.text,
      source: '还有内容没确定，仅供回看。可以请助手核对后重新起草。',
      back: true,
      proposal: true,
    });
  }
  const id = meta.id + '-' + pos;
  const savedIndex = owner.outputs?.findIndex((x) => x.id === id) ?? -1;
  if (savedIndex >= 0) return workAction('work.saved:' + savedIndex);
  const canSave = +k >= (t.contextStart || 0);
  const title =
    a.text.match(/^#\s+(.+)$/m)?.[1]?.slice(0, 120) ||
    a.title + ' · ' + (inProject ? P.name : owner.items[0].value || '建项草案');
  if (action === 'work.open') {
    openMarkdown({
      title,
      text: a.text,
      prd: a.prd,
      ref: { artifact: meta.id, index: +pos },
      source:
        a.title + ' · ' + (inProject ? (a.review ? '评审稿' : '对话草稿') : '建项草稿 · 保存后随项目创建'),
      back: true,
      saveCmd: canSave ? 'work.save:' + k + ':' + pos : '',
      label: inProject
        ? a.review
          ? '保存评审稿'
          : isPRD(a)
            ? '保存到 PRD 文档'
            : '保存到项目文档'
        : '保留到建项草案',
    });
  } else if (
    action === 'work.save' &&
    canSave &&
    mdPreview?.saveCmd === cmd &&
    mdPreview.ref?.artifact === meta.id
  ) {
    const name = val('outputName');
    if (!name) return toast('请填写文档名称');
    if (isPRD(a) && !a.prd)
      return choosePRD((key) => {
        a.prd = key;
        workAction(cmd);
      });
    if (inProject && a.prd) return savePrd(a, id, name, a.prd, meta);
    owner.outputs ??= [];
    owner.outputs.unshift({
      id,
      title: name,
      text: a.text,
      format: 'markdown',
      date: new Date().toLocaleDateString('zh-CN'),
      sources: meta.sources,
      template: a.template,
      review: a.review,
      gaps: a.gaps,
      skill: a.name,
      prd: a.prd,
    });
    if (inProject) {
      change('保存 Markdown · ' + name);
      nav(rel(a.prd ? 'prds' : 'docs'));
    } else {
      save();
      openMarkdown({
        title: name,
        text: a.text,
        ref: { saved: id },
        source: '已保留 · 建项时自动保存到项目文档',
        back: true,
      });
      $('.companion').innerHTML = intakeChat();
      positionDraft(false);
      toast('已保留在本次建项草案');
    }
  }
}
function sectionPreview() {
  const t = currentThread();
  if (!canCommit(t)) return;
  openMarkdown({
    ...Documents.chapter(P, t.key, t),
    back: true,
    source: '全文预览 · 包含本次提议，尚未写入',
    saveCmd: 'triWrite',
    label: '写入本文',
    proposal: true,
  });
}

function editKey(doc) {
  return (
    doc?.pageId ||
    (doc?.ref?.saved ? 'saved-' + doc.ref.saved : doc?.ref?.study ? 'study-' + doc.ref.study : '')
  );
}
function editOwner() {
  return P && P.stage !== 7 ? P : draft();
}
function saveTyping(text) {
  const id = editKey(mdPreview);
  if (!id) return;
  (editOwner().editing ??= {})[id] = text;
  save();
}
function editControls(doc) {
  const id = editKey(doc);
  if (doc.proposal) return '';
  const edit = id
    ? B(editOwner().editing?.[id] != null ? '继续编辑' : '编辑', 'md.edit', 'mini secondary')
    : '';
  return edit + B('讨论选中内容', 'md.quote', 'mini ghost');
}
function editorView(doc) {
  return (
    '<div class="mdReader"><div class="mdTools"><span class="cut">' +
    E(mdName(doc.title)) +
    '</span><div class="cluster">' +
    B('取消修改', 'md.cancel', 'ghost mini') +
    B('讨论选中内容', 'md.quote', 'secondary mini') +
    B('保存修改', 'md.save', 'primary mini') +
    '</div></div><textarea id="mdEditor" aria-label="编辑 Markdown 正文" spellcheck="false">' +
    E(editOwner().editing?.[editKey(doc)] ?? doc.text) +
    '</textarea><p class="dim">编辑草稿自动保留在本机。保存只更新本文，项目决定和验收记录单独维护。</p></div>'
  );
}
function editAction(cmd, doc) {
  const id = editKey(doc),
    owner = editOwner();
  if (cmd === 'md.quote') {
    const el = $('#mdEditor'),
      selection = getSelection();
    const quote = el
      ? el.value.slice(el.selectionStart, el.selectionEnd).trim()
      : $('.mdReader')?.contains(selection.anchorNode) && $('.mdReader').contains(selection.focusNode)
        ? selection.toString().trim()
        : '';
    if (!quote) return toast('先用鼠标选中正文中的一段文字，再点这里。');
    const box = $('#say') || $('#intro');
    if (!box) return;
    const prefix = '讨论《' + doc.title + '》里的这段文字：\n> ' + quote.replace(/\n/g, '\n> ') + '\n\n';
    if (prefix.length + box.value.length > 12000) return toast('选中的内容太长，请缩短一些。');
    box.value = prefix + box.value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    document.body.classList.add('chatOn');
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
    return;
  }
  if (!id || doc.proposal) return;
  if (cmd === 'md.edit') {
    doc.mode = 'edit';
    openMarkdown(doc);
    $('#mdEditor').focus();
    return;
  }
  if (cmd === 'md.save') {
    const text = $('#mdEditor').value.trim();
    if (!text) return toast('请保留文档正文。');
    if (doc.ref.saved) {
      const o = owner.outputs.find((x) => x.id === doc.ref.saved);
      (o.previous ??= []).push(o.text);
      o.text = text;
    } else if (doc.ref.study) {
      const r = owner.ev.find((x) => x[5]?.id === doc.ref.study);
      (r[5].previous ??= []).push(r[3]);
      r[3] = text;
    } else {
      const pages = (owner.pages ??= {});
      ((owner.textHistory ??= {})[id] ??= []).push(doc.text);
      pages[id] = { base: doc.base, text };
    }
    doc.text = text;
    if (owner === P) change('编辑文档 · ' + doc.title);
  }
  if (owner.editing) delete owner.editing[id];
  save();
  doc.mode = 'read';
  openMarkdown(doc);
}
document.addEventListener('mousedown', (e) => {
  if (e.target.closest('[data-do="md.quote"]')) e.preventDefault();
});
