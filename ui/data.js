'use strict';
const stages = ['立项分析', '验证中', '功能设计', '待评审', '验收中', '已复盘', '待补证', '已归档'];
const studyTypes = ['用户调研', '竞品分析', '行业调研', '项目资料'];
const pSteps = ['问题与价值', '方案比较', '可行性', '资源规划', '一页汇报', '立项决策'],
  fSteps = ['用户场景', '目标与验收', '方案与优先级', '模块详设', '设计确认'];
const rolesP = ['产品', '研发', '测试', '业务'];
const blank = () => Array.from({ length: 3 }, () => ['', '', '']);
function mkF(name) {
  return {
    name,
    prio: 'P1',
    days: 1,
    in: false,
    ok: [],
    d: blank(),
    mods: [],
    ai: false,
    criteria: '',
    comments: [],
    rev: 1,
  };
}
function project(id, a, stage = 0, owner = 0, k = id) {
  return {
    id,
    k,
    name: '',
    stage,
    owner,
    team: [0],
    star: false,
    updated: '刚刚',
    d: blank(),
    ok: [],
    choice: 1,
    budget: [0, 0, 0, 0],
    supply: [0, 0, 0, 0],
    spend: '',
    time: '',
    dep: '',
    fs: [],
    ev: [],
    dec: '',
    hist: [],
    log: [],
    version: 'V1.0',
    locked: false,
    changes: [],
    test: [],
    replies: [],
    tasks: [],
    trial: '',
    usages: {},
    results: [],
    gaps: [],
    notes: '',
    last: 'overview/' + id,
  };
}
let S = boot.state || { ps: [], ws: 0, rec: [], todo: [], out: false, drafts: {}, people, roles };
let localOK = true,
  stateRev = boot.rev;
let stored = JSON.stringify(boot.state);
function save() {
  const json = JSON.stringify(S);
  if (json === stored) return;
  const reply = window.yunfan.store({ json, rev: stateRev });
  if (reply.error) {
    localOK = false;
    alert(reply.error + '。请重启以重载磁盘版本。');
    throw Error(reply.error);
  }
  stored = json;
  stateRev = reply.rev;
  localOK = true;
}
let v,
  pid,
  a,
  b,
  P,
  F,
  hash,
  mobile = () => matchMedia('(max-width:910px)').matches;
let resumeOnce = null,
  extraQ = false;
let filter = 0,
  query = '',
  showFind = false,
  sort = 0,
  timer,
  activeModal = '',
  draftAI = null,
  collapsed = false;
const B = (content, action, cl = '', title = '') =>
  `<button type="button" class="${cl}" data-do="${E(action)}" ${title ? 'title="' + E(title) + '" aria-label="' + E(title) + '"' : ''}>${content}</button>`;
const go = (t, url, c = '') => B(t, 'go:' + url, c),
  ib = (icon, cmd, t, cl = '') => B(I(icon), cmd, 'icon ' + cl, t),
  tag = (t, c = '', dot = false) => `<span class="tag ${c}">${dot ? '<i></i>' : ''}${E(t)}</span>`;
const item = (ico, t, d, cmd, tail = I('right')) =>
  B(
    ico +
      `<span class="grow"><strong>${E(t)}</strong>${d ? '<span class="dim">' + E(d) + '</span>' : ''}</span>` +
      tail,
    cmd,
    'item',
  );
const note = (icon, t, d = '', x = '') =>
  `<div class="note">${I(icon, 19)}<div class="grow wrap"><strong>${E(t)}</strong>${d ? '<p>' + E(d) + '</p>' : ''}</div>${x}</div>`;
const head = (title, desc = '', actions = '') => {
  let groupItem = navs.find((r) => r[0] === group());
  return mast(
    groupItem?.[1] || 'grid',
    P?.stage === 7
      ? '已归档'
      : P
        ? groupItem?.[2] === title
          ? '项目工作区'
          : groupItem?.[2] || '项目工作区'
        : '团队工作区',
    title,
    desc,
    actions,
  );
};
const rel = (view, sub = '') => view + '/' + pid + (sub !== '' ? '/' + sub : '');
const Pgo = (text, view, cl = '', sub = '') => go(text, rel(view, sub), cl);
const input = (label, id, value = '', ph = '', attr = '') =>
  `<label>${label}<input id="${id}" value="${E(value)}" placeholder="${E(ph)}" ${attr}></label>`;
const ta = (label, id, value = '', ph = '', attr = '') =>
  `<label>${label}<textarea id="${id}" placeholder="${E(ph)}" ${attr}>${E(value)}</textarea></label>`;
const sel = (id, arr, i, attrs = '') =>
  `<select id="${id}" ${attrs}>${arr.map((t, j) => '<option value="' + j + '" ' + (j == i ? 'selected' : '') + '>' + E(t) + '</option>').join('')}</select>`;
const val = (id) => $('#' + id)?.value.trim() || '',
  num = (id) => Number(val(id)) || 0;
function toast(t) {
  clearTimeout(timer);
  $('#toast').textContent = t;
  $('#toast').style.display = 'block';
  timer = setTimeout(() => ($('#toast').style.display = 'none'), 2800);
}
const projects = () => S.ps.filter((p) => (p.ws || 0) === S.ws);
const live = () => projects().filter((p) => p.stage !== 7);
const todo = () => S.todo.filter((t) => live().some((p) => p.id == t[2]) && !t[3] && !t[4]);
const navs = [
  ['overview', 'grid', '项目总览'],
  ['proposal', 'idea', '立项与汇报'],
  ['features', 'stack', '功能与版本'],
  ['review', 'todo', '评审与验收'],
  ['research', 'search', '调研与证据'],
  ['docs', 'file', '项目文档'],
];
const group = () =>
  ({
    resource: 'proposal',
    report: 'proposal',
    decision: 'proposal',
    experiment: 'proposal',
    prds: 'features',
    design: 'features',
    scope: 'features',
    tests: 'review',
    outcome: 'review',
    evidence: 'research',
    document: 'docs',
    history: 'docs',
  })[v] || v;
const nm = () => (S.ws ? '个人项目' : '云帆工作区');
const titleOf = (s) =>
  ({
    home: '全部项目',
    start: '新建项目',
    memory: '项目记忆',
    tasks: '我的待办',
    resource: '资源规划',
    report: '一页汇报',
    decision: '立项决策',
    experiment: '验证任务',
    prd: 'PRD',
    prds: '历史 PRD 稿',
    design: '功能设计',
    scope: '版本规划',
    tests: '验收用例',
    outcome: '效果复盘',
    evidence: '调研记录',
    document: '文档预览',
    history: '变更记录',
  })[s] ||
  navs.find((x) => x[0] === s)?.[2] ||
  '项目空间';
const lastName = (p) =>
  p.last.startsWith('design')
    ? '功能设计 · ' + (p.fs[p.last.split('/')[2]]?.name || '')
    : p.last.startsWith('proposal')
      ? '立项分析 · ' + pSteps[p.last.split('/')[2] || 0]
      : titleOf(p.last.split('/')[0]);
function tabs(labels, active, commands, extra = '') {
  return `<div class="tabbar"><div class="tabs">${labels.map((label, k) => B(label, commands[k], k == active ? 'active' : '')).join('')}</div>${extra}</div>`;
}
const foot = (x, y) => '<div class="steps">' + x + '<div class="cluster">' + y + '</div></div>';
const stepTag = (t) => tag(t, 'blue');
const peopleTags = (p) => av(p.owner, 22) + people[p.owner];
function change(msg, p = P) {
  if (p === P && p?.stage !== 7 && $('.recallBar')) $('.recallBar').outerHTML = recallBar();
  p.updated = new Date().toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
  if (msg) p.log.unshift(msg);
  save();
}
