/* Video player used by the film room and by the clip viewer. */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const SPEEDS = [0.25, 0.5, 1, 2];
  const FRAME = 1 / 30;

  /*
   * opts: onprev, onnext (buttons), modes [{value,label}], scope 'file' | 'clip'
   * (what the scrubber spans), ontime(t), instead() (a second button for when there is no film).
   */
  function Player(opts) {
    let clip = null; // { match, video, start, end, mark }
    let loaded = null; // video id in the element
    let mode = opts.modes[0].value;
    let ended = false;
    let token = 0;

    const video = h('video', { playsinline: true, preload: 'auto' });
    const cover = h('div', { class: 'cover', hidden: true });
    const stage = h('div', { class: 'stage' }, video, cover);
    const playBtn = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause (Space)' }, ui.icon('play'));
    const range = h('input', { type: 'range', min: 0, max: 1000, step: 1, value: 0, class: 'scrub', 'aria-label': 'Position in video' });
    const ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' });
    const time = h('span', { class: 'time' }, '0:00');
    const speedBox = h('div', { class: 'segmented dark speeds', role: 'group', 'aria-label': 'Speed' });
    const modeSel = ui.select(opts.modes, mode, (v) => { mode = v; ended = false; modeSel.blur(); }, { class: 'dark', 'aria-label': 'When a clip ends' });
    const btn = (icon, label, fn) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: (e) => { fn(); if (e.detail) e.currentTarget.blur(); } }, ui.icon(icon));
    const bar = h('div', { class: 'playbar' },
      btn('prev', 'Previous clip', () => opts.onprev()),
      btn('back1', 'Back one frame (,)', () => step(-1)),
      playBtn,
      btn('fwd1', 'Forward one frame (.)', () => step(1)),
      btn('next', 'Next clip', () => opts.onnext()),
      h('div', { class: 'scrubwrap' }, ticks, range), time, speedBox, modeSel,
      btn('full', 'Full screen', () => (document.fullscreenElement ? document.exitFullscreen() : (opts.fullEl || stage).requestFullscreen())));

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

    const play = () => video.play().catch(() => {});
    function toggle() {
      if (!video.paused) return video.pause();
      if (clip && ended) { ended = false; seek(clip.start); }
      play();
    }
    function seek(t) { video.currentTime = Math.max(0, Math.min(t, (video.duration || t + 1) - 0.01)); paint(); }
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
    }
    function paintTicks(marks) {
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
      if (clip && !ended && !video.paused && !video.seeking && video.currentTime >= clip.end) endOfClip();
      paint();
      raf = requestAnimationFrame(tick);
    }
    video.addEventListener('play', () => { playBtn.replaceChildren(ui.icon('pause')); if (!raf) raf = requestAnimationFrame(tick); });
    video.addEventListener('pause', () => { playBtn.replaceChildren(ui.icon('play')); cancelAnimationFrame(raf); raf = 0; paint(); });
    video.addEventListener('ended', () => { if (clip && !ended) endOfClip(); });
    video.addEventListener('seeked', paint);
    video.addEventListener('loadedmetadata', () => { paint(); if (opts.onloaded) opts.onloaded(); });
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
      if (loaded === v.id) { cover.hidden = true; return true; }
      const mine = ++token;
      const src = await VB.media.source(v);
      if (mine !== token) return false;
      if (!src.url) {
        loaded = null;
        video.removeAttribute('src'); video.load();
        if (v.pending) showCover('Add the film for this match', 'The stats file has every attack but not the video. Show the app where the video is on this computer, and each stat plays its clips.', current, 'Choose video');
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
    return {
      el: h('div', { class: 'player' }, stage, bar), stage, bar, video, load, cue, toggle, seek, skip, step, play, nudgeSpeed, paintTicks, paint,
      clearClip() { clip = null; ended = false; },
      get clip() { return clip; },
      get ready() { return !!loaded; },
      showCover,
      destroy() { token++; video.pause(); video.removeAttribute('src'); video.load(); },
    };
  }

  function clipOf(row) {
    const set = VB.store.settings();
    const m = row.m;
    const v = m.videos.find((x) => x.id === row.a.videoId);
    const c = m.clip || set;
    return { match: m, video: v || { id: 'missing', name: 'the video for this attack' }, start: Math.max(0, row.a.t - c.pre), end: row.a.t + c.post };
  }

  /* Clip viewer: opened by any stat, table cell, zone or route. */
  function watch(rows, title) {
    if (!rows.length) return;
    rows = rows.slice().sort(VB.stats.order);
    let i = 0;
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
      instead: () => (VB.replay.ready(rows[i]) ? VB.replay.button(in3d) : null),
    });
    const in3d = () => { player.video.pause(); VB.replay.openClips(rows, i, title); };
    const go3d = VB.replay.button(in3d, 'btn dark');

    function show() {
      const r = rows[i];
      [...list.children].forEach((li, j) => li.classList.toggle('on', j === i));
      list.children[i].scrollIntoView({ block: 'nearest' });
      const a = r.a;
      go3d.hidden = !VB.replay.ready(r);
      const ct = VB.court.make({ dir: geoDir(a), px: a.from === 'left' || a.from === 'right' ? 250 : 150, view: { y0: -9 }, label: 'Route for this clip' });
      VB.court.drawRoutes(ct, [r], { still: true, r: 4 });
      info.replaceChildren(ct.svg, h('dl', {},
        ...[['Attacker', a.num ? `#${a.num} ${a.pos || ''}` : '–'], ['Set', a.type || '–'], ['Shot', VB.label(VB.SHOTS, a.shot) || '–'], ['Result', VB.label(VB.RESULTS, a.result) || '–'],
          ['Score', `Set ${a.set}, ${r.own}–${r.opp}`], ['Rotation', a.rot || '–'], ['Phase', VB.label(VB.PHASES, r.phase) || '–'], ['Pass', a.pass == null ? '–' : a.pass],
          ['Setter', [a.setterNo ? '#' + a.setterNo : '', a.setter ? VB.label(VB.SETTER_ROWS, a.setter).toLowerCase() + ' row' : ''].filter(Boolean).join(', ') || '–']]
          .flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))])));
      const c = clipOf(r);
      player.cue(c).then(() => player.paintTicks([{ t: a.t }]));
    }
    rows.forEach((r, j) => {
      list.append(h('li', {}, h('button', { type: 'button', onclick: (e) => { go(j); if (e.detail) e.currentTarget.blur(); } },
        h('span', { class: 'dot ' + (r.result || '') }),
        h('span', { class: 'cl-main' }, VB.court.describe(r)),
        h('span', { class: 'cl-sub' }, `${r.m.title}, set ${r.set}, ${r.own}–${r.opp}`))));
    });

    const root = h('dialog', { class: 'watch', 'aria-label': title },
      h('div', { class: 'watch-head' }, h('h2', {}, title), h('span', { class: 'muted' }, `${rows.length} clip${rows.length === 1 ? '' : 's'}`),
        h('span', { class: 'grow' }), go3d,
        h('button', { type: 'button', class: 'btn dark', onclick: () => { const r = rows[i]; close(); VB.app.go(`#/room/${r.m.id}/${r.id}`); } }, 'Open in film room'),
        h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      h('div', { class: 'watch-body' }, player.el, h('div', { class: 'watch-side' }, info, list)));
    function close() { player.destroy(); root.close(); root.remove(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    root.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
      const k = { ' ': () => player.toggle(), ArrowLeft: () => player.skip(-1), ArrowRight: () => player.skip(1), ArrowUp: () => go(i - 1), ArrowDown: () => go(i + 1), ',': () => player.step(-1), '.': () => player.step(1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1) }[e.key];
      if (k) { e.preventDefault(); k(); }
    });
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
