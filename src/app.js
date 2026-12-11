async function refreshApplicationData() {
  if (!window.FakultetiLocalAccounts.current()) return { ok: false, message: 'Hyr në llogari për rifreskim.' };
  if (navigator.onLine === false) return { ok: false, message: 'Nuk ka lidhje me internet. Të dhënat e ruajtura mbeten këtu.' };
  const context = getStudentFacultyContext(unitStorage.getItem('u_branch'), unitStorage.getItem('u_faculty'));
  const requests = [Promise.resolve().then(() => {
    if (!window.FakultetiApprovals?.check) throw Error('ACCOUNT_UNAVAILABLE');
    return window.FakultetiApprovals.check();
  })];
  if (context.hasFreeRooms) requests.push(Promise.resolve().then(() => FilozofikuDailyStore.refresh({ force: true })));
  const results = await Promise.allSettled(requests);
  const succeeded = result => result?.status === 'fulfilled' && result.value?.ok !== false;
  const accountOK = succeeded(results[0]), roomsOK = !context.hasFreeRooms || succeeded(results[1]);
  if (!roomsOK) return { ok: false, message: 'Sallat dhe orari nuk u rifreskuan. Po ruhen të dhënat e fundit. Prek për ta provuar sërish.' };
  if (!accountOK) {
    if (context.hasFreeRooms && window.FakultetiApprovals?.policy?.status === 'approved') return {
      ok: true, partial: true, message: 'Sallat dhe orari u rifreskuan. Llogaria nuk u sinkronizua; provo sërish.'
    };
    return { ok: false, message: 'Llogaria nuk u sinkronizua. Të dhënat lokale mbeten të ruajtura. Prek për ta provuar sërish.' };
  }
  return { ok: true };
}

window.fakultetiRefreshApp = refreshApplicationData;

function bindTaskComposerViewport(doc, win) {
  const overlay=doc.getElementById('daily-routine-composer-overlay');
  if(!overlay) return () => {};
  const viewport=win.visualViewport;
  const update=()=>{
    overlay.style.top=`${Math.max(0,Math.round(viewport?.offsetTop || 0))}px`;
    overlay.style.height=`${Math.max(1,Math.round(viewport?.height || win.innerHeight || 600))}px`;
  };
  update();
  viewport?.addEventListener('resize',update);viewport?.addEventListener('scroll',update);win.addEventListener('resize',update);
  return ()=>{viewport?.removeEventListener('resize',update);viewport?.removeEventListener('scroll',update);win.removeEventListener('resize',update);};
}

function bindBujarRoomsResume(doc, win, refresh) {
  let wasHidden = doc.hidden, lastRequest = -Infinity;
  const check = () => {
    if (doc.hidden || Date.now() - lastRequest < 1500) return;
    lastRequest = Date.now();
    refresh({ force: true });
  };
  const visible = () => { if (wasHidden && !doc.hidden) check(); wasHidden = doc.hidden; };
  const restored = event => { if (event.persisted) check(); };
  doc.addEventListener('visibilitychange', visible);
  win.addEventListener('pageshow', restored);
  win.addEventListener('focus', check);
  win.addEventListener('online', check);
  check();
  return () => { doc.removeEventListener('visibilitychange', visible); win.removeEventListener('pageshow', restored); win.removeEventListener('focus', check); win.removeEventListener('online', check); };
}
function BujarRoomsApp({ studentName, onOpenApp, uiLanguage }) {
  const h = React.createElement;
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'));
  const [roomsHomeRevision, setRoomsHomeRevision] = useState(0);
  const openRoomsHome = () => { setRoomsHomeRevision(value => value + 1); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  useEffect(() => bindBujarRoomsResume(document, window, options => FilozofikuDailyStore.refresh(options)), []);
  useEffect(() => { const open = event => { if (window.FakultetiApprovals?.isAdmin() && String(event.detail).startsWith('reminder:roomwatch:')) openRoomsHome(); }; window.addEventListener('fakulteti:notification-open', open); return () => window.removeEventListener('fakulteti:notification-open', open); }, []);
  window.FakultetiWidgets.useBridge({
    scope: window.FakultetiLocalAccounts.current() ? window.FakultetiLocalAccounts.databaseName('widgets') : '',
    allow: { schedule: false, rooms: window.FakultetiApprovals?.can('rooms') === true, pomodoro: false },
    store: FilozofikuDailyStore, getRoomEvents: getFilozofikuRoomEvents, getSessions: () => [],
    onOpen: target => { if (target === 'rooms') openRoomsHome(); }
  });
  const toggleTheme = () => {
    const next = !isDark; setIsDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { unitStorage.setItem('u_theme', next ? 'dark' : 'light'); } catch {}
  };
  return h('div', { className: 'bujar-rooms-shell min-h-screen text-primary', 'data-rooms-fast-start': 'true' },
    h('header', { className: 'bujar-rooms-header' },
      h('button', { type: 'button', onClick: openRoomsHome, 'aria-label': 'Shko te Sallat e Lira', className: 'flex flex-1 min-w-0 items-center gap-3 text-left bg-transparent border-0 p-0' },
        h('img', { src: isDark ? './assets/fakulteti-online-logo-dark-192.png' : './assets/fakulteti-online-logo-192.png', alt: 'Fakulteti Online', className: 'w-9 h-9 object-contain shrink-0' }),
        h('span', { className: 'flex-1 min-w-0' }, h('span', { className: 'block text-xs text-secondary' }, 'Studenti'), h('span', { className: 'block text-sm font-semibold truncate' }, studentName))),
      h('button', { type: 'button', onClick: toggleTheme, className: 'w-10 h-10 rounded-xl hover-surface text-secondary', 'aria-label': isDark ? 'Aktivizo pamjen e çelët' : 'Aktivizo pamjen e errët' }, isDark ? '☀️' : '🌙'),
      h('button', { type: 'button', onClick: onOpenApp, className: 'w-10 h-10 rounded-xl input-bg border border-default flex items-center justify-center text-brand-700 dark:text-brand-300', 'aria-label': 'Hap aplikacionin e plotë', title: 'Aplikacioni' }, h('svg', { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, 'aria-hidden': true }, h('path', { d: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' })))),
    /(?:^\?|&)install=1(?:&|$)/.test(window.location.search) && h(UnitInstallButton, { variant: 'banner', uiLanguage, className: 'mx-4 mt-3' }),
    h('main', { className: 'min-w-0' }, h(FilozofikuFreeRoomsPage, { key: roomsHomeRevision, onBack: onOpenApp, initialStatusFilter: 'free', compactMode: true })));
}

window.FakultetiRoomWatchSource = {
  getData: () => FilozofikuDailyStore.getData(), getEvents: getFilozofikuRoomEvents,
  subscribe: listener => FilozofikuDailyStore.subscribe(listener),
  ensureWeek: day => FilozofikuDailyStore.ensureWeek(day)
};

/* ──────── ROOT ──────── */
function App() {
  const [uiLanguage, setUiLanguage] = useState(() => activeUiLanguage);
  const [studentName, setStudentName] = useState(() => unitStorage.getItem('u_name') || null);
  const [studentFullName, setStudentFullName] = useState(() => {
    const saved = unitStorage.getItem('u_real_name') || unitStorage.getItem('u_name') || '';
    return isValidStudentFullName(saved) ? normalizeStudentName(saved) : '';
  });
  const [selectedBranch, setSelectedBranch] = useState(() => unitStorage.getItem('u_branch') || null);
  const [selectedYear, setSelectedYear] = useState(() => {
    const s = unitStorage.getItem('u_year');
    return s ? Number(s) : null;
  });
  const [selectedSemester, setSelectedSemester] = useState(() => {
    const s = unitStorage.getItem('u_semester');
    return s ? Number(s) : null;
  });
  const [actualRole, setActualRole] = useState(() => window.FakultetiApprovals?.policy?.role === 'president' ? 'student' : window.FakultetiApprovals?.policy?.role || unitStorage.getItem('u_role') || 'student');
  const [roomsAppExpanded, setRoomsAppExpanded] = useState(false);
  const [choosingAcademics, setChoosingAcademics] = useState(false);
  const selectedFacultyContext = getStudentFacultyContext(selectedBranch, unitStorage.getItem('u_faculty'));
  useEffect(() => { if (selectedFacultyContext.faculty) unitStorage.setItem('u_faculty', selectedFacultyContext.faculty.id); }, [selectedBranch]);
  const approvalPolicy = window.FakultetiApprovals?.policy;
  const roomsOnlyAccess = approvalPolicy?.status === 'approved' && approvalPolicy.permissions.length === 1 && approvalPolicy.permissions[0] === 'rooms';
  const roomsHomeAccount = (prefersFreeRoomsHome(studentFullName || studentName) || roomsOnlyAccess || approvalPolicy?.landing === 'freerooms') && selectedFacultyContext.hasFreeRooms && (!approvalPolicy || (window.FakultetiApprovals.can('rooms') && ['auto','freerooms'].includes(approvalPolicy.landing)));
  const [, refreshProfile] = useState(0);
  useEffect(() => {
    const profileUpdated = event => {
      if (event.detail?.accountId !== window.FakultetiLocalAccounts.current()?.id) return;
      setStudentName(unitStorage.getItem('u_name') || null);
      const fullName = unitStorage.getItem('u_real_name') || unitStorage.getItem('u_name') || '';
      setStudentFullName(isValidStudentFullName(fullName) ? normalizeStudentName(fullName) : '');
      setSelectedBranch(unitStorage.getItem('u_branch') || null);
      setSelectedYear(Number(unitStorage.getItem('u_year')) || null);
      setSelectedSemester(Number(unitStorage.getItem('u_semester')) || null);
      setActualRole(window.FakultetiApprovals?.policy?.role === 'president' ? 'student' : window.FakultetiApprovals?.policy?.role || unitStorage.getItem('u_role') || 'student');
      refreshProfile(value => value + 1);
    };
    window.addEventListener('fakulteti:profile', profileUpdated);
    return () => window.removeEventListener('fakulteti:profile', profileUpdated);
  }, []);
  activeUiLanguage = uiLanguage;
  const handleLanguageChange = language => {
    const safeLanguage = language === 'en' ? 'en' : 'sq';
    activeUiLanguage = safeLanguage;
    unitStorage.setItem('u_language', safeLanguage);
    document.documentElement.lang = safeLanguage;
    setUiLanguage(safeLanguage);
  };
  const handleSelect = async (n, bId, yId, r, taughtArr, semId, gender, identity, facultyId) => {
    if (window.FakultetiApprovals?.policy) r = window.FakultetiApprovals.policy.role;
    const selectedContext = getStudentFacultyContext(bId, facultyId);
    if (!facultyId || selectedContext.faculty?.id !== facultyId || !selectedContext.branch?.years.some(year => String(year.id) === String(yId))) return 'Zgjidh fakultetin, drejtimin dhe vitin përkatës.';
    const lookup = await validateAskStudentIdentity(identity?.firstName, identity?.lastName);
    if (!lookup.ok) return lookup.error;
    n = normalizeStudentName(`${identity.firstName} ${identity.lastName}`);
    unitStorage.setItem('u_real_name', n);
    unitStorage.setItem('u_real_first_name', normalizeStudentName(identity.firstName));
    unitStorage.setItem('u_real_last_name', normalizeStudentName(identity.lastName));
    if (!choosingAcademics) unitStorage.removeItem('u_nickname');
    const displayName = choosingAcademics ? unitStorage.getItem('u_name') || n : n;
    setStudentFullName(n);
    unitStorage.setItem('u_name', displayName);
    unitStorage.setItem('u_faculty', facultyId);
    unitStorage.setItem('u_faculty_selected_v1', '1');
    unitStorage.setItem('u_branch', bId);
    unitStorage.setItem('u_year', yId);
    const chosenSem = semId || (BRANCHES.find(branch => branch.id === bId)?.years.find(y => y.id === yId)?.semesters[0]?.id || 1);
    unitStorage.setItem('u_semester', chosenSem);
    const safeGender = ['male', 'female'].includes(gender) ? gender : '';
    unitStorage.setItem('u_gender', safeGender);
    setSelectedSemester(chosenSem);
    if (r) {
      unitStorage.setItem('u_role', r);
      setActualRole(r);
    }
    if (taughtArr) {
      unitStorage.setItem('u_taught_courses', JSON.stringify(taughtArr));
    }

    // Unlock all years up to the selected year
    const unlockedArray = [];
    const highestUnlockedYear = r === 'admin' ? BRANCHES.find(branch => branch.id === bId)?.years.at(-1)?.id || yId : yId;
    for (let i = 1; i <= highestUnlockedYear; i++) {
      unlockedArray.push(i);
    }
    unitStorage.setItem('u_unlocked', JSON.stringify(unlockedArray));
    setStudentName(displayName);
    setChoosingAcademics(false);
    setSelectedBranch(bId);
    setSelectedYear(yId);
  };
  const handleLogout = () => {
    window.FakultetiLocalAccounts.signOut();
    window.location.reload();
  };
  const handleProfileUpdate = (displayName, fullName) => {
    unitStorage.setItem('u_name', displayName);
    setStudentName(displayName);
    setStudentFullName(fullName);
  };

  // Reset scroll and apply saved theme on mount
  useEffect(() => {
    UnitInstallState.prepare();
    if (typeof window !== 'undefined' && window.history && 'scrollRestoration' in window.history) { window.history.scrollRestoration = 'manual'; }
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') window.scrollTo(0, 0);
    const t = unitStorage.getItem('u_theme');
    document.documentElement.classList.toggle('dark', t === 'dark');
    document.documentElement.lang = uiLanguage;
  }, []);
  const academicReady = selectedFacultyContext.branch?.years.some(year => String(year.id) === String(selectedYear));
  if (!choosingAcademics && !academicReady && window.FakultetiApprovals && !window.FakultetiApprovals.isAdmin() && window.FakultetiAcademicAssignmentWait) return React.createElement(window.FakultetiAcademicAssignmentWait, {onLogout:handleLogout});
  if (choosingAcademics || !studentName || !academicReady) return /*#__PURE__*/React.createElement(Onboarding, {
    onSelect: handleSelect,
    onCancel: choosingAcademics ? () => setChoosingAcademics(false) : undefined,
    uiLanguage: uiLanguage,
    onLanguageChange: handleLanguageChange
  });
  if (roomsHomeAccount && !roomsAppExpanded) return React.createElement(BujarRoomsApp, {
    studentName, uiLanguage, onOpenApp: () => setRoomsAppExpanded(true)
  });
  return /*#__PURE__*/React.createElement(AcademyApp, {
    // A new academic context needs a new course tree; a resume/profile-name refresh does not.
    key: JSON.stringify([unitStorage.getItem('u_faculty'), selectedBranch, selectedYear, selectedSemester, actualRole]),
    initialView: window.FakultetiApprovals ? (roomsHomeAccount && roomsAppExpanded ? window.FakultetiApprovals.fallback(roomsOnlyAccess ? 'settings' : actualRole === 'instructor' ? 'instructor' : 'home') : window.FakultetiApprovals.landing(getInitialAcademyView(actualRole, studentFullName || studentName, selectedBranch))) : roomsHomeAccount && roomsAppExpanded ? (actualRole === 'instructor' ? 'instructor' : 'home') : null,
    onRoomsHome: roomsHomeAccount ? () => setRoomsAppExpanded(false) : undefined,
    studentName: studentName,
    studentFullName: studentFullName,
    initialBranch: selectedBranch,
    initialYear: selectedYear,
    actualRole: actualRole,
    onLogout: handleLogout,
    onProfileUpdate: handleProfileUpdate,
    onAcademicChange: () => setChoosingAcademics(true),
    uiLanguage: uiLanguage,
    onLanguageChange: handleLanguageChange
  });
}
