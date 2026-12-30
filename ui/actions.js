'use strict';
function act(cmd, el) {
  if (cmd.startsWith('audit:')) return inspectRun(cmd.slice(6));
  if (cmd.startsWith('study.')) return studyAction(cmd);
  if (studyJob) return toast('正在整理调研资料，点停止后可切换。');
  if (busy && cmd === 'close' && $('#auditDetail')) return hide();
  if (busy && cmd !== 'stopRun') {
    if (cmd.startsWith('go:')) cancelRun();
    else return toast('请先停止当前对话');
  }
  if (cmd.startsWith('main.')) return mainAct(cmd, el);
  if (cmd.startsWith('taskOpt:')) return taskSelect(Number(cmd.split(':')[1]));
  if (cmd.startsWith('prd.')) return prdAction(cmd);
  if (cmd === 'chat.new') return switchChat();
  if (cmd === 'chat.history') return chatHistory();
  if (cmd.startsWith('chat.load:')) return switchChat(+cmd.split(':')[1]);
  if (cmd === 'rankExplain') {
    if ($('#say').value.trim()) return toast('请先发送输入框里的文字。');
    const rows = P.fs.map((f) =>
      [f.name, f.d[0][2], f.d[2][1], f.d[2][2], f.days + '人天'].filter(Boolean).join(' · '),
    );
    return agentSend(
      '请按照当前项目的目标、用户最想做的事、依赖和时间，逐项解释以下功能应该先做还是后做。用 P0 表示缺了就做不成，P1 表示能后补。用日常语言解释排序和理由，不改动文档。\\n' +
        rows.join('\\n'),
      false,
    );
  }
  if (cmd.startsWith('rank:')) {
    const i = +cmd.split(':')[1],
      rec = priorities(P).find((x) => x.i === i);
    if (rec && P.fs[i].prio !== rec.prio) {
      P.fs[i].prio = rec.prio;
      setLock();
      change('采用 ' + rec.prio + ' · ' + rec.name);
      again();
    }
    return;
  }
  if (cmd.startsWith('md.')) return mdAction(cmd);
  if (cmd.startsWith('coach.')) return coachAction(cmd);
  if (cmd === 'triDoc') return sectionPreview();
  if (cmd.startsWith('work.')) return workAction(cmd);
  if (cmd.startsWith('prefs')) return preferences(cmd, el);
  if (cmd === 'stopRun') return cancelRun();
  if (cmd.startsWith('recall.')) return recallAct(cmd);
  if (cmd.startsWith('mem')) return memoryAct(cmd, el);
  if (cmd.startsWith('tri')) return trioAct(cmd, el);
  let [c, x] = cmd.split(':'),
    i = Number(x),
    p = S.ps[i] || P;
  switch (c) {
    case 'go':
      nav(x);
      break;
    case 'close':
      hide();
      break;
    case 'back':
      if (history.length > 1) history.back();
      else nav(rel('overview'));
      break;
    case 'side':
      if (mobile()) document.body.classList.toggle('drawer');
      else {
        collapsed = !collapsed;
        document.body.classList.toggle('closed', collapsed);
      }
      break;
    case 'account':
      pop(
        el,
        '<div class="dim">本机用户 · ' +
          nm() +
          '</div>' +
          go(I('grid') + '切换工作区', 'spaces') +
          B(I('users') + '团队成员', 'team') +
          '<hr>' +
          B(I('exit') + '退出工作区', 'logout'),
      );
      break;
    case 'login':
      S.out = false;
      nav('spaces');
      break;
    case 'logout':
      modal(
        '退出工作区？',
        '<p>退出云帆工作区。重新进入时，可以在本机继续刚才的进度。</p>',
        '退出工作区',
        'signout',
      );
      break;
    case 'signout':
      stopPrd();
      S.out = true;
      nav('signedout');
      break;
    case 'space':
      S.ws = i;
      S.out = false;
      filter = 0;
      query = '';
      showFind = false;
      nav('home');
      break;
    case 'team':
      teamDialog(false);
      break;
    case 'members':
      teamDialog(true);
      break;
    case 'saveMembers':
      P.team = $$('input[name=members]:checked').map((r) => +r.value);
      change('更新了项目协作成员');
      again();
      break;
    case 'task':
      S.todo[i][3] = !S.todo[i][3];
      again();
      break;
    case 'find':
      find();
      break;
    case 'toggleFind':
      showFind = !showFind;
      query = '';
      again();
      if (showFind) $('#filter').focus();
      break;
    case 'sortMenu':
      pop(
        el,
        ['最近访问', '项目名称']
          .map((s, i) => B(s + (sort === i ? I('check') : ' '), 'sort:' + i))
          .join(''),
      );
      break;
    case 'sort':
      sort = i;
      again();
      break;
    case 'filter':
      filter = i;
      again();
      break;
    case 'star':
      p.star = !p.star;
      again();
      toast(p.star ? '已收藏项目' : '已取消收藏');
      break;
    case 'menu':
      pop(
        el,
        B(I('edit') + '修改项目', 'rename:' + i) +
          (p.stage !== 7 ? B(I('star') + (p.star ? '取消收藏' : '收藏项目'), 'star:' + i) : '') +
          '<hr>' +
          B(I('archive') + (p.stage === 7 ? '恢复项目' : '归档项目'), 'archive:' + i),
      );
      break;
    case 'rename':
      modal(
        '修改项目',
        input('项目名称', 'name', p.name, '', 'maxlength="45"') +
          '<label>负责人' +
          sel('owner', people, p.owner) +
          '</label>',
        '保存',
        'saveName:' + i,
      );
      break;
    case 'saveName':
      if (!val('name')) return toast('请填写名称');
      if (projects().some((q) => p !== q && q.name === val('name'))) return toast('已有同名项目');
      p.name = val('name');
      p.owner = num('owner');
      if (!p.team.includes(p.owner)) p.team.push(p.owner);
      change('更新了项目信息', p);
      again();
      break;
    case 'archive':
      if (p.stage === 7) {
        p.stage = p.before ?? 0;
        change('已恢复项目', p);
        filter = 0;
        nav(prdHome(p));
      } else
        modal(
          '归档项目',
          '<p>「' + E(p.name) + '」将移至已归档列表，可随时恢复。</p>',
          '确认归档',
          'doArchive:' + i,
        );
      break;
    case 'doArchive':
      p.before = p.stage;
      p.stage = 7;
      change('已归档项目', p);
      filter = 2;
      nav('home');
      break;
    case 'new':
      openDraft();
      break;
    case 'newf':
      newFeature();
      break;
    case 'createF': {
      if (!val('fname')) return toast('请填写功能名称');
      let f = mkF(val('fname'));
      f.seed = val('fidea');
      P.fs.push(f);
      change('加入候选功能「' + f.name + '」');
      nav(rel('design', P.fs.length - 1 + '/0'));
      break;
    }
    case 'comments':
      modal(
        '功能讨论',
        `<p class="dim">${E(F.name)} · ${fSteps[currentThread().n]} · 修订 ${F.rev}</p><div>${F.comments.map(([t, s, n]) => '<div class="item">' + av(0) + '<span class="grow wrap">' + E(t) + '<span class="dim">' + s + ' · 修订 ' + n + '</span></span></div>').join('') || '<p class="hint">还没有讨论。意见会关联到当前设计步骤。</p>'}</div>` +
          ta('添加讨论', 'comment', '', '写下想确认的问题…'),
        '添加',
        'addComment',
      );
      break;
    case 'addComment':
      if (!val('comment')) return toast('请填写讨论内容');
      F.comments.unshift([val('comment'), fSteps[currentThread().n], F.rev]);
      change('我在「' + F.name + '」添加了讨论');
      again();
      break;
    case 'assign':
      assign();
      break;
    case 'createTask':
      if (!val('taskname')) return toast('请输入任务内容');
      S.todo.push([val('taskname') + ' · ' + val('deadline'), hash, P.id, false, num('worker')]);
      change('待办交给' + people[num('worker')] + ' · ' + val('taskname'));
      again();
      toast('已保存到项目分工');
      break;
    case 'budgetOK':
      if (shortage().length || P.budget[1] <= 0) return toast('请确认研发投入，并解决人力缺口');
      if (!P.ok.includes(3)) P.ok.push(3);
      change('更新了资源计划');
      nav(rel('report'));
      break;
    case 'saveDecision': {
      let mode = num('decision'),
        d = decisions[mode];
      if (!val('reason')) return toast('请写下决策依据');
      if (mode <= 1 && (!P.d[0][1].trim() || !P.d[0][2].trim() || P.budget[1] <= 0 || shortage().length))
        return toast('请完善项目目标、范围与资源配置');
      if (mode === 1 && (!P.d[2][2]?.trim() || !val('due'))) return toast('请先明确验证停止条件和复审节点');
      if (mode === 0 && P.ok.length < 4) return toast('请先确认问题、方案、可行性和资源计划');
      P.hist.unshift([
        d,
        val('reason') + ' · ' + val('due'),
        P.d[0][1],
        P.budget[1],
        P.d[0][2],
        people[num('author')],
      ]);
      P.dec = d;
      P.before = P.stage;
      archiveChecks(P, '重新记录立项决策');
      P.test = [];
      P.passed = null;
      P.stage = [2, 1, 6, 7][mode];
      P.locked = false;
      P.review = '';
      P.last = ['features', 'experiment', 'experiment', 'overview'][mode] + '/' + pid;
      change('记录立项决定 · ' + d);
      nav(P.last);
      break;
    }
    case 'trialOK':
      if (!val('trial')) return toast('请填写验证结果');
      P.ev.unshift([3, '验证任务结果', val('trialCost'), val('trial'), '可行性']);
      change('回填了验证结果');
      nav(rel('report'));
      break;
    case 'sharedNew':
      modal(
        '添加共享工作',
        input('名称', 'sharedName') +
          input('共享人天', 'sharedDays', '', '', 'type="number" min="0" step=".5"') +
          '<h4>关联功能</h4>' +
          P.fs
            .map(
              (f, i) =>
                '<label class="radioRow"><input type="checkbox" name="shared" value="' +
                i +
                '">' +
                E(f.name) +
                '</label>',
            )
            .join(''),
        '保存',
        'sharedSave',
      );
      break;
    case 'sharedSave': {
      const item = {
        name: val('sharedName'),
        days: num('sharedDays'),
        features: $$('[name=shared]:checked').map((x) => +x.value),
      };
      if (!item.name || !(item.days > 0) || !item.features.length)
        return toast('请填写工作、投入并勾选关联功能');
      P.shared ??= [];
      if (P.shared.some((x) => x.name === item.name)) return toast('该共享工作已存在');
      P.shared.push(item);
      setLock();
      change('添加共享工作 · ' + item.name);
      again();
      break;
    }
    case 'sharedRemove':
      P.shared.splice(i, 1);
      setLock();
      change('调整共享工作');
      again();
      break;
    case 'lock': {
      if (P.dec !== '正式立项')
        return modal(
          '尚未获批正式开发',
          note('flag', '可以继续探索功能', '正式开发前，需要负责人确认立项范围与资源。'),
          '查看立项',
          'go:' + rel('decision'),
        );
      if (!pick().length) return toast('请先选择本期功能');
      if (effort() > cap() || pick().some((f) => f.days <= 0)) return toast('请检查估算与资源上限');
      let gap = pick().find((f) => f.ok.length < 4);
      if (gap)
        return modal(
          '设计还未确认',
          '<p>先补充「' + E(gap.name) + '」的设计与验收标准。</p>',
          '继续设计',
          'go:' + fLink(gap, inc(gap)),
        );
      const problem = freezeProblem(P, cap());
      if (problem) return toast(problem);
      P.snapshots ??= [];
      P.snapshots.unshift(
        clone({
          version: P.version,
          features: pick(),
          shared: P.shared || [],
          days: effort(),
          decision: P.hist[0],
          at: new Date().toISOString(),
        }),
      );
      P.stage = 3;
      P.locked = true;
      P.review = '待评审';
      change('确认了 ' + P.version + ' 范围');
      nav(rel('review'));
      break;
    }
    case 'opinion':
    case 'reject':
      modal(
        c === 'reject' ? '退回修改' : '添加评审意见',
        ta('意见与处理要求', 'opinion', '', '请说明影响范围和需要调整的内容') +
          '<label>处理人' +
          sel('handler', people, P.owner) +
          '</label><label class="radioRow"><input type="checkbox" id="block" checked>解决前不能通过评审</label>',
        '记录意见',
        c === 'reject' ? 'doReject' : 'doOpinion',
      );
      break;
    case 'doReject':
    case 'doOpinion':
      if (!val('opinion')) return toast('请填写处理要求');
      P.replies.push([val('opinion'), num('handler'), false, c === 'doReject' || $('#block').checked]);
      change('记录评审意见 · ' + val('opinion'));
      if (c === 'doReject') {
        setLock();
        P.review = '退回修改';
        nav(rel('scope'));
      } else again();
      break;
    case 'resolve':
      P.replies[i][2] = true;
      change('解决了一条评审意见');
      again();
      break;
    case 'passReview':
      if (!P.locked || pick().some((f) => f.ok.length < 4) || !pick().length)
        return toast('请先在版本规划中确认范围');
      if (P.replies.some((r) => !r[2] && r[3])) return toast('请先解决阻塞意见');
      P.review = '通过';
      P.stage = 4;
      taskDone(hash);
      change('通过了设计评审');
      nav(rel('tests'));
      break;
    case 'testOK':
      if (!P.locked || P.review !== '通过' || P.replies.some((r) => r[3] && !r[2]))
        return toast('请先通过设计评审');
      if (!cases().length || cases().some((_, i) => !P.test[i])) return toast('请逐项标记验收结果');
      P.passed = !P.test.includes(2);
      change('交付验收' + (P.passed ? '通过' : '未通过'));
      nav(rel('outcome'));
      break;
    case 'finishOutcome': {
      if (P.passed == null) return toast('请先完成验收用例并记录结果');
      if (!P.measure?.trim() || !P.nextPlan?.trim()) return toast('请填写实际结果与下一步');
      let t = ['待观察', '达到目标', '未达目标'][P.effect || 0];
      P.results.unshift([
        P.version + ' · 交付' + (P.passed ? '通过' : '未通过') + ' · ' + t,
        P.measure,
        P.nextPlan,
      ]);
      P.stage = 5;
      change('完成复盘 · ' + t);
      if (!P.passed || P.effect !== 1) S.todo.push(['跟进复盘 · ' + P.nextPlan, rel('outcome'), P.id]);
      save();
      if ($('.recallBar')) $('.recallBar').outerHTML = recallBar();
      modal(
        '复盘已记录',
        note('circle', '业务效果 · ' + t, P.nextPlan) + Pgo('查看复盘记录', 'document', 'secondary', 3),
        '回到项目',
        'go:' + rel('overview'),
      );
      break;
    }
    case 'addEv':
      editorEv(false);
      break;
    case 'editEv':
      editorEv(true);
      break;
    case 'saveEv': {
      if (!val('evname') || !val('src') || !val('ob')) return toast('请填写标题、来源与内容');
      let d = [num('kind'), val('evname'), val('src'), val('ob'), $('#which').selectedOptions[0].textContent];
      if (i) {
        P.ev[a] = d;
        resetSourceContext();
      } else P.ev.push(d);
      change('保存证据 · ' + d[1]);
      nav(rel('evidence', i ? a : P.ev.length - 1));
      break;
    }
    case 'print':
      window.print();
      break;
  }
}
