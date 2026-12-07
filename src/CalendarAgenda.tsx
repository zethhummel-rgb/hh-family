import {dateObj,eventDate,eventEndDate,eventTime,TIME_ZONE,type FamilyEvent} from './calendarData';
import PeopleDots from './PeopleDots';
import {EventLocationLabel} from './venueLocation';
import type {PersonProfile} from './people';
import type {CalendarHoliday} from './calendarHolidays';
import type {CalendarView} from './householdNavigation';

const fullDate = new Intl.DateTimeFormat('en-CA', {weekday:'long', month:'long', day:'numeric', year:'numeric'});
const weekday = new Intl.DateTimeFormat('en-CA', {weekday:'short'});
const month = new Intl.DateTimeFormat('en-CA', {month:'short'});

/** An event ending at midnight belongs to the preceding day only. */
export function eventsOnDay(events:FamilyEvent[],date:string){
 return events.filter(e=>eventDate(e)<=date&&eventEndDate(e)>=date)
  .sort((a,b)=>Number(b.all_day)-Number(a.all_day)||a.starts_at.localeCompare(b.starts_at)||a.title.localeCompare(b.title));
}
export function agendaTime(event:FamilyEvent,date:string){
 if(event.all_day||eventDate(event)===date)return eventTime(event);
 return eventEndDate(event)===date?'Until '+new Intl.DateTimeFormat('en-CA',{timeZone:TIME_ZONE,hour:'numeric',minute:'2-digit'}).format(new Date(event.ends_at)):'Continues';
}
type AgendaView = Exclude<CalendarView, 'Month'>;
const layouts = {
 'Agenda': {className:'', label:'Agenda calendar'},
 '3 Day': {className:'three-day-agenda', label:'Three day calendar'},
 '7 Day': {className:'seven-day-agenda', label:'Seven day calendar'},
} satisfies Record<AgendaView, {className:string; label:string}>;

type AgendaProps = {
 dates:string[]; events:FamilyEvent[]; profiles:PersonProfile[]; today:string; view:AgendaView;
 filtered:boolean; pending:boolean; holidayOn:(date:string)=>CalendarHoliday|undefined;
 onEdit:(event:FamilyEvent)=>void; onOpenDay:(date:string)=>void;
};

export default function CalendarAgenda({dates,events,profiles,today,view,filtered,pending,holidayOn,onEdit,onOpenDay}:AgendaProps){
 const days = dates.map(date => {
  const day = dateObj(date);
  return {date, label:fullDate.format(day), weekday:weekday.format(day), number:day.getDate(), month:month.format(day), items:eventsOnDay(events,date), holiday:holidayOn(date)};
 });
 const rows = days.map(({date,label,weekday,number,month,items,holiday}) => (
  <section key={date} className={'agenda-day'+(date===today?' is-today':'')} aria-label={label} data-date={date}>
   <h3 className="agenda-day-date"><span>{weekday}</span><b>{number}</b><small>{month}</small>{date===today&&<em>Today</em>}</h3>
   <div className="agenda-day-events">{holiday&&<p className="calendar-holiday agenda-holiday">{holiday.name}</p>}{items.map(event=><button key={event.id} className="agenda-event" onClick={()=>onEdit(event)}>
    <span className="agenda-event-time">{agendaTime(event,date)}</span>
    <span className="agenda-event-copy"><b>{event.title}</b><span className="agenda-event-meta"><PeopleDots event={event} profiles={profiles}/>{(event.location||event.location_place_id)&&<EventLocationLabel className="agenda-event-location" text={event.location} placeId={event.location_place_id}/>}</span></span>
   </button>)}{!pending&&!items.length&&!holiday&&<p className="agenda-no-plans">{filtered?'No matching plans':'No plans'}</p>}</div>
  </section>
 ));
 const layout = layouts[view];
 return <div className={`compact-agenda ${layout.className}`.trim()} role="group" aria-label={layout.label}>
  {view==='7 Day' ? <>
   <div className="calendar-week-strip" role="group" aria-label="Open a day">
    {days.map(({date,label,weekday,number,items,holiday}) => {
     const count = pending ? '' : `, ${items.length} ${items.length===1?'event':'events'}`;
     return <button key={date} type="button" aria-label={`View ${label}${count}${holiday?', '+holiday.name:''}`}
       aria-current={date===today?'date':undefined} aria-haspopup="dialog" onClick={()=>onOpenDay(date)}>
       <span>{weekday}</span><b>{number}</b>
       <i aria-hidden="true" className={items.length||holiday?'has-plans':''}/>
     </button>;
    })}
   </div>
   <div className="calendar-week-days">{rows}</div>
  </> : rows}
 </div>;
}
