import {calendarReminders} from '../event-reminders/logic.ts';
import type {NativeEvent} from './native.ts';

const reminderProperty='hh_popup_minutes';
type GoogleEventReminders = {useDefault?: boolean; overrides?: {method?: string; minutes?: number}[]};
type GoogleReminderFields = {
 reminders?: GoogleEventReminders;
 extendedProperties?: {private?: Record<string,string|null>};
};

function signature(minutes: number[]) {
 return [...minutes].sort((a,b)=>a-b).join(',');
}

// Only claim Google defaults. A custom Google setting always takes precedence,
// including a manual change made after HH began mirroring the alert times.
export function googleAlertPatch(event:NativeEvent,remote:GoogleReminderFields|null|undefined,enabled:boolean) {
 const previous=remote?.extendedProperties?.private?.[reminderProperty];
 const overrides=remote?.reminders?.overrides??[];
 const managed=Boolean(previous&&remote?.reminders?.useDefault===false&&
  overrides.every(entry=>entry.method==='popup'&&Number.isInteger(entry.minutes))&&
  signature(overrides.map(entry=>entry.minutes!))===previous);
 const useDefault=remote?.reminders?.useDefault!==false&&!overrides.length;
 const minutes=enabled&&!event.all_day
  ?calendarReminders([event]).map(reminder=>reminder.reminder_minutes!)
  :[];
 if((managed||useDefault)&&minutes.length){
  const desired=signature(minutes);
  if(desired===previous&&managed)return {};
  return {reminders:{useDefault:false,overrides:minutes.map(minutes=>({method:'popup',minutes}))},
   privateProperties:{[reminderProperty]:desired}};
 }
 if(previous)return {
  ...(managed?{reminders:{useDefault:true,overrides:[]}}:{}),
  privateProperties:{[reminderProperty]:null},
 };
 return {};
}
