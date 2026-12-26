/*
 * Builds the sample matches: simulates rallies, writes the tags a coach would
 * have entered to sample/sample-data.js, and renders matching animated "film".
 *
 *   npm install @napi-rs/canvas    (anywhere; point NODE_PATH at its node_modules)
 *   node tools/make-sample.cjs     (needs ffmpeg with libvpx-vp9)
 *   node tools/make-sample.cjs --data-only
 *   node tools/make-sample.cjs --side-only   (only the second camera's film)
 *   node tools/make-sample.cjs --main-only   (only the first match's main film; with --side-only at the same time, both take half as long)
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
require('../js/core/const.js'); require('../js/core/geometry.js'); require('../js/core/rally.js'); require('../js/core/lens.js');
const { geo, rally } = globalThis.VB;
const OUT = path.join(__dirname, '../sample');

const FPS = 25;
let seed = Number(process.env.SAMPLE_SEED) || 155;
// A second row of random numbers for run-ups, so that they change nothing else in the matches.
let runSeed = 77;
const runRnd = () => { runSeed = (runSeed * 16807) % 2147483647; return runSeed / 2147483647; };
const drift = (q) => (runRnd() + runRnd() + runRnd() - 1.5) * 0.17 + (q <= 1 ? 0.13 : 0);
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// And a third for what the middles, the block and the bench do in the first match.
let benchSeed = 4242;
const benchRnd = () => { benchSeed = (benchSeed * 48271) % 2147483647; return benchSeed / 2147483647; };
const about = (v, sd) => v + (benchRnd() + benchRnd() + benchRnd() - 1.5) * 2 * sd;
const pickOf = (weights) => { const e = Object.entries(weights); let r = benchRnd() * e.reduce((s, [, w]) => s + w, 0); for (const [k, w] of e) if ((r -= w) <= 0) return k; return e[e.length - 1][0]; };
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const near = (v, sd) => v + gauss() * sd;
// No two sets take exactly as long. This has its own random numbers, so the film and everything else stay as they are.
let beat = 71;
const wobble = (sd) => { let g = 0; for (let i = 0; i < 6; i++) { beat = (Math.imul(beat, 1664525) + 1013904223) >>> 0; g += beat / 4294967296; } return Math.max(-2, Math.min(2, (g - 3) * 1.41)) * sd; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Where each server stands, meters from their own left, and how far they step the way they mean to serve. Two of them give it away.
// This and the balls off the block have their own random numbers too, and change no timing, so older notes on this film still fit.
let spotSeed = 977;
const spotRnd = () => { spotSeed = (spotSeed * 48271) % 2147483647; return spotSeed / 2147483647; };
const spread = (sd) => (spotRnd() + spotRnd() + spotRnd() - 1.5) * 2 * sd;
const HOMES = { 4: 7.4, 11: 6.1, 9: 7.7, 14: 2.6, 2: 4.6, 21: 7.6, 3: 7.8, 7: 7.1, 6: 5.2, 12: 7.5, 10: 1.9, 15: 6.8, 5: 7.6 };
const LEANS = { 11: 0.42, 6: 0.5 };
const standFor = (num, landX) => Math.round(clamp((HOMES[num] || 7.6) + (LEANS[num] || 0) * (landX - 4.4) + spread(LEANS[num] ? 0.28 : 0.4), 0.4, 8.6) * 100) / 100;
function choose(weights) {
  const e = Object.entries(weights).filter(([, w]) => w > 0);
  let r = rnd() * e.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of e) if ((r -= w) <= 0) return k;
  return e[e.length - 1][0];
}

/* ---------- teams ---------- */
const P = (num, name, pos) => ({ num, name, pos });
const TEAMS = {
  ridgeline: { id: 'sample-ridgeline', name: 'Ridgeline', color: '#2457a8', trim: '#101c33', libero: '#e9edf2', skill: 1.02,
    six: { S: P('4', 'L. Hart', 'S'), OH1: P('11', 'D. Kim', 'OH'), MB1: P('9', 'R. Castell', 'MB'), OPP: P('14', 'B. Novak', 'OPP'), OH2: P('2', 'P. Ames', 'OH'), MB2: P('21', 'C. Dorsey', 'MB'), L: P('8', 'V. Shaw', 'DS') }, sub: { for: 'MB1', p: P('17', 'J. Reed', 'DS'), from: 12 } },
  copper: { id: 'sample-copper', name: 'Copper Valley', color: '#8f2435', trim: '#d9b36a', libero: '#f0d9a8', skill: 1.0,
    six: { S: P('3', 'K. Boone', 'S'), OH1: P('7', 'M. Reyes', 'OH'), MB1: P('12', 'T. Lang', 'MB'), OPP: P('10', 'J. Okafor', 'OPP'), OH2: P('15', 'S. Whitt', 'OH'), MB2: P('5', 'A. Pruitt', 'MB'), L: P('1', 'F. Nolan', 'DS') }, sub: { for: 'MB2', p: P('6', 'H. Doyle', 'DS'), from: 0 } },
  foothill: { id: 'sample-foothill', name: 'Foothill', color: '#23694b', trim: '#e0c25a', libero: '#f3efe2', skill: 0.95,
    six: { S: P('6', 'E. Varga', 'S'), OH1: P('13', 'N. Soto', 'OH'), MB1: P('17', 'G. Bell', 'MB'), OPP: P('22', 'H. Moss', 'OPP'), OH2: P('18', 'W. Tran', 'OH'), MB2: P('16', 'I. Crane', 'MB'), L: P('20', 'Q. Diaz', 'DS') } },
};
const ORDER = ['S', 'OH1', 'MB1', 'OPP', 'OH2', 'MB2'];
const zoneOf = (role, rot) => ((rot - 1 + ORDER.indexOf(role)) % 6) + 1;
const isFront = (role, rot) => [2, 3, 4].includes(zoneOf(role, rot));

/* ---------- choices, with habits worth finding ---------- */
function chooseSet(key, rot, q, stage) {
  const oh = isFront('OH1', rot) ? 'OH1' : 'OH2';
  const ohB = oh === 'OH1' ? 'OH2' : 'OH1';
  const mb = isFront('MB1', rot) ? 'MB1' : 'MB2';
  const setterFront = isFront('S', rot);
  const w = {};
  const add = (role, type, v) => { w[role + '|' + type] = v; };
  if (q === 0) { add(oh, 'Other', 3); add(ohB, 'Other', 2); add(oh, '4', 3); return choose(w); }
  add(oh, q === 3 ? 'Go' : '4', { 3: 3.2, 2: 4.6, 1: 7.5 }[q]);
  add(oh, q === 3 ? '4' : 'Go', { 3: 0.7, 2: 1.4, 1: 0 }[q]);
  if (q >= 2) {
    const m = q === 3 ? 4 : 1.3;
    if (setterFront) { add(mb, 'Slide', m * 0.75); add(mb, '31', m * 0.25); }
    else { add(mb, '1', m * 0.6); add(mb, '31', m * 0.4); }
    add(ohB, 'Pipe', 0.9);
  }
  if (setterFront) { add('OPP', 'D', q === 1 ? 1.4 : 1.3); if (q === 3) add('S', 'Dump', 0.45); }
  else add('OPP', '5', q === 1 ? 1.6 : 1.9);
  if (key === 'copper') {
    // Late in sets everything runs through #7. On a 3 pass they love the middle.
    for (const k of Object.keys(w)) {
      if (k.startsWith('OH1') && stage === 'late') w[k] *= 3.2;
      if (k.startsWith('MB') && q === 3) w[k] *= 1.35;
    }
  }
  return choose(w);
}

function chooseShot(key, role, type, q, stage) {
  let w = { line: 24, cross: 50, tip: 11, roll: 8, tool: 7 };
  if (role.startsWith('MB')) w = { line: 34, cross: 48, tip: 15, roll: 2, tool: 3 };
  if (type === 'Dump') w = { tip: 80, cross: 10, line: 10 };
  if (type === 'Other') w = { roll: 40, cross: 35, line: 15, tip: 10 };
  if (key === 'copper') {
    if (role === 'OH1') {
      if (type === 'Go') w = { line: 58, cross: 26, tip: 5, roll: 3, tool: 8 };
      else if (type === '4') w = { line: 9, cross: 68, tip: 9, roll: 4, tool: 10 };
      if (q <= 1 && type !== 'Other') w = { line: 6, cross: 40, tip: 34, roll: 18, tool: 2 };
    }
    if (type === 'Slide') w = { line: 74, cross: 12, tip: 12, roll: 1, tool: 3 };
    if (role === 'OH2') w = { line: 12, cross: 44, tip: 14, roll: 26, tool: 4 };
    if (role === 'OPP') w = { line: 20, cross: 62, tip: 10, roll: 4, tool: 6 };
  }
  if (key === 'ridgeline' && role === 'OPP') w = { line: 52, cross: 28, tip: 8, roll: 4, tool: 8 };
  return choose(w);
}

const soft = (shot) => shot === 'tip' || shot === 'roll';
function chooseResult(key, role, type, shot, q, stage) {
  if (shot === 'tool') return 'kill';
  let k = { 3: 0.44, 2: 0.36, 1: 0.24, 0: 0.12 }[q];
  if (type === '1' || type === '31' || type === 'Slide') k += 0.08;
  if (shot === 'tip') k -= 0.06;
  if (shot === 'roll') k -= 0.12;
  let e = shot === 'tip' || shot === 'roll' ? 0.05 : 0.11;
  let b = shot === 'tip' || shot === 'roll' ? 0.02 : 0.08;
  if (key === 'copper' && role === 'OH1') k += 0.05;
  if (key === 'copper' && role === 'OH2' && stage === 'late') { e += 0.1; k -= 0.08; }
  k = clamp(k * TEAMS[key].skill, 0.05, 0.8);
  return choose({ kill: k, error: e, blocked: b, dug: 1 - k - e - b });
}

/* ---------- where things happen, in the attack frame ---------- */
const RUNS = {
  4: [[-0.7, -4.3], [0.2, -2.5], [1.1, -0.8]], Go: [[-0.4, -3.9], [0.2, -2.3], [0.7, -0.7]],
  1: [[4.3, -3.9], [4.8, -2.2], [5.2, -0.7]], 31: [[4.0, -4.0], [3.5, -2.2], [3.1, -0.7]],
  Slide: [[4.1, -3.3], [5.6, -2.2], [7.1, -1.4], [8.3, -0.8]], Pipe: [[4.4, -7.6], [4.6, -5], [4.7, -2.5]],
  D: [[8.3, -7.5], [8, -5], [7.7, -2.5]], 5: [[9.6, -4.3], [9.0, -2.5], [8.1, -0.8]],
};
// The setter's call for the middle, as a stats file writes it, and where that route goes.
const CALL = { 1: 'K1', 31: 'K7', Slide: 'KS' };
const FAKES = { K1: RUNS[1], K7: RUNS[31], KS: RUNS.Slide, KB: [[4.2, -3.4], [5.4, -2.2], [6.6, -1.3], [7.1, -0.8]], K2: [[5.2, -3.9], [5.9, -2.2], [6.3, -0.7]], KM: [[4.2, -3.8], [4.5, -2.4], [4.5, -0.8]] };
const callFor = (setterFront, q) => (q >= 2 ? pickOf(setterFront ? { KS: 5, KB: 3, K7: 2, none: q === 3 ? 0.4 : 2 } : { K1: 6, K7: 3, K2: 1, none: q === 3 ? 0.4 : 2 }) : q === 1 ? pickOf({ KM: 1, none: 6 }) : 'none');
// How often a route holds the middle blocker, so that a pin hitter sees one blocker or a gap.
const BEATS = 1.0; // seconds: a set to the pin this quick beats the block more often, in the first match
const HOLDS = { K1: 0.5, K7: 0.42, K2: 0.35, KB: 0.3, KS: 0.25, KM: 0.15, none: 0.08 };
/*
 * When a blocker is at the top of the jump, in seconds after the hitter's contact. Ridgeline's middles are late on quicks and
 * early on high balls, and the right side goes early. A block that stuffs the ball was on time.
 */
function blockLag(key, role, type, result) {
  const quick = type === '1' || type === '31' || type === 'Slide';
  let lag = 0.03;
  if (key === 'ridgeline') lag += role.startsWith('MB') ? (quick ? 0.13 : type === '4' || type === '5' ? -0.07 : 0.05) : role === 'OPP' ? -0.12 : 0;
  lag = about(lag, 0.045);
  return result === 'blocked' ? 0.02 + (lag - 0.02) * 0.25 : lag;
}
// Seconds a serve takes to the passer, by server, and who serves topspin. Only the moment of the serve moves, never the pass.
const SERVE = { 14: 0.88, 11: 1.0, 7: 0.98, 10: 0.92, 4: 1.12, 3: 1.14, 17: 1.04, 6: 1.02 };
const TOPSPIN = ['14', '10'];
const HABIT = { 'copper|OH1': [-0.45, -0.2], 'copper|OH2': [0.7, 0.3], 'ridgeline|OH1': [0.2, -0.4], 'ridgeline|OPP': [0.3, 0] };
function runFor(key, role, type, at) {
  if (type === 'Dump') return [[at[0] + 0.5, at[1] - 0.6], [at[0], Math.max(at[1], -0.9)]];
  if (type === 'Other') { const c = [clamp(near(at[0], 0.8), 0.6, 8.4), clamp(near(-3.4, 0.6), -5, -1.6)]; return [[c[0] + near(0, 0.6), c[1] - 2.2], c]; }
  const [hx, hy] = HABIT[key + '|' + role] || [0, 0];
  const [dx, dy, ex] = [near(hx, 0.3), near(hy, 0.35), near(0, 0.25)];
  const base = RUNS[type];
  return base.map(([x, y], i) => { const f = 1 - i / (base.length - 1); return [x + dx * f + ex * (1 - f), Math.min(-0.35, y + dy * f + (1 - f) * gauss() * 0.12)]; });
}
function landFor(c, shot, result) {
  const [x] = c;
  if (result === 'blocked') return [clamp(near(x, 0.6), -0.5, 9.5), -clamp(near(1.3, 0.5), 0.4, 2.8)];
  if (result === 'error' && rnd() < 0.4) return [near(x, 0.3), -clamp(near(0.5, 0.15), 0.2, 0.9)];
  const right = x > 6 || (x > 4 && rnd() < 0.5);
  const lineX = x < 3 ? near(0.9, 0.45) : x > 6 ? near(8.1, 0.45) : right ? near(7.6, 0.6) : near(1.4, 0.6);
  const crossX = x < 3 ? near(7.2, 0.95) : x > 6 ? near(1.8, 0.95) : right ? near(1.8, 0.7) : near(7.3, 0.7);
  let p;
  if (shot === 'line') p = [lineX, near(7.1, 0.9)];
  else if (shot === 'cross') p = [crossX, near(5.9, 1.4)];
  else if (shot === 'tip') p = [clamp(near(x < 3 ? x + 0.9 : x > 6 ? x - 0.9 : x, 0.9), 0.4, 8.6), near(2.1, 0.5)];
  else if (shot === 'roll') p = [near(4.6, 1.3), near(4.3, 0.8)];
  else return x < 5 ? [near(-1, 0.25), clamp(near(2.5, 1.2), 0.5, 7)] : [near(10, 0.25), clamp(near(2.5, 1.2), 0.5, 7)];
  if (result === 'error') return rnd() < 0.5 ? [p[0], near(9.7, 0.25)] : [p[0] < 4.5 ? near(-0.6, 0.2) : near(9.6, 0.2), p[1]];
  return [clamp(p[0], 0.15, 8.85), clamp(p[1], 0.8, 8.85)];
}

/* ---------- rally simulation: writes tags and movement keyframes ---------- */
function simulate(cfg) {
  const tracks = {}; // team key + role -> [{t, x, y}]
  const jumps = [];
  const ball = []; // {t0, t1, p0, p1, h}
  const bug = []; // {t, a, b, set, serve}
  const attacks = [];
  const rallies = []; // every touch, in the shape js/core/importer.js reads from a .dvw
  const wins = { A: 0, B: 0 };
  const subbed = { A: false, B: false };
  let ctx = rally.freshCtx(cfg.camera);
  let t = 1;
  const keyOf = { A: cfg.A, B: cfg.B };
  const farSide = (team) => ['far', 'left'].includes(rally.sideOf(ctx, team));
  // Near team (or the right-hand team on side film) has y < 0 in the world.
  const world = (team, [x, y]) => (farSide(team) ? [9 - x, -y] : [x, y]);
  const rotOf = (team) => (team === 'A' ? ctx.rotA : ctx.rotB);
  const k = (team, role) => team + '|' + role;
  const last = (id) => { const a = tracks[id]; return a[a.length - 1]; };
  function to(team, role, p, t1, dur) {
    const id = k(team, role);
    const w = world(team, p);
    if (!tracks[id]) { tracks[id] = [{ t: 0, x: w[0], y: w[1] }]; return; }
    const prev = last(id);
    const t0 = Math.max(prev.t, t1 - dur);
    if (t1 <= prev.t + 0.02) return;
    if (t0 > prev.t) tracks[id].push({ t: t0, x: prev.x, y: prev.y });
    tracks[id].push({ t: t1, x: w[0], y: w[1] });
  }
  // The libero plays for a middle in the back row, but not while that middle's spot serves.
  let servedBy = null;
  const forMiddle = (team, r) => r.startsWith('MB') && !isFront(r, rotOf(team)) && !(cfg.rich && servedBy === team && zoneOf(r, rotOf(team)) === 1);
  const onCourt = (team) => ORDER.map((r) => (forMiddle(team, r) ? 'L' : r));
  const numOf = (team, role) => { const x = TEAMS[keyOf[team]]; return subbed[team] && x.sub.for === role ? x.sub.p.num : x.six[role].num; };
  const hidden = []; // who is off court, by time
  function base(team, t1, dur, serving) {
    const rot = rotOf(team);
    for (const role of ORDER) {
      const f = isFront(role, rot);
      let p;
      if (role.startsWith('OH')) p = f ? [1.6, -2.2] : [4.6, -7.6];
      else if (role.startsWith('MB')) p = f ? [4.5, -1.6] : [1.8, -6.2];
      else p = f ? [7.4, -2] : [7.4, -6];
      const who = forMiddle(team, role) ? 'L' : role;
      if (serving && zoneOf(role, rot) === 1) p = [7.6, -9.8];
      to(team, who, [near(p[0], 0.15), near(p[1], 0.15)], t1, dur);
    }
  }
  const fly = (t0, t1, p0, p1, h) => ball.push({ t0, t1, p0, p1, h });
  const at = (team, p, z) => [...world(team, p), z];

  while (wins.A < 2 && wins.B < 2 && ctx.set <= cfg.sets) {
    if (!ctx.serve) { ctx.serve = ctx.set % 2 ? 'B' : 'A'; ctx.rotA = cfg.start[0]; ctx.rotB = cfg.start[1]; }
    const S = ctx.serve;
    const R = rally.other(S);
    bug.push({ t: t - 0.4, a: ctx.a, b: ctx.b, set: ctx.set, serve: S, wins: { ...wins } });
    servedBy = S;
    if (cfg.rich) for (const team of ['A', 'B']) {
      const { sub } = TEAMS[keyOf[team]];
      const z = zoneOf(sub.for, rotOf(team));
      if (z >= 2 && z <= 4) subbed[team] = false; // the middle comes back for the front row
      else if (z === 1 && S === team && ctx.a + ctx.b && (team === 'A' ? ctx.a : ctx.b) >= sub.from) subbed[team] = true;
    }
    hidden.push({ t: t - 0.4, A: onCourt('A').map((r) => [r, r === 'L' ? null : numOf('A', r)]), B: onCourt('B').map((r) => [r, r === 'L' ? null : numOf('B', r)]) });
    base(S, t + 0.8, 1.0, true); base(R, t + 0.8, 1.0, false);
    const ts = t + 1.3;
    const from = [7.6, -9.4];
    let winner = null;
    const r2 = (p) => p && p.map((v) => Math.round(v * 100) / 100);
    const flip = (p) => [9 - p[0], -p[1]];
    const sixOf = (team) => [1, 2, 3, 4, 5, 6].map((z) => numOf(team, ORDER.find((r) => zoneOf(r, rotOf(team)) === z)));
    const now = { set: ctx.set, a: ctx.a, b: ctx.b, serve: S, rotA: ctx.rotA, rotB: ctx.rotB, six: { A: sixOf('A'), B: sixOf('B') }, won: null, hits: [] };
    const touch = (team, num, skill, tempo, grade, time, where) => now.hits.push({ team, num, skill, tempo, grade, t: Math.round(time * 100) / 100, exact: true, at: null, mid: null, to: null, ...where });
    rallies.push(now);
    const roll = rnd();
    let P = [clamp(near(4.6, 1.8), 1, 8), clamp(near(-6.6, 0.8), -8.4, -4.5)];
    let tb = ts + 1.05;
    if (cfg.rich) {
      from[0] = standFor(sixOf(S)[0], 9 - P[0]);
      const role = ORDER.find((r) => zoneOf(r, rotOf(S)) === 1);
      last(k(S, forMiddle(S, role) ? 'L' : role)).x = world(S, [from[0], -9.8])[0];
    }
    fly(t - 0.4, ts, at(S, from, 1.1), at(S, from, 2.4), 0.5);
    if (roll < 0.08) { // serve error
      const long = [near(5, 2), 9.9];
      fly(ts, tb, at(S, from, 2.4), at(S, long, 0.1), 1.1); winner = R;
      touch(S, sixOf(S)[0], 'S', 'M', '=', ts, { at: from, to: r2(long) });
    } else {
      fly(ts, tb, at(S, from, 2.4), at(R, P, roll < 0.13 ? 0.1 : 0.8), 1.2);
      touch(S, sixOf(S)[0], 'S', 'M', roll < 0.13 ? '#' : '-', ts, { at: from, to: r2(flip(P)) });
      if (roll < 0.13) winner = S;
    }
    const struck = ball.length - 1;
    const struckAt = (pass) => {
      if (!cfg.rich || now.hits[0].grade === '=') return;
      const [hit] = now.hits;
      if (TOPSPIN.includes(hit.num)) hit.tempo = 'Q';
      const ago = clamp(about((SERVE[hit.num] || 1.07) + { 0: -0.07, 1: -0.04, 2: 0.01, 3: 0.03 }[pass], 0.035), 0.78, 1.32);
      hit.t = Math.round((tb - ago) * 100) / 100;
      ball[struck].t0 = hit.t; ball[struck - 1].t1 = hit.t;
    };
    if (winner === S) struckAt(0);
    // server joins the defence
    base(S, ts + 1.1, 1.0, false);
    let T = R;
    let transition = false;
    while (!winner) {
      const key = keyOf[T];
      const rot = rotOf(T);
      const target = 25;
      const [own, opp] = T === 'A' ? [ctx.a, ctx.b] : [ctx.b, ctx.a];
      const hi = Math.max(own, opp);
      const deciding = ctx.set === cfg.bestOf;
      const stage = hi >= (deciding ? 10 : 20) ? 'late' : hi >= (deciding ? 5 : 10) ? 'middle' : 'early';
      const first = !transition;
      const q = +choose(transition ? { 3: 26, 2: 38, 1: 28, 0: 8 } : { 3: 42, 2: 33, 1: 19, 0: 6 });
      if (first) struckAt(q);
      // nearest back-row player passes or digs
      const digger = ['L', 'OH1', 'OH2', 'OPP', 'S', 'MB1', 'MB2'].filter((r) => (r === 'L' || r.startsWith('MB') ? onCourt(T).includes(r) && (r === 'L' || !isFront(r, rot)) : !isFront(r, rot)) && !(r === 'S'))
        .map((r) => { const w = world(T, P); const c = last(k(T, r)) || { x: 0, y: 0 }; return [r, Math.hypot(c.x - w[0], c.y - w[1])]; }).sort((a, b) => a[1] - b[1])[0][0];
      to(T, digger, [P[0], P[1] - 0.2], tb, 0.55);
      touch(T, numOf(T, digger), transition ? 'D' : 'R', 'M', { 3: '#', 2: '+', 1: '-', 0: '/' }[q], tb, { to: r2(flip(P)) });
      const sp = q === 3 ? [near(6, 0.35), -clamp(near(0.9, 0.2), 0.5, 1.4)] : q === 2 ? [near(5.2, 0.9), -clamp(near(2.1, 0.5), 1.2, 3.2)] : q === 1 ? [near(4.4, 1.4), -clamp(near(4, 0.6), 3, 5.4)] : [near(4, 1.8), -clamp(near(5.6, 0.8), 4, 7)];
      sp[0] = clamp(sp[0], 1.2, 8);
      const tp = tb + (q >= 2 ? 1.1 : 1.35);
      fly(tb, tp, at(T, P, 0.8), at(T, sp, 2.1), 1.9);
      to(T, 'S', [sp[0] + 0.15, sp[1] - 0.15], tp, 1.0);
      const [role, type] = chooseSet(key, rot, q, stage).split('|');
      const run = runFor(key, role, type, sp);
      const c = run[run.length - 1];
      const flight = { 4: 1.25, Go: 0.8, 1: 0.35, 31: 0.45, Slide: 0.62, Pipe: 0.8, D: 0.85, 5: 1.1, Dump: 0.08, Other: 1.2 }[type];
      const tc = tp + flight;
      const shot = chooseShot(key, role, type, q, stage);
      const result = chooseResult(key, role, type, shot, q, stage);
      const land = landFor(c, shot, result);
      fly(tp, tc, at(T, sp, 2.1), at(T, c, 2.85), { 4: 2.3, Go: 0.9, 1: 0.15, 31: 0.2, Slide: 0.4, Pipe: 0.8, D: 0.8, 5: 1.9, Dump: 0, Other: 1.7 }[type]);

      // The middle runs a route on most good passes, whoever gets the ball.
      const mb = isFront('MB1', rot) ? 'MB1' : 'MB2';
      const call = !cfg.rich ? null : CALL[type] || (role === mb ? 'none' : callFor(isFront('S', rot), q));
      if (call && call !== 'none' && role !== mb) {
        const top = tp + { K1: 0.35, K7: 0.42, K2: 0.4, KB: 0.55, KS: 0.62, KM: 0.45 }[call];
        const off = [about(0, 0.2), about(0, 0.15)];
        const pts = geo.resample(FAKES[call].map(([x, y]) => [x + off[0], Math.min(-0.4, y + off[1])]), 7);
        to(T, mb, pts[0], top - 1.15, 0.9);
        const t0 = Math.max(last(k(T, mb)).t, top - 1.15);
        pts.slice(1).forEach((p, i) => { const w = world(T, p); tracks[k(T, mb)].push({ t: t0 + (top - t0) * Math.pow((i + 1) / 6, 0.8), x: w[0], y: w[1], run: true }); });
        jumps.push({ id: k(T, mb), t: top, arm: true });
      }
      const early = type === 'Dump' ? 0 : wobble(0.03 + flight * 0.06);
      // Whether that held their middle back: one blocker, or two with a gap. A quick ball to the pin gets there first more often.
      const pin = !['1', '31', 'Dump'].includes(type);
      const hold = cfg.rich && pin && result !== 'blocked' ? HOLDS[call] * (result === 'kill' ? 1.35 : 0.75) * (flight - early < BEATS ? 2.2 : 0.2) : 0;
      const ups = !pin || (hold && benchRnd() < hold) ? (pin && benchRnd() < 0.4 ? 4 : 1) : 2;

      const tempo = { 4: 'H', Go: 'T', 1: 'Q', 31: 'Q', Slide: 'N', Pipe: 'T', D: 'T', 5: 'H', Dump: 'O', Other: 'H' }[type];
      if (type !== 'Dump') touch(T, numOf(T, 'S'), 'E', tempo, '#', tp + early, { at: r2(sp), ...(call && call !== 'none' ? { code: call } : {}) });
      const stuffed = result === 'blocked';
      const tool = shot === 'tool';
      touch(T, numOf(T, role), 'A', tempo, { kill: '#', error: '=', blocked: '/', dug: '-' }[result], tc, { at: r2(c), mid: stuffed || tool ? r2([c[0], 0]) : null, to: stuffed ? r2([c[0], 1]) : r2(land), style: { tip: 'T', roll: 'P' }[shot] || 'H', blockers: cfg.rich ? ups : type === '1' || type === '31' ? 1 : 2 });
      const hitIx = now.hits.length - 1;
      // the attacker runs the traced route
      if (type !== 'Dump') {
        // One hitter does not always leave at the same time, and is later when the pass is poor.
        const marked = cfg.marked && key === cfg.A && TEAMS[key].six[role].num === cfg.marked;
        const leave = tc - 1.15 + (marked ? drift(q) : 0);
        to(T, role, run[0], leave, 0.9);
        const pts = geo.resample(run, 7);
        const t0 = Math.max(last(k(T, role)).t, leave);
        if (marked) {
          const feet = (t, p) => { const w = world(T, p); tracks[k(T, role)].push({ t, x: w[0], y: w[1], run: true }); };
          const plant = tc - 0.34 - 0.2 - 0.02 * Math.round(2 * runRnd());
          pts.slice(1, 6).forEach((p, i) => feet(t0 + (plant - t0) * Math.pow((i + 1) / 5, 0.8), p));
          feet(tc - 0.34, pts[5]);
          feet(tc, pts[6]);
          run.steps = Object.fromEntries(Object.entries({ set: tp, start: t0, plant, jump: tc - 0.34, hit: tc }).map(([m, t]) => [m, Math.round(t * FPS) / FPS]));
        } else pts.slice(1).forEach((p, i) => { const u = (i + 1) / 6; const w = world(T, p); tracks[k(T, role)].push({ t: t0 + (tc - t0) * Math.pow(u, 0.8), x: w[0], y: w[1], run: true }); });
      }
      jumps.push({ id: k(T, role), t: tc, arm: true });
      // a middle not getting the ball still fakes in system
      const D = rally.other(T);
      const mirror = 9 - c[0];
      const fr = ORDER.filter((r) => isFront(r, rotOf(D))).map((r) => { const w = last(k(D, r)); return [r, farSide(D) ? 9 - w.x : w.x]; }).sort((a, b) => Math.abs(a[1] - mirror) - Math.abs(b[1] - mirror));
      const wall = [];
      fr.slice(0, type === '1' || type === '31' ? 1 : 2).forEach(([r], i) => {
        const late = i && cfg.rich && ups !== 2; // beaten to the pin
        to(D, r, [clamp(mirror + (i ? (mirror < 4.5 ? 0.75 : -0.75) * (!late ? 1 : ups === 4 ? 1.9 : 3) : 0), 0.3, 8.7), -0.45], tc - 0.1, 0.8);
        if (late && ups === 1) return;
        const lag = cfg.rich ? Math.round(blockLag(keyOf[D], r, type, result) * FPS) / FPS : 0.05;
        jumps.push({ id: k(D, r), t: tc + lag, arm: true });
        wall.push([numOf(D, r), Math.round((tc + lag - 0.34) * FPS) / FPS]);
      });

      // Some of the balls they dig come off the block first, shorter or longer than the swing was headed.
      const off = cfg.rich && result === 'dug' && !soft(shot) && type !== 'Dump' && spotRnd() < 0.3 ? [clamp(9 - land[0] + spread(1.8), 0.4, 8.6), -clamp(land[1] + (spotRnd() < 0.55 ? 1.9 : -3) + spread(1), 1.2, 9.6)].map((v) => Math.round(v * 100) / 100) : null;
      if (off) touch(D, numOf(D, fr[0][0]), 'B', tempo, '+', tc + 0.08, { at: r2([9 - c[0], -0.1]) });
      if (stuffed || tool) touch(D, numOf(D, fr[0][0]), 'B', tempo, stuffed ? '#' : '=', tc + 0.08, { at: r2([9 - c[0], -0.1]) });
      const noisy = (p) => [Math.round(near(p[0], 0.06) * 100) / 100, Math.round(near(p[1], 0.06) * 100) / 100];
      if (cfg.focus === 'both' || cfg.focus === T) {
        const player = TEAMS[key].six[role];
        const a = {
          id: `${cfg.id}-a${String(attacks.length + 1).padStart(3, '0')}`, matchId: cfg.id, videoId: cfg.id + '-v1', fileIx: 0, t: Math.round(tc * 100) / 100,
          team: T, set: ctx.set, scoreA: ctx.a, scoreB: ctx.b, rotA: ctx.rotA, rotB: ctx.rotB, rot, serve: S, from: rally.sideOf(ctx, T),
          num: player.num, pos: player.pos, pass: q, setter: rally.setterRow(rot), setterNo: TEAMS[key].six.S.num, type, shot, result, path: run.map(noisy), land: noisy(land), rally: [rallies.length - 1, hitIx],
        };
        // Two sets marked frame by frame, and the third left to try.
        if (run.steps && ctx.set < 3) a.steps = run.steps;
        if (cfg.rich && D === 'A' && wall.length && ctx.set < 3) a.blockAt = { hit: Math.round(tc * FPS) / FPS, by: Object.fromEntries(wall) };
        attacks.push(a);
      }
      const arc = shot === 'tip' ? [0.85, 0.7] : shot === 'roll' ? [0.85, 0.9] : [0.45, 0];
      let tl;
      if (result === 'blocked') { fly(tc, tc + 0.08, at(T, c, 2.85), at(T, [c[0], -0.1], 2.8), 0); tl = tc + 0.42; fly(tc + 0.08, tl, at(T, [c[0], -0.1], 2.8), at(T, land, 0.1), 0); }
      else if (land[1] < 0) { tl = tc + 0.6; fly(tc, tc + 0.12, at(T, c, 2.85), at(T, [land[0], -0.1], 1.9), 0); fly(tc + 0.12, tl, at(T, [land[0], -0.1], 1.9), at(T, land, 0.1), 0); }
      else if (shot === 'tool') { fly(tc, tc + 0.1, at(T, c, 2.85), at(T, [c[0], 0.2], 2.8), 0); tl = tc + 0.75; fly(tc + 0.1, tl, at(T, [c[0], 0.2], 2.8), at(T, land, 0.1), 0.4); }
      else if (off) { tl = tc + arc[0]; fly(tc, tc + 0.08, at(T, c, 2.85), at(T, [c[0], 0.1], 2.8), 0); fly(tc + 0.08, tl, at(T, [c[0], 0.1], 2.8), at(D, off, 0.7), 0.35); }
      else { tl = tc + arc[0]; fly(tc, tl, at(T, c, 2.85), at(T, land, result === 'dug' ? 0.7 : 0.1), arc[1]); }

      if (result === 'dug') {
        base(T, tl + 0.7, 0.7, false);
        T = D; transition = true; tb = tl; P = off || [9 - land[0], -land[1]];
        continue;
      }
      winner = result === 'kill' ? T : D;
      const end = at(T, land, 0.1);
      const dir = land[1] < 0 ? [0, 0.4 * (farSide(T) ? 1 : -1)] : [(rnd() - 0.5) * 2, 2.5 * (farSide(T) ? -1 : 1)];
      fly(tl, tl + 0.7, end, [end[0] + dir[0], end[1] + dir[1], 0.1], result === 'kill' ? 1 : 0.35);
      tb = tl;
    }
    now.won = winner;
    t = tb + 1.6;
    ctx = rally.point(ctx, winner);
    if (rally.setIsOver(ctx, cfg.bestOf)) {
      wins[ctx.a > ctx.b ? 'A' : 'B']++;
      bug.push({ t: t - 1, a: ctx.a, b: ctx.b, set: ctx.set, serve: null, wins: { ...wins } });
      if (wins.A < 2 && wins.B < 2 && ctx.set < cfg.sets) {
        t += 1.2;
        ctx = rally.nextSet(ctx);
        for (const id of Object.keys(tracks)) { const p = last(id); const n = Math.max(p.t + 0.01, t - 1); tracks[id].push({ t: n, x: p.x, y: p.y }, { t: n + 0.01, x: 9 - p.x, y: -p.y }); }
      } else break;
    }
  }
  return { tracks, jumps, ball, bug, attacks, rallies, hidden, duration: t + 0.5, ctx };
}

/* ---------- renderer ---------- */
const [W, H] = [768, 432];
// Where a point of the court lands in the picture: [x, y, scale, depth].
function camera(kind) {
  const cam = kind === 'side' ? { p: [-8.6, 0.5, 9], l: [4.3, 0, 0.5], f: 0.98 } : { p: [4.5, -17.4, 9.4], l: [4.5, -0.7, 0.4], f: 1.5 };
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = (a) => { const n = Math.hypot(...a); return a.map((v) => v / n); };
  const F = unit(sub(cam.l, cam.p));
  const Rt = unit(cross(F, [0, 0, 1]));
  const U = cross(Rt, F);
  const proj = (x, y, z = 0) => { const d = sub([x, y, z], cam.p); const dz = Math.max(0.3, dot(d, F)); const s = (cam.f * H) / dz; return [W / 2 + dot(d, Rt) * s, (H - 34) / 2 - dot(d, U) * s, s, dz]; };
  return proj;
}
// The court lines a coach would have clicked on this film: every spot that is in the picture.
function courtOf(kind) {
  const proj = camera(kind);
  const { SPOTS, NET } = globalThis.VB.lens;
  const at = ([sx, sy], up) => { const q = kind === 'side' ? proj(9 - sy, -sx, up) : proj(sx, -sy, up); return [q[0] / W, q[1] / H].map((v) => Math.round(v * 1e4) / 1e4); };
  const all = [...SPOTS[kind].map((x) => [x.id, at(x.at, 0)]), ...NET[kind].map((x) => [x.id, at(x.at, 2.24)])];
  return [{ from: 0, netH: 2.24, marks: Object.fromEntries(all.filter(([, q]) => q[0] > 0 && q[0] < 1 && q[1] < 0.93)) }];
}
// from: this camera was switched on that many seconds into the first film. to: and off again.
async function render(cfg, sim, file, from = 0, to = Infinity) {
  const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
  GlobalFonts.registerFromPath(path.join(__dirname, '../fonts/fira-sans-extra-condensed-latin-800-normal.woff2'), 'Fira');
  const cv = createCanvas(W, H);
  const g = cv.getContext('2d');
  const proj = camera(cfg.camera);
  const poly = (pts, fill, stroke, w) => { g.beginPath(); pts.forEach((p, i) => { const q = proj(...p); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); if (fill) { g.closePath(); g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w; g.stroke(); } };

  function scenery() {
    g.fillStyle = '#1d2c36'; g.fillRect(0, 0, W, H);
    poly([[-7, -14, 0], [16, -14, 0], [16, 15, 0], [-7, 15, 0]], '#34576b');
    poly([[0, -9, 0], [9, -9, 0], [9, 9, 0], [0, 9, 0]], '#c98654');
    for (const y of [-9, -3, 3, 9]) poly([[0, y, 0], [9, y, 0]], null, '#f7f1e8', 2);
    for (const x of [0, 9]) poly([[x, -9, 0], [x, 9, 0]], null, '#f7f1e8', 2);
    poly([[0, 0, 0], [9, 0, 0]], null, '#f7f1e8', 2);
  }
  function net() {
    poly([[-0.4, 0, 1.24], [9.4, 0, 1.24], [9.4, 0, 2.24], [-0.4, 0, 2.24]], 'rgba(20,24,28,.22)');
    for (let x = 0; x <= 9; x += 0.75) poly([[x, 0, 1.24], [x, 0, 2.24]], null, 'rgba(240,240,240,.22)', 0.8);
    poly([[-0.4, 0, 2.24], [9.4, 0, 2.24]], null, '#f7f7f5', 3);
    for (const x of [-0.6, 9.6]) poly([[x, 0, 0], [x, 0, 2.4]], null, '#c9ced3', 3);
    for (const x of [0, 9]) poly([[x, 0, 1.24], [x, 0, 3.0]], null, '#e2442f', 1.6);
  }

  const bg = createCanvas(W, H);
  scenery();
  bg.getContext('2d').drawImage(cv, 0, 0);

  const cursor = {};
  function posAt(id, t) {
    const a = sim.tracks[id];
    let i = cursor[id] || 0;
    while (i < a.length - 1 && a[i + 1].t <= t) i++;
    cursor[id] = i;
    const p = a[i]; const n = a[i + 1];
    if (!n) return [p.x, p.y];
    let u = clamp((t - p.t) / (n.t - p.t || 1), 0, 1);
    if (!n.run) u = u * u * (3 - 2 * u);
    return [p.x + (n.x - p.x) * u, p.y + (n.y - p.y) * u];
  }
  const jumpsBy = {};
  for (const j of sim.jumps) (jumpsBy[j.id] = jumpsBy[j.id] || []).push(j);
  const at = (list, t, c) => { let i = cursor[c] || 0; while (i < list.length - 1 && (list[i + 1].t ?? list[i + 1].t0) <= t) i++; cursor[c] = i; return list[i]; };

  function person(o, t) {
    const [x, y] = posAt(o.id, t);
    const j = (jumpsBy[o.id] || []).find((v) => Math.abs(v.t - t) < 0.34);
    const lift = j ? 0.62 * (1 - ((t - j.t) / 0.34) ** 2) : 0;
    const [sx, sy, s] = proj(x, y, 0);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(sx, sy, s * 0.32, s * 0.12, 0, 0, 7); g.fill();
    const foot = proj(x, y, lift); const hip = proj(x, y, lift + 0.85); const neck = proj(x, y, lift + 1.45); const top = proj(x, y, lift + 1.68);
    g.lineCap = 'round';
    g.strokeStyle = '#1b1d20'; g.lineWidth = s * 0.13;
    for (const d of [-0.11, 0.11]) { g.beginPath(); g.moveTo(foot[0] + d * s, foot[1]); g.lineTo(hip[0] + d * 0.6 * s, hip[1]); g.stroke(); }
    if (j && Math.abs(t - j.t) < 0.3) { g.strokeStyle = '#d9a98a'; g.lineWidth = s * 0.09; for (const d of [-0.2, 0.2]) { const h = proj(x, y, lift + 2.1); g.beginPath(); g.moveTo(neck[0] + d * s, neck[1]); g.lineTo(h[0] + d * 0.9 * s, h[1]); g.stroke(); } }
    g.strokeStyle = o.color; g.lineWidth = s * 0.4; g.beginPath(); g.moveTo(hip[0], hip[1]); g.lineTo(neck[0], neck[1] + s * 0.12); g.stroke();
    g.fillStyle = '#d9a98a'; g.beginPath(); g.arc(top[0], top[1], s * 0.13, 0, 7); g.fill();
    g.fillStyle = '#3a2a22'; g.beginPath(); g.arc(top[0], top[1] - s * 0.03, s * 0.13, Math.PI, 0); g.fill();
    g.fillStyle = o.ink; g.font = `800 ${Math.max(9, s * 0.36)}px Fira`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(o.num, hip[0], (hip[1] + neck[1]) / 2 + s * 0.05);
  }
  function ballAt(t) {
    const b = at(sim.ball, t, 'ball');
    if (t > b.t1 + 0.3) return null;
    const u = clamp((t - b.t0) / (b.t1 - b.t0), 0, 1);
    return [0, 1, 2].map((i) => b.p0[i] + (b.p1[i] - b.p0[i]) * u + (i === 2 ? 4 * b.h * u * (1 - u) : 0));
  }
  function drawBall(p) {
    const sh = proj(p[0], p[1], 0); g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.ellipse(sh[0], sh[1], sh[2] * 0.13, sh[2] * 0.05, 0, 0, 7); g.fill();
    const q = proj(...p); const r = Math.max(3.4, q[2] * 0.135);
    g.fillStyle = '#ffe14d'; g.beginPath(); g.arc(q[0], q[1], r, 0, 7); g.fill(); g.strokeStyle = '#2458a6'; g.lineWidth = 1.2; g.stroke();
  }
  function scorebug(t) {
    const s = at(sim.bug, t, 'bug');
    g.fillStyle = '#131211'; g.fillRect(0, H - 34, W, 34);
    g.textBaseline = 'middle'; g.font = '800 19px Fira'; const y = H - 16;
    const [a, b] = [TEAMS[cfg.A], TEAMS[cfg.B]];
    let x = 16;
    for (const [T, team, n] of [['A', a, s.a], ['B', b, s.b]]) {
      g.fillStyle = team.color; g.fillRect(x, H - 25, 5, 17); x += 11;
      g.textAlign = 'left'; g.fillStyle = '#f4f1ee'; g.fillText(team.name.toUpperCase(), x, y); x += g.measureText(team.name.toUpperCase()).width + 8;
      if (s.serve === T) { g.fillStyle = '#ffe14d'; g.beginPath(); g.arc(x + 2, y - 1, 3.5, 0, 7); g.fill(); } x += 12;
      g.fillStyle = '#fff'; g.fillText(String(n), x, y); x += 40;
    }
    g.fillStyle = '#c9c3bd'; g.fillText('SET ' + s.set, x + 4, y);
    g.textAlign = 'right'; g.fillStyle = '#ff8a5c'; g.fillText('SAMPLE ANIMATION', W - 16, y);
  }

  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', String(FPS), '-i', '-',
    '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '46', '-b:v', '0', '-g', '125', '-row-mt', '1', '-tile-columns', '1', '-cpu-used', '3', '-deadline', 'good', '-cues_to_front', '1', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, no) => ff.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())));
  // SAMPLE_SECONDS renders only the start, for checking the picture.
  const frames = Math.ceil((Math.min(sim.duration, to, Number(process.env.SAMPLE_SECONDS) || Infinity) - from) * FPS);
  for (let i = 0; i < frames; i++) {
    const t = from + i / FPS;
    g.drawImage(bg, 0, 0);
    const on = at(sim.hidden, t, 'hidden');
    const people = ['A', 'B'].flatMap((T) => on[T].map((role) => { const [part, num] = role; const team = TEAMS[cfg[T]]; const lib = part === 'L'; return { id: T + '|' + part, num: num || team.six.L.num, color: lib ? team.libero : team.color, ink: lib ? '#1b1d20' : '#fff' }; }))
      .filter((o) => sim.tracks[o.id]).map((o) => { const [x, y] = posAt(o.id, t); return { ...o, d: proj(x, y)[3], y }; }).sort((a, b) => b.d - a.d);
    const b = ballAt(t);
    if (cfg.camera === 'side') { net(); people.forEach((o) => person(o, t)); if (b) drawBall(b); }
    else {
      people.filter((o) => o.y >= 0).forEach((o) => person(o, t)); if (b && b[1] >= 0) drawBall(b);
      net();
      people.filter((o) => o.y < 0).forEach((o) => person(o, t)); if (b && b[1] < 0) drawBall(b);
    }
    scorebug(t);
    // data() and not getImageData(), which never gives its memory back: a long film would take all there is.
    if (!ff.stdin.write(Buffer.from(cv.data()))) await new Promise((ok) => ff.stdin.once('drain', ok));
    if (i % 2000 === 0) console.log(path.basename(file), `${i}/${frames}`);
  }
  ff.stdin.end();
  await done;
}

// When the first set ends, for the second camera: it films that set only.
const setOne = (sim) => sim.bug.find((b) => b.set === 1 && !b.serve && b.wins).t + 6;

/*
 * The second match comes as if it was coded in a hurry, so the stats file check has something to find. Only the codes are
 * changed. The film is drawn from the rallies as they were played, so it shows what really happened.
 */
function slips(rallies, attacks) {
  const at = (ri, hi) => attacks.find((a) => a.rally[0] === ri && a.rally[1] === hi);
  const used = new Set();
  // The first untouched rally from `from` on where `find` returns a touch to change.
  const slip = (from, find, change) => { for (let ri = from; ri < rallies.length; ri++) { if (used.has(ri)) continue; const hi = find(rallies[ri], ri); if (hi == null || hi < 0) continue; used.add(ri); return change(rallies[ri], hi, ri); } throw new Error('no rally for a slip'); };
  const back = (R, x) => [0, 4, 5].includes(R.six[x.team].indexOf(x.num));
  slip(3, (R, ri) => R.hits.findIndex((x, i) => i < R.hits.length - 3 && x.skill === 'A' && x.grade === '-' && at(ri, i)), (R, hi, ri) => { R.hits[hi].grade = '#'; at(ri, hi).result = 'kill'; });
  slip(12, (R, ri) => { const l = R.hits.length - 1; return R.hits[l].skill === 'A' && R.hits[l].grade === '#' && at(ri, l) ? l : -1; }, (R, hi, ri) => { R.hits[hi].grade = '-'; at(ri, hi).result = 'dug'; });
  slip(22, (R) => (R.hits.length > 4 && R.hits[1].skill === 'R' && R.hits[1].grade === '-' ? 0 : -1), (R) => { R.hits[0].grade = '#'; });
  slip(33, (R) => R.hits.findIndex((x, i) => i > 3 && x.skill === 'E' && R.hits[i - 1].skill === 'D' && R.hits[i - 1].num !== x.num), (R, hi) => { R.hits[hi].num = R.hits[hi - 1].num; });
  slip(45, (R) => R.hits.findIndex((x) => x.skill === 'B' && !back(R, x)), (R, hi) => { const x = R.hits[hi]; x.num = R.six[x.team][5]; });
  slip(58, (R, ri) => { const l = R.hits.length - 1; return R.hits[l].skill === 'A' && R.hits[l].grade === '#' && at(ri, l) ? l : -1; }, (R, hi, ri) => { R.hits[hi].grade = '='; at(ri, hi).result = 'error'; });
}

/* Timeouts and challenges as a coach would have written them down. The film goes straight from rally to rally, so the app cannot find them. */
function stopsFor(rallies) {
  const stops = [];
  const left = {};
  rallies.forEach((R, i) => {
    const run = rallies.slice(Math.max(0, i - 3), i);
    if (run.length < 3 || run.some((x) => x.set !== R.set || x.won !== run[0].won) || stops.some((x) => x.set === R.set && R.a + R.b - x.a - x.b < 4)) return;
    const team = rally.other(run[0].won);
    const key = R.set + team;
    if ((left[key] = (left[key] ?? 2) - 1) >= 0) stops.push({ set: R.set, a: R.a, b: R.b, kind: 'timeout', team });
  });
  for (const set of [1, 2]) { const i = rallies.findIndex((R) => R.set === set && Math.max(R.a, R.b) === 15); if (i > 0 && !stops.some((x) => x.set === set && Math.abs(x.a + x.b - rallies[i].a - rallies[i].b) < 4)) stops.push({ set, a: rallies[i].a, b: rallies[i].b, kind: 'media' }); }
  return stops.sort((x, y) => x.set - y.set || x.a + x.b - y.a - y.b);
}
function challengesFor(rallies, id) {
  const end = (R) => R.hits[R.hits.length - 1];
  const wants = [
    [6, (R) => end(R).skill === 'A' && end(R).grade === '=' && end(R).team === 'A', { call: 'touch', team: 'A', who: 'Assistant coach', result: 'stood', note: 'We saw a touch on the block.' }],
    [24, (R) => end(R).skill === 'A' && end(R).grade === '#' && end(R).team === 'A', { call: 'line', team: 'B', who: '', result: 'stood', note: '' }],
    [40, (R) => end(R).skill === 'B' && end(R).grade === '=' && end(R).team === 'B', { call: 'touch', team: 'A', who: 'L. Hart', result: 'changed', note: 'Called out, but it came off their block.' }],
    [62, (R) => end(R).skill === 'A' && end(R).grade === '=' && end(R).team === 'B', { call: 'line', team: 'A', who: 'V. Shaw', result: 'changed', note: 'First called in.' }],
  ];
  return wants.map(([from, is, c], i) => { const R = rallies.find((x, n) => n >= from && is(x)); return { id: `${id}-c${i + 1}`, set: R.set, a: R.a, b: R.b, videoId: `${id}-v1`, t: end(R).t, ...c }; });
}

(async () => {
  const cfgs = [
    { id: 'sample-m1', A: 'ridgeline', B: 'copper', camera: 'end', focus: 'both', bestOf: 3, sets: 3, start: [1, 2], date: '2026-10-17', file: 'ridgeline-copper-valley.webm', second: { file: 'ridgeline-copper-valley-sideline.webm', from: 2 }, marked: '11', rich: true },
    { id: 'sample-m2', A: 'foothill', B: 'copper', camera: 'side', focus: 'B', bestOf: 3, sets: 2, start: [4, 1], date: '2026-10-24', file: 'foothill-copper-valley.webm', hurried: true },
  ];
  const ws = 'sample-ws';
  const out = { workspace: { id: ws, name: 'Ridgeline (sample)' }, teams: Object.values(TEAMS).map((t) => ({ id: t.id, wsId: ws, name: t.name, colors: { main: t.color, second: t.trim }, roster: [...Object.values(t.six), ...(t.sub ? [t.sub.p] : [])].sort((a, b) => a.num - b.num) })), matches: [], attacks: [], rallies: {},
    goals: { 'sample-ridgeline': { 11: { hit: 0.25, first: 0.4 }, 14: { hit: 0.3, miss: 0.1 }, 8: { pass: 2.2 } } } };
  const jobs = [];
  for (const c of cfgs) {
    const sim = simulate(c);
    const [A, B] = [TEAMS[c.A], TEAMS[c.B]];
    out.matches.push({ id: c.id, wsId: ws, teamA: A.id, teamB: B.id, title: `${A.name} vs ${B.name}`, date: c.date, camera: c.camera, focus: c.focus, bestOf: c.bestOf, clip: { pre: 3, post: 1.6 }, ctx: { ...sim.ctx, team: c.focus === 'both' ? sim.ctx.team : c.focus }, videos: [{ id: c.id + '-v1', name: c.file, src: 'sample/' + c.file, court: courtOf(c.camera) }],
      ...(c.second ? { angles: [{ id: c.id + '-v2', of: c.id + '-v1', name: c.second.file, src: 'sample/' + c.second.file, label: 'Sideline', pairs: [[30, 30 - c.second.from]] }] } : {}) });
    if (c.hurried) slips(sim.rallies, sim.attacks);
    if (c.rich) Object.assign(out.matches[out.matches.length - 1], { stops: stopsFor(sim.rallies), challenges: challengesFor(sim.rallies, c.id) });
    out.attacks.push(...sim.attacks);
    const side = (x) => ({ setters: [x.six.S.num], players: Object.fromEntries([...Object.values(x.six), ...(c.rich ? [x.sub.p] : [])].map((p) => [p.num, { pos: p.pos, libero: p.pos === 'DS' }])) });
    out.rallies[c.id] = { ...(c.rich ? { v: 3 } : {}), teams: { A: side(A), B: side(B) }, rallies: sim.rallies };
    console.log(c.id, 'attacks', sim.attacks.length, 'minutes', (sim.duration / 60).toFixed(1), 'sets', sim.bug.filter((b) => !b.serve).map((b) => `${b.a}-${b.b}`).join(' '));
    jobs.push([c, sim]);
  }
  if (process.env.SAMPLE_CHECK) return console.log('CHECK' + JSON.stringify(out));
  fs.writeFileSync(path.join(OUT, 'sample-data.js'), '/* Generated by tools/make-sample.cjs. Invented teams, players and results. */\nVB.SAMPLE = ' + JSON.stringify(out) + ';\n');
  if (process.argv.includes('--data-only')) return;
  const films = jobs.flatMap(([c, sim]) => [
    process.argv.includes('--side-only') || (process.argv.includes('--main-only') && !c.second) ? null : [c, sim, path.join(OUT, c.file)],
    c.second && !process.argv.includes('--main-only') && [{ ...c, camera: 'side' }, sim, path.join(OUT, c.second.file), c.second.from, setOne(sim)],
  ].filter(Boolean));
  await Promise.all(films.map((x) => render(...x)));
})();
