'use strict';
document.addEventListener('input', (e) => {
  let el = e.target,
    d = el.dataset,
    k = el.id,
    t = el.value;
  if (k === 'approvedBy') {
    draft().approvedBy = t;
    save();
    return;
  }
  if (k === 'mdEditor') {
    saveTyping(el.value);
    return;
  }
  if (k === 'intro') {
    draft().input = t;
    save();
    return;
  }
  if (v === 'settings') return;
  if (k === 'filter') {
    query = t;
    $('#listing').innerHTML = list();
    return;
  }
  if (k === 'lookup') {
    $('#hits').innerHTML = searchResults(t);
    return;
  }
  if (!P || el.closest('#modal')) return;
  if (k === 'say') {
    currentThread().input = t;
    save();
    return;
  }
  if (d.revise !== undefined) {
    currentThread().editValues[d.revise] = t;
    save();
    return;
  }
  if (d.field !== undefined) {
    obj().d[step()][+d.field] = t;
    editStatus(step());
  }
  if (d.mod) {
    let [m, j] = d.mod.split('_');
    F.mods[m][j] = t;
    editStatus(3);
  }
  if (d.money) {
    let i = d.money.slice(-1);
    P[d.money.slice(0, -1)][i] = Math.max(0, +t);
    $('#total').textContent = sum(P.budget) + ' 人天';
    $('#gap').textContent = gapText();
    $('#net' + i).textContent = P.supply[i] - P.budget[i];
    editStatus(3);
  }
  if (k === 'answer') P.usages[hash] = t;
  if (
    [
      'time',
      'dep',
      'spend',
      'trial',
      'trialCost',
      'trialGoal',
      'notes',
      'testNote',
      'measure',
      'nextPlan',
    ].includes(k)
  )
    P[k] = t;
  if (k === 'notes' && P.locked) setLock();
  if (['time', 'dep', 'spend'].includes(k)) editStatus(3);
  if (k === 'criteria') {
    F.criteria = t;
    editStatus(1);
  }
  if (k === 'days') {
    F.days = Math.max(0, +t);
    editStatus(2);
  }
  save();
});
document.addEventListener('change', (e) => {
  let el = e.target,
    d = el.dataset,
    k = el.id,
    j = +el.value;
  if (d.keep !== undefined) {
    toggleMemory(+d.keep, el.checked);
    return;
  }
  if (!P || el.closest('#modal')) return;
  if (d.include !== undefined) {
    P.fs[d.include].in = el.checked;
    setLock();
    again();
  }
  if (d.priority !== undefined) {
    P.fs[d.priority].prio = 'P' + j;
    setLock();
    again();
  }
  if (d.days !== undefined) {
    P.fs[d.days].days = Math.max(0, j);
    setLock();
    again();
  }
  if (d.test !== undefined) {
    P.test[d.test] = j;
    P.passed = null;
    if ($('.recallBar')) $('.recallBar').outerHTML = recallBar();
    $('#passCount').textContent = '已通过 ' + P.test.filter((v) => v === 1).length + ' / ' + cases().length;
  }
  if (k === 'priority' || k === 'prio') {
    F.prio = 'P' + j;
    editStatus(2);
  }
  if (k === 'ai') {
    F.ai = el.checked;
    editStatus(1);
    again();
  }
  if (k === 'choice') {
    P.choice = j;
    editStatus(1);
  }
  if (k === 'decision')
    $('#meaning').textContent = [
      '批准项目范围和资源，进入功能设计。',
      '仅允许验证假设，不承诺正式开发。',
      '明确缺失证据和复审条件。',
      '保留终止原因，项目移入归档。',
    ][j];
  if (k === 'effect') P.effect = j;
  save();
});
document.addEventListener('click', (e) => {
  let el = e.target.closest('[data-do]');
  if (e.target.classList.contains('popwrap')) {
    $('#pop').innerHTML = '';
    return;
  }
  if (e.target.classList.contains('overlay')) {
    hide();
    return;
  }
  if (mobile() && document.body.classList.contains('drawer') && !e.target.closest('.side,.pop,.modal')) {
    document.body.classList.remove('drawer');
    return;
  }
  if (el) {
    if (el.closest('.side') && !el.classList.contains('brand') && el.dataset.do !== 'account')
      document.body.classList.remove('drawer');
    if (el.closest('.pop')) $('#pop').innerHTML = '';
    act(el.dataset.do, el);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'intro' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    speak(e.target.value);
    return;
  }
  if (e.key === 'Enter' && e.target.id === 'say' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    sendTurn(e.target.value);
    return;
  }
  if (e.key === 'Escape') {
    if ($('#pop').innerHTML) $('#pop').innerHTML = '';
    else {
      hide();
      document.body.classList.remove('drawer');
    }
  }
  if (e.key === 'Enter' && e.target.getAttribute('role') === 'link') e.target.click();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !S.out) {
    e.preventDefault();
    find();
  }
});
render();
