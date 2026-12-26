/* Why they win and lose, lost sets: the sets a team lost, what the winners did there that others did not, and the clips. */
(function () {
  const VB = window.VB;
  const { h, ui, store, library } = VB;
  const B = VB.beaten;
  const FEW = 8; // lost sets shown at first

  const day = (m) => (m.date ? new Date(m.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');

  VB.views.beaten = function beaten(root) {
    const team = VB.app.team();
    root.append(VB.app.scopeHead('Why they win and lose'), VB.views.whyTabs('lost'));
    if (!team) return root.append(VB.app.noData());
    const got = VB.app.touches(true);
    if (!got.all.length) return root.append(VB.app.noTouches('rallies'));
    const sets = B.sets(got.matches, (m) => VB.points.sets(store.ralliesOf(m.id), m.bestOf), team.id);
    const [lost, won] = [sets.filter((s) => !s.won), sets.filter((s) => s.won)];
    if (!lost.length) return root.append(h('div', { class: 'blank-state' }, VB.teams.watermark(team), h('h2', {}, sets.length ? `${team.name} lost no set in this film` : 'No finished set in this film'), h('p', {}, 'Add a match where they lost one, and this page shows how.'), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches')));

    const has = new Set(got.matches.map((m) => m.id));
    const d = B.read(got.all, [...VB.app.rows(), ...VB.app.against()].filter((r) => has.has(r.m.id)), team.id);
    const base = (key) => library.league().averages().all[key];
    const minN = store.settings().minN;
    const box = h('div');
    root.append(box);
    library.page(box, () => {
      const list = B.compare(d, lost, won, base);
      const why = B.reasons(list);
      const play = (rs, t) => VB.watch(rs, `${team.name}, sets they lost: ${t}`);
      const than = won.length ? 'Won sets' : 'All teams';
      const table = (side, keep, most, empty) => {
        const rows = why.filter((x) => x.side === side && keep(x)).slice(0, most);
        if (!rows.length) return h('p', { class: 'blank-line' }, empty);
        return VB.views.sheet(side === 'them' ? 'The winners' : team.name, ['Lost sets', than, 'How sure'], rows.map((x) => ({
          label: x.label, plain: true, hint: `${x.noun}, ${x.n} counted`, n: x.n, rows: x.rows,
          cells: [{ text: x.fmt(x.lost), tone: x.bad ? (x.sure ? 'bad2' : 'bad1') : '' }, x.fmt(x.won), x.sure ? 'Stands out' : x.harm >= 1.6 ? 'Likely' : 'May be luck'],
        })), play, minN, 'why');
      };
      const points = d.points;
      const cards = (every) => (every ? lost : lost.slice(0, FEW)).map((s) => {
        const them = library.team(s.m.teamA === team.id ? s.m.teamB : s.m.teamA);
        const rs = points.filter((r) => `${r.m.id}|${r.set}` === s.key);
        const gone = rs.filter((r) => !r.won);
        const said = B.one(d, s, won.length ? won : [], base);
        return h('li', { class: 'lostset' }, VB.teams.badge(them), h('div', { class: 'lost-what' }, h('b', {}, `Set ${s.set}, ${s.us}–${s.them}`), h('span', { class: 'muted' }, `${them.name}, ${day(s.m)}`)),
          h('ul', {}, said.length ? said.map((x) => h('li', {}, `${x.side === 'us' ? team.name : them.name} ${x.label[0].toLowerCase()}${x.label.slice(1)}: `, h('b', {}, x.fmt(x.lost)), h('span', { class: 'muted' }, ` (${won.length ? 'sets they won' : 'average'} ${x.fmt(x.won)})`))) : h('li', { class: 'muted' }, 'Nothing was far from usual. It was close all over.')),
          h('div', { class: 'lost-go' }, h('button', { type: 'button', class: 'btn small', onclick: () => VB.watch(gone, `${team.name}: points lost in set ${s.set}, ${them.name}`) }, ui.icon('play', 12), `${gone.length} points lost`),
            h('button', { type: 'button', class: 'linkbtn', onclick: () => VB.watch(rs, `${team.name}: set ${s.set}, ${them.name}`) }, 'Whole set')));
      });
      const rest = h('div');
      const show = (every) => ui.swap(rest, h('ul', { class: 'lostsets' }, cards(every)), lost.length > FEW ? h('button', { type: 'button', class: 'linkbtn', onclick: () => show(!every) }, every ? 'Show fewer' : `Show all ${lost.length}`) : null);
      show(false);
      const by = [...new Set(lost.map((s) => (s.m.teamA === team.id ? s.m.teamB : s.m.teamA)))];
      ui.swap(box, h('p', { class: 'lede' }, `${team.name} lost ${lost.length} of ${ui.count(sets.length, 'finished set')} in this film, to ${by.length === 1 ? library.team(by[0]).name : ui.count(by.length, 'team')}. ${won.length ? 'This is what was different in those sets.' : 'They won none, so those sets are held against the average of all teams here.'}${VB.views.leftOut(got.without)} Click a line to watch it.`),
        h('div', { class: 'maps' },
          h('div', {}, h('section', {}, h('h2', {}, 'What the winners did differently'), table('them', (x) => !x.bad, 6, 'They played much the same way as the teams this one beat.')),
            h('section', {}, h('h2', {}, 'What the winners did better'), table('them', (x) => x.bad, 6, 'Nothing stands out from the sets this team won.'))),
          h('section', {}, h('h2', {}, `What went wrong for ${team.name}`), table('us', () => true, 10, `${team.name} did about the same in both.`))),
        h('p', { class: 'muted small' }, `${list.length} things were compared, so a few look different by luck alone. “Stands out” is more than luck gives even with that many.${lost.length < 4 || (won.length && won.length < 4) ? ' With this few sets, take it as a hint and check it on film.' : ''}${by.length > 1 ? ' The winners are not always the same team, so part of a difference can be who they were.' : ''}`),
        h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'The sets they lost'), h('button', { type: 'button', class: 'btn', onclick: () => { const keys = new Set(lost.map((s) => s.key)); VB.watch(points.filter((r) => !r.won && keys.has(`${r.m.id}|${r.set}`)), `${team.name}: points lost in lost sets`); } }, ui.icon('play', 14), 'Watch every point lost')),
          rest));
    });
  };
})();
