/*
 * Every player as a dot: one line for each position, everyone in the film on it as a gray dot, and this team's players lit up with
 * their numbers. Better is always to the right. A dot plays that player's clips.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, library } = VB;
  const L = VB.league;
  const MANY = { OH: 'outsides', MB: 'middles', OPP: 'opposites', S: 'setters', DS: 'back row players' };
  const STEP = { hit: 0.1, off: 0.1, pass: 0.5, allow: 0.5, dig: 0.1 };
  const ends = ['th', 'st', 'nd', 'rd'];
  const nth = (n) => `${n}${ends[n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
  const f1 = (n) => Math.round(n * 10) / 10;

  /*
   * key: the measure. least: how many events a player needs. avg: the averages on view. of: what is counted, such as "swings".
   * Returns { node, any, place(num) }: the drawing, or why there is none, whether there is one, and "12th of 84" for a player who is on it.
   */
  VB.views.dotLines = function dotLines({ g, key, conf, avg, team, least, of, what }) {
    const m = L.metric(key);
    const pool = g.people.filter((p) => p.teamId === team.id || !conf || library.confOf(p.teamId) === conf);
    const all = L.POS.map((pos) => ({ pos, list: L.ranked(pool, key, pos, least) })).map((x) => ({ ...x, mine: x.list.filter((q) => q.p.teamId === team.id) })).filter((x) => x.mine.length);
    const rows = all.filter((x) => x.list.length >= VB.ready.NEED.people);
    const places = new Map(rows.flatMap((x) => x.mine.map((q) => [q.p.num, `${nth(q.place)} of ${x.list.length}`])));
    const place = (num) => places.get(num) || null;
    if (!rows.length) return { place, any: false, node: h('p', { class: 'muted small' }, `With more matches, every player shows here as a dot, with ${team.name}’s lit up. It takes ${VB.ready.NEED.people} players at a position with at least ${least} ${of} each.`) };

    const W = Math.round(Math.max(320, Math.min(1052, innerWidth - 48)));
    const PAD = 16;
    const seen = rows.flatMap((x) => x.list.map((q) => q.v));
    const step = STEP[key];
    const [lo, hi] = [Math.min(...seen) - step * 0.12, Math.max(...seen) + step * 0.12];
    const x = (v) => f1(PAD + ((m.up ? v - lo : hi - v) / (hi - lo)) * (W - 2 * PAD));
    const ticks = [];
    for (let v = Math.ceil(lo / step); v <= hi / step + 1e-9; v++) ticks.push(v * step);
    const who = (q) => library.who(q.p.teamId, q.p.num);
    const watch = (q) => VB.watch(VB.views.leagueRows(key, q.p.teamId).filter((r) => (key === 'off' ? r.setNo : r.num) === q.p.num), `${library.team(q.p.teamId).name}: ${who(q)}, ${what}`);

    function line({ pos, list, mine }) {
      const rest = list.filter((q) => q.p.teamId !== team.id);
      const r = list.length > 150 ? 2.6 : list.length > 60 ? 3.2 : 4;
      const xs = rest.map((q) => x(q.v));
      const off = L.swarm(xs, r, 24);
      // The team's own numbers stand clear of each other, and the pile stays around the middle of the line.
      const pile = L.swarm(mine.map((q) => x(q.v)), 11.5, 46);
      const shift = (Math.min(...pile) + Math.max(...pile)) / 2;
      const up = pile.map((y) => y - shift);
      const H = Math.max(46, 2 * (Math.max(0, ...off.map(Math.abs)) + r + 3), 2 * (Math.max(...up) + 13));
      const mid = H / 2;
      const a = avg[pos][key];
      const svg = s('svg', { viewBox: `0 0 ${W} ${f1(H)}`, class: 'dots', role: 'group', 'aria-label': `${list.length} ${MANY[pos]} by ${what}. ${mine.map((q) => `${who(q)} is ${nth(q.place)}`).join(', ')}` });
      for (const v of ticks) svg.append(s('line', { x1: x(v), x2: x(v), y1: 0, y2: H, class: 'dt-grid' }));
      if (a.lo != null) svg.append(s('rect', { x: Math.min(x(a.lo), x(a.hi)), width: Math.abs(x(a.hi) - x(a.lo)), y: 0, height: H, class: 'dt-half' }));
      if (a.v != null) svg.append(s('line', { x1: x(a.v), x2: x(a.v), y1: 0, y2: H, class: 'dt-avg' }));
      const dots = rest.map((q, i) => { const c = s('circle', { cx: xs[i], cy: f1(mid + off[i]), r, class: 'dt' }); svg.append(c); return c; });
      // The nearest dot answers, so nobody has to hit three pixels.
      let hot = -1;
      const nearest = (e) => {
        const k = W / svg.getBoundingClientRect().width;
        const box = svg.getBoundingClientRect();
        const [px, py] = [(e.clientX - box.left) * k, (e.clientY - box.top) * k];
        let [best, d] = [-1, 14 * k];
        rest.forEach((q, i) => { const n = Math.hypot(xs[i] - px, mid + off[i] - py); if (n < d) [best, d] = [i, n]; });
        return best;
      };
      const say = (q) => [h('strong', {}, `${who(q)}, ${library.team(q.p.teamId).name}`), h('div', {}, `${m.fmt(q.v)} on ${q.n.toLocaleString()} ${of}, ${nth(q.place)} of ${list.length} ${MANY[pos]}`), h('div', { class: 'tip-dim' }, 'Click to watch')];
      const light = (i) => { if (i === hot) return; if (hot >= 0) dots[hot].classList.remove('hot'); hot = i; if (i >= 0) dots[i].classList.add('hot'); svg.style.cursor = i >= 0 ? 'pointer' : ''; };
      svg.addEventListener('pointermove', (e) => { if (e.target.closest('.dt-mine')) return light(-1); const i = nearest(e); light(i); if (i < 0) ui.hideTip(); else ui.showTip(say(rest[i]), e.clientX, e.clientY); });
      svg.addEventListener('pointerleave', () => { light(-1); ui.hideTip(); });
      svg.addEventListener('click', (e) => { if (e.target.closest('.dt-mine')) return; const i = nearest(e); if (i >= 0) { ui.hideTip(); watch(rest[i]); } });

      mine.map((q, i) => [q, i]).reverse().forEach(([q, i]) => {
        const el = s('g', { class: 'dt-mine' }, s('circle', { cx: x(q.v), cy: mid + up[i], r: 11 }), s('text', { x: x(q.v), y: mid + up[i] + 4.6 }, q.p.num));
        ui.tip(el, () => say(q));
        svg.append(ui.clickable(el, `${who(q)}, ${m.fmt(q.v)}, ${nth(q.place)} of ${list.length} ${MANY[pos]}. Watch.`, () => watch(q)));
      });
      return h('div', { class: 'dots-line' },
        h('div', { class: 'dots-head' }, h('b', {}, h('i', { class: 'sw', style: { background: VB.posColor(pos) } }), `${MANY[pos][0].toUpperCase()}${MANY[pos].slice(1)}`), h('span', { class: 'muted' }, `${list.length} players`),
          h('span', { class: 'dots-say' }, mine.map((q, i) => [i ? ', ' : '', h('b', {}, `#${q.p.num}`), ` ${nth(q.place)}`]))), svg);
    }
    const axis = s('svg', { viewBox: `0 0 ${W} 20`, class: 'dots', 'aria-hidden': 'true' }, ticks.filter((v) => x(v) > 24 && x(v) < W - 24).map((v) => s('text', { x: x(v), y: 14, class: 'dt-tick' }, m.fmt(Math.abs(v) < 1e-9 ? 0 : v))));
    const left = all.filter((q) => !rows.includes(q)).map((q) => MANY[q.pos]);
    const bare = (cls, w = 14) => s('svg', { width: w, height: 14, 'aria-hidden': 'true' }, cls);
    return { place, any: true, node: h('div', { class: 'dots-box' }, rows.map(line), axis,
      h('div', { class: 'legend' }, h('span', {}, bare(s('circle', { cx: 7, cy: 7, r: 6, class: 'dt-key' })), team.name), h('span', {}, bare(s('circle', { cx: 7, cy: 7, r: 3.6, class: 'dt' })), 'Everyone else'),
        h('span', {}, bare(s('line', { x1: 7, x2: 7, y1: 0, y2: 14, class: 'dt-avg' })), 'Average'), h('span', {}, bare(s('rect', { width: 18, height: 14, class: 'dt-half' }), 18), 'The middle half'), h('span', { class: 'muted' }, `Better is to the right. Players with at least ${least} ${of}${left.length ? `; too few ${left.join(' and ')} for a line` : ''}. Click a dot to watch.`))) };
  };
})();
