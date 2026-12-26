/*
 * Highlight reels: clips in an order, each shown as film or in 3D, written out as one video.
 * A clip remembers where it is on film and which touch it is, so film and 3D cover the same seconds.
 * An item with `card` is a card with words instead of a clip. A film clip with `hold` starts on a still for that many seconds, with
 * `ring` { x, y, r } around a player: where a coach clicked, as shares of the picture.
 * Everything happens on this computer.
 */
(function () {
  const VB = window.VB;
  const { h, store } = VB;
  const CAMS = [['tv', 'Broadcast'], ['end', 'End line'], ['hit', 'Hitter'], ['blk', 'Block'], ['top', 'From above']];
  const TITLE = 2.5; // seconds
  const PROFILE = 5;
  const SLOW = 0.5;
  const RING = 0.13; // a circle's radius, as a share of the picture's height

  const all = () => store.kv.reels || [];
  const get = (id) => all().find((r) => r.id === id) || null;
  const write = (list) => store.setKV('reels', list);
  const save = (reel) => write(get(reel.id) ? all().map((r) => (r.id === reel.id ? reel : r)) : [...all(), reel]);
  const remove = (id) => write(all().filter((r) => r.id !== id));
  const valid = (r) => !!(r && typeof r.id === 'string' && typeof r.name === 'string' && Array.isArray(r.items) && r.items.every((x) => x && (x.card ? typeof x.card.title === 'string' && Number.isFinite(x.secs) : typeof x.matchId === 'string' && [x.t, x.start, x.end].every(Number.isFinite))));

  const rate = (x) => (x.slow ? SLOW : 1);
  const holdOf = (x) => (x.as === 'film' && x.ring && x.hold) || 0; // no circle yet, no still
  const wantsRing = (x) => !x.card && x.as === 'film' && !!x.hold;
  /* Drawings made on this stretch of film. They stop the reel for a moment, as they stop the film, unless `ink` says not to. */
  function notes(x) {
    const m = !x.card && store.data.matches.get(x.matchId);
    if (!m) return [];
    const inside = (n) => n.t >= x.start && n.t < x.end;
    if (x.as === 'film') return (m.ink || []).filter((n) => n.v === x.videoId).filter(inside).sort((a, b) => a.t - b.t);
    // Drawings made in 3D hang on a touch, so their time comes from the same clock the 3D uses.
    const pack = x.rally && store.ralliesOf(m.id);
    const r = pack && pack.rallies[x.rally[0]];
    if (!r || !(r.ink || []).length) return [];
    const { ev } = VB.flight.rally(VB.replay.pack(m, true).rallies[x.rally[0]]);
    const when = (i) => (ev.find((e) => e.i === i) || [...ev].reverse().find((e) => e.i <= i) || ev[0]).t;
    return r.ink.map((n) => ({ id: n.id, marks: n.marks, t: x.t + when(n.i) + n.dt - when(x.rally[1]) })).filter(inside).sort((a, b) => a.t - b.t);
  }
  const inkOf = (x) => (x.ink === false ? [] : notes(x));
  const secs = (x) => (x.card ? x.secs : holdOf(x) + inkOf(x).length * VB.ink.HOLD + Math.max(0, x.end - x.start) / rate(x));
  /* A clip as a row of parts, each from d0 to d1 in the reel: a still, or film from t0. */
  function parts(x) {
    const out = [];
    let d = 0;
    const add = (secs, o) => { if (secs > 0.001) out.push({ d0: d, d1: (d += secs), ...o }); };
    add(holdOf(x), { ring: true, t0: x.start });
    let from = x.start;
    for (const n of inkOf(x)) { add((n.t - from) / rate(x), { roll: true, t0: from }); add(VB.ink.HOLD, { note: n, t0: n.t }); from = n.t; }
    add((x.end - from) / rate(x), { roll: true, t0: from });
    return out;
  }
  const partAt = (x, d) => { const list = parts(x); return list.find((p) => d < p.d1 - 1e-6) || list[list.length - 1]; };
  // Puts a drawing on a canvas. at: where the film sits in it. t: film time, for where the floor is.
  function draw(g, x, marks, at, t, strength) {
    const m = store.data.matches.get(x.matchId);
    VB.ink.paint(g, marks, at, marks.some(VB.ink.lies) ? VB.lens.sheet(m, m.videos.find((v) => v.id === x.videoId), t, at.w / at.h) : null, strength);
  }
  // What still lies on the floor a moment after a drawing.
  function stays(x, t) {
    const n = inkOf(x).filter((d) => d.t < t && t - d.t < VB.ink.STAY).pop();
    const marks = n ? n.marks.filter(VB.ink.lies) : [];
    return marks.length ? { marks, strength: Math.min(1, (VB.ink.STAY - (t - n.t)) / 0.6) } : null;
  }
  const opening = (reel) => (!reel.title ? 0 : profile(reel) ? PROFILE : TITLE);
  const length = (reel) => opening(reel) + reel.items.reduce((n, x) => n + secs(x), 0);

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

  /* ---- players ---- */
  // What a recruiting video says about the player. It lives with the roster, so it is typed once.
  const BIO = [['height', 'Height', '6′1″'], ['approach', 'Approach touch', '10′2″'], ['block', 'Block touch', '9′8″'], ['year', 'Graduates', '2028'], ['club', 'Team', ''], ['contact', 'Contact', '']];
  function profile(reel) {
    if (reel.kind !== 'recruit' || !reel.who) return null;
    const team = store.data.teams.get(reel.who.teamId);
    const p = team && team.roster.find((x) => x.num === reel.who.num);
    const bio = (p && p.bio) || {};
    const pos = p && VB.byId(VB.POSITIONS, p.pos);
    return { name: bio.name || (p && p.name) || `#${reel.who.num}`, num: reel.who.num, pos: bio.position || (pos ? VB.reels.ROLE[pos.id] : ''), team: bio.club || (team ? team.name : ''), colors: VB.tone.team(team && team.colors), lines: BIO.slice(0, 4).filter(([k]) => bio[k]).map(([k, label]) => [label, bio[k]]), contact: bio.contact || '' };
  }
  const card = (title, sub, s = 2) => ({ id: store.uid(), card: { title, sub: sub || '' }, secs: s });
  /*
   * A reel for one player from `VB.spotlight.pick`: best plays, mistakes, one thing to work on, with a card before each part.
   * Resolves to null when there is nothing to show.
   */
  async function forPlayer({ team, num, picks, line, wsId, film }) {
    const items = [];
    // It is all one player, so the caption says what they did.
    const said = (r) => { const x = itemOf(r); const [how, ...rest] = x.sub.split(', '); const more = rest.join(', '); return { ...x, text: how, sub: more[0].toUpperCase() + more.slice(1) }; };
    const part = (title, sub, rows) => { if (rows.length) items.push(card(title, sub), ...rows.map(said)); };
    part('Best plays', '', picks.best);
    part('Errors', '', picks.errors);
    if (picks.work) part(`Work on: ${picks.work.label.toLowerCase()}`, picks.work.say, picks.work.rows);
    if (!items.length) return null;
    const p = team.roster.find((x) => x.num === num);
    const reel = { id: store.uid(), wsId, kind: 'player', who: { teamId: team.id, num }, film, name: `#${num}${p && p.name ? ' ' + p.name : ''}`, line, title: true, items };
    await save(reel);
    return reel.id;
  }
  /* A recruiting video: the opening card, then the best plays, each from a still with room for a circle. */
  async function recruit({ team, num, rows, wsId }) {
    const items = rows.map((r) => {
      const x = itemOf(r);
      const how = r.touch ? { S: 'Ace', B: 'Block', D: 'Dig', R: 'Pass' }[r.kind] : 'Kill';
      const them = store.data.teams.get(r.m.teamA === team.id ? r.m.teamB : r.m.teamA);
      return { ...x, as: 'film', ink: false, hold: 1.5, ring: null, text: how, sub: them ? `Against ${them.name}` : '' };
    });
    const p = team.roster.find((x) => x.num === num);
    const reel = { id: store.uid(), wsId, kind: 'recruit', who: { teamId: team.id, num }, name: `${p && p.name ? p.name : '#' + num}, recruiting`, title: true, items };
    await save(reel);
    return reel.id;
  }
  const uncircled = (reel) => reel.items.filter((x) => wantsRing(x) && !x.ring);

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
        view = { match, frame, start: VB.replay.at(match, item.rally[0]) };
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
      if (x.card || x.as !== 'film' || need.has(x.videoId)) continue;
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
  // Where a film of vw by vh sits in a picture of w by hh.
  function place(vw, vh, w, hh) { const s = Math.min(w / vw, hh / vh); return { x: (w - vw * s) / 2, y: (hh - vh * s) / 2, w: vw * s, h: vh * s }; }
  /* The circle on a still: everything else goes a little darker. at: where the film sits in the picture. */
  function spotlight(g, w, hh, ring, at) {
    const [x, y, r] = [at.x + ring.x * at.w, at.y + ring.y * at.h, (ring.r || RING) * at.h];
    g.save();
    g.beginPath(); g.rect(0, 0, w, hh); g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(10,9,8,.45)'; g.fill('evenodd');
    g.beginPath(); g.arc(x, y, r, 0, 7);
    g.lineWidth = 11 * (hh / 1080); g.strokeStyle = 'rgba(14,13,12,.7)'; g.stroke();
    g.lineWidth = 6 * (hh / 1080); g.strokeStyle = '#ff6a33'; g.stroke();
    g.restore();
  }
  function profileCard(g, w, hh, p) {
    const k = hh / 1080;
    const { band, ink, stripe } = p.colors;
    g.save();
    g.fillStyle = '#131211'; g.fillRect(0, 0, w, hh);
    g.fillStyle = band; g.fillRect(0, 0, w * 0.32, hh);
    g.fillStyle = stripe; g.fillRect(w * 0.32, 0, 10 * k, hh);
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = ink;
    g.font = HEAD(430 * k);
    g.fillText(p.num, w * 0.16, hh * 0.49);
    g.textAlign = 'left';
    const x = w * 0.32 + 90 * k;
    const wide = w - x - 80 * k;
    let y = p.lines.length ? hh * 0.22 : hh * 0.4;
    g.fillStyle = '#fff';
    fit(g, p.name, HEAD, 132 * k, wide);
    g.fillText(p.name, x, y);
    y += 104 * k;
    g.fillStyle = '#d8d3ca';
    const under = [p.pos, p.team].filter(Boolean).join(', ');
    fit(g, under, BODY, 42 * k, wide);
    g.fillText(under, x, y);
    y += 106 * k;
    p.lines.forEach(([label, value], i) => {
      const left = x + (i % 2) * (wide / 2);
      const top = y + Math.floor(i / 2) * 158 * k;
      g.fillStyle = '#a69f98'; fit(g, label, BODY, 32 * k, wide / 2 - 30 * k); g.fillText(label, left, top);
      g.fillStyle = '#fff'; fit(g, value, HEAD, 82 * k, wide / 2 - 30 * k); g.fillText(value, left, top + 66 * k);
    });
    if (p.contact) { g.fillStyle = '#fff'; fit(g, p.contact, BODY, 38 * k, wide); g.fillText(p.contact, x, hh * 0.9); }
    g.restore();
  }
  // A card between clips, or the one a reel opens with.
  const wordCard = (g, w, hh, x) => titleCard(g, w, hh, { name: x.card.title, line: x.card.sub });
  const opener = (g, w, hh, reel) => { const p = profile(reel); if (p) profileCard(g, w, hh, p); else titleCard(g, w, hh, reel); };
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
    const items = reel.items.filter((x) => (x.card || store.data.matches.has(x.matchId)) && secs(x) > 0);
    for (const [w, hh] of VB.reels.SIZES) { [canvas.width, canvas.height] = [w, hh]; if (await VB.recorder.can(w, hh)) break; }
    const [w, hh] = [canvas.width, canvas.height];
    const g = canvas.getContext('2d', { alpha: false });
    await Promise.all([document.fonts.load(HEAD(40), 'A'), document.fonts.load(BODY(20), 'A')]);
    const total = opening(reel) + items.reduce((n, x) => n + secs(x), 0);
    const rec = await VB.recorder.open(canvas);
    let at = 0;
    const say = (t, x) => { if (on(Math.min(1, t / total), x) === false) throw stopped; };
    const stopped = new Error('stopped');
    const still = async (s) => { for (let i = 0; i < s * rec.FPS; i++) { rec.add(at + i / rec.FPS); await rec.room(); } at += s; };
    try {
      if (reel.title) { opener(g, w, hh, reel); await still(opening(reel)); }
      for (const x of items) {
        say(at, x);
        if (x.card) { wordCard(g, w, hh, x); await still(x.secs); continue; }
        if (holdOf(x)) {
          await toStart(x);
          picture();
          spotlight(g, w, hh, x.ring, place(src.video.videoWidth, src.video.videoHeight, w, hh));
          caption(g, w, hh, x);
          await still(holdOf(x));
        }
        if (x.as === '3d' && x.rally) at += await from3d(x);
        else await fromFilm(x);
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

    async function toStart(x) {
      if (!(await src.film(x))) throw new Error('The film for one of the clips is not open.');
      src.show('film');
      src.video.pause();
      src.video.playbackRate = rate(x);
      await src.seek(x.start);
    }
    function picture() {
      const v = src.video;
      const p = place(v.videoWidth, v.videoHeight, w, hh);
      g.fillStyle = '#000';
      g.fillRect(0, 0, w, hh);
      g.drawImage(v, p.x, p.y, p.w, p.h);
    }
    async function fromFilm(x) {
      const v = src.video;
      await toStart(x);
      const spot = place(v.videoWidth, v.videoHeight, w, hh);
      const paint = (t) => { picture(); const s = stays(x, t); if (s) draw(g, x, s.marks, spot, t, s.strength); caption(g, w, hh, x); };
      let from = x.start;
      for (const n of [...inkOf(x), null]) {
        const to = n ? n.t : x.end;
        if (to - from > 0.03) at += await roll(x, v, from, to, paint);
        if (!n) return;
        await src.seek(n.t);
        picture();
        draw(g, x, n.marks, spot, n.t);
        caption(g, w, hh, x);
        await still(VB.ink.HOLD);
        from = n.t;
      }
    }
    // Film from one moment to another. Gives how long that is in the reel.
    async function roll(x, v, from, to, paint) {
      paint(from);
      rec.add(at);
      const long = (to - from) / rate(x);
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
          const t = (meta.mediaTime - from) / rate(x);
          if (t >= long) return done();
          try {
            if (t > 0) { paint(meta.mediaTime); rec.add(at + t); }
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
        src.tell({ grab: { id, index: VB.replay.at(store.data.matches.get(x.matchId), x.rally[0]), hi: x.rally[1], from: x.start - x.t, to: x.end - x.t, rate: rate(x), cam: x.cam, ink: x.ink === false ? 0 : VB.ink.HOLD, w, h: hh } });
      });
    }
  }

  // The first one this browser can write. Tests put a small one here.
  const SIZES = [[1920, 1080], [1280, 720]];
  VB.reels = { SIZES, CAMS, BIO, RING, all, get, save, remove, valid, itemOf, add, card, forPlayer, recruit, uncircled, wantsRing, profile, rate, secs, holdOf, notes, inkOf, draw, stays, parts, partAt, opening, length, sources, missing, caption, spotlight, place, opener, wordCard, make };
})();
