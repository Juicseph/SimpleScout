/*
 * The moment the ball leaves the hands, for each kind of set beside the others: the same cut of the film, run together and stopped there, so a
 * coach can look for what the numbers cannot see. With the names covered it is a test of whether the sets can be told apart.
 */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const A = VB.aim;
  const B = VB.aimbook;
  const [PRE, AFTER, FRAME, HOLD] = [1.1, 0.7, 1 / 30, 900]; // seconds before and after the release, a picture, and how long it stands still at the end
  const RATES = [0.1, 0.25, 0.5, 1];
  const MOST = 4;
  const settled = (v) => (v.seeking ? new Promise((ok) => { const go = () => { v.removeEventListener('seeked', go); clearTimeout(w); ok(); }; const w = setTimeout(go, 1500); v.addEventListener('seeked', go); }) : Promise.resolve());
  const mid = (v) => { const l = [...v].sort((a, b) => a - b); return (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2; };

  // Clips with two kinds of set or more, the one with the most of them first: [{ clip, kinds: [[type, rows]] }].
  function clipsOf(rows) {
    const by = [...VB.stats.groupBy(rows.filter((r) => r.set.p), (r) => r.clip.id).values()];
    return by.map((l) => ({ clip: l[0].clip, n: l.length, kinds: [...VB.stats.groupBy(l, (r) => r.type)].sort((a, b) => b[1].length - a[1].length).slice(0, MOST) })).filter((c) => c.kinds.length > 1).sort((a, b) => b.kinds.length - a.kinds.length || b.n - a.n);
  }
  /* The part of the picture with the setter in it, in shares of the picture: { x, y, w, h }, or null when the camera's place is not known. */
  function cutOf(film, rows, aspect) {
    const c = (film.video.court || [])[0];
    const q = c && VB.lens.pose(c.marks, film.camera, c.netH, aspect);
    if (!q) return null;
    const P = VB.lens.matrix(q, 1000 * aspect, 1000);
    const [x, d] = [1, 2].map((i) => mid(rows.map((r) => r.set.p[0][i])));
    const side = film.camera === 'side';
    const half = film.half || (side && q.p[0] < 0 ? -1 : 1);
    const [low, high] = [0, 2.9].map((z) => VB.track.place(P, ...A.back([x, d, z], side, half)));
    if (low[2] < 0.3 || high[2] < 0.3) return null;
    const tall = Math.min(1000, Math.abs(low[1] - high[1]) * 1.1);
    const wide = tall * 0.8;
    const [cx, cy] = [(low[0] + high[0]) / 2, (low[1] + high[1]) / 2];
    return { x: A.clamp((cx - wide / 2) / (1000 * aspect), 0, 1 - wide / (1000 * aspect)), y: A.clamp((cy - tall / 2) / 1000, 0, 1 - tall / 1000), w: wide / (1000 * aspect), h: tall / 1000 };
  }

  VB.aimhands = function aimhands(rows) {
    const all = clipsOf(rows);
    if (!all.length) return ui.toast('Two kinds of set in the same clip are needed.');
    let on = all[0];
    let eye = 0;
    let rate = 0.25;
    let after = false; // go on after the release, to see where it goes
    let covered = false;
    let playing = true;
    let pos = -PRE;
    let turn = 0;
    let raf = 0;
    let wait = 0;
    let tiles = [];
    const end = () => (after ? AFTER : 0);

    const body = h('div', { class: 'hands-body' });
    const play = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause (Space)', onclick: (e) => { toggle(); if (e.detail) play.blur(); } });
    const scrub = h('input', { type: 'range', class: 'scrub', min: -PRE, step: 0.005, 'aria-label': 'Seconds from the release', oninput: () => { const t = +scrub.value; stop(); hold(t); }, onchange: () => scrub.blur() });
    const clock = h('span', { class: 'time' });
    const speeds = h('span');
    const names = h('button', { type: 'button', class: 'btn dark', onclick: () => cover(!covered) });
    const go_on = h('button', { type: 'button', class: 'btn dark', onclick: () => { after = !after; paint(); if (pos > end()) hold(-PRE); if (playing) run(); } });
    const tools = h('span', { class: 'aim-row' });

    /* one kind of set */
    function tile(type, list) {
      let i = 0;
      const v = h('video', { muted: true, playsinline: true, preload: 'auto' });
      v.muted = true;
      const film = () => (eye ? on.clip.second : on.clip);
      const at = () => { const t = list[i].set.t0; return eye ? A.second(t, on.clip.second.sync) : t; };
      const frame = h('div', { class: 'hands-frame' }, v);
      const label = h('strong');
      const which = h('span', { class: 'muted small' });
      const another = h('button', { type: 'button', class: 'btn dark small', onclick: () => { i = (i + 1) % list.length; name(); if (playing) run(); else hold(); } }, 'Another one');
      const name = () => { label.textContent = covered ? `Set ${tiles.findIndex((t) => t.type === type) + 1}` : VB.setName(type); which.textContent = covered ? '' : `${i + 1} of ${list.length}`; another.hidden = list.length < 2; };
      const place = () => {
        const cut = v.videoWidth ? cutOf(film(), on.kinds.flatMap(([, l]) => l), v.videoWidth / v.videoHeight) : null;
        const c = cut || { x: 0, y: 0, w: 1, h: 1 };
        frame.style.aspectRatio = v.videoWidth ? `${c.w * v.videoWidth} / ${c.h * v.videoHeight}` : '4 / 5';
        Object.assign(v.style, { width: 100 / c.w + '%', height: 100 / c.h + '%', left: (-c.x / c.w) * 100 + '%', top: (-c.y / c.h) * 100 + '%' });
      };
      v.addEventListener('loadedmetadata', place);
      return { type, v, at, name, any: () => { i = Math.floor(Math.random() * list.length); }, el: h('figure', { class: 'hands-tile' }, frame, h('figcaption', {}, label, which, h('span', { class: 'grow' }), another)) };
    }
    async function open() {
      stop(); playing = true;
      const film = eye ? on.clip.second : on.clip;
      const src = await VB.media.source(film.video);
      tiles.forEach((t) => { t.v.removeAttribute('src'); t.v.load(); });
      if (!root.isConnected) return;
      if (!src.url) { tiles = []; return ui.swap(body, h('p', {}, 'The browser has to be shown this film again. Open the clip once, then come back.')); }
      tiles = on.kinds.map(([type, l]) => tile(type, l));
      if (covered) shuffle();
      ui.swap(body, tiles.map((t) => t.el));
      tiles.forEach((t) => { t.name(); t.v.src = src.url; });
      await Promise.all(tiles.map((t) => (t.v.readyState ? null : new Promise((ok) => { t.v.addEventListener('loadedmetadata', ok, { once: true }); t.v.addEventListener('error', ok, { once: true }); }))));
      if (root.isConnected && playing) run();
    }
    function shuffle() { for (let i = tiles.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [tiles[i], tiles[j]] = [tiles[j], tiles[i]]; } }
    function cover(yes) {
      covered = yes;
      if (yes) { after = false; tiles.forEach((t) => t.any()); shuffle(); body.append(...tiles.map((t) => t.el)); }
      tiles.forEach((t) => t.name());
      paint();
      if (yes) { playing = true; run(); }
    }

    /* all of them as one */
    async function hold(t = pos) {
      pos = Math.max(-PRE, Math.min(end(), t));
      for (const x of tiles) if (x.v.readyState) x.v.currentTime = Math.max(0, x.at() + pos);
      paint();
      await Promise.all(tiles.map((x) => settled(x.v)));
    }
    function stop() { playing = false; turn++; clearTimeout(wait); cancelAnimationFrame(raf); tiles.forEach((t) => t.v.pause()); paint(); }
    async function run() {
      const mine = ++turn;
      playing = true;
      clearTimeout(wait); cancelAnimationFrame(raf);
      tiles.forEach((t) => t.v.pause());
      await hold(-PRE);
      if (mine !== turn) return;
      tiles.forEach((t) => { t.v.playbackRate = rate; });
      await Promise.all(tiles.map((t) => t.v.play().catch(() => {})));
      if (mine === turn) raf = requestAnimationFrame(tick);
    }
    const toggle = () => (playing ? stop() : run());
    // The first one leads and the others are held to it.
    function tick() {
      if (!playing || !tiles.length) return;
      const [a, ...rest] = tiles;
      pos = a.v.currentTime - a.at();
      if (pos >= end() - rate * 0.012 || a.v.ended) {
        tiles.forEach((t) => t.v.pause());
        const mine = turn;
        hold(end()).then(() => { if (mine === turn) wait = setTimeout(run, HOLD); });
        return;
      }
      for (const t of rest) { const off = t.v.currentTime - t.at() - pos; if (Math.abs(off) > 0.3) t.v.currentTime = t.at() + pos; else t.v.playbackRate = Math.max(0.0625, rate * (Math.abs(off) > 0.008 ? 1 - A.clamp(off * 4, -0.4, 0.4) : 1)); }
      paint();
      raf = requestAnimationFrame(tick);
    }
    const step = (n) => { stop(); hold(pos + n * FRAME); };
    function paint() {
      scrub.max = end(); scrub.value = pos;
      scrub.style.setProperty('--p', ((pos + PRE) / (PRE + end())) * 100 + '%');
      clock.textContent = Math.abs(pos) < FRAME / 2 ? 'Release' : `${pos > 0 ? '+' : '−'}${Math.abs(pos).toFixed(2)} s`;
      play.replaceChildren(ui.icon(playing ? 'pause' : 'play'));
      names.textContent = covered ? 'Show the names' : 'Cover the names';
      go_on.textContent = after ? 'Stop at the release' : 'Show where it goes';
      go_on.hidden = covered;
    }
    const pace = () => ui.swap(speeds, ui.segmented(RATES.map((r) => ({ value: r, label: r + 'x' })), rate, (r) => { rate = r; tiles.forEach((t) => { t.v.playbackRate = r; }); pace(); }, 'Speed'));
    function top() {
      ui.swap(tools, all.length > 1 ? ui.select(all.map((c, i) => ({ value: i, label: `${VB.aimpages.day(c.clip.at)}, ${c.clip.name}` })), all.indexOf(on), (i) => { on = all[+i]; eye = 0; top(); open(); }, { class: 'dark', 'aria-label': 'Clip' }) : null,
        on.clip.second && on.clip.second.sync ? ui.segmented([0, 1].map((i) => ({ value: i, label: (i ? on.clip.second : on.clip).camera === 'side' ? 'Beside the net' : 'End line' })), eye, (i) => { eye = i; top(); open(); }, 'Camera') : null);
    }

    const root = h('dialog', { class: 'watch hands', 'aria-label': 'Releases side by side' },
      h('div', { class: 'watch-head' }, h('h2', {}, 'Same release?'), h('span', { class: 'muted' }, B.nameOf(rows[0].num) || ''), h('span', { class: 'grow' }), tools, h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      body, h('div', { class: 'playbar' }, play, h('div', { class: 'scrubwrap' }, scrub), clock, speeds, go_on, names));
    function key(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || e.metaKey || e.ctrlKey || e.altKey || (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') || (e.target.tagName === 'BUTTON' && e.key === ' ')) return;
      const f = { ' ': toggle, ',': () => step(-1), '.': () => step(1), ArrowLeft: () => step(-1), ArrowRight: () => step(1) }[e.key];
      if (f) { e.preventDefault(); f(); }
    }
    function close() { stop(); document.removeEventListener('keydown', key); removeEventListener('hashchange', close); tiles.forEach((t) => { t.v.removeAttribute('src'); t.v.load(); }); root.close(); root.remove(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.addEventListener('keydown', key);
    addEventListener('hashchange', close);
    document.body.append(root);
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    pace(); top(); paint();
    open();
    return { root, get tiles() { return tiles; }, get pos() { return pos; }, close };
  };
})();
