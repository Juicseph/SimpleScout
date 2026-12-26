/* Why they win and lose, one match: the chance of winning each set, rally by rally, the rallies that moved it, and what changed between sets. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const S = VB.stats;
  const T = VB.touches;
  let chosen = null;

  const pts = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))}`;
  const score = (r) => `${r.own}–${r.opp}`;

  /* One set as a line: rallies across, the chance of winning the set up. */
  function chart(x, team, play) {
    const [W, H, L, R, U, D] = [540, 190, 42, 10, 10, 22];
    const n = x.rows.length;
    const px = (i) => L + ((W - L - R) * i) / Math.max(1, n);
    const py = (p) => U + (H - U - D) * (1 - p);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'wp', role: 'group', 'aria-label': `Set ${x.set}: ${team}'s chance of winning it, after every rally` });
    if (x.turn) { const i = x.rows.indexOf(x.turn.from); svg.append(s('rect', { x: px(i), y: U, width: px(i + x.turn.rows.length) - px(i), height: H - U - D, class: 'wp-turn' })); }
    for (const p of [0, 0.5, 1]) svg.append(s('line', { x1: L, x2: W - R, y1: py(p), y2: py(p), class: p === 0.5 ? 'wp-even' : 'st-grid' }), s('text', { x: L - 6, y: py(p) + 4, class: 'st-tick wp-y' }, `${p * 100}%`));
    const line = [[0, x.rows[0].before], ...x.rows.map((q, i) => [i + 1, q.after])];
    const d = line.map(([i, p], k) => `${k ? 'L' : 'M'}${px(i).toFixed(1)} ${py(p).toFixed(1)}`).join('');
    svg.append(s('path', { d: `${d}L${px(n)} ${py(0)}L${px(0)} ${py(0)}Z`, class: 'wp-area' }), s('path', { d, class: 'wp-line' }));
    x.rows.forEach((q, i) => { if ((q.r.own + q.r.opp) % 10 === 0) svg.append(s('text', { x: px(i), y: H - 6, class: 'st-tick' }, score(q.r))); });
    const cross = s('line', { y1: U, y2: H - D, class: 'wp-cross', visibility: 'hidden' });
    svg.append(cross);
    // a thin column for each rally, so any point of the line can be read and clicked
    x.rows.forEach((q, i) => {
      const hit = s('rect', { x: px(i), y: U, width: px(i + 1) - px(i), height: H - U - D, class: 'wp-hit' });
      ui.tip(hit, () => [h('strong', {}, `${score(q.r)}, ${q.r.say}`), h('div', {}, `${q.r.won ? 'Won' : 'Lost'}: ${S.pct(q.before)} to ${S.pct(q.after)}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      hit.addEventListener('pointerenter', () => { const at = px(i + 1); cross.setAttribute('x1', at); cross.setAttribute('x2', at); cross.setAttribute('visibility', 'visible'); });
      hit.addEventListener('pointerleave', () => cross.setAttribute('visibility', 'hidden'));
      hit.addEventListener('click', () => play([q.r], `set ${x.set}, ${score(q.r)}`));
      svg.append(hit);
    });
    for (const q of x.top) {
      const i = x.rows.indexOf(q);
      const g = s('g', { class: 'spot' }, s('circle', { cx: px(i + 1), cy: py(q.after), r: 11, fill: 'transparent' }), s('circle', { cx: px(i + 1), cy: py(q.after), r: 5, class: 'wp-dot ' + (q.r.won ? 'won' : 'lost') }));
      ui.tip(g, () => [h('strong', {}, `${score(q.r)}, ${q.r.say}`), h('div', {}, `${pts(q.swing)} points: ${S.pct(q.before)} to ${S.pct(q.after)}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      svg.append(ui.clickable(g, `${score(q.r)}, ${q.r.say}, ${pts(q.swing)}. Watch.`, () => play([q.r], `set ${x.set}, ${score(q.r)}`)));
    }
    return svg;
  }

  const list = (xs, play) => h('ol', { class: 'swings' }, xs.map((q) => h('li', {}, ui.clickable(h('div', { class: 'swing-row' },
    h('b', { class: q.r.won ? 'good2' : 'bad2' }, pts(q.weight)), h('span', { class: 'sw-score' }, `Set ${q.r.set}, ${score(q.r)}`), h('span', {}, q.r.say), h('small', { class: 'muted' }, q.r.serving ? 'serving' : 'receiving')),
  `Set ${q.r.set}, ${score(q.r)}, ${q.r.say}. Watch.`, () => play([q.r], `set ${q.r.set}, ${score(q.r)}, ${q.r.say}`)))));

  // The two halves of the page. Lost sets is in beaten.js.
  VB.views.whyTabs = (on) => ui.tabs('Why they win and lose', [['one', '#/story', 'One match'], ['lost', '#/beaten', 'Lost sets', VB.ready.why('beaten')]], on);

  VB.views.story = function story(root) {
    const team = VB.app.team();
    const packs = VB.app.scopeMatches().filter((m) => store.ralliesOf(m.id));
    const m = packs.find((x) => x.id === chosen) || packs[0];
    root.append(VB.app.scopeHead('Why they win and lose', packs.length > 1 ? ui.select(packs.map((x) => ({ value: x.id, label: x.title })), m.id, (v) => { chosen = v; VB.app.render(); }, { 'aria-label': 'Match' }) : null), VB.views.whyTabs('one'));
    if (!m) return root.append(VB.app.noTouches('rallies'));
    const attacks = store.attacksOf(m.id);
    const touches = T.list(m, store.ralliesOf(m.id), attacks);
    const points = VB.points.list(touches, team.id);
    const sets = VB.story.tell(points);
    if (!sets.length) return root.append(h('p', { class: 'blank-line' }, 'No finished rallies in this match.'));
    const play = (rs, t) => VB.watch(rs, `${team.name}: ${t}`);
    const [won, lost] = [sets.filter((x) => x.won === true).length, sets.filter((x) => x.won === false).length];
    const rates = VB.story.rates(points);
    const every = sets.flatMap((x) => x.rows).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 8);

    root.append(h('p', { class: 'lede' }, `${m.title}: sets ${won}–${lost}. Each line is ${team.name}'s chance of winning that set after every rally. Click any point to watch it.`),
      h('div', { class: 'maps story-sets' }, sets.map((x) => h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, `Set ${x.set}`), h('span', { class: x.won == null ? 'muted' : `res ${x.won ? 'won' : 'lost'}` }, `${x.won == null ? 'Unfinished' : x.won ? 'Won' : 'Lost'} ${x.own}–${x.opp}`)),
        chart(x, team.name, play),
        x.turn && Math.abs(x.turn.by) >= 0.12 ? h('button', { type: 'button', class: 'linkbtn', onclick: () => play(x.turn.rows.map((q) => q.r), `the turn in set ${x.set}`) }, `The biggest turn: from ${score(x.turn.from.r)}, ${x.turn.rows.length} rallies took it from ${S.pct(x.turn.from.before)} to ${S.pct(x.turn.to.after)}`) : null))),
      h('p', { class: 'muted small top-gap' }, `The dots are the rallies that moved each set most. The line assumes ${team.name} keep winning ${S.pct(rates.receive)} of rallies receiving and ${S.pct(rates.serve)} serving, as they did here. Late, close rallies always count for more, whoever plays them.`),
      h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'The rallies that moved the match'), h('button', { type: 'button', class: 'btn small', onclick: () => play(every.map((q) => q.r), 'the rallies that moved the match') }, ui.icon('play', 13), 'Watch all')),
        h('p', { class: 'muted small' }, `The number is how far each one moved ${team.name}'s chance of winning the match, in points out of 100.`), list(every, play)));

    /* ---- set to set ---- */
    if (sets.length > 1) {
      const rows = S.enrichAll(attacks, m, store.settings().setTypes);
      const [serves, passes] = [T.serves(touches), T.passes(touches)];
      const say = (c, v) => (c.avg ? VB.views.avg(v) : S.pct(v));
      const block = (id) => {
        const t = store.data.teams.get(id);
        const f = (rs) => rs.filter((r) => r.teamId === id);
        const got = VB.story.changes({ swings: f(rows), points: VB.points.list(touches, id), serves: f(serves), passes: f(passes) });
        return h('section', {}, h('h2', {}, t.name), got.length ? h('div', { class: 'tablewrap' }, h('table', { class: 'plain changes' }, h('thead', {}, h('tr', {}, ['', 'Before', 'After', ''].map((x) => h('th', { scope: 'col' }, x)))),
          [...S.groupBy(got, (c) => c.to)].map(([to, cs]) => h('tbody', {}, h('tr', { class: 'rowhead' }, h('th', { colspan: 4, scope: 'rowgroup' }, `Set ${cs[0].from} to set ${to}`)),
            cs.slice(0, 4).map((c) => h('tr', {}, h('th', { scope: 'row' }, c.label), h('td', {}, say(c, c.was)),
              h('td', { class: c.tone ? `tone ${c.tone}${Math.abs(c.z) >= 2 ? 2 : 1}` : '' }, h('span', {}, say(c, c.now))),
              h('td', {}, c.rowsNow.length + c.rowsWas.length ? h('button', { type: 'button', class: 'linkbtn', 'aria-label': `Watch ${c.label} in sets ${c.from} and ${c.to}`, onclick: () => VB.watch([...c.rowsWas, ...c.rowsNow], `${t.name}: ${c.label.toLowerCase()}, sets ${c.from} and ${c.to}`) }, 'Watch') : null))))))) : h('p', { class: 'muted' }, 'Nothing changed by more than the usual ups and downs.'));
      };
      const other = m.teamA === team.id ? m.teamB : m.teamA;
      root.append(h('h2', { class: 'top-gap' }, 'What changed from set to set'), h('div', { class: 'maps' }, block(team.id), block(other)), VB.views.toneKey('their set before'),
        h('p', { class: 'muted small' }, 'Only changes that luck alone would not often make. With this many numbers a few still will be luck, so watch the clips before building on one.'));
    }
  };
})();
