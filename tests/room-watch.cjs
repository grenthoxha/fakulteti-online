const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const h=(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(x=>x!=null&&x!==false)});
const nodes=t=>t&&typeof t==='object'?[t,...t.children.flatMap(nodes)]:[],text=t=>t&&typeof t==='object'?t.children.map(text).join(''):String(t??'');
class Event{constructor(type,o={}){this.type=type;this.detail=o.detail;}}
function fixture(native=false){
 let isAdmin=true,account='owner',cursor=0;const stored=new Map(),listeners=new Map(),commands=[],states=[],cleanups=[],intervals=[];
 const root={navigator:{serviceWorker:{addEventListener(k,f){listeners.set('sw:'+k,new Set([f]));},removeEventListener(){}}},location:{search:'',pathname:'/'},Notification:{permission:'granted'},
  FakultetiApprovals:{isAdmin:()=>isAdmin},FakultetiLocalAccounts:{current:()=>({id:account}),databaseName:k=>k+'-'+account,storage:{getItem:k=>stored.get(account+':'+k)||null,setItem:(k,v)=>stored.set(account+':'+k,v)}},
  React:{createElement:h,useMemo:f=>f(),useState(init){const i=cursor++;if(!(i in states))states[i]=typeof init==='function'?init():init;return [states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useEffect(f){const i=cursor++;if(!(i in states)){states[i]=true;cleanups.push(f());}}},
  addEventListener(k,f){if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f);},removeEventListener(k,f){listeners.get(k)?.delete(f);},dispatchEvent(e){for(const f of listeners.get(e.type)||[])f(e);}};
 if(native)root.fakultetiAndroid={roomWatchSupported:true,send:s=>commands.push(s)};
 const c=vm.createContext({window:root,Intl,Date,Event,CustomEvent:Event,URLSearchParams,console,setInterval:f=>(intervals.push(f),intervals.length),clearInterval(){},setTimeout:f=>f()});
 vm.runInContext(fs.readFileSync('assets/android-widgets.js','utf8'),c);vm.runInContext(fs.readFileSync('assets/room-watch.js','utf8'),c);
 return {root,api:root.FakultetiRoomWatch,c,commands,stored,intervals,role:v=>isAdmin=v,account:v=>account=v,render(){cursor=0;return root.FakultetiRoomWatch.Settings({data});},mount(){cursor=0;states.length=0;root.FakultetiRoomWatchBridge();},close(){cleanups.forEach(f=>f?.());},sw(o){for(const f of listeners.get('sw:message')||[])f({data:o});}};
}
const now=Date.parse('2026-12-02T06:00:00Z'),data={days:['Mon','Tue','Wed','Thu','Fri'],times:['10:00','11:00','12:00'],rooms:[{n:'Salla 02',e:[{d:2,s:0,e:1,t:'Hyrje në psikologji',p:'Prof. Dr. Arta Gashi',g:'Psikologji-1BA'}]},{n:'Salla 03',e:[{d:2,s:1,e:2,t:'Sociologji',p:'Bujar Berisha',g:'Sociologji-1MA'}]}]};
const events=(d,r,day,date)=>(r.e||[]).filter(e=>e.d===day);
const f=fixture(),p={enabled:true,courses:['Hyrje në psikologji'],professors:[],minutes:15};
const plan=(prefs=p,d=data,get=events)=>f.api.plan(d,prefs,get,now);
let jobs=plan();ok(jobs.length===2,'selected course follows both Wednesdays');ok(jobs[0].at===Date.parse('2026-12-02T08:45:00Z'),'15 minutes before local 10am');ok(jobs[0].detail.includes('Salla 02')&&jobs[0].detail.includes('Arta Gashi')&&jobs[0].target==='freerooms','notice identifies room and professor');
ok(plan({...p,enabled:false}).length===0,'explicit opt-out');ok(plan({...p,courses:['Hyrje']}).length===0,'exact course match avoids unrelated substring');ok(plan({...p,courses:[],professors:['Arta Gashi']}).length===2,'professor honorifics normalized');
ok(plan({...p,courses:[],professors:['Arta']}).length===0,'professor exact identity');ok(plan({...p,courses:['Sociologji'],professors:['Arta Gashi']}).length===4,'OR includes either selection');ok(plan({...p,courses:['Sociologji'],professors:['Arta Gashi'],match:'both'}).length===0,'AND requires same lecture');
ok(plan({...p,professors:['Arta Gashi'],match:'both'}).length===2,'specific professor and course pair');ok(plan({...p,match:'both'}).length===0,'incomplete pair produces no alerts');ok(plan({...p,minutes:0})[0].at===Date.parse('2026-12-02T09:00:00Z'),'at class start supported');
const duplicated=JSON.parse(JSON.stringify(data));duplicated.rooms[0].e.push({...duplicated.rooms[0].e[0],g:'Psikologji-2BA'});ok(plan(p,duplicated).length===2,'shared group lecture deduplicated');
const dated=(d,r,day,date)=>[...events(d,r,day,date),...(date==='2026-12-03'&&r.n==='Salla 03'?[{d:3,s:1,e:2,t:p.courses[0],p:'Arta Gashi'}]:[])];ok(plan(p,data,dated).length===3,'dated replacements included');
const changed=JSON.parse(JSON.stringify(data));changed.rooms[0].e[0].s=1;ok(plan(p,changed)[0].id!==jobs[0].id&&plan(p,changed)[0].at>jobs[0].at,'rescheduling changes event id/time');changed.rooms[0].e=[];ok(plan(p,changed).length===0,'removed lecture produces no pending alert');
const co=JSON.parse(JSON.stringify(data));co.rooms[0].e[0].p='Arta Gashi dhe Prof. Besa Rama';ok(plan({...p,courses:[],professors:['Besa Rama']},co).length===2,'co-taught classes match either teacher');
const choices=f.api.choices(data,dated);ok(choices.courses.length===2&&choices.professors.length===2,'choices derived from room timetable');
f.role(false);ok(plan().length===0,'ordinary room privilege does not authorize alerts');ok(f.render()===null,'admin configuration hidden');assert.throws(()=>f.api.save(p),/ADMIN_REQUIRED/);checks++;
for(const name of ['Bujar','Agron','Grent','president']){f.account(name);ok(f.render()===null,'name or president title cannot grant admin access');}
f.role(true);f.account('owner');f.api.save(p);ok(f.api.read().courses[0]===p.courses[0],'owner preference saved');f.account('second');ok(!f.api.read().enabled,'settings isolated by account');f.account('owner');
let tree=f.render();ok(text(tree).includes('Njoftimet e orarit'),'compact configuration');nodes(tree).find(n=>n.type==='input'&&n.props.type==='search').props.onChange({target:{value:'zzzz'}});tree=f.render();ok(text(tree).includes('Nuk u gjetën'),'search stays within selector');
nodes(tree).find(n=>n.type==='input'&&n.props.type==='search').props.onChange({target:{value:''}});tree=f.render();const box=nodes(tree).find(n=>n.type==='label'&&text(n)==='Sociologji').children[0];box.props.onChange();ok(f.api.read().courses.includes('Sociologji'),'checkbox adds selected course');
const native=fixture(true);native.stored.set('owner:u_admin_alerts_v1',JSON.stringify({grant:{deviceId:'a'.repeat(64)}}));native.api.save(p);native.root.FakultetiRoomWatchSource={getData:()=>data,getEvents:events,subscribe:()=>()=>{},ensureWeek:()=>({ok:true})};native.mount();ok(native.commands.some(s=>s.startsWith('room-watch-state:'))&&native.commands.includes('room-watch-ready'),'native independent feed ready after sync');ok(!native.commands.some(s=>s.startsWith('reminders-state:')),'personal reminder queue untouched');native.close();ok(native.commands.includes('room-watch-clear'),'unmount clears private queue');
const html=require('../scripts/app-source.cjs')();ok(html.includes("kind==='roomwatch'?'freerooms'"),'notification routes to free rooms');ok(html.includes('FakultetiRoomWatch.Settings, { data }'),'selector is mounted inside free rooms');
(async()=>{
 const workerEvents={},messages=[],opened=[];let pending,live=true;
 const worker={registration:{scope:'https://example.test/app/'},addEventListener:(k,f)=>workerEvents[k]=f,clients:{matchAll:async()=>live?[{url:'https://example.test/app/',focus:async()=>{},postMessage:v=>messages.push(v)}]:[],openWindow:async url=>opened.push(url)}};
 vm.runInNewContext(fs.readFileSync('sw.js','utf8'),{self:worker,importScripts(){worker.FakultetiStatic={urls:[],version:"test"};},URL});
 const click=data=>{pending=null;workerEvents.notificationclick({notification:{data,close(){}},waitUntil:p=>pending=p});return pending;};
 await click({kind:'roomwatch',id:'reminder:roomwatch:one',scope:'notifications-owner'});ok(messages[0].type==='fakulteti-roomwatch-open'&&messages[0].scope==='notifications-owner','SW preserves private room-watch tap');
 live=false;await click({kind:'roomwatch',id:'reminder:roomwatch:one',scope:'notifications-owner'});ok(new URL(opened[0]).searchParams.get('roomwatchScope')==='notifications-owner','cold tap preserves owner scope');
 const browser=fixture(),taps=[];browser.root.FakultetiRoomWatchSource={getData:()=>data,getEvents:events,subscribe:()=>()=>{}};browser.root.addEventListener('fakulteti:notification-open',e=>taps.push(e.detail));browser.mount();
 browser.sw({type:'fakulteti-roomwatch-open',id:'reminder:roomwatch:one',scope:'notifications-other'});ok(taps.length===0,'wrong account notification cannot navigate');
 browser.sw({type:'fakulteti-roomwatch-open',id:'reminder:roomwatch:one',scope:'notifications-owner'});ok(taps.length===1,'owner tap navigates');browser.role(false);browser.sw({type:'fakulteti-roomwatch-open',id:'reminder:roomwatch:one',scope:'notifications-owner'});ok(taps.length===1,'lost admin role rejects old taps');browser.close();
 const delivery=fixture();let resolve,shown=0;delivery.root.navigator.serviceWorker.getRegistration=()=>new Promise(r=>resolve=r);vm.runInContext(fs.readFileSync('assets/notifications.js','utf8'),delivery.c);
 const before=delivery.root.FakultetiNotifications.show({id:'reminder:roomwatch:one',target:'freerooms',title:'Lecture'},'notifications-owner','owner');delivery.role(false);resolve({showNotification:async()=>shown++});ok(await before===false&&shown===0,'role revocation during an async delivery blocks it');
 delivery.role(true);const switched=delivery.root.FakultetiNotifications.show({id:'reminder:roomwatch:one',target:'freerooms',title:'Lecture'},'notifications-owner','owner');delivery.account('other');resolve({showNotification:async()=>shown++});ok(await switched===false&&shown===0,'account switch during async delivery blocks it');
 console.log('PASS:',checks,'room watch planner, admin access, settings, timetable, bridge and notification tap checks');
})().catch(e=>{console.error(e);process.exitCode=1;});
