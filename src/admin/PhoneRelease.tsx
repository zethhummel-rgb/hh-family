import {useEffect, useRef, useState} from 'react';
import {ArrowUpRight, RefreshCw} from 'lucide-react';
import {testEnvironment} from '../config';
import {productVersion, iphoneBuild} from '../versionLabel';
import type {GetAdminClient} from './api';

type AppleVersion = {id:string; version:string; build:string|null; state:string; manual:boolean};
type Result = {versions:AppleVersion[]; submitted?:boolean};
const sample:AppleVersion = {id:'example',version:productVersion,build:String(iphoneBuild),state:'PENDING_DEVELOPER_RELEASE',manual:true};
const stateLabels: Record<string,string> = {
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

export default function PhoneRelease({active,getClient,onStatus}:{active:boolean;getClient:GetAdminClient;onStatus:(s:string)=>void}){
  const [versions,setVersions]=useState<AppleVersion[]>([]);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const [confirm,setConfirm]=useState<AppleVersion>();
  const [receipt,setReceipt]=useState('');
  const pending=useRef(false);
  const accepted=useRef(new Set<string>());
  const heading=useRef<HTMLHeadingElement>(null);
  const latestClient=useRef(getClient);
  latestClient.current=getClient;

  async function check(candidate?:AppleVersion) {
    if(pending.current||candidate&&accepted.current.has(candidate.id)) return;
    pending.current=true;
    setWorking(true);setError('');setConfirm(undefined);
    try {
      let result:Result;
      if(testEnvironment){
        // Rehearsal only. This branch never makes a request to a live service.
        result={versions:[candidate || accepted.current.has(sample.id)?{...sample,state:'PROCESSING_FOR_DISTRIBUTION'}:sample],submitted:!!candidate};
      } else {
        const client=await latestClient.current();
        const {data,error}=await client.functions.invoke('hh-apple-release',{body:candidate?
          {action:'release',id:candidate.id,version:candidate.version,build:candidate.build}:{action:'status'}});
        if(error || !Array.isArray(data?.versions)||candidate&&!data.submitted) throw Error();
        result=data;
      }
      if(candidate&&result.submitted) {
        accepted.current.add(candidate.id);
        setReceipt(testEnvironment?'Rehearsal complete. Nothing was sent to Apple.':
          'Apple accepted the release request for V'+candidate.version+'. Refresh to check availability.');
      }
      setVersions(result.versions);
      onStatus(testEnvironment?'Practice only':result.versions.length?'V'+result.versions[0].version+' · '+appleStatusLabel(result.versions[0].state):'No versions');
    } catch {
      setVersions([]);
      onStatus('Check connection');
      setError(candidate?'Release could not be confirmed. Check App Store Connect before retrying.':'Apple status is unavailable. Check the connection or open App Store Connect.');
    } finally {setWorking(false);pending.current=false}
  }
  useEffect(()=>{if(active)void check();else setConfirm(undefined)},[active]);
  useEffect(()=>{if(confirm)heading.current?.focus()},[confirm]);
  return <section className="panel phone-release" aria-label="iPhone release">
    <div className="record-nav"><h2>{testEnvironment?'Practice an iPhone release':'App Store versions'}</h2>
      <button type="button" disabled={working} onClick={()=>void check()}><RefreshCw size={15} aria-hidden/> Refresh</button></div>
    <p>{testEnvironment?'This sample shows an approved build. No Apple account or real releases are connected to TEST.':
      'After testing in TestFlight, submit the update to Apple with manual release selected. Once Apple approves it, you can release it here.'}</p>
    {working&&<p role="status">Checking with Apple…</p>}
    {error&&<p role="alert" className="message error">{error}</p>}
    {receipt&&<p role="status" className="message">{receipt}</p>}
    {!error&&!working&&!versions.length&&<p>No iPhone versions found.</p>}
    {versions.map(v=><div className="apple-row" key={v.id}>
      <div><b>V{v.version}{v.build?' · Build '+v.build:''}</b><small>{appleStatusLabel(v.state)}</small></div>
      {v.state==='PENDING_DEVELOPER_RELEASE' && v.manual && v.build && !accepted.current.has(v.id)&&
        <button type="button" className="primary" disabled={working||!!confirm} onClick={()=>setConfirm(v)}>{testEnvironment?'Try release':'Release on the App Store'}</button>}
    </div>)}
    {confirm&&<section className="apple-confirm" aria-labelledby="apple-confirm-title">
      <h3 id="apple-confirm-title" tabIndex={-1} ref={heading}>{testEnvironment?'Practise releasing':'Release'} iPhone V{confirm.version} (Build {confirm.build})?</h3>
      <p>{testEnvironment?'This will only change the sample status until you reload.':'This publishes to your selected App Store markets. Apple can’t cancel this request. The web app and member notices are separate.'}</p>
      <button type="button" onClick={()=>setConfirm(undefined)}>Cancel</button>
      <button type="button" className="primary" disabled={working} onClick={()=>void check(confirm)}>{testEnvironment?'Confirm practice release':'Confirm App Store release'}</button>
    </section>}
    {!testEnvironment&&<a href="https://appstoreconnect.apple.com/apps/6851118099/distribution" target="_blank" rel="noopener noreferrer">Open App Store Connect <ArrowUpRight size={16} aria-hidden/></a>}
  </section>;
}
