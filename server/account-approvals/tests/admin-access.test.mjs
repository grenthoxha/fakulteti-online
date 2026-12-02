import test from 'node:test';
import assert from 'node:assert/strict';
import {database,device,linkOwner} from './approval-service.test.mjs';
import {handleApprovalRequest} from '../lib/approval-service.mjs';
const NOW=Date.parse('2026-11-19T20:00:00Z');
async function call(db,d,path,method='GET',value,now=NOW){const response=await handleApprovalRequest(await d.request(path,method,value,{time:now}),{DB:db},now);return{status:response.status,data:await response.json()};}
async function setup(){const db=database(),admin=await device('grent@gmail.com','Grent Hoxha');await admin.enroll(db);await linkOwner(db,admin);return{db,admin};}
async function native(db,grant,now=NOW){const response=await handleApprovalRequest(new Request('https://approval.test/api/admin/alerts/activity',{headers:{'X-Fakulteti-Device':grant.deviceId,'X-Fakulteti-Alert':grant.token}}),{DB:db},now);return{status:response.status,data:await response.json()};}
test('new access requests create real owner-only activity and repeated enrollment is silent',async()=>{
 const{db,admin}=await setup(),student=await device();await student.enroll(db);await student.enroll(db);
 assert.equal((await call(db,student,'/api/admin/access')).status,403);
 const activity=(await call(db,admin,'/api/admin/access')).data;
 assert.equal(activity.events.length,1);assert.equal(activity.events[0].kind,'request');assert.equal(activity.events[0].requestId,student.id);assert.equal(activity.events[0].name,student.name);
 const grant=(await call(db,admin,'/api/admin/alerts','POST',{})).data,background=await native(db,grant);
 assert.equal(background.status,200);assert.equal(background.data.pending,1);assert.equal(background.data.events[0].id,activity.events[0].id);
 assert(!/name|email|profile|requestId|password|token/.test(JSON.stringify(background.data)));
 assert.equal((await native(db,{...grant,token:'0'.repeat(64)})).status,401);
 await call(db,admin,'/api/admin/alerts','DELETE');assert.equal((await native(db,grant)).status,401);
});
test('authenticated session opens are idempotent and do not change approvals or permissions',async()=>{
 const{db,admin}=await setup(),student=await device();await student.enroll(db);
 const now=NOW+180000,sessionId='1'.repeat(32),before=await db.prepare('SELECT * FROM approval_requests WHERE id=?').bind(student.id).first();
 assert.equal((await call(db,student,'/api/access-session','POST',{sessionId},now)).data.recorded,true);
 assert.equal((await call(db,student,'/api/access-session','POST',{sessionId},now+1000)).data.recorded,false);
 assert.equal((await call(db,student,'/api/access-session','POST',{sessionId:'3'.repeat(32)},now+2000)).data.recorded,false,'rapid app reopen cannot spam the administrator');
 const activity=(await call(db,admin,'/api/admin/access','GET',undefined,now+1000)).data.events;
 assert.equal(activity.filter(e=>e.createdAt===now).length,1);assert.equal(activity.find(e=>e.createdAt===now).kind,'request');
 assert.deepEqual(await db.prepare('SELECT * FROM approval_requests WHERE id=?').bind(student.id).first(),before);
 assert.equal((await call(db,student,'/api/access-session','POST',{sessionId:'bad'},now)).status,400);
 assert.equal((await call(db,student,'/api/access-session','POST',{sessionId,role:'admin'},now)).status,400);
 assert.equal((await call(db,admin,'/api/access-session','POST',{sessionId},now)).data.recorded,false);
});
test('successful login produces one access notification; routine checks and a fresh login session add no duplicate',async()=>{
 const{db,admin}=await setup(),student=await device('arta@example.test','Arta Hoxha'),password='Synthetic-password-2026',profile={firstName:'Arta',lastName:'Hoxha',requestedRole:'student'};
 assert.equal((await call(db,student,'/api/cloud/register','POST',{email:student.email,password,profile,publicKey:student.publicKey})).status,200);
 const phone=await device(),now=NOW+600000;
 assert.equal((await call(db,phone,'/api/cloud/login','POST',{email:student.email,password,publicKey:phone.publicKey},now)).status,200);
 assert.equal((await call(db,phone,'/api/access-session','POST',{sessionId:'2'.repeat(32)},now+1000)).data.recorded,false);
 await call(db,phone,'/api/me','GET',undefined,now+2000);await call(db,phone,'/api/me','GET',undefined,now+3000);
 const activity=(await call(db,admin,'/api/admin/access','GET',undefined,now+3000)).data.events;
 assert.equal(activity.filter(e=>e.kind==='login').length,1);assert.equal(activity.length,2);assert(activity.every(e=>e.email==='arta@example.test'));
 assert(!JSON.stringify(activity).includes(password));
 const wrong=await device();assert.equal((await call(db,wrong,'/api/cloud/login','POST',{email:student.email,password:'Not-the-password',publicKey:wrong.publicKey},now+4000)).status,401);
 assert.equal((await call(db,admin,'/api/admin/access','GET',undefined,now+5000)).data.events.length,2);
});
test('unverified administrator email and revoked owner bindings cannot read access activity',async()=>{
 const{db,admin}=await setup(),imposter=await device('grent@gmail.com','Grent Other');await imposter.enroll(db);assert.equal((await call(db,imposter,'/api/admin/access')).status,403);
 const grant=(await call(db,admin,'/api/admin/alerts','POST',{})).data;
 await db.prepare("UPDATE approval_requests SET status='suspended' WHERE id=?").bind(admin.id).run();assert.equal((await native(db,grant)).status,403);assert.equal((await call(db,admin,'/api/admin/access')).status,403);
});
