/*
 * Serve speed: how fast each serve got there, and what happens to the pass when there is less time for it. Calculated from the
 * times and the spots in the stats file, never measured. The average on the way over: a radar gun reads the ball at the hand, where
 * it is fastest. Pure functions over `VB.touches.serves` rows.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const T = () => VB.touches;
  const MPH = 2.23694;
  const [HAND, HAND_TOP, ARMS] = [2.4, 2.62, 0.8]; // meters up: the same heights the 3D view uses

  /* Miles an hour along the ball's path from one spot to another in `sec` seconds. Null when a spot is missing. */
  function mph(from, to, sec, topspin) {
    if (!from || !to || !(sec > 0)) return null;
    const dh = ARMS - (topspin ? HAND_TOP : HAND);
    const flat = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const v = dh / sec + 4.905 * sec;
    let len = 0;
    let was = 0;
    for (let k = 1; k <= 40; k++) { const t = (k / 40) * sec; const y = v * t - 4.905 * t * t; len += Math.hypot(flat / 40, y - was); was = y; }
    return (len / sec) * MPH;
  }

  /* A serve and the pass of it, as the file has them: { sec, mph }. Null unless both are timed to a fraction of a second. The film's overlay says the same. */
  function between(serve, pass) {
    if (!serve || !pass || serve.skill !== 'S' || pass.skill !== 'R' || pass.team === serve.team || !serve.exact || !pass.exact) return null;
    const sec = pass.t - serve.t;
    return sec > 0.4 && sec < 2.2 ? { sec, mph: mph(serve.at, pass.to || serve.to, sec, serve.tempo === 'Q') } : null;
  }

  /* The serves someone passed or was aced by, and that were timed to a fraction of a second: with `sec` and, where both spots are known, `mph`. */
  function timed(serves) {
    const out = [];
    for (const r of serves) {
      if (r.err || !r.next || r.next.kind !== 'R') continue;
      const p = between(r.hit, r.next.hit);
      if (p) out.push({ ...r, ...p });
    }
    return out;
  }

  /*
   * Three equal parts by the time the passers had, over everyone's serves, with the edges rounded to a twentieth of a second. Null
   * when the serves are too alike or too few to split.
   */
  function bands(rows) {
    if (rows.length < 12) return null;
    const secs = rows.map((r) => r.sec);
    const [lo, hi] = [1 / 3, 2 / 3].map((q) => Math.round(T().quantile(secs, q) * 20) / 20);
    if (!(hi > lo)) return null;
    const f = (x) => x.toFixed(2).replace(/0$/, '');
    return [
      { id: 'quick', label: `Under ${f(lo)} s`, has: (r) => r.sec < lo },
      { id: 'mid', label: `${f(lo)} to ${f(hi)} s`, has: (r) => r.sec >= lo && r.sec < hi },
      { id: 'slow', label: `${f(hi)} s or more`, has: (r) => r.sec >= hi },
    ];
  }

  /* One server's faster half against the slower one, by what the serves earned. W: `VB.risk.worths`. Null under 12 with a speed. */
  function halves(rows, W) {
    const by = rows.filter((r) => r.mph != null).sort((a, b) => b.mph - a.mph);
    if (by.length < 12) return null;
    const mid = T().quantile(by.map((r) => r.mph), 0.5);
    const [fast, slow] = [by.filter((r) => r.mph >= mid), by.filter((r) => r.mph < mid)];
    return { mid, fast, slow, worth: [fast, slow].map((rs) => T().mean(rs.map((r) => VB.risk.worth(r, W)))) };
  }

  const avg = (rows) => T().mean(rows.filter((r) => r.mph != null).map((r) => r.mph));

  VB.pace = { mph, between, timed, bands, halves, avg };
})(typeof window !== 'undefined' ? window : globalThis);
