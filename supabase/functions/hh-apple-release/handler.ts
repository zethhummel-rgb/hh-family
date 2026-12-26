// The application, host and API operations are fixed here. The browser never gets a signing key.
const live = 'https://njpdqiwrwgoothkstoql.supabase.co';
const allowed = new Set(['https://app.hhfamily.ca','https://zethhummel-rgb.github.io']);
const endpoint = 'https://api.appstoreconnect.apple.com/v1/';
const app = '6851118099';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Settings = {
  project: string; operator: string; enabled:boolean;
  authenticate: (jwt:string)=>Promise<string|null>;
  access: ()=>Promise<{canPublish:boolean; token:(scope:string)=>Promise<string>}>;
  send: typeof fetch;
  worker:(op:'save'|'sync'|'claim'|'accept'|'decline'|'poll', payload:Record<string,unknown>)=>Promise<any>;
};
type Resource = {id:string;type:string;attributes:Record<string,string>;relationships?:{build?:{data?:{type:string;id:string}|null}}};

export function appleReleaseHandler(cfg: Settings) {
  return async function handle(request:Request) {
    const origin=request.headers.get('origin') || '';
    // The database sends a short-lived, one-use ticket for a status check only.
    const poll=!origin && request.method==='POST' && !request.headers.has('authorization');
    if ((!poll && !allowed.has(origin)) || cfg.project!==live) return new Response(null,{status:403});
    const headers = {'Access-Control-Allow-Origin':origin, 'Vary':'Origin', 'Cache-Control':'no-store',
      'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods':'POST, OPTIONS'};
    const fail=(status:number)=>Response.json({error:'Release unavailable'},{status,headers});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method!=='POST')return fail(405);
    if(!cfg.enabled||!uuid.test(cfg.operator))return fail(503);
    if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(415);
    const jwt=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if(!jwt && !poll)return fail(401);
    try {
      if(!poll && await cfg.authenticate(jwt!)!==cfg.operator)return fail(403);
      const raw=await request.text();
      if(raw.length>(poll?100:16000))return fail(400);
      const body=JSON.parse(raw);
      if(poll && (!uuid.test(body?.ticket) || Object.keys(body).length!==1 ||
        await cfg.worker('poll',{ticket:body.ticket})!==true)) return fail(403);
      const action=poll?'status':body?.action;
      const release=action==='release',save=action==='save';
      if(!release&&!save&&action!=='status')return fail(400);
      if((release||save)&&(!uuid.test(body.id)||typeof body.version!=='string'||
        !/^[0-9]{1,6}(\.[0-9]{1,6}){1,2}$/.test(body.version)||typeof body.build!=='string'||
        !/^[1-9][0-9]{0,7}$/.test(body.build)||!(body.revision===null||uuid.test(body.revision))))return fail(400);
      if(release && (typeof body.quiet!=='boolean'||(!body.quiet && (!body.revision||Number(body.build)<10))))return fail(400);
      if(save && (!body.fields || typeof body.fields!=='object' || Array.isArray(body.fields)))return fail(400);
      const access=await cfg.access();
      if((release||save)&&!access.canPublish)return fail(403);
      const read='apps/'+app+'/appStoreVersions';
      const url=new URL(read,endpoint);
      url.search=new URLSearchParams({'filter[platform]':'IOS',include:'build','fields[builds]':'version',limit:'50'}).toString();
      const auth=async(scope:string)=>({Authorization:'Bearer '+await access.token(scope),'Content-Type':'application/json'});
      const res=await cfg.send(url,{headers:await auth('GET /v1/'+read+'?filter[platform]=IOS&include=build&fields[builds]=version'),redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!res.ok)return fail(502);
      const json=await res.json() as {data:Resource[];included?:Resource[]};
      const builds=new Map((json.included||[]).filter(b=>b.type==='builds').map(b=>[b.id,b.attributes.version]));
      const versions=json.data.filter(v=>v.type==='appStoreVersions'&&v.attributes.platform==='IOS'&&uuid.test(v.id)).map(v=>{
        const link=v.relationships?.build?.data;
        return {id:v.id, version:v.attributes.versionString, state:v.attributes.appVersionState||v.attributes.appStoreState,
          manual:v.attributes.releaseType==='MANUAL',build:link?.type==='builds'?builds.get(link.id)||null:null};
      });
      if(!release&&!save){
        const records=await cfg.worker('sync',{versions});
        if(poll)return new Response(null,{status:204});
        if(!Array.isArray(records))return fail(503);
        // TestFlight is informational only. A build must belong to an approved App Store version to publish.
        let testFlight=null;
        try {
          const lookup=new URL('builds',endpoint);
          lookup.search=new URLSearchParams({'filter[app]':app,include:'preReleaseVersion,buildBetaDetail',sort:'-uploadedDate',limit:'1'}).toString();
          const latest=await cfg.send(lookup,{headers:await auth('GET /v1/builds?filter[app]=6851118099&include=preReleaseVersion,buildBetaDetail&sort=-uploadedDate'),redirect:'error',signal:AbortSignal.timeout(4500)});
          if(latest.ok){
            const beta=await latest.json();
            const build=beta?.data?.[0];
            const match=(relation:string,type:string)=>beta.included?.find((v:Resource)=>v.type===type&&v.id===build?.relationships?.[relation]?.data?.id)?.attributes;
            const releaseVersion=match('preReleaseVersion','preReleaseVersions')?.version;
            const detail=match('buildBetaDetail','buildBetaDetails');
            if(build?.type==='builds' && releaseVersion && build.attributes?.version){
              testFlight={version:releaseVersion,build:build.attributes.version,
                internalOnly:build.attributes.buildAudienceType==='INTERNAL_ONLY',
                state:build.attributes.expired?'EXPIRED':build.attributes.processingState==='VALID'?
                  detail?.internalBuildState||'VALID':build.attributes.processingState};
            }
          }
        } catch { /* The separate App Store status remains usable if TestFlight is unavailable. */ }
        return Response.json({versions,canPublish:access.canPublish,testFlight,records},{headers});
      }
      // Re-read status, release type, version and build at confirmation, even if the client is stale.
      const target=versions.find(v=>v.id===body.id&&v.manual&&(v.state==='PENDING_DEVELOPER_RELEASE'||
        (save && ['PREPARE_FOR_SUBMISSION','READY_FOR_REVIEW','WAITING_FOR_REVIEW','IN_REVIEW'].includes(v.state)))
        &&v.version===body.version&&v.build===body.build);
      if(!target)return fail(409);
      const key={id:target.id,build:target.build,version:target.version,revision:body.revision};
      if(save){
        const record=await cfg.worker('save',{...key,fields:body.fields});
        return Response.json({record},{headers});
      }
      // Claim this exact draft once, before making the irreversible request.
      const post='appStoreVersionReleaseRequests';
      const postHeaders=await auth('POST /v1/'+post);
      const locked=await cfg.worker('claim',{...key,operator:cfg.operator,quiet:body.quiet});
      if(locked?.stage!=='sending'||locked?.quiet!==body.quiet||!uuid.test(locked?.revision))return fail(409);
      const receipt={...key,revision:locked.revision};
      const accepted=await cfg.send(new URL(post,endpoint),{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        headers:postHeaders,
        body:JSON.stringify({data:{type:post,relationships:{appStoreVersion:{data:{type:'appStoreVersions',id:target.id}}}}})});
      if(!accepted.ok){
        if(accepted.status>=400 && accepted.status<500 && accepted.status!==408)await cfg.worker('decline',receipt);
        return fail(502);
      }
      // A lost response leaves the claim in 'sending'. The next read can still
      // reconcile Apple's actual status, without ever submitting a second time.
      const record=await cfg.worker('accept',receipt);
      target.state='PROCESSING_FOR_DISTRIBUTION';
      return Response.json({versions,submitted:true,canPublish:true,record},{headers});
    }catch(e){return fail(e instanceof SyntaxError?400:502)}
  };
}
