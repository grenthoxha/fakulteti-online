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
    const controls={flush:()=>publish(false),toggle:()=>{if(player?.getPlayerState?.()===1){player.pauseVideo();publish(false);}else player?.playVideo?.();},seek:delta=>{if(!player)return;const at=Math.max(0,Math.min(Number(player.getDuration())||Infinity,Number(player.getCurrentTime())+Number(delta)));if(Number.isFinite(at))player.seekTo(at,true);},rate:value=>{const rates=player?.getAvailablePlaybackRates?.()||[1];if(rates.includes(Number(value)))player.setPlaybackRate(Number(value));}};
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
    useEffect(()=>{if(source?.type!=='video'||!host.current)return;const node=host.current,flush=()=>{if(node.duration>0)progress(node.currentTime,node.duration,node.ended);};root.addEventListener('pagehide',flush);root.document.addEventListener('visibilitychange',flush);return()=>{flush();root.removeEventListener('pagehide',flush);root.document.removeEventListener('visibilitychange',flush);node.pause();};},[video.url]);
    if(!source)return h('div',{className:'lv-player-error',role:'status'},'Kjo video nuk ka një burim të vlefshëm.');
    return h('div',{className:'lv-player-wrap'},source.provider==='YouTube'?h('div',{ref:host,className:'lv-player',key:'youtube'}):source.type==='video'?h('video',{className:'lv-player',src:source.src,controls:true,autoPlay:true,playsInline:true,preload:'metadata',onLoadedMetadata:e=>{try{if(initial.current<e.currentTarget.duration-3)e.currentTarget.currentTime=initial.current;}catch{}},onTimeUpdate:e=>{const v=e.currentTarget;if(Math.abs(v.currentTime-entry(video).position)>=5)progress(v.currentTime,v.duration,false);},onPause:e=>progress(e.currentTarget.currentTime,e.currentTarget.duration,false),onEnded:e=>progress(e.currentTarget.currentTime,e.currentTarget.duration,true),onError:()=>setError('Videoja nuk mund të luhet për momentin. Provo përsëri.'),ref:el=>{host.current=el;}}):h('iframe',{className:'lv-player',src:source.autoplaySrc||source.src,title:video.title,allow:'autoplay; encrypted-media; fullscreen; picture-in-picture',allowFullScreen:true,referrerPolicy:'strict-origin-when-cross-origin'}),error&&h('div',{className:'lv-player-error',role:'status'},error,h('button',{type:'button',onClick:()=>{initial.current=resume(video);if(source.type==='video'){host.current?.load();host.current?.play()?.catch(()=>{});setError('');}else setRetry(n=>n+1);}},'Provo përsëri')));
  }
  function VideoRow({video,sourceOf,onOpen,active=false}){
    const state=entry(video),source=sourceOf(video.url),position=resume(video),thumb=video.thumbnail||source?.thumbnail;
    return h('button',{type:'button',className:'lv-row'+(active?' is-active':''),onClick:()=>onOpen(video.id),'aria-current':active?'true':undefined},h('span',{className:'lv-thumb'},thumb?h('img',{src:thumb,alt:'',loading:'lazy',decoding:'async'}):h('span',{'aria-hidden':true},'▷')),h('span',{className:'lv-row-copy'},h('small',null,[video.week?'Java '+video.week:'',video.topicTitle||''].filter(Boolean).join(' · ')),h('strong',null,video.title),h('span',{className:'lv-meta'},state.completed?'E përfunduar':position?'Vazhdo nga '+time(position):video.duration||'Video',state.duration>0&&h('progress',{value:state.position,max:state.duration,'aria-label':'Përparimi i videos'}))),h('span',{className:'lv-row-arrow','aria-hidden':true},active?'●':'›'));
  }
  function Hub({videos,sourceOf,onOpen,onAdd}){
    useUpdates();const [query,setQuery]=root.React.useState(''),[course,setCourse]=root.React.useState('all'),all=groups(videos);
    const filtered=videos.filter(v=>(course==='all'||String(v.courseId||v.category||'other')===course)&&fold([v.title,v.courseTitle,v.topicTitle,v.summary].join(' ')).includes(fold(query))),sections=groups(filtered);
    const continuing=videos.filter(v=>resume(v)>0).sort((a,b)=>entry(b).updatedAt-entry(a).updatedAt)[0];
    return h('div',{className:'lv-hub'},h('header',{className:'lv-hub-heading'},h('div',null,h('h1',null,'Video mësimore'),h('p',null,'Ligjëratat dhe shpjegimet, sipas lëndës.')),onAdd&&h('button',{type:'button',className:'lv-add',onClick:onAdd,'aria-label':'Shto video mësimore'},'+')),
      continuing&&!query&&course==='all'&&h('section',{className:'lv-continue'},h('span',null,'Vazhdo shikimin'),h(VideoRow,{video:continuing,sourceOf,onOpen})),
      h('div',{className:'lv-filters'},h('input',{type:'search',value:query,onChange:e=>setQuery(e.target.value),placeholder:'Kërko video ose kapitull','aria-label':'Kërko video ose kapitull'}),h('select',{value:course,onChange:e=>setCourse(e.target.value),'aria-label':'Filtro sipas lëndës'},h('option',{value:'all'},'Të gjitha lëndët'),all.map(g=>h('option',{key:g.id,value:g.id},g.title)))),
      root.FakultetiMediaFeed&&h('div',{className:'mf-library-actions'},h('button',{type:'button',disabled:!filtered.length,onClick:()=>onOpen((filtered.find(v=>resume(v)>0)||filtered[0]).id,'scroll')},'▤ Me scroll'),h('button',{type:'button',disabled:!filtered.length,onClick:()=>onOpen((filtered.find(v=>resume(v)>0)||filtered[0]).id,'listen')},'♬ Dëgjo')),
      sections.length?sections.map(g=>h('section',{className:'lv-course-group',key:g.id},h('h2',null,g.title,h('small',null,g.videos.length+' video')),g.videos.map(v=>h(VideoRow,{key:key(v),video:v,sourceOf,onOpen})))):h('p',{className:'lv-empty',role:'status'},'Nuk u gjetën video për këtë kërkim.'));
  }
  function Viewer({video,videos,sourceOf,onOpen,onClose,captionTrack,savedIds=[],onToggleSaved,mode='study',onModeChange}){
    useUpdates();const {useState,useEffect,useRef}=root.React,[tab,setTab]=useState('summary'),[draft,setDraft]=useState(()=>entry(video).notes),[notice,setNotice]=useState(''),owner=useRef(current()),draftRef=useRef(draft),dirty=useRef(false),timer=useRef(null),area=useRef(null);
    const controlsRef=useRef(null),[playback,setPlayback]=useState({ready:false,playing:false,position:entry(video).position,duration:entry(video).duration,rate:1,rates:[1]});
    draftRef.current=draft;
    const persist=()=>{clearTimeout(timer.current);if(!dirty.current)return;const saved=save(video,{notes:draftRef.current},owner.current);if(saved)dirty.current=false;setNotice(saved?'U ruajt':'Shënimi nuk u ruajt. Provo përsëri.');};
    useEffect(()=>{
      const main=root.document.querySelector('main.app-main'),previous=main?.inert,trigger=root.document.activeElement;
      if(main)main.inert=true;area.current?.focus({preventScroll:true});
      const flush=()=>{if(dirty.current)save(video,{notes:draftRef.current},owner.current);};
      const navigate=event=>{if(event.target?.closest?.('nav.mobile-nav button')){flush();onClose();}};
      root.addEventListener('click',navigate,true);root.addEventListener('pagehide',flush);root.document.addEventListener('visibilitychange',flush);
      return()=>{clearTimeout(timer.current);flush();root.removeEventListener('click',navigate,true);root.removeEventListener('pagehide',flush);root.document.removeEventListener('visibilitychange',flush);if(main)main.inert=previous;if(trigger?.isConnected)trigger.focus?.({preventScroll:true});};
    },[]);
    const source=sourceOf(video.url),related=videos.filter(v=>v.courseId===video.courseId),list=(related.length?related:videos).slice().sort((a,b)=>(Number(a.week)||999)-(Number(b.week)||999));
    const transcript=typeof video.transcript==='string'?video.transcript:Array.isArray(video.transcript)?video.transcript.map(s=>typeof s==='string'?s:s.text||'').filter(Boolean).join('\n\n'):'';
    return h('section',{className:'lv-viewer','data-mode':mode,ref:area,tabIndex:-1,role:'region','aria-label':'Video mësimore: '+video.title},
      h('div',{className:'lv-page-top'},h('button',{type:'button',onClick:()=>{persist();onClose();},'aria-label':'Kthehu te videot'},'‹'),h('span',null,'Video mësimore'),onToggleSaved&&h('button',{type:'button',onClick:()=>onToggleSaved(video.id),'aria-pressed':savedIds.includes(video.id),'aria-label':savedIds.includes(video.id)?'Hiq videon nga të ruajturat':'Ruaj videon'},savedIds.includes(video.id)?'♥':'♡')),
      onModeChange&&root.FakultetiMediaFeed&&h(root.FakultetiMediaFeed.Modes,{mode,onChange:value=>{persist();controlsRef.current?.flush?.();onModeChange(value);}}),
      mode==='scroll'&&root.FakultetiMediaFeed?h(root.FakultetiMediaFeed.Deck,{video,videos,sourceOf,onOpen,captionTrack,onStudy:()=>{controlsRef.current?.flush?.();onModeChange?.('study');},savedIds,onToggleSaved,controlsRef,onPlayback:setPlayback}):h('div',{className:'lv-content'},h(Player,{key:key(video),video,source,captionTrack,controlsRef,onPlayback:setPlayback}),
        h('header',{className:'lv-video-heading'},h('p',null,[video.courseTitle,video.week?'Java '+video.week:'',video.topicTitle].filter(Boolean).join(' · ')),h('h1',null,video.title),h('small',null,[source?.provider,video.duration].filter(Boolean).join(' · '))),
        mode==='listen'&&root.FakultetiMediaFeed&&h(root.FakultetiMediaFeed.ListeningControls,{playback,controlsRef,provider:source?.provider}),
        h('div',{className:'lv-tabs',role:'tablist','aria-label':'Materialet e videos'},[['summary','Përmbledhja'],['transcript','Transkripti'],['notes','Shënimet']].map(([id,label])=>h('button',{type:'button',key:id,id:'lv-tab-'+id,role:'tab','aria-selected':tab===id,'aria-controls':'lv-panel',onClick:()=>{persist();setTab(id);}},label))),
        h('div',{id:'lv-panel',role:'tabpanel','aria-labelledby':'lv-tab-'+tab,className:'lv-panel'},tab==='notes'?h('div',null,h('label',{className:'lv-note-label',htmlFor:'lv-notes'},'Shënimet e tua për këtë video'),h('textarea',{id:'lv-notes',value:draft,maxLength:12000,placeholder:'Shëno atë që dëshiron ta mbash mend…',onChange:e=>{draftRef.current=e.target.value;dirty.current=true;setDraft(e.target.value);setNotice('');clearTimeout(timer.current);timer.current=setTimeout(persist,800);},onBlur:persist}),h('small',{role:'status','aria-live':'polite'},notice||'Ruhen automatikisht për llogarinë tënde në këtë pajisje.')):h('p',null,tab==='summary'?(video.summary||'Kjo video ende nuk ka përmbledhje.'):(transcript||'Transkripti i kësaj videoje ende nuk është shtuar. Titrat e disponueshëm mund t’i aktivizosh në luajtësin e videos.'))),
        h('section',{className:'lv-course-group lv-lesson-list'},h('h2',null,'Ligjëratat e lëndës',h('small',null,list.length+' video')),list.map(v=>h(VideoRow,{key:key(v),video:v,sourceOf,active:key(v)===key(video),onOpen:id=>{persist();onOpen(id);}})))));
  }
  root.FakultetiVideoLearning=Object.freeze({key,read,entry,save,resume,time,groups,youtubeURL,bindYouTube,useNavigation,Hub,Viewer,Player});
})(window);
