'use strict';
function coachTools() {
  return (
    '<div class="cluster coachTools">' +
    B(I('spark', 14) + ' 给我建议', 'coach.advise', 'thinbtn') +
    (config.enabled ? B(I('file', 14) + ' 起草文档', 'coach.write', 'thinbtn') : '') +
    '</div>'
  );
}
function choiceMarkup(text, j) {
  const options = Advisor.options(text);
  if (!options.length) return '';
  const rest = Advisor.markdown(text)
    .split('\n')
    .filter((x) => !options.some((o) => o.line === x))
    .join('\n');
  return (
    '<section class="choiceList" role="group" aria-label="选择下一步"><span class="dim">选一个继续聊 · 不会自动写入文档</span>' +
    workText(rest) +
    options
      .map((o, i) =>
        B(
          '<div><strong>' +
            o.key +
            '　' +
            E(o.title) +
            '</strong>' +
            (i === 0 && /推荐|建议先|首选/.test(text) ? tag('推荐', 'green') : '') +
            '</div><small>' +
            E(o.detail) +
            '</small>',
          'coach.pick:' + j + ':' + o.key,
          'choice',
        ),
      )
      .join('') +
    (options.length === 2 ? B('我有别的想法', 'coach.custom', 'choice') : '') +
    '</section>'
  );
}
function localAdvice(t, s, intake) {
  if (config.enabled || Advisor.intent(s) !== 'advice') return false;
  const about = intake ? t.items[0].value || '这个项目' : docName(t.key);
  const metrics = /目标|提效|验收|指标|基线|衡量/.test(s);
  const answer = metrics
    ? '建议为「' +
      about +
      '」先看看大家现在做一次需要多久，再决定要省多少时间。\n选项 A｜看看能省几分钟｜让同一个人用新旧两种方法做相似的事，分别计时。简单，但两次任务要差不多难。\n选项 B｜看看多少人一次做对｜数一数第一次就做对的人。适合怕出错的任务，需要先说好怎样算做对。\n选项 C｜看看要重做几次｜记录有多少结果被退回来修改。更贴近日常工作，但要等同事检查完。'
    : '关于「' +
      about +
      '」，建议先挑一件身边人常做的事试试，看看能不能帮上忙。\n选项 A｜先帮一个人做一次｜先手工帮同事做一次，看看能省多少时间。花钱少，但还不知道人多了好不好用。\n选项 B｜画两张图让同事试试｜只画最常用的步骤。能看出哪里不好懂，但要花时间画图。\n选项 C｜先聊聊，暂时不做｜问同事上次遇到这个麻烦是什么时候。省钱，但要晚一点才能试用。';
  t.input = '';
  t.turns.push(['u', s], ['a', answer, localTrace('本地方案建议', '提供可选路径，不改变项目决定。')]);
  if (intake) showDraft();
  else redrawChat();
  return true;
}
function coachAction(cmd) {
  const [kind, index, key] = cmd.split(':'),
    intake = !!$('#intro'),
    t = intake ? draft() : currentThread();
  const box = intake ? $('#intro') : $('#say');
  if (kind === 'coach.write' && mdPreview?.prd) return prdWrite(mdPreview.prd);
  if (!box || t.edit) return toast('请先结束当前编辑');
  const doc = mdPreview?.title || (intake ? '项目立项书' : docName(t.key));
  if (kind === 'coach.custom') return box.focus();
  let msg;
  if (kind === 'coach.pick') {
    if (+index < (t.contextStart || 0)) return toast('早期对话已停用');
    const o = Advisor.options(
      t.turns[index]?.[2]?.artifacts?.at(-1)?.advice || t.turns[index]?.[1] || '',
    ).find((x) => x.key === key);
    if (!o) return;
    const resume = t.turns[index]?.[2]?.resumePrd;
    const picked = [o.title, o.detail].filter(Boolean).join('，');
    if (resume && (+index !== t.turns.length - 1 || pendingPRD(t) !== resume))
      return toast('这是早前的选择，请在当前页面重新说明范围。');
    if (resume && !box.value.trim())
      return agentSend(
        '我选择 ' + o.key + '「' + picked + '」。请按这一项继续核对并写 PRD。',
        intake,
        resume,
      );
    msg =
      '我选择 ' + o.key + '「' + (resume ? picked : o.title) + '」。只采纳这一项，请把下一步建议单独告诉我。';
    if (box.value.trim()) {
      box.value = msg + '\n' + box.value;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.focus();
      return;
    }
    if (!config.enabled) {
      t.turns.push(
        ['u', msg],
        ['a', '已选「' + o.title + '」。建议下一步：' + o.detail, localTrace('选择方案', '保留本轮选择。')],
      );
      if (intake) showDraft();
      else redrawChat();
      return;
    }
  } else
    msg =
      kind === 'coach.write'
        ? '根据已有信息，帮我起草一份完整的 Markdown 文档《' +
          doc +
          '》。正文只写已经确定的内容。其他建议请在聊天里单独告诉我。'
        : '我还没想好' +
          (intake ? '项目的方向' : sectionName(t.key, t.n)) +
          '，先给我建议，列出主要选项、优缺点和推荐理由。';
  if (box.value.trim()) msg = box.value.trim() + '\n' + msg;
  if (intake) speak(msg);
  else sendTurn(msg);
}
