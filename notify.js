// WhatsApp messages to everyone working on a shared North Star when someone changes it.
//
// How it works (same idea as Horanimals 25):
//  - Every time someone saves a shared North Star, the server compares it with how it
//    was and notes what changed ("Tracy checked off Book flights").
//  - Once things have been quiet for 10 minutes (or 30 minutes after the first note,
//    whichever comes first), each member who turned WhatsApp updates on gets ONE message
//    per North Star listing what the others did. Nobody hears about their own changes.
//  - Messages go out through WhatsApp's official Business Platform (Meta's Cloud API)
//    using an approved message template. Without the WHATSAPP_* settings on Railway,
//    nothing is sent and the app works exactly as before.
//
// Railway variables:
//   WHATSAPP_TOKEN      the permanent access token from Meta (same one Horanimals uses is fine)
//   WHATSAPP_PHONE_ID   the "Phone number ID" of the sending number
//   WHATSAPP_TEMPLATE   template name (default northstar_update)
//   WHATSAPP_LANG       template language code (default en_US)
//   SITE_URL            web address of the North Star app, for the link in each message (optional)
//
// Nothing here changes anyone's North Star. It only reads them and keeps its own keys:
//   notify:events   hash of noted changes, waiting to be sent
//   notify:last     time of the most recent change
//   notify:problem  the last sending problem, shown to the admin
'use strict';

const express = require('express');

const QUIET_MS = 10 * 60 * 1000;
const MAX_WAIT_MS = 30 * 60 * 1000;
const API_VERSION = process.env.WHATSAPP_API_VERSION || 'v25.0';

// Template values can't hold line breaks, tabs or long runs of spaces.
function clean(s, max) {
  const t = String(s || '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
}

// Digits only, with country code. A 10-digit number is taken as a US number.
function waPhone(s) {
  let d = String(s || '').replace(/[^0-9]/g, '');
  if (d.length === 10) d = '1' + d;
  return d.length >= 8 && d.length <= 15 ? d : '';
}

function configured() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);
}

function q(s) { return '"' + clean(s, 60) + '"'; }

// Every task in a step, including the ones inside its sub-goals.
function tasksOf(m) {
  const out = [];
  for (const t of (m && m.tasks) || []) out.push({ t, step: m.title });
  for (const sg of (m && m.subGoals) || []) for (const t of sg.tasks || []) out.push({ t, step: m.title });
  return out;
}

function byId(list) {
  const map = new Map();
  for (const x of list || []) if (x && x.id) map.set(x.id, x);
  return map;
}

function fmtDate(d) {
  const t = Date.parse(d);
  if (!t) return '';
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// Work out what changed between two versions of one part of a North Star.
// Returns a list of { key, text } notes. `who` is the person who saved it.
function diff(who, sub, before, after) {
  const notes = [];
  const add = (key, text) => notes.push({ key, text });

  if (sub === 'milestones') {
    const b = byId(before), a = byId(after);
    for (const [id, m] of a) {
      const old = b.get(id);
      if (!old) { add('step:' + id, who + ' added a step: ' + q(m.title)); continue; }
      if (m.completed && !old.completed) add('step:' + id + ':done', who + ' finished the step ' + q(m.title) + ' 🎉');
      else if (!m.completed && old.completed) add('step:' + id + ':undone', who + ' reopened the step ' + q(m.title));
      if ((m.targetDate || '') !== (old.targetDate || '') && m.targetDate) {
        add('step:' + id + ':date', who + ' set ' + q(m.title) + ' for ' + fmtDate(m.targetDate));
      }
      if (['title', 'description', 'notes'].some((k) => (m[k] || '') !== (old[k] || ''))) {
        add('step:' + id + ':edit', who + ' updated the step ' + q(m.title));
      }
    }
    for (const [id, m] of b) if (!a.has(id)) add('step:' + id + ':gone', who + ' removed the step ' + q(m.title));

    const bt = new Map(), at = new Map();
    for (const m of before || []) for (const x of tasksOf(m)) bt.set(x.t.id, x);
    for (const m of after || []) for (const x of tasksOf(m)) at.set(x.t.id, x);
    for (const [id, { t, step }] of at) {
      const o = bt.get(id);
      if (!o) {
        // A task added to a brand-new step is covered by "added a step".
        if (!b.has((t && t.milestoneId) || '') && t.milestoneId) continue;
        add('task:' + id, who + ' added ' + q(t.title || 'a task') + ' to ' + q(step));
        continue;
      }
      if (t.completed && !o.t.completed) add('task:' + id + ':done', who + ' checked off ' + q(t.title));
      if (t.assigneeId && t.assigneeId !== o.t.assigneeId) {
        add('task:' + id + ':who', who + ' assigned ' + q(t.title) + ' to ' + (t.assigneeName || 'someone'));
      }
    }
    return notes;
  }

  if (sub === 'goals') {
    const b = byId(before), a = byId(after);
    for (const [id, g] of a) {
      const old = b.get(id);
      if (!old) add('goal:' + id, who + ' added a goal: ' + q(g.title));
      else if ((g.title || '') !== (old.title || '')) add('goal:' + id + ':edit', who + ' renamed a goal to ' + q(g.title));
    }
    for (const [id, g] of b) if (!a.has(id)) add('goal:' + id + ':gone', who + ' removed the goal ' + q(g.title));
    return notes;
  }

  if (sub === 'meta') {
    const o = before || {}, n = after || {};
    if ((n.goal || '') !== (o.goal || '') && n.goal) add('meta:goal', who + ' reworded the North Star to ' + q(n.goal));
    if ((n.why || '') !== (o.why || '') && n.why) add('meta:why', who + ' updated the why');
    if ((n.targetDate || '') !== (o.targetDate || '') && n.targetDate) {
      add('meta:date', who + ' moved the target date to ' + fmtDate(n.targetDate));
    }
    return notes;
  }

  return notes; // supporters and pictures don't send messages
}

module.exports = function ({ redis, readAuth, writeAuth, requireAuth, isAdmin, getMembers, getSharedData }) {
  const router = express.Router();
  let flushing = false;

  async function noteProblem(text) {
    await redis.set('notify:problem', JSON.stringify({ at: new Date().toISOString(), text }));
  }

  // Called by the save routes after a shared North Star part is saved.
  async function track(user, nsId, sub, before, after) {
    const notes = diff(user.username, sub, before, after);
    if (!notes.length) return;
    const now = Date.now();
    for (const n of notes) {
      const field = nsId + '|' + user.id + '|' + n.key;
      const prev = await redis.hget('notify:events', field);
      const first = prev ? JSON.parse(prev).at : now;
      // Same person, same thing: keep one note with the latest wording.
      await redis.hset('notify:events', field, JSON.stringify({
        nsId, actorId: user.id, text: clean(n.text, 200), at: first,
      }));
    }
    await redis.set('notify:last', String(now));
  }

  function safeTrack(user, nsId, sub, before, after) {
    return track(user, nsId, sub, before, after).catch((e) => console.error('WhatsApp updates: couldn\'t note a change:', e.message));
  }

  async function sendTemplate(phone, name, summary, link) {
    const r = await fetch((process.env.WHATSAPP_API_BASE || 'https://graph.facebook.com') + '/' + API_VERSION + '/' +
      encodeURIComponent(process.env.WHATSAPP_PHONE_ID) + '/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + process.env.WHATSAPP_TOKEN },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'template',
        template: {
          name: process.env.WHATSAPP_TEMPLATE || 'northstar_update',
          language: { code: process.env.WHATSAPP_LANG || 'en_US' },
          components: [{
            type: 'body',
            parameters: [
              { type: 'text', text: clean(name, 60) || 'there' },
              { type: 'text', text: clean(summary, 700) },
              { type: 'text', text: link || 'the North Star app' },
            ],
          }],
        },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      throw new Error((j.error && (j.error.error_user_msg || j.error.message)) || ('WhatsApp said no (' + r.status + ')'));
    }
    return j;
  }

  function siteLink() { return (process.env.SITE_URL || '').replace(/\/+$/, ''); }

  async function flush(force) {
    if (flushing || !configured()) return { sent: 0 };
    flushing = true;
    try {
      const raw = await redis.hgetall('notify:events');
      const fields = Object.keys(raw || {});
      if (!fields.length) return { sent: 0 };
      const events = fields.map((f) => ({ field: f, ...JSON.parse(raw[f]) })).sort((x, y) => x.at - y.at);
      const now = Date.now();
      const last = parseInt((await redis.get('notify:last')) || '0', 10) || events[events.length - 1].at;
      if (!force && now - last < QUIET_MS && now - events[0].at < MAX_WAIT_MS) return { sent: 0, waiting: events.length };

      const { users } = await readAuth();
      const groups = {};
      for (const e of events) (groups[e.nsId] = groups[e.nsId] || []).push(e);

      let sent = 0;
      for (const [nsId, evs] of Object.entries(groups)) {
        const members = (await getMembers(nsId)) || [];
        const meta = (await getSharedData(nsId, 'meta')) || {};
        for (const m of members) {
          const u = users[m.userId];
          const phone = u && u.whatsapp ? waPhone(u.phone) : '';
          if (!phone) continue;
          const mine = evs.filter((e) => e.actorId !== m.userId);
          if (!mine.length) continue;
          let summary = 'on ' + q(meta.goal || 'your North Star') + ': ' + mine.slice(0, 4).map((e) => e.text).join('; ');
          if (mine.length > 4) summary += ' (and ' + (mine.length - 4) + ' more)';
          try {
            await sendTemplate(phone, u.username, summary, siteLink());
            sent++;
          } catch (e) {
            console.error('WhatsApp updates: couldn\'t message ' + u.username + ':', e.message);
            await noteProblem('Couldn\'t message ' + u.username + ': ' + e.message);
          }
        }
      }
      // These notes are done either way, so a WhatsApp hiccup never causes a pile of repeats.
      await redis.hdel('notify:events', ...events.map((e) => e.field));
      return { sent };
    } finally {
      flushing = false;
    }
  }

  function start() {
    setInterval(() => { flush(false).catch((e) => console.error('WhatsApp updates:', e.message)); }, 60 * 1000);
  }

  /* ----------------------------- settings ----------------------------- */

  // Your own WhatsApp setting.
  router.get('/', requireAuth, async (req, res) => {
    const { users } = await readAuth();
    const u = users?.[req.user.id];
    if (!u) return res.status(404).json({ error: 'User not found' });
    let problem = null;
    if (isAdmin(u)) {
      try { problem = JSON.parse((await redis.get('notify:problem')) || 'null'); } catch { problem = null; }
    }
    res.json({ ready: configured(), on: !!u.whatsapp, phone: u.phone || '', phoneOk: !!waPhone(u.phone), problem });
  });

  router.post('/', requireAuth, async (req, res) => {
    const auth = await readAuth();
    const u = auth.users?.[req.user.id];
    if (!u) return res.status(404).json({ error: 'User not found' });
    const on = !!(req.body && req.body.on);
    if (on && !waPhone(u.phone)) {
      return res.status(400).json({ error: 'Add your mobile number with its country code first, like +1 310 555 1234, and save.' });
    }
    u.whatsapp = on || undefined;
    await writeAuth(auth);
    res.json({ ok: true, on });
  });

  router.post('/test', requireAuth, async (req, res) => {
    if (!configured()) return res.status(400).json({ error: 'WhatsApp isn\'t connected yet. The WhatsApp settings still need to go into Railway.' });
    const { users } = await readAuth();
    const u = users?.[req.user.id];
    const phone = u ? waPhone(u.phone) : '';
    if (!phone) return res.status(400).json({ error: 'Save your mobile number first.' });
    try {
      await sendTemplate(phone, u.username, 'this is a test. You\'re all set to hear when someone updates a North Star you share', siteLink());
    } catch (e) {
      return res.status(502).json({ error: 'WhatsApp didn\'t send it: ' + e.message });
    }
    res.json({ ok: true });
  });

  // Admin: send what's waiting right now instead of after the quiet spell.
  router.post('/send-now', requireAuth, async (req, res) => {
    const { users } = await readAuth();
    if (!isAdmin(users?.[req.user.id])) return res.status(403).json({ error: 'Admins only' });
    if (!configured()) return res.status(400).json({ error: 'WhatsApp isn\'t connected yet.' });
    res.json(await flush(true));
  });

  return { router, track: safeTrack, start, flush, diff };
};
