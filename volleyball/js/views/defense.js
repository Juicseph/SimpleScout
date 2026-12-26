/* Block and dig, in two tabs: who gets hands on the ball at the net, and what the floor does with the rest. */
(function () {
  const VB = window.VB;
  const { h, ui, store, court } = VB;
  const S = VB.stats;
  const T = VB.touches;
  let by = 'type';
  const TABS = [['block', '#/defense', 'Block'], ['dig', '#/defense/dig', 'Dig']];

  // Worst to best for the defense: orange lost the point, gray is still in play, blue won it.
  const FATES = [
    { id: 'clean', label: 'Kill, never touched', color: '#c4350d' },
    { id: 'late', label: 'Kill, touched first', color: '#e8895f' },
    { id: 'kept', label: 'Kept in play', color: '#b3aba4' },
    { id: 'error', label: 'Hitting error', color: '#5e9bd4' },
    { id: 'stuffed', label: 'Stuffed', color: '#1f5f9e' },
  ];
  const ratio = (rs, f) => (rs.length ? rs.filter(f).length / rs.length : null);

  VB.views.defense = function defense(root, [tab]) {
    const cfg = store.settings();
    const team = VB.app.team();
    const got = VB.app.touches(true);
    const digging = tab === 'dig';
    root.append(VB.app.scopeHead('Block and dig'), ui.tabs('Block or dig', TABS, digging ? 'dig' : 'block'));
    if (!got.all.length) return root.append(VB.app.noTouches('blocks or digs'));
    const mine = got.all.filter((r) => r.teamId === team.id);
    const [covers, digs] = [true, false].map((c) => T.digs(mine).filter((r) => r.cover === c));
    const blocks = T.blocks(mine);
    const types = store.settings().setTypes;
    const theirs = got.matches.flatMap((m) => S.enrichAll(store.attacksOf(m.id), m, types)).filter((r) => r.teamId !== team.id);
    const faced = T.defended(theirs, store.ralliesOf);
    if (!faced.length) return root.append(h('p', { class: 'blank-line' }, 'No attacks against this team in this film.'));
    const play = (rs, t) => VB.watch(rs, `${team.name}: ${t}`);
    const pick = (f) => faced.filter((r) => r.fate === f);
    const [clean, stuffed] = [pick('clean'), pick('stuffed')];
    const up = digs.filter((r) => r.up);
    const touched = faced.filter((r) => r.touched);
    const past = faced.filter((r) => r.fate !== 'stuffed' && r.fate !== 'error');
    const kept = pick('kept');
    // What the other side did with this team's attacks, to compare with.
    const other = T.defended(got.matches.flatMap((m) => S.enrichAll(store.attacksOf(m.id), m, types)).filter((r) => r.teamId === team.id), store.ralliesOf);
    const vs = (f, low, a = faced, b = other) => VB.tone.versus(a.filter(f).length, a.length, b.filter(f).length, b.length, low);
    const notStopped = (r) => r.fate !== 'stuffed' && r.fate !== 'error';
    const rateCell = (rs, all, f, low) => ({ text: S.pct(ratio(rs, f)), tone: VB.tone.rate(rs.filter(f).length, rs.length, ratio(all, f), low) });

    root.append(h('p', { class: 'lede' }, `What ${team.name}’s ${digging ? 'diggers' : 'block'} did with ${faced.length} attacks.${VB.views.leftOut(got.without)} Click anything to watch it.`));
    if (!digging) return void blocking();

    root.append(VB.views.numbers([
      ['Digs', String(up.length), `${digs.length - up.length} more touched, not kept up`, up, null],
      ['Kept in play', S.pct(kept.length / (past.length || 1)), `${kept.length} of ${past.length} on target, not stuffed`, kept, past.length, vs((r) => r.fate === 'kept', false, past, other.filter(notStopped))],
      ['Never touched', String(clean.length), `${S.pct(clean.length / faced.length)} of attacks`, clean, faced.length, vs((r) => r.fate === 'clean', true)],
    ], play, cfg.minN, 'n3'), VB.views.toneKey('the teams they faced, or in the tables, their own average'));

    const placed = digs.filter((r) => r.zone);
    const top = Math.max(...S.mix(placed, (r) => r.zone).map((m) => m.share), 0.2);
    root.append(h('div', { class: 'maps' },
      h('section', {}, h('h2', {}, 'Where they dig'), court.zones(placed, { own: true, label: 'Digs by zone', edge: 'Off the court', onplay: (rs, t) => play(rs, `digs, ${t}`),
        cell: (rs) => ({ big: String(rs.length), sub: `${S.pct(ratio(rs, (r) => r.up))} kept up`, t: rs.length / placed.length / top, tip: [`${rs.filter((r) => r.up).length} kept up, ${rs.filter((r) => !r.up).length} not`, `${rs.filter((r) => r.good).length} the setter could use`] }) }),
        h('p', { class: 'muted small' }, 'Their own court, net at the top. Every ball a defender got a hand on.')),
      h('section', {}, h('h2', {}, 'Where untouched kills land'), court.spots(clean, { own: true, label: 'Kills nobody touched', point: (r) => (r.floor ? T.flip(r.floor) : null), mark: () => 'lost', onplay: play }),
        h('p', { class: 'muted small' }, `${clean.filter((r) => r.floor).length} kills that hit the floor with no block touch and no dig. Gaps between defenders show up as clusters.`))));

    const digLine = (rs) => [String(rs.length), String(rs.filter((r) => r.up).length), rateCell(rs, digs, (r) => r.up), rateCell(rs, digs, (r) => r.good)];
    const coverCell = (num) => { const rs = covers.filter((r) => r.num === num); return rs.length ? { text: `${rs.filter((r) => r.up).length} of ${rs.length}`, rows: rs, say: 'covers' } : '·'; };
    root.append(h('section', {}, h('h2', {}, 'Diggers'), VB.views.sheet('Player', ['Chances', 'Digs', 'Kept up', 'Setter could use', 'Covers'], S.mix(digs, (r) => r.num).map((m) => ({ label: VB.app.who(m.id), n: m.n, rows: m.rows, cells: [...digLine(m.rows), coverCell(m.id)] })), (rs, t) => play(rs, `digs, ${t}`), cfg.minN)));

    function blocking() {
      const theirBlocks = T.blocks(got.all.filter((r) => r.teamId !== team.id));
      const [saved, beaten] = ['kept', 'beaten'].map((f) => blocks.filter((r) => r.fate === f));
      const off = (f, low) => VB.tone.versus(blocks.filter((r) => r.fate === f).length, blocks.length, theirBlocks.filter((r) => r.fate === f).length, theirBlocks.length, low);
      root.append(VB.views.numbers([
        ['Stuff blocks', String(stuffed.length), `${S.pct(stuffed.length / faced.length)} of attacks`, stuffed, faced.length, vs((r) => r.fate === 'stuffed')],
        ['Block touches', S.pct(touched.length / faced.length), `${touched.length} of ${faced.length} attacks`, touched, faced.length, vs((r) => r.touched)],
        ['Touched and kept up', String(saved.length), `${S.pct(saved.length / (blocks.length || 1))} of block touches`, saved, blocks.length, off('kept')],
        ['Beaten off the block', String(beaten.length), `${S.pct(beaten.length / (blocks.length || 1))} of block touches`, beaten, blocks.length, off('beaten', true)],
      ], play, cfg.minN, 'n4'), VB.views.toneKey('the teams they faced'));
      const fateOf = (rs, f) => String(rs.filter((r) => r.fate === f).length);
      const faults = blocks.some((r) => r.fate === 'fault');
      const blockLine = (rs) => [String(rs.length), ...['stuff', 'kept', 'covered', 'beaten', ...(faults ? ['fault'] : [])].map((f) => fateOf(rs, f))];
      root.append(h('section', {}, h('h2', {}, 'Blockers'), VB.views.sheet('Player', ['Touches', 'Stuffs', 'Kept up', 'Covered', 'Beaten', ...(faults ? ['Net faults'] : [])], S.mix(blocks, (r) => r.num).map((m) => ({ label: VB.app.who(m.id), n: m.n, rows: m.rows, cells: blockLine(m.rows) })), (rs, t) => play(rs, `blocks, ${t}`), cfg.minN),
        h('p', { class: 'muted small' }, 'Kept up: their own side played the ball on. Covered: the hitters got it back. Beaten: the hitters scored off the block.')));
      const again = () => VB.app.render();
      for (const part of [VB.views.blockTouches({ blocks, team, play, again, minN: cfg.minN }), VB.views.blockTiming({ faced, team, play, again, minN: cfg.minN }), VB.views.blockShadow({ faced, team, play, again })]) if (part) root.append(part);
    }

    const groups = {
      type: () => S.mix(faced, (r) => r.type || null).map((m) => [VB.setName(m.id), m.rows]),
      num: () => S.mix(faced, (r) => r.num || null).map((m) => [`#${m.id}`, m.rows]),
      lane: () => VB.LANES.map((l) => [l.label, faced.filter((r) => r.lane === l.id)]),
      block: () => VB.wall.KINDS.map((k) => [k.label, faced.filter((r) => r.blockers === k.n)]),
      pass: () => VB.PASSES.map((p) => [`${p.label} pass`, faced.filter((r) => r.pass === p.id)]),
      shot: () => S.mix(faced, (r) => r.shot || null).map((m) => [VB.label(VB.SHOTS, m.id), m.rows]),
    };
    const lines = groups[by]().filter(([, rs]) => rs.length).map(([label, rs]) => ({
      label, n: rs.length, rows: rs, other: true, dot: by === 'type' || by === 'lane' ? VB.laneColor(VB.views.laneOf(rs)) : null,
      cells: [String(rs.length), bar(rs, label), rateCell(rs, faced, (r) => r.fate === 'clean', true), rateCell(rs, faced, (r) => r.touched), rateCell(rs, faced, (r) => r.result === 'kill', true)],
    }));
    function bar(rs, label) {
      return h('div', { class: 'mix' }, FATES.map((f) => {
        const hit = rs.filter((r) => r.fate === f.id);
        if (!hit.length) return null;
        const seg = h('i', { style: { flex: `${hit.length} 0 0`, background: f.color } });
        ui.tip(seg, () => [h('strong', {}, `${f.label} ${S.pct(hit.length / rs.length)}`), h('div', {}, `${hit.length} of ${rs.length}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
        return ui.clickable(seg, `${label}, ${f.label}, ${hit.length} of ${rs.length}. Watch.`, () => play(hit, `${label}, ${f.label.toLowerCase()}`));
      }));
    }
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'What gets through'), VB.replay.testButton(faced, `Everyone against ${team.name}`),
      ui.segmented([{ value: 'type', label: 'Set type' }, { value: 'num', label: 'Hitter' }, { value: 'lane', label: 'Lane' }, { value: 'block', label: 'Blockers up' }, { value: 'pass', label: 'Their pass' }, { value: 'shot', label: 'Shot' }], by, (v) => { by = v; VB.app.render(); }, 'Group by')),
      h('div', { class: 'legend' }, FATES.map((f) => h('span', {}, h('i', { class: 'sw', style: { background: f.color } }), f.label))),
      VB.views.sheet('Attack', ['Att', 'What happened', 'Never touched', 'Block touch', 'Kill %'], lines, play, cfg.minN, 'fates'),
      h('p', { class: 'muted small' }, `Faded rows have fewer than ${cfg.minN} attacks.${by === 'block' ? ' Blockers up is the count in the file.' : ''}`)));
  };
})();
