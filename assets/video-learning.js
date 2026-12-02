/* Study videos: one native player, real playback positions and account-local notes. */
(function(root){
  'use strict';
  const KEY='u_video_learning_v1',accounts=root.FakultetiLocalAccounts;
  const clean=(v,n=500)=>String(v??'').trim().slice(0,n),h=(...args)=>root.React.createElement(...args);
  const current=()=>accounts.current()?.id||'';
  const fold=v=>clean(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function key(video){
    let url=clean(video.url,2000);try{const u=new URL(url),host=u.hostname.replace(/^(www\.|m\.)/,'');if(['youtube.com','youtube-nocookie.com','youtu.be'].includes(host)){const p=u.pathname.split('/').filter(Boolean);url='youtube:'+(host==='youtu.be'?p[0]:u.searchParams.get('v')||p[1]||'');}else{u.hash='';url=u.href;}}catch{}
    return JSON.stringify([String(video.id||''),url]);
  }
  function read(){try{const value=JSON.parse(accounts.storage.getItem(KEY)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}
  function entry(video){const v=read()[key(video)]||{},number=n=>Number.isFinite(Number(n))?Math.max(0,Number(n)):0;return {position:number(v.position),duration:number(v.duration),completed:v.completed===true,notes:typeof v.notes==='string'?v.notes:'',updatedAt:number(v.updatedAt)};}
  function save(video,patch,owner=current()){
    if(!owner||current()!==owner)return false;
    const all=read(),before=entry(video),next={...before,...patch,updatedAt:Date.now()};
    next.position=Math.max(0,Number(next.position)||0);next.duration=Math.max(0,Number(next.duration)||0);
    if(!Number.isFinite(next.position)||!Number.isFinite(next.duration))return false;
    if(next.duration)next.position=Math.min(next.position,next.duration);
    next.notes=clean(next.notes,12000);next.completed=next.completed===true;
    all[key(video)]=next;
    try{accounts.storage.setItem(KEY,JSON.stringify(all));root.dispatchEvent(new CustomEvent('fakulteti:video-learning'));return true;}catch{return false;}
  }
  const resume=video=>{const v=entry(video);return !v.completed&&v.position>=5&&(!v.duration||v.position<v.duration-3)?v.position:0;};
  const time=value=>{const s=Math.max(0,Math.floor(Number(value)||0));return s>=3600?Math.floor(s/3600)+':'+String(Math.floor(s/60)%60).padStart(2,'0')+':'+String(s%60).padStart(2,'0'):Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};
  function groups(videos){const result=new Map();for(const video of videos){const id=String(video.courseId||video.category||'other');if(!result.has(id))result.set(id,{id,title:video.courseTitle||video.category||'Video mësimore',videos:[]});result.get(id).videos.push(video);}for(const group of result.values())group.videos.sort((a,b)=>(Number(a.week)||999)-(Number(b.week)||999)||clean(a.topicTitle).localeCompare(clean(b.topicTitle),'sq'));return [...result.values()];}
  function useUpdates(){const [revision,set]=root.React.useState(0);root.React.useEffect(()=>{const update=()=>set(n=>n+1);root.addEventListener('fakulteti:video-learning',update);return()=>root.removeEventListener('fakulteti:video-learning',update);},[]);return revision;}
  let navigationId=0;
  function useNavigation(open,onClose){root.React.useEffect(()=>{
    if(!open||!root.history?.pushState)return;
    const marker='video-'+Date.now()+'-'+(++navigationId);root.history.pushState({...root.history.state,fakultetiVideo:marker},'',root.location.href);
    const back=()=>{if(root.history.state?.fakultetiVideo!==marker)onClose();};root.addEventListener('popstate',back);
    return()=>{root.removeEventListener('popstate',back);if(root.history.state?.fakultetiVideo===marker)root.history.back();};
  },[open]);}
  let apiPromise;
  function youtubeAPI(){
    if(root.YT?.Player)return Promise.resolve(root.YT);
    if(apiPromise)return apiPromise;
    apiPromise=new Promise((resolve,reject)=>{
      const previous=root.onYouTubeIframeAPIReady;let settled=false;
      const ready=()=>{try{previous?.();}finally{if(!settled){settled=true;clearTimeout(timeout);resolve(root.YT);}}};
      root.onYouTubeIframeAPIReady=ready;
      const timeout=setTimeout(()=>{if(settled)return;settled=true;apiPromise=null;reject(Error('PLAYER_UNAVAILABLE'));},15000);
      if(!root.document.querySelector('script[data-fakulteti-youtube-api]')){const script=root.document.createElement('script');script.src='https://www.youtube.com/iframe_api';script.async=true;script.dataset.fakultetiYoutubeApi='true';script.onerror=()=>{script.remove();clearTimeout(timeout);if(!settled){settled=true;apiPromise=null;reject(Error('PLAYER_UNAVAILABLE'));}};root.document.head.appendChild(script);}
    });return apiPromise;
  }
  function youtubeURL(source,start=0){const url=new URL(source.directEmbedSrc||source.src);for(const [k,v] of Object.entries({controls:1,enablejsapi:1,playsinline:1,fs:1,autoplay:1,hl:'en',cc_load_policy:1,cc_lang_pref:'en',start:Math.floor(start)}))url.searchParams.set(k,String(v));if(/^https?:$/.test(root.location.protocol))url.searchParams.set('origin',root.location.origin);return url.href;}
  // Own all iframe DOM here so the API's destroy() cannot remove a React-managed node.
  function bindYouTube(host,{source,title,start=0,onProgress,onError,captionTrack,controlsRef,onPlayback}){
    let alive=true,player=null,timer=null,captionSet=false,lastPosition=start,started=false,visible=true;
    const iframe=root.document.createElement('iframe');iframe.src=youtubeURL(source,start);iframe.title=title;iframe.allow='accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share';iframe.allowFullscreen=true;iframe.referrerPolicy='strict-origin-when-cross-origin';iframe.setAttribute('allowfullscreen','');host.appendChild(iframe);
    const report=()=>{if(alive&&player)try{onPlayback?.({ready:true,playing:player.getPlayerState?.()===1,position:player.getCurrentTime(),duration:player.getDuration(),rate:player.getPlaybackRate?.()||1,rates:player.getAvailablePlaybackRates?.()||[1]});}catch{}};
    const publish=ended=>{report();if(!alive||!player||!started)return;try{const position=Number(player.getCurrentTime()),duration=Number(player.getDuration());if(Number.isFinite(position)&&duration>0){lastPosition=position;onProgress(position,duration,ended===true);}}catch{}};
    const controls={peek:()=>{try{const value=Number(player?.getCurrentTime());return Number.isFinite(value)?value:null;}catch{return null;}},pause:()=>{player?.pauseVideo?.();publish(false);},jump:seconds=>{const value=Number(seconds);if(!player||!Number.isFinite(value))return;player.seekTo(Math.max(0,Math.min(Number(player.getDuration())||Infinity,value)),true);report();},flush:()=>publish(false),toggle:()=>{if(player?.getPlayerState?.()===1){player.pauseVideo();publish(false);}else player?.playVideo?.();},seek:delta=>{if(!player)return;const at=Math.max(0,Math.min(Number(player.getDuration())||Infinity,Number(player.getCurrentTime())+Number(delta)));if(Number.isFinite(at))player.seekTo(at,true);},rate:value=>{const rates=player?.getAvailablePlaybackRates?.()||[1];if(rates.includes(Number(value)))player.setPlaybackRate(Number(value));}};
    const message=event=>{
      if(!alive||event.source!==iframe.contentWindow||!/^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com$/.test(event.origin||''))return;
      let d;try{d=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}
      if(d?.event==='initialDelivery'){iframe.contentWindow?.postMessage(JSON.stringify({event:'command',func:'loadModule',args:['captions']}),'*');}
      if(d?.event==='apiInfoDelivery'&&!captionSet){const choice=captionTrack?.(d.info?.captions);if(choice){captionSet=true;iframe.contentWindow?.postMessage(JSON.stringify({event:'command',func:'setOption',args:['captions','track',choice]}),'*');}}
    };
    const ping=()=>{captionSet=false;iframe.contentWindow?.postMessage(JSON.stringify({event:'listening',id:'fakulteti-learning',channel:'widget'}),'*');};
    iframe.addEventListener('load',ping);root.addEventListener('message',message);
    const leave=event=>{if(event?.type==='pagehide'||root.document.hidden)player?.pauseVideo?.();publish(false);};root.addEventListener('pagehide',leave);root.document.addEventListener('visibilitychange',leave);
    const observer=root.IntersectionObserver?new root.IntersectionObserver(entries=>{visible=entries.every(e=>e.intersectionRatio>=.5);if(alive&&!visible){player?.pauseVideo?.();publish(false);}},{threshold:[0,.5,1]}):null;observer?.observe(host);
    youtubeAPI().then(YT=>{if(!alive)return;player=new YT.Player(iframe,{events:{onReady:event=>{if(!alive)return;if(start>0)event.target.seekTo(start,true);if(controlsRef)controlsRef.current=controls;report();if(root.document.hidden||!visible)player?.pauseVideo?.();},onStateChange:event=>{if(!alive)return;if(event.data===1&&(root.document.hidden||!visible)){player?.pauseVideo?.();return;}if(event.data===1)started=true;if([0,1,2].includes(event.data))publish(event.data===0);else report();},onPlaybackRateChange:report,onError:()=>{if(alive){if(controlsRef)controlsRef.current=null;onPlayback?.({ready:false,playing:false,rate:1,rates:[1]});onError('Videoja nuk mund të luhet për momentin. Provo përsëri.');}}}});timer=setInterval(()=>{if(player?.getPlayerState?.()===1)publish(false);},5000);}).catch(()=>{/* The embedded player remains usable even when progress API cannot connect. */});
    return()=>{publish(false);alive=false;if(controlsRef?.current===controls)controlsRef.current=null;observer?.disconnect();clearInterval(timer);root.removeEventListener('message',message);root.removeEventListener('pagehide',leave);root.document.removeEventListener('visibilitychange',leave);iframe.removeEventListener('load',ping);try{player?.destroy();}catch{}if(iframe.parentNode===host)host.removeChild(iframe);};
  }
  function Player({video,source,captionTrack,onUpdate,controlsRef,onPlayback}){
    const {useRef,useEffect,useState}=root.React,host=useRef(null),owner=useRef(current()),initial=useRef(resume(video)),[error,setError]=useState(''),[retry,setRetry]=useState(0);
    const progress=(position,duration,ended)=>{if(!Number.isFinite(position)||!Number.isFinite(duration)||duration<=0)return;if(save(video,{position,duration,completed:ended||(position>=duration-2)},owner.current))onUpdate?.();};
    useEffect(()=>{if(source?.provider!=='YouTube'||!host.current)return;setError('');return bindYouTube(host.current,{source,title:video.title,start:initial.current,onProgress:progress,onError:setError,captionTrack,controlsRef,onPlayback});},[video.url,retry]);
    useEffect(()=>{if(source?.type!=='video'||!host.current)return;const node=host.current,flush=()=>{if(node.duration>0)progress(node.currentTime,node.duration,node.ended);},report=()=>onPlayback?.({ready:node.readyState>=1,position:node.currentTime,duration:node.duration,playing:!node.paused,rate:node.playbackRate||1,rates:[.5,1,1.5,2]});
      const jump=value=>{if(Number.isFinite(Number(value))&&node.duration>0){node.currentTime=Math.max(0,Math.min(node.duration,Number(value)));report();}};
      const controls={peek:()=>node.readyState>=1&&Number.isFinite(node.currentTime)?node.currentTime:null,jump,pause:()=>{node.pause();flush();},flush,toggle:()=>node.paused?node.play()?.catch(()=>{}):node.pause(),seek:delta=>jump(node.currentTime+Number(delta)),rate:value=>{if([.5,1,1.5,2].includes(Number(value)))node.playbackRate=Number(value);}};
      if(controlsRef)controlsRef.current=controls;['loadedmetadata','timeupdate','play','pause','ratechange'].forEach(name=>node.addEventListener(name,report));root.addEventListener('pagehide',flush);root.document.addEventListener('visibilitychange',flush);
      return()=>{flush();if(controlsRef?.current===controls)controlsRef.current=null;['loadedmetadata','timeupdate','play','pause','ratechange'].forEach(name=>node.removeEventListener(name,report));root.removeEventListener('pagehide',flush);root.document.removeEventListener('visibilitychange',flush);node.pause();};},[video.url]);
    if(!source)return h('div',{className:'lv-player-error',role:'status'},'Kjo video nuk ka një burim të vlefshëm.');
    return h('div',{className:'lv-player-wrap'},source.provider==='YouTube'?h('div',{ref:host,className:'lv-player',key:'youtube'}):source.type==='video'?h('video',{className:'lv-player',src:source.src,controls:true,autoPlay:true,playsInline:true,preload:'metadata',onLoadedMetadata:e=>{try{if(initial.current<e.currentTarget.duration-3)e.currentTarget.currentTime=initial.current;}catch{}},onTimeUpdate:e=>{const v=e.currentTarget;if(Math.abs(v.currentTime-entry(video).position)>=5)progress(v.currentTime,v.duration,false);},onPause:e=>progress(e.currentTarget.currentTime,e.currentTarget.duration,false),onEnded:e=>progress(e.currentTarget.currentTime,e.currentTarget.duration,true),onError:()=>setError('Videoja nuk mund të luhet për momentin. Provo përsëri.'),ref:el=>{host.current=el;}}):h('iframe',{className:'lv-player',src:source.autoplaySrc||source.src,title:video.title,allow:'autoplay; encrypted-media; fullscreen; picture-in-picture',allowFullScreen:true,referrerPolicy:'strict-origin-when-cross-origin'}),error&&h('div',{className:'lv-player-error',role:'status'},error,h('button',{type:'button',onClick:()=>{initial.current=resume(video);if(source.type==='video'){host.current?.load();host.current?.play()?.catch(()=>{});setError('');}else setRetry(n=>n+1);}},'Provo përsëri')));
  }
  function VideoRow({video,sourceOf,onOpen,active=false}){
    const state=entry(video),source=sourceOf(video.url),position=resume(video),thumb=video.thumbnail||source?.thumbnail;
    return h('button',{type:'button',className:'lv-row'+(active?' is-active':''),onClick:()=>onOpen(video.id),'aria-current':active?'true':undefined},h('span',{className:'lv-thumb'},thumb?h('img',{src:thumb,alt:'',loading:'lazy',decoding:'async'}):h('span',{'aria-hidden':true},'▷')),h('span',{className:'lv-row-copy'},h('small',null,[video.week?'Java '+video.week:'',video.topicTitle||''].filter(Boolean).join(' · ')),h('strong',null,video.title),h('span',{className:'lv-meta'},state.completed?'E përfunduar':position?'Vazhdo nga '+time(position):video.duration||'Video',state.duration>0&&h('progress',{value:state.position,max:state.duration,'aria-label':'Përparimi i videos'}))),h('span',{className:'lv-row-arrow','aria-hidden':true},active?'●':'›'));
  }
  const NOTES_KEY='u_video_notes_v1';
  function isClip(video){return video?.format==='clip'||video?.kind==='clip'||video?.isClip===true||/^https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\//i.test(video?.url||'');}
  const noteTime=value=>value!==null&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0?Number(value):null;
  function noteData(video){
    let all={};try{all=JSON.parse(accounts.storage.getItem(NOTES_KEY)||'{}');}catch{}
    if(!all||typeof all!=='object'||Array.isArray(all))all={};
    const data=all[key(video)]||{},items=Array.isArray(data.items)?data.items.filter(n=>n&&typeof n.id==='string'&&typeof n.text==='string').map(n=>({...n,text:n.text.slice(0,12000),at:noteTime(n.at)})):[];
    if(!data.legacyImported&&entry(video).notes)items.unshift({id:'legacy',text:entry(video).notes,at:null,createdAt:0});
    const draft=data.draft&&typeof data.draft.text==='string'?{text:data.draft.text.slice(0,12000),at:noteTime(data.draft.at)}:{text:'',at:null};
    return {all,items,draft};
  }
  function writeNotes(video,items,draft,owner=current(),notify=true){
    if(!owner||owner!==current())return false;
    const {all}=noteData(video);all[key(video)]={items,legacyImported:true,draft};
    try{accounts.storage.setItem(NOTES_KEY,JSON.stringify(all));if(notify)root.dispatchEvent(new CustomEvent('fakulteti:video-notes'));return true;}catch{return false;}
  }
  function saveNote(video,{text,at=null,id},owner=current()){
    text=clean(text,12000);if(!text)return false;
    const data=noteData(video),existing=id&&data.items.find(n=>n.id===id);
    if(id&&!existing)return false;
    const item=existing?{...existing,text}:{id:'note-'+Date.now()+'-'+Math.random().toString(36).slice(2,9),text,at:noteTime(at),createdAt:Date.now()};
    const items=existing?data.items.map(n=>n.id===id?item:n):[...data.items,item];
    return writeNotes(video,items,existing?data.draft:{text:'',at:null},owner);
  }
  function saveNoteDraft(video,draft,owner=current()){const data=noteData(video);return writeNotes(video,data.items,{text:String(draft.text||'').slice(0,12000),at:noteTime(draft.at)},owner,false);}
  function icon(name){const paths={note:'M8 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M10 8h6M10 12h6M10 16h4',headphones:'M4 14v-3a8 8 0 0 1 16 0v3M4 13h3v8H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2m16 0h-3v8h3a2 2 0 0 0 2-2v-4a2 2 0 0 0-2-2',video:'m9 7 8 5-8 5V7M4 3h16v18H4V3',close:'m6 6 12 12M6 18 18 6',edit:'m14 5 5 5M4 20l1-6L16 3l5 5L10 19l-6 1',send:'M12 19V5m-6 6 6-6 6 6',back:'m14 6-6 6 6 6'};return h('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[name]||paths.note}));}
  function NotesSheet({video,controlsRef,onClose,onSeek}){
    const {useState,useRef,useEffect}=root.React,initial=useRef(noteData(video)),owner=useRef(current()),[items,setItems]=useState(initial.current.items),[draft,setDraft]=useState(initial.current.draft),[editing,setEditing]=useState(null),[notice,setNotice]=useState(''),panel=useRef(null),listArea=useRef(null),input=useRef(null),draftRef=useRef(initial.current.draft),editingRef=useRef(null);
    const close=()=>{if(!editingRef.current)saveNoteDraft(video,draftRef.current,owner.current);onClose();};
    useNavigation(true,close);
    useEffect(()=>{
      const trigger=root.document.activeElement,targets=[...root.document.querySelectorAll('.app-shell,.lv-viewer')],previous=targets.map(el=>el.inert),body=root.document.body,overflow=body?.style.overflow;
      if(body)body.style.overflow='hidden';
      targets.forEach(el=>el.inert=true);panel.current?.focus({preventScroll:true});
      const keyboard=event=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();close();}else if(event.key==='Tab'){
        const focusable=[...panel.current.querySelectorAll('button:not(:disabled),textarea,a[href]')],first=focusable[0],last=focusable.at(-1);
        if(event.shiftKey&&root.document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&root.document.activeElement===last){event.preventDefault();first?.focus();}
      }};
      root.document.addEventListener('keydown',keyboard,true);
      const viewport=root.visualViewport,resize=()=>{if(panel.current&&viewport){panel.current.style.maxHeight=Math.max(180,viewport.height-16)+'px';panel.current.parentNode.style.top=viewport.offsetTop+'px';panel.current.parentNode.style.height=viewport.height+'px';}};
      resize();viewport?.addEventListener('resize',resize);viewport?.addEventListener('scroll',resize);
      const flush=()=>{if(!editingRef.current)saveNoteDraft(video,draftRef.current,owner.current);};root.addEventListener('pagehide',flush);
      return()=>{flush();root.removeEventListener('pagehide',flush);root.document.removeEventListener('keydown',keyboard,true);viewport?.removeEventListener('resize',resize);viewport?.removeEventListener('scroll',resize);targets.forEach((el,i)=>el.inert=previous[i]);if(body)body.style.overflow=overflow;if(trigger?.isConnected)trigger.focus?.({preventScroll:true});};
    },[]);
    useEffect(()=>{if(listArea.current)listArea.current.scrollTop=listArea.current.scrollHeight;},[items.length]);
    const change=value=>{const at=draftRef.current.text?draftRef.current.at:noteTime(controlsRef.current?.peek?.());const next={text:value,at};draftRef.current=next;setDraft(next);if(!editingRef.current)setNotice(saveNoteDraft(video,next,owner.current)?'':'Shënimi nuk po ruhet. Kontrollo hapësirën e pajisjes.');};
    const submit=event=>{event.preventDefault();if(saveNote(video,{...draftRef.current,id:editingRef.current},owner.current)){const saved=noteData(video);setItems(saved.items);setDraft(saved.draft);draftRef.current=saved.draft;editingRef.current=null;setEditing(null);setNotice('Shënimi u ruajt.');input.current?.focus();}else setNotice('Shënimi nuk u ruajt. Provo përsëri.');};
    const sheet=h('div',{className:'lv-notes-backdrop',onClick:event=>{if(event.target===event.currentTarget)close();}},h('section',{className:'lv-notes-sheet',role:'dialog','aria-modal':true,'aria-labelledby':'lv-notes-title',tabIndex:-1,ref:panel},
      h('header',null,h('div',null,h('h2',{id:'lv-notes-title'},'Shënimet e mia'),h('p',null,video.title)),h('button',{type:'button',onClick:close,'aria-label':'Mbyll shënimet'},icon('close'))),
      h('div',{className:'lv-notes-list',ref:listArea},items.length?items.map(note=>h('article',{key:note.id,className:'lv-timed-note'},h('div',{className:'lv-note-top'},note.at!==null?h('button',{type:'button',className:'lv-note-time',disabled:!controlsRef.current?.jump,onClick:()=>{close();onSeek(note.at);},'aria-label':'Kthehu te '+time(note.at)},'▷ '+time(note.at)):h('small',null,note.id==='legacy'?'Shënimi i mëparshëm':'Pa minutë të lidhur'),h('button',{type:'button',className:'lv-note-edit','aria-label':'Ndrysho shënimin',onClick:()=>{editingRef.current=note.id;setEditing(note.id);draftRef.current={text:note.text,at:note.at};setDraft(draftRef.current);setNotice('');input.current?.focus();}},icon('edit'))),h('p',null,note.text))):h('div',{className:'lv-notes-empty'},icon('note'),h('strong',null,'Mbaje mend atë që ka rëndësi'),h('p',null,'Shkruaj një ide. Minuta e videos ruhet me shënimin.'))),
      h('form',{className:'lv-note-composer',onSubmit:submit},h('div',{className:'lv-note-context'},h('span',null,editing?'Duke ndryshuar shënimin':draft.at!==null?'Minuta '+time(draft.at):'Shënim për këtë ligjëratë'),editing&&h('button',{type:'button',onClick:()=>{editingRef.current=null;setEditing(null);const stored=noteData(video).draft;draftRef.current=stored;setDraft(stored);}},'Anulo')),
        h('div',{className:'lv-note-input'},h('textarea',{ref:input,value:draft.text,maxLength:12000,rows:2,'aria-label':'Shënimi yt',placeholder:'Shkruaj shënimin…',onChange:e=>change(e.target.value)}),h('button',{type:'submit',disabled:!draft.text.trim(),'aria-label':editing?'Ruaj ndryshimet':'Ruaj shënimin'},icon('send'))),h('small',{role:'status','aria-live':'polite'},notice||'Vetëm për llogarinë tënde në këtë pajisje.'))));
    return root.ReactDOM?.createPortal?root.ReactDOM.createPortal(sheet,root.document.body):sheet;
  }
  function weekGroups(videos){const map=new Map();for(const video of videos){const week=Number(video.week)>0?Number(video.week):null,label=week?'Java '+week:'Ligjërata të tjera';if(!map.has(label))map.set(label,{label,week,videos:[]});map.get(label).videos.push(video);}return [...map.values()].sort((a,b)=>(a.week||999)-(b.week||999));}
  function seriesProgress(videos){return Math.round(videos.reduce((sum,v)=>{const state=entry(v);return sum+(state.completed?1:state.duration>0?Math.min(1,state.position/state.duration):0);},0)/Math.max(1,videos.length)*100);}
  function Hub({videos,sourceOf,onOpen,onAdd,onBack}){
    useUpdates();const {useState}=root.React,[query,setQuery]=useState(''),[course,setCourse]=useState('all'),[section,setSection]=useState('lectures'),[selected,setSelected]=useState(null),all=groups(videos);
    const inventory=videos.filter(v=>section==='clips'?isClip(v):!isClip(v));
    const filtered=inventory.filter(v=>(course==='all'||String(v.courseId||v.category||'other')===course)&&fold([v.title,v.courseTitle,v.topicTitle,v.summary].join(' ')).includes(fold(query))),sections=groups(filtered),chosen=selected&&sections.find(g=>g.id===selected);
    const continuing=inventory.filter(v=>resume(v)>0).sort((a,b)=>entry(b).updatedAt-entry(a).updatedAt)[0];
    const open=id=>onOpen(id,section==='clips'?'scroll':'study',filtered.map(v=>v.id));
    return h('div',{className:'lv-hub'},h('header',{className:'lv-hub-heading'},onBack&&h('button',{type:'button',className:'lv-hub-back',onClick:onBack,'aria-label':'Kthehu'},icon('back')),h('div',null,h('h1',null,'Video mësimore'),h('p',null,'Mëso me ritmin tënd. Vazhdo aty ku mbete.')),onAdd&&h('button',{type:'button',className:'lv-add',onClick:onAdd,'aria-label':'Shto video mësimore'},'+')),
      h('div',{className:'lv-library-tabs',role:'tablist','aria-label':'Lloji i videove'},[['lectures','Ligjërata'],['clips','Klipe']].map(([id,label])=>h('button',{key:id,type:'button',role:'tab','aria-selected':section===id,'aria-controls':'lv-library-results',id:'lv-library-'+id,onClick:()=>{setSection(id);setSelected(null);}},label))),
      h('div',{className:'lv-filters'},h('input',{type:'search',value:query,onChange:e=>{setQuery(e.target.value);setSelected(null);},placeholder:'Kërko video ose kapitull','aria-label':'Kërko video ose kapitull'}),h('select',{value:course,onChange:e=>{setCourse(e.target.value);setSelected(null);},'aria-label':'Filtro sipas lëndës'},h('option',{value:'all'},'Të gjitha lëndët'),all.map(g=>h('option',{key:g.id,value:g.id},g.title)))),
      h('div',{id:'lv-library-results',role:'tabpanel','aria-labelledby':'lv-library-'+section},
        continuing&&!query&&course==='all'&&!chosen&&h('section',{className:'lv-continue'},h('span',null,'Vazhdo shikimin'),h(VideoRow,{video:continuing,sourceOf,onOpen:open})),
        !filtered.length?h('div',{className:'lv-empty',role:'status'},icon('video'),h('p',null,query?'Nuk u gjetën video për këtë kërkim.':section==='clips'?'Ende nuk ka klipe në këto lëndë.':'Ende nuk ka ligjërata në këto lëndë.')):
        section==='clips'?h('div',{className:'lv-clips-grid'},filtered.map(v=>h('button',{key:key(v),type:'button',onClick:()=>open(v.id)},h('span',{className:'lv-clip-cover'},h('img',{src:v.thumbnail||sourceOf(v.url)?.thumbnail,alt:'',loading:'lazy'}),icon('video')),h('strong',null,v.title),h('small',null,v.courseTitle||v.category)))):
        chosen?h('section',{className:'lv-series-detail'},h('button',{type:'button',className:'lv-series-back',onClick:()=>setSelected(null)},icon('back'),'Të gjitha lëndët'),h('h2',null,chosen.title),h('p',null,chosen.videos.length+' ligjërata · '+seriesProgress(chosen.videos)+'% e shikuar'),weekGroups(chosen.videos).map(week=>h('section',{className:'lv-course-group',key:week.label},h('h2',null,week.label,h('small',null,week.videos.length+' video')),week.videos.map(v=>h(VideoRow,{key:key(v),video:v,sourceOf,onOpen:open}))))):
        h('div',{className:'lv-series-grid'},sections.map(g=>{const first=g.videos[0],thumb=first.thumbnail||sourceOf(first.url)?.thumbnail,progress=seriesProgress(g.videos),weeks=new Set(g.videos.map(v=>v.week).filter(Boolean)).size;return h('button',{key:g.id,type:'button',className:'lv-series-card',onClick:()=>setSelected(g.id)},h('span',{className:'lv-series-cover'},thumb&&h('img',{src:thumb,alt:'',loading:'lazy',decoding:'async'}),h('span',null,icon('video'))),h('span',{className:'lv-series-copy'},h('strong',null,g.title),h('small',null,g.videos.length+' ligjërata'+(weeks?' · '+weeks+' javë':'')),h('span',{className:'lv-series-progress'},h('progress',{value:progress,max:100,'aria-label':'Përparimi në '+g.title}),h('small',null,progress+'%'))));}))));
  }
  function Viewer({video,videos,sourceOf,onOpen,onClose,captionTrack,savedIds=[],onToggleSaved,mode='study',onModeChange}){
    useUpdates();const {useState,useEffect,useRef}=root.React,[notesOpen,setNotesOpen]=useState(false),[noteCount,setNoteCount]=useState(()=>noteData(video).items.length),area=useRef(null),controlsRef=useRef(null),[playback,setPlayback]=useState({ready:false,playing:false,position:entry(video).position,duration:entry(video).duration,rate:1,rates:[1]});
    const effectiveMode=mode==='scroll'&&!isClip(video)?'study':mode;
    useEffect(()=>{
      const main=root.document.querySelector('main.app-main'),previous=main?.inert,trigger=root.document.activeElement;
      if(main)main.inert=true;area.current?.focus({preventScroll:true});
      const navigate=event=>{if(event.target?.closest?.('nav.mobile-nav button')){controlsRef.current?.flush?.();onClose();}};
      const update=()=>setNoteCount(noteData(video).items.length);
      root.addEventListener('click',navigate,true);root.addEventListener('fakulteti:video-notes',update);
      return()=>{root.removeEventListener('click',navigate,true);root.removeEventListener('fakulteti:video-notes',update);if(main)main.inert=previous;if(trigger?.isConnected)trigger.focus?.({preventScroll:true});};
    },[]);
    const source=sourceOf(video.url),related=videos.filter(v=>v.courseId===video.courseId&&!isClip(v)),list=(related.length?related:videos.filter(v=>!isClip(v))).slice().sort((a,b)=>(Number(a.week)||999)-(Number(b.week)||999));
    const transcript=typeof video.transcript==='string'?video.transcript:Array.isArray(video.transcript)?video.transcript.map(s=>typeof s==='string'?s:s.text||'').filter(Boolean).join('\n\n'):'';
    return h('section',{className:'lv-viewer','data-mode':effectiveMode,ref:area,tabIndex:-1,role:'region','aria-label':'Video mësimore: '+video.title},
      h('div',{className:'lv-page-top'},h('button',{type:'button',onClick:()=>{controlsRef.current?.flush?.();onClose();},'aria-label':'Kthehu te videot'},icon('back')),h('span',null,effectiveMode==='scroll'?'Klipe':'Video mësimore'),h('div',{className:'lv-page-actions'},effectiveMode!=='scroll'&&onModeChange&&source?.provider==='YouTube'&&h('button',{type:'button','aria-label':effectiveMode==='listen'?'Pamja e ligjëratës':'Kontrollet e dëgjimit','aria-pressed':effectiveMode==='listen',onClick:()=>{controlsRef.current?.flush?.();onModeChange(effectiveMode==='listen'?'study':'listen');}},icon('headphones')),onToggleSaved&&h('button',{type:'button',onClick:()=>onToggleSaved(video.id),'aria-pressed':savedIds.includes(video.id),'aria-label':savedIds.includes(video.id)?'Hiq videon nga të ruajturat':'Ruaj videon'},savedIds.includes(video.id)?'♥':'♡'))),
      effectiveMode==='scroll'&&root.FakultetiMediaFeed?h(root.FakultetiMediaFeed.Deck,{video,videos:videos.filter(isClip),sourceOf,onOpen,captionTrack,onStudy:()=>{controlsRef.current?.flush?.();onModeChange?.('study');},savedIds,onToggleSaved,controlsRef,onPlayback:setPlayback}):h('div',{className:'lv-content'},
        h(Player,{key:key(video),video,source,captionTrack,controlsRef,onPlayback:setPlayback}),
        h('header',{className:'lv-video-heading'},h('p',null,[video.courseTitle,video.week?'Java '+video.week:''].filter(Boolean).join(' · ')),h('h1',null,video.title),h('small',null,[video.duration,video.topicTitle].filter(Boolean).join(' · '))),
        effectiveMode==='listen'&&root.FakultetiMediaFeed&&h(root.FakultetiMediaFeed.ListeningControls,{playback,controlsRef,provider:source?.provider}),
        h('button',{type:'button',className:'lv-open-notes',onClick:()=>{controlsRef.current?.pause?.();setNotesOpen(true);}},icon('note'),h('span',null,h('strong',null,'Shënimet e mia'),h('small',null,noteCount?noteCount+' shënime':'Ruaj idetë bashkë me minutën')),h('span',{'aria-hidden':true},'›')),
        video.summary&&h('details',{className:'lv-description',open:undefined},h('summary',null,'Përshkrimi'),h('p',null,video.summary)),
        transcript&&h('details',{className:'lv-description'},h('summary',null,'Transkripti'),h('p',null,transcript)),
        list.length>0&&h('section',{className:'lv-course-group lv-lesson-list'},h('h2',null,'Ligjëratat e lëndës',h('small',null,list.length+' video')),list.map(v=>h(VideoRow,{key:key(v),video:v,sourceOf,active:key(v)===key(video),onOpen:id=>{controlsRef.current?.flush?.();onOpen(id);}})))),
      notesOpen&&h(NotesSheet,{key:key(video),video,controlsRef,onClose:()=>setNotesOpen(false),onSeek:at=>controlsRef.current?.jump?.(at)}));
  }
  root.FakultetiVideoLearning=Object.freeze({key,read,entry,save,resume,time,groups,isClip,weekGroups,seriesProgress,noteData,saveNote,saveNoteDraft,NotesSheet,youtubeURL,bindYouTube,useNavigation,Hub,Viewer,Player});
})(window);
