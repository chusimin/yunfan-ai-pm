// 项目文档和助手的桌面流程。使用临时数据目录和本机模拟模型。
const { app, dialog, clipboard } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http');
const reply = require('./docs-fixture.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yunfan-docs-'));
app.setPath('userData', root);
console.log('Isolated test', root);
dialog.showSaveDialog = async () => ({ filePath: path.join(root, 'export.md') });
dialog.showErrorBox = (t, m) => {
  console.error(t, m);
  app.exit(1);
};
let copied; // 不碰用户真实的剪贴板
clipboard.write = (data) => {
  copied = data;
};
const errors = [],
  sent = [];
let failures = [],
  pace = 160;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer(async (req, res) => {
  let data = '';
  for await (const chunk of req) data += chunk;
  const { messages, stream } = JSON.parse(data),
    out = reply(messages);
  if (out) sent.push(out);
  const fault = out && failures.shift();
  if (fault === 503) return void (await pause(60), res.writeHead(503).end());
  const content = fault === 'cut' ? '## 功能规划\n太短' : out ? out.content : 'OK';
  if (!stream) return res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const send = (x) => res.write('data: ' + JSON.stringify(x) + '\n\n');
  const size = Math.ceil(content.length / 3);
  for (let i = 0; i < content.length; i += size) {
    send({ choices: [{ delta: { content: content.slice(i, i + size) } }] });
    await pause(pace);
  }
  send({ choices: [{ delta: {}, finish_reason: 'stop' }] });
  res.end('data: [DONE]\n\n');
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
}, 75000);
app.on('browser-window-created', (_, win) => {
  win.setFocusable(false);
  win.hide();
  const w = win.webContents;
  w.on('console-message', (d) => {
    if (d.level === 'error' || d.level === 3) errors.push(d.message);
    if (/流程图没画出来/.test(d.message)) errors.push(d.message);
  });
  w.once('did-finish-load', async () => {
    const js = (s) => w.executeJavaScript(s, true);
    const until = async (s) => {
      for (let i = 0; i < 300; i++) {
        if (await js(s)) return;
        await pause(40);
      }
      throw Error('Timeout ' + s);
    };
    const snap = async (name) => {
      await pause(140);
      fs.writeFileSync(
        path.join(root, name + '.png'),
        (await w.capturePage(undefined, { stayHidden: true })).resize({ width: 1400 }).toPNG(),
      );
    };
    const check = async (s) => {
      if (!(await js('!!(' + s + ')'))) throw Error('Failed ' + s);
    };
    const click = async (d) => {
      await js(`tap(${JSON.stringify(d)})`);
      await pause(50);
    };
    const say = (text) => js(`fill('#mainSay',${JSON.stringify(text)});tap('main.send')`);
    const ok = (cond, why) => {
      if (!cond) throw Error(why);
    };
    const kinds = (from = 0) =>
      sent
        .slice(from)
        .map((x) => x.kind)
        .join();
    try {
      await js(
        `window.tap=d=>{const b=[...document.querySelectorAll('[data-do]')].find(x=>x.dataset.do===d);if(!b)throw Error('Missing button '+d);b.click()};window.fill=(q,t,evt='input')=>{const el=document.querySelector(q);el.value=t;el.dispatchEvent(new Event(evt,{bubbles:true}))};window.addEventListener('unhandledrejection',e=>console.error(e.reason.stack||e.reason.message));window.whole=(d=P.mainPrd)=>PrdDoc.join('',d.sections);true`,
      );
      await click('go:settings');
      await js(
        `fill('#apiBase','http://127.0.0.1:${server.address().port}/v1');$('#enabled').click();tap('prefsSave')`,
      );
      await until('config.enabled');
      await click('go:home');

      // 一句话新建：先捋场景，不急着写
      await click('new');
      await snap('start');
      await js(
        "fill('#intro','美团的异地特色菜详情页要给消费者看菜品介绍，现在直接让大模型写，来历和做法经常写错。库里没有这道菜就提示，不要直接编。低于 3.0 分高亮。');tap('memSend')",
      );
      const scoutAt = (n) => until(`v==='prd'&&!prdRun&&P.mainPrd.scout?.round===${n}`);
      await scoutAt(1);
      ok(kinds() === 'scout1', '应当先捋需求 ' + kinds());
      await check("P.name==='异地特色菜介绍'&&!P.mainPrd.sections.length&&$$('.useCase').length===2&&!$('.useCase.now')");
      await check("!$('.scoutCard input:checked')&&!$('[data-do=\"main.write\"]')&&$('.barState').innerText.includes('0 / 2')");
      await check("docState(P,P.mainPrd)[0]==='捋需求 0/2'");
      await check("$$('.useCase').every(e=>$$('dt',e).length>=5&&e.querySelector('footer').getBoundingClientRect().bottom<=e.getBoundingClientRect().bottom)");
      await snap('scout-list');
      // 用户没提过“运营”，这一项只能算助手猜的，点头才算
      await check("$('.useCase dd.guess').innerText.includes('我猜的')&&PrdDoc.sceneGaps(P.mainPrd.scout.scenes[0]).includes('谁')");
      await click('main.sceneSure:0:who');
      await check("!$('.useCase dd.guess')&&!PrdDoc.sceneGaps(P.mainPrd.scout.scenes[0]).includes('谁')&&!!$('.scoutCard')");
      // 每题都要答，没答不往下走
      await click('main.scoutAnswer');
      ok(sent.length === 1, '没答完不应发请求');
      await js("(()=>{const t=$$('.scoutCard .askOwn')[0];t.value='没有别人了，就是运营，一个人管 40 家店';t.dispatchEvent(new Event('input',{bubbles:true}));$$('[name=ask1]')[0].click()})()");
      await click('main.scoutAnswer');
      await scoutAt(2);
      ok(/没有别人了[\s\S]*→ 上架前写介绍/.test(sent[1].input.用户这次说), '回答没有发给模型');
      await check("$('.useCase.now header').innerText.includes('上架前写介绍')&&!P.mainPrd.scout.scenes[0].talked&&$('.useCase.now .lack')");
      await click('main.sceneScope:1:做');
      await check("P.mainPrd.scout.scenes[1].scope==='做'&&$$('.useCase .chip.on').length===2&&!!$('.scoutCard')");
      await snap('scout-scene');
      // 不用卡片，直接说也算回答
      await say(
        '每周三上新前一次写 10 道菜，先问大模型，再逐条上网查。上周三把烧饼写成北京的，被店长退回来。先保准，3 分钟内拿到能用的就行。',
      );
      await scoutAt(3);
      ok(sent[2].input.需求场景.includes('还差：错了会怎样') && sent[2].input.还没和用户当面捋过的 === '主管抽查介绍', '场景进度没有带上');
      await check("P.mainPrd.scout.scenes[0].talked&&clearScenes(P.mainPrd)===1&&P.mainPrd.scout.scenes[0].now.includes('逐条上网查')");
      // 手工改一个场景
      await click('main.scene:0');
      await js("fill('#scene-want','3 分钟内拿到能直接用的介绍');tap('main.sceneSave:0')");
      await check("$('.useCase dl').innerText.includes('能直接用')&&!!$('.scoutCard')");
      await js("$$('[name=ask0]').at(-1).click()");
      await click('main.scoutAnswer');
      await until('!prdRun&&P.mainPrd.scout.done');
      ok(sent[3].input.用户这次说.includes('没想好，你替我定'), '没想好没有发给模型');
      await check("scenesReady(P.mainPrd)&&$('.barState.ok')&&$('.useCase .markPill').innerText==='助手定的'&&!$('.scoutCard')");
      await js("nav('overview/'+P.id)");
      await until("v==='overview'");
      await check("$('.nextStep').innerText.includes('需求捋清楚了')");
      await js("nav('prd/'+P.id)");
      await until("v==='prd'&&$$('.useCase').length===2");
      await snap('scout-done');

      // 捋清楚了再写：边写边显示，写完自查一遍
      sent.length = 0;
      await click('main.write');
      await until("v==='prd'&&!!prdRun");
      await until("$('#liveDoc .prdSec.writing')");
      await until('prdRun.active.has(2)&&prdRun.active.has(3)');
      await until("$$('#liveDoc .prdSec.writing').length>=2");
      await snap('writing');
      await until('!prdRun');
      ok(kinds() === 'step1,step2,step3,step4,step5,check' || kinds() === 'step1,step2,step4,step3,step5,check', '步骤不对 ' + kinds());
      ok(sent[0].input.用户说过的话.join().includes('不要直接编'), '丢了用户原话');
      ok(/每周三上新前[\s\S]*能直接用/.test(sent[0].input.需求场景) && sent[0].system.includes('逐个捋清楚的'), '场景没有带进写作');
      await check('!P.mainPrd.questions.length'); // 捋过的不再问
      ok(sent[4].input.已写好的部分.includes('F1 检索后生成'), '后一步没有带上前面写好的部分');
      await check("P.name==='异地特色菜介绍'&&!P.mainPrd.pending");
      await check(
        "P.mainPrd.sections.map(s=>s.name).join()==='名词解释,项目背景,功能规划,功能详细设计,数据与知识库,Agent 设计,AI 评测,验收标准,兜底策略'",
      );
      await check("whole().includes('| 不高亮 |')&&P.mainPrd.chat.at(-1).changed.join()==='验收标准'");
      await check("P.memory.map(m=>m.title).join()==='没有资料时,低分怎么显示'");
      await check("P.mainPrd.changes[0].ver==='v0.1'&&$('.logSec').innerText.includes('初稿')");

      // 目录只有总览、记忆和文档，正文是成品的样子
      await check(
        "$$('.docNav button').map(b=>b.innerText.trim()).join()==='项目总览,项目记忆,PRD,新建文档'&&!$('.moreNav')",
      );
      await until("$$('.chart[data-ready]').length===1&&!!$('.chart svg')");
      await check("$$('.docTable').length>=14&&$$('.callout').length===3&&$('.callout.warn')&&$('.codeBox').innerText.includes('{dish_name}')");
      await check("$('[data-sub=\"2.1 需求背景\"]')&&$('[data-sub=\"F1 检索后生成\"]')&&$('.cellItem')");
      await js("P.mainPrd.questions=[{q:'低分的介绍谁来改？',options:['运营自己改','退回让 AI 重写']},{q:'资料从哪里来？',options:['运营手动录入','从已有菜品库导入']}];redrawPrd()");
      await check("$$('.markPill').length===3&&$$('.askCard fieldset').length===2");
      await js("$('.reader').scrollTop=0");
      await snap('doc-top');
      await js("subNode('3.1 主流程').scrollIntoView({block:'start'})");
      await snap('doc-flow');
      await js("secNode('Agent 设计').scrollIntoView({block:'start'})");
      await snap('doc-agent');
      await click('main.solo');
      await check("getComputedStyle($('.companion')).display==='none'&&$('.prdBody').clientWidth>760");
      await snap('solo');
      await click('main.solo');
      await check("getComputedStyle($('.companion')).display!=='none'");
      await click('main.outline');
      await check("$$('.outline .sub').length>=12");
      await snap('outline');
      await js("tap('main.gotoSub:F2 低分标记')");

      // 逐条核对待确认，连续采纳可以一次退回
      await click('main.next');
      await check("$('.prdBar.reviewing').innerText.includes('3 分钟')&&!!$('.markPill.now')");
      await snap('review');
      await click('main.accept');
      await check("$$('.markPill').length===2&&$('.prdBar.reviewing').innerText.includes('低分标记：')");
      await click('main.accept');
      await check("$$('.markPill').length===1&&P.mainPrd.history.length===2");
      await click('main.markDone');

      // 回答选择题：改正文、写变更记录、记进记忆，都能撤销
      await js("$$('[name=ask0]')[1].click()");
      let count = sent.length;
      await click('main.ask');
      await until('!prdRun');
      ok(kinds(count) === 'edit', '选择题只应发一次请求');
      ok(sent.at(-1).input.用户这次说.includes('退回让 AI 重写'), '选择没有发给模型');
      await check("whole().includes('自动退回重写一次')&&!$('.askCard')");
      await check("P.memory.some(m=>m.title==='低分谁来改')&&$('.logSec').innerText.includes('低分改为自动退回重写')");
      await snap('edited');
      await js("tap($$('.piece .link').at(-2).dataset.do)");
      await check("$('.diff-add').innerText.includes('自动退回重写')&&!$('.diffRows').innerText.includes('---')");
      await snap('diff');
      await click('close');
      await js("tap($$('.piece .ghost').at(-1).dataset.do)");
      await check("!whole().includes('自动退回重写一次')&&!$('.logSec').innerText.includes('低分改为')");

      // 提问只回答，不改正文
      const before = await js('whole()');
      await click('main.quick:0');
      await until('!prdRun');
      ok((await js('whole()')) === before, '提问不应改正文');
      await check("$$('.turn.robot').at(-1).innerText.includes('知识库连不上')&&$('.quickRow').innerText.includes('就按你说的改')");

      // 双击直接改一个格子、一句话
      await js(
        "(()=>{const el=$$('[data-sec=\"功能规划\"] td').find(x=>x.innerText==='先把单篇写准');el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));if(!inlineEdit)throw Error('没有进入编辑');el.textContent='先把单篇写准|再说\\n批量下一版做';endInline(true)})()",
      );
      await check("whole().includes('| 批量生成 | 先把单篇写准\\\\|再说<br>批量下一版做 | 做完再加 |')");
      await check("$('[data-sec=\"功能规划\"]').innerText.includes('先把单篇写准|再说')&&$('.logSec').innerText.includes('手动修改「功能规划」')");
      await js(
        "(()=>{const el=$('[data-sec=\"项目背景\"] .callout [data-ln]');el.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));el.textContent='事实不能错。';endInline(true)})()",
      );
      await check("whole().includes('> 📌 事实不能错。')");

      // 手动编辑、历史版本、导出、复制
      await click('main.edit:1');
      await js("fill('#prdEditor',$('#prdEditor').value+'\\n\\n手动补一条')");
      await say('改一下');
      await check('!prdRun&&P.mainPrd.editing');
      await js("fill('#mainSay','')");
      await click('main.editSave');
      await check("$('.prdBody').innerText.includes('手动补一条')&&!P.mainPrd.editing");
      await click('main.versions');
      await click('main.compare:0');
      await check("$('.diff-add').innerText.includes('手动补一条')");
      await click('close');
      await click('main.versions');
      await click('main.restore:0');
      await check("!$('.prdBody').innerText.includes('手动补一条')");
      await click('main.export');
      await check("$('.pop').innerText.includes('F1 检索后生成')&&!$('.pop').innerText.includes('页面与交互')");
      await click('main.exportAll');
      await pause(120);
      const text = fs.readFileSync(path.join(root, 'export.md'), 'utf8');
      ok(
        text.startsWith('# 【PRD】异地特色菜介绍\n\n## 变更记录\n\n| 版本 |') && text.includes('### 2.1 需求背景'),
        '导出格式不对 ' + text.slice(0, 200),
      );
      await click('main.export');
      await click('main.exportOne:0');
      await pause(120);
      const one = fs.readFileSync(path.join(root, 'export.md'), 'utf8');
      ok(one.includes('检索后生成') && !one.includes('低分标记'), '单功能导出范围不对');
      await until("!!$('.chart svg')");
      await click('main.export');
      await click('main.copy');
      for (let i = 0; i < 60 && !copied; i++) await pause(40);
      ok(copied?.html.includes('<table') && copied.html.includes('data:image/png;base64') && !copied.html.includes('data-do'), '复制内容不对');
      fs.writeFileSync(path.join(root, 'copied.html'), copied.html);

      // 说一句就能另写一份文档，两份互不影响
      count = sent.length;
      const main = await js('whole()');
      await say('再写一份竞品分析');
      await until("!prdRun&&P.docs?.[0]?.sections.length===2");
      ok(kinds(count) === 'create,other', '新建文档的请求不对 ' + kinds(count));
      ok(sent.at(-1).input.主PRD.includes('检索后生成'), '新文档没有参考 PRD');
      await check("v==='prd'&&a===P.docs[0].id&&$('.docTitle').innerText==='竞品分析'&&$$('.docNav button').length===5");
      ok((await js('whole()')) === main, '写别的文档不应改 PRD');
      await snap('second-doc');
      await js("nav('prd/'+P.id)");
      await until("$('.docTitle').innerText.includes('【PRD】')");
      await check("$('.thread').innerText.includes('新建了《竞品分析》')");

      // 新建空白文档、改名、删除、找回
      await click('main.newDoc');
      await snap('new-doc');
      await js("tap('main.docIdea:会议纪要');tap('main.docMake:blank')");
      await until("P.docs.length===2&&!!$('#prdEditor')");
      await js("fill('#prdEditor','定了先做单篇。')");
      await click('main.editSave');
      await check("P.docs[1].sections[0].body==='定了先做单篇。'");
      await click('main.more');
      await click('main.rename');
      await js("fill('#docName','第一次会议');tap('main.renameSave')");
      await check("$('.docTitle').innerText==='第一次会议'");
      await click('main.more');
      await click('main.remove');
      await click('main.removeOk');
      await until("v==='overview'");
      await check("$$('.docNav button').length===5&&$$('.projPage .docRow').length===2");
      await js("tap('main.docBack:'+P.docs[1].id)");
      await until("v==='prd'&&$('.docTitle').innerText==='第一次会议'");

      // 上传资料，写的时候会用上
      await js("nav('overview/'+P.id)");
      await until("v==='overview'");
      await js("addMaterials([new File(['涮牛肚是四川、重庆一带的传统名菜。'],'菜品百科.txt',{type:'text/plain'})])");
      await until("P.ev.length===1&&!studyJob");
      await check("$('.projPage').innerText.includes('菜品百科')&&$('.thread').innerText.includes('读完了')");
      await js("$('.reader').scrollTop=0");
      await snap('overview');
      await js("tap('main.file:0')");
      await check("$('.modal').innerText.includes('四川、重庆')");
      await click('close');
      count = sent.length;
      await say('低分改成退回重写');
      await until('!prdRun');
      ok(sent.at(-1).input.用户上传的资料[0].内容.includes('四川、重庆'), '资料没有发给助手');
      await check("v==='overview'&&$('.piece').innerText&&$$('.piece').some(x=>x.innerText.includes('《PRD》'))");
      await js("nav('memory/'+P.id)");
      await until("v==='memory'");
      await check("$$('.factRow').length===3&&!!$('#mainSay')");
      await snap('memory');

      // 旧模块不占目录，旧入口说“写 PRD”会回到这里
      await js("nav('features/'+P.id)");
      await until("v==='features'");
      await check("$$('.docNav button').length===6&&!!$('.recallBar')");
      await js("fill('#say','帮我写一份 PRD，补上重新生成');tap('triSend')");
      await until("v==='prd'&&!prdRun&&P.mainPrd.chat.some(x=>x.text?.includes('补上重新生成'))");

      // 中途出错保留已写部分，自动重试一次后可以接着写
      await click('go:home');
      await check("$('.thread').innerText.includes('先和你把用户场景捋清楚')&&!$('.companion [data-do^=\"coach\"]')");
      await snap('home');
      // 在首页右侧说一句，也会建好项目，先捋需求。没捋完也能写，但要先看到还差什么
      await js("fill('#intro','给门店做排班工具，店长每周排一次');tap('memSend')");
      await scoutAt(1);
      await click('main.skip');
      await check("$('.modal').innerText.includes('主管抽查介绍')&&$('.modal').innerText.includes('本期做不做')");
      await snap('scout-skip');
      await click('main.skipNo');
      await check("!$('.modal')&&!!$('.scoutCard')&&!prdRun");
      // 问满了轮数还没说清：如实说，不替用户填满，建议接着捋
      await js("(()=>{const x=P.mainPrd.scout;window.keep={questions:x.questions,round:x.round};Object.assign(x,{done:true,questions:[],round:5});redrawPrd()})()");
      await check("$('.askCard .primary').dataset.do==='main.scout'&&$('.askCard').innerText.includes('问了 5 轮')&&!$('[data-do=\"main.write\"]')&&$('.barState').innerText.includes('0 / 2')");
      await snap('scout-limit');
      await js("Object.assign(P.mainPrd.scout,window.keep,{done:false});redrawPrd()");
      count = sent.length;
      failures = [null, 503, 503];
      await click('main.skip');
      await click('main.skipOk');
      await until("v==='prd'&&!prdRun&&P.mainPrd?.chat.at(-1)?.who==='x'");
      ok(sent.length === count + 3, '第二步应当自动重试一次');
      ok(sent[count].system.includes('还有没捋完的地方'), '没捋完就写时要说明');
      await check("P.mainPrd.sections.length===1&&P.mainPrd.pending.done.join()==='0'");
      await snap('interrupted');
      failures = ['cut'];
      pace = 5;
      await click('main.resume');
      await until('!prdRun&&!P.mainPrd.pending');
      ok(sent.length === count + 9, '接着写不应重写第一步 ' + kinds(count));

      // 停止后不再应用结果，换页面不会中断
      pace = 250;
      await say('低分怎么处理');
      await until('!!prdRun');
      await click('main.stop');
      await pause(500);
      await check("!prdRun&&P.mainPrd.chat.at(-1).text.includes('没有改动')&&!P.mainPrd.chat.at(-1).changed");
      await click('main.retry');
      const id = await js('P.id');
      await click('go:home');
      await until('!prdRun');
      await check(`S.ps[${id}].mainPrd.chat.at(-1).changed?.length===1&&v==='home'`);

      // 没有内容时先问一句，不发请求
      await click('new');
      const quiet = sent.length;
      await js("fill('#intro','帮我写一份 PRD');tap('memSend')");
      await until("v==='prd'");
      await check("!prdRun&&P.mainPrd.chat.length===2&&P.name.startsWith('新项目')&&!!$('.prdEmpty')");
      ok(sent.length === quiet, '没有想法时不应调用模型');
      await snap('ask-first');

      // 旧项目：以前聊过的内容会用上；旧版式能看能改，也能换成新版式
      await js(`(()=>{const p=project(S.ps.length,null);p.name='旧项目';p.ws=S.ws;prime(p);
        p.threads.p_0={key:'p',n:0,turns:[['a','按哪种方式验收？\\n选项 A｜人工核对\\n选项 B｜自动评分'],['u','我选择 A「人工核对」。请按这一项继续核对并写 PRD。'],['a','好'],['u','请为「版本 · V1.0」起草一份完整的 PRD。正文只写已确定的内容。']],values:[],pending:false,paused:false,input:'',edit:false,step:0};
        p.memory=[{title:'首版范围',value:'只做中文逐字稿'}];p.outputs=[{id:'old',title:'团队 PRD',text:'# 旧稿\\n\\n只查一份逐字稿',date:'之前'}];
        p.mainPrd={sections:[{name:'背景与问题',body:'找原话要翻半小时。'},{name:'功能',body:'### 找原话（P0）\\n- **操作**　输入一句话。'},{name:'验收标准',body:'能找到。'}],chat:[],history:[{rev:0,why:'改过',at:'12/28 10:00',sections:[]}],questions:[],rev:1,input:''};
        S.ps.push(p);save();nav('prd/'+p.id)})()`);
      await until("P?.name==='旧项目'&&v==='prd'");
      await check("$('.styleTip')&&$('.prdBody').innerText.includes('一、背景与问题')&&$$('.prdSec').length===3");
      await snap('old-style');
      pace = 0; // 回得最快时，进度和最终结果可能同时到
      count = sent.length;
      await click('main.rewrite');
      await until('!prdRun');
      const last = sent[count].input;
      ok(
        last.用户说过的话[0].includes('按哪种方式验收') && last.用户说过的话[0].includes('人工核对'),
        '旧选择没有带上问题',
      );
      ok(last.项目记忆[0].includes('中文逐字稿') && last.旧稿.includes('翻半小时'), '旧资料没有带上');
      await check("P.name==='旧项目'&&P.mainPrd.sections.length===9&&!$('.styleTip')&&P.mainPrd.history.some(h=>h.why==='换新版式之前')");
      // 写好的 PRD 也能重新捋一遍，反悔了能退回
      await click('main.more');
      await click('main.resort');
      await scoutAt(1);
      ok(sent.at(-1).input.旧稿.includes('检索后生成'), '重新捋时没有看原来的 PRD');
      await check("$('.scoutBack')&&!P.mainPrd.sections.length");
      await click('main.scoutBack');
      await check("P.mainPrd.sections.length===9&&!$('.useCase')&&$('.prdBody').innerText.includes('F1 检索后生成')");
      // 没捋过就写、写到一半停下的，也能回头先捋。半截稿子不当依据，反悔了还能接着写
      await js("(()=>{P.mainPrd.pending={done:[0]};redrawPrd()})()");
      await check("$('.barState').innerText.includes('写到一半')&&$('.prdBar [data-do=\"main.resume\"]')");
      await click('main.resort');
      await scoutAt(1);
      ok(!String(sent.at(-1).input.旧稿).includes('检索后生成'), '半截稿子不应当依据');
      await check("$('.scoutBack')&&!P.mainPrd.pending&&!P.mainPrd.sections.length&&!$('[data-do=\"main.resume\"]')");
      await click('main.scoutBack');
      await check("P.mainPrd.sections.length===9&&P.mainPrd.pending.done.join()==='0'&&!P.mainPrd.scout");
      await js("(()=>{delete P.mainPrd.pending;save();redrawPrd()})()");
      await js("nav('overview/'+P.id)");
      await until("v==='overview'");
      await js("$$('.projMore').at(-1).open=true;$('.reader').scrollTop=9999");
      await check("$$('.projMore').at(-1).innerText.includes('历史 PRD 稿')&&$$('.projMore').at(-1).innerText.includes('以前的对话')");
      await snap('older');
      await js('location.reload()');
      if (errors.length) throw Error('Console: ' + errors.join(','));
      console.log(
        'PASS docs: scenes first, live writing, self check, charts, sidebar, review marks, inline edit, versions, export, copy, second document, materials, memory, retry, resume, stop, old layout',
      );
      app.exit(0);
    } catch (e) {
      console.error(e, errors, kinds(), await js('document.body.innerText.slice(-600)').catch(() => ''));
      await snap('failure');
      app.exit(1);
    }
  });
});
