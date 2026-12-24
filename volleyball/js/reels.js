/*
 * Highlight reels: clips in an order, each shown as film or in 3D, written out as one video.
 * A clip remembers where it is on film and which touch it is, so film and 3D cover the same seconds.
 * Everything happens on this computer.
 */
(function () {
  const VB = window.VB;
  const { h, store } = VB;
  const CAMS = [['tv', 'Broadcast'], ['end', 'End line'], ['hit', 'Hitter'], ['blk', 'Block'], ['top', 'From above']];
  const TITLE = 2.5; // seconds
  const SLOW = 0.5;

  const all = () => store.kv.reels || [];
  const get = (id) => all().find((r) => r.id === id) || null;
  const write = (list) => store.setKV('reels', list);
  const save = (reel) => write(get(reel.id) ? all().map((r) => (r.id === reel.id ? reel : r)) : [...all(), reel]);
  const remove = (id) => write(all().filter((r) => r.id !== id));
  const valid = (r) => !!(r && typeof r.id === 'string' && typeof r.name === 'string' && Array.isArray(r.items) && r.items.every((x) => x && typeof x.matchId === 'string' && [x.t, x.start, x.end].every(Number.isFinite)));

  const rate = (x) => (x.slow ? SLOW : 1);
  const secs = (x) => Math.max(0, x.end - x.start) / rate(x);
  const length = (reel) => (reel.title ? TITLE : 0) + reel.items.reduce((n, x) => n + secs(x), 0);

  function itemOf(r) {
    const c = VB.clipOf(r);
    const team = store.data.teams.get(r.teamId);
    const num = r.point ? r.num : r.a.num || r.num;
    // A point names whoever ended it, who may play for the other side.
    const p = num && !r.point && team && team.roster.find((x) => x.num === num);
    const said = VB.court.describe(r).split(' · ');
    const how = r.point ? r.how : said[said.length - 1];
    return {
      id: store.uid(), matchId: r.m.id, videoId: r.a.videoId, t: r.span ? r.span[0] : r.a.t, start: c.start, end: c.end, rally: r.a.rally || null,
      as: c.video.pending && VB.replay.ready(r) ? '3d' : 'film', cam: 'tv', slow: false, // no film linked yet: show it in 3D
      text: r.point ? how : `#${num || '?'}${p && p.name ? ' ' + p.name : ''}`,
      sub: `${r.point ? '' : how[0].toUpperCase() + how.slice(1) + ', '}set ${r.set}, ${r.own}–${r.opp}`.replace(/^s/, 'S'),
    };
  }
  async function add(rows, id, wsId) {
    const reel = get(id) || { id: store.uid(), wsId, name: 'Highlights', title: true, items: [] };
    await save({ ...reel, items: [...reel.items, ...rows.map(itemOf)] });
    return reel.id;
  }

  /*
   * Where the pictures come from: one film player and one 3D viewer, whichever match is needed. The preview and
   * the video writer use the same pair.
   */
  function sources() {
    const video = h('video', { playsinline: true, preload: 'auto' });
    video.muted = true;
    const box = h('div', { class: 'reel-src' }, video);
    let loaded = null;
    let view = null; // { match, frame, ready }
    const listeners = new Set();
    const hear = (e) => {
      if (!view || e.source !== view.frame.contentWindow || !e.data || e.data.type !== 'side-out-3d') return;
      if (e.data.do === 'ready') tell({ match: { ...VB.replay.pack(view.match), sync: true, bare: true, start: view.start } });
      if (e.data.do === 'synced') view.up();
      for (const f of [...listeners]) f(e.data);
    };
    const tell = (o) => view && view.frame.contentWindow.postMessage({ type: 'side-out-3d', ...o }, '*');
    window.addEventListener('message', hear);
    function show(which) { video.style.visibility = which === 'film' ? '' : 'hidden'; if (view) view.frame.style.visibility = which === '3d' ? '' : 'hidden'; }
    // Resolves false when the file has to be picked first.
    async function film(item) {
      const match = store.data.matches.get(item.matchId);
      const v = match && match.videos.find((x) => x.id === item.videoId);
      const src = v ? await VB.media.source(v) : {};
      if (!src.url) return false;
      if (loaded !== src.url) {
        loaded = src.url;
        await new Promise((ok, no) => { video.onloadeddata = ok; video.onerror = () => { loaded = null; no(new Error(`${v.name} could not be played.`)); }; video.src = src.url; });
        video.onerror = null;
      }
      return true;
    }
    function three(item) {
      const match = store.data.matches.get(item.matchId);
      if (!view || view.match !== match) {
        if (view) view.frame.remove();
        const frame = h('iframe', { src: 'rally3d.html', title: 'The clip in 3D', tabindex: '-1' });
        view = { match, frame, start: item.rally[0] };
        view.ready = new Promise((ok) => { view.up = ok; });
        box.append(frame);
      }
      return view.ready;
    }
    const seek = (t) => new Promise((ok) => {
      const to = Math.max(0, Math.min(t, (video.duration || t + 1) - 0.01));
      if (Math.abs(video.currentTime - to) < 0.001 && video.readyState > 1 && !video.seeking) return ok();
      video.addEventListener('seeked', ok, { once: true });
      video.currentTime = to;
    });
    return { box, video, film, three, tell, show, seek, on: (f) => { listeners.add(f); return () => listeners.delete(f); }, close() { window.removeEventListener('message', hear); video.pause(); video.removeAttribute('src'); video.load(); if (view) view.frame.remove(); view = null; } };
  }

  /* The films a reel needs that have to be shown to the app before they can be written into a video. */
  async function missing(reel) {
    const need = new Map();
    for (const x of reel.items) {
      if (x.as !== 'film' || need.has(x.videoId)) continue;
      const match = store.data.matches.get(x.matchId);
      const video = match && match.videos.find((v) => v.id === x.videoId);
      if (!video) continue;
      // The sample film opens by its path, and a page opened from disk may show such a film but not copy its picture.
      if (!(await VB.media.source(video)).url || (video.src && !VB.media.picked(video))) need.set(x.videoId, { match, video });
    }
    return [...need.values()];
  }

  /* ---- drawing on the video ---- */
  const HEAD = (px) => `800 ${px}px "Fira Sans Extra Condensed","Arial Narrow",sans-serif`;
  const BODY = (px, w = 600) => `${w} ${px}px Inter,system-ui,-apple-system,"Segoe UI",sans-serif`;
  const fit = (g, text, font, px, wide) => { let p = px; do g.font = font(p--); while (g.measureText(text).width > wide && p > px * 0.45); };
  function caption(g, w, hh, x) {
    if (!x.text && !x.sub) return;
    const k = hh / 1080;
    const pad = 44 * k;
    g.save();
    g.textBaseline = 'alphabetic';
    fit(g, x.text || '', HEAD, 54 * k, w * 0.6);
    const head = g.font;
    const a = g.measureText(x.text || '').width;
    fit(g, x.sub || '', BODY, 32 * k, w * 0.6);
    const body = g.font;
    const b = g.measureText(x.sub || '').width;
    const high = (x.text ? 62 : 14) * k + (x.sub ? 47 * k : 0) + 18 * k;
    const y = hh - pad - high;
    g.fillStyle = 'rgba(14,13,12,.84)';
    g.beginPath(); g.roundRect(pad, y, Math.max(a, b) + 58 * k, high, 9 * k); g.fill();
    g.fillStyle = '#ff6a33';
    g.fillRect(pad, y + 9 * k, 8 * k, high - 18 * k);
    g.fillStyle = '#fff';
    g.font = head;
    if (x.text) g.fillText(x.text, pad + 30 * k, y + 58 * k);
    g.fillStyle = '#d8d3ca';
    g.font = body;
    if (x.sub) g.fillText(x.sub, pad + 30 * k, y + high - 22 * k);
    g.restore();
  }
  function titleCard(g, w, hh, reel) {
    const k = hh / 1080;
    const [name, line] = [reel.name, reel.line || ''];
    g.save();
    g.fillStyle = '#131211';
    g.fillRect(0, 0, w, hh);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    fit(g, name, HEAD, 150 * k, w * 0.86);
    g.fillText(name, w / 2, hh * 0.47);
    g.fillStyle = '#ff6a33';
    g.fillRect(w / 2 - 60 * k, hh * 0.57, 120 * k, 9 * k);
    g.fillStyle = '#d8d3ca';
    fit(g, line, BODY, 38 * k, w * 0.86);
    g.fillText(line, w / 2, hh * 0.645);
    g.restore();
  }

  /*
   * Writes the reel. Film plays through once at its own speed while its frames are copied. 3D is drawn frame by
   * frame, so it is smooth however slow the computer. on(share done, item) returns false to stop.
   */
  async function make(reel, { canvas, src, on }) {
    const items = reel.items.filter((x) => store.data.matches.has(x.matchId) && secs(x) > 0);
    for (const [w, hh] of VB.reels.SIZES) { [canvas.width, canvas.height] = [w, hh]; if (await VB.recorder.can(w, hh)) break; }
    const [w, hh] = [canvas.width, canvas.height];
    const g = canvas.getContext('2d', { alpha: false });
    await Promise.all([document.fonts.load(HEAD(40), 'A'), document.fonts.load(BODY(20), 'A')]);
    const total = (reel.title ? TITLE : 0) + items.reduce((n, x) => n + secs(x), 0);
    const rec = await VB.recorder.open(canvas);
    let at = 0;
    const say = (t, x) => { if (on(Math.min(1, t / total), x) === false) throw stopped; };
    const stopped = new Error('stopped');
    try {
      if (reel.title) {
        titleCard(g, w, hh, reel);
        for (let i = 0; i < TITLE * rec.FPS; i++) { rec.add(i / rec.FPS); await rec.room(); }
        at = TITLE;
      }
      for (const x of items) {
        say(at, x);
        at += x.as === '3d' && x.rally ? await from3d(x) : await fromFilm(x);
      }
      return await rec.done();
    } catch (e) {
      if (e === stopped) return null;
      throw e;
    } finally {
      rec.close();
      src.video.pause();
      src.video.playbackRate = 1;
    }

    async function fromFilm(x) {
      const v = src.video;
      if (!(await src.film(x))) throw new Error('The film for one of the clips is not open.');
      src.show('film');
      v.pause();
      v.playbackRate = rate(x);
      await src.seek(x.start);
      const paint = () => {
        const s = Math.min(w / v.videoWidth, hh / v.videoHeight);
        const [dw, dh] = [v.videoWidth * s, v.videoHeight * s];
        g.fillStyle = '#000';
        g.fillRect(0, 0, w, hh);
        g.drawImage(v, (w - dw) / 2, (hh - dh) / 2, dw, dh);
        caption(g, w, hh, x);
      };
      paint();
      rec.add(at);
      const long = secs(x);
      await new Promise((ok, no) => {
        let over = false;
        let id = 0;
        let quiet = 0;
        const end = (f, e) => { if (over) return; over = true; clearInterval(watch); v.cancelVideoFrameCallback(id); v.removeEventListener('ended', done); document.removeEventListener('visibilitychange', seen); v.pause(); f(e); };
        const done = () => end(ok);
        // A tab nobody looks at gets no film frames: wait for them to come back.
        const seen = () => (document.hidden ? v.pause() : v.play().catch((e) => end(no, e)));
        const watch = setInterval(() => { if (!document.hidden && !v.paused && (quiet += 1) > 12) end(no, new Error('The film stopped playing.')); }, 1000);
        const step = async (now, meta) => {
          quiet = 0;
          const t = (meta.mediaTime - x.start) / rate(x);
          if (t >= long) return done();
          try {
            if (t > 0) { paint(); rec.add(at + t); }
            say(at + t, x);
            if (rec.full) { v.pause(); await rec.room(); if (!over && !document.hidden) await v.play(); }
          } catch (e) { return end(no, e); }
          if (!over) id = v.requestVideoFrameCallback(step);
        };
        id = v.requestVideoFrameCallback(step);
        v.addEventListener('ended', done);
        document.addEventListener('visibilitychange', seen);
        if (!document.hidden) v.play().catch((e) => end(no, e));
      });
      return long;
    }

    async function from3d(x) {
      await src.three(x);
      src.show('3d');
      const id = store.uid();
      return new Promise((ok, no) => {
        const off = src.on(async (m) => {
          if (m.id !== id) return;
          if (m.do === 'grabbed') { off(); return m.error ? no(new Error(m.error)) : ok(m.n / rec.FPS); }
          if (m.do !== 'frame') return;
          try {
            g.drawImage(m.pic, 0, 0, w, hh);
            m.pic.close();
            caption(g, w, hh, x);
            rec.add(at + m.i / rec.FPS);
            await rec.room();
            say(at + m.i / rec.FPS, x);
            src.tell({ took: true });
          } catch (e) { off(); src.tell({ took: false }); no(e); }
        });
        src.tell({ grab: { id, index: x.rally[0], hi: x.rally[1], from: x.start - x.t, to: x.end - x.t, rate: rate(x), cam: x.cam, w, h: hh } });
      });
    }
  }

  // The first one this browser can write. Tests put a small one here.
  const SIZES = [[1920, 1080], [1280, 720]];
  VB.reels = { SIZES, CAMS, TITLE, all, get, save, remove, valid, itemOf, add, rate, secs, length, sources, missing, caption, titleCard, make };
})();
