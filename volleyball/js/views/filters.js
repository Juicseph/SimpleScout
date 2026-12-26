/*
 * One Filter button for a page, with a tag for each filter that is on. The panel under the button stays open while the coach picks, so
 * several can be set in one go, and within one line more than one can be on: rotation 1 or 6.
 *   VB.views.filters({ id, groups, tags, clear, count })  -> the row with the button and the tags. Drawn again with the page.
 *     groups()  [{ label, options: [{ label, long, n, on, toggle }] }]   read only while the panel is open. n: how many it would leave
 *     tags      [{ label, off }], or elements the page makes itself
 *     n         how many are on, when the tags are the page's own
 *     count     what is left, in words: "22 of 70 attacks"
 * With the banner folded the same panel opens from the slim bar.
 */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  let open = null; // where the panel is: 'row' or 'head', the slim bar

  const button = () => document.querySelector(open === 'head' ? '.slim-filter' : '.filter-btn');
  const shown = () => document.querySelector('.filter-panel');
  function close(focus) {
    if (!open) return;
    const [b, panel] = [button(), shown()];
    open = null;
    if (panel) panel.remove();
    if (!b) return;
    b.setAttribute('aria-expanded', 'false');
    if (focus) b.focus({ preventScroll: true });
  }
  VB.views.closeFilters = (where) => { if (open === where) close(); };
  addEventListener('pointerdown', (e) => { if (open && ![button(), shown()].some((x) => x && x.contains(e.target))) close(); }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open && shown() && !document.querySelector('dialog[open], .menu')) { e.stopPropagation(); e.preventDefault(); close(true); } }, true);
  addEventListener('hashchange', () => { open = null; });

  VB.views.filters = function filters({ id, groups, tags, n = tags.length, clear, count }) {
    const made = tags.length > 0 && tags[0].nodeType;
    const flip = (where, b) => { if (open === where && shown()) return close(); close(); open = where; b.setAttribute('aria-expanded', 'true'); if (where === 'head') b.closest('.page-head').append(panel()); else b.after(panel()); };
    const btn = h('button', { type: 'button', class: 'btn filter-btn', 'aria-haspopup': 'dialog', 'aria-expanded': String(open === 'row'), onclick: () => flip('row', btn) }, ui.icon('filter', 15), 'Filter');
    VB.slim.filter({ n, open: (b) => flip('head', b) });
    if (open === 'head' && shown()) shown().replaceWith(panel());
    const row = h('div', { class: 'filters', 'data-filter': id }, btn, open === 'row' ? panel() : null,
      made ? tags : tags.map((t, i) => h('button', { type: 'button', class: 'chip on', 'aria-label': `Take out ${t.label}`, onclick: () => {
        t.off();
        const now = [...document.querySelectorAll(`.filters[data-filter="${id}"] > .chip`)];
        const next = now[Math.min(i, now.length - 1)] || document.querySelector(`.filters[data-filter="${id}"] .filter-btn`);
        if (next) next.focus({ preventScroll: true });
      } }, t.label, ui.icon('x', 11))),
      tags.length && clear && !made ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { clear(); refocus(); } }, 'Clear') : null);
    const refocus = () => { const b = document.querySelector(`.filters[data-filter="${id}"] .filter-btn`); if (b) b.focus({ preventScroll: true }); };

    function panel() {
      return h('div', { class: 'filter-panel', role: 'dialog', 'aria-label': 'Filters' },
        groups().map((g) => h('div', { class: 'filter-line', role: 'group', 'aria-label': g.label }, h('span', { class: 'filter-name' }, g.label), h('div', { class: 'chips' }, g.options.map((o) => h('button', {
          type: 'button', class: 'chip' + (o.on ? ' on' : ''), 'aria-pressed': String(!!o.on), 'aria-label': o.long && o.long !== o.label ? o.long : null, disabled: !o.n && !o.on, onclick: o.toggle,
        }, o.label, h('small', {}, String(o.n))))))),
        h('div', { class: 'filter-foot' }, h('span', {}, count), h('button', { type: 'button', class: 'linkbtn', disabled: !tags.length, onclick: clear }, 'Clear all'), h('button', { type: 'button', class: 'btn primary small', onclick: () => close(true) }, 'Done')));
    }
    return row;
  };
})();
