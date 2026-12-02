/* Administrator-only reminders from the same room timetable and dated bookings as Free Rooms. */
(function(root){
  'use strict';
  const accounts=root.FakultetiLocalAccounts,api=root.FakultetiApprovals,KEY='u_room_watch_v1',DAY=86400000;
  const admin=()=>api?.isAdmin?.()===true;
  const clean=v=>String(v||'').replace(/\s+/g,' ').trim().slice(0,180);
  const fold=v=>clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const person=v=>fold(v).replace(/^(?:(?:prof|dr|doc|asist|ass|msc|mr)\s+)+/,'');
  const teachers=v=>clean(v).split(/\s*[,;\/]\s*|\s+dhe\s+/).filter(p=>person(p)&&!/^pozita\s*\d*$/.test(person(p)));
  function normalize(value={}){
    const list=(items,key)=>[...new Map((Array.isArray(items)?items:[]).map(v=>clean(v)).filter(Boolean).map(v=>[key(v),v])).values()].slice(0,100);
    return {enabled:value.enabled===true,courses:list(value.courses,fold),professors:list(value.professors,person),minutes:[0,5,10,15,30,60,120].includes(Number(value.minutes))?Number(value.minutes):15,match:value.match==='both'?'both':'any'};
  }
  const read=()=>{try{return normalize(JSON.parse(accounts.storage.getItem(KEY)||'{}'));}catch{return normalize();}};
  const save=value=>{if(!admin())throw Error('ADMIN_REQUIRED');const p=normalize(value);accounts.storage.setItem(KEY,JSON.stringify(p));root.dispatchEvent(new CustomEvent('fakulteti:room-watch-settings'));return p;};
  function choices(data,getEvents){
    const courses=new Map(),professors=new Map(),rows=(data?.rooms||[]).flatMap(r=>r.e||[]);
    if(getEvents&&root.FakultetiWidgets)for(const day of root.FakultetiWidgets.days(Date.now(),14))for(const room of data?.rooms||[])rows.push(...getEvents(data,room,(day.day+6)%7,day.key));
    for(const e of rows){if(clean(e.t))courses.set(fold(e.t),clean(e.t));for(const p of teachers(e.p))professors.set(person(p),p);}
    const order=map=>[...map.values()].sort((a,b)=>a.localeCompare(b,'sq'));
    return {courses:order(courses),professors:order(professors)};
  }
  function hash(value){let a=2166136261,b=5381;for(const ch of value){const c=ch.codePointAt(0);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c;}return(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');}
  function plan(data,prefs,getEvents,now=Date.now(),isAdmin=admin()){
    const p=normalize(prefs),widgets=root.FakultetiWidgets;
    if(!isAdmin||!p.enabled||!widgets||!data?.times||!getEvents)return [];
    const courses=new Set(p.courses.map(fold)),professors=new Set(p.professors.map(person)),jobs=new Map();
    if(p.match==='both'&&(!courses.size||!professors.size))return [];
    for(const day of widgets.days(now,14)){
      const dayIdx=(day.day+6)%7;if(dayIdx>=data.days.length)continue;
      for(const room of data.rooms||[])for(const e of getEvents(data,room,dayIdx,day.key)||[]){
        const course=clean(e.t),staff=teachers(e.p);if(!course)continue;
        const matchCourse=courses.has(fold(course)),matchProfessor=staff.some(v=>professors.has(person(v)));
        if(!(p.match==='both'?matchCourse&&matchProfessor:matchCourse||matchProfessor))continue;
        const start=data.times[e.s],end=data.times[e.e],at=widgets.stamp(day.key,start)-p.minutes*60000;
        if(!Number.isFinite(at)||at<now-60000)continue;
        const roomName=clean(room.l||room.n),id='reminder:roomwatch:'+day.key+':'+hash(JSON.stringify([start,end,fold(course),staff.map(person).sort(),fold(roomName)]))+':'+at;
        jobs.set(id,{id,title:course,detail:[start+'–'+end,staff.join(', '),roomName,clean(e.a),clean(e.g)].filter(Boolean).join(' · ').slice(0,500),at,target:'freerooms'});
      }
    }
    return [...jobs.values()].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id)).slice(0,80);
  }
  let nativeState={permission:false,enabled:false};
  root.addEventListener('fakulteti:room-watch-state',e=>{nativeState=e.detail||{};root.dispatchEvent(new CustomEvent('fakulteti:room-watch-ui'));});
  const supported=()=>root.fakultetiAndroid?.roomWatchSupported===true;
  function Bridge(){
    const React=root.React;
    React.useEffect(()=>{
      if(!admin()){root.fakultetiAndroid?.send('room-watch-clear');return;}
      const source=root.FakultetiRoomWatchSource;if(!source)return;
      let signature='',running=false,alive=true;const weeks=new Set();
      const refresh=async()=>{
        if(running||!alive)return;running=true;
        try{
          if(!admin()){root.fakultetiAndroid?.send('room-watch-clear');return;}
          const account=accounts.current(),scope=accounts.databaseName('notifications'),prefs=read(),data=source.getData();
          const jobs=plan(data,prefs,source.getEvents),grant=(()=>{try{return JSON.parse(accounts.storage.getItem('u_admin_alerts_v1')||'{}').grant;}catch{return null;}})();
          for(const day of root.FakultetiWidgets.days(Date.now(),14).filter((day,i)=>i===0||day.day===1))if(!weeks.has(day.key)){weeks.add(day.key);Promise.resolve(source.ensureWeek?.(day.key)).then(result=>{if(result?.ok===false)weeks.delete(day.key);}).catch(()=>weeks.delete(day.key));}
          if(supported()){
            const payload={schema:1,scope,deviceId:grant?.deviceId||'',enabled:prefs.enabled,expires:Date.now()+15*DAY,jobs};
            const next=JSON.stringify([scope,payload.deviceId,payload.enabled,jobs]);if(next!==signature){root.fakultetiAndroid.send('room-watch-state:'+JSON.stringify(payload));signature=next;}root.fakultetiAndroid.send('room-watch-ready');
          }else if(!root.fakultetiAndroid&&!root.fakultetiFlutter){
            let sent=[];try{sent=JSON.parse(accounts.storage.getItem('u_room_watch_delivered_v1')||'[]');if(!Array.isArray(sent))sent=[];}catch{}
            for(const job of jobs.filter(j=>j.at<=Date.now()&&j.at>Date.now()-60000&&!sent.includes(j.id))){if(!admin()||accounts.current()?.id!==account?.id||JSON.stringify(read())!==JSON.stringify(prefs))break;if(await root.FakultetiNotifications.show(job,scope,account.id)){sent.push(job.id);accounts.storage.setItem('u_room_watch_delivered_v1',JSON.stringify(sent.slice(-300)));}}
          }
        }catch{root.dispatchEvent(new CustomEvent('fakulteti:room-watch-ui'));}finally{running=false;}
      };
      const tap=e=>{if(e.data?.type==='fakulteti-roomwatch-open'&&admin()&&String(e.data.id||'').startsWith('reminder:roomwatch:')&&e.data.scope===accounts.databaseName('notifications'))root.dispatchEvent(new CustomEvent('fakulteti:notification-open',{detail:e.data.id}));};
      const onApproval=()=>{if(!admin())root.fakultetiAndroid?.send('room-watch-clear');else refresh();};
      const onChange=()=>{signature='';if(supported()&&!read().enabled)root.fakultetiAndroid.send('room-watch-clear');refresh();if(supported()){if(read().enabled&&root.FakultetiAdminAlerts?.snapshot().wanted===false)root.FakultetiAdminAlerts.enable();else root.fakultetiAndroid.send('approval-alerts-check');}};
      root.addEventListener('fakulteti:room-watch-settings',onChange);root.addEventListener('fakulteti:android-ready',refresh);root.addEventListener('fakulteti:admin-alerts',refresh);root.addEventListener('fakulteti:approval',onApproval);
      root.navigator.serviceWorker?.addEventListener?.('message',tap);
      const off=source.subscribe(refresh),timer=setInterval(refresh,20000);refresh();
      const query=new URLSearchParams(root.location?.search||''),initial=query.get('roomwatch');
      if(initial&&query.get('roomwatchScope')===accounts.databaseName('notifications')){setTimeout(()=>tap({data:{type:'fakulteti-roomwatch-open',scope:accounts.databaseName('notifications'),id:initial}}),0);query.delete('roomwatch');query.delete('roomwatchScope');root.history?.replaceState(root.history.state,'',root.location.pathname+(query.size?'?'+query:'')+(root.location.hash||''));}
      return()=>{alive=false;off?.();clearInterval(timer);root.removeEventListener('fakulteti:room-watch-settings',onChange);root.removeEventListener('fakulteti:android-ready',refresh);root.removeEventListener('fakulteti:admin-alerts',refresh);root.removeEventListener('fakulteti:approval',onApproval);root.navigator.serviceWorker?.removeEventListener?.('message',tap);root.fakultetiAndroid?.send('room-watch-clear');};
    },[]);
    return null;
  }
  function Settings({data}){
    const React=root.React,h=React.createElement,[prefs,setPrefs]=React.useState(read),[tab,setTab]=React.useState('courses'),[query,setQuery]=React.useState('');
    const [,rerender]=React.useState(0);
    React.useEffect(()=>{const update=()=>{setPrefs(read());rerender(n=>n+1);};root.addEventListener('fakulteti:room-watch-settings',update);root.addEventListener('fakulteti:room-watch-ui',update);if(supported())root.fakultetiAndroid.send('room-watch-status');return()=>{root.removeEventListener('fakulteti:room-watch-settings',update);root.removeEventListener('fakulteti:room-watch-ui',update);};},[]);
    const list=React.useMemo(()=>choices(data,root.FakultetiRoomWatchSource?.getEvents),[data]);
    if(!admin())return null;
    const selected=prefs[tab],key=tab==='professors'?person:fold;
    const options=list[tab].filter(v=>fold(v).includes(fold(query))),toggle=value=>{const exists=selected.some(v=>key(v)===key(value)),next=exists?selected.filter(v=>key(v)!==key(value)):[...selected,value];const empty=!prefs.courses.length&&!prefs.professors.length;save({...prefs,[tab]:next,enabled:!next.length&&!prefs[tab==='courses'?'professors':'courses'].length?false:empty?true:prefs.enabled});};
    const total=prefs.courses.length+prefs.professors.length;
    const allow=async()=>{if(supported()){if(root.FakultetiAdminAlerts?.snapshot().wanted===false)await root.FakultetiAdminAlerts.enable();root.fakultetiAndroid.send('room-watch-permission');}else{if(root.Notification&&root.Notification.permission!=='granted')await root.Notification.requestPermission();rerender(n=>n+1);}};
    return h('details',{className:'room-watch-settings'},h('summary',null,h('span',null,'Njoftimet e orarit'),h('small',null,total?total+' të zgjedhura':'Zgjidh lëndë ose profesorë')),
      h('div',{className:'room-watch-body'},h('p',null,'Zgjedhjet vlejnë vetëm për administratorin dhe ndjekin orarin e Sallave të Lira.'),
        h('label',{className:'room-watch-switch'},h('input',{type:'checkbox',checked:prefs.enabled,onChange:e=>save({...prefs,enabled:e.target.checked})}),'Njoftimet aktive'),
        h('div',{className:'room-watch-fields'},h('label',null,'Kur të njoftohesh',h('select',{value:String(prefs.minutes),onChange:e=>save({...prefs,minutes:Number(e.target.value)})},[0,5,10,15,30,60,120].map(n=>h('option',{key:n,value:String(n)},n?n+' min para fillimit':'Në fillim të orës')))),h('label',null,'Përputhja',h('select',{value:prefs.match,onChange:e=>save({...prefs,match:e.target.value})},h('option',{value:'any'},'Lënda ose profesori'),h('option',{value:'both'},'Lënda dhe profesori së bashku')))),
        h('div',{className:'room-watch-tabs'},['courses','professors'].map((id,i)=>h('button',{key:id,type:'button','aria-pressed':tab===id,onClick:()=>{setTab(id);setQuery('');}},(i?'Profesorët':'Lëndët')+' ('+prefs[id].length+')'))),
        h('input',{type:'search',value:query,onChange:e=>setQuery(e.target.value),placeholder:tab==='courses'?'Kërko lëndë…':'Kërko profesor…','aria-label':'Kërko për njoftimet e orarit'}),
        h('div',{className:'room-watch-options'},options.length?options.map(value=>h('label',{key:key(value)},h('input',{type:'checkbox',checked:selected.some(v=>key(v)===key(value)),onChange:()=>toggle(value)}),h('span',null,value))):h('p',null,'Nuk u gjetën rezultate.')),
        total>0&&h('div',{className:'room-watch-selected'},[...prefs.courses.map(v=>({v,type:'courses'})),...prefs.professors.map(v=>({v,type:'professors'}))].map(({v,type})=>h('button',{key:type+v,type:'button','aria-label':'Hiq '+v,onClick:()=>{const next=prefs[type].filter(x=>x!==v);save({...prefs,[type]:next,enabled:next.length||prefs[type==='courses'?'professors':'courses'].length?prefs.enabled:false});}},v+' ×'))),
        prefs.match==='both'&&(!prefs.courses.length||!prefs.professors.length)&&h('p',{role:'status'},'Zgjidh të paktën një lëndë dhe një profesor për këtë përputhje.'),
        prefs.enabled&&!total&&h('p',{role:'status'},'Zgjidh të paktën një lëndë ose profesor.'),
        root.fakultetiAndroid&&!supported()?h('a',{className:'room-watch-allow',href:'https://github.com/grenthoxha/fakulteti-online/releases/download/v1.0.13-android-preview/Fakulteti-Online.apk'},'Përditëso APK-në për këto njoftime'):(supported()?!nativeState.permission:root.Notification?.permission!=='granted')&&h('button',{type:'button',className:'room-watch-allow',onClick:allow},'Lejo njoftimet'),
        h('small',null,'Zgjedhjet ruhen për llogarinë tënde. Hap app-in për ta përditësuar orarin; në browser njoftimet kontrollohen vetëm ndërsa app-i është i hapur.')));
  }
  root.FakultetiRoomWatch=Object.freeze({normalize,read,save,choices,plan,Settings,Bridge});root.FakultetiRoomWatchBridge=Bridge;
})(window);
