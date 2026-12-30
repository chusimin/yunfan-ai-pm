'use strict';
const prompts = [
  [
    ['用户与问题', '业务目标与判断标准', '本次范围与明确不做的事'],
    '最近一次遇到这个问题时，谁被卡在了哪一步？',
    '先还原当时的行为，再判断这件事值不值得投入。',
  ],
  [
    ['保留现状', '轻量改进', '新增 AI 能力'],
    '不用新模型，改动哪一步就可能解决问题？',
    '先比较同一任务下的成本、效果和风险。',
  ],
  [
    ['数据来源与可行性', '关键风险与应对', '停止条件'],
    '出现哪种情况，就应立即停止试验？',
    '把不可接受的后果提前写进决策稿。',
  ],
  [
    ['目标用户', '触发时刻与当前障碍', '用户希望完成的任务'],
    '用户在这个功能出现之前，是怎么完成任务的？',
    '描述具体的受阻时刻，可以帮助我们比较不同解法。',
  ],
  [
    ['期望的用户结果', '必过的验收标准', '观察窗口、数据来源与验收人'],
    '怎样区分“打开过”与“真正完成了任务”？',
    '先约定能直接观察到的行为，再确认通过线。',
  ],
  [
    ['首选方案和交互路径', '为什么现在做，延后会有什么影响', '依赖与排除项'],
    '如果本期只能交付最短路径，什么可以留到下一版？',
    '把必要依赖和体验增强分开，避免高估首版范围。',
  ],
];
const activeF = () => v === 'design';
const obj = () => (activeF() ? F : P);
const step = () => +(activeF() ? b : a) || 0;
const pi = () => step() + (activeF() ? 3 : 0);
const stepUrl = (i) =>
  activeF()
    ? rel('design', a + '/' + i)
    : i < 3
      ? rel('proposal', i)
      : rel(['resource', 'report', 'decision'][i - 3]);
function launchTabs(n) {
  return tabs(
    pSteps.map((t, i) => (P.ok.includes(i) ? I('check', 14) : '') + t),
    n,
    pSteps.map(
      (t, i) => 'go:' + (i < 3 ? rel('proposal', i) : rel(['resource', 'report', 'decision'][i - 3])),
    ),
  );
}
function rows(data) {
  return data.map(([k, val]) => '<h3>' + E(k) + '</h3><p>' + E(val || '待补充') + '</p>').join('');
}
function spec(f) {
  return (
    rows([
      ['用户场景', f.d[0].filter(Boolean).join(' · ')],
      ['目标与验收', f.d[1].filter(Boolean).join('\n')],
      ...(f.ai ? [['AI 质量', f.criteria]] : []),
      ['方案与取舍 · ' + f.prio + ' · ' + f.days + ' 人天', f.d[2].filter(Boolean).join('\n')],
    ]) +
    '<h3>模块设计</h3>' +
    f.mods
      .map(
        (m, i) =>
          '<details open><summary>' +
          E(m[0] || '模块 ' + (i + 1)) +
          '</summary><p>' +
          E(m[1]) +
          '</p><p>异常　' +
          E(m[2]) +
          '</p><p>用例　' +
          E(m[3]) +
          '</p></details>',
      )
      .join('')
  );
}
const sum = (arr) => arr.reduce((m, n) => m + Number(n), 0);
const shortage = () => rolesP.filter((r, i) => P.budget[i] > P.supply[i]);
function resource() {
  return (
    head('资源规划', '区分研发额度与总投入，按角色核对供给。') +
    launchTabs(3) +
    `<div class="paper"><div class="between"><h3 style="margin:0">本次申请</h3><b id="total">${sum(P.budget)} 人天</b></div><div class="tbl"><table><thead><tr><th>角色</th><th>需求人天</th><th>可用人天</th><th>余量</th></tr></thead><tbody>${rolesP.map((r, i) => `<tr><td>${r}</td>${['budget', 'supply'].map((key) => `<td><input type="number" min="0" aria-label="${r}${key === 'budget' ? '需求' : '可用'}人天" data-money="${key}${i}" value="${P[key][i]}"></td>`).join('')}<td id="net${i}">${P.supply[i] - P.budget[i]}</td></tr>`).join('')}</tbody></table></div><p class="lead" id="gap">${gapText()}</p><div class="stack block">${ta('周期与里程碑', 'time', P.time) + ta('一次性与持续费用', 'spend', P.spend) + ta('前置依赖与机会成本', 'dep', P.dep)}</div>${foot(Pgo('可行性', 'proposal', 'ghost', 2), B('确认投入，查看汇报 ' + I('arrow'), 'budgetOK', 'primary'))}</div>`
  );
}
function gapText() {
  return shortage().length
    ? shortage().join('、') + '人力不足。请调整范围、周期或可用人天。'
    : '各角色供给可覆盖本次需求。';
}
const printBtn = () => B(I('print') + '打印', 'print', 'secondary mini');
function report() {
  mdPreview = {
    ...Documents.projectDoc(P, 0, cases()),
    ref: { report: 0 },
    source: '一页汇报 · 讨论稿',
    tail: foot(Pgo('调整资源', 'resource', 'ghost'), Pgo('记录决策', 'decision', 'primary')),
  };
  return launchTabs(4) + markdownPage(mdPreview);
}
const decisions = ['正式立项', '只批准验证', '补证或暂缓', '终止'];
function decision() {
  return (
    head('立项决策', '记录负责人确认的授权边界。') +
    launchTabs(5) +
    `<div class="paper stack">${P.hist.length ? note('history', '最近决定 · ' + P.hist[0][0], P.hist[0][1], Pgo('记录', 'history', 'mini secondary')) : ''}
 ${note('file', '本次申请 ' + sum(P.budget) + ' 人天，研发 ' + P.budget[1] + ' 人天', P.d[0][1] || '尚未约定业务目标', Pgo('回看汇报', 'report', 'mini secondary'))}
 <label>决定${sel('decision', decisions, 0)}</label><p class="dim" id="meaning">批准项目范围和资源，进入功能设计。</p>
 <label>决策人${sel('author', people, 0)}</label>${ta('理由与后续条件', 'reason', '', '说明是否批准、何时复审、什么结果会改变决定。') + input('复审节点', 'due', '试点结束后复审')}
 ${foot(Pgo('返回汇报', 'report', 'ghost'), B('确认并记录决定', 'saveDecision', 'primary'))}</div>`
  );
}
function experiment() {
  return (
    head(P.stage === 6 ? '补证任务' : '验证任务', '记录验证结果后重新申请决策。') +
    launchTabs(5) +
    '<div class="paper stack">' +
    note('flag', P.dec || '等待负责人确认', P.hist[0]?.[1] || P.d[0][1]) +
    ta('验证问题与通过条件', 'trialGoal', P.trialGoal || P.d[0][1]) +
    input('投入与期限', 'trialCost', P.trialCost || P.time) +
    ta('结果与实际花费', 'trial', P.trial, '记录新发现和投入…') +
    foot(Pgo('查看证据', 'research', 'ghost'), B('回填证据，重新评审', 'trialOK', 'primary')) +
    '</div>'
  );
}
