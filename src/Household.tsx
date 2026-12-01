import {InteractiveTutorialProvider,useInteractiveTutorial,useTutorialHost} from './InteractiveTutorial';
import {pageTutorial} from './tutorialGuides';
import {useTextScale} from './useTextScale';
import {DraftScope,useDraftGroup} from './draftGroup';
import {useUnsavedChanges} from './useUnsavedChanges';
import './home-family-strip.css';
import PortalSearch from './PortalSearch';
import type {PortalResult} from './portalSearchData';
import GroceryTools from './GroceryTools';
import {useBottomNavigation} from './useBottomNavigation';
import {useOfflineGroceries,GroceryConnection,PortalSyncStatus} from './useOfflineGroceries';
import {savedTrip,saveTripStapleKeys} from './offlineShopping';
import GroceryEditor from './GroceryEditor';
import {groceryDetails,groceryMatches,groceryGroups,type GroceryGrouping} from './groceryData';
import HomeCountdowns from './HomeCountdowns';
import {createPortal} from 'react-dom';
import {ActivityBanner,ActivityDialog} from './HouseholdActivity';
import {useHouseholdActivity} from './useHouseholdActivity';
import {useHouseholdLastUse} from './useHouseholdLastUse';
import {loadActivityTarget,type HouseholdChange} from './householdActivityData';
import FamilyNotes,{NotesPreview,FamilyNoteDialog} from './FamilyNotes';
import MoreMenu from './MoreMenu';
import MealPlanner,{TodayMeal} from './MealPlanner';
import MealDialogs,{type MealDialogRequest} from './MealDialogs';
import {useMealPlanner} from './useMealPlanner';
import {useFamilyNotes} from './useFamilyNotes';
import type {FamilyNote} from './familyNotesData';
import GroceryStaples,{useGroceryStaples} from './GroceryStaples';
import {groceryCategories,normalizeGroceryTitle} from './groceryStaplesData';
import WeekOverview,{WeekPreview} from './WeekOverview.tsx';
import {homeEncouragement} from './homeEncouragement';
import {useHouseholdNavigation} from './useHouseholdNavigation';
import NotificationPrompt from './NotificationPrompt.tsx';
import GettingStarted from './GettingStarted.tsx';
import {gettingStartedProgress,saveGettingStarted} from './gettingStarted';
import SettingsDialog from './SettingsDialog';
import WelcomeTour from './WelcomeTour.tsx';
import FamilySetup from './FamilySetup.tsx';
import {familySetupProgress,saveFamilySetupStep,finishFamilySetup} from './familySetup';
import {welcomePending,finishWelcome} from './welcomeTour';
import PublicLinks from './PublicLinks';
import ReminderRow from './ReminderRow';
import {usePalette} from './palettes';
import {MemberNotices,useMemberContent} from './MemberContent';
import RatingPrompt from './RatingPrompt';
import SeasonalDecor,{hasSeasonalDecor} from './SeasonalDecor';
import ReminderEditor from './ReminderEditor';
import {reminderIsDone,type ReminderItem} from './taskReminders';
import {familyProfiles,matchesPerson} from './people';
import PersonFilter from './PersonFilter';
import CalendarScreen,{EventEditor,EventCard} from './Calendar';
import EventDetails from './EventDetails';
import {EventGuestContext} from './EventGuests';
import {useFamilyCalendar} from './useFamilyCalendar';
import {calendarCopyNotice,dayKey,eventEndDate,shiftDay,zonedISO,type FamilyEvent} from './calendarData';
import {loadHousehold,changeHousehold,type Member,type HouseholdPerson} from './data';
import {useEffect,useState,useCallback,useRef} from 'react';
import {Search,BookOpen,Home,Bell,Pencil,Repeat2,CalendarDays,ShoppingCart,ListChecks,Plus,ArrowUpRight,ChevronRight,Settings, X,Trash2,Check,Leaf,Heart,LogOut,RefreshCw,ExternalLink,Sun,House,CalendarPlus,Ellipsis} from 'lucide-react';
type Item=ReminderItem;
const categories=groceryCategories;

const tabs=[{name:'Home',icon:Home},{name:'Calendar',icon:CalendarDays},{name:'Groceries',icon:ShoppingCart},{name:'Reminders',label:'To Do',icon:ListChecks},{name:'More',icon:Ellipsis}];
export default function Household(props:Parameters<typeof HouseholdBody>[0]){return <InteractiveTutorialProvider key={props.userId+props.householdId} userId={props.userId} householdId={props.householdId}><EventGuestContext.Provider value={!props.offlineOnly}><DraftScope><HouseholdBody {...props}/></DraftScope></EventGuestContext.Provider></InteractiveTutorialProvider>}
function HouseholdBody({email,name,householdId,members,owner,onSignOut,userId,offlineOnly=false,onOfflineConnected}:{email:string;name:string;householdId:string;userId:string;members:Member[];owner:boolean;onSignOut:()=>unknown;offlineOnly?:boolean;onOfflineConnected?:()=>void}){
 useBottomNavigation();useTextScale();
 useHouseholdLastUse(householdId,!offlineOnly);
 const tutorial=useInteractiveTutorial();
 const pageDrafts=useDraftGroup()!;
 const pageGuard=useUnsavedChanges(pageDrafts.dirty,pageDrafts.busy,()=>{},pageDrafts.saveAll);
 const groceryGroupKey='hh:grocery-group:'+userId+':'+householdId;
 const [groceryGrouping,setGroceryGrouping]=useState<GroceryGrouping>(()=>{try{return localStorage.getItem(groceryGroupKey)==='store'?'store':'department'}catch{return 'department'}});
 function chooseGroceryGrouping(value:GroceryGrouping){setGroceryGrouping(value);try{localStorage.setItem(groceryGroupKey,value)}catch{}}
 const [searchOpen,setSearchOpen]=useState(false);const searchOpener=useRef<HTMLElement|null>(null);
 const [groceryEditor,setGroceryEditor]=useState<{item:Item|null;opener:HTMLElement|null}|null>(null);
 const [settingsEntry,setSettingsEntry]=useState<{page:'main'|'help'|'notifications'|'googleImport'|'household'|'feedback'|'updates'|'calendar';personalCalendarReturn?:'return'|'denied';outlookCalendarReturn?:'return'|'denied';opener?:HTMLElement;guide?:'install';importError?:string}>({page:'main'});
 const [checklistKey,setChecklistKey]=useState(0),[notificationRevision,setNotificationRevision]=useState(0),[eventAdded,setEventAdded]=useState(false);
 const [familySetup,setFamilySetup]=useState(()=>owner?familySetupProgress(userId,householdId):null);
 const closeFamilySetup=useCallback(()=>{finishFamilySetup(userId,householdId);setFamilySetup(null)},[userId,householdId]);
 const [welcomeOpen,setWelcomeOpen]=useState(()=>welcomePending(userId,householdId));
 const closeWelcome=useCallback(()=>{
  finishWelcome(userId,householdId);
  if(!gettingStartedProgress(userId,householdId).seen)setChecklistKey(value=>value+1);
  setWelcomeOpen(false);
 },[userId,householdId]);
 const memberContent=useMemberContent(userId,!offlineOnly);
 const [ratingOpen,setRatingOpen]=useState(false);
 const startRating=useCallback(()=>setRatingOpen(true),[]);
 useEffect(()=>{if(!memberContent.ratingEligible)setRatingOpen(false)},[memberContent.ratingEligible]);
 const appearance=usePalette(userId,memberContent.seasons);
 const familyCalendar=useFamilyCalendar(householdId);
 const familyNotes=useFamilyNotes(householdId);
 const meals=useMealPlanner(householdId);
 const activity=useHouseholdActivity(householdId,userId);
 const [activityFocus,setActivityFocus]=useState<{kind:'grocery'|'staple';id:string}|null>(null);
 const revealedActivity=useRef<typeof activityFocus>(null);
 const [moreMenu,setMoreMenu]=useState<{householdId:string;userId:string;opener:HTMLElement}|null>(null);
 const activeMoreMenu=moreMenu?.householdId===householdId&&moreMenu.userId===userId?moreMenu:null;
 useEffect(()=>setMoreMenu(null),[householdId,userId]);
 const mealDialogId=useRef(0);
 const [mealDialog,setMealDialog]=useState<{householdId:string;key:number;request:MealDialogRequest}|null>(null);
 const activeMealDialog=mealDialog?.householdId===householdId?mealDialog:null;
 function openMeal(request:MealDialogRequest){setMealDialog({householdId,key:++mealDialogId.current,request})}
 const [noteDialog,setNoteDialog]=useState<{householdId:string;note:FamilyNote|null;edit:boolean;opener:HTMLElement|null}|null>(null);
 const activeNoteDialog=noteDialog?.householdId===householdId?noteDialog:null;
 function openNote(note:FamilyNote|null,edit:boolean,opener?:HTMLElement){setNoteDialog({householdId,note,edit,opener:opener||(document.activeElement instanceof HTMLElement?document.activeElement:null)})}
 useEffect(()=>{setNoteDialog(null);setMealDialog(null)},[householdId]);
 const mutationPending=useRef(false);
 const [weekAnchor,setWeekAnchor]=useState(()=>dayKey(new Date()));
 useEffect(()=>setWeekAnchor(dayKey(new Date())),[householdId]);
 const [taskView,setTaskView]=useState<'todo'|'done'>('todo');
 const [reminderEditor,setReminderEditor]=useState<{item:Item|null}|null>(null);
 const [highlightReminder]=useState(()=>new URLSearchParams(location.search).get('reminder_task'));
 const [familyMembers,setFamilyMembers]=useState(members),[personFilter,setPersonFilter]=useState('all');
 const [householdName,setHouseholdName]=useState(()=>offlineOnly?savedTrip()?.name||'Your home':'Your home'),[familyPeople,setFamilyPeople]=useState<HouseholdPerson[]>([]);
 const profiles=familyProfiles(familyMembers,familyPeople);
 useEffect(()=>setFamilyMembers(members),[members]);
 const [eventDetails,setEventDetails]=useState<FamilyEvent|null>(null);
 const [eventEditor,setEventEditor]=useState<{event:FamilyEvent|null;date:string}|null>(null),[connectPanel,setConnectPanel]=useState(false),[connectError,setConnectError]=useState(''),[connecting,setConnecting]=useState(false);
 function addEvent(date=dayKey(new Date())){setEventEditor({event:null,date})}
 function editEvent(event:FamilyEvent){setEventEditor({event,date:dayKey(new Date(event.starts_at))})}
 const [notificationEvent,setNotificationEvent]=useState(()=>new URLSearchParams(location.search).get('reminder_event'));
 useEffect(()=>{if(!notificationEvent||familyCalendar.loading||!familyCalendar.ready)return;const target=familyCalendar.events.find(e=>e.id===notificationEvent);if(target)setEventDetails(target);setNotificationEvent(null);const url=new URL(location.href);url.searchParams.delete('reminder_event');url.searchParams.delete('reminder_date');history.replaceState(null,'',url.href)},[notificationEvent,familyCalendar.events,familyCalendar.loading,familyCalendar.ready]);
 const upcomingEvents=familyCalendar.events.filter(e=>matchesPerson(e,personFilter,profiles)).filter(e=>e.all_day?eventEndDate(e)>=dayKey(new Date()):new Date(e.ends_at)>new Date()).sort((a,b)=>a.starts_at.localeCompare(b.starts_at)).slice(0,5);
 const people=Array.from(new Set(['Everyone',...profiles.map(p=>p.name)]));
 const displayName=familyMembers.find(member=>member.user_id===userId)?.display_name||name;
 const initials=displayName.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
 const [reloading,setReloading]=useState(false);
 function refreshPage(){if(!navigator.onLine){setToast('Your saved grocery list is ready offline.');return}if(offlineOnly){void groceryOffline.sync();return}navigation.capture();setReloading(true);const url=new URL(location.href);url.searchParams.set('_refresh',Date.now().toString());location.replace(url.href)}
 useEffect(()=>{const url=new URL(location.href);if(url.searchParams.has('_refresh')){url.searchParams.delete('_refresh');history.replaceState(history.state,'',url.href)}},[]);
 const [data,setData]=useState<Item[]>([]),[calendarId,setCalendarId]=useState(''),[loading,setLoading]=useState(!offlineOnly),[error,setError]=useState(''),[busy,setBusy]=useState(false),[modal,setModal]=useState(''),[title,setTitle]=useState(''),[category,setCategory]=useState('Produce'),[person,setPerson]=useState('Everyone'),[due,setDue]=useState(''),[draftCal,setDraftCal]=useState(''),[filter,setFilter]=useState('All'),[toast,setToast]=useState(''),[now,setNow]=useState<Date|null>(null);
 const currentDay=dayKey(new Date());
 const currentHousehold=useRef(householdId),householdRequest=useRef(0);currentHousehold.current=householdId;
 const [loadedHouseholdId,setLoadedHouseholdId]=useState<string|null>(null);
 const [offlineEligible,setOfflineEligible]=useState(false);
 const groceryOffline=useOfflineGroceries(userId,householdId,householdName,data,
   !offlineOnly&&offlineEligible&&loadedHouseholdId===householdId&&!loading&&!error,groceryEditor||searchOpen?undefined:onOfflineConnected);
 const currentItems=[...(loadedHouseholdId===householdId?data.filter(item=>item.kind!=='grocery'):[]),
   ...(groceryOffline.items??(loadedHouseholdId===householdId?data.filter(item=>item.kind==='grocery'):[]))];
 const currentItemsLoading=loading||loadedHouseholdId!==householdId;
 const groceryLoading=!groceryOffline.trip&&currentItemsLoading;
 const groceryReadOnly=offlineOnly||!groceryOffline.online||groceryOffline.pending>0;
 const navigation=useHouseholdNavigation(userId,householdId,!groceryLoading,Boolean(welcomeOpen||familySetup!==null||modal||eventDetails||eventEditor||reminderEditor||connectPanel||activeNoteDialog||activeMealDialog||activeMoreMenu||activity.view||groceryEditor||searchOpen));
 const {tab:requestedTab,setTab:rawSetTab,setQuery,storeFilter,setStoreFilter}=navigation;
 const setTab:typeof rawSetTab=(...args)=>pageGuard.requestClose(()=>{pageDrafts.discardAll();rawSetTab(...args)});
 const tab=offlineOnly?'Groceries':requestedTab;
 const staples=useGroceryStaples(householdId,tab==='Groceries'&&!offlineOnly&&groceryOffline.online);
 const cachedStapleKeys=groceryOffline.trip?.stapleKeys;
 const hasShoppingTrip=!!groceryOffline.trip;
 useEffect(()=>{
  const keys=staples.keys;
  if(!hasShoppingTrip||!keys||!groceryOffline.online||offlineOnly)return;
  const savedKeys=savedTrip()?.stapleKeys;
  if(keys.length===savedKeys?.length&&keys.every((key,i)=>key===savedKeys[i]))return;
  void saveTripStapleKeys(userId,householdId,keys).catch(()=>{});
 },[staples.keys,hasShoppingTrip,userId,householdId,groceryOffline.online,offlineOnly]);
 useEffect(()=>{if(tab==='Home')familyCalendar.onRange(zonedISO(shiftDay(currentDay,-7)),zonedISO(shiftDay(currentDay,60)))},[tab,currentDay,familyCalendar.onRange]);
 useEffect(()=>{if(tab==='Home')meals.onRange(currentDay,shiftDay(currentDay,7))},[tab,currentDay,meals.onRange]);
 const refresh=useCallback(async(silent=false)=>{const request=++householdRequest.current;setNow(new Date());if(offlineOnly||!navigator.onLine){setLoading(false);return}if(!silent){setLoading(true);setError('')}try{const j=await loadHousehold(householdId);if(currentHousehold.current!==householdId||request!==householdRequest.current)return;setOfflineEligible(!j.transition);setData(j.items);setLoadedHouseholdId(householdId);setCalendarId(j.calendarId);setHouseholdName(j.householdName);setFamilyPeople(j.people);if(j.members)setFamilyMembers(j.members);setError('');}catch(e){if(currentHousehold.current===householdId&&request===householdRequest.current)setError(e instanceof Error?e.message:(e as {message?:string}).message||'Could not load household.');}finally{if(currentHousehold.current===householdId&&request===householdRequest.current)setLoading(false)}},[householdId,offlineOnly]);
 useEffect(()=>{setNow(new Date());void refresh();const resume=()=>{if(!document.hidden)void refresh(true)};const i=setInterval(resume,30000);window.addEventListener('focus',resume);window.addEventListener('pageshow',resume);window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);return()=>{householdRequest.current++;clearInterval(i);window.removeEventListener('focus',resume);window.removeEventListener('pageshow',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume)}},[refresh]);
 useEffect(()=>{if(!modal||modal==='settings')return;const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy)setModal('');if(e.key==='Tab'){const nodes=Array.from(document.querySelectorAll<HTMLElement>('.modal button:not(:disabled),.modal a,.modal input:not(:disabled),.modal select:not(:disabled),.modal summary')).filter(node=>node.getClientRects().length>0);const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener('keydown',onKey);const t=setTimeout(()=>{document.querySelector<HTMLElement>(modal==='settings'?'.modal-close':'.modal input')?.focus()},10);return()=>{document.removeEventListener('keydown',onKey);clearTimeout(t)}},[modal,busy]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(''),3000);return()=>clearTimeout(t)},[toast]);
 async function mutate(body:unknown){if(mutationPending.current)return false;mutationPending.current=true;setBusy(true);setError('');try{await changeHousehold(householdId,body);await refresh(true);return true}catch(e){setError(e instanceof Error?e.message:(e as {message?:string}).message||'Could not save.');return false}finally{mutationPending.current=false;setBusy(false)}}
 useEffect(()=>{const url=new URL(location.href);const result=url.searchParams.get('calendar_import');if(!result)return;setSettingsEntry({page:'googleImport',importError:result==='error'?(url.searchParams.get('calendar_message')||'Google import could not connect. Please try again.'):undefined});setModal('settings');url.searchParams.delete('calendar_import');url.searchParams.delete('calendar_message');history.replaceState(null,'',url.href)},[]);
 useEffect(()=>{
  const url=new URL(location.href),result=url.searchParams.get('personal_calendar');
  if(result!=='return'&&result!=='denied')return;
  setSettingsEntry({page:'calendar',personalCalendarReturn:result});setModal('settings');
  url.searchParams.delete('personal_calendar');history.replaceState(history.state,'',url.href);
 },[]);
 useEffect(()=>{
  const url=new URL(location.href),result=url.searchParams.get('outlook_calendar');
  if(result!=='return'&&result!=='denied')return;
  setSettingsEntry({page:'calendar',outlookCalendarReturn:result});setModal('settings');
  url.searchParams.delete('outlook_calendar');history.replaceState(history.state,'',url.href);
 },[]);
 useEffect(()=>{const params=new URLSearchParams(location.search);const result=params.get('calendar_connection');if(result){if(result==='connected'){setToast('Google Calendar connected.');familyCalendar.refresh()}else{setConnectError(params.get('calendar_message')||'Google Calendar could not connect.');setConnectPanel(true)}params.delete('calendar_connection');params.delete('calendar_message');history.replaceState(null,'',location.pathname+(params.size?'?'+params.toString():''))}},[]);
 useEffect(()=>{if(!highlightReminder||loading)return;document.getElementById('reminder-'+highlightReminder)?.scrollIntoView({block:'center'});const url=new URL(location.href);url.searchParams.delete('reminder_task');history.replaceState(null,'',url.href)},[highlightReminder,loading]);
 const today=currentDay;
 const weekProps={events:familyCalendar.events,items:currentItems,today,calendarLoading:familyCalendar.loading,calendarError:familyCalendar.error,itemsLoading:currentItemsLoading,itemsError:error,loadedRange:familyCalendar.loadedRange,meals:meals.plans,mealsError:meals.error,mealsLoadedRange:meals.loadedRange};
 const groceries=currentItems.filter(x=>x.kind==='grocery'),tasks=currentItems.filter(x=>x.kind==='task'),openG=groceries.filter(x=>!x.done),openT=tasks.filter(x=>!reminderIsDone(x,today)),doneT=tasks.filter(x=>reminderIsDone(x,today));
 const stapleKeys=staples.keys??cachedStapleKeys;
 const stapleNames=new Set(stapleKeys);
 const pickedUp=stapleKeys?groceries.filter(item=>item.done&&!stapleNames.has(normalizeGroceryTitle(item.title))):[];
 const groceryStores=[...new Map(groceries.filter(item=>item.grocery_store?.trim()).map(item=>[item.grocery_store!.trim().toLowerCase(),item.grocery_store!.trim()])).values()].sort((a,b)=>a.localeCompare(b));
 const activeStore=storeFilter==='all'||storeFilter==='none'||groceryStores.some(store=>'store:'+store.toLowerCase()===storeFilter)?storeFilter:'all';
 const matchGrocery=(item:Item)=>groceryMatches(item,'',activeStore);
 const visiblePickedUp=pickedUp.filter(matchGrocery);
 const filteredTasks=(taskView==='done'?doneT:openT).filter(x=>filter==='All'||x.person===filter||x.person==='Everyone').sort((a,b)=>taskView==='done'?(b.last_completed_at||'').localeCompare(a.last_completed_at||''):(a.due||'9999').localeCompare(b.due||'9999'));
 const todayTasks=openT.filter(x=>x.due&&x.due<=today);
 function openAdd(kind:string){if((kind!=='grocery'||!groceryOffline.trip)&&(offlineOnly||!groceryOffline.online)){setToast('Connect to add an item.');return}if(kind==='task'){setReminderEditor({item:null});return}setGroceryEditor({item:null,opener:document.activeElement as HTMLElement})}
 function navigationActive(destination:string){return tab===destination||(tab==='Week'&&destination==='Home')||((tab==='Meals'||tab==='Notes')&&destination==='More')}
 const tutorialCalendarView=useRef(navigation.calendarView);
 useTutorialHost(()=>{if(!tutorial.active)tutorialCalendarView.current=navigation.calendarView;else navigation.setCalendarView(tutorialCalendarView.current);pageDrafts.discardAll();setEventEditor(null);setReminderEditor(null);setGroceryEditor(null);setMealDialog(null);setNoteDialog(null);setEventDetails(null);setSearchOpen(false);setMoreMenu(null);setModal('');setConnectPanel(false)});
 function startTutorial(id:string){pageGuard.requestClose(()=>tutorial.start(id))}
 function navigate(destination:string,opener:HTMLElement){if(offlineOnly&&destination!=='Groceries'){setToast('Connect to open the rest of HH.');return}if(destination==='More'){if(welcomeOpen||familySetup!==null||modal||eventDetails||eventEditor||reminderEditor||connectPanel||activeNoteDialog||activeMealDialog||groceryEditor)return;setMoreMenu({householdId,userId,opener});return}setTab(destination)}
 function setting(){if(offlineOnly){setToast('Connect to open Settings.');return}setSettingsEntry({page:'main'});setDraftCal(calendarId);setModal('settings')}
 function setupSettings(page:'help'|'notifications'){setSettingsEntry({page,guide:page==='help'?'install':undefined});setModal('settings')}
 function showGettingStarted(){saveGettingStarted(userId,householdId,{dismissed:false});setChecklistKey(value=>value+1);setModal('');setTab('Home')}
 async function openSearchResult(result:PortalResult){
  const currentHome=householdId;
  if(result.kind==='page'||result.kind==='member'){
   setSearchOpen(false);
   if(result.page==='Household'){setSettingsEntry({page:'household'});setModal('settings')}
   else if(result.page==='Settings'){
    const page=result.id==='feedback'||result.id==='help'||result.id==='notifications'?result.id:'main';
    setSettingsEntry({page});setModal('settings');
   }
   else setTab(result.page);
   window.scrollTo({top:0});return;
  }
  if(result.kind==='grocery'){
   const local=groceries.find(item=>item.id===result.id);
   if(!local){
    if(!groceryOffline.online)throw Error('This item is not saved on this device.');
    const target=await loadActivityTarget(householdId,{household_id:householdId,entity_kind:'grocery',entity_id:result.id,action:'updated'});
    if(!target)throw Error('This item was removed. Retry search to update the results.');
    await refresh(true);
   }
   if(currentHousehold.current!==currentHome)return;
   setSearchOpen(false);setQuery('');setStoreFilter('all');setTab('Groceries',true);setActivityFocus({kind:'grocery',id:result.id});return;
  }
  if(!groceryOffline.online)throw Error('Connect to open this page.');
  const target=await loadActivityTarget(householdId,{household_id:householdId,entity_kind:result.kind,entity_id:result.id,action:'updated'});
  if(currentHousehold.current!==currentHome)return;
  if(!target)throw Error('This item was removed. Retry search to update the results.');
  setSearchOpen(false);setPersonFilter('all');setFilter('All');
  if(target.kind==='task'){setTab('Reminders');setTaskView(reminderIsDone(target.value,today)?'done':'todo');setReminderEditor({item:target.value})}
  else if(target.kind==='event'){setTab('Calendar');setEventDetails(target.value)}
  else if(target.kind==='note'){setTab('Notes');openNote(target.value,false,searchOpener.current||undefined)}
  else if(target.kind==='meal_plan'){setTab('Meals');openMeal({kind:'plan',plan:target.value,date:target.value.meal_date,opener:searchOpener.current})}
  else if(target.kind==='meal_recipe'){setTab('Meals');openMeal({kind:'recipe',recipe:target.value,opener:searchOpener.current})}
  else if(target.kind==='staple'){setTab('Groceries',true);setActivityFocus({kind:'staple',id:result.id})}
  else if(target.kind==='profile'){setSettingsEntry({page:'household'});setModal('settings')}
  window.scrollTo({top:0});
 }
 async function openActivity(change:HouseholdChange){
  const target=await loadActivityTarget(householdId,change);
  if(currentHousehold.current!==householdId)return;
  // Refresh lists before revealing their target, so an update isn't opened in
  // a stale list. Detail dialogs receive a freshly read, household-scoped row.
  if(change.entity_kind==='grocery'||change.entity_kind==='task'||change.entity_kind==='profile')await refresh(true);
  if(currentHousehold.current!==householdId)return;
  activity.close();setPersonFilter('all');setQuery('');setFilter('All');setStoreFilter('all');setActivityFocus(null);
  const kind=change.entity_kind;
  if(kind==='grocery'||kind==='staple'){
   setTab('Groceries',true);if(target)setActivityFocus({kind,id:change.entity_id});
  }else if(kind==='task'){
   setTab('Reminders');if(target?.kind==='task'){setTaskView(reminderIsDone(target.value,today)?'done':'todo');setReminderEditor({item:target.value})}
  }else if(kind==='event'){
   setTab('Calendar');if(target?.kind==='event')setEventDetails(target.value);
  }else if(kind==='note'){
   setTab('Notes');if(target?.kind==='note')openNote(target.value,false);
  }else if(kind==='meal_plan'||kind==='meal_recipe'){
   setTab('Meals');if(target?.kind==='meal_plan')openMeal({kind:'plan',plan:target.value,date:target.value.meal_date,opener:null});
   else if(target?.kind==='meal_recipe')openMeal({kind:'recipe',recipe:target.value,opener:null});
  }else if(kind==='profile'){setSettingsEntry({page:'household'});setModal('settings')}
  if(!target)setToast('This was removed. Showing the shared section instead.');
  window.scrollTo({top:0});
 }
 useEffect(()=>{
  if(!activityFocus||revealedActivity.current===activityFocus||activityFocus.kind!=='grocery'||tab!=='Groceries'||groceryLoading)return;
  const focused=currentItems.find(item=>item.kind==='grocery'&&item.id===activityFocus.id);
  if(focused?.done&&(stapleKeys?.includes(normalizeGroceryTitle(focused.title))||(!stapleKeys&&(!groceryOffline.online||staples.loadError)))){
   revealedActivity.current=activityFocus;
   setGroceryEditor({item:focused,opener:null});
   return;
  }
  const frame=requestAnimationFrame(()=>{const node=document.getElementById('grocery-'+activityFocus.id);if(node){revealedActivity.current=activityFocus;const picked=node.closest('details');if(picked)picked.open=true;node.focus({preventScroll:true});node.scrollIntoView({block:'center',behavior:'smooth'})}});
  return()=>cancelAnimationFrame(frame);
 },[activityFocus,tab,groceryLoading,currentItems,stapleKeys,groceryOffline.online,staples.loadError]);
 function row(item:Item){
  if(item.kind==='task')return <ReminderRow key={item.id} item={item} today={today} busy={busy} highlight={item.id===highlightReminder} onEdit={()=>setReminderEditor({item})} onToggle={async()=>{if(await mutate({action:'toggle',id:item.id,done:!item.done,version:item.reminder_version||1})&&!item.done)setToast(item.repeat_unit&&item.repeat_unit!=='none'?'Done. It will return on its next date.':'Moved to Done.')}} onDelete={()=>{if(confirm(`Remove “${item.title}”?`))mutate({action:'delete',id:item.id})}}/>;
  const quantity=item.grocery_quantity==null?'':Number(item.grocery_quantity).toLocaleString('en-CA',{maximumFractionDigits:3});
  const details=tab==='Groceries'?(groceryGrouping==='store'?'':item.grocery_store||''):groceryDetails(item);
  return <div id={'grocery-'+item.id} tabIndex={-1} className={'item grocery-row '+(item.done?'completed':'')+(activityFocus?.kind==='grocery'&&activityFocus.id===item.id?' activity-destination':'')} key={item.id}><button className="checkbox" disabled={busy} aria-label={`${item.done?'Uncheck':'Complete'} ${item.title}`} aria-pressed={!!item.done} onClick={()=>{if(groceryOffline.trip)void groceryOffline.toggle(item).catch(()=>setToast('Could not save that checkmark on this device.'));else void mutate({action:'toggle',kind:'grocery',id:item.id,done:!item.done,version:item.reminder_version||1})}}>{!!item.done&&<Check size={15}/>}</button>{tab==='Groceries'&&<span className={"grocery-qty"+(quantity.length>6?" is-long":"")} aria-label={quantity?`Quantity ${quantity}${item.grocery_unit?" "+item.grocery_unit:""}`:"Quantity not set"}><b>{quantity||"—"}</b>{quantity&&item.grocery_unit&&<small>{item.grocery_unit}</small>}</span>}<div className="item-copy"><span>{item.title}</span>{details&&<small className="grocery-item-details">{details}</small>}</div><button type="button" className="icon-button grocery-edit" aria-label={`Edit grocery ${item.title}`} disabled={busy||(!groceryOffline.trip&&groceryReadOnly)} onClick={event=>setGroceryEditor({item,opener:event.currentTarget})}><Pencil size={15}/></button><button className="delete" aria-label={`Delete ${item.title}`} disabled={busy||groceryReadOnly} onClick={()=>{if(confirm(`Remove “${item.title}”?`))mutate({action:'delete',kind:'grocery',id:item.id,version:item.reminder_version||1})}}><Trash2 size={15}/></button></div>
 }

 function empty(icon:React.ReactNode,heading:string,copy:string,action:string,onClick:()=>void){return <div className="empty"><div className="empty-icon">{icon}</div><h3>{heading}</h3><p>{copy}</p><button className="text-button" onClick={onClick}>{action}<Plus size={16}/></button></div>}
 const navigationBlocked=Boolean(pageDrafts.busy||welcomeOpen||familySetup!==null||modal||eventDetails||eventEditor||reminderEditor||connectPanel||activeNoteDialog||activeMealDialog||activeMoreMenu||activity.view||groceryEditor||searchOpen);
 const noticeReady=!offlineOnly&&!loading&&!navigationBlocked&&!tutorial.active&&!pageDrafts.dirty&&!pageGuard.confirmation;
 const keepRatingOpen=ratingOpen&&memberContent.ratingEligible;
 return <>
 <MemberNotices notices={memberContent.notices} userId={userId} ready={noticeReady&&!keepRatingOpen} onDismiss={memberContent.dismiss}/>
 {noticeReady&&memberContent.ratingEligible&&(keepRatingOpen||!memberContent.notices.length)&&
  <RatingPrompt onOpen={startRating} onSubmit={memberContent.completeRating} onSkip={()=>memberContent.completeRating()}/>}
 <div inert={pageDrafts.busy||welcomeOpen||familySetup!==null||modal==='settings'||activeNoteDialog!==null||activeMealDialog!==null||activeMoreMenu!==null||activity.view!==null||groceryEditor!==null||searchOpen} className={"shell"+(tab==='Calendar'?' calendar-page':tab==='Home'?' home-page':'')}><aside className="sidebar"><a className="brand" href="./" aria-label="HH" onClick={event=>{if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();setTab('Home');window.scrollTo({top:0})}}><span className="brand-mark"><img src="./icon.svg" alt=""/></span><span>{householdName}<small>A little more together.</small></span></a><div className="nav-label">YOUR EVERYDAY</div><nav>{tabs.map(t=><button key={t.name} data-tour={'nav-'+t.name} type="button" className={navigationActive(t.name)?'active':''} aria-current={navigationActive(t.name)?'page':undefined} aria-haspopup={t.name==='More'?'dialog':undefined} aria-expanded={t.name==='More'?activeMoreMenu!==null:undefined} aria-controls={t.name==='More'?'more-menu-dialog':undefined} onClick={event=>navigate(t.name,event.currentTarget)}><t.icon size={21}/>{t.label||t.name}{t.name==='Groceries'&&openG.length>0&&<span className="nav-count">{openG.length}</span>}</button>)}</nav><div className="sidebar-bottom"><div className="home-note"><Leaf size={24}/><p>Less keeping track.<br/>More being together.</p></div><button className="settings-link" onClick={setting}><Settings size={18}/>Settings</button><div className="account"><span className="avatar">{initials}</span><span>Your household<small>Private family space</small></span></div></div></aside>
 <div className="main-wrap"><div className="portal-header"><header className="topbar"><a href="./" className="mobile-brand" onClick={event=>{if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();setTab('Home');window.scrollTo({top:0})}}><img className="mobile-monogram" src="./icon.svg" alt=""/><span className="mobile-household-name">{householdName}</span></a><span className="breadcrumb">Our home <ChevronRight size={14}/> <b>{tab==='Reminders'?'To Do & Reminders':tab==='Notes'?'Family notes':tab==='Meals'?'Meal planner':tab}</b></span><div className="top-actions"><span className={"portal-connection-dot"+(!groceryOffline.online?" is-offline":"")} role="img" aria-label={groceryOffline.online?"Online":"Offline"} title={groceryOffline.online?(groceryOffline.pending?groceryOffline.pending+" changes waiting to sync":"Online"):"Offline"}/><button type="button" className="portal-search-trigger" data-tour="portal-search" aria-label="Search HH" aria-haspopup="dialog" onClick={event=>{searchOpener.current=event.currentTarget;setSearchOpen(true)}}><Search size={20}/></button><button type="button" className="refresh-home" onClick={refreshPage} disabled={reloading} aria-label="Refresh HH" aria-busy={reloading} title="Reload HH"><RefreshCw size={19} className={reloading?'spin':''}/></button><button className="avatar" onClick={setting} aria-label="Open Settings">{initials}</button></div></header><PortalSyncStatus state={groceryOffline} onReview={()=>setTab('Groceries')}/></div>
 <main>{tab==='Home'&&profiles.length>0&&<div className="home-family-strip" role="list" aria-label="Family members">{profiles.map(p=><span role="listitem" key={p.id} className="home-family-name"><i className="person-dot" style={{backgroundColor:p.color}} aria-hidden="true"/>{p.name}</span>)}</div>}{tab!=='Week'&&tab!=='Notes'&&tab!=='Meals'&&<div className="page-heading"><div><div className="eyebrow">{tab==='Home'?'HOME, SWEET HOME':householdName.toUpperCase()}</div><h1>{tab==='Home'?`${now&&now.getHours()>=17?'Good evening':now&&now.getHours()>=12?'Good afternoon':'Good morning'}, ${displayName}`:tab==='Reminders'?'A little less to remember.':tab==='Groceries'?'The shopping list.':'Our family calendar.'}</h1><p>{tab==='Home'?now?.toLocaleDateString('en-CA',{weekday:'long',month:'long',day:'numeric'})||'Your everyday, all together.':tab==='Groceries'?'Out of milk? Put it here. Everyone stays in the loop.':tab==='Reminders'?'Tasks, errands, and reminders, all together.':'One place for the plans that bring us together.'}</p></div>{tab==='Home'&&hasSeasonalDecor(appearance.paletteId)?<SeasonalDecor paletteId={appearance.paletteId}/>:(<div className="little-house" aria-hidden="true"><span className="sun"/><svg viewBox="0 0 240 120"><path d="M0 110Q40 55 90 90T175 65T240 85V120H0" fill="var(--theme-tint,#f2dce5)"/><path d="M30 120Q100 66 150 100T240 84V120" fill="var(--theme-line-strong,#e6bdce)"/><path d="M132 64l34-29 34 29v49h-68z" fill="var(--theme-surface,#fff9fc)"/><path d="M126 66l40-37 42 37" fill="none" stroke="var(--theme-accent,#a76881)" strokeWidth="9" strokeLinejoin="round"/><path d="M160 87h14v26h-14z" fill="var(--theme-accent,#a36077)"/><rect x="141" y="73" width="10" height="12" rx="3" fill="var(--theme-decoration,#d4a0b5)"/><ellipse cx="216" cy="70" rx="12" ry="36" fill="var(--theme-decoration,#c58ca5)"/><path d="M216 58v59" stroke="var(--theme-accent,#a76881)" strokeWidth="3"/></svg></div>)}</div>}
 {error&&!(tab==='Groceries'&&groceryOffline.trip)&&<div className="error" role="alert">{error}<button onClick={()=>refresh()}>Try again</button></div>}
 {tab==='Home'&&<>
<p className="home-encouragement"><Sun size={13} aria-hidden="true"/><span>{homeEncouragement(now||new Date())}</span></p>
<HomeCountdowns householdId={householdId} masters={familyCalendar.countdownMasters} today={today} error={familyCalendar.error} onRefresh={familyCalendar.refresh} onView={setEventDetails}/>
<ActivityBanner state={activity}/>
<section className="card today-card home-today-card"><div className="card-header"><div className="section-title"><span className="round-icon sage"><CalendarDays/></span><div><h2>Today &amp; coming up</h2></div></div><button className="subtle" onClick={()=>setTab('Calendar')}>Calendar<ChevronRight size={16}/></button></div><TodayMeal state={meals} today={today} onOpenPlan={(plan,opener)=>openMeal({kind:'plan',plan,date:plan.meal_date,opener})} onAdd={(date,opener,mealType)=>openMeal({kind:'plan',plan:null,date,mealType,edit:true,opener})} onAll={()=>{setTab('Meals');window.scrollTo({top:0})}}/>
<PersonFilter profiles={profiles} value={personFilter} onChange={setPersonFilter} label="Home agenda for"/><div className="home-events">{familyCalendar.loading&&!familyCalendar.events.length?<p className="quiet">Loading family plans…</p>:upcomingEvents.length?upcomingEvents.map(e=><EventCard key={e.id} event={e} onEdit={event=>setEventDetails(event)} profiles={profiles} showDate/>):!familyCalendar.error&&<div className="calendar-callout"><div className="date-tile"><span>{now?.toLocaleDateString('en-CA',{month:'short'})||'TODAY'}</span><b>{now?.getDate()||'—'}</b></div><div><h3>A little room for family time.</h3><p>Your shared calendar is ready. Add your first plan right here.</p><button className="text-button" onClick={()=>setTab('Calendar')}>Open family calendar<ChevronRight size={16}/></button></div></div>}{familyCalendar.error&&<p className="calendar-message" role="alert">{familyCalendar.error}</p>}</div><div className="today-tasks"><div className="mini-label">DUE TODAY {todayTasks.length>0&&<span>{todayTasks.length}</span>}</div>{todayTasks.length?todayTasks.slice(0,3).map(row):<p className="quiet"><Sun size={18}/> No reminders due today.</p>}</div><div className="quick-actions"><button className="button primary" onClick={()=>addEvent()}><CalendarPlus size={18}/>Add event</button><button className="button soft" data-tour="grocery-add" onClick={()=>openAdd('grocery')}><Plus size={19}/>Add grocery item</button></div></section>

<NotificationPrompt userId={userId} householdId={householdId} onEnabled={()=>setNotificationRevision(value=>value+1)} active={!loading&&!welcomeOpen&&familySetup===null&&!modal&&!eventDetails&&!eventEditor&&!reminderEditor&&!connectPanel&&!activeNoteDialog&&!activeMealDialog&&!activeMoreMenu&&!activity.view}/>{calendarCopyNotice(familyCalendar.connection,owner)&&<p className="calendar-copy-note" role="status">{calendarCopyNotice(familyCalendar.connection,owner)}</p>}<GettingStarted key={checklistKey} expandedByDefault={checklistKey>0} userId={userId} householdId={householdId} active={!loading&&!welcomeOpen&&familySetup===null&&!modal&&!eventDetails&&!eventEditor&&!reminderEditor&&!connectPanel&&!activeNoteDialog&&!activeMealDialog&&!activeMoreMenu&&!activity.view} hasEvent={eventAdded||familyCalendar.events.length>0} notificationRevision={notificationRevision} onAddEvent={()=>addEvent()} onInstall={()=>setupSettings('help')} onNotifications={()=>setupSettings('notifications')}/><WeekPreview {...weekProps} onOpen={()=>{setWeekAnchor(today);setTab('Week');window.scrollTo({top:0})}}/>
<div className="dashboard"> <section className="card grocery-card"><div className="card-header"><div className="section-title"><span className="round-icon sage"><ShoppingCart/></span><div><h2>Groceries</h2><p>{openG.length} {openG.length===1?'item':'items'} to pick up</p></div></div><button className="icon-button" data-tour="grocery-add" onClick={()=>openAdd('grocery')} aria-label="Add grocery item"><Plus size={21}/></button></div>{loading?<p className="quiet">Loading your shopping list…</p>:openG.length?<div className="preview-list">{openG.slice(0,4).map(row)}</div>:empty(<ShoppingCart size={24}/>,'A fresh list.','Add what you need. Check it off as you shop.','Add your first item',()=>openAdd('grocery'))}<button className="card-footer" onClick={()=>setTab('Groceries')}>Open shopping list<ChevronRight size={18}/></button></section>
 <section className="card task-card"><div className="card-header"><div className="section-title"><span className="round-icon peach"><ListChecks/></span><div><h2>To Do &amp; Reminders</h2><p>{openT.length} things to come back to</p></div></div><button className="text-button" data-tour="todo-add" onClick={()=>openAdd('task')}><Plus size={17}/>Add to do</button></div>{loading?<p className="quiet">Loading reminders…</p>:openT.length?<div>{openT.slice(0,4).map(row)}</div>:empty(<ListChecks size={24}/>,'The little things, remembered.','Tasks, errands, and reminders, all together.','Add to do',()=>openAdd('task'))}<button className="card-footer" onClick={()=>setTab('Reminders')}>Open To Do &amp; Reminders<ChevronRight size={18}/></button></section><NotesPreview state={familyNotes} onOpen={(note,opener)=>openNote(note,false,opener)} onAdd={opener=>openNote(null,true,opener)} onAll={()=>{setTab('Notes');window.scrollTo({top:0})}}/><div className="gentle-note"><Heart size={18}/><span>A place for everything. More time for each other.</span></div></div></>}
 {tab==='Week'&&<WeekOverview key={householdId} {...weekProps} anchor={weekAnchor} onAnchor={setWeekAnchor} onRange={familyCalendar.onRange} onMealRange={meals.onRange} onBack={()=>setTab('Home')} onRefresh={()=>{void refresh();void familyCalendar.refresh();void meals.refresh()}} onEvent={setEventDetails} onTask={item=>setReminderEditor({item})} onMeal={(plan,opener)=>openMeal({kind:'plan',plan,date:plan.meal_date,opener})} onAddEvent={addEvent} onAllTasks={()=>setTab('Reminders')} onMealPlanner={()=>{setTab('Meals');window.scrollTo({top:0})}} profiles={profiles}/>}
 {tab==='Meals'&&<MealPlanner key={householdId} state={meals} today={today} onBack={()=>setTab('Home')} onAdd={(date,opener,mealType)=>openMeal({kind:'plan',plan:null,date,mealType,edit:true,opener})} onOpenPlan={(plan,opener)=>openMeal({kind:'plan',plan,date:plan.meal_date,opener})} onAddRecipe={opener=>openMeal({kind:'recipe',recipe:null,edit:true,opener})} onOpenRecipe={(recipe,opener)=>openMeal({kind:'recipe',recipe,opener})} onShop={(plans,opener)=>openMeal({kind:'shop',plans,opener})}/>}
 {tab==='Notes'&&<FamilyNotes state={familyNotes} onBack={()=>setTab('Home')} onOpen={(note,opener)=>openNote(note,false,opener)} onAdd={opener=>openNote(null,true,opener)}/>}
 {tab==='Groceries'&&<section className="card full-card"><div className="list-toolbar"><div><h2>On the list <span className="count">{openG.length}</span></h2><p>{pickedUp.length>0&&<>{pickedUp.length} picked up · </>}Shared with your household</p></div><button className="button primary" disabled={!groceryOffline.trip&&groceryReadOnly} data-tour="grocery-add" onClick={()=>openAdd('grocery')}><Plus size={18}/>Add item</button></div><GroceryConnection state={groceryOffline}/><GroceryStaples data={staples} disabled={groceryReadOnly} tools={<GroceryTools grouping={groceryGrouping} onGrouping={chooseGroceryGrouping} store={activeStore} onStore={setStoreFilter} stores={groceryStores}/>} key={householdId} openItemId={activityFocus?.kind==='staple'?activityFocus.id:undefined} householdId={householdId} groceries={groceries} itemsLoading={loading} itemsError={error} onListChanged={()=>refresh(true)}/>{activeStore!=='all'&&<div className="active-grocery-filter"><button type="button" aria-label="Clear store filter" onClick={()=>setStoreFilter('all')}>{activeStore==='none'?'No store set':groceryStores.find(store=>'store:'+store.toLowerCase()===activeStore)||activeStore.slice(6)}<X size={14}/></button><span>{openG.filter(matchGrocery).length} of {openG.length} items</span></div>}{groceryLoading?<p className="quiet">Loading…</p>:(groceries.length===0||stapleKeys&&openG.length===0&&pickedUp.length===0)?empty(<ShoppingCart size={30}/>,'What do we need?','Build your list together, one item at a time.','Add an item',()=>openAdd('grocery')):<><div className="grocery-column-head" aria-hidden="true"><span/><span>Qty</span><span>Item</span></div>{groceryGroups(groceries.filter(matchGrocery),groceryGrouping).map(group=><section className={"category"+(groceryGrouping==='store'?" grocery-store-group":"")} key={group.key} aria-label={group.title}><h3>{group.title}<span>{group.items.length}</span></h3>{groceryGrouping==='store'?groceryGroups(group.items,'department').map(department=><section className="grocery-department" key={department.key} aria-label={group.title+" · "+department.title}><h4>{department.title}<span>{department.items.length}</span></h4>{department.items.map(row)}</section>):group.items.map(row)}</section>)}{visiblePickedUp.length>0&&<details className="picked"><summary>Picked up ({visiblePickedUp.length})</summary><p className="grocery-picked-help">Groceries outside Staples are saved here. You can edit an item and add it back.</p>{visiblePickedUp.map(row)}</details>}{!stapleKeys&&groceries.some(item=>item.done)&&<p className="grocery-picked-help" role="status">{!groceryOffline.online?'Connect to load Staples and view picked-up groceries.':staples.loadError?'Refresh HH to show picked-up groceries.':'Checking Staples…'}</p>}{activeStore!=='all'&&!openG.some(matchGrocery)&&!visiblePickedUp.length&&<p className="quiet">No items match this store.</p>}</>}</section>}
 {tab==='Reminders'&&<section className="card full-card todo-list"><div className="list-toolbar"><div><h2>To Do &amp; Reminders</h2><p>Plain to-dos or a nudge when you need it.</p></div><button className="button primary" data-tour="todo-add" onClick={()=>openAdd('task')}><Plus size={18}/>Add to do</button></div><div className="reminder-list-switch" role="group" aria-label="List view"><button type="button" aria-pressed={taskView==='todo'} onClick={()=>setTaskView('todo')}><ListChecks size={16}/>To do <span>{openT.length}</span></button><button type="button" aria-pressed={taskView==='done'} onClick={()=>setTaskView('done')}><Check size={16}/>Done <span>{doneT.length}</span></button></div><div className="filters">{['All',...people.filter(p=>p!=='Everyone'),'Everyone'].map(p=><button className={filter===p?'selected':''} key={p} onClick={()=>setFilter(p)}>{p}</button>)}</div>{taskView==='done'&&<p className="done-folder-help">Completed repeats stay here until their next date. You can still edit them.</p>}{loading?<p className="quiet">Loading…</p>:filteredTasks.length?filteredTasks.map(row):empty(<ListChecks size={30}/>,taskView==='done'?'Nothing in Done yet.':filter==='All'?'All clear for now.':'All clear here.',taskView==='done'?'Completed to-dos and reminders will appear here.':'Add a plain to-do, or give it a date, notification, and repeat.','Add to do',()=>openAdd('task'))}</section>}

 {tab==='Calendar'&&<CalendarScreen view={navigation.calendarView} onViewChange={navigation.setCalendarView} events={familyCalendar.events} loading={familyCalendar.loading} error={familyCalendar.error} connection={familyCalendar.connection} connectionError="" owner={owner} onConnect={()=>{setSettingsEntry({page:'calendar'});setModal('settings')}} onRefresh={familyCalendar.refresh} onRange={familyCalendar.onRange} onAdd={addEvent} onEdit={editEvent} onSearch={familyCalendar.search} profiles={profiles} personFilter={personFilter} onPersonFilter={setPersonFilter}/>}
 <footer className="page-footer"><House size={14}/> HH <span>Made for your everyday.</span><button type="button" className="page-tutorial-link" disabled={offlineOnly} onClick={()=>startTutorial(pageTutorial[tab]||'home')}>Show me how</button><PublicLinks onOpenNotices={offlineOnly?undefined:event=>{setSettingsEntry({page:'updates',opener:event.currentTarget});setModal('settings')}}/></footer></main></div>
 {createPortal(<nav inert={navigationBlocked} className="mobile-nav has-more-menu" aria-label="Main navigation">{tabs.map(t=><button key={t.name} data-tour={'nav-'+t.name} type="button" className={navigationActive(t.name)?'active':''} aria-current={navigationActive(t.name)?'page':undefined} aria-haspopup={t.name==='More'?'dialog':undefined} aria-expanded={t.name==='More'?activeMoreMenu!==null:undefined} aria-controls={t.name==='More'?'more-menu-dialog':undefined} onClick={event=>navigate(t.name,event.currentTarget)}><t.icon size={23}/><span>{t.label||t.name}</span></button>)}</nav>,document.body)}
 {modal&&modal!=='settings'&&<div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!busy)setModal('')}}><section role="dialog" aria-modal="true" aria-labelledby="modal-title" className="modal"><button className="modal-close icon-button" aria-label="Close dialog" disabled={busy} onClick={()=>setModal('')}><X/></button><div className={'round-icon '+(modal==='task'?'peach':'sage')}>{modal==='task'?<ListChecks/>:<ShoppingCart/>}</div><h2 id="modal-title">{modal==='task'?'One less thing to remember.':'What do we need?'}</h2><form onSubmit={async e=>{e.preventDefault();if(await mutate({action:'add',kind:modal,title,category,person,due})){setModal('');setToast(modal==='task'?'Task added.':'Added to the shopping list.')}}}><label>{modal==='task'?'Task':'Item'}<input autoFocus required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)} placeholder={modal==='task'?'e.g. Take out recycling':'e.g. Milk, 2 litres'}/></label>{modal==='grocery'?<label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>:<div className="form-grid"><label>Who’s on it?<select value={person} onChange={e=>setPerson(e.target.value)}>{people.map(p=><option key={p}>{p}</option>)}</select></label><label>Due date (optional)<input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label></div>}<button className="button primary wide" disabled={busy||!title.trim()}>{busy?'Saving…':modal==='task'?'Add reminder':'Add to groceries'}<Plus size={17}/></button></form>{error&&<p className="error" role="alert">{error}</p>}</section></div>}{eventDetails&&<EventDetails profiles={profiles} event={eventDetails} onClose={()=>setEventDetails(null)} onEdit={event=>{setEventDetails(null);editEvent(event)}}/>}{eventEditor&&<EventEditor event={eventEditor.event} date={eventEditor.date} profiles={profiles} connected={familyCalendar.source==='google'} onClose={()=>setEventEditor(null)} onSave={async(draft,current,requestId)=>{const saved=await familyCalendar.save(draft,current,requestId);setEventAdded(true);saveGettingStarted(userId,householdId,{eventAdded:true});return saved}} onLoadSeries={familyCalendar.loadSeries} onDelete={familyCalendar.remove}/>}
 {reminderEditor&&<ReminderEditor item={reminderEditor.item} people={people} onClose={()=>setReminderEditor(null)} onSave={async(draft,current)=>{await changeHousehold(householdId,{action:'save_reminder',reminder:draft,current});await refresh(true);setTaskView(current&&reminderIsDone({...current,...draft},today)?'done':'todo');setToast(current?'To do saved.':'Added to your list.')}}/>}
 {connectPanel&&<div className="modal-backdrop"><section role="dialog" aria-modal="true" aria-labelledby="connect-title" className="modal"><button className="modal-close icon-button" aria-label="Close Google connection" onClick={()=>setConnectPanel(false)}><X/></button><span className="round-icon sage"><CalendarDays/></span><h2 id="connect-title">Bring Google along.</h2><p className="modal-intro">Your shared plans and reminders live in HH. Google can show an optional copy.</p>{familyCalendar.connection.configured?<><div className="setup-note"><b>A calendar just for your family.</b><p>Connecting creates a dedicated copy of your HH plans in Google. Add and edit plans in HH; changes in Google do not change HH. Your other Google calendars stay separate. Existing Google-connected homes are transferred and checked before their source changes.</p></div><p className="google-privacy-note">HH uses Google access to update this optional copy and safely transfer existing connected calendars. HH plans and reminders work independently after the transfer. <a href="./privacy.html#google-calendar" target="_blank" rel="noopener">Read how Google data is used</a>.</p><button className="button primary wide" disabled={connecting} onClick={async()=>{setConnecting(true);setConnectError('');try{await familyCalendar.connect()}catch(e){setConnectError(e instanceof Error?e.message:'Could not connect Google.');setConnecting(false)}}}>{connecting?'Connecting…':'Connect Google Calendar'}</button></>:<div className="setup-note"><b>Google connection is being prepared.</b><p>Your family calendar already works here. Google syncing will be available once setup is complete.</p></div>}{connectError&&<p className="error" role="alert">{connectError}</p>}</section></div>}
 {toast&&!navigationBlocked&&<div className="toast" role="status"><Check size={17}/>{toast}</div>}</div>{searchOpen&&<PortalSearch key={userId+householdId} householdId={householdId} groceries={groceries} online={groceryOffline.online&&!offlineOnly} opener={searchOpener.current} onClose={()=>setSearchOpen(false)} onOpen={openSearchResult}/>}{groceryEditor&&<GroceryEditor householdId={householdId} item={groceryEditor.item} stores={groceryStores} groceries={groceries} opener={groceryEditor.opener} onSave={groceryOffline.trip?groceryOffline.save:undefined} onClose={()=>setGroceryEditor(null)} onSaved={async()=>{if(!groceryOffline.trip)await refresh(true);setToast(groceryOffline.trip?'Saved on this device. Changes sync when connected.':groceryEditor.item?'Grocery item updated.':'Added to the shopping list.')}}/>}{activity.view&&<ActivityDialog state={activity} onOpen={openActivity}/>} {activeMoreMenu&&<MoreMenu key={householdId+userId} activeTab={tab} opener={activeMoreMenu.opener} onSelect={destination=>{setMoreMenu(null);if(destination==='Meals'||destination==='Notes'){setTab(destination);window.scrollTo({top:0});return}setSettingsEntry({page:destination==='Feedback'?'feedback':'help'});setModal('settings')}} onClose={()=>setMoreMenu(null)}/>} {activeMealDialog&&<MealDialogs key={activeMealDialog.key} request={activeMealDialog.request} householdId={householdId} state={meals} today={today} groceries={groceries} itemsLoading={currentItemsLoading} itemsError={error} onListChanged={()=>refresh(true)} onOpenGroceries={()=>{setMealDialog(null);setTab('Groceries',true);requestAnimationFrame(()=>window.scrollTo({top:0,behavior:'instant'}))}} onClose={()=>setMealDialog(null)}/>} {activeNoteDialog&&<FamilyNoteDialog key={householdId} householdId={householdId} note={activeNoteDialog.note} edit={activeNoteDialog.edit} opener={activeNoteDialog.opener} state={familyNotes} onClose={()=>setNoteDialog(null)}/>} {modal==='settings'&&<SettingsDialog onInteractiveStart={startTutorial} initialPage={settingsEntry.page} opener={settingsEntry.opener} importError={settingsEntry.importError} personalCalendarReturn={settingsEntry.personalCalendarReturn} outlookCalendarReturn={settingsEntry.outlookCalendarReturn} onCalendarImported={()=>{void familyCalendar.refresh();setEventAdded(true);saveGettingStarted(userId,householdId,{eventAdded:true})}} initialGuide={settingsEntry.guide} onGettingStarted={showGettingStarted} name={displayName} email={email} userId={userId} householdId={householdId} householdName={householdName} owner={owner} members={familyMembers} people={familyPeople} paletteId={appearance.paletteId} paletteMessage={appearance.message} seasonalPalettes={memberContent.seasons} onPaletteChange={appearance.choose} onColorSaved={color=>setFamilyMembers(old=>old.map(m=>m.user_id===userId?{...m,calendar_color:color}:m))} onHouseholdSaved={()=>refresh(true)} calendarConnected={!!(familyCalendar.connection.googleConnected||familyCalendar.connection.connected)} calendarLegacy={familyCalendar.source==='google'} calendarTransition={familyCalendar.connection.copyStatus==='transition'} calendarCopyMessage={calendarCopyNotice(familyCalendar.connection,owner)} calendarConfigured={familyCalendar.connection.configured} onOpenCalendar={()=>{setModal('');setTab('Calendar')}} onConnectGoogle={()=>{setModal('');setConnectPanel(true)}} onGoogleCopyDisconnected={()=>{void familyCalendar.refresh();setToast('One-way Google copy disconnected.');}} onWelcome={()=>{setModal('');setWelcomeOpen(true)}} onClose={()=>setModal('')} onSignOut={onSignOut}/>} {pageGuard.confirmation} {familySetup&&<FamilySetup householdName={householdName} householdId={householdId} members={familyMembers} people={familyPeople} initialStep={familySetup.step} paletteFirst={familySetup.paletteFirst} onStep={step=>{const progress={...familySetup,step};saveFamilySetupStep(userId,householdId,progress);setFamilySetup(progress)}} onSaved={()=>refresh(true)} onFinish={closeFamilySetup} paletteId={appearance.paletteId} onPaletteChange={appearance.choose} paletteMessage={appearance.message} seasonalPalettes={memberContent.seasons}/>} {!familySetup&&welcomeOpen&&<WelcomeTour householdId={householdId} userId={userId} onInteractive={()=>{closeWelcome();setSettingsEntry({page:'help'});setModal('settings')}} initials={initials} owner={owner} paletteId={appearance.paletteId} paletteMessage={appearance.message} seasonalPalettes={memberContent.seasons} onPaletteChange={appearance.choose} onFinish={closeWelcome}/>}</>
}

