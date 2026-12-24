/* Hitters against the block: a section for one hitter, and a table for the whole team. */
(function () {
  const VB = window.VB;
  const { h, ui, store, court } = VB;
  const S = VB.stats;
  const W = VB.wall;

  const kill = (r) => r.result === 'kill';
  // Adds the kind of block to each swing, for matches that have it.
  VB.views.withBlock = (rows) => {
    const by = new Map();
    for (const m of VB.app.scopeMatches()) for (const [id, k] of W.kinds(store.ralliesOf(m.id), store.attacksOf(m.id))) by.set(id, k);
    return rows.map((r) => (by.has(r.id) ? { ...r, wall: by.get(r.id) } : r)).filter((r) => r.wall);
  };
  const split = (rows) => [rows.filter((r) => !W.many(r.wall)), rows.filter((r) => W.many(r.wall))];
  const FEW = 'One blocker or none';
  const MANY = 'Two or more';

  VB.views.againstBlock = function againstBlock({ rows, title, play, minN }) {
    const seen = VB.views.withBlock(rows);
    if (!seen.length) return null;
    const tone = VB.views.hitTone;
    const [few, more] = split(seen);
    const shots = (rs) => rs.filter((r) => r.shotGroup);
    const aimed = (rs) => rs.filter((r) => r.shotGroup === 'line' || r.shotGroup === 'cross');
    const part = (rs, f, say, from = shots) => { const of = from(rs); const hit = of.filter(f); return of.length ? { text: hit.length ? `${S.pct(hit.length / of.length)} (${hit.length})` : '·', rows: hit, say } : '–'; };
    const line = (label, rs) => {
      const q = S.summary(rs);
      const rest = seen.filter((r) => !rs.includes(r));
      return { label, n: rs.length, rows: rs, cells: [String(rs.length), { text: S.pct(q.killPct), rows: rs.filter(kill), say: 'kills', tone: tone.kill(rs, rest) }, { text: S.eff(q.eff), tone: tone.eff(rs, rest) },
        { text: String(q.b), rows: rs.filter((r) => r.result === 'blocked'), say: 'blocked' }, part(rs, (r) => r.shotGroup === 'line', 'line', aimed), part(rs, (r) => r.shotGroup === 'cross', 'cross', aimed), part(rs, (r) => r.shotGroup === 'off', 'tips and rolls'), part(rs, (r) => r.shot === 'tool', 'off the block')] };
    };
    const changes = W.changes(few, more).slice(0, 4);
    return h('section', {}, h('div', { class: 'sec-head' }, h('h3', {}, 'Against the block')),
      h('p', { class: 'muted small' }, `Blockers up, as counted in the stats file.${seen.length < rows.length ? ` ${ui.count(rows.length - seen.length, 'swing')} without a count ${rows.length - seen.length > 1 ? 'are' : 'is'} left out.` : ''} Line and cross are out of hard swings with a known direction. Color compares with ${title}'s other swings.`),
      VB.views.sheet('Block', ['Swings', 'Kill %', 'Eff', 'Blocked', 'Line', 'Cross', 'Off-speed', 'Off the block'], W.KINDS.map((k) => [k.label, seen.filter((r) => r.wall === k.id)]).filter(([, rs]) => rs.length).map(([l, rs]) => line(l, rs)), play, minN),
      few.length && more.length ? [
        changes.length ? h('div', { class: 'tells block-tells' }, changes.map((c) => ui.clickable(h('div', { class: 'tell' }, h('b', {}, `Against two or more, they ${c.say} ${c.now > c.was ? 'more' : 'less'}`), h('span', { class: 'tell-n' }, ` ${c.rows.length} of ${c.n}`),
          h('small', {}, `${S.pct(c.now)}, with one or none ${S.pct(c.was)}`, Math.abs(c.z) < 1.6 ? h('em', { class: 'flag' }, 'could be luck') : null)), `Against two or more they ${c.say} on ${S.pct(c.now)}, with one or none ${S.pct(c.was)}. Watch.`, () => c.rows.length && play(c.rows, `${c.say} against two or more`))))
          : h('p', { class: 'muted' }, 'Nothing they do changes clearly when a second blocker arrives.'),
        h('div', { class: 'maps' }, [[FEW, few], [MANY, more]].map(([label, rs]) => h('figure', { class: 'heatfig' }, h('figcaption', {}, h('b', {}, label), h('span', {}, ` ${ui.count(rs.length, 'swing')}`), rs.length < minN ? h('em', { class: 'flag' }, 'small sample') : null),
          court.heatmap(rs, { px: 360, label: `${label}: where ${rs.length} swings landed`, onplay: play })))), court.heatLegend(),
      ] : null);
  };

  VB.views.blockTable = function blockTable(rows, minN) {
    const seen = VB.views.withBlock(rows);
    if (!seen.length) return null;
    const team = VB.app.team();
    const lines = S.mix(seen, (r) => r.num).map(({ id, rows: rs }) => {
      const [few, more] = split(rs);
      const gap = rs.filter((r) => r.wall === 'gap');
      const c = (x, base, say) => (x.length ? { text: `${S.pct(x.filter(kill).length / x.length)} (${x.length})`, rows: x, say, tone: x.length < minN ? '' : VB.views.hitTone.kill(x, base.filter((r) => r.num !== id)) } : '·');
      const [fa, ma] = split(seen);
      return { label: VB.app.who(id), n: rs.length, rows: rs, cells: [String(rs.length), S.pct(more.length / rs.length), c(few, fa, 'one blocker or none'), c(more, ma, 'two or more'), c(gap, seen.filter((r) => r.wall === 'gap'), 'two with a gap')] };
    });
    return h('section', {}, h('h3', {}, 'Against the block'), VB.views.sheet('Hitter', ['Swings', 'Saw two or more', 'Kill %, one or none', 'Kill %, two or more', 'Two with a gap'], lines, (rs, t) => VB.watch(rs, `${team.name}: ${t}`), minN),
      VB.views.toneKey('teammates against the same block'), h('p', { class: 'muted small' }, 'Blockers up, as counted in the stats file. Two with a gap is part of two or more.'));
  };
})();
