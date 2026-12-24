/*
 * Player goals: a target on one of the season's measures, and how each match did against it. Kept by team and player number as
 * { teamId: { num: { measure: target } } }. Pure functions over `VB.season.track`.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const metrics = () => VB.season.METRICS.filter((k) => k.player);
  const isShare = (k) => k.ends[1] === 1 && k.ends[0] === 0;

  /* What a coach typed, as the measure counts it: "35" or "35%" is 0.35, ".250" or "250" is hitting .250, "2.1" is a pass average. Null if it cannot be a target. */
  function parse(text, k) {
    const t = String(text == null ? '' : text).trim().replace(',', '.').replace('−', '-');
    if (!/^-?\d*\.?\d+\s*%?$/.test(t)) return null;
    let v = parseFloat(t);
    if (isShare(k)) { if (/%$/.test(t) || !/\./.test(t) || v > 1) v /= 100; } else if (k.key === 'hit' && !/\./.test(t) && Math.abs(v) > 1) v /= 1000;
    v = Math.round(v * 1000) / 1000;
    return v >= k.ends[0] && v <= k.ends[1] && v !== 0 || (v === 0 && !k.up) ? v : null;
  }
  const typed = (v, k) => (isShare(k) ? String(Math.round(v * 1000) / 10) : k.fmt(v));

  const near = 1e-9;
  const meets = (v, target, k) => (k.up ? v >= target - near : v <= target + near);
  /* How much better one match had to be: whole kills, passes or serves. 0 when it got there. */
  function short(x, target, k) {
    const sum = x.vals.reduce((a, b) => a + b, 0);
    return Math.max(0, Math.ceil((k.up ? target * x.n - sum : sum - target * x.n) - 1e-6));
  }
  const WORDS = {
    hit: (n) => `${n} more kill${n > 1 ? 's' : ''} or ${n} fewer error${n > 1 ? 's' : ''}`, kill: (n) => `${n} more kill${n > 1 ? 's' : ''}`, first: (n) => `${n} more first-ball kill${n > 1 ? 's' : ''}`,
    pass: (n) => (n > 1 ? `${n} passes one grade better` : 'one pass a grade better'), opass: (n) => (n > 1 ? `${n} passes forced one grade worse` : 'one pass forced a grade worse'),
    ace: (n) => `${n} more ace${n > 1 ? 's' : ''}`, miss: (n) => `${n} fewer missed serve${n > 1 ? 's' : ''}`,
  };
  /* t: a track of one player's measure. Where they stand, which matches got there, and what the last one lacked. */
  function status(t, target) {
    const k = t.metric;
    const list = t.list.map((x) => ({ ...x, met: meets(x.v, target, k), lacks: short(x, target, k) }));
    const last = list[list.length - 1];
    return { target, metric: k, list, now: t.mean, n: t.n, met: meets(t.mean, target, k), times: list.filter((x) => x.met).length, last, need: last.lacks ? WORDS[k.key](last.lacks) : null };
  }

  const plain = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  /* Only what can be a goal, from a file. */
  function clean(teams) {
    const out = {};
    if (plain(teams)) for (const [team, byNum] of Object.entries(teams)) if (plain(byNum)) for (const [num, goals] of Object.entries(byNum)) if (plain(goals)) for (const [key, v] of Object.entries(goals)) {
      const k = metrics().find((x) => x.key === key);
      if (k && Number.isFinite(v) && v >= k.ends[0] && v <= k.ends[1]) ((out[team] = out[team] || {})[num] = out[team][num] || {})[key] = v;
    }
    return out;
  }
  /* Two sets of goals as one. Where both have one, the second wins. */
  function join(a, b) {
    const out = clean(a);
    for (const [team, byNum] of Object.entries(clean(b))) for (const [num, goals] of Object.entries(byNum)) { const t = (out[team] = out[team] || {}); t[num] = { ...(t[num] || {}), ...goals }; }
    return out;
  }

  VB.goals = { metrics, parse, typed, meets, short, status, clean, join };
})(typeof window !== 'undefined' ? window : globalThis);
