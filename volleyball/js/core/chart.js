/*
 * Rallies charted by hand, touch by touch. They come out in the shape a .dvw gives (see importer.rallyPack),
 * so every report and the 3D view read them the same way. Pure functions.
 *
 * A touch: { id, team, num, skill, t, exact, q, end, at, to, type, shot, tempo, ... }
 *   q     0 to 3, how good a pass or dig was
 *   end   'win' or 'lose' on the last touch: the point it made or gave away
 *   at,to where it was played and where it went, in the toucher's own frame, or null when nobody marked it
 *   exact the film was stopped on the touch, so its time is good to a frame
 * Grades, who won, and the attacks in the rest of the app are always worked out from these.
 *
 * A quick rally has only its serve, `till` (when it ended) and who won: { quick: true, till, won }. Touches can be added later, and
 * once one of them ends the rally it is like any other.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const { rally: RL, geo, importer } = VB;
  const other = RL.other;
  const flip = (p) => [Math.round((9 - p[0]) * 100) / 100, Math.round(-p[1] * 100) / 100];

  const SKILLS = [
    { id: 'S', label: 'Serve' }, { id: 'R', label: 'Pass' }, { id: 'E', label: 'Set' }, { id: 'A', label: 'Attack' },
    { id: 'B', label: 'Block' }, { id: 'D', label: 'Dig' }, { id: 'F', label: 'Free ball' },
  ];
  const SERVES = [{ id: 'M', key: 'j', label: 'Jump float' }, { id: 'H', key: 'f', label: 'Float' }, { id: 'Q', key: 't', label: 'Jump topspin' }];
  const GRADE = { 3: '#', 2: '+', 1: '-', 0: '/' };
  const TEMPO = { 1: 'Q', 31: 'Q', 'Back 1': 'Q', Slide: 'N', Go: 'T', X: 'T', Pipe: 'T', D: 'T', 4: 'H', 5: 'H', Dump: 'O' };
  // Where a set of each kind is usually hit, for the 3D view only, when the coach marked no spot.
  const USUAL = { 4: [0.9, -0.9], Go: [0.9, -0.9], Left: [0.9, -0.9], 1: [4.7, -0.8], 31: [3.2, -0.8], 'Back 1': [6.2, -0.8], Slide: [7.9, -0.9], 5: [8.2, -0.9], X: [8.2, -0.9], Right: [8.2, -0.9], Pipe: [4.5, -3.2], D: [7.5, -3.2], Dump: [5.8, -0.9] };
  const LANE = { left: [0.9, -0.9], middle: [4.7, -0.8], right: [8.2, -0.9], back: [4.5, -3.2] };

  const emptyPack = () => ({ byHand: true, teams: { A: { setters: [], players: {} }, B: { setters: [], players: {} } }, rallies: [] });

  /* ---------- line-ups: six numbers by position, 1 to 6 ---------- */
  const full = (six) => !!six && six.length === 6 && six.every(Boolean) && new Set(six).size === 6;
  const turn = (six, n = 1) => six.map((_, i) => six[(i + n) % 6]); // position 2 moves to 1, 3 to 2, and so on
  const zoneOf = (six, num) => (six ? six.indexOf(num) + 1 : 0);

  function open(ctx, video, id) {
    const six = (t) => (ctx.six && ctx.six[t] ? ctx.six[t].slice() : []);
    return { id, set: ctx.set, a: ctx.a, b: ctx.b, serve: ctx.serve || 'A', rotA: ctx.rotA, rotB: ctx.rotB, six: { A: six('A'), B: six('B') }, aSide: ctx.aSide, videoId: video.id, fileIx: video.ix, won: null, hits: [] };
  }

  /* ---------- what comes next ---------- */
  // Touches by one side since the ball last crossed. A block does not count as one.
  function run(hits) {
    let n = 0;
    const team = hits.length ? hits[hits.length - 1].team : null;
    for (let i = hits.length - 1; i >= 0 && hits[i].team === team; i--) if (hits[i].skill !== 'B' && hits[i].skill !== 'S') n++;
    return n;
  }
  function guess(R, hits = R.hits) {
    const l = hits[hits.length - 1];
    if (!l) return { skill: 'S', team: R.serve };
    if (l.skill === 'S') return { skill: 'R', team: other(l.team) };
    if (l.skill === 'A') return { skill: 'D', team: other(l.team) };
    if (l.skill === 'B') return { skill: 'D', team: l.team };
    if (l.skill !== 'E' && run(hits) >= 3) return { skill: 'D', team: other(l.team) };
    return { skill: l.skill === 'E' ? 'A' : 'E', team: l.team };
  }

  /* Who it usually is: the server is in position 1, and the setter is whoever sets from this rotation. */
  function usual(R, skill, team, off) {
    const six = R.six[team] || [];
    if (skill === 'S') return six[0] || null;
    if (skill === 'E') {
      const who = RL.setterFor(off, team === 'A' ? R.rotA : R.rotB).num;
      if (!full(six)) return who;
      const on = ((off && off.s) || []).filter((n) => six.includes(n));
      if (off && off.sys === '62') return on.find((n) => [1, 5, 6].includes(zoneOf(six, n))) || on[0] || null;
      return on[0] || who;
    }
    return null;
  }

  /* Numbers to offer for a touch, most likely first. */
  function choices(R, skill, team, { roster, libero, off }) {
    const six = (R.six[team] || []).filter(Boolean);
    const known = six.length ? [...six, ...(libero && !six.includes(libero) ? [libero] : [])] : roster.map((p) => p.num);
    const posOf = (n) => (roster.find((p) => p.num === n) || {}).pos;
    const front = (n) => [2, 3, 4].includes(zoneOf(six, n));
    const score = (n) => {
      const p = posOf(n);
      if (skill === 'S') return zoneOf(six, n) === 1 ? 0 : 1;
      if (skill === 'E') return ((off && off.s) || []).includes(n) ? 0 : p === 'S' ? 1 : 2;
      if (skill === 'R') return n === libero || p === 'DS' ? 0 : p === 'OH' ? 1 : p === 'S' || p === 'MB' ? 3 : 2;
      if (skill === 'A') return n === libero ? 4 : front(n) || !six.length ? (p === 'S' ? 1 : 0) : p === 'OH' || p === 'OPP' ? 2 : 3;
      if (skill === 'B') return front(n) || !six.length ? (p === 'MB' ? 0 : 1) : 3;
      return six.length && front(n) ? 1 : 0;
    };
    return known.map((n, i) => [n, score(n), i]).sort((a, b) => a[1] - b[1] || (six.length ? a[2] - b[2] : Number(a[0]) - Number(b[0]))).map((x) => x[0]);
  }

  /* ---------- editing ---------- */
  function add(R, touch) {
    R.hits.push({ num: null, at: null, to: null, mid: null, tempo: null, grade: '', ...touch });
    R.hits.sort((a, b) => a.t - b.t);
    return settle(R);
  }

  // Which field a click fills in, and on whose side of the net it belongs. 1: beyond the net.
  const SPOT = { S: null, R: ['to', -1], D: ['to', -1], F: ['to', -1], E: ['at', -1], A: ['at', -1], B: ['at', -1], land: ['to', 1] };
  function spotOf(hit, land) {
    const [k, side] = SPOT[land ? 'land' : hit.skill] || [];
    return k && hit[k] && Math.sign(hit[k][1] || -1) === side ? hit[k] : null;
  }
  /* p in the toucher's own frame. Out of bounds is fine; the wrong side of the net is moved onto the net. */
  function setSpot(hit, p, land) {
    const [k, side] = SPOT[land ? 'land' : hit.skill] || [];
    if (!k) return false;
    const y = side < 0 ? Math.min(p[1], -0.05) : p[1];
    hit[k] = [Math.round(p[0] * 100) / 100, Math.round(y * 100) / 100];
    return true;
  }

  /*
   * Everything that follows from the touches: grades, spots shared by two touches, and who won.
   * A served or hit ball comes down where the next player plays it.
   */
  function settle(R) {
    const H = R.hits;
    const l = H[H.length - 1];
    H.forEach((h) => { if (h !== l) delete h.end; });
    if (l && l.end) { delete R.quick; delete R.till; }
    if (!R.quick) R.won = l && l.end ? (l.end === 'win' ? l.team : other(l.team)) : null;
    H.forEach((h, i) => {
      const n = H[i + 1];
      const rest = H.slice(i + 1);
      if (h.skill === 'S' || h.skill === 'A') {
        const next = rest.find((x) => x.skill !== 'B');
        const own = next && 'RDF'.includes(next.skill) && next.to;
        if (own) h.to = next.team === h.team ? own.slice() : flip(own);
        else if (n) h.to = null;
      }
      if (h.skill === 'S') h.grade = !n ? (h.end === 'win' ? '#' : h.end === 'lose' ? '=' : '') : n.skill === 'R' ? (n.end === 'lose' ? '#' : { 3: '-', 2: '-', 1: '+', 0: '/' }[n.q] || '!') : '!';
      else if (h.skill === 'A') {
        // A kill: nobody got it back in play. A block touch and one ball not kept up are all that may follow.
        const down = rest.length && l.end === 'lose' && l.team !== h.team && rest.every((x) => x.team !== h.team && 'BDRF'.includes(x.skill)) && rest.filter((x) => x.skill !== 'B').length <= 1;
        const stuffed = n && n.skill === 'B' && n.team !== h.team && R.won === n.team && rest.slice(1).every((x) => x.team === h.team && 'DF'.includes(x.skill));
        h.grade = !n ? (h.end === 'win' ? '#' : h.end === 'lose' ? '=' : '') : stuffed ? '/' : down ? '#' : '-';
      } else if (h.skill === 'B') {
        const a = H[i - 1];
        h.grade = a && a.skill === 'A' && a.grade === '/' ? '#' : !n ? (h.end === 'win' ? '#' : h.end ? '=' : '') : n.team === h.team ? '+' : '!';
      } else if (h.skill === 'E') h.grade = h.end === 'lose' ? '=' : '+';
      else h.grade = h.end === 'lose' ? '=' : h.q == null ? '' : GRADE[h.q];
      if (h.skill === 'A') {
        h.style = h.shot === 'tip' ? 'T' : h.shot === 'roll' ? 'P' : 'H';
        h.tempo = h.type ? TEMPO[h.type] || 'H' : null;
      }
      if (h.skill === 'E') h.tempo = n && n.skill === 'A' && n.team === h.team && n.type ? TEMPO[n.type] || 'H' : 'H';
    });
    return R;
  }

  /* What a point here would be called, in the words a coach would use. [button, meaning] for each side. */
  function endings(R) {
    const l = R.hits[R.hits.length - 1];
    if (!l) return {};
    return {
      S: { win: 'Ace, untouched', lose: 'Missed serve' },
      R: { lose: 'Shanked, an ace' },
      E: { lose: 'Setting error', win: 'Set over for a point' },
      A: { win: 'Kill', lose: 'Hitting error' },
      B: { win: 'Stuffed', lose: 'Off the block, a kill' },
      D: { lose: 'Not kept up, a kill' },
      F: { lose: 'Ball-handling error' },
    }[l.skill];
  }

  /* ---------- into the rest of the app ---------- */
  const idOf = (match, hit) => `${match.id}-t${hit.id}`;

  /* The saved attack behind an attack touch. old: the copy already saved, which may carry a traced approach. */
  function attackOf(match, R, ri, hi, { teams, off, old }) {
    const H = R.hits;
    const x = H[hi];
    const before = H.slice(0, hi);
    const cross = before.map((h) => h.team).lastIndexOf(other(x.team));
    const got = before.slice(cross + 1).filter((h) => 'RDF'.includes(h.skill)).pop();
    const set = before.length && before[hi - 1].skill === 'E' && before[hi - 1].team === x.team ? before[hi - 1] : null;
    const rot = x.team === 'A' ? R.rotA : R.rotB;
    const six = R.six[x.team];
    const zone = set && set.num ? zoneOf(six, set.num) : 0;
    const result = { '#': 'kill', '=': 'error', '/': 'blocked', '-': 'dug' }[x.grade] || null;
    const a = {
      id: idOf(match, x), matchId: match.id, charted: true, videoId: R.videoId, fileIx: R.fileIx, t: x.t, team: x.team,
      set: R.set, scoreA: R.a, scoreB: R.b, rotA: R.rotA, rotB: R.rotB, rot, serve: R.serve, from: RL.sideOf(R, x.team),
      num: x.num, pos: (teams[x.team].roster.find((p) => p.num === x.num) || {}).pos || null, pass: got && got.q != null ? got.q : null,
      phase: x.team !== R.serve && before.every((h) => h.skill === 'S' || (h.team === x.team && h.skill !== 'A')) ? 'first' : 'trans',
      setter: zone ? RL.setterRow(zone) : RL.setterFor(off, rot).row, setterNo: set ? set.num : null, setterSet: true, setNoSet: true,
      type: x.type || null, shot: x.shot || null, result, path: [], contact: x.at || null, touch: null, land: x.to || null, rally: [ri, hi],
    };
    if (old && old.contactFix) a.contactFix = old.contactFix;
    if (old && old.path && old.path.length > 1) { // keep the approach, ending where the touch now says
      a.path = x.at ? [...old.path.slice(0, -1), x.at] : old.path;
      a.contact = null;
    }
    if (result === 'blocked') { a.touch = (H[hi + 1].at && flip(H[hi + 1].at)) || (x.at && [x.at[0], 0.1]) || null; a.land = null; }
    if (result === 'error' && a.land && a.land[1] < 0.6) a.land = [a.land[0], -0.1];
    if (!a.shot && a.land) a.shot = importer.lineOrCross(geo.contactOf(a), a.land);
    return a;
  }

  /*
   * Lines the saved attacks up with the charted rallies. Returns what to save and what to delete;
   * attacks that did not come from a charted rally are left alone.
   */
  function sync(pack, match, attacks, { teams, offOf }) {
    const have = new Map(attacks.filter((a) => a.charted).map((a) => [a.id, a]));
    const put = [];
    pack.rallies.forEach((R, ri) => R.hits.forEach((h, hi) => {
      if (h.skill !== 'A' || !R.won || R.quick) return; // a rally still being charted has no results yet
      const old = have.get(idOf(match, h));
      have.delete(idOf(match, h));
      const a = attackOf(match, R, ri, hi, { teams, off: offOf(h.team), old });
      if (JSON.stringify(a) !== JSON.stringify(old)) put.push(a);
    }));
    return { put, del: [...have.keys()] };
  }

  /*
   * The coach changed who won a rally. The score of the rallies after it moves with it, as far as they still
   * follow on from each other. Returns true when that reaches the end, so the live score has to move too.
   */
  function ripple(pack, R, was, ctx) {
    if (was === R.won) return false;
    const d = (t) => (R.won === t ? 1 : 0) - (was === t ? 1 : 0);
    const by = [d('A'), d('B')];
    let [a, b] = [R.a + (was === 'A'), R.b + (was === 'B')];
    const later = pack.rallies.slice(pack.rallies.indexOf(R) + 1).filter((x) => x.set === R.set);
    for (const x of later) {
      if (x.a !== a || x.b !== b) return false;
      [a, b] = [x.a + (x.won === 'A'), x.b + (x.won === 'B')];
      x.a += by[0]; x.b += by[1];
    }
    if (ctx.set !== R.set || ctx.a !== a || ctx.b !== b) return false;
    ctx.a += by[0]; ctx.b += by[1];
    return true;
  }

  /*
   * The same for quick rallies, where who won also says who serves next and which side turns. was: who won before, or null for a
   * rally that was not there. Every later quick rally of the set gets the difference, so a rotation set by hand in between stays.
   */
  function follow(pack, R, was, ctx, { turns = true, server = () => null } = {}) {
    if (was === R.won) return;
    const live = ripple(pack, R, was, ctx);
    const by = { A: 0, B: 0 }; // turns more than before
    const out = (serve, won) => (won && serve !== won && turns ? 1 : 0);
    if (was) by[was] -= out(R.serve, was);
    if (R.won) by[R.won] += out(R.serve, R.won);
    let [old, now] = [was || R.serve, R.won || R.serve];
    const move = (x) => { for (const t of ['A', 'B']) { const n = ((by[t] % 6) + 6) % 6; const k = t === 'A' ? 'rotA' : 'rotB'; if (!n || !x[k]) continue; x[k] = ((x[k] - 1 - n + 12) % 6) + 1; if (x.six && full(x.six[t])) x.six = { ...x.six, [t]: turn(x.six[t], n) }; } };
    const later = pack.rallies.slice(pack.rallies.indexOf(R) + 1).filter((x) => x.set === R.set);
    for (const x of later) {
      if (!x.quick) return;
      const s = x.serve;
      if (s === old) x.serve = now;
      move(x);
      const h = x.hits[0];
      if (h && (h.team !== x.serve || by[x.serve] % 6)) { h.team = x.serve; h.num = server(x) || null; }
      by[x.won] += out(x.serve, x.won) - out(s, x.won);
      old = now = x.won;
    }
    if (!live) return;
    if (ctx.serve === old) ctx.serve = now;
    move(ctx);
  }

  const early = (a, b) => a.fileIx - b.fileIx || (a.hits[0] ? a.hits[0].t : 0) - (b.hits[0] ? b.hits[0].t : 0);
  const sort = (pack) => { pack.rallies.sort(early); return pack; };

  /* Who is on each side, from the rosters. The 3D view and the reports look positions and setters up here. */
  function people(pack, { teams, offOf, liberos }) {
    for (const t of ['A', 'B']) {
      const seen = new Set(pack.rallies.flatMap((R) => [...(R.six[t] || []), ...R.hits.filter((h) => h.team === t).map((h) => h.num)]).filter(Boolean));
      const lib = liberos && liberos[t];
      if (lib) seen.add(lib);
      pack.teams[t] = {
        setters: ((offOf(t) || {}).s || []).filter(Boolean),
        players: Object.fromEntries([...seen].sort((a, b) => a - b).map((n) => [n, { pos: (teams[t].roster.find((p) => p.num === n) || {}).pos || (n === lib ? 'DS' : null), libero: n === lib }])),
      };
    }
    return pack;
  }

  // Rallies whose touches are tagged, by their place in the pack. The 3D and every report on touches leave the quick ones out.
  const told = (pack) => ((pack && pack.rallies) || []).flatMap((R, i) => (R.quick ? [] : [i]));

  /* ---------- for the 3D view ---------- */
  const NOBODY = 900; // shirts from here up are blank: someone was there, but nobody wrote down who
  const blank = (num) => Number(num) >= NOBODY;
  /*
   * Six different players for a side, by position. Known ones stay put. The ones who touched the ball fill the
   * gaps where that touch says they were, and blank shirts fill the rest.
   */
  function fillSix(R, team, info) {
    const known = R.six[team] || [];
    const six = Array.from({ length: 6 }, (_, i) => known[i] || null);
    if (full(six)) return six;
    const rot = (team === 'A' ? R.rotA : R.rotB) || 1;
    const put = (n, zones) => { if (!n || six.includes(n) || (info.players[n] || {}).libero) return; const z = zones.find((k) => !six[k - 1]); if (z) six[z - 1] = n; };
    const mine = R.hits.filter((h) => h.team === team);
    if (R.serve === team && R.hits[0] && R.hits[0].skill === 'S') put(R.hits[0].num, [1]);
    const set = mine.find((h) => h.skill === 'E' && info.setters.includes(h.num)) || mine.find((h) => h.skill === 'E');
    put(set ? set.num : info.setters[0], [rot]);
    for (const h of mine) {
      const p = h.at || h.near;
      if (h.skill === 'B' || (h.skill === 'A' && (!p || p[1] > -2.7))) put(h.num, !p || h.skill === 'B' ? [3, 4, 2] : p[0] < 3 ? [4, 3, 2] : p[0] > 6 ? [2, 3, 4] : [3, 4, 2]);
    }
    for (const h of mine) put(h.num, h.to && h.to[1] < 0 ? (h.to[0] < 3 ? [5, 6, 1] : h.to[0] > 6 ? [1, 6, 5] : [6, 5, 1]) : [6, 5, 1, 3, 4, 2]);
    return six.map((n, i) => n || String(NOBODY + (team === 'A' ? 1 : 11) + i));
  }
  /* A copy of the charted rallies the 3D view can play: every side filled, every attack with a place. */
  function for3d(pack, setTypes) {
    const teams = JSON.parse(JSON.stringify(pack.teams));
    const rallies = pack.rallies.map((R) => {
      const hits = R.hits.map((h) => ({ ...h, near: h.skill === 'A' && !h.at ? USUAL[h.type] || LANE[(VB.byId(setTypes, h.type) || {}).lane] || null : null }));
      const six = {};
      for (const t of ['A', 'B']) six[t] = fillSix({ ...R, hits }, t, teams[t]);
      hits.forEach((h) => {
        if (!h.at && h.near) h.at = h.near;
        if (!h.num) h.num = stand(h, six[h.team], R, teams[h.team]);
        delete h.near;
      });
      for (const t of ['A', 'B']) for (const n of six[t]) teams[t].players[n] = teams[t].players[n] || { pos: null, libero: false };
      return { ...R, hits, six };
    });
    return { teams, rallies };
  }
  // A touch by nobody in particular goes to whoever would be standing there, blank shirts first.
  function stand(h, six, R, info) {
    const zones = h.skill === 'S' ? [1] : 'AB'.includes(h.skill) ? [4, 3, 2] : h.skill === 'E' ? [(h.team === 'A' ? R.rotA : R.rotB) || 2] : [6, 5, 1];
    const at = zones.map((z) => six[z - 1]);
    return at.find((n) => blank(n) && !(info.players[n] || {}).pos) || at[0];
  }

  VB.chart = { SKILLS, SERVES, TEMPO, emptyPack, full, turn, zoneOf, open, guess, usual, choices, add, spotOf, setSpot, settle, endings, attackOf, idOf, sync, ripple, follow, told, sort, people, fillSix, for3d, blank, NOBODY, flip };
})(typeof window !== 'undefined' ? window : globalThis);
