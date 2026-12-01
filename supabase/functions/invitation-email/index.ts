import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {invitationMessage,validMailAddress,type InviteKind} from './message.ts';
import {sendGmail} from './smtp.ts';
const backend=Deno.env.get('SUPABASE_URL')!;
const isTestProject=backend==='https://ybizqfghnplcxlmlhvyn.supabase.co';
const productionProject=backend==='https://njpdqiwrwgoothkstoql.supabase.co';
const APP=isTestProject?'https://zethhummel-rgb.github.io/hummel-home/':Deno.env.get('APP_URL')||'https://zethhummel-rgb.github.io/hh-family/';
const appAddress=isTestProject?'https://test.hhfamily.ca':productionProject?'https://app.hhfamily.ca':'';
export const invitationApp=appAddress?appAddress+'/':APP;
const ORIGIN=new URL(APP).origin,FROM=Deno.env.get('HH_EMAIL_FROM')||'hummelhomeapp@gmail.com';
const PASSWORD=(Deno.env.get('HH_EMAIL_APP_PASSWORD')||'').replaceAll(' ','');
const resendKey=productionProject ? Deno.env.get('HH_LIVE_RESEND_API_KEY')?.trim() : undefined;
const admin=createClient(backend,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const safeErrors=new Set(['Sign in with a confirmed account to send invitations','Choose a valid invitation','This invitation is unavailable, expired, or not yours to send','Invitation email limit reached. Share the link or try again later','This address has received several invitations. Share the link or try again later','Email sending is busy. Share the link or try again later']);
async function service(action:string,payload:Record<string,unknown>){const r=await admin.rpc('invitation_mail_service',{action,payload});if(r.error)throw Error(safeErrors.has(r.error.message)?r.error.message:'Invitation email storage is unavailable. Share the link or try again later.');return r.data}
Deno.serve(async(req:Request)=>{
 const requestOrigin=req.headers.get('origin');
 const fromAppAddress=Boolean(appAddress&&requestOrigin===appAddress);
 const allowed=requestOrigin===ORIGIN||fromAppAddress||(productionProject&&requestOrigin==='https://zethhummel-rgb.github.io');
 const cors={...(allowed&&requestOrigin?{'Access-Control-Allow-Origin':requestOrigin}:{}),'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
 const json=(value:unknown,status=200)=>Response.json(value,{status,headers:cors});
 if(!allowed)return json({error:'Invalid request origin'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 let deliveryActor:{actorId:string;siteAdmin?:true}|null=null,claimId='';
 try{
  const bearer=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!bearer)return json({error:'Sign in again to send an invitation.'},401);
  const user=await admin.auth.getUser(bearer);if(user.error||!user.data.user)return json({error:'Sign in again to send an invitation.'},401);
  const actorId=user.data.user.id;
  const raw=await req.text();if(raw.length>2048)return json({error:'Choose a valid invitation'},400);
  let body;try{body=JSON.parse(raw)}catch{return json({error:'Choose a valid invitation'},400)}
  const configured=Boolean(resendKey)||(!isTestProject&&validMailAddress(FROM)&&PASSWORD.length===16);
  if(body?.action==='status')return json({configured});
  if(body?.action!=='send'||!['family','pilot'].includes(body.kind)||typeof body.token!=='string'||!/^[a-f0-9]{64}$/.test(body.token))return json({error:'Choose a valid invitation'},400);
  deliveryActor={actorId};
  if(body.siteAdmin===true){
   if(body.kind!=='pilot')return json({error:'Choose a valid invitation'},400);
   const {data,error}=await admin.auth.getClaims(bearer);
   if(error||!data||data.claims.sub!==actorId||data.claims.aal!=='aal2'){
    return json({error:'Complete two-step verification to send a pilot invitation.'},403);
   }
   deliveryActor.siteAdmin=true;
  }
  if(isTestProject)return json({error:'Email sending is disabled in the test app. Invitation creation and links can still be tested.',setupRequired:true},409);
  if(!configured)return json({error:'Automatic email delivery isn’t available yet. Your invitation link is ready to copy and share.',setupRequired:true},503);
  const record=await service('claim',{...deliveryActor,kind:body.kind,token:body.token});
  if(record.status==='sent')return json({sent:true,alreadySent:true});
  if(record.status==='sending')return json({error:'This invitation is already being sent. Please wait before trying again.'},409);
  if(record.status==='cooldown')return json({error:'Wait one minute before retrying this invitation, or copy the link.'},429);
  if(record.status!=='claimed'||typeof record.claimId!=='string')throw Error('Invitation email storage is unavailable. Share the link or try again later.');
  claimId=record.claimId;
  const message=invitationMessage({kind:body.kind as InviteKind,token:body.token,email:record.email,deliveryId:record.deliveryId,senderName:record.senderName,householdName:record.householdName,expiresAt:record.expiresAt},invitationApp);
  if(resendKey){
   const response=await fetch('https://api.resend.com/emails',{
    method:'POST',redirect:'error',signal:AbortSignal.timeout(12_000),
    headers:{
     Authorization:`Bearer ${resendKey}`,
     'Content-Type':'application/json',
     'Idempotency-Key':`hh-live-invite/${record.deliveryId}`,
    },
    body:JSON.stringify({from:'HH Family <notifications@hhfamily.ca>',to:[record.email],...message}),
   });
   if(!response.ok)throw Error('Resend did not accept the invitation.');
  }else{
   await sendGmail({from:FROM,to:record.email,password:PASSWORD,deliveryId:record.deliveryId,...message});
  }
  try{await service('finish',{...deliveryActor,claimId,status:'sent'})}catch{/* The provider accepted the email. Avoid an automatic resend. */}
  return json({sent:true});
 }catch(error){
  if(claimId&&deliveryActor)try{await service('finish',{...deliveryActor,claimId,status:'failed'})}catch{}
  const message=error instanceof Error&&safeErrors.has(error.message)?error.message:'Email delivery could not be confirmed. Your invitation link is ready to copy; wait a minute before retrying.';
  return json({error:message},400);
 }
});
