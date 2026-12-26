import {useEffect,useRef,useState,type ChangeEvent} from 'react';
import {ArrowUpRight,Check,Eye,ImagePlus,RefreshCw,VolumeX} from 'lucide-react';
import {testEnvironment} from '../config';
import NoticeCard from '../NoticeCard';
import {noticeImageBucket,noticeImageExtension,noticeImageMaxBytes} from '../noticeImages';
import type {GetAdminClient} from './api';
import {canPublishDraft,useSavedArtwork,type DraftFields} from './releaseArtwork';
import './phone-release.css';

type AppleVersion = {id:string;version:string;build:string|null;state:string;manual:boolean};
type TestBuild = {version:string;build:string;internalOnly:boolean;state:string};
type Receipt = {
  apple_id:string;version:string;build:string;revision:string;stage:'draft'|'sending'|'sent'|'retry'|'available';
  updated_at:string;available_at?:string|null;quiet:boolean|null;notice_id:string;fields:DraftFields;
};
type Context={v:AppleVersion;record?:Receipt};
type Commit={action:'save';fields:DraftFields;sampleUrl?:string}|{action:'release';quiet:boolean};
const blank:DraftFields={title:'',body:'',image_path:null,image_alt:null};
const sample:AppleVersion={id:'sample',version:'1.2',build:'10',manual:true,state:'PENDING_DEVELOPER_RELEASE'};
const when=new Intl.DateTimeFormat('en-CA',{dateStyle:'medium',timeStyle:'short'});
const name=(v:AppleVersion)=>'V'+v.version+(v.build?' · Build '+v.build:'');
const key=(v:AppleVersion)=>v.id+'/'+v.build;
const editable=(v:AppleVersion)=>v.manual && !!v.build && ['PREPARE_FOR_SUBMISSION','READY_FOR_REVIEW','IN_REVIEW','WAITING_FOR_REVIEW','PENDING_DEVELOPER_RELEASE'].includes(v.state);
function recordLabel(r:Receipt){
  if(r.stage==='draft')return 'Draft saved';
  if(r.stage==='retry')return 'Check before retrying';
  if(r.stage==='available')return r.quiet?'Released quietly':'Update posted';
  if(r.stage==='sending')return 'Checking release request';
  return r.quiet?'Quiet release pending':'Waiting to post';
}
const stateLabels: Record<string,string> = {
  IN_BETA_TESTING:'Testing',READY_FOR_BETA_TESTING:'Ready for testing',VALID:'Processed',EXPIRED:'Expired',PROCESSING:'Processing',
  PENDING_DEVELOPER_RELEASE:'Approved · Waiting for you',
  WAITING_FOR_REVIEW:'Waiting for Apple review', IN_REVIEW:'In review',
  READY_FOR_SALE:'Available', READY_FOR_DISTRIBUTION:'Available',
  PREPARE_FOR_SUBMISSION:'Draft', REJECTED:'Rejected', PENDING_APPLE_RELEASE:'Waiting for Apple',
  PROCESSING_FOR_APP_STORE:'Processing', PROCESSING_FOR_DISTRIBUTION:'Processing',
  DEVELOPER_REJECTED:'Removed from review', DEVELOPER_REMOVED_FROM_SALE:'Removed from sale',
};
export function appleStatusLabel(state:string) {
  return stateLabels[state] || state.replaceAll('_',' ').toLowerCase();
}


type Props={active:boolean;getClient:GetAdminClient;onStatus:(s:string)=>void};
export default function PhoneRelease({active,getClient,onStatus}:Props){
  const [list,setList]=useState<AppleVersion[]>([]);
  const [records,setRecords]=useState<Receipt[]>([]);
  const [testFlight,setTestFlight]=useState<TestBuild>();
  const [canPublish,setCanPublish]=useState(false);
  const [working,setWorking]=useState(false);
  const [selected,setSelected]=useState('');
  const [reload,setReload]=useState(0);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [dirty,setDirty]=useState(false);
  const [generation,setGeneration]=useState(0);
  const pending=useRef(false);
  const sampleImage=useRef('');
  const latest=useRef(getClient);
  latest.current=getClient;
  const rows:Context[]=list.map(v=>({v,record:records.find(r=>r.apple_id===v.id&&r.version===v.version&&r.build===v.build)}));
  for(const record of records){
    if(!rows.some(row=>row.record===record))rows.push({record,v:{id:record.apple_id,build:record.build,version:record.version,
      manual:false,state:record.stage==='available'?'READY_FOR_DISTRIBUTION':'SUPERSEDED'}});
  }
  const current=rows.find(row=>key(row.v)===selected)??rows.find(row=>editable(row.v))??rows[0];
  async function check(){
    if(pending.current)return;
    pending.current=true;setWorking(true);setError('');setMessage('');setGeneration(n=>n+1);
    try{
      if(testEnvironment){
        const done=records[0]?.stage==='sent'||records[0]?.stage==='available';
        setList([done?{...sample,state:'READY_FOR_DISTRIBUTION'}:sample]);
        if(done)setRecords(rs=>rs.map(r=>({...r,stage:'available',available_at:r.available_at??new Date().toISOString()})));
        setCanPublish(true);onStatus('Practice only');return;
      }
      const client=await latest.current();
      const {data,error}=await client.functions.invoke('hh-apple-release',{body:{action:'status'}});
      if(error||!Array.isArray(data?.versions))throw Error();
      setRecords(Array.isArray(data.records)?data.records:[]);
      setCanPublish(data.canPublish===true&&Array.isArray(data.records));
      setList(data.versions);setTestFlight(data.testFlight??undefined);
      const first=data.versions[0];
      onStatus(first?'V'+first.version+' · '+appleStatusLabel(first.state):'No versions');
    }catch{
      setCanPublish(false);onStatus('Check connection');
      setError('Apple status is unavailable. Refresh before releasing.');
    }finally{pending.current=false;setWorking(false)}
  }
  useEffect(()=>{if(active&&!dirty)void check();else setGeneration(n=>n+1)},[active]);
  useEffect(()=>()=>{if(sampleImage.current)URL.revokeObjectURL(sampleImage.current)},[]);
  async function commit({v,record}:Context,cmd:Commit){
    if(!canPublish||pending.current||!v.build)return;
    pending.current=true;setWorking(true);setError('');setMessage('');
    try{
      const releasing=cmd.action==='release';
      let saved:Receipt;
      if(testEnvironment){
        if(!releasing){
          if(sampleImage.current&&cmd.sampleUrl!==sampleImage.current) URL.revokeObjectURL(sampleImage.current);
          sampleImage.current=cmd.sampleUrl??'';
        }
        saved={apple_id:v.id,version:v.version,build:v.build,revision:crypto.randomUUID(),
          stage:releasing?'sent':'draft',updated_at:new Date().toISOString(),quiet:releasing?cmd.quiet:null,
          notice_id:'sample',fields:releasing?(record?.fields??blank):cmd.fields};
      }else{
        const client=await latest.current();
        const {data,error}=await client.functions.invoke('hh-apple-release',{body:{id:v.id,version:v.version,build:v.build,
          revision:record?.revision??null,...cmd}});
        if(error||!data?.record||data.record.apple_id!==v.id||data.record.build!==v.build||data.record.version!==v.version||
          (releasing&&(!data.submitted||data.record.stage!=='sent')))throw Error();
        saved=data.record;
      }
      setSelected(key(v));setDirty(false);setRecords(rs=>[saved,...rs.filter(r=>r!==record)]);
      if(releasing){
        setList(vs=>vs.map(x=>key(x)===key(v)?{...x,state:'PROCESSING_FOR_DISTRIBUTION'}:x));
        setMessage(testEnvironment?'Practice complete. Refresh to simulate availability. Nothing was sent.':
          'Apple accepted the request. '+(cmd.quiet?'No announcement will be posted.':'HH will post the update when Apple confirms availability.'));
        if(!testEnvironment)onStatus('V'+v.version+' · Processing');
      }else setMessage(testEnvironment?'Practice draft saved until you reload.':'Draft saved for '+name(v)+'.');
    }catch{
      setError(cmd.action==='save'?'Could not confirm the save. Check the image and refresh to see the latest draft.':
        'Release not confirmed. Refresh and check App Store Connect before trying again.');
      if(cmd.action==='release')setCanPublish(false);
    }finally{pending.current=false;setWorking(false)}
  }
  function select(next:string){
    if(dirty&&!window.confirm('Discard your unsaved iPhone draft changes?'))return;
    setDirty(false);setSelected(next);setMessage('');setError('');setGeneration(n=>n+1);
  }
  return <section className="phone-release" aria-label="iPhone release">
    <div className="release-layout">
      <section className="panel phone-history">
        <div className="record-nav"><h2>iPhone releases</h2>
          <button type="button" disabled={working} onClick={()=>{if(!dirty||window.confirm('Discard unsaved changes and reload the saved draft?')){setDirty(false);setReload(n=>n+1);void check()}}}>
            <RefreshCw size={15} aria-hidden/>Refresh</button>
        </div>
        {testEnvironment&&<p className="practice-hint">Practice only. Nothing goes to Apple or members. Drafts last until reload.</p>}
        {working&&<p role="status">Checking release…</p>}
        {!error&&!working&&!rows.length&&<p>No versions found.</p>}
        <div className="phone-versions">{rows.map(({v,record})=>
          <button type="button" key={key(v)} aria-pressed={key(v)===selected||v===current?.v} disabled={working}
            onClick={()=>select(key(v))}>
            <b>{name(v)}</b><span>{appleStatusLabel(v.state)}</span>
            {record&&<small className="release-status" data-status={record.stage==='available'?'published':'ready'}>{recordLabel(record)}</small>}
          </button>)}</div>
        {testFlight&&<div className="phone-beta"><h3>Latest TestFlight build</h3>
          <b>V{testFlight.version} · Build {testFlight.build}</b>
          <small>{appleStatusLabel(testFlight.state)}{testFlight.internalOnly?' · Internal only':''}</small>
          <a href="https://appstoreconnect.apple.com/apps/6851118099/testflight/ios" target="_blank" rel="noopener noreferrer">TestFlight <ArrowUpRight size={16} aria-hidden/></a>
        </div>}
        {!testEnvironment&&<a href="https://appstoreconnect.apple.com/apps/6851118099/distribution" target="_blank" rel="noopener noreferrer">Open App Store Connect <ArrowUpRight size={16} aria-hidden/></a>}
        {testEnvironment&&records[0]?.stage==='available'&&<button type="button" onClick={()=>{setRecords([]);setList([sample]);setMessage('');if(sampleImage.current)URL.revokeObjectURL(sampleImage.current);sampleImage.current=''}}>Reset practice</button>}
      </section>
      <section className="panel release-editor phone-editor">
        {error&&<p role="alert" className="message error">{error}</p>}
        {message&&<p role="status" className="message release-message">{message}</p>}
        {!testEnvironment&&!working&&!error&&!canPublish&&<p>View only. Publishing requires Apple release access and a current connection.</p>}
        {current&&<Editor key={key(current.v)+'/'+current.record?.revision+'/'+reload}
          current={current} getClient={getClient} canPublish={canPublish} busy={working} active={active} generation={generation}
          setDirty={setDirty} commit={commit} sampleUrl={sampleImage.current}/>}
      </section>
    </div>
  </section>;
}

function Editor({current,getClient,canPublish,busy,active,generation,setDirty,commit,sampleUrl}:{
  current:Context;getClient:GetAdminClient;canPublish:boolean;busy:boolean;active:boolean;generation:number;
  setDirty:(d:boolean)=>void;commit:(c:Context,a:Commit)=>Promise<void>;sampleUrl:string;
}){
  const {v,record}=current;
  const [fields,setFields]=useState(record?.fields??blank);
  const [photo,setPhoto]=useState<{url:string;file:File}>();
  const [decoding,setDecoding]=useState(false);
  const [saving,setSaving]=useState(false);
  const [preview,setPreview]=useState(false);
  const [problem,setProblem]=useState('');
  const [confirm,setConfirm]=useState<'quiet'|'announce'>();
  const heading=useRef<HTMLHeadingElement>(null);
  const chooser=useRef<HTMLInputElement>(null);
  const baseline=record?.fields??blank;
  const changed=!!photo||(Object.keys(blank) as (keyof DraftFields)[]).some(k=>fields[k]!==baseline[k]);
  const locked=!!record&&!['draft','retry'].includes(record.stage);
  const editableNow=canPublish&&editable(v)&&!locked;
  const approved=editableNow&&v.state==='PENDING_DEVELOPER_RELEASE';
  const compatible=Number(v.build)>=10;
  const working=busy||decoding||saving;
  const saved=useSavedArtwork(getClient,fields.image_path,record?.notice_id??'',fields.image_alt,
    record?.updated_at??'',!testEnvironment&&active&&!photo);
  const url=photo?.url||(testEnvironment?sampleUrl:saved?.url);
  const image=fields.image_path?(url?{url,alt:fields.image_alt||'Draft image'}:saved):undefined;
  const complete=canPublishDraft(fields)&&(!fields.image_path||!!url);
  useEffect(()=>{setDirty(changed)},[changed,setDirty]);
  useEffect(()=>()=>{if(photo)URL.revokeObjectURL(photo.url)},[photo]);
  useEffect(()=>{setConfirm(undefined)},[generation,active]);
  useEffect(()=>{if(confirm)heading.current?.focus()},[confirm]);
  function change(values:Partial<DraftFields>){
    setFields(f=>({...f,...values}));setProblem('');setConfirm(undefined);
  }
  async function choose(event:ChangeEvent<HTMLInputElement>){
    const file=event.target.files?.[0];event.target.value='';
    if(!file)return;
    const ext=noticeImageExtension(file.type);
    if(!ext||!file.size||file.size>noticeImageMaxBytes){setProblem('Choose a JPEG, PNG or WebP image up to 5 MB.');return}
    const url=URL.createObjectURL(file);
    setDecoding(true);setProblem('');
    try{
      const test=new Image();test.src=url;await test.decode();
      setPhoto({file,url});
      change({image_path:crypto.randomUUID()+'/artwork.'+ext,image_alt:''});setPreview(true);
    }catch{URL.revokeObjectURL(url);setProblem('This image could not be opened. Choose another one.')}
    finally{setDecoding(false)}
  }
  async function save(){
    if(!changed||working||!editableNow)return;
    if(fields.image_path&&!fields.image_alt?.trim()){setProblem('Describe the image for people using a screen reader.');return}
    const cleaned={...fields,title:fields.title.trim(),body:fields.body.trim(),image_alt:fields.image_alt?.trim()||null};
    setSaving(true);setProblem('');
    try{
      if(testEnvironment){
        const example=photo?URL.createObjectURL(photo.file):fields.image_path?sampleUrl:'';
        await commit(current,{action:'save',fields:cleaned,sampleUrl:example});return;
      }
      if(photo&&cleaned.image_path){
        const client=await getClient();
        const result=await client.storage.from(noticeImageBucket).upload(cleaned.image_path,photo.file,{upsert:false,contentType:photo.file.type});
        if(result.error||result.data?.path!==cleaned.image_path)throw Error();
        setPhoto(undefined);
      }
      await commit(current,{action:'save',fields:cleaned});
    }catch{setProblem('Could not upload the image. Check your connection and try again.')}
    finally{setSaving(false)}
  }
  const hasContent=!!(fields.title||fields.body||fields.image_path);
  const showDraft=compatible&&editableNow;
  const showPreview=hasContent&&(preview||locked||!!confirm||!showDraft);
  return <>
    <div className="phone-heading"><h2>{name(v)}</h2><span className="release-status">{appleStatusLabel(v.state)}</span></div>
    {record?.stage==='retry'&&<p className="message error">Check App Store Connect before retrying. HH won’t send another request automatically.</p>}
    {locked&&record?<p>{record.available_at?
      (record.quiet?'Released quietly':'Update posted')+' · '+when.format(new Date(record.available_at)):
      record.quiet?'Quiet release. No member announcement will be sent.':'HH checks Apple automatically. The announcement waits until this build is available.'}</p>
    :editableNow?<p>{approved?'Apple approved this version. You choose when to release it.':'Save your announcement now. Release controls unlock after Apple approves this build.'}</p>:
      <p>{v.state==='SUPERSEDED'?'This draft belongs to a previous build. It cannot be released.':'No release action needed.'}</p>}
    {!compatible&&editableNow&&<p className="practice-hint">This build supports Quiet release only. The V1.1 image is already in Notices &amp; updates. Choosing Quiet release keeps that notice without posting it twice.</p>}
    {problem&&<p role="alert" className="message error">{problem}</p>}
    {showDraft&&!confirm&&<fieldset className="release-fields" disabled={working}>
      <legend>Update announcement</legend>
      <label>Title {fields.image_path&&'(optional)'}<input maxLength={100} value={fields.title} onChange={e=>change({title:e.target.value})} placeholder="What’s new in HH Family"/></label>
      <label>What changed? {fields.image_path&&'(optional)'}<textarea value={fields.body} rows={3} maxLength={2000} onChange={e=>change({body:e.target.value})}/></label>
      <div className="phone-art-actions">
        <input ref={chooser} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Update image" onChange={choose}/>
        <button type="button" onClick={()=>chooser.current?.click()}><ImagePlus aria-hidden size={17}/>{fields.image_path?'Replace image':'Choose image'}</button>
        {fields.image_path&&<button type="button" onClick={()=>{setPhoto(undefined);change({image_path:null,image_alt:null})}}>Remove image</button>}
        <small>JPEG, PNG or WebP · Up to 5 MB</small>
      </div>
      {fields.image_path&&<label>Image description<textarea rows={2} required value={fields.image_alt??''} maxLength={300}
        placeholder="Describe the image and its important text" onChange={e=>change({image_alt:e.target.value})}/></label>}
      {image&&'state' in image&&image.state==='error'&&<p role="alert">Image unavailable. Refresh or replace it before announcing.</p>}
      <div className="phone-art-actions">
        <button className="primary" type="button" disabled={!changed||!!fields.image_path&&!fields.image_alt?.trim()} onClick={save}>{saving?'Saving…':'Save draft'}</button>
        <button type="button" disabled={!hasContent} aria-expanded={preview} onClick={()=>setPreview(p=>!p)}><Eye size={16} aria-hidden/>{preview?'Hide preview':'Preview'}</button>
        <small>{changed?'Unsaved changes':(record?'Saved '+when.format(new Date(record.updated_at)):'')}</small>
      </div>
    </fieldset>}
    {showPreview&&<><h3>{locked?(record?.quiet?'Unused draft':'Announcement'):'Member preview'}</h3>
      <div className={'member-notice-preview'+(image?' has-image':'')} aria-label="iPhone announcement preview">
        <NoticeCard kind="update" title={fields.title} body={fields.body} releaseVersion={'V'+v.version}
          publishedAt={record?.available_at??new Date().toISOString()} image={image} action={<span className="preview-acknowledge">Got it</span>}/>
      </div></>}
    {editableNow&&<div className="release-controls">
      {!confirm?<><div className="phone-art-actions">
        {compatible&&<button className="primary" type="button" disabled={!approved||working||changed||!complete||!record}
          onClick={()=>setConfirm('announce')}><Check aria-hidden size={17}/>Release with announcement</button>}
        <button type="button" className={!compatible?'primary':''} disabled={!approved||working||changed}
          onClick={()=>setConfirm('quiet')}><VolumeX aria-hidden size={17}/>Quiet release</button>
      </div>{compatible&&<small>{changed?'Save or discard changes first. ':''}Quiet release skips the pop-up and notification.</small>}
      {changed&&<button type="button" onClick={()=>{setFields(record?.fields??blank);setPhoto(undefined);setProblem('');setPreview(false)}} disabled={working}>Discard changes</button>}</>:
      <section className="release-confirmation">
        <h3 ref={heading} tabIndex={-1}>{testEnvironment?'Practise releasing':'Release'} iPhone {name(v)} {confirm==='quiet'?'quietly':'with this announcement'}?</h3>
        <p>{testEnvironment?'This is a rehearsal. ': 'This asks Apple to publish the app. You can’t undo this request. '}
          {confirm==='quiet'?'No pop-up or notification will be sent.':'Once Apple confirms availability, members will see this once when they open this iPhone build.'}</p>
        <div className="phone-art-actions">
          <button type="button" disabled={working} onClick={()=>setConfirm(undefined)}>Cancel</button>
          <button type="button" className="primary" disabled={working||!approved||changed||!active||(confirm==='announce'&&!complete)}
            onClick={()=>{const quiet=confirm==='quiet';setConfirm(undefined);void commit(current,{action:'release',quiet})}}>
            {testEnvironment?'Confirm practice release':confirm==='quiet'?'Confirm quiet release':'Confirm App Store release'}
          </button>
        </div>
      </section>}
    </div>}
  </>;
}
