/*
 * The set tracker: did a practice set come down through its target? Pure functions, nothing here looks at the picture.
 *
 * Everything is in the setter's own frame, whichever half of the court was filmed and from wherever: x is metres along the net from the
 * left antenna as the setter's team faces it, 0 to 9. d is metres off the net, below 0 on the other side. z is height.
 *
 * A set: { id, t0, t1, p: [[t, x, d, z, sx, sd]], sp, seen, joined, type?, num?, call?, by?, out? }. p is the ball's path in seconds of
 * film from the hands down to the floor, seen as far as t1 and carried on along its curve after that; sx and sd are how far off it may be.
 * A target: { x, d, h, w, l, near, sec, peak }: the middle of a hoop lying flat at height h, w along the net and l off it. near is how far
 * outside still counts as close. sec and peak are ranges to aim for, or null.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const FT = 0.3048;
  const BALL = 0.105;
  const HANDS = 2.15; // about where a set leaves the hands
  const SURE = 0.8; // a call less certain than this is worth a look
  const HIGH = 0.03; // how far off the height of the top may be, in metres
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const mid = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
  const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

  /* ---------- frames of reference ---------- */
  // side: the court as js/core/lens.js has it for a camera beside the court. half: 1 or -1, the sign that half has there.
  const own = ([a, b, z], side, half) => (side ? (half > 0 ? [9 - b, a, z] : [b, -a, z]) : half > 0 ? [a, b, z] : [9 - a, -b, z]);
  const back = ([x, d, z], side, half) => (side ? (half > 0 ? [d, 9 - x, z] : [-d, x, z]) : half > 0 ? [x, d, z] : [9 - x, -d, z]);

  /* ---------- targets ---------- */
  const PINS = { left: 1, right: 1 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  /* Where to aim a kind of set until the coach moves it. t: a set type. */
  function usual(t) {
    const s = VB.plays.run('', t.id, [t], {}, t.lane === 'back');
    return { x: s.at[0], d: Math.max(0.6, -s.at[1]), h: r3(9 * FT), w: r3(3 * FT), l: r3(2 * FT), near: r3(FT), sec: [r3(s.sec - 0.15), r3(s.sec + 0.15)], peak: null };
  }
  const range = (v) => v === null || (Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[0] < v[1]);
  const okTarget = (t) => !!t && ['x', 'd', 'h', 'w', 'l', 'near'].every((k) => Number.isFinite(t[k])) && t.w > 0 && t.l > 0 && t.near >= 0 && range(t.sec) && range(t.peak);
  const target = (t, saved) => ({ ...usual(t), ...(saved && okTarget(saved[t.id]) ? saved[t.id] : {}) });

  /* ---------- which flights are sets ---------- */
  /*
   * flights: what VB.track.flights gives with a camera. A set starts in hands near the net, goes up, and ends nearer the target than it
   * began. A toss to the setter starts away from the net or from lower, and of two flights in a row that both fit, the second is the set.
   * goals: the target aimed for, or a list of them for a drill with more than one kind of set. Gives { half, list: [flight] }.
   */
  function pickSets(flights, side, goals, half = 0) {
    const all = [].concat(goals);
    const fits = (f, k) => {
      if (f.t1 - f.t0 < 0.28) return false;
      const at = (t) => own(f.space(t), side, k);
      const a = at(f.t0);
      if (a[2] < 1.35 || a[2] > (f.begun ? 3.4 : 4.4) || a[1] < -0.4 || a[1] > 4.2 || a[0] < -1 || a[0] > 10) return false;
      if ((at(f.t0 + 0.05)[2] - a[2]) / 0.05 < (f.begun ? 0.8 : -1.5)) return false; // it goes up, or was picked up near the top
      const path = line(f, side, k);
      return all.some((g) => {
        const e = fall(path, Math.min(g.h, 2.3)) || { x: at(f.t1)[0], d: at(f.t1)[1] };
        const [was, now] = [Math.hypot(a[0] - g.x, a[1] - g.d), Math.hypot(e.x - g.x, e.d - g.d)];
        return was < 1.8 ? now < 2.6 : now < was * 0.65;
      });
    };
    const both = (half ? [half] : [1, -1]).map((k) => {
      const ok = flights.map((f) => fits(f, k));
      const list = flights.filter((f, i) => ok[i] && !(ok[i + 1] && flights[i + 1].begun && Math.abs(flights[i + 1].t0 - f.t1) < 0.16));
      if (list.length < 5) return { half: k, list };
      // A setter stands about where they stood for the others.
      const [x, d] = [0, 1].map((j) => mid(list.map((f) => own(f.space(f.t0), side, k)[j])));
      return { half: k, list: list.filter((f) => { const a = own(f.space(f.t0), side, k); return Math.hypot(a[0] - x, a[1] - d) < 2.6; }) };
    });
    return both.sort((a, b) => b.list.length - a.list.length)[0];
  }
  // The path in the setter's frame. others: the same flight through slightly different court lines, for what the clicks may be off by.
  function line(f, side, half, others = []) {
    const out = [];
    const STEP = 0.06; // straight lines between these are within 5 mm of the curve
    for (let i = 0; ; i++) {
      const t = f.t0 + i * STEP;
      const at = f.space(t);
      const o = own(at, side, half);
      const s = f.blur ? f.blur(t) : [0, 0];
      const off = others.map((g) => g.at(t).map((v, j) => v - at[j]));
      const wide = [0, 1].map((j) => Math.sqrt(s[j] ** 2 + (off.length ? mean(off.map((v) => v[j] ** 2)) : 0)));
      const [sx, sd] = side ? [wide[1], wide[0]] : wide;
      out.push([t, o[0], o[1], o[2], sx, sd].map(r3));
      if (i > 3 && o[2] < BALL && out[i][3] < out[i - 1][3]) break;
      if (t > f.t1 + 1.4 || i > 100) break;
    }
    return out;
  }
  function record(f, side, half, others, id) { return { id, t0: r3(f.t0), t1: r3(f.t1), p: line(f, side, half, others), sp: r3(f.speed), seen: f.n, joined: !!f.begun, sure: r3(f.sure) }; }

  /* ---------- where it came down ---------- */
  /* The ball on its way down through height h: { t, x, d, sx, sd }. Null when it never got that high. */
  function fall(p, h) {
    let top = 0;
    p.forEach((q, i) => { if (q[3] > p[top][3]) top = i; });
    if (p[top][3] < h) return null;
    for (let i = top + 1; i < p.length; i++) {
      if (p[i][3] >= h) continue;
      const [a, b] = [p[i - 1], p[i]];
      const k = (a[3] - h) / (a[3] - b[3]);
      const [t, x, d, , sx, sd] = a.map((v, j) => v + (b[j] - v) * k);
      return { t, x, d, sx, sd };
    }
    const e = p[p.length - 1];
    return { t: e[0], x: e[1], d: e[2], sx: e[4], sd: e[5] };
  }
  const peak = (p) => Math.max(...p.map((q) => q[3]));
  // The normal curve: how likely a value is below v.
  function below(v) { const k = 1 / (1 + 0.2316419 * Math.abs(v)); const q = 0.3989423 * Math.exp((-v * v) / 2) * k * (0.3193815 + k * (-0.3565638 + k * (1.781478 + k * (-1.821256 + k * 1.330274)))); return v > 0 ? 1 - q : q; }
  const past = (x, d, T) => Math.hypot(Math.max(0, Math.abs(x - T.x) - T.w / 2), Math.max(0, Math.abs(d - T.d) - T.l / 2));
  const kindOf = (x, d, T) => { const q = past(x, d, T); return d < 0 ? 'miss' : q === 0 ? 'make' : q <= T.near ? 'close' : 'miss'; };

  /*
   * What the app makes of a set at a target: { call, x, d, t (when), dx, dd (metres past the middle), past (outside the edge), sec, peak,
   *   low, over, sure (how likely the call is right), time: 'fast' | 'slow' | 'ok' | null, arc: 'low' | 'high' | 'ok' | null }.
   */
  function read(set, T) {
    if (!set.p || !set.p.length) return null; // added by hand
    const e = fall(set.p, T.h);
    const top = peak(set.p);
    let hi = set.p[0];
    for (const q of set.p) if (q[3] > hi[3]) hi = q;
    const at = e || { t: hi[0], x: hi[1], d: hi[2], sx: hi[4], sd: hi[5] };
    // A ball that never got as high as the target is no make. It is close when it was over the target and not far under it.
    const call = e ? kindOf(at.x, at.d, T) : T.h - top <= T.near && kindOf(at.x, at.d, T) !== 'miss' ? 'close' : 'miss';
    const [sx, sd] = [at.sx, at.sd].map((v) => Math.hypot(v, 0.03));
    // The ball may be anywhere within three of its spreads. How much of that gives the same call?
    const share = { make: 0, close: 0, miss: 0 };
    const N = 12;
    const step = 6 / N;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const [u, v] = [-3 + (i + 0.5) * step, -3 + (j + 0.5) * step];
      share[kindOf(at.x + u * sx, at.d + v * sd, T)] += (below(u + step / 2) - below(u - step / 2)) * (below(v + step / 2) - below(v - step / 2));
    }
    // And its top may have been a little higher or lower: up to the target, near it, or well under.
    const up = below((top - T.h) / HIGH);
    const over = share.make + share.close;
    const under = Math.max(0, below((top - T.h + T.near) / HIGH) - up) * over; // close, for being low
    const sure = call === 'make' ? share.make * up : call === 'close' ? share.close * up + under : 1 - over * up - under;
    const from = begin(set);
    const sec = from == null ? null : at.t - from;
    const goal = (v, g) => (v == null || !g ? null : v < g[0] ? -1 : v > g[1] ? 1 : 0);
    const [a, b] = [goal(sec, T.sec), goal(top, T.peak)];
    return {
      call, t: at.t, x: at.x, d: at.d, dx: at.x - T.x, dd: at.d - T.d, sx, sd, past: past(at.x, at.d, T), sec, peak: top, low: !e, over: at.d < 0, sure: Math.min(1, sure),
      time: a == null ? null : a < 0 ? 'fast' : a > 0 ? 'slow' : 'ok', arc: b == null ? null : b < 0 ? 'low' : b > 0 ? 'high' : 'ok',
    };
  }
  /* Which kind of set it was, going by where it came down and how long it took. targets: { id: target }. */
  function guess(set, targets) {
    if (!set.p || !set.p.length) return null;
    const from = begin(set);
    let best = null;
    for (const [id, T] of Object.entries(targets)) {
      const q = fall(set.p, T.h) || fall(set.p, peak(set.p) - 0.02);
      if (!q) continue;
      const late = from == null || !T.sec ? 0 : (q.t - from - (T.sec[0] + T.sec[1]) / 2) / 0.2;
      const c = ((q.x - T.x) / 0.9) ** 2 + ((q.d - T.d) / 1.1) ** 2 + late ** 2;
      if (!best || c < best.c) best = { id, c };
    }
    return best && best.id;
  }
  /* When it left the hands. Where the start was hidden, carried back along the curve to hands height; null if that is too far to say. */
  function begin(set) {
    const [a, b] = set.p;
    // Nobody lets go of a set higher than that, so a path that starts up there was picked up late, whatever came before it.
    if ((set.joined && a[3] <= HANDS + 0.8) || !b || a[3] <= HANDS + 0.15) return a[0];
    const v0 = (b[3] - a[3]) / (b[0] - a[0]) + 9.81 * ((b[0] - a[0]) / 2);
    const ago = (Math.sqrt(v0 * v0 + 2 * 9.81 * (a[3] - HANDS)) - v0) / 9.81;
    return v0 > 0 && ago < 0.35 ? a[0] - ago : null;
  }

  /* How it missed, biggest first: [{ id, by }]. from: where the setter was, for a set to the middle. lane: of the set type. */
  function why(r, T, lane, from) {
    if (!r) return [];
    if (r.low) return [{ id: 'low', by: T.h - r.peak }];
    const out = [];
    const [ox, od] = [Math.abs(r.dx) - T.w / 2, Math.abs(r.dd) - T.l / 2];
    if (r.over) out.push({ id: 'over', by: -r.d }); else if (od > 0) out.push({ id: r.dd < 0 ? 'tight' : 'off', by: od });
    if (ox > 0) {
      const long = PINS[lane] ? (T.x < 4.5 ? r.dx < 0 : r.dx > 0) : (r.dx > 0) === (T.x > (from == null ? 5.8 : from));
      out.push({ id: PINS[lane] ? (long ? 'wide' : 'inside') : long ? 'long' : 'short', by: ox });
    }
    return out.sort((a, b) => b.by - a.by);
  }
  const WAYS = { tight: 'too tight', off: 'too far off', over: 'over the net', inside: 'inside', wide: 'too wide', short: 'short', long: 'long', low: 'too low' };
  const inches = (m) => { const n = Math.max(1, Math.round(Math.abs(m) / 0.0254)); return n < 24 ? `${n} in` : `${Math.floor(n / 12)} ft${n % 12 ? ` ${n % 12} in` : ''}`; };
  const feet = (m) => { const n = Math.round(m / 0.0254); return `${Math.floor(n / 12)}'${n % 12}"`; };
  const words = (list) => list.slice(0, 2).map((w) => `${inches(w.by)} ${WAYS[w.id]}`).join(', ');

  /* ---------- counting ---------- */
  /*
   * rows: [{ call, t }] in the order they were set. Like a shot tracker: makes out of attempts, the run of makes now, and the longest.
   */
  function tally(rows) {
    const o = { n: 0, make: 0, close: 0, miss: 0, streak: 0, best: 0 };
    for (const r of rows) {
      if (!o.hasOwnProperty(r.call)) continue;
      o.n++; o[r.call]++;
      o.streak = r.call === 'make' ? o.streak + 1 : 0;
      o.best = Math.max(o.best, o.streak);
    }
    o.pct = o.n ? o.make / o.n : null;
    return o;
  }
  const until = (rows, t) => tally(rows.filter((r) => r.t <= t));

  const FEW = 5;
  /*
   * Off the same way each time, or all over the place? rows: what read() gave, with a path. For each direction the middle of the group and
   * how spread out it is. steady: the group sits off target by more than luck would do.
   */
  function group(rows) {
    if (rows.length < FEW) return null;
    const one = (k) => {
      const v = rows.map((r) => r[k]);
      const m = mean(v);
      const s = Math.sqrt(v.reduce((n, x) => n + (x - m) ** 2, 0) / (v.length - 1));
      return { mid: m, spread: s, steady: Math.abs(m) > (2.2 * s) / Math.sqrt(v.length) && Math.abs(m) > 0.08 };
    };
    return { x: one('dx'), d: one('dd') };
  }

  /* ---------- what this camera can tell ---------- */
  /*
   * Sends made-up sets to the target through the camera and asks the tracker where it went. cams: the fitted camera first, then
   * the same from slightly different clicks. Gives { sx, sd }: how far off a call may be along the net and off it, or null.
   */
  function sight(cams, side, half, T, { from = [5.8, 0.9], hz = 30, runs = 6 } = {}) {
    const K = VB.track;
    const G = K.G;
    let seed = 11;
    const dice = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const g = () => (dice() + dice() + dice() - 1.5) * 1.2;
    const hands = [...from, HANDS];
    // A ball thrown from a so that it is at b after s seconds, air and all, looked up by time.
    const arc = (a, b, s) => {
      const dt = 1 / 240;
      const n = Math.round(s / dt);
      let v = a.map((x, j) => (b[j] - x) / s + (j === 2 ? (G * s) / 2 : 0));
      let path;
      for (let turn = 0; turn < 12; turn++) {
        let [p, u] = [[...a], [...v]];
        path = [p];
        for (let i = 0; i < n + 100; i++) { const m = Math.hypot(...u); u = u.map((x, j) => x - (K.drag(m) * m * x + (j === 2 ? G : 0)) * dt); p = p.map((x, j) => x + u[j] * dt); path.push(p); }
        v = v.map((x, j) => x + ((b[j] - path[n][j]) / s) * 0.9);
      }
      return (t) => path[Math.max(0, Math.min(path.length - 1, Math.round(t / dt)))];
    };
    const sec = T.sec ? (T.sec[0] + T.sec[1]) / 2 : 1;
    const fly = arc(hands, [T.x, T.d, T.h], sec);
    const sum = [0, 0];
    let n = 0;
    for (let k = 0; k < runs; k++) {
      const pts = [];
      for (let t = 0.5 / hz; t < sec + 0.3; t += 1 / hz) {
        const [x, y, c] = K.place(cams[0], ...back(fly(t), side, half));
        if (c > 0.3) pts.push({ t, x: x + g() * 0.5, y: y + g() * 0.5, d: 8, long: 1.1 });
      }
      if (pts.length < 6) return null;
      const l = { pts, t0: 0, t1: sec + 0.3 };
      const f = K.alone(l, cams[0]);
      if (!f) return null;
      const o = own(f.at(sec), side, half);
      const b = f.blur(sec);
      // As for a real set: what the picture leaves open, and what careless clicks add.
      const wide = [b[side ? 1 : 0] ** 2, b[side ? 0 : 1] ** 2];
      const more = cams.slice(1).map((P) => K.alone(l, P)).filter(Boolean).map((y) => own(y.at(sec), side, half));
      for (const q of [0, 1]) sum[q] += wide[q] + (more.length ? mean(more.map((m) => (m[q] - o[q]) ** 2)) : 0);
      n++;
    }
    const [sx, sd] = sum.map((v) => Math.sqrt(v / n + 0.02 ** 2));
    return { sx, sd };
  }
  /* The court lines as clicked, and n more times as if clicked a hair differently: cameras for the tracker, the first the real one. */
  function cameras(court, camera, w, h, n = 4) {
    let seed = 77;
    const dice = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    const base = VB.lens.pose(court.marks, camera, court.netH, w / h);
    if (!base) return null;
    const one = (marks) => { const q = VB.lens.pose(marks, camera, court.netH, w / h, base); return q && VB.lens.matrix(q, w, h); };
    const first = VB.lens.matrix(base, w, h);
    const out = [first];
    for (let i = 0; i < n; i++) {
      const P = one(Object.fromEntries(Object.entries(court.marks).map(([id, [u, v]]) => [id, [u + dice() * 0.006, v + (dice() * 0.006 * w) / h]])));
      if (P) out.push(P);
    }
    return out;
  }

  /* ---------- records ---------- */
  /* Sets of a new reading, keeping what the coach had said about the same ball: a call, a number, a type, or not a set at all. */
  function carry(fresh, was) {
    const left = [...was];
    const out = fresh.map((f) => {
      let k = -1;
      left.forEach((o, i) => { if (o.p && Math.abs(o.t0 - f.t0) < 0.4 && (k < 0 || Math.abs(o.t0 - f.t0) < Math.abs(left[k].t0 - f.t0))) k = i; });
      if (k < 0) return f;
      const [o] = left.splice(k, 1);
      return { ...f, id: o.id, ...Object.fromEntries(['call', 'num', 'type', 'out'].filter((q) => o[q] != null).map((q) => [q, o[q]])) };
    });
    return [...out, ...left.filter((o) => !o.p && !fresh.some((f) => o.t0 > f.t0 - 0.3 && o.t0 < f.t1 + 0.5))].sort((a, b) => a.t0 - b.t0);
  }
  const CALLS = ['make', 'close', 'miss'];
  const okSet = (s) => !!s && typeof s.id === 'string' && Number.isFinite(s.t0) && (!s.call || CALLS.includes(s.call))
    && (s.p == null ? CALLS.includes(s.call) : Array.isArray(s.p) && s.p.length > 1 && s.p.every((q) => Array.isArray(q) && q.length === 6 && q.every(Number.isFinite)));
  /* From a backup: only a clip the page can show. */
  const okClip = (c) => !!c && typeof c.id === 'string' && typeof c.wsId === 'string' && Number.isFinite(c.at) && !!c.video && typeof c.video.id === 'string' && ['side', 'end'].includes(c.camera)
    && typeof c.type === 'string' && (!c.kinds || (Array.isArray(c.kinds) && c.kinds.every((k) => typeof k === 'string'))) && Array.isArray(c.sets) && c.sets.every(okSet);

  VB.aim = { FT, SURE, HANDS, FEW, CALLS, WAYS, own, back, usual, target, okTarget, okClip, pickSets, guess, line, record, fall, peak, read, begin, why, words, inches, feet, tally, until, group, sight, cameras, carry, clamp };
})(typeof window !== 'undefined' ? window : globalThis);
