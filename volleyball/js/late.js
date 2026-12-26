/*
 * A camera shown late. Every picture is packed as it comes in (H.264, by the computer's own video chip where it has one), held in memory,
 * and unpacked again when it is due, so a minute of delay costs about as much memory as a minute of video. Nothing is written to disk and
 * nothing leaves the computer.
 */
(function () {
  const VB = window.VB;
  const KEEP = 14; // seconds held after they were shown, for saving a rep and for a longer delay without a wait
  const RATE = 8; // megabits a second at 720p
  const can = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.VideoEncoder && window.VideoDecoder && window.VideoFrame);
  const clock = () => performance.now() / 1000;

  /*
   * stream: from the camera. video: an element playing it, for browsers that only hand out pictures that way. canvas: where the late picture
   * goes. ondraw(g, w, h, t): draw over it. onframe(frame, t): every new picture. onsize(w, h): once the camera's size is known.
   */
  function open({ stream, video, canvas, delay, ondraw = () => {}, onframe = () => {}, onsize = () => {}, onerror = () => {} }) {
    const g = canvas.getContext('2d');
    let held = []; // { data, ts, key, dur }, oldest first. ts in microseconds
    let base = 0; // how many have been let go from the front
    let size = null;
    let kind = null;
    let config = null;
    let enc = null;
    let dec = null;
    let next = 0; // the next piece to unpack, counted from the very first
    let from = 0; // pictures before this are only unpacked to get to the one wanted
    let queue = []; // unpacked and waiting: VideoFrames
    let on = null; // the time of the picture on screen
    let zero = null; // clock time of the camera's zero
    let lastKey = -Infinity;
    let shut = false;
    let making = null;
    let raf = 0;
    const fail = (e) => { if (!shut) { onerror(e); stop(); } };
    const due = () => (zero == null ? null : clock() - zero - delay); // camera time that belongs on screen now

    async function begin(w, h) {
      size = [w, h];
      const got = await VB.recorder.pick(w, h, { latencyMode: 'realtime', bitrate: Math.round(RATE * 1e6 * Math.max(0.5, (w * h) / 921600)) });
      if (!got) throw new Error('This browser cannot pack live video. Open Side Out in Chrome or Edge.');
      kind = got.kind;
      enc = new VideoEncoder({
        error: fail,
        output: (c, meta) => {
          if (meta && meta.decoderConfig) config = meta.decoderConfig;
          const data = new Uint8Array(c.byteLength);
          c.copyTo(data);
          held.push({ data, ts: c.timestamp, key: c.type === 'key', dur: c.duration || 0 });
          if (!dec) wake();
        },
      });
      enc.configure(got.config);
      canvas.width = w; canvas.height = h;
      onsize(w, h);
    }
    async function take(frame) {
      try {
        const t = frame.timestamp / 1e6;
        if (!size) making = making || begin(frame.displayWidth & ~1, frame.displayHeight & ~1);
        const at = clock() - t;
        if (zero == null || at < zero || at > zero + 1) zero = at; // the quickest one through says when the camera's clock started
        await making;
        if (shut || !enc || enc.state !== 'configured' || enc.encodeQueueSize > 8) return;
        const key = t - lastKey >= 1;
        if (key) lastKey = t;
        enc.encode(frame, { keyFrame: key });
        onframe(frame, t);
        trim();
      } catch (e) { fail(e); } finally { frame.close(); }
    }
    function trim() {
      const old = due() - KEEP;
      let k = 0;
      for (let i = 1; i < held.length && held[i].ts / 1e6 < old; i++) if (held[i].key) k = i;
      if (k && base + k <= next) { held = held.slice(k); base += k; }
    }

    /* ---------- unpacking ---------- */
    const clear = () => { queue.forEach((f) => f.close()); queue = []; };
    function wake() {
      dec = new VideoDecoder({ error: fail, output: (f) => { if (shut || f.timestamp < from - 1) f.close(); else queue.push(f); } });
      dec.configure({ ...config, optimizeForLatency: true });
      next = base;
    }
    // Start again from the key picture before t.
    function seek(t) {
      let k = -1;
      for (let i = 0; i < held.length; i++) { if (held[i].ts / 1e6 > t && k >= 0) break; if (held[i].key) k = i; }
      if (k < 0 || !dec) return;
      clear();
      dec.reset();
      dec.configure({ ...config, optimizeForLatency: true });
      next = base + k;
      from = Math.min(t, held[held.length - 1].ts / 1e6) * 1e6 - 40000;
    }
    function feed(t) {
      while (dec && next < base + held.length && dec.decodeQueueSize + queue.length < 10) {
        const c = held[next - base];
        if (c.ts / 1e6 > t + 0.6) break;
        dec.decode(new EncodedVideoChunk({ type: c.key ? 'key' : 'delta', timestamp: c.ts, duration: c.dur, data: c.data }));
        next++;
      }
    }
    function tick() {
      if (shut) return;
      raf = requestAnimationFrame(tick);
      const t = due();
      if (t == null || !held.length || !dec) return;
      const newest = held[held.length - 1].ts / 1e6;
      // Far behind: the tab was away, or the delay was made shorter.
      const waiting = queue.length ? queue[0].timestamp / 1e6 : next < base + held.length ? held[next - base].ts / 1e6 : newest;
      if (t - waiting > 1.2 && newest - waiting > 1.2) seek(t);
      feed(t);
      let f = null;
      while (queue.length && queue[0].timestamp / 1e6 <= t) { if (f) f.close(); f = queue.shift(); }
      if (!f) return;
      on = f.timestamp / 1e6;
      g.drawImage(f, 0, 0, canvas.width, canvas.height);
      f.close();
      ondraw(g, canvas.width, canvas.height, on);
    }

    /* ---------- pictures in ---------- */
    const track = stream.getVideoTracks()[0];
    let reader = null;
    if (window.MediaStreamTrackProcessor) {
      reader = new window.MediaStreamTrackProcessor({ track, maxBufferSize: 4 }).readable.getReader();
      (async () => { while (!shut) { const { done, value } = await reader.read(); if (done) break; await take(value); } })().catch(fail);
    } else {
      const look = (now, meta) => { if (shut) return; take(new VideoFrame(video, { timestamp: Math.round((meta.mediaTime || now / 1000) * 1e6) })); video.requestVideoFrameCallback(look); };
      video.requestVideoFrameCallback(look);
    }
    raf = requestAnimationFrame(tick);

    function stop() {
      if (shut) return;
      shut = true;
      cancelAnimationFrame(raf);
      if (reader) reader.cancel().catch(() => {});
      for (const c of [enc, dec]) if (c && c.state !== 'closed') c.close();
      clear();
      held = [];
    }
    return {
      stop,
      /* The packed pictures from a to b, to keep: from the key picture before a, or from where the last ones left off (after, in microseconds). */
      take(a, b, after = -Infinity) {
        let i = 0;
        held.forEach((c, k) => { if (c.key && c.ts / 1e6 <= a) i = k; });
        const j = held.findIndex((c) => c.ts > after);
        return j < 0 ? [] : held.slice(held[i].ts > after ? i : j).filter((c) => c.ts / 1e6 <= b);
      },
      pack: (pieces) => VB.recorder.pack(pieces, { kind, width: size[0], height: size[1], config }),
      get size() { return size; },
      get delay() { return delay; },
      /* A new delay. Going back is at once when the pictures are still there; otherwise the picture waits until they are old enough. */
      set delay(d) { delay = d; if (dec) seek(due()); },
      get shown() { return on; },
      /* Seconds until there is something to show, or 0. */
      get wait() { return zero == null || !held.length ? delay : Math.max(0, held[0].ts / 1e6 - due()); },
      get megabytes() { return held.reduce((n, c) => n + c.data.length, 0) / 1e6; },
      /* The film from a to b, in camera seconds, as an MP4 without packing it again. Gives { blob, start, secs }: it starts at the key picture before a. */
      async clip(a, b) {
        for (let i = 0; i < 100 && held.length && held[held.length - 1].ts / 1e6 < b && !shut; i++) await new Promise((ok) => setTimeout(ok, 50));
        let i = 0;
        held.forEach((c, k) => { if (c.key && c.ts / 1e6 <= a) i = k; });
        const some = held.slice(i).filter((c) => c.ts / 1e6 <= b);
        if (!some.length) return null;
        const pieces = some.map((c, k) => ({ data: c.data, type: c.key ? 'key' : 'delta', ts: c.ts, dur: some[k + 1] ? some[k + 1].ts - c.ts : c.dur || 33333 }));
        return { blob: VB.recorder.pack(pieces, { kind, width: size[0], height: size[1], config }), start: some[0].ts / 1e6, secs: (some[some.length - 1].ts - some[0].ts) / 1e6 };
      },
    };
  }

  VB.late = { can, open, KEEP };
})();
