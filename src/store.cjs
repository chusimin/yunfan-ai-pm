const { DatabaseSync } = require('node:sqlite');
module.exports = function open(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS workspace(id INTEGER PRIMARY KEY, rev INTEGER, data TEXT);
 INSERT OR IGNORE INTO workspace VALUES(1,0,'null');
 CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, data TEXT);
 CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY,started TEXT DEFAULT CURRENT_TIMESTAMP,project INTEGER,skill TEXT,model TEXT,status TEXT,steps INTEGER,calls INTEGER); UPDATE runs SET status='interrupted' WHERE status='running';`);
  return {
    load() {
      let { rev, data } = db.prepare('SELECT rev,data FROM workspace WHERE id=1').get();
      return { rev, state: JSON.parse(data) };
    },
    store({ json, rev }) {
      const s = JSON.parse(json);
      if (!Array.isArray(s.ps) || !Array.isArray(s.people) || !Array.isArray(s.todo))
        throw Error('工作区格式无效');
      if (!db.prepare('UPDATE workspace SET data=?,rev=rev+1 WHERE id=1 AND rev=?').run(json, rev).changes)
        throw Error('数据版本已变化，未覆盖磁盘记录');
      return { rev: rev + 1 };
    },
    settings() {
      return (
        JSON.parse(db.prepare('SELECT data FROM settings WHERE id=1').get()?.data || 'null') || {
          enabled: false,
          model: 'deepseek-flash',
          base: 'https://api.deepseek.com',
          skills: [],
        }
      );
    },
    set(c) {
      db.prepare('INSERT OR REPLACE INTO settings VALUES(1,?)').run(JSON.stringify(c));
    },
    start(id, pid, skill, model) {
      db.prepare("INSERT INTO runs(id,project,skill,model,status) VALUES(?,?,?,?,'running')").run(
        id,
        pid ?? null,
        skill,
        model,
      );
    },
    end(id, status, result) {
      db.prepare('UPDATE runs SET status=?,steps=?,calls=?,skill=coalesce(?,skill) WHERE id=?').run(
        status,
        result?.steps ?? null,
        result?.calls ?? null,
        result?.skill ?? null,
        id,
      );
    },
    close() {
      db.close();
    },
  };
};
