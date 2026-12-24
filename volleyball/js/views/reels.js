/* Highlight reels: put clips in order, choose film or 3D for each, and save one video. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const R = VB.reels;

  const long = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`);

  /* Writes a reel to one video, in a dialog of its own. src: where the pictures come from. starting, closed: around the writing. */
  VB.views.saveReel = async function saveReel(reel, { src, starting = () => {}, closed = () => {} }) {
    const need = await R.missing(reel);
    const canvas = h('canvas', { width: 1280, height: 720 });
    const bar = h('i');
    const line = h('p', { role: 'status' }, 'Starting');
    let quit = false;
    let url = null;
    const body = h('div', { class: 'reel-save' });
    const dlg = ui.modal(`Save ${reel.name}`, body, [], { class: 'wide', onclose: () => { quit = true; if (url) URL.revokeObjectURL(url); closed(); } });
    const shut = () => dlg.close();
    const b = (label, run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: run }, label);
    const ask = () => {
      if (!need.length) return start();
      const { match, video } = need[0];
      body.replaceChildren(h('p', {}, `To copy its picture into a video, the app needs to be shown ${video.name} (${match.title}). The file stays on this computer.`),
        h('div', { class: 'row' }, b('Choose video', async () => { if (await VB.media.reopen(match, video)) { need.shift(); ask(); } }, 'btn primary'), b('Cancel', shut)));
    };
    async function start() {
      const film = reel.items.some((x) => !x.card && x.as === 'film');
      const bare = R.uncircled(reel).length;
      body.replaceChildren(canvas, h('div', { class: 'bar' }, bar), line, film ? h('p', { class: 'muted' }, 'Film plays through once while it is copied, so keep this tab in front. The video has no sound.', bare ? ` ${ui.count(bare, 'clip')} without a circle yet ${bare > 1 ? 'play' : 'plays'} without the still.` : '') : h('p', { class: 'muted' }, 'The video has no sound.'), h('div', { class: 'row' }, b('Stop', shut)));
      const from = performance.now();
      starting();
      try {
        const got = await R.make(reel, { canvas, src, on: (k, x) => {
          if (quit) return false;
          bar.style.width = k * 100 + '%';
          const left = ((performance.now() - from) / k) * (1 - k);
          line.textContent = `Part ${reel.items.findIndex((y) => y.id === x.id) + 1} of ${reel.items.length}, ${Math.round(k * 100)}%${performance.now() - from > 4000 ? `, about ${long(Math.max(5, Math.ceil(left / 5000) * 5))} left` : ''}`;
          return true;
        } });
        if (!got || quit) return;
        url = URL.createObjectURL(got.blob);
        const name = `${reel.name.replace(/[^\w .-]+/g, '').trim() || 'Reel'}.mp4`;
        const file = new File([got.blob], name, { type: 'video/mp4' });
        const save = h('a', { class: 'btn primary', href: url, download: name }, 'Save to this computer');
        body.replaceChildren(h('video', { src: url, controls: true, playsinline: true }), h('p', { class: 'muted' }, `${(got.blob.size / 1e6).toFixed(1)} MB, ${canvas.width} by ${canvas.height}.${got.kind === 'avc' ? '' : ' This browser can only write a kind of MP4 that iPhones may not play. Chrome or Edge on a Mac or Windows computer writes the usual kind.'}`),
          h('div', { class: 'row' }, save, navigator.canShare && navigator.canShare({ files: [file] }) ? b('Share', () => navigator.share({ files: [file] }).catch(() => {})) : null, b('Close', shut)));
        save.focus();
      } catch (e) {
        if (quit) return;
        body.replaceChildren(h('p', {}, e.name === 'SecurityError' ? 'This browser does not let the page copy that film. Choose the file by hand with Add video in the film room, then try again.' : `The video could not be made. ${e.message}`), h('div', { class: 'row' }, b('Close', shut)));
      }
    }
    ask();
  };

  VB.views.reels = function reels(root, [id]) {
    const wsId = VB.app.ws().id;
    const mine = R.all().filter((r) => r.wsId === wsId);
    let reel = mine.find((r) => r.id === id) || mine[mine.length - 1] || null;
    const fresh = async () => { const r = { id: store.uid(), wsId, name: `Reel ${mine.length + 1}`, title: true, items: [] }; await R.save(r); VB.app.go('#/reels/' + r.id); };
    const make = h('button', { type: 'button', class: 'btn primary', onclick: () => record() }, 'Save video');
    root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Reels'), h('span', { class: 'grow' }),
      mine.length > 1 ? ui.select(mine.map((r) => ({ value: r.id, label: r.name })), reel.id, (v) => VB.app.go('#/reels/' + v), { 'aria-label': 'Reel' }) : null,
      h('button', { type: 'button', class: 'btn has-caret', 'aria-haspopup': 'menu', onclick: (e) => ui.menu(e.currentTarget, [{ label: 'A reel for every player', run: () => VB.views.playerReels() }, { label: 'Recruiting video', run: () => VB.views.recruiting() }, { label: 'Empty reel', run: fresh }]) }, 'New reel', ui.icon('down', 14)), reel && reel.items.length ? make : null));
    if (!reel || !reel.items.length) {
      root.append(h('div', { class: 'blank-state' }, h('h2', {}, reel ? `${reel.name} is empty` : 'No reels yet'),
        h('p', {}, 'Click any stat to open its clips, then press Add to reel. Clips from different matches can go in the same reel, and any clip from a .dvw match can be shown in 3D.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => VB.views.playerReels() }, 'Make a reel for every player'), h('a', { class: 'btn', href: '#/attackers' }, 'Pick clips from a hitter'), reel ? h('button', { type: 'button', class: 'btn', onclick: () => drop() }, 'Delete this reel') : null)));
      return null;
    }
    reel = { ...reel, items: reel.items.map((x) => ({ ...x })) };

    /* ---- the picture ---- */
    const src = R.sources();
    const over = h('canvas', { width: 1280, height: 720, class: 'reel-over', 'aria-hidden': 'true' });
    const cover = h('div', { class: 'cover', hidden: true });
    const busy = h('p', { class: 'reel-busy', role: 'status', hidden: true }, 'Building this clip in 3D');
    const playBtn = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause', onclick: () => toggle() }, ui.icon('play'));
    const time = h('span', { class: 'time' });
    const track = h('div', { class: 'reel-track' });
    let i = reel.title ? -1 : 0;
    let d = 0;
    let playing = false;
    let ready = false;
    let turn = 0;
    let raf = 0;
    let told = 0;
    const cur = () => reel.items[i];
    const len = () => (i < 0 ? R.opening(reel) : R.secs(cur()));
    const filmed = () => i >= 0 && !!cur() && !cur().card && cur().as === 'film';
    const part = () => (i < 0 || !cur() || cur().card ? null : R.partAt(cur(), d)); // the still or the stretch of play that is on
    const clock = (p) => (p.roll ? p.t0 + (d - p.d0) * R.rate(cur()) : p.t0); // film time on screen

    let lying = false; // something on the floor is fading, so keep painting
    function paintOver() {
      const g = over.getContext('2d');
      g.clearRect(0, 0, 1280, 720);
      const x = cur();
      if (i < 0) return R.opener(g, 1280, 720, reel);
      if (!x) return;
      if (x.card) return R.wordCard(g, 1280, 720, x);
      const v = src.video;
      if (filmed() && v.videoWidth) {
        const p = part();
        const at = R.place(v.videoWidth, v.videoHeight, 1280, 720);
        const s = p.roll ? R.stays(x, clock(p)) : null;
        if (x.ring && (p.ring || d < 0.01)) R.spotlight(g, 1280, 720, x.ring, at);
        if (p.note) R.draw(g, x, p.note.marks, at, p.t0);
        if (s) R.draw(g, x, s.marks, at, clock(p), s.strength);
        lying = !!s;
      }
      R.caption(g, 1280, 720, x);
    }
    const tell3d = () => { const x = cur(); src.tell({ sync: { index: VB.replay.at(store.data.matches.get(x.matchId), x.rally[0]), hi: x.rally[1], at: clock(part()) - x.t, note: part().note ? part().note.id : null, playing: playing && ready && !!part().roll, rate: R.rate(x), cam: x.cam, wall: performance.timeOrigin + performance.now() } }); };
    async function at(n, from = 0, go = playing) {
      const me = ++turn;
      const same = n === i && ready;
      i = n; d = from; playing = go; ready = false;
      src.video.pause();
      cover.hidden = true;
      busy.hidden = true;
      paintOver();
      if (!same) paintRows();
      paint();
      if (i < 0) { ready = true; src.show('none'); return run(); }
      const x = cur();
      if (!x) return;
      if (x.card) { ready = true; src.show('none'); return run(); }
      const match = store.data.matches.get(x.matchId);
      if (!match) return refuse('The match for this clip is gone.', 'Take the clip out of the reel, or bring the match back from a backup.');
      if (x.as === '3d') {
        busy.hidden = false;
        await src.three(x);
        if (me !== turn) return;
        busy.hidden = true;
        src.show('3d');
      } else {
        let ok = false;
        try { ok = await src.film(x); } catch (e) { if (me === turn) refuse('This browser cannot play this file.', e.message); return; }
        if (me !== turn) return;
        const video = match.videos.find((v) => v.id === x.videoId);
        if (!ok) return refuse('Open the film for this clip', `${match.title}. The app needs to be shown ${video ? video.name : 'the video'} again.`, video && { match, video });
        src.show('film');
        src.video.playbackRate = R.rate(x);
        await src.seek(clock(part()));
        if (me !== turn) return;
        paintOver();
      }
      ready = true;
      run();
    }
    function refuse(title, text, ctx) {
      playing = false;
      src.show('none');
      cover.replaceChildren(h('strong', {}, title), h('p', {}, text), ctx ? h('button', { type: 'button', class: 'btn primary', onclick: async () => { if (await VB.media.reopen(ctx.match, ctx.video)) at(i, d, true); } }, 'Choose video') : '');
      cover.hidden = false;
      paint();
    }
    function run() {
      const roll = () => src.video.play().catch(() => { playing = false; paint(); });
      const threeD = i >= 0 && !cur().card && cur().as === '3d';
      if (filmed()) { if (playing && part().roll) roll(); else src.video.pause(); }
      let on = i >= 0 && !cur().card ? part() : null;
      if (threeD) tell3d();
      paint();
      let was = performance.now();
      cancelAnimationFrame(raf);
      const tick = (ms) => {
        if (!playing || !ready || !root.isConnected) return;
        if (document.querySelector('dialog[open]')) return stop(); // nobody watches a reel behind a dialog
        const x = cur();
        const step = Math.min(0.5, Math.max(0, ms - was) / 1000);
        if (!filmed() || !on.roll) d += step;
        else d = on.d0 + Math.max(0, (src.video.currentTime - on.t0) / R.rate(x));
        if (on && d >= on.d1 - 1e-6 && on.d1 < len() - 1e-6) {
          // the next part of this clip: a drawing, or the film again after one
          d = on.d1;
          on = part();
          if (filmed()) { if (on.roll) roll(); else { src.video.pause(); src.seek(on.t0); } } else tell3d();
          paintOver();
        } else if (lying) paintOver();
        was = ms;
        if (threeD && ms - told > 100) { told = ms; tell3d(); }
        if (d >= len() || (filmed() && src.video.ended)) {
          if (i + 1 < reel.items.length) return void at(i + 1, 0, true);
          d = len();
          return stop();
        }
        paint();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }
    function stop() { playing = false; src.video.pause(); if (ready && i >= 0 && cur() && !cur().card && cur().as === '3d') tell3d(); paint(); }
    function toggle() {
      if (playing) return stop();
      playing = true;
      if (i === reel.items.length - 1 && d >= len() - 0.05) return void at(reel.title ? -1 : 0, 0, true);
      if (ready) run(); else at(i, d, true);
    }
    const before = (n) => R.opening(reel) + reel.items.slice(0, Math.max(0, n)).reduce((s, x) => s + R.secs(x), 0);
    function paint() {
      playBtn.replaceChildren(ui.icon(playing ? 'pause' : 'play'));
      time.textContent = `${ui.clock((i < 0 ? 0 : before(i)) + d)} / ${ui.clock(R.length(reel))}`;
      [...track.children].forEach((b) => { const n = +b.dataset.n; b.classList.toggle('on', n === i); b.style.setProperty('--p', (n < i ? 100 : n > i ? 0 : Math.min(100, (100 * d) / len())) + '%'); });
    }
    function paintTrack() {
      const bits = [...(reel.title ? [[-1, R.opening(reel), 'Title']] : []), ...reel.items.map((x, n) => [n, R.secs(x), x.card ? x.card.title : x.text || `Clip ${n + 1}`])];
      track.replaceChildren(...bits.map(([n, s, label]) => h('button', { type: 'button', 'data-n': n, 'aria-label': `${label}, ${long(s)}`, title: label, style: { flexGrow: Math.max(0.6, s) }, onclick: (e) => { const b = e.currentTarget.getBoundingClientRect(); at(n, e.detail ? ((e.clientX - b.left) / b.width) * s : 0); } })));
    }

    /* ---- the clips ---- */
    const titleOf = (x) => (x.card ? x.card.title : x.text) || 'No caption';
    const rows = h('ol', { class: 'reel-list' });
    const edit = h('section', { class: 'reel-edit', 'aria-label': 'This clip' });
    const keep = () => R.save(reel);
    const changed = (again = true) => { keep(); paintTrack(); paintRows(); paintOver(); note.textContent = said(); if (again) at(i, Math.min(d, len()), false); else paint(); };
    const said = () => `${ui.count(reel.items.filter((x) => !x.card).length, 'clip')}, ${long(R.length(reel))}`;
    const note = h('span', { class: 'muted' }, said());
    function move(from, to) {
      if (to < 0 || to >= reel.items.length || from === to) return;
      const on = cur();
      reel.items.splice(to, 0, reel.items.splice(from, 1)[0]);
      i = on ? reel.items.indexOf(on) : i;
      changed(false);
      const b = rows.children[to].querySelector('.reel-go');
      if (document.activeElement === document.body) b.focus();
    }
    function takeOut(n) {
      const gone = reel.items.splice(n, 1)[0];
      if (!reel.items.length) return void keep().then(() => VB.app.render());
      if (n < i || i >= reel.items.length) i -= 1;
      i = Math.max(i, reel.title ? -1 : 0);
      d = 0;
      ready = false;
      changed();
      ui.toast('Clip taken out', { label: 'Undo', run: () => { if (!root.isConnected) return; reel.items.splice(n, 0, gone); i = n; ready = false; changed(); } });
    }
    let held = null;
    function paintRows() {
      rows.replaceChildren(...reel.items.map((x, n) => {
        const m = store.data.matches.get(x.matchId);
        const under = x.card ? `Card · ${long(x.secs)}` : `${R.wantsRing(x) && !x.ring ? 'Needs a circle · ' : ''}${long(R.secs(x))}${x.slow ? ', half speed' : ''} · ${m ? m.title : 'Match is gone'}`;
        const ib = (name, label, fn, off) => h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `${label} clip ${n + 1}`, title: label, disabled: off, onclick: fn }, name);
        const li = h('li', { class: (n === i ? 'on' : '') + (x.card ? ' card' : ''), draggable: 'true' }, h('button', { type: 'button', class: 'reel-go', 'aria-current': n === i ? 'true' : null, onclick: () => at(n, 0, true) },
          h('span', { class: 'reel-n' }, String(n + 1)), h('span', {}, h('b', {}, titleOf(x)), h('small', {}, under)), x.as === '3d' ? h('span', { class: 'tag3d' }, '3D') : null),
        ib('↑', 'Move up', () => move(n, n - 1), n === 0), ib('↓', 'Move down', () => move(n, n + 1), n === reel.items.length - 1), ib(ui.icon('x', 14), 'Take out', () => takeOut(n)));
        li.addEventListener('dragstart', (e) => { held = n; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(n)); });
        li.addEventListener('dragover', (e) => { if (held != null) { e.preventDefault(); li.classList.add('over'); } });
        li.addEventListener('dragleave', () => li.classList.remove('over'));
        li.addEventListener('drop', (e) => { e.preventDefault(); if (held != null) move(held, n); held = null; });
        li.addEventListener('dragend', () => { held = null; });
        return li;
      }));
      paintEdit();
    }
    const text = (label, value, set, hint) => h('label', { class: 'form-row' }, h('span', {}, label), h('input', { type: 'text', value: value || '', maxlength: 90, placeholder: hint || null, oninput: (e) => { set(e.target.value); paintOver(); }, onchange: () => { keep(); paintTrack(); paint(); const b = rows.children[i] && rows.children[i].querySelector('b'); if (b && cur()) b.textContent = titleOf(cur()); } }));
    function paintEdit() {
      const x = cur();
      if (!x) {
        if (reel.kind === 'recruit') return VB.views.bioFields(edit, reel, () => { paintOver(); }, () => { paintTrack(); paint(); });
        edit.replaceChildren(h('h3', {}, 'Title card'), h('div', { class: 'form-2' }, text('Title', reel.name, (v) => { reel.name = v; }), text('Line under it', reel.line, (v) => { reel.line = v; }, 'Team, dates')));
        return;
      }
      if (x.card) {
        const secs = ui.select([1.5, 2, 3, 4, 6].map((n) => ({ value: String(n), label: `${n} seconds` })), String(x.secs), (v) => { x.secs = +v; d = 0; changed(); }, { 'aria-label': 'How long' });
        edit.replaceChildren(h('h3', {}, 'Card'), h('div', { class: 'form-2' }, text('Title', x.card.title, (v) => { x.card.title = v; }), text('Line under it', x.card.sub, (v) => { x.card.sub = v; })), h('div', { class: 'reel-opts' }, secs));
        return;
      }
      const m = store.data.matches.get(x.matchId);
      const can3d = !!(x.rally && m && VB.replay.ready({ m, a: x }));
      const trim = (label, key, sign) => h('div', { class: 'trim' }, h('span', {}, label), ...[[-0.5, '−'], [0.5, '+']].map(([by, s]) => h('button', { type: 'button', class: 'btn icon-only', 'aria-label': `${label} half a second ${by < 0 === (sign > 0) ? 'earlier' : 'later'}`, onclick: () => { nudge(key, by * sign); } }, s)));
      const nudge = (key, by) => {
        const v = Math.max(0, x[key] + by);
        if (key === 'start' ? x.end - v < 0.5 : v - x.start < 0.5) return;
        x[key] = v;
        ready = false;
        d = key === 'start' ? 0 : Math.max(0, R.secs(x) - 1);
        if (key === 'start' && x.ring) { x.ring = null; ui.toast('The clip starts at another moment now, so circle the player again.'); }
        changed();
      };
      const pick = (fn) => { fn(); ready = false; d = 0; changed(); };
      edit.replaceChildren(h('h3', {}, `Clip ${i + 1}`), h('div', { class: 'form-2' }, text('Caption', x.text, (v) => { x.text = v; }), text('Line under it', x.sub, (v) => { x.sub = v; })),
        h('div', { class: 'reel-opts' },
          can3d ? ui.segmented([{ value: 'film', label: 'Film' }, { value: '3d', label: '3D' }], x.as, (v) => pick(() => { x.as = v; }), 'Film or 3D') : null,
          can3d && x.as === '3d' ? ui.select(R.CAMS.map(([value, label]) => ({ value, label })), x.cam, (v) => pick(() => { x.cam = v; }), { 'aria-label': 'Camera' }) : null,
          ui.segmented([{ value: '', label: 'Full speed' }, { value: 'slow', label: 'Half' }], x.slow ? 'slow' : '', (v) => pick(() => { x.slow = !!v; }), 'Speed'),
          trim('Before', 'start', -1), trim('After', 'end', 1)),
        R.notes(x).length ? h('div', { class: 'reel-opts' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.ink !== false, onchange: (e) => pick(() => { x.ink = e.target.checked; }) }), ` Stop on ${ui.count(R.notes(x).length, 'drawing')} for ${VB.ink.HOLD} seconds`)) : '',
        ...(x.as === 'film' ? [circle(x)] : []),
        x.as === '3d' ? h('p', { class: 'muted' }, 'The video says on screen that this clip is a reconstruction, not film.') : '');
    }
    /* The still at the start, with a circle where the coach clicks. */
    function circle(x) {
      const left = R.uncircled(reel).filter((y) => y !== x).length;
      const on = R.wantsRing(x);
      return h('div', { class: 'reel-opts circle' },
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: (e) => pick0(() => { x.hold = e.target.checked ? 1.5 : 0; if (!x.hold) x.ring = null; }) }), ' Start on a still with a circle around the player'),
        on && x.ring ? [h('label', { class: 'ring-size' }, 'Size ', h('input', { type: 'range', min: 5, max: 30, value: Math.round((x.ring.r || R.RING) * 100), 'aria-label': 'Circle size', oninput: (e) => { x.ring.r = e.target.value / 100; paintOver(); }, onchange: keep })),
          ui.select([1, 1.5, 2, 3].map((n) => ({ value: String(n), label: `${n} s` })), String(x.hold), (v) => pick0(() => { x.hold = +v; }), { 'aria-label': 'How long the still lasts' })] : null,
        on ? h('span', { class: x.ring ? 'muted' : 'ring-ask' }, x.ring ? 'Click the picture to move the circle.' : 'Click the player in the picture above.') : null,
        left && (!on || x.ring) ? h('button', { type: 'button', class: 'btn small', onclick: () => at(reel.items.indexOf(R.uncircled(reel).find((y) => y !== x)), 0, false) }, `Next to circle (${left} left)`) : null);
    }
    const pick0 = (fn) => { fn(); ready = false; d = 0; playing = false; changed(); };
    // A click on a clip that wants a circle, while it stands on its first picture, puts the circle there.
    function onStage(e) {
      const x = cur();
      if (!filmed() || !ready || !R.wantsRing(x)) return;
      const v = src.video;
      const b = over.getBoundingClientRect();
      const p = R.place(v.videoWidth, v.videoHeight, b.width, b.height);
      const [cx, cy] = [(e.clientX - b.left - p.x) / p.w, (e.clientY - b.top - p.y) / p.h];
      if (cx < 0 || cy < 0 || cx > 1 || cy > 1) return;
      if (playing || !(part().ring || d < 0.01)) return at(i, 0, false);
      x.ring = { x: Math.round(cx * 1000) / 1000, y: Math.round(cy * 1000) / 1000, r: (x.ring && x.ring.r) || (reel.items.find((y) => y.ring) || { ring: {} }).ring.r || R.RING };
      changed(false);
    }

    const drop = () => ui.confirm(`Delete ${reel.name}?`, 'The film and tags stay. Videos you saved stay too.', 'Delete reel', async () => { await R.remove(reel.id); VB.app.go('#/reels'); VB.app.render(); });

    root.append(h('div', { class: 'reel' },
      h('div', { class: 'reel-main' }, h('div', { class: 'reel-stage', onclick: onStage }, src.box, over, busy, cover), h('div', { class: 'reel-bar' }, playBtn, track, time), edit),
      h('div', { class: 'reel-side' }, h('div', { class: 'sec-head' }, h('h2', {}, reel.name), note), rows,
        h('div', { class: 'reel-foot' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!reel.title, onchange: (e) => { reel.title = e.target.checked; ready = false; if (!reel.title && i < 0) i = 0; if (reel.title) { i = -1; d = 0; } changed(); } }), ' Start with a title card'),
          h('button', { type: 'button', class: 'linkbtn', onclick: () => { const n = Math.max(0, i + 1); reel.items.splice(n, 0, R.card('New part')); i = n; d = 0; ready = false; changed(); } }, 'Add a card'),
          h('button', { type: 'button', class: 'linkbtn', onclick: () => drop() }, 'Delete reel')))));
    paintTrack();
    at(i, 0, false);

    const record = () => { stop(); return VB.views.saveReel(reel, { src, starting() { turn++; ready = false; }, closed() { if (root.isConnected) at(i, 0, false); } }); }; // while it is written, the preview lets go of the film and the 3D view

    function onKey(e) {
      if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|BUTTON|A)$/.test(e.target.tagName)) return;
      const k = { ' ': toggle, ArrowUp: () => i > (reel.title ? -1 : 0) && at(i - 1, 0), ArrowDown: () => i + 1 < reel.items.length && at(i + 1, 0) }[e.key];
      if (k) { e.preventDefault(); k(); }
    }
    document.addEventListener('keydown', onKey);
    return () => { turn++; playing = false; cancelAnimationFrame(raf); document.removeEventListener('keydown', onKey); src.close(); };
  };
})();
