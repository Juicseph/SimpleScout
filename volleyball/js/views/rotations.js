/* Rotations: where a team gets stuck, where it scores, and why. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, court } = VB;
  const S = VB.stats;
  const P = VB.points;
  const ORDER = [1, 6, 5, 4, 3, 2]; // the order they come around in
  // Position 1 to 6 on their own court, net at the top, before the serve.
  const SPOTS = [[7.5, -6.4], [7.5, -1.4], [4.5, -1.4], [1.5, -1.4], [1.5, -6.4], [4.5, -6.4]];
  let pick = null;
  let ofTeam = null;

  VB.views.rotations = function rotations(root) {
    const cfg = store.settings();
    const team = VB.app.team();
    const got = VB.app.touches();
    root.append(VB.app.scopeHead('Rotations'));
    if (!got.all.length) return root.append(VB.app.noTouches('rallies'));
    const all = P.list(got.all, team.id).filter((r) => r.rot);
    if (!all.length) return root.append(h('p', { class: 'blank-line' }, 'No rotations marked in this film.'));
    const play = (rs, t) => VB.watch(rs, `${team.name}: ${t}`);
    const total = P.summary(all);
    const passes = VB.touches.passes(got.all.filter((r) => r.teamId === team.id));
    const rots = ORDER.map((n) => ({ n, rows: all.filter((r) => r.rot === n) })).filter((x) => x.rows.length).map((x) => ({ ...x, ...P.summary(x.rows), pass: VB.touches.passAvg(passes.filter((r) => r.rot === x.n)) }));
    const known = (rs) => rs.filter((r) => !r.quick);
    const ranked = rots.slice().sort((a, b) => a.net - b.net || (a.sideOut || 0) - (b.sideOut || 0));
    const [worst, best] = [ranked[0], ranked[ranked.length - 1]];
    // Rotations that finished level share the tile. All level: the better side-out goes first.
    const tie = (x) => (best.net === worst.net ? [x] : ORDER.map((n) => rots.find((q) => q.n === n && q.net === x.net)).filter(Boolean));
    const tile = (label, x) => {
      const all6 = tie(x);
      const rs = all6.flatMap((q) => q.rows);
      const names = all6.map((q) => q.n);
      return [`${label} rotation${all6.length > 1 ? 's' : ''}`, names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : String(x.n), all6.length > 1 ? `${net(x.net)} each` : `${net(x.net)} over ${rs.length} rallies`, rs, rs.length, VB.tone.rate(won(rs).length, rs.length, total.won / all.length)];
    };
    const runs = P.runs(all);
    if (ofTeam !== team.id || !rots.some((x) => x.n === pick)) { pick = worst.n; ofTeam = team.id; }
    const net = (n) => (n > 0 ? '+' + n : n < 0 ? '−' + -n : 'Even');
    const won = (rs) => rs.filter((r) => r.won);
    const lost = (rs) => rs.filter((r) => !r.won);
    const score = (r) => `${r.from.join('–')} to ${r.to.join('–')}`;

    root.append(h('p', { class: 'lede' }, `${all.length} rallies, ${total.won} won and ${total.lost} lost.${VB.views.leftOut(got.without, 'rallies')} Click any number or bar to watch those rallies.`),
      VB.views.numbers([
        ['Side-out', S.pct(total.sideOut), `won ${won(total.receive).length} of ${total.receive.length} receiving`, won(total.receive), total.receive.length, VB.tone.versus(won(total.receive).length, total.receive.length, lost(total.serve).length, total.serve.length)],
        ['Points on serve', S.pct(total.scoring), `won ${won(total.serve).length} of ${total.serve.length} serving`, won(total.serve), total.serve.length, VB.tone.versus(won(total.serve).length, total.serve.length, lost(total.receive).length, total.receive.length)],
        tile('Best', best),
        tile('Weakest', worst),
        ['Longest run given up', runs.length ? String(runs[0].rows.length) : 'None', runs.length ? `rotation ${runs[0].rot}, set ${runs[0].set}, ${score(runs[0])}` : 'never 3 in a row', runs.length ? runs[0].rows : null, null],
      ], play, cfg.minN), VB.views.toneKey('the teams they faced, or for a rotation, their own average'));

    const graded = passes.filter((r) => r.pass != null);
    rots.forEach((x) => { x.got = graded.filter((r) => r.rot === x.n); });
    const toned = (text, n, t) => h('td', { class: t && n >= cfg.minN ? 'tone ' + t : '' }, h('span', {}, text));

    /* All six side by side. The thin line is the team's own average. */
    const bar = (v, rows, avg, say) => {
      const td = h('td', { class: 'rb' + (rows.length < cfg.minN ? ' few' : '') }, h('div', { class: 'rb-in' }, h('span', { class: 'rb-track' }, h('i', { class: rows.length < cfg.minN ? '' : VB.tone.rate(won(rows).length, rows.length, avg), style: { width: (v || 0) * 100 + '%' } }), avg == null ? null : h('b', { style: { left: avg * 100 + '%' } })),
        h('span', { class: 'rb-num' }, rows.length ? S.pct(v) : '–'), h('span', { class: 'rb-n' }, rows.length ? `${won(rows).length} of ${rows.length}` : '')));
      if (!rows.length) return td;
      ui.tip(td, () => [h('strong', {}, `${say}: ${S.pct(v)}`), h('div', {}, `${won(rows).length} won, ${lost(rows).length} lost`), h('div', {}, `All six rotations: ${S.pct(avg)}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      return ui.clickable(td, `${say}, ${won(rows).length} of ${rows.length}. Watch.`, () => play(rows, say.toLowerCase()));
    };
    const most = Math.max(...rots.map((x) => Math.abs(x.net)), 1);
    const netBar = (x) => {
      const td = h('td', { class: 'rb net' + (x.rows.length < cfg.minN ? ' few' : '') }, h('div', { class: 'rb-in' }, h('span', { class: 'rb-track two' }, h('i', { class: x.net < 0 ? 'bad2' : 'good2', style: { width: (Math.abs(x.net) / most) * 50 + '%', [x.net < 0 ? 'right' : 'left']: '50%' } })), h('span', { class: 'rb-num' }, net(x.net))));
      ui.tip(td, () => [h('strong', {}, `Rotation ${x.n}: ${net(x.net)}`), h('div', {}, `${x.won} points won, ${x.lost} lost`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      return ui.clickable(td, `Rotation ${x.n}, ${x.won} won and ${x.lost} lost. Watch.`, () => play(x.rows, `rotation ${x.n}`));
    };
    root.append(h('section', {}, h('h2', {}, 'All six'), h('div', { class: 'tablewrap' }, h('table', { class: 'plain rots' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Rotation'), ['Pass', 'Side-out', 'First-swing kill', 'Points on serve', 'Points won minus lost'].map((c, i) => h('th', { scope: 'col', class: i === 1 || i > 2 ? 'rb' : null }, c)))),
      h('tbody', {}, rots.map((x) => h('tr', { class: x.n === pick ? 'on' : '' },
        h('th', { scope: 'row' }, h('button', { type: 'button', class: 'linkbtn', 'aria-pressed': String(x.n === pick), onclick: () => { pick = x.n; VB.app.render(); } }, `Rotation ${x.n}`)),
        toned(VB.views.avg(x.pass), x.got.length, VB.tone.mean(x.got.map((r) => r.pass), graded.map((r) => r.pass))), bar(x.sideOut, x.receive, total.sideOut, `Rotation ${x.n} receiving`),
        toned(known(x.receive).length ? S.pct(x.first) : '–', known(x.receive).length, VB.tone.rate(Math.round(x.first * known(x.receive).length), known(x.receive).length, total.first)), bar(x.scoring, x.serve, total.scoring, `Rotation ${x.n} serving`), netBar(x)))))),
    h('p', { class: 'muted small' }, `The rotation is the position the setter is in, as the stats file or whoever tagged it has it. The thin line on each bar is the average of all six. Pass is out of 3. Faded bars have fewer than ${cfg.minN} rallies.`)));

    /* One rotation up close */
    const x = rots.find((r) => r.n === pick);
    const name = `rotation ${x.n}`;
    const attacks = VB.app.rows().filter((r) => r.rot === x.n && r.phase === 'first' && r.a.rally);
    const ends = (rows, title) => h('div', {}, h('h3', {}, title), rows.length && !known(rows).length ? h('p', { class: 'muted small' }, `${won(rows).length} won, ${lost(rows).length} lost. How they ended is not tagged.`) : rows.length ? VB.views.sheet(`${won(rows).length} won, ${lost(rows).length} lost`, ['Rallies', 'Share'], P.HOW.map((e) => ({ e, rows: rows.filter((r) => r.end === e.id) })).filter((l) => l.rows.length).map(({ e, rows: rs }) => ({
      label: e.label, hint: e.won ? 'won' : 'lost', n: rs.length, rows: rs,
      cells: [String(rs.length), h('div', { class: 'sharebar ' + (e.won ? 'plus' : 'minus') }, h('i', { style: { width: (rs.length / rows.length) * 100 + '%' } }), h('span', {}, S.pct(rs.length / rows.length)))],
    })), (rs, t) => play(rs, `${name} ${title.toLowerCase()}, ${t.toLowerCase()}`), 0, 'ends') : h('p', { class: 'muted small' }, 'None in this film.'));
    const mine = runs.filter((r) => r.rot === x.n);
    const line = P.lineup(x.rows);

    root.append(h('section', { class: 'rot-one' }, h('div', { class: 'sec-head' }, h('h2', {}, `Rotation ${x.n} up close`),
      ui.segmented(rots.map((r) => ({ value: r.n, label: String(r.n) })), pick, (v) => { pick = v; VB.app.render(); })),
    h('div', { class: 'rot-grid' },
      line ? h('figure', { class: 'heatfig' }, h('figcaption', {}, h('b', {}, 'Who is where')), lineupCourt(line.six, x.n, team),
        h('p', { class: 'muted small' }, `${line.count > 1 ? `The usual six, on court for ${line.n} of these ${line.of} rallies. ${line.count} line-ups in all.` : 'The same six every time.'} The file does not say who the libero is in for.`)) : null,
      ends(x.receive, 'Receiving'), ends(x.serve, 'Serving')),
    h('div', { class: 'maps' },
      h('section', {}, h('h3', {}, 'Who swings at the first ball'), attacks.length ? VB.views.sheet('Hitter', ['Swings', 'Share', 'Kill %', 'Eff', 'Most used set'], S.mix(attacks, (r) => r.num || null).map((m) => {
        const q = S.summary(m.rows);
        const [set] = S.mix(m.rows, (r) => r.type || null);
        return { label: VB.app.who(m.id), n: q.ta, rows: m.rows, cells: [String(m.n), S.pct(m.n / attacks.length), { text: S.pct(q.killPct), tone: VB.views.hitTone.kill(m.rows, attacks) }, { text: S.eff(q.eff), tone: VB.views.hitTone.eff(m.rows, attacks) }, set ? { text: `${VB.setName(set.id)} (${set.n})`, rows: set.rows, say: VB.setName(set.id) } : '–'] };
      }), (rs, t) => play(rs, `${name} first ball, ${t}`), cfg.minN) : h('p', { class: 'muted small' }, 'No first-ball swings in this film.')),
      h('section', {}, h('h3', {}, 'Who serves'), x.serve.some((r) => r.server) ? VB.views.sheet('Server', ['Serves', 'Points won', 'Aces', 'Errors'], S.mix(x.serve, (r) => r.server).map((m) => {
        const [aces, errs] = [m.rows.filter((r) => r.end === 'won-ace'), m.rows.filter((r) => !r.won && !r.quick && r.R.hits.length === 1)];
        return { label: VB.app.who(m.id), n: m.n, rows: m.rows, cells: [String(m.n), { text: `${S.pct(won(m.rows).length / m.n)} (${won(m.rows).length})`, rows: won(m.rows), say: 'points won', tone: VB.tone.rate(won(m.rows).length, m.n, total.scoring) }, ...(known(m.rows).length ? [{ text: String(aces.length), rows: aces, say: 'aces' }, { text: String(errs.length), rows: errs, say: 'errors' }] : ['–', '–'])] };
      }), (rs, t) => play(rs, `${name} serving, ${t}`), cfg.minN) : h('p', { class: 'muted small' }, x.serve.length ? 'Who served is not tagged. Set the line-ups and it fills in.' : 'None in this film.'))),
    h('p', { class: 'muted small' }, mine.length ? `Gave up 3 or more in a row ${mine.length === 1 ? 'once' : mine.length + ' times'} in this rotation.` : 'Never gave up 3 in a row in this rotation.')));

    const many = got.matches.length > 1;
    if (runs.length) {
      root.append(h('section', {}, h('h2', {}, 'Runs they gave up'), VB.views.sheet('Points in a row', ['Rotation', 'Set', 'Score', ...(many ? ['Match'] : []), 'How they went'], runs.slice(0, 10).map((r) => ({
        label: `${r.rows.length} in a row`, n: r.rows.length, rows: r.rows,
        cells: [String(r.rot), String(r.set), score(r), ...(many ? [r.m.title] : []), S.mix(r.rows, (q) => q.end).map((m) => `${m.n} ${P.endOf(m.id).label.toLowerCase()}`).join(', ')],
      })), play, 0, 'runs' + (many ? ' many' : '')), h('p', { class: 'muted small' }, `Three or more points in a row for the other side.${runs.length > 10 ? ` The 10 longest of ${runs.length}.` : ''}`)));
    }
  };

  function lineupCourt(six, rot, team) {
    const ct = court.make({ px: 260, view: { x0: -0.6, x1: 9.6, y0: -9.3, y1: 0.4 }, label: `Rotation ${rot}: ${six.map((n, i) => `#${n} in ${i + 1}`).join(', ')}` });
    six.forEach((num, i) => {
      const [X, Y] = ct.at(SPOTS[i]);
      const p = team.roster.find((q) => q.num === num);
      ct.svg.append(s('g', { class: 'who' + (i + 1 === rot ? ' setter' : '') }, s('circle', { cx: X, cy: Y, r: 17 }), s('text', { x: X, y: Y + 5.5, class: 'who-num' }, num),
        s('text', { x: X, y: Y + 30, class: 'who-pos' }, [p && p.pos, i === 0 ? 'serves' : null].filter(Boolean).join(', '))));
    });
    return ct.svg;
  }
})();
