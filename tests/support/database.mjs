import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
export function database() {
  const sql = new DatabaseSync(':memory:');
  for (const name of readdirSync(new URL('../../server/account-approvals/drizzle/', import.meta.url)).filter(name=>name.endsWith('.sql')).sort()) sql.exec(readFileSync(new URL('../../server/account-approvals/drizzle/'+name, import.meta.url), 'utf8'));
  const db = { prepare(query) {
    const result = { args:[], bind(...args) { result.args=args;return result; },
      async first() { return sql.prepare(query).get(...result.args) || null; },
      async all() { return {results:sql.prepare(query).all(...result.args)}; },
      async run() { return {meta:{changes:Number(sql.prepare(query).run(...result.args).changes)}}; } };
    return result;
  }, async batch(statements) {
    sql.exec('BEGIN');
    try { const result=await Promise.all(statements.map(s=>s.run()));sql.exec('COMMIT');return result; }
    catch(error) { sql.exec('ROLLBACK');throw error; }
  }};
  return db;
}
