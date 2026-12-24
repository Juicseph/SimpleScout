/*
 * Block timing, from moments a coach marks on film: when each blocker leaves the floor, against the hitter's contact. Kept on the
 * attack as `blockAt`: { hit, by: { number: seconds of film } }. Nothing here looks at the picture. Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  /*
   * A jump of 35 to 55 cm is at its top about 0.3 s after the feet leave the floor. So a blocker who leaves 0.3 s before contact is
   * highest as the ball comes, and a tenth of a second either way still has the hands up.
   */
  const [EARLY, LATE] = [0.4, 0.2];
  const LEAST = 4;
  const SAY = { early: 'early', on: 'on time', late: 'late' };

  const at = (a, id) => (!a.blockAt ? undefined : id === 'hit' ? a.blockAt.hit : (a.blockAt.by || {})[id]);
  const contact = (a) => (a.blockAt && a.blockAt.hit != null ? a.blockAt.hit : a.steps && a.steps.hit != null ? a.steps.hit : a.t + (a.contactFix || 0));
  const any = (a) => !!a.blockAt && Object.keys(a.blockAt.by || {}).length > 0;
  // Seconds in the air before contact. Less than 0: still on the floor when the ball was hit.
  const gap = (a, num) => { const t = at(a, num); return Number.isFinite(t) ? Math.round((contact(a) - t) * 1000) / 1000 : null; };
  const when = (k) => (k > EARLY + 1e-9 ? 'early' : k < LATE - 1e-9 ? 'late' : 'on');

  /* The blockers in the front row, left to right as they face the net. row: an attack row with `six`, the other side's line-up. */
  const front = (row) => (row.six && row.six.length === 6 ? [row.six[3], row.six[2], row.six[1]] : []);

  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  /* One group of jumps. rows: from `jumps`. */
  function sum(rows) {
    const g = rows.map((r) => r.gap);
    const m = mean(g);
    const part = (w) => rows.filter((r) => r.when === w);
    return { rows, n: rows.length, usual: VB.touches.quantile(g, 0.5), spread: rows.length > 1 ? Math.sqrt(g.reduce((s, x) => s + (x - m) ** 2, 0) / (g.length - 1)) : 0, early: part('early'), on: part('on'), late: part('late') };
  }
  /* Every marked jump: the attack row with num, gap and when. */
  const jumps = (rows) => rows.filter((r) => any(r.a)).flatMap((r) => Object.keys(r.a.blockAt.by).map((num) => { const k = gap(r.a, num); return { ...r, hitter: r.num, blocker: num, gap: k, when: when(k) }; }));
  function blockers(rows) {
    return VB.stats.mix(jumps(rows), (r) => r.blocker).map(({ id, rows: rs }) => ({ num: id, ...sum(rs), types: VB.stats.mix(rs, (r) => r.type || null).map((m) => ({ type: m.id, ...sum(m.rows) })) }));
  }

  VB.blockTime = { EARLY, LATE, LEAST, SAY, at, contact, any, gap, when, front, jumps, sum, blockers };
})(typeof window !== 'undefined' ? window : globalThis);
