import {useEffect,useId,useRef,useState} from 'react';
import {ArrowRight,Info,Plus,RefreshCw} from 'lucide-react';
import {authenticatedCalendarRequest} from './calendarAuth';
import {completeOutlookReturn} from './outlookCalendarReturn';
import {supabase} from './supabase';
import {testEnvironment} from './config';
import {CalendarConnectionOptions,CalendarProviderHeading,CalendarSyncSummary} from './CalendarConnectionCard';
import {CalendarMapAction,useCalendarMapProvider} from './CalendarSyncMap';

type Choice={id:string;name:string};
type Status={available:boolean;active?:boolean;calendarName?:string;syncedAt?:string;calendars?:Choice[];importEvents?:boolean;
 problem?:'retry'|'reconnect'|'review'|null};
const problems={
 retry:'Outlook sync was interrupted. Try again in a moment.',
 reconnect:'Reconnect Outlook to continue syncing.',
 review:'Some events need review. HH kept both copies where it found a conflict.'
};

export default function OutlookCalendar({householdId,userId,returned,onSetupComplete,onSetupCancel}:{
 householdId:string;userId:string;returned?:'return'|'denied';onSetupComplete?:()=>void;onSetupCancel?:()=>void;
}){
 const [status,setStatus]=useState<Status|null>(null),[selected,setSelected]=useState('');
 const [share,setShare]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const pickerId=useId();
 const pending=useRef(false);
 const [statusFailed,setStatusFailed]=useState(false);
 const [statusCheck,setStatusCheck]=useState(0);
 const [availabilityOpen,setAvailabilityOpen]=useState(false);
 const availabilityId=useId();
 async function request(action:string,fields:Record<string,unknown>={}){
  const r=await authenticatedCalendarRequest(supabase,{action,householdId,...fields},'outlook-calendar');
  if(r.error){
   const data=await r.error.context?.json?.().catch(()=>null);
   throw Error(data?.error||'Outlook could not finish this request.');
  }
  return r.data;
 }
 useEffect(()=>{
  let active=true;
  async function check(){
   try{
    if(returned==='return'&&!statusCheck)await completeOutlookReturn(householdId+':'+userId,data=>request('complete',data));
    if(returned==='denied'&&active)setError('Microsoft sign-in was cancelled. You can try again.');
   }catch(err){if(active)setError((err as Error).message)}
   try{const next=await request('status');if(active)setStatus(next)}
   catch{
    if(active)setStatusFailed(true);
    if(active&&returned){setStatus({available:true});setError('Outlook is unavailable right now. Try again later.')}
   }
  }
  void check();
  return()=>{active=false};
 },[householdId,userId,returned,statusCheck]);

 async function run(action:string,fields:Record<string,unknown>={}){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');setNotice('');
  try{
   const result=await request(action,fields);
   if(action==='authorize'){
    const url=new URL(result.url);
    if(url.origin!=='https://login.microsoftonline.com'||url.pathname!=='/consumers/oauth2/v2.0/authorize')
     throw Error('Microsoft sign-in is unavailable.');
    location.assign(url.href);
    return;
   }
   setStatus(await request('status'));
   if(action==='create_family'){setSelected(result.calendarId);setShare(false);setNotice('HH Family is selected. Confirm sharing to finish setup.')}
   if(action==='connect'||action==='cancel_picker'||action==='disconnect'){setSelected('');setShare(false)}
   if(action==='connect'){
    setNotice('Outlook calendar connected for two-way sync.');
    onSetupComplete?.();
   }
   if(action==='cancel_picker')onSetupCancel?.();
   if(action==='sync')setNotice(result.skipped?'Sync is already running or needs you to reconnect.':result.problem?'':'Calendar synced.');
  }catch(err){setError((err as Error).message)}
  finally{pending.current=false;setBusy(false)}
 }

 const map=useCalendarMapProvider('outlook',!status?(statusFailed?'Couldn’t check':'Checking…'):!status.available?'Unavailable':
  status.calendars?'Finish setup':status.problem==='reconnect'?'Reconnect needed':status.problem?'Sync needs attention':
  !status.active?'Not connected':status.importEvents?'Two-way sync':'One-way copy');
 if(!status){
  if(map&&statusFailed)return <CalendarMapAction slot={map.slots.outlook}>
   <button type="button" className="calendar-map-button" onClick={()=>{setStatusFailed(false);setStatusCheck(value=>value+1)}}>
    Retry Outlook <RefreshCw size={14} aria-hidden="true"/>
   </button>
  </CalendarMapAction>;
  return returned==='return'?<p role="status">Checking your Microsoft sign-in…</p>:null;
 }
 if(!status.available){
  if(map)return <>
   <CalendarMapAction slot={map.slots.outlook}>
    <button type="button" className="calendar-map-button" aria-expanded={availabilityOpen} aria-controls={availabilityId}
     onClick={()=>setAvailabilityOpen(open=>!open)}>Why unavailable? <Info size={14} aria-hidden="true"/></button>
   </CalendarMapAction>
   <p id={availabilityId} className="settings-detail-card calendar-map-availability" role="status" hidden={!availabilityOpen}>
    {testEnvironment
     ?'Outlook sync on HH TEST requires the designated Outlook test account. Sign in to HH TEST with that account to connect Outlook.'
     :'Outlook sync is unavailable for this HH account right now. Confirm your HH email address and try again.'}
   </p>
  </>;
  return onSetupComplete?<p role="alert">Outlook Calendar is unavailable for this household.</p>:null;
 }
 const choices=status.calendars;
 const familyCalendars=choices?.filter(choice=>choice.name.trim().toLowerCase()==='hh family')??[];
 const destination=choices?.find(choice=>choice.id===selected);
 const authorize=!status.active||status.problem==='reconnect';
 const eventHelp=<details className="calendar-connection-help"><summary>Which events sync?</summary>
  <p>One-time events and standard daily, weekly, monthly and yearly repeats can sync. Private events, meetings and custom repeat patterns stay in their original calendar.</p>
 </details>;
 return <>
 {map&&!choices&&<CalendarMapAction slot={map.slots.outlook}>
  <button type="button" className="calendar-map-button" disabled={busy} onClick={()=>void run(authorize?'authorize':'sync')}>
   {status.problem==='reconnect'?'Reconnect Outlook':status.active?'Sync Outlook':'Connect Outlook'}
   {status.active?<RefreshCw size={15} aria-hidden="true"/>:<Plus size={15} aria-hidden="true"/>}
  </button>
 </CalendarMapAction>}
 <div className={'settings-detail-card settings-calendar-card outlook-calendar-card'+(map?' calendar-map-controls':'')}>
  <CalendarProviderHeading provider="Outlook" compact={Boolean(map&&!choices)}/>
  {choices?<div className="calendar-setup-picker">
   <p className="settings-connection"><i className="connected"/>Signed in to Microsoft</p>
   <form onSubmit={event=>{event.preventDefault();if(destination&&share)void run('connect',{calendarId:destination.id,importEvents:true,acknowledgeShared:share})}}>
    <p>{status.calendarName?<>Choose <strong>{status.calendarName}</strong> again to reconnect.</>:
     'Create an HH Family calendar or choose an Outlook calendar you already use.'}</p>
    {!status.calendarName&&familyCalendars.length<2&&<button type="button" className="button soft wide calendar-setup-family"
     disabled={busy||familyCalendars[0]?.id===selected} onClick={()=>{
      if(familyCalendars.length){setSelected(familyCalendars[0].id);setShare(false);setNotice('HH Family is selected. Confirm sharing to finish setup.')}
      else void run('create_family');
     }}>{familyCalendars.length?'Use HH Family calendar':'Create HH Family calendar'}</button>}
    <label htmlFor={pickerId}>Outlook calendar</label>
    <select id={pickerId} required value={selected} disabled={busy} onChange={event=>{setSelected(event.target.value);setShare(false);setNotice('')}}>
     <option value="">{choices.length?'Choose an Outlook calendar':'Create HH Family to continue'}</option>
     {choices.map(choice=><option key={choice.id} value={choice.id}>{choice.name}</option>)}
    </select>
    <p className="settings-caption">Your household can see eligible events from <strong>{destination?.name??'the selected calendar'}</strong>, including their times, notes and locations. Microsoft receives eligible HH events, including events shared from Google Calendar. People who can see this Outlook calendar may see those events.</p>
    <label className="calendar-sync-consent"><input type="checkbox" disabled={busy||!destination} checked={share} onChange={event=>setShare(event.target.checked)}/><span>I agree to share eligible events between this Outlook calendar and my HH household, including any Google calendars connected to it.</span></label>
    <p>Edits and deletions can sync both ways. <a href="./privacy.html#calendar-sharing" target="_blank" rel="noopener noreferrer">How HH shares calendar events</a></p>
    <button type="submit" className="button primary wide" disabled={busy||!destination||!share}>Start two-way sync</button>
   </form>
   <button type="button" className="text-button" disabled={busy} onClick={()=>void run('cancel_picker')}>Cancel Outlook setup</button>
  </div>:<>
   {!map&&(status.active?<>
    <CalendarSyncSummary destination={status.calendarName||"HH calendar in Outlook"} twoWay={Boolean(status.importEvents)}/>
    {status.syncedAt&&<p className="settings-connection calendar-provider-status"><i className={status.problem?'':'connected'}/>Last synced {new Date(status.syncedAt).toLocaleString()}</p>}
   </>:<>
    <p className="calendar-provider-lede"><strong>Two-way sync.</strong> Add, edit, or delete events in either app.</p>
    <button type="button" className="calendar-setup-option" aria-labelledby={pickerId+'-title'} aria-describedby={pickerId+'-help'} disabled={busy} onClick={()=>void run('authorize')}>
     <RefreshCw size={19} aria-hidden="true"/><span><strong id={pickerId+'-title'}>Use both HH and Outlook</strong><small id={pickerId+'-help'}>Create or choose an Outlook calendar after signing in.</small></span><ArrowRight size={17} aria-hidden="true"/>
    </button>
   </>)}
   {status.problem&&<p role="status">{problems[status.problem]}</p>}
   {status.active&&!onSetupComplete&&<>
    <div className="calendar-provider-actions">
     {!map&&status.problem!=='reconnect'&&<button type="button" className="button soft" disabled={busy} onClick={()=>void run('sync')}>{busy?'Working…':'Sync now'}</button>}
     {(!map&&status.problem==='reconnect'||!status.importEvents&&status.problem!=='reconnect')&&<button type="button" className="button soft" disabled={busy}
      onClick={()=>void run('authorize')}>{status.problem==='reconnect'?'Reconnect Outlook':'Enable two-way Outlook sync'}</button>}
    </div>
    <CalendarConnectionOptions label={map?'Outlook connection options':undefined}>
     {map&&status.calendarName&&<p>Connected calendar: {status.calendarName}</p>}
     {map&&status.syncedAt&&<p>Last synced {new Date(status.syncedAt).toLocaleString()}</p>}
     <button type="button" disabled={busy} onClick={()=>void run('disconnect')}>Disconnect Outlook</button>
     {map&&eventHelp}
    </CalendarConnectionOptions>
   </>}
   {!onSetupComplete&&(map?(status.active?null:<details className="calendar-connection-help"><summary>How Outlook sync works</summary>
    <p>Create or choose an Outlook calendar after signing in. Add, edit or delete eligible events in either app.</p>
    {eventHelp}
   </details>):eventHelp)}
  </>}
  {error&&<p role="alert" className="error">{error}</p>}
  {notice&&<p role="status">{notice}</p>}
 </div></>;
}
