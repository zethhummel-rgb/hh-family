type Actor={actor:string;assurance:string|null};
type Mail={subject:string;text:string;html:string};
type RecordResult={status:string;claim?:string;token?:string;email?:string;expiresAt?:string};
type Dependencies={
 origin:string;isTest:boolean;enabled:boolean;
 actor:(bearer:string)=>Promise<Actor|null>;
 rpc:(action:string,actor:Actor,inviteId:string,claim?:string)=>Promise<RecordResult>;
 send:(email:string,message:Mail,claim:string)=>Promise<void>;
};

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function nudgeMessage(url:string,expiresAt:string):Mail {
 const subject='Your HH Family invitation is still open';
 const intro='Just a quick reminder that your HH Family invitation is ready. Tap below whenever you’re ready to set up your household.';
 const expires=new Date(expiresAt).toLocaleString('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Toronto'});
 const expiry=`This link expires ${expires} Eastern time.`;
 return {subject,
  text:`${intro}\n\nFinish setting up HH\n${url}\n\n${expiry}\n\nHH Family`,
  html:`<!doctype html><html lang="en"><body style="background:#f6f3ec;color:#243d33;font-family:Arial,sans-serif;padding:20px"><div style="max-width:490px;margin:auto;background:#fffdf8;border:1px solid #d9ddd4;border-radius:16px;padding:24px"><h1 style="font:26px Georgia,serif">${subject}</h1><p>${intro}</p><p style="margin:24px 0"><a style="display:inline-block;padding:12px 18px;border-radius:10px;background:#315746;color:#fff;text-decoration:none" href="${url}">Finish setting up HH</a></p><p style="font-size:13px">${expiry}</p><p>HH Family</p></div></body></html>`,
 };
}

export async function handleNudge(request:Request,deps:Dependencies){
 const requestOrigin=request.headers.get('origin');
 const allowed=requestOrigin===deps.origin||requestOrigin==='https://zethhummel-rgb.github.io';
 const headers={'Cache-Control':'no-store','Vary':'Origin',...(allowed&&requestOrigin?{'Access-Control-Allow-Origin':requestOrigin}:{}),
  'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(value:unknown,status=200)=>Response.json(value,{status,headers});
 if(!allowed)return reply({error:'Invalid request origin.'},403);
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='POST')return reply({error:'Method not allowed.'},405);
 try{
  const bearer=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  const actor=bearer?await deps.actor(bearer):null;
  if(!actor)return reply({error:'Sign in to Admin again.'},401);
  const body=await request.text();
  if(body.length>256)return reply({error:'Choose a valid invitation.'},400);
  let id:unknown;
  try{id=JSON.parse(body)?.id}catch{return reply({error:'Choose a valid invitation.'},400)}
  if(typeof id!=='string'||!uuid.test(id))return reply({error:'Choose a valid invitation.'},400);
  if(!deps.enabled)return reply({error:'Reminder email is unavailable right now.'},503);
  const record=await deps.rpc('claim',actor,id);
  if(record.status==='forbidden')return reply({error:'Verify your Admin access and try again.'},403);
  if(record.status==='cooldown')return reply({error:'A nudge was just attempted. Please wait a minute.'},429);
  if(record.status!=='claimed'||!record.claim||!record.token||!record.email||!record.expiresAt){
   return reply({error:'This invitation is no longer pending. Refresh the list.'},409);
  }
  const link=new URL('/',deps.origin);
  link.searchParams.set('pilot',record.token);
  if(!deps.isTest){
   try{await deps.send(record.email,nudgeMessage(link.href,record.expiresAt),record.claim)}catch{
    await deps.rpc('failed',actor,id,record.claim);
    return reply({error:'Email delivery could not be confirmed. The original link is still active.'},502);
   }
  }
  const saved=await deps.rpc('sent',actor,id,record.claim).catch(()=>deps.rpc('sent',actor,id,record.claim));
  if(saved.status!=='nudged')return reply({error:'HH could not confirm the new signup link. Refresh the invitation list.'},409);
  return reply(deps.isTest?{preview:true,token:record.token}:{sent:true});
 }catch{
  return reply({error:'HH could not confirm the nudge. Refresh before trying again.'},503);
 }
}
