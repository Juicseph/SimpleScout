/* Every number in the reports comes from here. Pure functions over tagged attacks. */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const G = VB.geo;

  const STAGES = [
    { id: 'early', label: 'Early', hint: 'Before 10' },
    { id: 'middle', label: 'Middle', hint: '10 to 19' },
    { id: 'late', label: 'Late', hint: '20 and up' },
  ];

  // Stage of the set by the leading score. A deciding set to 15 uses 5 and 10.
  function stageOf(hi, target) {
    const [mid, late] = target === 15 ? [5, 10] : [10, 20];
    return hi >= late ? 'late' : hi >= mid ? 'middle' : 'early';
  }

  // Attach everything the reports group by, so grouping is a plain key lookup.
  function enrich(attack, match, setTypes) {
    const us = attack.team === 'A';
    const own = us ? attack.scoreA : attack.scoreB;
    const opp = us ? attack.scoreB : attack.scoreA;
    const hi = Math.max(own, opp);
    const type = setTypes.find((t) => t.id === attack.type);
    const contact = G.contactOf(attack);
    const group = VB.SHOT_GROUPS.find((g) => g.shots.includes(attack.shot));
    return {
      a: attack, m: match, id: attack.id,
      teamId: us ? match.teamA : match.teamB,
      num: attack.num, pos: attack.pos, type: attack.type, shot: attack.shot, result: attack.result,
      pass: attack.pass, setter: attack.setter, rot: attack.rot, set: attack.set,
      own, opp, margin: own - opp,
      stage: stageOf(hi, VB.rally.setTarget(attack.set, match.bestOf)),
      shotGroup: group ? group.id : null,
      lane: (type && type.lane) || G.contactLane(contact),
      contact, zone9: G.landingZone(attack.land, 9), zone6: G.landingZone(attack.land, 6),
    };
  }

  /*
   * Kill % = kills / attempts.
   * Hitting efficiency = (kills - errors) / attempts, where being blocked for a
   * point counts as an error. Attacks saved without a result are not attempts.
   */
  function summary(rows) {
    const c = { kill: 0, error: 0, blocked: 0, dug: 0 };
    for (const r of rows) if (r.result in c) c[r.result]++;
    const ta = c.kill + c.error + c.blocked + c.dug;
    const errs = c.error + c.blocked;
    return {
      n: rows.length, ta, k: c.kill, e: c.error, b: c.blocked, d: c.dug, errs,
      killPct: ta ? c.kill / ta : null,
      errPct: ta ? errs / ta : null,
      eff: ta ? (c.kill - errs) / ta : null,
    };
  }

  function groupBy(rows, key) {
    const m = new Map();
    for (const r of rows) {
      const k = key(r);
      if (k == null || k === '') continue;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r);
    }
    return m;
  }

  function mix(rows, key) {
    const known = rows.filter((r) => key(r) != null);
    const g = groupBy(known, key);
    return [...g].map(([id, rs]) => ({ id, rows: rs, n: rs.length, share: rs.length / known.length }))
      .sort((p, q) => q.n - p.n);
  }

  const pct = (v) => (v == null ? '–' : Math.round(v * 100) + '%');
  function eff(v) {
    if (v == null) return '–';
    const s = Math.abs(v).toFixed(3);
    const body = s.startsWith('0') ? s.slice(1) : s;
    return (v < 0 && Number(s) !== 0 ? '−' : '') + body;
  }

  /*
   * Tells: the most lopsided splits in the tags. For each situation, compare how
   * often an outcome happens there against how often it happens the rest of the
   * time, and rank by how many standard errors apart the two are. A ranking aid,
   * not proof, so the count is always shown beside it.
   */
  const MIN_TELL = 5;
  function tellsFrom(rows, conds, outcomes, all) {
    const out = [];
    for (const cond of conds) {
      const inside = rows.filter(cond.test);
      if (inside.length < MIN_TELL) continue;
      for (const oc of outcomes) {
        const known = inside.filter((r) => oc.key(r) != null);
        if (known.length < MIN_TELL) continue;
        const ids = new Set(inside.map((r) => r.id));
        const rest = (all || rows).filter((r) => !ids.has(r.id) && oc.key(r) != null);
        if (rest.length < MIN_TELL) continue;
        for (const { id, rows: hit, n, share } of mix(known, oc.key)) {
          const base = rest.filter((r) => oc.key(r) === id).length / rest.length;
          if (share < 0.5 || share - base < 0.15) continue;
          const pool = (n + base * rest.length) / (known.length + rest.length);
          const se = Math.sqrt(pool * (1 - pool) * (1 / known.length + 1 / rest.length));
          out.push({
            cond: cond.label, condId: cond.id, family: cond.family, outcome: oc.say(id), k: n, n: known.length,
            share, base, z: se ? (share - base) / se : 0, rows: hit, all: known,
          });
        }
      }
    }
    return out;
  }

  const shotWords = { line: 'hits line', cross: 'hits cross', off: 'goes off-speed', tool: 'swings off the block' };
  const SHOT_OUTCOME = { key: (r) => r.shotGroup, say: (id) => shotWords[id] };

  const SITUATIONS = [
    { id: 'pass3', family: 'pass', label: 'on a 3 pass', test: (r) => r.pass === 3 },
    { id: 'pass01', family: 'pass', label: 'on a 0 or 1 pass', test: (r) => r.pass === 0 || r.pass === 1 },
    { id: 'late', family: 'score', label: 'late in sets', test: (r) => r.stage === 'late' },
    { id: 'behind', family: 'score', label: 'when behind by 3+', test: (r) => r.margin <= -3 },
    { id: 'sf', family: 'setter', label: 'with the setter front row', test: (r) => r.setter === 'F' },
    { id: 'sb', family: 'setter', label: 'with the setter back row', test: (r) => r.setter === 'B' },
    ...[1, 2, 3, 4, 5, 6].map((z) => ({ id: 'rot' + z, family: 'rotation', label: 'in rotation ' + z, test: (r) => r.rot === z })),
  ];

  function attackerTells(rows, num, who) {
    const mine = rows.filter((r) => r.num === num);
    const types = [...groupBy(mine, (r) => r.type).keys()];
    const conds = [
      ...types.map((t) => ({ id: 'type:' + t, family: 'type', label: 'on the ' + t, test: (r) => r.type === t })),
      ...SITUATIONS,
    ];
    const inner = tellsFrom(mine, conds, [SHOT_OUTCOME]);
    const overall = tellsFrom(rows, [{ id: 'all', family: 'overall', label: 'overall', test: (r) => r.num === num }], [SHOT_OUTCOME]);
    return [...overall, ...inner].map((t) => ({ ...t, num, who })).sort((p, q) => q.z - p.z);
  }

  function setterTells(rows, nameOf) {
    const toWhom = { key: (r) => r.num || null, say: (id) => 'the set goes to ' + nameOf(id) };
    const toWhere = { key: (r) => r.lane, say: (id) => 'the set goes ' + ({ left: 'left', middle: 'to the middle', right: 'right', back: 'to the back row' })[id] };
    // Rotation decides who is front row, so "goes to #7" there is not a habit. Where it goes is.
    const byRot = SITUATIONS.filter((c) => c.family === 'rotation' || c.family === 'setter');
    const rest = SITUATIONS.filter((c) => !byRot.includes(c));
    return [...tellsFrom(rows, rest, [toWhom, toWhere]), ...tellsFrom(rows, byRot, [toWhere])].map((t) => ({ ...t, who: 'Setter' })).sort((p, q) => q.z - p.z);
  }

  // Ranked list with near-duplicates removed: one per subject and situation family.
  function teamTells(rows, nameOf, limit = 6) {
    const nums = [...groupBy(rows, (r) => r.num).keys()];
    const all = [...setterTells(rows, nameOf), ...nums.flatMap((n) => attackerTells(rows, n, nameOf(n)))].sort((p, q) => q.z - p.z);
    const seen = new Map();
    const out = [];
    for (const t of all) {
      if (t.z < 1.3) break;
      const key = t.who + t.family;
      const who = seen.get(t.who) || 0;
      if (seen.has(key) || who >= 3) continue;
      seen.set(key, 1);
      seen.set(t.who, who + 1);
      out.push(t);
      if (out.length >= limit) break;
    }
    return out;
  }

  // Does the setter go back to a hitter? Looks at the same team's next swing in the set.
  function goBack(rows) {
    const bySet = groupBy(rows, (r) => r.m.id + '|' + r.teamId + '|' + r.set);
    const after = { kill: [], miss: [], dug: [] };
    for (const list of bySet.values()) {
      const seq = list.slice().sort(order);
      for (let i = 1; i < seq.length; i++) {
        const [prev, cur] = [seq[i - 1], seq[i]];
        if (!prev.num || !cur.num || !prev.result) continue;
        const bucket = prev.result === 'kill' ? 'kill' : prev.result === 'dug' ? 'dug' : 'miss';
        after[bucket].push({ prev, cur, same: prev.num === cur.num });
      }
    }
    return after;
  }

  function order(p, q) {
    const [a, b] = [p.a || p, q.a || q];
    if (a.matchId !== b.matchId) return a.matchId < b.matchId ? -1 : 1;
    if (a.fileIx !== b.fileIx && a.fileIx != null && b.fileIx != null) return a.fileIx - b.fileIx;
    return a.t - b.t;
  }

  VB.stats = { STAGES, stageOf, enrich, summary, groupBy, mix, pct, eff, attackerTells, setterTells, teamTells, goBack, order, SITUATIONS };
})(typeof window !== 'undefined' ? window : globalThis);
