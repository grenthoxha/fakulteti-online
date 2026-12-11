const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('assets/account-alerts.js','utf8');let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const h=(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(v=>v!=null&&v!==false)});
const nodes=t=>t&&typeof t==='object'?[t,...t.children.flatMap(nodes)]:[];
const text=t=>t&&typeof t==='object'?t.children.map(text).join(''):String(t??'');
class Event{constructor(type,o={}){this.type=type;this.detail=o.detail;this.data=o.data;}}
function fixture(kind='native'){
 const listeners=new Map(),map=new Map(),commands=[],shown=[],states=[],cleanups=[];let cursor=0,p=null,id='user',email='arta@example.test',enrolls=0,revokes=0,refreshes=0,registers=0,pending,fail=false;
 const service={getRegistration:async()=>({showNotification:async(...args)=>shown.push(args)}),register:async()=>{registers++;},addEventListener(k,f){listeners.set('sw:'+k,new Set([f]));}};
 function Notification(){}Notification.permission='default';Notification.requestPermission=async()=>Notification.permission='granted';
 const root={navigator:{serviceWorker:service},Notification,React:{createElement:h,useState(initial){const i=cursor++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],v=>states[i]=typeof v==='function'?v(states[i]):v];},useEffect(effect){const i=cursor++;if(!(i in states)){states[i]=true;cleanups.push(effect());}}},
  addEventListener(k,f){if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f);},removeEventListener(k,f){listeners.get(k)?.delete(f);},dispatchEvent(e){for(const f of listeners.get(e.type)||[])f(e);},
  FakultetiLocalAccounts:{current:()=>id?{id,email}:null,storage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,String(v))}},FakultetiApprovals:{get policy(){return p;},accountAlertsEnroll:async()=>{enrolls++;if(fail)throw Error('offline');if(pending)return pending;return {token:'b'.repeat(64),deviceId:'a'.repeat(64),expires:Date.now()+30*86400000,baseline:{status:p.status,ready:p.status==='approved',version:1}};},accountAlertsRevoke:async()=>{revokes++;},check:async()=>{refreshes++;}}};
 if(kind!=='browser')root.fakultetiAndroid={accountAlertsSupported:kind==='native',send:c=>commands.push(c)};
 const context=vm.createContext({window:root,Event,CustomEvent:Event,console});vm.runInContext(source,context);
 return {root,map,commands,shown,api:root.FakultetiAccountAlerts,setPolicy(status){p=status?{id:'a'.repeat(64),status,email,role:'student'}:null;},setAccount(v){id=v;email=v+'@example.test';},setPending:v=>pending=v,setFail:v=>fail=v,
  emit:(k,detail)=>root.dispatchEvent(new Event(k,{detail})),sw:scope=>{for(const f of listeners.get('sw:message')||[])f({data:{type:'fakulteti-account-open',scope}});},
  render(compact=false){cursor=0;return root.FakultetiAccountAlertsSettings({compact});},get enrolls(){return enrolls;},get revokes(){return revokes;},get refreshes(){return refreshes;},get registers(){return registers;},close(){cleanups.forEach(f=>f?.());}};
}
async function settle(){for(let i=0;i<18;i++)await Promise.resolve();}
(async()=>{
 const f=fixture();f.emit('fakulteti:android-ready');await settle();ok(f.commands.length===0,'cold notification tap waits for authentication');
 f.setPolicy('pending');f.emit('fakulteti:approval');await settle();ok(f.enrolls===1&&f.commands.some(s=>s.startsWith('account-alerts-sync:')),'pending ordinary student enrolls without admin privileges');
 let tree=f.render(true);ok(text(tree)==='Më njofto kur të aprovohem'&&!f.commands.includes('account-alerts-permission'),'the waiting screen offers a voluntary inline action without requesting permission');
 await nodes(tree).find(n=>n.type==='button').props.onClick();ok(f.commands.includes('account-alerts-permission'),'an explicit tap requests Android permission');
 f.emit('fakulteti:account-alerts-state',{registered:true,permission:true,enabled:true,deviceId:'a'.repeat(64)});ok(f.render(true)===null,'the compact action is hidden after successful setup');
 f.emit('fakulteti:account-alerts-open','wrong');ok(f.refreshes===0,'another device notification is ignored');f.emit('fakulteti:account-alerts-open','a'.repeat(64));await settle();ok(f.refreshes===1,'own approval notification refreshes the actual account');
 f.setPolicy('approved');f.emit('fakulteti:approval');await settle();ok(f.enrolls===1,'approval reuses the scoped credential instead of resetting the notification baseline');
 await f.api.disable();ok(f.revokes===1&&f.commands.at(-1)==='account-alerts-clear','personal opt-out revokes only personal account alerts');
 const count=f.enrolls;f.emit('fakulteti:approval');await settle();ok(f.enrolls===count,'profile refresh respects opt-out');
 await f.api.enable();ok(f.enrolls===count+1,'explicit enable renews registration');f.emit('fakulteti:cloud-signout');await settle();ok(!JSON.parse(f.map.get('u_account_alerts_v1')).grant&&f.revokes===2,'logout clears the credential and native job');f.close();
 const settings=fixture();settings.setPolicy('approved');tree=settings.render();ok(text(tree).includes('Përditësimet e llogarisë')&&nodes(tree).some(n=>n.type==='button'&&text(n)==='Lejo njoftimet'),'approved accounts can still allow account alerts in settings');settings.close();
 const slow=fixture();slow.setPolicy('pending');let finishEnrollment;slow.setPending(new Promise(resolve=>{finishEnrollment=resolve;}));
 const enabling=slow.api.enable();ok(slow.commands.includes('account-alerts-permission'),'an explicit Android permission request does not wait for network enrollment');finishEnrollment({deviceId:'a'.repeat(64),token:'b'.repeat(64),expires:Date.now()+86400000,baseline:{status:'pending',ready:false,version:1}});await enabling;slow.close();
 const old=fixture('old');old.setPolicy('approved');tree=old.render();ok(nodes(tree).some(n=>n.type==='a'&&n.props.href.includes('v1.0.13')),'older APK has the correct upgrade path in settings');old.close();
 const offline=fixture();offline.setPolicy('pending');offline.setFail(true);await offline.api.sync();ok(offline.api.snapshot().error&&!offline.api.snapshot().enabled,'failure is not reported as enabled');offline.close();
 const race=fixture();race.setPolicy('pending');let resolve;race.setPending(new Promise(r=>resolve=r));const inFlight=race.api.sync();race.setAccount('other');resolve({deviceId:'a'.repeat(64),token:'b'.repeat(64),expires:Date.now()+86400000,baseline:{status:'pending',ready:false,version:1}});await inFlight;ok(!race.commands.some(s=>s.startsWith('account-alerts-sync:')),'late enrollment cannot attach to another account');race.close();
 const web=fixture('browser');web.setPolicy('pending');web.emit('fakulteti:approval');await settle();ok(web.enrolls===0&&web.shown.length===0,'browser does not pretend to have native background polling');web.map.set('u_notification_settings_v1','{"enabled":false}');await web.api.enable();ok(web.registers===1&&web.map.get('u_notification_settings_v1')==='{"enabled":false}','permission grant preserves explicit study-reminder opt-out');
 web.map.set('u_branch','psikologji');web.map.set('u_year','1');web.setPolicy('approved');web.emit('fakulteti:profile');web.emit('fakulteti:approval');await settle();ok(web.shown.length===1&&web.shown[0][0]==='Llogaria jote është gati','profile plus approval events produce one real account notification');
 ok(web.shown[0][1].data.kind==='account'&&web.shown[0][1].data.scope==='notifications-user','browser notice is tied to the active account');web.sw('notifications-other');ok(web.refreshes===0,'another browser account cannot consume the tap');web.sw('notifications-user');ok(web.refreshes===1,'own browser notification refreshes approval');web.close();
 const sw=fs.readFileSync('sw.js','utf8'),handlers={},messages=[],opened=[];let work;
 const service={registration:{scope:'https://example.test/app/'},addEventListener:(k,f)=>handlers[k]=f,clients:{matchAll:async()=>[{url:'https://example.test/other/',focus:async()=>{throw Error('wrong app');}},{url:'https://example.test/app/',focus:async()=>{},postMessage:m=>messages.push(m)}],openWindow:async u=>opened.push(u)}};
 vm.runInNewContext(sw,{self:service,importScripts(){service.FakultetiStatic={urls:[],version:"test"};},URL,fetch:async()=>{},Response});handlers.notificationclick({notification:{close(){},data:{kind:'account',scope:'notifications-user'}},waitUntil:p=>work=p});await work;ok(messages[0].type==='fakulteti-account-open','service worker preserves account-specific notification routing');
 service.clients.matchAll=async()=>[];handlers.notificationclick({notification:{close(){},data:{kind:'account',scope:'notifications-user'}},waitUntil:p=>work=p});await work;ok(opened[0]==='https://example.test/app/','cold browser tap opens only the public app URL');
 const html=require('../scripts/app-source.cjs')(),defaults=html.match(/const POMO_DEFAULTS = [^;]+;/)[0];
 const start=html.indexOf('  const [pomoSettings, setPomoSettings]'),end=html.indexOf('  const [pomo,',start),init=html.slice(start,end);
 function pomo(saved){const c=vm.createContext({window:{},unitStorage:{getItem:()=>saved==null?null:JSON.stringify(saved)},useState:f=>[f(),()=>{}]});vm.runInContext(fs.readFileSync('assets/pomodoro-core.js','utf8'),c);vm.runInContext(defaults+init+'this.result=pomoSettings;',c);return c.result;}
 ok(pomo(null).notify===true,'new accounts enable Pomodoro notifications by default');ok(pomo({notify:false,focus:40}).notify===false&&pomo({notify:false,focus:40}).focus===40,'existing Pomodoro opt-out and durations are preserved');
 console.log(`PASS: ${checks} user enrollment, consent, upgrade, private status, browser routing and account isolation checks`);
})().catch(e=>{console.error(e);process.exitCode=1;});
