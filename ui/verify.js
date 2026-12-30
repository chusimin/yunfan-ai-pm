'use strict';
const poolTabs = (k) =>
  tabs(['功能池', '版本规划', '历史 PRD 稿'], k, [
    'go:' + rel('features'),
    'go:' + rel('scope'),
    'go:' + rel('prds'),
  ]);
const pick = () => P.fs.filter((f) => f.in);
const effort = () => scopeCost(P).total;
const cap = () => (P.dec === '正式立项' ? approved()[3] : 0);
const fLink = (f, i) => rel('design', i + '/' + [0, 1, 2, 3, 4].find((n) => !f.ok.includes(n)));
function features() {
  return (
    head(
      '功能与版本',
      E(approved()[2] || P.d[0][1] || '项目目标待确认'),
      B(I('plus') + '新建功能', 'newf', 'primary'),
    ) +
    poolTabs(0) +
    '<div class="gridrow feats head"><span>功能名称</span><span>优先级</span><span>设计进度</span><span>人天</span><span>版本</span></div>' +
    P.fs
      .map((f, i) =>
        row(
          fLink(f, i),
          'feats',
          `<span class="flex strong">${I('file')}<span class="cut">${E(f.name)}</span></span>${tag(f.prio, ['orange', 'blue', ''][f.prio[1]])}<span>${f.ok.length === 4 ? tag('已确认', 'green') : tag('已确认 ' + f.ok.length + '/4')}</span><span>${f.days}</span><span class="dim">${f.in ? P.version : '候选'}</span>${I('right', 15)}`,
        ),
      )
      .join('') +
    B(I('plus') + '新建功能', 'newf', 'addRow') +
    `<div class="block">${note('stack', P.version + ' · ' + pick().length + ' 项已选功能', effort() + ' / ' + cap() + ' 研发人天' + (P.dec !== '正式立项' ? ' · 仅供探索' : ' '), Pgo('规划版本', 'scope', 'secondary mini'))}</div>`
  );
}
function scope() {
  let days = effort(),
    max = cap();
  return (
    head(
      '版本规划',
      P.version + ' · ' + (P.locked ? '已确认范围' : '调整范围后核对研发投入。'),
      Pgo('资源规划', 'resource', 'secondary mini'),
    ) +
    poolTabs(1) +
    priorityPanel() +
    `<div class="block"><div class="between"><h3>研发容量</h3><b class="${days > max ? 'danger' : ''}">${days} / ${max} 人天</b></div><div class="progress"><i style="width:${Math.min(100, (days / (max || 1)) * 100)}%;${days > max ? 'background:#c46751' : ''}"></i></div>
 <p class="lead">${days > max ? '已超出 ' + (days - max) + ' 人天，请缩小范围或重新申请额度。' : '剩余 ' + (max - days) + ' 人天。已批准的额度随立项决定更新。'}</p></div>
 <div class="tbl block"><table><thead><tr><th>本期</th><th>功能与取舍理由</th><th>优先级</th><th>独占人天</th></tr></thead><tbody>${P.fs.map((f, i) => `<tr><td><input type="checkbox" aria-label="纳入${E(f.name)}" data-include="${i}" ${f.in ? 'checked' : ''}></td><td>${go(E(f.name), fLink(f, i), 'link wrap')}<div class="dim wrap">${E(f.d[2][1] || '取舍理由待填写')}</div></td><td>${sel('priority' + i, ['P0', 'P1', 'P2'], f.prio[1], 'aria-label="优先级" data-priority="' + i + '"')}</td><td><input type="number" min="0" step=".5" aria-label="研发人天" data-days="${i}" value="${f.days}"></td></tr>`).join('')}</tbody></table></div>
 ${P.fs.length ? '' : B(I('plus') + '新建功能', 'newf', 'addRow')}
 <div class="block"><div class="between"><h3>共享工作 · 本期 ${scopeCost(P).shared} 人天</h3>${P.fs.length ? B('添加共享工作', 'sharedNew', 'secondary mini') : ''}</div>
 <p class="dim">关联任一入选功能时计入一次。功能自身的估算只填独占人天。</p>
 ${(P.shared || []).map((x, i) => '<div class="item"><span class="grow wrap">' + E(x.name) + ' · ' + x.days + ' 人天<div class="dim">' + E(x.features.map((j) => P.fs[j].name).join('、')) + '</div></span>' + B('移除', 'sharedRemove:' + i, 'ghost') + '</div>').join('')}</div>
 <div class="block">${ta('版本取舍说明', 'notes', P.notes, '哪些需求延后，为什么？')}</div>${foot(Pgo('返回功能池', 'features', 'ghost'), B('确认范围，发起评审', 'lock', 'primary'))}`
  );
}
const revTabs = (i) =>
  tabs(
    ['设计评审', '验收用例', '效果复盘'],
    i,
    ['review', 'tests', 'outcome'].map((x) => 'go:' + rel(x)),
  );
const inc = (f) => P.fs.indexOf(f);
function review() {
  let fs = pick(),
    missing = fs.filter((f) => f.ok.length < 4);
  return (
    head(
      '评审与验收',
      P.version + ' · ' + (P.review || '协作评审'),
      Pgo(I('file') + ' 查看 PRD', 'prd', 'secondary mini'),
    ) +
    revTabs(0) +
    `<div class="paper">${note('stack', fs.length + ' 项功能 · ' + effort() + ' 研发人天', P.notes || '检查范围、设计完整性和验证标准。', Pgo('查看范围', 'scope', 'mini secondary'))}
 <h3>评审内容</h3>${fs.map((f) => item(I('file'), f.name, f.prio + ' · ' + f.days + ' 人天', 'go:' + fLink(f, inc(f)), f.ok.length === 4 ? tag('已确认', 'green') : tag('待完善', 'orange'))).join('') || '<p class="dim">尚未选择功能</p>'}
 <div class="between"><h3>评审意见</h3>${B(I('plus') + '添加意见', 'opinion', 'ghost mini')}</div>
 ${P.replies.map(([t, owner, solved, blocking], i) => `<div class="item">${av(owner)}<span class="grow">${E(t)}<span class="dim">${people[owner]} · ${blocking ? '阻塞意见' : '建议'}</span></span>${solved ? tag('已处理', 'green') : B('标为解决', 'resolve:' + i, 'secondary mini')}</div>`).join('') || '<p class="dim">暂无评审意见</p>'}
 ${!P.locked || missing.length ? '<p class="lead">请先确认选中功能的设计与版本范围。</p>' : ''}
 ${foot(B('退回修改', 'reject', 'secondary'), B('通过评审，进入验收', 'passReview', 'primary'))}</div>`
  );
}
function cases() {
  return Recall.cases(P);
}
function tests() {
  let ts = cases(),
    n = ts.filter((_, i) => P.test[i] === 1).length;
  return (
    head('验收用例', P.version + ' · 模块行为和模型质量分开验证。', printBtn()) +
    revTabs(1) +
    `<div class="paper"><div class="between"><h3 style="margin:0">必过项</h3><span id="passCount">已通过 ${n} / ${ts.length}</span></div>
 ${ts.map(([t, d, j], i) => `<div class="item"><div class="grow"><b>T${i + 1}　${E(t)}</b><div class="dim">${E(d || '标准待补充')}</div>${Pgo('关联设计', 'design', 'link mini', j + '/3')}</div><div style="width:100px">${sel('tc' + i, ['待验证', '通过', '未通过'], P.test[i] || 0, 'data-test="' + i + '" aria-label="第' + (i + 1) + '项结果"')}</div></div>`).join('') || '<p class="empty">本期还没有验收用例，请先选择功能。</p>'}
 <div style="margin-top:22px">${ta('验收记录与失败证据', 'testNote', P.testNote || '', '填写批次、样本或复测结论…')}</div>
 ${foot(Pgo('返回评审', 'review', 'ghost'), B('记录结果并复盘', 'testOK', 'primary'))}</div>`
  );
}
function outcome() {
  let last = P.results[0];
  return (
    head('效果复盘', '交付结果与业务效果分别记录。') +
    revTabs(2) +
    `<div class="paper stack">${note('flag', '项目目标', approved()[2] || P.d[0][1] || '待补充')}
 ${last ? note('history', '上次复盘 · ' + last[0], last[1] + ' · ' + last[2]) : ''}
 <dl class="props"><dt>交付验收</dt><dd>${P.passed ? '通过' : P.passed === false ? '未通过' : '待验证'}</dd></dl>
 ${ta('实际结果与观察窗口', 'measure', P.measure || '', '记录对照结果、实际结果和样本范围。')}
 <label>业务效果${sel('effect', ['待观察', '达到目标', '未达目标'], P.effect || 0)}</label>
 ${ta('下一步与责任人', 'nextPlan', P.nextPlan || '', '说明下一步需要改进什么、由谁跟进。')}
 ${foot(Pgo('查看用例', 'tests', 'ghost'), B('记录复盘', 'finishOutcome', 'primary'))}</div>`
  );
}
function historyView() {
  return (
    head('变更记录', '保留决定时采用的目标与资源。') +
    docTabs(1) +
    '<div class="paper"><h3>决策历史</h3>' +
    P.hist
      .map(
        ([d, r, g, c, sc, n]) =>
          '<details><summary>' +
          E(d) +
          ' · ' +
          E(n) +
          '</summary><p>' +
          E([r, g, sc, '研发 ' + c + ' 人天'].join('\n')) +
          '</p></details>',
      )
      .join('') +
    '<h3>冻结快照</h3>' +
    (P.snapshots || [])
      .map(
        (s) =>
          '<details><summary>' +
          E(s.version + ' · ' + new Date(s.at).toLocaleString()) +
          '</summary><p>' +
          E('研发 ' + s.days + ' 人天 · ' + s.features.map((f) => f.name + ' 修订 ' + f.rev).join('、')) +
          '</p>' +
          s.features.map((f) => '<h3>' + E(f.name) + '</h3>' + spec(f)).join('') +
          '</details>',
      )
      .join('') +
    '<h3>协作动态</h3>' +
    logList() +
    '</div>'
  );
}
function research() {
  let n = Number(a) || 0;
  return (
    head(
      '调研与证据',
      '从证据回到具体的立项问题或功能设计。',
      B(I('plus') + '新增记录', 'addEv', 'primary'),
    ) +
    researchBox() +
    tabs(
      ['全部', ...studyTypes],
      n,
      [0, 1, 2, 3, 4].map((i) => 'go:' + rel('research', i)),
    ) +
    `<div class="paper">${n ? note('search', studyTypes[n - 1], ['保留访谈原话、情境与反例。', '比较同一用户任务下不同产品的路径与限制。', '注明数据出处、统计口径和适用范围。', '收录已有评审材料与验证记录。'][n - 1]) : ''}${P.ev.map(([k, t, s, d, ref], i) => (n === 0 || n === k + 1 ? item(I('book'), t, studyTypes[k] + ' · ' + s + ' · ' + ref, 'go:' + rel('evidence', i)) : '')).join('') || '<p class="empty">还没有对应记录</p>'}${B(I('plus') + '创建调研任务', 'assign', 'addRow')}</div>`
  );
}
function evidence() {
  if (P.ev[a]?.[5]?.id) return researchDocument(P.ev[a]);
  let [k, t, s, d, r] = P.ev[a];
  let related = P.fs.findIndex((f) => f.name === r);
  let direct =
    related >= 0
      ? rel('design', related + '/0')
      : r === '目标与验收' && P.fs.length
        ? rel('design', '0/1')
        : rel('features');
  return (
    head(t, studyTypes[k] + ' · ' + E(s), B(I('edit') + '编辑', 'editEv', 'secondary mini')) +
    '<div class="paper"><h3>原始记录与发现</h3><p>' +
    E(d) +
    '</p><h3>关联判断</h3>' +
    item(
      I('file'),
      r,
      '回到工作区查看',
      'go:' +
        (r === '问题与价值'
          ? rel('proposal', 0)
          : r === '方案比较'
            ? rel('proposal', 1)
            : r === '可行性'
              ? rel('proposal', 2)
              : direct),
    ) +
    foot(Pgo('全部资料', 'research', 'ghost'), B('返回上页', 'back', 'secondary')) +
    '</div>'
  );
}
const docTabs = (k) => tabs(['项目文档', '变更记录'], k, ['go:' + rel('docs'), 'go:' + rel('history')]);
const docTitles = Documents.titles;
function docs() {
  return (
    head('项目文档', '基于项目内的当前内容整理。') +
    docTabs(0) +
    item(I('file'), 'PRD 正文', prdState(P)[0], 'go:' + rel('prd')) +
    item(I('stack'), '历史 PRD 稿', '以前分功能、分版本写的稿子', 'go:' + rel('prds')) +
    item(I('file'), '项目立项书.md', P.name, 'go:' + rel('proposal')) +
    P.fs
      .map((f, i) => item(I('file'), mdName(f.name + ' · 功能设计'), f.prio, 'go:' + rel('design', i)))
      .join('') +
    (P.outputs || [])
      .map((o, i) =>
        isPRD(o) ? '' : item(I('file'), mdName(o.title), o.date + ' · ' + o.skill, 'work.saved:' + i),
      )
      .join('') +
    docTitles
      .map((t, i) =>
        i === 1
          ? ''
          : item(
              I('file'),
              mdName(t),
              [
                '问题、方案、资源与风险',
                '本期功能、设计规则与验收标准',
                '模块用例与 AI 质量要求',
                '试点结果与后续行动',
              ][i],
              'go:' + rel('document', i),
            ),
      )
      .join('')
  );
}
function documentView() {
  const n = Number(a);
  if (!docTitles[n]) return docs();
  if (n === 1) {
    const o = P.outputs?.[savedPrd(versionKey())];
    if (!o) return prds();
    mdPreview = {
      title: o.title,
      text: o.text,
      prd: o.prd,
      source: prdLabel(o.prd),
      ref: { saved: o.id },
      tail: Pgo('全部 PRD', 'prds', 'secondary'),
    };
    return markdownPage(mdPreview);
  }
  mdPreview = {
    ...Documents.projectDoc(P, n, cases()),
    ref: { report: n },
    prd: n === 1 ? versionKey() : undefined,
    source: P.version + ' · ' + (P.locked ? '已锁定范围' : '草稿'),
    tail: foot(
      Pgo('全部文档', 'docs', 'ghost'),
      Pgo('回到来源', ['proposal', 'features', 'tests', 'outcome'][n], 'secondary'),
    ),
  };
  return markdownPage(mdPreview);
}
