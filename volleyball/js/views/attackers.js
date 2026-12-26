/* Attackers: route map, hit chart and set-by-set breakdown for each hitter. */
(function () {
  const VB = window.VB;
  const { h, ui, store, court } = VB;
  const S = VB.stats;
  const T = VB.touches;
  const ui_ = { zones: 9, metric: 'share', routes: 'all', f: {} };

  // Six headline numbers. Each one opens its clips.
  const isKill = (r) => r.result === 'kill';
  const isMiss = (r) => r.result === 'error' || r.result === 'blocked';
  const worth = (r) => (isKill(r) ? 1 : isMiss(r) ? -1 : 0);
  // Colors for hitting: kill rate and efficiency of some swings against others.
  VB.views.hitTone = {
    kill: (rs, base) => VB.tone.versus(rs.filter(isKill).length, rs.length, base.filter(isKill).length, base.length),
    miss: (rs, base) => VB.tone.versus(rs.filter(isMiss).length, rs.length, base.filter(isMiss).length, base.length, true),
    eff: (rs, base) => VB.tone.mean(rs.map(worth), base.map(worth)),
  };

  // base: the swings to compare with, such as the other side's. short: without the tiles that repeat a table on the same page.
  VB.views.kpis = function kpis(rows, title, minN, base = [], short = false) {
    const tone = VB.views.hitTone;
    const q = S.summary(rows);
    const off = rows.filter((r) => r.shotGroup === 'off');
    const shots = rows.filter((r) => r.shotGroup);
    const inSys = rows.filter((r) => r.pass >= 2);
    const outSys = rows.filter((r) => r.pass != null && r.pass < 2);
    const [first, trans] = ['first', 'trans'].map((p) => rows.filter((r) => r.phase === p));
    const [qi, qo, qf, qt] = [inSys, outSys, first, trans].map(S.summary);
    const items = [
      ['Kill %', S.pct(q.killPct), `${q.k} of ${q.ta}`, rows.filter(isKill), q.ta, tone.kill(rows, base), 'kill'],
      ['Hitting efficiency', S.eff(q.eff), `${q.k} K, ${q.errs} E, ${q.ta} att`, rows, q.ta, tone.eff(rows, base), 'hit'],
      ['Errors', S.pct(q.errPct), `${q.e} hit, ${q.b} blocked`, rows.filter(isMiss), q.ta, tone.miss(rows, base), 'miss'],
      ['First ball kill %', S.pct(qf.killPct), `${qf.k} of ${qf.ta}, eff ${S.eff(qf.eff)}`, first, qf.ta, tone.kill(first, base.filter((r) => r.phase === 'first')), 'first'],
      ['Transition kill %', S.pct(qt.killPct), `${qt.k} of ${qt.ta}, eff ${S.eff(qt.eff)}`, trans, qt.ta, tone.kill(trans, base.filter((r) => r.phase === 'trans')), 'trans'],
      ['2–3 pass kill %', S.pct(qi.killPct), `${qi.k} of ${qi.ta}`, inSys, qi.ta, tone.kill(inSys, base.filter((r) => r.pass >= 2))],
      ['0–1 pass kill %', S.pct(qo.killPct), `${qo.k} of ${qo.ta}`, outSys, qo.ta, tone.kill(outSys, base.filter((r) => r.pass != null && r.pass < 2))],
      ['Tips and rolls', S.pct(shots.length ? off.length / shots.length : null), `${off.length} of ${shots.length}`, off, shots.length],
    ];
    return VB.views.numbers(short ? [...items.slice(0, 3), items[7]] : items, (rs, t) => VB.watch(rs, `${title}: ${t}`), minN, short ? 'n4' : '');
  };

  /*
   * First ball, split by who passed the serve: the hitter, or a teammate. Passing pulls a hitter back and
   * shortens the approach, so the two can look like different players.
   */
  function whoPassed({ rows, title, play, minN, passes }) {
    const sides = [
      { id: 'own', label: `After ${title} passes`, who: 'They passed' },
      { id: 'mate', label: 'After a teammate passes', who: 'A teammate passed' },
    ].map((x) => ({ ...x, rows: rows.filter((r) => r.passer === x.id) }));
    if (!sides[0].rows.length) return null;
    const known = sides.filter((x) => x.rows.length);
    const cell = (rs, of, say) => (of.length ? { text: rs.length ? `${S.pct(rs.length / of.length)} (${rs.length})` : '·', rows: rs, say } : '–');
    return h('section', {}, h('div', { class: 'sec-head' }, h('h3', {}, 'When they pass the serve themselves')),
      h('p', { class: 'muted small' }, `First-ball swings only.${passes ? ` ${title} passed ${ui.count(passes, 'serve')} and took the swing on ${sides[0].rows.length}.` : ''} Seen from behind the attacker. Click a mark to watch it.`),
      court.heatLegend(),
      h('div', { class: 'maps' }, known.map((x) => {
        const over = x.rows.filter((r) => r.a.land && r.a.land[1] > 0).length;
        return h('figure', { class: 'heatfig' }, h('figcaption', {}, h('b', {}, x.label), h('span', {}, ` ${ui.count(x.rows.length, 'swing')}`), x.rows.length < minN ? h('em', { class: 'flag' }, 'small sample') : null),
          court.heatmap(x.rows, { px: 360, label: `${x.label}: where ${x.rows.length} swings landed`, onplay: play }),
          over < x.rows.length ? h('p', { class: 'muted small' }, `${x.rows.length - over} not on the map: into the net, blocked back, or no landing spot.`) : null);
      })),
      VB.views.sheet('First ball', ['Swings', 'Kill %', 'Eff', 'Line', 'Cross', 'Off-speed', 'Errors and blocks'], known.map((x) => {
        const q = S.summary(x.rows);
        const shots = x.rows.filter((r) => r.shotGroup);
        const shot = (id, say) => cell(shots.filter((r) => r.shotGroup === id), shots, say);
        return { label: x.who, n: q.ta, rows: x.rows, cells: [String(x.rows.length), { text: S.pct(q.killPct), rows: x.rows.filter((r) => r.result === 'kill'), say: 'kills' }, S.eff(q.eff), shot('line', 'line'), shot('cross', 'cross'), shot('off', 'tips and rolls'), cell(x.rows.filter((r) => r.result === 'error' || r.result === 'blocked'), x.rows, 'errors and blocks')] };
      }), play, minN));
  }

  // Only what this hitter has swings for, and nothing where that leaves no choice.
  const FILTERS = (cfg, setters, passers, swings) => [
    ['phase', 'Every phase', VB.PHASES.map((p) => ({ value: p.id, label: p.label })), (r, v) => r.phase === v],
    passers ? ['passer', 'Whoever passed', [{ value: 'own', label: 'They passed' }, { value: 'mate', label: 'A teammate passed' }], (r, v) => r.passer === v] : null,
    setters.length > 1 ? ['setNo', 'Every setter', setters.map((n) => ({ value: n, label: `Set by ${VB.app.who(n)}` })), (r, v) => r.setNo === v] : null,
    ['type', 'Every set', cfg.setTypes.map((t) => ({ value: t.id, label: VB.setName(t.id) })), (r, v) => r.type === v],
    ['pass', 'Every pass', VB.PASSES.map((p) => ({ value: String(p.id), label: p.id + ' pass' })), (r, v) => String(r.pass) === v],
    ['rot', 'Every rotation', [1, 6, 5, 4, 3, 2].map((n) => ({ value: String(n), label: 'Rotation ' + n })), (r, v) => String(r.rot) === v],
    ['stage', 'Whole set', S.STAGES.map((x) => ({ value: x.id, label: x.label + ' in set' })), (r, v) => r.stage === v],
    ['shot', 'Every shot', VB.SHOTS.map((x) => ({ value: x.id, label: x.name || x.label })), (r, v) => r.shot === v],
    ['result', 'Every result', VB.RESULTS.map((x) => ({ value: x.id, label: x.label })), (r, v) => r.result === v],
  ].filter(Boolean).map(([k, label, opts, test]) => [k, label, opts.filter((o) => swings.some((r) => test(r, o.value))), test]).filter(([, , opts]) => opts.length > 1);

  VB.views.attackers = function attackers(root, [num]) {
    const cfg = store.settings();
    const team = VB.app.team();
    const by1 = new Map();
    for (const m of VB.app.scopeMatches()) for (const [id, n] of T.passers(store.ralliesOf(m.id), store.attacksOf(m.id))) by1.set(id, n);
    const all = VB.app.rows().map((r) => ({ ...r, passer: !by1.has(r.id) ? null : by1.get(r.id) === r.num ? 'own' : 'mate' }));
    root.append(VB.app.scopeHead('Attackers'));
    if (!all.length) return root.append(VB.app.noData());
    const by = S.groupBy(all, (r) => r.num);
    if (num && !by.has(num)) return VB.app.go('#/attackers');

    const nums = [...by].sort((a, b) => b[1].length - a[1].length);
    const posOf = (n) => { const p = team.roster.find((x) => x.num === n); return (p && p.pos) || (by.get(n)[0] || {}).pos || ''; };
    const link = (href, label, n, on) => h('a', { href, class: on ? 'on' : '', 'aria-current': on ? 'page' : null }, h('span', {}, VB.views.named(label)), h('span', { class: 'n' }, String(n)));
    const side = h('nav', { class: 'sidelist', 'aria-label': 'Attackers' }, link('#/attackers', 'Everyone', all.length, !num),
      VB.POSITIONS.map((p) => {
        const mine = nums.filter(([n]) => posOf(n) === p.id);
        return mine.length ? [h('h3', { style: { '--lane': VB.posColor(p.id) }, class: 'laned' }, p.plural), mine.map(([n, rs]) => link(`#/attackers/${n}`, VB.app.who(n), rs.length, n === num))] : null;
      }),
      (() => { const rest = nums.filter(([n]) => !posOf(n)); return rest.length ? [h('h3', {}, 'No position'), rest.map(([n, rs]) => link(`#/attackers/${n}`, VB.app.who(n), rs.length, n === num))] : null; })());
    const main = h('div', { class: 'split-main' });
    root.append(h('div', { class: 'split' }, side, main));

    const card = (rows, title, sub, open, color) => {
      const q = S.summary(rows);
      const small = q.ta < cfg.minN;
      const el = h('article', { class: 'rcard', style: { '--lane': color } }, h('div', { class: 'rcard-art' }, court.mini(rows, { px: 200, view: { x0: -1.8, x1: 10.8, y0: court.hasRuns(all) ? -8.4 : -4.8, y1: 10.6 } })),
        h('div', { class: 'rcard-text' }, h('h3', {}, VB.views.named(title)), h('p', {}, sub),
          h('p', { class: small ? 'dim' : '' }, h('b', { class: small ? '' : VB.views.hitTone.kill(rows, all) }, S.pct(q.killPct)), ' kill  ', h('b', { class: small ? '' : VB.views.hitTone.eff(rows, all) }, S.eff(q.eff)), ' eff'), small ? h('em', { class: 'flag' }, 'small sample') : null));
      return ui.clickable(el, `${title}, ${sub}`, open);
    };

    if (!num) {
      main.append(h('div', { class: 'main-head' }, h('h2', {}, 'Everyone'), h('span', { class: 'muted' }, court.hasRuns(all) ? 'Average approach on each set, and where the ball went.' : 'Contact and landing of each attack. Trace runs in the film room to add approaches.')), court.resultLegend(all),
        h('div', { class: 'rcards' }, nums.map(([n, rs]) => card(rs, VB.app.who(n), `${VB.label(VB.POSITIONS, posOf(n)) || 'No position'}, ${ui.count(rs.length, 'attack')}`, () => VB.app.go(`#/attackers/${n}`), VB.posColor(posOf(n))))), VB.views.toneKey(`${team.name}’s average`),
        VB.views.blockTable(all, cfg.minN) || '');
      return;
    }

    const body = h('div');
    main.append(body);
    const defs = FILTERS(cfg, S.mix(all, (r) => r.setNo).map((m) => m.id), by1.size, by.get(num));
    // A choice made for another hitter stays only if this one has it too.
    for (const k of Object.keys(ui_.f)) if (!defs.some(([id, , opts]) => id === k && opts.some((o) => o.value === ui_.f[k]))) delete ui_.f[k];
    function paint() {
      const base = by.get(num);
      const rows = base.filter((r) => defs.every(([k, , , test]) => !ui_.f[k] || test(r, ui_.f[k])));
      const active = defs.some(([k]) => ui_.f[k]);
      const title = VB.app.who(num);
      const play = (rs, t) => VB.watch(rs, rs.length === 1 ? t : `${title}: ${t}`);
      const spots = rows.filter((r) => r.contact);
      const traced = rows.filter((r) => r.a.path.length > 1);
      const landed = rows.filter((r) => r.zone9 != null);
      const avg = ui_.routes === 'avg' && traced.length > 1;

      const map = court.make({ px: 380, view: { x0: -1.8, x1: 10.8, y0: traced.length ? -8.6 : -6.6, y1: 10.6 }, label: `Route map for ${title}` });
      court.drawRoutes(map, rows, { onplay: play, typical: avg, faint: avg, r: 4.2 });
      const shotRows = S.mix(rows, (r) => r.shot);
      const tells = S.attackerTells(all, num, title).filter((t) => t.z >= 1).slice(0, 4);
      const types = S.mix(rows, (r) => r.type);
      const toned = (text, rs, f) => { const t = rs.length < cfg.minN ? '' : f(rs, rows); return h('td', { class: t ? 'tone ' + t : '' }, h('span', {}, text)); };

      ui.swap(body,
        h('div', { class: 'main-head' }, h('h2', {}, VB.views.named(title)), VB.views.pos(posOf(num), (VB.byId(VB.POSITIONS, posOf(num)) || {}).name), h('span', { class: 'muted' }, `${active ? `${rows.length} of ` : ''}${ui.count(base.length, 'attack')}`), VB.replay.testButton(rows, `Against ${title}`),
          h('span', { class: 'grow' }), rows.length ? h('button', { type: 'button', class: 'btn', onclick: () => play(rows, 'all attacks') }, ui.icon('play', 14), 'Watch all') : null,
          h('button', { type: 'button', class: 'btn has-caret', 'aria-haspopup': 'menu', onclick: (e) => ui.menu(e.currentTarget, [{ label: 'Player reel', run: () => VB.views.playerReel(num) }, { label: 'Recruiting video', run: () => VB.views.recruiting(num) }]) }, 'Make a reel', ui.icon('down', 14))),
        h('div', { class: 'filters' }, defs.map(([k, label, opts]) => ui.select([{ value: '', label }, ...opts], ui_.f[k], (v) => { ui_.f[k] = v; paint(); }, { class: ui_.f[k] ? 'set' : '', 'aria-label': label })),
          active ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { ui_.f = {}; paint(); } }, 'Clear') : null),
        VB.views.kpis(rows, title, cfg.minN, all.filter((r) => r.num !== num)), h('div', { class: 'under-kpis' }, VB.views.toneKey('the rest of the team'), h('a', { class: 'linkbtn', href: `#/playerslike/${num}` }, 'Players like this one')),
        rows.length ? [
          h('div', { class: 'maps' },
            h('section', {}, h('div', { class: 'sec-head' }, h('h3', {}, 'Route map'), traced.length < 2 ? null : ui.segmented([{ value: 'all', label: 'Every run' }, { value: 'avg', label: 'Average by set' }], ui_.routes, (v) => { ui_.routes = v; paint(); }, 'Route map detail')),
              court.resultLegend(rows), map.svg,
              spots.length > traced.length ? h('p', { class: 'muted small' }, `${ui.count(spots.length - traced.length, 'attack')} came from a stats file, which has no approach. `, h('a', { href: `#/room/${spots.find((r) => r.a.path.length < 2).m.id}/${spots.find((r) => r.a.path.length < 2).id}` }, 'Trace them in the film room')) : null,
              spots.length < rows.length ? h('p', { class: 'muted small' }, `${ui.count(rows.length - spots.length, 'attack')} not on the map: no trace.`) : null),
            h('section', {}, h('div', { class: 'sec-head' }, h('h3', {}, 'Hit chart'), ui.segmented([{ value: 'share', label: 'Where' }, { value: 'kill', label: 'Kill %' }], ui_.metric, (v) => { ui_.metric = v; paint(); }, 'Hit chart measure'),
              ui.segmented([{ value: 9, label: '9 zones' }, { value: 6, label: '6' }], ui_.zones, (v) => { ui_.zones = v; paint(); }, 'Number of zones')),
              h('p', { class: 'muted small' }, 'Seen from behind the attacker. Zone numbers are the defense\'s.'),
              court.hitChart(rows, { zones: ui_.zones, metric: ui_.metric, minN: cfg.minN, px: 360, onplay: play }),
              landed.length < cfg.minN && landed.length ? h('p', { class: 'muted small' }, `Counts, not percentages: only ${landed.length} attacks here.`) : null,
              h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ['Shot', 'Att', 'Share', 'Kill %', 'Eff'].map((x) => h('th', { scope: 'col' }, x)))),
                h('tbody', {}, shotRows.map((m) => { const q = S.summary(m.rows); return ui.clickable(h('tr', { class: q.ta < cfg.minN ? 'small-n' : '' }, h('th', { scope: 'row' }, VB.label(VB.SHOTS, m.id)), h('td', {}, String(m.n)), h('td', {}, S.pct(m.share)), toned(S.pct(q.killPct), m.rows, VB.views.hitTone.kill), toned(S.eff(q.eff), m.rows, VB.views.hitTone.eff)), null, () => play(m.rows, VB.label(VB.SHOTS, m.id).toLowerCase())); }))))),
          VB.views.againstBlock({ rows, title, play, minN: cfg.minN }),
          active ? null : VB.views.approachTiming({ rows, title, play, again: paint }),
          whoPassed({ rows, title, play, minN: cfg.minN, passes: active ? 0 : T.passes(VB.app.touches().all).filter((r) => r.teamId === team.id && r.num === num).length }),
          tells.length ? h('section', {}, h('h3', {}, 'Strongest tells'), VB.views.tellList(tells, cfg.minN, (t) => play(t.rows, `${t.cond}, ${t.outcome}`))) : null,
          h('section', {}, h('h3', {}, 'By set type'), h('div', { class: 'rcards' }, types.map((m) => card(m.rows, VB.setName(m.id), `${ui.count(m.n, 'attack')}, ${S.pct(m.share)}`, () => play(m.rows, VB.setName(m.id)), VB.laneColor(VB.views.laneOf(m.rows)))))), VB.views.toneKey(`${team.name}’s average`)]
          : h('p', { class: 'blank-line' }, 'No attacks match these filters.'));
      if (!active) VB.library.fill(body, posOf(num));
    }
    paint();
  };

  VB.views.tellList = function tellList(tells, minN, play, showWho) {
    return h('div', { class: 'tells' }, tells.map((t) => ui.clickable(h('div', { class: 'tell' },
      h('b', {}, showWho && t.who !== 'Setter' ? `${t.who} ${t.cond === 'overall' ? '' : t.cond}`.trim() : t.cond[0].toUpperCase() + t.cond.slice(1)),
      h('span', {}, ` ${t.outcome} `), h('span', { class: 'tell-n' }, `${t.k} of ${t.n}`),
      h('small', {}, `${S.pct(t.share)}, ${t.cond === 'overall' ? 'team' : 'otherwise'} ${S.pct(t.base)}`, t.n < minN ? h('em', { class: 'flag' }, 'small sample') : null)), `${t.cond}: ${t.outcome}, ${t.k} of ${t.n}. Watch.`, () => play(t))));
  };
})();
