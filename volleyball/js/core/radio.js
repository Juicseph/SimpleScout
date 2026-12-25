/*
 * The radio call: what a computer voice says over a rally, and when. It says only what the touches of the match say: who served, passed,
 * set, hit, dug and blocked, how the point ended, and the score. Nothing is heard or seen in the picture. Pure functions.
 *   script(R, who)      the lines of one rally: { hi, dt, text, short, w, kind }. hi: the touch it goes with, dt: seconds after it.
 *   plan(lines, ...)    which of them fit before the next one matters more, and when each starts.
 *   track(rallies, ...) the same for a whole film.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});

  // What a voice should say for a player: how the coach says it sounds, else the last name, else the number.
  function spoken(p, num) {
    const n = VB.points.named(num);
    if (p && p.say && p.say.trim()) return p.say.trim();
    const last = p && p.name ? p.name.trim().replace(/^.*,\s*$/, '').split(/\s+/).pop() : '';
    // "J. Smith" and "Jane Smith" both give Smith. A name that is only an initial is no name.
    if (last && last.replace(/\./g, '').length > 1) return last;
    return n ? `number ${n}` : '';
  }

  /* Who is who in one match: { name: {A, B}, of(team, num) }. */
  function cast(teamA, teamB) {
    const by = {};
    for (const [t, team] of [['A', teamA], ['B', teamB]]) by[t] = new Map(((team && team.roster) || []).map((p) => [String(p.num), p]));
    return { name: { A: (teamA && ((teamA.say || '').trim() || teamA.name)) || 'Home', B: (teamB && ((teamB.say || '').trim() || teamB.name)) || 'Visitors' }, of: (t, num) => (VB.points.named(num) ? spoken(by[t].get(String(num)), num) : '') };
  }

  // Where a set goes, in a word or two. types: the coach's set types, which know the lane.
  function whereTo(type, types) {
    const t = (types || []).find((x) => x.id === type);
    if (!t) return '';
    if (/dump/i.test(t.id)) return 'dump';
    if (/slide/i.test(t.id + t.name)) return 'slide';
    if (/pipe/i.test(t.id + t.name)) return 'pipe';
    return { left: 'outside', middle: 'middle', right: 'right side', back: 'back row' }[t.lane] || '';
  }

  const score = (who, a, b) => (a === b ? `${a} all` : a > b ? `${who.name.A} ${a}, ${b}` : `${who.name.B} ${b}, ${a}`);

  /*
   * R: a rally with set, a, b, serve, won and hits. opts: types (set types), typeOf(hi) the set type of an attack, over: the set was won on
   * this point, opens: nothing came before it in this set.
   * w is how much a line matters. The end of the rally beats everything, then who is being set.
   */
  function script(R, who, { types = VB.DEFAULT_SET_TYPES, typeOf = () => null, over = false, opens = false } = {}) {
    const H = R.hits || [];
    const out = [];
    const add = (hi, dt, w, kind, text, short) => { if (text) out.push({ hi, dt, w, kind, text, short: short || text }); };
    const name = (h) => who.of(h.team, h.num);
    if (!H.length) return out;
    const E = VB.points.ending(R);
    const last = H.length - 1;
    const ends = E.k !== 'open' && E.k !== 'point';
    const [s] = H;
    if (s.skill === 'S') {
      const n = name(s) || who.name[s.team];
      add(0, null, 30, 'serve', opens ? `Set ${R.set}. ${n} to serve for ${who.name[s.team]}` : `${score(who, R.a, R.b)}. ${n} to serve`, `${n} to serve`);
    }
    H.forEach((h, i) => {
      const n = name(h);
      const prev = H[i - 1];
      const next = H[i + 1];
      const done = i === last && ends;
      if (h.skill === 'R' && !done) {
        if (h.grade === '#') add(i, 0.05, 4, 'pass', n && `perfect pass, ${n}`, n);
        else if (h.grade === '-') add(i, 0.05, 5, 'pass', n && `tough pass, ${n}`, 'tough pass');
        else if (h.grade === '/') add(i, 0.05, 7, 'pass', n ? `overpassed by ${n}` : 'overpass', 'overpass');
        else add(i, 0.05, 3, 'pass', n && `passed by ${n}`, n);
      }
      if (h.skill === 'E' && next && next.skill === 'A' && next.team === h.team) {
        const to = name(next);
        const lane = whereTo(typeOf(i + 1), types);
        const from = n && n !== to ? `${n} sets ` : '';
        const text = !to ? '' : lane === 'outside' ? `${to} outside` : lane === 'middle' ? `middle to ${to}` : lane === 'right side' ? `right side, ${to}` : lane === 'back row' ? `${to} from the back row` : lane === 'slide' ? `slide, ${to}` : lane === 'pipe' ? `pipe, ${to}` : `to ${to}`;
        add(i, 0.05, 14, 'set', from && lane === 'outside' ? `${from}${to} outside` : text, to);
      }
      if (h.skill === 'A' && !done) {
        if (whereTo(typeOf(i), types) === 'dump' && n) add(i, 0.02, 10, 'swing', `${n} dumps it`);
        else if (!(prev && prev.skill === 'E' && prev.team === h.team)) add(i, 0.02, 8, 'swing', n && `${n} swings`, n);
      }
      if (h.skill === 'B' && !done && next) add(i, 0.05, 2, 'block', 'off the block');
      if (h.skill === 'D' && !done && h.grade !== '=') {
        const cover = prev && prev.skill === 'B' && prev.team !== h.team;
        add(i, 0.05, 6, 'dig', n && (cover ? `covered by ${n}` : `dug by ${n}`), n && (cover ? `${n} covers` : `${n} digs`));
      }
      if (h.skill === 'F' && !done && next && next.team !== h.team) add(i, 0.05, 5, 'free', `free ball for ${who.name[next.team]}`, 'free ball');
    });
    if (!ends) return out;
    const by = E.by && E.by.team ? who.of(E.by.team, E.by.num) : '';
    const w = R.won;
    const [a, b] = [R.a + (w === 'A' ? 1 : 0), R.b + (w === 'B' ? 1 : 0)];
    const l = H[last];
    const how = {
      ace: ['Ace', by && `Ace, ${by}`],
      kill: ['Kill', by && `Kill, ${by}`],
      block: ['Blocked', by && `Blocked by ${by}`],
      error: [`Point, ${who.name[w]}`, l.skill === 'S' ? `${by || 'The'} serve is an error`.replace(/^(?!The)(.*) serve is an error$/, '$1 misses the serve') : l.skill === 'A' ? by && `Hitting error, ${by}` : by && `Error, ${by}`],
    }[E.k];
    add(last, 0.1, 100, 'end', how[1] || how[0], how[0]);
    add(last, null, over ? 60 : 20, 'score', over ? `${who.name[w]} wins set ${R.set}, ${Math.max(a, b)} ${Math.min(a, b)}` : score(who, a, b));
    return out;
  }

  /* How long a voice takes for a line, in seconds. pace: characters a second, which the app learns from the voice itself. */
  const PACE = 14;
  const secs = (text, pace = PACE) => 0.1 + text.length / pace;

  /*
   * Picks the lines to say. times: seconds of each touch, by its place in the rally. rate: how fast the film runs, so half speed leaves
   * twice the room. until: where talking has to stop, when the next rally is close. A line may start up to LATE seconds after its moment,
   * and is said in its short form, or not at all, when the long one would talk over something that matters more. Gives [{ at, end, text, kind, hi }].
   */
  const LATE = 0.45;
  const LEAD = 0.25; // the server is named before the ball is hit
  function plan(lines, times, { rate = 1, pace = PACE, from = -Infinity, until = Infinity } = {}) {
    const long = (text) => secs(text, pace) * rate; // in seconds of film
    const known = lines.filter((l) => times[l.hi] != null);
    const items = known.map((l, i) => ({ ...l, i, t: l.dt == null ? null : times[l.hi] + l.dt * rate }));
    // The score comes right after the ending, whenever that is done.
    const serve = items.find((l) => l.kind === 'serve');
    const main = items.filter((l) => l.t != null).sort((p, q) => p.t - q.t || p.i - q.i);
    const forms = (l) => (l.short === l.text ? [[l.text, l.w]] : [[l.text, l.w + 1], [l.short, l.w]]);
    let states = [{ busy: -Infinity, worth: 0, said: null }];
    if (serve) {
      const t = times[serve.hi] - LEAD * rate;
      for (const [text, w] of forms(serve)) { const at = t - long(text); if (at >= from) states.push({ busy: t, worth: w, said: { at, end: t, text, kind: 'serve', hi: serve.hi, back: null } }); }
    }
    for (const l of main) {
      const more = [];
      for (const st of states) {
        const at = Math.max(l.t, st.busy);
        if (at - l.t > LATE * rate || at < from) continue;
        for (const [text, w] of forms(l)) {
          const end = at + long(text);
          if (end > until && l.kind !== 'end') continue;
          more.push({ busy: end, worth: st.worth + w, said: { at, end, text, kind: l.kind, hi: l.hi, back: st.said } });
        }
      }
      // Keep only states nothing else beats: free sooner and worth more.
      const all = [...states, ...more].sort((p, q) => p.busy - q.busy || q.worth - p.worth);
      states = [];
      let best = -1;
      for (const st of all) if (st.worth > best) { states.push(st); best = st.worth; }
    }
    const top = states[states.length - 1];
    const out = [];
    for (let x = top.said; x; x = x.back) out.unshift({ at: x.at, end: x.end, text: x.text, kind: x.kind, hi: x.hi });
    const after = items.find((l) => l.kind === 'score');
    const end = out.find((x) => x.kind === 'end');
    if (after && end) { const at = end.end + 0.15 * rate; if (at + long(after.text) <= until) out.push({ at, end: at + long(after.text), text: after.text, kind: 'score', hi: after.hi }); }
    return out;
  }

  /*
   * The call of a whole film. rallies: in order, { key, lines, times }. from: where the film starts playing. Between two rallies there is room
   * for the ending and the score, then for who serves next. The score is said again before a serve only when it was not just said.
   */
  const FRESH = 9; // seconds after which the score is worth hearing again
  function track(rallies, { rate = 1, pace = PACE, from = -Infinity, until = Infinity } = {}) {
    const out = [];
    const first = (r) => r.times.find((t) => t != null);
    const last = (r) => r.times.reduce((a, t) => (t == null ? a : t), null);
    const live = rallies.filter((r) => last(r) != null && last(r) >= from - 0.3 && first(r) < until);
    let score = -Infinity; // when it was last said
    live.forEach((r, i) => {
      const next = live[i + 1];
      const serveOf = (x) => x.lines.find((l) => l.kind === 'serve');
      const need = next && serveOf(next) ? (LEAD + 0.1 + secs(serveOf(next).short, pace)) * rate : 0;
      const stop = Math.min(until, next ? first(next) - need : Infinity);
      const before = out[out.length - 1];
      const start = Math.max(from, before ? before.end + 0.1 * rate : -Infinity);
      const again = first(r) - score > FRESH * rate;
      const lines = again ? r.lines : r.lines.map((l) => (l.kind === 'serve' ? { ...l, text: l.short } : l));
      for (const x of plan(lines, r.times, { rate, pace, from: start, until: stop })) { out.push({ ...x, key: r.key }); if (x.kind === 'score') score = x.at; }
    });
    return out;
  }

  /* A film where only attacks are tagged: each swing by itself. No score, since nobody wrote down who served. */
  function swing(a, who, types) {
    const n = who.of(a.team, a.num);
    const lane = whereTo(a.type, types);
    const at = { 'right side': ' on the right side', outside: ' outside', middle: ' in the middle', slide: ' on the slide', pipe: ' on the pipe', 'back row': ' from the back row' }[lane] || '';
    const say = { kill: ['Kill', n && `Kill, ${n}`, n && `Kill, ${n}${at}`], error: ['Hitting error', n && `Hitting error, ${n}`, null], blocked: ['Blocked', n && `${n} is blocked`, null] }[a.result] || ['', n && `${n} swings`, n && `${n}${at}`];
    const short = say[1] || say[0];
    return short ? [{ hi: 0, dt: 0.1, w: a.result === 'dug' ? 10 : 100, kind: a.result === 'dug' ? 'swing' : 'end', text: say[2] || short, short }] : [];
  }

  VB.radio = { spoken, cast, whereTo, script, swing, plan, track, secs, PACE, LATE, LEAD };
})(typeof window !== 'undefined' ? window : globalThis);
