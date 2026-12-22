import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {randomUUID} from 'node:crypto';

// In-memory test double for the two clients. It cannot accept a real account or forward requests.
export async function startFixture() {
  const home = randomUUID(), id = randomUUID();
  const user = {id, email:'alex@example.invalid', aud:'authenticated', role:'authenticated',
    user_metadata:{}, app_metadata:{provider:'email'}, email_confirmed_at:'2026-01-01'};
  const exp = Math.floor(Date.now()/1000)+600;
  const b64 = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const session = {user, refresh_token:'fixture', token_type:'bearer', expires_in:600, expires_at:exp,
    access_token:[b64({alg:'HS256',typ:'JWT'}),b64({exp,sub:id,aud:'authenticated',role:'authenticated',session_id:home}),'fixture'].join('.')};
  const item = {id:randomUUID(),household_id:home,title:'Milk',kind:'grocery',category:'Dairy & eggs',
    done:false,person:'Everyone',reminder_version:1,version:1,created_at:new Date().toISOString()};
  const date = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto'});
  const today = date.format(new Date());
  const tomorrow = new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10);
  const rows = {
    household_events:[{id:randomUUID(),household_id:home,title:'Skating at the rink',
      description:'',location:'',person:'Everyone',all_day:true,start_date:today,end_date:tomorrow,
      starts_at:today+'T05:00:00Z',ends_at:tomorrow+'T05:00:00Z',version:1}],
    households:[{id:home,name:'Maple House',calendar_id:'',owner_id:id}],
    household_members:[{user_id:id,display_name:'Alex Morgan',role:'member',household_id:home}],
    household_items:[item]
  };
  const signals = new Set(), changes = [], errors = [];
  const types = {'.html':'text/html', '.css':'text/css', '.js':'application/javascript',
    '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json'};
  const server = createServer(async (req,res) => {
    function json(data,status=200) {
      res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify(data));
    }
    try {
      const url = new URL(req.url,'http://127.0.0.1');
      const path = url.pathname;
      if (path.startsWith('/web/') || path.startsWith('/phone/')) {
        const root = resolve(path.startsWith('/web/') ? '../../dist' : 'www');
        const target = resolve(root,path.slice(path.indexOf('/',1)+1)||'index.html');
        if (!target.startsWith(root+sep) || !types[extname(target)]) return json({},404);
        const content = await readFile(target);
        res.writeHead(200,{'content-type':types[extname(target)],'cache-control':'no-store'});
        return res.end(content);
      }
      // Only the runner's disposable simulator and local browser access these synthetic data.
      res.setHeader('Access-Control-Allow-Origin','*');
      res.setHeader('Access-Control-Allow-Headers','content-type');
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      if (req.method==='OPTIONS') return res.writeHead(204).end();
      if (req.method!=='POST' || path!=='/fixture') return json({},404);
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const {client,signal,method,endpoint,body,single} = JSON.parse(raw);
      if (client==='phone' && process.env.HH_SIMULATOR_ID && req.headers.origin!=='hhfamily://localhost') {
        errors.push('Unexpected iPhone request origin: '+req.headers.origin);
        return json({},400);
      }
      if (signal) {
        if (signal.startsWith('error:')) errors.push(signal);
        else signals.add(signal);
        return json({start:signals.has('start'),calendarSeen:signals.has('calendar-seen'),version:item.reminder_version});
      }
      const u = new URL(endpoint,'http://fixture.invalid'), table=u.pathname.split('/').pop();
      if (u.pathname==='/auth/v1/token') {
        if (body?.email!==user.email || u.searchParams.get('grant_type')!=='password') return json({},400);
        signals.add(client+'-login');
        return json(session);
      }
      if (u.pathname.startsWith('/auth/')) return json(user);
      if (u.pathname.includes('/functions/')) return json({configured:false,connected:false,nativeReady:true,enabled:false});
      if (u.pathname.includes('/rpc/')) return json(table==='household_transition_active'?false:
        table==='household_calendar_source'?'hh':table==='pilot_status'?{is_host:false}:{});
      if (table==='household_items' && method==='PATCH') {
        const matches = Object.entries({id:item.id, household_id:home, kind:'grocery', reminder_version:item.reminder_version})
          .every(([key,value])=>u.searchParams.get(key)==='eq.'+value);
        if (!matches || typeof body?.done!=='boolean') return json([],409);
        item.done=body.done;
        item.reminder_version++;
        changes.push([client,item.done]);
      }
      const data = rows[table] || [];
      return json(single ? data[0] || null : data);
    } catch (error) {
      errors.push(error.message);
      if (!res.headersSent) json({},500);
    }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  const origin='http://127.0.0.1:'+server.address().port;
  return {origin, signals, changes, errors, close:()=>{server.close(); server.closeAllConnections()}};
}
