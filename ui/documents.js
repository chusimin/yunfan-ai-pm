'use strict';
// Each reader gets one Markdown document. Structured decisions remain the source for business checks.
const Documents = (() => {
  const titles = ['立项汇报', '产品需求文档（PRD）', '验收清单', '复盘记录'];
  function join(...parts) {
    return parts.filter(Boolean).join('\n\n');
  }
  function block(name, ...rows) {
    return rows.some(Boolean) ? join('## ' + name, ...rows) : '';
  }
  function chapterBase(p, key, pending) {
    const feature = key !== 'p';
    const f = feature ? p.fs[Number(key.slice(1))] : p;
    const values = (n) => (pending?.n === n ? pending.values : f.ok.includes(n) ? f.d[n] : []);
    const [who, pain, job] = values(0);
    const [one, two, three] = values(1);
    const [how, why, limit] = values(2);
    if (!feature) {
      const fact = (title) => p.memory.find((x) => x.title === title)?.value;
      const title = p.name + ' · 项目立项书';
      return {
        title,
        text: join(
          '# ' + title,
          block('背景与目标', who || fact('用户与问题'), pain || fact('项目目标')),
          block('首版范围', job || fact('首版范围')),
          block('选定做法', [one, two, three][pending?.choice ?? p.choice]),
          block('可行性与风险', how, why, limit && '**停止条件**　' + limit),
          p.ok.includes(3) && block('资源规划', resources(p)),
          p.dec && block('立项决定', p.dec, p.hist[0]?.[0] === p.dec ? p.hist[0][1] : ''),
        ),
      };
    }
    const mods =
      pending?.n === 3
        ? pending.add
          ? [...f.mods, pending.values]
          : [pending.values, ...f.mods.slice(1)]
        : f.ok.includes(3)
          ? f.mods
          : [];
    const title = f.name + ' · 功能设计';
    return {
      title,
      text: join(
        '# ' + title,
        block(
          '用户场景',
          [who, pain, job]
            .filter(Boolean)
            .join('。')
            .replace(/([。！？])。/g, '$1'),
        ),
        block(
          '目标与验收',
          one,
          two,
          three,
          (pending?.n === 1 || f.ok.includes(1)) &&
            (pending?.quality ?? f.criteria) &&
            '**AI 质量**　' + (pending?.quality ?? f.criteria),
          (pending?.n === 1 || f.ok.includes(1)) &&
            (pending?.fallback ?? f.fallback) &&
            '**异常接管**　' + (pending?.fallback ?? f.fallback),
        ),
        block(
          '方案与取舍',
          how,
          why,
          limit,
          how &&
            '**' +
              (pending?.prio != null ? 'P' + pending.prio : f.prio) +
              '** · 研发估算 ' +
              (pending?.days ?? f.days) +
              ' 人天',
        ),
        block(
          '模块设计',
          ...mods.map(([name, rule, fail, test]) =>
            join('### ' + name, rule, '**异常处理**　' + fail, '**验收**　' + test),
          ),
        ),
      ),
    };
  }
  function resources(p) {
    return join(
      '预计共需 ' +
        p.budget.reduce((a, b) => a + Number(b), 0) +
        ' 人天。其中' +
        p.budget.map((v, i) => ['产品', '研发', '测试', '业务'][i] + ' ' + v + ' 人天').join('，') +
        '。',
      p.time,
      p.spend,
      p.dep,
    );
  }
  function projectBase(p, n, tests) {
    const title = p.name + (n === 1 && p.version ? ' · ' + p.version : '') + ' · ' + titles[n],
      selected = p.fs.filter((x) => x.in);
    const content = [
      () =>
        join(
          p.ok.includes(0) && p.d[0].filter(Boolean).join('\n\n'),
          p.ok.includes(1) && block('选定做法', p.d[1][p.choice]),
          p.ok.includes(3) && block('资源申请', resources(p)),
          p.ok.includes(2) && block('风险与停止条件', ...p.d[2]),
          block('证据', ...p.ev.map((x) => x[1] + ' · ' + x[2])),
        ),
      () =>
        join(
          block(
            '项目目标',
            p.hist.find((x) => x[0] === '正式立项')?.[2] ||
              (p.ok.includes(0) && p.d[0][1]) ||
              p.memory.find((x) => x.title === '项目目标')?.value,
          ),
          block('版本范围', p.notes, selected.map((x) => x.name).join('、')),
          ...selected.map((f) => chapter(p, 'f' + p.fs.indexOf(f)).text.replace(/^(#{1,4}) /gm, '#$1 ')),
        ),
      () =>
        tests
          .map(([name, detail], i) =>
            join(
              '## T' + (i + 1) + ' · ' + name,
              '**' + ['待验证', '通过', '未通过'][p.test[i] || 0] + '**',
              detail,
            ),
          )
          .join('\n\n'),
      () => p.results.map(([key, result, next]) => block(key, result, '下一步　' + next)).join('\n\n'),
    ][n]();
    return { title, text: join('# ' + title, content) };
  }
  function page(p, id, doc) {
    const edit = p.pages?.[id];
    if (!edit) return { ...doc, pageId: id, base: doc.text };
    // Keep hand edits when a structured decision changes another section.
    const sections = (s) => s.split(/(?=^## )/m);
    let text = edit.text;
    const next = sections(doc.text);
    const prior = sections(edit.base);
    if (edit.base !== doc.text) {
      const heading = (s) => s.split('\n')[0].trim();
      for (const block of next) {
        const old = prior.find((x) => heading(x) === heading(block));
        if (old?.trim() === block.trim() || !block.startsWith('## ')) continue;
        if (old && text.includes(old.trim())) text = text.replace(old.trim(), () => block.trim());
        else if (!text.includes(block.trim())) text = join(text, block.trim());
      }
      for (const block of prior)
        if (
          block.startsWith('## ') &&
          !next.some((x) => heading(x) === heading(block)) &&
          text.includes(block.trim())
        )
          text = text.replace(block.trim(), '');
    }
    return { ...doc, text: text.trim(), pageId: id, base: doc.text, edited: true };
  }
  function chapter(p, key, pending) {
    return page(p, 'chapter-' + key, chapterBase(p, key, pending));
  }
  function projectDoc(p, n, tests) {
    return page(p, 'report-' + n, projectBase(p, n, tests));
  }
  function prd(p, key) {
    if (key === 'v:' + p.version) return projectDoc(p, 1, []);
    if (/^f\d+$/.test(key) && p.fs[+key.slice(1)]) {
      const doc = chapter(p, key),
        title = p.fs[+key.slice(1)].name + ' · 功能 PRD';
      const body = doc.text.replace(/^# [^\n]+\n?/, '').trim();
      return page(p, 'prd-' + key, { title, text: join('# ' + title, body) });
    }
    if (!/^v:V\d+(\.\d+){0,3}$/i.test(key)) throw Error('请选择本项目中的功能或版本');
    const title = p.name + ' · ' + key.slice(2) + ' · PRD';
    return page(p, 'prd-' + key, { title, text: '# ' + title });
  }
  return { titles, chapter, projectDoc, prd };
})();
if (typeof module !== 'undefined') module.exports = Documents;
