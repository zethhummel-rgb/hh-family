import {nativeInstant,localDate,occurrenceForDate,type NativeEvent} from './native.ts';
import {validateRecurrence} from './recurrence.ts';
import {encodePersonIds,decodePersonIds,googleAssignmentLabel,googleNameDirectory,googleTitleDecoration,originalGoogleTitle} from './tags.ts';
import {readReminder} from './reminders.ts';
import {calendarReminders,recipients} from '../event-reminders/logic.ts';
import {googleAlertPatch} from './reminderCopy.ts';

export class CopyError extends Error{
 constructor(public code:'reconnect'|'retry'|'needs_attention'|'missing'|'conflict'|'budget'|'sync_expired'){super(code)}
}
type RequestGoogle=(path:string,method?:string,body?:unknown,etag?:string)=>Promise<any>;
const iso=(value:string)=>new Date(value).toISOString();
export function copyShape(e:NativeEvent){return {starts_at:iso(e.starts_at),ends_at:iso(e.ends_at),all_day:e.all_day,start_date:e.start_date,end_date:e.end_date,recurrence:e.recurrence||[]}}
export function googleCopy(e:NativeEvent){
 return {summary:e.title,description:e.description,location:e.location,status:'confirmed',
  start:e.all_day?{date:e.start_date}:{dateTime:iso(e.starts_at),timeZone:'America/Toronto'},
  end:e.all_day?{date:e.end_date}:{dateTime:iso(e.ends_at),timeZone:'America/Toronto'},
  recurrence:e.recurrence||[],extendedProperties:{shared:{hummel_person:e.person,hummel_people:e.person_ids==null?'':encodePersonIds(e.person_ids),
   hummel_reminder:e.reminder_minutes==null?'':String(e.reminder_minutes),hummel_reminder_30:e.reminder_30_enabled===false?'off':'on',hh_source:'native',hh_event_id:e.series_id||e.id}}};
}
function copyPayload(event:NativeEvent,remote:any,copyAlerts?:boolean,occurrence=false,titleLabel?:string){
 const {recurrence,...base}=googleCopy(event);
 const {reminders,privateProperties}=copyAlerts===undefined?{}:googleAlertPatch(event,remote,copyAlerts);
 const title=titleLabel===undefined?undefined:googleTitleDecoration(event.title,titleLabel,remote);
 const privatePatch={...privateProperties,...title?.privateProperties};
 return {...base,...(title?{summary:title.summary}:{}),...(occurrence?{}:{recurrence}),...(reminders?{reminders}:{}),
  extendedProperties:{...remote?.extendedProperties,
   shared:{...remote?.extendedProperties?.shared,...base.extendedProperties.shared},
   ...(Object.keys(privatePatch).length?{private:{...remote?.extendedProperties?.private,...privatePatch}}:{})}};
}
function date(value:unknown){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||new Date(value+'T12:00:00Z').toISOString().slice(0,10)!==value)throw new CopyError('needs_attention');
 return value;
}
function importRule(rules:unknown,start:string,allDay:boolean){
 if(rules==null||Array.isArray(rules)&&!rules.length)return [];
 if(!Array.isArray(rules)||rules.length!==1||typeof rules[0]!=='string'||!rules[0].startsWith('RRULE:'))throw new CopyError('needs_attention');
 const pairs=rules[0].slice(6).split(';').map((part:string)=>part.split('='));
 if(pairs.some((p:string[])=>p.length!==2)||new Set(pairs.map((p:string[])=>p[0])).size!==pairs.length)throw new CopyError('needs_attention');
 const p=Object.fromEntries(pairs),day=new Date(start+'T12:00:00Z').getUTCDay(),weekdays=['SU','MO','TU','WE','TH','FR','SA'];
 if(p.BYDAY){if(p.FREQ!=='WEEKLY'||p.BYDAY!==weekdays[day])throw new CopyError('needs_attention');delete p.BYDAY}
 if(p.BYMONTHDAY){if(!['MONTHLY','YEARLY'].includes(p.FREQ)||Number(p.BYMONTHDAY)!==Number(start.slice(8)))throw new CopyError('needs_attention');delete p.BYMONTHDAY}
 if(p.BYMONTH){if(p.FREQ!=='YEARLY'||Number(p.BYMONTH)!==Number(start.slice(5,7)))throw new CopyError('needs_attention');delete p.BYMONTH}
 delete p.WKST;
 if(Object.keys(p).some(k=>!['FREQ','INTERVAL','COUNT','UNTIL'].includes(k))||p.COUNT&&p.UNTIL)throw new CopyError('needs_attention');
 const rule='RRULE:FREQ='+p.FREQ+';INTERVAL='+(p.INTERVAL||'1')+(p.COUNT?';COUNT='+p.COUNT:p.UNTIL?';UNTIL='+p.UNTIL:'');
 try{return validateRecurrence([rule],start,allDay)||[]}catch{throw new CopyError('needs_attention')}
}
function nativeFields(e:any,fallback?:NativeEvent){
 const all_day=!!e.start?.date,shared=e.extendedProperties?.shared||{};
 const start_date=all_day?date(e.start.date):null,end_date=all_day?date(e.end?.date):null;
 const starts_at=all_day?nativeInstant(start_date!,'00:00'):iso(e.start?.dateTime),ends_at=all_day?nativeInstant(end_date!,'00:00'):iso(e.end?.dateTime);
 if(!starts_at||!ends_at||Date.parse(ends_at)<=Date.parse(starts_at))throw new CopyError('needs_attention');
 const person_ids=shared.hummel_people===undefined?fallback?.person_ids:decodePersonIds(shared.hummel_people);
  const value={title:e.summary===''?'(Untitled event)':e.summary??fallback?.title??'(Untitled event)',description:e.description??fallback?.description??'',location:e.location??fallback?.location??'',
  person:shared.hummel_person??fallback?.person??'Everyone',person_ids:person_ids??null,
  reminder_minutes:shared.hummel_reminder===undefined?fallback?.reminder_minutes??null:readReminder(shared.hummel_reminder),
  reminder_30_enabled:shared.hummel_reminder_30===undefined?fallback?.reminder_30_enabled??true:shared.hummel_reminder_30!=='off',
  starts_at,ends_at,all_day,start_date,end_date};
 if(typeof value.title!=='string'||!value.title||value.title.length>160||typeof value.description!=='string'||value.description.length>4000||typeof value.location!=='string'||value.location.length>300||typeof value.person!=='string'||!value.person||value.person.length>60)throw new CopyError('needs_attention');
 return value;
}
async function importId(hid:string,gid:string,baseline:Record<string,number>){
 const match=/^home([a-f0-9]{32})$/.exec(gid);
 if(match){const h=match[1],id=`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;if(baseline[id]!==undefined)return id}
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('hh-google-transfer:'+hid+':'+gid)));
 bytes[6]=(bytes[6]&15)|80;bytes[8]=(bytes[8]&63)|128;
 const h=Array.from(bytes.slice(0,16),v=>v.toString(16).padStart(2,'0')).join('');return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
// No partial transfer: normalize every series and exception before committing.
// Unsupported provider data leaves the existing Google source active, with a
// private exact snapshot retained for support/recovery.
export async function prepareGoogleTransfer(hid:string,items:any[],baseline:Record<string,number>){
 const records=new Map<string,{googleId:string;event:NativeEvent;shape:unknown}>();
 for(const e of items){
  if(e.status==='cancelled'||e.recurringEventId)continue;
  if(typeof e.id!=='string'||e.id.length>1200)throw new CopyError('needs_attention');
  const fields=nativeFields(e);
  if(e.recurrence?.length&&e.start?.timeZone&&!['America/Toronto','America/New_York','Canada/Eastern'].includes(e.start.timeZone))throw new CopyError('needs_attention');
  const event:NativeEvent={...fields,id:await importId(hid,e.id,baseline),recurrence:importRule(e.recurrence,fields.all_day?fields.start_date!:localDate(fields.starts_at),fields.all_day),exceptions:{}};
  records.set(e.id,{googleId:e.id,event,shape:copyShape(event)});
 }
 for(const e of items.filter(e=>e.recurringEventId)){
  const record=records.get(e.recurringEventId);
  if(!record){if(items.some(master=>master.id===e.recurringEventId&&master.status==='cancelled'))continue;throw new CopyError('needs_attention')}
  const original=e.originalStartTime?.date?date(e.originalStartTime.date):e.originalStartTime?.dateTime?localDate(iso(e.originalStartTime.dateTime)):null;
  if(!original||!record.event.recurrence?.length)throw new CopyError('needs_attention');
  record.event.exceptions![original]=e.status==='cancelled'?null:nativeFields(e,record.event);
 }
 const ids=new Set(Array.from(records.values(),r=>r.event.id));
 return {events:Array.from(records.values()),deleted:Object.keys(baseline).filter(id=>!ids.has(id))};
}
export function transferReminderAliases(records:{googleId:string;event:NativeEvent}[],expanded:any[]){
 const aliases=[];
 for(const e of expanded){
  if(e.status==='cancelled')continue;
  const record=records.find(r=>r.googleId===(e.recurringEventId||e.id));if(!record)continue;
  const all_day=!!e.start?.date,start=all_day?e.start.date:e.start?.dateTime,shared=e.extendedProperties?.shared||{};
  if(!start)throw new CopyError('needs_attention');
  const original=e.recurringEventId?(e.originalStartTime?.date||localDate(iso(e.originalStartTime?.dateTime))):null;
  for(const reminder of calendarReminders([{id:e.id,title:'',starts_at:e.start?.dateTime||'',all_day,start_date:all_day?e.start.date:null,
   reminder_minutes:readReminder(shared.hummel_reminder),reminder_30_enabled:shared.hummel_reminder_30!=='off'}])){
   aliases.push({eventId:record.event.id,occurrenceDate:original,allDay:all_day,nativeStart:all_day?null:iso(start),startDate:all_day?start:null,
    minutes:reminder.reminder_minutes,googleKey:`${e.id}:${start}:${reminder.reminder_minutes}`});
  }
 }
 return aliases;
}

function canShareGoogleEntry(entry:any){
 return entry.visibility!=='private'&&entry.visibility!=='confidential'&&
  !entry.attendees?.length&&!entry.attachments?.length&&!entry.conferenceData;
}

export function googleCalendarChanges(items:unknown,existingSource=false,showFamilyNames=false){
 if(!Array.isArray(items)||items.length>100)throw new CopyError('retry');
 const changes=items.flatMap((entry:any)=>{
  if(!entry||typeof entry.id!=='string'||!entry.id||entry.id.length>1200||entry.eventType&&entry.eventType!=='default')return [];
  const googleId=entry.id;
  try{
   const occurrence=entry.recurringEventId?{
    kind:'occurrence',googleId:entry.recurringEventId,
    date:entry.originalStartTime?.date?date(entry.originalStartTime.date):localDate(iso(entry.originalStartTime?.dateTime))
   }:null;
   if(occurrence&&(typeof occurrence.googleId!=='string'||occurrence.googleId.length>1200))return [];
   if(entry.status==='cancelled')return [occurrence?{...occurrence,event:null}:{kind:'deleted',googleId}];
   if(existingSource&&!canShareGoogleEntry(entry))return [];
   const original=originalGoogleTitle(entry);
   const displayWork=showFamilyNames&&original===entry.summary?{refreshTitle:true}:{};
   const {title,description,location,starts_at,ends_at,all_day,start_date,end_date}=nativeFields({
    summary:original,description:entry.description,location:entry.location,start:entry.start,end:entry.end
   });
   const fields={title,description,location,starts_at,ends_at,all_day,start_date,end_date};
   if(occurrence)return [{...occurrence,...displayWork,event:fields}];
   if(entry.recurrence?.length&&!all_day&&!['America/Toronto','America/New_York','Canada/Eastern'].includes(entry.start?.timeZone))return [];
   const recurrence=importRule(entry.recurrence,start_date??localDate(starts_at),all_day);
   return [{
    kind:'event',googleId,...displayWork,hhCopy:entry.extendedProperties?.shared?.hh_source==='native',
    event:fields,
    shape:{starts_at,ends_at,all_day,start_date,end_date,recurrence}
   }];
  }catch{return [];}
 });
 return changes.sort((a,b)=>Number(a.kind==='occurrence')-Number(b.kind==='occurrence'));
}


async function refreshGoogleTitle(job:any,base:string,request:RequestGoogle,existingSource:boolean,labelFor:(event:NativeEvent)=>string){
 const master:NativeEvent=job.event;
 let assignment=master,remote:any;
 if(job.day){
  const occurrence=occurrenceForDate(master,job.day);
  const override=master.exceptions?.[job.day];
  if(!occurrence||override===null)return;
  assignment={...occurrence,...(override||{})};
  const date=master.all_day?job.day:occurrence.starts_at;
  const q=new URLSearchParams({originalStart:date,showDeleted:'true',maxResults:'250',timeZone:'America/Toronto'});
  const result=await request(base+'/'+encodeURIComponent(job.googleId)+'/instances?'+q);
  remote=result.items?.find((item:any)=>master.all_day?item.originalStartTime?.date===job.day:
   Date.parse(item.originalStartTime?.dateTime)===Date.parse(date));
 }else{
  remote=await request(base+'/'+encodeURIComponent(job.googleId));
 }
 if(!remote||remote.status==='cancelled'||existingSource&&!canShareGoogleEntry(remote))return;
 const original=originalGoogleTitle(remote);
 if(typeof original!=='string'||!original)return;
 const title=googleTitleDecoration(original,labelFor(assignment),remote);
 if(title.summary===remote.summary&&Object.entries(title.privateProperties).every(([key,value])=>
  (remote.extendedProperties?.private?.[key]??null)===value))return;
 if(!remote.id||!remote.etag)throw new CopyError('retry');
 // This job owns only the display title. Read the latest Google title, then guard
 // the write with its etag so a concurrent rename or time change survives.
 await request(base+'/'+encodeURIComponent(remote.id),'PATCH',{
  summary:title.summary,extendedProperties:{...remote.extendedProperties,
   private:{...remote.extendedProperties?.private,...title.privateProperties}}
 },remote.etag);
}

export async function runCalendarCopy(admin:any,hid:string,config:{clientId:string;clientSecret:string},fetcher:typeof fetch=fetch,personalUserId?:string,testTwoWay=false){
 const service=async(action:string,extra:Record<string,unknown>={})=>{
  const r=await admin.rpc(personalUserId?'personal_calendar_service':'calendar_copy_service',{
   action,payload:{householdId:hid,...(personalUserId?{userId:personalUserId}:{}),...extra}
  });
  if(r.error)throw new CopyError('retry');return r.data;
 };
 const claim=await service('claim');if(!claim)return {busy:true};
 const lease=claim.lease,deadline=Date.now()+20000;let requests=0,problem:string|null=null,completed=0,transferred=false;
 const rpc=(action:string,extra:Record<string,unknown>={})=>service(action,{lease,...extra});
 const inbound=async(action:string,extra:Record<string,unknown>={})=>{
  const r=await admin.rpc('personal_calendar_two_way',{action,payload:{householdId:hid,userId:personalUserId,lease,...extra}});
  if(r.error)throw new CopyError('retry');return r.data;
 };
 const budget=()=>{if(Date.now()>deadline||requests>=24)throw new CopyError('budget')};
 try{
  const cursor=personalUserId&&testTwoWay?await inbound('cursor',{includeRepeating:true}):null;
  let existingSource=false;
  if(cursor){
   const mode=await admin.rpc('personal_google_calendar_setup',{action:'options',payload:{householdId:hid,userId:personalUserId}});
   if(mode.error)throw new CopyError('retry');
   existingSource=mode.data?.existingSource===true;
  }
  if(claim.nativeReady&&!claim.work.length&&!claim.titlePending&&!cursor)return {completed:0};
  const connection=personalUserId?await rpc('credentials'):
   (await admin.rpc('calendar_service',{action:'connection_get',payload:{householdId:hid}})).data;
  if(!connection?.refreshToken||!config.clientId||!config.clientSecret)throw new CopyError('reconnect');
  const reminderPreference=!existingSource&&personalUserId&&typeof connection.copyReminders==='boolean'
   ?connection.copyReminders:undefined;
  const names=personalUserId&&typeof connection.showFamilyNames==='boolean'?connection.showFamilyNames:undefined;
  const needPeople=reminderPreference&&claim.work.length || names&&(claim.work.length||claim.titlePending);
  const [members,people]=needPeople?await Promise.all([
   admin.from('household_members').select('user_id,display_name').eq('household_id',hid),
   admin.from('household_people').select('id,display_name,linked_user_id').eq('household_id',hid),
  ]):[];
  if(members?.error||people?.error)throw new CopyError('retry');
  const directory=googleNameDirectory(members?.data??[],people?.data??[]);
  const titleLabel=(event:NativeEvent)=>names===undefined?undefined:names?googleAssignmentLabel(event,directory):'';
  const copyAlerts=(event:NativeEvent)=>reminderPreference===true
   ?recipients(event,members?.data??[],people?.data??[]).includes(personalUserId!)
   :reminderPreference;
  budget();requests++;
  const token=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,refresh_token:connection.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(8000)});
  const credentials=await token.json();
  if(!token.ok||!credentials.access_token)throw new CopyError(token.status>=500?'retry':'reconnect');
  const request:RequestGoogle=async(path,method='GET',body,etag)=>{
   if(personalUserId&&method!=='GET')await rpc('check_lease');
   budget();requests++;
   const url=new URL('https://www.googleapis.com/calendar/v3/'+path);
   if(method!=='GET')url.searchParams.set('sendUpdates','none');
   const response=await fetcher(url.toString(),{method,headers:{Authorization:'Bearer '+credentials.access_token,...(body?{'Content-Type':'application/json'}:{}),...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});
   if(response.status===204)return null;
   const value=await response.json();
   if(!response.ok){if([401,403].includes(response.status))throw new CopyError('reconnect');if(response.status===410&&url.searchParams.has('syncToken'))throw new CopyError('sync_expired');if([404,410].includes(response.status))throw new CopyError('missing');if(response.status===409)throw new CopyError('conflict');throw new CopyError(response.status===400?'needs_attention':'retry')}
   return value;
  };
  const base='calendars/'+encodeURIComponent(connection.calendarId)+'/events';
  if(!claim.nativeReady){
   const snapshot=async()=>{
    const events:any[]=[];let page='';
    do{const q=new URLSearchParams({showDeleted:'true',singleEvents:'false',maxResults:'1000',...(page?{pageToken:page}:{})});
     const result=await request(base+'?'+q);events.push(...(result.items||[]));page=result.nextPageToken||'';
     if(events.length>1000)throw new CopyError('needs_attention');
    }while(page);return events;
   };
   const original=await snapshot(),archived=await rpc('archive',{events:original});
   let incoming;
   try{incoming=await prepareGoogleTransfer(hid,original,claim.baseline||{})}catch(e){throw e instanceof CopyError?e:new CopyError('needs_attention')}
   const upcoming:any[]=[];let page='';
   do{
    const q=new URLSearchParams({singleEvents:'true',showDeleted:'false',timeMin:new Date(Date.now()-86400000).toISOString(),timeMax:new Date(Date.now()+8*86400000).toISOString(),maxResults:'1000',...(page?{pageToken:page}:{})});
    const result=await request(base+'?'+q);upcoming.push(...(result.items||[]));page=result.nextPageToken||'';
    if(upcoming.length>2000)throw new CopyError('needs_attention');
   }while(page);
   const deliveryAliases=transferReminderAliases(incoming.events,upcoming);
   // A second complete read detects edits while the preservation pass ran.
   const verified=await snapshot(),fingerprint=(events:any[])=>JSON.stringify(events.map(e=>[e.id,e.etag||JSON.stringify(e)]).sort((a,b)=>a[0].localeCompare(b[0])));
   if(fingerprint(original)!==fingerprint(verified))throw new CopyError('retry');
   budget();await rpc('import',{...incoming,deliveryAliases,snapshotHash:archived.snapshotHash});
   transferred=true;return {transferred:true,imported:incoming.events.length};
  }
  if(cursor){
   const q=new URLSearchParams({showDeleted:'true',singleEvents:'false',maxResults:'100'});
   if(cursor.syncToken)q.set('syncToken',cursor.syncToken);
   if(cursor.pageToken)q.set('pageToken',cursor.pageToken);
   try{
    const delta=await request(base+'?'+q);
    await inbound('apply',{changes:googleCalendarChanges(delta.items??[],existingSource,names===true),nextPage:delta.nextPageToken??null,nextSync:delta.nextSyncToken??null});
    if(existingSource&&!cursor.syncToken&&delta.nextPageToken)return {completed:0};
   }catch(e){
    if(e instanceof CopyError&&e.code==='sync_expired'){
     await inbound('reset');
     if(existingSource)return {completed:0};
    }
    else throw e;
   }
  }
  for(const job of claim.work){
   const args={eventId:job.eventId,revision:job.revision};let rotate=false;
   try{
    budget();const event:NativeEvent|null=job.event,dates=event?Object.keys(event.exceptions||{}):[];
     if(cursor&&event){
      await inbound('keep_series_event_id',{...args,shape:copyShape(event)});
      if(!event.recurrence?.length&&!dates.length)await inbound('keep_single_event_id',{...args,shape:copyShape(event)});
     }
    let link=await rpc('prepare',{...args,shape:event?copyShape(event):null,dates});if(!link)continue;
    const remove=async(gid:string)=>{
     const path=base+'/'+encodeURIComponent(gid);
     try{
      const remote=existingSource?await request(path):null;
      if(remote?.status==='cancelled')return;
      if(remote&&(!canShareGoogleEntry(remote)||!remote.etag))throw new CopyError('needs_attention');
      await request(path,'DELETE',undefined,remote?.etag);
     }catch(e){if(!(e instanceof CopyError)||e.code!=='missing')throw e}
    };
    for(const gid of link.retired_ids||[]){await remove(gid);await rpc('retired_done',{...args,googleId:gid})}
    if(!event){await remove(link.google_id);await rpc('event_done',{...args,deleted:true});completed++;continue}
    if(!link.base_done){
     let existing;
     try{existing=await request(base+'/'+encodeURIComponent(link.google_id));if(existing.status==='cancelled')rotate=true}
     catch(e){if(!(e instanceof CopyError)||e.code!=='missing')throw e;if(link.synced_version!=null)rotate=true}
     if(rotate){link=await rpc('prepare',{...args,shape:copyShape(event),dates,rotate:true});if(!link)continue;
      for(const gid of link.retired_ids||[]){await remove(gid);await rpc('retired_done',{...args,googleId:gid})}existing=null}
     const body=copyPayload(event,existing,copyAlerts(event),false,titleLabel(event));
     if(existingSource&&existing&&(!canShareGoogleEntry(existing)||!existing.etag))throw new CopyError('needs_attention');
     try{
      if(existing)await request(base+'/'+encodeURIComponent(link.google_id),'PATCH',body,existingSource||body.reminders?existing.etag:undefined);
      else await request(base,'POST',{...body,id:link.google_id});
     }catch(e){
      if(e instanceof CopyError&&e.code==='conflict'){
       // A cancelled provider ID cannot be re-used. Allocate once in Postgres;
       // retries then use that same replacement ID instead of duplicating it.
       await rpc('prepare',{...args,shape:copyShape(event),dates,rotate:true});throw new CopyError('retry');
      }throw e;
     }
     await rpc('base_done',args);
    }
    for(const day of link.pending_dates||[]){
     budget();
     if(event.recurrence?.length){
      const original=occurrenceForDate(event,day);if(!original)throw new CopyError('needs_attention');
      const q=new URLSearchParams({originalStart:event.all_day?day:original.starts_at,showDeleted:'true',maxResults:'250',timeZone:'America/Toronto'});
      const result=await request(base+'/'+encodeURIComponent(link.google_id)+'/instances?'+q);
      const instance=result.items?.find((e:any)=>event.all_day?e.originalStartTime?.date===day:Date.parse(e.originalStartTime?.dateTime)===Date.parse(original.starts_at));
      if(instance){
       const change=event.exceptions?.[day];
       if(change===null){if(instance.status!=='cancelled')await remove(instance.id)}
       else {const occurrence={...original,...(change||{}),recurrence:[]};
        const body=copyPayload(occurrence,instance,copyAlerts(occurrence),true,titleLabel(occurrence));
        if(existingSource&&(!canShareGoogleEntry(instance)||!instance.etag))throw new CopyError('needs_attention');
        await request(base+'/'+encodeURIComponent(instance.id),'PATCH',body,existingSource||body.reminders?instance.etag:undefined)}
      }else if(event.exceptions?.[day]!==undefined)throw new CopyError('needs_attention');
     }
     await rpc('date_done',{...args,date:day});
    }
    await rpc('event_done',{...args,version:event.version,dates});completed++;
   }catch(e){
    const code=e instanceof CopyError?e.code:'retry';
    if(code==='budget')break;
    if(code==='reconnect')throw e;
    if(code==='missing')await rpc('prepare',{...args,shape:job.event?copyShape(job.event):null,dates:Object.keys(job.event?.exceptions||{}),rotate:true});
    await rpc('event_failed',{...args,error:code==='needs_attention'?'needs_attention':'retry'});
   }
  }
  if(names!==undefined&&claim.titlePending){
   const jobs=await rpc('title_work');
   for(const job of jobs){
    const proof={eventId:job.eventId,googleId:job.googleId,day:job.day,stamp:job.stamp};
    try{
     budget();
     await refreshGoogleTitle(job,base,request,existingSource,event=>titleLabel(event)??'');
     await rpc('title_done',proof);
    }catch(error){
     if(error instanceof CopyError&&error.code==='budget')break;
     if(error instanceof CopyError&&error.code==='reconnect')throw error;
     await rpc(error instanceof CopyError&&error.code==='missing'?'title_done':'title_retry',proof);
    }
   }
  }
  return {completed};
 }catch(e){problem=e instanceof CopyError&&['reconnect','needs_attention'].includes(e.code)?e.code:'retry';return {completed,error:problem,transferred}}
 finally{await rpc('finish',{error:problem})}
}
