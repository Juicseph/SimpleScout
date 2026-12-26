/* Approach timing on a hitter's page: when they leave against the set, and how steady it is. From marks a coach made on film. */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  const P = VB.approach;
  const S = VB.stats;
  const SHOWN = 24;
  const sec = (n) => Math.abs(n).toFixed(2);
  const leaves = (n) => (Math.abs(n) < 0.015 ? 'as the ball is set' : `${sec(n)} s ${n < 0 ? 'before' : 'after'} the set`);

  /* One line per run, with the set at 0. */
  function strip(g, play) {
    const runs = g.runs.slice(-SHOWN);
    const lo = Math.floor(Math.min(-0.2, ...runs.map((r) => r.k.leave)) * 5 - 0.3) / 5;
    const hi = Math.ceil(Math.max(...runs.map((r) => r.k.hit)) * 5 + 0.2) / 5;
    const [W, L, R, T, LH] = [640, 86, 84, 26, 17];
    const x = (t) => L + ((t - lo) / (hi - lo)) * (W - L - R);
    const H = T + runs.length * LH + 26;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'runs', role: 'group', 'aria-label': `Runs on ${VB.setName(g.type)}, timed from the set` });
    const end = T + runs.length * LH + 3;
    if (g.runs.length >= P.LEAST) svg.append(s('rect', { x: x(g.usual - P.LATE), y: T - 4, width: x(g.usual + P.LATE) - x(g.usual - P.LATE), height: end - T + 4, class: 'run-usual' }));
    for (let t = Math.ceil(lo * 5) / 5; t <= hi + 0.001; t += 0.2) if (Math.abs(t) > 0.01) svg.append(s('text', { x: x(t), y: end + 16, class: 'run-tick' }, `${t < 0 ? '−' : '+'}${Math.abs(t).toFixed(1)}`));
    svg.append(s('line', { x1: x(0), x2: x(0), y1: T - 6, y2: end, class: 'run-set' }), s('text', { x: x(0), y: T - 12, class: 'run-lab' }, 'Set'));
    runs.forEach((r, i) => {
      const y = T + i * LH + LH / 2;
      const off = r.when === 'early' || r.when === 'late';
      const row = s('g', { class: `run ${off ? 'off' : ''}` }, s('rect', { x: 0, y: y - LH / 2, width: W, height: LH, class: 'run-hit' }),
        s('text', { x: L - 12, y: y + 4, class: 'run-when' }, `S${r.set} ${r.own}–${r.opp}`),
        s('line', { x1: x(r.k.leave), x2: x(r.k.plant), y1: y, y2: y, class: 'run-line' }),
        s('line', { x1: x(r.k.plant), x2: x(r.k.jump), y1: y, y2: y, class: 'run-plant' }),
        s('line', { x1: x(r.k.jump), x2: x(r.k.hit), y1: y, y2: y, class: 'run-air' }),
        s('circle', { cx: x(r.k.leave), cy: y, r: 4.5, class: 'run-dot' }), VB.court.landMark([x(r.k.hit), y], r.result, 4),
        off ? s('text', { x: W - R + 14, y: y + 4, class: 'run-off' }, `${r.when} ${sec(r.off)}`) : null);
      svg.append(ui.clickable(row, `${VB.court.describe(r)}. Left ${leaves(r.k.leave)}${off ? `, ${r.when}` : ''}. Watch.`, () => play([r], VB.court.describe(r))));
    });
    return svg;
  }

  function group(g, play) {
    const n = g.runs.length;
    const few = n < P.LEAST;
    const [early, late, on] = ['early', 'late', 'on'].map((w) => g.runs.filter((r) => r.when === w));
    const off = [...early, ...late].sort(S.order);
    const kills = (rs) => rs.filter((r) => r.result === 'kill').length;
    const poor = late.filter((r) => r.pass != null && r.pass <= 1);
    const say = [];
    const part = (rs, text, name) => (rs.length ? ui.clickable(h('button', { type: 'button', class: 'linkbtn' }, text), `${text}. Watch.`, () => play(rs, name)) : text);
    if (!few) say.push(h('p', {}, h('b', {}, `Usually leaves ${leaves(g.usual)}`), `, give or take ${sec(g.leave.spread)} s. `, part(late, `${late.length} late`, `${VB.setName(g.type)}, late`), ' and ', part(early, `${early.length} early`, `${VB.setName(g.type)}, early`), ` out of ${n}.`));
    if (late.length >= 3 && poor.length >= late.length * 0.6) say.push(h('p', {}, `${poor.length} of the ${late.length} late ones came on a 0 or 1 pass.`));
    if (off.length >= P.LEAST && on.length >= P.LEAST) say.push(h('p', {}, `Kills: ${kills(on)} of ${on.length} on time, ${kills(off)} of ${off.length} early or late.`));
    const matches = S.mix(g.runs, (r) => r.m.id).filter((m) => m.n >= P.LEAST);
    const byMatch = matches.length > 1 ? h('div', { class: 'tablewrap' }, h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ['Match', 'Runs', 'Leaves', 'Varies by'].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, matches.sort((a, b) => (a.rows[0].m.date < b.rows[0].m.date ? -1 : 1)).map((m) => { const k = P.groups(m.rows)[0]; return ui.clickable(h('tr', {}, h('th', { scope: 'row' }, m.rows[0].m.title), h('td', {}, String(m.n)), h('td', {}, `${k.usual < 0 ? '−' : '+'}${sec(k.usual)} s`), h('td', {}, `${sec(k.leave.spread)} s`)), `${m.rows[0].m.title}. Watch.`, () => play(m.rows, m.rows[0].m.title)); })))) : null;
    return h('div', { class: 'run-group' }, h('h4', {}, VB.setName(g.type), h('small', {}, ui.count(n, 'run'))), few ? h('p', { class: 'muted small' }, `Mark ${P.LEAST - n} more to see what is usual on this set.`) : say, strip(g, play), n > SHOWN ? h('p', { class: 'muted small' }, `The latest ${SHOWN} are drawn.`) : null, byMatch);
  }

  // again: draws the page once more, after new marks.
  VB.views.approachTiming = function approachTiming({ rows, title, play, again }) {
    const can = rows.filter((r) => r.a.videoId && Number.isFinite(r.a.t) && r.type !== 'Dump');
    if (!can.length) return null;
    const groups = P.groups(can);
    const mark = () => VB.markSteps(can, { title, closed: again });
    return h('section', { class: 'approach' }, h('div', { class: 'sec-head' }, h('h3', {}, 'Approach timing'), h('button', { type: 'button', class: 'btn small no-print', onclick: mark }, groups.length ? 'Mark more runs' : 'Mark runs on film')),
      groups.length ? [h('div', { class: 'run-groups' }, groups.map((g) => group(g, play))),
        h('p', { class: 'muted small run-key' }, h('span', {}, h('i', { class: 'k-dot' }), 'first step'), h('span', {}, h('i', { class: 'k-plant' }), 'feet down to takeoff'), h('span', {}, h('i', { class: 'k-air' }), 'in the air, to contact'), h('span', {}, h('i', { class: 'k-usual' }), `their usual, within ${P.LATE} s`)),
        h('p', { class: 'muted small' }, 'Marked by eye on film, so good to about one frame, 0.03 s.')]
        : h('p', { class: 'muted' }, 'Mark the set, the first step, the plant and the takeoff on film. Then see whether this hitter leaves early or late, and how steady it is. About ten seconds a swing.'));
  };
})();
