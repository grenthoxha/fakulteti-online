// Both Pages URLs and the local HTML use the same checked-in build.
type Workspace = {FakultetiWorkspaceApp: typeof App};
declare const React: any, ReactDOM: any, AppErrorBoundary: any, App: any;
declare function mountEntry(application: typeof App): void;
declare const CORE_URL: string;

const preventClipboardTransfer = (event: Event) => event.preventDefault();
document.addEventListener('copy', preventClipboardTransfer, true);
document.addEventListener('cut', preventClipboardTransfer, true);
document.addEventListener('contextmenu', event => {
  const target = event.target;
  if (!(target instanceof Element) || !target.closest('input,textarea,[contenteditable]:not([contenteditable="false"])')) {
    event.preventDefault();
  }
}, true);

const classic = (url: string) => new Promise<void>((resolve, reject) => {
  const script = document.createElement('script');
  script.src = url;
  script.onload = () => resolve();
  script.onerror = () => { script.remove(); reject(new Error('Ngarkimi i aplikacionit dështoi.')); };
  document.head.appendChild(script);
});
function launchMark() {
  return React.createElement('main',{className:'approval-launch',role:'status','aria-label':'Po ngarkohet Fakulteti'},
    React.createElement('div',{className:'approval-launch-mark'},
      React.createElement('img',{src:document.documentElement.classList.contains('dark')?'./assets/fakulteti-online-logo-dark-192.png':'./assets/fakulteti-online-logo-192.png',width:80,height:80,alt:''})));
}
let workspace: Promise<{default:typeof App}> | undefined;
function loadWorkspace() {
  return workspace ||= classic(CORE_URL).then(()=>({default:(window as unknown as Workspace).FakultetiWorkspaceApp}));
}
const WorkspaceEntry = React.lazy(loadWorkspace);
function DeferredWorkspace(props: object) {
  return React.createElement(React.Suspense,{fallback:launchMark()},React.createElement(WorkspaceEntry,props));
}
// Approved accounts mount the existing gate after its bridges and refresh callback are registered.
if ((window as any).FakultetiLocalAccounts.current()) {
  loadWorkspace().then(({default:app})=>mountEntry(app),()=>mountEntry(DeferredWorkspace));
} else {
  mountEntry(DeferredWorkspace);
}
