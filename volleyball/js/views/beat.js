/* How fast a set has to be to beat the block: a section of the Setter page's Speed and accuracy tab. The numbers come from core/beat.js. */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  const S = VB.stats;
  const B = VB.beat;
  const PASS = [['3', 'Off a 3 pass', (r) => r.pass === 3], ['2', 'Off a 2 pass', (r) => r.pass === 2], ['1', 'Off a 0 or 1', (r) => r.pass != null && r.pass < 2]];
  const open = (rs) => rs.filter(B.isOpen);

  /* Sets by tenths of a second on one time scale: open blocks above the line, two closed blockers below it. */
  function chart(lanes, play) {
    const [W, L, TOP, TALL] = [1000, 104, 26, 62];
    const all = lanes.flatMap((l) => l.bins);
    const lo = Math.min(...all.map((b) => b.from));
    const hi = Math.max(...all.map((b) => b.to));
    const most = Math.max(...all.map((b) => Math.max(b.open.length, b.closed.length)));
    const x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - 12);
    const w = x(lo + 0.1) - x(lo);
    // Each lane takes the room its own bars need.
    const tall = (n) => (n / most) * TALL;
    const need = lanes.map((l) => [tall(Math.max(...l.bins.map((b) => b.open.length))), tall(Math.max(...l.bins.map((b) => b.closed.length)))].map((v, i) => Math.max(v + (i ? 20 : 18), i ? 26 : 34)));
    const H = TOP + need.reduce((n, [a, b]) => n + a + b + 8, 0);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'strip beat', role: 'group', 'aria-label': 'Open and closed blocks by set time' });
    const every = hi - lo > 1 ? 2 : 1;
    for (let k = Math.ceil(lo * 10 - 1e-6); k <= hi * 10 + 1e-6; k++) {
      if (k % every) continue;
      svg.append(s('line', { x1: x(k / 10), x2: x(k / 10), y1: TOP - 6, y2: H, class: 'st-grid' }), s('text', { x: x(k / 10), y: 12, class: 'st-tick' }, (k / 10).toFixed(1) + (k - every < lo * 10 - 1e-6 ? ' s' : '')));
    }
    let top = TOP;
    lanes.forEach((l, i) => {
      const [up0, down0] = need[i];
      const y0 = top + up0;
      top = y0 + down0 + 8;
      svg.append(s('text', { x: 0, y: y0 + 5, class: 'st-name bt-lane' }, l.label), s('line', { x1: L, x2: W, y1: y0, y2: y0, class: 'bt-axis' }));
      for (const b of l.bins) {
        for (const [rs, up] of [[b.open, true], [b.closed, false]]) {
          if (!rs.length) continue;
          const t = tall(rs.length);
          const say = `${l.label}, ${b.from.toFixed(1)} to ${b.to.toFixed(1)} s: ${rs.length} of ${b.open.length + b.closed.length} ${up ? 'open' : 'against two closed blockers'}`;
          const g = s('g', { class: 'bt-bar' }, s('rect', { x: x(b.from) + 1.5, width: w - 3, y: up ? y0 - 1 - t : y0 + 1, height: t, rx: 2, ...(up ? { style: `fill: ${l.color}` } : { class: 'bt-shut' }) }),
            s('text', { x: x(b.from) + w / 2, y: up ? y0 - t - 5 : y0 + t + 13, class: 'st-tick' }, String(rs.length)));
          ui.tip(g, () => [h('strong', {}, `${b.from.toFixed(1)} to ${b.to.toFixed(1)} s`), h('div', {}, `${rs.length} of ${b.open.length + b.closed.length} ${up ? 'open' : 'against two closed blockers'}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
          svg.append(ui.clickable(g, say + '. Watch.', () => play(rs, say)));
        }
      }
      if (l.sure) {
        const cx = x(l.cut);
        svg.append(s('g', { class: 'bt-cut', 'aria-hidden': 'true' }, s('line', { x1: cx, x2: cx, y1: y0 - up0, y2: y0 + down0 }), s('rect', { x: cx + 5, y: y0 - up0, width: 58, height: 21, rx: 4 }), s('text', { x: cx + 34, y: y0 - up0 + 15.5 }, `${l.cut.toFixed(2)} s`)));
      }
    });
    return h('div', { class: 'tablewrap' }, svg);
  }

  // rows: a team's sets with their seconds.
  VB.views.beatTheBlock = function beatTheBlock(rows, { subject, play, minN }) {
    const seen = VB.views.withBlock(rows);
    const lanes = VB.LANES.map((l) => ({ ...l, ...B.line(seen.filter((r) => r.lane === l.id)) })).filter((l) => l.enough);
    if (!lanes.length) return seen.length < 12 ? null : h('section', {}, h('h2', {}, 'How fast beats the block'), h('p', { class: 'blank-line' }, `It takes ${B.LEAST} sets to one side of the net to look for a line. There are not that many here yet.`));
    for (const l of lanes) l.bins = B.bins(l.rows);
    const sure = lanes.filter((l) => l.sure);
    const place = { left: 'On the left', middle: 'In the middle', right: 'On the right', back: 'To the back row' };
    const tell = (l) => (l.sure
      ? ui.clickable(h('div', { class: 'tell' }, h('b', {}, `${place[l.id]}, under ${l.cut.toFixed(2)} s.`), h('span', {}, ' The block was open on '), h('span', { class: 'tell-n' }, `${open(l.fast).length} of ${l.fast.length}`),
        h('small', {}, `Slower than that, ${open(l.slow).length} of ${l.slow.length}.`, l.luck > 0.01 ? h('em', { class: 'flag' }, 'could be luck') : null)), `${place[l.id]}, open under ${l.cut.toFixed(2)} seconds, ${open(l.fast).length} of ${l.fast.length}. Watch.`, () => open(l.fast).length && play(open(l.fast), `${l.label.toLowerCase()}, open under ${l.cut.toFixed(2)} s`))
      : h('div', { class: 'tell' }, h('b', {}, `${place[l.id]}, no clear line.`), h('span', {}, ' The block was open on '), h('span', { class: 'tell-n' }, `${open(l.rows).length} of ${l.n}`), h('small', {}, 'Quick or slow made too little difference to say.')));
    const cell = (rs, say) => (rs.length ? { text: `${S.pct(open(rs).length / rs.length)} (${open(rs).length} of ${rs.length})`, rows: open(rs), say } : '–');
    const lines = sure.flatMap((l) => [['Quicker', l.fast, 'under'], ['Slower', l.slow, 'over']].map(([name, rs, word]) => ({
      label: `${l.label}, ${word} ${l.cut.toFixed(2)} s`, dot: l.color, plain: true, n: rs.length, rows: rs, cells: [String(rs.length), cell(rs, `${name.toLowerCase()}, open`), ...PASS.map(([, say, of]) => cell(rs.filter(of), `${name.toLowerCase()}, ${say.toLowerCase()}, open`))],
    })));
    const who = sure.flatMap((l) => S.mix(l.rows, (r) => r.num || null).filter((m) => m.n >= 6).map((m) => {
      const under = m.rows.filter((r) => r.sec < l.cut);
      return { label: VB.app.who(m.id), hint: sure.length > 1 ? l.label : null, n: m.n, rows: m.rows, cells: [String(m.n), VB.views.secs(VB.touches.mean(m.rows.map((r) => r.sec))), `${l.cut.toFixed(2)} s`, { text: `${S.pct(under.length / m.n)} (${under.length})`, rows: under, say: 'under the line' }] };
    }));
    return h('section', { class: 'beats' }, h('h2', {}, 'How fast beats the block'),
      h('p', { class: 'muted small' }, 'Open means one blocker, none, or two with a gap, as counted in the stats file. The line is where the block stops being late.'),
      h('div', { class: 'tells' }, lanes.map(tell)),
      h('p', { class: 'bt-key' }, h('span', {}, h('i', { class: 'up' }), 'Above: open'), h('span', {}, h('i', { class: 'bt-shut' }), 'Below: two closed blockers')),
      chart(lanes, play),
      lines.length ? [h('h3', {}, 'On the same pass'), VB.views.sheet('Set', ['Sets', 'Block open', ...PASS.map((p) => p[1])], lines, play, minN)] : null,
      who.length ? [h('h3', {}, 'Who gets it that fast'), VB.views.sheet('Hitter', ['Sets', 'Average', 'The line', 'Sets under it'], who, play, minN)] : null,
      h('p', { class: 'muted small' }, `${lines.length ? 'A better pass makes a set quicker and holds the middle blocker by itself, so the line is looked for among sets off the same pass. ' : ''}A line is only given when dealing the open blocks out at random finds one this clear less than 1 time in 20. It is about the blocks ${subject} faced here, and another team’s block can be faster or slower.`));
  };
})();
