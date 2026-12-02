const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'fakulteti-online.html'),'utf8');
let checks=0;const ok=(value,label)=>{assert(value,label);checks++;};
const h=(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(x=>x!=null&&x!==false)});
const nodes=t=>t&&typeof t==='object'?[t,...t.children.flatMap(nodes)]:[],text=t=>t&&typeof t==='object'?t.children.map(text).join(''):String(t??'');
const tick=()=>new Promise(setImmediate);
function fixture(){
 const requests=[],removed=[],React={createElement:h,Fragment:'Fragment'};
 const document={currentScript:{src:'file:///C:/faculty/assets/course-materials.js'},createElement:()=>({remove(){removed.push(this);}}),head:{appendChild:script=>requests.push(script)}};
 const window={React,FakultetiMaterialReader:{safePreview:file=>file.preview?.path?'https://example.test/preview':''}};
 const c=vm.createContext({window,document,URL,Map,Promise,setTimeout,clearTimeout});
 for(const file of ['course-materials-index.js','course-materials.js'])vm.runInContext(fs.readFileSync(path.join(root,'assets',file),'utf8'),c);
 return {requests,removed,React,c,api:window.FakultetiCourseMaterials,index:window.FakultetiCourseMaterialsIndex.courses,
  complete(script){const id=new URL(script.src).pathname.split('/').at(-1);vm.runInContext(fs.readFileSync(path.join(root,'assets/course-materials',id),'utf8'),c);script.onload();}};
}
function mount(env,props){
 let cursor=0;const hooks=[];
 return {render(){cursor=0;Object.assign(env.React,{
  useState:initial=>{const k=cursor++;if(!(k in hooks))hooks[k]={value:typeof initial==='function'?initial():initial};return[hooks[k].value,value=>{hooks[k].value=typeof value==='function'?value(hooks[k].value):value;}];},
  useMemo:fn=>fn(),useEffect:(fn,deps)=>{const k=cursor++;if(!(k in hooks)||deps.some((v,i)=>v!==hooks[k].deps[i])){hooks[k]?.cleanup?.();hooks[k]={deps,cleanup:fn()};}}
 });return env.api.useSearch(props);},close(){for(const hook of hooks)hook.cleanup?.();}};
}
(async()=>{
 const env=fixture(),ids=Object.keys(env.index).filter(id=>env.index[id].count),props={enabled:false,courseIds:ids,query:''},screen=mount(env,props);
 let state=screen.render();ok(env.requests.length===0&&!state.loading,'opening app does not load material catalogues');
 props.enabled=true;props.query='PDF';state=screen.render();
 ok(env.requests.length===4,'at most four catalogue requests start concurrently');
 const handled=new Set();
 while(handled.size<ids.length){
  const batch=env.requests.filter(script=>!handled.has(script));ok(batch.length>0&&batch.length<=4,'each loading batch stays bounded');
  for(const script of batch){handled.add(script);env.complete(script);}await tick();state=screen.render();
 }
 await tick();state=screen.render();
 ok(!state.loading&&!state.failed&&env.requests.length===ids.length,'all populated catalogues finish loading');
 ok(state.items.length>20&&new Set(state.items.map(item=>item.courseId)).size>5,'search finds files across multiple courses and semesters');
 ok(state.items.every(item=>item.selection.files[item.selection.start].mime==='application/pdf'),'PDF query matches the actual file format');
 ok(env.requests.every(script=>script.src.includes('/course-materials/')&&script.src.endsWith('.js?v=20261124-programme-2026-1')),'only catalogue metadata loads, not documents, previews or Drive pages');
 const count=env.requests.length;props.query='agresioni';state=screen.render();
 ok(state.items.some(item=>item.title.toLowerCase().includes('agresion')),'material title is searchable without first visiting its course');
 props.query='Literature';state=screen.render();ok(state.items.length>0&&state.items.every(item=>item.selection.category==='literature'),'Albanian category search accepts omitted accents');
 props.query='psikologji sociale';state=screen.render();ok(state.items.length>0&&state.items.every(item=>/sociale/i.test(env.index[item.courseId].title)),'course names find their materials');
 ok(env.requests.length===count,'typing reuses loaded catalogues');
 props.courseIds=[ids[0]];props.query='PDF';state=screen.render();ok(state.items.every(item=>item.courseId===ids[0]),'scope changes immediately hide other courses even if previously cached');
 props.courseIds=[];state=screen.render();ok(!state.items.length&&!state.loading,'no course permission produces no material results');
 props.enabled=false;state=screen.render();ok(!state.items.length,'closing search clears the visible result set');screen.close();

 const galleryCourse='up_psi_03_01',data=await env.api.load(galleryCourse),gallery=env.api.buildEntries(data.files).find(item=>item.kind==='gallery');
 const target=gallery.files.at(-1),query=target.title;
 const found=env.api.searchEntries([galleryCourse],query).find(item=>item.selection.id===gallery.id);
 ok(found&&found.selection.files[found.selection.start].id===target.id,'searching a photo opens its matching position inside the original album');
 const writes=[],store={getItem:()=>null,setItem:(k,v)=>writes.push([k,JSON.parse(v)])},close=()=>{};
 const viewer=env.api.SearchViewer({result:found,onClose:close,storage:store,Portal:'Portal'});
 ok(viewer.type===env.api.Viewer&&viewer.props.selection===found.selection&&viewer.props.onClose===close&&viewer.props.Portal==='Portal','result uses the existing app reader with gallery, zoom and fullscreen behavior');
 viewer.props.onVisit(target);ok(writes[0][1][galleryCourse]===target.id,'reader progress uses the supplied account store');
 ok(!nodes(viewer).some(node=>node.type==='a'||node.props.download),'global results add no download action');

 const failure=fixture(),fp={enabled:true,courseIds:[ids[0]],query:'PDF'},failedScreen=mount(failure,fp);failedScreen.render();failure.requests[0].onerror();await tick();let failed=failedScreen.render();
 ok(failed.failed===1&&!failed.loading,'failed metadata request has an honest error state');failed.retry();failedScreen.render();ok(failure.requests.length===2,'retry starts the missing catalogue again');failure.complete(failure.requests[1]);await tick();failed=failedScreen.render();ok(!failed.failed&&failed.items.length>0,'retry recovers real results');failedScreen.close();
 const cancelled=fixture(),cp={enabled:true,courseIds:ids,query:'PDF'},cancelledScreen=mount(cancelled,cp);cancelledScreen.render();cp.enabled=false;cancelledScreen.render();for(const script of [...cancelled.requests])cancelled.complete(script);await tick();ok(cancelled.requests.length===4&&!cancelledScreen.render().items.length,'closing search stops queued catalogue requests and late UI results');cancelledScreen.close();

 const actions=[],selectedCourse={id:galleryCourse,title:'Psikologji sociale'},result=found;
 const start=html.indexOf('  const buildSearchGroups ='),end=html.indexOf('  const renderHeaderSearchInput =',start);
 const c=vm.createContext({search:'PDF',unitFold:s=>String(s).toLowerCase(),searchableCourses:[],courseVideoFeed:[],UNIT_UI_ICONS:{},courseMaterialSearch:{items:[result]},materialSearchCourses:[selectedCourse],window:{FakultetiApprovals:{can:()=>true}},openCourseSection:(...args)=>actions.push(args),setGlobalMaterialResult:value=>actions.push(value)});
 vm.runInContext(html.slice(start,end)+'this.groups=buildSearchGroups;',c);const material=c.groups().find(group=>group.id==='materials').items[0];material.action();
 ok(actions[0][0]===selectedCourse&&actions[0][1]==='materials'&&actions[1]===result,'selecting a result opens the matching course material page and exact reader selection');
 actions.length=0;c.window.FakultetiApprovals.can=()=>false;material.action();ok(!actions.length,'result click rechecks course permission');
 const gate=html.slice(html.indexOf('  const materialSearchCourses ='),html.indexOf('  const hour =',html.indexOf('  const materialSearchCourses =')));
 ok(gate.includes('retainedEnrolledCourseIds')&&gate.includes("can('courses')")&&gate.includes('instructorCourseIds'),'search keeps student enrollment, instructor and course permission boundaries');
 ok(html.includes("g.items.slice(0, searchMaterialLimit)")&&html.includes('setSearchMaterialLimit(value => value + 36)'),'large material result lists stay bounded with a show-more action');
 const rows=Array.from({length:80},(_,i)=>({key:'resource_'+i,title:'Material '+i,sub:'PDF · Lënda',action(){}}));
 const panel=vm.createContext({React:{createElement:h,Fragment:'Fragment'},search:'PDF',searchFilter:'materials',searchMaterialLimit:36,recentSearches:[],courseMaterialSearch:{loading:false,failed:0},buildSearchGroups:()=>[{id:'materials',label:'Materiale',items:rows}],unitUiIcon:()=>null,UNIT_UI_ICONS:{},closeSearchPage(){},setSearchFilter(){},rememberSearch(){},setSearchMaterialLimit:fn=>{panel.searchMaterialLimit=fn(panel.searchMaterialLimit);}});
 const ps=html.indexOf('  const renderSearchPage ='),pe=html.indexOf('  /* ── 11',ps);vm.runInContext(html.slice(ps,pe)+'this.render=renderSearchPage;',panel);
 let rendered=panel.render();ok(nodes(rendered).filter(node=>rows.some(row=>row.key===node.props.key)).length===36,'material filter initially renders only 36 results');
 nodes(rendered).find(node=>node.type==='button'&&text(node).startsWith('Shiko më shumë')).props.onClick();rendered=panel.render();ok(nodes(rendered).filter(node=>rows.some(row=>row.key===node.props.key)).length===72,'show-more exposes the next results without replacing the page');
 panel.courseMaterialSearch={loading:true,failed:0};panel.buildSearchGroups=()=>[];ok(text(panel.render()).includes('Po kontrollohen materialet')&&!text(panel.render()).includes('Asnjë rezultat'),'loading does not show a false empty result');
 let retried=0;panel.courseMaterialSearch={loading:false,failed:1,retry:()=>retried++};rendered=panel.render();nodes(rendered).find(node=>node.type==='button'&&text(node)==='Provo përsëri').props.onClick();ok(retried===1&&text(rendered).includes('paplota'),'incomplete results show a working retry action');
 console.log(`PASS: ${checks} global material search checks — all courses, lazy metadata, accents, scope, albums, direct reader, retry and cancellation.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
