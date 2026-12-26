/*
 * Every match on file as one league: what is average at each position, who a team had to play against, what goes with winning a
 * set, and which teams and players are alike. Pure functions.
 *
 * A match is first boiled down to a tally: for each player and each set, how many events there were of each measure and what they
 * add up to. A measure is always the average of single events (a swing, a pass, a serve), so any group of tallies can be added up.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const S = () => VB.stats;
  const T = () => VB.touches;

  const pct = (v) => (v == null ? '–' : Math.round(v * 100) + '%');
  const tenth = (v) => (v == null ? '–' : (v * 100).toFixed(1).replace(/\.0$/, '') + '%');
  const eff = (v) => VB.stats.eff(v);
  const two = (v) => (v == null ? '–' : v.toFixed(2));
  const per = (v) => (v == null ? '–' : v.toFixed(1));

  /*
   * up: a higher number is good. of: the events counted. gap: the smallest difference worth a word. adj: worth adjusting for the
   * other team, with what that team is judged by. set: counted by set and not by event.
   */
  const METRICS = [
    { key: 'hit', label: 'Hitting', of: 'swing', up: true, fmt: eff, group: 'attack', adj: 'defense' },
    { key: 'kill', label: 'Kill %', of: 'swing', up: true, fmt: pct, group: 'attack', adj: 'defense' },
    { key: 'miss', label: 'Hitting errors', of: 'swing', up: false, fmt: pct, group: 'attack', adj: 'defense' },
    { key: 'first', label: 'First-ball kill %', of: 'first-ball swing', up: true, fmt: pct, group: 'attack' },
    { key: 'trans', label: 'Transition kill %', of: 'transition swing', up: true, fmt: pct, group: 'attack' },
    { key: 'pass', label: 'Pass average', of: 'pass', up: true, fmt: two, group: 'pass', adj: 'serving' },
    { key: 'good', label: 'Good passes', of: 'pass', up: true, fmt: pct, group: 'pass', adj: 'serving' },
    { key: 'aced', label: 'Aced', of: 'pass', up: false, fmt: tenth, group: 'pass' },
    { key: 'ace', label: 'Aces', of: 'serve', up: true, fmt: tenth, group: 'serve' },
    { key: 'fault', label: 'Missed serves', of: 'serve', up: false, fmt: pct, group: 'serve' },
    { key: 'allow', label: 'Pass allowed', of: 'serve in', up: false, fmt: two, group: 'serve', adj: 'passing' },
    { key: 'dig', label: 'Digs kept up', of: 'dig try', up: true, fmt: pct, group: 'dig', adj: 'hitting' },
    { key: 'off', label: 'Hitting off their sets', of: 'set', up: true, fmt: eff, group: 'set', adj: 'defense' },
    { key: 'digs', label: 'Digs a set', of: 'set', up: true, fmt: per, group: 'dig', set: true },
    { key: 'stuffs', label: 'Blocks a set', of: 'set', up: true, fmt: two, group: 'block', set: true },
  ];
  const metric = (key) => METRICS.find((m) => m.key === key);
  // What the numbers of a position are about: the measures shown first for it.
  const FOR = { OH: ['hit', 'kill', 'miss', 'pass'], OPP: ['hit', 'kill', 'miss', 'stuffs'], MB: ['hit', 'kill', 'miss', 'stuffs'], S: ['off', 'dig', 'allow', 'stuffs'], DS: ['pass', 'good', 'dig', 'digs'] };

  /* ---------- one match ---------- */
  // Events of one measure: how many, their sum, and the sum of their squares.
  const add = (box, key, v) => { const x = box[key] || (box[key] = [0, 0, 0]); x[0]++; x[1] += v; x[2] += v * v; };
  const join = (a, b) => { for (const k of Object.keys(b)) { const [x, y] = [a[k] || (a[k] = [0, 0, 0]), b[k]]; for (let i = 0; i < 3; i++) x[i] += y[i]; } return a; };
  const mean = (x) => (x && x[0] ? x[1] / x[0] : null);

  const WORTH = { kill: 1, error: -1, blocked: -1, dug: 0 };
  const yes = (v) => (v ? 1 : 0);
  // What a team or player does, as opposed to how well: shares of a whole.
  function habits(r, put) {
    if (r.type === 'Dump') { put('dump', 1); return; }
    put('dump', 0);
    const set = r.type || null;
    if (r.lane) for (const l of ['left', 'middle', 'right', 'back']) put(l, yes(r.lane === l));
    if (r.lane && r.pass >= 2 && r.phase === 'first') put('mid3', yes(r.lane === 'middle' || set === 'Slide'));
    if (r.lane === 'left' && set) put('go', yes(set === 'Go'));
    if (r.lane === 'right' && set) put('fast', yes(set === 'X' || set === 'Slide'));
    if (set) for (const [k, ids] of [['slide', ['Slide']], ['gap', ['31']], ['one', ['1', 'Back 1']]]) put(k, yes(ids.includes(set)));
    if (r.shotGroup) put('soft', yes(r.shotGroup === 'off'));
    if (r.shotGroup === 'line' || r.shotGroup === 'cross') put('line', yes(r.shotGroup === 'line'));
    if (r.shotGroup) put('tool', yes(r.shotGroup === 'tool'));
    if (/^[1-9]$/.test(String(r.zone9))) { put('deep', yes([1, 6, 5].includes(+r.zone9))); put('short', yes([2, 3, 4].includes(+r.zone9))); }
    if (r.phase) put('intrans', yes(r.phase === 'trans'));
    if (r.pass != null) put('outsys', yes(r.pass <= 1));
  }

  /*
   * m: the match. pack: its rallies, or null. raw: its attacks as saved. Returns
   * { m, sets: [{ set, a, b, won, over, A, B }], people: { A: Map(num -> { num, sets, x, h, half }), B }, team: { A: { x, h }, B } }
   * x: measures. h: habits. half: the same habits and measures for the odd and the even sets, to check likeness against.
   */
  function tally(m, pack, raw, types) {
    const blank = () => ({ x: {}, h: {}, half: [{ x: {}, h: {} }, { x: {}, h: {} }] });
    const people = { A: new Map(), B: new Map() };
    const team = { A: blank(), B: blank() };
    const bySet = new Map();
    const setOf = (n) => { if (!bySet.has(n)) bySet.set(n, { set: n, A: {}, B: {}, on: { A: new Set(), B: new Set() } }); return bySet.get(n); };
    const of = (t, num) => { if (!people[t].has(num)) people[t].set(num, { num, sets: 0, ...blank() }); return people[t].get(num); };
    const other = (t) => (t === 'A' ? 'B' : 'A');
    const put = (t, num, set, key, v) => {
      const s = setOf(set);
      add(s[t], key, v);
      for (const who of num ? [team[t], of(t, num)] : [team[t]]) { add(who.x, key, v); add(who.half[set % 2].x, key, v); }
      if (num) s.on[t].add(num);
    };
    const habit = (t, num, set, key, v) => { for (const who of num ? [team[t], of(t, num)] : [team[t]]) { add(who.h, key, v); add(who.half[set % 2].h, key, v); } };

    const rows = S().enrichAll(raw, m, types);
    for (const r of rows) {
      const t = r.a.team;
      if (r.result in WORTH) {
        put(t, r.num, r.set, 'hit', WORTH[r.result]);
        put(t, r.num, r.set, 'kill', yes(r.result === 'kill'));
        put(t, r.num, r.set, 'miss', yes(WORTH[r.result] < 0));
        if (r.phase) put(t, r.num, r.set, r.phase, yes(r.result === 'kill'));
        if (r.setNo && r.type !== 'Dump') put(t, r.setNo, r.set, 'off', WORTH[r.result]);
      }
      habits(r, (k, v) => { if (k !== 'dump') habit(t, r.num, r.set, k, v); });
      // A setter's own habits: where the ball goes from their hands.
      if (r.setNo) habits(r, (k, v) => { if (['left', 'middle', 'right', 'back', 'mid3', 'go', 'fast', 'slide', 'gap', 'dump'].includes(k)) { const p = of(t, r.setNo); add(p.h, 'set:' + k, v); add(p.half[r.set % 2].h, 'set:' + k, v); } });
    }

    const list = pack ? T().list(m, pack, raw).filter((r) => !r.R.quick) : [];
    for (const r of T().serves(list)) {
      put(r.team, r.num, r.set, 'ace', yes(r.ace));
      put(r.team, r.num, r.set, 'fault', yes(r.err));
      if (r.pass != null) put(r.team, r.num, r.set, 'allow', r.pass);
      habit(r.team, r.num, r.set, 'topspin', yes(r.type === 'Jump topspin'));
      if (/^[1-9]$/.test(String(r.zone))) habit(r.team, r.num, r.set, 'shortserve', yes([2, 3, 4].includes(+r.zone)));
    }
    for (const r of T().passes(list)) {
      if (r.pass == null) continue;
      put(r.team, r.num, r.set, 'pass', r.pass);
      put(r.team, r.num, r.set, 'good', yes(r.pass >= 2));
      put(r.team, r.num, r.set, 'aced', yes(r.ace));
    }
    for (const r of T().digs(list)) if (!r.cover) put(r.team, r.num, r.set, 'dig', yes(r.up));
    for (const r of T().blocks(list)) if (r.fate === 'stuff') { add(setOf(r.set)[r.team], 'stuff', 1); add(team[r.team].x, 'stuff', 1); if (r.num) add(of(r.team, r.num).x, 'stuff', 1); }

    // What the file, or the coach, took each player for. It can differ from match to match, so it is put to a vote later.
    for (const t of ['A', 'B']) for (const p of people[t].values()) {
      const own = rows.find((r) => r.a.team === t && r.num === p.num && r.pos);
      const said = pack && pack.teams[t] && pack.teams[t].players[p.num];
      p.guess = (own && own.pos) || (said && said.pos) || null;
      p.said = ['hit', 'pass', 'dig', 'off', 'ace'].reduce((n, k) => n + (p.x[k] ? p.x[k][0] : 0), 0);
    }
    if (pack) for (const R of pack.rallies) for (const t of ['A', 'B']) for (const n of (R.six && R.six[t]) || []) if (n) setOf(R.set).on[t].add(n);
    // Sets played, and what is counted by the set.
    for (const s of bySet.values()) for (const t of ['A', 'B']) for (const n of s.on[t]) of(t, n).sets++;
    const played = pack ? bySet.size : 0;
    for (const t of ['A', 'B']) {
      for (const who of [team[t], ...people[t].values()]) {
        const n = who === team[t] ? played : pack ? who.sets : 0;
        if (n) for (const [k, from] of [['digs', 'dig'], ['stuffs', 'stuff']]) { const v = who.x[from] ? (from === 'dig' ? who.x.dig[1] : who.x.stuff[0]) : 0; who.x[k] = [n, v, v]; } // counts vary about as much as they are high
        delete who.x.stuff;
      }
    }
    const scores = new Map(VB.points.sets(pack, m.bestOf).map((s) => [s.set, s]));
    const sets = [...bySet.values()].sort((a, b) => a.set - b.set).map((s) => {
      const c = scores.get(s.set);
      for (const t of ['A', 'B']) { s[t].stuffs = [1, s[t].stuff ? s[t].stuff[0] : 0, 0]; delete s[t].stuff; s[t].aces = [1, s[t].ace ? s[t].ace[1] : 0, 0]; }
      return { set: s.set, a: c ? c.a : null, b: c ? c.b : null, over: !!(c && c.over), won: c && c.over ? (c.a > c.b ? 'A' : 'B') : null, A: s.A, B: s.B };
    });
    return { m, sets, people, team, full: list.length > 0, other };
  }

  /* ---------- every match ---------- */
  /*
   * The position of each player: what most of their matches say, by how much they did in them, since one match may show too little.
   * A position on the roster that no match ever said is the coach's own, and wins.
   */
  function positions(tallies, rosterOf) {
    const votes = new Map();
    for (const y of tallies) for (const t of ['A', 'B']) for (const p of y.people[t].values()) {
      if (!p.guess) continue;
      const key = (t === 'A' ? y.m.teamA : y.m.teamB) + '|' + p.num;
      const v = votes.get(key) || votes.set(key, new Map()).get(key);
      v.set(p.guess, (v.get(p.guess) || 0) + p.said);
    }
    return (teamId, num) => {
      const mine = (rosterOf(teamId) || []).find((p) => p.num === num);
      const v = votes.get(teamId + '|' + num);
      const own = (mine && mine.pos) || null;
      if (!v || (own && !v.has(own))) return own;
      return [...v].sort((a, b) => b[1] - a[1] || (b[0] === own) - (a[0] === own))[0][0];
    };
  }

  /*
   * tallies: from every match. posOf(teamId, num): the position, or null. Returns the people and teams of the league, each with
   * what it did in each match, so that who it was against is still known.
   */
  function build(tallies, posOf) {
    const people = new Map();
    const teams = new Map();
    for (const y of tallies) {
      for (const t of ['A', 'B']) {
        const [id, vs] = t === 'A' ? [y.m.teamA, y.m.teamB] : [y.m.teamB, y.m.teamA];
        if (!teams.has(id)) teams.set(id, { id, teamId: id, x: {}, h: {}, half: [{ x: {}, h: {} }, { x: {}, h: {} }], games: [] });
        const g = teams.get(id);
        const into = (to, from) => { join(to.x, from.x); join(to.h, from.h); from.half.forEach((q, i) => { join(to.half[i].x, q.x); join(to.half[i].h, q.h); }); };
        into(g, y.team[t]);
        const game = { m: y.m, vs, x: y.team[t].x, by: {} };
        g.games.push(game);
        for (const p of y.people[t].values()) {
          const key = id + '|' + p.num;
          const pos = posOf(id, p.num) || null;
          if (!people.has(key)) people.set(key, { id: key, teamId: id, num: p.num, pos, sets: 0, x: {}, h: {}, half: [{ x: {}, h: {} }, { x: {}, h: {} }], games: [] });
          const w = people.get(key);
          w.sets += p.sets;
          into(w, p);
          w.games.push({ m: y.m, vs, x: p.x });
          const at = pos || '';
          join(game.by[at] || (game.by[at] = {}), p.x);
        }
      }
    }
    return { tallies, people: [...people.values()], teams: [...teams.values()], person: people, team: teams };
  }

  /*
   * The average at each position, and of everyone. All events count the same, so a player with 300 swings weighs more than one with 10.
   * least: players with at least this many are the ones the middle half is taken from.
   */
  const POS = ['OH', 'MB', 'OPP', 'S', 'DS'];
  function averages(people, { least = 20 } = {}) {
    const line = (list) => {
      const x = {};
      for (const p of list) join(x, p.x);
      const out = { players: list.length, x };
      for (const m of METRICS) {
        const vals = list.filter((p) => p.x[m.key] && p.x[m.key][0] >= (m.set ? 3 : least)).map((p) => mean(p.x[m.key])).sort((a, b) => a - b);
        out[m.key] = { v: mean(x[m.key]), n: x[m.key] ? x[m.key][0] : 0, sd: spread(x[m.key]), of: vals.length, lo: vals.length >= 4 ? T().quantile(vals, 0.25) : null, hi: vals.length >= 4 ? T().quantile(vals, 0.75) : null };
      }
      return out;
    };
    const out = { all: line(people) };
    for (const p of POS) out[p] = line(people.filter((x) => x.pos === p));
    return out;
  }
  const spread = (x) => (x && x[0] > 1 ? Math.sqrt(Math.max(0, x[2] / x[0] - (x[1] / x[0]) ** 2)) : 0);
  /* How a number stands against the average, as good1, good2, bad1 or bad2, by how unlikely luck alone is. */
  function stands(x, avg, m) {
    if (!x || !x[0] || !avg || avg.v == null || !avg.sd) return '';
    return VB.tone.grade((mean(x) - avg.v) / (avg.sd / Math.sqrt(x[0])), !m.up);
  }

  /* ---------- everyone on one line ---------- */
  /* The players of one position with at least `least` events, best first, each with its place. Level players share a place. */
  function ranked(people, key, pos, least) {
    const m = metric(key);
    const list = people.filter((p) => p.pos === pos && p.x[key] && p.x[key][0] >= least).map((p) => ({ p, v: mean(p.x[key]), n: p.x[key][0] })).sort((a, b) => (m.up ? b.v - a.v : a.v - b.v) || b.n - a.n);
    list.forEach((q, i) => { q.place = i && Math.abs(list[i - 1].v - q.v) < 1e-9 ? list[i - 1].place : i + 1; });
    return list;
  }
  /*
   * Dots of radius r side by side on a line: how far each one is off it, so that they touch and do not hide each other. xs in any
   * order. half: the farthest a middle may be. Where there is no room left they do overlap, at the least crowded height.
   */
  function swarm(xs, r, half) {
    const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
    const out = xs.map(() => 0);
    const placed = [];
    const levels = [0];
    for (let d = r; d <= half; d += r) levels.push(d, -d);
    let from = 0;
    for (const [x, i] of order) {
      while (from < placed.length && placed[from][0] < x - 2 * r) from++;
      const near = placed.slice(from);
      const free = (y) => near.reduce((least, q) => Math.min(least, Math.hypot(q[0] - x, q[1] - y)), Infinity);
      const y = levels.find((l) => free(l) >= 2 * r - 1e-6);
      out[i] = y != null ? y : levels.reduce((best, l) => (free(l) > free(best) + 1e-9 ? l : best), 0);
      placed.push([x, out[i]]);
    }
    return out;
  }

  /* ---------- who they played ---------- */
  /*
   * How much each team lifts or lowers what the other side does, for one measure. Every number is first held against the average
   * for its position. Then two things are told apart: how good a team is itself, and what playing against it does. A team seen
   * only a little is pulled toward average, by as much as chance alone would move it.
   * against(j, i): what j does to the others, from its matches with anyone but i. So a hitter is never judged by their own match.
   */
  function strength(league, key, avgs = averages(league.people)) {
    const base = (pos) => { const a = avgs[pos] && avgs[pos][key]; return a && a.n >= 100 ? a.v : avgs.all[key].v; };
    const cells = [];
    let [N, sq] = [0, 0];
    for (const t of league.teams) {
      for (const g of t.games) {
        let [n, c] = [0, 0];
        for (const [pos, x] of Object.entries(g.by)) {
          const e = x[key];
          if (!e) continue;
          const mu = base(pos);
          n += e[0];
          c += e[1] - e[0] * mu;
          sq += e[2] - 2 * mu * e[1] + e[0] * mu * mu;
        }
        N += n;
        if (n) cells.push({ i: t.id, j: g.vs, n, c });
      }
    }
    const none = { of: () => null, against: () => null, size: 0, cells };
    if (cells.length < 6 || !(sq > 0)) return none;
    const noise = sq / N;
    const [own, opp] = [new Map(), new Map()];
    for (const c of cells) { own.set(c.i, 0); opp.set(c.j, 0); }
    const [byI, byJ] = [S().groupBy(cells, (c) => c.i), S().groupBy(cells, (c) => c.j)];
    let [vi, vj] = [noise / 50, noise / 50];
    for (let k = 0; k < 200; k++) {
      let [si, sj] = [0, 0];
      for (const [i, cs] of byI) { const n = cs.reduce((a, c) => a + c.n, 0); const v = cs.reduce((a, c) => a + c.c - c.n * opp.get(c.j), 0) / (n + noise / vi); own.set(i, v); si += v * v + noise / (n + noise / vi); }
      for (const [j, cs] of byJ) { const n = cs.reduce((a, c) => a + c.n, 0); const v = cs.reduce((a, c) => a + c.c - c.n * own.get(c.i), 0) / (n + noise / vj); opp.set(j, v); sj += v * v + noise / (n + noise / vj); }
      vi = Math.max(1e-9, si / byI.size);
      vj = Math.max(1e-9, sj / byJ.size);
    }
    const against = (j, i) => {
      const cs = (byJ.get(j) || []).filter((c) => c.i !== i);
      if (!cs.length) return null;
      return cs.reduce((a, c) => a + c.c - c.n * own.get(c.i), 0) / (cs.reduce((a, c) => a + c.n, 0) + noise / vj);
    };
    return { against, size: Math.sqrt(vj), noise, cells, teams: byJ.size };
  }

  /*
   * One team's or player's number, and what it would be against average opponents. known: events against teams with other film.
   * Nothing is adjusted unless that is most of them.
   */
  function adjusted(who, key, st) {
    const x = who.x[key];
    if (!x || !x[0]) return null;
    let [sum, known] = [0, 0];
    const faced = [];
    for (const g of who.games) {
      const e = g.x[key];
      if (!e || !e[0]) continue;
      const d = st.against(g.vs, who.teamId);
      faced.push({ m: g.m, vs: g.vs, n: e[0], v: mean(e), d });
      if (d == null) continue;
      known += e[0];
      sum += e[0] * d;
    }
    const raw = mean(x);
    const push = known ? sum / x[0] : null; // the rest counts as average
    return { raw, n: x[0], known, faced, push, v: known * 2 >= x[0] ? raw - push : null };
  }

  /* ---------- what goes with winning ---------- */
  // Side-out and points are left out: they are the score itself. text: what being better at it means.
  const WINS = [
    { key: 'hit', label: 'Hit for a better number' }, { key: 'first', label: 'Killed more on first ball' }, { key: 'trans', label: 'Killed more in transition' },
    { key: 'miss', label: 'Made fewer hitting errors' }, { key: 'pass', label: 'Passed better' }, { key: 'good', label: 'More good passes' },
    { key: 'aces', label: 'More aces', fmt: (v) => (v == null ? '–' : v.toFixed(1).replace(/\.0$/, '')), up: true, of: 'set' }, { key: 'fault', label: 'Missed fewer serves' }, { key: 'dig', label: 'Kept up more of the balls they reached' },
    { key: 'stuffs', label: 'More stuff blocks', fmt: (v) => (v == null ? '–' : v.toFixed(1).replace(/\.0$/, '')), up: true, of: 'set' },
  ].map((w) => ({ ...(metric(w.key) || {}), ...w }));
  const LEAST = { hit: 8, first: 5, trans: 5, miss: 8, pass: 6, good: 6, fault: 6, dig: 5, aces: 1, stuffs: 1 }; // events a side needs in a set

  /* Every finished set, with both sides' numbers. */
  const setsOf = (tallies) => tallies.flatMap((y) => (y.full ? y.sets.filter((s) => s.won).map((s) => ({ ...s, m: y.m })) : []));
  const value = (s, t, w) => { const x = s[t][w.key]; return x && x[0] >= LEAST[w.key] ? mean(x) : null; };
  /*
   * How often the side that was better at something won the set. A set where both were the same is left out.
   * lo, hi: where the true share lies, 95 times in 100 (Wilson).
   */
  function wins(sets) {
    return WINS.map((w) => {
      let [n, k] = [0, 0];
      const rows = [];
      for (const s of sets) {
        const [a, b] = [value(s, 'A', w), value(s, 'B', w)];
        if (a == null || b == null || Math.abs(a - b) < 1e-9) continue;
        const better = (a > b) === w.up ? 'A' : 'B';
        n++;
        if (better === s.won) k++;
        rows.push({ s, better, won: better === s.won });
      }
      return { ...w, n, k, share: n ? k / n : null, ...range(k, n), rows };
    }).sort((p, q) => (q.share || 0) - (p.share || 0));
  }
  function range(k, n) {
    if (!n) return { lo: null, hi: null };
    const [z, p] = [1.96, k / n];
    const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
    const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
    return { lo: mid - half, hi: mid + half };
  }
  /* One side's own number in a set, in up to five groups of the same size, and how often each group won. */
  function ladder(sets, key, parts = 5) {
    const w = WINS.find((x) => x.key === key);
    const all = sets.flatMap((s) => ['A', 'B'].map((t) => ({ s, t, v: value(s, t, w), won: s.won === t }))).filter((x) => x.v != null).sort((a, b) => a.v - b.v);
    if (all.length < 40) return { w, bands: [], n: all.length };
    const cuts = [];
    for (let i = 1; i < parts; i++) { const c = all[Math.round((all.length * i) / parts)].v; if (c > all[0].v && !cuts.includes(c)) cuts.push(c); }
    const edges = [-Infinity, ...cuts, Infinity];
    const bands = edges.slice(1).map((hi, i) => { const rs = all.filter((x) => x.v >= edges[i] && x.v < hi); return { lo: rs.length ? rs[0].v : null, hi: rs.length ? rs[rs.length - 1].v : null, n: rs.length, k: rs.filter((x) => x.won).length, rows: rs }; }).filter((b) => b.n);
    return { w, n: all.length, bands: bands.map((b) => ({ ...b, share: b.k / b.n })) };
  }

  /* ---------- alike ---------- */
  const share = pct;
  // part: which kind of trait. src: 'h' for what they do, 'x' for how well.
  const f = (id, part, src, label, fmt) => ({ id, part, src, label, fmt });
  const TEAM = [
    f('left', 'sets', 'h', 'Sets to the left', share),
    f('middle', 'sets', 'h', 'Sets to the middle', share),
    f('right', 'sets', 'h', 'Sets to the right', share),
    f('back', 'sets', 'h', 'Sets to the back row', share),
    f('mid3', 'sets', 'h', 'Middle on a good pass', share),
    f('go', 'sets', 'h', 'Fast sets outside', share),
    f('slide', 'sets', 'h', 'Slides', share),
    f('gap', 'sets', 'h', 'Gap quicks', share),
    f('soft', 'shots', 'h', 'Tips and rolls', share),
    f('line', 'shots', 'h', 'Line, not cross', share),
    f('tool', 'shots', 'h', 'Swings off the block', share),
    f('deep', 'shots', 'h', 'Balls deep', share),
    f('topspin', 'serve', 'h', 'Jump topspin serves', share),
    f('shortserve', 'serve', 'h', 'Short serves', share),
    f('fault', 'serve', 'x', 'Missed serves', share),
    f('allow', 'serve', 'x', 'Pass allowed', two),
    f('pass', 'numbers', 'x', 'Pass average', two),
    f('hit', 'numbers', 'x', 'Hitting', eff),
    f('dig', 'numbers', 'x', 'Digs kept up', share),
  ];
  const SWINGS = [
    f('go', 'sets', 'h', 'Fast sets outside', share), f('back', 'sets', 'h', 'From the back row', share), f('outsys', 'sets', 'h', 'Swings off a bad pass', share), f('intrans', 'sets', 'h', 'Swings in transition', share),
    f('soft', 'shots', 'h', 'Tips and rolls', share), f('line', 'shots', 'h', 'Line, not cross', share), f('tool', 'shots', 'h', 'Swings off the block', share), f('deep', 'shots', 'h', 'Balls deep', share), f('short', 'shots', 'h', 'Balls short', share),
    f('kill', 'numbers', 'x', 'Kill %', share), f('miss', 'numbers', 'x', 'Hitting errors', share),
  ];
  const MIDDLE = [f('slide', 'sets', 'h', 'Slides', share), f('gap', 'sets', 'h', 'Gap quicks', share), f('one', 'sets', 'h', 'Quicks by the setter', share), ...SWINGS.filter((x) => ['intrans', 'soft', 'line', 'tool', 'deep', 'short', 'kill', 'miss'].includes(x.id)), f('stuffs', 'numbers', 'x', 'Blocks a set', two)];
  const PLAYER = {
    OH: [f('left', 'sets', 'h', 'Sets on the left', share), ...SWINGS, f('pass', 'numbers', 'x', 'Pass average', two), f('allow', 'serve', 'x', 'Pass allowed', two), f('topspin', 'serve', 'h', 'Jump topspin serves', share)],
    OPP: [f('right', 'sets', 'h', 'Sets on the right', share), f('fast', 'sets', 'h', 'Fast sets on the right', share), f('left', 'sets', 'h', 'Sets on the left', share), ...SWINGS.filter((x) => x.id !== 'go'), f('stuffs', 'numbers', 'x', 'Blocks a set', two), f('topspin', 'serve', 'h', 'Jump topspin serves', share)],
    MB: MIDDLE,
    S: [...['left', 'middle', 'right', 'back', 'mid3', 'go', 'slide', 'gap'].map((id) => { const t = TEAM.find((x) => x.id === id); return f('set:' + id, 'sets', 'h', t.label, share); }), f('set:dump', 'sets', 'h', 'Own attacks', share), f('off', 'numbers', 'x', 'Hitting off their sets', eff), f('dig', 'numbers', 'x', 'Digs kept up', share), f('stuffs', 'numbers', 'x', 'Blocks a set', two), f('allow', 'serve', 'x', 'Pass allowed', two), f('topspin', 'serve', 'h', 'Jump topspin serves', share)],
    DS: [f('pass', 'numbers', 'x', 'Pass average', two), f('aced', 'numbers', 'x', 'Aced', tenth), f('dig', 'numbers', 'x', 'Digs kept up', share), f('digs', 'numbers', 'x', 'Digs a set', per), f('allow', 'serve', 'x', 'Pass allowed', two), f('fault', 'serve', 'x', 'Missed serves', share), f('shortserve', 'serve', 'h', 'Short serves', share), f('topspin', 'serve', 'h', 'Jump topspin serves', share)],
  };

  /*
   * How alike a group of teams or players are. Each trait is held against how much that trait really differs in the group, with the
   * part that is only chance taken out. What is not known about someone, for lack of film, counts as unknown and not as average: so
   * a player with five swings is like nobody. like: 1 is the same, 0 is any two of the group, below 0 is less alike than that.
   */
  function traits(units, feats) {
    return feats.map((x) => {
      const got = units.map((u) => u[x.src][x.id]).filter((e) => e && e[0] >= 5);
      if (got.length < 6) return { ...x, real: 0 };
      const all = got.reduce((a, e) => [a[0] + e[0], a[1] + e[1], a[2] + e[2]], [0, 0, 0]);
      const noise = Math.max(1e-6, all[2] / all[0] - (all[1] / all[0]) ** 2);
      // How far apart they really are: the spread of their numbers, less what this many events would give by chance.
      const w = got.map((e) => e[0]);
      const W = w.reduce((a, b) => a + b, 0);
      const mu = got.reduce((a, e) => a + e[1], 0) / W;
      const q = got.reduce((a, e) => a + (e[0] * (e[1] / e[0] - mu) ** 2) / noise, 0);
      const real = Math.max(0, (q - (got.length - 1)) / (W - w.reduce((a, b) => a + b * b, 0) / W)) * noise;
      return { ...x, noise, mu, real, sd: Math.sqrt(real) };
    }).filter((x) => x.real > 0 && x.real / (x.real + x.noise / 30) > 0.05);
  }
  // Where someone stands on a trait, in steps of how much people really differ, and how much of that is known.
  function place(u, x) {
    const e = u[x.src][x.id];
    if (!e || !e[0]) return { z: 0, known: 0, v: null, n: 0 };
    const known = x.real / (x.real + x.noise / e[0]);
    return { z: known * ((e[1] / e[0] - x.mu) / x.sd), known, v: e[1] / e[0], n: e[0] };
  }
  function like(a, b, kinds) {
    let [d, n] = [0, 0];
    const each = kinds.map((x) => { const [p, q] = [place(a, x), place(b, x)]; const far = (p.z - q.z) ** 2 + (1 - p.known) + (1 - q.known); d += far; n++; return { x, p, q, far }; });
    return { like: n ? 1 - d / (2 * n) : 0, each };
  }
  /*
   * The others in order of likeness to one. each: trait by trait, the ones they share most first (both far from average, the same
   * way) and the ones that set them apart.
   */
  function nearest(one, units, feats) {
    const kinds = traits(units, feats);
    if (!kinds.length) return { kinds, list: [] };
    const list = units.filter((u) => u.id !== one.id).map((u) => {
      const got = like(one, u, kinds);
      const both = got.each.filter((e) => e.p.known > 0.4 && e.q.known > 0.4);
      return { u, like: got.like, each: got.each, same: both.filter((e) => Math.abs(e.p.z - e.q.z) < 0.6 && Math.min(Math.abs(e.p.z), Math.abs(e.q.z)) > 0.4 && e.p.z * e.q.z > 0).sort((a, b) => Math.min(Math.abs(b.p.z), Math.abs(b.q.z)) - Math.min(Math.abs(a.p.z), Math.abs(a.q.z))),
        apart: both.filter((e) => Math.abs(e.p.z - e.q.z) > 1.1).sort((a, b) => Math.abs(b.p.z - b.q.z) - Math.abs(a.p.z - a.q.z)) };
    }).sort((a, b) => b.like - a.like);
    return { kinds, list };
  }
  /*
   * Does likeness mean anything here? Each one's odd sets are put against everyone's even sets. n: how many could be tried.
   * ahead: the share of the others that their own other half beat, on average. Half of them is no better than guessing.
   */
  function check(units, feats, least = 1) {
    const kinds = traits(units, feats);
    const both = units.filter((u) => u.half.every((q) => Object.values(q.h).some((e) => e[0] >= least) || Object.values(q.x).some((e) => e[0] >= least)));
    if (both.length < 8 || !kinds.length) return { n: both.length, ahead: null };
    let sum = 0;
    for (const u of both) {
      const own = like(u.half[1], u.half[0], kinds).like;
      let [worse, all] = [0, 0];
      for (const v of both) { if (v === u) continue; all++; const l = like(u.half[1], v.half[0], kinds).like; worse += l < own ? 1 : l === own ? 0.5 : 0; }
      sum += worse / all;
    }
    return { n: both.length, ahead: sum / both.length };
  }

  VB.league = { METRICS, metric, FOR, POS, WINS, TEAM, PLAYER, tally, positions, build, averages, stands, ranked, swarm, strength, adjusted, setsOf, value, wins, range, ladder, traits, place, like, nearest, check, mean, join };
})(typeof window !== 'undefined' ? window : globalThis);
