import {createClient, type SupabaseClient} from '@supabase/supabase-js';
import {authNamespace, publicConfig} from '../config';

export const storageKey = `${authNamespace}hh-admin-console:v1`;
const rememberKey = storageKey + ':remember';
// A password-only or unapproved session stays in this window. Only a
// successful server-side Admin and MFA check can promote it to this device.
const adminStorage = {
  getItem(key: string) {
    if (sessionStorage.getItem(storageKey) || sessionStorage.getItem(rememberKey)) return sessionStorage.getItem(key);
    try { return localStorage.getItem(key); } catch { return null; }
  },
  setItem(key: string, value: string) {
    const temporary = sessionStorage.getItem(rememberKey) || sessionStorage.getItem(storageKey);
    const target = temporary ? sessionStorage : localStorage;
    target.setItem(key, value);
  },
  removeItem(key: string) {
    if (!sessionStorage.getItem(storageKey) && !sessionStorage.getItem(rememberKey)) {
      localStorage.removeItem(key);
    }
    sessionStorage.removeItem(key);
    if (key === storageKey) sessionStorage.removeItem(rememberKey);
  },
};

export function beginAdminLogin(remember: boolean) {
  if (remember) {
    try {
      localStorage.setItem(rememberKey, 'check');
      if (localStorage.getItem(rememberKey) !== 'check') throw Error();
      localStorage.removeItem(rememberKey);
    } catch {
      throw Error('This device cannot save your sign-in. Uncheck “Stay signed in” to use Admin for this visit.');
    }
  }
  sessionStorage.setItem(rememberKey, remember ? 'yes' : 'no');
}

export function cancelPendingAdminLogin() {
  if (!sessionStorage.getItem(storageKey)) sessionStorage.removeItem(rememberKey);
}

export function rememberVerifiedAdmin(userId: string) {
  if (sessionStorage.getItem(rememberKey) !== 'yes') return;
  const value = sessionStorage.getItem(storageKey);
  if (!value || JSON.parse(value)?.user?.id !== userId) throw Error('Sign-in changed.');
  localStorage.setItem(storageKey, value);
  if (localStorage.getItem(storageKey) !== value) throw Error('Sign-in could not be saved.');
  sessionStorage.removeItem(storageKey);
  sessionStorage.removeItem(rememberKey);
}

let standaloneClient: SupabaseClient | undefined;
export function standaloneAdminClient(): SupabaseClient {
  return standaloneClient ??= createClient(publicConfig.url, publicConfig.key, {
    auth: {
      storageKey,
      storage: adminStorage,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  });
}

export type AdminClient = SupabaseClient;
export type GetAdminClient = () => Promise<AdminClient>;

export type AdminStatus = {is_admin: boolean; requires_mfa: boolean};
export type PilotInvitation = {
  id: string;
  email: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  delivery_status: string | null;
  last_nudged_at?: string | null;
};
export type PilotRequest = {
  id: string;
  name: string;
  email: string;
  heard_from: string | null;
  pilot_interest: string | null;
  message?: string | null;
  received_at: string;
  status: string;
};
export type DashboardSnapshot = {
  requests: PilotRequest[];
  invitations: PilotInvitation[];
  capacity: {used: number; total: number};
};

export type PilotRemoval = {action: 'dismiss_request' | 'delete_invite'; id: string; email: string};

export async function getAdminStatus(adminClient: AdminClient): Promise<AdminStatus> {
  const {data, error} = await adminClient.rpc('hh_admin_status');
  if (error || typeof data?.is_admin !== 'boolean' || typeof data.requires_mfa !== 'boolean') {
    throw Error('Admin access could not be checked. Try signing in again.');
  }
  return data;
}

export async function getDashboard(adminClient: AdminClient, removal?: PilotRemoval): Promise<DashboardSnapshot> {
  const {data, error} = await adminClient.rpc('hh_admin_dashboard', removal
    ? {action: removal.action, payload: {id: removal.id}}
    : {action: 'snapshot'});
  if (error?.message === 'This invitation has already been accepted') throw Error('This invitation was already accepted. Refresh to see its current status.');
  if (error || !Array.isArray(data?.requests) || !Array.isArray(data?.invitations) || !data.capacity) {
    if (removal) throw Error('HH could not confirm the change. Try again.');
    throw Error('The dashboard could not be loaded. Refresh or sign in again.');
  }
  return data;
}

export async function createPilotInvitation(adminClient: AdminClient, email: string): Promise<string> {
  const {data, error} = await adminClient.rpc('hh_admin_dashboard', {action: 'create_invite', payload: {email}});
  if (typeof data?.token === 'string' && /^[0-9a-f]{64}$/.test(data.token)) return data.token;
  const message = error?.message.toLowerCase() ?? '';
  if (/already|duplicate/.test(message)) throw Error('This address already has a pilot invitation or account. Check the invitation list.');
  if (/full|limit|capacity|places/.test(message)) throw Error('All pilot places are currently reserved. Review your invitations before trying again.');
  throw Error('The invitation could not be created. Refresh the list before trying again.');
}

export async function sendPilotInvitation(adminClient: AdminClient, token: string): Promise<boolean> {
  const {data: auth} = await adminClient.auth.getSession();
  if (!auth.session) return false;
  const invoke = (accessToken: string) => adminClient.functions.invoke('invitation-email', {
    body: {action: 'send', kind: 'pilot', token, siteAdmin: true},
    headers: {Authorization: `Bearer ${accessToken}`},
  });
  let response = await invoke(auth.session.access_token);
  if (response.error?.context?.status === 401) {
    const {data, error} = await adminClient.auth.refreshSession();
    if (error || data.session?.user.id !== auth.session.user.id) return false;
    response = await invoke(data.session.access_token);
  }
  return !response.error && response.data?.sent === true;
}

export const familyAppUrl = new URL(window.location.pathname.endsWith('/') ? '../' : './', window.location.href);

export async function nudgePilotInvitation(adminClient: AdminClient, id: string): Promise<string | undefined> {
  const {data: auth} = await adminClient.auth.getSession();
  if (!auth.session) throw Error('Sign in to Admin again.');
  const invoke = (accessToken: string) => adminClient.functions.invoke('pilot-invite-nudge', {
    body: {id}, headers: {Authorization: `Bearer ${accessToken}`},
  });
  let response = await invoke(auth.session.access_token);
  if (response.error?.context?.status === 401) {
    const {data, error} = await adminClient.auth.refreshSession();
    if (error || data.session?.user.id !== auth.session.user.id) throw Error('Sign in to Admin again.');
    response = await invoke(data.session.access_token);
  }
  if (!response.error && response.data?.sent === true) return;
  if (!response.error && response.data?.preview === true && /^[a-f0-9]{64}$/.test(response.data.token)) return response.data.token;
  const details = await response.error?.context?.json?.().catch(() => null);
  throw Error(details?.error || 'HH could not confirm the nudge. Refresh before trying again.');
}

export function pilotInvitationUrl(token: string): string {
  const url = new URL(familyAppUrl);
  url.searchParams.set('pilot', token);
  return url.href;
}
