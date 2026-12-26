/*
 * What the list of schools does for the teams in the app. Each team is looked at once: a school the list knows gets its short
 * name, unless the coach typed one, and its logo and colors, when this copy of the app has them. After that they are the coach's.
 */
(function () {
  const VB = window.VB;
  const { store, conf } = VB;
  const pack = () => VB.LOGOS || { teams: {}, conferences: {} }; // only in a copy made with logos

  /* The team a stats file means: one that came with this name before, or the same school under another. */
  function called(name, among) {
    const list = [...store.data.teams.values()].filter(among);
    const s = conf.school(name);
    return list.find((t) => (t.fileNames || []).includes(name)) || (s && list.find((t) => conf.schoolOf(t) === s)) || null;
  }

  // The names an earlier version of the app gave teams out of a stats file.
  const early = (n) => n.replace(/^California State University,?\s+/i, 'Cal State ').replace(/^(The )?University of /i, '').replace(/ University$/i, '').trim();
  const untouched = (t) => (t.fileNames || []).some((n) => t.name === n || t.name === early(n));

  const PLANS = ['plays', 'receive', 'goals', 'cards', 'matchup', 'reels', 'aim', 'defenses'];
  /*
   * One school that came in under two names is one team, which keeps all the film and everything the coach gave either. Not when
   * they play each other, or when there are plans for both: that is for the coach to sort out.
   */
  function twin(t, plans) {
    const s = conf.schoolOf(t);
    const other = [...store.data.teams.values()].find((x) => x !== t && x.wsId === t.wsId && conf.schoolOf(x) === s);
    if (!other) return null;
    const ms = store.matchesOf(t.wsId);
    if (ms.some((m) => [m.teamA, m.teamB].includes(t.id) && [m.teamA, m.teamB].includes(other.id))) return null;
    const planned = (x) => plans.includes(x.id);
    if (planned(t) && planned(other)) return null;
    const film = (x) => ms.filter((m) => m.teamA === x.id || m.teamB === x.id).length;
    const [keep, gone] = [t, other].sort((a, b) => planned(b) - planned(a) || film(b) - film(a));
    return { keep, gone };
  }
  async function join({ keep, gone }) {
    const named = [keep, gone].find((t) => !untouched(t)); // the name a coach typed stays
    if (named) keep.name = named.name;
    for (const k of ['logo', 'colors', 'note', 'conf', 'listed']) if (keep[k] == null && gone[k] != null) keep[k] = gone[k];
    keep.fileNames = [...new Set([...(keep.fileNames || []), ...(gone.fileNames || [])])];
    keep.roster = [...keep.roster, ...gone.roster.filter((p) => !keep.roster.some((x) => x.num === p.num))].sort((a, b) => a.num - b.num);
    const ms = store.matchesOf(keep.wsId).filter((m) => m.teamA === gone.id || m.teamB === gone.id);
    for (const m of ms) for (const k of ['teamA', 'teamB']) if (m[k] === gone.id) m[k] = keep.id;
    if (ms.length) await store.put('matches', ...ms);
    await store.put('teams', keep);
    for (const w of store.data.workspaces.values()) if (w.home === gone.id) await store.put('workspaces', Object.assign(w, { home: keep.id }));
    await store.del('teams', gone.id);
  }

  /* Runs when the app opens and after teams were added. Says what it did, or nothing. */
  async function tidy() {
    const { teams: art } = pack();
    const fresh = () => [...store.data.teams.values()].filter((t) => t.wsId !== VB.SAMPLE.workspace.id && conf.schoolOf(t) && (!t.school || (!t.dressed && art[conf.schoolOf(t).name])));
    const todo = fresh();
    if (!todo.length) return null;
    const titled = [...store.data.matches.values()].filter((m) => m.title === VB.teams.titleOf(m));
    const plans = JSON.stringify(PLANS.map((k) => store.kv[k] || null));
    let joined = 0;
    for (const t of todo) {
      if (t.school || !store.data.teams.has(t.id)) continue;
      const pair = twin(t, plans);
      if (pair) { await join(pair); joined++; }
    }
    const put = new Set();
    const sorted = todo.filter((t) => !t.school && store.data.teams.has(t.id)).length;
    for (const t of fresh()) {
      const [s, ...others] = conf.schoolsOf(t);
      if (!t.school) {
        t.school = s.name;
        if (untouched(t) && ![...store.data.teams.values()].some((x) => x !== t && x.wsId === t.wsId && x.name.toLowerCase() === s.name.toLowerCase())) t.name = s.name;
        // Two schools an earlier version took for one, as with the two Miamis. New files go to the right one from here on.
        if (others.length) { t.mixed = others.map((x) => x.name); t.fileNames = t.fileNames.filter((n) => conf.school(n) === s); }
      }
      const a = art[s.name];
      if (a && !t.dressed) {
        t.dressed = true;
        if (!t.logo) { t.logo = a.logo; if (!t.colors) t.colors = a.colors; }
      }
      put.add(t);
    }
    if (put.size) await store.put('teams', ...put);
    // A match is named after its two teams, so it follows a new name.
    const moved = titled.filter((m) => m.title !== VB.teams.titleOf(m));
    moved.forEach((m) => { m.title = VB.teams.titleOf(m); });
    if (moved.length) await store.put('matches', ...moved);
    return { sorted, joined, conferences: new Set([...put].map(conf.of).filter(Boolean)).size };
  }

  VB.schools = { called, tidy, pack };
})();
