/* Verified administrator only. APK background checks are separate from study reminders. */
(function(root){
  'use strict';
  const api=root.FakultetiApprovals,accounts=root.FakultetiLocalAccounts,KEY='u_admin_alerts_v1';
  if(!api||!accounts)return;
  let syncing=null,state={enabled:false,registered:false,permission:false},error='';
  const supported=()=>Boolean(root.fakultetiAndroid?.adminApprovalsSupported);
  const read=()=>{try{return JSON.parse(accounts.storage.getItem(KEY)||'{}');}catch{return {};}};
  const write=value=>accounts.storage.setItem(KEY,JSON.stringify(value));
  const emit=()=>root.dispatchEvent(new CustomEvent('fakulteti:admin-alerts',{detail:snapshot()}));
  const snapshot=()=>({...state,...(!supported()&&root.Notification?{enabled:read().enabled!==false&&root.Notification.permission==='granted',permission:root.Notification.permission==='granted'}:{}),supported:supported(),wanted:read().enabled!==false,error});
  const send=command=>root.fakultetiAndroid?.send(command);
  async function sync(requestPermission=false){
    if(!api.policy)return; // Keep a cold notification tap until the account has been verified.
    if(!api.isAdmin()){send('approval-alerts-clear');state={enabled:false,registered:false,permission:false};emit();return;}
    if(!supported()){emit();return;}
    if(read().enabled===false){send('approval-alerts-clear');emit();return;}
    if(syncing){await syncing;if(requestPermission&&api.isAdmin())send('approval-alerts-permission');return;}
    const accountId=accounts.current()?.id;
    syncing=(async()=>{
      try{
        let saved=read();
        if(!saved.grant||saved.grant.expires<Date.now()+86400000){
          const grant=await api.alertsEnroll();
          if(!/^[a-f0-9]{64}$/.test(grant.deviceId)||!/^[a-f0-9]{64}$/.test(grant.token)||!Number.isSafeInteger(grant.expires))throw Error('INVALID_GRANT');
          if(!api.isAdmin()||accounts.current()?.id!==accountId||read().enabled===false)return;
          saved={enabled:true,grant};write(saved);
        }
        if(!api.isAdmin()||accounts.current()?.id!==accountId)return;
        send('approval-alerts-sync:'+JSON.stringify(saved.grant));
        send('approval-alerts-ready:'+saved.grant.deviceId);
        send('approval-alerts-state');
        if(requestPermission)send('approval-alerts-permission');
        error='';emit();
      }catch{error='Lidhja e njoftimeve nuk u krye. Provo përsëri me internet.';emit();}
    })().finally(()=>{syncing=null;});
    return syncing;
  }
  async function enable(){write({...read(),enabled:true});if(!supported()&&root.Notification){try{await root.Notification.requestPermission();}catch{}emit();return;}await sync(true);}
  async function disable(){write({enabled:false});state={enabled:false,registered:false,permission:state.permission};send('approval-alerts-clear');emit();try{await api.alertsRevoke();}catch{}}
  root.addEventListener('fakulteti:approval',()=>sync());
  root.addEventListener('fakulteti:android-ready',()=>sync());
  root.addEventListener('fakulteti:approval-alerts-state',event=>{if(!api.isAdmin())return;state=event.detail||{};emit();});
  root.addEventListener('fakulteti:approval-alerts-open',event=>{
    if(api.isAdmin()&&event.detail===read().grant?.deviceId){root.dispatchEvent(new CustomEvent('fakulteti:manage-accounts'));}
  });
  root.addEventListener('fakulteti:requests-updated',()=>{if(api.isAdmin()&&read().enabled!==false&&supported())send('approval-alerts-check');});
  root.addEventListener('fakulteti:cloud-signout',()=>{const wasAdmin=api.isAdmin();send('approval-alerts-clear');write({enabled:read().enabled!==false});state={enabled:false,registered:false,permission:false};if(wasAdmin)api.alertsRevoke().catch(()=>{});});
  root.FakultetiAdminAlerts={sync,enable,disable,snapshot};
  root.FakultetiAdminAlertsControl=function AdminAlertsControl(){
    const h=root.React.createElement,[value,setValue]=root.React.useState(snapshot),[busy,setBusy]=root.React.useState(false);
    root.React.useEffect(()=>{const update=()=>setValue(snapshot());root.addEventListener('fakulteti:admin-alerts',update);sync();return()=>root.removeEventListener('fakulteti:admin-alerts',update);},[]);
    if(!api.isAdmin())return null;
    const toggle=async()=>{setBusy(true);try{await(value.enabled?disable():enable());}finally{setBusy(false);setValue(snapshot());}};
    const description=value.supported
      ? (value.enabled?'Aktive · Gjatë përdorimit kontrollohen çdo 5 sekonda; me APK-në të mbyllur rreth çdo 15 minuta.':'Lejo njoftimet për kërkesat dhe hyrjet e reja.')
      : root.Notification?'Në browser, njoftimet merren gjatë përdorimit. Për punë në sfond përdor APK-në.':'Për këtë mundësi nevojitet APK-ja 1.0.13 ose më e re.';
    const apkUrl='https://github.com/grenthoxha/fakulteti-online/releases/download/v1.0.13-android-preview/Fakulteti-Online.apk';
    return h('div',{className:'approval-alert-settings'},
      h('span',{className:'approval-alert-icon','aria-hidden':true},h('svg',{viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round'},h('path',{d:'M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12h4'}))),
      h('div',{className:'approval-alert-copy'},h('strong',null,'Njoftimet në telefon'),h('p',null,description),value.error&&h('p',{role:'alert',className:'approval-error'},value.error)),
      h('div',{className:'approval-alert-actions'},
        (value.supported||root.Notification)?h('button',{type:'button',className:'approval-secondary',disabled:busy,onClick:toggle,'aria-pressed':value.enabled},busy?'Po lidhet…':value.enabled?'Ndali':'Aktivizo'):h('a',{className:'approval-secondary',href:apkUrl},'Përditëso APK-në'),
        value.supported&&!root.fakultetiAndroid?.adminAccessSupported&&h('a',{className:'approval-secondary approval-alert-upgrade',href:apkUrl},'Përditëso për njoftimet e hyrjeve')));
  };
})(window);
