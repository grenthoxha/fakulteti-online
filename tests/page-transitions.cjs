const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const rootDir=path.resolve(__dirname,'..');let checks=0;const ok=(value,label)=>{assert(value,label);checks++;};
const tick=()=>new Promise(setImmediate);
function fixture(){
 const animations=[],overlays=[],timers=new Map();let sequence=0,clones=0;
 function node(name){return {name,style:{position:'',zIndex:'',willChange:'',backgroundColor:''},attrs:new Map(),children:[],removed:false,clientWidth:400,
  getAttribute(key){return this.attrs.get(key)??null;},setAttribute(key,value){this.attrs.set(key,value);},removeAttribute(key){this.attrs.delete(key);},
  appendChild(child){this.children.push(child);},remove(){this.removed=true;},closest(){return null;},getBoundingClientRect(){return {left:0,top:64,width:400,height:1400};},querySelectorAll(){return [];},
  animate(frames,options){let resolve,reject;const anim={name,frames,options,playState:'running',finished:new Promise((yes,no)=>{resolve=yes;reject=no;}),finish(){this.playState='finished';resolve();},cancel(){if(this.playState==='running'){this.playState='idle';reject(new Error('cancelled'));}}};animations.push(anim);return anim;},
  cloneNode(){clones++;const copy=node('snapshot');copy.attrs.set('id','root-copy');copy.attrs.set('data-view','courses');copy.attrs.set('data-page-swipe','true');copy.identified=[node('identified')];copy.identified[0].attrs.set('id','duplicate');copy.identified[0].attrs.set('autofocus','');copy.media=[node('iframe'),node('video'),node('audio'),node('script')];copy.querySelectorAll=selector=>selector==='[id],[autofocus]'?copy.identified:copy.media;return copy;}
 };}
 const main=node('main'),html=node('html'),doc={hidden:false,documentElement:html,body:{appendChild:overlay=>overlays.push(overlay)},createElement:()=>node('overlay'),querySelector:selector=>selector==='main.app-main'?main:selector==='header.app-header'?{getBoundingClientRect:()=>({bottom:64})}:selector==='nav.mobile-nav'?{getBoundingClientRect:()=>({top:660})}:null};
 const window={document:doc,innerWidth:400,innerHeight:726,reduced:false,matchMedia:()=>({matches:window.reduced}),getComputedStyle:el=>({position:el.style.position||'static',getPropertyValue:()=>'#f4f7fb'}),setTimeout:fn=>{timers.set(++sequence,fn);return sequence;},clearTimeout:id=>timers.delete(id)};
 const c=vm.createContext({window});vm.runInContext(fs.readFileSync(path.join(rootDir,'assets/page-transitions.js'),'utf8'),c);
 return {api:window.FakultetiPageMotion,window,doc,main,animations,overlays,timers,get clones(){return clones;}};
}
(async()=>{
 let env=fixture(),{api}=env;
 for(const [from,to,expected]of [['home','week',1],['settings','courses',-1],['courses','course',1],['profile-account','profile-settings',-1]])ok(api.direction({view:from},{view:to},from.startsWith('profile'))===expected,'native direction for '+from+' → '+to);
 const course=tab=>({view:'course',courseId:'course-a',tab,chapter:0});
 ok(api.direction(course('path'),course('study'))===1&&api.direction(course('study'),course('path'))===-1,'course sections enter and return in opposite directions');
 ok(api.direction(course('study'),course('lecture'))===1&&api.direction(course('read'),course('lecture'))===-1,'lecture and reading hierarchy retains back direction');
 ok(api.direction({view:'student',studentTab:'cases_redirect'},{view:'student',studentTab:'arena'})===-1,'exam tabs follow their visible order');
 ok(api.key(course('overview'))===api.key(course('path'))&&api.key({view:'student',studentTab:'arena_redirect'})===api.key({view:'student',studentTab:'arena'}),'route aliases do not create duplicate motion');
 ok(api.key({view:'home',chapter:1,tab:'notes'})===api.key({view:'home',chapter:2}),'unrelated chapter and note state cannot animate the home page');
 ok(api.key({...course('lecture'),chapter:1})!==api.key(course('lecture')),'a different lecture is a page destination');
 const from={view:'courses'},to=course('path');api.prepare({from,to});ok(env.clones===1&&!env.overlays.length,'snapshot is captured before navigation but does not cover current controls');
 const animation=api.play(env.main,{from,to});const overlay=env.overlays[0],snapshot=overlay.children[0];
 ok(overlay.attrs.has('inert')&&overlay.attrs.get('aria-hidden')==='true'&&overlay.style.pointerEvents==='none','outgoing page is inaccessible and noninteractive');
 ok(overlay.style.top==='64px'&&overlay.style.height==='596px','snapshot stays between header and bottom navigation');
 ok(!snapshot.attrs.has('id')&&!snapshot.identified[0].attrs.has('id')&&!snapshot.identified[0].attrs.has('autofocus'),'snapshot has no duplicate IDs or autofocus');
 ok(snapshot.media.every(el=>el.removed),'snapshot removes embedded players, audio and scripts');
 ok(env.animations.find(anim=>anim.name==='main').frames[0].transform==='translate3d(400px,0,0)'&&env.main.attrs.get('data-page-motion')==='forward','new page enters from the right');
 ok(env.animations.every(anim=>anim.options.duration===180),'drill-in navigation uses a short transition');
 ok(env.animations.find(anim=>anim.name==='snapshot').frames[1].transform==='translate3d(-88px,0,0)','outgoing page moves subtly underneath the destination');
 env.animations.find(anim=>anim.name==='main').finish();await tick();ok(overlay.removed&&env.main.style.position===''&&!env.main.attrs.has('data-page-motion'),'finished motion restores layout styles and removes the snapshot');
 api.prepare({from:to,to:from,back:true});api.play(env.main,{from:to,to:from});ok(env.main.attrs.get('data-page-motion')==='back'&&env.animations.at(-1).frames[0].transform==='translate3d(-88px,0,0)','back reveals the previous page from the left');
 ok(env.animations.at(-2).frames[1].transform==='translate3d(400px,0,0)','back sends the outgoing page to the right');
 api.reset();await tick();ok(env.overlays.every(el=>el.removed)&&env.main.style.willChange===''&&!env.timers.size,'reset cancels motion, removes snapshots and releases rendering hints');
 api.prepare({from,to});api.play(env.main,{from,to});api.prepare({from:to,to:{view:'student'}});const latest=api.play(env.main,{from:to,to:{view:'student'}});await tick();ok(latest.playState==='running'&&env.main.attrs.get('data-page-motion')==='forward','fast navigation does not let a stale animation clean up the current one');api.reset();await tick();
 env=fixture();env.api.prepare({from,to,swipe:true});env.api.play(env.main,{from,to,swipe:{from:120,duration:210}});ok(!env.clones&&!env.overlays.length&&env.animations[0].frames[0].transform==='translate3d(120px,0,0)'&&env.animations[0].options.duration===210,'existing finger swipe keeps its own offset and duration with no extra snapshot');ok(env.main.style.backgroundColor==='transparent','swiped content leaves the app background visible without a flat color flash');env.api.reset();await tick();
 env=fixture();const topTabs={from:{view:'home'},to:{view:'courses'}};env.api.prepare(topTabs);ok(env.api.play(env.main,topTabs)===null&&!env.clones&&!env.animations.length,'primary tabs switch directly without cloning or animating the outgoing page');
 const examSections=['exams','arena_redirect','cases_redirect','exams'].map(studentTab=>({view:'student',studentTab}));
 for(let i=1;i<examSections.length;i++){
   const internal={from:examSections[i-1],to:examSections[i]};env.api.prepare(internal);
   ok(env.api.play(env.main,internal)===null&&!env.clones&&!env.overlays.length&&!env.animations.length,'exam sections keep their tab strip stable while switching '+examSections[i].studentTab);
 }
 env=fixture();env.window.reduced=true;env.api.prepare({from,to});ok(!env.clones&&env.api.play(env.main,{from,to})===null&&!env.animations.length,'reduced-motion preference disables both snapshots and animation');
 env.window.reduced=false;env.doc.hidden=true;env.api.prepare({from,to});ok(!env.clones&&!env.api.play(env.main,{from,to}),'background updates have no transition');
 env.doc.hidden=false;env.api.prepare({from,to});for(const fn of [...env.timers.values()])fn();ok(env.api.play(env.main,{from,to})&&!env.overlays.length,'uncommitted capture expires without displaying stale content');env.api.reset();await tick();
 const html=require('../scripts/app-source.cjs')(),start=html.indexOf('  const motionRoute ='),end=html.indexOf("    const nav = document.querySelector('nav.mobile-nav');",start),effect=html.slice(start,end).replace(/  React\.useLayoutEffect\(\(\) => \{\s*$/,'');
 let played=0,cleanup;const scrolls=[],context=vm.createContext({view:'home',course:null,tab:'overview',studentTab:'exams',activeCourseChapterIdx:0,pageRestoreScrollRef:{current:null},previousAnimatedViewRef:{current:null},pageAnimationRef:{current:null},pageSwipeMotionRef:{current:null},pageSwipeOverlayRef:{current:null},lastScrollY:{current:0},scrollStopTimer:{current:null},setIsMobileNavHidden(){},clearTimeout(){},useEffect(){},React:{useLayoutEffect:fn=>{cleanup=fn();}},document:{hidden:false,querySelector:()=>({scrollTop:0,animate(){throw Error('fallback should not run');}})},window:{FakultetiPageMotion:{key:api.key,reset(){},play(){played++;return {cancel(){}};}},scrollTo:value=>scrolls.push(value.top),matchMedia:()=>({matches:false})}});
 const render=()=>vm.runInContext('(()=>{'+effect+'})()',context);render();ok(!played,'initial app mount does not slide');cleanup();context.view='courses';render();ok(played===1,'changing the actual route animates');cleanup();context.pageRestoreScrollRef.current=120;context.view='home';render();ok(scrolls.at(-1)===120&&context.pageRestoreScrollRef.current===null,'back restores scroll before motion starts');
 ok(html.includes('const [tab, setTabRaw]')&&html.includes('const [studentTab, setStudentTabRaw]')&&html.includes('}, [motionKey]);'),'course and exam sections participate in the same page transition lifecycle');
 console.log(`PASS: ${checks} page transition checks — direction, snapshots, chrome, media safety, cancellation, swipe, accessibility and scroll restoration.`);
})().catch(error=>{console.error(error);process.exitCode=1;});
