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
  const snapshot=()=>({...state,supported:supported(),native:Boolean(root.fakultetiAndroid),permission:supported()?state.permission:root.Notification?.permission==='granted',wanted:read().enabled!==false,error});
  const emit=()=>root.dispatchEvent(new CustomEvent('fakulteti:account-alert-settings',{detail:snapshot()}));
  const send=command=>root.fakultetiAndroid?.send(command);
  async function sync(){
    if(!api.policy)return;
    if(!policy()){send('account-alerts-clear');return;}
    if(!supported()||read().enabled===false){if(supported())send('account-alerts-clear');emit();return;}
    if(syncing)return syncing;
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
      send('account-alerts-sync:'+JSON.stringify(saved.grant));send('account-alerts-ready:'+saved.grant.deviceId);send('account-alerts-state');error='';emit();
    }catch{error='Njoftimet nuk u lidhën. Provo përsëri me internet.';emit();}})().finally(()=>{syncing=null;});
    return syncing;
  }
  async function enable(){
    write({...read(),enabled:true});
    if(supported()){
      if(policy()&&!state.permission)send('account-alerts-permission');
      await sync();return;
    }
    try{
      if(root.fakultetiFlutter?.requestReminders){await root.fakultetiFlutter.requestReminders();return;}
      if(!root.Notification){error=root.fakultetiAndroid?'Përditëso APK-në për njoftimet e llogarisë.':'Për njoftime përdor app-in e instaluar në telefon.';emit();return;}
      const result=await root.Notification.requestPermission();
      if(result==='granted'){
        root.dispatchEvent(new Event('fakulteti:reminder-settings'));
        await root.navigator.serviceWorker?.register?.('./sw.js');
      }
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
  root.FakultetiAccountAlertsSettings=function AccountAlertsSettings({compact=false}={}){
    const h=root.React.createElement,value=useState(),[busy,setBusy]=root.React.useState(false);if(!policy())return null;
    const change=async action=>{setBusy(true);try{await action();}finally{setBusy(false);}};
    const needsPermission=!value.permission||(value.supported&&!value.enabled);
    const errorLabel=value.error&&h('small',{role:'alert'},value.error);
    const action=label=>value.native&&!value.supported
      ? h('a',{href:'https://github.com/grenthoxha/fakulteti-online/releases/download/v1.0.13-android-preview/Fakulteti-Online.apk'},'Përditëso APK-në për njoftime')
      : h('button',{type:'button',className:compact?'approval-text-button':undefined,disabled:busy,onClick:()=>change(enable)},busy?'Po lidhen njoftimet…':label);
    if(compact)return needsPermission||!value.wanted?h('div',{className:'account-alert-wait-action'},action('Më njofto kur të aprovohem'),errorLabel):null;
    return h('div',{className:'account-alert-settings'},
      h('label',null,h('input',{type:'checkbox',checked:value.wanted,disabled:busy,onChange:()=>change(value.wanted?disable:enable)}),'Përditësimet e llogarisë'),
      value.wanted&&needsPermission&&action(value.permission?'Lidh njoftimet':'Lejo njoftimet'),
      h('small',null,value.supported?'Aprovimi dhe ndryshimet e qasjes, edhe kur APK-ja është e mbyllur.':'Në browser njoftimet e llogarisë kontrollohen ndërsa app-i është i hapur.'),errorLabel);
  };
})(window);
