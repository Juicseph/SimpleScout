/*
 * Ties a still camera's picture to the court, from points a coach clicked. Pure functions.
 *
 * Picture points are [u, v] as shares of the picture's width and height, so they hold at any size.
 * Court points are "as seen on screen", the same frame VB.geo.toScreen gives: for an end camera x runs 0 to 9
 * left to right and y from -9 (far end line) to 9 (near); for a side camera x runs -9 to 9 and y 0 (far) to 9 (near).
 *
 * The floor needs four or more clicked points. Anything off the floor also needs the top of the net.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});

  /* Points on the floor a coach can recognise. Two on each sideline are the least that will do. */
  const end = [
    ['nl', 'near left corner', [0, 9]], ['nr', 'near right corner', [9, 9]], ['fr', 'far right corner', [9, -9]], ['fl', 'far left corner', [0, -9]],
    ['n3l', 'near 3-meter line at the left sideline', [0, 3]], ['n3r', 'near 3-meter line at the right sideline', [9, 3]],
    ['cl', 'center line at the left sideline', [0, 0]], ['cr', 'center line at the right sideline', [9, 0]],
    ['f3r', 'far 3-meter line at the right sideline', [9, -3]], ['f3l', 'far 3-meter line at the left sideline', [0, -3]],
  ];
  // A side camera sees the same court turned a quarter: its left and right ends are the end lines.
  const side = [
    ['nl', 'near left corner', [-9, 9]], ['nr', 'near right corner', [9, 9]], ['fr', 'far right corner', [9, 0]], ['fl', 'far left corner', [-9, 0]],
    ['n3l', 'left 3-meter line at the near sideline', [-3, 9]], ['n3r', 'right 3-meter line at the near sideline', [3, 9]],
    ['cl', 'center line at the near sideline', [0, 9]], ['cr', 'center line at the far sideline', [0, 0]],
    ['f3r', 'right 3-meter line at the far sideline', [3, 0]], ['f3l', 'left 3-meter line at the far sideline', [-3, 0]],
  ];
  const shape = ([id, label, at]) => ({ id, label, at });
  const SPOTS = { end: end.map(shape), side: side.map(shape) };
  // The top of the net straight above each sideline, where the antennas stand.
  const NET = {
    end: [{ id: 'tl', label: 'top of the net at the left antenna', at: [0, 0] }, { id: 'tr', label: 'top of the net at the right antenna', at: [9, 0] }],
    side: [{ id: 'tl', label: 'top of the net at the near antenna', at: [0, 9] }, { id: 'tr', label: 'top of the net at the far antenna', at: [0, 0] }],
  };
  const camOf = (camera) => (camera === 'side' ? 'side' : 'end');

  /* ---------- small linear algebra ---------- */
  // Least squares by normal equations and elimination. Null when the points do not pin it down.
  function solve(rows, rhs) {
    const n = rows[0].length;
    const M = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => rows.reduce((s, r, k) => s + r[i] * (j < n ? r[j] : rhs[k]), 0)));
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-10) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) {
        if (r === c) continue;
        const k = M[r][c] / M[c][c];
        for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  const inverse = ([a, b, c, d, e, f, g, h, i]) => {
    const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
    const D = a * A + b * B + c * C;
    if (Math.abs(D) < 1e-12) return null;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / D);
  };

  const S = 9; // court metres are scaled to about 1 while solving
  /* Floor to picture, from pairs [[x, y], [u, v]]. */
  function plane(pairs) {
    const rows = [];
    const rhs = [];
    for (const [[X, Y], [u0, v0]] of pairs) {
      const [x, y, u, v] = [X / S, Y / S, u0 - 0.5, v0 - 0.5];
      rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]);
      rhs.push(u, v);
    }
    const h = solve(rows, rhs);
    return h && [...h, 1];
  }

  /*
   * marks: { spot id: [u, v] }, floor and net spots together. netH: height of the net in metres.
   * aspect: picture width over height, to give the fit in one unit. Null until there is enough to go on.
   */
  function fit(marks, camera, netH = 2.24, aspect = 16 / 9) {
    const cam = camOf(camera);
    const used = SPOTS[cam].filter((s) => marks[s.id]);
    const along = cam === 'end' ? 0 : 1; // which court axis tells the two sidelines apart
    const lines = [0, 9].map((v) => used.filter((s) => s.at[along] === v).length);
    if (Math.min(...lines) < 2) return byNet(marks, camera, netH, aspect, used);
    const H = plane(used.map((s) => [s.at, marks[s.id]]));
    const back = H && inverse(H);
    if (!back) return null;
    // The camera is in front of every clicked point, and the picture is not mirrored.
    const w = (p) => H[6] * (p[0] / S) + H[7] * (p[1] / S) + 1;
    const sign = Math.sign(w(used[0].at));
    if (used.some((s) => Math.sign(w(s.at)) !== sign)) return null;
    const det = H[0] * (H[4] * H[8] - H[5] * H[7]) - H[1] * (H[3] * H[8] - H[5] * H[6]) + H[2] * (H[3] * H[7] - H[4] * H[6]);
    if (det * sign <= 0) return null;

    const top = NET[cam].filter((s) => marks[s.id]);
    let P3 = null;
    if (top.length === 2) {
      const rows = [];
      const rhs = [];
      for (const s of top) {
        const [x, y] = [s.at[0] / S, s.at[1] / S];
        const [u, v] = [marks[s.id][0] - 0.5, marks[s.id][1] - 0.5];
        const [a, b, c] = [H[0] * x + H[1] * y + H[2], H[3] * x + H[4] * y + H[5], H[6] * x + H[7] * y + 1];
        const z = netH / S;
        rows.push([z, 0, -u * z], [0, z, -v * z]);
        rhs.push(u * c - a, v * c - b);
      }
      P3 = solve(rows, rhs);
    }

    /* Court to picture. h: metres above the floor. Null behind the camera, or off the floor without the net. */
    function toPicture([X, Y], h = 0) {
      if (h && !P3) return null;
      const [x, y, z] = [X / S, Y / S, h / S];
      const c = H[6] * x + H[7] * y + 1 + (P3 ? P3[2] * z : 0);
      if (c * sign <= 1e-6) return null;
      return [(H[0] * x + H[1] * y + H[2] + (P3 ? P3[0] * z : 0)) / c + 0.5, (H[3] * x + H[4] * y + H[5] + (P3 ? P3[1] * z : 0)) / c + 0.5];
    }
    /* Picture to the floor. Null above the horizon. */
    function toFloor([u0, v0]) {
      const [u, v] = [u0 - 0.5, v0 - 0.5];
      const c = back[6] * u + back[7] * v + back[8];
      if (c * sign <= 1e-6) return null;
      return [((back[0] * u + back[1] * v + back[2]) / c) * S, ((back[3] * u + back[4] * v + back[5]) / c) * S];
    }
    // How far the clicked points are from where the fitted court puts them, in metres on the floor.
    const off = used.map((s) => { const q = toFloor(marks[s.id]); return q ? Math.hypot(q[0] - s.at[0], q[1] - s.at[1]) : 9; });
    // Metres on the floor for a click that is off by a 200th of the picture's height, at one place.
    function blur(p) {
      const q = toPicture(p);
      if (!q) return null;
      const d = 0.005;
      const ds = [[d / aspect, 0], [0, d]].map(([a, b]) => { const r = toFloor([q[0] + a, q[1] + b]); return r ? Math.hypot(r[0] - p[0], r[1] - p[1]) : 9; });
      return Math.max(...ds);
    }
    return { cam, toPicture, toFloor, blur, n: used.length, off: used.length > 4 ? Math.max(...off) : null, tall: !!P3 };
  }

  // One sideline is out of the picture, as it often is close beside the net. The tops of the net make up for it: they say where the
  // camera stood, and that says where the other sideline is.
  function byNet(marks, camera, netH, aspect, used) {
    if (used.length < 3 || !NET[camOf(camera)].every((s) => marks[s.id])) return null;
    const q = pose(marks, camera, netH, aspect);
    if (!q || q.off > 0.012) return null;
    const P = matrix(q, aspect, 1);
    const more = {};
    for (const s of SPOTS[camOf(camera)]) {
      if (marks[s.id]) continue;
      const [x, y, c] = [0, 4, 8].map((r) => P[r] * s.at[0] + P[r + 1] * s.at[1] + P[r + 3]);
      if (c > 0.5) more[s.id] = [x / c / aspect, y / c];
    }
    const F = fit({ ...more, ...marks }, camera, netH, aspect);
    return F && { ...F, n: used.length };
  }

  /* A video's court lines at time t. A coach can set them again from the moment the camera was moved. */
  const setAt = (video, t) => ((video && video.court) || []).filter((c) => c.from <= t + 0.02).pop() || ((video && video.court) || [])[0] || null;

  const courtOf = (match, video, t) => setAt(video, t) || match.courtAll || null;
  /* The floor as a sheet to draw on: court points to and from picture heights measured from the middle. Null without court lines. */
  function sheet(match, video, t, aspect) {
    const c = courtOf(match, video, t);
    const F = c && fit(c.marks, match.camera, c.netH, aspect);
    return F && {
      F,
      to: (p) => { const q = F.toPicture(p); return q && [(q[0] - 0.5) * aspect, q[1] - 0.5]; },
      from: ([x, y]) => F.toFloor([x / aspect + 0.5, y + 0.5]),
    };
  }

  /*
   * Where the camera stood, from the same clicked points: { p: [x, y, height], dir, up (same axes), fov, off }.
   * The camera is taken to be an ordinary one: square dots, looking through the middle of its picture. off: how far the
   * points miss, as a share of the picture's height. q: the bare numbers, to start from again. Null when nothing sensible fits.
   */
  function pose(marks, camera, netH = 2.24, aspect = 16 / 9, start = null) {
    const cam = camOf(camera);
    const pts = [...SPOTS[cam].map((s) => [s, 0]), ...NET[cam].map((s) => [s, netH])].filter(([s]) => marks[s.id])
      .map(([s, z]) => ({ at: [s.at[0], z, s.at[1]], to: [(marks[s.id][0] - 0.5) * aspect, 0.5 - marks[s.id][1]] }));
    if (pts.length < 4) return null;
    // x right, y up, z towards the near side. The numbers: place, turn, tilt, roll, and how long the lens is (log).
    const axes = ([, , , yaw, tilt, roll]) => {
      const [cy, sy, ct, st, cr, sr] = [Math.cos(yaw), Math.sin(yaw), Math.cos(tilt), Math.sin(tilt), Math.cos(roll), Math.sin(roll)];
      const dir = [-sy * ct, st, -cy * ct];
      const [r0, u0] = [[cy, 0, -sy], [sy * st, ct, cy * st]];
      return { dir, right: r0.map((v, i) => v * cr + u0[i] * sr), up: u0.map((v, i) => v * cr - r0[i] * sr) };
    };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const miss = (q) => {
      const { dir, right, up } = axes(q);
      const f = Math.exp(q[6]);
      return pts.flatMap(({ at, to }) => {
        const d = [at[0] - q[0], at[1] - q[1], at[2] - q[2]];
        const far = Math.max(0.2, dot(d, dir));
        return [(f * dot(d, right)) / far - to[0], (f * dot(d, up)) / far - to[1]];
      });
    };
    const cost = (e) => e.reduce((n, v) => n + v * v, 0);
    const mid = cam === 'end' ? [4.5, 0] : [0, 4.5];
    let best = null;
    // Tried from many places, since from a poor one it can settle on a camera that is not there. start: a camera known to be close by.
    const from = start ? [start.q] : [];
    if (!start) for (const high of [2, 5, 10]) for (const back of [13, 22]) for (const f of [0.9, 2]) for (const [aside, turn] of pts.length < 8 ? [[0, 0], [-7, -0.4], [7, 0.4]] : [[0, 0]]) from.push([mid[0] + aside, high, mid[1] + back, turn, -Math.atan2(high - 0.5, back), 0, Math.log(f)]);
    for (let q of from) {
      let e = miss(q);
      let c = cost(e);
      let k = 1e-2;
      for (let n = 0; n < 60 && k < 1e8; n++) {
        const J = q.map((v, j) => { const d = 1e-5 * Math.max(1, Math.abs(v)); const w = q.slice(); w[j] += d; return miss(w).map((x, i) => (x - e[i]) / d); });
        const M = q.map((_, a) => q.map((__, b) => J[a].reduce((s, v, i) => s + v * J[b][i], 0) * (a === b ? 1 + k : 1) + (a === b ? 1e-9 : 0)));
        const g = q.map((_, a) => -J[a].reduce((s, v, i) => s + v * e[i], 0));
        const d = square(M, g);
        const w = d && q.map((v, i) => v + d[i]);
        const e2 = w && miss(w);
        const c2 = e2 ? cost(e2) : Infinity;
        if (c2 < c) { const small = c - c2 < 1e-12; q = w; e = e2; c = c2; k = Math.max(1e-9, k * 0.3); if (small) break; } else k *= 6;
      }
      if (q[1] > 0.3 && q[1] < 40 && Math.abs(q[5]) < 0.7 && (!best || c < best.c)) best = { q, c };
    }
    if (!best) return null;
    const { q, c } = best;
    const { dir, up } = axes(q);
    const flat = ([x, y, z]) => [x, z, y]; // court x, court y, height
    return { p: flat(q), dir: flat(dir), up: flat(up), fov: (2 * Math.atan(0.5 / Math.exp(q[6])) * 180) / Math.PI, off: Math.sqrt(c / pts.length), q };
  }
  /* The same camera as 12 numbers: court x, court y and height to dots of a picture w by h, the third one how far away it is. */
  function matrix(q, w, h) {
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const right = cross(q.up, q.dir); // court x, y and height are a left-handed set
    const f = (0.5 * h) / Math.tan((q.fov * Math.PI) / 360);
    const row = (a, k) => { const m = a.map((v, i) => f * v + k * q.dir[i]); return [...m, -(m[0] * q.p[0] + m[1] * q.p[1] + m[2] * q.p[2])]; };
    return [...row(right, w / 2), ...row(q.up.map((v) => -v), h / 2), ...q.dir, -(q.dir[0] * q.p[0] + q.dir[1] * q.p[1] + q.dir[2] * q.p[2])];
  }
  // Elimination for a small square system.
  function square(M, g) {
    const n = g.length;
    const A = M.map((r, i) => [...r, g[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-18) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j <= n; j++) A[r][j] -= k * A[c][j]; }
    }
    return A.map((r, i) => r[n] / r[i]);
  }

  /* Between a click on film and the attack frame of the team that attacks from `from` (near, far, left, right). */
  const toAttack = (from, p) => VB.geo.fromScreen(VB.geo.DIR[from] || 'up', p);
  const fromAttack = (from, p) => VB.geo.toScreen(VB.geo.DIR[from] || 'up', p);

  VB.lens = { SPOTS, NET, camOf, fit, setAt, courtOf, sheet, pose, matrix, toAttack, fromAttack };
})(typeof window !== 'undefined' ? window : globalThis);
