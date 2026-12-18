// Run: node tests/nights.test.js (Node 20+). Reading what the "Ninety Sleep" shortcut copies.
import assert from 'node:assert/strict';
import { stageOf, parseTime, parseSleep, timeline, pickNight, summarise, toSetting, packNight, unpackNight } from '../js/nights.js';
import { LIMITS } from '../js/plan.js';

process.env.TZ = process.env.TZ || 'Europe/Paris';
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const iso = (ms) => { // local time with a +01:00 style offset, like the shortcut's ISO 8601
  const d = new Date(ms); const off = -d.getTimezoneOffset(); const p = (x) => String(Math.abs(x)).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${off >= 0 ? '+' : '-'}${p(off / 60 | 0)}:${p(off % 60)}`;
};
const M = 60000;
/** A night as Watch stage samples: [stage, minutes] from `start`, plus an iPhone In bed sample. */
function night(start, plan, names = { awake: 'Awake', core: 'Core', deep: 'Deep', rem: 'REM', inbed: 'In Bed' }) {
  const lines = []; let at = +new Date(start);
  const first = at;
  for (const [stage, m] of plan) { lines.push(`${iso(at)}|${iso(at + m * M)}|${names[stage]}`); at += m * M; }
  lines.unshift(`${iso(first)}|${iso(at)}|${names.inbed}`);
  return lines;
}
// Thursday 17 Dec 23:05 → Friday 18 Dec: 15 min awake, then 5 cycles ending in REM (~92 min apart).
const PLAN = [['awake', 15],
  ['core', 20], ['deep', 40], ['core', 15], ['rem', 12], // REM at 23:05+15+75 = 00:35
  ['core', 25], ['deep', 30], ['core', 15], ['rem', 20], // next REM 70+... starts 92 min later
  ['awake', 3], ['core', 35], ['deep', 10], ['core', 20], ['rem', 25],
  ['core', 45], ['deep', 5], ['core', 15], ['rem', 30],
  ['core', 40], ['rem', 25], ['awake', 5]];
const THU = night('2026-12-17T23:05', PLAN);

t('stage names: English, French, HealthKit numbers', () => {
  for (const [v, s] of [['Core', 'core'], ['Asleep (Core)', 'core'], ['Deep Sleep', 'deep'], ['REM', 'rem'], ['Awake', 'awake'], ['In Bed', 'inbed'], ['Asleep', 'asleep'], ['Asleep (Unspecified)', 'asleep'],
    ['Sommeil paradoxal', 'rem'], ['Sommeil profond', 'deep'], ['Sommeil principal', 'core'], ['Sommeil léger', 'core'], ['Sommeil lent', 'core'], ['Éveillé', 'awake'], ['Réveillé', 'awake'], ['Éveil', 'awake'], ['Au lit', 'inbed'], ['Endormi', 'asleep'], ['Sommeil', 'asleep'],
    ['0', 'inbed'], ['1', 'asleep'], ['2', 'awake'], ['3', 'core'], ['4', 'deep'], ['5', 'rem']]) assert.equal(stageOf(v), s, v);
  assert.equal(stageOf(''), null); assert.equal(stageOf('Kitchen'), null); assert.equal(stageOf('7'), null);
});

t('times: offsets with or without a colon, Z, a space, no offset (local)', () => {
  const a = parseTime('2026-12-17T23:32:00+01:00');
  assert.equal(parseTime('2026-12-17T23:32:00+0100'), a); assert.equal(parseTime('2026-12-17T22:32:00Z'), a);
  assert.equal(parseTime('2026-12-17 23:32:00+01:00'), a); assert.equal(parseTime('2026-12-17T23:32'), a);
  assert.equal(parseTime('17/12/2026 23:32'), null); assert.equal(parseTime(''), null);
});

t('a full night with stages: times, totals, time to fall asleep, cycle length', () => {
  const r = parseSleep(['NINETY-SLEEP 1', ...THU].join('\n'));
  assert.equal(r.ok, true); assert.equal(r.samples.length, PLAN.length + 1);
  const x = summarise(pickNight(r.samples));
  assert.equal(new Date(x.fellAsleep).getHours(), 23); assert.equal(new Date(x.fellAsleep).getMinutes(), 20);
  const total = PLAN.reduce((m, [, v]) => m + v, 0);
  assert.equal(x.asleepMin, total - 15 - 3 - 5); // minus awake at the start, in the night, at the end
  assert.equal(x.min.awake, 3); // only the awake time between falling asleep and waking
  assert.equal(x.min.rem, 12 + 20 + 25 + 30 + 25); assert.equal(x.min.deep, 85);
  assert.equal(x.beforeMin, 15); assert.equal(x.hasStages, true);
  assert.equal(x.remPeriods, 5);
  assert.ok(x.cycleMin >= 85 && x.cycleMin <= 100, `cycle ${x.cycleMin}`);
});

t('French names and numbers read the same night', () => {
  const fr = night('2026-12-17T23:05', PLAN, { awake: 'Éveillé', core: 'Sommeil principal', deep: 'Sommeil profond', rem: 'Sommeil paradoxal', inbed: 'Au lit' });
  const nums = night('2026-12-17T23:05', PLAN, { awake: '2', core: '3', deep: '4', rem: '5', inbed: '0' });
  const a = summarise(pickNight(parseSleep(['NINETY-SLEEP 1', ...THU].join('\n')).samples));
  for (const lines of [fr, nums]) assert.deepEqual(summarise(pickNight(parseSleep(['NINETY-SLEEP 1', ...lines].join('\n')).samples)), a);
});

t('picks the latest real night: not the night before, not an afternoon nap', () => {
  const wed = night('2026-12-16T23:40', [['core', 200], ['rem', 30], ['core', 200]]);
  const nap = night('2026-12-18T14:00', [['core', 20]]);
  const r = parseSleep(['NINETY-SLEEP 1', ...wed, ...THU, ...nap].join('\r\n'));
  const x = summarise(pickNight(r.samples));
  assert.equal(new Date(x.fellAsleep).getDate(), 17); assert.equal(new Date(x.wokeUp).getDate(), 18);
});

t('a 2-hour break in the night stays one night; a short night alone is still shown', () => {
  const r = parseSleep(['NINETY-SLEEP 1', ...night('2026-12-18T00:00', [['core', 120], ['awake', 110], ['core', 100]])].join('\n'));
  const x = summarise(pickNight(r.samples));
  assert.equal(x.asleepMin, 220); assert.equal(x.min.awake, 110);
});

t('overlapping sources: stages win over "Asleep", In bed fills nothing', () => {
  const base = +new Date('2026-12-17T23:00');
  const samples = [
    { start: base, end: base + 480 * M, stage: 'inbed' },
    { start: base + 10 * M, end: base + 470 * M, stage: 'asleep' }, // another app
    { start: base + 20 * M, end: base + 200 * M, stage: 'core' },
    { start: base + 200 * M, end: base + 230 * M, stage: 'rem' },
  ];
  const segs = pickNight(samples);
  const x = summarise(segs);
  assert.equal(x.min.core, 180); assert.equal(x.min.rem, 30); assert.equal(x.min.asleep, 10 + 240);
  assert.equal(x.asleepMin, 460); assert.equal(x.beforeMin, 10);
  assert.deepEqual(timeline([{ start: 0, end: 10, stage: 'core' }, { start: 5, end: 15, stage: 'core' }]), [{ start: 0, end: 15, stage: 'core' }]);
});

t('no stages (older Watch or another app): asleep and awake only, no cycle length', () => {
  const r = parseSleep(['NINETY-SLEEP 1', ...night('2026-12-17T23:30', [['asleep', 200], ['awake', 10], ['asleep', 240]], { asleep: 'Asleep', awake: 'Awake', inbed: 'In Bed' })].join('\n'));
  const x = summarise(pickNight(r.samples));
  assert.equal(x.hasStages, false); assert.equal(x.asleepMin, 440); assert.equal(x.cycleMin, null); assert.equal(x.beforeMin, null);
});

t('errors: not from the shortcut, nothing in Health, unknown words, broken times', () => {
  assert.equal(parseSleep('hello').error, 'not-ninety'); assert.equal(parseSleep('').error, 'not-ninety');
  assert.equal(parseSleep('NINETY-SLEEP 1\n').error, 'empty');
  const u = parseSleep('NINETY-SLEEP 1\n2026-12-17T23:00:00+01:00|2026-12-18T07:00:00+01:00|Kitchen\n2026-12-17T23:00:00+01:00|2026-12-18T07:00:00+01:00|');
  assert.equal(u.error, 'unknown'); assert.deepEqual(u.unknown, ['Kitchen', '(empty)']);
  const b = parseSleep('NINETY-SLEEP 1\n17/12 23:00|18/12 07:00|Core');
  assert.equal(b.error, 'bad'); assert.equal(b.firstLine, '17/12 23:00|18/12 07:00|Core');
  const some = parseSleep(['NINETY-SLEEP 1', ...THU, '2026-12-17T23:00:00+01:00|2026-12-18T07:00:00+01:00|Kitchen'].join('\n'));
  assert.equal(some.ok, true); assert.deepEqual(some.unknown, ['Kitchen']);
  assert.equal(pickNight([{ start: 0, end: 10 * M, stage: 'inbed' }]), null);
  assert.equal(pickNight([{ start: 0, end: 10 * M, stage: 'awake' }]), null);
});

t('settings from the night, and storage', () => {
  assert.equal(toSetting(18, LIMITS.latencyMin), 20); assert.equal(toSetting(2, LIMITS.latencyMin), 5); assert.equal(toSetting(93, LIMITS.cycleMin), 95); assert.equal(toSetting(131, LIMITS.cycleMin), 120);
  const segs = pickNight(parseSleep(['NINETY-SLEEP 1', ...THU].join('\n')).samples);
  assert.deepEqual(unpackNight(JSON.parse(JSON.stringify(packNight(segs)))), segs);
  assert.equal(unpackNight('x'), null); assert.equal(unpackNight([[1, 2, 'inbed']]), null); assert.equal(unpackNight([[5, 1, 'core']]), null);
});

console.log(`\n${n} tests passed`);
