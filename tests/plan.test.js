// Run: node tests/plan.test.js (Node 20+, time zone Europe/Paris for the clock-change test).
import assert from 'node:assert/strict';
import { DEFAULTS, clean, planFor, planTonight, resolveTonight, options, defaultBedTime, moment, steps, nextWake, napStart, napDefaultTime, napPlan, fittingCycles, dayKey, cleanLog, onDay, coffeeTone, todayNotes, hm, dur as rawDur, left as rawLeft, wakeGap } from '../js/plan.js';
const sp = (x) => x.replace(/\u00a0/g, ' ');
const dur = (m) => sp(rawDur(m));
const left = (a, b) => sp(rawLeft(a, b));
import { nightPieces } from '../js/dial.js';

process.env.TZ = process.env.TZ || 'Europe/Paris';
const S = { ...DEFAULTS, wakeWeekday: '07:00', wakeWeekend: '08:00' };
const at = (s) => new Date(s); // local time
let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

t('weekday night: Thursday evening → Friday 07:00, 5 cycles', () => {
  const p = planFor(at('2026-12-10T18:00'), S);
  assert.equal(hm(p.wake), '07:00'); assert.equal(p.wake.getDate(), 11);
  assert.equal(hm(p.bed), '23:15'); // 07:00 − 7 h 30 − 15 min
  assert.equal(hm(p.coffee), '14:15'); assert.equal(hm(p.meal), '20:15'); assert.equal(hm(p.dim), '22:15');
  assert.equal(p.weekend, false);
});

t('Friday night uses the weekend time (Saturday 08:00)', () => {
  const p = planFor(at('2026-12-11T20:00'), S);
  assert.equal(p.wake.getDay(), 6); assert.equal(hm(p.wake), '08:00'); assert.equal(hm(p.bed), '00:15'); assert.equal(p.weekend, true);
});

t('Sunday night goes back to weekdays (Monday 07:00)', () => {
  const p = planFor(at('2026-12-13T21:00'), S);
  assert.equal(p.wake.getDay(), 1); assert.equal(hm(p.wake), '07:00');
});

t('after midnight, the plan is still the same night', () => {
  const p = planFor(at('2026-12-11T01:30'), S);
  assert.equal(p.wake.getDate(), 11); assert.equal(hm(p.bed), '23:15'); assert.equal(p.bed.getDate(), 10);
});

t('4 and 6 cycles', () => {
  assert.equal(hm(planFor(at('2026-12-10T18:00'), S, 4).bed), '00:45');
  assert.equal(hm(planFor(at('2026-12-10T18:00'), S, 6).bed), '21:45');
});

t('cycle length and falling asleep come from settings', () => {
  const p = planFor(at('2026-12-10T18:00'), { ...S, cycleMin: 96, latencyMin: 20 });
  assert.equal(hm(p.bed), '22:40'); // 07:00 − 480 − 20
});

t('moments through a weekday', () => {
  const k = (s) => moment(at(s), S).kind;
  assert.equal(k('2026-12-10T07:30'), 'morning');
  assert.equal(k('2026-12-10T10:00'), 'coffee');
  assert.equal(k('2026-12-10T15:00'), 'meal');
  assert.equal(k('2026-12-10T21:00'), 'dim');
  assert.equal(k('2026-12-10T22:40'), 'winddown');
  assert.equal(k('2026-12-10T23:20'), 'bedtime');
  const late = moment(at('2026-12-10T23:40'), S);
  assert.equal(late.kind, 'late'); assert.equal(hm(late.at), '00:45'); assert.equal(late.cycles, 4);
  assert.equal(k('2026-12-11T03:30'), 'night');
});

t('steps: done, next, upcoming', () => {
  const now = at('2026-12-10T21:00');
  const st = steps(now, planFor(now, S));
  assert.deepEqual(st.map((x) => [x.id, x.done, x.next]), [
    ['coffee', true, false], ['meal', true, false], ['dim', false, true], ['bed', false, false], ['wake', false, false]]);
});

t('the ring: falling asleep, then one arc per cycle, ending at wake-up', () => {
  const p = planFor(at('2026-12-10T18:00'), S);
  const pc = nightPieces(p, S);
  assert.equal(pc.length, 6); assert.equal(pc[0].kind, 'latency');
  assert.equal(pc[pc.length - 1].m1, S.latencyMin + 5 * S.cycleMin);
  for (let i = 1; i < pc.length; i++) assert.equal(pc[i].m0, pc[i - 1].m1);
});

t('clock change in the night (Paris, 29 Mar 2026): real sleep time kept', () => {
  const p = planFor(at('2026-03-28T20:00'), S); // Sunday 29 March, weekend 08:00, clocks go forward at 02:00
  assert.equal(hm(p.wake), '08:00');
  assert.equal((p.wake - p.bed) / 60000, 465); // 7 h 45 of real time
  assert.equal(hm(p.bed), '23:15'); // one hour earlier on the clock than a normal Saturday
});

t('tonight only: a picked wake-up', () => {
  const o = { mode: 'wake', time: '06:00', setAt: +at('2026-12-10T21:00') };
  const p = planTonight(at('2026-12-10T21:05'), S, o);
  assert.equal(p.mode, 'wake'); assert.equal(hm(p.wake), '06:00'); assert.equal(p.wake.getDate(), 11); assert.equal(hm(p.bed), '22:15');
  assert.equal(hm(p.dim), '21:15'); // the steps follow the picked time
  assert.deepEqual(options(at('2026-12-10T21:05'), S, o).map((x) => hm(x.bed)), ['01:15', '23:45', '22:15', '20:45', '19:15']);
  assert.equal(resolveTonight(at('2026-12-11T06:00'), S, o), null); // ends at the wake-up
  assert.equal(hm(planTonight(at('2026-12-11T06:30'), S, o).wake), '07:00'); // after it: back to usual (Friday 07:00)
  assert.equal(hm(planTonight(at('2026-12-11T09:00'), S, o).wake), '08:00'); // and Saturday's weekend time
  assert.equal(moment(at('2026-12-10T22:20'), S, o).kind, 'bedtime');
});

t('tonight only: a picked bedtime', () => {
  const o = { mode: 'bed', time: '23:00', setAt: +at('2026-12-10T22:50') };
  const p = planTonight(at('2026-12-10T22:55'), S, o);
  assert.equal(p.mode, 'bed'); assert.equal(hm(p.bed), '23:00'); assert.equal(hm(p.wake), '06:45');
  assert.deepEqual(options(at('2026-12-10T22:55'), S, o).map((x) => hm(x.wake)), ['03:45', '05:15', '06:45', '08:15', '09:45']);
  assert.equal(moment(at('2026-12-10T23:40'), S, o).kind, 'late'); assert.equal(moment(at('2026-12-10T23:40'), S, o).at, null);
  assert.equal(resolveTonight(at('2026-12-11T06:45'), S, o), null);
  // Picked a little after the fact still means tonight.
  const late = { mode: 'bed', time: '23:45', setAt: +at('2026-12-11T00:30') };
  assert.equal(planTonight(at('2026-12-11T00:31'), S, late).bed.getDate(), 10);
  assert.equal(resolveTonight(at('2026-12-11T00:31'), S, { mode: 'nap', time: '23:00', setAt: 1 }), null);
});

t('Go to bed at starts from now in the evening, else the usual bedtime', () => {
  assert.equal(defaultBedTime(at('2026-12-10T22:52'), S), '22:55');
  assert.equal(defaultBedTime(at('2026-12-10T22:55'), S), '22:55');
  assert.equal(defaultBedTime(at('2026-12-10T15:00'), S), '23:15');
  assert.equal(defaultBedTime(at('2026-12-11T01:12'), S), '01:15');
});

t('3 to 7 cycles, only those that fit on the 12-hour ring', () => {
  assert.deepEqual(fittingCycles(S), [3, 4, 5, 6, 7]);
  assert.deepEqual(fittingCycles({ ...S, cycleMin: 110, latencyMin: 20 }), [3, 4, 5, 6]); // 7 × 110 + 20 > 700
  assert.equal(clean({ ...S, cycles: 7, cycleMin: 110, latencyMin: 20 }).cycles, 6);
  assert.equal(hm(planFor(at('2026-12-10T18:00'), S, 3).bed), '02:15');
  assert.equal(hm(planFor(at('2026-12-10T18:00'), S, 7).bed), '20:15');
});

t('naps: timer, timing, length, coffee', () => {
  const now = at('2026-12-10T13:32');
  assert.equal(napDefaultTime(now), '13:35');
  const start = napStart('13:35', now);
  const night = planFor(start, S); // bed 23:15, last coffee 14:15
  let n = napPlan(start, 20, S, night);
  assert.equal(n.timerMin, 25); assert.equal(hm(n.wake), '14:00');
  assert.equal(n.timing, 'window'); assert.equal(n.length, 'short'); assert.equal(n.coffeeFits, true); assert.equal(n.coffeeTooLate, false);
  assert.equal(napPlan(start, 45, S, night).length, 'groggy');
  assert.equal(napPlan(start, 90, S, night).length, 'cycle');
  assert.equal(napPlan(start, 30, S, night).length, 'ok');
  assert.equal(napPlan(start, 120, S, night).length, 'long');
  assert.equal(napPlan(start, 45, S, night).coffeeFits, false);
  const late = napStart('15:10', now);
  n = napPlan(late, 20, S, planFor(late, S));
  assert.equal(n.timing, 'late'); assert.equal(hm(n.latest), '15:15'); assert.equal(n.coffeeTooLate, true); // 15:35 > 15:15
  const morning = at('2026-12-10T10:00');
  assert.equal(napPlan(morning, 20, S, planFor(morning, S)).timing, 'early');
  // Friday: weekend bedtime 00:15, so a 15:30 nap ending 15:55 is still 8 h before bed
  const fri = at('2026-12-11T15:30');
  assert.equal(napPlan(fri, 20, S, planFor(fri, S)).timing, 'ok');
  // A nap time a little in the past still means today
  assert.equal(napStart('13:00', at('2026-12-10T13:20')).getDate(), 10);
  // In the night: this is sleep, not a nap
  const night2 = at('2026-12-11T00:30');
  assert.equal(napPlan(night2, 20, S, planFor(night2, S)).timing, 'night');
});

t('today: days run from 04:00 to 03:59', () => {
  assert.equal(dayKey(at('2026-12-11T01:30')), dayKey(at('2026-12-10T12:00')));
  assert.equal(dayKey(at('2026-12-11T04:00')), dayKey(at('2026-12-11T22:00')));
  const day = dayKey(at('2026-12-10T12:00'));
  assert.equal(onDay('23:30', day).getDate(), 10); assert.equal(onDay('01:15', day).getDate(), 11);
  const raw = { day, woke: '7:05', items: [
    { id: 'a', type: 'coffee', at: +at('2026-12-10T17:00'), size: 'regular' },
    { id: 'b', type: 'coffee', at: +at('2026-12-09T17:00'), size: 'regular' }, // another day
    { id: 'c', type: 'nap', at: +at('2026-12-10T13:00'), min: 20 },
    { id: 'd', type: 'tea', at: +at('2026-12-10T13:00') }] };
  const log = cleanLog(raw, at('2026-12-10T20:00'));
  assert.equal(log.items.length, 2); assert.equal(log.items[0].id, 'c'); assert.equal(log.woke, '07:05');
  assert.equal(cleanLog(raw, at('2026-12-11T05:00')).items.length, 0); // next day: empty again
});

t('today: coffee by size and hours before bed', () => {
  assert.equal(coffeeTone('small', 5), 'good'); assert.equal(coffeeTone('small', 3), 'warn');
  assert.equal(coffeeTone('regular', 9), 'good'); assert.equal(coffeeTone('regular', 6), 'info'); assert.equal(coffeeTone('regular', 3.5), 'warn');
  assert.equal(coffeeTone('strong', 13), 'good'); assert.equal(coffeeTone('strong', 10), 'info'); assert.equal(coffeeTone('strong', 8), 'warn');
});

t('today: notes and the summary (advice only, bedtime unchanged)', () => {
  const now = at('2026-12-10T20:00'); const day = dayKey(now);
  let tn = todayNotes(now, S, null, cleanLog({ day, woke: null, items: [] }, now));
  assert.equal(tn.summary, 'empty'); assert.equal(hm(tn.plan.bed), '23:15');
  const log = cleanLog({ day, woke: '08:20', items: [
    { id: '1', type: 'coffee', at: +at('2026-12-10T09:00'), size: 'regular' },
    { id: '2', type: 'coffee', at: +at('2026-12-10T17:00'), size: 'regular' },
    { id: '3', type: 'nap', at: +at('2026-12-10T16:30'), min: 60 }] }, now);
  tn = todayNotes(now, S, null, log);
  assert.equal(tn.summary, 'harder'); assert.equal(hm(tn.nextStart), '00:45'); assert.equal(hm(tn.plan.bed), '23:15');
  const by = Object.fromEntries(tn.notes.map((n) => [n.kind, n]));
  assert.equal(by.woke.tone, 'warn'); assert.equal(by.woke.diff, 80);
  assert.equal(by.coffee.tone, 'info'); assert.equal(hm(by.coffee.at), '17:00'); assert.equal(by.coffee.count, 2); // 6 h 15 before bed
  assert.equal(by.nap.tone, 'warn'); assert.equal(by.nap.timing, 'late');
  const fine = cleanLog({ day, woke: '07:10', items: [{ id: '1', type: 'coffee', at: +at('2026-12-10T08:30'), size: 'strong' }, { id: '2', type: 'nap', at: +at('2026-12-10T13:00'), min: 20 }] }, now);
  tn = todayNotes(now, S, null, fine);
  assert.equal(tn.summary, 'clear'); assert.ok(tn.notes.every((n) => n.tone === 'good'));
  const early = todayNotes(now, S, null, cleanLog({ day, woke: '05:30', items: [] }, now));
  assert.equal(early.notes[0].early, true); assert.equal(hm(early.earlierStart), '21:45');
});

t('today: big meals (latest one counts; a late one means a more broken night)', () => {
  const now = at('2026-12-10T22:00'); const day = dayKey(now);
  const mk = (items) => cleanLog({ day, woke: null, items }, now);
  let tn = todayNotes(now, S, null, mk([{ id: 'm1', type: 'meal', at: +at('2026-12-10T12:30') }, { id: 'm2', type: 'meal', at: +at('2026-12-10T21:00') }]));
  const meal = tn.notes.find((n) => n.kind === 'meal');
  assert.equal(meal.tone, 'warn'); assert.equal(hm(meal.at), '21:00'); assert.equal(meal.count, 2);
  assert.equal(tn.summary, 'restless'); // not "harder": meals aren't linked to falling asleep later
  tn = todayNotes(now, S, null, mk([{ id: 'm', type: 'meal', at: +at('2026-12-10T19:30') }]));
  assert.equal(tn.notes[0].tone, 'good'); assert.equal(tn.summary, 'clear'); // 3 h 45 before 23:15
  tn = todayNotes(now, S, null, mk([{ id: 'm', type: 'meal', at: +at('2026-12-10T21:00') }, { id: 'c', type: 'coffee', at: +at('2026-12-10T21:00'), size: 'regular' }]));
  assert.equal(tn.summary, 'harder'); // the coffee wins
  tn = todayNotes(now, { ...S, mealH: 2 }, null, mk([{ id: 'm', type: 'meal', at: +at('2026-12-10T21:00') }]));
  assert.equal(tn.notes[0].tone, 'good'); // follows the "last big meal" setting
});

t('settings are cleaned', () => {
  const c = clean({ wakeWeekday: '6:30', wakeWeekend: 'nope', cycles: 9, cycleMin: 93, latencyMin: -4, coffeeH: '8', mealH: 2.3, dimMin: 100, extra: 1 });
  assert.equal(c.wakeWeekday, '06:30'); assert.equal(c.wakeWeekend, DEFAULTS.wakeWeekend);
  assert.equal(c.cycles, 7); assert.equal(c.cycleMin, 95); assert.equal(c.latencyMin, 5); assert.equal(c.coffeeH, 8);
  assert.equal(c.mealH, 2.5); assert.equal(c.dimMin, 105); assert.equal(c.extra, undefined);
  assert.equal(wakeGap({ wakeWeekday: '07:00', wakeWeekend: '09:30' }), 150);
});

t('words', () => {
  assert.equal(dur(450), '7 h 30'); assert.equal(dur(45), '45 min'); assert.equal(dur(120), '2 h');
  assert.equal(left(at('2026-12-10T10:00'), at('2026-12-10T14:15')), '4 h 15');
  assert.equal(left(at('2026-12-10T10:00:30'), at('2026-12-10T10:01')), 'under a minute');
  assert.equal(nextWake(at('2026-12-10T07:00'), S).getDate(), 11); // exactly at wake-up: next one is tomorrow
});

console.log(`\n${n} tests passed`);
