/*
 * The ball between touches: contact points and heights, when each touch happened, and the arc in the air.
 * Pure functions, shared by the 3D view and by the arc and set speed drawn on film, so both say the same thing.
 *
 * Floor space is team A's court: x left to right facing the net, y below 0 on their own side, h up. Metres and seconds.
 * From the file: who, where and when. Worked out: heights, and times where the file has only whole seconds.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const G = 9.81;
  const R_ = 0.105; // ball
  const NETH = 2.24;
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const other = (t) => (t === 'A' ? 'B' : 'A');
  const court = (team, p) => (team === 'A' ? [...p] : [9 - p[0], -p[1], ...p.slice(2)]); // team space to floor and back: it is its own inverse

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
  const setTime = (a, b) => {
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
  /* Arcs from touch to touch, then to the floor and a few bounces. Each is { t0, t1, p, v, g, kind }, p and v as [x, y, h]. */
  function legs(ev) {
    const out = [];
    const pt = (e) => [e.c[0], e.c[1], e.h];
    const add = (t0, t1, p, q, o = {}) => {
      // an arc from p to q; if it would clip the net, more spin or more air
      let T = t1 - t0;
      let g = o.g || G;
      const cross = p[1] < 0 !== q[1] < 0 && !o.net;
      if (cross) {
        const u = p[1] / (p[1] - q[1]);
        const y = () => p[2] + (q[2] - p[2]) * u + (g / 2) * T * T * u * (1 - u);
        const need = NETH + R_ + (o.clear || 0.05);
        for (let k = 0; k < 40 && y() < need && g < 19; k++) g += 0.5;
        if (y() < need && o.stretch) while (y() < need && T < 2.2) T += 0.02;
      }
      const v = [(q[0] - p[0]) / T, (q[1] - p[1]) / T, (q[2] - p[2]) / T + (g * T) / 2];
      const l = { t0, t1: t0 + T, p, v, g, kind: o.kind || '' };
      out.push(l);
      return l;
    };
    for (let i = 0; i + 1 < ev.length; i++) add(ev[i].t, ev[i + 1].t, pt(ev[i]), pt(ev[i + 1]), { kind: ev[i].skill });
    const l = ev[ev.length - 1];
    const E = ev.end;
    const d = dist(l.c, E.c);
    let p = pt(l);
    let t = l.t;
    let last;
    let net = null;
    if (E.kind === 'net') {
      const T = clamp(d / 15, 0.07, 0.8);
      const back = l.team === 'A' ? -1 : 1;
      const hit = [E.c[0], E.c[1] + back * R_, l.skill === 'S' ? 1.95 : 1.9];
      add(t, t + T, p, hit, { net: true, kind: l.skill });
      t += T;
      p = hit;
      last = add(t, t + 0.62, p, [hit[0] + 0.1, hit[1] + back * 0.55, R_], { net: true, kind: 'drop' });
      net = t;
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
      last = add(t, t + T, p, [E.c[0], E.c[1], R_], { kind: S, stretch: true });
    }
    const dead = last.t1;
    const D = dead - last.t0;
    let q = [last.p[0] + last.v[0] * D, last.p[1] + last.v[1] * D, R_];
    let v = [last.v[0], last.v[1], last.v[2] - last.g * D];
    t = dead;
    for (let k = 0; k < 8; k++) {
      v = [v[0] * 0.72, v[1] * 0.72, Math.abs(v[2]) * 0.62];
      const b = Math.max(0.05, (2 * v[2]) / G);
      out.push({ t0: t, t1: t + b, p: q, v, g: G, kind: 'bounce' });
      q = [q[0] + v[0] * b, q[1] + v[1] * b, R_];
      t += b;
      if (v[2] < 0.35) break;
    }
    out.push({ t0: t, t1: 1e9, p: q, v: [v[0] * 0.6, v[1] * 0.6, 0], g: 0, kind: 'roll' });
    return { legs: out, dead, net };
  }
  /* Where the ball is on one arc. */
  const on = (l, t) => {
    const u = t - l.t0;
    return [l.p[0] + l.v[0] * u, l.p[1] + l.v[1] * u, l.p[2] + l.v[2] * u - (l.g / 2) * u * u];
  };

  /* ---------------- how fast a set was ---------------- */
  const PACE = [
    [0.7, '#ff5a1f', 'Under 0.7 s'],
    [1.0, '#ff9a3d', '0.7 to 1.0'],
    [1.35, '#ffd08a', '1.0 to 1.35'],
    [9, '#fff3dc', 'Over 1.35'],
  ];
  const TEMPO = { Q: 'Quick', N: 'Slide', T: 'Fast set', U: 'Super', M: 'Medium', H: 'High ball', O: 'Set' };
  /* Time from hands to hitter and average speed along the ball's path. Raw file times only; nothing is claimed without them. */
  function pace(e, n) {
    const T = setTime(e, n);
    const name = n.label || TEMPO[n.tempo] || 'Set';
    const sim = n.t - e.t;
    const c = PACE.find((x) => (T || sim) < x[0])[1];
    if (!T) return { name, color: c, sec: null };
    const [dx, dy, dh] = [n.c[0] - e.c[0], n.c[1] - e.c[1], n.h - e.h];
    const vy = dh / T + 4.905 * T;
    let L = 0;
    let q = null;
    for (let k = 0; k <= 60; k++) {
      const t = (k / 60) * T;
      const p = [(dx * k) / 60, (dy * k) / 60, vy * t - 4.905 * t * t];
      if (q) L += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      q = p;
    }
    return { name, color: c, sec: T, mph: (L / T) * 2.23694, m: L };
  }

  /* File seconds to rally seconds, by the touches timed exactly. */
  function rallyTime(ev, at) {
    const E = ev.filter((e) => e.file != null);
    if (!E.length) return at;
    const X = E.filter((e) => e.exact);
    if (X.length < 2) return at + E.reduce((s, e) => s + e.t - e.file, 0) / E.length;
    const k = X.findIndex((e) => e.file > at);
    if (k === 0) return X[0].t + at - X[0].file;
    if (k < 0) return X[X.length - 1].t + at - X[X.length - 1].file;
    const [a, b] = [X[k - 1], X[k]];
    return mix(a.t, b.t, (at - a.file) / Math.max(0.01, b.file - a.file));
  }

  /* A steady shuffle for the few things no file says, the same every time for the same rally. */
  function rng(s) {
    let a = s >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const shuffle = (R) => rng(R.set * 977 + R.a * 31 + R.b * 7 + 5);

  /* The whole flight of a rally for the film, without the players. */
  function rally(R) {
    const ev = contacts(R, shuffle(R));
    clock(ev);
    return { ev, ...legs(ev) };
  }

  VB.flight = { G, R_, NETH, PACE, court, topspin, contacts, between, setTime, clock, legs, on, pace, rallyTime, shuffle, rally };
})(typeof window !== 'undefined' ? window : globalThis);
