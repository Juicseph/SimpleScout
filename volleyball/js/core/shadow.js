/*
 * The block's shadow: the floor a hard, straight hit cannot reach because hands are in the way. From clicks a coach makes on the film
 * at contact: the ball, the blockers' hands and the diggers' feet. Nothing here looks at the picture. Pure functions.
 *
 * One camera sees a line, not a point, so each click needs one more fact. Hands are taken to be just over the net. The ball is taken to
 * be as far off the net as the swing's contact spot says, and the coach can change that.
 *
 * Spots are in the attack's own frame: x 0 to 9 from left to right as the hitter faces the net, y below 0 on the hitter's side.
 * Kept on the attack as `shadow`: { t, ball: [x, y, height], see: [u, v] of the ball, hands: [[x, height]], dig: [[x, y]] }.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const OVER = 0.2; // hands reach this far over the net, metres
  const HALF = 0.45; // to each side of the click between the hands, with half a ball
  const TOP = 0.1; // fingers above that click
  const BALL = 0.1;
  const SPEED = 20; // m/s, 45 mph: a hard hit
  const G = 9.81;
  const EDGE = 0.5; // a digger this close to the edge of the shadow is on it
  const NETH = 2.24;
  const r2 = (v) => Math.round(v * 100) / 100;

  /* From a point of the picture to a line through the gym, in the attack's frame. pose: from `lens.pose`. */
  function sight(pose, aspect, from) {
    const I = ([x, y, z]) => [x, z, y]; // x right, up, towards the near side
    const [d, u] = [I(pose.dir), I(pose.up)];
    const right = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const k = 2 * Math.tan((pose.fov * Math.PI) / 360);
    const p = VB.lens.toAttack(from, [pose.p[0], pose.p[1]]);
    return ([a, b]) => {
      const v = d.map((x, i) => x + right[i] * (a - 0.5) * k * aspect + u[i] * (0.5 - b) * k);
      const q = VB.lens.toAttack(from, [pose.p[0] + v[0], pose.p[1] + v[2]]);
      return { p: [p[0], p[1], pose.p[2]], d: [q[0] - p[0], q[1] - p[1], v[1]] };
    };
  }
  const on = (ray, s) => ray.p.map((v, i) => v + ray.d[i] * s);
  // Seen along the net, a click says nothing about where along it the hands are. Then the floor under the blocker is needed too.
  const along = (ray) => Math.abs(ray.d[1]) < 0.6 * Math.hypot(ray.d[0], ray.d[1]);

  /* A blocker's hands: [x, height], or null when that cannot be. foot: the floor under the blocker. */
  function handAt(ray, foot) {
    const [dx, dy] = ray.d;
    const s = foot ? ((foot[0] - ray.p[0]) * dx + (OVER - ray.p[1]) * dy) / (dx * dx + dy * dy) : (OVER - ray.p[1]) / dy;
    const [x, , z] = on(ray, s);
    const at = foot ? foot[0] : x;
    return s > 0 && z > 1.9 && z < 3.5 && at > -0.7 && at < 9.7 ? [r2(at), r2(z)] : null;
  }
  /* The ball: [x, y, height], or null. spot: where the hitter met it, as tagged. */
  function ballAt(ray, spot) {
    const y = Math.min(-0.1, spot[1]);
    const s = along(ray) ? (spot[0] - ray.p[0]) / ray.d[0] : (y - ray.p[1]) / ray.d[1];
    const b = on(ray, s);
    return s > 0 && b[2] > 1.6 && b[2] < 4.2 && b[1] < 0.3 && b[1] > -9 && b[0] > -2 && b[0] < 11 ? [r2(b[0]), r2(Math.min(-0.1, b[1])), r2(b[2])] : null;
  }

  // How high a hard hit from the ball to a spot on the floor is, a share of the way there.
  function high(ball, q, share) {
    const T = Math.hypot(q[0] - ball[0], q[1] - ball[1]) / SPEED;
    const up = ((G * T * T) / 2 - ball[2]) / T;
    const t = T * share;
    return ball[2] + up * t - (G * t * t) / 2;
  }
  /* What a hard hit to this spot on the floor meets: 'shadow' (hands), 'net' or 'open'. */
  function meets({ ball, hands }, q, netH = NETH) {
    const share = (y) => (y - ball[1]) / (q[1] - ball[1]);
    if (q[1] <= OVER) return 'net';
    const x = ball[0] + (q[0] - ball[0]) * share(OVER);
    const z = high(ball, q, share(OVER));
    if (hands.some((h) => Math.abs(x - h[0]) <= HALF && z <= h[1] + TOP)) return 'shadow';
    return high(ball, q, share(0)) < netH + BALL ? 'net' : 'open';
  }
  /* The share of the floor a hard hit could reach that the block takes away. */
  function taken(S, netH = NETH) {
    let [hid, open] = [0, 0];
    for (let x = 0.15; x < 9; x += 0.3) for (let y = 0.15; y < 9; y += 0.3) {
      if (meets({ ball: S.ball, hands: [] }, [x, y], netH) === 'net') continue;
      if (meets(S, [x, y], netH) === 'shadow') hid++; else open++;
    }
    return hid + open ? hid / (hid + open) : 0;
  }

  // Where a hard hit comes down that crosses (x, y) at a height.
  function past(ball, x, y, z) {
    const d0 = Math.hypot(x - ball[0], y - ball[1]);
    const k = G / (2 * SPEED * SPEED);
    const a = (z - ball[2] + k * d0 * d0) / d0;
    const d = (a + Math.sqrt(a * a + 4 * k * ball[2])) / (2 * k);
    return [ball[0] + ((x - ball[0]) * d) / d0, ball[1] + ((y - ball[1]) * d) / d0];
  }
  function clip(pts, inside, cross) {
    return pts.flatMap((p, i) => {
      const q = pts[(i + 1) % pts.length];
      return [...(inside(p) ? [p] : []), ...(inside(p) !== inside(q) ? [cross(p, q)] : [])];
    });
  }
  /* The floor behind each blocker, as corners on the defenders' court, from the net to where a ball just over the hands lands. */
  function outlines({ ball, hands }) {
    const side = (i, v, sign) => [(p) => sign * (p[i] - v) <= 0, (p, q) => { const t = (v - p[i]) / (q[i] - p[i]); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }];
    return hands.map(([hx, hz]) => {
      const xs = Array.from({ length: 13 }, (_, i) => hx - HALF + (i * HALF) / 6);
      const far = xs.map((x) => past(ball, x, OVER, hz + TOP));
      let pts = [...xs.map((x) => [x, OVER]), ...far.reverse()];
      for (const [i, v, sign] of [[0, 0, -1], [0, 9, 1], [1, 9, 1]]) pts = clip(pts, ...side(i, v, sign));
      return pts;
    }).filter((p) => p.length > 2);
  }

  /* 'shadow', 'edge' or 'open' for a digger's feet. Around the edge is where the ball comes past the hands. */
  function digger(S, q) {
    const ring = [q, ...Array.from({ length: 8 }, (_, i) => [q[0] + EDGE * Math.cos((i * Math.PI) / 4), Math.max(OVER + 0.05, q[1] + EDGE * Math.sin((i * Math.PI) / 4))])];
    const n = ring.filter((p) => meets(S, p) === 'shadow').length;
    return n === ring.length ? 'shadow' : n ? 'edge' : 'open';
  }
  const whole = (a) => !!(a.shadow && a.shadow.ball && a.shadow.hands && a.shadow.hands.length);

  /* Everything one marked swing says. a: the attack. */
  function read(a, netH = NETH) {
    if (!whole(a)) return null;
    const S = a.shadow;
    const dig = (S.dig || []).map((q) => digger(S, q));
    const n = (k) => dig.filter((d) => d === k).length;
    const at = a.land && a.land[1] > OVER ? a.land : null;
    return {
      taken: taken(S, netH), dig, shadow: n('shadow'), edge: n('edge'), open: n('open'),
      land: at ? meets(S, at, netH) : null,
      near: at && dig.length ? Math.min(...S.dig.map((q) => Math.hypot(q[0] - at[0], q[1] - at[1]))) : null,
    };
  }

  VB.shadow = { OVER, HALF, TOP, SPEED, EDGE, sight, along, handAt, ballAt, meets, taken, past, outlines, digger, whole, read };
})(typeof window !== 'undefined' ? window : globalThis);
