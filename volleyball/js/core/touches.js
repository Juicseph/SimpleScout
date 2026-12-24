/*
 * Serves, passes, blocks, digs and set times, read from the touch-by-touch rallies of a stats file.
 * Pure functions. A touch row carries the same fields as an attack row, so the clip viewer can play it.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const G = VB.geo;
  const S = VB.stats;

  const other = (t) => (t === 'A' ? 'B' : 'A');
  const flip = (p) => [9 - p[0], -p[1]];
  const round2 = (n) => Math.round(n * 100) / 100;
  const KINDS = { S: 'Serve', R: 'Pass', E: 'Set', A: 'Attack', B: 'Block', D: 'Dig', F: 'Free ball' };
  // Letters as VolleyMetrics uses them. The importer writes `kind` when a file means something else by one.
  const SERVES = { M: 'Jump float', T: 'Float', H: 'Float', Q: 'Jump topspin' };
  const serveKind = (h) => h.kind || SERVES[h.tempo] || 'Other';
  const PASS = Object.fromEntries(VB.importer.PASS_GRADES.map((g) => [g.id, g.pass]));

  // Where the file marks a pass or dig, seen from the player's own side: x left to right facing the net, y below 0.
  const ownSpot = (h) => (h.to ? (h.to[1] < 0 ? h.to : flip(h.to)) : null);

  /* Every touch of a match, both teams, in order. attacks: the match's saved attacks, which know the video and its timing. */
  function list(match, pack, attacks) {
    if (!pack) return [];
    const linked = attacks.filter((a) => a.rally);
    const byRally = S.groupBy(linked, (a) => a.rally[0]);
    const out = [];
    let near = linked[0] || null; // the last attack seen, for rallies that never had one
    pack.rallies.forEach((R, ri) => {
      const mine = byRally.get(ri) || [];
      near = R.videoId ? R : mine[0] || near; // a rally charted by hand knows its own film
      if (!near) return;
      const src = near === R ? null : pack.rallies[near.rally[0]].hits[near.rally[1]];
      const shift = src && src.t != null ? near.t - src.t : 0; // the coach may have lined the film up since
      const rows = R.hits.map((hit, hi) => {
        const us = hit.team === 'A';
        const own = us ? R.a : R.b;
        const opp = us ? R.b : R.a;
        return {
          touch: true, id: `${match.id}:${ri}:${hi}`, m: match, hit, R, ri, hi, kind: hit.skill, team: hit.team, teamId: us ? match.teamA : match.teamB,
          num: hit.num, grade: hit.grade, set: R.set, own, opp, margin: own - opp, rot: us ? R.rotA : R.rotB, won: R.won ? R.won === hit.team : null,
          stage: S.stageOf(Math.max(own, opp), VB.rally.setTarget(R.set, match.bestOf)),
          a: { matchId: match.id, videoId: near.videoId, fileIx: near.fileIx, t: (hit.t == null ? src.t : hit.t) + shift, rally: [ri, hi], attackId: (mine.find((a) => a.rally[1] >= hi) || mine[mine.length - 1] || {}).id || null },
        };
      });
      rows.forEach((r, i) => { r.next = rows[i + 1] || null; r.prev = rows[i - 1] || null; });
      out.push(...rows);
    });
    return out;
  }

  /* When each rally is on film. shift: film time minus the file's own clock, so the 3D view can follow the film. */
  function clock(match, pack, attacks) {
    const out = [];
    for (const r of list(match, pack, attacks)) {
      if (r.R.quick) continue; // only its serve is known, so there is nothing to show
      const now = out[out.length - 1];
      if (now && now.ri === r.ri) { now.to = r.a.t; if (now.shift == null && r.hit.t != null) now.shift = r.a.t - r.hit.t; }
      else out.push({ ri: r.ri, videoId: r.a.videoId, from: r.a.t, to: r.a.t, shift: r.hit.t == null ? null : r.a.t - r.hit.t });
    }
    // The 3D comes on a little before the serve, but not while the rally before it is still ending.
    out.forEach((r, i) => {
      const last = out[i - 1];
      r.on = Math.max(r.from - 3.2, last && last.videoId === r.videoId ? Math.min(last.to + 2.2, r.from - 1.2) : -Infinity);
    });
    return out.filter((r) => r.shift != null);
  }

  /* Serves. pass: what the receivers made of it, 0 to 3. An ace is a 0 and an error has none. */
  function serves(rows) {
    return rows.filter((r) => r.kind === 'S' && !r.R.quick).map((r) => { // how a quick rally's serve went is not tagged
      const rec = r.next && r.next.kind === 'R' && r.next.team !== r.team ? r.next : null;
      const ace = r.grade === '#' || !!(rec && rec.grade === '=');
      const err = r.grade === '=';
      return { ...r, ace, err, pass: err ? null : ace ? 0 : rec ? PASS[rec.grade] : null, passer: rec ? rec.num : null, type: serveKind(r.hit), zone: err ? null : G.landingZone(r.hit.to, 9), spot: r.hit.to };
    });
  }

  /* Serve receive. spot and zone are the passer's own court. */
  function passes(rows) {
    return rows.filter((r) => r.kind === 'R').map((r) => {
      const spot = ownSpot(r.hit);
      const first = r.next && r.next.team === r.team ? r.R.hits.slice(r.hi + 1).findIndex((x) => x.team !== r.team || x.skill === 'A') : -1;
      const hit = first >= 0 ? r.R.hits[r.hi + 1 + first] : null;
      const swing = hit && hit.team === r.team && hit.skill === 'A' ? hit : null;
      const s = r.prev && r.prev.kind === 'S' ? r.prev : null;
      return { ...r, pass: PASS[r.grade], ace: r.grade === '=', type: s ? serveKind(s.hit) : null, server: s ? s.num : null, spot, zone: spot ? G.landingZone(flip(spot), 9) : null, swing: !!swing, kill: !!swing && swing.grade === '#' };
    });
  }

  /* Digs, with free balls left out. good: the setter could run something. cover: a teammate's attack came back off the block. */
  function digs(rows) {
    return rows.filter((r) => r.kind === 'D').map((r) => {
      const spot = ownSpot(r.hit);
      const cover = !!r.prev && r.prev.kind === 'B' && r.prev.team !== r.team;
      return { ...r, cover, up: r.grade !== '=', good: r.grade === '#' || r.grade === '+' || r.grade === '!', spot, zone: spot ? G.landingZone(flip(spot), 9) : null };
    });
  }

  /*
   * Block touches, named by what happened next, because programs disagree about the letters.
   * stuff: won the point. kept: the block's own side played it on. covered: the hitters played it
   * again. beaten: the hitters scored off it. fault: a net or reaching fault, where a file has them.
   */
  function blockFate(r) {
    const n = r.next;
    if (r.grade === '#') return 'stuff';
    if (n && n.team !== r.team) return 'covered';
    if (n && n.grade !== '=') return 'kept';
    return !n && r.grade === '/' ? 'fault' : 'beaten';
  }
  const blocks = (rows) => rows.filter((r) => r.kind === 'B').map((r) => ({ ...r, fate: blockFate(r) }));

  /* What the defense did with each attack: stuffed, touched by the block, dug, or never touched. */
  function defended(attackRows, packOf) {
    return attackRows.filter((r) => r.a.rally).map((r) => {
      const R = packOf(r.m.id).rallies[r.a.rally[0]];
      const hits = R.hits;
      const i = r.a.rally[1];
      const b = hits[i + 1] && hits[i + 1].skill === 'B' && hits[i + 1].team !== hits[i].team ? hits[i + 1] : null;
      const after = hits[i + (b ? 2 : 1)];
      const d = after && after.team !== hits[i].team && after.skill === 'D' ? after : null;
      const kill = r.result === 'kill';
      return {
        ...r, blockers: hits[i].blockers == null ? null : hits[i].blockers, block: b ? b.num : null, digger: d ? d.num : null,
        stuffed: r.result === 'blocked', touched: !!b, tried: !!d, clean: kill && !b && !d,
        fate: r.result === 'blocked' ? 'stuffed' : r.result === 'error' ? 'error' : kill ? (!b && !d ? 'clean' : 'late') : 'kept',
        floor: kill && r.a.land && r.a.land[1] > 0 ? flip(r.a.land) : null,
      };
    });
  }

  /*
   * Seconds from the setter's hands to the hitter, by attack id. Only when the file timed both to a fraction
   * of a second, which takes the .xml. Whole seconds would be wrong by more than sets differ from each other.
   */
  function setTimes(pack, attacks) {
    const out = new Map();
    if (!pack) return out;
    for (const a of attacks) {
      if (!a.rally) continue;
      const hits = pack.rallies[a.rally[0]].hits;
      const hit = hits[a.rally[1]];
      const set = hits[a.rally[1] - 1];
      if (!hit || !set || set.skill !== 'E' || set.team !== hit.team || !set.exact || !hit.exact) continue;
      const t = round2(hit.t - set.t);
      if (t > 0.2 && t < 2.6) out.set(a.id, t);
    }
    return out;
  }

  /*
   * Who passed the serve before each first-ball attack, by attack id. Only when the ball never left
   * that side between the pass and the swing, so an attack after a covered block is not one.
   */
  function passers(pack, attacks) {
    const out = new Map();
    if (!pack) return out;
    for (const a of attacks) {
      if (!a.rally) continue;
      const hits = pack.rallies[a.rally[0]].hits;
      const team = (hits[a.rally[1]] || {}).team;
      for (let i = a.rally[1] - 1; i >= 0 && hits[i].team === team && hits[i].skill !== 'A'; i--) {
        if (hits[i].skill === 'R') { if (hits[i].num) out.set(a.id, hits[i].num); break; }
      }
    }
    return out;
  }

  const mean = (xs) => (xs.length ? xs.reduce((n, x) => n + x, 0) / xs.length : null);
  const passAvg = (rows) => mean(rows.filter((r) => r.pass != null).map((r) => r.pass));
  function quantile(xs, q) {
    if (!xs.length) return null;
    const v = xs.slice().sort((a, b) => a - b);
    const x = (v.length - 1) * q;
    const i = Math.floor(x);
    return v[i] + ((v[i + 1] == null ? v[i] : v[i + 1]) - v[i]) * (x - i);
  }
  /* Splits sets of one kind at their middle time. Balls at exactly the middle go to the quicker half. */
  function halves(rows) {
    const mid = quantile(rows.map((r) => r.sec), 0.5);
    return { mid, quick: rows.filter((r) => r.sec <= mid), slow: rows.filter((r) => r.sec > mid) };
  }

  // A touch charted by hand may leave out who it was, or how good.
  const who = (r) => (r.num ? '#' + r.num : 'someone');
  const passWord = (g) => (PASS[g] == null ? 'pass' : `${PASS[g]} pass`);
  const say = (r) => {
    const how = {
      S: () => (r.grade === '#' ? 'ace' : r.grade === '=' ? 'error' : r.next && r.next.kind === 'R' ? `${passWord(r.next.grade)} by ${who(r.next)}` : 'in play'),
      R: () => (r.grade === '=' ? 'aced' : passWord(r.grade)),
      D: () => (r.prev && r.prev.kind === 'B' && r.prev.team !== r.team ? (r.grade === '=' ? 'cover missed' : 'covered') : { '#': 'perfect dig', '+': 'good dig', '!': 'dig', '-': 'scramble dig', '/': 'dug back over', '=': 'not kept up' }[r.grade] || 'dig'),
      B: () => ({ stuff: 'stuff block', kept: 'block touch, kept up', covered: 'blocked back, covered', beaten: 'block touch, lost the point', fault: 'net fault' })[blockFate(r)],
    }[r.kind];
    return `${r.num ? '#' + r.num : 'Unknown player'} · ${r.kind === 'S' ? serveKind(r.hit).toLowerCase() + ' serve · ' : ''}${how ? how() : KINDS[r.kind].toLowerCase()}`;
  };

  VB.touches = { list, clock, serves, passes, digs, blocks, defended, setTimes, passers, halves, quantile, mean, passAvg, serveKind, ownSpot, flip, say, KINDS, PASS, other };
})(typeof window !== 'undefined' ? window : globalThis);
