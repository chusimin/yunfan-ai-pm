'use strict';
let busy = null;
function agentBadge() {
  const name = config.enabled
    ? (config.autoSkills !== false
        ? '自动 · '
        : P && Object.hasOwn(config.pages, v)
          ? config.catalog[config.pages[v]].description + ' · '
          : '') + config.model
    : '本地引导 · 配置模型';
  return B(E(name), 'go:settings', 'agentBadge', name);
}
function refreshAgentUI() {
  const bar = $('.chatbar .hstack');
  if (bar) {
    const recent = busy?.trace || currentAuditThread()?.turns.findLast((x) => x[2]?.trace)?.[2].trace;
    if (recent && !bar.querySelector('.flowLatest'))
      bar.insertAdjacentHTML(
        'afterbegin',
        B('执行记录', 'audit:' + recent.id, 'flowLatest', '查看最近一轮执行过程'),
      );
  }
  $('.agentProgress')?.remove();
  const box = $('#intro') || $('#say');
  if (box) box.disabled = !!busy;
  if (!busy) {
    $('.thread .flowLive')?.remove();
    return;
  }
  updateLiveTrace();
  $('.chatfoot')?.insertAdjacentHTML(
    'afterbegin',
    '<div class="agentProgress" role="status"><span>' +
      E(busy.label) +
      '</span>' +
      B('停止', 'stopRun', 'ghost') +
      '</div>',
  );
}
window.yunfan.progress(({ id, event }) => {
  if (!busy || busy.trace.id !== id || event.seq <= busy.trace.events.length) return;
  busy.trace.events.push(event);
  busy.label = event.title;
  refreshAgentUI();
});
function cancelRun() {
  if (!busy) return;
  window.yunfan.cancel();
  const { t, s } = busy;
  const trace = endLocalTrace(busy, 'cancelled', '已停止');
  if ($('#auditDetail')) hide();
  busy = null;
  t.input = s;
  auditReply(t, '已停止，未修改草案。', trace);
  save();
  if (currentAuditThread() === t) {
    if ($('#intro')) showDraft(false);
    else redrawChat();
  } else refreshAgentUI();
  const box = $('#intro') || $('#say');
  if (box) box.value = s;
}
async function agentSend(s, intake, prd) {
  if (busy || studyJob) return;
  if (prdRun) return toast('PRD 还在写，稍等或先停止。');
  if (!intake && (prd || inferPRD(s, false, pendingPRD(currentThread())) !== undefined)) return toMain(s);
  if (s.length > 12000) {
    if (intake) draft().input = s;
    return toast('单条消息请控制在 12000 字以内');
  }
  if (!prd) {
    const conversation = intake ? draft() : currentThread();
    const previous = conversation.turns.at(-1)?.[2];
    prd = inferPRD(s, intake, pendingPRD(conversation));
    if (prd === null && !/换|另一个|其它|其他/.test(s) && /这份|这一份|刚才|上面|继续|刚刚/.test(s))
      prd = previous?.artifacts?.at(-1)?.prd || null;
    if (prd === null)
      return choosePRD((k) => agentSend(($('#say') || $('#intro'))?.value.trim() || s, intake, k), s);
  }
  if (prd && mdPreview?.mode === 'edit') return toast('先保存中栏的修改，我才能核对最新内容。');
  const documentRef = mdPreview?.ref;
  if (intake && v !== 'start') {
    history.pushState(null, '', '#start/' + draft().draftId);
    render();
  }
  const t = intake ? draft() : currentThread();
  t.input = '';
  t.turns.push(['u', s]);
  const task = (busy = {
    t,
    s,
    label: '正在准备上下文…',
    trace: { id: crypto.randomUUID(), events: [], state: 'running', started: Date.now() },
  });
  if (intake) showDraft(false);
  else redrawChat();
  const target = {
    document: documentRef,
    prd,
    draftId: intake ? t.draftId : null,
    runId: task.trace.id,
    intake,
    id: P?.id,
    key: t.key,
    n: t.n,
    view: v,
    rev: stateRev,
  };
  const r = await window.yunfan.agent(target).catch(() => ({ error: '无法连接本机 Agent' }));
  if (task !== busy) return;
  const inspecting = $('#auditDetail .flowLive')?.dataset.run === task.trace.id;
  busy = null;
  if (inspecting) hide();
  const trace = r.trace || endLocalTrace(task, 'failed', '本机请求失败');
  if (
    target.rev !== stateRev ||
    target.view !== v ||
    (intake && t !== draft()) ||
    (!intake && (!P || P.id !== target.id || currentThread() !== t))
  ) {
    const stale = endLocalTrace(task, 'failed', '已丢弃过期结果');
    if (currentAuditThread() === t) {
      auditReply(t, '本轮上下文已变化，未应用结果。', stale);
      if (intake) showDraft(false);
      else redrawChat();
    } else refreshAgentUI();
    return toast('已忽略旧会话的回复');
  }
  if (r.scopeRequired) {
    if (!intake && !stopPRD(s)) {
      t.turns.pop();
      return toMain(s);
    }
    if (stopPRD(s)) {
      auditReply(t, '已停止起草 PRD，没有改动文档。', trace);
      if (intake) showDraft(false);
      else redrawChat();
      return;
    }
    if (!intake && !prd && !P.fs.length && !/其他版本|新版本|功能/.test(s)) {
      t.turns.pop();
      return agentSend(s, false, versionKey());
    }
    auditReply(t, '先选择一个功能或版本，我会围绕它写这份 PRD。', trace);
    t.input = s;
    if (intake) showDraft(false);
    else redrawChat();
    return choosePRD((k) => agentSend(s, intake, k));
  }
  if (r.declined) {
    t.turns.pop();
    t.turns.push(['notice', '已取消本轮操作。', { trace }]);
    t.input = s;
    toast('已取消发送，输入保留在本机');
  } else if (r.error) {
    t.input = s;
    auditReply(
      t,
      r.error + (r.connectionTimeout ? '。请检查网络后重试。' : '。消息已保留，可重新发送。'),
      trace,
    );
    if (r.connectionTimeout) t.turns.at(-1)[2].connection = { prd, view: hash };
  } else {
    if (r.artifacts?.length && !r.artifacts.at(-1).needs) {
      if (prd) {
        const last = r.artifacts.at(-1);
        last.prd = prd;
        if (!last.template) last.title = prdLabel(prd) + ' PRD';
      }
      const meta = {
        id: crypto.randomUUID(),
        skill: r.skill,
        sources: r.sources,
        steps: r.steps,
        artifacts: r.artifacts,
        trace,
      };
      t.turns.push(['a', r.reply, meta]);
      t.lastWork = { skill: r.skill, text: r.reply };
    } else {
      auditReply(t, r.reply, trace);
      if (r.resumePrd && prd)
        Object.assign(t.turns.at(-1)[2], { resumePrd: prd, resumeView: hash, retryPrd: r.retryPrd });
    }
    if (r.mode === 'page' && !r.artifacts?.length) {
      t.receipt = { skill: r.skill, sources: r.sources, steps: r.steps };
      t.lastWork = null;
    }
    if (!intake && !prd) rememberLast(t);
    const changed = r.values.some((x) => x.trim());
    if (intake && changed) {
      r.values.forEach((x, i) => put(t, i, x));
      t.ask = null;
      t.review = false;
      if (pendingIndex(t) < 0) {
        reviewProject(t);
        if (inspecting) inspectRun(trace.id);
        return;
      }
    } else if (!intake && (changed || r.unresolved?.some(Boolean) || r.taskOptions?.length)) {
      const original = t.add ? [] : readValue(t.key, t.n);
      t.values = fields[isFt(t.key)][t.n].map((_, i) =>
        r.unresolved?.[i] ? '' : r.values[i]?.trim() || t.values[i] || original[i] || '',
      );
      if (r.taskOptions?.length && isFt(t.key) && t.n === 0) {
        t.taskOptions = r.taskOptions;
        if (!t.values[2] || r.taskOptions.includes(t.values[2])) t.values[2] = '';
      }
      startCard(t);
    }
  }
  if (mdPreview?.proposal && mdPreview.saveCmd) {
    mdPreview = null;
    render(true);
  }
  if (intake) showDraft(!t.review);
  else redrawChat();
  if (prd && r.artifacts?.at(-1)?.template && mdPreview?.mode !== 'edit')
    workAction('work.open:' + (t.turns.length - 1) + ':' + (r.artifacts.length - 1));
  // Keep the new result and its execution summary together above older pending proposals.
  const log = $$('.thread .flowLog').find((x) => x.dataset.run === trace.id);
  if (
    !t.collecting &&
    !t.pending &&
    !r.artifacts?.length &&
    !Advisor.options(r.reply || '').length &&
    log &&
    log.getBoundingClientRect().top < $('.thread').getBoundingClientRect().top
  ) {
    $('.thread').scrollTop += log.getBoundingClientRect().top - $('.thread').getBoundingClientRect().top - 10;
  }
  if (inspecting) inspectRun(trace.id);
}

function workCard(meta, index) {
  const last = meta.artifacts.at(-1);
  const pos = meta.artifacts.length - 1;
  const owner = P && P.stage !== 7 ? P : draft();
  const stored = owner.outputs?.some((x) => x.id === meta.id + '-' + pos);
  const label = stored ? '已保存' : blockedDraft(last) ? '待补充' : last.review ? '评审稿' : '正文草稿';
  const summary = last.template
    ? workText(
        '**已核对项目和范围** · 13 章\n\n' +
          (last.text.split('### 1.1 背景\n\n')[1]?.split('\n\n')[0] || '').slice(0, 110) +
          (last.review ? '\n\n可以先评审需求和验收标准。标“—”的细节稍后再补。' : '') +
          (stored ? '' : '\n\n' + (P ? '要保存到「历史 PRD 稿」吗？' : '要保留到建项草案吗？')),
      )
    : workText(last.text.slice(0, 340) + (last.text.length > 340 ? '…' : ''));
  const saveButton =
    last.template &&
    !stored &&
    !blockedDraft(last) &&
    index >= ((P ? currentThread() : owner).contextStart || 0)
      ? B(
          P ? (last.review ? '保存评审稿' : '保存到 PRD 文档') : '保留到建项草案',
          'prd.direct:' + index + ':' + pos,
          'primary',
        )
      : '';
  const advice = last.advice
    ? '<aside class="asideAdvice"><strong>助手建议 · 未写入文档</strong>' +
      (choiceMarkup(last.advice, index) || workText(last.advice)) +
      '</aside>'
    : '';
  return `<section class="proposalCard outputCard"><div class="cardtop"><b>${E(last.title)}</b>${tag(label, stored ? 'green' : 'blue')}</div><div class="cardbody">${summary}${last.gaps?.length ? '<details class="dim"><summary>稍后可补充</summary>' + E(last.gaps.join('、')) + '</details>' : ''}</div>
 <div class="cardfoot">${meta.artifacts.map((x, i) => B(i === meta.artifacts.length - 1 ? (stored ? '打开文档' : '预览文档') : '预览第 ' + (i + 1) + ' 步', 'work.open:' + index + ':' + i, i === meta.artifacts.length - 1 ? 'secondary' : 'ghost')).join('')}${saveButton}</div></section>${advice}
 <div class="dim runreceipt" ${meta.trace ? 'hidden' : ''}>${E(meta.skill)} · ${meta.steps} 次模型调用${meta.sources?.length ? '<br>' + E(meta.sources.join('、')) : ''}</div>`;
}
