// Only uncached upstream lookups consume capacity. Give shared campus connections
// enough room for registration and clear counts when traffic enters a new window.
export function createLookupQuota(now = Date.now) {
  const counts = new Map();
  let windowId = -1;
  return function retryAfterSeconds(peer) {
    const time = now();
    const current = Math.floor(time / 60000);
    if (windowId !== current) {
      counts.clear();
      windowId = current;
    }
    const count = counts.get(peer) || 0;
    if (count >= 120 || (count === 0 && counts.size >= 2048)) {
      return Math.ceil((60000 - time % 60000) / 1000);
    }
    counts.set(peer, count + 1);
    return 0;
  };
}
