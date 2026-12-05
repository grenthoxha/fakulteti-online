(function (global) {
  'use strict';

  const university = 'https://uni-pr.edu';
  const photoRoot = `${university}/uploads/media/`;
  const day = 86400000;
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
      id: 'bienale-arkitekture-2026', label: 'Bienalja', category: 'Arkitekturë', published: '2026-12-04',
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
    }
  ].map(item => ({
    ...item, id: `up_notice_${item.id}`, kind: 'article', upNotice: true, url: '',
    sourceUrl: `${university}/lajme/${item.slug}`, thumbnail: `${photoRoot}${item.photo}`
  }));

  function isCurrent(story, now) {
    const published = Date.parse(`${story.published}T00:00:00+01:00`);
    return now >= published && now < Math.max(published + 21 * day, Date.parse(story.deadline || '') || 0);
  }
  function isAcceptingApplications(story, now) {
    return Boolean(story.deadline) && isCurrent(story, now) && now < Date.parse(story.deadline);
  }

  global.FakultetiUPStories = { stories, isCurrent, isAcceptingApplications };
})(window);
