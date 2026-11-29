import {MapPin} from 'lucide-react';
import {useEffect,useId,useRef,useState} from 'react';
import type {PointerEvent as ReactPointerEvent} from 'react';
import {isCurrentAuthClient,supabase} from './supabase';
import {type Venue,useSavedVenue,venueResult,VenueAttribution,savedPlaceLabel} from './venueLocation';

type Suggestion={kind:'address';address:string}|({kind:'venue'}&Venue);
type LookupState={query:string;status:'ok'|'paused'|'rate_limited'|'unavailable';suggestions:Suggestion[]};
type Props={formId:string;value:string;placeId:string|null;disabled:boolean;suggest:boolean;streetOnly:boolean;onChange:(value:string,placeId:string|null)=>void};

export default function EventLocationInput({formId,value,placeId,disabled,suggest,streetOnly,onChange}:Props){
 const listId=useId();
 const input=useRef<HTMLInputElement>(null);
 const touch=useRef<{id:number;x:number;y:number;option:HTMLLIElement}|null>(null);
 const [focused,setFocused]=useState(false),[edited,setEdited]=useState('');
 const [result,setResult]=useState<LookupState|null>(null),[active,setActive]=useState(-1);
 const [selection,setSelection]=useState<Venue|null>(null);
 const chosen=selection?.placeId===placeId?selection:null;
 const saved=useSavedVenue(placeId,!chosen);
 const venue=chosen??saved;
 const [paused,setPaused]=useState(false);
 const query=value.trim();
 const canSuggest=suggest&&!placeId&&!disabled&&focused&&query===edited&&query.length>=3&&/\p{L}/u.test(query);
 const suggestions=canSuggest&&result?.query===query?result.suggestions:[];
 const expanded=suggestions.length>0;

 useEffect(()=>{
  if(!canSuggest||paused)return;
  const abort=new AbortController();
  let current=true;
  const timer=setTimeout(async()=>{
   const client=supabase;
   try{
    const {data,error}=await client.functions.invoke('event-addresses',{body:{query,...(streetOnly?{streetOnly:true}:{})},signal:abort.signal});
    if(!current||!isCurrentAuthClient(client))return;
    if(error||!data||!['ok','paused','rate_limited','unavailable'].includes(data.status)){
     setResult({query,status:'unavailable',suggestions:[]});return;
    }
    if(data.status==='paused')setPaused(true);
    const suggestions:Suggestion[]=Array.isArray(data.venues)?
     data.venues.filter(venueResult).slice(0,5).map((venue:Venue)=>({kind:'venue',...venue})):
     Array.isArray(data.suggestions)?data.suggestions.filter((address:unknown):address is string=>typeof address==='string'&&address.length<=300)
      .slice(0,5).map((address:string)=>({kind:'address',address})):[];
    setResult({query,status:data.status,suggestions});
   }catch{
    if(current)setResult({query,status:'unavailable',suggestions:[]});
   }
  },400);
  return()=>{current=false;clearTimeout(timer);abort.abort()};
 },[canSuggest,paused,query,streetOnly]);

 function closeSuggestions(){
  touch.current=null;
  setResult(null);
  setEdited('');
  setActive(-1);
 }
 function choose(suggestion:Suggestion){
  closeSuggestions();
  if(suggestion.kind==='venue'){
   setSelection(suggestion);
   onChange(query,suggestion.placeId);
  }else{
   setSelection(null);
   onChange(suggestion.address,null);
  }
 }
 function pointerDown(event:ReactPointerEvent<HTMLLIElement>){
  if(event.button!==0||!event.isPrimary)return;
  if(event.pointerType==='touch'||event.pointerType==='pen'){
   touch.current={id:event.pointerId,x:event.screenX,y:event.screenY,option:event.currentTarget};
  }
  event.preventDefault();
 }
 function finishTouch(event:ReactPointerEvent<HTMLLIElement>,suggestion?:Suggestion){
  const start=touch.current;
  if(!start||start.id!==event.pointerId)return;
  touch.current=null;
  // A tap can blur the input before Safari dispatches a click. Keep the
  // suggestions mounted until the finger is lifted or the scroll is cancelled.
  const tapped=suggestion&&start.option===event.currentTarget
   &&Math.hypot(event.screenX-start.x,event.screenY-start.y)<=12;
  if(tapped){
   setFocused(false);
   choose(suggestion);
   input.current?.blur();
  }else if(document.activeElement!==input.current){
   setFocused(false);
   closeSuggestions();
  }
 }

 return <div className="event-location">
  <label className="event-location-input">
   <MapPin size={17} aria-hidden="true"/>
   <input ref={input} form={formId} aria-label="Location (optional)" disabled={disabled} readOnly={!!placeId} maxLength={300} value={venue?.name??(placeId?savedPlaceLabel:value)}
    autoComplete="off" placeholder="Add location" role={suggest?'combobox':undefined} aria-autocomplete={suggest?'list':undefined}
    aria-expanded={suggest?expanded:undefined} aria-controls={expanded?listId:undefined}
    aria-activedescendant={expanded&&active>=0?listId+'-'+active:undefined}
    onFocus={()=>setFocused(true)} onBlur={()=>{if(!touch.current){setFocused(false);closeSuggestions()}}}
    onChange={event=>{onChange(event.target.value,null);setEdited(event.target.value.trim());setResult(null);setActive(-1);setSelection(null)}}
    onKeyDown={event=>{
     if(!expanded||event.nativeEvent.isComposing)return;
     if(event.key==='Escape'){
      event.preventDefault();event.stopPropagation();closeSuggestions();
     }else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      setActive(index=>event.key==='ArrowDown'?(index+1)%suggestions.length:(index<=0?suggestions.length-1:index-1));
     }else if(event.key==='Enter'){
      event.preventDefault();if(active>=0)choose(suggestions[active]);
     }
    }}/>
  </label>
  {placeId&&<div className="event-address-options event-venue-preview">
   {venue&&<span className="event-venue-label"><span>{venue.address}</span><VenueAttribution/></span>}
   <button type="button" disabled={disabled} className="text-button" onClick={()=>{
    setSelection(null);closeSuggestions();onChange(value,null);input.current?.focus();input.current?.select();
   }}>Change location</button>
  </div>}
  {expanded&&<div className="event-address-options">
   <ul id={listId} role="listbox" aria-label="Suggested locations">
    {suggestions.map((suggestion,index)=><li key={suggestion.kind==='venue'?suggestion.placeId:suggestion.address}
     id={listId+'-'+index} role="option" aria-selected={index===active}
     onPointerDown={pointerDown} onPointerUp={event=>finishTouch(event,suggestion)}
     onPointerCancel={event=>finishTouch(event)} onClick={()=>choose(suggestion)}>
     {suggestion.kind==='venue'?<span className="event-venue-label"><strong>{suggestion.name}</strong><span>{suggestion.address}</span></span>:suggestion.address}
    </li>)}
   </ul>
   <p><VenueAttribution/></p>
  </div>}
  {paused&&focused&&<p className="field-help event-address-help" role="status">Address suggestions are paused until next month. You can type the location.</p>}
  {!paused&&canSuggest&&result?.query===query&&result.status==='rate_limited'&&<p className="field-help event-address-help" role="status">Try suggestions again in a moment, or type the location.</p>}
 </div>;
}
