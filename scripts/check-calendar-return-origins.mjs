
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {handlePersonalCalendar,personalCalendarCallback} from '../supabase/functions/google-calendar/personal.ts';
import {handleImportAction,handleImportCallback} from '../supabase/functions/google-calendar/import.ts';

const project='https://njpdqiwrwgoothkstoql.supabase.co';
const live='https://app.hhfamily.ca';
const legacy='https://zethhummel-rgb.github.io';
const test='https://test.hhfamily.ca';
const householdId='10000000-0000-4000-8000-000000000001';
const user={id:'10000000-0000-4000-8000-000000000002',email_confirmed_at:'2026-11-01'};
const calls=[];
let releasePublished=true, releaseLookupFailed=false, remindersReleased=false;
const supported={
 SUPABASE_URL:project,SUPABASE_SERVICE_ROLE_KEY:'fixture-only',
 GOOGLE_CALENDAR_CLIENT_ID:'fixture-google',GOOGLE_CALENDAR_CLIENT_SECRET:'fixture-secret',
 HH_GOOGLE_TWO_WAY_ENABLED:'true',HH_OUTLOOK_CLIENT_ID:'fixture-microsoft',HH_OUTLOOK_CLIENT_SECRET:'fixture-secret',
};
const mock={
 auth:{getUser:async bearer=>({error:null,data:{user:bearer==='fixture-session'?user:null}})},
 from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{user_id:user.id,role:'owner'},error:null})}),
 rpc:async (fn,payload)=>{
  if(fn==='hh_calendar_sync_release_published')return {data:releasePublished,error:releaseLookupFailed?{message:'Unavailable'}:null};
  if(fn==='hh_google_reminders_release_published')return {data:remindersReleased,error:null};
  if(fn==='personal_calendar_service'&&payload.action==='status')return {data:{connected:true,copyReminders:false,status:'up_to_date'}};
  if(fn==='personal_calendar_service'&&payload.action==='reminder_preference_set'){
   calls.push({fn,...payload});
   return {data:{copyReminders:payload.payload.enabled,status:'pending'}};
  }
  calls.push({fn,...payload});return {data:{},error:null};
 },
};
function edge(name,extra={}){
 let serve;
 const file=new URL('../supabase/functions/'+name+'/index.ts',import.meta.url);
 const source=fs.readFileSync(file,'utf8').replace(/^import .*;\r?\n/gm,'');
 const code=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 vm.runInNewContext(code,{URL,URLSearchParams,Response,Request,TextEncoder,crypto,btoa,
  createClient:()=>mock,console,graphId:value=>typeof value==='string'&&value.length>0,
  Deno:{env:{get:key=>supported[key]},serve:callback=>{serve=callback}},...extra});
 return serve;
}
const google=edge('google-calendar',{handlePersonalCalendar,personalCalendarCallback,handleImportAction,handleImportCallback});
const outlook=edge('outlook-calendar');
const googleBase=project+'/functions/v1/google-calendar';
const outlookBase=project+'/functions/v1/outlook-calendar';
const authHeaders={authorization:'Bearer fixture-session','content-type':'application/json'};
const send=(handler,url,origin,action,fields={})=>handler(new Request(url,{method:'POST',
 headers:{...authHeaders,origin},body:JSON.stringify({action,householdId,...fields})}));

for(const [origin,home,hasPrefix] of [[live,live+'/',true],[legacy,legacy+'/hh-family/',false]]){
 for(const [handler,base,action,statePattern,receipt,query] of [
  [google,googleBase,'personal_existing_start',hasPrefix?/^hhp_hhapp_[\w-]{43}$/:/^hhp_[\w-]{43}$/,'personal_calendar','personal_calendar_state'],
  [google,googleBase,'personal_two_way_copy_start',hasPrefix?/^hhp_hhapp_[\w-]{43}$/:/^hhp_[\w-]{43}$/,'personal_calendar','personal_calendar_state'],
  [outlook,outlookBase,'authorize',hasPrefix?/^hhapp_[\w-]{43}$/:/^[\w-]{43}$/,'outlook_calendar','outlook_state'],
 ]){
  const preflight=await handler(new Request(base,{method:'OPTIONS',headers:{origin}}));
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  const response=await send(handler,base,origin,action);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('access-control-allow-origin'),origin);
  const authorization=new URL((await response.json()).url);
  const state=authorization.searchParams.get('state');
  assert.match(state,statePattern);
  assert.equal(authorization.searchParams.get('redirect_uri'),base+'/callback');
  assert.equal(authorization.searchParams.get('code_challenge_method'),'S256');
  if(action==='personal_existing_start')assert.deepEqual(authorization.searchParams.get('scope').split(' '),[
   'https://www.googleapis.com/auth/calendar.calendarlist.readonly','https://www.googleapis.com/auth/calendar.events',
  ]);
  if(action==='personal_two_way_copy_start')assert.equal(authorization.searchParams.get('scope'),'https://www.googleapis.com/auth/calendar.app.created');
  for(const [providerResponse,expected] of [[{code:'fixture-code'},'return'],[{error:'access_denied'},'denied']]){
   const callback=new URL(base+'/callback');callback.search=new URLSearchParams({state,...providerResponse}).toString();
   const result=await handler(new Request(callback));
   assert.equal(result.status,303);
   const location=new URL(result.headers.get('location'));
   assert.equal(location.origin+location.pathname,home);
   assert.equal(location.searchParams.get(receipt),expected);
   assert.equal(location.searchParams.has('code'),false,'The provider code must stay out of the request to the page host');
   const fragment=new URLSearchParams(location.hash.slice(1));
   assert.equal(fragment.get(query),expected==='return'?state:null);
  }
 }
 const importStart=await send(google,googleBase,origin,'import_start');
 assert.equal(importStart.status,200);
 const importAuthorization=new URL((await importStart.json()).url);
 assert.match(importAuthorization.searchParams.get('state'),hasPrefix?/^hhi_hhapp_[\w-]{43}$/:/^hhi_[\w-]{43}$/);
 assert.deepEqual(importAuthorization.searchParams.get('scope').split(' '),[
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly','https://www.googleapis.com/auth/calendar.events.readonly',
 ]);
}
for(const [handler,base] of [[google,googleBase],[outlook,outlookBase]]){
 const wrong=await handler(new Request(base,{method:'OPTIONS',headers:{origin:test}}));
 assert.ok(wrong.status>=400);
 assert.equal(wrong.headers.get('access-control-allow-origin'),null);
}
const previousCalls=calls.length;
const missingConsent=await send(outlook,outlookBase,live,'connect',{calendarId:'fixture-calendar',importEvents:true});
assert.equal(missingConsent.status,400);
assert.equal(calls.length,previousCalls);
const shared=await send(outlook,outlookBase,live,'connect',{calendarId:'fixture-calendar',importEvents:true,acknowledgeShared:true});
assert.equal(shared.status,200);
assert.equal(calls.at(-1).action,'connect');
assert.equal('copyReminders' in await (await send(google,googleBase,live,'personal_status')).json(),false);
const lockedReminder=await send(google,googleBase,live,'personal_reminder_preference_set',{enabled:true});
assert.equal(lockedReminder.status,409);
assert.equal(calls.some(call=>call.action==='reminder_preference_set'),false);
remindersReleased=true;
assert.equal((await (await send(google,googleBase,live,'personal_status')).json()).copyReminders,false);
assert.deepEqual(await (await send(google,googleBase,live,'personal_reminder_preference_set',{enabled:true,userId:'forged'})).json(),
 {copyReminders:true,status:'pending'});
assert.equal(calls.at(-1).payload.userId,user.id);
releasePublished=false;
for(const [handler,base,statusAction,connectAction] of [
 [google,googleBase,'personal_status','personal_two_way_copy_start'],[outlook,outlookBase,'status','authorize'],
]){
 const before=calls.length;
 assert.equal((await (await send(handler,base,live,statusAction)).json()).available,false);
 assert.equal((await send(handler,base,live,connectAction)).status,503);
 releasePublished=true;releaseLookupFailed=true;
 assert.equal((await send(handler,base,live,connectAction)).status,503);
 releasePublished=false;releaseLookupFailed=false;
 assert.equal(calls.length,before,'An unpublished or unavailable release cannot create OAuth state');
}
assert.equal((await send(google,googleBase,live,'import_start')).status,200,'The existing one-time import remains available');
console.log('Calendar return checks passed: both HH addresses, correct Google scopes, same-origin finish and cancel, PKCE, TEST isolation and Outlook sharing confirmation.');
