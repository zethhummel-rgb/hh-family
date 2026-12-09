import {handleImportAction,handleImportCallback} from './import.ts';
import {handlePersonalCalendar,personalCalendarCallback} from './personal.ts';
import {transitionConfig,transitionRequest,transitionState,transitionWriteBlocked} from './transition.ts';
import {runCalendarCopy} from './copy.ts';
import {reminderMinutes,readReminder} from './reminders.ts';
import {encodePersonIds,decodePersonIds} from './tags.ts';
import {searchParameters} from './search.ts';
import {validateRecurrence} from './recurrence.ts';
import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
const APP=Deno.env.get('APP_URL')||'https://zethhummel-rgb.github.io/hh-family/';
const ORIGIN=new URL(APP).origin;
const PROJECT=Deno.env.get('SUPABASE_URL')!;
const ID=Deno.env.get('GOOGLE_CALENDAR_CLIENT_ID')||'';
const SECRET=Deno.env.get('GOOGLE_CALENDAR_CLIENT_SECRET')||'';
const CALLBACK=PROJECT+'/functions/v1/google-calendar/callback';
const personalConfig={app:APP,callback:CALLBACK,clientId:ID,clientSecret:SECRET};
const admin=createClient(PROJECT,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const appAddress=Deno.env.get('SUPABASE_URL')==='https://njpdqiwrwgoothkstoql.supabase.co'?'https://app.hhfamily.ca':'';
async function personalSyncReleased(gate='hh_calendar_sync_release_published'){
 if(!appAddress||Deno.env.get('HH_GOOGLE_TWO_WAY_ENABLED')==='false')return false;
 const result=await admin.rpc(gate);
 return !result.error&&result.data===true;
}
const hash=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(b=>b.toString(16).padStart(2,'0')).join('');
const base64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const random=()=>base64(crypto.getRandomValues(new Uint8Array(32)));
async function service(action:string,payload:Record<string,unknown>){const r=await admin.rpc('calendar_service',{action,payload});if(r.error)throw Error('Calendar connection storage is unavailable.');return r.data;}
async function copyService(action:string,householdId:string,extra:Record<string,unknown>={}){const r=await admin.rpc('calendar_copy_service',{action,payload:{householdId,...extra}});if(r.error)throw Error('Calendar copy status is unavailable. Your HH plans are preserved.');return r.data;}
async function google(access:string,path:string,method='GET',body?:unknown,etag?:string){
 const r=await fetch('https://www.googleapis.com/calendar/v3/'+path,{method,headers:{Authorization:'Bearer '+access,...(body?{'Content-Type':'application/json'}:{}),...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(8000)});
 if(r.status===204)return null;
 const data=await r.json();
 if(!r.ok){if(r.status===412)throw Error('This event changed in Google Calendar. Refresh and try again.');if(r.status===409)throw Error('This event may already have been saved. Refresh the calendar before trying again.');if(r.status===401||r.status===403)throw Error('Google Calendar permission is unavailable. The household owner needs to reconnect Google.');throw Error('Google Calendar could not complete this request. Please refresh before retrying a change.');}
 return data;
}
async function accessToken(connection:any){
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:ID,client_secret:SECRET,refresh_token:connection.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(8000)});
 const d=await r.json();if(!r.ok||!d.access_token)throw Error('Google connection needs renewing. The household owner can reconnect Google.');return d.access_token as string;
}
function toGoogle(e:any){
 if(e?.reminder_30_enabled!==undefined&&typeof e.reminder_30_enabled!=='boolean')throw Error('Choose whether the 30-minute notification is on.');
 if(!e||typeof e!=='object')throw Error('Check the event details.');
 if(typeof e.title!=='string'||!e.title.trim()||e.title.length>160||typeof e.description!=='string'||e.description.length>4000||typeof e.location!=='string'||e.location.length>300||typeof e.person!=='string'||!e.person||e.person.length>60)throw Error('Check the event name, notes, location, and person.');
 if(!e.starts_at||!e.ends_at||!Number.isFinite(Date.parse(e.starts_at))||!Number.isFinite(Date.parse(e.ends_at))||new Date(e.ends_at)<=new Date(e.starts_at))throw Error('The end time must be after the start time.');
 if(typeof e.all_day!=='boolean')throw Error('Invalid event type.');
 if(e.all_day&&(!/^\d{4}-\d{2}-\d{2}$/.test(e.start_date)||!/^\d{4}-\d{2}-\d{2}$/.test(e.end_date)||e.end_date<=e.start_date))throw Error('Check the all-day event dates.');
 return {summary:e.title.trim(),description:e.description,location:e.location,start:e.all_day?{date:e.start_date}:{dateTime:e.starts_at,timeZone:'America/Toronto'},end:e.all_day?{date:e.end_date}:{dateTime:e.ends_at,timeZone:'America/Toronto'},extendedProperties:{shared:{hummel_person:e.person,...(e.reminder_30_enabled!==undefined?{hummel_reminder_30:e.reminder_30_enabled?'on':'off'}:{}),...(e.reminder_minutes!==undefined?{hummel_reminder:String(reminderMinutes(e.reminder_minutes)??'')} : {}),...(e.person_ids!=null?{hummel_people:encodePersonIds(e.person_ids)}:{})}},...(e.recurrence!==undefined?{recurrence:validateRecurrence(e.recurrence,e.all_day?e.start_date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(e.starts_at)),e.all_day)}:{})};
}
function fromGoogle(e:any){const all_day=!!e.start?.date;return {id:e.id,title:e.summary||'(Untitled event)',description:e.description||'',location:e.location||'',person:e.extendedProperties?.shared?.hummel_person||'Everyone',person_ids:decodePersonIds(e.extendedProperties?.shared?.hummel_people),reminder_minutes:readReminder(e.extendedProperties?.shared?.hummel_reminder),reminder_30_enabled:e.extendedProperties?.shared?.hummel_reminder_30!=='off',starts_at:e.start?.dateTime||e.start?.date+'T00:00:00Z',ends_at:e.end?.dateTime||e.end?.date+'T00:00:00Z',all_day,start_date:e.start?.date||null,end_date:e.end?.date||null,etag:e.etag,source:'google',recurring:!!(e.recurringEventId||e.recurrence?.length),series_id:e.recurringEventId||null,recurrence:e.recurrence||undefined};}
const redirect=(app:string,ok:boolean,message='')=>{const u=new URL(app);u.searchParams.set('calendar_connection',ok?'connected':'error');if(message)u.searchParams.set('calendar_message',message.slice(0,200));return Response.redirect(u,303)};
Deno.serve(async(req:Request)=>{
 const requestOrigin=req.headers.get('origin');
 const fromAppAddress=Boolean(appAddress&&requestOrigin===appAddress);
 const allowed=requestOrigin===ORIGIN||fromAppAddress;
 const cors={...(allowed&&requestOrigin?{'Access-Control-Allow-Origin':requestOrigin}:{}),'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
 const json=(value:unknown,status=200)=>Response.json(value,{status,headers:cors});
 const url=new URL(req.url);
 if(req.method==='OPTIONS'&&!allowed)return json({error:'Invalid request origin'},403);
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method==='POST'&&req.headers.has('x-hummel-cron')){
  try{
   const raw=await req.text();if(raw.length>1024)return json({error:'Invalid copy request'},400);
   const body=JSON.parse(raw),personal=body.action==='personal_sync';
   const isUuid=(value:unknown)=>typeof value==='string'&&/^[a-f0-9-]{36}$/.test(value);
   if((body.action!=='sync'&&!personal)||!isUuid(body.householdId)||(personal&&!isUuid(body.userId)))return json({error:'Invalid copy request'},400);
   const r=await admin.rpc('push_service',{action:'secrets',payload:{}});const expected=r.data?.cronSecret;
   const digest=async(value:string)=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
   const [a,b]=await Promise.all([digest(req.headers.get('x-hummel-cron')||''),digest(expected||'')]);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
   if(r.error||!expected||diff)return json({error:'Unauthorized'},401);
   if(personal&&!await personalSyncReleased())return json({skipped:true});
   return json(await runCalendarCopy(admin,body.householdId,personalConfig,fetch,personal?body.userId:undefined,personal));
  }catch{return json({error:'The Google copy could not finish. HH plans are preserved.'},400)}
 }
 if(req.method==='GET'&&url.pathname.endsWith('/callback')){
  const state=url.searchParams.get('state');
  const app=appAddress&&state&&/^(?:hhi_)?hhapp_[A-Za-z0-9_-]{43}$/.test(state)?appAddress+'/':APP;
  if(state?.startsWith('hhp_')&&personalConfig.clientId&&personalConfig.clientSecret){
   const returnApp=appAddress&&/^hhp_hhapp_[A-Za-z0-9_-]{43}$/.test(state)?appAddress+'/':APP;
   return personalCalendarCallback(url,returnApp);
  }
  if(state?.startsWith('hhi_'))return handleImportCallback(admin,url,{clientId:ID,clientSecret:SECRET,callback:CALLBACK,app});
  try{
   if(!state||state.length>200)return redirect(app,false,'Google connection expired. Please try connecting again.');
   const record=await service('state_take',{hash:await hash(state)});if(!record)return redirect(app,false,'Google connection expired. Please try connecting again.');
   if(url.searchParams.has('error'))return redirect(app,false,'Google Calendar permission was not granted.');
   const code=url.searchParams.get('code');if(!code||!ID||!SECRET)return redirect(app,false,'Google connection is not configured yet.');
   const member=await admin.from('households').select('owner_id,name').eq('id',record.household_id).single();if(member.error||member.data.owner_id!==record.user_id)return redirect(app,false,'Only the current household owner can connect Google.');
   const old=await service('connection_get',{householdId:record.household_id});
   if(!old)return redirect(app,false,'The old Google copy is disconnected. Set up two-way sync in Calendar Settings.');
   const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:ID,client_secret:SECRET,code,code_verifier:record.verifier,redirect_uri:CALLBACK,grant_type:'authorization_code'})});
   const tokens=await response.json();if(!response.ok||!tokens.access_token||!tokens.refresh_token)return redirect(app,false,'Google did not grant an ongoing connection. Please reconnect and allow calendar access.');
   try{await google(tokens.access_token,'calendars/'+encodeURIComponent(old.calendarId))}
   catch{return redirect(app,false,'Reconnect using the Google account that owns your existing family calendar.');}
   const reconnect=await admin.rpc('hh_legacy_google_connection',{action:'reconnect',payload:{
    householdId:record.household_id,userId:record.user_id,calendarId:old.calendarId,refreshToken:tokens.refresh_token,
   }});
   if(reconnect.error)return redirect(app,false,'The old Google copy could not finish reconnecting. Check Calendar Settings and try again.');
   return redirect(app,true);
  }catch{return redirect(app,false,'Google Calendar could not finish connecting. Your existing household events are preserved.');}
 }
 if(req.method!=='POST')return json({error:'Not found'},404);
 if(!allowed)return json({error:'Invalid request origin'},403);
 let legacyLease='',legacyHousehold='';
 try{
  const bearer=req.headers.get('authorization')?.replace(/^Bearer /i,'');if(!bearer)return json({error:'Sign in first'},401);
  const auth=await admin.auth.getUser(bearer);if(auth.error||!auth.data.user)return json({error:'Sign in again to open the calendar'},401);
  const raw=await req.text();if(raw.length>160000)return json({error:'Request too large'},400);const b=JSON.parse(raw);if(typeof b.householdId!=='string'||!/^[a-f0-9-]{36}$/.test(b.householdId))return json({error:'Invalid household'},400);
  const membership=await admin.from('household_members').select('role').eq('household_id',b.householdId).eq('user_id',auth.data.user.id).maybeSingle();if(membership.error||!membership.data)return json({error:'This household is not available to your account'},403);
  const personalAction=typeof b.action==='string'&&b.action.startsWith('personal_');
  const twoWayEnabled=personalAction&&await personalSyncReleased();
  if(personalAction&&!twoWayEnabled){
   return b.action==='personal_status'?json({configured:false,available:false,connected:false,status:'off'}):
    json({error:'Google Calendar sync is not available yet.'},503);
  }
  const twoWay=async(action:string,extra:Record<string,unknown>={})=>{
   const r=await admin.rpc('personal_calendar_two_way',{action,payload:{householdId:b.householdId,userId:auth.data.user.id,...extra}});
   if(r.error)throw Error('Could not update two-way sync. Try again in a moment.');
   return r.data;
  };
  if(twoWayEnabled&&['personal_two_way_set','personal_two_way_sync'].includes(b.action)){
   if(!personalConfig.clientId||!personalConfig.clientSecret)return json({error:'Connect Google Calendar first.'},409);
   if(b.action==='personal_two_way_set'){
    if(b.enabled!==true)return json({error:'Disconnect Google Calendar to stop syncing.'},409);
    await twoWay('set',{enabled:true});
   }
   else{
    const state=await twoWay('status');
    if(!state.enabled)return json({error:'Turn on two-way sync first.'},409);
    const result=await runCalendarCopy(admin,b.householdId,personalConfig,fetch,auth.data.user.id,true);
    if(result.error)throw Error(result.error==='reconnect'?'Reconnect Google Calendar and try again.':'Sync could not finish. Try again in a moment.');
   }
   return json(await twoWay('status'));
  }
  if(b.action==='personal_reminder_preference_set'&&!await personalSyncReleased('hh_google_reminders_release_published')){
   return json({error:'The Google reminder option is waiting for the HH update.'},409);
  }
  if(['personal_status','personal_start','personal_complete','personal_disconnect'].includes(b.action)||
    (twoWayEnabled&&['personal_existing_start','personal_existing_connect','personal_existing_cancel','personal_two_way_copy_start','personal_reminder_preference_set','personal_title_preference_set'].includes(b.action))){
   const result=await handlePersonalCalendar(admin,b,auth.data.user.id,{...personalConfig,twoWayEnabled,customAppOrigin:fromAppAddress});
   if(twoWayEnabled&&b.action==='personal_status'&&result.connected){
    const {copyReminders,...status}=result;
    const exposeReminders=typeof copyReminders==='boolean'&&await personalSyncReleased('hh_google_reminders_release_published');
    return json({...status,...(exposeReminders?{copyReminders}:{}),twoWay:await twoWay('status')});
   }
   return json(result);
  }
  if(typeof b.action==='string'&&b.action.startsWith('import_'))return json(await handleImportAction(admin,b,auth.data.user.id,{clientId:ID,clientSecret:SECRET,callback:CALLBACK,app:APP,fromAppAddress}));
  if(b.action==='legacy_disconnect'){
   if(membership.data.role!=='owner')return json({error:'Only the household owner can disconnect the old Google copy.'},403);
   const result=await admin.rpc('hh_legacy_google_connection',{action:'disconnect',payload:{householdId:b.householdId,userId:auth.data.user.id}});
   if(result.error){
    const message=result.error.message;
    const retry=['Wait until the calendar transfer finishes before disconnecting','The old Google copy is updating. Try again in a moment'];
    return json({error:retry.includes(message)?message:'Could not disconnect the old Google copy. Please try again.'},409);
   }
   return json({ok:true});
  }
  const cutover=await transitionState(admin,b.householdId);
  if(transitionWriteBlocked(cutover)&&['start','sync','create','update','delete','transition_change'].includes(b.action))return json({error:'Your household transfer is in progress. Please wait a moment and refresh HH.'},409);
  const transition=await transitionConfig(admin,b.householdId);
  if(transition){
   if(b.action==='transition_snapshot')return json({error:'Preservation snapshots are server-only'},403);
   if(b.action==='status')return json({configured:true,connected:true,googleConnected:true,nativeReady:false,copyStatus:'transition'});
   return json(await transitionRequest(transition,b.action,b));
  }
  const copy=await copyService('status',b.householdId);
  if(b.action==='status')return json({configured:!!(ID&&SECRET),setupRequired:!(ID&&SECRET),connected:!copy.nativeReady&&copy.googleConnected,importIncomplete:false,...copy});
  if(b.action==='sync'){
   if(membership.data.role!=='owner')return json({error:'Only the household owner can request a Google copy'},403);
   return json(await runCalendarCopy(admin,b.householdId,{clientId:ID,clientSecret:SECRET}));
  }
  if(b.action==='start'){
   if(membership.data.role!=='owner')return json({error:'Only the household owner can connect Google'},403);
   if(!copy.googleConnected)return json({error:'Set up two-way Google Calendar sync in Calendar Settings.'},409);
   if(!ID||!SECRET)return json({error:'Google connection needs its one-time Google Cloud setup. Your HH calendar already works and saves family events.'},409);
   const state=(fromAppAddress?'hhapp_':'')+random(),verifier=random(),challenge=base64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
   await service('state_create',{hash:await hash(state),verifier,userId:auth.data.user.id,householdId:b.householdId});
   const googleUrl=new URL('https://accounts.google.com/o/oauth2/v2/auth');googleUrl.search=new URLSearchParams({client_id:ID,redirect_uri:CALLBACK,response_type:'code',scope:'https://www.googleapis.com/auth/calendar.app.created',access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();return json({url:googleUrl.toString()});
  }
  if(copy.nativeReady)return json({error:'Your calendar is saved in HH now. Refresh HH before changing or searching for plans.'},409);
  if(['create','update','delete'].includes(b.action)){
   const lock=await copyService('legacy_lock',b.householdId);
   if(!lock?.lease)return json({error:'Your existing calendar is being safely transferred to HH. Please try again in a moment.'},409);
   legacyLease=lock.lease;legacyHousehold=b.householdId;
  }
  const connection=await service('connection_get',{householdId:b.householdId});
  if(!ID||!SECRET||!connection?.migrationComplete)return json({error:'Google is not connected. Your HH calendar is still available.'},409);
  const access=await accessToken(connection),base='calendars/'+encodeURIComponent(connection.calendarId)+'/events';
  if(b.action==='search'){
   const {params,asOf}=searchParameters(b);const result=await google(access,base+'?'+params);
   return json({events:(result.items||[]).filter((e:any)=>e.status!=='cancelled').map(fromGoogle),nextPageToken:result.nextPageToken||null,asOf});
  }
  if(b.action==='events'){
   const from=Date.parse(b.from),to=Date.parse(b.to);if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from||to-from>1000*60*60*24*120)return json({error:'Choose a calendar range up to 120 days'},400);
   const events=[];let pageToken='';do{const params=new URLSearchParams({timeMin:new Date(from).toISOString(),timeMax:new Date(to).toISOString(),singleEvents:'true',orderBy:'startTime',maxResults:'250',timeZone:'America/Toronto',...(pageToken?{pageToken}:{})});const d=await google(access,base+'?'+params);events.push(...(d.items||[]).filter((e:any)=>e.status!=='cancelled').map(fromGoogle));pageToken=d.nextPageToken||'';if(events.length>2000)throw Error('Too many events to display. Choose a smaller range.')}while(pageToken);return json({events});
  }
  if(b.action==='series'){
   if(typeof b.id!=='string'||b.id.length>1200||!/^[a-zA-Z0-9_]+$/.test(b.id))return json({error:'Choose a valid event'},400);
   const occurrence=await google(access,base+'/'+encodeURIComponent(b.id));const master=occurrence.recurringEventId?await google(access,base+'/'+encodeURIComponent(occurrence.recurringEventId)):occurrence;
   if(!master.recurrence?.length)return json({error:'This event is no longer part of a repeating series. Refresh the calendar.'},409);
   return json({event:fromGoogle(master)});
  }
  if(!['create','update','delete'].includes(b.action))return json({error:'Unknown calendar action'},400);
  if(b.action==='create'){if(typeof b.requestId!=='string'||!/^[a-f0-9]{32}$/.test(b.requestId))return json({error:'Invalid event request'},400);const event=await google(access,base,'POST',{...toGoogle(b.event),id:'home'+b.requestId});return json({event:fromGoogle(event)});}
  if(typeof b.id!=='string'||b.id.length>1200||!/^[a-zA-Z0-9_]+$/.test(b.id)||typeof b.etag!=='string'||b.etag.length>300)return json({error:'Refresh this event before changing it'},400);
  if(b.action==='delete'){await google(access,base+'/'+encodeURIComponent(b.id),'DELETE',undefined,b.etag);return json({ok:true});}
  const current=await google(access,base+'/'+encodeURIComponent(b.id));
  if(current.recurringEventId&&b.event?.recurrence!==undefined)return json({error:'Choose the whole series to change how this event repeats.'},400);
  const draft=toGoogle(b.event);const event=await google(access,base+'/'+encodeURIComponent(b.id),'PATCH',{...draft,extendedProperties:{...current.extendedProperties,shared:{...current.extendedProperties?.shared,...draft.extendedProperties.shared,...(b.event.person_ids===undefined&&current.extendedProperties?.shared?.hummel_person!==b.event.person?{hummel_people:''}:{})}}},b.etag);return json({event:fromGoogle(event)});
 }catch(e){return json({error:e instanceof Error?e.message:'Calendar request failed'},400);}
 finally{if(legacyLease)try{await copyService('finish',legacyHousehold,{lease:legacyLease})}catch{}}
});
