/* Best option: who scores in each rotation and on each pass. A tab of the Setter page. The numbers come from core/options.js. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const S = VB.stats;
  const O = VB.options;
  const ROTS = [1, 6, 5, 4, 3, 2];
  const COLS = [[null, 'Any pass'], ['3', '3 pass'], ['2', '2 pass'], ['1', '0 or 1 pass']];
  const ask = { rot: 1, pass: '' };

  // rows: a team's attacks. order: the match ids, oldest first.
  VB.views.bestOption = function bestOption(all, { subject, play, minN, order }) {
    const rows = O.usable(all);
    const T = O.test(rows, order);
    const M = T.ok ? O.train(rows) : null;
    const who = VB.app.who;
    const score = (rs) => { const k = S.summary(rs).k; return rs.length >= minN ? `${S.pct(k / rs.length)} (${k} of ${rs.length})` : `${k} of ${rs.length}`; };
    const spot = (rot, p) => `rotation ${rot}${p ? `, ${COLS.find(([id]) => id === p)[1]}` : ''}`;
    const parts = (n) => ui.count(n, T.by === 'match' ? 'match' : 'set', T.by === 'match' ? 'matches' : 'sets');
    const what = 'Kills out of every ball they hit, by rotation and pass.';

    const verdict = T.ok
      ? h('p', { class: 'fc-test' }, h('b', {}, 'This holds up. '), `Each ${T.by} was called using only the ${T.by === 'match' ? 'matches' : 'sets'} before it. The hitters named scored on ${S.pct(T.namedK / T.named)} of ${T.named} swings, everyone else on ${S.pct(T.restK / T.rest)} of ${T.rest}. So the order here is by what to expect next time. A block will adjust if the ball always goes to the same hitter.`)
      : h('p', { class: 'fc-test' }, h('b', {}, 'What happened, not a plan yet. '), T.few
        ? `${T.by === 'match' ? 'These matches are' : 'One match is'} too little to say who will score next time in one rotation. ${T.by === 'match' ? 'Add more film' : 'With a few more matches'} and the page tests whether it can.`
        : `Tested on ${T.named + T.rest} swings, each ${T.by} called using only the ones before it: the hitters named scored on ${S.pct(T.namedK / T.named)}, everyone else on ${S.pct(T.restK / T.rest)}. ${T.ahead > 0 ? 'That gap could be luck.' : 'That is no better.'} It is tried again whenever you add film.`);

    const cell = (rot, p) => {
      const R = O.rank(rows, rot, p, M);
      if (!R.best) return h('td', { class: 'best none' }, h('span', { class: 'muted' }, !R.n ? '·' : R.n < 8 ? `${ui.count(R.n, 'swing')}, too few` : R.k ? `${R.k} of ${R.n}, spread around` : `No kills in ${R.n} swings`));
      const { best, most } = R;
      const rest = rows.filter((r) => r.num !== best.num && (p == null || O.group(r.pass) === p));
      const tone = best.n >= minN && rest.length >= minN ? VB.views.hitTone.kill(best.rows, rest) : '';
      const line = (x, body, cls) => ui.clickable(h('div', { class: cls }, body), `${who(x.num)}, ${spot(rot, p)}, ${S.summary(x.rows).k} kills on ${x.n} swings. Watch.`, () => play(x.rows, `${who(x.num)}, ${spot(rot, p)}`));
      return h('td', { class: 'best' }, line(best, [VB.views.named(who(best.num)), h('b', { class: tone ? 'tone ' + tone : '' }, score(best.rows))], 'best-top'),
        most.num === best.num ? null : line(most, h('small', {}, `Set most: #${most.num}, ${score(most.rows)}`), 'best-most'));
    };
    const grid = h('div', { class: 'tablewrap' }, h('table', { class: 'plain bests' },
      h('thead', {}, h('tr', {}, h('th'), COLS.map(([, label]) => h('th', { scope: 'col' }, label)))),
      h('tbody', {}, ROTS.map((rot) => { const rs = rows.filter((r) => r.rot === rot); return h('tr', {}, rs.length ? ui.clickable(h('th', { scope: 'row' }, `Rotation ${rot}`, h('small', {}, ui.count(rs.length, 'swing'))), `Rotation ${rot}. Watch ${rs.length}.`, () => play(rs, `rotation ${rot}`)) : h('th', { scope: 'row' }, `Rotation ${rot}`), COLS.map(([p]) => cell(rot, p))); }))));

    /* One spot up close: every hitter and set used there. */
    const p = ask.pass || null;
    const there = rows.filter((r) => r.rot === ask.rot && (!p || O.group(r.pass) === p));
    const list = [...S.groupBy(there, (r) => `${r.num}|${r.type}`)].map(([, rs]) => ({ num: rs[0].num, type: rs[0].type, rows: rs, q: S.summary(rs), expect: M ? M.expect(rs[0].num, ask.rot, p) : 0 }));
    const base = S.summary(rows).killPct;
    const worth = (x) => (M ? x.expect : (x.q.k + 4 * base) / (x.rows.length + 4));
    const thin = (x) => x.rows.length < O.LEAST;
    list.sort((a, b) => thin(a) - thin(b) || worth(b) - worth(a) || b.rows.length - a.rows.length);
    const pick = (key, opts, label) => h('div', { class: 'fc-ask' }, h('span', {}, label), ui.segmented(opts, ask[key], (v) => { ask[key] = v; VB.app.render(); }, label));
    const close = h('section', {}, h('h2', {}, 'One spot up close'),
      h('div', { class: 'best-ask' }, pick('rot', ROTS.map((n) => ({ value: n, label: String(n) })), 'Rotation'), pick('pass', COLS.map(([id, label]) => ({ value: id || '', label: id ? label.replace(' pass', '') : 'Any' })), 'Pass')),
      there.length ? h('div', { class: 'tablewrap' }, h('table', { class: 'plain best-list' },
        h('thead', {}, h('tr', {}, ['Hitter', 'Set', 'Swings', 'Share', 'Kills', 'Errors', 'Eff', M ? 'Expect' : null].filter(Boolean).map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, list.map((x) => ui.clickable(h('tr', { class: thin(x) ? 'small-n' : '' }, h('th', { scope: 'row' }, VB.views.named(who(x.num))), h('td', {}, h('i', { class: 'sw', style: { background: VB.laneColor(VB.views.laneOf(x.rows)) } }), VB.setName(x.type)), h('td', {}, String(x.rows.length)), h('td', {}, S.pct(x.rows.length / there.length)), h('td', {}, String(x.q.k)), h('td', {}, String(x.q.errs)), h('td', {}, S.eff(x.q.eff)), M ? h('td', {}, `${S.pct(x.expect)}`) : null),
          `${who(x.num)}, ${VB.setName(x.type)}, ${x.q.k} kills on ${x.rows.length} swings. Watch.`, () => play(x.rows, `${who(x.num)}, ${VB.setName(x.type)}, ${spot(ask.rot, p)}`))))))
        : h('p', { class: 'muted' }, 'No swings there in this film.'),
      h('p', { class: 'muted small' }, M ? 'Expect is a kill rate: the hitter’s own, moved toward this rotation and pass as far as their swings there earn. Errors include balls that were blocked.' : `Hitters with fewer than ${O.LEAST} swings on a set are faded. Errors include balls that were blocked.`));

    return h('div', {}, h('p', { class: 'lede' }, `Who scores for ${subject} in each spot: who to set, or who to stop. ${what} Click anything to watch it.`), verdict,
      h('section', {}, h('h2', {}, 'By rotation and pass'), grid, VB.views.toneKey('the rest of the team on those passes'),
        h('p', { class: 'muted small' }, `A hitter needs ${O.LEAST} swings in a spot to be named. A pass is the pass or dig before the set. “Set most” is who the setter went to most often there, when that is someone else.`)),
      close);
  };
})();
