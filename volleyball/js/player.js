/* Video player used by the film room and by the clip viewer. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const SPEEDS = [0.25, 0.5, 1, 2];
  const FRAME = 1 / 30;

  /*
   * opts: onprev, onnext (buttons), modes [{value,label}], scope 'file' | 'clip'
   * (what the scrubber spans), bare (no stops at drawings), ontime(t), instead() (a second button for when there is no film),
   * three() (menu items for the 3D button, next to flying in from the film).
   */
  VB.players = new Set(); // those on screen, for the controller
  function Player(opts) {
    let clip = null; // { match, video, start, end, mark }
    let loaded = null; // video id in the element
    let mode = opts.modes[0].value;
    let ended = false;
    let token = 0;

    const video = h('video', { playsinline: true, preload: 'auto' });
    const cover = h('div', { class: 'cover', hidden: true });
    const stage = h('div', { class: 'stage' }, video, cover);
    const screens = h('div', { class: 'screens' }, stage);
    // Drawings go over the picture itself, not the black bars beside it.
    const box = () => {
      const [W, H, w, k] = [stage.clientWidth, stage.clientHeight, video.videoWidth || 16, video.videoHeight || 9];
      const f = Math.min(W / w, H / k);
      return { x: (W - w * f) / 2, y: (H - k * f) / 2, w: w * f, h: k * f };
    };
    const watchers = new Set(); // told each time the picture or the clock changes
    const ink = VB.ink.layer(stage, box, {
      floor: () => (current ? VB.lens.sheet(current.match, current.video, video.currentTime, (video.videoWidth || 16) / (video.videoHeight || 9)) : null),
      nofloor: () => { ink.finish(true); api.floor.setup(); ui.toast('To draw on the floor, the app has to know where it is. Click the points of the court it asks for, then draw.'); },
      above: () => ui.toast('That is above the floor. Start where the floor is.'),
    });
    const playBtn = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause (Space)' }, ui.icon('play'));
    const range = h('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, class: 'scrub', 'aria-label': 'Position in video' });
    const ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' });
    const time = h('span', { class: 'time' }, '0:00');
    const speedBox = h('div', { class: 'segmented dark speeds', role: 'group', 'aria-label': 'Speed' });
    const modeSel = ui.select(opts.modes, mode, (v) => { mode = v; ended = false; modeSel.blur(); }, { class: 'dark', 'aria-label': 'When a clip ends' });
    const btn = (icon, label, fn) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: (e) => { fn(); if (e.detail) e.currentTarget.blur(); } }, ui.icon(icon));
    // Every way into 3D is behind this one button. Without film there is only one, and the button opens it.
    const ways = () => [...(opts.three ? opts.three() : []), loaded ? { label: 'Fly from the film into 3D', run: () => VB.replay.fly(api) } : null].filter(Boolean);
    const threeBtn = h('button', { type: 'button', class: 'btn dark three', 'aria-label': 'See it in 3D', title: 'See it in 3D', onclick: (e) => {
      const list = ways();
      if (e.detail) e.currentTarget.blur();
      if (!list.length) return ui.toast('Open the film first.');
      if (list.length === 1) list[0].run(); else ui.menu(e.currentTarget, list);
    } }, ui.icon('cube', 16), '3D');
    const bar = h('div', { class: 'playbar' },
      btn('prev', 'Previous clip', () => opts.onprev()),
      btn('back1', 'Back one frame (,)', () => step(-1)),
      playBtn,
      btn('fwd1', 'Forward one frame (.)', () => step(1)),
      btn('next', 'Next clip', () => opts.onnext()),
      h('div', { class: 'scrubwrap' }, ticks, range), time, speedBox, modeSel,
      h('span', { class: 'angle-slot' }), h('span', { class: 'floor-slot' }), h('span', { class: 'radio-slot' }),
      btn('pen', 'Draw on the film', () => drawHere()),
      opts.bare ? null : threeBtn,
      btn('full', 'Full screen', () => (document.fullscreenElement ? document.exitFullscreen() : (opts.fullEl || (screens.children.length > 1 ? el : stage)).requestFullscreen())));

    playBtn.addEventListener('click', (e) => { toggle(); if (e.detail) playBtn.blur(); });
    stage.addEventListener('click', (e) => { if (e.target === video) toggle(); });

    const span = () => (opts.scope === 'clip' && clip ? [clip.start, clip.end] : [0, video.duration || 0]);
    range.addEventListener('input', () => { const [a, b] = span(); ended = false; seek(a + (b - a) * (range.value / 1000)); });
    range.addEventListener('change', () => range.blur());

    function paintSpeeds() {
      speedBox.replaceChildren(...SPEEDS.map((r) => h('button', { type: 'button', class: video.playbackRate === r ? 'on' : '', 'aria-pressed': String(video.playbackRate === r), onclick: (e) => { speed(r); if (e.detail) document.activeElement.blur(); } }, r + 'x')));
    }
    function speed(r) { video.defaultPlaybackRate = r; video.playbackRate = r; paintSpeeds(); }
    function nudgeSpeed(d) { speed(SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, SPEEDS.indexOf(video.playbackRate) + d))]); }

    /* Drawings: match.ink holds { id, v: video, t, marks }. Playback stops on each one for a few seconds. */
    let held = null; // the drawing on screen
    let wait = 0;
    let was = 0; // time at the last look, to notice passing a drawing
    let after = null; // a drawing just played past: what lies on the floor stays there a moment longer
    const drawings = () => (current && !opts.bare && !(api.angle && api.angle.view === 'second') ? (current.match.ink || []).filter((n) => n.v === current.video.id) : []);
    const nearest = (t) => drawings().find((n) => Math.abs(n.t - t) < FRAME * 1.6) || null;
    function hold(n, go) {
      clearTimeout(wait);
      after = null;
      if (n !== held) ink.show(n ? n.marks : []);
      held = n;
      if (n && go) wait = setTimeout(() => { if (held === n) { hold(null); stay(n); play(); } }, VB.ink.HOLD * 1000);
      else wait = 0;
    }
    function stay(n) {
      const marks = n.marks.filter(VB.ink.lies);
      if (!marks.length) return;
      after = { t: n.t, marks };
      ink.show(marks);
    }
    function fade(t) {
      const u = t - after.t;
      if (u < -0.05 || u > VB.ink.STAY) { after = null; ink.show([]); } else ink.show(after.marks, Math.min(1, (VB.ink.STAY - u) / 0.6));
    }
    async function drawHere() {
      if (ink.busy) return ink.finish(true);
      if (!loaded || !cover.hidden) return ui.toast('Open the film first, then draw on it.');
      if (api.angle) api.angle.home(); // drawings belong to the first film
      video.pause();
      const { match, video: v } = current;
      const old = held || nearest(video.currentTime);
      const t = old ? old.t : video.currentTime;
      hold(null);
      if (old) seek(t);
      const marks = await ink.edit(old ? old.marks : []);
      if (marks) {
        const rest = (match.ink || []).filter((n) => n !== old);
        match.ink = marks.length ? [...rest, { id: old ? old.id : VB.store.uid(), v: v.id, t: Math.round(t * 1000) / 1000, marks }].sort((a, b) => a.t - b.t) : rest;
        VB.store.put('matches', match);
        paintTicks();
        if (opts.onink) opts.onink();
      }
      if (video.paused && Math.abs(video.currentTime - t) < FRAME) hold(nearest(t));
    }

    const play = () => video.play().catch(() => {});
    function toggle() {
      if (ink.busy) ink.finish(true);
      if (held) { const n = held; was = n.t + 0.001; hold(null); stay(n); }
      if (!video.paused) return video.pause();
      if (clip && ended) { ended = false; seek(clip.start); }
      play();
    }
    function seek(t) {
      if (ink.busy && Math.abs(t - video.currentTime) > FRAME / 2) ink.finish(true);
      video.currentTime = Math.max(0, Math.min(t, (video.duration || t + 1) - 0.01));
      was = video.currentTime;
      hold(video.paused && !ink.busy ? nearest(was) : null);
      paint();
    }
    function skip(d) { ended = false; seek(video.currentTime + d); }
    function step(n) { video.pause(); ended = false; seek(video.currentTime + n * FRAME); }

    function paint() {
      const [a, b] = span();
      const t = video.currentTime;
      if (document.activeElement !== range || !range.matches(':active')) range.value = b > a ? ((t - a) / (b - a)) * 1000 : 0;
      range.style.setProperty('--p', Math.max(0, Math.min(100, b > a ? ((t - a) / (b - a)) * 100 : 0)) + '%');
      time.textContent = opts.scope === 'clip' && clip
        ? `${Math.max(0, t - a).toFixed(1)} / ${(b - a).toFixed(1)} s` : `${ui.clock(t)} / ${ui.clock(b)}`;
      if (opts.ontime) opts.ontime(t);
      if (api.onpaint) api.onpaint();
      watchers.forEach((fn) => fn());
    }
    let marked = [];
    function paintTicks(marks = marked) {
      marked = marks;
      marks = [...marks, ...drawings().map((n) => ({ t: n.t, cls: 'ink' }))];
      const [a, b] = span();
      ticks.replaceChildren(...(b > a ? marks.filter((m) => m.t >= a && m.t <= b) : []).map((m) => h('i', { class: m.cls || '', style: { left: ((m.t - a) / (b - a)) * 100 + '%' } })));
    }

    function endOfClip() {
      if (mode === 'loop') { seek(clip.start); play(); }
      else if (mode === 'next') { ended = true; if (!opts.onnext(true)) video.pause(); }
      else if (mode === 'stop') { ended = true; video.pause(); }
      else clip = opts.scope === 'clip' ? clip : null; // 'on': keep rolling
    }
    let raf = 0;
    function tick() {
      if (!stage.isConnected) { raf = 0; return; }
      if (!video.paused && !video.seeking) {
        const now = video.currentTime;
        const n = now > was && now - was < 1 && drawings().find((x) => x.t > was && x.t <= now);
        was = now;
        if (n) { video.pause(); video.currentTime = n.t; was = n.t; hold(n, true); } else if (after) fade(now);
      }
      if (clip && !ended && !video.paused && !video.seeking && video.currentTime >= clip.end) endOfClip();
      paint();
      raf = requestAnimationFrame(tick);
    }
    video.addEventListener('play', () => { playBtn.replaceChildren(ui.icon('pause')); if (!raf) raf = requestAnimationFrame(tick); });
    video.addEventListener('pause', () => { playBtn.replaceChildren(ui.icon('play')); cancelAnimationFrame(raf); raf = 0; paint(); });
    video.addEventListener('ended', () => { if (clip && !ended) endOfClip(); });
    video.addEventListener('seeked', paint);
    video.addEventListener('loadedmetadata', () => { ink.place(); paint(); paintTicks(); if (opts.onloaded) opts.onloaded(); });
    video.addEventListener('error', () => {
      if (!video.getAttribute('src')) return;
      showCover('This browser cannot play this file.', 'iPhone video saved as HEVC is the usual cause. Convert it to MP4 (H.264) with a free tool like HandBrake, then link the new file.', clip || current, 'Choose another file');
    });

    let current = null; // { match, video }
    function showCover(title, text, ctx, label) {
      cover.replaceChildren(h('strong', {}, title), h('p', {}, text),
        ctx ? h('button', { type: 'button', class: 'btn primary', onclick: async () => {
          if (await VB.media.reopen(ctx.match, ctx.video)) { loaded = null; if (clip) cue(clip, true); else load(ctx.match, ctx.video); }
        } }, label) : '', opts.instead ? opts.instead() || '' : '');
      cover.hidden = false;
    }

    // Put a file in the player. Resolves true once it can be seeked.
    async function load(match, v) {
      current = { match, video: v };
      threeBtn.hidden = !VB.replay.has(match) || (!!opts.has3d && !opts.has3d());
      if (loaded === v.id) { cover.hidden = true; return true; }
      const mine = ++token;
      const src = await VB.media.source(v);
      if (mine !== token) return false;
      if (!src.url) {
        loaded = null;
        video.removeAttribute('src'); video.load();
        if (v.pending) showCover('Add the film for this match', 'The stats file has every attack but not the video. Show the app where the video is on this computer, and each stat plays its clips.', current, 'Choose video');
        else if (src.need === 'gone') showCover('No film of this count', 'The sets and their calls are kept, but the browser had no room for the film, or has cleared it since.', null);
        else if (src.need === 'permission') showCover('Reopen the video', `The browser needs your OK to read ${v.name} again.`, current, 'Open ' + v.name);
        else showCover('Video not linked', `Show the app where ${v.name} is on this computer. Your tags are safe either way.`, current, 'Find ' + v.name);
        return false;
      }
      cover.hidden = true;
      loaded = v.id;
      const rate = video.playbackRate;
      video.src = src.url;
      speed(rate);
      return new Promise((ok) => {
        const done = (good) => { video.removeEventListener('loadedmetadata', yes); video.removeEventListener('error', no); ok(good && mine === token); };
        const yes = () => done(true);
        const no = () => done(false);
        video.addEventListener('loadedmetadata', yes);
        video.addEventListener('error', no);
      });
    }

    // Play one clip: { match, video, start, end }.
    async function cue(c, autoplay = true) {
      if (ink.busy) ink.finish(true);
      hold(null);
      clip = c;
      ended = false;
      if (!(await load(c.match, c.video)) || clip !== c) return false;
      clip.end = Math.min(clip.end, video.duration || clip.end);
      seek(c.start);
      if (autoplay) play();
      paint();
      return true;
    }

    paintSpeeds();
    const el = h('div', { class: 'player' }, screens, bar);
    const api = {
      el, stage, screens, box, watch: (fn) => watchers.add(fn), onpaint: null, bar, video, load, cue, toggle, seek, skip, step, play, nudgeSpeed, paintTicks, paint, draw: drawHere, stopDrawing: (keep) => ink.finish(keep),
      get drawing() { return ink.busy; },
      clearClip() { clip = null; ended = false; },
      get clip() { return clip; },
      get ready() { return !!loaded; },
      get at() { return current; },
      showCover,
      destroy() { VB.players.delete(api); if (api.floor) api.floor.destroy(); if (api.angle) api.angle.destroy(); if (api.radio) api.radio.destroy(); ink.finish(true); hold(null); token++; video.pause(); video.removeAttribute('src'); video.load(); },
    };
    VB.players.add(api);
    // Court lines, landing spots, set speed and the arc, drawn over the picture.
    api.floor = VB.floor(api, opts.floor);
    bar.querySelector('.floor-slot').replaceWith(api.floor.button);
    if (!opts.bare) api.angle = VB.angle(api, { offer: !!opts.angles, before: () => opts.onangle && opts.onangle(), changed: opts.onview });
    bar.querySelector('.angle-slot').replaceWith(...(api.angle ? [api.angle.button] : []));
    if (!opts.bare) api.radio = VB.call.forPlayer(api);
    bar.querySelector('.radio-slot').replaceWith(...(api.radio ? [api.radio.button] : []));
    return api;
  }

  function clipOf(row) {
    const set = VB.store.settings();
    const m = row.m;
    const v = m.videos.find((x) => x.id === row.a.videoId);
    const c = m.clip || set;
    return { match: m, video: v || { id: 'missing', name: 'the video for this attack' }, ...(row.span ? { start: Math.max(0, row.span[0] - 2), end: row.span[1] + c.post } : { start: Math.max(0, row.a.t - c.pre), end: row.a.t + c.post }) };
  }

  const inkIn = (row) => { const c = clipOf(row); return (row.m.ink || []).some((n) => n.v === row.a.videoId && n.t >= c.start && n.t <= c.end); };

  /* Clip viewer: opened by any stat, table cell, zone or route. */
  // from: the row to start on.
  function watch(rows, title, from) {
    if (!rows.length) return;
    rows = rows.slice().sort(VB.stats.order);
    let i = Math.max(0, rows.indexOf(from));
    const list = h('ol', { class: 'cliplist' });
    const info = h('div', { class: 'clipinfo' });
    const go = (j, auto) => {
      if (j < 0 || j >= rows.length) return false;
      i = j;
      show(auto);
      return true;
    };
    const player = Player({
      scope: 'clip', onprev: () => go(i - 1), onnext: () => go(i + 1),
      modes: [{ value: 'next', label: 'Play through' }, { value: 'loop', label: 'Loop clip' }, { value: 'stop', label: 'Stop after clip' }],
      onink: () => paintInk(),
      onangle: () => two.on && beside(),
      onview: (v) => root.classList.toggle('wide', v === 'both'), // two pictures need the room
      floor: { spots: () => { const a = rows[i]; return a.touch ? [] : rows.filter((r) => !r.touch && r.m === a.m); }, from: () => rows[i].a.from, now: () => rows[i].a.id, swing: () => (rows[i].touch || rows[i].point || !Number.isFinite(rows[i].a.t) ? null : rows[i]) },
      instead: () => (VB.replay.ready(rows[i]) ? VB.replay.button(in3d) : null),
      has3d: () => two.on || VB.replay.ready(rows[i]),
      three: () => (VB.replay.ready(rows[i]) ? [{ label: 'Watch in 3D', run: in3d }, player.ready ? { label: two.on ? 'Film only' : 'Film and 3D side by side', run: beside } : null] : two.on ? [{ label: 'Film only', run: beside }] : []),
    });
    const in3d = () => { player.video.pause(); VB.replay.openClips(rows, i, title); };
    const intoReel = (rs) => async (id) => {
      const at = await VB.reels.add(rs, id, rs[0].m.wsId);
      ui.toast(`${rs.length > 1 ? `${rs.length} clips` : 'Clip'} added to ${VB.reels.get(at).name}`, { label: 'Open reel', run: () => { if (root.isConnected) close(); VB.app.go('#/reels/' + at); } });
    };
    const goReel = h('button', { type: 'button', class: 'btn dark', 'aria-haspopup': 'menu', onclick: (e) => {
      const mine = VB.reels.all().filter((r) => r.wsId === rows[i].m.wsId).slice(-4).reverse();
      const set = (heading, rs) => [{ heading }, ...mine.map((r) => ({ label: r.name, run: () => intoReel(rs)(r.id) })), { label: 'New reel', run: () => intoReel(rs)(null) }];
      ui.menu(e.currentTarget, [...set('Add this clip to', [rows[i]]), ...(rows.length > 1 ? ['-', ...set(`Add all ${rows.length} clips to`, rows)] : [])]);
    } }, 'Add to reel');
    // This clip beside another one: the rest of the list, and everything else this hitter did in these matches.
    const goCompare = h('button', { type: 'button', class: 'btn dark', onclick: () => { player.video.pause(); VB.compare(rows[i], mates()); } }, 'Compare');
    function mates() {
      const r = rows[i];
      const more = r.touch ? [] : [...new Set(rows.map((x) => x.m))].flatMap((m) => VB.stats.enrichAll(VB.store.attacksOf(m.id), m, VB.store.settings().setTypes).filter((x) => x.a.num === r.a.num && (x.a.team === 'A' ? m.teamA : m.teamB) === (r.a.team === 'A' ? r.m.teamA : r.m.teamB)));
      const known = new Set(rows.map((x) => x.a));
      return [...rows.filter((x) => !!x.touch === !!r.touch), ...more.filter((x) => !known.has(x.a))].sort(VB.stats.order);
    }
    const goLike = h('button', { type: 'button', class: 'btn dark', onclick: () => { const r = rows[i]; close(); VB.views.findLike(r); } }, 'Find more like this');
    const two = VB.beside(player);
    player.coming = () => rows.slice(i + 1, i + 4).filter((r) => r.a.videoId).map(clipOf); // for the radio call, which makes its lines ahead
    const beside = () => { player.angle.show('first'); root.classList.toggle('wide', two.toggle()); };

    function show() {
      const r = rows[i];
      [...list.children].forEach((li, j) => li.classList.toggle('on', j === i));
      list.children[i].scrollIntoView({ block: 'nearest' });
      const a = r.a;
      goCompare.hidden = !VB.compare.can(r);
      goLike.hidden = !VB.views.canFind(r);
      if (r.point) return showPoint(r);
      if (r.touch) return showTouch(r);
      const ct = VB.court.make({ dir: geoDir(a), px: a.from === 'left' || a.from === 'right' ? 250 : 150, view: { y0: -9 }, label: 'Route for this clip' });
      VB.court.drawRoutes(ct, [r], { still: true, r: 4 });
      info.replaceChildren(ct.svg, h('dl', {},
        ...[['Attacker', a.num ? `#${a.num} ${a.pos || ''}` : '–'], ['Set', a.type ? VB.setName(a.type) : '–'], ['Shot', VB.label(VB.SHOTS, a.shot) || '–'], ['Result', VB.label(VB.RESULTS, a.result) || '–'],
          ['Score', `Set ${a.set}, ${r.own}–${r.opp}`], ['Rotation', a.rot || '–'], ['Phase', VB.label(VB.PHASES, r.phase) || '–'], ['Pass', a.pass == null ? '–' : a.pass],
          ['Setter', [a.setterNo ? '#' + a.setterNo : '', a.setter ? VB.label(VB.SETTER_ROWS, a.setter).toLowerCase() + ' row' : ''].filter(Boolean).join(', ') || '–']]
          .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])));
      const c = clipOf(r);
      player.cue(c).then(() => player.paintTicks([{ t: a.t }]));
    }
    // A whole rally.
    function showPoint(r) {
      info.replaceChildren(h('dl', {}, ...[['Point', r.won ? 'Won' : 'Lost'], ['How', r.say], ['Rally', `${r.serving ? 'Serving' : 'Receiving'}${r.server ? (r.serving ? `, #${r.server}` : ` #${r.server}`) : ''}`], ['Score', `Set ${r.set}, ${r.own}–${r.opp}`], ['Rotation', r.rot || '–'], ['Touches', r.quick ? 'Not tagged' : r.R.hits.length]]
        .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])));
      player.cue(clipOf(r)).then(() => player.paintTicks([{ t: r.span[0] }, { t: r.span[1] }]));
    }
    // A serve, pass, dig or block: who, how it went, and where on the court.
    function showTouch(r) {
      const T = VB.touches;
      const serve = r.kind === 'S';
      const ct = VB.court.make({ px: 150, view: { y0: -10.4, y1: 9.6 }, label: 'Where it happened' });
      if (serve) VB.court.drawRoutes(ct, [{ a: { path: [], contact: r.hit.at, land: r.hit.to, result: r.grade === '#' ? 'kill' : r.grade === '=' ? 'error' : 'dug' } }], { still: true });
      else { const p = r.kind === 'B' ? r.hit.at : T.ownSpot(r.hit); if (p) ct.svg.append(VB.court.landMark(ct.at(p), r.grade === '=' ? 'error' : 'kill', 4)); }
      const how = T.say(r).split(' · ').pop();
      info.replaceChildren(ct.svg, h('dl', {}, ...[['Player', '#' + r.num], ['Touch', T.KINDS[r.kind]], serve ? ['Serve', T.serveKind(r.hit)] : null, ['Result', how[0].toUpperCase() + how.slice(1)],
        ['Score', `Set ${r.set}, ${r.own}–${r.opp}`], ['Rotation', r.rot || '–'], ['Rally', r.won == null ? '–' : r.won ? 'Won' : 'Lost']].filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])));
      player.cue(clipOf(r)).then(() => player.paintTicks([{ t: r.a.t }]));
    }
    rows.forEach((r, j) => {
      list.append(h('li', {}, h('button', { type: 'button', onclick: (e) => { go(j); if (e.detail) e.currentTarget.blur(); } },
        h('span', { class: 'dot ' + (r.result || '') }),
        h('span', { class: 'cl-main' }, VB.court.describe(r)),
        h('span', { class: 'cl-sub' }, `${r.m.title}, set ${r.set}, ${r.own}–${r.opp}`, h('b', { class: 'inked', hidden: true }, ' · drawing')))));
    });
    const paintInk = () => list.querySelectorAll('.inked').forEach((b, j) => { b.hidden = !inkIn(rows[j]); });
    paintInk();

    const root = h('dialog', { class: 'watch', 'aria-label': title },
      h('div', { class: 'watch-head' }, h('h2', {}, title), h('span', { class: 'muted' }, `${rows.length} clip${rows.length === 1 ? '' : 's'}`),
        h('span', { class: 'grow' }), goLike, goReel, goCompare,
        h('button', { type: 'button', class: 'btn dark', onclick: () => { const r = rows[i]; close(); VB.app.go(`#/room/${r.m.id}/${r.touch ? r.a.attackId || '' : r.id}`); } }, 'Open in film room'),
        h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      h('div', { class: 'watch-body' }, player.el, h('div', { class: 'watch-side' }, info, list)));
    function close() { document.removeEventListener('keydown', onKey); two.set(false); player.destroy(); root.close(); root.remove(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    // On the document, because nothing in here has focus after a click on the picture.
    function onKey(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root) return;
      if (e.key === 'Escape' && player.drawing) { e.preventDefault(); player.stopDrawing(false); return; }
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
      const k = { ' ': () => player.toggle(), ArrowLeft: () => player.skip(-1), ArrowRight: () => player.skip(1), ArrowUp: () => go(i - 1), ArrowDown: () => go(i + 1), ',': () => player.step(-1), '.': () => player.step(1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1), d: () => player.draw(), v: () => player.angle.next() }[e.key];
      if (k) { e.preventDefault(); k(); }
    }
    document.addEventListener('keydown', onKey);
    document.body.append(root);
    root.showModal();
    document.activeElement.blur();
    show();
    return { player, close };
  }

  const geoDir = (a) => VB.geo.DIR[a.from] || 'up';

  VB.Player = Player;
  VB.watch = watch;
  VB.clipOf = clipOf;
})();
