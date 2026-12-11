// Atomic counters carry forward the previous layout's count during an upgrade.
export async function consumeWindow(db, legacyKey, now) {
  const window = String(Math.floor(now / 900000)).padStart(12,'0');
  const prefix = 'window:';
  const key = prefix + window + ':' + legacyKey;
  const row = await db.prepare(
    'INSERT INTO approval_limits (key,count) VALUES (?,1+COALESCE((SELECT count FROM approval_limits WHERE key=?),0)) '+
    'ON CONFLICT(key) DO UPDATE SET count=MIN(count+1,21) RETURNING count'
  ).bind(key,legacyKey).first();
  await db.prepare(
    'DELETE FROM approval_limits WHERE key IN (SELECT key FROM approval_limits WHERE key>=? AND key<? LIMIT 16)'
  ).bind(prefix,prefix+window+':').run();
  if(row.count>20) throw Object.assign(new Error('RATE_LIMITED'),{code:'RATE_LIMITED',status:429});
}
