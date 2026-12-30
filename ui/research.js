'use strict';
let studyJob = null;
function researchBox() {
  return (
    '<div id="dropStudy">' +
    B(I('plus') + ' 拖入录音或文档，或点这里选择', 'study.add', 'secondary') +
    '<p class="dim">支持多选 · MP3、M4A、WAV、Word、PDF、TXT、Markdown 等。<br>录音在本机转写。' +
    (config.enabled
      ? '文字将发送给已配置的模型，每约 1.6 万字一次请求。'
      : '原文保存在当前项目，开启模型后可以一键分析。') +
    '</p><input type="file" hidden multiple id="filesStudy" accept=".mp3,.wav,.m4a,.aif,.aiff,.flac,.ogg,.aac,.webm,.mp4,.docx,.doc,.txt,.md,.markdown,.pdf,.srt,.vtt,.csv,.rtf"></div>'
  );
}
function studyState(label) {
  let box = $('#studyState');
  if (!box) {
    box = document.createElement('div');
    box.id = 'studyState';
    box.role = 'status';
    document.body.appendChild(box);
  }
  box.innerHTML = E(label) + B('停止', 'study.stop', 'secondary mini');
}
window.yunfan.researchProgress(({ record, step, count }) => {
  if (studyJob?.record === record) studyState('整理调研发现 · 第 ' + step + ' / ' + count + ' 段');
});
function findingsMD(name, findings) {
  const grouped = new Map();
  for (const x of findings) {
    if (!grouped.has(x.category)) grouped.set(x.category, []);
    grouped.get(x.category).push(x.summary + '\n\n> ' + x.quote + '　〔原文 ' + x.line + '〕');
  }
  return ['# ' + name, ...[...grouped].map(([key, rows]) => '## ' + key + '\n\n' + rows.join('\n\n'))].join(
    '\n\n',
  );
}
function researchDocument(row) {
  const data = row[5],
    doc = {
      title: row[1],
      text: row[3],
      source: row[2] + ' · ' + (data.status || '原文已保存'),
      ref: { study: data.id },
      tail:
        '<div class="cluster">' +
        B('重新分析', 'study.retry', 'secondary mini') +
        Pgo('全部调研', 'research', 'ghost mini') +
        '</div><details class="studyOriginal"><summary>查看原始文字 · ' +
        data.original.length +
        ' 字</summary><pre class="mdRaw">' +
        E(
          data.original
            .split(/\n+/)
            .flatMap((s) => s.match(/.{1,500}/gu) || [])
            .filter((s) => s.trim())
            .map((s, i) => '[' + (i + 1) + '] ' + s.trim())
            .join('\n'),
        ) +
        '</pre></details>',
    };
  mdPreview = doc;
  return markdownPage(doc);
}
function studyAction(cmd) {
  if (cmd === 'study.stop') {
    if (studyJob) {
      studyJob.stop = true;
      window.yunfan.cancel();
    }
    return;
  }
  if (studyJob || busy) return;
  if (cmd === 'study.add') $('#filesStudy')?.click();
  if (cmd === 'study.retry' && P.ev[a]?.[5]) importStudies([null], P.ev[a]);
}
async function importStudies(files, existing) {
  if (!files.length || !P || studyJob || busy || S.out) return;
  const p = P,
    job = (studyJob = {});
  let latest,
    failed = [];
  try {
    for (const file of files) {
      if (job.stop || P !== p || S.out) break;
      try {
        let row = existing;
        if (!row) {
          if (file.size > 200 * 1024 ** 2) throw Error('文件超过 200 MB。');
          studyState('本机读取或转写 · ' + file.name);
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (job.stop) break;
          const result = await window.yunfan.extract({ id: p.id, name: file.name, bytes });
          if (job.stop || S.out || P !== p) break;
          if (result.error) throw Error(result.error);
          const title = file.name.replace(/\.[^.]+$/, '');
          row = [
            v === 'research' && +a ? +a - 1 : 0,
            title,
            file.name,
            '# ' + title + '\n\n' + result.text,
            '用户场景',
            {
              id: crypto.randomUUID(),
              original: result.text,
              audio: result.audio,
              status: result.audio ? '本机转写完成' : '原文已保存',
            },
          ];
          p.ev.unshift(row);
          change('导入调研 · ' + file.name, p);
        }
        const data = row[5];
        latest = row;
        job.record = data.id;
        if (config.enabled) {
          studyState('根据原文整理发现…');
          const result = await window.yunfan.analyse({ id: p.id, record: data.id });
          if (job.stop || S.out || P !== p) break;
          if (result.error) {
            data.status = '保留原文 · ' + result.error;
            save();
            throw Error(result.error);
          }
          if (existing) (data.previous ??= []).push(row[3]);
          row[3] = findingsMD(row[1], result.findings);
          data.status = '已整理 ' + result.findings.length + ' 条发现 · ' + config.model;
          change('分析调研 · ' + row[1], p);
        }
      } catch (e) {
        failed.push((file?.name || '') + ' ' + e.message);
      }
    }
  } finally {
    studyJob = null;
    $('#studyState')?.remove();
    if (p === P && !S.out) {
      if (latest) nav(rel('evidence', p.ev.indexOf(latest)));
      if (failed.length) setTimeout(() => toast(failed.join(' / ')), 150);
      else if (job.stop) toast('已停止，已读取的内容保留在项目中');
    }
  }
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'filesStudy') {
    const files = [...e.target.files];
    e.target.value = '';
    importStudies(files);
  }
});
for (const type of ['dragover', 'drop'])
  document.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if (type !== 'drop') return;
    if (!P || P.stage === 7 || S.out) return toast('请先打开一个项目');
    if (assistantViews.includes(v)) return addMaterials([...e.dataTransfer.files]);
    if (v !== 'research') return toast('请到项目总览页拖入资料。');
    importStudies([...e.dataTransfer.files]);
  });
