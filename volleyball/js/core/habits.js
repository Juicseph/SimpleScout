/*
 * Small habits of servers and passers: where a server stands, the first serve of a turn, who gets the serve after a bad pass,
 * and where each passer's ball makes the setter go. Pure functions on the rows of touches.js.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = VB.stats;
  const T = VB.touches;

  // Under 2 it is what luck does all the time. These pages compare a few dozen things, so under 3 it still may be luck.
  const [SURE, LUCK] = [2, 3];
  const byWho = (r) => `${r.m.id}|${r.teamId}|${r.num}`;
  const team = (r) => `${r.m.id}|${r.teamId}`;
  const median = (xs) => T.quantile(xs, 0.5);

  /* ---------- where a server stands ---------- */
  const ranks = (xs) => {
    const v = xs.slice().sort((a, b) => a - b);
    return xs.map((x) => (v.indexOf(x) + v.lastIndexOf(x)) / 2);
  };
  // How two things go together, -1 to 1, by their order, so that one odd serve does not decide it.
  function together(xs, ys) {
    const [a, b] = [ranks(xs), ranks(ys)];
    const [p, q] = [T.mean(a), T.mean(b)];
    let [ab, aa, bb] = [0, 0, 0];
    a.forEach((x, i) => { ab += (x - p) * (b[i] - q); aa += (x - p) ** 2; bb += (b[i] - q) ** 2; });
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
  }
  const SIDES = [{ id: 'l', label: 'left third' }, { id: 'm', label: 'middle third' }, { id: 'r', label: 'right third' }]; // as the server sees it
  const third = (x) => (x < 3 ? 'l' : x > 6 ? 'r' : 'm');
  const FEW = 10; // serves in play a server needs before their feet can say anything
  const SPOT = 0.5; // meters: someone who moves less than this always stands in the same place

  /*
   * One line for each server with their spot in the file. x: 0 to 9 from their left sideline. from, to: where nearly all of their serves
   * start. halves: the serves that start farther left and farther right than usual, with where they went. z above 0: the farther right
   * they stand, the farther right it goes.
   */
  function feet(serves) {
    const known = serves.filter((r) => r.num && !r.err && r.hit.at && r.spot);
    return S.mix(known, (r) => r.num).map(({ id, rows }) => {
      const xs = rows.map((r) => r.hit.at[0]);
      const [from, to] = [T.quantile(xs, 0.1), T.quantile(xs, 0.9)];
      const line = { num: id, n: rows.length, rows, from, to, at: median(xs), moves: to - from >= SPOT };
      if (rows.length < FEW || !line.moves) return { ...line, z: 0, halves: null };
      // Cut between two spots, as near to the middle serve as it goes.
      const spots = [...new Set(xs)].sort((a, b) => a - b);
      const cut = spots.slice(1).map((x) => ({ x, off: Math.abs(xs.filter((y) => y < x).length - rows.length / 2) })).sort((a, b) => a.off - b.off)[0].x;
      const half = (side, is) => { const rs = rows.filter((r) => is(r.hit.at[0])); return { side, rows: rs, n: rs.length, at: T.mean(rs.map((r) => r.hit.at[0])), land: T.mean(rs.map((r) => r.spot[0])), to: SIDES.map((s) => ({ ...s, rows: rs.filter((r) => third(r.spot[0]) === s.id) })) }; };
      const halves = [half('left', (x) => x < cut), half('right', (x) => x >= cut)];
      return { ...line, z: together(xs, rows.map((r) => r.spot[0])) * Math.sqrt(rows.length - 1), halves };
    });
  }
  // The third of the court that tells the two halves apart best: { half, side, k, n, other: {k, n} }.
  function clearest(line) {
    if (!line.halves) return null;
    const [a, b] = line.halves;
    return SIDES.map((s, i) => { const [p, q] = [a.to[i].rows.length / a.n, b.to[i].rows.length / b.n]; const [h, o] = p > q ? [a, b] : [b, a]; return { half: h, side: s, rows: h.to[i].rows, k: h.to[i].rows.length, n: h.n, other: { k: o.to[i].rows.length, n: o.n }, by: Math.abs(p - q) }; })
      .sort((x, y) => y.by - x.by)[0];
  }

  /* ---------- the first serve of a turn ---------- */
  /* Each serve with `go`: 1 for the first of a turn, 2 for the next, and so on. serves: both teams'. Left out where the rally before is not in the file. */
  function turns(serves) {
    const at = new Map(serves.map((r) => [`${r.m.id}:${r.ri}`, r]));
    const go = new Map();
    const out = [];
    for (const r of serves.slice().sort((a, b) => (a.m === b.m ? a.ri - b.ri : S.order(a, b)))) {
      const prev = at.get(`${r.m.id}:${r.ri - 1}`);
      const opens = r.R.a + r.R.b === 0;
      const n = opens || (prev && (prev.set !== r.set || prev.team !== r.team || prev.num !== r.num)) ? 1 : prev && go.get(prev) ? go.get(prev) + 1 : null;
      go.set(r, n);
      if (n) out.push({ ...r, go: n });
    }
    return out;
  }
  /*
   * First serves against the rest, each server against themselves: a server who keeps the ball longer has more later serves, and would
   * make those look better than they are. rows: from `turns`, one team's.
   */
  const FIRSTS = [
    { id: 'err', of: () => true, is: (r) => r.err },
    { id: 'poor', of: (r) => r.pass != null, is: (r) => r.pass <= 1 },
    { id: 'won', of: (r) => r.won != null, is: (r) => r.won },
  ];
  function firsts(rows) {
    const [first, rest] = [rows.filter((r) => r.go === 1), rows.filter((r) => r.go > 1)];
    const out = { first, rest };
    for (const f of FIRSTS) {
      const w = S.within(rows.filter(f.of), (r) => r.go === 1, f.is, byWho);
      const part = (rs) => { const of = rs.filter(f.of); return { rows: of.filter(f.is), k: of.filter(f.is).length, n: of.length }; };
      out[f.id] = { z: w.z, first: part(first), rest: part(rest) };
    }
    return out;
  }

  /* ---------- the wait before the serve ---------- */
  const CLOCKED = 6; // timed serves a server needs before quicker and slower than usual mean anything
  /*
   * Seconds from the last touch of a rally to the next serve, as a Map from `match id:rally` to seconds. Waits long enough to be a timeout
   * are left out, and so are matches whose film has the waiting cut out: `cut` counts those. points: rows of `VB.points.list`, any matches.
   */
  function waits(points) {
    const at = new Map();
    let cut = 0;
    for (const [m, ps] of S.groupBy(points, (r) => r.m)) {
      const { list, usual } = VB.stops.find(ps, m.stops || []);
      if (usual == null) continue;
      if (usual < VB.stops.CUT) { cut++; continue; }
      const stopped = new Set(list.map((x) => x.next));
      for (const b of VB.stops.breaks(ps)) if (b.secs != null && !stopped.has(b.next)) at.set(`${m.id}:${b.next.ri}`, b.secs);
    }
    return { at, cut };
  }
  /*
   * One team's serves on the clock. rows: from `turns`. Every server is held against themselves, and the first serve of a turn against their
   * own first serves: it takes longer, a little for some and a lot for those who come from the front row or the bench. off: seconds slower
   * than usual for that server, below 0 when they were quicker. lines: one a server. rows: those of servers with enough of them.
   */
  function clock(serves, at) {
    const timed = serves.filter((r) => r.num && at.has(`${r.m.id}:${r.ri}`)).map((r) => ({ ...r, wait: at.get(`${r.m.id}:${r.ri}`) }));
    const mid = (rs, k = 'wait') => (rs.length ? median(rs.map((r) => r[k])) : null);
    const opens = (r) => r.go === 1;
    // Some matches go slower than others.
    for (const [, rs] of S.groupBy(timed, (r) => r.m.id)) { const m = mid(rs); rs.forEach((r) => { r.even = r.wait - m; }); }
    const lines = S.mix(timed, (r) => r.num).map(({ id, rows: rs }) => {
      const [a, b] = [rs.filter(opens), rs.filter((r) => !opens(r))];
      return { num: id, n: rs.length, rows: rs, judged: rs.length >= CLOCKED, first: mid(a), later: mid(b), a, b, longer: a.length >= 3 && b.length >= 3 ? mid(a, 'even') - mid(b, 'even') : null };
    });
    const known = lines.filter((l) => l.longer != null).map((l) => l.longer);
    const usual = known.length ? median(known) : 0; // for a server with too few of one kind
    for (const l of lines) {
      const extra = l.longer == null ? usual : l.longer;
      l.rows.forEach((r) => { r.even -= opens(r) ? extra : 0; });
      const own = mid(l.rows, 'even');
      l.rows.forEach((r) => { r.off = r.even - own; });
      l.quick = l.rows.filter((r) => r.off < 0);
      l.slow = l.rows.filter((r) => r.off >= 0);
    }
    const rows = lines.filter((l) => l.judged).flatMap((l) => l.rows);
    const out = { n: timed.length, first: mid(timed.filter(opens)), later: mid(timed.filter((r) => !opens(r))), lines, rows };
    for (const f of FIRSTS) {
      const of = rows.filter(f.of);
      const part = (is) => { const rs = of.filter(is); return { rows: rs.filter(f.is), k: rs.filter(f.is).length, n: rs.length }; };
      out[f.id] = { z: S.within(of, (r) => r.off < 0, f.is, (r) => r.num).z, quick: part((r) => r.off < 0), slow: part((r) => r.off >= 0) };
    }
    return out;
  }

  /* ---------- after a bad pass ---------- */
  const poor = (r) => r.pass != null && r.pass <= 1;
  const pairs = (rows, key) => [...S.groupBy(rows, key).values()].flatMap((list) => { const seq = list.slice().sort(S.order); return seq.slice(1).map((cur, i) => ({ prev: seq[i], cur })); });
  /*
   * Is the next serve at that team passed by the same player again? The chance is that player's share of the other serves in the same
   * rotation. after: 'poor' or 'good', how the last pass went. passes: one receiving team's.
   */
  function again(passes, { from = '', server = '' } = {}) {
    const rows = passes.filter((r) => r.num && r.pass != null);
    const spot = S.groupBy(rows, (r) => `${team(r)}|${r.rot}`);
    const all = S.groupBy(rows, team);
    const share = (num, cur, prev) => { // the serve before is known to be theirs, so it does not count
      const but = (r) => r !== prev;
      const near = spot.get(`${team(cur)}|${cur.rot}`).filter(but);
      const pool = near.length >= 5 ? near : all.get(team(cur)).filter(but);
      return pool.length ? pool.filter((r) => r.num === num).length / pool.length : 0;
    };
    const next = pairs(rows, (r) => `${team(r)}|${r.set}`).filter((x) => (!from || x.prev.num === from) && (!server || x.cur.server === server));
    return ['poor', 'good'].map((after) => ({ after, ...VB.next.odds(next.filter((x) => poor(x.prev) === (after === 'poor')).map(({ prev, cur }) => ({ cur, hit: cur.num === prev.num, q: share(prev.num, cur, prev) }))) }));
  }
  /* Is it the bad pass that brings them back? Above 0: they go back more after a poor pass than after a good one. */
  function because([p, g]) {
    return p.n && g.n && p.v + g.v > 0 ? ((p.k - p.due) / p.n - (g.k - g.due) / g.n) / Math.sqrt(p.v / (p.n * p.n) + g.v / (g.n * g.n)) : 0;
  }
  /*
   * The same player's next pass after a poor one, against how they passed otherwise. due: how many of those would be poor if one pass had
   * nothing to do with the next. The poor one just made is left out of that, or a short match would always look like a recovery.
   */
  function recover(passes) {
    const rows = passes.filter((r) => r.num && r.pass != null);
    const next = new Set(pairs(rows, byWho).filter((x) => poor(x.prev)).map((x) => x.cur));
    const opened = new Set([...S.groupBy(rows, byWho).values()].map((l) => l.slice().sort(S.order)[0])); // nobody knows how the first one was led into
    const known = rows.filter((r) => !opened.has(r));
    const part = (rs) => ({ rows: rs, n: rs.length, avg: T.passAvg(rs), poor: rs.filter(poor) });
    const own = S.groupBy(rows, byWho);
    const make = (rs) => {
      const after = rs.filter((r) => next.has(r));
      const o = VB.next.odds(after.map((cur) => { const all = own.get(byWho(cur)); return { cur, hit: poor(cur), q: (all.filter(poor).length - 1) / (all.length - 1) }; }));
      return { after: part(after), usual: part(rs.filter((r) => !next.has(r))), due: o.due, z: o.z };
    };
    return { ...make(known), who: S.mix(known, (r) => r.num).map((m) => ({ num: m.id, ...make(m.rows) })) };
  }

  /* ---------- where each passer's ball makes the setter go ---------- */
  const PULL = 1.5; // meters to the side of the spot the team aims for
  /* Passes with `from`: where the next player set the ball. aim: where this team sets from off its 3 passes. */
  function drags(passes) {
    const rows = passes.filter((r) => r.num).map((r) => ({ ...r, from: r.next && r.next.kind === 'E' && r.next.team === r.team && r.next.hit.at ? r.next.hit.at : null }));
    const good = rows.filter((r) => r.from && r.pass === 3);
    const base = good.length >= 5 ? good : rows.filter((r) => r.from);
    const aim = base.length ? [median(base.map((r) => r.from[0])), median(base.map((r) => r.from[1]))] : null;
    return { rows, aim };
  }
  function drag(rows, aim) {
    const set = rows.filter((r) => r.from);
    const mean = (i) => T.mean(set.map((r) => r.from[i]));
    return { rows, n: rows.length, set, at: set.length ? [mean(0), mean(1)] : null, near: set.filter((r) => VB.spot.depthOf(r.from) === 'near'), deep: set.filter((r) => VB.spot.depthOf(r.from) === 'deep'),
      left: set.filter((r) => r.from[0] < aim[0] - PULL), right: set.filter((r) => r.from[0] > aim[0] + PULL) };
  }

  VB.habits = { SURE, LUCK, FEW, SPOT, SIDES, PULL, third, together, feet, clearest, turns, firsts, CLOCKED, waits, clock, again, because, recover, drags, drag };
})(typeof window !== 'undefined' ? window : globalThis);
