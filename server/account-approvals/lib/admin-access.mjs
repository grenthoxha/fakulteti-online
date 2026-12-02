// Access notifications contain no credentials or device-local learning data.
const utf8=new TextEncoder(),DAY=86400000;
const digest=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('');
export async function recordAccessSession(db,device,account,canonical,input,isAdmin,now){
  if(typeof input.sessionId!=='string'||!/^[a-f0-9]{32}$/.test(input.sessionId)||Object.keys(input).some(key=>key!=='sessionId'))throw Object.assign(new Error('ACCESS_SESSION_INVALID'),{code:'ACCESS_SESSION_INVALID',status:400});
  if(isAdmin)return{recorded:false};
  // A successful registration/login has already recorded this entry.
  if(now-Number(account?.last_login||canonical.created_at)<120000)return{recorded:false};
  const id=await digest('access-session:'+device+':'+input.sessionId),action=canonical.status==='approved'?'access:opened':'access:requested';
  const result=await db.prepare("INSERT OR IGNORE INTO account_audit (id,actor,subject,action,created_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM account_audit WHERE actor=? AND action IN ('access:opened','access:requested') AND created_at>?)").bind(id,device,account?.id||canonical.id,action,now,device,now-300000).run();
  return{recorded:result.meta.changes>0};
}
export async function accessActivity(db,adminId,now,privateDetails=false){
  const rows=await db.prepare("SELECT e.id,e.action,e.created_at AS createdAt,COALESCE(a.approval_id,r.id) AS requestId,COALESCE(ar.name,r.name) AS name,COALESCE(a.email,r.email) AS email,COALESCE(ar.status,r.status) AS status FROM account_audit e LEFT JOIN cloud_accounts a ON a.id=e.subject LEFT JOIN approval_requests r ON r.id=e.subject LEFT JOIN approval_requests ar ON ar.id=a.approval_id WHERE e.action IN ('request','register','login','recover','access:opened','access:requested') AND e.created_at>=? AND e.created_at<=? AND COALESCE(a.approval_id,r.id) IS NOT NULL AND COALESCE(a.approval_id,r.id)<>? ORDER BY e.created_at DESC,e.id DESC LIMIT 100").bind(now-DAY,now,adminId).all();
  return{events:rows.results.map(row=>({id:row.id,kind:['request','register','access:requested'].includes(row.action)?'request':['login','recover'].includes(row.action)?'login':'open',createdAt:row.createdAt,...(privateDetails?{requestId:row.requestId,name:row.name,email:row.email,status:row.status}:{})})),checkedAt:now};
}
