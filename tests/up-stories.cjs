const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'fakulteti-online.html'), 'utf8');
const context = vm.createContext({ window:{} });
vm.runInContext(fs.readFileSync(path.join(root, 'assets/up-stories.js'), 'utf8'), context);
const { stories, isCurrent, isAcceptingApplications } = context.window.FakultetiUPStories;
const [master, latifi, ntu, bienale] = stories;
const open = story => isAcceptingApplications(story, Date.parse('2026-12-05T20:00:00+01:00'));

assert.equal(stories.length, 5);
assert.equal(new Set(stories.map(story => story.id)).size, stories.length);
assert.equal(stories.filter(open).length, 3);
for (const story of stories) {
  assert.match(story.sourceUrl, /^https:\/\/uni-pr\.edu\/lajme\/[a-z0-9-]+$/);
  assert.match(story.thumbnail, /^https:\/\/uni-pr\.edu\/uploads\/media\/[a-z0-9.-]+$/);
  assert.equal(story.kind, 'article');
  assert.ok(story.photoAlt && story.focus);
  assert.equal(isCurrent(story, Date.parse('2026-11-24')), false);
}
assert.equal(isAcceptingApplications(master, Date.parse('2026-12-07T15:59:59+01:00')), true);
assert.equal(isAcceptingApplications(master, Date.parse('2026-12-07T16:00:00+01:00')), false);
assert.equal(isAcceptingApplications(latifi, Date.parse('2026-12-10T23:59:59+01:00')), true);
assert.equal(isAcceptingApplications(latifi, Date.parse('2026-12-11T00:00:00+01:00')), false);
assert.equal(isAcceptingApplications(ntu, Date.parse('2027-01-28T08:59:59+01:00')), true);
assert.equal(isAcceptingApplications(ntu, Date.parse('2027-01-28T09:00:00+01:00')), false);
assert.equal(isCurrent(bienale, Date.parse('2026-12-26')), false);

const from = html.indexOf('  const openUPStory =');
const to = html.indexOf('  const addCourseVideo =', from);
const calls = [];
Object.assign(context, {
  view:'courses', courseVideoFeed:[bienale, master],
  setView: value => calls.push(value), setCourseVideoMode: value => calls.push(value),
  setCourseVideoFeedIndex: value => calls.push(value), setCourseVideoFeedOpen: value => calls.push(value)
});
vm.runInContext(html.slice(from, to) + 'this.openUPStory=openUPStory;', context);
context.openUPStory(master);
assert.deepEqual(calls, ['home','scroll',1,true]);
context.window.FakultetiApprovals = { can:() => false };
context.openUPStory(bienale);
assert.deepEqual(calls, ['home','scroll',1,true]);
assert.match(html, /group: 'university'/);
assert.match(html, /!viewedStoryIds\.includes\(item\.id\)/);
assert.match(html, /href:video\.sourceUrl, target:'_blank', rel:'noopener noreferrer'/);
console.log('PASS official UP stories, source photos, deadlines, permissions and story notification destinations.');
