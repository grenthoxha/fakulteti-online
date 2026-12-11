
/* shared: react-hooks */
/* Render user-authored and Markdown content without allowing executable HTML. */
const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#039;');
const safeUserHtml = value => {
  const source = String(value ?? '');
  if (typeof DOMPurify === 'undefined') return escapeHtml(source);
  return DOMPurify.sanitize(source, {
    ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'span', 'ul', 'ol', 'li'],
    ALLOWED_ATTR: []
  });
};
const safeMarkdown = value => {
  const source = String(value ?? '');
  if (typeof marked === 'undefined') return escapeHtml(source).replace(/\n/g, '<br>');
  const rendered = marked.parse(source);
  if (typeof DOMPurify === 'undefined') return escapeHtml(source).replace(/\n/g, '<br>');
  return DOMPurify.sanitize(rendered, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['style']
  });
};

/* Heavy libraries are fetched only when the user opens the related feature. */
const EXTERNAL_LIBRARIES = Object.freeze({
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  xlsx: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  confetti: 'https://cdn.jsdelivr.net/npm/canvas-confetti@1.9.4/dist/confetti.browser.min.js'
});
const externalScriptPromises = new Map();
const loadExternalScript = (src, globalName) => {
  if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
  if (externalScriptPromises.has(src)) return externalScriptPromises.get(src);
  const pending = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-unit-library="${src}"]`);
    const script = existing || document.createElement('script');
    const handleLoad = () => resolve(globalName ? window[globalName] : true);
    const handleError = () => {
      externalScriptPromises.delete(src);
      if (!existing) script.remove();
      reject(new Error('Biblioteka e nevojshme nuk mund të ngarkohej. Kontrollo internetin dhe provo përsëri.'));
    };
    script.addEventListener('load', handleLoad, { once: true });
    script.addEventListener('error', handleError, { once: true });
    if (!existing) {
      script.src = src;
      script.async = true;
      script.dataset.unitLibrary = src;
      document.head.appendChild(script);
    }
  });
  externalScriptPromises.set(src, pending);
  return pending;
};
const ensurePdfJs = async () => {
  const library = await loadExternalScript(EXTERNAL_LIBRARIES.pdf, 'pdfjsLib');
  if (!library) throw new Error('Lexuesi PDF nuk është i disponueshëm.');
  library.GlobalWorkerOptions.workerSrc = EXTERNAL_LIBRARIES.pdfWorker;
  return library;
};
const ensureXlsx = () => loadExternalScript(EXTERNAL_LIBRARIES.xlsx, 'XLSX');
const ensureHtml2Canvas = () => loadExternalScript(EXTERNAL_LIBRARIES.canvas, 'html2canvas');
const ensureConfetti = () => loadExternalScript(EXTERNAL_LIBRARIES.confetti, 'confetti');
const launchConfetti = options => ensureConfetti().then(run => {
  if (typeof run === 'function') run(options);
}).catch(() => {});

/* ══ Importi i provimeve nga linku zyrtar / skedari ══ */
const EXAM_MONTHS_SQ = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nentor', 'dhjetor'];
const examNorm = value => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const EXAM_STOP_WORDS = new Set(['dhe', 'per', 'tek', 'nga', 'me', 'te', 'se', 'si', 'ne', 'e', 'i', 'a', 'o']);
const EXAM_ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6 };
const examTokens = value => examNorm(value).split(/[^a-z0-9]+/).filter(Boolean);
const examTokenMatch = (a, b) => {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 5) return false;
  let k = 0;
  while (k < min && a[k] === b[k]) k++;
  return k >= Math.max(5, Math.ceil(min * 0.8));
};
const examNumeral = tokens => { for (const t of tokens) { if (EXAM_ROMAN[t]) return EXAM_ROMAN[t]; } return 0; };
const examCourseMatches = (course, lineTokens, lineNumeral) => {
  const tokens = examTokens(course.title);
  const key = tokens.filter(t => t.length >= 3 && !EXAM_STOP_WORDS.has(t) && !EXAM_ROMAN[t] && !/^\d+$/.test(t));
  if (!key.length) return false;
  const hit = key.filter(t => lineTokens.some(l => examTokenMatch(t, l))).length;
  if (hit / key.length < 0.66 || (key.length > 1 && hit < 2)) return false;
  const need = examNumeral(tokens.slice(-2));
  if (need > 1 && lineNumeral !== need) return false;
  if (need === 1 && lineNumeral > 1) return false;
  if (!need && lineNumeral > 1) return false;
  return true;
};
const examPad = n => String(n).padStart(2, '0');
const examDateKey = (y, m, d) => {
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return '';
  return `${y}-${examPad(m)}-${examPad(d)}`;
};
const examFindDates = (norm, todayKey) => {
  const found = [];
  const ty = Number(todayKey.slice(0, 4));
  const push = (y, m, d) => { const key = examDateKey(y, m, d); if (key) found.push(key); };
  let m;
  const iso = /\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/g;
  while ((m = iso.exec(norm))) push(Number(m[1]), Number(m[2]), Number(m[3]));
  const num = /\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})\b/g;
  while ((m = num.exec(norm))) push(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
  const word = new RegExp(`\\b(\\d{1,2})\\s*[.\\-]?\\s*(${EXAM_MONTHS_SQ.join('|')})[a-z]*\\.?,?\\s*(20\\d{2})?`, 'g');
  while ((m = word.exec(norm))) {
    const month = EXAM_MONTHS_SQ.indexOf(m[2]) + 1;
    if (m[3]) push(Number(m[3]), month, Number(m[1]));
    else {
      let key = examDateKey(ty, month, Number(m[1]));
      if (key && key < todayKey) key = examDateKey(ty + 1, month, Number(m[1]));
      if (key) found.push(key);
    }
  }
  return found;
};
const examStripDates = norm => norm
  .replace(/\b\d{1,2}\s*[./-]\s*\d{1,2}\s*[./-]\s*(\d{4}|\d{2})\b/g, ' ')
  .replace(/\b20\d{2}-\d{1,2}-\d{1,2}\b/g, ' ');
const examFindTime = norm => {
  const clean = examStripDates(norm);
  let m = clean.match(/\b([01]?\d|2[0-3])\s*[:.]\s*([0-5]\d)\b/);
  if (m) return `${examPad(Number(m[1]))}:${m[2]}`;
  m = clean.match(/\bora\s*:?\s*([01]?\d|2[0-3])\b(?!\s*[:.]?\d)/);
  return m ? `${examPad(Number(m[1]))}:00` : '';
};
const examFindRoom = norm => {
  const m = norm.match(/\b(?:salla|sala|salle|room|auditori|aud)\b\s*\.?\s*:?\s*([a-z0-9][a-z0-9\-/]{0,11})/);
  return m ? m[1].toUpperCase() : '';
};
const parseExamSchedule = (text, courses, todayKey) => {
  const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/[|\t]+/g, ' | ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const limit = new Date(`${todayKey}T12:00:00`); limit.setDate(limit.getDate() + 540);
  const maxKey = `${limit.getFullYear()}-${examPad(limit.getMonth() + 1)}-${examPad(limit.getDate())}`;
  const valid = key => key && key >= todayKey && key <= maxKey;
  const norms = lines.map(examNorm);
  const toks = norms.map(examTokens);
  const nums = toks.map(examNumeral);
  const best = new Map();
  let ctx = null;
  for (let i = 0; i < lines.length; i++) {
    const anyDates = examFindDates(norms[i], todayKey);
    const own = anyDates.filter(valid);
    const matched = courses.filter(c => examCourseMatches(c, toks[i], nums[i]));
    if (ctx && !anyDates.length) ctx.age++;
    if (!matched.length) {
      if (own.length) ctx = { date: own[0], time: examFindTime(norms[i]), room: examFindRoom(norms[i]), age: 0 };
      continue;
    }
    for (const course of matched) {
      if (anyDates.length && !own.length) continue;
      let date = own[0] || '';
      let time = examFindTime(norms[i]);
      let room = examFindRoom(norms[i]);
      if (!date && ctx && ctx.age <= 8) { date = ctx.date; time = time || ctx.time; room = room || ctx.room; }
      if (!date) {
        for (let j = i + 1; j <= Math.min(lines.length - 1, i + 2) && !date; j++) {
          const nextDates = examFindDates(norms[j], todayKey).filter(valid);
          if (nextDates.length && !courses.some(c => examCourseMatches(c, toks[j], nums[j]))) {
            date = nextDates[0]; time = time || examFindTime(norms[j]); room = room || examFindRoom(norms[j]);
          }
        }
      }
      if (!date) continue;
      if (!time) for (let j = i + 1; j <= Math.min(lines.length - 1, i + 2) && !time; j++) time = examFindTime(norms[j]);
      const prev = best.get(course.id);
      if (!prev || date < prev.date) best.set(course.id, { courseId: course.id, title: course.title, date, time, room });
    }
    if (own.length) ctx = { date: own[0], time: examFindTime(norms[i]), room: examFindRoom(norms[i]), age: 0 };
  }
  return [...best.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
};
const examHtmlToText = html => {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach(el => el.remove());
  doc.querySelectorAll('td,th').forEach(el => el.append(' | '));
  doc.querySelectorAll('br,p,div,li,tr,h1,h2,h3,h4,h5,h6,table,section').forEach(el => el.append('\n'));
  return doc.body ? doc.body.textContent : '';
};
const examPdfToText = async buffer => {
  const lib = await ensurePdfJs();
  const pdf = await lib.getDocument({ isEvalSupported: false, data: buffer }).promise;
  const out = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 80); p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const rows = new Map();
    content.items.forEach(item => {
      if (!item.str || !item.str.trim()) return;
      const y = Math.round(item.transform[5] / 3);
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x: item.transform[4], w: item.width || 0, s: item.str });
    });
    [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, cells]) => {
      cells.sort((a, b) => a.x - b.x);
      let line = '';
      let end = null;
      cells.forEach(cell => { line += (end !== null && cell.x - end > 12 ? ' | ' : (line ? ' ' : '')) + cell.s; end = cell.x + cell.w; });
      out.push(line);
    });
    out.push('');
  }
  return out.join('\n');
};
const examSourceToText = async source => {
  if (typeof File !== 'undefined' && source instanceof File) {
    const name = source.name.toLowerCase();
    if (name.endsWith('.pdf')) return examPdfToText(await source.arrayBuffer());
    if (/\.(xlsx|xls|xlsm)$/.test(name)) {
      const lib = await ensureXlsx();
      const book = lib.read(await source.arrayBuffer(), { type: 'array', cellDates: false });
      return book.SheetNames.map(n => lib.utils.sheet_to_csv(book.Sheets[n], { FS: ' | ', blankrows: false })).join('\n');
    }
    const raw = await source.text();
    return /<(html|table|body)/i.test(raw.slice(0, 3000)) ? examHtmlToText(raw) : raw;
  }
  let url = String(source || '').trim();
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const attempt = async target => {
    const res = await fetch(target);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = (res.headers.get('content-type') || '').toLowerCase();
    if (type.includes('pdf') || (/\.pdf(\?|#|$)/i.test(target) && !target.includes('r.jina.ai'))) return examPdfToText(await res.arrayBuffer());
    const raw = await res.text();
    return type.includes('html') || /<(html|table|body)/i.test(raw.slice(0, 3000)) ? examHtmlToText(raw) : raw;
  };
  try { return await attempt(url); } catch (direct) {
    try { return await attempt(`https://r.jina.ai/${url}`); } catch (proxy) {
      throw new Error('Linku nuk u lexua. Kontrolloje linkun ose ngarko skedarin (PDF ose Excel).');
    }
  }
};

/* PDF blobs live in IndexedDB; unitStorage keeps only small metadata. */
const PDF_DB_NAME = window.FakultetiLocalAccounts.databaseName('unit-academy-documents');
const PDF_DB_STORE = 'pdfs';
const openPdfDatabase = () => new Promise((resolve, reject) => {
  if (!('indexedDB' in window)) return reject(new Error('Ky shfletues nuk e mbështet ruajtjen e dokumenteve.'));
  const request = indexedDB.open(PDF_DB_NAME, 1);
  request.onupgradeneeded = () => {
    const database = request.result;
    if (!database.objectStoreNames.contains(PDF_DB_STORE)) {
      database.createObjectStore(PDF_DB_STORE, { keyPath: 'id' });
    }
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error || new Error('Ruajtja e dokumenteve nuk u hap.'));
});
const runPdfTransaction = async (mode, operation) => {
  const database = await openPdfDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(PDF_DB_STORE, mode);
      const store = transaction.objectStore(PDF_DB_STORE);
      let request;
      try {
        request = operation(store);
      } catch (error) {
        reject(error);
        return;
      }
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onerror = () => reject(transaction.error || request?.error || new Error('Dokumenti nuk u ruajt.'));
      transaction.onabort = () => reject(transaction.error || new Error('Ruajtja e dokumentit u ndërpre.'));
    });
  } finally {
    database.close();
  }
};
const UnitPdfStore = Object.freeze({
  savePdf: (id, blob, metadata = {}) => runPdfTransaction('readwrite', store => store.put({
    ...metadata,
    id,
    blob,
    updatedAt: new Date().toISOString()
  })),
  getPdf: id => runPdfTransaction('readonly', store => store.get(id)),
  deletePdf: id => runPdfTransaction('readwrite', store => store.delete(id))
});
const dataUrlToBlob = dataUrl => {
  const [header, encoded = ''] = String(dataUrl || '').split(',');
  const mimeType = (header.match(/^data:([^;]+)/) || [])[1] || 'application/pdf';
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
};

/* shared: error-boundary */
/* SVG ICONS FOR TODAY ACTIVITIES & ACADEMIC PROJECTS */
const TaskIcons = {
  Home: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" }), /*#__PURE__*/React.createElement("polyline", { points: "9 22 9 12 15 12 15 22" })),
  Zap: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polygon", { points: "13 2 3 14 12 14 11 22 21 10 12 10 13 2" })),
  Check: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polyline", { points: "20 6 9 17 4 12" })),
  X: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("line", { x1: "18", y1: "6", x2: "6", y2: "18" }), /*#__PURE__*/React.createElement("line", { x1: "6", y1: "6", x2: "18", y2: "18" })),
  Plus: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("line", { x1: "12", y1: "5", x2: "12", y2: "19" }), /*#__PURE__*/React.createElement("line", { x1: "5", y1: "12", x2: "19", y2: "12" })),
  Play: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "currentColor", stroke: "none" }, /*#__PURE__*/React.createElement("polygon", { points: "5 3 19 12 5 21 5 3" })),
  Search: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "11", cy: "11", r: "8" }), /*#__PURE__*/React.createElement("line", { x1: "21", y1: "21", x2: "16.65", y2: "16.65" })),
  User: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" }), /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "7", r: "4" })),
  Settings: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "3" }), /*#__PURE__*/React.createElement("path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" })),
  ChevronRight: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polyline", { points: "9 18 15 12 9 6" })),
  Flame: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 3.5z" })),
  Target: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "10" }), /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "6" }), /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "2" })),
  TrendingUp: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polyline", { points: "23 6 13.5 15.5 8.5 10.5 1 18" }), /*#__PURE__*/React.createElement("polyline", { points: "17 6 23 6 23 12" })),
  ArrowUp: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("line", { x1: "12", y1: "19", x2: "12", y2: "5" }), /*#__PURE__*/React.createElement("polyline", { points: "5 12 12 5 19 12" })),
  ArrowDown: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.5", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("line", { x1: "12", y1: "5", x2: "12", y2: "19" }), /*#__PURE__*/React.createElement("polyline", { points: "19 12 12 19 5 12" })),

  Timer: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "13", r: "8" }), /*#__PURE__*/React.createElement("path", { d: "M12 9v4l2 2M5 3L2 6M22 6l-3-3M12 2v2" })),
  Calendar: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("rect", { width: "18", height: "18", x: "3", y: "4", rx: "3" }), /*#__PURE__*/React.createElement("path", { d: "M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" })),
  Clock: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "10" }), /*#__PURE__*/React.createElement("path", { d: "M12 6v6l4 2" })),
  Inbox: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polyline", { points: "22 12 16 12 14 15 10 15 8 12 2 12" }), /*#__PURE__*/React.createElement("path", { d: "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" })),
  MessageCircle: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /*#__PURE__*/React.createElement("path", { d: "M20 11.5a8 8 0 0 1-8 8 8.8 8.8 0 0 1-3.7-.8L4 20l1.3-4.3A8.8 8.8 0 0 1 4.5 12a8 8 0 0 1 8-8 7.5 7.5 0 0 1 7.5 7.5Z" })),
  Folder: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" })),
  Book: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z" }), /*#__PURE__*/React.createElement("path", { d: "M6 6h10M6 10h10" })),
  Bell: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" })),
  BellOff: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7M10.3 21a1.94 1.94 0 0 0 3.4 0M2 2l20 20" })),
  Flag: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7" })),
  CheckSquare: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "m9 11 3 3L22 4" }), /*#__PURE__*/React.createElement("path", { d: "M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" })),
  Repeat: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "m17 2 4 4-4 4" }), /*#__PURE__*/React.createElement("path", { d: "M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4" }), /*#__PURE__*/React.createElement("path", { d: "M21 13v1a4 4 0 0 1-4 4H3" })),
  Sun: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "4" }), /*#__PURE__*/React.createElement("path", { d: "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" })),
  Ban: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "10" }), /*#__PURE__*/React.createElement("path", { d: "m4.9 4.9 14.2 14.2" })),
  Edit: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" })),
  Sparkles: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" })),
  Trophy: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.45 1-1 1H8c-.55 0-1 .45-1 1v1c0 .55.45 1 1 1h8c.55 0 1-.45 1-1v-1c0-.55-.45-1-1-1h-1c-.55 0-1-.45-1-1v-2.34M18 4H6v7a6 6 0 0 0 12 0V4Z" })),
  Postpone: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M7 17 17 7M7 7h10v10" })),
  GradCap: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M22 10v6M2 10l10-5 10 5-10 5z" }), /*#__PURE__*/React.createElement("path", { d: "M6 12v5c3 3 9 3 12 0v-5" })),
  FileText: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" }), /*#__PURE__*/React.createElement("path", { d: "M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" })),
  Document: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" }), /*#__PURE__*/React.createElement("path", { d: "M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" })),
  Code: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polyline", { points: "16 18 22 12 16 6" }), /*#__PURE__*/React.createElement("polyline", { points: "8 6 2 12 8 18" })),
  Microscope: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M6 18h8M3 22h18M14 22a7 7 0 1 0 0-14h-1M9 14h2M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z" })),
  Rocket: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09zM12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" })),
  BarChart: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("line", { x1: "12", x2: "12", y1: "20", y2: "10" }), /*#__PURE__*/React.createElement("line", { x1: "18", x2: "18", y1: "20", y2: "4" }), /*#__PURE__*/React.createElement("line", { x1: "6", x2: "6", y1: "20", y2: "16" })),
  Palette: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "13.5", cy: "6.5", r: ".5", fill: "currentColor" }), /*#__PURE__*/React.createElement("circle", { cx: "17.5", cy: "10.5", r: ".5", fill: "currentColor" }), /*#__PURE__*/React.createElement("circle", { cx: "8.5", cy: "7.5", r: ".5", fill: "currentColor" }), /*#__PURE__*/React.createElement("circle", { cx: "6.5", cy: "12.5", r: ".5", fill: "currentColor" }), /*#__PURE__*/React.createElement("path", { d: "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.68 1.5-1.5 0-.38-.15-.74-.42-1.01-.27-.27-.43-.64-.43-1.02 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-5.5-4.5-10-10-10z" })),
  Brain: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-5.04zM14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-5.04z" })),
  Briefcase: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("rect", { width: "20", height: "14", x: "2", y: "7", rx: "2", ry: "2" }), /*#__PURE__*/React.createElement("path", { d: "M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" })),
  Trash: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M3 6h18" }), /*#__PURE__*/React.createElement("path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }), /*#__PURE__*/React.createElement("path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }), /*#__PURE__*/React.createElement("line", { x1: "10", y1: "11", x2: "10", y2: "17" }), /*#__PURE__*/React.createElement("line", { x1: "14", y1: "11", x2: "14", y2: "17" })),
  Clipboard: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("rect", { width: "8", height: "4", x: "8", y: "2", rx: "1", ry: "1" }), /*#__PURE__*/React.createElement("path", { d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" }), /*#__PURE__*/React.createElement("path", { d: "M9 12h6" }), /*#__PURE__*/React.createElement("path", { d: "M9 16h6" })),
  Layers: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("polygon", { points: "12 2 2 7 12 12 22 7 12 2" }), /*#__PURE__*/React.createElement("polyline", { points: "2 17 12 22 22 17" }), /*#__PURE__*/React.createElement("polyline", { points: "2 12 12 17 22 12" })),
  Shield: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("path", { d: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" })),
  Compass: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "10" }), /*#__PURE__*/React.createElement("polygon", { points: "16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" })),
  HelpCircle: ({ className = "w-4 h-4" }) => /*#__PURE__*/React.createElement("svg", { className, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, /*#__PURE__*/React.createElement("circle", { cx: "12", cy: "12", r: "10" }), /*#__PURE__*/React.createElement("path", { d: "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" }), /*#__PURE__*/React.createElement("line", { x1: "12", y1: "17", x2: "12.01", y2: "17" }))
};

const PROJECT_ICON_PRESETS = [
  { id: 'grad_cap', label: 'Diplomë / Akademi', icon: TaskIcons.GradCap },
  { id: 'research', label: 'Hulumtim / Ese', icon: TaskIcons.FileText },
  { id: 'code', label: 'Programim / IT', icon: TaskIcons.Code },
  { id: 'science', label: 'Laborator / Shkencë', icon: TaskIcons.Microscope },
  { id: 'rocket', label: 'Inovacion / Startup', icon: TaskIcons.Rocket },
  { id: 'chart', label: 'Analizë / Biznes', icon: TaskIcons.BarChart },
  { id: 'design', label: 'Dizajn / Krijimtari', icon: TaskIcons.Palette },
  { id: 'brain', label: 'Psikologji / Mendje', icon: TaskIcons.Brain },
  { id: 'book', label: 'Studim / Libër', icon: TaskIcons.Book },
  { id: 'trophy', label: 'Gara / Sukses', icon: TaskIcons.Trophy },
  { id: 'work', label: 'Praktikë / Punë', icon: TaskIcons.Briefcase },
  { id: 'folder', label: 'Projekt Standard', icon: TaskIcons.Folder }
];

const renderProjectIconSvg = (iconId, className = "w-3.5 h-3.5") => {
  if (!iconId) return /*#__PURE__*/React.createElement(TaskIcons.Folder, { className });
  
  // Check preset IDs and labels
  const found = PROJECT_ICON_PRESETS.find(p => p.id === iconId || p.label === iconId);
  if (found) return /*#__PURE__*/React.createElement(found.icon, { className });

  // Map emojis and special project keys to executive SVG icons
  if (iconId === '🎓' || iconId.includes('provim') || iconId.includes('diplom')) return /*#__PURE__*/React.createElement(TaskIcons.GradCap, { className });
  if (iconId === '📑' || iconId === '📝' || iconId.includes('seminar') || iconId.includes('hulumtim')) return /*#__PURE__*/React.createElement(TaskIcons.FileText, { className });
  if (iconId === '💻' || iconId === '⚡' || iconId.includes('praktik') || iconId.includes('program')) return /*#__PURE__*/React.createElement(TaskIcons.Code, { className });
  if (iconId === '🔬' || iconId === '🧪' || iconId.includes('shkenc') || iconId.includes('laborator')) return /*#__PURE__*/React.createElement(TaskIcons.Microscope, { className });
  if (iconId === '🚀' || iconId.includes('inovacion')) return /*#__PURE__*/React.createElement(TaskIcons.Rocket, { className });
  if (iconId === '📊' || iconId === '📈' || iconId.includes('biznes') || iconId.includes('analiz')) return /*#__PURE__*/React.createElement(TaskIcons.BarChart, { className });
  if (iconId === '🎨' || iconId.includes('dizajn')) return /*#__PURE__*/React.createElement(TaskIcons.Palette, { className });
  if (iconId === '🧠' || iconId.includes('psiko') || iconId.includes('mendje')) return /*#__PURE__*/React.createElement(TaskIcons.Brain, { className });
  if (iconId === '📚' || iconId === '📖' || iconId.includes('liber') || iconId.includes('studim')) return /*#__PURE__*/React.createElement(TaskIcons.Book, { className });
  if (iconId === '🏆' || iconId === '🥇' || iconId.includes('sukses')) return /*#__PURE__*/React.createElement(TaskIcons.Trophy, { className });
  if (iconId === '💼' || iconId.includes('pune')) return /*#__PURE__*/React.createElement(TaskIcons.Briefcase, { className });

  return /*#__PURE__*/React.createElement(TaskIcons.Folder, { className });
};

/* Smart Subject-Thematic Icon Resolver for Academic Courses */
const getCourseIconSvg = (course, className = "w-4 h-4") => {
  if (!course) return /*#__PURE__*/React.createElement(TaskIcons.Book, { className });
  const str = ((course.title || '') + ' ' + (course.code || '') + ' ' + (course.id || '') + ' ' + (course.branchId || '')).toLowerCase();

  // Psychology / Cognitive / Mental Health
  if (str.includes('neuro') || str.includes('kognitiv') || str.includes('mendj') || str.includes('psiko') || str.includes('sjellj') || str.includes('terapi') || str.includes('personalitet')) {
    return /*#__PURE__*/React.createElement(TaskIcons.Brain, { className });
  }
  // Computer Science / IT / Programming / Algorithms / Web / AI
  if (str.includes('kod') || str.includes('program') || str.includes('kompjut') || str.includes('web') || str.includes('algoritm') || str.includes('data') || str.includes('softuer') || str.includes('rrjet') || str.includes('inteligjenc') || str.includes('cs_') || str.includes('shkenca-kompjuterike')) {
    return /*#__PURE__*/React.createElement(TaskIcons.Code, { className });
  }
  // Medicine / Anatomy / Physiology / Pharmacology / Pathology / Surgery
  if (str.includes('anatomi') || str.includes('fiziologji') || str.includes('farmak') || str.includes('patologji') || str.includes('kirurgji') || str.includes('klinik') || str.includes('mjek') || str.includes('pediatri') || str.includes('histologji') || str.includes('biokimi') || str.includes('med_') || str.includes('mjekesi')) {
    return /*#__PURE__*/React.createElement(TaskIcons.Microscope, { className });
  }
  // Statistics / Math / Economics / Finance / Analysis
  if (str.includes('statist') || str.includes('matematik') || str.includes('analiz') || str.includes('ekonomi') || str.includes('financ') || str.includes('kontabilitet')) {
    return /*#__PURE__*/React.createElement(TaskIcons.BarChart, { className });
  }
  // Research / Essay / Methodology
  if (str.includes('hulumtim') || str.includes('ese') || str.includes('metodologji') || str.includes('shkrim') || str.includes('dokument')) {
    return /*#__PURE__*/React.createElement(TaskIcons.FileText, { className });
  }
  // Design / Arts / UI / Multimedia
  if (str.includes('dizajn') || str.includes('art') || str.includes('krijim') || str.includes('media') || str.includes('grafik')) {
    return /*#__PURE__*/React.createElement(TaskIcons.Palette, { className });
  }
  // Exams / Thesis / Diploma / Academic Core
  if (str.includes('provim') || str.includes('diplom') || str.includes('seminar') || str.includes('akadem')) {
    return /*#__PURE__*/React.createElement(TaskIcons.GradCap, { className });
  }
  // Default academic textbook icon
  return /*#__PURE__*/React.createElement(TaskIcons.Book, { className });
};
/* ──── Lightweight interface localisation (academic content stays independent) ──── */
let activeUiLanguage = unitStorage.getItem('u_language') === 'en' ? 'en' : 'sq';

const UI_SQ_CORRECTIONS = {
  'Admin': 'Administrator',
  'Cilësimet dhe Profili': 'Cilësimet dhe profili',
  'Shfletuesi nuk e përkrah leximin me zë': 'Shfletuesi nuk e mbështet leximin me zë',
  'Kapitulli u kthye si i palexuar': 'Kapitulli u shënua si i palexuar',
  'Fotografia u largua.': 'Fotografia u hoq.',
  'PDF e skanuar u ruajt me sukses!': 'PDF-ja e skanuar u ruajt me sukses.',
  'Ndodhi një gabim gjatë procesimit të PDF-së.': 'Ndodhi një gabim gjatë përpunimit të PDF-së.',
  'Filloni shënimet': 'Fillo shënimet',
  'Personal / pa lëndë': 'Pa lëndë / personale',
  'Përfundo Kuizin': 'Përfundo kuizin',
  'Pyetja Tjetër': 'Pyetja tjetër',
  'Dorëzo Provimin': 'Dorëzo provimin',
  'Provimi Përfundimtar': 'Provimi përfundimtar',
  'Shtesë nga Profesori': 'Shtesë nga profesori',
  'Rast Studimor': 'Rast studimor',
  'Edito Përshkrimin': 'Redakto përshkrimin',
  'Ruaj Leksionin': 'Ruaj ligjëratën',
  'Shkruaj shënimet tua këtu...': 'Shkruaji shënimet e tua këtu...',
  "S'ka raste të disponueshme.": 'Nuk ka raste të disponueshme.',
  'Ta largojmë këtë sesion nga orari?': 'Dëshiron ta heqësh këtë sesion nga orari?',
  'Ta largojmë këtë material të publikuar?': 'Dëshiron ta heqësh këtë material të publikuar?',
  'Ta largojmë aktivitetin?': 'Dëshiron ta heqësh aktivitetin?',
  'Largoje': 'Hiqe',
  'Mbyll editorin': 'Mbyll formularin',
  'Mbyll publikuesin': 'Mbyll formularin e publikimit',
  'Rekordi Yt:': 'Rekordi yt:',
  'Fillo Betejën': 'Fillo sfidën',
  '+ Rast Studimor': '+ Rast studimor',
  'Kontrollo dhe edito': 'Kontrollo dhe redakto',
  '✓ Shëno Lëndën të Kryer': '✓ Shëno lëndën si të përfunduar',
  'Provo Përsëri ↺': 'Provo përsëri ↺',
  'Përsërit me Kartela 📇': 'Përsërit me kartela 📇',
  'Titulli i Ligjëratës': 'Titulli i ligjëratës',
  'Dokumenti nuk kishte një strukturë të qartë javore. Kontrollo me kujdes temat dhe largo rreshtat që nuk i përkasin syllabus-it.': 'Dokumenti nuk ka strukturë të qartë javore. Kontrollo me kujdes temat dhe hiqi rreshtat që nuk i përkasin programit mësimor.',
  'Skedari është shumë i madh (mbi 50MB)! Për të ruajtur performancën e aplikacionit pa databazë, ju lutem zvogëloni PDF-në ose zgjidhni një dokument me tekst.': 'Skedari është shumë i madh (mbi 50 MB). Për ta ruajtur performancën e aplikacionit pa bazë të dhënash, të lutem zvogëloje skedarin PDF ose zgjidh një dokument me tekst.',
  'Kujdes! Hapësira lokale e shfletuesit është mbushur. Disa ndryshime ose PDF të mëdha mund të mos ruhen. Fshini disa të dhëna ose përdorni PDF më të vogla.': 'Kujdes! Hapësira lokale e shfletuesit është mbushur. Disa ndryshime ose skedarë PDF të mëdhenj mund të mos ruhen. Fshi disa të dhëna ose përdor skedarë PDF më të vegjël.'
  ,
  'Lidhe temën te “Edito të dhënat” që shënimet të organizohen për provim.': 'Lidhe temën te “Redakto të dhënat” që shënimet të organizohen për provim.',
  'Shto përshkrimin në syllabus →': 'Shto përshkrimin në programin mësimor →',
  'Shto syllabus-in e lëndës që plani të ndërtohet sipas temave.': 'Shto programin mësimor të lëndës që plani të ndërtohet sipas temave.'
  ,
  'Syllabus i editueshëm': 'Program mësimor i redaktueshëm',
  'Audio notification unavailable': 'Njoftimi zanor nuk është i disponueshëm',
  'Ke të drejta editimi të kurrikulës': 'Ke të drejtë ta redaktosh programin mësimor',
  'Ngarko syllabus': 'Ngarko programin mësimor',
  'Ndalo Zërin': 'Ndalo zërin',
  'Dëgjo Ligjëratën': 'Dëgjo ligjëratën',
  'I Përfunduar': 'I përfunduar',
  'Shëno të Lexuar': 'Shënoje si të lexuar',
  'Bravo! Kuizi u Kalua': 'Bravo! Kuizi u kalua',
  'Vazhdo të Përsëritësh': 'Vazhdo të përsëritësh',
  'Kjo është përgjigjja standarde e bazuar në kurrikulë.': 'Kjo është përgjigjja standarde e bazuar në programin mësimor.',
  'Rasti u shtua me sukses si "Shtesë nga Profesori"!': 'Rasti u shtua me sukses si “Shtesë nga profesori”.',
  'Urime! Ke diplomuar! Po gjenerojmë certifikatën...': 'Urime! U diplomove! Po përgatisim certifikatën...'
};

const UI_EN = {
  'Synimet e mia': 'My goals',
  'Shto synimin e parë akademik': 'Add your first academic goal',
  'Menaxho': 'Manage',
  '+ Shto': '+ Add',
  'Opinione': 'Opinions',
  'Artikuj shkencorë': 'Scientific articles',
  'Artikuj lëndorë': 'Course articles',
  'Zbulo dhe mëso': 'Discover and learn',
  'Qendra e përmbajtjes': 'Content hub',
  'Lexime të shkurtra, të ndara qartë sipas qëllimit.': 'Short readings, clearly organised by purpose.',
  'Nuk ka ende artikuj lëndorë': 'No course articles yet',
  'Regjistro lëndët që artikujt të krijohen nga syllabus-i.': 'Enrol in courses to generate articles from the syllabus.',
  'Mjetet e avancuara të studimit': 'Advanced study tools',
  'Paketa e mjeteve akademike': 'Academic tools bundle',
  'Motivim me drejtim': 'Motivation with direction',
  'Renditi sipas rëndësisë dhe merr rikujtim çdo ditë.': 'Order them by importance and receive a daily reminder.',
  'Synim i përgjithshëm': 'General goal',
  'Çdo ditë': 'Every day',
  'Rikujtim ditor': 'Daily reminder',
  'Ende nuk ke synime. Shto vetëm ato që dëshiron t’i shohësh çdo ditë.': 'You have no goals yet. Add only those you want to see every day.',
  'Njoftimet': 'Notifications',
  'Mesazhet': 'Messages',
  'Mesazhet nuk janë aktive në këtë prototip.': 'Messaging is not active in this prototype.',
  'Vetëm ato që kërkojnë vëmendje sot.': 'Only what needs your attention today.',
  'Aktivizo kujtesat e orarit': 'Enable schedule reminders',
  'Rregullo njoftimet': 'Manage notifications',
  'Përmbledhja e ditës': 'Daily briefing',
  'Çfarë kërkon vëmendjen tënde, pa zhurmë të panevojshme.': 'What needs your attention, without unnecessary noise.',
  'Në rregull, vazhdo': 'Got it, continue',
  'Fakulteti Online Premium': 'Fakulteti Online Premium',
  'Student Pro aktiv': 'Student Pro active',
  'Premium aktiv': 'Premium active',
  'Plani yt: Falas': 'Your plan: Free',
  'Plani Falas': 'Free plan',
  'Përfshirë': 'Included',
  'Mbyll krahasimin e planeve': 'Close plan comparison',
  'Plani i anëtarësimit': 'Membership plan',
  'Plani i Anëtarësimit': 'Membership plan',
  'Krahaso qartë çfarë përfshin plani Falas dhe çfarë shton Premium.': 'Clearly compare what the Free plan includes and what Premium adds.',
  'Krahaso planet': 'Compare plans',
  'Krahaso planin Falas me Premium': 'Compare the Free plan with Premium',
  'Shiko planin': 'View plan',
  'Mjetet e tua Premium': 'Your Premium tools',
  'Më shumë fuqi, vetëm kur të duhet': 'More power, only when you need it',
  'Mësimi bazë mbetet gjithmonë i përdorshëm pa pagesë.': 'Core learning always remains available for free.',
  'Ke qasje në përmbledhje automatike, analiza, raporte dhe eksporte.': 'You have access to automatic summaries, analytics, reports and exports.',
  '7 mjete të avancuara në një vend': '7 advanced tools in one place',
  '5 mjete të avancuara në një vend': '5 advanced tools in one place',
  'Krijon automatikisht përmbledhjen, kartelat dhe pyetjet nga shënimet e ligjëratës.': 'Automatically creates a summary, flashcards and questions from lecture notes.',
  'Hap analizën e pjesëmarrjes sipas javës, muajit, semestrit dhe lëndës.': 'Opens attendance analysis by week, month, semester and course.',
  'Hap artikujt e thelluar dhe koleksionin e zgjeruar të materialeve shkencore.': 'Unlocks in-depth articles and the extended scientific collection.',
  'Zbulon temat e dobëta, gabimet që përsëriten dhe trendin e testeve provuese.': 'Identifies weak topics, recurring mistakes and practice-test trends.',
  'Shfaq historikun javor, minutat e fokusit dhe trendet e sesioneve.': 'Shows weekly history, focus minutes and session trends.',
  'Shkarkon raportet dhe progresin në format të përshtatshëm për ruajtje ose printim.': 'Downloads reports and progress in a format suitable for saving or printing.',
  'Përmbledhje e shpejtë': 'Quick summaries',
  'Raporte të avancuara': 'Advanced reports',
  'Synime pa kufi': 'Unlimited goals',
  'Arkiv shkencor': 'Scientific archive',
  'Analizë provimesh': 'Exam analysis',
  'Eksport i progresit': 'Progress export',
  'Eksport i raporteve': 'Report export',
  'Lëndët, syllabus-i dhe videot': 'Courses, syllabus and videos',
  'Orari, detyrat dhe pjesëmarrja bazë': 'Schedule, tasks and basic attendance',
  'Gjenerim automatik nga shënimet': 'Automatic generation from notes',
  'Analiza javore, mujore dhe e provimeve': 'Weekly, monthly and exam analytics',
  'Synime pa kufi dhe arkiv i plotë': 'Unlimited goals and full archive',
  'Raporte të formatuara për eksport': 'Formatted reports for export',
  'Mjetet Premium': 'Premium tools',
  'mjete': 'tools',
  'Hapen vetëm pasi plani të jetë aktiv.': 'Available only when the plan is active.',
  'Shton': 'Adds',
  'Blerje e veçantë njëherëshe; nuk është pjesë e abonimit Premium.': 'A separate one-time purchase; it is not included in Premium.',
  'Shiko ofertën': 'View offer',
  'Testoje përpara pagesës': 'Try it before paying',
  'Aktivizo testin Premium': 'Enable Premium trial',
  'Premium është aktiv': 'Premium is active',
  'U riktheve në planin Falas për krahasim.': 'You switched back to the Free plan for comparison.',
  'Për krahasim mund të rikthehesh në planin Falas pa humbur të dhënat.': 'For comparison, you can return to the Free plan without losing data.',
  'Kalo në Falas · Testim': 'Switch to Free · Test mode',
  'Menaxho synimet ditore': 'Manage daily goals',
  'Renditi synimet që dëshiron t’i shohësh si rikujtime.': 'Organise the goals you want to see as reminders.',
  'Kryesor': 'Primary',
  'Rihape synimin': 'Reopen goal',
  'Shënoje synimin si të kryer': 'Mark goal as complete',
  'Largo synimin': 'Remove goal',
  'Ende nuk ke synime aktive.': 'You do not have any active goals yet.',
  'Pa lëndë të caktuar': 'No course selected',
  'P.sh. Përfundo kapitullin 3 deri të premten': 'E.g. Finish chapter 3 by Friday',
  'Automatikisht · PRO': 'Automatic · PRO',
  '🔒 Automatikisht · PRO': '🔒 Automatic · PRO',
  'Krijo automatikisht': 'Create automatically',
  'Krijo paketën · PRO': 'Create package · PRO',
  '🔒 Krijo paketën · PRO': '🔒 Create package · PRO',
  'Rikrijo · PRO': 'Recreate · PRO',
  '🔒 Rikrijo · PRO': '🔒 Recreate · PRO',
  'Shkarko raportin · PRO': 'Download report · PRO',
  '🔒 Shkarko raportin · PRO': '🔒 Download report · PRO',
  'PRO · Detajet': 'PRO · Details',
  '🔒 PRO · Detajet': '🔒 PRO · Details',
  'Java · PRO': 'Week · PRO',
  'Analiza · PRO': 'Analysis · PRO',
  '🔒 Analiza · PRO': '🔒 Analysis · PRO',
  '🔒 Analiza · PRO ·': '🔒 Analysis · PRO ·',
  '🔒 Automatikisht · Premium': '🔒 Automatic · Premium',
  '🔒 Krijo paketën · Premium': '🔒 Create package · Premium',
  '🔒 Rikrijo · Premium': '🔒 Recreate · Premium',
  '🔒 Shkarko raportin · Premium': '🔒 Download report · Premium',
  '🔒 Premium · Detajet': '🔒 Premium · Details',
  'Java · Premium': 'Week · Premium',
  '🔒 Analiza · Premium': '🔒 Analysis · Premium',
  '🔒 Analiza · Premium ·': '🔒 Analysis · Premium ·',
  '◆ Premium': '◆ Premium',
  '🔒 Premium': '🔒 Premium',
  'Paketa jote': 'Your pack',
  '10 punime-model për studim': '10 sample papers for study',
  'Shembuj të anonimizuar për strukturë, metodologji dhe ushtrim.': 'Anonymised examples for structure, methodology and practice.',
  'Provo porosinë · 10 €': 'Try the €10 order',
  'Modalitet testues: nuk kryhet pagesë reale.': 'Test mode: no real payment is made.',
  'Model referues': 'Reference model',
  'Tri pyetje gjatë leximit': 'Three questions while reading',
  'Kthehu në fillim të Fakulteti Online': 'Return to the Fakulteti Online home screen',
  'Kalo në anglisht': 'Switch to English',
  'Mirë se vjen në': 'Welcome to',
  'Si quhesh? Vendos emrin tënd për të filluar.': 'What is your name? Enter it to get started.',
  'Zgjidh drejtimin tënd të studimeve për të filluar rrugëtimin akademik.': 'Choose your field of study to begin your academic journey.',
  'Emri yt...': 'Your name...',
  'Student': 'Student',
  'Profesor': 'Professor',
  'Administrator': 'Administrator',
  'Vazhdo →': 'Continue →',
  'Në zhvillim': 'Coming soon',
  '← Kthehu te drejtimet': '← Back to fields',
  'Zgjidh lëndën që jep:': 'Choose the course you teach:',
  'Përfundo regjistrimin →': 'Complete setup →',
  '← Kthehu te vitet': '← Back to years',
  'Dokument i mbrojtur nga shkarkimi': 'Download-protected document',
  'Psikologji': 'Psychology',
  'Studio mendjen dhe sjelljen njerëzore': 'Study the human mind and behaviour',
  'Shkenca Kompjuterike': 'Computer Science',
  'Programim dhe inteligjencë artificiale': 'Programming and artificial intelligence',
  'Mjekësi': 'Medicine',
  'Anatomi, shëndet dhe mjekësi klinike': 'Anatomy, health and clinical medicine',
  'Viti i Parë': 'First year',
  'Viti i Dytë': 'Second year',
  'Viti i Tretë': 'Third year',
  'Viti i Katërt': 'Fourth year',
  'Viti i Pestë': 'Fifth year',
  'Viti i Gjashtë': 'Sixth year',
  'lëndë në katalog ·': 'courses in catalogue ·',

  'Kreu': 'Home',
  'Orari': 'Schedule',
  'Lëndët': 'Courses',
  'Provimet': 'Exams',
  'Dosjet': 'Files',
  'Fokusi': 'Focus',
  'Profili': 'Profile',
  'Navigimi': 'Navigation',
  'Navigimi kryesor': 'Main navigation',
  'Më shumë': 'More',
  'Hap menunë me opsione të tjera': 'Open the menu with more options',
  'Mbyll menunë': 'Close menu',
  'Hap menunë e lëndës': 'Open course menu',
  'Kërko lëndë, kapitull ose koncept...': 'Search for a course, chapter or concept...',
  'Kërko lëndë, kapitull ose koncept': 'Search for a course, chapter or concept',
  'Mbyll kërkimin': 'Close search',
  'Rikujtimet': 'Reminders',
  'Cilësimet dhe profili': 'Settings and profile',
  'Hap profilin dhe cilësimet': 'Open profile and settings',
  'Aktivizo pamjen e çelët': 'Switch to light mode',
  'Aktivizo pamjen e errët': 'Switch to dark mode',
  'Dil nga llogaria': 'Sign out',
  'Qasje e kufizuar': 'Restricted access',
  'Qasje e plotë': 'Full access',
  'Si profesor, ke qasje vetëm në lëndën që ligjëron.': 'As a professor, you can access only the course you teach.',
  'Lënda ime': 'My course',
  'Lëndët e vitit': 'Courses for this year',
  'Progresi': 'Progress',

  'Pamja e mëparshme': 'Previous view',
  'Provo pamjen e re': 'Try the new view',
  'Orari i sotëm': "Today's schedule",
  'Sot në fakultet': 'At university today',
  'Nesër në fakultet': 'At university tomorrow',
  'Nesër nuk ke orë në fakultet.': 'You have no classes at university tomorrow.',
  'Ligjëratat dhe ushtrimet e sotme nga orari javor.': "Today's lectures and exercises from the weekly schedule.",
  'Nuk ke ligjërata ose ushtrime të planifikuara për sot.': 'You have no lectures or exercises planned for today.',
  'Nuk ke ligjërata ose ushtrime në orar sot.': 'You have no lectures or exercises on the schedule today.',
  'Aktivitetet e sotme': "Today's activities",
  'Nuk ke aktivitete të planifikuara për sot.': 'You have no activities planned for today.',
  'Të gjitha aktivitetet janë përfunduar.': 'All activities are completed.',
  'Shto detyrë': 'Add task',
  'Zgjidh aktivitetin dhe kohëzgjatjen.': 'Choose the activity and duration.',
  'Më pak': 'Less',
  'Pa detyrë · 25 min': 'No task · 25 min',
  'Sipas orës': 'Based on time',
  'Datë · prioritet · lëndë · përsëritje': 'Date · priority · course · repeat',
  'Çfarë duhet të bësh?': 'What do you need to do?',
  'Opsionet e detyrës': 'Task options',
  'Lënda': 'Course',
  'Etiketa': 'Label',
  'E përgjithshme': 'General',
  '👤 Personale · Pa lëndë': 'Personal · no course',
  'Kohëzgjatja': 'Duration',
  'Mbyll': 'Close',
  'Të gjitha': 'All',
  'Papërfunduara': 'Open',
  'Të kryera': 'Completed',
  'Renditje e zgjuar': 'Smart sorting',
  'Sipas orës': 'By time',
  'Sipas prioritetit': 'By priority',
  'Filtro aktivitetet': 'Filter activities',
  'Rendit aktivitetet': 'Sort activities',
  'Shfaqja': 'View',
  'Shfaqja e detyrave': 'Task view',
  'Të dhënat e njohura automatikisht': 'Automatically recognized details',
  'Detyrat': 'Tasks',
  'Renditja': 'Sorting',
  'E zgjuar': 'Smart',
  'Data / Fillimi': 'Date / Start',
  'Ditëve të punës': 'On weekdays',
  'Çdo javë': 'Every week',
  'Një herë': 'One time',
  'Shtyje për nesër': 'Postpone until tomorrow',
  'Hap veprimet e detyrës': 'Open task actions',
  'Redakto': 'Edit',
  'Largo': 'Remove',
  'Nuk ka detyra në këtë filtër': 'There are no tasks in this filter',
  'Ndrysho filtrin për t’i parë aktivitetet e tjera.': 'Change the filter to see the other activities.',
  'Nuk ka detyra për sot': 'There are no tasks for today',
  'Të gjitha u kryen': 'All done',
  'Puna e sotme është përfunduar. Detyrat gjenden te “Të kryera”.': 'Today’s work is complete. Tasks are available under “Completed”.',
  'Anulo': 'Cancel',
  'Ruaj ndryshimet': 'Save changes',
  'Shto detyrën': 'Add task',
  'Aktiviteti': 'Activity',
  'p.sh. Lexo 10 faqe': 'e.g. Read 10 pages',
  'Ora': 'Time',
  'Minuta': 'Minutes',
  'Përsëritja': 'Repeat',
  'Vetëm sot': 'Today only',
  'Çdo ditë': 'Every day',
  'Disa herë në javë': 'Several times a week',
  'Herë në javë': 'Times per week',
  'Ruaje aktivitetin': 'Save activity',
  'Hiqe': 'Remove',
  'Ende nuk ke aktivitet për sot.': 'You do not have an activity for today yet.',
  'Afatet e afërta': 'Upcoming deadlines',
  'Nuk ka afate të afërta.': 'There are no upcoming deadlines.',
  'Lëndët e regjistruara': 'Enrolled courses',
  'Regjistrimi i semestrit': 'Semester enrolment',
  'Menaxho regjistrimin': 'Manage enrolment',
  'Përshtat regjistrimin': 'Update enrolment',
  'Zgjidhi lëndët sipas konfirmimit të regjistrimit nga fakulteti.': 'Choose the courses confirmed in your university enrolment.',
  'Anulo': 'Cancel',
  'Ruaje regjistrimin': 'Save enrolment',
  'E regjistruar': 'Enrolled',
  'Ligjëruesi': 'Lecturer',
  'Nuk ka lëndë të regjistruara': 'No enrolled courses',
  'Hape menaxhimin e regjistrimit dhe zgjidh lëndët e semestrit.': 'Open enrolment management and choose your semester courses.',
  'Zgjidh lëndët': 'Choose courses',

  'Analiza e orarit': 'Schedule report',
  'Pjesëmarrja': 'Attendance',
  'Pjesëmarrja akademike': 'Academic attendance',
  'Hap raportin →': 'Open report →',
  'Statistikat llogariten nga sesionet e lëndëve të regjistruara.': 'Statistics are calculated from sessions in enrolled courses.',
  'Mbyll statistikat': 'Close report',
  'Kalendari i semestrit': 'Semester calendar',
  'Përshtati datat sipas kalendarit zyrtar të fakultetit.': 'Set the dates according to the official university calendar.',
  'Fillimi': 'Start',
  'Përfundimi': 'End',
  'Sipas lëndëve': 'By course',
  'Lëndët me më shumë mungesa shfaqen të parat.': 'Courses with the most absences appear first.',
  'Nuk ka ende sesione për këtë periudhë.': 'There are no sessions for this period yet.',
  'Java akademike': 'Academic week',
  'Ditët, lëndët dhe orët e kësaj jave.': 'Days, courses and times for this week.',
  'Shto ligjëratë ose ushtrim në orar': 'Add a lecture or exercise to the schedule',
  'Shto orar': 'Add session',
  'Ligjëratë · Ushtrim': 'Lecture · Exercise',
  'Raporti i pjesëmarrjes: sot, java, muaji dhe semestri': 'Attendance report: today, week, month and semester',
  'Hap raportin e pjesëmarrjes për sot, javën, muajin ose semestrin': 'Open the attendance report for today, the week, month or semester',
  'Raporti': 'Report',
  'Sot · Javë · Muaj': 'Today · Week · Month',
  'Java e mbyllur · Vetëm lexim': 'Closed week · Read only',
  'Modaliteti i testimit': 'Test mode',
  'Krahaso Orarin pa pritur kohën reale': 'Compare schedule states without waiting for real time',
  'Zgjidh pamjen që dëshiron ta kontrollosh.': 'Choose the view you want to check.',
  'Java aktive': 'Active week',
  'Java e mbyllur': 'Closed week',
  'Kontroll para importimit': 'Pre-import review',
  'Orari zyrtar u lexua': 'Official schedule loaded',
  'Mbyll krahasimin': 'Close comparison',
  'Zgjidh grupimin:': 'Choose group:',
  'PARA': 'BEFORE',
  'PAS': 'AFTER',
  'Sesione në orarin aktual. Asgjë nuk është ndryshuar.': 'Sessions in the current schedule. Nothing has changed.',
  'U lexuan': 'Detected',
  'U njohën': 'Matched',
  'Për kontroll': 'Needs review',
  'Ajo që programi ka kuptuar': 'What the app understood',
  'Lënda u njoh': 'Course matched',
  'Kërkon kontroll': 'Needs review',
  'Në dokument:': 'In the document:',
  'Pa sallë': 'No room',
  'Lëndët që nuk njihen nuk importohen. Dublikatat nuk shtohen përsëri.': 'Unmatched courses are not imported. Duplicates are not added again.',
  'Apliko': 'Apply',
  'Orar nga publikimi zyrtar': 'Schedule from an official publication',
  'Ngarko Excel-in e publikuar; fillimisht shfaqet krahasimi PARA/PAS.': 'Upload the published Excel file; a BEFORE/AFTER review appears first.',
  'Zgjidh Excel-in zyrtar të orarit': 'Choose the official schedule Excel file',
  'Ngarko Excel': 'Upload Excel',
  'Testo Psikologji': 'Test Psychology',
  'Vetëm të dhënat e nevojshme për orientim të shpejtë.': 'Only the details needed for quick orientation.',
  'Mbyll formularin': 'Close form',
  'Lënda': 'Course',
  'Zgjidh lëndën': 'Choose a course',
  'Lloji': 'Type',
  'Ligjëratë': 'Lecture',
  'Ushtrime': 'Exercises',
  'Dita': 'Day',
  'Salla': 'Room',
  'Fillon': 'Starts',
  'Përfundon': 'Ends',
  'Emri dhe titulli': 'Name and title',
  'Tema e programit mësimor': 'Curriculum topic',
  'Pa temë të lidhur': 'No linked topic',
  'Njofto më herët': 'Notify me in advance',
  'Pa njoftim': 'No notification',
  '10 minuta': '10 minutes',
  '15 minuta': '15 minutes',
  '30 minuta': '30 minutes',
  '1 orë': '1 hour',
  'Ruaje sesionin': 'Save session',
  'Java e kaluar': 'Previous week',
  'Kjo javë': 'This week',
  'Java e ardhshme': 'Next week',
  'Sot nuk ke fakultet': 'You have no university sessions today',
  'Orari akademik vazhdon nga e hëna deri të premten.': 'The academic schedule runs from Monday to Friday.',
  'Përmbledhja e javës': 'Weekly summary',
  'Java akademike ka përfunduar': 'The academic week has ended',
  'Të dhënat janë mbyllur dhe nuk mund të ndryshohen.': 'The data is closed and cannot be changed.',
  'Mungesat e javës': 'Weekly absences',
  'Të ndara sipas llojit të sesionit.': 'Separated by session type.',
  'Nuk ka mungesa në këtë kategori.': 'There are no absences in this category.',
  'Sot': 'Today',
  'E planifikuar': 'Scheduled',
  '✓ Mora pjesë': '✓ Attended',
  '× Mungova': '× Absent',
  'Nuk ka ligjërata ose ushtrime këtë ditë.': 'There are no lectures or exercises on this day.',

  '← Kthehu te lënda': '← Back to course',
  'Redakto të dhënat': 'Edit details',
  'Tema e lidhur nga programi mësimor': 'Topic linked from the curriculum',
  'Materiali bazë': 'Core material',
  'Kuptoje temën →': 'Understand the topic →',
  'Nga profesori': 'From the professor',
  'Materiali i këtij sesioni': 'Material for this session',
  'Lexoje para ose pas ligjëratës; shënimet e tua mbeten të ndara.': 'Read it before or after the lecture; your notes remain separate.',
  'Tema u zhvillua': 'Topic covered',
  'Udhëzimi:': 'Instructions:',
  'PDF-ja nuk gjendet më në këtë pajisje.': 'The PDF is no longer available on this device.',
  'Shënimet e ligjëratës': 'Lecture notes',
  'Shkruaj lirshëm; çdo ndryshim ruhet në këtë pajisje.': 'Write freely; every change is saved on this device.',
  'Konceptet kryesore, shembujt e profesorit, pyetjet që mbetën...': 'Key concepts, professor examples, remaining questions...',
  'Përmbledhja për përsëritje': 'Review summary',
  'Përpunoje para se ta kalosh në materialin e provimit.': 'Review it before adding it to the exam material.',
  'Krijo përmbledhjen': 'Create summary',
  'Pikat kryesore do të shfaqen këtu dhe mund t’i redaktosh...': 'Key points will appear here and you can edit them...',
  'Tema u mbulua në ligjëratë': 'Topic covered in the lecture',
  'Kjo tregon çfarë është shpjeguar; nuk do të thotë ende se e ke zotëruar.': 'This shows what was explained; it does not yet mean you have mastered it.',
  'Përfshije në materialin e provimit': 'Include in exam material',
  'Hapi pas ligjëratës': 'After the lecture',
  'Krijo paketën e përsëritjes': 'Create review pack',
  'Krijo kartelat dhe pyetjet': 'Create cards and questions',
  'Përsëritje aktive': 'Active recall',
  'Paketa e kësaj ligjërate': 'Review pack for this lecture',
  'Zotërimi': 'Mastery',
  'Rikrijo': 'Recreate',
  'Kartelat': 'Cards',
  'Pyetjet': 'Questions',
  'Nuk ka elemente në këtë pjesë.': 'There are no items in this section.',
  'Përsëri': 'Again',
  'E dija': 'I knew it',
  'Përfundo përsëritjen': 'Finish review',
  'Sesioni nuk u gjet.': 'Session not found.',
  'Kthehu te Lëndët': 'Back to Courses',

  'Organizimi personal': 'Personal organisation',
  'Plani dhe provimet': 'Plan and exams',
  '7 ditët e ardhshme': 'Next 7 days',
  'Plotëso javën': 'Complete the week',
  'Rigjenero planin': 'Regenerate plan',
  '+ Krijo plan për këtë ditë': '+ Create a plan for this day',
  'Progresi sipas semestrit': 'Progress by semester',
  'Pamje e qartë e ritmit të vitit akademik': 'A clear view of your academic-year pace',
  'Shto afat ose rikujtim': 'Add a deadline or reminder',
  'Për provime, detyra ose përsëritje': 'For exams, assignments or review',
  'Titulli i afatit': 'Deadline title',
  'Detyrë / afat': 'Assignment / deadline',
  'Përsëritje': 'Review',
  'Ruaj rikujtimin': 'Save reminder',
  'Afatet': 'Deadlines',
  'Fshi afatin': 'Delete deadline',
  'Nuk ke afate të regjistruara.': 'You have no saved deadlines.',
  'Provimi i ardhshëm': 'Next exam',
  'Përsëritje për sot': "Today's review",
  'Nga ligjëratat dhe kuizet': 'From lectures and quizzes',
  'Plani i javës': 'Weekly plan',
  'Sesione të përfunduara': 'Completed sessions',
  'Provimet e planifikuara': 'Scheduled exams',
  'Gatishmëria bazohet në temat që ke përsëritur': 'Readiness is based on the topics you reviewed',
  '+ Shto provim': '+ Add exam',
  'Fillo testin provues': 'Start practice test',
  'Temat për përsëritje': 'Topics to review',
  'Nuk ke provime të planifikuara': 'You have no scheduled exams',
  'Shto datën dhe lëndën për të krijuar planin e përgatitjes.': 'Add the date and course to create a preparation plan.',
  'Shto provimin e parë': 'Add your first exam',
  'Nga ligjëratat': 'From lectures',
  'Paketat që duhen përsëritur sot': 'Review packs due today',
  'Fletorja e gabimeve': 'Mistake notebook',
  'Përsëritje e shpërndarë automatikisht': 'Automatic spaced review',
  'Përgjigjja:': 'Answer:',
  'E përsërita': 'Reviewed',
  'Asnjë gabim për përsëritje': 'No mistakes to review',
  'Përgjigjet e gabuara në kuize do të shfaqen këtu.': 'Incorrect quiz answers will appear here.',
  'Arritjet': 'Achievements',
  'Përparimi yt, hap pas hapi': 'Your progress, step by step',

  'Tema nuk u gjet.': 'Topic not found.',
  'Kthehu në kryefaqe': 'Return to home',
  '← Kthehu te programi mësimor': '← Back to curriculum',
  'Mënyra e shpjegimit': 'Explanation format',
  'Me fjalë më të thjeshta': 'In simpler words',
  'Nga programi mësimor dhe materiali i lëndës': 'From the curriculum and course material',
  'Kontrollo kuptimin': 'Check understanding',
  'Shiko skemën vizuale': 'View visual map',
  'Harta e konceptit': 'Concept map',
  'Pikat kryesore të renditura për rikujtim të shpejtë': 'Key points arranged for quick recall',
  'Burimi: materiali i lëndës': 'Source: course material',
  'Provoje pa ekran:': 'Try it without the screen:',
  'Fshi videon': 'Delete video',
  'Kjo platformë nuk lejon shfaqje të drejtpërdrejtë këtu.': 'This platform does not allow direct playback here.',
  'Ende nuk ka video për këtë temë': 'There is no video for this topic yet',
  'Shto një lidhje nga burimi që e shpjegon më qartë.': 'Add a link to a source that explains it more clearly.',
  'Video të tjera': 'Other videos',
  'Shto video': 'Add video',
  'Video mësimore': 'Learning videos',
  'Shpjegimet me video të lidhura me lëndët dhe temat e tua.': 'Video explanations linked to your courses and topics.',
  'Shpjegime me video sipas lëndës dhe temës.': 'Video explanations organised by course and topic.',
  'Shpjegime sipas lëndës dhe temës, të organizuara për scroll.': 'Explanations by course and topic, organised for scrolling.',
  '← Kreu': '← Home',
  'Shto video te një temë': 'Add a video to a topic',
  'Titulli i videos (opsional)': 'Video title (optional)',
  'Lidhja nga YouTube, Vimeo ose Google Drive': 'Link from YouTube, Vimeo, or Google Drive',
  'Ende nuk ka video mësimore': 'There are no learning videos yet',
  'Shto videon e parë dhe lidhe me temën përkatëse.': 'Add the first video and link it to the relevant topic.',
  'Shiko videot me scroll': 'Browse videos',
  'Rrëshqit lart ose poshtë për videon tjetër': 'Swipe up or down for the next video',
  'Hape temën': 'Open topic',
  'Lidhja e videos': 'Video link',
  'Ruaje videon': 'Save video',
  'Videoja nuk nis automatikisht.': 'The video does not start automatically.',
  'Çfarë mbeti e paqartë?': 'What remains unclear?',
  'Shënimi ruhet vetëm te kjo temë.': 'The note is saved only for this topic.',

  'Kthehu te provimet': 'Back to exams',
  '← Kthehu te provimet': '← Back to exams',
  'Modalitet pa mbingarkesë': 'Low-clutter mode',
  'Vetëm 3 prioritete': 'Only 3 priorities',
  'Plani yt final është gati': 'Your final plan is ready',
  'Koha totale': 'Total time',
  'Gabime aktive': 'Active mistakes',
  'Tri blloqet e fokusit': 'Three focus blocks',
  'Përdor programin dhe shënimet e lëndës': 'Use the course curriculum and notes',
  'Kuptoje temën': 'Understand the topic',
  'Fillo 25 min fokus': 'Start 25 min focus',
  'Hap programin mësimor': 'Open curriculum',
  'Pas tri blloqeve': 'After three blocks',
  'Shiko analizën': 'View analysis',
  'Rregulli final': 'Final rule',
  'Nuk ka ende rezultate për analizë.': 'There are no results to analyse yet.',
  'Bazuar në testet e tua': 'Based on your tests',
  'Plani para provimit': 'Pre-exam plan',
  'Test i ri provues': 'New practice test',
  'Mesatarja': 'Average',
  'Rezultati më i mirë': 'Best score',
  'Teste të përfunduara': 'Completed tests',
  'Ndryshimi i fundit': 'Latest change',
  'Trendi i rezultateve': 'Score trend',
  'Temat që kërkojnë punë': 'Topics that need work',
  'Veprimi i ardhshëm': 'Next action',
  'Fillo testin': 'Start test',
  'Gabimet që përsëriten': 'Repeated mistakes',
  'Temat më të forta': 'Strongest topics',
  'Testi provues u përfundua': 'Practice test completed',
  'Të sakta': 'Correct',
  'Rezultati u ruajt, temat u analizuan dhe përgjigjet e gabuara u shtuan te përsëritja.': 'The result was saved, topics were analysed and incorrect answers were added to review.',
  'Provo përsëri': 'Try again',
  'Kthehu te lënda': 'Back to course',
  '← Dil nga testi': '← Leave test',
  'Pa kohëmatës': 'No timer',
  'Test provues': 'Practice test',
  'Përgjigju me fjalët e tua': 'Answer in your own words',
  'Shfaq përgjigjen orientuese': 'Show suggested answer',
  'Përgjigjja orientuese': 'Suggested answer',
  'Duhet përsëritur': 'Needs review',
  '← Para': '← Previous',
  'Tjetra →': 'Next →',
  'Përfundo testin': 'Finish test',
  'Përgjigju para se të vazhdosh.': 'Answer before continuing.',
  'Testi nuk u gjet.': 'Test not found.',
  'Provimi përfundimtar': 'Final exam',
  'Dorëzo provimin': 'Submit exam',

  'Dosjet studimore': 'Study cases',
  'Nuk ka raste të disponueshme.': 'No cases are available.',
  'Zgjidh një dosje': 'Choose a case file',
  'Zgjidh një rast nga lista për të filluar analizën.': 'Choose a case from the list to begin the analysis.',
  'Rast studimor': 'Case study',
  'Shtuar nga prof.': 'Added by Prof.',
  'Skenari': 'Scenario',
  'Cila është përgjigjja më e saktë?': 'Which answer is the most accurate?',
  '✓ Saktë': '✓ Correct',
  '✗ Gabim': '✗ Incorrect',
  'Konfirmo përgjigjen': 'Confirm answer',
  'Nuk është caktuar lënda': 'No course assigned',
  'Kthehu te hyrja': 'Back to sign-in',
  'Hap lëndën': 'Open course',
  'Publiko javën': 'Publish week',
  '+ Program mësimor': '+ Curriculum',
  '+ Rast studimor': '+ Case study',
  '+ Ngarko PDF': '+ Upload PDF',
  'Redakto përshkrimin': 'Edit description',
  'Rekordi yt:': 'Your record:',
  'Fillo betejën': 'Start challenge',
  'Rekord i ri!': 'New record!',
  'Kthehu': 'Back',

  'Profili im': 'My profile',
  'Menaxho fotografinë dhe të dhënat e tua personale.': 'Manage your photo and personal details.',
  'Profili aktiv': 'Active profile',
  'Emri': 'First name',
  'Mbiemri': 'Last name',
  'Ruaj ndryshimet': 'Save changes',
  'Llogaria': 'Account',
  'Viti i studimeve': 'Year of study',
  'Modaliteti i aplikacionit': 'App mode',
  'Provoje si:': 'Preview as:',
  'Veprime': 'Actions',
  'Pamja': 'Appearance',
  'Modaliteti i errët': 'Dark mode',
  'Ndrysho ngjyrën e sfondit': 'Change the background colours',
  'Të dhënat dhe kopja rezervë': 'Data and backup',
  'Eksportimi, importimi dhe fshirja e progresit': 'Export, import and delete progress',
  'Eksporto kopjen': 'Export backup',
  'Importo kopjen': 'Import backup',
  'Fshi progresin': 'Delete progress',

  'Lidhur me orarin javor': 'Linked to the weekly schedule',
  'Orari i kësaj lënde': 'Course schedule',
  'Sesioni hapet nga këtu për materiale, shënime dhe përmbledhje.': 'Open a session here for materials, notes and summaries.',
  'Hap sesionin →': 'Open session →',
  'Kjo lëndë nuk është ende në orar': 'This course is not yet on the schedule',
  'Pasi të vendoset në orar, sesionet do të shfaqen automatikisht këtu.': 'Once scheduled, sessions will appear here automatically.',
  'Rreth lëndës': 'About the course',
  'Çfarë do të studiosh': 'What you will study',
  'Rruga e rekomanduar': 'Recommended path',
  'Kontrollo programin mësimor': 'Review curriculum',
  'Lexo ligjëratat': 'Read lectures',
  'Përsërit me kartela mësimore': 'Review with study cards',
  'Kontrollo njohuritë': 'Check your knowledge',
  'Përfundo kuizin e lëndës': 'Complete the course quiz',
  'Veprimet e studimit': 'Study actions',
  'Shiko analizën e testeve': 'View test analysis',
  'Vendos një afat': 'Set a deadline',
  'Hap shënimet e mia': 'Open my notes',
  'Statusi': 'Status',
  'Programi javor i lëndës': 'Weekly course curriculum',
  'Kontrollo dhe redakto': 'Review and edit',
  'Javë': 'Week',
  'Të përsëritura': 'Repeated',
  'E zhvilluar': 'Covered',
  'Kuptoje': 'Understand',
  'Programi mësimor është bosh': 'The curriculum is empty',
  'Ngarko dokumentin ose krijo listën manualisht.': 'Upload the document or create the list manually.',
  'Krijo manualisht': 'Create manually',
  'Tema': 'Topic',
  'Shëno lëndën si të përfunduar': 'Mark course as completed',
  'Kapitulli': 'Chapter',
  'Kopjo përmbajtjen': 'Copy content',
  'Përmbledhje:': 'Summary:',
  'Përfundo kapitullin →': 'Finish chapter →',
  'Provo përsëri ↺': 'Try again ↺',
  'Përsërit me kartela': 'Review with cards',
  'Pikët:': 'Score:',
  'Shënimet për': 'Notes for',
  'U ruajt ✓': 'Saved ✓',
  'Ruaj': 'Save',
  'Shkruaji shënimet e tua këtu...': 'Write your notes here...',
  'Asnjë lëndë e zgjedhur': 'No course selected',
  'Zgjidh një lëndë nga faqja kryesore për të parë materialet.': 'Choose a course from the home page to view its materials.',
  'Shko te Kreu': 'Go to Home',
  '← Kthehu': '← Back',
  'Printo / Ruaj PDF': 'Print / Save PDF',
  'Shkarko PNG': 'Download PNG',

  'Ekran i plotë': 'Full screen',
  'Aktivizo ekranin e plotë': 'Enter full screen',
  'Rivendos': 'Reset',
  'Kalo pushimin →': 'Skip break →',
  'Përgatit sesionin': 'Prepare session',
  'Tri zgjedhje të shpejta, pastaj fillo.': 'Make three quick choices, then start.',
  'Opsionale': 'Optional',
  'Detyrë nga plani i sotëm': "Task from today's plan",
  'Objektivi, p.sh. Kapitulli 3': 'Goal, e.g. Chapter 3',
  'Minuta sot': 'Minutes today',
  'Këtë javë': 'This week',
  'Sesione sot': 'Sessions today',
  'Krahasimi i pamjes së aplikacionit': 'App view comparison',
  'PARA': 'BEFORE',
  'PAS · Premium': 'AFTER · Premium',

  'Profesor → Student': 'Professor → Student',
  'Publiko materialin e javës': 'Publish weekly material',
  'Mbyll formularin e publikimit': 'Close publishing form',
  'Sesioni': 'Session',
  'Data e zhvillimit': 'Session date',
  'Materiali': 'Material',
  'Shkruaj material të ri': 'Write new material',
  'Udhëzim për studentin': 'Instructions for the student',
  'Përmbajtja': 'Content',
  'Shënoje temën si të zhvilluar': 'Mark topic as covered',
  'Publikimet e fundit': 'Recent publications',
  'Publiko te studentët': 'Publish to students',
  'Kontrolli para ruajtjes': 'Review before saving',
  'Mbyll programin mësimor': 'Close curriculum',
  'Burimi': 'Source',
  'Statusi pas ruajtjes': 'Status after saving',
  'Java': 'Week',
  'Titulli i temës': 'Topic title',
  'Lëviz lart': 'Move up',
  'Lëviz poshtë': 'Move down',
  'Fshi temën': 'Delete topic',
  'Sqarim i shkurtër': 'Short explanation',
  '(opsional)': '(optional)',
  'Çfarë përfshin kjo temë?': 'What does this topic cover?',
  '+ Shto temë': '+ Add topic',
  'Dëshiron ta heqësh aktivitetin?': 'Do you want to remove this activity?',
  'Rishiko dhe redakto tekstin nga PDF-ja': 'Review and edit text from the PDF',
  'Titulli i ligjëratës': 'Lecture title',
  'Përmbajtja (Markdown)': 'Content (Markdown)',
  'Ruaj ligjëratën': 'Save lecture',
  'Mbyll': 'Close',
  'Fshi': 'Delete',
  'Hap →': 'Open →',
  '2 mjete': '2 tools',
  'Hap ↓': 'Open ↓',
  'Mbyll ↑': 'Close ↑',
  'Provim': 'Exam',
  'Gatishmëria': 'Readiness',
  'Hap planin para provimit': 'Open pre-exam plan',
  'Rikujtime': 'Reminders',
  'Titulli': 'Title',
  'Data': 'Date',
  'Dekani': 'Dean',
  'Drejtimi': 'Field of study',
  'Progresi —': 'Progress —',
  '✓ Shënuar si e zhvilluar nga': '✓ Marked as covered by',
  'Lidhe temën te “Redakto të dhënat” që shënimet të organizohen për provim.': 'Link the topic under “Edit details” so the notes are organised for the exam.',
  'Përmbledhja ruhet në grupin e materialeve që do të përdorim në hapin e provimit.': 'The summary is saved with the materials used for exam preparation.',
  'Nga përmbledhja krijohen kartela dhe pyetje të shkurtra. Kontrolloji vetë; qëllimi është rikujtimi aktiv, jo vetëm rileximi.': 'The summary creates cards and short questions. Review them yourself; the goal is active recall, not only rereading.',
  'Kliko për': 'Click to show the',
  'pyetjen': 'question',
  'përgjigjen': 'answer',
  'Pasi t’i vlerësosh të gjitha, caktohet automatikisht përsëritja e ardhshme.': 'After rating every item, the next review is scheduled automatically.',
  'Herën e fundit:': 'Last reviewed:',
  'Plan javor i thjeshtë, me prioritet provimet më të afërta': 'A simple weekly plan prioritising the nearest exams',
  'Rikupero': 'Recover',
  'Testi i fundit:': 'Latest test:',
  'Rikthehet më': 'Returns on',
  'Kuptoje:': 'Understand:',
  'Zgjidh vetëm mënyrën që të ndihmon tani.': 'Choose only the format that helps you now.',
  'Shto përshkrimin në programin mësimor →': 'Add a description to the curriculum →',
  'Shtuar nga': 'Added by',
  'Hape videon në': 'Open video on',
  'YouTube, Vimeo, Google Drive ose platformë tjetër': 'YouTube, Vimeo, Google Drive or another platform',
  'P.sh. Në 04:32 nuk e kuptova dallimin...': 'E.g. At 04:32 I did not understand the difference...',
  'Ky provim nuk është më në listën e afateve.': 'This exam is no longer in the deadlines list.',
  'Para provimit ·': 'Before the exam ·',
  'Renditja ndryshon sipas testeve, gabimeve dhe progresit tënd': 'The order changes based on your tests, mistakes and progress',
  'Shto programin mësimor të lëndës që plani të ndërtohet sipas temave.': 'Add the course curriculum so the plan can be built around its topics.',
  'Bëj një test të shkurtër vetëm për kontroll. Nëse rezultati bie, mos shto material të ri—kthehu te një gabim kryesor.': 'Take a short test only as a check. If the score drops, do not add new material—return to one key mistake.',
  'Shiko analizën ·': 'View analysis ·',
  'Ndalo pas këtyre tri prioriteteve. Qëllimi është rikujtimi i qartë, jo mbushja e natës me material.': 'Stop after these three priorities. The goal is clear recall, not filling the night with material.',
  'Bëj pushim ndërmjet blloqeve dhe përgatit gjërat e provimit para gjumit.': 'Take a break between blocks and prepare your exam materials before sleep.',
  'Analiza ·': 'Analysis ·',
  'Rezultatet tregojnë ku duhet të përqendrohet përsëritja e ardhshme.': 'The results show where your next review should focus.',
  'Deri në gjashtë testet e fundit': 'Up to the latest six tests',
  'Aktualisht': 'Currently',
  'Tema me më pak se 70% përgjigje të sakta': 'Topics with less than 70% correct answers',
  'Përsërite →': 'Review →',
  'Saktësia': 'Accuracy',
  'Nuk ka tema nën 70%. Vazhdo me një test tjetër për ta konfirmuar.': 'There are no topics below 70%. Take another test to confirm it.',
  'Fillo me temën më të dobët, pastaj bëj një test tjetër për të matur ndryshimin.': 'Start with the weakest topic, then take another test to measure the change.',
  'Përsërit:': 'Review:',
  'Rezultatet janë të qëndrueshme. Provo një test tjetër me pyetje të reja.': 'Results are stable. Try another test with new questions.',
  'Hap programin e lëndës': 'Open course curriculum',
  'Pyetje të gabuara së paku dy herë': 'Questions answered incorrectly at least twice',
  'Ende nuk ka gabime që janë përsëritur në teste të ndryshme.': 'There are no mistakes repeated across different tests yet.',
  'Tema me së paku 80% saktësi': 'Topics with at least 80% accuracy',
  'Duhet më shumë evidencë nga testet e ardhshme.': 'More evidence is needed from future tests.',
  'Analiza bazohet në përgjigjet me alternativa dhe në vetëvlerësimin tënd për pyetjet e hapura; nuk është notë zyrtare.': 'The analysis is based on multiple-choice answers and your self-assessment of open questions; it is not an official grade.',
  'Pa kohëmatës ·': 'No timer ·',
  'Burimi:': 'Source:',
  'Shkruaj çfarë mban mend para se të shohësh përgjigjen...': 'Write what you remember before viewing the answer...',
  'Provimi përfundimtar —': 'Final exam —',
  'Përgjigju saktë në së paku 6 nga 10 pyetje (60%) për të kaluar.': 'Answer at least 6 of 10 questions correctly (60%) to pass.',
  'Pyetja': 'Question',
  'Kthehu te lëndët': 'Back to courses',
  'Dil dhe hyr përsëri si profesor për ta zgjedhur lëndën që ligjëron.': 'Sign out and return as a professor to choose the course you teach.',
  '+ Rast studimor': '+ Case study',
  'Në këtë prototip publikimet ndahen ndërmjet roleve vetëm në të njëjtën pajisje. Sinkronizimi real profesor–student kërkon shërbim qendror.': 'In this prototype, publications are shared between roles only on the same device. Real professor–student synchronisation requires a central service.',
  'Rekordi yt:': 'Your record:',
  'Fillo sfidën': 'Start challenge',
  'Përfundo lëndët dhe kalo provimin për të zhbllokuar vitet e ardhshme.': 'Complete the courses and pass the exam to unlock later years.',
  'Pastro progresin, orarin, programet mësimore, shënimet dhe rikujtimet': 'Clear progress, schedule, curricula, notes and reminders',
  'Ky është orientimi kryesor për ligjëratat, shënimet dhe përgatitjen e provimit. Redaktimi i tij nuk ndryshon tekstin e kapitujve.': 'This is the main guide for lectures, notes and exam preparation. Editing it does not change chapter text.',
  'Kontrollo dhe redakto': 'Review and edit',
  'Dokumenti lexohet për të propozuar temat; studenti duhet t’i kontrollojë para ruajtjes.': 'The document is read to suggest topics; the student must review them before saving.',
  '✓ Shëno lëndën si të përfunduar': '✓ Mark course as completed',
  'Ke përfunduar të gjitha': 'You have completed all',
  'Provo përsëri ↺': 'Try again ↺',
  'Përsërit me kartela 📇': 'Review with cards 📇',
  '🖨️ Printo / Ruaj PDF': '🖨️ Print / Save PDF',
  '⬇️ Shkarko PNG': '⬇️ Download PNG',
  'Kjo certifikatë i jepet': 'This certificate is awarded to',
  'Për përfundimin me sukses të të gjitha kërkesave akademike, përfshirë provimet përfundimtare, dhe demonstrimin e ekselencës në fushën e': 'For successfully completing all academic requirements, including final examinations, and demonstrating excellence in the field of',
  'Çfarë duhet të lexojë ose të përgatisë studenti?': 'What should the student read or prepare?',
  'PDF-ja e zgjedhur do të shfaqet brenda sesionit të studentit.': 'The selected PDF will appear inside the student session.',
  'Përmbledhja, konceptet ose materiali në Markdown...': 'Summary, concepts or material in Markdown...',
  'Ky është status i profesorit dhe nuk e shënon automatikisht studentin si të përgatitur.': 'This is a professor status and does not automatically mark the student as prepared.',
  'Programi mësimor ·': 'Curriculum ·',
  'Rregullo javën, titullin dhe përshkrimin. Ndryshimet e tua bëhen baza për orarin dhe provimin.': 'Adjust the week, title and description. Your changes become the basis for the schedule and exam.',
  'Dokumenti nuk ka strukturë të qartë javore. Kontrollo me kujdes temat dhe hiqi rreshtat që nuk i përkasin programit mësimor.': 'The document has no clear weekly structure. Review the topics carefully and remove rows that do not belong to the curriculum.',
  'Ruajtja e riorganizon listën e temave në orar, por nuk fshin shënimet e ligjëratave.': 'Saving reorganises the topic list in the schedule but does not delete lecture notes.',
  'Titulli i ligjëratës': 'Lecture title',
  "Teksti është nxjerrë automatikisht. Fshi pjesët e panevojshme dhe rregullo formatimin para se ta ruash. Përdor '### ' për tituj.": "The text was extracted automatically. Remove unnecessary sections and adjust the formatting before saving. Use '### ' for headings."
  ,
  'Kjo degë është në zhvillim e sipër. Të lutem provo "Psikologji" për momentin.': 'This field is still being developed. Please choose “Psychology” for now.',
  'Leximi me zë u ndalua': 'Read-aloud stopped',
  'Po dëgjon ligjëratën me zë...': 'Reading the lecture aloud...',
  'Shfletuesi nuk e mbështet leximin me zë': 'This browser does not support read-aloud',
  'Kapitulli u shënua i përfunduar.': 'Chapter marked as completed.',
  'Kapitulli u shënua si i palexuar': 'Chapter marked as unread',
  'Nuk u mundësua kopjimi automatik': 'Automatic copying was not available',
  'Shkruaje emrin.': 'Enter your first name.',
  'Profili u përditësua.': 'Profile updated.',
  'Zgjidh një fotografi të vlefshme.': 'Choose a valid photo.',
  'Fotografia u vendos.': 'Photo added.',
  'Fotografia është shumë e madhe për t’u ruajtur.': 'The photo is too large to save.',
  'Fotografia nuk mund të lexohet.': 'The photo could not be read.',
  'Fotografia u hoq.': 'Photo removed.',
  'Progresi u eksportua me sukses!': 'Progress exported successfully.',
  'Dështoi eksportimi!': 'Export failed.',
  'Të dhënat u rikthyen! Po rifreskohet...': 'Data restored. Reloading...',
  'Skedari nuk është i vlefshëm!': 'The file is not valid.',
  'Nuk ke leje të ngarkosh material në këtë lëndë.': 'You do not have permission to upload material to this course.',
  'Skedari është shumë i madh (mbi 50 MB). Për ta ruajtur performancën e aplikacionit pa bazë të dhënash, të lutem zvogëloje skedarin PDF ose zgjidh një dokument me tekst.': 'The file is too large (over 50 MB). To preserve performance without a database, reduce the PDF size or choose a text document.',
  'PDF-ja e skanuar u ruajt me sukses.': 'The scanned PDF was saved successfully.',
  'Nuk ke leje të ndryshosh programin mësimor të kësaj lënde.': 'You do not have permission to change this course curriculum.',
  'Programi mësimor është mbi 15MB. Përdor një PDF ose TXT më të vogël që përmban vetëm programin e lëndës.': 'The curriculum file is over 15 MB. Use a smaller PDF or TXT containing only the course curriculum.',
  'Dokumenti nuk mund të lexohej. Provo një PDF me tekst ose krijoje programin mësimor manualisht.': 'The document could not be read. Try a text-based PDF or create the curriculum manually.',
  'Kujdes! Hapësira lokale e shfletuesit është mbushur. Disa ndryshime ose skedarë PDF të mëdhenj mund të mos ruhen. Fshi disa të dhëna ose përdor skedarë PDF më të vegjël.': 'Warning! Local browser storage is full. Some changes or large PDFs may not be saved. Delete some data or use smaller PDFs.',
  'Zgjidh të paktën një lëndë.': 'Choose at least one course.',
  'Aktiviteti u ruajt.': 'Activity saved.',
  'Aktiviteti u largua.': 'Activity removed.',
  'Zgjidh lëndën e provimit.': 'Choose the exam course.',
  'Zgjidh një lëndë nga regjistrimi aktual.': 'Choose a course from the current enrolment.',
  'Dëshiron ta heqësh këtë sesion nga orari?': 'Do you want to remove this session from the schedule?',
  'Shto të paktën një temë në program mësimor.': 'Add at least one topic to the curriculum.',
  'Nuk ke leje të publikosh në këtë lëndë.': 'You do not have permission to publish in this course.',
  'Së pari shtoje këtë lëndë te “Orari”, pastaj publiko materialin për sesionin përkatës.': 'First add this course to the Schedule, then publish material for the relevant session.',
  'Publikimi u ndal sepse kjo lëndë nuk të është caktuar.': 'Publishing stopped because this course is not assigned to you.',
  'Plotëso sesionin, datën, temën, titullin dhe materialin para publikimit.': 'Complete the session, date, topic, title and material before publishing.',
  'Dëshiron ta heqësh këtë material të publikuar?': 'Do you want to remove this published material?',
  'Ky shfletues nuk i mbështet njoftimet. Orari vazhdon të funksionojë normalisht brenda aplikacionit.': 'This browser does not support notifications. The schedule will continue to work normally inside the app.',
  'Nuk ke qasje në këtë lëndë.': 'You do not have access to this course.',
  'Kjo lëndë nuk është në regjistrimin tënd.': 'This course is not in your enrolment.',
  'Nuk ka ende material të mjaftueshëm për një test provues. Shto ligjërata, përmbledhje ose pyetje në këtë lëndë.': 'There is not enough material for a practice test yet. Add lectures, summaries or questions to this course.',
  'Vendos një lidhje të vlefshme nga YouTube, Vimeo, Google Drive ose një platformë tjetër.': 'Enter a valid link from YouTube, Vimeo, Google Drive or another platform.',
  'Je i sigurt? Kjo nuk mund të kthehet mbrapsht.': 'Are you sure? This cannot be undone.',
  'Ligjërata u ruajt dhe formësua me sukses!': 'The lecture was saved and formatted successfully.'
  ,
  'Hën': 'Mon',
  'Mar': 'Tue',
  'Mër': 'Wed',
  'Enj': 'Thu',
  'Pre': 'Fri',
  'Hënë': 'Monday',
  'Martë': 'Tuesday',
  'Mërkurë': 'Wednesday',
  'Enjte': 'Thursday',
  'Premte': 'Friday',
  'E hënë': 'Monday',
  'E martë': 'Tuesday',
  'E mërkurë': 'Wednesday',
  'E enjte': 'Thursday',
  'E premte': 'Friday',
  'Fokus i thellë': 'Deep focus',
  'Shënimi': 'Note',
  'Nuk ke leje të ndryshosh programin mësimor të kësaj lënde.': 'You do not have permission to change this course curriculum.',
  'Programi fillestar i Fakulteti Online': 'Default Fakulteti Online curriculum',
  'Ligjëratë e ngarkuar': 'Uploaded lecture',
  'Profesori i lëndës': 'Course professor',
  'Asistenti i lëndës': 'Course assistant',
  'Përgatitu': 'Prepare',
  'Përsërit': 'Review',
  'Pyetje e gabuar që duhet rikujtuar sot': 'Incorrect question to review today',
  'Sesioni akademik': 'Academic session',
  'Hap sesionin': 'Open session',
  'Ligjërata': 'Lectures',
  'Të kryera': 'Completed',
  'vetëm sot': 'today only',
  'çdo ditë': 'every day',
  'Shkruaje emrin e aktivitetit.': 'Enter the activity name.',
  'Hapi i parë': 'First step',
  'Përfundo lëndën e parë': 'Complete your first course',
  'Në gjysmë të rrugës': 'Halfway there',
  'Arrit 50% të vitit': 'Reach 50% of the year',
  'Mbajtës shënimesh': 'Note keeper',
  'Ruaj shënime në 3 lëndë': 'Save notes in 3 courses',
  'Ditë produktive': 'Productive day',
  'Përfundo planin e sotëm': "Complete today's plan",
  'Fokus i qëndrueshëm': 'Consistent focus',
  'Arena': 'Arena',
  'Mendje e shpejtë': 'Quick mind',
  'Fito 100 pikë në Arenë': 'Earn 100 points in Arena',
  'Sfida e dijes': 'Knowledge challenge',
  'Stërvitje': 'Practice',
  'Testoje veten dhe përcille përparimin.': 'Test yourself and track your progress.',
  'Arena Solo': 'Solo Arena',
  'Duel Akademik': 'Academic Duel',
  'Arena me kohë': 'Timed Arena',
  'Përgjigju sa më saktë brenda 60 sekondave. Seritë e sakta japin më shumë pikë.': 'Answer as accurately as possible within 60 seconds. Correct streaks earn more points.',
  'Rekordi personal': 'Personal best',
  'Saktësia': 'Accuracy',
  'Fillo Arenën': 'Start Arena',
  'Sfida përfundoi': 'Challenge completed',
  'Luaj përsëri': 'Play again',
  'Duel me 5 raunde': 'Five-round duel',
  'Krahaso shpejtësinë dhe saktësinë tënde në 5 raunde me kohë.': 'Test your speed and accuracy across 5 timed rounds.',
  'Fillo Duel-in': 'Start Duel',
  'Duel tjetër': 'Another duel',
  'Simulimi': 'Simulation',
  'Nuk ka ende pyetje për Arenën.': 'There are no Arena questions yet.',
  'Nuk ka ende pyetje për Duel.': 'There are no Duel questions yet.',
  'U përditësuan lëndët në Kreu, Orar, Provime, Arenë dhe Dosje.': 'Courses were updated across Home, Schedule, Exams, Arena and Files.',
  'Viti i përfunduar': 'Year completed',
  'Përfundo të gjitha lëndët': 'Complete all courses',
  'Nesër': 'Tomorrow',
  'Arritja jote': 'Your achievement',
  'Certifikata është gati': 'Your certificate is ready',
  'Ke përfunduar të gjitha vitet e fakultetit.': 'You have completed all university years.',
  'Shiko certifikatën': 'View certificate',
  'Hapi i radhës': 'Next step',
  'Vazhdo mësimin': 'Continue studying',
  'Provimi përfundimtar është gati': 'The final exam is ready',
  'Ke përfunduar lëndët e këtij viti. Testo njohuritë për të vazhduar.': 'You completed this year’s courses. Test your knowledge to continue.',
  'Hyr në provim': 'Start exam',
  'Sesioni aktiv': 'Active session',
  'Vazhdo sesionin e fokusit': 'Continue focus session',
  'Provimi sot': 'Exam today',
  'Provimi nesër': 'Exam tomorrow',
  'Hap vetëm tri temat më të rëndësishme për përsëritjen finale.': 'Open only the three most important topics for final review.',
  'Ligjërata e radhës': 'Next lecture',
  'Për sot': 'For today',
  'Zgjidh lëndën e parë': 'Choose your first course',
  'Vazhdo aty ku e ke lënë mësimin.': 'Continue where you left off.',
  'Lënda e ditës': 'Course of the day',
  'Salla pa caktuar': 'Room not assigned',
  'Fillo mësimin': 'Start studying',
  'tema e ligjëratës': 'lecture topic',
  'Krijuar manualisht': 'Created manually',
  'Program mësimor i redaktueshëm': 'Editable curriculum',
  'Materiali i javës': 'Weekly material',
  'Lexoje para ligjëratës dhe shëno pyetjet që mbeten të paqarta.': 'Read it before the lecture and note any questions that remain unclear.',
  'Njoftimi zanor nuk është i disponueshëm': 'Audio notification unavailable',
  'Sesioni u përfundua': 'Session completed',
  'Koha për pushimin e gjatë.': 'Time for a long break.',
  'Koha për një pushim të shkurtër.': 'Time for a short break.',
  'Pushimi përfundoi': 'Break finished',
  'Je gati për sesionin tjetër të fokusit.': 'You are ready for the next focus session.',
  'Kuizi i lëndës': 'Course quiz',
  'Përsëritja e ligjëratës': 'Lecture review',
  'Kartelat e ligjëratës': 'Lecture cards',
  'Materiali i lëndës': 'Course material',
  'Materiali i profesorit': 'Professor material',
  'Programi i lëndës': 'Course curriculum',
  'Pa përgjigje': 'No answer',
  'Ideja kryesore': 'Main idea',
  'Si zhvillohet': 'How it develops',
  'Lidhja me temën': 'Connection to the topic',
  'Kontrollo veten': 'Check yourself',
  'këtë temë': 'this topic',
  'gabim aktiv': 'active mistake',
  'gabime aktive': 'active mistakes',
  'Ende pa u konfirmuar': 'Not confirmed yet',
  'Përsëritje e shkurtër për siguri': 'Short review for confidence',
  'Mirë se vjen': 'Welcome',
  'Mirëmëngjes': 'Good morning',
  'Mirëdita': 'Good afternoon',
  'Mirëmbrëma': 'Good evening',
  'Sot nuk ke fakultet — vazhdo me rutinën tënde të përditshme.': 'You have no university sessions today—continue with your daily routine.',
  'Orari në fakultet': 'University schedule',
  'Shto një aktivitet për sot ose për javën': 'Add an activity for today or this week',
  '+ Shto aktivitet': '+ Add activity',
  'E kryer': 'Completed',
  'Shënoje si të kryer': 'Mark as completed',
  'Mora pjesë': 'Attended',
  'Pa shënuar': 'Not marked',
  'Paneli i profesorit': 'Professor dashboard',
  'Testi provues': 'Practice test',
  'Analiza e testit': 'Test analysis',
  'Para provimit': 'Before the exam',
  'sesion sot': 'session today',
  'sesione sot': 'sessions today',
  'Rotacion klinik': 'Clinical rotation',
  'Lëndë': 'Course',
  'Me orar': 'Scheduled',
  '· Zgjedhore': '· Elective',
  '· Obligative': '· Required',
  'Pa orar': 'Not scheduled',
  'Mbyll testimin': 'Close test mode',
  'Testo javën': 'Test week',
  'Redakto sesionin': 'Edit session',
  'Shto sesion akademik': 'Add academic session',
  'Sesione gjithsej': 'Total sessions',
  'Ditë e lirë': 'Free day',
  'Ende pa temë të lidhur': 'No topic linked yet',
  'Shënime': 'Notes',
  'Përmbledhje': 'Summary',
  'Për provim': 'For exam',
  'Material mësimor': 'Study material',
  'Fillo shënimet': 'Start notes',
  'E ditur': 'Known',
  'Për ta përsëritur': 'To review',
  'Pa vlerësuar': 'Not rated',
  'Përgjigjja': 'Answer',
  'Pa shikuar shënimet': 'Without viewing notes',
  'Plani i studimit për sot': "Today's study plan",
  'Shëno si të papërfunduar': 'Mark as incomplete',
  'Shëno si të përfunduar': 'Mark as completed',
  'Studim personal': 'Personal study',
  'Detyrë': 'Assignment',
  'Pa afat': 'No deadline',
  'Shto afat ose rikujtim': 'Add exam date',
  'Pa lëndë të lidhur': 'No linked course',
  'E fituar ✓': 'Earned ✓',
  'E bllokuar': 'Locked',
  '✓ E kuptova': '✓ Understood',
  'Shënoje si të kuptuar': 'Mark as understood',
  'Jep një shembull pa i parë shënimet.': 'Give an example without viewing your notes.',
  'Provimi është sot. Bëj vetëm rikujtim të lehtë dhe mos hap tema të reja.': 'The exam is today. Do only light recall and do not open new topics.',
  'Provimi është nesër. Këto tri blloqe janë të mjaftueshme për përsëritjen finale.': 'The exam is tomorrow. These three blocks are enough for final review.',
  'Me alternativa': 'Multiple choice',
  'Rikujtim aktiv': 'Active recall',
  'Urime! Ke kaluar me sukses!': 'Congratulations! You passed.',
  'Nuk ke arritur pikët e mjaftueshme.': 'You did not reach the required score.',
  'nivelin tjetër': 'the next level',
  'Urime! U diplomove! Po përgatisim certifikatën...': 'Congratulations! You graduated. Preparing your certificate...',
  'Duhet të arrish së paku 60% për të kaluar. Studio edhe pak dhe provo përsëri.': 'You need at least 60% to pass. Study a little more and try again.',
  'Përgjigje e saktë! E ke analizuar rastin si duhet.': 'Correct answer! You analysed the case properly.',
  'Përgjigje e pasaktë. Rishiko skenarin dhe provo përsëri.': 'Incorrect answer. Review the scenario and try again.',
  'Rasti u shtua me sukses si “Shtesë nga profesori”.': 'The case was added successfully as “Added by professor”.',
  'Nuk ka mjaftueshëm pyetje në lëndët e regjistruara!': 'There are not enough questions in the enrolled courses.',
  'Ndrysho fotografinë': 'Change photo',
  'Vendos fotografi': 'Add photo',
  'Viti aktual': 'Current year',
  'I bllokuar': 'Locked',
  'I disponueshëm': 'Available',
  'Qasje e plotë në të gjitha vitet dhe lëndët': 'Full access to all years and courses',
  'Ke të drejtë ta redaktosh programin mësimor': 'You can edit the curriculum',
  'Modaliteti standard i të mësuarit': 'Standard learning mode',
  'Rregullat e kohës simulohen dhe pamjet PARA/PAS mund të provohen menjëherë.': 'Time rules are simulated and BEFORE/AFTER views can be tested immediately.',
  'Aktivizoje për të provuar gjendjet me kohë pa pritur datën reale.': 'Enable it to test time-based states without waiting for the real date.',
  'Në planin e sotëm': "In today's plan",
  '+ Shto për sot': '+ Add for today',
  'E përfunduar ✓': 'Completed ✓',
  'Shënimet e mia': 'My notes',
  'Është në planin e sotëm': "In today's plan",
  'Shto në planin e sotëm': "Add to today's plan",
  'E përfunduar': 'Completed',
  'Në proces': 'In progress',
  'Zyrtar · UP': 'Official · UP',
  'Kopja ime': 'My copy',
  'Duke lexuar...': 'Reading...',
  'Ngarko programin mësimor': 'Upload curriculum',
  'Pa sesion të lidhur': 'No linked session',
  'Përsëritur': 'Reviewed',
  'Shëno përsëritjen': 'Mark as reviewed',
  'Të gjithë kapitujt': 'All chapters',
  'Ndalo leximin': 'Stop reading',
  'Dëgjo me zë': 'Read aloud',
  'Ndalo zërin': 'Stop audio',
  'Dëgjo ligjëratën': 'Listen to lecture',
  'I përfunduar': 'Completed',
  'Shënoje si të lexuar': 'Mark as read',
  'Kliko për pyetjen': 'Click for the question',
  'Kliko për përgjigjen': 'Click for the answer',
  'Bravo! Kuizi u kalua': 'Great! Quiz passed',
  'Vazhdo të përsëritësh': 'Keep reviewing',
  'Kjo është përgjigjja standarde e bazuar në programin mësimor.': 'This is the standard answer based on the curriculum.',
  'Përfundo kuizin': 'Finish quiz',
  'Pyetja tjetër': 'Next question',
  'Pushim i gjatë': 'Long break',
  'Sesioni i fokusit': 'Focus session',
  'Rimbush energjinë': 'Recharge',
  'Bëj një pushim të shkurtër': 'Take a short break',
  'Sesioni tjetër do të jetë gati pas pushimit': 'The next session will be ready after the break',
  'Fillo fokusin': 'Start focus',
  'Fillo pushimin': 'Start break',
  '🔔 Tingulli aktiv': '🔔 Sound on',
  '🔕 Pa tingull': '🔕 Sound off',
  'Njoftimet aktive': 'Notifications on',
  'Aktivizo njoftimet': 'Enable notifications',
  '♫ Lofi aktive': '♫ Lofi on',
  '♫ Muzikë lofi': '♫ Lofi music',
  'Asnjë rezultat.': 'No results.',
  'Shkruaj për të kërkuar...': 'Type to search...',
  'Publikuar nga profesori': 'Published by professor',
  'Kopje personale e kontrolluar': 'Reviewed personal copy',
  'Publiko programin mësimor': 'Publish curriculum',
  'Ruaj kopjen time': 'Save my copy',
  'Shtesë': 'Addition',
  'Nuk është zgjedhur asnjë lëndë.': 'No course is selected.',
  '← Shiko të gjitha lëndët': '← View all courses',
  'Progresi i lëndës': 'Course progress',
  'Rishiko kapitujt': 'Review chapters',
  'Vazhdo kapitullin': 'Continue chapter',
  'Më shumë mjete të lëndës': 'More course tools',
  'Rastet': 'Cases',
  'Udhëzuesi Akademik': 'Study Guide',
  'Lista e Kapitujve': 'Chapter list',
  'Kapitujt': 'Chapters',
  'Shënimet': 'Notes',
  'Kuizi': 'Quiz',
  'E lexuar': 'Read',
  'Nuk ka kapituj në këtë lëndë': 'This course has no chapters yet',
  'Programi mësimor ose materialet e lëndës ende nuk janë shtuar.': 'The curriculum or course materials have not been added yet.',
  'Ende nuk ka kartela': 'There are no study cards yet',
  'Lexo kapitujt e lëndës para se të fillosh përsëritjen.': 'Read the course chapters before starting your review.',
  'Hap kapitujt': 'Open chapters',
  'Ende nuk ka kuiz': 'There is no quiz yet',
  'Vazhdo me kapitujt dhe kontrollo përsëri pas shtimit të pyetjeve.': 'Continue with the chapters and check again after questions are added.',
  'Ende nuk ka raste studimore': 'There are no case studies yet',
  'Materialet praktike do të shfaqen këtu pasi të publikohen.': 'Practical materials will appear here after they are published.',
  'Kthehu te kapitujt': 'Back to chapters',
  'Kthehu direkt aty ku e ke lënë': 'Return exactly where you left off',
  'Ende nuk ke lëndë të regjistruara': 'You have no enrolled courses yet',
  'Zgjidh lëndët e semestrit për të filluar mësimin.': 'Choose your semester courses to start studying.',
  'Mëso': 'Study',
  'Hap orarin': 'Open schedule',
  'Fshih synimin nga Kreu': 'Hide goal from Home',
  'Shfaq synimin në Kreu': 'Show goal on Home',
  'Fshi synimin': 'Delete goal',
  'Synimi u shfaq në Kreu.': 'Goal shown on Home.',
  'Synimi u fsheh nga Kreu, por mbetet i ruajtur në Profil.': 'Goal hidden from Home, but it remains saved in Profile.',
  'Dita ime ·': 'My day ·',
  'Çfarë kërkon vëmendjen tënde sot': 'What needs your attention today',
  'Orari, detyrat, provimi dhe mësimi i radhës në një vend.': 'Your schedule, tasks, next exam and next lesson in one place.',
  'tema të përfunduara': 'topics completed',
  'Ditë pa fakultet': 'No classes today',
  'Nuk ka sesion të planifikuar': 'No session scheduled',
  'Hape orarin për ta planifikuar javën.': 'Open the schedule to plan your week.',
  'Dita e sotme është e përfunduar.': 'Everything for today is complete.',
  'Nuk ka provim të caktuar': 'No exam date set',
  'Shto datën e provimit për të krijuar planin.': 'Add an exam date to create your plan.',
  'Mëso tani': 'Study now',
  'Zgjidh një lëndë': 'Choose a course',
  'Regjistro lëndët për të filluar.': 'Enrol in courses to begin.',
  'Burime shtesë': 'Additional resources',
  'Materiali ende nuk është shtuar': 'Material has not been added yet',
  'I verifikuar': 'Verified',
  'Profesor': 'Instructor',
  'Administrator': 'Administrator',
  'PDF-ja u ruajt në këtë pajisje dhe do të hapet edhe pas rifreskimit.': 'The PDF was saved on this device and will still open after refresh.',
  'PDF-ja është mbi kufirin 10 MB. Zvogëloje dokumentin dhe provo përsëri.': 'The PDF exceeds the 10 MB limit. Reduce its size and try again.',
  'Dokumentet PDF në këtë pajisje': 'PDF documents on this device',
  'Dokumentet ruhen lokalisht, deri në 10 MB secili, dhe nuk përfshihen në backup.': 'Documents are stored locally, up to 10 MB each, and are not included in backups.',
  'Ruajtur lokalisht': 'Stored locally',
  'Fshij': 'Delete',
  'PDF-ja u fshi nga kjo pajisje.': 'The PDF was deleted from this device.',
  'Duke hapur dokumentin…': 'Opening document…',
  'PDF-ja nuk mund të hapej. Kontrollo internetin ose ngarkoje përsëri.': 'The PDF could not be opened. Check your connection or upload it again.',
  'Fakulteti Pro aktiv': 'Fakulteti Pro active',
  'Fakulteti Pro është aktiv': 'Fakulteti Pro is active',
  'Aktivizo Fakulteti Pro': 'Enable Fakulteti Pro',
  'Gjuha e ndërfaqes': 'Interface language',
  'Ndryshoje gjuhën pa humbur progresin ose përmbajtjen tënde.': 'Change the language without losing your progress or content.',
  '✏️ Ndrysho Emrin': '✏️ Change name',
  'Ndrysho Foton': 'Change photo',
  'Lëndët e Regjistruara': 'Enrolled courses',
  'ECTS të Përfunduara': 'Completed ECTS',
  'Progresi i Vitit': 'Year progress',
  'Seria Ditore': 'Daily streak',
  'Ditë': 'Days',
  'Synimi Im Akademik': 'My academic goal',
  'Nota 10 në të gjitha lëndët': 'Top marks in every course',
  '📚 3 Lëndë këtë javë': '📚 3 courses this week',
  '🔥 7 Ditë radhazi aktiv': '🔥 7 active days in a row',
  '⚡ Përfundo para afatit': '⚡ Finish before the deadline',
  '🩺 Përgatitje intensive provimesh': '🩺 Intensive exam preparation',
  'Tema e Ndërfaqes (Theme)': 'Interface theme',
  'Zgjidh pamjen e errët ose të çelët për aplikacionin.': 'Choose the dark or light appearance for the app.',
  '☀️ E çelët': '☀️ Light',
  '🌙 E errët': '🌙 Dark',
  'Shkyçja nga llogaria (Log out)': 'Sign out',
  'Mbyll sesionin aktiv në këtë shfletues.': 'End the active session in this browser.',
  '🚪 Dil nga llogaria': '🚪 Sign out'
  ,'Ruaj progresin dhe cilësimet në një skedar JSON. Dokumentet PDF dhe fotografia e profilit nuk përfshihen.': 'Save progress and settings in a JSON file. PDF documents and the profile photo are not included.'
};

const standardizeUiText = value => {
  let text = UI_SQ_CORRECTIONS[value] || value;
  text = text
    .replace(/\b[Ss]yllabus-it\b/g, match => match[0] === 'S' ? 'Programit mësimor' : 'programit mësimor')
    .replace(/\b[Ss]yllabus-i\b/g, match => match[0] === 'S' ? 'Programi mësimor' : 'programi mësimor')
    .replace(/\b[Ss]yllabus-in\b/g, match => match[0] === 'S' ? 'Programin mësimor' : 'programin mësimor')
    .replace(/\b[Ss]yllabus-et\b/g, match => match[0] === 'S' ? 'Programet mësimore' : 'programet mësimore')
    .replace(/\b[Ss]yllabus\b/g, match => match[0] === 'S' ? 'Program mësimor' : 'program mësimor')
    .replace(/\bprogramin mësimor e\b/g, 'programin mësimor të')
    .replace(/\bflashcards\b/gi, 'kartela mësimore')
    .replace(/\bbackend\b/gi, 'shërbim qendror')
    .replace(/\bdatabazë\b/gi, 'bazë të dhënash')
    .replace(/\bprocesimit\b/gi, 'përpunimit')
    .replace(/\beditosh\b/gi, 'redaktosh')
    .replace(/\bEdito\b/g, 'Redakto')
    .replace(/\bEditimi\b/g, 'Redaktimi')
    .replace(/\bPërfundimtar\b/g, 'përfundimtar')
    .replace(/\bshënimet tua\b/g, 'shënimet e tua');
  return text;
};

const UI_EN_PATTERNS = [
  [/^(\d+) tema të përfunduara$/, '$1 topics completed'],
  [/^(\d+) aktivitete të mbetura$/, '$1 activities remaining'],
  [/^1 aktivitet i mbetur$/, '1 activity remaining'],
  [/^Pas (\d+) ditësh$/, 'In $1 days'],
  [/^(.+) · sesion i rekomanduar 25 min$/, '$1 · recommended 25 min session'],
  [/^(.+) · Hape planin e përgatitjes$/, '$1 · Open preparation plan'],
  [/^(\d+(?:\.\d+)?) MB · Ruajtur lokalisht$/, '$1 MB · Stored locally'],
  [/^(\d+) Ditë$/, '$1 days'],
  [/^(\d+) pjesëmarrje · (\d+) mungesa · Raporti i semestrit$/, '$1 attended · $2 absences · Semester rate'],
  [/^(\d+) aktive · Premium$/, '$1 active · Premium'],
  [/^(\d+)\/(\d+) · Falas$/, '$1/$2 · Free'],
  [/^Plani Falas lejon deri në (\d+) synime aktive; Premium i heq kufijtë\.$/, 'The Free plan allows up to $1 active goals; Premium removes the limit.'],
  [/^Plani Falas lejon (\d+) synime aktive · Premium i lejon pa kufi →$/, 'The Free plan allows $1 active goals · Premium is unlimited →'],
  [/^Deri në (\d+) synime aktive dhe teste bazë$/, 'Up to $1 active goals and basic tests'],
  [/^(\d+) mjete$/, '$1 tools'],
  [/^(\d+) minuta fokus këtë javë\.$/, '$1 focus minutes this week.'],
  [/^Analiza · PRO · (\d+)%$/, 'Analysis · PRO · $1%'],
  [/^Mirë se vjen, (.+)! Tani zgjidh vitin tënd aktual\.$/, 'Welcome, $1! Now choose your current year.'],
  [/^Viti ([IVX]+)$/, 'Year $1'],
  [/^Semestri ([IVX]+)$/, 'Semester $1'],
  [/^(\d+) rikujtime$/, '$1 reminders'],
  [/^Progresi — (.+)$/, 'Progress — $1'],
  [/^Vazhdo mësimin: (.+)$/, 'Continue studying: $1'],
  [/^(\d+) sesione sot$/, '$1 sessions today'],
  [/^(\d+) sesion sot$/, '$1 session today'],
  [/^(\d+) ditë$/, '$1 days'],
  [/^(\d+) sesione$/, '$1 sessions'],
  [/^(\d+) mungesa$/, '$1 absences'],
  [/^(\d+) pjesëmarrje$/, '$1 attended'],
  [/^Pas (\d+) javësh$/, 'In $1 weeks'],
  [/^(\d+) javë më parë$/, '$1 weeks ago'],
  [/^Kapitulli (\d+)$/, 'Chapter $1'],
  [/^Kapitulli (\d+) i (\d+)$/, 'Chapter $1 of $2'],
  [/^(\d+)\/(\d+) Kapituj të kryer$/, '$1/$2 chapters completed'],
  [/^(\d+) Tema gjithsej$/, '$1 topics total'],
  [/^(\d+)% përfunduar$/, '$1% completed'],
  [/^(\d+) kapituj$/, '$1 chapters'],
  [/^Kartela (\d+) nga (\d+)$/, 'Card $1 of $2'],
  [/^(\d+) Kartela$/, '$1 cards'],
  [/^(\d+) Pyetje$/, '$1 questions'],
  [/^U përgjigje në (\d+) nga (\d+) pyetje$/, 'You answered $1 of $2 questions'],
  [/^Saktësia: (\d+)% \((\d+)\/(\d+)\)$/, 'Accuracy: $1% ($2/$3)'],
  [/^Rasti (\d+)$/, 'Case $1'],
  [/^Java (\d+)$/, 'Week $1'],
  [/^Pyetja (\d+) nga (\d+)$/, 'Question $1 of $2'],
  [/^Pyetja (\d+)\/(\d+)$/, 'Question $1/$2'],
  [/^Pikët: (.+)$/, 'Score: $1'],
  [/^Burimi: (.+)$/, 'Source: $1'],
  [/^Shënimet për (.+)$/, 'Notes for $1'],
  [/^Para provimit · (.+)$/, 'Before the exam · $1'],
  [/^Analiza · (.+)$/, 'Analysis · $1'],
  [/^Hape videon në (.+)$/, 'Open video on $1'],
  [/^Shtuar nga (.+)$/, 'Added by $1'],
  [/^Herën e fundit: (.+) · Përsëritja tjetër: (.+)$/, 'Last reviewed: $1 · Next review: $2'],
  [/^Rikthehet më (.+)$/, 'Returns on $1'],
  [/^Testi i fundit: (.+)$/, 'Latest test: $1'],
  [/^Saktësia (.+)$/, 'Accuracy $1'],
  [/^Përsërit: (.+)$/, 'Review: $1'],
  [/^Aktualisht (.+)$/, 'Currently $1'],
  [/^Provoje si: (.+)$/, 'Preview as: $1'],
  [/^Fakulteti Online v2\.0 · (.+)$/, 'Fakulteti Online v2.0 · $1'],
  [/^Tema e programit mësimor · (.+)$/, 'Curriculum topic · $1'],
  [/^Programi mësimor · (.+)$/, 'Curriculum · $1']
  ,
  [/^Ndodhi një gabim gjatë përpunimit të PDF-së\. (.+)$/, 'An error occurred while processing the PDF. $1'],
  [/^(.+) u kopjua\.$/, '$1 copied.']
];

const uiTranslationCache = {
  sq: new Map(),
  en: new Map()
};
const translateUiText = value => {
  if (typeof value !== 'string' || !value.trim()) return value;
  const cache = uiTranslationCache[activeUiLanguage];
  if (cache.has(value)) return cache.get(value);
  const leading = value.match(/^\s*/)?.[0] || '';
  const trailing = value.match(/\s*$/)?.[0] || '';
  const core = value.slice(leading.length, value.length - trailing.length || value.length);
  const standard = standardizeUiText(core);
  let translated = standard;
  if (activeUiLanguage === 'en') {
    translated = UI_EN[standard] || standard;
    if (translated === standard) {
      for (const [pattern, replacement] of UI_EN_PATTERNS) {
        if (pattern.test(standard)) {
          translated = standard.replace(pattern, replacement);
          break;
        }
      }
    }
  }
  const result = leading + translated + trailing;
  cache.set(value, result);
  return result;
};

const nativeCreateElement = React.createElement.bind(React);
React.createElement = (type, props, ...children) => {
  let nextProps = props;
  if (props) {
    const translated = {};
    let changed = false;
    ['title', 'aria-label', 'placeholder', 'alt'].forEach(key => {
      if (typeof props[key] === 'string') {
        translated[key] = translateUiText(props[key]);
        changed = changed || translated[key] !== props[key];
      }
    });
    if (changed) nextProps = {
      ...props,
      ...translated
    };
  }
  return nativeCreateElement(type, nextProps, ...children.map(child => typeof child === 'string' ? translateUiText(child) : child));
};

const nativeAlert = window.alert.bind(window);
const nativeConfirm = window.confirm.bind(window);
const nativePrompt = window.prompt.bind(window);
window.alert = message => nativeAlert(translateUiText(String(message)));
window.confirm = message => nativeConfirm(translateUiText(String(message)));
window.prompt = (message, defaultValue) => nativePrompt(translateUiText(String(message)), defaultValue);

function LanguageSwitch({
  language,
  onChange,
  compact = false
}) {
  const nextLanguage = language === 'sq' ? 'en' : 'sq';
  return /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => onChange(nextLanguage),
    title: language === 'sq' ? 'Kalo në anglisht' : 'Switch to Albanian',
    "aria-label": language === 'sq' ? 'Kalo në anglisht' : 'Switch to Albanian',
    className: `language-switch ${compact ? 'w-10 h-10' : 'min-h-10 px-3'} rounded-xl input-bg border border-default hover:border-brand-300 text-[10px] font-extrabold tracking-wide text-secondary hover:text-primary flex items-center justify-center gap-1.5 transition-colors flex-shrink-0`
  }, /*#__PURE__*/React.createElement("svg", {
    className: "w-4 h-4",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: "1.8",
    "aria-hidden": "true"
  }, /*#__PURE__*/React.createElement("circle", {
    cx: "12",
    cy: "12",
    r: "9"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M3 12h18M12 3c2.2 2.5 3.3 5.5 3.3 9S14.2 18.5 12 21M12 3C9.8 5.5 8.7 8.5 8.7 12S9.8 18.5 12 21"
  })), compact ? language.toUpperCase() : /*#__PURE__*/React.createElement("span", null, language === 'sq' ? 'SQ' : 'EN'));
}

/* ──── Web Audio API Sound Engine (100% Offline & Reliable) ──── */
const SoundEngine = {
  ctx: null,
  noiseNode: null,
  gainNode: null,
  isPlayingNoise: false,
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  },
  playTone(freq, type = 'sine', duration = 0.15, vol = 0.08) {
    try {
      const soundMuted = unitStorage.getItem('u_sound_mute') === 'true';
      if (soundMuted) return;
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
      gain.gain.setValueAtTime(vol, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch (e) {}
  },
  playChime(success = true) {
    try {
      if (success) {
        this.playTone(523.25, 'triangle', 0.12, 0.07);
        setTimeout(() => this.playTone(659.25, 'triangle', 0.12, 0.07), 80);
        setTimeout(() => this.playTone(783.99, 'triangle', 0.25, 0.08), 160);
      } else {
        this.playTone(320, 'sawtooth', 0.15, 0.06);
        setTimeout(() => this.playTone(260, 'sawtooth', 0.25, 0.07), 100);
      }
    } catch (e) {}
  },
  playClick() {
    this.playTone(800, 'sine', 0.03, 0.03);
  },
  playFanfare() {
    try {
      [523.25, 659.25, 783.99, 1046.50].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 'triangle', 0.3, 0.09), i * 110);
      });
    } catch (e) {}
  },
  startRainNoise(volume = 0.04) {
    try {
      this.init();
      if (!this.ctx || this.isPlayingNoise) return;
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      let lastOut = 0.0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= 3.0;
      }
      this.noiseNode = this.ctx.createBufferSource();
      this.noiseNode.buffer = noiseBuffer;
      this.noiseNode.loop = true;
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.setValueAtTime(volume, this.ctx.currentTime);
      this.noiseNode.connect(this.gainNode);
      this.gainNode.connect(this.ctx.destination);
      this.noiseNode.start();
      this.isPlayingNoise = true;
    } catch (e) {}
  },
  stopRainNoise() {
    try {
      if (this.noiseNode) {
        this.noiseNode.stop();
        this.noiseNode.disconnect();
        this.noiseNode = null;
      }
      this.isPlayingNoise = false;
    } catch (e) {}
  }
};

/* ──── Activity Logger & Heatmap ──── */
const recordActivity = (type = 'study', minutes = 1) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const log = JSON.parse(unitStorage.getItem('u_activity_log') || '{}');
    if (!log[today]) log[today] = {
      count: 0,
      minutes: 0,
      types: {}
    };
    log[today].count += 1;
    log[today].minutes += minutes;
    log[today].types[type] = (log[today].types[type] || 0) + 1;
    unitStorage.setItem('u_activity_log', JSON.stringify(log));
  } catch (e) {}
};

/* ──── Fakulteti Online Logo ──── */
const Logo = ({
  size = 32
}) => /*#__PURE__*/React.createElement("img", {
  src: "./assets/fakulteti-online-logo-192.png",
  alt: "Fakulteti Online",
  width: size,
  height: size,
  className: "w-full h-full object-contain block select-none pointer-events-none",
  draggable: false,
  "aria-hidden": "true"
});
const AcademicYearIcon = ({
  year,
  isFinal = year === 3
}) => {
  const commonProps = {
    className: "w-6 h-6",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: "1.7",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true"
  };
  if (year === 1) {
    return /*#__PURE__*/React.createElement("svg", commonProps, /*#__PURE__*/React.createElement("path", {
      d: "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
    }));
  }
  if (year === 2) {
    return /*#__PURE__*/React.createElement("svg", commonProps, /*#__PURE__*/React.createElement("path", {
      d: "M8 3h8l1 3h3v15H4V6h3l1-3zM8 11h8M8 15h6"
    }));
  }
  if (!isFinal) {
    return /*#__PURE__*/React.createElement("svg", commonProps, /*#__PURE__*/React.createElement("path", {
      d: "M5 4h14v5H5zM5 15h14v5H5z"
    }), /*#__PURE__*/React.createElement("path", {
      d: "M8 9v6M16 9v6"
    }));
  }
  return /*#__PURE__*/React.createElement("svg", commonProps, /*#__PURE__*/React.createElement("path", {
    d: "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0z"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M22 10v6"
  }), /*#__PURE__*/React.createElement("path", {
    d: "M6 12.5V16a6 3 0 0 0 12 0v-3.5"
  }));
};
const PdfViewer = ({
  base64Data,
  pdfId
}) => {
  const canvasRef = useRef(null);
  const [viewerStatus, setViewerStatus] = useState('loading');
  useEffect(() => {
    let cancelled = false;
    let pdfDocument = null;
    let renderTask = null;
    const renderPdf = async () => {
      try {
        setViewerStatus('loading');
        let bytes;
        if (pdfId) {
          const storedDocument = await UnitPdfStore.getPdf(pdfId);
          if (storedDocument?.blob) bytes = new Uint8Array(await storedDocument.blob.arrayBuffer());
        }
        if (!bytes && base64Data) bytes = new Uint8Array(await dataUrlToBlob(base64Data).arrayBuffer());
        if (!bytes) throw new Error('Dokumenti nuk gjendet në këtë pajisje.');
        const pdfLibrary = await ensurePdfJs();
        if (cancelled) return;
        pdfDocument = await pdfLibrary.getDocument({ isEvalSupported: false,
          data: bytes
        }).promise;
        const page = await pdfDocument.getPage(1);
        const scale = 1.2;
        const viewport = page.getViewport({
          scale
        });
        const canvas = canvasRef.current;
        if (!canvas) return;
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        renderTask = page.render({
          canvasContext: context,
          viewport: viewport
        });
        await renderTask.promise;
        if (!cancelled) setViewerStatus('ready');
      } catch (e) {
        if (cancelled || e?.name === 'RenderingCancelledException') return;
        console.error('Gabim në renderim të PDF:', e);
        setViewerStatus('error');
      }
    };
    renderPdf();
    return () => {
      cancelled = true;
      try { renderTask?.cancel(); } catch {}
      try { pdfDocument?.destroy(); } catch {}
    };
  }, [base64Data, pdfId]);
  return /*#__PURE__*/React.createElement("div", {
    className: "overflow-x-auto max-w-full flex flex-col items-center"
  }, viewerStatus === 'loading' && /*#__PURE__*/React.createElement("div", {
    role: "status",
    className: "py-8 text-xs text-secondary"
  }, "Duke hapur dokumentin…"), viewerStatus === 'error' && /*#__PURE__*/React.createElement("div", {
    role: "alert",
    className: "py-8 px-4 text-xs text-red-600 dark:text-red-400 text-center"
  }, "PDF-ja nuk mund të hapej. Kontrollo internetin ose ngarkoje përsëri."), /*#__PURE__*/React.createElement("canvas", {
    ref: canvasRef,
    className: `shadow border border-default max-w-full h-auto ${viewerStatus === 'ready' ? '' : 'hidden'}`,
    style: {
      pointerEvents: 'none'
    }
  }), /*#__PURE__*/React.createElement("div", {
    className: "text-[9px] text-tertiary mt-2 text-center uppercase tracking-widest font-bold"
  }, "Dokument i mbrojtur nga shkarkimi"));
};

/* ──── Curriculum Data ──── */
const YEARS = [{
  "id": 1,
  "label": "Viti I",
  "full": "Viti i Parë",
  "desc": "Bazat e Psikologjisë & Shkencave të Sjelljes",
  "semesters": [{
    "id": 1,
    "label": "Semestri I",
    "courses": [{
      "id": "p101",
      "code": "PSIK 101",
      "title": "Hyrje në Psikologji",
      "ects": 6,
      "prof": "Prof. Dr. A. Krasniqi",
      "color": "from-brand-700 to-indigo-800",
      "desc": "Studimi shkencor i sjelljes, mendjes dhe proceseve kognitive.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Objekti dhe Metoda",
        "time": "45 min",
        "summary": "Psikologjia si shkencë empirike.",
        "body": "### Çfarë është Psikologjia?\nPsikologjia është studimi shkencor i sjelljes dhe proceseve mendore.\n\n### Shkollat Historike\n- **Strukturalizmi** — Introspeksioni eksperimental (Wundt, 1879)\n- **Psikoanaliza** — Nëndoshëdija (Freud)\n- **Bihejviorizmi** — Sjellja e vëzhgueshme (Watson, Skinner)\n- **Humanizmi** — Vetë-aktualizimi (Maslow, Rogers)",
        "tags": ["Introspeksion", "Bihejviorizëm", "Nëndoshëdije"]
      }, {
        "id": "c2",
        "n": 2,
        "title": "Bazat Biologjike të Sjelljes",
        "time": "50 min",
        "summary": "Neuronet dhe neurotransmetuesit.",
        "body": "### Neuroni\nNeuronet transmetojnë sinjale elektrokimike përmes dendriteve, aksonit dhe sinapseve.\n\n### Neurotransmetuesit Kryesorë\n- **Dopamina** — Shpërblimi dhe motivimi\n- **Serotonina** — Rregullimi i humorit\n- **GABA** — Inhibitori kryesor\n- **Acetilkolina** — Kujtesa dhe muskujt",
        "tags": ["Dopamina", "Serotonina", "Aksoni"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Kushtëzimi dhe Të Nxënit",
        "time": "50 min",
        "summary": "Rishikimi i koncepteve bazë të kushtëzimit klasik dhe operant.",
        "body": "### Kushtëzimi Klasik\nEksperimentet e Pavlovit treguan se si një stimul neutral mund të shoqërohet me një përgjigje të paktësuar.\n\n### Kushtëzimi Operant\nSkinner studioi se si pasojat e sjelljes (Përforcimi dhe Ndëshkimi) ndikojnë në probabilitetin e përsëritjes së asaj sjelljeje.",
        "tags": ["Të Nxënit", "Sjellja", "Pavlov", "Skinner"]
      }],
      "cards": [{
        "q": "Kush themeloi laboratorin e parë të psikologjisë?",
        "a": "Wilhelm Wundt, Leipzig, 1879."
      }, {
        "q": "Cili neurotransmetues lidhet me shpërblimin?",
        "a": "Dopamina."
      }, {
        "q": "Çfarë është përforcimi negativ?",
        "a": "Heqja e një stimuli të pakëndshëm për të rritur probabilitetin e një sjelljeje."
      }, {
        "q": "Kush njihet për eksperimentin me qentë mbi kushtëzimin klasik?",
        "a": "Ivan Pavlov."
      }],
      "quiz": [{
        "q": "Cila shkollë përdori introspeksionin?",
        "opts": ["Bihejviorizmi", "Strukturalizmi", "Psikoanaliza"],
        "ans": 1,
        "why": "Strukturalizmi i Wundt/Titchener."
      }, {
        "q": "Në kushtëzimin operant, çfarë bën ndëshkimi pozitiv?",
        "opts": ["Shton një stimul të pakëndshëm për të ulur sjelljen", "Heq një stimul të këndshëm për të ulur sjelljen", "Shton një stimul të këndshëm për të rritur sjelljen", "Heq një stimul të pakëndshëm për të rritur sjelljen"],
        "ans": 0,
        "why": "Ndëshkimi pozitiv përfshin shtimin e një pasoje të pakëndshme menjëherë pas një sjelljeje për të zvogëluar shpeshtësinë e saj."
      }, {
        "q": "Cili nga këto është shembull i memories episodike?",
        "opts": ["Të mbash mend faktin se Parisi është kryeqyteti i Francës", "Të kujtosh ditëlindjen tënde të dhjetë", "Të dish si t'i japësh biçikletës", "Të kesh frikë nga qentë pas një kafshimi"],
        "ans": 1,
        "why": "Memoria episodike është mbajtja mend e ngjarjeve personale dhe përvojave specifike (si ditëlindja)."
      }],
      "cases": [{
        "id": "case_p101_1",
        "title": "Rasti i Fobisë nga Minjtë",
        "scenario": "Një fëmijë po luan i qetë me një mi të bardhë laboratori. Ndërkohë, një studiues prodhon një zhurmë shumë të lartë pas krahëve të fëmijës sa herë që ai prek miun. Pas disa përsëritjesh, fëmija fillon të qajë vetëm kur sheh miun e bardhë, pa u dëgjuar zhurma. Kjo frikë më pas u shtri edhe te lepujt apo xhaketat me gëzof të bardhë.",
        "opts": ["Përforcim negativ", "Generalizimi i stimulit", "Diskriminimi i stimulit", "Kushtëzim operant"],
        "correct": 1
      }]
    }, {
      "id": "p102",
      "code": "PSIK 102",
      "title": "Histori e Psikologjisë",
      "ects": 5,
      "prof": "Prof. Assoc. Dr. T. Berisha",
      "color": "from-amber-600 to-orange-700",
      "desc": "Evolucioni i mendimit psikologjik nga filozofia deri te neuroshkenca.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Rrënjët Filozofike",
        "time": "40 min",
        "summary": "Dualizmi dhe empirizmi.",
        "body": "### Dualizmi Kartezian\nDescartes propozoi se trupi dhe mendja ndërveprojnë te gjëndra pineale.\n\n### Tabula Rasa\nJohn Locke argumentoi se mendja lind si fletë e bardhë — njohuria vjen nga përvoja.",
        "tags": ["Dualizmi", "Tabula Rasa", "Empirizmi"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Neuroplastika dhe Rimëkëmbja",
        "time": "45 min",
        "summary": "Si ndryshon dhe përshtatet truri pas lëndimeve ose mësimeve të reja.",
        "body": "### Neuroplastika\nAftësia e sistemit nervor për të ndryshuar strukturën dhe funksionin e tij në përgjigje të përvojës ose dëmtimeve.\n\n### Formimi i Sinapseve të Reja\nKur mësojmë informacione të reja, rrjetet neuronale forcohen dhe krijohen lidhje të reja (sinaptogjeneza).",
        "tags": ["Neuroplastika", "Truri", "Sinapsa"]
      }],
      "cards": [{
        "q": "Çfarë do të thotë 'Tabula Rasa'?",
        "a": "Mendja si fletë e bardhë në lindje (Locke)."
      }, {
        "q": "Çfarë është Mielina?",
        "a": "Një shtresë dhjamore që mbulon aksonet e disa neuroneve dhe përshpejton tejçimin e impulsit."
      }, {
        "q": "Cili lob i trurit është përgjegjës për shikimin?",
        "a": "Lobi oksipital."
      }],
      "quiz": [{
        "q": "Kush propozoi Dualizmin?",
        "opts": ["Locke", "Descartes", "Aristoteli"],
        "ans": 1,
        "why": "René Descartes."
      }, {
        "q": "Cili neurotransmetues lidhet ngushtë me ndjesinë e shpërblimit dhe motivimit?",
        "opts": ["Serotonina", "Dopamina", "Acetilkolina", "GABA"],
        "ans": 1,
        "why": "Dopamina luan rol kyç në sistemin e shpërblimit të trurit dhe në ndjesinë e kënaqësisë e motivimit."
      }, {
        "q": "Ku gjendet Korteksi Motorik Parësor?",
        "opts": ["Lobin Parietal", "Lobin Temporal", "Lobin Frontal", "Lobin Oksipital"],
        "ans": 2,
        "why": "Korteksi motorik parësor ndodhet në pjesën e pasme të lobit frontal dhe kontrollon lëvizjet vullnetare."
      }],
      "cases": [{
        "id": "case_p102_1",
        "title": "Lëndimi në Lobin Frontal",
        "scenario": "Phineas, një punëtor hekurudhash, pëson një aksident ku një shufër hekuri i shpon pjesën e përparme të kafkës. Pas shërimit fizik, aftësitë e tij motorike dhe të folurit ishin të paprekura. Megjithatë, personaliteti i tij ndryshoi në mënyrë drastike: u bë impulsiv, i paqëndrueshëm dhe humbi aftësinë për të planifikuar të ardhmen. Cila zonë e trurit u dëmtua duke shkaktuar këtë ndryshim?",
        "opts": ["Korteksi Parakokor (Prefrontal)", "Hipokampi", "Amigdala", "Cerebelumi"],
        "correct": 0
      }]
    }]
  }, {
    "id": 2,
    "label": "Semestri II",
    "courses": [{
      "id": "p104",
      "code": "PSIK 104",
      "title": "Psikologji Zhvillimore",
      "ects": 6,
      "prof": "Prof. Assoc. Dr. E. Gashi",
      "color": "from-rose-600 to-pink-800",
      "desc": "Zhvillimi fizik, kognitiv dhe emocional gjatë jetës.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Stadet e Piaget-it",
        "time": "55 min",
        "summary": "Katër stadet e zhvillimit kognitiv.",
        "body": "### Stadet e Jean Piaget\n1. **Sensomotor (0–2 vjeç)** — Qëndrueshmëria e Objektit\n2. **Paraoperacional (2–7)** — Egoqendrizmi\n3. **Operacional Konkret (7–11)** — Logjika mbi gjëra konkrete\n4. **Operacional Formal (11+)** — Mendimi abstrakt",
        "tags": ["Piaget", "Sensomotor", "Egoqendrizmi"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Zgjidhja e Problemeve",
        "time": "55 min",
        "summary": "Strategjitë e trurit për të zgjidhur probleme dhe marrë vendime.",
        "body": "### Heuristikat dhe Algoritmet\nNjë algoritëm garanton një zgjidhje nëse ndiqet hap pas hapi. Heuristikat janë shkurtore mendore që shpejtojnë vendimet por mund të çojnë në gabime.\n\n### Paragjykimet Konjitive\nKonfirmimi, heuristika e disponueshmërisë, dhe ankorimi pengojnë arsyetimin logjik.",
        "tags": ["Zgjidhja e Problemeve", "Heuristika", "Paragjykime"]
      }],
      "cards": [{
        "q": "Në cilin stad zhvillohet mendimi abstrakt?",
        "a": "Operacional Formal (11+ vjeç)."
      }, {
        "q": "Çfarë është paragjykimi i konfirmimit?",
        "a": "Tendenca për të kërkuar dhe besuar vetëm informacionet që mbështesin bindjet tona paraprake."
      }, {
        "q": "Cili është dallimi mes një algoritmi dhe një heuristike?",
        "a": "Algoritmi është procedurë e saktë, heuristika është rregull praktike e shpejtë."
      }],
      "quiz": [{
        "q": "Ku zhvillohet Qëndrueshmëria e Objektit?",
        "opts": ["Sensomotor", "Paraoperacional", "Formal"],
        "ans": 0,
        "why": "Stadi sensomotor (0–2 vjeç)."
      }, {
        "q": "Cila memorje mban informacionin në mënyrë aktive për një periudhë shumë të shkurtër (psh. një numër telefoni që sapo e keni dëgjuar)?",
        "opts": ["Memoria Afatgjatë", "Memoria Punuese (Working memory)", "Memoria Semantike", "Memoria Episodike"],
        "ans": 1,
        "why": "Memoria punuese, ose afatshkurtër, mban informacione për disa sekonda që të përdoren menjëherë."
      }, {
        "q": "Nëse dikush vlerëson probabilitetin e një ngjarjeje bazuar në faktin se sa lehtë i vijnë ndërmend shembuj të tillë, ai po përdor:",
        "opts": ["Heuristikën e përfaqësimit", "Heuristikën e disponueshmërisë", "Algoritëm", "Fiksim funksional"],
        "ans": 1,
        "why": "Heuristika e disponueshmërisë bazohet në kujtimet e freskëta dhe sa lehtë vijnë ato në kujtesë."
      }],
      "cases": [{
        "id": "case_p104_1",
        "title": "Gabimi i Diagnozës Mjekësore",
        "scenario": "Një mjek po përballet me një pacient që ka simptoma shumë të ngjashme me një virozë sezonale të zakonshme. Pavarësisht se një test gjaku tregon disa anomali të vogla që mund të sugjerojnë një sëmundje tjetër të rrallë, mjeku i injoron ato dhe diagnostikon pacientin me virozë, sepse ka parë dhjetëra pacientë me virozë atë javë. Cili paragjykim njohës po vepron?",
        "opts": ["Disonanca konjitive", "Paragjykimi i konfirmimit", "Heuristika e disponueshmërisë", "Efekti i ankorimit"],
        "correct": 2
      }]
    }, {
      "id": "p105",
      "code": "PSIK 105",
      "title": "Psikologji Kognitive",
      "ects": 6,
      "prof": "Prof. Dr. A. Maliqi",
      "color": "from-cyan-600 to-blue-800",
      "desc": "Kujtesa, vëmendja, perceptimi dhe zgjidhja e problemeve.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Modelet e Kujtesës",
        "time": "60 min",
        "summary": "STM dhe LTM.",
        "body": "### Modeli i Atkinson & Shiffrin\n- **Regjistri Shqisor** — Informacioni mbahet pak sekonda\n- **Kujtesa Afatshkurtër (STM)** — Kapacitet ~7 elemente\n- **Kujtesa Afatgjatë (LTM)** — Kapacitet praktikisht i pafund",
        "tags": ["STM", "LTM", "Kodimi"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Psikologjia Humaniste",
        "time": "40 min",
        "summary": "Zhvillimi i forcës së tretë në psikologji: drejtimi humanist.",
        "body": "### Maslow dhe Rogers\nSi reagim ndaj Bihejviorizmit dhe Psikoanalizës, doli rryma humaniste. Carl Rogers theksoi vlerësimin pozitiv pa kushte. Abraham Maslow propozoi hierarkinë e nevojave dhe vetë-aktualizimin si qëllim përfundimtar.",
        "tags": ["Humanizmi", "Maslow", "Rogers"]
      }],
      "cards": [{
        "q": "Sa është kapaciteti i STM?",
        "a": "Rreth 7 (± 2) elemente (Miller)."
      }, {
        "q": "Cilët janë dy pionierët kryesorë të psikologjisë humaniste?",
        "a": "Carl Rogers dhe Abraham Maslow."
      }, {
        "q": "Çfarë është vëzhgimi intro-spektiv (introspeksioni)?",
        "a": "Metodë e strukturalistëve për të analizuar proceset e veta të brendshme të mendjes."
      }],
      "quiz": [{
        "q": "Kush krijoi modelin STM/LTM?",
        "opts": ["Baddeley", "Atkinson & Shiffrin", "Ebbinghaus"],
        "ans": 1,
        "why": "Atkinson & Shiffrin (1968)."
      }, {
        "q": "Cili drejtim psikologjik theksonte se tërësia është më e madhe se shuma e pjesëve të saj?",
        "opts": ["Strukturalizmi", "Gestalti", "Bihejviorizmi", "Funksionalizmi"],
        "ans": 1,
        "why": "Psikologjia Gestalt u fokusua në perceptimin si një e tërë, jo thjesht një shumë e elementeve të veçanta."
      }, {
        "q": "Kush themeloi laboratorin e parë të psikologjisë eksperimentale në vitin 1879?",
        "opts": ["William James", "Sigmund Freud", "Wilhelm Wundt", "John B. Watson"],
        "ans": 2,
        "why": "Wilhelm Wundt në Leipzig, Gjermani, vlerësohet si babai i psikologjisë si shkencë eksperimentale e ndarë."
      }],
      "cases": [{
        "id": "case_p105_1",
        "title": "Debati i Madh i Rrymave",
        "scenario": "Në fillim të shekullit 20, një grup studiuesish argumentojnë se mendja është një \"kuti e zezë\" dhe nuk mund të studiohet në mënyrë objektive. Ata këmbëngulin se shkenca e psikologjisë duhet të kufizohet vetëm tek ajo që mund të vëzhgohet, matet dhe regjistrohet fizikisht në përgjigje të stimujve të mjedisit. Ata kundërshtojnë ashpër analizën e ëndrrave ose analizën e ndjenjave. Cila rrymë i përket kësaj qasjeje?",
        "opts": ["Psikoanaliza", "Strukturalizmi", "Bihejviorizmi", "Humanizmi"],
        "correct": 2
      }]
    }]
  }]
}, {
  "id": 2,
  "label": "Viti II",
  "full": "Viti i Dytë",
  "desc": "Klinika, Sociale & Metodologjia",
  "semesters": [{
    "id": 3,
    "label": "Semestri III",
    "courses": [{
      "id": "p201",
      "code": "PSIK 201",
      "title": "Psikologji Sociale",
      "ects": 6,
      "prof": "Prof. Assoc. Dr. D. Kelmendi",
      "color": "from-purple-600 to-indigo-800",
      "desc": "Ndikimi social në mendimet, ndjenjat dhe sjelljet.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Konformizmi & Bindja",
        "time": "50 min",
        "summary": "Asch & Milgram.",
        "body": "### Eksperimenti i Asch (1951)\nPjesëmarrësit u konformuan me përgjigjet e gabuara të grupit në mbi 37% të rasteve.\n\n### Eksperimenti i Milgram (1963)\n65% e pjesëmarrësve zbatuan urdhrin deri në 450 Volt nga bindja ndaj autoritetit.",
        "tags": ["Konformizmi", "Milgram", "Asch"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Teoria e Atashimit",
        "time": "50 min",
        "summary": "Lidhja e hershme emocionale midis foshnjës dhe kujdestarit.",
        "body": "### Eksperimentet e Bowlby dhe Ainsworth\nMary Ainsworth përdori \"Situatën e Panjohur\" (Strange Situation) për të identifikuar stilet e atashimit: i sigurt, shmangës, ambivalent, dhe i çorganizuar. Këto stile ndikojnë marrëdhëniet përgjatë gjithë jetës.",
        "tags": ["Atashimi", "Bowlby", "Ainsworth"]
      }],
      "cards": [{
        "q": "Sa % shkuan deri në 450V te Milgrami?",
        "a": "Rreth 65%."
      }, {
        "q": "Cilat janë stilet kryesore të atashimit sipas Ainsworth?",
        "a": "I sigurt, i pasigurt-shmangës, i pasigurt-ambivalent."
      }, {
        "q": "Cili është stadi i parë në teorinë psikosociale të Erikson?",
        "a": "Besimi vs. Mosbesimi."
      }],
      "quiz": [{
        "q": "Cili eksperiment mat konformizmin?",
        "opts": ["Milgram", "Asch", "Zimbardo"],
        "ans": 1,
        "why": "Solomon Asch (1951)."
      }, {
        "q": "Sipas Piaget, në cilin stad fëmijët zhvillojnë \"qëndrueshmërinë e objektit\" (kuptimin që gjërat ekzistojnë edhe kur nuk shihen)?",
        "opts": ["Stadi sensoro-motor", "Stadi para-operacional", "Stadi i operacioneve konkrete", "Stadi i operacioneve formale"],
        "ans": 0,
        "why": "Qëndrueshmëria e objektit fitohet rreth moshës 8-12 muajshe gjatë stadit sensoro-motor."
      }, {
        "q": "Sipas Vygotsky, çfarë përfaqëson Zona e Zhvillimit Proksimal (ZPD)?",
        "opts": ["Distanca midis asaj që fëmija bën vetë dhe asaj që bën me ndihmë", "Stadi ku fëmija fillon të ecë", "Aftësia e fëmijës për të zgjidhur probleme matematikore në mënyrë abstrakte", "Koha kur zhvillohet fjalori i parë"],
        "ans": 0,
        "why": "ZPD thekson rolin e mbështetjes (scaffolding) nga një individ më i aftë."
      }],
      "cases": [{
        "id": "case_p201_1",
        "title": "Vëzhgimi në Kopsht",
        "scenario": "Një nënë sjell djalin e saj 2-vjeçar në një dhomë të re me lodra. Fëmija luan i lumtur derisa nëna largohet për pak minuta, duke e lënë me një të huaj. Fëmija fillon të qajë me të madhe dhe duket shumë i mërzitur. Kur nëna kthehet, djali shkon drejt saj, e përqafon, qetësohet shpejt dhe rikthehet te lodrat e tij duke e përdorur nënën si \"bazë të sigurt\". Cili stil atashimi reflektohet këtu?",
        "opts": ["Atashim i sigurt", "Atashim shmangës", "Atashim ambivalent", "Atashim i çorganizuar"],
        "correct": 0
      }]
    }, {
      "id": "p202",
      "code": "PSIK 202",
      "title": "Psikopatologji",
      "ects": 7,
      "prof": "Prof. Dr. B. Hoxha",
      "color": "from-red-600 to-rose-800",
      "desc": "Çrregullimet mendore sipas DSM-5.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Çrregullimet e Humorit",
        "time": "60 min",
        "summary": "MDD & Bipolariteti.",
        "body": "### Depresioni i Madh (MDD)\nSimptomat: Trishtim, Anhedoni, lodhje — për së paku 2 javë.\n\n### Çrregullimi Bipolar\nLuhatje mes episodave manike (eufori) dhe depresive.",
        "tags": ["DSM-5", "Anhedoni", "Bipolar"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Paragjykimi dhe Diskriminimi",
        "time": "60 min",
        "summary": "Kuptimi i thellë i stereotipeve, paragjykimeve dhe sjelljeve diskriminuese.",
        "body": "### Rrënjët e Paragjykimeve\nParagjykimet lindin nga proceset e kategorizimit social (ne vs. ata). Teoria e Identitetit Social thekson se ne favorizojmë in-group për të rritur vetëvlerësimin tonë. Diskriminimi është manifestimi sjellor i paragjykimit.",
        "tags": ["Paragjykimi", "Diskriminimi", "Grupet"]
      }],
      "cards": [{
        "q": "Çfarë është Anhedonia?",
        "a": "Humbja e aftësisë për të ndier kënaqësi."
      }, {
        "q": "Cili është dallimi mes paragjykimit dhe diskriminimit?",
        "a": "Paragjykimi është një qëndrim apo ndjenjë (zakonisht negative), ndërsa diskriminimi është një sjellje."
      }, {
        "q": "Çfarë zbuloi Eksperimenti i Milgramit?",
        "a": "Se njerëzit e zakonshëm janë të gatshëm të binden ndaj një autoriteti edhe kur iu kërkohet t'u shkaktojnë dhimbje të tjerëve."
      }],
      "quiz": [{
        "q": "Cili është manuali diagnostik?",
        "opts": ["DSM-5", "ICD-10", "Të dyja"],
        "ans": 2,
        "why": "DSM-5 (SHBA) dhe ICD-11 (Botërisht)."
      }, {
        "q": "Në studimet e Asch mbi konformitetin, çfarë bënë shumica e pjesëmarrësve?",
        "opts": ["Refuzuan të jepnin përgjigje", "Dhënë përgjigje të sakta pavarësisht grupit", "Përshtatën përgjigjen e tyre me shumicën e gabuar të paktën një herë", "Kundërshtuan hapur eksperimentuesin"],
        "ans": 2,
        "why": "Rreth 75% e pjesëmarrësve ranë dakord me përgjigjen e dukshëm të gabuar të grupit të paktën në një provë, për shkak të presionit normativ."
      }, {
        "q": "Si quhet fenomeni kur prania e të tjerëve redukton përpjekjen e një individi në një detyrë në grup?",
        "opts": ["Përtacia Sociale (Social Loafing)", "Fasilitimi Social", "Deindividuimi", "Polarizimi i Grupit"],
        "ans": 0,
        "why": "Kur puna vlerësohet si grup, individët priren të përpiqen më pak sesa kur punojnë vetëm (social loafing)."
      }],
      "cases": [{
        "id": "case1",
        "title": "Rasti i Anës (28 vjeç)",
        "scenario": "Ana raporton se në 3 javët e fundit nuk ka energji për të shkuar në punë. Ajo ka humbur interesin për hobet e saj, qan shpesh pa arsye dhe ka vështirësi në përqendrim. Gjumi i saj është i trazuar dhe zgjohet shumë herët në mëngjes. Nuk ka histori të episodeve manike.",
        "opts": ["Çrregullim Bipolar Tipi I", "Çrregullim Depresiv i Madh (MDD)", "Çrregullim i Ankthit të Përgjithësuar", "Skizofreni"],
        "correct": 1
      }]
    }]
  }, {
    "id": 4,
    "label": "Semestri IV",
    "courses": [{
      "id": "p203",
      "code": "PSIK 203",
      "title": "Metodologji Kërkimi",
      "ects": 6,
      "prof": "Prof. Dr. V. Berisha",
      "color": "from-slate-600 to-slate-800",
      "desc": "Metodat kuantitative dhe kualitative në hulumtim.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Dizajnet Kërkimore",
        "time": "50 min",
        "summary": "Eksperimentale vs. Korrelacionale.",
        "body": "### Eksperimenti\nManipulimi i Variablës së Pavarur (IV) për të parë efektin te Variabla e Varur (DV).\n\n### Korrelacioni\nMat lidhjen mes dy variablave — por korrelacioni nuk provon shkakësi.",
        "tags": ["IV", "DV", "Korrelacioni"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Teoritë Humaniste të Personalitetit",
        "time": "45 min",
        "summary": "Një vështrim mbi rolin e vetëvlerësimit dhe rritjes personale.",
        "body": "### Rogers dhe Veta (Self)\nCarl Rogers mendonte se personaliteti ynë udhëhiqet nga prirja për vetë-aktualizim. Kur Veta Ideale (kush duam të jemi) dhe Veta Reale (kush jemi) janë të ngjashme, ne jemi në gjendje kongruence dhe kemi shëndet të mirë psikologjik.",
        "tags": ["Personaliteti", "Rogers", "Humanizmi"]
      }],
      "cards": [{
        "q": "A nënkupton korrelacioni shkakësi?",
        "a": "Jo. Lidhja nuk provon shkakun."
      }, {
        "q": "Cilat janë 5 tiparet e modelit Big Five?",
        "a": "Neuroticizmi, Ekstraversioni, Hapësira ndaj përvojës, Pajtueshmëria, Ndërgjegjshmëria."
      }, {
        "q": "Çfarë është Id-i sipas Frojdit?",
        "a": "Pjesa e pandërgjegjshme e personalitetit që kërkon plotësimin e menjëhershëm të impulseve bazë."
      }],
      "quiz": [{
        "q": "Cila variabël manipulohet?",
        "opts": ["DV", "IV", "Konfuze"],
        "ans": 1,
        "why": "Variabla e Pavarur (IV)."
      }, {
        "q": "Cili nga tiparet e Big Five matet përmes shkallës së organizimit, përgjegjësisë dhe disiplinës së një personi?",
        "opts": ["Ekstraversioni", "Pajtueshmëria", "Ndërgjegjshmëria (Conscientiousness)", "Neuroticizmi"],
        "ans": 2,
        "why": "Ndërgjegjshmëria reflekton kujdesin, vetë-disiplinën dhe dëshirën për të arritur qëllime të strukturuara."
      }, {
        "q": "Sipas teorisë psikoanalitike, mekanizmi mbrojtës përmes të cilit ne zhvendosim ndjenjat tona të papranueshme te dikush tjetër quhet:",
        "opts": ["Projeksion", "Represion", "Zhvendosje", "Mohim"],
        "ans": 0,
        "why": "Projeksioni ndodh kur individi i faturon mendimet dhe ndjenjat e veta (psh. inatin) te një person tjetër."
      }],
      "cases": [{
        "id": "case_p203_1",
        "title": "Profili i një Punonjësi",
        "scenario": "Agroni është i njohur në zyrë si një person shumë bashkëpunues. Ai i ndihmon shpesh kolegët, shmang konfliktet, u jep të drejtë të tjerëve për të ruajtur paqen dhe është shumë bujar. Megjithatë, ndonjëherë atij i mungon një organizim i mirë i dosjeve të tij, duke harruar afate. Nëse do e analizonim Agronin me modelin Big Five, cilin tipar ai e ka shumë të lartë?",
        "opts": ["Hapësira ndaj përvojës", "Pajtueshmëria (Agreeableness)", "Ndërgjegjshmëria", "Neuroticizmi"],
        "correct": 1
      }]
    }, {
      "id": "p204",
      "code": "PSIK 204",
      "title": "Psikologji e Personalitetit",
      "ects": 5,
      "prof": "Prof. Assoc. Dr. I. Gashi",
      "color": "from-pink-600 to-fuchsia-800",
      "desc": "Teoritë kryesore të personalitetit.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Big Five (OCEAN)",
        "time": "45 min",
        "summary": "5 dimensionet e personalitetit.",
        "body": "### Modeli Big Five\n1. **Openness** — Hapja ndaj përvojave\n2. **Conscientiousness** — Ndërgjegjshmëria\n3. **Extraversion** — Ekstraversioni\n4. **Agreeableness** — Pajtueshmëria\n5. **Neuroticism** — Paqëndrueshmëria emocionale",
        "tags": ["OCEAN", "Ekstraversion", "Neuroticizëm"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Çrregullimet e Të Ngrënit",
        "time": "50 min",
        "summary": "Kuptimi i anoreksisë nervore, bulimisë nervore dhe çrregullimit të ngrënies së tepruar.",
        "body": "### Karakteristikat e Çrregullimeve të Të Ngrënit\nKëto çrregullime karakterizohen nga shqetësime të thella me peshën, imazhin trupor dhe ushqimin. Anoreksia nervore ka shkallën më të lartë të vdekshmërisë nga të gjitha çrregullimet mendore. Faktorët bio-psiko-socialë luajnë një rol në zhvillimin e tyre.",
        "tags": ["Çrregullimet e Ngrënit", "Anoreksia", "Bulimia"]
      }],
      "cards": [{
        "q": "Çfarë përfaqëson 'N' në OCEAN?",
        "a": "Neuroticizmin."
      }, {
        "q": "Çfarë është Manuali DSM-5?",
        "a": "Manuali Diagnostik dhe Statistikor i Çrregullimeve Mendore, përdorur për diagnostikim në psikologji/psikiatri."
      }, {
        "q": "Cila është një simptomë kryesore e Çrregullimit Bipolar?",
        "a": "Alternimi i episodeve të manisë me episode të depresionit të thellë."
      }],
      "quiz": [{
        "q": "Cili tipar lidhet me disiplinën?",
        "opts": ["Openness", "Conscientiousness", "Agreeableness"],
        "ans": 1,
        "why": "Conscientiousness."
      }, {
        "q": "Cili çrregullim përfshin frikë të vazhdueshme dhe të theksuar nga situatat ku individi mund të gjykohet nga të tjerët?",
        "opts": ["Fobia Specifike", "Çrregullimi i Ankthit Social", "Agorafobia", "Çrregullimi i Panikut"],
        "ans": 1,
        "why": "Ankthi social është specifikisht frika e të qenit i vëzhguar, gjykuar ose poshtëruar në publik."
      }, {
        "q": "Karakteristika dalluese e Skizofrenisë që përfshin perceptimin e diçkaje që nuk ekziston në realitet quhet:",
        "opts": ["Delir", "Halucinacion", "Mendim i çorganizuar", "Simptomë negative"],
        "ans": 1,
        "why": "Halucinacionet janë perceptime ndijore të rreme (p.sh. dëgjimi i zërave), ndërsa deliret janë besime të rreme."
      }],
      "cases": [{
        "id": "case_p204_1",
        "title": "Sulmet e Papritura",
        "scenario": "Elona, 24 vjeç, ka përjetuar së fundmi dy episode ku zemra filloi t'i rrihte me forcë, u djersit, u mbyt dhe pati frikë të jashtëzakonshme se mos po vdiste ose po kalonte atak në zemër. Këto episode zgjatën rreth 10 minuta. Që atëherë, ajo ka një frikë konstante se kur do i ndodhë herën tjetër dhe ka filluar të shmangë daljen vetëm. Cili është diagnoza më e mundshme?",
        "opts": ["Çrregullim i Ankthit të Përgjithësuar", "Çrregullim i Stresit Post-Traumatik", "Çrregullim Paniku", "Skizofreni"],
        "correct": 2
      }]
    }]
  }]
}, {
  "id": 3,
  "label": "Viti III",
  "full": "Viti i Tretë",
  "desc": "Terapia, Diagnostika & Diploma",
  "semesters": [{
    "id": 5,
    "label": "Semestri V",
    "courses": [{
      "id": "p301",
      "code": "PSIK 301",
      "title": "Psikoterapi & Këshillim",
      "ects": 7,
      "prof": "Prof. Dr. L. Shala",
      "color": "from-violet-600 to-purple-800",
      "desc": "CBT dhe modalitetet psikoterapeutike.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Terapia Kognitive-Sjellore",
        "time": "55 min",
        "summary": "Mendime → Emocione → Sjellje.",
        "body": "### Trekëndëshi i Beck\nNuk janë ngjarjet ato që na shqetësojnë, por mënyra si i interpretojmë.\n\n### Distorsionet Kognitive\n- Mendimi dichotomik (bardh e zi)\n- Përgjithësimi i tepërt\n- Katastrofizimi",
        "tags": ["CBT", "Beck", "Distorsione"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Marrëdhënia Terapeutike",
        "time": "55 min",
        "summary": "Rëndësia e aleancës terapeutike për një trajtim të suksesshëm.",
        "body": "### Aleanca Terapeutike\nStudimet tregojnë se faktori numër një që parashikon suksesin e terapisë është marrëdhënia dhe besimi midis terapistit dhe klientit, pavarësisht nga qasja teorike (CBT, Psikoanalizë etj.). Empatia dhe respekti i pakushtëzuar janë elemente jetike.",
        "tags": ["Terapia", "Aleanca", "Klinika"]
      }],
      "cards": [{
        "q": "Kush e zhvilloi CBT-në?",
        "a": "Aaron T. Beck."
      }, {
        "q": "Cili është synimi i Terapisë Kognitive-Bihejviorale (CBT)?",
        "a": "Të identifikojë dhe ndryshojë mendimet disfunksionale dhe sjelljet negative të lidhura me to."
      }, {
        "q": "Çfarë është transferenca në psikoanalizë?",
        "a": "Kur klienti zhvendos pa vetëdije ndjenjat për persona të rëndësishëm në jetën e tij drejt terapistit."
      }],
      "quiz": [{
        "q": "Sipas CBT, çfarë shkakton emocionin?",
        "opts": ["Ngjarja", "Interpretimi", "Gjenetika"],
        "ans": 1,
        "why": "Interpretimi kognitiv."
      }, {
        "q": "Në terapinë ekspozuese, përdorur shpesh për fobitë, çfarë bën klienti?",
        "opts": ["Reflekton mbi ëndrrat e tij", "Përballet gradualisht me objektin ose situatën e frikshme në një mjedis të sigurt", "Merr ilaçe kundër ankthit derisa të kalojë fobia", "Godet një jastëk për të shfryrë zemërimin"],
        "ans": 1,
        "why": "Ekspozimi in-vivo ose imagjinar ul ankthin duke thyer shoqërimin kushtëzues ndërmjet stimulit dhe frikës."
      }, {
        "q": "Cila qasje thekson përdorimin e mendjes së pranishme (mindfulness) dhe pranimin (acceptance)?",
        "opts": ["Terapia ACT (Acceptance and Commitment Therapy)", "Terapia Psikodinamike", "Terapia e Gestaltit", "REBT e Ellis"],
        "ans": 0,
        "why": "ACT fokusohet te pranimi psikologjik, praktika e mindfulness dhe angazhimi në veprime të bazuara te vlerat."
      }],
      "cases": [{
        "id": "case_p301_1",
        "title": "Terapia me Mendimet Irracionale",
        "scenario": "Një pacient shkon te terapisti pasi ka dështuar në një provim dhe i thotë: \"Dështova. Kjo do të thotë që jam tërësisht i paaftë dhe kurrë nuk do të arrij asgjë në jetë.\" Terapisti e ndihmon pacientin të shohë këtë mendim bardh-e-zi, e sfidon atë me pyetje dhe bashkë punojnë për ta zëvendësuar këtë bindje thelbësore me një mendim më realist (\"Ishte vetëm një provim i vështirë, mund të përmirësohem\"). Cila qasje po përdoret?",
        "opts": ["Psikoanaliza e Frojdit", "Terapia Kognitive-Sjellore (CBT)", "Terapia e Përqendruar te Klienti", "Terapia Ekzistenciale"],
        "correct": 1
      }]
    }, {
      "id": "p302",
      "code": "PSIK 302",
      "title": "Psikologji Organizative",
      "ects": 6,
      "prof": "Prof. Assoc. Dr. A. Krasniqi",
      "color": "from-teal-600 to-emerald-800",
      "desc": "Motivimi, lidershipi dhe sjellja në vendin e punës.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Teoritë e Motivimit",
        "time": "45 min",
        "summary": "Maslow & Herzberg.",
        "body": "### Piramida e Maslow\nNevojat rriten nga fiziologjike → siguria → përkatësia → vlerësimi → vetë-aktualizimi.\n\n### Herzberg: 2 Faktorë\n- **Higjienikë** (paga) — parandalojnë pakënaqësinë\n- **Motivues** (arritja) — sjellin kënaqësi",
        "tags": ["Maslow", "Herzberg", "Motivimi"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Analiza Sasiore e të Dhënave",
        "time": "60 min",
        "summary": "Hyrje në statistikat përshkruese dhe konkluduese.",
        "body": "### Statistikat\nStatistikat përshkruese përmbledhin të dhënat (mesatarja, devijimi standard). Statistikat konkluduese lejojnë studiuesit të nxjerrin përfundime nëse rezultatet nga një kampion mund të përgjithësohen në popullatën e gjerë (psh. testet T, ANOVA).",
        "tags": ["Statistika", "Metoda", "Analiza"]
      }],
      "cards": [{
        "q": "Cila është nevoja më e lartë sipas Maslow?",
        "a": "Vetë-aktualizimi."
      }, {
        "q": "Çfarë tregon korrelacioni mes dy variablave?",
        "a": "Drejtimin dhe forcën e marrëdhënies midis tyre, por jo shkak-pasojën."
      }, {
        "q": "Çfarë është një kampion i rastësishëm (random sample)?",
        "a": "Një grup ku çdo anëtar i popullatës ka shanse të barabarta për t'u zgjedhur."
      }],
      "quiz": [{
        "q": "A sjell paga kënaqësi sipas Herzberg?",
        "opts": ["Po", "Jo, thjesht parandalon pakënaqësinë"],
        "ans": 1,
        "why": "Paga është faktor higjienik."
      }, {
        "q": "Nëse një eksperiment tregon se me rritjen e stresit, ulet performanca në provim, ky është shembull i:",
        "opts": ["Korrelacionit pozitiv", "Korrelacionit negativ", "Mungesës së korrelacionit", "Eksperimentit të kontrolluar"],
        "ans": 1,
        "why": "Kur një variabël rritet dhe tjetri ulet, marrëdhënia quhet korrelacion negativ."
      }, {
        "q": "Në një studim eksperimental, variabla që manipulohet nga studiuesi quhet:",
        "opts": ["Variabla e Varur", "Variabla e Pavarur", "Variabla ngatërruese", "Grup kontrolli"],
        "ans": 1,
        "why": "Variabla e pavarur është ajo që ne ndryshojmë për të parë efektin e saj te variabla e varur."
      }],
      "cases": [{
        "id": "case_p302_1",
        "title": "Gabimi i Interpretimit të të Dhënave",
        "scenario": "Një lajm në gazetë thekson: \"Studimi zbulon se njerëzit që pijnë shumë kafe rrojnë më gjatë. Kafeja të zgjat jetën!\" Studiuesit origjinalë thjesht kishin bërë një studim vëzhgimor duke i pyetur njerëzit sa kafe pijnë dhe i kishin ndjekur në kohë, pa izoluar variabla të tjera (si pasuria ose aksesi në kujdes shëndetësor). Çfarë gabimi thelbësor shkencor ka bërë gazetari?",
        "opts": ["Barazoi korrelacionin me shkakësinë", "Përdori një mostër shumë të vogël", "Manipuloi variablën e pavarur gabim", "Nuk fitoi miratim etik"],
        "correct": 0
      }]
    }]
  }, {
    "id": 6,
    "label": "Semestri VI",
    "courses": [{
      "id": "p303",
      "code": "PSIK 303",
      "title": "Psikodiagnostikë",
      "ects": 6,
      "prof": "Prof. Dr. B. Hoxha",
      "color": "from-orange-600 to-red-800",
      "desc": "Testimi psikologjik dhe matja e inteligjencës.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Testimi IQ — WAIS & WISC",
        "time": "60 min",
        "summary": "Testet e Wechsler.",
        "body": "### Testet e Wechsler\n- **WAIS** — Për të rritur\n- **WISC** — Për fëmijë\n\nMesatarja e IQ = 100, devijimi standard = 15.",
        "tags": ["WAIS", "WISC", "IQ"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Këshillimi Multikulturor",
        "time": "50 min",
        "summary": "Si të këshillojmë klientë nga prejardhje të ndryshme kulturore.",
        "body": "### Kompetenca Kulturore\nNjë këshillues efektiv duhet të jetë i vetëdijshëm për paragjykimet e tij, të njohë pikëpamjen e klientit dhe të përshtatë ndërhyrjet terapeutike duke respektuar normat dhe vlerat kulturore të klientit.",
        "tags": ["Kultura", "Këshillimi", "Diversiteti"]
      }],
      "cards": [{
        "q": "Sa është mesatarja e IQ?",
        "a": "100 (devijim 15)."
      }, {
        "q": "Çfarë është dëgjimi aktiv në këshillim?",
        "a": "Përqendrimi i plotë te klienti, pasqyrimi i ndjenjave dhe mungesa e ndërprerjes ose paragjykimit."
      }, {
        "q": "Çfarë nënkupton konfidencialiteti në këshillim?",
        "a": "Detyrimin etik të këshilluesit për të mos ndarë informacionin e klientit me të tjerë, përveç rasteve me rrezik jete."
      }],
      "quiz": [{
        "q": "Cili test mat IQ tek të rriturit?",
        "opts": ["WISC", "WAIS", "MMPI"],
        "ans": 1,
        "why": "WAIS (Wechsler Adult Intelligence Scale)."
      }, {
        "q": "Cili nga më poshtë është PËRJASHTIM etik për thyerjen e konfidencialitetit nga këshilluesi?",
        "opts": ["Klienti ka kryer një vjedhje të vogël", "Prindërit e klientit adult pyesin se si po shkon terapia", "Klienti përbën një rrezik të qartë dhe të menjëhershëm për të lënduar veten ose të tjerët", "Terapisti dëshiron t'i tregojë një shoku për një rast interesant"],
        "ans": 2,
        "why": "Rreziku i qartë për jetën e klientit apo të dikujt tjetër është baza kryesore për të thyer konfidencialitetin."
      }, {
        "q": "Qëndrimi ku këshilluesi pranon klientin pa e gjykuar, sipas Carl Rogers, quhet:",
        "opts": ["Empati", "Vlerësim Pozitiv i Pakushtëzuar", "Kongruencë", "Transferencë"],
        "ans": 1,
        "why": "Vlerësimi pozitiv i pakushtëzuar do të thotë pranim dhe mbështetje pa vendosur kushte morale."
      }],
      "cases": [{
        "id": "case_p303_1",
        "title": "Dilema e Konfidencialitetit",
        "scenario": "Gjatë një seance, një student universiteti thellësisht i dëshpëruar i tregon këshilluesit se po mendon seriozisht t'i japë fund jetës së tij atë mbrëmje. Ai tregon detaje specifike të planit të tij. Këshilluesi e di që klienti nuk dëshiron që familja apo dikush tjetër ta marrë vesh, pasi ata janë zotuar për konfidencialitet të plotë në kontratën e fillimit. Çfarë duhet të bëjë këshilluesi nga ana etike?",
        "opts": ["Të mbajë sekretin për të ruajtur besimin", "Të thyejë konfidencialitetin dhe të marrë masa emergjente për të mbrojtur jetën e klientit", "Të presë deri në seancën e ardhshme për të parë si do zhvillohet situata", "Ta përjashtojë klientin nga terapia"],
        "correct": 1
      }]
    }, {
      "id": "p304",
      "code": "PSIK 304",
      "title": "Punimi i Diplomës",
      "ects": 10,
      "prof": "Mentorët Akademikë",
      "color": "from-gray-600 to-gray-800",
      "desc": "Hulumtimi individual dhe shkrimi akademik sipas APA 7.",
      "chapters": [{
        "id": "c1",
        "n": 1,
        "title": "Referencimi APA 7",
        "time": "50 min",
        "summary": "Standardet e shkrimit akademik.",
        "body": "### Formati APA\nAmerican Psychological Association cakton standardet.\n\n### Citimi në Tekst\n(Mbiemri, Viti) — p.sh. (Krasniqi, 2024)\n\n### Lista e Referencave\nMbiemri, I. (Viti). *Titulli*. Shtëpia Botuese.",
        "tags": ["APA 7", "Citimi", "Referencat"]
      }, {
        "id": "c3",
        "n": 3,
        "title": "Menaxhimi i Konflikteve",
        "time": "55 min",
        "summary": "Si zgjidhen mosmarrëveshjet brenda organizatave.",
        "body": "### Strategjitë e Konfliktit\nEkzistojnë pesë stile kryesore të trajtimit të konfliktit: konkurrues, bashkëpunues, shmangës, akomodues dhe komprometues. Bashkëpunimi është shpesh stili që kërkon më shumë kohë por ofron zgjidhjet më \"fitore-fitore\".",
        "tags": ["Konflikti", "Organizata", "Lidershipi"]
      }],
      "cards": [{
        "q": "Cilin stil referencimi përdorin psikologët?",
        "a": "APA (American Psychological Association)."
      }, {
        "q": "Cili është fokusi i psikologjisë I/O (Industriale/Organizative)?",
        "a": "Studimi i sjelljes njerëzore në vendin e punës, rritja e produktivitetit dhe e mirëqenies së punonjësve."
      }, {
        "q": "Çfarë është \"Sindroma e Burnout\" (Ezaurimi profesional)?",
        "a": "Një gjendje shterrimi fizik, emocional dhe mendor shkaktuar nga stresi i zgjatur kronik në punë."
      }],
      "quiz": [{
        "q": "Si citohet saktë sipas APA?",
        "opts": ["(Krasniqi 2024)", "(Krasniqi, 2024)", "[Krasniqi]"],
        "ans": 1,
        "why": "Mbiemri, presje, viti."
      }, {
        "q": "Në teoritë e motivimit në punë, Teoria e Pritshmërisë nga Vroom-i thekson se motivimi varet nga:",
        "opts": ["Faktori higjienik dhe ai motivues", "Besimi se përpjekja çon në performancë dhe performanca shpërblehet", "Plotësimi i nevojave fiziologjike", "Krijimi i ekipeve vetë-drejtuese"],
        "ans": 1,
        "why": "Sipas Vroom, individët janë të motivuar kur besojnë (presin) se puna e tyre do të sjellë një rezultat të pëlqyeshëm."
      }, {
        "q": "Cili stil lidershipi përfshin shkëmbimin thellësisht frymëzues, ku lideri inkurajon inovacionin dhe merr parasysh nevojat individuale të çdo punonjësi?",
        "opts": ["Lidershipi Autokratik", "Lidershipi Transaksional", "Lidershipi Laissez-Faire", "Lidershipi Transformues"],
        "ans": 3,
        "why": "Liderët transformues ndryshojnë dhe frymëzojnë ndjekësit duke ngritur vlerat dhe moralin e tyre."
      }],
      "cases": [{
        "id": "case_p304_1",
        "title": "Problemi i Motivimit në Ekip",
        "scenario": "Në një kompani marketingu, një ekip i suksesshëm papritur shfaq rënie drastike të produktivitetit. Punonjësit vijnë vonë, ankohen vazhdimisht dhe cilësia e punës ka rënë. Duke hulumtuar situatën, psikologu organizativ zbulon se drejtuesi i ri i ka hequr të gjitha bonuset financiare dhe merr personalisht meritat për idetë e mira të punonjësve. Cila teori motivimi po thyhet në mënyrë flagrante këtu?",
        "opts": ["Teoria e Pritshmërisë e Vroom (Përpjekja nuk shpërblehet më)", "Stadi i parë i Eriksonit", "Kushtëzimi Klasik", "Teoria e Atashimit"],
        "correct": 0
      }]
    }]
  }]
}];

/* ──── Year-End Exams ──── */
const YEAR_EXAMS = {
  1: [{
    q: "Cila shkollë psikologjike përdori introspeksionin?",
    opts: ["Bihejviorizmi", "Strukturalizmi", "Humanizmi", "Gestalti"],
    ans: 1
  }, {
    q: "Cili neurotransmetues lidhet me shpërblimin?",
    opts: ["Serotonina", "GABA", "Dopamina", "Acetilkolina"],
    ans: 2
  }, {
    q: "Çfarë propozoi Descartes?",
    opts: ["Tabula Rasa", "Dualizmin trup-mendje", "Bihejviorizmin", "Psikonalizën"],
    ans: 1
  }, {
    q: "Në cilin stad të Piaget zhvillohet mendimi abstrakt?",
    opts: ["Sensomotor", "Paraoperacional", "Konkret", "Formal"],
    ans: 3
  }, {
    q: "Sa është kapaciteti i kujtesës afatshkurtër (STM)?",
    opts: ["3 elemente", "7 ± 2 elemente", "20 elemente", "Pa limit"],
    ans: 1
  }, {
    q: "Kush themeloi laboratorin e parë të psikologjisë?",
    opts: ["Freud", "Wundt", "Watson", "Skinner"],
    ans: 1
  }, {
    q: "Çfarë studion psikologjia kognitive?",
    opts: ["Shoqërinë", "Kujtesën dhe vëmendjen", "Çrregullimet", "Fëmijërinë"],
    ans: 1
  }, {
    q: "Çfarë do të thotë 'Tabula Rasa'?",
    opts: ["Mendja si fletë e bardhë", "Dualizmi", "Nëndoshëdija", "Instinktet"],
    ans: 0
  }, {
    q: "Cili stad i Piaget përfshin egoqendrizmin?",
    opts: ["Sensomotor", "Paraoperacional", "Konkret", "Formal"],
    ans: 1
  }, {
    q: "Modeli STM/LTM u krijua nga:",
    opts: ["Baddeley", "Ebbinghaus", "Atkinson & Shiffrin", "Miller"],
    ans: 2
  }],
  2: [{
    q: "Sa % e pjesëmarrësve shkuan deri në 450V te Milgrami?",
    opts: ["25%", "45%", "65%", "85%"],
    ans: 2
  }, {
    q: "Çfarë mat eksperimenti i Asch?",
    opts: ["Bindjen", "Konformizmin", "Agresionin", "Altruizmin"],
    ans: 1
  }, {
    q: "Çfarë është Anhedonia?",
    opts: ["Frikë e tepërt", "Humbja e kënaqësisë", "Halucinacione", "Pagjumësi"],
    ans: 1
  }, {
    q: "Cili manual përdoret për diagnozë?",
    opts: ["MMPI", "WAIS", "DSM-5", "APA"],
    ans: 2
  }, {
    q: "A provon korrelacioni shkakësi?",
    opts: ["Po, gjithmonë", "Jo, asnjëherë", "Vetëm nganjëherë", "Vetëm me r>0.9"],
    ans: 1
  }, {
    q: "Cila variabël manipulohet nga studiuesi?",
    opts: ["DV", "IV", "Konfuze", "Moderuese"],
    ans: 1
  }, {
    q: "Çfarë përfaqëson 'O' në OCEAN?",
    opts: ["Optimizëm", "Openness", "Obsesion", "Objektivitet"],
    ans: 1
  }, {
    q: "Cili tipar OCEAN lidhet me disiplinën?",
    opts: ["Agreeableness", "Neuroticism", "Conscientiousness", "Openness"],
    ans: 2
  }, {
    q: "Çrregullimi bipolar përfshin:",
    opts: ["Vetëm depresion", "Vetëm mani", "Luhatje mani-depresion", "Fobira"],
    ans: 2
  }, {
    q: "Çfarë është variabla e varur (DV)?",
    opts: ["Ajo që manipulohet", "Ajo që matet", "Ajo që kontrollohet", "Asnjëra"],
    ans: 1
  }]
};
const CS_YEARS = [{
  id: 1,
  label: 'Viti I',
  full: 'Viti i Parë',
  desc: 'Bazat e Programimit & Matematikës',
  semesters: [{
    id: 1,
    label: 'Semestri I',
    courses: [{
      id: 'cs101',
      code: 'CS 101',
      title: 'Hyrje në Programim',
      ects: 6,
      prof: 'Prof. Dr. A. Hoxha',
      color: 'from-cyan-600 to-blue-800',
      desc: 'Kuptimi i koncepteve bazë të programimit dhe logjikës kompjuterike nëpërmjet gjuhëve si C ose Python.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Hyrje në Algoritme',
        time: '45 min',
        summary: 'Konceptet bazë të algoritmeve.',
        body: '### Çfarë është një algoritm?\nNjë sekuencë hapash për të zgjidhur një problem.\n\n### Karakteristikat\n- Qartësi\n- Fundhmëri\n- Hyrje dhe Dalje',
        tags: ['Algoritme', 'Logjikë']
      }, {
        id: 'c2',
        n: 2,
        title: 'Variablat dhe Tipet e të Dhënave',
        time: '60 min',
        summary: 'Përdorimi i variablave në memorie.',
        body: '### Tipet Bazë\n- Integer\n- Float\n- String\n- Boolean\n\n### Deklarimi\nNë varësi të gjuhës, variablat kërkojnë tipizim statik ose dinamik.',
        tags: ['Variabla', 'Tipe']
      }],
      cards: [{
        q: 'Çfarë është një variabël?',
        a: 'Një vendndodhje në memorie për ruajtjen e të dhënave.'
      }, {
        q: 'Çfarë është një cikël (loop)?',
        a: 'Një strukturë kontrolli që përsërit një bllok kodesh.'
      }, {
        q: 'Çfarë është kompiluesi?',
        a: 'Një program që përkthen kodin burim në kod makine.'
      }],
      quiz: [{
        q: 'Cila strukturë përdoret për vendimmarrje?',
        opts: ['if/else', 'for', 'while'],
        ans: 0,
        why: 'if/else lejon ekzekutimin e kushtëzuar të kodit.'
      }, {
        q: 'Çfarë paraqet int në programim?',
        opts: ['Numër me presje', 'Numër i plotë', 'Tekst'],
        ans: 1,
        why: 'int është shkurtimi për integer (numër i plotë).'
      }, {
        q: 'Cili operator përdoret për mbledhje?',
        opts: ['*', '-', '+'],
        ans: 2,
        why: 'Operatori i mbledhjes është +.'
      }],
      cases: [{
        id: 'case1',
        title: 'Zhvillimi i një Llogaritësi',
        scenario: 'Klienti kërkon një program që mbledh dy numra të plotë dhe kthen rezultatin. Çfarë tipi variablash duhet të përdorni?',
        opts: ['String', 'Integer', 'Boolean', 'Float'],
        correct: 1
      }]
    }, {
      id: 'cs102',
      code: 'CS 102',
      title: 'Matematikë Diskrete',
      ects: 6,
      prof: 'Prof. Asoc. B. Leka',
      color: 'from-indigo-600 to-purple-800',
      desc: 'Studimi i strukturave matematikore që janë diskrete në vend të të qenurit të vazhdueshme.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Logjika Propozicionale',
        time: '50 min',
        summary: 'Studimi i propozimeve dhe vlerave të së vërtetës.',
        body: '### Propozimet\nNjë fjali deklartive që është e vërtetë ose e gabuar.\n\n### Lidhëzat\n- AND (Konjuksioni)\n- OR (Disjuksioni)\n- NOT (Mohimi)',
        tags: ['Logjikë', 'Propozime']
      }, {
        id: 'c2',
        n: 2,
        title: 'Teoria e Bashkësive',
        time: '55 min',
        summary: 'Studimi i bashkësive matematike.',
        body: '### Çfarë është një bashkësi?\nNjë koleksion elementesh.\n\n### Operacionet\n- Prerja\n- Bashkimi\n- Diferenca',
        tags: ['Bashkësi', 'Matematikë']
      }],
      cards: [{
        q: 'Çfarë është konjuksioni?',
        a: 'Lidhja "DHE" midis dy propozimeve (p ∧ q).'
      }, {
        q: 'Çfarë është një bashkësi e zbrazët?',
        a: 'Një bashkësi që nuk përmban asnjë element (∅).'
      }, {
        q: 'Çfarë është funksioni injektiv?',
        a: 'Një funksion ku elemente të ndryshëm kanë imazhe të ndryshme.'
      }],
      quiz: [{
        q: 'Cila nga këto NUK është lidhëz logjike?',
        opts: ['AND', 'MAYBE', 'OR', 'NOT'],
        ans: 1,
        why: 'MAYBE nuk është një lidhëz standarde në logjikën bivalente.'
      }, {
        q: 'Simboli ∪ çfarë përfaqëson?',
        opts: ['Prerjen', 'Bashkimin', 'Nënbashkësinë'],
        ans: 1,
        why: 'Simboli ∪ (Union) përfaqëson bashkimin e bashkësive.'
      }, {
        q: 'Sa nënbashkësi ka një bashkësi me n elemente?',
        opts: ['n^2', '2^n', 'n!'],
        ans: 1,
        why: 'Formula për numrin e nënbashkësive është 2^n.'
      }],
      cases: [{
        id: 'case1',
        title: 'Dizenjimi i Rrjetit',
        scenario: 'Duhet të lidhni n kompjuterë ku çdo kompjuter është i lidhur me çdo kompjuter tjetër. Çfarë strukture përdoret?',
        opts: ['Grafi i Plotë', 'Pemë Binare', 'Vektor', 'Listë'],
        correct: 0
      }]
    }]
  }, {
    id: 2,
    label: 'Semestri II',
    courses: [{
      id: 'cs103',
      code: 'CS 103',
      title: 'Struktura të Dhënave',
      ects: 6,
      prof: 'Prof. Dr. C. Deda',
      color: 'from-green-600 to-teal-800',
      desc: 'Mënyrat e organizimit dhe ruajtjes së të dhënave për qasje dhe modifikim efikas.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Strukturat Lineare',
        time: '60 min',
        summary: 'Vektorët (Arrays) dhe Listat e Lidhura.',
        body: '### Array\nStrukturë me gjatësi fikse dhe elemente të njëpasnjëshëm në memorie.\n\n### Linked List\nElemente të lidhura përmes pointerave, gjatësi dinamike.',
        tags: ['Array', 'Listë']
      }, {
        id: 'c2',
        n: 2,
        title: 'Stack dhe Queue',
        time: '45 min',
        summary: 'Strukturat LIFO dhe FIFO.',
        body: '### Stack (Pellgu)\nParimi LIFO (Last In First Out). Operacionet push dhe pop.\n\n### Queue (Radha)\nParimi FIFO (First In First Out). Operacionet enqueue dhe dequeue.',
        tags: ['Stack', 'Queue']
      }],
      cards: [{
        q: 'Cili është kompleksiteti i kërkimit në Array të pasortuar?',
        a: 'O(n).'
      }, {
        q: 'Çfarë parimi përdor Stack?',
        a: 'LIFO (Last In, First Out).'
      }, {
        q: 'Për çfarë përdoret një Hash Table?',
        a: 'Për akses të shpejtë në të dhëna bazuar në çelësa.'
      }],
      quiz: [{
        q: 'Cila strukturë lejon shtimin vetëm në fund dhe heqjen nga fillimi?',
        opts: ['Stack', 'Queue', 'Set'],
        ans: 1,
        why: 'Queue funksionon me parimin FIFO (First In First Out).'
      }, {
        q: 'Cila nga të mëposhtmet ka kompleksitet aksesimi O(1)?',
        opts: ['Linked List', 'Array (me indeks)', 'Binary Tree'],
        ans: 1,
        why: 'Arrayt lejojnë qasje direkte në memorie nëpërmjet indeksit.'
      }, {
        q: 'Çfarë strukture përdor undo/redo në një editor teksti?',
        opts: ['Stack', 'Queue', 'Graph'],
        ans: 0,
        why: 'Undo operacionet bazohen në parimin LIFO, për të cilin Stack është ideal.'
      }],
      cases: [{
        id: 'case1',
        title: 'Sistemi i Radhës së Printerit',
        scenario: 'Duhet të ndërtoni një sistem që menaxhon punët e dërguara në një printer. Cila strukturë është më e përshtatshme?',
        opts: ['Stack', 'Queue', 'Pemë', 'Graf'],
        correct: 1
      }]
    }, {
      id: 'cs104',
      code: 'CS 104',
      title: 'Algoritme',
      ects: 6,
      prof: 'Prof. Dr. D. Xhafa',
      color: 'from-red-600 to-orange-800',
      desc: 'Dizajni dhe analiza e algoritmeve të avancuara kompjuterike.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Analiza e Kompleksitetit',
        time: '60 min',
        summary: 'Notacioni Big-O.',
        body: '### Notacioni Asimptotik\nPërdoret për të shprehur kohën e ekzekutimit ose hapësirën e memories si funksion i madhësisë së inputit.\n\n### Raste: O(1), O(n), O(n^2), O(log n)',
        tags: ['Big-O', 'Analizë']
      }, {
        id: 'c2',
        n: 2,
        title: 'Algoritmet e Renditjes (Sorting)',
        time: '70 min',
        summary: 'Bubble, Merge dhe Quick Sort.',
        body: '### Merge Sort\nNdaj dhe sundo. Kompleksiteti i kohës O(n log n).\n\n### Quick Sort\nPërdor një element pivoti për particionimin e elementeve.',
        tags: ['Sort', 'Merge', 'Quick']
      }],
      cards: [{
        q: 'Çfarë përfaqëson O(1)?',
        a: 'Kompleksitet konstant.'
      }, {
        q: 'Cili është kompleksiteti i Binary Search?',
        a: 'O(log n).'
      }, {
        q: 'Çfarë është programimi dinamik?',
        a: 'Teknikë që zgjidh probleme duke ruajtur zgjidhjet e nën-problemeve të mbivendosura.'
      }],
      quiz: [{
        q: 'Cili nga algoritmet e mëposhtme ndjek qasjen Divide and Conquer?',
        opts: ['Bubble Sort', 'Merge Sort', 'Insertion Sort'],
        ans: 1,
        why: 'Merge Sort ndan vektorin në gjysmë, sorton gjysmat dhe pastaj i bashkon (merge).'
      }, {
        q: 'Sa është kompleksiteti më i keq për Quick Sort?',
        opts: ['O(n)', 'O(n log n)', 'O(n^2)'],
        ans: 2,
        why: 'Nëse zgjidhet pivoti më i keq çdo herë, koha është O(n^2).'
      }, {
        q: 'Cili algoritëm kërkimi kërkon listë të renditur paraprakisht?',
        opts: ['Linear Search', 'Binary Search', 'DFS'],
        ans: 1,
        why: 'Binary search bën krahasime me elementin e mesit, duke përjashtuar gjysmat vetëm te listat e renditura.'
      }],
      cases: [{
        id: 'case1',
        title: 'Optimizimi i Kërkimit',
        scenario: 'Keni një bazë të dhënash me 1 milion përdorues (të renditur alfabetikisht). Si do ta gjeni një përdorues në mënyrë më efikase?',
        opts: ['Kërkim Linear', 'Kërkim Binar', 'Kërkim në Thellësi', 'Bubble Sort'],
        correct: 1
      }]
    }]
  }]
}, {
  id: 2,
  label: 'Viti II',
  full: 'Viti i Dytë',
  desc: 'Sistemet & Zhvillimi i Softuerit',
  semesters: [{
    id: 3,
    label: 'Semestri III',
    courses: [{
      id: 'cs201',
      code: 'CS 201',
      title: 'Databaza',
      ects: 6,
      prof: 'Prof. Asoc. E. Gashi',
      color: 'from-blue-500 to-indigo-700',
      desc: 'Koncepte të bazave të të dhënave, modeli relacional, dhe gjuha SQL.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Modeli Relacional',
        time: '60 min',
        summary: 'Tabelat dhe çelësat kryesorë.',
        body: '### Tabelat\nTë dhënat ruhen në struktura dypërmasore (rreshta dhe kolona).\n\n### Primary Key\nNjë identifikues unik për çdo rresht në tabelë.',
        tags: ['Relacionale', 'SQL']
      }, {
        id: 'c2',
        n: 2,
        title: 'Gjuha SQL',
        time: '75 min',
        summary: 'Query-të DDL dhe DML.',
        body: '### DDL (Data Definition Language)\nCREATE, ALTER, DROP.\n\n### DML (Data Manipulation Language)\nSELECT, INSERT, UPDATE, DELETE.',
        tags: ['SQL', 'Query']
      }],
      cards: [{
        q: 'Çfarë është një Primary Key?',
        a: 'Identifikues unik i rreshtit në një tabelë.'
      }, {
        q: 'Për çfarë përdoret klauzola JOIN?',
        a: 'Për të lidhur rreshtat nga dy ose më shumë tabela bazuar në një kolonë të përbashkët.'
      }, {
        q: 'Çfarë është procesi i normalizimit?',
        a: 'Organizimi i të dhënave për të shmangur dublikimin (redundancën).'
      }],
      quiz: [{
        q: 'Cila komandë përdoret për të lexuar të dhëna?',
        opts: ['UPDATE', 'SELECT', 'READ', 'GET'],
        ans: 1,
        why: 'SELECT përdoret për tërheqjen e të dhënave nga databaza.'
      }, {
        q: 'Çfarë përfaqëson SQL?',
        opts: ['Structured Query Language', 'Simple Question Language', 'Standard Query Logic'],
        ans: 0,
        why: 'SQL qëndron për Structured Query Language.'
      }, {
        q: 'Cili lloj JOIN kthen vetëm rreshtat që kanë vlerë të përbashkët në të dy tabelat?',
        opts: ['LEFT JOIN', 'INNER JOIN', 'RIGHT JOIN'],
        ans: 1,
        why: 'INNER JOIN përputh të dhënat që ekzistojnë te të dyja anët.'
      }],
      cases: [{
        id: 'case1',
        title: 'Dizajni i një Dyqani Online',
        scenario: 'Duhet të mbani një lidhje ku një Përdorues mund të bëjë shumë Porosi, dhe një Porosi i përket vetëm një Përdoruesi. Çfarë relacioni është ky?',
        opts: ['1-to-1', '1-to-Many', 'Many-to-Many', 'Asnjëra'],
        correct: 1
      }]
    }, {
      id: 'cs202',
      code: 'CS 202',
      title: 'Rrjeta Kompjuterike',
      ects: 6,
      prof: 'Prof. Dr. F. Koka',
      color: 'from-yellow-500 to-amber-700',
      desc: 'Kuptimi i arkitekturës, protokolleve dhe teknologjive të rrjeteve komunikuese.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Modeli OSI',
        time: '60 min',
        summary: 'Shtresat e komunikimit në rrjet.',
        body: '### 7 Shtresat OSI\n1. Physical\n2. Data Link\n3. Network\n4. Transport\n5. Session\n6. Presentation\n7. Application',
        tags: ['OSI', 'Rrjete']
      }, {
        id: 'c2',
        n: 2,
        title: 'Protokollet TCP/IP',
        time: '50 min',
        summary: 'Protokollet kryesore të internetit.',
        body: '### TCP (Transmission Control Protocol)\nKrijon lidhje të besueshme.\n\n### UDP (User Datagram Protocol)\nKomunikim i shpejtë, i pabesueshëm (p.sh. për video streaming).',
        tags: ['TCP', 'IP']
      }],
      cards: [{
        q: 'Sa shtresa ka modeli OSI?',
        a: '7 shtresa.'
      }, {
        q: 'Cili protokoll merret me caktimin e IP adresave?',
        a: 'DHCP.'
      }, {
        q: 'Për çfarë shërben DNS?',
        a: 'Përkthen emrat e domaineve në adresa IP.'
      }],
      quiz: [{
        q: 'Cili port përdoret standardisht për HTTP?',
        opts: ['21', '443', '80', '22'],
        ans: 2,
        why: 'Porti 80 përdoret për HTTP, ndërsa 443 për HTTPS.'
      }, {
        q: 'Në cilën shtresë OSI vepron një Router?',
        opts: ['Shtresa e Rrjetit (Network)', 'Shtresa Fizike', 'Shtresa e Aplikimit'],
        ans: 0,
        why: 'Routerat operojnë në shtresën 3 të modelit OSI (Network layer).'
      }, {
        q: 'Cila është adresa IP e Loopback (localhost)?',
        opts: ['192.168.1.1', '127.0.0.1', '255.255.255.0'],
        ans: 1,
        why: '127.0.0.1 njihet standardisht si localhost.'
      }],
      cases: [{
        id: 'case1',
        title: 'Zgjidhja e Protokollit',
        scenario: 'Po zhvilloni një lojë multiplayer në kohë reale. Çfarë protokolli duhet të përdorni për transmetimin e pozicioneve të lojtarëve?',
        opts: ['TCP', 'HTTP', 'UDP', 'FTP'],
        correct: 2
      }]
    }]
  }, {
    id: 4,
    label: 'Semestri IV',
    courses: [{
      id: 'cs203',
      code: 'CS 203',
      title: 'Inxhinieria e Softuerit',
      ects: 6,
      prof: 'Prof. Asoc. G. Malaj',
      color: 'from-emerald-500 to-green-700',
      desc: 'Cikli i jetës së zhvillimit të softuerit, metodologjitë Agile dhe dizajn patern.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'SDLC dhe Metodologjitë',
        time: '60 min',
        summary: 'Software Development Life Cycle.',
        body: '### Waterfall\nProces linear, fazë pas faze.\n\n### Agile\nQasje iterative, e bazuar në feedback të vazhdueshëm. Sprint-e të shkurtra.',
        tags: ['Agile', 'SDLC']
      }, {
        id: 'c2',
        n: 2,
        title: 'Dizajn Paternet',
        time: '70 min',
        summary: 'Zgjidhje të përbashkëta për probleme klasike.',
        body: '### Singleton\nVetëm një instancë e klasës.\n\n### Factory Method\nKrijimi i objekteve pa specifikuar klasën e saktë.',
        tags: ['Design', 'Patterns']
      }],
      cards: [{
        q: 'Çfarë është një Sprint në Scrum?',
        a: 'Një cikël i shkurtër zhvillimi, zakonisht 2-4 javë.'
      }, {
        q: 'Çfarë do të thotë UML?',
        a: 'Unified Modeling Language.'
      }, {
        q: 'Cili është qëllimi i Model-View-Controller (MVC)?',
        a: 'Ndarja e logjikës së aplikacionit nga ndërfaqja e përdoruesit.'
      }],
      quiz: [{
        q: 'Cila metodologji bazohet në qasje strikte, sekuenciale?',
        opts: ['Agile', 'Scrum', 'Waterfall', 'Kanban'],
        ans: 2,
        why: 'Modeli ujëvarë (Waterfall) ekzekutohet strikt fazë pas faze.'
      }, {
        q: 'Për çfarë shërben UML?',
        opts: ['Për të kompiluar kodin', 'Për të modeluar vizualisht sisteme softuerike', 'Për të testuar automatikisht'],
        ans: 1,
        why: 'UML është një gjuhë standarde për modelim vizual.'
      }, {
        q: 'Cili dizajn patern garanton ekzistencën e vetëm një instance?',
        opts: ['Factory', 'Singleton', 'Observer'],
        ans: 1,
        why: 'Singleton patern kufizon një klasë në një instancë unike.'
      }],
      cases: [{
        id: 'case1',
        title: 'Menaxhimi i Ekipit',
        scenario: 'Keni një ekip që kërkon lëshim funksionesh të reja çdo 2 javë dhe ndryshime të vazhdueshme kërkesash. Çfarë metodologjie do zgjidhni?',
        opts: ['Agile (Scrum)', 'Waterfall', 'V-Model', 'Spiral'],
        correct: 0
      }]
    }, {
      id: 'cs204',
      code: 'CS 204',
      title: 'Sisteme Operative',
      ects: 6,
      prof: 'Prof. Dr. H. Zeqiri',
      color: 'from-gray-600 to-slate-800',
      desc: 'Parimet bazë të sistemeve operative, menaxhimi i memories dhe proceseve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Menaxhimi i Proceseve',
        time: '55 min',
        summary: 'Threads, procese dhe skedulimi.',
        body: '### Procesi vs Thread\nProcesi ka hapësirën e vet të memories, Thread ndan memorien e procesit mëmë.\n\n### Skedulimi (Scheduling)\nAlgoritmet si Round Robin, FCFS.',
        tags: ['Procese', 'OS']
      }, {
        id: 'c2',
        n: 2,
        title: 'Menaxhimi i Memories',
        time: '65 min',
        summary: 'Paging dhe Memoria Virtuale.',
        body: '### Memoria Virtuale\nIluzion i një memorie më të madhe se RAM-i fizik duke përdorur diskun.\n\n### Paging\nNdarja e memories në faqe me madhësi fikse për të shmangur fragmentimin e jashtëm.',
        tags: ['Memory', 'Paging']
      }],
      cards: [{
        q: 'Çfarë është një Kernel?',
        a: 'Pjesa qendrore e OS që menaxhon resurset.'
      }, {
        q: 'Çfarë është një Deadlock?',
        a: 'Një situatë ku dy a më shumë procese bllokojnë njëri-tjetrin duke pritur resurse.'
      }, {
        q: 'Çfarë është Memoria Virtuale?',
        a: 'Teknikë që zgjeron kapacitetin e RAM-it duke përdorur hapësirë në disk.'
      }],
      quiz: [{
        q: 'Cili algoritm skedulimi përdor kuantume kohore të barabarta?',
        opts: ['Round Robin', 'FCFS', 'SJF'],
        ans: 0,
        why: 'Round Robin u jep të gjitha proceseve një interval kohor (time quantum).'
      }, {
        q: 'Kush e bën ndërlidhjen mes hardware dhe software?',
        opts: ['Kompiluesi', 'Sistemi Operativ (Kerneli)', 'Gjuha e Programimit'],
        ans: 1,
        why: 'Kerneli i OS operon drejtpërdrejt me hardware-in dhe shërben si ndërmjetës.'
      }, {
        q: 'Cili është problemi kryesor që zgjidh algoritmi i Paging?',
        opts: ['Fragmentimin e jashtëm', 'Fragmentimin e brendshëm', 'Shpejtësinë e procesorit'],
        ans: 0,
        why: 'Paging zgjidh fragmentimin e jashtëm duke mos kërkuar hapësira fqinje memorje.'
      }],
      cases: [{
        id: 'case1',
        title: 'Zgjidhja e Bllokimit (Deadlock)',
        scenario: 'Procesi A mban Resursin 1 dhe kërkon Resursin 2. Procesi B mban Resursin 2 dhe kërkon Resursin 1. Kjo situatë njihet si:',
        opts: ['Starvation', 'Race Condition', 'Deadlock', 'Paging'],
        correct: 2
      }]
    }]
  }]
}, {
  id: 3,
  label: 'Viti III',
  full: 'Viti i Tretë',
  desc: 'Specializimi & Diploma',
  semesters: [{
    id: 5,
    label: 'Semestri V',
    courses: [{
      id: 'cs301',
      code: 'CS 301',
      title: 'Inteligjenca Artificiale',
      ects: 6,
      prof: 'Prof. Dr. I. Jashari',
      color: 'from-purple-600 to-fuchsia-800',
      desc: 'Koncepte të AI, Machine Learning, dhe rrjetet neurale.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Bazat e Machine Learning',
        time: '65 min',
        summary: 'Të mësuarit e mbikëqyrur vs të pambikëqyrur.',
        body: '### Supervised Learning\nModeli mëson nga të dhëna të etiketuara (labels).\n\n### Unsupervised Learning\nModeli gjen struktura të fshehura në të dhëna të paetiketuara (p.sh. Clustering).',
        tags: ['ML', 'AI']
      }, {
        id: 'c2',
        n: 2,
        title: 'Rrjetet Neurale',
        time: '80 min',
        summary: 'Arkitektura bazë dhe Backpropagation.',
        body: '### Neuroni Artificial\nMerr inpute, aplikon pesha, bën shumën dhe kalon në funksion aktivizimi.\n\n### Backpropagation\nAlgoritmi kryesor për përditësimin e peshave duke zvogëluar gabimin.',
        tags: ['Neural', 'Networks']
      }],
      cards: [{
        q: 'Çfarë është Supervised Learning?',
        a: 'Trajnim i një modeli me inpute dhe outpute të njohura (labels).'
      }, {
        q: 'Për çfarë shërben një funksion aktivizimi?',
        a: 'Për të shtuar jo-linearitet në një rrjet neural (p.sh. ReLU).'
      }, {
        q: 'Çfarë është Overfitting?',
        a: 'Kur modeli mëson përmendësh të dhënat e trajnimit, por dështon në të dhëna të reja.'
      }],
      quiz: [{
        q: 'Cila metodë është pjesë e Unsupervised Learning?',
        opts: ['Regresioni Linear', 'Klasifikimi', 'Clustering (Grupimi)'],
        ans: 2,
        why: 'Clustering bëhet mbi të dhëna të paetiketuara.'
      }, {
        q: 'Cili funksion aktivizimi kthen vlera ndërmjet 0 dhe 1?',
        opts: ['ReLU', 'Sigmoid', 'Tanh'],
        ans: 1,
        why: 'Sigmoid ruan outputin në rangun [0, 1].'
      }, {
        q: 'Kur përdorim funksionin e humbjes (Loss Function)?',
        opts: ['Për të llogaritur gabimin e modelit', 'Për të shfaqur grafikë', 'Për të mbledhur të dhëna'],
        ans: 0,
        why: 'Loss function përdoret për matjen dhe minimizimin e gabimit.'
      }],
      cases: [{
        id: 'case1',
        title: 'Sistemi i Rekomandimit',
        scenario: 'Po ndërtoni një sistem si Netflix që krahason historikun e përdoruesve për të sugjeruar filma të ngjashëm. Çfarë metode rekomandohet?',
        opts: ['K-Means Clustering', 'Collaborative Filtering', 'Regresion Linear', 'Decision Tree'],
        correct: 1
      }]
    }, {
      id: 'cs302',
      code: 'CS 302',
      title: 'Siguria Kibernetike',
      ects: 6,
      prof: 'Prof. Asoc. K. Vila',
      color: 'from-red-700 to-rose-900',
      desc: 'Kriptografia, siguria e rrjeteve dhe mbrojtja e sistemeve kompjuterike.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Kriptografia Bazë',
        time: '60 min',
        summary: 'Kriptimi Simetrik dhe Asimetrik.',
        body: '### Simetrik\nPërdor të njëjtin çelës për kriptim dhe dekriptim (p.sh. AES).\n\n### Asimetrik\nPërdor një çift çelësash: Publik (për kriptim) dhe Privat (për dekriptim, p.sh. RSA).',
        tags: ['Kriptografi', 'RSA']
      }, {
        id: 'c2',
        n: 2,
        title: 'Siguria e Rrjetit dhe Sulmet',
        time: '70 min',
        summary: 'Firewalls dhe llojet e sulmeve.',
        body: '### Llojet e Sulmeve\nPhishing, DDoS, SQL Injection.\n\n### Firewall\nNjë sistem sigurie që monitoron dhe kontrollon trafikun hyrës dhe dalës.',
        tags: ['Security', 'Firewall']
      }],
      cards: [{
        q: 'Çfarë është një sulm DDoS?',
        a: 'Sulm i shpërndarë për të mbingarkuar një shërbim, duke e bërë të paqasshëm.'
      }, {
        q: 'Cili është thelbi i Kriptografisë Asimetrike?',
        a: 'Përdorimi i dy çelësave të ndryshëm (publik dhe privat).'
      }, {
        q: 'Çfarë është Hashing?',
        a: 'Proces një-drejtimësh i konvertimit të të dhënave në një string fiks (p.sh. SHA-256).'
      }],
      quiz: [{
        q: 'Cili nga këto është sulm që manipulon bazën e të dhënave?',
        opts: ['DDoS', 'SQL Injection', 'Phishing'],
        ans: 1,
        why: 'SQL Injection fut kod SQL malinj brenda queries.'
      }, {
        q: 'Kush mban vetinë "një-drejtimëshe"?',
        opts: ['AES', 'RSA', 'Hashing (SHA)'],
        ans: 2,
        why: 'Hash-et janë irreversible (një-drejtimëshe).'
      }, {
        q: 'Për çfarë përdoret HTTPS?',
        opts: ['Për dizajn webi', 'Për komunikim të enkriptuar web', 'Për email'],
        ans: 1,
        why: 'HTTPS përdor TLS/SSL për të mbrojtur komunikimin në internet.'
      }],
      cases: [{
        id: 'case1',
        title: 'Mbrojtja e Fjalëkalimeve',
        scenario: 'Si duhet të ruhen fjalëkalimet e përdoruesve në një bazë të dhënash me qëllim që të jenë të sigurta edhe nëse databaza vidhet?',
        opts: ['Tekst i thjeshtë (Plaintext)', 'Të enkriptuara me çelës simetrik', 'Të hashuara (Salt & Hash)', 'Në dokument .txt'],
        correct: 2
      }]
    }]
  }, {
    id: 6,
    label: 'Semestri VI',
    courses: [{
      id: 'cs303',
      code: 'CS 303',
      title: 'Zhvillimi Web',
      ects: 6,
      prof: 'Prof. Dr. L. Hyseni',
      color: 'from-pink-500 to-rose-700',
      desc: 'Krijimi i aplikacioneve moderne Web me teknologji front-end dhe back-end.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Front-end Technologies',
        time: '55 min',
        summary: 'HTML, CSS, dhe JavaScript.',
        body: '### Struktura dhe Stili\nHTML për strukturën. CSS për pamjen.\n\n### Interaktiviteti\nJavaScript për logjikën dhe manipulimin e DOM-it.',
        tags: ['HTML', 'JS']
      }, {
        id: 'c2',
        n: 2,
        title: 'Back-end dhe API',
        time: '65 min',
        summary: 'Ndërtimi i REST API-ve.',
        body: '### RESTful APIs\nPërdorin metodat HTTP: GET, POST, PUT, DELETE për të manipuluar burimet.\n\n### Formati\nJSON (JavaScript Object Notation) është standardi de-facto i dërgimit të të dhënave.',
        tags: ['API', 'Backend']
      }],
      cards: [{
        q: 'Çfarë përfaqëson DOM?',
        a: 'Document Object Model.'
      }, {
        q: 'Cila metodë HTTP përdoret për të shtuar të dhëna të reja?',
        a: 'POST.'
      }, {
        q: 'Çfarë është React?',
        a: 'Një librari JavaScript për ndërtimin e ndërfaqeve të përdoruesit.'
      }],
      quiz: [{
        q: 'Kush kontrollon pamjen vizuale të një faqeje?',
        opts: ['HTML', 'CSS', 'JavaScript', 'SQL'],
        ans: 1,
        why: 'CSS kujdeset për stilizimin.'
      }, {
        q: 'Në arkitekturën REST, cila metodë bën fshirjen?',
        opts: ['GET', 'POST', 'DELETE', 'REMOVE'],
        ans: 2,
        why: 'DELETE është metoda standarde për fshirje.'
      }, {
        q: 'Çfarë formati është kryesisht i popullarizuar për APIs sot?',
        opts: ['XML', 'YAML', 'JSON'],
        ans: 2,
        why: 'JSON përdoret kudo për shkak të thjeshtësisë.'
      }],
      cases: [{
        id: 'case1',
        title: 'Dizajni i një API-je',
        scenario: 'Po zhvilloni një API për shfaqjen e lajmeve. Cila rrugë dhe metodë është më e përshtatshmja për të marrë listën e lajmeve?',
        opts: ['GET /news', 'POST /news', 'DELETE /news', 'GET /getNews'],
        correct: 0
      }]
    }, {
      id: 'cs304',
      code: 'CS 304',
      title: 'Punimi i Diplomës',
      ects: 6,
      prof: 'Mentori',
      color: 'from-gray-700 to-black',
      desc: 'Projekt kërkimor ose zhvillim i një sistemi kompleks për përfundimin e studimeve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Metodologjia e Kërkimit',
        time: '45 min',
        summary: 'Rishikimi i literaturës dhe metodat e mbledhjes së të dhënave.',
        body: '### Rishikimi\nAnaliza e gjendjes ekzistuese të problemit.\n\n### Zgjidhja\nPropozimi inovativ ose zhvillimi i softuerit.',
        tags: ['Kërkim', 'Metodologji']
      }, {
        id: 'c2',
        n: 2,
        title: 'Prezantimi dhe Dokumentimi',
        time: '50 min',
        summary: 'Përgatitja e tezës finale.',
        body: '### Formati\nHyrje, Metodologji, Zbatim, Rezultate, Konkluzione.\n\n### Mbrojtja\nPrezantimi përpara komisionit vlerësues me anë të slideve.',
        tags: ['Tezë', 'Prezantim']
      }],
      cards: [{
        q: 'Kush e ndihmon studentin në temën e diplomës?',
        a: 'Mentori/Udhëheqësi i temës.'
      }, {
        q: 'Çfarë vërteton punimi i diplomës?',
        a: 'Aftësinë e studentit për të zgjidhur një problem kompleks në mënyrë të pavarur.'
      }, {
        q: 'Cili është hapi i fundit?',
        a: 'Mbrojtja e temës përpara një komisioni.'
      }],
      quiz: [{
        q: 'Në cilin seksion shkruhen teknologjitë dhe kodet e përdorura?',
        opts: ['Hyrja', 'Implementimi/Zbatimi', 'Përfundimet'],
        ans: 1,
        why: 'Zbatimi përmban detajet inxhinierike.'
      }, {
        q: 'Çfarë përfshihet në "Rishikimin e Literaturës"?',
        opts: ['Analizë e punimeve të mëparshme', 'Kodi Burimor', 'Falënderimet'],
        ans: 0,
        why: 'Literature Review krahason zgjidhjet ekzistuese.'
      }, {
        q: 'Sa minuta zakonisht zgjat prezantimi (mbrojtja)?',
        opts: ['3 orë', '10-15 minuta', '5 minuta'],
        ans: 1,
        why: 'Standardi është rreth 10-15 minuta për prezantim.'
      }],
      cases: [{
        id: 'case1',
        title: 'Strukturimi i Projektit',
        scenario: 'Gjatë mbrojtjes së diplomës, një profesor ju pyet "Pse e zgjodhët këtë metodologji ndaj opsioneve të tjera?". Ku duhet ta kishit shkruar përgjigjen?',
        opts: ['Në Hyrje', 'Në seksionin Metodologjia/Zgjedhjet e Dizajnit', 'Në Konkluzione', 'Në Shtojca (Appendix)'],
        correct: 1
      }]
    }]
  }]
}];
const CS_YEAR_EXAMS = {
  1: [{
    q: 'Çfarë përfaqëson shkurtesa CPU?',
    opts: ['Central Processing Unit', 'Computer Personal Unit', 'Central Print Unit', 'Control Power Unit'],
    ans: 0
  }, {
    q: 'Cili është një tip i të dhënave parësor (primitive)?',
    opts: ['Listë', 'Integer', 'Graf', 'Pemë'],
    ans: 1
  }, {
    q: 'Kush e përkthen gjuhën e nivelit të lartë në kod makine?',
    opts: ['Kompiluesi/Interpretuesi', 'Sistemi Operativ', 'Procesori', 'Memorja RAM'],
    ans: 0
  }, {
    q: 'Çfarë do të thotë lidhëza logjike ∧ (AND)?',
    opts: ['Njëra duhet të jetë e vërtetë', 'Të dyja duhet të jenë të vërteta', 'Mohim', 'Asnjëra'],
    ans: 1
  }, {
    q: 'Si quhet procesi i gjetjes së gabimeve në kod?',
    opts: ['Kompilim', 'Debugging', 'Ekzekutim', 'Deployment'],
    ans: 1
  }, {
    q: 'Në strukturën Stack cili element hiqet i pari?',
    opts: ['I fundit i futur (LIFO)', 'I pari i futur (FIFO)', 'Në mes', 'Sipas alfabetit'],
    ans: 0
  }, {
    q: 'Çfarë notacioni përdoret për të përshkruar kohën e ekzekutimit të algoritmeve?',
    opts: ['Notacioni Big-O', 'UML', 'ER-Diagram', 'OSI Model'],
    ans: 0
  }, {
    q: 'Cili nga këto është algoritëm për sortim?',
    opts: ['Binary Search', 'Dijkstra', 'Merge Sort', 'BFS'],
    ans: 2
  }, {
    q: 'Cili tip i memories është i humbur (volatile) kur mbyllim kompjuterin?',
    opts: ['Hard Disku', 'RAM', 'ROM', 'Flash Drive'],
    ans: 1
  }, {
    q: 'Kush përdoret për të deklaruar një variabël në shumë gjuhë?',
    opts: ['var/let', 'if/else', 'function', 'import'],
    ans: 0
  }],
  2: [{
    q: 'Çfarë komande në SQL përdoret për të shtuar rreshta të rinj?',
    opts: ['SELECT', 'INSERT INTO', 'UPDATE', 'DELETE'],
    ans: 1
  }, {
    q: 'Cili është çelësi që lidh dy tabela në SQL?',
    opts: ['Primary Key', 'Foreign Key', 'Unique Key', 'Super Key'],
    ans: 1
  }, {
    q: 'Në cilën shtresë OSI bëhet rutimi i IP adresave?',
    opts: ['Physical', 'Data Link', 'Network', 'Application'],
    ans: 2
  }, {
    q: 'Protokolli TCP është i njohur për:',
    opts: ['Mungesën e kontrollit të lidhjes', 'Transmetim të pabesueshëm', 'Krijimin e lidhjes së besueshme (Handshake)', 'Shpejtësi ekstreme pa konfirmim'],
    ans: 2
  }, {
    q: 'Çfarë përshkruan procesi i Normalizimit?',
    opts: ['Ndarja e bazës së të dhënave për të minimizuar redundancën', 'Kompilimi i kodit', 'Konfigurimi i Routerit', 'Testimi i rrjetit'],
    ans: 0
  }, {
    q: 'Cikli i zhvillimit të softuerit njihet si:',
    opts: ['OSI', 'SDLC', 'TCP/IP', 'MVC'],
    ans: 1
  }, {
    q: 'Cila arkitekturë ndan logjikën, pamjen dhe të dhënat?',
    opts: ['MVC (Model-View-Controller)', 'Client-Server', 'Peer-to-Peer', 'Singleton'],
    ans: 0
  }, {
    q: 'Memory Paging bëhet nga:',
    opts: ['Procesori (Hardware)', 'Sistemi Operativ', 'Gjuha e Programimit (Garbage Collector)', 'Aplikacioni i Përdoruesit'],
    ans: 1
  }, {
    q: 'Një Thread është:',
    opts: ['Sistem i veçantë operativ', 'Njësia më e vogël e ekzekutimit brenda një procesi', 'Një lloj memorie', 'Një program antivirus'],
    ans: 1
  }, {
    q: 'Cila metodologji zhvillimi përdor cikle të shkurtra 2-4 javore (Sprints)?',
    opts: ['Waterfall', 'V-Model', 'Agile (Scrum)', 'Spiral'],
    ans: 2
  }],
  3: [{
    q: 'Çfarë synon Machine Learning?',
    opts: ['Zëvendësimin e harduerit', 'Të mësojë modelin nga të dhënat për të bërë parashikime', 'Të kompilojë kode shpejt', 'Të enkriptojë disqet'],
    ans: 1
  }, {
    q: 'Një rrjet neural është i inspiruar nga:',
    opts: ['Lidhjet fizike të internetit', 'Truri i njeriut (neuronet dhe sinapset)', 'Modelet relacionale të databazave', 'Modeli OSI'],
    ans: 1
  }, {
    q: 'Cili protokoll mbron komunikimet web nga përgjimet?',
    opts: ['HTTP', 'FTP', 'HTTPS (TLS/SSL)', 'Telnet'],
    ans: 2
  }, {
    q: 'Çelësi Publik në kriptografinë asimetrike përdoret për:',
    opts: ['Dekriptim nga të gjithë', 'Enkriptim të mesazhit para se të dërgohet', 'Fshirjen e mesazhit', 'Shpërndarjen e virusit'],
    ans: 1
  }, {
    q: 'Cili është funksioni i një Firewall-i?',
    opts: ['Përshpejtimi i kompjuterit', 'Mbrojtja duke bllokuar trafikun e paautorizuar', 'Mbikëqyrja e gabimeve të kodit', 'Ftohja e procesorit'],
    ans: 1
  }, {
    q: 'Çfarë gjuhe programimi funksionon në shfletues (browser)?',
    opts: ['C++', 'Python', 'JavaScript', 'Java'],
    ans: 2
  }, {
    q: 'Çfarë domethënie ka REST në Web APIs?',
    opts: ['Resting State', 'Representational State Transfer', 'Remote Execution System Terminal', 'Routing Error System'],
    ans: 1
  }, {
    q: 'Në çfarë formati kthehen zakonisht të dhënat nga një REST API?',
    opts: ['XML ose JSON', 'HTML', 'CSS', 'Binare .exe'],
    ans: 0
  }, {
    q: 'Cila është tema e diplomës?',
    opts: ['Një provim standard me 100 pyetje', 'Një punim kërkimor ose projekt përfundimtar i pavarur', 'Një libër i ri nga studenti', 'Praktika profesionale'],
    ans: 1
  }, {
    q: 'Cili sulm konsiston në mashtrimin e përdoruesit përmes emaileve të rreme?',
    opts: ['DDoS', 'SQL Injection', 'Phishing', 'Buffer Overflow'],
    ans: 2
  }]
};
const MED_YEARS = [{
  id: 1,
  label: 'Viti I',
  full: 'Viti i Parë',
  desc: 'Shkencat Bazike Mjekësore',
  semesters: [{
    id: 1,
    label: 'Semestri I',
    courses: [{
      id: 'med101',
      code: 'MED 101',
      title: 'Anatomia Njerëzore',
      ects: 7,
      prof: 'Prof. Dr. B. Krasniqi',
      color: 'from-rose-600 to-red-800',
      desc: 'Hyrje në anatominë e trupit të njeriut.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Anatomia e Përgjithshme',
        time: '45 min',
        summary: 'Konceptet bazë.',
        body: '### Anatomia\nSistemet kryesore...',
        tags: ['Anatomi']
      }, {
        id: 'c2',
        n: 2,
        title: 'Sistemi Skeletor',
        time: '45 min',
        summary: 'Kockat e trupit.',
        body: '### Kockat\nSkeleti aksial dhe apendikular.',
        tags: ['Skeleti']
      }],
      cards: [{
        q: 'Sa kocka ka në trupin e njeriut të rritur?',
        a: '206 kocka.'
      }, {
        q: 'Cila është kocka më e gjatë?',
        a: 'Femuri.'
      }, {
        q: 'Çfarë është periosteumi?',
        a: 'Shtresa mbrojtëse rreth kockës.'
      }],
      quiz: [{
        q: 'Cila kockë ndodhet në parakrah?',
        opts: ['Femuri', 'Tibia', 'Radius', 'Sternumi'],
        ans: 2,
        why: 'Radius dhe ulna janë kockat e parakrahut.'
      }, {
        q: 'Sa rruaza ka kolona vertebrale?',
        opts: ['33', '20', '24', '30'],
        ans: 0,
        why: 'Ka mesatarisht 33 rruaza.'
      }, {
        q: 'Si quhet muskuli i zemrës?',
        opts: ['Skeletor', 'Lëmuar', 'Miokard', 'Perikard'],
        ans: 2,
        why: 'Miokardi është shtresa muskulore e zemrës.'
      }],
      cases: [{
        id: 'case1',
        title: 'Thyerja e Femurit',
        scenario: 'Një pacient 60 vjeç vjen me dhimbje të fortë pas rënies...',
        opts: ['Fiksim i brendshëm', 'Amputim', 'Allçi', 'Fasha'],
        correct: 0
      }]
    }, {
      id: 'med102',
      code: 'MED 102',
      title: 'Biokimia Mjekësore',
      ects: 6,
      prof: 'Prof. Asoc. A. Hoxha',
      color: 'from-blue-600 to-indigo-800',
      desc: 'Proceset kimike në organizëm.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Metabolizmi',
        time: '45 min',
        summary: 'Metabolizmi i karbohidrateve.',
        body: '### Glikoliza\nProcesi i shpërbërjes së glukozës...',
        tags: ['Metabolizmi']
      }, {
        id: 'c2',
        n: 2,
        title: 'Enzimat',
        time: '50 min',
        summary: 'Katalizatorët biologjikë.',
        body: '### Enzimat\nProteina që përshpejtojnë reaksionet...',
        tags: ['Enzimat']
      }],
      cards: [{
        q: 'Çfarë është ATP?',
        a: 'Burimi kryesor i energjisë qelizore.'
      }, {
        q: 'Ku ndodh glikoliza?',
        a: 'Në citoplazmë.'
      }, {
        q: 'Cila vitaminë mungon në skorbut?',
        a: 'Vitamina C.'
      }],
      quiz: [{
        q: 'Cili proces prodhon më shumë ATP?',
        opts: ['Glikoliza', 'Cikli i Krebsit', 'Zinxhiri i transportit të elektroneve', 'Fermentimi'],
        ans: 2,
        why: 'Zinxhiri prodhon rreth 34 ATP.'
      }, {
        q: 'Nga çfarë përbëhen proteinat?',
        opts: ['Lipide', 'Glukoza', 'Aminoacide', 'Nukleotide'],
        ans: 2,
        why: 'Aminoacidet janë njësitë bazë.'
      }, {
        q: 'Çfarë lidhje përdoret për të bashkuar aminoacidet?',
        opts: ['Glikozidike', 'Peptidike', 'Esterike', 'Hidrogjenore'],
        ans: 1,
        why: 'Lidhja peptidike formon proteinat.'
      }],
      cases: [{
        id: 'case1',
        title: 'Acidoza Diabetike',
        scenario: 'Pacienti vjen me frymëmarrje të thellë dhe erë acetoni.',
        opts: ['Injektim insuline', 'Jep sheqer', 'Glukagon', 'Antibiotikë'],
        correct: 0
      }]
    }]
  }, {
    id: 2,
    label: 'Semestri II',
    courses: [{
      id: 'med103',
      code: 'MED 103',
      title: 'Fiziologjia',
      ects: 7,
      prof: 'Prof. Dr. D. Gashi',
      color: 'from-green-600 to-teal-800',
      desc: 'Funksionet normale të organeve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Fiziologjia Kardiovaskulare',
        time: '50 min',
        summary: 'Funksioni i zemrës.',
        body: '### Cikli Kardiak\nSistola dhe diastola...',
        tags: ['Kardiologji']
      }, {
        id: 'c2',
        n: 2,
        title: 'Fiziologjia Respiratore',
        time: '40 min',
        summary: 'Shkëmbimi i gazeve.',
        body: '### Frymëmarrja\nVentilimi pulmonar...',
        tags: ['Respiratore']
      }],
      cards: [{
        q: 'Çfarë është tensioni arterial normal?',
        a: '120/80 mmHg.'
      }, {
        q: 'Ku prodhohen rruazat e kuqe?',
        a: 'Në palcën e kockave.'
      }, {
        q: 'Çfarë transporton hemoglobina?',
        a: 'Oksigjenin dhe dioksidin e karbonit.'
      }],
      quiz: [{
        q: 'Cili hormon rrit rrahjet e zemrës?',
        opts: ['Insulina', 'Adrenalina', 'Glukagoni', 'Kortizoli'],
        ans: 1,
        why: 'Adrenalina stimulon zemrën.'
      }, {
        q: 'Ku ndodh shkëmbimi i gazeve?',
        opts: ['Bronke', 'Alveola', 'Trake', 'Faring'],
        ans: 1,
        why: 'Alveolat janë faqet e shkëmbimit.'
      }, {
        q: 'Cili është vëllimi i gjakut te një i rritur?',
        opts: ['3 Litra', '5 Litra', '7 Litra', '10 Litra'],
        ans: 1,
        why: 'Mesatarisht 5 litra.'
      }],
      cases: [{
        id: 'case1',
        title: 'Hipertensioni',
        scenario: 'Pacient 45 vjeç me tension 160/100.',
        opts: ['Ndjekje diete dhe mjekim', 'Kirurgji', 'Vëzhgim pasiv', 'Transfuzion'],
        correct: 0
      }]
    }, {
      id: 'med104',
      code: 'MED 104',
      title: 'Histologjia',
      ects: 6,
      prof: 'Prof. M. Kelmendi',
      color: 'from-purple-600 to-fuchsia-800',
      desc: 'Studimi mikroskopik i indeve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Indi Epitelial',
        time: '45 min',
        summary: 'Karakteristikat e epitelit.',
        body: '### Epiteli\nShtresat mbrojtëse dhe gjëndrat.',
        tags: ['Epiteli']
      }, {
        id: 'c2',
        n: 2,
        title: 'Indi Lidhës',
        time: '45 min',
        summary: 'Llojet e indit lidhës.',
        body: '### Indi lidhës\nKocka, gjaku dhe kërcet.',
        tags: ['Indet']
      }],
      cards: [{
        q: 'Cili ind nuk ka enë gjaku?',
        a: 'Indi epitelial.'
      }, {
        q: 'Cilat qeliza prodhojnë kolagjen?',
        a: 'Fibroblastet.'
      }, {
        q: 'Çfarë janë osteocitet?',
        a: 'Qelizat e kockës.'
      }],
      quiz: [{
        q: 'Cili është funksioni i epitelit?',
        opts: ['Tkurrje', 'Mbështetje', 'Mbrojtje dhe sekretim', 'Transmetim nervor'],
        ans: 2,
        why: 'Formon mbulimin dhe gjëndrat.'
      }, {
        q: 'Nga çfarë indi përbëhet tendini?',
        opts: ['Epiteli', 'Kocka', 'Indi lidhës i ngjeshur', 'Indi dhjamor'],
        ans: 2,
        why: 'Tendinet janë fibrozë e ngjeshur.'
      }, {
        q: 'Çfarë prodhojnë mastocitet?',
        opts: ['Kolagjen', 'Histaminë', 'Insulinë', 'Keratinë'],
        ans: 1,
        why: 'Rol në inflamacion.'
      }],
      cases: [{
        id: 'case1',
        title: 'Biopsia e Lëkurës',
        scenario: 'Përgatitja e preparatit për mikroskop.',
        opts: ['Ngjyrosje H&E', 'PCR', 'Radiografi', 'EKG'],
        correct: 0
      }]
    }]
  }]
}, {
  id: 2,
  label: 'Viti II',
  full: 'Viti i Dytë',
  desc: 'Patofiziologjia & Farmakologjia',
  semesters: [{
    id: 3,
    label: 'Semestri III',
    courses: [{
      id: 'med201',
      code: 'MED 201',
      title: 'Patologjia',
      ects: 7,
      prof: 'Prof. Dr. V. Berisha',
      color: 'from-amber-600 to-orange-800',
      desc: 'Studimi i sëmundjeve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Inflamacioni',
        time: '50 min',
        summary: 'Përgjigja ndaj lëndimit.',
        body: '### Inflamacioni Akut\nSkuqje, dhimbje, ënjtje...',
        tags: ['Inflamacion']
      }, {
        id: 'c2',
        n: 2,
        title: 'Neoplazia',
        time: '60 min',
        summary: 'Kanceri dhe tumoret.',
        body: '### Tumoret Malinje\nKarakteristikat dhe metastazat.',
        tags: ['Onkologji']
      }],
      cards: [{
        q: 'Çfarë është metastaza?',
        a: 'Përhapja e kancerit në inde tjera.'
      }, {
        q: 'Cilat qeliza dominojnë në inflamacion akut?',
        a: 'Neutrofilet.'
      }, {
        q: 'Çfarë është ishemia?',
        a: 'Mungesa e fluksit të gjakut.'
      }],
      quiz: [{
        q: 'Cila nuk është shenjë kardinale e inflamacionit?',
        opts: ['Kalor (Nxetësia)', 'Pallor (Zbehja)', 'Rubor (Skuqja)', 'Dolor (Dhimbja)'],
        ans: 1,
        why: 'Zbehja nuk është.'
      }, {
        q: 'Çfarë indikon një tumor beninj?',
        opts: ['Rritje e ngadaltë e kufizuar', 'Metastaza', 'Infiltrim invaziv', 'Vdekshmëri e shpejtë'],
        ans: 0,
        why: 'Tumoret beninje nuk përhapen.'
      }, {
        q: 'Cili lloj nekroze ndodh në tru?',
        opts: ['Koagulative', 'Likuefaktive', 'Kazeoze', 'Gangrenoze'],
        ans: 1,
        why: 'Indi trunor vuan nga nekroza likuefaktive.'
      }],
      cases: [{
        id: 'case1',
        title: 'Apendiciti Akut',
        scenario: 'Pacienti me dhimbje në kuadratin e poshtëm të djathtë.',
        opts: ['Apendektomi', 'Antibiotikë vetëm', 'Analgetikë', 'Pushim'],
        correct: 0
      }]
    }, {
      id: 'med202',
      code: 'MED 202',
      title: 'Farmakologjia',
      ects: 7,
      prof: 'Prof. L. Lleshi',
      color: 'from-cyan-600 to-sky-800',
      desc: 'Mekanizmat e barnave.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Farmakokinetika',
        time: '50 min',
        summary: 'Çfarë i bën trupi barit.',
        body: '### ADME\nAbsorbimi, Shpërndarja...',
        tags: ['Kinetika']
      }, {
        id: 'c2',
        n: 2,
        title: 'Farmakodinamika',
        time: '50 min',
        summary: 'Çfarë i bën bari trupit.',
        body: '### Receptorët\nAgonistët dhe antagonistët.',
        tags: ['Dinamika']
      }],
      cards: [{
        q: 'Çfarë është efekti i kalimit të parë?',
        a: 'Metabolizimi i barit në mëlçi para qarkullimit sistemik.'
      }, {
        q: 'Cili është penicilina?',
        a: 'Antibiotik beta-laktamik.'
      }, {
        q: 'Çfarë është gjysëmjeta e barit?',
        a: 'Koha që përqendrimi të bjerë në 50%.'
      }],
      quiz: [{
        q: 'Cila rrugë administrimi eviton kalimin e parë heparik?',
        opts: ['Orale', 'Intravenoze', 'Rektale', 'Nëngjuhore'],
        ans: 1,
        why: 'IV shkon direkt në gjak.'
      }, {
        q: 'Si vepron Aspirina?',
        opts: ['Inhibon COX', 'Aktivizon adenilat ciklazën', 'Bllokon kalciumin', 'Rrit serotoninën'],
        ans: 0,
        why: 'Është një inhibitor COX.'
      }, {
        q: 'Çfarë përdoret për mbidozë nga opioidet?',
        opts: ['Adrenalinë', 'Naloxone', 'Flumazenil', 'Glukagon'],
        ans: 1,
        why: 'Naloxone është antagonist i opioideve.'
      }],
      cases: [{
        id: 'case1',
        title: 'Shoku Anafilaktik',
        scenario: 'Reaksion alergjik i rëndë pas injeksionit.',
        opts: ['Jep Epinefrinë IM', 'Jep ujë me sheqer', 'Vendos pacientin në këmbë', 'Prisni 10 minuta'],
        correct: 0
      }]
    }]
  }, {
    id: 4,
    label: 'Semestri IV',
    courses: [{
      id: 'med203',
      code: 'MED 203',
      title: 'Mikrobiologjia',
      ects: 6,
      prof: 'Prof. Dr. E. Ceka',
      color: 'from-lime-600 to-green-800',
      desc: 'Bakteret dhe viruset.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Bakteriologjia',
        time: '45 min',
        summary: 'Karakteristikat e baktereve.',
        body: '### Bakteret\nGram pozitive dhe Gram negative.',
        tags: ['Bakteret']
      }, {
        id: 'c2',
        n: 2,
        title: 'Virologjia',
        time: '45 min',
        summary: 'Struktura e viruseve.',
        body: '### Viruset\nCiklet replikative.',
        tags: ['Viruset']
      }],
      cards: [{
        q: 'Kush zbuloi penicilinën?',
        a: 'Alexander Fleming.'
      }, {
        q: 'Cili mikroorganizëm shkakton tuberkulozin?',
        a: 'Mycobacterium tuberculosis.'
      }, {
        q: 'Si quhen bakteret në formë sfere?',
        a: 'Koke.'
      }],
      quiz: [{
        q: 'Bakteret Gram negative ngjyrosen me:',
        opts: ['Vjollcë', 'Rozë/Të kuqe', 'Blu', 'Të gjelbër'],
        ans: 1,
        why: 'Nga ngjyruesi kontrasues safranina.'
      }, {
        q: 'Çfarë kanë viruset që bakteret nuk i kanë gjithmonë?',
        opts: ['Kapsidë proteinike', 'Membranë', 'ARN', 'ADN'],
        ans: 0,
        why: 'Kapsida është specifike për viruset.'
      }, {
        q: 'Kandida është një lloj:',
        opts: ['Bakteri', 'Virusi', 'Kërpudhe', 'Paraziti'],
        ans: 2,
        why: 'Candida albicans është maja (kërpudhë).'
      }],
      cases: [{
        id: 'case1',
        title: 'Pneumonia Komunitare',
        scenario: 'Pacient me kollë produktive dhe temperaturë.',
        opts: ['Antibiotik empirik (Amoksicilinë)', 'Antiviral', 'Kimioterapi', 'Kirurgji'],
        correct: 0
      }]
    }, {
      id: 'med204',
      code: 'MED 204',
      title: 'Imunologjia',
      ects: 6,
      prof: 'Prof. Asoc. S. Kamberi',
      color: 'from-pink-600 to-rose-800',
      desc: 'Sistemi mbrojtës.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Imuniteti i Lindur',
        time: '40 min',
        summary: 'Linja e parë e mbrojtjes.',
        body: '### Makrofagët\nFagocitoza...',
        tags: ['Imuniteti']
      }, {
        id: 'c2',
        n: 2,
        title: 'Imuniteti i Fituar',
        time: '45 min',
        summary: 'Përgjigja specifike.',
        body: '### Limfocitet\nQelizat B dhe T.',
        tags: ['Antitrupat']
      }],
      cards: [{
        q: 'Çfarë prodhojnë qelizat B?',
        a: 'Antitrupa.'
      }, {
        q: 'Ku maturohen qelizat T?',
        a: 'Në timus.'
      }, {
        q: 'Cili imunoglobulin kalon placentën?',
        a: 'IgG.'
      }],
      quiz: [{
        q: 'Cila antitrup gjendet në sekrecione?',
        opts: ['IgA', 'IgG', 'IgM', 'IgE'],
        ans: 0,
        why: 'IgA mbron mukozat.'
      }, {
        q: 'Qelizat ndihmëse T kanë markerin:',
        opts: ['CD8', 'CD4', 'CD20', 'CD56'],
        ans: 1,
        why: 'CD4 është për T-helper.'
      }, {
        q: 'Cili përfshihet në alergji?',
        opts: ['IgG', 'IgM', 'IgA', 'IgE'],
        ans: 3,
        why: 'IgE lidhet me mastocitet.'
      }],
      cases: [{
        id: 'case1',
        title: 'Artriti Reumatoid',
        scenario: 'Pacient me dhimbje simetrike të kyçeve (sëmundje autoimune).',
        opts: ['Kortikosteroide dhe DMARDS', 'Kirurgji e kyçeve', 'Antibiotikë', 'Gips'],
        correct: 0
      }]
    }]
  }]
}, {
  id: 3,
  label: 'Viti III',
  full: 'Viti i Tretë',
  desc: 'Mjekësia Klinike & Diploma',
  semesters: [{
    id: 5,
    label: 'Semestri V',
    courses: [{
      id: 'med301',
      code: 'MED 301',
      title: 'Mjekësia e Brendshme',
      ects: 8,
      prof: 'Prof. Dr. A. Dema',
      color: 'from-red-600 to-rose-800',
      desc: 'Diagnostikimi dhe trajtimi i sëmundjeve të rriturve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Kardiologjia Klinike',
        time: '60 min',
        summary: 'Sëmundjet e zemrës.',
        body: '### Infarkti\nSimptomat dhe trajtimi.',
        tags: ['Kardiologji']
      }, {
        id: 'c2',
        n: 2,
        title: 'Pulmonologjia',
        time: '50 min',
        summary: 'Sëmundjet respiratore.',
        body: '### Astma\nMenaxhimi akut.',
        tags: ['Pulmonologji']
      }],
      cards: [{
        q: 'Cila analizë bëhet për infarktin e miokardit?',
        a: 'Troponina.'
      }, {
        q: 'Cili është trajtimi parësor për astmën?',
        a: 'Bronkodilatatorët (Salbutamol).'
      }, {
        q: 'Çfarë është COPD?',
        a: 'Sëmundja obstruktive kronike e mushkërive.'
      }],
      quiz: [{
        q: 'Në cilën gjendje rritet BNP?',
        opts: ['Insuficienca kardiake', 'Astma', 'Diabeti', 'Gurët në veshka'],
        ans: 0,
        why: 'Prodhimi në barkushet e zemrës nga stresi.'
      }, {
        q: 'Simptoma klasike e refluksit gastroezofageal?',
        opts: ['Urth', 'Kollë me gjak', 'Marrje mendsh', 'Të verdhë'],
        ans: 0,
        why: 'Acidi shkakton urth.'
      }, {
        q: 'Cila sëmundje karakterizohet nga sheqeri i lartë?',
        opts: ['Diabeti', 'Hipertensioni', 'Hipotiroidizmi', 'Anemia'],
        ans: 0,
        why: 'Diabeti i pamenaxhuar sjell hiperglicemi.'
      }],
      cases: [{
        id: 'case1',
        title: 'Infarkti Akut',
        scenario: 'Pacient 55 vjeç me dhimbje gjoksi rrezatuese.',
        opts: ['EKG, Troponin, MONA', 'Radiografi gjoksi', 'Ekografi abdominale', 'Jep antibiotikë'],
        correct: 0
      }]
    }, {
      id: 'med302',
      code: 'MED 302',
      title: 'Kirurgjia e Përgjithshme',
      ects: 7,
      prof: 'Prof. B. Zoto',
      color: 'from-stone-600 to-neutral-800',
      desc: 'Parimet e kirurgjisë.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Kujdesi Pre-operator',
        time: '45 min',
        summary: 'Përgatitja e pacientit.',
        body: '### Anestezia\nVlerësimi.',
        tags: ['Pre-op']
      }, {
        id: 'c2',
        n: 2,
        title: 'Kujdesi Post-operator',
        time: '45 min',
        summary: 'Rikuperimi.',
        body: '### Komplikacionet\nInfeksionet dhe tromboza.',
        tags: ['Post-op']
      }],
      cards: [{
        q: 'Çfarë është laparoskopia?',
        a: 'Kirurgji minimale invazive përmes vrimave të vogla.'
      }, {
        q: 'Rreziku më i madh pas operacionit në shtrat?',
        a: 'Tromboza e venave të thella (DVT).'
      }, {
        q: 'Si parandalohet DVT?',
        a: 'Me heparine ose lëvizje të hershme.'
      }],
      quiz: [{
        q: 'Cili nuk është sterilizues?',
        opts: ['Autokllava', 'Uji me sapun', 'Oksidi i etilenit', 'Rrezatimi Gamma'],
        ans: 1,
        why: 'Uji me sapun thjesht pastron.'
      }, {
        q: 'Gjatë heqjes së tëmthit, rrezikohet:',
        opts: ['Gypi i përbashkët biliar', 'Pankreasi', 'Shpretka', 'Veshka'],
        ans: 0,
        why: 'Lidhja e gabuar e CBD është komplikim serioz.'
      }, {
        q: 'Pse pacienti mbetet pa ngrënë para operacionit?',
        opts: ['Të dobësohet', 'Të parandalojë aspirimin', 'Të evitojë gazrat', 'Për rehati'],
        ans: 1,
        why: 'Parandalon të vjellat nën anestezi.'
      }],
      cases: [{
        id: 'case1',
        title: 'Kolecistiti',
        scenario: 'Grua 40 vjeç me dhimbje të djathtë të sipërme dhe ethe.',
        opts: ['Kolecistektomi laparoskopike', 'Prisni', 'Gastroenterostomi', 'Transplant'],
        correct: 0
      }]
    }]
  }, {
    id: 6,
    label: 'Semestri VI',
    courses: [{
      id: 'med303',
      code: 'MED 303',
      title: 'Pediatria',
      ects: 7,
      prof: 'Prof. M. Basha',
      color: 'from-fuchsia-600 to-pink-800',
      desc: 'Shëndeti i fëmijëve.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Neonatologjia',
        time: '50 min',
        summary: 'I porsalinduri.',
        body: '### Skori APGAR\nVlerësimi inicial.',
        tags: ['Neonate']
      }, {
        id: 'c2',
        n: 2,
        title: 'Zhvillimi i Fëmijës',
        time: '45 min',
        summary: 'Rritja fizike dhe mendore.',
        body: '### Vaksinimi\nKalendari.',
        tags: ['Zhvillimi']
      }],
      cards: [{
        q: 'Çfarë matet me APGAR?',
        a: 'Ngjyra, rrahjet, reflekset, tonusi, frymëmarrja.'
      }, {
        q: 'Kur i jepet vaksina e parë e Hepatitit B?',
        a: 'Në lindje.'
      }, {
        q: 'Si definohet një foshnje e parakohshme?',
        a: 'Lindur para 37 javëve.'
      }],
      quiz: [{
        q: 'Shkaku më i shpeshtë i vdekshmërisë foshnjore?',
        opts: ['Infeksionet respiratore dhe anomali', 'Kanceri', 'Aksidentet', 'Diabeti'],
        ans: 0,
        why: 'Kryesisht defekte dhe infeksione.'
      }, {
        q: 'Çfarë është icterus neonatorum?',
        opts: ['Verdhëza e të porsalindurit', 'Kolla e mirë', 'Rubeola', 'Fruthi'],
        ans: 0,
        why: 'Nivel i lartë i bilirubinës.'
      }, {
        q: 'Cila nuk është refleks primar?',
        opts: ['Grasp (Kapja)', 'Rooting', 'Moro', 'Ecja në dy këmbë'],
        ans: 3,
        why: 'Ecja mesohet më vonë.'
      }],
      cases: [{
        id: 'case1',
        title: 'Bronkioliti',
        scenario: 'Foshnje 6 muajsh me fishkëllima në frymëmarrje pas rrufës.',
        opts: ['Oksigjen dhe hidratim', 'Antibiotikë IV', 'Kirurgji e mushkërisë', 'Asgjë'],
        correct: 0
      }]
    }, {
      id: 'med304',
      code: 'MED 304',
      title: 'Punimi i Diplomës',
      ects: 12,
      prof: 'Komisioni',
      color: 'from-gray-600 to-gray-800',
      desc: 'Kërkimi shkencor dhe tema.',
      chapters: [{
        id: 'c1',
        n: 1,
        title: 'Metodologjia',
        time: '120 min',
        summary: 'Si të shkruajmë temën.',
        body: '### Kërkimi\nBurimet, plagjiatura.',
        tags: ['Shkencë']
      }, {
        id: 'c2',
        n: 2,
        title: 'Prezantimi',
        time: '60 min',
        summary: 'Mbrojtja publike.',
        body: '### Publiku\nSi të prezantojmë.',
        tags: ['Prezantim']
      }],
      cards: [{
        q: 'Çfarë është PubMed?',
        a: 'Databazë e literaturës mjekësore.'
      }, {
        q: 'Pse është i rëndësishëm p-value?',
        a: 'Tregon rëndësinë statistikore (<0.05).'
      }, {
        q: 'Çfarë është plagjiatura?',
        a: 'Përdorimi i punës së dikujt tjetër pa citim.'
      }],
      quiz: [{
        q: 'Cila është pjesa e parë e një artikulli?',
        opts: ['Abstrakti', 'Përfundimi', 'Metodologjia', 'Diskutimi'],
        ans: 0,
        why: 'Përmbledhja.'
      }, {
        q: 'Çfarë lloj studimi është më i besueshmi?',
        opts: ['Provat klinike të randomizuara', 'Rasti studimor', 'Opionioni i ekspertit', 'Seria e rasteve'],
        ans: 0,
        why: 'RCT.'
      }, {
        q: 'Sa duhet të jetë p-value për të qenë statistikisht domethënës?',
        opts: ['<0.05', '>0.05', '=1.0', '<0.50'],
        ans: 0,
        why: 'Pragu standard.'
      }],
      cases: [{
        id: 'case1',
        title: 'Rasti Etik',
        scenario: 'Gjetët një gabim në të dhënat tuaja pasi e shkruat.',
        opts: ['Korrigjoni dhe raportoni të vërtetën', 'Fshihni gabimin', 'Fshini përfundimet', 'Injoroni atë'],
        correct: 0
      }]
    }]
  }]
}];
const MED_YEAR_EXAMS = {
  1: [{
    q: 'Cila është kocka më e gjatë e trupit?',
    opts: ['Tibia', 'Femuri', 'Humerusi', 'Sternumi'],
    ans: 1
  }, {
    q: 'Në cilin organ prodhohet lëngu biliar?',
    opts: ['Mëlçi', 'Pankreas', 'Zorrë', 'Stomak'],
    ans: 0
  }, {
    q: 'Cili muskul ndan kraharorin nga barku?',
    opts: ['Diafragma', 'Pektorali', 'Ndërbrinjori', 'Trapezi'],
    ans: 0
  }, {
    q: 'Ku absorbohet sasia më e madhe e lëndëve ushqyese?',
    opts: ['Zorra e trashë', 'Stomaku', 'Zorra e hollë', 'Ezofagu'],
    ans: 2
  }, {
    q: 'Cila qelizë transporton oksigjenin?',
    opts: ['Leukociti', 'Trombociti', 'Eritrociti', 'Makrofagu'],
    ans: 2
  }, {
    q: 'Çfarë indi lidh kockën me kockë?',
    opts: ['Tendini', 'Ligamenti', 'Kërci', 'Muskuli'],
    ans: 1
  }, {
    q: 'Sa lobe ka mushkëria e djathtë?',
    opts: ['2', '3', '4', '1'],
    ans: 1
  }, {
    q: 'Kush prodhon insulinën?',
    opts: ['Mëlçia', 'Pankreasi (Qelizat beta)', 'Shpretka', 'Veshkat'],
    ans: 1
  }, {
    q: 'Cili nerv kontrollon lëvizjen e fytyrës?',
    opts: ['Trigeminus', 'Facialis', 'Vagus', 'Optik'],
    ans: 1
  }, {
    q: 'Gjëndra më e madhe endokrine?',
    opts: ['Gjëndra mbiveshkore', 'Tiroidja', 'Hipofiza', 'Timusi'],
    ans: 1
  }],
  2: [{
    q: 'Ibuprofeni klasifikohet si:',
    opts: ['Antibiotik', 'NSAID', 'Opioid', 'Kortikosteroid'],
    ans: 1
  }, {
    q: 'Cila është një qelizë që e gjejmë shpesh në reaksione alergjike?',
    opts: ['Eozinofili', 'Limfociti', 'Trombociti', 'Eritrociti'],
    ans: 0
  }, {
    q: 'Infeksionet me rrugë fekalo-orale shpesh shkaktojnë:',
    opts: ['Meningjit', 'Gastroenterit', 'Pneumoni', 'Artrit'],
    ans: 1
  }, {
    q: 'Çfarë është ishemia?',
    opts: ['Furnizim jo i mjaftueshëm me gjak', 'Gjakderdhje', 'Kancer i gjakut', 'Mungesë kalciumi'],
    ans: 0
  }, {
    q: 'Antibiotiku parësor për streptokokun (Sifilizi)?',
    opts: ['Penicilina', 'Ciprofloksacina', 'Gentamicina', 'Tetraciklina'],
    ans: 0
  }, {
    q: 'Cili organ ndikohet më shumë nga hepatiti?',
    opts: ['Veshka', 'Mëlçia', 'Truri', 'Zemra'],
    ans: 1
  }, {
    q: 'Cili është shkaku më i shpeshtë i infeksioneve të traktit urinar?',
    opts: ['E. coli', 'S. aureus', 'Candida', 'Virusi Herpes'],
    ans: 0
  }, {
    q: 'Sëmundja autoimune ku shkatërrohet gjëndra tiroide?',
    opts: ['Graves', 'Hashimoto', 'Lupus', 'Skleroza'],
    ans: 1
  }, {
    q: 'Cili mekanizëm mbron lukthin nga acidi i vet?',
    opts: ['Shtresa e mukusit', 'Muskulatura e lëmuar', 'Enzimat', 'Acidi laktik'],
    ans: 0
  }, {
    q: 'Çfarë ndodh gjatë apoptozës?',
    opts: ['Nekrozë qelizore e pakontrolluar', 'Vdekje e programuar qelizore', 'Shumimi malinj', 'Hipertrofi'],
    ans: 1
  }]
};

/* ──── Official UP study catalogues ──── */
const OFFICIAL_CATALOG_SOURCES = {
  psikologji: {
    label: 'UP · Psikologji · Programi 2026–2029',
    url: 'https://uni-pr.edu/en/programs/fakulteti-filozofik/psikologji'
  },
  psikologjiPrevious: {
    label: 'Departamenti i Psikologjisë · Programi i mëparshëm',
    url: 'https://psikolo.uni-pr.edu/about-the-department/programs/bachelor-in-psychology'
  },
  kompjuterike: {
    label: 'FSHMN · BSc Shkencë kompjuterike · UP',
    url: 'https://fshmn.uni-pr.edu/desk/inc/media/B8117FD5-41C0-4E99-8D4C-86A3DE47AAAC.pdf'
  },
  mjekesi: {
    label: 'Fakulteti i Mjekësisë · Planprogrami 2022 · UP',
    url: 'https://mjekesia.uni-pr.edu/desk/inc/media/D9935574-E797-46BE-89E2-5CCCDD63B28B.pdf'
  }
};
const LEGACY_COURSES_BY_ID = new Map([...YEARS, ...CS_YEARS, ...MED_YEARS].flatMap(year => year.semesters.flatMap(semester => semester.courses)).map(course => [course.id, course]));
const OFFICIAL_COURSE_COLORS = ['from-brand-700 to-indigo-800', 'from-slate-700 to-slate-900', 'from-indigo-600 to-violet-800', 'from-cyan-700 to-blue-900', 'from-emerald-700 to-teal-900', 'from-amber-700 to-orange-900'];
const ROMAN_SEMESTERS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const buildDefaultCourseMaterials = (programCode, title, courseId) => {
  const code = String(programCode || '').toUpperCase();
  const isMed = ['MJEK', 'STOM', 'FARM', 'FIZ'].includes(code);
  const isTech = ['SHK', 'AI', 'TEL', 'FNA'].includes(code);
  const isLawEcon = ['JUR', 'BANK', 'MEN'].includes(code);

  const defaultCases = isMed ? [
    {
      id: `${courseId}_case_1`,
      title: `Vlerësimi Klinik: ${title}`,
      scenario: `Gjatë vizitës klinike në kuadër të lëndës "${title}", paraqitet një pacient 34-vjeçar me simptoma akute që kanë filluar para 48 orësh. Pas marrjes së anamnezës së detajuar dhe ekzaminimit objektiv fillestar, vërehen ndryshime karakteristike që kërkojnë diferencim të menjëhershëm diagnostik para fillimit të terapisë.`,
      question: `Cili është hapi i parë më i drejtë sipas protokollit klinik në "${title}"?`,
      opts: [
        'Vlerësimi sistematik i parametrave vitalë dhe konfirmimi përmes analizave specifike diagnostike',
        'Fillimi i menjëhershëm i terapisë invazive pa pritur rezultatet e ekzaminimit bazë',
        'Ndërprerja e çdo monitorimi dhe rikontrollet vetëm pas dy javësh',
        'Trajtimi vetëm simptomatik pa identifikuar shkaktarin primar'
      ],
      correct: 0,
      explanation: `Në "${title}", protokolli bashkëkohor kërkon stabilizimin dhe konfirmimin e diagnozës diferenciale përmes të dhënave objektive para çdo ndërhyrjeje të pakthyeshme.`
    },
    {
      id: `${courseId}_case_2`,
      title: `Ndjekja dhe Plani Terapeutik — ${title}`,
      scenario: `Pas fazës fillestare të trajtimit, pacienti rikthehet për kontroll. Rezultatet laboratorike tregojnë përmirësim të pjesshëm, por një nga treguesit kryesorë mbetet jashtë vlerave referente për shkak të ndërveprimit ose mosrespektimit të dozimit.`,
      question: `Si duhet të veprohet në fazën vijuese të menaxhimit klinik?`,
      opts: [
        'Rishikimi i planit terapeutik, përshtatja e dozës dhe edukimi i pacientit për ndjekjen e rregullt',
        'Dyfishimi i menjëhershëm i të gjitha barnave pa kontroll laboratorik',
        'Mbyllja e rastit pa dokumentuar ecurinë klinike',
        'Ndryshimi i diagnozës bazë pa asnjë tregues të ri klinik'
      ],
      correct: 0,
      explanation: `Monitorimi terapeutik dhe përshtatja e individualizuar sigurojnë efikasitet maksimal dhe parandalojnë efektet anësore.`
    }
  ] : isTech ? [
    {
      id: `${courseId}_case_1`,
      title: `Analiza e Sistemit: ${title}`,
      scenario: `Gjatë zhvillimit dhe testimit të një moduli real në kuadër të "${title}", ekipi vëren se koha e përgjigjes rritet ndjeshëm kur ngarkesa e të dhënave dhjetëfishohet. Kërkohet një zgjidhje që ruan saktësinë pa kompromentuar sigurinë dhe shkallëzueshmërinë.`,
      question: `Cila qasje inxhinierike është më e përshtatshme për ta zgjidhur këtë problem?`,
      opts: [
        'Profilizimi i nyjes kufizuese (bottleneck), optimizimi i strukturës/algoritmit dhe testimi me skenarë ngarkese',
        'Çaktivizimi i kontrolleve të sigurisë dhe validimit të të dhënave hyrëse',
        'Rishkrimi i plotë i sistemit pa analizuar shkakun e vonesës',
        'Kufizimi artificial i përdoruesve pa ndryshuar arkitekturën'
      ],
      correct: 0,
      explanation: `Në "${title}", çdo optimizim bazohet në matje empirike (profiling) dhe përmirësim të kompleksitetit ose arkitekturës pa cenuar integritetin e sistemit.`
    },
    {
      id: `${courseId}_case_2`,
      title: `Verifikimi dhe Qëndrueshmëria — ${title}`,
      scenario: `Një komponent kritik duhet të integrohet me shërbimet ekzistuese. Gjatë fazës së rishikimit të kodit dhe dizajnit (design review), identifikohet një pikë e vetme dështimi (single point of failure) në rast të ndërprerjes së lidhjes.`,
      question: `Cili mekanizëm garanton besueshmërinë më të lartë?`,
      opts: [
        'Implementimi i trajtimit të gabimeve (fault tolerance), mekanizmave fallback dhe testeve të automatizuara',
        'Injorimi i rasteve kufitare (edge cases) pasi ndodhin rrallë',
        'Ruajtja e gjendjes vetëm në memorie të përkohshme pa kopje sigurie',
        'kalimi në prodhim pa teste integrimi'
      ],
      correct: 0,
      explanation: `Sistemet e qëndrueshme projektohen me izolim të gabimeve dhe verifikim të plotë para vendosjes në prodhim.`
    }
  ] : isLawEcon ? [
    {
      id: `${courseId}_case_1`,
      title: `Rast Praktik: ${title}`,
      scenario: `Dy palë lidhin një marrëveshje afatgjatë, por pas ndryshimit të rrethanave rregullatore dhe tregut, njëra palë pretendon pamundësi të përmbushjes së detyrimeve sipas kushteve fillestare. Çështja kërkon analizë të saktë sipas parimeve të "${title}".`,
      question: `Cili është hapi i parë në vlerësimin profesional të këtij rasti?`,
      opts: [
        'Analiza e bazës ligjore/kontraktore, vlerësimi i provave dokumentare dhe peshimi i rreziqeve për secilën palë',
        'Marrja e një vendimi të njëanshëm pa shqyrtuar klauzolat dhe rregulloret në fuqi',
        'Anulimi retroaktiv i të gjitha veprimeve pa njoftim zyrtar',
        'Mosdokumentimi i pretendimeve gjatë procedurës'
      ],
      correct: 0,
      explanation: `Në "${title}", çdo zgjidhje e qëndrueshme mbështetet në interpretimin sistematik të normave, provave të dokumentuara dhe proporcionalitetit.`
    }
  ] : [
    {
      id: `${courseId}_case_1`,
      title: `Rast Studimor: ${title}`,
      scenario: `Në një studim rasti në kuadër të lëndës "${title}", vëzhgohet një ndryshim i dukshëm në sjelljen dhe rezultatet e grupit të synuar pas aplikimit të një ndërhyrjeje të re metodologjike. Studiuesi duhet të përcaktojë nëse ndryshimi vjen nga ndërhyrja apo nga faktorë të jashtëm.`,
      question: `Cila është mënyra më e saktë për të vlerësuar gjetjet në "${title}"?`,
      opts: [
        'Krahasimi sistematik me grupin e kontrollit, kontrolli i variablave ngatërruese dhe analiza etike e të dhënave',
        'Përgjithësimi i menjëhershëm bazuar vetëm në një vëzhgim të izoluar',
        'Përzgjedhja vetëm e rezultateve që përputhen me hipotezën fillestare',
        'Anashkalimi i standardeve metodologjike për të shpejtuar përfundimin'
      ],
      correct: 0,
      explanation: `Metodologjia shkencore në "${title}" kërkon objektivitet, kontroll të faktorëve të jashtëm dhe respektim të plotë të standardeve profesionale.`
    }
  ];

  const defaultChapters = [
    {
      id: `${courseId}_ch1`,
      n: 1,
      title: `Hyrje dhe Konceptet Themelore në ${title}`,
      time: '35 min',
      summary: `Korniza teorike, përkufizimet kryesore dhe objekti i studimit në ${title}.`,
      body: `### Parimet Bazë\nLënda "${title}" shqyrton konceptet themelore, zhvillimin historik dhe strukturën sistematike të fushës.\n\n### Qëllimi Akademik\nStudenti fiton bazën e nevojshme për të kuptuar terminologjinë profesionale dhe lidhjen me lëndët e tjera të semestrit.`,
      tags: ['Bazat', 'Koncepte', 'Hyrje']
    },
    {
      id: `${courseId}_ch2`,
      n: 2,
      title: `Metodologjia dhe Analiza në ${title}`,
      time: '40 min',
      summary: `Metodat e analizës, klasifikimet kryesore dhe modelet bashkëkohore.`,
      body: `### Klasifikimi dhe Metodat\nNë këtë kapitull trajtohen modelet analitike dhe mënyrat e vlerësimit kritik të të dhënave në "${title}".\n\n### Zbatimi në Praktikë\nKrahasimi i qasjeve tëndryshme lejon zgjedhjen e metodës më të përshtatshme për çdo problem konkret.`,
      tags: ['Metodologji', 'Analizë']
    },
    {
      id: `${courseId}_ch3`,
      n: 3,
      title: `Zbatimi Praktik dhe Raste Studimore — ${title}`,
      time: '45 min',
      summary: `Kalimi nga teoria në zgjidhjen e rasteve reale dhe përgatitja për provim.`,
      body: `### Sinteza Praktike\nIntegrimi i njohurive teorike përmes rasteve reale dhe detyrave zbatuese në "${title}".\n\n### Pikat Kyçe për Provim\nPërqendrohuni te dallimet konceptuale, rastet tipike dhe arsyetimi hap pas hapi.`,
      tags: ['Praktikë', 'Provim']
    }
  ];

  const defaultCards = [
    {
      q: `Cili është objekti kryesor i studimit në lëndën "${title}"?`,
      a: `Analiza sistematike e parimeve, metodave dhe zbatimeve praktike që përbëjnë bazën profesionale të "${title}".`
    },
    {
      q: `Pse është i rëndësishëm kombinimi i teorisë me rastet e studimit në "${title}"?`,
      a: `Sepse lejon verifikimin e koncepteve në situata reale dhe zhvillon aftësinë e vendimmarrjes profesionale.`
    },
    {
      q: `Cili është hapi i parë në analizën e një problemi brenda "${title}"?`,
      a: `Identifikimi i saktë i të dhënave hyrëse, përcaktimi i kornizës teorike dhe vlerësimi i alternativave sipas standardeve të fushës.`
    }
  ];

  const defaultQuiz = [
    {
      q: `Cila qasje garanton analizën më të saktë profesionale në "${title}"?`,
      opts: [
        'Zbatimi i metodologjisë së standardizuar dhe mbështetja në prova të verifikueshme',
        'Vendimmarrja intuitive pa shqyrtuar të dhënat',
        'Përdorimi i burimeve të paverifikuara',
        'Anashkalimi i fazës së analizës paraprake'
      ],
      ans: 0,
      why: `Çdo vlerësim në "${title}" bazohet në prova dhe metodologji të strukturuar.`
    },
    {
      q: `Gjatë zgjidhjes së një rasti praktik në "${title}", çfarë ka përparësi?`,
      opts: [
        'Identifikimi i saktë i problemit kryesor dhe zbatimi hap pas hapi i parimeve të lëndës',
        'Kufizimi vetëm në përkufizime pa i lidhur me situatën konkrete',
        'Ndryshimi i të dhënave të rastit për t’iu përshtatur përgjigjes',
        'Mosarsyetimi i zgjedhjes përfundimtare'
      ],
      ans: 0,
      why: `Analiza e rastit kërkon lidhjen e drejtpërdrejtë mes parimit teorik dhe gjetjeve konkrete.`
    }
  ];

  return { defaultChapters, defaultCards, defaultQuiz, defaultCases };
};

const officialSemester = (programCode, semesterId, source, specs) => ({
  id: semesterId,
  label: `Semestri ${ROMAN_SEMESTERS[semesterId - 1]}`,
  officialEcts: 30,
  courses: specs.map((spec, index) => {
    const [title, ects = 6, status = 'O', legacyId = '', professor = 'Sipas caktimit të fakultetit'] = typeof spec === 'string' ? [spec] : spec;
    const legacy = LEGACY_COURSES_BY_ID.get(legacyId);
    const serial = `${String(semesterId).padStart(2, '0')}.${String(index + 1).padStart(2, '0')}`;
    const generatedId = `up_${programCode.toLowerCase()}_${serial.replace('.', '_')}`;
    const defaults = buildDefaultCourseMaterials(programCode, title, generatedId);
    return {
      ...(legacy || {}),
      id: generatedId,
      code: `${programCode} ${serial}`,
      title,
      ects,
      status,
      prof: professor,
      color: legacy?.color || OFFICIAL_COURSE_COLORS[index % OFFICIAL_COURSE_COLORS.length],
      desc: `${status === 'Z' ? 'Lëndë zgjedhore' : 'Lëndë obligative'} e planprogramit zyrtar të Universitetit të Prishtinës.`,
      chapters: legacy?.chapters?.length ? legacy.chapters : defaults.defaultChapters,
      cards: legacy?.cards?.length ? legacy.cards : defaults.defaultCards,
      quiz: legacy?.quiz?.length ? legacy.quiz : defaults.defaultQuiz,
      cases: legacy?.cases?.length ? legacy.cases : defaults.defaultCases,
      official: true,
      officialSource: source
    };
  })
});
const officialYear = (id, desc, semesters) => ({
  id,
  label: `Viti ${['I', 'II', 'III', 'IV', 'V', 'VI'][id - 1]}`,
  full: `Viti i ${['Parë', 'Dytë', 'Tretë', 'Katërt', 'Pestë', 'Gjashtë'][id - 1]}`,
  desc,
  semesters
});

const LEGACY_PSYCHOLOGY_YEARS = [
  officialYear(1, 'Bazat e psikologjisë dhe hulumtimit', [
    officialSemester('PSI', 1, OFFICIAL_CATALOG_SOURCES.psikologjiPrevious, [
      ['Psikologji e përgjithshme', 6, 'O', 'p101'], ['Matematikë për psikologji'], ['Psikologji zhvillimore I', 6, 'O', 'p104'], ['Shkrim akademik për psikologji'], ['Gjuhë angleze për psikologji']
    ]),
    officialSemester('PSI', 2, OFFICIAL_CATALOG_SOURCES.psikologjiPrevious, [
      ['Shkathtësi intervistuese'], ['Psikologji zhvillimore II'], ['Biopsikologji'], ['Statistikë'], ['Metodat e hulumtimit deskriptiv', 6, 'O', 'p203']
    ])
  ]),
  officialYear(2, 'Metodat shkencore dhe fushat e aplikuara', [
    officialSemester('PSI', 3, OFFICIAL_CATALOG_SOURCES.psikologjiPrevious, [
      ['Psikologji sociale I (Kognicioni social)', 6, 'O', 'p201'], ['Intervistë terapeutike (Qasje të ndryshme)'], ['Metodat e hulumtimit kualitativ', 6, 'O', 'p203'], ['Psikologji e personalitetit', 6, 'O', 'p204'], ['Filozofi e shkencës', 6, 'Z'], ['Hyrje në sociologji', 6, 'Z']
    ]),
    officialSemester('PSI', 4, OFFICIAL_CATALOG_SOURCES.psikologjiPrevious, [
      ['Psikologji klinike', 6, 'O', 'p202'], ['Intervenime kognitive-bihejviorale'], ['Psikologji sociale II (Ndërveprimi social)'], ['Metodat e hulumtimit eksperimental'], ['Psikologji e motivimit', 6, 'Z'], ['Përpunimi dhe analiza e të dhënave', 6, 'Z']
    ])
  ]),
  officialYear(3, 'Fushat profesionale të psikologjisë', [
    officialSemester('PSI', 5, OFFICIAL_CATALOG_SOURCES.psikologjiPrevious, [
      ['Psikologji e edukimit dhe teoritë e të nxënit'], ['Psikologji kognitive', 6, 'O', 'p105'], ['Neuropsikologji'], ['Psikologji diferenciale'], ['Dinamika dhe intervenimet në grup', 6, 'Z'], ['Etika në psikologji', 6, 'Z']
    ]),
    officialSemester('PSI', 6, OFFICIAL_CATALOG_SOURCES.psikologjiPrevious, [
      ['Intervenime në komunitet'], ['Psikometri', 6, 'O', 'p303'], ['Psikologji organizative', 6, 'O', 'p302'], ['Psikologji gjinore'], ['Psikologji e mediave', 6, 'Z'], ['Marrëdhënie ndërpersonale', 6, 'Z']
    ])
  ])
];

// Preserve subject identity and local progress when the accredited programme moves a course.
// Uploaded files retain their original catalogue IDs; new subjects receive distinct IDs.
const PSYCHOLOGY_PROGRAMME_2026 = {"version":"2026-2029","verifiedAt":"2026-11-24","source":"https://uni-pr.edu/en/programs/fakulteti-filozofik/psikologji","semesters":[{"id":1,"officialEcts":30,"courses":[{"id":"up_psi_01_01","title":"Psikologji e përgjithshme","ects":7,"status":"O"},{"id":"up_psi_2026_01_statistics","title":"Bazat e statistikës","ects":6,"status":"O"},{"id":"up_psi_01_03","title":"Psikologji zhvillimore I (Fëmijëria & Adoleshenca)","ects":6,"status":"O"},{"id":"up_psi_01_04","title":"Shkrimi akademik për psikologji","ects":5,"status":"O"},{"id":"up_psi_05_06","title":"Etika në psikologji","ects":6,"status":"O"}]},{"id":2,"officialEcts":30,"courses":[{"id":"up_psi_02_02","title":"Psikologji zhvillimore II (Psikologjia e të rriturve)","ects":6,"status":"O"},{"id":"up_psi_02_03","title":"Biopsikologji","ects":6,"status":"O"},{"id":"up_psi_02_04","title":"Statistikë për psikologji","ects":5,"status":"O"},{"id":"up_psi_02_01","title":"Shkathtësi intervistimi","ects":7,"status":"O"},{"id":"up_psi_02_05","title":"Metodat e hulumtimit deskriptiv dhe kuantitativ","ects":6,"status":"O"}]},{"id":3,"officialEcts":30,"courses":[{"id":"up_psi_03_01","title":"Psikologji sociale I (Kognicioni social)","ects":6,"status":"O"},{"id":"up_psi_03_02","title":"Intervista terapeutike","ects":7,"status":"O"},{"id":"up_psi_04_04","title":"Metodat e hulumtimit eksperimental","ects":6,"status":"O"},{"id":"up_psi_03_04","title":"Psikologji personaliteti","ects":6,"status":"O"},{"id":"up_psi_03_05","title":"Filozofi e shkencës","ects":5,"status":"Z"},{"id":"up_psi_03_06","title":"Hyrje në sociologji","ects":5,"status":"Z"}]},{"id":4,"officialEcts":30,"courses":[{"id":"up_psi_04_01","title":"Psikologji klinike","ects":7,"status":"O"},{"id":"up_psi_04_02","title":"Intervenimet kognitivo bihejviorale","ects":6,"status":"O"},{"id":"up_psi_04_03","title":"Psikologji sociale II (Interaksioni social)","ects":6,"status":"O"},{"id":"up_psi_03_03","title":"Metodat e hulumtimit kualitativ","ects":6,"status":"O"},{"id":"up_psi_04_05","title":"Psikologji motivacioni","ects":5,"status":"Z"},{"id":"up_psi_2026_04_ai","title":"Psikologji e inteligjencës artificiale","ects":5,"status":"Z"}]},{"id":5,"officialEcts":35,"courses":[{"id":"up_psi_05_01","title":"Psikologji e edukimit dhe teoritë e nxënit","ects":6,"status":"O"},{"id":"up_psi_06_02","title":"Psikometri","ects":7,"status":"O"},{"id":"up_psi_05_03","title":"Neuropsikologji","ects":6,"status":"O"},{"id":"up_psi_05_04","title":"Psikologji diferenciale","ects":6,"status":"O"},{"id":"up_psi_2026_05_intercultural","title":"Psikologji ndërkulturore","ects":5,"status":"O"},{"id":"up_psi_2026_05_resilience","title":"Rezilienca dhe shëndeti","ects":5,"status":"O"}]},{"id":6,"officialEcts":30,"courses":[{"id":"up_psi_05_02","title":"Psikologji kognitive","ects":7,"status":"O"},{"id":"up_psi_06_01","title":"Intervenimet në komunitet","ects":6,"status":"O"},{"id":"up_psi_06_03","title":"Psikologji organizative","ects":6,"status":"O"},{"id":"up_psi_06_04","title":"Psikologji gjinore","ects":6,"status":"O"},{"id":"up_psi_06_05","title":"Psikologji e mediave","ects":5,"status":"Z"},{"id":"up_psi_06_06","title":"Marrëdhëniet ndërpersonale","ects":5,"status":"Z"}]}]};
const LEGACY_PSYCHOLOGY_BY_ID = new Map(LEGACY_PSYCHOLOGY_YEARS.flatMap(year => year.semesters.flatMap(semester => semester.courses)).map(course => [course.id, course]));
const psychologyCurrentSemester = semester => ({
  id: semester.id, label: `Semestri ${ROMAN_SEMESTERS[semester.id - 1]}`, officialEcts: semester.officialEcts,
  courses: semester.courses.map((spec, index) => {
    const previous = LEGACY_PSYCHOLOGY_BY_ID.get(spec.id);
    return {
      ...(previous || {}), ...spec, code: `PSI ${String(semester.id).padStart(2,'0')}.${String(index + 1).padStart(2,'0')}`,
      prof: previous?.prof || 'Sipas caktimit të fakultetit',
      color: previous?.color || OFFICIAL_COURSE_COLORS[index % OFFICIAL_COURSE_COLORS.length],
      desc: `${spec.status === 'Z' ? 'Lëndë zgjedhore' : 'Lëndë obligative'} e programit 2026–2029 të Universitetit të Prishtinës.`,
      chapters: previous?.chapters || [], cards: previous?.cards || [], quiz: previous?.quiz || [], cases: previous?.cases || [],
      scheduleAliases: previous && previous.title !== spec.title ? [previous.title] : [],
      official: true, officialSource: OFFICIAL_CATALOG_SOURCES.psikologji, programmeVersion: '2026-2029'
    };
  })
});
const OFFICIAL_PSYCHOLOGY_YEARS = [1,2,3].map(id => officialYear(id,
  ['Bazat e psikologjisë, statistikës dhe etikës', 'Hulumtimi shkencor dhe psikologjia e aplikuar', 'Fushat profesionale dhe ndërhyrjet psikologjike'][id - 1],
  PSYCHOLOGY_PROGRAMME_2026.semesters.filter(semester => Math.ceil(semester.id / 2) === id).map(psychologyCurrentSemester)));
// Add only newly introduced compulsory subjects; retain choices and old stored IDs.
const reconcilePsychologyEnrollment = previous => {
  let changed = false;
  const next = { ...previous };
  for (const year of OFFICIAL_PSYCHOLOGY_YEARS) {
    const scope = `psikologji:${year.id}`, stored = previous[scope];
    if (!Array.isArray(stored)) continue;
    const oldIds = new Set((LEGACY_PSYCHOLOGY_YEARS.find(item => item.id === year.id)?.semesters || []).flatMap(semester => semester.courses.map(course => course.id)));
    if (!stored.some(id => oldIds.has(id))) continue;
    const introduced = year.semesters.flatMap(semester => semester.courses).filter(course => course.status !== 'Z' && !oldIds.has(course.id)).map(course => course.id);
    const ids = [...new Set([...stored, ...introduced])];
    if (ids.length !== stored.length) { next[scope] = ids; changed = true; }
  }
  return changed ? next : previous;
};

const OFFICIAL_COMPUTER_SCIENCE_YEARS = [
  officialYear(1, 'Programim, matematikë dhe struktura të të dhënave', [
    officialSemester('SHK', 1, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Matematikë elementare'], ['Matematikë diskrete', 6, 'O', 'cs102'], ['Programimi dhe algoritmet', 6, 'O', 'cs101'], ['Hyrje në shkencë kompjuterike'], ['Gjuhë angleze I (për shkencë kompjuterike)']
    ]),
    officialSemester('SHK', 2, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Kalkulus I'], ['Algjebër lineare me gjeometri analitike'], ['Strukturat e të dhënave', 6, 'O', 'cs103'], ['Rrjetat kompjuterike dhe WWW', 6, 'O', 'cs202'], ['Algjebër', 6, 'Z'], ['Aplikacione kompjuterike I', 6, 'Z'], ['Gjuhë angleze II', 6, 'Z']
    ])
  ]),
  officialYear(2, 'Arkitekturë, databaza dhe programim i avancuar', [
    officialSemester('SHK', 3, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Kalkulus II'], ['Analiza numerike I'], ['Arkitektura e kompjuterit'], ['Bazat e të dhënave', 6, 'O', 'cs201'], ['Sistemet operative', 6, 'Z', 'cs204'], ['Programimi për pajisje mobile', 6, 'Z'], ['Matematikë konkrete', 6, 'Z'], ['Aplikacione kompjuterike II', 6, 'Z']
    ]),
    officialSemester('SHK', 4, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Analiza numerike II'], ['Teoria e gjasës'], ['Programimi OOP dhe GUI'], ['Siguria e të dhënave', 6, 'O', 'cs302'], ['Ndërtimi i kompilatorit', 6, 'Z'], ['Teoria e matricave', 6, 'Z'], ['Inteligjenca artificiale', 6, 'Z', 'cs301'], ['Programimi linear', 6, 'Z']
    ])
  ]),
  officialYear(3, 'Algoritme, softuer dhe punim diplome', [
    officialSemester('SHK', 5, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Programimi në WWW', 6, 'O', 'cs303'], ['Analizë e algoritmeve', 6, 'O', 'cs104'], ['Statistikë'], ['Analiza e të dhënave', 6, 'Z'], ['Kontabiliteti', 6, 'Z'], ['Modelimi softuerik', 6, 'Z'], ['Teoria e lojërave', 6, 'Z'], ['Ndërtimi i dokumentacionit teknik', 6, 'Z']
    ]),
    officialSemester('SHK', 6, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Programimi i distribuar', 4], ['Procesimi i imazheve', 4], ['Inxhinierimi i softuerit', 4, 'O', 'cs203'], ['Shkrim akademik me kulturë gjuhe', 4], ['Biznesi dhe interneti', 4, 'Z'], ['Zhvillimi i softuerit në OOP', 4, 'Z'], ['Programimi paralel', 4, 'Z'], ['Proceset stokastike', 4, 'Z'], ['Punim diplome', 6, 'O', 'cs304']
    ])
  ])
];

const OFFICIAL_MEDICINE_YEARS = [
  officialYear(1, 'Shkencat bazike mjekësore', [
    officialSemester('MJEK', 1, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Kimi mjekësore', 5], ['Fizikë mjekësore me biofizikë', 5], ['Biologji dhe gjenetikë', 7], ['Anglishte e mjekësisë', 3], ['Statistikë mjekësore me informatikë', 4], ['Ndihma e parë', 3], ['Sociologjia mjekësore dhe kompetencat sociale', 3]]),
    officialSemester('MJEK', 2, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Anatomi I', 8, 'O', 'med101'], ['Metodologji e punës shkencore', 4], ['Psikologjia mjekësore me shkathtësi komunikimi', 4], ['Mjekësi sociale', 4], ['Higjienë', 4], ['Etikë mjekësore', 3], ['Biologji molekulare', 3, 'Z'], ['Aparatura diagnostike', 3, 'Z'], ['Citogjenetika humane', 3, 'Z'], ['Sporti dhe rekreacioni', 3, 'Z']])
  ]),
  officialYear(2, 'Anatomi, fiziologji dhe shkenca laboratorike', [
    officialSemester('MJEK', 3, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Anatomi II', 7], ['Biokimi mjekësore', 5, 'O', 'med102'], ['Histologji dhe embriologji', 3, 'O', 'med104'], ['Mikrobiologji mjekësore', 4, 'O', 'med203'], ['Fiziologji mjekësore', 8, 'O', 'med103'], ['Receptorët dhe sinjalizimi qelizor', 3, 'Z'], ['Biokimi gjenetike', 3, 'Z'], ['Nutricioni dhe dietetika', 3, 'Z'], ['Anatomia klinike 1', 3, 'Z'], ['Mjekësia e bazuar në evidencë', 3, 'Z']]),
    officialSemester('MJEK', 4, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Histologji dhe embriologji', 4], ['Fiziologji mjekësore', 9], ['Mikrobiologji mjekësore', 5], ['Biokimi mjekësore', 5], ['Mjekësi familjare', 4], ['Citologji submikroskopike', 3, 'Z'], ['Teknikat e ekzaminimeve radiologjike', 3, 'Z'], ['Reanimimi kardiopulmonar', 3, 'Z'], ['Anatomia klinike 2', 3, 'Z'], ['Parandalimi dhe kontrolli i infeksioneve', 3, 'Z']])
  ]),
  officialYear(3, 'Patologji, farmakologji dhe propedeutikë', [
    officialSemester('MJEK', 5, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Imunologji', 3, 'O', 'med204'], ['Anatomi patologjike', 8, 'O', 'med201'], ['Fiziologji patologjike', 6], ['Farmakologji me toksikologji', 4, 'O', 'med202'], ['Propedeutikë e mjekësisë klinike', 6], ['Shëndeti publik në kushte të jashtëzakonshme', 3, 'Z'], ['Promovimi dhe edukimi shëndetësor', 3, 'Z'], ['Respiracioni dhe kujdesi kritik mjekësor', 3, 'Z'], ['Diagnoza e infeksioneve të reja virale', 3, 'Z'], ['Planifikimi familjar', 3, 'Z'], ['Mjekësia e stilit jetësor', 3, 'Z']]),
    officialSemester('MJEK', 6, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Anatomi patologjike', 7], ['Fiziologji patologjike', 4], ['Farmakologji me toksikologji', 5], ['Radiologji', 5], ['Mjekësi nukleare', 3], ['Mjekësi interne – Pulmologji', 3], ['Transplantimi dhe dështimi i organeve', 3, 'Z'], ['Dopingu dhe antidopingu', 3, 'Z'], ['Mbrojtja nga rrezatimi', 3, 'Z'], ['Ndryshimet patofiziologjike tek obeziteti', 3, 'Z'], ['Ekzaminimi funksional i mushkërive në praktikën klinike', 3, 'Z'], ['Siguria e pacientit', 3, 'Z']])
  ]),
  officialYear(4, 'Disiplinat klinike', [
    officialSemester('MJEK', 7, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Mjekësi interne – Kardiologji', 4], ['Dermatovenerologji', 3], ['Mjekësi interne – Gastroenterologji dhe hepatologji', 3], ['Sëmundjet infektive', 3], ['Kirurgji', 4], ['Neurologji', 4], ['Onkologji klinike', 4], ['Mjekësi interne – Hematologji', 3], ['Mamografia, ultratingulli dhe scintimamografia', 2, 'Z'], ['Radiologjia intervente në mjekësinë moderne', 2, 'Z'], ['Sindromet e organeve specifike në sëmundjet infektive', 2, 'Z'], ['Bazat e gerontologjisë dhe geriatrisë', 2, 'Z'], ['Përdorimi i antibiotikëve dhe rezistenca', 2, 'Z'], ['Kujdesi holistik', 2, 'Z']]),
    officialSemester('MJEK', 8, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Mjekësi interne – Nefrologji', 3], ['Mjekësi interne – Endokrinologji', 3], ['Mjekësi interne – Reumatologji', 2], ['Psikiatri', 3], ['Kirurgji', 4], ['Anesteziologji dhe reanimacion', 3], ['Biokimi klinike', 3], ['Sëmundjet infektive', 4], ['Mjekësi urgjente', 3], ['Dermatozat e trashëguara dhe klasifikimi', 2, 'Z'], ['Infeksionet te personat e imunokompromituar', 2, 'Z'], ['Alergologjia', 2, 'Z'], ['Rehabilitimi mjekësor në geriatri', 2, 'Z'], ['Trauma kirurgjike', 2, 'Z'], ['Mjekësia e punës', 2, 'Z'], ['Cilësia në kujdesin shëndetësor', 2, 'Z']])
  ]),
  officialYear(5, 'Mjekësi klinike dhe praktikë', [
    officialSemester('MJEK', 9, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Kirurgji', 4], ['Pediatri', 5, 'O', 'med303'], ['Gjinekologji me obstetrikë', 4], ['Otorinolaringologji', 4], ['Ortopedia dhe traumatologjia e sistemit osteomuskular', 4], ['Mjekësia fizikale dhe rehabilitimi', 3], ['Kirurgji maksillofaciale', 4], ['Kujdesi paliativ', 2, 'Z'], ['Farmakogjenetikë klinike', 2, 'Z'], ['Trajtimi i dhimbjes akute dhe kronike', 2, 'Z'], ['Mjekësi transfuzive', 2, 'Z'], ['Patologjia molekulare', 2, 'Z'], ['Sëmundjet akute kirurgjike abdominale', 2, 'Z'], ['Ultratingulli në gjinekologji', 2, 'Z']]),
    officialSemester('MJEK', 10, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Farmakologji dhe toksikologji klinike', 3], ['Epidemiologji', 3], ['Pediatri', 4], ['Gjinekologji me obstetrikë', 5], ['Gjenetika mjekësore', 3], ['Oftalmologji', 3], ['Mjekësi ligjore', 4], ['Praktikë klinike në gjinekologji', 3], ['Lëndimet sportive të sistemit osteomuskular', 2, 'Z'], ['Anomalitë e refraksionit', 2, 'Z'], ['Kujdesi ndaj personave të verbër', 2, 'Z'], ['Digjitalizimi në radiologji', 2, 'Z'], ['Ultratingulli në ortopedi', 2, 'Z'], ['Procedurat endoskopike dhe laparoskopike', 2, 'Z'], ['Projekti shkencor', 2, 'Z']])
  ]),
  officialYear(6, 'Rotacionet klinike dhe diplomimi', [
    officialSemester('MJEK', 11, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Pediatri', 0], ['Gjinekologji me obstetrikë', 0], ['Neurologji dhe psikiatri', 0], ['Oftalmologji', 0], ['Kardiologji', 0], ['Pulmologji', 0], ['Nefrologji', 0], ['Endokrinologji', 0], ['Hematologji', 0], ['Reumatologji', 0], ['Gastroenterologji', 0], ['Shëndet publik', 0], ['Dermatovenerologji', 0], ['Mjekësi familjare', 0], ['Mjekësi urgjente', 0], ['Anesteziologji', 0], ['Sëmundje infektive', 0], ['Otorinolaringologji', 0], ['Kirurgji maksillofaciale', 0]]),
    officialSemester('MJEK', 12, OFFICIAL_CATALOG_SOURCES.mjekesi, [['Kirurgji e fëmijëve', 0], ['Kirurgji torakale', 0], ['Kirurgji abdominale', 0], ['Urologji', 0], ['Kirurgji vaskulare', 0], ['Kirurgji plastike', 0], ['Neurokirurgji', 0], ['Mjekësi ligjore', 0], ['Ortopedi', 0], ['Mjekësi fizikale me rehabilitim', 0], ['Toksikologji klinike', 0], ['Punimi i diplomës', 20, 'O', 'med304']])
  ])
];
const ALL_YEAR_EXAMS = {
  'psikologji': YEAR_EXAMS,
  'shkenca-kompjuterike': CS_YEAR_EXAMS,
  'mjekesi': MED_YEAR_EXAMS
};
/* ───────── LEXUESI I KAPITULLIT: teksti i plotë, thekso / shënim / shpjego / kartelë ───────── */
const UNIT_READER_ICONS = {
  book: "M3 5h6a3 3 0 013 3v12a2 2 0 00-2-2H3zM21 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0012 3z",
  list: "M5 6h14M5 12h14M5 18h9",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
  back: "M15 18l-6-6 6-6",
  pen: "M4 20h4L20 8l-4-4L4 16zM14 6l4 4",
  note: "M5 4h14v12l-4 4H5zM15 20v-4h4",
  card: "M4 7h16v12H4zM7 4h10",
  close: "M6 6l12 12M18 6L6 18",
  ok: "M5 12l5 5L20 7"
};
const unitReaderIcon = (d, cls) => React.createElement('svg', { className: cls || 'w-5 h-5', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: '1.8', strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, React.createElement('path', { d }));
const UNIT_HL_KEY = 'u_read_highlights';
const UNIT_POS_KEY = 'u_read_positions';
const unitReadJson = key => { try { const value = JSON.parse(unitStorage.getItem(key) || '{}'); return value && typeof value === 'object' ? value : {}; } catch { return {}; } };
const unitReadSave = (key, value) => { try { unitStorage.setItem(key, JSON.stringify(value)); } catch { /* ruajtja është opsionale */ } };
const UNIT_MARK_STYLE = 'background:#fde68a;color:#1f2937;border-radius:3px;padding:0 2px;cursor:pointer';
const unitWrapHighlight = (root, text) => {
  if (!root || !text) return false;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (node.parentElement && node.parentElement.closest('mark[data-hl]')) continue;
    const at = node.nodeValue.indexOf(text);
    if (at < 0) continue;
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + text.length);
    const mark = document.createElement('mark');
    mark.setAttribute('data-hl', '1');
    mark.style.cssText = UNIT_MARK_STYLE;
    range.surroundContents(mark);
    return true;
  }
  return false;
};
const UnitChapterReader = ({ courseTitle, chapters, chapterIdx, chapterAccess, html, fontSize, isRead, hlKey, posKey, onClose, onMode, onChapter, onFinish, onFontSize, onAction, onNotice }) => {
  const h = React.createElement;
  const scrollRef = useRef(null);
  const contentRef = useRef(null);
  const rangeRef = useRef(null);
  const saveTimer = useRef(null);
  const [pct, setPct] = useState(0);
  const [sel, setSel] = useState(null);
  const htmlProp = useMemo(() => ({ __html: html }), [html]);
  const chapter = chapters[chapterIdx] || {};
  const chTitle = typeof chapter === 'string' ? chapter : chapter.title || `Kapitulli ${chapterIdx + 1}`;
  const chTime = typeof chapter === 'string' ? '' : chapter.time || '';

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = previous; document.removeEventListener('keydown', onKey); };
  }, []);

  useEffect(() => {
    const root = contentRef.current;
    if (root) {
      const saved = unitReadJson(UNIT_HL_KEY)[hlKey] || [];
      saved.forEach(text => { try { unitWrapHighlight(root, text); } catch { /* teksti nuk përputhet më */ } });
    }
    const scroller = scrollRef.current;
    if (!scroller) return;
    let frac = Math.min(1, Math.max(0, Number(unitReadJson(UNIT_POS_KEY)[posKey]) || 0));
    if (isRead && frac > 0.95) frac = 0;
    scroller.scrollTop = 0;
    const frame = requestAnimationFrame(() => {
      scroller.scrollTop = frac * Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      setPct(Math.round(frac * 100));
    });
    setSel(null);
    return () => cancelAnimationFrame(frame);
  }, [hlKey, html]);

  useEffect(() => {
    const onSelection = () => {
      const selection = window.getSelection();
      const root = contentRef.current;
      if (!selection || selection.isCollapsed || !selection.rangeCount || !root) { setSel(current => (current && current.kind === 'select' ? null : current)); return; }
      const range = selection.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) { setSel(current => (current && current.kind === 'select' ? null : current)); return; }
      const text = selection.toString().replace(/\s+/g, ' ').trim();
      if (text.length < 3) return;
      rangeRef.current = range.cloneRange();
      const rect = range.getBoundingClientRect();
      const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      setSel({ kind: 'select', text, x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom, below: coarse || rect.top < 96 });
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const onScroll = () => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const max = scroller.scrollHeight - scroller.clientHeight;
    const frac = max > 0 ? Math.min(1, scroller.scrollTop / max) : 1;
    setPct(Math.round(frac * 100));
    setSel(current => (current ? null : current));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const all = unitReadJson(UNIT_POS_KEY);
      all[posKey] = Math.round(frac * 1000) / 1000;
      unitReadSave(UNIT_POS_KEY, all);
    }, 300);
  };
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  const clearSelection = () => { try { window.getSelection().removeAllRanges(); } catch { /* s'ka rëndësi */ } setSel(null); };
  const doHighlight = () => {
    const range = rangeRef.current;
    if (!range) return;
    const text = range.toString();
    try {
      const mark = document.createElement('mark');
      mark.setAttribute('data-hl', '1');
      mark.style.cssText = UNIT_MARK_STYLE;
      range.surroundContents(mark);
    } catch {
      onNotice('Zgjidh tekst brenda një paragrafi për ta theksuar.');
      clearSelection();
      return;
    }
    const all = unitReadJson(UNIT_HL_KEY);
    all[hlKey] = (all[hlKey] || []).concat(text);
    unitReadSave(UNIT_HL_KEY, all);
    clearSelection();
  };
  const removeHighlight = () => {
    const mark = sel && sel.mark;
    if (!mark || !mark.parentNode) { setSel(null); return; }
    const text = mark.textContent;
    const parent = mark.parentNode;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
    parent.normalize();
    const all = unitReadJson(UNIT_HL_KEY);
    const list = all[hlKey] || [];
    const at = list.indexOf(text);
    if (at >= 0) list.splice(at, 1);
    all[hlKey] = list;
    unitReadSave(UNIT_HL_KEY, all);
    setSel(null);
  };
  const onContentClick = event => {
    const mark = event.target && event.target.closest ? event.target.closest('mark[data-hl]') : null;
    const selection = window.getSelection();
    if (!mark || (selection && !selection.isCollapsed)) return;
    const rect = mark.getBoundingClientRect();
    setSel({ kind: 'mark', mark, x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom, below: rect.top < 96 });
  };

  const remaining = (() => {
    const total = parseInt(chTime, 10);
    if (!Number.isFinite(total)) return '';
    const left = Math.max(0, Math.ceil(total * (1 - pct / 100)));
    return left > 0 ? `Edhe ~${left} min në këtë kapitull` : 'Kapitulli u lexua';
  })();
  const modes = [
    { id: 'read', label: 'Lexo', icon: UNIT_READER_ICONS.book },
    { id: 'lesson', label: 'Mëso', icon: UNIT_READER_ICONS.bulb },
    { id: 'summary', label: 'Përmbledhje', icon: UNIT_READER_ICONS.list },
    { id: 'practice', label: 'Praktiko', icon: UNIT_READER_ICONS.bolt }
  ];
  const keepSelection = event => event.preventDefault();
  const toolBtn = (key, label, icon, onClick) => h('button', {
    key, type: 'button', onMouseDown: keepSelection, onClick,
    className: 'flex flex-col items-center gap-1 px-3.5 py-2 text-white cursor-pointer hover:bg-white/10 first:rounded-l-2xl last:rounded-r-2xl'
  }, unitReaderIcon(icon, 'w-[18px] h-[18px]'), h('span', { className: 'text-[11px] font-semibold' }, label));
  const toolbar = sel ? h('div', {
    role: 'toolbar', 'aria-label': 'Veprimet e tekstit',
    style: { position: 'fixed', zIndex: 5, left: Math.min(Math.max(sel.x, 150), Math.max(150, window.innerWidth - 150)), top: sel.below ? sel.bottom + 12 : sel.top - 12, transform: sel.below ? 'translateX(-50%)' : 'translate(-50%, -100%)' },
    className: 'flex bg-slate-900 dark:bg-slate-600 dark:ring-1 dark:ring-white/25 rounded-2xl shadow-2xl divide-x divide-white/10'
  }, sel.kind === 'mark'
    ? [toolBtn('rm', 'Hiq theksimin', UNIT_READER_ICONS.close, removeHighlight)]
    : [
      toolBtn('hl', 'Thekso', UNIT_READER_ICONS.pen, doHighlight),
      toolBtn('note', 'Shënim', UNIT_READER_ICONS.note, () => { onAction('note', sel.text); clearSelection(); }),
      toolBtn('explain', 'Shpjego', UNIT_READER_ICONS.bulb, () => { onAction('explain', sel.text); clearSelection(); }),
      toolBtn('card', 'Kartelë', UNIT_READER_ICONS.card, () => { onAction('card', sel.text); clearSelection(); })
    ]) : null;

  const segment = modes.map(mode => h('button', {
    key: mode.id, type: 'button', onClick: () => mode.id !== 'read' && onMode(mode.id), 'aria-current': mode.id === 'read' ? 'page' : undefined,
    className: `flex items-center gap-2 px-4 h-10 rounded-full text-[14px] font-semibold cursor-pointer transition-colors ${mode.id === 'read' ? 'bg-brand-600 text-white' : 'text-secondary hover:text-primary'}`
  }, unitReaderIcon(mode.icon, 'w-4 h-4'), mode.label));
  const tabBar = modes.map(mode => h('button', {
    key: mode.id, type: 'button', onClick: () => mode.id !== 'read' && onMode(mode.id), 'aria-current': mode.id === 'read' ? 'page' : undefined,
    className: `flex-1 flex flex-col items-center gap-1 py-2 cursor-pointer ${mode.id === 'read' ? 'text-brand-600 dark:text-brand-300' : 'text-tertiary'}`
  }, unitReaderIcon(mode.icon, 'w-[22px] h-[22px]'), h('span', { className: 'text-[11px] font-semibold' }, mode.label)));
  const serif = "Georgia, 'Times New Roman', serif";

  return ReactDOM.createPortal(h('div', { className: 'course-chapter-reader fixed inset-0 z-[70] flex flex-col modal-bg', role: 'dialog', 'aria-label': `Leximi: ${chTitle}` },
    h('div', { className: 'chapter-reader-bar flex items-center gap-2 px-3 lg:px-5 h-14 lg:h-16 shrink-0' },
      h('button', { type: 'button', onClick: onClose, 'aria-label': 'Kthehu te lënda', className: 'h-10 pl-1 pr-3 rounded-full flex items-center gap-1 text-primary lg:text-brand-600 lg:dark:text-brand-300 hover-surface cursor-pointer shrink-0' },
        unitReaderIcon(UNIT_READER_ICONS.back, 'w-6 h-6 lg:w-5 lg:h-5'), h('span', { className: 'hidden lg:inline text-[14px] font-semibold' }, courseTitle)),
      h('div', { className: 'flex-1 min-w-0 text-center lg:hidden' },
        h('div', { className: 'text-[11.5px] font-semibold text-tertiary truncate' }, courseTitle),
        h('div', { className: 'text-[14px] font-bold text-primary' }, `Kapitulli ${chapterIdx + 1}`)),
      h('div', { className: 'hidden lg:flex flex-1 justify-center' }, h('div', { className: 'flex gap-1 p-1 rounded-full bg-black/[0.05] dark:bg-white/10' }, segment)),
      h('button', { type: 'button', onClick: onFontSize, 'aria-label': 'Madhësia e tekstit', title: 'Madhësia e tekstit', style: { fontFamily: serif }, className: 'w-10 h-10 rounded-full flex items-center justify-center text-[17px] font-bold text-primary hover-surface cursor-pointer shrink-0' }, 'Aa')),
    h('div', { className: 'chapter-reader-progress h-[3px] shrink-0', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': 'Progresi i leximit' },
      h('span', { className: 'block h-full', style: { width: `${pct}%` } })),
    h('div', { className: 'flex flex-1 min-h-0' },
      h('aside', { className: 'hidden lg:block w-[300px] shrink-0 overflow-y-auto border-r border-black/5 dark:border-white/10 p-5' },
        h('div', { className: 'text-[13px] font-semibold text-tertiary mb-3' }, 'Kapitujt'),
        h('div', { className: 'space-y-1' }, chapters.map((ch, i) => h('button', {
          key: i, type: 'button', disabled: chapterAccess && !chapterAccess[i], title: chapterAccess && !chapterAccess[i] ? 'Përfundo kapitullin paraprak' : undefined, onClick: () => i !== chapterIdx && onChapter(i),
          className: `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${i === chapterIdx ? 'bg-brand-600/10' : 'hover-surface'}`
        },
          h('span', { className: `w-6 h-6 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 ${i === chapterIdx ? 'bg-brand-600 text-white' : 'border border-default text-tertiary'}` }, i + 1),
          h('span', { className: `text-[14px] ${i === chapterIdx ? 'font-bold text-primary' : 'text-secondary'}` }, typeof ch === 'string' ? ch : ch.title || `Kapitulli ${i + 1}`))))),
      h('div', { ref: scrollRef, onScroll, className: 'flex-1 overflow-y-auto', style: { overscrollBehavior: 'contain' } },
        h('div', { className: 'chapter-reader-content' },
          h('header', { className: 'chapter-reader-heading' },
            h('p', null, [`Kapitulli ${chapterIdx + 1}`, chTime].filter(Boolean).join(' · ')),
            h('h1', { style: { fontFamily: serif } }, chTitle)),
          h('div', { ref: contentRef, onClick: onContentClick, style: { fontFamily: serif, fontSize: `${fontSize + 2.5}px` }, className: 'chapter-reader-text prose dark:prose-invert max-w-none text-primary', dangerouslySetInnerHTML: htmlProp }),
          h('div', { className: 'chapter-reader-end space-y-3' },
            isRead
              ? h('p', { className: 'flex items-center justify-center gap-2 text-[14px] font-semibold text-brand-600 dark:text-brand-300' }, unitReaderIcon(UNIT_READER_ICONS.ok, 'w-4 h-4'), 'Ky kapitull u lexua')
              : h('button', { type: 'button', onClick: onFinish, className: 'chapter-reader-finish' }, 'Përfundo kapitullin'),
            chapterIdx < chapters.length - 1 && h('button', { type: 'button', disabled: chapterAccess && !chapterAccess[chapterIdx + 1], title: chapterAccess && !chapterAccess[chapterIdx + 1] ? 'Përfundo kapitullin paraprak' : undefined, onClick: () => onChapter(chapterIdx + 1), className: 'w-full min-h-12 px-4 rounded-xl border border-default text-[15px] font-semibold text-primary hover-surface cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed' }, `Kapitulli ${chapterIdx + 2} · ${typeof chapters[chapterIdx + 1] === 'string' ? chapters[chapterIdx + 1] : (chapters[chapterIdx + 1] && chapters[chapterIdx + 1].title) || ''}`),
            chapterIdx > 0 && h('button', { type: 'button', onClick: () => onChapter(chapterIdx - 1), className: 'w-full h-10 text-[14px] font-medium text-tertiary hover:text-primary cursor-pointer' }, 'Kapitulli i mëparshëm')))))
    ,
    h('div', { className: 'chapter-reader-footer shrink-0 border-t border-black/5 dark:border-white/10' },
      h('div', { className: 'flex items-center justify-between px-5 lg:px-8 py-2.5 lg:h-12 text-[12.5px] lg:text-[13px] text-tertiary' }, h('span', null, `Kapitulli ${chapterIdx + 1} nga ${chapters.length}`), h('span', null, remaining)),
      h('div', { className: 'flex border-t border-black/5 dark:border-white/10 lg:hidden' }, tabBar),
      h('div', { className: 'chapter-reader-safe-area lg:hidden' })),
    toolbar), document.body);
};

/* ───────── LIBRI I NGARKUAR (PDF): lexim faqe për faqe ───────── */
const UNIT_BOOK_POS = 'u_book_pos';
const UNIT_BOOK_HL = 'u_book_highlights';
const UNIT_BOOK_BM = 'u_book_bookmarks';
const UNIT_BOOK_ICONS = {
  list: "M5 6h14M5 12h14M5 18h9",
  search: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.3-4.3",
  pen: "M4 20h4L20 8l-4-4L4 16zM14 6l4 4",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 00-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0012 3z",
  book: "M3 5h6a3 3 0 013 3v12a2 2 0 00-2-2H3zM21 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
  back: "M15 18l-6-6 6-6",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  note: "M5 4h14v12l-4 4H5zM15 20v-4h4",
  card: "M4 7h16v12H4zM7 4h10",
  mark: "M6 3h12v18l-6-4-6 4z",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  zoom: "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.3-4.3M8 11h6M11 8v6",
  upload: "M12 16V4M7 9l5-5 5 5M4 20h16"
};
const UNIT_BOOK_CSS = `
.ubk-text{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden;line-height:1;text-align:initial;-webkit-text-size-adjust:none;text-size-adjust:none;forced-color-adjust:none}
.ubk-text span,.ubk-text br{color:transparent;position:absolute;white-space:pre;cursor:text;transform-origin:0 0}
.ubk-text ::selection{background:rgba(79,91,213,.4)}
.ubk-text .endOfContent{display:none}
`;
const UnitBookPage = ({ pdf, pageNum, boxW, boxH, zoom, highlights, onRatio, renderScale = 1, onMargins, findMatch }) => {
  const h = React.createElement;
  const canvasRef = useRef(null);
  const textRef = useRef(null);
  const findLayer = useRef(null);
  window.FakultetiMaterialReader.useFindHighlight(findLayer, findMatch);
  const marginsMeasured = useRef(false);
  const [base, setBase] = useState(null);
  useEffect(() => {
    let off = false;
    setBase(null);
    pdf.getPage(pageNum).then(page => {
      if (off) return;
      const view = page.getViewport({ scale: 1 });
      setBase({ w: view.width, h: view.height });
      onRatio?.(pageNum, view.width / view.height);
    }).catch(() => {});
    return () => { off = true; };
  }, [pdf, pageNum, onRatio]);
  const scale = base && boxW > 0 && boxH > 0 ? Math.max(0.1, Math.min(boxW / base.w, boxH / base.h)) * zoom : 0;
  useEffect(() => {
    if (!base || !scale) return undefined;
    let cancelled = false;
    let task = null;
    let textTask = null;
    const timer = setTimeout(async () => {
      try {
        const page = await pdf.getPage(pageNum);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        let ratio = Math.min(window.devicePixelRatio || 1, 2) * renderScale;
        if (viewport.width * viewport.height * ratio * ratio > 3500000) ratio = Math.sqrt(3500000 / (viewport.width * viewport.height));
        const shadow = document.createElement('canvas');
        shadow.width = Math.max(1, Math.floor(viewport.width * ratio));
        shadow.height = Math.max(1, Math.floor(viewport.height * ratio));
        const renderParams = { canvasContext: shadow.getContext('2d'), viewport, background: '#ffffff' };
        if (ratio !== 1) renderParams.transform = [ratio, 0, 0, ratio, 0, 0];
        task = page.render(renderParams);
        await task.promise;
        if (cancelled || !canvasRef.current) return;
        if (onMargins && !marginsMeasured.current) {
          marginsMeasured.current = true;
          onMargins(pageNum, window.FakultetiMaterialReader.bookPaperMargins(shadow));
        }
        const canvas = canvasRef.current;
        canvas.width = shadow.width;
        canvas.height = shadow.height;
        canvas.getContext('2d').drawImage(shadow, 0, 0);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const layer = textRef.current;
        const lib = window.pdfjsLib;
        if (layer && lib) {
          layer.innerHTML = '';
          layer.style.setProperty('--scale-factor', String(viewport.scale));
          layer.style.setProperty('--total-scale-factor', String(viewport.scale));
          if (typeof lib.renderTextLayer === 'function') {
            textTask = lib.renderTextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport, textDivs: [] });
            await textTask.promise;
          } else if (lib.TextLayer) {
            textTask = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport });
            await textTask.render();
          }
        }
      } catch (error) {
        if (!(error && (error.name === 'RenderingCancelledException' || error.name === 'AbortException'))) console.warn('Faqja nuk u vizatua:', error);
      }
    }, 60);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      try { if (task) task.cancel(); } catch { /* ok */ }
      try { if (textTask) textTask.cancel(); } catch { /* ok */ }
    };
  }, [pdf, pageNum, base, scale, renderScale, onMargins]);
  const width = base ? base.w * scale : Math.max(0, boxW);
  const height = base ? base.h * scale : Math.max(0, boxH);
  return h('div', { 'data-bpage': pageNum, style: { position: 'relative', width, height, background: '#fff', boxShadow: '0 2px 14px rgba(15,23,42,.22)', flexShrink: 0 } },
    h('canvas', { ref: canvasRef, style: { display: 'block', width, height } }),
    h('div', { ref: textRef, className: 'ubk-text' }),
    h('div', { ref: findLayer, className: 'br-find-marks', 'aria-hidden': true }),
    h('div', { style: { position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'multiply' } },
      (highlights || []).filter(item => item.page === pageNum).map(item => item.rects.map((rect, i) => h('span', {
        key: `${item.id}-${i}`,
        style: { position: 'absolute', left: `${rect[0] * 100}%`, top: `${rect[1] * 100}%`, width: `${rect[2] * 100}%`, height: `${rect[3] * 100}%`, background: 'rgba(253,224,71,.55)', borderRadius: 2 }
      })))));
};
const unitBookPagination = (layout, width, numPages, target) => {
  const spread = layout !== 'scroll' && (layout === 'spread' ? width >= 768 : layout === 'auto' && width >= 1024) && numPages > 1;
  const clamped = Math.max(1, Math.min(Math.floor(Number(target) || 1), numPages));
  const anchor = !spread || clamped === 1 ? clamped : clamped % 2 === 0 ? clamped : clamped - 1;
  const shown = !spread || anchor === 1 || anchor + 1 > numPages ? [anchor] : [anchor, anchor + 1];
  return { spread, anchor, shown };
};
const UnitBookScrollPage = ({ pdf, pageNum, width, zoom, highlights, rootRef, onVisible, findMatch }) => {
  const hostRef = useRef(null);
  const visibleRef = useRef(onVisible);
  visibleRef.current = onVisible;
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(1.4142);
  useEffect(() => {
    const host = hostRef.current, root = rootRef.current;
    if (!host || !root) return;
    if (typeof IntersectionObserver !== 'function') { setNear(true); return; }
    const nearby = new IntersectionObserver(entries => setNear(entries[0].isIntersecting), { root, rootMargin: '800px 0px' });
    const active = new IntersectionObserver(entries => { if (entries[0].isIntersecting) visibleRef.current(pageNum); }, { root, rootMargin: '-40% 0px -40% 0px' });
    nearby.observe(host); active.observe(host);
    return () => { nearby.disconnect(); active.disconnect(); };
  }, [rootRef, pageNum]);
  useEffect(() => {
    if (!near) return;
    let cancelled = false;
    pdf.getPage(pageNum).then(page => { const v = page.getViewport({ scale: 1 }); if (!cancelled) setRatio(v.height / v.width); }).catch(() => {});
    return () => { cancelled = true; };
  }, [near, pdf, pageNum]);
  return React.createElement('div', { ref: hostRef, 'data-scroll-page': pageNum, style: { width: width * zoom, minHeight: width * ratio * zoom, flexShrink: 0, scrollMarginTop: 12 } },
    near ? React.createElement(UnitBookPage, { pdf, pageNum, boxW: width, boxH: width * ratio, zoom, highlights, findMatch }) : null);
};
const UnitBookReader = ({ courseId, title, meta, onClose, onMode, onAction, onNotice, startMatch }) => {
  const h = React.createElement;
  const ic = UNIT_BOOK_ICONS;
  const icon = (d, cls) => unitReaderIcon(d, cls || 'w-5 h-5');
  const [status, setStatus] = useState('loading');
  const [errorText, setErrorText] = useState('');
  const [numPages, setNumPages] = useState(meta.pages || 1);
  const [page, setPage] = useState(() => {
    const pos = unitReadJson(UNIT_BOOK_POS)[courseId];
    return startMatch?.page || Math.max(1, Math.min(Number(pos && pos.page) || 1, meta.pages || 1));
  });
  const [zoom, setZoom] = useState(1);
  const [vw, setVw] = useState(() => window.innerWidth);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [controls, setControls] = useState(false);
  const bookReading = window.FakultetiMaterialReader;
  const [readingPreferences, setReadingPreferences] = useState(() => bookReading.bookPreferences(unitStorage));
  bookReading.useReaderNavigation(true, onClose);
  const [layout, setLayout] = useState(() => {
    try { const value = unitStorage.getItem('u_book_layout'); return ['auto','page','spread'].includes(value) ? value : 'page'; } catch { return 'page'; }
  });
  const changeLayout = value => { setLayout(value); setSel(null); try { unitStorage.setItem('u_book_layout', value); } catch {} };
  const continuous = layout === 'scroll';
  const [panel, setPanel] = useState(null);
  const [finding, setFinding] = useState(false);
  const [findMatch, setFindMatch] = useState(startMatch || null);
  const closeFind = () => { setFinding(false); setFindMatch(null); };
  const [sel, setSel] = useState(null);
  const [highlights, setHighlights] = useState(() => unitReadJson(UNIT_BOOK_HL)[courseId] || []);
  const [bookmarks, setBookmarks] = useState(() => unitReadJson(UNIT_BOOK_BM)[courseId] || []);
  const pdfRef = useRef(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const stageRef = useRef(null);
  const readerShellRef = useRef(null);
  React.useLayoutEffect(() => { bookReading.requestBookFullscreen(readerShellRef.current); }, []);
  const rangeRef = useRef(null);
  useEffect(() => {
    const node = stageRef.current;
    if (node) return bookReading.bindReadingTap(node, () => setControls(value => !value));
  }, []);
  useEffect(() => {
    const node = stageRef.current, content = node?.firstElementChild;
    if (!continuous && !unitBookPagination(layout, vw, numPages, page).spread) return;
    if (status !== 'ready' || !node || !content) return;
    return bookReading.bindRenderedZoom(node, content, value => setZoom(value), zoom);
  }, [status, layout, zoom, vw, numPages]);
  const changeReadingPreferences = value => {
    setReadingPreferences(value);
    if (!bookReading.saveBookPreferences(unitStorage, value)) onNotice('Cilësimet e leximit nuk u ruajtën.');
  };


  useEffect(() => {
    if (!document.getElementById('ubk-css')) {
      const style = document.createElement('style');
      style.id = 'ubk-css';
      style.textContent = UNIT_BOOK_CSS;
      document.head.appendChild(style);
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await UnitPdfStore.getPdf(meta.pdfId);
        if (!stored || !stored.blob) throw new Error('Libri nuk gjendet në këtë pajisje. Ngarkoje sërish nga faqja e lëndës.');
        const bytes = new Uint8Array(await stored.blob.arrayBuffer());
        const lib = await ensurePdfJs();
        const doc = await lib.getDocument({ isEvalSupported: false, data: bytes }).promise;
        if (cancelled) { try { doc.destroy(); } catch { /* ok */ } return; }
        pdfRef.current = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPage(current => Math.max(1, Math.min(current, doc.numPages)));
        setStatus('ready');
      } catch (error) {
        if (!cancelled) { setErrorText(error && error.message ? error.message : 'Libri nuk u hap.'); setStatus('error'); }
      }
    })();
    return () => {
      cancelled = true;
      if (pdfRef.current) { try { pdfRef.current.destroy(); } catch { /* ok */ } pdfRef.current = null; }
    };
  }, [meta.pdfId]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    const measure = () => { setStage({ w: node.clientWidth, h: node.clientHeight }); setVw(window.innerWidth); };
    measure();
    let observer = null;
    if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(measure); observer.observe(node); }
    window.addEventListener('resize', measure);
    return () => { if (observer) observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [status]);

  const { spread, anchor, shown } = unitBookPagination(layout, vw, numPages, page);
  const norm = target => unitBookPagination(layout, vw, numPages, target).anchor;
  const goTo = target => {
    const nextPage = norm(Number(target) || 1);
    setPage(nextPage); setSel(null); setZoom(1);
    if (continuous) stageRef.current?.querySelector(`[data-scroll-page="${nextPage}"]`)?.scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  useEffect(() => {
    if (status !== 'ready') return;
    const frame = requestAnimationFrame(() => {
      if (continuous) stageRef.current?.querySelector(`[data-scroll-page="${anchor}"]`)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      else if (stageRef.current) { stageRef.current.scrollTop = 0; stageRef.current.scrollLeft = 0; }
    });
    return () => cancelAnimationFrame(frame);
  }, [layout, status]);
  const next = () => { const last = shown[shown.length - 1]; if (last < numPages) goTo(last + 1); };
  const prev = () => { if (shown[0] > 1) goTo(shown[0] - 1); };

  useEffect(() => {
    const timer = setTimeout(() => {
      const all = unitReadJson(UNIT_BOOK_POS);
      all[courseId] = { page: anchor, at: Date.now() };
      unitReadSave(UNIT_BOOK_POS, all);
    }, 400);
    return () => clearTimeout(timer);
  }, [anchor, courseId]);

  useEffect(() => {
    const onKey = event => {
      if (event.defaultPrevented) return;
      if (event.target && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) && event.target.type !== 'range') return;
      if (event.key === 'Escape') { if (finding) closeFind(); else if (panel) setPanel(null); else onClose(); }
      else if (event.key === 'ArrowRight' || event.key === 'PageDown') { event.preventDefault(); next(); }
      else if (event.key === 'ArrowLeft' || event.key === 'PageUp') { event.preventDefault(); prev(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const onSelection = () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || !selection.rangeCount) { setSel(current => (current ? null : current)); return; }
      const range = selection.getRangeAt(0);
      const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const host = startEl && startEl.closest ? startEl.closest('[data-bpage]') : null;
      if (!host) { setSel(current => (current ? null : current)); return; }
      const text = selection.toString().replace(/\s+/g, ' ').trim();
      if (text.length < 3) return;
      rangeRef.current = { range: range.cloneRange(), page: Number(host.getAttribute('data-bpage')) };
      const rect = range.getBoundingClientRect();
      const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
      setSel({ text, x: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom, below: coarse || rect.top < 96 });
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const clearSelection = () => { try { window.getSelection().removeAllRanges(); } catch { /* ok */ } setSel(null); };
  const saveHighlights = list => {
    setHighlights(list);
    const all = unitReadJson(UNIT_BOOK_HL);
    all[courseId] = list;
    unitReadSave(UNIT_BOOK_HL, all);
  };
  const doHighlight = () => {
    const saved = rangeRef.current;
    if (!saved) return;
    const host = document.querySelector(`[data-bpage="${saved.page}"]`);
    if (!host) { clearSelection(); return; }
    const box = host.getBoundingClientRect();
    const rects = [];
    Array.from(saved.range.getClientRects()).forEach(rect => {
      if (rect.width < 2 || rect.height < 2) return;
      const item = [(rect.left - box.left) / box.width, (rect.top - box.top) / box.height, rect.width / box.width, rect.height / box.height];
      const dup = rects.some(other => Math.abs(other[0] - item[0]) < 0.002 && Math.abs(other[1] - item[1]) < 0.002 && Math.abs(other[2] - item[2]) < 0.004);
      if (!dup && item[0] >= -0.01 && item[0] <= 1.01) rects.push(item);
    });
    if (!rects.length) { onNotice('Zgjidh tekst brenda faqes për ta theksuar.'); clearSelection(); return; }
    saveHighlights(highlights.concat({ id: `h${Date.now()}`, page: saved.page, text: saved.range.toString().replace(/\s+/g, ' ').trim().slice(0, 400), rects }));
    clearSelection();
  };
  const toggleBookmark = () => {
    const has = bookmarks.includes(anchor);
    const list = has ? bookmarks.filter(value => value !== anchor) : bookmarks.concat(anchor).sort((a, b) => a - b);
    setBookmarks(list);
    const all = unitReadJson(UNIT_BOOK_BM);
    all[courseId] = list;
    unitReadSave(UNIT_BOOK_BM, all);
    onNotice(has ? 'Faqeshënuesi u hoq.' : `Faqja ${anchor} u ruajt si faqeshënues.`);
  };

  const outline = meta.outline || [];
  const currentChapter = (() => { let found = null; outline.forEach(item => { if (item.level === 0 && item.page <= anchor) found = item; }); return found; })();
  const pageLabel = shown.length > 1 ? `${shown[0]}–${shown[1]}` : `${shown[0]}`;
  const pct = Math.round((shown[shown.length - 1] / numPages) * 100);
  const boxW = spread ? Math.max(0, (stage.w - 72) / 2) : Math.max(0, stage.w - 24);
  const boxH = Math.max(0, stage.h - (spread ? 40 : 24));
  const modes = [
    { id: 'read', label: 'Lexo', icon: ic.book },
    { id: 'lesson', label: 'Mëso', icon: ic.bulb },
    { id: 'summary', label: 'Përmbledhje', icon: ic.list },
    { id: 'practice', label: 'Praktiko', icon: ic.bolt }
  ];
  const isMarked = bookmarks.includes(anchor);
  const layoutSelect = h('select', {
    value: layout, 'aria-label': 'Pamja e librit', onChange: event => changeLayout(event.target.value),
    className: 'h-9 max-w-[132px] rounded-xl border border-default input-bg text-primary text-[12px] font-semibold px-2 cursor-pointer'
  }, h('option', { value: 'auto' }, 'Automatike'), h('option', { value: 'page' }, 'Një faqe'), h('option', { value: 'spread', disabled: vw < 768 }, 'Dy faqe'), h('option', { value: 'scroll' }, 'Rrjedhje'));
  const topBar = h(bookReading.BookChrome, {
    title, subtitle: currentChapter?.title, visible: controls && !finding, page: anchor, total: numPages,
    onClose, onSearch: () => setFinding(true), ready: status === 'ready', onReveal: !controls ? () => setControls(true) : undefined,
    onTools: () => { setControls(true); setPanel({ kind: 'tools' }); }
  });
  const bottomBar = null;

  const toolBtn = (key, label, d, onClick) => h('button', { key, type: 'button', onMouseDown: event => event.preventDefault(), onClick, className: 'flex flex-col items-center gap-1 px-3.5 py-2 text-white cursor-pointer hover:bg-white/10 first:rounded-l-2xl last:rounded-r-2xl' },
    icon(d, 'w-[18px] h-[18px]'), h('span', { className: 'text-[11px] font-semibold' }, label));
  const toolbar = sel ? h('div', {
    role: 'toolbar', 'aria-label': 'Veprimet e tekstit',
    style: { position: 'fixed', zIndex: 5, left: Math.min(Math.max(sel.x, 150), Math.max(150, window.innerWidth - 150)), top: sel.below ? sel.bottom + 12 : sel.top - 12, transform: sel.below ? 'translateX(-50%)' : 'translate(-50%, -100%)' },
    className: 'flex bg-slate-900 dark:bg-slate-600 dark:ring-1 dark:ring-white/25 rounded-2xl shadow-2xl divide-x divide-white/10'
  }, [
    toolBtn('hl', 'Thekso', ic.pen, doHighlight),
    toolBtn('note', 'Shënim', ic.note, () => { onAction('note', sel.text, rangeRef.current ? rangeRef.current.page : anchor); clearSelection(); }),
    toolBtn('explain', 'Shpjego', ic.bulb, () => { onAction('explain', sel.text, rangeRef.current ? rangeRef.current.page : anchor); clearSelection(); }),
    toolBtn('card', 'Kartelë', ic.card, () => { onAction('card', sel.text, rangeRef.current ? rangeRef.current.page : anchor); clearSelection(); })
  ]) : null;

  const rowBtn = (key, left, titleText, sub, right, onClick, extra) => h('div', { key, className: 'flex items-center border-t border-black/5 dark:border-white/10 first:border-t-0' },
    h('button', { type: 'button', onClick, className: 'flex-1 min-w-0 flex items-center gap-3.5 py-3 text-left cursor-pointer', style: extra && extra.indent ? { paddingLeft: extra.indent } : undefined },
      left,
      h('span', { className: 'flex-1 min-w-0' }, h('span', { className: `block text-[15px] ${extra && extra.on ? 'font-bold' : 'font-semibold'} text-primary ${extra && extra.wrap ? '' : 'truncate'}` }, titleText), sub ? h('span', { className: 'block text-[12.5px] text-tertiary mt-0.5' }, sub) : null),
      right),
    extra && extra.action ? extra.action : null);
  const closePanel = () => setPanel(null);
  const goAndClose = target => { goTo(target); setPanel(null); };
  const renderPanel = () => {
    if (!panel) return null;
    let content = null;
    if (panel.kind === 'tools') return h(bookReading.BookPanel, { title: 'Leximi', onClose: closePanel },
      h(bookReading.BookTools, { page: anchor, total: numPages, ready: status === 'ready', marked: isMarked,
        onJump: goAndClose, onMark: () => { toggleBookmark(); closePanel(); },
        onContents: () => setPanel({ kind: 'toc', tab: 'toc' }), onAppearance: () => setPanel({ kind: 'appearance' }) }));
    if (panel.kind === 'appearance') return h(bookReading.BookPanel, { title: 'Pamja e leximit', onClose: closePanel },
      h(bookReading.BookAppearance, { preferences: readingPreferences, onChange: changeReadingPreferences }),
      h('h3', null, 'Paraqitja'), layoutSelect,
      h('button', { type: 'button', className: 'br-outline-row', onClick: () => { setZoom(1); setPanel(null); } }, 'Përshtat faqen'),
      h('h3', null, 'Mjetet e mësimit'),
      modes.filter(mode => mode.id !== 'read').map(mode => h('button', { key: mode.id, type: 'button', className: 'br-outline-row', onClick: () => onMode(mode.id) }, mode.label)));
    {
      const tab = panel.tab || 'toc';
      const tabBtn = (id, label) => h('button', { key: id, type: 'button', onClick: () => setPanel({ kind: 'toc', tab: id }), className: `flex-1 h-9 rounded-full text-[13px] font-semibold cursor-pointer ${tab === id ? 'bg-white dark:bg-slate-700 shadow-sm text-primary' : 'text-tertiary'}` }, label);
      let body = null;
      if (tab === 'toc') {
        body = outline.length ? outline.map((item, i) => {
          const on = currentChapter && item.page === currentChapter.page && item.level === 0 && currentChapter.title === item.title;
          return rowBtn(`o${i}`, null, item.title, '', h('span', { className: `text-[13px] tabular-nums shrink-0 ${on ? 'font-semibold text-brand-600 dark:text-brand-300' : 'text-tertiary'}` }, item.page), () => goAndClose(item.page), { indent: item.level * 16, on });
        }) : h('p', { className: 'text-[13.5px] text-tertiary py-3 leading-relaxed' }, 'Ky libër nuk ka përmbajtje të brendshme. Përdor shiritin e faqeve ose kërkimin.');
      } else if (tab === 'hl') {
        body = highlights.length ? highlights.map(item => rowBtn(item.id,
          h('span', { className: 'w-11 shrink-0 text-[13px] font-bold text-brand-600 dark:text-brand-300 tabular-nums' }, `f. ${item.page}`),
          item.text, '', null, () => goAndClose(item.page),
          { wrap: true, action: h('button', { type: 'button', 'aria-label': 'Hiq theksimin', onClick: () => saveHighlights(highlights.filter(other => other.id !== item.id)), className: 'w-9 h-9 rounded-full flex items-center justify-center text-tertiary hover:text-primary hover-surface cursor-pointer shrink-0' }, icon(ic.trash, 'w-4 h-4')) }))
          : h('p', { className: 'text-[13.5px] text-tertiary py-3 leading-relaxed' }, 'Ende pa theksime. Zgjidh tekst në faqe dhe prek "Thekso".');
      } else {
        body = h('div', null,
          h('button', { type: 'button', onClick: toggleBookmark, className: 'w-full h-11 mb-2 rounded-xl border border-default text-[14px] font-semibold text-primary hover-surface cursor-pointer' }, isMarked ? `Hiq faqeshënuesin nga faqja ${anchor}` : `Shto faqen ${anchor}`),
          bookmarks.length ? bookmarks.map(value => rowBtn(`b${value}`, h('span', { className: 'w-8 h-8 rounded-full bg-brand-600/10 text-brand-600 dark:text-brand-300 flex items-center justify-center shrink-0' }, icon(ic.mark, 'w-4 h-4')), `Faqja ${value}`, '', null, () => goAndClose(value)))
            : h('p', { className: 'text-[13.5px] text-tertiary py-2 leading-relaxed' }, 'Ende pa faqeshënues.'));
      }
      content = h('div', null,
        h('div', { className: 'flex gap-1 p-1 rounded-full bg-black/[0.05] dark:bg-white/10 mb-3' }, tabBtn('toc', 'Përmbajtja'), tabBtn('hl', `Theksimet${highlights.length ? ` · ${highlights.length}` : ''}`), tabBtn('bm', 'Faqeshënuesit')),
        body);
    }
    return h(bookReading.BookPanel, { title: 'Përmbajtja e librit', onClose: closePanel }, content);

  };

  let stageContent;
  if (status === 'loading') stageContent = h('div', { className: 'm-auto text-[14px] text-tertiary' }, 'Duke hapur librin…');
  else if (status === 'error') stageContent = h('div', { className: 'm-auto max-w-sm text-center px-6 space-y-4' },
    h('p', { className: 'text-[15px] text-primary' }, errorText),
    h('button', { type: 'button', onClick: onClose, className: 'h-11 px-6 rounded-xl bg-brand-600 text-white text-sm font-semibold cursor-pointer' }, 'Kthehu te lënda'));
  else if (continuous && stage.w <= 24) stageContent = h('div', { className: 'm-auto text-[14px] text-tertiary' }, 'Duke hapur librin…');
  else if (continuous) stageContent = h('div', { className: 'flex flex-col items-center gap-3 mx-auto', style: { padding: 12, minWidth: '100%' } },
    Array.from({ length: numPages }, (_, i) => h(UnitBookScrollPage, { key: i + 1, pdf: pdfDoc, pageNum: i + 1, width: Math.max(1, Math.min(stage.w - 24, 900)), zoom, highlights, rootRef: stageRef, onVisible: num => setPage(num), findMatch: findMatch?.page === i + 1 ? findMatch : null })));
  else if (!spread) stageContent = h(bookReading.BookPages, { count: numPages, start: page, zoom, onZoom: setZoom, onPage: setPage,
    renderPage: (number, width, onRatio, renderScale, onMargins, active) => h(UnitBookPage, { key: number, pdf: pdfDoc, pageNum: number, boxW: width, boxH: width * 20, zoom: 1, highlights, onRatio, renderScale, onMargins, findMatch: active && findMatch?.page === number ? findMatch : null }) });
  else stageContent = h('div', { className: 'm-auto flex items-center justify-center', style: { gap: 2, padding: spread ? '20px 36px' : '12px' } },
    shown.map(num => h(UnitBookPage, { key: num, pdf: pdfDoc, pageNum: num, boxW, boxH, zoom, highlights, findMatch: findMatch?.page === num ? findMatch : null })));

  return ReactDOM.createPortal(h('div', { ref: readerShellRef, className: 'br-reader ubk-reader-shell fixed inset-0 z-[70] flex flex-col', 'data-book-reader': true, 'data-find-visible': finding && controls || undefined, 'data-theme': readingPreferences.theme, role: 'dialog', 'aria-label': `Libri: ${title}` },
    topBar,
    finding && pdfDoc && h(bookReading.BookFindBar, { pdf: pdfDoc, visible: controls, onClose: closeFind, onPick: match => { setFindMatch(match); if (match) goTo(match.page); } }),
    h('div', { className: 'br-personal-stage relative flex-1 min-h-0' },
      h('div', { ref: stageRef, 'data-book-layout': layout, 'data-book-paged': !continuous && !spread, tabIndex: 0, className: 'absolute inset-0 overflow-auto flex', style: { touchAction: !continuous && !spread ? 'pan-x pan-y' : zoom > 1 ? 'auto' : 'pan-y', overscrollBehavior: 'contain' } }, stageContent),
      spread && status === 'ready' && shown[0] > 1 ? h('button', { type: 'button', onClick: prev, 'aria-label': 'Faqja e mëparshme', className: 'absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 dark:bg-slate-700/90 shadow-lg flex items-center justify-center text-primary cursor-pointer' }, icon(ic.left, 'w-5 h-5')) : null,
      spread && status === 'ready' && shown[shown.length - 1] < numPages ? h('button', { type: 'button', onClick: next, 'aria-label': 'Faqja tjetër', className: 'absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/90 dark:bg-slate-700/90 shadow-lg flex items-center justify-center text-primary cursor-pointer' }, icon(ic.right, 'w-5 h-5')) : null),
    bottomBar,
    renderPanel(),
    toolbar), document.body);
};

/* shared: modal */
const GroupMessagesPreview = props => {
  const Screen = window.FakultetiGroupMessages?.Screen;
  if (Screen) return React.createElement(Screen, { ...props, Portal: ModalPortal });
  return React.createElement(ModalPortal, null,
    React.createElement('div', { className: 'unit-messages-overlay header-quick-layer', onClick: props.onClose },
      React.createElement('section', { className: 'unit-messages-panel', onClick: event => event.stopPropagation() },
        React.createElement('p', { role: 'alert', className: 'p-4 text-sm' }, 'Mesazhet nuk u ngarkuan. Rifresko faqen dhe provo përsëri.'),
        React.createElement('button', { type: 'button', onClick: props.onClose, className: 'p-4', 'aria-label': 'Mbyll mesazhet' }, 'Mbyll'))));
};
const dateKey = (value = new Date()) => {
  const d = value instanceof Date ? value : new Date(value);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const formatDateSq = (key, options = {
  day: 'numeric',
  month: 'long'
}) => {
  if (!key) return '';
  const date = key instanceof Date ? key : new Date(`${key}T12:00:00`);
  if (activeUiLanguage === 'en') return new Intl.DateTimeFormat('en-GB', options).format(date);
  const weekdays = ['e diel', 'e hënë', 'e martë', 'e mërkurë', 'e enjte', 'e premte', 'e shtunë'];
  const shortWeekdays = ['Diel', 'Hënë', 'Martë', 'Mërkurë', 'Enjte', 'Premte', 'Shtunë'];
  const months = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
  const shortMonths = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
  const parts = [];
  if (options.weekday) parts.push(options.weekday === 'short' ? shortWeekdays[date.getDay()] : weekdays[date.getDay()]);
  if (options.day) parts.push(String(date.getDate()));
  if (options.month) parts.push(options.month === 'short' ? shortMonths[date.getMonth()] : months[date.getMonth()]);
  if (options.year) parts.push(String(date.getFullYear()));
  return parts.join(' ');
};
const COURSE_NOTES_KEY = 'u_course_personal_notes';
function readCourseNoteRecords(storage) {
  try {
    const records = JSON.parse(storage.getItem(COURSE_NOTES_KEY) || '{}');
    return records && typeof records === 'object' && !Array.isArray(records) ? records : {};
  } catch { return {}; }
}
function courseNotesByDay(record) {
  if (typeof record === 'string') return { undated: record };
  return Object.fromEntries(Object.entries(record || {}).filter(([day,text]) =>
    (day === 'undated' || /^\d{4}-\d{2}-\d{2}$/.test(day)) && typeof text === 'string'));
}
function courseNoteText(record) {
  return Object.entries(courseNotesByDay(record)).filter(([, text]) => text.trim())
    .sort(([a],[b]) => a === 'undated' ? -1 : b === 'undated' ? 1 : a.localeCompare(b))
    .map(([, text]) => text).join('\n\n');
}
function CourseDailyNotes({ record, onChange, onAdd, onCopy }) {
  const h = React.createElement, today = dateKey();
  const days = courseNotesByDay(record);
  const [openDay, setOpenDay] = React.useState(null);
  const [draft, setDraft] = React.useState(null);
  const addButton = React.useRef(null), draftField = React.useRef(null);
  const dated = [...new Set([today, ...Object.keys(days).filter(day => day !== 'undated' && days[day].trim()), ...(openDay && openDay !== 'undated' ? [openDay] : [])])].sort().reverse();
  const visible = days.undated?.trim() || openDay === 'undated' ? [...dated, 'undated'] : dated;
  const closeDraft = () => { setDraft(null); addButton.current?.focus(); };
  const saveDraft = event => {
    event.preventDefault();
    const text = draft?.trim();
    if (text && onAdd(text)) closeDraft();
  };
  return h('section', { className: 'course-daily-notes', 'aria-label': 'Shënimet sipas datës' },
    visible.map(day => {
      const value = days[day] || '', open = openDay === day;
      const formatted = day === 'undated' ? 'Pa datë' : formatDateSq(day, { day:'numeric', month:'long', year:'numeric' });
      const label = day === today ? `Sot · ${formatted}` : formatted;
      const preview = value.trim().replace(/\s+/g, ' ');
      return h('div', { key:day, className:'course-daily-note' },
        h('button', { type:'button', className:'course-daily-note-toggle', 'aria-expanded':open, onClick:()=>setOpenDay(open ? null : day) },
          h('span', null, h('strong', null, label),
            !open && h('small', null, preview ? preview.slice(0,100) : 'Shkruaj shënimin e sotëm')),
          h('svg', { width:16, height:16, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', strokeWidth:1.7, 'aria-hidden':true }, h('path', { d:'m9 6 6 6-6 6', strokeLinecap:'round', strokeLinejoin:'round' }))),
        open && h('textarea', { value, onChange:event=>onChange(day,event.target.value), 'aria-label':`Shënimet · ${label}`, placeholder:'Shkruaj shënimet e tua…', rows:5 }));
    }),
    draft !== null && h('form', { className:'course-daily-note-compose', onSubmit:saveDraft },
      h('label', null, 'Shënim i ri', h('textarea', { ref:draftField, autoFocus:true, value:draft,
        onChange:event=>setDraft(event.target.value), placeholder:'Shkruaj shënimin…', rows:4 })),
      h('div', { className:'course-daily-note-compose-actions' },
        h('button', { type:'button', onClick:closeDraft }, 'Anulo'),
        h('button', { type:'submit', disabled:!draft.trim() }, 'Ruaj'))),
    h('footer', { className:'course-daily-notes-actions' },
      visible.some(day => days[day]?.trim()) && h('button', { type:'button', className:'course-daily-notes-copy', onClick:onCopy }, 'Kopjo shënimet'),
      h('button', { ref:addButton, type:'button', className:'course-daily-notes-add', 'aria-label':'Shto shënim', title:'Shto shënim', 'aria-expanded':draft !== null,
        onClick:() => { if (draft !== null) draftField.current?.focus(); else { setOpenDay(null); setDraft(''); } } },
        h('svg', { width:22, height:22, viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', strokeWidth:1.8, 'aria-hidden':true },
          h('path', { d:'M12 5v14M5 12h14', strokeLinecap:'round' })))));
}
function HomeCourseNote({ courses, onSave }) {
  const h = React.createElement;
  const [draft, setDraft] = React.useState(null);
  if (!courses.length) return null;
  const selected = courses.find(item => item.id === draft?.courseId);
  const close = () => setDraft(null);
  const save = event => {
    event.preventDefault();
    const text = draft.text.trim();
    if (selected && text && onSave(selected.id, text)) close();
  };
  return h(React.Fragment, null,
    h('button', { type:'button', className:'home-note-trigger', title:'Shto shënim', 'aria-label':'Shto shënim', 'aria-haspopup':'dialog',
      onClick:() => setDraft({ courseId:courses.length === 1 ? courses[0].id : '', text:'' }) },
      unitReaderIcon('M13 4H6v16h12v-7M16 4v6m-3-3h6M9 13h3m-3 3h5','w-4 h-4')),
    draft && h(ModalPortal, null,
      h('div', { className:'home-note-overlay', 'aria-label':'Shënim i ri', onClick:close },
        h('form', { className:'home-note-form', onClick:event=>event.stopPropagation(), onSubmit:save },
          h('h2', null, 'Shënim i ri'),
          h('label', null, 'Lënda', h('select', { required:true, value:selected?.id || '',
            onChange:event=>setDraft(current=>({...current,courseId:event.target.value})) },
            h('option', { value:'', disabled:true }, 'Zgjidh lëndën'),
            courses.map(item=>h('option', { key:item.id,value:item.id }, item.title)))),
          h('label', null, 'Shënimi', h('textarea', { required:true, rows:4, value:draft.text,
            onChange:event=>setDraft(current=>({...current,text:event.target.value})), placeholder:'Shkruaj shënimin…' })),
          h('div', { className:'home-note-actions' },
            h('button', { type:'button', onClick:close }, 'Anulo'),
            h('button', { type:'submit', disabled:!selected || !draft.text.trim() }, 'Ruaj shënimin'))))));
}
const daysUntil = key => {
  const today = new Date(`${dateKey()}T12:00:00`);
  const target = new Date(`${key}T12:00:00`);
  return Math.round((target - today) / 86400000);
};
// Additive flashcard review data; independent of chapter progress and quiz answers.
const FC_REVIEW_STORAGE_KEY = 'u_flashcard_reviews_v1';
const FC_REVIEW_RATINGS = ['hard', 'medium', 'easy'];
const FC_REVIEW_DAY_MS = 86400000;
const getFlashcardReviewId = card => {
  if (card.id != null && String(card.id).length <= 200) return `id:${card.id}`;
  const clean = value => String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const identity = JSON.stringify([clean(card.front || card.q), clean(card.back || card.a), clean(card.topicId || card.chapterId)]);
  const hash = seed => {
    let value = seed;
    for (let index = 0; index < identity.length; index++) value = Math.imul(value ^ identity.charCodeAt(index), 16777619);
    return (value >>> 0).toString(16).padStart(8, '0');
  };
  return `text:${hash(2166136261)}${hash(3339675911)}`;
};
const normalizeFlashcardReviews = value => {
  const isObject = item => item && typeof item === 'object' && !Array.isArray(item);
  const isTime = item => Number.isSafeInteger(item) && item > 0 && item <= 8640000000000000;
  const safeKey = key => key.length <= 256 && !['__proto__', 'prototype', 'constructor'].includes(key);
  if (!isObject(value) || value.version !== 1 || !isObject(value.courses)) return { version: 1, courses: {} };
  const courses = Object.fromEntries(Object.entries(value.courses).filter(([key, items]) => safeKey(key) && isObject(items)).map(([courseId, items]) => {
    const cards = Object.fromEntries(Object.entries(items).filter(([key, item]) => safeKey(key) && isObject(item) && FC_REVIEW_RATINGS.includes(item.rating) && isTime(item.lastReviewedAt) && isTime(item.dueAt) && Number.isFinite(item.intervalMs) && item.intervalMs >= 600000 && item.intervalMs <= 60 * FC_REVIEW_DAY_MS).map(([cardId, item]) => [cardId, {
      rating: item.rating, lastReviewedAt: item.lastReviewedAt, dueAt: item.dueAt, intervalMs: item.intervalMs,
      reviewCount: Number.isSafeInteger(item.reviewCount) && item.reviewCount > 0 ? item.reviewCount : 1,
      history: (Array.isArray(item.history) ? item.history : []).filter(attempt => isObject(attempt) && FC_REVIEW_RATINGS.includes(attempt.rating) && isTime(attempt.at) && isTime(attempt.dueAt)).map(attempt => ({ at: attempt.at, rating: attempt.rating, dueAt: attempt.dueAt }))
    }]));
    return [courseId, cards];
  }));
  return { version: 1, courses };
};
const scheduleFlashcardReview = (previous, rating, now = Date.now()) => {
  if (!FC_REVIEW_RATINGS.includes(rating)) throw new Error('Unknown flashcard rating');
  // Practical defaults, not a universal scientific schedule. Early re-rating does not inflate intervals.
  const earlyReview = previous && now < previous.dueAt;
  let intervalMs;
  let dueAt;
  if (rating === 'hard') intervalMs = 10 * 60000;
  else if (earlyReview) { intervalMs = previous.intervalMs; dueAt = previous.dueAt; }
  else {
    const initialDays = rating === 'easy' ? 3 : 1;
    const multiplier = rating === 'easy' ? 2 : 1.5;
    intervalMs = Math.min(60, Math.max(initialDays, Math.ceil((previous?.intervalMs || 0) / FC_REVIEW_DAY_MS * multiplier))) * FC_REVIEW_DAY_MS;
  }
  dueAt = dueAt || now + intervalMs;
  return { rating, lastReviewedAt: now, dueAt, intervalMs, reviewCount: (previous?.reviewCount || 0) + 1, history: [...(previous?.history || []), { at: now, rating, dueAt }] };
};
const getFlashcardReviewQueue = (cards, reviews, mode, now) => {
  const entries = cards.map((card, originalIndex) => ({ card, originalIndex, id: getFlashcardReviewId(card) }));
  const dueEntries = entries.filter(item => reviews[item.id]?.dueAt <= now);
  return { entries, dueEntries, newCount: entries.filter(item => !reviews[item.id]).length, queue: mode === 'due' ? dueEntries : entries };
};
const startOfAcademicWeek = (value = new Date()) => {
  const d = value instanceof Date ? new Date(value) : new Date(value);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  d.setHours(12, 0, 0, 0);
  return d;
};
const addCalendarDays = (value, amount) => {
  const d = new Date(value);
  d.setDate(d.getDate() + amount);
  return d;
};
const defaultSemesterCalendar = (value = new Date()) => {
  const reference = value instanceof Date ? new Date(value) : new Date(value);
  const year = reference.getFullYear();
  const month = reference.getMonth();
  if (month === 0) {
    return {
      start: `${year - 1}-09-01`,
      end: `${year}-01-31`
    };
  }
  if (month >= 1 && month <= 7) {
    return {
      start: `${year}-02-01`,
      end: `${year}-08-31`
    };
  }
  return {
    start: `${year}-09-01`,
    end: `${year + 1}-01-31`
  };
};
const ACADEMIC_DAYS = [{
  id: 1,
  short: 'Hënë',
  label: 'E hënë'
}, {
  id: 2,
  short: 'Martë',
  label: 'E martë'
}, {
  id: 3,
  short: 'Mërkurë',
  label: 'E mërkurë'
}, {
  id: 4,
  short: 'Enjte',
  label: 'E enjte'
}, {
  id: 5,
  short: 'Premte',
  label: 'E premte'
}];
const normalizeOfficialScheduleText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ë/gi, 'e').replace(/[‐‑‒–—−]/g, '-').replace(/[^a-zA-Z0-9]+/g, ' ').trim().toLowerCase();
const officialScheduleDayId = value => {
  const day = normalizeOfficialScheduleText(value).replace(/\s+/g, '');
  if (day.startsWith('hene')) return 1;
  if (day.startsWith('marte')) return 2;
  if (day.startsWith('merkure')) return 3;
  if (day.startsWith('enjte')) return 4;
  if (day.startsWith('premte')) return 5;
  return 0;
};
const officialScheduleYearId = value => {
  const normalized = normalizeOfficialScheduleText(value).toUpperCase();
  const match = normalized.match(/(?:^|\s)(VI|IV|V|III|II|I)(?:\s|$)/);
  return match ? ({
    I: 1,
    II: 2,
    III: 3,
    IV: 4,
    V: 5,
    VI: 6
  })[match[1]] : 0;
};
const officialScheduleTimeRange = value => {
  const match = String(value || '').replace(/[‐‑‒–—−]/g, '-').match(/(\d{1,2})[.:](\d{2})\s*-\s*(\d{1,2})[.:](\d{2})/);
  if (!match) return null;
  return {
    start: `${match[1].padStart(2, '0')}:${match[2]}`,
    end: `${match[3].padStart(2, '0')}:${match[4]}`
  };
};
const cleanOfficialCourseTitle = value => String(value || '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').replace(/\s*[\/\-–—]?\s*\d+\s*[LUS](?:\s*\+\s*\d+\s*[LUS])*\s*$/i, '').replace(/[\/\-–—\s]+$/g, '').trim();
const parseOfficialScheduleWorkbook = (workbook, xlsxLibrary = window.XLSX) => {
  if (!workbook?.SheetNames?.length || !xlsxLibrary) return [];
  const sessions = [];
  workbook.SheetNames.forEach(sheetName => {
    const worksheet = workbook.Sheets[sheetName];
    const rows = xlsxLibrary.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: false,
      defval: ''
    });
    const merges = worksheet['!merges'] || [];
    const sheetRange = xlsxLibrary.utils.decode_range(worksheet['!ref'] || 'A1:A1');
    const sectionRows = rows.map((row, rowIndex) => row.some(cell => normalizeOfficialScheduleText(cell) === 'dega') ? rowIndex : -1).filter(rowIndex => rowIndex >= 0);
    sectionRows.forEach((sectionRow, sectionIndex) => {
      const sectionEnd = sectionRows[sectionIndex + 1] ?? rows.length;
      const degaColumn = rows[sectionRow].findIndex(cell => normalizeOfficialScheduleText(cell) === 'dega');
      const branchLabel = String(rows[sectionRow][degaColumn + 1] || '').replace(/\s+/g, ' ').trim();
      const group = Number((branchLabel.match(/grupimi\s*(\d+)/i) || [])[1] || 1);
      let parsedYearId = 0;
      let room = '';
      let headerRow = -1;
      let headerColumn = -1;
      let academicYear = '';
      for (let rowIndex = Math.max(0, sectionRow - 2); rowIndex < Math.min(sectionEnd, sectionRow + 9); rowIndex += 1) {
        const row = rows[rowIndex] || [];
        row.forEach((cell, columnIndex) => {
          const label = normalizeOfficialScheduleText(cell);
          if (!academicYear) {
            const yearMatch = String(cell || '').match(/20\d{2}\s*[/\-]\s*20\d{2}/);
            if (yearMatch) academicYear = yearMatch[0].replace(/\s/g, '');
          }
          if (label === 'viti' || label.startsWith('viti ')) parsedYearId = officialScheduleYearId(cell) || officialScheduleYearId(row[columnIndex + 1]);
          if (label === 'salla') room = String(row[columnIndex + 1] || '').replace(/\s+/g, ' ').trim();
          if (label === 'dita koha') {
            headerRow = rowIndex;
            headerColumn = columnIndex;
          }
        });
      }
      if (!parsedYearId || headerRow < 0) return;
      for (let rowIndex = headerRow + 1; rowIndex < sectionEnd; rowIndex += 1) {
        const row = rows[rowIndex] || [];
        const dayOfWeek = officialScheduleDayId(row[headerColumn]);
        if (!dayOfWeek) continue;
        for (let columnIndex = headerColumn + 1; columnIndex < row.length; columnIndex += 1) {
          const rawTitle = String(row[columnIndex] || '').trim();
          if (!rawTitle) continue;
          const absoluteRow = sheetRange.s.r + rowIndex;
          const absoluteColumn = sheetRange.s.c + columnIndex;
          const cellMerge = merges.find(merge => merge.s.r === absoluteRow && merge.s.c === absoluteColumn);
          const finalColumn = cellMerge ? cellMerge.e.c - sheetRange.s.c : columnIndex;
          const firstSlot = officialScheduleTimeRange(rows[headerRow][columnIndex]);
          const finalSlot = officialScheduleTimeRange(rows[headerRow][finalColumn]);
          const title = cleanOfficialCourseTitle(rawTitle);
          if (!title || !firstSlot || !finalSlot) continue;
          sessions.push({
            sheetName,
            academicYear,
            branchLabel,
            group,
            yearId: parsedYearId,
            type: normalizeOfficialScheduleText(sheetName).includes('ushtrim') ? 'exercise' : 'lecture',
            dayOfWeek,
            start: firstSlot.start,
            end: finalSlot.end,
            room,
            officialCourseTitle: title
          });
        }
      }
    });
  });
  return sessions;
};
const officialCourseMatchScore = (officialTitle, courseTitle) => {
  const stopWords = new Set(['dhe', 'me', 'e', 'i', 'ne', 'te']);
  const normalizeCourseAlias = value => normalizeOfficialScheduleText(value).replace(/\bintervistuese\b/g, 'intervistimi');
  const official = normalizeCourseAlias(officialTitle);
  const course = normalizeCourseAlias(courseTitle);
  if (!official || !course) return 0;
  if (official === course) return 1;
  if (official.includes(course) || course.includes(official)) return 0.94;
  const a = new Set(official.split(' ').filter(token => token.length > 1 && !stopWords.has(token)));
  const b = new Set(course.split(' ').filter(token => token.length > 1 && !stopWords.has(token)));
  const intersection = [...a].filter(token => b.has(token)).length;
  return intersection ? 2 * intersection / (a.size + b.size) : 0;
};
const OFFICIAL_PSYCHOLOGY_SCHEDULE_TEST = [{
  officialCourseTitle: 'Biopsikologji', type: 'lecture', dayOfWeek: 4, start: '09:00', end: '11:15', room: 'Salla 201', staffName: 'Ilir Mazreku'
}, {
  officialCourseTitle: 'Metodat e hulumtimit deskriptiv', type: 'lecture', dayOfWeek: 2, start: '12:30', end: '14:45', room: 'Salla 014', staffName: 'Mytaher Haskuka'
}, {
  officialCourseTitle: 'Psikologji zhvillimore II', type: 'lecture', dayOfWeek: 2, start: '10:00', end: '12:15', room: 'Salla 014', staffName: 'Liridona Jemini'
}, {
  officialCourseTitle: 'Shkathtësi intervistimi', type: 'lecture', dayOfWeek: 2, start: '14:45', end: '17:00', room: 'Salla 014', staffName: 'Aliriza Arënliu'
}, {
  officialCourseTitle: 'Statistikë', type: 'lecture', dayOfWeek: 1, start: '09:00', end: '11:15', room: 'Salla 05', staffName: 'Mytaher Haskuka'
}].flatMap(session => [1, 2].map(group => ({
  ...session,
  group
}))).concat([{
  officialCourseTitle: 'Biopsikologji', type: 'exercise', group: 1, dayOfWeek: 1, start: '12:00', end: '13:30', room: 'Salla 128', staffName: 'Ylli Krasniqi'
}, {
  officialCourseTitle: 'Metodat e hulumtimit deskriptiv', type: 'exercise', group: 1, dayOfWeek: 3, start: '10:30', end: '12:00', room: 'Salla 103', staffName: 'Ereblir Kadriu'
}, {
  officialCourseTitle: 'Psikologji zhvillimore II', type: 'exercise', group: 1, dayOfWeek: 4, start: '13:30', end: '15:00', room: 'Salla 114', staffName: 'Natyra Agani'
}, {
  officialCourseTitle: 'Shkathtësi intervistimi', type: 'exercise', group: 1, dayOfWeek: 3, start: '16:00', end: '17:30', room: 'Salla 103', staffName: 'Dardana Fetahu'
}, {
  officialCourseTitle: 'Statistikë', type: 'exercise', group: 1, dayOfWeek: 4, start: '11:45', end: '13:15', room: 'Salla 105', staffName: 'Jon Konjufca'
}, {
  officialCourseTitle: 'Biopsikologji', type: 'exercise', group: 2, dayOfWeek: 1, start: '13:30', end: '15:00', room: 'Salla 114', staffName: 'Ylli Krasniqi'
}, {
  officialCourseTitle: 'Metodat e hulumtimit deskriptiv', type: 'exercise', group: 2, dayOfWeek: 3, start: '08:45', end: '10:15', room: 'Salla 105', staffName: 'Ereblir Kadriu'
}, {
  officialCourseTitle: 'Psikologji zhvillimore II', type: 'exercise', group: 2, dayOfWeek: 4, start: '12:00', end: '13:30', room: 'Salla 128', staffName: 'Natyra Agani'
}, {
  officialCourseTitle: 'Shkathtësi intervistimi', type: 'exercise', group: 2, dayOfWeek: 1, start: '16:30', end: '18:00', room: 'Salla 128', staffName: 'Dardana Fetahu'
}, {
  officialCourseTitle: 'Statistikë', type: 'exercise', group: 2, dayOfWeek: 3, start: '11:30', end: '13:00', room: 'Salla 201', staffName: 'Jon Konjufca'
}]).map(session => ({
  ...session,
  academicYear: '2025/2026',
  branchLabel: `BA Psikologji - Grupimi ${session.group}`,
  yearId: 1,
  sheetName: 'Orari zyrtar · Semestri II BA'
}));
const topicsFromSyllabusText = text => {
  const cleanLines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const candidates = [];
  const seen = new Set();
  const addTopic = (week, title) => {
    const cleanTitle = title.replace(/^[:.\-)\s]+/, '').replace(/\s{2,}/g, ' ').trim();
    const key = cleanTitle.toLowerCase();
    if (cleanTitle.length < 4 || cleanTitle.length > 140 || seen.has(key)) return;
    seen.add(key);
    candidates.push({
      week: Number(week) || candidates.length + 1,
      title: cleanTitle
    });
  };
  cleanLines.forEach(line => {
    let match = line.match(/^(?:java|javë|jave|week)\s*(\d{1,2})\s*[:.)\-–]?\s+(.+)$/i);
    if (match) return addTopic(match[1], match[2]);
    match = line.match(/^(?:tema|topic|kapitulli|chapter)\s*(\d{0,2})\s*[:.)\-–]?\s+(.+)$/i);
    if (match) return addTopic(match[1], match[2]);
    match = line.match(/^(\d{1,2})[.)\-–]\s+(.+)$/);
    if (match) addTopic(match[1], match[2]);
  });
  if (candidates.length < 3) {
    cleanLines.filter(line => line.length >= 10 && line.length <= 100 && !/[.!?]$/.test(line) && !/@|www\.|https?:|universitet|fakultet/i.test(line)).slice(0, 16).forEach(line => addTopic(candidates.length + 1, line));
  }
  return candidates.slice(0, 24).map((topic, index) => ({
    id: `syllabus_${Date.now()}_${index}`,
    week: topic.week || index + 1,
    title: topic.title,
    description: ''
  }));
};


/* ──── Branches (Drejtimet) ──── */



/* ═════════════════════════════════════════════════════════════════════════════
   OFFICIAL UP (UNIVERSITETI I PRISHTINËS) CURRICULA DEFINITIONS
   ═════════════════════════════════════════════════════════════════════════════ */

// 1. FAKULTETI I MJEKËSISË (FM - UP)
const OFFICIAL_STOMATOLOGY_YEARS = [
  officialYear(1, 'Bazat biomjekësore dhe morfologjia dentare', [
    officialSemester('STOM', 1, OFFICIAL_CATALOG_SOURCES.stomatologji, [
      ['Anatomi e kokës dhe qafës', 8, 'O'], ['Histologji e përgjithshme dhe dentare', 6, 'O'], ['Kimi mjekësore dhe biokimi', 6, 'O'], ['Gjenetikë mjekësore', 5, 'O'], ['Gjuhë angleze për stomatologji', 5, 'O']
    ]),
    officialSemester('STOM', 2, OFFICIAL_CATALOG_SOURCES.stomatologji, [
      ['Morfologji e dhëmbëve', 7, 'O'], ['Fiziologji mjekësore I', 7, 'O'], ['Biomateriale dentare', 6, 'O'], ['Mikrobiologji me imunologji', 5, 'O'], ['Informatikë mjekësore', 5, 'O']
    ])
  ]),
  officialYear(2, 'Preklinika dhe patologjia stomatologjike', [
    officialSemester('STOM', 3, OFFICIAL_CATALOG_SOURCES.stomatologji, [
      ['Kariologji preklinike', 7, 'O'], ['Patologji e përgjithshme', 7, 'O'], ['Farmakologji', 6, 'O'], ['Protetikë fikse preklinike', 6, 'O'], ['Radiologji dentare', 4, 'O']
    ]),
    officialSemester('STOM', 4, OFFICIAL_CATALOG_SOURCES.stomatologji, [
      ['Endodonci preklinike', 7, 'O'], ['Patofiziologji', 7, 'O'], ['Protetikë mobile preklinike', 6, 'O'], ['Anesteziologji dentare', 6, 'O'], ['Etikë stomatologjike dhe deontologji', 4, 'O']
    ])
  ]),
  officialYear(3, 'Klinika stomatologjike dhe kirurgjia', [
    officialSemester('STOM', 5, OFFICIAL_CATALOG_SOURCES.stomatologji, [
      ['Kirurgji orale I', 8, 'O'], ['Parodontologji klinike', 7, 'O'], ['Sëmundje të dhëmbit me endodonci', 7, 'O'], ['Pedodonci dhe stomatologji preventive', 5, 'O'], ['Ortodonci I', 3, 'Z']
    ]),
    officialSemester('STOM', 6, OFFICIAL_CATALOG_SOURCES.stomatologji, [
      ['Kirurgji orale II', 8, 'O'], ['Protetikë stomatologjike klinike', 8, 'O'], ['Mjekësi e gojës', 6, 'O'], ['Kirurgji maksillofaciale', 5, 'O'], ['Praktikë klinike stomatologjike', 3, 'Z']
    ])
  ])
];

const OFFICIAL_PHARMACY_YEARS = [
  officialYear(1, 'Bazat kimike dhe biologjike farmaceutike', [
    officialSemester('FARM', 1, OFFICIAL_CATALOG_SOURCES.farmaci, [
      ['Kimi e përgjithshme dhe inorganike', 8, 'O'], ['Botanikë farmaceutike', 6, 'O'], ['Matematikë me biostatistikë', 6, 'O'], ['Anatomi dhe histologji', 5, 'O'], ['Fizikë farmaceutike', 5, 'O']
    ]),
    officialSemester('FARM', 2, OFFICIAL_CATALOG_SOURCES.farmaci, [
      ['Kimi organike I', 8, 'O'], ['Kimi analitike cilësore', 7, 'O'], ['Fiziologji e njeriut', 6, 'O'], ['Biologji qelizore', 5, 'O'], ['Gjuhë angleze për farmaci', 4, 'O']
    ])
  ]),
  officialYear(2, 'Analiza dhe biokimia farmaceutike', [
    officialSemester('FARM', 3, OFFICIAL_CATALOG_SOURCES.farmaci, [
      ['Kimi organike II', 7, 'O'], ['Kimi analitike sasiore', 7, 'O'], ['Biokimi farmaceutike', 6, 'O'], ['Mikrobiologji me imunologji', 6, 'O'], ['Kimi fizike', 4, 'O']
    ]),
    officialSemester('FARM', 4, OFFICIAL_CATALOG_SOURCES.farmaci, [
      ['Kimi farmaceutike I', 8, 'O'], ['Farmakognozi I', 7, 'O'], ['Teknologji farmaceutike I', 7, 'O'], ['Patologji me patofiziologji', 5, 'O'], ['Legjislacion dhe etikë farmaceutike', 3, 'O']
    ])
  ]),
  officialYear(3, 'Farmakologjia dhe teknologjia e barnave', [
    officialSemester('FARM', 5, OFFICIAL_CATALOG_SOURCES.farmaci, [
      ['Kimi farmaceutike II', 8, 'O'], ['Farmakologji I', 7, 'O'], ['Farmakognozi II', 6, 'O'], ['Teknologji farmaceutike II', 6, 'O'], ['Biofarmaci dhe farmakokinetikë', 3, 'Z']
    ]),
    officialSemester('FARM', 6, OFFICIAL_CATALOG_SOURCES.farmaci, [
      ['Farmakologji II me toksikologji', 8, 'O'], ['Farmaci klinike', 7, 'O'], ['Analizë dhe kontroll i barnave', 7, 'O'], ['Fitoterapi', 5, 'O'], ['Praktikë në barnatore', 3, 'Z']
    ])
  ])
];

const OFFICIAL_PHYSIOTHERAPY_NURSING_YEARS = [
  officialYear(1, 'Bazat biomjekësore dhe kujdesi shëndetësor', [
    officialSemester('SHEND', 1, OFFICIAL_CATALOG_SOURCES.fizioterapi, [
      ['Anatomi funksionale e njeriut', 8, 'O'], ['Bazat e kujdesit dhe infermierisë', 7, 'O'], ['Fiziologji mjekësore', 6, 'O'], ['Kineziterapi bazë dhe vlerësimi', 5, 'O'], ['Etikë shëndetësore dhe komunikim', 4, 'O']
    ]),
    officialSemester('SHEND', 2, OFFICIAL_CATALOG_SOURCES.fizioterapi, [
      ['Biomekanikë dhe kineziologji', 7, 'O'], ['Higjienë dhe epidemiologji', 6, 'O'], ['Mikrobiologji me parazitologji', 6, 'O'], ['Psikologji mjekësore', 6, 'O'], ['Ndihma e parë dhe reanimimi', 5, 'O']
    ])
  ]),
  officialYear(2, 'Patologjia klinike dhe metodat terapeutike', [
    officialSemester('SHEND', 3, OFFICIAL_CATALOG_SOURCES.fizioterapi, [
      ['Patologji klinike dhe kirurgji', 7, 'O'], ['Elektroterapi dhe hidroterapi', 7, 'O'], ['Farmakologji klinike', 6, 'O'], ['Kineziterapi në ortopedi dhe traumatologji', 6, 'O'], ['Diagnostikë funksionale', 4, 'O']
    ]),
    officialSemester('SHEND', 4, OFFICIAL_CATALOG_SOURCES.fizioterapi, [
      ['Kineziterapi në neurologji', 7, 'O'], ['Kujdes i pacientëve internistikë', 7, 'O'], ['Terapi manuale dhe masazhë terapeutike', 6, 'O'], ['Pediatri dhe rehabilitim pediatrik', 6, 'O'], ['Statistikë dhe metodologji hulumtuese', 4, 'O']
    ])
  ]),
  officialYear(3, 'Rehabilitimi i avancuar dhe menaxhimi', [
    officialSemester('SHEND', 5, OFFICIAL_CATALOG_SOURCES.fizioterapi, [
      ['Rehabilitim kardiorespirator', 8, 'O'], ['Rehabilitim në reumatologji', 7, 'O'], ['Fizioterapi sportive', 6, 'O'], ['Kujdes intensiv dhe emergjencë', 5, 'O'], ['Ergonomi dhe mbrojtje në punë', 4, 'Z']
    ]),
    officialSemester('SHEND', 6, OFFICIAL_CATALOG_SOURCES.fizioterapi, [
      ['Rehabilitim i avancuar dhe protezimi', 8, 'O'], ['Menaxhimi i institucioneve shëndetësore', 7, 'O'], ['Praktikë profesionale klinike', 8, 'O'], ['Shëndet publik dhe promovim shëndeti', 4, 'O'], ['Punim diplome', 3, 'Z']
    ])
  ])
];

// 2. FAKULTETI I INXHINIERISË ELEKTRIKE DHE KOMPJUTERIKE (FIEK / FSHMN - UP)
const OFFICIAL_AI_DATA_SCIENCE_YEARS = [
  officialYear(1, 'Bazat matematikore dhe programimi', [
    officialSemester('AI', 1, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Programim në Python për Data Science', 7, 'O'], ['Algjebër lineare dhe gjeometri analitike', 7, 'O'], ['Matematikë diskrete', 6, 'O'], ['Hyrje në shkencën kompjuterike', 6, 'O'], ['Gjuhë angleze profesionale', 4, 'O']
    ]),
    officialSemester('AI', 2, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Struktura të dhënash dhe algoritme', 7, 'O'], ['Analizë matematike dhe llogaritje', 7, 'O'], ['Probabilitet dhe statistikë matematike', 6, 'O'], ['Baza të të dhënave relacionale dhe SQL', 6, 'O'], ['Arkitekturë e kompjuterëve', 4, 'O']
    ])
  ]),
  officialYear(2, 'Machine Learning dhe Inxhinieria e të Dhënave', [
    officialSemester('AI', 3, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Mësimi automatik (Machine Learning I)', 7, 'O'], ['Optimizim dhe metoda numerike', 6, 'O'], ['Baza të të dhënave NoSQL dhe Big Data', 6, 'O'], ['Zhvillim i softuerit me Python & C++', 6, 'O'], ['Sisteme operative dhe Linux', 5, 'O']
    ]),
    officialSemester('AI', 4, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Deep Learning dhe Rrjeta Neurale', 7, 'O'], ['Përpunimi i gjuhës natyrore (NLP)', 6, 'O'], ['Vizualizimi i të dhënave dhe BI', 6, 'O'], ['Inxhinieri e të dhënave dhe Cloud ETL', 6, 'O'], ['Etika në Inteligjencën Artificiale', 5, 'O']
    ])
  ]),
  officialYear(3, 'Aplikime të avancuara të AI dhe MLOps', [
    officialSemester('AI', 5, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Shikimi kompjuterik (Computer Vision)', 7, 'O'], ['MLOps dhe vendosja e modeleve AI', 7, 'O'], ['Reinforcement Learning dhe Agjentët Autonomë', 6, 'O'], ['Siguria dhe privatësia e të dhënave', 5, 'O'], ['Sisteme rekomanduese', 5, 'Z']
    ]),
    officialSemester('AI', 6, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Sisteme të shpërndara dhe AI në Cloud', 7, 'O'], ['Projekt kapstone në AI', 8, 'O'], ['Inteligjencë artificiale gjenerative (LLMs)', 7, 'O'], ['Praktikë profesionale në industri', 5, 'O'], ['Punim diplome', 3, 'Z']
    ])
  ])
];

const OFFICIAL_TELECOM_CYBERSECURITY_YEARS = [
  officialYear(1, 'Bazat e inxhinierisë dhe telekomunikacionit', [
    officialSemester('TIK', 1, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Matematikë inxhinierike I', 7, 'O'], ['Bazat e elektroteknikës', 7, 'O'], ['Programim dhe algoritme', 6, 'O'], ['Fizikë për inxhinieri', 6, 'O'], ['Gjuhë angleze teknike', 4, 'O']
    ]),
    officialSemester('TIK', 2, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Matematikë inxhinierike II', 7, 'O'], ['Qarqe elektronike dhe sinjale', 7, 'O'], ['Arkitekturë kompjuterike dhe rrjeta bazë', 6, 'O'], ['Programim i orientuar në objekte', 6, 'O'], ['Matje elektrike dhe telekomunikuese', 4, 'O']
    ])
  ]),
  officialYear(2, 'Rrjetat, Transmetimi dhe Kriptografia', [
    officialSemester('TIK', 3, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Rrjeta kompjuterike dhe protokolle (TCP/IP)', 7, 'O'], ['Teori e sinjaleve dhe sistemeve', 6, 'O'], ['Bazat e sigurisë kibernetike', 6, 'O'], ['Sisteme të komunikimeve valore dhe optike', 6, 'O'], ['Sisteme operative dhe administrim serverësh', 5, 'O']
    ]),
    officialSemester('TIK', 4, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Kriptografi dhe siguri e të dhënave', 7, 'O'], ['Komunikime mobile dhe 5G', 6, 'O'], ['Siguri e rrjetave dhe Firewalls', 6, 'O'], ['Programim i shpërndarë dhe Cloud', 6, 'O'], ['Sensore dhe Internet of Things (IoT)', 5, 'O']
    ])
  ]),
  officialYear(3, 'Siguria e Avancuar, Ethical Hacking dhe Cloud', [
    officialSemester('TIK', 5, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Ethical Hacking dhe Penetration Testing', 7, 'O'], ['Siguria në Cloud dhe Virtualizim', 7, 'O'], ['Sisteme të transmetimit digjital', 6, 'O'], ['Ligji kibernetik dhe standardet ISO', 5, 'O'], ['Forensikë digjitale', 5, 'Z']
    ]),
    officialSemester('TIK', 6, OFFICIAL_CATALOG_SOURCES.kompjuterike, [
      ['Menaxhim i incidenteve të sigurisë (SOC)', 7, 'O'], ['Projekt inxhinierik në TIK', 8, 'O'], ['Dizajnim dhe optimizim i rrjetave', 7, 'O'], ['Praktikë profesionale', 5, 'O'], ['Punim diplome', 3, 'Z']
    ])
  ])
];

// 3. FAKULTETI EKONOMIK (FE - UP)
const OFFICIAL_BANKING_FINANCE_YEARS = [
  officialYear(1, 'Bazat e ekonomisë dhe kontabilitetit', [
    officialSemester('BFK', 1, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Hyrje në ekonomi (Mikroekonomi)', 7, 'O'], ['Kontabilitet financiar I', 7, 'O'], ['Matematikë për biznes dhe ekonomi', 6, 'O'], ['Menaxhment bazë', 6, 'O'], ['Informatikë afariste', 4, 'O']
    ]),
    officialSemester('BFK', 2, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Makroekonomi I', 7, 'O'], ['Kontabilitet financiar II', 7, 'O'], ['Statistikë për biznes', 6, 'O'], ['E drejta afariste', 6, 'O'], ['Gjuhë angleze afariste', 4, 'O']
    ])
  ]),
  officialYear(2, 'Financat, Bankat dhe Menaxhimi Monetar', [
    officialSemester('BFK', 3, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Menaxhim financiar', 7, 'O'], ['Banka dhe afarizëm bankar', 7, 'O'], ['Financa publike', 6, 'O'], ['Kontabilitet i menaxhmentit', 6, 'O'], ['Ekonometri bazë', 4, 'O']
    ]),
    officialSemester('BFK', 4, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Tregje dhe institucione financiare', 7, 'O'], ['Analizë financiare dhe vlerësim', 7, 'O'], ['Financa ndërkombëtare', 6, 'O'], ['Sigurime dhe menaxhim i rrezikut', 6, 'O'], ['Sisteme tatimore dhe dogana', 4, 'O']
    ])
  ]),
  officialYear(3, 'Investimet, Auditimi dhe Politikat Financiare', [
    officialSemester('BFK', 5, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Auditim dhe kontroll i brendshëm', 7, 'O'], ['Menaxhim i investimeve dhe portofolit', 7, 'O'], ['Banka qendrore dhe politika monetare', 6, 'O'], ['Menaxhim i thesarit dhe likuiditetit', 5, 'O'], ['Etikë në financa dhe kontabilitet', 5, 'Z']
    ]),
    officialSemester('BFK', 6, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Financim i korporatave dhe M&A', 7, 'O'], ['Modelim financiar në Excel & Python', 7, 'O'], ['Projekt praktik në financa/banka', 8, 'O'], ['Praktikë profesionale', 5, 'O'], ['Punim diplome', 3, 'Z']
    ])
  ])
];

const OFFICIAL_MANAGEMENT_MARKETING_YEARS = [
  officialYear(1, 'Bazat e biznesit, organizatës dhe tregut', [
    officialSemester('MM', 1, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Hyrje në menaxhment', 7, 'O'], ['Hyrje në marketing', 7, 'O'], ['Mikroekonomi', 6, 'O'], ['Matematikë për menaxherë', 6, 'O'], ['Komunikim afarist dhe negociata', 4, 'O']
    ]),
    officialSemester('MM', 2, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Sjellje organizative', 7, 'O'], ['Sjellja e konsumatorit', 7, 'O'], ['Makroekonomi', 6, 'O'], ['Statistikë e aplikuar në biznes', 6, 'O'], ['E drejta e kompanive', 4, 'O']
    ])
  ]),
  officialYear(2, 'Menaxhimi i Burimeve, Shitjet dhe Hulumtimi', [
    officialSemester('MM', 3, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Menaxhim i burimeve njerëzore', 7, 'O'], ['Hulumtim i tregut dhe analizë të dhënash', 7, 'O'], ['Menaxhim i operacioneve dhe logjistikë', 6, 'O'], ['Menaxhim i produkteve dhe çmimeve', 6, 'O'], ['Financa për menaxherë', 4, 'O']
    ]),
    officialSemester('MM', 4, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Marketing dixhital dhe Social Media', 7, 'O'], ['Menaxhim i shitjeve dhe distribuimit', 7, 'O'], ['Ndërmarrësi dhe krijimi i startup-eve', 6, 'O'], ['Marrëdhënie me publikun (PR) dhe branding', 6, 'O'], ['Menaxhim i cilësisë (TQM)', 4, 'O']
    ])
  ]),
  officialYear(3, 'Strategjia, Lidershipi dhe Biznesi Ndërkombëtar', [
    officialSemester('MM', 5, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Menaxhim strategjik', 8, 'O'], ['Strategji marketingu dhe planifikim', 7, 'O'], ['Lidership dhe menaxhim i ndryshimeve', 6, 'O'], ['Marketing ndërkombëtar', 5, 'O'], ['E-Commerce dhe biznes elektronik', 4, 'Z']
    ]),
    officialSemester('MM', 6, OFFICIAL_CATALOG_SOURCES.ekonomik, [
      ['Menaxhim i projekteve (Agile & Scrum)', 8, 'O'], ['Biznes plan dhe investime të reja', 8, 'O'], ['Praktikë profesionale në kompani', 7, 'O'], ['Inovacion dhe menaxhim i teknologjisë', 4, 'O'], ['Punim diplome', 3, 'Z']
    ])
  ])
];

// 4. FAKULTETI JURIDIK (FJ - UP)
const OFFICIAL_LAW_YEARS = [
  officialYear(1, 'Bazat e teorisë, historisë dhe kushtetutës', [
    officialSemester('JUR', 1, OFFICIAL_CATALOG_SOURCES.juridik, [
      ['Teoria e së drejtës dhe e shtetit', 8, 'O'], ['Historia e institucioneve juridike dhe shtetërore', 7, 'O'], ['E drejta romake', 6, 'O'], ['Sociologji juridike', 5, 'O'], ['Gjuhë e huaj juridike', 4, 'O']
    ]),
    officialSemester('JUR', 2, OFFICIAL_CATALOG_SOURCES.juridik, [
      ['E drejta kushtetuese', 8, 'O'], ['E drejta ndërkombëtare publike I', 7, 'O'], ['Ekonomi për juristë', 6, 'O'], ['Institucionet e së drejtës zakonore shqiptare', 5, 'O'], ['Shkathtësi juridike dhe shkrim akademik', 4, 'O']
    ])
  ]),
  officialYear(2, 'E Drejta Civile, Penale dhe Administrative', [
    officialSemester('JUR', 3, OFFICIAL_CATALOG_SOURCES.juridik, [
      ['E drejta civile (Pjesa e përgjithshme dhe sendore)', 8, 'O'], ['E drejta penale (Pjesa e përgjithshme)', 8, 'O'], ['E drejta administrative I', 7, 'O'], ['E drejta familjare dhe trashëgimore', 4, 'O'], ['Kriminologji dhe penologji', 3, 'O']
    ]),
    officialSemester('JUR', 4, OFFICIAL_CATALOG_SOURCES.juridik, [
      ['E drejta e detyrimeve (Obligacionet)', 8, 'O'], ['E drejta penale (Pjesa e veçantë)', 8, 'O'], ['E drejta administrative II (Procedura administrative)', 7, 'O'], ['E drejta e punës dhe sigurimeve shoqërore', 4, 'O'], ['Kriminalistikë', 3, 'O']
    ])
  ]),
  officialYear(3, 'Procedurat Gjyqësore, E Drejta Tregtare dhe e BE-së', [
    officialSemester('JUR', 5, OFFICIAL_CATALOG_SOURCES.juridik, [
      ['E drejta procedurale civile (Kontestimore)', 8, 'O'], ['E drejta procedurale penale', 8, 'O'], ['E drejta tregtare dhe e shoqërive afariste', 7, 'O'], ['E drejta e Bashkimit Evropian', 4, 'O'], ['Klinikë juridike civile', 3, 'Z']
    ]),
    officialSemester('JUR', 6, OFFICIAL_CATALOG_SOURCES.juridik, [
      ['E drejta e përmbarimit dhe falimentimit', 7, 'O'], ['E drejta ndërkombëtare private', 7, 'O'], ['E drejta financiare dhe tatimore', 6, 'O'], ['Mbrojtja e të drejtave të njeriut', 5, 'O'], ['Praktikë profesionale në gjykata/avokati', 5, 'O']
    ])
  ])
];

// 5. FAKULTETI FILOZOFIK (FF - UP) - SOCIOLOGJI & SHKENCA POLITIKE
const OFFICIAL_SOCIOLOGY_POLITICAL_YEARS = [
  officialYear(1, 'Hyrje në teoritë shoqërore dhe politike', [
    officialSemester('SOCPOL', 1, OFFICIAL_CATALOG_SOURCES.sociologji, [
      ['Hyrje në sociologji', 8, 'O'], ['Hyrje në shkenca politike', 7, 'O'], ['Historia e mendimit politik dhe shoqëror', 6, 'O'], ['Metodologjia e hulumtimeve shoqërore I', 5, 'O'], ['Shkrim akademik dhe komunikim', 4, 'O']
    ]),
    officialSemester('SOCPOL', 2, OFFICIAL_CATALOG_SOURCES.sociologji, [
      ['Teoritë sociologjike klasike', 8, 'O'], ['Sistemet politike krahasuese', 7, 'O'], ['Statistikë e aplikuar në shkenca shoqërore', 6, 'O'], ['Filozofi politike', 5, 'O'], ['Gjuhë e huaj profesionale', 4, 'O']
    ])
  ]),
  officialYear(2, 'Strukturat shoqërore, Marrëdhëniet Ndërkombëtare dhe Politika', [
    officialSemester('SOCPOL', 3, OFFICIAL_CATALOG_SOURCES.politike, [
      ['Marrëdhënie ndërkombëtare dhe diplomaci', 8, 'O'], ['Teori sociologjike bashkëkohore', 7, 'O'], ['Sociologji e politikës dhe pushtetit', 6, 'O'], ['Metodat cilësore të hulumtimit (Kualitative)', 5, 'O'], ['Sociologji e religjionit dhe kulturës', 4, 'O']
    ]),
    officialSemester('SOCPOL', 4, OFFICIAL_CATALOG_SOURCES.politike, [
      ['Politika publike dhe analiza e vendimmarrjes', 8, 'O'], ['Shtetndërtimi dhe tranzicioni demokratik', 7, 'O'], ['Sociologji e zhvillimit dhe globalizimit', 6, 'O'], ['Gjeopolitikë dhe siguri rajonale', 5, 'O'], ['Lëvizjet shoqërore dhe shoqëria civile', 4, 'O']
    ])
  ]),
  officialYear(3, 'Analiza e Avancuar Politike dhe Ndryshimet Sociale', [
    officialSemester('SOCPOL', 5, OFFICIAL_CATALOG_SOURCES.politike, [
      ['Komunikimi politik dhe media', 8, 'O'], ['Integrimet evropiane dhe politikat e BE-së', 7, 'O'], ['Sociologji e familjes dhe gjinisë', 6, 'O'], ['Zgjidhja e konflikteve dhe negociatat', 5, 'O'], ['Etikë në politikë dhe qeverisje', 4, 'Z']
    ]),
    officialSemester('SOCPOL', 6, OFFICIAL_CATALOG_SOURCES.politike, [
      ['Projekt hulumtues empirik', 8, 'O'], ['Politika e jashtme e Kosovës dhe diplomacia', 7, 'O'], ['Sociologji e edukimit dhe institucioneve', 6, 'O'], ['Praktikë profesionale në institucione', 6, 'O'], ['Punim diplome', 3, 'Z']
    ])
  ])
];

// 6. FAKULTETI I EDUKIMIT (FEdu - UP)
const OFFICIAL_PRIMARY_EDUCATION_YEARS = [
  officialYear(1, 'Bazat e pedagogjisë dhe zhvillimit fëmijëror', [
    officialSemester('EDUK', 1, OFFICIAL_CATALOG_SOURCES.edukim, [
      ['Pedagogji e përgjithshme', 8, 'O'], ['Psikologji e zhvillimit të fëmijës', 7, 'O'], ['Gjuhë shqipe standarde dhe kulturë komunikimi', 6, 'O'], ['Matematikë elementare I', 5, 'O'], ['Hyrje në profesionin e mësimdhënësit', 4, 'O']
    ]),
    officialSemester('EDUK', 2, OFFICIAL_CATALOG_SOURCES.edukim, [
      ['Didaktikë e përgjithshme', 8, 'O'], ['Psikologji edukative dhe e të nxënit', 7, 'O'], ['Matematikë elementare II', 6, 'O'], ['Letërsi për fëmijë', 5, 'O'], ['Teknologji informative në arsim', 4, 'O']
    ])
  ]),
  officialYear(2, 'Metodikat lëndore dhe përfshirja në arsim', [
    officialSemester('EDUK', 3, OFFICIAL_CATALOG_SOURCES.edukim, [
      ['Metodika e mësimdhënies së gjuhës shqipe I', 8, 'O'], ['Metodika e mësimdhënies së matematikës I', 7, 'O'], ['Arsimi gjithëpërfshirës (Inkluzioni)', 6, 'O'], ['Edukimi muzikor me metodikë', 5, 'O'], ['Edukimi figurativ me metodikë', 4, 'O']
    ]),
    officialSemester('EDUK', 4, OFFICIAL_CATALOG_SOURCES.edukim, [
      ['Metodika e mësimdhënies së gjuhës shqipe II', 8, 'O'], ['Metodika e mësimdhënies së matematikës II', 7, 'O'], ['Metodika e njohjes së natyrës dhe shoqërisë', 6, 'O'], ['Edukimi fizik dhe shëndetësor me metodikë', 5, 'O'], ['Vlerësimi dhe testimi në arsimin fillor', 4, 'O']
    ])
  ]),
  officialYear(3, 'Praktika profesionale dhe menaxhimi i klasës', [
    officialSemester('EDUK', 5, OFFICIAL_CATALOG_SOURCES.edukim, [
      ['Menaxhimi i klasës dhe sjelljes pozitive', 8, 'O'], ['Praktikë pedagogjike shkollore I', 8, 'O'], ['Dizajnimi i kurrikulës dhe planifikimi mësimor', 6, 'O'], ['Bashkëpunimi shkollë-familje-komunitet', 5, 'O'], ['Hulumtimi veprues në arsim', 3, 'Z']
    ]),
    officialSemester('EDUK', 6, OFFICIAL_CATALOG_SOURCES.edukim, [
      ['Praktikë pedagogjike shkollore II (Mentoruar)', 10, 'O'], ['Metodologjia e punës me nxënës të talentuar', 7, 'O'], ['Etikë profesionale e mësimdhënies', 6, 'O'], ['Punim diplome', 7, 'Z']
    ])
  ])
];

// 7. FAKULTETI I FILOLOGJISË (FFil - UP) - ANGLISHT & GAZETARI
const OFFICIAL_ENGLISH_JOURNALISM_YEARS = [
  officialYear(1, 'Gjuhësia, letërsia dhe bazat e medias', [
    officialSemester('FILOL', 1, OFFICIAL_CATALOG_SOURCES.filologji, [
      ['Gjuhë angleze bashkëkohore I', 8, 'O'], ['Hyrje në gjuhësi të përgjithshme', 7, 'O'], ['Hyrje në gazetari dhe teoritë e medias', 6, 'O'], ['Fonetikë dhe fonologji angleze', 5, 'O'], ['Kulturë dhe shkrim akademik', 4, 'O']
    ]),
    officialSemester('FILOL', 2, OFFICIAL_CATALOG_SOURCES.filologji, [
      ['Gjuhë angleze bashkëkohore II', 8, 'O'], ['Hyrje në letërsi angleze dhe botërore', 7, 'O'], ['Teknikat e raportimit dhe shkrimit të lajmit', 6, 'O'], ['Morfologji e gjuhës angleze', 5, 'O'], ['Media dhe shoqëria', 4, 'O']
    ])
  ]),
  officialYear(2, 'Sintaksa, Analiza e Medias dhe Letërsia', [
    officialSemester('FILOL', 3, OFFICIAL_CATALOG_SOURCES.filologji, [
      ['Sintaksë e gjuhës angleze', 8, 'O'], ['Letërsi angleze e shek. XIX-XX', 7, 'O'], ['Gazetari hulumtuese dhe etika mediatike', 6, 'O'], ['Teori dhe praktikë e përkthimit I', 5, 'O'], ['Gjuhësi e aplikuar', 4, 'O']
    ]),
    officialSemester('FILOL', 4, OFFICIAL_CATALOG_SOURCES.filologji, [
      ['Semantikë dhe pragmatikë', 8, 'O'], ['Letërsi amerikane', 7, 'O'], ['Gazetari dixhitale dhe media online', 6, 'O'], ['Teori dhe praktikë e përkthimit II', 5, 'O'], ['Analiza e diskursit mediatik', 4, 'O']
    ])
  ]),
  officialYear(3, 'Komunikimi, Marrëdhëniet me Publikun dhe Praktika', [
    officialSemester('FILOL', 5, OFFICIAL_CATALOG_SOURCES.filologji, [
      ['Marrëdhënie me publikun (PR) dhe marketing mediatik', 8, 'O'], ['Metodika e mësimdhënies së gjuhës angleze (ELT)', 7, 'O'], ['Prodhimi audio-vizual dhe televizioni', 6, 'O'], ['Përkthim simultan dhe konsekutiv', 5, 'O'], ['Sociolinguistikë', 4, 'Z']
    ]),
    officialSemester('FILOL', 6, OFFICIAL_CATALOG_SOURCES.filologji, [
      ['Praktikë profesionale në media / mësimdhënie', 10, 'O'], ['Gazetari e të dhënave (Data Journalism)', 7, 'O'], ['Letërsi bashkëkohore dhe studime kulturore', 6, 'O'], ['Punim diplome', 7, 'Z']
    ])
  ])
];

// 8. FAKULTETI I NDËRTIMTARISË DHE ARKITEKTURËS (FNA - UP)
const OFFICIAL_ARCHITECTURE_CIVIL_YEARS = [
  officialYear(1, 'Bazat e projektimit, matematikës dhe mekanikës', [
    officialSemester('FNA', 1, OFFICIAL_CATALOG_SOURCES.arkitekture, [
      ['Projektim arkitektonik dhe vizatim teknik I', 8, 'O'], ['Matematikë inxhinierike I', 7, 'O'], ['Mekanikë teknike (Statika)', 6, 'O'], ['Gjeometri deskriptive dhe perspektivë', 5, 'O'], ['Histori e arkitekturës dhe artit I', 4, 'O']
    ]),
    officialSemester('FNA', 2, OFFICIAL_CATALOG_SOURCES.arkitekture, [
      ['Projektim arkitektonik II', 8, 'O'], ['Matematikë inxhinierike II', 7, 'O'], ['Rezistenca e materialeve', 6, 'O'], ['Materiale ndërtimore', 5, 'O'], ['CAD dhe modelim 2D/3D', 4, 'O']
    ])
  ]),
  officialYear(2, 'Konstruksionet, Urbanizmi dhe Fizika e Ndërtesave', [
    officialSemester('FNA', 3, OFFICIAL_CATALOG_SOURCES.arkitekture, [
      ['Konstruksione ndërtimore I', 8, 'O'], ['Dizajn urban dhe planifikim hapësinor I', 7, 'O'], ['Statikë e strukturave inxhinierike', 6, 'O'], ['Fizikë e ndërtesave dhe termoteknikë', 5, 'O'], ['Gjeodezi inxhinierike', 4, 'O']
    ]),
    officialSemester('FNA', 4, OFFICIAL_CATALOG_SOURCES.arkitekture, [
      ['Konstruksione ndërtimore II', 8, 'O'], ['Dizajn urban II', 7, 'O'], ['BIM (Building Information Modeling)', 6, 'O'], ['Konstruksione prej betoni të armuar I', 5, 'O'], ['Instalime elektrike dhe hidrosanitare në ndërtesa', 4, 'O']
    ])
  ]),
  officialYear(3, 'Projektimi i Avancuar, Menaxhimi dhe Praktika', [
    officialSemester('FNA', 5, OFFICIAL_CATALOG_SOURCES.arkitekture, [
      ['Studio e projektimit arkitektonik kompleks', 9, 'O'], ['Konstruksione metalike dhe druri', 7, 'O'], ['Menaxhim i ndërtimit dhe legjislacion urban', 6, 'O'], ['Arkitekturë e qëndrueshme dhe efiçiencë energjetike', 5, 'O'], ['Restaurim dhe konservim i monumenteve', 3, 'Z']
    ]),
    officialSemester('FNA', 6, OFFICIAL_CATALOG_SOURCES.arkitekture, [
      ['Projekt kryesor kapstone / ekzekutiv', 10, 'O'], ['Praktikë profesionale në studio/kantier', 8, 'O'], ['Organizim dhe kosto e punimeve ndërtimore', 6, 'O'], ['Punim diplome', 6, 'Z']
    ])
  ])
];

/* ═════════════════════════════════════════════════════════════════════════════
   OFFICIAL UP FACULTIES & MAJORS COMPREHENSIVE REGISTRY
   ═════════════════════════════════════════════════════════════════════════════ */
const BRANCHES = [
  // 1. Fakulteti Filozofik
  {
    id: 'psikologji',
    label: 'Psikologji',
    icon: '🧠',
    faculty: 'Fakulteti Filozofik · UP',
    facultyShort: 'Filozofik',
    desc: 'Studio mendjen, sjelljen njerëzore dhe shëndetin mendor',
    years: OFFICIAL_PSYCHOLOGY_YEARS
  },
  {
    id: 'sociologji',
    label: 'Sociologji',
    icon: '👥',
    faculty: 'Fakulteti Filozofik · UP',
    facultyShort: 'Filozofik',
    desc: 'Strukturat shoqërore, dinamikat sociale dhe hulumtimi empirik',
    years: OFFICIAL_SOCIOLOGY_POLITICAL_YEARS
  },
  {
    id: 'shkenca-politike',
    label: 'Shkenca Politike',
    icon: '🏛️',
    faculty: 'Fakulteti Filozofik · UP',
    facultyShort: 'Filozofik',
    desc: 'Qeverisja, marrëdhëniet ndërkombëtare, diplomacia dhe politikat publike',
    years: OFFICIAL_SOCIOLOGY_POLITICAL_YEARS
  },

  // 2. Fakulteti i Shkencave Kompjuterike & Inxhinierisë
  {
    id: 'shkenca-kompjuterike',
    label: 'Inxhinieri Kompjuterike & Softuerike',
    icon: '💻',
    faculty: 'Fakulteti i Inxhinierisë Elektrike & Kompjuterike · UP',
    facultyShort: 'FIEK / FSHMN',
    desc: 'Programim, algoritme, inxhinieri softuerike dhe sisteme kompjuterike',
    years: OFFICIAL_COMPUTER_SCIENCE_YEARS
  },
  {
    id: 'inteligjence-artificiale',
    label: 'Inteligjencë Artificiale & Data Science',
    icon: '🤖',
    faculty: 'FIEK / FSHMN · UP',
    facultyShort: 'FIEK / FSHMN',
    desc: 'Machine learning, rrjeta neurale, big data dhe përpunim i të dhënave',
    years: OFFICIAL_AI_DATA_SCIENCE_YEARS
  },
  {
    id: 'telekomunikacion',
    label: 'Telekomunikacion & Siguri Kibernetike',
    icon: '📡',
    faculty: 'Fakulteti i Inxhinierisë Elektrike & Kompjuterike · UP',
    facultyShort: 'FIEK',
    desc: 'Rrjeta kompjuterike, komunikime mobile 5G dhe mbrojtje kibernetike',
    years: OFFICIAL_TELECOM_CYBERSECURITY_YEARS
  },

  // 3. Fakulteti i Mjekësisë
  {
    id: 'mjekesi',
    label: 'Mjekësi e Përgjithshme',
    icon: '⚕️',
    faculty: 'Fakulteti i Mjekësisë · UP',
    facultyShort: 'Mjekësi',
    desc: 'Anatomi, fiziologji, patologji, mjekësi klinike dhe kirurgji',
    years: OFFICIAL_MEDICINE_YEARS
  },
  {
    id: 'stomatologji',
    label: 'Stomatologji',
    icon: '🦷',
    faculty: 'Fakulteti i Mjekësisë · UP',
    facultyShort: 'Mjekësi',
    desc: 'Morfologji dentare, kirurgji orale, protetikë dhe parodontologji',
    years: OFFICIAL_STOMATOLOGY_YEARS
  },
  {
    id: 'farmaci',
    label: 'Farmaci',
    icon: '💊',
    faculty: 'Fakulteti i Mjekësisë · UP',
    facultyShort: 'Mjekësi',
    desc: 'Kimi farmaceutike, farmakognozi, teknologji e barnave dhe farmakologji',
    years: OFFICIAL_PHARMACY_YEARS
  },
  {
    id: 'fizioterapi',
    label: 'Fizioterapi & Kujdes Shëndetësor',
    icon: '🏃',
    faculty: 'Fakulteti i Mjekësisë · UP',
    facultyShort: 'Mjekësi',
    desc: 'Kineziterapi, rehabilitim funksional, terapi manuale dhe kujdes pacientësh',
    years: OFFICIAL_PHYSIOTHERAPY_NURSING_YEARS
  },

  // 4. Fakulteti Ekonomik
  {
    id: 'banka-financa',
    label: 'Banka, Financa dhe Kontabilitet',
    icon: '📈',
    faculty: 'Fakulteti Ekonomik · UP',
    facultyShort: 'Ekonomik',
    desc: 'Menaxhim financiar, tregje kapitale, kontabilitet dhe afarizëm bankar',
    years: OFFICIAL_BANKING_FINANCE_YEARS
  },
  {
    id: 'menaxhment-marketing',
    label: 'Menaxhment, Ndërmarrësi & Marketing',
    icon: '🏢',
    faculty: 'Fakulteti Ekonomik · UP',
    facultyShort: 'Ekonomik',
    desc: 'Lidership, menaxhim strategjik, marketing dixhital dhe krijim biznesesh',
    years: OFFICIAL_MANAGEMENT_MARKETING_YEARS
  },

  // 5. Fakulteti Juridik
  {
    id: 'drejtesi',
    label: 'Drejtësi (Juridik i Përgjithshëm)',
    icon: '⚖️',
    faculty: 'Fakulteti Juridik · UP',
    facultyShort: 'Juridik',
    desc: 'E drejta kushtetuese, civile, penale, administrative dhe ndërkombëtare',
    years: OFFICIAL_LAW_YEARS
  },

  // 6. Fakulteti i Edukimit
  {
    id: 'edukim-fillor',
    label: 'Programi Fillor & Pedagogji',
    icon: '📚',
    faculty: 'Fakulteti i Edukimit · UP',
    facultyShort: 'Edukim',
    desc: 'Metodika mësimore, pedagogji, psikologji e të nxënit dhe didaktikë',
    years: OFFICIAL_PRIMARY_EDUCATION_YEARS
  },

  // 7. Fakulteti i Filologjisë
  {
    id: 'anglisht-gazetari',
    label: 'Gjuhë Angleze & Gazetari',
    icon: '📖',
    faculty: 'Fakulteti i Filologjisë · UP',
    facultyShort: 'Filologji',
    desc: 'Gjuhësi, letërsi botërore, komunikim masiv, media dixhitale dhe përkthim',
    years: OFFICIAL_ENGLISH_JOURNALISM_YEARS
  },

  // 8. Fakulteti i Ndërtimtarisë dhe Arkitekturës
  {
    id: 'arkitekture-ndertimtari',
    label: 'Arkitekturë & Ndërtimtari',
    icon: '📐',
    faculty: 'Fakulteti i Ndërtimtarisë dhe Arkitekturës · UP',
    facultyShort: 'Arkitekturë',
    desc: 'Projektim arkitektonik, konstruksione ndërtimore, urbanizëm dhe CAD/BIM',
    years: OFFICIAL_ARCHITECTURE_CIVIL_YEARS
  }
];

/* Be explicit about which catalogues have a traceable source in this prototype. */
const VERIFIED_BRANCH_SOURCES = {
  psikologji: OFFICIAL_CATALOG_SOURCES.psikologji,
  'shkenca-kompjuterike': OFFICIAL_CATALOG_SOURCES.kompjuterike,
  mjekesi: OFFICIAL_CATALOG_SOURCES.mjekesi
};
BRANCHES.forEach(branch => {
  const source = VERIFIED_BRANCH_SOURCES[branch.id] || null;
  branch.catalogStatus = source ? 'verified' : 'demo';
  branch.source = source;
  branch.verifiedAt = source ? (branch.id === 'psikologji' ? '2026-11-24' : '2026-09-02') : null;
  branch.years.forEach(year => year.semesters.forEach(semester => semester.courses.forEach(course => {
    course.catalogStatus = branch.catalogStatus;
    course.official = branch.catalogStatus === 'verified';
    course.officialSource = source;
    if (branch.catalogStatus !== 'verified') {
      course.desc = `${course.status === 'Z' ? 'Lëndë zgjedhore' : 'Lëndë obligative'} në programin akademik të Fakulteti Online.`;
    }
  })));
});


// Current MA intake: https://filozofiku.uni-pr.edu/page.aspx?id=1,7,1780
// Programme identity/duration only; no BA courses or timetable are reused for MA.
const FILOZOFIKU_MASTER_PROGRAMMES = Object.freeze([
  { id: 'master-psikologji-shkollore', label: 'Psikologji Shkollore dhe Këshillim', years: 2, icon: '🧠', desc: 'Psikologji në shkollë dhe këshillim.', document: 'B3FC6033-0804-4366-9053-34415947E4DE.pdf' },
  { id: 'master-psikologji-klinike', label: 'Psikologji Klinike dhe Komuniteti', years: 2, icon: '🧠', desc: 'Shëndeti mendor, psikologjia klinike dhe komuniteti.', document: 'F2F3D7F6-0A3B-4C12-88E5-4F3EB0CFA3BD.pdf' },
  { id: 'master-sociologji', label: 'Sociologji', years: 2, icon: '👥', desc: 'Hulumtimi dhe analiza e shoqërisë.', document: '9BDA792B-FDDB-42FE-9E2C-E82006340248.pdf' },
  { id: 'master-filozofi-politike', label: 'Filozofi Politike', years: 2, icon: '🏛️', desc: 'Filozofia, drejtësia dhe mendimi politik.', document: '7FB6DF29-4200-43CA-B773-B3E095EDD523.pdf' },
  { id: 'master-histori-koha-e-re', label: 'Histori Koha e Re', scheduleGroup: 'Koha e Re', years: 2, icon: '📜', desc: 'Studimi dhe hulumtimi i historisë moderne.', document: '51BE7A94-975E-46EF-9F04-BEA9F97697F5.pdf' },
  { id: 'master-arkivistike', label: 'Arkivistikë', years: 1, icon: '📚', desc: 'Ruajtja, përpunimi dhe digjitalizimi i arkivave.', document: '6145452F-4CBA-4E05-842C-78F336F083F1.pdf' },
  { id: 'master-marredhenie-nderkombetare', label: 'Marrëdhënie Ndërkombëtare dhe Diplomaci', years: 2, icon: '🌐', desc: 'Politika ndërkombëtare dhe diplomacia.', document: 'BEC42FCF-B931-4FA7-B4FE-8159293D8852.pdf' },
  { id: 'master-trashegimi-kulturore', label: 'Trashëgimi Kulturore', years: 2, icon: '🏛️', desc: 'Hulumtimi, mbrojtja dhe menaxhimi i trashëgimisë.', document: '3BF74FB7-3585-4353-AB6F-55DA01B4A450.pdf' }
]);
for (const programme of FILOZOFIKU_MASTER_PROGRAMMES) {
  const curriculum = typeof window !== 'undefined' ? window.FakultetiMasterCurricula?.[programme.id] : null;
  const source = { label: 'Programi Master · Fakulteti Filozofik', url: programme.url || `https://filozofiku.uni-pr.edu/desk/inc/media/${programme.document}` };
  BRANCHES.push({
    id: programme.id, label: programme.label, icon: programme.icon, desc: programme.desc,
    faculty: 'Fakulteti Filozofik · UP', facultyShort: 'Filozofik', studyLevel: 'master', scheduleGroup: programme.scheduleGroup || programme.label,
    catalogStatus: curriculum ? 'verified' : 'programme', verifiedAt: '2026-11-27', source,
    years: Array.from({ length: programme.years }, (_, index) => ({
      id: index + 1, label: `Viti ${['I', 'II'][index]}`, full: 'Master',
      desc: `${programme.years === 1 ? '1 vit' : '2 vite'} · ${programme.years * 60} ECTS`,
      semesters: [1, 2].map(offset => {
        const id = index * 2 + offset;
        return { id, label: `Semestri ${['I', 'II', 'III', 'IV'][id - 1]}`, officialEcts: 30,
          courses: (curriculum?.semesters[id - 1] || []).map(([title, ects, status, prof = ''], ordinal) => ({
            id: `up_${curriculum.code.toLowerCase()}_${String(id).padStart(2, '0')}_${String(ordinal + 1).padStart(2, '0')}`,
            title, ects, status, prof, color: 'brand', official: true, officialSource: source, catalogStatus: 'verified',
            desc: 'Lëndë e programit Master të Fakultetit Filozofik.', chapters: [], cards: [], quiz: [], cases: []
          })) };
      })
    }))
  });
}
const getBranchStudyLevel = branch => branch?.studyLevel === 'master' ? 'master' : 'bachelor';

/* Faculty membership is separate from the student's programme and year. */
const UNIT_FACULTIES = Object.freeze([
  { id: 'filozofik', label: 'Fakulteti Filozofik', shortLabel: 'Filozofik', icon: '🏛️', rooms: true },
  { id: 'fiek', label: 'Fakulteti i Inxhinierisë Elektrike dhe Kompjuterike', shortLabel: 'FIEK', icon: '💻' },
  { id: 'fshmn', label: 'FSHMN', shortLabel: 'FSHMN', icon: '🔬' },
  { id: 'mjekesi', label: 'Fakulteti i Mjekësisë', shortLabel: 'Mjekësi', icon: '⚕️' },
  { id: 'ekonomik', label: 'Fakulteti Ekonomik', shortLabel: 'Ekonomik', icon: '📈' },
  { id: 'juridik', label: 'Fakulteti Juridik', shortLabel: 'Juridik', icon: '⚖️' },
  { id: 'edukim', label: 'Fakulteti i Edukimit', shortLabel: 'Edukim', icon: '📚' },
  { id: 'filologji', label: 'Fakulteti i Filologjisë', shortLabel: 'Filologji', icon: '📖' },
  { id: 'arkitekture', label: 'Fakulteti i Ndërtimtarisë dhe Arkitekturës', shortLabel: 'Ndërtimtari & Arkitekturë', icon: '📐' }
]);
const FILOZOFIKU_PROGRAM_GROUPS = Object.freeze({
  psikologji: 'Psikologji', sociologji: 'Sociologji', 'shkenca-politike': 'Shkenca Politike',
  'pune-sociale': 'Punë Sociale', filozofi: 'Filozofi', histori: 'Histori',
  antropologji: 'Antropologji dhe Trashëgimi Kulturore', 'administrim-publik': 'Administrim Publik',
  'marredhenie-nderkombetare': 'Marrëdhënie Ndërkombëtare'
});
const foldFacultyText = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const getBranchFacultyIds = branch => {
  if (!branch) return [];
  if (branch.facultyShort === 'Filozofik') return ['filozofik'];
  if (branch.id === 'inteligjence-artificiale') return ['fiek', 'fshmn']; // existing shared FIEK / FSHMN catalogue
  if (branch.facultyShort === 'FIEK' || /Inxhinierisë Elektrike/.test(branch.faculty || '')) return ['fiek'];
  const id = { 'Mjekësi':'mjekesi', Ekonomik:'ekonomik', Juridik:'juridik', Edukim:'edukim', Filologji:'filologji', 'Arkitekturë':'arkitekture' }[branch.facultyShort];
  return id ? [id] : [];
};
const getFacultyBranches = (facultyId, query = '', studyLevel = '') => {
  const words = foldFacultyText(query).split(' ').filter(Boolean);
  return BRANCHES.filter(branch => getBranchFacultyIds(branch).includes(facultyId)
    && (!studyLevel || getBranchStudyLevel(branch) === studyLevel)
    && words.every(word => foldFacultyText(branch.label + ' ' + getBranchStudyLevel(branch) + ' ' + (branch.desc || '')).includes(word)));
};
const getStudentFacultyContext = (branchId, preferredFacultyId = '') => {
  const branch = BRANCHES.find(item => item.id === branchId) || null;
  const ids = getBranchFacultyIds(branch);
  const faculty = UNIT_FACULTIES.find(item => item.id === (ids.includes(preferredFacultyId) ? preferredFacultyId : ids[0])) || null;
  return { branch, faculty, hasFreeRooms: faculty?.rooms === true };
};
const getFacultyScheduleProgram = (branchId, yearId) => {
  const context = getStudentFacultyContext(branchId);
  const year = context.branch?.years.find(item => String(item.id) === String(yearId));
  const studyLevel = getBranchStudyLevel(context.branch);
  const groupName = studyLevel === 'master' ? context.branch?.scheduleGroup : FILOZOFIKU_PROGRAM_GROUPS[branchId];
  return context.hasFreeRooms && groupName && year ? {
    branchId, yearId: Number(year.id), groupName, groupNames: [...new Set([groupName, context.branch.label])], studyLevel,
    label: `${context.branch.label}${studyLevel === 'master' ? ' · Master' : ''} · ${year.label}`
  } : null;
};
function renderFacultyProgramChooser({ facultyId, onFaculty, query, onQuery, onBranch, studyLevel = 'bachelor', onStudyLevel, busy = false }) {
  const h = React.createElement;
  const faculty = UNIT_FACULTIES.find(item => item.id === facultyId);
  const branches = faculty ? getFacultyBranches(faculty.id, query, studyLevel) : [];
  const cardClass = 'card-surface border border-default rounded-2xl p-4 sm:p-5 text-left transition-colors hover:border-brand-400 disabled:opacity-50';
  if (!faculty) return h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-left', 'aria-label': 'Fakultetet' },
    UNIT_FACULTIES.filter(item => getFacultyBranches(item.id).length).map(item => h('button', {
      key: item.id, type: 'button', disabled: busy, onClick: () => onFaculty(item.id), className: cardClass
    }, h('span', { className: 'block text-2xl mb-3', 'aria-hidden': true }, item.icon),
      h('span', { className: 'block text-sm font-semibold text-primary leading-5' }, item.label),
      h('span', { className: 'block text-xs text-secondary mt-2' }, `${getFacultyBranches(item.id).length} drejtime në app`),
      h('span', { className: 'block text-xs font-semibold text-brand-600 dark:text-brand-300 mt-3' }, 'Zgjidh fakultetin →'))));
  return h('section', { className: 'space-y-4 text-left', 'aria-label': `Drejtimet e ${faculty.label}` },
    h('div', { className: 'flex items-center justify-between gap-3 flex-wrap' },
      h('button', { type: 'button', disabled: busy, onClick: () => onFaculty(null), className: 'min-h-10 text-xs font-semibold text-brand-600 dark:text-brand-300' }, '← Ndrysho fakultetin'),
      h('span', { className: 'text-xs font-semibold text-secondary' }, faculty.label)),
    getFacultyBranches(faculty.id, '', 'master').length > 0 && h('div', { className: 'flex gap-1 rounded-xl p-1 input-bg border border-default', role: 'group', 'aria-label': 'Niveli i studimeve' },
      [['bachelor', 'Bachelor'], ['master', 'Master']].map(([level, label]) => h('button', {
        key: level, type: 'button', disabled: busy, 'aria-pressed': studyLevel === level,
        onClick: () => onStudyLevel?.(level),
        className: `flex-1 min-h-10 rounded-lg text-sm font-semibold transition-colors ${studyLevel === level ? 'card-surface text-brand-600 dark:text-brand-300 shadow-sm' : 'text-secondary'}`
      }, label))),
    h('input', { type: 'search', value: query, onChange: event => onQuery(event.target.value), disabled: busy, placeholder: 'Kërko drejtimin…', 'aria-label': 'Kërko drejtimin në fakultetin e zgjedhur', className: 'w-full card-surface border border-default px-4 py-3 rounded-xl text-sm text-primary outline-none focus:border-brand-500' }),
    h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' }, branches.map(branch => h('button', {
      key: branch.id, type: 'button', disabled: busy || !branch.years.length, onClick: () => onBranch(branch.id), className: cardClass
    }, h('span', { className: 'block text-sm font-semibold text-primary' }, branch.label),
      h('span', { className: 'block text-xs text-brand-600 dark:text-brand-300 mt-1' }, `${getBranchStudyLevel(branch) === 'master' ? 'Master' : 'Bachelor'} · ${branch.years.length === 1 ? '1 vit' : branch.years.length + ' vite'}`),
      h('span', { className: 'block text-xs text-secondary leading-5 mt-2' }, branch.desc),
      h('span', { className: 'block text-xs font-semibold text-brand-600 dark:text-brand-300 mt-3' }, 'Zgjidh drejtimin →')))),
    !branches.length && h('p', { className: 'text-sm text-secondary py-4', role: 'status' }, 'Nuk u gjet drejtim në këtë fakultet.'));
}
/* End faculty context helpers. */

/* ──────── ONBOARDING SCREEN ──────── */
/* shared: student-name */
const ASK_DEFAULT_STUDENT_NAME = 'Arta Hoxha';
const SERVICES_FAV_KEY = 'unit_services_favs_v1';
const SERVICES_LAYOUT_KEY = 'unit_services_layout_v1';
const SERVICES_CATS = {
  tutoring:'study', feedback:'study', spaces:'study', freerooms:'study', studygroups:'study', pastexams:'study', books:'study', campus:'study',
  applications:'money', work:'money', perks:'money', simulator:'money', scholarship:'money',
  lostfound:'community', donations:'community', housing:'community', traffic:'community', tips:'community'
};
const foldServiceText = value => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ë/g, 'e').replace(/ç/g, 'c');
// Keep service routes visible while unfinished content is reserved for the verified admin.
const STUDENT_SERVICE_PREVIEWS = Object.freeze({
  'support-applications': ['Aplikime & dokumente', 'Applications & documents'],
  tutoring: ['Mësim shtesë', 'Extra tutoring'], 'support-tutoring': ['Mësim shtesë', 'Extra tutoring'],
  books: ['Libra & skripta', 'Books & notes'], urbantraffic: ['Trafiku & autobusët', 'Traffic & buses'],
  'support-feedback': ['Komentet e profesorit', 'Professor feedback'], 'support-work': ['Puna & fakulteti', 'Work & university'],
  'support-spaces': ['Hapësira e studimit', 'Study spaces'], 'support-lostfound': ['Humbur / gjetur', 'Lost / found'],
  'support-donations': ['Dhuro & shit lirë', 'Donate & sell affordably'], studentperks: ['Zbritje studentore', 'Student discounts'],
  housing: ['Banesa & cimerë', 'Housing & roommates'], studygroups: ['Grupe studimi', 'Study groups'],
  pastexams: ['Pyetje nga provimet', 'Past exam questions'], campusguide: ['Harta e kampusit', 'Campus map'],
  seniortips: ['Këshilla nga studentët', 'Tips from students'], scholarshiptarget: ['Simulatori i bursës', 'Scholarship simulator'],
  scholarship: ['Bursa & mesatarja', 'Scholarship & average'], career: ['Karriera', 'Career'],
  studentrights: ['Të drejtat e studentëve', 'Student rights'], invisiblecurriculum: ['Udhëzuesi i studentit', 'Student guide']
});
const getStudentServicePreview = view => {
  if (typeof window !== 'undefined' && window.FakultetiApprovals?.isAdmin?.()) return null;
  return STUDENT_SERVICE_PREVIEWS[view] || (String(view).startsWith('support-') ? ['Shërbim studentor', 'Student service'] : null);
};
const ServicesHomeGrid = ({ tiles, icons, lang, updates, mine }) => {
  const e = React.createElement;
  const en = lang === 'en';
  const t = (sq, enText) => en ? enText : sq;
  const [query, setQuery] = React.useState('');
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [cat, setCat] = React.useState('all');
  const [tab, setTab] = React.useState('all');
  const searchRef = React.useRef(null);
  const closeSearch = () => {
    searchRef.current?.blur();
    setQuery('');
    setCat('all');
    setSearchOpen(false);
  };
  const [layout, setLayoutState] = React.useState(() => { try { return unitStorage.getItem(SERVICES_LAYOUT_KEY) === 'icons' ? 'icons' : 'tiles'; } catch (error) { return 'tiles'; } });
  const toggleLayout = () => setLayoutState(prev => { const next = prev === 'icons' ? 'tiles' : 'icons'; try { unitStorage.setItem(SERVICES_LAYOUT_KEY, next); } catch (error) {} return next; });
  const [favs, setFavs] = React.useState(() => {
    try { const raw = JSON.parse(unitStorage.getItem(SERVICES_FAV_KEY) || '[]'); return Array.isArray(raw) ? raw.filter(x => typeof x === 'string') : []; } catch (error) { return []; }
  });
  const toggleFav = id => setFavs(prev => {
    const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
    try { unitStorage.setItem(SERVICES_FAV_KEY, JSON.stringify(next)); } catch (error) {}
    return next;
  });
  const rooms = tiles.find(tile => tile[0] === 'freerooms');
  const shortcuts = tiles.filter(tile => tile[0] === 'applications' || tile[0] === 'tutoring');
  const otherTiles = tiles.filter(tile => tile !== rooms && !shortcuts.includes(tile));
  const descriptions = {
    freerooms: t('Fakulteti Filozofik', 'Faculty of Philosophy'),
    applications: t('Kushtet dhe afatet', 'Requirements and deadlines'),
    tutoring: t('Tutoring', 'Tutoring')
  };
  const terms = foldServiceText(query).split(/\s+/).filter(Boolean);
  const matches = tiles.filter(([id, title]) => {
    if (cat !== 'all' && SERVICES_CATS[id] !== cat) return false;
    const text = foldServiceText([title, descriptions[id]].filter(Boolean).join(' '));
    return terms.every(term => text.includes(term));
  });
  const svgIcon = (name, size = 19) => e('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, dangerouslySetInnerHTML: { __html: icons[name] || '' } });
  const quickIcon = name => e('span', { className: 'sv2-quick-icon' }, svgIcon(name));
  const chevron = e('svg', { viewBox: '0 0 24 24', width: 16, height: 16, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, e('path', { d: 'm9 6 6 6-6 6' }));
  const tileCell = tile => {
    const on = favs.includes(tile[0]);
    return e('div', { key: tile[0], className: 'sv2-cell' + (on ? ' sv2-fav' : '') },
      e('button', { type: 'button', className: 'sv2-tile', onClick: tile[3] },
        e('i', { 'aria-hidden': true }, e('svg', { viewBox: '0 0 24 24', width: 19, height: 19, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', dangerouslySetInnerHTML: { __html: icons[tile[2]] } })),
        e('b', null, tile[1])),
      e('button', { type: 'button', className: 'sv2-star', 'aria-pressed': on, 'aria-label': (on ? t('Hiqe nga të preferuarat','Remove from favorites') : t('Shtoje te të preferuarat','Add to favorites')) + ': ' + tile[1], onClick: () => toggleFav(tile[0]) },
        e('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: on ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, e('path', { d: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z' }))));
  };
  const iconCell = tile => {
    const on = favs.includes(tile[0]);
    return e('div', { key: tile[0], className: 'sv2-icell' + (on ? ' sv2-fav' : '') },
      e('button', { type: 'button', className: 'sv2-ibtn', onClick: tile[3] },
        e('i', { 'aria-hidden': true }, e('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', dangerouslySetInnerHTML: { __html: icons[tile[2]] } })),
        e('span', null, tile[1])),
      e('button', { type: 'button', className: 'sv2-istar', 'aria-pressed': on, 'aria-label': (on ? t('Hiqe nga të preferuarat','Remove from favorites') : t('Shtoje te të preferuarat','Add to favorites')) + ': ' + tile[1], onClick: () => toggleFav(tile[0]) },
        e('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: on ? 'currentColor' : 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, e('path', { d: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z' }))));
  };
  const cell = tile => layout === 'icons' ? iconCell(tile) : tileCell(tile);
  const gridClass = layout === 'icons' ? 'sv2-grid sv2-grid--icons' : 'sv2-grid';
  const viewBtn = e('button', { type: 'button', className: 'sv2-view', 'aria-pressed': layout === 'icons', 'aria-label': t('Rrjetë ikonash','Icon grid'), title: t('Rrjetë ikonash','Icon grid'), onClick: toggleLayout },
    e('svg', { viewBox: '0 0 24 24', width: 19, height: 19, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      [[5, 5], [12, 5], [19, 5], [5, 12], [12, 12], [19, 12], [5, 19], [12, 19], [19, 19]].map(p => e('circle', { key: p.join(), cx: p[0], cy: p[1], r: 1.3, fill: 'currentColor' }))));
  const cats = [['all', t('Të gjitha','All')], ['study', t('Studimi','Study')], ['money', t('Financa','Finance')], ['community', t('Komuniteti','Community')]];
  const segBar = e('div', { className: 'sv2-seg', role: 'tablist' }, [['all', t('Shërbimet','Services')], ['mine', t('Të miat','Mine')]].map(([id, label]) => e('button', {
    key: id,
    type: 'button',
    role: 'tab',
    'aria-selected': tab === id,
    className: 'sv2-segbtn' + (tab === id ? ' on' : ''),
    onClick: () => {
      if (id === 'mine') closeSearch();
      setTab(id);
    }
  }, label)));
  if (tab === 'mine') {
    const mineApps = (mine && mine.applications) || [];
    const mineListings = (mine && mine.listings) || [];
    const myFavs = tiles.filter(tile => favs.includes(tile[0]));
    const item = it => e('button', { key: it.key, type: 'button', className: 'sv2-item', onClick: it.onClick }, svgIcon(it.icon), e('span', { className: 'sv2-itx' }, e('b', null, it.title), e('small', null, it.meta)), it.right && e('span', { className: 'sv2-d' }, it.right));
    const group = (label, items) => items.length > 0 && e('div', { className: 'sv2-newsbox', key: label }, e('div', { className: 'sv2-label' }, label), e('div', { className: 'sv2-news' }, items.map(item)));
    return e(React.Fragment, null,
      segBar,
      group(t('Aplikimet e mia','My applications'), mineApps),
      group(t('Shpalljet e mia','My listings'), mineListings),
      myFavs.length > 0 && e('div', { className: 'sv2-label' }, t('Të preferuarat','Favorites')),
      myFavs.length > 0 && e('div', { className: gridClass }, myFavs.map(cell)),
      !mineApps.length && !mineListings.length && !myFavs.length && e('div', { className: 'sv2-empty' }, t('Ende asgjë këtu. Aplikimet, shpalljet dhe të preferuarat e tua do të dalin në këtë faqe.','Nothing here yet. Your applications, listings and favorites will show up on this page.')));
  }
  const searchBar = e('div', { className: 'sv2-searchbar', role: 'search' },
    e('div', { className: 'sv2-search' },
      svgIcon('search', 18),
      e('input', {
        type: 'search',
        ref: searchRef,
        value: query,
        onFocus: () => setSearchOpen(true),
        onChange: ev => setQuery(ev.target.value),
        onKeyDown: ev => {
          if (ev.key === 'Escape' && searchOpen) {
            ev.preventDefault();
            ev.stopPropagation();
            closeSearch();
          }
        },
        placeholder: t('Kërko shërbim…','Search services…'),
        'aria-label': t('Kërko shërbim','Search services'),
        autoComplete: 'off',
        enterKeyHint: 'search'
      }),
      query && e('button', {
        type: 'button',
        onClick: () => {
          setQuery('');
          searchRef.current?.focus();
        },
        'aria-label': t('Pastro kërkimin','Clear search')
      }, '×')),
    searchOpen && e('button', { type: 'button', className: 'sv2-search-close', onClick: closeSearch }, t('Mbyll','Close')));
  const searchResults = e(React.Fragment, null,
    e('div', { className: 'sv2-filters' },
      e('div', { className: 'sv2-chips', role: 'group', 'aria-label': t('Kategoritë','Categories') },
        cats.map(([id, label]) => e('button', {
          key: id,
          type: 'button',
          className: 'sv2-chip',
          'aria-pressed': cat === id,
          onClick: () => setCat(id)
        }, label))),
      viewBtn),
    matches.length
      ? e('div', { className: gridClass }, matches.map(cell))
      : e('div', { className: 'sv2-empty', role: 'status' }, t('Nuk u gjet asnjë shërbim.','No services found.')));
  return e(React.Fragment, null,
    segBar,
    searchBar,
    searchOpen ? searchResults : e(React.Fragment, null,
      rooms && e('button', { type: 'button', className: 'sv2-quick-rooms', onClick: rooms[3] },
        e('span', { className: 'sv2-quick-top' }, quickIcon(rooms[2]),
          e('span', { className: 'sv2-quick-status' }, t('Disponueshmëria','Availability'))),
        e('strong', null, rooms[1]),
        e('small', null, descriptions.freerooms),
        e('span', { className: 'sv2-quick-link' }, t('Shiko sallat','View rooms'),
          e('span', { 'aria-hidden': true }, '→'))),
      e('div', { className: 'sv2-shortcuts' }, shortcuts.map(([id, title, icon, open]) =>
        e('button', { key: id, type: 'button', className: 'sv2-shortcut sv2-shortcut--' + id, onClick: open },
          quickIcon(icon), e('strong', null, title), e('small', null, descriptions[id])))),
      updates,
      e('section', { className: 'sv2-other' },
        e('h2', null, t('Shërbime të tjera','Other services')),
        e('div', { className: 'sv2-news' }, otherTiles.map(([id, title, icon, open]) =>
          e('button', { key: id, type: 'button', className: 'sv2-item', onClick: open },
            quickIcon(icon), e('span', { className: 'sv2-itx' }, e('b', null, title)), chevron))))));
};
/* shared: registration */
function Onboarding({
  onSelect,
  uiLanguage,
  onLanguageChange,
  onCancel
}) {
  const savedIdentity = getStoredStudentIdentity(unitStorage.getItem('u_real_name') || '');
  const hasRegistrationProfile = !getAskStudentNameError(savedIdentity.firstName, savedIdentity.lastName) && ['male', 'female'].includes(unitStorage.getItem('u_gender'));
  const [step, setStep] = useState(hasRegistrationProfile ? 2 : 1);
  const [name, setName] = useState(savedIdentity.firstName || ASK_DEFAULT_STUDENT_NAME.split(' ')[0]);
  const [lastName, setLastName] = useState(savedIdentity.lastName || ASK_DEFAULT_STUDENT_NAME.split(' ').slice(1).join(' '));
  const [nameTouched, setNameTouched] = useState(false);
  const [nameChecking, setNameChecking] = useState(false);
  const [nameCheckError, setNameCheckError] = useState('');
  const nameRequestRef = useRef(0);
  const [role, setRole] = useState(() => unitStorage.getItem('u_role') || 'student');
  const [gender, setGender] = useState(() => unitStorage.getItem('u_gender') || '');
  const [branchId, setBranchId] = useState(null);
  const [selectedYearId, setSelectedYearId] = useState(null);
  const [taughtCourses, setTaughtCourses] = useState([]);
  const [facultyId, setFacultyId] = useState(null);
  const [searchMajor, setSearchMajor] = useState('');
  const [studyLevel, setStudyLevel] = useState('bachelor');

  const handleNameSubmit = async e => {
    e.preventDefault();
    setNameTouched(true);
    if (nameChecking || !['male', 'female'].includes(gender)) return;
    const requestId = ++nameRequestRef.current;
    setNameChecking(true);
    setNameCheckError('');
    const result = await validateAskStudentIdentity(name, lastName);
    if (requestId !== nameRequestRef.current) return;
    setNameChecking(false);
    if (result.ok) setStep(2); else setNameCheckError(result.error);
  };
  const completeOnboarding = async (...args) => {
    if (nameChecking) return;
    const requestId = ++nameRequestRef.current;
    setNameChecking(true);
    try {
      const identity = { firstName: normalizeStudentName(name), lastName: normalizeStudentName(lastName) };
      const result = await validateAskStudentIdentity(identity.firstName, identity.lastName);
      if (requestId !== nameRequestRef.current) return;
      const error = result.ok ? await onSelect(`${identity.firstName} ${identity.lastName}`, ...args.slice(1), identity, facultyId) : result.error;
      if (error) { setNameCheckError(error); setNameTouched(true); setStep(1); }
    } finally { if (requestId === nameRequestRef.current) setNameChecking(false); }
  };
  const handleBranchSelect = bId => {
    const b = BRANCHES.find(x => x.id === bId);
    if (!b || !getBranchFacultyIds(b).includes(facultyId) || b.years.length === 0) {
      alert('Kjo degë është në zhvillim e sipër.');
      return;
    }
    setBranchId(bId);
    setSelectedYearId(null);
    setTaughtCourses([]);
    setStep(3);
  };
  return /*#__PURE__*/React.createElement("div", {
    className: "min-h-[100svh] flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden"
  }, /*#__PURE__*/React.createElement("div", {
    className: "absolute top-4 right-4 z-20"
  }, /*#__PURE__*/React.createElement(LanguageSwitch, {
    language: uiLanguage,
    onChange: onLanguageChange
  })), /*#__PURE__*/React.createElement("div", {
    className: "absolute top-[-30%] left-[-10%] w-[500px] h-[500px] bg-brand-600/10 dark:bg-brand-500/8 rounded-full blur-[120px] pointer-events-none"
  }), /*#__PURE__*/React.createElement("div", {
    className: "absolute bottom-[-20%] right-[-10%] w-[400px] h-[400px] bg-purple-500/8 dark:bg-purple-500/6 rounded-full blur-[100px] pointer-events-none"
  }), /*#__PURE__*/React.createElement("div", {
    className: `relative z-10 w-full text-center space-y-6 anim-fade-up ${step === 2 ? 'max-w-4xl' : 'max-w-lg'}`
  }, onCancel && React.createElement('button', { type: 'button', onClick: onCancel, className: 'block min-h-10 text-xs text-secondary mb-2' }, '← Kthehu te profili'), React.createElement(UnitInstallButton, { variant: 'banner', uiLanguage }), /*#__PURE__*/React.createElement("div", {
    className: "flex justify-center"
  }, /*#__PURE__*/React.createElement("button", {
    onClick: () => {
      setStep(hasRegistrationProfile ? 2 : 1);
      setName(savedIdentity.firstName || ASK_DEFAULT_STUDENT_NAME.split(' ')[0]);
      setLastName(savedIdentity.lastName || ASK_DEFAULT_STUDENT_NAME.split(' ').slice(1).join(' '));
      setNameTouched(false);
      nameRequestRef.current++;
      setNameChecking(false);
      setNameCheckError('');
      setBranchId(null);
      setFacultyId(null);
      setSearchMajor('');
    },
    "aria-label": "Kthehu në fillim të Fakulteti Online",
    className: "unit-brand-mark unit-brand-mark--hero  transition-colors cursor-pointer"
  }, /*#__PURE__*/React.createElement(Logo, {
    size: 36,
    color: "#ffffff"
  }))), /*#__PURE__*/React.createElement("div", {
    className: "space-y-2"
  }, /*#__PURE__*/React.createElement("h1", {
    className: "text-2xl sm:text-4xl font-black text-primary tracking-tight leading-tight"
  }, step === 2 ? (facultyId ? "Zgjidh drejtimin" : "Zgjidh fakultetin") : step === 4 ? "Zgjidh lëndët" : step === 3 ? "Zgjidh vitin" : "Mirë se vjen në ", /*#__PURE__*/React.createElement("span", {
    className: "text-brand-600 dark:text-brand-400"
  }, step === 1 ? "Fakulteti Online" : "")), /*#__PURE__*/React.createElement("p", {
    className: "text-secondary text-xs sm:text-sm leading-relaxed max-w-md mx-auto"
  }, step === 1 ? 'Shkruaj emrin dhe mbiemrin real. Nofkën mund ta shtosh më vonë te Profili.' : step === 2 ? (facultyId ? UNIT_FACULTIES.find(item => item.id === facultyId)?.label : 'Fillimisht zgjidh fakultetin ku studion.') : `${BRANCHES.find(item => item.id === branchId)?.label || ''} · ${UNIT_FACULTIES.find(item => item.id === facultyId)?.shortLabel || ''}`)), step === 1 ? /*#__PURE__*/React.createElement("form", {
    onSubmit: handleNameSubmit,
    className: "space-y-4 max-w-xs mx-auto"
  }, /*#__PURE__*/React.createElement("div", { className: 'grid grid-cols-2 gap-2' }, /*#__PURE__*/React.createElement("input", {
    autoFocus: true,
    type: "text",
    value: name,
    onChange: e => { setName(e.target.value); setNameCheckError(''); nameRequestRef.current++; },
    disabled: nameChecking,
    onBlur: () => setNameTouched(true),
    "aria-invalid": nameTouched && Boolean(nameCheckError || getAskStudentNameError(name, lastName)),
    "aria-describedby": nameTouched && (nameCheckError || getAskStudentNameError(name, lastName)) ? 'student-name-error' : undefined,
    placeholder: "Emri",
    "aria-label": "Emri real",
    required: true,
    maxLength: 80,
    autoComplete: 'given-name',
    className: "w-full card-surface border border-default p-4 rounded-xl text-primary font-semibold text-center focus:outline-none focus:border-brand-500 transition-colors"
  }), React.createElement('input', {
    type: 'text', value: lastName, required: true, maxLength: 80, disabled: nameChecking,
    placeholder: 'Mbiemri', 'aria-label': 'Mbiemri real', autoComplete: 'family-name',
    onChange: event => { setLastName(event.target.value); setNameCheckError(''); nameRequestRef.current++; },
    onBlur: () => setNameTouched(true),
    'aria-invalid': nameTouched && Boolean(getAskStudentNameError(name, lastName)),
    className: 'w-full min-w-0 card-surface border border-default p-4 rounded-xl text-primary font-semibold text-center focus:outline-none focus:border-brand-500 transition-colors'
  })), nameTouched && (nameCheckError || getAskStudentNameError(name, lastName)) && React.createElement('p', {
    id: 'student-name-error', role: 'status', className: 'text-xs text-red-700 dark:text-red-400 text-left'
  }, nameCheckError || getAskStudentNameError(name, lastName)), /*#__PURE__*/React.createElement("div", {
    className: "space-y-1.5 text-left"
  }, /*#__PURE__*/React.createElement("label", {
    className: "text-[10px] font-bold text-secondary uppercase tracking-wider"
  }, "Gjinia"), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-2 gap-2"
  }, ['male', 'female'].map(value => /*#__PURE__*/React.createElement("button", {
    key: value,
    type: "button",
    onClick: () => setGender(value),
    className: `py-2.5 rounded-xl border text-[11px] font-bold transition-all ${gender === value ? 'bg-brand-50 border-brand-500 text-brand-700' : 'input-bg border-default text-secondary hover-surface'}`
  }, value === 'male' ? 'Mashkull' : 'Femër')))), /*#__PURE__*/React.createElement("div", {
    className: "grid grid-cols-3 gap-2"
  }, /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setRole('student'),
    className: `p-4 rounded-xl border flex flex-col items-center gap-2 transition-all ${role === 'student' ? 'bg-brand-50 border-brand-500 text-brand-700' : 'input-bg border-default text-secondary hover-surface'}`
  }, /*#__PURE__*/React.createElement("svg", {
    className: "w-6 h-6",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: "2"
  }, /*#__PURE__*/React.createElement("path", {
    strokeLinecap: "round",
    strokeLinejoin: "round",
    d: "M22 10v6M2 10l10-5 10 5-10 5z"
  }), /*#__PURE__*/React.createElement("path", {
    strokeLinecap: "round",
    strokeLinejoin: "round",
    d: "M6 12v5c3 3 9 3 12 0v-5"
  })), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-bold uppercase tracking-wider"
  }, "Student")), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setRole('instructor'),
    className: `p-4 rounded-xl border flex flex-col items-center gap-2 transition-all ${role === 'instructor' ? 'bg-brand-50 border-brand-500 text-brand-700' : 'input-bg border-default text-secondary hover-surface'}`
  }, /*#__PURE__*/React.createElement("svg", {
    className: "w-6 h-6",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: "2"
  }, /*#__PURE__*/React.createElement("path", {
    strokeLinecap: "round",
    strokeLinejoin: "round",
    d: "M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z"
  })), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-bold uppercase tracking-wider"
  }, "Profesor")), window.FakultetiApprovals?.isAdmin() && /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setRole('admin'),
    className: `p-4 rounded-xl border flex flex-col items-center gap-2 transition-all ${role === 'admin' ? 'bg-brand-50 border-brand-500 text-brand-700' : 'input-bg border-default text-secondary hover-surface'}`
  }, /*#__PURE__*/React.createElement("svg", {
    className: "w-6 h-6",
    fill: "none",
    viewBox: "0 0 24 24",
    stroke: "currentColor",
    strokeWidth: "2"
  }, /*#__PURE__*/React.createElement("path", {
    strokeLinecap: "round",
    strokeLinejoin: "round",
    d: "M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
  })), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-bold uppercase tracking-wider"
  }, "Admin"))), /*#__PURE__*/React.createElement("button", {
    type: "submit",
    disabled: nameChecking || Boolean(getAskStudentNameError(name, lastName)) || !['male', 'female'].includes(gender),
    "aria-busy": nameChecking,
    className: "w-full bg-brand-600 text-white font-bold py-3 rounded-xl hover:bg-brand-500 transition-colors disabled:opacity-50 mt-2 cursor-pointer shadow-sm"
  }, nameChecking ? "Po kontrollohet emri…" : "Vazhdo →")) : step === 2 ? renderFacultyProgramChooser({ facultyId, onFaculty: id => { setFacultyId(id); setStudyLevel('bachelor'); setBranchId(null); setSelectedYearId(null); setTaughtCourses([]); setSearchMajor(''); }, query: searchMajor, onQuery: setSearchMajor, onBranch: handleBranchSelect, studyLevel, onStudyLevel: level => { setStudyLevel(level); setBranchId(null); setSelectedYearId(null); setTaughtCourses([]); setSearchMajor(''); }, busy: nameChecking }) : step === 3 ? /*#__PURE__*/React.createElement("div", {
    className: "space-y-4 max-w-md mx-auto"
  }, /*#__PURE__*/React.createElement("div", {
    className: "space-y-3"
  }, BRANCHES.find(b => b.id === branchId)?.years.map((y, i) => {
    const isFinalYear = y.id === BRANCHES.find(branch => branch.id === branchId)?.years.at(-1)?.id;
    return /*#__PURE__*/React.createElement("button", {
      key: y.id,
      disabled: nameChecking,
      onClick: () => {
        if (nameChecking) return;
        setSelectedYearId(y.id);
        if (role === 'instructor') {
          setStep(4);
        } else {
          completeOnboarding(name, branchId, y.id, role, [], undefined, gender);
        }
      },
      className: `w-full p-4 sm:p-5 rounded-2xl card-surface border border-default hover:border-brand-500 hover:shadow-md transition-all text-left flex items-center justify-between group cursor-pointer`
    }, /*#__PURE__*/React.createElement("div", null, /*#__PURE__*/React.createElement("div", {
      className: "font-black text-primary text-sm sm:text-base group-hover:text-brand-600 transition-colors"
    }, y.label, " — ", y.full), /*#__PURE__*/React.createElement("div", {
      className: "text-secondary text-xs mt-0.5"
    }, y.desc)), /*#__PURE__*/React.createElement("div", {
      className: "flex items-center gap-2"
    }, isFinalYear && /*#__PURE__*/React.createElement("span", {
      className: "text-[10px] font-black px-2 py-0.5 rounded-md bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300"
    }, "Diplomim"), /*#__PURE__*/React.createElement("span", {
      className: "text-brand-600 text-lg group-hover:translate-x-1 transition-colors"
    }, "→")));
  })), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => setStep(2),
    className: "text-xs font-bold text-secondary hover:text-primary transition-colors cursor-pointer"
  }, "← Kthehu te zgjedhja e drejtimit")) : step === 4 ? /*#__PURE__*/React.createElement("div", {
    className: "space-y-4 max-w-md mx-auto"
  }, /*#__PURE__*/React.createElement("div", {
    className: "space-y-2 text-left"
  }, /*#__PURE__*/React.createElement("p", {
    className: "text-xs font-bold text-secondary uppercase tracking-wider"
  }, "Zgjidh lëndët që ligjëron:"), /*#__PURE__*/React.createElement("div", {
    className: "max-h-60 overflow-y-auto no-scrollbar space-y-2 pr-2"
  }, BRANCHES.find(b => b.id === branchId)?.years.find(y => y.id === selectedYearId)?.semesters.flatMap(s => s.courses).map(c => {
    const isSelected = taughtCourses.includes(c.id);
    return /*#__PURE__*/React.createElement("button", {
      key: c.id,
      type: "button",
      onClick: () => {
        setTaughtCourses(prev => isSelected ? prev.filter(id => id !== c.id) : [...prev, c.id]);
      },
      className: `w-full p-3 rounded-xl border text-left text-xs font-bold flex items-center justify-between cursor-pointer transition-all ${isSelected ? 'bg-brand-50 dark:bg-brand-900/30 border-brand-500 text-brand-700 dark:text-brand-300' : 'card-surface border-default text-primary hover-surface'}`
    }, /*#__PURE__*/React.createElement("span", null, c.title), isSelected ? /*#__PURE__*/React.createElement("span", {
      className: "text-brand-600"
    }, "✓") : null);
  }))), /*#__PURE__*/React.createElement("button", {
    type: "button",
    onClick: () => completeOnboarding(name, branchId, selectedYearId, role, taughtCourses, undefined, gender),
    className: "w-full bg-brand-600 text-white font-bold py-3 rounded-xl hover:bg-brand-500 transition-colors cursor-pointer shadow-sm"
  }, "Përfundo konfigurimin →")) : null));
}

/* ──── Toast Notification System ──── */
const ToastContainer = ({
  toasts,
  onDismiss
}) => {
  return /*#__PURE__*/React.createElement("div", {
    className: "fixed bottom-24 sm:bottom-5 left-0 right-0 sm:left-auto sm:right-5 z-[9999] flex flex-col gap-2 pointer-events-none max-w-sm w-full px-4 sm:px-0 mx-auto sm:mx-0"
  }, toasts.map(t => /*#__PURE__*/React.createElement("div", {
    key: t.id,
    className: "pointer-events-auto p-4 rounded-2xl bg-white/95 dark:bg-gray-900/95 text-primary border border-default shadow-xl backdrop-blur-md flex items-center justify-between gap-3 anim-fade-up"
  }, /*#__PURE__*/React.createElement("div", {
    className: "flex items-center gap-2.5"
  }, /*#__PURE__*/React.createElement("span", {
    className: "text-lg"
  }, t.icon || '✨'), /*#__PURE__*/React.createElement("span", {
    className: "text-xs font-semibold"
  }, t.message)), /*#__PURE__*/React.createElement("button", {
    onClick: () => onDismiss(t.id),
    className: "text-tertiary hover:text-primary text-xs font-bold p-1"
  }, "✕"))));
};

/* ──────── MAIN APP HELPERS ──────── */

const getOfficialSemesterInfo = (semId) => {
  const safeId = Number(semId) || 1;
  const isOdd = safeId % 2 !== 0;
  const roman = (typeof ROMAN_SEMESTERS !== 'undefined' && ROMAN_SEMESTERS[safeId - 1]) ? ROMAN_SEMESTERS[safeId - 1] : String(safeId);
  const type = isOdd ? 'dimeror' : 'veror';
  const typeLabel = isOdd ? 'Semestri Dimëror' : 'Semestri Veror';
  const lecturePeriod = isOdd ? '15 Shtator – 15 Janar' : '16 Shkurt – 31 Maj';
  const examPeriod = isOdd ? '16 Janar – 15 Shkurt' : '1 Qershor – 30 Qershor & 1 – 30 Shtator';
  const fullPeriod = isOdd ? '15 Shtator – 15 Shkurt' : '16 Shkurt – 30 Shtator';
  const startDayMonth = isOdd ? '15 Shtator' : '16 Shkurt';
  const endDayMonth = isOdd ? '15 Shkurt' : '30 Shtator';

  const now = new Date();
  const month = now.getMonth() + 1; // 1-12
  const day = now.getDate();
  let isCurrentlyActiveInCalendar = false;
  if (isOdd) {
    isCurrentlyActiveInCalendar = (month >= 10 || month === 1 || (month === 2 && day <= 15));
  } else {
    isCurrentlyActiveInCalendar = ((month === 2 && day >= 16) || (month >= 3 && month <= 9));
  }

  return {
    id: safeId,
    roman,
    label: `Semestri ${roman}`,
    type,
    typeLabel,
    lecturePeriod,
    examPeriod,
    fullPeriod,
    startDayMonth,
    endDayMonth,
    isCurrentlyActiveInCalendar,
    statusBadge: isCurrentlyActiveInCalendar ? 'Aktiv tani' : `Fillon më ${startDayMonth}`,
    statusDesc: isCurrentlyActiveInCalendar 
      ? `Semestër aktiv sipas kalendarit zyrtar (${lecturePeriod}). Ligjëratat dhe ushtrimet janë në zhvillim.`
      : `Ky semestër fillon zyrtarisht më ${startDayMonth}. Lëndët dhe ushtrimet hapen sipas kalendarit akademik.`
  };
};

const HOME_SECTION_OPTIONS = [
  { id: 'intro', sq: 'Prioriteti i ditës', en: 'Daily priority', visible: true },
  { id: 'videos', sq: 'Video mësimore', en: 'Learning videos', visible: true },
  { id: 'schedule', sq: 'Orari', en: 'Schedule', visible: true },
  { id: 'activities', sq: 'Aktivitetet', en: 'Activities', visible: true },
  { id: 'student-services', sq: 'Për ty', en: 'For you', visible: true },
  { id: 'resources', sq: 'Burime shtesë', en: 'Extra resources', visible: true },
  { id: 'exams', sq: 'Provimet', en: 'Exams', visible: false },
  { id: 'arena', sq: 'Arena dhe Duel', en: 'Arena and Duel', visible: false },
  { id: 'progress', sq: 'Progresi', en: 'Progress', visible: false }
];
const orderHomeSections = entries => {
  const ordered = entries.filter(item => item.id !== 'resources' && item.id !== 'student-services');
  const services = entries.find(item => item.id === 'student-services');
  if (services) {
    const tasksIndex = ordered.findIndex(item => item.id === 'activities');
    ordered.splice(tasksIndex < 0 ? ordered.length : tasksIndex + 1, 0, services);
  }
  const resources = entries.find(item => item.id === 'resources');
  if (resources) ordered.push(resources);
  return ordered;
};
const normalizeHomePreferences = value => {
  const seen = new Set();
  const entries = Array.isArray(value) ? value : [];
  const result = entries.filter(item => {
    if (!item || !HOME_SECTION_OPTIONS.some(option => option.id === item.id) || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).map(item => ({ id: item.id, visible: typeof item.visible === 'boolean' ? item.visible : HOME_SECTION_OPTIONS.find(option => option.id === item.id).visible }));
  HOME_SECTION_OPTIONS.filter(option => !seen.has(option.id)).forEach(({ id, visible }) => {
    const item = { id, visible };
    if (id === 'student-services') {
      const activitiesIndex = result.findIndex(entry => entry.id === 'activities');
      result.splice(activitiesIndex >= 0 ? activitiesIndex + 1 : result.length, 0, item);
    } else if (id === 'videos') {
      const scheduleIndex = result.findIndex(entry => entry.id === 'schedule');
      result.splice(scheduleIndex >= 0 ? scheduleIndex : 1, 0, item);
    } else {
      result.push(item);
    }
  });
  return orderHomeSections(result);
};

// Isolated teaching examples. These never write course progress, real review dates or quiz scores.
// Remove only identifiable demo records; personal exams and grades remain local.
function readPersonalExamRecords(key) {
  let saved;
  try { saved = JSON.parse(unitStorage.getItem(key) || '[]'); } catch { return []; }
  if (!Array.isArray(saved)) return [];
  const clean = saved.filter(item => {
    const id = String(item?.id || '');
    if (key === 'u_deadlines') return item?.type !== 'exam' || item?.source === 'manual' || !(/^seed_exam_/.test(id) || /^deadline_col_seed_(1|2|past)$/.test(id));
    if (key === 'u_group_colloquiums_v1') return !/^col_seed_(1|2|past)$/.test(id);
    if (key === 'u_exam_clash_list') return !/^clash-[1-5]$/.test(id);
    return true;
  });
  if (clean.length !== saved.length) { try { unitStorage.setItem(key, JSON.stringify(clean)); } catch {} }
  return clean;
}

const COURSE_LEARNING_EXAMPLE_KEY = 'u_learning_examples_v1';
const COURSE_LEARNING_EXAMPLE_BASE = Date.UTC(2026, 9, 3, 9);
const COURSE_LEARNING_EXAMPLE_METHODS = {
  syllabus: [{ id: 'worked', sq: 'Shembull me hapa', en: 'Worked example' }, { id: 'explain', sq: 'Vetëshpjegimi', en: 'Self-explanation' }],
  flashcards: [{ id: 'active', sq: 'Rikujtimi aktiv', en: 'Active recall' }, { id: 'spaced', sq: 'Përsëritja në kohë', en: 'Spaced review' }, { id: 'relearn', sq: 'Rimësimi', en: 'Relearning' }],
  quiz: [{ id: 'correction', sq: 'Përgjigjja korrigjuese', en: 'Corrective feedback' }, { id: 'mixed', sq: 'Pyetje të përziera', en: 'Mixed questions' }]
};
const createCourseLearningExamples = () => ({
  active: { draft: '', revealed: false, judgement: '' },
  spaced: { now: COURSE_LEARNING_EXAMPLE_BASE, review: null, revealed: false, dueOnly: false },
  relearn: { session: 1, revealed: false, history: [] },
  correction: { first: null, selected: null, attempts: [] },
  mixed: { mode: 'mixed', index: 0, answers: [] },
  worked: { practice: false, change: '', kind: '' },
  explain: { draft: '', latest: '', previous: '', reference: false }
});
const normalizeCourseLearningExamples = value => {
  const result = createCourseLearningExamples();
  const object = item => item && typeof item === 'object' && !Array.isArray(item);
  const text = item => typeof item === 'string' ? item.slice(0, 1000) : '';
  if (!object(value)) return result;
  if (object(value.active)) result.active = { draft: text(value.active.draft), revealed: value.active.revealed === true, judgement: ['remembered', 'unsure'].includes(value.active.judgement) ? value.active.judgement : '' };
  if (object(value.spaced)) {
    const review = normalizeFlashcardReviews({ version: 1, courses: { example: { card: value.spaced.review } } }).courses.example?.card || null;
    result.spaced = { now: Number.isSafeInteger(value.spaced.now) && value.spaced.now >= COURSE_LEARNING_EXAMPLE_BASE && value.spaced.now <= COURSE_LEARNING_EXAMPLE_BASE + 3650 * FC_REVIEW_DAY_MS ? value.spaced.now : COURSE_LEARNING_EXAMPLE_BASE, review, revealed: value.spaced.revealed === true, dueOnly: value.spaced.dueOnly === true };
    if (review) result.spaced.review = { ...review, history: review.history.slice(-50) };
  }
  if (object(value.relearn)) {
    const session = Number.isInteger(value.relearn.session) ? Math.max(1, Math.min(50, value.relearn.session)) : 1;
    const seen = new Set();
    const history = (Array.isArray(value.relearn.history) ? value.relearn.history : []).filter(item => {
      if (!object(item) || !Number.isInteger(item.session) || item.session < 1 || item.session > session || typeof item.right !== 'boolean' || seen.has(item.session)) return false;
      seen.add(item.session); return true;
    }).slice(-50).map(item => ({ session: item.session, right: item.right })).sort((a, b) => a.session - b.session);
    result.relearn = { session, history, revealed: value.relearn.revealed === true };
  }
  if (object(value.correction)) result.correction = { first: typeof value.correction.first === 'boolean' ? value.correction.first : null, selected: Number.isInteger(value.correction.selected) && value.correction.selected >= 0 && value.correction.selected <= 2 ? value.correction.selected : null, attempts: (Array.isArray(value.correction.attempts) ? value.correction.attempts : []).filter(item => typeof item === 'boolean').slice(-50) };
  if (object(value.mixed)) {
    const mode = value.mixed.mode === 'single' ? 'single' : 'mixed';
    const length = mode === 'single' ? 1 : 3;
    const answers = (Array.isArray(value.mixed.answers) ? value.mixed.answers : []).slice(0, length).filter(item => Number.isInteger(item) && item >= 0 && item <= 2);
    result.mixed = { mode, index: Number.isInteger(value.mixed.index) ? Math.max(0, Math.min(length, answers.length, value.mixed.index)) : 0, answers };
  }
  if (object(value.worked)) result.worked = { practice: value.worked.practice === true, change: ['added', 'removed'].includes(value.worked.change) ? value.worked.change : '', kind: ['positive', 'negative', 'punishment'].includes(value.worked.kind) ? value.worked.kind : '' };
  if (object(value.explain)) result.explain = { draft: text(value.explain.draft), latest: text(value.explain.latest), previous: text(value.explain.previous), reference: value.explain.reference === true };
  return result;
};
const readCourseLearningExampleStore = () => {
  let value;
  try { value = JSON.parse(unitStorage.getItem(COURSE_LEARNING_EXAMPLE_KEY) || 'null'); } catch { return { version: 1, courses: {} }; }
  if (!value || value.version !== 1 || !value.courses || typeof value.courses !== 'object' || Array.isArray(value.courses)) return { version: 1, courses: {} };
  return { version: 1, courses: Object.fromEntries(Object.entries(value.courses).filter(([id]) => id.length <= 200 && !['__proto__', 'prototype', 'constructor'].includes(id)).map(([id, example]) => [id, normalizeCourseLearningExamples(example)])) };
};
function CourseLearningExamples({ courseId, section, language }) {
  const h = React.createElement;
  const t = (sq, en) => language === 'en' ? en : sq;
  const methods = COURSE_LEARNING_EXAMPLE_METHODS[section] || [];
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(methods[0]?.id || 'active');
  const [samples, setSamples] = useState(() => readCourseLearningExampleStore().courses[courseId] || createCourseLearningExamples());
  const [notice, setNotice] = useState(null);
  const [saveError, setSaveError] = useState(false);
  const groupRef = useRef(null);
  const disclosureRef = useRef(null);
  const focusAfterRender = useRef(null);
  const method = methods.some(item => item.id === selected) ? selected : methods[0]?.id;
  const panelId = `learning-method-examples-${courseId}`;
  useEffect(() => { setOpen(false); setSelected(COURSE_LEARNING_EXAMPLE_METHODS[section]?.[0]?.id || 'active'); setNotice(null); }, [section]);
  useEffect(() => {
    if (!focusAfterRender.current) return;
    groupRef.current?.querySelector(`[data-example-focus="${focusAfterRender.current}"]`)?.focus({ preventScroll: true });
    focusAfterRender.current = null;
  }, [samples, selected]);
  const update = (id, patch, feedback = null, focus = null) => {
    const next = normalizeCourseLearningExamples({ ...samples, [id]: { ...samples[id], ...patch } });
    setSamples(next);
    setNotice(feedback);
    focusAfterRender.current = focus;
    try {
      const store = readCourseLearningExampleStore();
      unitStorage.setItem(COURSE_LEARNING_EXAMPLE_KEY, JSON.stringify({ version: 1, courses: { ...store.courses, [courseId]: next } }));
      setSaveError(false);
      return true;
    } catch { setSaveError(true); return false; }
  };
  const draft = (id, value) => { setSamples(previous => ({ ...previous, [id]: { ...previous[id], draft: value.slice(0, 1000) } })); setNotice(null); };
  const btn = (label, onClick, options = {}) => h('button', {
    key: options.key, type: 'button', onClick, disabled: options.disabled,
    'aria-pressed': options.pressed, 'data-example-focus': options.focus,
    className: `min-h-11 min-w-0 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${options.primary ? 'bg-brand-600 border-brand-600 text-white hover:bg-brand-500' : options.pressed ? 'active-surface border-default text-brand-700 dark:text-brand-300' : 'input-bg border-default text-secondary hover:text-primary hover-surface'}`
  }, label);
  const row = (...children) => h('div', { className: 'flex flex-wrap items-center gap-2' }, ...children);
  const question = text => h('p', { className: 'text-sm font-bold leading-relaxed text-primary' }, text);
  const answer = text => h('div', { className: 'p-3 rounded-xl input-bg border border-default text-xs text-secondary leading-relaxed' }, text);
  const note = text => h('p', { className: 'text-xs text-secondary leading-relaxed' }, text);
  const field = (id, label, control) => h('div', { className: 'space-y-2' }, h('label', { htmlFor: `${panelId}-${id}`, className: 'block text-xs font-semibold text-secondary' }, label), control);
  const inputClass = 'block w-full min-w-0 p-3 rounded-xl input-bg border border-default text-sm text-primary leading-relaxed focus:border-brand-500 focus:outline-none';
  const writeField = (id, label) => field(id, label, h('textarea', { id: `${panelId}-${id}`, rows: 3, maxLength: 1000, value: samples[id].draft, onChange: event => draft(id, event.target.value), className: inputClass, placeholder: t('Shkruaj me fjalët e tua…', 'Write in your own words…') }));
  const time = timestamp => {
    const dayNumber = Math.floor((timestamp - COURSE_LEARNING_EXAMPLE_BASE) / FC_REVIEW_DAY_MS) + 1;
    const date = new Date(timestamp);
    return `${t('Dita', 'Day')} ${dayNumber} · ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
  };
  const negativeAnswer = t('Përforcimi negativ heq një stimul dhe shton sjelljen; ndëshkimi e ul sjelljen.', 'Negative reinforcement removes a stimulus and increases a behaviour; punishment decreases it.');
  const seatbelt = t('Zëri ndalet kur lidhet rripi; lidhja e rripit shtohet. Çfarë është kjo?', 'The sound stops when the seat belt is fastened; fastening becomes more frequent. What is this?');
  const options = (labels, selectedAnswer, onSelect) => h('div', { className: 'grid gap-2' }, labels.map((label, index) => btn(`${String.fromCharCode(65 + index)} · ${label}`, () => onSelect(index), { key: index, disabled: selectedAnswer !== null, pressed: selectedAnswer === index, focus: index === 0 ? `${method}-first` : undefined })));
  let body = null;
  if (method === 'active') {
    const item = samples.active;
    body = h('div', { className: 'space-y-3' },
      question(t('Çfarë dallon përforcimin negativ nga ndëshkimi?', 'How does negative reinforcement differ from punishment?')),
      !item.revealed && writeField('active', t('Thuaje me zë ose shkruaje (opsionale)', 'Say it aloud or write it (optional)')),
      !item.revealed && btn(t('Zbulo përgjigjen e shembullit', 'Reveal the example answer'), () => update('active', { revealed: true }, null, 'active-remembered'), { primary: true }),
      item.revealed && answer(negativeAnswer),
      item.revealed && item.draft.trim() && h('div', { className: 'space-y-1' }, note(t('Përgjigjja jote:', 'Your answer:')), nativeCreateElement('p', { className: 'text-xs text-primary whitespace-pre-wrap break-words', translate: 'no' }, item.draft)),
      item.revealed && row(btn(t('E kujtova', 'I remembered'), () => update('active', { judgement: 'remembered' }), { focus: 'active-remembered', pressed: item.judgement === 'remembered' }), btn(t('Duhet ta përsëris', 'I need to review'), () => update('active', { judgement: 'unsure' }), { pressed: item.judgement === 'unsure' })),
      note(t('Krahasoje vetë. Përgjigjja jote nuk vlerësohet automatikisht.', 'Compare it yourself. Your answer is not graded automatically.')));
  }
  if (method === 'spaced') {
    const item = samples.spaced;
    const due = Boolean(item.review && item.review.dueAt <= item.now);
    const rate = rating => {
      const review = scheduleFlashcardReview(item.review, rating, item.now);
      update('spaced', { review, revealed: false }, null, item.dueOnly ? 'spaced-due' : 'spaced-reveal');
    };
    body = h('div', { className: 'space-y-3' },
      row(btn(t('Të gjitha (1)', 'All (1)'), () => update('spaced', { dueOnly: false, revealed: false }), { pressed: !item.dueOnly }), btn(t(`Për sot (${due ? 1 : 0})`, `Due now (${due ? 1 : 0})`), () => update('spaced', { dueOnly: true, revealed: false }), { pressed: item.dueOnly, focus: 'spaced-due' })),
      note(t(`Ora aktuale: ${time(item.now)}`, `Current time: ${time(item.now)}`)),
      (!item.dueOnly || due) && question(t('Në një sinapsë kimike, ku lirohen neurotransmetuesit?', 'In a chemical synapse, where are neurotransmitters released?')),
      (!item.dueOnly || due) && !item.revealed && btn(t('Zbulo përgjigjen e shembullit', 'Reveal the example answer'), () => update('spaced', { revealed: true }, null, 'spaced-hard'), { primary: true, focus: 'spaced-reveal' }),
      (!item.dueOnly || due) && item.revealed && answer(t('Në hapësirën sinaptike; pastaj lidhen me receptorët përkatës.', 'Into the synaptic cleft; they then bind to matching receptors.')),
      (!item.dueOnly || due) && item.revealed && h('div', { className: 'grid grid-cols-3 gap-2' }, ...[['hard', 'Vështirë', 'Hard'], ['medium', 'Mesatare', 'Medium'], ['easy', 'E lehtë', 'Easy']].map(([rating, sq, en]) => btn(t(sq, en), () => rate(rating), { key: rating, focus: rating === 'hard' ? 'spaced-hard' : undefined }))),
      item.dueOnly && !due && answer(t('Nuk ka kartela të këtij shembulli për përsëritje tani.', 'This example has no cards due right now.')),
      h('p', { className: 'text-xs font-semibold text-brand-700 dark:text-brand-300', role: 'status', 'aria-live': 'polite' }, !item.review ? t('Vlerëso kartelën për të caktuar rikthimin.', 'Rate the card to schedule its return.') : due ? t('Koha e rikthimit erdhi; kartela është te “Për sot”.', 'The review time has arrived; the card is under “Due now”.') : t(`Rikthimi: ${time(item.review.dueAt)}`, `Review: ${time(item.review.dueAt)}`)),
      btn(t('Kalo te rikthimi · simulim', 'Jump to review time · simulation'), () => update('spaced', { now: item.review.dueAt, revealed: false }, null, 'spaced-reveal'), { disabled: !item.review || due }),
      note(t('Fillimisht: Vështirë 10 min, Mesatare 1 ditë, E lehtë 3 ditë. Intervalet përshtaten; janë orientuese, jo rregull universal.', 'Initially: Hard 10 min, Medium 1 day, Easy 3 days. Intervals adapt; these are suggested defaults, not a universal rule.')));
  }
  if (method === 'relearn') {
    const item = samples.relearn;
    const current = item.history.find(attempt => attempt.session === item.session);
    let streak = 0;
    item.history.forEach(attempt => { streak = attempt.right ? streak + 1 : 0; });
    const judge = right => { if (!current) update('relearn', { history: [...item.history, { session: item.session, right }] }, null, 'relearn-next'); };
    body = h('div', { className: 'space-y-3' },
      note(t(`Seanca ${item.session} · ${time(COURSE_LEARNING_EXAMPLE_BASE + (item.session - 1) * 3 * FC_REVIEW_DAY_MS)}`, `Session ${item.session} · ${time(COURSE_LEARNING_EXAMPLE_BASE + (item.session - 1) * 3 * FC_REVIEW_DAY_MS)}`)),
      question(t('Çfarë është kujtesa episodike?', 'What is episodic memory?')),
      !item.revealed && btn(t('Zbulo përgjigjen e shembullit', 'Reveal the example answer'), () => update('relearn', { revealed: true }, null, 'relearn-right'), { primary: true, focus: 'relearn-reveal' }),
      item.revealed && answer(t('Kujtimi i ngjarjeve të përjetuara personalisht, në një kohë e vend të caktuar.', 'Memory of personally experienced events at a particular time and place.')),
      item.revealed && row(btn(t('E kujtova saktë', 'I recalled it correctly'), () => judge(true), { disabled: Boolean(current), focus: 'relearn-right' }), btn(t('Nuk e kujtova', 'I did not recall it'), () => judge(false), { disabled: Boolean(current) })),
      h('p', { className: 'text-xs font-semibold text-brand-700 dark:text-brand-300', role: 'status', 'aria-live': 'polite' }, streak >= 3 ? t('E qëndrueshme · prag prove', 'Stable · example threshold') : t(`${streak}/3 seanca të sakta radhazi`, `${streak}/3 consecutive successful sessions`)),
      btn(t('Seanca e radhës · simulim', 'Next session · simulation'), () => update('relearn', { session: item.session + 1, revealed: false }, null, 'relearn-reveal'), { disabled: !current || item.session >= 50, focus: 'relearn-next' }),
      item.history.length > 0 && h('ul', { className: 'space-y-1 text-xs text-secondary', 'aria-label': t('Historia e shembullit', 'Example history') }, item.history.map(attempt => h('li', { key: attempt.session }, t(`Seanca ${attempt.session}: ${attempt.right ? '✓ e kujtova' : '↺ nuk e kujtova'}`, `Session ${attempt.session}: ${attempt.right ? '✓ recalled' : '↺ not recalled'}`)))),
      note(t('Prag prove: 3 seanca të sakta në ditë të ndara. Një gabim e rikthen për përsëritje pa fshirë historinë. Vlerësimin e bën vetë.', 'Example threshold: 3 successful sessions on separate days. A mistake returns it to review without deleting history. You judge recall yourself.')));
  }
  if (method === 'correction') {
    const item = samples.correction;
    body = h('div', { className: 'space-y-3' }, question(seatbelt),
      options([t('Përforcim pozitiv', 'Positive reinforcement'), t('Përforcim negativ', 'Negative reinforcement'), t('Ndëshkim pozitiv', 'Positive punishment')], item.selected, index => update('correction', { selected: index, first: item.first === null ? index === 1 : item.first, attempts: [...item.attempts, index === 1].slice(-50) }, null, index === 1 ? 'method-correction' : 'correction-retry')),
      item.selected !== null && answer(t('Përgjigjja: përforcim negativ. Hiqet zëri dhe sjellja shtohet.', 'Answer: negative reinforcement. The sound is removed and the behaviour increases.')),
      h('p', { className: 'text-xs text-secondary', role: 'status', 'aria-live': 'polite' }, item.first === null ? t('Përpjekja e parë nuk është regjistruar ende.', 'The first attempt has not been recorded yet.') : t(`Përpjekja e parë: ${item.first ? 'e saktë' : 'e pasaktë'} · ${item.attempts.length} prova të ruajtura.`, `First attempt: ${item.first ? 'correct' : 'incorrect'} · ${item.attempts.length} saved attempts.`)),
      item.selected !== null && item.selected !== 1 && btn(t('Riprovoje pa përgjigjen', 'Retry without the answer'), () => update('correction', { selected: null }, null, 'correction-first'), { focus: 'correction-retry' }),
      item.selected === 1 && note(t('E saktë. Rezultati i përpjekjes së parë mbeti i pandryshuar.', 'Correct. The first-attempt result has not changed.')));
  }
  if (method === 'mixed') {
    const item = samples.mixed;
    const questions = [
      { topic: t('Sistemi nervor', 'Nervous system'), q: t('Cila pjesë e neuronit merr zakonisht sinjale nga neurone të tjera?', 'Which part of a neuron usually receives signals from other neurons?'), opts: [t('Dendritet', 'Dendrites'), t('Aksoni', 'Axon'), t('Mielina', 'Myelin')], correct: 0 },
      { topic: t('Kujtesa', 'Memory'), q: t('Cili rast është kujtesë episodike?', 'Which example is episodic memory?'), opts: [t('Njohja e një përkufizimi', 'Knowing a definition'), t('Kujtimi i ditëlindjes sate', 'Remembering your birthday'), t('Aftësia për të ngarë biçikletën', 'The ability to ride a bicycle')], correct: 1 },
      { topic: t('Të nxënit', 'Learning'), q: t('Shtimi i një shpërblimi e shton sjelljen. Çfarë është kjo?', 'Adding a reward increases a behaviour. What is this?'), opts: [t('Ndëshkim negativ', 'Negative punishment'), t('Përforcim negativ', 'Negative reinforcement'), t('Përforcim pozitiv', 'Positive reinforcement')], correct: 2 }
    ];
    const queue = item.mode === 'single' ? [questions[2]] : questions;
    const finished = item.index >= queue.length;
    const q = queue[Math.min(item.index, queue.length - 1)];
    const chosen = Number.isInteger(item.answers[item.index]) ? item.answers[item.index] : null;
    const score = item.answers.reduce((total, value, index) => total + Number(value === queue[index]?.correct), 0);
    const mode = next => { if (next !== item.mode) update('mixed', { mode: next, index: 0, answers: [] }); };
    body = h('div', { className: 'space-y-3' },
      row(btn(t('Një temë', 'One topic'), () => mode('single'), { pressed: item.mode === 'single' }), btn(t('Tema të përziera', 'Mixed topics'), () => mode('mixed'), { pressed: item.mode === 'mixed' })),
      note(item.mode === 'single' ? t('Vetëm: Të nxënit', 'Only: Learning') : t('3 tema: Sistemi nervor · Kujtesa · Të nxënit', '3 topics: Nervous system · Memory · Learning')),
      question(finished ? t(`${score}/${queue.length} përgjigje të sakta në provë.`, `${score}/${queue.length} correct answers in the example.`) : t(`Pyetja ${item.index + 1}/${queue.length}: ${q.q}`, `Question ${item.index + 1}/${queue.length}: ${q.q}`)),
      !finished && options(q.opts, chosen, index => update('mixed', { answers: [...item.answers.slice(0, item.index), index] }, null, 'mixed-next')),
      !finished && chosen !== null && h('p', { className: 'text-xs text-secondary', role: 'status', 'aria-live': 'polite' }, chosen === q.correct ? t(`Saktë · ${q.topic}`, `Correct · ${q.topic}`) : t(`Përgjigjja: ${q.opts[q.correct]} · ${q.topic}`, `Answer: ${q.opts[q.correct]} · ${q.topic}`)),
      !finished && btn(t(item.index === queue.length - 1 ? 'Përfundo shembullin' : 'Pyetja e radhës', item.index === queue.length - 1 ? 'Finish example' : 'Next question'), () => update('mixed', { index: item.index + 1 }, null, item.index === queue.length - 1 ? 'method-mixed' : 'mixed-first'), { primary: true, disabled: chosen === null, focus: 'mixed-next' }));
  }
  if (method === 'worked') {
    const item = samples.worked;
    const choose = (id, label, entries) => field(id, label, h('select', { id: `${panelId}-${id}`, className: inputClass, value: item[id], onChange: event => update('worked', { [id]: event.target.value }), 'data-example-focus': id === 'change' ? 'worked-change' : undefined }, h('option', { value: '' }, t('Zgjidh…', 'Choose…')), entries.map(([value, sq, en]) => h('option', { key: value, value }, t(sq, en)))));
    body = h('div', { className: 'space-y-3' }, question(t('Lidhet rripi, ndalet zëri bezdisës dhe rripi lidhet më shpesh.', 'The belt is fastened, the unpleasant sound stops, and fastening becomes more frequent.')),
      !item.practice && h('ol', { className: 'list-decimal pl-5 space-y-2 text-xs text-secondary' }, h('li', null, t('Sjellja: lidhja e rripit.', 'Behaviour: fastening the belt.')), h('li', null, t('Pasoja: hiqet zëri.', 'Consequence: the sound is removed.')), h('li', null, t('Sjellja shtohet → përforcim negativ.', 'The behaviour increases → negative reinforcement.'))),
      !item.practice && btn(t('Tani plotëso vetë', 'Now complete the steps'), () => update('worked', { practice: true }, null, 'worked-change'), { primary: true, focus: 'worked-start' }),
      item.practice && answer(t('Hapi i dhënë: sjellja është lidhja e rripit.', 'Given step: the behaviour is fastening the belt.')),
      item.practice && choose('change', t('Çfarë ndodh me stimulin?', 'What happens to the stimulus?'), [['added', 'Shtohet', 'It is added'], ['removed', 'Hiqet', 'It is removed']]),
      item.practice && choose('kind', t('Si klasifikohet pasoja?', 'How is the consequence classified?'), [['positive', 'Përforcim pozitiv', 'Positive reinforcement'], ['negative', 'Përforcim negativ', 'Negative reinforcement'], ['punishment', 'Ndëshkim', 'Punishment']]),
      item.practice && row(btn(t('Kontrollo hapat', 'Check the steps'), () => {
        const missing = !item.change || !item.kind;
        const right = item.change === 'removed' && item.kind === 'negative';
        setNotice(missing ? { sq: 'Plotëso të dy hapat.', en: 'Complete both steps.', error: true } : right ? { sq: 'Të dy hapat janë të saktë.', en: 'Both steps are correct.' } : { sq: 'Kontrollo heqjen e stimulit dhe shtimin e sjelljes.', en: 'Check removal of the stimulus and increase in behaviour.', error: true });
      }, { primary: true }), btn(t('Shiko zgjidhjen', 'View the solution'), () => update('worked', { practice: false }, null, 'worked-start'))));
  }
  if (method === 'explain') {
    const item = samples.explain;
    body = h('div', { className: 'space-y-3' }, question(t('Pse rasti i rripit është përforcim negativ dhe jo ndëshkim?', 'Why is the seat-belt example negative reinforcement rather than punishment?')),
      writeField('explain', t('Shpjego me fjalët e tua', 'Explain in your own words')),
      row(btn(t('Ruaj shpjegimin e shembullit', 'Save the example explanation'), () => {
        const text = item.draft.trim();
        if (!text) { setNotice({ sq: 'Shkruaj shpjegimin para se ta ruash.', en: 'Write an explanation before saving.', error: true }); return; }
        if (text === item.latest) { setNotice({ sq: 'Ky shpjegim është ruajtur tashmë.', en: 'This explanation is already saved.' }); return; }
        update('explain', { latest: text, previous: item.latest }, { sq: 'Shpjegimi u ruajt te ky shembull, jo te shënimet ose progresi real.', en: 'The explanation was saved in this example, not in your real notes or progress.' });
      }, { primary: true }), btn(item.reference ? t('Fshih pikën kyçe', 'Hide the key point') : t('Shiko pikën kyçe', 'View the key point'), () => update('explain', { reference: !item.reference }), { pressed: item.reference })),
      item.reference && answer(t('“Negativ” do të thotë heqje; përforcimi shton sjelljen.', '“Negative” means removal; reinforcement increases behaviour.')),
      item.previous && h('div', { className: 'space-y-1' }, note(t('Shpjegimi i mëparshëm:', 'Previous explanation:')), nativeCreateElement('p', { className: 'text-xs text-primary whitespace-pre-wrap break-words', translate: 'no' }, item.previous)),
      item.latest && h('div', { className: 'space-y-1' }, note(t('Shpjegimi i fundit:', 'Latest explanation:')), nativeCreateElement('p', { className: 'text-xs text-primary whitespace-pre-wrap break-words', translate: 'no' }, item.latest)),
      note(t('Krahasimin e bën vetë; teksti yt nuk vlerësohet nga AI.', 'Compare the versions yourself; AI does not grade your text.')));
  }
  const sourceLinks = method === 'spaced' ? [['Sinapsat / Synapses', '3-2-cells-of-the-nervous-system']] : method === 'relearn' ? [['Kujtesa / Memory', '8-1-how-memory-functions']] : method === 'mixed' ? [['Të nxënit / Learning', '6-3-operant-conditioning'], ['Kujtesa / Memory', '8-1-how-memory-functions'], ['Sistemi nervor / Nervous system', '3-2-cells-of-the-nervous-system']] : [['Të nxënit / Learning', '6-3-operant-conditioning']];
  const restart = () => {
    update(method, createCourseLearningExamples()[method], { sq: 'Shembulli rifilloi. Progresi real nuk ndryshoi.', en: 'Example restarted. Real progress has not changed.' });
    disclosureRef.current?.focus({ preventScroll: true });
  };
  return h('section', { className: 'max-w-3xl mx-auto w-full min-w-0', 'data-course-learning-examples': section },
    h('button', { ref: disclosureRef, type: 'button', onClick: () => setOpen(!open), 'aria-expanded': open, 'aria-controls': panelId, className: 'w-full min-h-11 py-2 px-1 flex items-center justify-between gap-3 text-left text-xs font-bold text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500' },
      h('span', { className: 'flex items-center gap-2 min-w-0' }, h(TaskIcons.Brain, { className: 'w-4 h-4 shrink-0', 'aria-hidden': true }), t('Shembuj të metodave', 'Learning-method examples')),
      h('span', { className: 'shrink-0 text-xs font-semibold' }, `${methods.length} · ${open ? '−' : '+'}`)),
    h('div', { id: panelId, ref: groupRef, hidden: !open, className: 'p-3 sm:p-4 rounded-2xl card-surface border border-default space-y-4' },
      note(t('Shembuj prove nga psikologjia. Nuk shtohen në materialin e lëndës, progres, pikë ose rezultate reale.', 'Psychology teaching examples. They do not add to course material, progress, points or real results.')),
      h('div', { className: 'flex flex-wrap gap-2', role: 'group', 'aria-label': t('Zgjidh metodën e shembullit', 'Choose an example method') }, methods.map(item => btn(t(item.sq, item.en), () => { setSelected(item.id); setNotice(null); }, { key: item.id, pressed: method === item.id, focus: `method-${item.id}` }))),
      body,
      notice && h('p', { role: notice.error ? 'alert' : 'status', 'aria-live': notice.error ? 'assertive' : 'polite', className: `text-xs leading-relaxed ${notice.error ? 'text-rose-700 dark:text-rose-300' : 'text-brand-700 dark:text-brand-300'}` }, t(notice.sq, notice.en)),
      saveError && h('p', { role: 'alert', className: 'text-xs text-rose-700 dark:text-rose-300' }, t('Shembulli punon, por të dhënat nuk u ruajtën për rifreskimin. Kontrollo hapësirën ose lejen e ruajtjes.', 'The example works, but its data was not saved for reload. Check storage space or permission.')),
      h('div', { className: 'pt-2 border-t border-default space-y-2' },
        row(...sourceLinks.map(([label, slug]) => h('a', { key: slug, href: `https://openstax.org/books/psychology-2e/pages/${slug}`, target: '_blank', rel: 'noopener noreferrer', className: 'text-xs text-secondary underline underline-offset-2 hover:text-primary' }, `OpenStax · ${label.split(' / ')[language === 'en' ? 1 : 0]}`))),
        method !== 'explain' && btn(t('Rifillo këtë shembull', 'Restart this example'), restart))));
}


function DailyRoutineInlineTitle({ routine, onSave, language, isDone }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(routine.title || '');
  const inputRef = useRef(null);
  const titleRef = useRef(null);
  const restoreTitleFocusRef = useRef(false);
  const gestureRef = useRef({ timer: null, pointer: null, lastTap: null, type: 'mouse' });
  const editingRef = useRef(false);
  const clearHold = () => {
    clearTimeout(gestureRef.current.timer);
    gestureRef.current.timer = null;
  };
  useEffect(() => () => clearHold(), []);
  useEffect(() => {
    if (!editing) setDraft(routine.title || '');
  }, [routine.title, editing]);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    } else if (restoreTitleFocusRef.current) {
      restoreTitleFocusRef.current = false;
      titleRef.current?.focus({ preventScroll: true });
    }
  }, [editing]);
  const begin = () => {
    clearHold();
    gestureRef.current.pointer = null;
    gestureRef.current.lastTap = null;
    editingRef.current = true;
    setDraft(routine.title || '');
    setEditing(true);
  };
  const finish = (save, returnFocus = false) => {
    if (!editingRef.current) return;
    editingRef.current = false;
    const title = draft.trim();
    if (save && title && title !== routine.title) onSave(routine.id, title);
    restoreTitleFocusRef.current = returnFocus;
    setEditing(false);
  };
  const cancelGesture = () => {
    clearHold();
    gestureRef.current.pointer = null;
    gestureRef.current.lastTap = null;
  };
  const t = (sq, en) => language === 'en' ? en : sq;
  return nativeCreateElement('span', {
    'data-routine-inline-title': true,
    className: editing ? 'block w-full min-w-0' : 'min-w-0 max-w-full',
    onClick: event => event.stopPropagation(),
    onPointerUp: () => {
      if (editingRef.current) inputRef.current?.focus({ preventScroll: true });
    }
  }, editing ? nativeCreateElement('input', {
    ref: inputRef,
    type: 'text',
    value: draft,
    maxLength: 500,
    'aria-label': t('Emri i aktivitetit', 'Activity title'),
    title: t('Enter për të ruajtur · Escape për të anuluar', 'Enter to save · Escape to cancel'),
    onChange: event => setDraft(event.target.value),
    onBlur: () => finish(true),
    onKeyDown: event => {
      event.stopPropagation();
      if (event.nativeEvent?.isComposing) return;
      if (event.key === 'Enter' || event.key === 'Escape') {
        event.preventDefault();
        finish(event.key === 'Enter', true);
      }
    },
    className: 'today-task-title w-full min-w-0 text-xs sm:text-sm font-bold leading-snug text-primary input-bg rounded-md border border-brand-500 px-1.5 py-0.5 focus:outline-none focus:ring-2 focus:ring-brand-500/20'
  }) : nativeCreateElement('button', {
    ref: titleRef,
    type: 'button',
    title: t('Kliko për të ndryshuar emrin. Në telefon: dy prekje ose mbaje të shtypur.', 'Click to rename. On touch: tap twice or press and hold.'),
    onClick: event => {
      event.stopPropagation();
      event.preventDefault();
      if (event.detail === 0 || gestureRef.current.type === 'mouse') begin();
    },
    onPointerDown: event => {
      gestureRef.current.type = event.pointerType || 'mouse';
      if (gestureRef.current.type === 'mouse' || event.isPrimary === false) return;
      clearHold();
      gestureRef.current.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      gestureRef.current.timer = setTimeout(begin, 550);
    },
    onPointerMove: event => {
      const pointer = gestureRef.current.pointer;
      if (pointer && (Math.abs(event.clientX - pointer.x) > 12 || Math.abs(event.clientY - pointer.y) > 12)) cancelGesture();
    },
    onPointerUp: event => {
      const gesture = gestureRef.current;
      const pointer = gesture.pointer;
      clearHold();
      gesture.pointer = null;
      if (!pointer || pointer.id !== event.pointerId) return;
      const now = Date.now();
      const last = gesture.lastTap;
      if (last && now - last.at <= 350 && Math.abs(pointer.x - last.x) <= 24 && Math.abs(pointer.y - last.y) <= 24) begin();
      else gesture.lastTap = { at: now, x: pointer.x, y: pointer.y };
    },
    onPointerCancel: cancelGesture,
    onPointerLeave: clearHold,
    onContextMenu: event => {
      if (gestureRef.current.type !== 'mouse') event.preventDefault();
    },
    className: `today-task-title max-w-full break-words text-left text-xs sm:text-sm font-bold transition-colors leading-snug hover:text-brand-600 dark:hover:text-brand-400 cursor-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/30 rounded-sm ${isDone ? 'line-through text-secondary opacity-60' : 'text-primary'}`,
    style: { touchAction: 'manipulation', WebkitTouchCallout: 'none' }
  }, routine.title));
}


/* ──────── LUAJTËSI I VIDEOVE (kontrollet poshtë videos, jo mbi të) ──────── */
/* ── Mësimi hap pas hapi: ndan kapitullin në hapa të shkurtër + një pyetje e shpejtë ── */
const UNIT_LESSON_STOPWORDS = new Set(['është', 'janë', 'kanë', 'dhe', 'ose', 'për', 'nga', 'një', 'këtë', 'kjo', 'këto', 'ato', 'atë', 'tyre', 'cila', 'cili', 'cilat', 'cilët', 'çfarë', 'kush', 'sipas', 'mund', 'duke', 'edhe', 'vetëm', 'shumë', 'tjetër', 'tjera', 'ndaj', 'nëse', 'midis', 'asnjëra', 'asnjë', 'gjatë', 'përmes', 'lidhet', 'quhet', 'which', 'what', 'their', 'there', 'these', 'those', 'about', 'other']);
const unitLessonTokens = text => {
  const out = new Set();
  String(text || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).forEach(word => {
    if (word.length >= 5 && !UNIT_LESSON_STOPWORDS.has(word)) out.add(word.slice(0, 7));
  });
  return out;
};
const unitLessonCorrectIndex = item => {
  if (!item) return -1;
  if (typeof item.ans === 'number') return item.ans;
  if (typeof item.a === 'number') return item.a;
  const options = item.opts || item.options || [];
  const raw = item.correct ?? item.answer ?? item.ans;
  const found = options.indexOf(raw);
  return found;
};
const buildUnitLessonPlan = (chapter, quiz, courseTitle) => {
  const ch = typeof chapter === 'string' ? { title: chapter } : (chapter || {});
  const title = ch.title || 'Kapitulli';
  const body = String(ch.body || '').replace(/\r\n/g, '\n').trim();
  const countWords = text => (String(text || '').match(/\S+/g) || []).length;
  const sections = [];
  let current = null;
  body.split('\n').forEach(line => {
    const heading = line.match(/^\s{0,3}#{1,4}\s+(.+?)\s*#*\s*$/);
    if (heading) {
      if (current && current.md.trim()) sections.push(current);
      current = { title: heading[1].replace(/[*_`]/g, '').trim(), md: '' };
    } else {
      if (!current) current = { title, md: '' };
      current.md += line + '\n';
    }
  });
  if (current && current.md.trim()) sections.push(current);
  const pieces = [];
  sections.forEach(section => {
    if (countWords(section.md) <= 220) { pieces.push(section); return; }
    let chunk = '';
    let part = 0;
    section.md.split(/\n{2,}/).forEach(paragraph => {
      const next = chunk ? `${chunk}\n\n${paragraph}` : paragraph;
      if (countWords(next) > 160 && chunk) {
        pieces.push({ title: part ? `${section.title} (vazhdim)` : section.title, md: chunk });
        part += 1;
        chunk = paragraph;
      } else chunk = next;
    });
    if (chunk.trim()) pieces.push({ title: part ? `${section.title} (vazhdim)` : section.title, md: chunk });
  });
  let steps = [];
  pieces.forEach(piece => {
    const previous = steps[steps.length - 1];
    if (previous && countWords(previous.md) < 6) previous.md = `${previous.md.trim()}\n\n#### ${piece.title}\n${piece.md}`;
    else steps.push({ title: piece.title, md: piece.md });
  });
  if (!steps.length) steps = [{ title, md: ch.summary || '' }];
  if (steps.length > 8) {
    const size = Math.ceil(steps.length / 8);
    const grouped = [];
    for (let i = 0; i < steps.length; i += size) {
      const group = steps.slice(i, i + size);
      grouped.push({ title: group[0].title, md: group.map((step, k) => k ? `#### ${step.title}\n${step.md}` : step.md).join('\n\n') });
    }
    steps = grouped;
  }
  const readSteps = steps.map((step, i) => ({ kind: 'read', title: step.title, md: step.md.trim(), minutes: Math.max(1, Math.round(countWords(step.md) / 180)), lastRead: i === steps.length - 1 }));
  let question = null;
  if (Array.isArray(quiz) && quiz.length) {
    const ignore = unitLessonTokens(courseTitle);
    const chapterTokens = unitLessonTokens(`${title} ${ch.summary || ''} ${body} ${(ch.tags || []).join(' ')}`);
    ignore.forEach(token => chapterTokens.delete(token));
    let best = -1;
    let bestScore = 0;
    quiz.forEach((item, idx) => {
      const options = item && (item.opts || item.options);
      if (!Array.isArray(options) || unitLessonCorrectIndex(item) < 0) return;
      const itemTokens = unitLessonTokens(`${item.q || item.question || ''} ${options[unitLessonCorrectIndex(item)] || ''}`);
      let score = 0;
      itemTokens.forEach(token => { if (chapterTokens.has(token)) score += 1; });
      if (score > bestScore) { bestScore = score; best = idx; }
    });
    if (best >= 0 && bestScore >= 2) question = { index: best, item: quiz[best] };
  }
  const allSteps = question ? readSteps.concat([{ kind: 'check', title: 'Pyetje e shpejtë', item: question.item, index: question.index, minutes: 1 }]) : readSteps;
  return { steps: allSteps, question };
};
// One direction lock and velocity rule for finger-driven page and story transitions.
const unitSwipeCommit = (delta, velocity, extent) => {
  if (Math.abs(delta) < 12) return 0;
  if (Math.sign(velocity) !== Math.sign(delta) && Math.abs(velocity) > .18) return 0;
  return Math.abs(delta) >= Math.max(50, extent * .23) || (Math.abs(delta) >= 24 && Math.abs(velocity) >= .45) ? (delta < 0 ? 1 : -1) : 0;
};
const unitSwipeClickGuard = { until: 0 };
function bindUnitSwipe(root, { bothAxes = false, allowTapAfterSwipe = false, enabled = () => true, onStart, onMove, onEnd, onTap }) {
  let pointer = null;
  const excluded = target => {
    if (target?.closest?.('a,input,select,textarea,[contenteditable="true"],[data-swipe-ignore],.story-topbar,.shorts-action-rail,.story-player-controls,.story-native-toggle')) return true;
    for (let node = target; node && node !== root; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth + 3 && typeof getComputedStyle === 'function' && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
    }
    return false;
  };
  const finish = (event, cancelled = false, teardown = false) => {
    const active = pointer; pointer = null;
    if (!active) return;
    try { if (root.hasPointerCapture?.(active.id)) root.releasePointerCapture(active.id); } catch {}
    if (!active.session) {
      if (!cancelled && event?.pointerType === 'touch' &&
          event.timeStamp - active.samples[0].time < 260 &&
          Math.hypot(event.clientX-active.x,event.clientY-active.y)<10 && onTap?.(event,active.target)) {
        unitSwipeClickGuard.until = Date.now() + 450;
      }
      return;
    }
    unitSwipeClickGuard.until = Date.now() + 450;
    const sample = active.samples[0];
    const elapsed = (event?.timeStamp ?? active.time) - sample.time;
    const recent = (event?.timeStamp ?? active.time) - active.time < 100;
    const velocity = recent && elapsed > 0 ? (active.delta - sample.delta) / elapsed : 0;
    onEnd(active.session, { axis: active.axis, delta: active.delta, velocity, cancelled, teardown });
  };
  const down = event => {
    if (event.isPrimary === false) { finish(event, true); return; }
    if (event.button !== 0) return;
    // A new press is intentional. Only suppress the click generated by the finished drag.
    if (allowTapAfterSwipe) unitSwipeClickGuard.until = 0;
    if (!enabled() || excluded(event.target)) return;
    if (event.target?.tagName === 'VIDEO' && event.clientY > event.target.getBoundingClientRect().bottom - 48) return;
    if (pointer) finish(event, true);
    pointer = { id: event.pointerId, target:event.target, x: event.clientX, y: event.clientY, time: event.timeStamp, axis: null, session: null, delta: 0, samples: [{ time: event.timeStamp, delta: 0 }] };
  };
  const move = event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    if (!pointer.axis) {
      if (Math.hypot(dx, dy) < 10) return;
      if (!bothAxes && Math.abs(dy) > Math.abs(dx)) { pointer = null; return; }
      if (Math.max(Math.abs(dx),Math.abs(dy)) < Math.min(Math.abs(dx),Math.abs(dy)) * 1.2) return;
      pointer.axis = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      pointer.session = onStart({ axis: pointer.axis, event });
      if (!pointer.session) { pointer = null; return; }
      try { root.setPointerCapture?.(event.pointerId); } catch {}
    }
    if (event.cancelable) event.preventDefault();
    pointer.delta = pointer.axis === 'horizontal' ? dx : dy;
    pointer.time = event.timeStamp;
    pointer.samples.push({ time: event.timeStamp, delta: pointer.delta });
    while (pointer.samples.length > 2 && pointer.samples[1].time < event.timeStamp - 80) pointer.samples.shift();
    onMove(pointer.session, { axis: pointer.axis, delta: pointer.delta });
  };
  const up = event => { if (pointer?.id === event.pointerId) finish(event); };
  const cancel = event => { if (!event || pointer?.id === event.pointerId) finish(event, true); };
  const lost = event => { if (event.target === root) cancel(event); };
  const click = event => { if (Date.now() < unitSwipeClickGuard.until) { event.preventDefault(); event.stopPropagation(); } };
  const bindings = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', cancel], ['lostpointercapture', lost], ['click', click]];
  bindings.forEach(([type, fn]) => root.addEventListener(type, fn, { capture: true, passive: false }));
  const blur = () => finish(null, true);
  window.addEventListener('blur', blur);
  return () => { finish(null, true, true); bindings.forEach(([type,fn]) => root.removeEventListener(type,fn,true)); window.removeEventListener('blur',blur); };
}
function bindExamCardTouch(face, handlers) {
  let finger = null;
  const changed = event => Array.from(event.changedTouches).find(touch => touch.identifier === finger);
  const input = (event, touch, type) => ({
    type, pointerId:finger, pointerType:'touch', clientX:touch?.clientX, clientY:touch?.clientY,
    currentTarget:face, target:event?.target, cancelable:Boolean(event?.cancelable),
    preventDefault:() => event?.preventDefault()
  });
  const finish = (event, cancelled) => {
    if (finger === null) return;
    const touch = event && changed(event);
    if (!cancelled && !touch) return;
    const sample = input(event, touch, cancelled ? 'pointercancel' : 'pointerup');
    if (!cancelled) handlers().onPointerMove(sample);
    handlers().onPointerUp(sample);
    finger = null;
  };
  const start = event => {
    if (event.touches.length !== 1) { finish(event, true); return; }
    if (finger !== null || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    finger = touch.identifier;
    if (!handlers().onPointerDown(input(event, touch, 'pointerdown'))) finger = null;
  };
  const move = event => {
    if (finger === null) return;
    if (event.touches.length !== 1) { finish(event, true); return; }
    const touch = changed(event);
    if (touch) handlers().onPointerMove(input(event, touch, 'pointermove'));
  };
  const bindings = [
    ['touchstart', start, true], ['touchmove', move, false],
    ['touchend', event => finish(event, false), false], ['touchcancel', event => finish(event, true), true]
  ];
  bindings.forEach(([type, handler, passive]) => face.addEventListener(type, handler, {passive}));
  return () => {
    finish(null, true);
    bindings.forEach(([type, handler]) => face.removeEventListener(type, handler));
  };
}
function ExamSwipeFace({children, ...props}) {
  const face = React.useRef(null), handlers = React.useRef(props);
  handlers.current = props;
  React.useEffect(() => bindExamCardTouch(face.current, () => handlers.current), []);
  const pointerOnly = handler => event => { if (event.pointerType !== 'touch') handler(event); };
  return React.createElement('div', {...props, ref:face,
    onPointerDown:pointerOnly(props.onPointerDown), onPointerMove:pointerOnly(props.onPointerMove),
    onPointerUp:pointerOnly(props.onPointerUp), onPointerCancel:pointerOnly(props.onPointerCancel),
    onLostPointerCapture:pointerOnly(props.onLostPointerCapture), onPointerLeave:pointerOnly(props.onPointerLeave)
  }, children);
}
function renderStudentExamTabs(selected, onSelect) {
  const h = React.createElement;
  const tabs = [['exams', 'Provimet'], ['arena', 'Arena'], ['cases', 'Rastet']];
  const active = Math.max(0, tabs.findIndex(([id]) => id === selected.replace(/_redirect$/, '')));
  return h('div', {
    className:'exam-tab-strip grid grid-cols-3 gap-1 p-1 rounded-[14px] card-surface border border-default w-full sm:w-auto self-stretch sm:self-auto',
    style:{'--exam-tab-index':active}, role:'group', 'aria-label':'Seksionet e provimeve', 'data-swipe-ignore':true
  }, tabs.map(([id, label], index) => h('button', {
    key:id, type:'button', 'aria-pressed':index === active,
    onClick:() => { if (index !== active) onSelect(id === 'exams' ? id : `${id}_redirect`); },
    className:'w-full sm:w-auto sm:min-w-[116px] min-h-10 sm:min-h-9 px-2 sm:px-3.5 rounded-[10px] text-[14px] font-semibold cursor-pointer whitespace-nowrap'
  }, label)));
}
const getVideoStorySwipeAction = (dx, dy) => {
  if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy) * 1.2) return dx < 0 ? 'next' : 'previous';
  if (Math.abs(dy) > Math.abs(dx) * 1.2) {
    if (dy >= 60) return 'previous';
    if (dy <= -60) return 'next';
  }
  return null;
};
function bindVideoStoryHold(root, { getPlaying = () => true, onPlayingChange = () => {} } = {}) {
  let pointer = null;
  let timer = null;
  let held = null;
  let ignoreClickUntil = 0;
  const clearTimer = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const setPlayback = (player, playing, holding) => {
    const native = player.querySelector('video');
    if (player.dataset.storyPlayer === 'youtube') {
      player.dispatchEvent(new CustomEvent('unit-story-playback', { detail: { playing, holding } }));
    } else if (native) {
      if (playing) {
        try { native.play()?.catch?.(() => {}); } catch {}
      } else native.pause();
    } else {
      const frame = player.querySelector('iframe');
      const provider = player.dataset.storyPlayer;
      if (provider === 'YouTube') frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: playing ? 'playVideo' : 'pauseVideo', args: [] }), '*');
      if (provider === 'Vimeo') frame?.contentWindow?.postMessage(JSON.stringify({ method: playing ? 'play' : 'pause' }), '*');
    }
  };
  const finish = (resume = true) => {
    clearTimer();
    pointer = null;
    const previous = held;
    held = null;
    if (root.dataset) delete root.dataset.holding;
    if (!previous) return;
    ignoreClickUntil = Date.now() + 450;
    const active = root.contains(previous.slide) && previous.slide.getAttribute('aria-hidden') === 'false';
    const playing = Boolean(resume && active && previous.wasPlaying);
    if (previous.native) previous.native.controls = previous.hadControls;
    if (previous.player?.isConnected) setPlayback(previous.player, playing, false);
    if (active && !previous.isArticle) onPlayingChange(playing);
  };
  const down = event => {
    if (event.isPrimary === false) { finish(true); return; }
    if (event.button !== undefined && event.button !== 0) return;
    finish(true);
    const target = event.target;
    if (target?.closest?.('input, select, textarea, a, [contenteditable="true"], [data-swipe-ignore]')) return;
    const slide = target?.closest?.('.story-slide[aria-hidden="false"]');
    if (!slide || !target.closest('.course-video-frame, .story-nav-zone')) return;
    const isArticle = slide.dataset.storyKind === 'article';
    if (target.tagName === 'VIDEO' && event.clientY > target.getBoundingClientRect().bottom - 48) return;
    const player = slide.querySelector('[data-story-player]');
    if (!isArticle && (!player || (!player.querySelector('video') && !['youtube', 'YouTube', 'Vimeo'].includes(player.dataset.storyPlayer)))) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    timer = setTimeout(() => {
      timer = null;
      if (!pointer || !root.contains(slide) || slide.getAttribute('aria-hidden') !== 'false') return;
      const native = isArticle ? null : player.querySelector('video');
      const wasPlaying = !isArticle && (native ? !native.paused && !native.ended : player.dataset.playing === undefined ? getPlaying() : player.dataset.playing === 'true');
      held = { slide, player: isArticle ? null : player, native, hadControls: Boolean(native?.controls), wasPlaying, isArticle };
      if (native) native.controls = false;
      if (!isArticle) { setPlayback(player, false, true); onPlayingChange(false); }
      root.dataset.holding = 'true';
    }, 260);
  };
  const move = event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 12) finish(true);
  };
  const up = event => { if (pointer && event.pointerId === pointer.id) finish(true); };
  const click = event => {
    if (Date.now() < ignoreClickUntil && event.target?.closest?.('.course-video-frame, .story-nav-zone')) {
      ignoreClickUntil = 0;
      event.preventDefault(); event.stopPropagation();
    }
  };
  const contextMenu = event => { if (held) event.preventDefault(); };
  const wheel = event => { if (!event.ctrlKey) finish(false); };
  const key = event => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape'].includes(event.key)) finish(false); };
  const blur = () => finish(false);
  const visibility = () => { if (document.hidden) finish(false); };
  const bindings = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['click', click], ['contextmenu', contextMenu], ['wheel', wheel], ['keydown', key]];
  bindings.forEach(([type, listener]) => root.addEventListener(type, listener, true));
  if (typeof window !== 'undefined') { window.addEventListener('pointerup', up, true); window.addEventListener('blur', blur); }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibility);
  return () => {
    finish(false);
    bindings.forEach(([type, listener]) => root.removeEventListener(type, listener, true));
    if (typeof window !== 'undefined') { window.removeEventListener('pointerup', up, true); window.removeEventListener('blur', blur); }
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility);
  };
}
function bindVideoStoryChrome(root) {
  let timer = null;
  const clear = () => { clearTimeout(timer); timer = null; };
  const show = visible => { root.dataset.controlsVisible = String(visible); };
  const arm = () => {
    clear();
    if (root.dataset.storyKind === 'article') return;
    timer = setTimeout(() => {
      const player = root.querySelector('.story-slide[aria-hidden="false"] [data-story-player]');
      const focused = typeof document !== 'undefined' ? document.activeElement : null;
      if (player?.dataset.playing === 'false' || player?.dataset.nativeUi === 'true' || (root.contains(focused) && focused?.matches?.('input,select'))) return;
      show(false);
    }, 3000);
  };
  const click = event => {
    if (event.defaultPrevented || root.dataset.holding === 'true') return;
    const target = event.target;
    if (root.dataset.storyKind === 'article' && target?.closest?.('[data-story-navigation], [data-swipe-ignore]')) return;
    if (target?.closest?.('.story-play-surface,.story-photo-surface') || (target?.closest?.('.course-video-frame') && !target?.closest?.('button,input,select,a,video,iframe'))) {
      show(root.dataset.controlsVisible !== 'true');
      if (root.dataset.controlsVisible === 'true') arm(); else clear();
    } else if (target?.closest?.('button,input,select,a')) arm();
  };
  const focus = event => { if (event.target?.matches?.(':focus-visible') && event.target?.closest?.('.story-play-surface,.story-photo-surface')) { show(true); clear(); } };
  const rotate = () => { show(true); arm(); };
  show(root.dataset.storyKind !== 'article' || root.dataset.photoLayout === 'status');
  arm();
  root.addEventListener('click', click);
  root.addEventListener('focusin', focus);
  window.addEventListener('orientationchange', rotate);
  return () => { clear(); root.removeEventListener('click', click); root.removeEventListener('focusin', focus); window.removeEventListener('orientationchange', rotate); };
}
// Photo stories move sideways; video navigation keeps its existing direction.
const getVideoStoryAxis = (kind, axis = 'vertical') => kind === 'article' ? 'horizontal' : axis;
const getPhotoStoryTapDirection = event => {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.detail !== 0 && event.clientX < rect.left + rect.width * .35 ? -1 : 1;
};
// Shorter travel on tall phones, while respecting a last-moment reversal.
const unitStorySwipeCommit = (delta, velocity, extent) => {
  if (Math.abs(delta) < 12 || (Math.sign(velocity) !== Math.sign(delta) && Math.abs(velocity) > .18)) return 0;
  const distance = Math.min(120, Math.max(44, extent * .18));
  return Math.abs(delta) >= distance || (Math.abs(delta) >= 24 && Math.abs(velocity) >= .4) ? (delta < 0 ? 1 : -1) : 0;
};
// Trackpad and mouse scrolling use the same finger-following pager, one post per gesture.
function bindVideoStoryWheel(root, { enabled, start, move, end }) {
  let session = null, totalX = 0, totalY = 0, lastAt = 0, startedAt = 0, fired = false, timer = null;
  const clear = () => { if (timer !== null) clearTimeout(timer); timer = null; };
  const finish = (cancelled = false, teardown = false) => {
    clear();
    if (!session) return;
    const current = session; session = null; fired = true;
    const delta = (current.inputAxis || current.axis) === 'vertical' ? totalY : totalX;
    end(current, { delta, velocity: cancelled ? 0 : delta / Math.max(80, lastAt - startedAt), cancelled, teardown });
  };
  const wheel = event => {
    if (event.ctrlKey || event.target?.closest?.('input,select,textarea,[contenteditable="true"],[data-swipe-ignore]')) return;
    if (event.cancelable) event.preventDefault();
    const now = Date.now();
    if (now - lastAt > 180) { finish(); fired = false; totalX = totalY = 0; startedAt = now; }
    lastAt = now;
    if (fired || (!session && !enabled())) return;
    const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? root.clientHeight : 1;
    totalX -= event.deltaX * scale; totalY -= event.deltaY * scale;
    if (!session) {
      if (Math.max(Math.abs(totalX), Math.abs(totalY)) < 10) return;
      session = start({ axis: Math.abs(totalY) >= Math.abs(totalX) ? 'vertical' : 'horizontal' });
      if (!session) return;
    }
    move(session, { delta: (session.inputAxis || session.axis) === 'vertical' ? totalY : totalX });
    clear(); timer = setTimeout(() => finish(), 110);
  };
  // Cancel unfinished trackpad motion before a new touch gesture takes over.
  const interrupt = () => finish(true);
  root.addEventListener('wheel', wheel, { capture: true, passive: false });
  root.addEventListener('pointerdown', interrupt, true);
  return () => { finish(true, true); clear(); root.removeEventListener('wheel', wheel, true); root.removeEventListener('pointerdown', interrupt, true); };
}
function UnitVideoStoryGestures({ onNext, onPrevious, onSettle, onClose, isPlaying = true, onPlayingChange, holdLabel = 'Në pauzë', postKey, children, ...props }) {
  const rootRef = useRef(null);
  const actionsRef = useRef(null);
  actionsRef.current = { next: onNext, previous: onPrevious, settle: onSettle, close: onClose, playing: isPlaying, onPlayingChange };
  useEffect(() => {
    document.documentElement.classList.add('unit-media-open');
    return () => document.documentElement.classList.remove('unit-media-open');
  }, []);
  useEffect(() => rootRef.current ? bindVideoStoryChrome(rootRef.current) : undefined, [postKey]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const syncStoryClockVisibility = () => root.toggleAttribute?.('data-story-clock-hidden', document.hidden);
    syncStoryClockVisibility();
    document.addEventListener?.('visibilitychange', syncStoryClockVisibility);
    const removeHold = bindVideoStoryHold(root, { getPlaying: () => actionsRef.current.playing, onPlayingChange: playing => actionsRef.current.onPlayingChange?.(playing) });
    const feed = root.querySelector('#course-video-scroll-feed');
    let edgeAnimation = null;
    let dismissAnimation = null;
    const storyCount = () => Number(feed.dataset.storyCount) || feed.children.length;
    const enabled = () => Boolean(feed && !feed.dataset.settling && !feed.dataset.dragging);
    const photoNavigation = () => root.dataset.storyGallery === 'true' || root.dataset.storyKind === 'article';
    const start = ({ axis: inputAxis }) => {
      const axis = photoNavigation() ? 'horizontal' : inputAxis;
      edgeAnimation?.cancel();
      const index = Number(feed.dataset.activeIndex || 0);
      const session = { index, axis, inputAxis, previousSnap: feed.style.scrollSnapType, previousBehavior: feed.style.scrollBehavior };
      feed.dataset.dragging = 'true'; feed.dataset.axis = axis;
      feed.style.scrollSnapType = 'none'; feed.style.scrollBehavior = 'auto';
      feed.scrollLeft = axis === 'horizontal' ? index * feed.clientWidth : 0;
      feed.scrollTop = axis === 'vertical' ? index * feed.clientHeight : 0;
      return session;
    };
    const move = (session, { delta }) => {
      if (session.dismiss) {
        root.style.transform = delta > 0 ? `translateY(${Math.min(delta, root.clientHeight)}px)` : '';
        return;
      }
      const extent = session.axis === 'horizontal' ? feed.clientWidth : feed.clientHeight;
      const count = storyCount();
      session.fromIndex = Math.max(0,Math.min(count - 1, session.index - Math.max(-1,Math.min(1,delta / Math.max(1,extent)))));
      feed.scrollLeft = session.axis === 'horizontal' ? session.fromIndex * extent : 0;
      feed.scrollTop = session.axis === 'vertical' ? session.fromIndex * extent : 0;
      const edge = (session.index === 0 && delta > 0) || (session.index === count - 1 && delta < 0);
      feed.style.transform = edge ? `translate${session.axis === 'horizontal' ? 'X' : 'Y'}(${delta * .16 / (1 + Math.abs(delta) / extent)}px)` : '';
    };
    const end = (session, { delta, velocity, cancelled, teardown }) => {
      if (session.dismiss) {
        const close = !cancelled && unitStorySwipeCommit(delta, velocity, root.clientHeight) === -1;
        const finish = () => {
          root.style.transform = '';
          delete feed.dataset.dragging;
          if (close) actionsRef.current.close?.();
        };
        const transform = root.style.transform;
        if (teardown || !transform || !root.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
          finish();
          return;
        }
        dismissAnimation = root.animate([{ transform }, { transform:close ? `translateY(${root.clientHeight}px)` : 'none' }],
          { duration:close ? 220 : 180, easing:'cubic-bezier(.22,1,.36,1)', fill:close ? 'forwards' : 'none' });
        dismissAnimation.onfinish = finish;
        return;
      }
      const extent = session.axis === 'horizontal' ? feed.clientWidth : feed.clientHeight;
      const transform = feed.style.transform; feed.style.transform = '';
      if (transform && !teardown && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) edgeAnimation = feed.animate?.([{transform},{transform:'none'}],{duration:280,easing:'cubic-bezier(.22,1,.36,1)'});
      if (teardown) { delete feed.dataset.dragging; feed.style.scrollSnapType = session.previousSnap; feed.style.scrollBehavior = session.previousBehavior; return; }
      const direction = cancelled ? 0 : unitStorySwipeCommit(delta,velocity,extent);
      const last = storyCount() - 1;
      if (root.dataset.storyGallery === 'true' && session.index === last && direction === 1) {
        delete feed.dataset.dragging;
        feed.style.scrollSnapType = session.previousSnap;
        feed.style.scrollBehavior = session.previousBehavior;
        actionsRef.current.next?.(session.axis);
        return;
      }
      const target = Math.max(0,Math.min(last,session.index + direction));
      const fromIndex = session.fromIndex ?? session.index;
      const remaining = Math.abs(target - fromIndex) * extent;
      const isPhoto = photoNavigation();
      const travelTime = remaining / Math.max(isPhoto ? 3.5 : 1.2, Math.abs(velocity));
      const duration = isPhoto ? Math.max(55, Math.min(110, travelTime)) : Math.max(140, Math.min(300, travelTime));
      const motion = { ...session, fromIndex, duration };
      (target > session.index ? actionsRef.current.next : target < session.index ? actionsRef.current.previous : actionsRef.current.settle)?.(session.axis,motion);
    };
    const removeWheel = bindVideoStoryWheel(root, { enabled, start, move, end });
    const removeSwipe = bindUnitSwipe(root, {
      bothAxes: true, allowTapAfterSwipe: true, enabled,
      onTap: (event,target) => {
        if (!photoNavigation()) return false;
        const button = target?.closest?.('[data-story-navigation]');
        if (!button || !button.contains(event.target)) return false;
        const direction = button.dataset.storyNavigation === 'previous' ? -1 :
          button.dataset.storyNavigation === 'next' ? 1 : getPhotoStoryTapDirection({ currentTarget:button, clientX:event.clientX, detail:1 });
        (direction > 0 ? actionsRef.current.next : actionsRef.current.previous)?.('horizontal');
        return true;
      },
      onStart: gesture => {
        if (!photoNavigation() || gesture.axis !== 'vertical') return start(gesture);
        if (gesture.event.target?.closest?.('[data-story-scroll]')) return null;
        feed.dataset.dragging = 'true';
        return { dismiss:true };
      },
      onMove: move, onEnd: end
    });
    const syncCaptionHeights = () => {
      if (feed) {
        root.style.setProperty('--story-stage-width', `${feed.clientWidth}px`);
        root.style.setProperty('--story-stage-height', `${feed.clientHeight}px`);
      }
    };
    syncCaptionHeights();
    let feedWidth = feed?.clientWidth;
    let feedHeight = feed?.clientHeight;
    const resizeObserver = feed && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      syncCaptionHeights();
      if (feed.clientWidth === feedWidth && feed.clientHeight === feedHeight) return;
      feedWidth = feed.clientWidth;
      feedHeight = feed.clientHeight;
      const index = Number(feed.dataset.activeIndex || 0);
      feed.scrollLeft = feed.dataset.axis === 'vertical' ? 0 : index * feedWidth;
      feed.scrollTop = feed.dataset.axis === 'vertical' ? index * feedHeight : 0;
    }) : null;
    if (resizeObserver) resizeObserver.observe(feed);
    return () => {
      document.removeEventListener?.('visibilitychange', syncStoryClockVisibility);
      removeHold();
      removeSwipe();
      edgeAnimation?.cancel();
      dismissAnimation?.cancel();
      resizeObserver?.disconnect();
      removeWheel();
    };
  }, []);
  return React.createElement('div', { ...props, ref: rootRef }, children,
    React.createElement('span', { className: 'story-hold-indicator', 'aria-hidden': true },
      React.createElement('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'currentColor' }, React.createElement('path', { d: 'M6 4h4v16H6zM14 4h4v16h-4z' })), holdLabel));
}
// YouTube exposes these caption options at runtime; only use tracks/languages it reports.
function getYouTubeAlbanianCaptionTrack(captions) {
  if (!captions || !Array.isArray(captions.options) || !captions.options.includes('track')) return null;
  const isTrack = track => track && typeof track.languageCode === 'string';
  const tracks = Array.isArray(captions.tracklist) ? captions.tracklist.filter(isTrack) : [];
  const current = isTrack(captions.track) ? captions.track : null;
  const languages = Array.isArray(captions.translationLanguages) ? captions.translationLanguages : [];
  const albanian = languages.find(language => language?.languageCode === 'sq');
  const translatable = [...tracks, current].filter(track => track && track.is_translateable !== false);
  const english = translatable.filter(track => /^en(?:-|$)/i.test(track.languageCode));
  const englishSource = english.find(track => track.languageCode === 'en' && track.kind !== 'asr')
    || english.find(track => track.kind !== 'asr') || english[0];
  if (albanian && englishSource) return { ...englishSource, translationLanguage: { ...albanian } };

  // Some videos offer Albanian directly or have captions only in another language.
  const direct = tracks.find(track => track.languageCode === 'sq') || (current?.languageCode === 'sq' ? current : null);
  if (direct) {
    const choice = { ...direct };
    delete choice.translationLanguage;
    return choice;
  }
  if (!albanian) return null;
  const fallback = translatable.find(track => track.languageCode === current?.languageCode)
    || translatable.find(track => track.is_default) || translatable[0];
  return fallback ? { ...fallback, translationLanguage: { ...albanian } } : null;
}
function UnitYouTubeReelPlayer({ embedSrc, title, onPrevious, onNext }) {
  const frameRef = useRef(null);
  const playerRef = useRef(null);
  const holdingRef = useRef(false);
  const captionPreferenceRef = useRef({ requested: false });
  const [playing, setPlaying] = useState(true);
  const playerUrl = useMemo(() => {
    const url = new URL(embedSrc);
    url.searchParams.set('controls', '1');
    url.searchParams.set('hl', 'en');
    url.searchParams.set('cc_load_policy', '1');
    url.searchParams.set('cc_lang_pref', 'en');
    return url.href;
  }, [embedSrc]);
  const send = (func, args = []) => {
    try { frameRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*'); } catch {}
  };
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const changePlayback = event => {
      holdingRef.current = Boolean(event.detail?.holding);
      const shouldPlay = Boolean(event.detail?.playing);
      send(shouldPlay ? 'playVideo' : 'pauseVideo');
      setPlaying(shouldPlay);
    };
    player.addEventListener('unit-story-playback', changePlayback);
    return () => player.removeEventListener('unit-story-playback', changePlayback);
  }, []);
  useEffect(() => {
    const onMsg = event => {
      if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
      let data;
      try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
      if (!data || typeof data !== 'object') return;
      if (data.event === 'initialDelivery') {
        send('addEventListener', ['onApiChange']);
        send('loadModule', ['captions']);
      }
      if (data.event === 'apiInfoDelivery' && !captionPreferenceRef.current.requested) {
        const choice = getYouTubeAlbanianCaptionTrack(data.info?.captions);
        if (choice) {
          // One preference per iframe load, leaving later manual choices intact.
          captionPreferenceRef.current.requested = true;
          send('setOption', ['captions', 'track', choice]);
        }
      }
      const state = data.event === 'onStateChange' ? data.info : data.info?.playerState;
      if (typeof state === 'number') setPlaying(!holdingRef.current && (state === 1 || state === 3));
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  const onLoad = () => {
    captionPreferenceRef.current = { requested: false };
    const playerWindow = frameRef.current?.contentWindow;
    if (!playerWindow) return;
    const ping = () => { try { playerWindow.postMessage(JSON.stringify({ event: 'listening', id: 'unit-reel', channel: 'widget' }), '*'); } catch {} };
    ping();
    setTimeout(ping, 400);
    setTimeout(ping, 1200);
  };
  const h = React.createElement;
  return h('div', {
    ref: playerRef, 'data-story-player': 'youtube', 'data-playing': String(playing),
    'data-native-ui': 'true', className: 'course-video-player'
  },
    // These invisible controls sit behind the video window, covering only its empty surroundings.
    onPrevious && h('button', {
      type: 'button', onClick: onPrevious, 'aria-label': 'Postimi paraprak',
      className: 'story-youtube-background-nav absolute inset-y-0 left-0 w-[35%] bg-transparent border-0 p-0',
      style: { zIndex: 0 }
    }),
    onNext && h('button', {
      type: 'button', onClick: onNext, 'aria-label': 'Postimi tjetër',
      className: 'story-youtube-background-nav absolute inset-y-0 right-0 w-[65%] bg-transparent border-0 p-0',
      style: { zIndex: 0 }
    }),
    h('div', { className: 'story-video-window course-video-frame' },
    h('iframe', {
      ref: frameRef,
      src: playerUrl,
      title,
      onLoad,
      allowFullScreen: true,
      scrolling: 'no',
      referrerPolicy: 'strict-origin-when-cross-origin',
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
      className: 'w-full h-full border-0 bg-black'
    })
  ));
}


const FILOZOFIKU_ROOMS_FALLBACK = {"days":["E hënë","E martë","E mërkurë","E enjte","E premte"],"times":["08:00","08:15","08:30","08:45","09:00","09:15","09:30","09:45","10:00","10:15","10:30","10:45","11:00","11:15","11:30","11:45","12:00","12:15","12:30","12:45","13:00","13:15","13:30","13:45","14:00","14:15","14:30","14:45","15:00","15:15","15:30","15:45","16:00","16:15","16:30","16:45","17:00","17:15","17:30","17:45","18:00","18:15","18:30","18:45","19:00","19:15","19:30","19:45","20:00","20:15","20:30","20:45","21:00","21:15"],"rooms":[{"n":"Salla 02","l":"Salla 02","seats":20,"smartboard":true,"whiteboard":false,"e":[{"d":1,"s":8,"e":14,"p":"Prof. Liridona Jemini","t":"Zhvillimi edukimi dhe orientimi per karrierë","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":1,"s":14,"e":23,"p":"Prof. Albina Drançolli","t":"Standardet ndërkombëtare të arkivistikës","a":"Ligjërata, Zgjedhore","g":"Arkivistikë-1MA"},{"d":1,"s":23,"e":29,"p":"Prof. Nardi Gjata","t":"Arkivistikë - teori dhe praktikë","a":"Ushtrime","g":"Arkivistikë-1MA"},{"d":1,"s":29,"e":38,"p":"Prof. Selim Bezeraj","t":"Arkivistikë - teori dhe praktikë","a":"Ligjërata","g":"Arkivistikë-1MA"},{"d":1,"s":38,"e":44,"p":"Prof. Gentrit Smakaj","t":"Rregullimi dhe përpunimi i lëndës arkivore","a":"Ushtrime","g":"Arkivistikë-1MA"},{"d":2,"s":4,"e":13,"p":"Prof. Tahir Latifi","t":"Metodat dhe teknikat e hulumtimit","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":2,"s":13,"e":19,"p":"Prof. Ganimete Zogaj","t":"Antropologji e gjinisë","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":2,"s":19,"e":28,"p":"Prof. Ilir Culaj","t":"Trashëgimia arkeologjike e Kosovës","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":2,"s":32,"e":41,"p":"Prof. Arsim Canolli","t":"Antropologjia kulturore","a":"Ligjërata","g":"Trashëgimi Kulturore-1MA"},{"d":3,"s":4,"e":13,"p":"Prof. Arsim Canolli","t":"Hyrje në trashëgimi kulturore","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":3,"s":13,"e":19,"p":"Prof. Fitim Uka","t":"Teknika të psikoterapisë të mbështetura në evidencë","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-2MA"},{"d":3,"s":19,"e":25,"p":"Prof. Linda Hoxha","t":"Testimi psikologjik","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":3,"s":27,"e":33,"p":"Prof. Oktaj Hasani","t":"Histori e Kosovës 1912-2008","a":"Ushtrime","g":"Koha e Re-2MA"},{"d":3,"s":33,"e":42,"p":"Prof. Ibrahim Gashi","t":"Histori e Mendimit Politik Modern","a":"Ligjërata","g":"Koha e Re-2MA"}]},{"n":"Salla 03","l":"Salla 03","seats":63,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":6,"e":15,"p":"Prof. Muhamet Gllogjani","t":"Histori Evropës Juglindore I","a":"Ligjërata","g":"Histori-2BA"},{"d":0,"s":17,"e":26,"p":"Prof. Mentor Hasani","t":"Histori Ekonomike e Ballkanit XIX-XX","a":"Ligjërata","g":"Koha e Re-2MA"},{"d":0,"s":34,"e":43,"p":"Prof. Kujtime Boshtrakaj","t":"Rregullimi dhe përpunimi i lëndës arkivore","a":"Ligjërata","g":"Arkivistikë-1MA"},{"d":1,"s":0,"e":6,"p":"Prof. Dardana Fetahu","t":"Etika në psikologji","a":"Ushtrime","g":"Psikologji-1BA-Grupi 2"},{"d":1,"s":6,"e":12,"p":"Prof. Durim Abdullahu","t":"Shkencat Ndihmëse të Historisë","a":"Ushtrime","g":"Histori-1BA"},{"d":1,"s":12,"e":18,"p":"Prof. Oktaj Hasani","t":"Histori e Sistemeve Politike","a":"Ushtrime","g":"Histori-1BA"},{"d":1,"s":18,"e":27,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze I","a":"Ligjërata","g":"Histori-1BA"},{"d":1,"s":27,"e":33,"p":"Prof. Mytaher Haskuka","t":"Metoda hulumtimi te avancuara","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-1MA, Psikologji Klinike dhe Komuniteti-1MA"},{"d":1,"s":33,"e":42,"p":"Prof. Skender Lutfiu","t":"Arkivistikë në teori dhe praktikë","a":"Ligjërata, Zgjedhore","g":"Koha e Re-1MA"},{"d":2,"s":11,"e":17,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze I","a":"Ushtrime","g":"Histori-1BA"},{"d":2,"s":20,"e":29,"p":"Prof. Selim Bezeraj","t":"Histori Bashkëkohore Shqiptare I","a":"Ligjërata","g":"Histori-3BA"},{"d":2,"s":29,"e":35,"p":"Prof. Butrint Berisha","t":"Hyrje në shkencën politike","a":"Ushtrime","g":"Shkenca Politike-1BA-Grupi 2"},{"d":2,"s":36,"e":42,"p":"Prof. Butrint Berisha","t":"Hyrje në shkencën politike","a":"Ushtrime","g":"Shkenca Politike-1BA-Grupi 1"},{"d":3,"s":5,"e":14,"p":"Prof. Arben Hajdari","t":"Histori Antike Botërore I","a":"Ligjërata","g":"Histori-1BA"},{"d":3,"s":14,"e":20,"p":"Prof. Pozita 12","t":"Psikologji personaliteti","a":"Ushtrime","g":"Psikologji-2BA-Grupi 1"},{"d":3,"s":23,"e":32,"p":"Prof. Albina Drançolli","t":"Historiografi botërore shek. XIX-XX","a":"Ligjërata","g":"Koha e Re-1MA"},{"d":4,"s":5,"e":14,"p":"Prof. Arsim Canolli","t":"Teoritë antropologjike","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":4,"s":20,"e":26,"p":"Prof. Blerim Latifi","t":"Histori e filozofisë politike","a":"Ligjërata, Zgjedhore","g":"Shkenca Politike-2BA"}]},{"n":"Salla 04","l":"Salla 04","seats":56,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":6,"e":15,"p":"Prof. Mentor Hasani","t":"Histori Botërore Moderne I","a":"Ligjërata","g":"Histori-3BA"},{"d":0,"s":16,"e":22,"p":"Prof. Oktaj Hasani","t":"Hyrje në Histori","a":"Ushtrime","g":"Histori-1BA"},{"d":0,"s":23,"e":32,"p":"Prof. Kujtime Boshtrakaj","t":"Histori e Vjetër Shqiptare","a":"Ligjërata","g":"Histori-1BA"},{"d":0,"s":33,"e":42,"p":"Prof. Skender Lutfiu","t":"Histori Urbane Moderne","a":"Ligjërata, Zgjedhore","g":"Koha e Re-2MA"},{"d":1,"s":6,"e":15,"p":"Prof. Mentor Hasani","t":"Histori e Amerikës Veriore","a":"Ligjërata, Zgjedhore","g":"Histori-3BA-Zgjedhore 2"},{"d":1,"s":15,"e":18,"p":"Prof. Linda Hoxha","t":"Psikologjia e familjes","a":"Ushtrime, Zgjedhore","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":1,"s":18,"e":27,"p":"Prof. Mentor Hasani","t":"Menaxhimi i trashëgimisë kulturore","a":"Ligjërata, Zgjedhore","g":"Koha e Re-1MA"},{"d":1,"s":27,"e":33,"p":"Prof. Oktaj Hasani","t":"Metodologji dhe teori e shkencës","a":"Ushtrime","g":"Koha e Re-1MA"},{"d":1,"s":33,"e":39,"p":"Prof. Aliriza Arënliu","t":"Psikologji edukimi e avancuar","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":1,"s":42,"e":48,"p":"Prof. Shkurtë Bajgora","t":"Menaxhimi i Arsimit","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":2,"s":8,"e":17,"p":"Prof. Ibrahim Gashi","t":"Histori Botërore Bashkëkohore I","a":"Ligjërata","g":"Histori-3BA"},{"d":2,"s":17,"e":23,"p":"Prof. Fidan Zeneli","t":"Histori Evropës Juglindore I","a":"Ushtrime","g":"Histori-2BA"},{"d":2,"s":24,"e":30,"p":"Prof. Fidan Zeneli","t":"Histori e Vjetër Shqiptare","a":"Ushtrime","g":"Histori-1BA"},{"d":2,"s":30,"e":36,"p":"Prof. Fidan Zeneli","t":"Standardet ndërkombëtare të arkivistikës","a":"Ushtrime, Zgjedhore","g":"Arkivistikë-1MA"},{"d":2,"s":40,"e":46,"p":"Prof. Nardi Gjata","t":"Historiografi shqiptare shek. XIX-XX","a":"Ushtrime","g":"Koha e Re-1MA"},{"d":3,"s":4,"e":13,"p":"Prof. Muhamet Gllogjani","t":"Kontinuiteti Iliro-Arbëror","a":"Ligjërata, Zgjedhore","g":"Histori-2BA-Zgjedhore 1"},{"d":3,"s":13,"e":19,"p":"Prof. Oktaj Hasani","t":"Histori e Diplomacisë I","a":"Ushtrime","g":"Histori-2BA"},{"d":3,"s":19,"e":25,"p":"Prof. Ilir Culaj","t":"Trashëgimia arkeologjike e Kosovës","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":3,"s":30,"e":36,"p":"Prof. Zenun Halili","t":"Strategjitë dhe shkathtësitë e negocimit","a":"Ligjërata, Zgjedhore","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-1MA"},{"d":3,"s":42,"e":48,"p":"Prof. Nardi Gjata","t":"Histori Ekonomike e Ballkanit XIX-XX","a":"Ushtrime","g":"Koha e Re-2MA"},{"d":4,"s":4,"e":13,"p":"Prof. Muhamet Gllogjani","t":"Historia e arsimit te shqiptarët","a":"Ligjërata, Zgjedhore","g":"Koha e Re-1MA"}]},{"n":"Salla 05","l":"Salla 05","seats":121,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":4,"e":10,"p":"Prof. Pozita 13","t":"Neuropsikologji","a":"Ushtrime","g":"Psikologji-3BA"},{"d":0,"s":10,"e":19,"p":"Prof. Natyra Agani","t":"Etika në psikologji","a":"Ligjërata","g":"Psikologji-1BA"},{"d":0,"s":19,"e":25,"p":"Prof. Pozita 13","t":"Intervista terapeutike","a":"Ushtrime","g":"Psikologji-2BA-Grupi 1"},{"d":0,"s":35,"e":44,"p":"Prof. Muhamet Mala","t":"Histori e religjioneve komparative","a":"Ligjërata, Zgjedhore","g":"Koha e Re-1MA"},{"d":1,"s":4,"e":10,"p":"Prof. Taulant Gashi","t":"Filozofi sociale","a":"Ushtrime, Zgjedhore","g":"Sociologji-2BA"},{"d":1,"s":10,"e":19,"p":"Prof. Kujtime Boshtrakaj","t":"Edukatë Qytetare","a":"Ligjërata, Zgjedhore","g":"Histori-3BA-Zgjedhore 1"},{"d":1,"s":19,"e":28,"p":"Prof. Selim Bezeraj","t":"Histori e Evropës Juglindore II","a":"Ligjërata","g":"Histori-2BA"},{"d":1,"s":29,"e":35,"p":"Prof. Nardi Gjata","t":"Histori e Evropës Juglindore II","a":"Ushtrime","g":"Histori-2BA"},{"d":2,"s":6,"e":15,"p":"Prof. Ilir Mazreku","t":"Neuropsikologji","a":"Ligjërata","g":"Psikologji-3BA"},{"d":2,"s":16,"e":25,"p":"Prof. Linda Hoxha","t":"Psikologji kognitive","a":"Ligjërata","g":"Psikologji-3BA"},{"d":2,"s":25,"e":31,"p":"Prof. Durim Abdullahu","t":"Historiografi botërore shek. XIX-XX","a":"Ushtrime","g":"Koha e Re-1MA"},{"d":2,"s":31,"e":40,"p":"Prof. Selim Bezeraj","t":"Historiografi shqiptare shek. XIX-XX","a":"Ligjërata","g":"Koha e Re-1MA"},{"d":3,"s":4,"e":13,"p":"Prof. Albina Drançolli","t":"Histori e Diplomacisë Evropiane","a":"Ligjërata, Zgjedhore","g":"Histori-2BA-Zgjedhore 2"},{"d":3,"s":16,"e":22,"p":"Prof. Dren Brahimaj","t":"Histori Antike Botërore I","a":"Ushtrime","g":"Histori-1BA"},{"d":3,"s":22,"e":28,"p":"Prof. Nardi Gjata","t":"Histori Botërore Bashkëkohore I","a":"Ushtrime","g":"Histori-3BA"},{"d":3,"s":28,"e":34,"p":"Prof. Dren Brahimaj","t":"Histori Botërore Mesjetare I","a":"Ushtrime","g":"Histori-2BA"},{"d":3,"s":34,"e":43,"p":"Prof. Nuri Bexheti","t":"Mbrojtja e trashëgimisë arkivore","a":"Ligjërata, Zgjedhore","g":"Arkivistikë-1MA"},{"d":4,"s":7,"e":15,"p":"Prof. Enver Hoxhaj","t":"Hyrje në Histori","a":"Ligjërata","g":"Histori-1BA"},{"d":4,"s":16,"e":25,"p":"Prof. Bujar Dugolli","t":"Histori e Kosovës 1912-2008","a":"Ligjërata","g":"Koha e Re-2MA"}]},{"n":"Salla 014","l":"Salla 014","seats":99,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":5,"e":14,"p":"Prof. Aliriza Arënliu","t":"Intervista terapeutike","a":"Ligjërata","g":"Psikologji-2BA"},{"d":0,"s":15,"e":24,"p":"Prof. Muhamet Mala","t":"Gjeografi Historike e Ballkanit","a":"Ligjërata, Zgjedhore","g":"Histori-2BA-Zgjedhore 1"},{"d":0,"s":24,"e":30,"p":"Prof. Oktaj Hasani","t":"Histori Moderne Shqiptare I","a":"Ushtrime","g":"Histori-3BA"},{"d":0,"s":30,"e":36,"p":"Prof. Oktaj Hasani","t":"Histori Botërore Moderne I","a":"Ushtrime","g":"Histori-3BA"},{"d":1,"s":1,"e":4,"p":"Prof. Shkurtë Bajgora","t":"Hyrje ne sociologji","a":"Ushtrime, Zgjedhore","g":"Psikologji-2BA"},{"d":1,"s":7,"e":13,"p":"Prof. Linda Hoxha","t":"Psikologji edukimi dhe teoritë e të nxënit","a":"Ushtrime","g":"Psikologji-3BA"},{"d":1,"s":13,"e":22,"p":"Prof. Erëblir Kadriu","t":"Metodat e hulumtimit kualitativ","a":"Ligjërata","g":"Psikologji-2BA"},{"d":1,"s":23,"e":32,"p":"Prof. Albina Drançolli","t":"Gjeopolitikë e Ballkanit","a":"Ligjërata, Zgjedhore","g":"Koha e Re-2MA"},{"d":1,"s":32,"e":41,"p":"Prof. Enver Hoxhaj","t":"Histori e Diasporës Shqiptare","a":"Ligjërata, Zgjedhore","g":"Koha e Re-2MA"},{"d":2,"s":6,"e":15,"p":"Prof. Linda Hoxha","t":"Psikologji zhvillimore I","a":"Ligjërata","g":"Psikologji-1BA"},{"d":2,"s":18,"e":24,"p":"Prof. Jon Konjufca","t":"Bazat e statistikës","a":"Ushtrime","g":"Psikologji-1BA-Grupi 2"},{"d":2,"s":26,"e":35,"p":"Prof. Nuri Bexheti","t":"Histori e Diplomacisë I","a":"Ligjërata","g":"Histori-2BA"},{"d":2,"s":35,"e":44,"p":"Prof. Nuri Bexheti","t":"Histori e Artit shek. XIX-XX","a":"Ligjërata, Zgjedhore","g":"Koha e Re-2MA"},{"d":3,"s":6,"e":12,"p":"Prof. Pozita 13","t":"Intervista terapeutike","a":"Ushtrime","g":"Psikologji-2BA-Grupi 2"},{"d":3,"s":12,"e":21,"p":"Prof. Bujar Dugolli","t":"Histori Moderne Shqiptare I","a":"Ligjërata","g":"Histori-3BA"},{"d":3,"s":24,"e":33,"p":"Prof. Bujar Dugolli","t":"Histori e Sistemeve Politike","a":"Ligjërata","g":"Histori-1BA"},{"d":3,"s":33,"e":42,"p":"Prof. Skender Lutfiu","t":"Metodologji dhe teori e shkencës","a":"Ligjërata","g":"Koha e Re-1MA"},{"d":4,"s":9,"e":18,"p":"Prof. Arben Hajdari","t":"Trashëgimia kulturore e Kosovës","a":"Ligjërata, Zgjedhore","g":"Histori-3BA-Zgjedhore 2"},{"d":4,"s":19,"e":28,"p":"Prof. Arben Hajdari","t":"Shkencat Ndihmëse të Historisë","a":"Ligjërata","g":"Histori-1BA"}]},{"n":"Salla 101","l":"Salla 101","seats":112,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":4,"e":10,"p":"Prof. Pozita 12","t":"Psikologji e përgjithshme","a":"Ushtrime","g":"Psikologji-1BA-Grupi 1"},{"d":0,"s":13,"e":19,"p":"Prof. Jon Konjufca","t":"Psikologji kognitive","a":"Ushtrime","g":"Psikologji-3BA"},{"d":0,"s":19,"e":25,"p":"Prof. Jon Konjufca","t":"Psikologji diferenciale","a":"Ushtrime","g":"Psikologji-3BA"},{"d":0,"s":25,"e":31,"p":"Prof. Blerim Latifi","t":"Filozofi e shkencës","a":"Ligjërata, Zgjedhore","g":"Psikologji-2BA"},{"d":0,"s":31,"e":40,"p":"Prof. Aliriza Arënliu","t":"Psikologji edukimi dhe teoritë e të nxënit","a":"Ligjërata","g":"Psikologji-3BA"},{"d":1,"s":4,"e":13,"p":"Prof. Dashamir Bërxulli","t":"Psikologji personaliteti","a":"Ligjërata","g":"Psikologji-2BA"},{"d":1,"s":13,"e":22,"p":"Prof. Jon Konjufca","t":"Bazat e statistikës","a":"Ligjërata","g":"Psikologji-1BA"},{"d":1,"s":22,"e":28,"p":"Prof. Erëblir Kadriu","t":"Psikologji sociale I","a":"Ushtrime","g":"Psikologji-2BA-Grupi 2"},{"d":1,"s":28,"e":34,"p":"Prof. Ardian Gola","t":"Hyrje ne sociologji","a":"Ligjërata, Zgjedhore","g":"Psikologji-2BA"},{"d":1,"s":34,"e":40,"p":"Prof. Afrim Hoti","t":"Marrëdhënie Ndërkombëtare","a":"Ligjërata","g":"Filozofi Politike-2MA"},{"d":1,"s":40,"e":46,"p":"Prof. Ridvan Emini","t":"Marrëdhënie Ndërkombëtare","a":"Ushtrime","g":"Filozofi Politike-2MA"},{"d":2,"s":4,"e":13,"p":"Prof. Dashamir Bërxulli","t":"Psikologji sociale I","a":"Ligjërata","g":"Psikologji-2BA"},{"d":2,"s":14,"e":20,"p":"Prof. Erëblir Kadriu","t":"Metodat e hulumtimit kualitativ","a":"Ushtrime","g":"Psikologji-2BA-Grupi 1"},{"d":2,"s":23,"e":29,"p":"Prof. Linda Gusia","t":"Sociologjia publike","a":"Ligjërata, Zgjedhore","g":"Sociologji-3BA"},{"d":2,"s":30,"e":36,"p":"Prof. Lekë Nikollbibaj","t":"Filozofi e shkencës","a":"Ushtrime","g":"Filozofi-2BA, Psikologji-2BA"},{"d":3,"s":4,"e":13,"p":"Prof. Fitim Uka","t":"Shkrimi akademik për psikologji","a":"Ligjërata","g":"Psikologji-1BA"},{"d":3,"s":13,"e":22,"p":"Prof. Erëblir Kadriu","t":"Psikologji e përgjithshme","a":"Ligjërata","g":"Psikologji-1BA"},{"d":3,"s":26,"e":32,"p":"Prof. Bahri Gjinovci","t":"Matjet dhe testimet në sport","a":"Ligjërata","g":"Sporte"},{"d":4,"s":5,"e":11,"p":"Prof. Albert Mecini","t":"Sociologji e kulturës","a":"Ushtrime","g":"Sociologji-3BA"}]},{"n":"Salla 102","l":"Salla 102","seats":39,"smartboard":true,"whiteboard":false,"e":[{"d":1,"s":27,"e":36,"p":"Prof. Fadil Maloku","t":"Sociologji e shëndetit dhe e sëmundjes","a":"Ligjërata","g":"Sociologji-2MA"},{"d":2,"s":28,"e":34,"p":"Prof. Zamira Hyseni","t":"Psikologji zhvillimore e avancuar","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":2,"s":34,"e":40,"p":"Prof. Zamira Hyseni","t":"Menaxhimi i Arsimit","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-1MA"}]},{"n":"Salla 103","l":"Salla 103","seats":60,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":8,"e":17,"p":"Prof. Vjollca Krasniqi","t":"Gjinia dhe diversiteti","a":"Ligjërata","g":"Punë Sociale-3BA"},{"d":0,"s":20,"e":29,"p":"Prof. Vjollca Krasniqi","t":"Të drejtat e njeriut","a":"Ligjërata","g":"Punë Sociale-1BA"},{"d":0,"s":29,"e":35,"p":"Prof. Miranda Thaqi-Gashi","t":"Hyrje në punë sociale","a":"Ushtrime","g":"Punë Sociale-1BA"},{"d":0,"s":35,"e":41,"p":"Prof. Arsim Canolli","t":"Shteti kombi dhe trashëgimia kulturore","a":"Ligjërata, Zgjedhore","g":"Trashëgimi Kulturore-1MA"},{"d":1,"s":4,"e":10,"p":"Prof. Fadil Maloku","t":"Sociologji e globalizmit","a":"Ligjërata, Zgjedhore","g":"Sociologji-3BA"},{"d":1,"s":10,"e":16,"p":"Prof. Florim Gallopeni","t":"Testimi vlerësimi dhe diagnostikimi në psikologjinë klinike","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":1,"s":16,"e":19,"p":"Prof. Leonora Bajrami","t":"Të drejtat e njeriut dhe pakicat","a":"Ushtrime, Zgjedhore","g":"Shkenca Politike-2BA"},{"d":1,"s":19,"e":25,"p":"Prof. Lirika Demiri","t":"Sociologjia publike","a":"Ushtrime, Zgjedhore","g":"Sociologji-3BA"},{"d":1,"s":26,"e":35,"p":"Prof. Agnesa Haxhiu","t":"Praktikumi sociologjik","a":"Ushtrime","g":"Sociologji-2BA"},{"d":1,"s":35,"e":41,"p":"Prof. Bujar Thaqi","t":"Komunikimi profesional","a":"Ligjërata, Zgjedhore","g":"Punë Sociale-3BA-Zgjedhore 1"},{"d":1,"s":41,"e":47,"p":"Prof. Rina Kadiri","t":"Komunikimi profesional","a":"Ushtrime, Zgjedhore","g":"Punë Sociale-3BA-Zgjedhore 1"},{"d":2,"s":4,"e":10,"p":"Prof. Lekë Nikollbibaj","t":"Filozofi analitike","a":"Ushtrime, Zgjedhore","g":"Filozofi-3BA"},{"d":2,"s":10,"e":16,"p":"Prof. Kaltrina Kelmendi","t":"Psikologjia e familjes","a":"Ligjërata, Zgjedhore","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":2,"s":16,"e":22,"p":"Prof. Zamira Hyseni","t":"Shëndeti mendor në komunitet","a":"Ligjërata, Zgjedhore","g":"Psikologji Klinike dhe Komuniteti-2MA"},{"d":2,"s":28,"e":34,"p":"Prof. Hasnije Ilazi","t":"Histori e filozofisë III - Idealizmi klasik gjerman","a":"Ligjërata","g":"Filozofi-3BA"},{"d":2,"s":34,"e":40,"p":"Prof. Edin Lahi","t":"Sjellja njerëzore dhe mjedisi social","a":"Ushtrime, Zgjedhore","g":"Punë Sociale-2BA"},{"d":2,"s":41,"e":47,"p":"Prof. Rina Kadiri","t":"Aftësitë e kufizuara: Studime kritike","a":"Ushtrime","g":"Punë Sociale-3BA"},{"d":3,"s":4,"e":10,"p":"Prof. Edin Lahi","t":"Të drejtat e njeriut","a":"Ushtrime","g":"Punë Sociale-1BA"},{"d":3,"s":10,"e":19,"p":"Prof. Njomza Llullaku","t":"Hyrje në psikologji","a":"Ligjërata","g":"Punë Sociale-1BA"},{"d":3,"s":20,"e":26,"p":"Prof. Sefedin Rahimi","t":"Legjislacioni arkivor","a":"Ligjërata, Zgjedhore","g":"Arkivistikë-1MA"},{"d":3,"s":26,"e":32,"p":"Prof. Sefedin Rahimi","t":"Legjislacioni arkivor","a":"Ushtrime, Zgjedhore","g":"Arkivistikë-1MA"},{"d":3,"s":34,"e":40,"p":"Prof. Artan Mustafa","t":"Temat kryesore dhe metodat në Filozofi Politike","a":"Ligjërata","g":"Filozofi Politike-1MA"},{"d":3,"s":40,"e":46,"p":"Prof. Valon Leci","t":"Teoritë filozofike të drejtësisë","a":"Ligjërata","g":"Filozofi Politike-1MA"}]},{"n":"Salla 105","l":"Salla 105","seats":61,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":17,"e":23,"p":"Prof. Albert Mecini","t":"Sociologji e identitetit","a":"Ushtrime","g":"Sociologji-3BA"},{"d":0,"s":26,"e":32,"p":"Prof. Bleona Kurteshi","t":"Sociologji e globalizmit","a":"Ushtrime, Zgjedhore","g":"Sociologji-3BA"},{"d":0,"s":34,"e":40,"p":"Prof. Blerim Latifi","t":"Etika dhe Politika","a":"Ligjërata","g":"Filozofi Politike-1MA"},{"d":1,"s":4,"e":13,"p":"Prof. Avdyl Gashi","t":"Hyrje në sociologji","a":"Ligjërata","g":"Punë Sociale-1BA"},{"d":1,"s":13,"e":22,"p":"Prof. Zanita Halimi","t":"Muzetë dhe ekspozimi i kulturës","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":1,"s":24,"e":30,"p":"Prof. Jon Konjufca","t":"Bazat e statistikës","a":"Ushtrime","g":"Psikologji-1BA-Grupi 1"},{"d":1,"s":30,"e":39,"p":"Prof. Tahir Latifi","t":"Kujtesa kolektive","a":"Ligjërata","g":"Trashëgimi Kulturore-1MA"},{"d":1,"s":39,"e":45,"p":"Prof. Sedat Baraliu","t":"Peizazhet kulturore","a":"Ligjërata, Zgjedhore","g":"Trashëgimi Kulturore-1MA"},{"d":2,"s":0,"e":6,"p":"Prof. Dardana Fetahu","t":"Etika në psikologji","a":"Ushtrime","g":"Psikologji-1BA-Grupi 1"},{"d":2,"s":6,"e":15,"p":"Prof. Artan Krasniqi","t":"Sociologji e identitetit","a":"Ligjërata","g":"Sociologji-3BA"},{"d":2,"s":16,"e":22,"p":"Prof. Lirika Demiri","t":"Sociologji urbane","a":"Ushtrime","g":"Sociologji-2BA"},{"d":2,"s":22,"e":28,"p":"Prof. Erëblir Kadriu","t":"Psikologji sociale I","a":"Ushtrime","g":"Psikologji-2BA-Grupi 1"},{"d":2,"s":28,"e":34,"p":"Prof. Edin Lahi","t":"Socializmi dhe integrimi","a":"Ushtrime, Zgjedhore","g":"Punë Sociale-2BA"},{"d":2,"s":34,"e":40,"p":"Prof. Labinot Kelmendi","t":"Filozofi e mediave","a":"Ligjërata, Zgjedhore","g":"Filozofi Politike-2MA"},{"d":3,"s":3,"e":9,"p":"Prof. Erëblir Kadriu","t":"Dinamikat dhe intervenimet në grup","a":"Ligjërata, Zgjedhore","g":"Psikologji-3BA"},{"d":3,"s":10,"e":13,"p":"Prof. Erëblir Kadriu","t":"Dinamikat dhe intervenimet në grup","a":"Ushtrime, Zgjedhore","g":"Psikologji-3BA"},{"d":3,"s":13,"e":19,"p":"Prof. Nehat Sadiku","t":"Filozofi e teknologjisë","a":"Ushtrime","g":"Filozofi-1BA"},{"d":3,"s":22,"e":28,"p":"Prof. Natyra Agani","t":"Psikologji zhvillimore I","a":"Ushtrime","g":"Psikologji-1BA-Grupi 2"},{"d":3,"s":28,"e":34,"p":"Prof. Valon Leci","t":"Filozofi e të drejtave të njeriut","a":"Ligjërata, Zgjedhore","g":"Filozofi Politike-2MA"},{"d":4,"s":20,"e":26,"p":"Prof. Artan Krasniqi","t":"Sociologji e punës","a":"Ligjërata","g":"Sociologji-2BA"}]},{"n":"Salla 106","l":"Salla 106","seats":46,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":4,"e":10,"p":"Prof. Zenun Halili","t":"Politika ne Lindjen e Mesme","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":0,"s":10,"e":16,"p":"Prof. Kristë Shtufi","t":"Logjikë deduktive","a":"Ligjërata","g":"Filozofi-1BA"},{"d":0,"s":16,"e":25,"p":"Prof. Bardhok Bashota","t":"Teoritë e Marrëdhënieve Ndërkombëtare","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":0,"s":28,"e":34,"p":"Prof. Ridvan Emini","t":"Teoritë e Kushtetutshmërisë","a":"Ushtrime","g":"Filozofi Politike-2MA"},{"d":0,"s":34,"e":43,"p":"Prof. Bardhok Bashota","t":"Teoritë dhe Analiza e Marrëdhënieve Ndërkombëtare","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-1MA"},{"d":1,"s":4,"e":10,"p":"Prof. Pozita 13","t":"Shkrimi akademik për psikologji","a":"Ushtrime","g":"Psikologji-1BA-Grupi 1"},{"d":1,"s":10,"e":19,"p":"Prof. Shemsi Krasniqi","t":"Sociologji e kulturës","a":"Ligjërata","g":"Sociologji-3BA"},{"d":1,"s":20,"e":26,"p":"Prof. Edin Lahi","t":"Migrimi dhe kthimi","a":"Ushtrime, Zgjedhore","g":"Punë Sociale-3BA-Zgjedhore 2"},{"d":1,"s":26,"e":32,"p":"Prof. Blerim Latifi","t":"Konceptet filozofike të lirisë","a":"Ligjërata, Zgjedhore","g":"Filozofi-3BA"},{"d":1,"s":32,"e":41,"p":"Prof. Ibrahim Gashi","t":"Histori e Marrëdhënieve Ndërkombëtare","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-1MA"},{"d":2,"s":6,"e":12,"p":"Prof. Edin Lahi","t":"Hyrje në sociologji","a":"Ushtrime","g":"Punë Sociale-1BA"},{"d":2,"s":13,"e":19,"p":"Prof. Taulant Gashi","t":"Etikë I","a":"Ushtrime","g":"Filozofi-2BA"},{"d":2,"s":19,"e":28,"p":"Prof. Rita Selimi","t":"Puna sociale me persona në konflikt me ligjin","a":"Ligjërata","g":"Punë Sociale-3BA"},{"d":2,"s":28,"e":37,"p":"Prof. Artan Mustafa","t":"Metodat e Hulumtimit dhe Analiza","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-1MA"},{"d":2,"s":40,"e":46,"p":"Prof. Labinot Kelmendi","t":"Foucault: Dija dhe Pushteti","a":"Ligjërata","g":"Filozofi Politike-2MA"},{"d":3,"s":4,"e":10,"p":"Prof. Oktaj Hasani","t":"Histori Bashkëkohore Shqiptare I","a":"Ushtrime","g":"Histori-3BA"},{"d":3,"s":20,"e":26,"p":"Prof. Edin Lahi","t":"Hulumtimet kualitative","a":"Ushtrime","g":"Punë Sociale-2BA"},{"d":3,"s":28,"e":34,"p":"Prof. Edin Lahi","t":"Puna me të rinjtë","a":"Ushtrime","g":"Punë Sociale-2BA"},{"d":4,"s":10,"e":16,"p":"Prof. Nehat Sadiku","t":"Histori e filozofisë III - Idealizmi klasik gjerman","a":"Ushtrime","g":"Filozofi-3BA"},{"d":4,"s":19,"e":25,"p":"Prof. Taulant Gashi","t":"Hyrje në filozofi","a":"Ushtrime","g":"Filozofi-1BA"}]},{"n":"Salla 108","l":"Salla 108","seats":17,"smartboard":false,"whiteboard":false,"e":[{"d":0,"s":6,"e":12,"p":"Prof. Bubulinë Syla","t":"Migrimi dhe siguria sociale","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":0,"s":12,"e":18,"p":"Prof. Ganimete Zogaj","t":"Muzetë dhe ekspozimi i kulturës","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":1,"s":4,"e":13,"p":"Prof. Ilir Culaj","t":"Hyrje në arkeologji","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":1,"s":13,"e":19,"p":"Prof. Ilir Culaj","t":"Hyrje në arkeologji","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":1,"s":19,"e":28,"p":"Prof. Ilir Culaj","t":"Histori e qytetërimeve","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":1,"s":28,"e":34,"p":"Prof. Durim Abdullahu","t":"Menaxhimi i trashëgimisë kulturore","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":1,"s":34,"e":40,"p":"Prof. Leonora Bajrami","t":"E drejta Ndërkombëtare Publike","a":"Ushtrime","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":2,"s":4,"e":13,"p":"Prof. Durim Abdullahu","t":"Hyrje në shkrimin akademik","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":2,"s":16,"e":25,"p":"Prof. Zanita Halimi","t":"Hyrje në antropologji","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":2,"s":29,"e":35,"p":"Prof. Oktaj Hasani","t":"Histori e Mendimit Politik Modern","a":"Ushtrime","g":"Koha e Re-2MA"},{"d":3,"s":4,"e":13,"p":"Prof. Durim Abdullahu","t":"Menaxhimi i trashëgimisë kulturore","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":3,"s":20,"e":26,"p":"Prof. Durim Abdullahu","t":"Histori e qytetërimeve","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":3,"s":26,"e":32,"p":"Prof. Durim Abdullahu","t":"Hyrje në shkrimin akademik","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":3,"s":32,"e":41,"p":"Prof. Sedat Baraliu","t":"Praktikat e menaxhimit të trashëgimisë kulturore","a":"Ligjërata","g":"Trashëgimi Kulturore-1MA"}]},{"n":"Salla 109","l":"Salla 109","seats":61,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":5,"e":14,"p":"Prof. Shemsi Krasniqi","t":"Praktikumi sociologjik","a":"Ligjërata","g":"Sociologji-2BA"},{"d":0,"s":16,"e":22,"p":"Prof. Pozita 12","t":"Psikologji personaliteti","a":"Ushtrime","g":"Psikologji-2BA-Grupi 2"},{"d":0,"s":25,"e":31,"p":"Prof. Pozita 13","t":"Shkrimi akademik për psikologji","a":"Ushtrime","g":"Psikologji-1BA-Grupi 2"},{"d":0,"s":33,"e":42,"p":"Prof. Bujar Thaqi","t":"Mirëqenia e fëmijëve","a":"Ligjërata","g":"Punë Sociale-3BA"},{"d":1,"s":2,"e":8,"p":"Prof. Pozita 12","t":"Zhvillimi dhe zbatimi i intervenimeve parandaluese në shkolla","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":1,"s":9,"e":18,"p":"Prof. Njomza Llullaku","t":"Hyrje në politikat sociale","a":"Ligjërata","g":"Punë Sociale-2BA"},{"d":1,"s":18,"e":24,"p":"Prof. Avdyl Gashi","t":"Socializmi dhe integrimi","a":"Ligjërata, Zgjedhore","g":"Punë Sociale-2BA"},{"d":1,"s":26,"e":32,"p":"Prof. Lirika Demiri","t":"Popullsia dhe migrimet","a":"Ushtrime","g":"Sociologji-3BA"},{"d":1,"s":32,"e":38,"p":"Prof. Astrit Salihu","t":"Arti dhe Politika","a":"Ligjërata","g":"Filozofi Politike-1MA"},{"d":2,"s":8,"e":17,"p":"Prof. Njomza Llullaku","t":"Këshillimi psiko-social","a":"Ligjërata","g":"Punë Sociale-2BA"},{"d":2,"s":21,"e":27,"p":"Prof. Blerim Latifi","t":"Filozofi e Iluminizmit","a":"Ligjërata, Zgjedhore","g":"Filozofi-2BA"},{"d":2,"s":27,"e":33,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze I","a":"Ushtrime, Zgjedhore","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":2,"s":33,"e":36,"p":"Prof. Pozita 12","t":"Metoda hulumtimi të avancuara","a":"Ushtrime","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":2,"s":36,"e":42,"p":"Prof. Gentrit Smakaj","t":"Mbrojtja e trashëgimisë arkivore","a":"Ushtrime, Zgjedhore","g":"Arkivistikë-1MA"},{"d":3,"s":4,"e":10,"p":"Prof. Taulant Gashi","t":"Filozofi e Iluminizmit","a":"Ushtrime, Zgjedhore","g":"Filozofi-2BA"},{"d":3,"s":10,"e":19,"p":"Prof. Zanita Halimi","t":"Antropologji vizuele","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":3,"s":19,"e":28,"p":"Prof. Lumnije Kadriu","t":"Antropologji e gjinisë","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":3,"s":28,"e":34,"p":"Prof. Hasnije Ilazi","t":"Etikë I","a":"Ligjërata","g":"Filozofi-2BA"},{"d":3,"s":34,"e":40,"p":"Prof. Miranda Thaqi-Gashi","t":"Këshillimi psiko-social","a":"Ushtrime","g":"Punë Sociale-2BA"},{"d":4,"s":14,"e":20,"p":"Prof. Hasnije Ilazi","t":"Filozofi sociale","a":"Ligjërata, Zgjedhore","g":"Sociologji-2BA"}]},{"n":"Salla 114","l":"Salla 114","seats":59,"smartboard":false,"whiteboard":false,"e":[{"d":0,"s":8,"e":14,"p":"Prof. Lumnije Kadriu","t":"Popullsia dhe migrimet","a":"Ligjërata","g":"Sociologji-3BA"},{"d":0,"s":28,"e":34,"p":"Prof. Lekë Nikollbibaj","t":"Arti dhe Politika","a":"Ushtrime","g":"Filozofi Politike-1MA"},{"d":0,"s":34,"e":40,"p":"Prof. Afrim Hoti","t":"Teoritë e Kushtetutshmërisë","a":"Ligjërata","g":"Filozofi Politike-2MA"},{"d":0,"s":40,"e":46,"p":"Prof. Lekë Nikollbibaj","t":"Temat kryesore dhe metodat në Filozofi Politike","a":"Ushtrime","g":"Filozofi Politike-1MA"},{"d":1,"s":7,"e":16,"p":"Prof. Muhamet Gllogjani","t":"Histori Botërore Mesjetare I","a":"Ligjërata","g":"Histori-2BA"},{"d":1,"s":16,"e":22,"p":"Prof. Natyra Agani","t":"Etika në psikologji","a":"Ligjërata, Zgjedhore","g":"Psikologji-3BA"},{"d":1,"s":22,"e":28,"p":"Prof. Pozita 12","t":"Psikologji e përgjithshme","a":"Ushtrime","g":"Psikologji-1BA-Grupi 2"},{"d":1,"s":28,"e":37,"p":"Prof. Vjollca Krasniqi","t":"Hulumtimet kualitative","a":"Ligjërata","g":"Punë Sociale-2BA"},{"d":1,"s":38,"e":44,"p":"Prof. Nehat Sadiku","t":"Teoritë filozofike të drejtësisë","a":"Ushtrime","g":"Filozofi Politike-1MA"},{"d":2,"s":4,"e":10,"p":"Prof. Sedat Baraliu","t":"Teoritë dhe praktikat e konservimit","a":"Ligjërata, Zgjedhore","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":2,"s":10,"e":16,"p":"Prof. Sedat Baraliu","t":"Teoritë dhe praktikat e konservimit","a":"Ushtrime, Zgjedhore","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":2,"s":18,"e":24,"p":"Prof. Natyra Agani","t":"Çrregullimet psikologjike te fëmijët dhe adoleshentët","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":2,"s":24,"e":30,"p":"Prof. Liridona Jemini","t":"Psikologjia e Artit","a":"Ligjërata","g":"Arte"},{"d":2,"s":30,"e":36,"p":"Prof. Blerim Latifi","t":"Hyrje në ideologjitë moderne","a":"Ligjërata","g":"Filozofi Politike-1MA"},{"d":2,"s":36,"e":39,"p":"Prof. Pozita 13","t":"Teoritë e ndërhyrjes së komunitetit","a":"Ushtrime","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":3,"s":9,"e":15,"p":"Prof. Mytaher Haskuka","t":"Analiza dhe modifikimi i sjelljes","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":3,"s":15,"e":21,"p":"Prof. Elsa Krasniqi","t":"Mediet dhe politika","a":"Ushtrime","g":"Shkenca Politike-2BA"},{"d":3,"s":22,"e":28,"p":"Prof. Erëblir Kadriu","t":"Metodat e hulumtimit kualitativ","a":"Ushtrime","g":"Psikologji-2BA-Grupi 2"},{"d":3,"s":28,"e":34,"p":"Prof. Miranda Thaqi-Gashi","t":"Hyrje në psikologji","a":"Ushtrime","g":"Punë Sociale-1BA"},{"d":3,"s":34,"e":40,"p":"Prof. Ridvan Emini","t":"Filozofi e të drejtave të njeriut","a":"Ushtrime, Zgjedhore","g":"Filozofi Politike-2MA"},{"d":3,"s":40,"e":46,"p":"Prof. Ridvan Emini","t":"Filozofi e mediave","a":"Ushtrime, Zgjedhore","g":"Filozofi Politike-2MA"}]},{"n":"Salla 128","l":"Salla 128","seats":70,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":4,"e":13,"p":"Prof. Avdyl Gashi","t":"Shkrim akademik","a":"Ligjërata","g":"Punë Sociale-1BA"},{"d":0,"s":18,"e":24,"p":"Prof. Avdyl Gashi","t":"Sjellja njerëzore dhe mjedisi social","a":"Ligjërata, Zgjedhore","g":"Punë Sociale-2BA"},{"d":0,"s":24,"e":33,"p":"Prof. Astrit Salihu","t":"Hyrje në filozofi","a":"Ligjërata","g":"Filozofi-1BA"},{"d":0,"s":36,"e":39,"p":"Prof. Pozita 12","t":"Psikopatologji e avancuar","a":"Ushtrime","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":1,"s":8,"e":17,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze për filozofi","a":"Ushtrime","g":"Filozofi-1BA"},{"d":1,"s":19,"e":28,"p":"Prof. Rita Selimi","t":"Hyrje në punë sociale","a":"Ligjërata","g":"Punë Sociale-1BA"},{"d":1,"s":28,"e":34,"p":"Prof. Nehat Sadiku","t":"Foucault: Dija dhe Pushteti","a":"Ushtrime","g":"Filozofi Politike-2MA"},{"d":1,"s":34,"e":40,"p":"Prof. Adile Shaqiri","t":"Migrimi dhe kthimi","a":"Ligjërata, Zgjedhore","g":"Punë Sociale-3BA-Zgjedhore 2"},{"d":2,"s":4,"e":10,"p":"Prof. Fitim Uka","t":"Çrregullimet psikologjike te fëmijët dhe adoleshentët","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-1MA, Psikologji Klinike dhe Komuniteti-2MA"},{"d":2,"s":10,"e":16,"p":"Prof. Linda Gusia","t":"Sociologji urbane","a":"Ligjërata","g":"Sociologji-2BA"},{"d":2,"s":17,"e":23,"p":"Prof. Edin Lahi","t":"Hyrje në politikat sociale","a":"Ushtrime","g":"Punë Sociale-2BA"},{"d":2,"s":28,"e":34,"p":"Prof. Miranda Thaqi-Gashi","t":"Puna sociale me persona në konflikt me ligjin","a":"Ushtrime","g":"Punë Sociale-3BA"},{"d":2,"s":34,"e":40,"p":"Prof. Miranda Thaqi-Gashi","t":"Mirëqenia e fëmijëve","a":"Ushtrime","g":"Punë Sociale-3BA"},{"d":3,"s":11,"e":20,"p":"Prof. Rita Selimi","t":"Puna me të rinjtë","a":"Ligjërata","g":"Punë Sociale-2BA"},{"d":3,"s":27,"e":33,"p":"Prof. Agnesa Haxhiu","t":"Sociologji e punës","a":"Ushtrime","g":"Sociologji-2BA"},{"d":3,"s":33,"e":42,"p":"Prof. Adile Shaqiri","t":"Aftësitë e kufizuara: Studime kritike","a":"Ligjërata","g":"Punë Sociale-3BA"},{"d":3,"s":42,"e":48,"p":"Prof. Rina Kadiri","t":"Gjinia dhe diversiteti","a":"Ushtrime","g":"Punë Sociale-3BA"},{"d":4,"s":4,"e":10,"p":"Prof. Bubulinë Syla","t":"Hyrje në antropologji","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":4,"s":10,"e":16,"p":"Prof. Bubulinë Syla","t":"Hyrje në trashëgimi kulturore","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-1BA"},{"d":4,"s":17,"e":23,"p":"Prof. Bubulinë Syla","t":"Teoritë antropologjike","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":4,"s":23,"e":29,"p":"Prof. Bubulinë Syla","t":"Metodat dhe teknikat e hulumtimit","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-2BA"}]},{"n":"Salla 201","l":"Salla 201","seats":114,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":4,"e":10,"p":"Prof. Artan Mustafa","t":"Shkrim akademik dhe mendim kritik","a":"Ligjërata","g":"Shkenca Politike-1BA"},{"d":0,"s":11,"e":17,"p":"Prof. Butrint Berisha","t":"Shkrim akademik dhe mendim kritik","a":"Ushtrime","g":"Shkenca Politike-1BA"},{"d":0,"s":18,"e":27,"p":"Prof. Zenun Halili","t":"Sistemi politik i Kosovës","a":"Ligjërata","g":"Shkenca Politike-1BA"},{"d":0,"s":27,"e":33,"p":"Prof. Endrit Temaj","t":"Antropologji sociale","a":"Ushtrime, Zgjedhore","g":"Sociologji-1BA"},{"d":0,"s":34,"e":40,"p":"Prof. Elsa Krasniqi","t":"Sistemi politik i Kosovës","a":"Ushtrime","g":"Shkenca Politike-1BA"},{"d":0,"s":40,"e":46,"p":"Prof. Labinot Kelmendi","t":"Mbi Konceptin e Communitas dhe Immunitas","a":"Ligjërata, Zgjedhore","g":"Filozofi Politike-2MA"},{"d":1,"s":7,"e":16,"p":"Prof. Artan Mustafa","t":"Metodat kualitative dhe kuantitative në shkencën politike","a":"Ligjërata","g":"Shkenca Politike-2BA"},{"d":1,"s":17,"e":23,"p":"Prof. Ardian Gola","t":"Shkrimi akademik","a":"Ligjërata","g":"Sociologji-1BA"},{"d":1,"s":24,"e":30,"p":"Prof. Dashamir Bërxulli","t":"Psikologji sociale","a":"Ligjërata, Zgjedhore","g":"Sociologji-1BA"},{"d":1,"s":32,"e":41,"p":"Prof. Adem Beha","t":"Hyrje në shkencën politike","a":"Ligjërata","g":"Shkenca Politike-1BA"},{"d":1,"s":41,"e":47,"p":"Prof. Lekë Nikollbibaj","t":"Epistemologjia e shkencave shoqërore","a":"Ushtrime","g":"Sociologji-1MA"},{"d":2,"s":4,"e":7,"p":"Prof. Lirije Palushi","t":"Historia botërore bashkëkohore","a":"Ushtrime, Zgjedhore","g":"Shkenca Politike-2BA"},{"d":2,"s":8,"e":14,"p":"Prof. Sejdi Rexhepi","t":"Makroekonomi","a":"Ligjërata","g":"Shkenca Politike-1BA"},{"d":2,"s":14,"e":17,"p":"Prof. Sejdi Rexhepi","t":"Makroekonomi","a":"Ushtrime","g":"Shkenca Politike-1BA"},{"d":2,"s":18,"e":24,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze","a":"Ligjërata","g":"Shkenca Politike-1BA"},{"d":2,"s":24,"e":27,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze I","a":"Ushtrime","g":"Shkenca Politike-1BA"},{"d":2,"s":27,"e":33,"p":"Prof. Gëzim Selaci","t":"Struktura dhe ndryshimet sociale","a":"Ligjërata","g":"Sociologji-1BA"},{"d":2,"s":34,"e":37,"p":"Prof. Dardana Fetahu","t":"Praktikum II","a":"Ushtrime","g":"Psikologji Klinike dhe Komuniteti-2MA"},{"d":2,"s":37,"e":40,"p":"Prof. Dardana Fetahu","t":"Etika në psikologji","a":"Ushtrime, Zgjedhore","g":"Psikologji-3BA"},{"d":3,"s":4,"e":13,"p":"Prof. Afrim Hoti","t":"E drejta Ndërkombëtare Publike","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":3,"s":18,"e":27,"p":"Prof. Kaltrina Kelmendi","t":"Psikologji diferenciale","a":"Ligjërata","g":"Psikologji-3BA"},{"d":3,"s":27,"e":36,"p":"Prof. Linda Gusia","t":"Hyrje në sociologji","a":"Ligjërata","g":"Sociologji-1BA"},{"d":3,"s":36,"e":45,"p":"Prof. Adem Beha","t":"Studime bashkëkohore mbi Sigurinë","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-1MA"},{"d":4,"s":1,"e":7,"p":"Prof. Shkurtë Bajgora","t":"Psikologji sociale","a":"Ushtrime, Zgjedhore","g":"Sociologji-1BA"},{"d":4,"s":7,"e":16,"p":"Prof. Artan Krasniqi","t":"Metodat kuantitative në Sociologji","a":"Ligjërata","g":"Sociologji-1BA"},{"d":4,"s":18,"e":24,"p":"Prof. Arsim Canolli","t":"Antropologji sociale","a":"Ligjërata, Zgjedhore","g":"Sociologji-1BA"}]},{"n":"Salla 202","l":"Salla 202","seats":56,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":7,"e":13,"p":"Prof. Sejdi Rexhepi","t":"Financat publike","a":"Ligjërata, Zgjedhore","g":"Administrim Publik-3BA"},{"d":0,"s":13,"e":16,"p":"Prof. Sejdi Rexhepi","t":"Financat publike","a":"Ushtrime, Zgjedhore","g":"Administrim Publik-3BA"},{"d":0,"s":17,"e":23,"p":"Prof. Lekë Nikollbibaj","t":"Logjikë deduktive","a":"Ushtrime","g":"Filozofi-1BA"},{"d":0,"s":23,"e":29,"p":"Prof. Natyra Agani","t":"Psikologji zhvillimore I","a":"Ushtrime","g":"Psikologji-1BA-Grupi 1"},{"d":0,"s":32,"e":35,"p":"Prof. Pozita 12","t":"Testimi vlerësimi dhe diagnostikimi në psikologjinë klinike","a":"Ushtrime","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":0,"s":37,"e":46,"p":"Prof. Mexhit Shaqiri","t":"Lëvizjet shoqërore dhe protesta","a":"Ligjërata","g":"Sociologji-2MA"},{"d":1,"s":4,"e":10,"p":"Prof. Dorajet Imeri","t":"Analizë e politikës së jashtme","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":1,"s":10,"e":16,"p":"Prof. Dorajet Imeri","t":"Analizë e politikës së jashtme","a":"Ushtrime","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":1,"s":16,"e":19,"p":"Prof. Florim Gallopeni","t":"Praktikum II","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-2MA"},{"d":1,"s":19,"e":25,"p":"Prof. Lirije Palushi","t":"Politikat Publike","a":"Ushtrime","g":"Administrim Publik-3BA"},{"d":1,"s":27,"e":33,"p":"Prof. Viona Rashica","t":"Teoritë e Marrëdhënieve Ndërkombëtare","a":"Ushtrime","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":1,"s":36,"e":42,"p":"Prof. Agnesa Haxhiu","t":"Lëvizjet shoqërore dhe protesta","a":"Ushtrime","g":"Sociologji-2MA"},{"d":2,"s":4,"e":13,"p":"Prof. Dorajet Imeri","t":"Partitë politike zgjedhjet dhe demokracia","a":"Ligjërata","g":"Administrim Publik-3BA"},{"d":2,"s":13,"e":19,"p":"Prof. Lirije Palushi","t":"Politikë krahasimore e vendeve të Ballkanit","a":"Ushtrime","g":"Shkenca Politike-2BA"},{"d":2,"s":19,"e":25,"p":"Prof. Bekim Baliqi","t":"Politikat Publike","a":"Ligjërata","g":"Administrim Publik-3BA"},{"d":2,"s":25,"e":28,"p":"Prof. Nehat Sadiku","t":"Histori e filozofisë politike","a":"Ushtrime, Zgjedhore","g":"Shkenca Politike-2BA"},{"d":2,"s":28,"e":34,"p":"Prof. Taulant Gashi","t":"Mbi Konceptin e Communitas dhe Immunitas","a":"Ushtrime, Zgjedhore","g":"Filozofi Politike-2MA"},{"d":2,"s":38,"e":44,"p":"Prof. Linda Gusia","t":"Sociologji e arsimit","a":"Ligjërata, Zgjedhore","g":"Sociologji-2MA"},{"d":3,"s":8,"e":14,"p":"Prof. Ibrahim Gashi","t":"Historia botërore bashkëkohore","a":"Ligjërata, Zgjedhore","g":"Shkenca Politike-2BA"},{"d":3,"s":15,"e":21,"p":"Prof. Anton Vukpalaj","t":"Qeverisja dhe shteti","a":"Ligjërata, Zgjedhore","g":"Administrim Publik-3BA"},{"d":3,"s":21,"e":24,"p":"Prof. Viona Rashica","t":"Politika ne Lindjen e Mesme","a":"Ushtrime","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":3,"s":24,"e":30,"p":"Prof. Ardian Kastrati","t":"Administratë Publike","a":"Ushtrime","g":"Administrim Publik-3BA"},{"d":3,"s":30,"e":36,"p":"Prof. Ardian Kastrati","t":"Mediet dhe politika","a":"Ligjërata","g":"Shkenca Politike-2BA"},{"d":3,"s":36,"e":45,"p":"Prof. Ardian Kastrati","t":"Administratë Publike","a":"Ligjërata","g":"Administrim Publik-3BA"},{"d":4,"s":4,"e":10,"p":"Prof. Taulant Gashi","t":"Antropologji filozofike","a":"Ushtrime","g":"Filozofi-3BA"},{"d":4,"s":11,"e":20,"p":"Prof. Anton Vukpalaj","t":"Politikë krahasimore e vendeve të Ballkanit","a":"Ligjërata","g":"Shkenca Politike-2BA"}]},{"n":"Salla 203A","l":"Salla 203A","seats":27,"smartboard":true,"whiteboard":false,"e":[{"d":0,"s":18,"e":24,"p":"Prof. Bleona Kurteshi","t":"Shkrimi akademik","a":"Ushtrime","g":"Sociologji-1BA-Grupi 2"},{"d":0,"s":26,"e":29,"p":"Prof. Lirije Palushi","t":"Politika e vendeve në zhvillim","a":"Ushtrime, Zgjedhore","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":0,"s":32,"e":38,"p":"Prof. Bleona Kurteshi","t":"Mediat dhe shoqëria","a":"Ushtrime, Zgjedhore","g":"Sociologji-1MA-Zgjedhore 1"},{"d":0,"s":40,"e":46,"p":"Prof. Afrim Hoti","t":"Të Drejtat e njeriut dhe pakicat në Europën Juglindor","a":"Ligjërata, Zgjedhore","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-2MA"},{"d":1,"s":4,"e":10,"p":"Prof. Lirije Palushi","t":"Partitë politike zgjedhjet dhe demokracia","a":"Ushtrime","g":"Administrim Publik-3BA-Grupi 2"},{"d":1,"s":10,"e":16,"p":"Prof. Lirika Demiri","t":"Struktura dhe ndryshimet sociale","a":"Ushtrime","g":"Sociologji-1BA"},{"d":1,"s":17,"e":20,"p":"Prof. Taulant Gashi","t":"Shkrim akademik","a":"Ushtrime","g":"Filozofi-1BA"},{"d":1,"s":20,"e":26,"p":"Prof. Butrint Berisha","t":"Metodat kualitative dhe kuantitative në shkencën politike","a":"Ushtrime","g":"Shkenca Politike-2BA-Grupi 2"},{"d":1,"s":27,"e":33,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze I","a":"Ligjërata, Zgjedhore","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":1,"s":34,"e":37,"p":"Prof. Dardana Fetahu","t":"Psikologjia e shëndetit dhe mirëqenies","a":"Ushtrime","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":2,"s":13,"e":19,"p":"Prof. Dorajet Imeri","t":"Globalizmi dhe Integrimet Rajonale","a":"Ligjërata, Zgjedhore","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":2,"s":19,"e":25,"p":"Prof. Ganimete Zogaj","t":"Antropologji vizuele","a":"Ushtrime","g":"Antropologji dhe Trashëgimi Kulturore-2BA"},{"d":2,"s":26,"e":32,"p":"Prof. Lirije Palushi","t":"Partitë politike zgjedhjet dhe demokracia","a":"Ushtrime","g":"Administrim Publik-3BA-Grupi 1"},{"d":2,"s":32,"e":41,"p":"Prof. Bekim Baliqi","t":"Qeverisja Globale","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-2MA"},{"d":3,"s":15,"e":21,"p":"Prof. Zenun Halili","t":"Politika e vendeve në zhvillim","a":"Ligjërata, Zgjedhore","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":3,"s":21,"e":27,"p":"Prof. Afrim Hoti","t":"Të drejtat e njeriut dhe pakicat","a":"Ligjërata, Zgjedhore","g":"Shkenca Politike-2BA"},{"d":3,"s":28,"e":34,"p":"Prof. Taulant Gashi","t":"Etika dhe Politika","a":"Ushtrime","g":"Filozofi Politike-1MA"},{"d":3,"s":38,"e":44,"p":"Prof. Bleona Kurteshi","t":"Sociologji e arsimit","a":"Ushtrime, Zgjedhore","g":"Sociologji-2MA"}]},{"n":"Salla 203B","l":"Salla 203B","seats":30,"smartboard":false,"whiteboard":false,"e":[{"d":0,"s":28,"e":37,"p":"Prof. Tahir Latifi","t":"Migrimi dhe diaspora","a":"Ligjërata","g":"Sociologji-2MA"},{"d":1,"s":8,"e":14,"p":"Prof. Kristë Shtufi","t":"Filozofi analitike","a":"Ligjërata, Zgjedhore","g":"Filozofi-3BA"},{"d":1,"s":14,"e":20,"p":"Prof. Nehat Sadiku","t":"Debatet mbi globalizmin","a":"Ushtrime, Zgjedhore","g":"Filozofi-2BA"},{"d":1,"s":20,"e":26,"p":"Prof. Valon Leci","t":"Filozofi politike II","a":"Ligjërata","g":"Filozofi-2BA"},{"d":1,"s":26,"e":32,"p":"Prof. Butrint Berisha","t":"Metodat kualitative dhe kuantitative në shkencën politike","a":"Ushtrime","g":"Shkenca Politike-2BA-Grupi 1"},{"d":1,"s":32,"e":41,"p":"Prof. Jehona Lushaku","t":"Politika e Përbashkët Jashtme dhe e Sigurisë së BE-së","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-2MA"},{"d":2,"s":17,"e":23,"p":"Prof. Albert Mecini","t":"Hyrje në sociologji","a":"Ushtrime","g":"Sociologji-1BA-Grupi 2"},{"d":2,"s":24,"e":30,"p":"Prof. Lirika Demiri","t":"Pabarazitë dhe shtresëzimi shoqëror","a":"Ushtrime","g":"Sociologji-1MA"},{"d":2,"s":32,"e":38,"p":"Prof. Bleona Kurteshi","t":"Sociologji e shëndetit dhe e sëmundjes","a":"Ushtrime","g":"Sociologji-2MA"},{"d":2,"s":38,"e":44,"p":"Prof. Nehat Sadiku","t":"Hyrje në ideologjitë moderne","a":"Ushtrime","g":"Filozofi Politike-1MA"},{"d":3,"s":4,"e":10,"p":"Prof. Kristë Shtufi","t":"Shkrim akademik","a":"Ligjërata","g":"Filozofi-1BA"},{"d":3,"s":10,"e":16,"p":"Prof. Kristë Shtufi","t":"Filozofi e shkencës","a":"Ligjërata","g":"Filozofi-2BA"},{"d":3,"s":19,"e":25,"p":"Prof. Taulant Gashi","t":"Shkrim akademik","a":"Ushtrime","g":"Filozofi-1BA"},{"d":3,"s":31,"e":40,"p":"Prof. Anton Vukpalaj","t":"Kuazi-shtetet në rendin botëror","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-2MA"},{"d":3,"s":40,"e":46,"p":"Prof. Anton Vukpalaj","t":"Shoqëria Civile dhe Demokracia në vendet e Evropës Juglindore","a":"Ligjërata, Zgjedhore","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-2MA"}]},{"n":"Salla 204","l":"Salla 204","seats":36,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":20,"e":26,"p":"Prof. Endrit Temaj","t":"Sociologji e religjionit","a":"Ushtrime, Zgjedhore","g":"Sociologji-2BA"},{"d":0,"s":34,"e":40,"p":"Prof. Endrit Temaj","t":"Sociologji e zhvillimit","a":"Ushtrime, Zgjedhore","g":"Sociologji-1MA-Zgjedhore 2"},{"d":1,"s":4,"e":13,"p":"Prof. Tahir Latifi","t":"Migrimi dhe siguria sociale","a":"Ligjërata","g":"Antropologji dhe Trashëgimi Kulturore-3BA"},{"d":1,"s":16,"e":22,"p":"Prof. Liridona Jemini","t":"Psikologjia e shëndetit dhe mirëqenies","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":1,"s":24,"e":30,"p":"Prof. Astrit Salihu","t":"Filozofi e teknologjisë","a":"Ligjërata","g":"Filozofi-1BA"},{"d":1,"s":33,"e":39,"p":"Prof. Rina Kadiri","t":"Shkrim akademik","a":"Ushtrime","g":"Punë Sociale-1BA"},{"d":2,"s":4,"e":10,"p":"Prof. Erëblir Kadriu","t":"Zhvillimi edukimi dhe orientimi per karrierë","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":2,"s":10,"e":16,"p":"Prof. Lekë Nikollbibaj","t":"Konceptet filozofike të lirisë","a":"Ushtrime, Zgjedhore","g":"Filozofi-3BA"},{"d":2,"s":16,"e":22,"p":"Prof. Liridona Jemini","t":"Testimi psikologjik","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":2,"s":24,"e":30,"p":"Prof. Dashamir Bërxulli","t":"Këshillimi grupor","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-2MA"},{"d":2,"s":30,"e":36,"p":"Prof. Fadil Maloku","t":"Sociologji e zhvillimit","a":"Ligjërata, Zgjedhore","g":"Sociologji-1MA-Zgjedhore 2"},{"d":2,"s":38,"e":44,"p":"Prof. Sejdi Rexhepi","t":"Ekonomia Ndërkombëtare","a":"Ligjërata, Zgjedhore","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-1MA"},{"d":3,"s":6,"e":12,"p":"Prof. Kaltrina Kelmendi","t":"Parandalimi dhe shëndeti mendor në shkollë","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-2MA"},{"d":3,"s":12,"e":18,"p":"Prof. Bleona Kurteshi","t":"Shkrimi akademik","a":"Ushtrime","g":"Sociologji-1BA-Grupi 1"},{"d":3,"s":18,"e":24,"p":"Prof. Valon Leci","t":"Teoritë e demokracisë","a":"Ligjërata, Zgjedhore","g":"Filozofi-3BA"},{"d":3,"s":25,"e":31,"p":"Prof. Florim Gallopeni","t":"Zhvillimi dhe zbatimi i intervenimeve parandaluese në shkolla","a":"Ligjërata","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":3,"s":32,"e":41,"p":"Prof. Shemsi Krasniqi","t":"Metodat e hulumtimit empirik","a":"Ligjërata","g":"Sociologji-1MA"},{"d":4,"s":16,"e":22,"p":"Prof. Nehat Sadiku","t":"Estetikë","a":"Ushtrime","g":"Filozofi-3BA"},{"d":4,"s":24,"e":30,"p":"Prof. Hasnije Ilazi","t":"Histori e filozofisë III - Idealizmi klasik gjerman","a":"Ligjërata","g":"Filozofi-3BA"}]},{"n":"Salla 302","l":"Salla 302","seats":30,"smartboard":true,"whiteboard":true,"e":[{"d":0,"s":9,"e":15,"p":"Prof. Albert Mecini","t":"Hyrje në sociologji","a":"Ushtrime","g":"Sociologji-1BA-Grupi 1"},{"d":0,"s":16,"e":22,"p":"Prof. Labinot Kelmendi","t":"Estetikë","a":"Ligjërata","g":"Filozofi-3BA"},{"d":0,"s":31,"e":40,"p":"Prof. Enver Hoxhaj","t":"Politika e Jashtme e Kosovës","a":"Ligjërata","g":"Marrëdhënie Ndërkombëtare dhe Diplomaci-2MA"},{"d":0,"s":42,"e":51,"p":"Prof. Kristë Shtufi","t":"Epistemologjia e shkencave shoqërore","a":"Ligjërata","g":"Sociologji-1MA"},{"d":1,"s":4,"e":10,"p":"Prof. Florim Gallopeni","t":"Psikopatologji e avancuar","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":1,"s":10,"e":16,"p":"Prof. Ardian Gola","t":"Sociologji e religjionit","a":"Ligjërata, Zgjedhore","g":"Sociologji-2BA"},{"d":1,"s":16,"e":19,"p":"Prof. Elsa Krasniqi","t":"Globalizmi dhe Integrimet Rajonale","a":"Ushtrime, Zgjedhore","g":"Marrëdhënie Ndërkombëtare-3BA"},{"d":1,"s":20,"e":26,"p":"Prof. Linda Hoxha","t":"Analiza dhe modifikimi i sjelljes","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-2MA"},{"d":1,"s":26,"e":32,"p":"Prof. Valon Leci","t":"Debatet mbi globalizmin","a":"Ligjërata, Zgjedhore","g":"Filozofi-2BA"},{"d":1,"s":32,"e":41,"p":"Prof. Gëzim Selaci","t":"Pabarazitë dhe shtresëzimi shoqëror","a":"Ligjërata","g":"Sociologji-1MA"},{"d":2,"s":8,"e":11,"p":"Prof. Meliha Brestovci","t":"Gjuhë angleze për filozofi","a":"Ligjërata","g":"Filozofi-1BA"},{"d":2,"s":13,"e":16,"p":"Prof. Viona Rashica","t":"Qeverisja dhe shteti","a":"Ushtrime, Zgjedhore","g":"Administrim Publik-3BA"},{"d":2,"s":19,"e":25,"p":"Prof. Hasnije Ilazi","t":"Antropologji filozofike","a":"Ligjërata","g":"Filozofi-3BA"},{"d":2,"s":25,"e":31,"p":"Prof. Mytaher Haskuka","t":"Teoritë e ndërhyrjes së komunitetit","a":"Ligjërata","g":"Psikologji Klinike dhe Komuniteti-1MA"},{"d":2,"s":32,"e":38,"p":"Prof. Artan Krasniqi","t":"Mediat dhe shoqëria","a":"Ligjërata, Zgjedhore","g":"Sociologji-1MA-Zgjedhore 1"},{"d":2,"s":38,"e":44,"p":"Prof. Bleona Kurteshi","t":"Metodat e hulumtimit empirik","a":"Ushtrime","g":"Sociologji-1MA"},{"d":3,"s":7,"e":13,"p":"Prof. Linda Hoxha","t":"Psikologji edukimi e avancuar","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":3,"s":13,"e":19,"p":"Prof. Linda Hoxha","t":"Psikologji zhvillimore e avancuar","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":3,"s":19,"e":25,"p":"Prof. Nehat Sadiku","t":"Filozofi politike II","a":"Ushtrime","g":"Filozofi-2BA"},{"d":3,"s":26,"e":32,"p":"Prof. Nehat Sadiku","t":"Teoritë e demokracisë","a":"Ushtrime, Zgjedhore","g":"Filozofi-3BA"},{"d":3,"s":32,"e":38,"p":"Prof. Bleona Kurteshi","t":"Migrimi dhe diaspora","a":"Ushtrime","g":"Sociologji-2MA"},{"d":4,"s":7,"e":13,"p":"Prof. Pozita 13","t":"Metoda hulumtimi te avancuara","a":"Ushtrime","g":"Psikologji Shkollore dhe Këshillim-1MA"},{"d":4,"s":24,"e":30,"p":"Prof. Agnesa Haxhiu","t":"Metodat kuantitative në Sociologji","a":"Ushtrime","g":"Sociologji-1BA-Grupi 2"},{"d":4,"s":30,"e":36,"p":"Prof. Agnesa Haxhiu","t":"Metodat kuantitative në Sociologji","a":"Ushtrime","g":"Sociologji-1BA-Grupi 1"}]}]};

const FILOZOFIKU_ROOM_FEATURES = {
  'Salla 02': [20, true, false],
  'Salla 03': [63, true, false],
  'Salla 04': [56, true, false],
  'Salla 05': [121, true, true],
  'Salla 014': [99, true, false],
  'Salla 101': [112, true, true],
  'Salla 102': [39, true, false],
  'Salla 103': [60, true, true],
  'Salla 105': [61, true, false],
  'Salla 106': [46, true, true],
  'Salla 108': [17, false, false],
  'Salla 109': [61, true, true],
  'Salla 114': [59, false, false],
  'Salla 126': [31, false, false],
  'Salla 128': [70, true, false],
  'Salla 201': [114, true, false],
  'Salla 202': [56, true, false],
  'Salla 203A': [27, true, false],
  'Salla 203B': [30, false, false],
  'Salla 204': [36, true, true],
  'Salla 302': [30, true, true]
};

const FILOZOFIKU_DAILY_SYNC_KEY = 'u_filozofiku_rooms_sync_v4';
const FILOZOFIKU_REFRESH_MS = 8 * 60 * 60 * 1000;
const FILOZOFIKU_SOURCE_URL = 'https://filozofiku.github.io/WinterF_rooms_days_vertical.html';
const SOCIAL_WORK_PSYCHOLOGY_PREVIEW = {
  sourceUrl: 'https://openstax.org/books/psychology-2e/pages/preface',
  chapters: [
    {
      id: 'intro_psychology', week: 1, title: 'Psikologjia si shkencë', time: '4 min',
      summary: 'Psikologjia studion sjelljen dhe proceset mendore me metoda shkencore.',
      body: `### Sjellja dhe proceset mendore
Sjellja përfshin ato që bëjmë dhe që mund të vëzhgohen, si të flasim ose të shmangim një takim. Mendimet, kujtimet dhe emocionet nuk vëzhgohen drejtpërdrejt. Për t’i studiuar, psikologët përdorin të dhëna si vetëraportimet, sjelljen e vëzhguar dhe matjet fiziologjike.

### Nga vëzhgimi te pyetja
Nëse një i ri mungon vazhdimisht në aktivitetet e qendrës, mungesa është vëzhgim. Arsyeja ende duhet hulumtuar. Ai mund të ketë vështirësi me transportin, të mos ndihet i mirëpritur ose të ketë angazhime në atë orar. Në punën sociale, pyetjet e hapura ndihmojnë të kuptosh përvojën e personit para se të nxjerrësh përfundime.

### Kontrollo kuptimin
Një studente flet rrallë në grup. Cila pjesë e kësaj fjalie është vëzhgim? Çfarë pyetjeje mund t’i bëje për të kuptuar përvojën e saj?

[Lexim plotësues në OpenStax](https://openstax.org/books/psychology-2e/pages/1-introduction)`
    },
    {
      id: 'psychological_research', week: 2, title: 'Metodat e hulumtimit', time: '4 min',
      summary: 'Mëso si zgjidhet metoda e hulumtimit dhe çfarë mund të tregojnë të dhënat.',
      body: `### Nga pyetja te matja
Një pyetje e qartë përcakton se cilin fenomen dhe cilët njerëz po studion. Për shembull, në vend të pyetjes së gjerë se a ndihmon një program mentorimi, mund të pyesësh sa shpesh pjesëmarrësit ndjekin mësimin para dhe pas fillimit të programit.

### Lidhja dhe shkaku
Anketat mbledhin përgjigje nga shumë njerëz, ndërsa intervistat ndihmojnë të kuptosh përvojën në hollësi. Nëse studentët që marrin mentorim mungojnë më rrallë në mësim, lidhja mund të shpjegohet edhe me dallime paraprake mes grupeve. Caktimi i rastësishëm në një eksperiment ndihmon të vlerësosh nëse ndryshimi lidhet me vetë mentorimin.

### Etika në praktikë
Pjesëmarrësit duhet të kuptojnë qëllimin e studimit, si do të përdoren të dhënat dhe si mund të tërhiqen. Para se të mbledhësh përgjigje, përcakto cilat të dhëna të identifikueshme duhen vërtet dhe si do të mbrohen.

### Kontrollo kuptimin
Cilën metodë do të përdorje për të kuptuar pse disa studentë e ndërpresin mentorimin? Shpjego çfarë do të mësoje prej saj.

[Lexim plotësues në OpenStax](https://openstax.org/books/psychology-2e/pages/2-introduction)`
    },
    {
      id: 'biological_bases', week: 3, title: 'Bazat biologjike të sjelljes', time: '4 min',
      summary: 'Shih si sistemi nervor, hormonet dhe përvoja ndikojnë te sjellja.',
      body: `### Si komunikon sistemi nervor
Truri dhe palca kurrizore përbëjnë sistemin nervor qendror. Nervat periferikë e lidhin atë me pjesët e tjera të trupit. Neuronet përcjellin sinjale elektrike përgjatë qelizës dhe shpesh përdorin lajmëtarë kimikë për të komunikuar me qeliza të tjera.

### Reagimi ndaj stresit
Kur një person percepton rrezik, sistemi nervor mund t’ia përshpejtojë rrahjet e zemrës, ndërsa hormonet kontribuojnë në përgjigjen e trupit ndaj stresit. I njëjti takim mund t’i duket i pasigurt dikujt dhe i zakonshëm dikujt tjetër. Përvoja e mëparshme dhe rrethanat e tanishme ndihmojnë ta kuptojmë dallimin.

### Kontrollo kuptimin
Para një interviste, dikujt i shtohen rrahjet e zemrës. Përmend një faktor biologjik dhe një faktor të situatës që mund të ndihmojnë për ta shpjeguar reagimin.

[Lexim plotësues në OpenStax](https://openstax.org/books/psychology-2e/pages/3-introduction)`
    }
  ]
};
function installFilozofikuScheduleDirections(data) {
  const events = (data.rooms || []).flatMap(room => room.e || []);
  const source = { label: 'Orari i Fakultetit Filozofik', url: FILOZOFIKU_SOURCE_URL };
  const roman = ['I','II','III','IV','V','VI'];
  for (const [id, groupName] of Object.entries(FILOZOFIKU_PROGRAM_GROUPS)) {
    if (BRANCHES.some(branch => branch.id === id)) continue;
    const years = [];
    for (let yearId = 1; yearId <= 3; yearId++) {
      const sessions = events.filter(event => String(event.g || '').split(/[,;]/).some(group => foldFacultyText(group).startsWith(foldFacultyText(groupName) + '-' + yearId + 'ba')));
      if (!sessions.length) continue;
      const subjects = [...new Map(sessions.map(event => [foldFacultyText(event.t), event])).values()].sort((a, b) => a.t.localeCompare(b.t, 'sq'));
      const semesterId = yearId * 2 - 1;
      const courses = subjects.map(event => ({
        id: `filo_${id}_${yearId}_${foldFacultyText(event.t).replace(/[^a-z0-9]+/g,'_')}`,
        title: event.t, ects: null, status: /zgjedhore/i.test(event.a || '') ? 'Z' : 'O',
        prof: event.p || '', color: 'brand', desc: 'Lëndë e listuar në orarin e fakultetit.',
        chapters: [], cards: [], quiz: [], cases: [], official: false, officialSource: source, catalogStatus: 'schedule'
      }));
      const psychology = courses.find(course => course.id === 'filo_pune-sociale_1_hyrje_ne_psikologji');
      if (psychology) {
        psychology.chapters = SOCIAL_WORK_PSYCHOLOGY_PREVIEW.chapters;
        psychology.syllabusPreview = SOCIAL_WORK_PSYCHOLOGY_PREVIEW.sourceUrl;
      }
      years.push({ id: yearId, label: `Viti ${roman[yearId - 1]}`, full: 'Bachelor', desc: 'Lëndët dhe orari sipas burimit të lidhur.', semesters: [
        { id: semesterId, label: `Semestri ${roman[semesterId - 1]}`, courses },
        { id: semesterId + 1, label: `Semestri ${roman[semesterId]}`, courses: [] }
      ] });
    }
    if (years.length) BRANCHES.push({ id, label: groupName, faculty: 'Fakulteti Filozofik · UP', facultyShort: 'Filozofik', icon: '🏛️', desc: 'Drejtim me orar të lidhur me sallat e Fakultetit Filozofik.', years, catalogStatus: 'schedule', source });
  }
}
installFilozofikuScheduleDirections(FILOZOFIKU_ROOMS_FALLBACK);

function getCourseTeachingStaff(course, { program, data, schedule = [], branchId, yearId, groupId = '', courses = [course] } = {}) {
  const cleanName = value => {
    const name = String(value || '').replace(/\s+/g, ' ').trim();
    if (!name || /sipas|pacaktuar|pa\s+(?:te|të)\s+dhena|pozita\s*\d*|profesori i|asistenti i|mentori|komisioni/i.test(name)) return '';
    return name.replace(/^(?:(?:prof|asist|ass|msc|dr)\.?\s+)+/i, '').trim();
  };
  const number = title => String(title || '').match(/\b([IVX]+|\d+)\s*(?:\(|$)/)?.[1] || '';
  const score = (a, b) => number(a) !== number(b) ? 0 : officialCourseMatchScore(a, b);
  const sameCourse = title => {
    const ranked = courses.map(item => ({ item, score: Math.max(...[item.title, ...(item.scheduleAliases || [])].map(alias => score(title, alias))) })).sort((a, b) => b.score - a.score);
    return ranked[0]?.item.id === course.id && ranked[0].score >= .62 && (!ranked[1] || ranked[0].score > ranked[1].score);
  };
  const groupNumber = String(groupId).match(/\d+/)?.[0];
  const matchesGroup = value => !groupNumber || !/grupi\s*\d/i.test(value) || new RegExp('grupi\\s*' + groupNumber + '(?!\\d)', 'i').test(value);
  const professors = new Map(), assistants = new Map();
  const add = (target, value) => String(value || '').split(/\s*·\s*/).forEach(part => {
    const name = cleanName(part);
    if (name) target.set(foldFacultyText(name), name);
  });
  if (program && data) {
    for (const room of data.rooms || []) for (const event of room.e || []) {
      const groups = String(event.g || '').split(/[,;·]/);
      if (!groups.some(value => {
        const match = foldFacultyText(value).match(/^(.*?)\s*-\s*(\d+)\s*(ba|ma)\b/);
        return match && [program.groupName, ...(program.groupNames || [])].some(name => foldFacultyText(name) === match[1].trim()) && match[3] === (program.studyLevel === 'master' ? 'ma' : 'ba') && Number(match[2]) === Number(yearId) && matchesGroup(value);
      }) || !sameCourse(event.t)) continue;
      const activity = foldFacultyText(event.a);
      if (activity.includes('ushtrim')) add(assistants, event.p);
      else if (activity.includes('ligjerat')) add(professors, event.p);
    }
  }
  // Personal entries must belong to this exact course, faculty direction and year.
  const hasOfficialProfessor = professors.size > 0, hasOfficialAssistant = assistants.size > 0;
  for (const entry of schedule) {
    if (entry.starter || entry.courseId !== course.id || entry.branchId !== branchId || String(entry.yearId) !== String(yearId) || !matchesGroup(entry.group || entry.groupId || '')) continue;
    if (entry.type === 'exercise') { if (!hasOfficialAssistant) add(assistants, entry.staffName); }
    else if (entry.type === 'lecture') { if (!hasOfficialProfessor) add(professors, entry.staffName); }
  }
  if (!professors.size && course.catalogStatus !== 'schedule') add(professors, course.prof);
  if (!assistants.size) add(assistants, course.assistant || course.asst);
  return { professor: [...professors.values()].join(' · '), assistant: [...assistants.values()].join(' · ') };
}

function formatFilozofikuProf(rawName) {
  if (!rawName) return 'I pacaktuar';
  return String(rawName)
    .split(/\s*·\s*/)
    .map(part => {
      const trimmed = part.trim();
      if (!trimmed) return '';
      if (/^prof\.?\s+/i.test(trimmed)) return 'Prof. ' + trimmed.replace(/^prof\.?\s+/i, '');
      return 'Prof. ' + trimmed;
    })
    .filter(Boolean)
    .join(' · ');
}

// Extracts time intervals and holder (teacher/subject/group) for each room from GitHub FET HTML
function parseFilozofikuRoomsTimeOnly(rawHtml) {
  const parseMinutes = s => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
    if (!m) throw new Error('Ora e pavlefshme: ' + s);
    return Number(m[1]) * 60 + Number(m[2]);
  };
  const minuteLabel = min => String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const tables = [...doc.querySelectorAll('table[id^="table_"]')];
  if (!tables.length) throw new Error('Nuk u gjetën tabelat.');
  const firstHeaders = [...tables[0].querySelectorAll('thead th.xAxis')].map(e => e.textContent.trim());
  const minutes = firstHeaders.map(parseMinutes);
  const interval = minutes[1] - minutes[0];
  const timeLabels = [...firstHeaders, minuteLabel(minutes[minutes.length - 1] + interval)];
  const firstDays = [...tables[0].querySelectorAll('tbody th.yAxis')].map(x => x.textContent.trim());
  const rooms = tables.map(table => {
    const name = table.querySelector('caption span.name')?.textContent.trim() || '';
    const dayRows = [...table.querySelectorAll('tbody tr')].filter(tr => tr.querySelector('th.yAxis'));
    const events = [];
    dayRows.forEach((tr, d) => {
      let pos = 0;
      for (const cell of [...tr.children].filter(x => x.tagName.toLowerCase() === 'td')) {
        const span = Number(cell.getAttribute('colspan') || 1);
        if (!cell.classList.contains('empty')) {
          const val = cls => [...cell.querySelectorAll('.' + cls)].map(e => e.textContent.trim()).filter(Boolean).join(' · ');
          const rawTeacher = val('teacher');
          events.push({
            d,
            s: pos,
            e: pos + span,
            p: rawTeacher ? formatFilozofikuProf(rawTeacher) : '',
            t: val('subject'),
            a: val('activitytag'),
            g: val('studentsset')
          });
        }
        pos += span;
      }
    });
    const feat = FILOZOFIKU_ROOM_FEATURES[name] || null;
    return {
      n: name,
      l: name,
      seats: feat ? feat[0] : null,
      smartboard: feat ? feat[1] : null,
      whiteboard: feat ? feat[2] : null,
      e: events
    };
  });
  rooms.sort((a, b) => a.l.localeCompare(b.l, 'sq', { numeric: true, sensitivity: 'base' }));
  return {
    days: firstDays,
    times: timeLabels,
    rooms
  };
}

// Verify the official timetable every eight hours; keep the last valid snapshot on failure.
function isValidFilozofikuRoomsData(data) {
  if (!data || !Array.isArray(data.days) || !data.days.length || data.days.length > 7 || !data.days.every(day => typeof day === 'string' && day.trim())) return false;
  if (!Array.isArray(data.times) || data.times.length < 2) return false;
  const minutes = data.times.map(time => {
    const match = /^(\d{2}):(\d{2})$/.exec(time);
    return match && Number(match[1]) < 24 && Number(match[2]) < 60 ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  });
  if (!minutes.every((minute, index) => Number.isFinite(minute) && (!index || minute > minutes[index - 1]))) return false;
  if (!Array.isArray(data.rooms) || !data.rooms.length) return false;
  const names = new Set();
  return data.rooms.every(room => {
    if (!room || typeof room.n !== 'string' || !room.n.trim() || typeof room.l !== 'string' || names.has(room.n) || !Array.isArray(room.e)) return false;
    names.add(room.n);
    return room.e.every(event => event && Number.isInteger(event.d) && event.d >= 0 && event.d < data.days.length && Number.isInteger(event.s) && Number.isInteger(event.e) && event.s >= 0 && event.e > event.s && event.e < data.times.length);
  });
}
const FilozofikuDailyStore = (() => {
  const bookings = typeof FilozofikuBookings !== 'undefined' ? FilozofikuBookings : null;
  const RETRY_MS = 15 * 60 * 1000;
  const urls = ['https://raw.githubusercontent.com/filozofiku/filozofiku.github.io/main/WinterF_rooms_days_vertical.html', FILOZOFIKU_SOURCE_URL];
  let currentData = FILOZOFIKU_ROOMS_FALLBACK;
  let lastSuccessAt = 0, lastAttemptAt = 0, sourceUrl = '', error = '', refreshing = false;
  let inflight = null, timer = null;
  const listeners = new Set(), syncListeners = new Set();
  const snapshot = () => ({ lastSuccessAt, lastAttemptAt, sourceUrl, error, refreshing, nextRefreshAt: lastSuccessAt ? lastSuccessAt + FILOZOFIKU_REFRESH_MS : null });
  const notifySync = () => syncListeners.forEach(fn => { try { fn(snapshot()); } catch {} });
  const dataWithBookings = () => bookings ? bookings.enrich(currentData) : currentData;
  const notifyData = () => listeners.forEach(fn => { try { fn(dataWithBookings()); } catch {} });
  if (bookings) bookings.subscribe(notifyData);
  const readSnapshot = raw => {
    try {
      const saved = JSON.parse(raw);
      if (!isValidFilozofikuRoomsData(saved?.data)) return null;
      const checkedAt = Number(saved.lastSuccessAt);
      const knownSource = urls.includes(saved.sourceUrl) ? saved.sourceUrl : '';
      return { data: saved.data, lastSuccessAt: knownSource && Number.isFinite(checkedAt) && checkedAt > 0 && checkedAt <= Date.now() + 60000 ? checkedAt : 0, sourceUrl: knownSource };
    } catch { return null; }
  };
  try {
    const saved = readSnapshot(unitStorage.getItem(FILOZOFIKU_DAILY_SYNC_KEY)) || readSnapshot(unitStorage.getItem('u_filozofiku_daily_time_sync_v3'));
    if (saved) { currentData = saved.data; lastSuccessAt = saved.lastSuccessAt; sourceUrl = saved.sourceUrl; }
  } catch {}
  const isDue = () => !lastSuccessAt || Date.now() < lastSuccessAt || Date.now() - lastSuccessAt >= FILOZOFIKU_REFRESH_MS;
  const schedule = (failed = false) => {
    clearTimeout(timer);
    const delay = failed ? Math.max(1000, lastAttemptAt + RETRY_MS - Date.now()) : isDue() ? 50 : Math.max(1000, lastSuccessAt + FILOZOFIKU_REFRESH_MS - Date.now());
    timer = setTimeout(() => { refresh({ force: failed }); }, delay);
  };
  const fetchData = async url => {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Burimi nuk u përgjigj.');
      const parsed = parseFilozofikuRoomsTimeOnly(await response.text());
      if (!isValidFilozofikuRoomsData(parsed)) throw new Error('Të dhënat e burimit nuk janë të vlefshme.');
      return parsed;
    } finally { clearTimeout(deadline); }
  };
  function refresh({ force = false } = {}) {
    if (inflight) return inflight;
    if (!force && !isDue() && (!bookings || bookings.isFresh('all'))) { schedule(Boolean(error)); return Promise.resolve({ ok: true, skipped: true, data: dataWithBookings(), checkedAt: lastSuccessAt }); }
    refreshing = true; lastAttemptAt = Date.now(); error = ''; notifySync();
    inflight = (async () => {
      try {
        let parsed = null, usedUrl = '';
        for (const url of urls) {
          try { parsed = await fetchData(url); usedUrl = url; break; } catch {}
        }
        if (!parsed) throw new Error('Burimi zyrtar nuk u rifreskua. Po shfaqen të dhënat e fundit të ruajtura.');
        currentData = parsed; lastSuccessAt = Date.now(); sourceUrl = usedUrl;
        try { unitStorage.setItem(FILOZOFIKU_DAILY_SYNC_KEY, JSON.stringify({ data: currentData, lastSuccessAt, sourceUrl })); } catch {}
        const bookingResult = bookings ? await bookings.refreshAll({ force }) : { ok: true };
        notifyData();
        if (!bookingResult.ok) throw new Error('Rezervimet zyrtare nuk u rifreskuan.');
        return { ok: true, data: dataWithBookings(), checkedAt: lastSuccessAt };
      } catch (failure) {
        error = failure.message;
        return { ok: false, data: currentData, checkedAt: lastSuccessAt };
      } finally {
        refreshing = false; inflight = null; notifySync(); schedule(Boolean(error));
      }
    })();
    return inflight;
  }
  if (typeof window !== 'undefined') {
    schedule();
    const catchUp = () => { if (typeof document === 'undefined' || !document.hidden) refresh(); };
    window.addEventListener('focus', catchUp);
    window.addEventListener('online', catchUp);
    window.addEventListener('pageshow', catchUp);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', catchUp);
    window.addEventListener('storage', event => {
      if (event.key !== FILOZOFIKU_DAILY_SYNC_KEY) return;
      const saved = readSnapshot(event.newValue);
      if (!saved || saved.lastSuccessAt <= lastSuccessAt) return;
      currentData = saved.data; lastSuccessAt = saved.lastSuccessAt; sourceUrl = saved.sourceUrl; error = '';
      notifyData(); notifySync(); schedule();
    });
  }
  return {
    getData: dataWithBookings, getSyncState: snapshot, refresh,
    ensureWeek: date => bookings ? bookings.refreshAll() : Promise.resolve({ ok: true }),
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn); },
    subscribeSync: fn => { syncListeners.add(fn); return () => syncListeners.delete(fn); }
  };
})();




function getFilozofikuFloorMeta(roomName) {
  const numMatch = (roomName || '').match(/(\d+)/);
  const raw = numMatch ? numMatch[1] : '';
  if (raw.startsWith('0')) return { id: 'ground', label: 'Kati përdhesë', short: 'Përdhesa', code: roomName.replace(/^Salla\s+/i, '') };
  if (raw.startsWith('1')) return { id: 'floor1', label: 'Kati I', short: 'Kati I', code: roomName.replace(/^Salla\s+/i, '') };
  if (raw.startsWith('2')) return { id: 'floor2', label: 'Kati II', short: 'Kati II', code: roomName.replace(/^Salla\s+/i, '') };
  if (raw.startsWith('3')) return { id: 'floor3', label: 'Kati III', short: 'Kati III', code: roomName.replace(/^Salla\s+/i, '') };
  return { id: 'other', label: 'Kampusi', short: 'Kampusi', code: roomName.replace(/^Salla\s+/i, '') };
}

function getFilozofikuLiveClockInfo(times, now = new Date()) {
  const jsDay = now.getDay();
  const isWeekday = jsDay >= 1 && jsDay <= 5;
  const actualDayIdx = isWeekday ? jsDay - 1 : 0;
  const actualDayName = ['E diel', 'E hënë', 'E martë', 'E mërkurë', 'E enjte', 'E premte', 'E shtunë'][jsDay] || 'E hënë';
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const currentClockLabel = hh + ':' + mm;
  const curMin = now.getHours() * 60 + now.getMinutes();
  const isWithinScheduleHours = curMin >= 480 && curMin < 1275;
  const isBeforeScheduleHours = curMin < 480;
  const isAfterScheduleHours = curMin >= 1275;

  let currentSlotIdx = null;
  let defaultStartIdx = times.indexOf('08:30');
  let defaultEndIdx = times.indexOf('10:00');
  if (defaultStartIdx < 0) defaultStartIdx = 0;
  if (defaultEndIdx <= defaultStartIdx) defaultEndIdx = Math.min(times.length - 1, defaultStartIdx + 4);

  if (isWithinScheduleHours) {
    const snapped = Math.floor((curMin - 480) / 15);
    if (snapped >= 0 && snapped < times.length - 1) {
      currentSlotIdx = snapped;
      defaultStartIdx = snapped;
      defaultEndIdx = Math.min(times.length - 1, snapped + 4);
    }
  }

  return {
    jsDay,
    isWeekday,
    actualDayIdx,
    actualDayName,
    currentClockLabel,
    curMin,
    isWithinScheduleHours,
    isBeforeScheduleHours,
    isAfterScheduleHours,
    currentSlotIdx,
    defaultStartIdx,
    defaultEndIdx
  };
}

function computeFilozofikuFreeSummary(customData) {
  const data = customData || FilozofikuDailyStore.getData() || FILOZOFIKU_ROOMS_FALLBACK;
  const live = getFilozofikuLiveClockInfo(data.times, new Date());
  if (!live.isWeekday || !live.isWithinScheduleHours || live.currentSlotIdx === null) {
    return {
      freeCount: data.rooms.length,
      occupiedCount: 0,
      totalCount: data.rooms.length,
      dayLabel: live.actualDayName,
      startLabel: live.currentClockLabel,
      endLabel: 'Tani'
    };
  }
  const s = live.currentSlotIdx;
  const e = s + 1;
  const free = data.rooms.filter(room => !getFilozofikuRoomEvents(data, room, live.actualDayIdx).some(ev => ev.s < e && ev.e > s));
  return {
    freeCount: free.length,
    occupiedCount: data.rooms.length - free.length,
    totalCount: data.rooms.length,
    dayLabel: data.days[live.actualDayIdx] || live.actualDayName,
    startLabel: live.currentClockLabel,
    endLabel: 'Tani'
  };
}

function getFilozofikuDateForDay(dayIdx, now = new Date()) {
  const date = typeof FilozofikuBookings !== 'undefined' ? FilozofikuBookings.localDate(now) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const day = new Date(date + 'T12:00:00Z');
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7 + Number(dayIdx));
  return day.toISOString().slice(0, 10);
}
function getFilozofikuRoomEvents(data, room, dayIdx, date = getFilozofikuDateForDay(dayIdx)) {
  const recurring = (room.e || []).filter(event => event.d === Number(dayIdx));
  const dated = typeof FilozofikuBookings !== 'undefined' ? FilozofikuBookings.events(data, date).filter(event => event.room === (room.l || room.n)) : [];
  return [...recurring, ...dated].sort((a, b) => a.s - b.s || a.e - b.e);
}

function getFilozofikuProgramSessions(data, program, dayId, date = getFilozofikuDateForDay(Number(dayId) - 1)) {
  const selected = program === 'social-work' ? { groupName: 'Punë Sociale', yearId: 1 }
    : program === 'psychology' ? { groupName: 'Psikologji', yearId: 3 } : program;
  if (!selected || typeof selected !== 'object' || typeof selected.groupName !== 'string' || !Number.isInteger(Number(selected.yearId)) || Number(selected.yearId) < 1 || Number(selected.yearId) > 6 || !data) return [];
  const normalize = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const targets = new Set([selected.groupName, ...(selected.groupNames || [])].map(normalize));
  const degree = selected.studyLevel === 'master' ? 'ma' : 'ba';
  // Recurring classes use commas; the public booking catalogue joins shared groups with ·.
  const matches = value => String(value || '').split(/[,;·]/).some(member => {
    const parts = normalize(member).match(/^(.*?)\s*-\s*(\d+)\s*(ba|ma)\b/);
    return parts && targets.has(parts[1].trim()) && Number(parts[2]) === Number(selected.yearId) && parts[3] === degree;
  });
  const recurring = (data.rooms || []).flatMap(room => (room.e || []).filter(event => event.d === Number(dayId) - 1).map(event => ({ ...event, room: room.l || room.n })));
  const dated = typeof FilozofikuBookings !== 'undefined' ? FilozofikuBookings.events(data, date) : [];
  return [...recurring, ...dated].filter(event => matches(event.g))
    .map(event => ({ ...event, start: data.times[event.s], end: data.times[event.e] }))
    .filter(event => event.start && event.end)
    .sort((a, b) => a.start.localeCompare(b.start) || a.room.localeCompare(b.room, 'sq') || a.g.localeCompare(b.g, 'sq'));
}

function canFilterMasterRooms(name) {
  return /^grent(?:i)?(?:\s|$)/i.test(String(name || '').trim());
}
function getFilozofikuMasterSessions(data, dayIdx, query = '') {
  const date = getFilozofikuDateForDay(dayIdx);
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  return (data.rooms || []).flatMap(room => getFilozofikuRoomEvents(data, room, dayIdx, date).map(event => ({...event, room: room.l || room.n, date})))
    .filter(event => String(event.g || '').split(/[,;·]/).some(group => /-\s*\d+\s*ma\b/i.test(group)))
    .filter(event => words.every(word => normalize([event.t, event.p, event.g, event.room].join(' ')).includes(word)))
    .sort((a, b) => a.s - b.s || a.room.localeCompare(b.room, 'sq'));
}

function getFilozofikuReplacements(data, query = '', now = new Date()) {
  if (typeof FilozofikuBookings === 'undefined') return [];
  const today = FilozofikuBookings.localDate(now);
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tirane', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return FilozofikuBookings.allEvents(data)
    .filter(event => /z[ea]vendes/.test(normalize(event.a)))
    .filter(event => event.date > today || (event.date === today && data.times[event.e] > clock))
    .filter(event => words.every(word => normalize([event.date, event.t, event.room, event.p, event.g].join(' ')).includes(word)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.s - b.s || a.room.localeCompare(b.room, 'sq') || a.t.localeCompare(b.t, 'sq'));
}

function searchFilozofikuProfessors(professors, query) {
  const normalize = value => String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return professors.filter(prof => words.every(word => normalize(prof.name).includes(word)));
}

// Fixed-body locking also prevents background movement in iOS Home Screen apps.
function lockFilozofikuPageScroll(doc = document, win = window) {
  const root = doc.documentElement, body = doc.body;
  const x = win.scrollX || 0, y = win.scrollY || 0;
  const remember = (style, keys) => keys.map(key => [key, style.getPropertyValue(key), style.getPropertyPriority(key)]);
  const restore = (style, values) => values.forEach(([key, value, priority]) => value ? style.setProperty(key, value, priority) : style.removeProperty(key));
  const rootBefore = remember(root.style, ['overflow', 'overscroll-behavior']);
  const scrollBefore = remember(root.style, ['scroll-behavior']);
  const bodyBefore = remember(body.style, ['position', 'top', 'left', 'right', 'width', 'overflow', 'padding-right', 'box-sizing']);
  const scrollbarGap = Math.max(0, win.innerWidth - root.clientWidth);
  const paddingRight = scrollbarGap ? parseFloat(win.getComputedStyle(body).paddingRight) || 0 : 0;
  root.style.setProperty('scroll-behavior', 'auto', 'important');
  body.style.setProperty('position', 'fixed');
  body.style.setProperty('top', `${-y}px`);
  body.style.setProperty('left', `${-x}px`);
  body.style.setProperty('right', '0');
  body.style.setProperty('width', '100%');
  body.style.setProperty('overflow', 'hidden');
  if (scrollbarGap) {
    body.style.setProperty('padding-right', `${paddingRight + scrollbarGap}px`);
    body.style.setProperty('box-sizing', 'border-box');
  }
  root.style.setProperty('overflow', 'hidden');
  root.style.setProperty('overscroll-behavior', 'none');
  let released = false;
  return () => {
    if (released) return;
    released = true;
    restore(root.style, rootBefore);
    restore(body.style, bodyBefore);
    win.scrollTo(x, y);
    restore(root.style, scrollBefore);
  };
}

function RoomRefreshButton({ busy, compact = false, onClick }) {
  const h = React.createElement;
  return ReactDOM.createPortal(h('button', {
    type: 'button', disabled: busy, 'aria-busy': busy, onClick,
    'aria-label': 'Rifresko sallat e lira', title: 'Rifresko', className: 'rooms-refresh-floating' + (compact ? ' is-compact' : '')
  }, h('svg', { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className: busy ? 'animate-spin' : '' }, h('path', { d: 'M20 8a8 8 0 1 0 1 4M20 3v5h-5' }))), document.body);
}

function FilozofikuFreeRoomsPage({ onBack, initialStatusFilter = 'all', compactMode = false }) {
  const h = React.createElement;
  const [data, setData] = useState(() => FilozofikuDailyStore.getData());
  const [syncState, setSyncState] = useState(() => FilozofikuDailyStore.getSyncState());
  const [refreshNotice, setRefreshNotice] = useState('');
  useEffect(() => {
    if (!refreshNotice) return;
    const timer = setTimeout(() => setRefreshNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [refreshNotice]);
  const [nowDate, setNowDate] = useState(() => new Date());

  useEffect(() => {
    const unsub = FilozofikuDailyStore.subscribe(nextData => {
      setData(nextData);
    });
    const unsubSync = FilozofikuDailyStore.subscribeSync(setSyncState);
    setData(FilozofikuDailyStore.getData());
    setSyncState(FilozofikuDailyStore.getSyncState());
    FilozofikuDailyStore.refresh();
    const timer = setInterval(() => {
      setNowDate(new Date());
    }, 15000);
    return () => {
      unsub();
      unsubSync();
      clearInterval(timer);
    };
  }, []);

  const liveInfo = useMemo(() => getFilozofikuLiveClockInfo(data.times, nowDate), [data.times, nowDate]);

  const [dayIdx, setDayIdx] = useState(() => liveInfo.actualDayIdx);
  const [useLiveClock, setUseLiveClock] = useState(true);
  const [startIdx, setStartIdx] = useState(() => liveInfo.defaultStartIdx);
  const [endIdx, setEndIdx] = useState(() => liveInfo.defaultEndIdx);
  const [statusFilter, setStatusFilter] = useState(() => initialStatusFilter === 'free' ? 'free' : 'all'); // 'free' | 'all' | 'occupied'
  const [floorFilter, setFloorFilter] = useState('all');
  const [onlySmartboard, setOnlySmartboard] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoomName, setSelectedRoomName] = useState(null);
  const [modalDayIdx, setModalDayIdx] = useState(() => liveInfo.actualDayIdx);
  const [selectedProfName, setSelectedProfName] = useState(null);

  const invalidRange = !useLiveClock && endIdx <= startIdx;

  const setNowLive = () => {
    const fresh = getFilozofikuLiveClockInfo(data.times, new Date());
    setNowDate(new Date());
    setDayIdx(fresh.actualDayIdx);
    setModalDayIdx(fresh.actualDayIdx);
    setUseLiveClock(true);
    if (fresh.currentSlotIdx !== null) {
      setStartIdx(fresh.currentSlotIdx);
      setEndIdx(Math.min(data.times.length - 1, fresh.currentSlotIdx + 4));
    }
  };

  useEffect(() => {
    if (!compactMode) return;
    const resumeClock = () => { if (!document.hidden) setNowLive(); };
    document.addEventListener('visibilitychange', resumeClock);
    window.addEventListener('pageshow', resumeClock);
    return () => { document.removeEventListener('visibilitychange', resumeClock); window.removeEventListener('pageshow', resumeClock); };
  }, [compactMode, data.times]);

  const applyPreset = (fromStr, toStr) => {
    const s = data.times.indexOf(fromStr);
    const e = data.times.indexOf(toStr);
    if (s >= 0 && e > s) {
      setUseLiveClock(false);
      setStartIdx(s);
      setEndIdx(e);
    }
  };

  // Evaluate a room on any target day (targetDayIdx) at the currently viewed time
  const evaluateRoomForDayAndViewedTime = (room, targetDayIdx) => {
    const dayEvents = getFilozofikuRoomEvents(data, room, targetDayIdx, getFilozofikuDateForDay(targetDayIdx, nowDate));

    // Real-time status RIGHT NOW (on actualDayIdx at currentClockLabel)
    const todayEvents = getFilozofikuRoomEvents(data, room, liveInfo.actualDayIdx, getFilozofikuDateForDay(liveInfo.actualDayIdx, nowDate));
    let isFreeRightNow = true;
    let rightNowEvent = null;
    if (liveInfo.isWeekday && liveInfo.isWithinScheduleHours && liveInfo.currentSlotIdx !== null) {
      const cs = liveInfo.currentSlotIdx;
      rightNowEvent = todayEvents.find(ev => ev.s <= cs && ev.e > cs) || null;
      isFreeRightNow = !rightNowEvent;
    }

    // Helper to compute contiguous busyUntilIdx from overlapping events
    const computeContiguousBusyUntil = overlappingEvs => {
      if (!overlappingEvs.length) return null;
      let busyUntil = Math.max(...overlappingEvs.map(ev => ev.e));
      let extended = true;
      while (extended) {
        extended = false;
        for (const ev of dayEvents) {
          if (ev.s <= busyUntil && ev.e > busyUntil) {
            busyUntil = ev.e;
            extended = true;
          }
        }
      }
      return busyUntil;
    };

    if (useLiveClock) {
      if (!liveInfo.isWithinScheduleHours || liveInfo.currentSlotIdx === null) {
        const nextEv = liveInfo.isBeforeScheduleHours ? (dayEvents[0] || null) : null;
        return {
          dayEvents,
          overlapping: [],
          isFree: true,
          outsideHours: true,
          nextEvent: nextEv,
          freeUntilLabel: nextEv ? data.times[nextEv.s] : '21:15',
          freeDurationMins: null,
          busyStartLabel: null,
          busyUntilLabel: null,
          nextFreeWindowLabel: null,
          viewedSlotStart: null,
          viewedSlotEnd: null,
          isFreeRightNow,
          rightNowEvent
        };
      }
      const cs = liveInfo.currentSlotIdx;
      const ce = cs + 1;
      const overlapping = dayEvents.filter(ev => ev.s < ce && ev.e > cs);
      const isFree = overlapping.length === 0;
      const nextEvAfterNow = dayEvents.find(ev => ev.s >= ce) || null;
      const freeUntilIdx = isFree
        ? (nextEvAfterNow ? nextEvAfterNow.s : data.times.length - 1)
        : null;
      const freeUntilLabel = freeUntilIdx !== null ? data.times[freeUntilIdx] : null;
      const freeUntilMins = freeUntilIdx !== null ? (480 + freeUntilIdx * 15) - liveInfo.curMin : 0;

      let busyStartIdx = null;
      let busyUntilIdx = null;
      let nextFreeWindowLabel = null;
      if (!isFree) {
        busyStartIdx = overlapping[0].s;
        busyUntilIdx = computeContiguousBusyUntil(overlapping);
        if (busyUntilIdx !== null && busyUntilIdx < data.times.length - 1) {
          const followingEv = dayEvents.find(ev => ev.s > busyUntilIdx);
          const freeEndIdx = followingEv ? followingEv.s : data.times.length - 1;
          nextFreeWindowLabel = data.times[busyUntilIdx] + '–' + data.times[freeEndIdx];
        }
      }
      return {
        dayEvents,
        overlapping,
        isFree,
        outsideHours: false,
        nextEvent: nextEvAfterNow,
        freeUntilLabel,
        freeDurationMins: Math.max(0, freeUntilMins),
        busyStartLabel: busyStartIdx !== null ? data.times[busyStartIdx] : null,
        busyUntilLabel: busyUntilIdx !== null ? data.times[busyUntilIdx] : null,
        nextFreeWindowLabel,
        viewedSlotStart: cs,
        viewedSlotEnd: ce,
        isFreeRightNow,
        rightNowEvent
      };
    }

    // Selected Interval Mode (startIdx .. endIdx)
    const s = startIdx;
    const e = Math.max(startIdx + 1, endIdx);
    const overlapping = dayEvents.filter(ev => ev.s < e && ev.e > s);
    const isFree = overlapping.length === 0;
    const nextEvAfterStart = dayEvents.find(ev => ev.s >= e) || dayEvents.find(ev => ev.s >= s) || null;
    const freeUntilIdx = isFree
      ? (nextEvAfterStart ? nextEvAfterStart.s : data.times.length - 1)
      : null;
    const freeUntilLabel = freeUntilIdx !== null ? data.times[freeUntilIdx] : null;
    const freeDurationMins = freeUntilIdx !== null ? (freeUntilIdx - s) * 15 : 0;

    let busyStartIdx = null;
    let busyUntilIdx = null;
    let nextFreeWindowLabel = null;
    if (!isFree) {
      busyStartIdx = overlapping[0].s;
      busyUntilIdx = computeContiguousBusyUntil(overlapping);
      if (busyUntilIdx !== null && busyUntilIdx < data.times.length - 1) {
        const followingEv = dayEvents.find(ev => ev.s > busyUntilIdx);
        const freeEndIdx = followingEv ? followingEv.s : data.times.length - 1;
        nextFreeWindowLabel = data.times[busyUntilIdx] + '–' + data.times[freeEndIdx];
      }
    }

    return {
      dayEvents,
      overlapping,
      isFree,
      outsideHours: false,
      nextEvent: nextEvAfterStart,
      freeUntilLabel,
      freeDurationMins,
      busyStartLabel: busyStartIdx !== null ? data.times[busyStartIdx] : null,
      busyUntilLabel: busyUntilIdx !== null ? data.times[busyUntilIdx] : null,
      nextFreeWindowLabel,
      viewedSlotStart: s,
      viewedSlotEnd: e,
      isFreeRightNow,
      rightNowEvent
    };
  };

  const roomsEvaluated = useMemo(() => {
    return data.rooms.map(room => {
      const floor = getFilozofikuFloorMeta(room.n);
      const ev = evaluateRoomForDayAndViewedTime(room, dayIdx);
      return {
        ...room,
        floor,
        ...ev
      };
    });
  }, [data, dayIdx, useLiveClock, startIdx, endIdx, liveInfo]);

  const dayAvailabilityAtViewedTime = useMemo(() => {
    return data.days.map((dName, dIdx) => {
      let freeC = 0;
      for (const room of data.rooms) {
        const ev = evaluateRoomForDayAndViewedTime(room, dIdx);
        if (ev.isFree) freeC++;
      }
      return {
        dayIdx: dIdx,
        dayName: dName,
        isToday: liveInfo.isWeekday && liveInfo.actualDayIdx === dIdx,
        freeCount: freeC,
        occupiedCount: data.rooms.length - freeC
      };
    });
  }, [data, useLiveClock, startIdx, endIdx, liveInfo]);

  const showMasterRoomFilter = canFilterMasterRooms(window.FakultetiApprovals?.policy?.name || unitStorage.getItem('u_real_name') || unitStorage.getItem('u_name'));
  const masterSessions = useMemo(() => getFilozofikuMasterSessions(data, dayIdx), [data, dayIdx]);
  const filteredMasterSessions = useMemo(() => getFilozofikuMasterSessions(data, dayIdx, searchQuery), [data, dayIdx, searchQuery]);
  const masterRoomNames = useMemo(() => new Set(masterSessions.map(event => event.room)), [masterSessions]);
  const masterSearchRoomNames = useMemo(() => new Set(filteredMasterSessions.map(event => event.room)), [filteredMasterSessions]);
  const allReplacements = useMemo(() => getFilozofikuReplacements(data, '', nowDate), [data, nowDate]);
  const filteredReplacements = useMemo(() => getFilozofikuReplacements(data, searchQuery, nowDate), [data, searchQuery, nowDate]);
  const freeCount = roomsEvaluated.filter(r => r.isFree).length;
  const occupiedCount = roomsEvaluated.length - freeCount;
  const totalFreeSeats = roomsEvaluated.filter(r => r.isFree).reduce((acc, r) => acc + (Number(r.seats) || 0), 0);
  const freeSmartboardCount = roomsEvaluated.filter(r => r.isFree && r.smartboard).length;

  const activeTimeDescription = useLiveClock
    ? ('Ora aktuale: ' + liveInfo.currentClockLabel)
    : (data.times[startIdx] + '–' + data.times[endIdx]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roomsEvaluated.filter(r => {
      if (statusFilter === 'free' && !r.isFree) return false;
      if (statusFilter === 'occupied' && r.isFree) return false;
      if (statusFilter === 'master' && (!showMasterRoomFilter || !masterRoomNames.has(r.l || r.n))) return false;
      if (floorFilter !== 'all' && r.floor.id !== floorFilter) return false;
      if (onlySmartboard && !r.smartboard) return false;
      if (q) {
        const matchRoom = r.l.toLowerCase().includes(q) || r.floor.label.toLowerCase().includes(q);
        const matchEv = statusFilter === 'master' ? masterSearchRoomNames.has(r.l || r.n) : r.dayEvents.some(ev =>
          (ev.p || '').toLowerCase().includes(q) ||
          (ev.t || '').toLowerCase().includes(q) ||
          (ev.g || '').toLowerCase().includes(q)
        );
        if (!matchRoom && !matchEv) return false;
      }
      return true;
    });
  }, [roomsEvaluated, statusFilter, floorFilter, onlySmartboard, searchQuery, showMasterRoomFilter, masterRoomNames, masterSearchRoomNames]);

  const professorsEvaluated = useMemo(() => {
    const map = new Map();
    for (const room of data.rooms) {
      for (const ev of data.days.flatMap((_, d) => getFilozofikuRoomEvents(data, room, d, getFilozofikuDateForDay(d, nowDate)))) {
        if (!ev.p) continue;
        const formatted = formatFilozofikuProf(ev.p);
        const names = formatted.split(/\s*·\s*/).filter(Boolean);
        for (const pName of names) {
          if (!map.has(pName)) {
            const clean = pName.replace(/^Prof\.\s+/i, '').trim();
            const parts = clean.split(/\s+/).filter(Boolean);
            const initials = parts.length >= 2
              ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
              : clean.slice(0, 2).toUpperCase();
            map.set(pName, {
              name: pName,
              initials,
              events: []
            });
          }
          map.get(pName).events.push({
            d: ev.d,
            dayName: data.days[ev.d] || '',
            s: ev.s,
            e: ev.e,
            timeRange: data.times[ev.s] + '–' + data.times[ev.e],
            roomName: room.l,
            t: ev.t || '',
            a: ev.a || '',
            g: ev.g || ''
          });
        }
      }
    }
    const list = [...map.values()].map(prof => {
      prof.events.sort((a, b) => (a.d - b.d) || (a.s - b.s));
      const dayIndices = [...new Set(prof.events.map(x => x.d))].sort((a, b) => a - b);
      const daysWithClasses = dayIndices.map(d => data.days[d]);
      const subjects = [...new Set(prof.events.map(x => x.t).filter(Boolean))];
      return {
        ...prof,
        dayIndices,
        daysWithClasses,
        subjects
      };
    });
    list.sort((a, b) => {
      const isPozA = /pozita/i.test(a.name);
      const isPozB = /pozita/i.test(b.name);
      if (isPozA !== isPozB) return isPozA ? 1 : -1;
      return a.name.localeCompare(b.name, 'sq', { sensitivity: 'base' });
    });
    return list;
  }, [data]);

  const filteredProfessors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return professorsEvaluated;
    return professorsEvaluated.filter(prof =>
      prof.name.toLowerCase().includes(q) ||
      prof.daysWithClasses.some(d => d.toLowerCase().includes(q)) ||
      prof.events.some(ev =>
        ev.t.toLowerCase().includes(q) ||
        ev.roomName.toLowerCase().includes(q) ||
        ev.g.toLowerCase().includes(q)
      )
    );
  }, [professorsEvaluated, searchQuery]);

  const searchedProfessors = useMemo(() => searchFilozofikuProfessors(professorsEvaluated, searchQuery), [professorsEvaluated, searchQuery]);
  const showProfessorSearch = statusFilter !== 'master' && searchedProfessors.length > 0;
  const professorsToShow = showProfessorSearch ? searchedProfessors : filteredProfessors;

  const selectedProf = useMemo(
    () => (selectedProfName ? professorsEvaluated.find(p => p.name === selectedProfName) || null : null),
    [professorsEvaluated, selectedProfName]
  );

  const selectedRoom = useMemo(
    () => (selectedRoomName ? roomsEvaluated.find(r => r.n === selectedRoomName) || null : null),
    [roomsEvaluated, selectedRoomName]
  );

  const selectedRoomModalEval = useMemo(
    () => (selectedRoom ? evaluateRoomForDayAndViewedTime(selectedRoom, modalDayIdx) : null),
    [selectedRoom, modalDayIdx, useLiveClock, startIdx, endIdx, liveInfo]
  );

  const scheduleDialogOpen = Boolean(selectedProf || (selectedRoom && selectedRoomModalEval));
  useEffect(() => {
    if (!scheduleDialogOpen) return;
    return lockFilozofikuPageScroll();
  }, [scheduleDialogOpen]);

  const buildDayTimelineSegments = (room, dIdx) => {
    const evs = getFilozofikuRoomEvents(data, room, dIdx, getFilozofikuDateForDay(dIdx, nowDate));
    const segments = [];
    let cursor = 0;
    for (const ev of evs) {
      if (ev.s > cursor) {
        segments.push({ kind: 'free', s: cursor, e: ev.s });
      }
      segments.push({ kind: 'busy', s: ev.s, e: ev.e, ev });
      cursor = Math.max(cursor, ev.e);
    }
    if (cursor < data.times.length - 1) {
      segments.push({ kind: 'free', s: cursor, e: data.times.length - 1 });
    }
    return segments;
  };

  return h('div', { className: 'w-full max-w-6xl mx-auto p-4 sm:p-6 lg:p-8 space-y-4 anim-fade-up pb-24' },
    /* Top Header */
    h('div', { className: 'flex items-center justify-between gap-3' },
      h('div', { className: 'flex items-center gap-3 min-w-0' },
        !compactMode && h('button', {
          type: 'button',
          onClick: onBack,
          'aria-label': 'Kthehu',
          className: 'w-9 h-9 rounded-xl input-bg border border-default flex items-center justify-center text-secondary hover:text-primary transition-all cursor-pointer shrink-0'
        }, '←'),
        h('h1', { className: 'text-lg sm:text-xl font-bold text-primary tracking-tight truncate' }, 'Sallat e Lira')
      ),
      h('button', {
        type: 'button',
        onClick: setNowLive,
        className: 'px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ' +
          (useLiveClock && dayIdx === liveInfo.actualDayIdx
            ? 'bg-teal-600 text-white border-teal-600'
            : 'input-bg border-default hover:border-teal-500/50 text-primary')
      }, 'Ora aktuale (' + liveInfo.currentClockLabel + ')')
    ),

    window.FakultetiApprovals?.isAdmin() === true && window.FakultetiRoomWatch && h(window.FakultetiRoomWatch.Settings, { data }),

    /* Controls Bar */
    h('section', { className: 'card-surface rounded-2xl border border-default p-3.5 sm:p-4 space-y-3', style: { marginTop: 8 } },

      h(RoomRefreshButton, {
        busy: syncState.refreshing, compact: compactMode,
        onClick: async () => { setRefreshNotice(''); if (compactMode) setNowLive(); const result = await FilozofikuDailyStore.refresh({ force: true }); if (result.ok) setRefreshNotice('Sallat u përditësuan.'); }
      }),
      refreshNotice && h('p', { role: 'status', 'aria-live': 'polite', className: 'text-xs leading-5 text-secondary' }, refreshNotice),

      /* Status Filter + Profesorët Tab + Search */
      h('div', { className: 'flex flex-col sm:flex-row sm:items-center justify-between gap-2.5' },
        h('div', { className: 'flex items-center gap-1.5 flex-wrap' },
          [
            { id: 'all', label: 'Të gjitha (' + data.rooms.length + ')' },
            { id: 'free', label: 'Të lira (' + freeCount + ')' },
            { id: 'occupied', label: 'Të zëna (' + occupiedCount + ')' },
            { id: 'professors', label: 'Profesorët (' + professorsEvaluated.length + ')' },
            { id: 'replacements', label: 'Zëvendësimet (' + allReplacements.length + ')' },
            ...(showMasterRoomFilter ? [{ id: 'master', label: 'Master (' + masterRoomNames.size + ')' }] : [])
          ].map(tab => h('button', {
            key: tab.id,
            type: 'button',
            onClick: () => setStatusFilter(tab.id),
            className: 'px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ' +
              (statusFilter === tab.id
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                : 'input-bg text-secondary hover:text-primary border-default')
          }, tab.label))
        ),

        h('div', { className: 'relative w-full sm:w-64 shrink-0' },
          h('input', {
            type: 'search',
            value: searchQuery,
            onChange: e => setSearchQuery(e.target.value),
            placeholder: statusFilter === 'professors' ? 'Kërko profesorin ose lëndën...' : 'Kërko sallën ose profesorin...',
            className: 'w-full h-9 pl-3 pr-8 rounded-xl input-bg border border-default text-xs text-primary outline-none focus:border-teal-600'
          }),
          searchQuery && h('button', {
            type: 'button',
            onClick: () => setSearchQuery(''),
            className: 'absolute right-2 top-1/2 -translate-y-1/2 text-xs text-secondary hover:text-primary cursor-pointer'
          }, '✕')
        )
      )
    ),

    /* Professors Grid (when statusFilter === 'professors') OR Rooms Grid */
    statusFilter === 'replacements'
      ? h('section', { 'aria-label': 'Zëvendësimet', className: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' },
          filteredReplacements.length
            ? filteredReplacements.map(event => h('article', {
                key: `${event.id}:${event.date}:${event.s}:${event.room}`, className: 'card-surface rounded-2xl border border-default p-4 space-y-2'
              },
                h('time', { dateTime: event.date, className: 'block text-xs font-semibold text-secondary' }, Number(event.date.slice(8)) + ' ' + ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'][Number(event.date.slice(5, 7)) - 1] + ' ' + event.date.slice(0, 4)),
                h('div', { className: 'flex items-center justify-between flex-wrap gap-2 text-xs font-bold text-primary' },
                  h('span', { className: 'tabular-nums' }, `${data.times[event.s]}–${data.times[event.e]}`),
                  h('span', null, event.room)),
                h('h3', { className: 'text-sm font-bold text-primary' }, event.t),
                event.p && h('p', { className: 'text-xs text-secondary' }, formatFilozofikuProf(event.p)),
                event.g && h('p', { className: 'text-xs text-secondary' }, event.g)))
            : h('div', { className: 'card-surface rounded-2xl border border-default p-8 text-center text-sm font-bold text-primary col-span-full' },
                allReplacements.length ? 'Nuk u gjet asnjë zëvendësim.' : 'Nuk ka zëvendësime.'))
      : (statusFilter === 'professors' || showProfessorSearch)
      ? (professorsToShow.length === 0
          ? h('div', { className: 'card-surface rounded-2xl border border-default p-8 text-center space-y-2' },
              h('div', { className: 'text-sm font-bold text-primary' }, 'Nuk u gjet asnjë profesor'),
              h('button', {
                type: 'button',
                onClick: () => setSearchQuery(''),
                className: 'px-3 py-1.5 rounded-xl bg-teal-700 text-white text-xs font-semibold cursor-pointer'
              }, 'Shiko të gjithë profesorët')
            )
          : h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' },
              professorsToShow.map(prof => h('article', {
                key: prof.name,
                onClick: () => setSelectedProfName(prof.name),
                className: 'card-surface rounded-2xl border border-default hover:border-slate-400 p-4 transition-all cursor-pointer space-y-2'
              },
                h('div', { className: 'flex items-center justify-between gap-2' },
                  h('div', { className: 'flex items-center gap-2.5 min-w-0' },
                    h('div', {
                      className: 'w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 border input-bg text-primary border-default'
                    }, prof.initials),
                    h('div', { className: 'min-w-0' },
                      h('h3', { className: 'text-sm font-bold text-primary truncate' }, prof.name),
                      h('div', { className: 'text-[11px] text-secondary truncate' },
                        prof.daysWithClasses.join(', ')
                      )
                    )
                  ),
                  h('span', { className: 'text-[11px] font-bold text-secondary tabular-nums shrink-0' },
                    prof.events.length + (prof.events.length === 1 ? ' orë' : ' orë')
                  )
                ),
                h('div', { className: 'text-xs text-secondary truncate pt-0.5' },
                  prof.subjects.join(' · ')
                ),
                showProfessorSearch && h('div', { className: 'pt-3 mt-3 border-t border-default space-y-3' },
                  prof.dayIndices.map(dIdx => h('section', { key: dIdx, className: 'space-y-1.5' },
                    h('h4', { className: 'text-xs font-bold text-primary' }, data.days[dIdx]),
                    prof.events.filter(event => event.d === dIdx).map((event, index) => h('div', {
                      key: `${event.roomName}:${event.s}:${index}`,
                      className: 'rounded-xl input-bg border border-default p-2.5 space-y-1'
                    },
                      h('div', { className: 'flex items-center justify-between flex-wrap gap-2 text-xs font-bold text-primary' },
                        h('span', { className: 'tabular-nums' }, event.timeRange),
                        h('span', null, event.roomName)),
                      h('div', { className: 'text-xs text-primary' }, event.t),
                      h('div', { className: 'text-[11px] text-secondary' }, [event.g, event.a].filter(Boolean).join(' · ')))))))
              ))
            )
        )
      : (!invalidRange && (filteredRooms.length === 0
          ? h('div', { className: 'card-surface rounded-2xl border border-default p-8 text-center space-y-2' },
              h('div', { className: 'text-sm font-bold text-primary' }, 'Nuk u gjet asnjë sallë'),
              h('button', {
                type: 'button',
                onClick: () => { setStatusFilter('all'); setFloorFilter('all'); setOnlySmartboard(false); setSearchQuery(''); },
                className: 'px-3 py-1.5 rounded-xl bg-teal-700 text-white text-xs font-semibold cursor-pointer'
              }, 'Shiko të gjitha')
            )
          : h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' },
              filteredRooms.map(room => {
                const firstEv = room.overlapping[0] || null;
                return h('article', {
                  key: room.n,
                  onClick: () => { setSelectedRoomName(room.n); setModalDayIdx(dayIdx); },
                  className: 'rounded-2xl border p-4 transition-all cursor-pointer space-y-2.5 ' +
                    (room.isFree
                      ? 'bg-emerald-500/12 dark:bg-emerald-500/15 border-emerald-500/35 hover:border-emerald-500/60'
                      : 'bg-amber-400/15 dark:bg-amber-500/15 border-amber-400/45 hover:border-amber-500/70')
                },
                  /* Room Header */
                  h('div', { className: 'flex items-center justify-between gap-2' },
                    h('div', { className: 'flex items-center gap-2.5 min-w-0' },
                      h('div', {
                        className: 'w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 border tabular-nums ' +
                          (room.isFree
                            ? 'bg-emerald-500/20 text-emerald-900 dark:text-emerald-200 border-emerald-500/35'
                            : 'bg-amber-400/25 text-amber-900 dark:text-amber-200 border-amber-400/45')
                      }, room.floor.code),
                      h('div', { className: 'min-w-0' },
                        h('h3', { className: 'text-sm font-bold text-primary truncate' }, room.l),
                        h('div', { className: 'text-[11px] text-secondary truncate tabular-nums' },
                          room.floor.label + (room.seats !== null ? ' · ' + room.seats + ' ulëse' : '')
                        )
                      )
                    ),
                    h('span', {
                      className: 'text-[11px] font-bold tabular-nums shrink-0 ' +
                        (room.isFree
                          ? 'text-emerald-800 dark:text-emerald-300'
                          : 'text-amber-800 dark:text-amber-300')
                    }, room.isFree
                      ? (room.outsideHours
                          ? '08:00–21:15'
                          : ('Deri në ' + (room.freeUntilLabel || '21:15')))
                      : (data.times[firstEv.s] + '–' + data.times[firstEv.e]))
                  ),

                  /* Concrete Body: Who is holding it (when occupied) or next slot (when free) */
                  room.isFree
                    ? h('div', { className: 'text-xs text-secondary truncate tabular-nums pt-0.5' },
                        room.outsideHours
                          ? (room.dayEvents.length
                              ? ('Më pas: ' + data.times[room.dayEvents[0].s] + '–' + data.times[room.dayEvents[0].e] + ' · ' + formatFilozofikuProf(room.dayEvents[0].p))
                              : 'Pa ligjërata në këtë ditë')
                          : (room.nextEvent
                              ? ('Më pas: ' + data.times[room.nextEvent.s] + '–' + data.times[room.nextEvent.e] + ' · ' + formatFilozofikuProf(room.nextEvent.p))
                              : 'E lirë deri në 21:15')
                      )
                    : h('div', { className: 'space-y-0.5 pt-0.5' },
                        h('div', { className: 'text-xs font-extrabold text-primary truncate' },
                          formatFilozofikuProf(firstEv.p)
                        ),
                        h('div', { className: 'text-[11px] text-secondary truncate' },
                          [firstEv.t, firstEv.g].filter(Boolean).join(' · ')
                        )
                      )
                );
              })
            )
        )),

    /* Professor Schedule Modal (shows which days they teach, which subjects, hours, and room) */
    selectedProf && ReactDOM.createPortal(h('div', {
      role: 'dialog',
      'aria-modal': true,
      'aria-label': 'Orari i ' + selectedProf.name,
      onClick: e => { if (e.target === e.currentTarget) setSelectedProfName(null); },
      className: 'filozofiku-schedule-dialog fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4'
    },
      h('div', { className: 'card-surface w-full sm:max-w-xl max-h-[85vh] rounded-t-3xl sm:rounded-3xl border border-default shadow-2xl flex flex-col overflow-hidden anim-fade-up' },
        /* Modal Header */
        h('div', { className: 'px-4 sm:px-5 py-3.5 border-b border-default flex items-center justify-between gap-3' },
          h('div', null,
            h('h2', { className: 'text-base sm:text-lg font-bold text-primary' }, selectedProf.name),
            h('div', { className: 'text-xs text-secondary' },
              'Ditët: ' + selectedProf.daysWithClasses.join(', ')
            )
          ),
          h('button', {
            type: 'button',
            onClick: () => setSelectedProfName(null),
            'aria-label': 'Mbyll',
            className: 'w-8 h-8 rounded-xl input-bg border border-default flex items-center justify-center text-secondary hover:text-primary cursor-pointer shrink-0'
          }, '✕')
        ),

        /* Modal Body: Grouped by each Day the professor has classes */
        h('div', { className: 'filozofiku-schedule-scroll p-4 sm:px-5 overflow-y-auto space-y-4' },
          selectedProf.dayIndices.map(dIdx => {
            const dName = data.days[dIdx];
            const dayEvs = selectedProf.events.filter(ev => ev.d === dIdx);
            return h('div', { key: dName, className: 'space-y-2' },
              h('div', { className: 'text-xs font-extrabold text-primary uppercase tracking-wider px-1' }, dName),
              dayEvs.map((ev, i) => h('div', {
                key: dName + '-' + i,
                className: 'p-3 rounded-xl border bg-amber-400/15 border-amber-400/40 space-y-1'
              },
                h('div', { className: 'flex items-center justify-between gap-2' },
                  h('span', { className: 'text-xs font-bold text-amber-900 dark:text-amber-200 tabular-nums' }, ev.timeRange),
                  h('span', { className: 'text-xs font-bold text-amber-900 dark:text-amber-200' },
                    ev.roomName + (ev.a ? ' · ' + ev.a : '')
                  )
                ),
                h('div', { className: 'text-xs sm:text-sm font-extrabold text-primary' },
                  ev.t
                ),
                ev.g && h('div', { className: 'text-xs text-secondary truncate' }, ev.g)
              ))
            );
          })
        )
      )
    ), document.body),

    /* Room Schedule Modal (Day tabs + slots understood via background color) */
    selectedRoom && selectedRoomModalEval && ReactDOM.createPortal(h('div', {
      role: 'dialog',
      'aria-modal': true,
      'aria-label': 'Orari i ' + selectedRoom.l,
      onClick: e => { if (e.target === e.currentTarget) setSelectedRoomName(null); },
      className: 'filozofiku-schedule-dialog fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4'
    },
      h('div', { className: 'card-surface w-full sm:max-w-xl max-h-[85vh] rounded-t-3xl sm:rounded-3xl border border-default shadow-2xl flex flex-col overflow-hidden anim-fade-up' },
        /* Modal Header */
        h('div', { className: 'px-4 sm:px-5 py-3.5 border-b border-default flex items-center justify-between gap-3' },
          h('div', null,
            h('h2', { className: 'text-base sm:text-lg font-bold text-primary' }, selectedRoom.l),
            h('div', { className: 'text-xs text-secondary tabular-nums' },
              selectedRoom.floor.label + (selectedRoom.seats !== null ? ' · ' + selectedRoom.seats + ' ulëse' : '')
            )
          ),
          h('button', {
            type: 'button',
            onClick: () => setSelectedRoomName(null),
            'aria-label': 'Mbyll',
            className: 'w-8 h-8 rounded-xl input-bg border border-default flex items-center justify-center text-secondary hover:text-primary cursor-pointer shrink-0'
          }, '✕')
        ),

        /* Day Selector Tabs — default neutral styling */
        h('div', { className: 'px-4 sm:px-5 py-2.5 border-b border-default flex items-center gap-1.5 overflow-x-auto no-scrollbar' },
          data.days.map((dName, i) => {
            const active = modalDayIdx === i;
            const isToday = liveInfo.isWeekday && liveInfo.actualDayIdx === i;
            return h('button', {
              key: dName,
              type: 'button',
              onClick: () => { setModalDayIdx(i); setDayIdx(i); },
              className: 'px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all cursor-pointer border ' +
                (active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent'
                  : 'card-surface text-primary border-default hover:border-slate-400')
            }, dName + (isToday ? ' (Sot)' : ''));
          })
        ),

        /* Modal Body: Full Timeline — background indicates Free vs Occupied */
        h('div', { className: 'filozofiku-schedule-scroll p-4 sm:px-5 overflow-y-auto space-y-2' },
          buildDayTimelineSegments(selectedRoom, modalDayIdx).map((seg, idx) => {
            const timeRange = data.times[seg.s] + '–' + data.times[seg.e];
            const matchesViewedTime =
              selectedRoomModalEval.viewedSlotStart !== null &&
              seg.s < selectedRoomModalEval.viewedSlotEnd &&
              seg.e > selectedRoomModalEval.viewedSlotStart;

            if (seg.kind === 'free') {
              return h('div', {
                key: 'free-' + idx,
                className: 'px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 ' +
                  (matchesViewedTime
                    ? 'bg-emerald-500/20 border-emerald-600 dark:border-emerald-400'
                    : 'bg-emerald-500/10 border-emerald-500/30')
              },
                h('span', { className: 'text-xs font-bold text-emerald-900 dark:text-emerald-200 tabular-nums' }, timeRange),
                h('span', { className: 'text-xs font-semibold text-emerald-800 dark:text-emerald-300' }, 'E lirë')
              );
            }
            const ev = seg.ev;
            return h('div', {
              key: 'busy-' + idx,
              className: 'p-3 rounded-xl border space-y-1 ' +
                (matchesViewedTime
                  ? 'bg-amber-400/25 border-amber-500 dark:border-amber-400'
                  : 'bg-amber-400/15 border-amber-400/40')
            },
              h('div', { className: 'flex items-center justify-between gap-2' },
                h('span', { className: 'text-xs font-bold text-amber-900 dark:text-amber-200 tabular-nums' }, timeRange),
                ev.a && h('span', { className: 'text-[11px] font-semibold text-amber-800 dark:text-amber-300' }, ev.a)
              ),
              h('div', { className: 'text-xs sm:text-sm font-extrabold text-primary' },
                formatFilozofikuProf(ev.p)
              ),
              h('div', { className: 'text-xs text-secondary truncate' },
                [ev.t, ev.g].filter(Boolean).join(' · ')
              )
            );
          })
        )
      )
    ), document.body)
  );
}

// Retire only the removed room-change feature; keep the regular schedule and other notices.
const removeLegacyRoomChanges = () => {
  try {
    const raw = unitStorage.getItem('u_group_announcements_v1');
    const notices = raw ? JSON.parse(raw) : [];
    if (Array.isArray(notices)) {
      const kept = notices.filter(item => !String(item?.id || '').startsWith('ann_room_'));
      if (kept.length !== notices.length) unitStorage.setItem('u_group_announcements_v1', JSON.stringify(kept));
    }
  } catch {}
  try { unitStorage.removeItem('u_weekly_room_overrides_v1'); } catch {}
  try { unitStorage.removeItem('u_seeded_room_override_v1'); } catch {}
};

// A personal landing preference, based on the real name rather than a nickname.
const prefersFreeRoomsHome = fullName => ['bujar hoti', 'agron miftari'].includes(String(fullName || '').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('sq'));
const prefersSocialWorkSchedule = fullName => String(fullName || '').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('sq') === 'grent hoxha';
const getInitialScheduleProgram = (fullName, branchId, yearId, explicitFaculty = false) => {
  if (branchId && !getStudentFacultyContext(branchId).hasFreeRooms) return 'personal';
  if (!explicitFaculty && prefersSocialWorkSchedule(fullName)) return 'social-work';
  return getFacultyScheduleProgram(branchId, yearId) ? 'faculty-program' : 'personal';
};
const getInitialAcademyView = (role, fullName, branchId) => role === 'instructor' ? 'instructor' : prefersFreeRoomsHome(fullName) && (!branchId || getStudentFacultyContext(branchId).hasFreeRooms) ? 'freerooms' : prefersSocialWorkSchedule(fullName) ? 'week' : 'home';

/* shared: installation */
