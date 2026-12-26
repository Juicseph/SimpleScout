/*
 * Which stats files a match has, and what happens when one is added or replaced later. Pure functions.
 *   .dvw  every touch, exact spots and set tempo, with times in whole seconds
 *   .xml  the clip list: times to a fraction of a second, and little else
 * Two copies of a match are laid on each other by set, score, team and shirt number, so nothing here needs the files to have the
 * same length or the same clock.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const KINDS = ['dvw', 'xml'];
  const r2 = (n) => Math.round(n * 100) / 100;
  const r3 = (n) => Math.round(n * 1000) / 1000;
  const flip = (t) => (t === 'A' ? 'B' : 'A');
  const mid = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];

  // Times to a fraction of a second only ever come from the .xml.
  const sharp = (pack) => !!pack && !pack.byHand && pack.rallies.some((r) => r.hits.some((x) => x.exact));

  /*
   * -> { dvw, xml }: { name, at } for a file that is in, {} for one that is in but came before the app kept names, null for a
   * missing one. Matches from an older version of the app say which kind they came from, and exact times give the .xml away.
   */
  function of(match, pack) {
    const s = match.source;
    if (!s) return { dvw: null, xml: null };
    const f = s.files || {};
    return { dvw: f.dvw || (s.kind === 'dvw' ? {} : null), xml: f.xml || (s.kind === 'xml' || sharp(pack) ? {} : null) };
  }
  const missing = (match, pack) => { const f = of(match, pack); return KINDS.filter((k) => !f[k]); };

  /*
   * The same swings in two lists: [[index in one, index in two]], in order. A hitter can swing twice in a rally that one of the
   * lists has only once: then the gap in time between the lists, seen at the swings around it, says which one it is.
   */
  const spot = (a) => [a.set, a.scoreA, a.scoreB, a.team, a.num].join('|');
  function pair(one, two) {
    const group = (list) => { const at = new Map(); list.forEach((a, i) => { const k = spot(a); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }); return at; };
    const [A, B] = [group(one), group(two)];
    const sure = [];
    const doubt = [];
    for (const [k, l] of A) { const r = B.get(k); if (r) (l.length === r.length ? sure : doubt).push([l, r]); }
    const out = sure.flatMap(([l, r]) => l.map((i, n) => [i, r[n]])).sort((x, y) => x[0] - y[0]);
    const gapAt = (i) => {
      const near = out.filter(([x]) => one[x].set === one[i].set).sort((x, y) => Math.abs(x[0] - i) - Math.abs(y[0] - i)).slice(0, 7);
      return near.length ? mid(near.map(([x, y]) => two[y].t - one[x].t)) : null;
    };
    const more = [];
    for (const [l, r] of doubt) {
      const [few, many, turned] = l.length < r.length ? [l, r, false] : [r, l, true];
      const gap = gapAt(l[0]);
      // Every way to lay the few on the many, in order, and the one whose times fit best. There are never more than a handful.
      let best = null;
      const lay = (n, from, got) => {
        if (n === few.length) {
          const pairs = got.map((x, q) => (turned ? [x, few[q]] : [few[q], x]));
          const off = gap == null ? 0 : pairs.reduce((sum, [i, k]) => sum + Math.abs(two[k].t - one[i].t - gap), 0);
          if (!best || off < best.off) best = { off, pairs };
          return;
        }
        for (let x = from; x <= many.length - (few.length - n); x++) lay(n + 1, x + 1, [...got, many[x]]);
      };
      lay(0, 0, []);
      more.push(...best.pairs);
    }
    return [...out, ...more].sort((x, y) => x[0] - y[0]);
  }
  /* 0 to 1: how much of the shorter list is in the other. The same match gives nearly 1, even another day of the same two teams does not. */
  const alike = (one, two) => (one.length && two.length ? pair(one, two).length / Math.min(one.length, two.length) : 0);

  // What is worth keeping of a clip list when there is no .dvw yet: who touched the ball and when.
  const timesOf = (m) => Object.fromEntries(['A', 'B'].map((t) => [t, m.acts[t].filter((x) => 'SREA'.includes(x.skill)).map((x) => [x.skill, x.num, r2(x.t)])]));

  /*
   * An .xml for a match that is here from its .dvw: every touch it knows gets its exact time, and the attacks move by as much, so
   * film that was lined up stays lined up. Nothing else changes. -> { pack, put: [changed attacks], n, of } or null when it is
   * not the same match.
   */
  function addTimes(pack, attacks, m) {
    const next = JSON.parse(JSON.stringify(pack));
    const hits = next.rallies.flatMap((r) => r.hits.filter((x) => x.skill === 'A' && x.t != null));
    const gap = VB.importer.clockGap(hits, m.attacks);
    if (gap == null) return null;
    const was = next.rallies.map((r) => r.hits.map((x) => x.t));
    for (const t of ['A', 'B']) VB.importer.sharpenHits(next.rallies, t, m.acts[t].map((x) => ({ skill: x.skill, num: x.num, t: x.t - gap })));
    const put = [];
    for (const a of attacks) {
      const x = a.rally && (next.rallies[a.rally[0]] || { hits: [] }).hits[a.rally[1]];
      const by = x && x.t != null ? x.t - was[a.rally[0]][a.rally[1]] : 0;
      // Where the coach put the contact on the film stays where it is.
      if (by) put.push({ ...a, t: r2(a.t + by), ...(a.contactFix ? { contactFix: r3(a.contactFix - by) } : {}) });
    }
    return { pack: next, put, n: hits.filter((x) => x.exact).length, of: hits.length };
  }

  /* A .dvw read on its own takes over the exact times the match already had. m changes in place. */
  function keepTimes(m, match, pack) {
    if (m.kind !== 'dvw' || (m.files || {}).xml) return;
    const kept = sharp(pack) ? Object.fromEntries(['A', 'B'].map((t) => [t, pack.rallies.flatMap((r) => r.hits.filter((x) => x.exact && x.team === t).map((x) => [x.skill, x.num, x.t]))])) : (match.source || {}).times;
    if (!kept) return;
    const acts = Object.fromEntries(['A', 'B'].map((t) => [t, kept[t].map(([skill, num, at]) => ({ team: t, skill, num, t: at }))]));
    const gap = VB.importer.clockGap(m.attacks, [...acts.A, ...acts.B].filter((x) => x.skill === 'A'));
    if (gap == null) return;
    for (const x of [...acts.A, ...acts.B]) x.t -= gap;
    for (const t of ['A', 'B']) VB.importer.sharpenHits(m.rallies, t, acts[t]);
    for (const a of m.attacks) { const x = a.rally && m.rallies[a.rally[0]].hits[a.rally[1]]; if (x && x.exact) a.t = x.t; }
  }

  /*
   * New attacks for a match that is already here. `fresh` is what the file makes of it, in the order of m.attacks, and file[i] is
   * the time of fresh[i] on the file's own clock. Each one that was here before keeps its id, so reels still find it, its traced run and its
   * place on the film. The ones around it that are new go where their neighbours went. Changes `fresh` in place.
   * -> { n: how many were here, gone: [ids of attacks to take out], film: whether the film is still lined up }
   */
  function takeOver(fresh, file, old, { matchId, pack, kind, m }) {
    const theirs = old.filter((a) => a.src);
    const pairs = pair(theirs, fresh).map(([i, k]) => [theirs[i], k]);
    // Swings the coach tagged that the file has too become one.
    const left = fresh.map((_, k) => k).filter((k) => !pairs.some(([, x]) => x === k));
    const own = old.filter((a) => !a.src);
    const mine = pair(own, left.map((k) => fresh[k])).map(([i, k]) => [own[i], left[k]]);
    const all = [...pairs, ...mine].sort((x, y) => x[1] - y[1]);
    const by = new Map(all.map(([o, k]) => [k, o]));

    /* the film */
    const linked = !!pack && !pack.byHand;
    const hit = (o) => (linked && o.src && o.rally && (pack.rallies[o.rally[0]] || { hits: [] }).hits[o.rally[1]]) || null;
    const gap = linked ? VB.importer.clockGap(pack.rallies.flatMap((r) => r.hits.filter((x) => x.skill === 'A' && x.t != null)), m.attacks) : null;
    // How far the film is from the file, at every swing that was here. Exact where the old file's own time is known.
    const off = all.map(([o, k]) => { const x = hit(o); return { k, videoId: o.videoId, set: fresh[k].set, sure: !!(x && x.t != null && gap != null), by: x && x.t != null && gap != null ? o.t - x.t - gap : o.t - file[k] }; });
    // Tagged by hand, or in whole seconds, each one is a little off on its own, and its neighbours say better.
    off.forEach((x, i) => { if (x.sure || kind === 'xml') { x.at = x.by; return; } const v = mid(off.slice(Math.max(0, i - 5), i + 6).filter((y) => y.videoId === x.videoId).map((y) => y.by)); x.at = Math.abs(v - x.by) > 2 ? x.by : v; });
    const film = off.length >= Math.min(3, fresh.length);
    if (film) {
      let j = 0;
      fresh.forEach((a, k) => {
        while (j + 1 < off.length && off[j + 1].k <= k) j++;
        const near = [off[j], off[j + 1]].filter((x) => x && x.set === a.set).sort((x, y) => Math.abs(x.k - k) - Math.abs(y.k - k))[0] || off[j];
        Object.assign(a, { t: r2(file[k] + near.at), videoId: near.videoId });
      });
    }

    /* what the coach gave each swing, and its id */
    const taken = new Set(all.map(([o]) => o.id));
    const ids = new Set([...old.map((a) => a.id), ...taken]);
    let n = 0;
    fresh.forEach((a, k) => {
      const o = by.get(k);
      if (!o) { do { n++; a.id = `${matchId}-i${String(n).padStart(4, '0')}`; } while (ids.has(a.id)); return; }
      a.id = o.id;
      if (film && o.contactFix) a.contactFix = r3(o.t + o.contactFix - a.t);
      if (film && o.steps) a.steps = o.steps; // seconds of the film
      if (film && o.blockAt) a.blockAt = o.blockAt;
      if (o.path.length > 1) Object.assign(a, { path: o.path, contact: null, land: o.land });
    });
    return { n: pairs.length, own: mine.length, gone: theirs.filter((a) => !taken.has(a.id)).map((a) => a.id), film };
  }

  // Film that was lined up by whole seconds can be half a second out: the film room asks about it once more.
  const lookAgain = (match) => { match.lineup = [...new Set([...(match.lineup || []), ...match.videos.filter((v) => !v.pending).map((v) => v.id)])]; };

  /* Where team A started set 1, read back from attacks that are in. */
  function sideOf(attacks, bestOf) {
    const votes = {};
    for (const a of attacks) {
      const swapped = (a.set - 1 + (a.set === bestOf && Math.max(a.scoreA, a.scoreB) >= 8 ? 1 : 0)) % 2;
      const s = (a.team === 'B') !== (swapped === 1) ? VB.rally.flipSide(a.from) : a.from;
      votes[s] = (votes[s] || 0) + 1;
    }
    return (Object.entries(votes).sort((x, y) => y[1] - x[1])[0] || [null])[0];
  }

  /* An attack seen from the other bench: the file calls the coach's team 2 its team 1. */
  function swapped(a) {
    const b = { ...a, team: flip(a.team), scoreA: a.scoreB, scoreB: a.scoreA, rotA: a.rotB, rotB: a.rotA };
    if (a.serve) b.serve = flip(a.serve);
    return b;
  }

  VB.statfiles = { KINDS, of, missing, sharp, pair, alike, timesOf, addTimes, keepTimes, takeOver, lookAgain, sideOf, swapped };
})(typeof window !== 'undefined' ? window : globalThis);
