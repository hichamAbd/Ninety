// Ninety: the plan for tonight, worked out backwards from the wake-up time.
// Pure functions only (no page, no storage), so tests/plan.test.js can run them in Node.

export const DEFAULTS = Object.freeze({
  wakeWeekday: '07:00',
  wakeWeekend: '08:00',
  cycles: 5,        // cycles tonight: 4, 5 or 6
  cycleMin: 90,     // length of one cycle, minutes
  latencyMin: 15,   // time to fall asleep, minutes
  coffeeH: 9,       // last coffee, hours before bed
  mealH: 3,         // last big meal, hours before bed
  dimMin: 60,       // lights and screens down, minutes before bed
});

export const LIMITS = Object.freeze({
  cycles: [4, 6, 1],
  cycleMin: [70, 120, 5],
  latencyMin: [5, 45, 5],
  coffeeH: [4, 12, 1],
  mealH: [1, 4, 0.5],
  dimMin: [30, 120, 15],
});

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
function occurrenceAfter(hhmm, after) {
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

/** The three cycle buttons: bedtime and wake-up for 4, 5 and 6 cycles. */
export function options(now, s, o) {
  return [4, 5, 6].map((c) => { const p = planTonight(now, s, o, c); return { cycles: c, bed: p.bed, wake: p.wake }; });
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

/** Naps: a short one (20 min asleep) and a full cycle, each with 5 min to fall asleep. */
export function naps(now, s) {
  return {
    short: plus(now, 5 + 20),
    full: plus(now, 5 + s.cycleMin),
    late: now.getHours() >= 15, // later naps can push tonight's sleep back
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
