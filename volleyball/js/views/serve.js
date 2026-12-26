/* Serve and pass: where serves go and what they cause, who passes well and from where. */
(function () {
  const VB = window.VB;
  const { h, ui, store, court } = VB;
  const S = VB.stats;
  const T = VB.touches;
  let tab = 'serve';
  let who = '';
  let view = 'zones';

  const BANDS = [[3, '3 pass'], [2, '2 pass'], [1, '1 pass'], [0, '0 or aced']];
  const ratio = (rs, f) => (rs.length ? rs.filter(f).length / rs.length : null);

  VB.views.serve = function serve(root) {
    const cfg = store.settings();
    const team = VB.app.team();
    const got = VB.app.touches(true);
    const mine = (r) => r.teamId === team.id;
    const isServe = tab !== 'pass' && tab !== 'passer';
    const whole = !['serve', 'pass'].includes(tab); // these show every player at once
    const every = isServe ? T.serves(got.all).filter(mine) : T.passes(got.all).filter(mine);
    const nums = S.mix(every, (r) => r.num).map((m) => m.id);
    if (!nums.includes(who) || whole) who = '';
    root.append(VB.app.scopeHead('Serve and pass',
      nums.length && !whole ? ui.select([{ value: '', label: isServe ? 'Every server' : 'Every passer' }, ...nums.map((n) => ({ value: n, label: VB.app.who(n) }))], who, (v) => { who = v; VB.app.render(); }, { 'aria-label': isServe ? 'Server' : 'Passer' }) : null));
    if (!got.all.length) return root.append(VB.app.noTouches('serves or passes'));
    root.append(h('div', { class: 'picks' }, ui.segmented([{ value: 'serve', label: 'Serving' }, { value: 'speed', label: 'Serve speed' }, { value: 'risk', label: 'Serve risk' }, { value: 'server', label: 'Server habits' }, { value: 'pass', label: 'Passing' }, { value: 'passer', label: 'Passer habits' }], tab, (v) => { tab = v; who = ''; VB.app.render(); }, 'Serving, serve speed, serve risk or passing')));
    const rows = who ? every.filter((r) => r.num === who) : every;
    // To compare with: the rest of the team for one player, the other side for a team.
    const base = who ? every.filter((r) => r.num !== who) : (isServe ? T.serves(got.all) : T.passes(got.all)).filter((r) => !mine(r));
    const than = VB.views.toneKey(who ? 'the rest of the team' : 'the teams they faced, or in the tables, their own average');
    const vs = (f, low, a = rows, b = base) => VB.tone.versus(a.filter(f).length, a.length, b.filter(f).length, b.length, low);
    const graded = (rs) => rs.filter((r) => r.pass != null);
    const marks = (rs) => graded(rs).map((r) => r.pass);
    if (tab === 'speed') return VB.views.servePace(root, { serves: every, faced: T.serves(got.all).filter((r) => !mine(r)), all: T.serves(got.all), team, play: (rs, t) => VB.watch(rs, `${team.name}: ${t}`), minN: cfg.minN });
    if (!rows.length) return root.append(h('p', { class: 'blank-line' }, isServe ? 'No serves by this team in this film.' : 'No passes by this team in this film.'));
    const each = { team, play: (rs, t) => VB.watch(rs, `${team.name}: ${t}`), minN: cfg.minN };
    if (tab === 'server') return VB.views.serverHabits(root, { serves: every, all: T.serves(got.all), passes: T.passes(got.all).filter((r) => !mine(r)), points: VB.points.list(got.all, team.id), ...each });
    if (tab === 'passer') return VB.views.passerHabits(root, { passes: every, ...each });
    const subject = who ? VB.app.who(who) : team.name;
    const play = (rs, t) => VB.watch(rs, `${subject}: ${t}`);
    const small = h('p', { class: 'muted small' }, `Passes are graded 0 to 3 from the file. Faded rows have fewer than ${cfg.minN}.`);

    if (tab === 'risk') return VB.views.serveRisk(root, { rows, all: T.serves(got.all), team, play, minN: cfg.minN });
    if (isServe) serving(); else passing();
    root.append(small);
    VB.library.fill(root, who ? (g) => g.posOf(team.id, who) : null);

    function serving() {
      const live = rows.filter((r) => r.pass != null);
      const bad = live.filter((r) => r.pass <= 1);
      const aces = rows.filter((r) => r.ace);
      const errs = rows.filter((r) => r.err);
      const won = rows.filter((r) => r.won);
      root.append(h('p', { class: 'lede' }, `${ui.count(rows.length, 'serve')} by ${subject}.${VB.views.leftOut(got.without)} Click anything to watch it.`),
        VB.views.numbers([
          ['Aces', String(aces.length), `${S.pct(aces.length / rows.length)} of serves`, aces, rows.length, vs((r) => r.ace), 'ace'],
          ['Errors', String(errs.length), `${S.pct(errs.length / rows.length)} of serves`, errs, rows.length, vs((r) => r.err, true), 'fault'],
          ['Pass allowed', VB.views.avg(T.passAvg(live)), `on ${live.length} in play`, live, live.length, VB.tone.mean(marks(rows), marks(base), true), 'allow'],
          ['Poor passes forced', S.pct(ratio(live, (r) => r.pass <= 1)), `${bad.length} of ${live.length}, aces included`, bad, live.length, vs((r) => r.pass <= 1, false, live, graded(base))],
          ['Points won serving', S.pct(won.length / rows.length), `${won.length} of ${rows.length}`, won, rows.length, vs((r) => r.won)],
        ], play, cfg.minN), than);

      const placed = rows.filter((r) => r.zone);
      const top = Math.max(...S.mix(placed, (r) => r.zone).map((m) => m.share), 0.2);
      const map = view === 'spots'
        ? court.spots(placed, { label: 'Where every serve went', point: (r) => r.spot, mark: (r) => (r.ace ? 'kill' : r.pass != null && r.pass <= 1 ? 'blocked' : 'dug'), onplay: play })
        : court.zones(placed, {
          label: 'Serves by zone', edge: 'Out', onplay: play,
          cell: (rs) => { const a = T.passAvg(rs); return view === 'pass' ? { big: VB.views.avg(a), sub: ui.count(rs.length, 'serve'), t: rs.length < 4 ? 0.1 : (3 - a) / 2.4, ramp: 'kill', tip: tips(rs) } : { big: S.pct(rs.length / placed.length), sub: `${VB.views.avg(a)} pass`, t: rs.length / placed.length / top, tip: tips(rs) }; },
        });
      const lines = S.mix(rows, (r) => r.num).map(({ id, rows: rs }) => line(VB.app.who(id), rs, rows));
      root.append(h('div', { class: 'maps' },
        h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Where they go'), ui.segmented([{ value: 'zones', label: 'Share' }, { value: 'pass', label: 'Pass allowed' }, { value: 'spots', label: 'Every serve' }], view, (v) => { view = v; VB.app.render(); }, 'Show')), map,
          view === 'spots' ? key([['kill', 'Ace'], ['blocked', '0 or 1 pass'], ['dug', '2 or 3 pass']]) : null,
          h('p', { class: 'muted small' }, `Seen from behind the server. Zone numbers are the receivers'.${view === 'pass' ? ' Darker means a worse pass.' : ''}`)),
        h('section', {}, h('h2', {}, who ? 'By serve and target' : 'By server'), VB.views.sheet(who ? 'Serve' : 'Server', COLS, who ? S.mix(rows, (r) => r.type).map((m) => line(m.id, m.rows, rows)) : lines, play, cfg.minN))));

      const trouble = S.mix(live.filter((r) => r.zone && r.zone !== 'out' && r.zone !== 'net'), (r) => (who ? '' : r.num + '|') + r.zone)
        .filter((m) => m.n >= 4).map((m) => ({ ...m, avg: T.passAvg(m.rows) })).filter((m) => m.avg < T.passAvg(live)).sort((a, b) => a.avg - b.avg || b.n - a.n).slice(0, 8);
      const targets = S.mix(live, (r) => r.passer).map((m) => ({ ...line(`#${m.id}`, m.rows, rows), other: true })).sort((a, b) => b.n - a.n);
      root.append(h('div', { class: 'maps' },
        h('section', {}, h('h2', {}, 'Serves that cause trouble'), trouble.length ? VB.views.sheet(who ? 'Target' : 'Server and target', ['Serves', 'Pass allowed', 'Poor passes'], trouble.map((m) => ({ label: who ? `To zone ${m.id}` : `${VB.app.who(m.id.split('|')[0])} to zone ${m.id.split('|')[1]}`, n: m.n, rows: m.rows, cells: [String(m.n), avgCell(m.rows, live, true), poorCell(m.rows, live, true)] })), play, cfg.minN) : h('p', { class: 'muted' }, 'No target got four or more serves and passed them worse than their average.')),
        h('section', {}, h('h2', {}, 'Who they served'), VB.views.sheet('Passer', ['Serves', 'Pass allowed', 'Poor passes', 'Aces'], targets.map((l) => ({ ...l, cells: [String(l.rows.length), avgCell(l.rows, live, true), poorCell(l.rows, live, true), String(l.rows.filter((r) => r.ace).length)] })), play, cfg.minN))));
    }

    function passing() {
      const poor = rows.filter((r) => r.pass <= 1);
      const good = rows.filter((r) => r.pass >= 2);
      const aced = rows.filter((r) => r.ace);
      const won = rows.filter((r) => r.won);
      const perfect = rows.filter((r) => r.pass === 3);
      root.append(h('p', { class: 'lede' }, `${ui.count(rows.length, 'pass')} by ${subject}.`.replace('passs', 'passes') + `${VB.views.leftOut(got.without)} Click anything to watch it.`),
        VB.views.numbers([
          ['Pass average', VB.views.avg(T.passAvg(rows)), `on ${rows.length}`, rows, rows.length, VB.tone.mean(marks(rows), marks(base)), 'pass'],
          ['3 passes', S.pct(perfect.length / rows.length), `${perfect.length} of ${rows.length}`, perfect, rows.length, vs((r) => r.pass === 3)],
          ['Good passes', S.pct(good.length / rows.length), `${good.length} graded 2 or 3`, good, rows.length, vs((r) => r.pass >= 2), 'good'],
          ['Aced', String(aced.length), `${poor.length} graded 0 or 1`, aced, rows.length, vs((r) => r.ace, true), 'aced'],
          ['Side-out', S.pct(won.length / rows.length), `${won.length} of ${rows.length} rallies won`, won, rows.length, vs((r) => r.won)],
        ], play, cfg.minN), than);
      const placed = rows.filter((r) => r.zone);
      const top = Math.max(...S.mix(placed, (r) => r.zone).map((m) => m.share), 0.2);
      const v = view === 'pass' ? 'zones' : view;
      const map = v === 'spots'
        ? court.spots(placed, { own: true, label: 'Every pass', point: (r) => T.flip(r.spot), mark: (r) => (r.pass <= 1 ? 'blocked' : r.pass === 3 ? 'kill' : 'dug'), onplay: play })
        : court.zones(placed, { own: true, label: 'Pass average by zone', edge: 'Off the court', onplay: play, cell: (rs) => ({ big: VB.views.avg(T.passAvg(rs)), sub: ui.count(rs.length, 'pass').replace('passs', 'passes'), t: rs.length / placed.length / top, tip: tips(rs) }) });
      root.append(h('div', { class: 'maps' },
        h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Where they pass from'), ui.segmented([{ value: 'zones', label: 'Zones' }, { value: 'spots', label: 'Every pass' }], v, (x) => { view = x; VB.app.render(); }, 'Show')), map,
          v === 'spots' ? key([['kill', '3 pass'], ['dug', '2 pass'], ['blocked', '0 or 1 pass']]) : null,
          h('p', { class: 'muted small' }, `Their own court, net at the top.${v === 'zones' ? ' The number is the pass average. Darker means they pass there more.' : ''}`)),
        h('section', {}, h('h2', {}, who ? 'By serve' : 'By passer'), VB.views.sheet(who ? 'Serve faced' : 'Passer', ['Passes', 'Average', '3 passes', 'Poor', 'Aced', 'Side-out'],
          S.mix(rows, (r) => (who ? r.type : r.num)).map((m) => ({ label: who ? m.id : VB.app.who(m.id), n: m.n, rows: m.rows, cells: [String(m.n), avgCell(m.rows, rows), rateCell(m.rows, rows, (r) => r.pass === 3), poorCell(m.rows, rows), String(m.rows.filter((r) => r.ace).length), rateCell(m.rows, rows, (r) => r.won)] })), play, cfg.minN)),
      ));
      const servers = S.mix(rows, (r) => r.server).slice(0, 8);
      root.append(h('div', { class: 'maps' },
        h('section', {}, h('h2', {}, 'What each pass leads to'), VB.views.sheet('Pass', ['Passes', 'First ball swing', 'First ball kill', 'Side-out'], BANDS.map(([p, label]) => rows.filter((r) => r.pass === p)).map((rs, i) => ({ label: BANDS[i][1], n: rs.length, rows: rs, cells: [String(rs.length), rateCell(rs, rows, (r) => r.swing), rateCell(rs, rows, (r) => r.kill), rateCell(rs, rows, (r) => r.won)] })).filter((l) => l.n), play, cfg.minN)),
        h('section', {}, h('h2', {}, 'Against each server'), VB.views.sheet('Server faced', ['Passes', 'Average', 'Poor', 'Side-out'], servers.map((m) => ({ label: `#${m.id}`, other: true, n: m.n, rows: m.rows, cells: [String(m.n), avgCell(m.rows, rows), poorCell(m.rows, rows), rateCell(m.rows, rows, (r) => r.won)] })), play, cfg.minN))));
    }
  };

  const COLS = ['Serves', 'Aces', 'Errors', 'Pass allowed', 'Poor passes', 'Points won'];
  // Cells colored against all of the rows on the page. serving: a poor pass is good news.
  const rateCell = (rs, all, f, low) => ({ text: S.pct(ratio(rs, f)), tone: VB.tone.rate(rs.filter(f).length, rs.length, ratio(all, f), low) });
  const poorCell = (rs, all, serving) => rateCell(rs.filter((r) => r.pass != null), all.filter((r) => r.pass != null), (r) => r.pass <= 1, !serving);
  const avgCell = (rs, all, serving) => { const [a, b] = [rs, all].map((x) => x.filter((r) => r.pass != null).map((r) => r.pass)); return { text: VB.views.avg(T.passAvg(rs)), tone: VB.tone.mean(a, b, serving) }; };
  function line(label, rs, all) {
    return { label, n: rs.length, rows: rs, cells: [String(rs.length), String(rs.filter((r) => r.ace).length), { text: String(rs.filter((r) => r.err).length), tone: rateCell(rs, all, (r) => r.err, true).tone }, avgCell(rs, all, true), poorCell(rs, all, true), rateCell(rs, all, (r) => r.won)] };
  }
  const tips = (rs) => [`${ui.count(rs.length, 'ball')}, ${VB.views.avg(T.passAvg(rs))} pass average`, BANDS.map(([p, l]) => [rs.filter((r) => r.pass === p).length, l]).filter(([n]) => n).map(([n, l]) => `${n} × ${l}`).join(', ')];
  const key = (list) => h('div', { class: 'legend' }, list.map(([k, text]) => h('span', {}, VB.s('svg', { width: 14, height: 12, 'aria-hidden': 'true' }, court.landMark([7, 6], k, 4)), text)));
  VB.views.markKey = key;
})();
