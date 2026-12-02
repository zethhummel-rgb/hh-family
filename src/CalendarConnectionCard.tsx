import {ArrowLeftRight,ArrowRight,CalendarDays,CalendarRange,ChevronDown} from 'lucide-react';
import type {ReactNode} from 'react';

export function CalendarProviderHeading({provider,compact=false}:{provider:'Google'|'Outlook';compact?:boolean}){
 const Icon=provider==='Google'?CalendarDays:CalendarRange;
 return <div className={'calendar-provider-heading'+(compact?' calendar-map-sr-only':'')}>
  <span className="calendar-provider-icon"><Icon size={20} aria-hidden="true"/></span>
  <h3>{provider==='Google'?'My Google Calendar':'Outlook Calendar'}</h3>
 </div>;
}

export function CalendarSyncSummary({destination,twoWay}:{destination:string;twoWay:boolean}){
 const DirectionIcon=twoWay?ArrowLeftRight:ArrowRight;
 return <p className="calendar-sync-summary">
  <DirectionIcon size={17} aria-hidden="true"/>
  <span><strong>{destination}</strong><small>{twoWay?'Syncing both ways':'Sharing HH events'}</small></span>
 </p>;
}

export function CalendarConnectionOptions({children,label='Connection options'}:{children:ReactNode;label?:string}){
 return <details className="calendar-connection-options">
  <summary>{label} <ChevronDown size={15} aria-hidden="true"/></summary>
  <div>{children}</div>
 </details>;
}
