/*
 * Follows the ball in the picture of a camera that stands still. Pure functions: pixels in, flights out.
 *
 *   eye      what moved against the empty gym, one picture at a time, as small blobs that could be a ball
 *   flights  blobs over time that move the way a thrown ball does, and nothing else
 *
 * A hand, a head or a second ball on the floor is a blob too. What makes it the ball in play is the path: through the camera worked
 * out from the court lines, it has to fall the way gravity pulls, somewhere a volleyball can be. If it does not, there is no path.
 * Without court lines only the shape of the path is checked, and there is no speed.
 *
 * Court space is lens.js's: metres, "as seen on screen", height up. Picture points are pixels of the small picture the eye looks at.
 */
(function (root, make) {
  make(root);
  root.VB.track.code = `(${make})(self)`; // the same code as text, for a worker: opened from a folder, a page may not load one by its path
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
  const VB = (root.VB = root.VB || {});
  const G = 9.81;
  const R = 0.105; // ball

  /* ---------------- the eye ---------------- */
  /*
   * w, h: size of the pictures. small, big: how many pixels across a ball can be. look(rgba) gives the blobs of that picture:
   * { x, y, d (pixels across), n, long }. The first pictures teach it the room.
   */
  function eye(w, h, { small = 2.5, big = 40 } = {}) {
    const N = w * h;
    const [bg, sd] = [new Int16Array(N * 3), new Uint8Array(N).fill(6)]; // the empty gym in 1/16ths, and how much each spot flickers
    const mask = new Uint8Array(N);
    const label = new Int32Array(N);
    const stack = new Int32Array(N);
    let seen = 0;
    function look(px) {
      const first = !seen;
      const step = seen < 45 ? 24 : 8; // sixteenths a spot moves toward what is there now
      for (let i = 0, p = 0, b = 0; i < N; i++, p += 4, b += 3) {
        const [r, g, u] = [px[p], px[p + 1], px[p + 2]];
        const y = (r * 5 + g * 9 + u * 2) >> 4; // light, and two colours against it
        const [c1, c2] = [(r - y) >> 1, (u - y) >> 1];
        if (first) { bg[b] = y << 4; bg[b + 1] = c1 << 4; bg[b + 2] = c2 << 4; mask[i] = 0; continue; }
        const [e0, e1, e2] = [(y << 4) - bg[b], (c1 << 4) - bg[b + 1], (c2 << 4) - bg[b + 2]];
        const a0 = e0 < 0 ? -e0 : e0;
        const off = (a0 + (e1 < 0 ? -e1 : e1) + (e2 < 0 ? -e2 : e2)) >> 4;
        const s = sd[i];
        mask[i] = off > 14 + s * 2 ? 1 : 0;
        // Flicker is learned slowly, and never from something passing through.
        if (off < 40) { if (off * 2 > s) { if (s < 60 && (seen & 1)) sd[i] = s + 1; } else if (s > 3 && !(seen & 7)) sd[i] = s - 1; }
        bg[b] += e0 > step ? step : e0 < -step ? -step : e0;
        bg[b + 1] += e1 > step ? step : e1 < -step ? -step : e1;
        bg[b + 2] += e2 > step ? step : e2 < -step ? -step : e2;
      }
      seen++;
      return first ? [] : blobs();
    }
    function blobs() {
      label.fill(0);
      const out = [];
      const most = big * big * 3;
      const least = Math.max(4, small * small * 0.55);
      for (let i = 0; i < N; i++) {
        if (!mask[i] || label[i]) continue;
        let top = 0;
        let [n, sx, sy, xx, yy, xy] = [0, 0, 0, 0, 0, 0];
        stack[top++] = i;
        label[i] = 1;
        let wide = false;
        while (top) {
          const k = stack[--top];
          const x = k % w;
          const y = (k / w) | 0;
          if (n < most) { n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; } else wide = true;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const [a, c] = [x + dx, y + dy];
            if (a < 0 || c < 0 || a >= w || c >= h) continue;
            const j = c * w + a;
            if (mask[j] && !label[j]) { label[j] = 1; stack[top++] = j; }
          }
        }
        if (wide || n < least) continue;
        const [mx, my] = [sx / n, sy / n];
        const [a, c, d] = [xx / n - mx * mx + 0.083, yy / n - my * my + 0.083, xy / n - mx * my];
        const q = Math.sqrt(((a - c) / 2) ** 2 + d * d);
        const [l1, l2] = [(a + c) / 2 + q, Math.max(0.05, (a + c) / 2 - q)];
        const across = 4 * Math.sqrt(l2); // the short side: a fast ball is a streak, as wide as the ball
        const long = Math.sqrt(l1 / l2);
        const fill = n / (Math.PI * 4 * Math.sqrt(l1 * l2));
        if (across < small * 0.6 || across > big || long > 6 || fill < 0.6) continue;
        out.push({ x: mx, y: my, d: across, n, long });
      }
      return out;
    }
    return { look, w, h, get seen() { return seen; }, mask };
  }

  /* ---------------- fitting a flight ---------------- */
  // Least squares with weights on rows; gives the answer and its spread. rows: [[coefficients], value, weight].
  function least(rows, n) {
    const M = Array.from({ length: n }, () => new Float64Array(2 * n + 1));
    for (const [a, b, w] of rows) for (let i = 0; i < n; i++) { if (!a[i]) continue; for (let j = 0; j < n; j++) M[i][j] += w * a[i] * a[j]; M[i][n] += w * a[i] * b; }
    for (let i = 0; i < n; i++) M[i][n + 1 + i] = 1;
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-14) return null;
      [M[c], M[p]] = [M[p], M[c]];
      const k = 1 / M[c][c];
      for (let j = c; j <= 2 * n; j++) M[c][j] *= k;
      for (let r = 0; r < n; r++) if (r !== c && M[r][c]) { const f = M[r][c]; for (let j = c; j <= 2 * n; j++) M[r][j] -= f * M[c][j]; }
    }
    return { x: M.map((r) => r[n]), cov: M.map((r) => Array.from(r.slice(n + 1))) };
  }

  /*
   * The path as it looks: a parabola of time in x and in y, and one more number for a ball that comes nearer or goes away as it flies,
   * since then it seems to speed up or slow down. pts: [{ t, x, y }].
   */
  function flat(pts) {
    const t0 = pts[0].t;
    const T = Math.max(0.05, pts[pts.length - 1].t - t0);
    const [cx, cy] = [pts[0].x, pts[0].y];
    const rows = [];
    for (const p of pts) {
      const s = p.t - t0;
      const [x, y] = [p.x - cx, p.y - cy];
      rows.push([[1, s, s * s, 0, 0, 0, -s * x], x, 1], [[0, 0, 0, 1, s, s * s, -s * y], y, 1]);
    }
    rows.push([[0, 0, 0, 0, 0, 0, T], 0, pts.length < 8 ? 100 : 6]);
    const f = least(rows, 7);
    if (!f) return null;
    const q = f.x;
    const at = (t) => { const s = t - t0; const c = Math.max(0.2, 1 + q[6] * s); return [cx + (q[0] + q[1] * s + q[2] * s * s) / c, cy + (q[3] + q[4] * s + q[5] * s * s) / c]; };
    const rms = Math.sqrt(pts.reduce((n, p) => { const [x, y] = at(p.t); return n + (x - p.x) ** 2 + (y - p.y) ** 2; }, 0) / pts.length);
    return { at, rms, fall: q[5] * 2, drift: q[2] * 2, away: q[6] * T };
  }

  // How a volleyball slows: this times speed squared. Below about 14 m/s the air holds it back twice as much as in a hard hit.
  const drag = (v) => 0.018 + 0.0165 / (1 + Math.exp((v - 14) / 1.6));
  const place = (P, X, Y, Z) => { const c = P[8] * X + P[9] * Y + P[10] * Z + P[11]; return [(P[0] * X + P[1] * Y + P[2] * Z + P[3]) / c, (P[4] * X + P[5] * Y + P[6] * Z + P[7]) / c, c]; };

  /*
   * A run of flights that share their contacts, through the camera P (12 numbers, court and height to pixels, positive in front).
   * Each contact is one spot in the gym, and between two of them the ball is on a parabola. That makes every row a straight line in the
   * spots, and a slow high set pins down where a short hard hit began.
   *
   * legs: [{ pts, t0, t1, fast, land, soft (set or tossed: next to no spin, so gravity alone pulls it down), from and wide (where it is
   * known to have started, and how loosely), sized (how large this film shows a ball, as a share of what the lens would give) }]. Free: the contacts, and how hard each leg curves: gravity, plus what spin adds to a hit.
   */
  function chain(legs, P, px = 1.2) {
    const C = legs.length + 1;
    const n = C * 3 + legs.length;
    let near = legs.map((l) => l.pts.map(() => null)); // where each picture of the ball was, by the last answer
    let got = null;
    let speeds = legs.map(() => 0);
    let along = legs.map(() => [0, 0, 0]);
    const span = legs.map((l) => Math.max(0.05, l.t1 - l.t0));
    // What the air does to a leg: how far it moves the ball off the plain parabola between the same two contacts, at NODES + 1 moments.
    const NODES = 20;
    let air = legs.map(() => null);
    /*
     * A dozen pictures of a ball that flies away from the camera hardly say how far it went. Its size does, to about 12% where it is known
     * how large this film shows a ball. Over a longer flight the background spoils the size and the curve says it better.
     */
    const deep = legs.map((l) => {
      if (!l.sized || l.pts.length < 5) return null;
      const end = l.pts.slice(-Math.max(3, Math.round(l.pts.length / 3)));
      const z = (Math.hypot(P[0], P[1], P[2]) * 2 * R * l.sized) / mid(end.map((p) => p.d));
      return { t: mean_(end.map((p) => p.t)), z, off: z * 0.12 * Math.max(1, l.pts.length / 12) ** 2 };
    });
    const pushed = (k, t) => {
      if (!air[k]) return [0, 0, 0];
      const q = ((t - legs[k].t0) / span[k]) * NODES;
      const i = Math.max(0, Math.min(NODES - 1, Math.floor(q)));
      return [0, 1, 2].map((j) => air[k][i][j] + (air[k][i + 1][j] - air[k][i][j]) * (q - i));
    };
    const where = (X, k, t) => { const a = pushed(k, t); return spot(X, C, legs, k, t).map((v, j) => v + a[j]); };
    const blow = (X, k) => {
      const dt = span[k] / NODES;
      const at = Array.from({ length: NODES + 1 }, (_, i) => where(X, k, legs[k].t0 + i * dt));
      const out = [[0, 0, 0]];
      let v = [0, 0, 0];
      for (let i = 0; i < NODES; i++) {
        const u = at[i + 1].map((x, j) => (x - at[i][j]) / dt);
        const m = Math.hypot(...u);
        const a = u.map((x) => -drag(m) * m * x);
        out.push(out[i].map((x, j) => x + v[j] * dt + 0.5 * a[j] * dt * dt));
        v = v.map((x, j) => x + a[j] * dt);
      }
      const end = out[NODES]; // both contacts stay where they are
      return out.map((q, i) => q.map((x, j) => x - (end[j] * i) / NODES));
    };
    for (let turn = 0; turn < 7; turn++) {
      const rows = [];
      legs.forEach((l, k) => {
        const T = span[k];
        l.pts.forEach((p, i) => {
          const s = (p.t - l.t0) / T;
          const bend = 0.5 * s * (1 - s) * T * T; // how far a pull of 1 lifts mid flight above the straight line
          const push = pushed(k, p.t);
          const at = (r) => [P[r], P[r + 1], P[r + 2], P[r + 3]];
          const [a, b, c] = [at(0), at(4), at(8)];
          const X0 = near[k][i];
          // The first turn needs no guess. After that the rows are the picture's own, straightened out around the last answer: without
          // this the noise in the picture pulls every flight a little toward the camera, and the speeds come out low.
          const z = X0 ? place(P, ...X0)[2] : c[0] * 4.5 + c[2] * 1.5 + c[3] || 1;
          for (const [q, m] of [[p.x, a], [p.y, b]]) {
            const seen = X0 ? (m[0] * X0[0] + m[1] * X0[1] + m[2] * X0[2] + m[3]) / z : q;
            const w = [0, 1, 2].map((j) => (m[j] - seen * c[j]) / z);
            const row = new Array(n).fill(0);
            for (let j = 0; j < 3; j++) { row[k * 3 + j] = w[j] * (1 - s); row[k * 3 + 3 + j] = w[j] * s; }
            row[C * 3 + k] = w[2] * bend; // the leg's own pull, in m/s²
            const drift = w[0] * push[0] + w[1] * push[1] + w[2] * push[2];
            const base = X0 ? q - seen + w[0] * X0[0] + w[1] * X0[1] + w[2] * X0[2] : -(m[3] - seen * c[3]) / z;
            rows.push([row, base - drift, 1 / (px * (1 + (p.long || 1) * 0.15)) ** 2]);
          }
        });
        const g = new Array(n).fill(0);
        g[C * 3 + k] = 1;
        rows.push([g, l.fast ? G + 2.5 : G, 1 / (l.fast ? 3 : l.soft ? 0.15 : 0.5) ** 2]);
      });
      // Loose sense about the gym, for what the picture does not settle: a ball is played near the court and below the roof.
      for (let i = 0; i < C; i++) for (const [j, mid, off] of [[0, 4.5, 6], [1, 0, 9], [2, 1.6, 1.6]]) { const g = new Array(n).fill(0); g[i * 3 + j] = 1; rows.push([g, mid, 1 / off ** 2]); }
      // A hard ball ends on the floor or in a dig. low: it is known to have ended, not just gone out of sight.
      legs.forEach((l, k) => { if (l.from) for (let j = 0; j < 3; j++) { const g = new Array(n).fill(0); g[k * 3 + j] = 1; rows.push([g, l.from[j], 1 / l.wide[j] ** 2]); } });
      legs.forEach((l, k) => { if (l.land || (l.fast && l.low)) { const g = new Array(n).fill(0); g[(k + 1) * 3 + 2] = 1; rows.push([g, l.land ? R : 0.6, 1 / (l.land ? 0.05 : 0.5) ** 2]); } });
      deep.forEach((o, k) => {
        if (!o) return;
        const s = (o.t - legs[k].t0) / span[k];
        const c = [P[8], P[9], P[10]];
        const push = pushed(k, o.t);
        const g = new Array(n).fill(0);
        for (let j = 0; j < 3; j++) { g[k * 3 + j] = c[j] * (1 - s); g[k * 3 + 3 + j] = c[j] * s; }
        g[C * 3 + k] = c[2] * 0.5 * s * (1 - s) * span[k] ** 2;
        rows.push([g, o.z - P[11] - c.reduce((q, v, j) => q + v * push[j], 0), 1 / o.off ** 2]);
      });
      got = least(rows, n);
      if (!got) return null;
      const X = got.x;
      speeds = legs.map((l, k) => Math.hypot(...[0, 1, 2].map((j) => X[k * 3 + 3 + j] - X[k * 3 + j])) / span[k]);
      along = legs.map((l, k) => { const v = [0, 1, 2].map((j) => X[k * 3 + 3 + j] - X[k * 3 + j]); const m = Math.hypot(...v) || 1; return v.map((x) => x / m); });
      air = legs.map((_, k) => blow(X, k));
      near = legs.map((l, k) => l.pts.map((p) => { const q = where(X, k, p.t); return place(P, ...q)[2] > 0.5 ? q : null; }));
    }
    const X = got.x;
    return legs.map((l, k) => {
      const at = (t) => where(X, k, t);
      const err = l.pts.map((p) => { const [x, y] = place(P, ...at(p.t)); return Math.hypot(x - p.x, y - p.y); });
      // How sure the average speed is, from the spread of the two contacts: along the way it went, and across it, which hides distance the
      // ball covered toward or away from the camera.
      const S = [0, 1, 2].map((i) => [0, 1, 2].map((j) => { const [p, q, u, w] = [k * 3 + i, k * 3 + 3 + i, k * 3 + j, k * 3 + 3 + j]; return got.cov[p][u] + got.cov[q][w] - got.cov[p][w] - got.cov[q][u]; }));
      const u = along[k];
      const main = [0, 1, 2].reduce((n, i) => n + [0, 1, 2].reduce((m, j) => m + u[i] * S[i][j] * u[j], 0), 0);
      const side = Math.max(0, S[0][0] + S[1][1] + S[2][2] - main);
      const long = Math.max(0.3, speeds[k] * span[k]);
      const from = X.slice(k * 3, k * 3 + 3);
      const to = X.slice(k * 3 + 3, k * 3 + 6);
      // How fast on average along the curve, not straight across.
      let far = 0;
      let was = from;
      for (let i = 1; i <= 24; i++) { const q = at(l.t0 + (span[k] * i) / 24); far += Math.hypot(...q.map((x, j) => x - was[j])); was = q; }
      // How far off the place at a moment may be, one way and the other, along each of the three directions.
      // A flight that fits the picture better than expected is known better than expected, within reason.
      const rms = Math.sqrt(err.reduce((q, e) => q + e * e, 0) / err.length);
      const fit = Math.max(l.soft ? 0.45 : 0.5, Math.min(l.soft ? 3 : 1.6, rms / (px * 1.6)));
      const blur = (t) => {
        const s = (t - l.t0) / span[k];
        const row = (j) => [[k * 3 + j, 1 - s], [k * 3 + 3 + j, s], ...(j === 2 ? [[C * 3 + k, 0.5 * s * (1 - s) * span[k] * span[k]]] : [])];
        return [0, 1, 2].map((j) => { const r = row(j); return fit * Math.sqrt(Math.max(0, r.reduce((n, [a, u]) => n + r.reduce((m, [b, v]) => m + u * got.cov[a][b] * v, 0), 0))); });
      };
      return { at, blur, from, to, speed: far / span[k], sure: Math.sqrt(Math.max(0, main) + (side / (2 * long)) ** 2) / span[k], pull: X[C * 3 + k], rms };
    });
  }
  /*
   * One slow flight by itself, for where it went to the inch. Tied to the flight before it, it would have to start where that one ended,
   * but a setter's hands carry the ball for a moment. So the ends are left out, and pictures that do not fit the rest.
   */
  function alone(l, P) {
    const n = l.pts.length;
    let pts = n > 9 ? l.pts.slice(n > 20 ? 3 : n > 13 ? 2 : 1, n > 20 ? -2 : -1) : l.pts;
    let g = null;
    if (l.from && n < 24) { // so short that one picture of the ball still in the hands bends all of it: start where the rest fits as well as it ever will
      const usual = mid(l.pts.map((p) => p.d));
      const own = l.pts.filter((p) => p.d < usual * 1.25); // larger than that it is the ball and a hand
      const all = own.length > 5 ? own : l.pts;
      const tries = [0, 1, 2, 3, 4].map((k) => all.slice(k, n > 9 ? -1 : undefined)).filter((q, k) => !k || q.length > 6).map((q) => { const y = chain([{ pts: q, t0: l.t0, t1: l.t1, soft: true, from: l.from, wide: l.wide, sized: l.sized }], P, 0.6); return { q, rms: y ? y[0].rms : 99 }; });
      const best = Math.min(...tries.map((q) => q.rms));
      pts = tries.find((q) => q.rms < Math.max(0.55, best * 1.25)).q;
    }
    for (let turn = 0; turn < 3; turn++) {
      const y = chain([{ pts, t0: l.t0, t1: l.t1, soft: true, from: l.from, wide: l.wide, sized: l.sized }], P, 0.6);
      if (!y) return g;
      g = y[0];
      const err = pts.map((p) => { const [a, b] = place(P, ...g.at(p.t)); return Math.hypot(a - p.x, b - p.y); });
      const lim = Math.max(1, 3 * mid(err));
      const good = pts.filter((_, i) => err[i] < lim);
      if (good.length === pts.length || good.length < Math.max(5, n * 0.5)) break;
      pts = good;
    }
    // It begins where the pictures begin to follow the curve. Before that the ball was still in the hands, or came to them.
    const near = l.pts.map((p) => { const [a, b] = place(P, ...g.at(p.t)); return Math.hypot(a - p.x, b - p.y) < 2.2; });
    const i = near.findIndex((ok, k) => ok && near[k + 1] && near[k + 2]);
    const cut = i > (l.t0 < l.pts[0].t ? 1 : 0); // a touch found from the flight before it says when better, unless it is well off
    return { ...g, t0: cut ? Math.max((l.pts[i].t + l.pts[i - 1].t) / 2, l.pts[i].t - 0.03) : l.t0, cut };
  }
  const mean_ = (v) => v.reduce((a, b) => a + b, 0) / v.length;
  function spot(X, C, legs, k, t) {
    const l = legs[k];
    const T = Math.max(0.05, l.t1 - l.t0);
    const s = (t - l.t0) / T;
    const up = 0.5 * X[C * 3 + k] * s * (1 - s) * T * T;
    return [0, 1, 2].map((j) => X[k * 3 + j] * (1 - s) + X[k * 3 + 3 + j] * s + (j === 2 ? up : 0));
  }

  /* ---------------- blobs into flights ---------------- */
  // Where a ball goes next, from the last few places it was: a parabola when there are enough, else a straight line.
  function ahead(pts, t, back) {
    const l = back ? pts.slice(0, 7) : pts.slice(-7);
    const e = back ? l[0] : l[l.length - 1];
    if (l.length < 5) { const o = l[back ? Math.min(2, l.length - 1) : Math.max(0, l.length - 3)]; const k = (t - e.t) / (o.t - e.t || 1); return [e.x + (o.x - e.x) * k, e.y + (o.y - e.y) * k]; }
    const f = flat(l);
    return f ? f.at(t) : [e.x, e.y];
  }
  /* Leaves out blobs where something keeps coming back: a waving crowd, a shoulder, a lamp. A ball in flight is there and gone. */
  function fresh(frames, { cell = 3, wide = 16, most = 8 } = {}) {
    const spots = frames.map((F) => new Set(F.blobs.map((b) => Math.round(b.x / cell) * 4096 + Math.round(b.y / cell))));
    return frames.map((F, i) => ({ t: F.t, blobs: F.blobs.filter((b) => {
      const [x, y] = [Math.round(b.x / cell), Math.round(b.y / cell)];
      let n = 0;
      for (let j = Math.max(0, i - wide); j <= Math.min(frames.length - 1, i + wide); j++) {
        if (Math.abs(j - i) < 3) continue;
        const S = spots[j];
        let hit = false;
        for (let dx = -1; dx <= 1 && !hit; dx++) for (let dy = -1; dy <= 1; dy++) if (S.has((x + dx) * 4096 + y + dy)) { hit = true; break; }
        if (hit && ++n > most) return false;
      }
      return true;
    }) }));
  }
  /*
   * Runs of blobs that keep going the way they were going. frames: [{ t, blobs }]. A run ends where something hit the ball, or where it
   * went behind somebody for longer than `lost` pictures.
   */
  function runs(frames, { w, lost = 4, least: few = 5 } = {}) {
    const reach = w * 0.17;
    const used = new Set();
    const found = [];
    const alike = (a, b) => { const k = a.d / b.d; return k > 0.45 && k < 2.2; };
    const grow = (pts, i, dir) => {
      let miss = 0;
      for (let j = i + dir; j >= 0 && j < frames.length && miss <= (pts.length > 6 ? lost + 2 : lost); j += dir) {
        const F = frames[j];
        const [x, y] = ahead(pts, F.t, dir < 0);
        const e = pts[dir < 0 ? 0 : pts.length - 1];
        const go = Math.hypot(x - e.x, y - e.y) / (miss + 1);
        const gate = 2.2 + go * 0.16 + miss * 1.2;
        let best = null;
        for (const b of F.blobs) {
          const q = Math.hypot(b.x - x, b.y - y);
          if (q < gate && alike(b, e) && !used.has(b) && (!best || q < best.q)) best = { q, b };
        }
        if (!best) { miss++; continue; }
        miss = 0;
        const p = { t: F.t, i: j, x: best.b.x, y: best.b.y, d: best.b.d, long: best.b.long, b: best.b };
        if (dir < 0) pts.unshift(p); else pts.push(p);
      }
    };
    const P_ = (F, i, b) => ({ t: F.t, i, x: b.x, y: b.y, d: b.d, long: b.long, b });
    const seeds = [];
    for (let i = 1; i < frames.length - 1; i++) {
      const [A, B, C] = [frames[i - 1], frames[i], frames[i + 1]];
      for (const b of B.blobs) for (const a of A.blobs) {
        const [vx, vy] = [b.x - a.x, b.y - a.y];
        const v = Math.hypot(vx, vy);
        if (v < 1 || v > reach || !alike(a, b)) continue;
        const k = (C.t - B.t) / (B.t - A.t);
        for (const c of C.blobs) {
          const q = Math.hypot(c.x - b.x - vx * k, c.y - b.y - vy * k);
          if (q < 1.6 + v * 0.17 && alike(b, c)) seeds.push({ q: q - Math.min(v, 12) * 0.15, i, a, b, c });
        }
      }
    }
    seeds.sort((x, y) => x.q - y.q);
    for (const s of seeds) {
      if (used.has(s.a) || used.has(s.b) || used.has(s.c)) continue;
      const pts = [P_(frames[s.i - 1], s.i - 1, s.a), P_(frames[s.i], s.i, s.b), P_(frames[s.i + 1], s.i + 1, s.c)];
      grow(pts, s.i + 1, 1);
      grow(pts, s.i - 1, -1);
      grow(pts, pts[pts.length - 1].i, 1);
      if (pts.length < few) continue;
      const span = pts[pts.length - 1].i - pts[0].i + 1;
      if (pts.length < span * (pts.length < 6 ? 0.8 : pts.length < 8 ? 0.7 : 0.55)) continue; // five blobs in a row can be chance; five with holes between them usually are
      pts.forEach((p) => used.add(p.b));
      found.push(pts);
    }
    return found.sort((a, b) => a[0].t - b[0].t);
  }

  /* ---------------- runs into flights ---------------- */
  const far = (pts) => { let q = 0; for (let i = 1; i < pts.length; i++) q += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); return q; };
  const mid = (v) => { const s = [...v].sort((a, b) => a - b); return s[s.length >> 1]; };
  // A run that has a touch in it is two flights. The touch is where two curves fit much better than one.
  function part(pts, bad = 1.5) {
    const whole = flat(pts);
    if (!whole) return [];
    if (whole.rms < bad || pts.length < 9) return whole.rms < bad * 1.6 ? [pts] : [];
    let best = null;
    for (let i = 4; i <= pts.length - 4; i++) {
      const [a, b] = [flat(pts.slice(0, i)), flat(pts.slice(i))];
      if (!a || !b) continue;
      const c = Math.sqrt((a.rms ** 2 * i + b.rms ** 2 * (pts.length - i)) / pts.length);
      if (!best || c < best.c) best = { c, i };
    }
    return best && best.c < whole.rms * 0.6 ? [...part(pts.slice(0, best.i), bad), ...part(pts.slice(best.i), bad)] : whole.rms < bad * 1.6 ? [pts] : [];
  }
  // When the ball was touched between two flights, and by how much the two miss each other there.
  function touch(a, b) {
    const [f, g] = [flat(a.slice(-9)), flat(b.slice(0, 9))];
    const [from, to] = [a[a.length - 1].t, b[0].t];
    if (!f || !g) return null;
    let best = null;
    for (let i = 0; i <= 24; i++) {
      const t = from + ((to - from) * i) / 24;
      const [p, q] = [f.at(t), g.at(t)];
      const m = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (!best || m < best.miss) best = { t, miss: m };
    }
    return best;
  }
  /*
   * The ball's flights in a stretch of pictures. frames: [{ t, blobs }]. P: the camera, or nothing without court lines.
   * Gives [{ t0, t1, at(t): [x, y] in the picture, n, joined (its end is a touch), and with a camera: speed (m/s), sure (as a share),
   *   peak (m), over (crossed the net), space(t): [x, y, up] }].
   */
  function flights(frames, { w, h, P = null, side = false, px = 1.2 } = {}) {
    let R_ = runs(fresh(frames), { w }).flatMap((r) => part(r));
    R_ = R_.filter((r) => r.length >= 5 && far(r) > Math.max(w * 0.025, 3.5 * mid(r.map((p) => p.d))));
    R_.sort((a, b) => a[0].t - b[0].t);
    const gate = w * 0.025;
    // The same flight seen again after it passed behind somebody.
    for (let i = 0; i < R_.length; i++) for (let j = i + 1; j < R_.length; j++) {
      const [a, b] = [R_[i], R_[j]];
      const gap = b[0].t - a[a.length - 1].t;
      if (gap <= 0 || gap > 0.5) continue;
      const f = flat([...a, ...b]);
      const [x, y] = flat(a.slice(-9)).at(b[0].t);
      if (f && f.rms < 1.1 && Math.hypot(x - b[0].x, y - b[0].y) < gate * 2) { R_[i] = [...a, ...b]; R_.splice(j, 1); j = i; }
    }
    // Which flights follow each other: one ends where the next begins.
    const next = new Map();
    const taken = new Set();
    const pairs = [];
    R_.forEach((a) => R_.forEach((b) => {
      const gap = b[0].t - a[a.length - 1].t;
      if (a === b || gap <= 0 || gap > 0.4) return;
      const c = touch(a, b);
      const k = mid(a.map((p) => p.d)) / mid(b.map((p) => p.d));
      if (c && c.miss < gate * (0.6 + gap * 3) && k > 0.4 && k < 2.5) pairs.push({ a, b, ...c });
    }));
    pairs.sort((x, y) => x.miss - y.miss);
    for (const c of pairs) if (!next.has(c.a) && !taken.has(c.b)) { next.set(c.a, c); taken.add(c.b); }
    const out = [];
    for (const r of R_) {
      if (taken.has(r)) continue;
      const line = [];
      for (let x = r, c; x; x = c && c.b) { c = next.get(x); line.push({ pts: x, t0: line.length ? line[line.length - 1].t1 : x[0].t, t1: c ? c.t : x[x.length - 1].t, joined: !!c, low: !!c }); }
      out.push(...(P ? solid(line, P, w, h, side, px) : line.map(plain).filter(Boolean)));
    }
    // A short run beside a long one is a hand or a head. A second ball in the air has a long run of its own.
    const weak = (f) => f.n < 9 && !(f.sure < 0.12);
    const real = out.filter((f) => !weak(f) || !out.some((g) => g !== f && g.n > f.n * 1.4 && Math.min(f.t1, g.t1) - Math.max(f.t0, g.t0) > 0.3 * (f.t1 - f.t0)));
    return real.sort((a, b) => a.t0 - b.t0);
  }
  /*
   * For slow flights, set by set: picks up the thread where it was lost. A flight, or a piece of one, says where the ball was before and
   * after it, so the pictures there are searched again at that spot, the crowd and the shadow on the floor being elsewhere.
   * flights: what flights() gave for these frames. Gives the same list with longer flights in place of pieces.
   */
  function mend(list, frames, { w, h, P, side = false }) {
    const size = (q) => (Math.hypot(P[0], P[1], P[2]) * 2 * R * 0.95) / Math.max(0.3, place(P, ...q)[2]);
    const sound = (g, pts) => {
      if (!g || g.rms > 1.3 || g.speed > 16) return false;
      const ends = [g.at(pts[0].t), g.at(pts[pts.length - 1].t)];
      if (ends.some(([x, y, z]) => Math.abs(side ? x : y) > 14 || Math.abs((side ? y : x) - 4.5) > 9 || z < -0.3 || z > 10 || place(P, x, y, z)[2] < 0.5)) return false;
      const k = mid(pts.map((p) => p.d / size(g.at(p.t))));
      return k > 0.5 && k < 1.7;
    };
    const index = new Map(frames.map((f, i) => [f.t, i]));
    const grow = (start, held = {}) => {
      let pts = [...start];
      const fit = () => alone({ pts, t0: pts[0].t, t1: pts[pts.length - 1].t, ...held }, P);
      // A picture or two of something else in the piece would send the search the wrong way.
      const clean = (g) => { const err = pts.map((p) => { const [x, y] = place(P, ...g.at(p.t)); return Math.hypot(x - p.x, y - p.y); }); const lim = Math.max(0.9, 2.2 * mid(err)); const good = pts.filter((_, i) => err[i] < lim); if (good.length < pts.length && good.length >= 6) pts = good; };
      // One or two pictures and then nothing for a while: that was an arm on its way up, not the ball.
      let arm = false;
      const trim = () => { const gap = [1, 2].find((i) => pts.length > i + 8 && pts[i].i - pts[i - 1].i > 4); if (gap) { pts = pts.slice(gap); arm = true; } return !!gap; };
      trim();
      let g = fit();
      if (!g) return null;
      clean(g); g = fit();
      if (!sound(g, pts)) return null;
      for (const dir of [1, -1, 1, -1]) {
        let miss = 0;
        let fresh_ = 0;
        const e = () => pts[dir > 0 ? pts.length - 1 : 0];
        for (let j = index.get(e().t) + dir; j >= 0 && j < frames.length && miss < (pts.length > 14 ? 7 : 4); j += dir) {
          const at = g.at(frames[j].t);
          if (at[2] < 0.05) break; // it is on the floor by then
          const [x, y] = place(P, ...at);
          const gate = 2.6 + miss * 0.5 + (pts.length < 12 ? 2 : 0);
          let best = null;
          for (const b of frames[j].blobs) { const q = Math.hypot(b.x - x, b.y - y); const k = b.d / size(at); if (q < gate && k > 0.45 && k < 1.9 && (!best || q < best.q)) best = { q, b }; }
          if (!best) { miss++; continue; }
          miss = 0;
          const p = { t: frames[j].t, i: j, x: best.b.x, y: best.b.y, d: best.b.d, long: best.b.long, b: best.b };
          pts = dir > 0 ? [...pts, p] : [p, ...pts];
          if (++fresh_ % 3 === 0 || pts.length < 12) { const y2 = fit(); if (y2) g = y2; }
        }
        g = fit() || g;
        clean(g); g = fit() || g;
      }
      if (trim()) g = fit() || g;
      return sound(g, pts) && g.rms < 1 ? { pts, g, arm } : null;
    };
    const bits = runs(fresh(frames), { w }).flatMap((r) => part(r));
    const pieces = bits.filter((r) => r.length >= 6 && far(r) > 2.5 * mid(r.map((p) => p.d)));
    const taken = new Set();
    const share = (pts) => pts.filter((p) => taken.has(p.b)).length / pts.length;
    const whole = [];
    for (const { pts, f } of [...list.map((f) => ({ pts: f.pts, f })), ...pieces.map((pts) => ({ pts }))].sort((a, b) => b.pts.length - a.pts.length)) {
      if (share(pts) > 0.4) continue;
      const m = f && f.speed > 16 ? null : grow(pts);
      if (!m) { if (f) { whole.push(f); f.pts.forEach((p) => taken.add(p.b)); } continue; }
      if (!f && m.pts.length < 14) continue; // a piece that did not grow is nothing
      // Two pieces of one flight can both find their way to the whole of it: the longer one stays.
      const twin = whole.findIndex((e) => { const has = new Set(e.pts.map((p) => p.b)); return m.pts.filter((p) => has.has(p.b)).length > 0.4 * Math.min(e.n, m.pts.length); });
      if (twin >= 0) { if (whole[twin].n >= m.pts.length || whole[twin].begun) continue; whole.splice(twin, 1); }
      m.pts.forEach((p) => taken.add(p.b));
      const [a, z] = [m.pts[0].t, m.pts[m.pts.length - 1].t];
      if (f && !m.arm && a > f.t0 - 0.08 && z < f.t1 + 0.08) { whole.push(f); continue; }
      const [t0, t1] = [f && !m.arm && a > f.t0 - 0.08 ? f.t0 : a, f && z < f.t1 + 0.08 ? f.t1 : z];
      const l = { pts: m.pts, t0, t1 };
      let peak = 0;
      for (let i = 0; i <= 20; i++) peak = Math.max(peak, m.g.at(t0 + ((t1 - t0) * i) / 20)[2]);
      whole.push({ ...l, n: m.pts.length, arm: m.arm, joined: !!f && f.joined && t1 === f.t1, begun: !!f && f.begun && t0 === f.t0, space: m.g.at, blur: m.g.blur, alone: (Q = P) => alone(l, Q), at: (t) => place(P, ...m.g.at(t)).slice(0, 2), speed: m.g.speed, sure: m.g.sure / m.g.speed, peak, over: false, from: m.g.from, to: m.g.to, pull: m.g.pull, rms: m.g.rms });
    }
    // A few pictures beside a long flight at the same time are something else.
    const real = whole.filter((f) => f.n >= 14 || !whole.some((g) => g.n > f.n * 1.4 && Math.min(f.t1, g.t1) - Math.max(f.t0, g.t0) > 0.4 * (f.t1 - f.t0))).sort((a, b) => a.t0 - b.t0);
    // A ball does not leave the hands while its pictures still show it on the way to them: where two curves meet at a flat angle, the touch worked out from them can be too early. With an arm taken off its start, it left them between the two.
    for (const f of real) {
      const one = f.pts[0];
      const e = real.find((x) => { const z = x.pts[x.pts.length - 1]; return x !== f && x.n > 11 && x.t0 < f.t0 - 0.2 && z.t > (f.arm ? one.t - 0.2 : f.t0 + 0.04) && z.t < one.t + 0.08 && Math.hypot(z.x - one.x, z.y - one.y) < w * (f.arm ? 0.08 : 0.05); });
      if (!e) continue;
      const l = { pts: f.pts, t0: Math.min(one.t, (e.pts[e.pts.length - 1].t + one.t) / 2), t1: f.t1 };
      Object.assign(f, { t0: l.t0, begun: true, alone: (Q = P) => alone(l, Q) });
    }
    // One that starts where another came down was touched there.
    for (const f of real) if (!f.begun) f.begun = real.some((e) => e !== f && e.t0 < f.t0 - 0.2 && Math.abs(e.t1 - f.t0) < 0.16 && Math.hypot(...e.space(e.t1).map((v, j) => v - f.space(f.t0)[j])) < 0.9);
    /*
     * A quick set is taken out of the air a dozen pictures after it leaves the hands, too short to know for a ball by itself. What gives it
     * away is the pass: where that one came down, this one starts, and that also says how far from the camera it is.
     */
    const large = (a, at = a.space, Q = P) => mid(a.pts.map((p) => (p.d * Math.max(0.3, place(Q, ...at(p.t))[2])) / (Math.hypot(Q[0], Q[1], Q[2]) * 2 * R)));
    const held = (at, s, sized) => ({ from: at, wide: s.map((v, j) => Math.hypot(v, j === 2 ? 0.2 : 0.12)), sized });
    const tied = (l, a) => (Q = P) => { const o = Q === P ? a : a.alone(Q); return o && alone({ ...l, ...held((o.space || o.at)(a.t1), a.blur(a.t1), large(a, o.space || o.at, Q)) }, Q); };
    for (const f of real) {
      if (f.n > 24 || f.speed > 14) continue;
      const a = real.find((e) => e !== f && e.n > 11 && e.t0 < f.t0 - 0.2 && Math.abs(e.t1 - f.t0) < 0.25 && Math.hypot(...e.space(e.t1).map((v, j) => v - f.space(f.t0)[j])) < 0.9);
      if (a) f.alone = tied({ pts: f.pts, t0: f.t0, t1: f.t1 }, a);
    }
    for (const a of [...real]) {
      const e = a.space(a.t1);
      if (a.n < 12 || e[2] < 1.4 || e[2] > 3.3 || a.speed > 14) continue;
      const after = real.filter((f) => f !== a && f.t0 > a.t1 - 0.2 && f.t0 < a.t1 + 0.4);
      const first = (f) => f.t0 < a.t1 + 0.2; // later than that it is what came after the set, like the ball coming down in the catcher's hands
      if (after.some((f) => first(f) && f.n > 24)) continue;
      const [x, y] = place(P, ...e);
      const near = size(e) * 3;
      const big = large(a);
      let best = null;
      // A set that goes straight away from the camera hardly moves in the picture, so here nothing is left out for standing still.
      const [i0, i1] = [a.t1 - 0.1, a.t1 + 1.1].map((t) => frames.findIndex((f) => f.t >= t));
      const here = runs(frames.slice(Math.max(0, i0), i1 < 0 ? undefined : i1).map((F) => ({ t: F.t, blobs: F.blobs.filter((b) => Math.abs(b.x - x) < near * 9 && b.y < y + near) })), { w }).flatMap((q) => [...part(q), ...(q.length > 13 ? [q.slice(0, 10)] : [])]); // caught, the ball goes on in the catcher's hands: the start alone may be the set
      for (const r of [...bits, ...after.map((f) => f.pts), ...here]) {
        const known = after.some((f) => f.pts === r); // a flight whose start was missed: tied to the pass it may find its way back to the hands
        if (r.length < 5 || r[0].t < a.t1 - 0.12 || r[0].t > a.t1 + (known ? 0.45 : 0.3) || (!known && (Math.hypot(r[0].x - x, r[0].y - y) > near || share(r) > 0.4))) continue;
        const m = grow(r, held(e, a.blur(a.t1), big));
        if (!m || m.pts.length < 6) continue;
        const [t0, t1] = [m.pts[0].t, m.pts[m.pts.length - 1].t];
        const up = (m.g.at(t0 + 0.05)[2] - m.g.at(t0)[2]) / 0.05;
        if (t1 - t0 < 0.17 || t0 < a.t1 - 0.12 || t0 > a.t1 + 0.3 || up < 1.2 || m.g.rms > 0.9 || far(m.pts) < 1.5 * mid(m.pts.map((p) => p.d))) continue;
        if (!best || m.pts.length > best.m.pts.length) best = { m, t0, t1 };
      }
      if (!best || after.some((f) => (first(f) || Math.min(f.t1, best.t1) - f.t0 > 0.5 * (best.t1 - best.t0)) && f.n > best.m.pts.length + 2)) continue;
      for (const f of after) if (first(f) || Math.min(f.t1, best.t1) - f.t0 > 0.4 * (f.t1 - f.t0)) real.splice(real.indexOf(f), 1);
      const { m, t0, t1 } = best;
      m.pts.forEach((p) => taken.add(p.b));
      const l = { pts: m.pts, t0, t1 };
      let peak = 0;
      for (let i = 0; i <= 20; i++) peak = Math.max(peak, m.g.at(t0 + ((t1 - t0) * i) / 20)[2]);
      real.push({ ...l, n: m.pts.length, joined: false, begun: true, quick: true, space: m.g.at, blur: m.g.blur, alone: tied(l, a), at: (t) => place(P, ...m.g.at(t)).slice(0, 2), speed: m.g.speed, sure: m.g.sure / m.g.speed, peak, over: false, from: m.g.from, to: m.g.to, pull: m.g.pull, rms: m.g.rms });
    }
    /*
     * A longer one whose first pictures are missing, as when a busy computer drops some: half a flight says little about how far away it is.
     * The pass says where and when it began. How long the hands had the ball is not known, so that is held loosely.
     */
    for (const f of real) {
      if (f.quick) continue;
      const y = f.alone();
      if (!y) continue;
      const seen = f.pts.find((p) => p.t >= y.t0 - 0.02) || f.pts[0];
      const a = real.find((e) => e !== f && e.n > 11 && e.t0 < f.t0 - 0.2 && seen.t - e.t1 > 0.12 && seen.t - e.t1 < 0.5);
      if (!a || real.some((o) => o !== f && o !== a && o.t0 > a.t1 - 0.2 && o.t0 < f.t0)) continue; // one has left the hands already: this is what came after it
      const e = a.space(a.t1);
      const [x, z] = [y.at(a.t1), a.blur(a.t1)];
      const deep = y.blur(a.t1);
      if (e[2] < 1.4 || e[2] > 3.3 || a.speed > 14 || x.some((v, j) => Math.abs(v - e[j]) > [1.2, 1.2, 1.6][j] + 2.5 * Math.hypot(z[j], deep[j]))) continue;
      // It leaves the hands when it is nearest to where the pass came down: a guess first, then the moment itself.
      const from = (t0, wide) => (Q = P) => { const o = Q === P ? a : a.alone(Q); if (!o) return null; const b = o.blur(a.t1); return alone({ pts: f.pts, t0, t1: f.t1, from: (o.space || o.at)(a.t1), wide: wide.map((v, n) => Math.hypot(v, b[n])) }, Q); };
      const g = from(Math.min(a.t1 + 0.06, seen.t), [0.35, 0.35, 0.45])();
      if (!g || g.rms > 1.2) continue;
      let t0 = a.t1;
      const apart = (t) => Math.hypot(...g.at(t).map((v, n) => v - e[n]));
      for (let t = a.t1; t <= Math.min(a.t1 + 0.2, seen.t); t += 0.01) if (apart(t) < apart(t0)) t0 = t;
      Object.assign(f, { alone: from(t0, [0.2, 0.2, 0.2]), begun: true, tied: true });
    }
    return real.sort((a, b) => a.t0 - b.t0);
  }
  // Without court lines: a clean curve that bends down, and nothing more is claimed.
  function plain(l) {
    const f = flat(l.pts);
    if (!f || f.rms > 0.9 || l.pts.length < 7 || far(l.pts) < 6 * mid(l.pts.map((p) => p.d)) || f.fall < 40 || Math.abs(f.drift) > f.fall * 0.9) return null;
    return { t0: l.t0, t1: l.t1, at: f.at, n: l.pts.length, joined: l.joined };
  }
  // With them: what gravity and the size of a ball allow, in a gym.
  function solid(line, P, w, h, side, px) {
    const size = (q) => { const c = place(P, ...q)[2]; return (Math.hypot(P[0], P[1], P[2]) * 2 * R * 0.95) / Math.max(0.3, c); };
    const good = (l, g) => {
      if (!g || g.rms > 1.7 || g.pull < 4.5 || g.pull > 24 || g.speed > 42) return false;
      const ends = [g.from, g.to, g.at((l.t0 + l.t1) / 2)];
      if (ends.some(([x, y, z]) => Math.abs(side ? x : y) > 17 || Math.abs((side ? y : x) - 4.5) > 12 || z < -0.5 || z > 13 || place(P, x, y, z)[2] < 0.5)) return false;
      const k = mid(l.pts.map((p) => p.d / size(g.at(p.t))));
      return k > 0.4 && k < 1.9 && Math.hypot(...g.to.map((v, i) => v - g.from[i])) + Math.max(0, g.at((l.t0 + l.t1) / 2)[2] - Math.max(g.from[2], g.to[2])) > 0.9;
    };
    const out = [];
    let run = [];
    const flush = () => {
      if (!run.length) return;
      let g = chain(run, P, px);
      if (g) {
        // A second look, knowing which ones were hit hard and which came down on the floor.
        let again = false;
        g.forEach((x, k) => {
          if (x.speed > 11 && !run[k].fast) { run[k].fast = true; again = true; }
          const n = g[k + 1];
          if (run[k].joined && n && x.to[2] < 0.5 && n.at(run[k + 1].t0 + 0.05)[2] > x.to[2]) { run[k].land = x.to[2] < 0.32; again = true; }
        });
        if (again) g = chain(run, P, px) || g;
      }
      const bad = g ? g.findIndex((x, k) => !good(run[k], x)) : 0;
      const was = run;
      run = [];
      if (bad >= 0 && was.length > 1) { // one that cannot be the ball spoils the ones it is tied to: try them apart
        [was.slice(0, bad), [was[bad]], was.slice(bad + 1)].forEach((q) => { if (q.length) { q = q.map((l) => ({ pts: l.pts, t0: l.t0, t1: l.t1, joined: l.joined, low: l.low })); out.push(...solid(q, P, w, h, side, px)); } });
        return;
      }
      if (bad >= 0) return;
      g.forEach((x, k) => {
        const l = was[k];
        let peak = 0;
        for (let i = 0; i <= 20; i++) peak = Math.max(peak, x.at(l.t0 + ((l.t1 - l.t0) * i) / 20)[2]);
        const along = side ? 0 : 1;
        // On its own, with no touch before or after it that fits, it has to be long and clean to count.
        if (!k && !l.joined && (l.pts.length < 7 || x.rms > 0.9 || far(l.pts) < 6 * mid(l.pts.map((p) => p.d)))) return;
        out.push({ pts: l.pts, t0: l.t0, t1: l.t1, n: l.pts.length, joined: l.joined, begun: k > 0, space: x.at, blur: x.blur, alone: (Q = P) => alone(l, Q), at: (t) => place(P, ...x.at(t)).slice(0, 2), speed: x.speed, sure: x.sure / x.speed, peak, over: x.from[along] * x.to[along] < 0, from: x.from, to: x.to, pull: x.pull, rms: x.rms });
      });
    };
    run = line;
    flush();
    return out;
  }

  VB.track = { G, R, drag, eye, least, flat, chain, place, ahead, fresh, runs, part, touch, flights, alone, mend };
});
