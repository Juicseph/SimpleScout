/*
 * The banner of a page folds into one slim bar as the page scrolls. It is the same banner, held at the top of the window with only its
 * last strip in view, so nothing on the page moves when it folds and every picker in it goes on working.
 *   VB.slim.fit(main)   after a page is drawn
 *   VB.slim.look()      after the page was scrolled by the app
 *   VB.slim.filter(x)   the page's Filter button, kept within reach: { n: how many are on, open(where) }
 */
(() => {
  const VB = (window.VB = window.VB || {});
  const { h, ui } = VB;
  const BAR = 52;
  let head = null;
  let tall = 0;

  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function toTop() {
    scrollTo({ top: 0, behavior: calm() ? 'instant' : 'smooth' });
    const on = document.querySelector('.team-pick.on') || document.querySelector('.topbar nav .on');
    if (on) on.focus({ preventScroll: true });
  }

  function fit(main) {
    head = main && main.classList.contains('team') ? main.querySelector(':scope > .page-head') : null;
    if (!head) return;
    if (!head.querySelector('.slim-page')) {
      const name = head.querySelector('.head-text') || head.querySelector('h1');
      if (name) name.after(h('button', { type: 'button', class: 'btn slim-only slim-page has-caret', 'aria-haspopup': 'menu', 'aria-label': `Page: ${VB.app.pageName()}. Go to another`, onclick: (e) => VB.app.pageMenu(e.currentTarget) }, h('span', { class: 'cut-name' }, VB.app.pageName()), ui.icon('down', 14)));
      (head.querySelector(':scope > div:not([class]) + div:not([class])') || head).append(h('button', { type: 'button', class: 'btn slim-only slim-top icon-only', 'aria-label': 'Back to the top', title: 'Back to the top', onclick: toTop }, ui.icon('up', 16)));
    }
    size();
    look();
  }
  // How tall the banner is when it is open. It keeps that height when folded.
  function size() {
    if (!head) return;
    head.classList.remove('slim');
    head.style.removeProperty('--tall');
    tall = head.offsetHeight;
    head.style.setProperty('--tall', `${tall}px`);
    head.style.top = `${BAR - tall}px`;
  }
  function look() {
    if (!head || !head.isConnected) return;
    const folded = scrollY > 0 && tall > BAR && head.getBoundingClientRect().top <= BAR - tall + 1;
    if (folded !== head.classList.contains('slim')) { head.classList.toggle('slim', folded); if (!folded && VB.views.closeFilters) VB.views.closeFilters('head'); }
  }
  addEventListener('scroll', look, { passive: true });
  addEventListener('resize', () => { size(); look(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { size(); look(); });

  function filter({ n, open }) {
    const top = document.querySelector('main.team > .page-head.of-team');
    if (!top) return null;
    let b = top.querySelector('.slim-filter');
    if (!b) {
      b = h('button', { type: 'button', class: 'btn slim-only slim-filter', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => b.run() });
      top.querySelector('.grow').after(b);
    }
    b.run = () => open(b);
    b.setAttribute('aria-label', n ? `Filter, ${n} on` : 'Filter');
    ui.swap(b, ui.icon('filter', 15), 'Filter', n ? h('b', {}, String(n)) : null);
    return b;
  }

  VB.slim = { fit, look, filter, BAR };
})();
