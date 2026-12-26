/* Similar teams and players: who plays the same way, trait by trait, and what to do with it. */
(function () {
  const VB = window.VB;
  const { h, ui, library } = VB;
  const L = VB.league;
  const S = VB.stats;
  const PARTS = [{ value: '', label: 'Everything' }, { value: 'sets', label: 'Sets' }, { value: 'shots', label: 'Shots' }, { value: 'serve', label: 'Serving' }, { value: 'numbers', label: 'Results' }];
  const see = { teams: '', players: '', conf: '', pconf: '', open: null, more: false };
  let player = { team: null, num: null };
  // One page with two tabs. A link from a hitter's page asks for that player.
  const TITLE = 'Similar teams and players';
  const tabs = (on) => ui.tabs(TITLE, [['teams', '#/teamslike', 'Teams', VB.ready.why('teamslike')], ['players', '#/playerslike', 'Players', VB.ready.why('playerslike')]], on);
  VB.views.askAlike = (num) => { player = { team: (VB.app.team() || {}).id, num }; see.open = null; };
  // A number wears its own team's color, whichever team is on view.
  const suit = (teamId) => { const c = VB.tone.team(library.team(teamId).colors); return { '--team': c.band, '--team-ink': c.ink }; };

  const kindsOf = (feats, part) => feats.filter((x) => !part || x.part === part);
  const val = (x, p) => (p.v == null ? '–' : x.fmt(p.v));
  const shared = (list) => list.slice(0, 3).map((e) => h('li', {}, `${e.x.label} `, h('b', {}, `${val(e.x, e.p)} and ${val(e.x, e.q)}`), h('span', { class: 'muted' }, ` (avg ${e.x.fmt(e.x.mu)})`)));
  const split = (list) => list.slice(0, 2).map((e) => h('li', {}, `${e.x.label} `, h('b', {}, `${val(e.x, e.p)} against ${val(e.x, e.q)}`)));

  /* The list both pages show. one: { name, badge }. face(u): how someone is shown. acts(u): buttons in the opened line. */
  function table({ one, got, face, acts, what, repaint }) {
    const shown = got.list.filter((x) => x.like > 0.05);
    const list = shown.slice(0, see.more ? 24 : 8);
    if (!list.length) return h('p', { class: 'blank-line' }, `Nobody here is clearly like ${one}. More film can change that.`);
    return [h('ol', { class: 'alikes' }, list.map((x) => {
      const on = see.open === x.u.id;
      const pct = Math.round(Math.max(0, x.like) * 100);
      return h('li', { class: on ? 'on' : '' },
        h('div', { class: 'alike' }, face(x.u),
          h('div', { class: 'alike-how' }, h('span', { class: 'meter plainer' }, h('b', {}, String(pct)), h('i', { 'aria-hidden': 'true' }, h('u', { style: { width: `${pct}%` } })))),
          h('ul', { class: 'alike-same' }, x.same.length ? shared(x.same) : h('li', { class: 'muted' }, 'Close to each other, and to the average, on most things')),
          h('ul', { class: 'alike-apart' }, x.apart.length ? split(x.apart) : h('li', { class: 'muted' }, 'Nothing far apart')),
          h('button', { type: 'button', class: 'btn small', 'aria-expanded': String(on), 'aria-label': `${on ? 'Close' : 'Compare with'} ${what(x.u)}`, onclick: () => { see.open = on ? null : x.u.id; repaint(); } }, on ? 'Close' : 'Compare')),
        on ? h('div', { class: 'alike-all' }, h('div', { class: 'tablewrap' }, h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ['', one, what(x.u), 'Average'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', {}, x.each.map((e) => h('tr', {}, h('th', { scope: 'row' }, e.x.label), h('td', { class: e.p.known < 0.4 ? 'few' : null }, val(e.x, e.p)), h('td', { class: e.q.known < 0.4 ? 'few' : null }, val(e.x, e.q)), h('td', { class: 'muted' }, e.x.fmt(e.x.mu))))))),
          h('p', { class: 'muted small' }, 'Faded numbers rest on too little film to say much, and count for little.'), h('div', { class: 'row' }, acts(x.u))) : null);
    })), shown.length > 8 ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { see.more = !see.more; repaint(); } }, see.more ? 'Show fewer' : `Show ${Math.min(24, shown.length)}`) : null];
  }
  const head = (who) => h('div', { class: 'alike alike-top', 'aria-hidden': 'true' }, h('span', {}, who), h('span', {}, 'How alike'), h('span', {}, 'What they share'), h('span', {}, 'What sets them apart'), h('span', {}));
  const scale = 'How alike: 100 is the same, 0 is any two of them. Only what is known from their film counts, so a few swings are never enough to look alike.';
  /* Whether likeness holds up on this film, said plainly. */
  function trust(c, who) {
    if (c.ahead == null) return `Too few ${who} with enough film to check how well this works yet.`;
    const p = Math.round(c.ahead * 100);
    return p < 60 ? `Take this with care: on this film it is hardly better than guessing. The odd sets of ${who} matched their own even sets better than ${p}% of the others did, and guessing gives 50%.`
      : `Checked on this film: the odd sets of ${c.n} ${who} were each matched against everyone’s even sets, and on average their own came out ahead of ${p}% of the others. Guessing gives 50%.`;
  }
  const confPick = (units, value, on) => {
    const n = new Map();
    for (const u of units) { const c = library.confOf(u.teamId); if (c) n.set(c, (n.get(c) || 0) + 1); }
    return n.size < 2 ? null : ui.select([{ value: '', label: 'All conferences' }, ...[...n].map(([id, k]) => ({ value: id, label: `${VB.conf.label(id)} (${k})` })).sort((a, b) => a.label.localeCompare(b.label))], value, on, { 'aria-label': 'Conference' });
  };
  const narrow = (got, conf) => (conf ? { ...got, list: got.list.filter((x) => library.confOf(x.u.teamId) === conf) } : got);
  const goTo = (teamId, page) => { VB.app.visit({ teamId, matchIds: null }); VB.app.go('#/' + page); };

  /* ---------- teams ---------- */
  VB.views.teamslike = function teamslike(root) {
    const team = VB.app.team();
    root.append(VB.app.teamHead(TITLE), tabs('teams'));
    if (!team || !library.matches().length) return root.append(VB.app.noData());
    const box = h('div');
    root.append(box);
    library.page(box, draw);
    function draw(g) {
      const units = g.teams.filter((t) => t.x.hit && t.x.hit[0] >= VB.ready.NEED.swings);
      const me = units.find((t) => t.id === team.id);
      if (!me || units.length < VB.ready.NEED.teams) return ui.swap(box, h('div', { class: 'blank-state' }, h('h2', {}, me ? 'Too few teams to compare' : `Too little film of ${team.name}`), h('p', {}, me ? `This page needs at least 6 teams with 40 swings each. There ${units.length === 1 ? 'is' : 'are'} ${units.length} here.` : 'It takes at least 40 of their swings to say how they play.'), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches')));
      const feats = kindsOf(L.TEAM, see.teams);
      const all = g.once(`teams:${team.id}:${see.teams}`, () => L.nearest(me, units, feats));
      const check = g.once(`teamcheck:${see.teams}`, () => L.check(units, feats));
      const again = () => VB.stay.during(() => draw(g));
      ui.swap(box, h('p', { class: 'lede' }, `Which of the ${units.length} teams with enough film play most like ${team.name}: who they set, how they swing, how they serve, and what comes of it. A team like your next opponent is one to learn from: see how others beat it.`),
        h('div', { class: 'picks' }, ui.segmented(PARTS, see.teams, (v) => { see.teams = v; see.open = null; again(); }, 'Compare by'), confPick(units, see.conf, (v) => { see.conf = v; again(); })),
        head('Team'), table({
          one: team.name, got: narrow(all, see.conf), repaint: again, what: (u) => library.team(u.id).name,
          face: (u) => h('div', { class: 'alike-who' }, VB.teams.badge(library.team(u.id)), h('div', {}, h('b', {}, library.team(u.id).name), h('small', {}, `${library.confOf(u.id) ? VB.conf.label(library.confOf(u.id)) + ', ' : ''}${ui.count(u.games.length, 'match', 'matches')}`))),
          acts: (u) => [h('button', { type: 'button', class: 'btn primary', onclick: () => goTo(u.id, 'beaten') }, `See how ${library.team(u.id).name} got beat`), h('button', { type: 'button', class: 'btn', onclick: () => goTo(u.id, 'attackers') }, 'Their attackers'),
            h('button', { type: 'button', class: 'btn', onclick: () => VB.watch(VB.app.rowsOf(u.id), `${library.team(u.id).name}: every swing`) }, ui.icon('play', 14), 'Watch their swings')],
        }), h('p', { class: 'muted small' }, `${scale} ${trust(check, 'teams')}`));
    }
  };

  /* ---------- players ---------- */
  const ONE = { OH: 'outside', MB: 'middle', OPP: 'opposite', S: 'setter', DS: 'back row player' };
  const MANY = { OH: 'outsides', MB: 'middles', OPP: 'opposites', S: 'setters', DS: 'back row players' };
  const NEED = { OH: ['hit', 30], OPP: ['hit', 25], MB: ['hit', 20], S: ['off', 60], DS: ['dig', 15] };
  const SAY = { hit: 'swings', off: 'balls set', dig: 'dig tries' };
  const count = (p) => { const [k] = NEED[p.pos]; return p.x[k] ? p.x[k][0] : 0; };
  const enough = (p) => !!NEED[p.pos] && count(p) >= NEED[p.pos][1];
  // Positions where someone on this team can be held against enough others.
  VB.views.alikeKnown = (g, teamId) => Object.keys(NEED).filter((pos) => { const all = g.people.filter((p) => p.pos === pos && enough(p)); return all.length >= VB.ready.NEED.people && all.some((p) => p.teamId === teamId); });

  VB.views.playerslike = function playerslike(root) {
    const team = VB.app.team();
    const pick = h('span');
    root.append(VB.app.teamHead(TITLE, pick), tabs('players'));
    if (!team || !library.matches().length) return root.append(VB.app.noData());
    const box = h('div');
    root.append(box);
    library.page(box, draw);
    function draw(g) {
      const mine = g.people.filter((p) => p.teamId === team.id && p.pos && NEED[p.pos] && count(p) > 0).sort((a, b) => L.POS.indexOf(a.pos) - L.POS.indexOf(b.pos) || count(b) - count(a));
      if (!mine.length) return ui.swap(box, h('p', { class: 'blank-line' }, `No players of ${team.name} with a position in this film.`));
      const known = VB.views.alikeKnown(g, team.id);
      const now = (player.team === team.id && mine.find((p) => p.num === player.num)) || mine.filter(enough).sort((a, b) => known.includes(b.pos) - known.includes(a.pos) || count(b) - count(a))[0] || mine[0];
      player = { team: team.id, num: now.num };
      const again = () => VB.stay.during(() => draw(g));
      ui.swap(pick, ui.select(L.POS.map((pos) => ({ label: VB.byId(VB.POSITIONS, pos).plural, options: mine.filter((p) => p.pos === pos).map((p) => ({ value: p.num, label: `${library.who(team.id, p.num)} (${count(p)} ${SAY[NEED[pos][0]]})` })) })).filter((x) => x.options.length), now.num, (v) => { player.num = v; see.open = null; again(); }, { 'aria-label': 'Player' }));
      const [name, pos] = [library.who(team.id, now.num), now.pos];
      const units = g.people.filter((p) => p.pos === pos && enough(p));
      const need = `${NEED[pos][1]} ${SAY[NEED[pos][0]]}`;
      if (!enough(now) || units.length < VB.ready.NEED.people) return ui.swap(box, h('div', { class: 'blank-state' }, h('h2', {}, enough(now) ? `Too few ${MANY[pos]} to compare` : `Too little film of ${name}`), h('p', {}, enough(now) ? `This page needs at least 6 ${MANY[pos]} with ${need} each. There ${units.length === 1 ? 'is' : 'are'} ${units.length} here.` : `It takes at least ${need} to say how ${ONE[pos] === 'outside' || ONE[pos] === 'opposite' ? 'an' : 'a'} ${ONE[pos]} plays. There are ${count(now)}.`), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches')));
      const parts = PARTS.filter((x) => !x.value || L.PLAYER[pos].some((f) => f.part === x.value));
      if (!parts.some((x) => x.value === see.players)) see.players = '';
      const feats = kindsOf(L.PLAYER[pos], see.players);
      const got = g.once(`people:${now.id}:${see.players}`, () => L.nearest(now, units, feats));
      const check = g.once(`peoplecheck:${pos}:${see.players}`, () => L.check(units, feats));
      const at = (u) => `${library.who(u.teamId, u.num)}`;
      const line = (u) => (pos === 'DS' ? `${L.metric('pass').fmt(L.mean(u.x.pass))} pass average` : pos === 'S' ? `${S.eff(L.mean(u.x.off))} off their sets` : `${S.eff(L.mean(u.x.hit))} on ${u.x.hit[0]}`);
      const watch = (u) => VB.watch(pos === 'S' ? VB.app.rowsOf(u.teamId).filter((r) => r.setNo === u.num) : pos === 'DS' ? VB.app.touchesOf(u.teamId).filter((r) => r.teamId === u.teamId && r.num === u.num) : VB.app.rowsOf(u.teamId).filter((r) => r.num === u.num), `${at(u)}, ${library.team(u.teamId).name}`);
      ui.swap(box, h('div', { class: 'main-head' }, h('h2', {}, VB.views.named(name)), VB.views.pos(pos, VB.byId(VB.POSITIONS, pos).name), h('span', { class: 'muted' }, line(now)), h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn', onclick: () => watch(now) }, ui.icon('play', 14), 'Watch')),
        h('p', { class: 'lede' }, `Which of the ${units.length} ${MANY[pos]} with at least ${need} play most like ${name}.`),
        h('div', { class: 'picks' }, ui.segmented(parts, see.players, (v) => { see.players = v; see.open = null; again(); }, 'Compare by'), confPick(units, see.pconf, (v) => { see.pconf = v; again(); })),
        head('Player'), table({
          one: name, got: narrow(got, see.pconf), repaint: again, what: at,
          face: (u) => h('div', { class: 'alike-who', style: suit(u.teamId) }, VB.teams.badge(library.team(u.teamId)), h('div', {}, h('b', {}, VB.views.named(at(u))), h('small', {}, `${library.team(u.teamId).name}, ${line(u)}`))),
          acts: (u) => [h('button', { type: 'button', class: 'btn primary', onclick: () => watch(u) }, ui.icon('play', 14), `Watch ${at(u)}`), u.x.hit && pos !== 'S' && pos !== 'DS' ? h('button', { type: 'button', class: 'btn', onclick: () => goTo(u.teamId, `attackers/${u.num}`) }, 'Their hitter page') : null],
        }), h('p', { class: 'muted small' }, `${scale} ${trust(check, MANY[pos])}`));
    }
  };
})();
