const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..'),html=require('../scripts/app-source.cjs')();
const part=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a))),line=a=>part(a,'\n');
const h=(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity).filter(x=>x!=null&&x!==false)});
const nodes=t=>t&&typeof t==='object'?[t,...t.children.flatMap(nodes)]:[];
const text=t=>t&&typeof t==='object'?t.children.map(text).join(''):String(t??'');
const c=vm.createContext({React:{createElement:h}});
vm.runInContext(line('const normalizeOfficialScheduleText =')+part('const officialCourseMatchScore =','const OFFICIAL_PSYCHOLOGY_SCHEDULE_TEST =')+line('const foldFacultyText =')+part('function getCourseTeachingStaff(','function formatFilozofikuProf(')+'this.staff=getCourseTeachingStaff;',c);
vm.runInContext(html.match(/const FILOZOFIKU_ROOMS_FALLBACK = (\{.*\});/)[0]+'this.rooms=FILOZOFIKU_ROOMS_FALLBACK;',c);
let checks=0;const ok=(v,m)=>{assert(v,m);checks++;};
const course={id:'course-a',title:'Psikologji zhvillimore I',chapters:[{id:'one'}],prof:'Sipas caktimit të fakultetit'},program={groupName:'Psikologji'};
let staff=c.staff(course,{program,data:c.rooms,yearId:1,groupId:'Grupi 1'});
ok(staff.professor==='Linda Hoxha'&&staff.assistant==='Natyra Agani','actual linked timetable separates lecturer and assistant');
ok(!c.staff({...course,title:'Psikologji e përgjithshme'},{program,data:c.rooms,yearId:1}).assistant,'unassigned Pozita entries never become names');
ok(!c.staff({...course,title:'Lëndë pa staf'},{program,data:c.rooms,yearId:1}).professor,'missing data does not invent a professor');
const event=(p,a,g='Psikologji-1BA',t=course.title)=>({p,a,g,t});
const data={rooms:[{e:[event('Prof. Linda Hoxha','Ligjërata'),event('Prof. Linda Hoxha','Ligjërata'),event('Prof. Ana Gashi','Ushtrime','Psikologji-1BA-Grupi 1'),event('Prof. Bora Gashi','Ushtrime','Psikologji-1BA-Grupi 2'),event('Gabim Viti','Ligjërata','Psikologji-2BA'),event('Gabim Drejtimi','Ligjërata','Punë Sociale-1BA'),event('Gabim Numri','Ligjërata','Psikologji-1BA','Psikologji zhvillimore II')]}]};
staff=c.staff(course,{program,data,yearId:1,groupId:'Grupi 1'});
ok(staff.professor==='Linda Hoxha','deduplicates names and excludes other years, directions and numbered course');
ok(staff.assistant==='Ana Gashi','uses current student group');
ok(c.staff(course,{program,data,yearId:1,groupId:'Grupi 2'}).assistant==='Bora Gashi','group changes update the assistant');
ok(!c.staff(course,{program,data,yearId:1,groupId:'Grupi 10'}).assistant,'group 1 cannot match group 10');
const schedule=[{courseId:course.id,branchId:'psikologji',yearId:1,type:'exercise',staffName:'Asist. Mira Gashi'},{courseId:course.id,branchId:'psikologji',yearId:1,type:'lecture',staffName:'Prof. Dr. Arta Berisha'},...['branch','year','course','seed'].map(kind=>({courseId:kind==='course'?'other':course.id,branchId:kind==='branch'?'other':'psikologji',yearId:kind==='year'?2:1,type:'lecture',staffName:'Nuk Duhet',starter:kind==='seed'}))];
staff=c.staff(course,{schedule,branchId:'psikologji',yearId:1});
ok(staff.professor==='Arta Berisha'&&staff.assistant==='Mira Gashi','personal staff remains scoped and excludes generated example entries');
ok(c.staff(course,{program,data,schedule,branchId:'psikologji',yearId:1}).professor==='Linda Hoxha','official recurring staff takes precedence');
ok(c.staff({...course,prof:'Prof. Dr. Arta Berisha',assistant:'Asist. Mira Gashi'}).assistant==='Mira Gashi','explicit course staff supports programmes without linked rooms');
ok(!c.staff({...course,prof:'Prof. Asistent Gabim',catalogStatus:'schedule'}).professor,'an imported exercise holder is not mislabeled as professor');
const renamed={...course,title:'Intervenimet kognitivo bihejviorale',scheduleAliases:['Intervenime kognitive-bihejviorale']};
const renamedData={rooms:[{e:[event('Prof. Mira Gashi','Ligjërata','Psikologji-2BA','Intervenime kognitive-bihejviorale')]}]};
ok(c.staff(renamed,{program,data:renamedData,yearId:2,courses:[renamed]}).professor==='Mira Gashi','renamed current course retains staff matching through its previous title');
ok(!c.staff({...renamed,scheduleAliases:[]},{program,data:renamedData,yearId:1,courses:[renamed]}).professor,'title aliases cannot bypass the student year boundary');
const selected={id:1,yearId:1,label:'Semestri I',courses:[course,{id:'course-b',title:'Lëndë pa staf',chapters:[]}]};
const opened=[];Object.assign(c,{window:{},getCoursesSelectedSemester:()=>({selected,semesters:[selected],keyOf:s=>s.yearId+':'+s.id}),readChapters:{'course-a_one':true},done:[],yearId:1,branchId:'psikologji',studentGroupId:'Grupi 1',academicSchedule:[],scheduleProgramData:c.rooms,getFacultyScheduleProgram:()=>program,fcReviews:{},sortedDeadlines:[],yr:{semesters:[selected]},enrolledCourseIds:['course-a','course-b'],actualRole:'student',coursesPastMenuOpen:false,renderCoursesManageButton:()=>null,openCourse:course=>opened.push(course.id),UNIT_UI_ICONS:{chev:'chevron'},unitUiIcon:()=>null});
vm.runInContext(part('  const renderCoursesSemesterList =','  /* ══ PROVIMET')+'this.render=renderCoursesSemesterList;',c);
const tree=c.render(),cards=nodes(tree).filter(n=>n.props.className?.split(' ').includes('course-summary-card'));
ok(cards.length===2,'keeps all enrolled course cards');
ok(cards.every(card=>!('data-course-palette' in card.props)),'course cards inherit the shared blue theme instead of per-course colors');
ok(!text(cards[0]).includes('Linda Hoxha')&&!nodes(cards[0]).some(n=>n.props.className?.includes('course-teaching-staff')),'course list leaves staff details inside the course');
ok(!text(cards[1]).includes('Prof.')&&!text(cards[1]).includes('Asist.'),'unknown staff does not clutter course list');
ok(text(cards[0]).includes('50%'),'original chapter and exam progress calculation retained');
cards[0].props.onClick();ok(opened[0]==='course-a','course opening action preserved');
const ring=nodes(cards[0]).find(n=>n.props.className?.includes('course-progress-ring'));ok(ring.props['aria-label'].startsWith('50%'),'compact ring exposes progress to accessibility');
c.done=[course.id];
const fullRing=nodes(c.render()).find(n=>n.props.className==='course-progress-ring');
const fullLabel=nodes(fullRing).find(n=>n.type==='text');
ok(text(fullLabel)==='100%'&&fullLabel.props.textAnchor==='middle'&&fullLabel.props.x===23&&fullLabel.props.textLength===28,'the widest percentage stays centered within the ring');
c.done=[];
// Upcoming exam badges follow the exam records and update on edits/deletion.
c.daysUntil=date=>({'past':-1,'today':0,'tomorrow':1,'later':8}[date]);
c.sortedDeadlines=[{courseId:course.id,date:'past',type:'exam'},{courseId:course.id,date:'today',type:'task',title:'Detyrë'},{courseId:'other',date:'today',type:'exam'},{courseId:course.id,date:'tomorrow',type:'exam'},{courseId:course.id,date:'later',type:'exam'}];
let list=c.render(),first=nodes(list).find(n=>n.props.key===course.id);
ok(text(first).includes('Provimi nesër')&&!text(first).includes('Detyrë'),'course shows upcoming exam instead of past exams or tasks');
c.sortedDeadlines=c.sortedDeadlines.filter(d=>d.date!=='tomorrow');
ok(text(nodes(c.render()).find(n=>n.props.key===course.id)).includes('Provimi pas 8 ditësh'),'deleting an exam exposes the next exam');
c.sortedDeadlines=[];ok(!text(c.render()).includes('Provimi '),'no exam badge or placeholder without an exam');
c.sortedDeadlines=[{courseId:course.id,date:'today',type:'exam'}];c.done=[course.id];
ok(text(nodes(c.render()).find(n=>n.props.key===course.id)).includes('Provimi sot'),'scheduled exam stays visible for a previously passed course');c.done=[];
// Staff resolves the opened course's own year and appears before learning tools.
Object.assign(c,{branchYears:[{id:1,semesters:[selected]}],uiLanguage:'sq'});
vm.runInContext(part('  const renderCourseTeachingStaff =','  const renderCourseStudyView =')+'this.staffView=renderCourseTeachingStaff;',c);
let staffView=c.staffView(course);
ok(text(staffView).includes('Profesori/jaLinda Hoxha')&&text(staffView).includes('Asistenti/jaNatyra Agani'),'course detail shows both named teaching roles');
ok(nodes(staffView).filter(n=>n.type==='dt').length===2&&nodes(staffView).filter(n=>n.type==='dd').length===2,'staff uses readable labelled details');
let calledYear;const previousProgram=c.getFacultyScheduleProgram;c.branchYears=[{id:2,semesters:[selected]}];c.getFacultyScheduleProgram=(id,year)=>{calledYear=year;return program;};c.staffView(course);
ok(calledYear===2,'opened course determines teaching year rather than current student year');c.branchYears=[{id:1,semesters:[selected]}];c.getFacultyScheduleProgram=previousProgram;
const learningWindow={React:{createElement:h}};
vm.runInNewContext(fs.readFileSync(path.join(root,'assets','course-learning-path.js'),'utf8'),{window:learningWindow});
const {build,ChapterList,Navigation}=learningWindow.FakultetiLearningPath;
const courseTabs=[], openChapter=index=>courseTabs.push(index), regularModel=build({course});
Object.assign(c,{hasCourseMaterials:false,lh:h,course,chapters:course.chapters,cards:[],quizzes:[],allChaptersRead:false,pathTargetIdx:0,pathTarget:null,pathTargetPlan:{steps:[]},pathTargetStep:0,pathStarted:false,progressPct:0,courseBook:null,bookBusy:false,bookInputRef:{},pickCourseBook(){},READ_ICONS:{},LESSON_ICONS:{},lessonIcon:()=>null,practiceSub:'Së shpejti',openCoursePractice(){},chapterKeyOf:idx=>course.id+'_'+course.chapters[idx].id,chapterTitleOf:()=> 'Kapitulli i parë',openCourseLecture:openChapter,courseLearningModel:regularModel});
c.window.FakultetiLearningPath={View:'LearningPath',ChapterList,Navigation};
vm.runInContext(part('    const renderCoursePath =','    const sheetRow =')+'this.path=renderCoursePath;',c);
let detail=c.path(),detailNodes=nodes(detail),staffIndex=detailNodes.findIndex(n=>n.props.className?.includes('course-teaching-staff'));
ok(staffIndex>=0&&staffIndex<detailNodes.findIndex(n=>n.type===ChapterList),'teaching staff precedes the inline list in an ordinary course');
const identity=detailNodes.find(n=>n.props.className==='course-overview-identity');
ok(nodes(identity).some(n=>n.type==='h1')&&nodes(identity).some(n=>n.props.className?.includes('course-teaching-staff')),'the course title and teaching staff share the text column beside the art');
ok(!text(detail).includes('Sipas caktimit'),'generic professor placeholder is not duplicated in course subtitle');
c.chapters=[];detail=c.path();ok(text(detail).includes('Linda Hoxha')&&!text(detail).includes('Materialet e kësaj lënde ende nuk janë shtuar.'),'course without chapters displays staff without the redundant material notice');
ok(['Leximi im','Mjete mësimi','Shënimet e mia'].every(label=>!text(detail).includes(label)),'an empty course shows none of the removed overview entries');
const maCourse={id:'up_socm_01_01',title:'Metodat e hulumtimit empirik',chapters:[]};
const maStaff=c.staff(maCourse,{program:{groupName:'Sociologji',studyLevel:'master'},data:{rooms:[{e:[{t:maCourse.title,p:'Prof. Master Ligjërues',a:'Ligjërata',g:'Psikologji-1BA · Sociologji-1MA'},{t:maCourse.title,p:'Prof. Bachelor Ligjërues',a:'Ligjërata',g:'Sociologji-1BA'}]}]},yearId:1});
ok(maStaff.professor==='Master Ligjërues','master teaching staff comes from the MA group rather than a same-named BA subject');
// The overview separates material browsing from the existing learning tools.
Object.assign(c,{chapters:course.chapters,hasCourseMaterials:true,unitStorage:{},ModalPortal:'Portal',openCourseTab:id=>courseTabs.push(id),openCourseSection:(selected,tab)=>courseTabs.push(tab)});
c.window.FakultetiCourseMaterials={hasCourse:()=>true,Section:'MaterialEntry'};
detail=c.path();const regularOutline=nodes(detail).find(n=>n.type===ChapterList);
ok(regularOutline?.props.model===regularModel&&nodes(detail).some(n=>n.type==='MaterialEntry')&&!text(detail).includes('Plan provues'),'a regular course uses the shared outline, real progress and separate materials');
nodes(ChapterList(regularOutline.props)).find(n=>n.type==='button').props.onClick();ok(courseTabs.at(-1)===0,'an ordinary chapter opens directly from the course overview');
ok(!text(detail).includes('Fillo leximin')&&!nodes(detail).some(n=>n.type==='input'),'overview leaves reader and upload actions inside their existing destinations');
nodes(detail).find(n=>n.type==='MaterialEntry').props.onOpen();ok(courseTabs.at(-1)==='materials','student-material entry navigates to the separate material page');
ok(!html.includes('setCourseMenuOpen')&&!html.includes('renderCourseLearning'),'the overflow menu and the duplicate weekly route are removed');
ok(html.includes("currentTab === 'materials' && renderCourseMaterials(course, true)")&&html.includes("currentTab === 'book' && courseBook && renderCourseBook()"),'material and previously saved book routes remain accessible');
Object.assign(c,{unitReadJson:()=>({}),openCourseBook(){},openCourseReader(){},openCourseLecture(){},UNIT_BOOK_POS:'book-position',formatLastStudied:()=>'',READ_ICONS:{book:'book'},renderCourseMaterials:()=>null});
const catalog=vm.createContext({BRANCHES:[],FILOZOFIKU_ROOMS_FALLBACK:c.rooms,FILOZOFIKU_SOURCE_URL:'official-timetable',FILOZOFIKU_PROGRAM_GROUPS:{'pune-sociale':'Punë Sociale',sociologji:'Sociologji'}});
vm.runInContext(line('const foldFacultyText =')+part('const SOCIAL_WORK_PSYCHOLOGY_PREVIEW =','function getCourseTeachingStaff('),catalog);
const catalogCourses=catalog.BRANCHES.flatMap(branch=>branch.years.flatMap(year=>year.semesters.flatMap(semester=>semester.courses)));
const pilot=catalogCourses.find(item=>item.id==='filo_pune-sociale_1_hyrje_ne_psikologji');
ok(pilot&&catalogCourses.filter(item=>item.syllabusPreview).length===1,'the timetable catalog gives the preview only to first-year Social Work Introduction to Psychology');
ok(Array.from(pilot.chapters,item=>item.week).join(',')==='1,2,3'&&pilot.chapters.every(item=>item.body.includes('Kontrollo kuptimin')),'all three preview weeks have readable material and a reflection question');
const pilotModel=build({course:pilot});
Object.assign(c,{course:pilot,chapters:pilot.chapters,hasCourseMaterials:false,openCourseLecture:openChapter,courseLearningModel:pilotModel});
const pilotView=c.path(), pilotOutline=nodes(pilotView).find(n=>n.type===ChapterList);
ok(text(pilotView).includes('Plan provues · OpenStax')&&text(pilotView).includes('0 nga 3 të përfunduar')&&pilotOutline?.props.model===pilotModel,'the pilot outline renders directly below the course tabs with progress and source');
const pilotNavigation=Navigation(nodes(pilotView).find(n=>n.type===Navigation).props);
ok(nodes(pilotNavigation).filter(n=>n.type==='button').map(text).join(',')==='Lënda,Shënimet','the pilot uses the inline chapter list in place of a duplicate Modules tab');
ok(!nodes(pilotView).some(n=>n.props.className==='course-overview-meta'),'the pilot header omits the duplicate chapter count');
const chapterRows=model=>nodes(ChapterList({...pilotOutline.props,model})).filter(n=>n.type==='button');
const initialRows=chapterRows(pilotModel);
ok(initialRows.length===3&&text(initialRows[0]).includes('Fillo')&&initialRows[0].props['data-current'],'three chapter titles are immediately visible and the first available action stands out');
ok(initialRows.every(row=>text(nodes(row).find(n=>n.props.className==='course-chapter-duration'))==='4 min'),'every chapter shows its own duration in the trailing column');
initialRows[0].props.onClick();ok(courseTabs.at(-1)===0,'one click opens the existing lecture action');
ok(initialRows.slice(1).every(row=>row.props.disabled&&!row.props.onClick&&text(row).includes('I mbyllur')),'locked titles stay visible without any action');
const [firstPilot,secondPilot]=pilotModel.chapters;
const progressedRows=chapterRows(build({course:pilot,read:{[firstPilot.key]:true},activities:{[secondPilot.key+':read']:{startedAt:1}}}));
ok(text(progressedRows[0]).includes('Përfunduar')&&!progressedRows[1].props.disabled&&text(progressedRows[1]).includes('Vazhdo'),'completion updates the row and advances the highlighted action');
Object.assign(c,{course,chapters:course.chapters,hasCourseMaterials:true,courseLearningModel:regularModel});
const oldNote='Shënimi i ruajtur më parë', store=new Map([['u_course_personal_notes',JSON.stringify({[course.id]:oldNote,other:'Lëndë tjetër'})]]);
const noteErrors=[];
let updatedNotes, noteStateIndex=0;
const noteState=[null,null];
const noteContext=vm.createContext({
  Date:class extends Date{constructor(...args){super(...(args.length?args:[2026,11,3,12]));}},
  activeUiLanguage:'sq', React:{createElement:h,useRef:current=>({current}),useState:()=>{
    const index=noteStateIndex++%noteState.length;
    return [noteState[index],value=>{noteState[index]=value;}];
  }},
  unitStorage:{getItem:key=>store.get(key),setItem:(key,value)=>store.set(key,value)},
  course,ModalPortal:'Portal',unitReaderIcon:()=>null,
  setCourseNoteRecords:value=>{updatedNotes=value;},showToast:(_message,icon)=>{if(icon==='⚠️')noteErrors.push(icon);}
});
vm.runInContext(part('const dateKey =','const daysUntil =')+part('  const saveCourseDayNote =','  const [done, setDone]')+
  'this.View=CourseDailyNotes;this.HomeNote=HomeCourseNote;this.save=saveCourseDayNote;this.read=readCourseNoteRecords;this.noteText=courseNoteText;this.add=appendCourseNote;',noteContext);
noteContext.save(course.id,'2026-12-01',()=> 'Ditë e parë');
noteContext.save(course.id,'2026-12-03',()=> 'Shënimi i sotëm');
noteContext.save(course.id,'2026-12-03',current=>current+'\nCitimi');
ok(updatedNotes[course.id].undated===oldNote&&updatedNotes.other==='Lëndë tjetër','first dated save preserves legacy notes and other courses');
ok(noteContext.noteText(updatedNotes[course.id])===`${oldNote}\n\nDitë e parë\n\nShënimi i sotëm\nCitimi`,'copy, search and profile can still read all notes as text');
const changes=[];
const noteProps={record:noteContext.read(noteContext.unitStorage)[course.id],onChange:(...args)=>changes.push(args),onAdd:text=>noteContext.add(course.id,text),onCopy(){}};
let noteTree=noteContext.View(noteProps);
const dayLabels=nodes(noteTree).filter(n=>n.props.className==='course-daily-note-toggle');
ok(dayLabels.map(n=>text(n.children[0].children[0])).join('|')==='Sot · 3 dhjetor 2026|1 dhjetor 2026|Pa datë','daily notes render newest first with undated notes last');
dayLabels[1].props.onClick();noteTree=noteContext.View(noteProps);
const dayEditor=nodes(noteTree).find(n=>n.type==='textarea');
dayEditor.props.onChange({target:{value:'Shënim i redaktuar'}});
ok(dayEditor.props.value==='Ditë e parë'&&changes[0][0]==='2026-12-01','editing a past day targets that day');
const findNotesButton=tree=>nodes(tree).find(n=>n.props['aria-label']==='Shto shënim');
const findDraft=tree=>nodes(tree).find(n=>n.type==='form');
const submit={preventDefault(){}};
findNotesButton(noteTree).props.onClick();noteTree=noteContext.View(noteProps);
let draftForm=findDraft(noteTree);
ok(nodes(draftForm).find(n=>n.type==='textarea').props.value===''&&nodes(draftForm).find(n=>n.props.type==='submit').props.disabled,'the footer icon opens a blank editor and prevents empty notes');
nodes(draftForm).find(n=>n.type==='textarea').props.onChange({target:{value:'  Shënim i ri  '}});
findDraft(noteContext.View(noteProps)).props.onSubmit(submit);
ok(updatedNotes[course.id]['2026-12-03']==='Shënimi i sotëm\nCitimi\n\nShënim i ri'&&!findDraft(noteContext.View(noteProps)),'saving a new note appends it to today without replacing the current text');
findNotesButton(noteContext.View(noteProps)).props.onClick();
nodes(findDraft(noteContext.View(noteProps))).find(n=>n.type==='textarea').props.onChange({target:{value:'Provo përsëri'}});
noteContext.unitStorage.setItem=()=>{throw Error('storage full');};
findDraft(noteContext.View(noteProps)).props.onSubmit(submit);
draftForm=findDraft(noteContext.View(noteProps));
ok(noteErrors.length===1&&nodes(draftForm).find(n=>n.type==='textarea').props.value==='Provo përsëri'&&noteContext.read(noteContext.unitStorage)[course.id]['2026-12-03'].includes('Shënim i ri'),'failed save preserves both the draft and stored notes');
nodes(draftForm).find(n=>n.type==='button'&&text(n)==='Anulo').props.onClick();
ok(!findDraft(noteContext.View(noteProps)),'cancel dismisses the editor');
Object.assign(c,{CourseDailyNotes:'DailyNotes',courseNoteRecords:updatedNotes,appendCourseNote:noteContext.add});
const notesView=c.path(true), noteViewNodes=nodes(notesView);
ok(noteViewNodes.some(n=>n.type==='DailyNotes')&&noteViewNodes.some(n=>n.type==='h1'),'notes appear below the retained course header and tabs');
noteContext.unitStorage.setItem=(key,value)=>store.set(key,value);
noteViewNodes.find(n=>n.type==='DailyNotes').props.onAdd('Nga lënda');
ok(updatedNotes[course.id]['2026-12-03'].endsWith('Nga lënda'),'the Notes tab appends to the selected course');
ok(!noteViewNodes.some(n=>n.type==='MaterialEntry'||['course-overview-entries','course-overview-tools'].includes(n.props.className)),'the Notes tab shows only notes below the tabs');
let homeDraft=null;
noteContext.React.useState=()=>[homeDraft,next=>{homeDraft=typeof next==='function'?next(homeDraft):next;}];
const homeCourses=[course,{id:'other',title:'Statistikë'}];
const homeNote=(courses=homeCourses)=>noteContext.HomeNote({courses,onSave:noteContext.add});
ok(homeNote([])===null,'home has no note action without accessible courses');
findNotesButton(homeNote()).props.onClick();
let homeForm=findDraft(homeNote());
const noteField=(form,type)=>nodes(form).find(n=>n.type===type);
ok(nodes(homeForm).find(n=>n.props.type==='submit').props.disabled,'a course and note are required');
noteField(homeForm,'select').props.onChange({target:{value:'other'}});
noteField(homeForm,'textarea').props.onChange({target:{value:'  Nga Kreu  '}});
homeForm=findDraft(homeNote());
homeForm.props.onSubmit(submit);
ok(!findDraft(homeNote())&&updatedNotes.other['2026-12-03']==='Nga Kreu'&&updatedNotes.other.undated==='Lëndë tjetër','home saves trimmed text to the chosen course without replacing older notes');
findNotesButton(homeNote([course])).props.onClick();
homeForm=findDraft(homeNote([course]));
ok(noteField(homeForm,'select').props.value===course.id,'a single accessible course is selected automatically');
noteField(homeForm,'textarea').props.onChange({target:{value:'Shënim në pritje'}});
noteContext.unitStorage.setItem=()=>{throw Error('storage full');};
findDraft(homeNote([course])).props.onSubmit(submit);
ok(noteField(findDraft(homeNote([course])),'textarea').props.value==='Shënim në pritje','failed home save keeps the draft open');
const tabMotion=[];
let rawTab, notesOpen;
const tabContext=vm.createContext({
  courseTabRef:{current:'path'}, navCtxRef:{current:{view:'course'}}, useCallback:fn=>fn,
  setTabRaw:value=>{rawTab=value;}, setCourseNotesOpen:value=>{notesOpen=value;},
  window:{FakultetiPageMotion:{prepare:value=>tabMotion.push(value)}}
});
vm.runInContext(part('  const setTab = useCallback(next =>','  const [activeCourseChapterIdx,')+'this.select=setTab;',tabContext);
tabContext.select('notes');
ok(notesOpen&&rawTab===undefined&&tabMotion.length===0,'opening notes on the overview keeps the route and scroll animation intact');
tabContext.select('path');
ok(!notesOpen&&tabMotion.length===0,'returning to the overview only collapses the notes');
tabContext.select('materials');tabContext.select('notes');
ok(notesOpen&&rawTab==='path'&&tabMotion.at(-1).to.tab==='path','opening notes from another section returns to the course overview');
const sharedLink = part('  const sharedCourseId =','  const buildMockExamQuestions =');
function sharedCourse(search, allowed, courses) {
  const opened = [], messages = [];
  let effect;
  const context = vm.createContext({
    URLSearchParams, window:{ location:{ search }, FakultetiApprovals:{ can:section=>allowed && section==='courses' } },
    allCourses:courses, actualRole:'student', retainedEnrolledCourseIds:[course.id],
    useRef:current=>({current}), useEffect:callback=>{ effect=callback; },
    openCourse:(...args)=>opened.push(args), showToast:message=>messages.push(message)
  });
  vm.runInContext(sharedLink,context);
  effect(); effect();
  return { opened, messages };
}
const linked = sharedCourse('?course=course-a',true,[course]);
ok(linked.opened.length===1&&linked.opened[0][0]===course&&linked.opened[0][1]===false,'course link opens the matching subject overview once through the normal permission-checked navigation');
const denied = sharedCourse('?course=course-a',false,[course]);
ok(denied.opened.length===0&&denied.messages.length===0,'accounts without course permissions do not process course links');
const missing = sharedCourse('?course=unknown',true,[course]);
ok(missing.opened.length===0&&missing.messages.length===1,'unknown course links leave navigation intact and explain the missing subject');
const originalCourse={id:'sample',cases:[{id:'base'}]};
const sampleBranch={years:[{semesters:[{id:'first',courses:[originalCourse]}]}]};
const catalogContext=vm.createContext({
 branch:sampleBranch, customData:{cases:{sample:[{id:'custom'}]}}, useMemo:read=>read()
});
const catalogSource=html.slice(html.indexOf('  const branchYears = useMemo('),html.indexOf('  const finalProgramYearId ='));
const deriveCatalog=vm.runInContext('()=>{'+catalogSource+'return branchYears;}',catalogContext);
for(let count=0;count<3;count++) {
 const cases=deriveCatalog()[0].semesters[0].courses[0].cases;
 ok(cases.map(item=>item.id).join(',')==='base,custom','catalog rebuild never duplicates a custom case');
}
ok(originalCourse.cases.length===1,'user cases do not mutate the original programme');
console.log(`PASS: ${checks} course card checks — staff roles, programme/year/group scope, missing names, progress and navigation.`);
module.exports={html,h,nodes,text,context:c,selected,course};
