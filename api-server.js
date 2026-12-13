// Manually load .env.local since dotenv has issues in this environment
const fs = require('fs');
const path = require('path');
try {
  const envFile = fs.readFileSync(path.join(__dirname, '.env.local'), 'utf8');
  envFile.split('\n').forEach(line => {
    const [key, ...rest] = line.split('=');
    if (key && rest.length) process.env[key.trim()] = rest.join('=').trim();
  });
} catch (e) {}

const express = require('express');
const crypto  = require('crypto');
const jwt     = require('jsonwebtoken');
const Anthropic = require('@anthropic-ai/sdk').default;
const Redis   = require('ioredis');

const app = express();
app.use(express.json({ limit: '2mb' }));

const JWT_SECRET = process.env.JWT_SECRET || 'northstar-dev-secret-change-in-prod';
const MAX_USERS  = 100;
// The username that gets admin access (set ADMIN_USERNAME in the host env).
const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();

// Normalize a phone to digits (keeping a leading +), or '' if none.
function normalizePhone(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  const plus = s.startsWith('+') ? '+' : '';
  return plus + s.replace(/\D/g, '');
}
function normalizeEmail(raw) {
  return raw ? String(raw).trim().toLowerCase() : '';
}
function isAdmin(user) {
  return !!ADMIN_USERNAME && user?.username === ADMIN_USERNAME;
}

// ── Redis client ───────────────────────────────────────────────────────────
const redis = new Redis({
  host: process.env.REDIS_HOST || 'kodama.proxy.rlwy.net',
  port: parseInt(process.env.REDIS_PORT || '11900'),
  password: process.env.REDIS_PASSWORD || 'TUUAbbBJbsgDAzVohusexhfAdjUCCbNL',
  username: process.env.REDIS_USER || 'default',
  maxRetriesPerRequest: 3,
  retryStrategy: (times) => Math.min(times * 100, 2000),
});
redis.on('error', (err) => console.error('Redis error:', err.message, err.code, err.address, err.port));

// Redis helpers
async function readAuth() {
  const raw = await redis.get('auth:users');
  return raw ? JSON.parse(raw) : { users: {} };
}
async function writeAuth(d) {
  await redis.set('auth:users', JSON.stringify(d));
}
async function getUserData(userId, key) {
  const raw = await redis.get(`data:${userId}:${key}`);
  return raw ? JSON.parse(raw) : null;
}
async function setUserData(userId, key, value) {
  await redis.set(`data:${userId}:${key}`, JSON.stringify(value));
}
async function clearUserData(userId) {
  const keys = await redis.keys(`data:${userId}:*`);
  if (keys.length) await redis.del(...keys);
}

// ── Shared North Star helpers ──────────────────────────────────────────────
// Membership registry: ns:members:{nsId} = [{userId, username, role}] (absent = private)
// Shared data:        shared:{nsId}:{sub} where sub ∈ meta|milestones|goals|supporters|goalImage
// Per-user index:     user:sharedNs:{userId} = [nsId, ...]
async function getMembers(nsId) {
  const raw = await redis.get(`ns:members:${nsId}`);
  return raw ? JSON.parse(raw) : null;
}
async function setMembers(nsId, members) {
  await redis.set(`ns:members:${nsId}`, JSON.stringify(members));
}
function isMember(members, userId) {
  return Array.isArray(members) && members.some(m => m.userId === userId);
}
async function getSharedData(nsId, sub) {
  const raw = await redis.get(`shared:${nsId}:${sub}`);
  return raw ? JSON.parse(raw) : null;
}
async function setSharedData(nsId, sub, value) {
  if (value === null || value === undefined) return;
  await redis.set(`shared:${nsId}:${sub}`, JSON.stringify(value));
}
async function getUserSharedNsIds(userId) {
  const raw = await redis.get(`user:sharedNs:${userId}`);
  return raw ? JSON.parse(raw) : [];
}
async function addUserSharedNs(userId, nsId) {
  const list = await getUserSharedNsIds(userId);
  if (!list.includes(nsId)) { list.push(nsId); await redis.set(`user:sharedNs:${userId}`, JSON.stringify(list)); }
}
async function removeUserSharedNs(userId, nsId) {
  const list = await getUserSharedNsIds(userId);
  await redis.set(`user:sharedNs:${userId}`, JSON.stringify(list.filter(id => id !== nsId)));
}
// Parse a per-North-Star storage key into { sub, nsId }, or null for other keys.
function parsePerNsKey(key) {
  const m = key.match(/^northstar:(milestones|goals|supporters|goalImage):(.+)$/);
  return m ? { sub: m[1], nsId: m[2] } : null;
}
// Ensure a North Star lives in the shared space. If it's already shared, returns
// its members. If it's private and owned by uid, migrates it and returns [owner].
// Returns null when uid doesn't own the (private) North Star.
async function ensureSharedNS(uid, nsId, users) {
  const existing = await getMembers(nsId);
  if (existing) return existing;
  const list = (await getUserData(uid, 'northstar:list')) || [];
  const ns = list.find(n => n.id === nsId);
  if (!ns) return null;
  const [ms, goals, sup, img] = await Promise.all([
    getUserData(uid, `northstar:milestones:${nsId}`),
    getUserData(uid, `northstar:goals:${nsId}`),
    getUserData(uid, `northstar:supporters:${nsId}`),
    getUserData(uid, `northstar:goalImage:${nsId}`),
  ]);
  const members = [{ userId: uid, username: users[uid]?.username || 'owner', role: 'owner' }];
  await Promise.all([
    setSharedData(nsId, 'meta', { ...ns, shared: true, ownerId: uid }),
    setSharedData(nsId, 'milestones', ms),
    setSharedData(nsId, 'goals', goals),
    setSharedData(nsId, 'supporters', sup),
    setSharedData(nsId, 'goalImage', img),
  ]);
  const pruned = list.filter(n => n.id !== nsId);
  await Promise.all([
    setUserData(uid, 'northstar:list', pruned),
    addUserSharedNs(uid, nsId),
    setUserData(uid, `northstar:milestones:${nsId}`, null),
    setUserData(uid, `northstar:goals:${nsId}`, null),
    setUserData(uid, `northstar:supporters:${nsId}`, null),
    setUserData(uid, `northstar:goalImage:${nsId}`, null),
  ]);
  await setMembers(nsId, members);
  return members;
}

// ── WhatsApp updates to everyone on a shared North Star (see notify.js) ──
const notify = require('./notify')({
  redis, readAuth, writeAuth, requireAuth: (...a) => requireAuth(...a), isAdmin, getMembers, getSharedData,
});

// CORS — must be before all routes
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

// ── Health check ──────────────────────────────────────────────────────────
app.get('/', (req, res) => res.json({ status: 'ok', app: 'NorthStar API' }));
app.use('/api/notify', notify.router);

// ── Password helpers ───────────────────────────────────────────────────────
function hashPassword(password, salt) {
  return crypto.createHmac('sha256', salt).update(password).digest('hex');
}
function newSalt() { return crypto.randomBytes(16).toString('hex'); }

// ── Auth middleware ────────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (!isAdmin(req.user)) return res.status(403).json({ error: 'Admins only' });
    next();
  });
}

// ── Auth routes ────────────────────────────────────────────────────────────
app.post('/api/auth/register', async (req, res) => {
  const { username, password, email, phone } = req.body;
  if (!username?.trim() || !password?.trim())
    return res.status(400).json({ error: 'Username and password are required' });

  const auth  = await readAuth();
  const users = auth.users || {};

  if (Object.keys(users).length >= MAX_USERS)
    return res.status(403).json({ error: 'Beta is full — maximum testers reached' });

  const lc = username.trim().toLowerCase();
  if (Object.values(users).some(u => u.username === lc))
    return res.status(409).json({ error: 'Username already taken' });

  if (password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const id   = `user_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const salt = newSalt();
  users[id]  = {
    id, username: lc, salt, hash: hashPassword(password, salt),
    email: normalizeEmail(email) || undefined,
    phone: normalizePhone(phone) || undefined,
    createdAt: new Date().toISOString(),
  };
  await writeAuth({ users });

  const token = jwt.sign({ id, username: lc }, JWT_SECRET, { expiresIn: '90d' });
  res.json({ token, userId: id, username: lc });
});

// ── Profile (current user) ──────────────────────────────────────────────────
app.get('/api/me', requireAuth, async (req, res) => {
  const { users } = await readAuth();
  const u = users?.[req.user.id];
  if (!u) return res.status(404).json({ error: 'User not found' });
  res.json({ username: u.username, email: u.email || '', phone: u.phone || '', isAdmin: isAdmin(u) });
});

app.post('/api/me', requireAuth, async (req, res) => {
  const { email, phone } = req.body || {};
  const auth = await readAuth();
  const users = auth.users || {};
  const u = users[req.user.id];
  if (!u) return res.status(404).json({ error: 'User not found' });
  if (email !== undefined) u.email = normalizeEmail(email) || undefined;
  if (phone !== undefined) u.phone = normalizePhone(phone) || undefined;
  await writeAuth({ users });
  res.json({ username: u.username, email: u.email || '', phone: u.phone || '', isAdmin: isAdmin(u) });
});

// ── Admin console ─────────────────────────────────────────────────────────
app.get('/api/admin/users', requireAdmin, async (req, res) => {
  const { users } = await readAuth();
  const out = [];
  for (const u of Object.values(users || {})) {
    const [list, sharedIds] = await Promise.all([
      getUserData(u.id, 'northstar:list'),
      getUserSharedNsIds(u.id),
    ]);
    out.push({
      id: u.id, username: u.username, email: u.email || '', phone: u.phone || '',
      createdAt: u.createdAt,
      goalCount: (list || []).length + (sharedIds || []).length,
      isAdmin: isAdmin(u),
    });
  }
  out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  res.json({ users: out, total: out.length });
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) return res.status(400).json({ error: "You can't delete your own admin account" });
  const auth = await readAuth();
  const users = auth.users || {};
  if (!users[targetId]) return res.status(404).json({ error: 'User not found' });
  // Remove them from any shared North Stars first.
  const sharedIds = await getUserSharedNsIds(targetId);
  for (const nsId of sharedIds) {
    const members = await getMembers(nsId);
    if (members) {
      const next = members.filter(m => m.userId !== targetId);
      await setMembers(nsId, next);
      const meta = (await getSharedData(nsId, 'meta')) || {};
      await setSharedData(nsId, 'meta', { ...meta, members: next });
    }
  }
  await clearUserData(targetId);
  await redis.del(`user:sharedNs:${targetId}`);
  delete users[targetId];
  await writeAuth({ users });
  res.json({ status: 'deleted' });
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username?.trim() || !password?.trim())
    return res.status(400).json({ error: 'Username and password are required' });

  const { users } = await readAuth();
  const user = Object.values(users || {}).find(u => u.username === username.trim().toLowerCase());
  if (!user || hashPassword(password, user.salt) !== user.hash)
    return res.status(401).json({ error: 'Invalid username or password' });

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '90d' });
  res.json({ token, userId: user.id, username: user.username });
});

// ── User-scoped storage ────────────────────────────────────────────────────
app.get('/api/storage/:key', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const perNs = parsePerNsKey(req.params.key);
  if (perNs) {
    const members = await getMembers(perNs.nsId);
    if (members) {
      if (!isMember(members, uid)) return res.status(403).json({ error: 'Not a member of this North Star' });
      return res.json({ value: await getSharedData(perNs.nsId, perNs.sub) });
    }
  }
  res.json({ value: await getUserData(uid, req.params.key) });
});

// ── One-time recovery: merge orphaned old NS into the list ─────────────────
app.post('/api/recover-old-ns', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const [list, old] = await Promise.all([
    getUserData(uid, 'northstar:list'),
    getUserData(uid, 'northstar:goal'),
  ]);
  if (!old) return res.json({ status: 'no_old_ns' });
  const currentList = list || [];
  if (currentList.some(n => n.id === old.id)) return res.json({ status: 'already_in_list' });

  const [oldMs, oldGs, oldSup, oldImg] = await Promise.all([
    getUserData(uid, 'northstar:milestones'),
    getUserData(uid, 'northstar:goals'),
    getUserData(uid, 'northstar:supporters'),
    getUserData(uid, 'northstar:goalImage'),
  ]);

  const merged = [old, ...currentList];
  await Promise.all([
    setUserData(uid, 'northstar:list', merged),
    setUserData(uid, 'northstar:activeId', old.id),
    oldMs  ? setUserData(uid, `northstar:milestones:${old.id}`, oldMs)  : Promise.resolve(),
    oldGs  ? setUserData(uid, `northstar:goals:${old.id}`, oldGs)       : Promise.resolve(),
    oldSup ? setUserData(uid, `northstar:supporters:${old.id}`, oldSup) : Promise.resolve(),
    oldImg ? setUserData(uid, `northstar:goalImage:${old.id}`, oldImg)  : Promise.resolve(),
  ]);
  res.json({ status: 'recovered', goal: old.goal });
});

// ── Debug: dump all storage keys for this user ─────────────────────────────
app.get('/api/debug-storage', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const keys = await redis.keys(`data:${uid}:*`);
  const values = {};
  for (const key of keys) {
    const short = key.replace(`data:${uid}:`, '');
    const raw = await redis.get(key);
    try { values[short] = JSON.parse(raw); } catch { values[short] = raw; }
  }
  res.json({ userId: uid, keys: Object.keys(values), data: values });
});

app.post('/api/storage/:key', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const perNs = parsePerNsKey(req.params.key);
  if (perNs) {
    const members = await getMembers(perNs.nsId);
    if (members) {
      if (!isMember(members, uid)) return res.status(403).json({ error: 'Not a member of this North Star' });
      const before = await getSharedData(perNs.nsId, perNs.sub);
      await redis.set(`shared:${perNs.nsId}:${perNs.sub}`, JSON.stringify(req.body.value));
      notify.track(req.user, perNs.nsId, perNs.sub, before, req.body.value);
      return res.json({ ok: true });
    }
  }
  await setUserData(uid, req.params.key, req.body.value);
  res.json({ ok: true });
});

// ── Sharing / collaboration ────────────────────────────────────────────────
// List the shared North Stars this user belongs to (returned as { value: NorthStar[] }).
app.get('/api/shared-northstars', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const ids = await getUserSharedNsIds(uid);
  const out = [];
  for (const nsId of ids) {
    const members = await getMembers(nsId);
    if (!members || !isMember(members, uid)) continue;
    const meta = await getSharedData(nsId, 'meta');
    if (meta) out.push({ ...meta, shared: true, members });
  }
  res.json({ value: out });
});

// Invite a partner (by username) to a North Star. Migrates a private NS into the
// shared space on first share.
app.post('/api/share/invite', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const { nsId, username } = req.body || {};
  if (!nsId || !username?.trim()) return res.status(400).json({ error: 'nsId and username are required' });

  const { users } = await readAuth();
  const invitee = Object.values(users || {}).find(u => u.username === username.trim().toLowerCase());
  if (!invitee) return res.status(404).json({ error: 'No user with that username' });
  if (invitee.id === uid) return res.status(400).json({ error: "You can't invite yourself" });

  let members = await getMembers(nsId);

  if (!members) {
    // Private NS — requester must own it; migrate its data into the shared space.
    const list = (await getUserData(uid, 'northstar:list')) || [];
    const ns = list.find(n => n.id === nsId);
    if (!ns) return res.status(403).json({ error: 'You can only share your own North Star' });

    const [ms, goals, sup, img] = await Promise.all([
      getUserData(uid, `northstar:milestones:${nsId}`),
      getUserData(uid, `northstar:goals:${nsId}`),
      getUserData(uid, `northstar:supporters:${nsId}`),
      getUserData(uid, `northstar:goalImage:${nsId}`),
    ]);
    const ownerName = users[uid]?.username || req.user.username;
    members = [{ userId: uid, username: ownerName, role: 'owner' }];
    await Promise.all([
      setSharedData(nsId, 'meta', { ...ns, shared: true, ownerId: uid }),
      setSharedData(nsId, 'milestones', ms),
      setSharedData(nsId, 'goals', goals),
      setSharedData(nsId, 'supporters', sup),
      setSharedData(nsId, 'goalImage', img),
    ]);
    const pruned = list.filter(n => n.id !== nsId);
    await Promise.all([
      setUserData(uid, 'northstar:list', pruned),
      addUserSharedNs(uid, nsId),
      setUserData(uid, `northstar:milestones:${nsId}`, null),
      setUserData(uid, `northstar:goals:${nsId}`, null),
      setUserData(uid, `northstar:supporters:${nsId}`, null),
      setUserData(uid, `northstar:goalImage:${nsId}`, null),
    ]);
  } else if (!isMember(members, uid)) {
    return res.status(403).json({ error: 'Not a member of this North Star' });
  }

  if (!members.some(m => m.userId === invitee.id)) {
    members.push({ userId: invitee.id, username: invitee.username, role: 'partner' });
  }
  await setMembers(nsId, members);
  await addUserSharedNs(invitee.id, nsId);

  const meta = (await getSharedData(nsId, 'meta')) || {};
  await setSharedData(nsId, 'meta', { ...meta, shared: true, members });

  res.json({ status: 'shared', members });
});

// Create a shareable invite-link token for a North Star (text/email to anyone).
app.post('/api/share/create-invite', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const { nsId } = req.body || {};
  if (!nsId) return res.status(400).json({ error: 'nsId is required' });
  const { users } = await readAuth();
  let members = await getMembers(nsId);
  if (members) {
    if (!isMember(members, uid)) return res.status(403).json({ error: 'Not a member of this North Star' });
  } else {
    members = await ensureSharedNS(uid, nsId, users);
    if (!members) return res.status(403).json({ error: 'You can only share your own North Star' });
  }
  const token = crypto.randomBytes(16).toString('hex');
  const meta = await getSharedData(nsId, 'meta');
  const invite = {
    nsId, invitedBy: uid,
    invitedByName: users[uid]?.username || req.user.username,
    goal: meta?.goal || '',
    createdAt: new Date().toISOString(),
  };
  const THIRTY_DAYS = 30 * 24 * 60 * 60;
  await redis.set(`invite:${token}`, JSON.stringify(invite), 'EX', THIRTY_DAYS);
  res.json({ token });
});

// Public: look up invite info to show on the join screen (no auth).
app.get('/api/invite/:token', async (req, res) => {
  const raw = await redis.get(`invite:${req.params.token}`);
  if (!raw) return res.status(404).json({ error: 'This invite link is invalid or has expired' });
  const inv = JSON.parse(raw);
  res.json({ goal: inv.goal, invitedByName: inv.invitedByName });
});

// Redeem an invite link: add the current user as a member of the North Star.
app.post('/api/share/redeem-invite', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const { token } = req.body || {};
  if (!token) return res.status(400).json({ error: 'token is required' });
  const raw = await redis.get(`invite:${token}`);
  if (!raw) return res.status(404).json({ error: 'This invite link is invalid or has expired' });
  const inv = JSON.parse(raw);
  const nsId = inv.nsId;
  const members = await getMembers(nsId);
  if (!members) return res.status(404).json({ error: 'That North Star no longer exists' });
  if (!members.some(m => m.userId === uid)) {
    const { users } = await readAuth();
    members.push({ userId: uid, username: users[uid]?.username || req.user.username, role: 'partner' });
    await setMembers(nsId, members);
    const meta = (await getSharedData(nsId, 'meta')) || {};
    await setSharedData(nsId, 'meta', { ...meta, shared: true, members });
  }
  await addUserSharedNs(uid, nsId);
  res.json({ status: 'joined', nsId });
});

// Update a shared North Star's editable meta (goal text, why, target date, focus).
app.post('/api/shared/:nsId/meta', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const nsId = req.params.nsId;
  const members = await getMembers(nsId);
  if (!members) return res.status(404).json({ error: 'Not a shared North Star' });
  if (!isMember(members, uid)) return res.status(403).json({ error: 'Not a member' });
  const incoming = req.body.value || {};
  const meta = (await getSharedData(nsId, 'meta')) || {};
  const next = { ...meta, ...incoming, shared: true, ownerId: meta.ownerId, members };
  await setSharedData(nsId, 'meta', next);
  notify.track(req.user, nsId, 'meta', meta, next);
  res.json({ status: 'ok' });
});

// Leave a shared North Star. Owner leaving un-shares it and returns the data to
// the owner's private space; a partner leaving just removes their access.
app.post('/api/share/leave', requireAuth, async (req, res) => {
  const uid = req.user.id;
  const { nsId } = req.body || {};
  let members = await getMembers(nsId);
  if (!members) return res.status(404).json({ error: 'Not a shared North Star' });
  const me = members.find(m => m.userId === uid);
  if (!me) return res.status(403).json({ error: 'Not a member' });

  if (me.role === 'owner') {
    const [meta, ms, goals, sup, img] = await Promise.all([
      getSharedData(nsId, 'meta'), getSharedData(nsId, 'milestones'),
      getSharedData(nsId, 'goals'), getSharedData(nsId, 'supporters'), getSharedData(nsId, 'goalImage'),
    ]);
    const list = (await getUserData(uid, 'northstar:list')) || [];
    const privateNs = {
      id: nsId,
      goal: meta?.goal || 'Recovered goal', why: meta?.why || '',
      createdAt: meta?.createdAt || new Date().toISOString(),
      targetDate: meta?.targetDate, lockedInMilestoneId: meta?.lockedInMilestoneId,
    };
    list.push(privateNs);
    await Promise.all([
      setUserData(uid, 'northstar:list', list),
      setUserData(uid, `northstar:milestones:${nsId}`, ms),
      setUserData(uid, `northstar:goals:${nsId}`, goals),
      setUserData(uid, `northstar:supporters:${nsId}`, sup),
      setUserData(uid, `northstar:goalImage:${nsId}`, img),
    ]);
    for (const m of members) await removeUserSharedNs(m.userId, nsId);
    await redis.del(
      `ns:members:${nsId}`, `shared:${nsId}:meta`, `shared:${nsId}:milestones`,
      `shared:${nsId}:goals`, `shared:${nsId}:supporters`, `shared:${nsId}:goalImage`,
    );
    return res.json({ status: 'unshared' });
  }

  members = members.filter(m => m.userId !== uid);
  await setMembers(nsId, members);
  await removeUserSharedNs(uid, nsId);
  const meta = (await getSharedData(nsId, 'meta')) || {};
  await setSharedData(nsId, 'meta', { ...meta, members });
  res.json({ status: 'left' });
});

app.delete('/api/storage', requireAuth, async (req, res) => {
  await clearUserData(req.user.id);
  res.json({ ok: true });
});

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// ── Generate plan ──────────────────────────────────────────────────────────
app.post('/api/generate-plan', requireAuth, async (req, res) => {
  const { goal, why, miniGoals = [] } = req.body;
  if (!goal?.trim()) return res.status(400).json({ error: 'goal is required' });

  const hasMiniGoals = miniGoals.length > 0;
  const prompt = hasMiniGoals
    ? `North Star: "${goal}"
Why: "${why}"

The user already knows their inspired actions:
${miniGoals.map((g, i) => `${i + 1}. ${g}`).join('\n')}

For each inspired action, generate 2 concrete tasks. Keep all text short.

Return ONLY this JSON:
{"milestones":[{"title":"exact key step title","description":"one short sentence","tasks":[{"title":"short task"},{"title":"short task"}]}]}`
    : `North Star: "${goal}"
Why: "${why}"

Generate 4 inspired actions with 2 tasks each. Keep titles under 8 words, descriptions under 15 words, task titles under 10 words.

Return ONLY this JSON:
{"milestones":[{"title":"step title","description":"short description","tasks":[{"title":"task"},{"title":"task"}]}]}`;

  try {
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: `You are a life coach. Return ONLY valid compact JSON. No markdown, no extra text, no newlines in strings.`,
      messages: [{ role: 'user', content: prompt }],
    });

    const raw  = message.content[0].text;
    const text = raw.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim();
    const parsed = JSON.parse(text);
    const nsId = `ns${Date.now()}`;

    const milestones = parsed.milestones.map((m, i) => ({
      id: `m${i}_${Date.now()}`,
      northStarId: nsId,
      title: m.title,
      description: m.description,
      order: i,
      completed: false,
      tasks: m.tasks.map((t, j) => ({
        id: `t${i}${j}_${Date.now()}`,
        milestoneId: `m${i}_${Date.now()}`,
        title: t.title,
        completed: false,
        order: j,
      })),
    }));

    res.json({ northStarId: nsId, milestones });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ── SMS check-in (supporters) ─────────────────────────────────────────────
app.post('/api/send-checkin', requireAuth, async (req, res) => {
  const { goal, supporterName, supporterPhone, userName, progressSummary } = req.body;
  if (!supporterPhone || !goal)
    return res.status(400).json({ error: 'supporterPhone and goal are required' });

  try {
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 256,
      system: `You write warm, personal SMS check-in messages on behalf of a goal-tracking app.
The message is sent to a friend or family member asking them to check in with their loved one.
Keep it under 160 characters, conversational, warm. No hashtags. Return only the message text.`,
      messages: [{
        role: 'user',
        content: `Write an SMS to ${supporterName} asking them to check in with ${userName || 'their friend'}.
Goal: "${goal}"
Progress so far: ${progressSummary || 'just getting started'}
The message should feel personal, not automated. Mention the goal briefly.`,
      }],
    });

    const msgText = message.content[0].text.trim().replace(/^["']|["']$/g, '');

    const twilio = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    await twilio.messages.create({
      body: msgText,
      from: process.env.TWILIO_PHONE_NUMBER,
      to:   supporterPhone,
    });

    res.json({ sent: true, preview: msgText });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ── AI accountability nudge ────────────────────────────────────────────────
app.post('/api/send-accountability', requireAuth, async (req, res) => {
  const { goal, why, nextStep, nextTask, userPhone, userName } = req.body;
  if (!userPhone || !goal)
    return res.status(400).json({ error: 'userPhone and goal are required' });

  try {
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 256,
      system: `You write short, energising SMS accountability messages for someone working toward a personal goal.
Be warm, direct, and specific. Under 160 characters. No hashtags. Return only the message text.`,
      messages: [{
        role: 'user',
        content: `Write an SMS nudge for ${userName || 'someone'}.
North Star: "${goal}"
Why it matters: "${why || ''}"
Most important next step: "${nextStep || ''}"
Specific task to act on: "${nextTask || ''}"
Remind them of their next step and encourage them to take one action today.`,
      }],
    });

    const msgText = message.content[0].text.trim().replace(/^["']|["']$/g, '');

    const twilio = require('twilio')(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    await twilio.messages.create({
      body: msgText,
      from: process.env.TWILIO_PHONE_NUMBER,
      to:   userPhone,
    });

    res.json({ sent: true, preview: msgText });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`NorthStar API running on port ${PORT}`);
  notify.start();
});
