/* Entry UX for phones; account permissions remain enforced by the server. */
(function(root){
  'use strict';
  function isTV(nav){return /FakultetiTV|MIBOX|MiTV|AndroidTV|GoogleTV|Nexus Player|SmartTV|SMART-TV|HbbTV|(?:Tizen.*TV|TV.*Tizen)|Web0?S|webOS|NetCast|Android TV|Google TV|AppleTV|Apple TV|tvOS|BRAVIA|\bAFT[A-Z0-9]+\b|Roku|CrKey|Chromecast|Viera|\bDTV\b|TV Safari/i.test(String(nav?.userAgent||''));}
  function isPhone(nav){
    const ua=String(nav?.userAgent||'');
    if(isTV(nav))return false;
    if(/iPhone|iPod/i.test(ua))return true;
    return /Android/i.test(ua)&&(/Mobile/i.test(ua)||nav?.userAgentData?.mobile===true);
  }
  const allowed=isPhone(root.navigator);
  root.document.documentElement.setAttribute('data-phone-entry',allowed?'allowed':'blocked');
  const publicURL='https://grenthoxha.github.io/fakulteti-online/';
  function canOpen(nav,policy,verifiedAdminId){return !isTV(nav)&&(isPhone(nav)||Boolean(verifiedAdminId&&policy?.id===verifiedAdminId&&policy.status==='approved'&&policy.isAdmin===true));}
  function PhoneEntry({onAdmin,onRetry,busy=false,administratorAccount=false,adminLink,verificationError}={}){
    const h=root.React.createElement,[copied,setCopied]=root.React.useState(false),[copyError,setCopyError]=root.React.useState(false);
    const television=isTV(root.navigator);
    const verifyAdmin=!television&&administratorAccount;
    const copy=async()=>{try{await root.navigator.clipboard.writeText(publicURL);setCopied(true);setCopyError(false);}catch{setCopyError(true);}};
    return h('main',{className:'phone-entry-page'},h('section',{className:'phone-entry-card','aria-labelledby':'phone-entry-title'},
      h('div',{className:'phone-entry-brand'},h('img',{src:'./assets/fakulteti-online-logo-192.png',alt:'',width:38,height:38}),h('span',null,'Fakulteti')),
      h('div',{className:'phone-entry-device','aria-hidden':true},h('svg',{viewBox:'0 0 96 128',fill:'none'},h('rect',{x:16,y:5,width:64,height:116,rx:16,stroke:'currentColor',strokeWidth:3}),h('path',{d:'M37 14h22M39 111h18',stroke:'currentColor',strokeWidth:3,strokeLinecap:'round'}),h('path',{d:'m35 62 10 10 19-23',stroke:'currentColor',strokeWidth:4,strokeLinecap:'round',strokeLinejoin:'round'}))),
      h('h1',{id:'phone-entry-title'},television?'TV-ja nuk mbështetet':verifyAdmin?'Verifiko administrimin':'Kthehu në telefon'),
      h('p',{className:'phone-entry-description'},television?'Fakulteti nuk hapet në TV. Vazhdo në telefon ose, për administrim, në kompjuter.':verifyAdmin?(adminLink?'Je kyçur. Lidhe këtë pajisje për të hapur administrimin.':'Je kyçur. Qasja e administratorit kontrollohet online.'):'Për studentët, hape Fakulteti në Android ose iPhone. Administratori mund të hyjë edhe nga kjo pajisje.'),
      verifyAdmin?adminLink:h('div',{className:'phone-entry-link'},h('span',null,'Hape këtë adresë në telefon'),h('p',null,'grenthoxha.github.io/fakulteti-online/')),
      !verifyAdmin&&h('button',{type:'button',onClick:copy,className:'phone-entry-copy'},copied?'Linku u kopjua':'Kopjo linkun'),
      verifyAdmin&&verificationError&&h('p',{className:'phone-entry-feedback approval-error',role:'alert'},verificationError),
      !television&&onRetry&&h('button',{type:'button',onClick:onRetry,disabled:busy,className:'phone-entry-admin'},busy?'Po verifikohet…':'Verifiko qasjen e administratorit'),
      !television&&onAdmin&&h('button',{type:'button',onClick:onAdmin,disabled:busy,className:'phone-entry-admin'},verifyAdmin?'Hyr me llogari tjetër':'Hyr si administrator'),
      !verifyAdmin&&h('p',{className:'phone-entry-feedback',role:'status'},copyError?'Mund ta kopjosh adresën më sipër.':copied?'Tani hape linkun në telefon.':'Android · iPhone')));
  }
  function Entry({App:Application}){
    const h=root.React.createElement,television=isTV(root.navigator),[adminLogin,setAdminLogin]=root.React.useState(()=>!television&&!allowed&&Boolean(root.FakultetiLocalAccounts?.current()));
    if(television)return h(PhoneEntry);
    const account=root.FakultetiLocalAccounts?.current();
    if(!allowed&&!adminLogin)return h(PhoneEntry,{onAdmin:()=>setAdminLogin(true)});
    if(account)return h(root.FakultetiApprovalGate,null,h(Application));
    return h(root.FakultetiLocalAuthView,{administratorOnly:!allowed,onBack:!allowed?()=>setAdminLogin(false):undefined});
  }
  root.FakultetiPhoneEntry=Object.freeze({allowed,isPhone,isTV,canOpen,Entry,View:PhoneEntry});
})(window);
