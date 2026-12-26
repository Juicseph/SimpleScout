/*
 * How a team gets beat: what the other side did in the sets it lost, next to the sets it won, and what went wrong on its own side.
 * Pure functions over the rows the other pages use, so that everything here can be watched.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = () => VB.stats;
  const T = () => VB.touches;
  const pct = (v) => Math.round(v * 100) + '%';
  const eff = (v) => VB.stats.eff(v);
  const two = (v) => v.toFixed(2);

  const WORTH = { kill: 1, error: -1, blocked: -1, dug: 0 };
  const LANE = { left: 'on the left', middle: 'in the middle', right: 'on the right', back: 'from the back row' };
  const ZONE = { 1: 'zone 1, right back', 2: 'zone 2, right front', 3: 'zone 3, middle front', 4: 'zone 4, left front', 5: 'zone 5, left back', 6: 'zone 6, middle back', 7: 'zone 7, left side', 8: 'zone 8, center', 9: 'zone 9, right side' };
  const yes = (v) => (v ? 1 : 0);

  /*
   * What is compared. side: 'them' for the winners, 'us' for the team itself. of(d): the rows it is an average over. val: each
   * row's part in it. bad: 1 when more of it hurts the team, -1 when less does, 0 for a habit that is neither.
   * show: the rows worth watching, when not all of them.
   */
  function measures(d) {
    const out = [
      { id: 'hit', side: 'them', label: 'Hit for a better number', noun: 'Their hitting', fmt: eff, bad: 1, of: (x) => x.faced, val: (r) => WORTH[r.result], show: (r) => r.result === 'kill', base: 'hit' },
      { id: 'first', side: 'them', label: 'Killed more on first ball', noun: 'Their first-ball kill %', fmt: pct, bad: 1, of: (x) => x.faced.filter((r) => r.phase === 'first'), val: (r) => yes(r.result === 'kill'), show: (r) => r.result === 'kill', base: 'first' },
      { id: 'trans', side: 'them', label: 'Killed more in transition', noun: 'Their transition kill %', fmt: pct, bad: 1, of: (x) => x.faced.filter((r) => r.phase === 'trans'), val: (r) => yes(r.result === 'kill'), show: (r) => r.result === 'kill', base: 'trans' },
      { id: 'miss', side: 'them', label: 'Made fewer hitting errors', noun: 'Their hitting errors', fmt: pct, bad: -1, of: (x) => x.faced, val: (r) => yes(WORTH[r.result] < 0), base: 'miss' },
      { id: 'ace', side: 'them', label: 'Served more aces', noun: 'Their aces', fmt: pct, bad: 1, of: (x) => x.theirServes, val: (r) => yes(r.ace), show: (r) => r.ace, base: 'ace' },
      { id: 'fault', side: 'them', label: 'Missed fewer serves', noun: 'Their missed serves', fmt: pct, bad: -1, of: (x) => x.theirServes, val: (r) => yes(r.err), base: 'fault' },
      { id: 'short', side: 'them', label: 'Served short more', noun: 'Their short serves', fmt: pct, bad: 0, of: (x) => x.theirServes.filter((r) => r.zone && r.zone !== 'out' && r.zone !== 'net'), val: (r) => yes([2, 3, 4].includes(+r.zone)), show: (r) => [2, 3, 4].includes(+r.zone) },
      { id: 'dig', side: 'them', label: 'Kept up more swings', noun: 'Swings they kept up', fmt: pct, bad: 1, of: (x) => x.own, val: (r) => yes(r.result === 'dug'), show: (r) => r.result === 'dug' },
      { id: 'stuff', side: 'them', label: 'Blocked more swings', noun: 'Swings they stuffed', fmt: pct, bad: 1, of: (x) => x.own, val: (r) => yes(r.result === 'blocked'), show: (r) => r.result === 'blocked' },
      { id: 'soft', side: 'them', label: 'Tipped and rolled more', noun: 'Their tips and rolls', fmt: pct, bad: 0, of: (x) => x.faced.filter((r) => r.shotGroup), val: (r) => yes(r.shotGroup === 'off'), show: (r) => r.shotGroup === 'off' },
      { id: 'hard', side: 'them', label: 'Swung hard more', noun: 'Their hard swings', fmt: pct, bad: 0, of: (x) => x.faced.filter((r) => r.shotGroup), val: (r) => yes(r.shotGroup !== 'off'), show: (r) => r.shotGroup !== 'off' },
      { id: 'line', side: 'them', label: 'Hit line more', noun: 'Their line shots', fmt: pct, bad: 0, of: (x) => x.faced.filter((r) => r.shotGroup === 'line' || r.shotGroup === 'cross'), val: (r) => yes(r.shotGroup === 'line'), show: (r) => r.shotGroup === 'line' },
      { id: 'cross', side: 'them', label: 'Hit cross more', noun: 'Their cross shots', fmt: pct, bad: 0, of: (x) => x.faced.filter((r) => r.shotGroup === 'line' || r.shotGroup === 'cross'), val: (r) => yes(r.shotGroup === 'cross'), show: (r) => r.shotGroup === 'cross' },
      ...Object.entries(LANE).map(([l, say]) => ({ id: 'lane-' + l, side: 'them', label: `Attacked more ${say}`, noun: `Their attacks ${say}`, fmt: pct, bad: 0, of: (x) => x.faced.filter((r) => r.lane), val: (r) => yes(r.lane === l), show: (r) => r.lane === l })),
      ...Object.entries(ZONE).map(([z, say]) => ({ id: 'zone-' + z, side: 'them', label: `Hit more to ${say}`, noun: `Their balls to zone ${z}`, fmt: pct, bad: 0, of: (x) => x.faced.filter((r) => /^[1-9]$/.test(String(r.zone9))), val: (r) => yes(String(r.zone9) === z), show: (r) => String(r.zone9) === z })),

      { id: 'own-hit', side: 'us', label: 'Hit worse', noun: 'Hitting', fmt: eff, bad: -1, of: (x) => x.own, val: (r) => WORTH[r.result], show: (r) => WORTH[r.result] < 0, base: 'hit' },
      { id: 'own-first', side: 'us', label: 'Killed less on first ball', noun: 'First-ball kill %', fmt: pct, bad: -1, of: (x) => x.own.filter((r) => r.phase === 'first'), val: (r) => yes(r.result === 'kill'), show: (r) => r.result !== 'kill', base: 'first' },
      { id: 'own-trans', side: 'us', label: 'Killed less in transition', noun: 'Transition kill %', fmt: pct, bad: -1, of: (x) => x.own.filter((r) => r.phase === 'trans'), val: (r) => yes(r.result === 'kill'), show: (r) => r.result !== 'kill', base: 'trans' },
      { id: 'own-error', side: 'us', label: 'Hit more balls out or into the net', noun: 'Swings out or in the net', fmt: pct, bad: 1, of: (x) => x.own, val: (r) => yes(r.result === 'error'), show: (r) => r.result === 'error' },
      { id: 'own-pass', side: 'us', label: 'Passed worse', noun: 'Pass average', fmt: two, bad: -1, of: (x) => x.passes, val: (r) => r.pass, show: (r) => r.pass <= 1, base: 'pass' },
      { id: 'own-fault', side: 'us', label: 'Missed more serves', noun: 'Missed serves', fmt: pct, bad: 1, of: (x) => x.serves, val: (r) => yes(r.err), show: (r) => r.err, base: 'fault' },
      { id: 'own-ace', side: 'us', label: 'Served fewer aces', noun: 'Aces', fmt: pct, bad: -1, of: (x) => x.serves, val: (r) => yes(r.ace), base: 'ace' },
      { id: 'own-dig', side: 'us', label: 'Let more balls drop', noun: 'Digs kept up', fmt: pct, bad: -1, of: (x) => x.digs, val: (r) => yes(r.up), show: (r) => !r.up, base: 'dig' },
      { id: 'own-mid', side: 'us', label: 'Set the middle less', noun: 'Sets to the middle', fmt: pct, bad: -1, of: (x) => x.own.filter((r) => r.lane && r.type !== 'Dump'), val: (r) => yes(r.lane === 'middle'), show: (r) => r.lane === 'middle' },
      { id: 'own-soft', side: 'us', label: 'Tipped and rolled more', noun: 'Tips and rolls', fmt: pct, bad: 1, of: (x) => x.own.filter((r) => r.shotGroup), val: (r) => yes(r.shotGroup === 'off'), show: (r) => r.shotGroup === 'off' },
    ];
    // One line for each passer and hitter who was in both kinds of set.
    const often = (rows, least) => S().mix(rows, (r) => r.num).filter((m) => m.n >= least).map((m) => m.id);
    for (const n of often(d.passes, 15)) {
      out.push({ id: 'at-' + n, side: 'them', label: `Served #${n} more`, noun: `Serves passed by #${n}`, num: n, fmt: pct, bad: 0, of: (x) => x.passes, val: (r) => yes(r.num === n), show: (r) => r.num === n });
      out.push({ id: 'pass-' + n, side: 'us', label: `#${n} passed worse`, noun: `#${n}’s pass average`, num: n, fmt: two, bad: -1, of: (x) => x.passes.filter((r) => r.num === n), val: (r) => r.pass, show: (r) => r.pass <= 1 });
    }
    for (const n of often(d.own, 15)) out.push({ id: 'hit-' + n, side: 'us', label: `#${n} hit worse`, noun: `#${n}’s hitting`, num: n, fmt: eff, bad: -1, of: (x) => x.own.filter((r) => r.num === n), val: (r) => WORTH[r.result], show: (r) => WORTH[r.result] < 0 });
    return out;
  }

  /* touches: every touch of the matches, both teams. swings: every attack row, both teams. */
  function read(touches, swings, teamId) {
    const real = swings.filter((r) => r.result in WORTH);
    const mine = touches.filter((r) => r.teamId === teamId);
    const theirs = touches.filter((r) => r.teamId !== teamId);
    return {
      own: real.filter((r) => r.teamId === teamId), faced: real.filter((r) => r.teamId !== teamId), points: VB.points.list(touches, teamId),
      passes: T().passes(mine).filter((r) => r.pass != null), serves: T().serves(mine), theirServes: T().serves(theirs), digs: T().digs(mine).filter((r) => !r.cover),
    };
  }
  const only = (d, keep) => Object.fromEntries(Object.entries(d).map(([k, rows]) => [k, rows.filter(keep)]));
  const at = (r) => `${r.m.id}|${r.set}`;

  /* The finished sets of a team: { key, m, set, us, them, won }, latest match first. scoresOf(match): its sets, from VB.points.sets. */
  function sets(matches, scoresOf, teamId) {
    return matches.flatMap((m) => scoresOf(m).filter((s) => s.over).map((s) => {
      const [us, them] = m.teamA === teamId ? [s.a, s.b] : [s.b, s.a];
      return { key: `${m.id}|${s.set}`, m, set: s.set, us, them, won: us > them };
    }));
  }

  const FEW = 12; // rows on either side below which nothing is said
  const stat = (rows, val) => { const v = rows.map(val); const m = v.reduce((a, b) => a + b, 0) / v.length; return { n: v.length, m, v: v.length > 1 ? v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) : 0 }; };
  /*
   * Lost against won. base(key): { v, sd, n } for everyone, used where the team won no set to compare with.
   * z above 0: more of it in the sets they lost. For what hurts, z says so when `harm` is above 0.
   */
  function compare(d, lost, won, base, few = FEW) {
    const [inLost, inWon] = [new Set(lost.map((s) => s.key)), new Set(won.map((s) => s.key))];
    const [L, W] = [only(d, (r) => inLost.has(at(r))), only(d, (r) => inWon.has(at(r)))];
    const out = [];
    for (const x of measures(d)) {
      const rows = x.of(L);
      if (rows.length < few) continue;
      const a = stat(rows, x.val);
      const other = x.of(W);
      let b = null;
      let z = 0;
      if (other.length >= FEW) {
        b = stat(other, x.val);
        const v = (a.v * (a.n - 1) + b.v * (b.n - 1)) / (a.n + b.n - 2);
        z = v > 0 ? (a.m - b.m) / Math.sqrt(v * (1 / a.n + 1 / b.n)) : 0;
      } else if (x.base && !won.length) {
        const g = base && base(x.base);
        if (!g || !g.n || !g.sd) continue;
        b = { m: g.v, n: g.n, all: true };
        z = (a.m - b.m) / (g.sd / Math.sqrt(a.n));
      } else continue;
      out.push({ ...x, lost: a.m, n: a.n, won: b.m, m: b.n, all: !!b.all, z, harm: x.bad ? x.bad * z : z, rows: x.show ? rows.filter(x.show) : rows });
    }
    return out;
  }

  /*
   * What stands out, most certain first. Everything compared is counted, because with 40 comparisons a couple look
   * large by luck. sure: too far apart for that, even so.
   */
  function reasons(list) {
    const bar = Math.max(2.4, Math.sqrt(2 * Math.log(Math.max(2, list.length)))); // the largest of so many by luck alone
    return list.filter((x) => x.harm >= 1.3).map((x) => ({ ...x, sure: x.harm >= bar })).sort((a, b) => b.harm - a.harm);
  }

  /* For one lost set: what was furthest from the sets they won. Only the plain numbers, since one set says little about habits. */
  function one(d, set, won, base) {
    return compare(d, [set], won, base, 6).filter((x) => x.bad && !x.num && x.harm >= 0.8 && !['miss', 'fault', 'own-ace', 'own-mid', 'dig'].includes(x.id)).sort((a, b) => b.harm - a.harm)
      .filter((x, i, l) => !l.slice(0, i).some((y) => FAMILY[y.id] && FAMILY[y.id] === FAMILY[x.id])).slice(0, 3);
  }
  const FAMILY = { hit: 'them', first: 'them', trans: 'them', 'own-hit': 'us', 'own-first': 'us', 'own-trans': 'us', 'own-error': 'us', stuff: 'us', ace: 'pass', 'own-pass': 'pass' };

  VB.beaten = { read, sets, compare, reasons, one, measures };
})(typeof window !== 'undefined' ? window : globalThis);
