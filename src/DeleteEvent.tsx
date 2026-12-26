import {useRef, useState} from 'react';
import {Trash2} from 'lucide-react';
import ChoiceDialog from './ChoiceDialog';
import {eventDateLabel, eventTime, type FamilyEvent} from './calendarData';
import './delete-event.css';

type Props = {
  event: FamilyEvent;
  disabled?: boolean;
  compact?: boolean;
  unsaved?: boolean;
  onDelete: (event: FamilyEvent) => Promise<void>;
  onClose: () => void;
};

// The editor loads the series master only after the user selects "The whole series".
// Never turn a missing occurrence identifier into permission to delete a series.
export default function DeleteEvent({event, disabled, compact, unsaved, onDelete, onClose}: Props) {
  const [step, setStep] = useState<'ask'|'confirm'|'deleting'|'error'>();
  const [error,setError] = useState('');
  const pending = useRef(false);
  const series = !event.series_id && !!event.recurrence?.length;
  const one = !series && (event.recurring || !!event.series_id);
  const scope = series ? 'whole series' : one ? 'this occurrence' : 'event';
  const cancel = () => { if (!pending.current) setStep(undefined); };

  async function remove() {
    if (pending.current || disabled || step !== 'confirm') return;
    pending.current = true;
    setStep('deleting');
    try {
      await onDelete(event);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the event. Refresh your calendar and try again.');
      setStep('error');
    } finally {
      pending.current = false;
    }
  }

  return <>
    <button className={compact?'event-quick-delete day-trash':'event-quick-delete'} type="button"
      aria-label={compact?'Delete '+scope+' · '+event.title+' · '+eventTime(event):undefined}
      title={compact?'Delete '+scope:undefined} disabled={disabled} onClick={()=>setStep('ask')}>
      <Trash2 size={compact?18:17} aria-hidden/>{!compact&&'Delete '+scope}
    </button>
    {step && <ChoiceDialog key={step} title={step==='error'?'Couldn’t delete':step==='deleting'?'Deleting…':step==='confirm'?'Confirm deletion':'Delete '+scope+'?'}
        onCancel={cancel} actions={step==='error'?[{label:'Close',run:cancel}]:[
          {label:'Keep event',run:cancel,disabled:pending.current},
          step==='ask'?{label:'Continue',run:()=>setStep('confirm'),primary:true}:
          {label:step==='deleting'?'Deleting…':'Yes, delete '+scope,run:()=>void remove(),danger:true,disabled:pending.current||disabled}
        ]}>
      <p className="event-to-remove"><strong>{event.title}</strong><br/>{eventDateLabel(event)}{!event.all_day && ' · '+eventTime(event)}</p>
      {step==='error'?<p role="alert">{error}</p>:step==='deleting'?<p role="status">Updating your family calendar…</p>:<>
        <p>{series?'Every date in this series will be removed for everyone.':one?'Only this date will be removed for everyone. Other dates will stay.':'This will remove the event from your shared calendar for everyone.'}</p>
        {unsaved && <p>Unsaved edits will be lost.</p>}
        {step==='confirm' && <p><strong>This can’t be undone.</strong></p>}
      </>}
    </ChoiceDialog>}
  </>;
}
