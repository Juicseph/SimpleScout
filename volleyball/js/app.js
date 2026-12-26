/* Shell: top bar, routing, and the team and film the reports are scoped to. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  // The menu: groups on the top line, the pages of the open group under it.
  const MENU = [
    ['Film', [['film', 'Matches'], ['rallies', 'Find rallies'], ['reels', 'Reels']]],
    ['Offense', [['attackers', 'Attackers'], ['tendencies', 'Tendencies'], ['setter', 'Setter']]],
    ['Serve and defense', [['serve', 'Serve and pass'], ['defense', 'Block and dig']]],
    ['Team', [['season', 'Season'], ['rotations', 'Rotations'], ['oncourt', 'Lineups'], ['story', 'Why they win and lose'], ['stops', 'Timeouts']]],
    ['Plan', [['report', 'Scouting report'], ['matchup', 'Matchup'], ['receive', 'Passing formations'], ['playbook', 'Playbook'], ['cards', 'Wristbands']]],
    ['League', [['averages', 'Averages'], ['wins', 'What wins sets'], ['teamslike', 'Similar teams and players', 'alike']]],
    ['Practice', [['practice', 'Practice replay'], ['settracker', 'Set tracker']]],
  ];
  const PART = { statcheck: 'film', beaten: 'story', playerslike: 'teamslike' }; // tabs and screens of another page
  // Addresses from before pages were joined: where each one went, and the part of that page to scroll to.
  const MOVED = { tempo: ['setter/speed/time'], 'setter/accuracy': ['setter/speed/spot'], 'setter/forecast': ['setter', 'forecast'], 'setter/middle': ['setter/best', 'middle'] };
  // What a link can ask of a page. The page keeps it, and the address goes back to the plain one, so a filter changed later is not undone.
  const ASKS = {
    tendencies: ([kind, x]) => { if (kind !== 'tells' || !x) return ''; VB.views.askTells(x); return 'tendencies'; },
    setter: ([tab, x]) => { if (tab !== 'speed' || !x) return ''; VB.views.askSpeed(x); return 'setter/speed'; },
    playerslike: ([num]) => { if (!num) return ''; VB.views.askAlike(num); return 'playerslike'; },
  };
  const NAV = MENU.flatMap(([, pages]) => pages);
  const been = new Map(); // the page last open in each group
  let leave = null;
  let scope = { wsId: null, teamId: null, matchIds: null };

  const ws = () => store.data.workspaces.get(scope.wsId);
  const team = () => store.data.teams.get(scope.teamId);
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  // conf: the conference on view in the row of teams. Without one it is the chosen team's. visit: where to go back to, see below.
  function setScope(patch) {
    scope = { ...scope, ...('teamId' in patch ? { conf: null, visit: null } : {}), ...patch };
    store.setKV('scope', scope);
  }

  // Teams with tagged attacks in this workspace, most tagged first. Before any tagging, every team that has a match.
  function scoutable() {
    const n = new Map();
    for (const m of store.matchesOf(scope.wsId)) {
      for (const t of [m.teamA, m.teamB]) if (!n.has(t)) n.set(t, 0);
      for (const a of store.attacksOf(m.id)) { const t = a.team === 'A' ? m.teamA : m.teamB; n.set(t, n.get(t) + 1); }
      const quick = ((store.ralliesOf(m.id) || {}).rallies || []).filter((r) => r.quick).length; // rallies tagged by who won say something about both
      for (const t of [m.teamA, m.teamB]) n.set(t, n.get(t) + quick);
    }
    const list = [...n].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ team: store.data.teams.get(id), count }));
    const film = list.some((x) => x.count) ? list.filter((x) => x.count) : list;
    // Then the teams the coach keeps on the list, with or without film.
    return [...film, ...store.teamsOf(scope.wsId).filter((t) => (t.listed || t.id === ws().home) && !film.some((x) => x.team.id === t.id)).map((t) => ({ team: t, count: 0 }))];
  }
  const matchesOfTeam = () => store.matchesOf(scope.wsId).filter((m) => m.teamA === scope.teamId || m.teamB === scope.teamId);
  const scopeMatches = () => matchesOfTeam().filter((m) => !scope.matchIds || scope.matchIds.includes(m.id));

  function repairScope() {
    if (!ws()) scope.wsId = ([...store.data.workspaces.values()][0] || {}).id || null;
    const list = scoutable();
    if (!list.some((x) => x.team.id === scope.teamId)) { const first = list.find((x) => x.team === home()) || list[0]; scope.teamId = first ? first.team.id : null; scope.matchIds = null; }
    if (scope.matchIds) {
      scope.matchIds = scope.matchIds.filter((id) => matchesOfTeam().some((m) => m.id === id));
      if (!scope.matchIds.length) scope.matchIds = null;
    }
  }

  function rows() {
    const types = store.settings().setTypes;
    return scopeMatches().flatMap((m) => VB.stats.enrichAll(store.attacksOf(m.id), m, types)).filter((r) => r.teamId === scope.teamId);
  }
  // Attacks by the teams this one faced, in the chosen film.
  const against = () => scopeMatches().flatMap((m) => VB.stats.enrichAll(store.attacksOf(m.id), m, store.settings().setTypes)).filter((r) => r.teamId !== scope.teamId);
  // The same for any team, over all the film it is in.
  const matchesWith = (teamId) => store.matchesOf(scope.wsId).filter((m) => m.teamA === teamId || m.teamB === teamId);
  const rowsOf = (teamId) => matchesWith(teamId).flatMap((m) => VB.stats.enrichAll(store.attacksOf(m.id), m, store.settings().setTypes)).filter((r) => r.teamId === teamId);
  const touchesOf = (teamId) => matchesWith(teamId).filter((m) => store.ralliesOf(m.id)).flatMap((m) => VB.touches.list(m, store.ralliesOf(m.id), store.attacksOf(m.id)));
  // Every touch in the chosen film, both teams. `without` counts matches that were tagged by hand or came as .xml only.
  // full: only rallies with their touches, without the ones tagged by who won.
  function touches(full) {
    const ms = scopeMatches();
    const packs = ms.filter((m) => store.ralliesOf(m.id) && (!full || VB.chart.told(store.ralliesOf(m.id)).length));
    return { all: packs.flatMap((m) => VB.touches.list(m, store.ralliesOf(m.id), store.attacksOf(m.id))).filter((r) => !full || !r.R.quick), matches: packs, without: ms.length - packs.length };
  }
  function who(num) {
    const p = team().roster.find((x) => x.num === num);
    return `#${num}${p && p.name ? ' ' + p.name : ''}`;
  }

  // Title row shared by every report: which team, which film. teamHead: for pages that always read all film.
  const scopeHead = (title, ...extra) => head(title, true, extra);
  const teamHead = (title, ...extra) => head(title, false, extra);
  function head(title, films, extra) {
    const teams = scoutable();
    const ms = matchesOfTeam();
    const label = !scope.matchIds ? (ms.length === 1 ? ms[0].title : `All film (${ms.length})`) : scope.matchIds.length === 1 ? store.data.matches.get(scope.matchIds[0]).title : `${scope.matchIds.length} matches`;
    const filmBtn = h('button', { type: 'button', class: 'btn has-caret', 'aria-haspopup': 'menu', onclick: (e) => openFilm(e.currentTarget) }, h('span', { class: 'cut-name' }, label), ui.icon('down', 14));
    function openFilm(anchor) {
      const on = (id) => !scope.matchIds || scope.matchIds.includes(id);
      ui.menu(anchor, [{ label: 'All film', checked: !scope.matchIds, run: () => { setScope({ matchIds: null }); render(); } }, '-',
        ...ms.map((m) => ({ label: m.title, checked: !!scope.matchIds && on(m.id), run: () => {
          let ids = scope.matchIds ? scope.matchIds.slice() : [];
          ids = ids.includes(m.id) ? ids.filter((x) => x !== m.id) : [...ids, m.id];
          setScope({ matchIds: ids.length && ids.length < ms.length ? ids : null });
          render();
        } }))]);
    }
    if (!teams.length) return h('div', { class: 'page-head' }, h('h1', {}, title), h('span', { class: 'grow' }), ...extra);
    const pick = (id) => {
      if (id === scope.teamId) { if (scope.visit) { setScope({ teamId: id }); render(); } return; }
      setScope({ teamId: id, matchIds: null });
      if (/^#\/attackers\//.test(location.hash)) go('#/attackers'); else render();
      const now = document.querySelector('.team-pick.on');
      if (now) now.focus({ preventScroll: true });
    };
    const box = document.createDocumentFragment();
    box.append(VB.teams.row(teams.map((t) => t.team), scope.teamId, pick, { conf: scope.conf, mine: home(), show: (id) => {
      setScope({ conf: id });
      render();
      const now = document.querySelector('.conf-pick select');
      if (now) now.focus({ preventScroll: true });
    } }), VB.teams.heading(title, team(), films ? scopeMatches() : ms, films && ms.length ? filmBtn : null, ...extra));
    const back = scope.visit && scope.visit.wsId === scope.wsId && store.data.teams.get(scope.visit.teamId);
    if (back) box.append(h('p', { class: 'visiting' }, `The menu goes back to ${back.name}. `, h('button', { type: 'button', class: 'linkbtn', onclick: () => { setScope({ teamId: scope.teamId, matchIds: scope.matchIds }); render(); } }, `Stay with ${team().name}`)));
    return box;
  }
  // A team that is on the list but in no match yet.
  const noFilm = () => h('div', { class: 'blank-state' }, VB.teams.watermark(team()), h('h2', {}, `No film of ${team().name} yet`), h('p', {}, 'Add a match they played in, and this page fills in.'), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches'));
  const without = () => team() && !matchesOfTeam().length;
  const noData = () => (without() ? noFilm() : h('div', { class: 'blank-state' }, h('h2', {}, 'No attacks tagged yet'), h('p', {}, team() ? `Open a match and tag ${team().name}'s attacks to fill this page.` : 'Add a match, tag some attacks, and this page fills in.'), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches')));

  // For reports that need more than attacks.
  const noTouches = (what) => (without() ? noFilm() : h('div', { class: 'blank-state' }, h('h2', {}, `No ${what} in this film`), h('p', {}, what === 'rallies' ? 'This page reads rallies. Import the match’s .dvw file to fill it in, or mark who won each one in the film room, under Quick.' : 'This page reads every touch. Import the match’s .dvw file to fill it in, or tag every touch yourself in the film room.'), h('button', { type: 'button', class: 'btn primary', onclick: importFile }, 'Import a stats file')));

  function wsMenu(anchor) {
    const all = [...store.data.workspaces.values()];
    ui.menu(anchor, [{ heading: 'My teams' },
      ...all.map((w) => ({ label: w.name, checked: w.id === scope.wsId, run: () => { setScope({ wsId: w.id, teamId: null, matchIds: null }); go('#/film'); } })),
      { label: 'Add a team', run: addTeam },
      ws() ? { label: `Rename ${ws().name}`, run: renameTeam } : null,
      '-',
      ws() && store.teamsOf(scope.wsId).length ? { label: home() ? 'Change my team' : 'Choose my team', run: () => VB.teams.mine() } : null,
      { label: 'Teams and logos', run: () => VB.teams.dialog() },
      { label: 'Settings', run: () => VB.views.settingsDialog() },
      { label: `Automatic backup${{ ready: ': on', locked: ': paused', lost: ': paused' }[VB.backups.state.on] || ''}`, run: () => VB.backups.dialog() },
      { label: 'Back up everything', run: saveAll },
      { label: 'Open a backup or a shared match', run: importFile },
      '-',
      store.data.matches.has(VB.SAMPLE.matches[0].id) || store.data.matches.has(VB.SAMPLE.matches[1].id)
        ? { label: 'Remove sample data', run: () => ui.confirm('Remove the sample data?', 'Its two matches and tags go away. Anything you added stays. You can bring the sample back from this menu.', 'Remove sample', async () => { await store.removeSample(); go('#/film'); }) }
        : { label: 'Bring back sample data', run: async () => { await store.addSample(); setScope({ wsId: VB.SAMPLE.workspace.id, teamId: null, matchIds: null }); go('#/film'); } },
    ]);
  }
  const saveAll = () => { ui.download(`side-out-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store.backup())); ui.toast('Backup saved to your downloads. Video files are not inside it.'); };
  function nameDialog(title, value, label, save) {
    const input = h('input', { value, maxlength: 60, 'aria-label': 'Team name', placeholder: 'Team name' });
    ui.modal(title, h('div', { class: 'form' }, input), [{ label: 'Cancel', run() {} }, { label, kind: 'primary', run: async () => { const v = input.value.trim(); if (!v) return false; await save(v); } }]);
  }
  const addTeam = () => nameDialog('Add a team', '', 'Add team', async (name) => {
    const w = { id: store.uid(), name };
    await store.put('workspaces', w);
    setScope({ wsId: w.id, teamId: null, matchIds: null });
    go('#/film');
  });
  const renameTeam = () => nameDialog('Rename team', ws().name, 'Save', async (name) => { const w = ws(); w.name = name; await store.put('workspaces', w); render(); });
  async function importFile() {
    const files = await ui.pickFile('.json,.dvw,.xml', true);
    if (!files.length) return;
    const stats = files.filter((x) => VB.importer.isStats(x.name));
    if (stats.length) return VB.views.importStats(stats);
    const [f] = files;
    try {
      await VB.backups.open(f);
    } catch (e) {
      ui.toast(e instanceof SyntaxError ? 'That file is not a Side Out backup.' : e.message);
    }
  }

  // A report wears the colors of the team it is about.
  const REPORTS = ['attackers', 'tendencies', 'rotations', 'setter', 'serve', 'defense', 'rallies', 'oncourt', 'story', 'matchup', 'receive', 'playbook', 'cards', 'stops', 'beaten', 'season', 'report', 'averages', 'wins', 'teamslike', 'playerslike'];
  // Buttons, tabs and highlights follow it too. What good, bad and a kill look like never changes, so reports read alike.
  const chrome = (c) => { for (const k of ['app', 'app-ink', 'lit', 'lit-ink']) { if (c) document.documentElement.style.setProperty('--' + k, c[k]); else document.documentElement.style.removeProperty('--' + k); } };
  /*
   * My team: the one the coach chose, or the school the workspace is named after, or the longest name in it. Every report is about it
   * until another team is picked in the row of teams.
   */
  const home = () => {
    if (!ws()) return null;
    const [list, s] = [store.teamsOf(scope.wsId), VB.conf.school(ws().name)];
    return list.find((t) => t.id === ws().home) || (s && list.find((t) => VB.conf.schoolOf(t) === s)) || list.filter((t) => ws().name.toLowerCase().includes(t.name.toLowerCase())).sort((a, b) => b.name.length - a.name.length)[0] || null;
  };
  async function setHome(id) {
    await store.put('workspaces', Object.assign(ws(), { home: id }));
    setScope({ teamId: id, matchIds: null });
    render();
  }
  // The app opens on my team, whoever was on view last time. Not again when the page is only loaded afresh.
  function openHome() {
    let again = false;
    try { again = sessionStorage.getItem('open') === '1'; sessionStorage.setItem('open', '1'); } catch (e) { /* blocked storage: opens at home each time */ }
    if (!again && scope.visit) setScope(scope.visit);
    repairScope();
    const mine = home();
    if (!again && mine && team() !== mine && scoutable().some((x) => x.team === mine)) setScope({ teamId: mine.id, matchIds: null });
  }
  /* A link to another team's page is a visit: the menu leads back to the team that was picked. */
  function visit(patch) {
    const { wsId, teamId, matchIds } = scope;
    const back = scope.visit || { wsId, teamId, matchIds };
    setScope(patch);
    if (patch.teamId !== back.teamId || scope.wsId !== back.wsId) setScope({ visit: back });
  }
  const homeward = (e) => {
    if (!scope.visit || e.ctrlKey || e.metaKey || e.shiftKey) return;
    setScope(scope.visit);
    if (location.hash === e.currentTarget.getAttribute('href')) render();
  };
  // The page on view, for the slim bar: its name, and a menu to the pages beside it and to the other groups.
  let here = null; // [group, its pages, the page]
  const pageName = () => (here ? here[1].find(([id]) => id === here[2])[1] : '');
  function pageMenu(anchor) {
    if (!here) return;
    const to = (id) => { if (scope.visit) setScope(scope.visit); go('#/' + id); };
    ui.menu(anchor, [{ heading: here[0] }, ...here[1].map(([id, label]) => ({ label, checked: id === here[2], run: () => to(id) })), '-',
      ...MENU.filter(([group]) => group !== here[0]).map(([group, pages]) => ({ label: group, run: () => to(been.get(group) || (pages.find((x) => !VB.ready.why(x[2] || x[0])) || pages[0])[0]) }))]);
  }
  function wear(el, t, against) {
    const c = VB.tone.team(t.colors);
    chrome(c);
    const d = against && VB.tone.team(against.colors);
    el.classList.add('team');
    for (const [k, v] of Object.entries({ team: c.band, 'team-ink': c.ink, 'team-2': c.stripe, 'team-deep': c.deep, 'team-dark': c.dark, 'team-away': c.away, 'team-b-away': d ? d.away : c.away, 'team-b': d ? d.band : c.band, 'team-b-ink': d ? d.ink : c.ink, 'team-b-2': d ? d.stripe : c.stripe, 'team-2-ink': VB.tone.inkOn(c.stripe), 'team-b-2-ink': VB.tone.inkOn(d ? d.stripe : c.stripe) })) el.style.setProperty('--' + k, v);
  }

  function render() {
    if (leave) { leave(); leave = null; }
    ui.hideTip();
    document.querySelectorAll('.menu').forEach((m) => m.remove());
    repairScope();
    let [page, ...args] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const plain = (to) => { history.replaceState(null, '', `#/${to}`); [page, ...args] = to.split('/'); };
    const [to, part] = MOVED[[page, ...args].join('/')] || [];
    if (to) plain(to);
    if (!VB.pages.includes(page)) page = 'film';
    if (!ws()) {
      document.body.className = '';
      document.body.replaceChildren(h('main', { class: 'page' }, h('div', { class: 'blank-state' }, h('h2', {}, 'Which team do you coach?'), h('p', {}, 'You can add more later, such as a club team and a college team.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: addTeam }, 'Add a team'), h('button', { type: 'button', class: 'btn', onclick: async () => { await store.addSample(); render(); } }, 'Load sample data')))));
      return;
    }
    const rest = ASKS[page] && ASKS[page](args);
    if (rest) plain(rest);
    const main = h('main', { class: 'page ' + page });
    if (REPORTS.includes(page) && team()) wear(main, team()); else chrome(home() && home().colors ? VB.tone.team(home().colors) : null);
    const back = VB.stay.hold({ page, about: `${args.join('/')}|${scope.wsId}|${scope.teamId}` });
    const inRoom = page === 'room';
    const empty = ([id, , rule]) => VB.ready.why(rule || id);
    const at = PART[page] || page;
    const [group, open] = MENU.find(([, pages]) => pages.some(([id]) => id === at)) || [];
    if (group) been.set(group, at);
    here = group ? [group, open, at] : null;
    const bar = inRoom ? null : h('header', { class: 'topbar' }, h('a', { class: 'brand', href: '#/film' }, brandMark(), VB.APP_NAME),
      h('nav', { 'aria-label': 'Main' }, MENU.map(([label, pages]) => {
        const lit = pages.find((x) => !empty(x));
        return ui.idle(h('a', { href: '#/' + (been.get(label) || (lit || pages[0])[0]), onclick: homeward, class: pages === open ? 'on' : '', 'aria-current': pages === open ? 'true' : null }, label), lit ? '' : empty(pages[0]));
      })),
      h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark', 'aria-haspopup': 'menu', onclick: (e) => wsMenu(e.currentTarget) }, h('span', { class: 'cut-name' }, ws().name), ui.icon('down', 14)));
    const sub = inRoom || !open ? null : h('nav', { class: 'subbar', 'aria-label': 'Pages' }, open.map((x) => ui.idle(h('a', { href: '#/' + x[0], onclick: homeward, class: at === x[0] ? 'on' : '', 'aria-current': at === x[0] ? 'page' : null }, x[1]), empty(x))));
    const warn = store.saving ? null : h('div', { class: 'warnbar', role: 'alert' }, 'This browser is blocking local storage, so nothing you tag will be kept. Leave private browsing, or export before you close.');
    document.body.className = inRoom ? 'dark-room' : '';
    document.body.replaceChildren(...[bar, sub, warn, main].filter(Boolean));
    ui.keepToast();
    for (const el of document.querySelectorAll('nav .on')) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // on a phone the menus scroll
    document.title = `${(NAV.find(([id]) => id === (page === 'statcheck' ? '' : at)) || ['', page === 'statcheck' ? 'Stats file check' : 'Film room'])[1]} – ${VB.APP_NAME}`;
    leave = VB.views[page](main, args) || null;
    if (typeof leave !== 'function') leave = null;
    const tab = main.querySelector('nav.tabs .on'); // and so do the tabs of a page
    if (tab) tab.parentNode.scrollLeft = tab.offsetLeft - tab.parentNode.offsetLeft - 16;
    VB.teams.settle(main);
    VB.slim.fit(main);
    back(main);
    VB.slim.look();
    const seen = part && main.querySelector(`[data-part="${part}"]`);
    if (seen) seen.scrollIntoView();
  }

  // A court seen from above with one attack across it.
  const brandMark = () => VB.s('svg', { viewBox: '0 0 28 28', width: 28, height: 28, 'aria-hidden': 'true' }, VB.s('rect', { width: 28, height: 28, rx: 6, fill: '#d0390f' }),
    VB.s('path', { d: 'M7.500 4.500h13v19h-13zM5.500 14h17', fill: 'none', stroke: '#fff', 'stroke-width': 1.6 }), VB.s('path', { d: 'M9.800 20.500Q9.500 17.500 11 15.600L18 7.500', fill: 'none', stroke: '#fff', 'stroke-width': 1.8, 'stroke-linecap': 'round' }), VB.s('circle', { cx: 18, cy: 7.5, r: 1.9, fill: '#fff' }));

  VB.pages = ['film', 'room', 'statcheck', 'rallies', 'oncourt', 'story', 'receive', 'attackers', 'tendencies', 'rotations', 'setter', 'serve', 'defense', 'matchup', 'playbook', 'cards', 'stops', 'beaten', 'season', 'report', 'averages', 'wins', 'teamslike', 'playerslike', 'reels', 'practice', 'settracker'];
  VB.app = { pageName, pageMenu, ws, team, home, setHome, visit, wear, go, render, setScope, rows, against, touches, touchesOf, rowsOf, matchesWith, who, scopeHead, teamHead, scopeMatches, noData, noTouches, saveAll, openFile: importFile };

  store.open().then(async () => {
    scope = { ...scope, ...(store.kv.scope || {}) };
    await VB.views.addStarter();
    const did = await VB.schools.tidy();
    openHome();
    addEventListener('hashchange', render);
    render();
    if (did && did.sorted && did.conferences > 1 && store.teamsOf(ws().id).length > VB.teams.FEW) ui.toast(`${did.sorted} teams sorted into ${did.conferences} conferences.${did.joined ? ` ${ui.count(did.joined, 'team')} here under two names ${did.joined === 1 ? 'is' : 'are'} now one.` : ''}`);
    await VB.backups.start();
    VB.folder.look();
  });
})();
