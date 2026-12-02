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
  plates: 'M2 12h20M6 6v12M9 8v8M18 6v12M15 8v8',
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

// Exercises where you lift your own body; the weight field is extra load (or assistance).
const BODYWEIGHT = ['Push-Up', 'Dips', 'Pull-Up', 'Chin-Up', 'Hanging Leg Raise'];
// Plates you can tick in Settings, per unit (the weight of one plate).
const PLATE_CHOICES = { kg: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5], lb: [55, 45, 35, 25, 10, 5, 2.5, 1.25] };

function freshDB() {
  return {
    version: 1,
    exercises: SEED.map(([name, cat]) => ({ id: uid(), name, cat, custom: false, bw: BODYWEIGHT.includes(name) })),
    workouts: [],
    routines: [],       // { id, name, entries: [{ exerciseId, sets, ss? }] }, sets = how many sets to plan
    bodyweights: [],    // { id, t, kg }
    settings: {
      unit: 'kg', rest: 90, restSound: true, autoUpload: true, clientId: '', clientSecret: '', healthAuto: false, healthShortcut: 'Lift Log to Health',
      rpe: false, incKg: 2.5, incLb: 5, barKg: 20, barLb: 45, effort: 'auto',
      platesKg: [25, 20, 15, 10, 5, 2.5, 1.25], platesLb: [45, 35, 25, 10, 5, 2.5],
    },
    strava: null,
  };
}
function migrate(d) {
  d.settings = { ...freshDB().settings, ...(d.settings || {}) };
  if (!Array.isArray(d.routines)) d.routines = [];
  if (!Array.isArray(d.bodyweights)) d.bodyweights = [];
  d.exercises.forEach((e) => { if (e.bw === undefined) e.bw = !e.custom && BODYWEIGHT.includes(e.name); });
  return d;
}
function loadDB() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.exercises) && Array.isArray(d.workouts)) return migrate(d);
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
/** Completed sets that count: warm-ups are left out of volume, charts and PRs. */
const workSets = (entry) => doneSets(entry).filter((s) => !s.warmup);
const e1rm = (kg, reps) => (kg <= 0 || reps <= 0 ? 0 : reps === 1 ? kg : kg * (1 + reps / 30));

/** Your logged bodyweight (kg) closest before `ts`, else the earliest one, else 0. */
function bwAt(ts) {
  let before = null, first = null;
  for (const b of db.bodyweights) {
    if (b.t <= ts && (!before || b.t > before.t)) before = b;
    if (!first || b.t < first.t) first = b;
  }
  return (before || first)?.kg || 0;
}
/** Work sets of one entry with `load`: the weight actually moved (bodyweight ± the weight field for bodyweight exercises). */
const withLoad = (w, e) => {
  const bw = exById(e.exerciseId)?.bw;
  return workSets(e).map((s) => ({ ...s, assist: !!e.assist, load: bw ? Math.max(0, bwAt(w.start) + (e.assist ? -s.kg : s.kg)) : s.kg }));
};
const load = (s) => s.load ?? s.kg;
const volume = (w) => w.entries.reduce((t, e) => t + withLoad(w, e).reduce((a, s) => a + s.load * s.reps, 0), 0);
const setCount = (w) => w.entries.reduce((t, e) => t + workSets(e).length, 0);

/** Finished sessions for one exercise, oldest first: [{ w, sets }] (work sets with load) */
function exHistory(exId) {
  return finished()
    .slice()
    .reverse()
    .map((w) => ({ w, sets: w.entries.filter((e) => e.exerciseId === exId).flatMap((e) => withLoad(w, e)) }))
    .filter((h) => h.sets.length);
}
function lastSession(exId, excludeId) {
  const h = exHistory(exId).filter((x) => x.w.id !== excludeId);
  return h[h.length - 1];
}
/** New, unchecked sets copied from the last time you did this exercise, warm-ups included. */
function lastSets(exId, excludeId) {
  for (const w of finished()) {
    if (w.id === excludeId) continue;
    const es = w.entries.filter((e) => e.exerciseId === exId);
    if (es.length) return { assist: !!es[0].assist, sets: es.flatMap(doneSets).map(copySet) };
  }
  return null;
}
const copySet = (s) => ({ id: uid(), kg: s.kg, reps: s.reps, done: false, ...(s.warmup ? { warmup: true } : {}) });
const bestE1rm = (sets) => Math.max(0, ...sets.map((s) => e1rm(load(s), s.reps)));
const maxKg = (sets) => Math.max(0, ...sets.map(load));

/** Exercises in workout `w` whose estimated 1RM beat every earlier session. */
function prsIn(w) {
  const ids = [...new Set(w.entries.map((e) => e.exerciseId))];
  return ids.filter((id) => {
    const now = bestE1rm(w.entries.filter((e) => e.exerciseId === id).flatMap((e) => withLoad(w, e)));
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
/** One set as text, e.g. "80 × 5 @8" or "BW + 10 × 8". */
function fmtSet(s, ex, withUnit) {
  const u = withUnit ? ' ' + unit() : '';
  const w = ex?.bw
    ? (s.kg ? `BW ${s.assist ? '−' : '+'} ${num(toDisp(s.kg))}${u}` : 'BW')
    : (s.kg ? `${num(toDisp(s.kg))}${u}` : '');
  return (w ? `${w} × ${s.reps}` : `${s.reps} reps`) + (s.rpe ? ` @${num(s.rpe)}` : '');
}
const setsSummary = (sets, exId) => sets.map((s) => fmtSet(s, exById(exId))).join(', ');

/* ---------- progression ---------- */
/** The weight step for "add weight next time", in kg. */
const increment = () => (unit() === 'lb' ? fromDisp(db.settings.incLb) : db.settings.incKg);
/**
 * What to lift next time, from your last session's heaviest work sets:
 * if every set at that weight hit the reps of the first one (and none was RPE 10), add one step.
 */
function suggestNext(exId, excludeId) {
  if (exById(exId)?.bw) return null;
  const last = lastSession(exId, excludeId);
  const top = last && maxKg(last.sets);
  if (!top) return null;
  const tops = last.sets.filter((s) => s.kg === top);
  const reps = tops[0].reps;
  const hit = tops.every((s) => s.reps >= reps && !(s.rpe >= 10));
  const step = increment();
  const next = hit ? fromDisp(Math.round(toDisp(top + step) * 100) / 100) : top;
  return { kg: next, reps, up: hit, from: top };
}

/* ---------- supersets ---------- */
/** Letters for each superset in a list of entries: { [ssId]: 'A' } (groups of 2+ next to each other). */
function ssLabels(entries) {
  const out = {};
  let n = 0;
  entries.forEach((e, i) => {
    if (e.ss && !(e.ss in out) && entries[i + 1]?.ss === e.ss) out[e.ss] = String.fromCharCode(65 + n++);
  });
  return out;
}
const ssLinked = (entries, i) => !!entries[i].ss && entries[i + 1]?.ss === entries[i].ss;
/** Join entry i with the next one, or split them apart if they're already joined. */
function ssToggle(entries, i) {
  const a = entries[i], b = entries[i + 1];
  if (!b) return;
  if (ssLinked(entries, i)) {
    const id = uid(), old = b.ss;
    for (let j = i + 1; j < entries.length && entries[j].ss === old; j++) entries[j].ss = id;
  } else {
    const id = a.ss || uid(), old = b.ss;
    a.ss = id;
    for (let j = i + 1; j < entries.length && (j === i + 1 || (old && entries[j].ss === old)); j++) entries[j].ss = id;
  }
  ssClean(entries);
}
/** Drop superset marks from exercises that no longer sit next to a partner. */
function ssClean(entries) {
  entries.forEach((e, j) => { if (e.ss && entries[j - 1]?.ss !== e.ss && entries[j + 1]?.ss !== e.ss) delete e.ss; });
}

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
      sets: doneSets(e).map(copySet),
      ...(e.ss ? { ss: e.ss } : {}),
      ...(e.assist ? { assist: true } : {}),
    }));
  }
  db.workouts.push(w);
  save();
  openActive();
}

/* ---------- routines ---------- */
/** Planned sets for one routine exercise: last time's warm-ups, then `count` work sets with last time's weights. */
function plannedSets(exerciseId, count) {
  const last = lastSets(exerciseId)?.sets || [];
  const warm = last.filter((s) => s.warmup), work = last.filter((s) => !s.warmup);
  return [...warm, ...Array.from({ length: Math.max(1, count) }, (_, i) => {
    const s = work[Math.min(i, work.length - 1)];
    return { id: uid(), kg: s?.kg || 0, reps: s?.reps || 10, done: false };
  })];
}
function startRoutine(id) {
  const r = rById(id);
  if (!r) return;
  if (activeWorkout()) { toast('Finish or discard your current workout first', true); return openActive(); }
  if (!r.entries.length) return toast('Add exercises to this routine first', true);
  const w = { id: uid(), name: r.name.trim() || defaultName(), start: Date.now(), end: null, notes: '', stravaId: null, routineId: r.id,
    entries: r.entries.map((e) => ({
      id: uid(), exerciseId: e.exerciseId, sets: plannedSets(e.exerciseId, e.sets),
      ...(e.ss ? { ss: e.ss } : {}),
      ...(lastSets(e.exerciseId)?.assist ? { assist: true } : {}),
    })) };
  db.workouts.push(w);
  save();
  openActive();
}
function newRoutine(fromWorkout) {
  const r = { id: uid(), name: fromWorkout?.name || 'New Routine', entries: [] };
  if (fromWorkout) {
    fromWorkout.entries.forEach((e) => {
      const n = workSets(e).length;
      const same = r.entries.find((x) => x.exerciseId === e.exerciseId);
      if (same) same.sets += n;
      else if (n) r.entries.push({ exerciseId: e.exerciseId, sets: n, ...(e.ss ? { ss: e.ss } : {}) });
    });
    ssClean(r.entries);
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
    const last = lastSets(exerciseId, w.id);
    const sets = last?.sets.length ? last.sets : [{ id: uid(), kg: 0, reps: 10, done: false }];
    w.entries.push({ id: uid(), exerciseId, sets, ...(last?.assist ? { assist: true } : {}) });
  });
  save();
}
/** Weight rounded to what you can load on the bar (twice your smallest plate), in kg. */
function roundToPlates(kg) {
  const plates = unit() === 'lb' ? db.settings.platesLb : db.settings.platesKg;
  const step = 2 * (plates.length ? Math.min(...plates) : unit() === 'lb' ? 2.5 : 1.25);
  return fromDisp(Math.round(toDisp(kg) / step) * step);
}
const barKg = () => (unit() === 'lb' ? fromDisp(db.settings.barLb) : db.settings.barKg);
/** Replace an exercise's warm-ups with a ramp up to its heaviest planned set. */
function addWarmups(entry) {
  const top = Math.max(0, ...entry.sets.filter((s) => !s.warmup).map((s) => s.kg));
  const bar = barKg();
  if (top <= bar) return toast(`Set a working weight above the bar (${fmtW(bar)}) first`, true);
  const ramp = [[0, 10], [0.5, 5], [0.7, 3], [0.85, 1]];
  const sets = [];
  ramp.forEach(([pct, reps]) => {
    const kg = pct ? Math.max(bar, roundToPlates(top * pct)) : bar;
    if (kg < top - 0.01 && !sets.some((s) => Math.abs(s.kg - kg) < 0.01)) sets.push({ id: uid(), kg, reps, done: false, warmup: true });
  });
  entry.sets = [...sets, ...entry.sets.filter((s) => !s.warmup)];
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
  const done = w.entries.reduce((t, e) => t + doneSets(e).length, 0);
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
/* ---------- calorie estimate ---------- */
// MET values for weight training from the Compendium of Physical Activities.
const EFFORT_MET = { light: 3.5, moderate: 5, hard: 6 };
const DEFAULT_BW_KG = 75;
/**
 * How hard the session was, as a MET value. "Auto" goes by work sets per minute:
 * 0.2 or fewer (long rests) → 3.5, about 0.3 (typical) → 5, 0.4 or more (short rests, supersets) → 6,
 * with values in between scaled smoothly.
 */
function workoutMet(w) {
  const fixed = EFFORT_MET[db.settings.effort];
  if (fixed) return fixed;
  const perMin = setCount(w) / Math.max(1, (w.end - w.start) / 60000);
  if (perMin <= 0.2) return 3.5;
  if (perMin <= 0.3) return 3.5 + ((perMin - 0.2) / 0.1) * 1.5;
  if (perMin <= 0.4) return 5 + ((perMin - 0.3) / 0.1) * 1;
  return 6;
}
/** Estimated active calories: (MET − 1) × bodyweight (kg) × hours. Resting calories are left out, as Health counts those separately. */
function workoutCalories(w) {
  const logged = bwAt(w.start);
  const kg = logged || DEFAULT_BW_KG;
  const met = workoutMet(w);
  const hours = Math.max(0, w.end - w.start) / 3600000;
  return { kcal: Math.round((met - 1) * kg * hours), met, kg, assumed: !logged };
}

function healthPayload(w) {
  return JSON.stringify({
    name: w.name,
    type: 'Traditional Strength Training',
    start: isoLocal(w.start),
    end: isoLocal(w.end),
    minutes: Math.max(1, Math.round((w.end - w.start) / 60000)),
    calories: workoutCalories(w).kcal,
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
  const lines = [`${w.entries.length} exercises · ${setCount(w)} sets · ${fmtVol(volume(w))} lifted · ~${workoutCalories(w).kcal} kcal (estimate)`, ''];
  const labels = ssLabels(w.entries);
  w.entries.forEach((e) => {
    const ex = exById(e.exerciseId);
    lines.push((labels[e.ss] ? `[Superset ${labels[e.ss]}] ` : '') + exName(e.exerciseId) + (prs.has(e.exerciseId) ? ' 🏆 PR' : ''));
    lines.push(doneSets(e).map((s) => (s.warmup ? 'warm-up ' : '') + fmtSet({ ...s, assist: e.assist }, ex, true)).join(' · '));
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
  const cal = workoutCalories(w);
  body += `<div class="muted small" style="margin:10px 4px 0">~<b style="color:var(--text)">${cal.kcal} kcal</b> active (estimate) · intensity ${num(cal.met)} MET · ${cal.assumed
      ? `assumes ${fmtW(cal.kg)}. <button class="link-btn" style="font-size:13px" data-a="logBw">Log your bodyweight</button> for a better estimate.`
      : `bodyweight ${fmtW(cal.kg)}`}</div>`;
  const labels = ssLabels(w.entries);
  body += w.entries.map((e) => {
    const ex = exById(e.exerciseId);
    const loads = withLoad(w, e);
    let n = 0;
    const i = w.entries.indexOf(e);
    return `<div class="exercise ${labels[e.ss] ? 'ss' : ''} ${ssLinked(w.entries, i) ? 'ss-next' : ''}">
      ${labels[e.ss] && w.entries[i - 1]?.ss !== e.ss ? `<div class="ss-label">Superset ${labels[e.ss]}</div>` : ''}
      <div class="exercise-head"><button class="name" style="text-align:left" data-a="openExercise" data-id="${e.exerciseId}">${esc(exName(e.exerciseId))}</button>
      ${prs.has(e.exerciseId) ? '<span class="pill pr">PR</span>' : ''}</div>
      ${doneSets(e).map((s) => {
        const ld = s.warmup ? null : loads.find((x) => x.id === s.id);
        return `<div style="display:flex;gap:12px;margin-top:8px;font-variant-numeric:tabular-nums" class="${s.warmup ? 'muted' : ''}">
        <span class="${s.warmup ? 'warm-tag' : 'muted'}" style="width:20px">${s.warmup ? 'W' : ++n}</span><span>${fmtSet({ ...s, assist: e.assist }, ex, true)}</span>
        <span class="muted small" style="margin-left:auto">${ld && ld.load ? 'e1RM ' + fmtW(e1rm(ld.load, s.reps)) : ''}</span></div>`;
      }).join('')}
    </div>`;
  }).join('');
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

  const labels = ssLabels(r.entries);
  body += r.entries.map((e, i) => {
    const last = lastSession(e.exerciseId);
    return `<div class="exercise ${labels[e.ss] ? 'ss' : ''} ${ssLinked(r.entries, i) ? 'ss-next' : ''}">
      ${labels[e.ss] && r.entries[i - 1]?.ss !== e.ss ? `<div class="ss-label">Superset ${labels[e.ss]}</div>` : ''}
      <div class="exercise-head"><div class="name">${esc(exName(e.exerciseId))}</div>
        <button class="icon-btn" data-a="routineMove" data-id="${r.id}" data-i="${i}" data-dir="-1" aria-label="Move up" ${i ? '' : 'disabled style="opacity:.3"'}>${ic('up')}</button>
        <button class="icon-btn" data-a="routineMove" data-id="${r.id}" data-i="${i}" data-dir="1" aria-label="Move down" ${i < r.entries.length - 1 ? '' : 'disabled style="opacity:.3"'}>${ic('down')}</button>
        <button class="icon-btn" data-a="routineRemove" data-id="${r.id}" data-i="${i}" aria-label="Remove exercise">${ic('trash')}</button></div>
      ${last ? `<div class="last">Last (${fmtDate(last.w.start, { month: 'short', day: 'numeric' })}): ${setsSummary(last.sets, e.exerciseId)}</div>` : ''}
      <div class="set-actions" style="align-items:center"><button data-a="routineSets" data-id="${r.id}" data-i="${i}" data-d="-1" aria-label="Fewer sets">−</button>
        <div style="flex:1.4;text-align:center;font-weight:650">${e.sets} set${e.sets > 1 ? 's' : ''}</div>
        <button data-a="routineSets" data-id="${r.id}" data-i="${i}" data-d="1" aria-label="More sets">+</button></div>
      ${i < r.entries.length - 1 ? `<div class="mini-links"><button data-a="ssToggle" data-r="${r.id}" data-i="${i}">${ssLinked(r.entries, i) ? 'Unlink from next' : 'Superset with next'}</button></div>` : ''}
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

  const labels = ssLabels(w.entries);
  const rpe = db.settings.rpe;
  body += w.entries.map((e, i) => {
    const ex = exById(e.exerciseId);
    const last = lastSession(e.exerciseId, w.id);
    const sug = suggestNext(e.exerciseId, w.id);
    const pending = e.sets.filter((s) => !s.warmup && !s.done);
    const canApply = sug?.up && pending.some((s) => Math.abs(s.kg - sug.kg) > 0.01);
    const weightHead = ex?.bw ? (e.assist ? `−${unit()}` : `+${unit()}`) : unit();
    let n = 0;
    return `<div class="exercise ${labels[e.ss] ? 'ss' : ''} ${ssLinked(w.entries, i) ? 'ss-next' : ''}">
      ${labels[e.ss] && w.entries[i - 1]?.ss !== e.ss ? `<div class="ss-label">Superset ${labels[e.ss]}</div>` : ''}
      <div class="exercise-head"><div class="name">${esc(exName(e.exerciseId))}</div>
        ${ex?.bw ? `<button class="pill" data-a="toggleAssist" data-e="${e.id}" title="Switch between added weight and assistance">${e.assist ? 'Assisted' : 'Added weight'}</button>`
          : `<button class="icon-btn" data-a="plates" data-e="${e.id}" aria-label="Plate calculator">${ic('plates')}</button>`}
        <button class="icon-btn" data-a="removeEntry" data-e="${e.id}" aria-label="Remove exercise">${ic('trash')}</button></div>
      ${last ? `<div class="last">Last (${fmtDate(last.w.start, { month: 'short', day: 'numeric' })}): ${setsSummary(last.sets, e.exerciseId)}</div>` : ''}
      ${sug ? `<div class="suggest">${sug.up
          ? `Next: <b>${fmtW(sug.kg)} × ${sug.reps}</b> <span class="muted">(+${num(toDisp(sug.kg - sug.from), 2)} — you hit all your reps)</span>`
          : `Next: <b>${fmtW(sug.kg)} × ${sug.reps}</b> <span class="muted">(same weight — get all your reps first)</span>`}
          ${canApply ? `<button data-a="applySuggest" data-e="${e.id}">Use</button>` : ''}</div>` : ''}
      <div class="set-grid ${rpe ? 'rpe' : ''}"><div class="h">Set</div><div class="h">${weightHead}</div><div class="h">Reps</div>${rpe ? '<div class="h">RPE</div>' : ''}<div class="h">✓</div></div>
      ${e.sets.map((s) => `<div class="set-grid ${rpe ? 'rpe' : ''} ${s.done ? 'done-row' : ''}" style="margin-top:8px">
        <button class="n ${s.warmup ? 'warm' : ''}" data-a="toggleWarm" data-e="${e.id}" data-s="${s.id}" aria-label="${s.warmup ? 'Warm-up set, tap to make it a work set' : 'Tap to mark as warm-up'}">${s.warmup ? 'W' : ++n}</button>
        <input data-in="kg" data-e="${e.id}" data-s="${s.id}" inputmode="decimal" placeholder="0" value="${inputVal(s.kg)}" aria-label="Weight">
        <input data-in="reps" data-e="${e.id}" data-s="${s.id}" inputmode="numeric" pattern="[0-9]*" placeholder="0" value="${s.reps || ''}" aria-label="Reps">
        ${rpe ? `<input data-in="rpe" data-e="${e.id}" data-s="${s.id}" inputmode="decimal" placeholder="–" value="${s.rpe || ''}" aria-label="RPE">` : ''}
        <button class="check ${s.done ? 'on' : ''}" data-a="toggleSet" data-e="${e.id}" data-s="${s.id}" aria-label="Complete set">${ic('check')}</button>
      </div>`).join('')}
      <div class="set-actions"><button data-a="addSet" data-e="${e.id}">+ Add set</button>
        ${e.sets.length ? `<button data-a="removeSet" data-e="${e.id}">− Remove set</button>` : ''}</div>
      <div class="mini-links">${ex?.bw ? '' : `<button data-a="warmups" data-e="${e.id}">${e.sets.some((s) => s.warmup) ? 'Redo warm-ups' : 'Add warm-ups'}</button>`}
        ${i < w.entries.length - 1 ? `<button data-a="ssToggle" data-i="${i}">${ssLinked(w.entries, i) ? 'Unlink from next' : 'Superset with next'}</button>` : ''}</div>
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
      <div class="field"><label>Category</label><select id="nx-cat">${CATEGORIES.map((c) => `<option>${c}</option>`).join('')}</select></div>
      <div class="list"><label class="row"><div class="grow"><div class="title">Bodyweight exercise</div><div class="sub">Like pull-ups: log extra weight or assistance</div></div>
        <span class="toggle"><input type="checkbox" id="nx-bw"><span></span></span></label></div></div></div>`;
  }
  if (s.type === 'plates') {
    const u = unit(), bar = u === 'lb' ? db.settings.barLb : db.settings.barKg;
    return `<div class="sheet-backdrop" data-a="closeSheet" ${anim}></div><div class="sheet short" ${anim}>
      <div class="topbar"><div class="side"></div><h1>Plate Calculator</h1>
      <div class="side right"><button class="link" style="font-weight:750" data-a="closeSheet">Done</button></div></div>
      <div class="content"><div class="field"><label>Total weight (${u})</label>
        <input id="plate-in" data-in="plateW" inputmode="decimal" value="${esc(s.value)}" placeholder="e.g. ${u === 'lb' ? 225 : 100}" autocomplete="off"></div>
        <div id="plate-out">${plateBreakdown(s.value)}</div>
        <div class="muted small" style="margin-top:14px">Bar: ${num(bar, 2)} ${u}. Change the bar and your plates in <b>Settings → Plates</b>.</div></div></div>`;
  }
  if (s.type === 'bw') {
    return `<div class="sheet-backdrop" data-a="closeSheet" ${anim}></div><div class="sheet short" ${anim}>
      <div class="topbar"><div class="side"><button class="link" data-a="closeSheet">Cancel</button></div><h1>Log Bodyweight</h1>
      <div class="side right"><button class="link" style="font-weight:750" data-a="saveBw">Save</button></div></div>
      <div class="content"><div class="field"><label>Bodyweight (${unit()})</label>
        <input id="bw-in" data-in="bwValue" inputmode="decimal" value="${esc(s.value)}" placeholder="${unit() === 'lb' ? 180 : 80}" autocomplete="off"></div>
        <div class="field"><label>Date</label><input type="date" data-in="bwDate" value="${esc(s.date)}" max="${dateInput(Date.now())}"></div></div></div>`;
  }
  return '';
}
const dateInput = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Plates for each side of the bar to make `value` (in the display unit), as HTML. */
function plateBreakdown(value) {
  const u = unit();
  const target = parseFloat(String(value).replace(',', '.'));
  const bar = u === 'lb' ? db.settings.barLb : db.settings.barKg;
  const plates = [...(u === 'lb' ? db.settings.platesLb : db.settings.platesKg)].sort((a, b) => b - a);
  if (!target) return `<div class="muted" style="padding:18px 4px">Enter a weight to see the plates for each side.</div>`;
  if (target < bar) return `<div class="muted" style="padding:18px 4px">That's less than the bar (${num(bar, 2)} ${u}).</div>`;
  let left = (target - bar) / 2;
  const use = [];
  plates.forEach((p) => { while (left >= p - 1e-6) { use.push(p); left -= p; } });
  const made = bar + 2 * use.reduce((a, b) => a + b, 0);
  const max = plates[0] || 1;
  const chips = use.length
    ? use.map((p) => `<span class="plate" style="height:${Math.round(34 + 70 * Math.sqrt(p / max))}px">${num(p, 2)}</span>`).join('')
    : '<span class="muted">Just the bar</span>';
  const counts = [...new Set(use)].map((p) => `${use.filter((x) => x === p).length} × ${num(p, 2)}`).join(' + ');
  return `<div class="section-title">Each side</div><div class="plates-row"><span class="bar-end"></span>${chips}</div>
    ${counts ? `<div style="margin-top:10px;font-weight:650">${counts} ${u}</div>` : ''}
    ${Math.abs(made - target) > 0.01 ? `<div class="small" style="color:var(--danger);margin-top:6px">Can't make ${num(target, 2)} ${u} exactly with your plates. Closest below: ${num(made, 2)} ${u}.</div>` : ''}`;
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
/** Adds `n` weeks to a week start, safely across daylight-saving changes. */
function addWeeks(t, n) {
  const d = new Date(t);
  d.setHours(12);
  d.setDate(d.getDate() + 7 * n);
  return weekStart(d.getTime());
}
/** Weeks in a row with at least one workout: the current run (this week or last) and the longest ever. */
function streaks(list) {
  const weeks = new Set(list.map((w) => weekStart(w.start)));
  let t = weekStart(Date.now());
  if (!weeks.has(t)) t = addWeeks(t, -1);
  let cur = 0;
  while (weeks.has(t)) { cur++; t = addWeeks(t, -1); }
  let best = 0, run = 0, prev = null;
  [...weeks].sort((a, b) => a - b).forEach((wk) => {
    run = prev !== null && addWeeks(prev, 1) === wk ? run + 1 : 1;
    best = Math.max(best, run);
    prev = wk;
  });
  return { cur, best };
}
/** A GitHub-style grid of the last 18 weeks, one square per day. */
function heatmap(list) {
  const COLS = 18, S = 18, C = 14, TOP = 16;
  const perDay = {};
  list.forEach((w) => { const k = dateInput(w.start); perDay[k] = (perDay[k] || 0) + 1; });
  const first = addWeeks(weekStart(Date.now()), -(COLS - 1));
  const today = Date.now();
  let cells = '', months = '', lastMonth = -1;
  for (let c = 0; c < COLS; c++) {
    const wk = addWeeks(first, c);
    const m = new Date(wk).getMonth();
    if (m !== lastMonth) {
      if (c < COLS - 1) months += `<text class="axis" x="${c * S}" y="10">${fmtDate(wk, { month: 'short' })}</text>`;
      lastMonth = m;
    }
    for (let r = 0; r < 7; r++) {
      const d = new Date(wk);
      d.setDate(d.getDate() + r);
      if (d.getTime() > today) continue;
      const n = perDay[dateInput(d.getTime())] || 0;
      cells += `<rect class="hm${Math.min(n, 2)}" x="${c * S}" y="${TOP + r * S}" width="${C}" height="${C}" rx="3"><title>${fmtDate(d.getTime())}: ${n} workout${n === 1 ? '' : 's'}</title></rect>`;
    }
  }
  return `<svg class="chart heatmap" viewBox="0 0 ${COLS * S - (S - C)} ${TOP + 7 * S - (S - C)}">${months}${cells}</svg>`;
}
/** Work sets per muscle group: the last 7 days, and the weekly average of the 4 weeks before. */
function muscleGroups(list) {
  const now = Date.now();
  const count = (ws) => {
    const out = {};
    ws.forEach((w) => w.entries.forEach((e) => {
      const cat = exById(e.exerciseId)?.cat || 'Other';
      out[cat] = (out[cat] || 0) + workSets(e).length;
    }));
    return out;
  };
  const cur = count(list.filter((w) => w.start >= now - 7 * DAY));
  const prev = count(list.filter((w) => w.start < now - 7 * DAY && w.start >= now - 35 * DAY));
  const rows = CATEGORIES.map((cat) => ({ cat, n: cur[cat] || 0, avg: (prev[cat] || 0) / 4 })).filter((r) => r.n || r.avg);
  if (!rows.length) return '';
  const max = Math.max(...rows.map((r) => Math.max(r.n, r.avg)));
  return `<div class="card" style="padding:14px">${rows.map((r) => `<div class="mg-row">
      <div class="mg-name">${r.cat}</div>
      <div class="mg-track"><div class="mg-fill ${r.n < r.avg ? 'low' : ''}" style="width:${(r.n / max) * 100}%"></div>
        ${r.avg ? `<div class="mg-avg" style="left:${(r.avg / max) * 100}%"></div>` : ''}</div>
      <div class="mg-n">${r.n}</div></div>`).join('')}
    <div class="muted small" style="margin-top:10px">Sets in the last 7 days. The line marks your weekly average over the 4 weeks before.</div></div>`;
}
function bodyweightSection() {
  const bws = db.bodyweights.slice().sort((a, b) => a.t - b.t);
  let out = `<div class="section-title" style="display:flex;justify-content:space-between;align-items:center">Bodyweight
    ${bws.length ? '<button class="link-btn" data-a="openBw">History</button>' : ''}</div>`;
  if (!bws.length) {
    return out + `<div class="card help" style="padding:14px">Log your weight now and then to see the trend. It also lets charts count the full load on bodyweight exercises like pull-ups.
      <button class="btn secondary" style="margin-top:12px" data-a="logBw">${ic('plus')} Log bodyweight</button></div>`;
  }
  const latest = bws[bws.length - 1], change = latest.kg - bws[0].kg;
  out += `<div class="card chart-card"><div class="hdr"><div><div class="big">${fmtW(latest.kg)}</div><div class="small muted">${fmtDate(latest.t)}</div></div>
    ${bws.length > 1 ? `<div class="small muted" style="font-weight:700">${change >= 0 ? '+' : '−'}${num(toDisp(Math.abs(change)))} ${unit()} since ${fmtDate(bws[0].t, { month: 'short', day: 'numeric' })}</div>` : ''}</div>
    ${bws.length > 1 ? lineChart(bws.map((b) => ({ t: b.t, v: toDisp(b.kg) })), (v) => num(v)) : ''}</div>
    <button class="btn secondary" style="margin-top:10px" data-a="logBw">${ic('plus')} Log bodyweight</button>`;
  return out;
}
function bodyweightDetail() {
  const bws = db.bodyweights.slice().sort((a, b) => b.t - a.t);
  const body = bws.length
    ? `<div class="list">${bws.map((b) => `<div class="row"><div class="grow"><div class="title">${fmtW(b.kg)}</div><div class="sub">${fmtDate(b.t, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</div></div>
        <button class="icon-btn" data-a="deleteBw" data-id="${b.id}" aria-label="Delete entry">${ic('trash')}</button></div>`).join('')}</div>`
    : emptyState('chart', 'No entries', 'Log your bodyweight on the Progress tab.');
  return pushScreen('bodyweight', 'Bodyweight', body, '<button class="link" data-a="logBw">Add</button>');
}

function progressView() {
  const list = finished();
  if (!list.length) return rootScreen('Progress', emptyState('chart', 'Nothing to chart yet', 'Finish a workout and your progress will show up here.') + bodyweightSection());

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

  const st = streaks(list);
  body += `<div class="section-title">Consistency</div><div class="card chart-card">
    <div class="hdr"><div><div class="big">${st.cur} week${st.cur === 1 ? '' : 's'}</div><div class="small muted">Current streak (weeks with a workout)</div></div>
    <div class="small muted" style="text-align:right">Best<br><b style="color:var(--text)">${st.best} week${st.best === 1 ? '' : 's'}</b></div></div>
    ${heatmap(list)}</div>`;

  body += `<div class="section-title">Workouts per week</div><div class="card chart-card">${barChart(perWeek.map((w) => w.length), labels, (v) => v)}</div>`;
  body += `<div class="section-title">Weekly volume (${unit()})</div><div class="card chart-card">${barChart(perWeek.map((ws2) => toDisp(ws2.reduce((t, w) => t + volume(w), 0))), labels, (v) => (v >= 1000 ? num(v / 1000) + 'k' : Math.round(v)))}</div>`;
  const mg = muscleGroups(list);
  if (mg) body += `<div class="section-title">Sets per muscle group</div>${mg}`;
  body += bodyweightSection();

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
  vol: { label: 'Volume', val: (sets) => toDisp(sets.reduce((t, s) => t + load(s) * s.reps, 0)), fmt: (v) => (v >= 1000 ? num(v / 1000) + 'k' : Math.round(v)) },
  reps: { label: 'Best reps', val: (sets) => Math.max(...sets.map((s) => s.reps)), fmt: (v) => Math.round(v) },
};
function exerciseDetail(id) {
  const ex = exById(id);
  if (!ex) return pushScreen('gone', 'Exercise', emptyState('list', 'Exercise not found', ''));
  const h = exHistory(id);
  const del = ex.custom && !db.workouts.some((w) => w.entries.some((e) => e.exerciseId === id))
    && !db.routines.some((r) => r.entries.some((e) => e.exerciseId === id))
    ? `<button class="link danger" data-a="deleteExercise" data-id="${id}">Delete</button>` : '';
  const bwRow = `<div class="list" style="margin-bottom:12px"><label class="row"><div class="grow"><div class="title">Bodyweight exercise</div>
    <div class="sub">${ex.bw ? (db.bodyweights.length ? 'Charts count your logged bodyweight plus extra weight' : 'Log your bodyweight on the Progress tab to chart the full load') : 'The weight you enter is all you lift'}</div></div>
    <span class="toggle"><input type="checkbox" data-ch="exBw" data-id="${id}" ${ex.bw ? 'checked' : ''}><span></span></span></label></div>`;
  if (!h.length) return pushScreen('e-' + id, ex.name, bwRow + emptyState('chart', 'No history yet', `Log ${esc(ex.name)} in a workout to see your progress.`), del);

  const m = METRICS[ui.metric];
  const pts = h.map((x) => ({ t: x.w.start, v: m.val(x.sets) }));
  const latest = pts[pts.length - 1].v, first = pts[0].v;
  const change = first ? ((latest - first) / first) * 100 : 0;
  const all = h.flatMap((x) => x.sets);

  let body = bwRow + `<div class="seg">${Object.entries(METRICS).map(([k, v]) => `<button class="${ui.metric === k ? 'on' : ''}" data-a="metric" data-m="${k}">${v.label}</button>`).join('')}</div>
    <div class="card chart-card" style="margin-top:12px"><div class="hdr"><div><div class="big">${m.fmt(latest)}${ui.metric === 'reps' ? '' : ' ' + unit()}</div><div class="small muted">Latest ${m.label.toLowerCase()}</div></div>
    ${h.length > 1 ? `<div class="small" style="color:${change >= 0 ? 'var(--accent)' : 'var(--danger)'};font-weight:700">${change >= 0 ? '+' : ''}${num(change)}% since first</div>` : ''}</div>
    ${lineChart(pts, m.fmt)}</div>
    <div class="stats" style="margin-top:12px">
      <div class="stat"><div class="v">${maxKg(all) ? num(toDisp(bestE1rm(all))) : '–'}</div><div class="l">Best e1RM (${unit()})</div></div>
      <div class="stat"><div class="v">${maxKg(all) ? num(toDisp(maxKg(all))) : '–'}</div><div class="l">Heaviest (${unit()})</div></div>
      <div class="stat"><div class="v">${h.length}</div><div class="l">Sessions</div></div></div>
    <div class="section-title">History</div><div class="list">${h.slice().reverse().map((x) => `<button class="row" data-a="openWorkout" data-id="${x.w.id}">
      <div class="grow"><div class="title">${fmtDate(x.w.start)}</div><div class="sub">${setsSummary(x.sets, id)}${!ex.bw && maxKg(x.sets) ? ' ' + unit() : ''}</div></div>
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
    <div class="list" style="margin-top:10px"><div class="row"><div class="grow title">Beep when rest is over</div>${toggle('restSound')}</div></div>`;

  const lb = s.unit === 'lb';
  const incKey = lb ? 'incLb' : 'incKg', barKey = lb ? 'barLb' : 'barKg', platesKey = lb ? 'platesLb' : 'platesKg';
  body += `<div class="section-title">Progression</div>
    <div class="help" style="margin:0 4px 8px">How much to add when Lift Log suggests going heavier.</div>
    ${seg(incKey, (lb ? [1.25, 2.5, 5, 10] : [1, 1.25, 2.5, 5]).map((v) => [v, `+${v} ${s.unit}`]))}
    <div class="list" style="margin-top:10px"><div class="row"><div class="grow"><div class="title">Track RPE</div>
      <div class="sub">Rate how hard each set felt, from 6 to 10</div></div>${toggle('rpe')}</div></div>
    <div class="section-title">Calories</div>
    <div class="help" style="margin:0 4px 8px">Lift Log estimates active calories from your bodyweight, the workout's length and how hard it was.
      <b>Auto</b> judges intensity from how many sets you do per minute.</div>
    ${seg('effort', [['auto', 'Auto'], ['light', 'Light'], ['moderate', 'Moderate'], ['hard', 'Hard']])}
    <div class="section-title">Plates</div>
    <div class="help" style="margin:0 4px 8px">Bar weight</div>
    ${seg(barKey, (lb ? [45, 35, 25, 15] : [20, 15, 10, 7]).map((v) => [v, `${v} ${s.unit}`]))}
    <div class="help" style="margin:12px 4px 8px">Plates you have (tap to turn on or off)</div>
    <div class="chips">${PLATE_CHOICES[s.unit].map((p) => `<button class="chip ${s[platesKey].includes(p) ? 'on' : ''}" data-a="plateToggle" data-p="${p}">${p}</button>`).join('')}</div>
    <button class="btn secondary" style="margin-top:12px" data-a="plates">${ic('plates')} Plate calculator</button>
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
      <li>Add <b>Get Dictionary Value</b> three times: for the keys <code>start</code>, <code>minutes</code> and <code>calories</code>.</li>
      <li>Add <b>Log Workout</b> and set the type to <b>Traditional Strength Training</b>. Tap the arrow to show more fields, then set the date to <code>start</code>, the duration to <code>minutes</code> minutes, the calories to <code>calories</code> kcal, and the distance to 0.</li>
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
    <div class="muted small" style="text-align:center;margin-top:28px">Lift Log 1.1</div>`;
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
  const pushed = top ? { workout: workoutDetail, exercise: exerciseDetail, routine: routineDetail, bodyweight: bodyweightDetail }[top.type](top.id) : '';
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
    ssClean(list);
    save();
    render();
  },
  routineRemove: (d) => {
    const r = rById(d.id);
    if (!r) return;
    r.entries.splice(Number(d.i), 1);
    ssClean(r.entries);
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
    const ex = { id: uid(), name, cat: $('#nx-cat').value, custom: true, bw: $('#nx-bw').checked };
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
    const { w, entry, set } = findSet(d.e, d.s);
    if (!set) return;
    set.done = !set.done;
    save();
    // In a superset, rest only after the last exercise of the group; go straight to the next one otherwise.
    const i = w.entries.indexOf(entry);
    if (set.done && db.settings.rest > 0 && !ssLinked(w.entries, i)) startRest();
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
  toggleWarm: (d) => {
    const { set } = findSet(d.e, d.s);
    if (!set) return;
    if (set.warmup) delete set.warmup; else set.warmup = true;
    save();
    render();
  },
  toggleAssist: (d) => {
    const e = activeWorkout()?.entries.find((x) => x.id === d.e);
    if (!e) return;
    if (e.assist) delete e.assist; else e.assist = true;
    save();
    render();
  },
  warmups: (d) => {
    const e = activeWorkout()?.entries.find((x) => x.id === d.e);
    if (e) { addWarmups(e); render(); }
  },
  applySuggest: (d) => {
    const w = activeWorkout();
    const e = w?.entries.find((x) => x.id === d.e);
    const sug = e && suggestNext(e.exerciseId, w.id);
    if (!sug) return;
    const pending = e.sets.filter((s) => !s.warmup && !s.done);
    // Raise the sets that were at last time's top weight; if none match, raise them all.
    const target = pending.some((s) => Math.abs(s.kg - sug.from) < 0.01) ? pending.filter((s) => Math.abs(s.kg - sug.from) < 0.01) : pending;
    target.forEach((s) => (s.kg = sug.kg));
    save();
    render();
  },
  ssToggle: (d) => {
    const entries = d.r ? rById(d.r)?.entries : activeWorkout()?.entries;
    if (!entries) return;
    ssToggle(entries, Number(d.i));
    save();
    render();
  },
  plates: (d) => {
    const e = d.e && activeWorkout()?.entries.find((x) => x.id === d.e);
    const next = e && (e.sets.find((s) => !s.done && !s.warmup) || e.sets[e.sets.length - 1]);
    ui.sheet = { type: 'plates', value: next?.kg ? inputVal(next.kg) : '' };
    ui.anim = 'sheet';
    render();
  },
  removeEntry: (d) => {
    const w = activeWorkout();
    const e = w.entries.find((x) => x.id === d.e);
    if (doneSets(e).length && !confirm(`Remove ${exName(e.exerciseId)} and its sets?`)) return;
    w.entries = w.entries.filter((x) => x.id !== d.e);
    ssClean(w.entries);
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
  openBw: () => { ui.stack.push({ type: 'bodyweight' }); ui.anim = 'push'; render(); },
  logBw: () => {
    const latest = db.bodyweights.slice().sort((a, b) => b.t - a.t)[0];
    ui.sheet = { type: 'bw', value: latest ? inputVal(latest.kg) : '', date: dateInput(Date.now()) };
    ui.anim = 'sheet';
    render();
    setTimeout(() => { const el = $('#bw-in'); el?.focus(); el?.select(); }, 50);
  },
  saveBw: () => {
    const v = parseFloat(String(ui.sheet.value).replace(',', '.'));
    if (!(v > 0)) return toast('Enter your bodyweight', true);
    const day = ui.sheet.date || dateInput(Date.now());
    const t = day === dateInput(Date.now()) ? Date.now() : new Date(day + 'T12:00').getTime();
    if (!t || t > Date.now()) return toast('Pick a date that isn\'t in the future', true);
    db.bodyweights.push({ id: uid(), t, kg: fromDisp(v) });
    save();
    ui.sheet = null;
    toast(`Logged ${num(v, 2)} ${unit()}`);
    render();
  },
  deleteBw: (d) => {
    if (!confirm('Delete this bodyweight entry?')) return;
    db.bodyweights = db.bodyweights.filter((b) => b.id !== d.id);
    save();
    render();
  },

  setting: (d) => { const n = Number(d.v); db.settings[d.k] = d.v !== '' && !isNaN(n) ? n : d.v; save(); render(); },
  plateToggle: (d) => {
    const key = unit() === 'lb' ? 'platesLb' : 'platesKg', p = Number(d.p);
    const list = db.settings[key];
    db.settings[key] = list.includes(p) ? list.filter((x) => x !== p) : [...list, p].sort((a, b) => b - a);
    save();
    render();
  },
  stravaConnect: () => Strava.connect(),
  stravaDisconnect: async () => {
    if (!confirm('Disconnect Strava? Workouts already uploaded stay on Strava.')) return;
    await Strava.disconnect();
    toast('Strava disconnected');
    render();
  },
  exportData: async () => {
    const data = JSON.stringify({ app: 'liftlog', version: 1, exportedAt: new Date().toISOString(), exercises: db.exercises, workouts: db.workouts, routines: db.routines, bodyweights: db.bodyweights,
      settings: Object.fromEntries(['unit', 'rest', 'rpe', 'effort', 'incKg', 'incLb', 'barKg', 'barLb', 'platesKg', 'platesLb'].map((k) => [k, db.settings[k]])) });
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
  rpe: (v, d) => {
    const { set } = findSet(d.e, d.s);
    if (!set) return;
    const n = parseFloat(v.replace(',', '.'));
    if (n >= 1 && n <= 10) set.rpe = Math.round(n * 2) / 2; else delete set.rpe;
  },
  plateW: (v) => { ui.sheet.value = v; $('#plate-out').innerHTML = plateBreakdown(v); return false; },
  bwValue: (v) => { ui.sheet.value = v; return false; },
  bwDate: (v) => { ui.sheet.date = v; return false; },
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
      db.bodyweights = Array.isArray(data.bodyweights) ? data.bodyweights : [];
      if (data.settings) Object.assign(db.settings, data.settings);
      migrate(db);
      save();
      toast('Backup restored ✓');
      render();
    } catch (_) {
      toast('That file is not a Lift Log backup', true);
    }
    return;
  }
  if (key === 'exBw') {
    const ex = exById(el.dataset.id);
    if (ex) { ex.bw = el.checked; save(); render(); }
    return;
  }
  db.settings[key] = el.checked;
  save();
  if (key === 'rpe') render();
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
