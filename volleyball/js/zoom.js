/* Wheel to zoom and drag to move, for a film in a box. A plain click is a tap. */
(function () {
  window.VB.zoomer = function zoomer(view, inside, { tap = () => {}, changed = () => {} } = {}) {
    let at = { k: 1, x: 0, y: 0 };
    let flipped = false;
    let drag = null;
    function place() {
      const lim = (v, size) => Math.max(-((at.k - 1) * size) / 2, Math.min(((at.k - 1) * size) / 2, v));
      at.x = lim(at.x, view.clientWidth); at.y = lim(at.y, view.clientHeight);
      inside.style.transform = `translate(${at.x}px, ${at.y}px) scale(${at.k * (flipped ? -1 : 1)}, ${at.k})`;
      view.classList.toggle('mirrored', flipped);
      changed(at.k);
    }
    // About a point of the box, measured from its middle.
    const to = (k, px = 0, py = 0) => { const n = Math.max(1, Math.min(6, k)); at = { k: n, x: px - ((px - at.x) * n) / at.k, y: py - ((py - at.y) * n) / at.k }; place(); };
    view.addEventListener('wheel', (e) => { e.preventDefault(); const b = view.getBoundingClientRect(); to(at.k * Math.exp(-e.deltaY * 0.0016), e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2); }, { passive: false });
    view.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('.cover, .floor-svg.grab')) return; drag = { x: e.clientX, y: e.clientY, far: 0 }; view.setPointerCapture(e.pointerId); });
    view.addEventListener('pointermove', (e) => { if (!drag) return; const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y]; at.x += dx; at.y += dy; drag = { x: e.clientX, y: e.clientY, far: drag.far + Math.hypot(dx, dy) }; place(); });
    view.addEventListener('pointerup', (e) => { const was = drag; drag = null; if (was && was.far < 4) tap(e); });
    view.addEventListener('click', (e) => { if (!e.target.closest('.cover')) e.stopPropagation(); }, true);
    return { to, place, mirror() { flipped = !flipped; place(); return flipped; }, get k() { return at.k; } };
  };
})();
