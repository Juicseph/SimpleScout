/* Tendencies: the same attacks cut by rotation, pass, set type, score and shot. And the strongest tells, of hitters and of the setter. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const S = VB.stats;
  let who = '';
  let ofTeam = null;
  let tellsOf = 'hitters';

  // A link from a hitter's page or the Setter page asks for their tells: a number, or 'setter'.
  VB.views.askTells = function askTells(x) {
    ofTeam = (VB.app.team() || {}).id;
    who = x === 'setter' ? '' : x;
    tellsOf = x === 'setter' ? 'setter' : 'hitters';
  };

  VB.views.tendencies = function tendencies(root, [tab]) {
    const cfg = store.settings();
    const team = VB.app.team();
    const all = VB.app.rows();
    const nums = [...S.groupBy(all, (r) => r.num)].sort((a, b) => b[1].length - a[1].length).map(([n]) => n);
    if (!nums.includes(who) || ofTeam !== team.id) who = ''; // the same number on another team is somebody else
    ofTeam = team && team.id;
    root.append(VB.app.scopeHead('Tendencies', nums.length ? ui.select([{ value: '', label: 'Every attacker' }, ...nums.map((n) => ({ value: n, label: VB.app.who(n) }))], who, (v) => { who = v; VB.app.render(); }, { 'aria-label': 'Attacker' }) : null), VB.views.tendencyTabs(tab === 'next' ? 'next' : 'cuts'));
    if (!all.length) return root.append(VB.app.noData());

    const rows = who ? all.filter((r) => r.num === who) : all;
    const title = who ? VB.app.who(who) : team.name;
    const play = (rs, t) => VB.watch(rs, `${title}: ${t}`);
    function bar(rs, label) {
      const known = rs.filter((r) => r.shotGroup);
      return h('div', { class: 'mix' }, VB.SHOT_GROUPS.map((g) => {
        const hit = known.filter((r) => r.shotGroup === g.id);
        if (!hit.length) return null;
        const seg = h('i', { style: { flex: `${hit.length} 0 0`, background: g.color } });
        ui.tip(seg, () => [h('strong', {}, `${g.label} ${S.pct(hit.length / known.length)}`), h('div', {}, `${hit.length} of ${known.length}, ${hit.filter((r) => r.result === 'kill').length} kills`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
        return ui.clickable(seg, `${g.label}, ${hit.length} of ${known.length}. Watch.`, () => play(hit, `${label}, ${g.label.toLowerCase()}`));
      }));
    }
    if (tab === 'next') return void root.append(VB.views.whatNext(all, { who, title, play, minN: cfg.minN, bar }));

    root.append(h('p', { class: 'lede' }, `${title}, ${rows.length} attacks. Click any number, bar or row to watch those clips.`), VB.views.kpis(rows, title, cfg.minN, who ? all.filter((r) => r.num !== who) : VB.app.against(), true), VB.views.toneKey(who ? 'the rest of the team' : 'the teams they faced in this film'));
    // Hitters, or one of them, or the setter. Only here and on the scouting report.
    const sets = all.filter((r) => r.type !== 'Dump');
    const { main } = S.setters(sets, cfg.minN);
    const setting = !who && tellsOf === 'setter';
    const [only, picker] = setting ? VB.views.setterPick(main) : [];
    const first = new Set();
    const tells = who ? S.attackerTells(all, who, title).filter((t) => t.z >= 1).slice(0, 6)
      : setting ? S.setterTells(only ? sets.filter((r) => r.setNo === only) : sets, VB.app.who).filter((t) => t.z >= 1.3 && !first.has(t.condId) && first.add(t.condId)).slice(0, 6)
        : S.teamTells(all, VB.app.who, { setter: false, least: cfg.minN });
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Strongest tells'), picker,
      who ? null : ui.segmented([{ value: 'hitters', label: 'Hitters' }, { value: 'setter', label: 'Setter' }], tellsOf, (v) => { tellsOf = v; VB.app.render(); }, 'Whose tells')),
    tells.length ? [VB.views.tellList(tells, cfg.minN, (t) => VB.watch(t.rows, `${setting && only ? VB.app.who(only) : t.who}: ${t.cond}, ${t.outcome}`), true),
      h('p', { class: 'muted small' }, `The most lopsided splits in your tags, against the rest of the same film.${setting ? ' Who got the ball, and where.' : ''} A lead to check on video, not proof.`)]
      : h('p', { class: 'blank-line' }, 'Nothing lopsided in this film.')));

    const total = rows.length || 1;
    const toned = (text, rs, f) => { const t = rs.length < cfg.minN ? '' : f(rs, rows); return h('td', { class: t ? 'tone ' + t : '' }, h('span', {}, text)); };
    const shareBar = (rs) => h('div', { class: 'sharebar' }, h('i', { style: { width: (rs.length / total) * 100 + '%' } }), h('span', {}, S.pct(rs.length / total)));
    function table(name, lines, share) {
      const used = lines.filter((l) => l.rows.length);
      if (!used.length) return null;
      return h('section', { class: 'cut' }, h('h2', {}, name), h('div', { class: 'tablewrap' }, h('table', { class: 'plain' },
        h('thead', {}, h('tr', {}, h('th'), h('th', { scope: 'col' }, 'Att'), h('th', { scope: 'col', class: 'mixcol' }, share ? 'Share' : 'Shot'), h('th', { scope: 'col' }, 'Kill %'), h('th', { scope: 'col' }, 'Eff'))),
        h('tbody', {}, used.map((l) => {
          const q = S.summary(l.rows);
          const tr = h('tr', { class: q.ta < cfg.minN ? 'small-n' : '' }, h('th', { scope: 'row' }, VB.views.named(l.label), l.hint ? h('small', {}, l.hint) : null), h('td', {}, String(q.n)), h('td', { class: 'mixcol' }, share ? shareBar(l.rows) : bar(l.rows, l.label)), toned(S.pct(q.killPct), l.rows, VB.views.hitTone.kill), toned(S.eff(q.eff), l.rows, VB.views.hitTone.eff));
          ui.tip(tr.firstChild, () => [h('strong', {}, l.label), h('div', {}, `${q.k} kills, ${q.e} errors, ${q.b} blocked, ${q.d} dug`), q.ta < cfg.minN ? h('div', { class: 'tip-dim' }, `Small sample: under ${cfg.minN}`) : null]);
          return ui.clickable(tr, `${l.label}, ${q.n} attacks. Watch.`, () => play(l.rows, l.label.toLowerCase()));
        })))));
    }
    // Setter front or back in each rotation, as tagged. Left off when it varies, as in a 6-2.
    const rowIn = (n) => {
      const known = rows.filter((r) => r.rot === n && r.setter);
      const front = known.filter((r) => r.setter === 'F').length;
      const share = known.length ? front / known.length : 0.5;
      return share >= 0.8 ? 'setter front' : share <= 0.2 ? 'setter back' : null;
    };
    // With two setters the setter is always back row, so the row says nothing about the rotation.
    const fiveOne = [1, 6, 5, 4, 3, 2].some((n) => rowIn(n) === 'setter front');
    const lines = (list, key) => list.map((x) => ({ label: x.label, hint: x.hint, rows: rows.filter((r) => key(r) === x.id) }));
    const ranked = (key, name) => S.mix(rows, key).map((m) => ({ label: name(m.id), rows: m.rows }));

    root.append(
      h('div', { class: 'legend' }, VB.SHOT_GROUPS.filter((g) => g.id !== 'hard' || rows.some((r) => r.shotGroup === 'hard')).map((g) => h('span', {}, h('i', { class: 'sw', style: { background: g.color } }), g.label)), h('span', { class: 'muted' }, `Faded rows have fewer than ${cfg.minN} attacks`)),
      h('div', { class: 'cuts' },
        table('Rotation', lines([1, 6, 5, 4, 3, 2].map((n) => ({ id: n, label: 'Rotation ' + n, hint: fiveOne ? rowIn(n) : null })), (r) => r.rot)),
        table('First ball or transition', lines(VB.PHASES.map((p) => ({ id: p.id, label: p.label, hint: p.id === 'first' ? 'off serve receive' : 'everything after' })), (r) => r.phase)),
        table('Pass quality', lines(VB.PASSES.map((p) => ({ id: p.id, label: p.label + ' pass' })), (r) => r.pass)),
        table('Set type', ranked((r) => r.type || null, VB.setName)),
        who ? null : table('Attacker', ranked((r) => r.num || null, VB.app.who)),
        table('Score', [
          ...lines(S.STAGES, (r) => r.stage),
          { label: 'Late and within 2', rows: rows.filter((r) => r.stage === 'late' && Math.abs(r.margin) <= 2) },
          { label: 'Ahead by 3+', rows: rows.filter((r) => r.margin >= 3) },
          { label: 'Within 2', rows: rows.filter((r) => Math.abs(r.margin) <= 2) },
          { label: 'Behind by 3+', rows: rows.filter((r) => r.margin <= -3) },
        ]),
        table('Setter in the rotation', lines([{ id: 'F', label: 'Setter front row' }, { id: 'B', label: 'Setter back row' }], (r) => r.setter)),
        table('Set of the match', lines([1, 2, 3, 4, 5].map((n) => ({ id: n, label: 'Set ' + n })), (r) => r.set)),
        table('Shot', ranked((r) => r.shot || null, (id) => VB.label(VB.SHOTS, id)), true)));
  };
})();
