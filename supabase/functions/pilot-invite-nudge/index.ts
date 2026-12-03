import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {handleNudge} from './nudge.ts';

const backend=Deno.env.get('SUPABASE_URL')!;
const isTest=backend==='https://ybizqfghnplcxlmlhvyn.supabase.co';
const isLive=backend==='https://njpdqiwrwgoothkstoql.supabase.co';
const origin=isTest?'https://test.hhfamily.ca':'https://app.hhfamily.ca';
const resendKey=isLive?Deno.env.get('HH_LIVE_RESEND_API_KEY')?.trim():undefined;
const admin=createClient(backend,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});

Deno.serve(request=>handleNudge(request,{
 origin,isTest,enabled:isTest||Boolean(resendKey),
 async actor(bearer){
  const {data,error}=await admin.auth.getClaims(bearer);
  if(error||!data?.claims.sub)return null;
  return {actor:data.claims.sub,assurance:typeof data.claims.aal==='string'?data.claims.aal:null};
 },
 async rpc(action,actor,invite_id,claim){
  const {data,error}=await admin.rpc('hh_pilot_nudge_service',{action,...actor,invite_id,claim:claim??null});
  if(error)throw Error('Invitation data unavailable');
  return data;
 },
 async send(email,message,claim){
  const response=await fetch('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
   headers:{Authorization:`Bearer ${resendKey}`,'Content-Type':'application/json','Idempotency-Key':`hh-pilot-nudge/${claim}`},
   body:JSON.stringify({from:'HH Family <notifications@hhfamily.ca>',to:[email],...message}),
  });
  if(!response.ok)throw Error('Could not submit reminder email');
 },
}));
