/*
 * How fast a set has to be: the time at which the block stops getting there, for each part of the net.
 * The seconds and the count of blockers both come from the stats file. Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const OPEN = ['none', 'one', 'gap']; // fewer than two blockers with their hands closed
  const LEAST = 24; // sets to one part of the net before a line is looked for
  const SIDE = 8; // and this many on each side of it
  const STEP = 0.05; // no finer than the file's own times deserve
  const TRIES = 400;
  const isOpen = (r) => OPEN.includes(r.wall);

  // The cut that parts open from closed best. Cuts are quick to try, so this works on plain arrays.
  function best(sec, open, group, cuts) {
    let top = null;
    for (const cut of cuts) {
      let [got, due, spread, fast] = [0, 0, 0, 0];
      for (const g of group) {
        let [a, k, both] = [0, 0, 0];
        for (const i of g) { const q = sec[i] < cut; if (q) a++; if (open[i]) { k++; if (q) both++; } }
        const n = g.length;
        fast += a;
        if (!a || a === n) continue;
        got += both; due += (a * k) / n; spread += (a * (n - a) * k * (n - k)) / (n * n * (n - 1));
      }
      if (fast < SIDE || sec.length - fast < SIDE || !(spread > 0)) continue;
      const z = (got - due) / Math.sqrt(spread);
      if (!top || z > top.z) top = { cut, z };
    }
    return top;
  }

  /*
   * rows: sets to one part of the net, each with `sec`, `wall` and `pass`. Gives the line and how often luck alone would find one
   * as clear: the open sets are dealt out again at random within each pass, and the best line looked for each time.
   */
  function line(rows) {
    const seen = rows.filter((r) => r.wall && r.sec != null);
    const out = { rows: seen, n: seen.length, cut: null, luck: 1, sure: false, enough: seen.length >= LEAST };
    if (!out.enough) return out;
    const sec = seen.map((r) => r.sec);
    const open = seen.map(isOpen);
    const group = [...VB.stats.groupBy(seen.map((r, i) => ({ pass: r.pass, i })), (x) => x.pass).values()].map((g) => g.map((x) => x.i));
    const cuts = [];
    const lo = Math.ceil(Math.min(...sec) / STEP);
    for (let k = lo; k * STEP < Math.max(...sec); k++) cuts.push(Math.round(k * STEP * 100) / 100);
    const top = best(sec, open, group, cuts);
    if (!top || top.z <= 0) return out;
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same answer every time the page is opened
    let as = 0;
    const deal = open.slice();
    for (let t = 0; t < TRIES; t++) {
      for (const g of group) for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deal[g[i]], deal[g[j]]] = [deal[g[j]], deal[g[i]]]; }
      const x = best(sec, deal, group, cuts);
      if (x && x.z >= top.z - 1e-9) as++;
    }
    const luck = (as + 1) / (TRIES + 1);
    return { ...out, cut: top.cut, z: top.z, luck, sure: luck <= 0.05, ...split(seen, top.cut) };
  }

  const split = (rows, cut) => ({ fast: rows.filter((r) => r.sec < cut), slow: rows.filter((r) => r.sec >= cut) });

  /* Sets by tenths of a second, open and closed apart. */
  function bins(rows, step = 0.1) {
    const by = VB.stats.groupBy(rows, (r) => Math.floor(r.sec / step + 1e-9));
    return [...by].sort((a, b) => a[0] - b[0]).map(([k, rs]) => ({ from: Math.round(k * step * 100) / 100, to: Math.round((k + 1) * step * 100) / 100, open: rs.filter(isOpen), closed: rs.filter((r) => !isOpen(r)) }));
  }

  VB.beat = { OPEN, LEAST, isOpen, line, split, bins };
})(typeof window !== 'undefined' ? window : globalThis);
