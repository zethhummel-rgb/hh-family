import {DraftScope,useDraftGroup} from './draftGroup';
import ProfileName from './ProfileName';
import {useUnsavedChanges,useModalScrollLock} from './useUnsavedChanges';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {Bell,BookOpen,CalendarDays,Check,ChevronLeft,ChevronRight,Download,House,LogOut,MailPlus,MessageSquare,Palette,ShieldCheck,UserRound,Users} from 'lucide-react';
import type {Member,HouseholdPerson} from './data';
import FamilySettings,{MyCalendarColor} from './FamilySettings';
import PaletteSettings from './PaletteSettings';
import NotificationSettings from './NotificationSettings';
import PilotInvites from './PilotInvites';
import DeletionSettings from './DeletionSettings';
import Tutorials from './Tutorials';
import {paletteById,type SeasonalPaletteId} from './palettes';
import {isCurrentAuthClient,supabase,staySignedIn} from './supabase';
import AccountSwitcher from './AccountSwitcher';
import {accountSwitchEligible,hasSavedSwitchAccount} from './accountSwitch';
import {stopDevicePush} from './push';
import GoogleCalendarImport from './GoogleCalendarImport';
import PersonalGoogleCalendar from './PersonalGoogleCalendar';
import ChoiceDialog from './ChoiceDialog';
import {googleRequest} from './calendarData';
import OutlookCalendar from './OutlookCalendar';
import CalendarSyncMap from './CalendarSyncMap';
import {bundledIOS} from './appAddress';
import {familyProfiles} from './people';
import Feedback from './Feedback';
import {MemberNoticeHistory} from './MemberContent';
import './settings.css';

type Page='main'|'profile'|'appearance'|'notifications'|'household'|'calendar'|'help'|'pilot'|'googleImport'|'accounts'|'feedback'|'updates';
const titles:Record<Page,string>={main:'Settings',profile:'Your profile',appearance:'Appearance',notifications:'Notifications',household:'Your household',calendar:'Calendar',help:'Help & tutorials',pilot:'Pilot invitations',googleImport:'Import Google calendar',accounts:'Switch account',feedback:'Send Feedback',updates:'Notices & updates'};
type Props={
 onInteractiveStart?:(id:string)=>void;
 initialPage?:'main'|'help'|'notifications'|'googleImport'|'household'|'feedback'|'updates'|'calendar';personalCalendarReturn?:'return'|'denied';outlookCalendarReturn?:'return'|'denied';opener?:HTMLElement;importError?:string;onCalendarImported:()=>unknown;initialGuide?:'install';onGettingStarted:()=>void;
 name:string;email:string;userId:string;householdId:string;householdName:string;owner:boolean;members:Member[];people:HouseholdPerson[];
 paletteId:string;paletteMessage:string;seasonalPalettes:readonly SeasonalPaletteId[];onPaletteChange:(id:string)=>void;onColorSaved:(color:string)=>void;onHouseholdSaved:()=>unknown;
 calendarConnected:boolean;calendarLegacy:boolean;calendarTransition?:boolean;calendarCopyMessage:string;calendarConfigured:boolean;onOpenCalendar:()=>void;onConnectGoogle:()=>void;onGoogleCopyDisconnected:()=>void;onWelcome:()=>void;onClose:()=>void;onSignOut:()=>unknown;
};
function Row({icon,title,detail,onClick}:{icon:ReactNode;title:string;detail?:string;onClick:()=>void}){
 return <button type="button" className="settings-row" data-tour={title==='Your profile'?'settings-profile':title==='Your household'?'settings-household':undefined} onClick={onClick}><span className="settings-row-icon" aria-hidden="true">{icon}</span><span className="settings-row-copy"><b>{title}</b>{detail&&<small>{detail}</small>}</span><ChevronRight size={17} aria-hidden="true"/></button>;
}
export default function SettingsDialog(props:Props){return <DraftScope><SettingsDialogBody {...props}/></DraftScope>}
function SettingsDialogBody(props:Props){
 const drafts=useDraftGroup()!;useModalScrollLock();
 const {initialPage='main',onInteractiveStart,importError,onCalendarImported,initialGuide,onGettingStarted,name,email,userId,householdId,householdName,owner,members,people,paletteId,paletteMessage,seasonalPalettes,onPaletteChange,onColorSaved,onHouseholdSaved,calendarConnected,calendarLegacy,calendarTransition=false,calendarCopyMessage,calendarConfigured,onOpenCalendar,onConnectGoogle,onWelcome,onClose,onSignOut}=props;
 const {opener,personalCalendarReturn,outlookCalendarReturn}=props;
 const useSyncMap=!calendarTransition&&!calendarLegacy&&!(owner&&calendarConnected);
 const [confirmOldGoogleDisconnect,setConfirmOldGoogleDisconnect]=useState(false);
 const [oldGoogleBusy,setOldGoogleBusy]=useState(false);
 const [oldGoogleError,setOldGoogleError]=useState('');
 async function disconnectOldGoogleCopy(){
  setConfirmOldGoogleDisconnect(false);
  setOldGoogleBusy(true);
  setOldGoogleError('');
  try{
   await googleRequest('legacy_disconnect',{householdId});
   props.onGoogleCopyDisconnected();
  }catch(e){setOldGoogleError(e instanceof Error?e.message:'Could not disconnect the old Google copy.');}
  finally{setOldGoogleBusy(false);}
 }
 const [history,setHistory]=useState<Page[]>(()=>{
  if(initialPage==='main'||initialPage==='updates')return [initialPage];
  return initialPage==='googleImport'?['main','calendar','googleImport']:['main',initialPage];
 });
 const [visited,setVisited]=useState<Page[]>(history),[host,setHost]=useState(false),[leaving,setLeaving]=useState(false),[error,setError]=useState('');
 const [profileDirty,setProfileDirty]=useState(false);
 const [feedbackDirty,setFeedbackDirty]=useState(false),[draftRevision,setDraftRevision]=useState(0);
 const finishingCalendar=initialPage==='calendar'&&(personalCalendarReturn==='return'||outlookCalendarReturn==='return');
 const [calendarSetupComplete,setCalendarSetupComplete]=useState(false);
 const finishCalendarSetup=useCallback(()=>setCalendarSetupComplete(true),[]);
 const guard=useUnsavedChanges(feedbackDirty||profileDirty||drafts.dirty,leaving||drafts.busy,onClose,drafts.saveAll);
 const clearDrafts=useCallback(()=>{drafts.discardAll();setFeedbackDirty(false);setProfileDirty(false);setDraftRevision(v=>v+1)},[feedbackDirty,profileDirty,drafts.discardAll]);
 const closeSettings=()=>guard.requestClose(()=>{clearDrafts();onClose()});
 const page=history.at(-1)!,dialog=useRef<HTMLElement>(null),heading=useRef<HTMLHeadingElement>(null),content=useRef<HTMLDivElement>(null);
 const hasBack=history.length>1;
 const hasBackRef=useRef(hasBack),closeRef=useRef(onClose),leavingRef=useRef(leaving);hasBackRef.current=hasBack;closeRef.current=closeSettings;leavingRef.current=leaving;
 const initials=name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase();
 const member=members.find(m=>m.user_id===userId),palette=paletteById(paletteId);
 const peopleCount=members.length+people.filter(p=>!p.linked_user_id).length;
 const canSwitchAccounts=accountSwitchEligible(email);
 const [pairedAccount,setPairedAccount]=useState(()=>canSwitchAccounts&&hasSavedSwitchAccount(userId,email));
 const authClient=supabase;
 const [adminAccount,setAdminAccount]=useState<{client:typeof authClient;userId:string}|null>(null);
 const canOpenAdmin=adminAccount?.client===authClient&&adminAccount.userId===userId&&isCurrentAuthClient(authClient);
 function open(next:Page){if(leaving||drafts.busy)return;guard.requestClose(()=>{clearDrafts();setVisited(old=>old.includes(next)?old:[...old,next]);setHistory(old=>old.at(-1)===next?old:[...old,next])})}
 function back(){guard.requestClose(()=>{clearDrafts();setHistory(old=>old.length>1?old.slice(0,-1):old)})}
 const backRef=useRef(back);backRef.current=back;
 useEffect(()=>{let active=true;supabase.rpc('pilot_status').then(({data})=>{if(active)setHost(!!data?.is_host)});return()=>{active=false}},[]);
 useEffect(()=>{
  let active=true;
  const {data:{subscription}}=authClient.auth.onAuthStateChange((_event,session)=>{
   if(!active||session?.user.id===userId&&session.user.email_confirmed_at)return;
   active=false;
   setAdminAccount(null);
  });
  async function checkAdminAccess(){
   const {data:auth,error:sessionError}=await authClient.auth.getSession();
   if(!active||!isCurrentAuthClient(authClient)||sessionError||auth.session?.user.id!==userId||!auth.session.user.email_confirmed_at)return;
   const {data,error}=await authClient.rpc('hh_admin_status');
   if(active&&isCurrentAuthClient(authClient)&&!error&&data?.is_admin===true)setAdminAccount({client:authClient,userId});
  }
  void checkAdminAccess().catch(()=>{});
  return()=>{active=false;subscription.unsubscribe()};
 },[authClient,userId]);
 useEffect(()=>{
  const previous=opener??(document.activeElement instanceof HTMLElement?document.activeElement:null);
  const keys=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();if(leavingRef.current)return;if(finishingCalendar||!hasBackRef.current)closeRef.current();else backRef.current();return}
   if(e.key!=='Tab')return;
   const nodes=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary')||[]).filter(node=>node.getClientRects().length>0);
   const first=nodes[0],last=nodes.at(-1);
   if(e.shiftKey&&(document.activeElement===first||document.activeElement===heading.current)){e.preventDefault();last?.focus()}
   else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===heading.current)){e.preventDefault();first?.focus()}
  };
  document.addEventListener('keydown',keys);
  return()=>{document.removeEventListener('keydown',keys);if(previous?.isConnected)previous.focus({preventScroll:true})};
 },[opener,finishingCalendar]);
 useEffect(()=>{content.current?.scrollTo({top:0});heading.current?.focus();if(page==='help'&&initialGuide==='install'){const timer=setTimeout(()=>(content.current?.querySelector('[data-safari-install-guide]')||content.current?.querySelector('[data-install-guide]'))?.scrollIntoView({block:'start'}),0);return()=>clearTimeout(timer)}},[page,initialGuide]);
 const screen=(id:Page,children:ReactNode)=>visited.includes(id)?<div key={id+draftRevision} className={'settings-page settings-page-'+id} hidden={page!==id} inert={page!==id}>{children}</div>:null;
 return <div className={'settings-backdrop'+(finishingCalendar?' calendar-finish-backdrop':'')} onClick={e=>{if(e.target===e.currentTarget&&!leaving)closeSettings()}}><section className={'settings-dialog'+(finishingCalendar?' calendar-finish-dialog':'')} ref={dialog} role="dialog" aria-modal="true" aria-labelledby="settings-title">
  <header className="settings-toolbar"><div>{finishingCalendar?<CalendarDays size={21} aria-hidden="true"/>:!hasBack?<img src="./icon.svg" alt="HH"/>:<button type="button" className="settings-back" disabled={leaving||drafts.busy} onClick={back} aria-label={`Back to ${titles[history.at(-2)||'main']}`}><ChevronLeft size={21}/>Back</button>}</div><h2 ref={heading} tabIndex={-1} id="settings-title">{finishingCalendar?(calendarSetupComplete?'Calendar connected':'Finish calendar setup'):titles[page]}</h2><button type="button" className="settings-toolbar-done" disabled={leaving||drafts.busy} onClick={closeSettings}>{finishingCalendar?'Close':'Done'}</button></header>
  <div className="settings-content" ref={content} inert={leaving||drafts.busy} aria-busy={leaving||drafts.busy}>
   {finishingCalendar?(outlookCalendarReturn==='return'?
    <OutlookCalendar householdId={householdId} userId={userId} returned={outlookCalendarReturn} onSetupComplete={finishCalendarSetup} onSetupCancel={closeSettings}/>:
    <PersonalGoogleCalendar householdId={householdId} userId={userId} returnResult={personalCalendarReturn} onSetupComplete={finishCalendarSetup} onSetupCancel={closeSettings}/>):<>
   {screen('main',<>
    <p className="settings-intro">A little more at home.</p>
    <button type="button" data-tour={canSwitchAccounts?undefined:'settings-profile'} className="settings-account-card" onClick={()=>open(canSwitchAccounts?'accounts':'profile')}><span className="settings-person-avatar">{initials}</span><span><b>{name}</b><small>{email}</small><em>{canSwitchAccounts?'Switch account · Your profile':'Your profile & calendar colour'}</em></span><ChevronRight size={18}/></button>
    <section className="settings-group" aria-labelledby="settings-personal"><h3 id="settings-personal">Personal</h3><div className="settings-group-rows">{canSwitchAccounts&&<Row icon={<UserRound size={19}/>} title="Your profile" detail="Your calendar colour" onClick={()=>open('profile')}/>}<Row icon={<Palette size={19}/>} title="Appearance" detail={palette.name} onClick={()=>open('appearance')}/><Row icon={<Bell size={19}/>} title="Notifications" detail="Reminders on this device" onClick={()=>open('notifications')}/></div></section>
    <section className="settings-group" aria-labelledby="settings-home"><h3 id="settings-home">Your home</h3><div className="settings-group-rows"><Row icon={<Users size={19}/>} title="Your household" detail={`${householdName} · ${peopleCount} ${peopleCount===1?'person':'people'}`} onClick={()=>open('household')}/><Row icon={<CalendarDays size={19}/>} title="Calendar" detail={calendarTransition?'Moving from the original HH app':calendarLegacy?'Google transfer pending':calendarConnected?'HH calendar · Google copy':'Your shared family calendar'} onClick={()=>open('calendar')}/>{host&&<Row icon={<MailPlus size={19}/>} title="Pilot invitations" detail="Invite a separate household" onClick={()=>open('pilot')}/>}</div></section>
    {canOpenAdmin&&<section className="settings-group" aria-labelledby="settings-admin"><h3 id="settings-admin">Admin</h3><div className="settings-group-rows">
     <a className="settings-row settings-navigation-link" href="./admin.html" onClick={event=>{if(!isCurrentAuthClient(authClient))event.preventDefault()}}><span className="settings-row-icon" aria-hidden="true"><ShieldCheck size={19}/></span><span className="settings-row-copy"><b>Admin Dashboard</b><small>Manage pilot access and households</small></span><ChevronRight size={17} aria-hidden="true"/></a>
    </div></section>}
    <section className="settings-group" aria-labelledby="settings-help"><h3 id="settings-help">A helping hand</h3><div className="settings-group-rows"><Row icon={<BookOpen size={19}/>} title="Help & tutorials" detail="Phone guides & the quick tour" onClick={()=>open('help')}/><Row icon={<MessageSquare size={19}/>} title="Send Feedback" detail="Share a comment or suggest a new feature" onClick={()=>open('feedback')}/></div></section>
    <div className="settings-account-footer"><small>Signed in as {email}</small><button type="button" disabled={leaving} onClick={async()=>{if(leavingRef.current)return;leavingRef.current=true;setLeaving(true);setError('');try{try{await stopDevicePush(householdId)}catch{}const result=await onSignOut();if(result&&typeof result==='object'&&'error' in result&&result.error)throw result.error}catch(e){setError((e as {message?:string}).message||'Could not sign out. Please try again.');leavingRef.current=false;setLeaving(false)}}}><LogOut size={15}/>{leaving?'Signing out…':pairedAccount?'Sign out of both accounts':'Sign out'}</button>{pairedAccount&&<small>{staySignedIn()?'Removes both saved sign-ins from this device.':'Removes both sign-ins from this tab.'}</small>}</div>
    {error&&<p className="error" role="alert">{error}</p>}
    <button type="button" className="button primary wide settings-finish" disabled={leaving||drafts.busy} onClick={closeSettings}>Done<Check size={17}/></button>
   </>)}
   {canSwitchAccounts&&page==='accounts'&&<AccountSwitcher key={userId} userId={userId} email={email} onBusy={busy=>{leavingRef.current=busy;setLeaving(busy)}} onProfile={()=>open('profile')} onSavedState={setPairedAccount}/>}
   {screen('profile',<><div className="settings-page-intro"><UserRound size={25}/><p>Your own account, with one shared home.</p></div><dl className="settings-profile-details"><div><dt>Name</dt><dd>{name}</dd></div><div><dt>Email</dt><dd>{email}</dd></div><div><dt>Role</dt><dd>{owner?'Household owner':'Family member'}</dd></div></dl><ProfileName name={name} userId={userId} householdId={householdId} onSaved={onHouseholdSaved} onDirty={setProfileDirty} onBusy={busy=>{leavingRef.current=busy;setLeaving(busy)}}/><div className="settings-detail-card"><MyCalendarColor member={member} householdId={householdId} userId={userId} onSaved={onColorSaved}/></div>{owner?<p className="settings-caption">To delete your account and entire home, open <button type="button" className="text-button" onClick={()=>open('household')}>Your household</button>.</p>:<DeletionSettings owner={false} email={email} householdId={householdId} householdName={householdName} protectedAccount={host} onBusy={busy=>{leavingRef.current=busy;setLeaving(busy)}}/>}</>)}
   {screen('appearance',<><p className="settings-page-description">Choose a look for HH. Your selection saves automatically on this device.</p><div className="settings-detail-card"><PaletteSettings value={paletteId} onChange={onPaletteChange} message={paletteMessage} seasons={seasonalPalettes}/></div></>)}
   {screen('feedback',<Feedback onDirty={setFeedbackDirty} key={userId+householdId} userId={userId} householdId={householdId} onBusy={busy=>{leavingRef.current=busy;setLeaving(busy)}}/>)}
   {page==='updates'&&<MemberNoticeHistory key={userId} userId={userId}/>}
   {screen('notifications',<div className="settings-detail-card"><NotificationSettings householdId={householdId} userId={userId}/></div>)}
   {screen('household',<><div className="settings-page-intro"><House size={25}/><p>{owner?'Manage your home and the people who share it.':'The people sharing your home. Your household owner manages invitations and profiles.'}</p></div><div className="settings-detail-card"><FamilySettings householdName={householdName} people={people} onHouseholdSaved={onHouseholdSaved} owner={owner} members={members} householdId={householdId}/></div>{owner&&<DeletionSettings owner email={email} householdId={householdId} householdName={householdName} protectedAccount={host} onBusy={busy=>{leavingRef.current=busy;setLeaving(busy)}}/>}</>)}
   {screen('calendar',bundledIOS?<>
    <div className="settings-detail-card">
     <h3>Family calendar</h3>
     <p>Use your shared calendar here. Manage Google Calendar and Outlook connections in HH on the web under Settings → Calendar.</p>
     <a className="button soft" href="https://app.hhfamily.ca/" target="_blank" rel="noopener noreferrer">Open HH on the web</a>
    </div>
    <div className="settings-group-rows"><Row icon={<CalendarDays size={18}/>} title="Open family calendar" onClick={onOpenCalendar}/></div>
   </>:useSyncMap?<>
    <CalendarSyncMap key={householdId+':'+userId}>
     <PersonalGoogleCalendar householdId={householdId} userId={userId} returnResult={personalCalendarReturn}/>
     <OutlookCalendar householdId={householdId} userId={userId} returned={outlookCalendarReturn}/>
    </CalendarSyncMap>
    <div className="settings-group-rows calendar-map-links">
     <Row icon={<CalendarDays size={18}/>} title="Open family calendar" onClick={onOpenCalendar}/>
     <Row icon={<Download size={18}/>} title="Import Google events once" onClick={()=>open('googleImport')}/>
     <Row icon={<BookOpen size={18}/>} title="Calendar setup & import guides" onClick={()=>open('help')}/>
    </div>
   </>:<><div className="settings-page-intro"><CalendarDays size={25}/><p>See your household’s plans in HH and connect the calendars you use.</p></div>{(calendarTransition||calendarLegacy||(owner&&calendarConnected))&&<div className="settings-detail-card settings-calendar-card"><h3>{calendarTransition?'Moving your family to HH':calendarLegacy?'Existing Google calendar':'Existing Google copy'}</h3><span className="settings-connection"><i className={calendarConnected?'connected':''}/>{calendarTransition?'Both apps share the same plans':calendarLegacy?'Existing calendar active':calendarConnected?'Google copy enabled':'Google copy off'}</span><p>{calendarTransition?'Your calendar and lists stay shared with the original HH app until everyone has moved. Your original app keeps working.':calendarLegacy?'Your existing Google calendar keeps working until its plans have been preserved and verified in HH.':'HH saves your plans and sends reminders. Google can show a copy. Make changes in HH; edits in Google do not change your HH calendar.'}</p>{calendarCopyMessage&&<p className="calendar-copy-note" role="status">{calendarCopyMessage}</p>}{!calendarTransition&&(owner?<button type="button" className="button soft wide" disabled={!calendarConfigured} onClick={onConnectGoogle}>{calendarConnected?'Reconnect Google':'Connect Google'}</button>:<p className="settings-caption">Your household owner manages the Google connection.</p>)}{!calendarTransition&&!calendarLegacy&&owner&&calendarConnected&&<>
    <button type="button" className="text-button" disabled={oldGoogleBusy} onClick={()=>{setOldGoogleError('');setConfirmOldGoogleDisconnect(true)}}>Disconnect one-way Google copy</button>
    {oldGoogleError&&<p className="error" role="alert">{oldGoogleError}</p>}
    {confirmOldGoogleDisconnect&&<ChoiceDialog title="Disconnect the one-way Google copy?" onCancel={()=>setConfirmOldGoogleDisconnect(false)} actions={[{label:'Keep connected',run:()=>setConfirmOldGoogleDisconnect(false)},{label:'Disconnect',primary:true,run:()=>void disconnectOldGoogleCopy()}]}>
     <p>The old Google calendar stops syncing. Events already saved in HH and Google stay where they are. You can then create a new calendar in Google for two-way sync.</p>
    </ChoiceDialog>}
   </>}
   {!calendarTransition&&!calendarConfigured&&<p className="settings-caption">Google connection is being prepared. You can keep using your calendar in HH.</p>}</div>}{!calendarLegacy&&!calendarTransition&&!(owner&&calendarConnected)&&history.includes('calendar')&&<PersonalGoogleCalendar key={householdId+':'+userId} householdId={householdId} userId={userId} returnResult={personalCalendarReturn}/>}
   {!calendarLegacy&&!calendarTransition&&history.includes('calendar')&&<OutlookCalendar key={'outlook:'+householdId+':'+userId} householdId={householdId} userId={userId} returned={outlookCalendarReturn}/>}<button type="button" className="settings-row settings-standalone-row" onClick={onOpenCalendar}><span className="settings-row-icon"><CalendarDays size={19}/></span><span className="settings-row-copy"><b>Open family calendar</b><small>See and manage your plans</small></span><ChevronRight size={17}/></button><button type="button" className="settings-row settings-standalone-row" disabled={calendarLegacy||calendarTransition} onClick={()=>open('googleImport')}><span className="settings-row-icon"><CalendarDays size={19}/></span><span className="settings-row-copy"><b>Import Google events once</b><small>{calendarLegacy||calendarTransition?'Available when your existing calendar transfer finishes':'Choose plans to copy into HH once'}</small></span><ChevronRight size={17}/></button><button type="button" className="text-button settings-inline-help" onClick={()=>open('help')}><BookOpen size={16}/>Calendar setup &amp; import guides</button></>)}
   {page==='googleImport'&&<GoogleCalendarImport householdId={householdId} householdName={householdName} userId={userId} profiles={familyProfiles(members,people)} googleCopyEnabled={calendarConnected} initialError={importError} onBusy={busy=>{leavingRef.current=busy;setLeaving(busy)}} onImported={onCalendarImported} onOpenCalendar={onOpenCalendar}/>}
   {screen('help',<Tutorials initialGuide={initialGuide} onGettingStarted={onGettingStarted} owner={owner} onWelcome={onWelcome} onInteractive={onInteractiveStart} onSettings={target=>open(target)} onCalendar={onOpenCalendar}/>)}
   {host&&screen('pilot',<div className="settings-detail-card"><PilotInvites/></div>)}
   </>}
  </div>
 {guard.confirmation}</section></div>;
}
