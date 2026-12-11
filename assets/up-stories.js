(function (global) {
  'use strict';

  const university = 'https://uni-pr.edu';
  const photoRoot = `${university}/uploads/media/`;
  const universityLogo = './assets/story-logo-up.png';
  const superpuna = 'https://epunesimi.rks-gov.net/Home/PublicJobs?activeMeasureId=2';
  const superpunaJobPage = /^https:\/\/epunesimi\.rks-gov\.net\/Home\/PublicJobDetails\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
  const jobSources = {
    superpuna:{ name:'Superpuna', mark:'SP', logo:'./assets/story-logo-superpuna.png' },
    kosovajob:{ name:'KosovaJob', mark:'KJ', logo:'./assets/story-logo-kosovajob.svg' }
  };
  const jobFields = { computing:'Shkenca Kompjuterike', psychology:'Psikologji', general:'Vend pune' };
  const storySectors = {
    all:'Të gjithë sektorët', computing:jobFields.computing, psychology:jobFields.psychology,
    business:'Administratë dhe financa', education:'Arsim', health:'Shëndetësi',
    commerce:'Shitje dhe shërbime', creative:'Marketing dhe dizajn', other:'Sektorë të tjerë'
  };
  function jobStorySector(story) {
    if (story.field === 'computing' || story.field === 'psychology') return story.field;
    const name = String(story.title || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    if (/psikolog|psycholog|psikoterap/.test(name)) return 'psychology';
    if (/informatik|softuer|software|programues|developer|devops|sysadmin|help ?desk|data (?:analyst|engineer|scientist)|rrjet(?:eve|it)|cyber|sistem(?:eve|it) informativ|sistem(?:eve|it) kompjuterik|\b(?:it|ict|ti|tikt|qa)\b/.test(name) ||
        story.sector === 'information_technology') return 'computing';
    if (/arsim|mesues|mesimdhen|edukator|teacher|profesor/.test(name)) return 'education';
    if (/infermier|mjek|dentist|farmaci|fizioterap|health|laborant/.test(name)) return 'health';
    if (/marketing|dizajn|designer|grafik|content|komunikim/.test(name) || story.sector === 'marketing') return 'creative';
    if (/administrat|financ|kontabil|accountant|bank|zyrtar|menaxher/.test(name) ||
        ['administration','finance','accounting','banking','juridical'].includes(story.sector)) return 'business';
    if (/shit|sales|kamerier|kuzhin|barist|sherbim|customer service|retail/.test(name)) return 'commerce';
    return 'other';
  }
  const matchesStorySector = (story, sector) => !story.isJob || sector === 'all' || jobStorySector(story) === sector;
  const storySectorKey = 'u_story_sector_v1';
  function readStorySector(storage) {
    try {
      const saved = storage.getItem(storySectorKey);
      if (Object.hasOwn(storySectors,saved)) return saved;
    } catch {}
    return 'all';
  }
  function writeStorySector(storage, sector) {
    if (!Object.hasOwn(storySectors,sector)) return;
    try { storage.setItem(storySectorKey,sector); } catch {}
  }
  const companyLogoUrl = /^https:\/\/cdn\.kosovajob\.com\/admin\/companyLogos\/[\w.-]+\.(?:png|jpe?g|webp)$/i;
  const jobPhotos = {
    superpuna:/^https:\/\/superpuna\.rks-gov\.net\/(?:storage|uploads)\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:avif|webp|png|jpe?g)$/i,
    kosovajob:/^https:\/\/(?:cdn\.|www\.)?kosovajob\.com\/admin\/uploads\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:avif|webp|png|jpe?g)$/i
  };
  const jobDocuments = {
    superpuna:/^https:\/\/(?:superpuna|epunesimi)\.rks-gov\.net\/(?:storage|uploads)\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.pdf$/i,
    kosovajob:/^https:\/\/(?:cdn\.|www\.)?kosovajob\.com\/admin\/uploads\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.pdf$/i
  };
  const officialPublishers = {
    mash: {label:'MAShTI', sourceLogo:'./assets/story-logo-mash.webp', url:'https://mash.rks-gov.net/lajme/', path:/^\/(?:news|alldocuments)\/[a-z0-9-]+\/?$/},
    qs: {label:'Qendra e Studentëve', sourceLogo:'./assets/story-logo-qs.webp', url:'https://qs.rks-gov.net/njoftimet/', path:/^\/\d{4}\/\d{2}\/\d{2}\/[\w%-]+\/?$/},
    kgu: {label:'Kosovo Generation Unlimited', sourceLogo:'./assets/story-logo-kgu.webp', url:'https://kosovogenu.com/opportunitiesinterships', path:/^\/(?:jobs|trainings)\/[a-f0-9]{24}\/?$/}
  };
  const officialSources = Object.values(officialPublishers);
  const officialSections = {mash:'mash', qs:'qs', 'kgu-jobs':'kgu', 'kgu-training':'kgu'};
  const storySources = [
    {id:'university', label:'Universiteti i Prishtinës', logo:universityLogo},
    ...Object.entries(officialPublishers).map(([id, publisher]) => ({id, label:publisher.label, logo:publisher.sourceLogo})),
    ...Object.entries(jobSources).map(([id, publisher]) => ({id, label:publisher.name, logo:publisher.logo, isJob:true}))
  ];
  const sourceSettingsKey = 'u_story_sources_v1';
  function readSourceSettings(storage) {
    let saved;
    try { saved = JSON.parse(storage.getItem(sourceSettingsKey)); } catch {}
    return Object.fromEntries(storySources.map(({id}) => [id, {
      stories: saved?.[id]?.stories !== false,
      alerts: saved?.[id]?.alerts !== false
    }]));
  }
  function writeSourceSettings(storage, settings) {
    try { storage.setItem(sourceSettingsKey, JSON.stringify(settings)); } catch {}
  }
  function sourceEnabled(story, settings, channel) {
    return !story.externalStory || settings[story.source]?.[channel] !== false;
  }

  function officialUrl(value, publisher, path) {
    try {
      const url = new URL(value);
      if (url.origin === new URL(publisher.url).origin && !url.username && !url.password &&
          !url.search && !url.hash && path.test(url.pathname)) return url.href;
    } catch {}
    return '';
  }

  function parseOfficialNotices(data, now = Date.now()) {
    if (data?.version !== 1 || !data.sources || !Object.keys(officialSections).every(key => Array.isArray(data.sources[key]))) return null;
    const notices = new Map();
    for (const [section,source] of Object.entries(officialSections)) {
      const publisher = officialPublishers[source];
      for (const item of data.sources[section].slice(0,12)) {
        const sourceUrl = officialUrl(item?.url, publisher, publisher.path);
        const startsAt = Date.parse(item?.published);
        const deadline = Date.parse(item?.deadline);
        const ends = item?.deadline ? deadline : startsAt + 7 * 86400000;
        if (!sourceUrl || !new RegExp('^'+source+'_[a-f0-9]{20}$').test(item.id) ||
            !Number.isFinite(startsAt) || !Number.isFinite(ends) || startsAt > now || ends <= now ||
            typeof item.title !== 'string' || !item.title.trim() || item.title.length > 230) continue;
        const thumbnail = source === 'mash' ? officialUrl(item.image,publisher,/^\/wp-content\/uploads\/[\w./%-]+\.(?:png|jpe?g|webp|avif)$/i) : '';
        notices.set(item.id,{
          id:item.id, title:item.title, label:item.title, startsAt, endsAt:new Date(ends).toISOString(),
          published:new Date(startsAt).toISOString().slice(0,10),
          deadline:Number.isFinite(deadline) ? new Date(deadline).toISOString() : undefined,
          deadlineLabel:Number.isFinite(deadline) ? officialDeadlineLabel(deadline, item.deadlineHasTime === true) : undefined,
          source, sourceUrl, sourceName:publisher.label, sourceLogo:publisher.sourceLogo, thumbnail,
          summary:typeof item.summary === 'string' ? item.summary.slice(0,160) : '',
          category:typeof item.category === 'string' ? item.category.slice(0,80) : publisher.label,
          kind:'article', externalStory:true, officialNotice:true, url:''
        });
      }
    }
    return [...notices.values()].sort((a,b)=>b.startsAt-a.startsAt);
  }

  const officialMonths = ['janar', 'shkurt', 'mars', 'prill', 'maj', 'qershor', 'korrik', 'gusht', 'shtator', 'tetor', 'nëntor', 'dhjetor'];
  const kosovoDate = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Europe/Belgrade', day:'numeric', month:'numeric', year:'numeric',
    hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  function officialDeadlineLabel(timestamp, timed) {
    const date = Object.fromEntries(kosovoDate.formatToParts(timestamp).map(({type,value}) => [type,value]));
    const label = Number(date.day) + ' ' + officialMonths[Number(date.month) - 1] + ' ' + date.year;
    return timed ? label + ', ora ' + date.hour + ':' + date.minute : label;
  }

  let officialRequest, lastOfficialNotices, officialRefreshAt = 0;
  function loadOfficialNotices() {
    if (officialRequest) return officialRequest;
    if (Date.now() < officialRefreshAt) return Promise.resolve(lastOfficialNotices);
    const filename = 'official-notices-feed.json';
    const remote = 'https://raw.githubusercontent.com/grenthoxha/fakulteti-online/refs/heads/official-notices-feed/'+filename;
    officialRequest = (async () => {
      for (const url of [remote,'./assets/'+filename]) {
        try {
          const response = await global.fetch(url,{signal:AbortSignal.timeout(4000),cache:'no-cache',credentials:'omit'});
          if (!response.ok) continue;
          const notices = parseOfficialNotices(await response.json());
          if (notices) {
            lastOfficialNotices = notices;
            officialRefreshAt = Date.now() + (url === remote ? 15 : 2) * 60000;
            return notices;
          }
        } catch {}
      }
      officialRefreshAt = Date.now() + 2 * 60000;
      return lastOfficialNotices;
    })().finally(()=>{ officialRequest = null; });
    return officialRequest;
  }

  const artworkIcons = {
    bursary:'M2 9l10-5 10 5-10 5-10-5zm4 2v5c3 3 9 3 12 0v-5m4-2v6',
    exchange:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM2 12h20M12 2c5 5 5 15 0 20-5-5-5-15 0-20Z',
    community:'M3 20v-2a4 4 0 0 1 4-4h3a4 4 0 0 1 4 4v2m3-6a4 4 0 0 1 4 4v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm3-3a3.5 3.5 0 0 1 0 7',
    computing:'M8 7l-5 5 5 5m8-10 5 5-5 5m-2-13-4 16',
    security:'M12 3l8 3v5c0 4-3.2 7.5-8 10-4.8-2.5-8-6-8-10V6l8-3Zm-3 9 2 2 4-4',
    support:'M4 14v-2a8 8 0 0 1 16 0v2m-16 0a2 2 0 0 1 2-2h1v6H6a2 2 0 0 1-2-2Zm16 0a2 2 0 0 0-2-2h-1v6h1a2 2 0 0 0 2-2Zm-2 4c0 2-2 3-4 3h-2',
    psychology:'M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6l-8 8Z',
    legal:'M12 3v17M8 20h8M4 7h16M4 7l-2 6a2 2 0 0 0 4 0L4 7Zm16 0-2 6a2 2 0 0 0 4 0l-2-6Z',
    creative:'M4 7h16v13H4zM4 11h16M4 7l15-4 1 4M8 4l3 3m4-5 3 3m-8 8 5 3-5 2z',
    office:'M3 7h18v13H3zM8 7V4h8v3M3 12h18m-11-1v3h4v-3'
  };
  const universityThemes = { Bursa:'bursary', Mundësi:'exchange', 'Mbrojtje publike':'bursary' };
  const workThemes = { administration:'office', juridical:'legal', marketing:'creative', information_technology:'computing' };

  function artworkTheme(story) {
    if (!story.isJob) return universityThemes[story.category] || 'community';
    const title = story.title;
    if (story.field === 'psychology') return 'psychology';
    if (/noter|juridik|legal/i.test(title)) return 'legal';
    if (/content|marketing|dizajn|designer|video|grafik/i.test(title)) return 'creative';
    if (/siguri|security|cyber/i.test(title)) return 'security';
    if (/mbështet|mbeshtet|support|helpdesk/i.test(title)) return 'support';
    if (story.field === 'computing' || /\bIT\b|informatik|softuer/i.test(title)) return 'computing';
    return Object.hasOwn(workThemes, story.sector) ? workThemes[story.sector] : 'office';
  }

  function StoryArtwork({ story, circle = false, active = false }) {
    const h = global.React.createElement;
    const theme = artworkTheme(story);
    const showCompanyLogo = story.source === 'kosovajob' && (circle || !story.thumbnail);
    const showOfficialLogo = story.officialNotice && (circle || !story.thumbnail);
    const image = showOfficialLogo ? story.sourceLogo : showCompanyLogo ? story.companyLogo || story.sourceLogo : story.thumbnail;
    const logo = showOfficialLogo || showCompanyLogo;
    const position = circle ? story.focus || (story.isJob ? '50% 26%' : 'center') : story.photoFit === 'contain' ? 'center' : story.focus;
    return h(global.React.Fragment, null,
      !logo && h('span', { className:'up-story-artwork', 'data-theme':theme, 'aria-hidden':true },
        h('span', { className:'up-story-artwork-symbol' },
          h('svg', { viewBox:'0 0 24 24', fill:'none', stroke:'currentColor', strokeWidth:1.65, strokeLinecap:'round', strokeLinejoin:'round' },
            h('path', { d:artworkIcons[theme] })))),
      image && h('img', {
        key:image, className:`up-story-artwork-photo${showOfficialLogo ? ' up-story-official-logo' : showCompanyLogo ? ' up-story-company-logo' : ''}`,
        src:image, alt:circle ? '' : showCompanyLogo ? story.company : story.photoAlt,
        loading:active || circle ? 'eager' : 'lazy', decoding:'async', draggable:false, referrerPolicy:'no-referrer',
        style:{ objectPosition:showCompanyLogo || showOfficialLogo ? 'center' : position },
        onLoad:event => { event.currentTarget.dataset.loaded = 'true'; },
        onError:event => {
          const photo = event.currentTarget;
          if (story.sourceLogo && photo.getAttribute('src') !== story.sourceLogo) photo.src = story.sourceLogo;
          else delete photo.dataset.loaded;
        }
      }));
  }

  function EmployerLogo({ story }) {
    const h = global.React.createElement;
    return story.source === 'kosovajob' && (story.thumbnail || !story.companyLogo) && h('img', {
      className:'job-story-employer-logo', src:story.companyLogo || story.sourceLogo,
      alt:story.companyLogo ? `Logoja e ${story.company}` : story.sourceName,
      decoding:'async', draggable:false, referrerPolicy:'no-referrer',
      onError:event => { if (story.companyLogo && event.currentTarget.getAttribute('src') === story.companyLogo) {
        event.currentTarget.alt = story.sourceName;
        event.currentTarget.src = story.sourceLogo;
      } }
    });
  }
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
      id:'bursa-master-plotesim-2026', label:'Bursa Master', category:'Bursa', published:'2026-12-07',
      title:'Afati shtesë për bursat Master',
      summary:'Të diplomuarit që i plotësojnë kriteret dhe s’kanë qasje në SEMS mund t’i dorëzojnë dokumentet në Rektorat. Për kategorinë shtesë të studentëve, aplikimi bëhet në SEMS.',
      deadline:'2026-12-08T16:00:00+01:00', deadlineLabel:'8 dhjetor 2026, ora 16:00',
      slug:'njoftim-per-studentet-e-nivelit-master-qe-aplikojne-per-bursat-e-vitit-akademik-2025-26',
      photo:'1fbe0786-560a-420f-8a10-58d96752da77.jpg', photoAlt:'Pamje nga njoftimi i UP-së'
    },
    {
      id:'erasmus-anhalt-2026', facultyIds:['arkitekture','fiek'], label:'Erasmus+ Anhalt', category:'Mundësi', published:'2026-12-07',
      title:'Bursa Erasmus+ në Hochschule Anhalt',
      summary:'Mobilitet për Master në Arkitekturë dhe inxhinieri. Kërkohet të paktën një semestër i kryer dhe dëshmi e gjuhës në nivelin B2. Shiko kushtet sipas programit dhe dokumentet në thirrjen zyrtare.',
      deadline:'2026-12-21T00:00:00+01:00', deadlineLabel:'20 dhjetor 2026',
      slug:'hapet-thirrja-per-aplikim-per-bursa-erasmus-ne-hochschule-anhalt-university-of-applied-sciences-gjermani',
      photo:'23d687f0-0d03-4a68-8ede-795e57374396.jpg', photoAlt:'Pamje nga thirrja për bursat Erasmus+'
    },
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
      deadline:'2026-12-18T13:30:00+01:00', endsAt:'2026-12-19T00:00:00+01:00',
      deadlineLabel:'18 dhjetor 2026, ora 13:30', deadlineCaption:'Fillon',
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
    sourceUrl: item.sourceUrl || `${university}/lajme/${item.slug}`, thumbnail: item.thumbnail || (item.photo ? `${photoRoot}${item.photo}` : '')
  }));

  function facultyNewsSources(facultyId) {
    if (!Object.hasOwn(facultySources, facultyId)) return [];
    return facultySources[facultyId].map(([label, host]) => ({ label, sourceLogo:universityLogo, url:`https://${host}.uni-pr.edu/page.aspx?id=1,37` }));
  }

  function storiesForFaculty(facultyId) {
    if (!Object.hasOwn(facultySources, facultyId)) return [];
    return stories.filter(story => story.facultyIds ? story.facultyIds.includes(facultyId) : !story.facultyId || story.facultyId === facultyId);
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
    if (!Object.hasOwn(jobSources, source) || !Number.isFinite(checkedAt) || checkedAt > now + 300000 || !Array.isArray(data.jobs)) return null;
    const isKosovaJob = source === 'kosovajob';
    if (isKosovaJob && !['all-active','computing-psychology'].includes(data.scope)) return null;
    if (data.jobs.some(item => !Array.isArray(item?.requirements) || !Array.isArray(item?.qualifications))) return null;
    const labelDate = new Intl.DateTimeFormat('sq', { timeZone:'Europe/Belgrade', dateStyle:'long', timeStyle:'short', hourCycle:'h23' });
    const listingDate = new Intl.DateTimeFormat('sv', { timeZone:'Europe/Belgrade', year:'numeric', month:'2-digit', day:'2-digit' });
    const criteria = items => [...new Set(items.filter(value => typeof value === 'string' && value.trim() && value.length <= 1000).map(value => value.trim()))];
    const jobs = [];
    const seen = new Set();
    for (const item of data.jobs) {
      const deadline = Date.parse(item?.deadline);
      const published = isKosovaJob ? listingDate.format(checkedAt) : item.published;
      if (!Number.isFinite(deadline) || typeof item.slug !== 'string' || !/^[a-z0-9-]{1,100}$/.test(item.slug) || seen.has(item.slug) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(published || '') ||
          ![item.title,item.company,item.city].every(value => typeof value === 'string' && value.trim() && value.length <= 160)) continue;
      const searchPosting = !isKosovaJob && !(typeof item.url === 'string' && superpunaJobPage.test(item.url));
      const sourceUrl = searchPosting ? `${superpuna}&${new URLSearchParams({ search:item.title })}` : item.url;
      if (isKosovaJob && (!Object.hasOwn(jobFields, item.field) || !/^\d+$/.test(item.slug) || typeof sourceUrl !== 'string' ||
          (!/^https:\/\/(?:www\.)?kosovajob\.com\/(?:[a-z0-9-]+\/)?[a-z0-9-]+\/?$/.test(sourceUrl) && sourceUrl !== `https://kosovajob.com/jobs?id=${item.slug}`))) continue;
      const thumbnail = typeof item.image === 'string' && jobPhotos[source].test(item.image) ? item.image : '';
      const attachmentUrl = Array.isArray(item.attachmentCriteria?.urls)
        ? item.attachmentCriteria.urls.find(url => typeof url === 'string' && jobDocuments[source].test(url)) || '' : '';
      const companyLogo = isKosovaJob && typeof item.thumbnail === 'string' && companyLogoUrl.test(item.thumbnail)
        ? item.thumbnail : '';
      seen.add(item.slug);
      jobs.push({ title:item.title, company:item.company, city:item.city, published, deadline:item.deadline,
        requirements:criteria(item.requirements), qualifications:criteria(item.qualifications),
        id:`${source}_${item.slug}`, kind:'article', externalStory:true, source, url:'', isJob:true,
        sourceName:jobSources[source].name, sourceMark:jobSources[source].mark, sourceLogo:jobSources[source].logo,
        label:item.title, category:isKosovaJob ? jobFields[item.field] : 'Vend pune', field:item.field, sector:item.sector,
        startsAt:isKosovaJob ? checkedAt : undefined,
        publishedAt:isKosovaJob ? Date.parse(item.publishedAt) : undefined, criteriaInAttachment:item.criteriaInAttachment === true,
        deadlineLabel:labelDate.format(deadline),
        sourceUrl, searchPosting, thumbnail, attachmentUrl, companyLogo, photoFit:'contain', photoAlt:thumbnail ? `Pamje nga shpallja e ${item.company}` : '' });
    }
    return { stories:jobs, checkedAt, scope:isKosovaJob ? data.scope : undefined };
  }

  async function loadJobs(source = 'superpuna') {
    if (source !== 'superpuna' && (source !== 'kosovajob' || !canViewKosovaJobs())) return null;
    const feedFile = `${source}-feed.json`;
    const remoteFeed = `https://raw.githubusercontent.com/grenthoxha/fakulteti-online/refs/heads/${source}-feed/${feedFile}`;
    let fallback = null;
    for (const url of [remoteFeed, `./assets/${feedFile}`]) {
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 5500);
      try {
        const response = await global.fetch(url, { signal:request.signal, cache:'no-cache', credentials:'omit' });
        if (!response.ok) continue;
        const data = await response.json();
        const result = parseJobFeed(data, Date.now(), source);
        if (!result) continue;
        const includesImages = data.jobs.every(job => typeof job.image === 'string');
        if (!fallback || fallback.checkedAt < result.checkedAt || fallback.checkedAt === result.checkedAt && includesImages) fallback = result;
        if (data.version === 2 && includesImages && Date.now() < result.checkedAt + 2 * day) return fallback;
      } catch {} finally { clearTimeout(timeout); }
    }
    return fallback;
  }

  function readJobAlerts(storage, source = 'kosovajob') {
    try {
      const state = JSON.parse(storage.getItem(source === 'kosovajob' ? jobAlertKey : 'u_superpuna_alerts_v1'));
      return Number.isFinite(state?.since) && (state.known === null || Array.isArray(state.known)) && state.arrivals ? state : null;
    } catch { return null; }
  }

  function writeJobAlerts(storage, state, source = 'kosovajob') {
    const key = source === 'kosovajob' ? jobAlertKey : 'u_superpuna_alerts_v1';
    try {
      if (state) storage.setItem(key, JSON.stringify(state));
      else storage.removeItem(key);
    } catch {}
  }

  function observeJobAlerts(state, jobs, now, scope) {
    if (!state || !jobs) return state;
    if (scope === 'all-active' && state.scope !== scope) {
      return { ...state, scope, known:jobs.map(job => job.id) };
    }
    const known = new Set(state.known || []);
    const active = jobs.filter(job => Date.parse(job.deadline) > now);
    const additions = active.filter(job => !known.has(job.id));
    if (!additions.length && state.known) return state;
    const arrivals = { ...state.arrivals };
    for (const job of additions) {
      known.add(job.id);
      if (Number.isFinite(job.publishedAt) ? job.publishedAt >= state.since : state.known !== null) arrivals[job.id] = now;
    }
    const activeIds = new Set(active.map(job => job.id));
    const recent = [...known].filter(id => !activeIds.has(id)).slice(-500);
    return { ...state, known:[...recent, ...activeIds], arrivals:Object.fromEntries(Object.entries(arrivals).filter(([id]) => activeIds.has(id))) };
  }

  function windowFor(story, record = {}) {
    const starts = story.startsAt ?? Date.parse(`${story.published}T00:00:00+01:00`);
    const deadline = Date.parse(story.deadline);
    const opened = Number.isFinite(record.first) ? record.first : null;
    const finalOpened = Number.isFinite(record.final) ? record.final : null;
    const endTime = Date.parse(story.endsAt);
    const ends = Number.isFinite(endTime) ? endTime : Number.isFinite(deadline) ? deadline : Infinity;
    return { starts, ends, opened, finalOpened, reminder: Number.isFinite(deadline) ? deadline - day : Infinity };
  }
  function status(story, now, record = {}) {
    const { starts, ends, opened, finalOpened, reminder } = windowFor(story, record);
    if (now < starts || now >= ends) return null;
    const final = now >= reminder;
    const readAt = final ? finalOpened : opened;
    const until = Math.min(final ? ends : Math.min(ends, reminder), readAt === null ? Infinity : readAt + day);
    return now < until ? { phase:final ? 'reminder' : 'initial', seen:readAt !== null, until } : null;
  }
  function nextChange(story, now, record = {}) {
    const visible = status(story, now, record);
    if (visible) return visible.until;
    const { starts, ends, reminder } = windowFor(story, record);
    if (now < starts) return starts < ends ? starts : Infinity;
    return now < reminder && reminder < ends ? reminder : Infinity;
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
  const universityAvailabilityKey = 'u_up_story_availability_v1';
  function parseUniversityAvailability(data) {
    if (data?.version !== 1 || !Number.isFinite(Date.parse(data.checkedAt)) || !data.removed ||
        typeof data.removed !== 'object' || Array.isArray(data.removed)) return null;
    return {
      version:1, checkedAt:data.checkedAt,
      removed:Object.fromEntries(stories.filter(story => data.removed[story.id] === story.sourceUrl)
        .map(story => [story.id, story.sourceUrl]))
    };
  }
  function readUniversityAvailability(storage) {
    try { return parseUniversityAvailability(JSON.parse(storage.getItem(universityAvailabilityKey))); } catch { return null; }
  }
  function writeUniversityAvailability(storage, data) {
    try { storage.setItem(universityAvailabilityKey, JSON.stringify(data)); } catch {}
  }
  async function loadUniversityAvailability() {
    const remote = 'https://raw.githubusercontent.com/grenthoxha/fakulteti-online/refs/heads/university-feed/university-feed.json';
    for (const url of [remote, './assets/university-feed.json']) {
      const request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 5500);
      try {
        const response = await global.fetch(url, { signal:request.signal, cache:'no-cache', credentials:'omit' });
        if (response.ok) {
          const data = parseUniversityAvailability(await response.json());
          if (data) return data;
        }
      } catch {} finally { clearTimeout(timeout); }
    }
    return null;
  }
  global.FakultetiUPStories = { stories, storiesForFaculty, facultyNewsSources, status, nextChange, rememberOpen, readOpens, writeOpens, parseJobFeed, loadJobs, canViewKosovaJobs, readJobAlerts, writeJobAlerts, observeJobAlerts, parseUniversityAvailability, readUniversityAvailability, writeUniversityAvailability, loadUniversityAvailability, officialSources, parseOfficialNotices, loadOfficialNotices, storySectors, matchesStorySector, readStorySector, writeStorySector, storySources, readSourceSettings, writeSourceSettings, sourceEnabled, StoryArtwork, EmployerLogo };
})(window);
