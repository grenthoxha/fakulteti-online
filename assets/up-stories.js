(function (global) {
  'use strict';

  const university = 'https://uni-pr.edu';
  const photoRoot = `${university}/uploads/media/`;
  const universityLogo = './assets/story-logo-up.png';
  const superpuna = 'https://superpuna.rks-gov.net';
  const jobSources = {
    superpuna:{ name:'Superpuna', mark:'SP', logo:'./assets/story-logo-superpuna.png' },
    kosovajob:{ name:'KosovaJob', mark:'KJ', logo:'./assets/story-logo-kosovajob.svg' }
  };
  const jobFields = { computing:'Shkenca Kompjuterike', psychology:'Psikologji' };
  const jobAlertKey = 'u_kosovajob_alerts_v1';
  const day = 86400000;
  const storageKey = 'u_up_story_opened_v1';
  const facultySources = {
    filozofik: [['Fakulteti Filozofik', 'filozofiku']],
    fiek: [['FIEK', 'fiek']],
    fshmn: [['FSHMN', 'fshmn']],
    mjekesi: [['Fakulteti i Mjekësisë', 'mjekesia']],
    ekonomik: [['Fakulteti i Ekonomisë', 'ekonomiku']],
    juridik: [['Fakulteti Juridik', 'juridiku']],
    edukim: [['Fakulteti i Edukimit', 'edukimi']],
    filologji: [['Fakulteti i Filologjisë', 'filologjia']],
    arkitekture: [['Fakulteti i Arkitekturës', 'fa'], ['Fakulteti i Inxhinierisë së Ndërtimit', 'fin']]
  };
  const stories = [
    {
      id: 'master-2025-26', label: 'Bursa Master', category: 'Bursa', published: '2026-12-03',
      title: 'Bursa të UP-së për studimet Master',
      summary: 'Bursa vjetore është 750 €. Aplikimi bëhet në SEMS. Mesatarja minimale është 9,0. Kushtet e plota i gjen te konkursi.',
      deadline: '2026-12-07T16:00:00+01:00', deadlineLabel: '7 dhjetor 2026, ora 16:00',
      slug: 'up-ja-shpall-konkurs-per-bursat-e-nivelit-master',
      photo: '41ef0743-1ba2-44d8-bd86-f8df8460c729.webp', focus: '100% 58%',
      photoAlt: 'Emblema e Universitetit të Prishtinës në një sallë universitare'
    },
    {
      id: 'latifi-2026-27', label: 'Bursa Viti I', category: 'Bursa', published: '2026-11-25',
      title: '40 bursa për studentët e vitit të parë',
      summary: 'Fondacioni Vesel dhe Nafije Latifi ofron nga 500 € për studentë të UP-së në vitin e parë me vështirësi ekonomike.',
      deadline: '2026-12-11T00:00:00+01:00', deadlineLabel: '10 dhjetor 2026',
      slug: 'fondacioni-vesel-dhe-nafije-latifi-shpall-konkursin-per-bursa-per-studentet-e-up-se',
      photo: 'f43bdbe8-5190-4dd4-ae3d-a65f89df847c.jpeg', focus: '50% 48%', photoFit: 'contain',
      photoAlt: 'Tre studentë duke punuar së bashku në një laptop'
    },
    {
      id: 'ntu-2027', label: 'Studime NTU', category: 'Mundësi', published: '2026-11-26',
      title: 'Studime në National Taiwan University',
      summary: 'Aplikimet ndërkombëtare për shtator 2027 janë për Bachelor, Master dhe Doktoratë. Afati më poshtë është i përditësuar nga NTU.',
      deadline: '2027-01-28T16:00:00+08:00', deadlineLabel: '28 janar 2027, ora 09:00 në Kosovë',
      deadlineSource: 'https://admissions.ntu.edu.tw/apply/degree-students/international-students',
      slug: 'master-s-opportunity-in-global-agriculture-at-national-taiwan-university',
      photo: '394a3793-ce78-42d5-b263-97c6dad1479a.jpg', focus: '51% 78%', photoFit: 'contain',
      photoAlt: 'Posteri i NTU-së për raundin e dytë të aplikimeve ndërkombëtare për shtator 2027'
    },
    {
      id: 'bienale-arkitekture-2026', facultyId:'arkitekture', sourceName:'Fakulteti i Arkitekturës',
      label: 'Bienalja', category: 'Arkitekturë', published: '2026-12-04',
      title: 'Arta Jakupi përfaqëson Kosovën në Venecia',
      summary: 'Profesoresha e UP-së do ta ndërtojë Pavijonin e Kosovës në Bienalen e Arkitekturës rreth historisë së një shtëpie familjare në Prishtinë.',
      slug: 'profesoresha-e-fakultetit-te-arkitektures-e-con-up-ne-dhe-kosoven-ne-bienalen-e-venecias-me-shtepine-dhe-jeten-e-etapave-te-vuajtjes-dhe-krenarise',
      photo: '60492c6e-2201-444e-b972-fadbc93f59d1.jpeg', focus: '49% 33%',
      photoAlt: 'Portret i profesoreshës Arta Jakupi'
    },
    {
      id: 'qasshmeria-2026', label: 'Qasshmëria', category: 'Jeta studentore', published: '2026-12-03',
      title: 'Studentët diskutojnë qasshmërinë në UP',
      summary: 'Studentët ndanë me Rektoratin vështirësitë që hasin në ndërtesat universitare dhe nevojën për mjete mbështetëse në mësim.',
      slug: 'universiteti-i-prishtines-shenon-3-dhjetorin-me-aktivitete-per-qasshmeri-dhe-gjitheperfshirje',
      photo: '8b6b45ba-2669-47a5-8e3d-89ffdb800df8.jpg', focus: '54% 54%', photoFit: 'contain',
      photoAlt: 'Fotografi grupi nga aktiviteti për gjithëpërfshirje'
    },
    {
      id:'fiek-mbrojtje-master-20261218', facultyId:'fiek', sourceName:'FIEK', sourceMark:'FIEK',
      label:'Mbrojtje Master', category:'Mbrojtje publike', published:'2026-12-03',
      title:'Mbrojtje publike e punimit Master në FIEK',
      summary:'Mbrojtja mbahet në sallën 440. Tema trajton zbulimin e rrjedhjeve të të dhënave sensitive në log-et e gjeneruara me LLM.',
      deadline:'2026-12-18T13:30:00+01:00', deadlineLabel:'18 dhjetor 2026, ora 13:30', deadlineCaption:'Fillon',
      sourceUrl:'https://fiek.uni-pr.edu/page.aspx?id=1,37,1395',
      thumbnail:'https://fiek.uni-pr.edu/desk/inc/media/474B6760-90D4-4214-BE11-29674C83C245.jpg', photoFit:'contain', photoAlt:''
    },
    {
      id:'mjekesi-biblioteka-20261220', facultyId:'mjekesi', sourceName:'Fakulteti i Mjekësisë',
      label:'Biblioteka', category:'Njoftim për studentë', published:'2026-12-02',
      title:'Biblioteka e Mjekësisë mbyllet përkohësisht më 20 dhjetor',
      summary:'Merri librat dhe sendet personale deri më 20 dhjetor. Për afatin e janarit, hapësirat e studimit janë në Dekanatin e Ri dhe në Institutin B.',
      deadline:'2026-12-21T00:00:00+01:00', deadlineLabel:'20 dhjetor 2026', deadlineCaption:'Mbyllja',
      sourceUrl:'https://mjekesia.uni-pr.edu/page.aspx?id=2,37,1316',
      thumbnail:'https://mjekesia.uni-pr.edu/desk/inc/media/9CAFF914-83BC-40B5-B89A-78A37633E401.jpg', photoFit:'contain', photoAlt:''
    }
  ].map(item => ({
    ...item, id: `up_notice_${item.id}`, kind:'article', externalStory:true, source:'university', url:'',
    sourceLogo:universityLogo,
    sourceUrl: item.sourceUrl || `${university}/lajme/${item.slug}`, thumbnail: item.thumbnail || `${photoRoot}${item.photo}`
  }));

  function facultyNewsSources(facultyId) {
    if (!Object.hasOwn(facultySources, facultyId)) return [];
    return facultySources[facultyId].map(([label, host]) => ({ label, sourceLogo:universityLogo, url:`https://${host}.uni-pr.edu/page.aspx?id=1,37` }));
  }

  function storiesForFaculty(facultyId) {
    if (!Object.hasOwn(facultySources, facultyId)) return [];
    return stories.filter(story => !story.facultyId || story.facultyId === facultyId);
  }

  function canViewKosovaJobs() {
    const approvals = global.FakultetiApprovals;
    const account = global.FakultetiLocalAccounts?.current();
    const policy = approvals?.policy;
    return Boolean(policy?.status === 'approved' && policy.offline === false && approvals.isAdmin?.() &&
      account?.email && account.email === approvals.ADMIN_EMAIL && account.email === policy.email);
  }

  function parseJobFeed(data, now, source = 'superpuna') {
    const checkedAt = Date.parse(data?.checkedAt);
    if (!Object.hasOwn(jobSources, source) || !Number.isFinite(checkedAt) || checkedAt > now + 300000 || now >= checkedAt + 2 * day || !Array.isArray(data.jobs)) return null;
    const isKosovaJob = source === 'kosovajob';
    if (isKosovaJob && data.scope !== 'computing-psychology') return null;
    if (data.jobs.some(item => !Array.isArray(item?.requirements) || !Array.isArray(item?.qualifications))) return null;
    const labelDate = new Intl.DateTimeFormat('sq', { timeZone:'Europe/Belgrade', dateStyle:'long', timeStyle:'short', hourCycle:'h23' });
    const listingDate = new Intl.DateTimeFormat('sv', { timeZone:'Europe/Belgrade', year:'numeric', month:'2-digit', day:'2-digit' });
    const criteria = (items, limit) => [...new Set(items.filter(value => typeof value === 'string' && value.trim() && value.length <= 180).map(value => value.trim()))].slice(0, limit);
    const jobs = [];
    const seen = new Set();
    for (const item of isKosovaJob ? data.jobs : data.jobs.slice(0, 3)) {
      const deadline = Date.parse(item?.deadline);
      const published = isKosovaJob ? listingDate.format(checkedAt) : item.published;
      if (!Number.isFinite(deadline) || typeof item.slug !== 'string' || !/^[a-z0-9-]{1,100}$/.test(item.slug) || seen.has(item.slug) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(published || '') ||
          ![item.title,item.company,item.city].every(value => typeof value === 'string' && value.trim() && value.length <= 160)) continue;
      const sourceUrl = isKosovaJob ? item.url : `${superpuna}/job-seeker/job-post/${item.slug}`;
      if (isKosovaJob && (!Object.hasOwn(jobFields, item.field) || !/^\d+$/.test(item.slug) || typeof sourceUrl !== 'string' ||
          (!/^https:\/\/(?:www\.)?kosovajob\.com\/(?:[a-z0-9-]+\/)?[a-z0-9-]+\/?$/.test(sourceUrl) && sourceUrl !== `https://kosovajob.com/jobs?id=${item.slug}`))) continue;
      const logo = typeof item.thumbnail === 'string' && /^https:\/\/cdn\.kosovajob\.com\/admin\/companyLogos\/[\w.-]+\.(?:png|jpe?g|webp)$/.test(item.thumbnail) ? item.thumbnail : '';
      seen.add(item.slug);
      jobs.push({ title:item.title, company:item.company, city:item.city, published, deadline:item.deadline,
        requirements:criteria(item.requirements, 4), qualifications:criteria(item.qualifications, 2),
        id:`${source}_${item.slug}`, kind:'article', externalStory:true, source, url:'', isJob:true,
        sourceName:jobSources[source].name, sourceMark:jobSources[source].mark, sourceLogo:jobSources[source].logo,
        label:item.title, category:isKosovaJob ? jobFields[item.field] : 'Vend pune', startsAt:isKosovaJob ? checkedAt : undefined,
        publishedAt:isKosovaJob ? Date.parse(item.publishedAt) : undefined, criteriaInAttachment:item.criteriaInAttachment === true,
        deadlineLabel:labelDate.format(deadline),
        sourceUrl, thumbnail:isKosovaJob ? logo || 'https://kosovajob.com/images/Kosova-Job-Thumbnail.png' : `${superpuna}/images/superpuna.jpg`,
        focus:'center', photoFit:'contain', photoAlt:isKosovaJob && logo ? item.company : jobSources[source].name });
    }
    return { stories:jobs, expires:checkedAt + 2 * day };
  }

  async function loadJobs(source = 'superpuna') {
    if (source !== 'superpuna' && (source !== 'kosovajob' || !canViewKosovaJobs())) return null;
    const feedFile = `${source}-feed.json`;
    const remoteFeed = `https://raw.githubusercontent.com/grenthoxha/fakulteti-online/refs/heads/${source}-feed/${feedFile}`;
    for (const url of [remoteFeed, `./assets/${feedFile}`]) {
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 5500);
      try {
        const response = await global.fetch(url, { signal:request.signal, cache:'no-cache', credentials:'omit' });
        if (!response.ok) continue;
        const result = parseJobFeed(await response.json(), Date.now(), source);
        if (result) return result;
      } catch {} finally { clearTimeout(timeout); }
    }
    return null;
  }

  function readJobAlerts(storage) {
    try {
      const state = JSON.parse(storage.getItem(jobAlertKey));
      return Number.isFinite(state?.since) && (state.known === null || Array.isArray(state.known)) && state.arrivals ? state : null;
    } catch { return null; }
  }

  function writeJobAlerts(storage, state) {
    try {
      if (state) storage.setItem(jobAlertKey, JSON.stringify(state));
      else storage.removeItem(jobAlertKey);
    } catch {}
  }

  function observeJobAlerts(state, jobs, now) {
    if (!state || !jobs) return state;
    const known = new Set(state.known || []);
    const additions = jobs.filter(job => Date.parse(job.deadline) > now && !known.has(job.id));
    if (!additions.length && state.known) return state;
    const arrivals = { ...state.arrivals };
    for (const job of additions) {
      known.add(job.id);
      if (Number.isFinite(job.publishedAt) ? job.publishedAt >= state.since : state.known !== null) arrivals[job.id] = now;
    }
    return { ...state, known:[...known].slice(-500), arrivals:Object.fromEntries(Object.entries(arrivals).slice(-500)) };
  }

  function windowFor(story, record = {}) {
    const starts = story.startsAt ?? Date.parse(`${story.published}T00:00:00+01:00`);
    const deadline = Date.parse(story.deadline);
    const opened = Number.isFinite(record.first) ? record.first : null;
    const ends = Number.isFinite(deadline) ? deadline : opened === null ? starts + 21 * day : opened + day;
    return { starts, ends, opened, reminder: Number.isFinite(deadline) ? deadline - day : Infinity };
  }
  function status(story, now, record = {}) {
    const { starts, ends, opened, reminder } = windowFor(story, record);
    if (now < starts || now >= ends) return null;
    if (now >= reminder) return { phase:'reminder', seen:Number.isFinite(record.final), until:ends };
    const until = Math.min(ends, reminder, opened === null ? Infinity : opened + day);
    return now < until ? { phase:'initial', seen:opened !== null, until } : null;
  }
  function nextChange(story, now, record) {
    const { starts, ends, opened, reminder } = windowFor(story, record);
    if (now >= ends) return Infinity;
    return Math.min(...[starts, ends, reminder, opened === null ? Infinity : opened + day].filter(time => time > now));
  }
  function rememberOpen(story, now, records) {
    const record = records[story.id] || {};
    const current = status(story, now, record);
    if (!current || current.seen) return records;
    const next = { first:record.first ?? now };
    if (current.phase === 'reminder') next.final = now;
    return { ...records, [story.id]:next };
  }
  function readOpens(storage) {
    try {
      const data = JSON.parse(storage.getItem(storageKey));
      return Object.fromEntries(Object.entries(data || {}).filter(([id, record]) => Number.isFinite(record?.first) &&
        (stories.some(story => story.id === id) || (/^(?:superpuna|kosovajob)_[a-z0-9-]{1,100}$/.test(id) && Date.now() - record.first < 90 * day))));
    } catch { return {}; }
  }
  function writeOpens(storage, records) {
    try { storage.setItem(storageKey, JSON.stringify(records)); } catch {}
  }
  global.FakultetiUPStories = { stories, storiesForFaculty, facultyNewsSources, status, nextChange, rememberOpen, readOpens, writeOpens, parseJobFeed, loadJobs, canViewKosovaJobs, readJobAlerts, writeJobAlerts, observeJobAlerts };
})(window);
