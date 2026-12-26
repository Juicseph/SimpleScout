/*
 * A route map as bands. Swings that start from the same part of the net and go toward the same zone are one band, as wide as there are
 * many of them, so seventy swings read as a handful of habits. Pure functions, in the attack frame of geometry.js.
 *
 *   VB.bands.bundle(rows) -> { bands, singles, misses, off }     every swing is in exactly one of them
 *     bands:   [{ from, zone, rows, n, k, a, b }], most swings first. a and b: where they start and end on average.
 *     singles: swings on a way too few went, drawn one by one
 *     misses:  errors and blocked swings, which say nothing about where the ball was meant to go
 *     off:     swings without a contact or a landing spot
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const FEW = 8; // so few that the lines themselves are easy to read
  const FROM = { left: 'the left', middle: 'the middle', right: 'the right', back: 'the back row' };

  // How many swings make a band: two for a hitter with little film, more as the film grows.
  const least = (n) => (n < 20 ? 2 : n < 60 ? 3 : Math.max(4, Math.round(n * 0.03)));
  // The zone a ball went toward. One off a block may come down past the lines, or on the hitter's own side.
  const inside = (v) => Math.max(0, Math.min(8.99, v));
  const toward = (p) => VB.geo.landingZone([inside(p[0]), inside(p[1])]);
  const middle = (list) => [0, 1].map((i) => list.reduce((s, p) => s + p[i], 0) / list.length);

  function bundle(rows) {
    const out = { bands: [], singles: [], misses: [], off: [] };
    const groups = new Map();
    for (const row of rows) {
      const [c, land] = [VB.geo.contactOf(row.a), row.a.land];
      if (row.a.result === 'error' || row.a.result === 'blocked') { (c && (land || row.a.touch) ? out.misses : out.off).push(row); continue; }
      if (!c || !land) { out.off.push(row); continue; }
      const [from, zone] = [VB.geo.contactLane(c), toward(land)];
      const key = `${from}|${zone}`;
      if (!groups.has(key)) groups.set(key, { from, zone, rows: [], starts: [], ends: [] });
      const g = groups.get(key);
      g.rows.push(row); g.starts.push(c); g.ends.push(land);
    }
    const all = [...groups.values()].sort((p, q) => q.rows.length - p.rows.length);
    const total = all.reduce((n, g) => n + g.rows.length, 0);
    const need = total < FEW ? Infinity : least(total);
    for (const g of all) {
      if (g.rows.length < need) { out.singles.push(...g.rows); continue; }
      out.bands.push({ from: g.from, zone: g.zone, rows: g.rows, n: g.rows.length, k: g.rows.filter((r) => r.a.result === 'kill').length, a: middle(g.starts), b: middle(g.ends) });
    }
    return out;
  }

  // Metres across at the landing end. The widest band of a map is as wide as it can be without hiding the others.
  const width = (n, top) => (Math.min(1.15, 0.12 * top) * n) / top;
  const say = (band) => `From ${FROM[band.from]} toward zone ${band.zone}`;

  VB.bands = { bundle, width, say, least, FEW };
})(typeof window !== 'undefined' ? window : globalThis);
