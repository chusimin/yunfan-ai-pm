import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
const root = mkdtempSync(join(tmpdir(), 'yunfan-launch-'));
const executable = (process.argv[2] || 'dist/云帆 AI PM.app') + '/Contents/MacOS/Yunfan';
const file = join(root, 'yunfan.sqlite');
for (const round of [1, 2]) {
  const child = spawn(executable, ['--user-data-dir=' + root], { stdio: 'inherit' });
  const exit = once(child, 'exit');
  try {
    for (let count = 0; count < 40 && !existsSync(file); count++) await delay(200);
    await delay(1800);
    assert.equal(child.exitCode, null);
    const db = new DatabaseSync(file, { readOnly: true });
    const row = db.prepare('SELECT * FROM workspace WHERE id=1').get();
    assert.ok(row.rev >= 1);
    assert.deepEqual(JSON.parse(row.data).ps, []);
    db.close();
    console.log('PASS standalone launch', round, 'workspace revision', row.rev);
  } finally {
    child.kill('SIGTERM');
    await exit;
  }
}
