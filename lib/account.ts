import { API } from './apiUrl';
import { getToken } from './auth';

function authHeaders(): Record<string, string> {
  const t = getToken();
  return t
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` }
    : { 'Content-Type': 'application/json' };
}

export interface Profile {
  username: string;
  email: string;
  phone: string;
  isAdmin: boolean;
}

let _cached: Profile | null = null;

export async function getMe(force = false): Promise<Profile | null> {
  if (_cached && !force) return _cached;
  try {
    const res = await fetch(`${API}/api/me`, { headers: authHeaders() });
    if (!res.ok) return null;
    _cached = await res.json();
    return _cached;
  } catch {
    return null;
  }
}

export async function updateMe(email: string, phone: string): Promise<Profile | null> {
  try {
    const res = await fetch(`${API}/api/me`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ email, phone }),
    });
    if (!res.ok) return null;
    _cached = await res.json();
    return _cached;
  } catch {
    return null;
  }
}

export function clearProfileCache(): void {
  _cached = null;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  phone: string;
  createdAt: string;
  goalCount: number;
  isAdmin: boolean;
}

export async function adminListUsers(): Promise<AdminUser[]> {
  const res = await fetch(`${API}/api/admin/users`, { headers: authHeaders() });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Failed to load users');
  const json = await res.json();
  return json.users as AdminUser[];
}

export async function adminDeleteUser(id: string): Promise<void> {
  const res = await fetch(`${API}/api/admin/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || 'Failed to delete user');
}

// ── WhatsApp updates for shared North Stars ────────────────────────────────
export interface WhatsAppStatus {
  ready: boolean;     // WhatsApp is connected on the server
  on: boolean;        // this person gets updates
  phone: string;
  phoneOk: boolean;
  problem?: { at: string; text: string } | null; // admins only
}

export async function getWhatsApp(): Promise<WhatsAppStatus | null> {
  try {
    const res = await fetch(`${API}/api/notify`, { headers: authHeaders() });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function setWhatsApp(on: boolean): Promise<void> {
  const res = await fetch(`${API}/api/notify`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ on }),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Couldn't change WhatsApp updates");
}

export async function testWhatsApp(): Promise<void> {
  const res = await fetch(`${API}/api/notify/test`, { method: 'POST', headers: authHeaders() });
  if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error || "Couldn't send a test");
}
