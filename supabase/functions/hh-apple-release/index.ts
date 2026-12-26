import {createClient} from 'npm:@supabase/supabase-js@2.118.0';
import {importPKCS8, SignJWT} from 'npm:jose@6.1.3';
import {appleReleaseHandler} from './handler.ts';

const env=(name:string)=>Deno.env.get(name) || '';
const project=env('SUPABASE_URL'), anon=env('SUPABASE_ANON_KEY');
const issuer=env('HH_ASC_ISSUER_ID'), keyId=env('HH_ASC_KEY_ID'), signingKey=env('HH_ASC_PRIVATE_KEY_BASE64');
const auth={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};

Deno.serve(appleReleaseHandler({
  project, operator:env('HH_RELEASE_OPERATOR_ID'),
  enabled:!!(anon && issuer && keyId && signingKey && env('HH_APPLE_RELEASE_ENABLED')==='true'),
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
  async token(scope) {
    const key=await importPKCS8(atob(signingKey),'ES256');
    // Apple supports request scopes only on GET. The single write is fixed in the handler.
    const claims=scope.startsWith('GET ')?{scope:[scope]}:{};
    return new SignJWT(claims).setProtectedHeader({alg:'ES256',kid:keyId,typ:'JWT'})
      .setIssuer(issuer).setAudience('appstoreconnect-v1').setIssuedAt().setExpirationTime('90s').sign(key);
  },
}));
