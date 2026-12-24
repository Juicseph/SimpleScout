/*
 * Serve receive: where six players stand in each rotation, whether that is legal, and which real serves would land near a passer, in
 * the seam between two, or away from everyone. Pure geometry; it does not say how good the pass would be.
 *
 * Own court: x 0 to 9 left to right facing the net, y 0 at the net to -9 at the end line. Spots are by position, 1 to 6.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const ORDER = [1, 6, 5, 4, 3, 2];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r2 = (n) => Math.round(n * 100) / 100;
  const flip = (p) => [9 - p[0], -p[1]];

  // A 5-1 with three passers, by the setter's position. Who passes is by position too.
  const START = {
    1: { spots: { 4: [0.9, -1.1], 3: [2.6, -1.1], 2: [7.3, -6.1], 5: [1.8, -6.3], 6: [4.5, -6.8], 1: [8.3, -7.9] }, pass: [5, 6, 2] },
    6: { spots: { 4: [1.8, -6.0], 3: [5.6, -1.1], 2: [8.1, -1.2], 5: [4.3, -6.8], 6: [5.7, -2.6], 1: [7.3, -6.2] }, pass: [4, 5, 1] },
    5: { spots: { 4: [0.9, -1.1], 3: [1.9, -6.0], 2: [8.2, -1.3], 5: [0.9, -2.6], 6: [4.5, -6.8], 1: [7.3, -6.2] }, pass: [3, 6, 1] },
    4: { spots: { 4: [0.9, -1.0], 3: [2.4, -1.3], 2: [7.2, -6.0], 5: [1.8, -6.2], 6: [4.5, -6.8], 1: [8.3, -7.9] }, pass: [5, 6, 2] },
    3: { spots: { 4: [1.8, -6.0], 3: [5.0, -1.0], 2: [7.8, -1.2], 5: [4.2, -6.8], 6: [5.7, -8.0], 1: [7.3, -6.2] }, pass: [4, 5, 1] },
    2: { spots: { 4: [0.9, -1.1], 3: [1.9, -6.0], 2: [6.2, -1.0], 5: [0.9, -7.9], 6: [4.5, -6.8], 1: [7.3, -6.2] }, pass: [3, 6, 1] },
  };
  const fresh = (rot) => JSON.parse(JSON.stringify(START[rot]));

  // [should be ahead, should be behind] and [should be left, should be right]
  const DEPTH = [[4, 5], [3, 6], [2, 1]];
  const SIDE = [[4, 3], [3, 2], [5, 6], [6, 1]];
  const FOOT = 0.25; // metres: feet are not points, so this close a referee has to look
  const NAMES = { 1: 'right back', 2: 'right front', 3: 'middle front', 4: 'left front', 5: 'left back', 6: 'middle back' };

  /*
   * Neighbours out of order when the ball is served: front row ahead of the player behind them, and left of the player to their
   * right. by: metres past level. close: legal, but only just.
   */
  function overlaps(spots) {
    const out = [];
    const look = (a, b, by, kind) => { if (by > -FOOT) out.push({ a, b, by: r2(by), kind, close: by <= 0 }); };
    for (const [f, b] of DEPTH) look(f, b, spots[b][1] - spots[f][1], 'depth');
    for (const [l, r] of SIDE) look(l, r, spots[l][0] - spots[r][0], 'side');
    return out;
  }
  const legal = (spots) => overlaps(spots).every((o) => o.close);

  const REACH = 1.2; // a step and a platform
  const SEAM = 2.3; // further than this from anyone and it is on the floor or a scramble

  /* serves: `VB.touches.serves` rows by the other side. Keeps the ones that came in and says where they came down on our court. */
  function balls(serves) {
    return serves.filter((r) => !r.err && r.hit.to && r.hit.to[1] > 0).map((r) => {
      const at = flip(r.hit.to);
      const next = r.next && r.next.kind === 'R' ? r.next : null;
      const timed = next && r.hit.exact && next.hit.exact ? next.hit.t - r.hit.t : null;
      return { r, at: [clamp(at[0], -0.8, 9.8), clamp(at[1], -9.8, -0.4)], from: r.hit.at || [7.4, -9.6], sec: timed > 0.4 && timed < 2.2 ? r2(timed) : null };
    });
  }

  /*
   * One ball against a formation. who: the passer it is nearest to. band: near, seam (a move, with two passers about as far away),
   * move, or open.
   */
  function take(ball, spots, pass) {
    const near = pass.map((z) => ({ z, d: dist(spots[z], ball.at) })).sort((a, b) => a.d - b.d);
    const [a, b] = near;
    if (!a) return { ball, who: null, d: Infinity, band: 'open' };
    const band = a.d <= REACH ? 'near' : a.d > SEAM ? 'open' : b && b.d - a.d < 0.7 ? 'seam' : 'move';
    return { ball, who: a.z, with: band === 'seam' ? b.z : null, d: a.d, band };
  }
  const BANDS = ['near', 'move', 'seam', 'open'];
  function test(list, spots, pass) {
    const all = list.map((b) => take(b, spots, pass));
    const out = { n: all.length, all, by: {} };
    for (const k of BANDS) out[k] = all.filter((x) => x.band === k);
    for (const z of pass) out.by[z] = all.filter((x) => x.who === z);
    return out;
  }

  /* How far a spot on our court is from the nearest passer, for shading the court. */
  const gap = (p, spots, pass) => Math.min(...pass.map((z) => dist(spots[z], p)), 9);

  /*
   * Moves only the passers, a little at a time, toward where these serves come down. Stays legal and leaves everyone some room.
   * What it lowers is the squared distance to the nearest passer, so the odd far ball counts most.
   */
  function fit(list, spots, pass, room = 1.6) {
    if (list.length < 6) return spots;
    let now = JSON.parse(JSON.stringify(spots));
    const cost = (s) => list.reduce((n, b) => n + Math.min(...pass.map((z) => dist(s[z], b.at))) ** 2, 0) / list.length;
    const fine = (s) => overlaps(s).every((o) => o.by <= -FOOT) && pass.every((a) => pass.every((b) => a >= b || dist(s[a], s[b]) >= room)) && pass.every((a) => [1, 2, 3, 4, 5, 6].every((b) => pass.includes(b) || dist(s[a], s[b]) >= 1));
    let best = cost(now);
    for (let step = 0.8; step > 0.09; step /= 2)
      for (let again = true, turns = 0; again && turns < 40; turns++) {
        again = false;
        for (const z of pass) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
          const next = { ...now, [z]: [r2(clamp(now[z][0] + dx * step, 0.4, 8.6)), r2(clamp(now[z][1] + dy * step, -8.6, -3.2))] };
          if (!fine(next)) continue;
          const c = cost(next);
          if (c < best - 1e-4) { [now, best, again] = [next, c, true]; }
        }
      }
    return now;
  }

  const spot = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  const valid = (f) => !!f && !!f.spots && [1, 2, 3, 4, 5, 6].every((z) => spot(f.spots[z])) && Array.isArray(f.pass) && f.pass.length >= 2 && f.pass.every((z) => f.spots[z]);

  /*
   * Real serves as rallies for the 3D view: their serve, and our formation meeting it. six: ours by position. The pass and the set after
   * it are made up, so the view stops there. An open ball drops.
   */
  function rallies(tests, { spots, pass, six, setter, rot }, them) {
    const stand = Object.fromEntries(six.map((n, i) => [n, spots[i + 1]]));
    const target = [5.7, -1.2];
    return tests.map((x) => {
      const { r, at, from, sec } = x.ball;
      const own = at.map(r2);
      const t = sec || r2(clamp(dist(from, r.hit.to) / 15.6, 0.72, 1.5));
      const got = x.band !== 'open' && x.who;
      const num = got ? six[x.who - 1] : null;
      const who = got ? (num === setter ? six[pass.find((z) => six[z - 1] !== setter) - 1] : num) : null;
      const server = them.six.includes(r.num) ? them.six : [r.num, ...them.six.slice(1)];
      const say = { near: 'at them', move: 'they have to move', seam: 'in the seam', open: 'nobody close' }[x.band];
      return {
        set: 1, a: 0, b: 0, serve: 'B', rotA: rot, rotB: 1, won: got ? 'A' : 'B', six: { A: [...six], B: [...server] },
        stand: { A: stand }, passers: { A: pass.map((z) => six[z - 1]) },
        plan: { title: `Serve by #${r.num}`, say: `${who ? `#${who}, ` : ''}${say}`, num: who, runs: [], ends: 'pass' },
        hits: [
          { team: 'B', num: r.num, skill: 'S', tempo: r.hit.tempo, kind: r.hit.kind, grade: got ? '-' : '#', t: 0, exact: true, at: [...from], to: flip(own) },
          ...(got ? [
            { team: 'A', num: who, skill: 'R', grade: '#', t, exact: true, to: own },
            ...(who === setter ? [] : [{ team: 'A', num: setter, skill: 'E', grade: '#', t: r2(t + 1.55), exact: true, at: target }]),
          ] : []),
        ],
      };
    });
  }

  VB.receive = { ORDER, START, fresh, overlaps, legal, NAMES, balls, take, test, gap, fit, valid, rallies, BANDS, REACH, SEAM };
})(typeof window !== 'undefined' ? window : globalThis);
