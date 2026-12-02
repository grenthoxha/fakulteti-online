/* Real account access events; polling runs only while a verified administrator is visible. */
(function(root){
  'use strict';
  const api=root.FakultetiApprovals,accounts=root.FakultetiLocalAccounts,KEY='u_admin_access_v1',SESSION='fakulteti.access-session:';
  if(!api||!accounts)return;
  let timer=null,busy=false,generation=0,stopped=false,lastRecord=0,recording=false;const sent=new Set(),sessions=new Map();
  const owner=()=>accounts.current()?.id||'',active=()=>!stopped&&!!owner()&&api.isAdmin()&&!api.policy?.offline&&!root.document?.hidden;
  const wanted=()=>root.FakultetiAdminAlerts?.snapshot?.().wanted!==false;
  const read=()=>{try{const v=JSON.parse(accounts.storage.getItem(KEY)||'{}');return{baseline:Number(v.baseline)||0,seen:Array.isArray(v.seen)?v.seen.filter(id=>typeof id==='string').slice(-500):[],items:Array.isArray(v.items)?v.items.filter(valid).slice(0,100):[]};}catch{return{baseline:0,seen:[],items:[]};}};
  function valid(v){return v&&/^(?:[a-f0-9]{32}|[a-f0-9]{64})$/.test(v.id)&&['request','login','open'].includes(v.kind)&&Number.isSafeInteger(v.createdAt)&&typeof v.name==='string'&&v.name.length<=180&&typeof v.email==='string'&&v.email.length<=254&&/^[a-f0-9]{64}$/.test(v.requestId);}
  const feed=()=>api.isAdmin()?read().items:[];
  const title=event=>event.kind==='request'?'Kërkesë e re për qasje':event.kind==='login'?'Hyrje e re në app':'Qasje në app';
  function deliver(events,expected){
    if(!events.length||!active()||owner()!==expected||!wanted())return;
    if(root.fakultetiAndroid?.adminApprovalsSupported){root.fakultetiAndroid.send('approval-alerts-check');return;}
    if(root.Notification?.permission!=='granted')return;
    const latest=events[0];try{const notice=new root.Notification(events.length===1?title(latest):events.length+' njoftime të reja për qasje',{body:events.length===1?latest.name+' · '+latest.email:'Hape administrimin për të parë kërkesat dhe hyrjet.',icon:'./assets/fakulteti-online-logo-192.png',badge:'./assets/fakulteti-online-logo-192.png',tag:'admin-access:'+expected});notice.onclick=()=>{if(api.isAdmin()&&owner()===expected){root.focus?.();root.dispatchEvent(new CustomEvent('fakulteti:notification-open',{detail:'admin_access_'+latest.id}));}notice.close();};}catch{}
  }
  async function consume(data,expected,epoch){
    if(!data||!Array.isArray(data.events)||data.events.length>100||!Number.isSafeInteger(data.checkedAt)||data.events.some(e=>!valid(e)||e.createdAt>data.checkedAt))return false;
    const commit=()=>{if(!active()||owner()!==expected||epoch!==generation)return false;const before=read(),seen=new Set(before.seen),fresh=before.baseline?data.events.filter(e=>!seen.has(e.id)&&e.createdAt>=before.baseline):[];
      const next={baseline:before.baseline||data.checkedAt,seen:[...new Set([...before.seen,...data.events.map(e=>e.id)])].slice(-500),items:[...fresh,...before.items].filter((e,i,all)=>all.findIndex(other=>other.id===e.id)===i).slice(0,100)};
      try{accounts.storage.setItem(KEY,JSON.stringify(next));}catch{return false;}
      if(fresh.length){root.dispatchEvent(new CustomEvent('fakulteti:admin-access',{detail:{accountId:expected}}));deliver(fresh,expected);}return true;
    };
    return root.navigator?.locks?.request?root.navigator.locks.request('fakulteti-admin-access:'+expected,commit):commit();
  }
  async function poll(){
    if(busy||!active())return;busy=true;const expected=owner(),epoch=generation;
    try{await consume(await api.accessActivity(),expected,epoch);}catch{}finally{busy=false;clearTimeout(timer);timer=null;if(active())timer=setTimeout(poll,5000);}
  }
  function sessionId(id){
    if(sessions.has(id))return sessions.get(id);let value;try{value=root.sessionStorage?.getItem(SESSION+id);}catch{}
    if(!/^[a-f0-9]{32}$/.test(value||'')){value=[...root.crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');try{root.sessionStorage?.setItem(SESSION+id,value);}catch{}}
    sessions.set(id,value);return value;
  }
  async function record(){
    const id=owner();if(stopped||!id||!api.policy||api.policy.offline||api.policy.email!==accounts.current()?.email||api.isAdmin()||recording||sent.has(id)||Date.now()-lastRecord<30000)return;
    recording=true;lastRecord=Date.now();try{await api.accessSession(sessionId(id));if(!stopped&&owner()===id)sent.add(id);}catch{}finally{recording=false;}
  }
  function kick(){if(stopped)return;record();clearTimeout(timer);timer=null;if(active())poll();else generation++;}
  root.addEventListener('fakulteti:approval',kick);root.addEventListener('online',kick);root.document?.addEventListener('visibilitychange',kick);
  root.addEventListener('fakulteti:cloud-signout',()=>{stopped=true;generation++;clearTimeout(timer);timer=null;});
  root.FakultetiAdminAccess=Object.freeze({feed,title,poll,record,useFeed(){const[,set]=root.React.useState(0);root.React.useEffect(()=>{const update=()=>set(n=>n+1);root.addEventListener('fakulteti:admin-access',update);root.addEventListener('fakulteti:approval',update);return()=>{root.removeEventListener('fakulteti:admin-access',update);root.removeEventListener('fakulteti:approval',update);};},[]);return feed();}});
  kick();
})(window);
