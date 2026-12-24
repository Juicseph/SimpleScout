/* Pieces shared by the reports that read every touch: headline numbers and tables that play their clips. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;

  // items: [label, value, note, rows to play, sample size]
  VB.views.numbers = function numbers(items, play, minN) {
    return h('div', { class: 'kpis n5' }, items.map(([label, value, sub, rows, n]) => {
      const el = h('div', { class: 'kpi' }, h('span', { class: 'kpi-label' }, label), h('strong', {}, value),
        h('span', { class: 'kpi-sub' }, sub, n != null && n < minN ? h('em', { class: 'flag' }, 'small sample') : null));
      return rows && rows.length ? ui.clickable(el, `${label} ${value}. Watch.`, () => play(rows, label.toLowerCase())) : el;
    }));
  };

  /*
   * cols: column names after the first. lines: { label, hint, n, rows, cells }, where a cell is text,
   * an element, or { text, rows, say } to play its own clips.
   */
  VB.views.sheet = function sheet(first, cols, lines, play, minN, cls = '') {
    const cell = (c, line) => {
      if (c == null || typeof c !== 'object' || c.nodeType) return h('td', { class: c && c.nodeType ? 'mixcol' : null }, c == null ? '–' : c);
      const td = h('td', { class: 'own' }, c.text);
      return c.rows && c.rows.length ? ui.clickable(td, `${line.label}, ${c.say}. Watch ${c.rows.length}.`, () => play(c.rows, `${line.label}, ${c.say}`)) : td;
    };
    return h('div', { class: 'tablewrap' }, h('table', { class: 'plain ' + cls },
      h('thead', {}, h('tr', {}, h('th', {}, first), cols.map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, lines.map((l) => {
        const tr = h('tr', { class: l.n < minN ? 'small-n' : '' }, h('th', { scope: 'row' }, l.label, l.hint ? h('small', {}, l.hint) : null), l.cells.map((c) => cell(c, l)));
        return l.rows && l.rows.length ? ui.clickable(tr, `${l.label}, ${l.rows.length}. Watch.`, () => play(l.rows, l.label)) : tr;
      }))));
  };

  // Says which matches the page could not read, when some only have attacks.
  VB.views.leftOut = (n) => (n ? ` ${n} ${n > 1 ? 'matches' : 'match'} without every touch tagged ${n > 1 ? 'are' : 'is'} left out.` : '');
  const one = (v) => (v == null ? '–' : v.toFixed(2));
  VB.views.avg = one;
  VB.views.secs = (v) => (v == null ? '–' : v.toFixed(2) + ' s');
})();
