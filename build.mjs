import { execFileSync as exec } from 'node:child_process';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const version = require('./package.json').version;
if (process.platform !== 'darwin') throw Error('此打包命令需要 macOS');
const workbench = process.argv.includes('--workbench');
const review = process.argv.includes('--review');
const stable = workbench || review || process.argv.includes('--connection');
const standard = stable || process.argv.includes('--prd');
const studio = standard || process.argv.includes('--studio');
const dir = workbench
  ? 'dist/云帆 AI PM - PRD 工作台.app'
  : review
    ? 'dist/云帆 AI PM - PRD 评审.app'
    : stable
      ? 'dist/云帆 AI PM - 连接修复.app'
      : standard
        ? 'dist/云帆 AI PM - 标准 PRD.app'
        : studio
          ? 'dist/云帆 AI PM - 项目助手.app'
          : process.argv.includes('--docs')
            ? 'dist/云帆 AI PM - 文档助手.app'
            : process.argv.includes('--memory')
              ? 'dist/云帆 AI PM - 记忆预览.app'
              : process.argv.includes('--preview')
                ? 'dist/云帆 AI PM - Skill 预览.app'
                : 'dist/云帆 AI PM.app',
  root = dir + '/Contents',
  res = root + '/Resources',
  dest = res + '/app';
const base = path.dirname(path.dirname(path.dirname(path.dirname(require('electron')))));
fs.mkdirSync('dist', { recursive: true });
if (fs.existsSync(dir)) {
  if (
    !fs.existsSync(dest + '/package.json') ||
    JSON.parse(fs.readFileSync(dest + '/package.json')).name !== 'yunfan-ai-pm'
  )
    throw Error('目标另有用途');
  fs.renameSync(dir, fs.mkdtempSync(path.join(tmpdir(), 'yunfan-previous-')) + '/云帆 AI PM.app');
}
exec('ditto', [base + '/Electron.app', dir]);
fs.mkdirSync(dest);
for (const f of ['LICENSE', 'LICENSES.chromium.html']) fs.copyFileSync(base + '/' + f, res + '/' + f);
fs.unlinkSync(res + '/default_app.asar');
for (const [f, info] of Object.entries(require('./package-lock.json').packages)) {
  if (!f || info.dev) continue;
  fs.cpSync(f, dest + '/' + f, { recursive: true });
}
for (const f of ['ui', 'src', 'package.json']) fs.cpSync(f, dest + '/' + f, { recursive: true });
if (studio)
  exec('swiftc', [
    '-module-cache-path',
    fs.mkdtempSync(path.join(tmpdir(), 'yunfan-swift-')),
    '-O',
    'src/extract.swift',
    '-o',
    dest + '/src/extract-pdf',
  ]);
const plist = root + '/Info.plist';
exec('plutil', ['-remove', 'ElectronAsarIntegrity', plist]);
for (const [k, v] of Object.entries({
  Identifier: 'cn.yunfan.aipm.desktop',
  DisplayName: '云帆 AI PM',
  Name: '云帆 AI PM',
  ShortVersionString: version,
  Version: version,
  Executable: 'Yunfan',
}))
  exec('plutil', ['-replace', 'CFBundle' + k, '-string', v, plist]);
fs.renameSync(root + '/MacOS/Electron', root + '/MacOS/Yunfan');
function chunk(tag, body) {
  const size = Buffer.alloc(4);
  size.writeUInt32BE(body.length + 8);
  return Buffer.concat([Buffer.from(tag), size, body]);
}
const icons = ['icp4', 'ic11', 'icp5', 'ic12', 'ic07', 'ic13', 'ic08', 'ic14', 'ic09', 'ic10'].map(
  (tag, i) => {
    const size = [16, 32, 128, 256, 512][i >> 1];
    return chunk(tag, fs.readFileSync(`assets/app.iconset/icon_${size}x${size}${i % 2 ? '@2x' : ''}.png`));
  },
);
fs.writeFileSync(res + '/electron.icns', chunk('icns', Buffer.concat(icons)));
exec('codesign', ['--force', '--deep', '--sign', '-', dir], { stdio: 'inherit' });
exec('codesign', ['--verify', '--deep', '--strict', dir], { stdio: 'inherit' });
console.log('Built', path.resolve(dir));
