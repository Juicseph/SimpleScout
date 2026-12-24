/* Setter distribution: who gets the ball, from where, and when. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, court } = VB;
  const S = VB.stats;
  let by = 'num';

  /* One menu entry, six screens. Picking a setter on one keeps them on the others. */
  VB.views.oneSetter = '';
  const TABS = [['who', '#/setter', 'Who gets it'], ['best', '#/setter/best', 'Best option'], ['middle', '#/setter/middle', 'Middle’s route'], ['forecast', '#/setter/forecast', 'Forecast'], ['accuracy', '#/setter/accuracy', 'Accuracy'], ['tempo', '#/tempo', 'Speed']];
  VB.views.setterTabs = (on) => h('nav', { class: 'tabs', 'aria-label': 'Setter reports' }, TABS.map(([id, href, label]) => h('a', { href, class: id === on ? 'on' : '', 'aria-current': id === on ? 'page' : null }, label)));

  VB.views.setterRows = (rows) => [
    ['', [['All sets', rows]]],
    ['Pass', VB.PASSES.map((p) => [p.label + ' pass', rows.filter((r) => r.pass === p.id)])],
    ['Phase', VB.PHASES.map((p) => [p.label, rows.filter((r) => r.phase === p.id)])],
    ['Rotation', [1, 6, 5, 4, 3, 2].map((n) => [`Rotation ${n}`, rows.filter((r) => r.rot === n)])],
    ['Setter', [['Setter front row', rows.filter((r) => r.setter === 'F')], ['Setter back row', rows.filter((r) => r.setter === 'B')]]],
    ['Score', [...S.STAGES.map((x) => [`${x.label} (${x.hint.toLowerCase()})`, rows.filter((r) => r.stage === x.id)]), ['Late and within 2', rows.filter((r) => r.stage === 'late' && Math.abs(r.margin) <= 2)], ['Behind by 3+', rows.filter((r) => r.margin <= -3)]]],
  ];

  // The net from above, one box a lane: { id, label, t: shade 0..1, big, sub, rows, say, run }.
  function laneStrip(label, items) {
    const W = 640;
    const strip = s('svg', { viewBox: `0 0 ${W} 190`, class: 'lanes', role: 'group', 'aria-label': label });
    strip.append(s('rect', { x: 0, y: 14, width: W, height: 176, class: 'ct-floor' }), s('line', { x1: 0, y1: 14, x2: W, y2: 14, class: 'ct-net' }));
    items.forEach((l, i) => {
      const box = l.id === 'back' ? { x: 0, y: 109, w: W, h: 80 } : { x: (i * W) / 3, y: 16, w: W / 3, h: 91 };
      const bg = court.heat(l.id, l.t);
      const ink = court.inkOn(bg);
      const mid = box.x + box.w / 2;
      const g = s('g', { class: 'hz-cell' }, s('rect', { x: box.x + 1, y: box.y, width: box.w - 2, height: box.h, fill: bg, class: 'hz' }),
        s('text', { x: mid, y: box.y + box.h / 2 + 4, 'font-size': 26, fill: ink, class: 'hz-num' }, l.big),
        s('text', { x: mid, y: box.y + box.h / 2 + 24, fill: ink, class: 'hz-sub' }, l.sub),
        s('text', { x: box.x + 10, y: box.y + 18, fill: ink, class: 'hz-zone' }, l.label));
      if (l.rows.length) ui.clickable(g, `${l.say}. Watch.`, l.run);
      strip.append(g);
    });
    return strip;
  }
  VB.views.laneStrip = laneStrip;

  /*
   * The forecast, or why there is none. It is tested on this very film each time the page opens, and only shown if its odds
   * were better than the team's usual split on sets it had not seen.
   */
  const ask = { rot: 1, pass: '2', phase: 'first' };
  function forecast(rows, subject, play) {
    const F = VB.forecast;
    const use = F.usable(rows);
    const T = F.test(rows);
    const box = (...kids) => h('section', { class: 'forecast' }, h('h2', {}, 'Setter forecast'), kids);
    const parts = (n) => ui.count(n, T.by === 'match' ? 'match' : 'set', T.by === 'match' ? 'matches' : 'sets');
    if (T.few) return box(h('p', { class: 'muted' }, `Needs 80 sets of the ball, from two matches or three sets of one. This film has ${T.n}.`));
    const M = F.train(use);
    const usual = VB.LANES.map((l) => `${S.pct(M.usual[l.id])} ${l.label.toLowerCase()}`).join(', ');
    if (!T.ok) {
      return box(h('p', {}, h('b', {}, 'No forecast here. '), `Tried on ${T.n} sets it had not seen, the rotation and the pass said no more about where the ball goes than ${subject}’s usual split does: ${usual}.`),
        h('p', { class: 'muted small' }, 'Either this setter is hard to read, or there is too little film to tell. It is tried again whenever you add film.'));
    }
    const now = { rot: ask.rot, pass: +ask.pass, phase: ask.phase };
    const odds = M.odds(now);
    const same = (r) => r.rot === ask.rot && F.CUES.pass(r) === F.CUES.pass(now);
    const max = Math.max(...F.LANES.map((l) => odds[l]));
    const strip = laneStrip('Forecast by lane', VB.LANES.map((l) => {
      const there = use.filter((r) => r.lane === l.id && r.rot === ask.rot);
      const who = S.mix(there, (r) => r.num || null).slice(0, 2).map((m) => '#' + m.id).join(' or ');
      const seen = there.filter(same);
      return { ...l, rows: seen, t: (odds[l.id] / max) * 0.9, big: S.pct(odds[l.id]), sub: `usually ${S.pct(M.usual[l.id])}${who ? `, ${who}` : ''}`, say: `${l.label}, ${S.pct(odds[l.id])}`, run: () => play(seen, `rotation ${ask.rot}, ${ask.pass === '1' ? '0 or 1' : ask.pass} pass, sets ${l.label.toLowerCase()}`) };
    }));
    const pick = (key, list, label) => h('div', { class: 'fc-ask' }, h('span', {}, label), ui.segmented(list, ask[key], (v) => { ask[key] = v; VB.app.render(); }, label));
    const lead = F.first(M.usual);
    const base = use.filter(same).length;
    return box(h('div', { class: 'maps lanes-row' },
      h('div', {}, strip, h('p', { class: 'muted small' }, `${ui.count(base, 'set')} in this film from rotation ${ask.rot} on that pass, so it leans on the wider pattern too. Click a lane to watch them.`)),
      h('div', {}, pick('rot', [1, 6, 5, 4, 3, 2].map((n) => ({ value: n, label: String(n) })), 'Rotation'), pick('pass', [{ value: '3', label: '3' }, { value: '2', label: '2' }, { value: '1', label: '0 or 1' }], 'Pass'), pick('phase', VB.PHASES.map((p) => ({ value: p.id, label: p.label })), 'When'),
        h('p', { class: 'fc-test' }, h('b', {}, 'How good is it? '), `Each ${T.by === 'match' ? 'match' : 'set of the match'} was forecast from the others. Its odds beat the usual split in ${T.wins} of ${parts(T.parts)}.`,
          T.sure >= 10 ? ` When it was 60% sure or more, it was right ${T.sureRight} of ${T.sure} times (${S.pct(T.sureRight / T.sure)}); the usual split gave those ${S.pct(T.sureUsual)}.` : '',
          T.right - T.usualRight < T.n * 0.04 ? ` Asked for one lane only, it is no better than always saying ${VB.label(VB.LANES, lead).toLowerCase()} (${T.right} against ${T.usualRight} of ${T.n}), so use the odds, not the top pick.` : ` Its top pick was right ${T.right} of ${T.n} times, against ${T.usualRight} for always saying ${VB.label(VB.LANES, lead).toLowerCase()}.`,
          T.by === 'set' ? ' All of this is one match, so it says how they set that day.' : ''))));
  }

  VB.views.setter = function setter(root, [tab]) {
    if (!['best', 'middle', 'forecast', 'accuracy'].includes(tab)) tab = 'who';
    const cfg = store.settings();
    const all = VB.app.rows();
    const team = VB.app.team();
    // A setter's own attack is not a set to anyone, so it is left out of the shares.
    const sets = all.filter((r) => r.type !== 'Dump');
    const { main, others } = S.setters(sets, cfg.minN);
    const only = main.some((m) => m.id === VB.views.oneSetter) ? VB.views.oneSetter : '';
    root.append(VB.app.scopeHead('Setter', main.length > 1 ? ui.select([{ value: '', label: 'Every setter' }, ...main.map((m) => ({ value: m.id, label: VB.app.who(m.id) }))], only, (v) => { VB.views.oneSetter = v; VB.app.render(); }, { 'aria-label': 'Setter' }) : null), VB.views.setterTabs(tab));
    if (!all.length) return root.append(VB.app.noData());
    const rows = only ? sets.filter((r) => r.setNo === only) : sets;
    const dumps = only ? 0 : all.length - rows.length;
    const subject = only ? VB.app.who(only) : team.name;
    const play = (rs, t) => VB.watch(rs, `${subject}: ${t}`);
    if (tab === 'forecast') return void root.append(forecast(rows, subject, play));
    if (tab === 'best') return void root.append(VB.views.bestOption(rows, { subject, play, minN: cfg.minN, order: VB.app.scopeMatches().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((m) => m.id) }));
    if (tab === 'middle') return void root.append(VB.views.middleRoute(rows, { subject, play, minN: cfg.minN }));
    if (tab === 'accuracy') {
      return void root.append(VB.views.setAccuracy(rows, play, cfg.minN) || h('div', { class: 'blank-state' }, h('h2', {}, 'Not enough sets to judge yet'),
        h('p', {}, `This needs ${VB.placement.LEAST} sets of one kind by one setter, off 2 and 3 passes, with the contact point and the setter’s number tagged.`)));
    }

    const lanes = VB.LANES.map((l) => ({ ...l, rows: rows.filter((r) => r.lane === l.id) }));
    const laned = lanes.reduce((n, l) => n + l.rows.length, 0) || 1;
    const top = Math.max(...lanes.map((l) => l.rows.length)) || 1;
    const strip = laneStrip('Share of sets by lane', lanes.map((l) => {
      const q = S.summary(l.rows);
      return { ...l, t: (l.rows.length / top) * 0.9, big: S.pct(l.rows.length / laned), sub: `${l.rows.length} sets, ${S.pct(q.killPct)} kill${q.ta < cfg.minN ? ' (small sample)' : ''}`, say: `${l.label}, ${l.rows.length} sets`, run: () => play(l.rows, 'sets ' + l.label.toLowerCase()) };
    }));

    const keyOf = { num: (r) => r.num || null, type: (r) => r.type || null, lane: (r) => r.lane || null }[by];
    const nameOf = { num: VB.app.who, type: VB.setName, lane: (x) => VB.label(VB.LANES, x) }[by];
    let cols = S.mix(rows, keyOf);
    if (by === 'lane') cols = VB.LANES.map((l) => cols.find((c) => c.id === l.id)).filter(Boolean);
    const extra = cols.length > 9 ? cols.splice(8) : [];

    const teamPos = (n) => { const p = team.roster.find((q) => q.num === n); return p && p.pos; };
    const hue = { num: (id) => ({ OH: 'left', MB: 'middle', OPP: 'right', DS: 'back' }[teamPos(id)]) || 'none', type: (id) => VB.views.laneOf(rows.filter((r) => r.type === id)) || 'none', lane: (id) => id }[by];
    const head = h('tr', {}, h('th'), h('th', { scope: 'col' }, 'Sets'), cols.map((c) => h('th', { scope: 'col', class: 'col-name', style: { '--lane': VB.laneColor(hue(c.id)) } }, VB.views.named(nameOf(c.id)), by === 'num' ? VB.views.pos(teamPos(c.id)) : null)), extra.length ? h('th', { scope: 'col', class: 'col-name' }, 'Others') : null);
    const cell = (label, name, hit, n, lane = 'none') => {
      const share = n ? hit.length / n : 0;
      const bg = court.heat(lane, share / 0.7);
      const td = h('td', { class: 'heat' }, h('span', { style: hit.length ? { background: bg, color: court.inkOn(bg) } : null }, hit.length ? (n >= cfg.minN ? S.pct(share) : String(hit.length)) : '·'));
      if (!hit.length) return td;
      const q = S.summary(hit);
      ui.tip(td, () => [h('strong', {}, `${name}: ${hit.length} of ${n} (${S.pct(share)})`), h('div', {}, label), h('div', {}, `${q.k} kills, ${S.eff(q.eff)} efficiency`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      return ui.clickable(td, `${label}, ${name}, ${hit.length} of ${n}. Watch.`, () => play(hit, `${label.toLowerCase()}, ${name}`));
    };
    const bodies = VB.views.setterRows(rows).map(([name, lines]) => h('tbody', {}, name ? h('tr', { class: 'rowhead' }, h('th', { colspan: cols.length + 3, scope: 'rowgroup' }, name)) : null,
      lines.filter(([, rs]) => rs.length).map(([label, rs]) => {
        const known = rs.filter((r) => keyOf(r) != null);
        return h('tr', { class: known.length < cfg.minN ? 'small-n' : '' }, ui.clickable(h('th', { scope: 'row' }, label), `${label}. Watch ${rs.length}.`, () => play(rs, label.toLowerCase())), h('td', {}, String(known.length)),
          cols.map((c) => cell(label, nameOf(c.id), known.filter((r) => keyOf(r) === c.id), known.length, hue(c.id))),
          extra.length ? cell(label, 'Others', known.filter((r) => extra.some((x) => x.id === keyOf(r))), known.length) : null);
      })));

    const toned = (text, rs, f) => { const t = rs.length < cfg.minN ? '' : f(rs, rows); return h('td', { class: t ? 'tone ' + t : '' }, h('span', {}, text)); };
    // Setters side by side: same lanes, one row each.
    const compare = !only && main.length > 1 ? h('section', {}, h('h2', {}, 'Setter by setter'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'plain matrix' },
        h('thead', {}, h('tr', {}, h('th'), h('th', { scope: 'col' }, 'Sets'), VB.LANES.map((l) => h('th', { scope: 'col', class: 'col-name', style: { '--lane': l.color } }, l.label)), ['Off first ball', 'Kill %', 'Eff'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, [...main.map((m) => [VB.app.who(m.id), m.rows]), others.length ? ['Anyone else', others] : null].filter(Boolean).map(([label, rs]) => {
          const known = rs.filter((r) => r.lane);
          const q = S.summary(rs);
          return h('tr', { class: rs.length < cfg.minN ? 'small-n' : '' }, ui.clickable(h('th', { scope: 'row' }, VB.views.named(label)), `${label}. Watch ${rs.length}.`, () => play(rs, `set by ${label}`)), h('td', {}, String(rs.length)),
            VB.LANES.map((l) => cell(`Set by ${label}`, l.label, known.filter((r) => r.lane === l.id), known.length, l.id)),
            h('td', {}, S.pct(rs.length ? rs.filter((r) => r.phase === 'first').length / rs.length : null)),
            toned(S.pct(q.killPct), rs, VB.views.hitTone.kill), toned(S.eff(q.eff), rs, VB.views.hitTone.eff));
        })))),
      h('p', { class: 'muted small' }, 'Kill % and efficiency are the hitters\' on that setter\'s sets.')) : '';

    const back = S.goBack(rows);
    const share = new Map(S.mix(rows, (r) => r.num || null).map((m) => [m.id, m.share]));
    const repeat = [['kill', 'After a kill'], ['miss', 'After an error or block'], ['dug', 'After being dug']].filter(([k]) => back[k].length).map(([k, label]) => {
      const list = back[k];
      const same = list.filter((x) => x.same);
      const usual = list.reduce((n, x) => n + (share.get(x.prev.num) || 0), 0) / list.length;
      const el = h('div', { class: 'tell' }, h('b', {}, label), h('span', {}, ' same attacker next '), h('span', { class: 'tell-n' }, `${same.length} of ${list.length}`),
        h('small', {}, `${S.pct(same.length / list.length)}, their usual share ${S.pct(usual)}`, list.length < cfg.minN ? h('em', { class: 'flag' }, 'small sample') : null));
      return same.length ? ui.clickable(el, `${label}, same attacker next ${same.length} of ${list.length}. Watch.`, () => play(same.map((x) => x.cur), `${label.toLowerCase()}, back to the same attacker`)) : el;
    });
    const tells = S.setterTells(rows, VB.app.who).filter((t) => t.z >= 1.3);
    const seen = new Set();
    const top6 = tells.filter((t) => !seen.has(t.condId) && seen.add(t.condId)).slice(0, 6);

    root.append(
      h('p', { class: 'lede' }, `Where ${subject}'s ${rows.length} sets went.${dumps ? ` ${ui.count(dumps, 'setter attack')} ${dumps > 1 ? 'are' : 'is'} left out.` : ''} Click anything to watch it.`),
      h('div', { class: 'maps lanes-row' }, h('section', {}, h('h2', {}, 'By lane'), strip), h('section', {}, h('h2', {}, 'Goes back to the same attacker?'), h('div', { class: 'tells one' }, repeat.length ? repeat : h('p', { class: 'muted' }, 'Needs a few attacks in a row from one set.')))),
      compare,
      top6.length ? h('section', {}, h('h2', {}, 'Strongest tells'), VB.views.tellList(top6, cfg.minN, (t) => play(t.rows, `${t.cond}, ${t.outcome}`))) : '',
      h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Who gets it, and when'), ui.segmented([{ value: 'num', label: 'Attacker' }, { value: 'type', label: 'Set type' }, { value: 'lane', label: 'Lane' }], by, (v) => { by = v; VB.app.render(); }, 'Columns')),
        h('div', { class: 'tablewrap' }, h('table', { class: 'plain matrix' }, h('thead', {}, head), bodies)),
        VB.views.laneKey(), h('p', { class: 'muted small' }, `Share of sets in each row. The color is where the player or set usually hits, and darker is more. Rows with fewer than ${cfg.minN} sets are faded and show counts.`)));
  };
})();
