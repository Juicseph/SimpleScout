/*
 * What decided a match: the chance of winning the set before and after every rally, the rallies that moved it most, and
 * what each team did differently from one set to the next. Pure functions over the rows of `VB.points.list`.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = VB.stats;

  /*
   * The chance of winning a set from any score. serve, receive: the chance of winning a rally in each case.
   * A set goes to `target` and is won by two. Far past the target it is called even, which no longer matters.
   */
  function setOdds(target, serve, receive) {
    const memo = new Map();
    const at = (a, b, serving) => {
      if (a >= target && a - b >= 2) return 1;
      if (b >= target && b - a >= 2) return 0;
      if (a + b > 2 * target + 24) return 0.5;
      const k = a * 400 + b * 2 + (serving ? 1 : 0);
      if (!memo.has(k)) { const p = serving ? serve : receive; memo.set(k, p * at(a + 1, b, true) + (1 - p) * at(a, b + 1, false)); }
      return memo.get(k);
    };
    return at;
  }

  /* How often this team wins a rally serving and receiving, pulled toward what is usual in these matches when there are few. */
  function rates(points) {
    const [rec, srv] = [points.filter((r) => !r.serving), points.filter((r) => r.serving)];
    const won = (rs) => rs.filter((r) => r.won).length;
    const usual = points.length ? (won(rec) + srv.length - won(srv)) / points.length : 0.58; // side-out by both teams together
    const pull = (k, n, p) => (k + 12 * p) / (n + 12);
    return { receive: pull(won(rec), rec.length, usual), serve: pull(won(srv), srv.length, 1 - usual) };
  }

  /* The chance of winning the match from here on in sets. each: the chance of winning one set. */
  function matchOdds(own, opp, bestOf, each, last) {
    const need = Math.ceil(bestOf / 2);
    if (own >= need) return 1;
    if (opp >= need) return 0;
    const p = own + opp === bestOf - 1 ? last : each;
    return p * matchOdds(own + 1, opp, bestOf, each, last) + (1 - p) * matchOdds(own, opp + 1, bestOf, each, last);
  }

  /*
   * One match told set by set: [{ set, own, opp, won, rows: [{ r, before, after, swing }], top, turn }]. swing is the change in the
   * chance of winning the set; weight is the same change for the whole match. A set nobody has finished has won: null.
   */
  function tell(points, most = 5) {
    if (!points.length) return [];
    const m = points[0].m;
    const bestOf = m.bestOf || 5;
    const p = rates(points);
    const odds = new Map();
    const on = (target) => { if (!odds.has(target)) odds.set(target, setOdds(target, p.serve, p.receive)); return odds.get(target); };
    const even = (target) => (on(target)(0, 0, true) + on(target)(0, 0, false)) / 2;
    const [each, last] = [even(25), even(VB.rally.setTarget(bestOf, bestOf))];
    let [mine, theirs] = [0, 0];
    return [...S.groupBy(points, (r) => r.set)].sort((a, b) => a[0] - b[0]).map(([set, rs]) => {
      const target = VB.rally.setTarget(set, bestOf);
      const at = on(target);
      const rows = rs.map((r) => {
        const before = at(r.own, r.opp, r.serving);
        const after = at(r.own + (r.won ? 1 : 0), r.opp + (r.won ? 0 : 1), r.won);
        return { r, before, after, swing: after - before };
      });
      const end = rs[rs.length - 1];
      const [own, opp] = [end.own + (end.won ? 1 : 0), end.opp + (end.won ? 0 : 1)];
      const over = Math.max(own, opp) >= target && Math.abs(own - opp) >= 2;
      const stake = matchOdds(mine + 1, theirs, bestOf, each, last) - matchOdds(mine, theirs + 1, bestOf, each, last);
      rows.forEach((x) => { x.weight = x.swing * stake; });
      if (over) { if (own > opp) mine++; else theirs++; }
      return { set, own, opp, won: over ? own > opp : null, stake, rows, top: [...rows].sort((a, b) => Math.abs(b.swing) - Math.abs(a.swing)).slice(0, most), turn: turn(rows) };
    });
  }

  /* The stretch of up to eight rallies in which the set moved furthest. */
  function turn(rows, long = 8) {
    let best = null;
    for (let i = 0; i < rows.length; i++)
      for (let j = i + 2; j < Math.min(rows.length, i + long); j++) {
        const d = rows[j].after - rows[i].before;
        if (!best || Math.abs(d) > Math.abs(best.d) + 0.005) best = { i, j, d };
      }
    return best && { from: rows[best.i], to: rows[best.j], rows: rows.slice(best.i, best.j + 1), by: best.d };
  }

  /*
   * What a team did in one set against the set before. Each measure is a share of some rows, or an average.
   * low: less of it is better. plain: neither better nor worse, such as who got the ball.
   */
  const share = (id, label, of, is, o = {}) => ({ id, label, of, is, ...o });
  const kills = (r) => r.result === 'kill';
  const MEASURES = [
    share('kill', 'Kill %', (x) => x.swings, kills),
    share('miss', 'Errors and blocks', (x) => x.swings, (r) => r.result === 'error' || r.result === 'blocked', { low: true }),
    ...VB.LANES.map((l) => share('lane-' + l.id, `Sets to the ${l.id === 'back' ? 'back row' : l.id}`, (x) => x.swings.filter((r) => r.lane), (r) => r.lane === l.id, { plain: true })),
    share('off', 'Tips and rolls', (x) => x.swings.filter((r) => r.shotGroup), (r) => r.shotGroup === 'off', { plain: true }),
    share('sideout', 'Side-out', (x) => x.points.filter((r) => !r.serving), (r) => r.won),
    share('scoring', 'Points on serve', (x) => x.points.filter((r) => r.serving), (r) => r.won),
    share('serve', 'Serve errors', (x) => x.serves, (r) => r.err, { low: true }),
    { id: 'pass', label: 'Pass average', of: (x) => x.passes.filter((r) => r.pass != null), value: (r) => r.pass },
    share('good', 'Good passes', (x) => x.passes.filter((r) => r.pass != null), (r) => r.pass >= 2, { twin: 'pass' }),
  ];
  const LEAST = 8;

  /* by: { swings, points, serves, passes } of one team in one match. Returns the changes that luck alone would seldom make, clearest first. */
  function changes(by, least = 1.6) {
    const sets = [...new Set(by.points.map((r) => r.set))].sort((a, b) => a - b);
    const only = (set) => Object.fromEntries(Object.entries(by).map(([k, rs]) => [k, rs.filter((r) => r.set === set)]));
    const out = [];
    for (let i = 1; i < sets.length; i++) {
      const [was, now] = [only(sets[i - 1]), only(sets[i])];
      const found = [];
      for (const M of MEASURES) {
        const [a, b] = [M.of(was), M.of(now)];
        if (a.length < LEAST || b.length < LEAST) continue;
        const [x, y] = [a, b].map((rs) => (M.value ? rs.map(M.value) : rs.map((r) => (M.is(r) ? 1 : 0))));
        const mean = (v) => v.reduce((n, q) => n + q, 0) / v.length;
        const all = [...x, ...y];
        const mid = mean(all);
        const spread = all.reduce((n, q) => n + (q - mid) ** 2, 0) / all.length;
        const z = spread ? (mean(y) - mean(x)) / Math.sqrt(spread * (1 / x.length + 1 / y.length)) : 0;
        if (Math.abs(z) < least) continue;
        found.push({ id: M.id, label: M.label, from: sets[i - 1], to: sets[i], was: mean(x), now: mean(y), z, avg: !!M.value, twin: M.twin, tone: M.plain ? '' : z > 0 === !M.low ? 'good' : 'bad', rowsWas: M.is ? a.filter(M.is) : a, rowsNow: M.is ? b.filter(M.is) : b, n: [a.length, b.length] });
      }
      out.push(...found.filter((f) => !f.twin || !found.some((g) => g.id === f.twin)));
    }
    return out.sort((a, b) => a.to - b.to || Math.abs(b.z) - Math.abs(a.z));
  }

  VB.story = { setOdds, matchOdds, rates, tell, turn, changes, MEASURES };
})(typeof window !== 'undefined' ? window : globalThis);
