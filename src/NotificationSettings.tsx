import {useEffect,useRef,useState} from 'react';
import {Bell,BellOff,Check} from 'lucide-react';
import {bundledIOS} from './appAddress';
import {enableDevicePush,needsHomeScreen,preparePush,pushRequest,pushSupported} from './push';
export default function NotificationSettings({householdId,userId,setup=false,onEnabling,onEnabledChange}:{householdId:string;userId:string;setup?:boolean;onEnabling?:(busy:boolean)=>void;onEnabledChange?:(enabled:boolean)=>void}){
 const [registration,setRegistration]=useState<ServiceWorkerRegistration|null>(null),[publicKey,setPublicKey]=useState(''),[enabled,setEnabled]=useState(false),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const enabling=useRef(false);
 const homeScreen=needsHomeScreen(),supported=pushSupported();
 const denied=typeof Notification!=='undefined'&&Notification.permission==='denied';
 useEffect(()=>{let active=true;
  if(!supported||homeScreen){setLoading(false);return}
  (async()=>{try{const r=await preparePush(),s=await r.pushManager.getSubscription(),status=await pushRequest('status',householdId,{endpoint:s?.endpoint||''});if(active){setRegistration(r);setPublicKey(status.publicKey||'');const isEnabled=!!status.enabled&&Notification.permission==='granted';setEnabled(isEnabled);onEnabledChange?.(isEnabled)}}catch(e){if(active)setError(e instanceof Error?e.message:'Could not load notifications.')}finally{if(active)setLoading(false)}})();
  return()=>{active=false};
 },[householdId,userId,supported,homeScreen,onEnabledChange]);
 if(bundledIOS)return <section className="notification-settings"><h3>Reminders on iPhone</h3><p>Keep the HH web app on your Home Screen for alerts. This iPhone preview shares your reminders but can’t send push notifications yet.</p></section>;
 async function enable(){
  if(!registration||!publicKey||enabling.current)return;
  enabling.current=true;setBusy(true);onEnabling?.(true);setError('');setNotice('');
  try{
   // Called directly from the tap, with the registration and key prepared in advance.
   await enableDevicePush(registration,publicKey,householdId,userId);setEnabled(true);setNotice('Reminders are enabled on this device.');onEnabledChange?.(true);
  }catch(e){setError(Notification.permission==='denied'?'Notifications are blocked. Allow HH in your device’s notification settings, then reopen the app.':e instanceof Error?e.message:'Could not enable notifications.')}finally{enabling.current=false;setBusy(false);onEnabling?.(false)}
 }
 async function disable(){setBusy(true);setError('');setNotice('');try{const s=await registration?.pushManager.getSubscription();if(s){await s.unsubscribe();await pushRequest('unsubscribe',householdId,{endpoint:s.endpoint})}setEnabled(false);setNotice('Reminders are off on this device.')}catch(e){setError(e instanceof Error?e.message:'Could not turn off reminders.')}finally{setBusy(false)}}
 return <section className="notification-settings">{!setup&&<><div className="notification-heading"><Bell size={19}/><h3>Notifications</h3></div><p>A gentle nudge, even when HH is closed. Each person enables their own devices.</p></>}{homeScreen?<p className="setup-note">On your iPhone or iPad, open HH in Safari, tap Share → Add to Home Screen. Open it from the new icon, then enable notifications here.</p>:!supported?<p className="field-help">This browser doesn’t support push notifications. Open HH in a current supported browser.</p>:<>{enabled?<><span className="notification-state"><Check size={14}/>Enabled on this device</span>{!setup&&<div className="notification-actions"><button type="button" className="button soft" disabled={busy} onClick={async()=>{setBusy(true);setError('');setNotice('');try{const s=await registration?.pushManager.getSubscription();if(!s)throw Error('Enable notifications again on this device.');await pushRequest('test',householdId,{endpoint:s.endpoint});setNotice('Test sent. Check your notifications.')}catch(e){setError(e instanceof Error?e.message:'Could not send test.')}finally{setBusy(false)}}}>Send a test</button><button type="button" className="text-button" disabled={busy} onClick={disable}><BellOff size={14}/>Turn off</button></div>}</>:<button type="button" className={setup?"button primary":"button soft"} disabled={loading||busy||denied||!registration||!publicKey} onClick={enable}><Bell size={16}/>{loading?'Getting ready…':busy?'Enabling…':'Enable notifications'}</button>}{!loading&&!denied&&!error&&!publicKey&&<p className="field-help">Notifications aren’t available right now. You can try again in Settings → Notifications.</p>}{denied&&!enabled&&<p className="field-help">Allow HH in your device’s notification settings, then reopen the app.</p>}</>}{!setup&&<p className="field-help">Calendar events notify 30 minutes before by default. Edit an event to turn its 30-minute notification off or add another reminder, or set a notification time in To Do & Reminders. Tagged people receive it; Reminders for family members without a login go to the household.</p>}{error&&<p className="error" role="alert">{error}</p>}{!setup&&notice&&<p role="status" className="field-help">{notice}</p>}</section>
}
