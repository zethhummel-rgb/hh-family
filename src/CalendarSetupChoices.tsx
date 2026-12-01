import {ArrowRight,CalendarPlus,RefreshCw} from 'lucide-react';
import {useId} from 'react';

export default function CalendarSetupChoices({onChoose,disabled}:{
 onChoose:(calendar:'new'|'existing')=>void;disabled:boolean;
}){
 const id=useId();
 const description='Add, edit, or delete events in either app.';
 const options=[
  {
   calendar:'new' as const,Icon:CalendarPlus,
   title:'Create an HH calendar in Google',
   description:'Send your HH plans to a new calendar in Google.'
  },
  {
   calendar:'existing' as const,Icon:RefreshCw,
   title:'Use an existing Google calendar',
   description:'Share events from a calendar you already use.'
  }
 ];
 return <div className="calendar-setup-options" role="group" aria-label="Two-way Google Calendar sync" aria-describedby={id}>
  <p className="calendar-provider-lede" id={id}><strong>Two-way sync.</strong> {description}</p>
  {options.map(({calendar,Icon,title,description})=><button type="button" className="calendar-setup-option"
   key={calendar} aria-labelledby={id+calendar} aria-describedby={id+calendar+'-description'} disabled={disabled} onClick={()=>onChoose(calendar)}>
   <Icon size={19} aria-hidden="true"/>
   <span><strong id={id+calendar}>{title}</strong><small id={id+calendar+'-description'}>{description}</small></span>
   <ArrowRight size={17} aria-hidden="true"/>
  </button>)}
  <details className="calendar-connection-help"><summary>What gets shared?</summary>
   <p>Eligible events added in Google are shared with your HH household. They can also appear on Outlook calendars connected by you or another household member.</p>
   <a href="./privacy.html#calendar-sharing" target="_blank" rel="noopener noreferrer">Calendar sharing and privacy</a>
  </details>
 </div>;
}
