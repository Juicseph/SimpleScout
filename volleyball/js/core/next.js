/*
 * What comes next: a hitter's next swing after a kill, a dig, a block or an error, and whether the next set goes back to them.
 * Everything is held against the same hitters' own swings, or against how often they are set in that rotation, so a hitter
 * who always tips does not look like someone who tips because of the block.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = VB.stats;
  const AFTER = [{ id: 'kill', label: 'After a kill' }, { id: 'dug', label: 'After being dug' }, { id: 'blocked', label: 'After being blocked' }, { id: 'error', label: 'After an error' }];
  const SETS = [{ id: 'kill', label: 'After a kill' }, { id: 'dug', label: 'After being dug' }, { id: 'miss', label: 'After an error or block' }];
  const aimed = (r) => r.shotGroup && r.shotGroup !== 'hard'; // "hard" only says that nobody noted the direction
  const same = (r) => r.m.id + '|' + r.teamId + '|' + r.num;
  // Under 2 it is what luck does all the time.
  const SURE = 2;
  // This page compares about forty things, so one or two of them pass 2 by luck alone. Over 3 that hardly happens.
  const LUCK = 3;

  // Every swing with the same hitter's swing before it, in the same match.
  function swings(rows) {
    const out = [];
    for (const list of S.groupBy(rows.filter((r) => r.num && r.result), same).values()) {
      const seq = list.slice().sort(S.order);
      for (let i = 1; i < seq.length; i++) out.push({ prev: seq[i - 1], cur: seq[i] });
    }
    return out;
  }

  // k of n against chances q, one for each: how many were due, and how far off that it is.
  const odds = (list) => {
    const due = list.reduce((n, x) => n + x.q, 0);
    const v = list.reduce((n, x) => n + x.q * (1 - x.q), 0);
    const hit = list.filter((x) => x.hit);
    return { k: hit.length, n: list.length, due, v, z: v > 0 ? (hit.length - due) / Math.sqrt(v) : 0, rows: hit.map((x) => x.cur) };
  };

  const DOES = [
    { id: 'off', say: 'tip or roll', of: (r) => r.shotGroup, is: (r) => r.shotGroup === 'off' },
    { id: 'line', say: 'go line', of: aimed, is: (r) => r.shotGroup === 'line' },
    { id: 'cross', say: 'go cross', of: aimed, is: (r) => r.shotGroup === 'cross' },
    { id: 'kill', say: 'get a kill', of: () => true, is: (r) => r.result === 'kill' },
    { id: 'lost', say: 'miss or get blocked', of: () => true, is: (r) => r.result === 'error' || r.result === 'blocked' },
  ];

  /* The next swing by what happened on the last one: { id, label, n, rows, does: { off: {k, n, due, z, rows}, … }, again }. */
  function hitters(rows) {
    const pairs = swings(rows);
    const own = S.groupBy(rows.filter((r) => r.num && aimed(r)), same);
    return AFTER.map((a) => {
      const mine = pairs.filter((x) => x.prev.result === a.id);
      const next = new Set(mine.map((x) => x.cur));
      const does = {};
      for (const d of DOES) {
        const known = rows.filter((r) => r.num && r.result && d.of(r));
        const got = [...next].filter((r) => d.of(r));
        const w = S.within(known, (r) => next.has(r), d.is, same);
        does[d.id] = { k: got.filter(d.is).length, n: got.length, due: w.n ? (w.due / w.n) * got.length : null, z: w.z, rows: got.filter(d.is) };
      }
      const again = odds(mine.filter((x) => aimed(x.prev) && aimed(x.cur)).map(({ prev, cur }) => {
        const rest = own.get(same(cur)).filter((r) => r !== prev);
        return { cur, hit: prev.shotGroup === cur.shotGroup, q: rest.length ? rest.filter((r) => r.shotGroup === prev.shotGroup).length / rest.length : 0 };
      }));
      return { ...a, n: mine.length, rows: mine.map((x) => x.cur), does, again };
    });
  }

  /*
   * The team's next set after a hitter's swing: is it theirs again? The chance is how often that hitter is set in the same
   * rotation, because a hitter who just rotated to the back row is not being passed over.
   */
  const FEW = 5;
  function chance(rows) {
    const spot = S.groupBy(rows.filter((r) => r.num), (r) => r.m.id + '|' + r.teamId + '|' + r.rot);
    const all = S.groupBy(rows.filter((r) => r.num), (r) => r.m.id + '|' + r.teamId);
    // The swing before is the one thing known to be theirs, so it is left out. All the others are as likely to be this one.
    return (num, cur, prev) => {
      const near = (spot.get(cur.m.id + '|' + cur.teamId + '|' + cur.rot) || []).filter((r) => r !== prev);
      const pool = cur.rot && near.length >= FEW ? near : all.get(cur.m.id + '|' + cur.teamId).filter((r) => r !== prev);
      return pool.length ? pool.filter((r) => r.num === num).length / pool.length : 0;
    };
  }
  // The same three rows for any hitter `to`, or for the one who just swung.
  function setter(rows, { from = '', to = '' } = {}) {
    const back = S.goBack(rows);
    const q = chance(rows);
    return SETS.map((a) => ({ ...a, ...odds(back[a.id].filter((x) => !from || x.prev.num === from).map(({ prev, cur }) => ({ cur, hit: cur.num === (to || prev.num), q: q(to || prev.num, cur, prev) }))) }));
  }

  /* What is not just as usual, surest first: { cond, outcome, k, n, base, z, rows }. name(num) words a hitter. */
  function stands(rows, { from = '', name = String, least = 6 } = {}) {
    const out = [];
    const add = (cond, outcome, x) => { if (x.n >= least && x.due != null && Math.abs(x.z) >= SURE) out.push({ cond, outcome, k: x.k, n: x.n, base: x.due / x.n, z: x.z, rows: x.rows }); };
    for (const a of hitters(from ? rows.filter((r) => r.num === from) : rows)) {
      for (const d of DOES) add(a.label, `the next swing: ${d.say}`, a.does[d.id]);
      add(a.label, 'the same shot again', a.again);
    }
    const one = (from ? [from] : [...S.groupBy(rows, (r) => r.num).keys()]);
    if (!from) for (const a of setter(rows)) add(a.label, 'the next set goes back to them', a);
    for (const num of one) for (const a of setter(rows, { from: num })) add(`${a.label.replace('After ', `After ${name(num)}’s `).replace('’s being', ' is').replace('’s a kill', '’s kill').replace('’s an error', '’s error')}`, 'the next set goes back to them', a);
    return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
  }

  VB.next = { LUCK, AFTER, SETS, swings, odds, hitters, setter, stands };
})(typeof window !== 'undefined' ? window : globalThis);
