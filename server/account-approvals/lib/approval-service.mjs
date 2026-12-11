import {readLimitedText,parseObject} from './request-body.mjs';
import {consumeWindow} from './rate-window.mjs';
import {recordAccessSession,accessActivity} from './admin-access.mjs';
import { handleCloudAuth, cloudAccount, handleCloudProfile } from './cloud-accounts.mjs';
import academicCatalog from './academic-catalog.json' with { type: 'json' };
import {issueAdminAlertToken,revokeAdminAlertToken,readAdminAlerts} from './admin-alerts.mjs';
import {issueAccountAlertToken,revokeAccountAlertToken,readAccountAlerts} from './account-alerts.mjs';
export const ADMIN_EMAIL = 'grent@gmail.com';
export const SECTIONS = ['home', 'schedule', 'courses', 'exams', 'services', 'rooms', 'messages', 'articles'];
const LANDINGS = ['auto', 'home', 'week', 'courses', 'student', 'studentservices', 'freerooms', 'articles', 'settings'];
const allowedOrigins = new Set(['https://grenthoxha.github.io', 'null']);
const utf8 = new TextEncoder();
const hex = value => [...new Uint8Array(value)].map(b => b.toString(16).padStart(2, '0')).join('');
const unhex = value => new Uint8Array(value.match(/../g).map(v => parseInt(v, 16)));
const hash = async value => hex(await crypto.subtle.digest('SHA-256', utf8.encode(value)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(24)));
const fail = (code, status = 400) => { throw Object.assign(new Error(code), { code, status }); };
const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const policy = row => ({ id: row.id, email: row.email, name: row.name, status: row.status,
  role: row.role, requestedRole: row.requested_role, permissions: JSON.parse(row.permissions),
  landing: row.landing, createdAt: row.created_at, updatedAt: row.updated_at, version: row.version });
const academicKeys = ['faculty','branch','year','semester'];
const academicProfile = value => value ? Object.fromEntries(academicKeys.map(key => [key, String(value[key] || '')])) : null;
function validateAcademic(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 4 || Object.keys(value).some(key => !academicKeys.includes(key)) || academicKeys.some(key => typeof value[key] !== 'string')) fail('ACADEMIC_INVALID');
  const faculty = academicCatalog.find(item => item.id === value.faculty);
  const branch = faculty?.programmes.find(item => item.id === value.branch);
  const year = branch?.years.find(item => item.id === value.year);
  if (!year?.semesters.some(item => item.id === value.semester)) fail('ACADEMIC_INVALID');
  return academicProfile(value);
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const signedText = (request, body) => [request.method, new URL(request.url).pathname,
  request.headers.get('X-Fakulteti-Time'), request.headers.get('X-Fakulteti-Nonce'), body].join('\n');
async function isLinkedAdmin(db, id) {
  // Keep the original desktop binding valid while allowing owner-authorized phones.
  return Boolean(await db.prepare("SELECT value FROM approval_settings WHERE (key = 'admin_id' AND value = ?) OR key = ?").bind(id, 'admin_device:' + id).first());
}
async function verify(request, body, jwk, id, db, now) {
  const time = Number(request.headers.get('X-Fakulteti-Time'));
  const nonce = request.headers.get('X-Fakulteti-Nonce') || '';
  const signature = request.headers.get('X-Fakulteti-Signature') || '';
  if (!Number.isFinite(time) || Math.abs(now - time) > 300000 || !/^[a-f0-9]{32}$/.test(nonce) || !/^[a-f0-9]{128}$/.test(signature)) fail('SIGNATURE_INVALID', 401);
  let valid = false;
  try {
    if (jwk.kty !== 'EC' || jwk.crv !== 'P-256' || 'd' in jwk) fail('KEY_INVALID');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unhex(signature), utf8.encode(signedText(request, body)));
  } catch { fail('SIGNATURE_INVALID', 401); }
  if (!valid) fail('SIGNATURE_INVALID', 401);
  await db.prepare('DELETE FROM approval_nonces WHERE expires_at < ?').bind(now).run();
  const saved = await db.prepare('INSERT OR IGNORE INTO approval_nonces (key, expires_at) VALUES (?, ?)').bind(id + ':' + nonce, now + 600000).run();
  if (!saved.meta?.changes) fail('REQUEST_REPLAYED', 409);
}
function accessPage(content, status = 200) {
  return new Response(`<!doctype html><html lang="sq"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><title>Fakulteti · Administrimi</title><style>body{margin:0;min-height:100svh;display:grid;place-items:center;background:#0b1020;color:#e8eef7;font:16px/1.6 system-ui}main{width:min(420px,calc(100% - 64px));padding:26px;border:1px solid #283247;background:#141d2d;border-radius:24px}h1{font-size:24px;line-height:1.25}p{color:#adb9cd}a,button{display:block;box-sizing:border-box;width:100%;padding:13px 18px;border:0;border-radius:12px;background:#1557b0;color:white;text-align:center;text-decoration:none;font:600 16px system-ui;cursor:pointer}small{color:#adb9cd}</style><main><strong>Fakulteti</strong>${content}</main></html>`, {
    status, headers: { 'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store', 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", 'Referrer-Policy':'no-referrer' }
  });
}
async function linkAdmin(request, db, now, ownerEmail) {
  const url = new URL(request.url);
  const id = url.searchParams.get('request') || '', token = url.searchParams.get('token') || '';
  if (!/^[a-f0-9]{64}$/.test(id) || !/^[a-f0-9]{48}$/.test(token)) return accessPage('<h1>Lidhja nuk është e vlefshme</h1><p>Hape lidhjen e administrimit nga llogaria grent@gmail.com në app.</p>');
  const userId = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email');
  if (!userId || !email) return accessPage(`<h1>Lidh administrimin</h1><p>Identifikohu me llogarinë që zotëron këtë shërbim për ta lidhur administrimin me grent@gmail.com në pajisjen tënde.</p><a target="_top" href="/signin-with-chatgpt?return_to=${encodeURIComponent(url.pathname + url.search)}">Vazhdo me ChatGPT</a>`);
  if (!ownerEmail || email.toLowerCase() !== ownerEmail.toLowerCase()) return accessPage('<h1>Kjo llogari nuk ka leje</h1><p>Lidhjen fillestare mund ta bëjë vetëm pronari i shërbimit.</p>');
  const link = await db.prepare('SELECT * FROM approval_admin_links WHERE token_hash = ? AND request_id = ? AND expires_at > ?').bind(await hash(token), id, now).first();
  const row = await db.prepare('SELECT * FROM approval_requests WHERE id = ?').bind(id).first();
  if (!link || row?.email !== ADMIN_EMAIL) return accessPage('<h1>Lidhja ka skaduar</h1><p>Krijo një lidhje të re nga app-i dhe provo sërish.</p>');
  if (request.method === 'GET') {
    const csrf = random();
    await db.prepare('UPDATE approval_admin_links SET csrf_hash = ?, csrf_owner = ? WHERE token_hash = ?').bind(await hash(csrf), userId, await hash(token)).run();
    return accessPage(`<h1>Lidh administrimin</h1><p>Po lidh llogarinë <strong>${escape(row.email)}</strong> të ${escape(row.name)} me pajisjen që krijoi këtë kërkesë.</p><form method="post" action="${escape(url.pathname + url.search)}"><input type="hidden" name="csrf" value="${csrf}"><button type="submit">Lidh këtë pajisje si administrator</button></form><p><small>Kjo pajisje do të shtohet për administrim. Pajisjet e lidhura më parë mbeten aktive. Materialet e mësimit qëndrojnë lokalisht.</small></p>`);
  }
  // Privacy-preserving browser contexts can send Origin:null on same-site form
  // submissions. Require the one-use form proof and verified owner in both cases.
  if (request.method !== 'POST' || ![url.origin, 'null'].includes(request.headers.get('Origin'))) fail('ORIGIN_DENIED', 403);
  const formBody = await readLimitedText(request,1024);
  const csrf = new URLSearchParams(formBody).get('csrf') || '';
  if (!/^[a-f0-9]{48}$/.test(csrf) || link.csrf_owner !== userId || !link.csrf_hash || await hash(csrf) !== link.csrf_hash) fail('CONFIRMATION_EXPIRED', 403);
  const consumed = await db.prepare('DELETE FROM approval_admin_links WHERE token_hash = ? AND csrf_hash = ? AND csrf_owner = ? AND expires_at > ? RETURNING request_id').bind(await hash(token), link.csrf_hash, userId, now).first();
  if (!consumed || consumed.request_id !== id) fail('CONFIRMATION_EXPIRED', 403);
  await db.batch([
    db.prepare("INSERT OR IGNORE INTO approval_settings (key, value) VALUES ('admin_id', ?)").bind(id),
    db.prepare('INSERT OR IGNORE INTO approval_settings (key, value) VALUES (?, ?)').bind('admin_device:' + id, String(now)),
    db.prepare("UPDATE approval_requests SET status = 'approved', role = 'admin', permissions = ?, landing = 'auto', version = version + 1, updated_at = ? WHERE id = ?").bind(JSON.stringify(SECTIONS), now, id)
  ]);
  return accessPage('<h1>Administrimi u lidh</h1><p>Kthehu te app-i nga ku e nise kërkesën, në telefon ose kompjuter. Aty tani mund të menaxhosh kërkesat dhe lejet. Pajisjet e tjera mbeten të lidhura.</p><a href="https://grenthoxha.github.io/fakulteti-online/">Hap Fakulteti në browser</a>');
}
export async function handleApprovalRequest(request, env, now = Date.now()) {
  const url = new URL(request.url), origin = request.headers.get('Origin');
  const local = origin && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin);
  const headers = { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Vary':'Origin' };
  if (allowedOrigins.has(origin) || local) Object.assign(headers, { 'Access-Control-Allow-Origin':origin,
    'Access-Control-Allow-Methods':'GET, POST, PATCH, DELETE, OPTIONS', 'Access-Control-Allow-Headers':'Content-Type, X-Fakulteti-Id, X-Fakulteti-Time, X-Fakulteti-Nonce, X-Fakulteti-Signature, X-Fakulteti-Device, X-Fakulteti-Alert' });
  const finish = response => { Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value)); return response; };
  try {
    if (url.pathname === '/link-admin') return finish(await linkAdmin(request, env.DB, now, env.APPROVAL_OWNER_EMAIL));
    if (url.pathname === '/' || url.pathname === '/health') return finish(json({ service:'Fakulteti approvals', status:'ok', stores:'accounts, profiles and approvals; learning data stays local', accountDatabase:1 }));
    if (origin && !allowedOrigins.has(origin) && !local && origin !== url.origin) fail('ORIGIN_DENIED', 403);
    if (request.method === 'OPTIONS') return finish(new Response(null, { status:204 }));
    if (!env.DB) fail('SERVICE_UNAVAILABLE', 503);
    const db = env.DB;
    if (url.pathname === '/api/editorial/story-titles' && request.method === 'GET') {
      const prefix = 'editorial_story_title:';
      const { results } = await db.prepare('SELECT key, value FROM approval_settings WHERE key GLOB ?').bind(prefix + '*').all();
      return finish(json({ titles:results.map(row => ({ articleId:row.key.slice(prefix.length), title:row.value })) }));
    }
    if (url.pathname === '/api/admin/alerts/pending') return finish(json(await readAdminAlerts(request,db,now,cloudAccount,isLinkedAdmin)));
    if (url.pathname === '/api/admin/alerts/activity') return finish(json(await readAdminAlerts(request,db,now,cloudAccount,isLinkedAdmin,true)));
    if (url.pathname === '/api/account/alerts/status') return finish(json(await readAccountAlerts(request,db,now,cloudAccount)));
    const maxBytes = ['/api/cloud/register','/api/cloud/profile'].includes(url.pathname) ? 270000 : 8192;
    const body = ['POST','PATCH'].includes(request.method) ? await readLimitedText(request,maxBytes) : '';
    const input = parseObject(body);
    const id = request.headers.get('X-Fakulteti-Id') || '';
    if (!/^[a-f0-9]{64}$/.test(id)) fail('SIGNATURE_REQUIRED', 401);
    if (/^\/api\/cloud\/(register|login|recover)$/.test(url.pathname) && request.method === 'POST') {
      return finish(json(await handleCloudAuth(request,input,body,id,db,now,verify,isLinkedAdmin)));
    }
    if (url.pathname === '/api/requests' && request.method === 'POST') {
      const email = String(input.email || '').trim().toLowerCase(), name = String(input.name || '').normalize('NFC').trim();
      const jwk = input.publicKey;
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254 || name.length < 3 || name.length > 180 || !['student','instructor'].includes(input.role)) fail('PROFILE_INVALID');
      if (!jwk || typeof jwk.x !== 'string' || typeof jwk.y !== 'string' || await hash(jwk.x + '.' + jwk.y) !== id) fail('KEY_INVALID');
      await verify(request, body, jwk, id, db, now);
      const existing = await db.prepare('SELECT * FROM approval_requests WHERE id = ?').bind(id).first();
      if (existing) { if (existing.email !== email || existing.name !== name) fail('IDENTITY_CHANGED', 409); return finish(json(policy(existing))); }
      const address = request.headers.get('CF-Connecting-IP') || id;
      const limitKey = await hash(address + ':' + Math.floor(now / 900000));
      await consumeWindow(db,limitKey,now);
      await db.batch([
        db.prepare('INSERT INTO approval_requests (id,email,name,public_key,requested_role,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').bind(id,email,name,JSON.stringify({kty:jwk.kty,crv:jwk.crv,x:jwk.x,y:jwk.y}),input.role,now,now),
        db.prepare('INSERT INTO account_audit (id,actor,subject,action,created_at) VALUES (?,?,?,?,?)').bind(random(),id,id,'request',now)
      ]);
      return finish(json(policy(await db.prepare('SELECT * FROM approval_requests WHERE id = ?').bind(id).first()), 201));
    }
    const caller = await db.prepare('SELECT * FROM approval_requests WHERE id = ?').bind(id).first();
    if (!caller) fail('REQUEST_NOT_FOUND', 404);
    await verify(request, body, JSON.parse(caller.public_key), id, db, now);
    const account = await cloudAccount(db,id);
    if (url.pathname === '/api/cloud/profile') return finish(json(await handleCloudProfile(request,input,account,db,now)));
    const canonical = account ? await db.prepare('SELECT * FROM approval_requests WHERE id = ?').bind(account.approval_id).first() : caller;
    // A password-enrolled device inherits the verified owner's account rights.
    // An unrelated request using the same email never gets a cloud binding.
    const isAdmin = canonical.email === ADMIN_EMAIL && canonical.status === 'approved' && canonical.role === 'admin' && await isLinkedAdmin(db, canonical.id);
    if (url.pathname === '/api/access-session' && request.method === 'POST') return finish(json(await recordAccessSession(db,id,account,canonical,input,isAdmin,now)));
    if (url.pathname === '/api/me' && request.method === 'GET') return finish(json({ ...policy(canonical), id, isAdmin }));
    if (url.pathname === '/api/account/alerts' && request.method === 'POST') return finish(json(await issueAccountAlertToken(db,id,canonical,account,now)));
    if (url.pathname === '/api/account/alerts' && request.method === 'DELETE') return finish(json(await revokeAccountAlertToken(db,id)));
    if (url.pathname === '/api/admin-link' && request.method === 'POST') {
      if (caller.email !== ADMIN_EMAIL) fail('ADMIN_REQUIRED', 403);
      const token = random();
      await db.prepare('DELETE FROM approval_admin_links WHERE request_id = ? OR expires_at < ?').bind(id, now).run();
      await db.prepare('INSERT INTO approval_admin_links (token_hash,request_id,expires_at) VALUES (?,?,?)').bind(await hash(token),id,now + 600000).run();
      return finish(json({ url:url.origin + '/link-admin?request=' + id + '&token=' + token }));
    }
    if (!isAdmin) fail('ADMIN_REQUIRED', 403);
    if (url.pathname === '/api/admin/editorial/story-title' && request.method === 'POST') {
      const articleId = input?.articleId;
      const title = typeof input?.title === 'string' ? input.title.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
      if (typeof articleId !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(articleId) ||
          !title || title.length > 32 || /[\x00-\x1f\x7f-\x9f]/.test(title)) fail('STORY_TITLE_INVALID');
      await db.prepare('INSERT INTO approval_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value')
        .bind('editorial_story_title:' + articleId, title).run();
      return finish(json({ articleId, title }));
    }
    if (url.pathname === '/api/admin/access' && request.method === 'GET') return finish(json(await accessActivity(db,canonical.id,now,true)));
    if (url.pathname === '/api/admin/alerts' && request.method === 'POST') return finish(json(await issueAdminAlertToken(db,id,canonical.id,account,now)));
    if (url.pathname === '/api/admin/alerts' && request.method === 'DELETE') return finish(json(await revokeAdminAlertToken(db,id)));
    if (url.pathname === '/api/admin/audit' && request.method === 'GET') {
      const rows=await db.prepare('SELECT e.action,e.created_at AS createdAt,COALESCE(a.email,r.email) AS email,COALESCE(r.name,ar.name) AS name FROM account_audit e LEFT JOIN cloud_accounts a ON a.id=e.subject LEFT JOIN approval_requests r ON r.id=e.subject LEFT JOIN approval_requests ar ON ar.id=a.approval_id ORDER BY e.created_at DESC LIMIT 100').all();
      return finish(json({events:rows.results}));
    }
    const cursor = /^\/api\/admin\/requests\/page\/(\d{1,16})-([a-f0-9]{64})$/.exec(url.pathname);
    if ((url.pathname === '/api/admin/requests' || cursor) && request.method === 'GET') {
      const pageSize = cursor || request.headers.get('Accept') === 'application/vnd.fakulteti.requests-page+json' ? 100 : 1000;
      const after = cursor ? 'AND (r.created_at,r.id) < (?,?)' : '';
      const params = cursor ? [canonical.id, Number(cursor[1]), cursor[2], pageSize+1] : [canonical.id, pageSize+1];
      const rows = await db.prepare(`
        SELECT r.id,r.email,r.name,r.status,r.role,r.requested_role,r.permissions,r.landing,r.created_at,r.updated_at,r.version,
          a.id AS account_id,a.profile_version,a.last_login,
          json_extract(a.profile,'$.faculty') AS faculty,json_extract(a.profile,'$.branch') AS branch,
          json_extract(a.profile,'$.year') AS year,json_extract(a.profile,'$.semester') AS semester
        FROM approval_requests r LEFT JOIN cloud_accounts a ON a.approval_id=r.id
        WHERE (r.role <> 'admin' OR r.id = ?) ${after}
          AND NOT EXISTS (SELECT 1 FROM cloud_accounts ca WHERE ca.email=r.email AND ca.approval_id<>r.id)
        ORDER BY r.created_at DESC,r.id DESC LIMIT ?`).bind(...params).all();
      const requests = rows.results.slice(0,pageSize).map(row=>({
        ...policy(row),online:Boolean(row.account_id),lastLogin:row.last_login||null,
        profile:row.account_id ? academicProfile(row) : null,profileVersion:row.profile_version||null
      }));
      const last = requests.at(-1);
      return finish(json({requests,nextCursor:rows.results.length > pageSize ? last.createdAt+'-'+last.id : null,
        ...(!cursor && {academicCatalog})}));
    }
    const target = /^\/api\/admin\/requests\/([a-f0-9]{64})$/.exec(url.pathname);
    if (target && request.method === 'PATCH') {
      if (await isLinkedAdmin(db, target[1])) fail('ADMIN_SELF_CHANGE_DENIED', 403);
      if (!['approved','rejected','suspended','pending'].includes(input.status) || !['student','instructor','president'].includes(input.role) || !Array.isArray(input.permissions) || input.permissions.some(p => !SECTIONS.includes(p)) || !LANDINGS.includes(input.landing) || !Number.isInteger(input.version)) fail('POLICY_INVALID');
      const routeSections = {home:'home',week:'schedule',courses:'courses',student:'exams',studentservices:'services',freerooms:'rooms',articles:'articles'};
      if (input.status === 'approved' && input.landing !== 'auto' && input.landing !== 'settings' && !input.permissions.includes(routeSections[input.landing])) fail('LANDING_DENIED');
      const targetAccount = await db.prepare('SELECT id,profile,profile_version FROM cloud_accounts WHERE approval_id = ?').bind(target[1]).first();
      let academic;
      if (input.academic !== undefined) {
        if (input.status !== 'approved') fail('ACADEMIC_INVALID');
        academic = validateAcademic(input.academic);
        if (!targetAccount) fail('MIGRATION_REQUIRED',409);
        if (!Number.isInteger(input.profileVersion) || input.profileVersion !== targetAccount.profile_version) fail('PROFILE_CHANGED',409);
      }
      const values = [input.status,input.role,JSON.stringify([...new Set(input.permissions)]),input.landing,now,target[1],input.version];
      const update = 'UPDATE approval_requests SET status = ?, role = ?, permissions = ?, landing = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?';
      let result;
      if (academic) {
        // D1 batches are transactions. Both versions are checked before either record changes.
        // changes() ties the profile write to this exact successful policy update.
        const nextProfile = {...JSON.parse(targetAccount.profile),...academic};
        const results = await db.batch([
          db.prepare(update + ' AND EXISTS (SELECT 1 FROM cloud_accounts WHERE id = ? AND profile_version = ?)').bind(...values,targetAccount.id,input.profileVersion),
          db.prepare('UPDATE cloud_accounts SET profile = ?, profile_version = profile_version + 1, updated_at = ? WHERE id = ? AND profile_version = ? AND changes() = 1').bind(JSON.stringify(nextProfile),now,targetAccount.id,input.profileVersion),
          db.prepare('INSERT INTO account_audit (id,actor,subject,action,created_at) SELECT ?,?,?,?,? WHERE changes() = 1').bind(random(),id,target[1],'academic:assigned',now)
        ]);
        result = results[0];
        if (!result.meta.changes) {
          const latest = await db.prepare('SELECT profile_version FROM cloud_accounts WHERE id = ?').bind(targetAccount.id).first();
          if (latest?.profile_version !== input.profileVersion) fail('PROFILE_CHANGED',409);
        }
      } else result = await db.prepare(update).bind(...values).run();
      if (!result.meta.changes) fail('POLICY_CHANGED', 409);
      await db.prepare('INSERT INTO account_audit (id,actor,subject,action,created_at) VALUES (?,?,?,?,?)').bind(random(),id,target[1],'access:'+input.status,now).run();
      const savedAccount = await db.prepare('SELECT profile,profile_version FROM cloud_accounts WHERE approval_id = ?').bind(target[1]).first();
      return finish(json({...policy(await db.prepare('SELECT * FROM approval_requests WHERE id = ?').bind(target[1]).first()),profile:academicProfile(savedAccount&&JSON.parse(savedAccount.profile)),profileVersion:savedAccount?.profile_version||null}));
    }
    fail('NOT_FOUND', 404);
  } catch (error) {
    if (url.pathname === '/link-admin') return finish(accessPage(`<h1>Konfirmimi nuk u përfundua</h1><p>Rihape konfirmimin dhe provo përsëri. Nëse lidhja ka skaduar, krijo një lidhje të re nga app-i. Të dhënat e llogarisë ruhen.</p><a href="${escape(url.pathname + url.search)}">Rihap konfirmimin</a>`, error.status || 503));
    return finish(json({ error:error.code || 'SERVICE_UNAVAILABLE' }, error.status || 503));
  }
}
