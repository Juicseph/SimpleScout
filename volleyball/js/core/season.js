/*
 * One team or player across matches. Every measure is an average over single events (a rally, a swing, a
 * pass), so each match comes with the range that luck alone explains for that many events.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const Z = 2.576; // 99 in 100
  const pct = (v) => Math.round(v * 100) + '%';
  const eff = (v) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(3).replace(/^0/, '');
  const two = (v) => v.toFixed(2);
  const hit = (r) => ({ kill: 1, error: -1, blocked: -1, dug: 0 })[r.result] ?? null;
  const yes = (v) => (v ? 1 : 0);
  const swings = (d, num) => d.own.filter((r) => num == null || r.num === num);
  const by = (rows, num) => rows.filter((r) => num == null || r.num === num);

  /* up: whether a higher number is good for this team. `of` names the events that are counted. least: the smallest span worth drawing. */
  const METRICS = [
    { key: 'side', label: 'Side-out', of: 'rallies receiving', up: true, fmt: pct, ends: [0, 1], least: 0.2, team: true, rows: (d) => d.points.filter((r) => !r.serving), val: (r) => yes(r.won) },
    { key: 'score', label: 'Points on serve', of: 'rallies serving', up: true, fmt: pct, ends: [0, 1], least: 0.2, team: true, rows: (d) => d.points.filter((r) => r.serving), val: (r) => yes(r.won) },
    { key: 'hit', label: 'Hitting', of: 'swings', up: true, fmt: eff, ends: [-1, 1], least: 0.2, team: true, player: true, rows: swings, val: hit },
    { key: 'kill', label: 'Kill rate', of: 'swings', up: true, fmt: pct, ends: [0, 1], least: 0.2, player: true, rows: swings, val: (r) => (hit(r) == null ? null : yes(r.result === 'kill')) },
    { key: 'first', label: 'First-ball kill rate', of: 'first-ball swings', up: true, fmt: pct, ends: [0, 1], least: 0.2, team: true, player: true, rows: (d, num) => swings(d, num).filter((r) => r.phase === 'first'), val: (r) => (hit(r) == null ? null : yes(r.result === 'kill')) },
    { key: 'pass', label: 'Passing, 0 to 3', of: 'passes', up: true, fmt: two, ends: [0, 3], least: 0.5, team: true, player: true, rows: (d, num) => by(d.passes, num), val: (r) => r.pass },
    { key: 'opass', label: 'Passing against our serve', of: 'serves in', up: false, fmt: two, ends: [0, 3], least: 0.5, team: true, player: true, rows: (d, num) => by(d.serves, num), val: (r) => r.pass },
    { key: 'ace', label: 'Aces', of: 'serves', up: true, fmt: pct, ends: [0, 1], least: 0.2, player: true, rows: (d, num) => by(d.serves, num), val: (r) => yes(r.ace) },
    { key: 'miss', label: 'Missed serves', of: 'serves', up: false, fmt: pct, ends: [0, 1], least: 0.2, team: true, player: true, rows: (d, num) => by(d.serves, num), val: (r) => yes(r.err) },
    { key: 'ohit', label: 'Hitting against us', of: 'swings faced', up: false, fmt: eff, ends: [-1, 1], least: 0.2, team: true, rows: (d) => d.faced, val: hit },
  ];

  /* How a match went for one side, 'a' or 'b', from `VB.points.sets`. won is null until one team has enough sets. */
  function result(sets, bestOf, side) {
    const other = side === 'a' ? 'b' : 'a';
    const done = sets.filter((x) => x.over);
    const [us, them] = [[side, other], [other, side]].map(([p, q]) => done.filter((x) => x[p] > x[q]).length);
    const need = Math.ceil((bestOf || 5) / 2);
    return { us, them, won: us >= need ? true : them >= need ? false : null };
  }

  /* What the measures read, for one match. attacks: enriched rows of both teams. pack: its rallies, or null. */
  function read(m, attacks, pack, raw, teamId) {
    const touches = pack ? VB.touches.list(m, pack, raw) : [];
    const mine = touches.filter((r) => r.teamId === teamId);
    const points = VB.points.list(touches, teamId);
    return {
      m, points, own: attacks.filter((r) => r.teamId === teamId), faced: attacks.filter((r) => r.teamId !== teamId),
      passes: pack ? VB.touches.passes(mine) : [], serves: pack ? VB.touches.serves(mine) : [], sets: sets(points),
    };
  }
  /* Sets won and lost, by the last rally of each set. */
  function sets(points) {
    const last = new Map();
    for (const r of points) last.set(r.set, r);
    const out = [0, 0];
    for (const r of last.values()) out[r.won ? 0 : 1]++;
    return last.size ? out : null;
  }

  /*
   * One measure, match by match. lo and hi: where a match with this many events would land 99 times in 100 if
   * nothing had changed. The match is part of the average it is held against, hence 1/n - 1/N.
   */
  function track(metric, data, num, minN) {
    const list = data.map((d, i) => {
      const got = metric.rows(d, num).map((r) => [r, metric.val(r)]).filter((x) => x[1] != null);
      return { i, m: d.m, rows: got.map((x) => x[0]), vals: got.map((x) => x[1]), n: got.length };
    }).filter((x) => x.n);
    const all = list.flatMap((x) => x.vals);
    const N = all.length;
    if (!N) return null;
    const mean = all.reduce((a, b) => a + b, 0) / N;
    const sd = N > 1 ? Math.sqrt(all.reduce((a, b) => a + (b - mean) ** 2, 0) / (N - 1)) : 0;
    const enough = list.filter((x) => x.n >= minN).length > 2; // with two matches, each only says the other moved
    for (const x of list) {
      x.v = x.vals.reduce((a, b) => a + b, 0) / x.n;
      const se = sd * Math.sqrt(Math.max(0, 1 / x.n - 1 / N));
      x.lo = mean - Z * se;
      x.hi = mean + Z * se;
      x.few = x.n < minN;
      x.out = !enough || x.few || (x.v >= x.lo && x.v <= x.hi) ? 0 : x.v > mean ? 1 : -1;
      x.good = x.out ? (x.out > 0) === metric.up : null;
    }
    return { metric, list, mean, n: N, rows: list.flatMap((x) => x.rows), ranges: enough };
  }

  VB.season = { METRICS, read, track, sets, result };
})(typeof window !== 'undefined' ? window : globalThis);
