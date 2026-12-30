// 密钥存取的桌面流程。使用临时数据目录、临时钥匙串和本机模拟模型，不读登录钥匙串。
const { app, safeStorage } = require('electron'),
  { execFileSync } = require('node:child_process'),
  { DatabaseSync } = require('node:sqlite'),
  fs = require('node:fs'),
  http = require('node:http'),
  os = require('node:os'),
  path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yunfan-key-'));
const keychain = path.join(root, 'test.keychain');
execFileSync('/usr/bin/security', ['create-keychain', '-p', 'test', keychain]);
process.env.YUNFAN_KEYCHAIN = keychain;
app.setPath('userData', root);
// 系统弹窗只会出现在这里。数一数旧密钥被要了几次。
let asked = 0,
  denied = false;
safeStorage.decryptString = (b) => {
  asked++;
  if (denied) throw Error('denied');
  return b.toString();
};
safeStorage.encryptString = () => {
  throw Error('新版不应再写旧格式');
};
const seen = [];
const server = http.createServer(async (req, res) => {
  for await (const _ of req);
  seen.push(req.headers.authorization);
  res.end(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }));
});
const finish = (code) => {
  execFileSync('/usr/bin/security', ['delete-keychain', keychain]);
  app.exit(code);
};
server.listen(0, '127.0.0.1', () =>
  require(
    process.argv[2]
      ? path.resolve(process.argv[2], 'Contents/Resources/app/src/main.cjs')
      : '../src/main.cjs',
  ),
);
setTimeout(() => {
  console.error('timeout');
  finish(2);
}, 30000);
app.on('browser-window-created', (_, win) => {
  win.hide();
  win.webContents.once('did-finish-load', async () => {
    const js = (s) => win.webContents.executeJavaScript(s, true);
    const base = `http://127.0.0.1:${server.address().port}/v1`;
    const send = (d) =>
      js(`window.yunfan.configure(${JSON.stringify({ base, model: 'm', enabled: true, ...d })})`);
    const file = new DatabaseSync(path.join(root, 'yunfan.sqlite'));
    const settings = () => JSON.parse(file.prepare('SELECT data FROM settings WHERE id=1').get().data);
    const legacy = (key) => {
      const { vault, ...c } = settings();
      const kept = key.startsWith('+') ? { vault } : {};
      const secret = Buffer.from(key.replace('+', '')).toString('base64');
      file.prepare('UPDATE settings SET data=? WHERE id=1').run(JSON.stringify({ ...c, ...kept, secret }));
    };
    const ok = (cond, why) => {
      if (!cond) throw Error(why);
    };
    try {
      // 新填的密钥直接存进钥匙串，数据库里没有明文，也不经过旧通道
      const saved = await send({ action: 'save', key: 'sk-new' });
      ok(saved.config.hasKey && !('secret' in saved.config) && !('vault' in saved.config), '保存结果不对');
      ok(!JSON.stringify(settings()).includes('sk-new') && !settings().secret, '密钥留在了数据库里');
      ok((await send({ action: 'test' })).ok && seen.at(-1) === 'Bearer sk-new', '没有用上新密钥');
      ok(
        (await send({ action: 'test', key: 'sk-try' })).ok && seen.at(-1) === 'Bearer sk-try',
        '没有测试输入的密钥',
      );
      await send({ action: 'test' });
      ok(seen.at(-1) === 'Bearer sk-new' && asked === 0, '测试连接改动了已保存的密钥');

      // 旧版留下的密钥只问一次
      legacy('sk-old');
      for (let i = 0; i < 3; i++) ok((await send({ action: 'test' })).ok, '旧密钥不能用');
      ok(asked === 1 && seen.at(-1) === 'Bearer sk-old', '旧密钥应当只问一次，实际 ' + asked);
      ok(settings().secret, '旧版应用还要用的密文不应删除');
      ok((await send({ action: 'save' })).config.hasKey, '保存其他设置后密钥丢了');
      await send({ action: 'test' });
      ok(asked === 1, '保存其他设置后又问了一次');

      // 在旧版里换过密钥，要重新搬一次；拒绝时给出能看懂的说明，之后仍可重试
      legacy('+sk-changed');
      denied = true;
      ok((await send({ action: 'test' })).error.includes('允许'), '拒绝后的说明不对');
      denied = false;
      ok((await send({ action: 'test' })).ok && seen.at(-1) === 'Bearer sk-changed', '没有用上换过的密钥');

      // 换服务地址或清除时，钥匙串里的记录一起删掉
      ok(!(await send({ action: 'save', clear: true })).config.hasKey, '清除后仍显示有密钥');
      await send({ action: 'test' });
      ok(seen.at(-1) === undefined || !seen.at(-1).includes('sk-'), '清除后仍在使用密钥');
      let left = true;
      try {
        execFileSync(
          '/usr/bin/security',
          ['find-generic-password', '-s', 'cn.yunfan.aipm.desktop.model-key', keychain],
          {
            stdio: 'ignore',
          },
        );
      } catch {
        left = false;
      }
      ok(!left, '钥匙串里还有记录');
      console.log('PASS key: save, test, one-time move from old version, denied, changed, cleared');
      finish(0);
    } catch (e) {
      console.error(e);
      finish(1);
    }
  });
});
