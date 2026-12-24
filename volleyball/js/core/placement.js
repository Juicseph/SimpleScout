/*
 * How close together a setter's balls are: where the hitter met each one and how long it hung, against that setter's own usual
 * ball for that set. Pure functions. Spots come from the stats file, where a person clicked them on a small court, so they are
 * good for comparing setters and sets, not for measuring to the inch.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const NEAR = { x: 0.46, y: 0.46, sec: 0.15 }; // a foot and a half along the net and off it, and about five frames of film
  const LEAST = 8;
  const mid = (v) => VB.touches.quantile(v, 0.5);
  const r3 = (n) => Math.round(n * 1000) / 1000;

  /*
   * rows: attack rows. times: seconds in the air by attack id. codeOf(r): the file's own name for the set, which is finer than the
   * coach's: several quicks can all be a 1. One entry for each kind of set this setter ran often enough.
   * from(r): where the setter was. A middle runs to the setter, so quicks in the middle are measured along the net from there
   * (quick: true), when the file has it. Every other ball has a fixed spot on the net to go to.
   */
  function groups(rows, times, codeOf = () => null, least = LEAST, from = () => null) {
    const use = rows.filter((r) => r.contact && r.type && r.type !== 'Other' && r.type !== 'Dump' && r.a.rally).map((r) => ({ ...r, sec: times.get(r.id) ?? null }));
    return VB.stats.mix(use, (r) => `${r.type}|${codeOf(r) || ''}`).filter((m) => m.n >= least).map(({ id, rows: all }) => {
      const [type, code] = id.split('|');
      const set = all.filter((r) => r.lane === 'middle' && from(r));
      const quick = set.length >= Math.max(least, all.length * 0.8);
      const rs = quick ? set.map((r) => ({ ...r, contact: [r.contact[0] - from(r)[0], r.contact[1]] })) : all;
      const timed = rs.filter((r) => r.sec != null);
      const usual = { x: mid(rs.map((r) => r.contact[0])), y: mid(rs.map((r) => r.contact[1])), sec: timed.length >= least ? mid(timed.map((r) => r.sec)) : null };
      const balls = rs.map((r) => {
        const d = { x: r3(r.contact[0] - usual.x), y: r3(r.contact[1] - usual.y), sec: usual.sec == null || r.sec == null ? null : r3(r.sec - usual.sec) };
        const over = ['x', 'y', 'sec'].filter((k) => d[k] != null && Math.abs(d[k]) > NEAR[k]);
        return { ...r, d, over, near: !over.length };
      });
      const typical = (k) => { const v = balls.filter((b) => b.d[k] != null).map((b) => Math.abs(b.d[k])); return v.length ? mid(v) : null; };
      return { id, type, code, quick, usual, balls, near: balls.filter((b) => b.near), off: balls.filter((b) => !b.near), typical: { x: typical('x'), y: typical('y'), sec: typical('sec') } };
    });
  }

  /* How balls of one setter were off, as the hitter sees it. Tight is close to the net; quick is less time in the air. */
  function faults(balls) {
    const say = [['x', -1, 'Further left'], ['x', 1, 'Further right'], ['y', 1, 'Tighter to the net'], ['y', -1, 'Further off the net'], ['sec', -1, 'Quicker'], ['sec', 1, 'Slower']];
    return say.map(([k, sign, label]) => ({ k, sign, label, rows: balls.filter((b) => b.over.includes(k) && b.d[k] * sign > 0) })).filter((f) => f.rows.length);
  }

  VB.placement = { NEAR, LEAST, groups, faults };
})(typeof window !== 'undefined' ? window : globalThis);
