const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'fakulteti-online.html'), 'utf8');
const context = vm.createContext({ window:{} });
vm.runInContext(fs.readFileSync(path.join(root, 'assets/up-stories.js'), 'utf8'), context);
const { stories, status, nextChange, rememberOpen, readOpens, writeOpens, parseJobFeed, loadJobs, canViewKosovaJobs } = context.window.FakultetiUPStories;
const [master, latifi, ntu, bienale] = stories;
const hour = 3600000, day = 24 * hour;
const open = story => status(story, Date.parse('2026-12-05T20:00:00+01:00'));

assert.equal(stories.length, 5);
assert.equal(new Set(stories.map(story => story.id)).size, stories.length);
assert.equal(stories.filter(open).length, 5);
for (const story of stories) {
  assert.match(story.sourceUrl, /^https:\/\/uni-pr\.edu\/lajme\/[a-z0-9-]+$/);
  assert.match(story.thumbnail, /^https:\/\/uni-pr\.edu\/uploads\/media\/[a-z0-9.-]+$/);
  assert.equal(story.kind, 'article');
  assert.ok(story.photoAlt && story.focus);
  assert.equal(status(story, Date.parse('2026-11-24')), null);
}
for (const story of [master, latifi, ntu]) {
  const cutoff = Date.parse(story.deadline), reminder = cutoff - day, first = cutoff - 3 * day;
  const initial = rememberOpen(story, first, {});
  assert.equal(rememberOpen(story, first + hour, initial), initial);
  assert.equal(status(story, first + day - 1, initial[story.id]).seen, true);
  assert.equal(status(story, first + day, initial[story.id]), null);
  assert.equal(nextChange(story, first + day, initial[story.id]), reminder);
  assert.equal(status(story, reminder - 1, initial[story.id]), null);
  assert.equal(status(story, reminder, initial[story.id]).phase, 'reminder');
  assert.equal(status(story, reminder, initial[story.id]).seen, false);
  const final = rememberOpen(story, reminder, initial);
  assert.equal(final[story.id].first, first);
  assert.equal(status(story, cutoff - 1, final[story.id]).seen, true);
  assert.equal(rememberOpen(story, cutoff - 1, final), final);
  assert.equal(status(story, cutoff, final[story.id]), null);
  assert.equal(nextChange(story, cutoff, final[story.id]), Infinity);
  const openedLastDay = rememberOpen(story, reminder + hour, {});
  assert.equal(openedLastDay[story.id].final, reminder + hour);
  assert.equal(status(story, cutoff, openedLastDay[story.id]), null);
}
const publication = Date.parse('2026-12-04T12:00:00+01:00');
const newsRecord = rememberOpen(bienale, publication, {});
assert.equal(status(bienale, publication + day - 1, newsRecord[bienale.id]).seen, true);
assert.equal(status(bienale, publication + day, newsRecord[bienale.id]), null);
assert.equal(status(bienale, Date.parse('2026-12-26')), null);
const store = new Map();
const storage = { getItem:key=>store.get(key), setItem:(key,value)=>store.set(key,value) };
writeOpens(storage, newsRecord);
assert.equal(readOpens(storage)[bienale.id].first, publication);
assert.equal(readOpens({getItem:()=>'{invalid'})[bienale.id], undefined);

const jobSnapshot = JSON.parse(fs.readFileSync(path.join(root, 'assets/superpuna-feed.json'), 'utf8'));
const checkedAt = Date.parse(jobSnapshot.checkedAt);
const jobFeed = parseJobFeed(jobSnapshot, checkedAt);
assert.equal(jobFeed.stories.length, 3);
assert.equal(parseJobFeed(jobSnapshot, checkedAt + 2 * day), null);
const job = jobFeed.stories[0];
assert.equal(job.sourceUrl, `https://superpuna.rks-gov.net/job-seeker/job-post/${jobSnapshot.jobs[0].slug}`);
assert.ok(job.company && job.city && job.deadlineLabel);
assert.deepEqual([...job.requirements], jobSnapshot.jobs[0].requirements);
assert.deepEqual([...job.qualifications], jobSnapshot.jobs[0].qualifications);
assert.equal(parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], qualifications:undefined }] }, checkedAt), null);
const criteriaFeed = parseJobFeed({ ...jobSnapshot, jobs:[{
  ...jobSnapshot.jobs[0], requirements:[' Diplomë ', 'Diplomë', null, 'x'.repeat(181), 'Anglisht'], qualifications:[]
}] }, checkedAt);
assert.deepEqual([...criteriaFeed.stories[0].requirements], ['Diplomë', 'Anglisht']);
assert.equal(criteriaFeed.stories[0].qualifications.length, 0);
assert.equal(master.requirements, undefined);
assert.ok(status(job, checkedAt));
assert.equal(status(job, Date.parse(job.deadline)), null);
assert.equal(parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], slug:'../../example.test' }] }, checkedAt).stories.length, 0);
const unsafe = parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], deadlineSource:'javascript:alert(1)' }] }, checkedAt);
assert.equal(unsafe.stories[0].deadlineSource, undefined);

const kosovaJobSnapshot = JSON.parse(fs.readFileSync(path.join(root, 'assets/kosovajob-feed.json'), 'utf8'));
const kosovaJobCheckedAt = Date.parse(kosovaJobSnapshot.checkedAt);
const kosovaJobFeed = parseJobFeed(kosovaJobSnapshot, kosovaJobCheckedAt, 'kosovajob');
const kosovaJob = kosovaJobFeed.stories[0];
assert.equal(kosovaJob.sourceName, 'KosovaJob');
assert.equal(kosovaJob.sourceUrl, kosovaJobSnapshot.jobs[0].url);
assert.ok(status(kosovaJob, kosovaJobCheckedAt));
assert.equal(status(kosovaJob, Date.parse(kosovaJob.deadline)), null);
assert.equal(parseJobFeed({ ...kosovaJobSnapshot, jobs:[{ ...kosovaJobSnapshot.jobs[0], url:'https://kosovajob.com.example.org/job' }] }, kosovaJobCheckedAt, 'kosovajob').stories.length, 0);
const adminEmail = 'grent@gmail.com';
const adminPolicy = { email:adminEmail, status:'approved', offline:false };
const approvedAdmin = { ADMIN_EMAIL:adminEmail, policy:adminPolicy, isAdmin:() => true, can:() => true };
assert.equal(canViewKosovaJobs(), false);
context.window.FakultetiLocalAccounts = { current:() => ({ email:'student@example.com', name:'Grent Hoxha' }) };
context.window.FakultetiApprovals = approvedAdmin;
assert.equal(canViewKosovaJobs(), false);
context.window.FakultetiLocalAccounts.current = () => ({ email:adminEmail });
context.window.FakultetiApprovals = { ...approvedAdmin, isAdmin:() => false };
assert.equal(canViewKosovaJobs(), false);
context.window.FakultetiApprovals = { ...approvedAdmin, policy:{ ...adminPolicy, offline:true } };
assert.equal(canViewKosovaJobs(), false);
context.window.FakultetiApprovals = approvedAdmin;
assert.equal(canViewKosovaJobs(), true);
delete context.window.FakultetiApprovals;

const from = html.indexOf('  const openExternalStory =');
const to = html.indexOf('  const addCourseVideo =', from);
const calls = [];
let clock = Date.parse('2026-12-05T14:00:00+01:00');
Object.assign(context, {
  Date:class extends Date { static now() { return clock; } },
  view:'courses', upStoryFeed:context.window.FakultetiUPStories, upStoryOpened:{}, superpunaFeed:jobFeed, kosovaJobFeed,
  setView: value => calls.push(value), setCourseVideoMode: value => calls.push(value),
  setCourseVideoStoryId: value => calls.push(value), setCourseVideoFeedOpen: value => calls.push(value)
});
vm.runInContext(html.slice(from, to) + 'this.openExternalStory=openExternalStory;', context);
context.openExternalStory(master);
assert.deepEqual(calls, ['home','scroll',master.id,true]);
clock = Date.parse(master.deadline);
context.openExternalStory(master);
assert.equal(calls.length, 4);
context.window.FakultetiApprovals = { can:() => false };
context.openExternalStory(bienale);
assert.equal(calls.length, 4);
delete context.window.FakultetiApprovals;
clock = checkedAt;
context.openExternalStory(job);
assert.deepEqual(calls.slice(4), ['home','scroll',job.id,true]);
clock = jobFeed.expires;
context.openExternalStory(job);
assert.equal(calls.length, 8);
clock = kosovaJobCheckedAt;
context.openExternalStory(kosovaJob);
assert.equal(calls.length, 8);
context.window.FakultetiApprovals = approvedAdmin;
context.openExternalStory(kosovaJob);
assert.deepEqual(calls.slice(8), ['home','scroll',kosovaJob.id,true]);
delete context.window.FakultetiApprovals;
assert.match(html, /group:'university'/);
assert.match(html, /\$\{story\.id\}_last24h/);
assert.match(html, /if \(!courseVideoStory\) \{ setCourseVideoFeedOpen\(false\)/);
const source = html.replace(/\r\n/g, '\n');
const carousel = source.indexOf('[...currentExternalStories, ...courseVideoFeed.filter(');
const previewStart = source.indexOf('vid => {', carousel);
const previewEnd = source.indexOf('\n          })', previewStart);
assert.ok(carousel >= 0 && previewEnd > previewStart);
const clip = { id:'lecture', title:'Psikologji', url:'https://youtube.com/watch?v=test' };
Object.assign(context, {
  React:{createElement:(type, props, ...children) => ({type, props, children})},
  courseVideoFeed:[master, clip], viewedStoryIds:[],
  upStoryStates:new Map([[master.id, {seen:false}]]), getTopicVideoSource:url => url ? {videoId:'test'} : null,
  appearanceText:sq => sq
});
vm.runInContext('this.preview=(' + source.slice(previewStart, previewEnd) + '\n});', context);
const card = context.preview(master), regular = context.preview(clip);
assert.equal(card.props.className, regular.props.className);
assert.equal(card.children[0].props.className, regular.children[0].props.className);
assert.equal(card.children[0].props.style.width, regular.children[0].props.style.width);
assert.equal(card.children[0].children[0].children[0].props.src, master.thumbnail);
assert.equal(card.children[1].children[0], 'Bursa Master');
assert.equal(card.children.length, 2);
assert.equal(regular.children.filter(Boolean).length, 1);
assert.match(html, /href:video\.sourceUrl, target:'_blank', rel:'noopener noreferrer'/);
assert.match(html, /const kosovaJobStories = canViewKosovaJobs &&/);
let fetchCount = 0;
context.window.fetch = () => { fetchCount++; throw Error('Unexpected fetch'); };
loadJobs('kosovajob').then(result => {
  assert.equal(result, null);
  assert.equal(fetchCount, 0);
  console.log('PASS university and job story lifecycle, preview routing and verified KosovaJob administrator access.');
}).catch(error => { console.error(error); process.exitCode = 1; });
