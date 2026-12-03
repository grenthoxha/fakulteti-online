/* Audited materials: app-native reading from GitHub Releases. */
(function (global) {
  'use strict';
  const React = global.React, h = React.createElement;
  const source = global.FakultetiCourseMaterialsIndex || { courses: {}, version: '1' };
  const base = new URL('.', document.currentScript.src);
  const catalogues = new Map(), pending = new Map();
  const EXCLUDED_IDS = new Set(['1rbGp6CTqMxiUh7qr9f0kzxm7FbfPwe1f', '1GDTnz13y77y-qgRzMkBVTaiEQs5NSNYp', '1jQo78-Iu58tb9dcyM5-xOl2NIwXpLpo7']);
  const EXCLUDED_HASHES = new Set(['6a8627e4461c0fb909b3a5b0c97411ea6ee150b191942f17e6404bf05d4178f8']);
  const CATEGORIES = { literature: 'Literaturë', slides: 'Slajde', notes: 'Shënime', tests: 'Teste', practice: 'Ushtrime', datasets: 'Të dhëna', other: 'Të tjera' };
  const ORDER = Object.keys(CATEGORIES), RECENT_KEY = 'u_course_materials_recent_v1';
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('sq');
  const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{10,100}$/.test(id);
  const safeReleaseUrl = value => { try { const url = new URL(value); return url.protocol === 'https:' && !url.hash && ((url.hostname === 'github.com' && /^\/grenthoxha\/fakulteti-online\/releases\/download\/materiale-psikologji-2026-s[1-6]\/[A-Za-z0-9_.-]+$/.test(url.pathname) && !url.search) || (url.hostname === 'fakulteti-aprovimet.personalebuds.chatgpt.site' && /^\/api\/materials\/[a-f0-9]{32}\.[a-z0-9]{1,8}$/.test(url.pathname) && url.search === '?download=1')) ? url.href : ''; } catch { return ''; } };
  const previewUrl = file => validId(file?.id) ? global.FakultetiMaterialReader?.safePreview(file) || '' : '';
  const hasCourse = id => !!source.courses[id]?.count;
  function register(data) {
    if (!source.courses[data?.courseId] || !Array.isArray(data.files)) return;
    const clean = { ...data, files: data.files.filter(file => validId(file.id) && !EXCLUDED_IDS.has(file.id) && !EXCLUDED_HASHES.has(file.sha256) && typeof file.title === 'string' && safeReleaseUrl(file.url) && previewUrl(file)) };
    catalogues.set(data.courseId, clean);
    pending.get(data.courseId)?.resolve(clean);
  }
  function load(id) {
    if (!hasCourse(id)) return Promise.resolve(null);
    if (catalogues.has(id)) return Promise.resolve(catalogues.get(id));
    if (pending.has(id)) return pending.get(id).promise;
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    const script = document.createElement('script');
    const cleanup = () => { clearTimeout(timeout); script.remove(); pending.delete(id); };
    const fail = () => { cleanup(); reject(new Error('catalogue unavailable')); };
    const timeout = setTimeout(fail, 20000);
    pending.set(id, { promise, resolve: data => { cleanup(); resolve(data); } });
    script.src = new URL('course-materials/' + encodeURIComponent(id) + '.js?v=' + encodeURIComponent(source.version), base).href;
    script.async = true; script.onerror = fail;
    script.onload = () => { if (!catalogues.has(id)) fail(); };
    document.head.appendChild(script);
    return promise;
  }
  const labelOf = file => String(file.title || '').replace(/[ÂÃÄÅ][\u0080-\u00bf]/g, pair => String.fromCharCode(((pair.charCodeAt(0) & 31) << 6) | (pair.charCodeAt(1) & 63))).replace(/\.(?:pdf|docx?|pptx?|jpe?g|png|xlsx?|zip|sav|spv|r)$/i, '').replace(/(?:\s*\(\d+\))+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  const formatOf = file => /\.spv$/i.test(file.title) ? 'Raport SPSS' : /\.sav$/i.test(file.title) ? 'SPSS' : /\.r$/i.test(file.title) ? 'R' : ({ 'application/pdf': 'PDF', 'application/msword': 'Word', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'Word', 'application/vnd.ms-powerpoint': 'PowerPoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'PowerPoint', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'Excel', 'image/jpeg': 'Foto', 'image/png': 'Foto', 'application/x-zip': 'ZIP' })[file.mime] || (file.title.split('.').at(-1) || 'Skedar').toUpperCase();
  const sizeOf = bytes => bytes >= 1048576 ? (bytes / 1048576).toLocaleString('sq', { maximumFractionDigits: 1 }) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
  function buildEntries(files) {
    const imageGroups = new Map(), entries = [];
    for (const file of files) {
      if (file.mime?.startsWith('image/')) {
        const key = file.category + ':' + file.folder;
        if (!imageGroups.has(key)) imageGroups.set(key, []);
        imageGroups.get(key).push(file);
      } else entries.push({ id: file.id, title: labelOf(file), category: file.category, files: [file], kind: 'file' });
    }
    for (const [key, images] of imageGroups) {
      images.sort((a, b) => a.title.localeCompare(b.title, 'sq', { numeric: true, sensitivity: 'base' }));
      if (images.length >= 3) {
        const folder = images[0].folder.split(' / ').at(-1);
        const title = /^(?:sll?ajde?t?|teste|shenime)$/i.test(fold(folder)) ? CATEGORIES[images[0].category] : labelOf({ title: folder });
        entries.push({ id: 'gallery:' + key, title: title || 'Fotografitë e materialit', category: images[0].category, files: images, kind: 'gallery' });
      } else for (const file of images) entries.push({ id: file.id, title: labelOf(file), category: file.category, files: [file], kind: 'file' });
    }
    return entries.sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.title.localeCompare(b.title, 'sq', { numeric: true, sensitivity: 'base' }));
  }
  const filterEntries = (entries, category, query) => {
    const words = fold(query).trim().split(/\s+/).filter(Boolean);
    return entries.filter(entry => (category === 'all' || entry.category === category) && words.every(word => fold(entry.title + ' ' + entry.files.map(file => file.title + ' ' + file.folder).join(' ')).includes(word)));
  };
  function searchEntries(courseIds, query) {
    const words = fold(query).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const results = [];
    for (const courseId of new Set(courseIds)) {
      const data = catalogues.get(courseId), info = source.courses[courseId];
      if (!data || !info) continue;
      for (const entry of buildEntries(data.files)) {
        const start = entry.files.findIndex(file => {
          const text = fold([entry.title, file.title, labelOf(file), file.folder, info.title, CATEGORIES[entry.category], formatOf(file)].join(' '));
          return words.every(word => text.includes(word));
        });
        if (start >= 0) results.push({
          courseId, key: `library_${courseId}_${entry.id}`, title: entry.title,
          sub: [info.title, CATEGORIES[entry.category], entry.kind === 'gallery' ? `${entry.files.length} foto` : formatOf(entry.files[0])].join(' · '),
          selection: { ...entry, start }
        });
      }
    }
    return results;
  }
  function useSearch({ enabled, courseIds, query }) {
    const scope = JSON.stringify([...new Set(courseIds)].filter(hasCourse).sort());
    const ids = React.useMemo(() => JSON.parse(scope), [scope]);
    const [state, setState] = React.useState({ scope: '', loading: false, failed: 0 });
    const [attempt, setAttempt] = React.useState(0);
    React.useEffect(() => {
      if (!enabled || !ids.length) return;
      let alive = true, next = 0, failed = 0;
      const missing = ids.filter(id => !catalogues.has(id));
      setState({ scope, loading: missing.length > 0, failed: 0 });
      const worker = async () => {
        while (alive && next < missing.length) {
          const id = missing[next++];
          try { await load(id); } catch { failed++; }
          if (alive) setState({ scope, loading: true, failed });
        }
      };
      Promise.all(Array.from({ length: Math.min(4, missing.length) }, worker)).then(() => {
        if (alive) setState({ scope, loading: false, failed });
      });
      return () => { alive = false; };
    }, [enabled, scope, attempt]);
    return {
      items: React.useMemo(() => enabled ? searchEntries(ids, query) : [], [enabled, scope, query, state]),
      loading: Boolean(enabled && ids.length && (state.scope !== scope || state.loading)),
      failed: enabled && state.scope === scope ? state.failed : 0,
      retry: () => setAttempt(value => value + 1)
    };
  }
  function SearchViewer({ result, onClose, storage, Portal }) {
    const visit = file => {
      try { const saved = JSON.parse(storage?.getItem(RECENT_KEY) || '{}'); storage?.setItem(RECENT_KEY, JSON.stringify({ ...saved, [result.courseId]: file.id })); } catch {}
    };
    return h(Viewer, { key: result.key, selection: result.selection, onClose, onVisit: visit, storage, Portal });
  }
  function relatedEntries(entries, chapter) {
    const ids = new Set(Array.isArray(chapter.materialIds) ? chapter.materialIds : []);
    const titles = [chapter.title, ...(Array.isArray(chapter.resourceTitles) ? chapter.resourceTitles : [])].filter(Boolean).map(value => fold(labelOf({ title: value })));
    return entries.filter(entry => ids.has(entry.id) || entry.files.some(file => ids.has(file.id)) || titles.includes(fold(entry.title)) || entry.files.some(file => titles.includes(fold(labelOf(file)))));
  }
  const PATHS = {
    book: 'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z',
    file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h6',
    photos: 'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 8h.01',
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
    back: 'M15 18l-6-6 6-6',
    next: 'M9 6l6 6-6 6',
    external: 'M14 3h7v7M21 3l-9 9M10 3H3v18h18v-7',
    close: 'M6 6l12 12M18 6L6 18',
    folder: 'M3 6h7l2 2h9v12H3z',
    fullscreen: 'M8 3H3v5M16 3h5v5M21 16v5h-5M8 21H3v-5',
    shrink: 'M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3',
    slides: 'M3 4h18v12H3zM12 16v4m-4 0h8M8 8h8m-8 4h5',
    checklist: 'M8 5H5v15h14V5h-3M8 3h8v4H8zM8 13l2 2 5-5',
    table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M12 10v9'
  };
  const icon = name => h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d: PATHS[name] || PATHS.file }));
  const MATERIAL_ICONS = { literature: 'book', slides: 'slides', notes: 'file', tests: 'checklist', practice: 'checklist', datasets: 'table' };
  function libraryBooks(courseIds, personalBooks) {
    const books = [...personalBooks], seen = new Set();
    for (const courseId of new Set(courseIds)) {
      const data = catalogues.get(courseId);
      for (const file of data?.files || []) {
        if (file.category !== 'literature' || file.preview?.type !== 'pdf' || seen.has(file.preview.path)) continue;
        seen.add(file.preview.path);
        books.push({ id:'library:'+file.id, courseId, title:labelOf(file), sub:source.courses[courseId]?.title, file });
      }
    }
    return books.sort((a,b) => a.title.localeCompare(b.title, 'sq', { sensitivity:'base' }));
  }
  async function searchBookCollection(books, term, signal, onProgress, scan = global.FakultetiMaterialReader.searchLibraryBook) {
    const active = new Map(), results = new Map();
    let started = 0, done = 0, failed = 0, unreadable = 0;
    const report = () => {
      if (!signal.aborted) onProgress({ done, failed, unreadable, active:[...active.values()], groups:[...results.values()] });
    };
    const work = async () => {
      while (!signal.aborted && started < books.length) {
        const book = books[started++];
        active.set(book.id, { id:book.id, title:book.title, page:0, pages:0 }); report();
        let last;
        try {
          await scan(book, term, signal, (progress, pages) => {
            if (signal.aborted) return;
            last = progress;
            active.set(book.id, { id:book.id, title:book.title, page:progress.done, pages });
            if (progress.matches.length) results.set(book.id, { book, matches:progress.matches });
            report();
          });
          if (!signal.aborted) {
            if (last?.failed) failed++;
            else if (last && !last.readable) unreadable++;
          }
        } catch { if (!signal.aborted) failed++; }
        if (signal.aborted) return;
        active.delete(book.id); done++; report();
      }
    };
    await Promise.all(Array.from({ length:Math.min(2,books.length) }, work));
  }
  function BookLibrarySearch({ courseIds, personalBooks, seed = '', visible, onClose, onOpen, Portal }) {
    const catalog = useSearch({ enabled:true, courseIds, query:'' });
    const books = libraryBooks(courseIds, personalBooks);
    const [query, setQuery] = React.useState(seed), [scope, setScope] = React.useState('all');
    const [selected, setSelected] = React.useState([]), [filter, setFilter] = React.useState('');
    const [run, setRun] = React.useState(null), [progress, setProgress] = React.useState(null), [limit, setLimit] = React.useState(30);
    const target = scope === 'all' ? books : books.filter(book => selected.includes(book.id));
    React.useEffect(() => { global.FakultetiMaterialReader.warm(); }, []);
    React.useEffect(() => {
      if (!run) return;
      const controller = new AbortController();
      searchBookCollection(run.books, run.term, controller.signal, setProgress).catch(() => {});
      return () => controller.abort();
    }, [run]);
    const resetRun = () => { setRun(null); setProgress(null); setLimit(30); };
    const busy = !!run && (!progress || progress.done < run.books.length);
    const pick = book => { resetRun(); setSelected(current => current.includes(book.id) ? current.filter(id => id !== book.id) : [...current,book.id]); };
    const submit = event => {
      event.preventDefault();
      if (!query.trim() || !target.length || catalog.loading && scope === 'all') return;
      setProgress(null); setLimit(30); setRun({ term:query.trim(), books:target });
      event.currentTarget.querySelector('input')?.blur();
    };
    if (!visible) return null;
    const groups = progress?.groups || [];
    const matchCount = groups.reduce((total,group) => total + group.matches.length,0);
    let remaining = limit;
    const content = h('div', { className:'bl-search-backdrop', onClick:event=>{if(event.target===event.currentTarget)onClose();}, 'aria-label':'Kërko në libra' },
      h('section', { className:'bl-search-sheet' },
        h('header', null, h('h2',null,'Kërko në libra'), h('button',{type:'button',onClick:onClose,'aria-label':'Mbyll kërkimin në libra'},icon('close'))),
        h('div',{className:'bl-search-body'},
          h('form',{className:'bl-search-form',onSubmit:submit},
            h('input',{type:'search',placeholder:'Fjalë ose shprehje','aria-label':'Fjalë ose shprehje në libra',value:query,onChange:event=>{setQuery(event.target.value);resetRun();}}),
            h('button',{type:'submit',disabled:busy||!query.trim()||!target.length||catalog.loading&&scope==='all'},'Kërko')),
          h('div',{className:'bl-search-scopes',role:'group','aria-label':'Librat ku do të kërkosh'},
            [['all','Të gjithë librat'],['selected',`Librat e zgjedhur${selected.length ? ` (${selected.length})` : ''}`]].map(([id,label])=>
              h('button',{key:id,type:'button','aria-pressed':id===scope,onClick:()=>{if(id!==scope){setScope(id);resetRun();}}},label))),
          catalog.loading&&h('p',{className:'bl-search-status',role:'status'},'Po ngarkohen titujt e librave…'),
          catalog.failed>0&&h('p',{className:'bl-search-status',role:'status'},'Disa lista librash nuk u ngarkuan. ',h('button',{type:'button',onClick:catalog.retry},'Riprovo')),
          !books.length&&!catalog.loading&&h('p',{className:'bl-search-status'},'Nuk ka libra PDF në dispozicion.'),
          scope==='selected'&&run&&h('div',{className:'bl-search-status'},h('button',{type:'button',onClick:resetRun},'Ndrysho librat')),
          scope==='selected'&&!run&&h('div',{className:'bl-book-picker'},
            h('input',{type:'search',placeholder:'Filtro sipas titullit','aria-label':'Filtro librat sipas titullit',value:filter,onChange:event=>setFilter(event.target.value)}),
            h('div',{className:'bl-book-options'},books.filter(book=>fold([book.title,book.sub].join(' ')).includes(fold(filter.trim()))).map(book=>
              h('label',{key:book.id},h('input',{type:'checkbox',checked:selected.includes(book.id),onChange:()=>pick(book)}),h('span',null,book.title,book.sub&&h('small',null,book.sub)))))),
          run&&h('div',{className:'bl-search-status',role:'status'},
            busy ? h(React.Fragment,null,`Duke kërkuar · ${progress?.done || 0} / ${run.books.length} libra`,h('button',{type:'button',onClick:()=>setRun(null)},'Ndalo'))
              : matchCount ? `${matchCount} faqe me përputhje · ${groups.length} ${groups.length === 1 ? 'libër' : 'libra'}`
                : progress?.failed ? 'Asnjë përputhje në faqet e kontrolluara.' : 'S’u gjet në tekstin e kërkueshëm.'),
          busy&&progress?.active.map(book=>h('p',{key:book.id,className:'bl-search-status'},book.title,book.pages?` · ${book.page} / ${book.pages} faqe`:'')),
          !busy&&progress&&(progress.failed>0||progress.unreadable>0)&&h('p',{className:'bl-search-status'},[
            progress.failed ? `${progress.failed} ${progress.failed === 1 ? 'libër' : 'libra'} me faqe që nuk u ngarkuan` : '',
            progress.unreadable ? `${progress.unreadable} ${progress.unreadable === 1 ? 'libër' : 'libra'} pa tekst të kërkueshëm` : ''
          ].filter(Boolean).join(' · ')),
          groups.map(({book,matches})=>{
            const rows=matches.slice(0,remaining); remaining-=rows.length;
            return rows.length ? h('section',{className:'bl-result-group',key:book.id},h('h3',null,book.title), rows.map(match=>
              h('button',{type:'button',className:'br-search-result',key:match.page,onClick:()=>onOpen(book,match)},
                h('span',{className:'br-search-page'},'Faqja '+match.page),h('span',{className:'br-search-excerpt'},match.before,h('mark',null,match.hit),match.after)))) : null;
          }),
          matchCount>limit&&h('button',{type:'button',className:'br-search-more',onClick:()=>setLimit(value=>value+30)},'Shiko më shumë'))));
    return h(Portal, null, content);
  }
  function Viewer({ selection, onClose, onVisit, Portal, storage }) {
    const [position, setPosition] = React.useState(selection.start || 0), [fullscreen, setFullscreen] = React.useState(false);
    const shell = React.useRef(null), nativeFullscreen = React.useRef(false);
    const file = selection.files[position], gallery = selection.files.length > 1;
    const [online, setOnline] = React.useState(() => global.navigator?.onLine !== false);
    const title = selection.kind === 'gallery' ? selection.title : labelOf(file);
    const book = !gallery && file.category === 'literature' && file.preview?.type === 'pdf';
    global.FakultetiMaterialReader.useReaderNavigation(book, onClose);
    React.useLayoutEffect(() => {
      if (book && online) global.FakultetiMaterialReader.requestBookFullscreen(shell.current);
    }, [book, online]);
    React.useEffect(() => { const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = previous; }; }, []);
    React.useEffect(() => { const update = () => setOnline(global.navigator?.onLine !== false); global.addEventListener('online', update); global.addEventListener('offline', update); return () => { global.removeEventListener('online', update); global.removeEventListener('offline', update); }; }, []);
    React.useEffect(() => { onVisit(file); }, [file.id]);
    const leaveFullscreen = () => {
      setFullscreen(false);
      if (document.fullscreenElement === shell.current) Promise.resolve(document.exitFullscreen?.()).catch(() => {});
    };
    const toggleFullscreen = () => {
      if (fullscreen) { leaveFullscreen(); return; }
      setFullscreen(true);
      try { Promise.resolve(shell.current?.requestFullscreen?.()).catch(() => {}); } catch {}
    };
    React.useEffect(() => {
      const change = () => {
        if (document.fullscreenElement === shell.current && shell.current) { nativeFullscreen.current = true; setFullscreen(true); }
        else if (nativeFullscreen.current) { nativeFullscreen.current = false; setFullscreen(false); }
      };
      document.addEventListener?.('fullscreenchange', change);
      change();
      const viewer = shell.current;
      return () => { document.removeEventListener?.('fullscreenchange', change); if (viewer && document.fullscreenElement === viewer) Promise.resolve(document.exitFullscreen?.()).catch(() => {}); };
    }, []);
    const panel = h('section', { ref: shell, className: 'cl-viewer' + (book ? ' is-book' : '') + (fullscreen ? ' is-fullscreen' : ''), onClick: event => { if (event.target === event.currentTarget) { if (fullscreen) leaveFullscreen(); else onClose(); } }, onContextMenu: event => { if (event.target.closest?.('img,canvas')) event.preventDefault(); }, role: 'dialog', 'aria-modal': true, 'aria-label': title },
      (!book || !online) && h('header', { className: 'cl-viewer-heading' },
        h('button', { type: 'button', className: 'cl-icon-button', onClick: onClose, 'aria-label': 'Mbyll materialin' }, icon('back')),
        h('div', { className: 'cl-viewer-title' }, h('h2', null, title), h('p', null, gallery ? `Foto ${position + 1} nga ${selection.files.length}` : formatOf(file) + ' · ' + sizeOf(file.size))),
        h('button', { type: 'button', className: 'cl-icon-button', onClick: toggleFullscreen, 'aria-pressed': fullscreen, 'aria-label': fullscreen ? 'Dil nga ekrani i plotë' : 'Ekran i plotë' }, icon(fullscreen ? 'shrink' : 'fullscreen'))),
      h('div', { className: 'cl-viewer-stage' },
        !online ? h('div', { className: 'cl-viewer-note', role: 'status' }, 'Për ta hapur materialin nevojitet internet.')
          : h(global.FakultetiMaterialReader.Reader, { key: selection.id, file, files: gallery ? selection.files : undefined, start: selection.start || 0, onPosition: gallery ? setPosition : undefined, storage, book, title, onClose, onFullscreen: !book || document.fullscreenEnabled ? toggleFullscreen : undefined, fullscreen, startMatch:selection.startMatch })));
    return Portal ? h(Portal, null, panel) : global.ReactDOM.createPortal(panel, document.body);
  }
  function RelatedMaterials({ courseId, chapter, storage, Portal, heading, onOpenAll }) {
    const [data, setData] = React.useState(() => catalogues.get(courseId) || null), [selection, setSelection] = React.useState(null);
    React.useEffect(() => { let active = true; load(courseId).then(value => { if (active) setData(value); }).catch(() => {}); return () => { active = false; }; }, [courseId]);
    const entries = React.useMemo(() => relatedEntries(buildEntries(data?.files || []), chapter), [data, chapter.key, chapter.title, JSON.stringify(chapter.materialIds), JSON.stringify(chapter.resourceTitles)]);
    if (!entries.length) return heading && onOpenAll ? h('section', { className: 'cl-related-materials cl-related-materials--lecture', 'aria-label': 'Materialet e lëndës' }, h('h2', null, 'Materialet e lëndës'), h('button', { type: 'button', className: 'cl-related-row', onClick: onOpenAll }, icon('folder'), h('span', null, h('strong', null, 'Shiko materialet e lëndës')), icon('next'))) : null;
    const visit = file => { try { const saved = JSON.parse(storage?.getItem(RECENT_KEY) || '{}'); storage?.setItem(RECENT_KEY, JSON.stringify({ ...saved, [courseId]: file.id })); } catch {} };
    return h(heading ? 'section' : 'div', { className: 'cl-related-materials' + (heading ? ' cl-related-materials--lecture' : ''), 'aria-label': heading || 'Materialet e kapitullit' },
      heading && h('h2', null, heading),
      entries.map(entry => h('button', { key: entry.id, type: 'button', className: 'cl-related-row', onClick: () => { const match = entry.files.findIndex(file => Array.isArray(chapter.materialIds) && chapter.materialIds.includes(file.id)); setSelection({ ...entry, start: Math.max(0, match) }); } },
        icon(entry.kind === 'gallery' ? 'photos' : 'file'), h('span', null, h('strong', null, entry.title), h('small', null, entry.kind === 'gallery' ? `${entry.files.length} foto` : formatOf(entry.files[0]))), icon('next'))),
      selection && h(Viewer, { key: selection.id, selection, onClose: () => setSelection(null), onVisit: visit, Portal, storage }));
  }
  function Section({ courseId, storage, Portal, page = false, onOpen }) {
    const info = source.courses[courseId];
    const [data, setData] = React.useState(() => catalogues.get(courseId) || null);
    const [error, setError] = React.useState(false), [retry, setRetry] = React.useState(0);
    const [category, setCategory] = React.useState('all'), [query, setQuery] = React.useState(''), [limit, setLimit] = React.useState(12), [selection, setSelection] = React.useState(null), [recent, setRecent] = React.useState(null);
    React.useEffect(() => { if (!page) return; let alive = true; setError(false); setData(catalogues.get(courseId) || null); load(courseId).then(value => { if (alive) setData(value); }).catch(() => { if (alive) setError(true); }); return () => { alive = false; }; }, [courseId, retry, page]);
    React.useEffect(() => {
      if (!page) return;
      const warm = () => { if (global.navigator?.connection?.saveData) return; global.FakultetiMaterialReader?.warm?.(); };
      if (global.requestIdleCallback) { const id = global.requestIdleCallback(warm, { timeout: 1500 }); return () => global.cancelIdleCallback(id); }
      const id = setTimeout(warm, 450); return () => clearTimeout(id);
    }, [page]);
    React.useEffect(() => { try { setRecent(JSON.parse(storage?.getItem(RECENT_KEY) || '{}')[courseId] || null); } catch { setRecent(null); } }, [courseId, storage]);
    const entries = React.useMemo(() => buildEntries(data?.files || []), [data]);
    const shown = React.useMemo(() => filterEntries(entries, category, query), [entries, category, query]);
    if (!info?.count) return null;
    const visit = file => { setRecent(file.id); try { const saved = JSON.parse(storage?.getItem(RECENT_KEY) || '{}'); storage?.setItem(RECENT_KEY, JSON.stringify({ ...saved, [courseId]: file.id })); } catch {} };
    const open = (entry, start = 0) => setSelection({ ...entry, start });
    const recentFile = data?.files.find(file => file.id === recent);
    const materialCount = `${info.count} ${info.count === 1 ? 'material' : 'materiale'}`;
    if (!page) return h('section', { className: 'course-library course-library--entry', 'aria-label': 'Materiale nga studentët' },
      h('button', { type: 'button', className: 'cl-library-toggle', onClick: () => onOpen?.(), 'aria-label': 'Hap materialet nga studentët' },
        h('span', { className: 'cl-file-icon' }, icon('folder')),
        h('span', { className: 'cl-library-title' }, h('strong', null, 'Materiale nga studentët'), h('small', null, materialCount)), icon('next')));
    return h('section', { className: 'course-library course-library--page anim-fade-up', 'aria-label': 'Materiale nga studentët' },
      h('header', { className: 'cl-page-heading' },
        h('h1', { tabIndex: -1 }, 'Materiale nga studentët'),
        h('div', { className: 'cl-page-details' }, h('p', null, info.title), h('span', { className: 'cl-count' }, materialCount))),
      h('div', { id: 'course-library-' + courseId, className: 'cl-library-content' },
      h('label', { className: 'cl-search' }, icon('search'), h('span', { className: 'sr-only' }, 'Kërko material në këtë lëndë'), h('input', { type: 'search', value: query, placeholder: 'Kërko material', onChange: event => { setQuery(event.target.value); setLimit(12); } })),
      h('div', { className: 'cl-filters', role: 'group', 'aria-label': 'Lloji i materialit' }, [['all', 'Të gjitha'], ...ORDER.filter(id => info.categories[id]).map(id => [id, CATEGORIES[id]])].map(([id, label]) => h('button', { key: id, type: 'button', 'aria-pressed': category === id, className: category === id ? 'is-active' : '', onClick: () => { setCategory(id); setLimit(12); } }, label))),
      error ? h('div', { className: 'cl-status', role: 'alert' }, h('p', null, 'Lista e materialeve nuk u hap.'), h('button', { type: 'button', onClick: () => setRetry(value => value + 1) }, 'Provo përsëri'))
        : !data ? h('div', { className: 'cl-status', role: 'status' }, 'Duke hapur materialet…')
          : h(React.Fragment, null,
            recentFile && !query && category === 'all' && h('button', { type: 'button', className: 'cl-recent', onClick: () => { const entry = entries.find(entry => entry.files.some(file => file.id === recentFile.id)); open(entry, entry.files.findIndex(file => file.id === recentFile.id)); } }, icon('book'), h('span', null, h('small', null, 'Hapur së fundi'), h('strong', null, labelOf(recentFile))), icon('next')),
            shown.length ? h('div', { className: 'cl-list' }, shown.slice(0, limit).map(entry => {
              const file = entry.files[0], gallery = entry.kind === 'gallery';
              return h('button', { key: entry.id, type: 'button', className: 'cl-row', 'data-category': entry.category, onClick: () => open(entry) },
                h('span', { className: 'cl-file-icon' }, icon(gallery || file.mime?.startsWith('image/') ? 'photos' : MATERIAL_ICONS[entry.category] || 'file')),
                h('span', { className: 'cl-file-copy' }, h('strong', null, entry.title),
                  h('small', { className: 'cl-file-meta' },
                    h('span', { className: 'cl-format' }, gallery ? `${entry.files.length} foto` : formatOf(file)),
                    h('span', null, gallery ? CATEGORIES[entry.category] : `${sizeOf(file.size)} · ${CATEGORIES[entry.category]}`))), icon('next'));
            }), shown.length > limit && h('button', { type: 'button', className: 'cl-more', onClick: () => setLimit(value => value + 12) }, `Shiko më shumë (${shown.length - limit})`))
              : h('p', { className: 'cl-status', role: 'status' }, icon('search'), 'Asnjë material nuk përputhet me kërkimin.'))),
      selection && h(Viewer, { key: selection.id, selection, onClose: () => setSelection(null), onVisit: visit, Portal, storage }));
  }
  global.FakultetiCourseMaterials = { hasCourse, register, load, buildEntries, filterEntries, searchEntries, useSearch, SearchViewer, BookLibrarySearch, searchBookCollection, previewUrl, relatedEntries, RelatedMaterials, Section, Viewer, categories: CATEGORIES };
})(window);
