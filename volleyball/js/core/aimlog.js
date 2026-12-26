/*
 * What many practice sets add up to: does the setter give a set away by where they let it go, do they fade, what are their records, and what
 * should they work on next. Pure functions over the rows js/aimbook.js makes: { clip, set, r, T, call, t, type, num, check, real }.
 *
 * Every comparison is made between sets of the same kind from the same session, so a different mix of sets does not look like a change, and
 * every answer comes with how far off it may be by luck alone.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const A = VB.aim;
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const mid = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
  const groups = (list, key) => { const m = new Map(); for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
  const FEW = A.FEW;

  /*
   * How much higher the second lot is than the first. cells: [[first, second]], one pair of lists of numbers for each thing that must not be
   * mixed up. least: how well a single one is known, so that a lucky few that agree do not look certain. Gives { by, se, n } or null.
   */
  function contrast(cells, least = 0) {
    let [ss, df, W, sum] = [0, 0, 0, 0];
    const n = [0, 0];
    for (const pair of cells) {
      if (!pair[0].length || !pair[1].length) continue;
      pair.forEach((l, i) => { const m = mean(l); ss += l.reduce((q, x) => q + (x - m) ** 2, 0); df += l.length - 1; n[i] += l.length; });
      const w = 1 / (1 / pair[0].length + 1 / pair[1].length);
      W += w;
      sum += w * (mean(pair[1]) - mean(pair[0]));
    }
    return W && df >= 4 ? { by: sum / W, se: Math.max(least, Math.sqrt(ss / df)) / Math.sqrt(W), n } : null;
  }

  /* ---------- sessions ---------- */
  /* One setter on one day, whatever number of clips that was: [{ num, at, rows }], the oldest first. */
  function sessions(rows) {
    const day = (r) => new Date(r.clip.at).toDateString();
    return [...groups(rows, (r) => `${r.num}/${day(r)}`).values()].map((l) => { const s = [...l].sort((a, b) => a.clip.at - b.clip.at || a.t - b.t); return { num: s[0].num, at: s[0].clip.at, rows: s }; }).sort((a, b) => a.at - b.at);
  }

  /* ---------- the start against the end ---------- */
  const MOST = 20;
  // The first and the last balls of a session: 20 of each, or its two halves when there are fewer than 40. None under 20 in all.
  function ends(rows) {
    const k = rows.length >= 2 * MOST ? MOST : rows.length >= MOST ? rows.length >> 1 : 0;
    return k ? { k, first: rows.slice(0, k), last: rows.slice(-k) } : null;
  }
  const seen = (r) => r.r && !r.r.low;
  // least: what a change has to be before anybody would care, in metres, metres a second, or a share.
  const FADE = {
    make: { of: (r) => (r.call === 'make' ? 1 : 0), least: 0 },
    off: { of: (r) => (seen(r) ? Math.hypot(r.r.dx, r.r.dd) : null), least: 0.05 },
    reach: { of: (r) => (seen(r) ? r.r.dx * (r.T.x > r.set.p[0][1] ? 1 : -1) : null), least: 0.08 }, // past the middle of the target, or short of it
    peak: { of: (r) => (r.r ? r.r.peak : null), least: 0.05 },
    speed: { of: (r) => (r.r && r.set.sp ? r.set.sp : null), least: 0.25 },
  };
  const SURE = 2.5; // times what luck does
  /* list: sessions. Gives { parts, k, make: [first, last] tallies, changes: { make, off, reach, peak, speed }: { by, se, real, was, is } or null }. */
  function fade(list) {
    const parts = list.map((s) => ({ ...s, ...ends(s.rows) })).filter((s) => s.k);
    if (!parts.length) return null;
    const changes = {};
    for (const [id, { of, least }] of Object.entries(FADE)) {
      const take = (rows) => rows.map(of).filter((v) => v != null && Number.isFinite(v));
      const c = contrast(parts.flatMap((s) => [...new Set(s.rows.map((r) => r.type))].map((type) => [s.first, s.last].map((l) => take(l.filter((r) => r.type === type))))));
      const was = take(parts.flatMap((s) => s.first));
      // The end as it would have been with the same mix of sets as the start.
      changes[id] = c && was.length ? { ...c, was: mean(was), is: mean(was) + c.by, real: Math.abs(c.by) > SURE * c.se && Math.abs(c.by) >= least } : null;
    }
    return { parts, k: parts.reduce((n, s) => n + s.k, 0), make: ['first', 'last'].map((q) => A.tally(parts.flatMap((s) => s[q]))), changes };
  }
  // How many makes apart two lots of k balls have to be before it is more than luck.
  const luck = (k, p) => Math.ceil(SURE * Math.sqrt(2 * k * Math.max(0.1, p * (1 - p))));

  /* ---------- where the ball leaves the hands ---------- */
  /*
   * When exactly the ball left the hands is known to a picture or so, and by then it has moved half a foot. Where its path goes through the
   * height of the hands does not depend on that, so that is what is compared: { x, d, sx, sd, lean (metres along the net for each one up) }.
   */
  function through(p, h) {
    if (!p || p.length < 2) return null;
    const i = p.findIndex((o) => o[3] >= h);
    if (i < 0) return null;
    if (i > 0) {
      const [a, b] = [p[i - 1], p[i]];
      const k = (h - a[3]) / (b[3] - a[3]);
      const q = a.map((v, j) => v + (b[j] - v) * k);
      return { x: q[1], d: q[2], sx: q[4], sd: q[5], lean: (b[1] - a[1]) / (b[3] - a[3]) };
    }
    const [a, b] = p;
    const dt = b[0] - a[0];
    const v = (b[3] - a[3]) / dt + (9.81 * dt) / 2; // on its way up where the path begins
    const ago = (Math.sqrt(v * v + 2 * 9.81 * (a[3] - h)) - v) / 9.81;
    if (v <= 0 || ago > 0.3) return null;
    const at = (j) => a[j] - ((b[j] - a[j]) / dt) * ago;
    return { x: at(1), d: at(2), sx: a[4], sd: a[5], lean: (b[1] - a[1]) / dt / v };
  }
  const CLEAR = 0.07; // a camera that knows this direction worse than that is not asked about it
  const TELL = 0.1; // metres: a gap a blocker could see
  const LATE = 0.1; // the first picture of a set shows it about this much above where it was let go (measured on film with known answers)
  const HEIGHT = 0.1; // and the height of the hands may still be off by this much. A set that leaves at a slant shifts with it
  const NEVER = 3; // times what luck does
  /*
   * rows of one setter. Gives { spots: [{ row, x, d, clear: { x, d } }], axes: { x, d }: { kinds: [{ type, n, at, spread }], tells: [{ type, by
   * (metres more than the others), vs: [types] }], see (the smallest gap that would show) } or null }. x along the net, d off it.
   */
  function release(rows) {
    const spots = [];
    for (const l of groups(rows.filter((r) => r.set.p && r.set.p.length > 1), (r) => r.clip.id).values()) {
      const h = A.clamp(mid(l.map((r) => r.set.p[0][3])) - LATE, 1.8, 3);
      const got = l.map((row) => ({ row, type: row.type, clip: row.clip.id, ...through(row.set.p, h) })).filter((o) => o.x != null);
      const clear = Object.fromEntries(['x', 'd'].map((k) => [k, got.length > 0 && mid(got.map((o) => o['s' + k])) < CLEAR]));
      spots.push(...got.map((o) => ({ ...o, clear })));
    }
    return { spots, axes: { x: axis(spots, 'x'), d: axis(spots, 'd') } };
  }
  function axis(spots, k) {
    const good = spots.filter((o) => o.clear[k]);
    if (!good.length) return null;
    const clips = [...groups(good, (o) => o.clip).values()];
    const all = [...groups(good, (o) => o.type)].map(([type, l]) => ({ type, n: l.length, at: mean(l.map((o) => o[k])), spread: Math.sqrt(l.reduce((n, o) => n + (o[k] - mean(l.map((q) => q[k]))) ** 2, 0) / Math.max(1, l.length - 1)) }));
    // One kind against the rest, inside each clip: another day has another passer.
    const against = (type, rest) => {
      const cells = clips.map((l) => [l.filter((o) => rest.includes(o.type)), l.filter((o) => o.type === type)]).filter(([a, b]) => a.length && b.length);
      const [others, mine] = [0, 1].map((i) => cells.flatMap((c) => c[i]));
      if (mine.length < FEW || others.length < FEW) return null;
      const c = contrast(cells.map((q) => q.map((l) => l.map((o) => o[k]))), 0.03);
      if (!c) return null;
      const slant = k === 'x' ? Math.abs(mean(mine.map((o) => o.lean)) - mean(others.map((o) => o.lean))) * HEIGHT : 0;
      return { type, by: c.by, least: Math.max(TELL, slant + NEVER * c.se), vs: rest };
    };
    // The kind that stands out most goes first and is then left out, or it would make the others look off as well.
    let left = all.filter((q) => q.n >= FEW).map((q) => q.type);
    const tells = [];
    let see = null;
    for (;;) {
      const tried = left.map((type) => against(type, left.filter((q) => q !== type))).filter(Boolean);
      if (!tried.length) break;
      if (see == null) see = Math.max(...tried.map((q) => q.least));
      const top = tried.reduce((a, b) => (Math.abs(b.by) / b.least > Math.abs(a.by) / a.least + 1e-9 ? b : a));
      if (Math.abs(top.by) < top.least) break;
      tells.push(top);
      left = left.filter((q) => q !== top.type);
    }
    return { kinds: all.sort((a, b) => b.n - a.n), tells, see };
  }

  /* ---------- records ---------- */
  const TEN = 10; // sets a session needs before its share counts as a record
  /*
   * rows: of everybody. games: [{ clip, g (the challenge), o (a round), row (its first set) }]. For each setter { num, n, streak, twenty, share,
   * most, games: Map of kind/n -> { g, o, clip, row } , wins }. The first four are { value, of, rows, at } or null; rows are the sets it was made of.
   */
  function records(rows, games = []) {
    const out = [];
    for (const [num, l] of groups(rows, (r) => r.num)) {
      const me = { num, n: l.length, streak: null, twenty: null, share: null, most: null, games: new Map(), wins: 0, played: 0 };
      const beat = (key, value, of, made) => { if (value > 0 && (!me[key] || value > me[key].value)) me[key] = { value, of, rows: made, at: made[0].clip.at, check: made.filter((r) => r.check).length }; };
      for (const s of sessions(l)) {
        let from = 0;
        s.rows.forEach((r, i) => { if (r.call !== 'make') from = i + 1; else beat('streak', i + 1 - from, null, s.rows.slice(from, i + 1)); });
        for (let i = 0; i + MOST <= s.rows.length; i++) { const w = s.rows.slice(i, i + MOST); beat('twenty', A.tally(w).make, MOST, w); }
        const n = A.tally(s.rows);
        if (n.n >= TEN) beat('share', n.pct, n.n, s.rows);
        beat('most', n.make, n.n, s.rows);
      }
      for (const x of games) {
        if (x.o.num !== num || !x.o.done) continue;
        if (x.g.kind === 'duel') { me.played++; if (x.o.match && x.o.match.win === num) me.wins++; continue; }
        const key = `${x.g.kind}/${x.g.n}`;
        const was = me.games.get(key);
        if (!was || A.better(x.g, x.o, was.o)) me.games.set(key, x);
      }
      out.push(me);
    }
    return out.sort((a, b) => b.n - a.n);
  }

  /* ---------- what to work on next ---------- */
  const LATEST = 100;
  /*
   * rows of one setter, the oldest first. balls: how many the drill has. Gives { blocks: [{ type, n, goal, p (what they make now), had, made,
   * rows }], few: [{ type, n }], n }: the weakest kinds of set first, more balls the weaker they are, and a goal one step up from now. few: kinds
   * with too few sets to say anything.
   */
  function next(rows, balls = 30) {
    const last = rows.slice(-LATEST);
    const all = A.tally(last);
    const kinds = [...groups(last, (r) => r.type)].map(([type, l]) => { const n = A.tally(l); return { type, had: n.n, made: n.make, p: (n.make + 4 * (all.pct || 0)) / (n.n + 4), rows: l }; }); // few sets say little, so they lean on the rest
    const known = kinds.filter((k) => k.had >= FEW).sort((a, b) => a.p - b.p);
    const few = kinds.filter((k) => k.had < FEW).map((k) => ({ type: k.type, n: k.had }));
    const pick = known.filter((k, i) => !i || (i < 3 && k.p < 0.85));
    const fives = Math.max(pick.length, Math.round(balls / 5));
    const need = pick.map((k) => Math.max(0.1, 1 - k.p));
    const total = need.reduce((a, b) => a + b, 0);
    const share = need.map((v) => (v / total) * fives);
    const n = share.map((v) => Math.max(1, Math.floor(v)));
    while (n.length && n.reduce((a, b) => a + b, 0) < fives) { const i = share.reduce((b, v, j) => (v - n[j] > share[b] - n[b] + 1e-9 ? j : b), 0); n[i]++; }
    while (n.reduce((a, b) => a + b, 0) > fives) n[n.indexOf(Math.max(...n))]--;
    return { n: all.n, pct: all.pct, few, blocks: pick.map((k, i) => ({ ...k, n: n[i] * 5, goal: Math.min(n[i] * 5, Math.max(1, Math.round(n[i] * 5 * Math.min(0.95, k.p + 0.1)))) })) };
  }
  /* How far a setter is with a drill made that way. blocks: [{ type, n, goal }]. Balls past what a block has are not counted for it. */
  function progress(rows, blocks) {
    const list = blocks.map((b) => { const l = rows.filter((r) => r.type === b.type).slice(0, b.n); const made = l.filter((r) => r.call === 'make').length; return { ...b, had: l.length, made, met: made >= b.goal, over: l.length >= b.n }; });
    return { list, now: list.find((b) => !b.over) || null };
  }

  VB.aimlog = { contrast, sessions, ends, fade, luck, through, release, records, next, progress, MOST, TEN, LATEST, TELL };
})(typeof window !== 'undefined' ? window : globalThis);
