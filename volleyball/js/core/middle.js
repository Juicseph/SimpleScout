/*
 * What the middle's route opens up: where the setter goes, and what the other hitters see, for each route the middle runs.
 * The route comes from the stats file, or from a coach who tagged it on the set. It is never worked out from anything else.
 * Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  // The setter calls of a .dvw, with the names VolleyMetrics gives the same balls in its clip list. tag: what a coach
  // clicks. x: where the route ends, in meters from the left side of the net, only to draw it.
  const ROUTES = [
    { id: 'K7', label: 'Gap quick', hint: '31', tag: '31', x: 3.2 }, { id: 'K1', label: 'Quick in front', hint: '1', tag: '1', x: 4.7 }, { id: 'KM', label: 'Push', hint: 'fixed in the middle', tag: 'Push', x: 4.5 },
    { id: 'K2', label: 'Quick behind', hint: 'back 1', tag: 'Back 1', x: 6.3 }, { id: 'KB', label: 'Slide, near the setter', tag: 'Slide, near', x: 7.1 }, { id: 'KS', label: 'Slide, to the antenna', tag: 'Slide, wide', x: 8.4 },
  ];
  const NONE = 'none';
  const nameOf = (id) => (id === NONE ? 'No route' : (ROUTES.find((r) => r.id === id) || { label: `Route ${id}` }).label);
  const isRoute = (code) => /^K\w$/.test(code || '');

  /* The route behind each attack, by attack id. NONE where the ball was set and no route written down. Null when a match has no routes at all. */
  function routes(pack, attacks) {
    const out = new Map();
    let any = false;
    if (pack) for (const a of attacks) {
      const hits = a.rally && (pack.rallies[a.rally[0]] || { hits: [] }).hits;
      const set = hits && hits[a.rally[1] - 1];
      if (!set || set.skill !== 'E' || set.team !== a.team) continue;
      any = any || isRoute(set.code);
      out.set(a.id, isRoute(set.code) ? set.code : NONE);
    }
    return any ? out : null;
  }

  /*
   * rows: attacks with `route`, and `wall` where the block was counted. rest: the balls that went to someone else, as the middle's
   * own quick says nothing about whom the route freed. open: of those, the ones without two closed blockers.
   */
  const OPEN = ['none', 'one', 'gap'];
  // Who got the ball: the middle who ran, wherever the route went, or the lane of whoever else it was. A slide is theirs too.
  const goes = (r) => ((r.pos ? r.pos === 'MB' : r.lane === 'middle' || r.type === 'Slide') ? 'middle' : r.lane === 'middle' ? null : r.lane);
  function side(rows) {
    const rest = rows.filter((r) => goes(r) !== 'middle');
    const seen = rest.filter((r) => r.wall);
    return { rows, n: rows.length, mid: rows.filter((r) => goes(r) === 'middle'), rest, seen, open: seen.filter((r) => OPEN.includes(r.wall)), kills: rest.filter((r) => r.result === 'kill') };
  }
  function table(rows) {
    const by = VB.stats.groupBy(rows, (r) => r.route);
    const at = (id) => { const i = ROUTES.findIndex((r) => r.id === id); return id === NONE ? 99 : i < 0 ? 50 : i; };
    return [...by].map(([id, rs]) => ({ id, label: nameOf(id), ...side(rs) })).sort((a, b) => at(a.id) - at(b.id));
  }

  const LEAST = 10;
  const LANE_SAY = { left: 'the ball goes left', middle: 'the middle gets it', right: 'the ball goes right', back: 'the ball goes to the back row' };
  /*
   * What stands out for a route against the other routes, surest first. Sets with no route are left out of the comparison: many of
   * those come off bad passes, and a bad pass changes everything by itself.
   */
  function stands(rows, least = 2) {
    const run = rows.filter((r) => r.route !== NONE);
    const out = [];
    for (const [id, rs] of VB.stats.groupBy(run, (r) => r.route)) {
      const others = run.filter((r) => r.route !== id);
      const test = (outcome, of, is) => {
        const [a, b] = [rs.filter(of), others.filter(of)];
        if (a.length < LEAST || b.length < LEAST) return;
        const [j, k] = [a, b].map((x) => x.filter(is).length);
        const p = (j + k) / (a.length + b.length);
        if (Math.min(p, 1 - p) * Math.min(a.length, b.length) < 4) return; // one ball more or less would change what it says
        const z = p > 0 && p < 1 ? (j / a.length - k / b.length) / Math.sqrt(p * (1 - p) * (1 / a.length + 1 / b.length)) : 0;
        if (Math.abs(z) >= least) out.push({ cond: `When the middle runs a ${nameOf(id).toLowerCase()},`, route: id, outcome, k: j, n: a.length, share: j / a.length, base: k / b.length, z, rows: a.filter(is) });
      };
      for (const l of VB.LANES) test(LANE_SAY[l.id], goes, (r) => goes(r) === l.id);
      const else_ = (r) => goes(r) !== 'middle';
      test('the hitter sees one blocker, none or a gap', (r) => else_(r) && r.wall, (r) => OPEN.includes(r.wall));
      test('the other hitters score', else_, (r) => r.result === 'kill');
    }
    return out.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
  }

  /*
   * Does any route at all open up the others, against sets where the middle ran none? Worked out inside each pass and then put
   * together, because the middle runs more off good passes, and good passes open the block by themselves.
   */
  function anyRoute(rows) {
    const seen = rows.filter((r) => r.wall && goes(r) !== 'middle' && r.pass != null);
    let [got, due, spread] = [0, 0, 0];
    const both = [];
    for (const [, rs] of VB.stats.groupBy(seen, (r) => r.pass)) {
      const [a, b] = [rs.filter((r) => r.route !== NONE), rs.filter((r) => r.route === NONE)];
      if (!a.length || !b.length) continue;
      const [n, k] = [rs.length, rs.filter((r) => OPEN.includes(r.wall)).length];
      got += a.filter((r) => OPEN.includes(r.wall)).length;
      due += (a.length * k) / n;
      spread += (a.length * b.length * k * (n - k)) / (n * n * (n - 1));
      both.push(...rs);
    }
    const part = (f) => { const rs = both.filter(f); const hit = rs.filter((r) => OPEN.includes(r.wall)); return { rows: hit, k: hit.length, n: rs.length }; };
    const [on, off] = [part((r) => r.route !== NONE), part((r) => r.route === NONE)];
    return { on, off, z: spread > 0 ? (got - due) / Math.sqrt(spread) : 0, ok: on.n >= LEAST && off.n >= LEAST };
  }

  VB.middle = { anyRoute, goes, ROUTES, NONE, OPEN, LEAST, nameOf, isRoute, routes, side, table, stands };
})(typeof window !== 'undefined' ? window : globalThis);
