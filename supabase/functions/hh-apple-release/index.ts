import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {importPKCS8, SignJWT} from 'npm:jose@6.1.3';
import {appleReleaseHandler} from './handler.ts';

const env=(name:string)=>Deno.env.get(name) || '';
const project=env('SUPABASE_URL'), anon=env('SUPABASE_ANON_KEY');
const service=env('SUPABASE_SERVICE_ROLE_KEY');
const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const live='https://njpdqiwrwgoothkstoql.supabase.co';

export async function loadAccess() {
  if(project!==live||!service)throw Error('Wrong target');
  const backend=createClient(project,service,{auth});
  const {data,error}=await backend.rpc('hh_live_apple_access');
  if(error||!data?.credential)throw Error('Unavailable');
  const {issuer,keyId,signingKey,app}=data.credential;
  if(app!=='6851118099'||!issuer||!keyId||!signingKey)throw Error('Wrong credential');
  const key=await importPKCS8(atob(signingKey),'ES256');
  const canPublish=data.can_publish===true && env('HH_APPLE_RELEASE_ENABLED')!=='false';
  return {
    canPublish,
    async token(scope:string) {
      const read=scope==='GET /v1/builds?filter[app]=6851118099&include=preReleaseVersion,buildBetaDetail&sort=-uploadedDate'||scope==='GET /v1/apps/6851118099/appStoreVersions?filter[platform]=IOS&include=build&fields[builds]=version';
      if(!read&&(!canPublish||scope!=='POST /v1/appStoreVersionReleaseRequests'))throw Error('Invalid action');
      // Apple supports scopes for GET. Writes are locked to the single operation above.
      return new SignJWT(read?{scope:[scope]}:{}).setProtectedHeader({alg:'ES256',kid:keyId,typ:'JWT'})
        .setIssuer(issuer).setAudience('appstoreconnect-v1').setIssuedAt().setExpirationTime('90s').sign(key);
    },
  };
}

Deno.serve(appleReleaseHandler({
  project, operator:env('HH_RELEASE_OPERATOR_ID'),
  enabled:!!(service && anon),
  send:fetch,
  async authenticate(jwt) {
    const client=createClient(project,anon,{auth,global:{headers:{Authorization:'Bearer '+jwt}}});
    const {data:{user},error}=await client.auth.getUser(jwt);
    if(error||!user?.email_confirmed_at)return null;
    const status=await client.rpc('hh_admin_status');
    if(status.error||status.data?.is_admin!==true||status.data.requires_mfa!==false)return null;
    const permissions=await client.rpc('hh_admin_releases',{action:'snapshot'});
    if(permissions.error||permissions.data?.can_release!==true)return null;
    return user.id;
  },
  access:loadAccess,
  async worker(op,payload) {
    if(project!==live || !service)throw Error('Wrong target');
    const backend=createClient(project,service,{auth});
    const {data,error}=await backend.rpc('hh_iphone_worker',{op,payload});
    if(error)throw Error('iPhone release record unavailable');
    return data;
  },
}));
