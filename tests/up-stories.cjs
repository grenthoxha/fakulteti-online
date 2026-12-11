const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = require('../scripts/app-source.cjs')();
const context = vm.createContext({ window:{}, URLSearchParams });
vm.runInContext(fs.readFileSync(path.join(root, 'assets/up-stories.js'), 'utf8'), context);
const { stories, storiesForFaculty, facultyNewsSources, status, nextChange, rememberOpen, readOpens, writeOpens,
  parseJobFeed, loadJobs, canViewKosovaJobs, readJobAlerts, writeJobAlerts, observeJobAlerts, parseUniversityAvailability } = context.window.FakultetiUPStories;
const { removedAtSource } = require('../scripts/sync-university.cjs');
const [master, latifi, ntu, bienale] = ['master-2025-26','latifi-2026-27','ntu-2027','bienale-arkitekture-2026']
  .map(id => stories.find(story => story.id === 'up_notice_' + id));
const hour = 3600000, day = 24 * hour;
const open = story => status(story, Date.parse('2026-12-05T20:00:00+01:00'));

assert.equal(new Set(stories.map(story => story.id)).size, stories.length);
assert.equal(stories.filter(story => !story.facultyId).filter(open).length, 4);
const fiekNotice = stories.find(story => story.facultyId === 'fiek');
const mjekesiNotice = stories.find(story => story.facultyId === 'mjekesi');
assert.ok(storiesForFaculty('fiek').includes(master) && storiesForFaculty('fiek').includes(fiekNotice));
assert.ok(!storiesForFaculty('filozofik').includes(fiekNotice) && !storiesForFaculty('filozofik').includes(bienale));
const anhalt = stories.find(story=>story.id==='up_notice_erasmus-anhalt-2026');
assert.ok(storiesForFaculty('arkitekture').includes(anhalt) && storiesForFaculty('fiek').includes(anhalt) && !storiesForFaculty('filozofik').includes(anhalt));
assert.ok(storiesForFaculty('mjekesi').includes(mjekesiNotice) && !storiesForFaculty('fiek').includes(mjekesiNotice));
assert.equal(storiesForFaculty('outside-up').length, 0);
assert.equal(facultyNewsSources('filozofik')[0].url, 'https://filozofiku.uni-pr.edu/page.aspx?id=1,37');
assert.equal(facultyNewsSources('arkitekture').length, 2);
assert.equal(facultyNewsSources('outside-up').length, 0);
assert.ok(status(fiekNotice, Date.parse(fiekNotice.deadline)));
assert.equal(status(fiekNotice, Date.parse(fiekNotice.endsAt)), null);
for (const story of stories) {
  assert.match(story.sourceUrl, /^https:\/\/(?:[a-z]+\.)?uni-pr\.edu\/(?:lajme\/|page\.aspx\?id=)/);
  assert.match(story.thumbnail, /^https:\/\/(?:[a-z]+\.)?uni-pr\.edu\/(?:uploads\/media\/|desk\/inc\/media\/)/);
  assert.equal(story.kind, 'article');
  assert.equal(typeof story.photoAlt, 'string');
  assert.equal(status(story, Date.parse('2026-11-24')), null);
}
for (const story of [master, latifi, ntu]) {
  const cutoff = Date.parse(story.deadline), reminder = cutoff - day, first = cutoff - 3 * day;
  const initial = rememberOpen(story, first, {});
  assert.equal(rememberOpen(story, first + hour, initial), initial);
  assert.equal(status(story, first + day - 1, initial[story.id]).seen, true);
  assert.equal(nextChange(story, first, initial[story.id]), first + day);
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
assert.equal(nextChange(bienale, publication, newsRecord[bienale.id]), publication + day);
assert.equal(nextChange(bienale, publication + day, newsRecord[bienale.id]), Infinity);
assert.ok(status(bienale, Date.parse('2026-12-26')));
assert.equal(nextChange(bienale, publication), Infinity);
const availability = parseUniversityAvailability({version:1,checkedAt:new Date(publication).toISOString(),
  removed:{[bienale.id]:bienale.sourceUrl,[master.id]:'https://example.org/other'}});
assert.deepEqual({...availability.removed}, {[bienale.id]:bienale.sourceUrl});
const store = new Map();
const storage = { getItem:key=>store.get(key), setItem:(key,value)=>store.set(key,value) };
writeOpens(storage, newsRecord);
assert.equal(readOpens(storage)[bienale.id].first, publication);
assert.equal(readOpens({getItem:()=>'{invalid'})[bienale.id], undefined);

const jobSnapshot = JSON.parse(fs.readFileSync(path.join(root, 'assets/superpuna-feed.json'), 'utf8'));
if (!jobSnapshot.jobs.length) jobSnapshot.jobs.push({
  slug:'test-listing', title:'Praktikë në administratë', company:'Kompania', city:'Prishtinë',
  published:jobSnapshot.checkedAt.slice(0,10), deadline:new Date(Date.parse(jobSnapshot.checkedAt) + 5 * day).toISOString(),
  requirements:['Diplomë Bachelor'], qualifications:[]
});
const checkedAt = Date.parse(jobSnapshot.checkedAt);
const jobFeed = parseJobFeed(jobSnapshot, checkedAt);
assert.equal(jobFeed.stories.length, jobSnapshot.jobs.length);
assert.equal(parseJobFeed(jobSnapshot, checkedAt + 2 * day).checkedAt, checkedAt);
const job = jobFeed.stories[0];
const unmatchedJobFeed = parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], url:'https://epunesimi.rks-gov.net/Home/PublicJobs?activeMeasureId=2' }] }, checkedAt);
const search = new URL(unmatchedJobFeed.stories[0].sourceUrl);
assert.equal(search.origin + search.pathname, 'https://epunesimi.rks-gov.net/Home/PublicJobs');
assert.equal(search.searchParams.get('activeMeasureId'), '2');
assert.equal(search.searchParams.get('search'), job.title);
assert.equal(unmatchedJobFeed.stories[0].searchPosting, true);
const officialJob = 'https://epunesimi.rks-gov.net/Home/PublicJobDetails/75443daa-6d1d-4b7b-87d0-962fa0aea00e';
const officialJobFeed = parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], url:officialJob }] }, checkedAt);
assert.equal(officialJobFeed.stories[0].sourceUrl, officialJob);
assert.equal(officialJobFeed.stories[0].searchPosting, false);
assert.ok(job.company && job.city && job.deadlineLabel);
assert.deepEqual([...job.requirements], jobSnapshot.jobs[0].requirements);
assert.deepEqual([...job.qualifications], jobSnapshot.jobs[0].qualifications);
assert.equal(parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], qualifications:undefined }] }, checkedAt), null);
const criteriaFeed = parseJobFeed({ ...jobSnapshot, jobs:[{
  ...jobSnapshot.jobs[0], requirements:[' Diplomë ', 'Diplomë', null, 'x'.repeat(1001), 'Anglisht',
    'Përvojë me klientë', 'Aftësi komunikimi', 'Patentë shoferi'], qualifications:[]
}] }, checkedAt);
assert.deepEqual([...criteriaFeed.stories[0].requirements], ['Diplomë', 'Anglisht', 'Përvojë me klientë', 'Aftësi komunikimi', 'Patentë shoferi']);
assert.equal(criteriaFeed.stories[0].qualifications.length, 0);
assert.equal(master.requirements, undefined);
assert.ok(status(job, checkedAt));
assert.equal(status(job, Date.parse(job.deadline)), null);
assert.equal(parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], slug:'../../example.test' }] }, checkedAt).stories.length, 0);
const unsafe = parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], deadlineSource:'javascript:alert(1)' }] }, checkedAt);
assert.equal(unsafe.stories[0].deadlineSource, undefined);
const superpunaPhoto = 'https://superpuna.rks-gov.net/storage/job-photos/shpallja.webp';
const superpunaImageFeed = parseJobFeed({ ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], image:superpunaPhoto }] }, checkedAt);
assert.equal(superpunaImageFeed.stories[0].thumbnail, superpunaPhoto);

const kosovaJobSnapshot = JSON.parse(fs.readFileSync(path.join(root, 'assets/kosovajob-feed.json'), 'utf8'));
const kosovaJobCheckedAt = Date.parse(kosovaJobSnapshot.checkedAt);
const kosovaJobFeed = parseJobFeed(kosovaJobSnapshot, kosovaJobCheckedAt, 'kosovajob');
const kosovaJob = kosovaJobFeed.stories[0];
assert.equal(kosovaJob.sourceName, 'KosovaJob');
assert.equal(kosovaJob.sourceUrl, kosovaJobSnapshot.jobs[0].url);
assert.ok(kosovaJobFeed.stories.length > 3);
assert.ok(kosovaJobFeed.stories.some(story => story.category === 'Psikologji'));
assert.ok(kosovaJobFeed.stories.some(story => story.category === 'Shkenca Kompjuterike'));
assert.ok(kosovaJobFeed.stories.some(story => story.category === 'Vend pune'));
assert.equal(kosovaJobFeed.stories.length, kosovaJobSnapshot.jobs.length);
assert.equal(parseJobFeed({ ...kosovaJobSnapshot, scope:undefined }, kosovaJobCheckedAt, 'kosovajob'), null);
assert.equal(parseJobFeed({ ...kosovaJobSnapshot, jobs:[{ ...kosovaJobSnapshot.jobs[0], field:'marketing' }] }, kosovaJobCheckedAt, 'kosovajob').stories.length, 0);
assert.ok(status(kosovaJob, kosovaJobCheckedAt));
assert.equal(status(kosovaJob, Date.parse(kosovaJob.deadline)), null);
assert.equal(parseJobFeed({ ...kosovaJobSnapshot, jobs:[{ ...kosovaJobSnapshot.jobs[0], url:'https://kosovajob.com.example.org/job' }] }, kosovaJobCheckedAt, 'kosovajob').stories.length, 0);
const poster = 'https://kosovajob.com/admin/uploads/shpallja.png';
function kosovaJobImage(image) {
  return parseJobFeed({ ...kosovaJobSnapshot, jobs:[{ ...kosovaJobSnapshot.jobs[0], image }] }, kosovaJobCheckedAt, 'kosovajob').stories[0].thumbnail;
}
assert.equal(kosovaJobImage(poster), poster);
assert.equal(kosovaJobImage('https://cdn.kosovajob.com/admin/companyLogos/platforma.png'), '');
assert.equal(kosovaJobImage('https://kosovajob.com.example.org/admin/uploads/shpallja.png'), '');
assert.equal(kosovaJobImage('https://kosovajob.com/admin/uploads/../new-ui/shpallja.png'), '');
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

const alertStart = kosovaJobCheckedAt;
const existingJob = { ...kosovaJob, publishedAt:alertStart - day };
const laterJob = { ...kosovaJobFeed.stories[1], publishedAt:alertStart + hour };
const alertStore = { ...storage, removeItem:key => store.delete(key) };
const initialAlertState = { since:alertStart, known:null, arrivals:{} };
const baseline = observeJobAlerts(initialAlertState, [existingJob], alertStart);
assert.equal(Object.keys(baseline.arrivals).length, 0);
const alertTime = alertStart + 2 * hour;
const withNew = observeJobAlerts(baseline, [existingJob, laterJob], alertTime);
assert.deepEqual(Object.entries(withNew.arrivals), [[laterJob.id, alertTime]]);
assert.equal(observeJobAlerts(withNew, [existingJob, laterJob], alertTime + hour), withNew);
writeJobAlerts(alertStore, withNew);
assert.deepEqual(Object.entries(readJobAlerts(alertStore).arrivals), [[laterJob.id, alertTime]]);
writeJobAlerts(alertStore, null);
assert.equal(readJobAlerts(alertStore), null);
assert.equal(observeJobAlerts(null, [laterJob], alertTime), null);
const preferences = context.window.FakultetiUPStories;
assert.equal(preferences.storySources.length, 6);
const sourceSettings = preferences.readSourceSettings(storage);
sourceSettings.mash.alerts = false;
sourceSettings.kosovajob.stories = false;
preferences.writeSourceSettings(storage, sourceSettings);
const savedSources = preferences.readSourceSettings(storage);
assert.equal(preferences.sourceEnabled({externalStory:true, source:'mash'}, savedSources, 'alerts'), false);
assert.equal(preferences.sourceEnabled({externalStory:true, source:'mash'}, savedSources, 'stories'), true);
assert.equal(preferences.sourceEnabled(kosovaJob, savedSources, 'stories'), false);
assert.equal(preferences.sourceEnabled(job, savedSources, 'stories'), true);
assert.equal(preferences.sourceEnabled({source:'kosovajob'}, savedSources, 'stories'), true);
writeJobAlerts(alertStore, baseline);
writeJobAlerts(alertStore, withNew, 'superpuna');
writeJobAlerts(alertStore, null);
assert.equal(readJobAlerts(alertStore), null);
assert.deepEqual(Object.entries(readJobAlerts(alertStore, 'superpuna').arrivals), [[laterJob.id, alertTime]]);

const from = html.indexOf('  const openStoryQueue =');
const to = html.indexOf('  const addCourseVideo =', from);
const calls = [];
let clock = Date.parse('2026-12-05T14:00:00+01:00');
Object.assign(context, {
  Date:class extends Date { static now() { return clock; } },
  view:'courses', upStoryFeed:context.window.FakultetiUPStories, upStoryOpened:{}, superpunaFeed:jobFeed, kosovaJobFeed,
  currentExternalStories:storiesForFaculty('filozofik'), visibleHomeStories:[], setStoryQueueIds:()=>{},
  setView: value => calls.push(value), setCourseVideoMode: value => calls.push(value),
  setCourseVideoStoryId: value => calls.push(value), setCourseVideoFeedOpen: value => calls.push(value)
});
vm.runInContext(html.slice(from, to) + 'this.openExternalStory=openExternalStory;', context);
context.openExternalStory(master);
assert.deepEqual(calls, ['home','scroll',master.id,true]);
context.openExternalStory(fiekNotice);
assert.equal(calls.length, 4);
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
clock = Date.parse(job.deadline);
context.openExternalStory(job);
assert.equal(calls.length, 8);
clock = kosovaJobCheckedAt;
context.openExternalStory(kosovaJob);
assert.equal(calls.length, 8);
context.window.FakultetiApprovals = approvedAdmin;
context.openExternalStory(kosovaJob);
assert.deepEqual(calls.slice(8), ['home','scroll',kosovaJob.id,true]);
delete context.window.FakultetiApprovals;
assert.match(html, /sourceEnabled\(story, storySources, 'alerts'\)/);
assert.match(html, /\$\{story\.id\}_last24h/);
assert.match(html, /if \(!courseVideoStory\) \{ setCourseVideoFeedOpen\(false\)/);
const source = html.replace(/\r\n/g, '\n');
const carousel = source.indexOf('renderItem: vid => {');
const previewStart = source.indexOf('vid => {', carousel);
const previewEnd = source.indexOf('\n          }\n        })', previewStart);
assert.ok(carousel >= 0 && previewEnd > previewStart);
const clip = { id:'lecture', title:'Si krijohen kujtimet', courseTitle:'Psikologji e përgjithshme', topicTitle:'Zgjidhja e problemeve', url:'https://youtube.com/watch?v=test' };
const curated = { ...clip, id:'curated', storySubject:'Psikologji Kognitive' };
const editorial = { id:'editorial', kind:'article', title:'Para se ta dorëzosh punimin', storyTitle:'Para dorëzimit', thumbnail:'editorial.png' };
Object.assign(context, {
  React:{createElement:(type, props, ...children) => ({type, props, children})},
  courseVideoFeed:[master, clip, curated, editorial, job, kosovaJob], currentExternalStories:[master,job,kosovaJob], viewedStoryIds:[clip.id],
  upStoryStates:new Map([[master.id, {seen:true}], [job.id, {seen:false}], [kosovaJob.id, {seen:false}]]), getTopicVideoSource:url => url ? {videoId:'test'} : null,
  appearanceText:sq => sq, upStoryFeed:context.window.FakultetiUPStories
});
context.window.React = context.React;
vm.runInContext(fs.readFileSync(path.join(root, 'src/features/story-rail.js'), 'utf8'), context);
vm.runInContext(source.slice(source.indexOf('    const isStoryViewed ='), source.indexOf('    const homeLayout =')) +
  '\nconst {homeStories,feedIndex}=homeStoryOrder(courseVideoFeed,currentExternalStories,viewedStoryIds,upStoryStates);this.orderedStories=homeStories;', context);
assert.deepEqual(Array.from(context.orderedStories, story=>story.id), [job.id,kosovaJob.id,curated.id,editorial.id,master.id,clip.id]);
assert.equal(context.courseVideoFeed[0], master);
const {matchesStorySector,readStorySector,writeStorySector}=context.window.FakultetiUPStories;
assert.equal(matchesStorySector({isJob:true,source:'superpuna',title:'Zyrtar i TI-së'},'computing'),true);
assert.equal(matchesStorySector({isJob:true,source:'superpuna',sector:'information_technology',title:'Inxhinier'},'computing'),true);
assert.equal(matchesStorySector({isJob:true,source:'kosovajob',field:'computing'},'computing'),true);
assert.equal(matchesStorySector({isJob:true,source:'kosovajob',title:'Arkëtar'},'computing'),false);
assert.equal(matchesStorySector(master,'computing'),true);
assert.equal(matchesStorySector({officialNotice:true,source:'mash'},'psychology'),true);
assert.equal(readStorySector(storage),'all');
writeStorySector(storage,'computing');
assert.equal(readStorySector(storage),'computing');
vm.runInContext('this.preview=(' + source.slice(previewStart, previewEnd) + '\n});', context);
const card = context.preview(master), regular = context.preview(clip);
assert.equal(card.props['data-story-seen'], 'true');
assert.equal(context.preview(job).props['data-story-seen'], 'false');
assert.equal(card.props.className, regular.props.className);
assert.equal(card.children[0].props.className, regular.children[0].props.className);
assert.equal(card.children[0].props.style.width, regular.children[0].props.style.width);
const thumbSource = preview => preview.children[0].children[0].children[0].props.src;
const artwork = preview => {
  const call = preview.children[0].children[0].children[0];
  return call.type(call.props);
};
const sourceBadge = preview => preview.children[0].children[1].props.src;
assert.equal(artwork(card).children[1].props.src, master.thumbnail);
assert.equal(sourceBadge(card), master.sourceLogo);
const kjStory = kosovaJobFeed.stories.find(story => story.companyLogo && story.thumbnail);
const kjSource = kosovaJobSnapshot.jobs.find(job => 'kosovajob_' + job.slug === kjStory.id);
const StoryArtwork = context.window.FakultetiUPStories.StoryArtwork;
const EmployerLogo = context.window.FakultetiUPStories.EmployerLogo;
const kjCover = artwork(context.preview(kjStory)).children[1];
assert.equal(kjCover.props.src, kjSource.thumbnail);
assert.equal(kjCover.props.loading, 'eager');
assert.equal(artwork(context.preview(kjStory)).children[0], false);
assert.match(kjCover.props.className, /up-story-company-logo/);
assert.equal(StoryArtwork({ story:kjStory }).children[1].props.src, kjSource.image);
assert.equal(EmployerLogo({ story:kjStory }).props.src, kjSource.thumbnail);
assert.equal(StoryArtwork({ story:{ ...kjStory, thumbnail:'' } }).children[1].props.src, kjSource.thumbnail);
const [invalidCompanyLogo] = parseJobFeed({ ...kosovaJobSnapshot, jobs:[{
  ...kjSource, thumbnail:'https://cdn.kosovajob.com.example.org/admin/companyLogos/logo.png'
}] }, kosovaJobCheckedAt, 'kosovajob').stories;
assert.equal(StoryArtwork({ story:invalidCompanyLogo, circle:true }).children[1].props.src, kosovaJob.sourceLogo);
assert.notEqual(master.sourceLogo, master.thumbnail);
assert.equal(card.children[1].children[0], 'Bursa Master');
assert.equal(card.children.length, 2);
assert.equal(regular.children[1].children[0], 'Psikologji e përgjithshme');
assert.equal(context.preview(curated).children[1].children[0], 'Psikologji Kognitive');
assert.deepEqual(context.preview(editorial).children[1].children.map(label => label.children[0]), ['Fakulteti Online', editorial.storyTitle]);
assert.ok(context.preview(editorial).props.title.includes(editorial.title));
assert.equal(thumbSource(context.preview(editorial)), editorial.thumbnail);
for (const story of [master, job, kosovaJob]) {
  assert.equal(sourceBadge(context.preview(story)), story.sourceLogo);
  assert.ok(fs.statSync(path.join(root, story.sourceLogo)).size > 0);
}
const artFallback = context.window.FakultetiUPStories.StoryArtwork({ story:{ ...job, title:'Content Creator', thumbnail:'' }, circle:true });
assert.equal(artFallback.children[0].props['data-theme'], 'creative');
assert.equal(artFallback.children[1], '');
const photo = artwork(card).children[1];
const image = { dataset:{}, getAttribute:()=>image.src };
photo.props.onLoad({ currentTarget:image });
assert.equal(image.dataset.loaded, 'true');
photo.props.onError({ currentTarget:image });
assert.equal(image.src, master.sourceLogo);
photo.props.onError({ currentTarget:image });
assert.equal(image.dataset.loaded, undefined);
assert.match(html, /href:video\.sourceUrl, target:'_blank', rel:'noopener noreferrer'/);
assert.match(html, /const kosovaJobStories = canViewKosovaJobs &&/);
let fetchCount = 0;
context.window.fetch = () => { fetchCount++; throw Error('Unexpected fetch'); };
loadJobs('kosovajob').then(async result => {
  assert.equal(await removedAtSource(bienale.sourceUrl, async () => ({status:404})), true);
  assert.equal(await removedAtSource(bienale.sourceUrl, async () => ({status:403})), null);
  assert.equal(await removedAtSource(bienale.sourceUrl, async () => ({status:200,ok:true,text:async () => '<title>Njoftim i UP-së</title>'})), false);
  assert.equal(result, null);
  assert.equal(fetchCount, 0);
  Object.assign(context, { AbortController, setTimeout, clearTimeout });
  clock = checkedAt;
  context.window.fetch = async url => {
    fetchCount++;
    return { ok:true, json:async () => ({
      ...jobSnapshot, jobs:[{ ...jobSnapshot.jobs[0], image:url.startsWith('./assets/') ? superpunaPhoto : undefined }]
    }) };
  };
  assert.equal((await loadJobs()).stories[0].thumbnail, superpunaPhoto);
  assert.equal(fetchCount, 2);
  console.log('PASS university and job story lifecycle, preview routing and verified KosovaJob administrator access.');
}).catch(error => { console.error(error); process.exitCode = 1; });
