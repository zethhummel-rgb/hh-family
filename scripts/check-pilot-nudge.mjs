import assert from 'node:assert/strict';
import {handleNudge} from '../supabase/functions/pilot-invite-nudge/nudge.ts';

const id='04444444-4444-4444-8444-444444444444';
const token='a'.repeat(64);
const claim='04444444-4444-4444-8444-444444444445';
const request=(origin='https://app.hhfamily.ca',bearer=true)=>new Request('https://backend.invalid/nudge',{
 method:'POST',headers:{origin,...(bearer?{authorization:'Bearer fixture'}:{})},body:JSON.stringify({id}),
});
const actions=[];
const deps={origin:'https://app.hhfamily.ca',isTest:false,enabled:true,
 actor:async bearer=>bearer==='fixture'?{actor:'verified-admin',assurance:'aal2'}:null,
 rpc:async(action,actor,inviteId,key)=>{
  assert.equal(actor.assurance,'aal2');assert.equal(inviteId,id);actions.push(action);
  if(action==='claim')return {status:'claimed',claim,token,email:'pilot@example.invalid',expiresAt:'2026-12-20T17:00:00Z'};
  assert.equal(key,claim);
  return {status:action==='sent'?'nudged':'cleared'};
 },
 send:async(email,mail,key)=>{
  actions.push('email');assert.equal(email,'pilot@example.invalid');assert.equal(key,claim);
  assert.match(mail.html,/Finish setting up HH/);
  assert.ok(mail.text.includes(`https://app.hhfamily.ca/?pilot=${token}`));
 },
};
assert.equal((await handleNudge(request('https://wrong.invalid'),deps)).status,403);
assert.equal((await handleNudge(request(deps.origin,false),deps)).status,401);
assert.deepEqual(actions,[]);
assert.deepEqual(await (await handleNudge(request(),deps)).json(),{sent:true});
assert.deepEqual(actions.splice(0),['claim','email','sent']);
assert.equal((await handleNudge(request(),{...deps,send:async()=>{throw Error('fixture failure')}})).status,502);
assert.deepEqual(actions.splice(0),['claim','failed']);
const test={...deps,origin:'https://test.hhfamily.ca',isTest:true,send:()=>assert.fail('TEST preview made a real send')};
assert.deepEqual(await (await handleNudge(request(test.origin),test)).json(),{preview:true,token});
assert.deepEqual(actions,['claim','sent']);
console.log('Pilot nudge passed: authenticated origin, live email and fresh URL, failure recovery, and isolated TEST preview.');
