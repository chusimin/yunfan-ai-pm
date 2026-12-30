const { app, dialog } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yunfan-test-'));
app.setPath('userData', root);
console.log('Isolated test', root);
let decisions = 0;
dialog.showMessageBox = async () => ({ response: decisions++ === 0 ? 0 : 1, checkboxChecked: true });
dialog.showSaveDialog = async () => ({ filePath: path.join(root, 'export.md') });
dialog.showOpenDialog = async () => ({ filePaths: [path.resolve('skills/SKILL.md')] });
dialog.showErrorBox = (t, m) => {
  console.error(t, m);
  app.exit(1);
};
let sampleReview = false;
let errors = [],
  requests = [];
// Inject a transport failure before any bytes reach the local model. Never
// intercept a real endpoint or send any project data outside this test.
let breakConnections = 0,
  failedAttempts = 0;
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (
    breakConnections &&
    url === 'http://127.0.0.1:' + server.address().port + '/v1/chat/completions' &&
    !JSON.parse(options.body).messages[0].content.includes('任务路由器')
  ) {
    failedAttempts++;
    breakConnections--;
    throw new TypeError('fetch failed', { cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } });
  }
  return originalFetch(url, options);
};
const server = http.createServer(async (req, res) => {
  let data = '';
  for await (const chunk of req) data += chunk;
  let { messages: m, tools } = JSON.parse(data);
  requests.push(m);
  const main = require('./docs-fixture.cjs')(m);
  if (main) return res.end(JSON.stringify({ choices: [{ message: { content: main.content } }] }));
  if (m.at(-1)?.role === 'tool') await new Promise((done) => setTimeout(done, 750));
  if (m[0].content.includes('任务路由器') && JSON.parse(m[1].content).message === '停止测试')
    await new Promise((done) => setTimeout(done, 650));
  if (m[0].content.includes('任务路由器') && JSON.parse(m[1].content).message === '错误测试') {
    res.writeHead(503);
    res.end();
    return;
  }
  const intake = m[0].content.includes('提取名称');
  let message = { content: 'OK' };
  if (m[0].content.includes('taskOptions') && JSON.parse(m[1].content).message === '做美团文案生成项目') {
    message.content = JSON.stringify({ reply: '这份文案主要帮谁？', values: [] });
  } else if (
    m[0].content.includes('taskOptions') &&
    JSON.parse(m[1].content).message.startsWith('已定范围：')
  ) {
    message.content = JSON.stringify({
      reply: '请核对',
      values: ['商家手写耗时', '节省撰写时间', '生成菜品介绍'],
    });
  } else if (m[0].content.includes('PRD 写作前的事实核对员')) {
    const { context: c, message: q } = JSON.parse(m[1].content);
    if (sampleReview) {
      message.content = JSON.stringify(
        q.includes('我选择') || q.includes('评审稿')
          ? {
              ok: true,
              project: c.project,
              scope: c.prd.version,
              task: '运营输入菜名后核对有出处的介绍',
              acceptance: '关键事实准确率至少 85%，没有资料不生成',
              conflict: '',
            }
          : q.includes('菜名')
            ? {
                ok: false,
                question: '按哪一组分数占比验收？',
                choices: [
                  '优先减少写错：事实 40%、完整性 20%、流畅度 15%、地域特色 15%、字数 10%',
                  '五项同样重要',
                  '以地域特色为主',
                ],
              }
            : { ok: false, question: '谁会用它做什么，看到什么结果算做对？' },
      );
    } else {
      const ok = !q.includes('改成录音');
      message.content = JSON.stringify(
        ok
          ? {
              ok,
              project: c.project,
              scope: c.prd.feature || c.prd.version,
              task: '写报告时找回原话',
              acceptance: '两分钟内定位',
              conflict: '',
            }
          : {
              ok,
              question: '原来只支持文字稿。现在要改成录音吗？',
              choices: ['保留文字稿', '只做录音', '两种都做'],
            },
      );
    }
  } else if (m[0].content.includes('你是团队 PRD 编辑')) {
    const { context: c, brief } = JSON.parse(m[1].content);
    const data = require('./prd-fixture.cjs')(c.prd.feature || brief.included[0] || '原话定位');
    if (brief.included.length)
      data.features = brief.included.map((n) => [n, 'P0 找到访谈出处', brief.priorities[n] || 'P0']);
    message.content = JSON.stringify(sampleReview ? require('./review-fixture.cjs')() : data);
  } else if (m[0].content.includes('访谈研究助手')) {
    message = {
      content: JSON.stringify({
        findings: [{ category: '遇到的困难', summary: '写报告时很难找到原话', quote: '要翻很多页', line: 1 }],
      }),
    };
  } else if (m[0].content.includes('taskOptions') && JSON.parse(m[1].content).message.includes('反复翻页')) {
    message = {
      content: JSON.stringify({
        reply: '研究员写报告时，经常要回到很长的访谈记录里找一句话。',
        values: ['需要核对访谈原话的研究员', '需要反复翻页，才能找到之前那句话', '待补充'],
        taskOptions: [
          '写报告时，找到之前标过的原话，核对上下文再引用',
          '读访谈时，标记重要段落留到以后整理',
          '和同事讨论时，把关键段落和出处分享给对方',
        ],
      }),
    };
  } else if (m[0].content.includes('任务路由器')) {
    const msg = JSON.parse(m[1].content).message;
    message = {
      content: JSON.stringify(
        msg.startsWith('回忆测试')
          ? { mode: 'chat', plan: [] }
          : msg.includes('优先级')
            ? { mode: 'work', plan: ['mrd', msg.includes('Cursor') ? 'vibe-prd-writer' : 'ai-agent-prd-writer'] }
            : { mode: 'page', plan: [] },
      ),
    };
  } else if (m[1]?.content.includes('回忆测试') && m[0].content.includes('按用户的问题直接回答')) {
    message = { content: '已收到。' };
  } else if (m[0].content.includes('<method>')) {
    const work = JSON.parse(m[1].content);
    message = {
      content:
        work.step === 1
          ? 'P0 找到访谈出处'
          : work.upstream +
            '。\n\n## 评审范围\n从访谈检索结果跳转到原句。\n\n| 场景 | 验收标准 |\n| --- | --- |\n| 有时间戳 | 支持回查原句 |\n| 时间戳缺失 | 提示无法定位 |',
    };
    if (work.delivery === 'advice')
      message.content =
        '先看哪一步最费时间。\n选项 A｜手工试一次｜简单，但只能先试一个人。\n选项 B｜先画两张图｜更直观，得花时间画图。';
    if (work.delivery === 'document') {
      if (work.message.includes('草案甲'))
        message.content = '# 原话定位\n\n## 使用场景\n\n研究员想快速找到一段原话。';
      message.content = '<正文>' + message.content + '</正文><建议>可以请一位同事先试试。</建议>';
    }
  } else if (tools || intake) {
    if (!intake && m.at(-1).role === 'user')
      message = {
        tool_calls: [
          { id: 'call_read', type: 'function', function: { name: 'memory_find', arguments: '{}' } },
        ],
      };
    else
      message = {
        content: JSON.stringify({
          reply: '请核对',
          values: intake
            ? [
                JSON.parse(m[1].content).message.includes('我选择 A') ? '草案甲' : '云帆测试',
                '访谈整理慢',
                '两分钟找到原话',
                '逐字稿',
              ]
            : ['访谈整理慢', '两分钟找到原话', '文字检索'],
        }),
      };
  }
  res.end(JSON.stringify({ choices: [{ message }] }));
});
server.listen(0, '127.0.0.1', () =>
  require(
    process.argv[2]
      ? path.resolve(process.argv[2], 'Contents/Resources/app/src/main.cjs')
      : '../src/main.cjs',
  ),
);
setTimeout(() => {
  console.error('timeout');
  app.exit(2);
}, 65000);
app.on('browser-window-created', (_, win) => {
  win.setFocusable(false);
  win.hide();
  const w = win.webContents;
  w.on('console-message', (d) => {
    if (d.level === 'error' || d.level === 3) {
      errors.push(d.message);
      console.error(d.message, d.lineNumber);
    }
  });
  w.once('did-finish-load', async () => {
    const js = (s) => w.executeJavaScript(s, true),
      wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (s) => {
      for (let i = 0; i < 90; i++) {
        if (await js(s)) return;
        await wait(45);
      }
      throw Error('Timeout ' + s);
    };
    const snap = async (name) => {
      await wait(120);
      fs.writeFileSync(
        path.join(root, name + '.png'),
        (await w.capturePage(undefined, { stayHidden: true })).resize({ width: 1100 }).toPNG(),
      );
    };
    const go = async (url) => {
      await js(`nav('${url}')`);
      await until(`hash==='${url}'`);
    };
    const click = async (d) => {
      await js(`tap('${d}')`);
      await wait(65);
    };
    const check = async (s) => {
      if (!(await js(s))) throw Error('Failed ' + s);
    };
    try {
      await js(
        `window.tap=d=>{let b=document.querySelector('[data-do="'+d+'"]');if(!b)throw Error('Missing button '+d);b.click()};window.fill=(selector,t,evt='input')=>{let el=document.querySelector(selector);el.value=t;el.dispatchEvent(new Event(evt,{bubbles:true}))};true`,
      );
      await js(
        "window.addEventListener('unhandledrejection', e=>console.error(e.reason.stack || e.reason.message));true",
      );
      await snap('home');
      await click('go:settings');
      await snap('settings');
      await js(
        `fill('#apiBase','http://127.0.0.1:${server.address().port}/v1');$('#enabled').click();tap('prefsTest')`,
      );
      await until("$('#response').textContent.includes('成功')");
      await click('prefsSave');
      await until('config.enabled');
      await click('prefsTab:skills');
      await js("fill('#route','pm-opportunity');tap('prefsImport')");
      await until('config.skills.length===1&&!config.skills[0].enabled');
      await click('prefsToggle:0');
      await click('prefsMethod:pm-compare');
      await check("config.disabledMethods.includes('pm-compare')");
      await click('prefsMethod:pm-compare');
      await check("!config.disabledMethods.includes('pm-compare')");
      await click('prefsAuto');
      await check('config.autoSkills===false');
      await click('prefsAuto');
      await check('config.autoSkills');
      await check('config.skills[0].enabled');
      await snap('skills');
      await click('go:home');
      const docsMode = await js("typeof Documents!=='undefined'");
      const reviewMode = await js("typeof pendingPRD==='function'");
      const standard = await js("typeof savePrd==='function'");
      const studioMode = await js("typeof autoSetup!=='undefined'");
      // 主 PRD 自己的流程在 docs-desktop.cjs 里测，这里只核对旧模块还能用。
      const mainPrd = await js("typeof mainSend==='function'");
      if (standard) {
        await check(
          "(()=>{const test=document.createElement('div');test.innerHTML=workText('\x60\x60\x60markdown\\n## 测试\\n**要点**\\n- 第一步\\n\\n| 项目 | 结果 |\\n|---|---|\\n| 显示 | 正常 |\\n<img src=x onerror=alert(1)>\\n\x60\x60\x60');return test.querySelector('h2')&&test.querySelector('strong')&&test.querySelector('li')&&test.querySelector('table')&&!test.querySelector('img')})() ? true:false",
        );
      }
      if (docsMode) {
        if (studioMode) {
          await click('new');
          await click('memManual');
        }
        await js("fill('#intro','草案甲还没想好，给我建议');tap('memSend')");
        await until("!busy&&!!$('.choice')");
        await check(
          standard
            ? "$$('.choice').length===3&&!draft().items[0].value"
            : "$$('.choice').length===2&&!draft().items[0].value",
        );
        const id = await js('draft().draftId');
        await snap('advice');
        if (!mainPrd) {
          await js("fill('#intro','草案甲给研究员找原话，写一份 PRD');tap('memSend')");
          if (studioMode) await click('prd.choose:v');
          await until("!busy&&!!$('.outputCard')");
          await js('$$(\'[data-do^="work.open:"]\').at(-1).click()');
          await check(
            standard
              ? "$$('.sheet h2').length===14&&$$('.sheet table').length===11&&$('.asideAdvice').innerText.includes('先试试')&&!$('.sheet').innerText.includes('先试试')"
              : "$('.sheet h1').innerText==='原话定位'&&$('.asideAdvice').innerText.includes('先试试')&&!$('.sheet').innerText.includes('先试试')",
          );
          await snap('md-preview');
          await click('md.toggle');
          await check(
            standard
              ? "$('.mdRaw').innerText.includes('## 十二、验收标准')"
              : "$('.mdRaw').innerText.includes('## 使用场景')",
          );
          await click('md.export');
          if (
            fs.readFileSync(path.join(root, 'export.md'), 'utf8').trim() !==
            (standard
              ? await js('mdPreview.text')
              : '# 原话定位\n\n## 使用场景\n\n研究员想快速找到一段原话。')
          )
            throw Error('Export mismatch');
          await click('md.toggle');
          await js("fill('#intro','这份文档我还不确定，给我建议');tap('memSend')");
          await until(standard ? "!busy&&$$('.choice').length===6" : "!busy&&$$('.choice').length===4");
          if (!JSON.parse(requests.at(-1)[1].content).activeDocument.text.includes('原话定位'))
            throw Error('Missing displayed draft');
          await js('$$(\'[data-do^="work.save:"]\').at(-1).click()');
          await check("draft().outputs.length===1&&!draft().outputs[0].text.includes('先试试')");
        } else
          await js(
            "draft().outputs=[{id:'old-draft',title:'原话定位 PRD',prd:'v:V1.0',text:'# 原话定位\\n\\n研究员想快速找到一段原话。',date:'之前'}];save()",
          );
        await go('home');
        await check("$('.thread').innerText.includes('草案甲')");
        await click('new');
        await check("!draft().turns.length&&!$('.thread')?.innerText.includes('草案甲')");
        await click('memList');
        await click('memOpen:' + id);
        await check(
          'draft().turns.length===' + (mainPrd ? 2 : 6) + "&&$('.thread').innerText.includes('草案甲')",
        );
        await js("$('.choice').click()");
        await until('!busy&&draft().review');
        await check("draft().turns.at(-3)[1].includes('我选择 A')");
        await click('new');
      }
      if (studioMode) await click('memManual');
      await js("fill('#intro','新建项目');tap('memSend')");
      if (!docsMode) {
        await until("!busy&&draft().input==='新建项目'");
        await check("!!$('.flowLog[data-state=declined]')&&!$('.flowLive')");
        if (requests.length !== 1) throw Error('User data transmitted without consent');
        await click('memSend');
      }
      await until('!busy&&draft().review');
      if (docsMode && JSON.stringify(requests.slice(-2)).includes('草案甲')) throw Error('Draft leak');
      await check('S.ps.length===0');
      await check("!!$('.flowLog[data-state=done]')&&$('.thread').innerText.includes('pm-intake')");
      await snap('intake');
      await js('$(\'[data-keep="3"]\').click()');
      await click('memCreate');
      await check('P.memory.length===2&&P.ok.length===0');
      await go('proposal/0/0');
      await js("fill('#say','请整理一版');tap('triSend')");
      await until("!!$('.flowLive .event-tool')");
      await check(
        "$('.flowLive').innerText.includes('memory_find')&&$('.flowLive').innerText.includes('返回 2 条')",
      );
      await snap('live');
      await js("$('.flowLive .flowMore').click()");
      await check("!!$('#auditDetail .flowLive')&&$('#auditDetail .flowLive').dataset.run===busy.trace.id");
      await until('!busy&&currentThread().pending');
      await check(
        "!!$('#auditDetail .event-finish')&&$('#auditDetail').innerText.includes('interview-baseline')",
      );
      await wait(250);
      await snap('toolTrace');
      await click('close');
      await check('!P.d[0][0]');
      await snap('proposal');
      if (requests.at(-1).at(-1).role !== 'tool' || JSON.stringify(requests.at(-1)).includes('逐字稿'))
        throw Error('Memory leak or missing tool');
      if (!requests.at(-1)[0].content.includes('interview-baseline')) throw Error('Missing custom skill');
      await js(
        "fill('#say','先做需求优先级，再" +
          (mainPrd ? '写一份给 Cursor 的开发规范' : '写评审PRD') +
          "');tap('triSend')",
      );
      const autoVersion = reviewMode && (await js('!P.fs.length'));
      if (autoVersion) await check("!$('#prdScope')");
      else if (standard) {
        await check("!!$('#prdScope')&&!$('.modal')");
        await snap('prd-scope');
      }
      if (studioMode && !autoVersion) await click('prd.choose:v');
      await until('!busy&&!!currentThread().lastWork');
      await check(
        "currentThread().pending&&!P.d[0][0]&&!P.outputs&&currentThread().lastWork.text.includes('P0 找到访谈出处')",
      );
      await check(
        "$$('.flowLog').at(-1).innerText.includes('mrd')&&$$('.flowLog').at(-1).innerText.includes('" + (mainPrd ? 'vibe-prd-writer' : 'ai-agent-prd-writer') + "')",
      );
      await snap('route');
      await check("$('.flowLatest').dataset.do==='audit:'+$$('.flowLog').at(-1).dataset.run");
      await js("$('.flowLatest').click()");
      await check("!!$('#auditDetail .event-link')");
      await click('close');
      await js("$$('.flowMore').at(-1).click()");
      await check(
        "$$('#auditDetail .event-skill').length===2&&!!$('#auditDetail .event-link')&&$$('.flowResults details').length===2",
      );
      await wait(220);
      await snap('workTrace');
      await js("$('.flowResults details').open=true;$('.modal').scrollTop=$('.modal').scrollHeight");
      await snap('handoff');
      await click('close');
      await js('$$(\'[data-do^="work.open:"]\').at(-1).click()');
      await snap('preview');
      if (standard && !mainPrd) {
        const count = requests.length;
        await js("fill('#say','请帮我把这份PRD保存到中间文档');tap('triSend')");
        if (count !== requests.length) throw Error('本地写入请求了模型');
      } else await js('$(\'[data-do^="work.save:"]\').click()');
      if (standard && !mainPrd) {
        await check("!!mdPreview.ref.saved && $$('.mdReader table').length===11");
        await go('prds/0');
      }
      await until(studioMode && !mainPrd ? "v==='prds'" : "v==='docs'");
      if (studioMode && !mainPrd) {
        await check("P.outputs[0].prd==='v:V1.0'&&!!$('.prdRow')");
        await go('docs/0');
      }
      await check('P.outputs.length===1&&!P.d[0][0]');
      if (standard && !mainPrd) {
        await go('prds/0');
        await click('prd.open:0');
      } else await click('work.saved:0');
      await click(docsMode ? 'md.back' : 'close');
      await go('proposal/0/0');
      await check("$$('.flowLog').length===2");
      await js("fill('#say','停止测试');tap('triSend')");
      await until("!!$('.flowLive .event-model')");
      await click('stopRun');
      await wait(720);
      await check("!!$('.flowLog[data-state=cancelled]')&&!busy&&!$('.flowLive')&&currentThread().pending");
      await js("fill('#say','错误测试');tap('triSend')");
      await until("!busy&&!!$('.flowLog[data-state=failed]')");
      await check("currentThread().pending&&$('#say').value==='错误测试'");
      await js("fill('#say','')");
      await click('triPause');
      await check('!P.d[0][0]');
      await click('triResume');
      await click('triWrite');
      await check('P.ok.includes(0)');
      await click('triUndo');
      await check('!P.ok.includes(0)');
      await click('triWrite');
      await check('P.ok.includes(0)&&P.revisions.length===1');
      const say = async (text) => {
        await js("fill('#say'," + JSON.stringify(text) + ");tap('triSend')");
        await until('!busy');
      };
      const withMemory = await js("typeof Recall !== 'undefined'");
      if (!withMemory && process.argv[2]?.includes('记忆预览')) throw Error('Missing memory module');
      if (withMemory) {
        await check('Recall.rounds(P).length===2&&!waitingMemories().length');
        await say('记住：生成时间：120 秒');
        await check('P.memory.length===2 && !!$(".recallCard")');
        await click('recall.review:3');
        await click('recall.apply:3');
        await check('P.memory[2].value==="120 秒"&&P.memory[2].version===1');
        for (let i = 4; i <= 26; i++) {
          await say('回忆测试' + i + (i === 18 ? '，本期要不要支持录音？' : ''));
          if (i === 18) {
            await check('P.memory.length===3 && !!$(".recallCard")');
            await click('recall.later:18');
          }
          const input = JSON.parse(requests.at(-1)[1].content);
          const archived = Math.ceil(Math.max(0, i - 20) / 5) * 5;
          if (input.history.length !== 2 * (i - 1 - archived) || input.memory.rounds[0] !== 1 + archived)
            throw Error('Unexpected wire window at ' + i);
          if (i === 21 && !input.memory.summaries.some((x) => x.id === 3))
            throw Error('Missing historical summary');
        }
        await check('P.summaries.length===2&&window.yunfan.load().state.ps[0].summaries[1].to===10');
        await click('recall.index');
        await js("$('.recallHistory details').open=true");
        await snap('summaries');
        await click('recall.correct:6');
        await js("fill('#corrected','补充回忆测试 6 的主题')");
        await click('recall.corrected:6');
        await check("P.summaries[1].entries[0].user==='补充回忆测试 6 的主题'");
        await click('recall.review:18');
        await click('recall.reject:18');
        await say('记住：生成时间改为60 秒');
        await click('recall.review:27');
        await js("$('#toast').style.display='none'");
        await snap('memory-confirm');
        await click('recall.apply:27');
        await check(
          'P.memory[2].value==="60 秒"&&P.memory[2].history[0].value==="120 秒"&&P.memory[2].version===2',
        );
        await say('回忆测试，生成时间是多少？');
        const active = JSON.parse(requests.at(-1)[1].content).memory.facts;
        if (!active.some((x) => x.value === '60 秒') || active.some((x) => x.value === '120 秒'))
          throw Error('Stale project fact');
        const total = requests.length;
        await say('第3轮原话');
        await check("currentThread().turns.at(-1)[1].includes('120 秒')");
        await say('项目进度');
        if (requests.length !== total) throw Error('Local query sent externally');
        await go('memory/0');
        await snap('project-memory');
        await click('recall.versions:2');
        await check("$('.modal').innerText.includes('120 秒')");
        await click('close');
      }
      await click('go:settings');
      await js("$('#enabled').click();tap('prefsSave')");
      await until('!config.enabled');
      const chapter = async (url, items) => {
        await go(url);
        for (const x of items) await js(`fill('#say','${x}');tap('triSend')`);
        await check('currentThread().pending');
        await click('triWrite');
        await check('currentThread().completed');
      };
      await chapter('proposal/0/1', ['维持手工', '关键词', '语义匹配']);
      await chapter('proposal/0/2', ['已授权样本', '人工核验', '超时停止']);
      await go('resource/0');
      await js(`fill('[data-money="budget1"]','8');fill('[data-money="supply1"]','8');tap('budgetOK')`);
      await until("v==='report'");
      await go('decision/0');
      await js("fill('#reason','范围已核对');tap('saveDecision')");
      await until("v==='features'");
      await click('newf');
      await js("fill('#fname','检索原话');tap('createF')");
      await until("v==='design'");
      await chapter('design/0/0/0', ['产品经理', '定位耗时', '找回出处']);
      await chapter('design/0/0/1', ['可溯源', '耗时不超过两分钟', '产品抽测十份']);
      await chapter('design/0/0/2', ['关键词检索', '改动小', '依赖逐字稿']);
      await chapter('design/0/0/3', ['结果展示', '列出出处', '无结果提示', '命中第一条']);
      if (docsMode) {
        await check("$('.sheet .mdReader').innerText.includes('命中第一条')&&!$('.sheet #part0')");
        await snap('feature-md');
      }
      await go('scope/0');
      await js("$('[data-include]').click()");
      await click('lock');
      await check('P.snapshots.length===1');
      await click('opinion');
      await js("fill('#opinion','补齐样本');tap('doOpinion')");
      await click('passReview');
      await check('P.stage===3');
      if (withMemory) await check("$('.recallBar').innerText.includes('阻塞')");
      await click('resolve:0');
      await click('passReview');
      await js("$$('[data-test]').forEach(e=>fill('#'+e.id,'1','change'));tap('testOK')");
      await until("v==='outcome'");
      await js("fill('#measure','按期完成');fill('#nextPlan','随访');tap('finishOutcome')");
      await check('window.yunfan.load().state.ps[0].stage===5');
      if (withMemory) {
        await check("$('.recallBar').innerText.includes('1/1')");
        await click('recall.status');
        await snap('memory-progress');
        await click('close');
      }
      for (const v of [
        'overview',
        'memory',
        'research',
        'docs',
        'history',
        'review',
        'tests',
        'report',
        'experiment',
      ])
        await go(v + '/0');
      await go('home');
      await snap('workspace');
      if (docsMode) {
        for (let i = 0; i < 4; i++) {
          await go('document/0/' + i);
          if (mainPrd && i === 1) {
            await check("$('.sheet').innerText.includes('没有历史稿')");
            continue;
          }
          await check("!!$('.mdReader h1')&&!!$('.mdTools')");
          await click('md.toggle');
          await check("$('.mdRaw').innerText.startsWith('# ')");
        }
        await go('home');
      }
      await click('new');
      if (studioMode) await click('memManual');
      await js(
        "fill('#intro','项目名称：线下项目；用户与问题：老用户；目标：提速；范围：录入');tap('memSend')",
      );
      await until('draft().review');
      await click('memCreate');
      await check('P.id===1&&P.memory.length===3');
      await go('proposal/1/0');
      await click('memOutline');
      await check('currentThread().pending');
      await go('memory/1');
      await click('memRemove:0');
      await click('memDrop:0');
      await check('!P.threads.p_0.pending&&P.memory.length===2');
      if (withMemory) {
        await check('!P.summaries.length&&!Recall.rounds(P).length');
        await go(mainPrd ? 'proposal/0/0' : 'memory/0');
        await say('记住：生成时间改成30 秒');
        await js("$('.recallCard .primary').click()");
        await js("$('.modal .primary').click()");
        await check("P.locked&&!!$('#approveImpact')");
        await js("$('#approveImpact').click();$('.modal .primary').click()");
        await check('!P.locked && !P.test.length && P.memory[2].version===3');
        await check('P.checkHistory[0].tests.length===3 && P.checkHistory[0].passed');
        if (mainPrd) await go('overview/0');
        await click('recall.checks');
        await check("$('.modal').innerText.includes('检索原话') && $('.modal').innerText.includes('通过')");
        await click('close');
        console.log('PASS memory: 28 rounds, compression, summaries, review, version change, invalidation');
      }
      await go('home');
      if (docsMode) {
        const id = await js('parkedDrafts().find(d=>d.outputs?.length).draftId');
        await click('memList');
        await click('memOpen:' + id);
        await click('memCreate');
        await check("P.outputs.length===1&&P.outputs[0].text.includes('原话定位')");
        await go(standard ? 'prds/2' : 'docs/2');
        await click(standard ? 'prd.open:0' : 'work.saved:0');
        await check(
          "$('.mdReader').innerText.includes('原话定位')&&!$('.mdReader').innerText.includes('先试试')",
        );
        await go('home');
      }
      await js("tap('account');tap('logout');tap('signout')");
      await until('S.out');
      await wait(120);
      await click('login');
      await click('space:1');
      await check('projects().length===0');
      await js("tap('account');tap('go:spaces')");
      await until("v==='spaces'");
      await click('space:0');
      await check(docsMode ? 'projects().length===3' : 'projects().length===2');
      await go('scope/0');
      await js(`fill('[data-days="0"]','2','change')`);
      await check('!P.locked&&P.passed===null');
      await go('resource/0');
      await js(`fill('[data-money="budget1"]','7')`);
      await check("P.dec==='待重新决策'");
      if (studioMode) {
        await go('settings');
        await js("if(!config.enabled)$('#enabled').click();tap('prefsSave')");
        await until('config.enabled');
        await go('home');
        await click('new');
        await js("fill('#intro','我想做一个访谈助手，写报告时找原话很慢');tap('memSend')");
        if (mainPrd) {
          await until("v==='prd'&&!prdRun&&!!P.mainPrd.scout?.round");
          await js("tap('main.skip');tap('main.skipOk')");
          await until("v==='prd'&&!prdRun&&P.mainPrd.sections.length>6");
          await go('overview/3');
        }
        await until("v==='overview'&&!busy&&!!$('" + (mainPrd ? '.nextStep' : '.simpleOverview') + "')");
        await check('P.id===3&&!P.dec&&P.stage===0' + (mainPrd ? '' : "&&P.name.includes('访谈助手')"));
        await snap('simple-overview');
        if (mainPrd) await go('features/3');
        await click('newf');
        await js("fill('#fname','书签');tap('createF')");
        await until("v==='design'");
        if (!mainPrd) await check("!!$('.carry')");
        await js("fill('#say','研究员写报告的时候很难找到原话，要反复翻页');tap('triSend')");
        await until("!busy&&!!$('.taskPicker')");
        await check("$$('.taskPick').length===3&&!$('[data-do=\"triWrite\"]')&&!currentThread().pending");
        await js("fill('#say','确认写入');tap('triSend');commit();sectionPreview()");
        await check('!P.fs[0].ok.length&&!mdPreview.proposal');
        await js("$('#toast').style.display='none'");
        await snap('task-missing');
        await click('taskOpt:0');
        await check("!!$('.askWrite')&&!!$('[data-do=\"triWrite\"]')&&!P.fs[0].ok.length");
        await snap('task-complete');
        await click('triWrite');
        await check("P.fs[0].d[0][2].includes('核对上下文')&&!$('.sheet').innerText.includes('待补充')");
        await click('md.edit');
        await js(
          "fill('#mdEditor',$('#mdEditor').value+'\\n\\n## 使用界限\\n\\n只支持文字稿。');tap('md.save')",
        );
        await go('overview/3');
        await go('design/3/0/0');
        await check("$('.mdReader').innerText.includes('只支持文字稿')");
        await js(
          "let rg=document.createRange();rg.selectNodeContents($$('.mdReader p').at(-1));getSelection().removeAllRanges();getSelection().addRange(rg);tap('md.quote')",
        );
        await check("$('#say').value.includes('只支持文字稿')");
        if (mainPrd) {
          await js("fill('#say','改成录音，写一份功能 PRD');tap('triSend')");
          await until("v==='prd'&&!prdRun&&!!P.mainPrd.chat.at(-1).changed");
          await js(
            "P.outputs=[{id:'old-f0',title:'书签 PRD',prd:'f0',skill:'ai-agent-prd-writer',text:'# 书签\\n\\n只支持文字稿',date:'之前'}];save()",
          );
          await go('prds/3');
          await check("$$('.docNav button').length===4&&$$('.prdRow').length===1&&!$('[data-do^=\"prd.direct\"]')");
          await snap('prd-library');
          await click('prd.open:0');
          await check('mdPreview.text===P.outputs[0].text && !mdPreview.saveCmd');
          await go('design/3/0/0');
          await js(
            "currentThread().turns.push(['a','还没生成完整的 PRD。',{resumePrd:'v:V1.0'}]);redrawChat();tap('prd.resume')",
          );
          await until("v==='prd'&&!prdRun&&P.mainPrd.chat.at(-1).who==='a'&&P.mainPrd.chat.at(-2).text.includes('按刚才已定')");
          await go('design/3/0/0');
        } else {
          if (standard) {
            await js("fill('#say','改成录音，写一份功能 PRD');tap('triSend')");
            await until('!busy&&!!currentThread().turns.at(-1)[2]?.resumePrd');
            await check("!$('.outputCard')&&$$('.choiceList').at(-1).querySelectorAll('.choice').length===3");
            await snap('prd-conflict');
            await js("$$('.choiceList').at(-1).querySelector('.choice').click()");
          } else await js("fill('#say','写一份功能 PRD');tap('triSend')");
          await until("!busy&&!!$('.outputCard')");
          const sent = JSON.parse(requests.at(-1)[1].content);
          if (sent.context.prd.feature !== '书签' || !sent.activeDocument.text.includes('只支持文字稿'))
            throw Error('PRD source mismatch');
          await go('prds/3');
          await check("!!$('.prdRow')&&prdEntries(P)[0].o.prd==='f0'");
          if (standard)
            await check("!!$('.prdLeaf')&&$$('.prdRow').length===1&&!!$('[data-do^=\"prd.direct\"]')");
          await click('prd.open:0');
          const beforeSave = requests.length;
          await click('prd.keep:0');
          if (standard) {
            await check("mdPreview.ref.saved===P.outputs[0].id && $$('.mdReader table').length===11");
            if (beforeSave !== requests.length) throw Error('保存不应请求模型');
            await check(
              "!$('.outputCard').innerText.includes('要保存')&&!$('.recallCard')&&$('.outputCard').innerText.includes('已保存')",
            );
            await snap('prd-saved');
            await js("$('.reader').scrollTop=$$('.mdReader h2')[5].offsetTop-100");
            await snap('prd-tables');
            await go('overview/3');
            await go('prds/3');
          }
          await check("P.outputs.length===1&&P.outputs[0].prd==='f0'&&prdEntries(P).length===1");
          await snap('prd-library');
          if (standard) {
            await click('prd.open:0');
            await check(
              'mdPreview.text===P.outputs[0].text && !mdPreview.saveCmd && !!$(\'[data-do="md.edit"]\')',
            );
          }
        }
        await click('chat.new');
        await check(
          "!Recall.rounds(P).length&&P.fs[0].ok.includes(0)&&!$('.thread').innerText.includes('反复翻页')",
        );
        await click('chat.history');
        await click('chat.load:0');
        await until("v==='design'&&Recall.rounds(P).length>0");
        if (mainPrd) await go('features/3');
        await click('newf');
        await js("fill('#fname','主题色美化');tap('createF')");
        await until("P.fs.length===2&&a==='1'");
        await go('scope/3');
        await check("!!$('.ranked')&&priorities(P).map(x=>x.prio).join(',')==='P0,P1'&&P.fs[0].prio==='P1'");
        await snap('priorities');
        await click('rank:0');
        await check("P.fs[0].prio==='P0'&&!P.fs[0].in");
        await go('research/3');
        await js(
          "let dt=new DataTransfer();dt.items.add(new File(['我每次写报告要翻很多页才能找到原话。'],'访谈记录.txt'));document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}));true",
        );
        await until("v==='evidence'&&!studyJob");
        await check(
          "$('.mdReader').innerText.includes('写报告时很难找到原话')&&P.ev[0][5].original.includes('我每次')",
        );
        await snap('research');
        await go('design/3/1/0');
        await js(
          "Object.assign(currentThread(),{pending:true,values:['研究员','翻页慢',''],step:3});render()",
        );
        await check("!!$('.taskPicker')&&!$('[data-do=\"triWrite\"]')");
        await js(
          "P.outputs.push({title:'团队 PRD · 访谈助手',skill:'ai-agent-prd-writer',text:'# 旧稿',id:'legacy-doc',date:'之前'})",
        );
        await go('prds/3');
        await check("$('.sheet').innerText.includes('待归类')");
        await click('prd.bind:1');
        await click('prd.choose:f0');
        await check("P.outputs[1].prd==='f0'&&P.outputs[1].text==='# 旧稿'");
        console.log(
          'PASS studio: auto folder, task choices, gating, editing, quotes, PRD scope, chat switch, priorities and research',
        );
        if (await js("typeof interruptedConnection==='function'")) {
          let start, count;
          const begin = async (faults) => {
            await go('home');
            await click('new');
            if (mainPrd) {
              await js("fill('#intro','做美团文案生成项目');tap('memSend')");
              await until("v==='prd'&&!prdRun&&!!P.mainPrd.scout?.round");
              await js("tap('main.skip');tap('main.skipOk')");
              await until("v==='prd'&&!prdRun&&P.mainPrd.sections.length>6");
              await go('proposal/' + (await js('P.id')));
            }
            start = count = requests.length;
            breakConnections = faults;
            await js(
              `fill('${mainPrd ? '#say' : '#intro'}','做美团文案生成项目');tap('${mainPrd ? 'triSend' : 'memSend'}')`,
            );
          };
          const page = mainPrd ? 'proposal' : 'overview';
          await begin(1);
          await until("v==='" + page + "'&&!busy&&currentThread().turns.at(-1)?.[2]?.trace?.state==='done'");
          await check(
            (mainPrd ? '' : "P.name==='美团文案生成项目'&&") +
              "!P.ok.length&&currentThread().turns.at(-1)[2].trace.events.filter(x=>x.title.includes('重连')).length===1",
          );
          if (failedAttempts !== 1 || requests.length !== start + 2)
            throw Error('重复执行路由或重复请求了模型');
          await js("fill('#say','已定范围：商家手写耗时，希望节省撰写时间，仅生成菜品介绍');tap('triSend')");
          await until("!busy&&!!$('.askWrite')");
          count = requests.length;
          await click('triWrite');
          await until("v==='proposal'&&P.ok.includes(0)&&$('.sheet').innerText.includes('生成菜品介绍')");
          if (count !== requests.length) throw Error('本地写入重复请求模型');
          await snap('reconnected-written');
          await begin(2);
          await until("v==='" + page + "'&&!busy&&currentThread().turns.at(-1)?.[2]?.trace?.state==='timeout'");
          await check(
            "!P.ok.length&&!currentThread().pending&&$('#say').value==='做美团文案生成项目'&&!!$('[data-do=triOffline]')",
          );
          if (failedAttempts !== 3 || requests.length !== count + 1) throw Error('超时次数不符合预期');
          await snap('offline-entry');
          await js(
            "let old=currentThread().turns.at(-1);delete old[2].connection;old[2].trace.state='failed';old[1]='连接模型服务超时，本地文档未改动。消息已保留，可重新发送。';render()",
          );
          await check("!!$('[data-do=triReconnect]')&&!!$('[data-do=triOffline]')");
          await click('triOffline');
          await click('triPreview');
          await check("!P.ok.length&&!!$('#editPart0')&&!$('[data-do=triWrite]')");
          await js(
            "fill('#editPart0','商家手写耗时');fill('#editPart1','节省撰写时间');fill('#editPart2','仅生成菜品介绍');tap('triPreview')",
          );
          await click('triWrite');
          await until("v==='proposal'&&P.ok.includes(0)&&$('.sheet').innerText.includes('仅生成菜品介绍')");
          await check("P.revisions.length===1&&P.d[0][2]==='仅生成菜品介绍'");
          if (requests.length !== count + 1) throw Error('离线填写时请求了模型');
          await snap('offline-written');
          console.log(
            'PASS connection: second request recovered, repeated timeout retained, old trace recovery, offline write',
          );
        }
      }
      if (reviewMode && !mainPrd) {
        sampleReview = true;
        await go('home');
        await click('new');
        await js("fill('#intro','项目名：异地特色菜介绍，帮我写一份 PRD。');tap('memSend')");
        await until("!busy&&v==='overview'&&currentThread().turns.at(-1)[2]?.resumePrd==='v:V1.0'");
        await check("!P.fs.length&&!$('#prdScope')&&!$('.outputCard')");
        const id = await js('P.id');
        await go('features/' + id);
        await js(
          "fill('#say','消费者在异地特色菜详情页看介绍，来历、地域、做法和食材经常写错。运营输入菜名，地域可选。库里没有这道菜就提示，不要直接编。查库后生成 150～300 字并显示来源。AI 五项评分，低于 3.0 高亮复核，关键事实准确率目标至少 85%，还没实测。人工打分和看板后做，不做批量和导出。请写 PRD。');tap('triSend')",
        );
        await until("!busy&&$$('.choiceList .choice').length===3&&!$('#prdScope')");
        await snap('review-choice');
        const count = requests.length;
        await js("$$('.choiceList').at(-1).querySelector('.choice').click()");
        await until("!busy&&mdPreview?.prd==='v:V1.0'&&!!$('.outputCard')");
        const payload = JSON.parse(requests.at(-1)[1].content);
        if (
          requests.length !== count + 2 ||
          !payload.message.includes('字数 10%') ||
          !JSON.stringify(payload.history).includes('不要直接编') ||
          !payload.checked?.acceptance.includes('85%')
        )
          throw Error('Wrong choice or lost history');
        await check(
          "!$('#prdScope')&&!P.outputs.length&&!P.ok.length&&$$('.mdReader h2').length===14&&$$('.mdReader table').length===11&&mdPreview.text.includes('3.0 本身')&&!mdPreview.text.includes('建议评审')&&stagePlan(P).files.some(x=>x[1]==='prds')",
        );
        await snap('review-preview');
        await click('md.export');
        await wait(300);
        const exported = fs.readFileSync(path.join(root, 'export.md'), 'utf8').trim();
        if (exported !== (await js('mdPreview.text.trim()'))) throw Error('Export differs');
        await js("$('.reader').scrollTop=$$('.mdReader h2')[7].offsetTop-100");
        await snap('review-weights');
        await js("$('.reader').scrollTop=$$('.mdReader h2')[12].offsetTop-150");
        await snap('review-acceptance');
        await js('tap(mdPreview.saveCmd)');
        await go('prds/' + id);
        await click('prd.open:0');
        await check(
          'P.outputs.length===1&&P.outputs[0].review&&mdPreview.ref.saved===P.outputs[0].id&&P.outputs[0].text===mdPreview.text&&!P.fs.length&&!P.ok.length',
        );
        if (requests.length !== count + 2) throw Error('Saving called the model');
        await go('overview/' + id);
        await js(
          "currentThread().turns.push(['a','还没生成完整的 PRD。先补充这一点就好。数据取舍和溯源原则',{resumePrd:'v:V1.0',resumeView:'features/'+P.id}]);redrawChat()",
        );
        await check(
          "!!$('[data-do=\"prd.resume\"]')&&inferPRD('先别写 PRD',false,'v:V1.0')===undefined&&inferPRD('请写 V2.0 PRD',false,'v:V1.0')==='v:V2.0'&&inferPRD('不要直接编。请写 PRD',false,'v:V2.0')==='v:V2.0'",
        );
        await click('prd.resume');
        await until("!busy&&mdPreview?.prd==='v:V1.0'&&!!mdPreview.saveCmd&&!$('#prdScope')");
        await check('P.outputs.length===1&&!P.ok.length');
        console.log(
          'PASS review: scope, choice details, history, automatic preview, export, local save, open and legacy recovery',
        );
      }
      await go('home');
      await js("tap('account');tap('logout');tap('signout')");
      await until('S.out');
      await wait(100);
      if (docsMode && decisions) throw Error('Unexpected confirmation');
      if (errors.length) throw Error('Console: ' + errors.join(','));
      console.log(
        'PASS desktop: setup, model, agent+tool, memory exclusions, document, decision, feature, scope, review, acceptance, outcome, logout',
      );
      app.exit(0);
    } catch (e) {
      console.error(e, await js('document.body.innerText.slice(-420)').catch(() => ''));
      await snap('failure');
      app.exit(1);
    }
  });
});
