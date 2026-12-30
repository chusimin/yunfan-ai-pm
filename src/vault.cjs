// 模型密钥存进 macOS 登录钥匙串，由系统自带的 security 工具读写。
// 应用是临时签名，每次打包签名都会变。应用自己去读钥匙串，系统每次都会当成新应用来询问。
// 密钥只走标准输入，不出现在命令参数里。每个数据目录各用一条记录，测试不会碰到正式的那条。
const { execFile, spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const tool = '/usr/bin/security';
const service = 'cn.yunfan.aipm.desktop.model-key';
const digest = (s) => createHash('sha256').update(s).digest('hex');
module.exports = function open(folder, keychain = '') {
  const account = digest(folder).slice(0, 16),
    where = ['-a', account, '-s', service],
    tail = keychain ? [keychain] : [];
  const run = (args) =>
    new Promise((resolve) =>
      execFile(tool, [...args, ...tail], { timeout: 20000 }, (e, out) =>
        resolve({ code: e ? e.code : 0, out }),
      ),
    );
  async function read() {
    const { code, out } = await run(['find-generic-password', ...where, '-w']);
    if (code === 44) return '';
    if (code) throw Error('没能从钥匙串读到密钥');
    return Buffer.from(out.trim(), 'base64').toString('utf8');
  }
  async function write(key) {
    if (key.length > 2000) throw Error('密钥太长，请检查是否粘贴错了');
    const line = ['add-generic-password', '-U', ...where, '-l', '"YunFan AI PM model key"', '-w']
      .concat(Buffer.from(key).toString('base64'), keychain ? JSON.stringify(keychain) : [])
      .join(' ');
    await new Promise((resolve, reject) => {
      const child = spawn(tool, ['-i'], { stdio: ['pipe', 'ignore', 'ignore'], timeout: 20000 });
      child.on('error', reject);
      child.on('close', resolve);
      child.stdin.on('error', () => {});
      child.stdin.end(line + '\n');
    });
    // 交互模式出错时也可能返回成功，读回来比对才算数。
    if ((await read()) !== key) throw Error('没能把密钥存进钥匙串');
  }
  async function remove() {
    const { code } = await run(['delete-generic-password', ...where]);
    if (code && code !== 44) throw Error('没能从钥匙串删除密钥');
  }
  return { read, write, remove, digest };
};
