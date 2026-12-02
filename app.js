/* Lift Log — gym workout tracker with Strava sync.
   Plain JavaScript, no build step. All data lives on the device (localStorage). */
'use strict';

/* =========================================================================
   Utilities
   ========================================================================= */
const $ = (s, el = document) => el.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const DAY = 86400000;

const ICONS = {
  dumbbell: 'M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11',
  chart: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  gear: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 13l4 4L19 7',
  chev: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6L6 18',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
};
const ic = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name]}"/></svg>`;

function fmtDate(ts, opts = { weekday: 'short', month: 'short', day: 'numeric' }) {
  return new Date(ts).toLocaleDateString(undefined, opts);
}
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}
function clock(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}
function shortDur(ms) {
  const m = Math.round(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}

/* =========================================================================
   Data
   ========================================================================= */
const KEY = 'liftlog.v1';
const CATEGORIES = ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms', 'Core', 'Full Body', 'Cardio'];
const SEED = [
  ['Bench Press', 'Chest'], ['Incline Bench Press', 'Chest'], ['Dumbbell Bench Press', 'Chest'],
  ['Incline Dumbbell Press', 'Chest'], ['Chest Fly', 'Chest'], ['Push-Up', 'Chest'], ['Dips', 'Chest'],
  ['Deadlift', 'Back'], ['Pull-Up', 'Back'], ['Chin-Up', 'Back'], ['Lat Pulldown', 'Back'],
  ['Barbell Row', 'Back'], ['Dumbbell Row', 'Back'], ['Seated Cable Row', 'Back'], ['Face Pull', 'Back'],
  ['Back Squat', 'Legs'], ['Front Squat', 'Legs'], ['Romanian Deadlift', 'Legs'], ['Leg Press', 'Legs'],
  ['Bulgarian Split Squat', 'Legs'], ['Lunge', 'Legs'], ['Leg Extension', 'Legs'], ['Leg Curl', 'Legs'],
  ['Hip Thrust', 'Legs'], ['Calf Raise', 'Legs'],
  ['Overhead Press', 'Shoulders'], ['Dumbbell Shoulder Press', 'Shoulders'], ['Lateral Raise', 'Shoulders'],
  ['Rear Delt Fly', 'Shoulders'],
  ['Barbell Curl', 'Arms'], ['Dumbbell Curl', 'Arms'], ['Hammer Curl', 'Arms'], ['Triceps Pushdown', 'Arms'],
  ['Skull Crusher', 'Arms'], ['Overhead Triceps Extension', 'Arms'],
  ['Plank', 'Core'], ['Hanging Leg Raise', 'Core'], ['Cable Crunch', 'Core'], ['Ab Wheel', 'Core'],
  ['Kettlebell Swing', 'Full Body'], ['Power Clean', 'Full Body'], ['Thruster', 'Full Body'],
  ['Rowing Machine', 'Cardio'], ['Assault Bike', 'Cardio'],
];

function freshDB() {
  return {
    version: 1,
    exercises: SEED.map(([name, cat]) => ({ id: uid(), name, cat, custom: false })),
    workouts: [],
    routines: [],       // { id, name, entries: [{ exerciseId, sets }] }, sets = how many sets to plan
    settings: { unit: 'kg', rest: 90, restSound: true, autoUpload: true, clientId: '', clientSecret: '', healthAuto: false, healthShortcut: 'Lift Log to Health' },
    strava: null,
  };
}
function loadDB() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.exercises) && Array.isArray(d.workouts)) {
      d.settings = { ...freshDB().settings, ...(d.settings || {}) };
      if (!Array.isArray(d.routines)) d.routines = [];
      return d;
    }
  } catch (_) { /* fall through */ }
  return freshDB();
}
let db = loadDB();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('Could not save — storage full?', true); }
}

/* ---------- units ---------- */
const LB = 2.2046226218;
const unit = () => db.settings.unit;
const toDisp = (kg) => (unit() === 'lb' ? kg * LB : kg);
const fromDisp = (v) => (unit() === 'lb' ? v / LB : v);
const num = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString(undefined, { maximumFractionDigits: d });
const fmtW = (kg) => `${num(toDisp(kg))} ${unit()}`;
const fmtVol = (kg) => `${Math.round(toDisp(kg)).toLocaleString()} ${unit()}`;
const inputVal = (kg) => (kg ? String(Math.round(toDisp(kg) * 100) / 100) : '');

/* ---------- queries ---------- */
const exById = (id) => db.exercises.find((e) => e.id === id);
const exName = (id) => exById(id)?.name ?? 'Deleted exercise';
const wById = (id) => db.workouts.find((w) => w.id === id);
const rById = (id) => db.routines.find((r) => r.id === id);
const activeWorkout = () => db.workouts.find((w) => !w.end);
const finished = () => db.workouts.filter((w) => w.end).sort((a, b) => b.start - a.start);
const doneSets = (entry) => entry.sets.filter((s) => s.done);
const e1rm = (kg, reps) => (kg <= 0 || reps <= 0 ? 0 : reps === 1 ? kg : kg * (1 + reps / 30));
const volume = (w) => w.entries.reduce((t, e) => t + doneSets(e).reduce((a, s) => a + s.kg * s.reps, 0), 0);
const setCount = (w) => w.entries.reduce((t, e) => t + doneSets(e).length, 0);

/** Finished sessions for one exercise, oldest first: [{ w, sets }] */
function exHistory(exId) {
  return finished()
    .slice()
    .reverse()
    .map((w) => ({ w, sets: w.entries.filter((e) => e.exerciseId === exId).flatMap(doneSets) }))
    .filter((h) => h.sets.length);
}
function lastSession(exId, excludeId) {
  const h = exHistory(exId).filter((x) => x.w.id !== excludeId);
  return h[h.length - 1];
}
const bestE1rm = (sets) => Math.max(0, ...sets.map((s) => e1rm(s.kg, s.reps)));
const maxKg = (sets) => Math.max(0, ...sets.map((s) => s.kg));

/** Exercises in workout `w` whose estimated 1RM beat every earlier session. */
function prsIn(w) {
  const ids = [...new Set(w.entries.map((e) => e.exerciseId))];
  return ids.filter((id) => {
    const now = bestE1rm(w.entries.filter((e) => e.exerciseId === id).flatMap(doneSets));
    const before = exHistory(id).filter((h) => h.w.start < w.start);
    return now > 0 && before.length && now > Math.max(...before.map((h) => bestE1rm(h.sets)));
  });
}

function defaultName(ts = Date.now()) {
  const h = new Date(ts).getHours();
  return h >= 4 && h < 12 ? 'Morning Workout' : h < 17 && h >= 12 ? 'Afternoon Workout' : h < 22 && h >= 17 ? 'Evening Workout' : 'Night Workout';
}
function weekStart(ts) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
const setsSummary = (sets) =>
  sets.map((s) => (s.kg ? `${num(toDisp(s.kg))}×${s.reps}` : `${s.reps} reps`)).join(', ');

/* =========================================================================
   UI state
   ========================================================================= */
const ui = {
  tab: 'workouts',
  stack: [],          // pushed screens: { type: 'workout'|'exercise', id }
  activeOpen: false,
  sheet: null,        // { type: 'picker', search, selected } | { type: 'newEx', name, from }
  rest: null,         // { end, total }
  metric: 'e1rm',
  libSearch: '',
  anim: null,
  uploading: new Set(),
};

let toastTimer;
function toast(msg, isError = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.className = 'show' + (isError ? ' error' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = isError ? 'error' : ''), isError ? 4500 : 2600);
}

/* ---------- rest timer sound ---------- */
let audio, beeps = [];
function scheduleBeep(sec) {
  cancelBeep();
  if (!db.settings.restSound) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
    const t0 = audio.currentTime + sec;
    [0, 0.22, 0.44].forEach((d, i) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.18);
      o.connect(g).connect(audio.destination);
      o.start(t0 + d);
      o.stop(t0 + d + 0.2);
      beeps.push(o);
    });
  } catch (_) { /* audio not available */ }
}
function cancelBeep() {
  beeps.forEach((o) => { try { o.stop(); } catch (_) {} });
  beeps = [];
}
function startRest(sec = db.settings.rest) {
  ui.rest = { end: Date.now() + sec * 1000, total: sec * 1000 };
  scheduleBeep(sec);
}

/* =========================================================================
   Workout actions
   ========================================================================= */
function startWorkout(template) {
  if (activeWorkout()) return openActive();
  const w = { id: uid(), name: template?.name || defaultName(), start: Date.now(), end: null, notes: '', stravaId: null, entries: [] };
  if (template) {
    w.entries = template.entries.map((e) => ({
      id: uid(),
      exerciseId: e.exerciseId,
      sets: doneSets(e).map((s) => ({ id: uid(), kg: s.kg, reps: s.reps, done: false })),
    }));
  }
  db.workouts.push(w);
  save();
  openActive();
}

/* ---------- routines ---------- */
/** Planned sets for one routine exercise, using the weights and reps from last time. */
function plannedSets(exerciseId, count) {
  const last = lastSession(exerciseId)?.sets || [];
  return Array.from({ length: Math.max(1, count) }, (_, i) => {
    const s = last[Math.min(i, last.length - 1)];
    return { id: uid(), kg: s?.kg || 0, reps: s?.reps || 10, done: false };
  });
}
function startRoutine(id) {
  const r = rById(id);
  if (!r) return;
  if (activeWorkout()) { toast('Finish or discard your current workout first', true); return openActive(); }
  if (!r.entries.length) return toast('Add exercises to this routine first', true);
  const w = { id: uid(), name: r.name.trim() || defaultName(), start: Date.now(), end: null, notes: '', stravaId: null, routineId: r.id,
    entries: r.entries.map((e) => ({ id: uid(), exerciseId: e.exerciseId, sets: plannedSets(e.exerciseId, e.sets) })) };
  db.workouts.push(w);
  save();
  openActive();
}
function newRoutine(fromWorkout) {
  const r = { id: uid(), name: fromWorkout?.name || 'New Routine', entries: [] };
  if (fromWorkout) {
    fromWorkout.entries.forEach((e) => {
      const n = doneSets(e).length;
      const same = r.entries.find((x) => x.exerciseId === e.exerciseId);
      if (same) same.sets += n; else if (n) r.entries.push({ exerciseId: e.exerciseId, sets: n });
    });
  }
  db.routines.push(r);
  save();
  ui.tab = 'workouts';
  ui.stack.push({ type: 'routine', id: r.id });
  ui.anim = 'push';
  render();
  if (!fromWorkout) setTimeout(() => { const el = $('[data-in="rname"]'); el?.focus(); el?.select(); }, 350);
}
const routineSummary = (r) => r.entries.length
  ? r.entries.map((e) => exName(e.exerciseId)).join(' · ')
  : 'No exercises yet';
function openActive() {
  ui.activeOpen = true;
  ui.anim = 'cover';
  render();
}
function addExercises(ids) {
  const w = activeWorkout();
  if (!w) return;
  ids.forEach((exerciseId) => {
    const last = lastSession(exerciseId, w.id);
    const sets = last
      ? last.sets.map((s) => ({ id: uid(), kg: s.kg, reps: s.reps, done: false }))
      : [{ id: uid(), kg: 0, reps: 10, done: false }];
    w.entries.push({ id: uid(), exerciseId, sets });
  });
  save();
}
function findSet(eid, sid) {
  const w = activeWorkout();
  const entry = w?.entries.find((e) => e.id === eid);
  return { w, entry, set: entry?.sets.find((s) => s.id === sid) };
}

function finishWorkout() {
  const w = activeWorkout();
  if (!w) return;
  const done = setCount(w);
  if (!done) {
    if (confirm('No sets are checked off yet. Discard this workout?')) discardWorkout(true);
    return;
  }
  const unchecked = w.entries.reduce((t, e) => t + e.sets.length, 0) - done;
  if (unchecked && !confirm(`${unchecked} unchecked set${unchecked > 1 ? 's' : ''} will be removed. Finish workout?`)) return;

  w.entries.forEach((e) => (e.sets = doneSets(e)));
  w.entries = w.entries.filter((e) => e.sets.length);
  w.end = Date.now();
  save();

  ui.rest = null;
  cancelBeep();
  ui.activeOpen = false;
  ui.tab = 'workouts';
  ui.stack = [{ type: 'workout', id: w.id }];
  ui.anim = 'push';
  render();

  const prs = prsIn(w).length;
  toast(prs ? `Workout saved · ${prs} new PR${prs > 1 ? 's' : ''} 🎉` : 'Workout saved 💪');
  const autoStrava = Strava.connected() && db.settings.autoUpload;
  if (autoStrava || db.settings.healthAuto) {
    setTimeout(async () => {
      // Strava first: opening Shortcuts sends Lift Log to the background, which can cut off an upload in progress.
      if (autoStrava) await uploadWorkout(w.id);
      if (db.settings.healthAuto) sendToHealth(w.id);
    }, 900);
  }
}
function discardWorkout(skipConfirm) {
  const w = activeWorkout();
  if (!w) return;
  if (!skipConfirm && !confirm('Discard this workout? This cannot be undone.')) return;
  db.workouts = db.workouts.filter((x) => x.id !== w.id);
  save();
  ui.rest = null;
  cancelBeep();
  ui.activeOpen = false;
  render();
}

async function uploadWorkout(id) {
  const w = wById(id);
  if (!w || w.stravaId || ui.uploading.has(id)) return;
  ui.uploading.add(id);
  render();
  try {
    w.stravaId = await Strava.upload(w);
    save();
    toast('Uploaded to Strava ✓');
  } catch (e) {
    toast(e.message || 'Strava upload failed', true);
  } finally {
    ui.uploading.delete(id);
    render();
  }
}

/* =========================================================================
   Apple Health (through the Shortcuts app)
   Web apps can't use HealthKit, so Lift Log runs a shortcut the user builds once.
   The shortcut receives the workout as JSON text and uses the "Log Workout" action.
   ========================================================================= */
function healthPayload(w) {
  return JSON.stringify({
    name: w.name,
    type: 'Traditional Strength Training',
    start: isoLocal(w.start),
    end: isoLocal(w.end),
    minutes: Math.max(1, Math.round((w.end - w.start) / 60000)),
    sets: setCount(w),
    volume: Math.round(toDisp(volume(w))),
    unit: unit(),
    notes: describeWorkout(w),
  });
}
function sendToHealth(id) {
  const w = wById(id);
  if (!w?.end) return;
  const name = (db.settings.healthShortcut || '').trim();
  if (!name) return toast('Enter your shortcut name in Settings → Apple Health', true);
  // Recorded when the shortcut is launched; Lift Log can't see whether it succeeded.
  w.healthAt = Date.now();
  save();
  render();
  const q = new URLSearchParams({ name, input: 'text', text: healthPayload(w) });
  location.href = 'shortcuts://run-shortcut?' + q.toString().replace(/\+/g, '%20');
}

/* =========================================================================
   Strava
   ========================================================================= */
const Strava = {
  redirectUri: () => location.origin + location.pathname,
  connected: () => !!db.strava?.refresh,

  connect() {
    const { clientId, clientSecret } = db.settings;
    if (!clientId || !clientSecret) return toast('Enter your Strava Client ID and Client Secret first', true);
    const state = uid();
    localStorage.setItem('liftlog.strava_state', state);
    const p = new URLSearchParams({
      client_id: clientId,
      redirect_uri: this.redirectUri(),
      response_type: 'code',
      approval_prompt: 'auto',
      scope: 'read,activity:write',
      state,
    });
    location.href = 'https://www.strava.com/oauth/authorize?' + p;
  },

  async handleRedirect() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return;
    history.replaceState(null, '', this.redirectUri());
    ui.tab = 'settings';
    if (q.get('error')) return toast('Strava connection was cancelled', true);
    if (q.get('state') !== localStorage.getItem('liftlog.strava_state')) return toast('Strava sign-in could not be verified. Please try again.', true);
    localStorage.removeItem('liftlog.strava_state');
    if (!(q.get('scope') || '').includes('activity:write'))
      return toast('Please allow Lift Log to upload activities when connecting', true);
    try {
      await this.token({ grant_type: 'authorization_code', code: q.get('code') });
      toast('Connected to Strava ✓');
    } catch (e) {
      toast(e.message, true);
    }
    render();
  },

  async token(params) {
    const res = await fetch('https://www.strava.com/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({ client_id: db.settings.clientId, client_secret: db.settings.clientSecret, ...params }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error('Strava: ' + (data.message || `error ${res.status}`) + (res.status === 401 ? ' — check your Client ID/Secret' : ''));
    const athlete = data.athlete ? [data.athlete.firstname, data.athlete.lastname].filter(Boolean).join(' ') : db.strava?.athlete;
    db.strava = { access: data.access_token, refresh: data.refresh_token, expiresAt: data.expires_at, athlete };
    save();
  },

  async accessToken() {
    if (!this.connected()) throw new Error('Connect Strava in Settings first');
    if (db.strava.expiresAt - 120 < Date.now() / 1000) {
      await this.token({ grant_type: 'refresh_token', refresh_token: db.strava.refresh });
    }
    return db.strava.access;
  },

  async upload(w) {
    const token = await this.accessToken();
    const fields = {
      name: w.name,
      sport_type: 'WeightTraining',
      start_date_local: isoLocal(w.start),
      elapsed_time: String(Math.max(60, Math.round((w.end - w.start) / 1000))),
      description: describeWorkout(w),
      trainer: '1',
    };
    let res;
    try {
      res = await fetch('https://www.strava.com/api/v3/activities', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token },
        body: new URLSearchParams(fields),
      });
    } catch (_) {
      // Fallback: send the token as a form field (avoids a browser pre-flight request).
      res = await fetch('https://www.strava.com/api/v3/activities', {
        method: 'POST',
        body: new URLSearchParams({ ...fields, access_token: token }),
      });
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      db.strava = null;
      save();
      throw new Error('Strava access expired — please reconnect in Settings');
    }
    if (!res.ok) {
      const detail = (data.errors || []).map((e) => `${e.field} ${e.code}`).join(', ');
      throw new Error('Strava: ' + (data.message || `error ${res.status}`) + (detail ? ` (${detail})` : ''));
    }
    return data.id;
  },

  async disconnect() {
    try {
      const token = await this.accessToken();
      await fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: token }) });
    } catch (_) { /* disconnect locally regardless */ }
    db.strava = null;
    save();
  },
};

function isoLocal(ts) {
  const d = new Date(ts);
  const off = -d.getTimezoneOffset(), a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` +
    `${off >= 0 ? '+' : '-'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
function describeWorkout(w) {
  const prs = new Set(prsIn(w));
  const lines = [`${w.entries.length} exercises · ${setCount(w)} sets · ${fmtVol(volume(w))} lifted`, ''];
  w.entries.forEach((e) => {
    lines.push(exName(e.exerciseId) + (prs.has(e.exerciseId) ? ' 🏆 PR' : ''));
    lines.push(doneSets(e).map((s) => (s.kg ? `${num(toDisp(s.kg))} ${unit()} × ${s.reps}` : `${s.reps} reps`)).join(' · '));
    lines.push('');
  });
  if (w.notes.trim()) lines.push(w.notes.trim(), '');
  lines.push('Logged with Lift Log');
  return lines.join('\n');
}

/* =========================================================================
   Charts (SVG)
   ========================================================================= */
function lineChart(points, fmt) {
  const W = 340, H = 180, L = 40, R = 12, T = 14, B = 24;
  if (!points.length) return '';
  const xs = points.map((p) => p.t), ys = points.map((p) => p.v);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (lo === hi) { lo -= Math.max(1, lo * 0.1); hi += Math.max(1, hi * 0.1); }
  const padY = (hi - lo) * 0.12;
  lo = Math.max(0, lo - padY); hi += padY;
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const x = (t) => (x0 === x1 ? (L + W - R) / 2 : L + ((t - x0) / (x1 - x0)) * (W - L - R));
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const grid = [0, 0.5, 1].map((f) => {
    const v = lo + (hi - lo) * f, yy = y(v);
    return `<line class="grid" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text class="axis" x="${L - 6}" y="${yy + 3}" text-anchor="end">${fmt(v)}</text>`;
  }).join('');
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = points.length > 1 ? `${line}L${x(x1)},${H - B}L${x(x0)},${H - B}Z` : '';
  const dots = points.length <= 40 ? points.map((p) => `<circle class="dot" cx="${x(p.t)}" cy="${y(p.v)}" r="3.5"/>`).join('') : '';
  const xl = [x0, x1].filter((v, i, a) => a.indexOf(v) === i)
    .map((t, i, a) => `<text class="axis" x="${x(t)}" y="${H - 6}" text-anchor="${a.length === 1 ? 'middle' : i ? 'end' : 'start'}">${fmtDate(t, { month: 'short', day: 'numeric' })}</text>`).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}">
    <defs><linearGradient id="fadeAccent" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#d4ff3a" stop-opacity=".28"/><stop offset="1" stop-color="#d4ff3a" stop-opacity="0"/></linearGradient></defs>
    ${grid}${area ? `<path class="area" d="${area}"/>` : ''}<path class="line" d="${line}"/>${dots}${xl}</svg>`;
}
function barChart(values, labels, fmt) {
  const W = 340, H = 150, L = 8, R = 8, T = 18, B = 22;
  const max = Math.max(1, ...values);
  const bw = (W - L - R) / values.length;
  const bars = values.map((v, i) => {
    const h = (v / max) * (H - T - B), bx = L + i * bw + bw * 0.18, by = H - B - h;
    return `<rect class="bar ${i === values.length - 1 ? '' : 'dim'}" x="${bx}" y="${by}" width="${bw * 0.64}" height="${Math.max(h, v ? 2 : 0)}" rx="3"/>` +
      (i === values.length - 1 || v === max ? `<text class="axis" x="${bx + bw * 0.32}" y="${by - 5}" text-anchor="middle">${fmt(v)}</text>` : '');
  }).join('');
  const xl = labels.map((l, i) => ((labels.length - 1 - i) % 3 === 0 ? `<text class="axis" x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${l}</text>` : '')).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}"><line class="grid" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>${bars}${xl}</svg>`;
}

/* =========================================================================
   Views
   ========================================================================= */
const TABS = [
  ['workouts', 'Workouts', 'dumbbell'],
  ['progress', 'Progress', 'chart'],
  ['exercises', 'Exercises', 'list'],
  ['settings', 'Settings', 'gear'],
];
function tabBar() {
  return `<nav class="tabs">${TABS.map(([id, label, icon]) =>
    `<button class="${ui.tab === id ? 'on' : ''}" data-a="tab" data-tab="${id}">${ic(icon)}${label}</button>`).join('')}</nav>`;
}
function rootScreen(title, body, action = '') {
  return `<div class="screen">
    <div class="content" data-scroll="root-${ui.tab}" style="padding-top:calc(var(--safe-top) + 12px)">
      <div style="display:flex;align-items:center;justify-content:space-between"><div class="large-title">${title}</div>${action}</div>
      ${body}
    </div></div>`;
}
function pushScreen(key, title, body, right = '') {
  return `<div class="screen push ${ui.anim === 'push' ? 'anim' : ''}">
    <div class="topbar"><div class="side"><button class="link" data-a="back" style="display:flex;align-items:center;gap:2px"><span style="width:22px;height:22px;display:inline-flex">${ic('back')}</span>Back</button></div>
    <h1>${esc(title)}</h1><div class="side right">${right}</div></div>
    <div class="content" data-scroll="${key}">${body}</div></div>`;
}
const emptyState = (icon, title, text) => `<div class="empty">${ic(icon)}<div class="t">${title}</div><div>${text}</div></div>`;
const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* ---------- Workouts tab ---------- */
function workoutsView() {
  const active = activeWorkout();
  const list = finished();
  let body = active
    ? `<button class="btn" data-a="resume">${ic('dumbbell')} Resume ${esc(active.name)}</button>`
    : `<button class="btn" data-a="start">${ic('plus')} Start Workout</button>`;

  if (!isStandalone()) {
    body += `<div class="card" style="padding:14px;margin-top:14px"><div class="title" style="font-weight:650">Install on your iPhone</div>
      <div class="help" style="margin-top:4px">In Safari, tap the Share button, then <b>Add to Home Screen</b>. Lift Log will open full-screen like a normal app and keep your data safe.</div></div>`;
  }

  body += `<div class="section-title" style="display:flex;justify-content:space-between;align-items:center">Routines
    <button class="link-btn" data-a="newRoutine">+ New</button></div>`;
  body += db.routines.length
    ? `<div class="list">${db.routines.map((r) => `<div class="row">
        <button class="grow" style="text-align:left" data-a="openRoutine" data-id="${r.id}"><div class="title">${esc(r.name || 'Untitled routine')}</div>
        <div class="sub">${esc(routineSummary(r))}</div></button>
        <button class="mini-btn" data-a="startRoutine" data-id="${r.id}" ${active || !r.entries.length ? 'disabled' : ''}>Start</button></div>`).join('')}</div>`
    : `<div class="card help" style="padding:14px">Save the workouts you do often, like <i>Push</i> or <i>Legs</i>, and start them with one tap. Tap <b>+ New</b>, or open a finished workout and tap <b>Save as routine</b>.</div>`;

  if (!list.length) {
    body += emptyState('dumbbell', 'No workouts yet', 'Start a workout, add exercises and check off your sets.');
  } else {
    body += `<div class="section-title">History</div><div class="list">${list.map(workoutRow).join('')}</div>`;
  }
  return rootScreen('Workouts', body);
}
function workoutRow(w) {
  const names = w.entries.map((e) => exName(e.exerciseId)).join(' · ');
  return `<button class="row" data-a="openWorkout" data-id="${w.id}">
    <div class="grow"><div class="title">${esc(w.name)} ${w.stravaId ? '<span class="pill strava">Strava ✓</span>' : ''}</div>
    <div class="sub">${fmtDate(w.start)} · ${shortDur(w.end - w.start)} · ${setCount(w)} sets · ${fmtVol(volume(w))}</div>
    <div class="sub">${esc(names)}</div></div><span class="chev" style="width:18px">${ic('chev')}</span></button>`;
}

function workoutDetail(id) {
  const w = wById(id);
  if (!w) return pushScreen('gone', 'Workout', emptyState('dumbbell', 'Workout not found', ''));
  const prs = new Set(prsIn(w));
  let body = `<div class="muted small" style="margin:2px 4px 12px">${fmtDate(w.start, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })} · ${fmtTime(w.start)}</div>
    <div class="stats">
      <div class="stat"><div class="v">${shortDur(w.end - w.start)}</div><div class="l">Duration</div></div>
      <div class="stat"><div class="v">${setCount(w)}</div><div class="l">Sets</div></div>
      <div class="stat"><div class="v">${Math.round(toDisp(volume(w))).toLocaleString()}</div><div class="l">Volume (${unit()})</div></div>
    </div>`;
  body += w.entries.map((e) => `<div class="exercise">
      <div class="exercise-head"><button class="name" style="text-align:left" data-a="openExercise" data-id="${e.exerciseId}">${esc(exName(e.exerciseId))}</button>
      ${prs.has(e.exerciseId) ? '<span class="pill pr">PR</span>' : ''}</div>
      ${doneSets(e).map((s, i) => `<div style="display:flex;gap:12px;margin-top:8px;font-variant-numeric:tabular-nums">
        <span class="muted" style="width:20px">${i + 1}</span><span>${s.kg ? fmtW(s.kg) + ' × ' + s.reps : s.reps + ' reps'}</span>
        <span class="muted small" style="margin-left:auto">${s.kg ? 'e1RM ' + fmtW(e1rm(s.kg, s.reps)) : ''}</span></div>`).join('')}
    </div>`).join('');
  if (w.notes.trim()) body += `<div class="section-title">Notes</div><div class="card" style="padding:14px;white-space:pre-wrap">${esc(w.notes)}</div>`;

  body += `<div class="section-title">Strava</div>`;
  if (w.stravaId) {
    body += `<a class="btn strava" href="https://www.strava.com/activities/${w.stravaId}" target="_blank" rel="noopener">View on Strava</a>`;
  } else if (Strava.connected()) {
    const busy = ui.uploading.has(w.id);
    body += `<button class="btn strava" data-a="upload" data-id="${w.id}" ${busy ? 'disabled' : ''}>${busy ? 'Uploading…' : 'Upload to Strava'}</button>`;
  } else {
    body += `<div class="card help" style="padding:14px">Connect Strava in <b>Settings</b> to post your workouts there automatically.</div>`;
  }

  body += `<div class="section-title">Apple Health</div>
    <button class="btn secondary" data-a="health" data-id="${w.id}">${w.healthAt ? 'Send to Apple Health again' : 'Send to Apple Health'}</button>
    ${w.healthAt ? `<div class="muted small" style="margin:6px 4px 0">Sent ${fmtDate(w.healthAt)} · ${fmtTime(w.healthAt)}</div>` : ''}`;

  body += `<div style="margin-top:22px;display:grid;gap:10px">
    <button class="btn secondary" data-a="repeat" data-id="${w.id}">${ic('repeat')} Repeat this workout</button>
    <button class="btn secondary" data-a="saveRoutine" data-id="${w.id}">${ic('list')} Save as routine</button>
    <button class="btn danger" data-a="deleteWorkout" data-id="${w.id}">Delete workout</button></div>`;
  return pushScreen('w-' + id, w.name, body);
}

/* ---------- Routine editor ---------- */
function routineDetail(id) {
  const r = rById(id);
  if (!r) return pushScreen('gone', 'Routine', emptyState('list', 'Routine not found', ''));
  const active = activeWorkout();
  let body = `<input class="name-input" data-in="rname" data-id="${r.id}" value="${esc(r.name)}" placeholder="Routine name" aria-label="Routine name">
    <div class="muted small">Changes save automatically. Weights and reps are filled in from your last session when you start.</div>`;

  body += r.entries.map((e, i) => {
    const last = lastSession(e.exerciseId);
    return `<div class="exercise">
      <div class="exercise-head"><div class="name">${esc(exName(e.exerciseId))}</div>
        <button class="icon-btn" data-a="routineMove" data-id="${r.id}" data-i="${i}" data-dir="-1" aria-label="Move up" ${i ? '' : 'disabled style="opacity:.3"'}>${ic('up')}</button>
        <button class="icon-btn" data-a="routineMove" data-id="${r.id}" data-i="${i}" data-dir="1" aria-label="Move down" ${i < r.entries.length - 1 ? '' : 'disabled style="opacity:.3"'}>${ic('down')}</button>
        <button class="icon-btn" data-a="routineRemove" data-id="${r.id}" data-i="${i}" aria-label="Remove exercise">${ic('trash')}</button></div>
      ${last ? `<div class="last">Last (${fmtDate(last.w.start, { month: 'short', day: 'numeric' })}): ${setsSummary(last.sets)}</div>` : ''}
      <div class="set-actions" style="align-items:center"><button data-a="routineSets" data-id="${r.id}" data-i="${i}" data-d="-1" aria-label="Fewer sets">−</button>
        <div style="flex:1.4;text-align:center;font-weight:650">${e.sets} set${e.sets > 1 ? 's' : ''}</div>
        <button data-a="routineSets" data-id="${r.id}" data-i="${i}" data-d="1" aria-label="More sets">+</button></div>
    </div>`;
  }).join('');

  if (!r.entries.length) body += emptyState('list', 'No exercises yet', 'Add the exercises you do in this routine.');
  body += `<button class="btn secondary" style="margin-top:14px" data-a="routineAddExercise" data-id="${r.id}">${ic('plus')} Add Exercises</button>
    <div style="margin-top:22px;display:grid;gap:10px">
    <button class="btn" data-a="startRoutine" data-id="${r.id}" ${active || !r.entries.length ? 'disabled' : ''}>${ic('dumbbell')} Start this routine</button>
    ${active ? '<div class="muted small" style="text-align:center">Finish your current workout to start another.</div>' : ''}
    <button class="btn danger" data-a="deleteRoutine" data-id="${r.id}">Delete routine</button></div>`;
  return pushScreen('r-' + id, r.name || 'Routine', body);
}

/* ---------- Active workout ---------- */
function activeView() {
  const w = activeWorkout();
  let body = `<input class="name-input" data-in="wname" value="${esc(w.name)}" aria-label="Workout name">
    <div class="muted small">${fmtDate(w.start)} · started ${fmtTime(w.start)}</div>`;

  body += w.entries.map((e) => {
    const last = lastSession(e.exerciseId, w.id);
    return `<div class="exercise">
      <div class="exercise-head"><div class="name">${esc(exName(e.exerciseId))}</div>
        <button class="icon-btn" data-a="removeEntry" data-e="${e.id}" aria-label="Remove exercise">${ic('trash')}</button></div>
      ${last ? `<div class="last">Last (${fmtDate(last.w.start, { month: 'short', day: 'numeric' })}): ${setsSummary(last.sets)}</div>` : ''}
      <div class="set-grid"><div class="h">Set</div><div class="h">${unit()}</div><div class="h">Reps</div><div class="h">✓</div></div>
      ${e.sets.map((s, i) => `<div class="set-grid ${s.done ? 'done-row' : ''}" style="margin-top:8px">
        <div class="n">${i + 1}</div>
        <input data-in="kg" data-e="${e.id}" data-s="${s.id}" inputmode="decimal" placeholder="0" value="${inputVal(s.kg)}" aria-label="Weight">
        <input data-in="reps" data-e="${e.id}" data-s="${s.id}" inputmode="numeric" pattern="[0-9]*" placeholder="0" value="${s.reps || ''}" aria-label="Reps">
        <button class="check ${s.done ? 'on' : ''}" data-a="toggleSet" data-e="${e.id}" data-s="${s.id}" aria-label="Complete set">${ic('check')}</button>
      </div>`).join('')}
      <div class="set-actions"><button data-a="addSet" data-e="${e.id}">+ Add set</button>
        ${e.sets.length ? `<button data-a="removeSet" data-e="${e.id}">− Remove set</button>` : ''}</div>
    </div>`;
  }).join('');

  if (!w.entries.length) body += emptyState('dumbbell', 'Add your first exercise', 'Your sets from last time are filled in automatically.');
  body += `<button class="btn secondary" style="margin-top:14px" data-a="addExercise">${ic('plus')} Add Exercise</button>
    <div class="section-title">Notes</div><textarea data-in="wnotes" placeholder="How did it feel?">${esc(w.notes)}</textarea>
    <button class="btn danger" style="margin-top:18px" data-a="discard">Discard workout</button>
    <div style="height:${ui.rest ? 90 : 10}px"></div>`;

  const rest = ui.rest ? `<div class="rest-bar"><div class="time" id="rest-time">--</div>
      <div class="grow"><div class="small muted">Rest</div><div class="track"><div class="fill" id="rest-fill"></div></div></div>
      <button data-a="restAdd">+30s</button><button data-a="restSkip">Skip</button></div>` : '';

  return `<div class="screen cover ${ui.anim === 'cover' ? 'anim' : ''}">
    <div class="topbar"><div class="side"><button class="link" data-a="minimize" aria-label="Minimise" style="width:28px;height:28px">${ic('down')}</button></div>
      <h1 class="timer-big" id="elapsed">${clock(Date.now() - w.start)}</h1>
      <div class="side right"><button class="link" style="font-weight:750" data-a="finish">Finish</button></div></div>
    <div class="content" data-scroll="active" style="padding-bottom:calc(var(--safe-bottom) + 24px)">${body}</div>${rest}</div>`;
}

/* ---------- Sheets ---------- */
function sheetView() {
  const s = ui.sheet;
  const anim = ui.anim === 'sheet' ? '' : 'style="animation:none"';
  if (s.type === 'picker') {
    return `<div class="sheet-backdrop" data-a="closeSheet" ${anim}></div><div class="sheet" ${anim}>
      <div class="topbar"><div class="side"><button class="link" data-a="closeSheet">Cancel</button></div><h1>Add Exercises</h1>
      <div class="side right"><button class="link" style="font-weight:750" data-a="pickAdd" id="pick-add">${s.selected.length ? `Add (${s.selected.length})` : ''}</button></div></div>
      <div class="content" data-scroll="sheet"><input class="search" type="search" data-in="pickSearch" placeholder="Search exercises" value="${esc(s.search)}">
      <div id="picker-list">${pickerList()}</div></div></div>`;
  }
  if (s.type === 'newEx') {
    return `<div class="sheet-backdrop" data-a="closeSheet" ${anim}></div><div class="sheet short" ${anim}>
      <div class="topbar"><div class="side"><button class="link" data-a="closeSheet">Cancel</button></div><h1>New Exercise</h1>
      <div class="side right"><button class="link" style="font-weight:750" data-a="saveExercise">Save</button></div></div>
      <div class="content"><div class="field"><label>Name</label><input id="nx-name" value="${esc(s.name)}" placeholder="e.g. Cable Lateral Raise" autocomplete="off"></div>
      <div class="field"><label>Category</label><select id="nx-cat">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></div></div></div>`;
  }
  return '';
}
function filteredExercises(q) {
  q = q.trim().toLowerCase();
  return db.exercises.filter((e) => !q || e.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
}
function pickerList() {
  const s = ui.sheet;
  const items = filteredExercises(s.search);
  const create = `<div class="list" style="margin-bottom:6px"><button class="row" data-a="newExercise">
    <span style="width:22px;color:var(--accent)">${ic('plus')}</span><div class="grow title" style="color:var(--accent)">Create ${s.search.trim() ? `“${esc(s.search.trim())}”` : 'custom exercise'}</div></button></div>`;
  const groups = CATEGORIES.map((cat) => {
    const list = items.filter((e) => e.cat === cat);
    if (!list.length) return '';
    return `<div class="section-title">${cat}</div><div class="list">${list.map((e) => {
      const on = s.selected.includes(e.id);
      return `<button class="row pick-row ${on ? 'on' : ''}" data-a="pickToggle" data-id="${e.id}">
        <div class="grow title">${esc(e.name)}</div><span class="tick">${on ? ic('check') : ''}</span></button>`;
    }).join('')}</div>`;
  }).join('');
  return create + (groups || emptyState('search', 'No matches', 'Create it as a custom exercise above.'));
}

/* ---------- Progress tab ---------- */
function progressView() {
  const list = finished();
  if (!list.length) return rootScreen('Progress', emptyState('chart', 'Nothing to chart yet', 'Finish a workout and your progress will show up here.'));

  const now = Date.now(), ws = weekStart(now);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const weeks = [];
  for (let i = 11; i >= 0; i--) { const d = new Date(ws); d.setDate(d.getDate() - 7 * i); weeks.push(d.getTime()); }
  const perWeek = weeks.map((start, i) => list.filter((w) => w.start >= start && (i === 11 || w.start < weeks[i + 1])));
  const labels = weeks.map((t) => fmtDate(t, { month: 'numeric', day: 'numeric' }));

  let body = `<div class="stats">
    <div class="stat"><div class="v">${list.filter((w) => w.start >= ws).length}</div><div class="l">This week</div></div>
    <div class="stat"><div class="v">${list.filter((w) => w.start >= monthStart).length}</div><div class="l">This month</div></div>
    <div class="stat"><div class="v">${list.length}</div><div class="l">All time</div></div></div>`;

  body += `<div class="section-title">Workouts per week</div><div class="card chart-card">${barChart(perWeek.map((w) => w.length), labels, (v) => v)}</div>`;
  body += `<div class="section-title">Weekly volume (${unit()})</div><div class="card chart-card">${barChart(perWeek.map((ws2) => toDisp(ws2.reduce((t, w) => t + volume(w), 0))), labels, (v) => (v >= 1000 ? num(v / 1000) + 'k' : Math.round(v)))}</div>`;

  const records = db.exercises.map((ex) => ({ ex, h: exHistory(ex.id) })).filter((r) => r.h.length)
    .sort((a, b) => b.h[b.h.length - 1].w.start - a.h[a.h.length - 1].w.start);
  body += `<div class="section-title">Personal records</div><div class="list">${records.map(({ ex, h }) => {
    const all = h.flatMap((x) => x.sets);
    const best = maxKg(all);
    return `<button class="row" data-a="openExercise" data-id="${ex.id}"><div class="grow"><div class="title">${esc(ex.name)}</div>
      <div class="sub">${best ? `Top set ${fmtW(best)} · est. 1RM ${fmtW(bestE1rm(all))}` : `Best ${Math.max(...all.map((s) => s.reps))} reps`} · ${h.length} session${h.length > 1 ? 's' : ''}</div></div>
      <span class="chev" style="width:18px">${ic('chev')}</span></button>`;
  }).join('')}</div>`;
  return rootScreen('Progress', body);
}

const METRICS = {
  e1rm: { label: 'Est. 1RM', val: (sets) => toDisp(bestE1rm(sets)), fmt: (v) => num(v) },
  top: { label: 'Top set', val: (sets) => toDisp(maxKg(sets)), fmt: (v) => num(v) },
  vol: { label: 'Volume', val: (sets) => toDisp(sets.reduce((t, s) => t + s.kg * s.reps, 0)), fmt: (v) => (v >= 1000 ? num(v / 1000) + 'k' : Math.round(v)) },
  reps: { label: 'Best reps', val: (sets) => Math.max(...sets.map((s) => s.reps)), fmt: (v) => Math.round(v) },
};
function exerciseDetail(id) {
  const ex = exById(id);
  if (!ex) return pushScreen('gone', 'Exercise', emptyState('list', 'Exercise not found', ''));
  const h = exHistory(id);
  const del = ex.custom && !db.workouts.some((w) => w.entries.some((e) => e.exerciseId === id))
    && !db.routines.some((r) => r.entries.some((e) => e.exerciseId === id))
    ? `<button class="link danger" data-a="deleteExercise" data-id="${id}">Delete</button>` : '';
  if (!h.length) return pushScreen('e-' + id, ex.name, emptyState('chart', 'No history yet', `Log ${esc(ex.name)} in a workout to see your progress.`), del);

  const m = METRICS[ui.metric];
  const pts = h.map((x) => ({ t: x.w.start, v: m.val(x.sets) }));
  const latest = pts[pts.length - 1].v, first = pts[0].v;
  const change = first ? ((latest - first) / first) * 100 : 0;
  const all = h.flatMap((x) => x.sets);

  let body = `<div class="seg">${Object.entries(METRICS).map(([k, v]) => `<button class="${ui.metric === k ? 'on' : ''}" data-a="metric" data-m="${k}">${v.label}</button>`).join('')}</div>
    <div class="card chart-card" style="margin-top:12px"><div class="hdr"><div><div class="big">${m.fmt(latest)}${ui.metric === 'reps' ? '' : ' ' + unit()}</div><div class="small muted">Latest ${m.label.toLowerCase()}</div></div>
    ${h.length > 1 ? `<div class="small" style="color:${change >= 0 ? 'var(--accent)' : 'var(--danger)'};font-weight:700">${change >= 0 ? '+' : ''}${num(change)}% since first</div>` : ''}</div>
    ${lineChart(pts, m.fmt)}</div>
    <div class="stats" style="margin-top:12px">
      <div class="stat"><div class="v">${maxKg(all) ? num(toDisp(bestE1rm(all))) : '–'}</div><div class="l">Best e1RM (${unit()})</div></div>
      <div class="stat"><div class="v">${maxKg(all) ? num(toDisp(maxKg(all))) : '–'}</div><div class="l">Heaviest (${unit()})</div></div>
      <div class="stat"><div class="v">${h.length}</div><div class="l">Sessions</div></div></div>
    <div class="section-title">History</div><div class="list">${h.slice().reverse().map((x) => `<button class="row" data-a="openWorkout" data-id="${x.w.id}">
      <div class="grow"><div class="title">${fmtDate(x.w.start)}</div><div class="sub">${setsSummary(x.sets)}${maxKg(x.sets) ? ' ' + unit() : ''}</div></div>
      <span class="chev" style="width:18px">${ic('chev')}</span></button>`).join('')}</div>`;
  return pushScreen('e-' + id, ex.name, body, del);
}

/* ---------- Exercises tab ---------- */
function exercisesView() {
  const add = `<button class="icon-btn" style="color:var(--accent);width:40px;height:40px" data-a="newExercise" aria-label="New exercise">${ic('plus')}</button>`;
  return rootScreen('Exercises', `<input class="search" type="search" data-in="libSearch" placeholder="Search exercises" value="${esc(ui.libSearch)}">
    <div id="lib-list">${libraryList()}</div>`, add);
}
function libraryList() {
  const items = filteredExercises(ui.libSearch);
  const out = CATEGORIES.map((cat) => {
    const list = items.filter((e) => e.cat === cat);
    if (!list.length) return '';
    return `<div class="section-title">${cat}</div><div class="list">${list.map((e) => {
      const n = exHistory(e.id).length;
      return `<button class="row" data-a="openExercise" data-id="${e.id}"><div class="grow"><div class="title">${esc(e.name)}</div>
        <div class="sub">${n ? `${n} session${n > 1 ? 's' : ''}` : 'Not logged yet'}${e.custom ? ' · Custom' : ''}</div></div>
        <span class="chev" style="width:18px">${ic('chev')}</span></button>`;
    }).join('')}</div>`;
  }).join('');
  return out || emptyState('search', 'No matches', 'Tap + to create a custom exercise.');
}

/* ---------- Settings tab ---------- */
function settingsView() {
  const s = db.settings;
  const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button class="${String(s[key]) === String(v) ? 'on' : ''}" data-a="setting" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const toggle = (key) => `<label class="toggle"><input type="checkbox" data-ch="${key}" ${s[key] ? 'checked' : ''}><span></span></label>`;

  let body = `<div class="section-title">Units</div>${seg('unit', [['kg', 'Kilograms'], ['lb', 'Pounds']])}
    <div class="section-title">Rest timer</div>${seg('rest', [[60, '1:00'], [90, '1:30'], [120, '2:00'], [180, '3:00'], [0, 'Off']])}
    <div class="list" style="margin-top:10px"><div class="row"><div class="grow title">Beep when rest is over</div>${toggle('restSound')}</div></div>
    <div class="section-title">Strava</div>`;

  if (Strava.connected()) {
    body += `<div class="list"><div class="row"><div class="grow"><div class="title">Connected${db.strava.athlete ? ' as ' + esc(db.strava.athlete) : ''}</div>
      <div class="sub">Workouts are posted as Weight Training</div></div><span class="pill strava">✓</span></div>
      <div class="row"><div class="grow title">Upload automatically when I finish</div>${toggle('autoUpload')}</div></div>
      <button class="btn danger" style="margin-top:8px" data-a="stravaDisconnect">Disconnect Strava</button>`;
  } else {
    body += `<div class="card" style="padding:14px"><div class="help">One-time setup (about 3 minutes):
      <ol><li>On strava.com, open <b>Settings → My API Application</b> (<a href="https://www.strava.com/settings/api" target="_blank" rel="noopener">strava.com/settings/api</a>) and create an app. Any name and website will do.</li>
      <li>Set <b>Authorization Callback Domain</b> to <code>${esc(location.hostname || 'your-site-domain')}</code></li>
      <li>Copy the <b>Client ID</b> and <b>Client Secret</b> below, then tap Connect.</li></ol>
      They're stored only on this phone.</div>
      <div class="field" style="margin-top:12px"><label>Client ID</label><input data-in="clientId" inputmode="numeric" value="${esc(s.clientId)}" placeholder="12345" autocomplete="off"></div>
      <div class="field"><label>Client Secret</label><input data-in="clientSecret" type="password" value="${esc(s.clientSecret)}" placeholder="••••••••" autocomplete="off"></div>
      <button class="btn strava" data-a="stravaConnect">Connect with Strava</button></div>`;
  }

  body += `<div class="section-title">Apple Health</div>
    <div class="card" style="padding:14px"><div class="help">Web apps can't write to Health directly, so Lift Log hands each workout to a shortcut. Build it once in the <b>Shortcuts</b> app:
      <ol><li>Create a new shortcut and name it exactly as below.</li>
      <li>Add <b>Get Dictionary from Input</b> and set it to use the <b>Shortcut Input</b>.</li>
      <li>Add <b>Get Dictionary Value</b> twice: once for the key <code>start</code> and once for <code>minutes</code>.</li>
      <li>Add <b>Log Workout</b>. Set the type to <b>Traditional Strength Training</b>, the start date to <code>start</code>, and the duration to <code>minutes</code> minutes.</li>
      <li>Run it once from a workout and allow access to Health when iOS asks.</li></ol></div>
      <div class="field" style="margin-top:12px"><label>Shortcut name</label><input data-in="healthShortcut" value="${esc(s.healthShortcut)}" autocomplete="off"></div></div>
    <div class="list" style="margin-top:10px"><div class="row"><div class="grow"><div class="title">Send automatically when I finish</div>
      <div class="sub">Opens Shortcuts after each workout</div></div>${toggle('healthAuto')}</div></div>`;

  const n = finished().length;
  body += `<div class="section-title">Your data</div>
    <div class="help" style="margin:0 4px 10px">Everything is saved on this phone. Export a backup now and then — you can restore it on any device.</div>
    <div style="display:grid;gap:10px"><button class="btn secondary" data-a="exportData">Export backup (${n} workout${n === 1 ? '' : 's'})</button>
    <button class="btn secondary" data-a="importData">Restore from backup</button></div>
    <input type="file" id="import-file" accept="application/json,.json" data-ch="importFile" hidden>
    <div class="muted small" style="text-align:center;margin-top:28px">Lift Log 1.0</div>`;
  return rootScreen('Settings', body);
}

/* =========================================================================
   Render
   ========================================================================= */
function render() {
  const scrolls = {};
  document.querySelectorAll('[data-scroll]').forEach((el) => (scrolls[el.dataset.scroll] = el.scrollTop));

  const root = { workouts: workoutsView, progress: progressView, exercises: exercisesView, settings: settingsView }[ui.tab]();
  const top = ui.stack[ui.stack.length - 1];
  const pushed = top ? { workout: workoutDetail, exercise: exerciseDetail, routine: routineDetail }[top.type](top.id) : '';
  $('#app').innerHTML = root + pushed + tabBar();

  if (ui.activeOpen && !activeWorkout()) ui.activeOpen = false;
  $('#layer').innerHTML = (ui.activeOpen ? activeView() : '') + (ui.sheet ? sheetView() : '');

  document.querySelectorAll('[data-scroll]').forEach((el) => {
    if (scrolls[el.dataset.scroll] != null) el.scrollTop = scrolls[el.dataset.scroll];
  });
  ui.anim = null;
  tick();
}

function tick() {
  const w = activeWorkout();
  const el = $('#elapsed');
  if (el && w) el.textContent = clock(Date.now() - w.start);
  if (ui.rest) {
    const left = ui.rest.end - Date.now();
    const t = $('#rest-time'), f = $('#rest-fill');
    if (t) { t.textContent = left > 0 ? clock(left + 999) : 'Go!'; t.classList.toggle('done', left <= 0); }
    if (f) f.style.width = Math.max(0, (left / ui.rest.total) * 100) + '%';
    if (left < -15000) { ui.rest = null; render(); }
  }
}

/* =========================================================================
   Events
   ========================================================================= */
const actions = {
  tab: (d) => { ui.tab = d.tab; ui.stack = []; render(); $('[data-scroll^="root"]')?.scrollTo(0, 0); },
  back: () => {
    const top = ui.stack.pop();
    // A brand-new routine that was left empty and unnamed isn't worth keeping.
    const r = top?.type === 'routine' && rById(top.id);
    if (r && !r.entries.length && (!r.name.trim() || r.name === 'New Routine')) { db.routines = db.routines.filter((x) => x !== r); save(); }
    render();
  },
  openWorkout: (d) => { ui.stack.push({ type: 'workout', id: d.id }); ui.anim = 'push'; ui.activeOpen = false; render(); },
  openExercise: (d) => { ui.stack.push({ type: 'exercise', id: d.id }); ui.anim = 'push'; render(); },
  start: () => startWorkout(),
  resume: () => openActive(),
  repeat: (d) => {
    if (activeWorkout()) { toast('Finish or discard your current workout first', true); return openActive(); }
    startWorkout(wById(d.id));
  },
  newRoutine: () => newRoutine(),
  saveRoutine: (d) => { newRoutine(wById(d.id)); toast('Routine saved — rename or adjust it here'); },
  openRoutine: (d) => { ui.stack.push({ type: 'routine', id: d.id }); ui.anim = 'push'; render(); },
  startRoutine: (d) => startRoutine(d.id),
  routineAddExercise: (d) => { ui.sheet = { type: 'picker', search: '', selected: [], routineId: d.id }; ui.anim = 'sheet'; render(); },
  routineSets: (d) => {
    const e = rById(d.id)?.entries[d.i];
    if (!e) return;
    e.sets = Math.min(20, Math.max(1, e.sets + Number(d.d)));
    save();
    render();
  },
  routineMove: (d) => {
    const list = rById(d.id)?.entries;
    const i = Number(d.i), j = i + Number(d.dir);
    if (!list || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    save();
    render();
  },
  routineRemove: (d) => {
    const r = rById(d.id);
    if (!r) return;
    r.entries.splice(Number(d.i), 1);
    save();
    render();
  },
  deleteRoutine: (d) => {
    const r = rById(d.id);
    if (!r || !confirm(`Delete the routine “${r.name || 'Untitled routine'}”? Your past workouts are kept.`)) return;
    db.routines = db.routines.filter((x) => x.id !== d.id);
    save();
    ui.stack.pop();
    render();
  },
  minimize: () => { ui.activeOpen = false; render(); },
  finish: () => finishWorkout(),
  discard: () => discardWorkout(),

  addExercise: () => { ui.sheet = { type: 'picker', search: '', selected: [] }; ui.anim = 'sheet'; render(); },
  pickToggle: (d) => {
    const sel = ui.sheet.selected;
    const i = sel.indexOf(d.id);
    i >= 0 ? sel.splice(i, 1) : sel.push(d.id);
    $('#picker-list').innerHTML = pickerList();
    $('#pick-add').textContent = sel.length ? `Add (${sel.length})` : '';
  },
  pickAdd: () => {
    const { selected, routineId } = ui.sheet;
    if (routineId) {
      const r = rById(routineId);
      selected.forEach((exerciseId) => r?.entries.push({ exerciseId, sets: Math.max(1, lastSession(exerciseId)?.sets.length || 3) }));
      save();
    } else addExercises(selected);
    ui.sheet = null;
    render();
  },
  closeSheet: () => { ui.sheet = ui.sheet?.from || null; render(); },
  newExercise: () => {
    const from = ui.sheet?.type === 'picker' ? ui.sheet : null;
    ui.sheet = { type: 'newEx', name: from?.search.trim() || '', from };
    ui.anim = from ? null : 'sheet';
    render();
    setTimeout(() => $('#nx-name')?.focus(), 50);
  },
  saveExercise: () => {
    const name = $('#nx-name').value.trim().replace(/\s+/g, ' ');
    if (!name) return toast('Give the exercise a name', true);
    if (db.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase())) return toast('That exercise already exists', true);
    const ex = { id: uid(), name, cat: $('#nx-cat').value, custom: true };
    db.exercises.push(ex);
    save();
    const from = ui.sheet.from;
    if (from) { from.selected.push(ex.id); from.search = ''; ui.sheet = from; } else ui.sheet = null;
    toast(`Added ${name}`);
    render();
  },
  deleteExercise: (d) => {
    if (!confirm('Delete this custom exercise?')) return;
    db.exercises = db.exercises.filter((e) => e.id !== d.id);
    save();
    ui.stack.pop();
    render();
  },

  toggleSet: (d) => {
    const { set } = findSet(d.e, d.s);
    if (!set) return;
    set.done = !set.done;
    save();
    if (set.done && db.settings.rest > 0) startRest();
    if (navigator.vibrate) navigator.vibrate(10);
    render();
  },
  addSet: (d) => {
    const w = activeWorkout();
    const e = w.entries.find((x) => x.id === d.e);
    const last = e.sets[e.sets.length - 1];
    e.sets.push({ id: uid(), kg: last?.kg || 0, reps: last?.reps || 10, done: false });
    save();
    render();
  },
  removeSet: (d) => {
    const e = activeWorkout().entries.find((x) => x.id === d.e);
    e.sets.pop();
    save();
    render();
  },
  removeEntry: (d) => {
    const w = activeWorkout();
    const e = w.entries.find((x) => x.id === d.e);
    if (doneSets(e).length && !confirm(`Remove ${exName(e.exerciseId)} and its sets?`)) return;
    w.entries = w.entries.filter((x) => x.id !== d.e);
    save();
    render();
  },
  restAdd: () => {
    if (!ui.rest) return;
    const left = Math.max(0, ui.rest.end - Date.now()) + 30000;
    ui.rest = { end: Date.now() + left, total: Math.max(ui.rest.total, left) };
    scheduleBeep(left / 1000);
    tick();
  },
  restSkip: () => { ui.rest = null; cancelBeep(); render(); },

  upload: (d) => uploadWorkout(d.id),
  health: (d) => sendToHealth(d.id),
  deleteWorkout: (d) => {
    if (!confirm('Delete this workout? This cannot be undone.' + (wById(d.id)?.stravaId ? ' (It stays on Strava.)' : ''))) return;
    db.workouts = db.workouts.filter((w) => w.id !== d.id);
    save();
    ui.stack.pop();
    render();
  },
  metric: (d) => { ui.metric = d.m; render(); },

  setting: (d) => { db.settings[d.k] = d.k === 'rest' ? Number(d.v) : d.v; save(); render(); },
  stravaConnect: () => Strava.connect(),
  stravaDisconnect: async () => {
    if (!confirm('Disconnect Strava? Workouts already uploaded stay on Strava.')) return;
    await Strava.disconnect();
    toast('Strava disconnected');
    render();
  },
  exportData: async () => {
    const data = JSON.stringify({ app: 'liftlog', version: 1, exportedAt: new Date().toISOString(), exercises: db.exercises, workouts: db.workouts, routines: db.routines, settings: { unit: db.settings.unit, rest: db.settings.rest } });
    const name = `liftlog-backup-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([data], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: 'Lift Log backup' }); } catch (_) {}
    } else {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  },
  importData: () => $('#import-file').click(),
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-a]');
  if (!el) return;
  const fn = actions[el.dataset.a];
  if (fn) { ev.preventDefault(); fn(el.dataset, el); }
});

const inputs = {
  wname: (v) => { activeWorkout().name = v; },
  wnotes: (v) => { activeWorkout().notes = v; },
  rname: (v, d) => { const r = rById(d.id); if (r) r.name = v; },
  kg: (v, d) => { const { set } = findSet(d.e, d.s); if (set) set.kg = Math.max(0, fromDisp(parseFloat(v.replace(',', '.')) || 0)); },
  reps: (v, d) => { const { set } = findSet(d.e, d.s); if (set) set.reps = Math.max(0, parseInt(v, 10) || 0); },
  clientId: (v) => { db.settings.clientId = v.trim(); },
  clientSecret: (v) => { db.settings.clientSecret = v.trim(); },
  healthShortcut: (v) => { db.settings.healthShortcut = v; },
  pickSearch: (v) => { ui.sheet.search = v; $('#picker-list').innerHTML = pickerList(); return false; },
  libSearch: (v) => { ui.libSearch = v; $('#lib-list').innerHTML = libraryList(); return false; },
};
document.addEventListener('input', (ev) => {
  const el = ev.target;
  const fn = inputs[el.dataset?.in];
  if (fn && fn(el.value, el.dataset) !== false) save();
});
document.addEventListener('focusin', (ev) => {
  if (ev.target.matches('.set-grid input')) setTimeout(() => ev.target.select(), 0);
});

document.addEventListener('change', async (ev) => {
  const el = ev.target, key = el.dataset?.ch;
  if (!key) return;
  if (key === 'importFile') {
    const file = el.files[0];
    el.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.exercises) || !Array.isArray(data.workouts)) throw new Error();
      if (!confirm(`Replace your data with this backup (${data.workouts.length} workouts)?`)) return;
      db.exercises = data.exercises;
      db.workouts = data.workouts;
      db.routines = Array.isArray(data.routines) ? data.routines : [];
      if (data.settings) Object.assign(db.settings, data.settings);
      save();
      toast('Backup restored ✓');
      render();
    } catch (_) {
      toast('That file is not a Lift Log backup', true);
    }
    return;
  }
  db.settings[key] = el.checked;
  save();
});

/* =========================================================================
   Start
   ========================================================================= */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (activeWorkout()) ui.activeOpen = true;
render();
Strava.handleRedirect().then(render);
setInterval(tick, 500);
