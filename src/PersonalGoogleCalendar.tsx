import {useEffect,useId,useState} from 'react';
import {Bell,Plus,RefreshCw,Users} from 'lucide-react';
import {googleRequest} from './calendarData';
import {completePersonalCalendarReturn} from './personalCalendarReturn';
import {CalendarConnectionOptions,CalendarProviderHeading,CalendarSyncSummary} from './CalendarConnectionCard';
import {CalendarMapAction,useCalendarMapProvider} from './CalendarSyncMap';

type Connection={
 configured:boolean;available:boolean;twoWayAvailable?:boolean;usesExistingCopy:boolean;connected:boolean;
 status:'off'|'pending'|'up_to_date'|'reconnect'|'needs_attention'|'retry';
 twoWay?:{enabled:boolean;ready:boolean};
 existingSource?:boolean;calendarName?:string;choices?:{id:string;name:string}[];copyReminders?:boolean|null;showFamilyNames?:boolean|null;
};
const labels={
 off:'Google Calendar is off',pending:'Updating your Google copy',up_to_date:'Google copy is up to date',
 reconnect:'Reconnect to keep syncing',needs_attention:'Some events couldn’t sync',retry:'Waiting to retry sync'
};
export default function PersonalGoogleCalendar({householdId,userId,returnResult,onSetupComplete,onSetupCancel}:{
 householdId:string;userId:string;returnResult?:'return'|'denied';onSetupComplete?:()=>void;onSetupCancel?:()=>void;
}){
 const [connection,setConnection]=useState<Connection|null>(null);
 const [busy,setBusy]=useState(false),[confirmDisconnect,setConfirmDisconnect]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [selected,setSelected]=useState(''),[share,setShare]=useState(false);
 const pickerId=useId();
 const reminderHelpId=useId();
 const namesHelpId=useId();
 const request=(action:string,payload:Record<string,unknown>={})=>googleRequest('personal_'+action,{householdId,...payload});
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let active=true;
  const load=()=>googleRequest('personal_status',{householdId}).then(data=>{if(active)setConnection(data);return data as Connection});
  const initialLoad=async()=>{
   let completed=false;
   if(returnResult==='denied')setNotice('Google Calendar permission was declined.');
   if(returnResult==='return'&&!retry){
    setBusy(true);
    try{
     await completePersonalCalendarReturn(householdId+':'+userId,receipt=>googleRequest('personal_complete',{householdId,...receipt}));
     completed=true;
    }catch(e){if(active)setError((e as Error).message)}
    finally{if(active)setBusy(false)}
   }
   try{
    const current=await load();
    if(active&&completed&&current.connected&&!current.choices){
     setNotice(current.twoWay?.enabled?'Google Calendar connected for two-way sync.':'Google Calendar connected. Your HH events will start syncing.');
     onSetupComplete?.();
    }
   }catch{if(active)setError(current=>current||'Could not load your Google connection.')}
  };
  void initialLoad();
  const timer=setInterval(()=>{if(!document.hidden)void load().catch(()=>{})},60000);
  return()=>{active=false;clearInterval(timer)};
 },[householdId,userId,returnResult,retry,onSetupComplete]);
 async function connect(action:'start'|'existing_start'|'two_way_copy_start'){
  setBusy(true);setError('');setNotice('');
  try{
   const data=await request(action);
   if(typeof data.url!=='string'||new URL(data.url).origin!=='https://accounts.google.com')throw Error('Could not open Google Calendar.');
   location.assign(data.url);
  }catch(e){setError((e as Error).message);setBusy(false)}
 }
 async function finishExisting(cancel=false){
  setBusy(true);setError('');setNotice('');
  try{
   if(cancel)await request('existing_cancel');
   else await request('existing_connect',{calendarId:selected,acknowledgeShared:share});
   setConnection(await request('status'));setSelected('');setShare(false);
   if(cancel)onSetupCancel?.();
   else{setNotice('Google Calendar connected for two-way sync.');onSetupComplete?.()}
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function disconnect(){
  setBusy(true);setError('');setNotice('');
  try{
   await request('disconnect');
   setConfirmDisconnect(false);
   setConnection(current=>current?{...current,connected:false,status:'off'}:null);
   setNotice('Google Calendar disconnected.');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function updateTwoWay(enable=false){
  setBusy(true);setError('');setNotice('');
  try{
   const twoWay=await (enable?request('two_way_set',{enabled:true}):request('two_way_sync'));
   setConnection(current=>current?{...current,twoWay}:null);
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function changeTitlePreference(enabled:boolean){
  setBusy(true);setError('');setNotice('');
  try{
   const result=await request('title_preference_set',{enabled});
   if(result.showFamilyNames!==enabled)throw Error('HH could not save your event title setting. Try again.');
   setConnection(current=>current?{...current,showFamilyNames:enabled,status:result.status}:null);
   setNotice('Your Google event titles will update as they sync.');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 async function changeReminderPreference(enabled:boolean){
  setBusy(true);setError('');setNotice('');
  try{
   const result=await request('reminder_preference_set',{enabled});
   if(result.copyReminders!==enabled)throw Error('HH could not confirm your reminder setting. Try again.');
   setConnection(current=>current?{...current,copyReminders:enabled,status:result.status}:null);
   setNotice(enabled?'Google reminders will update as events sync.':'HH will remove its copied reminders as events sync.');
  }catch(e){setError((e as Error).message)}
  finally{setBusy(false)}
 }
 const canConnect=connection?.configured&&connection.available&&connection.twoWayAvailable&&!connection.connected&&!connection.choices;
 const map=useCalendarMapProvider('google',!connection?(error?'Unavailable':'Checking…'):
  connection.usesExistingCopy?'One-way copy':connection.choices?'Finish setup':!connection.configured||!connection.available?'Unavailable':
  !connection.connected?(canConnect?'Not connected':'Unavailable'):connection.status==='reconnect'?'Reconnect needed':
  connection.status==='retry'||connection.status==='needs_attention'?'Sync needs attention':
  !connection.twoWay?.enabled?'One-way copy':connection.twoWay.ready?'Two-way sync':'Preparing sync…');
 if(connection?.usesExistingCopy)return null;
 if(map&&connection?.configured&&!connection.available&&!connection.connected&&!connection.choices&&!error)return null;
 const canSync=connection?.connected&&connection.twoWay?.enabled&&!connection.choices;
 const needsReconnect=connection?.connected&&connection.status==='reconnect'&&!connection.choices;
 const mapAction=map&&(canConnect||needsReconnect||canSync)&&<CalendarMapAction slot={map.slots.google}>
  <button type="button" className="calendar-map-button" disabled={busy||confirmDisconnect}
   onClick={()=>void (canConnect?connect('two_way_copy_start'):needsReconnect?connect(connection.existingSource?'existing_start':'start'):updateTwoWay())}>
   {canConnect?'Connect Google':needsReconnect?'Reconnect Google':'Sync Google'}
   {canConnect?<Plus size={15} aria-hidden="true"/>:<RefreshCw size={15} aria-hidden="true"/>}
  </button>
 </CalendarMapAction>;
 return <>{mapAction}<div className={'settings-detail-card settings-calendar-card'+(map?' calendar-map-controls':'')}>
  <CalendarProviderHeading provider="Google" compact={Boolean(map&&!connection?.choices)}/>
  {!map&&connection?.connected&&!connection.choices&&<>
   <CalendarSyncSummary destination={connection.calendarName||"HH calendar in Google"} twoWay={Boolean(connection.twoWay?.enabled)}/>
   <span className="settings-connection calendar-provider-status"><i className={connection.status==='up_to_date'?'connected':''}/>{labels[connection.status]}</span>
  </>}
  {map&&connection?.connected&&!connection.choices&&connection.status!=='up_to_date'&&connection.status!=='off'&&<p role="status">{labels[connection.status]}</p>}
  {(busy||notice)&&<p role="status">{busy?'Working on your Google connection…':notice}</p>}
  {error&&<p className="error" role="alert">{error}</p>}
  {!connection&&!error&&!busy&&<p role="status">Loading your Google connection…</p>}
  {!connection&&error&&<button type="button" className="text-button" onClick={()=>{setError('');setRetry(n=>n+1)}}>Try again</button>}
  {connection&&!connection.configured&&<p>Personal Google Calendar connections are being prepared.</p>}
  {connection?.choices&&<form className="calendar-setup-picker google-calendar-sync-picker" onSubmit={event=>{event.preventDefault();void finishExisting()}}>
   <p className="settings-connection"><i className="connected"/>Signed in to Google</p>
   <p>Choose the Google calendar you want to use in both apps, then start two-way sync.</p>
   <label htmlFor={pickerId}>Google calendar</label>
   <select id={pickerId} required disabled={busy} value={selected} onChange={event=>{setSelected(event.target.value);setShare(false)}}>
    <option value="">Choose a calendar</option>
    {connection.choices.map(choice=><option key={choice.id} value={choice.id}>{choice.name}</option>)}
   </select>
   {!connection.choices.length&&<p>Google did not return a writable calendar available to connect.</p>}
   <label className="calendar-sync-consent"><input type="checkbox" disabled={busy||!selected} checked={share} onChange={event=>setShare(event.target.checked)}/><span>I agree to share eligible events from this calendar, including their times, notes and locations, with my HH household and any Outlook calendars connected to it.</span></label>
   <p>Edits and deletions can sync both ways. <a href="./privacy.html#calendar-sharing" target="_blank" rel="noopener noreferrer">How HH shares calendar events</a></p>
   <button type="submit" className="button primary wide" disabled={busy||!selected||!share}>Start two-way sync</button>
   <button type="button" className="text-button" disabled={busy} onClick={()=>void finishExisting(true)}>Cancel Google connection</button>
  </form>}
  {canConnect&&(map?<details className="calendar-connection-help"><summary>How Google sync works</summary>
   <p>HH creates a new calendar in Google. Add, edit or delete eligible events in either app.</p>
   <a href="./privacy.html#calendar-sharing" target="_blank" rel="noopener noreferrer">Calendar sharing and privacy</a>
  </details>:<>
   <p>HH creates a new calendar in Google. Add, edit, or delete eligible events in either app.</p>
   <button type="button" className="button soft wide" disabled={busy} onClick={()=>void connect('two_way_copy_start')}>Create an HH calendar in Google</button>
   <a className="text-button" href="./privacy.html#calendar-sharing" target="_blank" rel="noopener noreferrer">Calendar sharing and privacy</a>
  </>)}
  {connection?.connected&&!confirmDisconnect&&!connection.choices&&!onSetupComplete&&<>
   {!map&&<div className="calendar-provider-actions">
    {connection.status==='reconnect'?
     <button type="button" className="button soft" disabled={busy} onClick={()=>void connect(connection.existingSource?'existing_start':'start')}>Reconnect my Google Calendar</button>:
     connection.twoWay?.enabled&&<button type="button" className="button soft" disabled={busy} onClick={()=>void updateTwoWay()}>Sync now</button>}
    {connection.twoWay?.enabled&&<span className="calendar-action-status" role="status">{connection.twoWay.ready?'Two-way sync is on.':'Preparing two-way sync…'}</span>}
   </div>}
   {connection.twoWay&&!connection.twoWay.enabled&&<div className="calendar-enable-sync">
    <p>Eligible changes from Google can update shared HH events and appear on connected Outlook calendars.</p>
    <button type="button" className="button soft" disabled={busy} onClick={()=>void updateTwoWay(true)}>Enable two-way sync</button>
   </div>}
   {connection.twoWay?.enabled&&typeof connection.showFamilyNames==='boolean'&&<div className="calendar-enable-sync">
    <label className="calendar-reminder-option">
     {map&&<Users size={16} aria-hidden="true"/>}
     <input type="checkbox" checked={connection.showFamilyNames} disabled={busy} aria-describedby={namesHelpId}
      aria-label="Show family names in event titles" onChange={event=>void changeTitlePreference(event.target.checked)}/>
     <span><strong>Show family names in event titles</strong><small id={namesHelpId}>On your Google calendar, “Hockey” can appear as “Hockey – Holt”. Anyone who can see the title can see the name.</small></span>
    </label>
   </div>}
   {connection.twoWay?.enabled&&typeof connection.copyReminders==='boolean'&&<div className="calendar-enable-sync">
    <label className="calendar-reminder-option">
     {map&&<Bell size={16} aria-hidden="true"/>}
     <input type="checkbox" checked={connection.copyReminders} disabled={busy} aria-describedby={reminderHelpId} aria-label={map?'Also remind me in Google Calendar':undefined}
      onChange={event=>void changeReminderPreference(event.target.checked)}/>
     {map?<span><strong>Google reminders</strong><small id={reminderHelpId}>Use HH reminder times for timed events</small></span>:<span>Also remind me in Google Calendar</span>}
    </label>
    {!map&&<p id={reminderHelpId}>Copy reminder times for timed events that would alert you in HH. Reminders customized in Google stay in effect. Enable Google Calendar notifications on your device to receive them.</p>}
   </div>}
   <CalendarConnectionOptions label={map?'Google connection options':undefined}>
    {map&&connection.calendarName&&<p>Connected calendar: {connection.calendarName}</p>}
    {map&&typeof connection.copyReminders==='boolean'&&<p>Reminders customized in Google stay in effect. Enable Google Calendar notifications on your device to receive them.</p>}
    {connection.status!=='reconnect'&&<button type="button" disabled={busy} onClick={()=>void connect(connection.existingSource?'existing_start':'start')}>Reconnect my Google Calendar</button>}
    {connection.twoWayAvailable&&<a href="./privacy.html#google-calendar" target="_blank" rel="noopener noreferrer">How HH uses Google Calendar data</a>}
    <button type="button" disabled={busy} onClick={()=>setConfirmDisconnect(true)}>Disconnect my Google Calendar</button>
   </CalendarConnectionOptions>
  </>}
  {confirmDisconnect&&<div className="calendar-enable-sync">
   <p>{connection?.existingSource?'Events already copied between HH and Google will stay in both calendars.':'Your copy will stop updating. You can remove the old calendar in Google Calendar.'}</p>
   <button type="button" className="button soft" disabled={busy} onClick={disconnect}>Disconnect</button>{' '}
   <button type="button" className="text-button" disabled={busy} onClick={()=>setConfirmDisconnect(false)}>Cancel</button>
  </div>}
 </div></>;
}
