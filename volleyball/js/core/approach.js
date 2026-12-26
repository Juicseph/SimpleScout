/*
 * Approach timing, from moments a coach marks frame by frame: the ball leaving the setter, the first step of the run, both feet
 * down to jump, feet leaving the floor, and contact. Pure functions. Kept on the attack as `steps`, in seconds of that film.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const MARKS = [
    { id: 'set', key: '1', label: 'Set', long: 'The ball leaves the setter' },
    { id: 'start', key: '2', label: 'First step', long: 'The first step of the run in' },
    { id: 'plant', key: '3', label: 'Plant', long: 'Both feet down to jump' },
    { id: 'jump', key: '4', label: 'Takeoff', long: 'The feet leave the floor' },
    { id: 'hit', key: '5', label: 'Contact', long: 'The hand meets the ball' },
  ];
  // About how far each moment is from contact, to jump the film near the next one.
  const GUESS = { set: -1.1, start: -1.05, plant: -0.55, jump: -0.32, hit: 0 };
  const LATE = 0.1; // seconds: three frames of ordinary film
  const LEAST = 4;

  const contact = (a) => (a.steps && a.steps.hit != null ? a.steps.hit : a.t + (a.contactFix || 0));
  /* A run with every moment in an order that can happen. */
  function whole(a) {
    const s = a.steps;
    return !!s && ['set', 'start', 'plant', 'jump'].every((k) => Number.isFinite(s[k])) && s.start < s.plant && s.plant < s.jump && s.jump < contact(a) && s.set < contact(a);
  }
  const r3 = (n) => Math.round(n * 1000) / 1000;
  /* Everything in seconds. leave: first step after the set, so less than 0 is before it. */
  function measure(a) {
    if (!whole(a)) return null;
    const [s, hit] = [a.steps, contact(a)];
    return { leave: r3(s.start - s.set), plant: r3(s.plant - s.set), jump: r3(s.jump - s.set), hit: r3(hit - s.set), run: r3(s.jump - s.start), gather: r3(s.jump - s.plant), air: r3(hit - s.jump) };
  }

  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  const spread = (v) => { const m = mean(v); return v.length > 1 ? Math.sqrt(v.reduce((n, x) => n + (x - m) ** 2, 0) / (v.length - 1)) : 0; };

  /*
   * One hitter's runs, by set. Each is judged against that hitter's usual run on that set: off is how much later than usual they
   * left, and early or late means by a tenth of a second or more. rows: attack rows with marks.
   */
  function groups(rows) {
    const done = rows.map((r) => ({ ...r, k: measure(r.a) })).filter((r) => r.k);
    return VB.stats.mix(done, (r) => r.type || 'Other').map(({ id, rows: rs }) => {
      const usual = VB.touches.quantile(rs.map((r) => r.k.leave), 0.5);
      const runs = rs.map((r) => ({ ...r, off: r3(r.k.leave - usual) })).map((r) => ({ ...r, when: rs.length < LEAST ? null : r.off <= -LATE ? 'early' : r.off >= LATE ? 'late' : 'on' }));
      const stat = (k) => ({ mean: mean(rs.map((r) => r.k[k])), spread: spread(rs.map((r) => r.k[k])) });
      return { type: id, runs, usual, leave: stat('leave'), run: stat('run'), gather: stat('gather'), air: stat('air'), hit: stat('hit') };
    });
  }

  VB.approach = { MARKS, GUESS, LATE, LEAST, contact, whole, measure, groups };
})(typeof window !== 'undefined' ? window : globalThis);
