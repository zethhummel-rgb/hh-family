// The application, host and API operations are fixed here. The browser never gets a signing key.
const live = 'https://njpdqiwrwgoothkstoql.supabase.co';
const allowed = new Set(['https://app.hhfamily.ca','https://zethhummel-rgb.github.io']);
const endpoint = 'https://api.appstoreconnect.apple.com/v1/';
const app = '6851118099';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Settings = {
  project: string; operator: string; enabled:boolean;
  authenticate: (jwt:string)=>Promise<string|null>;
  token: (scope:string)=>Promise<string>;
  send: typeof fetch;
};
type Resource = {id:string;type:string;attributes:Record<string,string>;relationships?:{build?:{data?:{type:string;id:string}|null}}};

export function appleReleaseHandler(cfg: Settings) {
  return async function handle(request:Request) {
    const origin=request.headers.get('origin') || '';
    if (!allowed.has(origin) || cfg.project!==live) return new Response(null,{status:403});
    const headers = {'Access-Control-Allow-Origin':origin, 'Vary':'Origin', 'Cache-Control':'no-store',
      'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods':'POST, OPTIONS'};
    const fail=(status:number)=>Response.json({error:'Release unavailable'},{status,headers});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method!=='POST')return fail(405);
    if(!cfg.enabled||!uuid.test(cfg.operator))return fail(503);
    if(!request.headers.get('content-type')?.startsWith('application/json'))return fail(415);
    const jwt=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    if(!jwt)return fail(401);
    try {
      if(await cfg.authenticate(jwt)!==cfg.operator)return fail(403);
      const raw=await request.text();
      if(raw.length>512)return fail(400);
      const body=JSON.parse(raw);
      const release=body?.action==='release';
      if(!release&&body?.action!=='status')return fail(400);
      if(release&&(!uuid.test(body.id)||typeof body.version!=='string'||typeof body.build!=='string'||!body.build))return fail(400);
      const read='apps/'+app+'/appStoreVersions';
      const url=new URL(read,endpoint);
      url.search=new URLSearchParams({'filter[platform]':'IOS',include:'build','fields[builds]':'version',limit:'50'}).toString();
      const auth=async(scope:string)=>({Authorization:'Bearer '+await cfg.token(scope),'Content-Type':'application/json'});
      const res=await cfg.send(url,{headers:await auth('GET /v1/'+read+'?filter[platform]=IOS&include=build&fields[builds]=version'),redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!res.ok)return fail(502);
      const json=await res.json() as {data:Resource[];included?:Resource[]};
      const builds=new Map((json.included||[]).filter(b=>b.type==='builds').map(b=>[b.id,b.attributes.version]));
      const versions=json.data.filter(v=>v.type==='appStoreVersions'&&v.attributes.platform==='IOS'&&uuid.test(v.id)).map(v=>{
        const link=v.relationships?.build?.data;
        return {id:v.id, version:v.attributes.versionString, state:v.attributes.appVersionState||v.attributes.appStoreState,
          manual:v.attributes.releaseType==='MANUAL',build:link?.type==='builds'?builds.get(link.id)||null:null};
      });
      if(!release)return Response.json({versions},{headers});
      // Re-read status, release type, version and build at confirmation, even if the client is stale.
      const target=versions.find(v=>v.id===body.id&&v.manual&&v.state==='PENDING_DEVELOPER_RELEASE'
        &&v.version===body.version&&v.build===body.build);
      if(!target)return fail(409);
      const post='appStoreVersionReleaseRequests';
      const accepted=await cfg.send(new URL(post,endpoint),{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
        headers:await auth('POST /v1/'+post),
        body:JSON.stringify({data:{type:post,relationships:{appStoreVersion:{data:{type:'appStoreVersions',id:target.id}}}}})});
      if(!accepted.ok)return fail(502);
      target.state='PROCESSING_FOR_DISTRIBUTION';
      return Response.json({versions,submitted:true},{headers});
    }catch(e){return fail(e instanceof SyntaxError?400:502)}
  };
}
