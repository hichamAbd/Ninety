// Ninety: last night from Apple Health, as copied by the "Ninety Sleep" shortcut (js/shortcut.js).
// Pure functions only, so they can be tested in Node.
//
// What the shortcut copies (version 1): a first line "NINETY-SLEEP 1", then one line per Health
// sleep sample from the last 2 days:  START|END|VALUE
//   START, END  ISO 8601 with the time and usually an offset, e.g. 2026-12-17T23:32:00+01:00
//   VALUE       the sample's value as the phone names it: English or French words ("Core",
//               "Sommeil paradoxal", "Au lit"…) or HealthKit's number (0 in bed … 5 REM).
// Several sources can overlap (Watch stages, iPhone "In bed", another app's "Asleep"):
// the most precise one wins for each moment (see RANK).

export const HEADER = 'NINETY-SLEEP';
export const SLEEP_KINDS = ['rem', 'core', 'deep', 'asleep'];
const isSleep = (k) => SLEEP_KINDS.includes(k);
const RANK = { awake: 5, rem: 4, deep: 3, core: 2, asleep: 1, inbed: 0 };
const BY_CODE = ['inbed', 'asleep', 'awake', 'core', 'deep', 'rem']; // HKCategoryValueSleepAnalysis
const SESSION_GAP = 3 * 3600e3; // a longer break starts another sleep (a nap, another night)
const BEFORE_MAX = 2 * 3600e3; // "time to fall asleep" only when the first record is this close

/** 'inbed' | 'asleep' | 'awake' | 'core' | 'deep' | 'rem', or null for words it doesn't know. */
export function stageOf(value) {
  const v = String(value ?? '').trim();
  if (/^[0-5]$/.test(v)) return BY_CODE[+v];
  const n = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!n) return null;
  if (/\brem\b|paradox/.test(n)) return 'rem';
  if (/deep|profond/.test(n)) return 'deep';
  if (/core|principal|leger|light|\blent\b|essentiel/.test(n)) return 'core';
  if (/awake|eveil|reveil/.test(n)) return 'awake';
  if (/in ?bed|au lit|couche/.test(n)) return 'inbed';
  if (/asleep|endormi|unspecified|sommeil|sleep/.test(n)) return 'asleep';
  return null;
}

/** An ISO 8601 date and time to ms, or null. "+0100" and a space instead of "T" are accepted. */
export function parseTime(s) {
  const x = String(s ?? '').trim().replace(' ', 'T').replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(x)) return null;
  const d = new Date(x);
  return Number.isNaN(+d) ? null : d.getTime();
}

/**
 * Reads what the shortcut copied.
 * { ok: true, samples: [{start, end, stage}], unknown: [words], bad }
 * { ok: false, error: 'not-ninety' | 'empty' | 'unknown' | 'bad', unknown, firstLine }
 */
export function parseSleep(text) {
  const lines = String(text ?? '').replace(/\r/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  const i = lines.findIndex((l) => l.toUpperCase().startsWith(HEADER));
  if (i < 0) return { ok: false, error: 'not-ninety', unknown: [] };
  const samples = []; const unknown = new Set(); let bad = 0;
  const body = lines.slice(i + 1);
  for (const line of body) {
    const parts = line.split('|');
    if (parts.length < 3) { bad++; continue; }
    const start = parseTime(parts[0]); const end = parseTime(parts[1]);
    if (start == null || end == null || end <= start) { bad++; continue; }
    const value = parts.slice(2).join('|').trim();
    const stage = stageOf(value);
    if (!stage) { unknown.add(value || '(empty)'); continue; }
    samples.push({ start, end, stage });
  }
  if (!samples.length) {
    return { ok: false, error: unknown.size ? 'unknown' : bad ? 'bad' : 'empty', unknown: [...unknown], firstLine: body[0] || '' };
  }
  return { ok: true, samples, unknown: [...unknown], bad };
}

/** Overlapping samples → one stage per moment: [{start, end, stage}], in time order, gaps left out. */
export function timeline(items) {
  const cuts = [...new Set(items.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b);
  const segs = [];
  for (let k = 0; k < cuts.length - 1; k++) {
    const a = cuts[k]; const b = cuts[k + 1];
    let best = null;
    for (const s of items) if (s.start <= a && s.end >= b && (best == null || RANK[s.stage] > RANK[best])) best = s.stage;
    if (!best) continue;
    const last = segs[segs.length - 1];
    if (last && last.stage === best && last.end === a) last.end = b;
    else segs.push({ start: a, end: b, stage: best });
  }
  return segs;
}

const asleepIn = (segs) => segs.reduce((m, s) => m + (isSleep(s.stage) ? s.end - s.start : 0), 0);

/**
 * The most recent night in the samples: the latest stretch of sleep (breaks under 3 h) with
 * at least 3 hours asleep, else the latest stretch with any sleep. Includes the "In bed" and
 * "Awake" records just before it. Returns its timeline segments, or null when there's no sleep.
 */
export function pickNight(samples) {
  const sleepy = samples.filter((s) => s.stage !== 'inbed').sort((a, b) => a.start - b.start);
  const sessions = [];
  for (const s of sleepy) {
    const last = sessions[sessions.length - 1];
    if (last && s.start - last.end <= SESSION_GAP) { last.items.push(s); last.end = Math.max(last.end, s.end); } else sessions.push({ start: s.start, end: s.end, items: [s] });
  }
  const withSleep = sessions.filter((x) => x.items.some((s) => isSleep(s.stage)));
  if (!withSleep.length) return null;
  const long = withSleep.filter((x) => asleepIn(timeline(x.items)) >= 3 * 3600e3);
  const pick = (long.length ? long : withSleep).at(-1);
  const inbed = samples.filter((s) => s.stage === 'inbed' && s.end > pick.start - BEFORE_MAX && s.start < pick.end);
  return timeline([...pick.items, ...inbed]);
}

const mins = (ms) => Math.round(ms / 60000);
function median(xs) {
  const v = [...xs].sort((a, b) => a - b); const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Totals and times for one night's segments.
 * fellAsleep / wokeUp: first and last moment asleep (ms). asleepMin: REM + core + deep + no-stage.
 * min: minutes per stage between falling asleep and waking. beforeMin: from the first record
 * (in bed or awake) to falling asleep, when that's under 2 h. cycleMin: median time from the
 * start of one REM period to the next (REM bits less than 15 min apart count as one period),
 * when there are at least 3 periods and it lands between 60 and 140 min.
 */
export function summarise(segs) {
  const sleep = segs.filter((s) => isSleep(s.stage));
  if (!sleep.length) return null;
  const fellAsleep = sleep[0].start; const wokeUp = sleep.at(-1).end;
  const ms = { awake: 0, rem: 0, core: 0, deep: 0, asleep: 0 };
  for (const s of segs) {
    if (s.stage === 'inbed') continue;
    const a = Math.max(s.start, fellAsleep); const b = Math.min(s.end, wokeUp);
    if (b > a) ms[s.stage] += b - a;
  }
  const min = Object.fromEntries(Object.entries(ms).map(([k, v]) => [k, mins(v)]));
  const asleepMin = mins(ms.rem + ms.core + ms.deep + ms.asleep);
  const hasStages = ms.rem + ms.core + ms.deep > 0;
  const first = segs[0].start;
  const beforeMin = first < fellAsleep && fellAsleep - first <= BEFORE_MAX ? mins(fellAsleep - first) : null;
  const periods = [];
  for (const s of segs.filter((x) => x.stage === 'rem')) {
    const last = periods[periods.length - 1];
    if (last && s.start - last.end <= 15 * 60000) last.end = s.end; else periods.push({ start: s.start, end: s.end });
  }
  const gaps = periods.slice(1).map((p, k) => (p.start - periods[k].start) / 60000);
  const med = gaps.length >= 2 ? Math.round(median(gaps)) : null;
  const cycleMin = med != null && med >= 60 && med <= 140 ? med : null;
  return {
    start: first, end: Math.max(wokeUp, segs.at(-1).end), fellAsleep, wokeUp,
    asleepMin, min, hasStages, beforeMin, cycleMin, remPeriods: periods.length,
  };
}

/** A value rounded to a stepper's step and kept inside its limits ([lo, hi, step]). */
export function toSetting(x, [lo, hi, step = 1]) {
  return Math.min(hi, Math.max(lo, Math.round(x / step) * step));
}

/** For storage: compact segments [[start, end, stage]], and back. */
export const packNight = (segs) => segs.map((s) => [s.start, s.end, s.stage]);
export function unpackNight(raw) {
  if (!Array.isArray(raw)) return null;
  const segs = raw.filter((r) => Array.isArray(r) && Number.isFinite(r[0]) && Number.isFinite(r[1]) && r[1] > r[0] && r[2] in RANK)
    .map(([start, end, stage]) => ({ start, end, stage }));
  return segs.length && segs.some((s) => isSleep(s.stage)) ? segs : null;
}
