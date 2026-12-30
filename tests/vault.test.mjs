import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const open = createRequire(import.meta.url)('../src/vault.cjs');

test(
  '密钥存进钥匙串后能原样读回、覆盖和删除，不同数据目录互不影响',
  { skip: process.platform !== 'darwin' },
  async () => {
    const root = mkdtempSync(join(tmpdir(), 'yunfan-vault-')),
      file = join(root, 'test key.keychain');
    // 只用临时钥匙串，不碰登录钥匙串。
    execFileSync('/usr/bin/security', ['create-keychain', '-p', 'test', file]);
    try {
      const a = open('/data/a', file),
        b = open('/data/b', file);
      assert.equal(await a.read(), '');
      await a.write('sk-Test "引号" \\ $HOME `x`');
      assert.equal(await a.read(), 'sk-Test "引号" \\ $HOME `x`');
      assert.equal(await b.read(), '');
      await a.write('sk-second');
      await b.write('sk-other');
      assert.equal(await a.read(), 'sk-second');
      await a.remove();
      await a.remove();
      assert.equal(await a.read(), '');
      assert.equal(await b.read(), 'sk-other');
    } finally {
      execFileSync('/usr/bin/security', ['delete-keychain', file]);
      rmSync(root, { recursive: true });
    }
  },
);
