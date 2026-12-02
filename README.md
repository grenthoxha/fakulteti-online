# Fakulteti Online

## Instalo në Android

### [⬇️ Shkarko Fakulteti — APK 1.0.12](https://github.com/grenthoxha/fakulteti-online/releases/download/v1.0.12-android-preview/Fakulteti-Online.apk)

Lidhja më sipër shkarkon direkt APK-në, pa kërkuar te dosjet e projektit.

1. Shkarkoje në telefon dhe hape skedarin **Fakulteti-Online.apk** për instalim.
2. Nëse e ke app-in, instaloje si **përditësim**, pa e çinstaluar. Të dhënat lokale ruhen.
3. Për widget-et: **Profili → ⚙️ Cilësimet → Widget-et e telefonit**.

[Hape app-in në shfletues](https://grenthoxha.github.io/fakulteti-online/) · [Detajet e APK-së dhe versionit](https://github.com/grenthoxha/fakulteti-online/releases/tag/v1.0.12-android-preview)

## Njoftimet për përdoruesit

APK 1.0.12 u ofron njoftime edhe përdoruesve të rinj, që gjatë pritjes për aprovim. Zgjidh **Lejo njoftimet** në telefon. Kur aprovohet llogaria dhe caktohet drejtimi/viti, njoftimi hap llogarinë tënde. Secili merr vetëm përditësimet dhe kujtesat që i përkasin vet. Kontrolli i gjendjes së llogarisë bëhet rreth çdo 15 minuta, sipas kufizimeve të Android-it; provimet, orari dhe detyrat ndjekin kujtesat personale të ruajtura. Pomodoro ka njoftimet aktive si parazgjedhje për konfigurimet e reja; zgjedhjet ekzistuese ruhen.

Te **Cilësimet e njoftimeve** mund t'i kontrollosh kujtesat dhe **Përditësimet e llogarisë**. Dalja nga llogaria ndal njoftimet e asaj pajisjeje. Në browser njoftimet kontrollohen vetëm ndërsa app-i është i hapur; për prapavijë përdor APK-në Android.

## Njoftimet për aprovim

Në APK 1.0.12 administratori i verifikuar mund të marrë njoftime për kërkesat e reja për qasje. Hape **Profili → Cilësimet → Aprovimet dhe qasja → Njoftimet në telefon** dhe lejo njoftimet. Kontrolli bëhet rreth çdo 15 minuta edhe kur APK-ja është e mbyllur; Android mund ta vonojë për baterinë ose internetin. Prekja e njoftimit hap aprovimet. Dalja nga llogaria i ndal njoftimet. Nuk kërkohet Firebase.

## Përdorimi në telefon

Në laptop/kompjuter shfaqet **Kthehu në telefon**, pa hapur hyrjen ose ndërfaqen e app-it. Hape adresën nga Android ose iPhone; APK-ja dhe browser-at në telefon vazhdojnë normalisht.

## Llogaria online dhe databaza

Llogaritë, profilet dhe aprovimet ruhen në Cloudflare D1. Emaili është unik; hyrja me të njëjtin email/fjalëkalim funksionon në browser dhe APK. Shënimet, detyrat, notat, progresi dhe PDF-të mbeten lokale.

**Llogari e krijuar më herët:** nga pajisja fillestare, hape **Profili → Cilësimet → Llogaria dhe të dhënat → Lidh llogarinë online** dhe shkruaj fjalëkalimin aktual. Mjafton një herë; më pas mund të hysh nga pajisjet e tjera. Mos e çinstalo app-in ose fshi të dhënat lokale.

**Administrimi i Grentit:** **Profili → Cilësimet → Aprovimet dhe qasja**. Aty mund të shohësh kërkesat, profilet, hyrjen e fundit dhe aktivitetin; të aprovosh, refuzosh ose pezullosh; të caktosh pjesët dhe faqen fillestare të secilit përdorues. Vetëm llogaria e pronarit të verifikuar ka këto leje. Llogaritë e reja presin aprovimin.

Kodi i rikuperimit ruhet nga përdoruesi; dërgimi i emailit për verifikim/rikuperim nuk është konfiguruar. Detajet teknike dhe kufijtë: [databaza dhe llogaritë](server/account-approvals/README.md).

APK-ja 1.0.12 më sipër ngarkon app-in e përditësuar nga GitHub Pages. Ndryshimet e databazës merren pas rihapjes; nuk kërkohet instalim i pastër.

## Mesazhet lokale

Te **Mesazhet → +** mund të krijosh grup me logon e app-it si foto fillestare, ta ndryshosh foton dhe përshkrimin, të shtosh kontakte me emër/email e rol dhe të ruash mesazhe e foto në bisedë. Prek emrin e grupit për detajet dhe anëtarët. Fotot hapen veçmas; ndryshimi dhe fshirja e grupit bëhen nga detajet, me konfirmim para fshirjes.

Grupet, kontaktet, fotot, bisedat dhe draftet ruhen në IndexedDB, veçmas për çdo llogari në këtë pajisje/browser. Nuk dërgohen ftesa ose mesazhe te pajisje të tjera. Fshirja e të dhënave të browser-it ose çinstalimi mund t'i largojë; ato nuk përfshihen në backup-in e vjetër të localStorage.

## Projekti Flutter

[Repository i veçantë: fakulteti-flutter](https://github.com/grenthoxha/fakulteti-flutter). Fillimisht ruan app-in aktual brenda Flutter-it; kalimi i plotë në Dart vazhdon gradualisht. Është repository privat për testim, me kontrolle Android dhe iOS në GitHub Actions. APK-ja e qëndrueshme mbetet ajo në krye të kësaj faqeje.

## Kujtesat në telefon

Për provime, afate, orar dhe detyra instalo **APK 1.0.12** si përditësim mbi versionin ekzistues. Hape zilen → **Cilësimet e njoftimeve → Lejo njoftimet**. Kujtesat janë aktive si zgjedhje fillestare; ndalimi ose kategoritë që i ke ndryshuar vetë ruhen. Zgjidh kategoritë që dëshiron; për kohë më të saktë lejo edhe **Alarmet dhe kujtesat**. Pomodoro ka çelësin e vet të njoftimeve te cilësimet e kohëmatësit.

Kujtesat ruhen në telefon dhe mund të shfaqen kur APK-ja është në prapavijë. Provimet njoftohen një ditë dhe një orë përpara; orari pa orë të provimit përdor kujtesë në 09:00. Orari dhe detyrat e përsëritura rifreskohen për 14 ditët e ardhshme kur e hap app-in. Në browser kujtesat kontrollohen ndërsa faqja është e hapur; push nga serveri dhe mesazhe online nuk janë aktivizuar.

---

Aplikacion akademik statik për studentë, i ndërtuar me HTML, React dhe JavaScript.

## Skedarët e publikimit

- `index.html`: aplikacioni kryesor për faqen publike, identik me versionin lokal.
- `fakulteti-online.html`: kopja me emrin origjinal të aplikacionit.
- `assets/`: stilet, modulet, fotografitë, logot dhe moduli i trurit 3D.

Ngarko përmbajtjen e paketës në repository, jo vetëm skedarin HTML. Ruaje dosjen `assets` pranë HTML-së dhe mos ia ndrysho strukturën.

Faqja kryesore hap `index.html`. Edhe adresa që mbaron me `/fakulteti-online.html` hap të njëjtin aplikacion.

Bibliotekat e jashtme dhe disa integrime kërkojnë internet. Llogaritë, profilet dhe aprovimet përdorin databazën online; materialet e ngarkuara nga studenti dhe puna e tij mbeten lokale. Biblioteka e lëndëve hap materialet e publikuara në GitHub Releases drejtpërdrejt në lexuesin e app-it. Kërkimi i emrit në ASK përdor shërbimin e vet të veçantë. Shih `server/ask-name-validator/README.md`.

Pas publikimit, testo ngarkimin e materialeve, videot dhe transferimin mes pajisjeve në adresën publike.

## Modeli 3D

Burimi, atribuimi dhe licencat dokumentohen në `assets/brain/README.md`, `assets/brain/model-manifest.json` dhe `assets/brain/THREE-LICENSE.txt`.


## Artikujt dhe provimet nga arkiva

Përmbajtja vendoset te `assets/editorial-content.js`. Lista `articles` pranon artikuj të publikuar me titull, përmbledhje, paragrafë dhe fotografi; skema dokumentohet në skedar. Artikujt me fotografi shfaqen edhe si stories te Kreu. Përfshihet një artikull shembull për kontrollin e punimit para dorëzimit.

Lista `archiveExams` lidh ID-në ekzistuese të lëndës me pyetjet e provimit. Derisa të vendosen pyetjet, zgjedhja e lëndës është e mundshme dhe provimi shfaqet “Në përgatitje”. Nuk përzihen pyetje nga lëndë të tjera.

## Materialet e lëndëve brenda app-it

Biblioteka përfshin **1 335 materiale** të inventarit të 24 nëntorit 2026, në 33 lëndë të Psikologjisë dhe gjashtë semestra: 29 dosje kanë skedarë, katër janë bosh. Janë përjashtuar 11 skedarë teknikë `.DS_Store` dhe tri kopje të reklamës së verifikuar. Katalogu dhe lexuesi nuk hapin ndërfaqen e Drive-it.

Origjinalet dhe kopjet për lexim janë publikuar te [GitHub Releases](https://github.com/grenthoxha/fakulteti-online/releases), në paketa sipas lëndës. PDF-të, Word-i, slajdet dhe Excel-i lexohen brenda app-it; dokumentet Office kanë edhe kopje PDF. Fotot grupohen në galeri. Lexuesi ofron kalim faqeje, zmadhim, përshtatje, rrotullim dhe pamje teksti kur dokumenti përmban tekst. Faqja e fundit dhe materiali i hapur së fundi ruhen lokalisht, veçmas për çdo llogari. Origjinali mund të shkarkohet nga ikona përkatëse.

Skedarët SAV shfaqen si tabela, R si tekst, ndërsa raportet SPV shfaqin përmbajtjen e paketës; për analizat interaktive SPSS nevojitet programi përkatës. Origjinalet ruhen të pandryshuara. Një dokument i vjetër RTF që nuk konvertohej është përshtatur për lexim duke ruajtur të gjithë tekstin dhe figurat; origjinali mbetet i disponueshëm.

Materialet kërkojnë internet. Katalogu i lëndës dhe lexuesi PDF ngarkohen vetëm kur nevojiten. Shërbimi ekzistues i app-it ofron vetëm skedarët e miratuar, përmes pjesëve të verifikuara të paketave ZIP në Releases; app-i nuk shkarkon paketën e plotë për të hapur një material. Nuk përdoret proxy për URL arbitrare dhe ky shërbim nuk ndryshon databazën e llogarive. Kodet përkatëse gjenden te `server/account-approvals/lib/course-materials*.mjs`.

`assets/course-materials-index.js` lidh lëndët me katalogët te `assets/course-materials/`. Lexuesi është te `assets/course-material-reader.js`; PDF.js dhe licencat e tij ruhen te `assets/vendor/pdfjs/`. Biblioteka nuk krijon provime të planifikuara ose nota. Ndryshimet e ardhshme në dosjen burimore kërkojnë import dhe kontroll të ri.

Kontrollet: `node tests/course-materials.cjs`, `node tests/course-material-reader.cjs` dhe `node --test server/account-approvals/tests/course-materials.test.mjs`. Ato verifikojnë hartën e materialeve, përjashtimin e reklamës, hapjen native, ngarkimin sipas nevojës, ruajtjen sipas llogarisë, CORS dhe shërbimin e saktë të pjesëve të skedarit.

## Lëndët aktuale të Psikologjisë

Lista ndjek [programin e akredituar 2026–2029 të UP-së](https://uni-pr.edu/en/programs/fakulteti-filozofik/psikologji), kontrolluar më 24 nëntor 2026. Të 34 lëndët, semestrat dhe ECTS dokumentohen te `assets/psychology-programme-2026.json`. Lëndët e përbashkëta me programin e mëparshëm ruajnë ID-në, materialet dhe progresin; ndryshimi i semestrit nuk transferon materialin te lënda tjetër që zë pozicionin e vjetër. Katër lëndët e reja nuk trashëgojnë përmbajtje nga një lëndë tjetër. Katalogu ruan gjithashtu origjinalet e lëndëve që nuk janë më në program; ato mbeten në paketat Releases.

Për llogaritë ekzistuese, lista e zgjedhur ruhet dhe vetëm lëndët e reja obligative shtohen një herë. Nuk fshihen shënimet, progresi apo referencat e vjetra të ruajtura. Kontrolli: `node tests/psychology-programme.cjs`.

## Njoftimet e zgjedhura te Sallat e Lira

Vetëm administratori i verifikuar shikon **Sallat e Lira → Njoftimet e orarit**. Zgjidh lëndët ose profesorët, ose përputhjen e të dyve, dhe kohën para fillimit (15 minuta si parazgjedhje). Kërkimi dhe zgjedhjet këtu nuk ndryshojnë filtrat e sallave. Kryetarët dhe përdoruesit e tjerë nuk e kanë këtë mundësi. Prekja e njoftimit hap Sallat e Lira.

Në APK 1.0.12 kujtesat ruhen në një radhë të veçantë me logon e app-it dhe ndjekin lejen e njoftimeve të Android-it. Orari dhe rezervimet e datuara përditësohen kur hapet app-i; hape pas ndryshimeve të orarit. Pa lejen e alarmit të saktë Android mund ta vonojë njoftimin. Njoftimet varen edhe nga verifikimi periodik online i administratorit; pas 8 orësh pa verifikim ndalen deri në rilidhje. Dalja, heqja e rolit ose çaktivizimi i njoftimeve të administratorit i ndal. Në browser kontrollohen vetëm sa app-i është i hapur. Zgjedhjet ruhen për llogarinë në këtë pajisje.

## Videot për mësim

**Video mësimore** i organizon videot sipas lëndës dhe javës/kapitullit të syllabus-it. **Vazhdo shikimin** përdor minutën reale të ruajtur nga YouTube ose videoja direkte; progresi dhe shënimet ruhen veçmas për llogarinë në këtë pajisje. Hapet vetëm një luajtës aktiv, me kontrollet e tij dhe fullscreen. YouTube ruan cilësimet e veta dhe kërkon përkthimin nga anglishtja në shqip kur ofrohet nga videoja.

Poshtë videos gjenden **Përmbledhja**, **Transkripti** dhe **Shënimet**. Transkripti shfaqet vetëm kur i është shtuar videos; titrat e YouTube mbeten në luajtës. Shënimet ruhen automatikisht, edhe gjatë mbylljes ose kalimit në një video tjetër. Shiritat e app-it qëndrojnë të përdorshëm dhe Back e mbyll videon. Fotot e ruajnë pamjen dhe shfletimin ekzistues. Për embed-et e tjera, si Vimeo/Drive, ruhen kontrollet e ofruesit; vazhdimi automatik sipas minutës mbështetet te YouTube dhe videot direkte.

Ndryshimi shpërndahet nga web-i dhe përdoret edhe nga APK-ja 1.0.12 ekzistuese kur hapet me internet; nuk kërkon çinstalim ose version të ri native. Testet: `node tests/video-learning.cjs`, `node tests/youtube-story-controls.cjs`, `node tests/media-paging.cjs`, `node tests/bottom-navigation.cjs`.

## Video me scroll dhe pamja e dëgjimit

Te videot zgjidh **Mësim**, **Me scroll** ose **Dëgjo**. Pamja merr si referencë prezantimin publik të [Enis Rama në Google Play](https://play.google.com/store/apps/details?id=com.app.enisrama), me ngjyrat dhe lëndët e Fakultetit. Videot e hapura nga rrethet e Kreut nisin me scroll vertikal; biblioteka ofron edhe zgjedhje të drejtpërdrejtë të pamjes. Shfletimi i fotove ruhet. Vetëm videoja e zgjedhur ka një luajtës; kalimi bëhet pasi lëshohet gishti dhe ndalet scroll-i.

**Dëgjo** përdor të njëjtin luajtës të dukshëm të YouTube: play/pauzë, 15 sekonda para/prapa dhe shpejtësitë që ofron videoja. Minuta reale ruhet para kalimit mes pamjeve. Kjo është pamje për dëgjim në plan të parë; nuk nxirret audio, nuk krijohet MP3 dhe nuk premtohet dëgjim me ekran të kyçur. YouTube ndalet kur app-i fshihet ose luajtësi del nga pamja. Për audio të pavarura dhe dëgjim native në prapavijë duhen burime audio të veçanta. [Rregullat e YouTube](https://developers.google.com/youtube/terms/developer-policies).

Testet e scroll-it, kontrolleve reale, izolimit të llogarive dhe mbylljes: `node tests/media-feed.cjs`. Ndryshimi shfaqet edhe në APK-në ekzistuese pas rifreskimit online; nuk ka ndryshim native ose instalim të ri. Prova fizike në telefon mbetet e nevojshme.
