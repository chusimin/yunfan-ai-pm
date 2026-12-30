'use strict';
const auditLabels = {
  memory: '记忆',
  scope: '范围',
  access: '授权',
  model: '模型',
  plan: '任务',
  skill: 'Skill',
  tool: '工具',
  step: '产出',
  finish: '完成',
  blocked: '中断',
  link: '交接',
};
const auditTime = (ms) => (ms < 1000 ? Math.max(0, ms) + ' ms' : (ms / 1000).toFixed(1) + ' s');
function eventRows(trace) {
  return trace.events
    .map(
      (e) => `<li class="event-${E(e.kind)}">
 <div class="flowHeading"><small>${E(auditLabels[e.kind] || '本机')}</small><strong>${E(e.title)}</strong><time>+${auditTime(e.ms)}</time></div>
 ${e.name ? '<code>' + E(e.name) + '</code>' : ''}${e.detail ? '<div class="flowDetail">' + E(e.detail) + '</div>' : ''}</li>`,
    )
    .join('');
}
function traceBlock(trace, full = false) {
  if (!trace) return '';
  const { events, state, id } = trace;
  const running = state === 'running';
  const count = (kind) => events.filter((e) => e.kind === kind).length;
  const stateName =
    {
      running: '执行中',
      done: '已完成',
      declined: '已取消',
      cancelled: '已停止',
      timeout: '已超时',
      failed: '未完成',
    }[state] || '本机';
  const duration = auditTime(events.at(-1)?.ms || 0);
  const plan = events.find((e) => e.kind === 'plan');
  const picks = events.filter((e) => e.kind === 'skill' || e.kind === 'tool');
  const chips = picks.map((e) => '<span class="op-' + E(e.kind) + '">' + E(e.name) + '</span>').join('');
  const text = `${count('model')} 次模型请求　${count('skill')} 个 Skill　${count('tool')} 次工具调用`;
  return `<section class="flowLog ${running ? 'flowLive' : ''} ${full ? 'flowFull' : ''}" data-run="${E(id)}" data-state="${E(state)}">
 <div class="flowBar"><strong>${I('history', 15)}执行记录</strong><span>${stateName} · ${duration}</span>${full ? '' : B('完整过程' + I('right', 13), 'audit:' + id, 'flowMore')}</div>
 <div class="flowStats">${text}</div>
 ${plan ? '<div class="flowPlan">' + E(plan.title) + '</div>' : ''}
 ${chips ? '<div class="flowTags">' + chips + '</div>' : ''}
 ${running || full ? '<ol class="flowList">' + eventRows(trace) + '</ol>' : '<div class="flowEnd">' + E(events.at(-1)?.title) + '</div>'}
 </section>`;
}
function currentAuditThread() {
  if ($('#intro')) return draft();
  if (P?.threads) return currentThread();
}
function inspectRun(id) {
  const t = currentAuditThread();
  if (!t) return;
  const row = t.turns.find(([, , meta]) => meta?.trace?.id === id);
  const item = busy?.trace.id === id ? busy.trace : row?.[2]?.trace;
  if (!item) return;
  const meta = row?.[2];
  const outputs = meta?.artifacts?.length
    ? meta.artifacts
        .map(
          (a, i) =>
            '<details><summary>第 ' +
            (i + 1) +
            ' 步 · ' +
            E(a.title) +
            '</summary>' +
            workText(a.text) +
            '</details>',
        )
        .join('')
    : row?.[0] === 'a' && row?.[1]
      ? '<details><summary>本轮回复</summary>' + workText(row[1]) + '</details>'
      : '';
  const body = `<div class="flowStamp">${E(new Date(item.started).toLocaleString('zh-CN'))}　·　${E(id.slice(0, 8))}　·　时间从本轮开始计算</div><div id="auditDetail">${traceBlock(item, true)}<div class="flowResults">${outputs}</div></div>`;
  modal('本轮执行过程', body, '', '', true);
}
function updateLiveTrace() {
  if (!busy) return;
  const thread = $('.thread');
  if (!thread) return;
  const old = thread.querySelector('.flowLive');
  const list = old?.querySelector('.flowList');
  const follow = !list || list.scrollHeight - list.clientHeight - list.scrollTop < 34;
  const top = list?.scrollTop || 0;
  const atBottom = !old || thread.scrollHeight - thread.scrollTop - thread.clientHeight < 70;
  if (old) old.outerHTML = traceBlock(busy.trace);
  else thread.insertAdjacentHTML('beforeend', traceBlock(busy.trace));
  const live = thread.querySelector('.flowLive .flowList');
  if (live) live.scrollTop = follow ? live.scrollHeight : top;
  if (atBottom)
    requestAnimationFrame(() => {
      if (busy && thread.isConnected) thread.scrollTop = thread.scrollHeight;
    });
  const detail = $('#auditDetail .flowLive');
  if (detail && detail.dataset.run === busy.trace.id) detail.outerHTML = traceBlock(busy.trace, true);
}
function localTrace(label, detail) {
  return {
    trace: {
      id: crypto.randomUUID(),
      started: Date.now(),
      state: 'done',
      events: [
        { kind: 'plan', title: label, detail, ms: 0 },
        { kind: 'finish', title: '本机处理 · 未调用模型', detail: '未请求远程服务或 Agent 工具。', ms: 0 },
      ],
    },
  };
}
function auditReply(t, msg, trace) {
  t.turns.push(['a', msg, { trace }]);
}
function endLocalTrace(task, state, title) {
  const e = task.trace.events;
  e.push({
    kind: 'blocked',
    title,
    detail: '没有应用本轮结果。',
    ms: Date.now() - task.trace.started,
    seq: e.length + 1,
  });
  return { ...task.trace, state };
}
