/* Timeouts and challenges: what came after each stop in play, and a log of challenges. The stops are found from long waits on film. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const S = VB.stats;
  const Q = VB.stops;
  const other = (t) => (t === 'A' ? 'B' : 'A');
  const label = (list, id) => (list.find((x) => x.id === id) || {}).label;
  const teamOf = (m, t) => store.data.teams.get(t === 'A' ? m.teamA : m.teamB).name;
  const clock = (secs) => (secs == null ? '–' : `${Math.floor(Math.round(secs) / 60)}:${String(Math.round(secs) % 60).padStart(2, '0')}`);
  const pct = (k, n) => (n ? S.pct(k / n) : '–');
  const TABS = [['timeouts', '#/stops', 'Timeouts'], ['challenges', '#/stops/challenges', 'Challenges']];

  const pointsOf = (m, teamId = m.teamA) => VB.points.list(VB.touches.list(m, store.ralliesOf(m.id), store.attacksOf(m.id)), teamId);
  const put = (m) => store.put('matches', m);

  /* ---------- one challenge, new or to change ---------- */
  // at: { set, a, b, videoId, t } where film was stopped, or nothing. old: the challenge to change. team: who asked, when that is known.
  VB.views.challengeDialog = function challengeDialog(m, { old, at, team, done }) {
    const points = store.ralliesOf(m.id) ? pointsOf(m) : [];
    const from = old || at || {};
    const start = Q.rallyOf(from, points) || (from.set == null ? points[0] : null);
    const v = { call: 'line', result: 'changed', who: '', note: '', team: team || 'A', set: start ? start.set : from.set || 1, rally: start, ...(old ? { call: old.call, result: old.result, who: old.who || '', note: old.note || '', team: old.team } : {}) };
    const field = (name, el, hint) => h('label', { class: 'form-row' }, h('span', {}, name), el, hint ? h('small', {}, hint) : null);
    const group = (name, el) => h('div', { class: 'form-row' }, h('span', {}, name), el);
    const seg = (key, options, name) => { const el = h('div', {}); const paint = () => ui.swap(el, ui.segmented(options, v[key], (x) => { v[key] = x; paint(); }, name)); paint(); return el; };
    const names = [...new Set([...store.matchesOf(m.wsId)].flatMap((x) => (x.challenges || []).map((c) => c.who)).filter(Boolean))].sort();
    const who = h('input', { type: 'text', value: v.who, maxlength: 40, list: 'challenge-who', placeholder: 'A coach or player' });
    const note = h('input', { type: 'text', value: v.note, maxlength: 160, placeholder: 'What you saw' });
    const where = h('div', { class: 'form-2' });
    const paint = () => {
      const sets = [...new Set(points.map((p) => p.set))];
      const inSet = points.filter((p) => p.set === v.set);
      if (!inSet.includes(v.rally)) v.rally = inSet[0];
      ui.swap(where, field('Set', ui.select(sets.map((n) => ({ value: String(n), label: `Set ${n}` })), String(v.set), (x) => { v.set = +x; paint(); })),
        field('Rally', ui.select(inSet.map((p) => ({ value: p.id, label: `${p.R.a}–${p.R.b}, ${p.won ? 'won' : 'lost'}: ${p.say}` })), v.rally.id, (x) => { v.rally = inSet.find((p) => p.id === x); }), `Score before the rally, and how it went for ${teamOf(m, 'A')}`));
    };
    if (points.length) paint(); else ui.swap(where, h('p', { class: 'form-note' }, `Set ${from.set || 1}, ${from.a || 0}–${from.b || 0}. No rallies are tagged here, so the clip is the film around this moment.`));
    const save = async () => {
      const p = v.rally;
      const same = p && start && p.id === start.id;
      const place = p ? { set: p.set, a: p.R.a, b: p.R.b, videoId: (same && from.videoId) || p.a.videoId, t: same && from.t != null ? from.t : p.span[1] } : { set: from.set || 1, a: from.a || 0, b: from.b || 0, videoId: from.videoId || null, t: from.t || 0 };
      const c = { id: old ? old.id : store.uid(), ...place, call: v.call, team: v.team, result: v.result, who: who.value.trim(), note: note.value.trim() };
      m.challenges = [...(m.challenges || []).filter((x) => x.id !== c.id), c].sort((x, y) => x.set - y.set || x.a + x.b - y.a - y.b);
      await put(m);
      if (done) done(c);
    };
    return ui.modal(old ? 'Change this challenge' : 'Log a challenge', h('div', { class: 'form' }, where,
      field('The call', ui.select(Q.CALLS.map((c) => ({ value: c.id, label: c.label })), v.call, (x) => { v.call = x; })),
      group('Asked by', seg('team', ['A', 'B'].map((t) => ({ value: t, label: teamOf(m, t) })), 'Team that asked')),
      group('Result', seg('result', Q.RESULTS.map((r) => ({ value: r.id, label: r.label })), 'Result')),
      field('Who saw it', who, 'Optional. Over a season this shows whose eye to trust.'), h('datalist', { id: 'challenge-who' }, names.map((n) => h('option', { value: n }))), field('Note', note)),
    [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: save }]);
  };

  /* ---------- timeouts ---------- */
  function timeouts(root, team, ms, play) {
    const reads = ms.map((m) => { const points = pointsOf(m, team.id); return { m, points, us: m.teamA === team.id ? 'A' : 'B', ...Q.find(points, m.stops || []) }; });
    const list = reads.flatMap((r) => r.list);
    const points = reads.flatMap((r) => r.points);
    const cut = reads.filter((r) => r.cut);
    const guesses = list.filter((x) => !x.sure);
    const add = h('button', { type: 'button', class: 'btn small no-print', onclick: () => addStop(reads) }, ui.icon('plus', 13), 'Add a stop');
    root.append(h('p', { class: 'lede' }, 'Did the timeout work? Stats files do not say when one was called, so this page looks for long waits between rallies on film and guesses what each was. You have the last word.'));
    if (cut.length) root.append(h('p', { class: 'note-line' }, h('b', {}, `${cut.length === ms.length ? 'The film' : cut.map((r) => r.m.title).join(', ')} has the time between rallies cut out. `), 'Stops cannot be found there. Add them by hand and the rest works the same.'));
    if (!list.length) return root.append(h('p', { class: 'blank-line' }, 'No stops in play yet.'), h('p', {}, add));

    const them = (r) => (r.us === 'A' ? r.m.teamB : r.m.teamA);
    const ours = Q.worth(list, points, team.id);
    const byThem = [...new Set(reads.map(them))].map((id) => Q.worth(list, points, id));
    const theirs = ['k', 'n', 'due', 'five', 'of'].reduce((o, k) => ({ ...o, [k]: byThem.reduce((n, w) => n + w[k], 0) }), { rows: byThem.flatMap((w) => w.rows) });
    for (const k of ['before', 'after']) theirs[k] = theirs.n ? theirs.rows.reduce((n, x) => n + x[k], 0) / theirs.n : null;
    const cold = Q.cold(list, VB.touches.serves(reads.flatMap((r) => VB.touches.list(r.m, store.ralliesOf(r.m.id), store.attacksOf(r.m.id)))));

    /* did it work */
    const one = (v) => (v == null ? '–' : v.toFixed(1));
    const line = (name, w) => ({ label: name, plain: true, n: w.n, rows: w.rows.map((x) => x.next), cells: [String(w.n), { text: `${w.k} of ${w.n} (${pct(w.k, w.n)})`, rows: w.rows.filter((x) => x.hit).map((x) => x.next), say: 'won the next point' }, pct(w.due, w.n), one(w.before), one(w.after), w.of ? `${w.five} of ${w.of}` : '–'] });
    const A = ours.alone;
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Did it work?')),
      VB.views.sheet('Called by', ['Timeouts', 'Won the next point', 'Usual', 'Lost in a row before', 'Lost in a row after', 'Next five points'], [line(team.name, ours), line(byThem.length > 1 ? 'Opponents' : teamOf(reads[0].m, other(reads[0].us)), theirs)].filter((l) => l.n), play, 4, 'worth'),
      h('p', { class: 'muted small' }, 'Won and lost are for the team that called it. Usual is how often that team wins the point in the same rotation, on the same side of the serve, when nothing stopped play.', ours.n && Math.abs(ours.z) < 2 ? ` ${ui.count(ours.n, 'timeout')} is too few to tell ${team.name}’s from usual; it adds up over a season.` : ''),
      A.n >= 5 && ours.n ? h('p', { class: 'stop-note' }, h('b', {}, 'And without a timeout? '), `After losing two or more in a row and playing on, ${team.name} won the next point ${A.k} of ${A.n} (${pct(A.k, A.n)}). `, 'A run nearly always ends soon, so compare with this and not with zero.') : null,
      cold.n >= 5 ? h('p', { class: 'stop-note' }, h('b', {}, 'Icing the server: '), ui.clickable(h('span', { class: cold.k ? 'linkbtn' : '' }, `${cold.k} of ${cold.n} serves right after a stop were missed`), 'Watch the serves missed after a stop.', () => cold.k && play(cold.rows, 'serves missed after a stop')), `, against ${cold.rest.k} of ${cold.rest.n} (${pct(cold.rest.k, cold.rest.n)}) of all the others${Math.abs(cold.z) < 2 ? '. Too close to call.' : '.'}`) : null));

    /* the first ball out of a stop */
    const first = list.map((x) => ({ x, f: Q.firstSwing(x) })).filter((y) => y.f && y.x.next.m && (y.f.hit.team === 'A' ? y.x.next.m.teamA : y.x.next.m.teamB) === team.id);
    if (first.length >= 3) {
      const usual = points.filter((p) => !list.some((x) => x.next === p) && !p.serving).map((p) => Q.firstSwing({ next: p })).filter(Boolean);
      root.append(h('section', {}, h('h2', {}, 'First ball out of a stop'), VB.views.sheet('Hitter', ['Sets', 'Share', 'Usual share', 'Kills'], S.mix(first, (y) => y.f.hit.num).map((g) => ({
        label: VB.app.who(g.id), n: g.n, rows: g.rows.map((y) => y.x.next), cells: [String(g.n), pct(g.n, first.length), pct(usual.filter((f) => f.hit.num === g.id).length, usual.length), { text: String(g.rows.filter((y) => y.f.hit.grade === '#').length), rows: g.rows.filter((y) => y.f.hit.grade === '#').map((y) => y.x.next), say: 'kills' }] })), play, 2, 'worth'),
        h('p', { class: 'muted small' }, `Who ${team.name} set when they received the serve right after a stop, theirs or not. Usual is the first swing off all their other receptions.`)));
    }

    /* every stop */
    const change = async (r, x, value) => {
      const [kind, t] = value.split(' ');
      r.m.stops = (r.m.stops || []).filter((y) => Q.key(y) !== Q.key(x));
      if (kind !== 'forget') r.m.stops.push({ set: x.set, a: x.a, b: x.b, kind, ...(t ? { team: t } : {}) });
      await put(r.m);
      VB.app.render();
      if (kind === 'challenge' && !Q.rallyOf({ set: x.prev.set, a: x.prev.R.a, b: x.prev.R.b }, r.points.filter((p) => (r.m.challenges || []).some((c) => c.set === p.set && c.a === p.R.a && c.b === p.R.b)))) VB.views.challengeDialog(r.m, { at: { set: x.prev.set, a: x.prev.R.a, b: x.prev.R.b, videoId: x.prev.a.videoId, t: x.prev.span[1] }, done: () => VB.app.render() });
    };
    const kinds = (r, x) => [...['A', 'B'].map((t) => ({ value: `timeout ${t}`, label: `Timeout, ${teamOf(r.m, t)}` })), ...Q.KINDS.filter((k) => k.id !== 'timeout').map((k) => ({ value: k.id, label: k.label })), ...(x.sure ? [{ value: 'forget', label: x.secs >= Q.LONG ? 'Back to the guess' : 'Not a stop, remove it' }] : [])];
    const value = (x) => (x.kind === 'timeout' && x.team ? `timeout ${x.team}` : x.kind);
    const sure = async () => {
      for (const r of reads) { const g = r.list.filter((x) => !x.sure); if (g.length) { r.m.stops = [...(r.m.stops || []), ...g.map((x) => ({ set: x.set, a: x.a, b: x.b, kind: x.kind, ...(x.team ? { team: x.team } : {}) }))]; await put(r.m); } }
      VB.app.render();
      ui.toast('Kept. You can still change any of them.');
    };
    const row = (r, x) => {
      const p = x.next;
      const f = Q.firstSwing(x);
      const run = x.run ? `${x.run} in a row, ${teamOf(r.m, p.R.serve)}` : '–';
      const out = `${p.won ? 'Won' : 'Lost'}: ${p.say}`;
      return h('tr', {}, h('th', { scope: 'row' }, `Set ${x.set}, ${p.own}–${p.opp}`), h('td', {}, clock(x.secs)), h('td', {}, run),
        h('td', { class: 'stop-kind' }, ui.select(kinds(r, x), value(x), (v) => change(r, x, v), { 'aria-label': `What the stop at set ${x.set}, ${p.own}–${p.opp} was` }), x.sure ? null : h('em', { class: 'flag' }, 'guess')),
        h('td', {}, h('button', { type: 'button', class: 'linkbtn', onclick: () => play([p], `after the stop at set ${x.set}, ${p.own}–${p.opp}`) }, out), f && VB.points.ending(p.R).by.num !== f.hit.num ? h('small', { class: 'muted' }, ` First ball to #${f.hit.num}`) : null));
    };
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Every stop'), guesses.length ? h('button', { type: 'button', class: 'btn small no-print', onclick: sure }, `Keep ${guesses.length === 1 ? 'the guess' : `all ${guesses.length} guesses`}`) : null, add),
      reads.filter((r) => r.list.length).map((r) => [ms.length > 1 ? h('h3', {}, r.m.title) : null, h('div', { class: 'tablewrap' }, h('table', { class: 'plain stoplist' }, h('thead', {}, h('tr', {}, ['When play went on', 'Length', 'Before it', 'What it was', 'The next rally'].map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, r.list.map((x) => row(r, x)))))]),
      h('p', { class: 'muted small' }, `A wait of a minute or more counts as a stop${reads.length === 1 && reads[0].usual ? `; here the usual wait is ${Math.round(reads[0].usual)} seconds` : ''}. The guess is a timeout by the team that was losing points on the other side’s serve, and a media timeout when a team first reaches 15 in a set to 25.`)));
  }

  function addStop(reads) {
    const v = { m: reads[0], set: null, at: null, what: null };
    const field = (name, el) => h('label', { class: 'form-row' }, h('span', {}, name), el);
    const body = h('div', { class: 'form' });
    const paint = () => {
      const all = Q.breaks(v.m.points).filter((x) => !v.m.list.some((y) => y.next === x.next));
      const sets = [...new Set(all.map((x) => x.set))];
      if (!sets.includes(v.set)) v.set = sets[0];
      const inSet = all.filter((x) => x.set === v.set);
      if (!inSet.includes(v.at)) v.at = inSet[0];
      if (!v.what) v.what = `timeout ${v.m.us}`;
      ui.swap(body, reads.length > 1 ? field('Match', ui.select(reads.map((r) => ({ value: r.m.id, label: r.m.title })), v.m.m.id, (x) => { v.m = reads.find((r) => r.m.id === x); v.set = v.at = v.what = null; paint(); })) : null,
        h('div', { class: 'form-2' }, field('Set', ui.select(sets.map((n) => ({ value: String(n), label: `Set ${n}` })), String(v.set), (x) => { v.set = +x; v.at = null; paint(); })),
          field('Score when play went on', ui.select(inSet.map((x) => ({ value: x.next.id, label: `${x.next.own}–${x.next.opp}` })), v.at && v.at.next.id, (x) => { v.at = inSet.find((y) => y.next.id === x); }))),
        field('What it was', ui.select([...['A', 'B'].map((t) => ({ value: `timeout ${t}`, label: `Timeout, ${teamOf(v.m.m, t)}` })), { value: 'media', label: 'Media timeout' }, { value: 'other', label: 'Something else' }], v.what, (x) => { v.what = x; })));
    };
    v.m = reads.find((r) => Q.breaks(r.points).length) || reads[0];
    paint();
    ui.modal('Add a stop', body, [{ label: 'Cancel', run() {} }, { label: 'Add', kind: 'primary', run: async () => {
      if (!v.at) return;
      const [kind, t] = v.what.split(' ');
      v.m.m.stops = [...(v.m.m.stops || []), { set: v.at.set, a: v.at.a, b: v.at.b, kind, ...(t ? { team: t } : {}) }];
      await put(v.m.m);
      VB.app.render();
    } }]);
  }

  /* ---------- challenges ---------- */
  function challenges(root, team, ms, play) {
    const rows = ms.flatMap((m) => {
      const points = store.ralliesOf(m.id) ? pointsOf(m, team.id) : [];
      const us = m.teamA === team.id ? 'A' : 'B';
      return (m.challenges || []).filter(Q.valid).map((c) => {
        const p = Q.rallyOf(c, points);
        const [own, opp] = us === 'A' ? [c.a, c.b] : [c.b, c.a];
        // Without tagged rallies the clip is the film around the moment it was logged.
        const clip = p || (c.videoId ? { touch: true, point: true, quick: true, id: `challenge:${c.id}`, m, R: { hits: [] }, set: c.set, own, opp, won: false, say: 'Challenge', how: 'Challenge', span: [Math.max(0, c.t - 6), c.t], a: { videoId: c.videoId, t: c.t } } : null);
        return { c, m, p, clip, own, opp, ours: c.team === us };
      });
    });
    const log = (m) => VB.views.challengeDialog(m, { team: m.teamA === team.id ? 'A' : 'B', done: () => VB.app.render() });
    const add = h('button', { type: 'button', class: 'btn primary no-print', 'aria-haspopup': ms.length > 1 ? 'menu' : null, onclick: (e) => (ms.length === 1 ? log(ms[0]) : ui.menu(e.currentTarget, [{ heading: 'Which match?' }, ...ms.map((m) => ({ label: m.title, run: () => log(m) }))])) }, 'Log a challenge');
    root.append(h('div', { class: 'sec-head' }, h('p', { class: 'lede' }, 'Which calls are worth a challenge, and whose eye to trust. Log each one with the call, who saw it and the result. In the film room it is under More, at the moment the film is stopped.'), rows.length ? add : null));
    if (!rows.length) return root.append(h('div', { class: 'blank-state' }, h('h2', {}, 'No challenges yet'), h('p', {}, 'Each one takes about ten seconds and keeps its clip.'), add));
    const watch = (rs, t) => { const clips = rs.map((r) => r.clip).filter(Boolean); if (clips.length) play(clips, t); else ui.toast('No film for these.'); };
    const cell = (rs, say) => ({ text: String(rs.length), rows: rs, say });
    const share = (g) => (g.changed.length + g.stood.length ? `${g.changed.length} of ${g.changed.length + g.stood.length}` : '–'); // the ones nobody was sure of do not count
    const sheet = (first, cols, lines, min) => VB.views.sheet(first, cols, lines, watch, min, 'calls');
    const [mine, theirs] = [rows.filter((r) => r.ours), rows.filter((r) => !r.ours)];
    const calls = Q.CALLS.map((k) => ({ ...k, all: rows.filter((r) => r.c.call === k.id) })).filter((k) => k.all.length).sort((x, y) => y.all.length - x.all.length);
    const tally = (rs) => Q.tally(rs, () => 'x')[0] || { n: 0, rows: [], changed: [], stood: [] };
    const seen = Q.tally(mine.filter((r) => r.c.who), (r) => r.c.who);
    root.append(h('div', { class: 'maps' },
      h('section', {}, h('h2', {}, 'By call'), sheet('Call', [`${team.name} asked`, 'Changed', 'Opponents asked', 'Changed'], [...calls.map((k) => ({ label: k.label, all: k.all })), ...(calls.length > 1 ? [{ label: 'All', all: rows }] : [])].map((k) => {
        const [a, b] = [tally(k.all.filter((r) => r.ours)), tally(k.all.filter((r) => !r.ours))];
        return { label: k.label, plain: true, n: k.all.length, rows: k.all, cells: [cell(a.rows, 'asked by us'), { text: share(a), rows: a.changed, say: 'changed for us' }, cell(b.rows, 'asked by opponents'), { text: share(b), rows: b.changed, say: 'changed for opponents' }] };
      }), 1)),
      seen.length ? h('section', {}, h('h2', {}, 'Who saw it'), sheet(`${team.name}`, ['Asked', 'Changed', 'Stood'], seen.map((g) => ({ label: g.id, plain: true, n: g.n, rows: g.rows, cells: [String(g.n), { text: share(g), rows: g.changed, say: 'changed' }, cell(g.stood, 'stood')] })), 1)) : null),
    rows.length < 10 ? h('p', { class: 'muted small' }, `${ui.count(rows.length, 'challenge')} so far. Shares start to mean something at about ten of the same kind.`) : null);

    const order = [...rows].sort((x, y) => (x.m.date < y.m.date ? 1 : x.m.date > y.m.date ? -1 : x.c.set - y.c.set || x.c.a + x.c.b - y.c.a - y.c.b));
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Every challenge'), h('button', { type: 'button', class: 'btn small no-print', onclick: () => watch(order, 'every challenge') }, ui.icon('play', 13), 'Watch all')),
      h('div', { class: 'tablewrap' }, h('table', { class: 'plain stoplist' }, h('thead', {}, h('tr', {}, ['When', 'The call', 'Asked by', 'Result', 'Rally', ''].map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, order.map((r) => h('tr', {},
        h('th', { scope: 'row' }, `Set ${r.c.set}, ${r.own}–${r.opp}`, ms.length > 1 ? h('small', { class: 'muted' }, r.m.title) : null), h('td', {}, label(Q.CALLS, r.c.call), r.c.note ? h('small', { class: 'muted' }, r.c.note) : null),
        h('td', {}, teamOf(r.m, r.c.team), r.c.who ? h('small', { class: 'muted' }, r.c.who) : null), h('td', {}, h('span', { class: `call-${r.c.result}` }, label(Q.RESULTS, r.c.result))),
        h('td', {}, r.clip ? h('button', { type: 'button', class: 'linkbtn', onclick: () => watch([r], `the challenge at set ${r.c.set}, ${r.own}–${r.opp}`) }, r.p ? `${r.p.won ? 'Won' : 'Lost'}: ${r.p.say}` : 'Watch') : '–'),
        h('td', {}, h('button', { type: 'button', class: 'btn quiet icon-only no-print', 'aria-label': `Change or remove the challenge at set ${r.c.set}, ${r.own}–${r.opp}`, onclick: (e) => ui.menu(e.currentTarget, [
          { label: 'Change', run: () => VB.views.challengeDialog(r.m, { old: r.c, done: () => VB.app.render() }) },
          { label: 'Remove', run: async () => { const was = r.m.challenges; r.m.challenges = was.filter((c) => c.id !== r.c.id); await put(r.m); VB.app.render(); ui.toast('Challenge removed.', { label: 'Undo', run: async () => { r.m.challenges = was; await put(r.m); VB.app.render(); } }); } }]) }, ui.icon('more'))))))),
      theirs.length || mine.length ? h('p', { class: 'muted small' }, 'The rally shows how the point ended up in the stats, so after the final call.') : null)));
  }

  VB.views.stops = function stops(root, args) {
    const tab = args && args[0] === 'challenges' ? 'challenges' : 'timeouts';
    const team = VB.app.team();
    root.append(VB.app.scopeHead('Timeouts and challenges'));
    root.append(h('nav', { class: 'tabs', 'aria-label': 'Stops in play' }, TABS.map(([id, href, name]) => h('a', { href, class: tab === id ? 'on' : '', 'aria-current': tab === id ? 'page' : null }, name))));
    const play = (rs, t) => VB.watch(rs, `${team.name}: ${t}`);
    const ms = VB.app.scopeMatches();
    if (tab === 'challenges') return ms.length ? challenges(root, team, ms, play) : root.append(VB.app.noData());
    const packs = ms.filter((m) => store.ralliesOf(m.id));
    if (!packs.length) return root.append(VB.app.noTouches('rallies'));
    timeouts(root, team, packs, play);
  };
})();
