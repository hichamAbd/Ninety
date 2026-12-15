// Ninety: the plan for tonight, worked out backwards from the wake-up time.
// Pure functions only (no page, no storage), so tests/plan.test.js can run them in Node.

export const DEFAULTS = Object.freeze({
  wakeWeekday: '07:00',
  wakeWeekend: '08:00',
  cycles: 5,        // cycles tonight: 3 to 7
  cycleMin: 90,     // length of one cycle, minutes
  latencyMin: 15,   // time to fall asleep, minutes
  coffeeH: 9,       // last coffee, hours before bed
  mealH: 3,         // last big meal, hours before bed
  dimMin: 60,       // lights and screens down, minutes before bed
  napMin: 20,       // last nap length picked on the Naps page
});

export const LIMITS = Object.freeze({
  cycles: [3, 7, 1],
  cycleMin: [70, 120, 5],
  latencyMin: [5, 45, 5],
  coffeeH: [4, 12, 1],
  mealH: [1, 4, 0.5],
  dimMin: [30, 120, 15],
  napMin: [5, 180, 5],
});

/** The ring is a 12-hour face, so a night (falling asleep + cycles) must stay under 11 h 40. */
export const MAX_NIGHT_MIN = 700;
export const CYCLE_CHOICES = [3, 4, 5, 6, 7];
/** The cycle counts that fit on the ring with these settings. */
export const fittingCycles = (s) => CYCLE_CHOICES.filter((c) => c * s.cycleMin + s.latencyMin <= MAX_NIGHT_MIN);

const MIN = 60000;

/** "07:30" → 450, or null. */
export function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = +m[1]; const mi = +m[2];
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

/** Keeps only known keys, in range; anything else falls back to the default. */
export function clean(s) {
  const out = { ...DEFAULTS };
  if (!s || typeof s !== 'object') return out;
  for (const k of ['wakeWeekday', 'wakeWeekend']) if (toMinutes(s[k]) != null) out[k] = s[k].padStart(5, '0');
  for (const [k, [lo, hi, step]] of Object.entries(LIMITS)) {
    const v = Number(s[k]);
    if (Number.isFinite(v)) out[k] = Math.min(hi, Math.max(lo, Math.round(v / step) * step));
  }
  const fit = fittingCycles(out);
  if (!fit.includes(out.cycles)) out.cycles = Math.min(Math.max(out.cycles, fit[0]), fit[fit.length - 1]);
  return out;
}

/** Saturday and Sunday mornings use the weekend wake-up time. */
export const isWeekendMorning = (d) => d.getDay() === 0 || d.getDay() === 6;

/** The wake-up moment on the calendar day of `d` (local time). */
export function wakeOn(d, s) {
  const m = toMinutes(isWeekendMorning(d) ? s.wakeWeekend : s.wakeWeekday);
  const w = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(m / 60), m % 60, 0, 0);
  w.weekend = isWeekendMorning(d);
  return w;
}

const dayShift = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12);

/** The next wake-up strictly after `now`. */
export function nextWake(now, s) {
  for (let i = 0; i < 3; i++) { const w = wakeOn(dayShift(now, i), s); if (w > now) return w; }
  return wakeOn(dayShift(now, 1), s);
}

/** The last wake-up at or before `now`. */
export function lastWake(now, s) {
  for (let i = 0; i > -3; i--) { const w = wakeOn(dayShift(now, i), s); if (w <= now) return w; }
  return wakeOn(dayShift(now, -1), s);
}

const minus = (d, minutes) => new Date(d.getTime() - minutes * MIN);
const plus = (d, minutes) => new Date(d.getTime() + minutes * MIN);

/** A plan around a bedtime and a wake-up: the steps before bed follow from the bedtime. */
function around(bed, wake, cycles, s, extra) {
  return {
    wake, bed, cycles,
    sleepMin: cycles * s.cycleMin,
    asleep: plus(bed, s.latencyMin),
    dim: minus(bed, s.dimMin),
    meal: minus(bed, s.mealH * 60),
    coffee: minus(bed, s.coffeeH * 60),
    weekend: false,
    mode: 'usual',
    ...extra,
  };
}

/**
 * Tonight's usual plan: bedtime and the steps before it, for the next usual wake-up.
 * Times are real elapsed time, so a clock change in the night is handled.
 */
export function planFor(now, s, cycles = s.cycles) {
  const wake = nextWake(now, s);
  const bed = minus(wake, cycles * s.cycleMin + s.latencyMin);
  return around(bed, wake, cycles, s, { weekend: wake.weekend });
}

// ---------- tonight only: a wake-up or a bedtime picked at the top ----------
// Stored as { mode: 'wake' | 'bed', time: 'HH:MM', setAt: ms }. It ends on its own once its
// wake-up has passed, so the next day starts again from the usual times.

/** The first moment at `hhmm` after `after` (local time; a clock change is handled). */
export function occurrenceAfter(hhmm, after) {
  const m = toMinutes(hhmm);
  for (let i = 0; i < 3; i++) {
    const d = new Date(after.getFullYear(), after.getMonth(), after.getDate() + i, Math.floor(m / 60), m % 60, 0, 0);
    if (d > after) return d;
  }
  return null;
}

/** The picked time as a moment, or null when there's none or it has ended. */
export function resolveTonight(now, s, o) {
  if (!o || (o.mode !== 'wake' && o.mode !== 'bed') || toMinutes(o.time) == null || !Number.isFinite(o.setAt)) return null;
  const setAt = new Date(o.setAt);
  if (o.mode === 'wake') {
    const at = occurrenceAfter(o.time, setAt); // picked in the evening: tomorrow morning
    if (!at || now >= at) return null;
    return { mode: 'wake', at };
  }
  // A bedtime picked up to 3 hours late still counts as tonight's ("I went to bed at 23:00").
  const at = occurrenceAfter(o.time, minus(setAt, 180));
  if (!at) return null;
  const wake = plus(at, s.latencyMin + s.cycles * s.cycleMin);
  if (now >= wake) return null;
  return { mode: 'bed', at };
}

/** Tonight's plan: the usual one, or the one from the time picked at the top. */
export function planTonight(now, s, o, cycles = s.cycles) {
  const r = resolveTonight(now, s, o);
  if (!r) return planFor(now, s, cycles);
  if (r.mode === 'wake') {
    return around(minus(r.at, cycles * s.cycleMin + s.latencyMin), r.at, cycles, s, { mode: 'wake' });
  }
  return around(r.at, plus(r.at, s.latencyMin + cycles * s.cycleMin), cycles, s, { mode: 'bed' });
}

/** The cycle buttons: bedtime and wake-up for 3 to 7 cycles (those that fit on the ring). */
export function options(now, s, o) {
  return fittingCycles(s).map((c) => { const p = planTonight(now, s, o, c); return { cycles: c, bed: p.bed, wake: p.wake }; });
}

/** Where "Go to bed at" starts: now (rounded up to 5 min) in the evening and night, else the usual bedtime. */
export function defaultBedTime(now, s) {
  const p = planFor(now, s);
  if (now >= minus(p.bed, 180) && now < p.wake) {
    const r = new Date(Math.ceil(now.getTime() / (5 * MIN)) * 5 * MIN);
    return hm(r);
  }
  return hm(p.bed);
}

// ---------- naps ----------
export const NAP_FALL_ASLEEP = 5; // minutes added to the timer to fall asleep
export const NAP_PRESETS = [10, 20]; // plus one full cycle and any length

/** When a nap that starts at `hhmm` begins: the next such time, or one up to 3 h ago. */
export function napStart(hhmm, now) {
  return occurrenceAfter(hhmm, minus(now, 180));
}

/** Where "Lie down at" starts: now, rounded up to 5 minutes. */
export function napDefaultTime(now) {
  return hm(new Date(Math.ceil(now.getTime() / (5 * MIN)) * 5 * MIN));
}

/**
 * Everything the Naps page shows for a nap of `napMin` minutes starting at `start`,
 * given the night that follows it (`plan`: its bedtime and last-coffee time).
 * timing: 'window' (noon to 3 pm), 'early' (before noon), 'ok' (after 3 pm but 8 h or more
 *         before bed), 'late' (ends less than 8 h before bed), 'night' (the night has started).
 * length: 'short' (up to 20), 'ok' (up to 30), 'groggy' (35 to 75: may wake from deep sleep),
 *         'cycle' (within 10 min of a full cycle), 'long' (more than a cycle).
 */
export function napPlan(start, napMin, s, plan) {
  const timerMin = napMin + NAP_FALL_ASLEEP;
  const wake = plus(start, timerMin);
  const latest = minus(plan.bed, 8 * 60); // nap 8 hours or more before bed
  const h = start.getHours() + start.getMinutes() / 60;
  const timing = start >= plan.bed ? 'night' : wake > latest ? 'late' : h < 12 ? 'early' : h < 15 ? 'window' : 'ok';
  const near = Math.abs(napMin - s.cycleMin) <= 10;
  const length = napMin <= 20 ? 'short' : napMin <= 30 ? 'ok' : near ? 'cycle' : napMin < s.cycleMin ? 'groggy' : 'long';
  return {
    start, napMin, timerMin, wake, latest, timing, length,
    coffeeFits: napMin <= 20,      // a coffee nap is a short nap
    coffeeTooLate: start > plan.coffee, // past tonight's last coffee
  };
}

/**
 * What the card under the ring says now. One of:
 * morning, coffee, meal, dim, winddown, bedtime, late, night.
 */
export function moment(now, s, o = null) {
  const p = planTonight(now, s, o);
  const woke = lastWake(now, s);
  const sinceWake = (now - woke) / MIN;
  if (p.mode === 'usual' && sinceWake < 120 && now < p.coffee) return { kind: 'morning', plan: p, until: plus(woke, 120) };
  if (now < p.coffee) return { kind: 'coffee', plan: p, at: p.coffee };
  if (now < p.meal) return { kind: 'meal', plan: p, at: p.meal };
  if (now < p.dim) return { kind: 'dim', plan: p, at: p.dim };
  if (now < p.bed) return { kind: 'winddown', plan: p, at: p.bed };
  if (now < plus(p.bed, 15)) return { kind: 'bedtime', plan: p, at: p.bed };
  // Past bedtime with a fixed wake-up: the next start that still gives whole cycles, down to 3.
  if (p.mode !== 'bed') {
    for (let c = p.cycles - 1; c >= 3; c--) {
      const b = planTonight(now, s, o, c).bed;
      if (b > now) return { kind: 'late', plan: p, at: b, cycles: c };
    }
  } else if (now < plus(p.bed, 120)) {
    return { kind: 'late', plan: p, at: null };
  }
  return { kind: 'night', plan: p };
}

/** Which steps of tonight are done, and which comes next. */
export function steps(now, p) {
  const list = [
    { id: 'coffee', at: p.coffee },
    { id: 'meal', at: p.meal },
    { id: 'dim', at: p.dim },
    { id: 'bed', at: p.bed },
    { id: 'wake', at: p.wake },
  ];
  let nextFound = false;
  for (const st of list) {
    st.done = st.at <= now;
    st.next = !st.done && !nextFound;
    if (st.next) nextFound = true;
  }
  return list;
}

/** Minutes between the two wake-up times (always positive). */
export function wakeGap(s) {
  return Math.abs(toMinutes(s.wakeWeekend) - toMinutes(s.wakeWeekday));
}

// ---------- words for times ----------

export const pad = (n) => String(n).padStart(2, '0');
/** 24-hour clock: "23:15". */
export const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** A length of time: "7 h 30", "45 min", "2 h". */
export function dur(minutes) {
  const m = Math.round(minutes);
  // Non-breaking spaces, so "55 min" or "7 h 30" never splits across two lines.
  if (m < 60) return `${m}\u00a0min`;
  const h = Math.floor(m / 60); const r = m % 60;
  return r ? `${h}\u00a0h\u00a0${pad(r)}` : `${h}\u00a0h`;
}

/** Time left until `at`: "3 h 10", "45 min", "under a minute". */
export function left(now, at) {
  const m = Math.ceil((at - now) / MIN);
  if (m <= 0) return 'now';
  if (m === 1) return 'under a minute';
  return dur(m);
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const dayName = (d) => DAYS[d.getDay()];

// ---------- today's list: naps, coffees and when you woke up ----------
// Kept for one day only. A day runs from 04:00 to 03:59 the next morning, so a late
// evening and the small hours count with the day before, and an early riser starts fresh.
// Stored as { day: ms, woke: 'HH:MM' | null, items: [{ id, type: 'coffee', at: ms, size }, { id, type: 'nap', at: ms, min }, { id, type: 'meal', at: ms }] }.

export const DAY_STARTS_AT = 4; // hour
export const COFFEE_SIZES = ['small', 'regular', 'strong'];

/** Midnight of the day `t` belongs to (days start at 04:00). */
export function dayKey(t) {
  const d = new Date(t.getTime() - DAY_STARTS_AT * 3600e3);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** A clean list for the day of `now`: anything from another day, or malformed, is dropped. */
export function cleanLog(raw, now) {
  const day = dayKey(now);
  const out = { day, woke: null, items: [] };
  if (!raw || raw.day !== day) return out;
  if (toMinutes(raw.woke) != null) out.woke = raw.woke.trim().padStart(5, '0');
  for (const it of Array.isArray(raw.items) ? raw.items : []) {
    if (!it || !Number.isFinite(it.at) || dayKey(new Date(it.at)) !== day) continue;
    if (it.type === 'coffee' && COFFEE_SIZES.includes(it.size)) out.items.push({ id: String(it.id || it.at), type: 'coffee', at: it.at, size: it.size });
    if (it.type === 'nap' && Number.isFinite(it.min) && it.min >= 5 && it.min <= 180) out.items.push({ id: String(it.id || it.at), type: 'nap', at: it.at, min: Math.round(it.min) });
    if (it.type === 'meal') out.items.push({ id: String(it.id || it.at), type: 'meal', at: it.at });
  }
  out.items.sort((a, b) => a.at - b.at);
  return out;
}

/** A time picked on today's list ("HH:MM") as a moment on that day (04:00 to 03:59). */
export function onDay(hhmm, day) {
  const m = toMinutes(hhmm);
  const base = new Date(day);
  let d = new Date(base.getFullYear(), base.getMonth(), base.getDate(), Math.floor(m / 60), m % 60);
  if (m < DAY_STARTS_AT * 60) d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, Math.floor(m / 60), m % 60);
  return d;
}

/**
 * How a coffee affects tonight, by size and hours before bed.
 * Small (up to about 100 mg): fine from 4 h before bed. Regular (about 100 mg): best 8.8 h
 * before, a worry within 4 h. Strong (200 mg or more): a worry within 8.8 h, still possible to 12 h.
 * Returns 'good', 'info' or 'warn'.
 */
export function coffeeTone(size, hoursBeforeBed) {
  const hb = hoursBeforeBed;
  if (size === 'small') return hb < 4 ? 'warn' : 'good';
  if (size === 'regular') return hb < 4 ? 'warn' : hb < 8.8 ? 'info' : 'good';
  return hb < 8.8 ? 'warn' : hb < 12 ? 'info' : 'good';
}

const RANK = { good: 0, info: 1, warn: 2 };

/**
 * Notes for tonight from today's list. Advice only: the bedtime itself doesn't move.
 * Each note: { kind: 'woke' | 'coffee' | 'nap' | 'meal', tone, ... }.
 * `summary`: 'empty', 'clear' (nothing in the way), 'harder' (something may delay sleep)
 * or 'restless' (only a late big meal, linked to waking in the night),
 * with `nextStart`, the next cycle start after bedtime (same wake-up, one cycle fewer, 3 or more).
 */
export function todayNotes(now, s, o, log) {
  const p = planTonight(now, s, o);
  const notes = [];
  if (log.woke) {
    const usual = wakeOn(new Date(log.day + 12 * 3600e3), s); // that morning's usual wake-up
    const woke = onDay(log.woke, log.day);
    const diff = Math.round((woke - usual) / MIN);
    const tone = diff >= 60 ? 'warn' : 'good';
    notes.push({ kind: 'woke', tone, diff, woke, usual, early: diff <= -60 });
  }
  const coffees = log.items.filter((i) => i.type === 'coffee');
  if (coffees.length) {
    const rated = coffees.map((c) => {
      const hb = (p.bed - c.at) / 3600e3;
      return { c, hb, tone: coffeeTone(c.size, hb) };
    });
    rated.sort((a, b) => RANK[b.tone] - RANK[a.tone] || b.c.at - a.c.at);
    const w = rated[0];
    notes.push({ kind: 'coffee', tone: w.tone, at: new Date(w.c.at), size: w.c.size, hoursBeforeBed: w.hb, count: coffees.length });
  }
  for (const n of log.items.filter((i) => i.type === 'nap')) {
    const np = napPlan(new Date(n.at), n.min, s, p);
    const tone = np.timing === 'late' || np.timing === 'night' || np.length === 'long' ? 'warn' : n.min >= 35 ? 'info' : 'good';
    notes.push({ kind: 'nap', tone, at: np.start, min: n.min, timing: np.timing, length: np.length, wake: np.wake });
  }
  // Big meals: the latest one counts. Within the "last big meal" time before bed (3 h by default)
  // it's linked to waking more in the night, not to falling asleep later.
  const meals = log.items.filter((i) => i.type === 'meal');
  if (meals.length) {
    const last = meals[meals.length - 1];
    const hb = (p.bed - last.at) / 3600e3;
    notes.push({ kind: 'meal', tone: hb < s.mealH ? 'warn' : 'good', at: new Date(last.at), hoursBeforeBed: hb, count: meals.length });
  }
  const empty = !log.woke && !log.items.length;
  // A late meal makes the night more broken; the rest make falling asleep harder.
  const harder = notes.some((n) => n.tone === 'warn' && n.kind !== 'meal');
  const restless = notes.some((n) => n.tone === 'warn' && n.kind === 'meal');
  let nextStart = null;
  if (p.mode !== 'bed' && p.cycles - 1 >= 3) nextStart = planTonight(now, s, o, p.cycles - 1).bed;
  let earlierStart = null;
  if (p.mode !== 'bed' && fittingCycles(s).includes(p.cycles + 1)) earlierStart = planTonight(now, s, o, p.cycles + 1).bed;
  return { plan: p, notes, summary: empty ? 'empty' : harder ? 'harder' : restless ? 'restless' : 'clear', nextStart, earlierStart };
}
