/* Native-like page motion. Only page content moves; app chrome and readers keep their own controls. */
(function(root){
  'use strict';
  const primary=['home','week','courses','student','settings'], tabs=['path','study','materials','notes'];
  let pending=null,active=null,expiry=null;
  const section=value=>!value||value==='overview'?'path':value;
  const primarySwitch=(from,to)=>from?.view!==to?.view&&primary.includes(from?.view)&&primary.includes(to?.view);
  const instantSwitch=(from,to)=>primarySwitch(from,to)||(from?.view==='student'&&to?.view==='student');
  function key(route){
    if(!route)return '';
    if(route.view==='course')return ['course',route.courseId||'',section(route.tab),['lecture','read','syllabus'].includes(route.tab)?route.chapter||0:''].join(':');
    return route.view==='student'?'student:'+String(route.studentTab||'exams').replace('_redirect',''):route.view;
  }
  function direction(from,to,back=false){
    if(back)return -1;
    const a=primary.indexOf(from?.view),b=primary.indexOf(to?.view);
    if(a>=0&&b>=0&&a!==b)return Math.sign(b-a);
    if(from?.view==='student'&&to?.view==='student'){
      const order=['exams','arena','cases'],before=order.indexOf(String(from.studentTab||'exams').replace('_redirect','')),after=order.indexOf(String(to.studentTab||'exams').replace('_redirect',''));
      if(before>=0&&after>=0&&before!==after)return Math.sign(after-before);
    }
    if(from?.view==='course'&&to?.view==='course'&&from.courseId===to.courseId){
      const before=section(from.tab),after=section(to.tab),i=tabs.indexOf(before),j=tabs.indexOf(after);
      if(i>=0&&j>=0&&i!==j)return Math.sign(j-i);
      const depth=value=>value==='path'?0:['study','materials','notes'].includes(value)?1:value==='lecture'?2:3;
      if(depth(before)!==depth(after))return Math.sign(depth(after)-depth(before));
      if(before===after&&Number(from.chapter)!==Number(to.chapter))return Math.sign(Number(to.chapter)-Number(from.chapter))||1;
    }
    return 1;
  }
  const reduced=()=>root.document?.hidden||root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function discard(){root.clearTimeout(expiry);expiry=null;pending?.overlay?.remove();pending=null;}
  function reset(){discard();active?.cancel();}
  function prepare({from,to,back=false,swipe=false}){
    if(swipe||key(from)===key(to))return;
    if(reduced()||instantSwitch(from,to)){reset();return;}
    if(pending&&key(pending.from)===key(from)){pending.to=to;pending.back=pending.back||back;return;}
    reset();
    const doc=root.document,main=doc?.querySelector('main.app-main');
    if(!main||typeof main.animate!=='function'||doc.querySelector('[role="dialog"][aria-modal="true"]'))return;
    const rect=main.getBoundingClientRect(),top=Math.max(0,doc.querySelector('header.app-header')?.getBoundingClientRect().bottom||0),bottom=doc.querySelector('nav.mobile-nav')?.getBoundingClientRect().top;
    const height=Math.max(0,Math.min(root.innerHeight,Number.isFinite(bottom)&&bottom>top?bottom:root.innerHeight)-top);
    if(!rect.width||!height)return;
    const copy=main.cloneNode(true),overlay=doc.createElement('div');
    copy.removeAttribute('id');copy.removeAttribute('data-view');copy.removeAttribute('data-page-swipe');
    copy.querySelectorAll('[id],[autofocus]').forEach(node=>{node.removeAttribute('id');node.removeAttribute('autofocus');});
    copy.querySelectorAll('iframe,video,audio,script,[role="dialog"]').forEach(node=>node.remove());
    const background=root.getComputedStyle(doc.documentElement).getPropertyValue('--page').trim()||'#f4f7fb';
    overlay.className='page-motion-outgoing'+(main.closest('.app-premium')?' app-premium':'');overlay.setAttribute('aria-hidden','true');overlay.setAttribute('inert','');
    Object.assign(overlay.style,{position:'fixed',left:rect.left+'px',top:top+'px',width:rect.width+'px',height:height+'px',overflow:'hidden',pointerEvents:'none',zIndex:'10',background});
    Object.assign(copy.style,{position:'absolute',left:'0',top:(rect.top-top)+'px',width:rect.width+'px',height:rect.height+'px',margin:'0',transform:'none',willChange:'transform'});
    overlay.appendChild(copy);pending={from,to,back,overlay,copy,background};
    expiry=root.setTimeout(discard,240);
  }
  function play(main,{from,to,swipe}){
    const saved=pending;pending=null;root.clearTimeout(expiry);expiry=null;
    active?.cancel();
    if(reduced()||(!swipe&&instantSwitch(from,to))||!main||typeof main.animate!=='function'){saved?.overlay.remove();return null;}
    const width=main.clientWidth||root.innerWidth,back=direction(saved?.from||from,to,saved?.back)===-1;
    const old={position:main.style.position,zIndex:main.style.zIndex,willChange:main.style.willChange,backgroundColor:main.style.backgroundColor},oldMotion=main.getAttribute('data-page-motion');
    const restore=()=>{Object.assign(main.style,old);if(oldMotion==null)main.removeAttribute('data-page-motion');else main.setAttribute('data-page-motion',oldMotion);};
    const duration=swipe?.duration||180,easing='cubic-bezier(.22,.72,.18,1)';
    let incoming,outgoing,entry;
    const cleanup=()=>{
      saved?.overlay.remove();
      if(active!==entry)return;
      restore();active=null;
    };
    try{
      main.setAttribute('data-page-motion',back?'back':'forward');
      Object.assign(main.style,{position:root.getComputedStyle(main).position==='static'?'relative':root.getComputedStyle(main).position,zIndex:back&&!swipe?'9':'11',willChange:'transform',backgroundColor:swipe?'transparent':saved?.background||root.getComputedStyle(root.document.documentElement).getPropertyValue('--page').trim()||'#f4f7fb'});
      if(saved&&!swipe){
        root.document.body.appendChild(saved.overlay);
        outgoing=saved.copy.animate([{transform:'translate3d(0,0,0)'},{transform:`translate3d(${back?width:-width*.22}px,0,0)`}],{duration,easing,fill:'forwards'});
        outgoing.finished.catch(()=>{});
      }else saved?.overlay.remove();
      incoming=main.animate([{transform:`translate3d(${swipe?swipe.from:back?-width*.22:width}px,0,0)`},{transform:'translate3d(0,0,0)'}],{duration,easing});
      entry={get playState(){return incoming.playState;},cancel(){incoming.cancel();outgoing?.cancel();cleanup();},finished:incoming.finished};active=entry;
      incoming.finished.then(()=>{outgoing?.cancel();cleanup();},()=>{outgoing?.cancel();cleanup();});
      return entry;
    }catch{incoming?.cancel();outgoing?.cancel();saved?.overlay.remove();restore();return null;}
  }
  root.FakultetiPageMotion=Object.freeze({key,direction,prepare,play,reset});
})(window);
