function homeStoryOrder(feed, external, readIds, states) {
  const read = new Set(readIds);
  const unopened = [], opened = [];
  const index = new Map(feed.map((item,position)=>[item,position]));
  const ordered = [...external, ...feed.filter(item=>!item.externalStory).slice(0,8)];
  for (const item of ordered) {
    const seen = item.externalStory ? states.get(item.id)?.seen : read.has(String(item.id));
    (seen ? opened : unopened).push(item);
  }
  return { homeStories:unopened.concat(opened), feedIndex:index };
}

function findStoryOffset(offsets, target) {
  let low = 0, high = offsets.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (offsets[middle] < target) low = middle + 1;
    else high = middle;
  }
  return low;
}

// Keep the same snap positions as the full row, including its two thumbnail sizes.
function StoryRail({items,renderItem,className,style}) {
  const rail=React.useRef(null);
  const [viewport,setViewport]=React.useState({left:0,width:960,gap:14});
  React.useLayoutEffect(()=>{
    const el=rail.current;
    let frame=0;
    const measure=()=>{
      const next={left:el.scrollLeft,width:el.clientWidth,gap:parseFloat(getComputedStyle(el).columnGap)||0};
      setViewport(old=>old.left===next.left&&old.width===next.width&&old.gap===next.gap?old:next);
    };
    const onScroll=()=>{
      if(frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const left=el.scrollLeft;
        setViewport(previous=>previous.left===left?previous:{...previous,left});
      });
    };
    const onWheel=e=>{
      if(el.scrollWidth<=el.clientWidth+1||Math.abs(e.deltaX)>=Math.abs(e.deltaY))return;
      e.preventDefault();
      el.scrollBy({left:e.deltaY*(e.deltaMode===1?16:1),behavior:'auto'});
    };
    const observer=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;
    observer?.observe(el);window.addEventListener('resize',measure);
    el.addEventListener('scroll',onScroll,{passive:true});el.addEventListener('wheel',onWheel,{passive:false});
    measure();
    return ()=>{observer?.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',measure);el.removeEventListener('scroll',onScroll);el.removeEventListener('wheel',onWheel);};
  },[]);
  const offsets=React.useMemo(()=>{
    const positions=[0];
    for(const item of items)positions.push(positions.at(-1)+(item.externalStory?68:84)+viewport.gap);
    return positions;
  },[items,viewport.gap]);
  const buffer=Math.max(400,viewport.width);
  const first=Math.max(0,Math.min(items.length-1,findStoryOffset(offsets,viewport.left-buffer)-1));
  const last=Math.min(items.length,Math.max(first+1,findStoryOffset(offsets,viewport.left+viewport.width+buffer)));
  const spacer=(key,width)=>React.createElement('span',{key,'aria-hidden':true,style:{flex:'0 0 '+Math.max(0,width-viewport.gap)+'px',pointerEvents:'none'}});
  return React.createElement('div',{ref:rail,className,style},first>0&&spacer('before',offsets[first]),
    items.slice(first,last).map(renderItem),last<items.length&&spacer('after',offsets[items.length]-offsets[last]));
}
