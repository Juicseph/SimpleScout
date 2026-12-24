/*
 * Where a setter is likely to go, from the rotation, the pass, and first ball or transition. It is only worth showing if it
 * beats a simple guess on film it has not seen, so the test comes with it. Pure functions.
 *
 * The simple guess is the team's usual split by lane, whatever the situation. The score was tried and left out: it did not help.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const LANES = ['left', 'middle', 'right', 'back'];
  const LEAN = 15; // a situation counts in full only after far more than this many sets; before that it leans on the usual split
  const CUES = {
    pass: (r) => (r.pass == null ? null : r.pass < 2 ? 'poor' : String(r.pass)),
    rot: (r) => (r.rot ? String(r.rot) : null),
    phase: (r) => r.phase || null,
  };
  const usable = (rows) => rows.filter((r) => LANES.includes(r.lane) && r.type !== 'Dump');

  const split = (rows, toward, lean) => Object.fromEntries(LANES.map((l) => [l, (rows.filter((r) => r.lane === l).length + lean * toward[l]) / (rows.length + lean)]));

  function train(rows) {
    const usual = split(rows, Object.fromEntries(LANES.map((l) => [l, 0.25])), 4);
    const seen = {};
    for (const [cue, of] of Object.entries(CUES)) {
      seen[cue] = {};
      for (const v of new Set(rows.map(of))) if (v != null) seen[cue][v] = split(rows.filter((r) => of(r) === v), usual, LEAN);
    }
    // Each cue pushes the usual split its own way.
    const odds = (r) => {
      const out = {};
      for (const l of LANES) {
        out[l] = usual[l];
        for (const [cue, of] of Object.entries(CUES)) { const s = seen[cue][of(r)]; if (s) out[l] *= s[l] / usual[l]; }
      }
      const sum = LANES.reduce((n, l) => n + out[l], 0);
      for (const l of LANES) out[l] /= sum;
      return out;
    };
    return { usual, odds, n: rows.length };
  }
  const first = (o) => LANES.reduce((a, b) => (o[b] > o[a] ? b : a));

  /*
   * Forecasts every set from the matches it was not in, or, with one match, from the other sets of that match. Each forecast is
   * scored by the odds it gave to where the ball really went. ok: better than the usual split by more than luck explains.
   */
  const SURE = 0.6;
  // Standard errors the gain must be above zero. On made-up setters with no pattern, 1 lets fewer than 1 in 100 through; with
  // a real pattern it finds about 3 in 4 from one match of film and nearly all from two or more.
  const BAR = 1;
  function test(all) {
    const rows = usable(all);
    const byMatch = new Set(rows.map((r) => r.m)).size > 1;
    const key = (r) => (byMatch ? r.m : r.set);
    const parts = [...new Set(rows.map(key))];
    const out = { n: rows.length, by: byMatch ? 'match' : 'set', parts: parts.length, ok: false };
    if (rows.length < 80 || parts.length < (byMatch ? 2 : 3)) return { ...out, few: true };
    const gains = [];
    let [right, usualRight, sure, sureRight, sureUsual, wins] = [0, 0, 0, 0, 0, 0];
    for (const p of parts) {
      const M = train(rows.filter((r) => key(r) !== p));
      const guess = first(M.usual);
      let part = 0;
      for (const r of rows.filter((x) => key(x) === p)) {
        const o = M.odds(r);
        const pick = first(o);
        const g = Math.log(o[r.lane] / M.usual[r.lane]);
        gains.push(g);
        part += g;
        if (pick === r.lane) right++;
        if (guess === r.lane) usualRight++;
        if (o[pick] >= SURE) { sure++; if (pick === r.lane) sureRight++; sureUsual += M.usual[pick]; }
      }
      if (part > 0) wins++;
    }
    const mean = gains.reduce((a, b) => a + b, 0) / gains.length;
    const se = Math.sqrt(gains.reduce((a, b) => a + (b - mean) ** 2, 0) / (gains.length - 1) / gains.length);
    return { ...out, gain: mean, z: se ? mean / se : 0, right, usualRight, sure, sureRight, sureUsual: sure ? sureUsual / sure : null, wins, ok: mean > 0 && mean / se >= BAR };
  }

  VB.forecast = { LANES, CUES, SURE, usable, train, test, first };
})(typeof window !== 'undefined' ? window : globalThis);
