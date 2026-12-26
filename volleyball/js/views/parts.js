/* Pieces shared by the reports that read every touch: headline numbers and tables that play their clips. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;

  // items: [label, value, note, rows to play, sample size, tone, measure]. measure: whose average VB.library.fill writes under it.
  // A tone is what VB.tone says: good1, good2, bad1, bad2 or nothing; or 'lane:left' and so on.
  VB.views.numbers = function numbers(items, play, minN, cls = 'n5') {
    return h('div', { class: 'kpis ' + cls }, items.map(([label, value, sub, rows, n, tone, avg]) => {
      const few = n != null && n < minN;
      const lane = /^lane:/.test(tone || '') && VB.laneColor(tone.slice(5));
      const el = h('div', { class: 'kpi' + (lane ? ' laned' : tone && !few ? ' ' + tone : ''), style: lane ? { '--lane': lane } : null }, h('span', { class: 'kpi-label' }, label), h('strong', {}, value),
        h('span', { class: 'kpi-sub' }, sub, few ? h('em', { class: 'flag' }, 'small sample') : null), avg ? h('span', { class: 'kpi-avg', 'data-avg': avg }) : null);
      return rows && rows.length ? ui.clickable(el, `${label} ${value}. Watch.`, () => play(rows, label.toLowerCase())) : el;
    }));
  };
  // What the blue and the red stand for here.
  VB.views.toneKey = (than) => h('p', { class: 'tonekey' }, h('span', {}, h('i', { class: 'good1' }), h('i', { class: 'good2' }), `Better than ${than}`), h('span', {}, h('i', { class: 'bad1' }), h('i', { class: 'bad2' }), 'Worse'), h('span', { class: 'muted' }, 'The stronger the color, the less likely it is luck. No color: too close to call.'));

  // "#7 M. Reyes" as a shirt number and a name. other: not on the team this page is about.
  VB.views.named = function named(label, other) {
    const both = typeof label === 'string' && /^#\d+( and #\d+)+$/.test(label);
    if (both) return label.split(' and ').map((x) => named(x, other));
    const m = typeof label === 'string' && /^#(\d+)(?:\s+(.*))?$/.exec(label);
    return m ? [h('span', { class: 'shirt' + (other ? ' other' : '') }, h('span', { class: 'sr' }, '#'), m[1]), m[2] ? [' ', h('span', { class: 'shirt-name' }, m[2])] : null] : label;
  };
  VB.views.pos = (pos, text) => (pos ? h('span', { class: 'pos-tag', style: { '--lane': VB.posColor(pos) } }, text || VB.label(VB.POSITIONS, pos) || pos) : null);
  // The lane these swings share, if nearly all of them do.
  VB.views.laneOf = (rows) => { const [top] = VB.stats.mix(rows, (r) => r.lane || null); return top && top.n >= rows.length * 0.8 ? top.id : null; };
  VB.views.laneKey = () => h('div', { class: 'legend' }, VB.LANES.map((l) => h('span', {}, h('i', { class: 'sw', style: { background: l.color } }), l.label)));

  /* Where a group of sets went, as one bar with a part for each lane. laneOf(r): which. more(lane): another line for the tooltip. */
  VB.views.laneMix = (rows, laneOf, label, play, more) => h('div', { class: 'mix lanemix' }, VB.LANES.map((l) => {
    const hit = rows.filter((r) => laneOf(r) === l.id);
    if (!hit.length) return null;
    const seg = h('i', { style: { flex: `${hit.length} 0 0`, background: l.color } });
    ui.tip(seg, () => [h('strong', {}, `${l.label} ${VB.stats.pct(hit.length / rows.length)}`), h('div', {}, `${hit.length} of ${rows.length}${more ? `, ${more(l.id)}` : ''}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
    return ui.clickable(seg, `${label}, ${l.label.toLowerCase()}, ${hit.length} of ${rows.length}. Watch.`, () => play(hit, `${label.toLowerCase()}, sets ${l.label.toLowerCase()}`));
  }));

  /*
   * cols: column names after the first. lines: { label, hint, n, rows, cells, other, dot }, where a cell is text,
   * an element, or { text, rows, say, tone } to play its own clips. dot: a color to put before the label.
   */
  VB.views.sheet = function sheet(first, cols, lines, play, minN, cls = '') {
    const cell = (c, line) => {
      if (c == null || typeof c !== 'object' || c.nodeType) return h('td', { class: c && c.nodeType ? 'mixcol' : null }, c == null ? '–' : c);
      const tone = c.tone && !(line.n < minN) ? ' tone ' + c.tone : '';
      const td = h('td', { class: (c.rows ? 'own' : '') + tone }, tone ? h('span', {}, c.text) : c.text);
      return c.rows && c.rows.length ? ui.clickable(td, `${line.label}, ${c.say}. Watch ${c.rows.length}.`, () => play(c.rows, `${line.label}, ${c.say}`)) : td;
    };
    return h('div', { class: 'tablewrap' }, h('table', { class: 'plain ' + cls },
      h('thead', {}, h('tr', {}, h('th', {}, first), cols.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, lines.map((l) => {
        const tr = h('tr', { class: l.n < minN ? 'small-n' : '' }, h('th', { scope: 'row' }, l.dot ? h('i', { class: 'sw', style: { background: l.dot } }) : null, l.plain ? l.label : VB.views.named(l.label, l.other), l.hint ? h('small', {}, l.hint) : null), l.cells.map((c) => cell(c, l)));
        return l.rows && l.rows.length ? ui.clickable(tr, `${l.label}, ${l.rows.length}. Watch.`, () => play(l.rows, l.label)) : tr;
      }))));
  };

  // Says which matches the page could not read, when some only have attacks.
  VB.views.leftOut = (n, what = 'every touch') => (n ? ` ${n} ${n > 1 ? 'matches' : 'match'} without ${what} tagged ${n > 1 ? 'are' : 'is'} left out.` : '');
  const one = (v) => (v == null ? '–' : v.toFixed(2));
  VB.views.avg = one;
  VB.views.secs = (v) => (v == null ? '–' : v.toFixed(2) + ' s');
})();
