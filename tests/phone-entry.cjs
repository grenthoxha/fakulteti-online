const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('assets/phone-entry.js','utf8'),html=fs.readFileSync('fakulteti-online.html','utf8');let checks=0;
const ok=(v,m)=>{assert(v,m);checks++;};
const h=(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(v=>v!=null&&v!==false)});
const nodes=t=>t&&typeof t==='object'?[t,...t.children.flatMap(nodes)]:[];
const text=t=>t&&typeof t==='object'?t.children.map(text).join(''):String(t??'');
function fixture(ua,mobile){let copied='',attrs={},states=[],cursor=0;const root={navigator:{userAgent:ua,...(mobile===undefined?{}:{userAgentData:{mobile}}),clipboard:{writeText:async s=>copied=s}},document:{documentElement:{setAttribute:(k,v)=>attrs[k]=v}},React:{createElement:h,useState:initial=>{const i=cursor++;if(!(i in states))states[i]=typeof initial==='function'?initial():initial;return [states[i],v=>states[i]=v];}}};const c=vm.createContext({window:root});vm.runInContext(source,c);return {root,attrs,get copied(){return copied;},render(props){cursor=0;return root.FakultetiPhoneEntry.View(props);},entry(props={App:'App'}){cursor=0;return root.FakultetiPhoneEntry.Entry(props);}};}
const phoneUAs=[
 'Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
 'Mozilla/5.0 (Linux; Android 15; SM-S928B Build/AP3A; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0 Mobile Safari/537.36',
 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) FxiOS/130.0 Mobile/15E148 Safari/605.1.15'
];
for(const ua of phoneUAs){const f=fixture(ua);ok(f.root.FakultetiPhoneEntry.allowed&&f.attrs['data-phone-entry']==='allowed','Android, Android WebView and iPhone remain supported');}
for(const ua of ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36','Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15','Mozilla/5.0 (X11; Linux x86_64) Firefox/131.0','Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1','Mozilla/5.0 (Linux; Android 15; Tablet) Safari/537.36','']){
 const f=fixture(ua,false);ok(!f.root.FakultetiPhoneEntry.allowed&&f.attrs['data-phone-entry']==='blocked','desktop/tablet/unknown does not become a phone merely by narrowing the window');
}
ok(fixture('Mozilla/5.0 (Linux; Android 15)',true).root.FakultetiPhoneEntry.allowed,'Android mobile client hint is accepted');
const f=fixture('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');let tree=f.render();ok(text(tree).includes('Kthehu në telefon')&&text(tree).includes('Android ose iPhone'),'desktop has the requested phone handoff message');ok(!nodes(tree).some(n=>['form','input','select'].includes(n.type)),'no login or app controls are offered');
const renderSource=html.slice(html.indexOf('ReactDOM.createRoot(document.getElementById(\'root\'))'),html.indexOf('</script>',html.indexOf('ReactDOM.createRoot(document.getElementById(\'root\'))')));
let accountReads=0,rendered;f.root.FakultetiLocalAccounts={current:()=>{accountReads++;return null;}};f.root.FakultetiApprovalGate='ApprovalGate';f.root.FakultetiLocalAuthView='Auth';
let entry=f.entry();ok(entry.type===f.root.FakultetiPhoneEntry.View,'desktop initially offers phone handoff');entry.props.onAdmin();entry=f.entry();ok(entry.type==='Auth'&&entry.props.administratorOnly,'desktop exposes a login-only administrator entry without mounting the app');
f.root.FakultetiLocalAccounts.current=()=>({id:'admin'});entry=f.entry();ok(entry.type==='ApprovalGate','existing desktop account must pass the signed approval gate');
for(const ua of ['Mozilla/5.0 Android Mobile FakultetiTV','Mozilla/5.0 Android MIBOX4 Mobile','SmartTV Tizen 6.0','Mozilla/5.0 Android TV Mobile','Mozilla/5.0 (Linux; AFTMM)','webOS','Roku/DVP','AppleTV tvOS','CrKey Chromecast']){
 const tv=fixture(ua,true);let reads=0;tv.root.FakultetiLocalAccounts={current:()=>{reads++;return{id:'admin'};}};ok(tv.root.FakultetiPhoneEntry.isTV(tv.root.navigator)&&!tv.root.FakultetiPhoneEntry.allowed,'TV detection takes priority over mobile hints');ok(tv.entry().type===tv.root.FakultetiPhoneEntry.View&&reads===0,'even an administrator TV never mounts authentication or reads its session');ok(!nodes(tv.render({onAdmin(){}})).some(n=>text(n)==='Hyr si administrator'),'TV offers no administrator bypass');
}
const permit=f.root.FakultetiPhoneEntry.canOpen,desktop=f.root.navigator,adminPolicy={id:'device',status:'approved',isAdmin:true};
ok(!permit(desktop,adminPolicy,''),'forged cached administrator policy alone grants no desktop access');ok(permit(desktop,adminPolicy,'device'),'server-verified administrator may use desktop');ok(!permit(desktop,{...adminPolicy,isAdmin:false,role:'admin',name:'Grent Hoxha'},'device'),'name or role label cannot replace verified administrator privilege');ok(!permit({userAgent:'Android TV'},adminPolicy,'device'),'verified administrator remains blocked on TV');
vm.runInNewContext(renderSource,{window:f.root,React:{createElement:h},ReactDOM:{createRoot:()=>({render:t=>rendered=t})},document:{getElementById:()=>({})},AppErrorBoundary:'Boundary',App:'App'});ok(rendered.children[0].type===f.root.FakultetiPhoneEntry.Entry,'bootstrap delegates device and administrator checks to the guarded entry');
const p=fixture(phoneUAs[0]);p.root.FakultetiLocalAccounts={current:()=>({id:'student'})};p.root.FakultetiApprovalGate='ApprovalGate';ok(p.entry().type==='ApprovalGate','phone retains the existing verified approval flow');
const approvalSource=fs.readFileSync('assets/account-approvals.js','utf8');
const gateSource=approvalSource.slice(approvalSource.indexOf('  root.FakultetiApprovalGate ='),approvalSource.indexOf('  root.FakultetiAcademicAssignmentWait ='));
function verificationScreen(email,policy,error=''){
 let state=0;
 const values=[policy,error,false];
 const root={FakultetiPhoneEntry:f.root.FakultetiPhoneEntry,navigator:desktop};
 vm.runInNewContext(gateSource,{root,h,ADMIN_EMAIL:'grent@gmail.com',AdminDeviceLink:'AdminDeviceLink',accounts:{current:()=>({email})},storage:{getItem:()=>null},useState:initial=>[state<values.length?values[state++]:initial,()=>{}],useEffect(){},useRef:current=>({current})});
 return root.FakultetiApprovalGate({children:'App'});
}
const unlinked=verificationScreen('grent@gmail.com',{id:'new-device',status:'pending',isAdmin:false,offline:false});
ok(unlinked.type===f.root.FakultetiPhoneEntry.View&&unlinked.props.adminLink.type==='AdminDeviceLink','signed-in owner can start linking from the restricted desktop screen');
const recovery=f.render(unlinked.props);
ok(text(recovery).includes('Je kyçur. Lidhe këtë pajisje')&&nodes(recovery).some(n=>n.type==='AdminDeviceLink'),'unlinked desktop login displays its recovery action');
const offline=verificationScreen('grent@gmail.com',{...adminPolicy,offline:true});
ok(!offline.props.adminLink&&offline.props.verificationError.includes('internet'),'cached privilege still requires online verification on a fresh desktop session');
const student=verificationScreen('student@example.test',{id:'student',status:'approved',isAdmin:false});
ok(!student.props.administratorAccount&&!student.props.adminLink,'non-administrator login cannot see the link action');
(async()=>{
 const states=[],listeners=new Map(),timers=new Map();
 let index=0,effect,cleanup,checksRequested=0;
 const root={document:{hidden:false},navigator:{onLine:true},addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name)};
 const source=approvalSource.slice(approvalSource.indexOf('  function AdminDeviceLink()'),approvalSource.indexOf('  root.FakultetiApprovalGate ='));
 const context=vm.createContext({root,h,errorText:error=>error.message,
   api:{adminLink:async()=>({url:'https://example.test/authorization'}),check:async()=>{checksRequested++;}},
   useState:initial=>{const i=index++;if(!(i in states))states[i]=initial;return[states[i],value=>{states[i]=value;}];},
   useEffect:fn=>{effect=fn;},setTimeout:fn=>{timers.set('expiry',fn);return 'expiry';},clearTimeout:key=>timers.delete(key),
   setInterval:fn=>{timers.set('poll',fn);return 'poll';},clearInterval:key=>timers.delete(key)
 });
 vm.runInContext(source+'this.renderLink=AdminDeviceLink;',context);
 const render=()=>{cleanup?.();index=0;const tree=context.renderLink();cleanup=effect();return tree;};
 let panel=render();
 await nodes(panel).find(n=>n.type==='button').props.onClick();panel=render();
 ok(!timers.has('poll')&&nodes(panel).some(n=>n.type==='a'),'the link is prepared before automatic verification starts');
 nodes(panel).find(n=>n.type==='a').props.onClick();panel=render();
 listeners.get('focus')();
 ok(checksRequested===1&&timers.has('poll'),'returning from confirmation checks signed administrator status automatically');
 root.document.hidden=true;timers.get('poll')();
 ok(checksRequested===1,'link verification pauses while the app is hidden');
 timers.get('expiry')();panel=render();
 ok(!timers.has('poll')&&!listeners.has('focus')&&text(panel).includes('Lidhja ka skaduar'),'expiration stops checks and offers a new link');
 await nodes(tree).find(n=>n.type==='button').props.onClick();
 ok(f.copied==='https://grenthoxha.github.io/fakulteti-online/','copy button copies only the public app URL');
 ok(text(f.render()).includes('Linku u kopjua'),'copy has feedback');
 console.log(`PASS: ${checks} phone detection, laptop blocking, administrator verification and handoff checks`);
})().catch(e=>{console.error(e);process.exitCode=1;});
