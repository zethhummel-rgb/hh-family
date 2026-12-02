import {createContext,useCallback,useContext,useEffect,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {ArrowDownUp,ArrowDown,CalendarDays,CalendarRange,House} from 'lucide-react';

type Provider='google'|'outlook';
type Status='Checking…'|'Couldn’t check'|'Not connected'|'Two-way sync'|'One-way copy'|'Finish setup'|'Preparing sync…'|'Reconnect needed'|'Sync needs attention'|'Unavailable';
type Slots=Record<Provider,HTMLDivElement|null>;
type MapContext={slots:Slots;setStatus:(provider:Provider,status:Status)=>void};
const SyncMapContext=createContext<MapContext|null>(null);

export function useCalendarMapProvider(provider:Provider,status:Status){
 const map=useContext(SyncMapContext);
 const setStatus=map?.setStatus;
 useEffect(()=>setStatus?.(provider,status),[provider,setStatus,status]);
 return map;
}

export function CalendarMapAction({slot,children}:{slot:HTMLDivElement|null|undefined;children:ReactNode}){
 return slot?createPortal(children,slot):null;
}

export default function CalendarSyncMap({children}:{children:ReactNode}){
 const [statuses,setStatuses]=useState<Record<Provider,Status>>({google:'Checking…',outlook:'Checking…'});
 const [googleSlot,setGoogleSlot]=useState<HTMLDivElement|null>(null);
 const [outlookSlot,setOutlookSlot]=useState<HTMLDivElement|null>(null);
 const setStatus=useCallback((provider:Provider,status:Status)=>{
  setStatuses(current=>current[provider]===status?current:{...current,[provider]:status});
 },[]);
 return <SyncMapContext.Provider value={{slots:{google:googleSlot,outlook:outlookSlot},setStatus}}>
  <section className="calendar-sync-map" aria-labelledby="calendar-sync-map-title">
   <span className="calendar-map-home"><House size={19} aria-hidden="true"/></span>
   <h3 id="calendar-sync-map-title">Family calendar</h3>
   <div className="calendar-map-branches">
    <CalendarMapBranch provider="google" status={statuses.google} actionRef={setGoogleSlot}/>
    <CalendarMapBranch provider="outlook" status={statuses.outlook} actionRef={setOutlookSlot}/>
   </div>
  </section>
  {children}
 </SyncMapContext.Provider>;
}

function CalendarMapBranch({provider,status,actionRef}:{provider:Provider;status:Status;actionRef:(slot:HTMLDivElement|null)=>void}){
 const Icon=provider==='google'?CalendarDays:CalendarRange;
 const Direction=status==='Two-way sync'?ArrowDownUp:status==='One-way copy'?ArrowDown:null;
 return <div className={'calendar-map-branch calendar-map-'+provider}>
  <span className="calendar-map-junction" data-linked={Boolean(Direction)} aria-hidden="true">{Direction&&<Direction size={13}/>}</span>
  <span className="calendar-map-provider-icon"><Icon size={17} aria-hidden="true"/></span>
  <strong>{provider==='google'?'Google Calendar':'Outlook Calendar'}</strong>
  <span className="calendar-map-status">{status}</span>
  <div className="calendar-map-action" ref={actionRef}/>
 </div>;
}
