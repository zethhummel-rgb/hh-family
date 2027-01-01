import {useEffect, useState} from 'react';
import {RefreshCw} from 'lucide-react';
import type {GetAdminClient} from './api';

const steps = {
  visit: 'Website visits',
  demo_open: 'Opened the demo',
  demo_use: 'Tried a feature',
  demo_invite: 'Tapped an invite link',
  request_open: 'Opened the form',
  request_start: 'Started filling it in',
  request_sent: 'Request sent',
};
type Step = keyof typeof steps;
type Counts = Partial<Record<Step, number>>;
type Day = {day: string; counts: Counts};
const date = new Intl.DateTimeFormat('en-CA', {timeZone: 'UTC', month: 'short', day: 'numeric'});
const shortDate = (day: Day) => date.format(new Date(day.day + 'T00:00:00Z'));
const format = (n: number) => n.toLocaleString('en-CA');

function Breakdown({title, description, items, total}: {
  title: string; description: string; items: Step[]; total: (step: Step) => number;
}) {
  const largest = Math.max(1, ...items.map(total));
  return <section className="panel stats-breakdown" aria-label={title}>
    <h2>{title}</h2>
    <dl>{items.map(key => <div key={key}>
      <dt>{steps[key]}</dt><dd data-step={key}>{format(total(key))}</dd>
      <div className="stats-track" aria-hidden="true"><i style={{width: (100 * total(key) / largest) + '%'}} /></div>
    </div>)}</dl>
    <p>{description}</p>
  </section>;
}

export default function WebsiteStats({getClient}: {getClient: GetAdminClient}) {
  const [days, setDays] = useState<Day[]>();
  const [period, setPeriod] = useState(7);
  const [metric, setMetric] = useState<Step>('visit');
  const [refresh, setRefresh] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const client = await getClient();
        const {data, error} = await client.rpc('hh_admin_website_stats');
        if (error || !Array.isArray(data) || data.length !== 30 ||
          !data.every(row => /^\d{4}-\d{2}-\d{2}$/.test(row?.day) && row.counts &&
            Object.values(row.counts).every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0))) {
          throw new Error('Report unavailable');
        }
        if (active) setDays(data);
      } catch {
        if (active) setFailed(true);
      }
    }
    void read();
    return () => {active = false};
  }, [getClient, refresh]);
  const selected = days?.slice(0,period) ?? [];
  const total = (key: Step) => selected.reduce((sum,row) => sum + (row.counts[key] ?? 0), 0);
  const peak = Math.max(1, ...selected.map(row => row.counts[metric] ?? 0));
  return <div className="site-stats">
    <div className="stats-toolbar">
      <div role="group" aria-label="Reporting period">
        {[1,7,30].map(n => <button key={n} type="button" aria-pressed={period === n} onClick={() => setPeriod(n)}>
          {n === 1 ? 'Today' : n + ' days'}
        </button>)}
      </div>
      <button type="button" aria-label="Refresh website stats" disabled={!days && !failed}
        onClick={() => {setDays(undefined); setFailed(false); setRefresh(n => n+1)}}>
        <RefreshCw size={16} aria-hidden="true" /><span>Refresh</span>
      </button>
    </div>
    {failed ? <p role="alert" className="message error">Website stats couldn’t load. Refresh to try again.</p>
      : !days ? <p role="status">Loading website stats…</p> : <>
      <section className="panel stats-summary" aria-live="polite">
        <div><h2>Website visits</h2>
          <p>{period > 1 && shortDate(selected[period-1]) + ' – '}{shortDate(selected[0])} · Eastern time</p></div>
        <strong data-step="visit">{format(total('visit'))}</strong>
      </section>
      {!selected.some(row => Object.keys(row.counts).length > 0) &&
        <p role="status">No activity recorded for these dates yet.</p>}
      <div className="stats-pair">
        <Breakdown title="Maple House demo" total={total} items={['demo_open','demo_use','demo_invite']}
          description="Trying a feature means using a demo control. Invite taps include every invitation link in the demo." />
        <Breakdown title="Invitation form" total={total} items={['request_open','request_start','request_sent']}
          description="Includes people who went straight to the form. Sent means HH confirmed the request." />
      </div>
      {period > 1 && <details className="panel stats-history">
        <summary>Daily breakdown</summary>
        <label>Show daily totals for
          <select value={metric} onChange={e => setMetric(e.target.value as Step)}>
            {Object.entries(steps).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <ol>{selected.map(row => <li key={row.day}>
          <time dateTime={row.day}>{shortDate(row)}</time>
          <span className="stats-track" aria-hidden="true"><i style={{width: (100*(row.counts[metric] ?? 0)/peak)+'%'}} /></span>
          <b>{format(row.counts[metric] ?? 0)}</b>
        </li>)}</ol>
      </details>}
      <p className="stats-note">Each step counts once per browser tab per day. Totals are estimates. Tabs can skip steps or block counting. No names, email addresses or demo entries are stored in these stats.</p>
    </>}
  </div>;
}
