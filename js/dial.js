// Ninety: the ring. A 12-hour clock face with tonight drawn on it as one arc per sleep cycle,
// from bedtime to wake-up, like the app icon. A dotted bit before the first arc is the time
// to fall asleep. Bedtime and wake-up are written at the two ends; the centre shows the answer
// (the bedtime when a wake-up is picked, the wake-up when a bedtime is picked).
// Built as an SVG string; colours come from CSS classes (no inline styles: the page's
// content security policy blocks them).

import { hm, dur } from './plan.js';

const C = 160;          // centre of the clock (view box runs from -24 to 344)
const R = 112;          // radius of the cycle arcs
const STROKE = 14;      // arc thickness (round ends)
const GAP_DEG = 3.5;    // visible gap between two arcs
const R_TICK_IN = 133;
const R_TICK_OUT = 139;
const R_LABEL = 153;

const f = (n) => Math.round(n * 10) / 10;
const pt = (r, a) => [f(C + r * Math.sin(a)), f(C - r * Math.cos(a))];

/** Clock angle (radians, 0 at 12 o'clock) of a time on a 12-hour face. */
export function clockAngle(d) {
  const m = (d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60) % 720;
  return (m / 720) * Math.PI * 2;
}

/** The night as pieces, in minutes from bedtime: falling asleep, then one piece per cycle. */
export function nightPieces(plan, s) {
  const out = [{ kind: 'latency', m0: 0, m1: s.latencyMin }];
  for (let i = 0; i < plan.cycles; i++) {
    const m0 = s.latencyMin + i * s.cycleMin;
    out.push({ kind: 'cycle', n: i + 1, m0, m1: m0 + s.cycleMin });
  }
  return out;
}

function arcPath(r, a0, a1) {
  const [x0, y0] = pt(r, a0); const [x1, y1] = pt(r, a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

/** A time written just outside the ring at angle `a`, placed so it reads clear of the ring. */
function edgeLabel(text, a, cls) {
  const [x, y] = pt(R_LABEL, a);
  const sx = Math.sin(a); const cy = Math.cos(a);
  const anchor = sx > 0.35 ? 'start' : sx < -0.35 ? 'end' : 'middle';
  const dy = cy > 0.35 ? 0 : cy < -0.35 ? 10 : 5; // top: sits above; bottom: hangs below
  return `<text class="${cls}" x="${x}" y="${f(y + dy)}" text-anchor="${anchor}">${text}</text>`;
}

/** The full SVG for the ring. `mode` is 'bed' when a bedtime was picked at the top. */
export function dialSVG(plan, s, now, { animate = false, mode = 'wake' } = {}) {
  const a0 = clockAngle(plan.bed);
  const per = (Math.PI * 2) / 720; // radians per minute
  const ang = (m) => a0 + m * per;
  const pieces = nightPieces(plan, s);
  // Round ends stick out by half the thickness; leave the visible gap on top of that.
  const trim = (STROKE / 2) / R + ((GAP_DEG / 2) * Math.PI) / 180;

  let ticks = '';
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    const major = h % 3 === 0;
    const [x1, y1] = pt(R_TICK_IN, a); const [x2, y2] = pt(major ? R_TICK_OUT + 2 : R_TICK_OUT, a);
    ticks += `<line class="d-tick${major ? ' d-tick-major' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  const track = `<circle class="d-track" cx="${C}" cy="${C}" r="${R}"/>`;

  const lat = pieces[0];
  const latency = `<path class="d-latency" d="${arcPath(R, ang(lat.m0), ang(lat.m1) - (STROKE / 2) / R)}"/>`;

  let arcs = '';
  for (const p of pieces.slice(1)) {
    arcs += `<path class="d-arc d-arc-${p.n}" d="${arcPath(R, ang(p.m0) + trim, ang(p.m1) - trim)}"/>`;
  }

  const end = pieces[pieces.length - 1].m1;
  const [bx, by] = pt(R, a0);
  const [nx, ny] = pt((R_TICK_IN + R_TICK_OUT) / 2, clockAngle(now));
  const labels = edgeLabel(`bed ${hm(plan.bed)}`, a0, 'd-end') + edgeLabel(`up ${hm(plan.wake)}`, ang(end), 'd-end');

  const bedMode = mode === 'bed';
  const head = bedMode ? 'Wake up' : 'Lights out';
  const big = bedMode ? hm(plan.wake) : hm(plan.bed);
  const sub = `${plan.cycles} cycles, ${dur(plan.sleepMin)} of sleep`;
  const label = `${plan.cycles} cycles: lights out at ${hm(plan.bed)}, ${dur(plan.sleepMin)} of sleep, up at ${hm(plan.wake)}.`;
  return `<svg class="dial-svg${animate ? ' is-drawing' : ''}" viewBox="-24 -24 368 368" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">
<g aria-hidden="true">${track}${ticks}${latency}${arcs}
<circle class="d-bed" cx="${bx}" cy="${by}" r="3"/>
<circle class="d-now" cx="${nx}" cy="${ny}" r="3.5"/>
${labels}
<text class="d-small" x="${C}" y="128" text-anchor="middle">${head}</text>
<text class="d-big" x="${C}" y="178" text-anchor="middle">${big}</text>
<text class="d-small" x="${C}" y="204" text-anchor="middle">${sub}</text>
</g></svg>`;
}
