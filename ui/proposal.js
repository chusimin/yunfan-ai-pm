'use strict';
const proposalLabels = (t) => fields[isFt(t.key)][t.n];
const missingPart = (t) => Advisor.gap(t.values, proposalLabels(t));
const needsTask = (t) =>
  t.key !== 'p' && t.n === 0 && Advisor.missing(t.values[2]) && !t.completed && !t.ready;
const canCommit = (t) => t.pending && !t.paused && !t.edit && missingPart(t) === -1;
function repairProposal(t) {
  if (t.edit || (!t.pending && (t.completed || t.ready))) return;
  const gap = missingPart(t);
  if (gap < 0 || (!t.pending && !t.paused && !t.collecting && !t.values.length)) return;
  t.values = proposalLabels(t).map((label, i) =>
    Advisor.missing(t.values[i]) || t.values[i]?.trim() === label ? '' : t.values[i].trim(),
  );
  t.step = gap;
  t.pending = false;
  t.completed = false;
  t.ready = false;
  t.collecting = true;
}
function taskIdeas(t) {
  const choices = Advisor.tasks(t.taskOptions);
  if (choices.length >= 3) return choices;

  const name = docName(t.key);
  const text = [name, ...t.values, docSubject(t.key).seed, P.name, memoryOf('用户与问题')].join(' ');
  if (/访谈|原话|逐字稿|引文|引用/.test(text))
    return [
      '写报告时，找回之前标记的原话，核对上下文后再引用',
      '读访谈记录时，随手标记重要的话，留到以后整理',
      '和同事讨论时，分享一段原话，让对方直接看到出处',
    ];
  if (/书签|收藏|标记/.test(text))
    return [
      '浏览时先存下有用的内容，稍后接着看',
      '下次需要时，从收藏里快速找回上次看过的内容',
      '整理资料时，把相关内容归在一起，方便分享',
    ];
  if (/搜索|查询|检索/.test(name))
    return [
      '只记得几个关键词时，快速找到原来的记录',
      '同名结果太多时，缩小范围找到需要的那一条',
      '核对信息时，从结果直接打开原文',
    ];
  return [
    '第一次使用「' + name + '」时，按提示独立完成一次操作',
    '工作被打断后，找回之前的进度继续做',
    '做完后，检查结果并交给需要的同事',
  ];
}
function taskPicker(t) {
  const snippets = t.values
    .slice(0, 2)
    .filter(Boolean)
    .map((s) => '<p>' + E(Recall.clip(s.replace(/（来源：[^）]+）/g, ''), 80)) + '</p>')
    .join('');
  const ideas = taskIdeas(t);
  const rows = ideas
    .map((task, i) =>
      B(
        '<strong>' + String.fromCharCode(65 + i) + '</strong><span>' + E(task) + '</span>',
        'taskOpt:' + i,
        'choice taskPick',
      ),
    )
    .join('');
  return (
    '<section class="taskPicker"><div class="taskContext">' +
    snippets +
    '</div><b>平时用「' +
    E(docName(t.key)) +
    '」时，大家最常要做哪件事？</b><div class="choiceList">' +
    rows +
    (ideas.length === 2 ? B('我想自己描述任务', 'coach.custom', 'choice taskPick') : '') +
    '</div><div class="dim">选一项作为主要任务，或在下面用自己的话说。选择后可以再改。</div></section>'
  );
}
function taskSelect(index, custom) {
  const t = currentThread();
  if (!needsTask(t) || t.edit || t.paused) return;
  const text = custom || taskIdeas(t)[index];
  if (!text || Advisor.missing(text)) return toast('可以选一个最常见的例子，也可以直接描述。');
  const input = custom ? '' : t.input;
  t.values[2] = text;
  t.turns.push(['u', '主要任务是「' + text + '」。', localTrace('选择用户任务', '仅补充当前功能的草稿。')]);
  startCard(t);
  t.turns.push(['a', '已把你选的任务放进草稿。']);
  t.input = input;
  redrawChat();
}
function taskResponse(t, s) {
  if (t.key === 'p' || t.n !== 0 || t.edit) return false;
  if (
    /(?:用户任务|主要任务|核心任务|平时要做).{0,10}(?:不确定|没想好|不清楚|不知道|有哪些|怎么选)|(?:没想好|不确定|不知道).{0,8}(?:用户任务|主要任务|核心任务)/.test(
      s,
    )
  ) {
    t.values = t.values.length ? t.values.slice() : readValue(t.key, t.n);
    t.values[2] = '';
    t.input = '';
    t.turns.push(['u', s], ['a', '先挑一个最常见的例子，其他想法可以以后再聊。']);
    startCard(t);
    redrawChat();
    return true;
  }
  if (!t.collecting || !needsTask(t) || t.paused) return false;
  if (/^(?:我也?|目前)?(?:不确定|不知道|没想好|还没想清楚|待补充|再想想)[。！! ]*$/.test(s)) {
    t.input = '';
    t.turns.push(['u', s], ['a', '可以先想想最近一次使用的情况，挑最接近的一项。']);
    redrawChat();
    return true;
  }
  const m = s.match(/^(?:我)?(?:选择?|就选)?\s*([a-d1-4一二三四])[。！! ]*$/i);
  if (m) {
    const i = 'ABCD1234一二三四'.indexOf(m[1].toUpperCase()) % 4;
    if (taskIdeas(t)[i]) {
      t.input = '';
      taskSelect(i);
      return true;
    }
  }
  const explicit = s.match(/^(?:用户任务|主要任务|核心任务)(?:是|为|[:：])\s*(.+)$/);
  if (explicit) {
    taskSelect(null, explicit[1]);
    return true;
  }
  return false;
}
