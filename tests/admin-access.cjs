const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const code=fs.readFileSync('assets/admin-access.js','utf8');let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
class Event{constructor(type,o={}){this.type=type;this.detail=o.detail;}}
function fixture({admin=true,native=true}={}){
 let account='owner',policy={id:'a'.repeat(64),email:'owner@example.test',status:'approved',isAdmin:admin},isAdmin=admin,events=[],calls=0,records=0,deferred,wanted=true;const handlers=new Map(),map=new Map(),sessions=new Map(),timers=new Map(),commands=[],notices=[];let n=0;
 const listen=(key,fn)=>{if(!handlers.has(key))handlers.set(key,new Set());handlers.get(key).add(fn);},emit=(key,detail)=>[...(handlers.get(key)||[])].forEach(fn=>fn(new Event(key,{detail})));
 const document={hidden:false,addEventListener:(k,f)=>listen('doc:'+k,f)};
 const root={document,navigator:{},crypto:webcrypto,sessionStorage:{getItem:k=>sessions.get(k),setItem:(k,v)=>sessions.set(k,v)},addEventListener:listen,dispatchEvent:e=>emit(e.type,e.detail),FakultetiAdminAlerts:{snapshot:()=>({wanted})},FakultetiLocalAccounts:{current:()=>account?{id:account,email:'owner@example.test'}:null,storage:{getItem:k=>map.get(account+':'+k),setItem:(k,v)=>map.set(account+':'+k,v)}},FakultetiApprovals:{get policy(){return policy;},isAdmin:()=>isAdmin,accessActivity:async()=>{calls++;if(deferred)return deferred;return{events,checkedAt:Date.now()};},accessSession:async()=>{records++;return{recorded:true};}},React:{useState:()=>[0,()=>{}],useEffect(){}}};
 if(native)root.fakultetiAndroid={adminApprovalsSupported:true,send:v=>commands.push(v)};
 else{root.Notification=class{static permission='granted';constructor(title,options){this.title=title;this.options=options;notices.push(this);}close(){this.closed=true;}};}
 const c=vm.createContext({window:root,CustomEvent:Event,Date,Uint8Array,console,setTimeout:(f,ms)=>{timers.set(++n,{f,ms});return n;},clearTimeout:i=>timers.delete(i)});vm.runInContext(code,c);
 return{root,map,commands,notices,timers,api:root.FakultetiAdminAccess,emit,setEvents:v=>events=v,setDeferred:v=>deferred=v,setAccount:v=>account=v,setAdmin:v=>{isAdmin=v;policy={...policy,isAdmin:v};},setWanted:v=>wanted=v,get calls(){return calls;},get records(){return records;}};
}
async function settle(){for(let i=0;i<30;i++)await Promise.resolve();}
const event=(id,kind='request')=>({id:id.repeat(32),kind,createdAt:Date.now(),requestId:'c'.repeat(64),name:'Arta Hoxha',email:'arta@example.test'});
(async()=>{
 const f=fixture();await settle();ok(f.calls===1&&f.api.feed().length===0,'first poll establishes baseline without historical notifications');
 const a=event('1');f.setEvents([a]);await f.api.poll();ok(f.api.feed().length===1&&f.commands.join(',')==='approval-alerts-check','real new event reaches admin feed and triggers a validated native check');await f.api.poll();ok(f.commands.length===1,'same event never rings twice');
 f.root.document.hidden=true;f.emit('doc:visibilitychange');const before=f.calls;await f.api.poll();ok(f.calls===before&&f.timers.size===0,'hidden app stops foreground polling');
 f.root.document.hidden=false;f.setEvents([event('2','login'),a]);f.emit('doc:visibilitychange');await settle();ok(f.api.feed().length===2,'foreground resume catches new real events');f.setWanted(false);f.setEvents([event('3','open'),a]);await f.api.poll();ok(f.api.feed().length===3&&f.commands.length===2,'notification opt-out keeps history but suppresses phone alerts');
 let resolve;f.setDeferred(new Promise(r=>resolve=r));const pending=f.api.poll();f.setAdmin(false);f.setAccount('student');resolve({events:[event('4')],checkedAt:Date.now()});await pending;ok(!f.map.has('student:u_admin_access_v1')&&f.api.feed().length===0,'late responses cannot expose admin events to another account');
 const user=fixture({admin:false});await settle();ok(user.records===1&&user.calls===0,'verified non-admin reports the access session but cannot poll admin activity');user.emit('fakulteti:approval');await settle();ok(user.records===1,'routine checks do not create repeat access events');user.emit('fakulteti:cloud-signout');user.emit('online');await settle();ok(user.records===1,'sign-out stops access work');
 const browser=fixture({native:false});await settle();browser.setEvents([event('5','login')]);await browser.api.poll();ok(browser.notices.length===1&&browser.notices[0].options.icon.includes('fakulteti-online-logo'),'browser foreground alert uses the app logo');browser.setAdmin(false);browser.setAccount('student');browser.notices[0].onclick();ok(browser.notices[0].closed,'old notification cannot open privileged UI for a new account');
 const invalid=fixture();await settle();invalid.setEvents([{...event('6'),id:'bad'}]);await invalid.api.poll();ok(invalid.api.feed().length===0&&invalid.commands.length===0,'invalid events cannot generate phone notifications');
 console.log('PASS:',checks,'access sessions, foreground alerts, deduplication, background stop, opt-out and account isolation checks');
})().catch(e=>{console.error(e);process.exitCode=1;});
