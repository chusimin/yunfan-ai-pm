'use strict';
const Advisor = (() => {
  function intent(s) {
    if (/^(?:我选择|采用方案|我选)[ A-D一二三四]/.test(s)) return 'selection';
    const describing =
      /(?:在|当|用户|同事|研究员|我|他们).{0,12}(?:写|整理|修改|看|读)(?:报告|文档|PRD|需求|立项书)(?:时|的时|期间|总要|往往|经常|会|需要|很)/i.test(
        s,
      ) && !/(?:帮我|请你|请|现在|麻烦|给我).{0,8}(?:写|生成|起草|整理|输出)/.test(s);
    const writing =
      /(?:写|起草|生成|修改|修订|更新|输出|整理|改写|编制|补全|拟|完善|撰写).{0,35}(?:立项书|文档|报告|方案书|功能设计|汇报|PRD|MRD|BRD|Markdown|\.md)|(?:文档|立项书|PRD|MRD|BRD|报告|Markdown).{0,40}(?:写清楚|写出来|写一|起草|改写|展开写)/is.test(
        s,
      );
    const advise =
      /怎么做比较好|有哪些选择|怎么判断|怎么衡量|该怎么办|帮我想想|不懂|听不懂|太专业|说人话|看不懂|不太明白|没想|想不清|不清楚|没主意|不知道|不确定|拿不准|纠结|给.{0,10}(建议|选项|思路|备选|选择|推荐)|推荐|你觉得|你怎么看|你建议|如何选|怎么选|怎么定|哪些方案|帮我判断|要不要|该不该|难以决定|帮我决策|有什么建议/.test(
        s,
      );
    if (
      ((!describing && writing) ||
        /^(?:帮我|请)?(?:把)?(?:这篇|这份|上面这份|当前)(?:稿子|文档|文章).*(?:改|补|写|润色)/.test(s)) &&
      !/(?:不|别|无需|不要)(?:急着|用|先|帮我)?(?:写|生成|做|起草|整理)/.test(s) &&
      !/(怎么写|如何写|该写|要不要写)/.test(s)
    )
      return 'document';
    return advise ? 'advice' : '';
  }
  const guidance =
    '普通对话先用一句话回答，再给最多三个短要点。专业词第一次出现就用生活中的例子解释。凡是给用户做选择，只给3至4个不同选项，每行“选项 A｜具体做法｜好处和代价”。优先遵守本段，即使方法里规定了追问清单。默认对方第一次做产品。像同事聊天，用短句、具体例子，不要考用户。不要说基线、颗粒度、口径、闭环、MVP 等行话。比如把“验收指标的基线是什么”换成“现在找一段原话大概要多久？” 先解释为什么值得做，能继续就直接帮忙。只有会改变方向时才问一个容易回答的问题，同时给出可选答案和“不知道也可以”的做法。不重复问已说过的事。用户拿不准时先推荐一个起点，说明好处和代价。明确区分“已确定”和“我的建议”。只有用户明确说过或已采纳的内容才可放入正文、values 与项目结论。你的建议、其他备选、猜测、未知数字、待验证和追问只在对话里说。用户选了一个只采用该项，不顺带采纳其他内容。';
  const format =
    '先用一两句话说明建议及依据。接着逐行写出 3 至 4 个具体选择，推荐项排第一。严格按格式“选项 A｜具体做法｜好处和代价”，B、C 等同。每项最好不超过两句话。不要用表格或代码块包裹选项。';
  const documentFormat =
    '本次必须严格分区回复，格式为 <正文># 文档标题\\n\\n完整 Markdown 内容</正文><建议>给用户的提示</建议>。正文只写用户明确告诉你的事实、已定要求和主动采纳的决定。可以润色和组织整篇，禁止加入未采纳的建议、假设、未选方案、待定项和问题。结论少就写短，完全没有已定信息时正文留空。建议只放在正文标签外的建议区，无建议时留空。信息不足时在建议区给出可以直接选的下一步。不要用代码块包裹标签。';
  function undecided(s) {
    return s.split('\n').some((row) => {
      const line = row.replace(/^[\s#>*+|\-_\d.、)]+/, '');
      return /^(?:我的建议|助手建议|建议|推荐方案|备选|选项\s*[A-D]|待验证|待确认|待决定|假设)|(?:我建议|建议先|可以考虑|我推荐|不妨先|尚未确定|有待确认|待验证|供你选择)|[？?]\s*$/.test(
        line,
      );
    });
  }
  // Only explicitly separated document content is eligible for storage or handoff.
  function splitReply(raw) {
    const match = raw.trim().match(/^<正文>([\s\S]*?)<\/正文>(?:\s*<建议>([\s\S]*?)<\/建议>)?$/);
    const text = markdown(match?.[1]);
    if (!match || /<\/?(正文|建议)>/.test(text) || undecided(text))
      return { text: '', advice: raw.replace(/<\/?(正文|建议)>/g, '\n').trim() };
    return { text, advice: match[2]?.trim() || '' };
  }
  // Rephrase common jargon-heavy follow-up questions without rewriting documents or option text.
  function friendly(text) {
    if (/^\s*(?:#{1,6} |\||\x60{3})/m.test(text) || !/[？?]/.test(text) || options(text).length) return text;
    let asked = false;
    return text
      .split(/(?<=[。！？?\n])/)
      .map((part) => {
        if (!/[？?]/.test(part)) return part;
        if (asked) return part.endsWith('\n') ? '\n' : '';
        asked = true;
        const question = part.trim();
        if (/基线|统计口径|指标口径|北极星指标|量化指标|收益阈值/.test(question)) {
          if (/耗时|时长|提效|时间/.test(question))
            return '现在做一次大概要多久？不知道也没关系，可以先找个人试一次，记下时间。';
          return '你最想看到什么变化？比如，大家能更快做完，或者返工更少。拿不准的话，我们可以先观察一次。';
        }
        if (/MVP|最小可行|最小闭环|范围边界/i.test(question))
          return '如果第一版只做一件事，你最想先解决哪个麻烦？也可以让我先推荐。';
        if (/目标用户画像|核心客群|用户分层/.test(question))
          return '谁最常遇到这个麻烦？想一个身边的人就行。';
        if (/验收口径|验收阈值|成功判据/.test(question))
          return '看到什么结果，你就觉得它做对了？可以举一个例子。';
        return part;
      })
      .join('')
      .trim();
  }
  function markdown(s) {
    let text = String(s || '')
      .trim()
      .replace(/\r\n?/g, '\n');
    if (!text.includes('\n') && /\\n(?:\\n|#|\||[-*] )/.test(text)) text = text.replace(/\\n/g, '\n');
    return text
      .replace(/^~{3}(?:markdown|md)\s*\n([\s\S]+)\n~{3}$/i, '$1')
      .replace(/^\x60{3}(?:markdown|md)[ \t]*\n([\s\S]+)\n\x60{3}$/i, '$1')
      .trim();
  }
  function options(text) {
    const found = [];
    const lines = markdown(text).split('\n');
    const choosing =
      /怎么选|选项|(?:几个|以下|三种|四种|这些|推荐|备选)方案|选择|选一个|更想|哪种|哪一|选哪|可以选|推荐|备选/.test(
        text,
      );
    let fence = false;
    for (const line of lines) {
      if (/^\s*(?:\x60{3}|~~~)/.test(line)) {
        fence = !fence;
        continue;
      }
      if (fence) continue;
      const s = line.replace(/\*\*/g, '').replace(/^\s*(?:[-*+>]\s*)?/, '');
      let m = s.match(
        /^(?:选项|方案|选择)?\s*[（(]?([A-D一二三四1-4])(?:[)）.、:：|｜．]\s*|\s+)(.{1,540})$/i,
      );
      if (!m && choosing && /^\s*[-*+]\s+/.test(line) && found.length < 4)
        m = [null, 'ABCD'[found.length], s];
      if (!m || (!/[A-D]/i.test(m[1]) && !choosing)) continue;
      const key = 'ABCD'['一二三四'.indexOf(m[1])] || 'ABCD'[Number(m[1]) - 1] || m[1].toUpperCase();
      const [title, ...rest] = m[2].split(/\s*(?:[|｜：:]|——| — )\s*/);
      if (!title.trim() || found.some((x) => x.key === key)) continue;
      found.push({ key, title: title.trim(), detail: rest.join('，'), line });
    }
    return found.length >= 2 ? found : [];
  }
  function missing(value) {
    if (typeof value !== 'string') return true;
    const s = value
      .replace(/[（(](?:来源|依据|参考)[:：][^）)]*[）)]/g, '')
      .replace(/[\s*_\[\]【】。！!…]/g, '');
    return (
      !s ||
      undecided(s) ||
      /待(?:用户|进一步)?(?:补充|完善|填写|确认|定|明确|选择|讨论|核实|澄清)|(?:暂|尚|还)?未(?:确定|定|明确|提供|补充|填写|选择|给出|决定)|不清楚|不确定|没想好|不知道|说不准|拿不准|^(?:未知|暂无|不详|待填|待完善|待提供|待用户补充|待用户确认|待用户选择|待进一步明确|暂缺|缺失|未填|待定|尚不明确|待核实|空|无信息|用户任务|[—-]+|TBD|TODO|N\/A|null|undefined)$/i.test(
        s,
      )
    );
  }
  function gap(values, labels) {
    return labels.findIndex((label, i) => missing(values[i]) || values[i].trim() === label);
  }
  function tasks(list) {
    if (!Array.isArray(list)) return [];
    const items = [
      ...new Set(
        list
          .filter((v) => typeof v === 'string' && v.length >= 4 && v.length <= 100 && !missing(v))
          .map((v) => v.trim()),
      ),
    ].slice(0, 4);
    return items.length >= 2 ? items : [];
  }
  return {
    missing,
    gap,
    tasks,
    intent,
    guidance,
    format,
    options,
    markdown,
    documentFormat,
    splitReply,
    friendly,
    undecided,
  };
})();
if (typeof module !== 'undefined') module.exports = Advisor;
