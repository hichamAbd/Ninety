// Ninety: screens, sheets, settings, first launch, install and update buttons.
import {
  DEFAULTS, LIMITS, clean, planFor, planTonight, resolveTonight, options, defaultBedTime, moment, steps, wakeGap,
  napStart, napDefaultTime, napPlan, NAP_FALL_ASLEEP, dayKey, cleanLog, onDay, todayNotes,
  hm, dur, left, dayName, toMinutes,
} from './plan.js';
import { dialSVG } from './dial.js';
import { GUIDE, NAP_ADVICE, TODAY_ADVICE, COFFEE_SIZE } from './guide.js';
import { parseSleep, pickNight, summarise, toSetting, packNight, unpackNight } from './nights.js';
import { SHORTCUT_NAME, SHORTCUT_CODE } from './shortcut.js';

const APP_VERSION = 7; // also in version.json and the cache name in sw.js: bump all three together
const KEY = 'ninety.settings'; // every key starts with "ninety": all his apps share one web address
const TONIGHT_KEY = 'ninety.tonight'; // a wake-up or bedtime picked at the top, for tonight only
const LOG_KEY = 'ninety.today'; // today's naps, coffees and wake-up time; starts empty each day
const NIGHT_KEY = 'ninety.night'; // the last night pasted from Health: { pastedAt, segs }
const PENDING_KEY = 'ninety.pending'; // when Get from Health was tapped, so the return offers Paste

const $ = (id) => document.getElementById(id);
const root = document.documentElement;

/** Tiny element builder. */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
function icon(name, cls = 'i') {
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', cls); svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(NS, 'use'); use.setAttribute('href', '#i-' + name); svg.append(use);
  return svg;
}

// ---------- settings ----------
let S = { ...DEFAULTS };
let setupDone = false;
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw) { S = clean(raw); setupDone = raw.setup === true; }
  } catch { /* private mode or broken data: defaults */ }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify({ ...S, setup: setupDone })); } catch { /* storage full or blocked */ }
}

// Tonight only: { mode: 'wake' | 'bed', time: 'HH:MM', setAt: ms }. Ends once its wake-up has passed.
let O = null;
function loadTonight() {
  try { O = JSON.parse(localStorage.getItem(TONIGHT_KEY) || 'null'); } catch { O = null; }
}
function setTonight(o) {
  O = o;
  try { if (o) localStorage.setItem(TONIGHT_KEY, JSON.stringify(o)); else localStorage.removeItem(TONIGHT_KEY); } catch { /* ignore */ }
}
/** The picked time if it still applies; drops it once it has ended. */
function tonight(t) {
  if (O && !resolveTonight(t, S, O)) setTonight(null);
  return O;
}

// Today's list, for the day of `t` (04:00 to 03:59); anything older is dropped.
function getLog(t = now()) {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(LOG_KEY) || 'null'); } catch { /* broken: start empty */ }
  return cleanLog(raw, t);
}
function saveLog(log) {
  try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* storage full or blocked */ }
}

// ---------- time (a ?now=2026-12-11T21:30 address is for testing) ----------
const fixedNow = (() => {
  const q = /[?&]now=([0-9T:-]+)/.exec(location.search);
  if (!q) return null;
  const d = new Date(q[1]);
  return Number.isNaN(+d) ? null : d;
})();
const startedAt = Date.now();
const now = () => (fixedNow ? new Date(+fixedNow + (Date.now() - startedAt)) : new Date());

// ---------- home ----------
const STEP_LABEL = { coffee: 'Last coffee', meal: 'Last big meal', dim: 'Lights and screens down', bed: 'Lights out', wake: 'Wake up' };
const STEP_WHY = { coffee: 'coffee', meal: 'meal', dim: 'dim', bed: 'bed', wake: 'wake' };
const ctx = (t = now()) => ({ s: S, p: planTonight(t, S, tonight(t)), gap: wakeGap(S) });

let lastKey = '';
function render({ animate = false, force = false } = {}) {
  const t = now();
  const o = tonight(t);
  const key = `${t.getHours()}:${t.getMinutes()}|${JSON.stringify(S)}|${JSON.stringify(o)}`;
  if (!force && key === lastKey) return;
  lastKey = key;
  const p = planTonight(t, S, o);
  const bedMode = p.mode === 'bed';
  const usual = planFor(t, S);

  // Top choice: Wake up at / Go to bed at, and the time field (not redrawn while in use).
  $('mode-wake').setAttribute('aria-checked', String(!bedMode));
  $('mode-bed').setAttribute('aria-checked', String(bedMode));
  $('pick-label').textContent = bedMode ? 'Bedtime' : 'Wake-up time';
  const pick = $('pick');
  if (document.activeElement !== pick) pick.value = hm(bedMode ? p.bed : p.wake);
  $('pick-show').textContent = toMinutes(pick.value) != null ? pick.value : hm(bedMode ? p.bed : p.wake);

  // Which night, in words: named after the evening before the wake-up.
  const eve = new Date(p.wake.getTime() - 12 * 3600e3);
  const night = `${dayName(eve)} night`;
  $('night-sub').textContent = p.mode === 'usual'
    ? `${night}, up ${dayName(p.wake)}${p.weekend ? ' (weekend time)' : ''}`
    : `${night}, tonight only`;
  const back = $('btn-usual');
  back.hidden = p.mode === 'usual';
  back.textContent = `Back to your usual wake-up (${hm(usual.wake)})`;

  $('dial').innerHTML = dialSVG(p, S, t, { mode: bedMode ? 'bed' : 'wake', animate: animate && !matchMedia('(prefers-reduced-motion: reduce)').matches });

  // Cycle buttons: with a wake-up, each shows its bedtime; with a bedtime, its wake-up.
  const cy = $('cycles'); cy.textContent = '';
  for (const op of options(t, S, o)) {
    const on = op.cycles === S.cycles;
    const shown = bedMode ? op.wake : op.bed;
    cy.append(h('button', {
      class: 'cycle-opt', type: 'button', role: 'radio', 'aria-checked': String(on),
      'aria-label': bedMode ? `${op.cycles} cycles, wake up at ${hm(shown)}` : `${op.cycles} cycles, lights out at ${hm(shown)}`,
      onclick: () => { if (S.cycles !== op.cycles) { S.cycles = op.cycles; save(); render({ animate: true, force: true }); } },
    }, h('span', { class: 'n', text: `${op.cycles}` }), h('span', { class: 't', text: hm(shown) })));
  }
  $('cycles-sum').textContent = `${p.cycles} cycles: ${dur(p.sleepMin)} asleep, ${dur(p.sleepMin + S.latencyMin)} in bed`
    + (p.sleepMin < 420 ? '. Under the 7 hours adults need.' : '');

  renderNow(t);

  // A nudge toward Today when something on today's list may get in the way of tonight.
  const tn = todayNotes(t, S, o, getLog(t));
  const hint = $('today-hint');
  const hintText = { harder: 'Today’s list: tonight may take longer to fall asleep', restless: 'Today’s list: a late meal may make your night more broken' }[tn.summary];
  hint.hidden = !hintText;
  if (hintText) {
    hint.textContent = '';
    hint.append(h('span', { text: hintText }), icon('chevron', 'i chev'));
  }

  // Tonight's steps.
  const ol = $('steps'); ol.textContent = '';
  for (const st of steps(t, p)) {
    ol.append(h('li', { class: `step${st.done ? ' done' : ''}${st.next ? ' next' : ''}` },
      h('button', { class: 'step-btn', type: 'button', onclick: () => openWhy(STEP_WHY[st.id]), 'aria-label': `${STEP_LABEL[st.id]} at ${hm(st.at)}${st.done ? ', done' : st.next ? ', next' : ''}. Why` },
        h('span', { class: 'step-dot' }),
        h('span', { class: 'step-label', text: STEP_LABEL[st.id] }),
        h('span', { class: 'step-time', text: hm(st.at) }),
        icon('chevron', 'i chev'))));
  }

  // Wake-up times.
  const w = $('wakes'); w.textContent = '';
  w.append(
    h('button', { class: 'row', type: 'button', onclick: openSettings }, h('span', { class: 'row-label', text: 'Weekdays' }), h('span', { class: 'row-value', text: S.wakeWeekday }), icon('chevron', 'i chev')),
    h('button', { class: 'row', type: 'button', onclick: openSettings }, h('span', { class: 'row-label', text: 'Weekend' }), h('span', { class: 'row-value', text: S.wakeWeekend }), icon('chevron', 'i chev')));
  const gap = wakeGap(S); const note = $('wake-note');
  note.hidden = gap <= 60;
  if (gap > 60) {
    const later = toMinutes(S.wakeWeekend) > toMinutes(S.wakeWeekday) ? 'later' : 'earlier';
    note.textContent = `Your weekend wake-up is ${dur(gap)} ${later} than on weekdays. Within an hour keeps your body clock steady. `;
    note.append(h('button', { type: 'button', onclick: () => openWhy('wake'), text: 'Why' }));
  }
}

function renderNow(t) {
  const m = moment(t, S, tonight(t)); const p = m.plan;
  const card = $('now'); card.textContent = '';
  const parts = {
    morning: ['sun', 'Get some daylight this morning', `Light early in the day helps you feel sleepy on time tonight. Last coffee by ${hm(p.coffee)}.`, 'morning', 'Why it helps'],
    coffee: ['cup', `Last coffee in ${left(t, p.coffee)}`, `By ${hm(p.coffee)}, ${S.coffeeH} hours before bed.`, 'coffee', 'Why so early'],
    meal: ['plate', `Last big meal in ${left(t, p.meal)}`, `By ${hm(p.meal)}. Keep anything later small and light.`, 'meal', 'Why it helps'],
    dim: ['lamp', `Lights and screens down in ${left(t, p.dim)}`, `At ${hm(p.dim)}. Low, warm lamps from then on, phone brightness right down.`, 'dim', 'Why it helps'],
    winddown: ['moon', `Bed in ${left(t, p.bed)}`, `Lights out at ${hm(p.bed)} for ${p.cycles} cycles, up at ${hm(p.wake)}. Keep the lights low until then.`, 'bed', 'Why whole cycles'],
    bedtime: ['bed', 'Time for bed', `Lights out now for ${p.cycles} cycles, up at ${hm(p.wake)}.`, 'bed', 'Why whole cycles'],
    late: m.at
      ? ['moon', 'Past your bedtime', `Go to bed as soon as you feel sleepy, and keep ${hm(p.wake)}. For ${m.cycles} full cycles, aim for ${hm(m.at)}.`, 'bed', 'Why whole cycles']
      : ['moon', 'Past your bedtime', 'Go to bed as soon as you feel sleepy. Change the time at the top to see new wake-up times.', 'bed', 'Why whole cycles'],
    night: ['zz', 'Awake in the night?', 'If it’s been about 20 minutes, get up and do something calm in dim light. Go back to bed when you feel sleepy.', 'cantSleep', 'What helps'],
  }[m.kind];
  const [ic, head, text, why, whyLabel] = parts;
  card.dataset.kind = m.kind;
  card.append(
    h('div', { class: 'now-icon' }, icon(ic)),
    h('p', { class: 'now-head', text: head }),
    h('p', { class: 'now-text', text }),
    h('button', { class: 'now-why', type: 'button', onclick: () => openWhy(why), text: whyLabel }));
}

function renderGuide() {
  const g = $('guide'); g.textContent = '';
  const row = (ic, label, fn, extra = {}) => h('button', { class: `row${extra.accent ? ' accent' : ''}`, type: 'button', onclick: fn, id: extra.id }, icon(ic), h('span', { class: 'row-label', text: label }), icon('chevron', 'i chev'));
  g.append(
    row('why', 'Why whole cycles', () => openWhy('bed')),
    row('alarm', 'Why a fixed wake-up time', () => openWhy('wake')),
    row('zz', 'Can’t sleep?', () => openWhy('cantSleep')),
    row('bed', 'Put these times on your iPhone', openAlarm),
    row('install', 'Add Ninety to your Home Screen', onInstall, { accent: true, id: 'btn-install' }));
  updateInstall();
}

// ---------- sheets ----------
let sheetOpen = false; let ignorePop = 0; let lastFocus = null;
function openSheet(title, ...content) {
  $('sheet-title').textContent = title;
  const body = $('sheet-body'); body.textContent = ''; body.scrollTop = 0;
  body.append(...content.flat().filter(Boolean));
  if (!sheetOpen) {
    lastFocus = document.activeElement;
    $('scrim').hidden = false; $('sheet').hidden = false; sheetOpen = true;
    document.body.style.overflow = 'hidden';
    try { history.pushState({ ninetySheet: true }, ''); } catch { /* ignore */ }
  }
  $('sheet-close').focus({ preventScroll: true });
}
function closeSheet(fromPop = false) {
  if (!sheetOpen) return;
  $('scrim').hidden = true; $('sheet').hidden = true; sheetOpen = false;
  document.body.style.overflow = '';
  if (!fromPop) { ignorePop++; history.back(); }
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
$('sheet-close').addEventListener('click', () => closeSheet());
$('scrim').addEventListener('click', () => closeSheet());
window.addEventListener('popstate', () => { if (ignorePop) { ignorePop--; return; } closeSheet(true); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheetOpen) closeSheet(); });

const paras = (list) => list.map((t) => h('p', { text: t }));
function sources(list) {
  return [h('h3', { text: 'Sources' }), h('ul', { class: 'sources' }, list.map((s) => h('li', null, h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', text: s.label }))))];
}
function openWhy(id) {
  const g = GUIDE[id];
  openSheet(g.title, paras(g.body(ctx())), sources(g.sources));
}
function timeRow(label, sub, time, good = false) {
  return h('div', { class: `time-row${good ? ' good' : ''}` }, h('span', { class: 'tr-label', text: label }), h('span', { class: 'tr-sub', text: sub }), h('span', { class: 'tr-time', text: time }));
}

// ---------- shared pieces: a time field with Now, and the nap length choice ----------
/** A big time drawn in the app's type, the phone's picker on top, and a Now button. */
/**
 * A big time drawn in the app's type, the phone's picker on top, and (unless `withNow` is false)
 * a Now button. With `live` false, `onPick` waits for the picker to close (`change`), so a page
 * that redraws itself doesn't pull the wheel away mid-scroll.
 */
function timeField(label, value, onPick, { small = true, withNow = true, live = true } = {}) {
  let v = value;
  const show = h('span', { class: 'pick-show', text: v, 'aria-hidden': 'true' });
  const input = h('input', { type: 'time', value: v, 'aria-label': label, required: true });
  const set = (x, fromNow = false) => { v = x; input.value = x; show.textContent = x; onPick(x, fromNow); };
  input.addEventListener('input', () => {
    if (toMinutes(input.value) == null) return;
    if (live) set(input.value); else show.textContent = input.value;
  });
  input.addEventListener('change', () => {
    if (toMinutes(input.value) == null) { input.value = v; show.textContent = v; return; }
    if (!live && input.value !== v) set(input.value);
  });
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* native tap behaviour */ } });
  const nowBtn = withNow ? h('button', { class: 'now-btn', type: 'button', 'aria-label': `${label}: now`, text: 'Now', onclick: () => set(hm(now()), true) }) : null;
  const el = h('div', { class: 'form-pick' },
    h('label', { class: `pick${small ? ' pick-small' : ''}` }, h('span', { class: 'nap-pick-label', text: label }), show, input),
    nowBtn);
  return { el, get: () => v, set };
}

/** 10 min / 20 min / 1 cycle / Other, with a stepper for Other. Uses and remembers S.napMin. */
function napLengths(onChange) {
  let otherOpen = ![10, 20, S.cycleMin].includes(S.napMin);
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Nap length' });
  const other = h('div', { class: 'set-row nap-other' },
    h('span', { class: 'set-label' }, 'Your length', h('small', { text: 'Asleep, in minutes' })),
    stepper('napMin', (x) => `${x} min`, () => { draw(); onChange(); }));
  const otherWrap = h('div', { class: 'rows nap-other-wrap' }, other);
  function choose(kind) {
    otherOpen = kind === 'other';
    if (kind === 'other') { if ([10, 20, S.cycleMin].includes(S.napMin)) S.napMin = 30; } else S.napMin = kind;
    S = clean(S); save();
    const out = other.querySelector('output'); if (out) out.textContent = `${S.napMin} min`;
    draw(); onChange();
  }
  function draw() {
    const preset = otherOpen ? 'other' : S.napMin === 10 ? 10 : S.napMin === 20 ? 20 : S.napMin === S.cycleMin ? 'cycle' : 'other';
    seg.textContent = '';
    for (const [kind, label, sub] of [[10, '10 min', ''], [20, '20 min', ''], ['cycle', '1 cycle', `${S.cycleMin} min`], ['other', 'Other', preset === 'other' ? `${S.napMin} min` : '']]) {
      seg.append(h('button', {
        class: 'seg-opt', type: 'button', role: 'radio', 'aria-checked': String(preset === kind),
        onclick: () => choose(kind === 'cycle' ? S.cycleMin : kind),
      }, h('span', { class: 'seg-label', text: label }), sub ? h('span', { class: 'seg-sub', text: sub }) : null));
    }
    otherWrap.hidden = preset !== 'other';
  }
  draw();
  return [seg, otherWrap];
}

function adviceItem([tone, title, text]) {
  return h('li', { class: `adv adv-${tone}` },
    h('span', { class: 'adv-dot', 'aria-hidden': 'true' }),
    h('span', { class: 'adv-body' }, h('strong', { text: title }), h('span', { text })));
}

// ---------- Naps page ----------
function renderNaps() {
  const page = $('page-naps'); page.textContent = '';
  let napTime = napDefaultTime(now());
  const field = timeField('Lie down at', napTime, (x) => { napTime = x; update(); });
  const result = h('div', { class: 'nap-result card' });
  const advice = h('ul', { class: 'advice' });
  const addBtn = h('button', { class: 'btn btn-wide nap-actions', type: 'button', text: 'Add this nap to today’s list' });
  addBtn.addEventListener('click', () => {
    const t = now(); const start = napStart(napTime, t);
    const log = getLog(t);
    if (dayKey(start) !== log.day) { toast('That nap is on another day, so it can’t go on today’s list.'); return; }
    const item = { id: String(Date.now()), type: 'nap', at: start.getTime(), min: S.napMin };
    log.items.push(item); saveLog(cleanLog(log, t)); render({ force: true });
    toast('Added to Today', () => { const l = getLog(); l.items = l.items.filter((i) => i.id !== item.id); saveLog(l); render({ force: true }); });
  });
  function update() {
    const at = now();
    const start = napStart(napTime, at);
    const night = planTonight(start, S, tonight(at));
    const n = napPlan(start, S.napMin, S, night);
    result.textContent = '';
    result.append(
      h('p', { class: 'nap-kicker', text: 'Set a timer for' }),
      h('p', { class: 'nap-timer', text: dur(n.timerMin) }),
      h('p', { class: 'nap-sub', text: `Wake up at ${hm(n.wake)}. It includes ${NAP_FALL_ASLEEP} minutes to fall asleep.` }));
    advice.textContent = '';
    for (const item of [NAP_ADVICE.timing(n, night), NAP_ADVICE.length(n, S), NAP_ADVICE.coffee(n, night), NAP_ADVICE.whether()]) advice.append(adviceItem(item));
  }
  page.append(
    h('h1', { class: 'page-title', text: 'Naps' }),
    h('p', { class: 'page-sub', text: 'When to nap, how long, and the timer to set.' }),
    h('div', { class: 'nap-top' }, field.el),
    h('h3', { class: 'page-h3', text: 'How long' }),
    ...napLengths(update),
    result,
    addBtn,
    h('h3', { class: 'page-h3', text: 'Advice' }),
    advice,
    ...sources(GUIDE.naps.sources));
  update();
}

// ---------- Today page ----------
function renderToday() {
  const page = $('page-today'); page.textContent = '';
  const t = now(); const o = tonight(t);
  const log = getLog(t);
  const tn = todayNotes(t, S, o, log);
  const wake = tn.plan.wake;
  page.append(
    h('h1', { class: 'page-title', text: 'Today' }),
    h('p', { class: 'page-sub', text: 'Your coffees, meals, naps and wake-up time, and what they mean for tonight. The list starts empty again each morning.' }));

  // Target wake-up: the same setting as "Wake up at" on Tonight (tonight only).
  const usualWake = planFor(t, S).wake;
  const field = timeField('Target wake-up', hm(wake), (x) => {
    const at = now();
    if (x === hm(planFor(at, S).wake)) setTonight(null);
    else setTonight({ mode: 'wake', time: x, setAt: at.getTime() });
    refresh();
  }, { withNow: false, live: false });
  const whose = tn.plan.mode === 'usual'
    ? `${dayName(wake)} morning, your usual ${tn.plan.weekend ? 'weekend' : 'weekday'} time`
    : tn.plan.mode === 'wake'
      ? `${dayName(wake)} morning, tonight only`
      : `${dayName(wake)} morning, from going to bed at ${hm(tn.plan.bed)}`;
  const target = h('div', { class: 'card today-target' }, field.el, h('p', { class: 'target-note', text: whose }));
  if (tn.plan.mode !== 'usual') {
    target.append(h('button', { class: 'text-btn', type: 'button', text: `Back to your usual wake-up (${hm(usualWake)})`,
      onclick: () => { setTonight(null); refresh(); } }));
  }
  page.append(target);

  const sum = TODAY_ADVICE.summary(tn, wake);
  if (sum) page.append(h('div', { class: 'card today-sum' }, h('ul', { class: 'advice' }, adviceItem(sum))));
  if (tn.notes.length) {
    const ul = h('ul', { class: 'advice today-notes' });
    for (const n of tn.notes) ul.append(adviceItem(TODAY_ADVICE[n.kind](n, tn)));
    page.append(h('h3', { class: 'page-h3', text: 'For tonight' }), ul);
  }

  // The list itself.
  const rows = [];
  if (log.woke) rows.push({ icon: 'sun', what: 'Woke up', sub: '', time: log.woke, del: () => { const l = getLog(); const was = l.woke; l.woke = null; saveLog(l); refresh(); toast('Removed', () => { const k = getLog(); k.woke = was; saveLog(k); refresh(); }); } });
  for (const it of log.items) {
    const what = it.type === 'coffee' ? `${COFFEE_SIZE[it.size].label} coffee` : it.type === 'meal' ? 'Big meal' : `Nap, ${dur(it.min)}`;
    const sub = '';
    rows.push({ icon: it.type === 'coffee' ? 'cup' : it.type === 'meal' ? 'plate' : 'zz', what, sub, time: hm(new Date(it.at)), del: () => {
      const l = getLog(); l.items = l.items.filter((i) => i.id !== it.id); saveLog(l); refresh();
      toast('Removed', () => { const k = getLog(); k.items.push(it); saveLog(cleanLog(k, now())); refresh(); });
    } });
  }
  const list = h('ul', { class: 'log rows' });
  if (!rows.length) list.append(h('li', { class: 'log-empty', text: 'Add your coffees, big meals and naps as the day goes, and when you woke up. Ninety tells you how they may affect tonight.' }));
  for (const r of rows) {
    list.append(h('li', { class: 'log-row' }, icon(r.icon),
      h('span', { class: 'log-what' }, r.what, r.sub ? h('small', { text: r.sub }) : null),
      h('span', { class: 'log-time', text: r.time }),
      h('button', { class: 'log-del', type: 'button', 'aria-label': `Remove ${r.what} at ${r.time}`, onclick: r.del }, icon('trash'))));
  }
  page.append(h('h3', { class: 'page-h3', text: 'Your list' }), list,
    h('div', { class: 'adds' },
      h('button', { class: 'add-btn', type: 'button', text: '+ Coffee', onclick: openAddCoffee }),
      h('button', { class: 'add-btn', type: 'button', text: '+ Meal', onclick: openAddMeal }),
      h('button', { class: 'add-btn', type: 'button', text: '+ Nap', onclick: openAddNap }),
      h('button', { class: 'add-btn', type: 'button', text: log.woke ? 'Woke up' : '+ Woke up', onclick: openWoke })),
    ...sources(TODAY_ADVICE.sources));
}
function refresh() { render({ force: true }); if (activeTab === 'today') renderToday(); if (activeTab === 'nights') renderNights(); }

function addItem(item, label) {
  const log = getLog();
  if (dayKey(new Date(item.at)) !== log.day) { toast('That time is on another day.'); return false; }
  log.items.push(item); saveLog(cleanLog(log, now())); closeSheet(); refresh();
  toast(`${label} added`, () => { const l = getLog(); l.items = l.items.filter((i) => i.id !== item.id); saveLog(l); refresh(); });
  return true;
}
function openAddCoffee() {
  const log = getLog();
  const field = timeField('Time', hm(now()), () => {});
  let size = 'regular';
  const seg = h('div', { class: 'seg seg-3', role: 'radiogroup', 'aria-label': 'Size' });
  const hint = h('p', { class: 'seg-hint' });
  const draw = () => {
    seg.textContent = '';
    for (const k of ['small', 'regular', 'strong']) {
      seg.append(h('button', { class: 'seg-opt', type: 'button', role: 'radio', 'aria-checked': String(size === k), onclick: () => { size = k; draw(); } },
        h('span', { class: 'seg-label', text: COFFEE_SIZE[k].label })));
    }
    hint.textContent = COFFEE_SIZE[size].hint;
  };
  draw();
  openSheet('Add a coffee', field.el, h('h3', { text: 'Size' }), seg, hint,
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Add coffee',
      onclick: () => addItem({ id: String(Date.now()), type: 'coffee', at: onDay(field.get(), log.day).getTime(), size }, 'Coffee') }));
}
function openAddMeal() {
  const log = getLog();
  const field = timeField('Time', hm(now()), () => {});
  openSheet('Add a big meal', h('p', { text: 'A main meal, not a snack.' }), field.el,
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Add meal',
      onclick: () => addItem({ id: String(Date.now()), type: 'meal', at: onDay(field.get(), log.day).getTime() }, 'Meal') }));
}
function openAddNap() {
  const log = getLog();
  const field = timeField('Started at', hm(now()), () => {});
  openSheet('Add a nap', field.el, h('h3', { text: 'How long you slept' }), ...napLengths(() => {}),
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Add nap',
      onclick: () => addItem({ id: String(Date.now()), type: 'nap', at: onDay(field.get(), log.day).getTime(), min: S.napMin }, 'Nap') }));
}
function openWoke() {
  const log = getLog();
  const usual = hm(planFor(new Date(log.day + 3 * 3600e3), S).wake); // that morning's usual wake-up
  const field = timeField('Woke up at', log.woke || usual, () => {});
  openSheet('When you woke up', h('p', { text: `Your usual wake-up that morning: ${usual}.` }), field.el,
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Save', onclick: () => {
      const l = getLog(); const was = l.woke; l.woke = field.get(); saveLog(l); closeSheet(); refresh();
      toast('Saved', () => { const k = getLog(); k.woke = was; saveLog(k); refresh(); });
    } }));
}

// ---------- Nights page: last night from Apple Health, through the "Ninety Sleep" shortcut ----------
// A web app can't read Health. The shortcut copies the last 2 days of sleep and reopens Ninety;
// Paste from Health reads the clipboard (js/nights.js parses it). Only the last night is kept.
function getNight() {
  try {
    const raw = JSON.parse(localStorage.getItem(NIGHT_KEY) || 'null');
    const segs = raw && unpackNight(raw.segs);
    return segs ? { pastedAt: raw.pastedAt, segs } : null;
  } catch { return null; }
}
function saveNight(n) {
  try { if (n) localStorage.setItem(NIGHT_KEY, JSON.stringify({ pastedAt: n.pastedAt, segs: packNight(n.segs) })); else localStorage.removeItem(NIGHT_KEY); } catch { /* storage full or blocked */ }
}
/** When Get from Health was tapped, if within the last 10 minutes; else 0. */
function pendingSince() {
  try { const v = Number(localStorage.getItem(PENDING_KEY)); return v && Date.now() - v < 10 * 60e3 ? v : 0; } catch { return 0; }
}
function setPending(on) {
  try { if (on) localStorage.setItem(PENDING_KEY, String(Date.now())); else localStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
}
const openUrl = (u) => { if (window.__ninetyOpen) window.__ninetyOpen(u); else location.href = u; }; // tests catch it

function getFromHealth() {
  setPending(true);
  openUrl(`shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`);
  renderNights();
}
async function pasteFromHealth() {
  let text = null;
  try { if (navigator.clipboard && navigator.clipboard.readText) text = await navigator.clipboard.readText(); } catch { text = null; }
  if (text == null) openPasteBox(); else usePasted(text);
}
function openPasteBox() {
  const box = h('textarea', { class: 'paste-box', rows: '5', 'aria-label': 'Your sleep from the shortcut', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' });
  openSheet('Paste your sleep',
    h('p', { text: 'Ninety wasn’t allowed to read what you copied. Press and hold in the box, tap Paste, then tap Read.' }),
    box,
    h('button', { class: 'btn btn-primary btn-wide', type: 'button', text: 'Read', onclick: () => usePasted(box.value) }));
}
/** Reads what the shortcut copied and keeps the night. Returns true when a night was added. */
function usePasted(text) {
  const r = parseSleep(text);
  const segs = r.ok ? pickNight(r.samples) : null;
  if (!segs) { pasteError(r.ok ? { error: 'empty' } : r); return false; }
  saveNight({ pastedAt: now().getTime(), segs }); setPending(false);
  if (sheetOpen) closeSheet();
  if (activeTab === 'nights') renderNights(); else showTab('nights');
  toast(r.unknown.length ? 'Night added. Some records had names Ninety doesn’t know.' : 'Last night added');
  return true;
}
function pasteError(r) {
  if (r.error === 'not-ninety') { toast('That isn’t sleep from the shortcut. Tap Get from Health first.'); return; }
  if (r.error === 'empty') {
    openSheet('No sleep found',
      h('p', { text: 'Health has no night’s sleep from the last 2 days, so there’s nothing to show yet.' }),
      h('p', { text: 'To record your sleep, wear your Apple Watch to bed with Sleep tracking on. Then tap Get from Health in the morning.' }),
      sources(GUIDE.noSleep.sources));
    return;
  }
  if (r.error === 'unknown') {
    openSheet('Ninety couldn’t read the stages',
      h('p', { text: 'The shortcut copied your sleep times, but the stage names were missing or new to Ninety:' }),
      h('p', { class: 'mono-ish', text: r.unknown.slice(0, 6).map((w) => `“${w}”`).join(', ') }),
      h('p', { text: 'Ninety needs an update to read them. Note these words for that update.' }));
    return;
  }
  openSheet('Ninety couldn’t read the times',
    h('p', { text: 'The shortcut copied something, but not in the form Ninety expects. The first line was:' }),
    h('p', { class: 'mono-ish', text: r.firstLine || '(empty)' }),
    h('p', { text: 'Check the shortcut’s Format Date actions are set to ISO 8601 with the time.' }));
}

function openShortcutSetup() {
  const copy = h('button', { class: 'btn btn-primary btn-wide', type: 'button' }, icon('copy'), h('span', { text: 'Copy the shortcut code' }));
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(SHORTCUT_CODE); toast('Shortcut code copied'); } catch { toast('Couldn’t copy. Try again.'); }
  });
  const li = (...kids) => h('li', null, h('span', null, ...kids));
  const b = (t) => h('b', { text: t });
  openSheet('Set up the shortcut',
    h('p', { text: 'Once only. Apple doesn’t let web apps read Health, so a shortcut does it: Ninety Sleep reads your sleep from the last 2 days, copies it and comes back here. Nothing leaves your iPhone.' }),
    copy,
    h('ol', { class: 'howto' },
      li('Run your ', b('Paste helper'), ' shortcut.'),
      li('In Shortcuts, tap ', b('+'), ' and add any action, for example a comment.'),
      li('Press and hold that action, tap ', b('Coller en dessous'), ', then delete the action you added.'),
      li('Name the shortcut ', b(SHORTCUT_NAME), ' exactly: Get from Health opens it by that name.'),
      li('Check the first Health action looks for ', b('Sommeil'), ' over the last 2 days.'),
      li('Run it once and allow access to your sleep data.')),
    h('h3', { text: 'Each morning' }),
    h('p', { text: 'Tap Get from Health. The shortcut copies your sleep and reopens Ninety. Then tap Paste from Health.' }),
    h('p', { text: 'If your iPhone says it can’t open the link at the end, delete the shortcut’s last action (Ouvrir les URL) and come back to Ninety yourself.' }));
}

const STAGE_INFO = {
  awake: { label: 'Awake', sub: '' },
  rem: { label: 'REM', sub: 'Dream sleep' },
  core: { label: 'Core', sub: 'Light sleep' },
  deep: { label: 'Deep', sub: 'Deepest sleep' },
  asleep: { label: 'Asleep', sub: 'No stage recorded' },
};
/** Stage lanes like the Health app's chart: one row per stage, bars along the night. */
function stagesChart(segs, x) {
  const lanes = x.hasStages ? ['awake', 'rem', 'core', 'deep'] : ['awake', 'asleep'];
  const shown = segs.filter((s) => s.stage !== 'inbed');
  const t0 = shown[0].start; const t1 = shown.at(-1).end; const span = t1 - t0;
  const pct = (ms) => `${((ms - t0) / span) * 100}%`;
  // Hour lines every 2 hours (every 3 on a long night), labelled underneath.
  const every = span > 11 * 3600e3 ? 3 : 2;
  const hours = [];
  const first = new Date(t0); first.setMinutes(0, 0, 0); first.setHours(first.getHours() + 1);
  for (let d = first; +d < t1; d = new Date(+d + 3600e3)) {
    const f = (+d - t0) / span;
    if (d.getHours() % every === 0 && f > 0.06 && f < 0.94) hours.push(+d);
  }
  const chart = h('div', { class: 'hyp', role: 'img', 'aria-label': `Sleep stages from ${hm(new Date(t0))} to ${hm(new Date(t1))}. Totals are listed below.` });
  for (const k of lanes) {
    const track = h('div', { class: 'hyp-track' });
    for (const t of hours) { const line = h('span', { class: 'hyp-line' }); line.style.left = pct(t); track.append(line); }
    for (const s of shown) {
      const lane = s.stage === 'asleep' && x.hasStages ? 'core' : s.stage;
      if (lane !== k) continue;
      const bar = h('span', { class: `hyp-bar st-${s.stage}` });
      bar.style.left = pct(s.start); bar.style.width = `${((s.end - s.start) / span) * 100}%`;
      track.append(bar);
    }
    chart.append(h('div', { class: 'hyp-lane' }, h('span', { class: 'hyp-name', text: STAGE_INFO[k].label }), track));
  }
  const axis = h('div', { class: 'hyp-axis', 'aria-hidden': 'true' });
  const inner = h('div', { class: 'hyp-ticks' });
  for (const t of hours) { const tick = h('span', { class: 'hyp-tick', text: hm(new Date(t)) }); tick.style.left = pct(t); inner.append(tick); }
  axis.append(inner);
  chart.append(axis);
  return chart;
}

function renderNights() {
  const page = $('page-nights'); if (!page) return;
  page.textContent = '';
  const n = getNight(); const x = n && summarise(n.segs);
  const ready = pendingSince() > 0;
  page.append(
    h('h1', { class: 'page-title', text: 'Nights' }),
    h('p', { class: 'page-sub', text: 'Last night from your Apple Watch, read from the Health app by a shortcut.' }));

  const getBtn = (primary) => h('button', { class: `btn btn-wide${primary ? ' btn-primary' : ''}`, type: 'button', id: 'btn-get', onclick: getFromHealth }, icon('heart'), h('span', { text: 'Get from Health' }));
  const pasteBtn = (primary) => h('button', { class: `btn btn-wide${primary ? ' btn-primary' : ''}`, type: 'button', id: 'btn-paste', onclick: pasteFromHealth }, icon('paste'), h('span', { text: 'Paste from Health' }));

  if (ready) {
    page.append(h('div', { class: 'card nights-ready', role: 'status' },
      h('p', { class: 'nr-head', text: 'Back from the shortcut?' }),
      h('p', { class: 'nr-text', text: 'Your sleep is copied. Paste it here.' }),
      pasteBtn(true)));
  }

  if (!x) {
    page.append(h('div', { class: 'card nights-empty' },
      h('p', { class: 'ne-head', text: 'See how you slept' }),
      h('p', { text: 'When you fell asleep and woke up, how long you slept against your plan, and your sleep stages.' }),
      h('p', { text: 'Set up the shortcut once. Then each morning tap Get from Health, and Paste from Health when it brings you back.' })));
    page.append(h('div', { class: 'nights-actions' }, ready ? null : getBtn(true), ready ? null : pasteBtn(false)));
  } else {
    const fell = new Date(x.fellAsleep); const woke = new Date(x.wokeUp);
    const p = planFor(fell, S);
    const planMin = S.cycles * S.cycleMin;
    const card = h('div', { class: 'card nights-card' },
      h('p', { class: 'nc-kicker', text: `${dayName(fell.getHours() < 12 ? new Date(+fell - 12 * 3600e3) : fell)} night, up ${dayName(woke)}` }),
      h('p', { class: 'nc-big', text: dur(x.asleepMin) }),
      h('p', { class: 'nc-sub', text: `Asleep. Your plan: ${dur(planMin)}, ${S.cycles} cycles.` }),
      x.asleepMin < 420 ? h('p', { class: 'nc-note', text: 'Under the 7 hours adults need.' }) : null,
      h('div', { class: 'nc-rows' },
        timeRow('Fell asleep', `Lights out in your plan: ${hm(p.bed)}`, hm(fell)),
        timeRow('Woke up', `Your usual wake-up: ${hm(p.wake)}`, hm(woke)),
        timeRow('Awake in the night', '', dur(x.min.awake))));
    page.append(card);

    page.append(h('h3', { class: 'page-h3', text: x.hasStages ? 'Stages' : 'Asleep and awake' }), stagesChart(n.segs, x));
    const totals = h('ul', { class: 'rows stage-totals' });
    const order = x.hasStages ? ['awake', 'rem', 'core', 'deep', ...(x.min.asleep ? ['asleep'] : [])] : ['awake', 'asleep'];
    for (const k of order) {
      const share = k === 'awake' || !x.asleepMin ? '' : `${Math.round((x.min[k] / x.asleepMin) * 100)}%`;
      totals.append(h('li', { class: 'st-row' },
        h('span', { class: `st-swatch st-${k}`, 'aria-hidden': 'true' }),
        h('span', { class: 'st-name' }, STAGE_INFO[k].label, STAGE_INFO[k].sub ? h('small', { text: STAGE_INFO[k].sub }) : null),
        h('span', { class: 'st-share', text: share }),
        h('span', { class: 'st-min', text: dur(x.min[k]) })));
    }
    page.append(totals,
      h('button', { class: 'text-btn', type: 'button', text: 'How good are the Watch’s stages?', onclick: () => openWhy('watch') }));

    // His own numbers: shown, and used only when he taps.
    const items = [];
    if (x.beforeMin != null) {
      items.push({ key: 'latencyMin', title: 'Time to fall asleep', unit: 'min', value: toSetting(x.beforeMin, LIMITS.latencyMin),
        text: `${dur(x.beforeMin)} from your first In bed or Awake record to sleep. Your setting: ${S.latencyMin} min.` });
    }
    if (x.cycleMin != null) {
      items.push({ key: 'cycleMin', title: 'Cycle length', unit: 'min', value: toSetting(x.cycleMin, LIMITS.cycleMin),
        text: `About ${x.cycleMin} min from one REM period to the next (${x.remPeriods} periods). Your setting: ${S.cycleMin} min.` });
    }
    const list = h('ul', { class: 'advice yours' });
    for (const it of items) {
      const same = S[it.key] === it.value;
      list.append(h('li', { class: 'adv adv-tip' },
        h('span', { class: 'adv-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'adv-body' }, h('strong', { text: it.title }), h('span', { text: it.text }),
          same ? h('span', { class: 'yours-same', text: 'Same as your setting.' })
            : h('button', { class: 'use-btn', type: 'button', text: `Use ${it.value} ${it.unit}`, onclick: () => useSetting(it.key, it.value, it.title) }))));
    }
    const log = getLog();
    if (dayKey(woke) === log.day) {
      const w = hm(woke);
      list.append(h('li', { class: 'adv adv-tip' },
        h('span', { class: 'adv-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'adv-body' }, h('strong', { text: 'Today’s wake-up' }),
          h('span', { text: `You woke at ${w}. The Today page uses it for tonight’s advice.` }),
          log.woke === w ? h('span', { class: 'yours-same', text: 'On today’s list.' })
            : h('button', { class: 'use-btn', type: 'button', text: `Put ${w} on Today`, onclick: () => {
              const l = getLog(); const was = l.woke; l.woke = w; saveLog(l); refresh();
              toast('Wake-up added to Today', () => { const k = getLog(); k.woke = was; saveLog(k); refresh(); });
            } }))));
    }
    if (list.childNodes.length) page.append(h('h3', { class: 'page-h3', text: 'Your numbers' }), list);

    page.append(h('div', { class: 'nights-actions' }, getBtn(false), ready ? null : pasteBtn(false)),
      h('p', { class: 'nights-when', text: `From Health at ${hm(new Date(n.pastedAt))}, ${dayName(new Date(n.pastedAt))}.` }));
  }

  const rows = h('div', { class: 'rows nights-rows' });
  const row = (ic, label, fn) => h('button', { class: 'row', type: 'button', onclick: fn }, icon(ic), h('span', { class: 'row-label', text: label }), icon('chevron', 'i chev'));
  rows.append(row('install', 'Set up the shortcut', openShortcutSetup), row('why', 'How good are the Watch’s stages?', () => openWhy('watch')));
  if (n) {
    rows.append(row('trash', 'Forget this night', () => {
      const was = getNight(); saveNight(null); renderNights();
      toast('Night forgotten', () => { saveNight(was); renderNights(); });
    }));
  }
  page.append(h('h3', { class: 'page-h3', text: 'More' }), rows,
    h('p', { class: 'foot', text: 'Your sleep stays on this phone. Ninety keeps only the last night.' }));
}
function useSetting(key, value, title) {
  const was = S[key]; S[key] = value; S = clean(S); save(); refresh();
  toast(`${title}: ${value} min`, () => { S[key] = was; S = clean(S); save(); refresh(); });
}

// ---------- tabs ----------
const TABS = ['tonight', 'naps', 'today', 'nights'];
let activeTab = 'tonight';
function showTab(id) {
  activeTab = id;
  for (const k of TABS) {
    $(`page-${k}`).hidden = k !== id;
    $(`tab-${k}`).setAttribute('aria-selected', String(k === id));
  }
  if (id === 'naps') renderNaps();
  if (id === 'today') renderToday();
  if (id === 'nights') renderNights();
  if (id === 'tonight') render({ force: true });
  window.scrollTo(0, 0);
}

function openAlarm() {
  const g = GUIDE.alarm; const t = now();
  // Bedtimes for a weekday and a weekend morning, with tonight's cycle count.
  const pick = (weekend) => {
    for (let i = 1; i <= 7; i++) {
      const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + i, 3);
      const we = d.getDay() === 0 || d.getDay() === 6;
      if (we === weekend) return planFor(d, S);
    }
    return planFor(t, S);
  };
  const wd = pick(false); const we = pick(true);
  openSheet(g.title, paras(g.body(ctx(t))),
    h('h3', { text: `Your times, with ${S.cycles} cycles` }),
    h('div', { class: 'rows times' },
      timeRow('Weekday mornings', `Bedtime ${hm(wd.bed)}`, hm(wd.wake), true),
      timeRow('Weekend mornings', `Bedtime ${hm(we.bed)}`, hm(we.wake), true)),
    h('h3', { text: 'How' }),
    h('ol', { class: 'howto' },
      h('li', null, h('span', null, 'Open the Health app, tap ', h('b', { text: 'Browse' }), ', then ', h('b', { text: 'Sleep' }), '.')),
      h('li', null, h('span', null, 'Tap ', h('b', { text: 'Full Schedule & Options' }), '.')),
      h('li', null, h('span', null, `Edit your schedule (or set your first one) for your weekday mornings: bedtime ${hm(wd.bed)}, wake-up ${hm(wd.wake)}. Turn on the wake-up alarm.`)),
      h('li', null, h('span', null, `Add a second schedule for the weekend: bedtime ${hm(we.bed)}, wake-up ${hm(we.wake)}.`)),
      h('li', null, h('span', null, 'Under ', h('b', { text: 'Additional Details' }), `, set Wind Down to ${dur(S.dimMin)}, to match Lights and screens down, and Sleep Goal to ${dur(S.cycles * S.cycleMin)}.`))),
    h('p', { text: 'If you change your times or cycles in Ninety, update the schedule too.' }),
    sources(g.sources));
}

// ---------- settings ----------
const FIELDS = [
  ['cycleMin', 'Cycle length', 'Classic average 90 min', (v) => `${v} min`],
  ['latencyMin', 'Time to fall asleep', 'Added before the first cycle', (v) => `${v} min`],
  ['coffeeH', 'Last coffee', 'Before bed', (v) => `${v} h`],
  ['mealH', 'Last big meal', 'Before bed', (v) => dur(v * 60)],
  ['dimMin', 'Lights and screens down', 'Before bed', (v) => dur(v)],
];
function stepper(key, fmt, after) {
  const [lo, hi, step] = LIMITS[key];
  const out = h('output', { text: fmt(S[key]) });
  const set = (v) => { S[key] = Math.min(hi, Math.max(lo, Math.round(v / step) * step)); S = clean(S); out.textContent = fmt(S[key]); save(); render({ force: true }); if (after) after(); };
  return h('div', { class: 'stepper' },
    h('button', { type: 'button', 'aria-label': 'Less', onclick: () => set(S[key] - step), text: '−' }),
    out,
    h('button', { type: 'button', 'aria-label': 'More', onclick: () => set(S[key] + step), text: '+' }));
}
function timeInput(key) {
  const inp = h('input', { type: 'time', value: S[key], 'aria-label': key === 'wakeWeekday' ? 'Weekday wake-up' : 'Weekend wake-up' });
  inp.addEventListener('change', () => { if (toMinutes(inp.value) != null) { S[key] = inp.value; save(); render({ force: true }); } else inp.value = S[key]; });
  return inp;
}
let resetArmed = 0;
function openSettings() {
  const status = h('div', { class: 'status', id: 'update-status', hidden: true });
  const reset = h('button', { class: 'btn btn-wide', type: 'button', text: 'Reset to defaults' });
  reset.addEventListener('click', () => {
    if (Date.now() - resetArmed > 4000) { resetArmed = Date.now(); reset.textContent = 'Tap again to reset'; return; }
    const keep = { wakeWeekday: S.wakeWeekday, wakeWeekend: S.wakeWeekend };
    S = { ...DEFAULTS, ...keep }; save(); render({ force: true }); openSettings(); toast('Back to the defaults. Your wake-up times are kept.');
  });
  openSheet('Settings',
    h('h3', { text: 'Wake-up' }),
    h('div', { class: 'rows' },
      h('label', { class: 'set-row' }, h('span', { class: 'set-label' }, 'Weekdays', h('small', { text: 'Monday to Friday mornings' })), timeInput('wakeWeekday')),
      h('label', { class: 'set-row' }, h('span', { class: 'set-label' }, 'Weekend', h('small', { text: 'Saturday and Sunday mornings' })), timeInput('wakeWeekend'))),
    h('h3', { text: 'Your night and evening' }),
    h('div', { class: 'rows' }, FIELDS.map(([k, label, sub, fmt]) =>
      h('div', { class: 'set-row' }, h('span', { class: 'set-label' }, label, h('small', { text: sub })), stepper(k, fmt)))),
    reset,
    h('h3', { text: 'About' }),
    h('div', { class: 'rows' },
      h('div', { class: 'set-row' }, h('span', { class: 'set-label', text: `Version ${APP_VERSION}` }),
        h('button', { class: 'btn', type: 'button', onclick: checkUpdates, text: 'Check for updates' }))),
    status,
    h('p', { class: 'about', text: 'Ninety keeps its settings in this browser, on this phone. Nothing is sent anywhere, and it works offline.' }),
    h('p', { class: 'about', text: 'Typeface: Fira Sans, under the SIL Open Font License.' }));
}

// ---------- updates ----------
let updating = false;
async function checkUpdates() {
  const st = $('update-status'); if (!st) return;
  st.hidden = false; st.textContent = 'Checking…';
  let info;
  try {
    const r = await fetch('version.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('http');
    info = await r.json();
  } catch {
    st.textContent = 'You’re offline. Try again when you’re connected.'; return;
  }
  st.textContent = '';
  if (!(info.version > APP_VERSION)) { st.append(`You have the latest version (${APP_VERSION}).`); return; }
  st.append(h('strong', { text: `Version ${info.version} is available.` }), info.notes ? ' ' + info.notes : '',
    h('button', { class: 'btn btn-primary', type: 'button', onclick: applyUpdate, text: 'Update' }));
}
async function applyUpdate() {
  const st = $('update-status'); st.textContent = 'Updating…';
  updating = true;
  const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
  if (!reg) { location.reload(); return; }
  try { await reg.update(); } catch { st.textContent = 'You’re offline. Try again when you’re connected.'; updating = false; return; }
  const sw = reg.waiting || reg.installing;
  if (!sw) { location.reload(); return; }
  const go = () => sw.postMessage('skipWaiting');
  if (sw.state === 'installed') go();
  else sw.addEventListener('statechange', () => { if (sw.state === 'installed') go(); });
  setTimeout(() => location.reload(), 8000);
}
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

// ---------- add to Home Screen ----------
let installPrompt = null; let installed = false;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function updateInstall() { const b = $('btn-install'); if (b) b.hidden = isStandalone() || installed; }
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; updateInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; installed = true; updateInstall(); });
async function onInstall() {
  if (installPrompt) {
    installPrompt.prompt();
    try { const c = await installPrompt.userChoice; if (c.outcome === 'accepted') { installed = true; updateInstall(); } } catch { /* ignore */ }
    installPrompt = null; return;
  }
  openSheet('Add to Home Screen', installSteps());
}
const glyph = (name) => h('span', { class: 'glyph' }, icon(name));
function installSteps() {
  const ua = navigator.userAgent;
  if (root.classList.contains('is-ios')) {
    const copy = h('button', { class: 'btn btn-wide', type: 'button' }, icon('copy'), h('span', { text: 'Copy link' }));
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(location.href.split(/[?#]/)[0]); toast('Link copied'); } catch { toast('Couldn’t copy. Press and hold the address bar instead.'); }
    });
    return [
      h('ol', { class: 'howto' },
        h('li', null, h('span', null, 'Tap the ', glyph('dots'), ' button next to the address bar.')),
        h('li', null, h('span', null, 'Tap ', h('b', { text: 'Share' }), ' ', glyph('share-ios'), '.')),
        h('li', null, h('span', null, 'Scroll down and tap ', h('b', { text: 'Add to Home Screen' }), ' ', glyph('plus-square'), '.')),
        h('li', null, h('span', null, 'Leave ', h('b', { text: 'Open as Web App' }), ' on, then tap ', h('b', { text: 'Add' }), '.'))),
      h('p', { text: 'Then open Ninety from its icon. The icon and a Safari tab keep separate settings.' }),
      h('p', { text: 'Don’t see Share? Open this page in Safari.' }),
      copy,
    ];
  }
  if (/SamsungBrowser/.test(ua)) {
    return h('ol', { class: 'howto' },
      h('li', null, h('span', null, 'Tap the menu ', glyph('menu'), ' at the bottom.')),
      h('li', null, h('span', null, 'Tap ', h('b', { text: 'Add page to' }), '.')),
      h('li', null, h('span', null, 'Tap ', h('b', { text: 'Home screen' }), ', then ', h('b', { text: 'Add' }), '.')));
  }
  if (/Android/.test(ua)) {
    return h('ol', { class: 'howto' },
      h('li', null, h('span', null, 'Tap ', glyph('kebab'), ' at the top right.')),
      h('li', null, h('span', null, 'Tap ', h('b', { text: 'Add to home screen' }), ' or ', h('b', { text: 'Install app' }), '.')),
      h('li', null, h('span', null, 'Tap ', h('b', { text: 'Install' }), '.')));
  }
  return h('ol', { class: 'howto' },
    h('li', null, h('span', null, 'In Chrome or Edge, click the install icon at the right of the address bar.')),
    h('li', null, h('span', null, 'In Safari on a Mac, choose ', h('b', { text: 'File' }), ', then ', h('b', { text: 'Add to Dock' }), '.')));
}

// ---------- toast ----------
let toastTimer = 0; let toastUndo = null;
function toast(text, undo = null) {
  const t = $('toast'); $('toast-text').textContent = text; t.hidden = false;
  toastUndo = undo; $('toast-btn').hidden = !undo;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; toastUndo = null; }, undo ? 5000 : 2600);
}
$('toast-btn').addEventListener('click', () => { const u = toastUndo; toastUndo = null; $('toast').hidden = true; if (u) u(); });

// ---------- first launch ----------
function showWelcome() {
  const wel = $('welcome'); wel.hidden = false;
  $('w-weekday').value = S.wakeWeekday; $('w-weekend').value = S.wakeWeekend;
  $('w-start').onclick = () => {
    const a = $('w-weekday').value; const b = $('w-weekend').value;
    if (toMinutes(a) == null || toMinutes(b) == null) { $('w-error').hidden = false; return; }
    S.wakeWeekday = a; S.wakeWeekend = b; setupDone = true; save();
    wel.hidden = true;
    render({ animate: true, force: true });
  };
  for (const id of ['w-weekday', 'w-weekend']) $(id).addEventListener('input', () => { $('w-error').hidden = true; });
}

// ---------- start ----------
$('btn-settings').addEventListener('click', openSettings);
// Top choice.
$('mode-wake').addEventListener('click', () => {
  if (O) { setTonight(null); render({ animate: true, force: true }); }
});
$('mode-bed').addEventListener('click', () => {
  const t = now(); const o = tonight(t);
  if (o && o.mode === 'bed') return;
  setTonight({ mode: 'bed', time: defaultBedTime(t, S), setAt: t.getTime() });
  render({ animate: true, force: true });
});
$('btn-usual').addEventListener('click', () => { setTonight(null); render({ animate: true, force: true }); });
$('btn-now').addEventListener('click', () => { // going to bed now
  const t = now();
  setTonight({ mode: 'bed', time: hm(t), setAt: t.getTime() });
  render({ animate: true, force: true });
});
for (const k of TABS) $(`tab-${k}`).addEventListener('click', () => showTab(k));
$('today-hint').addEventListener('click', () => showTab('today'));
$('pick').addEventListener('change', () => {
  const v = $('pick').value; const t = now();
  if (toMinutes(v) == null) { render({ force: true }); return; }
  const bedMode = $('mode-bed').getAttribute('aria-checked') === 'true';
  if (!bedMode && v === hm(planFor(t, S).wake)) setTonight(null); // same as usual: nothing to keep
  else setTonight({ mode: bedMode ? 'bed' : 'wake', time: v, setAt: t.getTime() });
  render({ animate: true, force: true });
});
$('pick').addEventListener('blur', () => render({ force: true }));
$('pick').addEventListener('input', () => { const v = $('pick').value; if (toMinutes(v) != null) $('pick-show').textContent = v; });
// Open the phone's own picker on tap where the browser allows it (iPhone opens it on tap anyway).
$('pick').addEventListener('click', () => { try { $('pick').showPicker(); } catch { /* not supported: native tap behaviour */ } });
load();
loadTonight();
renderGuide();
if (!setupDone) showWelcome();
render({ animate: setupDone, force: true });
// Keep the times live: check every 15 s, redraw when the minute changes.
setInterval(() => { if (!document.hidden) { render(); if (activeTab === 'today') renderToday(); } }, 60000);
setInterval(() => { if (!document.hidden) render(); }, 15000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render({ force: true });
  if (pendingSince()) { if (activeTab === 'nights') renderNights(); else showTab('nights'); } // back from the shortcut
});
if (pendingSince()) showTab('nights'); // the shortcut reopened Ninety from scratch

window.NINETY = { version: APP_VERSION, settings: () => ({ ...S }), tonight: () => O, log: () => getLog(), night: () => getNight(), render, showTab, usePasted }; // for tests
