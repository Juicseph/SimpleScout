/* What comes next: a tab of the Tendencies page. The numbers come from core/next.js. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const S = VB.stats;
  const N = VB.next;

  VB.views.tendencyTabs = (on) => h('nav', { class: 'tabs', 'aria-label': 'Tendency reports' }, [['cuts', '#/tendencies', 'By situation'], ['next', '#/tendencies/next', 'What comes next']].map(([id, href, label]) => h('a', { href, class: on === id ? 'on' : '', 'aria-current': on === id ? 'page' : null }, label)));

  // team: every attack of the team. who: one hitter, or ''. bar(rows, label): the shot mix, as on the other tab.
  VB.views.whatNext = function whatNext(team, { who, title, play, minN, bar }) {
    const rows = team.filter((r) => r.type !== 'Dump' && r.num);
    const mine = who ? rows.filter((r) => r.num === who) : rows;
    const next = N.hitters(mine);
    const total = next.reduce((n, a) => n + a.n, 0);
    if (!total) return h('p', { class: 'blank-line' }, 'Needs a hitter with two swings or more in one match.');
    const usual = (x) => (x.due == null || !x.n ? null : h('small', { class: 'usual' }, `usual ${S.pct(x.due / x.n)}`));
    const against = (x, say) => (x.n ? { text: [S.pct(x.k / x.n), usual(x)], rows: x.rows, say } : '–');
    const count = (x, say) => (x.n ? { text: [`${x.k} of ${x.n}`, usual(x)], rows: x.rows, say } : '–');
    const line = (a) => ({ label: a.label, plain: true, n: a.n, rows: a.rows, cells: [String(a.n), bar(a.rows, a.label), against(a.does.off, 'tip or roll'), against(a.again, 'the same shot again'), against(a.does.kill, 'kills'), against(a.does.lost, 'errors and blocks')] });

    const hitters = S.mix(rows, (r) => r.num).filter((m) => m.n >= 4);
    const goes = who
      // One hitter: who the ball goes to after their swing.
      ? VB.views.sheet('Next set goes to', N.SETS.map((a) => a.label), hitters.map((m) => {
        const to = N.setter(rows, { from: who, to: m.id });
        return { label: VB.app.who(m.id), hint: m.id === who ? 'again' : null, n: Math.max(...to.map((a) => a.n)), rows: to.flatMap((a) => a.rows), cells: to.map((a) => count(a, a.label.toLowerCase())) };
      }), play, minN, 'nexts')
      : VB.views.sheet('Hitter', N.SETS.map((a) => a.label), hitters.map((m) => {
        const to = N.setter(rows, { from: m.id });
        return { label: VB.app.who(m.id), n: to.reduce((n, a) => n + a.n, 0), rows: to.flatMap((a) => a.rows), cells: to.map((a) => count(a, `${a.label.toLowerCase()}, set again`)) };
      }), play, minN, 'nexts');
    const back = N.setter(rows, { from: who }).filter((a) => a.n);
    const found = N.stands(rows, { from: who, name: VB.app.who }).slice(0, 6);
    const tell = (t) => ui.clickable(h('div', { class: 'tell' }, h('b', {}, t.cond), h('span', {}, `, ${t.outcome} `), h('span', { class: 'tell-n' }, `${t.k} of ${t.n}`),
      h('small', {}, `${S.pct(t.k / t.n)}, usual ${S.pct(t.base)}`, Math.abs(t.z) < N.LUCK ? h('em', { class: 'flag' }, 'could be luck') : null)), `${t.cond}, ${t.outcome}, ${t.k} of ${t.n}. Watch.`, () => t.rows.length && play(t.rows, `${t.cond.toLowerCase()}, ${t.outcome}`));

    return h('div', {},
      h('p', { class: 'lede' }, `What ${who ? title : `${title}’s hitters`} did on the next swing, and whether the next set went back to ${who ? 'them' : 'the same hitter'}. ${ui.count(total, 'next swing')} in this film. Click anything to watch it.`),
      h('section', {}, h('h2', {}, 'What stands out'), found.length ? h('div', { class: 'tells' }, found.map(tell)) : h('p', { class: 'blank-line' }, 'Nothing yet. What came next was close to what they usually do, so what differs below may be luck. More film makes this surer.')),
      h('section', {}, h('h2', {}, 'The hitter’s next swing'), VB.views.sheet('Last swing', ['Next swings', 'Shot', 'Tip or roll', 'Same shot again', 'Kill %', 'Error or blocked'], next.filter((a) => a.n).map(line), play, minN, 'nextswing'),
        h('div', { class: 'legend' }, VB.SHOT_GROUPS.filter((g) => mine.some((r) => r.shotGroup === g.id)).map((g) => h('span', {}, h('i', { class: 'sw', style: { background: g.color } }), g.label))),
        h('p', { class: 'muted small' }, who ? 'Usual is what this hitter does over the whole match. ' : 'Usual is what the same hitters do over the whole match, so a hitter who always tips does not count as a change. ', 'Same shot again leaves out swings with no direction noted.')),
      h('section', {}, h('h2', {}, who ? 'Who gets the next set' : 'Does the next set go back to them?'),
        who ? null : h('div', { class: 'tells' }, back.map((a) => ui.clickable(h('div', { class: 'tell' }, h('b', {}, a.label), h('span', {}, ' same hitter next '), h('span', { class: 'tell-n' }, `${a.k} of ${a.n}`), h('small', {}, `${S.pct(a.k / a.n)}, usual ${S.pct(a.due / a.n)}`, a.n < minN ? h('em', { class: 'flag' }, 'small sample') : null)), `${a.label}, same hitter next ${a.k} of ${a.n}. Watch.`, () => a.rows.length && play(a.rows, `${a.label.toLowerCase()}, back to the same hitter`)))),
        goes, h('p', { class: 'muted small' }, 'The team’s next set, in the same set of the match. Usual is how often that hitter is set in the same rotation, so a hitter who just went to the back row does not count as passed over. Setter attacks are left out.')));
  };
})();
