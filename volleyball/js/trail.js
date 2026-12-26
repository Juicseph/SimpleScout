/*
 * The ball's path and speed over film from a camera that stands still, found in the picture (js/core/track.js) while the film waits to be
 * shown. A path: { t0, t1, p: [[t, x, y]] in shares of the picture, mph or null }.
 */
(function () {
  const VB = window.VB;
  const { h } = VB;
  const SURE = 0.12; // a speed is only shown when it is worked out to within this share
  const HARD = 25; // mph, drawn in the hot color
  const AREA = 768 * 432; // the size the tracker looks at
  const HOLD = 1.6; // seconds a path stays after the ball has gone

  // Runs inside the worker, after track.js.
  function inside() {
    const T = self.VB.track;
    let [w, h, look, g, frames, P, side, last] = [0, 0, null, null, [], null, false, -9];
    self.onmessage = ({ data }) => {
      if ('court' in data) { P = data.court; side = data.side; return; }
      const { frame, t } = data;
      if (!look || data.w !== w || data.h !== h) {
        [w, h] = [data.w, data.h];
        g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
        look = T.eye(w, h).look;
        frames = [];
      }
      g.drawImage(frame, 0, 0, w, h);
      frame.close();
      frames.push({ t, blobs: look(g.getImageData(0, 0, w, h).data) });
      while (frames[0].t < t - 8) frames.shift();
      let paths = null;
      if (t - last > (data.tap ? 1.6 : 0.7)) { // less often while the set tracker looks at the same pictures
        last = t;
        paths = T.flights(frames, { w, h, P, side }).map((f) => {
          const n = Math.max(2, Math.ceil((f.t1 - f.t0) * 40));
          return { t0: f.t0, t1: f.t1, speed: f.speed || null, sure: f.sure == null ? null : f.sure, p: Array.from({ length: n + 1 }, (_, i) => { const s = f.t0 + ((f.t1 - f.t0) * i) / n; const [x, y] = f.at(s); return [s, x / w, y / h]; }) };
        });
      }
      self.postMessage({ t, from: frames[0].t, paths, blobs: data.tap ? frames[frames.length - 1].blobs : null, w, h });
    };
  }

  /* onpaths(list): every path known so far, oldest first. Null if this browser will not start a worker. */
  function finder({ keep = 60, onpaths }) {
    let worker;
    const url = URL.createObjectURL(new Blob([`${VB.track.code};(${inside})()`], { type: 'text/javascript' }));
    try { worker = new Worker(url); } catch (e) { return null; }
    let out = 0; // pictures it has not answered for yet
    let was = -1;
    let paths = [];
    let tap = null;
    worker.onmessage = ({ data }) => {
      out--;
      if (tap && data.blobs) tap(data);
      if (!data.paths) return;
      // The newest look at a stretch is the best one, except where its start was cut off.
      const cut = data.from + 1.2;
      paths = [...paths.filter((p) => p.t0 < cut && p.t1 > data.t - keep), ...data.paths.filter((p) => p.t0 >= cut || data.from < 1).map((p) => ({ t0: p.t0, t1: p.t1, p: p.p, mph: p.speed && p.sure < SURE ? p.speed * 2.23694 : null }))];
      onpaths(paths);
    };
    return {
      /* A copy of the picture goes over. About 30 a second is enough. */
      see(frame, t) {
        if (t - was < 0.024 || out > 3) return;
        was = t;
        const k = Math.sqrt(AREA / (frame.displayWidth * frame.displayHeight));
        const f = frame.clone();
        out++;
        worker.postMessage({ frame: f, t, w: Math.round(frame.displayWidth * k), h: Math.round(frame.displayHeight * k), tap: !!tap }, [f]);
      },
      /* fn({ t, blobs, w, h }): what moved in every picture, for the set tracker. Null stops it. */
      tap(fn) { tap = fn; },
      /* fit: { marks, netH } from the court lines, camera: 'end' or 'side'. Null takes them away again. */
      court(c, camera, w, h) {
        const k = Math.sqrt(AREA / (w * h));
        const [W, H] = [Math.round(w * k), Math.round(h * k)];
        const q = c && VB.lens.pose(c.marks, camera, c.netH, W / H);
        worker.postMessage({ court: q ? VB.lens.matrix(q, W, H) : null, side: VB.lens.camOf(camera) === 'side' });
        return !!q;
      },
      stop() { worker.terminate(); URL.revokeObjectURL(url); },
    };
  }

  /* ---------- drawing ---------- */
  const words = (p) => (p.mph ? `${Math.round(p.mph)} mph` : null);
  const hot = (p) => p.mph >= HARD;
  /* Paths at time t over a picture w by h. */
  function draw(g, w, h, paths, t, { flip = false } = {}) {
    const u = Math.max(1, h / 432); // one dot of a small picture
    const at = (q) => [q[1] * w, q[2] * h];
    const now = (paths || []).filter((p) => t >= p.t0 && t <= p.t1 + HOLD);
    for (const p of now) {
      const pts = p.p.filter((q) => q[0] <= t);
      if (pts.length < 2) continue;
      const fade = t <= p.t1 ? 1 : Math.min(1, (p.t1 + HOLD - t) / 0.5);
      const line = (style, wide) => { g.strokeStyle = style; g.lineWidth = wide * u; g.beginPath(); pts.forEach((q, i) => { const [x, y] = at(q); g[i ? 'lineTo' : 'moveTo'](x, y); }); g.stroke(); };
      g.save();
      g.globalAlpha = fade;
      g.lineCap = g.lineJoin = 'round';
      line('rgba(12,10,8,.55)', 5.4);
      line(hot(p) ? '#ff5a1f' : '#ffe3a8', 3);
      if (t <= p.t1) { const [x, y] = at(pts[pts.length - 1]); g.strokeStyle = '#fff'; g.lineWidth = 1.6 * u; g.beginPath(); g.arc(x, y, 8 * u, 0, 7); g.stroke(); }
      g.restore();
    }
    // The words stand still over the middle of the path, so they can be read from across a gym. The newest one keeps its place.
    const taken = [];
    for (const p of now.slice().reverse()) {
      const say = words(p);
      if (!say) continue;
      const px = (hot(p) ? 27 : 17) * u;
      g.font = `800 ${px}px "Fira Sans Extra Condensed", sans-serif`;
      const wide = g.measureText(say).width + px * 0.7;
      const high = px * 1.25;
      const [x, y] = at(p.p[p.p.length >> 1]);
      const X = Math.max(4 * u, Math.min(w - wide - 4 * u, x - wide / 2));
      const Y = Math.max(4 * u, Math.min(h - high - 4 * u, y - high - 9 * u));
      if (taken.some((q) => X < q[0] + q[2] && q[0] < X + wide && Y < q[1] + q[3] && q[1] < Y + high)) continue;
      taken.push([X, Y, wide, high]);
      g.save();
      g.globalAlpha = t <= p.t1 ? 1 : Math.min(1, (p.t1 + HOLD - t) / 0.5);
      g.translate(X + wide / 2, Y + high / 2);
      if (flip) g.scale(-1, 1); // the picture is mirrored, the words are not
      g.fillStyle = hot(p) ? '#c7370c' : 'rgba(18,14,11,.86)';
      g.beginPath();
      if (g.roundRect) g.roundRect(-wide / 2, -high / 2, wide, high, 4 * u); else g.rect(-wide / 2, -high / 2, wide, high);
      g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(say, 0, px * 0.05);
      g.restore();
    }
  }
  /* The same over a clip in a player. get(): its paths, in the clip's own seconds. */
  function layer(player, get) {
    const c = h('canvas', { class: 'trail', 'aria-hidden': 'true' });
    player.stage.append(c);
    const paint = () => {
      const b = player.box();
      const k = devicePixelRatio || 1;
      const [W, H] = [Math.round(b.w * k), Math.round(b.h * k)];
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      Object.assign(c.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
      const g = c.getContext('2d');
      g.clearRect(0, 0, W, H);
      if (player.ready) draw(g, W, H, get(), player.video.currentTime, { flip: !!player.stage.closest('.mirrored') });
    };
    player.watch(paint);
    player.video.addEventListener('seeked', paint);
    new ResizeObserver(paint).observe(player.stage);
    return paint;
  }

  VB.trail = { finder, draw, layer, words, HARD };
})();
