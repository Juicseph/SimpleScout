/*
 * Turns one rally from a stats file into movement for twelve players.
 *
 * From the file: who touched the ball, where, when, with what result; the line-ups, the set code and the block count.
 * Worked out: ball flight between touches (plain gravity) and exact contact heights.
 * Estimated with volleyball rules: everyone away from the ball. Base, serve receive, transition, approach, block, coverage.
 *
 * Team space: every team is planned as if it were the near team (own court y < 0, facing the net), then mapped to the floor.
 */
import * as THREE from 'three';
import { Actor, world, yawOf, env, smooth } from './anim.js';
import { makePlayer } from './player.js';

const G = 9.81;
const R_ = 0.105;
const NETH = 2.24;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const other = (t) => (t === 'A' ? 'B' : 'A');
export const court = (team, p) => (team === 'A' ? [...p] : [9 - p[0], -p[1], ...p.slice(2)]); // team space to floor and back: it is its own inverse
function rng(s) {
  let a = s >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- who is on the court ---------------- */
export function onCourt(rally, team, info) {
  const six = rally.six[team].map((num, i) => ({
    num,
    zone: i + 1,
    pos: (info.players[num] || {}).pos || null,
    lib: !!(info.players[num] || {}).libero,
    set: info.setters.indexOf(num),
  }));
  const touched = [...new Set(rally.hits.filter((h) => h.team === team).map((h) => h.num))];
  const has = (n) => six.some((p) => p.num === n);
  const put = (n) => {
    // someone the line-up does not list: the libero, or a late sub, in for a back-row player who did not touch the ball
    const back = six.filter((p) => [1, 5, 6].includes(p.zone) && !touched.includes(p.num) && !p.lib);
    const serving = rally.hits[0].num;
    const pick = back.find((p) => p.pos === 'MB') || back.find((p) => p.set < 0 && p.num !== serving) || back[0];
    if (!pick) return;
    const i = six.indexOf(pick);
    six[i] = { num: n, zone: pick.zone, pos: (info.players[n] || {}).pos || 'DS', lib: !!(info.players[n] || {}).libero, set: info.setters.indexOf(n), in: pick.num };
  };
  for (const n of touched) if (!has(n)) put(n);
  if (!six.some((p) => p.lib)) {
    const lib = Object.keys(info.players).find((n) => info.players[n].libero);
    const mb = six.find((p) => [1, 5, 6].includes(p.zone) && p.pos === 'MB' && !touched.includes(p.num) && !(p.zone === 1 && rally.serve === team));
    if (lib && mb) put(lib);
  }
  const setNums = rally.hits.filter((h) => h.team === team && h.skill === 'E').map((h) => h.num);
  for (const p of six) p.front = p.zone >= 2 && p.zone <= 4;
  // the setter: whoever this file calls one, preferring the one who actually set, then the back-row one
  const cand = six.filter((p) => p.set >= 0);
  const setter = cand.find((p) => setNums.includes(p.num)) || cand.find((p) => !p.front) || cand[0] || six.find((p) => p.num === setNums[0]) || six.find((p) => p.zone === 1);
  setter.S = true;
  // jobs: left, middle, right in front; left back, middle back, right back behind
  const job = (list, names, score) => {
    let best = null;
    const perm = (a, i) => {
      if (i === 3) {
        const s = a.reduce((q, p, k) => q + score(p, names[k], k), 0);
        if (!best || s > best[0]) best = [s, [...a]];
        return;
      }
      for (let k = i; k < 3; k++) {
        [a[i], a[k]] = [a[k], a[i]];
        perm(a, i + 1);
        [a[i], a[k]] = [a[k], a[i]];
      }
    };
    perm([...list], 0);
    best[1].forEach((p, k) => {
      p.job = names[k];
    });
  };
  job(
    six.filter((p) => p.front),
    ['L', 'M', 'R'],
    (p, n) =>
      (n === 'M' && p.pos === 'MB' ? 5 : 0) +
      (n === 'R' && (p.S || p.pos === 'OPP') ? 4 : 0) +
      (n === 'L' && p.pos === 'OH' ? 4 : 0) +
      ({ 4: 'L', 3: 'M', 2: 'R' }[p.zone] === n ? 1 : 0),
  );
  job(
    six.filter((p) => !p.front),
    ['LB', 'MB', 'RB'],
    (p, n) =>
      (n === 'LB' && (p.lib || p.pos === 'DS') ? 4 : 0) +
      (n === 'RB' && (p.S || p.pos === 'OPP') ? 4 : 0) +
      (n === 'MB' && p.pos === 'OH' ? 4 : 0) +
      ({ 5: 'LB', 6: 'MB', 1: 'RB' }[p.zone] === n ? 1 : 0),
  );
  return six;
}

/* A hard jump serve. The rest are floats, whatever letter the file gives them. */
const topspin = (e) => e.tempo === 'Q' || e.kind === 'Topspin';

/* ---------------- what happened, as a list of contacts ---------------- */
function contacts(rally, rnd) {
  const ev = [];
  const H = rally.hits;
  const inside = (p, m) => [clamp(p[0], -m, 9 + m), p[1]];
  H.forEach((h, i) => {
    if (h.skill === 'E' && H[i + 1] && H[i + 1].skill === 'A' && H[i + 1].team === h.team && H[i + 1].num === h.num) return; // a dump is written as a set and an attack by one player
    const prev = ev[ev.length - 1];
    const next = H[i + 1];
    const e = {
      i,
      team: h.team,
      num: h.num,
      skill: h.skill,
      grade: h.grade,
      tempo: h.tempo,
      style: h.style,
      code: h.code,
      blockers: h.blockers,
      file: h.t,
      exact: h.exact,
      label: h.label,
      kind: h.kind,
    };
    const mine = (p) => p && court(h.team, p);
    const theirs = (p) => p && court(p[1] < 0 ? h.team : other(h.team), p); // balls kept up on the hitters' own side are written from their side
    let c = null;
    if (h.skill === 'S') {
      const p = h.at || [7.4, -9.6];
      e.stand = [p[0], Math.min(-9.35, p[1])];
      c = court(h.team, [p[0], -9.02]);
      e.h = topspin(e) ? 2.62 : 2.4;
      e.aim = mine(h.to);
    } else if (h.skill === 'R') {
      c = theirs(h.to) || (H[0].to && court(H[0].team, H[0].to)) || court(h.team, [4.5, -6]);
      e.h = 0.8;
    } else if (h.skill === 'D' || h.skill === 'F') {
      c = theirs(h.to) || court(h.team, [4.5, -5]);
      e.h = h.skill === 'F' ? 0.95 : 0.58;
    } else if (h.skill === 'E') {
      c = mine(h.at) || court(h.team, [5.6, -1.4]);
      e.h = 1.94;
    } else if (h.skill === 'A') {
      c = mine(h.at) || court(h.team, [2, -1.2]);
      e.aim = mine(h.to);
      e.cross = mine(h.mid);
      const own = court(h.team, c);
      e.h = own[1] < -5 ? 2.35 : own[1] < -2.7 ? 2.66 : 2.74;
      if (h.style === 'T') e.h -= 0.05;
    } else if (h.skill === 'B') {
      c = mine(h.at) || court(h.team, [4.5, -0.3]);
      e.h = 2.5;
    }
    // each on their own side of the net, with room to stand
    let q = court(h.team, c);
    if (h.skill === 'B') q = [clamp(q[0], 0.2, 8.8), 0.02];
    else if (h.skill === 'A') q = [clamp(q[0], -0.3, 9.3), Math.min(q[1], -0.72)];
    else if (h.skill === 'E') q = [clamp(q[0], -1.5, 10.5), clamp(q[1], -10, -0.75)];
    else if (h.skill !== 'S') q = [clamp(q[0], -2.5, 11.5), clamp(q[1], -12, -0.7)];
    if (h.skill === 'B' && prev && prev.skill === 'A') {
      const x = court(h.team, prev.cross || prev.c)[0];
      q[0] = clamp(mix(x, q[0], 0.25), 0.15, 8.85);
    }
    e.c = court(h.team, q);
    ev.push(e);
    void next;
    void inside;
  });
  // a defender who digs a ball off the block is where the file says the ball ended; a cover on the hitters' side works the same way
  ev.forEach((e, i) => {
    const n = ev[i + 1];
    e.over = n ? n.team !== e.team : false;
    if (e.skill === 'E' && e.over) e.skill = 'O';
  });
  // last ball: where does it come down?
  const l = ev[ev.length - 1];
  const own = court(l.team, l.c);
  const away = court(other(l.team), l.c);
  let end;
  const S = l.skill;
  const shank = (d) => {
    const a = (rnd() - 0.5) * 2.4 + (own[0] < 4.5 ? Math.PI : 0);
    return court(l.team, [clamp(own[0] + Math.cos(a) * d, -4, 13), clamp(own[1] - Math.abs(Math.sin(a)) * d * 0.7 - 0.6, -13, -0.5)]);
  };
  if (S === 'S' || S === 'A') {
    const aim = l.aim || court(l.team, S === 'S' ? [4.5, 6] : [4.5, 6]);
    const y = court(l.team, aim)[1];
    const bad = l.grade === '=';
    if (bad && y < 0.6) end = { kind: 'net', c: court(l.team, [mix(own[0], court(l.team, aim)[0], S === 'S' ? 0.95 : 0.8), 0]), t: 0 };
    else end = { kind: 'floor', c: aim, out: bad };
    if (l.grade === '/' && S === 'A') end = { kind: 'floor', c: court(l.team, [clamp(own[0] + 0.5, 0.2, 8.8), -1.2]) };
  } else if (S === 'B') {
    const a = ev[ev.length - 2];
    if (l.grade === '#') end = { kind: 'floor', c: court(l.team, [clamp(own[0] + (rnd() - 0.4) * 1.2, 0.3, 8.7), 0.9 + rnd() * 1.6]) };
    else {
      const p = a && a.aim && court(l.team, a.aim);
      const x = p ? p[0] : own[0];
      const far = p && p[1] < -0.8 ? p : [own[0] < 4.5 ? -1.4 - rnd() : 10.4 + rnd(), -1.5 - rnd() * 3];
      end = { kind: 'floor', c: court(l.team, [far[0], far[1]]), soft: true };
      void x;
    }
  } else if (S === 'E') end = { kind: 'floor', c: court(l.team, [own[0] + (rnd() - 0.5) * 1.4, Math.min(-0.6, own[1] - 0.6 - rnd())]), soft: true };
  else if (S === 'O') end = { kind: 'floor', c: court(l.team, [clamp(9 - away[0], 1, 8), 5]), soft: true };
  else end = { kind: 'floor', c: shank(l.grade === '=' ? 3.2 + rnd() * 2.2 : 2.2 + rnd() * 1.4), soft: true, shank: true };
  ev.end = end;
  return ev;
}

/* How long the ball should take between two contacts: [likely, shortest, longest]. */
function between(a, b) {
  const d = dist(a.c, b.c);
  const S = a.skill;
  if (S === 'S') {
    const v = topspin(a) ? 20 : 15.6;
    return [d / v, 0.72, 1.5];
  }
  if (S === 'A' && b.skill === 'B') return [clamp((Math.abs(a.c[1]) + 0.05) / 14, 0.05, 0.3), 0.045, 0.34];
  if (S === 'A') return a.style === 'T' ? [0.95, 0.6, 1.35] : a.style === 'P' ? [clamp(d / 8.5, 0.6, 1.2), 0.5, 1.3] : [clamp(d / 17, 0.28, 0.75), 0.24, 0.9];
  if (S === 'B') return [clamp(0.3 + d * 0.11, 0.35, 1.2), 0.28, 1.6];
  if (S === 'E' && b.skill === 'A') {
    const t = { Q: 0.46, N: 0.72, T: 0.92, U: 0.85, M: 1.0, O: 0.9, H: 1.4 }[b.tempo] || 1.0;
    return [t, 0.3, b.tempo === 'Q' ? 0.85 : 2.1];
  }
  if (S === 'O') return [clamp(d / 6.5, 1.0, 1.9), 0.9, 2.4];
  if (b.skill === 'A') return [1.2, 0.5, 2.2];
  if (b.team !== a.team) return [clamp(d / 6, 0.9, 1.9), 0.7, 2.4];
  return [clamp(1.15 + d * 0.09, 1.2, 1.75), 0.8, 2.4];
}
/* Seconds from the setter's hands to the hitter, when the file timed both. The set speed on screen is this number, so the ball must take exactly this long. */
export const setTime = (a, b) => {
  const T = a.exact && b.exact && a.file != null && b.file != null ? b.file - a.file : null;
  return T > 0.2 && T < 2.6 ? T : null;
};
const exactSet = (a, b) => {
  const T = a.skill === 'E' && b.skill === 'A' && a.team === b.team ? setTime(a, b) : null;
  return T && [T, T - 0.005, T + 0.005];
};
/* Times: trust the file's clock where it is exact, and the ball's physics where it is not. */
function clock(ev) {
  const n = ev.length;
  const t = new Float64Array(n);
  const base = ev[0].file;
  const B = [];
  for (let i = 0; i + 1 < n; i++) B.push(exactSet(ev[i], ev[i + 1]) || between(ev[i], ev[i + 1]));
  const w = ev.map((e, i) => (i === 0 ? 1e6 : e.file == null || base == null ? 0 : e.exact ? 30 : 'BDF'.includes(e.skill) ? 0 : 5));
  const pri = ev.map((e) => (e.file == null || base == null ? 0 : e.file - base));
  t[0] = 0;
  for (let i = 1; i < n; i++) t[i] = w[i] ? pri[i] : t[i - 1] + B[i - 1][0];
  for (let it = 0; it < 400; it++)
    for (let i = 1; i < n; i++) {
      let [s, q] = [w[i] * pri[i], w[i]];
      const link = (d, tt) => {
        const k = d[2] - d[1] < 0.4 ? 400 : 14;
        s += k * tt;
        q += k;
      };
      link(B[i - 1], t[i - 1] + B[i - 1][0]);
      if (i + 1 < n) link(B[i], t[i + 1] - B[i][0]);
      t[i] = s / q;
      if (i + 1 < n) t[i] = Math.min(t[i], t[i + 1] - B[i][1]);
      t[i] = clamp(t[i], t[i - 1] + B[i - 1][1], t[i - 1] + B[i - 1][2]);
    }
  for (let i = 1; i < n; i++) t[i] = clamp(t[i], t[i - 1] + B[i - 1][1], t[i - 1] + B[i - 1][2]);
  ev.forEach((e, i) => {
    e.t = t[i];
  });
}

/* ---------------- the ball ---------------- */
function flight(ev) {
  const legs = [];
  const pt = (e) => world(e.c[0], e.c[1], e.h);
  const add = (t0, t1, p, q, o = {}) => {
    // an arc from p to q; if it would clip the net, more spin or more air
    let T = t1 - t0;
    let g = o.g || G;
    const cross = p.z > 0 !== q.z > 0 && !o.net;
    if (cross) {
      const u = p.z / (p.z - q.z);
      const y = () => p.y + (q.y - p.y) * u + (g / 2) * T * T * u * (1 - u);
      const need = NETH + R_ + (o.clear || 0.05);
      for (let k = 0; k < 40 && y() < need && g < 19; k++) g += 0.5;
      if (y() < need && o.stretch) while (y() < need && T < 2.2) T += 0.02;
    }
    const v = q.clone().sub(p).divideScalar(T);
    v.y += (g * T) / 2;
    const l = { t0, t1: t0 + T, p, v, g, kind: o.kind || '' };
    legs.push(l);
    return l;
  };
  for (let i = 0; i + 1 < ev.length; i++) add(ev[i].t, ev[i + 1].t, pt(ev[i]), pt(ev[i + 1]), { kind: ev[i].skill });
  const l = ev[ev.length - 1];
  const E = ev.end;
  const d = dist(l.c, E.c);
  let p = pt(l);
  let t = l.t;
  let lastLeg;
  if (E.kind === 'net') {
    const T = clamp(d / (l.skill === 'S' ? 15 : 15), 0.07, 0.8);
    const hit = world(E.c[0], E.c[1], l.skill === 'S' ? 1.95 : 1.9);
    hit.z += (l.team === 'A' ? 1 : -1) * R_;
    add(t, t + T, p, hit, { net: true, kind: l.skill });
    t += T;
    p = hit;
    const f = hit.clone();
    f.y = R_;
    f.z += (l.team === 'A' ? 1 : -1) * 0.55;
    f.x += 0.1;
    lastLeg = add(t, t + 0.62, p, f, { net: true, kind: 'drop' });
    ev.net = t;
  } else {
    const S = l.skill;
    const T =
      S === 'S'
        ? clamp(d / 15.6, 0.7, 1.5)
        : S === 'A'
          ? l.style === 'T'
            ? 0.95
            : l.style === 'P'
              ? clamp(d / 8.5, 0.6, 1.2)
              : clamp(d / 17, 0.3, 0.95)
          : S === 'B'
            ? E.soft
              ? clamp(0.35 + d * 0.1, 0.45, 1.2)
              : 0.32
            : S === 'O'
              ? 1.5
              : E.shank
                ? 0.95 + d * 0.05
                : 0.85;
    const f = world(E.c[0], E.c[1], R_);
    lastLeg = add(t, t + T, p, f, { kind: S, stretch: true });
  }
  const dead = lastLeg.t1;
  let q = lastLeg.p.clone().addScaledVector(lastLeg.v, dead - lastLeg.t0);
  let v = lastLeg.v.clone();
  v.y -= lastLeg.g * (dead - lastLeg.t0);
  q.y = R_;
  t = dead;
  for (let k = 0; k < 8; k++) {
    v = V3(v.x * 0.72, Math.abs(v.y) * 0.62, v.z * 0.72);
    const D = Math.max(0.05, (2 * v.y) / G);
    legs.push({ t0: t, t1: t + D, p: q.clone(), v: v.clone(), g: G, kind: 'bounce' });
    q = q.clone().addScaledVector(v, D);
    q.y = R_;
    t += D;
    if (v.y < 0.35) break;
  }
  legs.push({ t0: t, t1: 1e9, p: q, v: V3(v.x * 0.6, 0, v.z * 0.6), g: 0, kind: 'roll' });
  const f = { legs, dead, spot: E.c, held: null };
  f.leg = (tt) => legs.find((x) => tt < x.t1) || legs[legs.length - 1];
  f.at = (tt) => {
    if (tt < legs[0].t0) return f.held ? f.held(tt) : legs[0].p.clone();
    const L = f.leg(tt);
    const u = tt - L.t0;
    if (L.kind === 'roll') return L.p.clone().addScaledVector(L.v, (1 - Math.exp(-u * 0.9)) / 0.9);
    const o = L.p.clone().addScaledVector(L.v, u);
    o.y -= (L.g / 2) * u * u;
    if (L.kind === 'S' && f.float) {
      const w = u / (L.t1 - L.t0);
      const k = w * (1 - w) * 4 * w;
      o.x += 0.05 * Math.sin(w * 7) * k;
      o.y += 0.03 * Math.sin(w * 9) * k;
    }
    return o;
  };
  return f;
}

/* ---------------- movement ---------------- */
export function direct(R, opt) {
  const { info, kits, scene, look: cast } = opt;
  const rnd = rng(R.set * 977 + R.a * 31 + R.b * 7 + 5);
  const ev = contacts(R, rnd);
  const P = { A: onCourt(R, 'A', info.A), B: onCourt(R, 'B', info.B) };
  const all = [...P.A, ...P.B];
  const server = P[R.serve].find((p) => p.num === ev[0].num) || P[R.serve].find((p) => p.zone === 1);
  const who = (e) => P[e.team].find((p) => p.num === e.num);
  for (const t of ['A', 'B']) for (const p of P[t]) p.cast = cast(t, p);
  ev.forEach((e) => {
    const p = (e.p = who(e));
    if (!p) return;
    const S = p.cast.scale;
    const y = court(e.team, e.c)[1];
    if (e.skill === 'S') e.h = Math.min(e.h, 2.215 * S + (topspin(e) ? 0.4 : 0.17));
    else if (e.skill === 'A' && e.h > 2.5) e.h += (S - 1) * 1.5;
    else if (e.skill === 'B') e.h += (S - 1) * 2.6 - (S < 1 ? 0.03 : 0);
    else if (e.skill === 'E' || e.skill === 'O') {
      const own = p.S || p.set >= 0;
      e.bump = !own && (p.lib ? y > -3.4 || e.grade === '-' : e.grade === '-' || Number(p.num) % 3 === 0);
      if (e.bump) e.h = 0.98;
      else e.h *= S;
    }
  });
  clock(ev);
  // back on their feet from a jump and playing the ball again at once: it has to be in front of them, whatever spot the file rounds to
  ev.forEach((e, i) => {
    const l = [ev[i - 1], ev[i - 2]].find((x) => x && x.p && x.p === e.p && (x.skill === 'B' || x.skill === 'A'));
    if (!l || !'DEOF'.includes(e.skill) || e.t - l.t > 0.62) return;
    const [x, y] = court(e.team, l.c);
    const q = court(e.team, e.c);
    const feet = l.skill === 'B' ? -0.5 : Math.min(y, -0.9);
    e.c = court(e.team, [clamp(q[0], x - 0.3, x + 0.3), Math.min(-0.16, feet + 0.34)]);
    e.h = Math.max(e.h, 0.92);
  });
  const fl = flight(ev);
  fl.float = !topspin(ev[0]);
  const T0 = -3.0;
  const dead = fl.dead;
  const T1 = dead + 3.4;
  const n = ev.length;
  const yaw = (team, dx, dy) => (team === 'A' ? yawOf(dx, dy) : yawOf(-dx, -dy));

  /* where a coach put people: { who, i: nearest touch, dt: seconds from it, x, y on the floor } */
  const fixes = (R.fix || []).map((f) => {
    const e = ev.find((x) => x.i === f.i) || [...ev].reverse().find((x) => x.i <= f.i) || ev[0];
    return { ...f, t: clamp(e.t + f.dt, T0, T1) };
  });
  const wish = (p, t, r) => {
    const w = fixes.filter((f) => f.who === p.id && Math.abs(f.t - t) < r).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    return w ? court(p.team, [w.x, w.y]) : null;
  };

  const refly = () => {
    const toss = fl.legs.filter((l) => l.kind === 'toss');
    fl.legs.splice(0, fl.legs.length, ...toss, ...flight(ev).legs);
  };
  const pull = (e, from, by) => {
    const d = dist(e.c, from);
    if (by <= 0.02 || d < 0.1) return;
    const k = Math.min(by, 0.95, d - 0.1) / d;
    e.c = [mix(e.c[0], from[0], k), mix(e.c[1], from[1], k)];
    refly();
  }; // a ball just out of reach is met slightly nearer the player
  /* where everyone stands when the ball is served, legal for the rotation */
  const start = {};
  for (const team of ['A', 'B']) {
    const six = P[team];
    const at = {};
    const byZone = (z) => six.find((p) => p.zone === z);
    const serve = team === R.serve;
    if (serve) {
      at[byZone(4).num] = [2.6, -1.0];
      at[byZone(3).num] = [4.5, -0.9];
      at[byZone(2).num] = [6.3, -1.0];
      at[byZone(5).num] = [2.0, -6.2];
      at[byZone(6).num] = [4.5, -7.2];
      at[byZone(1).num] = [7.2, -6.4];
      const s = ev[0].stand;
      at[server.num] = [s[0], Math.min(s[1] - 2.3, -11.4)];
    } else {
      const first = ev[1] && ev[1].team === team ? ev[1] : null;
      const land = first ? court(team, first.c) : R.hits[0].to ? court(team, court(R.serve, R.hits[0].to)) : [4.5, -6];
      const order = (p) => (p.lib ? 0 : p.pos === 'DS' ? 1 : p.pos === 'OH' ? 2 : p.S ? 9 : p.pos === 'MB' ? 7 : 5) - (first && first.num === p.num ? 20 : 0) + (p.front ? 0.5 : 0);
      const pass = [...six].sort((a, b) => order(a) - order(b)).slice(0, 3);
      const col = (p) => ({ 5: 0, 4: 0.2, 6: 1, 3: 1.2, 1: 2, 2: 2.2 })[p.zone];
      pass.sort((a, b) => col(a) - col(b));
      pass.forEach((p, i) => {
        p.passer = true;
        at[p.num] = [1.8 + i * 2.7, -6.7 + (i === 1 ? -0.3 : 0)];
      });
      if (first && first.p) {
        const me = first.p;
        const near = pass.includes(me) ? at[me.num] : null;
        if (near) {
          const k = 0.55;
          const nx = mix(near[0], land[0], k);
          const dx = nx - near[0];
          for (const p of pass) at[p.num][0] = clamp(at[p.num][0] + (p === me ? dx : dx * 0.35), 0.8, 8.2);
          at[me.num][1] = clamp(mix(near[1], land[1] - 0.6, 0.45), -8.6, -4.6);
        }
      }
      const near2 = (q, e, sp) => {
        const c = court(team, e.c);
        const d = dist(q, c);
        const r = Math.max(0.6, sp * (e.t - 0.75));
        if (d > r) {
          const k = 1 - r / d;
          q[0] = mix(q[0], c[0], k);
          q[1] = Math.min(-0.6, mix(q[1], c[1], k));
          return true;
        }
      };
      for (const p of six)
        if (!at[p.num]) {
          const x = { 4: 1.4, 5: 1.4, 3: 4.2, 6: 4.4, 2: 7.2, 1: 7.6 }[p.zone];
          at[p.num] = p.front ? [x, p.S ? -1.2 : p.pos === 'MB' ? -2.4 : -3.2] : p.S ? [x, -3.6] : [x, -8.3];
        }
      for (const e of ev.slice(2, 4)) if (e.team === team && e.p && at[e.p.num] && near2(at[e.p.num], e, 3.3)) e.p.keen = true;
    }
    // overlap rule: left to right along each row, and front ahead of back
    const Z = (z) => at[byZone(z).num];
    const w = (z) => {
      const p = byZone(z);
      return p === server && serve ? 0 : p.keen ? 0.15 : p.passer ? 0.25 : 1;
    };
    for (let k = 0; k < 60; k++) {
      for (const [l, r] of [
        [4, 3],
        [3, 2],
        [5, 6],
        [6, 1],
      ]) {
        if (serve && (byZone(l) === server || byZone(r) === server)) continue;
        const d = Z(l)[0] + 0.55 - Z(r)[0];
        if (d > 0) {
          const s = w(l) + w(r);
          Z(l)[0] -= (d * w(l)) / s;
          Z(r)[0] += (d * w(r)) / s;
        }
      }
      for (const [f, b] of [
        [4, 5],
        [3, 6],
        [2, 1],
      ]) {
        if (serve && (byZone(f) === server || byZone(b) === server)) continue;
        const d = Z(b)[1] + 0.5 - Z(f)[1];
        if (d > 0) {
          const s = w(f) + w(b);
          Z(f)[1] += (d * w(f)) / s;
          Z(b)[1] -= (d * w(b)) / s;
          Z(f)[1] = Math.min(Z(f)[1], -0.6);
        }
      }
      for (const p of six) if (!(p === server)) at[p.num][0] = clamp(at[p.num][0], 0.4, 8.6);
    }
    for (const p of six) start[team + p.num] = at[p.num];
  }

  /* bodies */
  all.forEach((p, i) => {
    const team = i < 6 ? 'A' : 'B';
    p.team = team;
    p.id = team + p.num;
    const c = p.cast;
    const body = opt.body ? opt.body(team, p, c) : makePlayer({ num: p.num, kit: kits[team + (p.lib ? 'L' : '')], ...c });
    scene.add(body.root);
    const a = new Actor(body, { start: court(team, start[p.id]), face: yaw(team, 0, 1), seed: ((Number(p.num) * 7 + (team === 'A' ? 1 : 50)) % 97) + 1 });
    a.id = p.id;
    a.side = team;
    a.p = p;
    p.a = a;
    p.at = [...start[p.id]];
    p.t = T0;
    p.see = [];
  });

  const L = [
    ['stand', { w: 0.34, h: 0.98 }],
    ['ready', { h: 0.92, pit: 0.26 }],
    ['low', { h: 0.79 }],
    ['receive', {}],
    ['net', { w: 0.38 }],
  ];
  void L;
  /* a new read interrupts an unfinished jog: they turn from wherever they had got to */
  const cut = (p, from) => {
    const m = p.soft;
    p.soft = null;
    if (!m || m.t1 !== p.t || from >= p.t || from < m.t0 + 0.12) return;
    const a = p.a;
    const u = smooth((from - m.t0) / (m.t1 - m.t0));
    p.at = [mix(m.p0[0], m.p1[0], u), mix(m.p0[1], m.p1[1], u)];
    a.path = a.path.filter((q) => q[0] <= m.t0 + 1e-6);
    const w = clamp(u, 0, 1);
    if (w > 0.15) {
      const um = smooth((m.t0 + (from - m.t0) * 0.5 - m.t0) / (m.t1 - m.t0));
      a.path.push([m.t0 + (from - m.t0) * 0.5, ...court(p.team, [mix(m.p0[0], m.p1[0], um), mix(m.p0[1], m.p1[1], um)])]);
    }
    a.head = a.head.filter((q) => q[0] <= from || q[0] <= m.t0 + 1e-6);
    a.keys = a.keys.filter((q) => q[0] <= from || q[0] <= m.t0);
    p.t = from - 0.02;
  };
  /* walk or run to a spot in team space, no faster than a player could, arriving early rather than drifting */
  const go = (p, from, by, to, o = {}) => {
    const a = p.a;
    cut(p, from);
    from = Math.max(from, p.t + 0.02);
    let [x, y] = to;
    const p0 = [...p.at];
    if (!o.free) y = Math.min(y, -0.42);
    const d0 = dist(p.at, [x, y]);
    const room = Math.max(0, by - from - 0.12);
    const top = o.top || (o.fast ? 5.2 : 4.2);
    const can = top * 0.62 * room;
    const k = d0 > can ? can / d0 : 1;
    x = p.at[0] + (x - p.at[0]) * k;
    y = p.at[1] + (y - p.at[1]) * k;
    const d = d0 * k;
    if (d > 0.1 && by > from + 0.1) {
      const need = 0.34 + d / (o.top ? 4.4 : o.fast ? 3.3 : 2.5);
      const t1 = Math.min(by, from + need);
      a.to(from, ...court(p.team, p.at));
      const c = court(p.team, [x, y]);
      a.to(t1, ...c);
      p.at = [x, y];
      p.t = t1;
      p.soft = { t0: from, t1, p0, p1: [x, y] };
      if (o.face !== undefined) {
        a.turn(from, a.head[a.head.length - 1][1]);
        a.turn(Math.max(from + 0.25, t1 - 0.05), o.face);
      }
    } else if (o.face !== undefined && by > from + 0.05) {
      a.turn(from, a.head[a.head.length - 1][1]);
      a.turn(Math.min(by, from + 0.35), o.face);
      p.t = Math.max(p.t, from + 0.1);
    }
    if (o.pose) {
      a.key(Math.max(from + 0.1, p.t - 0.12), o.pose, o.ov);
    }
    return k;
  };
  const toward = (team, from, to) => yaw(team, to[0] - from[0], to[1] - from[1]);
  const assign = (ps, slots) => {
    let best = null;
    const m = Math.min(ps.length, slots.length);
    const rec = (i, used, cost, pick) => {
      if (best && cost >= best[0]) return;
      if (i === ps.length) {
        best = [cost, [...pick]];
        return;
      }
      let any = false;
      for (let k = 0; k < slots.length; k++)
        if (!((used >> k) & 1)) {
          any = true;
          pick[i] = k;
          rec(i + 1, used | (1 << k), cost + dist(ps[i].at, slots[k]) ** 2, pick);
        }
      if (!any) {
        pick[i] = -1;
        rec(i + 1, used, cost, pick);
      }
    };
    if (m) rec(0, 0, 0, []);
    return best ? ps.map((p, i) => [p, slots[best[1][i]]]).filter((x) => x[1]) : [];
  };
  const busy = new Map(); // who has the next touch, or a planned job, until when
  const free = (p, t) => (busy.get(p) || -9) <= t;
  const when = (p, t0, t1) => {
    const s = Math.max(t0, busy.get(p) || -9);
    return s < t1 - 0.35 ? s : null;
  }; // when they can leave, if there is still time to go

  /* ---- the serve ---- */
  {
    const p = server;
    const a = p.a;
    const e = ev[0];
    const s = e.stand;
    const x = court(p.team, e.c)[0];
    const f = yaw(p.team, 0, 1);
    const jump = topspin(e);
    const c = (px, py) => court(p.team, [px, py]);
    const K = (t, nme, o) => a.key(t, nme, { run: 0, ...o });
    const both = (v, el, pa, w = 0, cu = 0.2) => ({ L: v, Le: el, Lp: pa, Lw: w, Lc: cu, R: v, Re: el, Rp: pa, Rw: w, Rc: cu });
    const y0 = Math.min(s[1] - 2.3, -11.4);
    const bx = x - 0.16;
    const C = [...e.c, e.h];
    const carry = both([0.02, -0.62, 0.52], [0.9, -0.5, -0.4], [-0.9, 0.35, 0.1], 0, 0.35);
    p.at = [bx, y0];
    a.path = [[-99, ...c(bx, y0)]];
    K(-3.0, 'stand', { w: 0.3, cp: 0.12, ...carry });
    K(-2.2, 'stand', { w: 0.3, cp: 0.06, ...carry });
    K(-1.62, 'stand', { h: 0.97, pit: 0.1, ...carry });
    const lift = jump ? -1.32 : -0.93;
    const up = jump ? -0.33 : -0.14;
    const down = jump ? 0.3 : 0.24;
    K(lift - 0.19, 'stand', { h: 0.92, pit: 0.14, ...carry, L: [0.0, -0.4, 0.72], R: [0.1, -0.45, 0.66] });
    K(lift, 'stand', { h: 0.95, pit: 0.06, L: [0.02, 0.1, 0.86], Le: [0.8, -0.8, 0], Lp: [-0.2, 1, 0.2], R: [0.16, 0.05, 0.62], Re: [1, -0.6, 0], Rp: [-0.6, 0.6, 0.3] });
    K(-0.7, 'stand', {
      h: 0.94,
      pit: 0.04,
      cp: -0.04,
      cy: -0.16,
      L: [0.05, 0.62, 0.68],
      Le: [0.8, -0.6, 0],
      Lp: [-0.1, 0.6, 0.6],
      R: [0.42, 0.42, 0.3],
      Re: [1, -0.1, -0.3],
      Rp: [-0.1, 0.1, 1],
    });
    K(-0.3, 'stand', {
      h: 0.89,
      pit: 0.06,
      cp: -0.12,
      cy: -0.42,
      L: [0.05, 0.74, 0.56],
      Le: [0.8, -0.6, 0],
      Lp: [-0.1, 0.4, 0.8],
      R: [0.5, 0.46, -0.16],
      Re: [0.8, 0.15, -0.6],
      Rp: [0.1, 0.1, 1],
      Rw: -0.2,
      Rc: 0.08,
    });
    K(-0.11, 'stand', {
      h: 1,
      pit: 0.02,
      cp: -0.14,
      cy: -0.4,
      cr: 0.03,
      L: [0.08, 0.58, 0.62],
      Le: [0.8, -0.6, 0],
      Lp: [-0.1, 0.2, 0.9],
      R: [0.5, 0.5, -0.18],
      Re: [0.8, 0.3, -0.5],
      Rp: [0.1, 0.1, 1],
      Rw: -0.2,
      Rc: 0.05,
    });
    K(0, 'stand', {
      h: 1,
      pit: 0.05,
      cp: 0,
      cy: 0.12,
      cr: -0.12,
      L: [0.2, -0.2, 0.52],
      Le: [0.8, -0.6, -0.5],
      Lp: [-1, 0, 0],
      R: [0.06, 0.93, 0.36],
      Re: [1, 0.1, 0],
      Rp: [0, 0, 1],
      Rw: 0,
      Rc: 0.03,
    });
    K(0.12, 'stand', {
      h: 1,
      pit: 0.1,
      cp: 0.1,
      cy: 0.18,
      L: [0.26, -0.62, 0.3],
      Le: [0.6, -0.3, -1],
      Lp: [-1, 0, 0],
      R: [0.0, 0.52, 0.8],
      Re: [1, 0, 0],
      Rp: [0, -0.3, 1],
      Rw: 0,
      Rc: 0.05,
    });
    a.key(down + 0.2, 'ready', { h: 0.92, pit: 0.24, o: 0.4, run: 1 });
    const yc = court(p.team, e.c)[1] - 0.28;
    const vx = 2.6;
    const path = [
      [-1.66, y0],
      [-1.22, y0 + 0.34],
      [-0.82, mix(y0, yc, 0.42)],
      [-0.42, yc - 0.98],
      [up, yc - (0 - up) * vx],
      [0, yc],
      [down, yc + down * vx * 0.9],
    ];
    for (const [t, y] of path) a.path.push([t, ...c(bx, y)]);
    a.manual.push([-0.5, down + 0.1]);
    const yu = yc - (0 - up) * vx;
    a.plant('R', up - 0.3, ...c(bx - 0.12, yu - 0.24), f - 0.35, { until: up, dur: 0.28, heel: true });
    a.plant('L', up - 0.12, ...c(bx + 0.14, yu + 0.06), f - 0.12, { until: up, dur: 0.24 });
    const rise = clamp(e.h - (a.hip + 1.215 * a.body.S) + 0.1, 0.12, 0.5);
    a.jumps.push({ t0: up, t1: down, rise, h0: 1.06, h1: 0.99, rec: 0 });
    a.airKeys.push(
      [up, { L: [0.1, -1, 0.0, 0.8], R: [0.1, -1, -0.12, 0.9] }],
      [0, { L: [0.12, -0.97, 0.02, 0.8], R: [0.11, -0.86, -0.36, 1.0] }],
      [down, { L: [0.14, -0.99, 0.12, 0.3], R: [0.14, -0.97, -0.12, 0.5] }],
    );
    const yl = yc + down * vx * 0.9;
    a.plant('L', down, ...c(bx + 0.12, yl + 0.2), f, { air: true, until: down + 0.1 });
    a.plant('R', down + 0.02, ...c(bx - 0.13, yl - 0.18), f, { air: true, until: down + 0.06 });
    a.reach.push({ hand: 'R', f: () => C, off: [0, -0.02, 0], tip: true, a: -0.07, b: -0.004, c: 0.004, d: 0.06 });
    p.at = [bx, yl];
    p.t = down;
    busy.set(p, down + 0.05);
    a.toss = { t: lift, c: [x - 0.05, mix(court(p.team, e.c)[1], y0, jump ? 0.62 : 0.72)], h: 1.5 };
  }
  {
    const a = server.a;
    const e = ev[0];
    const T = a.toss;
    const p = world(...court(server.team, T.c), T.h);
    const q = world(...e.c, e.h);
    const D = -T.t;
    const v = q.clone().sub(p).divideScalar(D);
    v.y += (G * D) / 2;
    fl.legs.unshift({ t0: T.t, t1: 0, p, v, g: G, kind: 'toss' });
  }

  /* ---- everyone else at the serve ---- */
  for (const p of all) {
    if (p === server) continue;
    const a = p.a;
    const s = p.team === R.serve;
    if (p.passer) a.key(T0, 'receive', { h: 0.95, pit: 0.26 }).key(-1.0, 'receive').key(-0.15, 'receive', { h: 0.83 }).key(0.3, 'receive', { h: 0.87 });
    else if (s && p.front) a.key(T0, 'net', { w: 0.36 }).key(0, 'net');
    else a.key(T0, 'stand', { w: 0.34, h: 0.98 }).key(-0.6, 'ready', { h: 0.93, pit: 0.22, o: 0.5 }).key(0, 'ready', { h: 0.9 });
    p.t = 0.02;
    a.to(0.02, ...court(p.team, p.at));
  }

  /* base and court shapes, in team space */
  const NETX = { L: 1.7, M: 4.45, R: 7.2 };
  const baseSpot = (p) => (p.front ? [NETX[p.job], -0.78] : { LB: [1.9, -5.9], MB: [4.5, -7.4], RB: [7.2, -5.8] }[p.job]);
  const face = (team) => yaw(team, 0, 1);
  /* base, shaded by whoever is about to touch the next attack: the file says they got there, so they read it */
  const coming = (team, t) => {
    const i = ev.findIndex((e) => e.t > t && e.skill === 'A' && e.team !== team);
    if (i < 0) return null;
    const b = ev[i + 1] && ev[i + 1].skill === 'B' ? ev[i + 1] : null;
    const d = ev[i + (b ? 2 : 1)];
    return { hit: ev[i], blk: b && b.team === team ? b : null, dig: d && d.team === team && d.skill !== 'B' ? d : null };
  };
  const shade = (team, p, t) => {
    const q = [...baseSpot(p)];
    const c = coming(team, t);
    if (!c) return q;
    const quick = 'QN'.includes(c.hit.tempo);
    if (p.front && (quick || (c.blk && c.blk.p === p))) {
      const x = court(team, c.blk && c.blk.p === p ? c.blk.c : c.hit.cross || c.hit.c)[0];
      const k = c.blk && c.blk.p === p ? (quick ? 0.85 : 0.4) : 0.22;
      q[0] += clamp((x - q[0]) * k, -2.2, 2.2);
    }
    if (c.dig && c.dig.p === p && !(c.blk && c.blk.p === p)) {
      const d = court(team, c.dig.c);
      const r = 0.6 + 2.4 * Math.max(0, c.dig.t - c.hit.t - 0.12) + (quick ? 0.4 : 1.6);
      const l = dist(q, d);
      if (l > r) {
        q[0] = mix(d[0], q[0], r / l);
        q[1] = mix(d[1], q[1], r / l);
      }
    }
    return q;
  };
  const toBase = (team, t0, t1, skip = []) => {
    for (const p of P[team]) {
      const s0 = skip.includes(p) ? null : when(p, t0, t1);
      if (s0 !== null)
        go(p, s0 + 0.05 + (0.12 * (p.a.seed % 5)) / 5, t1, shade(team, p, t0), {
          face: face(team),
          pose: p.front ? 'net' : 'ready',
          ov: p.front ? { w: 0.4 } : { h: 0.9, pit: 0.26 },
        });
    }
  };
  /* hitters and helpers get into position while the setter has the ball */
  const runOffense = (team, t0, tSet, eSet, eHit, skip) => {
    const good = !eSet || !'-!'.includes(eSet.prevGrade || '');
    const hit = eHit && eHit.p;
    const setP = eSet && eSet.p;
    const spot = eSet ? court(team, eSet.c) : [5.6, -1.4];
    for (const p of P[team]) {
      const s0 = skip.includes(p) || p === setP ? null : when(p, t0, tSet);
      if (s0 === null) continue;
      let to;
      let pose = 'stand';
      let ov = { h: 0.96, pit: 0.12 };
      if (p === hit) {
        if (eHit.h < 2.5) continue;
        const c = court(team, eHit.c);
        const u = laneDir(c[0], eHit.code, eHit.tempo, c[1] < -2.4);
        const l = Math.hypot(...u);
        const q = [c[0] - (u[0] / l) * 3.55, c[1] - (u[1] / l) * 3.55];
        go(p, s0 + 0.05, Math.max(s0 + 0.4, Math.min(tSet + 0.1, eHit.t - 1.65)), q, { face: toward(team, q, [spot[0], -0.5]), pose, ov, fast: true });
        continue;
      }
      if (p.S) to = eSet ? [clamp(spot[0] + 1.6, 1, 8.3), -2.6] : [5.6, -1.5];
      else if (p.front && p.job === 'M') to = [clamp(spot[0] - 0.9, 2.6, 6.2), -3.1];
      else if (p.front && p.job === 'L') to = [0.35, -4.2];
      else if (p.front) to = [8.8, -3.9];
      else if (p.lib || p.pos === 'DS') to = [clamp(spot[0] - 2.4, 2, 6), -5.2];
      else if (p.job === 'RB') to = [7.2, -6.0];
      else to = [4.4, -6.3];
      if (!p.front) {
        pose = 'ready';
        ov = { h: 0.93, pit: 0.22, o: 0.6 };
      }
      go(p, s0 + 0.12 + (0.16 * ((p.a.seed * 3) % 7)) / 7, tSet - 0.05, to, { face: toward(team, to, [spot[0], -0.5]), pose, ov });
    }
    return good;
  };
  /* everyone near the hitter gets low for a ball that comes back off the block */
  const cover = (team, t0, tHit, eHit, skip) => {
    const h = court(team, eHit.c);
    const s = h[0] < 3 ? 1 : h[0] > 6 ? -1 : 0;
    const slots = s
      ? [
          [h[0] + s * 1.75, h[1] - 0.9],
          [h[0] + s * 1.15, h[1] - 2.5],
          [clamp(h[0] - s * 0.35, 0.2, 8.8), h[1] - 2.9],
          [h[0] + s * 3.3, h[1] - 3.6],
          [h[0] + s * 3.4, h[1] - 5.8],
        ]
      : [
          [h[0] - 1.8, h[1] - 1.1],
          [h[0] + 1.8, h[1] - 1.1],
          [h[0], h[1] - 2.8],
          [h[0] - 2.2, h[1] - 4.4],
          [h[0] + 2.2, h[1] - 4.6],
        ];
    const ps = P[team].filter((p) => p !== eHit.p && !skip.includes(p) && free(p, t0));
    // the file says who picked up the ball off the block, so that player covers close to where it came down
    const i = ev.indexOf(eHit);
    const up = i >= 0 && ev[i + 1] && ev[i + 1].skill === 'B' ? ev[i + 2] : null;
    const got = up && up.team === team && up.p !== eHit.p && ps.includes(up.p) ? up.p : null;
    let pairs;
    if (got) {
      const c = court(team, up.c);
      slots.sort((x, y) => dist(x, c) - dist(y, c));
      const l = dist(slots[0], c);
      const r = 0.5 + 2 * Math.max(0, up.t - ev[i + 1].t);
      const q = l > r ? [mix(c[0], slots[0][0], r / l), mix(c[1], slots[0][1], r / l)] : slots[0];
      pairs = [[got, q], ...assign(ps.filter((p) => p !== got), slots.slice(1))];
    } else pairs = assign(ps, slots);
    for (const [p, q] of pairs)
      go(p, t0 + 0.08, tHit - 0.05, [clamp(q[0], 0.1, 8.9), clamp(q[1], -8, -1.2)], { face: toward(team, q, [h[0], 0]), pose: dist(q, h) < 3.4 ? 'low' : 'ready', fast: true });
  };
  /* the other side reads the set, sends its blockers and digs around them */
  const defend = (team, t0, eHit, eBlk, eDig, quick) => {
    const h = court(team, eHit.c);
    const x = clamp(court(team, eHit.cross || [eHit.c[0], 0])[0], 0.3, 8.7);
    const t = eHit.t;
    const deep = -h[1] * -1 > 3;
    const nb = eHit.blockers ?? (quick ? 1 : 2);
    const F = P[team].filter((p) => p.front);
    const bb = P[team].filter((p) => !p.front);
    const soft = eHit.style === 'T';
    void deep;
    void soft;
    const gap = (p) => Math.abs(p.at[0] - x) - (p.job === 'M' ? 0.9 : 0) + Math.max(0, -p.at[1] - 1.2) * 0.8 + Math.max(0, p.t - t0) * 3;
    const want = Math.max(nb, eBlk ? 1 : 0);
    // someone the coach put at the net blocks before anyone else, and someone pulled off it does not
    const put = (p) => wish(p, t, 0.6);
    const first = (p) => (eBlk && eBlk.p === p ? -9 : put(p) ? -4 : 0);
    const near = F.filter((p) => (!(eDig && eDig.p === p) && !(put(p) && put(p)[1] < -1.3)) || (eBlk && eBlk.p === p)).sort((a, b) => first(a) - first(b) || gap(a) - gap(b));
    const bl = near
      .slice(0, Math.min(3, want))
      .filter((p) => (eBlk && eBlk.p === p) || (free(p, t0) && Math.hypot(p.at[0] - x, p.at[1] + 0.6) < 0.7 + 3.4 * Math.max(0, t - 0.3 - Math.max(t0, p.t))));
    const list = bl.sort((a, b) => NETX[a.job] - NETX[b.job]);
    const mid = eBlk && eBlk.p && list.includes(eBlk.p) ? null : x;
    list.forEach((p, i) => {
      let bx = x + (i - (list.length - 1) / 2) * 0.62;
      if (mid === null) bx = court(team, eBlk.c)[0] + (i - list.indexOf(eBlk.p)) * 0.62;
      if (put(p) && !(eBlk && eBlk.p === p)) bx = put(p)[0];
      doBlock({ p, t, x: clamp(bx, 0.35, 8.65), hit: x, eBlk: eBlk && eBlk.p === p ? eBlk : null, t0, quick });
      busy.set(p, t + 0.5);
    });
    const within = (p, q) => {
      if (!eDig || eDig.p !== p) return;
      const c = court(team, eDig.c);
      const reach = 0.45 + 2.2 * Math.max(0, eDig.t - ev[ev.indexOf(eDig) - 1].t - 0.1);
      const d = dist(q, c);
      if (d > reach) {
        const k = 1 - reach / d;
        q[0] = mix(q[0], c[0], k);
        q[1] = mix(q[1], c[1], k);
      }
    }; // the player who digs it had read it
    for (const p of F)
      if (!list.includes(p) && when(p, t0, t) !== null) {
        const side = NETX[p.job];
        const q = put(p) || (nb === 0 ? [side, -2.6] : [mix(side, 4.5, 0.25), -2.9]);
        within(p, q);
        go(p, when(p, t0, t) + 0.1, t - 0.08, q, { face: toward(team, q, h), pose: 'ready', ov: { h: 0.86 } });
      }
    // back row: line, deep middle, cross
    const right = x > 5.6;
    const left = x < 3.4;
    const slots = right
      ? [
          [1.9, -5.3],
          [5.6, -7.7],
          [8.1, -6.0],
        ]
      : left
        ? [
            [0.9, -6.0],
            [3.4, -7.7],
            [7.1, -5.3],
          ]
        : [
            [1.6, -5.4],
            [4.5, -7.6],
            [7.4, -5.4],
          ];
    const order = { LB: 0, MB: 1, RB: 2 };
    for (const p of bb) {
      const s0 = when(p, t0, t);
      if (s0 === null) continue;
      const q = put(p) || [...slots[order[p.job]]];
      within(p, q);
      go(p, s0 + 0.1, t - 0.1, q, { face: toward(team, q, [h[0], h[1]]), pose: 'low', ov: { h: 0.8 } });
    }
  };

  /* one block: get there with open, cross, close if there is time; otherwise go straight up */
  const doBlock = (b) => {
    const { p, t } = b;
    const a = p.a;
    cut(p, b.t0 + 0.02);
    const team = p.team;
    const tb = b.eBlk ? b.eBlk.t : t + 0.06;
    const land = court(team, [b.x, -0.5]);
    const from = Math.max(p.t + 0.02, b.t0 + 0.02);
    const jumpAt = tb - 0.56 * 0.47;
    {
      const can = 0.35 + 3.4 * Math.max(0, jumpAt - from - 0.1);
      if (!b.eBlk && Math.abs(b.x - p.at[0]) > can) {
        b.x = p.at[0] + Math.sign(b.x - p.at[0]) * can;
        land[0] = court(team, [b.x, 0])[0];
      }
    }
    if (p.at[1] < -1.25 && jumpAt - from > 0.8) {
      const sx = Math.sign(b.x - p.at[0]) || 1;
      go(p, from, jumpAt - 0.64, [b.x - sx * Math.min(1.0, Math.abs(b.x - p.at[0])), -0.66], { pose: 'net', ov: { h: 0.9, w: 0.46 }, fast: true, top: 7.4 });
    }
    const dx = b.x - p.at[0];
    const room = jumpAt - from;
    const far = Math.abs(dx);
    let step = 0;
    let pre = null;
    const s = team === 'A' ? 1 : -1;
    if (far > 0.55 && room > 0.72) {
      step = Math.sign(dx) * s;
      const run = Math.max(0, Math.min(far - 1.05, (b.eBlk ? 4.6 : 3.1) * (jumpAt - 0.64 - from - 0.12)));
      const last = b.eBlk ? far - run : Math.min(1.85, far - run);
      b.x = p.at[0] + Math.sign(dx) * (run + last);
      land[0] = court(team, [b.x, 0])[0];
      if (run > 0.15) go(p, from, jumpAt - 0.64, [p.at[0] + Math.sign(dx) * run, -0.62], { pose: 'net', ov: { h: 0.9, w: 0.46 }, fast: true });
      else a.to(Math.max(from, p.t + 0.02), ...court(p.team, p.at));
      pre = court(team, p.at);
    } else if (far > 0.1 && p.t < jumpAt - 0.5) go(p, from, jumpAt - 0.3, [b.x, -0.55], { pose: 'net', ov: { h: 0.9 } });
    const reachX = p.at[0];
    if (!pre && !b.eBlk && Math.abs(reachX - b.x) > 0.5) {
      land[0] = court(team, [mix(reachX, b.x, 0.5), 0])[0];
    }
    const hx = b.eBlk ? b.eBlk.c[0] : land[0] + (court(team, [b.hit, 0])[0] - land[0]) * 0.18;
    a.block({ t: tb, touch: !!b.eBlk, B: land, H: [hx, -s * -0.02, b.eBlk ? b.eBlk.h + 0.02 : 2.55], step: step || undefined, face: nearYaw(a, face(team)), from: pre || undefined, hang: 0.54 });
    p.at = court(team, a.lastPos);
    p.t = a.tLand + 0.2;
    a.key(a.tLand + 0.55, 'net', { h: 0.92, o: 0.6 });
    b.done = true;
  };

  const incoming = (t) => {
    const l = fl.leg(t - 0.001);
    const u = t - l.t0;
    const v = l.v.clone();
    v.y -= l.g * u;
    return v;
  };
  const outgoing = (t) => fl.leg(t + 0.001).v.clone();
  const plate = (t) => {
    const i = incoming(t).normalize();
    const o = outgoing(t).normalize();
    const m = o.sub(i);
    if (m.lengthSq() < 1e-4) m.set(0, 1, 0);
    m.normalize();
    if (m.y < 0.35) {
      m.y = 0.35;
      m.normalize();
    }
    return [m.x, -m.z, m.y];
  };
  /* pass, dig or free ball */
  const passBall = (e, t0) => {
    const p = e.p;
    const a = p.a;
    cut(p, t0 + 0.08);
    {
      const f0 = Math.max(p.t + 0.02, t0 + 0.06);
      pull(e, court(p.team, p.at), dist(e.c, court(p.team, p.at)) - 0.75 - 4.2 * Math.max(0, e.t - 0.1 - f0));
    }
    const c = court(e.team, e.c);
    const inn = incoming(e.t);
    const out = outgoing(e.t);
    const fromDir = [-inn.x, inn.z];
    const toDir = [out.x, -out.z];
    const nrm = (v) => {
      const l = Math.hypot(...v) || 1;
      return [v[0] / l, v[1] / l];
    };
    const [f0, f1] = [nrm(fromDir), nrm(toDir)];
    const fx = f0[0] * 0.72 + f1[0] * 0.28;
    const fy = f0[1] * 0.72 + f1[1] * 0.28;
    let fc = yawOf(fx, fy);
    const room = e.t - Math.max(t0, p.t);
    const h = e.h;
    const low = h < 0.7;
    const stand = low ? 0.48 : 0.44;
    let f = nrm([Math.sin(fc), -Math.cos(fc)]);
    let spotW = [e.c[0] - f[0] * stand, e.c[1] - f[1] * stand];
    let spot = court(e.team, spotW);
    let d = dist(p.at, spot);
    {
      const me = court(e.team, p.at);
      const can = 0.1 + 3.6 * Math.max(0, e.t - 0.1 - Math.max(p.t + 0.02, t0 + (e.skill === 'R' ? 0.16 : 0.06)));
      const l = dist(e.c, me);
      if (d > can && l > 0.25) {
        f = [(e.c[0] - me[0]) / l, (e.c[1] - me[1]) / l];
        fc = yawOf(...f);
        spotW = [e.c[0] - f[0] * stand, e.c[1] - f[1] * stand];
        spot = court(e.team, spotW);
        d = dist(p.at, spot);
      }
    } // no time to get behind it: go straight at the ball
    const short = d > 0.45 + 3.4 * Math.max(0, room - 0.1);
    const from = Math.max(p.t + 0.02, t0 + (e.skill === 'R' ? 0.16 : 0.06));
    a.to(from, ...court(p.team, p.at));
    const arrive = Math.min(e.t - 0.1, from + 0.22 + d / 3.0);
    const N = plate(e.t);
    const kn = low
      ? { h: h < 0.52 || short ? 0.56 : 0.64, pit: 0.62, cp: 0.36, w: 0.74, lead: Math.min(0.3, Math.max(0.16, room * 0.6)) }
      : { h: 0.8, pit: 0.46, w: 0.58, lead: 0.34 };
    a.dig({ t: e.t, C: [...e.c, h], face: nearYaw(a, fc), n: N, stand, arrive: Math.max(from + 0.06, arrive), hold: 0.2, ...kn });
    a.firm = [...(a.firm || []), [e.t - 0.15, e.t + 0.12]];
    const g = nrm([Math.sin(fc), -Math.cos(fc)]);
    p.at = court(e.team, [spotW[0] + g[0] * 0.05, spotW[1] + g[1] * 0.05]);
    p.t = e.t + 0.2;
    busy.set(p, e.t + 0.22);
    void c;
  };
  const nearYaw = (a, y) => {
    const l = a.head[a.head.length - 1][1];
    while (y - l > Math.PI) y -= 2 * Math.PI;
    while (y - l < -Math.PI) y += 2 * Math.PI;
    return y;
  };
  const setBall = (e, t0, next) => {
    const p = e.p;
    const a = p.a;
    if (!e.bump) cut(p, t0 + 0.1);
    pull(e, court(p.team, p.at), dist(e.c, court(p.team, p.at)) - 0.4 - 4.0 * Math.max(0, e.t - 0.2 - Math.max(p.t + 0.02, t0 + 0.1)));
    const c = court(e.team, e.c);
    const to = next ? next.c : court(e.team, [4.5, 5]);
    const own = p.S || p.set >= 0;
    const room = e.t - Math.max(t0, p.t);
    if (e.bump) return 'bump';
    void room;
    const left = [court(e.team, [0, 0])[0] - e.c[0], 0];
    const dx = own && c[1] > -4 ? Math.sign(left[0] || -1) : to[0] - e.c[0];
    const dy = own && c[1] > -4 ? 0.12 * (e.team === 'A' ? 1 : -1) : to[1] - e.c[1];
    const fc = nearYaw(a, yawOf(dx, dy));
    const f = [Math.sin(fc), -Math.cos(fc)];
    const sp = court(e.team, [e.c[0] - f[0] * 0.13, e.c[1] - f[1] * 0.13]);
    const d = dist(p.at, sp);
    const from = Math.max(p.t + 0.02, t0 + (p.S ? 0.05 : 0.22));
    a.to(from, ...court(p.team, p.at));
    const arrive = clamp(from + 0.3 + d / 2.7, from + 0.12, e.t - 0.26);
    if (d > 1.2) a.turn(from, a.head[a.head.length - 1][1]);
    a.key(from + 0.2, 'stand', { h: 0.96 });
    a.set({ t: e.t, C: [...e.c, e.h], to, face: fc, arrive });
    a.firm = [...(a.firm || []), [e.t - 0.2, e.t + 0.15]];
    p.at = [sp[0], sp[1]];
    p.t = e.t + 0.26;
    busy.set(p, e.t + 0.34);
    return 'set';
  };
  const laneDir = (x, code, tempo, deep) =>
    tempo === 'N' ? [1, 0.28] : deep ? [0.05, 1] : x < 3 ? [0.44, 0.9] : x > 6.2 ? [-0.22, 0.97] : tempo === 'Q' ? [code === 'X2' ? 0.4 : 0.16, 1] : [0.12, 1];
  const approach = (e, t0, fake) => {
    const p = e.p;
    const a = p.a;
    cut(p, t0);
    const c = court(e.team, e.c);
    const deep = c[1] < -2.4;
    const d0 = laneDir(c[0], e.code, e.tempo, deep);
    const dir = e.team === 'A' ? d0 : [-d0[0], -d0[1]];
    const slide = e.tempo === 'N' && !fake && e.t - Math.max(p.t, t0) > 1.5;
    const C = [...e.c, e.h];
    const rise = clamp(e.h - (a.hip + 1.215 * a.body.S) + 0.03, 0.3, 0.68);
    const to = e.t - Math.sqrt((2 * rise) / G) * 0.98;
    const from = Math.max(p.t + 0.02, t0);
    const L_ = Math.hypot(...d0);
    const u = [d0[0] / L_, d0[1] / L_];
    if (e.h < 2.5) {
      // a free swing from deep: feet on the floor
      const y = nearYaw(a, yaw(e.team, 0.05, 1));
      const sp = [c[0] - 0.16, c[1] - 0.34];
      go(p, from, e.t - 0.3, sp, { face: y });
      const K = (dt, o) => a.key(e.t + dt, 'stand', { run: 0, w: 0.4, ...o });
      K(-0.34, { h: 0.95, cy: -0.3, L: [0.05, 0.7, 0.6], R: [0.5, 0.3, 0.0] });
      K(-0.12, { h: 0.97, cy: -0.5, cp: -0.15, L: [0.05, 0.7, 0.5], R: [0.5, 0.46, -0.2], Re: [0.8, 0.2, -0.5], Rp: [0.1, 0.1, 1] });
      K(0, { h: 1, cy: 0.15, cr: -0.15, L: [0.2, -0.3, 0.5], R: [0.05, 0.95, 0.3], Re: [1, 0, 0], Rp: [0, 0, 1] });
      K(0.14, { h: 0.97, cy: 0.3, cp: 0.15, R: [0, 0.2, 0.9], L: [0.25, -0.6, 0.2] });
      a.key(e.t + 0.45, 'ready', { h: 0.92 });
      a.reach.push({ hand: 'R', f: () => C, off: [0, -0.04, 0], tip: true, a: e.t - 0.06, b: e.t - 0.004, c: e.t + 0.004, d: e.t + 0.06 });
      p.t = e.t + 0.3;
      busy.set(p, e.t + 0.3);
      return;
    }
    if (slide) {
      const T = [c[0] - u[0] * 1.07, c[1] - 0.34 - u[1] * 1.0];
      const s0 = [T[0] - u[0] * 2.7, T[1] - u[1] * 2.7];
      const by = to - 1.1;
      go(p, from, by, s0, { pose: 'stand', ov: { h: 0.96 } });
      a.slide({ t: e.t, C, dir, fake });
    } else {
      const hip = [c[0] - u[0] * 0.34 - u[1] * 0.17 * 1, c[1] - u[1] * 0.34 + u[0] * 0.17];
      const T = [hip[0] - u[0] * 0.34, hip[1] - u[1] * 0.34];
      const room = to - from;
      const far = dist(p.at, T);
      let steps = 4;
      let back = 2.9;
      if (room < 1.45 || far > 4.4 * 0.62 * room) {
        steps = 3;
        back = 1.7;
      }
      if (room < 0.95) {
        steps = 2;
        back = Math.min(0.9, far);
      }
      const m0 = to - (steps === 4 ? 1.22 : steps === 3 ? 0.86 : 0.62);
      const s0 = [T[0] - u[0] * back, T[1] - u[1] * back];
      const back_ = far < back && room < 2.0 ? Math.max(0.5, far) : back;
      const s1 = [T[0] - u[0] * back_, T[1] - u[1] * back_];
      go(p, from, m0, s1, { pose: 'stand', ov: { h: 0.96, pit: 0.14 }, face: yaw(e.team, u[0], u[1]), fast: room < 2 });
      void s0;
      let run = dir;
      let off = false;
      if (dist(p.at, s1) > 0.3) {
        const w = [T[0] - p.at[0], T[1] - p.at[1]];
        const l = Math.hypot(...w) || 1;
        off = true;
        if (w[1] / l > 0.2 && l > 0.6) {
          const k = [w[0] / l, w[1] / l];
          run = e.team === 'A' ? k : [-k[0], -k[1]];
        }
      }
      a.attack({
        t: e.t,
        C,
        dir: run,
        open: c[0] < 3 ? 0.62 : c[0] > 6.2 ? 0.12 : 0.34,
        steps: off && steps === 4 && dist(p.at, T) < 1.7 ? 3 : steps,
        back: back_,
        fake,
        first: off ? false : undefined,
        jump: fake ? 0.4 : undefined,
      });
    }
    p.at = court(e.team, a.lastPos);
    p.t = a.tLand + 0.22;
    busy.set(p, a.tLand + 0.25);
    a.key(a.tLand + 0.5, 'ready', { h: 0.9, o: 0.5 });
  };

  /* ---- walk through the rally ---- */
  toBase(R.serve, 0.02, (ev[1] ? ev[1].t : dead) + 0.5, [server]);
  go(server, 0.3, (ev[2] ? ev[2].t : 2.4) + 0.2, baseSpot(server), { face: face(server.team), pose: 'ready', fast: true });
  for (let i = 1; i < n; i++) {
    const e = ev[i];
    const prev = ev[i - 1];
    const next = ev[i + 1];
    const T = e.team;
    const O = other(T);
    if (!e.p) {
      continue;
    }
    if (e.skill === 'A') {
      // planned with the set, or a ball hit straight over
      if (!e.done) {
        approach(e, prev.t - 0.1);
        e.done = true;
        if (next && next.skill === 'B' && ev[i + 2] && ev[i + 2].team === T) cover(T, prev.t + 0.2, e.t, e, []);
        if (prev.skill !== 'E')
          defend(
            O,
            prev.t + 0.3,
            e,
            next && next.skill === 'B' ? next : null,
            next && next.skill === 'B' ? (ev[i + 2] && ev[i + 2].team === O ? ev[i + 2] : null) : next && next.team === O ? next : null,
            false,
          );
      }
      continue;
    }
    if (e.skill === 'B') continue; // with the block plan
    if (e.skill === 'E' || e.skill === 'O') {
      const hit = next && next.skill === 'A' && next.team === T ? next : null;
      const how = setBall(e, prev.t, next);
      if (how === 'bump') {
        passBall(e, prev.t);
      }
      if (hit) {
        hit.done = true;
        approach(hit, Math.min(prev.t + 0.15, hit.t - 1.9));
        const quick = hit.tempo === 'Q';
        const blk = ev[i + 2] && ev[i + 2].skill === 'B' ? ev[i + 2] : null;
        const aft = ev[i + (blk ? 3 : 2)];
        const dg = aft && aft.team === O ? aft : null;
        // the middle runs a quick to hold the block, if the pass allows it
        const mb = P[T].find((p) => p.front && p.job === 'M' && p !== hit.p && p !== e.p && !(prev.p === p));
        const okPass = '#+!'.includes(prev.grade || '#') && court(T, e.c)[1] > -3;
        const sx = court(T, e.c)[0];
        let decoy = null;
        if (mb && okPass && !quick && hit.tempo !== 'N' && free(mb, e.t - 0.5) && e.t - mb.t > 0.9) {
          const f = { team: T, p: mb, c: court(T, [clamp(sx - 0.75, 1.5, 7.5), -0.85]), h: 2.72, t: e.t + 0.4, tempo: 'Q', code: 'X1' };
          if (Math.abs(court(T, f.c)[0] - court(T, hit.c)[0]) > 1.8) {
            approach(f, prev.t + 0.2, true);
            decoy = mb;
          }
        }
        cover(T, e.t + 0.14, hit.t, hit, [decoy].filter(Boolean).concat(e.p === hit.p ? [] : []));
        if (e.p !== hit.p) {
          const h = court(T, hit.c);
          const q = [mix(court(T, e.c)[0], h[0], 0.45), -2.0];
          if (free(e.p, hit.t) && hit.t - e.p.t > 0.4) go(e.p, e.p.t + 0.05, hit.t - 0.05, q, { face: toward(T, q, h), pose: 'low', ov: { h: 0.84 } });
        }
        defend(O, e.t + (quick ? 0.0 : 0.16), hit, blk, dg, quick);
        if (decoy) busy.set(decoy, decoy.a.tLand + 0.25);
      } else if (next && next.team === O) {
        toBase(T, e.t + 0.2, next.t + 0.6, [e.p]);
        for (const p of P[O]) if (p !== next.p && free(p, e.t + 0.3)) go(p, e.t + 0.3, next.t, p.front ? [NETX[p.job], -2.6] : baseSpot(p), { face: face(O), pose: 'ready' });
      }
      continue;
    }
    // first contact: serve receive, dig, cover, free ball
    passBall(e, prev.t);
    const st = next && next.team === T && (next.skill === 'E' || next.skill === 'O') ? next : null;
    const hit = st ? (ev[i + 2] && ev[i + 2].skill === 'A' && ev[i + 2].team === T ? ev[i + 2] : null) : next && next.skill === 'A' && next.team === T ? next : null;
    const was = prev.skill === 'S' || prev.skill === 'B' || prev.team !== T;
    const t0 = e.skill === 'R' ? Math.max(0.25, e.t - 0.75) : e.t + 0.1;
    if (st || hit) {
      const tSet = st ? st.t : hit.t;
      if (st) st.prevGrade = e.grade;
      runOffense(T, t0, tSet, st, hit, [e.p]);
      if (e.p !== (hit && hit.p) && e.p !== (st && st.p) && tSet - e.t > 0.7) {
        const q = e.p.front && !e.p.S && e.p.job !== 'M' ? [e.p.job === 'L' ? 0.4 : 8.7, -4.2] : [clamp(e.p.at[0], 1.5, 7.5), clamp(e.p.at[1] + 0.8, -6.4, -4.4)];
        go(e.p, e.t + 0.32, tSet + 0.1, q, { face: face(T), pose: 'stand', ov: { h: 0.95, pit: 0.14 } });
      }
      if (was) toBase(O, prev.skill === 'S' ? 0.4 : prev.t + 0.55, tSet - 0.1);
    } else if (next && next.team === O) {
      toBase(T, e.t + 0.3, next.t + 0.5, [e.p]);
    }
  }

  return finish();

  /* ---- after the whistle, then work out every frame ---- */
  function finish() {
    const win = R.won || (ev[n - 1].grade === '=' ? other(ev[n - 1].team) : ev[n - 1].team);
    const c0 = [4.5, -3.6];
    const w = P[win];
    const angs = w.map((p) => Math.atan2(p.at[1] - c0[1], p.at[0] - c0[0]));
    const order = w.map((p, i) => [angs[i], p]).sort((a, b) => a[0] - b[0]);
    order.forEach(([ang, p], i) => {
      const th = ang * 0.0 + -Math.PI + ((i + 0.5) * Math.PI) / 3;
      const q = [c0[0] + Math.cos(th) * 0.95, c0[1] + Math.sin(th) * 0.95];
      const t = Math.max(dead + 0.22 + 0.1 * (p.a.seed % 4), p.t + 0.05);
      p.a.key(t + 0.05, 'ready', { h: 0.94, o: 0.4 });
      if (p.a.seed % 3 !== 1) p.a.key(t + 0.4, 'cheer', { run: 0.6, o: 0.95 }).key(t + 0.85, 'cheer', { run: 0.6, o: 0.9 });
      go(p, t + 0.12, T1 - 0.7, q, { face: toward(win, q, c0), free: true });
      p.a.key(Math.max(p.t, t + 1.3), p.a.seed % 2 ? 'clap' : 'hug', { run: 0.3 }).key(T1 + 0.2, 'stand', { h: 0.98 });
    });
    for (const p of P[other(win)]) {
      const t = Math.max(dead + 0.35 + 0.12 * (p.a.seed % 4), p.t + 0.05);
      p.a.key(t + 0.5, p.a.seed % 3 === 0 ? 'hips' : 'stand', { cp: 0.2 }).key(T1 + 0.2, p.a.seed % 3 === 0 ? 'hips' : 'stand', { cp: 0.18 });
      const q = [mix(p.at[0], 4.5, 0.35), mix(p.at[1], -4.2, 0.35)];
      go(p, t + 0.35, T1, q, { face: toward(other(win), q, [4.5, -3.4]) });
    }
    spread();
    const look = eyes();
    const s = server.a;
    const ordered = [s, ...all.map((p) => p.a).filter((a) => a !== s)];
    s.bake(T0, T1, fl.at, look);
    const mid = (t) => {
      const [l, r] = ['hand_l', 'hand_r'].map((b) => s.at(t, b));
      const f = s.rot(t, 'pelvis');
      return l.lerp(r, 0.5).add(V3(0, 0.04, 0.1).applyQuaternion(f));
    };
    const tz = fl.legs[0].t0;
    const tp = fl.legs[0].p;
    fl.held = (t) => mid(t).lerp(tp, smooth((t - tz + 0.35) / 0.35));
    const job = ordered.slice(1).map((a) => () => a.bake(T0, T1, fl.at, look));
    return { actors: ordered, jobs: job, ev, fl, T0, T1, dead, P, win, server, fixes, look, rally: R };
  }
  /*
   * Takes a player's planned path to the spots a coach gave them and back. While they play the ball they
   * are where the file says, so the way there starts after one touch and is over before the next.
   */
  function moved(p, plan, dt) {
    const a = p.a;
    const locks = [];
    for (const e of ev) if (e.p === p) locks.push([e.t - 0.4, e.t + 0.3]);
    const loose = [];
    for (const w of a.manual) (locks.some((l) => l[0] < w[1] && l[1] > w[0]) ? locks : loose).push([w[0] - 0.12, w[1] + 0.1]);
    locks.sort((x, y) => x[0] - y[0]);
    p.locks = locks;
    p.put = plan.map(() => [0, 0]);
    const mine = fixes.filter((f) => f.who === p.id).sort((x, y) => x.t - y.t);
    if (!mine.length) return plan;
    const at = (t) => {
      const x = clamp((t - T0) / dt, 0, plan.length - 1.001);
      const i = Math.floor(x);
      return [0, 1].map((c) => mix(plan[i][c], plan[i + 1][c], x - i));
    };
    const FAST = 3.6;
    const nodes = []; // { a, b, d }: off by d from a to b
    for (const f of mine) {
      if (locks.some((l) => f.t > l[0] && f.t < l[1])) {
        f.stuck = true;
        continue;
      }
      const [prev, next] = [[...locks].reverse().find((l) => l[1] <= f.t), locks.find((l) => l[0] >= f.t)];
      const o = at(f.t);
      let d = [f.x - o[0], f.y - o[1]];
      const far = Math.hypot(...d);
      const room = Math.min(prev ? (f.t - prev[1]) * FAST : 99, next ? (next[0] - f.t) * FAST : 99);
      if (far > room) {
        d = d.map((v) => (v * room) / far);
        f.short = true;
      }
      const hold = loose.find((w) => f.t > w[0] && f.t < w[1]) || [f.t - 0.1, f.t + 0.25];
      nodes.push({ a: Math.max(hold[0], prev ? prev[1] : -99), b: Math.min(hold[1], next ? next[0] : 99), d, lo: prev ? prev[1] : -99, hi: next ? next[0] : 99 });
    }
    const zero = [0, 0];
    const run = (from, to, d) => clamp(d / 2.4, 0.35, Math.max(0.05, to - from));
    const offAt = (t) => {
      const j = nodes.findIndex((n) => t < n.a);
      const next = j < 0 ? null : nodes[j];
      const prev = j < 0 ? nodes[nodes.length - 1] : nodes[j - 1];
      if (prev && t <= prev.b) return prev.d;
      if (prev && next && next.lo < prev.b) {
        const u = smooth((t - prev.b) / Math.max(0.05, next.a - prev.b));
        return [mix(prev.d[0], next.d[0], u), mix(prev.d[1], next.d[1], u)];
      }
      const out = [0, 0];
      if (prev) {
        const k = 1 - smooth((t - prev.b) / run(prev.b, prev.hi, Math.hypot(...prev.d)));
        out[0] += prev.d[0] * k;
        out[1] += prev.d[1] * k;
      }
      if (next) {
        // before the serve there is time to have stood there all along
        const k = next.a < 0.9 && next.lo < 0 ? 1 : 1 - smooth((next.a - t) / run(next.lo, next.a, Math.hypot(...next.d)));
        out[0] += next.d[0] * k;
        out[1] += next.d[1] * k;
      }
      return out;
    };
    // a jump goes straight up and down, so its feet and hands all move by the same amount
    const jump = loose.map((w) => ({ w, d: offAt(w[0]) }));
    const full = (t) => {
      const j = jump.find((x) => t > x.w[0] && t < x.w[1] + 0.4);
      if (!j) return offAt(t);
      const u = smooth((t - j.w[1]) / 0.4);
      const o = offAt(t);
      return [mix(j.d[0], o[0], u), mix(j.d[1], o[1], u)];
    };
    p.put = plan.map((_, k) => (nodes.length ? full(T0 + k * dt) : zero));
    for (const { w, d } of jump) {
      if (Math.hypot(...d) < 0.01) continue;
      for (const s of a.plants)
        if (s.t > w[0] && s.t < w[1] + 0.3) {
          s.x += d[0];
          s.y += d[1];
        }
      for (const r of a.reach)
        if (r.f && r.a > w[0] - 0.2 && r.d < w[1] + 0.3) {
          const f = r.f;
          r.f = (t) => {
            const c = f(t);
            return [c[0] + d[0], c[1], c[2]];
          };
        }
    }
    return plan.map((q, k) => [q[0] + p.put[k][0], q[1] + p.put[k][1]]);
  }
  /* nobody walks through a teammate: whoever is not playing the ball gives way */
  function spread() {
    const act = (p, t) => ev.some((e) => e.p === p && Math.abs(e.t - t) < 0.8) || p.a.manual.some(([a, b]) => t > a - 0.3 && t < b + 0.1) || fixes.some((f) => f.who === p.id && Math.abs(f.t - t) < 0.5);
    const dt = 0.08;
    const K = Math.ceil((T1 - T0) / dt) + 1;
    const pos = new Map();
    for (const p of all) {
      p.a.path.sort((a, b) => a[0] - b[0]);
      pos.set(p, moved(p, p.a.plan(T0, dt, K), dt));
      p.off = Array.from({ length: K }, () => [0, 0]);
    }
    for (const team of ['A', 'B'])
      for (let x = 0; x < 6; x++)
        for (let y = x + 1; y < 6; y++) {
          const [p, q] = [P[team][x], P[team][y]];
          const [A, B] = [pos.get(p), pos.get(q)];
          const D_ = (k) => [A[k][0] + p.off[k][0] - B[k][0] - q.off[k][0], A[k][1] + p.off[k][1] - B[k][1] - q.off[k][1]];
          for (let k = 3; k < K - 3; k++) {
            const d = D_(k);
            const m = Math.hypot(...d);
            if (m > 0.8 || m > Math.hypot(...D_(k - 1)) || m > Math.hypot(...D_(k + 1))) continue;
            const [u, w] = [D_(k - 2), D_(k + 2)];
            const v = [w[0] - u[0], w[1] - u[1]];
            const vl = Math.hypot(...v);
            if (vl < 0.25) continue;
            let n = [-v[1] / vl, v[0] / vl];
            if (n[0] * d[0] + n[1] * d[1] < 0) n = [-n[0], -n[1]];
            const need = 0.86 - Math.abs(n[0] * d[0] + n[1] * d[1]);
            const t = T0 + k * dt;
            const [wp, wq] = [act(p, t) ? 0.08 : 1, act(q, t) ? 0.08 : 1];
            for (let j = -7; j <= 7; j++) {
              const i = clamp(k + j, 0, K - 1);
              const g = (Math.exp(-(j * j) / 10) * need) / (wp + wq);
              p.off[i][0] += n[0] * g * wp;
              p.off[i][1] += n[1] * g * wp;
              q.off[i][0] -= n[0] * g * wq;
              q.off[i][1] -= n[1] * g * wq;
            }
            k += 6;
          }
        }
    for (let it = 0; it < 14; it++) {
      for (const team of ['A', 'B'])
        for (let x = 0; x < 6; x++)
          for (let y = x + 1; y < 6; y++) {
            const [p, q] = [P[team][x], P[team][y]];
            const [A, B] = [pos.get(p), pos.get(q)];
            for (let k = 0; k < K; k++) {
              const dx = A[k][0] + p.off[k][0] - B[k][0] - q.off[k][0];
              const dy = A[k][1] + p.off[k][1] - B[k][1] - q.off[k][1];
              const d = Math.hypot(dx, dy) || 0.01;
              if (d > 0.82) continue;
              const t = T0 + k * dt;
              const [wp, wq] = [act(p, t) ? 0.06 : 1, act(q, t) ? 0.06 : 1];
              const s = ((0.84 - d) * 0.5) / (wp + wq);
              const [ux, uy] = d < 0.02 ? [1, 0] : [dx / d, dy / d];
              p.off[k][0] += ux * s * wp * 2;
              p.off[k][1] += uy * s * wp * 2;
              q.off[k][0] -= ux * s * wq * 2;
              q.off[k][1] -= uy * s * wq * 2;
            }
          }
      for (const p of all) {
        const o = p.off;
        const c = o.map((v) => [...v]);
        for (let k = 0; k < K; k++) {
          let [sx, sy, w] = [0, 0, 0];
          for (let j = -4; j <= 4; j++) {
            const v = c[clamp(k + j, 0, K - 1)];
            const g = Math.exp(-(j * j) / 7);
            sx += v[0] * g;
            sy += v[1] * g;
            w += g;
          }
          const t = T0 + k * dt;
          const lock = ev.some((e) => e.p === p && Math.abs(e.t - t) < 0.4) || p.a.manual.some(([a, b]) => t > a && t < b);
          o[k] = lock ? [(sx / w) * 0.4, (sy / w) * 0.4] : [sx / w, sy / w];
        }
      }
    }
    for (const p of all) p.off = p.off.map((o, k) => [o[0] + p.put[k][0], o[1] + p.put[k][1]]);
    for (const p of all) p.a.nudge = { t0: T0, dt, off: p.off, lock: ev.filter((e) => e.p === p).map((e) => e.t) };
  }
  /* eyes: mostly the ball, but blockers read the hitter, and nobody looks back at their own server */
  function eyes() {
    const hits = ev.map((e, i) => ({ e, s: ev[i - 1] })).filter((x) => x.e.skill === 'A' && x.s && x.s.skill === 'E');
    const own = all.filter((p) => p.team === R.serve && p !== server);
    return (a, t) => {
      const p = a.p;
      const ball = fl.at(t);
      if (p === server && t < -1.15) return world(...court(p.team, [6, 5]), 1.4);
      if (own.includes(p) && t < 0.8) return world(...court(p.team, [3 + (a.seed % 4), 5]), 1.5).lerp(ball, env(t, 0.3, 0.8, 9, 10));
      if (t > dead + 0.9) {
        const c = court(p.team, [4.5, -3.6]);
        return ball.lerp(world(c[0], c[1], p.team === (R.won || 'A') ? 1.65 : 0.9), smooth((t - dead - 0.9) / 0.6));
      }
      for (const { e, s } of hits)
        if (e.team !== p.team && t > s.t + 0.25 && t < e.t) {
          const k = env(t, s.t + 0.25, Math.min(e.t - 0.1, s.t + 0.6), e.t, e.t + 9);
          return ball.lerp(world(e.c[0], e.c[1], 1.9), k * 0.6);
        }
      return ball;
    };
  }
}
