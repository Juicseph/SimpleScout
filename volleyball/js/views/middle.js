/* The middle's route: whom it frees and where the setter goes with it. A tab of the Setter page. The numbers come from core/middle.js. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const S = VB.stats;
  const M = VB.middle;
  const PASS = [['', 'Any'], ['3', '3'], ['2', '2'], ['1', '0 or 1']];
  const ask = { pass: '', route: '' };

  // rows: a team's attacks, dumps left out.
  VB.views.middleRoute = function middleRoute(all, { subject, play, minN }) {
    const by = new Map();
    const ms = [...new Set(all.map((r) => r.m))];
    let dark = 0; // matches with no routes in them
    for (const m of ms) { const got = M.routes(store.ralliesOf(m.id), store.attacksOf(m.id)); if (got) for (const [id, k] of got) by.set(id, k); else dark++; }
    const walls = new Map(VB.views.withBlock(all).map((r) => [r.id, r.wall]));
    const every = all.filter((r) => by.has(r.id)).map((r) => ({ ...r, route: by.get(r.id), wall: walls.get(r.id) || null }));
    if (!every.some((r) => r.route !== M.NONE)) {
      return h('div', { class: 'blank-state' }, h('h2', {}, 'No middle routes in this film'), h('p', {}, 'A .dvw file has them if whoever coded it wrote down the setter’s call. In a match you tag yourself, choose the middle’s route on each set under Every touch.'));
    }
    const rows = every.filter((r) => !ask.pass || VB.options.group(r.pass) === ask.pass);
    const T = M.table(rows);
    const run = rows.filter((r) => r.route !== M.NONE);
    const usual = M.side(run);
    const word = (id) => M.nameOf(id).toLowerCase();
    const pick = (key, list, label) => h('div', { class: 'fc-ask' }, h('span', {}, label), ui.segmented(list, ask[key], (v) => { ask[key] = v; VB.app.render(); }, label));
    const part = (hit, of) => (of.length ? S.pct(hit.length / of.length) : '–');

    const lede = h('p', { class: 'lede' }, `Where ${subject}’s sets go when the middle runs each route, and what the other hitters see. The route is in the film for ${every.filter((r) => r.route !== M.NONE).length} of ${every.length} sets.${dark ? ` ${ui.count(dark, 'match', 'matches')} without routes ${dark > 1 ? 'are' : 'is'} left out.` : ''} Click anything to watch it.`);
    const passes = h('div', { class: 'best-ask' }, pick('pass', PASS.map(([value, label]) => ({ value, label })), 'Pass'));
    if (!run.length) return h('div', {}, lede, passes, h('p', { class: 'blank-line' }, 'No routes on that pass in this film.'));

    /* One route up close: the net from above, with the middle's spot marked over it. */
    const list = T.filter((t) => t.id !== M.NONE);
    if (!list.some((t) => t.id === ask.route)) ask.route = [...list].sort((a, b) => b.n - a.n)[0].id;
    const now = list.find((t) => t.id === ask.route);
    const share = (rs, id) => (rs.length ? rs.filter((r) => M.goes(r) === id).length / rs.length : 0);
    const laned = now.rows.filter(M.goes);
    const most = Math.max(...VB.LANES.map((l) => share(laned, l.id)), 0.01);
    const strip = VB.views.laneStrip(`Share of sets by lane on a ${word(now.id)}`, VB.LANES.map((l) => {
      const rs = laned.filter((r) => M.goes(r) === l.id);
      const w = rs.filter((r) => r.wall);
      const open = w.filter((r) => M.OPEN.includes(r.wall)).length;
      return { ...l, rows: rs, t: (share(laned, l.id) / most) * 0.9, big: S.pct(share(laned, l.id)), sub: w.length ? `${open} of ${w.length} open` : `${ui.count(rs.length, 'set')}`, say: `${l.label}, ${ui.count(rs.length, 'set')}`, run: () => play(rs, `${word(now.id)}, sets ${l.label.toLowerCase()}`) };
    }));
    const spot = (M.ROUTES.find((r) => r.id === now.id) || {}).x;
    if (spot) {
      const x = (spot / 9) * 640;
      const at = Math.max(48, Math.min(592, x));
      strip.setAttribute('viewBox', '0 -26 640 216');
      strip.append(s('g', { class: 'route-mark', 'aria-hidden': 'true' }, s('rect', { x: at - 46, y: -25, width: 92, height: 22, rx: 4 }), s('path', { d: `M${x - 7} -4h14l-7 13z` }), s('text', { x: at, y: -9.5 }, 'Middle here')));
    }

    const cell = (hit, of, base, low, say) => ({ text: hit.length ? `${part(hit, of)} (${hit.length})` : of.length ? '0%' : '–', rows: hit, say, tone: of.length >= minN ? VB.tone.versus(hit.length, of.length, base[0].length - hit.length, base[1].length - of.length, low) : '' });
    const mix = (t) => h('div', { class: 'mix lanemix' }, VB.LANES.map((l) => {
      const hit = t.rows.filter((r) => M.goes(r) === l.id);
      if (!hit.length) return null;
      const seg = h('i', { style: { flex: `${hit.length} 0 0`, background: l.color } });
      ui.tip(seg, () => [h('strong', {}, `${l.label} ${S.pct(hit.length / t.n)}`), h('div', {}, `${hit.length} of ${t.n}${t.id === 'any' ? '' : `, other routes ${S.pct(share(run.filter((r) => r.route !== t.id && M.goes(r)), l.id))}`}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      return ui.clickable(seg, `${t.label}, ${l.label.toLowerCase()}, ${hit.length} of ${t.n}. Watch.`, () => play(hit, `${t.label.toLowerCase()}, sets ${l.label.toLowerCase()}`));
    }));
    const line = (t) => {
      const none = t.id === M.NONE || t.id === 'any'; // nothing to hold these against
      const [open, kills] = none ? [{ text: part(t.open, t.seen), rows: t.open, say: 'open' }, { text: part(t.kills, t.rest), rows: t.kills, say: 'kills by the others' }]
        : [cell(t.open, t.seen, [usual.open, usual.seen], false, 'one blocker, none or a gap'), cell(t.kills, t.rest, [usual.kills, usual.rest], false, 'kills by the others')];
      const bad = t.rows.filter((r) => r.pass != null && r.pass < 2).length;
      const hint = t.id === 'any' ? null : none ? `${S.pct(bad / t.n)} off 0 or 1 passes` : (M.ROUTES.find((r) => r.id === t.id) || {}).hint;
      return { label: t.label, hint, n: t.n, rows: t.rows, cells: [String(t.n), mix(t), { text: t.mid.length ? `${part(t.mid, t.rows)} (${t.mid.length})` : '0%', rows: t.mid, say: 'to the middle' }, open, kills] };
    };
    const found = M.stands(rows);
    const shown = found.slice(0, 5);
    const any = M.anyRoute(rows);
    const does = any.ok && any.z >= 2;
    const first = !any.ok ? null : ui.clickable(h('div', { class: 'tell' }, h('b', {}, does ? 'When a middle runs, the others are open more.' : 'Any route against none:'), h('span', {}, does ? ' With any route they were open ' : ' with a route the others were open '), h('span', { class: 'tell-n' }, `${any.on.k} of ${any.on.n}`),
      h('small', {}, `${S.pct(any.on.k / any.on.n)}, with no route ${S.pct(any.off.k / any.off.n)}. Compared ball for ball on the same passes.`, does && any.z < 2.6 ? h('em', { class: 'flag' }, 'could be luck') : does ? null : h('em', { class: 'flag' }, 'too close to call'))),
    `With any route the others were open ${any.on.k} of ${any.on.n}, with none ${any.off.k} of ${any.off.n}. Watch.`, () => any.on.rows.length && play(any.on.rows, 'others open, middle running'));
    return h('div', {}, lede, passes,
      h('section', {}, h('h2', {}, 'Route by route'), VB.views.laneKey(),
        VB.views.sheet('Route', ['Sets', 'Where the ball goes', 'Middle gets it', 'Others open', 'Others’ kill %'], [...(list.length > 1 ? [{ id: 'any', label: 'Any route', ...usual }] : []), ...T].map(line), play, minN, 'fates routes'), VB.views.toneKey('the other routes'),
        h('p', { class: 'muted small' }, `Middle: the middle who ran the route got the ball, slides included. The other colors are where the other hitters were set. Open: the hitter who got the ball instead of the middle had one blocker, none, or two with a gap, as counted in the file. No route: the file names none for that set. Faded rows have fewer than ${minN} sets.`)),
      h('div', { class: 'maps lanes-row' },
        h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'One route up close'), ui.select(list.map((t) => ({ value: t.id, label: `${t.label} (${t.n})` })), ask.route, (v) => { ask.route = v; VB.app.render(); }, { 'aria-label': 'Route' })), strip,
          h('p', { class: 'muted small' }, 'The net from above, their side. The mark shows about where that route ends.')),
        h('section', {}, h('h2', {}, 'What stands out'), shown.length || first ? [h('div', { class: 'tells one' }, first, shown.map((t) => ui.clickable(h('div', { class: 'tell' }, h('b', {}, t.cond), h('span', {}, ` ${t.outcome} `), h('span', { class: 'tell-n' }, `${t.k} of ${t.n}`),
          h('small', {}, `${S.pct(t.share)}, on other routes ${S.pct(t.base)}`, Math.abs(t.z) < 2.6 ? h('em', { class: 'flag' }, 'could be luck') : null)), `${t.cond}: ${t.outcome}, ${t.k} of ${t.n}. Watch.`, () => t.rows.length && play(t.rows, `${word(t.route)}, ${t.outcome}`)))),
          shown.length ? h('p', { class: 'muted small' }, `So many routes are compared here that one or two like these turn up by luck. ${ms.length < 3 ? 'See if they hold in the next match.' : ''}`) : null]
          : h('p', { class: 'muted' }, 'No route clearly changes where the ball goes or how many blockers the others see. More film would tell smaller differences apart.'))));
  };
})();
