/* Season: the same numbers match by match, for the team and for each player, with what luck alone explains. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const Q = VB.season;
  let who = '';
  let ofTeam = null;
  let sheet = 'hit';

  const day = (m) => new Date(m.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  VB.views.season = function season(root) {
    const cfg = store.settings();
    const team = VB.app.team();
    root.append(VB.app.scopeHead('Season'));
    const ms = VB.app.scopeMatches().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const data = ms.map((m) => { const raw = store.attacksOf(m.id); return Q.read(m, VB.stats.enrichAll(raw, m, cfg.setTypes), store.ralliesOf(m.id), raw, team.id); }).filter((d) => d.own.length || d.points.length);
    if (!data.length) return root.append(h('p', { class: 'blank-line' }, `No tagged film of ${team.name} yet.`));
    if (ofTeam !== team.id) { who = ''; ofTeam = team.id; }
    const versus = (m) => store.data.teams.get(m.teamA === team.id ? m.teamB : m.teamA).name;
    const score = (d) => (d.sets && (d.sets[0] || d.sets[1]) ? `${d.sets[0] > d.sets[1] ? 'Won' : d.sets[0] < d.sets[1] ? 'Lost' : 'Even at'} ${d.sets.join('–')}` : '');
    const nums = [...new Set(data.flatMap((d) => [...d.own, ...d.passes, ...d.serves].map((r) => r.num)))].filter(Boolean).sort((a, b) => a - b);
    if (who && !nums.includes(who)) who = '';
    const name = () => (who ? VB.app.who(who) : team.name);
    const play = (rows, t) => VB.watch(rows, t);
    const without = data.filter((d) => !d.points.length).length;
    const kinds = Q.METRICS.filter((k) => (who ? k.player : k.team));
    const tracks = kinds.map((k) => Q.track(k, data, who || null, cfg.minN)).filter(Boolean);
    // One line a match, latest first: measures that belong to one night move together.
    const moved = data.map((d) => ({ d, hits: tracks.flatMap((t) => t.list.filter((x) => x.out && x.m === d.m).map((x) => ({ t, x }))) })).filter((q) => q.hits.length).reverse();
    const many = data.length > 2;

    root.append(h('p', { class: 'lede' }, `${data.length > 1 ? `${data.length} matches, oldest first.` : 'One match so far.'}${without ? ` ${without} without every touch tagged ${without > 1 ? 'have' : 'has'} hitting numbers only.` : ''} Click any number to watch those clips.`),
      many ? '' : h('p', { class: 'muted' }, data.length === 1 ? 'Charts start with the second match, and the ranges for what luck explains with the third.' : 'The gray ranges, for what luck alone explains, start with the third match.'),
      h('div', { class: 'sec-head' }, h('h2', {}, name()), h('span', { class: 'grow' }),
        ui.select([{ value: '', label: 'Whole team' }, ...nums.map((n) => ({ value: n, label: VB.app.who(n) }))], who, (v) => { who = v; VB.app.render(); }, { 'aria-label': 'Whole team or one player' })));

    if (many) {
      root.append(h('div', { class: 'moved' }, h('strong', {}, moved.length ? 'More than luck explains' : 'Nothing here moved more than luck explains.'),
        moved.length ? h('ul', {}, moved.map(({ d, hits }) => h('li', {}, h('b', {}, `${versus(d.m)}, ${day(d.m)}`), h('span', { class: 'moved-hits' }, hits.map(({ t, x }) => h('span', {}, h('button', { type: 'button', class: 'linkbtn', onclick: () => play(x.rows, `${name()}: ${t.metric.label.toLowerCase()}, ${versus(x.m)}`) },
          `${t.metric.label} ${t.metric.fmt(x.v)}`), ` ${x.good ? 'better' : 'worse'} than the usual ${t.metric.fmt(t.mean)}`)))))) : '',
        h('p', { class: 'muted' }, 'Marked when a number falls outside its gray range. If nothing had changed, that would still happen about 1 time in 100, so over a season expect a mark or two from luck. A mark does not say why: a strong opponent counts the same as a bad night.')));
    }

    if (data.length > 1) root.append(h('div', { class: 'trends' }, tracks.map((t) => chart(t))));

    function tipFor(t, x) {
      return [h('strong', {}, `${t.metric.fmt(x.v)} against ${versus(x.m)}`), h('div', {}, `${day(x.m)}, over ${x.n} ${t.metric.of}`),
        t.ranges ? h('div', {}, `Luck alone: ${t.metric.fmt(x.lo)} to ${t.metric.fmt(x.hi)}`) : null, x.few ? h('div', {}, 'Small sample') : null,
        x.out ? h('div', {}, x.good ? 'Better than usual' : 'Worse than usual') : null, h('div', { class: 'tip-dim' }, 'Click to watch')];
    }

    /* One measure. Gray bars: the range for each match. The thin line is the average of all of them. */
    function chart(t) {
      const k = t.metric;
      const [W, H, L, R, T, B] = [340, 168, 42, 8, 16, 38];
      const seen = t.list.flatMap((x) => (t.ranges && !x.few ? [x.v, x.lo, x.hi] : [x.v]));
      let [lo, hi] = [Math.min(...seen, t.mean), Math.max(...seen, t.mean)];
      const pad = Math.max((hi - lo) * 0.1, (k.least - hi + lo) / 2);
      [lo, hi] = [Math.max(lo - pad, k.ends[0]), Math.min(hi + pad, k.ends[1])];
      const y = (v) => T + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - T - B);
      const gap = (W - L - R) / data.length;
      const x = (i) => L + gap * (i + 0.5);
      const step = [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1].find((q) => (hi - lo) / q <= 4.2) || 1;
      const ticks = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.abs(v) < 1e-9 ? 0 : v);
      const wide = Math.min(26, gap * 0.7);
      const el = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'group', 'aria-label': `${k.label}, match by match` });
      for (const v of ticks) el.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'tr-grid' }), s('text', { x: L - 7, y: y(v) + 4, class: 'tr-tick end' }, k.fmt(v)));
      if (t.ranges) for (const p of t.list) if (!p.few) el.append(s('rect', { x: x(p.i) - wide / 2, width: wide, y: y(p.hi), height: Math.max(1, y(p.lo) - y(p.hi)), rx: 3, class: 'tr-range' }));
      el.append(s('line', { x1: L, x2: W - R, y1: y(t.mean), y2: y(t.mean), class: 'tr-mean' }));
      t.list.forEach((p, j) => { const q = t.list[j - 1]; if (q && q.i === p.i - 1) el.append(s('line', { x1: x(q.i), y1: y(q.v), x2: x(p.i), y2: y(p.v), class: 'tr-line' })); });
      const every = Math.ceil(46 / gap);
      data.forEach((d, i) => { if (i % every === 0) el.append(s('text', { x: x(i), y: H - 7, class: 'tr-tick mid' }, day(d.m))); });
      for (const p of t.list) {
        const g = s('g', { class: 'tr-dot' + (p.out ? ' out' : '') + (p.few ? ' few' : '') }, s('rect', { x: x(p.i) - gap / 2, width: gap, y: 0, height: H, class: 'tr-hit' }), s('circle', { cx: x(p.i), cy: y(p.v), r: p.out ? 5.5 : 4.5 }));
        if (p.out) g.append(s('text', { x: x(p.i), y: y(p.v) + (p.out > 0 ? -10 : 18), class: 'tr-val' }, k.fmt(p.v)));
        ui.tip(g, () => tipFor(t, p));
        el.append(ui.clickable(g, `${k.label} ${k.fmt(p.v)} against ${versus(p.m)}, ${p.n} ${k.of}. Watch.`, () => play(p.rows, `${name()}: ${k.label.toLowerCase()}, ${versus(p.m)}`)));
      }
      return h('section', { class: 'trend-box' }, h('div', { class: 'trend-head' }, h('h3', {}, k.label), h('strong', {}, k.fmt(t.mean))), h('p', { class: 'muted' }, `${t.n} ${k.of}${k.up ? '' : ', lower is better'}`), el);
    }

    /* Tables: the same numbers, for reading across. */
    const heads = () => data.map((d) => h('span', { class: 'mhead' }, day(d.m), h('small', {}, versus(d.m)), h('small', {}, score(d))));
    const cell = (t, d, label) => {
      const x = t && t.list.find((p) => p.m === d.m);
      if (!x) return h('td', {}, '–');
      const tone = t.ranges && !x.few ? VB.tone.grade(((x.v - t.mean) / (x.hi - x.lo)) * 5.15, !t.metric.up) : ''; // the range is 99% wide
      const td = h('td', { class: 'own' + (x.few ? ' few' : '') + (x.out ? ' out' : '') + (tone ? ' tone ' + tone : '') }, h('span', {}, t.metric.fmt(x.v)), h('small', {}, x.out ? (x.good ? 'better' : 'worse') : String(x.n)));
      ui.tip(td, () => tipFor(t, x));
      return ui.clickable(td, `${label}, ${t.metric.label} ${t.metric.fmt(x.v)} against ${versus(d.m)}. Watch.`, () => play(x.rows, `${label}: ${t.metric.label.toLowerCase()}, ${versus(d.m)}`));
    };
    // With one match the total is that match, and one column says it.
    const whole = (t, label) => (data.length < 2 ? null : ui.clickable(h('td', { class: 'own all' + (t.n < cfg.minN ? ' few' : '') }, t.metric.fmt(t.mean), h('small', {}, String(t.n))), `${label}, ${t.metric.label} ${t.metric.fmt(t.mean)} over all of them. Watch.`, () => play(t.rows, `${label}: ${t.metric.label.toLowerCase()}`)));
    const table = (first, lines) => h('div', { class: 'tablewrap' }, h('table', { class: `plain season${data.length < 2 ? ' solo' : ''}` },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, first), data.length > 1 ? h('th', { scope: 'col' }, 'All') : null, heads().map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, lines)));
    root.append(h('section', {}, h('h2', {}, 'Every match'), table(name(), tracks.map((t) => h('tr', {}, h('th', { scope: 'row' }, t.metric.label), whole(t, name()), data.map((d) => cell(t, d, name()))))), many ? VB.views.toneKey('their own average') : ''));

    const forPlayers = Q.METRICS.filter((k) => k.player && data.some((d) => k.rows(d, null).length));
    if (!forPlayers.some((k) => k.key === sheet)) sheet = forPlayers[0].key;
    const k = forPlayers.find((q) => q.key === sheet);
    const lines = nums.map((n) => ({ n, t: Q.track(k, data, n, cfg.minN) })).filter((x) => x.t).sort((a, b) => b.t.n - a.t.n);
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Every player'), h('span', { class: 'grow' }),
      ui.segmented(forPlayers.map((q) => ({ value: q.key, label: q.label.replace(', 0 to 3', '') })), sheet, (v) => { sheet = v; VB.app.render(); }, 'What to compare')),
      h('p', { class: 'muted' }, `The small number is how many ${k.of}. Gray means fewer than ${cfg.minN}.`),
      table('Player', lines.map(({ n, t }) => h('tr', { class: n === who ? 'on' : '' }, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => { who = n; VB.app.render(); scrollTo(0, 0); } }, VB.views.named(VB.app.who(n)))), whole(t, VB.app.who(n)), data.map((d) => cell(t, d, VB.app.who(n))))))));
  };
})();
