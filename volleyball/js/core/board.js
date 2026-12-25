/*
 * Reads the score off the graphic in broadcast film. The coach boxes each team's score once and types what it says there; the rest comes
 * from the film. Pure functions: pictures in, points out.
 *
 * `VB.board.code` is this file as text, so a page opened from a folder can run it in a worker.
 *
 * A look: { t, A, B }, each side { w, h, rgba } cut from the film at time t, or null.
 * Digits are told apart by shape, against digits drawn in many typefaces at first and then against this film's own. A single picture is
 * never trusted by itself: the whole match has to make sense as volleyball, one point at a time, sets starting at 0-0.
 */
(function (root, make) {
  make(root);
  root.VB.board.code = `(${make})(self)`; // the same code as text, for a worker
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  const VB = (root.VB = root.VB || {});
  const [GW, GH] = [12, 18]; // a digit is compared at this size
  const TOP = 46; // scores go up to 45

  /* ---------------- one box into digits ---------------- */
  // The split of a list of values that leaves the two sides most alike within and most different between.
  function split(v) {
    const n = new Float64Array(256);
    for (const x of v) n[x | 0]++;
    let all = 0;
    for (let i = 0; i < 256; i++) all += i * n[i];
    let [w, sum, best, at, lo, hi] = [0, 0, -1, 127, 0, 255];
    for (let i = 0; i < 255; i++) {
      w += n[i]; sum += i * n[i];
      if (!w || w === v.length) continue;
      const [a, b] = [sum / w, (all - sum) / (v.length - w)];
      const s = w * (v.length - w) * (a - b) ** 2;
      if (s > best) { best = s; at = i; lo = a; hi = b; }
    }
    return { at: at + 0.5, lo, hi, gap: hi - lo };
  }

  /*
   * How much of each dot is ink, 0 to 1, and the two colors. Looked at in whichever of red, green, blue and brightness tells the ink from
   * the panel best, so white on red and yellow on blue both work.
   */
  function ink({ w, h, rgba }, home) {
    const n = w * h;
    let best = null;
    for (let c = 0; c < 4; c++) {
      const v = new Float32Array(n);
      for (let i = 0; i < n; i++) v[i] = c === 3 ? rgba[i * 4] * 0.299 + rgba[i * 4 + 1] * 0.587 + rgba[i * 4 + 2] * 0.114 : rgba[i * 4 + c];
      const s = split(v);
      if (!best || s.gap > best.s.gap * 1.08) best = { v, s };
    }
    const { v, s } = best;
    // The panel is what runs along the edge of the box.
    let high = 0;
    let edge = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) { edge++; if (v[y * w + x] > s.at) high++; }
    let bright = high > edge / 2;
    if (home) { // the panel has the color it had when the coach read it
      const [m, n] = [[0, 0, 0, 0], [0, 0, 0, 0]];
      for (let i = 0; i < w * h; i++) { const k = v[i] > s.at ? m : n; for (let c = 0; c < 3; c++) k[c] += rgba[i * 4 + c]; k[3]++; }
      const [p, q] = [m, n].map((k) => Math.hypot(...home.map((x, c) => x - k[c] / (k[3] || 1))));
      if (Math.abs(p - q) > 30) bright = p < q;
    }
    const out = new Float32Array(n);
    const [p, q] = bright ? [s.hi, s.lo] : [s.lo, s.hi];
    const color = { panel: [0, 0, 0, 0], ink: [0, 0, 0, 0] };
    for (let i = 0; i < n; i++) {
      out[i] = Math.max(0, Math.min(1, (v[i] - p) / (q - p || 1)));
      const k = out[i] < 0.25 ? color.panel : out[i] > 0.75 ? color.ink : null;
      if (k) { for (let c = 0; c < 3; c++) k[c] += rgba[i * 4 + c]; k[3]++; }
    }
    const mean = (k) => (k[3] ? k.slice(0, 3).map((x) => x / k[3]) : null);
    return { w, h, a: out, gap: s.gap, panel: mean(color.panel), ink: mean(color.ink), edge: bright ? high / edge : 1 - high / edge };
  }

  // The parts of the ink that hang together.
  function parts(I) {
    const { w, h, a } = I;
    const seen = (I.of = new Uint16Array(w * h)); // which part each dot belongs to
    const out = [];
    const stack = [];
    for (let i = 0; i < w * h; i++) {
      if (seen[i] || a[i] < 0.5) continue;
      const id = out.length + 1;
      seen[i] = id; stack.push(i);
      const b = { x0: w, x1: 0, y0: h, y1: 0, n: 0, ids: [id] };
      while (stack.length) {
        const k = stack.pop();
        const [x, y] = [k % w, (k / w) | 0];
        b.n++; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x + 1); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y + 1);
        for (const j of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, y ? k - w : -1, y < h - 1 ? k + w : -1]) if (j >= 0 && !seen[j] && a[j] >= 0.5) { seen[j] = id; stack.push(j); }
      }
      out.push(b);
    }
    return out;
  }

  // A box drawn a little too big takes in the frame of the graphic or what is next to it. That comes off, a strip at a time. A strip is frame
  // when it starts at the edge of the box or runs all the way across it. The bar of a 7 or the side of a 0 does neither: panel is around it.
  function trim(box, home) {
    let { w, h, rgba } = box;
    for (let turn = 0; turn < 3; turn++) {
      const I = ink({ w, h, rgba }, home);
      const row = (y) => { let s = 0; for (let x = 0; x < w; x++) s += I.a[y * w + x] > 0.4; return s / w; };
      const col = (x) => { let s = 0; for (let y = 0; y < h; y++) s += I.a[y * w + x] > 0.4; return s / h; };
      const some = (n, on) => { for (let i = 0; i < n; i++) if (on(i)) return true; return false; };
      const [mx, my] = [Math.max(2, Math.round(w * 0.04)), Math.max(2, Math.round(h * 0.06))];
      const across = { row: (y) => some(mx, (i) => I.a[y * w + i] > 0.4) && some(mx, (i) => I.a[y * w + w - 1 - i] > 0.4), col: (x) => some(my, (i) => I.a[i * w + x] > 0.4) && some(my, (i) => I.a[(h - 1 - i) * w + x] > 0.4) };
      const deep = (n, f, full, far) => {
        const at = (i) => (far == null ? i : far - i);
        const edge = Math.max(f(at(0)), f(at(1))) > 0.2;
        let k = 0;
        for (let i = 0; i < n; i++) if (f(at(i)) > 0.42 && (edge || full(at(i)))) k = i + 1;
        return k ? k + 1 : 0;
      };
      const [nh, nw] = [Math.round(h * 0.13), Math.round(h * 0.16)];
      const [t, b, l, r] = [deep(nh, row, across.row), deep(nh, row, across.row, h - 1), deep(nw, col, across.col), deep(nw, col, across.col, w - 1)];
      if (!(t + b + l + r)) return { w, h, rgba, I };
      const [W, H] = [w - l - r, h - t - b];
      if (W < 8 || H < 12) return { w, h, rgba, I };
      const out = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) out.set(rgba.subarray(((y + t) * w + l) * 4, ((y + t) * w + l + W) * 4), y * W * 4);
      [w, h, rgba] = [W, H, out];
    }
    return { w, h, rgba, I: ink({ w, h, rgba }, home) };
  }

  /*
   * The digits in a box, left to right: [{ g: the shape on a small grid, r: how wide for its height }], or [] when it does not look like a
   * score. home: the color of the panel, once it is known.
   */
  function digits(whole, home) {
    const box = trim(whole, home);
    const { I } = box;
    const none = { list: [], I };
    if (I.gap < 28) return none;
    // Slivers along the edge are the frame, or the film next to it.
    const rim = (b) => (b.x0 === 0 || b.y0 === 0 || b.x1 === box.w || b.y1 === box.h) && Math.min(b.x1 - b.x0, b.y1 - b.y0) < box.h * 0.13;
    let P = parts(I).filter((b) => b.n > 6 && !rim(b));
    // Pieces of one digit stacked over each other, as in a digit made of bars, belong together.
    P.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const over = Math.min(P[i].x1, P[j].x1) - Math.max(P[i].x0, P[j].x0);
      const beside = Math.min(P[i].y1, P[j].y1) - Math.max(P[i].y0, P[j].y0); // two leaning digits also overlap, but side by side
      if (over > 0.5 * Math.min(P[i].x1 - P[i].x0, P[j].x1 - P[j].x0) && beside < 0.4 * Math.min(P[i].y1 - P[i].y0, P[j].y1 - P[j].y0)) {
        const [a, b] = [P[i], P[j]];
        if (Math.max(a.y1, b.y1) - Math.min(a.y0, b.y0) > box.h * 0.97 && Math.min(a.n, b.n) < 0.2 * Math.max(a.n, b.n)) continue;
        P[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1), n: a.n + b.n, ids: [...a.ids, ...b.ids] };
        P.splice(j, 1); j = i;
      }
    }
    const tall = Math.max(0, ...P.map((b) => b.y1 - b.y0));
    if (tall < box.h * 0.34) return none;
    P = P.filter((b) => b.y1 - b.y0 > tall * 0.72 && (b.x1 - b.x0) > 1);
    if (!P.length || P.length > 2) return none;
    // Two digits that touch look like one wide one. When it could be either, both ways of seeing it are kept.
    const [b] = P;
    const wide = (b.x1 - b.x0) / (b.y1 - b.y0);
    if (P.length === 1 && wide >= 0.55) {
      const two = halves(I, b).map((x) => shape(I, x));
      if (two.length === 2 && wide >= 1.15) return { I, list: two };
      if (two.length === 2) return { I, list: [shape(I, b)], or: two };
    }
    return { I, list: P.map((x) => shape(I, x)) };
  }
  // How far a part leans: the slope that stands it upright, and the height it turns about.
  function slope(I, b, at) {
    let [n, mx, my] = [0, 0, 0];
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) { const v = at(x, y); n += v; mx += v * x; my += v * y; }
    mx /= n || 1; my /= n || 1;
    let [xy, yy] = [0, 1e-6];
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) { const v = at(x, y); xy += v * (x - mx) * (y - my); yy += v * (y - my) ** 2; }
    return [Math.max(-0.45, Math.min(0.45, xy / yy)), my];
  }
  const inkOf = (I, b) => (x, y) => { const k = y * I.w + x; return I.of[k] && !b.ids.includes(I.of[k]) ? 0 : b.cut && (x - b.cut.lean * (y - b.cut.my) - b.cut.u) * b.cut.side < 0 ? 0 : I.a[k]; };
  // Cut in two along the line that crosses the least ink. The line may lean, as many broadcast typefaces do.
  function halves(I, b) {
    const at = inkOf(I, b);
    const my = (b.y0 + b.y1) / 2;
    const [H, mid] = [b.y1 - b.y0, (b.x0 + b.x1) / 2];
    let [u, lean, low] = [mid, 0, Infinity];
    for (const k of [0, -0.08, -0.16, -0.24, -0.32, 0.08]) {
      const col = new Map();
      for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) { const c = Math.round(x - k * (y - my)); col.set(c, (col.get(c) || 0) + at(x, y)); }
      for (let c = Math.round(mid - (b.x1 - b.x0) * 0.24); c <= mid + (b.x1 - b.x0) * 0.24; c++) {
        const v = (col.get(c) || 0) + Math.abs(c - mid) * 0.02 * H + Math.abs(k) * 0.08 * H;
        if (v < low) { low = v; u = c; lean = k; }
      }
    }
    return [-1, 1].map((side) => {
      const c = { ...b, cut: { lean, my, u: u + side * 0.5, side } };
      const g = inkOf(I, c);
      const o = { ...c, x0: I.w, x1: 0, y0: I.h, y1: 0 };
      for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (g(x, y) >= 0.5) { o.x0 = Math.min(o.x0, x); o.x1 = Math.max(o.x1, x + 1); o.y0 = Math.min(o.y0, y); o.y1 = Math.max(o.y1, y + 1); }
      return o;
    }).filter((o) => o.x1 > o.x0 + 1 && o.y1 - o.y0 > (b.y1 - b.y0) * 0.7);
  }
  /*
   * The part of the picture under b, stood upright and at the size digits are compared at, with the mean taken out. Many broadcast
   * typefaces lean, so the lean is measured and taken off. Gives { g, r: how wide for its height }.
   */
  function shape(I, b) {
    const [W, H] = [b.x1 - b.x0, b.y1 - b.y0];
    const at = inkOf(I, b); // not the ink of the digit next to it
    const [lean, my] = slope(I, b, at);
    let [lo, hi] = [Infinity, -Infinity];
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (at(x, y) >= 0.5) { const u = x - lean * (y - my); lo = Math.min(lo, u); hi = Math.max(hi, u + 1); }
    if (!(hi > lo)) [lo, hi] = [b.x0, b.x1];
    const g = new Float32Array(GW * GH);
    const K = 3; // looks a side in every small square
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      let s = 0;
      for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
        const v = b.y0 + ((y + (i + 0.5) / K) * H) / GH - 0.5;
        const u = lo + ((x + (j + 0.5) / K) * (hi - lo)) / GW + lean * (v - my) - 0.5;
        const [u0, v0] = [Math.floor(u), Math.floor(v)];
        const [fu, fv] = [u - u0, v - v0];
        const p = (q, w) => (q < b.x0 || q >= b.x1 || w < b.y0 || w >= b.y1 ? 0 : at(q, w));
        s += (p(u0, v0) * (1 - fu) + p(u0 + 1, v0) * fu) * (1 - fv) + (p(u0, v0 + 1) * (1 - fu) + p(u0 + 1, v0 + 1) * fu) * fv;
      }
      g[y * GW + x] = s / (K * K);
    }
    return { g: even(g), r: (hi - lo) / H, b };
  }
  function even(g) {
    let m = 0;
    for (const x of g) m += x / g.length;
    let s = 0;
    for (const x of g) s += (x - m) ** 2;
    s = Math.sqrt(s) || 1;
    return g.map((x) => (x - m) / s);
  }

  /* ---------------- which digit ---------------- */
  // book: [{ d, g, r }]. How unlike each digit a shape is, 0 to about 2.
  function unlike(x, book) {
    const out = new Array(10).fill(2);
    for (const k of book) {
      let c = 0;
      for (let i = 0; i < x.g.length; i++) c += x.g[i] * k.g[i];
      const wide = Math.abs(Math.log((x.r + 0.08) / (k.r + 0.08)));
      const v = 1 - c + (k.own ? 0.35 : 0.18) * wide;
      if (v < out[k.d]) out[k.d] = v;
    }
    return out;
  }
  // The cost of every score for one box: small when it looks like that number, never more than CAP, which is what a box nobody can read gets.
  const CAP = 5;
  function costs(d, book, step) {
    const ways = [d.list, d.or].filter((l) => l && l.length).map((list) => { const U = list.map((x) => unlike(x, book)); const least = U.map((u) => Math.min(...u)); return { n: list.length, U, least, off: least.reduce((a, b) => a + b, 0) / list.length }; });
    if (!ways.length || Math.min(...ways.map((w) => Math.max(...w.least))) > step * 6) return null; // not digits at all
    const best = Math.min(...ways.map((w) => w.off));
    const out = new Float32Array(TOP).fill(CAP);
    for (const w of ways) for (let n = 0; n < TOP; n++) {
      const s = String(n);
      if (s.length !== w.n) continue;
      let c = w.off - best;
      for (let i = 0; i < s.length; i++) c += w.U[i][+s[i]] - w.least[i] * 0.6;
      out[n] = Math.min(out[n], c / step);
    }
    return out;
  }

  /* ---------------- the whole film ---------------- */
  const POINT = 1.6;
  const BACK = 9; // a point taken away again
  const over = (a, b) => (Math.max(a, b) >= 25 && Math.abs(a - b) >= 2 ? 1.5 : Math.max(a, b) >= 15 && Math.abs(a - b) >= 2 ? 4 : 16);
  /*
   * The most believable run of scores. seen: [{ t, a: costs or null, b }] in order of time; known: a map from a look to the score the
   * coach read there.
   * Two points a few seconds apart do not happen, so each score is kept in four states: 0 as it stands, 1 and 2 a point was just made,
   * 3 a point was just taken away. Every five seconds of film brings a state one step nearer to 0.
   * Gives [{ a, b, sets begun since the start, steps }].
   */
  const SOON = [0, 3, 8, 0];
  function path(seen, known) {
    const N = TOP;
    const S = N * N;
    const L = 4;
    const LOST = known && known.size > 1 ? 1e8 : 160; // a score this far behind the best one is given up, unless the coach has set some right
    let cost = new Float32Array(S * L).fill(1e9);
    cost.fill(0, 0, S);
    const back = []; // for each look, its rounds of steps
    const load = (i, c) => {
      const { a, b } = seen[i];
      const told = known && known.get(i);
      for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
        const v = (a ? a[x] : CAP * 0.5) + (b ? b[y] : CAP * 0.5) + (told && (told[0] !== x || told[1] !== y) ? 400 : 0);
        for (let l = 0; l < L; l++) c[l * S + x * N + y] += v;
      }
    };
    load(0, cost);
    for (let i = 1; i < seen.length; i++) {
      // Time passing.
      const ticks = Math.floor(seen[i].t / 5) - Math.floor(seen[i - 1].t / 5);
      let aged = null;
      if (ticks) {
        const c = new Float32Array(S * L).fill(1e9);
        const was = new Uint8Array(S * 2); // where state 0 and state 1 came from
        for (let j = 0; j < S; j++) {
          let [m, f] = [cost[j], 0];
          for (let l = 1; l < L; l++) if ((l !== 2 || ticks > 1) && cost[l * S + j] < m) { m = cost[l * S + j]; f = l; }
          c[j] = m; was[j] = f;
          if (ticks === 1) { c[S + j] = cost[2 * S + j]; was[S + j] = 2; }
        }
        cost = c; aged = was;
      }
      // A point and a change of mind can both come between two looks, but not within a second or two.
      const rounds = seen[i].t - seen[i - 1].t > 2.5 ? 2 : 1;
      const step = { aged, rounds: [] };
      let least = Infinity;
      for (let j = 0; j < S * L; j++) if (cost[j] < least) least = cost[j];
      const lost = least + LOST;
      for (let k = 0; k < rounds; k++) {
        const next = cost.slice();
        const from = new Uint8Array(S * L); // 0 stayed; else the kind of step times 4 and the state it came from
        let [zero, zat] = [Infinity, 0];
        for (let l = 0; l < L; l++) {
          const o = l * S;
          const [gain, loss] = [POINT + SOON[l], BACK + (l === 3 ? 20 : 0)];
          for (let j = 0; j < S; j++) {
            const c = cost[o + j];
            if (c > lost) continue;
            const y = j % N;
            const x = (j - y) / N;
            if (x < N - 1 && c + gain < next[2 * S + j + N]) { next[2 * S + j + N] = c + gain; from[2 * S + j + N] = 4 + l; }
            if (y < N - 1 && c + gain < next[2 * S + j + 1]) { next[2 * S + j + 1] = c + gain; from[2 * S + j + 1] = 8 + l; }
            if (x && c + loss < next[3 * S + j - N]) { next[3 * S + j - N] = c + loss; from[3 * S + j - N] = 12 + l; }
            if (y && c + loss < next[3 * S + j - 1]) { next[3 * S + j - 1] = c + loss; from[3 * S + j - 1] = 16 + l; }
            if (j) { const z = c + over(x, y); if (z < zero) { zero = z; zat = o + j; } }
          }
        }
        if (zero < next[0]) { next[0] = zero; from[0] = 20; }
        cost = next;
        step.rounds.push({ from, zat });
      }
      back.push(step);
      load(i, cost);
    }
    let j = cost.reduce((m, c, i) => (c < cost[m] ? i : m), 0);
    const out = new Array(seen.length);
    let sets = 0;
    for (let i = seen.length - 1; i >= 0; i--) {
      const steps = [];
      out[i] = { a: ((j % S) / N) | 0, b: (j % S) % N, sets, steps };
      if (!i) break;
      const { aged, rounds } = back[i - 1];
      for (let k = rounds.length - 1; k >= 0; k--) {
        const { from, zat } = rounds[k];
        const f = from[j];
        if (f) {
          const [kind, l] = [f >> 2, f & 3];
          steps.unshift(kind);
          if (kind === 5) { sets--; j = zat; } else j = l * S + (j % S) + [0, -N, -1, N, 1][kind];
        }
      }
      if (aged && j < 2 * S) j = aged[j] * S + (j % S);
    }
    out.forEach((x) => { x.sets -= sets; });
    return out;
  }

  // Some columns of a picture.
  function cols({ w, h, rgba }, l, r) {
    const W = r - l;
    if (!l && W === w) return { w, h, rgba };
    const out = new Uint8ClampedArray(W * h * 4);
    for (let y = 0; y < h; y++) out.set(rgba.subarray((y * w + l) * 4, (y * w + r) * 4), y * W * 4);
    return { w: W, h, rgba: out };
  }
  // How much ink runs off the left and the right side of a picture, as a share of its height.
  function sides(c, home) {
    const { w, h, a } = ink(c, home);
    const out = [0, 0];
    for (let y = 0; y < h; y++) { if (a[y * w] > 0.5 || a[y * w + 1] > 0.5) out[0] += 1 / h; if (a[y * w + w - 1] > 0.5 || a[y * w + w - 2] > 0.5) out[1] += 1 / h; }
    return out;
  }
  /*
   * A box drawn around a 7 or an 11 is too narrow for a 20. So the film is cut wider than the box (each side of a look has `in`: the columns
   * of the coach's box), and this finds how much of that to use on the left and the right: whatever makes the most looks readable.
   * Gives { A: [first column, last column], B }.
   */
  function room(looks, known, book) {
    const at = looks.reduce((m, l, i) => (Math.abs(l.t - known.t) < Math.abs(looks[m].t - known.t) ? i : m), 0);
    const some = looks.filter((_, i) => i % Math.max(1, Math.floor(looks.length / 140)) === 0);
    const fit = {};
    for (const [k, n] of [['A', known.a], ['B', known.b]]) {
      const [x0, x1] = looks[at][k].in;
      const more = [0, 1, 2, 3].flatMap((l) => [0, 1, 2, 3].map((r) => [l, r])).sort((p, q) => q[0] + q[1] - p[0] - p[1]); // the widest first: a smaller one has to read better
      let best = null;
      for (const [l, r] of more) {
        const to = [Math.round(x0 - (x0 * l) / 3), Math.round(x1 + ((looks[at][k].w - x1) * r) / 3)];
        const home = digits(cols(looks[at][k], ...to));
        const say = costs(home, book, 0.1);
        if (!say || say[n] > 4) continue; // it has to keep the number the coach read
        const usual = sides(cols(looks[at][k], ...to), home.I.panel); // what is there all the time is the graphic, not a digit cut in two
        let sum = 0;
        for (const x of some) {
          const c = cols(x[k], ...to);
          const d = digits(c, home.I.panel);
          if (!d.list.length || far(d.I.panel, home.I.panel) > 70) continue;
          if (sides(c, home.I.panel).some((v, i) => v > usual[i] + 0.08)) continue;
          const off = (list) => list.reduce((m, q) => m + Math.min(...unlike(q, book)), 0) / list.length;
          sum += Math.max(0, 1 - Math.min(off(d.list), d.or ? off(d.or) : 9) / 0.3);
        }
        if (!best || sum > best.sum * 1.04 + 1) best = { sum, to };
      }
      fit[k] = best ? best.to : [x0, x1];
    }
    return fit;
  }

  const far = (p, q) => (p && q ? Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) : 0);

  /*
   * Everything the looks say. looks: [{ t, A, B }] in order. known: [{ t, a, b, set }], what the coach read, the first one when the boxes
   * were drawn. book: digits to start from.
   * Learns this film's own digits as it goes and reads it all again with them. before: an earlier reading of fewer looks, to go on from.
   */
  function read(looks, known, book, before) {
    const near = (t) => looks.reduce((m, l, i) => (Math.abs(l.t - t) < Math.abs(looks[m].t - t) ? i : m), 0);
    const spots = new Map(known.map((k) => [near(k.t), [k.a, k.b]]));
    const at = near(known[0].t);
    if (!looks[at].H) looks[at].H = { A: looks[at].A && digits(looks[at].A), B: looks[at].B && digits(looks[at].B) };
    const home = looks[at].H;
    const D = looks.map((l) => { if (!l.D) { l.D = {}; for (const k of ['A', 'B']) l.D[k] = l[k] && digits(l[k], home[k] && home[k].I.panel); } return l.D; });
    // The panel keeps its color. Anything else in that place is film, a replay or an advert.
    const same = (d, side) => d && d.list.length && home[side] && far(d.I.panel, home[side].I.panel) < 70 && far(d.I.ink, home[side].I.ink) < 110;
    const own = [];
    const as = (d, s) => (d.list.length === s.length ? d.list : d.or && d.or.length === s.length ? d.or : null); // seen as that many digits
    const learn = (d, n) => { const s = String(n); const l = as(d, s); if (l) l.forEach((x, k) => own.push({ d: +s[k], g: x.g, r: x.r, own: true })); };
    for (const [i, [a, b]] of spots) for (const [k, n] of [['A', a], ['B', b]]) { const d = i === at ? home[k] : D[i][k]; if (d) learn(d, n); }
    let P = null;
    let seen;
    let mine = before ? before.mine : own.slice();
    for (let turn = before ? 1 : 0; turn < (before ? 2 : 4); turn++) {
      const full = new Set(mine.map((x) => x.d)).size === 10;
      const B = turn && full ? mine : [...book, ...mine];
      const step = turn ? 0.07 : 0.1;
      const memo = new Map();
      const cost = (d) => { if (!memo.has(d)) memo.set(d, costs(d, B, step)); return memo.get(d); };
      seen = D.map((d, i) => ({ t: looks[i].t, a: same(d.A, 'A') ? cost(d.A) : null, b: same(d.B, 'B') ? cost(d.B) : null }));
      const next = path(seen, spots);
      const still = P && next.every((x, i) => x.a === P[i].a && x.b === P[i].b);
      P = next;
      if (still) break;
      // This film's own digits: the middle of every shape read as that digit, by side, where the score had been standing for a while.
      const sums = new Map();
      P.forEach((x, i) => {
        if (i && (P[i - 1].a !== x.a || P[i - 1].b !== x.b)) return;
        for (const [d, n, k] of [[seen[i].a && D[i].A, x.a, 'A'], [seen[i].b && D[i].B, x.b, 'B']]) {
          const s = String(n);
          const l = d && as(d, s);
          if (!l) continue;
          l.forEach((q, j) => { const id = k + s[j]; const m = sums.get(id) || { d: +s[j], g: new Float32Array(q.g.length), r: 0, n: 0 }; q.g.forEach((v, u) => { m.g[u] += v; }); m.r += q.r; m.n++; sums.set(id, m); });
        }
      });
      mine = [...own, ...[...sums.values()].filter((m) => m.n >= 2).map((m) => ({ d: m.d, g: even(m.g), r: m.r / m.n, own: true }))];
    }
    const reads = seen.map((s, i) => !!(s.a && s.b && s.a[P[i].a] < 2 && s.b[P[i].b] < 2));
    return { P, reads, at, seen, mine };
  }

  /*
   * Points out of the scores read. Each: { set, a, b: the score before it, won, t: when the graphic changed, from: the last look with the old
   * score, sure, why }. A point the graphic took back again is left out, and so is the one it took back.
   * bestOf: how many sets the match can have. strays: what looked like a set and was none, as [{ t, till, a, b }].
   * number: the set a stretch of the reading belongs to, or null in a stray.
   */
  function points(looks, R, known, bestOf) {
    const { P, reads, at } = R;
    const set0 = known[0].set - P[at].sets;
    const out = [];
    const notes = [];
    let score = [P[0].a, P[0].b];
    let last = 0; // the last look anyone could read
    for (let i = 1; i < P.length; i++) {
      const { steps } = P[i];
      if (steps.length) {
        const t = looks[i].t;
        const made = steps.filter((f) => f === 1 || f === 2).length;
        let begun = P[i].sets - steps.filter((f) => f === 5).length;
        for (const f of steps) {
          const set = set0 + begun;
          if (f === 1 || f === 2) {
            out.push({ set, a: score[0], b: score[1], won: f === 1 ? 'A' : 'B', t, from: looks[last].t, i, many: made > 1 && steps.includes(1) && steps.includes(2) });
            score[f - 1]++;
          } else if (f === 5) { begun++; score = [0, 0]; } else {
            const team = f === 3 ? 'A' : 'B';
            score[f - 3]--;
            for (let k = out.length - 1; k >= 0 && out[k].set === set; k--) {
              if (out[k].won !== team) { if (team === 'A') out[k].a--; else out[k].b--; continue; }
              out.splice(k, 1); break;
            }
            notes.push({ t, set, team });
          }
        }
      }
      if (reads[i]) last = i;
    }
    // Is each one well seen: the old score before it, the new one after it, and not long in between.
    out.forEach((p, k) => {
      const next = out[k + 1];
      const until = next ? next.i : P.length;
      let good = 0;
      for (let i = p.i; i < until; i++) if (reads[i]) good++;
      // The graphic was away when it changed: the time is the first look with the new score.
      let i = p.i;
      while (i < until && !reads[i]) i++;
      if (i < until) p.t = looks[i].t;
      p.wait = p.t - p.from;
      p.why = p.many ? 'order' : !good ? 'unread' : p.wait > 12 ? 'time' : null;
      p.sure = !p.why;
      delete p.many;
    });
    return { ...real(out, known.map((k) => set0 + P[looks.reduce((m, l, i) => (Math.abs(l.t - k.t) < Math.abs(looks[m].t - k.t) ? i : m), 0)].sets), bestOf), notes };
  }

  /*
   * In the break between two sets the graphic is gone, and now and then the picture there looks like 0–1 or 1–1 for a while. No set ends like
   * that. So a run of points that stops short of STRAY and starts again at 0–0 is left out, and so is one after the match was won. The sets
   * around it are numbered again, counted from the one the coach named. told: the sets with a score the coach read, which always stay.
   */
  const STRAY = 6;
  function real(list, told, bestOf) {
    const sets = ends(list, bestOf).sort((p, q) => p.set - q.set);
    const low = (s) => !told.includes(s.set) && s.whole && Math.max(s.a, s.b) < STRAY;
    const gone = new Set(sets.slice(0, -1).filter(low).map((s) => s.set));
    const between = (n, k) => [...gone].filter((g) => g > Math.min(n, k) && g < Math.max(n, k)).length;
    const number = (n) => n + between(n, told[0]) * Math.sign(told[0] - n);
    const end = sets[sets.length - 1];
    if (bestOf && end && low(end)) {
      const won = { A: 0, B: 0 };
      for (const s of ends(list.filter((p) => p.set !== end.set && !gone.has(p.set)).map((p) => ({ ...p, set: number(p.set) })), bestOf)) if (s.over) won[s.a > s.b ? 'A' : 'B']++;
      if (Math.max(won.A, won.B) > bestOf / 2) gone.add(end.set);
    }
    const strays = [...gone].map((n) => { const l = list.filter((p) => p.set === n); const s = sets.find((x) => x.set === n); return { t: l[0].t, till: l[l.length - 1].t, a: s.a, b: s.b }; });
    return { points: list.filter((p) => !gone.has(p.set)).map((p) => ({ ...p, set: number(p.set) })), strays, number: (n) => (gone.has(n) ? null : number(n)) };
  }

  /* Where to look next: between two looks with different scores until they are close together, and more often where nothing could be read. */
  function where(looks, R, fine = 0.6) {
    const { P, reads } = R;
    const out = new Set();
    let last = -1;
    for (let i = 0; i < P.length; i++) {
      if (!reads[i]) continue;
      if (last >= 0 && (P[last].a !== P[i].a || P[last].b !== P[i].b || P[last].sets !== P[i].sets)) {
        // The widest gap between the last look at the old score and the first at the new one.
        const gaps = [];
        for (let k = last; k < i; k++) gaps.push([looks[k + 1].t - looks[k].t, k]);
        const wide = Math.max(...gaps.map((g) => g[0]));
        const many = P[i].a + P[i].b - P[last].a - P[last].b !== 1;
        if (wide > fine) for (const [g, k] of gaps) if (g > fine && (g > wide * 0.75 || (many && g > 1.2))) out.add(Math.round((looks[k].t + looks[k + 1].t) * 50) / 100);
      }
      last = i;
    }
    return [...out].filter((t) => !looks.some((l) => Math.abs(l.t - t) < 0.05));
  }

  /* How each set ended, and whether that is a score a set can end on. */
  function ends(list, bestOf = 5) {
    const sets = new Map();
    for (const p of list) sets.set(p.set, { set: p.set, a: p.a + (p.won === 'A'), b: p.b + (p.won === 'B'), first: sets.has(p.set) ? sets.get(p.set).first : p });
    return [...sets.values()].map((s) => {
      const to = s.set === bestOf ? 15 : 25;
      const [hi, lo] = [Math.max(s.a, s.b), Math.min(s.a, s.b)];
      return { ...s, over: hi === to ? hi - lo >= 2 : hi > to && hi - lo === 2, whole: !s.first.a && !s.first.b };
    });
  }

  /*
   * Points as rallies tagged by who won, the way quick tagging keeps them. The serve is not on the scoreboard, so its time is a guess.
   * first: who served at the first point of each set. rots: { set: { A, B } }, the rotations a set began in, where the coach knows them.
   */
  const RALLY = 14; // seconds before the score changes that the serve is taken to be
  function rallies(list, { first, rots = {}, video, side, uid }) {
    const flip = { near: 'far', far: 'near', left: 'right', right: 'left' };
    let [was, end, serve, rot] = [null, -9, 'A', null];
    const out = list.map((p) => {
      if (!was || was.set !== p.set) { serve = first[p.set]; rot = { A: null, B: null, ...rots[p.set] }; }
      // The graphic goes away soon after a rally for the replay, so then the rally ended about when it was last seen.
      const till = Math.max(end + 4, p.wait > 4 ? p.from + 1 : p.t);
      const t = Math.max(0, end + 2, till - RALLY);
      const R = { id: uid(), set: p.set, a: p.a, b: p.b, serve, rotA: rot.A, rotB: rot.B, six: { A: [], B: [] }, aSide: p.set % 2 ? side : flip[side], videoId: video.id, fileIx: video.ix,
        won: p.won, hits: [{ id: uid(), skill: 'S', team: serve, t: Math.round(t * 100) / 100, num: null, at: null, to: null, mid: null, tempo: null, grade: '', guess: true }], quick: true, till: Math.round(till * 100) / 100, read: true };
      if (p.won !== serve && rot[p.won]) rot = { ...rot, [p.won]: rot[p.won] === 1 ? 6 : rot[p.won] - 1 };
      serve = p.won; was = p; end = till;
      return R;
    });
    const l = out[out.length - 1];
    return { list: out, next: l && { set: l.set, a: l.a + (l.won === 'A'), b: l.b + (l.won === 'B'), serve, rotA: rot.A, rotB: rot.B, aSide: l.aSide } };
  }

  VB.board = { GW, GH, split, ink, trim, digits, unlike, costs, path, read, points, where, ends, even, cols, room, real, rallies };
});
