/*
 * Serve risk: how many misses a server can afford for what their serve earns. Pure functions over `VB.touches.serves` rows.
 *
 * A serve is worth how often the serving side goes on to win after a pass like the one it forced, over all the film given. That
 * is steadier than counting who won each rally, which has a lot to do with what happened later. An ace is 1, a miss 0.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

  /* What each pass is worth to the side that served: { 0, 1, 2, 3 }. serves: everyone's, both teams. */
  function worths(serves) {
    const live = serves.filter((r) => !r.err && !r.ace && r.pass != null && r.won != null);
    const usual = live.length ? live.filter((r) => r.won).length / live.length : 0.4;
    const out = { usual, n: live.length };
    for (const p of [0, 1, 2, 3]) {
      const rs = live.filter((r) => r.pass === p);
      out[p] = (rs.filter((r) => r.won).length + 8 * usual) / (rs.length + 8);
    }
    // A better pass is never worth more to the servers. Where few serves say otherwise, neighbours share an average.
    for (const [a, b] of [[2, 3], [1, 2], [0, 1], [2, 3], [1, 2]]) if (out[a] < out[b]) out[a] = out[b] = (out[a] + out[b]) / 2;
    return out;
  }
  const worth = (r, W) => (r.err ? 0 : r.ace ? 1 : r.pass == null ? W.usual : W[r.pass]);

  /*
   * One server. in_: what a serve that goes in earns. per: what any serve of theirs earns, misses included. afford: the share they
   * could miss and still earn what the team's average serve does. z: how far `per` is from that average, in standard errors.
   * sd: how much single serves differ, over the whole team, because a handful by one server says little about that.
   */
  function line(rows, W, team, sd) {
    const good = rows.filter((r) => !r.err);
    const vals = rows.map((r) => worth(r, W));
    const inVals = good.map((r) => worth(r, W));
    const per = mean(vals);
    const in_ = mean(inVals);
    const afford = in_ ? Math.max(0, 1 - team / in_) : 0;
    const miss = rows.length ? (rows.length - good.length) / rows.length : null;
    const z = rows.length && sd ? (per - team) / (sd / Math.sqrt(rows.length)) : 0;
    return { rows, n: rows.length, misses: rows.filter((r) => r.err), aces: rows.filter((r) => r.ace), miss, in_, per, afford, z, room: afford - miss, say: Math.abs(z) < 1 || Math.abs(afford - miss) < 0.03 ? 'even' : z > 0 ? 'more' : 'less' };
  }

  /* serves: one team's. all: every serve the worths come from. */
  function table(serves, all) {
    const W = worths(all);
    const vals = serves.map((r) => worth(r, W));
    const team = mean(vals);
    const sd = vals.length > 1 ? Math.sqrt(vals.reduce((n, x) => n + (x - team) ** 2, 0) / (vals.length - 1)) : 0;
    const by = VB.stats.groupBy(serves, (r) => r.num);
    return { W, team, sd, lines: [...by].map(([num, rows]) => ({ num, ...line(rows, W, team, sd) })).sort((a, b) => b.n - a.n) };
  }

  /* Quicker serves against slower ones, by the time from the serve to the pass. Only for files that time both to a fraction of a second. */
  function pace(rows, W) {
    const timed = rows.filter((r) => !r.err && r.next && r.next.kind === 'R' && r.hit.exact && r.next.hit.exact).map((r) => ({ ...r, sec: r.next.hit.t - r.hit.t })).filter((r) => r.sec > 0.4 && r.sec < 2.2);
    if (timed.length < 12) return null;
    const { mid, quick, slow } = VB.touches.halves(timed);
    return { mid, quick, slow, worth: [quick, slow].map((rs) => mean(rs.map((r) => worth(r, W)))) };
  }

  VB.risk = { worths, worth, line, table, pace };
})(typeof window !== 'undefined' ? window : globalThis);
