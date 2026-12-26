/*
 * The team with a player on the floor and without them, and the same for pairs. Pure functions over `VB.points.list` rows.
 *
 * Side-out and serving count the same, so a player who is mostly on when the team receives does not look better for it. Two
 * rotations are never equally strong, so `fair` compares only rallies in rotations where the player was both on and off.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});

  /*
   * On the floor for this rally? The file's six never names the libero. Where a team has one, a middle in the back row is off
   * unless they serve. middle: (num) => boolean. libero: whether the team has one.
   */
  function on(r, num, { middle = () => false, libero = false } = {}) {
    const i = r.six.indexOf(num);
    if (i < 0) return false;
    if (!libero || !middle(num) || (i >= 1 && i <= 3)) return true;
    return i === 0 && r.serving && r.server === num;
  }

  const rate = (rs) => ({ n: rs.length, k: rs.filter((r) => r.won).length, rows: rs });
  const part = (rs) => ({ rows: rs, receive: rate(rs.filter((r) => !r.serving)), serve: rate(rs.filter((r) => r.serving)) });
  const v = (x) => { const p = (x.k + 1) / (x.n + 2); return (p * (1 - p)) / x.n; };

  /* The gap between two groups in share of rallies won, serving and receiving counted alike, and how many standard errors that is. */
  function gap(a, b) {
    if (![a.receive, a.serve, b.receive, b.serve].every((x) => x.n >= 4)) return null;
    const d = (a.receive.k / a.receive.n - b.receive.k / b.receive.n + a.serve.k / a.serve.n - b.serve.k / b.serve.n) / 2;
    return { d, z: d / (Math.sqrt(v(a.receive) + v(b.receive) + v(a.serve) + v(b.serve)) / 2) };
  }

  /* nums: one player or more. On means all of them at once. */
  function split(points, nums, ctx) {
    const known = points.filter((r) => r.six.length === 6);
    const isOn = (r) => nums.every((n) => on(r, n, ctx));
    const [a, b] = [known.filter(isOn), known.filter((r) => !isOn(r))];
    const both = new Set([1, 2, 3, 4, 5, 6].filter((rot) => a.some((r) => r.rot === rot) && b.some((r) => r.rot === rot)));
    const [fa, fb] = [a, b].map((rs) => rs.filter((r) => both.has(r.rot)));
    return { nums, on: part(a), off: part(b), gap: gap(part(a), part(b)), fair: within(fa, fb, both) };
  }

  /* The average gap inside each rotation, each weighted by how much it can tell. */
  function within(a, b, rots) {
    let [sum, w, n] = [0, 0, 0];
    for (const rot of rots)
      for (const serving of [false, true]) {
        const [x, y] = [a, b].map((rs) => rate(rs.filter((r) => r.rot === rot && r.serving === serving)));
        if (x.n < 2 || y.n < 2) continue;
        const k = 1 / (v(x) + v(y));
        sum += k * (x.k / x.n - y.k / y.n);
        w += k;
        n += x.n + y.n;
      }
    return w ? { d: sum / w, z: sum / Math.sqrt(w), n } : { d: null, z: null, n: 0 };
  }

  /* Everyone who was in a line-up, busiest first. */
  function players(points, ctx) {
    const n = new Map();
    for (const r of points) for (const num of r.six) if (on(r, num, ctx)) n.set(num, (n.get(num) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([num]) => num);
  }
  /* Pairs that shared the floor for at least `least` rallies and were also apart for as many. */
  function pairs(points, ctx, least = 20) {
    const nums = players(points, ctx);
    const out = [];
    nums.forEach((a, i) => nums.slice(i + 1).forEach((b) => {
      const s = split(points, [a, b], ctx);
      if (s.on.rows.length >= least && s.off.rows.length >= least && s.gap) out.push(s);
    }));
    return out.sort((a, b) => b.gap.d - a.gap.d);
  }

  /*
   * Two groups that were on for exactly the same rallies are one result, not two: they are merged and named together.
   * `not` leaves out groups already shown somewhere else.
   */
  function merged(list, not = []) {
    const key = (x) => x.on.rows.map((r) => r.id).join();
    const done = new Set(not.map(key));
    const out = new Map();
    for (const x of list) {
      const k = key(x);
      if (done.has(k)) continue;
      const had = out.get(k);
      out.set(k, had ? { ...had, nums: [...new Set([...had.nums, ...x.nums])].sort((a, b) => a - b) } : x);
    }
    return [...out.values()];
  }

  VB.onoff = { merged, on, split, players, pairs, gap };
})(typeof window !== 'undefined' ? window : globalThis);
