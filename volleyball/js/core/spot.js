/*
 * Where the pass leaves the setter: the spot each set was played from, and where the ball went from there.
 * The spots come from the stats file. Own court: x 0 to 9 left to right facing the net, y below 0. Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const NEAR = -2; // meters from the net a setter can still use the whole net from
  const LINE = -3; // the 10-foot line
  const HALF = 4.5;
  const DEPTHS = [{ id: 'near', label: 'At the net' }, { id: 'off', label: 'Off the net' }, { id: 'deep', label: 'Deep' }];
  const EDGE = { near: [NEAR, 0], off: [LINE, NEAR], deep: [-9, LINE] };
  const AREAS = DEPTHS.flatMap((d) => [['l', 'left half', [0, HALF]], ['r', 'right half', [HALF, 9]]].map(([s, say, x]) => ({ id: `${d.id}-${s}`, depth: d.id, label: `${d.label}, ${say}`, x, y: EDGE[d.id] })));
  const depthOf = (p) => (p[1] >= NEAR ? 'near' : p[1] >= LINE ? 'off' : 'deep');
  const areaOf = (p) => `${depthOf(p)}-${p[0] < HALF ? 'l' : 'r'}`;
  // The middle's slides are the middle's ball too, wherever they end.
  const goes = (r) => VB.middle.goes(r);

  /* The spot of the set behind each attack, by attack id. */
  function spots(pack, attacks) {
    const out = new Map();
    if (pack) for (const a of attacks) {
      const hits = a.rally && (pack.rallies[a.rally[0]] || { hits: [] }).hits;
      const set = hits && hits[a.rally[1] - 1];
      if (set && set.skill === 'E' && set.team === a.team && set.at) out.set(a.id, set.at);
    }
    return out;
  }

  /* What a group of sets came to. open: of the balls that did not go to the middle, those without two closed blockers. */
  function sum(rows) {
    const seen = rows.filter((r) => r.wall && goes(r) !== 'middle');
    const mean = (i) => rows.reduce((n, r) => n + r.spot[i], 0) / (rows.length || 1);
    return { rows, n: rows.length, mid: rows.filter((r) => goes(r) === 'middle'), seen, open: seen.filter(VB.beat.isOpen), kills: rows.filter((r) => r.result === 'kill'), at: [mean(0), mean(1)] };
  }
  // rows: attacks with `spot`, and `wall` where the block was counted.
  const table = (rows) => AREAS.map((a) => ({ ...a, ...sum(rows.filter((r) => areaOf(r.spot) === a.id)) }));

  const LEAST = 10;
  const SAY = { left: 'the ball goes left', middle: 'the middle gets it', right: 'the ball goes right', back: 'the ball goes to the back row' };
  /* What stands out from an area against every other area, surest first. */
  function stands(rows, least = 2) {
    const out = [];
    for (const a of AREAS) {
      const [here, rest] = [rows.filter((r) => areaOf(r.spot) === a.id), rows.filter((r) => areaOf(r.spot) !== a.id)];
      const test = (outcome, of, is) => { const t = VB.stats.apart(here.filter(of), rest.filter(of), is, { least, few: LEAST }); if (t) out.push({ area: a.id, cond: `${a.label}:`, outcome, ...t }); };
      for (const l of VB.LANES) test(SAY[l.id], goes, (r) => goes(r) === l.id);
      test('the other hitters see an open block', (r) => goes(r) !== 'middle' && r.wall, VB.beat.isOpen);
    }
    return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
  }

  /*
   * Does the spot say more than the pass grade? At the net against farther back, among sets off the same grade. grades: one line for each
   * grade and depth with enough sets.
   */
  function beyond(rows) {
    const graded = rows.filter((r) => r.pass != null);
    const near = (r) => depthOf(r.spot) === 'near';
    const { z, both } = VB.stats.within(graded.filter(goes), near, (r) => goes(r) === 'middle', (r) => r.pass);
    const part = (rs) => { const hit = rs.filter((r) => goes(r) === 'middle'); return { rows: hit, k: hit.length, n: rs.length }; };
    const [on, off] = [part(both.filter(near)), part(both.filter((r) => !near(r)))];
    const grades = VB.PASSES.map((p) => p.id).sort((a, b) => b - a).flatMap((g) => {
      const mine = DEPTHS.map((d) => ({ grade: g, depth: d, ...sum(graded.filter((r) => r.pass === g && depthOf(r.spot) === d.id)) })).filter((x) => x.n >= 5);
      return mine.length > 1 ? mine : [];
    });
    return { z, on, off, ok: on.n >= LEAST && off.n >= LEAST, grades };
  }

  VB.spot = { AREAS, DEPTHS, LEAST, goes, areaOf, depthOf, spots, sum, table, stands, beyond };
})(typeof window !== 'undefined' ? window : globalThis);
