import test from 'node:test';
import assert from 'node:assert/strict';
import {database,device,linkOwner} from './approval-service.test.mjs';
import {handleApprovalRequest} from '../lib/approval-service.mjs';
const NOW=Date.parse('2026-11-19T20:00:00Z');
async function call(db,d,path,method='GET',body){const r=await handleApprovalRequest(await d.request(path,method,body),{DB:db},NOW);return {status:r.status,data:await r.json()};}
async function poll(db,g,now=NOW,path='/api/account/alerts/status'){
 const r=await handleApprovalRequest(new Request('https://approval.test'+path,{headers:{'X-Fakulteti-Device':g.deviceId,'X-Fakulteti-Alert':g.token}}),{DB:db},now);return {status:r.status,data:await r.json()};
}
test('a pending applicant enrolls for only their own approval and academic readiness',async()=>{
 const db=database(),d=await device(),other=await device('other@example.test');
 const profile={firstName:'Arta',lastName:'Hoxha',requestedRole:'student'};
 const registered=await call(db,d,'/api/cloud/register','POST',{email:d.email,password:'Synthetic-password-123',profile,publicKey:d.publicKey});assert.equal(registered.status,200);await other.enroll(db);
 const grant=(await call(db,d,'/api/account/alerts','POST',{subjectId:other.id})).data;
 assert.equal(grant.baseline.status,'pending');assert.equal(grant.baseline.ready,false);assert.match(grant.token,/^[a-f0-9]{64}$/);
 const saved=await db.prepare('SELECT value FROM approval_settings WHERE key=?').bind('account_alert_device:'+d.id).first();assert(!saved.value.includes(grant.token));
 let response=await poll(db,grant);assert.equal(response.status,200);assert.equal(response.data.status,'pending');assert(!/email|name|profile|permissions|subjectId|ids/.test(JSON.stringify(response.data)));
 await db.prepare("UPDATE approval_requests SET status='approved',version=version+1 WHERE id=?").bind(d.id).run();response=await poll(db,grant);assert.equal(response.data.status,'approved');assert.equal(response.data.ready,false);
 const current=await call(db,d,'/api/cloud/profile');assert.equal((await call(db,d,'/api/cloud/profile','PATCH',{version:current.data.profileVersion,profile:{...current.data.profile,faculty:'filozofik',branch:'psikologji',year:'1',semester:'1'}})).status,200);
 assert.equal((await poll(db,grant)).data.ready,true);
 for(const status of ['suspended','rejected','pending']){await db.prepare('UPDATE approval_requests SET status=?,version=version+1 WHERE id=?').bind(status,d.id).run();response=await poll(db,grant);assert.equal(response.status,200);assert.equal(response.data.status,status);assert.equal(response.data.ready,false);}
});
test('a user token cannot read another user, pending registrations, or any administrative operation',async()=>{
 const db=database(),a=await device(),b=await device('b@example.test');await a.enroll(db);await b.enroll(db);
 const ga=(await call(db,a,'/api/account/alerts','POST',{})).data,gb=(await call(db,b,'/api/account/alerts','POST',{})).data;
 assert.equal((await poll(db,{...ga,deviceId:b.id})).status,401);assert.equal((await poll(db,{...gb,token:ga.token})).status,401);
 assert.equal((await poll(db,ga,NOW,'/api/admin/alerts/pending')).status,401);
 const unsigned=await handleApprovalRequest(new Request('https://approval.test/api/admin/requests',{headers:{'X-Fakulteti-Device':ga.deviceId,'X-Fakulteti-Alert':ga.token}}),{DB:db},NOW);assert.equal(unsigned.status,401);
 assert.equal((await call(db,a,'/api/admin/alerts','POST',{})).status,403);
 assert.equal((await poll(db,{...ga,token:'f'.repeat(64)})).status,401);
});
test('expiry, renewal, logout revocation and password recovery revoke old credentials',async()=>{
 const db=database(),d=await device();const password='Synthetic-password-123';
 const r=await call(db,d,'/api/cloud/register','POST',{email:d.email,password,profile:{firstName:'Arta',lastName:'Hoxha',requestedRole:'student'},publicKey:d.publicKey});
 const first=(await call(db,d,'/api/account/alerts','POST',{})).data;
 assert.equal((await poll(db,first,first.expires+1)).status,401);
 const second=(await call(db,d,'/api/account/alerts','POST',{})).data;assert.equal((await poll(db,first)).status,401);assert.equal((await poll(db,second)).status,200);
 await call(db,d,'/api/account/alerts','DELETE');assert.equal((await poll(db,second)).status,401);
 const third=(await call(db,d,'/api/account/alerts','POST',{})).data,phone=await device();
 assert.equal((await call(db,phone,'/api/cloud/recover','POST',{email:d.email,password:password+'new',code:r.data.recoveryCode,publicKey:phone.publicKey})).status,200);
 assert.equal((await poll(db,third)).status,401);
 const newGrant=(await call(db,phone,'/api/account/alerts','POST',{})).data;assert.equal((await poll(db,newGrant)).status,200);
});
test('administrator and personal alert credentials remain separate',async()=>{
 const db=database(),admin=await device('grent@gmail.com','Grent Hoxha');await admin.enroll(db);await linkOwner(db,admin);
 const personal=(await call(db,admin,'/api/account/alerts','POST',{})).data,manager=(await call(db,admin,'/api/admin/alerts','POST',{})).data;
 assert.equal((await poll(db,personal)).status,200);assert.equal((await poll(db,manager)).status,401);assert.equal((await poll(db,personal,NOW,'/api/admin/alerts/pending')).status,401);
 await call(db,admin,'/api/account/alerts','DELETE');assert.equal((await poll(db,manager,NOW,'/api/admin/alerts/pending')).status,200);
});
