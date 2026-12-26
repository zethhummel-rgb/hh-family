import assert from 'node:assert/strict';
import {appleReleaseHandler} from '../supabase/functions/hh-apple-release/handler.ts';

const operator='22222222-2222-4222-8222-222222222228', id='33333333-3333-4333-8333-333333333331';
const origin='https://app.hhfamily.ca',project='https://njpdqiwrwgoothkstoql.supabase.co';
const release={action:'release',version:'1.1',build:'9',id,revision:null,quiet:true};
let calls=[],state='PENDING_DEVELOPER_RELEASE',manual=true,accept=true;
const writes=[];
let ticket=true;
const settings={async worker(op,data){
 if(op==='poll'){const ok=ticket;ticket=false;return ok}
 if(op==='sync')return [];
 writes.push(op);
 return op==='claim'?{stage:'sending',revision:operator,quiet:data.quiet}:{stage:op==='save'?'draft':'sent'};
},operator,project,enabled:true,authenticate:async jwt=>jwt==='valid'?operator:null,access:async()=>({canPublish:true,token:async scope=>'sample'}),
  async send(url,request){
    assert.equal(url.origin,'https://api.appstoreconnect.apple.com');
    assert.equal(request.redirect,'error');
    calls.push(request.method||'GET');
    if(request.method==='POST'){
      assert.equal(url.pathname,'/v1/appStoreVersionReleaseRequests');
      assert.deepEqual(JSON.parse(request.body),{data:{type:'appStoreVersionReleaseRequests',relationships:{appStoreVersion:{data:{type:'appStoreVersions',id}}}}});
      return Response.json({},{status:accept?201:409});
    }
    if(url.pathname==='/v1/builds'){
      assert.equal(url.searchParams.get('filter[app]'),'6851118099');
      assert.equal(url.searchParams.get('limit'),'1');
      return Response.json({data:[{type:'builds',attributes:{version:'10',processingState:'VALID',buildAudienceType:'INTERNAL_ONLY'},relationships:{preReleaseVersion:{data:{id:'v'}},buildBetaDetail:{data:{id:'d'}}}}],
        included:[{type:'preReleaseVersions',id:'v',attributes:{version:'1.2'}},{type:'buildBetaDetails',id:'d',attributes:{internalBuildState:'IN_BETA_TESTING'}}]});
    }
    assert.equal(url.pathname,'/v1/apps/6851118099/appStoreVersions');
    return Response.json({data:[{type:'appStoreVersions',id,attributes:{platform:'IOS',versionString:'1.1',appStoreState:state,releaseType:manual?'MANUAL':'AFTER_APPROVAL'},relationships:{build:{data:{id:'b',type:'builds'}}}}],included:[{type:'builds',id:'b',attributes:{version:'9'}}]});
  }};
async function check(body,status,ops,config={},headers={}){
  calls=[];
  const response=await appleReleaseHandler({...settings,...config})(new Request(origin,{method:'POST',
    headers:{origin,'content-type':'application/json',authorization:'Bearer valid',...headers},body:JSON.stringify(body)}));
  assert.equal(response.status,status);assert.deepEqual(calls,ops);
  if(response.ok)return response.json();
}
await check({...release,quiet:undefined},400,[]);
await check({...release,quiet:false,revision:operator},400,[]);
await check(release,403,[],{project:'https://test.hhfamily.ca'});
await check(release,403,[],{},{origin:'https://test.hhfamily.ca'});
await check(release,503,[],{enabled:false});
await check(release,401,[],{},{authorization:''});
await check(release,403,[],{},{authorization:'Bearer invalid'});
await check(release,403,[],{authenticate:async()=>id});
const readOnly={access:async()=>({canPublish:false,token:async scope=>{assert.match(scope,/^GET /);return 'read-only'}})};
assert.equal((await check({action:'status'},200,['GET','GET'],readOnly)).canPublish,false);
await check(release,403,[],readOnly);
assert.deepEqual((await check({action:'status'},200,['GET','GET'])).testFlight,{version:'1.2',build:'10',state:'IN_BETA_TESTING',internalOnly:true});
await check({...release,version:'1.2',build:'10'},409,['GET']);
const failedBeta={send:(url,req)=>{if(url.pathname==='/v1/builds')throw Error('Unavailable'); return settings.send(url,req)}};
assert.equal((await check({action:'status'},200,['GET'],failedBeta)).testFlight,null);
await check({action:'publish'},400,[]);
await check({...release,id:'other'},400,[]);
assert.equal((await check({action:'status'},200,['GET','GET'])).versions[0].build,'9');
for(const override of [{version:'1.2'},{build:'10'},{id:operator}])await check({...release,...override},409,['GET']);
manual=false;await check(release,409,['GET']);manual=true;
for(state of ['IN_REVIEW','READY_FOR_SALE','PROCESSING_FOR_DISTRIBUTION','REJECTED'])await check(release,409,['GET']);
state='PENDING_DEVELOPER_RELEASE';
assert.deepEqual(writes,[]);
await check(release,502,['GET'],{worker:async()=>{throw Error('Stale draft')}});
accept=false;await check(release,502,['GET','POST']);
accept=true;assert.equal((await check(release,200,['GET','POST'])).submitted,true);
assert.deepEqual(writes,['claim','decline','claim','accept']);
const newer={...release,version:'1.2',build:'10',revision:operator,quiet:false};
const future={send:async(url,init)=>{
 const res=await settings.send(url,init);
 if(!url.pathname.includes('appStoreVersions'))return res;
 const obj=await res.json();obj.data[0].attributes.versionString='1.2';obj.included[0].attributes.version='10';
 return Response.json(obj);
}};
state='WAITING_FOR_REVIEW';
await check({...newer,action:'save',fields:{title:'Preview'}},200,['GET'],future);
await check(newer,409,['GET'],future);
state='PENDING_DEVELOPER_RELEASE';
await check(newer,200,['GET','POST'],future);
const tick=body=>appleReleaseHandler({...settings,...future})(new Request(origin,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
calls=[];
assert.equal((await tick(newer)).status,400);
assert.equal((await tick({ticket:id,action:'release'})).status,403);
assert.equal((await tick({ticket:id})).status,204);
assert.equal((await tick({ticket:id})).status,403);
assert.deepEqual(calls,['GET']);
assert.deepEqual(writes.slice(4),['save','claim','accept']);
console.log('Passed Apple release tests with synthetic credentials and an isolated Apple fixture.');
