import test from 'node:test';
import assert from 'node:assert/strict';
import { createAskNameHandler } from './ask-name-worker.mjs';

const request = (name, origin = 'https://grenthoxha.github.io') => new Request(`https://name-check.test/api/ask-name?name=${encodeURIComponent(name)}`, { headers: { Origin: origin } });
test('one matching person is sufficient, including names outside the old list', async () => {
  let count = 0;
  const handler = createAskNameHandler({ fetchImpl: async address => {
    count++;
    assert.equal(new URL(address).searchParams.get('Name'), 'Grent');
    return Response.json({ status: 0, data: [{ genderCount: { total: 1 } }] });
  } });
  const result = await handler(request('Grent'));
  assert.equal(result.headers.get('Access-Control-Allow-Origin'), 'https://grenthoxha.github.io');
  assert.deepEqual(await result.json(), { name: 'Grent', exists: true, total: 1, source: 'ASK' });
  assert.equal((await (await handler(request('Grent'))).json()).exists, true);
  assert.equal(count, 1);
});
test('zero matches and a source failure are distinct', async () => {
  const absent = createAskNameHandler({ fetchImpl: async () => Response.json({ status: 0, data: [{ genderCount: { total: 0 } }] }) });
  assert.equal((await (await absent(request('Testname'))).json()).exists, false);
  const offline = createAskNameHandler({ fetchImpl: async () => { throw new Error('offline'); } });
  const result = await offline(request('Arta'));
  assert.equal(result.status, 502);
  const failure = await result.json();
  assert.equal(failure.error, 'ASK_UNAVAILABLE');
  assert.equal(failure.exists, undefined);
});
test('invalid input and disallowed origins do not contact ASK', async () => {
  const handler = createAskNameHandler({ fetchImpl: async () => { assert.fail('must not call ASK'); } });
  assert.equal((await handler(request('123'))).status, 400);
  assert.equal((await handler(request('Arta', 'https://example.com'))).status, 403);
  assert.equal((await handler(new Request('https://name-check.test/api/ask-name?name=Arta&surname=Hoxha'))).status, 400);
});

test('lookup quota limits upstream misses, leaves cached matches available and resets', async () => {
  let clock=0, calls=0;
  const handler=createAskNameHandler({now:()=>clock,fetchImpl:async()=>{
    calls++;
    return Response.json({status:0,data:[{genderCount:{total:1}}]});
  }});
  for(let i=0;i<120;i++){
    const name='Emri'+String.fromCharCode(65+Math.floor(i/26),65+i%26);
    assert.equal((await handler(request(name))).status,200);
  }
  const full=await handler(request('Arta'));
  assert.equal(full.status,429);
  assert.equal(full.headers.get('Retry-After'),'60');
  assert.equal((await handler(request('EmriAA'))).status,200);
  assert.equal(calls,120);
  clock=60000;
  assert.equal((await handler(request('Arta'))).status,200);
});
