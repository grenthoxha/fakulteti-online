/* Personal account notifications and a permission entry point for every registered user. */
(function(root){
  'use strict';
  const api=root.FakultetiApprovals,accounts=root.FakultetiLocalAccounts,KEY='u_account_alerts_v1',WEB='u_account_alert_web_v1';
  if(!api||!accounts)return;
  const supported=()=>Boolean(root.fakultetiAndroid?.accountAlertsSupported);
  const read=()=>{try{return JSON.parse(accounts.storage.getItem(KEY)||'{}');}catch{return {};}};
  const write=value=>accounts.storage.setItem(KEY,JSON.stringify(value));
  const policy=()=>{const p=api.policy,a=accounts.current();return a&&p?.email===a.email?p:null;};
  const scope=()=>{const a=accounts.current();return a?(a.importedLegacy?'notifications':'notifications-'+a.id):'';};
  let syncing=null,verifiedGrantAccount=null,error='',state={registered:false,permission:false,enabled:false};
  const snapshot=()=>({...state,supported:supported(),native:Boolean(root.fakultetiAndroid),permission:supported()?state.permission:root.Notification?.permission==='granted',wanted:read().enabled!==false,dismissed:Date.now()-Number(read().dismissedAt||0)<86400000,error});
  const emit=()=>root.dispatchEvent(new CustomEvent('fakulteti:account-alert-settings',{detail:snapshot()}));
  const send=command=>root.fakultetiAndroid?.send(command);
  async function sync(ask=false){
    if(!api.policy)return;
    if(!policy()){send('account-alerts-clear');return;}
    if(!supported()||read().enabled===false){if(supported())send('account-alerts-clear');emit();return;}
    if(syncing){await syncing;if(ask&&policy())send('account-alerts-permission');return;}
    const accountId=accounts.current()?.id;
    syncing=(async()=>{try{
      let saved=read();
      const online=Boolean(accounts.isOnline?.());
      if(verifiedGrantAccount!==accountId||saved.online!==online||!saved.grant||saved.grant.expires<Date.now()+86400000){
        const grant=await api.accountAlertsEnroll();
        if(!/^[a-f0-9]{64}$/.test(grant.deviceId)||!/^[a-f0-9]{64}$/.test(grant.token)||!Number.isSafeInteger(grant.expires)||!['pending','approved','rejected','suspended'].includes(grant.baseline?.status)||typeof grant.baseline?.ready!=='boolean'||!Number.isInteger(grant.baseline?.version))throw Error('INVALID_GRANT');
        if(!policy()||accounts.current()?.id!==accountId||read().enabled===false)return;
        saved={...saved,grant,enabled:true,online};write(saved);verifiedGrantAccount=accountId;
      }
      if(!policy()||accounts.current()?.id!==accountId)return;
      send('account-alerts-sync:'+JSON.stringify(saved.grant));send('account-alerts-ready:'+saved.grant.deviceId);send('account-alerts-state');if(ask)send('account-alerts-permission');error='';emit();
    }catch{error='Njoftimet nuk u lidhën. Provo përsëri me internet.';emit();}})().finally(()=>{syncing=null;});
    return syncing;
  }
  async function enable(){
    write({...read(),enabled:true,dismissedAt:0});
    if(supported()){await sync(true);return;}
    try{
      if(root.fakultetiFlutter?.requestReminders){await root.fakultetiFlutter.requestReminders();return;}
      if(!root.Notification){error=root.fakultetiAndroid?'Përditëso APK-në për njoftimet e llogarisë.':'Për njoftime përdor app-in e instaluar në telefon.';emit();return;}
      const result=await root.Notification.requestPermission();
      if(result==='granted')await root.navigator.serviceWorker?.register?.('./sw.js');
      error=result==='granted'?'':'Lejo njoftimet te cilësimet e telefonit ose browser-it.';emit();
    }catch{error='Leja e njoftimeve nuk u aktivizua.';emit();}
  }
  async function disable(){write({enabled:false});verifiedGrantAccount=null;send('account-alerts-clear');state={registered:false,permission:state.permission,enabled:false};emit();try{await api.accountAlertsRevoke();}catch{}}
  async function notifyWeb(){
    const p=policy();if(!p||root.fakultetiAndroid||root.fakultetiFlutter)return;
    const accountId=accounts.current().id,ready=p.status==='approved'&&Boolean(accounts.storage.getItem('u_branch')&&accounts.storage.getItem('u_year'));
    const current={status:p.status,ready},serialized=JSON.stringify(current);let previous;try{previous=JSON.parse(accounts.storage.getItem(WEB)||'null');}catch{}
    accounts.storage.setItem(WEB,serialized); // Reserve the transition before async browser APIs, so profile/approval events cannot duplicate it.
    if(previous&&(previous.status!==current.status||previous.ready!==current.ready)&&read().enabled!==false&&root.Notification?.permission==='granted'){
      const title=p.status==='approved'?(ready?'Llogaria jote është gati':'Llogaria jote u aprovua'):p.status==='rejected'?'Kërkesa nuk u aprovua':p.status==='suspended'?'Qasja është pezulluar':'Kërkesa është në shqyrtim';
      try{const reg=await root.navigator.serviceWorker?.getRegistration?.();if(accounts.current()?.id!==accountId||accounts.storage.getItem(WEB)!==serialized)return;
        const options={body:'Hape Fakulteti për të vazhduar.',icon:'./assets/fakulteti-online-logo-192.png',badge:'./assets/fakulteti-online-logo-192.png',tag:scope()+':account',data:{kind:'account',scope:scope()}};
        if(reg)await reg.showNotification(title,options);else{const notification=new root.Notification(title,options);notification.onclick=()=>{if(accounts.current()?.id===accountId){root.focus?.();api.check().catch(()=>{});}notification.close();};}
      }catch{if(accounts.current()?.id===accountId&&accounts.storage.getItem(WEB)===serialized)accounts.storage.setItem(WEB,JSON.stringify(previous));return;}
    }
  }
  const changed=()=>{sync();notifyWeb();};
  root.addEventListener('fakulteti:approval',changed);root.addEventListener('fakulteti:profile',changed);root.addEventListener('fakulteti:android-ready',()=>sync());
  root.addEventListener('fakulteti:account-alerts-state',event=>{if(!policy())return;const value=event.detail||{};if(value.deviceId&&read().grant&&value.deviceId!==read().grant.deviceId)return;state=value;emit();});
  root.addEventListener('fakulteti:account-alerts-open',event=>{if(policy()&&event.detail===read().grant?.deviceId)api.check().catch(()=>{});});
  const webOpen=event=>{if(event.data?.type==='fakulteti-account-open'&&event.data.scope===scope()&&policy())api.check().catch(()=>{});};
  root.navigator.serviceWorker?.addEventListener?.('message',webOpen);
  root.addEventListener('fakulteti:cloud-signout',()=>{send('account-alerts-clear');verifiedGrantAccount=null;write({enabled:read().enabled!==false});state={registered:false,permission:false,enabled:false};api.accountAlertsRevoke().catch(()=>{});});
  root.FakultetiAccountAlerts={sync,enable,disable,snapshot};
  function useState(){const React=root.React,[value,setValue]=React.useState(snapshot);React.useEffect(()=>{const update=()=>setValue(snapshot());root.addEventListener('fakulteti:account-alert-settings',update);sync();return()=>root.removeEventListener('fakulteti:account-alert-settings',update);},[]);return value;}
  root.FakultetiAccountAlertPrompt=function AccountAlertPrompt({inline=false}){
    const React=root.React,h=React.createElement,value=useState(),[busy,setBusy]=React.useState(false);
    if(!policy()||!value.wanted||value.dismissed||(value.permission&&(!value.supported||value.enabled)&&!value.error))return null;
    const allow=async()=>{setBusy(true);try{await enable();}finally{setBusy(false);}};
    const dismiss=()=>{write({...read(),dismissedAt:Date.now()});emit();};
    const old=value.native&&!value.supported,retry=value.supported&&value.permission&&!value.enabled;
    return h('aside',{className:'account-alert-prompt'+(inline?' is-inline':''),'aria-label':'Leja e njoftimeve'},h('div',null,h('strong',null,old?'Përditëso app-in për njoftime':retry?'Lidh njoftimet':'Lejo njoftimet'),h('p',null,old?'Njoftimi i aprovimit kërkon APK-në 1.0.11 ose më të re.':retry?'Lidhu me internetin për të aktivizuar njoftimet e llogarisë.':value.supported?'Njoftohu për aprovimin e llogarisë dhe kujtesat e provimeve, orarit e detyrave.':'Lejo kujtesat ndërsa app-i është i hapur. Për njoftime në prapavijë përdor APK-në në Android.'),value.error&&h('p',{className:'approval-error',role:'alert'},value.error)),
      h('div',{className:'account-alert-prompt-actions'},old?h('a',{className:'approval-primary',href:'https://github.com/grenthoxha/fakulteti-online/releases/download/v1.0.11-android-preview/Fakulteti-Online.apk'},'Përditëso'):h('button',{type:'button',className:'approval-primary',disabled:busy,onClick:allow},busy?'Po lidhet…':retry?'Provo përsëri':'Lejo'),h('button',{type:'button',className:'approval-text-button',onClick:dismiss},'Jo tani')));
  };
  root.FakultetiAccountAlertsSettings=function AccountAlertsSettings(){
    const h=root.React.createElement,value=useState(),[busy,setBusy]=root.React.useState(false);if(!policy())return null;
    const toggle=async()=>{setBusy(true);try{await(value.wanted?disable():enable());}finally{setBusy(false);}};
    return h('div',{className:'account-alert-settings'},h('label',null,h('input',{type:'checkbox',checked:value.wanted,disabled:busy,onChange:toggle}),'Përditësimet e llogarisë'),value.wanted&&!value.permission&&h('button',{type:'button',disabled:busy,onClick:enable},'Lejo njoftimet'),h('small',null,value.supported?'Aprovimi dhe ndryshimet e qasjes, edhe kur APK-ja është e mbyllur.':'Në browser njoftimet e llogarisë kontrollohen ndërsa app-i është i hapur.'),value.error&&h('small',{role:'alert'},value.error));
  };
})(window);
