/* Serve risk: what each server's serve earns, how many misses that pays for, and who has room either way. */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  const S = VB.stats;
  const SAY = { more: 'Can go harder', less: 'Ease off or aim safer', even: 'About right' };

  VB.views.serveRisk = function serveRisk(root, { rows, all, team, play, minN }) {
    const R = VB.risk;
    const t = R.table(rows, all);
    const lines = t.lines.filter((l) => l.num);
    const big = lines.filter((l) => l.n >= minN && l.in_ != null);
    const count = (k) => big.filter((l) => l.say === k);
    const names = (ls) => ls.map((l) => VB.app.who(l.num)).join(', ');
    root.append(h('p', { class: 'lede' }, `A serve that misses is a lost point. A tougher serve that goes in wins more of them. This puts the two together for ${team.name}'s ${rows.length} serves.`));
    root.append(h('div', { class: 'maps risk' },
      h('section', {}, h('h2', {}, 'Misses against what the serve earns'), chart(big, t, play),
        h('p', { class: 'muted small' }, `Every spot on the curve earns as much as ${team.name}'s average serve, ${S.pct(t.team)} of points. Above it, the serve is worth its misses. Bigger circles are more serves. Servers with fewer than ${minN} are not drawn.`)),
      h('section', {}, h('h2', {}, 'Who should change'),
        ['more', 'less', 'even'].map((k) => (count(k).length ? h('p', { class: 'risk-say ' + k }, h('b', {}, SAY[k]), h('span', {}, names(count(k)))) : null)),
        !count('more').length && !count('less').length ? h('p', { class: 'muted' }, 'Nobody stands out clearly. More film would tell them apart.') : null,
        h('h3', { class: 'risk-worth' }, 'What a serve in play is worth'),
        h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ['Pass it forces', 'Server\'s side won'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, [0, 1, 2, 3].map((p) => h('tr', {}, h('th', { scope: 'row' }, `${p} pass`), h('td', {}, S.pct(t.W[p])))))),
        h('p', { class: 'muted small' }, `From ${ui.count(t.W.n, 'serve')} by both sides, evened out a little where there are few. An ace counts 100%, a miss 0%.`))));
    root.append(h('section', {}, h('h2', {}, 'Server by server'), VB.views.sheet('Server', ['Serves', 'Missed', 'Can afford', 'Aces', 'Earned when in', 'Earned, misses included', 'So'], lines.map((l) => ({
      label: VB.app.who(l.num), n: l.n, rows: l.rows,
      cells: [String(l.n), { text: `${S.pct(l.miss)} (${l.misses.length})`, rows: l.misses, say: 'missed serves' }, l.in_ ? S.pct(l.afford) : '–', { text: String(l.aces.length), rows: l.aces, say: 'aces' }, S.pct(l.in_),
        { text: S.pct(l.per), tone: VB.tone.grade(l.z) }, l.n < minN ? 'Too few serves' : SAY[l.say]],
    })), play, minN, 'risk-table'), VB.views.toneKey('their average server'),
    h('p', { class: 'muted small' }, 'Can afford: the share this server could miss and still earn what the average serve here does, if the ones that go in stay as tough. Going harder usually costs some of both, so try it in practice first.')));

    const paces = lines.map((l) => ({ l, p: R.pace(l.rows, t.W) })).filter((x) => x.p);
    if (paces.length) {
      root.append(h('section', {}, h('h2', {}, 'Does a quicker serve earn more?'), VB.views.sheet('Server', ['Middle time to the pass', 'Earned, quicker half', 'Earned, slower half', 'Points apart'], paces.map(({ l, p }) => ({
        label: VB.app.who(l.num), n: Math.min(p.quick.length, p.slow.length) * 2, rows: [...p.quick, ...p.slow],
        cells: [VB.views.secs(p.mid), { text: S.pct(p.worth[0]), rows: p.quick, say: 'quicker serves' }, { text: S.pct(p.worth[1]), rows: p.slow, say: 'slower serves' },
          { text: `${p.worth[0] >= p.worth[1] ? '+' : '−'}${Math.abs(Math.round((p.worth[0] - p.worth[1]) * 100))}`, tone: VB.tone.grade((p.worth[0] - p.worth[1]) / (t.sd * Math.sqrt(1 / p.quick.length + 1 / p.slow.length))) }],
      })), play, minN), h('p', { class: 'muted small' }, 'Serves that went in, split at that server\'s middle time. The clock runs from the serve to the pass, so a short serve is quick too. Misses are not timed.')));
    }
  };

  // Missed serves across, what the ones in play earn up, with the curve where the two cancel out.
  function chart(lines, t, play) {
    const [W, H, L, R, U, D] = [520, 340, 66, 14, 12, 40];
    if (!lines.length) return h('p', { class: 'muted' }, 'No server has enough serves yet.');
    const xm = Math.max(0.3, Math.ceil((Math.max(...lines.map((l) => l.miss)) + 0.04) * 10) / 10);
    const ys = [...lines.map((l) => l.in_), t.team, Math.min(1, t.team / (1 - xm))];
    const y0 = Math.floor((Math.min(...ys) - 0.03) * 10) / 10;
    const y1 = Math.min(1, Math.ceil((Math.max(...ys) + 0.03) * 10) / 10);
    const px = (v) => L + 22 + ((W - L - R - 22) * v) / xm;
    const py = (v) => U + ((H - U - D) * (y1 - v)) / (y1 - y0);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'riskplot', role: 'group', 'aria-label': 'Servers by misses and by what their serve earns when it goes in' });
    for (let v = 0; v <= xm + 1e-6; v += 0.1) svg.append(s('line', { x1: px(v), x2: px(v), y1: U, y2: H - D, class: 'st-grid' }), s('text', { x: px(v), y: H - D + 16, class: 'st-tick' }, S.pct(v)));
    for (let v = y0; v <= y1 + 1e-6; v += 0.1) svg.append(s('line', { x1: L, x2: W - R, y1: py(v), y2: py(v), class: 'st-grid' }), s('text', { x: L - 6, y: py(v) + 4, class: 'st-tick wp-y' }, S.pct(v)));
    svg.append(s('text', { x: (L + W - R) / 2, y: H - 4, class: 'st-tick' }, 'Serves missed'), s('text', { x: 12, y: (U + H - D) / 2, class: 'st-tick', transform: `rotate(-90 12 ${(U + H - D) / 2})` }, 'Points earned when it goes in'));
    const curve = [];
    for (let v = 0; v <= xm + 1e-6; v += xm / 40) { const y = t.team / (1 - v); if (y <= y1) curve.push([px(v), py(y)]); }
    svg.append(s('path', { d: `M${curve.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}`, class: 'risk-curve' }));
    const most = Math.max(...lines.map((l) => l.n));
    for (const l of [...lines].sort((a, b) => b.n - a.n)) {
      const r = 11 + 9 * Math.sqrt(l.n / most);
      const g = s('g', { class: 'risk-dot ' + l.say }, s('circle', { cx: px(l.miss), cy: py(l.in_), r }), s('text', { x: px(l.miss), y: py(l.in_) + 5.5 }, l.num));
      ui.tip(g, () => [h('strong', {}, VB.app.who(l.num)), h('div', {}, `Missed ${S.pct(l.miss)}, can afford ${S.pct(l.afford)}`), h('div', {}, `Earns ${S.pct(l.in_)} when it goes in`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      svg.append(ui.clickable(g, `${VB.app.who(l.num)}: misses ${S.pct(l.miss)}, can afford ${S.pct(l.afford)}. Watch.`, () => play(l.rows, VB.app.who(l.num))));
    }
    return svg;
  }
})();
