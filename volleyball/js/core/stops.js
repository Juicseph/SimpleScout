/*
 * Stops in play and challenges. A stats file does not say when a timeout was called, but on film that has not been cut the clock does:
 * the time from the last touch of one rally to the next serve is long. What a stop was stays a guess until a coach says so. Kept on the match:
 *   stops:      [{ set, a, b, kind, team }]  a and b: the score as play goes on. kind: timeout, media, challenge, other
 *   challenges: [{ id, set, a, b, call, team, who, result, note, videoId, t }]  a and b: the score when that rally was served
 * Pure functions on the rows of `VB.points.list`.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = VB.stats;
  const KINDS = [{ id: 'timeout', label: 'Timeout' }, { id: 'media', label: 'Media timeout' }, { id: 'challenge', label: 'Challenge' }, { id: 'other', label: 'Something else' }];
  const LONG = 60; // seconds between rallies that are more than getting ready to serve
  const SLOW = 2.5; // and this many times the usual wait, for matches that go slowly all the time
  const CUT = 8; // seconds: with less than this between most rallies, someone cut the waiting out of the film
  const other = (t) => (t === 'A' ? 'B' : 'A');
  const key = (x) => `${x.set}:${x.a}:${x.b}`;

  /* Every two rallies in a row of one set: { prev, next, secs, set, a, b }. secs is null when their film does not join up. */
  function breaks(points) {
    const out = [];
    points.forEach((next, i) => {
      const prev = points[i - 1];
      if (!prev || prev.m !== next.m || prev.set !== next.set || next.ri !== prev.ri + 1) return;
      const secs = prev.a.videoId === next.a.videoId ? next.span[0] - prev.span[1] : null;
      out.push({ prev, next, secs: secs > 0 ? secs : null, set: next.set, a: next.R.a, b: next.R.b });
    });
    return out;
  }

  /*
   * The stops of one match. marks: match.stops. Returns { list, usual, cut }. Each has kind, team (who called it, A or B, or null), sure (a coach
   * said so), run (points in a row by the side that serves next) and the two rallies around it.
   */
  function find(points, marks = []) {
    const all = breaks(points);
    const waits = all.map((x) => x.secs).filter((x) => x != null);
    const usual = waits.length ? VB.touches.quantile(waits, 0.5) : null;
    const long = Math.max(LONG, SLOW * (usual || 0));
    const said = new Map(marks.map((x) => [key(x), x]));
    const list = all.filter((x) => said.has(key(x)) || (x.secs != null && x.secs >= long)).map((x) => {
      let run = 0;
      for (let p = x.prev; p && p.set === x.set && p.R.won === x.next.R.serve; p = points[points.indexOf(p) - 1]) run++;
      return { ...x, run };
    });
    // A team stops play while the other side is scoring on serve. After a side-out it is more often something else.
    const calls = list.filter((x) => x.secs >= long && x.prev.R.serve === x.prev.R.won).map((x) => x.secs);
    const typical = calls.length ? VB.touches.quantile(calls, 0.5) : null;
    for (const x of list) {
      const { m, R } = x.next;
      const deciding = x.set === m.bestOf;
      const to15 = !deciding && m.bestOf === 5 && Math.max(R.a, R.b) === 15 && Math.max(x.prev.R.a, x.prev.R.b) === 14;
      const guess = to15 ? { kind: 'media', team: null } : x.prev.R.serve === x.prev.R.won && x.secs <= typical * 1.5 ? { kind: 'timeout', team: other(R.serve) } : { kind: 'other', team: null };
      const mark = said.get(key(x));
      Object.assign(x, mark ? { kind: mark.kind, team: mark.team || null, sure: true } : { ...guess, sure: false });
    }
    return { list, usual, cut: usual != null && usual < CUT && !list.some((x) => !x.sure) };
  }

  /* The first swing of the side that receives after a stop, as a hit of the rally, or null. */
  function firstSwing(x) {
    const R = x.next.R;
    const i = R.hits.findIndex((h, n) => n > 0 && (h.skill === 'A' || h.team === R.serve));
    const h = i > 0 ? R.hits[i] : null;
    return h && h.skill === 'A' && h.team !== R.serve ? { hit: h, hi: i } : null;
  }

  const FEW = 5;
  /*
   * What came of the timeouts one team called. list: from `find`, of any matches. points: every rally of those matches. teamId: whose timeouts.
   * k of n: points won right after. due: how many that team usually wins, on the same side of the serve in the same rotation, when nothing
   * stopped play. before and after: points in a row for the other side. five: their points in the next five rallies of the set.
   */
  function worth(list, points, teamId) {
    const T = (m) => (m.teamA === teamId ? 'A' : m.teamB === teamId ? 'B' : null);
    const rows = list.filter((x) => x.kind === 'timeout' && x.team && x.team === T(x.next.m));
    const stopped = new Set(list.map((x) => x.next.id));
    const plain = points.filter((r) => T(r.m) && !stopped.has(r.id) && r.R.won);
    const lost = (r, t) => r.R.won !== t;
    const rotOf = (r, t) => (t === 'A' ? r.R.rotA : r.R.rotB);
    const out = rows.map((x) => {
      const t = x.team;
      const serving = x.next.R.serve === t;
      const like = plain.filter((r) => r.m === x.next.m && (r.R.serve === t) === serving);
      const near = like.filter((r) => rotOf(r, t) === rotOf(x.next, t));
      const pool = near.length >= FEW ? near : like;
      const at = points.indexOf(x.next);
      const ahead = [];
      for (let i = at; i < points.length && ahead.length < 5 && points[i].m === x.next.m && points[i].set === x.set; i++) ahead.push(points[i]);
      const n = ahead.findIndex((r) => !lost(r, t));
      return { ...x, cur: x.next, hit: !lost(x.next, t), q: pool.length ? pool.filter((r) => !lost(r, t)).length / pool.length : 0.5, before: serving ? 0 : x.run, after: n < 0 ? ahead.length : n, five: ahead.filter((r) => !lost(r, t)).length, of: ahead.length };
    });
    const o = VB.next.odds(out);
    const sum = (k) => out.reduce((a, x) => a + x[k], 0);
    // The same trouble without a timeout: two or more lost in a row, and play went on.
    const alone = points.filter((r, i) => { const t = T(r.m); const [p, q] = [points[i - 1], points[i - 2]]; return t && p && q && r.R.won && !stopped.has(r.id) && !stopped.has(p.id) && [p, q].every((y) => y.m === r.m && y.set === r.set && lost(y, t)) && r.R.serve !== t; });
    const wonOf = (rs) => rs.filter((r) => !lost(r, T(r.m)));
    return { ...o, rows: out, before: out.length ? sum('before') / out.length : null, after: out.length ? sum('after') / out.length : null, five: sum('five'), of: sum('of'), alone: { n: alone.length, rows: wonOf(alone), k: wonOf(alone).length } };
  }

  /* Serves right after any stop, against the same servers' other serves. serves: from `touches.serves`. */
  function cold(list, serves) {
    const next = new Set(list.map((x) => x.next.id));
    const is = (r) => next.has(`${r.m.id}:${r.ri}`);
    const w = S.within(serves, is, (r) => r.err, (r) => `${r.m.id}|${r.teamId}|${r.num}`);
    const [on, off] = [serves.filter(is), serves.filter((r) => !is(r))];
    return { z: w.z, rows: on.filter((r) => r.err), k: on.filter((r) => r.err).length, n: on.length, rest: { k: off.filter((r) => r.err).length, n: off.length } };
  }

  /* ---------- challenges ---------- */
  const CALLS = [{ id: 'line', label: 'In or out' }, { id: 'touch', label: 'Touch off the block or a player' }, { id: 'net', label: 'Net fault' }, { id: 'foot', label: 'Foot fault' }, { id: 'floor', label: 'Ball on the floor' }, { id: 'antenna', label: 'Antenna' }, { id: 'back', label: 'Back-row fault' }, { id: 'else', label: 'Something else' }];
  const RESULTS = [{ id: 'changed', label: 'Call changed' }, { id: 'stood', label: 'Call stood' }, { id: 'open', label: 'Not sure' }];
  const valid = (c) => !!c && typeof c.id === 'string' && Number.isFinite(c.set) && CALLS.some((x) => x.id === c.call) && RESULTS.some((x) => x.id === c.result) && ['A', 'B'].includes(c.team);
  // The rally a challenge was about. The same score can come twice when a point is played again, so the nearest on film counts.
  function rallyOf(c, points) {
    const same = points.filter((p) => p.set === c.set && p.R.a === c.a && p.R.b === c.b);
    return same.sort((p, q) => Math.abs(p.span[0] - (c.t || 0)) - Math.abs(q.span[0] - (c.t || 0)))[0] || null;
  }
  /* Asked, changed and stood for each group. rows: { c, … }. */
  const tally = (rows, of) => S.mix(rows, of).map((m) => ({ id: m.id, n: m.n, rows: m.rows, changed: m.rows.filter((r) => r.c.result === 'changed'), stood: m.rows.filter((r) => r.c.result === 'stood') }));

  VB.stops = { KINDS, LONG, CUT, CALLS, RESULTS, key, breaks, find, firstSwing, worth, cold, valid, rallyOf, tally };
})(typeof window !== 'undefined' ? window : globalThis);
