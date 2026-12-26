/*
 * The whole library as one league, kept in memory. A match is read once and again only after it changed, so a page about
 * 156 matches opens as fast as a page about one.
 */
(function () {
  const VB = window.VB;
  const { store, h } = VB;
  const L = VB.league;
  const kept = new Map(); // match id -> { rev, y }
  let types = null;
  let now = { rev: -1 };

  const matches = () => (VB.app.ws() ? store.matchesOf(VB.app.ws().id).filter((m) => m.teamA && m.teamB) : []);
  const fresh = (m) => { const k = kept.get(m.id); return !!k && k.rev === store.revOf(m.id); };
  function read(m) {
    if (!fresh(m)) kept.set(m.id, { rev: store.revOf(m.id), y: L.tally(m, store.ralliesOf(m.id), store.attacksOf(m.id), store.settings().setTypes) });
    return kept.get(m.id).y;
  }
  // Other set types change what every swing is called.
  const sift = () => { const t = JSON.stringify(store.settings().setTypes); if (t !== types) { types = t; kept.clear(); } };
  const waiting = () => { sift(); return matches().filter((m) => !fresh(m)); };

  /* The league: people, teams, averages, and what is worked out from them on demand. */
  function league() {
    sift();
    const ws = VB.app.ws().id;
    if (now.rev === store.rev && now.ws === ws) return now;
    const ms = matches();
    const tallies = ms.map(read);
    const posOf = L.positions(tallies, (id) => (store.data.teams.get(id) || {}).roster);
    const all = L.build(tallies, posOf);
    const memo = new Map();
    const once = (key, make) => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key); };
    now = { rev: store.rev, ws, ...all, posOf, matches: ms, once };
    now.averages = (conf = '') => once('avg:' + conf, () => L.averages(conf ? all.people.filter((p) => confOf(p.teamId) === conf) : all.people));
    now.strength = (key) => once('str:' + key, () => L.strength(all, key, now.averages()));
    return now;
  }
  const team = (id) => store.data.teams.get(id) || { id, name: 'Unknown team', roster: [] };
  const confOf = (id) => VB.conf.of(team(id));
  const who = (teamId, num) => { const p = (team(teamId).roster || []).find((x) => x.num === num); return `#${num}${p && p.name ? ' ' + p.name : ''}`; };

  /*
   * Calls back with the league. When many matches have not been read yet, it reads them a few at a time and says how far it is, so
   * the page stays alive. say(done, all). The answer is dropped when `alive` says nobody is looking anymore.
   */
  async function when(alive, then, say) {
    const todo = waiting();
    if (todo.length > 12) {
      let at = performance.now();
      for (let i = 0; i < todo.length; i++) {
        read(todo[i]);
        if (performance.now() - at < 40) continue;
        if (say) say(i + 1, todo.length);
        await new Promise((ok) => setTimeout(ok));
        if (!alive()) return;
        at = performance.now();
      }
    }
    if (alive()) then(league());
  }

  /* A page that needs every match: shows how far it is, then draws. */
  function page(root, draw) {
    const bar = h('i');
    const note = h('div', { class: 'reading', role: 'status' }, h('p', {}, `Reading ${matches().length} matches…`), h('div', { class: 'reading-bar' }, bar));
    root.append(note);
    when(() => note.isConnected, (g) => { note.remove(); draw(g); }, (i, n) => { bar.style.width = `${(100 * i) / n}%`; });
  }

  // "Outside average", as said next to a number.
  const POS_SAY = { OH: 'Outside average', MB: 'Middle average', OPP: 'Opposite average', S: 'Setter average', DS: 'Back row average' };
  /*
   * Writes the average next to the numbers on another page: into every tile that names its measure. pos: the position to compare
   * with, or nothing for everyone. Nothing is written while there is too little to call it an average.
   */
  function fill(root, posOf) {
    if (!root.querySelector('[data-avg]') || matches().length < 3) return;
    when(() => root.isConnected, (g) => {
      const pos = typeof posOf === 'function' ? posOf(g) : posOf;
      const avg = g.averages()[pos] || g.averages().all;
      for (const el of root.querySelectorAll('[data-avg]')) {
        const m = L.metric(el.dataset.avg);
        const a = avg[m.key];
        if (!a || a.n < 100) continue;
        el.textContent = `${POS_SAY[pos] || 'All teams'} ${m.fmt(a.v)}`;
        el.title = `From ${a.n.toLocaleString()} ${m.of === 'serve in' ? 'serves in' : `${m.of}${/s$/.test(m.of) ? 'es' : 's'}`} in ${g.matches.length} matches. See League, Averages.`;
      }
    });
  }

  VB.library = { read: (m) => { sift(); return read(m); }, league, when, page, fill, matches, team, confOf, who, POS_SAY };
})();
