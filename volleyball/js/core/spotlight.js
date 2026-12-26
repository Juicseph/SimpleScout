/*
 * Picks the clips for one player's reel: their best plays, their mistakes, and one thing to work on. Pure functions.
 *
 * Best is by rule, not taste: a kill counts for more against two blockers, off a poor pass, late in a close set or in a long rally,
 * and the same shot twice counts for less. The thing to work on is where the player is furthest behind teammates doing the same job.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = VB.stats;
  const LEAST = 8;

  const tense = (r) => (r.stage === 'late' && Math.abs(r.margin) <= 2 ? 1 : 0);
  const hitsIn = (r, packOf) => { const p = r.a.rally && packOf(r.m.id); return p ? p.rallies[r.a.rally[0]].hits : []; };
  const second = (r) => `${r.m.id}|${r.a.videoId}|${Math.round(r.a.t)}`;

  /* Takes the highest scores first, each time marking down plays like the ones already taken. In match order at the end. */
  const spread = (list, n) => choose(list, n).map((x) => x.r).sort(S.order);
  function choose(list, n, same = (x) => x.like, less = 0.55) {
    const left = list.slice();
    const out = [];
    const seen = new Map();
    while (left.length && out.length < n) {
      left.sort((a, b) => b.score - less * (seen.get(same(b)) || 0) - (a.score - less * (seen.get(same(a)) || 0)));
      const x = left.shift();
      if (out.some((y) => second(y.r) === second(x.r))) continue;
      out.push(x);
      seen.set(same(x), (seen.get(same(x)) || 0) + 1);
    }
    return out;
  }

  /*
   * from: one team's film, { swings, serves, passes, digs, blocks } as `VB.touches` and `VB.stats` make them. packOf: rallies by match.
   * Returns { best, errors, work } where work is { label, say, rows } or null.
   */
  function pick(num, from, packOf, { best = 6, errors = 3, work = 3 } = {}) {
    const { good, bad } = rated(num, from, packOf);
    const w = weakest(num, from);
    return { best: spread(good, best), errors: spread(bad, errors), work: w && { ...w, rows: spread(w.rows.map((r) => ({ r, like: 'x', score: 1 + tense(r) * 0.4 })), work) } };
  }
  /*
   * For a recruiting video: only good plays, a mix of skills with none taking over, the player's main skill first and the best play
   * of each skill at its front.
   */
  function showcase(num, from, packOf, n = 16) {
    const got = choose(rated(num, from, packOf).good, n, (x) => x.skill, 0.12);
    const by = VB.stats.mix(got, (x) => x.skill);
    return by.flatMap((g) => g.rows.sort((a, b) => b.score - a.score).map((x) => x.r));
  }
  function rated(num, from, packOf) {
    const mine = Object.fromEntries(Object.entries(from).map(([k, rs]) => [k, rs.filter((r) => r.num === num)]));
    const good = [];
    const bad = [];
    for (const r of mine.swings) {
      const hits = hitsIn(r, packOf);
      const hit = r.a.rally ? hits[r.a.rally[1]] : null;
      const like = `${r.type}|${r.shotGroup}`;
      if (r.result === 'kill') good.push({ r, skill: 'A', like, score: 2 + (hit && hit.blockers >= 2 ? 0.5 : 0) + (r.pass != null && r.pass < 2 ? 0.5 : 0) + tense(r) * 0.8 + (hits.length > 10 ? 0.5 : 0) });
      if (r.result === 'error' || r.result === 'blocked') bad.push({ r, like: r.result + like, score: 1 + tense(r) * 0.6 });
    }
    for (const r of mine.serves) {
      if (r.ace) good.push({ r, skill: 'S', like: 'ace', score: 2.2 + tense(r) * 0.8 });
      if (r.err) bad.push({ r, like: 'serve', score: 0.7 + tense(r) * 0.8 });
    }
    for (const r of mine.blocks) if (r.fate === 'stuff') good.push({ r, skill: 'B', like: 'stuff', score: 2.4 + tense(r) * 0.8 });
    for (const r of mine.digs.filter((d) => !d.cover)) {
      if (r.good && r.won) good.push({ r, skill: 'D', like: 'dig', score: 1.3 + (r.grade === '#' ? 0.4 : 0) + tense(r) * 0.5 });
      if (!r.up) bad.push({ r, like: 'dig', score: 0.5 + tense(r) * 0.3 });
    }
    for (const r of mine.passes) {
      if (r.pass === 3 && r.won) good.push({ r, skill: 'R', like: 'pass', score: 1 + tense(r) * 0.4 });
      if (r.ace) bad.push({ r, like: 'aced', score: 0.9 + tense(r) * 0.6 });
    }
    return { good, bad };
  }

  const miss = (r) => r.result === 'error' || r.result === 'blocked';
  const pc = (v) => S.pct(v);
  const share = (rs, f) => rs.filter(f).length / rs.length;
  /* What a player is asked to do, each split the way a coach would drill it. is: the plays that went wrong. */
  const JOBS = [
    ...[['first', 'on first ball'], ['trans', 'in transition']].map(([p, say]) => ({ label: `Hitting ${say}`, of: (f) => f.swings.filter((r) => r.phase === p), is: miss, say: (a, b) => `errors and blocks on ${pc(a)} of swings, teammates ${pc(b)}` })),
    { label: 'Hitting off a poor pass', of: (f) => f.swings.filter((r) => r.pass != null && r.pass < 2), is: miss, say: (a, b) => `errors and blocks on ${pc(a)} of swings, teammates ${pc(b)}` },
    { label: 'Finishing swings', of: (f) => f.swings, is: (r) => r.result !== 'kill', say: (a, b) => `${pc(1 - a)} kills, teammates ${pc(1 - b)}` },
    { label: 'Keeping the serve in', of: (f) => f.serves, is: (r) => r.err, say: (a, b) => `misses ${pc(a)} of serves, teammates ${pc(b)}` },
    { label: 'Serving tougher', of: (f) => f.serves.filter((r) => r.pass != null), is: (r) => r.pass >= 2, say: (a, b) => `${pc(a)} passed well, teammates ${pc(b)}` },
    { label: 'Passing', of: (f) => f.passes.filter((r) => r.pass != null), is: (r) => r.pass < 2, say: (a, b) => `${pc(a)} poor passes, teammates ${pc(b)}` },
    { label: 'Passing short serves', of: (f) => f.passes.filter((r) => r.pass != null && r.spot && r.spot[1] > -4.5), is: (r) => r.pass < 2, say: (a, b) => `${pc(a)} poor passes, teammates ${pc(b)}` },
    { label: 'Passing deep serves', of: (f) => f.passes.filter((r) => r.pass != null && r.spot && r.spot[1] < -7), is: (r) => r.pass < 2, say: (a, b) => `${pc(a)} poor passes, teammates ${pc(b)}` },
    { label: 'Digging', of: (f) => f.digs, is: (r) => !r.up, say: (a, b) => `${pc(a)} of digs got away, teammates ${pc(b)}` },
  ];
  /* Where they trail their teammates most surely, if anywhere by a full standard error. */
  function weakest(num, from) {
    let top = null;
    for (const J of JOBS) {
      const all = J.of(from);
      const [a, b] = [all.filter((r) => r.num === num), all.filter((r) => r.num !== num)];
      if (a.length < LEAST || b.length < LEAST) continue;
      const p = share(all, J.is);
      const z = p > 0 && p < 1 ? (share(a, J.is) - share(b, J.is)) / Math.sqrt(p * (1 - p) * (1 / a.length + 1 / b.length)) : 0;
      if (z >= 1 && (!top || z > top.z)) top = { label: J.label, say: J.say(share(a, J.is), share(b, J.is)), n: a.length, z, rows: a.filter(J.is) };
    }
    return top;
  }

  VB.spotlight = { pick, showcase, weakest, spread };
})(typeof window !== 'undefined' ? window : globalThis);
