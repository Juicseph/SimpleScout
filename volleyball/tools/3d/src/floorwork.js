/*
 * Going to the floor for a ball: a dive that ends in a roll, or a flat dive (a sprawl) and getting up from it.
 *
 * The rolls and the getting up are recordings (Carnegie Mellon's public library), used whole, because the upright poses in
 * anim.js have no meaning on the floor. The library has no flat dive, so that one is made: the runner stretches out into the
 * pose the recorded get-up starts from. Either way the arms are then bent to meet the ball where the file says it was.
 */
import * as THREE from 'three';
import { db } from './motion.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (u) => ((u = clamp(u)), u * u * (3 - 2 * u));
const env = (t, a, b, c, d) => (t <= a || t >= d ? 0 : t < b ? smooth((t - a) / (b - a)) : t <= c ? 1 : 1 - smooth((t - c) / (d - c)));
const UP = V(0, 1, 0);
const world = (x, y, h = 0) => V(x - 4.5, h, -y);

/* hit: seconds into the recording when the ball is met. up: when they are on their feet. rate: how much quicker than recorded. */
const MOVES = {
  roll: { clip: 'roll', hit: 0.42, up: 1.86, rate: 1, arms: 2 },
  roll2: { clip: 'roll2', hit: 0.4, up: 2.2, rate: 1.12, arms: 2 },
  sprawl: { clip: 'up', up: 3.55, rate: 2.05, arms: 1 },
  sprawl2: { clip: 'up2', up: 3.7, rate: 2.15, arms: 1 },
};
const LIE = 0.42; // seconds flat on the floor before getting up
const SLIDE = 0.42; // metres slid after the ball is met
const REACH = 1.12; // hips to ball in a flat dive, on the floor
export const FALLS = Object.keys(MOVES);
/* Seconds from the ball until they can play again. */
export const downFor = (kind) => {
  const m = MOVES[kind];
  return (m.hit !== undefined ? (m.up - m.hit) / m.rate : LIE + m.up / m.rate) + 0.1;
};

const at = (c, u) => {
  const x = clamp(u / c.dt, 0, c.f.length - 1.001);
  const i = Math.floor(x);
  const [a, b, k] = [c.f[i], c.f[i + 1], x - i];
  return { p: a.p.clone().lerp(b.p, k), q: a.q.map((q, j) => q.clone().slerp(b.q[j], k)), yaw: a.yaw + (b.yaw - a.yaw) * k };
};
// The same moment in a mirror: left and right change places.
const flip = (f, bones) => {
  const m = (q) => new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
  const other = bones.map((b) => bones.indexOf(b.replace(/_(l|r)$/, (_, s) => (s === 'l' ? '_r' : '_l'))));
  return { p: V(-f.p.x, f.p.y, f.p.z), q: f.q.map((_, i) => m(f.q[other[i]])), yaw: -f.yaw };
};

/*
 * Plans one. t: when the ball is met, at C [x, y, height]. from: where they are [x, y]. start: when they can leave.
 * Gives the way their hips travel, so the runner underneath is in the same place, and which way they end up facing.
 */
export function plan({ kind, t, C, from, start, S, mir = false }) {
  const mv = MOVES[kind];
  const clip = db().floor.get(mv.clip);
  const get = (u) => (mir ? flip(at(clip, u), clip.bones) : at(clip, u));
  const far = Math.hypot(C[0] - from[0], C[1] - from[1]) || 1;
  const d = [(C[0] - from[0]) / far, (C[1] - from[1]) / far];
  const dir = V(d[0], 0, -d[1]);
  const aim = Math.atan2(dir.x, dir.z);
  const W = world(C[0], C[1], 0);
  let hips; // (t) => hips on the floor plan, and height
  let turn; // how far the recording is turned
  let clipAt; // (t) => seconds into the recording
  let [a, b] = [0, 0];
  if (mv.hit !== undefined) {
    const lead = Math.max(0.2, Math.min(mv.hit - 0.03, t - start, (far - 0.78 * S) / 3.6)); // no further back than where they are
    clipAt = (x) => mv.hit + (x - t) * (x < t ? 1 : mv.rate);
    const [p0, p1, p2] = [get(mv.hit - lead).p, get(mv.hit).p, get(mv.hit + 0.5).p];
    turn = aim - Math.atan2(p2.x - p0.x, p2.z - p0.z);
    const R = new THREE.Quaternion().setFromAxisAngle(UP, turn);
    // bent double and running, the hands are out in front of the hips
    const hit = W.clone().addScaledVector(dir, -0.78 * S);
    hips = (x) => {
      const p = get(clipAt(x)).p.clone().sub(p1).applyQuaternion(R).multiplyScalar(S);
      return p.setY(get(clipAt(x)).p.y * S).add(hit);
    };
    [a, b] = [t - lead, t + (mv.up - mv.hit) / mv.rate];
  } else {
    const lead = clamp(t - start, 0.24, 0.44);
    const g = get(0);
    // the way they lie: hips to head
    const ix = (n) => clip.bones.indexOf(n);
    const back = UP.clone().applyQuaternion(g.q[0].clone().multiply(g.q[ix('spine_01')]).multiply(g.q[ix('spine_02')]).multiply(g.q[ix('spine_03')]));
    turn = aim - Math.atan2(back.x, back.z);
    const R = new THREE.Quaternion().setFromAxisAngle(UP, turn);
    clipAt = (x) => Math.max(0, x - t - LIE) * mv.rate;
    const hit = W.clone().addScaledVector(dir, -REACH * S);
    const p0 = g.p.clone();
    const fly = Math.min(3.1 * lead, Math.max(0.1, far - REACH * S));
    hips = (x) => {
      const u = x - t;
      const s = u < 0 ? (fly * u) / lead : SLIDE * (1 - (1 - clamp(u / LIE)) ** 2.4);
      const c = get(clipAt(x)).p;
      const p = c.clone().sub(p0).applyQuaternion(R).multiplyScalar(S);
      return p
        .setY(c.y * S)
        .add(hit)
        .addScaledVector(dir, s);
    };
    [a, b] = [t - lead, t + LIE + mv.up / mv.rate];
  }
  const face = (x) => get(clipAt(x)).yaw + turn;
  const path = [];
  for (let x = a; x < b; x += 0.06) {
    const p = hips(x);
    path.push([x, p.x + 4.5, -p.z]);
  }
  const p = hips(b);
  path.push([b, p.x + 4.5, -p.z]);
  const lie = mv.hit === undefined;
  // which arm goes for it: the one on the ball's side as they lie
  const hand = mir ? 'l' : 'r';
  return {
    kind,
    t,
    C,
    S,
    a,
    b,
    dir,
    aim,
    turn,
    get,
    clipAt,
    hips,
    face,
    path,
    lie,
    arms: mv.arms,
    hand,
    bones: clip.bones,
    in: lie ? Math.max(0.24, t - a) : 0.2,
    out: 0.34,
  };
}

/* What keeps the body on top of the floor: how thick it is around each joint, for a body of scale 1. */
const THICK = {
  pelvis: 0.105,
  spine_03: 0.125,
  head: 0.1,
  calf_l: 0.055,
  calf_r: 0.055,
  foot_l: 0.055,
  foot_r: 0.055,
  ball_l: 0.018,
  ball_r: 0.018,
  hand_l: 0.028,
  hand_r: 0.028,
  lowerarm_l: 0.045,
  lowerarm_r: 0.045,
  upperarm_l: 0.06,
  upperarm_r: 0.06,
  thigh_l: 0.09,
  thigh_r: 0.09,
};

/* Lays the planned falls over an actor's finished frames. */
export function lay(actor, FPS) {
  const { body, falls, frames: out, N, nb, t0 } = actor;
  const { idx, J, S, meta } = body;
  const names = meta.bones;
  const parent = names.map((n) => (idx[meta.parents[n]] === undefined ? -1 : idx[meta.parents[n]]));
  const order = [];
  const seen = new Set();
  const visit = (i) => {
    if (seen.has(i)) return;
    if (parent[i] >= 0) visit(parent[i]);
    seen.add(i);
    order.push(i);
  };
  names.forEach((_, i) => visit(i));
  const off = names.map((_, i) => (parent[i] < 0 ? V(0, 0, 0) : J[i].clone().sub(J[parent[i]]).multiplyScalar(S)));
  const j = (n) => J[idx[n]];
  const basis = (x, y) => {
    const X = x.clone().normalize();
    const Z = X.clone().cross(y).normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Z.clone().cross(X), Z));
  };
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
    const hin = u.clone().cross(f).normalize();
    const hf = j('middle_01_' + s)
      .clone()
      .sub(j('hand_' + s))
      .normalize();
    const ac = j('index_01_' + s)
      .clone()
      .sub(j('pinky_01_' + s))
      .normalize();
    const palm = (s === 'l' ? hf.clone().cross(ac) : ac.clone().cross(hf)).normalize();
    rest[s] = {
      u,
      f,
      ua: basis(u, hin).invert(),
      fa: basis(f, hin).invert(),
      ha: basis(hf, palm).invert(),
      th: j('calf_' + s)
        .clone()
        .sub(j('thigh_' + s))
        .normalize(),
    };
  }
  const [ua, fa] = [actor.arm[0], actor.arm[1]];

  for (const m of falls) {
    const [n0, n1] = [clamp(Math.ceil((m.a - t0) * FPS), 0, N - 1), clamp(Math.floor((m.b + m.out - t0) * FPS), 0, N - 1)];
    const map = m.bones.map((b) => idx[b]);
    const R = new THREE.Quaternion().setFromAxisAngle(UP, m.turn);
    const ball = world(m.C[0], m.C[1], m.C[2]);
    const sideways = m.dir.clone().cross(UP); // to the right of the way they are going
    const poses = [];
    for (let n = n0; n <= n1; n++) {
      const t = t0 + n / FPS;
      const w = smooth((t - m.a) / m.in) * (1 - smooth((t - m.b) / m.out));
      const o = n * nb * 7;
      const base = names.map((_, b) => new THREE.Quaternion(out[o + b * 7 + 3], out[o + b * 7 + 4], out[o + b * 7 + 5], out[o + b * 7 + 6]));
      const loc = base.map((q, b) => (parent[b] < 0 ? q.clone() : base[parent[b]].clone().invert().multiply(q)));
      const root = V(out[o + idx.pelvis * 7], out[o + idx.pelvis * 7 + 1], out[o + idx.pelvis * 7 + 2]);
      const g = m.get(m.clipAt(t));
      map.forEach((b, k) => {
        const q = g.q[k].clone();
        if (k === 0) q.premultiply(R);
        loc[b].slerp(q, w);
      });
      if (m.lie) {
        // chest and eyes up while the ball is there to be played
        const up = env(t, m.t - 0.3, m.t - 0.05, m.t + 0.3, m.t + 0.7);
        for (const [b, k] of [
          ['spine_01', 0.1],
          ['spine_02', 0.12],
          ['spine_03', 0.14],
          ['neck_01', 0.3],
          ['head', 0.3],
        ])
          loc[idx[b]].multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -k * up));
      }
      root.lerp(m.hips(t), w);
      poses.push({ t, w, loc, root });
    }
    const solve = ({ t, loc, root }, lift) => {
      const q = [];
      const p = [];
      for (const b of order) {
        const a = parent[b];
        if (a < 0) {
          q[b] = loc[b].clone();
          p[b] = root.clone();
          p[b].y += lift;
        } else {
          q[b] = q[a].clone().multiply(loc[b]);
          p[b] = off[b].clone().applyQuaternion(q[a]).add(p[a]);
        }
      }
      const arm = m.lie ? env(t, m.t - 0.3, m.t - 0.04, m.t + 0.22, m.t + 0.62) : env(t, m.t - 0.26, m.t - 0.04, m.t + 0.04, m.t + 0.24);
      for (const s of ['l', 'r']) {
        const mine = arm > 0 && (m.arms === 2 || s === m.hand);
        const flat = 0.032 * S - p[idx['hand_' + s]].y; // a hand pushing off the floor stays on top of it
        if (!mine && flat <= 0) continue;
        const R_ = rest[s];
        const sh = p[idx['upperarm_' + s]];
        // the wrist goes just under the ball, and stays on the floor in front of them once it has gone
        const wr = ball.clone();
        const side = s === 'r' ? 1 : -1;
        if (m.arms === 2)
          wr.addScaledVector(UP, -0.14)
            .addScaledVector(m.dir, 0.05)
            .addScaledVector(sideways, 0.034 * side);
        else wr.addScaledVector(UP, -0.135).addScaledVector(m.dir, -0.05);
        if (t > m.t && m.lie) {
          const u = smooth((t - m.t) / 0.25);
          wr.addScaledVector(m.dir, SLIDE * 0.9 * u).setY(mix(wr.y, 0.05, u));
        }
        if (t > m.t && !m.lie) wr.addScaledVector(UP, 0.12 * smooth((t - m.t) / 0.1));
        wr.y = Math.max(wr.y, 0.035);
        const now = p[idx['hand_' + s]];
        const w = mine ? arm : 0;
        const to = now.clone().lerp(wr, w);
        to.y = Math.max(to.y, 0.032 * S);
        const D = to.clone().sub(sh);
        const L = clamp(D.length(), Math.abs(ua - fa) + 0.04, (ua + fa) * 0.995);
        const d = D.normalize();
        const pole = p[idx['lowerarm_' + s]].clone().sub(sh).lerp(UP.clone().multiplyScalar(-0.35).addScaledVector(sideways, side), w);
        let eo = pole.addScaledVector(d, -pole.dot(d));
        if (eo.lengthSq() < 1e-5) eo = sideways.clone().multiplyScalar(side);
        eo.normalize();
        const ca = clamp((ua * ua + L * L - fa * fa) / (2 * ua * L), -1, 1);
        const elb = sh
          .clone()
          .addScaledVector(d, ua * ca)
          .addScaledVector(eo, ua * Math.sqrt(1 - ca * ca));
        const wri = sh.clone().addScaledVector(d, L);
        const ud = elb.clone().sub(sh).normalize();
        const fd = wri.clone().sub(elb).normalize();
        const hin = eo.clone().cross(d).normalize();
        const old = q[idx['hand_' + s]].clone();
        q[idx['upperarm_' + s]] = basis(ud, hin).multiply(R_.ua);
        q[idx['lowerarm_' + s]] = basis(fd, hin).multiply(R_.fa);
        p[idx['lowerarm_' + s]] = elb;
        p[idx['hand_' + s]] = wri;
        // a flat hand, palm down, for one arm; one hand in the other for two
        const palm =
          m.arms === 2
            ? sideways
                .clone()
                .multiplyScalar(-0.8 * side)
                .add(V(0, 0.6, 0))
            : V(0, -1, 0);
        const hd = fd
          .clone()
          .lerp(m.dir, m.arms === 1 ? 0.6 : 0.1)
          .normalize();
        q[idx['hand_' + s]] = old.slerp(basis(hd, palm.addScaledVector(hd, -palm.dot(hd))).multiply(R_.ha), w);
        for (const b of order)
          if (/^(index|middle|ring|pinky|thumb)/.test(names[b]) && names[b].endsWith('_' + s)) {
            const a = parent[b];
            q[b] = q[a].clone().multiply(loc[b]);
            p[b] = off[b].clone().applyQuaternion(q[a]).add(p[a]);
          }
      }
      // the bones that share out a twist
      for (const s of ['l', 'r']) {
        const half = (bone, par, axis, to, k) => {
          const now = q[idx[to]];
          const d = axis.clone().applyQuaternion(now);
          q[idx[bone]] = new THREE.Quaternion().setFromUnitVectors(axis.clone().applyQuaternion(q[idx[par]]), d).multiply(q[idx[par]]).slerp(now, k);
          p[idx[bone]] = p[idx[to]].clone();
        };
        half('uparm_tw_' + s, 'clavicle_' + s, rest[s].u, 'upperarm_' + s, 0.4);
        half('thigh_tw_' + s, 'pelvis', rest[s].th, 'thigh_' + s, 0.5);
        const f = rest[s].f;
        const rel = q[idx['lowerarm_' + s]]
          .clone()
          .invert()
          .multiply(q[idx['hand_' + s]]);
        const tw = new THREE.Quaternion(f.x * V(rel.x, rel.y, rel.z).dot(f), f.y * V(rel.x, rel.y, rel.z).dot(f), f.z * V(rel.x, rel.y, rel.z).dot(f), rel.w).normalize();
        if (tw.w < 0) tw.set(-tw.x, -tw.y, -tw.z, -tw.w);
        q[idx['loarm_tw_' + s]] = q[idx['lowerarm_' + s]].clone().multiply(new THREE.Quaternion().slerp(tw, 0.62));
        p[idx['loarm_tw_' + s]] = p[idx['lowerarm_' + s]].clone();
      }
      return { q, p };
    };
    // first see how far anything dips under the floor, then lift the whole body smoothly by that much
    const dip = poses.map((x) => {
      const { p } = solve(x, 0);
      let d = 0;
      for (const [b, r] of Object.entries(THICK)) if (!/hand|lowerarm/.test(b) || !m.lie) d = Math.max(d, r * S - p[idx[b]].y);
      return d * smooth(x.w * 3);
    });
    const K = dip.length;
    const top = dip.map((_, i) => Math.max(...dip.slice(Math.max(0, i - 3), i + 4)));
    const ease = top.map((_, i) => {
      let [a, w] = [0, 0];
      for (let k = -4; k <= 4; k++) {
        const g = 5 - Math.abs(k);
        a += top[clamp(i + k, 0, K - 1)] * g;
        w += g;
      }
      return a / w;
    });
    poses.forEach((x, i) => {
      if (x.w <= 0) return;
      const { q, p } = solve(x, ease[i]);
      const o = (n0 + i) * nb * 7;
      for (let b = 0; b < nb; b++) {
        const c = o + b * 7;
        out[c] = p[b].x;
        out[c + 1] = p[b].y;
        out[c + 2] = p[b].z;
        out[c + 3] = q[b].x;
        out[c + 4] = q[b].y;
        out[c + 5] = q[b].z;
        out[c + 6] = q[b].w;
      }
    });
  }
}
