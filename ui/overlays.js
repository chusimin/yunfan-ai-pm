'use strict';
function hide() {
  document.body.classList.remove('dialog');
  $('#modal').innerHTML = '';
  $('#pop').innerHTML = '';
  activeModal = '';
}
function modal(title, body, ok = '', cmd = '', lg = false) {
  hide();
  activeModal = cmd || title;
  $('#modal').innerHTML =
    `<div class="overlay"><div role="dialog" aria-modal="true" aria-label="${E(title)}" class="modal ${lg ? 'large' : ''}"><div class="between heading"><h2>${E(title)}</h2>${ib('close', 'close', '关闭')}</div><div class="stack">${body}</div>${ok ? '<div class="foot">' + B('取消', 'close', 'ghost') + B(ok, cmd, 'primary') + '</div>' : ''}</div></div>`;
  document.body.classList.add('dialog');
  let first = $('.modal input:not([type=radio]):not([type=checkbox]),.modal textarea');
  if (first) first.focus({ preventScroll: true });
}
function pop(el, body) {
  let rect = el.getBoundingClientRect();
  $('#pop').innerHTML = '<div class="popwrap"><div class="pop">' + body + '</div></div>';
  let pop = $('.pop');
  pop.style.left =
    Math.max(
      8,
      Math.min(innerWidth - pop.offsetWidth - 10, rect.left < 250 ? rect.left : rect.right - pop.offsetWidth),
    ) + 'px';
  pop.style.top =
    Math.max(
      6,
      rect.bottom + pop.offsetHeight + 14 > innerHeight ? rect.top - pop.offsetHeight - 4 : rect.bottom + 4,
    ) + 'px';
}
function newFeature() {
  modal(
    '新建功能',
    note(
      'flag',
      '继承项目目标',
      approved()[2] || P.d[0][1] || memoryOf('项目目标') || '立项确认后关联业务目标',
    ) +
      input('功能名称', 'fname', '', '例如，一键查看来源', 'maxlength="50"') +
      ta('用户场景或原始想法', 'fidea', '', '可以只写下一个想法，稍后逐步补充。'),
    '开始设计',
    'createF',
  );
}
function assign() {
  modal(
    v === 'research' ? '调研任务' : '指派待办',
    input(
      '需要补充什么',
      'taskname',
      v === 'research'
        ? (studyTypes[a - 1] || '调研') + ' · '
        : v === 'design'
          ? F.name + ' · ' + fSteps[currentThread().n]
          : pSteps[currentThread().n],
    ) +
      '<label>负责人' +
      sel('worker', people, 0) +
      '</label>' +
      input('完成节点', 'deadline', '下次评审前') +
      '<p class="dim">原型仅记录分工，不会通知同事。</p>',
    '保存待办',
    'createTask',
  );
}
function teamDialog(isProject) {
  let selTeam = isProject ? P.team : people.map((_, i) => i);
  modal(
    isProject ? '项目成员' : '团队成员',
    '<p class="dim">' +
      (isProject
        ? '勾选可协作的成员。仅记录本地分工，不会发送邀请。'
        : '本地成员名册 · 用于负责人和任务分配') +
      '</p><div>' +
      people
        .map(
          (name, i) =>
            `<label class="item">${av(i, 31)}<span class="grow">${name}${i === 0 ? '（我）' : ''}<span class="dim">${roles[i]}</span></span>${isProject ? '<input type="checkbox" name="members" value="' + i + '" ' + (selTeam.includes(i) ? 'checked' : '') + ' ' + (i === P.owner || i === 0 ? 'disabled' : '') + '>' : ''}</label>`,
        )
        .join('') +
      '</div>' +
      (isProject ? '' : B(I('plus') + '添加成员', 'prefsMember', 'secondary')),
    isProject ? '确认成员' : '',
    isProject ? 'saveMembers' : '',
  );
}
function editorEv(edit) {
  let e = edit ? P.ev[a] : [Math.max(0, (+a || 0) - 1), '', '', '', '问题与价值'],
    refs = ['问题与价值', '方案比较', '可行性', '目标与验收', ...P.fs.map((f) => f.name)];
  modal(
    edit ? '编辑记录' : '新增调研记录',
    '<label>材料类型' +
      sel('kind', studyTypes, e[0]) +
      '</label>' +
      input('标题', 'evname', e[1], '记录名称') +
      input('来源与时间', 'src', e[2], '访谈、链接或报告出处') +
      ta('原话、数据或观察', 'ob', e[3], '保留反例，区分事实和判断。') +
      '<label>关联问题或功能' +
      sel('which', refs, Math.max(0, refs.indexOf(e[4]))) +
      '</label>',
    '保存记录',
    'saveEv:' + Number(edit),
  );
}
function searchResults(q = '') {
  let res = live().flatMap((p) => [
    [p.name, 'PRD', prdHome(p), p.k],
    ...docsOf(p)
      .slice(1)
      .map((d) => [d.title, p.name + ' · 文档', 'prd/' + p.id + '/' + d.id, p.k]),
    ...p.fs.map((f, i) => [f.name, p.name + ' · 功能设计', 'design/' + p.id + '/' + i + '/0', p.k]),
    ...p.ev.map((x, i) => [x[1], p.name + ' · ' + studyTypes[x[0]], 'evidence/' + p.id + '/' + i, p.k]),
  ]);
  return (
    res
      .filter(([t, d]) => (t + d).toLowerCase().includes(q.toLowerCase()))
      .map(([t, d, url, k]) => item(pic(k), t, d, 'go:' + url))
      .join('') || '<p class="empty">没有找到匹配内容</p>'
  );
}
function find() {
  modal(
    '搜索工作区',
    '<input id="lookup" type="search" placeholder="搜索项目、文档和资料…" aria-label="搜索工作区"><div id="hits" class="lookup">' +
      searchResults() +
      '</div>',
  );
}
function currentPlan() {
  return S.out ? 'login' : 'home';
}
function nav(url) {
  if (url === 'settings' && v !== 'settings') returning = hash || 'home';
  if (busy) cancelRun();
  $('#toast').style.display = 'none';
  hide();
  draftAI = null;
  extraQ = false;
  save();
  if (url === hash) render();
  else location.hash = url;
}
function again() {
  hide();
  save();
  render(true);
}
function render(preserve = false) {
  const prev = window.scrollY;
  hash = location.hash.slice(1) || currentPlan();
  [v, pid, a, b] = hash.split('/');
  mdPreview = null;
  if (v === 'start' && !S.out && pid && switchDraft(pid) === false) {
    v = 'home';
    hash = 'home';
    history.replaceState(null, '', '#home');
  }
  if (v === 'settings' && !S.out) {
    renderSettings();
    return;
  }
  if (S.out && !['signedout', 'login', 'spaces'].includes(v)) {
    v = 'login';
    pid = undefined;
  }
  if (v === 'tasks') {
    a = pid;
    pid = undefined;
  }
  if (['home', 'start', 'login', 'spaces', 'signedout'].includes(v)) pid = undefined;
  P = S.ps[pid];
  F = v === 'design' ? P?.fs[a] : null;
  if (P?.stage === 7 && v !== 'overview') {
    v = 'overview';
  }
  if (P && (P.ws || 0) !== S.ws) {
    v = 'home';
    P = null;
  }
  if (P && P.stage !== 7) {
    if (resumeOnce) {
      P.last = resumeOnce;
      resumeOnce = null;
    } else if (!['prd', 'overview', 'evidence', 'document', 'history', 'memory'].includes(v)) P.last = hash;
    S.rec = [P.id, ...S.rec.filter((i) => i !== P.id)].slice(0, 12);
  }
  const views = {
    home,
    start: draftPage,
    memory: memoryPage,
    tasks,
    overview: P?.stage === 7 ? overview : projectHome,
    prd: prdPage,
    proposal: readerDoc,
    resource,
    report,
    decision,
    experiment,
    features,
    prds,
    scope,
    design: readerDoc,
    review,
    tests,
    outcome,
    history: historyView,
    research,
    evidence,
    docs,
    document: documentView,
  };
  if (
    !['home', 'start', 'tasks', 'login', 'spaces', 'signedout'].includes(v) &&
    (!P || !views[v] || (v === 'design' && !F) || (v === 'evidence' && !P.ev[a]))
  ) {
    v = 'home';
    P = null;
  }
  document.body.classList.remove('drawer');
  document.body.classList.toggle('closed', collapsed && !mobile());
  const reading = !!P && P.stage !== 7;
  const entering = ['login', 'spaces', 'signedout'].includes(v);
  document.body.classList.toggle('reading', !entering);
  document.body.classList.toggle('chatOn', v === 'start');
  document.body.classList.toggle('solo', solo && reading && assistantViews.includes(v));
  document.body.classList.toggle('freshStart', freshStart());
  if (v !== 'prd') markAt = -1;
  if (reading) prep();
  $('#app').innerHTML = entering ? auth() : studio((views[v] || home)());
  if (reading && assistantViews.includes(v)) prdShown();
  else if (reading) onDisplay();
  else if (!entering) positionDraft(v === 'start');
  document.title =
    (P ? P.name + ' · ' : '') +
    (['login', 'spaces', 'signedout'].includes(v) ? '工作区登录' : titleOf(v)) +
    ' · 云帆';
  if ($('.tabs .active'))
    $('.tabs').scrollLeft = Math.max(
      0,
      $('.tabs .active').offsetLeft -
        $('.tabs').offsetLeft -
        $('.tabs').clientWidth / 2 +
        $('.tabs .active').offsetWidth / 2,
    );
  refreshAgentUI();
  window.scrollTo(0, preserve ? prev : 0);
  save();
}
window.addEventListener('hashchange', () => {
  cancelRun();
  hide();
  draftAI = null;
  extraQ = false;
  render();
});
function editStatus(i) {
  let o = obj();
  if (!o.ok.includes(i)) return;
  if (o === P) invalidateDecision(P);
  o.ok = o.ok.filter((j) => j !== i);
  if (activeF()) {
    F.rev++;
    if (F.in) setLock();
  }
  const badge = $('.editor .tag');
  if (badge) badge.outerHTML = tag('草稿');
  change((activeF() ? F.name + ' · ' + fSteps[i] : pSteps[i]) + '已修改，待复核');
}
function setLock(reason = '范围或设计调整') {
  archiveChecks(P, reason);
  P.locked = false;
  P.review = '待复审';
  P.passed = null;
  P.test = [];
  if (P.stage >= 3 && P.stage <= 5) P.stage = 2;
}
function taskDone(path) {
  S.todo.forEach((r) => {
    if (r[1] === path) r[3] = true;
  });
}
function validate(o, s) {
  if (s < 3 && o.d[s].some((x) => !x.trim())) return '请补充当前步骤的内容，或先保存草稿';
  if (s === 3 && o.mods.some((m) => m.some((t) => !t.trim()))) return '请补充模块规则、异常和验收用例';
  if (activeF() && s === 1 && F.ai && !F.criteria.trim()) return '请补充模型质量标准';
  if (activeF() && s === 2 && F.days <= 0) return '请填写研发估算';
  return '';
}
