/*
 * How real people move. A few minutes of recorded running, sliding, stopping, turning and jumping (Carnegie Mellon's
 * public library, fitted to our skeleton) is searched for the moment that best fits where a player is going next.
 * Frames are kept as the same kind of pose the volleyball moves use, so the two can be mixed.
 */
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/* channels of one frame */
export const C = { h: 0, pit: 1, rol: 2, yo: 3, cp: 4, cy: 5, cr: 6, L: 7, Le: 10, Lp: 13, Lw: 16, R: 17, Re: 20, Rp: 23, Rw: 26, fL: 27, fR: 33, kL: 39, kR: 42 };
export const NC = 45; // f: x, height, z, yaw, pitch, contact; k: knee direction
const HZ = [7, 14, 24];
const NF = 29;
let DB = null;

export function loadMotion(json, body) {
  const raw = new Int16Array(Uint8Array.from(atob(json.data), (c) => c.charCodeAt(0)).buffer);
  const st = json.stride;
  const { bones } = json;
  const J = {};
  body.meta.bones.forEach((b, i) => (J[b] = V(...body.meta.joints[0][i])));
  const total = json.clips.reduce((n, c) => n + c[3], 0);
  const N = total * 2;
  const P = new Float32Array(N * NC);
  const root = new Float32Array(N * 3);
  const clips = [];
  const bi = Object.fromEntries(bones.map((b, i) => [b, i]));
  const dir = (a, b) => J[b].clone().sub(J[a]).normalize();
  const rest = {};
  for (const s of ['l', 'r']) {
    const u = dir('upperarm_' + s, 'lowerarm_' + s);
    const f = dir('lowerarm_' + s, 'hand_' + s);
    const hin = u.clone().cross(f).normalize();
    const hf = dir('hand_' + s, 'middle_01_' + s);
    const ac = dir('pinky_01_' + s, 'index_01_' + s);
    rest[s] = {
      u,
      f,
      hin,
      hf,
      palm: (s === 'l' ? hf.clone().cross(ac) : ac.clone().cross(hf)).normalize(),
      ua: J['upperarm_' + s].distanceTo(J['lowerarm_' + s]),
      la: J['lowerarm_' + s].distanceTo(J['hand_' + s]),
      th: dir('thigh_' + s, 'calf_' + s),
    };
  }
  const Q = bones.map(() => new THREE.Quaternion());
  const W = bones.map(() => new THREE.Quaternion());
  const par = { spine_01: 'pelvis', spine_02: 'spine_01', spine_03: 'spine_02', neck_01: 'spine_03', head: 'neck_01' };
  for (const s of 'lr')
    Object.assign(par, {
      ['clavicle_' + s]: 'spine_03',
      ['upperarm_' + s]: 'clavicle_' + s,
      ['lowerarm_' + s]: 'upperarm_' + s,
      ['hand_' + s]: 'lowerarm_' + s,
      ['thigh_' + s]: 'pelvis',
      ['calf_' + s]: 'thigh_' + s,
      ['foot_' + s]: 'calf_' + s,
      ['ball_' + s]: 'foot_' + s,
    });
  const pi = bones.map((b) => (par[b] ? bi[par[b]] : -1));
  const off = bones.map((b) => (par[b] ? J[b].clone().sub(J[par[b]]) : V(0, 0, 0)));
  const eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const hip = J.pelvis.y;
  const floor = new Map();
  let o = 0;
  for (const [name, tag, start, n] of json.clips) {
    const yaw = new Float32Array(n);
    for (let i = 0; i < n; i++) yaw[i] = raw[(start + i) * st + 3] / 2000;
    for (let i = 1; i < n; i++) {
      while (yaw[i] - yaw[i - 1] > 16) yaw[i] -= 65536 / 2000;
      while (yaw[i] - yaw[i - 1] < -16) yaw[i] += 65536 / 2000;
    }
    const face = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let [a, w] = [0, 0];
      for (let k = -12; k <= 12; k++) {
        const g = Math.exp(-(k * k) / 60);
        a += yaw[clamp(i + k, 0, n - 1)] * g;
        w += g;
      }
      face[i] = a / w;
    }
    for (let i = 0; i < n; i++) {
      const r = (start + i) * st;
      const c = (o + i) * NC;
      const pos = [];
      bones.forEach((b, k) => {
        const a = r + 5 + k * 3;
        const [x, y, z] = [raw[a] / 32767, raw[a + 1] / 32767, raw[a + 2] / 32767];
        Q[k].set(x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)));
        if (pi[k] < 0) {
          W[k].setFromAxisAngle(V(0, 1, 0), yaw[i] - face[i]).multiply(Q[k]);
          pos[k] = V(0, raw[r + 1] / 1000, 0);
        } else {
          W[k].copy(W[pi[k]]).multiply(Q[k]);
          pos[k] = off[k].clone().applyQuaternion(W[pi[k]]).add(pos[pi[k]]);
        }
      });
      P[c] = raw[r + 1] / 1000 / hip;
      eu.setFromQuaternion(W[bi.pelvis]);
      P[c + 1] = eu.x;
      P[c + 2] = eu.z;
      P[c + 3] = eu.y;
      const chest = W[bi.spine_03];
      const inv = chest.clone().invert();
      eu.setFromQuaternion(W[bi.pelvis].clone().invert().multiply(chest));
      P[c + 4] = eu.x;
      P[c + 5] = eu.y;
      P[c + 6] = eu.z;
      for (const [s, A, k] of [
        ['l', 'L', 1],
        ['r', 'R', -1],
      ]) {
        const R = rest[s];
        const ud = R.u.clone().applyQuaternion(W[bi['upperarm_' + s]]);
        const fd = R.f.clone().applyQuaternion(W[bi['lowerarm_' + s]]);
        const hin = R.hin.clone().applyQuaternion(W[bi['upperarm_' + s]]);
        const h = ud.clone().multiplyScalar(R.ua).addScaledVector(fd, R.la);
        const d = h.clone().normalize();
        const eo = d.clone().cross(hin).normalize();
        h.divideScalar(R.ua + R.la).applyQuaternion(inv);
        eo.applyQuaternion(inv);
        const hf = R.hf.clone().applyQuaternion(W[bi['hand_' + s]]);
        const pw = R.palm.clone().applyQuaternion(W[bi['hand_' + s]]);
        const pn = pw.clone().addScaledVector(fd, -pw.dot(fd)).normalize();
        const wf = clamp(Math.atan2(hf.dot(pn), hf.dot(fd)), -0.7, 0.9);
        pn.applyQuaternion(inv);
        P.set([h.x * k, h.y, h.z, eo.x * k, eo.y, eo.z, pn.x * k, pn.y, pn.z, wf], c + C[A]);
        const fq = W[bi['foot_' + s]];
        const ff = V(0, 0, 1).applyQuaternion(fq);
        const b = pos[bi['ball_' + s]];
        const fc = c + C['f' + A];
        P[fc] = b.x;
        P[fc + 1] = Math.max(0, b.y - J['ball_' + s].y);
        P[fc + 2] = b.z;
        P[fc + 3] = Math.atan2(ff.x, ff.z);
        P[fc + 4] = Math.asin(clamp(-ff.y, -1, 1));
        P[fc + 5] = (raw[r + 4] >> (s === 'l' ? 0 : 1)) & 1;
        const kn = V(0, 0, 1).applyQuaternion(W[bi['thigh_' + s]]);
        P.set([kn.x, kn.y, kn.z], c + C['k' + A]);
      }
      const g = (o + i) * 3;
      root[g] = raw[r] / 1000;
      root[g + 1] = raw[r + 2] / 1000;
      root[g + 2] = face[i];
    }
    if (tag !== 'm' && /^(roll|up)/.test(tag)) {
      // on the floor there is no upright pose to mix with, so these are kept as they were recorded
      const f = Array.from({ length: n }, (_, i) => {
        const r = (start + i) * st;
        const q = bones.map((b, k) => {
          const a = r + 5 + k * 3;
          const [x, y, z] = [raw[a] / 32767, raw[a + 1] / 32767, raw[a + 2] / 32767];
          return new THREE.Quaternion(x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)));
        });
        q[0].premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw[i]));
        return { p: V(raw[r] / 1000, raw[r + 1] / 1000, raw[r + 2] / 1000), q, yaw: yaw[i] };
      });
      floor.set(tag, { bones, dt: json.dt, f });
    }
    clips.push({ name, tag, o, n, mir: false });
    const m = o + n;
    for (let i = 0; i < n; i++) {
      // the same movement seen in a mirror
      const [a, b] = [(o + i) * NC, (m + i) * NC];
      P.set([P[a], P[a + 1], -P[a + 2], -P[a + 3], P[a + 4], -P[a + 5], -P[a + 6]], b);
      P.copyWithin(b + C.L, a + C.R, a + C.R + 10);
      P.copyWithin(b + C.R, a + C.L, a + C.L + 10);
      P.copyWithin(b + C.fL, a + C.fR, a + C.fR + 6);
      P.copyWithin(b + C.fR, a + C.fL, a + C.fL + 6);
      P.copyWithin(b + C.kL, a + C.kR, a + C.kR + 3);
      P.copyWithin(b + C.kR, a + C.kL, a + C.kL + 3);
      for (const k of [C.fL, C.fL + 3, C.fR, C.fR + 3, C.kL, C.kR]) P[b + k] *= -1;
      const [g, q] = [(o + i) * 3, (m + i) * 3];
      root[q] = -root[g];
      root[q + 1] = root[g + 1];
      root[q + 2] = -root[g + 2];
    }
    clips.push({ name, tag, o: m, n, mir: true });
    o = m + n;
  }
  /* what a moment is searched by: where the body goes next, which way it faces, and how the feet are moving */
  const dt = json.dt;
  const F = new Float32Array(N * NF);
  const ok = new Uint8Array(N);
  const owner = new Uint16Array(N);
  clips.forEach((c, ci) => {
    for (let i = 0; i < c.n; i++) {
      const g = c.o + i;
      owner[g] = ci;
      const f = g * NF;
      const p = g * NC;
      const [x, z, y] = [root[g * 3], root[g * 3 + 1], root[g * 3 + 2]];
      const [cs, sn] = [Math.cos(y), Math.sin(y)];
      const loc = (k) => {
        const q = (c.o + clamp(i + k, 0, c.n - 1)) * 3;
        const [dx, dz] = [root[q] - x, root[q + 1] - z];
        return [dx * cs - dz * sn, dx * sn + dz * cs, root[q + 2] - y];
      };
      let w = 0;
      for (const h of HZ) {
        const l = loc(h);
        F[f + w++] = l[0];
        F[f + w++] = l[1];
        F[f + w++] = Math.sin(l[2]);
        F[f + w++] = Math.cos(l[2]);
      }
      {
        const l = loc(-7);
        F[f + w++] = l[0];
        F[f + w++] = l[1];
      }
      const n1 = (c.o + Math.min(i + 1, c.n - 1)) * NC;
      const p1 = (c.o + Math.max(i - 1, 0)) * NC;
      const e = Math.max(1, Math.min(i + 1, c.n - 1) - Math.max(i - 1, 0)) * dt;
      for (const k of [C.fL, C.fR]) for (let q = 0; q < 3; q++) F[f + w++] = P[p + k + q];
      for (const k of [C.fL, C.fR]) for (let q = 0; q < 3; q++) F[f + w++] = (P[n1 + k + q] - P[p1 + k + q]) / e;
      {
        const l = loc(2);
        F[f + w++] = l[0] / (2 * dt);
        F[f + w++] = l[1] / (2 * dt);
      }
      F[f + w++] = P[p];
      ok[g] = c.tag === 'm' && i >= 2 && i < c.n - 12 ? 1 : 0;
    }
  });
  const mean = new Float32Array(NF);
  const sd = new Float32Array(NF);
  let cnt = 0;
  for (let g = 0; g < N; g++)
    if (ok[g]) {
      cnt++;
      for (let k = 0; k < NF; k++) mean[k] += F[g * NF + k];
    }
  for (let k = 0; k < NF; k++) mean[k] /= cnt;
  for (let g = 0; g < N; g++) if (ok[g]) for (let k = 0; k < NF; k++) sd[k] += (F[g * NF + k] - mean[k]) ** 2;
  for (let k = 0; k < NF; k++) sd[k] = Math.sqrt(sd[k] / cnt);
  const grp = (a, b) => {
    let s = 0;
    for (let k = a; k < b; k++) s += sd[k];
    return s / (b - a);
  };
  const wt = new Float32Array(NF);
  const put = (a, b, w) => {
    const g = grp(a, b);
    for (let k = a; k < b; k++) wt[k] = w / g;
  };
  HZ.forEach((_, i) => {
    const a = i * 4;
    const w = [1.35, 1.3, 1.0][i];
    const g = (sd[a] + sd[a + 1]) / 2;
    wt[a] = wt[a + 1] = w / g;
    wt[a + 2] = wt[a + 3] = [0.9, 1.0, 0.8][i] / 0.35;
  });
  put(12, 14, 0.5);
  put(14, 20, 0.85);
  put(20, 26, 0.75);
  put(26, 28, 0.9);
  put(28, 29, 0.9);
  for (let g = 0; g < N; g++) for (let k = 0; k < NF; k++) F[g * NF + k] *= wt[k];
  const list = [];
  for (let g = 0; g < N; g++) if (ok[g]) list.push(g);
  // coarse index: compare every third frame first, then look around the best few
  for (const c of clips)
    if (c.tag !== 'm') {
      let [bs, be, s0] = [0, 0, -1];
      for (let i = 0; i < c.n; i++) {
        const g = (c.o + i) * NC;
        const up = !P[g + C.fL + 5] && !P[g + C.fR + 5];
        if (up && s0 < 0) s0 = i;
        if ((!up || i === c.n - 1) && s0 >= 0) {
          if (i - s0 > be - bs) {
            bs = s0;
            be = i;
          }
          s0 = -1;
        }
      }
      c.up = bs * dt;
      c.down = be * dt;
    }
  DB = { floor, P, root, clips, F, wt, dt, owner, N, list: Uint32Array.from(list), byTag: (t, mir) => clips.find((c) => c.tag === t && c.mir === !!mir) };
  return DB;
}
export const db = () => DB;

export function frameAt(g, out, w = 1, add = false) {
  // g is a fractional frame number, kept inside its clip by the caller
  const { P } = DB;
  const i = Math.floor(g);
  const u = g - i;
  const [a, b] = [i * NC, (u > 0 ? i + 1 : i) * NC];
  if (add) for (let k = 0; k < NC; k++) out[k] += w * (P[a + k] + (P[b + k] - P[a + k]) * u);
  else for (let k = 0; k < NC; k++) out[k] = w * (P[a + k] + (P[b + k] - P[a + k]) * u);
  return out;
}

const q = new Float32Array(NF);
/*
 * Walk through time picking recorded moments. want(t) → { x, y, yaw, h } on our floor (z = −y).
 * pins: [{ a, b, tag, mir, map: [[time, clip seconds], …] }] fixed clips for jumps.
 * Returns tracks: pieces of clips with cross-fades.
 */
export function match(t0, t1, want, pins, { seed = 1, fade = 0.24 } = {}) {
  const { F, wt, dt, list, clips, owner, root } = DB;
  const tr = [];
  let g = -1;
  let cur = null;
  let rate = 1;
  const every = 5;
  const rnd = ((seed * 7919) % 97) / 97;
  const open = (t, tag) => {
    if (cur) cur.b = t;
    cur = { a: t, b: t1, g0: g, k: [] };
    tr.push(cur);
  };
  pins = [...pins].sort((a, b) => a.a - b.a);
  let i = 0;
  for (let t = t0; t < t1 + dt; t += dt, i++) {
    const pin = pins.filter((p) => t >= p.a && t < p.b).pop();
    if (pin) {
      if (!cur || cur.pin !== pin) {
        const c = DB.byTag(pin.tag, pin.mir);
        open(t);
        cur.pin = pin;
        cur.clip = c;
      }
      const m = pin.map;
      let s;
      if (t <= m[0][0]) s = m[0][1] - (m[0][0] - t);
      else if (t >= m[m.length - 1][0]) s = m[m.length - 1][1] + (t - m[m.length - 1][0]);
      else {
        const j = m.findIndex((x) => x[0] > t);
        s = m[j - 1][1] + ((t - m[j - 1][0]) / (m[j][0] - m[j - 1][0])) * (m[j][1] - m[j - 1][1]);
      }
      g = cur.clip.o + clamp(s / dt, 0, cur.clip.n - 1.001);
      cur.k.push(g);
      continue;
    }
    const W = want(t);
    const [cs, sn] = [Math.cos(W.yaw), Math.sin(W.yaw)];
    const c = g >= 0 ? clips[owner[Math.round(g)]] : null;
    const end = c && (g + 3 >= c.o + c.n - 1 || cur?.pin);
    if (g < 0 || end || i % every === 0) {
      let w = 0;
      for (const h of [...HZ, -7]) {
        const n = want(t + h * dt);
        const [dx, dz] = [n.x - W.x, -(n.y - W.y)];
        q[w] = (dx * cs - dz * sn) * wt[w];
        w++;
        q[w] = (dx * sn + dz * cs) * wt[w];
        w++;
        if (h > 0) {
          q[w] = Math.sin(n.yaw - W.yaw) * wt[w];
          w++;
          q[w] = Math.cos(n.yaw - W.yaw) * wt[w];
          w++;
        }
      }
      const n = want(t + 0.05);
      const vx = (n.x - W.x) / 0.05;
      const vz = -(n.y - W.y) / 0.05;
      const pose = g >= 0;
      const f = Math.round(g) * NF;
      if (pose) for (let k = 14; k < 26; k++) q[k] = F[f + k];
      q[26] = (vx * cs - vz * sn) * wt[26];
      q[27] = (vx * sn + vz * cs) * wt[27];
      q[28] = W.h * wt[28];
      const cost = (m, cap) => {
        const o = m * NF;
        let s = 0;
        for (let k = 0; k < 14; k++) {
          const d = F[o + k] - q[k];
          s += d * d;
        }
        if (s > cap) return s;
        for (let k = pose ? 14 : 26; k < NF; k++) {
          const d = F[o + k] - q[k];
          s += d * d;
        }
        return s;
      };
      const now = g >= 0 && !end ? cost(Math.round(g), 1e9) : 1e9;
      let [best, bg] = [1e9, -1];
      const near = Math.round(g);
      for (let k = 0; k < list.length; k += 2) {
        const m = list[k];
        if (g >= 0 && Math.abs(m - near) < 10) continue;
        const s = cost(m, best) * (1 + 0.05 * Math.sin(m * 0.37 + seed * 5));
        if (s < best) {
          best = s;
          bg = m;
        }
      }
      if (g < 0 && best < 1e9) g = bg + rnd * 0;
      if (end || !cur || best < now * 0.72 - 0.15) {
        g = bg;
        open(t);
      }
    }
    // play a little faster or slower to suit the speed needed
    {
      const c2 = clips[owner[Math.round(g)]];
      const a = Math.max(c2.o, Math.round(g) - 4) * 3;
      const b = Math.min(c2.o + c2.n - 1, Math.round(g) + 4) * 3;
      const vs = Math.hypot(root[b] - root[a], root[b + 1] - root[a + 1]) / (((b - a) / 3) * dt);
      const n = want(t + 0.12);
      const p = want(t - 0.12);
      const vw = Math.hypot(n.x - p.x, n.y - p.y) / 0.24;
      const target = vs > 0.5 && vw > 0.5 ? clamp(vw / vs, 0.8, 1.28) : 1;
      rate += (target - rate) * 0.25;
    }
    cur.k.push(g);
    g += rate;
    const c3 = clips[owner[Math.min(DB.N - 1, Math.round(g - rate))]];
    g = Math.min(g, c3.o + c3.n - 1.001);
  }
  if (cur) cur.b = t1 + 1;
  return { tr, dt, t0, fade };
}
/* The blended frame at time t. */
export function sample(M, t, out) {
  const { tr, dt, fade } = M;
  let j = tr.findIndex((x) => t < x.b);
  if (j < 0) j = tr.length - 1;
  out.fill(0);
  const val = (x, o, w) => {
    const u = (t - x.a) / dt;
    const n = x.k.length - 1;
    const { clips, owner } = DB;
    if (u <= n) {
      const i = clamp(Math.floor(u), 0, n);
      const a = x.k[i];
      const b = x.k[Math.min(n, i + 1)];
      frameAt(a + (b - a) * clamp(u - i), o, w, true);
    } else {
      const c = clips[owner[Math.round(x.k[n])]];
      frameAt(Math.min(x.k[n] + (u - n), c.o + c.n - 1.001), o, w, true);
    }
  };
  let left = 1;
  for (let k = j; k >= 0 && left > 0.001; k--) {
    const x = tr[k];
    const f = x.pin?.fade || fade;
    const w = k === 0 ? 1 : clamp((t - x.a) / f);
    const s = w * w * (3 - 2 * w);
    val(x, out, left * s);
    left *= 1 - s;
  }
  return out;
}
