// Ninety: the ring. A 12-hour clock face with tonight drawn on it as a stepped sleep chart
// (a "hypnogram" wrapped around the dial): awake at the rim, dream sleep just inside,
// light sleep deeper in, deep sleep deepest. The shape is a typical night, not a measurement.
// Built as an SVG string; colours come from CSS classes (no inline styles: the page's
// content security policy blocks them).

import { hm, dur } from './plan.js';

const C = 160;            // centre of the 320 × 320 view box
const R_WAKE = 124;       // awake / falling asleep
const R_REM = 115;        // dream sleep
const R_LIGHT = 101;      // light sleep
const R_DEEP = 86;        // deep sleep
const R_TICK_IN = 145;
const R_TICK_OUT = 152;
const R_LABEL = 135;

// Share of each cycle spent in deep and dream sleep, by cycle number: deep sleep
// comes early in the night, dream sleep grows toward morning.
const DEEP = [0.3, 0.22, 0.12, 0.05, 0, 0];
const REM = [0.1, 0.15, 0.2, 0.24, 0.28, 0.3];

const f = (n) => Math.round(n * 10) / 10;
const pt = (r, a) => [f(C + r * Math.sin(a)), f(C - r * Math.cos(a))];

/** Clock angle (radians, 0 at 12 o'clock) of a time on a 12-hour face. */
export function clockAngle(d) {
  const m = (d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60) % 720;
  return (m / 720) * Math.PI * 2;
}

/** The night as steps: [{ r, m0, m1, kind }], minutes counted from bedtime. */
export function nightSteps(plan, s) {
  const out = [{ r: R_WAKE, m0: 0, m1: s.latencyMin, kind: 'latency' }];
  let t = s.latencyMin;
  for (let i = 0; i < plan.cycles; i++) {
    const L = s.cycleMin;
    const deep = DEEP[i] ?? 0; const rem = REM[i] ?? 0.3;
    const parts = deep > 0
      ? [['light', 0.2], ['deep', deep], ['light', 1 - 0.2 - deep - rem], ['rem', rem]]
      : [['light', 1 - rem], ['rem', rem]];
    for (const [kind, share] of parts) {
      const r = kind === 'deep' ? R_DEEP : kind === 'light' ? R_LIGHT : R_REM;
      out.push({ r, m0: t, m1: t + share * L, kind, cycle: i });
      t += share * L;
    }
  }
  return out;
}

function arc(r, a0, a1) {
  const [x, y] = pt(r, a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `A${r} ${r} 0 ${large} 1 ${x} ${y}`;
}

/** The full SVG for the ring. */
export function dialSVG(plan, s, now, { animate = false } = {}) {
  const a0 = clockAngle(plan.bed);
  const per = (Math.PI * 2) / 720; // radians per minute
  const ang = (m) => a0 + m * per;
  const steps = nightSteps(plan, s);

  // Hour ticks and labels.
  let ticks = '';
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    const [x1, y1] = pt(R_TICK_IN, a); const [x2, y2] = pt(h % 3 ? R_TICK_OUT - 3 : R_TICK_OUT, a);
    ticks += `<line class="d-tick${h % 3 ? '' : ' d-tick-major'}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
    if (h % 3 === 0) {
      const [lx, ly] = pt(R_LABEL, a);
      ticks += `<text class="d-hour" x="${lx}" y="${f(ly + 4)}" text-anchor="middle">${h === 0 ? 12 : h}</text>`;
    }
  }

  // Grid rings for each level, like chart paper.
  const rings = [R_WAKE, R_REM, R_LIGHT, R_DEEP]
    .map((r) => `<circle class="d-grid" cx="${C}" cy="${C}" r="${r}"/>`).join('');

  // Falling asleep: dotted, at the awake level.
  const lat = steps[0];
  const [lx0, ly0] = pt(R_WAKE, ang(lat.m0));
  const latency = `<path class="d-latency" d="M${lx0} ${ly0} ${arc(R_WAKE, ang(lat.m0), ang(lat.m1))}"/>`;

  // The stepped line: radial drop to each level, then along it.
  let [px, py] = pt(R_WAKE, ang(lat.m1));
  let d = `M${px} ${py}`;
  let rem = '';
  for (const st of steps.slice(1)) {
    const [sx, sy] = pt(st.r, ang(st.m0));
    d += ` L${sx} ${sy} ${arc(st.r, ang(st.m0), ang(st.m1))}`;
    if (st.kind === 'rem') rem += `<path class="d-rem" d="M${sx} ${sy} ${arc(st.r, ang(st.m0), ang(st.m1))}"/>`;
  }
  const end = steps[steps.length - 1].m1;
  const [ex, ey] = pt(R_WAKE, ang(end));
  d += ` L${ex} ${ey}`;

  // Where one cycle ends and the next begins.
  let marks = '';
  for (let i = 1; i < plan.cycles; i++) {
    const a = ang(s.latencyMin + i * s.cycleMin);
    const [x1, y1] = pt(R_WAKE - 4, a); const [x2, y2] = pt(R_WAKE + 6, a);
    marks += `<line class="d-cycle" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }

  const [bx, by] = pt(R_WAKE, a0);
  const [wx, wy] = pt(R_WAKE, ang(end));
  const [nx, ny] = pt((R_TICK_IN + R_TICK_OUT) / 2, clockAngle(now));

  const label = `Tonight: lights out at ${hm(plan.bed)}, ${plan.cycles} cycles, ${dur(plan.sleepMin)} of sleep, up at ${hm(plan.wake)}.`;
  return `<svg class="dial-svg${animate ? ' is-drawing' : ''}" viewBox="0 0 320 320" role="img" aria-label="${label}" xmlns="http://www.w3.org/2000/svg">
<g aria-hidden="true">${rings}${ticks}${latency}
<path class="d-line" pathLength="1" d="${d}"/>${rem}${marks}
<circle class="d-bed" cx="${bx}" cy="${by}" r="4.5"/>
<circle class="d-wake" cx="${wx}" cy="${wy}" r="5.5"/>
<circle class="d-now" cx="${nx}" cy="${ny}" r="3.5"/>
<text class="d-small" x="${C}" y="126" text-anchor="middle">Lights out</text>
<text class="d-big" x="${C}" y="176" text-anchor="middle">${hm(plan.bed)}</text>
<text class="d-small" x="${C}" y="202" text-anchor="middle">up at ${hm(plan.wake)}</text>
</g></svg>`;
}
