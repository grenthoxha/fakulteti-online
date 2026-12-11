// Keep the same snap positions as the full row, including its two thumbnail sizes.
function StoryRail({items,renderItem,className,style}) {
  const rail=React.useRef(null);
  const [viewport,setViewport]=React.useState({left:0,width:960,gap:14});
  React.useLayoutEffect(()=>{
    const el=rail.current;
    let frame=0;
    const measure=()=>{
      frame=0;
      const next={left:el.scrollLeft,width:el.clientWidth,gap:parseFloat(getComputedStyle(el).columnGap)||0};
      setViewport(old=>old.left===next.left&&old.width===next.width&&old.gap===next.gap?old:next);
    };
    const onScroll=()=>{if(!frame)frame=requestAnimationFrame(measure);};
    const onWheel=e=>{
      if(el.scrollWidth<=el.clientWidth+1||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
      e.preventDefault();
      el.scrollBy({left:e.deltaY*(e.deltaMode===1?16:1),behavior:'auto'});
    };
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(onScroll):null;
    observer?.observe(el);window.addEventListener('resize',onScroll);
    el.addEventListener('scroll',onScroll,{passive:true});el.addEventListener('wheel',onWheel,{passive:false});
    measure();
    return ()=>{observer?.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',onScroll);el.removeEventListener('scroll',onScroll);el.removeEventListener('wheel',onWheel);};
  },[]);
  const offsets=[0];
  for(const item of items)offsets.push(offsets[offsets.length-1]+(item.externalStory?68:84)+viewport.gap);
  let first=0,last=items.length;
  const buffer=Math.max(400,viewport.width);
  while(first<items.length-1&&offsets[first+1]<viewport.left-buffer)first++;
  while(last>first+1&&offsets[last]>viewport.left+viewport.width+buffer+(84+viewport.gap))last--;
  const spacer=(key,width)=>React.createElement('span',{key,'aria-hidden':true,style:{flex:'0 0 '+Math.max(0,width-viewport.gap)+'px',pointerEvents:'none'}});
  return React.createElement('div',{ref:rail,className,style},first>0&&spacer('before',offsets[first]),
    items.slice(first,last).map(renderItem),last<items.length&&spacer('after',offsets[items.length]-offsets[last]));
}
