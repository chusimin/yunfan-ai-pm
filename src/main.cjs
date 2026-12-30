const {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  dialog,
  safeStorage,
  session,
  shell,
} = require('electron');
const path = require('node:path'),
  fs = require('node:fs'),
  { pathToFileURL } = require('node:url');
const file = path.resolve(__dirname, '../ui/index.html');
let win, db, controller;
app.setName('云帆 AI PM');
if (app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  const root = path.join(app.getPath('appData'), '云帆 AI PM');
  fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  app.setPath('userData', root);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    win?.restore();
    win?.focus();
  });
  app
    .whenReady()
    .then(start)
    .catch((e) => {
      dialog.showErrorBox('启动失败', e.message);
      app.quit();
    });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => {
    controller?.abort();
    db?.close();
  });
}
async function start() {
  const { timeline, resultText } = await import('./timeline.mjs');
  const { catalog, pages, parseSkill, scope } = await import('./workflow.mjs');
  const { methods, dispatch } = await import('./auto.mjs');
  const { endpoint, completion, connectTimeout } = await import('./harness.mjs');
  db = require('./store.cjs')(path.join(app.getPath('userData'), 'yunfan.sqlite'));
  const trusted = (e) =>
    e.sender === win?.webContents &&
    e.senderFrame === win.webContents.mainFrame &&
    e.senderFrame.url.split('#')[0] === pathToFileURL(file).href;
  const keys = require('./vault.cjs')(app.getPath('userData'), process.env.YUNFAN_KEYCHAIN);
  // vault 为 own 表示密钥是新版存的，否则记着它是从哪份旧密文搬来的。旧版应用仍读 secret。
  const hasKey = (c) => !!c.secret || c.vault === 'own';
  const safe = ({ secret, vault, ...rest }) => ({
    ...rest,
    hasKey: hasKey({ secret, vault }),
    catalog,
    pages,
    methods,
  });
  async function access({ secret, vault, ...c }) {
    if (!hasKey({ secret, vault })) return { ...c, key: '' };
    const from = secret ? keys.digest(secret) : 'own';
    if (vault === from) {
      const key = await keys.read();
      if (key) return { ...c, key };
      if (!secret) throw Error('没找到已保存的密钥，请在“模型与 Skill 设置”里重新填写');
    }
    // 旧版留下的密钥只有这里会读，系统会问一次。搬完以后不再经过这一步。
    let key;
    try {
      key = safeStorage.decryptString(Buffer.from(secret, 'base64'));
    } catch {
      throw Error('系统没有允许读取以前保存的密钥。请重试并点“允许”，或在“模型与 Skill 设置”里重新填写');
    }
    try {
      await keys.write(key);
      db.set({ ...db.settings(), vault: from });
    } catch (e) {
      console.error(e.message);
    }
    return { ...c, key };
  }
  const message = (e) =>
    ['AbortError', 'TimeoutError'].includes(e.name)
      ? '已取消或请求超时'
      : e.message === 'fetch failed'
        ? connectTimeout(e)
          ? '两次都没连上模型服务，原文已保留'
          : '模型请求连接失败，本地文档未改动'
        : e instanceof SyntaxError
          ? '服务未返回有效 JSON'
          : e.message;
  for (const [name, fn] of Object.entries({
    load: () => ({ ...db.load(), config: safe(db.settings()) }),
    store: (data) => db.store(data),
  })) {
    ipcMain.on(name, (e, data) => {
      try {
        if (!trusted(e)) throw Error('无权访问');
        e.returnValue = fn(data);
      } catch (x) {
        e.returnValue = { error: message(x) };
      }
    });
  }
  ipcMain.on('cancel', (e) => {
    if (trusted(e)) controller?.abort();
  });
  function handle(name, fn) {
    ipcMain.handle(name, async (e, data) => {
      try {
        if (!trusted(e)) throw Error('无权访问');
        return await fn(data);
      } catch (x) {
        return { error: message(x) };
      }
    });
  }
  handle('configure', async (d) => {
    let c = db.settings();
    if (controller) throw Error('请等待当前任务结束');
    if (d.action === 'save' || d.action === 'test') {
      const base = endpoint(d.base);
      if (!/^[a-zA-Z0-9_./:-]{1,160}$/.test(d.model)) throw Error('请填写有效模型 ID');
      const kept = base === c.base && !d.clear,
        fresh = !d.clear && d.key ? String(d.key) : '';
      if (!kept) {
        delete c.secret;
        delete c.vault;
      }
      c.base = base;
      c.model = d.model;
      c.enabled = !!d.enabled;
      if (
        (c.enabled || d.action === 'test') &&
        !fresh &&
        !hasKey(c) &&
        new URL(base).hostname === 'api.deepseek.com'
      )
        throw Error('请填写 DeepSeek API Key');
      if (d.action === 'test') {
        const reply = await completion(
          fresh ? { ...c, key: fresh } : await access(c),
          [{ role: 'user', content: 'Reply with OK.' }],
          [],
          AbortSignal.timeout(30000),
        );
        if (!reply.content) throw Error('未收到有效回复');
        return { ok: true };
      }
      if (fresh) {
        await keys.write(fresh);
        delete c.secret;
        c.vault = 'own';
      } else if (!kept) await keys.remove();
    } else if (d.action === 'auto') {
      c.autoSkills = c.autoSkills === false;
    } else if (d.action === 'method') {
      if (!methods.some((m) => m.name === d.name)) throw Error('方法不存在');
      const disabled = new Set(c.disabledMethods || []);
      if (disabled.has(d.name)) disabled.delete(d.name);
      else disabled.add(d.name);
      c.disabledMethods = [...disabled];
    } else if (d.action === 'import') {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        title: '选择 SKILL.md',
        properties: ['openFile'],
        filters: [{ name: 'Markdown', extensions: ['md'] }],
      });
      if (canceled) return { cancelled: true };
      const file = filePaths[0];
      if (!fs.statSync(file).isFile() || fs.statSync(file).size > 65536)
        throw Error('请选择小于 64 KB 的 Skill 文件');
      const skill = parseSkill(fs.readFileSync(file, 'utf8'), d.route);
      if (c.skills.some((x) => x.name === skill.name && x.route === skill.route))
        throw Error('已导入同名 Skill，需要替换时请先移除旧版');
      c.skills.push(skill);
    } else {
      const x = c.skills[d.index];
      if (!x) throw Error('未找到该 Skill');
      if (d.action === 'remove') c.skills.splice(d.index, 1);
      else if (d.action === 'toggle') {
        const enabled = !x.enabled;
        c.skills.forEach((s) => {
          if (s.route === x.route) s.enabled = false;
        });
        x.enabled = enabled;
      } else throw Error('未知配置操作');
    }
    db.set(c);
    return { config: safe(c) };
  });
  const research = await import('./research.mjs');
  for (const action of ['extract', 'analyse'])
    handle(action, async (d) => {
      const lookup = () => {
        const { state } = db.load(),
          p = state?.ps[d.id];
        if (state?.out || !p || p.ws !== state.ws || p.stage === 7) throw Error('当前项目不可用');
        return p;
      };
      if (controller) throw Error('请等待当前工作完成');
      const p = lookup();
      controller = new AbortController();
      try {
        if (action === 'extract') return await research.extract(d.name, d.bytes, controller.signal);
        const config = db.settings();
        if (!config.enabled) throw Error('原文已保留，启用模型后可重新分析。');
        const record = p.ev.find((e) => e[5]?.id === d.record);
        if (!record) throw Error('调研记录已变化');
        const signal = controller.signal;
        const findings = await research.analyse(
          record[5].original,
          async (messages, i, count) => {
            lookup();
            win.webContents.send('research-progress', { record: d.record, step: i + 1, count });
            return completion(
              await access(config),
              messages,
              [],
              AbortSignal.any([signal, AbortSignal.timeout(90000)]),
            );
          },
          signal,
        );
        return { findings };
      } finally {
        controller = null;
      }
    });
  handle('exportMarkdown', async ({ title, text }) => {
    if (typeof text !== 'string' || !text.trim() || typeof title !== 'string' || db.load().state?.out)
      throw Error('没有可导出的文档');
    const name =
      title
        .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
        .replace(/\.md$/i, '')
        .trim()
        .slice(0, 80) || '云帆文档';
    const { filePath, canceled } = await dialog.showSaveDialog(win, {
      title: '导出 Markdown',
      defaultPath: name + '.md',
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (canceled || !filePath) return { cancelled: true };
    if (!/\.md$/i.test(filePath)) throw Error('请使用 .md 扩展名');
    await fs.promises.writeFile(filePath, text, 'utf8');
    return { ok: true };
  });
  handle('agent', async (d) => {
    const c = db.settings(),
      { state, rev } = db.load();
    if (!c.enabled || rev !== d.rev || controller) throw Error('会话或配置已变化，请重试');
    const task = scope(state, d, c.skills);
    task.requirePrdScope = true;
    const id = d.runId;
    if (typeof id !== 'string' || !/^[-a-f0-9]{36}$/.test(id)) throw Error('本轮请求编号无效');
    db.start(id, d.id, '未执行', c.model);
    controller = new AbortController();
    const signal = controller.signal;
    const audit = timeline(id, (packet) => {
      if (!signal.aborted && !win.isDestroyed()) win.webContents.send('progress', packet);
    });
    const progress = audit.emit;
    function closeRun(status, title, detail, result = {}) {
      const trace = audit.finish(status, title, detail);
      const actual = trace.events.filter((e) => e.kind === 'skill').map((e) => e.name);
      db.end(id, status, {
        skill: actual.join(' → ') || '未加载',
        steps: trace.events.filter((e) => e.kind === 'model').length,
        calls: trace.events.filter((e) => e.kind === 'tool').length,
      });
      return { ...result, trace };
    }
    try {
      progress({
        kind: 'scope',
        title: d.intake ? '新建项目对话' : '当前项目 · ' + task.skill.description,
        detail:
          c.model +
          ' · 历史候选 ' +
          task.input.history.length / 2 +
          ' 轮，当前提问 1 轮。已压缩范围：' +
          task.recall.range +
          '。' +
          task.recall.warning,
      });

      progress({
        kind: 'access',
        title: '使用已启用的模型',
        detail: d.intake ? '仅使用当前建项草案。' : '按需读取当前项目的资料，工具只读。',
      });
      const result = await dispatch({
        task,
        approve: async (_titles, extra) => {
          signal.throwIfAborted();
          if (db.load().rev !== rev) throw Error('项目已变化，已丢弃旧回复');
          progress({ kind: 'access', title: '补充项目内只读工具', detail: Object.keys(extra).join('、') });
          return true;
        },
        config: await access(c),
        request: (config, messages, tools, signal, options) =>
          completion(config, messages, tools, signal, {
            ...options,
            onReconnect: () =>
              progress({
                kind: 'access',
                title: '连接超时，正在重连',
                detail: '本次请求还没有发出。只重试这一步，不重复已完成的步骤。',
              }),
          }),
        signal,
        progress,
      });
      signal.throwIfAborted();
      if (db.load().rev !== rev) throw Error('项目已变化，已丢弃旧回复');
      if (result.declined)
        return closeRun('declined', '已取消额外读取', '仅完成意图判断，没有调用额外工具。', result);
      const [title, detail] = resultText(result, task.input.fields);
      return closeRun('done', title, detail, result);
    } catch (e) {
      const error = message(e);
      if (!signal.aborted && connectTimeout(e))
        return closeRun(
          'timeout',
          '未能连接模型服务',
          '自动重连一次后仍然超时。还没有生成内容，原文未改动。',
          { error, connectionTimeout: true },
        );
      const status = signal.aborted ? 'cancelled' : e.name === 'TimeoutError' ? 'timeout' : 'failed';
      const title = { cancelled: '已停止', timeout: '已超时', failed: '执行中断' }[status];
      return closeRun(status, title, '未写入文档。可根据下方错误提示重试。', { error });
    } finally {
      controller = null;
    }
  });
  // 粘贴到飞书、Word 这类文档时带上表格和标题，纯文本里是 Markdown。
  handle('copy', ({ text, html }) => {
    if (typeof text !== 'string' || !text.trim()) throw Error('没有可以复制的内容');
    clipboard.write({ text, ...(typeof html === 'string' && html ? { html } : {}) });
    return { ok: true };
  });
  handle('openLink', async (url) => {
    if (!/^https?:$/.test(new URL(url).protocol)) throw Error('只能打开网页链接');
    await shell.openExternal(url);
    return { ok: true };
  });
  // 项目文档：分步起草，或按一句话修改。正文由界面保存，这里只读项目资料。
  const prd = await import('./writer.mjs');
  handle('prd', async (d) => {
    const c = db.settings(),
      { state, rev } = db.load(),
      p = state?.ps?.[d.id];
    if (!c.enabled) throw Error('还没有启用模型');
    if (controller) throw Error('另一项任务还没结束，请稍等再试');
    if (rev !== d.rev) throw Error('项目内容刚有变化，请再发一次');
    if (state.out || !p || p.id !== d.id || (p.ws || 0) !== state.ws || p.stage === 7)
      throw Error('当前项目不可用');
    if (typeof d.runId !== 'string' || !/^[-a-f0-9]{36}$/.test(d.runId)) throw Error('本轮请求编号无效');
    const editing = d.mode === 'revise',
      scouting = d.mode === 'scout',
      doc = d.doc ? p.docs?.find((x) => x.id === d.doc && !x.gone) : p.mainPrd;
    if (!doc) throw Error('这份文档已经不在了');
    const whole = !doc.id || doc.kind === 'prd',
      done = Array.isArray(d.done) ? d.done.filter((x) => Number.isInteger(x)) : [];
    db.start(d.runId, d.id, scouting ? 'prd-scout' : editing ? 'prd-revise' : 'prd-draft', c.model);
    controller = new AbortController();
    const { signal } = controller,
      audit = timeline(d.runId, () => {});
    let steps = 0;
    const finished = []; // 进度和最终结果的到达先后没有保证，结果里再带一份。
    const progress = (event) => {
      if (event.type === 'part') finished.push(event);
      if (event.type === 'start') {
        steps++;
        audit.emit({
          kind: 'model',
          title: scouting
            ? '捋需求场景'
            : editing
            ? '看这份文档，回答或修改'
            : !whole
              ? '写「' + doc.title + '」'
              : event.index === prd.CHECK
                ? '从头核对一遍'
                : '写「' + prd.parts[event.index].title + '」',
        });
      } else if (event.type === 'text') {
        // 边写边显示，不进执行记录。
      } else if (event.type === 'retry') {
        steps++;
        audit.emit({ kind: 'access', title: event.why + '，自动重试' });
      } else
        audit.emit({
          kind: 'step',
          title: event.sections.length
            ? '写好了 ' + event.sections.map((s) => s.name).join('、')
            : '这个产品用不到，跳过',
        });
      if (!signal.aborted && !win.isDestroyed())
        win.webContents.send('prd-progress', { runId: d.runId, ...event });
    };
    const close = (status, title, result) => {
      const trace = audit.finish(status, title);
      db.end(d.runId, status, { steps, calls: 0 });
      return { ...result, parts: finished, trace };
    };
    try {
      const work = { project: p, doc, config: await access(c), signal, progress };
      const result = scouting
        ? await prd.scout({ ...work, message: String(d.message || ''), old: d.old })
        : editing
        ? await prd.revise({ ...work, message: String(d.message || ''), place: d.place })
        : await prd.draft({ ...work, done, old: d.old, ask: d.ask });
      signal.throwIfAborted();
      return close('done', editing || scouting ? '已返回结果' : '写完了', result);
    } catch (e) {
      if (signal.aborted) return close('cancelled', '已停止', { cancelled: true });
      const late = e.name === 'TimeoutError' || connectTimeout(e);
      return close(late ? 'timeout' : 'failed', late ? '等待超时' : '执行中断', {
        error: late ? '模型服务一直没有回应' : message(e),
      });
    } finally {
      controller = null;
    }
  });
  session.defaultSession.setPermissionRequestHandler((web, permission, cb) => cb(false));
  win = new BrowserWindow({
    width: 1470,
    height: 960,
    minWidth: 1040,
    minHeight: 700,
    backgroundColor: '#ffffff',
    title: '云帆 AI PM',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('close', () => controller?.abort());
  await win.loadFile(file);
}
