'use strict';
const AI = `<span class="aiMark"><svg viewBox="0 0 24 24" fill="white" aria-hidden="true"><path d="M10.5 2C11.5 9 13 11 20 12c-7 1-8.5 3-9.5 10C9.5 15 8 13 1 12 8 11 9.5 9 10.5 2ZM19 1l1.1 3.9L24 6l-3.9 1.1L19 11l-1.1-3.9L14 6l3.9-1.1Z"/></svg></span>`;
const chapterNames = [
  ['问题与价值', '方案比较', '可行性与风险'],
  ['用户场景', '目标与验收', '方案与优先级', '模块详设'],
];
const fields = [
  [
    ['用户与问题', '业务目标', '首版范围'],
    ['维持现状', '轻量方案', 'AI 方案'],
    ['数据条件', '风险与应对', '停止条件'],
  ],
  [
    ['目标用户', '当前障碍', '用户任务'],
    ['用户结果', '通过标准', '验证方式'],
    ['设计方案', '取舍理由', '依赖与边界'],
    ['模块名称', '输入与规则', '异常处理', '验收用例'],
  ],
];
const questions = [
  [
    [
      '谁在什么时刻遇到了麻烦？先讲最近的一次。',
      '如果真的解决了，哪个结果应该发生变化？',
      '第一版准备覆盖什么？有哪些事先不做？',
    ],
    [
      '照现在的做法，哪里最费时间？',
      '不用 AI 的话，改哪一步就能省点事？',
      '如果增加 AI 能力，具体改善哪一步？',
    ],
    [
      '能拿什么来试一下？比如，找一份以前用过的记录。',
      '哪些失败最值得担心？准备怎么处理？',
      '出现什么情况应该停止投入？',
    ],
  ],
  [
    [
      '这次先帮哪类用户解决问题？',
      '上次处理这项任务时，具体卡在哪一步？',
      '做到哪一步，用户才算完成了任务？',
    ],
    [
      '用户最终应该能独立完成什么？',
      '怎样分辨完成和失败？我们先约定一条可以检查的标准。',
      '想找谁试用一下？比如，下周请一位同事拿旧资料试试。',
    ],
    ['能举个从开始用到拿到结果的例子吗？', '为什么这一项值得排进当前版本？', '有哪些事可以留到以后再做？'],
    [
      '先聊哪个小功能？比如，按一句话找到录音。',
      '用户输入一句话后，想看到什么？',
      '没有权限、数据缺失或操作失败时怎么办？',
      '怎么试一下就知道它做对了？',
    ],
  ],
];
function prime(p) {
  p.memory ??= [];
  if (!p.threads) {
    p.threads = {};
    p.revisions = [];
    p.focus = 'p';
    p.serial = 0;
  }
  for (let o of [p, ...p.fs]) {
    if (o.ideas) continue;
    o.ideas = o.d.map((arr) => arr.slice());
    o.d = o.d.map((arr, i) => (o.ok.includes(i) ? arr : ['', '', '']));
    if (o !== p) {
      o.ideaMods = o.mods.map((m) => m.slice());
      if (!o.ok.includes(3)) o.mods = [];
      o.ideaQuality = o.criteria;
      if (!o.ok.includes(1)) {
        o.criteria = '';
        o.ai = false;
      }
    }
  }
}
const keyOf = () =>
  v === 'design'
    ? 'f' + Number(a)
    : ['proposal', 'report', 'decision', 'resource', 'experiment'].includes(v)
      ? 'p'
      : P.focus || 'p';
const docSubject = (k) => (k === 'p' ? P : P.fs[Number(k.slice(1))]);
const isFt = (k) => Number(k !== 'p');
const docName = (k) => (k === 'p' ? '项目立项书' : docSubject(k).name);
const docUrl = (k, s = '') =>
  k === 'p' ? rel('proposal', s) : rel('design', k.slice(1) + (s !== '' ? '/' + s : ''));
const sectionName = (k, i) => chapterNames[isFt(k)][i];
const chapterKey = (k, n) => k + '_' + n;
const chapterFor = (k) => {
  let o = docSubject(k);
  return o.at ?? chapterNames[isFt(k)].findIndex((_, i) => !o.ok.includes(i));
};
const chapterIndex = (k) => Math.max(0, chapterFor(k));
const currentThread = () => P.threads[chapterKey(P.focus, chapterIndex(P.focus))];
function readValue(k, i) {
  let o = docSubject(k);
  return (i === 3 ? o.mods[0] : o.d[i])?.slice() || Array(fields[isFt(k)][i].length).fill('');
}
function prep() {
  prime(P);
  P.continueChat = true;
  const key = keyOf();
  P.focus = key;
  let f = isFt(key),
    o = docSubject(key),
    want = v === 'design' ? Number(b) : v === 'proposal' ? Number(a) : NaN;
  if (want >= 0 && want < chapterNames[f].length) o.at = want;
  if (o.at == null) o.at = chapterIndex(key);
  if (v === 'design' && +b === 4 && !o.ok.includes(o.at)) o.at = chapterIndex(key);
  repairProposal(makeThread(key, o.at));
}
function makeThread(k, n) {
  let id = chapterKey(k, n),
    o = docSubject(k),
    f = isFt(k);
  if (P.threads[id]) return P.threads[id];
  let t = (P.threads[id] = {
    key: k,
    n,
    turns: [],
    values: [],
    pending: false,
    paused: false,
    input: '',
    edit: false,
    step: 0,
  });
  if (o.ok.includes(n)) {
    t.turns.push([
      'a',
      '「' + sectionName(k, n) + '」已有确认记录。你想调整哪一项？我会保留原文，等你看过修改再写入。',
    ]);
    t.ready = true;
  } else {
    if (o.seed && n === 0) {
      t.turns.push(['u', o.seed]);
      if (!f) {
        t.values[0] = o.seed;
        t.step = 1;
      }
    }
    t.turns.push([
      'a',
      config.enabled
        ? '我们可以一起梳理「' + sectionName(k, n) + '」。我可以先给推荐方案，也可以直接起草整篇文档。'
        : questions[f][n][t.step],
    ]);
  }
  return t;
}
function tree() {
  let primary = B(logo + '<span class="cut">' + nm() + '</span>' + I('updown'), 'account', 'brand');
  let top =
    B(I('search') + '搜索<span class="key">⌘ K</span>', 'find') +
    go(I('grid') + '全部项目', 'home', v === 'home' ? 'active' : '') +
    go(
      I('todo') + '我的待办<span class="count">' + (todo().length || '') + '</span>',
      'tasks',
      v === 'tasks' ? 'active' : '',
    );
  let sub = !P || P.stage === 7 ? '' : '<div class="subnav">' + docNav() + '</div>';
  let projectsTree = [...new Set([...S.rec, ...live().map((p) => p.id)])]
    .map((id) => S.ps[id])
    .filter((x) => live().includes(x))
    .map((x) => {
      let current = x === P;
      return (
        go(
          I('folder') +
            '<span class="cut">' +
            E(x.name) +
            '</span><span class="count">' +
            (x.star ? I('star', 13) : '') +
            '</span>' +
            I(current ? 'down' : 'right', 13),
          prdHome(x),
          'proj ' + (current ? 'now' : ''),
        ) + (current ? sub : '')
      );
    })
    .join('');
  return `<aside class="side">${primary}<div class="area">${top}<div class="group">项目文件夹</div>${B(I('plus') + '新建项目', 'new', v === 'start' ? 'active' : 'addProject')}<div class="draftNav">${draftMenu()}</div>${projectsTree}</div><div class="corner">${go(I('settings') + '模型与 Skill 设置', 'settings') + B(av(0, 30) + '<span>本机账户<div class="dim">产品经理</div></span>' + I('more'), 'account', 'profile')}</div></aside>`;
}
function studio(html) {
  let inFolder = P && P.stage !== 7;
  let bar = inFolder
    ? `<div class="readbar"><div class="crumbs">${ib('panel', 'side', '展开或收起侧栏') + Pgo(pic(P.k, 17) + '<span class="cut">' + E(P.name) + '</span>', 'prd', 'projectName')}<span class="sep">/</span><span class="cut">${v === 'prd' ? E(docLabel(shownDoc())) : v === 'design' ? '功能设计' : v === 'proposal' ? '项目立项书' : titleOf(v)}</span></div>
 <div class="readActions">${(assistantViews.includes(v) ? ib('chat', 'main.solo', solo ? '打开助手' : '收起助手，只看文档') : '') + B(team(P.team), 'members', '', '项目成员') + (F ? ib('chat', 'comments', '功能讨论') : ib('star', 'star:' + pid, P.star ? '取消收藏' : '收藏项目', P.star ? 'gold' : '')) + ib('more', 'menu:' + pid, '项目菜单') + B(AI + '对话', 'triChat', 'mini chatOpen')}</div></div>`
    : `<div class="readbar"><div class="crumbs">${ib('panel', 'side', '展开或收起侧栏') + go(I('grid', 16) + nm(), 'home', 'projectName')}<span class="sep">/</span><span class="cut">${P ? '已归档' : titleOf(v)}</span></div><div class="readActions">${B(team(people.map((_, i) => i).slice(0, 4)), 'team', '', '团队成员') + ib('search', 'find', '搜索工作区') + B(AI + '对话', 'memChat', 'mini chatOpen')}</div></div>`;
  return (
    tree() +
    `<div class="studio"><main class="readpane">${bar}<div class="reader"><div class="sheet">${html}</div></div></main><aside class="companion" aria-label="项目助手">${!inFolder ? intakeChat() : assistantViews.includes(v) ? prdChat() : chatMarkup()}</aside></div>`
  );
}
function readerDoc() {
  const k = P.focus,
    f = isFt(k);
  const tail =
    '<div class="docnote cluster">' +
    B(I('history') + ' 修订记录', 'triLog', 'ghost mini') +
    B('切换讨论', 'triThreads', 'secondary mini') +
    (f
      ? B('写进 PRD', 'prd.write:' + k, 'secondary mini') +
        Pgo('版本规划', 'scope', 'secondary mini')
      : Pgo('资源规划', 'resource', 'ghost mini') +
        Pgo('一页汇报', 'report', 'ghost mini') +
        Pgo('立项决策', 'decision', 'primary mini')) +
    '</div>';
  mdPreview = {
    ...Documents.chapter(P, k),
    ref: { chapter: k },
    source: P.name + ' · ' + (f ? '功能设计' : '立项文档'),
    auto: true,
    tail,
  };
  return markdownPage(mdPreview);
}
