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
    if (Math.min(...lines) < 2) return null;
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

  /* A video's court lines at time t. A coach can set them again from the moment the camera was moved. */
  const setAt = (video, t) => ((video && video.court) || []).filter((c) => c.from <= t + 0.02).pop() || ((video && video.court) || [])[0] || null;

  /* Between a click on film and the attack frame of the team that attacks from `from` (near, far, left, right). */
  const toAttack = (from, p) => VB.geo.fromScreen(VB.geo.DIR[from] || 'up', p);
  const fromAttack = (from, p) => VB.geo.toScreen(VB.geo.DIR[from] || 'up', p);

  VB.lens = { SPOTS, NET, camOf, fit, setAt, toAttack, fromAttack };
})(typeof window !== 'undefined' ? window : globalThis);
