/*
 * Who scores for a team in each rotation and on each pass, and whether that says anything about next time. Pure functions.
 *
 * A few swings in one rotation are mostly luck, so what to expect starts from the pass, moves toward the hitter's own rate, then
 * toward that hitter on that pass and in that rotation, each only as far as the number of swings earns. The test names the best
 * hitter for every ball from earlier film only, as a coach would have, and sees whether the named ones went on to score more.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const PASSES = ['3', '2', '1'];
  const group = (pass) => (pass == null ? null : pass < 2 ? '1' : String(pass)); // 0 and 1 go together
  const LEAN = 40; // swings before a number counts as much as the wider one it is measured against
  const LEAST = 3; // swings in one spot before a hitter is named there
  const BAR = 1.7; // standard errors the named hitters must be ahead by

  const kill = (r) => (r.result === 'kill' ? 1 : 0);
  const usable = (rows) => rows.filter((r) => r.num && r.rot && r.type !== 'Dump');
  const mean = (rows, f) => rows.reduce((n, r) => n + f(r), 0) / (rows.length || 1);

  function train(rows) {
    const all = mean(rows, kill);
    const onPass = Object.fromEntries(PASSES.map((p) => { const rs = rows.filter((r) => group(r.pass) === p); return [p, (rs.reduce((n, r) => n + kill(r), 0) + LEAN * all) / (rs.length + LEAN)]; }));
    const base = (p) => (p == null ? all : onPass[p]);
    // What is left over after the wider numbers, a little at a time.
    let left = new Map(rows.map((r) => [r, kill(r) - base(group(r.pass))]));
    const step = (key) => {
      const sum = new Map();
      for (const r of rows) { const k = key(r); if (k == null) continue; const s = sum.get(k) || [0, 0]; sum.set(k, [s[0] + left.get(r), s[1] + 1]); }
      const by = new Map([...sum].map(([k, [t, n]]) => [k, t / (n + LEAN)]));
      left = new Map(rows.map((r) => [r, left.get(r) - (by.get(key(r)) || 0)]));
      return by;
    };
    const who = step((r) => r.num);
    const pass = step((r) => (group(r.pass) ? `${r.num}|${group(r.pass)}` : null));
    const rot = step((r) => `${r.num}|${r.rot}`);
    const expect = (num, rotation, p) => Math.min(0.95, Math.max(0.02, base(p) + (who.get(num) || 0) + (p == null ? 0 : pass.get(`${num}|${p}`) || 0) + (rot.get(`${num}|${rotation}`) || 0)));
    return { all, base, expect };
  }

  /*
   * The hitters used in a rotation on a pass (p null: any), best first. From results alone, a hitter needs LEAST swings there, and
   * a few are pulled a little toward the team's rate so that 2 of 2 does not beat 6 of 9. With a model, by what to expect.
   */
  function rank(rows, rotation, p, model) {
    const there = rows.filter((r) => r.rot === rotation && (p == null || group(r.pass) === p));
    const all = mean(rows, kill);
    const by = new Map();
    for (const r of there) { if (!by.has(r.num)) by.set(r.num, []); by.get(r.num).push(r); }
    const list = [...by].map(([num, rs]) => { const k = rs.reduce((n, r) => n + kill(r), 0); return { num, rows: rs, n: rs.length, k, expect: model ? model.expect(num, rotation, p) : null, score: model ? model.expect(num, rotation, p) : (k + 4 * all) / (rs.length + 4) }; });
    // Nobody is the best option on no kills.
    const named = list.filter((x) => x.n >= LEAST && (model || x.k)).sort((a, b) => b.score - a.score || b.n - a.n);
    const most = [...list].sort((a, b) => b.n - a.n || b.k - a.k)[0] || null;
    return { n: there.length, k: there.reduce((n, r) => n + kill(r), 0), named, best: named[0] || null, most };
  }

  /*
   * Each match named from the ones before it or, with one match, each set from the sets before it. Naming it from all the others
   * looks like more film for the test, but it lets a lucky hitter vouch for themselves: on made-up teams with nothing to find, that
   * passed 1 time in 5 over a season. Looking forward only, it is about 1 in 20 however much film there is.
   * order: the match ids, oldest first.
   */
  function test(all, order = []) {
    const rows = usable(all).filter((r) => group(r.pass));
    const byMatch = new Set(rows.map((r) => r.m)).size > 1;
    const key = (r) => (byMatch ? r.m : r.set);
    const at = (p) => (byMatch ? order.indexOf(p) : p);
    const parts = [...new Set(rows.map(key))].sort((a, b) => at(a) - at(b));
    const out = { n: rows.length, by: byMatch ? 'match' : 'set', parts: parts.length, ok: false };
    if (rows.length < 100 || parts.length < (byMatch ? 2 : 3)) return { ...out, few: true };
    const [named, rest] = [[], []];
    for (const [i, p] of parts.entries()) {
      const before = new Set(parts.slice(0, i));
      const seen = rows.filter((r) => before.has(key(r)));
      if (seen.length < 40) continue;
      const M = train(seen);
      const pick = new Map();
      for (const r of rows.filter((x) => key(x) === p)) {
        const k = `${r.rot}|${group(r.pass)}`;
        if (!pick.has(k)) pick.set(k, rank(seen, r.rot, group(r.pass), M).best);
        const best = pick.get(k);
        if (best) (best.num === r.num ? named : rest).push({ k: kill(r), over: kill(r) - M.base(group(r.pass)) });
      }
    }
    if (named.length < 20 || rest.length < 20) return { ...out, few: true };
    const spread = (a) => { const m = mean(a, (x) => x.over); return [m, a.reduce((s, x) => s + (x.over - m) ** 2, 0) / (a.length - 1) / a.length]; };
    const [[a, va], [b, vb]] = [spread(named), spread(rest)];
    const z = (a - b) / Math.sqrt(va + vb);
    return { ...out, named: named.length, rest: rest.length, namedK: named.reduce((s, x) => s + x.k, 0), restK: rest.reduce((s, x) => s + x.k, 0), ahead: a - b, z, ok: z >= BAR };
  }

  VB.options = { PASSES, LEAST, group, usable, train, rank, test };
})(typeof window !== 'undefined' ? window : globalThis);
