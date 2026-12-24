/* Where the pass leaves the setter: a tab of the Setter page. The numbers come from core/spot.js. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, court } = VB;
  const S = VB.stats;
  const P = VB.spot;
  const ask = { phase: '', area: '' };
  const pct = (hit, of) => (of.length ? S.pct(hit.length / of.length) : '–');

  /* The setter's half with every set on it. The chosen area is outlined, with arrows to where the ball went from there. */
  function map(T, now, choose, play) {
    const ct = court.make({ px: 520, view: { x0: -0.7, x1: 9.7, y0: -9.1, y1: 1.25 }, label: 'Where the setter played the ball' });
    ct.svg.setAttribute('role', 'group');
    const in_ = (p) => [Math.max(-0.5, Math.min(9.5, p[0])), Math.max(-8.9, Math.min(-0.2, p[1]))];
    for (const a of T) {
      const box = ct.rect(a.x[0], a.y[0], a.x[1], a.y[1], 'sp-area');
      const [x, y] = ct.at([a.x[0], a.y[1]]);
      const g = s('g', { class: 'sp-cell' + (a === now ? ' on' : ''), 'aria-pressed': String(a === now) }, box, s('text', { x: x + 9, y: y + (a.depth === 'off' ? 22 : 24), class: 'sp-n' }, String(a.n)));
      ui.tip(g, () => [h('strong', {}, a.label), h('div', {}, `${ui.count(a.n, 'set')}, the middle gets it ${pct(a.mid, a.rows)}`), h('div', { class: 'tip-dim' }, 'Click to see where it goes')]);
      ct.svg.append(ui.clickable(g, `${a.label}, ${ui.count(a.n, 'set')}. Show where the ball goes.`, () => choose(a.id)));
    }
    ct.svg.append(ct.line([0, -3], [9, -3], 'ct-line'), ct.line([-0.5, 0], [9.5, 0], 'ct-net'));
    const dots = s('g', { class: 'spots' });
    for (const a of T) for (const r of a.rows) {
      const [x, y] = ct.at(in_(r.spot));
      const d = s('g', { class: 'spot' + (a === now ? '' : ' far') }, s('circle', { cx: x, cy: y, r: 8, fill: 'transparent' }), s('circle', { cx: x, cy: y, r: 4, class: 'sp-dot', style: `fill: ${VB.laneColor(P.goes(r) || '')}` }));
      ui.tip(d, () => [h('strong', {}, court.describe(r)), h('div', {}, `Set ${r.set}, ${r.own}–${r.opp}${r.pass == null ? '' : `, ${r.pass} pass`}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      dots.append(ui.clickable(d, 'Watch: ' + court.describe(r), () => play([r], court.describe(r))));
    }
    ct.svg.append(dots);
    if (!now.n) return ct.svg;
    const from = ct.at(in_(now.at));
    const laned = now.rows.filter(P.goes);
    const AT = { left: 1.1, middle: 3.6, right: 8.1, back: 5.8 };
    for (const l of VB.LANES) {
      const hit = laned.filter((r) => P.goes(r) === l.id);
      if (!hit.length) continue;
      const share = hit.length / laned.length;
      const back = l.id === 'back';
      const to = ct.at(back ? [AT.back, -2.9] : [AT[l.id], -0.35]);
      const w = 2.5 + share * 17;
      const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      const n = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
      const end = [to[0] - n[0] * (w * 0.9 + 6), to[1] - n[1] * (w * 0.9 + 6)];
      const side = w * 0.75 + 4;
      const label = ct.at(back ? [AT.back + 0.75, -2.55] : [AT[l.id], 0.62]);
      const g = s('g', { class: 'sp-go' }, d > 26 ? s('line', { x1: from[0], y1: from[1], x2: end[0], y2: end[1], style: `stroke: ${l.color}; stroke-width: ${w}` }) : null,
        s('path', { d: `M${to[0]} ${to[1]}L${end[0] - n[1] * side} ${end[1] + n[0] * side}L${end[0] + n[1] * side} ${end[1] - n[0] * side}Z`, style: `fill: ${l.color}` }),
        s('rect', { x: label[0] - 27, y: label[1] - 13, width: 54, height: 25, rx: 5, style: `fill: ${l.color}` }), s('text', { x: label[0], y: label[1] + 5.5, style: `fill: ${court.inkOn(l.color)}` }, S.pct(share)));
      ui.tip(g, () => [h('strong', {}, `${l.label} ${S.pct(share)}`), h('div', {}, `${hit.length} of ${laned.length}, ${now.label.toLowerCase()}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      ct.svg.append(ui.clickable(g, `${now.label}, ${l.label.toLowerCase()}, ${hit.length} of ${laned.length}. Watch.`, () => play(hit, `${now.label.toLowerCase()}, sets ${l.label.toLowerCase()}`)));
    }
    return ct.svg;
  }

  // rows: a team's sets, dumps left out.
  VB.views.settingSpot = function settingSpot(all, { subject, play, minN }) {
    const at = new Map();
    for (const m of new Set(all.map((r) => r.m))) for (const [id, p] of P.spots(store.ralliesOf(m.id), store.attacksOf(m.id))) at.set(id, p);
    const walls = new Map(VB.views.withBlock(all).map((r) => [r.id, r.wall])); // not every match counts the blockers
    const every = all.filter((r) => at.has(r.id)).map((r) => ({ ...r, spot: at.get(r.id), wall: walls.get(r.id) || null }));
    if (!every.length) return h('div', { class: 'blank-state' }, h('h2', {}, 'No setting spots in this film'), h('p', {}, 'A .dvw file says where each set was played from. In a match you chart yourself, click the spot of each set on the court.'));
    const rows = every.filter((r) => !ask.phase || r.phase === ask.phase);
    const T = P.table(rows);
    if (!T.some((a) => a.id === ask.area && a.n)) ask.area = [...T].sort((a, b) => b.n - a.n)[0].id;
    const now = T.find((a) => a.id === ask.area);

    const elsewhere = rows.filter((r) => P.areaOf(r.spot) !== now.id);
    const share = (rs, num) => (rs.length ? rs.filter((r) => r.num === num).length / rs.length : null);
    const who = S.mix(now.rows, (r) => r.num || null).slice(0, 8).map((m) => ({
      label: VB.app.who(m.id), n: now.n, rows: m.rows,
      cells: [String(m.n), S.pct(m.n / now.n), S.pct(share(elsewhere, m.id)), S.pct(S.summary(m.rows).killPct)],
    }));

    const rest = (a, k) => T.filter((x) => x !== a).flatMap((x) => x[k]);
    const line = (a) => {
      const tone = (hit, of) => (a[of].length < minN ? '' : VB.tone.versus(a[hit].length, a[of].length, rest(a, hit).length, rest(a, of).length));
      return { label: a.label, plain: true, n: a.n, rows: a.rows, cells: [String(a.n), VB.views.laneMix(a.rows, P.goes, a.label, play, (id) => { const o = rest(a, 'rows').filter(P.goes); return `elsewhere ${pct(o.filter((r) => P.goes(r) === id), o)}`; }),
        { text: a.mid.length ? `${pct(a.mid, a.rows)} (${a.mid.length})` : '0%', rows: a.mid, say: 'to the middle' },
        { text: a.seen.length ? `${pct(a.open, a.seen)} (${a.open.length})` : '–', rows: a.open, say: 'open block for the others', tone: tone('open', 'seen') },
        { text: pct(a.kills, a.rows), rows: a.kills, say: 'kills', tone: tone('kills', 'rows') }] };
    };
    const more = P.beyond(rows);
    const sure = more.ok && Math.abs(more.z) >= 2;
    const say = more.ok && ui.clickable(h('div', { class: 'tell' }, h('b', {}, sure ? (more.z > 0 ? 'Off the same grade, the middle gets it more at the net.' : 'Off the same grade, the middle gets it less at the net.') : 'Off the same grade, the spot made no clear difference to the middle.'), h('span', {}, ' Within 2 m '), h('span', { class: 'tell-n' }, `${more.on.k} of ${more.on.n}`),
      h('small', {}, `Farther back ${more.off.k} of ${more.off.n}, on passes with the same grade.`, sure && Math.abs(more.z) < 2.6 ? h('em', { class: 'flag' }, 'could be luck') : null)), `The middle at the net, ${more.on.k} of ${more.on.n}. Watch.`, () => more.on.rows.length && play(more.on.rows, 'middle, set from the net'));
    const found = P.stands(rows).slice(0, 5);
    const mix = (x) => VB.views.laneMix(x.rows, P.goes, `${x.grade} pass, ${x.depth.label.toLowerCase()}`, play);
    return h('div', {},
      h('p', { class: 'lede' }, `Where ${subject}’s setters had to play the ball, and who still got it from there. ${every.length} of ${all.length} sets have a spot. Click anything to watch it.`),
      h('div', { class: 'best-ask' }, h('div', { class: 'fc-ask' }, h('span', {}, 'Phase'), ui.segmented([{ value: '', label: 'Any' }, ...VB.PHASES.map((p) => ({ value: p.id, label: p.label }))], ask.phase, (v) => { ask.phase = v; VB.app.render(); }, 'Phase'))),
      !rows.length ? h('p', { class: 'blank-line' }, 'No sets like that in this film.') : [
        h('div', { class: 'maps spot-row' },
          h('section', {}, h('h2', {}, 'Where the setter played it'), map(T, now, (id) => { ask.area = id; VB.app.render(); }, play), VB.views.laneKey(),
            h('p', { class: 'muted small' }, 'Their own court, facing the net. Each dot is one set, colored by where it went, and the numbers count them. Click an area to see where the ball goes from it. At the net is within 2 m (6½ feet) of it, deep is behind the 10-foot line, and off the net is between the two.')),
          h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, now.label), ui.select(T.filter((a) => a.n).map((a) => ({ value: a.id, label: `${a.label} (${a.n})` })), now.id, (v) => { ask.area = v; VB.app.render(); }, { 'aria-label': 'Area' })),
            h('p', { class: 'muted small' }, 'Who gets the ball when the setter plays it here, against everywhere else.'),
            VB.views.sheet('Hitter', ['Sets', 'Share here', 'Elsewhere', 'Kill %'], who, play, minN),
            found.length ? [h('h3', {}, 'What stands out'), h('div', { class: 'tells one' }, found.map((t) => ui.clickable(h('div', { class: 'tell' }, h('b', {}, t.cond), h('span', {}, ` ${t.outcome} `), h('span', { class: 'tell-n' }, `${t.k} of ${t.n}`),
              h('small', {}, `${S.pct(t.share)}, elsewhere ${S.pct(t.base)}`, Math.abs(t.z) < 2.6 ? h('em', { class: 'flag' }, 'could be luck') : null)), `${t.cond} ${t.outcome}, ${t.k} of ${t.n}. Watch.`, () => t.rows.length && play(t.rows, `${t.cond.replace(':', '').toLowerCase()}, ${t.outcome}`))))] : null)),
        h('section', {}, h('h2', {}, 'Spot by spot'), VB.views.sheet('From', ['Sets', 'Where the ball goes', 'Middle gets it', 'Others open', 'Kill %'], T.filter((a) => a.n).map(line), play, minN, 'fates from'), VB.views.toneKey('the other spots'),
          h('p', { class: 'muted small' }, 'Middle: a middle got the ball, slides included. Others open: the hitter who got it instead had one blocker, none, or two with a gap.')),
        more.grades.length ? h('section', {}, h('h2', {}, 'Same grade, different spot'), h('p', { class: 'muted small' }, 'The pass grade is what the stats file gave it. This shows how much the spot still changes.'), say ? h('div', { class: 'tells one' }, say) : null,
          VB.views.sheet('Pass', ['Sets', 'Where the ball goes', 'Middle gets it', 'Others open', 'Kill %'], more.grades.map((x) => ({ label: `${x.grade} pass, ${x.depth.label.toLowerCase()}`, plain: true, n: x.n, rows: x.rows, cells: [String(x.n), mix(x), { text: pct(x.mid, x.rows), rows: x.mid, say: 'to the middle' }, { text: x.seen.length ? `${pct(x.open, x.seen)} (${x.open.length})` : '–', rows: x.open, say: 'open block for the others' }, { text: pct(x.kills, x.rows), rows: x.kills, say: 'kills' }] })), play, minN, 'fates from')) : null,
      ]);
  };
})();
