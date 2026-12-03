/* Native, lazy document reader. Source material is never embedded from Drive. */
(function (global) {
  'use strict';
  const React = global.React, h = React.createElement;
  const base = new URL('.', document.currentScript.src), READING_KEY = 'u_course_material_reading_v1';
  const pdfBase = base.protocol === 'file:' ? new URL('https://grenthoxha.github.io/fakulteti-online/assets/vendor/pdfjs/') : new URL('vendor/pdfjs/', base);
  const safePreview = file => /^[a-f0-9]{32}\.(?:pdf|jpg|json)$/.test(file?.preview?.path || '') ? 'https://fakulteti-aprovimet.personalebuds.chatgpt.site/api/materials/' + file.preview.path : '';
  let pdfLibrary, sharedWorker, workerReady;
  const loadPdf = () => pdfLibrary || (pdfLibrary = import(new URL('pdf.mjs', pdfBase).href).then(lib => {
    lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.mjs', pdfBase).href; return lib;
  }).catch(error => { pdfLibrary = null; throw error; }));
  // Warm the module and worker while the material list is open; never download a book here.
  const preparePdf = () => loadPdf().then(async lib => {
    if (!sharedWorker || sharedWorker.destroyed) {
      const worker = sharedWorker = new lib.PDFWorker();
      workerReady = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Lexuesi nuk u përgatit. Provo përsëri.')), 12000);
        worker.promise.then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
      }).catch(error => { worker.destroy(); if (sharedWorker === worker) { sharedWorker = null; workerReady = null; } throw error; });
    }
    const worker = sharedWorker; await workerReady;
    return { lib, worker };
  });
  const openPdfTask = ({lib,worker}, source) => lib.getDocument({
    ...source, worker, isEvalSupported:false, enableXfa:false, cMapUrl:new URL('cmaps/',pdfBase).href,
    cMapPacked:true, standardFontDataUrl:new URL('standard_fonts/',pdfBase).href, wasmUrl:new URL('wasm/',pdfBase).href,
    disableStream:true, disableAutoFetch:true, rangeChunkSize:262144
  });
  const readPosition = (storage, id) => { try { return Math.max(1, Number(JSON.parse(storage?.getItem(READING_KEY) || '{}')[id]) || 1); } catch { return 1; } };
  const savePosition = (storage, id, page) => { try { const saved = JSON.parse(storage?.getItem(READING_KEY) || '{}'); storage?.setItem(READING_KEY, JSON.stringify({ ...saved, [id]: page })); } catch {} };
  const button = (label, child, props) => h('button', { type: 'button', 'aria-label': label, title: label, ...props }, child);
  const clampZoom = value => Math.min(4, Math.max(.7, Number(value) || 1));
  // Resize the document, not the app viewport. Keep the touched point under the fingers.
  function bindZoom(node, content, commit = () => {}, initial = 1, settings = {}) {
    const limit = value => Math.max(settings.min || .7, clampZoom(value));
    let zoom = limit(initial), pinch = null, tap = null, start = null, wheelTimer, suppressTap = 0, zoomFrame = null, pending = null;
    const stop = event => { if (event.cancelable) event.preventDefault(); event.stopPropagation(); };
    const point = event => { const rect = node.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
    const middle = touches => point({ clientX: (touches[0].clientX + touches[1].clientX) / 2, clientY: (touches[0].clientY + touches[1].clientY) / 2 });
    const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const apply = (value, at = { x: node.clientWidth / 2, y: node.clientHeight / 2 }, anchor) => {
      const next = limit(value);
      anchor ||= { x: (node.scrollLeft + at.x - content.offsetLeft) / zoom, y: (node.scrollTop + at.y - content.offsetTop) / zoom };
      zoom = next; content.style.setProperty('--cm-zoom', String(zoom));
      node.scrollLeft = Math.max(0, content.offsetLeft + anchor.x * zoom - at.x);
      node.scrollTop = Math.max(0, content.offsetTop + anchor.y * zoom - at.y);
      settings.onChange?.(zoom);
    };
    const flush = () => { if (zoomFrame !== null) global.cancelAnimationFrame(zoomFrame); zoomFrame = null; if (pending) { const value = pending; pending = null; apply(...value); } };
    const move = (...value) => { if (!settings.batch) return apply(...value); pending = value; if (zoomFrame === null) zoomFrame = global.requestAnimationFrame(() => { zoomFrame = null; flush(); }); };
    const zoomAt = (value, at) => { apply(value, at); commit(zoom); };
    const touchStart = event => {
      if (event.touches.length === 2) {
        stop(event); start = null; tap = null;
        settings.onGesture?.(true);
        const at = middle(event.touches);
        pinch = { distance: Math.max(1, distance(event.touches)), zoom, anchor: { x: (node.scrollLeft + at.x - content.offsetLeft) / zoom, y: (node.scrollTop + at.y - content.offsetTop) / zoom } };
      } else if (event.touches.length === 1) start = { ...point(event.touches[0]), time: Date.now(), moved: false };
    };
    const touchMove = event => {
      if (pinch && event.touches.length >= 2) { stop(event); move(pinch.zoom * distance(event.touches) / pinch.distance, middle(event.touches), pinch.anchor); }
      else if (start && event.touches.length) { const at = point(event.touches[0]); if (Math.hypot(at.x - start.x, at.y - start.y) > 8) start.moved = true; }
    };
    const touchEnd = event => {
      if (pinch) { stop(event); if (event.touches.length < 2) { flush(); pinch = null; start = null; suppressTap = Date.now() + 450; settings.onGesture?.(false); commit(zoom); } return; }
      if (!start || start.moved || event.touches.length || Date.now() - start.time > 300 || Date.now() < suppressTap) { start = null; return; }
      const at = start; start = null;
      if (tap && Date.now() - tap.time < 320 && Math.hypot(at.x - tap.x, at.y - tap.y) < 32) { stop(event); tap = null; zoomAt(zoom > 1.05 ? 1 : 2.3, at); }
      else tap = { ...at, time: Date.now() };
    };
    const cancel = () => { flush(); if (pinch) { settings.onGesture?.(false); commit(zoom); } pinch = null; start = null; tap = null; };
    const doubleClick = event => { stop(event); zoomAt(zoom > 1.05 ? 1 : 2.3, point(event)); };
    const wheel = event => { if (!event.ctrlKey) return; stop(event); apply(zoom * Math.exp(-event.deltaY * .008), point(event)); clearTimeout(wheelTimer); wheelTimer = setTimeout(() => commit(zoom), 140); };
    const key = event => { if (event.target !== node || !['+', '=', '-', '0'].includes(event.key)) return; stop(event); zoomAt(event.key === '0' ? 1 : zoom * (event.key === '-' ? 1 / 1.2 : 1.2)); };
    const options = { passive: false }, listeners = { touchstart: touchStart, touchmove: touchMove, touchend: touchEnd, touchcancel: cancel, dblclick: doubleClick, wheel, keydown: key };
    for (const [name, fn] of Object.entries(listeners)) node.addEventListener(name, fn, options);
    return () => { clearTimeout(wheelTimer); if (zoomFrame !== null) global.cancelAnimationFrame(zoomFrame); pending = null; for (const [name, fn] of Object.entries(listeners)) node.removeEventListener(name, fn); };
  }
  function bindRenderedZoom(node,content,commit,initial=1){
    initial=clampZoom(initial);
    const proxy={get offsetLeft(){return content.offsetLeft;},get offsetTop(){return content.offsetTop;},style:{setProperty(name,value){if(name==='--cm-zoom')content.style.setProperty('zoom',String(Number(value)/initial));}}};
    const cleanup=bindZoom(node,proxy,commit,initial);return()=>{cleanup();content.style.removeProperty('zoom');};
  }
  // The book has fixed layout dimensions. Gestures only move its compositor layer;
  // PDF resolution is refreshed after release, never while fingers are moving.
  function bindBookZoom(node, content, { initial = 1, onCommit = () => {}, onLock = () => {} } = {}) {
    let scale = Math.max(1, clampZoom(initial)), x = 0, y = 0, committed = scale, pinch = null, pan = null, tap = null, suppressTap = 0;
    let pending = null, motion = null, wheelTimer, destroyed = false;
    const previousTouchAction = node.style.touchAction;
    const stop = event => { if (event.cancelable) event.preventDefault(); event.stopPropagation(); };
    const point = event => { const rect = node.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; };
    const middle = touches => point({ clientX: (touches[0].clientX + touches[1].clientX) / 2, clientY: (touches[0].clientY + touches[1].clientY) / 2 });
    const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const fittedAxis = (view, sheet, value) => sheet <= view ? (view - sheet) / 2 : Math.min(0, Math.max(view - sheet, value));
    const bounds = (z, tx, ty) => ({
      x: fittedAxis(node.clientWidth, content.offsetWidth * z, tx),
      y: fittedAxis(node.clientHeight, content.offsetHeight * z, ty)
    });
    const draw = () => { pending = null; if (destroyed) return; content.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`; content.style.setProperty('--br-scale', String(scale)); node.style.touchAction = scale > 1.01 ? 'none' : 'pan-x'; };
    const paint = () => { if (pending === null && !destroyed) pending = frame(draw); };
    const cancelMotion = () => { if (motion !== null) global.cancelAnimationFrame(motion); motion = null; };
    const lock = active => { content.style.willChange = active ? 'transform' : ''; onLock(active || scale > 1.01); };
    const finish = () => { lock(false); if (Math.abs(committed - scale) > .001) { committed = scale; onCommit(scale); } };
    const position = (z, tx, ty) => { scale = Math.min(4, Math.max(1, Number(z) || 1)); ({ x, y } = bounds(scale, tx, ty)); paint(); };
    const zoomAt = (z, at = { x: node.clientWidth / 2, y: node.clientHeight / 2 }, animate = true) => {
      cancelMotion(); const targetScale = Math.min(4, Math.max(1, Number(z) || 1)), anchor = { x: (at.x - x) / scale, y: (at.y - y) / scale }, target = bounds(targetScale, at.x - anchor.x * targetScale, at.y - anchor.y * targetScale);
      if (!animate || global.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { position(targetScale, target.x, target.y); finish(); return; }
      const from = { x, y, scale }, began = Date.now(); lock(true);
      const step = () => { const t = Math.min(1, (Date.now() - began) / 190), eased = 1 - (1 - t) ** 3; position(from.scale + (targetScale - from.scale) * eased, from.x + (target.x - from.x) * eased, from.y + (target.y - from.y) * eased); if (t < 1) motion = frame(step); else { motion = null; finish(); } }; motion = frame(step);
    };
    const inertia = velocity => {
      cancelMotion(); let vx = velocity?.x || 0, vy = velocity?.y || 0, last = Date.now(), elapsed = 0;
      if (Math.hypot(vx, vy) < .04) return finish(); lock(true);
      const step = () => { const now = Date.now(), dt = Math.max(8, Math.min(32, now - last)); last = now; elapsed += dt; const before = { x, y }, next = bounds(scale, x + vx * dt, y + vy * dt); position(scale, next.x, next.y); vx = before.x === next.x ? 0 : vx * Math.pow(.9, dt / 16); vy = before.y === next.y ? 0 : vy * Math.pow(.9, dt / 16); if (elapsed < 650 && Math.hypot(vx, vy) > .02) motion = frame(step); else { motion = null; finish(); } }; motion = frame(step);
    };
    const beginPan = at => ({ at, x, y, moved: false, time: Date.now(), last: { x, y, time: Date.now() }, velocity: { x: 0, y: 0 } });
    const movePan = (event, at) => {
      if (!pan) return; const dx = at.x - pan.at.x, dy = at.y - pan.at.y;
      if (!pan.moved && Math.hypot(dx, dy) <= 6) return;
      if (scale <= 1.01 && Math.abs(dx) >= Math.abs(dy)) { pan = null; return; } // Native horizontal page swipe.
      stop(event); pan.moved = true; tap = null; lock(true); position(scale, scale > 1.01 ? pan.x + dx : 0, pan.y + dy);
      const now = Date.now(), dt = Math.max(8, now - pan.last.time); pan.velocity = { x: Math.max(-3, Math.min(3, (x - pan.last.x) / dt)), y: Math.max(-3, Math.min(3, (y - pan.last.y) / dt)) }; pan.last = { x, y, time: now };
    };
    const touchStart = event => {
      cancelMotion();
      if (event.touches.length === 2) { stop(event); const at = middle(event.touches); pinch = { scale, distance: Math.max(1, distance(event.touches)), anchor: { x: (at.x - x) / scale, y: (at.y - y) / scale } }; pan = tap = null; lock(true); }
      else if (event.touches.length === 1) pan = beginPan(point(event.touches[0]));
    };
    const touchMove = event => {
      if (pinch && event.touches.length >= 2) { stop(event); const at = middle(event.touches), z = Math.min(4, Math.max(1, pinch.scale * distance(event.touches) / pinch.distance)); position(z, at.x - pinch.anchor.x * z, at.y - pinch.anchor.y * z); }
      else if (event.touches.length === 1) movePan(event, point(event.touches[0]));
    };
    const touchEnd = event => {
      if (pinch) { stop(event); if (event.touches.length < 2) { pinch = null; suppressTap = Date.now() + 450; finish(); pan = event.touches.length ? beginPan(point(event.touches[0])) : null; } return; }
      if (event.touches.length || !pan) return; const ended = pan; pan = null;
      if (ended.moved) { suppressTap = Date.now() + 350; inertia(Date.now() - ended.last.time < 90 ? ended.velocity : null); return; }
      finish(); if (Date.now() < suppressTap || Date.now() - ended.time > 300) return;
      if (tap && Date.now() - tap.time < 320 && Math.hypot(ended.at.x - tap.x, ended.at.y - tap.y) < 32) { stop(event); tap = null; zoomAt(scale > 1.01 ? 1 : 2.3, ended.at); } else tap = { ...ended.at, time: Date.now() };
    };
    const cancel = () => { pinch = pan = tap = null; cancelMotion(); finish(); };
    const wheel = event => {
      if (!event.ctrlKey && scale <= 1.01 && Math.abs(event.deltaX || 0) > Math.abs(event.deltaY || 0)) return;
      stop(event); cancelMotion(); lock(true);
      if (event.ctrlKey) { const at = point(event), z = Math.min(4, Math.max(1, scale * Math.exp(-event.deltaY * .008))); position(z, at.x - (at.x - x) / scale * z, at.y - (at.y - y) / scale * z); }
      else position(scale, x - (event.deltaX || 0), y - (event.deltaY || 0));
      clearTimeout(wheelTimer); wheelTimer = setTimeout(finish, 140);
    };
    const mouseDown = event => { if (event.pointerType !== 'mouse' || event.button !== 0 || scale <= 1.01) return; cancelMotion(); pan = { ...beginPan(point(event)), pointer: event.pointerId }; node.setPointerCapture?.(event.pointerId); };
    const mouseMove = event => { if (event.pointerType === 'mouse' && pan?.pointer === event.pointerId) movePan(event, point(event)); };
    const mouseUp = event => { if (event.pointerType !== 'mouse' || pan?.pointer !== event.pointerId) return; const ended = pan; pan = null; node.releasePointerCapture?.(event.pointerId); if (ended.moved) inertia(ended.velocity); else finish(); };
    const key = event => { if (event.target !== node) return; if (['ArrowUp','ArrowDown'].includes(event.key) || scale > 1.01 && ['ArrowLeft','ArrowRight','PageUp','PageDown'].includes(event.key)) { stop(event); cancelMotion(); position(scale,x+(event.key==='ArrowLeft'?40:event.key==='ArrowRight'?-40:0),y+(event.key==='ArrowUp'?40:event.key==='ArrowDown'?-40:event.key==='PageUp'?node.clientHeight*.8:event.key==='PageDown'?-node.clientHeight*.8:0)); return; } if (!['+', '=', '-', '0'].includes(event.key)) return; stop(event); zoomAt(event.key === '0' ? 1 : scale * (event.key === '-' ? 1 / 1.2 : 1.2)); };
    const reveal = event => {
      const view = node.getBoundingClientRect(), hit = event.detail;
      const shiftX = hit.left < view.left || hit.right > view.right ? (view.left + view.right - hit.left - hit.right) / 2 : 0;
      const shiftY = hit.top < view.top || hit.bottom > view.bottom ? (view.top + view.bottom - hit.top - hit.bottom) / 2 : 0;
      if (shiftX || shiftY) position(scale, x + shiftX, y + shiftY);
    };
    const listeners = { touchstart: touchStart, touchmove: touchMove, touchend: touchEnd, touchcancel: cancel, pointerdown: mouseDown, pointermove: mouseMove, pointerup: mouseUp, pointercancel: event => { if (event.pointerType === 'mouse') cancel(); }, dblclick: event => { stop(event); zoomAt(scale > 1.01 ? 1 : 2.3, point(event)); }, wheel, keydown: key, 'book-find-reveal': reveal };
    Object.entries(listeners).forEach(([name, fn]) => node.addEventListener(name, fn, { passive: false }));
    const resize = () => { position(scale, x, y); };
    const observer = global.ResizeObserver ? new global.ResizeObserver(resize) : null; observer?.observe(node); observer?.observe(content); ({ x, y } = bounds(scale, x, y)); draw(); lock(false);
    return {
      fit() {
        cancelMotion(); clearTimeout(wheelTimer);
        if (pending !== null) global.cancelAnimationFrame(pending);
        pinch = pan = tap = null; scale = 1;
        ({ x, y } = bounds(1, 0, 0)); draw(); finish();
      },
      setScale(value) { if (Math.abs(value - scale) > .001) zoomAt(value); else if (motion !== null && !pinch && !pan) { cancelMotion(); finish(); } },
      getState: () => ({ scale, x, y }),
      destroy() { destroyed = true; cancelMotion(); if (pending !== null) global.cancelAnimationFrame(pending); clearTimeout(wheelTimer); observer?.disconnect(); Object.entries(listeners).forEach(([name, fn]) => node.removeEventListener(name, fn)); content.style.removeProperty('transform'); content.style.removeProperty('will-change'); content.style.removeProperty('--br-scale'); node.style.touchAction = previousTouchAction; }
    };
  }
  function useDocumentZoom(holder, stack, onCommit) {
    React.useEffect(() => { if (holder.current && stack.current) return bindZoom(holder.current, stack.current, onCommit); }, []);
  }
  const frame = fn => global.requestAnimationFrame(fn);
  // Page shells retain scroll geometry; canvases/images exist only near the viewport.
  function ContinuousPages({ count, start = 1, ratio = .7071, rotation = 0, zoom, onZoom, onPage, renderPage, textMode = false, jumpToken = 0, reflowKey = 0 }) {
    const holder = React.useRef(null), stack = React.useRef(null), state = React.useRef({ current: start, restored: false, update: null, anchor: null, width: 320 });
    const [width, setWidth] = React.useState(320), [ratios, setRatios] = React.useState({}), [range, setRange] = React.useState([start, start]);
    useDocumentZoom(holder, stack, onZoom);
    const changeRatio = React.useCallback((number, value) => {
      if (!(value > 0)) return;
      setRatios(previous => {
        if (Math.abs((previous[number] || ratio) - value) < .0001) return previous;
        const node = holder.current, page = stack.current?.children[state.current.current - 1];
        if (node && page) state.current.anchor = { page: state.current.current, offset: node.scrollTop - page.offsetTop };
        return { ...previous, [number]: value };
      });
    }, [ratio]);
    React.useLayoutEffect(() => {
      const node = holder.current, content = stack.current;
      if (!node || !content) return;
      let scheduled = 0, observer;
      const find = y => { let a = 0, b = count - 1; while (a < b) { const m = (a + b) >> 1, el = content.children[m]; if (content.offsetTop + el.offsetTop + el.offsetHeight < y) a = m + 1; else b = m; } return a + 1; };
      const update = () => {
        scheduled = 0;
        const current = find(node.scrollTop + Math.min(120, node.clientHeight * .2));
        state.current.current = current; onPage(current);
        let first = find(Math.max(0, node.scrollTop - node.clientHeight * .7)), last = find(node.scrollTop + node.clientHeight * 1.7);
        if (last - first > 7) { first = Math.max(first, current - 2); last = Math.min(count, first + 7); }
        setRange(previous => previous[0] === first && previous[1] === last ? previous : [first, last]);
      };
      const schedule = () => { if (!scheduled) scheduled = frame(update); };
      const measure = () => {
        const next = Math.max(100, node.clientWidth - 24);
        if (next !== state.current.width) {
          const page = content.children[state.current.current - 1];
          state.current.anchor = { page: state.current.current, offset: node.scrollTop - page.offsetTop, width: next };
          state.current.width = next; setWidth(next);
        }
        schedule();
      };
      state.current.update = schedule;
      if (!state.current.restored) { node.scrollTop = Math.max(0, content.offsetTop + content.children[start - 1].offsetTop - 12); state.current.restored = true; }
      measure();
      if (global.ResizeObserver) { observer = new global.ResizeObserver(measure); observer.observe(node); observer.observe(content); }
      node.addEventListener('scroll', schedule, { passive: true }); global.addEventListener('resize', measure);
      return () => { observer?.disconnect(); if (scheduled) global.cancelAnimationFrame(scheduled); node.removeEventListener('scroll', schedule); global.removeEventListener('resize', measure); state.current.update = null; };
    }, [count, onPage]);
    React.useLayoutEffect(() => {
      const pending = state.current.anchor;
      if (pending?.width && pending.width !== width) return;
      state.current.anchor = null;
      if (pending && holder.current && stack.current?.children[pending.page - 1]) holder.current.scrollTop = stack.current.children[pending.page - 1].offsetTop + pending.offset;
      state.current.update?.();
    }, [ratios, rotation, width, zoom]);
    const view = React.useRef({ rotation, textMode, reflowKey });
    React.useLayoutEffect(() => {
      if (view.current.rotation === rotation && view.current.textMode === textMode && view.current.reflowKey === reflowKey && view.current.reflowKey === reflowKey && view.current.reflowKey === reflowKey && view.current.reflowKey === reflowKey) return;
      view.current = { rotation, textMode, reflowKey };
      const content = stack.current, node = holder.current, page = content?.children[state.current.current - 1];
      if (node && page) { node.scrollTop = Math.max(0, content.offsetTop + page.offsetTop - 12); state.current.update?.(); }
    }, [rotation, textMode, reflowKey]);
    React.useLayoutEffect(() => {
      const content = stack.current, node = holder.current;
      if (content && node && start !== state.current.current) { node.scrollTop = Math.max(0, content.offsetTop + content.children[start - 1].offsetTop - 12); state.current.update?.(); }
    }, [start, jumpToken]);
    return h('div', { className: 'cm-document-scroll', ref: holder, tabIndex: 0, 'aria-label': 'Materiali: rrëshqit për të lexuar; përdor dy gishta ose dy prekje për zmadhim' },
      h('div', { className: 'cm-page-stack' + (textMode ? ' cm-text-flow' : ''), ref: stack, style: { '--cm-base-width': width + 'px', '--cm-zoom': zoom } },
        Array.from({ length: count }, (_, i) => {
          const number = i + 1, natural = ratios[number] || ratio, aspect = rotation % 180 ? 1 / natural : natural;
          return h('div', { key: number, className: 'cm-page-frame', style: { aspectRatio: aspect }, role: 'group', 'aria-label': 'Faqja ' + number },
            number >= range[0] && number <= range[1] ? renderPage(number, width * zoom, changeRatio) : h('span', { className: 'cm-page-placeholder', 'aria-hidden': true }, number));
        })));
  }
  // Only trim a small strip of PDF paper when every sampled pixel in it is white.
  // Leave a safety margin so notes and illustrations at the edges remain visible.
  function bookPaperMargins(canvas) {
    const { width, height } = canvas;
    const strip = Math.floor(width * .12), keep = Math.ceil(width * .025);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context?.getImageData || strip <= keep || height < 1) return [0, 0];
    const scan = (start, reverse) => {
      const { data } = context.getImageData(start, 0, strip, height);
      for (let column = 0; column < strip; column++) {
        let pixel = (reverse ? strip - 1 - column : column) * 4;
        for (let row = 0; row < height; row++, pixel += strip * 4) {
          if (data[pixel] < 250 || data[pixel + 1] < 250 || data[pixel + 2] < 250) {
            return Math.max(0, column - keep) / width;
          }
        }
      }
      return (strip - keep) / width;
    };
    try { return [scan(0, false), scan(width - strip, true)]; } catch { return [0, 0]; }
  }
  function bookPageFit(size, aspect, margins, textMode) {
    if (textMode) return { width: Math.min(size.w, 680), height: undefined, sourceWidth: Math.min(size.w, 680), left: 0 };
    const fitsHeight = size.h * aspect <= size.w;
    let [left, right] = !fitsHeight && margins ? margins : [0, 0];
    // Keep the original margins when the page already fits by height. A partial
    // trim is enough when the page is just a few pixels shorter than the screen.
    if (left + right > 0) {
      const trim = Math.min(1, (1 - size.w / (size.h * aspect)) / (left + right));
      left *= trim;
      right *= trim;
    }
    const fraction = 1 - left - right;
    const width = Math.max(1, Math.min(size.w, size.h * aspect * fraction));
    return { width, height: width / (aspect * fraction), sourceWidth: width / fraction, left };
  }
  // Three native snap slots retain the current canvas when the window is rebased.
  // A zoomed page pans inside its slot; it cannot accidentally turn the book.
  function BookPages({ count, start = 1, jumpToken = 0, ratio = .7071, zoom = 1, onZoom, onPage, renderPage, textMode = false, reflowKey = 0 }) {
    const bound = value => Math.max(1, Math.min(count, Math.round(Number(value) || 1)));
    const [page, setPage] = React.useState(() => bound(start)), [size, setSize] = React.useState(null), [ratios, setRatios] = React.useState({}), [margins, setMargins] = React.useState({}), [warm, setWarm] = React.useState(false);
    const deck = React.useRef(null), viewport = React.useRef(null), paper = React.useRef(null), controller = React.useRef(null), previousSize = React.useRef(null), state = React.useRef({ locked: zoom > 1.01, touching: false, centering: false, timer: null, frame: null });
    const callbacks = React.useRef(null); callbacks.current = { onPage, onZoom };
    const numbers = [page - 1, page, page + 1].filter(number => number >= 1 && number <= count), index = numbers.indexOf(page);
    React.useLayoutEffect(() => { const next = bound(start); if (next !== page) { setPage(next); callbacks.current.onZoom?.(1); } }, [start, jumpToken, count]);
    React.useLayoutEffect(() => {
      const node = deck.current; if (!node) return;
      const measure = () => setSize(previous => { const w = node.clientWidth, h = node.clientHeight; return w > 0 && h > 0 && (w !== previous?.w || h !== previous?.h) ? { w, h } : previous; });
      measure();
      if (global.ResizeObserver) {
        const observer = new global.ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
      }
      global.addEventListener('resize', measure);
      return () => global.removeEventListener('resize', measure);
    }, []);
    React.useLayoutEffect(() => {
      const node = deck.current; if (!node || !size) return;
      const prior = previousSize.current;
      previousSize.current = size;
      if (prior && (prior.w > prior.h) !== (size.w > size.h)) {
        if (controller.current) controller.current.fit();
        else callbacks.current.onZoom?.(1);
      }
      const current = state.current; current.centering = true; clearTimeout(current.timer); node.scrollLeft = index * node.clientWidth;
      if (current.frame !== null) global.cancelAnimationFrame(current.frame);
      current.frame = frame(() => { current.centering = false; current.frame = null; });
      callbacks.current.onPage?.(page);
      if (viewport.current) { viewport.current.scrollLeft = 0; viewport.current.scrollTop = 0; }
    }, [page, size]);
    const readyToPreload = !!size;
    React.useEffect(() => {
      if (!readyToPreload) return;
      if (global.requestIdleCallback && global.cancelIdleCallback) {
        const idle = global.requestIdleCallback(() => setWarm(true), { timeout: 700 });
        return () => global.cancelIdleCallback(idle);
      }
      const timer = setTimeout(() => setWarm(true), 160);
      return () => clearTimeout(timer);
    }, [readyToPreload]);
    React.useLayoutEffect(() => {
      const node = deck.current; if (!node) return;
      const current = state.current;
      const lock = value => { current.locked = value; if (!value) current.touching = false; node.style.overflowX = value ? 'hidden' : 'auto'; };
      if (viewport.current && paper.current) { const zoomer = controller.current = bindBookZoom(viewport.current, paper.current, { initial: zoom, onCommit: value => callbacks.current.onZoom?.(value), onLock: lock }); return () => { zoomer.destroy(); controller.current = null; }; }
    }, [page, textMode, readyToPreload]);
    React.useEffect(() => { controller.current?.setScale(zoom); }, [zoom]);
    React.useEffect(() => () => { clearTimeout(state.current.timer); if (state.current.frame !== null) global.cancelAnimationFrame(state.current.frame); }, []);
    const settle = () => {
      const current = state.current, node = deck.current; clearTimeout(current.timer);
      if (!node || current.centering || current.locked || current.touching) return;
      const target = numbers[Math.max(0, Math.min(numbers.length - 1, Math.round(node.scrollLeft / Math.max(1, node.clientWidth))))];
      if (target !== page) { callbacks.current.onZoom?.(1); setPage(target); }
    };
    const scroll = () => { clearTimeout(state.current.timer); state.current.timer = setTimeout(settle, 120); };
    const changeRatio = React.useCallback((number, value) => { if (value > 0 && Number.isFinite(value)) setRatios(previous => previous[number] === value ? previous : { ...previous, [number]: value }); }, []);
    const changeMargins = React.useCallback((number, value) => { setMargins(previous => previous[number] ? previous : { ...previous, [number]: value }); }, []);
    return h('div', { ref: deck, className: 'br-page-deck', tabIndex: 0, 'aria-label': 'Faqet e librit', 'aria-roledescription': 'libër', onScroll: scroll,
      onTouchStart: () => { state.current.touching = true; }, onTouchEnd: event => { state.current.touching = event.touches.length > 0; scroll(); }, onTouchCancel: () => { state.current.touching = false; scroll(); },
      onKeyDown: event => { if (event.defaultPrevented || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName) || !['ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'].includes(event.key) || state.current.locked) return; event.preventDefault(); event.stopPropagation(); const next = bound(page + (['ArrowRight', 'PageDown'].includes(event.key) ? 1 : -1)); if (next !== page) deck.current.scrollTo({ left: numbers.indexOf(next) * size.w, behavior: global.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' }); } },
      size && numbers.map(number => {
        const active = number === page, aspect = ratios[number] || ratio, scale = active ? zoom : 1;
        const fit = bookPageFit(size, aspect, margins[number], textMode);
        const sheetStyle = { width: fit.width, height: fit.height, '--br-rest-x': `${Math.max(0, (size.w - fit.width) / 2)}px`, '--br-rest-y': `${textMode ? 0 : Math.max(0, (size.h - fit.height) / 2)}px` };
        const surface = active || warm ? renderPage(number, fit.sourceWidth, changeRatio, scale, changeMargins, active) : h('span', { className: 'cm-page-placeholder' }, number);
        return h('div', { key: number, className: 'br-page-slot', 'data-book-page': number, 'aria-hidden': !active, inert: active ? undefined : true },
          h('div', { ref: active ? viewport : undefined, className: 'br-page-viewport', tabIndex: active ? 0 : -1, 'aria-label': 'Faqja ' + number },
            h('div', { ref: active ? paper : undefined, className: 'br-page-paper' + (textMode ? ' is-text' : ''), style: sheetStyle },
              textMode ? surface : h('div', { className: 'br-page-surface', style: { width: fit.sourceWidth, left: -fit.left * fit.sourceWidth } }, surface))));
      }));
  }
  function PdfPage({ pdf, number, width, rotation, textMode, onRatio, renderScale = 1, onMargins, findMatch }) {
    const paper = React.useRef(null), canvas = React.useRef(null), layer = React.useRef(null), painted = React.useRef(false), [busy, setBusy] = React.useState(true), [error, setError] = React.useState(false), [text, setText] = React.useState(''), [retry, setRetry] = React.useState(0);
    const marginsMeasured = React.useRef(false);
    const findLayer = React.useRef(null);
    useFindHighlight(findLayer, findMatch);
    React.useEffect(() => {
      let active = true, rendering, textLayer, textTimer, buffer;
      setBusy(true); setError(false);
      pdf.getPage(number).then(async page => {
        if (!active) return;
        const natural = page.getViewport({ scale: 1, rotation: page.rotate }), viewport = page.getViewport({ scale: width / (rotation % 180 ? natural.height : natural.width), rotation: (page.rotate + rotation) % 360 });
        onRatio(number, natural.width / natural.height);
        if (textMode) {
          const value = await page.getTextContent(); if (active) { painted.current = true; setText(value.items.map(item => item.str + (item.hasEOL ? '\n' : ' ')).join('')); setBusy(false); } return;
        }
        const node = canvas.current, ratio = Math.min(Math.min(global.devicePixelRatio || 1, 1.8) * renderScale, Math.sqrt(3500000 / (viewport.width * viewport.height)));
        buffer = document.createElement('canvas'); buffer.width = Math.max(1, Math.floor(viewport.width * ratio)); buffer.height = Math.max(1, Math.floor(viewport.height * ratio));
        paper.current.style.setProperty('--scale-factor', viewport.scale); paper.current.style.setProperty('--total-scale-factor', viewport.scale);
        rendering = page.render({ canvasContext: buffer.getContext('2d', { alpha: false }), canvas: buffer, viewport, transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0] });
        await rendering.promise; if (!active) return;
        if (onMargins && !marginsMeasured.current) {
          marginsMeasured.current = true;
          onMargins(number, bookPaperMargins(buffer));
        }
        node.width = buffer.width; node.height = buffer.height; node.getContext('2d', { alpha: false }).drawImage(buffer, 0, 0); buffer.width = buffer.height = 0; painted.current = true; setBusy(false);
        // Show the page first; selectable text must not delay the first paint.
        textTimer = setTimeout(async () => {
          try { const value = await page.getTextContent(); if (!active || !layer.current) return;
            const lib = await loadPdf(); if (!active) return;
            layer.current.replaceChildren(); textLayer = new lib.TextLayer({ textContentSource: value, container: layer.current, viewport }); await textLayer.render();
          } catch { if (active) layer.current?.replaceChildren(); }
        }, 180);
      }).catch(value => { if (active && value.name !== 'RenderingCancelledException' && value.name !== 'AbortException') { setError(!painted.current); setBusy(false); } });
      return () => { active = false; clearTimeout(textTimer); rendering?.cancel(); textLayer?.cancel(); if (buffer) buffer.width = buffer.height = 0; };
    }, [pdf, number, width, rotation, textMode, retry, onRatio, renderScale, onMargins]);
    React.useEffect(() => { const node = canvas.current; return () => { if (node) node.width = node.height = 0; }; }, [textMode]);
    return h('div', { className: 'cm-pdf-paper' + (textMode ? ' is-text' : ''), ref: paper, 'aria-busy': busy },
      busy && !painted.current && h('div', { className: 'cm-reader-status', role: 'status' }, 'Duke hapur faqen…'),
      error ? h('div', { className: 'cm-reader-error', role: 'alert' }, 'Faqja nuk u shfaq.', button('Provo përsëri', 'Provo përsëri', { onClick: () => setRetry(value => value + 1) }))
        : textMode ? h('article', { className: 'cm-reading-text' }, text || (!busy && 'Kjo faqe është fotografi e skanuar. Përdor pamjen e faqes për ta lexuar.'))
          : h(React.Fragment, null, h('canvas', { ref: canvas, draggable: false, 'aria-label': 'Faqja ' + number }), h('div', { ref: layer, className: 'cm-text-layer textLayer' })),
      h('div', { ref: findLayer, className: 'br-find-marks', 'aria-hidden': true }));
  }
  const BOOK_PREFS='u_book_reading_preferences_v1',BOOK_MARKS='u_material_bookmarks_v1';
  const accountId=()=>global.FakultetiLocalAccounts?.current()?.id||null;
  const canWrite=owner=>!global.FakultetiLocalAccounts||owner===accountId();
  function bookPreferences(storage){let data;try{data=JSON.parse(storage?.getItem(BOOK_PREFS)||'{}');}catch{}return{theme:['paper','sepia','night'].includes(data?.theme)?data.theme:'paper',font:Math.max(16,Math.min(26,Number(data?.font)||18)),text:data?.text===true};}
  function saveBookPreferences(storage,value,owner=accountId()){if(!canWrite(owner))return false;try{storage?.setItem(BOOK_PREFS,JSON.stringify({theme:['paper','sepia','night'].includes(value.theme)?value.theme:'paper',font:Math.max(16,Math.min(26,Number(value.font)||18)),text:value.text===true}));return true;}catch{return false;}}
  function bookMarks(storage,id){try{const all=JSON.parse(storage?.getItem(BOOK_MARKS)||'{}'),list=all?.[id];return Array.isArray(list)?[...new Set(list.filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b):[];}catch{return[];}}
  function saveBookMarks(storage,id,pages,owner=accountId()){if(!canWrite(owner))return false;try{let all=JSON.parse(storage?.getItem(BOOK_MARKS)||'{}');if(!all||typeof all!=='object'||Array.isArray(all))all={};all[id]=[...new Set(pages.filter(n=>Number.isInteger(n)&&n>0))].sort((a,b)=>a-b);storage?.setItem(BOOK_MARKS,JSON.stringify(all));return true;}catch{return false;}}
  const bookIcon=name=>h('svg',{width:21,height:21,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.6,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:({back:'m14 6-6 6 6 6',close:'m6 6 12 12M6 18 18 6',more:'M5 12h.01M12 12h.01M19 12h.01',mark:'M6 3h12v18l-6-4-6 4V3',contents:'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',fullscreen:'M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5',shrink:'M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3'})[name]||''}));
  // A delayed single tap leaves double-tap zoom, selection and scrolling intact.
  function bindReadingTap(node,onTap){
    let start=null,timer=null,suppress=0,lastTap=0;const fingers=new Set();
    const clear=()=>{clearTimeout(timer);timer=null;};
    const down=event=>{clear();if(event.target?.closest?.('button,input,textarea,select,a,.br-panel,.br-find-bar')){start=null;return;}fingers.add(event.pointerId);if(fingers.size>1||event.isPrimary===false){suppress=Date.now()+500;start=null;return;}start={x:event.clientX,y:event.clientY,at:Date.now()};};
    const move=event=>{if(start&&Math.hypot(event.clientX-start.x,event.clientY-start.y)>8)start=null;};
    const up=event=>{fingers.delete(event.pointerId);const touch=start;start=null;if(!touch||fingers.size||Date.now()<suppress||Date.now()-touch.at>350||Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>8)return;if(global.getSelection?.()?.isCollapsed===false)return;if(lastTap&&Date.now()-lastTap<340){lastTap=0;clear();return;}lastTap=Date.now();timer=setTimeout(()=>{timer=null;lastTap=0;onTap();},340);};
    const cancel=()=>{clear();start=null;fingers.clear();};
    const listeners={pointerdown:down,pointermove:move,pointerup:up,pointercancel:cancel,scroll:clear};for(const[name,fn]of Object.entries(listeners))node.addEventListener(name,fn,{passive:true,capture:name==='scroll'||name==='pointermove'});
    return()=>{cancel();for(const[name,fn]of Object.entries(listeners))node.removeEventListener(name,fn,{capture:name==='scroll'||name==='pointermove'});};
  }
  let readerNavigation=0;
  function requestBookFullscreen(node) {
    if (!node?.requestFullscreen || document.fullscreenElement || document.fullscreenEnabled === false) return;
    if (!global.matchMedia?.('(pointer: coarse)').matches || global.navigator?.userActivation?.isActive === false) return;
    try { Promise.resolve(node.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); } catch {}
  }
  function useReaderNavigation(open,onClose){React.useEffect(()=>{if(!open||!global.history?.pushState)return;const marker='reader-'+Date.now()+'-'+(++readerNavigation);global.history.pushState({...global.history.state,fakultetiReader:marker},'',global.location.href);const back=()=>{if(global.history.state?.fakultetiReader!==marker)onClose();};global.addEventListener('popstate',back);return()=>{global.removeEventListener('popstate',back);if(global.history.state?.fakultetiReader===marker)global.history.back();};},[open]);}
  function BookChrome({title,subtitle,visible,page,total,onClose,onTools,onSearch,onReveal,ready=!!total}){
    const label=String(title||'Libri').replace(/\.(pdf|epub)$/i,'').replace(/[ _-]+\d{9,}\b/g,'').trim();
    return h(React.Fragment,null,
      h('header',{className:'br-chrome br-top',hidden:!visible},button('Mbyll librin',bookIcon('back'),{onClick:onClose}),h('div',{className:'br-title'},h('strong',null,label),subtitle&&h('small',null,subtitle)),onSearch&&button('Kërko në libër',searchIcon(),{onClick:onSearch,disabled:!ready}),button('Mjetet e leximit',bookIcon('more'),{'aria-haspopup':'dialog',onClick:onTools})),
      button('Shko te faqja',page+' / '+(total||'…'),{className:'br-page-badge',hidden:!visible,disabled:!ready,'aria-haspopup':'dialog',onClick:onTools}),
      !visible&&onReveal&&button('Shfaq kontrollet e leximit','Shfaq kontrollet',{className:'sr-only br-reveal',onClick:onReveal}));
  }
  function BookTools({page,total,ready=!!total,marked,onMark,onJump,onContents,onAppearance,onFullscreen,fullscreen}){
    const row=(name,icon,action,props={})=>button(name,h(React.Fragment,null,h('span',{className:'br-tool-icon'},icon),h('span',null,name)),{className:'br-tool-row',onClick:action,...props});
    return h(React.Fragment,null,
        h('form',{className:'br-jump',onSubmit:event=>{event.preventDefault();if(ready)onJump(event.currentTarget.elements.page.value);}},
          h('label',null,h('span',null,'Shko te faqja'),h('span',{className:'br-jump-input'},h('input',{key:page,name:'page',type:'number',inputMode:'numeric',min:1,max:total||1,defaultValue:page,required:true,disabled:!ready,'aria-label':'Numri i faqes'}),h('span',null,'/ '+(total||'…')))),h('button',{type:'submit',disabled:!ready},'Shko')),
        onContents&&row('Përmbajtja dhe faqet e ruajtura',bookIcon('contents'),onContents),
        onMark&&row(marked?'Hiq faqeshënuesin':'Ruaj faqen',bookIcon('mark'),onMark,{'aria-pressed':!!marked}),
        onAppearance&&row('Pamja e leximit','Aa',onAppearance),
        onFullscreen&&row(fullscreen?'Dil nga ekrani i plotë':'Ekran i plotë',bookIcon(fullscreen?'shrink':'fullscreen'),onFullscreen));
  }
  const searchIcon = () => h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', 'aria-hidden': true },
    h('circle', { cx: 10.5, cy: 10.5, r: 6.5 }), h('path', { d: 'm16 16 4 4' }));

  // Cache only extracted text and in-flight reads for the open PDF. Changing a
  // query or dismissing the panel stops scanning after the current batch.
  const bookTextCache = new WeakMap();
  function bookPageText(pdf, number) {
    let cache = bookTextCache.get(pdf);
    if (!cache) bookTextCache.set(pdf, cache = new Map());
    if (!cache.has(number)) {
      const request = pdf.getPage(number).then(page => page.getTextContent()).then(content => {
        return content.items.map(item => item.str ? item.str + (item.hasEOL ? '\n' : ' ') : '').join('')
          .replace(/\u00ad/g, '').replace(/(\p{L})-\s*\n\s*(?=\p{L})/gu, '$1')
          .replace(/\s+/g, ' ').trim().normalize('NFC');
      }, error => { cache.delete(number); throw error; });
      cache.set(number, request);
    }
    return cache.get(number);
  }
  const searchText = value => value.replace(/İ/g, 'I').toLowerCase().replace(/ë/g, 'e').replace(/ç/g, 'c');
  function bookSearchMatches(text, needle, page, all) {
    const folded = searchText(text), results = [];
    let offset = 0, occurrence = 0;
    while (offset < folded.length) {
      const start = folded.indexOf(needle, offset);
      if (start < 0) break;
      const end = start + needle.length;
      results.push(all ? { page, needle, occurrence: occurrence++ } : {
        page, needle, occurrence: 0,
        before: (start > 38 ? '…' : '') + text.slice(Math.max(0, start - 38), start),
        hit: text.slice(start, end),
        after: text.slice(end, end + 62) + (end + 62 < text.length ? '…' : '')
      });
      if (!all) break;
      offset = end;
    }
    return results;
  }
  async function searchBook(pdf, query, signal, onProgress, all = false) {
    const needle = searchText(query.trim().normalize('NFC').replace(/\s+/g, ' '));
    const matches = [];
    let readable = 0, failed = 0;
    if (!needle || signal.aborted) return;
    for (let first = 1; first <= pdf.numPages; first += 4) {
      const last = Math.min(first + 3, pdf.numPages);
      const texts = await Promise.allSettled(Array.from({ length: last - first + 1 }, (_, index) => bookPageText(pdf, first + index)));
      if (signal.aborted) return;
      texts.forEach((result, index) => {
        if (result.status === 'rejected') { failed++; return; }
        if (result.value) readable++;
        for (const match of bookSearchMatches(result.value, needle, first + index, all)) matches.push(match);
      });
      // Yield periodically, even when all page text is already in memory.
      if (last === pdf.numPages || first === 1 || last % 16 === 0) {
        onProgress({ done: last, readable, failed, matches: matches.slice() });
        if (last < pdf.numPages) await new Promise(resolve => setTimeout(resolve, 0));
        if (signal.aborted) return;
      }
    }
  }
  async function searchLibraryBook(book, query, signal, onProgress) {
    if (signal.aborted) return;
    const controller = new AbortController();
    let task, timer, stop;
    const stopped = new Promise((_, reject) => { stop = () => reject(new Error('Book search stopped')); });
    const abort = () => { controller.abort(); stop(); };
    const watch = () => {
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      timer = setTimeout(abort, 25000);
    };
    signal.addEventListener('abort', abort, { once:true });
    watch();
    const run = async () => {
      const source = book.readData ? { data: await book.readData() } : { url: safePreview(book.file) };
      if (!source.data && !source.url) throw new Error('Book unavailable');
      const host = await preparePdf();
      if (controller.signal.aborted) return;
      task = openPdfTask(host, source);
      task.onProgress = watch;
      const pdf = await task.promise;
      await searchBook(pdf, query, controller.signal, result => {
        watch(); onProgress(result, pdf.numPages);
      });
    };
    try { await Promise.race([run(), stopped]); }
    finally {
      controller.abort(); clearTimeout(timer); signal.removeEventListener('abort', abort);
      task?.destroy().catch(() => {});
    }
  }
  // Map the searchable string back to its PDF text nodes, including matches
  // across spans and words printed with a hyphen at the end of a line.
  function findTextRanges(target, match) {
    const walker = document.createTreeWalker(target, 5);
    const portions = [];
    let raw = '';
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeName === 'BR') raw += '\n';
      if (node.nodeType !== 3 || !node.data) continue;
      portions.push({ node, from: raw.length, to: raw.length + node.data.length });
      raw += node.data + ' ';
    }
    let text = '';
    const offsets = [];
    for (const token of raw.matchAll(/(\p{L})-\s*\n\s*(?=\p{L})|[^\s\u00ad]\p{M}*|\s+/gu)) {
      const whitespace = /^\s/.test(token[0]);
      if (whitespace && (!text || text.endsWith(' '))) continue;
      const value = token[1] || (whitespace ? ' ' : token[0].normalize('NFC'));
      const end = token.index + (token[1] || token[0]).length;
      text += value;
      for (let i = 0; i < value.length; i++) offsets.push([token.index, end]);
    }
    const folded = searchText(text);
    let index = -match.needle.length;
    for (let occurrence = 0; occurrence <= match.occurrence; occurrence++) {
      index = folded.indexOf(match.needle,index + match.needle.length);
      if (index === -1) return [];
    }
    const from = offsets[index][0], to = offsets[index + match.needle.length - 1][1];
    return portions.filter(part => part.from < to && part.to > from).map(part => {
      const range = document.createRange();
      range.setStart(part.node, Math.max(0, from - part.from));
      range.setEnd(part.node, Math.min(to, part.to) - part.from);
      return range;
    });
  }
  function useFindHighlight(layerRef, match) {
    React.useLayoutEffect(() => {
      const layer = layerRef.current, paper = layer?.parentElement;
      if (!match || !paper || !document.createTreeWalker) return;
      let pending = null, revealed = false;
      const draw = () => {
        pending = null;
        const target = paper.querySelector('.cm-text-layer,.ubk-text,.cm-reading-text');
        if (!target) return;
        const bounds = layer.getBoundingClientRect();
        const scaleX = bounds.width / layer.offsetWidth || 1, scaleY = bounds.height / layer.offsetHeight || 1;
        const boxes = findTextRanges(target, match).flatMap(range => [...range.getClientRects()]).filter(box => box.width > 0 && box.height > 0);
        layer.replaceChildren(...boxes.map(box => {
          const mark = document.createElement('i');
          mark.style.left = `${(box.left - bounds.left) / scaleX}px`;
          mark.style.top = `${(box.top - bounds.top) / scaleY}px`;
          mark.style.width = `${box.width / scaleX}px`;
          mark.style.height = `${box.height / scaleY}px`;
          return mark;
        }));
        if (!revealed && boxes.length && global.CustomEvent) {
          revealed = true;
          layer.dispatchEvent(new global.CustomEvent('book-find-reveal', { bubbles:true, detail:boxes[0] }));
        }
      };
      const schedule = () => { if (pending === null) pending = frame(draw); };
      const observer = global.MutationObserver ? new global.MutationObserver(changes => {
        if (changes.some(change => !layer.contains(change.target))) schedule();
      }) : null;
      observer?.observe(paper, { childList: true, characterData: true, subtree: true });
      const resize = global.ResizeObserver ? new global.ResizeObserver(schedule) : null;
      resize?.observe(paper);
      schedule();
      return () => { observer?.disconnect(); resize?.disconnect(); if (pending !== null) global.cancelAnimationFrame(pending); layer.replaceChildren(); };
    }, [match]);
  }
  function BookFindBar({ pdf, visible, onPick, onClose }) {
    const [query, setQuery] = React.useState(''), [progress, setProgress] = React.useState(null), [index, setIndex] = React.useState(0);
    const pick = React.useRef(onPick); pick.current = onPick;
    useReaderNavigation(true, onClose);
    React.useEffect(() => {
      if (!pdf || !query.trim()) return;
      const controller = new AbortController();
      const timer = setTimeout(() => searchBook(pdf, query, controller.signal, value => setProgress({ ...value, query }), true), 220);
      return () => { clearTimeout(timer); controller.abort(); };
    }, [pdf, query]);
    const current = progress?.query === query ? progress : null;
    const results = current?.matches || [];
    const done = !!current && current.done === pdf.numPages;
    const selected = results[index];
    React.useEffect(() => { pick.current(selected || null); }, [selected]);
    const step = direction => {
      if (results.length < 2) return;
      setIndex(value => done ? (value + direction + results.length) % results.length : Math.max(0, Math.min(results.length - 1, value + direction)));
    };
    const status = selected ? `${index + 1} / ${results.length}${done ? '' : '+'}` : query.trim() ? (done ? '0' : '…') : '';
    const empty = done && !results.length ? (current.readable ? 'S’u gjet asnjë përputhje.' : current.failed ? 'Teksti nuk u ngarkua.' : 'Ky libër nuk ka tekst të kërkueshëm.') : '';
    return h('div', { className:'br-find-bar', hidden:!visible, role:'search', 'aria-label':'Kërko në libër' },
      h('div', { className:'br-find-controls' },
        h('input', { type:'search', 'aria-label':'Fjalë ose shprehje', placeholder:'Kërko në libër', autoFocus:true, value:query, enterKeyHint:'next',
          onChange:event=>{setQuery(event.target.value);setProgress(null);setIndex(0);},
          onKeyDown:event=>{
            if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
            if (event.key === 'Enter') { event.preventDefault(); if (selected) step(event.shiftKey ? -1 : 1); event.target.blur(); }
          }}),
        h('span', { className:'br-find-count', role:'status', 'aria-label':selected ? `Përputhja ${index + 1} nga ${results.length}` : undefined }, status),
        button('Përputhja e mëparshme', '‹', { disabled:results.length<2 || !done && index===0, onClick:()=>step(-1) }),
        button('Përputhja tjetër', '›', { disabled:results.length<2 || !done && index===results.length-1, onClick:()=>step(1) }),
        button('Mbyll kërkimin', bookIcon('close'), {onClick:onClose})),
      empty && h('p', { className:'br-find-empty', role:'status' }, empty));
  }
  function BookSearch({pdf,onPage}) {
    const [query,setQuery] = React.useState('');
    const [progress,setProgress] = React.useState(null);
    const [limit,setLimit] = React.useState(30);
    const [attempt,setAttempt] = React.useState(0);
    const term = query.trim(), current = progress?.term === term ? progress : null;
    React.useEffect(() => {
      if (!pdf || !term) return;
      const controller = new AbortController();
      const timer = setTimeout(() => searchBook(pdf, term, controller.signal, result => setProgress({ ...result, term })), 220);
      return () => { clearTimeout(timer); controller.abort(); };
    }, [pdf, query, attempt]);
    const results = current?.matches || [], complete = current?.done === pdf?.numPages && !!current;
    let message = '';
    if (!pdf) message = 'Libri po hapet…';
    else if (term && !complete) message = `Duke kërkuar… ${current?.done || 0} / ${pdf.numPages} faqe`;
    else if (complete && results.length) message = results.length === 1 ? 'U gjet në 1 faqe' : `U gjet në ${results.length} faqe`;
    else if (complete && current.failed === pdf.numPages) message = 'Teksti nuk u ngarkua. Provo përsëri.';
    else if (complete && !current.readable && !current.failed) message = 'Ky PDF nuk ka tekst të kërkueshëm. Faqet mund të jenë të skanuara si fotografi.';
    else if (complete) message = 'Nuk u gjet në tekstin e kërkueshëm.';
    return h('div', {className:'br-search'},
      h('div', {className:'br-search-field'}, searchIcon(),
        h('input', {type:'search', 'aria-label':'Fjalë ose shprehje', placeholder:'Fjalë ose shprehje', value:query, disabled:!pdf,
          onChange:event=>{setQuery(event.target.value);setProgress(null);setLimit(30);}})),
      message && h('p', {className:'br-search-status', role:'status'}, message),
      results.slice(0, limit).map(item => h('button', {key:item.page,type:'button',className:'br-search-result',onClick:()=>onPage(item.page)},
        h('span', {className:'br-search-page'}, 'Faqja '+item.page),
        h('span', {className:'br-search-excerpt'}, item.before, h('mark',null,item.hit), item.after))),
      results.length > limit && h('button', {type:'button',className:'br-search-more',onClick:()=>setLimit(value=>value+30)}, 'Shiko më shumë'),
      complete && current.failed > 0 && h('button', {type:'button',className:'br-search-more',onClick:()=>{setProgress(null);setAttempt(value=>value+1);}},
        current.failed === pdf.numPages ? 'Provo përsëri' : `Riprovo ${current.failed} faqe që nuk u ngarkuan`));
  }
  function BookPanel({title,onClose,children}){
    const panel=React.useRef(null);useReaderNavigation(true,onClose);
    React.useEffect(()=>{const node=panel.current,trigger=document.activeElement,siblings=node?.parentElement?.parentElement?[...node.parentElement.parentElement.children].filter(el=>el!==node.parentElement):[],before=siblings.map(el=>el.inert);siblings.forEach(el=>el.inert=true);node?.focus({preventScroll:true});
      const key=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();onClose();}else if(event.key==='Tab'){const elements=[...(node?.querySelectorAll('button:not(:disabled),input:not(:disabled),select')||[])],first=elements[0],last=elements.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===node)){event.preventDefault();last?.focus();}else if(!event.shiftKey&&(document.activeElement===last||document.activeElement===node)){event.preventDefault();first?.focus();}}};
      document.addEventListener?.('keydown',key,true);return()=>{document.removeEventListener?.('keydown',key,true);siblings.forEach((el,i)=>el.inert=before[i]);if(trigger?.isConnected)trigger.focus?.({preventScroll:true});};},[]);
    return h('div',{className:'br-panel-backdrop',onClick:e=>{if(e.target===e.currentTarget)onClose();}},h('section',{className:'br-panel',role:'dialog','aria-modal':true,'aria-label':title,tabIndex:-1,ref:panel},h('header',null,h('h2',null,title),button('Mbyll panelin',bookIcon('close'),{onClick:onClose})),h('div',{className:'br-panel-body'},children)));
  }
  function BookAppearance({preferences,onChange,allowText=false}){return h('div',{className:'br-appearance'},h('p',null,'Ngjyra e faqes'),h('div',{className:'br-themes'},[['paper','E bardhë'],['sepia','Letër'],['night','Natë']].map(([id,label])=>button(label,h('span',null,h('i',{'data-theme':id}),' '+label),{key:id,'aria-pressed':preferences.theme===id,onClick:()=>onChange({...preferences,theme:id})}))),allowText&&h(React.Fragment,null,h('label',{className:'br-text-mode'},h('span',null,'Tekst i përshtatur',h('small',null,'Për PDF që përmbajnë tekst të lexueshëm.')),h('input',{type:'checkbox',checked:preferences.text,onChange:e=>onChange({...preferences,text:e.target.checked})})),preferences.text&&h('label',{className:'br-font-size'},'Madhësia e shkrimit',h('input',{type:'range',min:16,max:26,step:1,value:preferences.font,'aria-label':'Madhësia e shkrimit',onChange:e=>onChange({...preferences,font:Number(e.target.value)})}),h('span',null,'Aa'))));}
  async function readOutline(pdf){const output=[],roots=await pdf.getOutline?.()||[],queue=roots.map(item=>({item,level:0}));let visited=0;while(queue.length&&visited++<500){const{item,level}=queue.shift();try{let dest=item.dest;if(typeof dest==='string')dest=await pdf.getDestination(dest);if(Array.isArray(dest)){const index=typeof dest[0]==='number'?dest[0]:await pdf.getPageIndex(dest[0]);if(Number.isInteger(index)&&index>=0&&index<pdf.numPages)output.push({title:String(item.title||'Kapitull').replace(/[\x00-\x1f]/g,'').slice(0,200),page:index+1,level:Math.min(4,level)});}}catch{}if(Array.isArray(item.items))queue.unshift(...item.items.slice(0,500).map(child=>({item:child,level:level+1})));}return output;}

  function PdfReader({ file, storage, book = false, title = file.title, onClose, onFullscreen, fullscreen, startMatch }) {
    const [loaded, setLoaded] = React.useState(null), [page, setPage] = React.useState(() => startMatch?.page || readPosition(storage, file.id)), [jump, setJump] = React.useState(() => ({ page, token: 0 }));
    const [preferences,setPreferences]=React.useState(()=>bookPreferences(storage)),[controls,setControls]=React.useState(!book),[panel,setPanel]=React.useState(null),[marks,setMarks]=React.useState(()=>bookMarks(storage,file.id)),[outline,setOutline]=React.useState(null),[outlineError,setOutlineError]=React.useState(false),[notice,setNotice]=React.useState(''),readerRef=React.useRef(null),owner=React.useRef(accountId());
    const [zoom, setZoom] = React.useState(1), [rotation, setRotation] = React.useState(0), [textMode, setTextMode] = React.useState(book&&preferences.text), [error, setError] = React.useState(false), [retry, setRetry] = React.useState(0), [loadStage, setLoadStage] = React.useState('Duke përgatitur lexuesin…');
    const [finding, setFinding] = React.useState(false), [findMatch, setFindMatch] = React.useState(startMatch || null);
    React.useEffect(()=>{if(book&&readerRef.current)return bindReadingTap(readerRef.current,()=>setControls(value=>!value));},[book]);
    React.useEffect(()=>{if(panel!=='contents'||!loaded||outline!==null)return;let active=true;setOutlineError(false);readOutline(loaded.pdf).then(value=>{if(active)setOutline(value);}).catch(()=>{if(active)setOutlineError(true);});return()=>{active=false;};},[panel,loaded,outline]);
    const appearance=value=>{setPreferences(value);setTextMode(value.text);setNotice(saveBookPreferences(storage,value,owner.current)?'':'Cilësimet nuk u ruajtën në këtë pajisje.');};
    const mark=()=>{const next=marks.includes(page)?marks.filter(n=>n!==page):[...marks,page];if(saveBookMarks(storage,file.id,next,owner.current)){setMarks(bookMarks(storage,file.id));setNotice('');}else setNotice('Faqja nuk u ruajt. Kontrollo hapësirën e pajisjes.');};
    React.useEffect(() => {
      let active = true, finished = false, task, loadTimer;
      const watch = () => { if (!active || finished) return; clearTimeout(loadTimer); loadTimer = setTimeout(() => { if (active) { active = false; setError(true); task?.destroy().catch(() => {}); } }, 30000); };
      setError(false); setLoaded(null); setOutline(null); setLoadStage('Duke përgatitur lexuesin…'); watch();
      preparePdf().then(({ lib, worker }) => {
        if (!active) return;
        setLoadStage('Duke hapur materialin…');
        task = openPdfTask({lib,worker}, {url:safePreview(file)});
        task.onProgress = watch;
        return task.promise;
      }).then(async doc => {
        if (!active || !doc) return;
        const first = Math.min(startMatch?.page || readPosition(storage, file.id), doc.numPages), current = await doc.getPage(first); if (!active) return;
        const natural = current.getViewport({ scale: 1 }); finished = true; clearTimeout(loadTimer); setPage(first); setJump({ page: first, token: 0 }); setLoaded({ pdf: doc, ratio: natural.width / natural.height });
      }).catch(() => { finished = true; clearTimeout(loadTimer); if (active) setError(true); });
      return () => { active = false; clearTimeout(loadTimer); task?.destroy().catch(() => {}); };
    }, [file.id, retry]);
    const currentPage = React.useRef(null);
    const visible = React.useCallback(value => { if (currentPage.current !== value) { currentPage.current = value; setPage(value); if(canWrite(owner.current)) savePosition(storage, file.id, value); } }, [file.id, storage]);
    const go = value => { if (loaded) setJump(previous => ({ page: Math.min(loaded.pdf.numPages, Math.max(1, Math.round(Number(value) || 1))), token: previous.token + 1 })); };
    const openSearch = () => setPanel('search');
    const goToResult = number => { go(number); setPanel(null); };
    const closeFind = () => { setFinding(false); setFindMatch(null); };
    const pickFind = match => { setFindMatch(match); if (match) { setZoom(1); go(match.page); } };
    return h('div', { className: 'cm-reader' + (book ? ' br-reader' : ' cm-reader--searchable'), ref:readerRef, 'data-book-reader':book||undefined, 'data-find-visible':finding&&controls||undefined, 'data-theme':book?preferences.theme:undefined, style:book?{'--br-font':preferences.font+'px'}:undefined, onKeyDown:event=>{if(book&&event.key==='Escape'&&!panel){event.stopPropagation();if(finding)closeFind();else onClose?.();}} },
      book ? h(BookChrome,{title,visible:controls&&!finding,page,total:loaded?.pdf.numPages||file.preview.pages||0,onClose,onSearch:()=>setFinding(true),onTools:()=>{setControls(true);setPanel('tools');},ready:!!loaded,onReveal:!controls?()=>setControls(true):undefined}) : h('div', { className: 'cm-reader-tools', role: 'toolbar', 'aria-label': 'Leximi i dokumentit' },
        h('label', { className: 'cm-page-number' }, h('span', { className: 'sr-only' }, 'Shko te faqja'), h('input', { key: page, type: 'number', inputMode: 'numeric', min: 1, max: loaded?.pdf.numPages || 1, defaultValue: page, onBlur: event => go(event.target.value), onKeyDown: event => { if (event.key === 'Enter') { go(event.target.value); event.target.blur(); } }, disabled: !loaded }), h('span', null, '/ ' + (loaded?.pdf.numPages || file.preview.pages || '…'))),
        h('span', { className: 'cm-tool-spacer' }),
        button('Kërko në dokument', searchIcon(), { disabled: !loaded, onClick: openSearch }),
        button('Rrotullo faqet', '↻', { disabled: textMode || !loaded, onClick: () => setRotation(value => (value + 90) % 360) }),
        button('Lexo tekstin', 'Aa', { 'aria-pressed': textMode, disabled: !loaded, onClick: () => setTextMode(value => !value) })),
      error ? h('div', { className: 'cm-reader-error', role: 'alert' }, 'Materiali nuk u hap. Kontrollo lidhjen.', button('Provo përsëri', 'Provo përsëri', { onClick: () => setRetry(value => value + 1) }))
        : !loaded ? h('div', { className: 'cm-reader-status cm-opening-status', role: 'status' }, loadStage)
          : h(book ? BookPages : ContinuousPages, { key: file.id + ':' + retry, count: loaded.pdf.numPages, start: jump.page, jumpToken: jump.token, ratio: loaded.ratio, rotation, textMode, reflowKey:book?preferences.font:0, zoom, onZoom: setZoom, onPage: visible, renderPage: (number, width, onRatio, renderScale = 1, onMargins, active) => h(PdfPage, { key: number, pdf: loaded.pdf, number, width, rotation, textMode, onRatio, renderScale, onMargins, findMatch: active && findMatch?.page === number ? findMatch : null }) }),
      book&&finding&&loaded&&h(BookFindBar,{pdf:loaded.pdf,visible:controls,onPick:pickFind,onClose:closeFind}),
      book&&notice&&h('p',{className:'br-notice',role:'status'},notice),
      (panel==='search'||book&&panel)&&h(BookPanel,{title:panel==='search'?(book?'Kërko në libër':'Kërko në dokument'):panel==='tools'?'Leximi':panel==='appearance'?'Pamja e leximit':'Përmbajtja e librit',onClose:()=>setPanel(null)},
        panel==='search' ? h(BookSearch,{pdf:loaded?.pdf,onPage:goToResult})
          : panel==='tools' ? h(BookTools,{page,total:loaded?.pdf.numPages||file.preview.pages||0,ready:!!loaded,marked:marks.includes(page),onMark:loaded?()=>{mark();setPanel(null);}:undefined,onJump:goToResult,onContents:()=>setPanel('contents'),onAppearance:()=>setPanel('appearance'),onFullscreen:onFullscreen?()=>{onFullscreen();setPanel(null);}:undefined,fullscreen})
          : panel==='appearance' ? h(BookAppearance,{preferences,onChange:appearance,allowText:true}) : h(React.Fragment,null,
        h('h3',null,'Faqet e ruajtura'),marks.filter(n=>n<=(loaded?.pdf.numPages||Infinity)).length?marks.filter(n=>n<=(loaded?.pdf.numPages||Infinity)).map(number=>button('Shko te faqja '+number,'Faqja '+number,{key:number,className:'br-outline-row',onClick:()=>{go(number);setPanel(null);}})):h('p',{className:'br-panel-hint'},'Faqet që ruan shfaqen këtu.'),
        h('h3',null,'Kapitujt'),!loaded?h('p',{className:'br-panel-hint'},'Libri po hapet…'):outlineError?h('p',{className:'br-panel-hint'},'Përmbajtja nuk u lexua. Përdor numrin e faqes për të kaluar aty ku dëshiron.'):outline===null?h('p',{className:'br-panel-hint'},'Duke lexuar përmbajtjen…'):outline.length?outline.map((item,index)=>button(item.title,h(React.Fragment,null,h('span',null,item.title),h('small',null,item.page)),{key:index,className:'br-outline-row',style:{paddingLeft:16+item.level*12},onClick:()=>{go(item.page);setPanel(null);}})):h('p',{className:'br-panel-hint'},'Ky PDF nuk ka kapituj të shënuar. Mund të kalosh te çdo faqe nga numri poshtë.'))));
  }
  function PhotoPage({ file, number, onRatio }) {
    const [loaded, setLoaded] = React.useState(false), [error, setError] = React.useState(false), [retry, setRetry] = React.useState(0);
    return h('div', { className: 'cm-photo-page' },
      !loaded && !error && h('div', { className: 'cm-reader-status', role: 'status' }, 'Duke hapur fotografinë…'),
      error ? h('div', { className: 'cm-reader-error', role: 'alert' }, 'Fotoja nuk u hap.', button('Provo përsëri', 'Provo përsëri', { onClick: () => { setError(false); setLoaded(false); setRetry(value => value + 1); } }))
        : h('img', { key: retry, src: safePreview(file), alt: file.title, decoding: 'async', onLoad: event => { onRatio(number, event.target.naturalWidth / event.target.naturalHeight); setLoaded(true); }, onError: () => setError(true), draggable: false }));
  }
  function PhotoReader({ files, start = 0, onPosition }) {
    const [zoom, setZoom] = React.useState(1), visible = React.useCallback(number => onPosition?.(number - 1), [onPosition]);
    return h(ContinuousPages, { count: files.length, start: start + 1, zoom, onZoom: setZoom, onPage: visible, renderPage: (number, width, onRatio) => h(PhotoPage, { key: files[number - 1].id, file: files[number - 1], number, onRatio }) });
  }
  function DataSurface({ children }) {
    const holder = React.useRef(null), content = React.useRef(null);
    React.useEffect(() => { if (holder.current && content.current) return bindZoom(holder.current, content.current); }, []);
    return h('div', { className: 'cm-data-scroll', ref: holder, tabIndex: 0, 'aria-label': 'Materiali: rrëshqit dhe zmadho me dy gishta' }, h('div', { className: 'cm-data-content', ref: content }, children));
  }
  function DataReader({ file }) {
    const [data, setData] = React.useState(null), [error, setError] = React.useState(false), [retry, setRetry] = React.useState(0);
    React.useEffect(() => { const controller = new AbortController(); setData(null); setError(false); fetch(safePreview(file), { signal: controller.signal }).then(response => { if (!response.ok) throw Error('unavailable'); return response.json(); }).then(setData).catch(error => { if (error.name !== 'AbortError') setError(true); }); return () => controller.abort(); }, [file.id, retry]);
    if (error) return h('div', { className: 'cm-reader-error' }, 'Materiali nuk u hap.', button('Provo përsëri', 'Provo përsëri', { onClick: () => setRetry(value => value + 1) }));
    if (!data) return h('div', { className: 'cm-reader-status', role: 'status' }, 'Duke hapur materialin…');
    let body;
    if (file.preview.type === 'text') body = h('pre', { className: 'cm-code-text' }, data.text);
    else if (file.preview.type === 'table') body = h('div', { className: 'cm-data-reader' },
      h('p', { className: 'cm-data-caption' }, `${data.rows.length} rreshta · ${data.columns.length} variabla`),
      h('table', null,
        h('thead', null, h('tr', null, data.columns.map(column => h('th', { key: column, title: data.labels?.[column] || column }, column)))),
        h('tbody', null, data.rows.map((row, i) => h('tr', { key: i }, row.map((value, j) => h('td', { key: j }, value == null ? '—' : String(value))))))));
    else body = h('div', { className: 'cm-archive-list' }, h('p', null, 'Përmbajtja e skedarit SPSS'), data.entries.map((entry, i) => h('div', { key: i }, h('span', null, entry.name), h('small', null, Math.ceil(entry.size / 1024) + ' KB'))), h('p', null, 'Analizat interaktive të këtij formati hapen në SPSS.'));
    return h(DataSurface, null, body);
  }
  function Reader({ file, files, start, onPosition, storage, book, title, onClose, onFullscreen, fullscreen, startMatch }) {
    if (!safePreview(file)) return h('div', { className: 'cm-reader-error', role: 'alert' }, 'Pamja e materialit nuk është në dispozicion.');
    if (file.preview.type === 'pdf') return h(PdfReader, { key: file.id, file, storage, book, title, onClose, onFullscreen, fullscreen, startMatch });
    if (file.preview.type === 'image') return h(PhotoReader, { files: files || [file], start: start || 0, onPosition });
    return h(DataReader, { key: file.id, file });
  }
  global.FakultetiMaterialReader = { Reader, PdfReader, PdfPage, PhotoReader, PhotoPage, ContinuousPages, BookPages, DataReader, DataSurface, safePreview, readPosition, savePosition, bindZoom, bindRenderedZoom, bindBookZoom, bookPaperMargins, clampZoom, bookPreferences, saveBookPreferences, bookMarks, saveBookMarks, bindReadingTap, requestBookFullscreen, useReaderNavigation, BookChrome, BookTools, BookPanel, BookAppearance, BookSearch, BookFindBar, useFindHighlight, searchBook, searchLibraryBook, readOutline, warm: () => preparePdf().catch(() => {}) };
})(window);
