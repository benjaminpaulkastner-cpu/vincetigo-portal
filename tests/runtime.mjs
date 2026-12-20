// Run the actual Worker routes with a local, in-memory SQLite D1 adapter.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const entry = new URL('../worker.js', import.meta.url);
if (!crypto.subtle.timingSafeEqual) crypto.subtle.timingSafeEqual = timingSafeEqual;
const hooks = registerHooks({
  load(url, context, nextLoad) {
    if (url === entry.href) return {format:'module', shortCircuit:true, source:readFileSync(entry,'utf8')};
    return nextLoad(url, context);
  }
});
export const app = (await import(entry.href)).default;
hooks.deregister();

export function environment() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_auth_and_dispatch.sql', import.meta.url), 'utf8'));
  const DB = {
    prepare(sql) {
      let args = [];
      return {
        bind(...params) { args = params; return this; },
        first() { return db.prepare(sql).get(...args); },
        all() { return {results: db.prepare(sql).all(...args)}; },
        run() { return {meta: db.prepare(sql).run(...args)}; },
      };
    },
    batch(statements) {
      db.exec('BEGIN');
      try {
        const responses = statements.map(statement => statement.run());
        db.exec('COMMIT');
        return responses;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    }
  };
  return { DB, JWT_SECRET: randomBytes(32).toString('hex'), ADMIN_INITIAL_PASSWORD: randomBytes(16).toString('hex') };
}
