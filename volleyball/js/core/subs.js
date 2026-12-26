/*
 * Substitution patterns: who goes in for whom, at what point of the rotation, and how the score moved while they were in.
 * Read from the line-ups of each rally, so a libero's swaps do not show up: files list the six without the libero.
 * Pure functions over `VB.points.list` rows of one team.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const pairKey = (x, y) => [x, y].sort((a, b) => a - b).join('/');

  /* The sets a team played, each with its rallies in order. Only rallies with a full line-up count. */
  function setsOf(points) {
    const out = [];
    for (const r of points) {
      const last = out[out.length - 1];
      if (r.six.length !== 6) continue;
      if (last && last.m === r.m && last.set === r.set) last.rows.push(r); else out.push({ m: r.m, set: r.set, rows: [r] });
    }
    return out;
  }

  /* Who changed from one line-up to the next: [{ out, in, spot }], spot 1 to 6 as the new line-up stands. The turn of the rotation is taken out first. */
  function changed(was, now) {
    let best = null;
    for (let t = 0; t < 6; t++) {
      const turned = was.map((_, i) => was[(i + t) % 6]);
      const same = turned.filter((n, i) => n === now[i]).length;
      if (!best || same > best.same) best = { same, turned };
    }
    // Two who only traded places are still both there.
    return best.turned.map((n, i) => ({ out: n, in: now[i], spot: i + 1 })).filter((p) => p.out !== p.in && !now.includes(p.out) && !was.includes(p.in));
  }

  /*
   * Swaps that belong together. A double switch is two pairs, and they are one swap here when they nearly always go at the same time.
   * Each: { off: [...], on: [...], pairs, ins, backs, stints, spot, chances, taken }. off: who is there first. on: who comes in.
   */
  function patterns(points) {
    const sets = setsOf(points);
    const breaks = []; // every time between two rallies when someone changed
    sets.forEach((s) => { for (let i = 1; i < s.rows.length; i++) { const pairs = changed(s.rows[i - 1].six, s.rows[i].six); if (pairs.length) breaks.push({ s, i, r: s.rows[i], pairs }); } });
    const by = new Map();
    breaks.forEach((b, k) => b.pairs.forEach((p) => { const id = pairKey(p.out, p.in); if (!by.has(id)) by.set(id, new Set()); by.get(id).add(k); }));
    const groups = [];
    for (const [id, at] of by) {
      const mate = groups.find((g) => { const both = [...at].filter((k) => g.at.has(k)).length; return both >= 2 && both >= 0.7 * Math.max(at.size, g.at.size) && !g.ids.some((x) => x.split('/').some((n) => id.split('/').includes(n))); });
      if (mate) { mate.ids.push(id); at.forEach((k) => mate.at.add(k)); } else groups.push({ ids: [id], at: new Set(at) });
    }
    const starts = new Map();
    for (const s of sets) for (const n of s.rows[0].six) starts.set(n, (starts.get(n) || 0) + 1);
    const swaps = groups.map((g) => {
      const times = [...g.at].sort((a, b) => a - b).map((k) => breaks[k]);
      // First named is whoever starts sets, or failing that whoever was there first.
      const pairs = g.ids.map((id) => {
        const [x, y] = id.split('/');
        const first = times.flatMap((b) => b.pairs).find((p) => pairKey(p.out, p.in) === id);
        const gap = (starts.get(x) || 0) - (starts.get(y) || 0);
        return gap > 0 || (gap === 0 && first.out === x) ? { off: x, on: y } : { off: y, on: x };
      });
      const has = (b, dir) => b.pairs.some((p) => pairs.some((q) => (dir === 'in' ? p.out === q.off && p.in === q.on : p.out === q.on && p.in === q.off)));
      const [ins, backs] = [times.filter((b) => has(b, 'in')), times.filter((b) => has(b, 'back'))];
      const stints = ins.map((b) => {
        const rows = [];
        for (let i = b.i; i < b.s.rows.length && (i === b.i || pairs.some((q) => b.s.rows[i].six.includes(q.on))); i++) rows.push(b.s.rows[i]);
        const won = rows.filter((r) => r.won).length;
        return { s: b.s, i: b.i, rows, won, lost: rows.length - won, net: 2 * won - rows.length, own: b.r.own, opp: b.r.opp, back: b.i + rows.length < b.s.rows.length };
      });
      return { pairs, off: pairs.map((q) => q.off), on: pairs.map((q) => q.on), ins, backs, stints, n: times.length, in: when(sets, ins, pairs, 'in'), out: when(sets, backs, pairs, 'back') };
    });
    return { sets, swaps: swaps.filter((x) => x.ins.length).sort((a, b) => b.n - a.n), used: sets.map((s) => ({ ...s, subs: breaks.filter((b) => b.s === s).reduce((n, b) => n + b.pairs.length, 0) })) };
  }

  /*
   * The place on the floor where a swap is usually made, and how often it was made out of the times they got there with the player to
   * be swapped still on. Follows one pair's place in the rotation, as a change of setter also changes the rotation's number.
   */
  function when(sets, times, pairs, dir) {
    if (!times.length) return null;
    const spots = new Map(); // `player|spot` -> how often
    for (const b of times) for (const p of b.pairs) {
      const q = pairs.find((x) => (dir === 'in' ? x.off === p.out && x.on === p.in : x.on === p.out && x.off === p.in));
      if (q) { const k = pairs.indexOf(q) + '|' + p.spot; spots.set(k, (spots.get(k) || 0) + 1); }
    }
    // The one who is about to serve says it best, then the one who comes to the front row.
    const rank = (spot) => (spot === 1 ? 2 : spot === 4 ? 1 : 0);
    const [top] = [...spots].map(([k, n]) => ({ pair: pairs[+k.split('|')[0]], spot: +k.split('|')[1], n })).sort((a, b) => b.n - a.n || rank(b.spot) - rank(a.spot));
    const [from, to] = dir === 'in' ? [top.pair.off, top.pair.on] : [top.pair.on, top.pair.off];
    let [chances, taken] = [0, 0];
    const missed = [];
    for (const s of sets) {
      const at = (r) => { const i = [from, to].map((n) => r.six.indexOf(n)).find((x) => x >= 0); return i == null ? 0 : i + 1; };
      for (let i = 0; i < s.rows.length;) {
        let j = i;
        while (j + 1 < s.rows.length && at(s.rows[j + 1]) === at(s.rows[i])) j++;
        const visit = s.rows.slice(i, j + 1);
        const made = i > 0 && s.rows[i - 1].six.includes(from) && visit.some((r) => r.six.includes(to));
        const inside = visit[0].six.includes(from) && (i > 0 || visit.some((r) => r.six.includes(to))); // whoever starts the set there was meant to
        if (at(s.rows[i]) === top.spot && (made || inside)) {
          chances++;
          if (made || visit.some((r) => r.six.includes(to))) taken++; else missed.push(...visit);
        }
        i = j + 1;
      }
    }
    return { who: from, spot: top.spot, n: top.n, of: times.length, chances, taken, missed, serves: top.spot === 1 && times.filter((b) => b.r.serving).length > times.length / 2 };
  }

  VB.subs = { setsOf, changed, patterns };
})(typeof window !== 'undefined' ? window : globalThis);
