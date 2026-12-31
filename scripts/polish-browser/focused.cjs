// Synthetic browser regression test. Build VITE_APP_ENV=test first; API requests are mocked.
const {launchBrowser}=require('./browser.cjs');
const {setFixtureHandler,serveFixture,redirectFixtureAPI}=require('./fixture-api.cjs');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.resolve('dist'),home='11111111-1111-4111-8111-111111111111',uid='22222222-2222-4222-8222-222222222222';
const user={id:uid,email:'zethhummel@gmail.com',aud:'authenticated',role:'authenticated',user_metadata:{},app_metadata:{provider:'email'},email_confirmed_at:'2026-01-01'};
const member={user_id:uid,display_name:'Alex Morgan',role:'member',household_id:home};
const products=['Milk','Bread','Eggs'].map((title,i)=>({id:'33333333-3333-4333-8333-33333333333'+i,title,category:'Dairy & eggs',kind:'grocery',done:false,household_id:home,reminder_version:1,person:'Everyone',created_at:'2026-01-01',grocery_store:'Test market'}));
products.push({id:'44444444-4444-4444-8444-444444444444',household_id:home,kind:'task',title:'Book camp tickets',category:'Other',person:'Everyone',done:true,due:'2026-10-01',reminder_version:1,created_at:'2026-01-01'});
const note={id:'55555555-5555-4555-8555-555555555555',household_id:home,title:'Packing checklist',body:'Remember the camp tickets and warm clothes.',pinned:false,version:1,created_at:'2026-01-01',updated_at:'2026-11-01'};
const meal={id:'66666666-6666-4666-8666-666666666666',household_id:home,title:'Camp chili',instructions:'Simmer the beans.',ingredients:[],source_url:'',version:1,meal_date:'2026-09-01',meal_type:'supper',created_at:'2026-01-01',updated_at:'2026-01-01'};
// Keep this returning household's plan inside the calendar's rolling window.
const eventDay=new Date(Date.now()+86400000).toISOString().slice(0,10);
const event={id:'77777777-7777-4777-8777-777777777777',household_id:home,title:'Camp registration',description:'Family day',location:'Cornwall',person:'Everyone',starts_at:eventDay+'T15:00:00Z',ends_at:eventDay+'T16:00:00Z',all_day:false,start_date:null,end_date:null,recurrence:[],exceptions:{},version:1};
const staple={id:'88888888-8888-4888-8888-888888888888',household_id:home,title:'Camp coffee',category:'Pantry',created_at:'2026-01-01'};
const exp=Math.floor(Date.now()/1000)+86400;
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const session={access_token:[b64({alg:'HS256',typ:'JWT'}),b64({exp,sub:uid,aud:'authenticated',role:'authenticated',session_id:home}),'fixture'].join('.'),refresh_token:'fixture',expires_in:86400,expires_at:exp,token_type:'bearer',user};
let server,browser,page,serve=true,writes=0,failWrites=false,householdUseReports=0;
const addressLookups=[],savedEvents=[],deleted=[];
const suggestedStreet='12 Main Street, Example City, ON, Canada';
const venueSuggestion={placeId:'fixture-venue-id',name:'Hops & Barley Restaurant & Lounge',address:'Vincent Massey Drive, Cornwall, ON'};
const hotelSuggestion={placeId:'fixture-hotel-id',name:'Best Western Parkway Inn & Conference Centre',address:'1515 Vincent Massey Dr, Cornwall, ON'};
const venueSearch='Best western Cornwall';
let personalCalendarConnected=false,personalCompletions=0,twoWayEnabled=false,twoWayReady=false;
const personalCalendarState='hhp_'+ 'a'.repeat(43);
const deleteHouseholdName='The Pilot’s Home';
let deleteAttempts=0;
let managedHomes=[
 {id:home,name:'Recorded home',memberCount:1,protected:true},
 {id:'last-login',name:'Sign-in only',memberCount:2,protected:false},
 {id:'no-use',name:deleteHouseholdName,memberCount:0,protected:false},
 ...Array.from({length:15},(_,i)=>({id:`additional-${i}`,name:`Fixture home ${i+1}`,memberCount:1,protected:false}))
];
(async()=>{fs.mkdirSync(path.resolve(process.env.HH_POLISH_OUTPUT||'artifacts/polish'),{recursive:true});
 server=http.createServer(async(req,res)=>{if(await serveFixture(req,res))return;
   if(!serve){req.socket.destroy();return;}
   let rel=new URL(req.url,'http://localhost').pathname.replace(/^\/hummel-home\//,'')||'index.html';
   const p=path.join(dir,rel);if(!p.startsWith(dir)||!fs.existsSync(p)||!fs.statSync(p).isFile()){res.writeHead(404);res.end();return}
   res.setHeader('Content-Security-Policy',"connect-src 'self'; font-src 'self' data:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'");res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'})[path.extname(p)]||'application/octet-stream');
   res.end(fs.readFileSync(p));
 });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const url='http://127.0.0.1:'+server.address().port+'/hummel-home/';
 browser=await launchBrowser();
 const context=await browser.newContext({viewport:{width:390,height:844}});
 // Allow only the local static server. The specific API handler below fulfills every Supabase request from fixtures.
 await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort('blockedbyclient'));
 await context.routeWebSocket('**/*',socket=>socket.close());await context.addInitScript(redirectFixtureAPI);
 setFixtureHandler(async route=>{
   if(!serve){await route.abort('internetdisconnected');return;}
   const req=route.request(),u=new URL(req.url()),table=u.pathname.split('/').pop();
   let data=[];
   if (u.pathname.startsWith('/auth/'))data=user;
   else if(table==='record_household_use'){assert.deepEqual(req.postDataJSON(),{target_household:home});householdUseReports++;data=null;}
   else if(table==='pilot_status')data={is_host:true};
   else if(table==='hh_admin_dashboard')data={requests:[],invitations:[],capacity:{used:0,total:'unlimited'}};
   else if(table==='hh_admin_releases')data={releases:[],can_release:false};
   else if(table==='hh-release-dispatch')data={available:false};
   else if(table==='hh_admin_status')data={is_admin:true,requires_mfa:false};
   else if(table==='event-addresses'){
    const {query,placeId}=req.postDataJSON();if(query)addressLookups.push(query);
    data=query==='999 Limit'?{status:'paused',suggestions:[]}:
     query===venueSearch?{status:'ok',suggestions:[],venues:[hotelSuggestion,venueSuggestion]}:
     placeId===venueSuggestion.placeId?{status:'ok',suggestions:[],venues:[venueSuggestion]}:
     {status:'ok',suggestions:[suggestedStreet,'124 Main Street, Example City, ON, Canada']};
   }
   else if(table==='household_events'&&req.method()==='DELETE'){deleted.push(u.searchParams.get('id').slice(3));data=[{id:deleted[0]}]}
   else if(table==='household_events'&&['POST','PATCH'].includes(req.method())){
    const draft=req.postDataJSON();
    if(req.method()==='POST'){savedEvents.push(draft);data=[{id:draft.id}]}
    else{
     const row=savedEvents.find(event=>event.id===u.searchParams.get('id')?.slice(3));
     if(row)Object.assign(row,draft);
     data=row?[{id:row.id}]:[];
    }
   }
   else if(table==='google-calendar'){
    const body=req.postDataJSON();
    if(body.action==='status')data={configured:true,connected:false,nativeReady:true,googleConnected:false};
    if(body.action==='personal_status')data={available:true,configured:true,twoWayAvailable:true,usesExistingCopy:false,connected:personalCalendarConnected,status:personalCalendarConnected?'pending':'off',...(personalCalendarConnected?{twoWay:{enabled:twoWayEnabled,ready:twoWayReady}}:{})};
    if(body.action==='personal_two_way_set'){twoWayEnabled=body.enabled;twoWayReady=false;data={enabled:twoWayEnabled,ready:twoWayReady}}
    if(body.action==='personal_two_way_sync'){assert.equal(twoWayEnabled,true);twoWayReady=true;data={enabled:true,ready:true}}
    if(body.action==='personal_two_way_copy_start')data={url:'https://accounts.google.com/o/oauth2/v2/auth?state='+personalCalendarState};
    if(body.action==='personal_complete'){
     assert.deepEqual(body,{action:'personal_complete',householdId:home,state:personalCalendarState,code:'fixture-code'});
     personalCompletions++;personalCalendarConnected=true;twoWayEnabled=true;data={};
    }
    if(body.action==='personal_disconnect'){personalCalendarConnected=false;data={};}
   }
   else if(table==='admin_household_usage')data=[
    {household_id:home,last_used_at:'2026-11-15T19:28:00Z',last_sign_in_at:null},
    {household_id:'last-login',last_used_at:null,last_sign_in_at:'2026-07-14T12:03:00Z'}
   ];
   else if(table==='admin-households'){
    const body=req.postDataJSON();
    if(body.action==='delete'){
     assert.deepEqual(body,{action:'delete',householdId:'no-use',confirmation:deleteHouseholdName});
     deleteAttempts++;
     if(deleteAttempts===1){await route.fulfill({status:409,json:{error:'Fixture deletion failed. Try again.'}});return;}
     managedHomes=managedHomes.filter(home=>home.id!==body.householdId);
     data={ok:true};
    }else data=managedHomes;
   }
   else if(u.pathname.includes('/rpc/'))data=table==='household_transition_active'?false:table==='household_calendar_source'?'hh':{};
   else if(table==='household_members'){if(req.method()==='PATCH')Object.assign(member,req.postDataJSON());data=[member];}
   else if(table==='household_people')data=['Jamie Morgan','Riley Morgan','Casey Morgan'].map((display_name,i)=>({id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa'+i,household_id:home,display_name,calendar_color:['#E78725','#467EB6','#C46B8C'][i],linked_user_id:null}));
   else if(table==='households')data={calendar_id:'',name:'Test Market Home'};
   else if(['household_notes','household_meal_plans','household_meal_recipes','household_events','household_grocery_staples'].includes(table)){data=({household_notes:[note],household_meal_plans:[meal],household_meal_recipes:[{...meal,id:'99999999-9999-4999-8999-999999999999',title:'Camp stew'}],household_events:[event,...savedEvents].filter(row=>!deleted.includes(row.id)),household_grocery_staples:[staple]})[table];const id=u.searchParams.get('id')?.slice(3);if(id)data=data.filter(row=>row.id===id);}
   else if(table==='household_items'){if(failWrites&&['POST','PATCH'].includes(req.method())){await route.fulfill({status:503,json:{message:'Fixture unavailable'}});return;}
     const id=u.searchParams.get('id')?.slice(3),version=u.searchParams.get('reminder_version')?.slice(3);
     const match=products.filter(p=>(!id||p.id===id)&&(!version||p.reminder_version===Number(version))&&(!u.searchParams.get('kind')||p.kind===u.searchParams.get('kind').slice(3)));
     if(req.method()==='PATCH'){for(const item of match){Object.assign(item,req.postDataJSON());item.reminder_version++;writes++}}
     if(req.method()==='POST'){const item={...req.postDataJSON(),reminder_version:1};products.push(item);match.splice(0,match.length,item);writes++}
     data=match;
   }
   if(req.headers().accept?.includes('vnd.pgrst.object')&&Array.isArray(data))data=data[0]||null;
   await route.fulfill({status:200,json:data});
 });
 page=await context.newPage();page.setDefaultTimeout(10000);
 await page.addInitScript(({session})=>{Object.defineProperty(navigator,"onLine",{get:()=>localStorage.getItem("fixture-offline")!=="1"});if(!sessionStorage.getItem('shop-fixture')){localStorage.setItem('hh-test:hh-test:home-together-auth',JSON.stringify(session));sessionStorage.setItem('shop-fixture','1')}},{session});



 const out=path.resolve(process.env.HH_POLISH_OUTPUT||'artifacts/polish');fs.mkdirSync(out,{recursive:true});const checks=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 function pass(name){checks.push(name);fs.writeFileSync(path.join(out,'focused.json'),JSON.stringify({checks,errors},null,2));console.log('PASS '+name)}
 async function nav(name){await page.locator('.mobile-nav').getByRole('button',{name,exact:true}).click()}
 async function protect(close,field,value){await close();await page.getByRole('alertdialog').waitFor();await page.getByRole('button',{name:'Keep editing',exact:true}).click();assert.equal(await field.inputValue(),value);await close();await page.getByRole('button',{name:'Discard',exact:true}).click()}
 await page.clock.setFixedTime(new Date('2026-12-01T14:00:00Z'));await page.goto(url);await page.locator('.home-family-name').first().waitFor();await page.waitForFunction(()=>document.querySelector('.getting-started-toggle')?.getAttribute('aria-expanded')==='false');await page.locator('.getting-started-toggle').click();assert.equal(await page.locator('.getting-started-toggle').getAttribute('aria-expanded'),'true');await page.reload();await page.locator('.home-family-name').first().waitFor();assert.equal(await page.locator('.getting-started-toggle').getAttribute('aria-expanded'),'false');pass('Returning-family checklist starts collapsed and can still be expanded');
 assert.ok(householdUseReports>0,'Opening a signed-in household records a visit');
 if(process.env.HH_UI_CHECKS==='1'){
  const button=name=>page.getByRole('button',{name,exact:true});
  const shot=async name=>{if(process.env.HH_UI_PREVIEW)await page.screenshot({path:path.join(process.env.HH_UI_PREVIEW,name+'.png'),animations:'disabled'})};
  const fits=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>window.scrollTo(0,0));
  await shot('Home');
  await nav('More');await page.locator('.more-menu-dialog').waitFor();
  assert.equal(await page.locator('[data-tour=more-Week]').count(),0);await shot('More');await button('Close More menu').click();
  assert.equal(await page.getByText(/next 7 days/i).count(),0);
  await button('Open Settings').click();
  await page.locator('.settings-version').scrollIntoViewIfNeeded();
  assert.match(await page.locator('.settings-version').innerText(),/Web V1\.1 \(Build 4\.6\)/);
  await shot('Settings');
  await page.getByText('Accessibility',{exact:true}).click();
  const sample=page.locator('.reading-example span');
  const measure=()=>sample.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
  const normal=await measure();
  await page.getByRole('radio',{name:'Extra large',exact:true}).check();
  assert.ok(await measure()>=normal*1.25);
  for(const label of ['Bold text','Higher contrast','Reduce motion'])await page.getByText(label,{exact:true}).click();
  await fits();await shot('Accessibility');
  await page.setViewportSize({width:320,height:770});
  await fits();
  await page.reload();await page.locator('.home-family-name').first().waitFor();await fits();
  assert.equal(await page.evaluate(()=>document.documentElement.matches('[data-hh-size=larger][data-hh-bold][data-hh-contrast][data-hh-motion]')),true);
  await shot('Large home');
  await button('Open Settings').click();await page.getByText('Accessibility',{exact:true}).click();await button('Restore defaults').click();
  assert.equal(await measure(),normal);
  await button('Done').click();pass('Readable text, contrast and motion persist, reset and fit small screens');
  await page.setViewportSize({width:390,height:844});
  await nav('Calendar');await button('Month').click();
  await page.locator('.day-cell.today').click();
  const day=page.locator('.calendar-day-modal');
  const trash=day.getByRole('button',{name:/^Delete event · Camp registration/});
  await trash.waitFor();await shot('Day pop-up');
  const box=await trash.boundingBox();assert.ok(box.width>=44&&box.height>=44);
  await trash.click();await button('Continue').click();await page.keyboard.press('Escape');
  await day.waitFor();assert.equal(deleted.length,0);
  await day.getByText(event.title,{exact:true}).first().click();
  await page.locator('.event-details').waitFor(); await shot('Event details');
  await button('Delete event').click();
  await button('Keep event').click();
  await button('Delete event').click();await button('Continue').click();await shot('Confirm deletion');
  await button('Keep event').click(); assert.equal(deleted.length,0);
  await button('Edit').click();
  await button('Delete event').click();await button('Continue').click();
  assert.equal(deleted.length,0);
  await button('Keep event').click();
  await button('Close event editor').click();
  await page.locator('.day-cell.today').click();
  await trash.click();await button('Continue').click();await button('Yes, delete event').click();
  await page.getByRole('alertdialog').waitFor({state:'detached'});
  assert.deepEqual(deleted,[event.id]);
  await page.getByText(event.title,{exact:true}).first().waitFor({state:'hidden'});
  pass('Day pop-up, details and editor use two confirmations, either cancellation preserves the event and one confirmed delete is sent');
  assert.deepEqual(errors,[]);return;
 }
 const reportsBeforeInteraction=householdUseReports;
 await page.evaluate(()=>{const realNow=performance.now.bind(performance);performance.now=()=>realNow()+16000});
 const activityReport=page.waitForResponse(response=>response.url().endsWith('/record_household_use')&&response.ok());
 await page.getByRole('button',{name:'Open Settings',exact:true}).click();
 await activityReport;
 assert.equal(householdUseReports,reportsBeforeInteraction+1,'Using the existing session records activity again');
 assert.equal(await page.getByRole('button',{name:/^Manage households/}).count(),0,'Settings has no separate household-management screen');
 assert.equal(await page.getByRole('link',{name:/^Admin Dashboard/}).count(),0);
 await page.evaluate(session=>sessionStorage.setItem('hh-test:hh-admin-console:v1',JSON.stringify(session)),session);
 await page.goto(new URL('admin.html',url).href);
 await page.getByRole('navigation',{name:'Admin Dashboard'}).getByRole('button',{name:'Manage households',exact:true}).click();
 await page.getByRole('heading',{name:'Manage households',exact:true}).waitFor();
 const recorded=page.locator('.admin-household-row').filter({hasText:'Recorded home'});
 const signedIn=page.locator('.admin-household-row').filter({hasText:'Sign-in only'});
 await recorded.getByText(/Last used:/).waitFor();
 assert.match(await recorded.locator('time').innerText(),/Nov 15, 2026.*2:28.*ET/i);
 assert.equal(await recorded.locator('time').getAttribute('datetime'),'2026-11-15T19:28:00Z');
 assert.match(await signedIn.innerText(),/Last sign-in: Jul 14, 2026.*8:03.*ET/i);
 const target=page.locator('.admin-household-row').filter({hasText:deleteHouseholdName});
 assert.match(await target.innerText(),/No use recorded yet/);
 pass('Admin list shows date and time in Eastern time, with sign-in and missing-history fallbacks');
 assert(await recorded.getByRole('button',{name:'Delete household'}).isDisabled());
 const openDelete=target.getByRole('button',{name:'Delete household'});
 const confirmation=page.getByRole('form',{name:`Delete ${deleteHouseholdName}?`});
 const confirmName=confirmation.getByLabel('Type the household name to confirm');
 const confirmDelete=confirmation.getByRole('button',{name:'Permanently delete household'});
 await openDelete.click();
 await page.waitForFunction(()=>document.activeElement?.id==='admin-household-confirm-title');
 const formBounds=await confirmation.boundingBox();
 const viewport=page.viewportSize();
 assert(formBounds&&viewport&&formBounds.y>=-1&&formBounds.y+formBounds.height<=viewport.height+1,'The confirmation is in the visible area of the mobile dashboard');
 await confirmName.fill('Other household');
 assert(await confirmDelete.isDisabled());
 assert.equal(deleteAttempts,0);
 await confirmation.getByRole('button',{name:'Cancel'}).click();
 assert.equal(await openDelete.getAttribute('aria-expanded'),'false');
 assert(await openDelete.evaluate(button=>button===document.activeElement));
 await openDelete.click();
 await confirmName.fill("The Pilot's Home");
 await confirmDelete.click();
 await confirmation.getByRole('alert').getByText('Fixture deletion failed. Try again.').waitFor();
 assert.equal(await confirmName.inputValue(),"The Pilot's Home");
 await confirmDelete.click();
 await page.getByRole('status').getByText(`Deleted ${deleteHouseholdName} and its members’ accounts.`).waitFor();
 await signedIn.waitFor();
 assert.equal(await target.count(),0);
 assert.equal(deleteAttempts,2);
 assert.match(await recorded.locator('time').innerText(),/Nov 15, 2026.*2:28.*ET/i);
 pass('Mobile household deletion stays in view, preserves confirmation safeguards, and supports retry after an error');
 await page.getByRole('link',{name:/^Open HH/}).click();
 await page.locator('.home-family-name').first().waitFor();
 const consentReturn=url+'?personal_calendar=return#'+new URLSearchParams({personal_calendar_state:personalCalendarState,personal_calendar_code:'fixture-code'});
 await page.route('https://accounts.google.com/**',route=>route.fulfill({
  contentType:'text/html',body:'<script>location.replace('+JSON.stringify(consentReturn)+')</script>'
 }));
 await page.getByRole('button',{name:'Open Settings',exact:true}).click();
 await page.getByRole('button',{name:/^Calendar /}).click();
 await page.getByRole('button',{name:'Connect Google',exact:true}).click();
 const googleConnected=page.getByRole('dialog',{name:'Calendar connected',exact:true});
 await googleConnected.getByText('Google Calendar connected for two-way sync.').waitFor();
 assert.equal(personalCompletions,1);
 assert.equal(new URL(page.url()).hash,'');
 assert.equal(new URL(page.url()).searchParams.has('personal_calendar'),false);
 await googleConnected.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Open Settings',exact:true}).click();
 await page.getByRole('button',{name:/^Calendar /}).click();
 const googleBranch=page.locator('.calendar-map-google');
 await googleBranch.getByText('Preparing sync…',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Sync Google',exact:true}).click();
 await googleBranch.getByText('Two-way sync',{exact:true}).waitFor();
 const connectionOptions=page.getByText('Google connection options',{exact:true});
 await connectionOptions.click();
 assert.equal(await page.getByRole('button',{name:'Turn off two-way sync',exact:true}).count(),0);
 await page.getByRole('button',{name:'Disconnect my Google Calendar',exact:true}).click();
 await page.getByRole('button',{name:'Cancel',exact:true}).click();
 assert(personalCalendarConnected);
 await connectionOptions.click();
 await page.getByRole('button',{name:'Disconnect my Google Calendar',exact:true}).click();
 await page.getByRole('button',{name:'Disconnect',exact:true}).click();
 await page.getByText('Google Calendar disconnected.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Connect Google',exact:true}).waitFor();
 assert.equal(personalCalendarConnected,false);
 await page.getByRole('button',{name:'Done',exact:true}).click();
 pass('A household member can connect and disconnect their own Google copy, and the OAuth receipt is removed from the URL');
 await nav('Calendar');await page.getByRole('button',{name:'Add event',exact:true}).click();assert(await page.locator('.event-tag-picker').isVisible());assert.equal(await page.locator('.event-options').count(),0);assert(await page.getByLabel('Location (optional)',{exact:true}).isVisible());assert(await page.getByLabel('Repeat',{exact:true}).isVisible());assert(await page.getByRole('switch',{name:'Show countdown'}).isVisible());pass('Compact event fields and settings are exposed without More options');
 const address=page.getByRole('combobox',{name:'Location (optional)'});
 const addressList=page.getByRole('listbox',{name:'Suggested locations'});
 const newEventTitle=page.getByLabel('Event name',{exact:true});
 await page.setViewportSize({width:320,height:568});
 await address.fill('12 Main');
 await addressList.waitFor();
 const optionsBounds=await addressList.boundingBox(),eventBounds=await page.locator('.event-modal').boundingBox();
 assert(optionsBounds.x>=eventBounds.x&&optionsBounds.x+optionsBounds.width<=eventBounds.x+eventBounds.width);
 assert(await page.getByText('Google Maps',{exact:true}).isVisible());
 await address.press('Escape');
 assert.equal(await addressList.count(),0);
 assert(await newEventTitle.isVisible(),'Escape closes the suggestions before the event editor');
 await address.fill('12 Main St');
 await addressList.waitFor();
 await address.press('ArrowDown');await address.press('Enter');
 assert.equal(await address.inputValue(),suggestedStreet);
 await address.fill('12 Main');
 await addressList.getByRole('option',{name:suggestedStreet,exact:true}).click();
 assert.equal(await address.inputValue(),suggestedStreet);
 await newEventTitle.fill('Address suggestion fixture');
 await page.locator('.event-save-bar').getByRole('button',{name:'Add event'}).click();
 await page.locator('.event-modal').waitFor({state:'detached'});
 await page.getByRole('button',{name:'Add event',exact:true}).click();
 await address.fill(venueSearch);
 const business=addressList.getByRole('option',{name:/Hops & Barley Restaurant & Lounge.*Vincent Massey/s});
 await business.getByText(venueSuggestion.address,{exact:true}).waitFor();
 const touch={pointerType:'touch',isPrimary:true,pointerId:23,button:0,screenX:160,screenY:220};
 await business.dispatchEvent('pointerdown',touch);
 await business.dispatchEvent('pointercancel',touch);
 assert.equal(await address.inputValue(),venueSearch,'A cancelled touch does not select the venue');
 // iPhone can dismiss the keyboard before the suggestion gets a click.
 await business.dispatchEvent('pointerdown',touch);
 await address.evaluate(input=>input.blur());
 await business.dispatchEvent('pointerup',touch);
 assert.equal(await address.inputValue(),venueSuggestion.name);
 await page.locator('.event-venue-preview').getByText(venueSuggestion.address,{exact:true}).waitFor();
 await newEventTitle.fill('Venue suggestion fixture');
 await page.locator('.event-save-bar').getByRole('button',{name:'Add event'}).click();
 await page.locator('.event-modal').waitFor({state:'detached'});
 await page.getByRole('button',{name:'Month',exact:true}).click();
 await page.locator('.day-cell.selected').click();
 const venueEvent=page.getByRole('button',{name:/Venue suggestion fixture/}).first();
 await venueEvent.scrollIntoViewIfNeeded();
 await venueEvent.getByText(venueSuggestion.name,{exact:false}).waitFor();
 await venueEvent.click();
 await page.getByRole('dialog',{name:'Venue suggestion fixture'}).getByText(venueSuggestion.address,{exact:true}).waitFor();
 await page.getByRole('button',{name:'Edit',exact:true}).click();
 await page.waitForFunction(expected=>document.querySelector('input[aria-label="Location (optional)"]')?.value===expected,venueSuggestion.name);
 assert.equal(savedEvents[1].location_place_id,venueSuggestion.placeId);
 assert.equal(savedEvents[1].location,venueSearch);
 await page.getByRole('button',{name:'Change location',exact:true}).click();
 await address.fill('Side entrance');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await page.locator('.event-modal').waitFor({state:'detached'});
 assert.equal(savedEvents[1].location_place_id,null);
 await page.getByRole('button',{name:'Add event',exact:true}).click();
 await address.fill('999 Limit');
 await page.getByText(/Address suggestions are paused until next month/).waitFor();
 const requestsAtCutoff=addressLookups.length;
 await address.fill('24 Manual Road, Unit 2');
 await newEventTitle.fill('Manual address fixture');
 await page.locator('.event-save-bar').getByRole('button',{name:'Add event'}).click();
 await page.locator('.event-modal').waitFor({state:'detached'});
 assert.deepEqual(savedEvents.map(event=>event.location),[suggestedStreet,'Side entrance','24 Manual Road, Unit 2']);
 assert.equal(addressLookups.length,requestsAtCutoff);
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('button',{name:'Add event',exact:true}).click();
 pass('Selecting a venue fills Location, survives reopening, and can be replaced with manual text; address entry still works at the cutoff');
 await page.getByLabel('Repeat',{exact:true}).selectOption('WEEKLY');assert(await page.getByLabel('Repeat every',{exact:true}).isVisible());await page.getByLabel('Repeat',{exact:true}).selectOption('none');assert.equal(await page.getByLabel('Repeat every',{exact:true}).count(),0);pass('Extra repeat fields appear only for repeating events');
 await page.getByLabel('No one selected',{exact:true}).check();assert(await page.getByRole('switch',{name:'30-minute alert',exact:true}).isDisabled());await page.getByLabel('Alex Morgan',{exact:true}).check();assert.equal(await page.getByLabel('No one selected',{exact:true}).isChecked(),false);assert.equal(await page.getByLabel('Event reminder',{exact:true}).isDisabled(),false);await page.getByLabel('Jamie Morgan',{exact:true}).check();assert(await page.getByLabel('Alex Morgan',{exact:true}).isChecked());assert(await page.getByLabel('Jamie Morgan',{exact:true}).isChecked());await page.getByLabel('Everyone',{exact:true}).check();assert.equal(await page.getByLabel('Alex Morgan',{exact:true}).isChecked(),false);pass('Family chips support multiple people and restore alerts after No one');
 for(const viewport of [{width:320,height:568},{width:390,height:500},{width:390,height:844},{width:768,height:1024}]){
  await page.setViewportSize(viewport);
  const clipped=await page.locator('.event-modal input,.event-modal select,.event-modal textarea').evaluateAll(els=>els.filter(el=>{const r=el.getBoundingClientRect(),b=el.closest('.event-modal').getBoundingClientRect();return r.left<b.left-1||r.right>b.right+1}).map(el=>el.getAttribute('aria-label')||el.tagName));assert.deepEqual(clipped,[]);
  for(const position of [0,99999]){await page.locator('.event-editor-body').evaluate((el,y)=>el.scrollTop=y,position);const button=await page.locator('.event-save-bar button').boundingBox(),header=await page.locator('.event-editor-header').boundingBox();assert(button.y>=header.y&&button.y+button.height<=header.y+header.height+1&&button.y>=0&&button.y+button.height<=viewport.height);}
 }
 await page.setViewportSize({width:390,height:844});await page.locator('.event-editor-body').evaluate(el=>el.scrollTop=0);await page.screenshot({path:path.join(out,'compact-event-form.png')});pass('Inputs fit 320/390/768px; header Save stays visible in a short viewport and while scrolling');
 for(const label of ['Start time','End time']){
 const choices=await page.getByLabel(label,{exact:true}).locator('option').evaluateAll(options=>options.map(o=>({value:o.value,label:o.textContent})));
 assert.equal(choices.length,96);assert(choices.every((o,i)=>Number(o.value.slice(0,2))*60+Number(o.value.slice(3))===i*15));
 assert.equal(choices[0].label,'12:00 AM');assert.equal(choices[48].label,'12:00 PM');assert.equal(choices[95].label,'11:45 PM');
 }pass('Both event time selectors offer all 96 quarter-hour choices with correct noon and midnight labels');
 await page.getByLabel('Event name').fill('Draft concert');await page.getByLabel('Start time',{exact:true}).selectOption('10:00');await page.getByLabel('End time',{exact:true}).selectOption('12:00');await page.getByLabel('Start time',{exact:true}).selectOption('11:00');assert.equal(await page.getByLabel('End time',{exact:true}).inputValue(),'13:00');pass('Start time preserves two-hour duration');
 await page.getByLabel('Starts',{exact:true}).fill('2026-12-20');assert.equal(await page.getByLabel('Ends',{exact:true}).inputValue(),'2026-12-20');await page.getByLabel('Start time',{exact:true}).selectOption('23:00');assert.equal(await page.getByLabel('End time',{exact:true}).inputValue(),'01:00');assert.equal(await page.getByLabel('Ends',{exact:true}).inputValue(),'2026-12-21');pass('Moving event across midnight advances its end date');
 await page.getByLabel('End time',{exact:true}).selectOption('00:00');await page.getByLabel('Start time',{exact:true}).selectOption('23:15');assert.equal(await page.getByLabel('End time',{exact:true}).inputValue(),'00:15');assert.equal(await page.getByLabel('Ends',{exact:true}).inputValue(),'2026-12-21');pass('Quarter-hour changes preserve duration across a midnight end');
 await page.setViewportSize({width:320,height:844});assert.equal(await page.locator('.event-modal input').evaluateAll(es=>es.some(e=>{const r=e.getBoundingClientRect(),m=e.closest('.event-modal').getBoundingClientRect();return e.getClientRects().length&&(r.right>m.right+1||r.left<m.left-1)})),false);assert.equal(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden');await page.screenshot({path:path.join(out,'event-320.png')});pass('320px event fields fit and background scrolling is locked');
 await protect(()=>page.getByRole('button',{name:'Close event editor'}).click(),page.getByLabel('Event name'),'Draft concert');pass('Event close requires discard and Keep editing retains changes');await page.setViewportSize({width:390,height:844});
 await nav('Groceries');await page.getByRole('button',{name:'Add item',exact:true}).click();await page.getByLabel('Item',{exact:true}).fill('Draft milk');await protect(()=>page.keyboard.press('Escape'),page.getByLabel('Item',{exact:true}),'Draft milk');pass('Grocery Escape protects draft');
 await page.getByRole('button',{name:'Add item',exact:true}).click();assert.equal(await page.getByLabel('Item',{exact:true}).inputValue(),'');await page.getByRole('button',{name:'Close grocery editor'}).click();pass('Discarded grocery draft does not reappear');
 await page.getByRole('button',{name:'Add item',exact:true}).click();await page.getByLabel('Item',{exact:true}).fill(' bread ');await page.getByRole('dialog').getByRole('button',{name:'Add item',exact:true}).click();await page.getByRole('alertdialog').waitFor();assert.equal(products.filter(p=>p.title.toLowerCase().trim()==='bread').length,1);await page.keyboard.press('Escape');assert.equal(await page.getByLabel('Item',{exact:true}).inputValue(),' bread ');await page.getByRole('dialog').getByRole('button',{name:'Add item',exact:true}).click();await page.getByRole('button',{name:'Discard new item',exact:true}).click();assert.equal(products.filter(p=>p.title.toLowerCase().trim()==='bread').length,1);pass('Duplicate detection ignores case/spaces; Escape returns to editing and discard makes no write');
 await page.getByRole('button',{name:'Add item',exact:true}).click();await page.getByLabel('Item',{exact:true}).fill('Bread');await page.getByRole('dialog').getByRole('button',{name:'Add item',exact:true}).click();await page.getByRole('button',{name:'Keep both',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.grocery-editor').length===0);await page.waitForFunction(()=>!document.querySelector('.portal-sync-banner'));assert.equal(products.filter(p=>p.title==='Bread').length,2);assert.notEqual(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden');assert.equal(await page.locator('#root').evaluate(el=>el.inert),false);pass('Keep both adds one duplicate and releases background scroll/focus locks');
 await nav('To Do');await page.getByRole('button',{name:'Add to do',exact:true}).first().click();await page.getByLabel('To do or reminder').fill('Draft dentist');await protect(()=>page.locator('.modal-backdrop').click({position:{x:2,y:2}}),page.getByLabel('To do or reminder'),'Draft dentist');pass('To-do backdrop protects draft');
  await page.getByRole('button',{name:'Add to do',exact:true}).first().click();await page.getByLabel('To do or reminder').fill('Checkbox sizing test');await page.getByRole('button',{name:'Add to list',exact:true}).click();
  const reminderCheck=page.getByRole('button',{name:'Complete Checkbox sizing test'});await reminderCheck.waitFor();
  const metrics=await reminderCheck.evaluate(el=>{const box=el.getBoundingClientRect(),square=getComputedStyle(el,'::before');return {width:box.width,height:box.height,squareWidth:parseFloat(square.width),squareHeight:parseFloat(square.height)}});
  assert(metrics.width>=44&&metrics.height>=44&&metrics.squareWidth===20&&metrics.squareHeight===20);pass('Reminder checkboxes retain square visuals and full-size tap targets');
 await nav('More');
 await page.getByRole('button',{name:/Send Feedback/}).click();
 const feedbackDialog=page.getByRole('dialog',{name:'Send Feedback',exact:true});
 assert.equal((await feedbackDialog.innerText()).includes(user.email),false);
 assert.match(await feedbackDialog.locator('#feedback-privacy').innerText(),/may use your account email to reply/);
 await page.getByLabel('Your comment').fill('Unsent feedback draft');await protect(()=>page.getByRole('button',{name:'Done',exact:true}).first().click(),page.getByLabel('Your comment'),'Unsent feedback draft');pass('Feedback Done protects draft without sending email');
 await nav('Groceries');await page.getByRole('button',{name:'Filters',exact:true}).click();assert.notEqual(await page.evaluate(()=>document.activeElement.tagName),'SELECT');await page.getByLabel('Filter groceries by store').selectOption('none');await page.getByRole('button',{name:'Close filters'}).click();await page.locator('.active-grocery-filter').waitFor();await page.locator('.active-grocery-filter button').click();assert.equal(await page.locator('.active-grocery-filter').count(),0);pass('Active store filter stays visible and can be cleared');
 const sizes=await page.locator('.grocery-row>.checkbox,.grocery-row>.delete,.grocery-row>.grocery-edit').evaluateAll(es=>es.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));assert(sizes.length>=9&&sizes.every(x=>x.w>=44&&x.h>=44));pass('Grocery row controls have 44px tap targets');
 await page.getByRole('button',{name:'Search HH',exact:true}).click();await page.getByRole('searchbox',{name:'Search all HH'}).fill('camp');await page.waitForFunction(()=>document.querySelector('.portal-search-results')?.getAttribute('aria-busy')==='false');await page.locator('.portal-search-group summary').first().click();await page.getByRole('searchbox',{name:'Search all HH'}).fill('camp ');await page.waitForFunction(()=>document.querySelector('.portal-search-results')?.getAttribute('aria-busy')==='false');assert.equal(await page.locator('.portal-search-group[open]').count(),1);await page.getByRole('button',{name:'Close portal search'}).click();pass('Search section stays expanded as query changes');
 await page.getByRole('button',{name:'Open Settings'}).click();await page.getByRole('button',{name:/^Your profile Your calendar colour$/}).click();await page.getByRole('button',{name:'Edit name',exact:true}).click();await page.getByLabel('Your display name').fill('Alex Taylor');await page.getByRole('button',{name:'Back to Settings'}).click();await page.getByRole('button',{name:'Keep editing',exact:true}).click();assert.equal(await page.getByLabel('Your display name').inputValue(),'Alex Taylor');await page.getByRole('button',{name:'Save name',exact:true}).click();await page.getByText('Your name is saved.',{exact:true}).waitFor();assert.equal(member.display_name,'Alex Taylor');await page.getByRole('button',{name:'Done',exact:true}).first().click();await nav('Home');await page.locator('.home-family-name').filter({hasText:'Alex Taylor'}).waitFor();pass('Own-name edit saves, refreshes Home and protects unfinished changes');
 await nav('Groceries');await page.evaluate(()=>{localStorage.setItem('fixture-offline','1');window.dispatchEvent(new Event('offline'))});await page.locator('.portal-offline-banner').waitFor();const beforeOffline=writes;await page.getByRole('button',{name:'Add item',exact:true}).click();await page.getByLabel('Item',{exact:true}).fill('Offline oats');await page.getByRole('dialog').getByRole('button',{name:'Add item',exact:true}).click();await page.getByRole('button',{name:'Edit grocery Offline oats',exact:true}).waitFor();await page.getByRole('button',{name:'Add item',exact:true}).click();await page.getByLabel('Item',{exact:true}).fill('Offline oats');await page.getByRole('dialog').getByRole('button',{name:'Add item',exact:true}).click();await page.getByRole('alertdialog').waitFor();await page.screenshot({path:path.join(out,'offline-duplicate.png')});await page.getByRole('button',{name:'Discard new item',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Edit grocery Offline oats',exact:true}).count(),1);assert.equal(writes,beforeOffline);pass('Offline duplicates include queued additions; discarding makes no server write');await page.getByRole('button',{name:'Edit grocery Milk',exact:true}).click();await page.getByLabel('Item',{exact:true}).fill('Milk offline');await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByRole('button',{name:'Edit grocery Milk offline',exact:true}).waitFor();pass('Offline edit is saved locally');
 failWrites=true;await page.evaluate(()=>{localStorage.removeItem('fixture-offline');window.dispatchEvent(new Event('online'))});await page.getByRole('button',{name:'Retry sync',exact:true}).waitFor();assert.match(await page.locator('.portal-sync-banner').innerText(),/saved on this device/);await page.screenshot({path:path.join(out,'retry-sync.png')});pass('Failed online sync shows local-save status and Retry');
 failWrites=false;const syncedEdit=page.waitForResponse(response=>response.ok()&&response.url().includes('household_items')&&response.request().method()==='PATCH'&&response.request().postDataJSON()?.title==='Milk offline');await page.getByRole('button',{name:'Retry sync',exact:true}).click();await syncedEdit;await page.getByRole('button',{name:'Review changes',exact:true}).waitFor();assert.equal(products[0].title,'Milk offline');pass('Retry shares the queued edit while an uncertain new addition is held for review');await page.getByRole('button',{name:'Review changes',exact:true}).click();await page.getByRole('button',{name:'Add as new item',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.portal-sync-banner'));assert.equal(products.filter(p=>p.title==='Offline oats').length,1);pass('Review changes can safely confirm the new addition and clear the banner');
 assert.deepEqual(errors,[]);pass('No runtime exceptions');console.log('Focused polish checks complete: '+checks.length);
})().catch(async e=>{console.error(e);if(page){fs.writeFileSync(path.resolve(process.env.HH_POLISH_OUTPUT||'artifacts/polish','focused-failure.txt'),await page.locator('body').innerText().catch(()=>''));await page.screenshot({path:path.resolve(process.env.HH_POLISH_OUTPUT||'artifacts/polish','focused-failure.png')}).catch(()=>{})}process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)server.close()});

