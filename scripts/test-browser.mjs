import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { serve } from './serve-test-site.mjs';
import { database } from '../tests/support/database.mjs';
import { handleApprovalRequest,SECTIONS } from '../server/account-approvals/lib/approval-service.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const db=database();
const {server,url}=await serve('.');
// Use Chromium's full browser so mobile touch tests exercise the same input pipeline as Chrome.
const browser=await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chromium'});
try {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36'});
  const page=await context.newPage(), errors=[], blocked=[], loaded=[];
  let includeNewSuperpunaJob=false;
  const officialDeadline=new Date(Date.now()+4*86400000).toISOString();
  page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error',e.message);});
  page.on('console',m=>{if(m.type()==='error' && m.text().includes('Fakulteti Online UI error')) console.error(m.text());});
  page.on('request',r=>loaded.push(r.url()));
  page.on('console',m=>{if(m.type()==='error' && /violates.*security policy/i.test(m.text()))blocked.push(m.text());});
  await context.route('**/*',async route=>{
    const r=route.request(), target=new URL(r.url());
    if(target.hostname==='raw.githubusercontent.com' && target.pathname.endsWith('/official-notices-feed.json')){
      const published=new Date(Date.now()-3600000).toISOString();
      return route.fulfill({json:{version:1,sources:{
        mash:[{id:'mash_11111111111111111111',title:'Bursa e provës',url:'https://mash.rks-gov.net/news/bursa/',published}],
        qs:[{id:'qs_22222222222222222222',title:'Konvikti i provës',url:'https://qs.rks-gov.net/2026/12/11/konvikti/',published,deadline:officialDeadline}],
        'kgu-jobs':[{id:'kgu_33333333333333333333',title:'Praktika e provës',url:'https://kosovogenu.com/jobs/0123456789abcdef01234567',published}],
        'kgu-training':[]
      }}});
    }
    if(target.hostname==='raw.githubusercontent.com' && target.pathname.endsWith('/superpuna-feed.json')){
      const now=Date.now();
      const published=new Date(now-86400000).toISOString().slice(0,10);
      const deadline=new Date(now+5*86400000).toISOString();
      const jobs=Array.from({length:includeNewSuperpunaJob ? 41 : 40},(_,index)=>({
        slug:'fixture-'+index,title:index===40 ? 'Shpallje e re nga Superpuna' : 'Story prove '+index,company:'Test',city:'Prishtinë',published,deadline,
        image:'',sector:index<8?'information_technology':'administration',requirements:['Kualifikim prove'],
        qualifications:index===7 ? Array.from({length:18},(_,i)=>'Përparësi e rastit të provës '+(i+1)) : []
      }));
      return route.fulfill({json:{version:2,checkedAt:new Date(now).toISOString(),jobs}});
    }
    if(target.origin===new URL(url).origin || target.protocol==='file:') return route.continue();
    // Private disposable D1 fixture. All off-device requests are intercepted here.
    if(target.hostname==='fakulteti-aprovimet.personalebuds.chatgpt.site'){
      const req=new Request(r.url(),{method:r.method(),headers:await r.allHeaders(),...r.postData() && {body:r.postData()}});
      const result=await handleApprovalRequest(req,{DB:db});
      return route.fulfill({status:result.status,headers:Object.fromEntries(result.headers),body:Buffer.from(await result.arrayBuffer())});
    }
    return route.abort();
  });
  await page.goto(url);
  await page.getByRole('button',{name:'Ke llogari? Hyr'}).click();
  await page.locator('input[type=password]').first().waitFor();
  assert.equal(await page.locator('input[type=email]').evaluate(input=>{
    const allowPaste=input.dispatchEvent(new Event('paste',{bubbles:true,cancelable:true}));
    return allowPaste && !input.dispatchEvent(new Event('copy',{bubbles:true,cancelable:true})) &&
      !input.dispatchEvent(new Event('cut',{bubbles:true,cancelable:true}));
  }),true);
  assert.ok(!loaded.some(x=>/web-(workspace|academy)\.min/.test(x)),'signed-out students load only entry code');
  const install=page.locator('.local-auth-install-link').first();
  if(await install.count()){await install.click();await page.getByRole('dialog').waitFor();await page.keyboard.press('Escape');}
  await page.evaluate(async()=>{
    const account=await window.FakultetiLocalAccounts.register('phase1@example.test','Phase-one-fixture!',false,{firstName:'Arta',lastName:'Test',gender:'female',role:'student'});
    account.complete();

  });
  // Namespaces deliberately bind at page start. The pending student's existing device data survives approval.
  await page.reload();
  await page.waitForFunction(()=>window.FakultetiLocalAccounts?.current());
  await page.evaluate(async()=>{
    window.FakultetiLocalAccounts.storage.setItem('phase1-preservation','existing-data');
    await new Promise((resolve,reject)=>{
      const open=indexedDB.open(window.FakultetiLocalAccounts.databaseName('phase1-notes'),1);
      open.onupgradeneeded=()=>open.result.createObjectStore('notes');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{const tx=open.result.transaction('notes','readwrite');tx.objectStore('notes').put('my existing note','note');tx.oncomplete=()=>{open.result.close();resolve();};};
    });
  });
  const account=await db.prepare('SELECT id,approval_id,profile FROM cloud_accounts WHERE email=?').bind('phase1@example.test').first();
  assert.ok(account);
  const profile={...JSON.parse(account.profile),faculty:'filozofik',branch:'psikologji',year:'1',semester:'1'};
  await db.prepare('UPDATE cloud_accounts SET profile=?,profile_version=profile_version+1 WHERE id=?').bind(JSON.stringify(profile),account.id).run();
  await db.prepare("UPDATE approval_requests SET status='approved',permissions=?,version=version+1 WHERE id=?").bind(JSON.stringify(SECTIONS),account.approval_id).run();
  await page.reload();
  const nav=page.locator('nav.mobile-nav');
  await nav.waitFor({timeout:25000});
  const routeTimes={};
  for(const [label,selector] of Object.entries({'Lëndët':'.courses-page','Provimet':'.exams-minimal','Orari':'.schedule-page','Profili':'.profile-native','Kreu':'.home-dashboard'})) {
    const start=performance.now();
    await nav.getByText(label,{exact:true}).click({timeout:5000});
    await page.locator('main '+selector).first().waitFor({timeout:6000});
    if(label==='Profili'){
      const profile=page.locator('.profile-native--overview');
      assert.equal(await profile.evaluate(element=>getComputedStyle(element).paddingTop),'8px');
      assert.equal(await profile.evaluate(element=>element.scrollWidth<=element.clientWidth),true);
    }
    routeTimes[label]=Math.round(performance.now()-start);
  }
  console.log('Signed-in local navigation including browser automation (ms)',JSON.stringify(routeTimes));
  assert.ok(loaded.some(x=>x.includes('web-academy.min.js')));
  const saved=await page.evaluate(()=>window.FakultetiLocalAccounts.storage.getItem('phase1-preservation'));
  assert.equal(saved,'existing-data');
  assert.equal(await page.evaluate(()=>new Promise(resolve=>{
    const open=indexedDB.open(window.FakultetiLocalAccounts.databaseName('phase1-notes'));
    open.onsuccess=()=>{const r=open.result.transaction('notes').objectStore('notes').get('note');r.onsuccess=()=>{open.result.close();resolve(r.result);};};
  })), 'my existing note');
  const background=await page.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage);
  assert.match(background,/radial-gradient/);
  const pageTouch=await context.newCDPSession(page);
  const main=page.locator('main.app-main');
  await pageTouch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:350,y:410}]});
  await pageTouch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:310,y:410}]});
  await pageTouch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:65,y:410}]});
  assert.equal(await main.evaluate(element=>getComputedStyle(element).transform),'none');
  await pageTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.locator('main.app-main[data-view="week"]').waitFor({timeout:3000});
  assert.equal(await page.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage),background);
  assert.equal(await page.locator('.page-swipe-outgoing').count(),0);
  assert.equal(await main.evaluate(element=>getComputedStyle(element).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await page.locator('.schedule-page').evaluate(element=>getComputedStyle(element).backgroundColor),'rgba(0, 0, 0, 0)');
  assert.equal(await main.getAttribute('data-page-motion'),null);
  await pageTouch.detach();
  await nav.getByText('Kreu',{exact:true}).click();
  const storyRail=page.locator('.home-videos-minimal');
  for(const [title,logo] of [['Bursa e provës','mash'],['Konvikti i provës','qs'],['Praktika e provës','kgu']]){
    const circle=storyRail.getByRole('button',{name:title,exact:true});
    await circle.waitFor();
    assert.equal(await circle.locator('img').getAttribute('src'),'./assets/story-logo-'+logo+'.webp');
  }
  await page.locator('.app-notification-bell').click();
  const notices=page.locator('#notification-center');
  await notices.waitFor({timeout:5000});
  const noticeFrame=await notices.evaluate(panel=>{
    const {left,right}=panel.getBoundingClientRect();
    return {left,gutter:innerWidth-right,radius:getComputedStyle(panel).borderTopLeftRadius};
  });
  assert.ok(noticeFrame.left>=8 && Math.abs(noticeFrame.left-noticeFrame.gutter)<2);
  assert.equal(noticeFrame.radius,'18px');
  for(const title of ['Bursa e provës','Konvikti i provës','Praktika e provës']){
    await notices.getByText(title,{exact:true}).waitFor();
  }
  await notices.getByText('Bursa e provës',{exact:true}).click();
  await page.locator('#course-video-scroll-feed .story-slide[aria-hidden="false"]').getByRole('link',{name:'Lexo njoftimin zyrtar ↗'}).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#course-video-scroll-feed').waitFor({state:'detached'});
  await storyRail.locator('button').filter({hasText:'Story prove 0'}).first().tap();
  const storyDeck=page.locator('#course-video-scroll-feed');
  const activeStory=storyDeck.locator('.story-slide[aria-hidden="false"]');
  await activeStory.getByRole('heading',{name:'Story prove 0',exact:true}).waitFor();
  assert.match(await page.locator('.story-status-identity img').getAttribute('src'), /story-logo-superpuna/);
  const picture=await activeStory.locator('.up-story-image').boundingBox();
  assert.ok(picture);
  const y=Math.round(picture.y+picture.height/2);
  const nextX=Math.round(picture.x+picture.width*0.8);
  const previousX=Math.round(picture.x+picture.width*0.2);
  const start=performance.now();
  for(let index=1;index<=6;index++) {
    await page.touchscreen.tap(nextX,y);
    await activeStory.getByRole('heading',{name:'Story prove '+index,exact:true}).waitFor({timeout:1000});
  }
  console.log('Six consecutive story taps (ms)',Math.round(performance.now()-start));
  assert.equal(await storyDeck.getAttribute('data-settling'),null);
  assert.ok(Number(await storyDeck.getAttribute('data-story-count'))>=40);
  assert.ok(await storyDeck.locator('.story-slide').count()<=5);
  await page.touchscreen.tap(previousX,y);
  await activeStory.getByRole('heading',{name:'Story prove 5',exact:true}).waitFor();
  const touch=await context.newCDPSession(page);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:nextX,y}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:nextX-20,y}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:previousX,y}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await activeStory.getByRole('heading',{name:'Story prove 6',exact:true}).waitFor({timeout:1000});
  // A new touch right after a swipe still works even when Chromium suppresses click synthesis.
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:nextX,y}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await activeStory.getByRole('heading',{name:'Story prove 7',exact:true}).waitFor({timeout:1000});
  const copy=await activeStory.locator('[data-story-scroll]').boundingBox();
  assert.ok(copy);
  const copyY=Math.round(copy.y+copy.height/2);
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:previousX,y:copyY}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:previousX+20,y:copyY}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:nextX,y:copyY}]});
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await activeStory.getByRole('heading',{name:'Story prove 6',exact:true}).waitFor({timeout:1000});
  await touch.detach();
  const progress=page.locator('.story-status-progress > span');
  await page.mouse.move(nextX,y);
  await page.mouse.down();
  await page.locator('.course-video-stories[data-holding="true"]').waitFor();
  assert.equal(await progress.evaluate(el=>getComputedStyle(el).animationPlayState),'paused');
  await page.mouse.up();
  await progress.evaluate(el=>el.getAnimations()[0].finish());
  await activeStory.getByRole('heading',{name:'Story prove 7',exact:true}).waitFor({timeout:1500});
  const storyText=await activeStory.getByRole('heading',{name:'Story prove 7',exact:true}).boundingBox();
  assert.ok(storyText);
  await page.touchscreen.tap(storyText.x+storyText.width*.75,storyText.y+storyText.height/2);
  await activeStory.getByRole('heading',{name:'Story prove 8',exact:true}).waitFor({timeout:1500});
  await page.touchscreen.tap(storyText.x+storyText.width*.12,storyText.y+storyText.height/2);
  await activeStory.getByRole('heading',{name:'Story prove 7',exact:true}).waitFor({timeout:1500});
  assert.equal(await activeStory.getByRole('heading',{name:'Story prove 7',exact:true}).evaluate(heading=>
    !heading.dispatchEvent(new Event('copy',{bubbles:true,cancelable:true})) &&
    !heading.dispatchEvent(new Event('contextmenu',{bubbles:true,cancelable:true}))),true);
  const scrollingText=activeStory.locator('[data-story-scroll]');
  const bounds=await scrollingText.boundingBox();
  assert.ok(bounds);
  const scrollingTouch=await context.newCDPSession(page);
  const scrollX=Math.round(bounds.x+bounds.width*.65);
  const scrollY=Math.round(bounds.y+bounds.height*.75);
  await scrollingTouch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:scrollX,y:scrollY}]});
  await scrollingTouch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:scrollX,y:scrollY-20}]});
  await scrollingTouch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:scrollX,y:scrollY-95}]});
  await scrollingTouch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await scrollingTouch.detach();
  await page.waitForFunction(()=>document.querySelector('.story-slide[aria-hidden="false"] [data-story-scroll]')?.scrollTop>0);
  assert.equal(await activeStory.getByRole('heading',{name:'Story prove 7',exact:true}).count(),1);
  await page.keyboard.press('Escape');
  await storyDeck.waitFor({state:'detached'});
  assert.equal(await storyRail.getByLabel('Sektori i punës').count(),0);
  const profileScreen=page.locator('.profile-native');
  const sector=profileScreen.getByLabel('Sektori i punës');
  const home=()=>nav.getByText('Kreu',{exact:true}).click();
  const openStorySettings=async()=>{
    await nav.getByText('Profili',{exact:true}).click();
    await profileScreen.getByRole('button',{name:'Cilësimet e story-ve',exact:true}).click();
    await sector.waitFor();
  };
  await openStorySettings();
  await profileScreen.getByRole('button',{name:'Lejo njoftimet në telefon'}).waitFor();
  assert.equal(await profileScreen.filter({has:page.locator('.profile-story-settings')}).evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await sector.selectOption('computing');
  await home();
  await storyRail.getByRole('button',{name:'Konvikti i provës',exact:true}).waitFor();
  const storyTrack=storyRail.locator('.overflow-x-auto').first();
  await storyTrack.evaluate(track=>{track.scrollLeft=track.scrollWidth;});
  await storyRail.getByRole('button',{name:'Story prove 0',exact:true}).waitFor();
  assert.equal(await storyRail.getByRole('button',{name:'Story prove 12',exact:true}).count(),0);
  await storyRail.getByRole('button',{name:'Story prove 0',exact:true}).tap();
  await storyDeck.waitFor();
  const count=Number(await storyDeck.getAttribute('data-story-count'));
  assert.ok(count>8,'official and educational stories stay in the queue');
  await page.keyboard.press('Escape');
  await storyDeck.waitFor({state:'detached'});
  await page.reload();
  await openStorySettings();
  assert.equal(await sector.inputValue(),'computing');
  await sector.selectOption('psychology');
  await home();
  await storyRail.getByRole('button',{name:'Konvikti i provës',exact:true}).waitFor();
  assert.equal(await storyRail.getByRole('button',{name:'Story prove 0',exact:true}).count(),0);
  await openStorySettings();
  await sector.selectOption('all');

  const sourceToggle=(name,label)=>profileScreen.getByRole('checkbox',{name:name+' · '+label,exact:true});
  assert.equal(await sourceToggle('KosovaJob','Njoftimet').count(),0,'KosovaJob selection retains verified administrator access');
  assert.equal(await sourceToggle('Superpuna','Njoftimet').isChecked(),false);
  await sourceToggle('MAShTI','Njoftimet').uncheck();
  await sourceToggle('Qendra e Studentëve','Story-t').uncheck();
  await sourceToggle('Superpuna','Njoftimet').check();
  await page.evaluate(()=>{
    window.__testStoryPhoneMessages=[];
    window.fakultetiAndroid={scheduledRemindersSupported:true,send(message){
      window.__testStoryPhoneMessages.push(message);
      if(message==='reminders-permission') window.dispatchEvent(new CustomEvent('fakulteti:reminders-permission',{detail:{granted:true,exact:true}}));
    }};
  });
  await profileScreen.getByRole('button',{name:'Lejo njoftimet në telefon'}).click();
  await profileScreen.getByText('Njoftimet janë lejuar.',{exact:true}).waitFor();
  await page.waitForFunction(()=>{
    const payload=window.__testStoryPhoneMessages.filter(message=>message.startsWith('reminders-state:')).at(-1);
    if(!payload)return false;
    const jobs=JSON.parse(payload.slice(16)).jobs;
    return jobs.some(job=>job.title==='Konvikti i provës'&&job.id.startsWith('reminder:official:'))
      && !jobs.some(job=>job.title==='Bursa e provës');
  });
  await page.evaluate(()=>{delete window.fakultetiAndroid;delete window.__testStoryPhoneMessages;});
  await home();
  await page.locator('.app-notification-bell').click();
  await notices.getByText('Konvikti i provës',{exact:true}).waitFor();
  assert.equal(await storyRail.getByRole('button',{name:'Konvikti i provës',exact:true}).count(),0);
  assert.equal(await notices.getByText('Bursa e provës',{exact:true}).count(),0);
  assert.equal(await notices.getByText('Story prove 0',{exact:true}).count(),0,'subscriptions do not notify historical jobs');
  await notices.getByText('Konvikti i provës',{exact:true}).click();
  const officialTime=activeStory.locator('.up-story-deadline time');
  assert.equal(await officialTime.getAttribute('datetime'),officialDeadline);
  assert.equal(await officialTime.textContent(),new Intl.DateTimeFormat('sq',{timeZone:'Europe/Belgrade',dateStyle:'long'}).format(new Date(officialDeadline)));
  await page.keyboard.press('Escape');
  await storyDeck.waitFor({state:'detached'});
  await storyTrack.evaluate(track=>{track.scrollLeft=track.scrollWidth;});
  await storyRail.getByRole('button',{name:'Bursa e provës',exact:true}).waitFor();
  await openStorySettings();
  await sourceToggle('Superpuna','Story-t').uncheck();
  await home();
  includeNewSuperpunaJob=true;
  await page.reload();
  await storyRail.waitFor();
  await page.locator('.app-notification-bell').click();
  await notices.getByText('Shpallje e re nga Superpuna',{exact:true}).waitFor();
  assert.equal(await storyRail.getByRole('button',{name:'Shpallje e re nga Superpuna',exact:true}).count(),0);
  await notices.getByText('Shpallje e re nga Superpuna',{exact:true}).click();
  await activeStory.getByRole('heading',{name:'Shpallje e re nga Superpuna',exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await storyDeck.waitFor({state:'detached'});

  const tasks=page.locator('#today-activities');
  await tasks.getByRole('button',{name:'Shto detyrë',exact:true}).click();
  const taskTitle='Detyrë e provës pa mesazh suksesi';
  await tasks.getByRole('textbox',{name:'Emri i detyrës'}).fill(taskTitle);
  await tasks.getByRole('button',{name:'Shto',exact:true}).click();
  await tasks.getByRole('button',{name:'Shiko të gjitha',exact:true}).click();
  await tasks.getByText(taskTitle,{exact:true}).waitFor();
  assert.equal(await page.getByText(/u shtua|u regjistrua me sukses/i).count(),0);
  await tasks.getByRole('button',{name:'Ndrysho detyrat',exact:true}).click();
  await tasks.getByLabel('Veprimet për: '+taskTitle,{exact:true}).click();
  await tasks.getByRole('button',{name:'Fshij',exact:true}).click();
  const removal=page.getByRole('dialog',{name:/heqësh aktivitetin|largojmë aktivitetin/i});
  await removal.getByRole('button',{name:/^(Hiqe|Largoje)$/}).click();
  await tasks.getByText(taskTitle,{exact:true}).waitFor({state:'detached'});
  assert.equal(await page.getByText(/Detyra u largua|u fshi me sukses/i).count(),0);
  assert.equal(await page.getByText('Shto çfarë do të bësh sot.',{exact:true}).count(),0);
  await page.setViewportSize({width:844,height:390});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.addScriptTag({url:url+'src/features/story-rail.js'});
  await page.evaluate(()=>{
    const host=document.createElement('div');
    host.id='rail-fixture';
    document.body.replaceChildren(host);
    const items=Array.from({length:400},(_,id)=>({id,externalStory:id%2===0}));
    ReactDOM.createRoot(host).render(React.createElement(StoryRail,{
      items,className:'rail',style:{display:'flex',gap:14,width:'100%',overflowX:'auto'},
      renderItem:item=>React.createElement('button',{key:item.id,type:'button',style:{flex:'0 0 '+(item.externalStory?68:84)+'px'},
        onClick:()=>host.dataset.last=String(item.id)},String(item.id))
    }));
  });
  const rail=page.locator('#rail-fixture .rail');
  await rail.getByRole('button',{name:'0',exact:true}).waitFor();
  assert.ok(await rail.locator('button').count()<40);
  await rail.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
  await rail.getByRole('button',{name:'399',exact:true}).click();
  assert.equal(await page.locator('#rail-fixture').getAttribute('data-last'),'399');
  await page.setViewportSize({width:320,height:600});
  await rail.evaluate(el=>{el.scrollLeft=0;});
  await rail.getByRole('button',{name:'0',exact:true}).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#rail-fixture').getAttribute('data-last'),'0');
  assert.ok(await rail.locator('button').count()<40);
  await context.close();
  const fresh=await browser.newContext();
  const desktop=await fresh.newPage();
  desktop.on('pageerror',e=>errors.push(e.message));
  await desktop.goto(url+'fakulteti-online.html?source=homescreen');
  await desktop.getByRole('heading',{name:'Kthehu në telefon'}).waitFor();
  const pwa=await desktop.evaluate(async()=>{const r=await navigator.serviceWorker.register('./sw.js',{scope:'./'});await navigator.serviceWorker.ready;return r.scope;});
  assert.equal(pwa,url);
  await desktop.reload();
  await desktop.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await desktop.evaluate(async()=>{await fetch('./assets/not-an-api-fixture?q=private',{cache:'no-store'});});
  assert.deepEqual(await desktop.evaluate(async()=>{const names=await caches.keys();const keys=(await Promise.all(names.map(async n=>(await(await caches.open(n)).keys()).map(r=>r.url)))).flat();return keys.filter(u=>!/\/assets\/web-[\w-]+\.min\.(css|js)\?v=[0-9a-f]+$/.test(u));}),[]);
  const publicAsset = await desktop.locator('script[src*="web-entry.min.js"]').getAttribute('src');
  const onlineBytes = await desktop.evaluate(async file=>{
    const response=await fetch(file);
    const data=await response.arrayBuffer();
    const hit=await caches.match(new URL(file,document.baseURI));
    if (!hit || !response.ok) throw new Error('Public build missing from scoped cache');
    return data.byteLength;
  },publicAsset);
  await fresh.setOffline(true);
  const offlineBytes=await desktop.evaluate(async file=>(await (await fetch(file)).arrayBuffer()).byteLength,publicAsset);
  assert.equal(offlineBytes,onlineBytes);
  assert.ok(onlineBytes>0);
  const offline=await desktop.reload();
  assert.equal(offline.status(),503);await desktop.getByRole('heading',{name:'Lidhu me internetin'}).waitFor();
  await fresh.setOffline(false);
  await desktop.goto(pathToFileURL(path.resolve('fakulteti-online.html')).href);
  await desktop.getByRole('heading',{name:'Kthehu në telefon'}).waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
  console.log('PASS Pages root + HTML alias + local file, mobile sign-in and approved navigation, rotation, storage continuity, CSP, scoped SW and offline fallback');
} finally {await browser.close();server.closeAllConnections();server.close();}
