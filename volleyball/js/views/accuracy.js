/* Setter accuracy: how close together each setter's balls are on each set, and what hitters do with the good and the poor ones. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const S = VB.stats;
  let open = '';

  // The file puts each ball on a grid of spots, so a miss smaller than one spot is only known to be that small.
  const inches = (m, spot) => (m == null ? '–' : Math.round(m * 39.37) < spot ? `under ${spot} in` : `${Math.round(m * 39.37)} in`);
  const setName = (g, all) => `${VB.setName(g.type)}${g.code && all.filter((x) => x.type === g.type && x.setter === g.setter).length > 1 ? ` (${g.code})` : ''}`;

  /* rows: sets of one team. Each setter is measured against their own usual ball. */
  VB.views.setAccuracy = function setAccuracy(rows, play, minN) {
    const times = new Map();
    const [codes, hands] = [new Map(), new Map()];
    for (const m of VB.app.scopeMatches()) {
      const pack = store.ralliesOf(m.id);
      const list = store.attacksOf(m.id);
      for (const [id, t] of VB.touches.setTimes(pack, list)) times.set(id, t);
      if (pack) for (const a of list) {
        if (!a.rally) continue;
        const [set, hit] = [-1, 0].map((k) => pack.rallies[a.rally[0]].hits[a.rally[1] + k]);
        codes.set(a.id, hit.code || null);
        if (set && set.skill === 'E' && set.team === hit.team && set.at) hands.set(a.id, set.at);
      }
    }
    const good = rows.filter((r) => r.pass >= 2 && r.setNo && r.setNo !== r.num);
    const groups = [...S.groupBy(good, (r) => r.setNo)].flatMap(([setter, rs]) => VB.placement.groups(rs, times, (r) => codes.get(r.id) || null, VB.placement.LEAST, (r) => hands.get(r.id)).map((g) => ({ ...g, setter, key: `${setter}|${g.id}` })));
    if (!groups.length) return null;
    groups.sort((a, b) => b.balls.length - a.balls.length);
    const setters = new Set(groups.map((g) => g.setter));
    const name = (g) => `${setters.size > 1 ? `#${g.setter} ` : ''}${setName(g, groups)}`;
    const now = groups.find((g) => g.key === open) || groups[0];
    const kills = (rs) => S.summary(rs);
    const near = groups.flatMap((g) => g.near);
    const balls = groups.flatMap((g) => g.balls);
    const cell = (rs, other, say) => { const q = kills(rs); return rs.length ? { text: `${S.pct(q.killPct)} (${q.k} of ${q.ta})`, rows: rs, say, tone: rs.length < 5 || other.length < 5 ? '' : VB.views.hitTone.kill(rs, other) } : '·'; };
    const faults = VB.placement.faults(now.balls);
    const box = h('section', { class: 'accuracy' }, h('h2', {}, 'How accurate are the sets?'),
      h('p', { class: 'muted small' }, 'Sets off 2 and 3 passes only. On target means within a foot and a half of where this setter usually puts that set, and within 0.15 seconds of its usual time in the air. Quicks in the middle are measured from the setter\'s hands, because the hitter follows the setter. Setters are compared with themselves, so a steady one scores well even if the spot is not where you would want it.'),
      VB.views.sheet(setters.size > 1 ? 'Setter and set' : 'Set', ['Sets', 'On target', 'Usual miss along the net', 'Off the net', 'Usual miss in time', 'Kill %, on target', 'Kill %, off target'], groups.map((g) => ({
        label: setters.size > 1 ? VB.app.who(g.setter) : setName(g, groups), hint: setters.size > 1 ? setName(g, groups) : null, n: g.balls.length, rows: g.balls,
        cells: [String(g.balls.length), { text: S.pct(g.near.length / g.balls.length), rows: g.near, say: 'on target', tone: VB.tone.rate(g.near.length, g.balls.length, near.length / balls.length) },
          inches(g.typical.x, 4), inches(g.typical.y, 9), g.typical.sec == null ? '–' : `${g.typical.sec.toFixed(2)} s`, cell(g.near, g.off, 'on target'), cell(g.off, g.near, 'off target')],
      })), play, minN), VB.views.toneKey('the average here, or for kill %, the other kind of ball'),
      h('div', { class: 'sec-head acc-head' }, h('h3', {}, 'Ball by ball'), ui.select(groups.map((g) => ({ value: g.key, label: name(g) })), now.key, (v) => { open = v; VB.app.render(); }, { 'aria-label': 'Set to show' })),
      h('div', { class: 'maps' },
        h('div', {}, picture(now, play), h('div', { class: 'legend' }, h('span', {}, h('i', { class: 'sw acc-near' }), 'On target'), h('span', {}, h('i', { class: 'sw acc-off' }), 'Off target')), h('p', { class: 'muted small' }, 'Where the hitter met the ball, from above. The box is the target. Bigger circles are more balls on one spot, because the file only has a grid of spots about 4 by 9 inches.')),
        h('div', {}, faults.length ? VB.views.sheet('How they miss', ['Sets', 'Kill %'], faults.map((f) => ({ label: f.label, n: f.rows.length, rows: f.rows, cells: [String(f.rows.length), S.pct(kills(f.rows).killPct)] })), play, 1) : h('p', { class: 'muted' }, 'None of these were off target.'),
          h('p', { class: 'muted small' }, 'Left and right are as the setting team faces the net. One ball can miss in more than one way.'))));
    return box;
  };

  // The stretch of net this set goes to, from above, net at the top.
  function picture(g, play) {
    const xs = g.balls.map((b) => b.contact[0]);
    const ys = g.balls.map((b) => b.contact[1]);
    const span = Math.max(3.4, Math.max(...xs) - Math.min(...xs) + 1);
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    const deep = Math.min(-2.2, Math.min(...ys) - 0.4);
    const [W, K] = [520, 520 / span];
    const x = (v) => (v - cx + span / 2) * K;
    const y = (v) => 16 - v * K;
    const H = y(deep);
    const N = VB.placement.NEAR;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, class: 'accplot', role: 'group', 'aria-label': 'Where the hitter met each ball' });
    svg.append(s('rect', { x: 0, y: 16, width: W, height: H - 16, class: 'ct-floor' }));
    if (g.quick) svg.append(s('line', { x1: x(0), x2: x(0), y1: 16, y2: H, class: 'acc-side' }), s('text', { x: x(0) + 6, y: H - 8, class: 'st-tick acc-after' }, 'Setter'));
    else for (const side of [0, 9]) if (x(side) > 0 && x(side) < W) svg.append(s('line', { x1: x(side), x2: x(side), y1: 16, y2: H, class: 'acc-side' }), s('text', { x: x(side) + (side ? 6 : -6), y: H - 8, class: 'st-tick ' + (side ? 'acc-after' : 'wp-y') }, 'Antenna'));
    svg.append(s('line', { x1: 0, x2: W, y1: 16, y2: 16, class: 'ct-net' }), s('rect', { x: x(g.usual.x - N.x), y: Math.max(16, y(g.usual.y + N.y)), width: 2 * N.x * K, height: y(g.usual.y - N.y) - Math.max(16, y(g.usual.y + N.y)), rx: 4, class: 'acc-box' }));
    for (const [, bs] of S.groupBy(g.balls, (b) => `${b.contact.join()}|${b.near}`)) {
      const [c, on] = [bs[0].contact, bs[0].near];
      const q = S.summary(bs);
      const dot = s('g', { class: 'spot acc ' + (on ? 'near' : 'off') }, s('circle', { cx: x(c[0]), cy: y(c[1]), r: 5 + 4 * Math.sqrt(bs.length - 1) }));
      ui.tip(dot, () => [h('strong', {}, `${ui.count(bs.length, 'set')}, ${on ? 'on target' : 'off target'}`), h('div', {}, `${q.k} of ${q.ta} killed`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      svg.append(ui.clickable(dot, `${ui.count(bs.length, 'set')}, ${on ? 'on' : 'off'} target, ${q.k} killed. Watch.`, () => play(bs, on ? 'on target' : 'off target')));
    }
    return svg;
  }
})();
