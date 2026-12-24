/* Substitutions: the swaps a coach keeps making, when to expect them, and how the score moved. Half of the On court page. */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  let matchId = null;

  const list = (ns) => ns.map((n) => '#' + n).join(' and ');
  const sign = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
  const place = (w) => (w.serves ? `${'#' + w.who} comes up to serve` : w.spot === 4 ? `#${w.who} reaches the front row` : w.spot === 1 ? `#${w.who} is in position 1` : `#${w.who} is in position ${w.spot}`);

  // points: `VB.points.list` rows of the team, only those with a line-up.
  VB.views.subs = function subs(root, { points, team, play, minN }) {
    const got = VB.subs.patterns(points);
    const again = got.swaps.filter((x) => x.ins.length >= 2);
    const once = got.swaps.filter((x) => x.ins.length === 1);
    const total = got.used.reduce((n, x) => n + x.subs, 0);
    if (!got.swaps.length) return root.append(h('p', { class: 'blank-line' }, `${team.name} never changed the line-up during a set in this film.`));
    const rows = (x) => x.stints.flatMap((y) => y.rows);
    const about = (x) => `${list(x.on)} in for ${list(x.off)}`;

    root.append(h('p', { class: 'lede' }, `${ui.count(total, 'substitution')} in ${ui.count(got.used.length, 'set')}, read from the line-up of every rally. The libero’s swaps are not listed, because files leave them out. Click anything to watch it.`));

    /* What to expect */
    const tells = again.flatMap((x) => {
      const out = [];
      const one = (w, text, rs) => w && w.chances >= 2 && w.taken / w.chances >= 0.5 && out.push(ui.clickable(h('div', { class: 'tell' }, h('b', {}, text), h('span', {}, ` when ${place(w)} `), h('span', { class: 'tell-n' }, `${w.taken} of ${w.chances}`),
        h('small', {}, w.taken === w.chances ? 'Every time they got there' : `${ui.count(w.chances - w.taken, 'time')} they got there and left it alone`)), `${text} when ${place(w)}, ${w.taken} of ${w.chances} times. Watch.`, () => play(rs, `${text.toLowerCase()}, ${list(x.on)}`)));
      one(x.in, `${list(x.on)} come${x.on.length > 1 ? '' : 's'} in for ${list(x.off)}`, x.ins.map((b) => b.r));
      one(x.out, `${list(x.off)} come${x.off.length > 1 ? '' : 's'} back for ${list(x.on)}`, x.backs.map((b) => b.r));
      return out;
    });
    if (tells.length) root.append(h('section', {}, h('h2', {}, 'What to expect'), h('div', { class: 'tells' }, tells.slice(0, 9))));

    /* Set by set */
    const ms = [...new Set(got.sets.map((x) => x.m))];
    if (!ms.some((m) => m.id === matchId)) matchId = ms[ms.length - 1].id;
    const sets = got.used.filter((x) => x.m.id === matchId);
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'When they were in'), ms.length > 1 ? ui.select(ms.map((m) => ({ value: m.id, label: m.title })), matchId, (v) => { matchId = v; VB.app.render(); }, { 'aria-label': 'Match' }) : null),
      timeline(sets, got.swaps, play), h('div', { class: 'legend' }, [['up', 'They gained points'], ['down', 'They lost points'], ['even', 'Even']].map(([k, t]) => h('span', {}, h('i', { class: 'sw sub-' + k }), t)), h('span', { class: 'muted' }, 'The score is where it stood as they went in.'))));

    /* Every swap */
    const line = (x) => {
      const rs = rows(x);
      const won = rs.filter((r) => r.won).length;
      const net = 2 * won - rs.length;
      const w = x.in;
      return { label: `${list(x.on)} for ${list(x.off)}`, plain: true, n: rs.length, rows: rs, cells: [
        { text: String(x.ins.length), rows: x.ins.map((b) => b.r), say: 'going in' }, { text: String(x.backs.length), rows: x.backs.map((b) => b.r), say: 'coming back' },
        place(w), String(rs.length), `${won}–${rs.length - won}`, { text: sign(net), tone: VB.tone.rate(won, rs.length, points.filter((r) => r.won).length / points.length) }] };
    };
    root.append(h('section', {}, h('h2', {}, 'Swap by swap'), VB.views.sheet('Swap', ['Times in', 'Back', 'Usually when', 'Rallies in', 'Won–lost while in', 'Net'], again.map(line), play, minN, 'subs-table'), VB.views.toneKey('their share of all rallies'),
      once.length ? [h('h3', { class: 'subs-once' }, 'Once only'), h('ul', { class: 'subs-list' }, once.map((x) => { const y = x.stints[0]; return h('li', {}, ui.clickable(h('span', {}, h('b', {}, `${list(x.on)} for ${list(x.off)}`), ` set ${y.s.set} at ${y.own}–${y.opp}, ${sign(y.net)} in ${ui.count(y.rows.length, 'rally', 'rallies')}`), `${about(x)}, set ${y.s.set}. Watch.`, () => play(y.rows, about(x)))); }))] : null,
      h('p', { class: 'muted small' }, 'Points while they were in say how those stretches went, not that the swap caused it. For a fair look at one player, use With and without.')));
  };

  /* A row for each swap and set, with a bar from going in to coming out. */
  function timeline(sets, swaps, play) {
    const [W, L, TOP, ROW] = [1000, 178, 30, 26];
    const longest = Math.max(...sets.map((x) => x.rows.length));
    const X = (i) => L + (i / longest) * (W - L);
    const parts = [];
    let y = 0;
    for (const set of sets) {
      const mine = swaps.map((x) => ({ x, st: x.stints.filter((q) => q.s.rows === set.rows) })).filter((q) => q.st.length);
      const last = set.rows[set.rows.length - 1];
      const end = [last.own + (last.won ? 1 : 0), last.opp + (last.won ? 0 : 1)];
      parts.push(s('text', { x: 0, y: y + 19, class: 'sub-set' }, `Set ${set.set}`), s('text', { x: 58, y: y + 19, class: 'st-tick sub-after' }, `${end[0]}–${end[1]}, ${ui.count(set.subs, 'sub')}`), s('line', { x1: X(0), x2: X(set.rows.length), y1: y + 15, y2: y + 15, class: 'sub-axis' }));
      set.rows.forEach((r, i) => { const five = (r.own + (r.won ? 1 : 0)) % 5 === 0 && r.won; if (five) parts.push(s('text', { x: X(i + 1), y: y + 11, class: 'st-tick' }, `${r.own + 1}–${r.opp}`), s('line', { x1: X(i + 1), x2: X(i + 1), y1: y + 15, y2: y + TOP + mine.length * ROW, class: 'st-grid' })); });
      y += TOP;
      for (const { x, st } of mine) {
        parts.push(s('text', { x: 0, y: y + 16, class: 'sub-name' }, `${x.on.map((n) => '#' + n).join(' ')} for ${x.off.map((n) => '#' + n).join(' ')}`));
        for (const q of st) {
          const [a, b] = [X(q.i), X(q.i + q.rows.length)];
          const k = q.net > 0 ? 'up' : q.net < 0 ? 'down' : 'even';
          const g = s('g', { class: 'sub-bar ' + k }, s('rect', { x: a + 1, y: y + 2, width: Math.max(8, b - a - 2), height: ROW - 6, rx: 3 }));
          if (b - a > 30) g.append(s('text', { x: (a + b) / 2, y: y + 16.5 }, b - a > 88 ? `${q.own}–${q.opp} · ${q.net ? sign(q.net) : 'even'}` : sign(q.net)));
          const name = `${list(x.on)} in for ${list(x.off)}`;
          ui.tip(g, () => [h('strong', {}, name), h('div', {}, `In at ${q.own}–${q.opp}, for ${ui.count(q.rows.length, 'rally', 'rallies')}`), h('div', {}, `Won ${q.won}, lost ${q.lost}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
          parts.push(ui.clickable(g, `Set ${set.set}, ${name} at ${q.own}–${q.opp}, ${sign(q.net)}. Watch.`, () => play(q.rows, `${name}, set ${set.set} at ${q.own}–${q.opp}`)));
        }
        y += ROW;
      }
      y += 16;
    }
    return h('div', { class: 'tablewrap' }, s('svg', { viewBox: `0 0 ${W} ${y - 8}`, class: 'subs-map', role: 'group', 'aria-label': 'When each swap was on the floor, set by set' }, ...parts));
  }
})();
