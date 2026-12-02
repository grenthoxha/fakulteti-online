// Device-bound read-only access to the caller's own approval state, including while pending.
import catalog from './academic-catalog.json' with {type:'json'};
const key=id=>'account_alert_device:'+id;
const hash=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(v=>v.toString(16).padStart(2,'0')).join('');
const fail=(code,status)=>{throw Object.assign(new Error(code),{code,status});};
function state(subject,account){
  let profile;try{profile=JSON.parse(account?.profile||'null');}catch{}
  const faculty=catalog.find(f=>f.id===profile?.faculty),branch=faculty?.programmes.find(b=>b.id===profile?.branch);
  const ready=subject.status==='approved'&&Boolean(!account||branch?.years.some(y=>y.id===String(profile?.year)));
  return {status:subject.status,ready,version:subject.version};
}
export async function issueAccountAlertToken(db,deviceId,subject,account,now){
  const token=[...crypto.getRandomValues(new Uint8Array(32))].map(v=>v.toString(16).padStart(2,'0')).join('');
  const expires=now+30*86400000;
  const record={hash:await hash(token),subjectId:subject.id,accountId:account?.id||null,revision:account?.revision||null,expires};
  await db.prepare('INSERT INTO approval_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').bind(key(deviceId),JSON.stringify(record)).run();
  return {token,deviceId,expires,baseline:state(subject,account)};
}
export async function revokeAccountAlertToken(db,deviceId){await db.prepare('DELETE FROM approval_settings WHERE key=?').bind(key(deviceId)).run();return {revoked:true};}
export async function readAccountAlerts(request,db,now,cloudAccount){
  if(request.method!=='GET')fail('METHOD_NOT_ALLOWED',405);
  const deviceId=request.headers.get('X-Fakulteti-Device')||'',token=request.headers.get('X-Fakulteti-Alert')||'';
  if(!/^[a-f0-9]{64}$/.test(deviceId)||!/^[a-f0-9]{64}$/.test(token))fail('ALERT_AUTH_REQUIRED',401);
  const row=await db.prepare('SELECT value FROM approval_settings WHERE key=?').bind(key(deviceId)).first();
  let record;try{record=JSON.parse(row?.value||'null');}catch{}
  if(!record||record.hash!==await hash(token)||record.expires<=now)fail('ALERT_TOKEN_INVALID',401);
  const account=await cloudAccount(db,deviceId);
  if((account?.id||null)!==record.accountId||(account?.revision||null)!==record.revision||(account&&account.approval_id!==record.subjectId))fail('ALERT_TOKEN_REVOKED',403);
  const subject=await db.prepare('SELECT * FROM approval_requests WHERE id=?').bind(record.subjectId).first();
  if(!subject||(!account&&deviceId!==subject.id))fail('REQUEST_NOT_FOUND',401);
  return {...state(subject,account),checkedAt:now};
}
