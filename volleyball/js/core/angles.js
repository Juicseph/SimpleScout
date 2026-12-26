/*
 * A second film of the same match. Moments a coach matched by eye tie its clock to the first one's: one moment gives the head start, a
 * second one much later also corrects a camera whose clock runs a touch fast or slow. Pure functions.
 *
 * Kept on the match as angles: [{ id, name, of, label, pairs: [[first film, second film], ...] }], in seconds.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const APART = 120; // seconds between two moments before they can say anything about speed
  const DRIFT = 0.004; // no real camera is further out than this, so more means a wrong moment

  /* { rate, shift } so that second = first * rate + shift, or null without a pair. off: two moments that cannot both be right. */
  function fit(pairs) {
    const p = (pairs || []).filter((x) => Array.isArray(x) && x.every(Number.isFinite)).sort((a, b) => a[0] - b[0]);
    if (!p.length) return null;
    const [a, b] = [p[0], p[p.length - 1]];
    if (b[0] - a[0] < APART) { const l = p[p.length - 1]; return { rate: 1, shift: l[1] - l[0], off: false }; }
    const rate = (b[1] - a[1]) / (b[0] - a[0]);
    if (Math.abs(rate - 1) > DRIFT) return { rate: 1, shift: b[1] - b[0], off: true };
    return { rate, shift: a[1] - a[0] * rate, off: false };
  }
  const there = (f, t) => t * f.rate + f.shift;

  /* The same pairs with one more moment. A moment close to an old one replaces it. */
  const add = (pairs, first, second) => [...(pairs || []).filter((p) => Math.abs(p[0] - first) >= APART), [first, second]].sort((a, b) => a[0] - b[0]).slice(-2);

  const of = (match, videoId) => (match.angles || []).find((a) => a.of === videoId) || null;
  VB.angles = { APART, fit, there, add, of };
})(typeof window !== 'undefined' ? window : globalThis);
