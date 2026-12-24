/*
 * Can the block get there? A rule of thumb for how far a blocker gets between the setter's hands and the hitter's, used by the
 * 3D viewer when a coach changes who gets the ball. Three front-row blockers start at base, read the set, and slide.
 * The rule knows nothing about these players. sure() says how often it agrees with the block counts of a real match.
 *
 * All places are along the net in the blockers' own court, 0 to 9 from their left. Metres and seconds. Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const BASE = { L: 1.7, M: 4.45, R: 7.2 }; // where the viewer has them wait
  const READ = 0.4; // before they move, and to jump at the end
  const SPEED = 3.4;
  const HANDS = 0.7; // a blocker this close to the ball takes some of it away
  const HALF = 0.31; // from the middle of two blockers to each of them
  const BACK = -2.4; // a hitter behind this came from the back row
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mid = (v) => { const s = [...v].sort((a, b) => a - b); return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2; };
  const r2 = (v) => Math.round(v * 100) / 100;

  /*
   * The two closest go to the ball at x and get `secs` to do it. For each: from, at (how far they get), there, short (metres
   * from being there) and spare (seconds left over, below 0 when late). from: { L, M, R }, if they start somewhere else.
   */
  function block(x, secs, from = BASE) {
    const can = SPEED * Math.max(0, secs - READ);
    const two = Object.entries(from).sort((a, b) => Math.abs(a[1] - x) - Math.abs(b[1] - x)).slice(0, 2).sort((a, b) => a[1] - b[1]);
    const list = two.map(([job, f], i) => {
      const to = clamp(x + (i ? HALF : -HALF), 0.35, 8.65);
      const at = f + Math.sign(to - f) * Math.min(Math.abs(to - f), can);
      const need = Math.max(0, Math.abs(f - x) - HANDS);
      return { job, from: f, at: r2(at), there: need <= can + 1e-9, short: r2(Math.max(0, need - can)), spare: r2(secs - READ - need / SPEED) };
    });
    return { list, there: list.filter((b) => b.there).length, open: list.some((b) => !b.there) };
  }

  /* Every timed set of a match that a hitter swung at: { team, num, x, y (hitters' own court), secs, label, tempo, back, n (blockers) }. */
  function swings(rallies) {
    const out = [];
    rallies.forEach((R, ri) => R.hits.forEach((a, i) => {
      const e = R.hits[i - 1];
      if (a.skill !== 'A' || !a.at || !e || e.skill !== 'E' || e.team !== a.team || e.num === a.num) return;
      const secs = e.exact && a.exact && e.t != null && a.t != null ? a.t - e.t : null;
      out.push({ ri, i, team: a.team, num: a.num, x: a.at[0], y: a.at[1], secs: secs > 0.2 && secs < 2.6 ? r2(secs) : null, label: a.label || null, tempo: a.tempo, back: a.at[1] < BACK, n: a.blockers ?? null });
    }));
    return out;
  }

  // The file writes 4 for two blockers with a gap between them.
  const open = (n) => n === 0 || n === 1 || n === 4;
  /* How often the rule says open or closed as the file does, next to always giving the more common answer. */
  function sure(all) {
    const known = all.filter((s) => s.secs && s.n !== null);
    const right = known.filter((s) => block(9 - s.x, s.secs).open === open(s.n)).length;
    const o = known.filter((s) => open(s.n)).length;
    return { n: known.length, right, guess: Math.max(o, known.length - o), says: o * 2 > known.length ? 'open' : 'closed' };
  }

  /* Real sets to about the same place that took about as long, by either team. */
  function like(all, { x, back, secs }) {
    const near = all.filter((s) => s.secs && s.n !== null && s.back === back && Math.abs(s.x - x) <= 1.5 && Math.abs(s.secs - secs) <= 0.15 + 1e-9);
    return { n: near.length, open: near.filter((s) => open(s.n)).length };
  }

  /*
   * The balls a hitter could get: one for each kind they really hit in this match from that row, the most common first, or the
   * team's usual one from that side. shape: { at, secs } for when the match says nothing.
   */
  function balls(all, { team, num, back, lane, shape }) {
    const mine = all.filter((s) => s.team === team && s.num === num && s.back === back);
    const kinds = new Map();
    for (const s of mine) { const k = s.label || ''; if (!kinds.has(k)) kinds.set(k, []); kinds.get(k).push(s); }
    const from = (rows, how, label) => {
      const timed = rows.filter((s) => s.secs);
      return { label, how, n: rows.length, timed: timed.length, at: [r2(mid(rows.map((s) => s.x))), r2(mid(rows.map((s) => s.y)))], secs: timed.length ? r2(mid(timed.map((s) => s.secs))) : shape.secs, slide: rows.filter((s) => s.tempo === 'N').length * 2 > rows.length };
    };
    const own = [...kinds].filter(([k, rows]) => rows.length > 1 && (k || kinds.size === 1)).sort((a, b) => b[1].length - a[1].length).slice(0, 4).map(([k, rows]) => from(rows, 'own', k || null));
    if (own.length) return own;
    const third = (x) => (x < 3 ? 'L' : x > 6 ? 'R' : 'M');
    const same = all.filter((s) => s.team === team && s.back === back && (back || third(s.x) === lane));
    return [same.length > 4 ? from(same, 'team', null) : { label: null, how: 'usual', n: 0, timed: 0, at: shape.at, secs: shape.secs, slide: false }];
  }

  VB.reach = { BASE, READ, SPEED, HANDS, BACK, block, swings, sure, like, balls };
})(typeof window !== 'undefined' ? window : globalThis);
