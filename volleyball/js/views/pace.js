/* Serve speed: how fast each server's ball gets there, whether faster earns more, and how each passer does with less time. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const S = VB.stats;
  const T = VB.touches;
  const P = VB.pace;

  const mark = (r) => (r.ace ? 'kill' : r.pass != null && r.pass <= 1 ? 'blocked' : 'dug');
  const did = (r) => (r.ace ? 'Ace' : `${r.pass} pass`);

  // serves: this team's. faced: the serves at this team. all: every serve in the film, which says what a pass is worth.
  VB.views.servePace = function servePace(root, { serves, faced, all, team, play, minN }) {
    const [mine, theirs] = [P.timed(serves), P.timed(faced)];
    if (!mine.length && !theirs.length) {
      return root.append(h('div', { class: 'blank-state' }, h('h2', {}, 'No serve times in this film'),
        h('p', {}, 'Serve speed needs times to a fraction of a second. They are in the .xml: a .dvw alone only has whole seconds. Find all missing on the Matches page adds the .xml to matches you already have. Touches you tag yourself have them too.')));
    }
    const { secs } = VB.views;
    const mphOf = (v) => (v == null ? '–' : `${Math.round(v)} mph`);
    const paced = mine.filter((r) => r.mph != null);
    const bands = P.bands([...mine, ...theirs]);
    const poor = (rs) => rs.filter((r) => r.pass != null && r.pass <= 1);
    const share = (rs) => (rs.length ? S.pct(poor(rs).length / rs.length) : '–');
    const fastest = [...paced].sort((a, b) => b.mph - a.mph)[0];
    const live = serves.filter((r) => !r.err).length;
    const usual = P.avg(paced);
    const facedMph = P.avg(theirs);

    root.append(h('p', { class: 'lede' }, `How fast serves get there, calculated from the times and spots in the stats file, not from radar. ${mine.length} of ${team.name}’s ${live} serves in play are timed. Click anything to watch it.`),
      VB.views.numbers([
        ['Average serve', mphOf(usual), `on ${paced.length}`, paced, paced.length],
        ['Fastest', fastest ? mphOf(fastest.mph) : '–', fastest ? `${VB.app.who(fastest.num)}, ${did(fastest).toLowerCase()}` : '', fastest ? [fastest] : [], null],
        ['Time to the pass', mine.length ? secs(T.quantile(mine.map((r) => r.sec), 0.5)) : '–', 'middle serve', mine, mine.length],
        ['Serves they faced', mphOf(facedMph), `on ${theirs.length}`, theirs, theirs.length],
        ...(bands && mine.some(bands[0].has) ? [['Poor passes, quickest', share(mine.filter(bands[0].has)), `${share(mine.filter(bands[2].has))} on the slowest`, poor(mine.filter(bands[0].has)), mine.filter(bands[0].has).length]] : []),
      ], play, minN));

    const W = VB.risk.worths(all);
    const sd = VB.risk.table(serves, all).sd;
    const by = S.mix(mine, (r) => r.num).map((m) => ({ ...m, avg: P.avg(m.rows) })).filter((m) => m.avg != null);
    const lines = by.map((m) => {
      const half = P.halves(m.rows, W);
      const [f, w] = half ? half.worth : [];
      const top = m.rows.filter((r) => r.mph != null).sort((a, b) => b.mph - a.mph)[0];
      const pass = m.rows.filter((r) => r.pass != null).map((r) => r.pass);
      return { label: VB.app.who(m.id), n: m.n, rows: m.rows, avg: m.avg, cells: [String(m.n), { text: mphOf(m.avg), tone: '' }, { text: mphOf(top.mph), rows: [top], say: 'fastest serve' }, secs(T.quantile(m.rows.map((r) => r.sec), 0.5)),
        { text: VB.views.avg(T.passAvg(m.rows)), tone: VB.tone.mean(pass, mine.filter((r) => r.num !== m.id && r.pass != null).map((r) => r.pass), true) },
        half ? { text: S.pct(f), rows: half.fast, say: 'faster serves' } : '–', half ? { text: S.pct(w), rows: half.slow, say: 'slower serves' } : '–',
        half ? { text: Math.abs(f - w) < 0.005 ? 'same' : `${f > w ? '+' : '−'}${Math.abs(Math.round((f - w) * 100))}`, tone: VB.tone.grade((f - w) / (sd * Math.sqrt(1 / half.fast.length + 1 / half.slow.length))) } : '–'] };
    }).sort((a, b) => b.avg - a.avg);
    if (lines.length) {
      root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Every serve')),
        VB.views.strip([...by].sort((a, b) => b.avg - a.avg).map((m) => ({ label: `#${m.id}`, name: VB.app.who(m.id), rows: m.rows.filter((r) => r.mph != null), avg: m.avg })), {
          title: 'Every serve by speed', value: (r) => r.mph, step: 5, tick: (v) => String(v), unit: ' mph', text: (v) => mphOf(v), color: () => 'var(--team, var(--accent))', mark, play,
          tip: (r) => [`${did(r)}${r.passer ? `, #${r.passer} passing` : ''}`, `${r.sec.toFixed(2)} s to the pass, ${r.type.toLowerCase()}`, `Set ${r.set}, ${r.own}–${r.opp}`],
        }), VB.views.markKey([['kill', 'Ace'], ['blocked', '0 or 1 pass'], ['dug', '2 or 3 pass']])));
      root.append(h('section', {}, h('h2', {}, 'Server by server'), VB.views.sheet('Server', ['Timed', 'Average', 'Fastest', 'Time to the pass', 'Pass allowed', 'Earned, faster half', 'Earned, slower half', 'Points apart'], lines, play, minN, 'pace-table'), VB.views.toneKey('their other servers, or their own slower half'),
        h('p', { class: 'muted small' }, 'Earned: how often the serving side wins the point after a pass like the one it forced. A server needs 12 timed serves to be split in halves. Misses have no pass, so they are not timed: weigh them on Serve risk.')));
    }

    if (theirs.length && bands) {
      const cols = bands.map((b) => theirs.filter(b.has));
      const avgOf = (rs) => T.passAvg(rs);
      const cell = (rs, base) => { const g = rs.filter((r) => r.pass != null); return g.length ? { text: `${VB.views.avg(avgOf(g))} (${g.length})`, rows: g, tone: g.length >= 4 ? VB.tone.mean(g.map((r) => r.pass), base.map((r) => r.pass)) : '' } : '·'; };
      const row = (label, rs, team_) => {
        const parts = bands.map((b) => rs.filter(b.has));
        const [q, w] = [parts[0], parts[2]].map((x) => x.filter((r) => r.pass != null));
        const gap = q.length >= 4 && w.length >= 4 ? avgOf(q) - avgOf(w) : null;
        return { label, n: rs.length, rows: rs, cells: [String(rs.length), secs(T.quantile(rs.map((r) => r.sec), 0.5)), ...parts.map((x, i) => (team_ ? cell(x, []) : cell(x, cols[i].filter((r) => !rs.includes(r) && r.pass != null)))),
          gap == null ? '–' : { text: Math.abs(gap) < 0.05 ? 'same' : `${gap > 0 ? '+' : '−'}${Math.abs(gap).toFixed(1)}`, tone: VB.tone.mean(q.map((r) => r.pass), w.map((r) => r.pass)) }] };
      };
      root.append(h('section', {}, h('h2', {}, 'Passing with less time'),
        VB.views.sheet('Passer', ['Passes', 'Middle time', ...bands.map((b) => b.label), 'Quick against slow'], [row(`All of ${team.name}`, theirs, true), ...S.mix(theirs.filter((r) => r.passer), (r) => r.passer).map((m) => row(VB.app.who(m.id), m.rows))], play, minN, 'pace-pass'),
        VB.views.toneKey('teammates with the same time, or against their own passes with more time'),
        h('p', { class: 'muted small' }, `Pass average, with the number of passes. The time runs from the serve to the pass, so a short serve is quick too, whatever its speed. The edges split all the serves in this film into three parts. `)));
    }
    root.append(h('p', { class: 'muted small' }, 'These are averages over the ball’s whole way. A radar gun reads it as it leaves the hand, which is faster, so do not mix the two. One serve can be a few miles an hour off, because it is only as exact as the times and spots in the file. Averages are steadier.'));
  };
})();
