/*
 * Movement. Each player is described by a floor path, a heading, a list of body poses over time, and a few
 * exact facts: where a foot is planted, when they are in the air, where a hand meets the ball.
 * Everything between is worked out here and stored per frame, so playback can run at any speed or backwards.
 *
 * Floor positions use court metres: x 0..9 left to right for the near team, y < 0 near side, y > 0 far side.
 */
import * as THREE from 'three';
import { C as M_, NC, db, match, sample } from './motion.js';
import { lay } from './floorwork.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const FPS = 60;
const G = 9.81;
export const world = (x, y, h = 0) => V(x - 4.5, h, -y);
export const yawOf = (dx, dy) => Math.atan2(dx, -dy);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (u) => {
  u = clamp(u);
  return u * u * (3 - 2 * u);
};
const smoother = (u) => {
  u = clamp(u);
  return u * u * u * (u * (6 * u - 15) + 10);
};
/* bell from a..b..c..d: 0, up to 1, hold, back to 0 */
export const env = (t, a, b, c, d) => (t <= a || t >= d ? 0 : t < b ? smooth((t - a) / (b - a)) : t <= c ? 1 : 1 - smooth((t - c) / (d - c)));

/* Shape-preserving cubic through keys: no overshoot, and it stops where the keys stop. */
function pchip(ts, vs) {
  const n = ts.length;
  if (n === 1) return () => vs[0];
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]));
  const m = [0];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m.push(0);
    else {
      const [a, b] = [ts[i] - ts[i - 1], ts[i + 1] - ts[i]];
      const [w1, w2] = [2 * b + a, b + 2 * a];
      m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i]));
    }
  }
  m.push(0);
  let c = 0;
  return (t) => {
    if (t <= ts[0]) return vs[0];
    if (t >= ts[n - 1]) return vs[n - 1];
    if (ts[c] > t) c = 0;
    while (ts[c + 1] < t) c++;
    const h = ts[c + 1] - ts[c];
    const u = (t - ts[c]) / h;
    const [u2, u3] = [u * u, u * u * u];
    return (2 * u3 - 3 * u2 + 1) * vs[c] + (u3 - 2 * u2 + u) * h * m[c] + (3 * u2 - 2 * u3) * vs[c + 1] + (u3 - u2) * h * m[c + 1];
  };
}

/*
 * A pose. Arms are [out, up, forward] from the shoulder in arm lengths, seen from the chest; el is where the elbow
 * points, pa where the palm faces, wf wrist flex, cu finger curl. h is hip height against standing.
 */
const P0 = {
  o: 0,
  h: 1,
  pit: 0.03,
  rol: 0,
  yo: 0,
  cp: 0.04,
  cy: 0,
  cr: 0,
  w: 0.26,
  run: 1,
  L: [0.24, -0.93, 0.1],
  Le: [0.35, -0.1, -1],
  Lp: [-1, 0, -0.1],
  Lw: 0,
  Lc: 0.35,
  R: [0.24, -0.93, 0.1],
  Re: [0.35, -0.1, -1],
  Rp: [-1, 0, -0.1],
  Rw: 0,
  Rc: 0.35,
};
const both = (a, e, p, w = 0, c = 0.2) => ({ L: a, Le: e, Lp: p, Lw: w, Lc: c, R: a, Re: e, Rp: p, Rw: w, Rc: c });
export const POSE = {
  stand: P0,
  ready: { o: 0.8, h: 0.86, pit: 0.38, cp: 0.24, w: 0.56, ...both([0.3, -0.6, 0.58], [0.9, -0.55, -0.25], [-0.75, 0.55, 0.1], 0, 0.3) },
  low: { o: 0.9, h: 0.72, pit: 0.52, cp: 0.26, w: 0.7, ...both([0.26, -0.62, 0.66], [0.9, -0.5, -0.2], [-0.6, 0.75, 0.1], 0, 0.25) },
  receive: { o: 0.88, h: 0.87, pit: 0.4, cp: 0.22, w: 0.54, ...both([0.16, -0.66, 0.6], [0.95, -0.5, -0.2], [-0.8, 0.5, 0.1], 0, 0.3) },
  net: { o: 0.85, h: 0.94, pit: 0.1, cp: 0.08, w: 0.42, ...both([0.22, 0.16, 0.52], [0.75, -1, -0.1], [-0.15, 0.1, 1], -0.1, 0.15) },
  hands: { o: 1, h: 0.95, pit: 0.08, cp: 0.02, w: 0.32, ...both([0.16, 0.38, 0.42], [1, -0.45, 0.25], [-0.45, 0.75, 0.35], -0.5, 0.18) },
  hips: { o: 1, h: 0.98, pit: 0.06, cp: 0.16, w: 0.32, ...both([0.22, -0.7, 0.04], [1, 0.1, -0.65], [-0.9, -0.4, 0.1], 0.5, 0.6) },
  knees: { o: 1, h: 0.88, pit: 0.85, cp: 0.28, w: 0.46, ...both([0.12, -0.8, 0.48], [1, -0.2, -0.2], [-0.2, -1, 0.1], -0.3, 0.4) },
  cheer: { o: 1, h: 1, pit: -0.04, cp: -0.12, w: 0.36, ...both([0.42, 0.86, 0.12], [1, -0.1, 0.1], [-0.3, 0.2, 1], 0, 0.9) },
  hug: { o: 1, h: 0.96, pit: 0.12, cp: 0.1, w: 0.34, ...both([0.62, 0.22, 0.58], [0.8, -0.8, 0], [-0.4, -0.7, 0.4], 0.2, 0.3) },
  fist: { o: 1, h: 0.95, pit: 0.1, cp: 0.02, w: 0.44, ...both([0.26, -0.28, 0.46], [0.8, -0.8, -0.2], [-0.9, 0.2, 0.1], 0.2, 1.15) },
  pump: { o: 1, h: 0.88, pit: 0.2, cp: 0.12, w: 0.5, ...both([0.22, -0.52, 0.34], [0.9, -0.3, -0.7], [-0.9, 0.2, 0.1], 0.3, 1.2) },
  arms: { o: 1, h: 0.97, pit: 0.1, cp: 0.06, w: 0.36, ...both([0.86, 0.2, 0.34], [0.3, -0.9, -0.3], [0, -0.9, 0.3], 0.1, 0.3) },
  clap: { o: 1, h: 0.98, pit: 0.06, cp: 0.08, w: 0.32, ...both([0.02, -0.18, 0.55], [1, -0.8, 0], [-1, 0.2, 0], 0, 0.1) },
};
/* a knock: up at once, gone in a few hundredths of a second. Peaks at 1 after `tau`. */
const recoil = (u, tau) => (u <= 0 ? 0 : (u / tau) * Math.exp(1 - u / tau));
const FAN = { index: 0.13, ring: -0.12, pinky: -0.26 };
const CH = [];
for (const k of Object.keys(P0))
  if (Array.isArray(P0[k])) for (let i = 0; i < 3; i++) CH.push([k, i]);
  else CH.push([k]);
const flat = (p) => CH.map(([k, i]) => (i === undefined ? p[k] : p[k][i]));
const unflat = (f) => {
  const o = {};
  CH.forEach(([k, i], n) => {
    if (i === undefined) o[k] = f[n];
    else (o[k] = o[k] || [])[i] = f[n];
  });
  return o;
};
export const pose = (name, ov = {}) => ({ ...P0, ...(typeof name === 'string' ? POSE[name] : name), ...(ov.L || ov.R || ov.run === 0 ? { o: 1 } : {}), ...ov });

export class Actor {
  constructor(body, { start, face, hand = 'R', seed = 1 }) {
    Object.assign(this, { body, hand, seed });
    this.path = [[-99, start[0], start[1]]];
    this.head = [[-99, face]];
    this.keys = [];
    this.plants = [];
    this.manual = [];
    this.jumps = [];
    this.reach = [];
    this.gaze = [];
    this.airKeys = [];
    this.pins = [];
    this.falls = [];
    this.hops = [];
    const { J, idx, S } = body;
    const j = (n) => J[idx[n]];
    this.j = j;
    this.leg = [j('thigh_l').distanceTo(j('calf_l')) * S, j('calf_l').distanceTo(j('foot_l')) * S];
    this.arm = [j('upperarm_l').distanceTo(j('lowerarm_l')) * S, j('lowerarm_l').distanceTo(j('hand_l')) * S];
    this.armL = this.arm[0] + this.arm[1];
    this.hip = j('pelvis').y * S;
  }
  /* go to a spot, arriving at time t (and staying there from `from` on, if given) */
  to(t, x, y, face) {
    this.path.push([t, x, y]);
    if (face !== undefined) this.turn(t, face);
    return this;
  }
  hold(t) {
    const l = this.path[this.path.length - 1];
    this.path.push([t, l[1], l[2]]);
    return this;
  }
  turn(t, f) {
    const l = this.head[this.head.length - 1][1];
    while (f - l > Math.PI) f -= 2 * Math.PI;
    while (f - l < -Math.PI) f += 2 * Math.PI;
    this.head.push([t, f]);
    return this;
  }
  key(t, name, ov) {
    const p = pose(name, ov);
    if (['ready', 'low', 'receive', 'net', 'hips', 'knees'].includes(name)) {
      const r = (k) => Math.sin(this.seed * 12.9 + k * 78.2);
      p.h += 0.018 * r(1);
      p.w += 0.05 * r(2);
      p.pit += 0.05 * r(3);
      p.cp += 0.03 * r(4);
      p.cy += 0.05 * r(5);
      const a = [0.05 * r(6), 0.07 * r(7), 0.06 * r(8)];
      const b = [0.05 * r(9), 0.07 * r(10), 0.06 * r(11)];
      p.L = p.L.map((v, i) => v + a[i]);
      p.R = p.R.map((v, i) => v + b[i]);
    }
    this.keys.push([t, p]);
    return this;
  }
  plant(foot, t, x, y, yaw, o = {}) {
    this.plants.push({ foot, t, x, y, yaw, dur: 0.24, until: t, lift: 0.07, ...o });
    return this;
  }
  look(t, p) {
    this.gaze.push([t, p]);
    return this;
  }

  /* tie a recorded jump to this takeoff and landing */
  pin(tag, up, down, lead, mir = false) {
    const c = db().byTag(tag, mir);
    this.pins.push({
      a: up - lead,
      b: down + 0.5,
      tag,
      mir,
      fade: 0.2,
      map: [
        [up, c.up],
        [down, c.down],
      ],
    });
  }

  /* A full approach and swing. C is the ball at contact [x, y, h]. dir is the approach direction on the floor. */
  attack({ t, C, dir, open = 0.6, steps = 4, fake = false, back = 2.5, jump, first }) {
    const L = Math.hypot(...dir);
    const a = [dir[0] / L, dir[1] / L];
    const r = [a[1], -a[0]]; // right of the approach, on the floor
    const at = (o, f, s) => [o[0] + a[0] * f + r[0] * s, o[1] + a[1] * f + r[1] * s];
    const rise = jump || clamp(C[2] - (this.hip + 1.215 * this.body.S * 1.0) + 0.03, 0.3, 0.68);
    const v = Math.sqrt(2 * G * rise);
    const up = v / G;
    const to = t - up * 0.98;
    const land = to + 2 * up * 0.985;
    const hipC = at(C, -0.34, -0.17);
    const T = at(hipC, -0.34, 0);
    const Ld = at(hipC, 0.3, -0.02);
    const y0 = yawOf(a[0], a[1]);
    const yP = y0 - open; // turned to the right, toward the setter
    const Rf = at(T, -0.2, 0.13);
    const Lf = at(T, 0.13, -0.2);
    const S3 = at(T, -1.5, -0.12);
    const m0 = to - (steps === 4 ? 1.22 : steps === 3 ? 0.86 : 0.62);
    const long = steps === 4; // run in on recorded steps, then plant right, left
    this.manual.push([to - 0.46, land + 0.12]);
    if (long) this.plant('L', to - 0.6, ...S3, y0, { until: to - 0.4, dur: 0.24, lift: 0.09 });
    this.plant('R', to - 0.29, ...Rf, yP + 0.15, { until: to, dur: 0.31, lift: 0.1, heel: true });
    this.plant('L', to - 0.165, ...Lf, yP - 0.42, { until: to, dur: 0.26, lift: 0.08 });
    const s0 = at(T, -back, 0);
    this.path = this.path.filter((p) => p[0] < m0 - 0.05);
    if (first !== false) this.path.push([m0, ...s0]);
    if (long) this.path.push([to - 0.62, ...at(T, -1.5, 0)]);
    this.path.push([to - 0.32, ...at(T, -0.52, 0)], [to - 0.17, ...at(T, -0.2, 0)], [to, ...T], [t, ...hipC], [land, ...Ld], [land + 0.22, ...at(Ld, 0.06, 0)]);
    this.head = this.head.filter((p) => p[0] < m0 - 0.1);
    this.turn(Math.max(m0 + 0.1, to - 0.75), y0);
    this.turn(to - 0.52, y0);
    this.turn(to - 0.1, yP);
    this.turn(to + 0.12, yP - 0.06);
    this.turn(t + 0.03, y0 + 0.02);
    this.turn(land, y0 + 0.16);
    this.turn(land + 0.2, y0 + 0.16);
    this.jumps.push({ t0: to, t1: land, rise, h0: 1.075, h1: 0.985, rec: 0.25 });
    this.pin(this.seed % 2 ? 'spike' : 'spike2', to, land, 0.46);
    const K = (dt, o) => this.keys.push([to + dt, pose('stand', { run: 0, w: 0.3, o: dt < -0.5 ? 0.35 : dt < 0 ? 0.55 : 1, ...o })]);
    this.keys = this.keys.filter((k) => k[0] < to - 0.95);
    const bothA = (x, e, p) => ({ L: x, Le: e, Lp: p, R: x, Re: e, Rp: p });
    K(-0.9, { h: 0.95, pit: 0.16, run: 1, o: 0, ...bothA([0.22, -0.72, 0.3], [0.5, -0.3, -1], [-1, 0, 0]) });
    K(-0.58, { h: 0.92, pit: 0.22, cp: 0.1, o: 0.15, ...bothA([0.18, -0.55, 0.62], [0.6, -0.7, -0.4], [-0.8, -0.3, 0.2]) });
    K(-0.42, { h: 0.86, pit: 0.34, cp: 0.2, ...bothA([0.34, -0.82, -0.4], [0.4, 0.2, -1], [-0.4, 0.1, -1]) });
    K(-0.27, { h: 0.78, pit: 0.46, cp: 0.22, ...bothA([0.38, -0.5, -0.76], [0.4, 0.6, -0.7], [-0.2, -0.2, -1]), cy: -0.08 });
    K(-0.15, { h: 0.765, pit: 0.4, cp: 0.16, ...bothA([0.26, -0.94, 0.02], [0.5, 0, -1], [-0.7, 0, -0.4]), cy: -0.1 });
    K(-0.05, { h: 0.93, pit: 0.16, cp: 0.02, ...bothA([0.22, -0.22, 0.86], [0.8, -0.8, 0.1], [-0.6, -0.5, 0.4]), cy: -0.12 });
    K(0.04, {
      h: 1.0,
      pit: 0.02,
      cp: -0.12,
      cy: -0.22,
      L: [0.1, 0.62, 0.68],
      Le: [0.9, -0.5, 0.1],
      Lp: [-0.4, 0.1, 0.9],
      R: [0.34, 0.44, 0.62],
      Re: [1, -0.4, -0.3],
      Rp: [-0.5, 0.1, 0.8],
    });
    const bow = t - to - 0.135;
    K(bow - 0.02, {
      h: 1,
      pit: -0.06,
      cp: -0.26,
      cy: -0.62,
      cr: 0.08,
      yo: -0.05,
      L: [0.02, 0.76, 0.56],
      Le: [0.9, -0.5, 0.2],
      Lp: [-0.2, 0.2, 1],
      R: [0.5, 0.42, -0.22],
      Re: [0.75, 0.1, -0.62],
      Rp: [0.15, 0.15, 1],
      Rw: -0.35,
      Rc: 0.15,
    });
    K(bow + 0.055, {
      h: 1,
      pit: -0.02,
      cp: -0.22,
      cy: -0.16,
      cr: -0.1,
      yo: 0.06,
      L: [0.16, 0.22, 0.66],
      Le: [0.9, -0.7, 0],
      Lp: [-0.6, -0.4, 0.4],
      R: [0.46, 0.56, -0.28],
      Re: [0.7, 0.52, 0.3],
      Rp: [0.1, 0.1, 1],
      Rw: -0.45,
      Rc: 0.12,
    });
    K(t - to, {
      h: 1,
      pit: 0.05,
      cp: 0.02,
      cy: 0.2,
      cr: -0.2,
      yo: 0.1,
      L: [0.2, -0.42, 0.44],
      Le: [0.8, -0.4, -0.7],
      Lp: [-1, 0, 0],
      R: [0.04, 0.965, 0.22],
      Re: [1, 0, -0.2],
      Rp: [0, -0.35, 1],
      Rw: 0.05,
      Rc: 0.1,
    });
    K(t - to + 0.07, {
      h: 1,
      pit: 0.13,
      cp: 0.22,
      cy: 0.42,
      cr: -0.12,
      yo: 0.1,
      L: [0.24, -0.62, 0.2],
      Le: [0.6, -0.2, -1],
      Lp: [-1, 0, 0],
      R: [-0.04, 0.34, 0.9],
      Re: [1, 0.2, -0.1],
      Rp: [-0.2, -1, 0.2],
      Rw: 0.55,
      Rc: 0.2,
    });
    K(t - to + 0.17, {
      h: 1,
      pit: 0.18,
      cp: 0.3,
      cy: 0.4,
      cr: -0.04,
      yo: 0.06,
      L: [0.38, -0.66, 0.05],
      Le: [0.6, -0.2, -1],
      Lp: [-1, 0, 0],
      R: [-0.1, -0.6, 0.7],
      Re: [1, 0.1, -0.2],
      Rp: [-0.7, -0.4, -0.3],
      Rw: 0.35,
      Rc: 0.3,
    });
    K(land - to, {
      h: 0.985,
      pit: 0.16,
      cp: 0.2,
      cy: 0.16,
      L: [0.52, -0.62, 0.24],
      Le: [0.6, -0.5, -0.8],
      Lp: [-0.6, -0.6, 0],
      R: [0.3, -0.7, 0.4],
      Re: [0.8, -0.3, -0.5],
      Rp: [-0.7, -0.5, 0],
      w: 0.4,
    });
    K(land - to + 0.16, { h: 0.8, pit: 0.4, cp: 0.24, cy: 0.05, ...bothA([0.42, -0.62, 0.44], [0.8, -0.3, -0.6], [-0.6, -0.6, 0]), w: 0.44 });
    // legs in the air: heels come up behind with the bow, then kick through with the swing
    this.airKeys.push(
      [to, { L: [0.12, -1, -0.02, 0.9], R: [0.12, -1, -0.1, 0.9] }],
      [to + 0.12, { L: [0.12, -0.9, -0.26, 1.0], R: [0.13, -0.84, -0.36, 1.1] }],
      [t - 0.1, { L: [0.13, -0.8, -0.36, 1.1], R: [0.14, -0.7, -0.46, 1.25] }],
      [t + 0.05, { L: [0.13, -0.93, 0.1, 0.75], R: [0.13, -0.9, 0.0, 0.8] }],
      [land - 0.1, { L: [0.17, -0.98, 0.16, 0.45], R: [0.17, -0.97, 0.06, 0.5] }],
      [land, { L: [0.18, -0.99, 0.1, 0.3], R: [0.18, -0.99, 0.02, 0.35] }],
    );
    const yl = y0 + 0.16;
    const ld = (f, s) => at(Ld, f, s);
    this.plant('L', land, ...ld(0.12, -0.2), yl + 0.08, { air: true, until: land + 0.22 });
    this.plant('R', land + 0.02, ...ld(0.02, 0.18), yl - 0.12, { air: true, until: land + 0.22 });
    if (!fake) this.reach.push({ hand: 'R', act: 'swing', at: t, f: () => C, off: [0, -0.045, 0], palmTo: null, a: t - 0.055, b: t - 0.004, c: t + 0.004, d: t + 0.05, tip: true });
    this.lastPos = Ld;
    this.lastYaw = yl;
    this.tLand = land;
    this.tUp = to;
    return this;
  }

  /* Block from a spot B, hands at the net at time t. H = [x, y, h] centre of the hands. */
  /* A slide: running along the net, up off the left foot, right knee driving. */
  slide({ t, C, dir, fake = false }) {
    const L = Math.hypot(...dir);
    const a = [dir[0] / L, dir[1] / L];
    const r = [a[1], -a[0]];
    const at = (o, f, s) => [o[0] + a[0] * f + r[0] * s, o[1] + a[1] * f + r[1] * s];
    const net = Math.sign(C[1]) || -1;
    const rise = clamp(C[2] - (this.hip + 1.215 * this.body.S) + 0.05, 0.28, 0.62);
    const v = Math.sqrt(2 * G * rise);
    const up = v / G;
    const to = t - up * 0.95;
    const land = to + 2 * up * 0.98;
    const hipC = [C[0] - a[0] * 0.12, C[1] + net * 0.34];
    const T = at(hipC, -0.95, 0);
    const Ld = at(hipC, 0.75, 0);
    const y0 = yawOf(a[0], a[1]);
    const yN = net < 0 ? Math.PI : 0;
    const near = (y, ref) => {
      while (y - ref > Math.PI) y -= 2 * Math.PI;
      while (y - ref < -Math.PI) y += 2 * Math.PI;
      return y;
    };
    const yc = near(yN, y0);
    const yh = y0 + (yc - y0) * 0.72;
    const m0 = to - 1.1;
    this.manual.push([to - 0.36, land + 0.12]);
    this.plant('R', to - 0.4, ...at(T, -0.72, 0.1), y0, { until: to - 0.2, dur: 0.26, lift: 0.08 });
    this.plant('L', to - 0.17, ...at(T, 0.1, -0.08), y0 + (yc - y0) * 0.2, { until: to, dur: 0.26, lift: 0.08, heel: true });
    this.path = this.path.filter((p) => p[0] < m0 - 0.05);
    this.path.push(
      [m0, ...at(T, -2.7, 0)],
      [to - 0.42, ...at(T, -1.22, 0)],
      [to - 0.18, ...at(T, -0.36, 0)],
      [to, ...T],
      [t, ...hipC],
      [land, ...Ld],
      [land + 0.24, ...at(Ld, 0.2, 0)],
    );
    this.head = this.head.filter((p) => p[0] < m0);
    this.turn(to - 0.6, y0);
    this.turn(to - 0.12, y0 + (yc - y0) * 0.15);
    this.turn(t - 0.06, yh);
    this.turn(t + 0.05, yh + (yc - y0) * 0.1);
    this.turn(land + 0.2, yh);
    this.jumps.push({ t0: to, t1: land, rise, h0: 1.09, h1: 0.985, rec: 0.75 });
    this.pin('slide', to, land, 0.5);
    this.keys = this.keys.filter((k) => k[0] < to - 0.5);
    const K = (dt, o) => this.keys.push([to + dt, pose('stand', { run: 0, w: 0.3, ...o })]);
    K(-0.3, { o: 0.1 });
    K(-0.02, { o: 0.45, h: 1, L: [0.16, 0.5, 0.7], R: [0.3, 0.2, 0.5] });
    const b = t - to - 0.14;
    K(b, {
      h: 1,
      pit: -0.04,
      cp: -0.2,
      cy: -0.5,
      L: [0.02, 0.76, 0.5],
      Le: [0.9, -0.5, 0.2],
      Lp: [-0.2, 0.2, 1],
      R: [0.5, 0.44, -0.2],
      Re: [0.75, 0.1, -0.62],
      Rp: [0.15, 0.15, 1],
      Rw: -0.35,
      Rc: 0.15,
    });
    K(b + 0.06, {
      h: 1,
      cp: -0.18,
      cy: -0.14,
      cr: -0.1,
      L: [0.16, 0.22, 0.66],
      Le: [0.9, -0.7, 0],
      Lp: [-0.6, -0.4, 0.4],
      R: [0.46, 0.56, -0.28],
      Re: [0.7, 0.52, 0.3],
      Rp: [0.1, 0.1, 1],
      Rw: -0.45,
      Rc: 0.12,
    });
    K(t - to, {
      h: 1,
      pit: 0.04,
      cp: 0.02,
      cy: 0.18,
      cr: -0.18,
      yo: 0.08,
      L: [0.2, -0.42, 0.44],
      Le: [0.8, -0.4, -0.7],
      Lp: [-1, 0, 0],
      R: [0.04, 0.965, 0.22],
      Re: [1, 0, -0.2],
      Rp: [0, -0.35, 1],
      Rw: 0.05,
      Rc: 0.1,
    });
    K(t - to + 0.08, {
      h: 1,
      pit: 0.1,
      cp: 0.18,
      cy: 0.38,
      cr: -0.1,
      L: [0.24, -0.62, 0.2],
      Le: [0.6, -0.2, -1],
      Lp: [-1, 0, 0],
      R: [-0.04, 0.34, 0.9],
      Re: [1, 0.2, -0.1],
      Rp: [-0.2, -1, 0.2],
      Rw: 0.55,
      Rc: 0.2,
    });
    K(land - to, { h: 0.985, pit: 0.12, cp: 0.14, cy: 0.12, o: 0.8, L: [0.5, -0.62, 0.24], R: [0.3, -0.7, 0.4] });
    K(land - to + 0.2, { o: 0.3, h: 0.86, pit: 0.2, L: [0.42, -0.62, 0.44], R: [0.42, -0.62, 0.44] });
    this.airKeys.push(
      [to, { L: [0.1, -1, -0.1, 0.9], R: [0.12, -0.72, 0.46, 0.3] }],
      [t, { L: [0.12, -0.92, -0.26, 0.9], R: [0.13, -0.8, 0.1, 0.6] }],
      [land, { L: [0.16, -0.99, 0.12, 0.3], R: [0.16, -0.98, -0.12, 0.45] }],
    );
    this.plant('L', land, ...at(Ld, 0.1, -0.12), yh, { air: true, until: land + 0.16 });
    this.plant('R', land + 0.08, ...at(Ld, 0.28, 0.16), yh, { air: true, until: land + 0.26 });
    if (!fake) this.reach.push({ hand: 'R', act: 'swing', at: t, f: () => C, off: [0, -0.045, 0], a: t - 0.055, b: t - 0.004, c: t + 0.004, d: t + 0.05, tip: true });
    this.lastPos = at(Ld, 0.2, 0);
    this.lastYaw = yh;
    this.tLand = land;
    this.tUp = to;
    return this;
  }

  block({ t, B, H, touch = false, spread = touch ? 0.12 : 0.16, step, face, hang = 0.56, from }) {
    if (touch) {
      // jump as high as it takes to get to the ball, up to a good jump
      const up = H[2] - 0.1 - this.j('upperarm_l').y * this.body.S - 0.07 - this.armL * 0.95;
      hang = clamp(Math.sqrt((8 * Math.max(0, up)) / G), hang, 0.72);
    }
    const rise = (G * hang * hang) / 8;
    const to = t - hang * 0.47;
    const land = to + hang;
    this.manual.push([to - (step ? 0.76 : 0.42), land + 0.12]);
    const [bx, by] = B;
    const s = (this.netSide = by > 0 ? -1 : 1); // which way the net is
    const rt = s > 0 ? 1 : -1; // right hand side on the floor when facing the net
    const st = step || 0; // sideways direction they arrive from
    this.path = this.path.filter((p) => p[0] < to - 0.44);
    if (from) this.path.push([to - 0.62, ...from]);
    this.path.push([to - 0.24, bx - st * 0.34, by], [to, bx, by], [land, bx + st * 0.1, by], [land + 0.25, bx + st * 0.1, by]);
    this.head = this.head.filter((p) => p[0] < to - 0.44);
    this.turn(to - 0.4, face + (st ? st * rt * -0.45 : 0));
    this.turn(to - 0.05, face);
    this.turn(land + 0.2, face);
    const lead = st * rt > 0 ? 'R' : 'L';
    const trail = lead === 'R' ? 'L' : 'R';
    const off = (f) => (f === 'R' ? 0.19 : -0.19) * rt;
    if (st) {
      // open, cross over, close
      const fy = face - st * rt * 0.9;
      const hx = from ? from[0] + st * 0.12 : bx - st * 1.1;
      this.plant(lead, to - 0.56, hx + st * 0.3, by + 0.02 * s, face - st * rt * 0.5, { until: to - 0.38, dur: 0.2 });
      this.plant(trail, to - 0.32, bx + off(trail) - st * 0.04, by, fy * 0.6 + face * 0.4, { until: to, dur: 0.24, lift: 0.09 });
      this.plant(lead, to - 0.17, bx + off(lead) - st * 0.04, by, face, { until: to, dur: 0.21 });
    } else {
      this.plant('L', to - 0.34, bx + off('L'), by, face, { until: to, dur: 0.22 });
      this.plant('R', to - 0.2, bx + off('R'), by, face, { until: to, dur: 0.22 });
    }
    this.jumps.push({ t0: to, t1: land, rise, h0: 1.075, h1: 0.985, rec: 0.6 });
    this.pin(this.seed % 2 ? 'block' : 'block2', to, land, 0.34);
    this.keys = this.keys.filter((k) => k[0] < to - 0.4);
    const K = (dt, o) => this.keys.push([to + dt, pose('net', { run: 0, o: dt < -0.05 ? 0.75 : dt > hang ? 0.7 : 1, ...o })]);
    K(-0.34, { h: 0.9, pit: 0.16 });
    K(-0.16, { h: 0.76, pit: 0.3, cp: 0.1, ...both([0.24, 0.1, 0.48], [0.8, -1, -0.1], [-0.15, 0.1, 1], -0.1, 0.12) });
    K(0.0, { h: 1.0, pit: 0.04, cp: 0, ...both([0.16, 0.72, 0.4], [0.8, -0.5, 0.1], [-0.1, 0, 1], 0, 0.08) });
    K(hang * 0.36, { h: 1, pit: 0.06, cp: 0.1, ...both([0.05, 0.93, 0.34], [1, 0, 0.1], [-0.12, -0.35, 1], 0.12, 0.04) });
    K(hang * 0.58, { h: 1, pit: 0.1, cp: 0.12, ...both([0.05, 0.92, 0.38], [1, 0, 0.1], [-0.12, -0.45, 1], 0.2, 0.04) });
    K(hang * 0.86, { h: 1, pit: 0.06, cp: 0.04, ...both([0.22, 0.42, 0.48], [0.9, -0.7, 0], [-0.1, -0.1, 1], 0, 0.15) });
    K(hang, { h: 0.985, pit: 0.12, cp: 0.08, ...both([0.32, -0.1, 0.5], [0.9, -0.8, -0.1], [-0.2, -0.2, 1], 0, 0.2) });
    K(hang + 0.16, { h: 0.82, pit: 0.3, cp: 0.12, ...both([0.38, -0.3, 0.5], [0.9, -0.7, -0.2], [-0.4, -0.3, 0.8], 0, 0.25) });
    this.airKeys.push(
      [to, { L: [0.17, -1, -0.03, 0.9], R: [0.17, -1, -0.03, 0.9] }],
      [to + 0.14, { L: [0.17, -0.96, -0.12, 1.0], R: [0.17, -0.96, -0.12, 1.0] }],
      [land - 0.18, { L: [0.18, -0.96, 0.02, 0.8], R: [0.18, -0.95, 0.0, 0.8] }],
      [land, { L: [0.2, -0.99, 0.02, 0.35], R: [0.2, -0.99, 0.02, 0.35] }],
    );
    const lx = bx + st * 0.1;
    this.plant('L', land, lx - 0.21 * rt, by, face + 0.1, { air: true, until: land + 0.2 });
    this.plant('R', land + 0.015, lx + 0.21 * rt, by, face - 0.1, { air: true, until: land + 0.2 });
    for (const [h, k] of [
      ['L', -1],
      ['R', 1],
    ])
      this.reach.push({ hand: h, act: touch && 'block', at: t, f: () => [H[0] + k * rt * spread, H[1], H[2]], off: [0, -0.1, 0], a: to + 0.02, b: t - 0.05, c: t + 0.06, d: land - 0.06, w: 0.95 });
    this.lastPos = [lx, by];
    this.lastYaw = face;
    this.tLand = land;
    return this;
  }

  /* Forearm pass or dig. C is the ball at contact, n the way the platform faces [x, y, up]. */
  dig({ t, C, face, h = 0.8, n = [0, 0.35, 0.94], arrive, stand = 0.44, side = 0, lead = 0.32, hold = 0.2, pit = 0.46, cp = 0.26, w = 0.58, kneel, after = 'ready', move = true }) {
    const f = [Math.sin(face), -Math.cos(face)];
    const r = [-f[1], f[0]].map((q) => -q);
    const spot = [C[0] - f[0] * stand - r[0] * side, C[1] - f[1] * stand - r[1] * side];
    if (move) {
      this.path = this.path.filter((p) => p[0] < t - 0.12);
      this.path.push([arrive || t - 0.12, ...spot], [t + hold, spot[0] + f[0] * 0.05, spot[1] + f[1] * 0.05]);
      this.turn(arrive || t - 0.15, face);
      this.turn(t + hold, face);
    }
    this.keys = this.keys.filter((k) => k[0] < t - lead || k[0] > t + hold + 0.3);
    const arms = both([-0.16, -0.62, 0.76], [0.7, -0.9, 0], [-0.55, 0.8, 0.2], 0.1, 0.55);
    this.keys.push(
      [t - lead, pose('receive', { h: mix(0.87, h, 0.5), w })],
      [t - 0.1, pose('receive', { h: h - 0.03, pit: pit + 0.04, cp, w, run: 0, ...arms })],
      [t, pose('receive', { h, pit, cp, w, run: 0, ...arms })],
      [t + 0.14, pose('receive', { h: h + 0.09, pit: pit - 0.12, cp: cp - 0.05, w, run: 0, ...arms })],
      [t + hold + 0.12, pose('receive', { h: h + 0.08, w, run: 0.4 })],
    );
    const N = V(n[0], n[2], -n[1]).normalize();
    for (const [hd, k] of [
      ['L', -1],
      ['R', 1],
    ])
      this.reach.push({ hand: hd, act: 'pass', at: t, plat: { C, N, k, f: V(f[0], 0, -f[1]) }, a: t - lead * 0.9, b: t - 0.1, c: t + 0.05, d: t + hold + 0.05, follow: t });
    return this;
  }

  /* Down on the floor for a ball, from `plan` in floorwork.js. The runner underneath goes the same way. */
  fall(m) {
    this.falls.push(m);
    this.path = this.path.filter((p) => p[0] < m.a - 0.02);
    this.path.push(...m.path);
    this.head = this.head.filter((p) => p[0] < m.a - 0.02);
    this.turn(m.a, m.aim);
    this.turn(m.t + 0.3, m.aim);
    this.turn(m.b - 0.15, m.face(m.b));
    this.turn(m.b + m.out, m.face(m.b));
    this.keys = this.keys.filter((k) => k[0] < m.a - 0.2);
    this.key(m.a, 'low', { h: 0.76 }).key(m.b - 0.1, 'stand', { h: 0.94 }).key(m.b + m.out, 'ready', { h: 0.92 });
    this.firm = [...(this.firm || []), [m.a - 0.05, m.b + 0.1]];
    return this;
  }
  /* A hop on the spot, for joy: the knees give before and after, and the whole body leaves the floor in between. */
  hop(t0, T, how) {
    this.hops.push([t0, T]);
    this.key(t0 - 0.13, how, { h: 0.9, run: 0.2 }).key(t0 + T * 0.3, how, { h: 1.0, run: 0.2 }).key(t0 + T * 0.8, how, { h: 0.97, run: 0.2 }).key(t0 + T + 0.07, how, { h: 0.9, run: 0.2 });
    return this;
  }
  bakeHops(N) {
    const { idx } = this.body;
    const f = this.frames;
    const feet = ['foot_l', 'ball_l', 'foot_r', 'ball_r'].map((b) => idx[b]);
    const tip = new THREE.Quaternion();
    const q = new THREE.Quaternion();
    for (const [a, T] of this.hops)
      for (let n = Math.max(0, Math.ceil((a - this.t0) * FPS)); n < Math.min(N, (a + T - this.t0) * FPS); n++) {
        const u = this.t0 + n / FPS - a;
        const up = (G / 2) * u * (T - u);
        const o = n * this.nb * 7;
        for (let b = 0; b < this.nb; b++) f[o + b * 7 + 1] += up;
        tip.setFromAxisAngle(V(1, 0, 0), 0.62 * Math.sin((Math.PI * u) / T)); // toes point once they are off the floor
        for (const b of feet) { const c = o + b * 7 + 3; q.set(f[c], f[c + 1], f[c + 2], f[c + 3]).multiply(tip); f[c] = q.x; f[c + 1] = q.y; f[c + 2] = q.z; f[c + 3] = q.w; }
      }
  }

  /* Overhand set. C is the ball in the hands, to is where it goes. */
  set({ t, C, to, face, arrive, h = 0.93, hold = 0.34 }) {
    const f = [Math.sin(face), -Math.cos(face)];
    const spot = [C[0] - f[0] * 0.13, C[1] - f[1] * 0.13];
    this.path = this.path.filter((p) => p[0] < t - 0.2);
    this.path.push([arrive || t - 0.3, ...spot], [t + 0.25, spot[0] + f[0] * 0.04, spot[1] + f[1] * 0.04]);
    this.turn(arrive || t - 0.3, face);
    this.turn(t + 0.3, face);
    this.keys = this.keys.filter((k) => k[0] < t - 0.55);
    const H = (o) => pose('hands', { run: 0, ...o });
    this.keys.push(
      [t - 0.5, H({ h: 0.95, run: 0.5 })],
      [t - 0.16, H({ h: h - 0.035, pit: 0.1, cp: -0.04 })],
      [t - 0.02, H({ h: h + 0.02, cp: -0.08 })],
      [t + 0.12, H({ h: 1.03, pit: 0.0, cp: -0.04, ...both([0.1, 0.9, 0.4], [1, -0.2, 0.1], [-0.35, 0.1, 0.9], 0.15, 0.1) })],
      [t + hold, H({ h: 1.0, ...both([0.12, 0.86, 0.44], [1, -0.2, 0.1], [-0.3, 0, 0.9], 0.45, 0.12) })],
      [t + hold + 0.3, pose('ready', { h: 0.93, pit: 0.2 })],
    );
    const d = V(to[0] - C[0], 0, -(to[1] - C[1]));
    d.setY(Math.max(1.6, d.length() * 1.3)).normalize(); // arms finish high, whatever way the ball goes
    for (const [hd, k] of [
      ['L', -1],
      ['R', 1],
    ])
      this.reach.push({ hand: hd, act: 'set', at: t, set: { C, k, f: V(f[0], 0, -f[1]), d, t }, a: t - 0.32, b: t - 0.1, c: t + 0.1, d: t + 0.26 });
    return this;
  }

  /* ------------------------------------------------------------------ */
  /* the planned floor path, sampled, before anyone gives way */
  plan(t0, dt, K) {
    const u = this.path.filter((p, i, l) => i === l.length - 1 || l[i + 1][0] - p[0] > 1e-3);
    const X = pchip(
      u.map((p) => p[0]),
      u.map((p) => p[1]),
    );
    const Y = pchip(
      u.map((p) => p[0]),
      u.map((p) => p[2]),
    );
    return Array.from({ length: K }, (_, k) => [X(t0 + k * dt), Y(t0 + k * dt)]);
  }
  bake(t0, t1, ballAt, look) {
    const { J, idx, S } = this.body;
    const N = Math.round((t1 - t0) * FPS) + 1;
    const nb = J.length;
    const PAD = 60;
    this.path.sort((a, b) => a[0] - b[0]);
    this.keys.sort((a, b) => a[0] - b[0]);
    this.head.sort((a, b) => a[0] - b[0]);
    const uniq = (l) => l.filter((p, i) => i === l.length - 1 || l[i + 1][0] - p[0] > 1e-3);
    const pa = uniq(this.path);
    const X_ = pchip(
      pa.map((p) => p[0]),
      pa.map((p) => p[1]),
    );
    const Y_ = pchip(
      pa.map((p) => p[0]),
      pa.map((p) => p[2]),
    );
    const hd = uniq(this.head);
    const H_ = pchip(
      hd.map((p) => p[0]),
      hd.map((p) => p[1]),
    );
    const ks = uniq(this.keys.length ? this.keys : [[t0, pose('stand')]]);
    const kt = ks.map((k) => k[0]);
    const kv = ks.map((k) => flat(k[1]));
    const chan = CH.map((_, c) =>
      pchip(
        kt,
        kv.map((v) => v[c]),
      ),
    );
    // how the ball comes in and leaves at each touch: that is what the hands give way to
    for (const r of this.reach) {
      if (!r.act) continue;
      const v = (u) => ballAt(r.at + u + 0.01).clone().sub(ballAt(r.at + u - 0.01)).multiplyScalar(50);
      const [vin, out] = [v(-0.015), v(0.015)];
      r.dir = vin.clone().normalize();
      r.k = r.act === 'swing' ? clamp(out.length() / 17, 0.3, 1.1) : clamp(vin.length() / 16, 0.2, 1.25);
    }
    const inAir = (t) => this.jumps.find((j) => t > j.t0 && t < j.t1);
    const isManual = (t) => this.manual.some(([a, b]) => t >= a && t <= b);
    /* where they go and which way they face, eased the way a body with weight would */
    const NP = N + 2 * PAD;
    const tOf = (n) => t0 + (n - PAD) / FPS;
    const gauss = (src, sg, vary) => {
      const o = new Float32Array(src.length);
      for (let n = 0; n < src.length; n++) {
        const s = vary ? vary[n] : sg;
        if (s < 0.4) {
          o[n] = src[n];
          continue;
        }
        const r = Math.ceil(s * 2.6);
        let [a, w] = [0, 0];
        for (let k = -r; k <= r; k++) {
          const g = Math.exp(-(k * k) / (2 * s * s));
          a += src[clamp(n + k, 0, src.length - 1)] * g;
          w += g;
        }
        o[n] = a / w;
      }
      return o;
    };
    const mk = (f) => {
      const o = new Float32Array(NP);
      for (let n = 0; n < NP; n++) o[n] = f(tOf(n));
      return o;
    };
    const man = gauss(
      mk((t) => (this.manual.some(([a, b]) => t >= a - 0.1 && t <= b + 0.05) || this.firm?.some(([a, b]) => t >= a && t <= b) ? 1 : 0)),
      5,
    );
    const soft = man.map((m) => mix(6.5, 1.6, m));
    const nud = (c) => (t) => {
      const N_ = this.nudge;
      if (!N_) return 0;
      const x = clamp((t - N_.t0) / N_.dt, 0, N_.off.length - 1.001);
      const i = Math.floor(x);
      return mix(N_.off[i][c], N_.off[i + 1][c], x - i);
    };
    const [n0, n1] = [nud(0), nud(1)];
    const PX = gauss(
      mk((t) => X_(t) + n0(t)),
      0,
      soft,
    );
    const PY = gauss(
      mk((t) => Y_(t) + n1(t)),
      0,
      soft,
    );
    const vel = (n) => {
      const [a, b] = [Math.max(0, n - 3), Math.min(NP - 1, n + 3)];
      return [((PX[b] - PX[a]) / (b - a)) * FPS, ((PY[b] - PY[a]) / (b - a)) * FPS];
    };
    let HD = mk(H_);
    {
      let last = 0;
      for (let n = 0; n < NP; n++) {
        const [vx, vy] = vel(n);
        const sp = Math.hypot(vx, vy);
        const k = smooth((sp - 2.1) / 1.5) * (1 - man[n]);
        if (sp > 0.4) {
          let d = yawOf(vx, vy) - HD[n];
          while (d - last > Math.PI) d -= 2 * Math.PI;
          while (d - last < -Math.PI) d += 2 * Math.PI;
          if (k < 0.02) {
            while (d > Math.PI) d -= 2 * Math.PI;
            while (d < -Math.PI) d += 2 * Math.PI;
          }
          last = d;
          HD[n] += d * k;
        }
      }
      HD = gauss(
        HD,
        0,
        man.map((m) => mix(6, 1.5, m)),
      );
    } // nobody sprints sideways: hips turn to run
    const lerpA = (A) => (t) => {
      const x = clamp((t - t0) * FPS + PAD, 0, NP - 1.001);
      const i = Math.floor(x);
      return A[i] + (A[i + 1] - A[i]) * (x - i);
    };
    const X = lerpA(PX);
    const Y = lerpA(PY);
    const H = lerpA(HD);
    const speed = (t) => Math.hypot(X(t + 0.04) - X(t - 0.04), Y(t + 0.04) - Y(t - 0.04)) / 0.08;
    /* the volleyball poses, rounded off so nothing starts or stops dead */
    const KP = chan.map((f, c) => gauss(mk(f), c >= 9 ? 1.9 : 2.3));
    const poseAt = (t) => {
      const x = clamp((t - t0) * FPS + PAD, 0, NP - 1.001);
      const i = Math.floor(x);
      const u = x - i;
      return unflat(KP.map((A) => A[i] + (A[i + 1] - A[i]) * u));
    };
    /* the recorded movement that suits it */
    for (const p of this.pins) {
      const land = p.map[p.map.length - 1][0];
      let e = land + 0.2;
      while (e < land + 0.9 && speed(e + 0.12) < 0.6) e += 0.05;
      p.b = e;
    }
    const M = match(t0 - 0.6, t1, (t) => ({ x: X(t) / S, y: Y(t) / S, yaw: H(t), h: 1 + (poseAt(t).h - 1) * 0.8 * poseAt(t).o }), this.pins, { seed: this.seed });
    this.M = M;
    const B = new Float32Array(N * NC);
    {
      const o = new Float32Array(NC);
      for (let n = 0; n < N; n++) {
        sample(M, t0 + n / FPS, o);
        B.set(o, n * NC);
      }
    }
    const AV = new Float32Array(N * 27);
    {
      const R = 22;
      const ps = new Float64Array(N + 1);
      for (let c = 0; c < 27; c++) {
        for (let n = 0; n < N; n++) ps[n + 1] = ps[n] + B[n * NC + c];
        for (let n = 0; n < N; n++) {
          const [a, b] = [Math.max(0, n - R), Math.min(N, n + R + 1)];
          AV[n * 27 + c] = (ps[b] - ps[a]) / (b - a);
        }
      }
    }
    const blend = (n, t) => {
      // one frame: recorded movement, with the volleyball pose laid over it and the live detail kept
      const k = poseAt(t);
      const sp = speed(t);
      const O = clamp(k.o * (1 - clamp(k.run) * smooth((sp - 1.0) / 1.7)));
      const p = { O, w: k.w, run: k.run, Lc: mix(0.42, k.Lc, O), Rc: mix(0.42, k.Rc, O) };
      const kr = 0.2 + 0.8 * clamp(k.run);
      const b = n * NC;
      const a = n * 27;
      const one = (key, c, keep) => mix(B[b + c], key + keep * (B[b + c] - AV[a + c]), O);
      for (const [nm, c] of [
        ['h', 0],
        ['pit', 1],
        ['rol', 2],
        ['yo', 3],
        ['cp', 4],
        ['cy', 5],
        ['cr', 6],
      ])
        p[nm] = one(k[nm], c, 0.85 * kr);
      for (const [nm, c] of [
        ['L', M_.L],
        ['Le', M_.Le],
        ['Lp', M_.Lp],
        ['R', M_.R],
        ['Re', M_.Re],
        ['Rp', M_.Rp],
      ])
        p[nm] = k[nm].map((v, i) => one(v, c + i, 0.5 * kr));
      p.Lw = one(k.Lw, M_.Lw, 0.2 * kr);
      p.Rw = one(k.Rw, M_.Rw, 0.2 * kr);
      return p;
    };
    const feet = this.feet(t0, N, B, X, Y, H, inAir, isManual);
    const airT = this.airKeys.sort((a, b) => a[0] - b[0]);
    const airCh = airT.length
      ? ['L', 'R'].map((s) =>
          [0, 1, 2, 3].map((c) =>
            pchip(
              airT.map((k) => k[0]),
              airT.map((k) => k[1][s][c]),
            ),
          ),
        )
      : null;

    const out = new Float32Array(N * nb * 7);
    this.frames = out;
    this.N = N;
    this.t0 = t0;
    this.nb = nb;
    const j = (n) => J[idx[n]];
    const q = {};
    const pos = {}; // world rotation and position of each bone
    const child = (n, par) => {
      pos[n] = j(n).clone().sub(j(par)).multiplyScalar(S).applyQuaternion(q[par]).add(pos[par]);
      return pos[n];
    };
    const eul = (p, y, r) => new THREE.Quaternion().setFromEuler(new THREE.Euler(p, y, r, 'YXZ'));
    const basis = (x, y) => {
      const X_ = x.clone().normalize();
      const Z_ = X_.clone().cross(y).normalize();
      const Y_ = Z_.clone().cross(X_);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X_, Y_, Z_));
    };
    // rest frames
    const rest = {};
    for (const s of ['l', 'r']) {
      const u = j('lowerarm_' + s)
        .clone()
        .sub(j('upperarm_' + s))
        .normalize();
      const f = j('hand_' + s)
        .clone()
        .sub(j('lowerarm_' + s))
        .normalize();
      const hinge = u.clone().cross(f).normalize();
      const hf = j('middle_01_' + s)
        .clone()
        .sub(j('hand_' + s))
        .normalize();
      const ac = j('index_01_' + s)
        .clone()
        .sub(j('pinky_01_' + s))
        .normalize();
      const palm = (s === 'l' ? hf.clone().cross(ac) : ac.clone().cross(hf)).normalize();
      rest['ua' + s] = basis(u, hinge).invert();
      rest['fa' + s] = basis(f, hinge).invert();
      rest['ha' + s] = basis(hf, palm).invert();
      rest['fp' + s] = basis(f, palm).invert();
      rest['u' + s] = u;
      const th = j('calf_' + s)
        .clone()
        .sub(j('thigh_' + s))
        .normalize();
      const ca = j('foot_' + s)
        .clone()
        .sub(j('calf_' + s))
        .normalize();
      rest['th' + s] = basis(th, V(1, 0, 0)).invert();
      rest['ca' + s] = basis(ca, V(1, 0, 0)).invert();
      rest['t' + s] = th;
      rest['palm' + s] = palm;
      rest['hf' + s] = hf;
      rest['ax' + s] = hf.clone().cross(palm).normalize();
      rest['fan' + s] = Math.sign(palm.clone().cross(hf).dot(j('index_01_' + s).clone().sub(j('pinky_01_' + s))));
    }
    const headQ = { y: 0, p: 0, vy: 0, vp: 0, init: false };
    let lean = V(0, 0, 0);
    const grip = 0.075 * S;
    const noise = (t, k) => Math.sin(t * 1.7 + this.seed * 3.1 + k) * 0.6 + Math.sin(t * 2.9 + this.seed * 1.7 + k * 2.3) * 0.4;
    const need = new Float32Array(N);
    let give = need;
    for (const pass of [0, 1]) {
      lean = V(0, 0, 0);
      headQ.init = false;
      this.drag = 0;
      this.drags = [];
      for (let n = 0; n < N; n++) {
        const t = t0 + n / FPS;
        const p = blend(n, t);
        const yaw = H(t);
        const air = inAir(t);
        const sp = speed(t);
        const fwd = V(Math.sin(yaw), 0, Math.cos(yaw));
        const right = V(-Math.cos(yaw), 0, Math.sin(yaw));
        // lean into acceleration and speed
        const e = 0.09;
        const ax = (X(t + e) - 2 * X(t) + X(t - e)) / (e * e);
        const ay = (Y(t + e) - 2 * Y(t) + Y(t - e)) / (e * e);
        const vx = (X(t + e) - X(t - e)) / (2 * e);
        const vy = (Y(t + e) - Y(t - e)) / (2 * e);
        const lk = 0.1 + 0.32 * p.O;
        const want = V(clamp(ax / G, -0.5, 0.5) * lk + vx * 0.02 * p.O, 0, -(clamp(ay / G, -0.5, 0.5) * lk + vy * 0.02 * p.O));
        lean.lerp(air ? V(0, 0, 0) : want, 0.16);
        const ff = 0;
        const stride = 0;
        const fw = feet[n];
        // hips
        const hipStand = this.hip;
        let hy;
        if (air) {
          const u = t - air.t0;
          const T = air.t1 - air.t0;
          const v = (G * T) / 2 + ((air.h1 - air.h0) * hipStand) / T;
          hy = air.h0 * hipStand + v * u - (G / 2) * u * u;
        } else {
          hy = p.h * hipStand - 0.03 * ff + 0.018 * ff * Math.abs(stride);
          const hAt = (q) => blend(clamp(Math.round((q - t0) * FPS), 0, N - 1), q).h * hipStand;
          for (const J_ of this.jumps) {
            const Tj = J_.t1 - J_.t0;
            const up = (G * Tj) / 2 + ((J_.h1 - J_.h0) * hipStand) / Tj;
            const dn = G * Tj - up;
            const top = J_.h0 * hipStand;
            if (t <= J_.t0 && t > J_.t0 - 0.5) {
              if (J_.low === undefined) {
                J_.low = Math.min(hAt(J_.t0 - 0.17), top - 0.13);
                J_.push = clamp((2 * (top - J_.low)) / up, 0.08, 0.3);
                J_.low = top - (up * J_.push) / 2;
              }
              const s0 = J_.t0 - J_.push;
              if (t > s0) {
                const q = t - s0;
                hy = J_.low + (up / (2 * J_.push)) * q * q;
              } else hy = mix(hy, J_.low, smooth((t - s0 + 0.16) / 0.16));
            } // legs drive the body up to take-off speed
            if (t >= J_.t1 && t < J_.t1 + 0.9) {
              if (J_.off === undefined) J_.off = J_.h1 * hipStand - hAt(J_.t1);
              const q = t - J_.t1;
              const w = 9.5;
              hy = Math.max(0.6 * hipStand, hy + (J_.off + (-dn * 0.92 + w * J_.off) * q) * Math.exp(-w * q));
            }
          } // and soak up the landing
        }
        const idle = air ? 0 : 1 - clamp(sp / 1.2);
        const hipP = world(X(t), Y(t), hy);
        hipP.addScaledVector(right, idle * 0.008 * noise(t * 0.8, 1));
        if (pass) hipP.y -= give[n];
        const pitL = lean.dot(fwd);
        const rolL = lean.dot(right);
        q.pelvis = eul(p.pit + pitL * 0.7 + 0.1 * ff, yaw + p.yo + 0.16 * ff * -stride, p.rol + rolL * 0.6 + 0);
        // reach: plant heels lift before the hips have to drop
        const hipsPos = (hp) => {
          pos.pelvis = hp.clone();
          for (const s of ['l', 'r']) child('thigh_' + s, 'pelvis');
        };
        const place = {};
        const legMax = (this.leg[0] + this.leg[1]) * 0.997;
        const footOf = (s, f) => {
          const R = eul(f.pitch, f.yaw, 0);
          const ank = j('foot_' + s)
            .clone()
            .sub(j('ball_' + s))
            .multiplyScalar(S)
            .applyQuaternion(R)
            .add(f.p)
            .add(V(0, j('ball_' + s).y * S, 0));
          return { R, ank };
        };
        hipsPos(hipP);
        if (!air) {
          let sunk = 0;
          for (let it = 0; it < 4; it++) {
            let drop = 0;
            for (const s of ['l', 'r']) {
              const f = { ...fw[s === 'l' ? 'L' : 'R'] };
              let o = footOf(s, f);
              let g = 0;
              if (!f.down) {
                const d = o.ank.clone().sub(pos['thigh_' + s]);
                if (d.length() > legMax) o.ank.copy(pos['thigh_' + s]).add(d.setLength(legMax));
                place[s] = { ...o, f };
                continue;
              }
              while (o.ank.distanceTo(pos['thigh_' + s]) > legMax && g < 18) {
                f.pitch += 0.055;
                g++;
                o = footOf(s, f);
                if (f.pitch > 1.15) break;
              }
              const d = o.ank.distanceTo(pos['thigh_' + s]) - legMax;
              if (d > 0) drop = Math.max(drop, d * 1.05);
              place[s] = { ...o, f };
            }
            if (drop < 0.002) break;
            const room = pass ? 0.012 : Math.max(0, 0.13 * S - sunk);
            const take = Math.min(drop, room);
            sunk += take;
            place.sunk = sunk;
            hipP.y -= take;
            hipsPos(hipP);
            if (take < drop) {
              for (const s of ['l', 'r']) {
                const o = place[s];
                if (!o.f.down) continue;
                const d = o.ank.clone().sub(pos['thigh_' + s]);
                if (d.length() > legMax) {
                  const flat_ = Math.sqrt(Math.max(0.01, legMax * legMax - d.y * d.y));
                  const hl = Math.hypot(d.x, d.z) || 1;
                  this.drag = Math.max(this.drag || 0, hl - flat_);
                  if (hl - flat_ > 0.03) this.drags.push(t);
                  o.ank.x = pos['thigh_' + s].x + (d.x / hl) * flat_;
                  o.ank.z = pos['thigh_' + s].z + (d.z / hl) * flat_;
                }
              }
              break;
            }
          }
        } else {
          for (const [s, k, i] of [
            ['l', -1, 0],
            ['r', 1, 1],
          ]) {
            const [lat, dn, fd, pt] = airCh[i].map((f) => f(t));
            const R = eul(pt, yaw + p.yo + 0.12 * -k, 0);
            const a = hipP
              .clone()
              .addScaledVector(right, k * lat * S)
              .addScaledVector(fwd, fd * S * 0.9);
            a.y += dn * (this.leg[0] + this.leg[1]) * 0.985;
            {
              const am = air.rec ?? 0.35;
              const c = n * NC + (s === 'l' ? M_.fL : M_.fR);
              const Rm = eul(B[c + 4], yaw + B[c + 3], 0);
              const m = j('foot_' + s)
                .clone()
                .sub(j('ball_' + s))
                .multiplyScalar(S)
                .applyQuaternion(Rm)
                .add(hipP)
                .addScaledVector(right, -B[c] * S)
                .addScaledVector(fwd, B[c + 2] * S);
              m.y += (B[c + 1] + j('ball_' + s).y - B[n * NC] * j('pelvis').y) * S;
              const mx = m.clone().sub(pos['thigh_' + s]);
              if (mx.length() > legMax) m.copy(pos['thigh_' + s]).add(mx.setLength(legMax));
              a.lerp(m, am);
              R.slerp(Rm, am);
            }
            // hand over from, and to, the floor
            const land = clamp(1 - (air.t1 - t) / 0.09);
            const go = clamp(1 - (t - air.t0) / 0.07);
            const g = Math.max(land, go);
            if (g > 0) {
              const o = footOf(s, fw[s === 'l' ? 'L' : 'R']);
              a.lerp(o.ank, smooth(g));
              R.slerp(o.R, smooth(g));
            }
            place[s] = { R, ank: a, f: { pitch: pt, yaw } };
          }
        }
        if (!pass) {
          need[n] = air ? 0 : place.sunk || 0;
          continue;
        }
        // spine and chest
        const ch = eul(p.cp + pitL * 0.4, p.cy + 0.34 * ff * stride - 0, p.cr - rolL * 0.3);
        const id = new THREE.Quaternion();
        child('spine_01', 'pelvis');
        q.spine_01 = q.pelvis.clone().multiply(id.clone().slerp(ch, 0.3));
        child('spine_02', 'spine_01');
        q.spine_02 = q.pelvis.clone().multiply(id.clone().slerp(ch, 0.62));
        child('spine_03', 'spine_02');
        q.spine_03 = q.pelvis.clone().multiply(ch);
        const chest = q.spine_03;
        child('neck_01', 'spine_03');
        // head follows what it is looking at, with a little lag
        const target = look ? look(this, t) : ballAt(t);
        const local = target
          .clone()
          .sub(pos.neck_01.clone().add(V(0, 0.16, 0)))
          .applyQuaternion(chest.clone().invert());
        let ty = clamp(Math.atan2(local.x, Math.max(0.05, local.z)), -1.15, 1.15);
        if (local.z < 0) ty = Math.sign(local.x) * 1.15;
        const tp = clamp(-Math.atan2(local.y, Math.hypot(local.x, local.z)), -0.95, 0.75);
        if (!headQ.init) {
          headQ.y = ty;
          headQ.p = tp;
          headQ.init = true;
        }
        const kh = 190;
        const dh = 2 * Math.sqrt(kh) * 0.9;
        headQ.vy += ((ty - headQ.y) * kh - headQ.vy * dh) / FPS;
        headQ.vp += ((tp - headQ.p) * kh - headQ.vp * dh) / FPS;
        headQ.y += headQ.vy / FPS;
        headQ.p += headQ.vp / FPS;
        q.neck_01 = chest.clone().multiply(eul(headQ.p * 0.42, headQ.y * 0.42, 0));
        child('head', 'neck_01');
        q.head = chest.clone().multiply(eul(headQ.p * 0.92, headQ.y * 0.95, 0));
        // arms
        for (const [s, k, A] of [
          ['l', 1, 'L'],
          ['r', -1, 'R'],
        ]) {
          const vec = (a) => V(a[0] * k, a[1], a[2]);
          let hnd = vec(p[A]);
          let el = vec(p[A + 'e']);
          let palm = vec(p[A + 'p']);
          if (hnd.length() > 0.995) hnd.setLength(0.995);
          const elev = clamp(hnd.y, -1, 1);
          const cl = eul(0, 0, k * (Math.max(0, elev) * 0.42 + 0.02)).premultiply(eul(0, -k * clamp(hnd.z, -0.6, 1) * 0.16, 0));
          q['clavicle_' + s] = chest.clone().multiply(cl);
          child('clavicle_' + s, 'spine_03');
          const sh = child('upperarm_' + s, 'clavicle_' + s);
          const hw = hnd.clone().multiplyScalar(this.armL).applyQuaternion(chest).add(sh);
          const elw = el.normalize().applyQuaternion(chest);
          const pw = palm.normalize().applyQuaternion(chest);
          let fingers = null;
          let wf = p[A + 'w'];
          let cu = p[A + 'c'];
          let spread = 0; // fingers fanned out, 0 to 1
          for (const r of this.reach) {
            if (r.hand !== A) continue;
            const w = env(t, r.a, r.b, r.c, r.d) * (r.w || 1);
            if (w <= 0) continue;
            if (r.plat) {
              // platform: wrists together, ball just above them
              const { C, N: nn } = r.plat;
              const lift = r.follow && t > r.follow ? 0.14 * smooth((t - r.follow) / 0.16) : 0;
              const c = world(C[0], C[1], C[2]);
              const mid = pos.spine_03.clone().add(V(0, 0.2 * S, 0));
              const along = c.clone().sub(mid);
              along.addScaledVector(nn, -along.dot(nn)).normalize();
              const wr = c.clone().addScaledVector(nn, -0.142).addScaledVector(along, 0.085);
              wr.addScaledVector(nn, lift);
              const lat = along.clone().cross(nn).normalize();
              const side = lat.dot(sh.clone().sub(mid)) > 0 ? 1 : -1;
              wr.addScaledVector(lat, side * 0.034).addScaledVector(r.dir, 0.055 * r.k * recoil(t - r.at, 0.045));
              hw.lerp(wr, w);
              elw.lerp(
                nn
                  .clone()
                  .multiplyScalar(-1)
                  .addScaledVector(lat, side * 0.6),
                w,
              );
              pw.lerp(
                lat
                  .clone()
                  .multiplyScalar(-side * 0.8)
                  .addScaledVector(nn, 0.6),
                w,
              );
              wf = mix(wf, 0.25, w);
              cu = mix(cu, 1.05, w); // one hand in the other
            } else if (r.set) {
              const { C, k: kk, f, d, t: tc } = r.set;
              const u = t - tc;
              const c = world(C[0], C[1], C[2]).addScaledVector(d, u > 0 ? 0.3 * smooth(u / 0.15) : 0);
              if (u < 0) c.lerp(ballAt(t), 0.75 * env(u, -0.075, -0.018, 0, 1)); // meet it early and sink with it
              const lat = f
                .clone()
                .cross(V(0, 1, 0))
                .multiplyScalar(kk); // right-hand side is +
              const palmP = c
                .clone()
                .addScaledVector(lat, 0.085)
                .addScaledVector(f, -0.045)
                .add(V(0, -0.055, 0));
              const pn = c.clone().sub(palmP).normalize();
              const fd = V(0, 1, 0).multiplyScalar(0.75).addScaledVector(f, -0.15).addScaledVector(lat, 0.28);
              fd.addScaledVector(pn, -fd.dot(pn)).normalize();
              hw.lerp(palmP.clone().addScaledVector(fd, -grip * 1.05), w);
              pw.lerp(pn, w);
              fd.addScaledVector(pn, -0.22 * env(u, -0.035, -0.008, 0.01, 0.05) + 0.6 * env(u, 0.015, 0.07, 0.13, 0.27)).normalize(); // bent back, then flicked through
              fingers = [fd, w];
              cu = mix(cu, 0.42 - 0.3 * env(u, -0.04, -0.005, 0.09, 0.3), w);
              spread = Math.max(spread, w);
              elw.lerp(
                lat
                  .clone()
                  .addScaledVector(V(0, -1, 0), 0.55)
                  .addScaledVector(f, 0.35),
                w,
              );
            } else {
              const c = r.f(t);
              const tgt = world(c[0], c[1], c[2]).add(V(0, r.off[1], 0));
              if (r.tip) {
                const d = tgt.clone().sub(sh).normalize();
                tgt.addScaledVector(d, -grip - 0.02).addScaledVector(fwd, -0.085);
              }
              hw.lerp(tgt, w);
            }
          }
          for (const r of this.reach) {
            const u = t - r.at;
            if (r.hand !== A || u < -0.4 || u > 0.5) continue;
            if (r.act === 'swing') {
              // hand open and laid back, firm at the ball, then the wrist snaps over it
              wf += r.k * (-0.42 * env(u, -0.17, -0.065, -0.034, 0.002) + 0.72 * env(u, 0.004, 0.05, 0.09, 0.3));
              cu = mix(cu, 0.1, env(u, -0.24, -0.08, 0.02, 0.09)) + r.k * (-0.3 * recoil(u, 0.012) + 0.4 * env(u, 0.05, 0.13, 0.18, 0.42));
              spread = Math.max(spread, 0.7 * env(u, -0.24, -0.08, 0.03, 0.16));
            } else if (r.act === 'block') {
              // the ball drives the hands back off the net
              const near = 1 / (1 + (hw.distanceTo(ballAt(r.at)) / 0.24) ** 4);
              const b = r.k * mix(0.35, 1, near) * recoil(u, 0.04);
              hw.addScaledVector(r.dir, 0.085 * b);
              wf -= 0.6 * b;
              cu = mix(cu, 0.04, env(u, -0.25, -0.08, 0.1, 0.3)) - 0.34 * b;
              spread = Math.max(spread, env(u, -0.3, -0.1, 0.12, 0.3));
            }
          }
          // two-bone reach
          const [u, f] = this.arm;
          const D = hw.clone().sub(sh);
          let L = D.length();
          const Lm = (u + f) * 0.998;
          if (L > Lm) {
            L = Lm;
          }
          L = Math.max(L, Math.abs(u - f) + 0.03);
          const d = D.normalize();
          let eo = elw.clone().addScaledVector(d, -elw.dot(d));
          if (eo.lengthSq() < 1e-5) eo = V(0, -1, 0).addScaledVector(d, d.y);
          eo.normalize();
          const ca = clamp((u * u + L * L - f * f) / (2 * u * L), -1, 1);
          const sa = Math.sqrt(1 - ca * ca);
          const elb = sh
            .clone()
            .addScaledVector(d, u * ca)
            .addScaledVector(eo, u * sa);
          const wri = sh.clone().addScaledVector(d, L);
          const ud = elb.clone().sub(sh).normalize();
          const fd = wri.clone().sub(elb).normalize();
          const hin = eo.clone().cross(d).normalize();
          q['upperarm_' + s] = basis(ud, hin).multiply(rest['ua' + s]);
          q['lowerarm_' + s] = basis(fd, hin).multiply(rest['fa' + s]);
          pos['lowerarm_' + s] = elb;
          pos['hand_' + s] = wri;
          const swing = new THREE.Quaternion().setFromUnitVectors(rest['u' + s].clone().applyQuaternion(q['clavicle_' + s]), ud).multiply(q['clavicle_' + s]);
          q['uparm_tw_' + s] = swing.slerp(q['upperarm_' + s], 0.4);
          pos['uparm_tw_' + s] = sh;
          let pn = pw.clone().addScaledVector(fd, -pw.dot(fd));
          if (pn.lengthSq() < 1e-4) pn = hin.clone();
          pn.normalize();
          let hdv = fd.clone().multiplyScalar(Math.cos(wf)).addScaledVector(pn, Math.sin(wf));
          if (fingers) hdv.lerp(fingers[0], fingers[1]).normalize();
          const pn2 = pw.clone().addScaledVector(hdv, -pw.dot(hdv)).normalize();
          q['hand_' + s] = basis(hdv, pn2).multiply(rest['ha' + s]);
          q['loarm_tw_' + s] = q['lowerarm_' + s].clone().slerp(basis(fd, pn).multiply(rest['fp' + s]), 0.62);
          pos['loarm_tw_' + s] = elb;
          for (const fn of ['index', 'middle', 'ring', 'pinky', 'thumb'])
            for (let i = 1; i <= 3; i++) {
              const nm = `${fn}_0${i}_${s}`;
              const par = i === 1 ? 'hand_' + s : `${fn}_0${i - 1}_${s}`;
              child(nm, par);
              const a = fn === 'thumb' ? cu * 0.25 : cu * [0, 0.75, 1.05, 0.7][i] - (i === 1 ? 0.12 : 0.05);
              q[nm] = q[par].clone();
              if (i === 1 && spread && FAN[fn]) q[nm].multiply(new THREE.Quaternion().setFromAxisAngle(rest['palm' + s], FAN[fn] * spread * rest['fan' + s]));
              q[nm].multiply(new THREE.Quaternion().setFromAxisAngle(rest['ax' + s], a));
            }
        }
        // legs
        for (const [s, k] of [
          ['l', 1],
          ['r', -1],
        ]) {
          const { R, ank, f } = place[s];
          const hp = pos['thigh_' + s];
          const [u, c] = this.leg;
          const D = ank.clone().sub(hp);
          const L = clamp(D.length(), 0.18, (u + c) * 0.999);
          const d = D.normalize();
          const kf = V(Math.sin(f.yaw), 0, Math.cos(f.yaw))
            .multiplyScalar(0.55)
            .addScaledVector(fwd, 0.45)
            .addScaledVector(right, -k * (air ? 0.06 : 0.16 + 0.12 * (1 - p.h)));
          {
            const c = n * NC + (s === 'l' ? M_.kL : M_.kR);
            const rk = V(0, 0, 0)
              .addScaledVector(right, -B[c])
              .addScaledVector(fwd, B[c + 2])
              .add(V(0, B[c + 1], 0));
            rk.addScaledVector(d, -rk.dot(d));
            if (rk.lengthSq() > 0.04) kf.normalize().lerp(rk.normalize(), 1 - 0.55 * p.O);
          }
          const kn = kf.addScaledVector(d, -kf.dot(d)).normalize();
          const ca = clamp((u * u + L * L - c * c) / (2 * u * L), -1, 1);
          const sa = Math.sqrt(1 - ca * ca);
          const knee = hp
            .clone()
            .addScaledVector(d, u * ca)
            .addScaledVector(kn, u * sa);
          const an = hp.clone().addScaledVector(d, L);
          const hin = d.clone().cross(kn).normalize().multiplyScalar(-1);
          const td = knee.clone().sub(hp).normalize();
          const cd = an.clone().sub(knee).normalize();
          q['thigh_' + s] = basis(td, hin).multiply(rest['th' + s]);
          q['calf_' + s] = basis(cd, hin).multiply(rest['ca' + s]);
          pos['calf_' + s] = knee;
          pos['foot_' + s] = an;
          q['foot_' + s] = R;
          const sw = new THREE.Quaternion().setFromUnitVectors(rest['t' + s].clone().applyQuaternion(q.pelvis), td).multiply(q.pelvis);
          q['thigh_tw_' + s] = sw.slerp(q['thigh_' + s], 0.5);
          pos['thigh_tw_' + s] = hp;
          child('ball_' + s, 'foot_' + s);
          q['ball_' + s] = R.clone().multiply(eul(-(air ? f.pitch * 0.12 : Math.max(0, f.pitch) * 0.92), 0, 0));
        }
        for (let b = 0; b < nb; b++) {
          const nm = this.body.meta.bones[b];
          const o = (n * nb + b) * 7;
          const [P_, Q_] = [pos[nm], q[nm]];
          out[o] = P_.x;
          out[o + 1] = P_.y;
          out[o + 2] = P_.z;
          out[o + 3] = Q_.x;
          out[o + 4] = Q_.y;
          out[o + 5] = Q_.z;
          out[o + 6] = Q_.w;
        }
      }
      if (!pass) {
        let a = need;
        const run_ = (f) => {
          const o = new Float32Array(N);
          for (let n = 0; n < N; n++) o[n] = f(n);
          a = o;
        };
        const box = (r) =>
          run_((n) => {
            let s = 0;
            for (let k = -r; k <= r; k++) s += a[clamp(n + k, 0, N - 1)];
            return s / (2 * r + 1);
          });
        run_((n) => {
          let m = 0;
          for (let k = -3; k <= 3; k++) m = Math.max(m, a[clamp(n + k, 0, N - 1)]);
          return m;
        });
        box(3);
        box(3);
        give = a;
      }
    }
    if (this.falls.length) lay(this, FPS);
    if (this.hops.length) this.bakeHops(N);
    this.bakeTail(N);
    this.bakeCloth(N);
    return this;
  }

  /*
   * Footfalls. The recorded movement says when each foot is down; it is pinned there and the swing between two
   * footfalls is bent to join them. Approaches, blocks and digs bring their own planned footwork.
   */
  feet(t0, N, B, X, Y, H, inAir, isManual) {
    const S = this.body.S;
    const T = (n) => t0 + n / FPS;
    const res = Array.from({ length: N }, () => ({}));
    this.steps_ = {};
    for (const [f, C0] of [
      ['L', M_.fL],
      ['R', M_.fR],
    ]) {
      const raw = [];
      for (let n = 0; n < N; n++) {
        const t = T(n);
        const y = H(t);
        const c = n * NC + C0;
        const [lx, lz] = [B[c] * S, B[c + 2] * S];
        raw.push({
          x: X(t) + lx * Math.cos(y) + lz * Math.sin(y),
          y: Y(t) + lx * Math.sin(y) - lz * Math.cos(y),
          h: B[c + 1] * S,
          yaw: y + B[c + 3],
          pitch: B[c + 4],
          on: B[c + 5] > 0.5 && !isManual(t) && !inAir(t),
        });
      }
      const plan = this.plants
        .filter((p) => p.foot === f)
        .sort((a, b) => a.t - b.t)
        .map((p) => ({ a: p.t, b: Math.max(p.until, p.t + 0.02), x: p.x, y: p.y, yaw: p.yaw, pl: p, lift0: p.t - p.dur }));
      const free = (t) => !plan.some((p) => t > p.lift0 - 0.01 && t < p.b);
      const list = [];
      for (let n = 0; n < N; n++) {
        if (!raw[n].on || !free(T(n))) continue;
        let e = n;
        while (e + 1 < N && raw[e + 1].on && free(T(e + 1))) e++;
        // stay put unless the body has moved on, then take a step
        let s = n;
        while (s <= e) {
          let m = s;
          let [sx, sy, k] = [0, 0, 0];
          while (m <= e) {
            const r = raw[m];
            if (k > 6 && Math.hypot(r.x - sx / k, r.y - sy / k) > 0.17) break;
            sx += r.x;
            sy += r.y;
            k++;
            m++;
          }
          if (k >= 3) {
            const mid = raw[Math.floor((s + m - 1) / 2)];
            list.push({ a: T(s), b: T(m - 1), x: sx / k, y: sy / k, yaw: mid.yaw, n0: s, n1: m - 1 });
          }
          s = m;
        }
        n = e;
      }
      for (const p of plan) list.push(p);
      list.sort((a, b) => a.a - b.a);
      for (let i = 1; i < list.length; i++) {
        // a landing or a planted dig runs on into the recorded stance
        const [a, b] = [list[i - 1], list[i]];
        if (a.pl && !b.pl && b.a - a.b < 0.16 && Math.hypot(a.x - b.x, a.y - b.y) < 0.32) {
          a.b = b.b;
          list.splice(i--, 1);
          continue;
        }
        if (!a.pl && !b.pl && b.a - a.b < 0.07 && Math.hypot(a.x - b.x, a.y - b.y) < 0.07) {
          a.b = b.b;
          list.splice(i--, 1);
          continue;
        }
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const need = clamp(0.12 + 0.1 * d, 0.12, 0.3);
        const gap = b.a - a.b;
        if (gap < need && d > 0.03 && !(b.pl && b.pl.air)) {
          const g = need - gap;
          const ka = b.pl ? 1 : 0.55;
          a.b = Math.max(a.a + 0.02, a.b - g * ka);
          if (!b.pl) b.a = Math.min(b.b - 0.02, b.a + g * (1 - ka));
        }
      }
      // a foot left behind by a moving body takes the running steps it is missing
      const sgn = f === 'L' ? 1 : -1;
      for (let i = 1; i < list.length && list.length < 400; i++) {
        const [a, b] = [list[i - 1], list[i]];
        if (inAir((a.b + b.a) / 2)) continue;
        const go = b.pl ? Math.max(a.b, b.lift0) : b.a - 0.2;
        if (b.pl?.air || go - a.b < 0.16 || Math.hypot(X(go) - a.x, Y(go) - a.y) < 0.62) continue;
        const room = b.a - a.b;
        const c = clamp(a.b + Math.min(0.3, room * 0.42), a.b + 0.14, b.a - 0.16);
        const hold = clamp((b.a - c) * 0.35, 0.05, 0.16);
        const [vx, vy] = [(X(c + 0.05) - X(c - 0.05)) / 0.1, (Y(c + 0.05) - Y(c - 0.05)) / 0.1];
        const y = H(c);
        const ahead = Math.min(0.1, 0.3 / (Math.hypot(vx, vy) + 0.01));
        const pl = { until: c + hold, dur: 0.26, lift: 0.07 };
        if (b.pl) b.lift0 = Math.max(b.lift0, c + hold);
        list.splice(i, 0, {
          a: c,
          b: c + hold,
          x: X(c) + vx * ahead + sgn * 0.09 * Math.cos(y) * -1,
          y: Y(c) + vy * ahead + sgn * 0.09 * Math.sin(y) * -1,
          yaw: y,
          pl,
          lift0: Math.max(a.b, c - 0.27),
        });
      }
      if (!list.length || list[0].a > t0) list.unshift({ a: t0 - 1, b: t0, x: raw[0].x, y: raw[0].y, yaw: raw[0].yaw });
      this.steps_[f] = list;
      let i = 0;
      for (let n = 0; n < N; n++) {
        const t = T(n);
        while (i + 1 < list.length && t >= list[i + 1].a) i++;
        const a = list[i];
        const b = list[i + 1];
        const r = raw[n];
        let [x, y, h, yaw, pitch, down] = [r.x, r.y, r.h, r.yaw, r.pitch, false];
        if (t <= a.b) {
          down = true;
          x = a.x;
          y = a.y;
          h = 0;
          if (a.pl) {
            yaw = a.yaw;
            const k = smooth((t - a.pl.until) / 0.25);
            pitch = mix(-0.1 * clamp(1 - (t - a.a) / 0.07), clamp(r.pitch, -0.2, 0.7), k);
          } else {
            yaw = a.yaw + clamp(r.yaw - a.yaw, -0.45, 0.45);
            pitch = r.pitch > 0 ? Math.min(r.pitch, 0.95) : Math.max(r.pitch, -0.35) * clamp((a.a + 0.12 - t) / 0.12);
          }
        } else if (b) {
          const u = clamp((t - a.b) / (b.a - a.b));
          const A = raw[clamp(Math.round((a.b - t0) * FPS), 0, N - 1)];
          const E = raw[clamp(Math.round((b.a - t0) * FPS), 0, N - 1)];
          if (a.pl || b.pl) {
            // planned swing
            const st = b.pl ? Math.max(a.b, b.lift0) : a.b;
            const w = clamp((t - st) / Math.max(0.05, b.a - st));
            const k = smoother(clamp(w * 1.03));
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            const run = clamp(d / 1.2);
            const lift = b.pl ? (b.pl.air ? 0 : b.pl.lift) : 0.05 + 0.05 * run;
            let by = b.yaw;
            while (by - a.yaw > Math.PI) by -= 2 * Math.PI;
            while (by - a.yaw < -Math.PI) by += 2 * Math.PI;
            x = mix(a.x, b.x, k);
            y = mix(a.y, b.y, k);
            yaw = mix(a.yaw, by, smooth(w));
            h = lift * Math.sin(Math.PI * Math.pow(w, 0.8)) + run * 0.13 * Math.sin(Math.PI * clamp(w * 1.35));
            pitch = (0.35 + 0.65 * run) * Math.sin(Math.PI * clamp(w * 1.6)) * (lift > 0.03 ? 1 : 0) - (0.1 + 0.12 * run + (b.pl?.heel ? 0.16 : 0)) * smooth((w - 0.6) / 0.4);
            if (b.pl?.air) {
              h = 0;
              pitch = 0.3 * (1 - w);
            }
            if (w <= 0) {
              down = true;
              h = 0;
              pitch = 0;
            }
          } else {
            const k = smoother(u);
            x = r.x + mix(a.x - A.x, b.x - E.x, k);
            y = r.y + mix(a.y - A.y, b.y - E.y, k);
            const g = Math.min(1, u * 5, (1 - u) * 5);
            h = r.h * smooth(g) + 0.012 * Math.sin(Math.PI * u);
            if (Math.hypot(b.x - a.x, b.y - a.y) > 0.12) h = Math.max(h, 0.04 * Math.sin(Math.PI * u));
          }
        } else {
          const A = raw[clamp(Math.round((a.b - t0) * FPS), 0, N - 1)];
          const k = smooth((t - a.b) / 0.3);
          x = r.x + (a.x - A.x) * (1 - k);
          y = r.y + (a.y - A.y) * (1 - k);
        }
        const wp = world(x, y, 0);
        if (pitch < 0) wp.y += -pitch * 0.13;
        wp.y += Math.max(0, h);
        res[n][f] = { p: wp, yaw, pitch, down };
      }
      // a foot on the move is off the floor, and the quicker it goes the more it clears; the last few centimetres of a swing are slowed so it lands instead of skidding
      const F_ = res.map((q) => q[f]);
      for (let n = 0; n < N; n++)
        if (!F_[n].down && !inAir(T(n))) {
          let m = n;
          while (m + 1 < N && !F_[m + 1].down && !inAir(T(m + 1))) m++;
          const nx = F_[m + 1];
          const pv = F_[n - 1];
          const len = m - n + 1;
          const K = Math.min(5, len >> 1);
          if (nx && nx.down)
            for (let k = 0; k < K; k++) {
              const q = F_[m - k];
              const w = Math.pow(1 - (k + 0.5) / K, 1.5) * 0.85;
              q.p.x = mix(q.p.x, nx.p.x, w);
              q.p.z = mix(q.p.z, nx.p.z, w);
            }
          if (pv && pv.down)
            for (let k = 0; k < Math.min(4, K); k++) {
              const q = F_[n + k];
              const w = Math.pow(1 - (k + 0.5) / 4, 1.5) * 0.7;
              q.p.x = mix(q.p.x, pv.p.x, w);
              q.p.z = mix(q.p.z, pv.p.z, w);
            }
          const v = [];
          for (let k = n; k <= m; k++) {
            const [u, w] = [F_[Math.max(0, k - 1)], F_[Math.min(N - 1, k + 1)]];
            v.push((Math.hypot(w.p.x - u.p.x, w.p.z - u.p.z) * FPS) / 2);
          }
          for (let k = n; k <= m; k++) {
            let [q, g] = [0, 0];
            for (let j = -2; j <= 2; j++) {
              const z = v[clamp(k - n + j, 0, len - 1)];
              const h_ = 3 - Math.abs(j);
              q += z * h_;
              g += h_;
            }
            const floor = 0.018 + 0.07 * smooth((q / g - 0.25) / 2.4);
            if (q / g > 0.25 && F_[k].p.y < floor) F_[k].p.y = floor;
          }
          n = m;
        }
    }
    return res;
  }

  /* Loose cloth keeps going when the hips stop: one damped spring per player. */
  bakeCloth(N) {
    const hb = this.body.idx.pelvis;
    const f = this.frames;
    const nb = this.nb;
    const out = (this.clothFrames = new Float32Array(N * 4));
    const s = [0, 0, 0];
    const v = [0, 0, 0];
    const h = 1 / FPS;
    const at = (i, k) => f[(clamp(i, 0, N - 1) * nb + hb) * 7 + k];
    for (let i = 0; i < N; i++) {
      let sp = 0;
      for (let k = 0; k < 3; k++) {
        const a = ((at(i + 2, k) - 2 * at(i, k) + at(i - 2, k)) * FPS * FPS) / 4;
        const vel = ((at(i + 1, k) - at(i - 1, k)) * FPS) / 2;
        sp += vel * vel;
        v[k] += (-170 * s[k] - 13 * v[k] - clamp(a, -30, 30) * 0.42 - vel * 0.55) * h;
        s[k] += v[k] * h;
        out[i * 4 + k] = clamp(s[k], -0.05, 0.05);
      }
      out[i * 4 + 3] = clamp(Math.sqrt(sp) / 3) * (0.6 + 0.4 * Math.sin(i * 0.37));
    }
  }
  /* The ponytail swings on its own. */
  bakeTail(N) {
    const { idx, S, tie, J } = this.body;
    const n = 7;
    const seg = 0.052 * S;
    const hb = idx.head;
    const out = new Float32Array(N * n * 7);
    this.tailN = n;
    this.tailFrames = out;
    const P = [];
    const O = [];
    const q = new THREE.Quaternion();
    const f = this.frames;
    const nb = this.nb;
    for (let i = 0; i < N; i++) {
      const o = (i * nb + hb) * 7;
      q.set(f[o + 3], f[o + 4], f[o + 5], f[o + 6]);
      const hp = V(f[o], f[o + 1], f[o + 2]);
      const rel = tie.clone().sub(J[hb]).multiplyScalar(S);
      const root = rel.clone().applyQuaternion(q).add(hp);
      const back = V(0, 0.35, -1).normalize().applyQuaternion(q);
      const skull = V(0, 0.09, 0.02).multiplyScalar(S).applyQuaternion(q).add(hp);
      const behind = V(0, 0, -1).applyQuaternion(q);
      if (!P.length)
        for (let k = 0; k < n; k++) {
          P.push(
            root
              .clone()
              .add(V(0, -k * seg, 0))
              .addScaledVector(back, 0.03),
          );
          O.push(P[k].clone());
        }
      const sub = 4;
      const h = 1 / FPS / sub;
      for (let s = 0; s < sub; s++) {
        for (let k = 1; k < n; k++) {
          const v = P[k].clone().sub(O[k]).multiplyScalar(0.975);
          O[k].copy(P[k]);
          P[k].add(v).add(V(0, -G * h * h, 0));
        }
        P[0].copy(root);
        O[0].copy(root);
        P[1].copy(root).addScaledVector(back, seg);
        for (let it = 0; it < 6; it++)
          for (let k = 1; k < n; k++) {
            const d = P[k].clone().sub(P[k - 1]);
            const L = d.length() || 1;
            const e = (L - seg) / L;
            if (k === 1) P[k].addScaledVector(d, -e);
            else {
              P[k].addScaledVector(d, -e * 0.6);
              if (k > 2) P[k - 1].addScaledVector(d, e * 0.4);
            }
            const c = P[k].clone().sub(skull);
            const cl = c.length();
            if (cl < 0.115 * S && k > 1) P[k].addScaledVector(c, (0.115 * S - cl) / cl);
            // it trails behind the tie and never wraps round to the face, however fast the head turns
            const b = d.copy(P[k]).sub(root).dot(behind);
            const least = 0.012 * S * k;
            if (b < least && k > 1) P[k].addScaledVector(behind, least - b);
          }
      }
      for (let k = 0; k < n; k++) {
        const d = (k < n - 1 ? P[k + 1].clone().sub(P[k]) : P[k].clone().sub(P[k - 1])).normalize();
        const R = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d);
        const w = (i * n + k) * 7;
        out[w] = P[k].x;
        out[w + 1] = P[k].y;
        out[w + 2] = P[k].z;
        out[w + 3] = R.x;
        out[w + 4] = R.y;
        out[w + 5] = R.z;
        out[w + 6] = R.w;
      }
    }
  }

  /* Put the skeleton where it is at time t. */
  show(t) {
    const x = clamp((t - this.t0) * FPS, 0, this.N - 1.001);
    const i = Math.floor(x);
    const u = x - i;
    const { bones, skeleton, tail, S } = this.body;
    const { x: sx, z: sz } = this.shift || NONE;
    const go = (arr, n, list, sc) => {
      for (let b = 0; b < n; b++) {
        const a = (i * n + b) * 7;
        const c = a + n * 7;
        let s = arr[a + 3] * arr[c + 3] + arr[a + 4] * arr[c + 4] + arr[a + 5] * arr[c + 5] + arr[a + 6] * arr[c + 6] < 0 ? -1 : 1;
        _p.set(mix(arr[a], arr[c], u) + sx, mix(arr[a + 1], arr[c + 1], u), mix(arr[a + 2], arr[c + 2], u) + sz);
        _q.set(mix(arr[a + 3], s * arr[c + 3], u), mix(arr[a + 4], s * arr[c + 4], u), mix(arr[a + 5], s * arr[c + 5], u), mix(arr[a + 6], s * arr[c + 6], u)).normalize();
        list[b].matrixWorld.compose(_p, _q, sc);
      }
    };
    if (this.clothFrames && this.body.cloth) {
      const c = this.clothFrames;
      const g = this.body.cloth.uSwing.value;
      g.set(mix(c[i * 4], c[i * 4 + 4], u), mix(c[i * 4 + 1], c[i * 4 + 5], u), mix(c[i * 4 + 2], c[i * 4 + 6], u), mix(c[i * 4 + 3], c[i * 4 + 7], u));
    }
    go(this.frames, this.nb, bones, _one);
    skeleton.update();
    _s.setScalar(S);
    go(this.tailFrames, this.tailN, tail.bones, _s);
    tail.skeleton.update();
    tail.band.matrix.copy(tail.bones[0].matrixWorld);
    tail.band.matrixWorld.copy(tail.band.matrix);
  }
  at(t, bone) {
    const i = clamp(Math.round((t - this.t0) * FPS), 0, this.N - 1);
    const o = (i * this.nb + this.body.idx[bone]) * 7;
    const s = this.shift || NONE;
    return V(this.frames[o] + s.x, this.frames[o + 1], this.frames[o + 2] + s.z);
  }
  rot(t, bone) {
    const i = clamp(Math.round((t - this.t0) * FPS), 0, this.N - 1);
    const o = (i * this.nb + this.body.idx[bone]) * 7;
    const f = this.frames;
    return new THREE.Quaternion(f[o + 3], f[o + 4], f[o + 5], f[o + 6]);
  }
}
const NONE = { x: 0, z: 0 }; // `shift` is how far someone is being dragged right now
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _one = new THREE.Vector3(1, 1, 1);
const _s = new THREE.Vector3();
