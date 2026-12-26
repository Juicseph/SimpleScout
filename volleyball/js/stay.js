/*
 * The page stays where it is when a filter changes. Every change draws the page again, so what was clicked is looked up in the new one
 * and put back at the same height on the screen. Another page starts at its top.
 *   const back = VB.stay.hold(here)   before drawing; here says what is in view: { page, about }
 *   back(main)                        after it
 *   VB.stay.during(paint)             the same for a page that draws only a part of itself again
 */
(() => {
  const VB = (window.VB = window.VB || {});
  const CONTROL = 'button, a[href], select, input, textarea, summary, [role=button]';
  const words = (el) => (/^(select|input|textarea)$/i.test(el.tagName) ? `${el.type}/${/^(radio|checkbox)$/.test(el.type) ? `${el.value}/${(el.closest('label') || el).textContent}` : ''}` : el.textContent).trim();
  const name = (el) => { const set = el.closest('[role=group], [role=radiogroup], nav, table, ul, ol'); return [el.tagName, el.getAttribute('aria-label') || el.title || '', (set && set.getAttribute('aria-label')) || '', words(el)].join('|'); };
  const loose = (el) => name(el).replace(/\d+/g, '#'); // the counts on a button change with the filter

  let touched = null;
  let last = null;
  for (const kind of ['pointerdown', 'click', 'change', 'focusin']) {
    addEventListener(kind, (e) => {
      const el = e.target.closest ? e.target.closest(CONTROL) : null;
      if (el && el.closest('main')) touched = el;
      else if (e.target.closest && e.target.closest('.topbar, .subbar')) touched = null; // a menu or a dialog belongs to the button it was opened from
    }, true);
  }

  function hold(here) {
    here = here || last || {};
    const same = last && last.page === here.page;
    const about = same && last.about === here.about;
    last = here;
    const y = scrollY;
    const el = same && touched && touched.isConnected ? touched : null;
    const box = el && el.getBoundingClientRect();
    const seen = box && box.bottom > 0 && box.top < innerHeight;
    const nth = (f) => { const key = f(el); return { f, key, n: [...document.querySelectorAll(`main ${el.tagName}`)].filter((x) => f(x) === key).indexOf(el) }; };
    const marks = el ? [nth(name), nth(loose)] : [];
    const focus = el && el === document.activeElement;
    const caret = focus && /^(text|search|)$/.test(el.type) && el.matches('input, textarea') ? [el.selectionStart, el.selectionEnd] : null;

    return (main) => {
      let to = null;
      for (const m of marks) if (!to) to = [...main.querySelectorAll(el.tagName)].filter((x) => m.f(x) === m.key)[m.n] || null;
      if (to && focus && document.activeElement === document.body) { to.focus({ preventScroll: true }); if (caret) to.setSelectionRange(...caret); }
      touched = to;
      // The banner stays in the window, open or folded, so a picker in it leaves the page where it is.
      const at = () => (to && to.closest('.page-head') ? y : to && seen && to.isConnected && to.getClientRects().length ? scrollY + to.getBoundingClientRect().top - box.top : about || to ? y : 0);
      const want = Math.max(0, at());
      const top = main.getBoundingClientRect().top + scrollY;
      const room = () => Math.ceil(scrollY + innerHeight - top);
      if (want > document.documentElement.scrollHeight - innerHeight) {
        // The new page is shorter: it keeps some air below, which goes as the coach scrolls up.
        main.style.minHeight = `${Math.ceil(want + innerHeight - top)}px`;
        const less = () => { if (!main.isConnected) return removeEventListener('scroll', less); if (room() < parseFloat(main.style.minHeight)) main.style.minHeight = `${room()}px`; };
        addEventListener('scroll', less, { passive: true });
      }
      scrollTo({ top: want, behavior: 'instant' });
    };
  }

  const during = (paint) => { const back = hold(); paint(); const main = document.querySelector('main'); if (main) back(main); };

  VB.stay = { hold, during };
})();
