/*
 * How rallies end, and the points of a match from one team's side. Pure functions.
 * The 3D viewer uses `ending` too, so both always say the same thing about a rally.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});

  // The number to show for a player. Numbers from 900 up stand in for someone nobody wrote down (see chart.for3d).
  const named = (num) => (num == null || num === '' || Number(num) >= 900 ? '' : String(num));
  const by = (hit) => (named(hit.num) ? ` by #${named(hit.num)}` : '');

  /* k: ace, kill, block or error, as the side that ended it did it. by: the touch that ended it. point: a quick rally, nobody said how it ended. */
  function ending(R) {
    const H = R.hits;
    const l = H[H.length - 1];
    const w = R.won;
    if (!w) return { k: 'open', t: 'Not finished', by: l }; // still being charted
    if (R.quick) return { k: 'point', t: 'Not tagged how', by: { team: w, num: null } };
    const lastBy = (team, skill) => H.map((h) => h.team === team && h.skill === skill).lastIndexOf(true);
    if (l.skill === 'S') return l.team === w ? { k: 'ace', t: `Ace${by(l)}`, by: l } : { k: 'error', t: `Serve error${by(l)}`, by: l };
    if (l.skill === 'R' && l.team !== w) return { k: 'ace', t: `Ace${by(H[0])}`, by: H[0] };
    if (l.skill === 'A') return l.team === w ? { k: 'kill', t: `Kill${by(l)}`, by: l } : { k: 'error', t: `Hitting error${by(l)}`, by: l };
    if (l.skill === 'B' && l.team === w) return { k: 'block', t: `Block${by(l)}`, by: l };
    const [ia, ib] = [lastBy(w, 'A'), lastBy(w, 'B')];
    const since = (i) => i >= 0 && H.slice(i + 1).every((h) => h.team !== w);
    if (since(ib) && ib > ia) return { k: 'block', t: `Block${by(H[ib])}`, by: H[ib] };
    if (since(ia) && !(l.skill === 'E' && H[ia].grade !== '#')) return { k: 'kill', t: `Kill${by(H[ia])}`, by: H[ia] };
    return { k: 'error', t: `${{ E: 'Setting', B: 'Blocking', D: 'Digging', F: 'Ball-handling', R: 'Passing' }[l.skill] || 'Ball-handling'} error${by(l)}`, by: l };
  }

  // The eight ways a point ends, seen by one team.
  const ENDS = [
    { id: 'won-kill', label: 'Kill', won: true }, { id: 'won-block', label: 'Stuff block', won: true },
    { id: 'won-ace', label: 'Ace', won: true }, { id: 'won-error', label: 'Their error', won: true },
    { id: 'lost-kill', label: 'Their kill', won: false }, { id: 'lost-block', label: 'Got blocked', won: false },
    { id: 'lost-ace', label: 'Got aced', won: false }, { id: 'lost-error', label: 'Own error', won: false },
  ];

  const HOW = [...ENDS, { id: 'won-point', label: 'Not tagged how', won: true }, { id: 'lost-point', label: 'Not tagged how', won: false }];
  const endOf = (id) => HOW.find((e) => e.id === id);

  /* The score of each set, from the last rally written down in it. over: it reached a finish. */
  function sets(pack, bestOf = 5) {
    const last = new Map();
    for (const R of (pack && pack.rallies) || []) if (R.won) last.set(R.set, R);
    return [...last.values()].sort((p, q) => p.set - q.set).map((R) => {
      const [a, b] = [R.a + (R.won === 'A' ? 1 : 0), R.b + (R.won === 'B' ? 1 : 0)];
      return { set: R.set, a, b, over: Math.max(a, b) >= (R.set === bestOf ? 15 : 25) && Math.abs(a - b) >= 2 };
    });
  }

  /*
   * One row per rally for a team, from the touch rows of `VB.touches.list`. The clip viewer plays it
   * from the serve to the last touch. first: won with a kill on the first swing after the pass.
   */
  function list(touchRows, teamId) {
    const out = [];
    let mine = [];
    const close = () => {
      const [s, l] = [mine[0], mine[mine.length - 1]];
      mine = [];
      if (!s || !s.R.won) return;
      const { R, m } = s;
      const T = m.teamA === teamId ? 'A' : m.teamB === teamId ? 'B' : null;
      if (!T) return;
      const E = ending(R);
      const won = R.won === T;
      const [own, opp] = T === 'A' ? [R.a, R.b] : [R.b, R.a];
      const serving = R.serve === T;
      const swing = R.hits.findIndex((h, i) => i > 0 && (h.skill === 'A' || h.team !== T));
      out.push({
        touch: true, point: true, id: `${m.id}:${s.ri}`, m, R, ri: s.ri, team: T, teamId, set: R.set, own, opp, margin: own - opp, stage: s.stage,
        rot: T === 'A' ? R.rotA : R.rotB, serving, won, end: `${won ? 'won' : 'lost'}-${E.k}`, how: R.quick ? (won ? 'Point won' : 'Point lost') : E.t, say: R.quick ? (won ? 'Point won' : 'Point lost') : E.by.team === T ? E.t : E.t.replace(' by #', ' by their #'), num: E.by.num, result: won ? 'kill' : 'error',
        first: R.quick ? null : won && !serving && E.k === 'kill' && R.hits[swing] === E.by, six: (R.six && R.six[T]) || [], server: R.hits[0].num,
        span: [s.a.t, R.quick ? Math.max(l.a.t, R.till || 0) : l.a.t], a: s.a, quick: !!R.quick,
      });
    };
    for (const r of touchRows) {
      if (mine.length && (mine[0].m !== r.m || mine[0].ri !== r.ri)) close();
      mine.push(r);
    }
    close();
    return out;
  }

  const rate = (rows, f) => (rows.length ? rows.filter(f).length / rows.length : null);
  /* Side-out is points won while receiving. Scoring is points won while serving. */
  function summary(points) {
    const receive = points.filter((r) => !r.serving);
    const serve = points.filter((r) => r.serving);
    const won = points.filter((r) => r.won).length;
    return { receive, serve, sideOut: rate(receive, (r) => r.won), first: rate(receive.filter((r) => r.first != null), (r) => r.first), scoring: rate(serve, (r) => r.won), won, lost: points.length - won, net: 2 * won - points.length };
  }

  /* Points in a row for the other side, `least` or more, longest first. A team never rotates while it is losing points. */
  function runs(points, least = 3) {
    const out = [];
    let now = [];
    const close = () => { if (now.length >= least) out.push(now); now = []; };
    points.forEach((r, i) => {
      const p = points[i - 1];
      if (p && (p.m !== r.m || p.set !== r.set)) close();
      if (r.won) close(); else now.push(r);
    });
    close();
    return out.map((rows) => ({ rows, m: rows[0].m, set: rows[0].set, rot: rows[0].rot, from: [rows[0].own, rows[0].opp], to: [rows[0].own, rows[0].opp + rows.length] })).sort((a, b) => b.rows.length - a.rows.length);
  }

  /* The six on court most often, by position 1 to 6, and how many different line-ups there were. */
  function lineup(points) {
    const n = new Map();
    for (const r of points) if (r.six.length === 6) { const k = r.six.join(); n.set(k, (n.get(k) || 0) + 1); }
    const [top] = [...n].sort((a, b) => b[1] - a[1]);
    return top ? { six: top[0].split(','), n: top[1], of: points.length, count: n.size } : null;
  }

  VB.points = { sets, named, ending, ENDS, HOW, endOf, list, summary, runs, lineup };
})(typeof window !== 'undefined' ? window : globalThis);
