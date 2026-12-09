const validId=(id:unknown):id is string=>typeof id==='string'&&(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)||id==='child:holt');
export function encodePersonIds(value:unknown){if(!Array.isArray(value)||value.length>20||value.some(id=>!validId(id)))throw Error('Choose up to 20 people from your household.');return JSON.stringify(Array.from(new Set(value)))}
export function decodePersonIds(value:unknown):string[]|undefined{if(typeof value!=='string'||value.length>1024)return undefined;try{const ids=JSON.parse(value);return JSON.parse(encodePersonIds(ids))}catch{return undefined}}

type GoogleTitleEvent = {summary?: string; extendedProperties?: {private?: Record<string,string|null>}};
type Assignment = {person: string; person_ids?: string[] | null};
const titleKey = 'hh_family_title_suffix';
const separator = ' – ';

export function googleNameDirectory(members: {user_id:string; display_name:string}[], people: {id:string; display_name:string; linked_user_id:string|null}[]) {
 const directory = new Map<string,{id:string;name:string}>();
 for (const member of members) directory.set(member.user_id,{id:member.user_id,name:member.display_name});
 for (const profile of people) {
  const linked = profile.linked_user_id && directory.get(profile.linked_user_id);
  directory.set(profile.id,linked || {id:profile.id,name:profile.display_name});
 }
 return directory;
}

export function googleAssignmentLabel(event:Assignment, directory:ReturnType<typeof googleNameDirectory>):string {
 const ids = event.person_ids;
 if (!ids?.length) {
  if (event.person === 'Unassigned') return '';
  if (Array.isArray(ids) || !event.person || event.person.toLowerCase()==='everyone') return 'Everyone';
  return event.person.trim();
 }
 const unique = new Map<string,string>();
 for (const id of ids) {
  const profile = directory.get(id);
  unique.set(profile?.id ?? id,profile?.name || 'Family member');
 }
 const names = [...unique.values()];
 const join = (labels:string[]) => labels.length<2 ? labels[0] : labels.slice(0,-1).join(', ')+' & '+labels.at(-1);
 // Google limits one extended property to 1024 bytes. Keep complete names even for unusually large families.
 for(let count=names.length;count>0;count--) {
  const label = count===names.length ? join(names) : names.slice(0,count).join(', ')+' +'+(names.length-count);
  if(new TextEncoder().encode(separator+label).length<=1024) return label;
 }
 return 'Family members';
}

export function originalGoogleTitle(event:GoogleTitleEvent) {
 const title=event.summary, suffix=event.extendedProperties?.private?.[titleKey];
 return typeof title==='string' && typeof suffix==='string' && suffix.startsWith(separator)
  && suffix.length>separator.length && title.length>suffix.length && title.endsWith(suffix)
  ? title.slice(0,-suffix.length) : title;
}

// Only remove text that HH marked as its own. A hand-written title can contain any number of dashes.
export function googleTitleDecoration(title:string,label:string,remote?:GoogleTitleEvent|null) {
 const old=remote?.extendedProperties?.private?.[titleKey];
 const suffix=label ? separator+label : '';
 const owned=suffix && !title.endsWith(suffix) ? suffix : '';
 const privateProperties = owned ? {[titleKey]:owned} : old ? {[titleKey]:null} : {};
 return {summary:title+owned,privateProperties};
}
