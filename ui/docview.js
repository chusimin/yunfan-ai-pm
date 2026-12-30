'use strict';
// 把一章 Markdown 画成文档。每个可以直接改的地方都记着它在正文里的行号。
const DocView = (() => {
  const E = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const BR = /<br\s*\/?>/gi;
  const languages = { markdown: '提示词', md: '提示词', json: 'JSON', '': '代码' };
  function inline(text) {
    const kept = [];
    const keep = (html) => '\u0001' + (kept.push(html) - 1) + '\u0002';
    let s = String(text)
      .replace(/`([^`]+)`/g, (_, x) => keep('<code>' + E(x) + '</code>'))
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, name, url) => keep(link(url, name)))
      .replace(/https?:\/\/[^\s<>"'，。；、）)】|]+/g, (url) => keep(link(url, url)))
      .replace(BR, () => keep('<br>'));
    s = E(s)
      .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_\n]+)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*\s][^*\n]*)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    return s.replace(/\u0001(\d+)\u0002/g, (_, i) => kept[i]);
  }
  const link = (url, name) =>
    '<a class="docLink" role="link" tabindex="0" data-do="main.link:' + E(url) + '" title="' + E(url) + '">' + E(name) + '</a>';
  const cells = (line) =>
    line
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.replaceAll('\\|', '|').trim());
  // 一个汉字算 1，字母和数字大约占一半宽。
  const wide = (s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 255 ? 1 : 0.56), 0);
  const plainSize = (s) => Math.max(...s.split(BR).map((x) => wide(x.replace(/【待确认[^】]*】|[*`]/g, '').trim())));
  // 单元格里分条的内容，每条单独一行。
  const cellHtml = (s) => {
    const rows = s.split(BR);
    return rows.length < 2
      ? inline(s)
      : rows
          .map((x) => {
            const m = x.trim().match(/^(?:[-•·]|(\d+)[.、)])\s*(.+)$/);
            return m
              ? '<span class="cellItem"><i>' + (m[1] ? m[1] + '.' : '•') + '</i><span>' + inline(m[2]) + '</span></span>'
              : '<span class="cellLine">' + inline(x) + '</span>';
          })
          .join('');
  };
  function table(lines, at) {
    const head = cells(lines[0]),
      body = lines.slice(2).map(cells),
      size = head.map((h, c) => Math.max(plainSize(h), ...body.map((r) => plainSize(r[c] || ''))));
    // 短的列不换行，富余的宽度留给写内容的那一列。
    const short = size.map((n) => n <= 8);
    if (short.every(Boolean)) {
      const main = head.findIndex((h) => /内容|说明|描述|备注/.test(h));
      if (main < 0) short.fill(false);
      else short[main] = false;
    }
    const cls = (c) => (short[c] ? ' class="tight"' : size[c] > 34 ? ' class="roomy"' : '');
    const row = (list, tag, ln) =>
      '<tr>' +
      head
        .map(
          (_, c) =>
            '<' +
            tag +
            cls(c) +
            ' data-ln="' +
            ln +
            '" data-col="' +
            c +
            '">' +
            cellHtml(list[c] || '') +
            '</' +
            tag +
            '>',
        )
        .join('') +
      '</tr>';
    return (
      '<div class="docTable"><table><thead>' +
      row(head, 'th', at) +
      '</thead><tbody>' +
      body.map((r, i) => row(r, 'td', at + 2 + i)).join('') +
      '</tbody></table></div>'
    );
  }
  function quote(lines, at) {
    const rows = lines.map((x) => x.replace(/^\s*>\s?/, '').replace(/^\[!\w+\]\s*/, ''));
    const icon = rows[0].match(/^\s*(\p{Extended_Pictographic}\uFE0F?)\s*/u);
    const body = rows
      .map((x, i) => {
        const text = i || !icon ? x : x.slice(icon[0].length);
        return text.trim() ? '<p data-ln="' + (at + i) + '">' + inline(text.replace(/^[-*]\s+/, '• ')) + '</p>' : '';
      })
      .join('');
    if (!icon) return '<blockquote>' + body + '</blockquote>';
    const tone = { '⚠': 'warn', '❗': 'warn', '✅': 'good', '💡': 'idea' }[icon[1].replace('\uFE0F', '')] || 'pin';
    return '<aside class="callout ' + tone + '"><i>' + icon[1] + '</i><div>' + body + '</div></aside>';
  }
  function code(lang, text) {
    const copy = '<button type="button" class="mini ghost" data-do="main.copyCode">复制</button>';
    if (lang === 'mermaid')
      return (
        '<figure class="chart" data-src="' + E(text) + '">' + (drawn.get(text) || '<p class="dim">正在画流程图…</p>') + '</figure>'
      );
    return (
      '<div class="codeBox"><div class="codeHead"><span>' +
      E(languages[lang] ?? lang) +
      '</span>' +
      copy +
      '</div><pre><code>' +
      E(text) +
      '</code></pre></div>'
    );
  }
  function html(body, { num = 0, live = false } = {}) {
    const lines = body.split('\n'),
      out = [],
      stack = [];
    let sub = 0;
    const close = (depth = 0) => {
      while (stack.length > depth) out.push('</li></' + stack.pop().tag + '>');
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i],
        trim = line.trim();
      const fence = trim.match(/^(`{3,}|~{3,})\s*([\w-]*)/);
      if (fence) {
        close();
        const rows = [];
        let end = i + 1;
        while (end < lines.length && !lines[end].trim().startsWith(fence[1])) rows.push(lines[end++]);
        const lang = fence[2].toLowerCase();
        out.push(
          live && lang === 'mermaid' ? '<figure class="chart"><p class="dim">正在画流程图…</p></figure>' : code(lang, rows.join('\n')),
        );
        i = end;
        continue;
      }
      const item = line.match(/^(\s*)(?:([-*+])|(\d+)[.)、])\s+(.+)/);
      if (item) {
        const depth = item[1].replace(/\t/g, '  ').length,
          tag = item[2] ? 'ul' : 'ol';
        while (stack.length && depth < stack.at(-1).depth) close(stack.length - 1);
        const same = stack.at(-1);
        if (!same || depth > same.depth + 1) {
          stack.push({ tag, depth });
          out.push('<' + tag + (item[3] > 1 ? ' start="' + item[3] + '"' : '') + '>');
        } else if (same.tag !== tag) {
          close(stack.length - 1);
          stack.push({ tag, depth });
          out.push('<' + tag + (item[3] > 1 ? ' start="' + item[3] + '"' : '') + '>');
        } else out.push('</li>');
        out.push(
          '<li><span data-ln="' + i + '">' + inline(item[4].replace(/^\[ \]/, '☐').replace(/^\[x\]/i, '☑')) + '</span>',
        );
        continue;
      }
      if (!trim) {
        // 列表各项之间的空行不拆开列表。
        if (!/^\s*(?:[-*+]|\d+[.)、])\s/.test(lines[i + 1] || '')) close();
        continue;
      }
      close();
      const head = trim.match(/^(#{1,6})\s*(.+)/);
      if (head) {
        const level = Math.min(Math.max(head[1].length, 3), 5);
        let name = head[2];
        if (level === 3) {
          name = PrdDoc.canon(name);
          if (num && !/^F\d/i.test(name)) name = num + '.' + ++sub + ' ' + name;
        }
        out.push('<h' + level + (level === 3 ? ' data-sub="' + E(name) + '"' : '') + '>' + inline(name) + '</h' + level + '>');
        continue;
      }
      if (/^(-{3,}|\*{3,})$/.test(trim)) {
        out.push('<hr>');
        continue;
      }
      if (/^>/.test(trim)) {
        const rows = [line];
        while (/^\s*>/.test(lines[i + rows.length] || '')) rows.push(lines[i + rows.length]);
        out.push(quote(rows, i));
        i += rows.length - 1;
        continue;
      }
      if (line.includes('|') && /^\s*\|?\s*:?-+:?\s*(?:\|[ |:-]*)?$/.test(lines[i + 1] || '') && /-/.test(lines[i + 1])) {
        const rows = [line];
        while (lines[i + rows.length]?.includes('|')) rows.push(lines[i + rows.length]);
        out.push(table(rows, i));
        i += rows.length - 1;
        continue;
      }
      out.push('<p data-ln="' + i + '">' + inline(line) + '</p>');
    }
    close();
    return out.join('');
  }

  // —— 流程图 ——
  const drawn = new Map(); // 画过的图直接复用，翻页和改字时不闪。
  let loading;
  const load = () =>
    (loading ??= new Promise((done, fail) => {
      const tag = document.createElement('script');
      tag.src = 'vendor/mermaid.min.js';
      tag.onload = () => {
        window.mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          htmlLabels: false,
          flowchart: { htmlLabels: false, curve: 'basis', nodeSpacing: 26, rankSpacing: 30, padding: 9, useMaxWidth: true },
          themeVariables: {
            fontFamily: '-apple-system, "PingFang SC", sans-serif',
            fontSize: '13px',
            primaryColor: '#eef3ff',
            primaryBorderColor: '#8fa6ea',
            primaryTextColor: '#1f2329',
            lineColor: '#8f959e',
            edgeLabelBackground: '#ffffff',
          },
        });
        done(window.mermaid);
      };
      tag.onerror = () => {
        loading = null;
        fail(Error('流程图组件没有加载成功'));
      };
      document.head.appendChild(tag);
    }));
  // 模型常漏掉引号，文字里带括号、斜杠时就画不出来。这里统一补上。
  function repair(src) {
    const quoted = (s) => '"' + s.trim().replace(/^"|"$/g, '').replace(/"/g, '”') + '"';
    return src
      .split('\n')
      .filter((line) => !/^\s*(?:style|classDef|class|linkStyle|click)\s/.test(line))
      .map((line, i) =>
        i === 0 && /^\s*(?:graph|flowchart)/.test(line)
          ? line
          : line
              .replace(/-->\s*\|([^|]*)\|/g, (_, s) => '-->|' + quoted(s) + '|')
              .replace(/--\s+([^->|]+?)\s+-->/g, (_, s) => '-->|' + quoted(s) + '|')
              .replace(/\b([A-Za-z]\w*)\(\[(.+?)\]\)/g, (_, id, s) => id + '([' + quoted(s) + '])')
              .replace(/\b([A-Za-z]\w*)\[(?![[(/])(.+?)\](?=\s*(?:$|-|;|&|=))/g, (_, id, s) => id + '[' + quoted(s) + ']')
              .replace(/\b([A-Za-z]\w*)\{(?!\{)(.+?)\}(?=\s*(?:$|-|;|&|=))/g, (_, id, s) => id + '{' + quoted(s) + '}')
              .replace(/\b([A-Za-z]\w*)\((?![[(])([^"].*?)\)(?=\s*(?:$|-|;|&|=))/g, (_, id, s) => id + '(' + quoted(s) + ')'),
      )
      .join('\n');
  }
  let serial = 0;
  async function draw(root = document) {
    for (const box of root.querySelectorAll('.chart[data-src]')) {
      const src = box.dataset.src;
      if (!drawn.has(src)) {
        let svg;
        try {
          const lib = await load();
          ({ svg } = await lib.render('chart' + ++serial, repair(src)));
        } catch (e) {
          document.querySelectorAll('[id^="dchart"]').forEach((x) => x.remove());
          svg =
            '<div class="chartFault"><p>这张流程图的写法有问题，没画出来。</p>' +
            '<button type="button" class="mini secondary" data-do="main.fixChart">让助手重画</button><pre>' +
            E(src) +
            '</pre></div>';
          console.warn('流程图没画出来：' + String(e.message).split('\n')[0]);
        }
        drawn.set(src, svg);
      }
      if (box.isConnected && box.dataset.src === src) box.innerHTML = drawn.get(src);
      box.dataset.ready = '1';
    }
  }
  // 复制到别的文档时，流程图换成图片。
  async function picture(box) {
    const svg = box.querySelector('svg');
    if (!svg) return null;
    const { width, height } = svg.viewBox.baseVal,
      copy = svg.cloneNode(true);
    copy.setAttribute('width', width);
    copy.setAttribute('height', height);
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { src: canvas.toDataURL('image/png'), width: Math.round(width) };
  }
  return { html, inline, cells, draw, picture, repair };
})();
if (typeof module !== 'undefined') module.exports = DocView;
