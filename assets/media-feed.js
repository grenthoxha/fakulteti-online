/* Media presentations inspired by a lecture app: native scrolling and foreground listening. */
(function(root){
  'use strict';
  const h=(...args)=>root.React.createElement(...args),learning=()=>root.FakultetiVideoLearning;
  const icon=path=>h('svg',{width:18,height:18,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.7,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:path}));
  function Modes({mode,onChange}){return h('nav',{className:'mf-modes','aria-label':'Pamja e medias'},[['study','Mësim','M4 4h16v16H4zM8 8h8M8 12h8M8 16h4'],['scroll','Me scroll','M7 8l5-5 5 5M7 16l5 5 5-5M12 3v18'],['listen','Dëgjo','M4 14v-3a8 8 0 0116 0v3M4 12h3v8H4zM17 12h3v8h-3z']].map(([id,label,path])=>h('button',{type:'button',key:id,'aria-pressed':mode===id,onClick:()=>onChange(id)},icon(path),label)));}
  function bindDeck(element,{index,count,onSelect}){
    let alive=true,timer=null,last=index,height=element.clientHeight,dragging=false;
    const position=()=>{clearTimeout(timer);height=element.clientHeight;if(height)element.scrollTop=index*height;};
    const settle=()=>{
      clearTimeout(timer);
      if(!alive||!height||dragging)return;
      const next=Math.max(0,Math.min(count-1,Math.round(element.scrollTop/height)));
      if(next!==last){last=next;onSelect(next);}
    };
    const scroll=()=>{clearTimeout(timer);timer=setTimeout(settle,120);};
    const touch=()=>{dragging=true;clearTimeout(timer);},release=()=>{if(dragging){dragging=false;scroll();}},mouse=event=>{if(event.pointerType==='mouse')touch();};
    const resize=()=>{if(height!==element.clientHeight)position();};
    const observer=root.ResizeObserver?new root.ResizeObserver(resize):null;observer?.observe(element);root.addEventListener('resize',resize);element.addEventListener('scroll',scroll,{passive:true});element.addEventListener('scrollend',settle);element.addEventListener('touchstart',touch,{passive:true});element.addEventListener('pointerdown',mouse,{passive:true});root.addEventListener('touchend',release,{passive:true});root.addEventListener('touchcancel',release,{passive:true});root.addEventListener('pointerup',release,{passive:true});position();
    return()=>{alive=false;clearTimeout(timer);observer?.disconnect();root.removeEventListener('resize',resize);element.removeEventListener('scroll',scroll);element.removeEventListener('scrollend',settle);element.removeEventListener('touchstart',touch);element.removeEventListener('pointerdown',mouse);root.removeEventListener('touchend',release);root.removeEventListener('touchcancel',release);root.removeEventListener('pointerup',release);};
  }
  function Deck({video,videos,sourceOf,onOpen,captionTrack,onStudy,savedIds=[],onToggleSaved,controlsRef,onPlayback}){
    const feed=root.React.useRef(null),index=Math.max(0,videos.findIndex(v=>learning().key(v)===learning().key(video)));
    const select=index=>{controlsRef?.current?.flush?.();onOpen(videos[index].id);};
    root.React.useLayoutEffect(()=>feed.current?bindDeck(feed.current,{index,count:videos.length,onSelect:select}):undefined,[video.id,videos.length,index]);
    const step=delta=>{const next=index+delta;if(next>=0&&next<videos.length)select(next);};
    return h('div',{className:'mf-scroll-deck',ref:feed,tabIndex:0,role:'feed','aria-label':'Videot me scroll',onKeyDown:e=>{if(/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target?.tagName))return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();step(e.key==='ArrowDown'?1:-1);}}},videos.map((item,i)=>{
      const active=i===index,source=sourceOf(item.url),thumb=item.thumbnail||source?.thumbnail;
      return h('article',{className:'mf-slide',key:learning().key(item),'aria-label':item.title,'aria-posinset':i+1,'aria-setsize':videos.length,'aria-hidden':!active,inert:active?undefined:''},
        thumb&&h('img',{className:'mf-backdrop',src:thumb,alt:'',loading:Math.abs(i-index)<2?'eager':'lazy',decoding:'async'}),
        h('div',{className:'mf-slide-content'},active?h(learning().Player,{key:learning().key(item),video:item,source,captionTrack,controlsRef,onPlayback}):h('div',{className:'mf-preview'},thumb&&h('img',{src:thumb,alt:'',loading:Math.abs(i-index)<2?'eager':'lazy'})),
          h('div',{className:'mf-caption'},h('p',null,[item.courseTitle,item.week?'Java '+item.week:''].filter(Boolean).join(' · ')),h('h1',null,item.title),h('small',null,[source?.provider,item.duration].filter(Boolean).join(' · '))),
          active&&h('div',{className:'mf-slide-actions'},h('button',{type:'button',onClick:onStudy},icon('M5 4h14v16H5zM8 8h8M8 12h8M8 16h5'),'Mësimi dhe shënimet'),onToggleSaved&&h('button',{type:'button',onClick:()=>onToggleSaved(item.id),'aria-pressed':savedIds.includes(item.id),'aria-label':savedIds.includes(item.id)?'Hiq videon nga të ruajturat':'Ruaj videon'},icon('M6 3h12v18l-6-4-6 4z'))),
          active&&h('div',{className:'mf-scroll-footer'},h('button',{type:'button',disabled:index===0,onClick:()=>step(-1),'aria-label':'Videoja paraprake'},icon('M6 14l6-6 6 6')),h('span',null,(index+1)+' / '+videos.length),h('button',{type:'button',disabled:index===videos.length-1,onClick:()=>step(1),'aria-label':'Videoja tjetër'},icon('M6 10l6 6 6-6'))),
          active&&videos.length>1&&h('p',{className:'mf-scroll-hint'},'Rrëshqit lart për videon tjetër')));
    }));
  }
  function ListeningControls({playback,controlsRef,provider}){
    if(provider!=='YouTube')return h('p',{className:'mf-listening-note'},'Për dëgjim përdor kontrollet e luajtësit më sipër.');
    const ready=playback.ready&&Boolean(controlsRef.current),clock=learning().time;
    return h('section',{className:'mf-listening-controls','aria-label':'Kontrollet e dëgjimit'},
      h('div',{className:'mf-listening-status'},h('span',{className:'mf-wave','data-playing':String(playback.playing),'aria-hidden':true},[0,1,2,3,4].map(i=>h('i',{key:i,style:{animationDelay:(i*.13)+'s'}}))),h('span',null,'Dëgjim · YouTube'),h('span',{className:'mf-clock'},clock(playback.position)+' / '+clock(playback.duration))),
      h('div',{className:'mf-transport'},h('button',{type:'button',disabled:!ready,onClick:()=>controlsRef.current?.seek(-15),'aria-label':'Kthehu 15 sekonda'},icon('M4 10a8 8 0 111 9M4 4v6h6'),h('small',null,'15')),h('button',{type:'button',className:'mf-play',disabled:!ready,onClick:()=>controlsRef.current?.toggle(),'aria-label':playback.playing?'Pauzë':'Vazhdo dëgjimin'},playback.playing?icon('M8 5v14M16 5v14'):icon('M8 4l12 8-12 8z')),h('button',{type:'button',disabled:!ready,onClick:()=>controlsRef.current?.seek(15),'aria-label':'Kalo 15 sekonda përpara'},icon('M20 10a8 8 0 10-1 9M20 4v6h-6'),h('small',null,'15'))),
      h('label',{className:'mf-rate'},'Shpejtësia',h('select',{value:playback.rate||1,disabled:!ready,onChange:e=>controlsRef.current?.rate(Number(e.target.value)),'aria-label':'Shpejtësia e dëgjimit'},(playback.rates?.length?playback.rates:[1]).map(rate=>h('option',{value:rate,key:rate},rate+'×')))),
      h('p',{className:'mf-listening-note'},'Videoja qëndron e dukshme gjatë dëgjimit.'));
  }
  root.FakultetiMediaFeed=Object.freeze({Modes,Deck,bindDeck,ListeningControls});
})(window);
