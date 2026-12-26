/*
 * The set tracker: did a practice set come down through its target? Pure functions, nothing here looks at the picture.
 *
 * Everything is in the setter's own frame, whichever half of the court was filmed and from wherever: x is metres along the net from the
 * left antenna as the setter's team faces it, 0 to 9. d is metres off the net, below 0 on the other side. z is height.
 *
 * A set: { id, t0, t1, p: [[t, x, d, z, sx, sd, sz]], sp, seen, joined, type?, num?, call?, by?, out? }. p is the ball's path in seconds of
 * film from the hands down to the floor, seen as far as t1 and carried on along its curve after that; sx, sd and sz are how far off it may
 * be. Records from before sz was kept have six numbers.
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
  // A hitter with a target of their own has it under the kind of set and their number. Everyone else shares the one for the kind.
  const keyOf = (type, hit) => (hit ? `${type}@${hit}` : type);
  const owns = (type, saved, hit) => !!(hit && saved && okTarget(saved[keyOf(type, hit)]));
  const target = (t, saved, hit) => ({ ...usual(t), ...(owns(t.id, saved, hit) ? saved[keyOf(t.id, hit)] : saved && okTarget(saved[t.id]) ? saved[t.id] : {}) });

  /* ---------- which flights are sets ---------- */
  /*
   * flights: what VB.track.flights gives with a camera. A set starts in hands near the net, goes up, and ends nearer the target than it
   * began. A toss to the setter starts away from the net or from lower, and of two flights in a row that both fit, the second is the set.
   * goals: the target aimed for, or a list of them for a drill with more than one kind of set. Gives { half, list: [flight] }.
   */
  function pickSets(flights, side, goals, half = 0) {
    const all = [].concat(goals);
    const fits = (f, k) => {
      if (f.t1 - f.t0 < (f.quick ? 0.16 : 0.28)) return false;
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
      const s = f.blur ? f.blur(t) : [0, 0, 0];
      const off = others.map((g) => g.at(t).map((v, j) => v - at[j]));
      const wide = [0, 1, 2].map((j) => Math.sqrt(s[j] ** 2 + (off.length ? mean(off.map((v) => v[j] ** 2)) : 0)));
      const [sx, sd] = side ? [wide[1], wide[0]] : wide;
      out.push([t, o[0], o[1], o[2], sx, sd, wide[2]].map(r3));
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
      const [t, x, d, , sx, sd, sz = 0] = a.map((v, j) => v + (b[j] - v) * k);
      // Not knowing the height to the inch means not knowing the moment, and the ball moves on meanwhile. Near the top it hangs, which makes it worse.
      const [vx, vd, vz] = [1, 2, 3].map((j) => (b[j] - a[j]) / (b[0] - a[0]));
      const late = Math.min(sz / Math.max(0.1, -vz), Math.sqrt((2 * sz) / 9.81));
      return { t, x, d, sx: Math.hypot(sx, vx * late), sd: Math.hypot(sd, vd * late) };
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
   *   low, over, early (seconds it was carried on along its curve after it was last seen, for a ball a hitter took), sure (how likely the call is right), time: 'fast' | 'slow' | 'ok' | null, arc: 'low' | 'high' | 'ok' | null }.
   */
  function read(set, T) {
    if (!set.p || !set.p.length) return null; // added by hand
    const e = fall(set.p, T.h);
    const top = peak(set.p);
    let hi = set.p[0];
    for (const q of set.p) if (q[3] > hi[3]) hi = q;
    // A ball hangs at its top, so where it was at the very top is not known to the inch either.
    const at = e || (() => { const [a, b] = [set.p[0], set.p[Math.min(2, set.p.length - 1)]]; const hang = Math.sqrt((2 * (hi[6] || 0)) / 9.81); const v = [1, 2].map((j) => (b === a ? 0 : (b[j] - a[j]) / (b[0] - a[0]))); return { t: hi[0], x: hi[1], d: hi[2], sx: Math.hypot(hi[4], v[0] * hang), sd: Math.hypot(hi[5], v[1] * hang) }; })();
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
    const tall = Math.hypot(HIGH, hi[6] || 0);
    const up = below((top - T.h) / tall);
    const over = share.make + share.close;
    const under = Math.max(0, below((top - T.h + T.near) / tall) - up) * over; // close, for being low
    const sure = call === 'make' ? share.make * up : call === 'close' ? share.close * up + under : 1 - over * up - under;
    const from = begin(set);
    const sec = from == null ? null : at.t - from;
    const goal = (v, g) => (v == null || !g ? null : v < g[0] ? -1 : v > g[1] ? 1 : 0);
    const [a, b] = [goal(sec, T.sec), goal(top, T.peak)];
    return {
      call, t: at.t, x: at.x, d: at.d, dx: at.x - T.x, dd: at.d - T.d, sx, sd, past: past(at.x, at.d, T), sec, peak: top, low: !e, over: at.d < 0, early: set.t1 != null && at.t - set.t1 > 0.1 ? at.t - set.t1 : 0, sure: Math.min(1, sure),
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

  /* ---------- taking turns ---------- */
  /*
   * Who had each ball when they take turns. sets: in order. order: their numbers. every: balls each before the next one comes in, or 0 when a
   * change happens only where it was marked. mark: the field of a set that says somebody's turn starts there, whatever the count says.
   */
  function turns(sets, order, every, mark) {
    let [i, k] = [0, 0];
    return sets.map((x) => {
      const j = x[mark] == null ? -1 : order.indexOf(x[mark]);
      if (j >= 0) [i, k] = [j, 0]; else if (every && k >= every) [i, k] = [(i + 1) % order.length, 0];
      k++;
      return order[i];
    });
  }

  /*
   * When each set really left the hands. The film of a live count has the time between the sets cut out, so those sets carry real, the
   * moment of the practice; one that was added by hand goes by the set before it. Other films run as the practice did.
   */
  function moments(sets) {
    const known = sets.find((x) => Number.isFinite(x.real));
    if (!known) return sets.map((x) => x.t0);
    let by = known.real - known.t0;
    return sets.map((x) => { if (Number.isFinite(x.real)) by = x.real - x.t0; return x.t0 + by; });
  }

  /* ---------- challenges ---------- */
  // Makes to reach, makes in a row, misses until it is over, seconds on the clock, balls each.
  const GAMES = { first: 10, row: 5, shrink: 3, clock: 60, duel: 10 };
  const LIMIT = { clock: [10, 600] };
  const limits = (kind) => LIMIT[kind] || [1, 100];
  const okGame = (g) => !!g && Object.prototype.hasOwnProperty.call(GAMES, g.kind) && Number.isInteger(g.n) && g.n >= limits(g.kind)[0] && g.n <= limits(g.kind)[1];
  // The target after that many makes: a little smaller each time, and never under a foot.
  const shrunk = (T, level) => ({ ...T, w: Math.min(T.w, Math.max(FT, T.w * 0.88 ** level)), l: Math.min(T.l, Math.max(FT, T.l * 0.88 ** level)) });
  /*
   * Whose clock each set was on. A clock starts when the first ball leaves the hands and a ball let go before it runs out counts. One let go
   * up to a few seconds later was too late and starts nothing. After that the next setter's clock starts with their first ball.
   *   times: when each set left the hands. marks: for each set the setter whose turn the coach said starts there, or nothing.
   * Gives for each { num, from (when that clock started), late }.
   */
  const AFTER = 4;
  function clocks(times, marks, order, secs) {
    let [i, from] = [0, null];
    return times.map((t, k) => {
      const j = marks[k] == null ? -1 : order.indexOf(marks[k]);
      if (j >= 0) [i, from] = [j, t];
      else if (from == null) from = t;
      else if (t > from + secs + AFTER) [i, from] = [(i + 1) % Math.max(1, order.length), t];
      return { num: order[i] || '', from, late: t > from + secs };
    });
  }
  /*
   * Who won a head to head: the same number of balls each, and most makes. Level after that, it goes on until, ball for ball, one of
   * those who were level makes one the others do not. sides: [[call]]. Gives the winner's place, or -1 while it is open.
   */
  function duel(sides, n) {
    const k = Math.min(...sides.map((l) => l.length));
    if (sides.length < 2 || k < n) return -1;
    const made = sides.map((l) => l.slice(0, n).filter((c) => c === 'make').length);
    let left = sides.map((_, i) => i).filter((i) => made[i] === Math.max(...made));
    for (let q = n; left.length > 1 && q < k; q++) { const hit = left.filter((i) => sides[i][q] === 'make'); if (hit.length) left = hit; }
    return left.length === 1 ? left[0] : -1;
  }
  /*
   * A challenge over rows in order: { rounds, at }. Each setter plays their own, and the next one starts by itself when one is over.
   *   rounds: [{ num, no (their first, second...), n (sets used), make, streak, best, strikes, level, done, t0, t1 (in real time), match }], in
   *           the order they began. match, in a head to head: { no, sides: [the rounds], win (a number, or null) }
   *   at:     for each row { round, level (makes the target had shrunk by), call, ends (the set that ended the round) }; round is null for a
   *           ball that belongs to none, such as one after the buzzer
   * callAt(row, level): what the set was at a target shrunk that far. order: who is in it. now: how far the practice has come, for the clock.
   */
  function play(rows, g, callAt = (r) => r.call, { order = [], now = null } = {}) {
    const open = new Map(); // setter -> their round
    const count = new Map();
    const rounds = [];
    let match = null;
    let games = 0;
    const start = (num, t) => {
      count.set(num, (count.get(num) || 0) + 1);
      const o = { num, no: count.get(num), n: 0, make: 0, streak: 0, best: 0, strikes: 0, level: 0, done: false, t0: t, t1: t };
      open.set(num, o);
      rounds.push(o);
      return o;
    };
    const at = rows.map((row) => {
      const from = row.real != null ? row.real : row.set ? row.set.t0 : row.t;
      const down = from + (row.set ? Math.max(0, row.t - row.set.t0) : 0);
      let o = open.get(row.num);
      if (g.kind === 'clock') {
        const c = row.clock || { from, late: false };
        if (c.late) return { round: null, level: 0, call: callAt(row, 0), ends: false };
        if (!o || o.t0 !== c.from) o = start(row.num, c.from);
      } else if (g.kind === 'duel') {
        if (!order.includes(row.num)) return { round: null, level: 0, call: callAt(row, 0), ends: false };
        if (!match || match.win != null) { match = { no: ++games, sides: [], calls: order.map(() => []), win: null }; match.sides = order.map((num) => Object.assign(start(num, from), { match })); }
        o = match.sides[order.indexOf(row.num)];
      } else if (!o || o.done) o = start(row.num, from);
      const level = g.kind === 'shrink' ? o.level : 0;
      const call = callAt(row, level);
      o.n++; o.t1 = down;
      if (call === 'make') { o.make++; o.streak++; o.level++; } else o.streak = 0;
      if (call === 'miss') o.strikes++;
      o.best = Math.max(o.best, o.streak);
      let ends = false;
      if (g.kind === 'duel') {
        match.calls[order.indexOf(row.num)].push(call);
        const w = duel(match.calls, g.n);
        if (w >= 0) { // balls one of them had set beyond the last ball of the other are not part of it
          const k = Math.min(...match.calls.map((l) => l.length));
          match.win = order[w]; ends = true;
          match.sides.forEach((x, i) => { x.done = true; x.n = k; x.make = match.calls[i].slice(0, k).filter((c) => c === 'make').length; });
        }
      } else if (g.kind !== 'clock') ends = o.done = g.kind === 'first' ? o.make >= g.n : g.kind === 'row' ? o.streak >= g.n : o.strikes >= g.n;
      return { round: o, level, call, ends };
    });
    if (g.kind === 'clock') {
      const last = Math.max(now == null ? -Infinity : now, ...rows.map((r) => (r.real != null ? r.real : r.set ? r.set.t0 : r.t)));
      for (const o of rounds) if (last >= o.t0 + g.n) { o.done = true; o.t1 = o.t0 + g.n; }
    }
    return { rounds, at };
  }
  // The better of two finished rounds: fewer sets to get there, or more makes before the target won or the time was up.
  const better = (g, a, b) => (g.kind === 'shrink' || g.kind === 'clock' ? a.make > b.make || (a.make === b.make && a.n < b.n) : a.n < b.n);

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

  /* ---------- two cameras ---------- */
  // The path at a moment, or null outside it.
  function on(p, t) {
    if (t < p[0][0] || t > p[p.length - 1][0]) return null;
    let i = 1;
    while (p[i][0] < t) i++;
    const k = (t - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
    return p[i - 1].map((v, j) => v + (p[i][j] - v) * k);
  }
  // When it was at its top: gravity's curve through the three spots around the highest.
  function top(p) {
    let k = 0;
    p.forEach((q, i) => { if (q[3] > p[k][3]) k = i; });
    k = clamp(k, 1, p.length - 2);
    const [a, b, c] = [p[k - 1], p[k], p[k + 1]];
    const [u, v] = [(b[3] - a[3]) / (b[0] - a[0]), (c[3] - b[3]) / (c[0] - b[0])];
    const [s, e] = [(a[0] + b[0]) / 2, (b[0] + c[0]) / 2];
    return u === v ? b[0] : s + ((e - s) * u) / (u - v);
  }
  /* How unlike two paths are, in their own spreads, with b's clock ahead by off. Null when they were not seen at the same time long enough to say. */
  function apart(a, b, off) {
    const [from, to] = [Math.max(a.t0, b.t0 - off), Math.min(a.t1, b.t1 - off)];
    if (to - from < 0.15) return null;
    let sum = 0;
    const N = 6;
    for (let i = 0; i < N; i++) {
      const t = from + ((to - from) * (i + 0.5)) / N;
      const [p, q] = [on(a.p, t), on(b.p, t + off)];
      if (!p || !q) return null;
      for (const [j, s] of [[1, 4], [2, 5], [3, 6]]) sum += (p[j] - q[j]) ** 2 / ((p[s] || 0) ** 2 + (q[s] || 0) ** 2 + 0.07 ** 2);
    }
    return Math.sqrt(sum / (3 * N));
  }
  const SAME = 2.6; // further apart than that is not one ball
  /*
   * How far the second film's clock is ahead of the first one's, from the sets in both. a, b: set records. near: a first guess, when the coach
   * pointed at one moment in both. Gives { off, rate, pairs, rival (pairs at the next best place), n } with t2 = t1 * (1 + rate) + off, or null.
   */
  function lineUp(a, b, near = null) {
    const tops = [a, b].map((l) => l.map((x) => top(x.p)));
    const all = [];
    a.forEach((x, i) => b.forEach((y, j) => {
      const off = tops[1][j] - tops[0][i];
      if (near != null && Math.abs(off - near) > 0.6) return;
      const q = apart(x, y, off);
      if (q != null && q < SAME) all.push({ i, j, off, q });
    }));
    if (!all.length) return null;
    const count = (off, wide) => { const [is, js] = [new Set(), new Set()]; const l = all.filter((c) => Math.abs(c.off - off) < wide).sort((x, y) => x.q - y.q).filter((c) => { if (is.has(c.i) || js.has(c.j)) return false; is.add(c.i); js.add(c.j); return true; }); return { off, l, worth: l.reduce((n, c) => n + 1 - c.q / 6, 0) }; };
    const tried = all.map((c) => count(c.off, 0.1)).sort((x, y) => y.worth - x.worth);
    const best = tried[0];
    const other = tried.find((c) => Math.abs(c.off - best.off) > 0.35);
    const off = mid(best.l.map((c) => c.off));
    const at = best.l.map((c) => [tops[0][c.i], c.off]).sort((x, y) => x[0] - y[0]);
    // Two phones never run at quite the same speed. Over a long clip that is worth taking out.
    let rate = 0;
    if (at.length >= 8 && at[at.length - 1][0] - at[0][0] > 90) {
      const s = [];
      at.forEach((p, i) => at.slice(i + 1).forEach((q) => { if (q[0] - p[0] > 30) s.push((q[1] - p[1]) / (q[0] - p[0])); }));
      const m = mid(s);
      if (m != null && Math.abs(m) < 4e-4) rate = m;
    }
    return { off: rate ? mid(at.map(([t, o]) => o - rate * t)) : off, rate, pairs: best.l.length, rival: other ? other.l.length : 0, n: Math.min(a.length, b.length) };
  }
  const first = (t, sync) => (t - sync.off) / (1 + (sync.rate || 0)); // the second film's time on the first one's clock
  const second = (t, sync) => t * (1 + (sync.rate || 0)) + sync.off;
  const moved = (x, sync) => ({ ...x, t0: r3(first(x.t0, sync)), t1: r3(first(x.t1, sync)), p: x.p.map(([t, ...o]) => [r3(first(t, sync)), ...o]) });
  // One camera often has the ball a picture or two before the other. The other one's path is carried back that far, or the first point would be the word of one camera.
  function ahead(p, t) {
    if (p.length < 2 || t >= p[0][0] || t < p[0][0] - 0.1) return null;
    const k = (t - p[0][0]) / (p[1][0] - p[0][0]);
    return p[0].map((v, j) => (j < 1 ? t : j < 4 ? v + (p[1][j] - v) * k : v));
  }
  /*
   * One set out of two views of it, both on the first film's clock. Each camera counts for as much as it can tell in each direction, so the
   * one beside the net settles tight or off, and the one behind the end line inside or outside.
   */
  function both(a, b) {
    const starts = [a, b].filter((x) => x.p[0][3] <= HANDS + 0.8);
    const from = (starts.length ? starts : [a, b]).map((x) => x.p[0]);
    const near = from.reduce((x, y) => (Math.abs(y[3] - HANDS) < Math.abs(x[3] - HANDS) ? y : x))[0];
    const t0 = from.length > 1 && Math.abs(from[0][0] - from[1][0]) < 0.08 ? mean(from.map((q) => q[0])) : near;
    const end = Math.max(a.p[a.p.length - 1][0], b.p[b.p.length - 1][0]);
    const p = [];
    for (let t = t0; t <= end + 1e-6; t += 0.06) {
      const l = [a.p, b.p].map((q) => on(q, t) || ahead(q, t)).filter(Boolean);
      if (!l.length) break;
      const o = [t];
      for (const [j, s] of [[1, 4], [2, 5], [3, 6]]) {
        const w = l.map((q) => 1 / ((q[s] || 0) ** 2 + 0.02 ** 2));
        const all = w.reduce((x, y) => x + y, 0);
        o[j] = l.reduce((n, q, i) => n + q[j] * w[i], 0) / all;
        // Two cameras that do not agree are both less sure than they say.
        const off = l.length > 1 ? Math.abs(l[0][j] - l[1][j]) / Math.sqrt(1 / w[0] + 1 / w[1]) : 0;
        o[s] = Math.sqrt(1 / all) * Math.max(1, off / 1.5);
      }
      p.push(o.map(r3));
      if (p.length > 4 && o[3] < BALL && o[3] < p[p.length - 2][3]) break;
    }
    const best = (b.sure || 9) < (a.sure || 9) ? b : a;
    return { ...a, t0: r3(t0), t1: Math.max(a.t1, b.t1), p, sp: best.sp, seen: a.seen + b.seen, joined: a.joined || b.joined, sure: Math.min(a.sure || 9, b.sure || 9), eyes: 2 };
  }
  /*
   * The sets of two films as one list on the first one's clock. a, b: { picks: the sets each film gave, all: every flight in it }, as records.
   * A set only one camera has counts too, with what that one could tell.
   */
  function merge(a, b, sync) {
    const [B, all] = [b.picks, b.all].map((l) => l.map((x) => moved(x, sync)));
    const used = new Set();
    const twin = (x, l) => { let best = null; for (const y of l) { const q = used.has(y.t0) ? null : apart(x, y, 0); if (q != null && q < SAME && (!best || q < best.q)) best = { y, q }; } return best && best.y; };
    const out = a.picks.map((x) => { const y = twin(x, B) || twin(x, all); if (y) used.add(y.t0); return y ? both(x, y) : { ...x, eyes: 1 }; });
    for (const y of B) {
      if (used.has(y.t0) || out.some((o) => Math.min(o.t1, y.t1) - Math.max(o.t0, y.t0) > 0.5 * Math.min(o.t1 - o.t0, y.t1 - y.t0))) continue;
      const x = a.all.find((q) => { const w = apart(q, y, 0); return w != null && w < SAME; });
      out.push(x ? { ...both(x, y), id: y.id } : { ...y, eyes: 1 });
    }
    return out.sort((x, y) => x.t0 - y.t0);
  }

  /* ---------- while it happens ---------- */
  /*
   * The sets so far, with what the last few seconds of a live picture add. flights: from those seconds. now: the time of the newest picture.
   * A set counts once it has come down or was taken out of the air, not while it is still flying. A ball that ends where the setter stands
   * may be the pass, so that one waits to see whether a set follows, and is taken back if one is found later.
   */
  /* A ball that was already in the air at the first picture was only half seen. Half a flight can come out feet away, and half a pass can look like a set. */
  const whole = (flights, since) => flights.filter((f) => f.t0 > since + 0.35);
  function feed(sets, flights, { side, half, goals, now, id }) {
    const list = pickSets(flights, side, goals, half).list;
    const from = sets.filter((o) => o.p).map((o) => o.p[0]);
    const spot = from.length >= 2 ? [1, 2].map((j) => mid(from.map((p) => p[j]))) : null;
    const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const on = (f, t) => own(f.space(t), side, half);
    // A set out of the setter's hands within a moment of where and when this one ended: this one was the pass.
    const passed = (t1, end) => list.some((f) => { const a = on(f, f.t0); return f.t0 > t1 - 0.2 && f.t0 < t1 + 0.7 && gap(a, end) < 1.2 && (!spot || gap(a, spot) < 1.5); });
    const ended = (o) => { const e = o.p.reduce((a, q) => (Math.abs(q[0] - o.t1) < Math.abs(a[0] - o.t1) ? q : a)); return [e[1], e[2]]; };
    const was_ = (o) => o.p && !o.call && !o.out && passed(o.t1, ended(o));
    let out = sets.some(was_) ? sets.filter((o) => !was_(o)) : sets;
    for (const f of list) {
      const [ex, ed] = on(f, f.t1);
      if (passed(f.t1, [ex, ed])) continue;
      if (now - f.t1 < (spot && gap([ex, ed], spot) > 1.8 ? 0.35 : 0.95)) continue;
      const x = record(f, side, half, f.others, null);
      const e = fall(x.p, Math.min(...[].concat(goals).map((g) => g.h)));
      if (e && e.t > now) continue;
      const seen = out.filter((o) => o.p);
      if (seen.length >= 5) { const [u, v] = [1, 2].map((j) => mid(seen.map((o) => o.p[0][j]))); if (Math.hypot(x.p[0][1] - u, x.p[0][2] - v) > 2.6) continue; }
      const was = out.find((o) => o.p && Math.min(o.t1, x.t1) - Math.max(o.t0, x.t0) > 0.4 * Math.min(o.t1 - o.t0, x.t1 - x.t0));
      if (!was) out = [...out, { ...x, id: id() }].sort((a, b) => a.t0 - b.t0);
      else if (x.seen > was.seen * 1.15) out = out.map((o) => (o === was ? { ...x, id: was.id, ...said(was) } : o)); // a longer look at the same ball
    }
    return out;
  }

  /* ---------- records ---------- */
  const SAID = ['call', 'num', 'hit', 'type', 'turn', 'line', 'out']; // what a coach can say about a set
  const said = (o) => Object.fromEntries(SAID.filter((q) => o[q] != null).map((q) => [q, o[q]]));
  /* Sets of a new reading, keeping what the coach had said about the same ball: a call, a number, a type, or not a set at all. */
  function carry(fresh, was) {
    const left = [...was];
    const out = fresh.map((f) => {
      let k = -1;
      left.forEach((o, i) => { if (o.p && Math.abs(o.t0 - f.t0) < 0.4 && (k < 0 || Math.abs(o.t0 - f.t0) < Math.abs(left[k].t0 - f.t0))) k = i; });
      if (k < 0) return f;
      const [o] = left.splice(k, 1);
      return { ...f, id: o.id, ...said(o), ...(Number.isFinite(o.real) ? { real: r3(o.real + f.t0 - o.t0) } : {}) };
    });
    return [...out, ...left.filter((o) => !o.p && !fresh.some((f) => o.t0 > f.t0 - 0.3 && o.t0 < f.t1 + 0.5))].sort((a, b) => a.t0 - b.t0);
  }
  const CALLS = ['make', 'close', 'miss'];
  const okSet = (s) => !!s && typeof s.id === 'string' && Number.isFinite(s.t0) && (!s.call || CALLS.includes(s.call)) && (s.real == null || Number.isFinite(s.real))
    && (s.p == null ? CALLS.includes(s.call) : Array.isArray(s.p) && s.p.length > 1 && s.p.every((q) => Array.isArray(q) && (q.length === 6 || q.length === 7) && q.every(Number.isFinite)));
  /* From a backup: only a clip the page can show. */
  const words_ = (l) => Array.isArray(l) && l.every((k) => typeof k === 'string');
  const plain = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  // What a drill was made of: for each setter the kinds of set, how many balls and the makes to reach.
  const okPlan = (p) => plain(p) && Object.values(p).every((l) => Array.isArray(l) && l.every((b) => !!b && typeof b.type === 'string' && Number.isInteger(b.n) && b.n > 0 && Number.isInteger(b.goal) && b.goal >= 0));
  const okVideo = (v) => !!v && typeof v.id === 'string';
  const okClip = (c) => !!c && typeof c.id === 'string' && typeof c.wsId === 'string' && Number.isFinite(c.at) && okVideo(c.video) && ['side', 'end'].includes(c.camera)
    && typeof c.type === 'string' && (!c.kinds || words_(c.kinds)) && Array.isArray(c.sets) && c.sets.every(okSet)
    && (!c.setters || words_(c.setters)) && (c.every == null || (Number.isInteger(c.every) && c.every >= 0)) && (!c.hitters || (plain(c.hitters) && Object.values(c.hitters).every(words_))) && (!c.game || okGame(c.game)) && (c.until == null || Number.isFinite(c.until)) && (!c.plan || okPlan(c.plan))
    && (!c.second || (okVideo(c.second.video) && ['side', 'end'].includes(c.second.camera) && (!c.second.sync || (Number.isFinite(c.second.sync.off) && Math.abs(c.second.sync.rate || 0) < 0.01))));

  VB.aim = { whole, FT, SURE, HANDS, FEW, CALLS, WAYS, own, back, usual, target, okTarget, okClip, pickSets, guess, line, record, fall, peak, read, begin, why, words, inches, feet, tally, until, group, sight, cameras, carry, clamp, keyOf, owns, turns, moments, clocks, duel, AFTER, GAMES, limits, okGame, okPlan, shrunk, play, better, top, apart, lineUp, first, second, moved, both, merge, feed };
})(typeof window !== 'undefined' ? window : globalThis);
