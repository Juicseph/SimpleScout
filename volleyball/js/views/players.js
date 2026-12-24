/* Reels made in one click: one for every player, and a recruiting video for one of them. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const S = VB.stats;
  const T = VB.touches;
  const R = VB.reels;
  const ROLE = { OH: 'Outside hitter', MB: 'Middle blocker', OPP: 'Opposite hitter', S: 'Setter', DS: 'Libero, defensive specialist' };

  // Everything this team did in some film, the way `VB.spotlight` wants it.
  function filmOf(team, matches) {
    const mine = (rs) => rs.filter((r) => r.teamId === team.id);
    const all = matches.filter((m) => store.ralliesOf(m.id)).flatMap((m) => T.list(m, store.ralliesOf(m.id), store.attacksOf(m.id)));
    const swings = mine(matches.flatMap((m) => S.enrichAll(store.attacksOf(m.id), m, store.settings().setTypes)));
    return { swings, serves: mine(T.serves(all)), passes: mine(T.passes(all)), digs: mine(T.digs(all)), blocks: mine(T.blocks(all)) };
  }
  const playersIn = (from) => { const n = new Map(); for (const rs of Object.values(from)) for (const r of rs) if (r.num) n.set(r.num, (n.get(r.num) || 0) + 1); return [...n].filter(([, k]) => k >= 5).sort((a, b) => b[1] - a[1]).map(([num]) => num); };
  const keyOf = (matches) => matches.map((m) => m.id).sort().join(',');
  const madeFor = (team, num, film) => R.all().find((r) => r.kind === 'player' && r.who && r.who.teamId === team.id && r.who.num === num && r.film === film);
  const lineOf = (team, matches) => (matches.length === 1 ? matches[0].title : `${team.name}, ${matches.length} matches`);

  async function make(team, num, matches, from) {
    const picks = VB.spotlight.pick(num, from, (id) => store.ralliesOf(id));
    return R.forPlayer({ team, num, picks, line: lineOf(team, matches), wsId: VB.app.ws().id, film: keyOf(matches) });
  }

  /* The reel for one player over the film in view: the one made before, trims and all, or a new one. */
  VB.views.playerReel = async function playerReel(num) {
    const team = VB.app.team();
    const ms = VB.app.scopeMatches();
    const old = madeFor(team, num, keyOf(ms));
    const id = old ? old.id : await make(team, num, ms, filmOf(team, ms));
    if (!id) return ui.toast(`Nothing to show for ${VB.app.who(num)} in this film yet.`);
    VB.app.go('#/reels/' + id);
  };

  VB.views.playerReels = function playerReels() {
    const team = VB.app.team();
    const ms = VB.app.scopeMatches();
    if (!team || !ms.length) return ui.toast('Add a match and tag it first.');
    const from = filmOf(team, ms);
    const film = keyOf(ms);
    const rows = playersIn(from).map((num) => ({ num, picks: VB.spotlight.pick(num, from, (id) => store.ralliesOf(id)) })).filter((x) => x.picks.best.length + x.picks.errors.length);
    const box = h('div');
    const go = (id) => { dlg.close(); VB.app.go('#/reels/' + id); };
    const one = (x) => make(team, x.num, ms, from);
    let busy = false;
    let made = false;
    function paint() {
      const left = rows.filter((x) => !madeFor(team, x.num, film));
      ui.swap(box, h('p', { class: 'muted' }, `${team.name}, ${ms.length === 1 ? ms[0].title : `${ms.length} matches`}. Each reel has the player's best plays, a few errors, and one thing to work on, picked by rule from the tags. Trim, reorder or take out clips before saving.`),
        rows.length ? h('div', { class: 'tablewrap' }, h('table', { class: 'plain preels' }, h('thead', {}, h('tr', {}, ['Player', 'Best', 'Errors', 'Work on', ''].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, rows.map((x) => { const old = madeFor(team, x.num, film);
            return h('tr', {}, h('th', { scope: 'row' }, VB.views.named(VB.app.who(x.num))), h('td', {}, String(x.picks.best.length)), h('td', {}, String(x.picks.errors.length)),
              h('td', { class: 'pr-work' }, x.picks.work ? [x.picks.work.label, h('small', {}, x.picks.work.say)] : h('span', { class: 'muted' }, 'Nothing stands out')),
              h('td', {}, h('button', { type: 'button', class: 'btn small', 'aria-label': `${old ? 'Open' : 'Make'} the reel for ${VB.app.who(x.num)}`, onclick: async () => go(old ? old.id : await one(x)) }, old ? 'Open' : 'Make')));
          })))) : h('p', {}, 'Nobody has enough tagged plays yet.'),
        h('div', { class: 'row' }, left.length ? h('button', { type: 'button', class: 'btn primary', onclick: async () => {
          if (busy) return;
          busy = true;
          let first = null;
          for (const x of left) { const id = await one(x); first = first || id; }
          busy = false;
          if (left.length === 1 && first) return go(first);
          paint();
          made = true;
          ui.toast(`${left.length} reels made`);
        } }, left.length === rows.length ? `Make all ${rows.length}` : `Make the other ${left.length}`) : h('p', { class: 'muted' }, 'Every player has a reel. Open one to trim it and save the video.')));
    }
    const dlg = ui.modal('A reel for every player', box, [], { class: 'wide', onclose: () => { if (made && location.hash.startsWith('#/reels')) VB.app.render(); } });
    paint();
  };

  /* ---- recruiting ---- */
  VB.views.recruiting = function recruiting(start) {
    const team = VB.app.team();
    const ms = VB.app.scopeMatches();
    if (!team || !ms.length) return ui.toast('Add a match and tag it first.');
    const from = filmOf(team, ms);
    const nums = playersIn(from);
    if (!nums.length) return ui.toast('Nobody has enough tagged plays yet.');
    let num = nums.includes(start) ? start : nums[0];
    const box = h('div', { class: 'form' });
    let rows = [];
    function paint() {
      rows = VB.spotlight.showcase(num, from, (id) => store.ralliesOf(id));
      const kinds = S.mix(rows, (r) => (r.touch ? r.kind : 'A')).map((m) => ui.count(m.n, { A: 'kill', S: 'ace', B: 'block', D: 'dig', R: 'pass' }[m.id] || 'play', m.id === 'R' ? 'passes' : undefined)).join(', ');
      const fields = h('div');
      bioFields(fields, { kind: 'recruit', who: { teamId: team.id, num } }, () => {}, () => {});
      ui.swap(box, h('label', { class: 'form-row' }, h('span', {}, 'Player'), ui.select(nums.map((n) => ({ value: n, label: VB.app.who(n) })), num, (v) => { num = v; paint(); })),
        h('p', { class: 'muted' }, rows.length ? `${kinds}, from ${ms.length === 1 ? ms[0].title : `${ms.length} matches`}. The player's main skill comes first, best play at the front.` : 'No kills, aces, blocks or good digs tagged for this player yet.'), fields);
    }
    ui.modal('Recruiting video', box, [{ label: 'Cancel', run() {} }, { label: 'Make video', kind: 'primary', run: async () => {
      if (!rows.length) { ui.toast('There are no plays to show for this player yet.'); return false; }
      const id = await R.recruit({ team, num, rows, wsId: VB.app.ws().id });
      VB.app.go('#/reels/' + id);
      return true;
    } }], { class: 'wide' });
    paint();
  };

  /*
   * The card a recruiting video opens with. Kept with the roster, so the next video has it too. live: after each key, done: after
   * each field.
   */
  function bioFields(box, reel, live, done) {
    const team = store.data.teams.get(reel.who.teamId);
    if (!team) return ui.swap(box, h('p', { class: 'muted' }, 'This team is gone.'));
    const p = () => { let x = team.roster.find((y) => y.num === reel.who.num); if (!x) { x = { num: reel.who.num, name: '', pos: null }; team.roster.push(x); team.roster.sort((a, b) => a.num - b.num); } return x; };
    const now = team.roster.find((x) => x.num === reel.who.num) || {};
    const bio = now.bio || {};
    const row = (key, label, hint) => h('label', { class: 'form-row' }, h('span', {}, label), h('input', { type: 'text', maxlength: 80, value: bio[key] || '', placeholder: hint || null,
      oninput: (e) => { const x = p(); x.bio = { ...(x.bio || {}), [key]: e.target.value.trim() }; live(); }, onchange: async () => { await store.put('teams', team); done(); } }));
    ui.swap(box, h('h3', {}, 'Opening card'), h('div', { class: 'form-3' }, row('name', 'Name', now.name || ''), row('position', 'Position', ROLE[now.pos] || ''), ...R.BIO.map(([key, label, hint]) => row(key, label, key === 'club' ? team.name : hint))),
      h('p', { class: 'muted small' }, 'Empty lines are left off. Anyone who gets the video can read this, so for a player under 18 use a coach\'s or parent\'s contact.'));
  }
  VB.views.bioFields = bioFields;
  VB.reels.ROLE = ROLE;
})();
