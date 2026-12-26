/*
 * Tests a defense against real swings: where each ball came down, and how far that is from the nearest
 * defender in a setup the coach picks or draws. Pure geometry. It does not say who would have dug it,
 * because distance alone does not predict that, least of all for tips.
 *
 * Spots are on the defenders' own court: x runs left to right facing the net, y is below 0.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const flip = (p) => [9 - p[0], -p[1]];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  const SLOTS = [['L', 'Left front'], ['M', 'Middle front'], ['R', 'Right front'], ['LB', 'Left back'], ['MB', 'Middle back'], ['RB', 'Right back']];
  const LANES = [['left', 'Their left'], ['middle', 'Their middle'], ['right', 'Their right']];
  const NEAR = 1.5; // metres: about one step and a reach
  const FAR = 2.5;
  const NET = -1.3; // anyone closer to the net than this is blocking
  const HANDS = 0.45; // metres either side of a blocker, for the block's shadow
  // Blockers follow the ball along the net. Their spots are drawn for a hitter here.
  const REF = { left: 8, middle: 4.5, right: 1 };

  const mirror = (s) => ({ L: s.R, M: s.M, R: s.L, LB: s.RB, MB: s.MB, RB: s.LB });
  const turn = (s) => Object.fromEntries(Object.entries(mirror(s)).map(([k, [x, y]]) => [k, [Math.round((9 - x) * 100) / 100, y]]));
  const both = (left, middle) => ({ left, middle, right: turn(left) });
  const SETUPS = [
    { id: 'perimeter', name: 'Perimeter', lanes: both(
      { L: [2.6, -2.9], M: [7.35, -0.5], R: [8, -0.5], LB: [1.9, -5.3], MB: [5.6, -7.7], RB: [8.1, -6] },
      { L: [2, -2.5], M: [4.5, -0.5], R: [7, -2.5], LB: [1.6, -5.4], MB: [4.5, -7.6], RB: [7.4, -5.4] }) },
    { id: 'rotate', name: 'Rotational', lanes: both(
      { L: [2.6, -3.7], M: [7.35, -0.5], R: [8, -0.5], LB: [2.2, -6.6], MB: [7.9, -7.6], RB: [7.4, -3.2] },
      { L: [2, -2.5], M: [4.5, -0.5], R: [7, -2.5], LB: [1.6, -5.8], MB: [4.5, -7.6], RB: [7.4, -5.8] }) },
    { id: 'up', name: 'Middle up', lanes: both(
      { L: [1.9, -3.9], M: [7.35, -0.5], R: [8, -0.5], LB: [2.6, -7], MB: [5.9, -3.3], RB: [8.1, -6.8] },
      { L: [1.7, -2.6], M: [4.5, -0.5], R: [7.3, -2.6], LB: [2, -6.8], MB: [4.5, -3.6], RB: [7, -6.8] }) },
  ];
  // A saved setup from a backup or an older version, whole enough to use.
  const valid = (d) => !!d && typeof d.id === 'string' && typeof d.name === 'string' && !!d.lanes && LANES.every(([l]) => d.lanes[l] && SLOTS.every(([k]) => Array.isArray(d.lanes[l][k]) && d.lanes[l][k].length === 2 && d.lanes[l][k].every(Number.isFinite)));
  const copy = (lanes) => JSON.parse(JSON.stringify(lanes));

  const laneOf = (x) => (x < 3 ? 'left' : x > 6 ? 'right' : 'middle');

  /*
   * The swings a defense can be tested with: on target, in the court, with a spot in the file, and not
   * touched by the block, since a touched ball did not go where it was hit. The rest are counted by reason.
   * packOf: a match's rallies, or null.
   */
  function swings(rows, packOf) {
    const list = [];
    const left = { missed: 0, touched: 0, noSpot: 0 };
    for (const r of rows) {
      const { land: l, rally } = r.a;
      const c = VB.geo.contactOf(r.a);
      const pack = rally && packOf(r.m.id);
      const next = pack && pack.rallies[rally[0]].hits[rally[1] + 1];
      if (r.result !== 'kill' && r.result !== 'dug') left.missed++;
      else if (next && next.skill === 'B') left.touched++;
      else if (!c || !l || l[1] <= 0) left.noSpot++;
      else if (l[0] < -0.5 || l[0] > 9.5 || l[1] > 9.6) left.touched++;
      else list.push({ id: r.id || r.a.id, matchId: r.m.id, rally: rally || null, num: r.num, type: r.type || null, from: flip(c), to: flip(l), lane: laneOf(c[0]), soft: r.shot === 'tip' || r.shot === 'roll', shot: r.shot, kill: r.result === 'kill' });
    }
    return { list, left };
  }

  /* Where everyone is for one swing: the back row as drawn, the blockers slid along with the hitter. */
  function spotsFor(swing, lanes) {
    const slide = clamp(swing.from[0] - REF[swing.lane], -1.8, 1.8);
    return Object.fromEntries(Object.entries(lanes[swing.lane]).map(([k, [x, y]]) => [k, y > NET ? [clamp(x + slide, 0.35, 8.65), y] : [x, y]]));
  }
  // Back from a spot on the floor to the one that is stored.
  function drawn(swing, [x, y]) {
    return y > NET ? [clamp(x - clamp(swing.from[0] - REF[swing.lane], -1.8, 1.8), 0.35, 8.65), y] : [x, y];
  }

  /*
   * band: near, step or open. d: metres to the nearest defender who is not blocking. The block stops nothing
   * here, because every one of these swings already got past a real one.
   */
  function measure(swing, spots) {
    let [d, slot] = [Infinity, null];
    for (const [k, p] of Object.entries(spots)) {
      const q = p[1] > NET ? Infinity : dist(p, swing.to);
      if (q < d) [d, slot] = [q, k];
    }
    return { d, slot, band: d <= NEAR ? 'near' : d <= FAR ? 'step' : 'open' };
  }

  const BANDS = ['near', 'step', 'open'];
  function test(list, lanes) {
    const out = { n: list.length, all: list.map((s) => ({ s, ...measure(s, spotsFor(s, lanes)) })) };
    for (const b of BANDS) out[b] = out.all.filter((x) => x.band === b);
    const off = out.all.filter((x) => x.d < Infinity);
    out.avg = off.length ? off.reduce((n, x) => n + x.d, 0) / off.length : null;
    return out;
  }

  VB.defense = { SLOTS, LANES, SETUPS, BANDS, NEAR, FAR, NET, HANDS, valid, copy, laneOf, swings, spotsFor, drawn, measure, test, flip };
})(typeof window !== 'undefined' ? window : globalThis);
