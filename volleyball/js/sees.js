/*
 * Reads a whole film for the ball: every picture goes past the tracker (js/core/track.js), off to the side in workers.
 *
 * An MP4 or MOV is unpacked straight from the file, several stretches at once, which is faster than playing it and misses no picture.
 * Any other film the browser can play is played through once.
 */
(function () {
  const VB = window.VB;
  const AREA = 768 * 432; // the size the tracker looks at
  const STEP = 1 / 34; // about 30 pictures a second is all it needs
  const WARM = 1.6; // seconds before a stretch, for the eye to learn what the empty gym looks like

  // Runs inside the worker, after track.js.
  function inside() {
    const T = self.VB.track;
    let [w, h, look, g, found, last] = [0, 0, null, null, [], -9];
    const start = (W, H) => { [w, h] = [W, H]; g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); look = T.eye(w, h).look; };
    const see = (t) => { const blobs = look(g.getImageData(0, 0, w, h).data); found.push({ t, blobs }); };
    const fail = (e) => self.postMessage({ error: e.message || String(e) });

    // A stretch of an MP4: at, size, key and time of each of its frames, in the order they are stored.
    async function film({ file, config, turn, at, size, key, time, from, to }) {
      const n = at.length;
      let bad = null;
      let done = 0;
      const show = (f) => {
        const t = f.timestamp / 1e6;
        if (t >= from - WARMING && t < to && t - last >= STEPPING) {
          last = t;
          const flat = turn % 2 === 0;
          g.setTransform(1, 0, 0, 1, w / 2, h / 2);
          g.rotate((turn * Math.PI) / 2);
          const [a, b] = flat ? [w, h] : [h, w];
          g.drawImage(f, -a / 2, -b / 2, a, b);
          see(t);
          if (++done % 20 === 0) self.postMessage({ upto: Math.max(0, Math.min(1, (t - from) / (to - from))) });
        }
        f.close();
      };
      const dec = new VideoDecoder({ output: (f) => { try { show(f); } catch (e) { bad = bad || e; f.close(); } }, error: (e) => { bad = bad || e; } });
      dec.configure({ ...config, hardwareAcceleration: 'no-preference' });
      for (let i = 0; i < n && !bad;) {
        let j = i; // frames that lie together are read together
        while (j + 1 < n && at[j + 1] >= at[j] && at[j + 1] + size[j + 1] - at[i] < 6e6) j++;
        const buf = await file.slice(at[i], at[j] + size[j]).arrayBuffer();
        for (let k = i; k <= j && !bad; k++) {
          while (dec.decodeQueueSize > 16 && !bad) await new Promise((ok) => setTimeout(ok, 2));
          if (dec.state !== 'configured') break;
          dec.decode(new EncodedVideoChunk({ type: key[k] ? 'key' : 'delta', timestamp: Math.round(time[k] * 1e6), data: new Uint8Array(buf, at[k] - at[i], size[k]) }));
        }
        i = j + 1;
      }
      if (!bad) await dec.flush();
      if (bad) throw bad;
      dec.close();
      self.postMessage({ frames: found.filter((f) => f.t >= from - 0.001), pictures: done });
    }
    /*
     * From blobs to flights, a dozen seconds at a time. cams: the camera, and the same from slightly different clicks. Sent back as plain
     * numbers: each flight at moments 0.04 s apart from its start on past its end, through every camera.
     */
    function flights({ frames, w: W, h: H, cams, side }) {
      const [LONG, LAP] = [14, 3];
      const out = [];
      const end = frames.length ? frames[frames.length - 1].t : 0;
      const first = frames.length ? frames[0].t : 0;
      for (let a = first; a < end; a += LONG - LAP) {
        const part = frames.filter((f) => f.t >= a && f.t < a + LONG);
        for (const f of T.mend(T.flights(part, { w: W, h: H, P: cams[0], side }), part, { w: W, h: H, P: cams[0], side })) {
          const m = (f.t0 + f.t1) / 2;
          if ((a > first && m < a + LAP / 2) || (a + LONG < end && m >= a + LONG - LAP / 2)) continue; // the next stretch, or the one before, sees it better
          const times = [];
          const g = f.alone();
          if (!g || f.t1 - g.t0 < 0.16) continue;
          for (let t = g.t0; t <= f.t1 + 1.5 && times.length < 160; t += 0.04) times.push(t);
          const through = cams.slice(1).map((P) => f.alone(P)).filter(Boolean);
          out.push({ t0: g.t0, t1: f.t1, n: f.n, begun: f.begun || g.cut, joined: f.joined, quick: f.quick, speed: g.speed, sure: f.sure, space: times.map(g.at), blur: times.map(g.blur), others: through.map((o) => times.map(o.at)) });
        }
        self.postMessage({ upto: Math.min(1, (a + LONG - first) / (end - first)) });
      }
      self.postMessage({ flights: out });
    }
    self.onmessage = ({ data }) => {
      if (data.film) { start(data.w, data.h); film(data.film).catch(fail); }
      if (data.fit) try { flights(data.fit); } catch (e) { fail(e); }
      if (data.frame) { // played, one picture at a time
        if (!look) start(data.w, data.h);
        g.drawImage(data.frame, 0, 0, w, h);
        data.frame.close();
        see(data.t);
        self.postMessage({ seen: data.t });
      }
      if (data.over) self.postMessage({ frames: found, pictures: found.length });
    };
  }
  const code = () => `${VB.track.code};(${String(inside).replace(/WARMING/g, WARM).replace(/STEPPING/g, STEP)})()`;
  function helper() {
    const url = URL.createObjectURL(new Blob([code()], { type: 'text/javascript' }));
    const worker = new Worker(url);
    return { worker, stop() { worker.terminate(); URL.revokeObjectURL(url); } };
  }
  const STOPPED = () => Object.assign(new Error('Stopped.'), { stopped: true });
  // One question to a worker, one answer. onpart: what comes in before that.
  function ask(H, message, wants, onpart, held) {
    return new Promise((ok, no) => {
      held.push(() => no(STOPPED()));
      H.worker.onmessage = ({ data }) => { if (data.error) no(new Error(data.error)); else if (wants in data) ok(data); else if (onpart) onpart(data); };
      H.worker.onerror = (e) => no(new Error(e.message || 'The reader stopped.'));
      H.worker.postMessage(message);
    });
  }
  const sized = (w, h) => { const k = Math.sqrt(AREA / (w * h)); return [Math.round(w * k), Math.round(h * k)]; };

  /*
   * file: the film. from, to: seconds of it. onprogress(share). Gives { frames: [{ t, blobs }], w, h, how, stop }. Throws with .stopped
   * after stop().
   */
  function read(file, url, { from = 0, to = Infinity, onprogress = () => {} } = {}) {
    const held = [];
    const helpers = [];
    const extra = [];
    let quit = false;
    const stop = () => { quit = true; held.forEach((f) => f()); extra.forEach((f) => f()); helpers.forEach((h) => h.stop()); };
    const done = (async () => {
      try {
        const quick = await unpack().catch((e) => { if (quit || e.stopped) throw e; console.warn('Playing the film instead of unpacking it:', e.message); return null; });
        return quick || await play();
      } finally { extra.forEach((f) => f()); helpers.forEach((h) => h.stop()); }
    })();
    done.catch(() => {});

    async function unpack() {
      if (!file || !window.VideoDecoder || !window.OffscreenCanvas) return null;
      const film = await VB.mp4cut.open(file);
      const all = VB.mp4cut.config(film);
      if (!all) return null;
      const { turn, ...config } = all;
      if (!(await VideoDecoder.isConfigSupported(config)).supported) return null;
      const t = film.video;
      const time = Float64Array.from({ length: t.n }, (_, i) => t.sees(i));
      let end = 0;
      for (const x of time) end = Math.max(end, x);
      const [a, b] = [Math.max(0, from), Math.min(to, end + 0.1)];
      const [cw, ch] = turn % 2 ? [config.codedHeight, config.codedWidth] : [config.codedWidth, config.codedHeight];
      const shown = await size(url).catch(() => null); // the picture may be a little smaller than what is stored, or not have square dots
      const [w, h] = sized(...(shown || [cw, ch]));
      const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1, Math.ceil((b - a) / 15)));
      const share = new Array(n).fill(0);
      const parts = await Promise.all(share.map(async (_, k) => {
        const [p, q] = [a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n];
        let first = 0;
        for (let i = 0; i < t.n; i++) if (t.key[i] && time[i] <= Math.max(0, p - WARM)) first = i;
        let last = first;
        for (let i = first; i < t.n; i++) if (time[i] < q) last = i;
        const cut = (list) => list.slice(first, last + 1);
        const H = helper();
        helpers.push(H);
        return ask(H, { film: { file, config, turn, at: cut(t.at), size: cut(t.size), key: cut(t.key), time: cut(time), from: p, to: q }, w, h }, 'frames', (m) => { share[k] = m.upto; onprogress(share.reduce((x, y) => x + y, 0) / n); }, held);
      }));
      return { frames: parts.flatMap((p) => p.frames), w, h, how: 'unpacked' };
    }
    const size = (src) => new Promise((ok, no) => {
      const v = document.createElement('video');
      v.preload = 'metadata'; v.muted = true;
      v.onloadedmetadata = () => { const o = [v.videoWidth, v.videoHeight]; v.removeAttribute('src'); v.load(); if (o[0]) ok(o); else no(new Error('No picture.')); };
      v.onerror = () => no(new Error('This browser cannot play the film.'));
      v.src = src;
    });
    async function play() {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, playsInline: true, preload: 'auto', className: 'sees-film' });
      v.setAttribute('aria-hidden', 'true');
      if (!v.requestVideoFrameCallback || !window.OffscreenCanvas) throw new Error('This browser cannot read a film picture by picture. Use Chrome or Edge.');
      document.body.append(v); // a film that is not on the page may not be drawn
      extra.push(() => { v.pause(); v.removeAttribute('src'); v.load(); v.remove(); });
      await new Promise((ok, no) => { held.push(() => no(STOPPED())); v.onloadeddata = ok; v.onerror = () => no(new Error('This browser cannot play the film.')); v.src = url; });
      const [w, h] = sized(v.videoWidth, v.videoHeight);
      const end = Math.min(to, v.duration);
      if (from > 0) { v.currentTime = from; await new Promise((ok) => { v.onseeked = ok; }); }
      const H = helper();
      helpers.push(H);
      let [out, last] = [0, -9];
      const answer = ask(H, {}, 'frames', () => { out--; }, held);
      await new Promise((ok, no) => {
        held.push(() => no(STOPPED()));
        const see = async (_, meta) => {
          if (quit) return;
          const t = meta.mediaTime;
          if (t - last >= STEP) {
            last = t;
            try { const frame = await createImageBitmap(v, { resizeWidth: w, resizeHeight: h }); out++; H.worker.postMessage({ frame, t, w, h }, [frame]); } catch (e) { return no(e); }
            onprogress((t - from) / (end - from));
          }
          if (out > 6 && !v.paused) { v.pause(); const go = setInterval(() => { if (quit) return clearInterval(go); if (out < 2) { clearInterval(go); v.play().catch(no); } }, 15); }
          if (t >= end - 0.05) return ok();
          v.requestVideoFrameCallback(see);
        };
        v.requestVideoFrameCallback(see);
        v.onended = ok;
        v.play().catch(no);
      });
      H.worker.postMessage({ over: true });
      return { frames: (await answer).frames, w, h, how: 'played' };
    }
    return { done, stop };
  }

  /* The flights in what read() gave. cams: from VB.aim.cameras. Each has space(t), blur(t) and others, the same through the other cameras, as plain look-ups. */
  async function flights(got, cams, side, onprogress = () => {}) {
    const J = judge();
    try { return await J.ask(got, cams, side, onprogress); } finally { J.stop(); }
  }
  /* The same again and again, for a live picture: one helper that stays. */
  function judge() {
    const H = helper();
    const held = [];
    let busy = false;
    const at = (f, rows) => (t) => { const q = Math.max(0, Math.min(rows.length - 1.0001, (t - f.t0) / 0.04)); const i = Math.floor(q); return rows[i].map((v, j) => v + ((rows[i + 1] || rows[i])[j] - v) * (q - i)); };
    return {
      get busy() { return busy; },
      async ask({ frames, w, h }, cams, side, onprogress = () => {}) {
        busy = true;
        held.length = 0;
        try {
          const { flights: list } = await ask(H, { fit: { frames, w, h, cams, side } }, 'flights', (m) => onprogress(m.upto), held);
          return list.map((f) => ({ ...f, space: at(f, f.space), blur: at(f, f.blur), others: f.others.map((o) => ({ at: at(f, o) })) }));
        } catch (e) { if (e.stopped) return null; throw e; } finally { busy = false; }
      },
      stop() { held.forEach((f) => f()); H.stop(); },
    };
  }

  VB.sees = { read, flights, judge };
})();
