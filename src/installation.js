const UNIT_INSTALL_URL = 'https://grenthoxha.github.io/fakulteti-online/?install=1';
const UNIT_ANDROID_APK = Object.freeze({ version: '1.0.13', url: 'https://github.com/grenthoxha/fakulteti-online/releases/download/v1.0.13-android-preview/Fakulteti-Online.apk' });
const getUnitInstallContext = (nav = navigator) => {
  const ua = String(nav.userAgent || '');
  const ios = /iPhone|iPad|iPod/i.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const os = ios ? 'ios' : /Android/i.test(ua) ? 'android' : 'desktop';
  const browser = nav.brave?.isBrave || /Brave/i.test(ua) ? 'Brave' : /SamsungBrowser/i.test(ua) ? 'Samsung Internet' : /Edg/i.test(ua) ? 'Edge' : /Firefox|FxiOS/i.test(ua) ? 'Firefox' : /OPR|OPiOS|Opera/i.test(ua) ? 'Opera' : /Chrome|CriOS/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : 'Tjetër';
  return { os, browser };
};
const getUnitInstallBrowsers = os => os === 'android' ? ['Brave','Chrome','Edge','Firefox','Samsung Internet','Opera','Tjetër'] : ['Brave','Chrome','Safari','Edge','Firefox','Opera','Tjetër'];
const getUnitInstallSteps = ({ os, browser }, en = false) => {
  const t = (sq, english) => en ? english : sq;
  if (os === 'ios') return {
    title: `${browser} · iPhone / iPad`,
    steps: [t(`Hape linkun online në ${browser}.`,`Open the online link in ${browser}.`),t('Hap menynë Share / Ndaj. Në Brave mund të jetë brenda menysë ⋯.','Open Share. In Brave it may be inside the ⋯ menu.'),t('Zgjidh “Add to Home Screen”, aktivizo “Open as Web App” nëse shfaqet dhe prek “Add”.','Choose “Add to Home Screen”, enable “Open as Web App” if shown, then tap “Add”.')],
    note: t('Nëse browser-i nuk e ofron këtë opsion, hape të njëjtin link në Safari.','If this browser does not offer that option, open the same link in Safari.')
  };
  if (os === 'android') return {
    title: `${browser} · Android`,
    steps: [t(`Hape linkun online në ${browser}, jashtë browser-it të një aplikacioni tjetër.`,`Open the online link in ${browser}, outside another app’s built-in browser.`),t('Prek menynë ⋮ ose ☰ të browser-it.','Tap the browser’s ⋮ or ☰ menu.'),t('Zgjidh “Install app” / “Instalo aplikacionin” ose “Add to Home screen”, pastaj konfirmo “Install” / “Add”.','Choose “Install app” or “Add to Home screen”, then confirm “Install” / “Add”.')],
    note: t('Emërtimi dhe mënyra e shtimit varen nga browser-i; disa krijojnë shkurtore në ekranin kryesor.','The label and installation method depend on the browser; some create a Home Screen shortcut.')
  };
  return {
    title: browser,
    steps: browser === 'Safari' ? [t('Hap menynë “File”.','Open the File menu.'),t('Zgjidh “Add to Dock” dhe konfirmo.','Choose “Add to Dock” and confirm.')] : [t('Hap menynë e browser-it.','Open the browser menu.'),t('Kërko “Install app”, “Install page as app” ose “Apps”. Mund të gjendet te “Save and share”.','Look for “Install app”, “Install page as app” or “Apps”. It may be under “Save and share”.'),t('Konfirmo instalimin në dritaren e browser-it.','Confirm installation in the browser dialog.')],
    note: t('Nëse instalimi nuk ofrohet, përdor opsionin e browser-it për shkurtore ose bookmark.','If installation is unavailable, use the browser’s shortcut or bookmark option.')
  };
};
const UnitInstallState = (() => {
  let prompt = null, installed = false, preparing = null, workerReady = false;
  let installRequest = false;
  try { installRequest = new URL(window.location.href).searchParams.get('install') === '1'; } catch {}
  const subscribers = new Set();
  const isStandalone = () => Boolean(installed || window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
  const snapshot = () => ({ standalone: isStandalone(), available: Boolean(prompt), workerReady });
  const notify = () => subscribers.forEach(fn => fn(snapshot()));
  const prepare = () => {
    if (window.location?.protocol !== 'https:' || !navigator.serviceWorker) return Promise.resolve(null);
    if (!preparing) preparing = navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(async registration => { await navigator.serviceWorker.ready; workerReady = true; notify(); return registration; }).catch(() => { preparing = null; return null; });
    return preparing;
  };
  window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); prompt = event; notify(); });
  window.addEventListener('appinstalled', () => { installed = true; window.FakultetiInstalledEntry?.remember(); prompt = null; notify(); });
  return {
    isStandalone, snapshot, prepare,
    canInstall: () => Boolean(prompt),
    takeInstallRequest: () => { const requested = installRequest && !isStandalone(); installRequest = false; return requested; },
    subscribe: fn => { subscribers.add(fn); return () => subscribers.delete(fn); },
    async install() {
      if (!prompt) return false;
      const event = prompt; prompt = null; notify();
      await event.prompt();
      const accepted = (await event.userChoice).outcome === 'accepted';
      return accepted;
    }
  };
})();
function UnitInstallButton({ className = '', uiLanguage = 'sq', variant = 'row' }) {
  const h = React.createElement;
  const [open, setOpen] = useState(UnitInstallState.takeInstallRequest);
  const [state, setState] = useState(UnitInstallState.snapshot);
  const [dismissed, setDismissed] = useState(() => { try { return sessionStorage.getItem('u_install_hint_hidden') === '1'; } catch { return false; } });
  const [context, setContext] = useState(getUnitInstallContext);
  const [copyNotice, setCopyNotice] = useState('');
  const en = uiLanguage === 'en', t = (sq, english) => en ? english : sq;
  useEffect(() => { const unsubscribe = UnitInstallState.subscribe(setState); UnitInstallState.prepare(); return unsubscribe; }, []);
  const shareIcon = h('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:'M12 3v12M7 10l5 5 5-5M5 17v4h14v-4'}));
  const install = async () => {
    if (UnitInstallState.canInstall()) { try { if (await UnitInstallState.install()) { setOpen(false); return; } } catch {} }
    setOpen(true); UnitInstallState.prepare();
  };
  const dismiss = () => { setDismissed(true); try { sessionStorage.setItem('u_install_hint_hidden','1'); } catch {} };
  const copy = async () => {
    try { await navigator.clipboard.writeText(UNIT_INSTALL_URL); setCopyNotice(t('Linku u kopjua.','Link copied.')); }
    catch { setCopyNotice(t('Mbaje shtypur linkun për ta kopjuar.','Press and hold the link to copy it.')); }
  };
  const instructions = getUnitInstallSteps(context,en);
  const buttonProps = { type:'button', onClick:context.os === 'android' ? () => setOpen(true) : install, 'data-native-install': String(state.available), 'data-install-worker':state.workerReady?'ready':'pending', 'aria-haspopup':'dialog' };
  const entry = variant === 'banner'
    ? (!state.standalone && !dismissed && h('div',{className:'app-install-banner card-surface border border-default rounded-2xl px-3 py-2 flex items-center gap-3 text-left '+className},
      h('img',{src:'./assets/apple-touch-icon.png',alt:'',className:'w-9 h-9 rounded-xl shrink-0'}),
      h('div',{className:'flex-1 min-w-0'},h('div',{className:'text-sm font-semibold text-primary'},t('Fakulteti si aplikacion','Fakulteti as an app')),h('div',{className:'text-xs text-secondary'},`${context.browser} · ${context.os==='android'?'Android':context.os==='ios'?'iPhone / iPad':t('Kompjuter','Desktop')}`)),
      h('button',{...buttonProps,className:'min-h-10 px-3 rounded-xl bg-brand-600 text-white text-sm font-semibold shrink-0'},t('Instalo','Install')),
      h('button',{type:'button',onClick:dismiss,'aria-label':t('Mshef sugjerimin e instalimit','Dismiss installation suggestion'),className:'w-7 h-9 text-secondary shrink-0'},'×')))
    : h('button',{...buttonProps,className,disabled:state.standalone},shareIcon,h('span',{className:'flex-1'},state.standalone?t('Aplikacioni është instaluar','App is installed'):t('Instalo aplikacionin','Install app')),!state.standalone&&h('span',{className:'text-xs text-secondary'},context.browser));
  return h(React.Fragment,null,entry,variant !== 'banner' && context.os !== 'ios' && h('a',{href:UNIT_ANDROID_APK.url,download:'Fakulteti.apk',className:className+' app-apk-download','aria-label':t('Shkarko Fakulteti për Android (APK)','Download Fakulteti for Android (APK)')},shareIcon,h('span',{className:'flex-1'},t('Shkarko për Android','Download for Android')),h('span',{className:'text-xs text-secondary'},'APK · '+UNIT_ANDROID_APK.version)),open&&h(ModalPortal,null,h('div',{
    role:'dialog','aria-modal':'true','aria-labelledby':'install-app-title',className:'fixed inset-0 z-[110] bg-black/45 backdrop-blur-sm flex items-center justify-center p-4',onClick:()=>setOpen(false)
  },h('section',{className:'modal-bg w-full max-w-sm max-h-[calc(100dvh-32px)] overflow-y-auto rounded-3xl border border-default p-5 shadow-2xl',onClick:event=>event.stopPropagation()},
    h('div',{className:'flex items-center gap-3 mb-4'},h('img',{src:'./assets/apple-touch-icon.png',alt:'',className:'w-11 h-11 rounded-xl border border-default'}),h('h2',{id:'install-app-title',className:'flex-1 text-lg font-bold text-primary'},t('Instalo Fakulteti','Install Fakulteti')),h('button',{type:'button',onClick:()=>setOpen(false),'aria-label':t('Mbyll instalimin','Close installation'),className:'w-8 h-8 rounded-full hover-surface text-secondary shrink-0'},'×')),
    context.os !== 'ios' && h(React.Fragment,null,
      h('a',{href:UNIT_ANDROID_APK.url,download:'Fakulteti.apk',className:'app-apk-option','aria-label':t('Shkarko Fakulteti për Android (APK)','Download Fakulteti for Android (APK)')},shareIcon,h('span',{className:'flex-1 min-w-0'},h('span',{className:'app-apk-title'},t('Shkarko për Android','Download for Android')),h('span',{className:'app-apk-version'},'APK · '+UNIT_ANDROID_APK.version))),
      h('p',{className:'app-apk-hint'},t('Pas shkarkimit, hape skedarin APK në telefon për ta instaluar.','After downloading, open the APK file on your phone to install it.'))),
    h('div',{className:'grid grid-cols-2 gap-2 mb-4'},
      h('label',{className:'text-xs text-secondary'},t('Pajisja','Device'),h('select',{value:context.os,onChange:event=>{const os=event.target.value;setContext(current=>({...current,os,browser:getUnitInstallBrowsers(os).includes(current.browser)?current.browser:(os==='ios'?'Safari':'Chrome')}));},className:'block w-full mt-1 min-h-10 input-bg border border-default rounded-xl px-2 text-sm text-primary','aria-label':t('Pajisja për instalim','Installation device')},h('option',{value:'android'},'Android'),h('option',{value:'ios'},'iPhone / iPad'),h('option',{value:'desktop'},t('Kompjuter','Desktop')))),
      h('label',{className:'text-xs text-secondary'},'Browser',h('select',{value:context.browser,onChange:event=>setContext(current=>({...current,browser:event.target.value})),className:'block w-full mt-1 min-h-10 input-bg border border-default rounded-xl px-2 text-sm text-primary','aria-label':t('Browser-i për instalim','Installation browser')},getUnitInstallBrowsers(context.os).map(name=>h('option',{key:name,value:name},name))))),
    h('h3',{className:'text-sm font-semibold text-primary mb-2'},instructions.title),
    h('ol',{className:'list-decimal pl-5 space-y-2 text-sm text-secondary leading-6'},instructions.steps.map((step,index)=>h('li',{key:index},step))),
    h('p',{className:'text-xs text-secondary leading-5 mt-3'},instructions.note),
    window.location.protocol!=='https:' && h('a',{href:UNIT_INSTALL_URL,target:'_blank',rel:'noopener',className:'flex justify-center min-h-11 items-center rounded-xl bg-brand-600 text-white font-semibold mt-3'},t('Hap linkun online të instalimit','Open the online installation link')),
    h('div',{className:'mt-4 pt-3 border-t border-default'},h('a',{href:UNIT_INSTALL_URL,className:'block text-xs text-brand-600 dark:text-brand-300 break-all',target:'_blank',rel:'noopener'},UNIT_INSTALL_URL),h('button',{type:'button',onClick:copy,className:'w-full min-h-10 mt-2 rounded-xl input-bg border border-default text-primary text-sm font-semibold'},t('Kopjo linkun për browser','Copy browser link')),h('p',{className:'text-xs text-secondary mt-1',role:'status','aria-live':'polite'},copyNotice)),
    state.available&&h('button',{type:'button',onClick:install,className:'w-full min-h-11 mt-3 rounded-xl bg-brand-600 text-white font-semibold'},t('Instalo në këtë pajisje','Install on this device')),
    h('button',{type:'button',onClick:()=>setOpen(false),className:'w-full min-h-10 mt-2 rounded-xl text-secondary text-sm font-semibold'},t('Mbyll','Close'))))));
}
