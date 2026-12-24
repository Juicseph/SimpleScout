/*
 * Two line-ups against each other: who ends up in front of whom from each starting rotation, who to serve,
 * and the first-ball plays a team runs most. Pure functions.
 *
 * A six is six numbers by position, 1 to 6. A rotation is the position the setter is in: 1, 6, 5, 4, 3, 2.
 * A line-up is { by: { 1: six, 6: six, ... }, posOf }: one six for each rotation, because a team running a 6-2,
 * or subbing for its setter in front, does not simply turn.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const { chart, touches: T } = VB;
  const ORDER = [1, 6, 5, 4, 3, 2];
  const at = (rot, n) => ORDER[(((ORDER.indexOf(rot) + n) % 6) + 6) % 6]; // n rotations later
  const steps = (from, to) => (((ORDER.indexOf(to) - ORDER.indexOf(from)) % 6) + 6) % 6;
  const other = { left: 'right', right: 'left', middle: 'middle' };

  /* The same six, moved to another rotation. */
  const turnTo = (six, from, to) => chart.turn(six, steps(from, to));
  /* A six for every rotation, from the ones that are known. A missing one is the nearest known one, turned. */
  function fill(known) {
    const have = ORDER.filter((r) => known[r]);
    return Object.fromEntries(ORDER.map((r) => { const near = have.slice().sort((a, b) => Math.min(steps(a, r), steps(r, a)) - Math.min(steps(b, r), steps(r, b)))[0]; return [r, known[r] || turnTo(known[near], near, r)]; }));
  }

  /*
   * The front row once players have switched to where they play: outsides left, middles in the middle,
   * setter and opposite right. Anyone whose position is not known, or taken, stays nearest to where they stand.
   */
  function front(six, posOf) {
    const spots = { left: null, middle: null, right: null };
    const want = { OH: 'left', MB: 'middle', OPP: 'right', S: 'right' };
    const three = [[4, 'left'], [3, 'middle'], [2, 'right']].map(([z, near]) => ({ num: six[z - 1], near }));
    const rest = [];
    for (const p of three) { const w = want[posOf(p.num)]; if (w && !spots[w]) spots[w] = p.num; else rest.push(p); }
    for (const p of rest) { const k = !spots[p.near] ? p.near : ['left', 'middle', 'right'].find((x) => !spots[x]); spots[k] = p.num; }
    return spots;
  }
  const laneOf = (spots, num) => Object.keys(spots).find((k) => spots[k] === num) || null;
  /* The blockers in front of a hitter: the one straight across, and the middle closing. */
  function facing(blockSpots, lane) {
    return lane === 'middle' ? [blockSpots.middle] : [blockSpots[other[lane]], blockSpots.middle];
  }

  /*
   * How many rallies of a 25-point set each pairing is expected to last. Teams turn when they win the serve back,
   * so pairing k while we serve is our k-th rotation against their k-th, and only the starting gap can change who meets whom.
   * soUs, soThem: how often each side sides out. Returns { us: [6], them: [6] } by who serves, in our own order from the start.
   */
  function visits({ weServe, soUs = 0.6, soThem = 0.6, to = 25 }) {
    const out = { us: Array(6).fill(0), them: Array(6).fill(0) };
    let now = new Map([[`0,0,${weServe ? 1 : 0},0`, 1]]); // our points, theirs, we serve, how often we have turned
    for (let n = 0; n < to * 2 + 20 && now.size; n++) {
      const next = new Map();
      const add = (k, p) => next.set(k, (next.get(k) || 0) + p);
      for (const [key, p] of now) {
        const [a, b, s, x] = key.split(',').map(Number);
        out[s ? 'us' : 'them'][x] += p;
        const win = s ? 1 - soThem : soUs;
        for (const [won, q] of [[1, win], [0, 1 - win]]) {
          const [c, d] = [a + won, b + 1 - won];
          if (Math.max(c, d) >= to && Math.abs(c - d) >= 2) continue;
          add([c, d, won, (x + (won && !s ? 1 : 0)) % 6].join(), p * q);
        }
      }
      now = next;
    }
    return out;
  }

  /*
   * The twelve pairings of a set, six on each serve. them.rot at our turn x: serving first, they have turned as often as
   * us while we serve and once more while they serve. Receiving first, they are one behind while we serve.
   */
  function pairings(start, themStart, weServe) {
    const lag = weServe ? 0 : -1;
    return ['us', 'them'].flatMap((serve) => ORDER.map((_, x) => ({ serve, x, us: at(start, x), them: at(themStart, x + lag + (serve === 'them' ? 1 : 0)) })));
  }

  /*
   * One starting rotation scored. us, them: line-ups. target: their hitter. picks: our blockers to have in front of
   * them. avoid: { hitter, blocker }: our hitter and the blocker of theirs we would rather not see there.
   * share: of the rallies with the target up front, how many have one of our picks in front of them.
   */
  function evaluate({ us, them, start, themStart, weServe, so, target, picks, avoid }) {
    const w = visits({ weServe, ...so });
    const rows = pairings(start, themStart, weServe).map((p) => {
      const [mine, theirs] = [front(us.by[p.us], us.posOf), front(them.by[p.them], them.posOf)];
      const lane = target ? laneOf(theirs, target) : null;
      const inFront = lane ? facing(mine, lane) : [];
      const own = avoid && avoid.hitter ? laneOf(mine, avoid.hitter) : null;
      const against = own ? facing(theirs, own) : [];
      return { ...p, weight: w[p.serve][p.x], mine, theirs, lane, inFront, good: inFront.filter((n) => picks.includes(n)).length, own, against, bad: !!own && !!avoid.blocker && against.includes(avoid.blocker) };
    });
    const sum = (list, f) => list.reduce((n, r) => n + r.weight * f(r), 0);
    const up = rows.filter((r) => r.lane);
    const ours = rows.filter((r) => r.own);
    const all = sum(up, () => 1);
    return {
      start, rows, rallies: all,
      share: all ? sum(up, (r) => (r.good ? 1 : 0)) / all : null, both: all ? sum(up, (r) => (r.good > 1 ? 1 : 0)) / all : null, mean: all ? sum(up, (r) => r.good) / all : null,
      trouble: ours.length ? sum(ours, (r) => (r.bad ? 1 : 0)) / sum(ours, () => 1) : null,
    };
  }
  /* All six starts, best first. More of the picks in front of their hitter wins; seeing less of their blocker breaks ties. */
  function rank(o) {
    const near = (x) => Math.round((x || 0) * 50);
    return ORDER.map((start) => evaluate({ ...o, start })).sort((a, b) => near(b.mean) - near(a.mean) || near(a.trouble) - near(b.trouble) || ORDER.indexOf(a.start) - ORDER.indexOf(b.start));
  }

  /* ---------- from the film ---------- */
  /* The six a team used most in each rotation, and the rotation it starts sets in. n and of: rallies with that six, and in all. */
  function usual(points) {
    const seen = {};
    for (const r of points) {
      if (!r.rot || !chart.full(r.six)) continue;
      const m = (seen[r.rot] = seen[r.rot] || new Map());
      m.set(r.six.join(), (m.get(r.six.join()) || 0) + 1);
    }
    const known = {};
    const n = {};
    const of = {};
    for (const rot of Object.keys(seen)) {
      const [top] = [...seen[rot]].sort((a, b) => b[1] - a[1]);
      known[rot] = top[0].split(',');
      n[rot] = top[1];
      of[rot] = [...seen[rot].values()].reduce((q, x) => q + x, 0);
    }
    if (!Object.keys(known).length) return null;
    const first = points.filter((r, i) => r.rot && r.own + r.opp === 0 && (!i || points[i - 1].m !== r.m || points[i - 1].set !== r.set));
    const s = new Map();
    first.forEach((r) => s.set(r.rot, (s.get(r.rot) || 0) + 1));
    const [st] = [...s].sort((a, b) => b[1] - a[1]);
    return { by: fill(known), n, of, start: st ? st[0] : 1, startN: st ? st[1] : 0, sets: first.length };
  }

  /* Blocks by each player: how many of the other side's attacks they were up front for, and what they did with them. */
  function blockers(rows, teamId) {
    const out = new Map();
    const get = (n) => { if (!out.has(n)) out.set(n, { num: n, faced: 0, stuffs: 0, touches: 0, rows: [] }); return out.get(n); };
    const seen = new Set();
    for (const r of rows) {
      const k = r.m.id + ':' + r.ri;
      if (seen.has(k)) continue;
      seen.add(k);
      const t = r.m.teamA === teamId ? 'A' : r.m.teamB === teamId ? 'B' : null;
      const six = t && r.R.six && r.R.six[t];
      if (!chart.full(six)) continue;
      const n = r.R.hits.filter((h) => h.skill === 'A' && h.team !== t).length;
      for (const z of [2, 3, 4]) get(six[z - 1]).faced += n;
    }
    for (const b of T.blocks(rows)) if (b.teamId === teamId && b.num && out.has(b.num)) { const q = get(b.num); q.touches++; if (b.fate === 'stuff') q.stuffs++; q.rows.push(b); }
    const list = [...out.values()].filter((q) => q.faced);
    const total = list.reduce((s, q) => ({ f: s.f + q.faced, v: s.v + worth(q) }), { f: 0, v: 0 });
    const avg = total.f ? total.v / total.f : 0;
    // Few attacks faced: lean on the team's average, as if everyone had also faced 60 ordinary ones.
    return list.map((q) => ({ ...q, rate: (worth(q) + avg * 60) / (q.faced + 60) })).sort((a, b) => b.rate - a.rate || b.faced - a.faced);
  }
  const worth = (q) => q.stuffs + 0.4 * (q.touches - q.stuffs); // a touch that slows the ball down is worth something, a stuff is a point

  /*
   * Who to put in front of a hitter to begin with: the best blockers who can meet them there. Two who are never there
   * together take turns in one spot, so picking both would make every start look the same.
   */
  function suggest(us, target, them, list) {
    const lanes = new Set(ORDER.map((r) => laneOf(front(them.by[r], them.posOf), target)).filter(Boolean));
    const there = ORDER.flatMap((r) => [...lanes].map((k) => facing(front(us.by[r], us.posOf), k)));
    const out = [];
    for (const { num } of list) if (there.some((f) => f.includes(num)) && out.every((n) => there.some((f) => f.includes(n) && f.includes(num)))) out.push(num);
    return out.slice(0, 2);
  }

  /*
   * Who to serve in one of their rotations: the weakest passer among those who really pass there.
   * Averages lean on the team's own when there are few passes. clear: the next one up is better by more than luck would explain.
   */
  const LEAN = 8;
  function passers(passRows) {
    const rows = passRows.filter((r) => r.pass != null && r.num);
    const team = T.mean(rows.map((r) => r.pass));
    const by = new Map();
    rows.forEach((r) => by.set(r.num, [...(by.get(r.num) || []), r]));
    return { team, list: [...by].map(([num, rs]) => ({ num, rows: rs, n: rs.length, raw: T.mean(rs.map((r) => r.pass)), avg: (rs.reduce((n, r) => n + r.pass, 0) + team * LEAN) / (rs.length + LEAN) })) };
  }
  function serveAt(P, rot) {
    const here = P.list.map((p) => ({ ...p, here: p.rows.filter((r) => r.rot === rot) })).filter((p) => p.here.length);
    const total = here.reduce((n, p) => n + p.here.length, 0);
    const real = here.filter((p) => p.here.length >= Math.max(2, total * 0.12)).sort((a, b) => a.avg - b.avg);
    if (!real.length) return { total, best: null, list: [] };
    const [best, next] = real;
    const luck = next ? Math.sqrt(0.9 / best.n + 0.9 / next.n) : Infinity; // passes spread about 0.95 either way
    const spots = best.here.map((r) => r.spot).filter(Boolean);
    const mid = (i) => T.quantile(spots.map((p) => p[i]), 0.5);
    return { total, best, next: next || null, clear: !!next && best.n >= 8 && next.raw - best.raw > 1.65 * luck, spot: spots.length > 1 ? [mid(0), mid(1)] : null, list: real };
  }

  /* First-ball plays: the same hitter on the same set, most often first. */
  function plays(rows, { rot = null, good = false } = {}) {
    const use = rows.filter((r) => r.phase === 'first' && r.num && r.a.type && (!rot || r.rot === rot) && (!good || r.a.pass >= 2));
    const by = new Map();
    use.forEach((r) => { const k = r.num + '|' + r.a.type; by.set(k, [...(by.get(k) || []), r]); });
    return { of: use.length, list: [...by].map(([k, rs]) => ({ num: k.split('|')[0], type: k.split('|')[1], rows: rs, n: rs.length, kills: rs.filter((r) => r.result === 'kill').length })).sort((a, b) => b.n - a.n || b.kills - a.kills) };
  }

  VB.matchup = { ORDER, at, steps, turnTo, fill, front, laneOf, facing, visits, pairings, evaluate, rank, usual, blockers, suggest, passers, serveAt, plays };
})(typeof window !== 'undefined' ? window : globalThis);
