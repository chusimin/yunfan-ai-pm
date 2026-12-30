'use strict';
function auth() {
  let choose = v === 'spaces';
  return `<div class="auth"><article>${logo}<h1>${choose ? '选择工作区' : '云帆 AI PM'}</h1><p class="muted">${choose ? '项目记忆按工作区隔离' : '使用本机账户继续工作'}</p>${scene(0)}${choose ? item(pic(0, 26), '云帆工作区', '本机项目与协作记录', 'space:0') + item(pic(1, 26), '个人项目', '独立的项目目录', 'space:1') : B('进入工作区 ' + I('arrow'), 'login', 'primary')}</article></div>`;
}
const row = (route, cls, body) =>
  `<div class="gridrow ${cls}" role="link" tabindex="0" data-do="go:${route}">${body}</div>`;
function list() {
  let ps = projects().filter(
    (p) =>
      (filter === 2 ? p.stage === 7 : p.stage !== 7 && (!filter || p.owner === 0)) &&
      p.name.toLowerCase().includes(query.toLowerCase()),
  );
  let recs = [...new Set(S.rec.concat(projects().map((p) => p.id)))];
  ps.sort((p, q) =>
    sort === 1
      ? p.name.localeCompare(q.name, 'zh')
      : recs.indexOf(p.id) - recs.indexOf(q.id),
  );
  return (
    '<div class="gridrow projects head">' +
    [
      ['text', '项目名称'],
      ['file', 'PRD'],
      ['user', '负责人'],
      ['stack', '文档'],
      ['clock', '最近更新'],
    ]
      .map(([i, t]) => '<span>' + I(i) + t + '</span>')
      .join('') +
    '<span></span></div>' +
    ps
      .map((p) =>
        row(
          prdHome(p),
          'projects',
          `<span class="flex strong">${pic(p.k)}<span class="cut">${E(p.name)}</span></span><span>${tag(...prdState(p), true)}</span><span class="flex">${peopleTags(p)}</span><span class="dim">${docsOf(p).filter((d) => d.sections.length).length} 份</span><span class="dim">${p.updated}</span>${ib('more', 'menu:' + p.id, p.name + '项目菜单', 'more')}`,
        ),
      )
      .join('') +
    (!ps.length ? '<div class="empty">没有符合条件的项目</div>' : '')
  );
}
function home() {
  if (!projects().length)
    return (
      mast('grid', '团队工作区', '项目空间', byline('还没有项目'), '', 0) +
      `<div class="docpanel"><div class="centered">${scene(1)}<h2>创建你的第一个项目</h2><p>从一个想法开始，或把已立项的产品带到这里。</p>${B(I('plus') + '新建项目', 'new', 'primary')}</div></div>`
    );
  let rec = [...new Set(S.rec.concat(live().map((p) => p.id)))]
    .map((i) => S.ps[i])
    .filter((p) => live().includes(p))
    .slice(0, 3);
  return (
    mast(
      'grid',
      '团队工作区',
      '项目空间',
      byline(live().length + ' 个进行中的项目'),
      B(I('plus') + '新建项目', 'new', 'primary'),
      0,
    ) +
    `<div class="docpanel">
 ${rec.length ? '<section class="block"><div class="flex label recentCaption">' + I('clock', 16) + '最近访问</div><div class="gallery">' + rec.map((p) => go(scene(p.k) + `<div class="cardFooter"><div class="row">${pic(p.k, 20)}<b class="cut">${E(p.name)}</b></div><div class="dim"><span class="cut">PRD ${E(prdState(p)[0])}</span></div></div>`, prdHome(p), 'projectCard')).join('') + '</div></section>' : ''}
 <section class="block">${tabs(['全部项目 <span class="count">' + live().length + '</span>', '我负责的', '已归档'], filter, ['filter:0', 'filter:1', 'filter:2'], '<div class="hstack">' + ib('search', 'toggleFind', '搜索项目') + ib('sort', 'sortMenu', '项目排序', sort ? 'blue' : '') + '</div>')}
 ${showFind ? '<div class="filter"><input type="search" id="filter" value="' + E(query) + '" placeholder="搜索项目名称"></div>' : ''}
 <div id="listing">${list()}</div></section></div>`
  );
}
function tasks() {
  let t = Number(a) || 0,
    arr = S.todo.filter((r) => live().some((p) => p.id === r[2]) && !!r[3] === !!t && (!r[4] || r[4] === 0));
  return (
    head('我的待办', '从需要你确认的地方继续。') +
    tabs(['待处理', '已完成'], t, ['go:tasks', 'go:tasks/1']) +
    (arr
      .map(
        (r) =>
          `<div class="flex">${ib(t ? 'circle' : 'todo', 'task:' + S.todo.indexOf(r), t ? '恢复待办' : '标为完成') + item(pic(S.ps[r[2]].k), r[0], S.ps[r[2]].name + ' · ' + titleOf(r[1].split('/')[0]), 'go:' + r[1])}</div>`,
      )
      .join('') || '<div class="empty">暂无' + (t ? '已完成的事项' : '待处理的事项') + '</div>')
  );
}
function overview() {
  let p = P;
  if (p.stage === 7)
    return (
      head(p.name, '', B('恢复项目', 'archive:' + pid, 'secondary')) +
      note('archive', '项目已归档', p.hist[0]?.[1] || '恢复后可继续编辑。') +
      logList()
    );
}
const approved = () => P.hist.find((h) => h[0] === '正式立项') || [];
function logList(n = 99) {
  return (
    P.log
      .slice(0, n)
      .map(
        (s, i) =>
          '<div class="item"><span class="dim">' +
          (i ? '之前' : '最近') +
          '</span><span class="grow wrap">' +
          E(s) +
          '</span></div>',
      )
      .join('') || '<p class="empty">暂无变更</p>'
  );
}
