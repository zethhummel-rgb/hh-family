import {lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowUpRight, Bell, MessageSquare, PackageCheck, Palette, Star, Ticket, Users} from 'lucide-react';
import {testEnvironment} from '../config';
import {appReleaseVersion} from '../releaseVersion';
import {
  createPilotInvitation, familyAppUrl, getAdminStatus, getDashboard,
  nudgePilotInvitation, pilotInvitationUrl, sendPilotInvitation,
  type AdminClient, type DashboardSnapshot, type GetAdminClient, type PilotInvitation, type PilotRemoval,
} from './api';
import ContentPanel from './ContentPanel';
import Inbox from './Inbox';
import './styles.css';

const logo = new URL('./icons/hh-192.png', familyAppUrl).href;
const SharedSession = lazy(() => import('./SharedSession'));
const ReleasePanel = lazy(() => import('./ReleasePanel'));
const AdminHouseholds = lazy(() => import('../AdminHouseholds'));
type Factor = {id: string; type: 'totp' | 'phone'; qr?: string; secret?: string};
type Receipt = {email: string; token: string; delivery: 'sending' | 'sent' | 'unconfirmed' | 'preview'};

function CheckingAccess() {
  return <main className="auth-card"><p role="status">Checking admin access…</p></main>;
}

function HHAdmin() {
  return <>
    <header className="masthead">
      <div className="shell masthead-inner">
        <div className="brand"><img src={logo} alt="" width="35" height="35" /><span>HH Admin</span></div>
        {testEnvironment && <span className="environment">TEST</span>}
        <span className="admin-version" aria-label={`App version ${appReleaseVersion}`}>{appReleaseVersion}</span>
        <a className="home-link" href={familyAppUrl.href}>Open HH <ArrowUpRight size={15} aria-hidden="true" /></a>
      </div>
    </header>
    <Suspense fallback={<CheckingAccess />}>
      <SharedSession verify={({userId, client, recheck}) => <VerifyAdmin key={userId} client={client} onVerified={recheck} />}>
        {({userId, getClient}) => <AdminWorkspace key={userId} getClient={getClient} />}
      </SharedSession>
    </Suspense>
  </>;
}

function AuthCard({title, children}: {title: string; children: ReactNode}) {
  return <main className="auth-card"><h1>{title}</h1>{children}</main>;
}

function VerifyAdmin({client, onVerified}: {client: AdminClient; onVerified: () => Promise<void>}) {
  const [factor, setFactor] = useState<Factor>();
  const [factorsLoaded, setFactorsLoaded] = useState(false);
  const [challengeId, setChallengeId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadFactors() {
    setError('');
    const {data, error} = await client.auth.mfa.listFactors();
    if (error) {
      setError('Your verification methods could not be loaded. Try again.');
      return;
    }
    const existing = data.totp[0] ?? data.phone?.[0];
    if (existing) setFactor({id: existing.id, type: existing.factor_type});
    setFactorsLoaded(true);
  }

  useEffect(() => {void loadFactors();}, []);

  async function setUp() {
    setBusy(true);
    setError('');
    try {
      const {data, error} = await client.auth.mfa.enroll({factorType: 'totp', issuer: 'HH Admin'});
      if (error) throw error;
      setFactor({id: data.id, type: 'totp', qr: data.totp.qr_code, secret: data.totp.secret});
    } catch {
      setError('Authenticator setup could not be started. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function textCode() {
    if (!factor) return;
    setError('');
    setBusy(true);
    try {
      const {data, error} = await client.auth.mfa.challenge({factorId: factor.id});
      if (error) throw error;
      setChallengeId(data.id);
    } catch {
      setError('A verification code could not be sent. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factor) return;
    setError('');
    setBusy(true);
    const code = String(new FormData(event.currentTarget).get('code')).trim();
    try {
      const result = factor.type === 'phone'
        ? await client.auth.mfa.verify({factorId: factor.id, challengeId, code})
        : await client.auth.mfa.challengeAndVerify({factorId: factor.id, code});
      if (result.error) throw Error('That code could not be verified. Try a fresh code.');
      await onVerified();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Verification could not be completed.');
    } finally {
      setBusy(false);
    }
  }

  return <AuthCard title="Verify your sign-in">
    {!factorsLoaded && !error && <p role="status">Loading verification methods…</p>}
    {!factorsLoaded && error && <button type="button" onClick={() => void loadFactors()}>Retry</button>}
    {factorsLoaded && !factor && <>
      <p>Set up an authenticator app to protect your admin account.</p>
      <button type="button" className="primary" disabled={busy} onClick={() => void setUp()}>Set up authenticator</button>
    </>}
    {factor?.qr && <>
      <p>Scan this code with your authenticator app. Then enter the six-digit code it shows.</p>
      <img className="qr" alt="Authenticator setup code" width="180" height="180" src={
        factor.qr.startsWith('data:image/svg+xml;utf-8,')
          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(factor.qr.slice('data:image/svg+xml;utf-8,'.length))}`
          : factor.qr.startsWith('data:image/svg+xml,') ? factor.qr : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(factor.qr)}`
      } />
      <details><summary>Enter the setup key manually</summary><code>{factor.secret}</code></details>
    </>}
    {factor && !factor.qr && <p>{factor.type === 'phone' ? 'Request a code from your saved verification phone.' : 'Enter the six-digit code from your authenticator app.'}</p>}
    {factor?.type === 'phone' && <button type="button" disabled={busy} onClick={() => void textCode()}>{challengeId ? 'Send another code' : 'Text a code'}</button>}
    {factor && (factor.type === 'totp' || challengeId) && <form onSubmit={verify}>
      <label>Verification code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
      <button className="primary" disabled={busy}>Verify</button>
    </form>}
    {error && <p className="message error" role="alert">{error}</p>}
    <a className="return-link" href={familyAppUrl.href}>Back to HH</a>
  </AuthCard>;
}

const formatDate = new Intl.DateTimeFormat('en-CA', {dateStyle: 'medium', timeStyle: 'short'});
const showDate = (value: string) => formatDate.format(new Date(value));
type InviteStatus = 'Pending' | 'Accepted' | 'Expired';
type RequestStatus = InviteStatus | 'New';
const requestFilters = ['All', 'Needs invitation', 'Pending', 'Accepted'] as const;
const needsInvitation = (status: RequestStatus) => status === 'New' || status === 'Expired';
function invitationStatus(invite: PilotInvitation): InviteStatus {
  if (invite.used_at) return 'Accepted';
  return Date.parse(invite.expires_at) > Date.now() ? 'Pending' : 'Expired';
}

function Status({value}: {value: RequestStatus}) {
  return <span className={`status ${value.toLowerCase()}`}>{value}</span>;
}

const emailStatus: Record<string, string> = {sent: 'Email submitted', sending: 'Email sending', failed: 'Email unconfirmed'};

const adminViews = [
  {id: 'pilot', label: 'Pilot access', icon: Ticket, description: 'Review requests to join HH and track household invitations.'},
  {id: 'households', label: 'Manage households', icon: Users, description: 'Review pilot households and see when they last used HH.'},
  {id: 'notices', label: 'Notices & updates', icon: Bell, description: 'Preview and publish pop-ups that members see when they open HH.'},
  {id: 'palettes', label: 'Seasonal palettes', icon: Palette, description: 'Choose which seasonal and holiday themes members can use and when.'},
  {id: 'feedback', label: 'Feedback & ideas', icon: MessageSquare, description: 'Read feedback and ideas submitted by members.'},
  {id: 'ratings', label: 'App ratings', icon: Star, description: 'Manage the rating prompt and review responses.'},
  {id: 'releases', label: 'Releases', icon: PackageCheck, description: 'Review approved builds and prepare their app update announcements.'},
] as const;
type AdminView = typeof adminViews[number]['id'];

function AdminWorkspace({getClient}: {getClient: GetAdminClient}) {
  const [view, setView] = useState<AdminView>('pilot');
  const [contentView, setContentView] = useState<'notices' | 'palettes'>();
  const [releaseOpened, setReleaseOpened] = useState(false);
  const [error, setError] = useState('');
  const activeView = adminViews.find((tab) => tab.id === view) ?? adminViews[0];
  return <main className="shell dashboard">
    <header className="dashboard-header">
      <div className="dashboard-heading">
        <div>
          <h1 id="admin-workspace-heading">{activeView.label}</h1>
          <p>{activeView.description}</p>
        </div>
      </div>
      <nav className="admin-navigation" aria-label="Admin Dashboard">
        {adminViews.map(({id, label, icon: Icon}) => <button type="button" key={id} aria-controls="admin-workspace-panel" aria-current={id === view ? 'page' : undefined} onClick={() => {
          setView(id);
          if (id === 'notices' || id === 'palettes') setContentView(id);
          if (id === 'releases') setReleaseOpened(true);
        }}><Icon size={17} aria-hidden="true" /><span>{label}</span></button>)}
      </nav>
    </header>
    {error && <p className="message error" role="alert">{error}</p>}
    <section id="admin-workspace-panel" aria-labelledby="admin-workspace-heading">
      <div hidden={view !== 'pilot'}><Dashboard getClient={getClient} /></div>
      {view === 'households' && <Suspense fallback={<p role="status">Loading households…</p>}>
        <AdminHouseholds getClient={getClient} />
      </Suspense>}
      {contentView && <div hidden={view !== 'notices' && view !== 'palettes'}><ContentPanel view={contentView} getClient={getClient} /></div>}
      {(view === 'feedback' || view === 'ratings') && <Inbox key={view} view={view} getClient={getClient} />}
      {releaseOpened && <div hidden={view !== 'releases'}><Suspense fallback={<p role="status">Loading releases…</p>}>
        <ReleasePanel active={view === 'releases'} getClient={getClient} />
      </Suspense></div>}
    </section>
  </main>;
}

function Dashboard({getClient}: {getClient: GetAdminClient}) {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot>();
  const [email, setEmail] = useState('');
  const [selection, setSelection] = useState<'requests' | 'invitations'>('requests');
  const [requestFilter, setRequestFilter] = useState<typeof requestFilters[number]>('All');
  const [filter, setFilter] = useState<InviteStatus | 'All'>('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sendError, setSendError] = useState('');
  const [receipt, setReceipt] = useState<Receipt>();
  const [copyMessage, setCopyMessage] = useState('');
  const [nudging, setNudging] = useState<string>();
  const [nudgeResult, setNudgeResult] = useState<{message: string; error?: boolean}>();
  const nudgePending = useRef(false);
  const [removal, setRemoval] = useState<PilotRemoval>();
  const [removing, setRemoving] = useState(false);
  const [removalError, setRemovalError] = useState('');
  const [removalNotice, setRemovalNotice] = useState('');
  const removalHeading = useRef<HTMLHeadingElement>(null);
  const removalTrigger = useRef<HTMLButtonElement>(null);
  const removalStatus = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (removal) removalHeading.current?.focus();
    else if (removalNotice) removalStatus.current?.focus();
  }, [removal, removalNotice]);

  function askToRemove(target: PilotRemoval, button: HTMLButtonElement) {
    removalTrigger.current = button;
    setRemovalError('');
    setRemovalNotice('');
    setRemoval(target);
  }

  async function removeEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!removal || removing) return;
    setRemoving(true);
    setRemovalError('');
    try {
      setSnapshot(await getDashboard(await getClient(), removal));
      if (removal.action === 'delete_invite' && receipt?.email === removal.email) {
        setReceipt(undefined);
        setCopyMessage('');
      }
      setRemovalNotice(removal.action === 'delete_invite' ? 'Invitation deleted.' : 'Join request dismissed.');
      setRemoval(undefined);
    } catch (error) {
      setRemovalError(error instanceof Error ? error.message : 'HH could not confirm the change. Try again.');
    } finally {
      setRemoving(false);
    }
  }

  async function refresh() {
    setLoading(true);
    setLoadError('');
    try {
      setSnapshot(await getDashboard(await getClient()));
    } catch (error) {
      setSnapshot(undefined);
      setLoadError(error instanceof Error ? error.message : 'The dashboard could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {void refresh();}, []);

  async function deliver(email: string, token: string) {
    const sent = await getClient().then((client) => sendPilotInvitation(client, token)).catch(() => false);
    setReceipt({email, token, delivery: sent ? 'sent' : 'unconfirmed'});
    await refresh();
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recipient = email.trim().toLowerCase();
    setSending(true);
    setSendError('');
    setCopyMessage('');
    try {
      const token = await createPilotInvitation(await getClient(), recipient);
      setEmail('');
      setReceipt({email: recipient, token, delivery: testEnvironment ? 'preview' : 'sending'});
      if (testEnvironment) await refresh();
      else await deliver(recipient, token);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : 'The invitation could not be created.');
    } finally {
      setSending(false);
    }
  }

  async function copyLink(token: string) {
    try {
      await navigator.clipboard.writeText(pilotInvitationUrl(token));
      setCopyMessage('Invitation link copied.');
    } catch {
      setCopyMessage('Select and copy the link below.');
    }
  }

  async function nudge(invite: PilotInvitation) {
    if (nudgePending.current) return;
    nudgePending.current = true;
    setNudging(invite.id);
    setNudgeResult(undefined);
    try {
      const previewToken = await nudgePilotInvitation(await getClient(), invite.id);
      setReceipt(current => previewToken ? {email: invite.email, token: previewToken, delivery: 'preview'}
        : current?.email === invite.email ? undefined : current);
      if (previewToken) setCopyMessage('');
      setNudgeResult({message: previewToken ? 'TEST nudge prepared. The fresh signup link is ready to copy.' : 'Reminder email submitted for delivery.'});
    } catch (error) {
      setNudgeResult({message: error instanceof Error ? error.message : 'HH could not confirm the nudge.', error: true});
    } finally {
      await refresh();
      nudgePending.current = false;
      setNudging(undefined);
    }
  }

  function nudgeButton(invite: PilotInvitation) {
    return <button type="button" disabled={!!nudging || sending || loading || removing || !!removal}
      aria-label={`Nudge ${invite.email}`} onClick={() => void nudge(invite)}>{nudging === invite.id ? 'Nudging…' : 'Nudge'}</button>;
  }

  const needle = search.trim().toLowerCase();
  const invitations = snapshot?.invitations.filter((invite) => invite.email.toLowerCase().includes(needle)
    && (filter === 'All' || invitationStatus(invite) === filter)) ?? [];
  const invitationsByEmail = new Map<string, {invite: PilotInvitation; status: InviteStatus}>();
  for (const invite of snapshot?.invitations ?? []) {
    const status = invitationStatus(invite);
    const current = invitationsByEmail.get(invite.email.toLowerCase());
    if (!current || current.status === 'Expired' || status === 'Accepted') invitationsByEmail.set(invite.email.toLowerCase(), {invite, status});
  }
  const requests = (snapshot?.requests ?? [])
    .filter((request) => `${request.name} ${request.email}`.toLowerCase().includes(needle))
    .map((request) => ({request, invite: invitationsByEmail.get(request.email.toLowerCase())?.invite,
      status: invitationsByEmail.get(request.email.toLowerCase())?.status ?? 'New' as const}))
    .filter(({status}) => requestFilter === 'All'
      || (requestFilter === 'Needs invitation' ? needsInvitation(status) : status === requestFilter));

  return <div className="workspace">
      <aside className="panel composer" aria-labelledby="invite-heading">
        <h2 id="invite-heading">Send an invitation</h2>
        {snapshot && <p className="capacity">{snapshot.capacity.used} of {snapshot.capacity.total} pilot places reserved</p>}
        <form onSubmit={send}>
          <label>Recipient email<input id="recipient" type="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} /></label>
          <button className="primary" disabled={sending || loading || !!removal || !snapshot || snapshot.capacity.used >= snapshot.capacity.total}>{sending ? 'Working…' : testEnvironment ? 'Create invitation' : 'Send invitation'}</button>
        </form>
        {sendError && <p className="message error" role="alert">{sendError}</p>}
        {receipt && <div className="receipt">
          <p role="status">{{
            sent: 'Invitation email submitted for delivery.',
            sending: 'Invitation created. Sending email…',
            unconfirmed: 'Invitation created. Email delivery could not be confirmed.',
            preview: 'TEST invitation created. Copy the link to test signup.',
          }[receipt.delivery]}</p>
          <p className="detail">{receipt.email}</p>
          <button type="button" onClick={() => void copyLink(receipt.token)}>Copy invitation link</button>
          {receipt.delivery === 'unconfirmed' && <button type="button" disabled={sending || !!removal} onClick={async () => {
            setSending(true);
            setReceipt({...receipt, delivery: 'sending'});
            await deliver(receipt.email, receipt.token);
            setSending(false);
          }}>Retry email</button>}
          {copyMessage && <p className="detail" role="status">{copyMessage}</p>}
          <details><summary>Show invitation link</summary><p className="invitation-url">{pilotInvitationUrl(receipt.token)}</p></details>
        </div>}
      </aside>
      <section className="panel records" aria-label="Pilot requests and invitations">
        {nudgeResult && <p className={nudgeResult.error ? 'message error' : 'message'} role={nudgeResult.error ? 'alert' : 'status'}>{nudgeResult.message}</p>}
        <div className="record-nav">
          <div className="record-view" role="group" aria-label="View">
            <button type="button" aria-pressed={selection === 'requests'} disabled={!!removal} onClick={() => setSelection('requests')}>Join requests</button>
            <button type="button" aria-pressed={selection === 'invitations'} disabled={!!removal} onClick={() => setSelection('invitations')}>Invitations</button>
          </div>
          <button type="button" onClick={() => void refresh()} disabled={loading || !!removal || sending}>Refresh</button>
        </div>
        <div className="filters">
          <label>Search<input type="search" placeholder={selection === 'requests' ? 'Name or email' : 'Email address'} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
          {selection === 'requests' && <div className="status-filter"><label htmlFor="request-status">Request status</label><select id="request-status" value={requestFilter} onChange={(event) => setRequestFilter(event.target.value as typeof requestFilter)}>
            {requestFilters.map((option) => <option key={option}>{option}</option>)}
          </select></div>}
          {selection === 'invitations' && <div className="status-filter"><label htmlFor="invite-status">Status</label><select id="invite-status" value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
            <option>All</option><option>Pending</option><option>Accepted</option><option>Expired</option>
          </select></div>}
        </div>
        {loadError && <p className="message error" role="alert">{loadError}</p>}
        {removalNotice && <p ref={removalStatus} className="message" role="status" tabIndex={-1}>{removalNotice}</p>}
        {removal && <form className="admin-pilot-confirm" aria-labelledby="pilot-removal-heading" onSubmit={removeEntry}>
          <h3 id="pilot-removal-heading" ref={removalHeading} tabIndex={-1}>{removal.action === 'delete_invite' ? 'Delete invitation?' : 'Dismiss join request?'}</h3>
          <p><strong>{removal.email}</strong></p>
          <p>{removal.action === 'delete_invite' ? 'The invitation link will stop working.' : 'This removes the request from the dashboard. Any invitation you already sent can be deleted under Invitations.'}</p>
          {removalError && <p className="message error" role="alert">{removalError}</p>}
          <div className="admin-household-actions">
            <button type="button" disabled={removing} onClick={() => {
              setRemoval(undefined);
              removalTrigger.current?.focus();
            }}>Cancel</button>
            <button type="submit" className="danger" disabled={removing}>{removing ? 'Working…' : removal.action === 'delete_invite' ? 'Delete invitation' : 'Dismiss request'}</button>
          </div>
        </form>}
        {loading && <p className="empty" role="status">Loading pilot activity…</p>}
        {snapshot && selection === 'requests' && <>
          {!requests.length && !loading && <p className="empty">{requestFilter !== 'All' || needle ? 'No requests match these filters.' : 'New invitation requests from the HH website will appear here.'}</p>}
          <ul className="record-list">
            {requests.map(({request, status, invite}) => <li key={request.id}>
                <div className="record-main">
                  <strong>{request.name}</strong>
                  <span>{request.email}</span>
                  <span className="detail">{showDate(request.received_at)}</span>
                  {invite?.last_nudged_at && <span className="detail">Last nudged {showDate(invite.last_nudged_at)}</span>}
                  {request.heard_from && <span className="detail">Heard about HH through {request.heard_from}</span>}
                  {request.pilot_interest && <span className="detail">Pilot interest · {request.pilot_interest}</span>}
                  {request.message && <p className="request-note">{request.message}</p>}
                </div>
                <div className="record-actions"><Status value={status} />
                  {status === 'Pending' && invite && nudgeButton(invite)}
                  {needsInvitation(status) && <button type="button" aria-label={`Invite ${request.name}`} onClick={() => {
                    setEmail(request.email);
                    document.getElementById('recipient')?.focus();
                  }}>Invite</button>}
                  <button type="button" disabled={sending || loading || removing} aria-label={`Dismiss request from ${request.name}`}
                    onClick={(event) => askToRemove({action: 'dismiss_request', id: request.id, email: request.email}, event.currentTarget)}>Dismiss request</button>
                </div>
              </li>)}
          </ul>
        </>}
        {snapshot && selection === 'invitations' && <>
          {!invitations.length && !loading && <p className="empty">{needle || filter !== 'All' ? 'No invitations match these filters.' : 'Pilot invitations will appear here.'}</p>}
          <ul className="record-list">
            {invitations.map((invite) => {
              const status = invitationStatus(invite);
              return <li key={invite.id}>
                <div className="record-main">
                  <strong>{invite.email}</strong>
                  <span className="detail">Created {showDate(invite.created_at)}</span>
                  {status === 'Pending' && <span className="detail">Expires {showDate(invite.expires_at)}</span>}
                  {invite.last_nudged_at && <span className="detail">Last nudged {showDate(invite.last_nudged_at)}</span>}
                  {invite.used_at && <span className="detail">Accepted {showDate(invite.used_at)}</span>}
                  {invite.delivery_status && emailStatus[invite.delivery_status] && <span className="detail">{emailStatus[invite.delivery_status]}</span>}
                </div>
                <div className="record-actions"><Status value={status} />
                  {status === 'Pending' && nudgeButton(invite)}
                  {!invite.used_at && <button type="button" disabled={sending || loading || removing} aria-label={`Delete invitation for ${invite.email}`}
                    onClick={(event) => askToRemove({action: 'delete_invite', id: invite.id, email: invite.email}, event.currentTarget)}>Delete invitation</button>}
                </div>
              </li>;
            })}
          </ul>
        </>}
      </section>
    </div>;
}

createRoot(document.getElementById('root')!).render(<HHAdmin />);
