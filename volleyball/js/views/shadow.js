/* Block shadow on the Block tab of Block and dig: how much floor the block took away and where the diggers stood. From swings marked on film. */
(function () {
  const VB = window.VB;
  const { h, s, ui, court } = VB;
  const S = VB.stats;
  const X = VB.shadow;
  const MOST = 12;

  function small(r) {
    const c = court.make({ px: 172, view: { y0: -1.6, y1: 9.4 }, label: 'The floor behind the block' });
    const path = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + c.at(p).map((v) => Math.round(v * 10) / 10).join(' ')).join('') + 'Z';
    const sh = r.a.shadow;
    c.svg.append(s('g', { class: 'shade-on' }, X.outlines(sh).map((p) => s('path', { d: path(p) }))),
      ...sh.hands.map(([x]) => { const [a, b] = [c.at([x - 0.3, X.OVER]), c.at([x + 0.3, X.OVER])]; return s('path', { class: 'shade-hands', d: `M${a}L${b}` }); }),
      ...(sh.dig || []).map((q) => { const [x, y] = c.at(q); return s('circle', { cx: x, cy: y, r: 5, class: 'shade-dig ' + X.digger(sh, q) }); }));
    const b = c.at(sh.ball);
    c.svg.append(s('circle', { cx: b[0], cy: b[1], r: 4, class: 'shade-ball' }));
    if (r.a.land && r.a.land[1] > 0) c.svg.append(court.landMark(c.at(r.a.land), r.result === 'kill' ? 'lost' : r.result, 4));
    return c.svg;
  }

  const key = (mark) => s('svg', { width: 12, height: 12, 'aria-hidden': 'true', class: 'shade-land' }, mark);

  // faced: rows of `VB.touches.defended` against this team. again: draws the page once more, after new marks.
  VB.views.blockShadow = function blockShadow({ faced, team, play, again }) {
    const can = faced.filter((r) => r.a.videoId && r.type !== 'Dump' && r.blockers !== 0 && Number.isFinite(r.a.t)).sort(S.order);
    if (!can.length) return null;
    const got = can.filter((r) => X.whole(r.a)).map((r) => ({ ...r, sh: X.read(r.a) }));
    const mark = (from) => X.film(can, { title: team.name, from, closed: again });
    const head = h('div', { class: 'sec-head' }, h('h2', {}, 'Block shadow'), h('button', { type: 'button', class: 'btn small no-print', onclick: () => mark() }, got.length ? 'Mark more swings' : 'Mark swings on film'));
    if (!got.length) return h('section', { class: 'shades' }, head, h('p', { class: 'muted' }, 'Click the ball, the blockers’ hands and the diggers’ feet at contact. The floor the block takes away is shaded on the film, and you see who stood in the shadow and who in the open.'));

    const sum = (rs, k) => rs.reduce((n, r) => n + r.sh[k], 0);
    const digs = (rs, k) => { const all = sum(rs, 'open') + sum(rs, 'edge') + sum(rs, 'shadow'); const hit = rs.filter((r) => r.sh[k]); return all ? { text: `${sum(rs, k)} of ${all}`, rows: hit, say: `a digger ${X.SAY[k]}` } : '–'; };
    const line = (label, rs) => ({ label, n: rs.length, rows: rs, cells: [String(rs.length), S.pct(sum(rs, 'taken') / rs.length), digs(rs, 'open'), digs(rs, 'edge'), digs(rs, 'shadow'),
      { text: String(rs.filter((r) => r.result === 'kill').length), rows: rs.filter((r) => r.result === 'kill'), say: 'kills' }] });
    const lanes = VB.LANES.map((l) => [l.label, got.filter((r) => r.lane === l.id)]).filter(([, rs]) => rs.length);
    const last = got.slice(-MOST).reverse();
    return h('section', { class: 'shades' }, head,
      h('p', { class: 'muted' }, `Marked by hand on ${got.length} of ${can.length} attacks. The shadow is the floor a hard, straight ball cannot reach past the hands. Tips and rolls still get there.`),
      VB.views.sheet('Attacked from', ['Swings', 'Floor taken away', 'Diggers in the open', 'On the edge', 'In the shadow', 'Kills'], [...lanes.map(([l, rs]) => line(l, rs)), ...(lanes.length > 1 ? [line('All', got)] : [])], play, 4, 'shade-table'),
      h('div', { class: 'shade-list' }, last.map((r) => ui.clickable(h('figure', { class: 'shade-one' }, small(r), h('figcaption', {}, h('b', {}, `#${r.num || '?'}`), ` ${r.type ? VB.setName(r.type) + ', ' : ''}${VB.label(VB.RESULTS, r.result).toLowerCase()}`, h('span', {}, `Set ${r.set}, ${r.own}–${r.opp} · ${S.pct(r.sh.taken)} taken away`))),
        `${court.describe(r)}. Show the shadow on film.`, () => mark(can.find((x) => x.a === r.a))))),
      h('div', { class: 'legend shade-key' }, [['open', 'Digger in the open'], ['edge', 'On the edge'], ['shadow', 'In the shadow']].map(([k, label]) => h('span', {}, h('i', { class: 'shade-dot ' + k }), label)),
        h('span', {}, key(s('circle', { cx: 6, cy: 6, r: 4, class: 'shade-ball' })), 'Where it was hit'),
        ...[['kill', 'Where a kill came down'], ['dug', 'Where a dug ball came down']].filter(([k]) => last.some((r) => r.result === k && r.a.land && r.a.land[1] > 0)).map(([k, label]) => h('span', {}, key(court.landMark([6, 6], k === 'kill' ? 'lost' : k, 4)), label))),
      h('p', { class: 'muted small' }, `${got.length > MOST ? `The last ${MOST} are shown. ` : ''}Worked out from clicks on one camera, for a ball hit at about 45 mph with hands ${Math.round(X.OVER * 100)} cm over the net. The edge can be half a meter off.`));
  };
})();
