const {launchBrowser}=require('./browser.cjs');
const {setFixtureHandler,serveFixture,redirectFixtureAPI}=require('./fixture-api.cjs');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');

const householdId='11111111-1111-4111-8111-111111111111',userId='22222222-2222-4222-8222-222222222222';
const user={id:userId,email:'outlook-fixture@example.invalid',aud:'authenticated',role:'authenticated',
 user_metadata:{},app_metadata:{provider:'email'},email_confirmed_at:'2026-01-01'};
const expires=Math.floor(Date.now()/1000)+86400,b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const session={access_token:[b64({alg:'HS256',typ:'JWT'}),b64({exp:expires,sub:userId,aud:'authenticated',role:'authenticated'}),'fixture'].join('.'),
 refresh_token:'fixture',expires_in:86400,expires_at:expires,token_type:'bearer',user};
const state='hhapp_'+'s'.repeat(43),code='synthetic-outlook-code';
const liveBuild=process.env.HH_CALENDAR_TARGET==='live';
const appScope=liveBuild?'/hh-family/':'/hummel-home/';
const backend=liveBuild?'https://njpdqiwrwgoothkstoql.supabase.co':'https://ybizqfghnplcxlmlhvyn.supabase.co';

(async()=>{
 const dir=path.resolve('dist');
 const server=http.createServer(async(req,res)=>{
  if(await serveFixture(req,res))return;
  const relative=new URL(req.url,'http://localhost').pathname.replace(appScope,'')||'index.html';
  const file=path.join(dir,relative);
  if(!file.startsWith(dir+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return}
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json'})[path.extname(file)]||'application/octet-stream');
  res.end(fs.readFileSync(file));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  browser=await launchBrowser();
  const url='http://127.0.0.1:'+server.address().port+appScope;
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort('blockedbyclient'));
  await context.routeWebSocket('**/*',socket=>socket.close());
  await context.addInitScript(redirectFixtureAPI,backend);
  const page=await context.newPage();
  page.setDefaultTimeout(10000);
  const openCalendar=async()=>{
   await page.getByRole('button',{name:'Open Settings',exact:true}).click();
   await page.getByRole('button',{name:/^Calendar /}).click();
  };
  const tapCalendarIcon=async branch=>{
   const icon=branch.locator('.calendar-map-provider-icon');
   await icon.waitFor();
   const box=await icon.boundingBox();
   assert.ok(box,'The provider icon is visible inside its tile');
   await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
  };
  await page.addInitScript(({value,key})=>{
   if(!sessionStorage.getItem('outlook-fixture')){
    localStorage.setItem(key,JSON.stringify(value));
    sessionStorage.setItem('outlook-fixture','1');
   }
  }, {value:session,key:liveBuild?'home-together-auth':'hh-test:hh-test:home-together-auth'});
  const calls=[],calendars=[{id:'calendar=existing',name:'Existing family calendar'}];
  const family={id:'calendar=family',name:'HH Family'},googleChoice={id:'existing-google',name:'Original Google calendar'};
  const googleCalls=[];
  let googleExisting=false, oldGoogleCopy=false, legacyDisconnects=0, householdRole='member';
  let status={available:false,active:false},failOutlookStatus=false;
  let googleStatus={available:true,configured:true,twoWayAvailable:true,connected:false,status:'off'};
  setFixtureHandler(async route=>{
   const req=route.request(),target=new URL(req.url()),resource=target.pathname.split('/').pop();
   let data=[];
   if(resource==='outlook-calendar'){
    const payload=req.postDataJSON();
    assert.equal(req.headers().authorization,'Bearer '+session.access_token);
    assert.equal(payload.householdId,householdId);
    calls.push(payload);
    if(payload.action==='status'&&failOutlookStatus){
     failOutlookStatus=false;
     return route.fulfill({status:503,json:{error:'Status check failed'}});
    }
    if(payload.action==='authorize')return route.fulfill({status:200,json:{url:'https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize'}});
    if(payload.action==='complete'){
     assert.deepEqual([payload.state,payload.code],[state,code]);
     status={...status,calendars};
    }
    if(payload.action==='create_family'){
     status={...status,calendars:[...calendars,family]};
     return route.fulfill({status:200,json:{calendarId:family.id}});
    }
    if(payload.action==='connect'){
     assert.equal(payload.calendarId,family.id);
     assert.equal(payload.importEvents,true);
     assert.equal(payload.acknowledgeShared,true);
     status={available:true,active:true,calendarName:family.name,importEvents:true};
    }
    if(payload.action==='sync')status={...status,syncedAt:new Date().toISOString()};
    if(payload.action==='disconnect')status={...status,active:false};
    data=payload.action==='status'?status:{ok:true};
   }else if(resource==='google-calendar'){
    const payload=req.postDataJSON();
    if(['personal_existing_start','personal_two_way_copy_start'].includes(payload?.action)){
     googleExisting=payload.action==='personal_existing_start';
     googleCalls.push(payload.action);
     return route.fulfill({status:200,json:{url:'https://accounts.google.com/o/oauth2/v2/auth'}});
    }
    if(payload?.action==='personal_complete'){
     googleCalls.push(payload.action);
     googleStatus=googleExisting?{...googleStatus,choices:[googleChoice]}:
      {...googleStatus,connected:true,status:'up_to_date',twoWay:{enabled:true,ready:true},copyReminders:false,showFamilyNames:false};
    }
    if(payload?.action==='personal_existing_connect'){
     assert.equal(payload.calendarId,googleChoice.id);
     assert.equal(payload.acknowledgeShared,true);
     googleCalls.push(payload.action);
     googleStatus={...googleStatus,choices:null,existingSource:true,calendarName:googleChoice.name,connected:true,status:'pending',
      twoWay:{enabled:true,ready:false}};
    }
    if(payload?.action==='personal_disconnect'){
     googleCalls.push(payload.action);
     googleStatus={available:true,configured:true,twoWayAvailable:true,connected:false,status:'off'};
    }
    if(payload?.action==='legacy_disconnect'){
     assert.equal(payload.householdId,householdId);
     oldGoogleCopy=false;legacyDisconnects++;
    }
    if(payload?.action==='personal_title_preference_set'){
     assert.equal(typeof payload.enabled,'boolean');
     googleStatus={...googleStatus,showFamilyNames:payload.enabled};
     return route.fulfill({status:200,json:{showFamilyNames:payload.enabled,status:googleStatus.status}});
    }
    if(payload?.action==='personal_reminder_preference_set'){
     googleStatus={...googleStatus,copyReminders:payload.enabled};
     return route.fulfill({status:200,json:{copyReminders:payload.enabled,status:googleStatus.status}});
    }
    data=payload?.action==='personal_status'?googleStatus:payload?.action==='status'?{
     configured:true,connected:false,googleConnected:oldGoogleCopy,nativeReady:true,copyStatus:oldGoogleCopy?'up_to_date':'off',
    }:{};
   }else if(target.pathname.startsWith('/auth/'))data=user;
   else if(resource==='household_members')data=[{household_id:householdId,user_id:userId,display_name:'Fixture member',role:householdRole}];
   else if(resource==='households')data={calendar_id:'',name:'TEST household'};
   else if(resource==='household_transition_active')data=false;
   else if(resource==='household_calendar_source')data='hh';
   else if(target.pathname.includes('/rpc/'))data={};
   if(req.headers().accept?.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   await route.fulfill({status:200,json:data});
  });
  const outlookReturn=url+'?outlook_calendar=return#'+new URLSearchParams({outlook_state:state,outlook_code:code}).toString();
  await page.route('https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize',route=>route.fulfill({
   contentType:'text/html',body:'<script>location.replace('+JSON.stringify(outlookReturn)+')</script>'
  }));
  await page.goto(url);
  await openCalendar();
  const syncMap=page.getByRole('region',{name:'Family calendar',exact:true});
  const googleBranch=syncMap.locator('.calendar-map-google');
  const outlookBranch=syncMap.locator('.calendar-map-outlook');
  await googleBranch.getByText('Not connected',{exact:true}).waitFor();
  await outlookBranch.getByText('Unavailable',{exact:true}).waitFor();
  await tapCalendarIcon(outlookBranch);
  await page.getByText(liveBuild?/Outlook sync is unavailable for this HH account/:/Outlook sync on HH TEST requires the designated Outlook test account/).waitFor();
  assert.ok(calls.every(call=>call.action==='status'),'Ineligible accounts can open help without starting Outlook sign-in');
  status={available:true,active:false};
  failOutlookStatus=true;
  await page.reload();
  await openCalendar();
  await outlookBranch.getByText('Couldn’t check',{exact:true}).waitFor();
  await tapCalendarIcon(outlookBranch);
  await outlookBranch.getByText('Not connected',{exact:true}).waitFor();
  await page.setViewportSize({width:320,height:700});
  const noOverflow=await page.locator('.settings-content').evaluate(content=>content.scrollWidth<=content.clientWidth);
  assert.ok(noOverflow,'Sync map fits a 320px phone without horizontal scrolling');
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Calendar setup & import guides',exact:true}).click();
  const guide=page.getByRole('region',{name:'HH tutorials',exact:true});
  await guide.getByRole('heading',{name:'Written guides & phone setup',exact:true}).click();
  await guide.getByRole('heading',{name:'Connect Google or Outlook',exact:true}).click();
  await guide.getByText('Also remind me in Google Calendar',{exact:true}).waitFor();
  await guide.getByText('Replace an older one-way Google copy',{exact:true}).click();
  await guide.getByText('Disconnect one-way Google copy',{exact:true}).waitFor();
  await guide.getByText('Google needs reconnecting?',{exact:true}).click();
  await guide.getByText('Reconnect my Google Calendar',{exact:true}).waitFor();
  await guide.getByRole('button',{name:'Open calendar settings',exact:true}).click();
  const card=page.locator('.settings-calendar-card').filter({has:page.getByRole('heading',{name:'Outlook Calendar',exact:true})});
  assert.equal(await card.getByRole('button',{name:'Send HH events to Outlook',exact:true}).count(),0);
  await outlookBranch.getByRole('button',{name:'Connect Outlook',exact:true}).waitFor();
  await tapCalendarIcon(outlookBranch);
  const finish=page.getByRole('dialog',{name:'Finish calendar setup',exact:true});
  const connected=page.getByRole('dialog',{name:'Calendar connected',exact:true});
  const connect=finish.getByRole('button',{name:'Start two-way sync',exact:true});
  await connect.waitFor();
  assert.equal(await finish.getByRole('heading',{name:'My Google Calendar'}).count(),0);
  assert.ok(await connect.isDisabled());
  assert.equal(new URL(page.url()).hash,'');
  assert.equal(new URL(page.url()).search,'');
  assert.equal(calls.filter(call=>call.action==='complete').length,1);
  assert.equal(calls.some(call=>call.action==='connect'),false);
  await card.getByText('Signed in to Microsoft',{exact:true}).waitFor();
  await card.getByRole('button',{name:'Create HH Family calendar',exact:true}).click();
  await card.getByText('HH Family is selected. Confirm sharing to finish setup.',{exact:true}).waitFor();
  const outlookPicker=card.getByLabel('Outlook calendar',{exact:true});
  const outlookConsent=card.getByRole('checkbox',{name:/I agree to share eligible events.*Google calendars/});
  assert.equal(await outlookPicker.inputValue(),family.id);
  assert.ok(await connect.isDisabled());
  await card.getByText(/Microsoft receives eligible HH events, including events shared from Google Calendar/).waitFor();
  await outlookConsent.check();
  assert.ok(await connect.isEnabled());
  await outlookPicker.selectOption(calendars[0].id);
  assert.ok(await connect.isDisabled());
  assert.equal(await outlookConsent.isChecked(),false);
  await outlookPicker.selectOption(family.id);
  await outlookConsent.check();
  assert.ok(await connect.isEnabled());
  await connect.click();
  await connected.locator('p').filter({hasText:/HH Family.*Syncing both ways/}).waitFor();
  await connected.getByRole('button',{name:'Close',exact:true}).click();
  await openCalendar();
  await outlookBranch.getByText('Two-way sync',{exact:true}).waitFor();
  await outlookBranch.getByRole('button',{name:'Sync Outlook',exact:true}).waitFor();
  await tapCalendarIcon(outlookBranch);
  await card.getByText('Calendar synced.',{exact:true}).waitFor();
  const outlookDisconnect=card.getByRole('button',{name:'Disconnect Outlook',exact:true});
  assert.equal(await outlookDisconnect.isVisible(),false,'Outlook keeps disconnect under connection options');
  await card.getByText('Outlook connection options',{exact:true}).click();
  await outlookDisconnect.click();
  await outlookBranch.getByText('Not connected',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Connect Outlook',exact:true}).waitFor();
  assert.deepEqual(calls.map(call=>call.action).filter(action=>action!=='status'),['authorize','complete','create_family','connect','sync','disconnect']);
  console.log('Outlook browser passed: two-way setup, focused finish dialog, calendar creation, cross-provider sharing confirmation and disconnect.');

  const googleReturn=url+'?personal_calendar=return#'+new URLSearchParams({
   personal_calendar_state:'hhp_'+state,personal_calendar_code:'synthetic-google-code'
  }).toString();
  await page.route('https://accounts.google.com/**',route=>route.fulfill({
   contentType:'text/html',body:'<script>location.replace('+JSON.stringify(googleReturn)+')</script>'
  }));
  const googleCard=page.locator('.settings-calendar-card').filter({has:page.getByRole('heading',{name:'My Google Calendar',exact:true})});
  const connectGoogle=page.getByRole('button',{name:'Connect Google',exact:true});
  await connectGoogle.waitFor();
  assert.equal(await googleCard.getByRole('button',{name:'Use an existing Google calendar',exact:true}).count(),0);
  googleStatus={...googleStatus,connected:true,existingSource:true,calendarName:googleChoice.name,status:'reconnect',twoWay:{enabled:true,ready:false}};
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await openCalendar();
  await googleBranch.getByText('Reconnect needed',{exact:true}).waitFor();
  await googleBranch.getByRole('button',{name:'Reconnect Google',exact:true}).waitFor();
  await tapCalendarIcon(googleBranch);
  const importGoogle=finish.getByRole('button',{name:'Start two-way sync',exact:true});
  await importGoogle.waitFor();
  assert.equal(await finish.getByRole('heading',{name:'Outlook Calendar'}).count(),0);
  assert.ok(await importGoogle.isDisabled());
  await googleCard.getByLabel('Google calendar',{exact:true}).selectOption(googleChoice.id);
  assert.ok(await importGoogle.isDisabled());
  await googleCard.getByRole('checkbox',{name:/I agree to share eligible events.*Outlook calendars/}).check();
  await importGoogle.click();
  await connected.locator('p').filter({hasText:/Original Google calendar.*Syncing both ways/}).waitFor();
  assert.deepEqual(googleCalls,['personal_existing_start','personal_complete','personal_existing_connect']);
  await connected.getByRole('button',{name:'Close',exact:true}).click();
  await openCalendar();
  const googleDisconnect=googleCard.getByRole('button',{name:'Disconnect my Google Calendar',exact:true});
  assert.equal(await googleDisconnect.isVisible(),false,'Google keeps disconnect under connection options');
  await googleCard.getByText('Google connection options',{exact:true}).click();
  await googleDisconnect.click();
  await googleCard.getByRole('button',{name:'Disconnect',exact:true}).click();
  await googleBranch.getByRole('button',{name:'Connect Google',exact:true}).waitFor();
  await tapCalendarIcon(googleBranch);
  await connected.getByText('Google Calendar connected for two-way sync.',{exact:true}).waitFor();
  assert.equal(await connected.getByRole('button',{name:'Enable two-way sync'}).count(),0);
  assert.deepEqual(googleCalls.slice(-3),['personal_disconnect','personal_two_way_copy_start','personal_complete']);
  await connected.getByRole('button',{name:'Close',exact:true}).click();
  await openCalendar();
  await googleBranch.getByText('Two-way sync',{exact:true}).waitFor();
  const nameOption=googleCard.getByRole('checkbox',{name:'Show family names in event titles'});
  await nameOption.waitFor();
  assert.equal(await nameOption.isChecked(),false);
  await nameOption.click();
  await googleCard.getByText('Your Google event titles will update as they sync.').waitFor();
  await page.reload();
  await openCalendar();
  await nameOption.waitFor();
  assert.equal(await nameOption.isChecked(),true);
  await nameOption.click();
  await googleCard.getByText('Your Google event titles will update as they sync.').waitFor();
  assert.equal(await nameOption.isChecked(),false);
  const reminderOption=googleCard.getByRole('checkbox',{name:'Also remind me in Google Calendar'});
  await reminderOption.waitFor();
  if(process.env.HH_SYNC_MAP_SCREENSHOT)await page.screenshot({path:process.env.HH_SYNC_MAP_SCREENSHOT});
  assert.equal(await reminderOption.isChecked(),false);
  await reminderOption.click();
  await googleCard.getByText('Google reminders will update as events sync.',{exact:true}).waitFor();
  assert.equal(await reminderOption.isChecked(),true);
  await page.reload();
  await openCalendar();
  await reminderOption.waitFor();
  assert.equal(await reminderOption.isChecked(),true);
  await reminderOption.click();
  await googleCard.getByText('HH will remove its copied reminders as events sync.',{exact:true}).waitFor();
  oldGoogleCopy=true;
  householdRole='owner';
  googleStatus={available:true,configured:true,twoWayAvailable:true,connected:false,status:'off'};
  await page.reload();
  await openCalendar();
  const disconnectOld=page.getByRole('button',{name:'Disconnect one-way Google copy',exact:true});
  await disconnectOld.click();
  const confirmation=page.getByRole('alertdialog',{name:'Disconnect the one-way Google copy?'});
  await confirmation.getByRole('button',{name:'Keep connected',exact:true}).click();
  assert.equal(legacyDisconnects,0);
  await disconnectOld.click();
  await confirmation.getByRole('button',{name:'Disconnect',exact:true}).click();
  await connectGoogle.waitFor();
  assert.equal(await disconnectOld.count(),0);
  assert.equal(legacyDisconnects,1);
  console.log('Google browser passed: reconnection consent for historical links, new HH calendar with two-way sync from sign-in.');
 }finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
 }
})().catch(error=>{console.error(error);process.exitCode=1});
