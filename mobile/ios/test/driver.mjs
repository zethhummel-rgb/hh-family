// Injected only into a temporary simulator copy or a Playwright context, never into www.
export function fixtureClient({origin,client,simulator}) {
  const localFetch = window.fetch.bind(window);
  const post = msg => localFetch(origin+'/fixture', {
    method:'POST', headers:{'content-type':'text/plain'}, body:JSON.stringify({...msg,client})
  });
  const send = signal => post({signal}).then(r=>r.json());
  window.fetch = async (input,init) => {
    const req = new Request(input,init);
    const u = new URL(req.url);
    if (u.origin===location.origin) return localFetch(req);
    if (u.origin!=='https://njpdqiwrwgoothkstoql.supabase.co') throw Error('Unexpected remote origin');
    const raw = await req.text();
    return post({endpoint:u.pathname+u.search,method:req.method,body:raw?JSON.parse(raw):null,
      single:req.headers.get('accept')?.includes('vnd.pgrst.object')});
  };
  // Nothing external can be opened from the synthetic session.
  window.WebSocket = class extends EventTarget {
    static CLOSED = 3;
    readyState = 3;
    close() {}
    send() {}
  };
  if (client!=='phone') return;
  const delay = ms=>new Promise(done=>setTimeout(done,ms));
  async function waitFor(label,predicate) {
    for (let i=0;i<180;i++) {
      const result=await predicate();
      if (result) return result;
      await delay(100);
    }
    throw Error('Timed out on '+label);
  }
  async function run() {
    if (simulator && !window.Capacitor?.isNativePlatform()) throw Error('Missing Capacitor native bridge');
    if (simulator && (location.protocol!=='hhfamily:' || location.hostname!=='localhost')) throw Error('Unexpected iOS address');
    await send('phone-start');
    const form = await waitFor('login',()=>document.querySelector('.auth-card form'));
    if (document.querySelector('.test-environment-banner')) throw Error('Staging build on the live target');
    for (const [type,value] of [['email','alex@example.invalid'],['password','synthetic-only']]) {
      const field = form.querySelector('input[type='+type+']');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,value);
      field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    await delay(100);
    form.requestSubmit();
    const calendar = await waitFor('calendar',()=>[...document.querySelectorAll('.mobile-nav button')]
      .find(b=>b.textContent.startsWith('Calendar') && b.getClientRects().length));
    calendar.click();
    await waitFor('shared calendar event',()=>document.querySelector('.native-calendar')?.textContent.includes('Skating at the rink'));
    await send('phone-calendar');
    await waitFor('calendar screen',async()=> (await send('ready?')).calendarSeen);
    const groceries = await waitFor('navigation',()=>[...document.querySelectorAll('.mobile-nav button')]
      .find(b=>b.textContent.startsWith('Groceries') && b.getClientRects().length));
    groceries.click();
    const milk = await waitFor('milk',()=>document.querySelector('button[aria-label="Complete Milk"]:enabled'));
    if (document.documentElement.scrollWidth>window.innerWidth+1) throw Error('Grocery page overflow');
    await send('phone-ready');
    await waitFor('start',async()=> (await send('ready?')).start);
    milk.click();
    await waitFor('checked',()=>document.querySelector('.picked [aria-label="Uncheck Milk"]'));
    document.querySelector('details.picked').open=true;
    await send('phone-checked');
    await waitFor('browser update',async()=> (await send('status')).version===3);
    window.dispatchEvent(new Event('focus'));
    await waitFor('synced',()=>document.querySelector('button[aria-label="Complete Milk"]'));
    if (document.querySelector('.portal-sync-banner[role=alert]')) throw Error('The phone reported a sync or storage failure');
    await send('phone-synced');
  }
  window.addEventListener('load',()=>run().catch(err=>send('error:'+err.message)),{once:true});
}
