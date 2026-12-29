import assert from 'node:assert/strict';

export async function checkPhoneReleases({db,as,service,value,uid,people,setOperation,memberContent,notices,read}) {
 await db.exec('reset role');
 await db.exec(read('supabase/migrations/20261127174649_hh_member_notice_acknowledgements.sql'));
 await db.exec(read('supabase/migrations/20261226195200_hh_iphone_announcements.sql'));
 await db.exec(read('supabase/migrations/20261229012038_hh_new_member_announcements.sql'));
 const run=async(op,payload={})=>{
  await db.exec('savepoint worker_test');
  try{return await value('select public.hh_iphone_worker($1,$2)',[op,payload]);}
  catch(error){await db.exec('rollback to worker_test');throw error}
  finally{await db.exec('release savepoint worker_test')}
 };
 const key={id:uid(83),version:'1.2',build:'10'};
 const payload={...key,operator:people.operator};
 const image=uid(72)+'/artwork.png';
 const row={...key,state:'READY_FOR_DISTRIBUTION'};
 const sync=(...versions)=>run('sync',{versions});
 const claim=(r,quiet=false)=>run('claim',{...payload,quiet,revision:r.revision});
 const header=build=>value("select set_config('request.headers',$1,false)",[JSON.stringify({'x-client-info':build?'hh-iphone/'+build:'supabase-js-web'})]);
 await as('member');
 await assert.rejects(run('claim',payload),/permission denied/);
 await as('operator','aal2');
 await assert.rejects(run('snapshot'),/permission denied/);
 await setOperation('object.upload');
 await db.query("insert into storage.objects(bucket_id,name) values('hh-notice-images',$1)",[image]);
 await service();
 await assert.rejects(run('save',{...payload,fields:{image_path:image}}),/Describe/);
 const a=await run('save',{...payload,fields:{image_path:image,image_alt:'New settings'}});
 assert.equal(a.stage,'draft');
 await assert.rejects(run('save',{...payload,fields:{title:'Changed'}}),/Stale/);
 const b=await run('save',{...payload,fields:{...a.fields,title:'Hello'},revision:a.revision});
 await as('operator','aal2');
 await setOperation('object.upload_update');
 assert.equal(await value('select private.hh_notice_image_draft($1)',[image]),false);
 await as('member');
 await setOperation('object.get_authenticated');
 assert.equal(await value('select count(*)::int from storage.objects where name=$1',[image]),0);
 await service();
 await assert.rejects(claim(a),/Stale/);
 const sending=await claim(b);
 await assert.rejects(claim(b),/Stale|already/);
 await assert.rejects(claim(sending),/already/);
 const retry=await run('decline',{...key,revision:sending.revision});
 assert.equal((await sync(row))[0].stage,'retry');
 const fresh=await claim(retry);
 await run('accept',{...key,revision:fresh.revision});
 for (const patch of [{id:uid(89)},{version:'1.3'},{build:'11'},{state:'PROCESSING_FOR_DISTRIBUTION'}]){
  assert.equal((await sync({...row,...patch}))[0].stage,'sent');
 }
 assert.equal((await sync(row))[0].stage,'available');
 assert.equal((await sync(row))[0].stage,'available');
 await assert.rejects(run('claim',{...payload,id:uid(87),build:'9',quiet:false}),/cannot identify/);
 const silent={...payload,id:uid(86),build:'9',version:'1.1',quiet:true};
 const q=await run('claim',silent);
 await run('accept',{...silent,revision:q.revision});
 await sync({...silent,state:'READY_FOR_SALE'});
 const history=await run('snapshot');
 assert.equal(history.length,2);
 assert.equal(history.find(e=>e.build==='9').quiet,true);
 assert.equal(history.find(e=>e.build==='9').stage,'available');
 assert.equal(history.find(e=>e.build==='10').fields.image_path,image);
 assert.equal(await run('poll',{ticket:uid(99)}),false);
 await as('member');
 for (const client of [null,0,'9','10b','12345678901234','11']) {
  await header(client);
  assert.equal((await memberContent()).notices.length,0);
  assert.equal((await notices()).notices.length,client==='11'?1:0);
 }
 await header('10');
 assert.deepEqual((await memberContent()).notices.map(n=>n.release_version),['V1.2']);
 assert.equal((await memberContent()).notices[0].show_to_new_members,false);
 assert.equal((await notices()).notices[0].image_path,image);
 await setOperation('object.get_authenticated');
 assert.equal(await value('select count(*)::int from storage.objects where name=$1',[image]),1);
 await value('select public.hh_member_acknowledge_notices($1::uuid[])',[[b.notice_id]]);
 assert.deepEqual((await memberContent()).acknowledged_notice_ids,[b.notice_id]);
 await header(null);
 await as('operator','aal2');
 console.log('iPhone drafts, private artwork, access, concurrent saves, Apple state, quiet release, history and version checks passed.');
}
