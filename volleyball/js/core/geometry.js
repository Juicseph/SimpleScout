/*
 * Court geometry.
 *
 * Every trace is stored in the "attack frame", in metres, so film from any
 * camera and either side of the net lands on the same diagram:
 *   x  0..9   attacker's left to right, facing the net
 *   y  < 0    attacker's own side (end line at -9)
 *   y  = 0    the net
 *   y  > 0    defending side (end line at +9)
 */
(function (root) {
  const VB = (root.VB = root.VB || {});

  // Which way the attack travels on screen, for each place the attacker can be.
  const DIR = { near: 'up', far: 'down', left: 'right', right: 'left' };

  function toScreen(dir, [x, y]) {
    if (dir === 'down') return [9 - x, y];
    if (dir === 'right') return [y, x];
    if (dir === 'left') return [-y, 9 - x];
    return [x, -y];
  }
  function fromScreen(dir, [sx, sy]) {
    if (dir === 'down') return [9 - sx, sy];
    if (dir === 'right') return [sy, sx];
    if (dir === 'left') return [9 - sy, -sx];
    return [sx, -sy];
  }

  // Zones are numbered from the DEFENDERS' side: their right back is 1.
  const GRID9 = [
    [2, 3, 4], // 0-3 m from the net, attacker's left to right
    [9, 8, 7],
    [1, 6, 5],
  ];
  const GRID6 = [
    [2, 3, 4],
    [1, 6, 5],
  ];
  function landingZone(p, zones = 9) {
    if (!p) return null;
    const [x, y] = p;
    if (y < 0) return 'net'; // came back to (or never left) the attacker's side
    if (x < 0 || x > 9 || y > 9) return 'out';
    const col = Math.min(2, Math.floor(x / 3));
    const deep = Math.min(2, Math.floor(y / 3));
    return zones === 6 ? GRID6[Math.min(1, deep)][col] : GRID9[deep][col];
  }

  function contactLane(p) {
    if (!p) return null;
    if (p[1] < -3) return 'back';
    return p[0] < 3 ? 'left' : p[0] <= 6 ? 'middle' : 'right';
  }

  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // Ramer-Douglas-Peucker: thins a freehand drag down to its real bends.
  function simplify(pts, eps = 0.18) {
    if (pts.length < 3) return pts.slice();
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const len = dist(a, b);
    let worst = 0;
    let at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const d = len < 1e-9 ? dist(a, p)
        : Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst <= eps) return [a, b];
    return simplify(pts.slice(0, at + 1), eps).slice(0, -1).concat(simplify(pts.slice(at), eps));
  }

  // n points evenly spaced by distance along a path.
  function resample(pts, n) {
    if (pts.length === 1) return Array.from({ length: n }, () => pts[0].slice());
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    const total = cum[cum.length - 1];
    const out = [];
    let j = 1;
    for (let i = 0; i < n; i++) {
      const target = (total * i) / (n - 1);
      while (j < pts.length - 1 && cum[j] < target) j++;
      const seg = cum[j] - cum[j - 1];
      const f = seg < 1e-9 ? 0 : (target - cum[j - 1]) / seg;
      out.push([
        pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * f,
        pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * f,
      ]);
    }
    return out;
  }

  function meanPath(paths, n = 14) {
    const usable = paths.filter((p) => p && p.length > 1).map((p) => resample(p, n));
    if (!usable.length) return null;
    return Array.from({ length: n }, (_, i) => [
      usable.reduce((s, p) => s + p[i][0], 0) / usable.length,
      usable.reduce((s, p) => s + p[i][1], 0) / usable.length,
    ]);
  }

  // A traced run ends at contact. Attacks from a stats file have the contact but no run.
  const contactOf = (a) => (a.path && a.path.length ? a.path[a.path.length - 1] : a.contact || null);

  VB.geo = { DIR, toScreen, fromScreen, GRID9, GRID6, landingZone, contactLane, simplify, resample, meanPath, contactOf, dist };
})(typeof window !== 'undefined' ? window : globalThis);
