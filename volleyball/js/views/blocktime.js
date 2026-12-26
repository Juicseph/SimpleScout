/* Block timing on the Block tab of Block and dig: who goes early or late against the hitter's contact. From marks a coach made on film. */
(function () {
  const VB = window.VB;
  const { h, ui, court, store } = VB;
  const S = VB.stats;
  const B = VB.blockTime;
  const secs = (k) => `${Math.abs(k).toFixed(2)} s ${k < -0.004 ? 'after' : 'before'}`;

  // faced: rows of `VB.touches.defended` against this team. again: draws the page once more, after new marks.
  VB.views.blockTiming = function blockTiming({ faced, team, play, again, minN }) {
    const can = faced.filter((r) => r.a.videoId && r.type !== 'Dump' && Number.isFinite(r.a.t)).map((r) => {
      const R = store.ralliesOf(r.m.id).rallies[r.a.rally[0]];
      return { ...r, six: (R.six && R.six[r.m.teamA === team.id ? 'A' : 'B']) || [] };
    }).filter((r) => B.front(r).length).sort(S.order);
    if (!can.length) return null;
    const by = B.blockers(can);
    const n = can.filter((r) => B.any(r.a)).length;
    const mark = () => VB.markBlocks(can, { title: team.name, closed: again });
    const head = h('div', { class: 'sec-head' }, h('h2', {}, 'Block timing'), h('button', { type: 'button', class: 'btn small no-print', onclick: mark }, n ? 'Mark more blocks' : 'Mark blocks on film'));
    if (!n) return h('section', { class: 'blocktime' }, head, h('p', { class: 'muted' }, 'Stop the film as each blocker leaves the floor and press their key. Then see who goes early or late against the hitter’s contact, and on which sets. About five seconds a swing. Nothing is found automatically.'));

    const stopped = (r) => r.fate === 'stuffed' || (r.touched && r.fate !== 'late');
    const part = (rs, text) => (rs.length ? { text: `${rs.length}`, rows: rs, say: text } : '0');
    const all = by.flatMap((g) => g.rows);
    const line = (g, label, hint) => {
      const off = [...g.early, ...g.late];
      const rate = (rs, other) => (rs.length ? { text: `${S.pct(rs.filter(stopped).length / rs.length)} (${rs.length})`, rows: rs, tone: VB.tone.versus(rs.filter(stopped).length, rs.length, other.filter(stopped).length, other.length) } : '·');
      return { label, hint, n: g.n, rows: g.rows, cells: [String(g.n), { text: secs(g.usual), tone: g.n >= B.LEAST && B.when(g.usual) !== 'on' ? 'bad1' : '' }, g.n > 1 ? `${g.spread.toFixed(2)} s` : '–', part(g.early, 'early'), part(g.on, 'on time'), part(g.late, 'late'), rate(g.on, off), rate(off, g.on)] };
    };
    const COLS = ['Jumps', 'Leaves the floor', 'Varies by', 'Early', 'On time', 'Late', 'Stopped, on time', 'Stopped, off time'];
    const sets = by.flatMap((g) => g.types.filter((t) => t.n >= B.LEAST).map((t) => ({ ...t, num: g.num }))).filter((t) => B.when(t.usual) !== 'on').sort((a, b) => Math.abs(b.usual - 0.3) - Math.abs(a.usual - 0.3));
    const tells = sets.slice(0, 6).map((t) => { const w = B.when(t.usual); const rs = t[w]; return ui.clickable(h('div', { class: 'tell' }, h('b', {}, `#${t.num} goes ${w}`), h('span', {}, ` on a ${VB.setName(t.type)} `), h('span', { class: 'tell-n' }, `${rs.length} of ${t.n}`), h('small', {}, `Usually ${secs(t.usual)} contact`)),
      `#${t.num} goes ${w} on a ${VB.setName(t.type)}, ${rs.length} of ${t.n}. Watch.`, () => play(rs, `#${t.num} ${w} on a ${VB.setName(t.type)}`)); });

    return h('section', { class: 'blocktime' }, head,
      h('p', { class: 'muted' }, `Marked by hand on ${n} of ${can.length} attacks. A block is at its highest about 0.3 s after the feet leave the floor, so leaving ${B.LATE} to ${B.EARLY} s before contact counts as on time here.`),
      tells.length ? h('div', { class: 'tells' }, tells) : h('p', { class: 'muted' }, 'Nobody is usually early or late on any set so far.'),
      VB.views.strip(by.map((g) => ({ label: `#${g.num}`, name: VB.app.who(g.num), rows: g.rows, avg: -g.usual })), {
        title: 'When each blocker left the floor', value: (r) => -r.gap, step: 0.1, tick: (v) => (Math.abs(v) < 0.001 ? 'Contact' : Math.abs(v).toFixed(1)), unit: ' s before', text: (v) => secs(-v), short: (v) => `${v > 0 ? '−' : ''}${Math.abs(v).toFixed(2)} s`, color: () => 'var(--team, var(--accent))', mark: (r) => r.result, play, zone: [-B.EARLY, -B.LATE], zoneName: 'On time',
        tip: (r) => [`${B.SAY[r.when][0].toUpperCase()}${B.SAY[r.when].slice(1)}, against ${court.describe(r)}`, `Set ${r.set}, ${r.own}–${r.opp}`],
      }), court.resultLegend(all.map(() => ({ a: { path: [] } }))),
      VB.views.sheet('Blocker', COLS, by.map((g) => line(g, VB.app.who(g.num))), play, Math.min(minN, 10), 'blocktime-table'), VB.views.toneKey('the same blocker’s other jumps'),
      h('p', { class: 'muted small' }, 'Stopped: stuffed, or touched by the block without the hitters scoring. Marked by eye on film, so good to about one frame, 0.03 s.'));
  };
})();
