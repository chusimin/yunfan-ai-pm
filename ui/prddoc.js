'use strict';
// 文档的结构与纯函数，界面和主进程共用。正文按章节保存，这里不访问网络和存储。
const PrdDoc = (() => {
  const CORE = ['项目背景', '功能规划', '功能详细设计', '验收标准', '兜底策略'];
  const EXTRA = [
    '名词解释',
    '数据与知识库',
    'Agent 设计',
    'AI 评测',
    '数据指标与埋点',
    '技术与接口',
    '团队分工',
    '风险与应对',
    '原始资料',
  ];
  // 以前版式的章节名。旧文档继续能改，新写的不再用。
  const OLD = ['背景与问题', '目标', '用户与场景', '功能', '流程'];
  const KEEP = [...CORE, ...OLD];
  const ORDER = [
    '名词解释',
    '项目背景',
    ...OLD,
    '功能规划',
    '功能详细设计',
    '界面说明',
    '数据与知识库',
    'Agent 设计',
    'AI 评测',
    '指标',
    '数据指标与埋点',
    '接口',
    '技术选型',
    '技术与接口',
    '团队分工',
    '验收标准',
    '兜底策略',
    '风险与应对',
    '原始资料',
  ];
  const MARK = '【待确认】';
  const digits = '零一二三四五六七八九十';
  const numeral = (n) => (n <= 10 ? digits[n] : n < 20 ? '十' + digits[n - 10] : String(n));
  // 模型偶尔改写章节名，按含义归回固定名称。顺序有意义，“核心数据指标”要先于“数据”。
  // 第二个名字是旧版式里的叫法，只在文档里真有那一章时才用。
  const alias = [
    [/需要你定/, '需要你定'],
    [/名词|术语/, '名词解释'],
    [/验收/, '验收标准'],
    [/指标|埋点/, '数据指标与埋点', '指标'],
    [/评测/, 'AI 评测'],
    [/兜底|降级|异常处理/, '兜底策略'],
    [/Agent|智能体|提示词/i, 'Agent 设计'],
    [/详细设计|功能需求/, '功能详细设计'],
    [/背景|概述/, '项目背景', '背景与问题'],
    [/功能|范围/, '功能规划', '功能'],
    [/知识库|数据/, '数据与知识库'],
    [/技术|选型|接口|API/i, '技术与接口', '技术选型'],
    [/团队|分工/, '团队分工'],
    [/风险/, '风险与应对'],
    [/资料|出处/, '原始资料'],
  ];
  // loose 传 true 表示按固定名称归类，传已有的章节名表示只归到文档里已有的那一章。
  function canon(title, loose = false) {
    const name = String(title)
      .replace(
        /^[\s#]*(?:第?[一二三四五六七八九十]+(?:章|[、.．)）])|第?\d+章|\d+(?:\.\d+)+[、.．)）]?|\d+[、.．)）]|\d+(?=\s))?\s*/,
        '',
      )
      .replace(/[：:*\s]+$/, '')
      .replace(/^\*+/, '')
      .trim();
    if (!loose || (loose === true && ORDER.includes(name))) return name;
    const names = alias.find(([re]) => re.test(name))?.slice(1);
    if (loose === true) return names?.[0] || name;
    return loose.includes(name) ? name : names?.find((x) => loose.includes(x)) || name;
  }
  // 代码块里是给程序和模型看的原文，不放标记。
  const tidy = (s) =>
    String(s || '')
      .replace(/\r\n?/g, '\n')
      .split(/(^[ \t]*`{3}[^\n]*\n[\s\S]*?^[ \t]*`{3}[ \t]*$)/m)
      .map((part, i) =>
        i % 2
          ? part.replaceAll(MARK, '')
          : part
              .replace(/[【[（(]\s*待确认\s*[】\]）)]/g, MARK)
              .replace(/【待确认[：:]\s*([^】]+)】/g, '$1' + MARK)
              .replace(/(?:【待确认】\s*){2,}/g, MARK)
              .replace(/【待确认】\s*([。；！])/g, '$1' + MARK),
      )
      .join('');
  function split(text, loose = false) {
    const lead = [],
      sections = [];
    let fence = false,
      rows = lead;
    for (const line of tidy(text).split('\n')) {
      if (/^\s*(?:`{3}|~{3})/.test(line)) fence = !fence;
      const head = !fence && line.match(/^##(?!#)\s*(.+)$/);
      if (head) {
        const name = canon(head[1], loose),
          same = sections.find((s) => s.name === name);
        rows = same ? same.rows : [];
        if (same) rows.push('');
        else sections.push({ name, rows });
      } else if (fence || !/^#(?!#)\s/.test(line)) rows.push(line);
    }
    return {
      lead: lead.join('\n').trim(),
      sections: sections.map((s) => ({ name: s.name, body: s.rows.join('\n').trim() })),
    };
  }
  const heading = (s, i) => numeral(i + 1) + '、' + s.name;
  // 逐行标出是不是在代码块里，围栏那两行也算。
  function fenced(body) {
    let open = false;
    return body.split('\n').map((line) => {
      const edge = /^\s*(?:`{3}|~{3})/.test(line),
        inside = open || edge;
      if (edge) open = !open;
      return inside;
    });
  }
  // 小节自动编号，比如“1.2 项目目标”。“F1 上传资料”自带编号，不再加。
  function numbered(body, i) {
    const code = fenced(body);
    let n = 0;
    return body
      .split('\n')
      .map((line, row) => {
        const m = !code[row] && line.match(/^###(?!#)\s*(.+)$/);
        if (!m) return line;
        const name = canon(m[1]);
        return '### ' + (/^F\d/i.test(name) ? name : i + 1 + '.' + ++n + ' ' + name);
      })
      .join('\n');
  }
  function logTable(changes) {
    const cell = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    return ['| 版本 | 日期 | 变更内容 | 变更人 |', '| --- | --- | --- | --- |']
      .concat(
        [...changes]
          .reverse()
          .map((c) => '| ' + [c.ver, c.date, c.what.join('；'), c.who].map(cell).join(' | ') + ' |'),
      )
      .join('\n');
  }
  // 给人看的整份文档带上变更记录和小节编号，给模型看的不带。
  const join = (title, sections, changes) =>
    [
      '# ' + title,
      changes?.length ? '## 变更记录\n\n' + logTable(changes) : '',
      ...sections.map((s, i) => '## ' + heading(s, i) + '\n\n' + (changes ? numbered(s.body, i) : s.body)),
    ]
      .filter(Boolean)
      .join('\n\n')
      .trim() + '\n';
  // 同一天的改动记在一行，换一天升 0.1 版。
  function record(changes, what, who, date) {
    const last = changes.at(-1);
    if (last?.date === date) {
      if (!last.what.includes(what)) last.what.push(what);
      if (last.what.length > 5) last.what.splice(1, 1);
      return changes;
    }
    const [a, b] = (last?.ver || 'v0.0').slice(1).split('.').map(Number);
    changes.push({ ver: 'v' + a + '.' + (b + 1), date, what: [what], who });
    return changes;
  }
  // 按名字找小节，返回它在哪一章、从哪行到哪行。
  function findSub(sections, name) {
    const found = sections.flatMap((s, i) => {
      const code = fenced(s.body),
        lines = s.body.split('\n'),
        heads = lines.flatMap((line, row) =>
          !code[row] && /^###(?!#)/.test(line) ? [{ row, name: canon(line) }] : [],
        );
      return heads.flatMap((h, k) =>
        h.name === name ? [{ i, from: h.row, to: heads[k + 1]?.row ?? lines.length }] : [],
      );
    });
    return found.length === 1 ? found[0] : null;
  }
  const outline = (sections) =>
    sections.map((s, i) => {
      const body = numbered(s.body, i),
        code = fenced(body);
      return {
        name: s.name,
        title: heading(s, i),
        subs: body
          .split('\n')
          .flatMap((line, row) => (!code[row] && /^###(?!#)/.test(line) ? [line.replace(/^###\s*/, '')] : [])),
      };
    });
  // 新内容按章节名替换。没有的章节插到约定位置，正文为空表示删掉。
  function merge(sections, incoming, free = false) {
    const out = sections.map((s) => ({ ...s }));
    for (const { name, body } of incoming) {
      const at = out.findIndex((s) => s.name === name),
        text = tidy(body).trim();
      if (at >= 0) {
        if (text) out[at].body = text;
        else if (free || !KEEP.includes(name)) out.splice(at, 1);
        continue;
      }
      if (!text) continue;
      const rank = free ? -1 : ORDER.indexOf(name);
      const next = rank < 0 ? -1 : out.findIndex((s) => ORDER.indexOf(s.name) > rank);
      out.splice(next < 0 ? out.length : next, 0, { name, body: text });
    }
    return out;
  }
  // 给正文的每个非空行编号，修改时按行号定位，没点到的行保持原样。
  function number(title, sections) {
    const at = [null];
    const text = sections.map(
      (s, i) =>
        '## ' +
        heading(s, i) +
        '\n\n' +
        s.body
          .split('\n')
          .map((line, row) => (line.trim() ? '[' + (at.push({ i, row }) - 1) + '] ' + line : ''))
          .join('\n'),
    );
    return { text: ['# ' + title, ...text].join('\n\n'), at };
  }
  const kind = (line) =>
    /^\s*\|/.test(line) ? 'table' : /^\s*(?:[-*+]|\d+[.)])\s/.test(line) ? 'list' : 'text';
  const loose = (a, b) =>
    a?.trim() &&
    b?.trim() &&
    (kind(a) !== kind(b) || (kind(a) === 'text' && !(/^\s*>/.test(a) && /^\s*>/.test(b))));
  const bare = (s) => s.replaceAll(MARK, '').replace(/[\s|*#>`_-]+/g, '');
  const opens = (line, quote) =>
    bare(line)
      .slice(0, quote.length + 8)
      .includes(quote);
  const cells = (row) =>
    row
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/).length;
  // ops: {line, quote, text, add}，add 表示插在这一行后面，否则替换这一行，text 为空就是删掉。
  // 行号会报错行，所以要和抄下来的开头对上。对不上就按原文找，找不到唯一的一行就整批不改。
  // skip 时只跳过对不上的那几处，其余照改，missed 是跳过的处数。
  function patch(sections, ops, skip = false) {
    let missed = 0;
    const { at } = number('', sections),
      rows = sections.map((s) => s.body.split('\n').map((line) => [line])),
      code = sections.map((s) => fenced(s.body)),
      old = ({ i, row }) => sections[i].body.split('\n')[row],
      done = new Set(),
      adds = [],
      touched = new Set();
    for (const { line, quote, text, add } of ops) {
      const head = bare(quote || '');
      let spot = at[line];
      if (head && (!spot || !opens(old(spot), head))) {
        const same = at.filter((x) => x && opens(old(x), head));
        spot = same.length === 1 ? same[0] : null;
      }
      const error = !head
        ? '改动没有抄原文开头'
        : !spot
          ? '第 ' + line + ' 行和抄下来的原文对不上'
          : !add && done.has(spot)
            ? '同一行改了两次'
            : '';
      if (error && !skip) return { error };
      if (error) {
        missed++;
        continue;
      }
      touched.add(spot.i);
      if (add) {
        adds.push({ ...spot, block: text.split('\n') });
        continue;
      }
      done.add(spot);
      rows[spot.i][spot.row] = text.trim() ? text.split('\n') : [];
    }
    for (const { i, row, block } of adds) {
      const before = rows[i]
          .slice(0, row + 1)
          .flat()
          .at(-1),
        after = rows[i].slice(row + 1).flat()[0];
      if (
        before &&
        kind(before) === 'table' &&
        kind(block[0]) === 'table' &&
        cells(before) !== cells(block[0])
      ) {
        if (!skip) return { error: '新加的一行和表格的列数不一样' };
        missed++;
        continue;
      }
      const inside = code[i][row] && code[i][row + 1];
      if (!inside && loose(before, block[0])) block.unshift('');
      if (!inside && loose(block.at(-1), after)) block.push('');
      rows[i][row].push(...block);
    }
    return {
      missed,
      sections: [...touched].map((i) => ({
        name: sections[i].name,
        body: rows[i]
          .flat()
          .join('\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim(),
      })),
    };
  }
  // 逐处列出替用户做的决定，序号与正文里出现的顺序一致。只取标记前面的那一句。
  function marks(sections) {
    const plain = (s) =>
      s
        .replace(/^[\s#>*+|-]+|\*\*|\|\s*$/g, '')
        .replace(/\s*\|\s*/g, ' · ')
        .trim();
    return sections.flatMap((s, section) =>
      s.body.split('\n').flatMap((line) =>
        line
          .split(MARK)
          .slice(0, -1)
          .map((part) => {
            const whole = plain(line.replaceAll(MARK, ''));
            if (kind(line) === 'table') {
              // 表格只取那一格，前面带上这一行是讲什么的。
              const row = (x) => plain(x.replace(/<br\s*\/?>/gi, '，')).split(' · '),
                all = row(line.replaceAll(MARK, '')),
                last = row(part).at(-1),
                head = all[0].length > 4 || all.length < 3 ? all[0] : all[0] + ' ' + all[1];
              const cell = all.find((x) => x.startsWith(last)) || last;
              return { section, name: s.name, text: head.includes(cell) ? whole : head + '：' + cell };
            }
            const last =
              plain(part)
                .match(/[^。；！？]+[。；！？]*$/)?.[0]
                .trim() || '';
            return { section, name: s.name, text: last.length >= 6 ? last : whole };
          }),
      ),
    );
  }
  function accept(sections, index) {
    let n = -1;
    return sections.map((s) => ({
      ...s,
      body: s.body.replace(/【待确认】/g, (mark) => (++n === index || index === 'all' ? '' : mark)),
    }));
  }
  function features(sections) {
    const now = sections.find((s) => s.name === '功能详细设计'),
      body = (now || sections.find((s) => s.name === '功能'))?.body || '';
    return body
      .split(/^(?=###(?!#)\s)/m)
      .filter((x) => (now ? /^###\s*F\d/i : /^###/).test(x))
      .map((text) => ({
        name: text
          .split('\n')[0]
          .replace(/^###\s*/, '')
          .replaceAll(MARK, '')
          .trim(),
        text: text.trim(),
      }));
  }
  function diff(before, after) {
    const a = before ? before.split('\n') : [],
      b = after ? after.split('\n') : [];
    const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--)
        table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    const out = [];
    let i = 0,
      j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) {
        out.push(['same', a[i++]]);
        j++;
      } else if (i < a.length && (j === b.length || table[i + 1][j] >= table[i][j + 1]))
        out.push(['del', a[i++]]);
      else out.push(['add', b[j++]]);
    }
    return out.filter(([, line]) => line.trim());
  }
  const clip = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…');
  // 去掉“帮我写一份 PRD”这类口令，剩下的才算项目内容。
  const substance = (s) =>
    String(s)
      .replace(/PRD|产品需求文档|评审稿|文档|初稿|草稿/gi, '')
      .replace(
        /你好|您好|在吗|谢谢|你觉得|可以|好的|是的|不知道|看看|测试|请问|请|帮我|给我|麻烦|直接|现在|开始|继续|执行|写一?[份个篇]?|起草|生成|输出|整理|新建|新项目|项目|怎么|如何|一下|一份|一个|吧|呢|啊|吗|的|我想|我要|想要|做/g,
        '',
      )
      .replace(/[\s\d.，。！？、；：,!?;:~～…“”"'「」《》()（）-]+/g, '');
  const command =
    /^(?:请为「.+」起草一份完整的 PRD|按刚才已定的需求直接写|根据项目记忆整理|查看全部信息|先跳过|我还没想好)/;
  // 旧对话里用户说过的话和做过的选择，按先后排列，越靠后越新。
  function said(p) {
    const rows = [],
      seen = new Set();
    for (const scope of [...(p.chatHistory || [])].reverse().concat(p)) {
      let round = 0;
      for (const t of Object.values(scope.threads || {})) {
        let question = '';
        for (const [who, text, meta] of (t.turns || []).slice(t.contextStart || 0)) {
          if (who === 'a' && typeof text === 'string') question = text;
          if (who !== 'u' || typeof text !== 'string') continue;
          round = meta?.round ?? round;
          let line = text.trim();
          const pick = line.match(/^我选择\s*[A-D]\s*「([\s\S]+)」/);
          if (pick) {
            const ask = question
              .split('\n')
              .map((x) => x.replace(/\*\*/g, '').trim())
              .find((x) => /[？?]/.test(x) && !/^选项/.test(x));
            line = (ask ? '问：' + clip(ask, 160) + '\n' : '') + '我选：' + pick[1];
          } else if (command.test(line) || substance(line).length < 4) continue;
          if (seen.has(line)) continue;
          seen.add(line);
          rows.push({ round, scope, text: clip(line, 3000) });
        }
      }
    }
    const order = new Map([...new Set(rows.map((r) => r.scope))].map((s, i) => [s, i]));
    return rows
      .sort((x, y) => order.get(x.scope) - order.get(y.scope) || x.round - y.round)
      .map((r) => r.text);
  }
  const talk = (m) => (m?.chat || []).filter((t) => t.who === 'u').map((t) => t.text);
  function material(p) {
    const old = said(p),
      idea = p.initialIdea && substance(p.initialIdea).length >= 4 ? [p.initialIdea] : [];
    return {
      said: [...new Set([...idea, ...old])],
      memory: (p.memory || []).filter((x) => x.value).map((x) => [x.title, x.value]),
      drafts: (p.outputs || []).filter((o) => o.prd || /PRD|产品需求文档/i.test(o.title || '')),
    };
  }
  // 只是提问或让人检查，没有提出要改什么。这种话不允许动正文。
  const asks = (s) =>
    /检查|挑.{0,4}(?:问题|毛病)|缺什么|(?:什么|哪些|没有|没)问题|为什么|什么意思|怎么看|合理吗|够不够|评价|还差什么|先做什么/.test(
      s,
    ) && !/改|补|删|加|去掉|换|精简|调整|更新|合并|写|按/.test(s);
  // —— 需求场景：动笔写 PRD 之前，和用户一个一个捋清楚 ——
  const FACETS = [
    ['who', '谁'],
    ['when', '什么时候'],
    ['now', '现在怎么做'],
    ['pain', '卡在哪'],
    ['want', '想要的结果'],
  ];
  // 说定的规则、数字和取舍有就记，没有不算缺。
  const PARTS = [...FACETS, ['note', '说定的']];
  const inScope = (s) => !s.scope || s.scope === '做';
  // guess 里的几项是助手推测的，用户没点头之前不算说清。
  const guessed = (s, k) => !!s.guess?.includes(k);
  // 一段话里的内容用户有没有说过。按两字一组比对，至少四成要能在 said 里找到。
  const grams = (s) => {
    const out = new Set();
    for (const run of s.toLowerCase().match(/[\u4e00-\u9fff]+|[a-z0-9.]+/g) || [])
      if (/^[a-z0-9.]/.test(run)) out.add(run);
      else
        for (const x of run.split(/[的了在是就都也和与及把被要会能]/))
          for (let i = 0; i < x.length - 1; i++) out.add(x.slice(i, i + 2));
    return out;
  };
  function grounded(text, said) {
    const want = [...grams(text)],
      has = grams(said);
    return !want.length || want.filter((g) => has.has(g)).length / want.length >= 0.4;
  }
  // 一个场景还差什么没想清楚。本期不做的不用细问。
  const sceneGaps = (s) =>
    inScope(s)
      ? [
          ...FACETS.filter(([k]) => !s[k] || guessed(s, k)).map(([, name]) => name),
          ...(s.scope ? [] : ['本期做不做']),
          ...(s.gap ? [s.gap] : []),
        ]
      : [];
  const scenesText = (scenes) =>
    scenes
      .map(
        (s) =>
          '【' +
          s.name +
          '】本期：' +
          (s.scope || '还没定') +
          '\n' +
          PARTS.filter(([k]) => k !== 'note' || s[k])
            .map(([k, name]) => name + '：' + (guessed(s, k) ? '猜：' + s[k] + '（用户还没确认）' : s[k] || '（还没说）')).join('\n') +
          (s.gap && inScope(s) ? '\n还差：' + s.gap : ''),
      )
      .join('\n\n');
  // changes 里没提到的场景和字段原样保留。
  function mergeScenes(scenes, changes) {
    const out = scenes.map((s) => ({ ...s }));
    for (const { from, name, drop, guess = [], ...rest } of changes) {
      const at = out.findIndex((s) => s.name === (from || name)),
        old = at < 0 ? {} : out[at];
      if (drop) {
        if (at >= 0) out.splice(at, 1);
        continue;
      }
      const next = { ...old, name, gap: '' };
      for (const [k, value] of Object.entries(rest)) if (value) next[k] = value;
      next.guess = (old.guess || []).filter((k) => !rest[k]).concat(guess);
      if (at < 0) out.push(next);
      else out[at] = next;
    }
    return out;
  }
  // 最多捋几轮。场景多就多几轮，但一直有个头。
  const scoutLimit = (x) =>
    Math.min(8, Math.max(5, (x?.scenes || []).filter(inScope).length + 3)) + (x?.extra || 0);
  // 用户明说不想再捋、要直接写。整句话都得是这个意思，“运营可以写备注”“不用问店长”是在回答问题。
  const hurry = (s) => {
    const parts = s
      .replace(/\s+(?=PRD)/gi, '')
      .split(/[\s，,。.！!；;、~～]+/)
      .map((x) => x.replace(/[吧了啊呀嘛哈]+$/, ''))
      .filter((x) => x && !/^(?:好|好的|行|可以|嗯+|算|算了|够|ok|就这样|就先这样|差不多|没|没有)$/i.test(x));
    const write =
        /^(?:你|那|就|现在|可以|先|直接|帮我|给我|开始|赶紧|快|马上)*(?:写|出|动笔)(?:出来|出|一版|一份|个|初稿|草稿|PRD|文档|给我|看看|再说|吧|了)*$/i,
      stop = /^(?:你|就|先|请)*(?:别|不用|不要|不想|不必|懒得)再?(?:问|捋|答)(?:我|问题|需求|场景|下去|这么多|那么多|这么细|了|吧)*$|^不(?:问|捋|答)$|^(?:先)?跳过(?:这步|这一步|捋需求)?$/;
    return parts.length > 0 && parts.every((x) => write.test(x) || stop.test(x));
  };
  // 从上传的资料里挑和这次要写的内容最相关的几段。放得下就给全文。
  function passages(p, query, limit) {
    const files = (p.ev || [])
      .map((e) => ({ title: e[1], text: String(e[5]?.original || e[3] || '').trim() }))
      .filter((f) => f.text);
    if (files.reduce((n, f) => n + f.text.length, 0) <= limit)
      return files.map((f) => ({ 资料: f.title, 内容: f.text }));
    const grams = (s) => {
      const out = new Set();
      for (const word of s.toLowerCase().match(/[\u4e00-\u9fff]+|[a-z0-9]{2,}/g) || [])
        if (/^[a-z0-9]/.test(word)) out.add(word);
        else for (let i = 0; i < word.length - 1; i++) out.add(word.slice(i, i + 2));
      return out;
    };
    const want = grams(query),
      chunks = [];
    files.forEach((f, file) => {
      let text = '';
      const push = () => text.trim() && chunks.push({ file, at: chunks.length, text: text.trim() });
      for (const line of f.text.split(/\n+/).flatMap((x) => x.match(/[\s\S]{1,600}/g) || [])) {
        if (text && text.length + line.length > 600) {
          push();
          text = '';
        }
        text += line + '\n';
      }
      push();
    });
    for (const c of chunks) {
      const has = grams(c.text);
      let hit = 0;
      for (const g of has) if (want.has(g)) hit++;
      c.score = hit / Math.sqrt(has.size + 20);
    }
    let used = 0;
    const kept = [];
    for (const c of [...chunks].sort((x, y) => y.score - x.score || x.at - y.at)) {
      if (used + c.text.length > limit) continue;
      used += c.text.length;
      kept.push(c);
    }
    return files
      .map((f, i) => ({
        资料: f.title + '（节选）',
        内容: kept
          .filter((c) => c.file === i)
          .sort((x, y) => x.at - y.at)
          .map((c) => c.text)
          .join('\n…\n'),
      }))
      .filter((f) => f.内容);
  }
  function hasIdea(p) {
    const m = material(p);
    return !!(
      m.said.length ||
      m.memory.length ||
      m.drafts.length ||
      p.ev?.length ||
      p.ok?.length ||
      talk(p.mainPrd).some((s) => substance(s).length >= 2)
    );
  }
  return {
    CORE,
    EXTRA,
    KEEP,
    ORDER,
    MARK,
    canon,
    tidy,
    split,
    join,
    heading,
    fenced,
    numbered,
    logTable,
    record,
    findSub,
    outline,
    merge,
    number,
    patch,
    marks,
    accept,
    features,
    diff,
    clip,
    substance,
    material,
    talk,
    asks,
    FACETS,
    PARTS,
    guessed,
    grounded,
    inScope,
    sceneGaps,
    scenesText,
    mergeScenes,
    scoutLimit,
    hurry,
    passages,
    hasIdea,
  };
})();
if (typeof module !== 'undefined') module.exports = PrdDoc;
