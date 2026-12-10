const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const site = /^https:\/\/(?:[a-z]+\.)?uni-pr\.edu\//i;
const context = vm.createContext({ window:{} });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/up-stories.js'), 'utf8'), context);
const { stories } = context.window.FakultetiUPStories;
const [output, previous] = process.argv.slice(2);
const saved = previous && fs.existsSync(previous) ? JSON.parse(fs.readFileSync(previous, 'utf8')) : {};

async function removedAtSource(sourceUrl, request = fetch) {
  let url = sourceUrl;
  for (let redirects = 0; redirects <= 3 && site.test(url); redirects++) {
    const response = await request(url, { redirect:'manual', signal:AbortSignal.timeout(8000) });
    if (response.status === 404 || response.status === 410) return true;
    if ([301,302,303,307,308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) return null;
      url = new URL(location, url).href;
      continue;
    }
    if (!response.ok) return null;
    if (url !== sourceUrl && /^\/(?:lajme\/?|sq\/?)?$/.test(new URL(url).pathname)) return true;
    const html = await response.text();
    return /<title>[^<]*(?:\b404\b|not found|nuk u gjet)/i.test(html);
  }
  return null;
}

async function main() {
  const results = await Promise.all(stories.map(async story => {
    try {
      const removed = await removedAtSource(story.sourceUrl);
      return [story, removed];
    } catch {
      return [story, null];
    }
  }));
  const removed = Object.fromEntries(results
    .filter(([story, result]) => result === true || result === null && saved.removed?.[story.id] === story.sourceUrl)
    .map(([story]) => [story.id, story.sourceUrl]));
  const checked = results.filter(([, value]) => value !== null).length;
  const checkedAt = !checked && saved.checkedAt ? saved.checkedAt : new Date().toISOString();
  fs.writeFileSync(output, JSON.stringify({ version:1, checkedAt, checked, removed }, null, 2) + '\n');
  console.log(`Checked ${checked} UP sources, ${Object.keys(removed).length} removed`);
}

if (require.main === module) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { removedAtSource };
