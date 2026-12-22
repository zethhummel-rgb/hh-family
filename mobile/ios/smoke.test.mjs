import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cp, mkdir, readFile, writeFile, stat} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {webkit,chromium} from 'playwright';
import {startFixture} from './test/fixture.mjs';
import {fixtureClient} from './test/driver.mjs';

const simulator = process.env.HH_SIMULATOR_ID;
const simctl = (...args) => execFileSync('xcrun',['simctl',...args],{stdio:'inherit',timeout:45000});
const results = 'results';

test('iPhone assets are local, have the live branding and omit the admin and PWA entry points',async()=>{
  const html=await readFile('www/index.html','utf8');
  assert.match(html,/<title>HH Family<\/title>/);
  assert.match(html,/noindex/);
  assert.doesNotMatch(html,/manifest\.webmanifest|src="https?:/);
  for(const file of ['admin.html','sw.js','test/driver.mjs']) await assert.rejects(stat('www/'+file),{code:'ENOENT'});
});

test('phone checks milk off, browser sees it and puts it back, phone sees the reversal', {timeout:150000}, async t=>{
  const server=await startFixture();
  t.after(server.close);
  await mkdir(results,{recursive:true});
  const browser=await (simulator ? chromium : webkit).launch({headless:true});
  t.after(()=>browser.close());
  const opts={origin:server.origin,client:'phone',simulator:!!simulator};
  async function pageFor(path,width) {
    const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
    await context.route('**/*',route=>new URL(route.request().url()).origin===server.origin ?
      route.continue() : route.abort('blockedbyclient'));
    const page=await context.newPage();
    page.on('pageerror',e=>server.errors.push(e.message));
    page.setDefaultTimeout(15000);
    await page.addInitScript(fixtureClient,{...opts,client:path});
    await page.goto(server.origin+'/'+path+'/');
    return page;
  }
  async function signal(name) {
    for(let i=0;i<250;i++){
      assert.deepEqual(server.errors,[]);
      if(server.signals.has(name))return;
      await delay(100);
    }
    assert.fail('No '+name+' after '+[...server.signals].join(', '));
  }
  const desk=await pageFor('web',1200);
  assert.equal(await desk.locator('.test-environment-banner').count(),0);
  await desk.locator('input[type=email]').fill('alex@example.invalid');
  await desk.locator('input[type=password]').fill('synthetic-only');
  await desk.getByRole('button',{name:'Sign in',exact:true}).click();
  await desk.locator('.sidebar').getByRole('button',{name:/^Groceries/}).click();
  await desk.getByRole('button',{name:'Complete Milk'}).waitFor();
  await signal('web-login');

  let phone;
  if(simulator){
    // Only instrument a disposable COPY on the runner. The clean app and source bundle stay intact.
    const temp='DerivedData/Fixture.app';
    await cp('DerivedData/Build/Products/Debug-iphonesimulator/App.app',temp,{recursive:true,force:false,errorOnExist:true});
    const index=temp+'/public/index.html';
    const inject='<script>('+fixtureClient.toString()+')('+JSON.stringify(opts)+')</script>';
    await writeFile(index,(await readFile(index,'utf8')).replace('<head>','<head>'+inject));
    simctl('uninstall',simulator,'ca.hhfamily.app');
    simctl('install',simulator,temp);
    simctl('launch',simulator,'ca.hhfamily.app');
  }else{
    phone=await pageFor('phone',390);
  }
  const shot=async name=>{
    const path=results+'/'+name+'.png';
    await delay(480);
    if(simulator)simctl('io',simulator,'screenshot',path);
    else await phone.screenshot({path});
  };
  try {
    await signal('phone-calendar');
    await shot('calendar');
    server.signals.add('calendar-seen');
    await signal('phone-ready');
    await signal('phone-login');
    await shot('groceries');
    server.signals.add('start');
    await signal('phone-checked');
    await shot('picked-up');
    await desk.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await desk.locator('details.picked summary').click();
    const undo=desk.getByRole('button',{name:'Uncheck Milk'});
    await undo.waitFor();
    await desk.screenshot({path:results+'/browser.png'});
    await undo.click();
    await desk.getByRole('button',{name:'Complete Milk'}).waitFor();
    await signal('phone-synced');
    await shot('back-on-list');
    assert.equal(await desk.locator('.portal-sync-banner[role=alert]').count(),0);
    assert.deepEqual(server.changes,[['phone',true],['web',false]]);
    assert.deepEqual(server.errors,[]);
    console.log('Two independent form sign-ins and both grocery changes verified using only synthetic data.');
  } catch(e) {
    await shot('diagnostic');
    console.error('Steps reached', [...server.signals], server.errors);
    throw e;
  }
});

test('a stored shopping list queues a pick while offline and sends it once on reconnect', {skip:!!simulator,timeout:45000}, async t=>{
  const server=await startFixture();
  t.after(server.close);
  const browser=await webkit.launch({headless:true});
  t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:375,height:812}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===server.origin ?
    route.continue() : route.abort('blockedbyclient'));
  const phone=await context.newPage();
  phone.setDefaultTimeout(9000);
  await phone.addInitScript(fixtureClient,{origin:server.origin,client:'offline'});
  await phone.goto(server.origin+'/phone/');
  await phone.locator('input[type=email]').fill('alex@example.invalid');
  await phone.locator('input[type=password]').fill('synthetic-only');
  await phone.getByRole('button',{name:'Sign in',exact:true}).click();
  await phone.locator('.mobile-nav').getByRole('button',{name:/^Groceries/}).click();
  await phone.getByRole('button',{name:'Complete Milk'}).waitFor();
  await phone.waitForFunction(()=>Object.keys(localStorage).some(k=>k.includes('shopping:v2:') && localStorage[k].includes('Milk')));
  await context.setOffline(true);
  await phone.locator('.portal-offline-banner').waitFor();
  await phone.getByRole('button',{name:'Complete Milk'}).click();
  await phone.locator('details.picked summary').waitFor();
  assert.deepEqual(server.changes,[]);
  await context.setOffline(false);
  await phone.locator('.portal-offline-banner').waitFor({state:'detached'});
  await phone.locator('.portal-sync-banner').waitFor({state:'detached'});
  await phone.reload();
  await phone.locator('details.picked summary').waitFor();
  assert.deepEqual(server.changes,[['offline',true]]);
  assert.deepEqual(server.errors,[]);
});
