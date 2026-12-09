import { NorthStar, Milestone, Supporter, Goal, SevenSevenSeven } from './types';
import { API } from './apiUrl';
import { getToken } from './auth';

function authHeaders(): Record<string, string> {
  const token = getToken();
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

const TIMEOUT_MS = 12000;

function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

async function getItem<T>(key: string): Promise<T | null> {
  const res = await fetchWithTimeout(
    `${API}/api/storage/${encodeURIComponent(key)}`,
    { headers: authHeaders() }
  );
  if (!res.ok) throw new Error(`Storage read failed: ${res.status}`);
  const json = await res.json();
  return json.value ?? null;
}

async function setItem(key: string, value: unknown): Promise<void> {
  try {
    await fetchWithTimeout(`${API}/api/storage/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ value }),
    });
  } catch {
    // best-effort write — silent fail
  }
}

// ─── Multi-North-Star list ─────────────────────────────────────────────────

// The user's own (private) North Stars — the list stored under their account.
async function getPrivateNorthStars(): Promise<NorthStar[]> {
  let list = await getItem<NorthStar[]>('northstar:list');
  if (list !== null) return list;

  // One-time migration: convert old single-NS storage to list format
  const old = await getItem<NorthStar>('northstar:goal');
  if (!old) return [];

  const [oldMs, oldGs, oldSup, oldImg] = await Promise.all([
    getItem<Milestone[]>('northstar:milestones'),
    getItem<Goal[]>('northstar:goals'),
    getItem<Supporter[]>('northstar:supporters'),
    getItem<string>('northstar:goalImage'),
  ]);

  list = [old];
  await Promise.all([
    setItem('northstar:list', list),
    setItem('northstar:activeId', old.id),
    oldMs  ? setItem(`northstar:milestones:${old.id}`, oldMs)  : Promise.resolve(),
    oldGs  ? setItem(`northstar:goals:${old.id}`, oldGs)       : Promise.resolve(),
    oldSup ? setItem(`northstar:supporters:${old.id}`, oldSup) : Promise.resolve(),
    oldImg ? setItem(`northstar:goalImage:${old.id}`, oldImg)  : Promise.resolve(),
  ]);

  return list;
}

// The North Stars shared with this user (collaborative goals).
export async function getSharedNorthStars(): Promise<NorthStar[]> {
  try {
    const res = await fetchWithTimeout(`${API}/api/shared-northstars`, { headers: authHeaders() });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.value as NorthStar[]) ?? [];
  } catch {
    return [];
  }
}

// All North Stars the user can see: their private ones + shared ones.
export async function getNorthStars(): Promise<NorthStar[]> {
  const [priv, shared] = await Promise.all([getPrivateNorthStars(), getSharedNorthStars()]);
  const sharedIds = new Set(shared.map(s => s.id));
  return [...priv.filter(p => !sharedIds.has(p.id)), ...shared];
}

// Persists only the PRIVATE North Stars to the user's list (shared ones live server-side).
export async function saveNorthStars(list: NorthStar[]): Promise<void> {
  await setItem('northstar:list', list.filter(n => !n.shared));
}

// Invite a partner (by username) to collaborate on a North Star.
export async function invitePartner(
  nsId: string,
  username: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await fetchWithTimeout(`${API}/api/share/invite`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ nsId, username: username.trim() }),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: json.error || 'Could not share this North Star' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not reach the server' };
  }
}

// Leave a shared North Star (owner leaving un-shares it and keeps the data privately).
export async function leaveSharedNorthStar(nsId: string): Promise<void> {
  await fetchWithTimeout(`${API}/api/share/leave`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ nsId }),
  });
}

// Create a shareable invite-link token for a North Star.
export async function createInviteLink(
  nsId: string,
): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  try {
    const res = await fetchWithTimeout(`${API}/api/share/create-invite`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ nsId }),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: json.error || 'Could not create an invite link' };
    return { ok: true, token: json.token };
  } catch {
    return { ok: false, error: 'Could not reach the server' };
  }
}

// Public: info about an invite (goal + inviter) to show on the join screen.
export async function getInviteInfo(token: string): Promise<{ goal: string; invitedByName: string } | null> {
  try {
    const res = await fetchWithTimeout(`${API}/api/invite/${encodeURIComponent(token)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// Redeem an invite link — joins the current user to the shared North Star.
export async function redeemInvite(
  token: string,
): Promise<{ ok: true; nsId: string } | { ok: false; error: string }> {
  try {
    const res = await fetchWithTimeout(`${API}/api/share/redeem-invite`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ token }),
    });
    const json = await res.json();
    if (!res.ok) return { ok: false, error: json.error || 'Could not join this North Star' };
    return { ok: true, nsId: json.nsId };
  } catch {
    return { ok: false, error: 'Could not reach the server' };
  }
}

export async function getActiveNorthStarId(): Promise<string | null> {
  const id = await getItem<string>('northstar:activeId');
  if (id) return id;
  const list = await getNorthStars();
  if (list.length > 0) {
    await setItem('northstar:activeId', list[0].id);
    return list[0].id;
  }
  return null;
}

export async function setActiveNorthStarId(id: string): Promise<void> {
  await setItem('northstar:activeId', id);
}

// Which single goal is designated as THE North Star (the one guiding goal).
export async function getPrimaryNorthStarId(): Promise<string | null> {
  return getItem<string>('northstar:primaryId');
}
export async function setPrimaryNorthStarId(id: string): Promise<void> {
  await setItem('northstar:primaryId', id);
}

// Convenience: returns the active NorthStar object
export async function getNorthStar(): Promise<NorthStar | null> {
  const [list, activeId] = await Promise.all([getNorthStars(), getItem<string>('northstar:activeId')]);
  if (list.length === 0) return null;
  return list.find(ns => ns.id === activeId) ?? list[0];
}

// Upsert a NorthStar. Shared goals update the server-side shared meta; private
// goals update the user's own list.
export async function saveNorthStar(ns: NorthStar): Promise<void> {
  if (ns.shared) {
    await fetchWithTimeout(`${API}/api/shared/${encodeURIComponent(ns.id)}/meta`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ value: ns }),
    });
    return;
  }
  const list = await getPrivateNorthStars();
  const idx = list.findIndex(n => n.id === ns.id);
  if (idx >= 0) list[idx] = ns; else list.push(ns);
  await setItem('northstar:list', list);
}

// Add a brand-new NorthStar and make it active
export async function addNorthStar(ns: NorthStar): Promise<void> {
  const list = await getNorthStars();
  list.push(ns);
  await Promise.all([
    saveNorthStars(list),
    setItem('northstar:activeId', ns.id),
  ]);
}

// ─── Per-North-Star data (all keyed by nsId) ───────────────────────────────

export async function getMilestones(nsId: string): Promise<Milestone[]> {
  return (await getItem<Milestone[]>(`northstar:milestones:${nsId}`)) ?? [];
}
export async function saveMilestones(nsId: string, ms: Milestone[]): Promise<void> {
  await setItem(`northstar:milestones:${nsId}`, ms);
}

export async function getGoals(nsId: string): Promise<Goal[]> {
  return (await getItem<Goal[]>(`northstar:goals:${nsId}`)) ?? [];
}
export async function saveGoals(nsId: string, goals: Goal[]): Promise<void> {
  await setItem(`northstar:goals:${nsId}`, goals);
}

export async function getSupporters(nsId: string): Promise<Supporter[]> {
  return (await getItem<Supporter[]>(`northstar:supporters:${nsId}`)) ?? [];
}
export async function saveSupporters(nsId: string, s: Supporter[]): Promise<void> {
  await setItem(`northstar:supporters:${nsId}`, s);
}

export async function getGoalImage(nsId: string): Promise<string | null> {
  return getItem<string>(`northstar:goalImage:${nsId}`);
}
export async function saveGoalImage(nsId: string, url: string): Promise<void> {
  await setItem(`northstar:goalImage:${nsId}`, url);
}

// ─── Shared (profile image is account-wide, not per-NS) ───────────────────

export async function getProfileImage(): Promise<string | null> {
  return getItem<string>('northstar:profileImage');
}
export async function saveProfileImage(dataUri: string): Promise<void> {
  await setItem('northstar:profileImage', dataUri);
}

// "Seven Seven Seven" reflection — account-wide
export async function getSevens(): Promise<SevenSevenSeven | null> {
  return getItem<SevenSevenSeven>('northstar:sevens');
}
export async function saveSevens(data: SevenSevenSeven): Promise<void> {
  await setItem('northstar:sevens', data);
}

// ─── Delete a North Star and its associated data ───────────────────────────

// Removes the NS from the list, clears its keyed data, returns the next active id (or null).
// A shared North Star is left (not deleted) so the other members keep it.
export async function deleteNorthStarAndData(nsId: string): Promise<string | null> {
  const [privList, shared] = await Promise.all([getPrivateNorthStars(), getSharedNorthStars()]);
  const isShared = shared.some(s => s.id === nsId);

  if (isShared) {
    await leaveSharedNorthStar(nsId);
  } else {
    await Promise.all([
      setItem('northstar:list', privList.filter(n => n.id !== nsId)),
      setItem(`northstar:milestones:${nsId}`, null),
      setItem(`northstar:goals:${nsId}`, null),
      setItem(`northstar:supporters:${nsId}`, null),
      setItem(`northstar:goalImage:${nsId}`, null),
    ]);
  }

  const remaining = (await getNorthStars()).filter(n => n.id !== nsId);
  const nextId = remaining[0]?.id ?? null;
  await setItem('northstar:activeId', nextId);
  return nextId;
}

// ─── Full account wipe ─────────────────────────────────────────────────────

export async function clearAll(): Promise<void> {
  const token = getToken();
  await fetch(`${API}/api/storage`, {
    method: 'DELETE',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}
