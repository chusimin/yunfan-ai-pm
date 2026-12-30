'use strict';
// A shared item contributes once while at least one selected feature depends on it.
function scopeCost(p) {
  const selected = p.fs.filter((f) => f.in);
  const shared = (p.shared || []).filter((x) => x.features.some((i) => p.fs[i]?.in));
  const days = (items) => Math.round(items.reduce((s, x) => s + Number(x.days), 0) * 1000) / 1000;
  return { shared: days(shared), total: days(selected.concat(shared)) };
}
// Keep the evidence under the frozen scope. Archived marks never feed current pass counts.
function archiveChecks(p, reason) {
  if (!p.locked || (!p.test?.length && !p.testNote && p.passed == null)) return;
  const snapshot = p.snapshots?.[0];
  (p.checkHistory ??= []).unshift({
    version: p.version,
    date: new Date().toISOString(),
    reason,
    tests: p.test?.slice() || [],
    note: p.testNote || '',
    passed: p.passed,
    snapshot: snapshot?.at,
  });
  p.testNote = '';
}
function invalidateDecision(p) {
  if (!['正式立项', '只批准验证'].includes(p.dec)) return;
  archiveChecks(p, '立项依据调整');
  p.dec = '待重新决策';
  p.locked = false;
  p.passed = null;
  p.test = [];
  p.stage = 0;
  p.review = '待复审';
  p.log.unshift('立项依据已变更，请重新确认资源与决策。历史批准记录已保留。');
}
function freezeProblem(p, limit) {
  const chosen = p.fs.filter((x) => x.in);
  if (p.dec !== '正式立项') return '请先取得正式立项决定';
  if (!chosen.length) return '请先选择本期功能';
  if (scopeCost(p).total > limit || chosen.some((f) => !(f.days > 0))) return '请检查估算与资源上限';
  for (const f of chosen) {
    if (!f.mods.length || f.mods.some((m) => m.length !== 4 || m.some((v) => !v.trim())))
      return f.name + ' 缺少模块规则、异常处理或验收用例';
    if (f.ai && (!f.criteria?.trim() || !f.fallback?.trim()))
      return f.name + ' 缺少 AI 质量标准或拒答与人工接管规则';
  }
  return '';
}
if (typeof module !== 'undefined') module.exports = { scopeCost, invalidateDecision, freezeProblem };
