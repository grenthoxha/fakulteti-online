import test from 'node:test';
import assert from 'node:assert/strict';
import {readLimitedText,parseObject} from '../server/account-approvals/lib/request-body.mjs';
import {consumeWindow} from '../server/account-approvals/lib/rate-window.mjs';
import {database} from './support/database.mjs';

test('request limits apply to bytes during streaming, including split UTF-8 characters',async()=>{
  const bytes=new TextEncoder().encode('ëa');
  function request(){return new Request('https://service.test/',{method:'POST',duplex:'half',body:new ReadableStream({start(c){c.enqueue(bytes.slice(0,1));c.enqueue(bytes.slice(1));c.close();}})});}
  assert.equal(await readLimitedText(request(),3),'ëa');
  await assert.rejects(readLimitedText(request(),2),{status:413});
  for(const input of ['null','[]','true','"text"','{']) assert.throws(()=>parseObject(input),{status:400});
});
test('bounded counters respect existing throttles and an expired window releases capacity',async()=>{
  const db=database(), key='test-counter';
  await db.prepare('INSERT INTO approval_limits(key,count) VALUES (?,?)').bind(key,19).run();
  await consumeWindow(db,key,900000);
  await assert.rejects(consumeWindow(db,key,900000),{status:429});
  await consumeWindow(db,'new-window-key',1800000);
  const rows=await db.prepare("SELECT count(*) AS total FROM approval_limits WHERE key LIKE 'window:%'").first();
  assert.equal(rows.total,1);
});
test('SQLite chooses lookup indexes during expiration and activity deduplication',async()=>{
  const db=database();
  for(const [query,params,index] of [
    ['SELECT id FROM approval_requests WHERE (created_at,id)<(?,?) ORDER BY created_at DESC,id DESC LIMIT 100',[42,'fixture'],'approval_requests_page'],
    ['SELECT key FROM approval_nonces WHERE expires_at < ?',[42],'approval_nonces_expiry'],
    ['SELECT id FROM approval_requests WHERE email=?',['fixture@example.test'],'approval_requests_email_created'],
    ['SELECT id FROM cloud_accounts WHERE approval_id=?',['fixture'],'cloud_accounts_approval'],
    ['SELECT 1 FROM account_audit WHERE actor=? AND created_at>?',['fixture',42],'account_audit_actor_time']
  ]){
    const {results}=await db.prepare('EXPLAIN QUERY PLAN '+query).bind(...params).all();
    assert.ok(results.some(x=>x.detail.includes(index)),index);
  }
});
