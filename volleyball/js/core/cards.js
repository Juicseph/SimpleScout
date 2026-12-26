/*
 * Wristband cards: numbered serve targets and plays, as on a quarterback's wrist. The coach calls a number and everyone reads it off.
 *
 * A call is { id, n, kind: 'serve' | 'play' | 'other', say, at, src }. say is what the card reads, at is where a serve should come down
 * (metres across from the server's left and past the net). src says where it came from and stays when the coach rewords it: 'zone|1',
 * 'pass|15|6' (that passer, in zone 6), 'set|2|Go' (hitter and set), 'play|<id>' from the playbook, or 'own|...'.
 */
(function (root) {
  'use strict';
  const VB = (root.VB = root.VB || {});
  const KINDS = ['serve', 'play', 'other'];
  const SIZES = [
    { id: 's', name: 'Small', w: 3.5, h: 2 },
    { id: 'm', name: 'Medium', w: 4.25, h: 2.5 },
    { id: 'l', name: 'Large', w: 4.75, h: 2.75 },
    { id: 'own', name: 'My own', w: 4.25, h: 2.5 },
  ];
  const MOST = 60;
  const LONG = 24; // letters that fit one line

  // The nine zones as the server looks at them: deep row first, their right back (1) on the left.
  const ZONES = [[1, 6, 5], [9, 8, 7], [2, 3, 4]].flatMap((row, i) => row.map((z, k) => ({ z, at: [1.5 + 3 * k, 7.5 - 3 * i], say: i === 0 ? `Deep ${z}` : i === 2 ? `Short ${z}` : `Zone ${z}` })));

  /*
   * What to put on a first card. passers: VB.matchup.passers of their film, plays: the coach's own, sets: [{num, type}] the coach's
   * hitters get most, used when there are no plays yet.
   */
  function suggest({ passers = null, plays = [], sets = [] } = {}) {
    const out = [];
    const put = (c) => { if (!out.some((x) => x.src === c.src)) out.push(c); };
    if (passers) VB.matchup.ORDER.forEach((rot) => { const t = target(passers, rot); if (t) put(t); });
    for (const z of [1, 6, 5, 2, 3, 4]) put(zone(z));
    if (plays.length) plays.slice(0, 14).forEach((p) => put(play(p)));
    else sets.slice(0, 8).forEach((p) => put(set(p)));
    return inOrder(out.map((c, i) => ({ id: 'c' + i, ...c })));
  }
  const zone = (z) => { const q = ZONES.find((x) => x.z === z); return { kind: 'serve', say: q.say, at: [...q.at], src: `zone|${z}` }; };
  const play = (p) => ({ kind: 'play', say: p.name.slice(0, LONG), at: null, src: `play|${p.id}` });
  const set = (p) => ({ kind: 'play', say: `${VB.plays.setName(p.type)} to #${p.num}`.slice(0, LONG), at: null, src: `set|${p.num}|${p.type}` });
  const passer = (num) => ({ kind: 'serve', say: `#${num}`, at: null, src: `pass|${num}|` });
  const own = (kind, say) => ({ kind, say, at: null, src: `own|${say}` });
  // Who to serve in one of their rotations, and where that player passes from.
  function target(passers, rot) {
    const v = VB.matchup.serveAt(passers, rot);
    if (!v.best) return null;
    const at = v.spot ? VB.touches.flip(v.spot) : null;
    const z = at && VB.geo.landingZone(at, 9);
    const ok = typeof z === 'number';
    return { kind: 'serve', say: `#${v.best.num}${ok ? ` in ${z}` : ''}`, at: ok ? at : null, src: `pass|${v.best.num}|${ok ? z : ''}` };
  }

  /* Numbers. Each kind starts on a new ten where there is room, so 1 to 9 are serves, 11 and up plays. */
  function inOrder(calls) {
    let n = 1;
    const of = new Map();
    const roomy = KINDS.reduce((s, k) => s + Math.ceil((calls.filter((c) => c.kind === k).length + 1) / 10) * 10, 0) <= 100;
    for (const k of KINDS) {
      const list = calls.filter((c) => c.kind === k);
      for (const c of list) of.set(c.id, n++);
      if (roomy && list.length) n = Math.ceil((n - 1) / 10) * 10 + 1;
    }
    return calls.map((c) => ({ ...c, n: of.get(c.id) }));
  }
  // Every number means something else than before, wherever there is more than one way to deal them.
  function mixed(calls, rnd = Math.random) {
    let best = null;
    for (let go = 0; go < 30; go++) {
      const ns = calls.map((_, i) => i + 1);
      for (let i = ns.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ns[i], ns[j]] = [ns[j], ns[i]]; }
      const same = calls.filter((c, i) => c.n === ns[i]).length;
      if (!best || same < best.same) best = { ns, same };
      if (!same) break;
    }
    return calls.map((c, i) => ({ ...c, n: best.ns[i] }));
  }
  // A new call: the first free number after its own kind.
  function add(calls, call) {
    const used = new Set(calls.map((c) => c.n));
    let n = Math.max(0, ...calls.filter((c) => c.kind === call.kind).map((c) => c.n)) + 1;
    if (n === 1 && calls.length) n = Math.max(...used) + 1;
    while (used.has(n)) n++;
    if (n > 99) { n = 1; while (used.has(n)) n++; }
    return calls.length >= MOST ? calls : [...calls, { ...call, n }];
  }
  // The coach gives a call another number. Whoever had it takes the old one.
  function renumber(calls, id, n) {
    const me = calls.find((c) => c.id === id);
    if (!me || !Number.isInteger(n) || n < 1 || n > 99) return calls;
    return calls.map((c) => (c === me ? { ...c, n } : c.n === n ? { ...c, n: me.n } : c));
  }

  /*
   * The biggest type that fits. w, h in inches for one window; wide(text) in ems. The columns read down, by number.
   * Gives { cols, rows, pt, cells } per window.
   */
  const LINE = 1.36; // row height in ems
  const TILE = 1.75; // the number
  const ART = 1.5; // the little court of a serve
  function layout(calls, { w, h, windows = 1 }, wide) {
    const all = calls.slice().sort((a, b) => a.n - b.n);
    const per = Math.ceil(all.length / windows) || 1;
    const size = [w * 72 - 8, h * 72 - 17]; // points inside the edge and the strip with the name
    let best = null;
    for (let cols = 1; cols <= 5; cols++) {
      const rows = Math.ceil(per / cols);
      const ems = Math.max(...all.map((c) => TILE + (c.at ? ART : 0.25) + wide(c.say) + 0.5), 4);
      const pt = Math.min(size[1] / rows / LINE, size[0] / cols / ems, 15);
      if (!best || pt > best.pt + 0.05) best = { cols, rows, pt };
    }
    const cells = Array.from({ length: windows }, (_, i) => all.slice(i * per, (i + 1) * per)).filter((x, i) => x.length || !i);
    return { ...best, pt: Math.floor(best.pt * 10) / 10, cells, small: best.pt < 6.5 };
  }

  const num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;
  const call = (c) => !!c && typeof c.id === 'string' && KINDS.includes(c.kind) && typeof c.say === 'string' && typeof c.src === 'string' && c.say.length <= LONG && Number.isInteger(c.n) && num(c.n, 1, 99) && (c.at == null || (Array.isArray(c.at) && c.at.length === 2 && c.at.every((v) => num(v, -1, 10))));
  const valid = (d) => !!d && Array.isArray(d.calls) && d.calls.length <= MOST && d.calls.every(call) && new Set(d.calls.map((c) => c.n)).size === d.calls.length;

  VB.cards = { KINDS, SIZES, ZONES, MOST, LONG, suggest, zone, target, play, set, passer, own, inOrder, mixed, add, renumber, layout, valid, LINE, TILE, ART };
})(typeof window !== 'undefined' ? window : globalThis);
