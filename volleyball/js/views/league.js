/* League: the average at each position, a team's players held against it with their opponents taken into account, and what goes with winning a set. */
(function () {
  const VB = window.VB;
  const { h, ui, store, library } = VB;
  const L = VB.league;
  const S = VB.stats;
  const T = VB.touches;
  const of = { averages: '', wins: '' }; // the conference on view
  let about = 'hit';
  let rung = 'hit';

  const NAMES = { OH: 'Outsides', MB: 'Middles', OPP: 'Opposites', S: 'Setters', DS: 'Back row' };
  const plural = (n, w) => `${n.toLocaleString()} ${n === 1 ? w : /s$/.test(w) ? w + 'es' : w === 'dig try' ? 'dig tries' : w === 'serve in' ? 'serves in' : w + 's'}`;

  /* A choice of conference, with how many matches each has. '' is all of them. */
  function pickConf(g, value, on, n) {
    const count = new Map();
    for (const y of g.tallies) for (const id of new Set([y.m.teamA, y.m.teamB].map(library.confOf))) if (id) count.set(id, (count.get(id) || 0) + n(y));
    if (count.size < 2) return null;
    return ui.select([{ value: '', label: 'All conferences' }, ...[...count].filter(([, x]) => x).map(([id, x]) => ({ value: id, label: `${VB.conf.label(id)} (${x})` })).sort((a, b) => a.label.localeCompare(b.label))], value, on, { 'aria-label': 'Conference' });
  }

  /* ---------- averages ---------- */
  const COLS = ['hit', 'kill', 'miss', 'pass', 'good', 'ace', 'fault', 'allow', 'dig', 'digs', 'stuffs'];
  const ABOUT = [{ value: 'hit', label: 'Hitting' }, { value: 'pass', label: 'Passing' }, { value: 'allow', label: 'Serving' }, { value: 'dig', label: 'Digging' }, { value: 'off', label: 'Setting' }];
  const WHAT = { hit: 'hitting efficiency', pass: 'pass average, 0 to 3', allow: 'the pass their serves allow, 0 to 3, so lower is better', dig: 'share of digs kept up', off: 'hitting efficiency on the balls they set' };

  VB.views.averages = function averages(root) {
    const team = VB.app.team();
    root.append(VB.app.teamHead('Averages'));
    if (!team || !library.matches().length) return root.append(VB.app.noData());
    const box = h('div');
    root.append(box);
    library.page(box, (g) => draw(g));

    function draw(g) {
      const conf = of.averages;
      const avg = g.averages(conf);
      const one = (key, sub) => { const m = L.metric(key); const a = avg.all[key]; return [m.label, m.fmt(a.v), sub(m)]; };
      const at = (list) => (m) => list.map((p, i) => `${i ? NAMES[p].toLowerCase() : NAMES[p]} ${m.fmt(avg[p][m.key].v)}`).join(', ');
      const table = VB.views.sheet('Position', ['Players', ...COLS.map((k) => L.metric(k).label)], ['all', ...L.POS].map((p) => ({
        label: p === 'all' ? 'Everyone' : NAMES[p], plain: true, n: avg[p].players, dot: p === 'all' ? null : VB.posColor(p),
        cells: [String(avg[p].players), ...COLS.map((k) => cell(avg[p], L.metric(k)))],
      })), () => {}, 1, 'league-avg');
      ui.swap(box, h('p', { class: 'lede' }, `Worked out from ${ui.count(g.matches.length, 'match', 'matches')} here: ${ui.count(g.teams.filter((t) => !conf || library.confOf(t.id) === conf).length, 'team')} and ${ui.count(avg.all.players, 'player')}${conf ? ` in the ${VB.conf.label(conf)}` : ''}. The averages move as you add matches.`),
        VB.views.numbers([one('pass', at(['OH', 'DS'])), one('hit', at(['OH', 'MB', 'OPP'])), one('ace', (m) => `${L.metric('fault').fmt(avg.all.fault.v)} of serves missed`), one('dig', (m) => at(['OH', 'DS'])(m))], () => {}, 1, 'n4'),
        h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Average at each position'), pickConf(g, conf, (v) => { of.averages = v; VB.stay.during(() => draw(g)); }, () => 1)), table,
          h('p', { class: 'muted small' }, `Every swing, pass and serve counts once. A faded number rests on fewer than 100. Hold the pointer over a number to see where the middle half of the players are.${avg.all.pass.n ? '' : ' Passing, serving and digging need a .dvw.'}`)),
        against(g, avg, conf));
    }

    function against(g, avg, conf) {
      const m = L.metric(about);
      const st = g.strength(about);
      const mine = g.people.filter((p) => p.teamId === team.id && p.x[about] && p.x[about][0]).sort((a, b) => b.x[about][0] - a.x[about][0]);
      const rows = rowsFor(about, team.id);
      const minN = store.settings().minN;
      const what = { hit: 'hitting', pass: 'passing', allow: 'serving', dig: 'digging', off: 'setting' }[about];
      const dots = VB.views.dotLines({ g, key: about, conf, avg, team, what, least: g.matches.length < 10 ? minN : Math.max(minN, about === 'off' ? 60 : 25), of: { hit: 'swings', pass: 'passes', allow: 'serves in', dig: 'dig tries', off: 'balls set' }[about] });
      const line = (who, label, pos, list) => {
        const a = L.adjusted(who, about, st);
        const base = (avg[pos] && avg[pos][about].n >= 100 ? avg[pos] : avg.all)[about];
        const x = who.x[about];
        const v = a.v == null ? a.raw : a.v;
        const d = base.v == null ? null : v - base.v;
        const tone = L.stands([x[0], v * x[0], 0], base, m);
        return { label, n: x[0], rows: list, hint: pos ? NAMES[pos].replace(/s$/, '') : null, cells: [String(x[0]), m.fmt(a.raw), base.v == null ? '–' : m.fmt(base.v), foes(who, a, label), a.v == null ? { text: '–' } : { text: m.fmt(a.v), tone }, d == null ? '–' : gap(d, m), dots.any ? (pos && dots.place(who.num)) || '–' : null].filter((c) => c !== null) };
      };
      const lines = [];
      const whole = g.team.get(team.id);
      if (whole && whole.x[about]) lines.push({ ...line(whole, 'Whole team', null, rows), plain: true });
      for (const p of mine) lines.push(line(p, library.who(team.id, p.num), p.pos, rows.filter((r) => (about === 'off' ? r.setNo : r.num) === p.num)));
      return h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, `${team.name} against the average`), ui.segmented(ABOUT, about, (v) => { about = v; VB.stay.during(() => draw(g)); }, 'Number')),
        lines.length ? dots.node : null,
        !lines.length ? h('p', { class: 'blank-line' }, `No ${ABOUT.find((x) => x.value === about).label.toLowerCase()} by ${team.name} in this film.`) : [
          VB.views.sheet('Player', [m.of === 'set' ? 'Balls set' : { swing: 'Swings', pass: 'Passes', 'serve in': 'Serves in', 'dig try': 'Dig tries' }[m.of], 'Number', 'Average there', 'Who they faced', 'Adjusted', 'Against average', dots.any ? 'Place' : null].filter(Boolean), lines, (rs, t) => VB.watch(rs, `${team.name}: ${t}`), minN, 'league-vs'),
          h('p', { class: 'muted small' }, `The number is ${WHAT[about]}. The average is for their position${conf ? ` in the ${VB.conf.label(conf)}` : ''}, or for everyone while the position has fewer than 100. Adjusted is what the number would be against average opponents: an opponent is judged only by its matches against other teams, so one with no other film here changes nothing. ${dots.any ? 'Place is by the number, among everyone at the position. ' : ''}Faded rows have fewer than ${minN}. Click a player to watch, or who they faced to see each opponent.`),
          VB.views.toneKey('the average'),
        ]);

      function foes(who, a, label) {
        if (!a.known) return 'No other film';
        const p = a.push;
        const hard = m.up ? p < 0 : p > 0;
        const text = Math.abs(p) < st.size * 0.15 ? 'About average' : `${hard ? 'Harder' : 'Easier'} by ${m.fmt(Math.abs(p))}`;
        return h('button', { type: 'button', class: 'linkbtn', 'aria-label': `${label}: ${text}. See each opponent`, onclick: (e) => { e.stopPropagation(); faced(who, a, label); }, onkeydown: (e) => e.stopPropagation() }, text);
      }
      function faced(who, a, label) {
        const lines = a.faced.slice().sort((x, y) => (x.m.date < y.m.date ? 1 : -1)).map((f) => {
          const hard = m.up ? f.d < 0 : f.d > 0;
          return h('tr', {}, h('th', { scope: 'row' }, h('span', { class: 'vs-team' }, VB.teams.badge(library.team(f.vs)), library.team(f.vs).name)), h('td', {}, f.m.date || ''), h('td', {}, String(f.n)), h('td', {}, m.fmt(f.v)),
            h('td', {}, f.d == null ? 'No other film' : Math.abs(f.d) < st.size * 0.15 ? 'About average' : `${hard ? 'Harder' : 'Easier'} by ${m.fmt(Math.abs(f.d))}`));
        });
        ui.modal(`Who ${label.replace('Whole team', team.name)} faced`, h('div', { class: 'form' }, h('div', { class: 'tablewrap' }, h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ['Opponent', 'Date', 'Count', 'Number', 'How hard they make it'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, lines))),
          h('p', { class: 'muted small' }, 'How hard they make it comes from their other matches here. With few of those, it is pulled toward average.')), [{ label: 'Close', run() {} }], { class: 'wide' });
      }
    }
  };
  const cell = (line, m) => {
    const a = line[m.key];
    if (a.v == null) return '–';
    const el = h('span', { class: a.n < 100 && !m.set ? 'few' : null }, m.fmt(a.v));
    return ui.tip(el, () => [h('strong', {}, `${m.label} ${m.fmt(a.v)}`), h('div', {}, m.set ? `${plural(a.n, 'set')} played` : plural(a.n, m.of)), a.lo == null ? '' : h('div', {}, `Middle half of ${a.of} players: ${m.fmt(Math.min(a.lo, a.hi))} to ${m.fmt(Math.max(a.lo, a.hi))}`)]);
  };
  const gap = (d, m) => (m.fmt(Math.abs(d)) === m.fmt(0) ? 'Same' : `${m.fmt(Math.abs(d))} ${(m.up ? d > 0 : d < 0) ? 'better' : 'worse'}`);

  /* What a number is made of, to watch. */
  function rowsFor(key, teamId) {
    if (['hit', 'kill', 'miss'].includes(key)) return VB.app.rowsOf(teamId).filter((r) => r.result);
    if (key === 'off') return VB.app.rowsOf(teamId).filter((r) => r.result && r.setNo && r.type !== 'Dump');
    const all = VB.app.touchesOf(teamId).filter((r) => r.teamId === teamId && !r.R.quick);
    if (key === 'pass') return T.passes(all).filter((r) => r.pass != null);
    if (key === 'allow') return T.serves(all).filter((r) => r.pass != null);
    return T.digs(all).filter((r) => !r.cover);
  }
  VB.views.leagueRows = rowsFor;

  /* ---------- what wins sets ---------- */
  VB.views.wins = function wins(root) {
    const team = VB.app.team();
    root.append(VB.app.teamHead('What wins sets'));
    if (!team || !library.matches().length) return root.append(VB.app.noData());
    const box = h('div');
    root.append(box);
    library.page(box, draw);

    function draw(g) {
      const every = g.once('sets', () => L.setsOf(g.tallies));
      if (every.length < VB.ready.NEED.sets) return ui.swap(box, h('div', { class: 'blank-state' }, h('h2', {}, 'Not enough sets yet'), h('p', {}, `This page needs at least 10 finished sets with every touch, from a .dvw. There ${every.length === 1 ? 'is' : 'are'} ${every.length} here.`), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches')));
      const inConf = (id) => every.filter((s) => [s.m.teamA, s.m.teamB].some((t) => library.confOf(t) === id));
      const conf = of.wins && inConf(of.wins).length ? of.wins : '';
      const sets = conf ? inConf(conf) : every;
      const list = L.wins(sets);
      const all = conf ? new Map(L.wins(every).map((w) => [w.key, w])) : null;
      const ours = every.filter((s) => s.m.teamA === team.id || s.m.teamB === team.id);
      const mine = new Map(L.wins(ours).map((w) => [w.key, w]));
      const side = (s) => (s.m.teamA === team.id ? 'A' : 'B');
      const points = () => VB.points.list(VB.app.touchesOf(team.id), team.id);
      const watch = (rows, t) => { const ids = new Set(rows.map((x) => `${x.s.m.id}|${x.s.set}`)); VB.watch(points().filter((r) => ids.has(`${r.m.id}|${r.set}`)), `${team.name}: ${t}`); };
      const own = (w, better) => {
        const rs = (mine.get(w.key) || { rows: [] }).rows.filter((x) => (x.better === side(x.s)) === better);
        if (!rs.length) return '–';
        const won = rs.filter((x) => x.s.won === side(x.s)).length;
        return h('button', { type: 'button', class: 'linkbtn', 'aria-label': `${w.label}: ${team.name} won ${won} of ${rs.length}. Watch those sets`, onclick: (e) => { e.stopPropagation(); watch(rs, `${w.label.toLowerCase()}: ${better ? 'yes' : 'no'}`); }, onkeydown: (e) => e.stopPropagation() }, `Won ${won} of ${rs.length}`);
      };
      const few = sets.length < 40;
      ui.swap(box, h('p', { class: 'lede' }, `${ui.count(sets.length, 'finished set')}${conf ? ` with a ${VB.conf.label(conf)} team in them` : ''}. For each number: how often the side that was better at it won the set. Half of the time would mean it says nothing.`),
        h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, conf ? `What goes with winning in the ${VB.conf.label(conf)}` : 'What goes with winning'), pickConf(g, conf, (v) => { of.wins = v; VB.stay.during(() => draw(g)); }, (y) => (y.full ? y.sets.filter((s) => s.won).length : 0))),
          h('div', { class: 'tablewrap' }, h('table', { class: 'plain wins' }, h('thead', {}, h('tr', {}, ['The side that', 'Won the set', 'Sets', conf ? 'All conferences' : null, `${team.name} when they did`, 'When they did not'].filter(Boolean).map((x) => h('th', { scope: 'col' }, x)))),
            h('tbody', {}, list.map((w) => {
              const tone = all ? VB.tone.versus(w.k, w.n, all.get(w.key).k - w.k, all.get(w.key).n - w.n) : '';
              const tr = h('tr', { class: w.n < 20 ? 'small-n' : '' }, h('th', { scope: 'row' }, w.label), h('td', { class: 'mixcol' }, meter(w)), h('td', {}, String(w.n)), conf ? h('td', { class: tone ? 'tone ' + tone : null }, h('span', {}, S.pct(all.get(w.key).share))) : null, h('td', {}, own(w, true)), h('td', {}, own(w, false)));
              return tr;
            })))),
          h('p', { class: 'muted small' }, `${few ? `Only ${sets.length} sets, so the order can still change a lot. ` : ''}The thin line shows where the true share lies, 95 times in 100. These go with winning, which is not the same as causing it. Side-out and points on serve are left out, because they are the score itself. Click a ${team.name} count to watch those sets.`)),
        steps(sets, g));
    }

    function steps(sets, g) {
      const { w, bands, n } = L.ladder(sets, rung);
      const own = sets.filter((s) => s.m.teamA === team.id || s.m.teamB === team.id).map((s) => L.value(s, s.m.teamA === team.id ? 'A' : 'B', w)).filter((v) => v != null);
      const mean = own.length ? own.reduce((a, b) => a + b, 0) / own.length : null;
      const mark = mean == null ? -1 : bands.reduce((at, b, i) => (mean >= b.lo ? i : at), 0);
      return h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'How high is high enough'), ui.select(L.WINS.map((x) => ({ value: x.key, label: NOUN[x.key] })), rung, (v) => { rung = v; VB.stay.during(() => draw(g)); }, { 'aria-label': 'Number' })),
        bands.length < 3 ? h('p', { class: 'blank-line' }, `Too few sets for this one: ${n / 2 | 0} here.`) : [
          h('div', { class: 'ladder' }, bands.map((b, i) => h('div', { class: 'rung' + (i === mark ? ' here' : '') }, h('span', { class: 'rung-of' }, span(b, i, bands, w)), h('span', { class: 'rung-bar' }, h('i', { style: { width: `${b.share * 100}%` } }), h('b', {}, S.pct(b.share))), h('span', { class: 'rung-n' }, `${b.k} of ${b.n}`, i === mark ? h('em', {}, `${team.name} average, ${w.fmt(mean)}`) : null)))),
          h('p', { class: 'muted small' }, `${NOUN[w.key]} by one side in one set, in groups of about the same size, and how often that side won. Each set counts once for both sides, so the middle is 50%.`)]);
    }
  };
  const NOUN = { hit: 'Hitting', first: 'First-ball kill %', trans: 'Transition kill %', miss: 'Hitting errors', pass: 'Pass average', good: 'Good passes', aces: 'Aces', fault: 'Missed serves', dig: 'Digs kept up', stuffs: 'Stuff blocks' };
  const span = (b, i, bands, w) => { const [lo, hi] = [w.fmt(b.lo), w.fmt(b.hi)]; return i === 0 ? `${hi} or less` : i === bands.length - 1 ? `${lo} or more` : lo === hi ? lo : `${lo} to ${hi}`; };
  // Share won, from 0 to 100, with half marked and the range it may lie in.
  const meter = (w) => (w.share == null ? '–' : h('span', { class: 'meter' }, h('b', {}, S.pct(w.share)), h('i', { 'aria-hidden': 'true' }, h('u', { style: { width: `${w.share * 100}%` } }), h('s', { style: { left: `${w.lo * 100}%`, width: `${(w.hi - w.lo) * 100}%` } }))));
})();
