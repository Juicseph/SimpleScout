/*
 * What the set tracker knows and how it says it: clips, targets, who set and who hit, and every set of a clip as a row the screens can count.
 * The maths is in js/core/aim.js.
 */
(function () {
  const VB = window.VB;
  const { s, store } = VB;
  const A = VB.aim;
  const NAMES = { make: 'Make', close: 'Close', miss: 'Miss' };
  const EVERY = 5; // balls each, until the coach says otherwise
  const FILM = 'setfilm:'; // film of a live count, kept in this browser

  /* ---------- the records ---------- */
  const book = () => store.kv.aim || {};
  const save = (patch) => store.setKV('aim', { targets: {}, clips: [], ...book(), ...patch });
  const samples = () => (VB.SAMPLE_SETS ? VB.SAMPLE_SETS.clips : []);
  const isSample = (id) => samples().some((x) => x.id === id);
  const stored = () => book().clips || [];
  // The sample clips are there in the sample workspace until they are deleted. Once something on one is changed, the copy with the change counts.
  function clips(wsId = VB.app.ws().id) {
    const mine = stored().filter((c) => c.wsId === wsId);
    return [...mine, ...samples().filter((x) => x.wsId === wsId && !mine.some((c) => c.id === x.id) && !(book().gone || []).includes(x.id)).map((x) => structuredClone(x))].sort((a, b) => b.at - a.at);
  }
  const keep = (clip) => save({ clips: stored().some((c) => c.id === clip.id) ? stored().map((c) => (c.id === clip.id ? clip : c)) : [...stored(), clip] });
  const films = (clip) => [clip, clip.second].filter(Boolean);
  async function drop(clip) {
    await save({ clips: stored().filter((c) => c.id !== clip.id), ...(isSample(clip.id) ? { gone: [...(book().gone || []), clip.id] } : {}) });
    for (const f of films(clip)) { await store.delHandle(f.video.id); if (f.video.kept) await store.dropKV(FILM + f.video.id); }
  }

  /* ---------- kinds of set, targets, people ---------- */
  const types = () => VB.plays.callable(store.settings().setTypes);
  const MIX = 'mix'; // a clip with more than one kind of set: each one's kind is worked out
  const typeOf = (id) => types().find((t) => t.id === id) || { id, name: id, lane: 'left' };
  const targetOf = (id, hit) => A.target(typeOf(id), book().targets, hit);
  const ownTarget = (id, hit) => A.owns(id, book().targets, hit);
  const setTarget = (id, hit, t) => { const all = { ...(book().targets || {}) }; if (t) all[A.keyOf(id, hit)] = t; else delete all[A.keyOf(id, hit)]; return save({ targets: all }); };
  const kindsOf = (clip) => { const l = types().filter((t) => !clip.kinds || clip.kinds.includes(t.id)); return l.length ? l : types(); };
  const crew = (clip) => clip.setters || (clip.num ? [clip.num] : []);
  const line = (clip, type) => (clip.hitters && clip.hitters[type]) || [];
  const every = (clip) => (clip.every == null ? EVERY : clip.every);
  const only = (l) => (l.length === 1 ? l[0] : '');
  const goalsOf = (clip) => Object.fromEntries(kindsOf(clip).map((t) => [t.id, targetOf(t.id, only(line(clip, t.id)))]));
  const kinds = (clip) => (clip.type === MIX ? kindsOf(clip).map((t) => t.id) : [clip.type]);
  // Every target the clip's sets may be aimed at, to tell a set from any other ball.
  const allGoals = (clip) => kinds(clip).flatMap((k) => { const l = line(clip, k).filter((n) => ownTarget(k, n)); return [...(l.length && l.length === line(clip, k).length ? [] : [targetOf(k)]), ...l.map((n) => targetOf(k, n))]; });
  const player = (num) => { const t = VB.app.home(); return (num && t && t.roster.find((x) => x.num === num)) || null; };
  const nameOf = (num) => { const p = player(num); return num ? `#${num}${p && p.name ? ' ' + p.name : ''}` : ''; };

  /*
   * Every set of a clip that counts, in order: { clip, set, r (what read() makes of it), T, call, t (when it came down), type, num (setter),
   * hit (hitter), by, check, why, real (when it left the hands, in practice time), clock (against the clock: whose, and whether it was too late) }.
   * A call by the coach stands whatever the target does.
   */
  function rowsOf(clip) {
    const goals = clip.type === MIX ? goalsOf(clip) : null;
    const sets = (clip.sets || []).filter((x) => !x.out).sort((a, b) => a.t0 - b.t0);
    const order = crew(clip);
    const real = A.moments(sets);
    const clock = timed(clip) ? A.clocks(real, sets.map((x) => x.turn), order.length ? order : [''], clip.game.n) : null;
    const nums = clock ? clock.map((c) => c.num) : order.length > 1 ? A.turns(sets, order, every(clip), 'turn') : sets.map(() => order[0] || '');
    const type = sets.map((x) => x.type || (goals ? A.guess(x, goals) || kindsOf(clip)[0].id : clip.type));
    const hits = new Map();
    for (const k of new Set(type)) { const l = line(clip, k); const mine = sets.filter((_, i) => type[i] === k); if (l.length) A.turns(mine, l, 1, 'line').forEach((n, i) => hits.set(mine[i], n)); }
    return sets.map((set, i) => ({ ...row(clip, set, type[i], set.num || nums[i], set.hit || hits.get(set) || ''), real: real[i], ...(clock ? { clock: clock[i] } : {}) })).sort((a, b) => a.t - b.t);
  }
  function row(clip, set, type, num, hit, T = targetOf(type, hit)) {
    const r = A.read(set, T);
    return { clip, set, r, T, call: set.call || (r ? r.call : 'miss'), t: r ? r.t : set.t0, type, num, hit, by: !!set.call, check: !set.call && !!r && r.sure < A.SURE, why: r ? A.why(r, T, typeOf(type).lane, set.p[0][1]) : [] };
  }
  /*
   * The same rows as the clip's challenge sees them: { rows, rounds }. Each row also has play: { round, level, ends }. In a challenge with a
   * target that shrinks, a set is called at the size the target had by then. now: how far the practice has come, for a clock.
   */
  const timed = (clip) => !!clip.game && clip.game.kind === 'clock';
  function gameOf(clip, rows = rowsOf(clip), now = clip.until == null ? null : clip.until) {
    if (!clip.game) return { rows, rounds: [] };
    const small = (x, level) => (level ? { ...row(x.clip, x.set, x.type, x.num, x.hit, A.shrunk(x.T, level)), real: x.real } : x);
    const g = A.play(rows, clip.game, (x, level) => small(x, level).call, { order: crew(clip), now });
    return { rows: rows.map((x, i) => ({ ...small(x, g.at[i].level), play: g.at[i] })), rounds: g.rounds };
  }

  // The rounds as they stood with only these rows, at that moment of the practice: for a scoreboard that runs with a film or a drill.
  const roundsOf = (clip, rows, now = null) => (clip.game ? A.play(rows, clip.game, (x) => x.call, { order: crew(clip), now }).rounds : []);
  // One entry for a head to head, not one for each side of it.
  const results = (rounds) => rounds.filter((o) => !o.match || o === (o.match.sides.find((x) => x.num === o.match.win) || o.match.sides[0]));
  /*
   * Who sets the next ball: { num, left (seconds on their clock, or null when it has not started) }. rows: so far. turn: the setter the coach just
   * sent in. now: the moment of the practice.
   */
  function upNext(clip, rows, { turn = null, now = null } = {}) {
    const order = crew(clip);
    if (timed(clip)) {
      const c = rows.length ? rows[rows.length - 1].clock : null;
      if (turn != null || !c) return { num: turn || order[0] || '', left: null };
      const left = c.from + clip.game.n - (now == null ? rows[rows.length - 1].real : now);
      return left > 0 ? { num: c.num, left } : { num: order[(order.indexOf(c.num) + 1) % Math.max(1, order.length)] || '', left: null };
    }
    const sets = (clip.sets || []).filter((x) => !x.out);
    return { num: turn || (order.length > 1 ? A.turns([...sets, {}], order, every(clip), 'turn').pop() : order[0] || ''), left: null };
  }
  // The drill the clip was made for: what each setter has done of it. { list, now } as in js/core/aimlog.js, or null.
  const planOf = (clip, num, rows) => { const l = clip.plan && clip.plan[num]; return l && l.length ? VB.aimlog.progress(rows.filter((x) => x.num === num), l) : null; };
  // Films become drills: the people, the kinds of set and the plan for one or more setters. plans: { number: [blocks] }.
  function drillOf(plans) {
    const nums = Object.keys(plans);
    const list = [...new Set(nums.flatMap((n) => plans[n].map((b) => b.type)))];
    return { num: nums[0] || null, ...(nums.length > 1 ? { setters: nums, every: EVERY } : {}), type: list.length > 1 ? MIX : list[0], ...(list.length > 1 ? { kinds: types().map((t) => t.id).filter((id) => list.includes(id)) } : {}),
      plan: Object.fromEntries(nums.map((n) => [n, plans[n].map((b) => ({ type: b.type, n: b.n, goal: b.goal }))])) };
  }

  /* ---------- in words ---------- */
  const mph = (row) => (row.set.sp ? Math.round(row.set.sp * 2.23694) : null);
  const secs = (v) => (v == null ? '–' : `${v.toFixed(2)} s`);
  const say = (row) => (row.call === 'make' ? 'In the target' : row.why.length ? A.words(row.why) : row.r ? '' : 'Added by you');
  const facts = (row) => [row.r && row.r.sec != null ? `${secs(row.r.sec)}${row.r.time === 'fast' ? ' (fast)' : row.r.time === 'slow' ? ' (slow)' : ''}` : '', row.r ? `peak ${A.feet(row.r.peak)}${row.r.arc === 'low' ? ' (low)' : row.r.arc === 'high' ? ' (high)' : ''}` : '', mph(row) ? `${mph(row)} mph` : ''].filter(Boolean);
  const GAME = { first: ['First to a number of makes', 'makes'], row: ['Makes in a row', 'in a row'], shrink: ['Shrinking target', 'misses and it is over'], clock: ['Beat the clock', 'seconds'], duel: ['Head to head', 'balls each'] };
  const { count } = VB.ui;
  const gameName = (g) => ({ first: `First to ${g.n}`, row: `${g.n} in a row`, shrink: `Shrinking target, ${count(g.n, 'miss', 'misses')}`, clock: `Beat the clock, ${long(g.n)}`, duel: `Head to head, ${count(g.n, 'ball')} each` })[g.kind];
  const long = (v) => { const t = Math.round(v); return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min${t % 60 ? ` ${t % 60} s` : ''}`; };
  const clockFace = (v) => { const t = Math.max(0, Math.ceil(v)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
  const against = (o) => o.match.sides.map((x) => `${x.num ? '#' + x.num : 'No name'} ${x.make}`).join(', ');
  // How a round stands, for the scoreboard, and how it ended.
  const standing = (g, o) => ({ first: () => `${o.make} of ${g.n}`, row: () => `${o.streak} of ${g.n} in a row`, shrink: () => `${count(o.make, 'make')}, ${o.strikes} of ${g.n} misses`, clock: () => count(o.make, 'make'), duel: () => against(o) })[g.kind]();
  const ending = (g, o) => ({ first: () => `${count(g.n, 'make')} in ${count(o.n, 'set')}`, row: () => `${g.n} in a row in ${count(o.n, 'set')}`, shrink: () => `${count(o.make, 'make')} before ${count(g.n, 'miss', 'misses')}`, clock: () => `${count(o.make, 'make')} in ${long(g.n)}`, duel: () => { const [w, ...rest] = [...o.match.sides].sort((a, b) => (b.num === o.match.win) - (a.num === o.match.win)); return `${nameOf(w.num)} wins ${rest.length > 1 ? `with ${w.make}. ${rest.map((x) => `#${x.num} ${x.make}`).join(', ')}` : `${w.make} to ${rest[0].make}`}`; } })[g.kind]();
  // What is said with a set that ends a round, or that came after the buzzer.
  const closing = (g, r) => (r.clock && r.clock.late ? 'After the time, so it does not count' : r.play && r.play.ends ? `${{ shrink: 'Over: ', duel: '' }[g.kind] ?? 'Done: '}${ending(g, r.play.round)}` : null);

  // A call is a shape as well as a color.
  function mark(call, size = 16) {
    const g = s('svg', { viewBox: '-10 -10 20 20', width: size, height: size, class: `aim-mark ${call}`, 'aria-hidden': 'true' });
    g.append(shape(call));
    return g;
  }
  function shape(call, r = 7) {
    if (call === 'make') return s('circle', { r });
    if (call === 'close') return s('circle', { r: r - 1.2, class: 'ring' });
    return s('path', { d: `M${-r * 0.8} ${-r * 0.8}L${r * 0.8} ${r * 0.8}M${r * 0.8} ${-r * 0.8}L${-r * 0.8} ${r * 0.8}`, class: 'cross' });
  }

  VB.aimbook = { NAMES, MIX, EVERY, FILM, GAME, save, samples, isSample, stored, clips, keep, films, drop, types, typeOf, targetOf, ownTarget, setTarget, kindsOf, kinds, crew, line, every, goalsOf, allGoals, player, nameOf, rowsOf, gameOf, timed, roundsOf, results, upNext, planOf, drillOf, mph, secs, say, facts, gameName, long, clockFace, standing, ending, closing, mark, shape };
})();
