import assert from 'node:assert/strict';
import {appleReleaseHandler} from '../supabase/functions/hh-apple-release/handler.ts';

const operator='22222222-2222-4222-8222-222222222228', id='33333333-3333-4333-8333-333333333331';
const origin='https://app.hhfamily.ca',project='https://njpdqiwrwgoothkstoql.supabase.co';
const release={action:'release',version:'1.1',build:'8',id};
let calls=[],state='PENDING_DEVELOPER_RELEASE',manual=true,accept=true;
const settings={operator,project,enabled:true,authenticate:async jwt=>jwt==='valid'?operator:null,token:async scope=>'sample',
  async send(url,request){
    assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
    assert.equal(request.redirect,'error');
    calls.push(request.method||'GET');
    if(request.method==='POST'){
      assert.equal(url.pathname,'/v1/appStoreVersionReleaseRequests');
      assert.deepEqual(JSON.parse(request.body),{data:{type:'appStoreVersionReleaseRequests',relationships:{appStoreVersion:{data:{type:'appStoreVersions',id}}}}});
      return Response.json({},{status:accept?201:409});
    }
    assert.equal(url.pathname,'/v1/apps/6851118099/appStoreVersions');
    return Response.json({data:[{type:'appStoreVersions',id,attributes:{platform:'IOS',versionString:'1.1',appStoreState:state,releaseType:manual?'MANUAL':'AFTER_APPROVAL'},relationships:{build:{data:{id:'b',type:'builds'}}}}],included:[{type:'builds',id:'b',attributes:{version:'8'}}]});
  }};
async function check(body,status,ops,config={},headers={}){
  calls=[];
  const response=await appleReleaseHandler({...settings,...config})(new Request(origin,{method:'POST',
    headers:{origin,'content-type':'application/json',authorization:'Bearer valid',...headers},body:JSON.stringify(body)}));
  assert.equal(response.status,status);assert.deepEqual(calls,ops);
  if(response.ok)return response.json();
}
await check(release,403,[],{project:'https://test.hhfamily.ca'});
await check(release,403,[],{},{origin:'https://test.hhfamily.ca'});
await check(release,503,[],{enabled:false});
await check(release,401,[],{},{authorization:''});
await check(release,403,[],{},{authorization:'Bearer invalid'});
await check(release,403,[],{authenticate:async()=>id});
await check({action:'publish'},400,[]);
await check({...release,id:'other'},400,[]);
assert.equal((await check({action:'status'},200,['GET'])).versions[0].build,'8');
for(const override of [{version:'1.2'},{build:'9'},{id:operator}])await check({...release,...override},409,['GET']);
manual=false;await check(release,409,['GET']);manual=true;
for(state of ['IN_REVIEW','READY_FOR_SALE','PROCESSING_FOR_DISTRIBUTION','REJECTED'])await check(release,409,['GET']);
state='PENDING_DEVELOPER_RELEASE';
accept=false;await check(release,502,['GET','POST']);
accept=true;assert.equal((await check(release,200,['GET','POST'])).submitted,true);
console.log('Passed Apple release tests with synthetic credentials and an isolated Apple fixture.');
