/*
 * Hitters against the block: how many blockers were up for each swing, and what a hitter does differently when there are more.
 * The count is whatever the stats file says. Swings tagged by hand have none. Pure functions.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  // In the order a hitter would like to see them. The file marks two blockers who did not close as a kind of its own.
  const KINDS = [
    { id: 'none', n: 0, label: 'No block' }, { id: 'one', n: 1, label: 'One blocker' }, { id: 'gap', n: 4, label: 'Two, with a gap' },
    { id: 'two', n: 2, label: 'Two blockers' }, { id: 'three', n: 3, label: 'Three blockers' },
  ];
  const kindOf = (n) => (KINDS.find((k) => k.n === n) || {}).id || null;
  const many = (kind) => kind === 'gap' || kind === 'two' || kind === 'three';

  /* Each swing's kind of block, by attack id. */
  function kinds(pack, attacks) {
    const out = new Map();
    if (pack) for (const a of attacks) {
      const hit = a.rally && (pack.rallies[a.rally[0]] || { hits: [] }).hits[a.rally[1]];
      const k = hit && hit.blockers != null ? kindOf(hit.blockers) : null;
      if (k) out.set(a.id, k);
    }
    return out;
  }

  const deep = (r) => r.zone9 != null && [1, 6, 5].includes(r.zone9);
  const aimed = (r) => r.shotGroup === 'line' || r.shotGroup === 'cross'; // a hard swing with no direction says nothing about either
  const CHANGES = [
    { id: 'line', of: aimed, is: (r) => r.shotGroup === 'line', say: 'hit line rather than cross' },
    { id: 'off', of: (r) => r.shotGroup, is: (r) => r.shotGroup === 'off', say: 'tip or roll' },
    { id: 'tool', of: (r) => r.shotGroup, is: (r) => r.shot === 'tool', say: 'hit off the block' },
    { id: 'deep', of: (r) => r.zone9 != null, is: deep, say: 'go deep' },
    { id: 'miss', of: () => true, is: (r) => r.result === 'error', say: 'miss' },
  ];
  /* What changes from the first swings to the second, surest first: { id, say, was, now, z, rows }. rows: the second swings that did it. */
  function changes(few, more, least = 6) {
    return CHANGES.map((c) => {
      const [a, b] = [few, more].map((rs) => rs.filter(c.of));
      if (a.length < least || b.length < least) return null;
      const [ka, kb] = [a, b].map((rs) => rs.filter(c.is).length);
      const p = (ka + kb) / (a.length + b.length);
      const z = p > 0 && p < 1 ? (kb / b.length - ka / a.length) / Math.sqrt(p * (1 - p) * (1 / a.length + 1 / b.length)) : 0;
      return { id: c.id, say: c.say, was: ka / a.length, now: kb / b.length, z, rows: b.filter(c.is), n: b.length };
    }).filter((c) => c && Math.abs(c.z) >= 1).sort((x, y) => Math.abs(y.z) - Math.abs(x.z));
  }

  VB.wall = { KINDS, kindOf, many, kinds, changes };
})(typeof window !== 'undefined' ? window : globalThis);
