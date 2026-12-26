/*
 * Practice replay: a camera at the net, and a screen that plays everything some seconds late. Players hit, turn around and watch
 * themselves. Nobody has to press anything; one key keeps the rep on screen to look at again or put beside another.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store, lens } = VB;
  const PRESETS = [10, 15, 20];
  const [SHORT, LONG] = [2, 180];
  const [BEFORE, AFTER] = [6, 2]; // seconds of a rep around the moment on screen when the key went down
  const FILM = 'repfilm:';

  const prefs = () => ({ delay: 12, mirror: false, path: true, camera: null, ...(store.kv.practice || {}) });
  const setPrefs = (p) => store.setKV('practice', { ...prefs(), ...p });
  const all = () => store.kv.reps || [];
  const reps = () => all().filter((r) => r.wsId === VB.app.ws().id).sort((a, b) => b.at - a.at);
  const saveReps = (list) => store.setKV('reps', list);
  const clampDelay = (v) => Math.max(SHORT, Math.min(LONG, Math.round(v)));
  const secs = (n) => (n >= 60 ? `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}` : `${n} s`);

  /* ---------- saved reps ---------- */
  // Reps are not a match: they stay out of every report. The players here only need something shaped like one.
  const holder = () => ({ id: 'practice', title: 'Practice', videos: all().map((r) => ({ id: r.id, name: 'this rep' })), camera: 'end' });
  const nameOf = (num) => { const t = VB.app.home(); const p = num && t && t.roster.find((x) => x.num === num); return num ? `#${num}${p && p.name ? ' ' + p.name : ''}` : ''; };
  const top = (r) => Math.max(0, ...(r.paths || []).map((p) => p.mph || 0));
  const when = (r) => new Date(r.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  const day = (r) => new Date(r.at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  const facts = (r) => [when(r), top(r) ? `fastest ball ${Math.round(top(r))} mph` : ''].filter(Boolean).join(' · ');
  const film = async (r) => { const b = store.kv[FILM + r.id]; if (b) await VB.media.attach(r.id, { file: b }); return !!b; };
  // A rep as the compare view takes a clip.
  function rowOf(r, m) {
    const row = { m, a: { id: r.id, videoId: r.id, t: r.hit, contactFix: r.fix || 0, num: r.num || '', team: 'A' }, paths: r.paths, group: nameOf(r.num) || 'No number', label: `${day(r)}, ${facts(r)}`, say: [nameOf(r.num) || 'Rep', `${day(r)}, ${facts(r)}`], result: '' };
    row.moved = () => { r.fix = row.a.contactFix; saveReps(all()); };
    return row;
  }
  async function compare(r) {
    const list = reps();
    if (list.length < 2) return ui.toast('Save another rep first, then put the two side by side.');
    await Promise.all(list.map(film));
    const m = holder();
    const rows = list.map((x) => rowOf(x, m));
    VB.compare(rows[list.indexOf(r)], rows);
  }
  async function watch(r) {
    if (!(await film(r))) return ui.toast('The film of this rep is gone from this browser.');
    const m = holder();
    let show = prefs().path;
    const player = VB.Player({ scope: 'clip', bare: true, modes: [{ value: 'loop', label: 'Loop' }, { value: 'stop', label: 'Stop at the end' }], onprev: () => go(1), onnext: () => go(-1) });
    const paint = VB.trail.layer(player, () => (show ? r.paths : []));
    const head = h('h2');
    const line = h('span', { class: 'muted' });
    const sw = h('label', { class: 'switch' }, h('input', { type: 'checkbox', role: 'switch', checked: show, onchange: (e) => { show = e.target.checked; paint(); } }), h('i'), h('span', {}, 'Ball path'));
    const btn = (label, fn) => h('button', { type: 'button', class: 'btn dark', onclick: fn }, label);
    async function go(d) {
      const list = reps();
      const x = list[list.indexOf(r) + d];
      if (!x || !(await film(x))) return false;
      r = x; open();
      return true;
    }
    function open() {
      head.textContent = nameOf(r.num) || 'Rep';
      line.textContent = facts(r);
      sw.hidden = !(r.paths || []).length;
      player.cue({ match: m, video: m.videos.find((v) => v.id === r.id), start: 0, end: r.secs }, true);
    }
    const root = h('dialog', { class: 'watch rep-watch', 'aria-label': 'Saved rep' },
      h('div', { class: 'watch-head' }, head, line, h('span', { class: 'grow' }), sw, btn('Compare', () => { player.video.pause(); compare(r); }), btn('Save as video', () => { player.video.pause(); save(r); }),
        h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      player.el);
    const key = (e) => {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT)$/.test(e.target.tagName)) return;
      const f = { ' ': player.toggle, ',': () => player.step(-1), '.': () => player.step(1), ArrowLeft: () => player.step(-1), ArrowRight: () => player.step(1), ArrowUp: () => go(1), ArrowDown: () => go(-1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1) }[e.key];
      if (f && !(e.target.tagName === 'BUTTON' && e.key === ' ')) { e.preventDefault(); f(); }
    };
    function close() { document.removeEventListener('keydown', key); player.destroy(); root.close(); root.remove(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.addEventListener('keydown', key);
    document.body.append(root);
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    open();
  }

  /* An MP4 of the rep: as filmed, or with the path drawn into the picture. */
  function save(r) {
    const name = `Rep ${[nameOf(r.num).replace('#', ''), new Date(r.at).toISOString().slice(0, 10), when(r).replace(/[^\w]+/g, '.')].filter(Boolean).join(' ')}`.replace(/[^\w .-]+/g, '').trim();
    const blob = store.kv[FILM + r.id];
    if (!blob) return ui.toast('The film of this rep is gone from this browser.');
    const has = (r.paths || []).length;
    if (!has) return ui.download(`${name}.mp4`, blob);
    ui.modal('Save this rep', h('p', {}, 'With the ball path drawn into the picture, or just as it was filmed?'), [
      { label: 'As filmed', run: () => { ui.download(`${name}.mp4`, blob); } },
      { label: 'With the path', kind: 'primary', run: () => { drawn(r, blob, `${name} path.mp4`); } }]);
  }
  async function drawn(r, blob, name) {
    const v = h('video', { muted: true, playsinline: true });
    const url = URL.createObjectURL(blob);
    const line = h('p', { role: 'status' }, 'Starting');
    let quit = false;
    const dlg = ui.modal('Drawing the path', line, [{ label: 'Cancel', run() {} }], { onclose: () => { quit = true; } });
    try {
      v.src = url;
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('This browser cannot play the rep back.')); });
      const c = h('canvas', { width: v.videoWidth & ~1, height: v.videoHeight & ~1 });
      const g = c.getContext('2d');
      const rec = await VB.recorder.open(c);
      try {
        const n = Math.floor(Math.min(r.secs, v.duration) * rec.FPS);
        for (let i = 0; i < n && !quit; i++) {
          const t = i / rec.FPS;
          v.currentTime = t + 0.001;
          await new Promise((ok) => { v.onseeked = ok; });
          g.drawImage(v, 0, 0, c.width, c.height);
          VB.trail.draw(g, c.width, c.height, r.paths, t);
          rec.add(t);
          await rec.room();
          line.textContent = `${Math.round(((i + 1) / n) * 100)}%`;
        }
        if (!quit) ui.download(name, (await rec.done()).blob);
      } finally { rec.close(); }
      dlg.close();
    } catch (e) { if (!quit) line.textContent = e.message; } finally { URL.revokeObjectURL(url); }
  }
  async function forget(ids) {
    await saveReps(all().filter((r) => !ids.includes(r.id)));
    for (const id of ids) await store.dropKV(FILM + id);
  }
  function askNumber(r, done) {
    const input = h('input', { value: r.num || '', inputmode: 'numeric', maxlength: 3, 'aria-label': 'Jersey number', placeholder: 'Jersey number' });
    ui.modal('Whose rep is this?', h('div', { class: 'form' }, input), [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: async () => { r.num = input.value.replace(/\D/g, '') || null; await saveReps(all()); done(); } }]);
  }

  /* ---------- the page ---------- */
  VB.views.practice = function practice(root) {
    const ok = VB.late.can();
    const drill = VB.views.practice.drill || null; // what the next count is made for, from the set tracker's next drill
    VB.views.practice.drill = null;
    let delay = prefs().delay;
    const custom = h('input', { type: 'number', min: SHORT, max: LONG, value: String(delay), 'aria-label': 'Seconds late', onchange: () => { pick(+custom.value || delay); } });
    const box = h('span');
    const pick = (v) => { delay = clampDelay(v); setPrefs({ delay }); paint(); };
    const paint = () => { custom.value = delay; ui.swap(box, ui.segmented(PRESETS.map((n) => ({ value: n, label: `${n} s` })), delay, pick, 'How late')); };
    paint();
    root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Practice replay')),
      h('p', { class: 'lede' }, 'Point a camera or this laptop at the net. The screen plays everything a few seconds late, so players hit, turn around and watch themselves.'),
      ok ? h('section', { class: 'late-start' },
        h('div', { class: 'late-set' }, h('span', { class: 'mini-label' }, 'How late'), box, h('label', { class: 'late-custom' }, custom, 'seconds')),
        h('button', { type: 'button', class: 'btn primary', onclick: () => live(delay, list) }, 'Start the camera'),
        h('p', { class: 'muted small' }, 'The browser asks to use the camera. The picture stays on this computer, and only reps you save are kept.'),
        h('div', { class: 'late-count' }, h('div', {}, h('strong', {}, 'Setting drill?'), h('p', { class: 'muted small' }, 'Count makes and misses while they set, with the target drawn over the picture.', drill ? ` The next count uses the drill you planned${drill.num ? ` for ${(drill.setters || [drill.num]).map((n) => '#' + n).join(', ')}` : ''}.` : '')),
          h('button', { type: 'button', class: 'btn', onclick: () => live(delay, list, { count: true, drill }) }, 'Count sets live'), h('button', { type: 'button', class: 'btn', 'aria-haspopup': 'menu', onclick: (e) => tryIt(e.currentTarget) }, 'Try it with a film')))
        : h('section', { class: 'late-start' }, h('p', {}, 'This needs Chrome or Edge on a computer with a camera. This browser cannot hold and replay a live picture.')));
    // A film in place of the camera, to see how it works before going to the gym.
    async function film_(got) {
      const known = VB.aimbook.clips().concat(VB.aimbook.samples()).flatMap(VB.aimbook.films).find((f) => f.video.name === got.name && (f.video.court || [])[0]);
      live(delay, list, { count: true, drill, from: { url: got.url, camera: known && known.camera, court: known && structuredClone(known.video.court[0]) } });
    }
    function tryIt(at) {
      const own = async () => { const [g] = await VB.media.pick(false); if (g) film_({ name: g.file.name, url: URL.createObjectURL(g.file) }); };
      if (location.protocol === 'file:') return ui.modal('Try it with a film', h('p', {}, 'Choose a clip of setting practice and it plays as if it were the camera. The sample films are in the app’s own folder, under sample, and come with their court lines.'), [{ label: 'Cancel', run() {} }, { label: 'Choose a film', kind: 'primary', run: () => { own(); } }]);
      ui.menu(at, [...VB.SAMPLE_SETS.clips.map((c) => ({ label: `The sample, ${c.sets.length} sets from ${c.camera === 'side' ? 'beside the net' : 'the end line'}`, run: () => film_({ name: c.video.name, url: c.video.src }) })), '-', { label: 'Choose a film', run: own }]);
    }
    if (ok && VB.views.practice.next === 'count') setTimeout(() => live(delay, list, { count: true, drill }));
    VB.views.practice.next = null;
    const shelf = h('section');
    root.append(shelf);
    function list() {
      const mine = reps();
      if (!mine.length) return ui.swap(shelf, h('h2', {}, 'Saved reps'), h('p', { class: 'muted' }, 'None yet. While the camera runs, press S when a rep is on the screen.'));
      const days = new Map();
      for (const r of mine) days.set(day(r), [...(days.get(day(r)) || []), r]);
      const mb = mine.reduce((n, r) => n + (r.size || 0), 0) / 1e6;
      ui.swap(shelf, [...days].map(([d, rs]) => h('div', { class: 'rep-day' },
        h('div', { class: 'sec-head' }, h('h2', {}, d), h('button', { type: 'button', class: 'btn small', onclick: () => ui.confirm(`Delete ${ui.count(rs.length, 'rep')} from ${d}?`, 'Their film goes too. This cannot be undone.', 'Delete', async () => { await forget(rs.map((r) => r.id)); list(); }) }, 'Delete the day')),
        h('div', { class: 'reps' }, rs.map((r) => h('article', { class: 'rep' },
          h('button', { type: 'button', class: 'rep-pic', 'aria-label': `Play ${nameOf(r.num) || 'rep'}, ${when(r)}`, onclick: () => watch(r) }, h('img', { src: r.poster, alt: '' }), top(r) ? h('span', { class: 'rep-mph' }, `${Math.round(top(r))} mph`) : null),
          h('div', { class: 'rep-line' }, h('div', { class: 'rep-who' }, h('strong', {}, nameOf(r.num) || 'No number'), h('span', { class: 'muted small' }, when(r))),
            h('button', { type: 'button', class: 'btn small', onclick: () => compare(r) }, 'Compare'),
            h('button', { type: 'button', class: 'btn small icon-only', 'aria-label': 'More for this rep', 'aria-haspopup': 'menu', onclick: (e) => ui.menu(e.currentTarget, [{ label: r.num ? 'Change the number' : 'Add a number', run: () => askNumber(r, list) }, { label: 'Save as video', run: () => save(r) }, '-', { label: 'Delete', run: async () => { await forget([r.id]); list(); } }]) }, ui.icon('more')))))))),
      h('p', { class: 'muted small' }, `${ui.count(mine.length, 'rep')}, ${mb < 1 ? 'under 1' : Math.round(mb)} MB, kept in this browser. Backups do not hold them: save one as a video to keep it elsewhere. Speeds are worked out from the picture. They are averages over the flight, so they read lower than a radar gun.`));
    }
    list();
  };

  /* ---------- the screen by the net ---------- */
  // from: { file, url, court, camera } of a film to use in place of the camera. count: open the set count straight away.
  async function live(delay, done, { from = null, count: first = false, drill = null } = {}) {
    let P = prefs();
    let stream = null;
    let late = null;
    let finder = null;
    let paths = [];
    let typed = '';
    let busy = false;
    let quiet = 0;
    let lock = null;
    let count = 0;
    const cam = h('video', { muted: true, playsinline: true, autoplay: true, loop: !!from, class: 'late-cam' });
    cam.muted = true;
    const canvas = h('canvas', { class: 'late-view' });
    const big = h('div', { class: 'late-wait', role: 'status' });
    const flash = h('div', { class: 'late-flash', role: 'status', hidden: true });
    const badge = h('div', { class: 'late-badge' });
    const stage = h('div', { class: 'stage late-stage' }, cam, canvas, big, badge, flash);
    const bar = h('div', { class: 'playbar late-bar' });
    const root = h('dialog', { class: 'watch late', 'aria-label': 'Practice replay' }, stage, bar);

    /* court lines for this camera, for the speed */
    const court = from ? { camera: from.camera || 'side', c: from.court || null } : store.kv.practiceCourt || { camera: 'end', c: null };
    const spot = { id: 'practice-camera', videos: [{ id: 'cam', court: court.c ? [court.c] : [] }], camera: court.camera };
    const box = () => { const [W, H, w, k] = [stage.clientWidth, stage.clientHeight, cam.videoWidth || 16, cam.videoHeight || 9]; const f = Math.min(W / w, H / k); return { x: (W - w * f) / 2, y: (H - k * f) / 2, w: w * f, h: k * f }; };
    const floor = VB.floor({ stage, video: cam, box, bar, watch() {}, at: { match: spot, video: spot.videos[0] }, ready: true }, {
      on: { lines: false }, save: () => { court.c = spot.videos[0].court[0]; court.camera = spot.camera; if (!from) store.setKV('practiceCourt', { camera: court.camera, c: court.c }); tell(); counter.aimed(); },
      ondone: () => { root.classList.remove('setting'); cam.play().catch(() => {}); paint(); counter.place(); },
    });
    const counter = VB.aimlive({ stage, root, box, drill, late: () => late, finder: () => finder, size: () => late && late.size, court: () => court, lines, say: (t) => say(t), changed: () => paint(),
      closed: async (clip) => { close(); VB.views.settracker.at = clip.id; VB.app.go('settracker'); } });
    const lined = () => !!court.c;
    function tell() { if (finder && late && late.size) { const ok = finder.court(court.c, court.camera, ...late.size); if (court.c && !ok) ui.toast('The court lines do not fit this camera. Set them again for the speed.'); } }
    function lines() {
      const go = (camera) => { spot.camera = camera; if (camera !== court.camera) spot.videos[0].court = []; root.classList.add('setting'); floor.setup(); };
      ui.modal('Court lines', h('div', {}, h('p', {}, 'Click the corners and lines of the court and the top of the net once. Then the app knows where the ball is, for its speed and for counting sets. The camera has to stay where it is.'), h('p', {}, 'Where does the camera stand?')),
        [{ label: 'Beside the net', run: () => { go('side'); } }, { label: 'Behind the end line', kind: 'primary', run: () => { go('end'); } }]);
    }

    function setDelay(v) {
      delay = clampDelay(v);
      if (late) late.delay = delay;
      P = { ...P, delay };
      setPrefs({ delay });
      paint();
    }
    const say = (text) => { flash.textContent = text; flash.hidden = false; clearTimeout(say.t); say.t = setTimeout(() => { flash.hidden = true; }, 2200); };
    async function keep() {
      if (!late || busy) return;
      const t = late.shown;
      if (t == null) return say('Nothing to save yet');
      busy = true;
      const num = typed || null;
      const pic = document.createElement('canvas');
      pic.width = 400; pic.height = Math.round((400 * canvas.height) / canvas.width);
      pic.getContext('2d').drawImage(canvas, 0, 0, pic.width, pic.height);
      say('Saving');
      try {
        const got = await late.clip(t - BEFORE, t + AFTER);
        if (!got) throw new Error('That moment is gone already.');
        const here = paths.filter((p) => p.t1 > got.start && p.t0 < got.start + got.secs).map((p) => ({ t0: p.t0 - got.start, t1: p.t1 - got.start, mph: p.mph, p: p.p.map(([a, x, y]) => [Math.round((a - got.start) * 1000) / 1000, Math.round(x * 1e4) / 1e4, Math.round(y * 1e4) / 1e4]) }));
        // Contact, to line two reps up: where the last hard ball before the key started, or else about when the key went down.
        const hard = here.filter((p) => p.mph >= VB.trail.HARD && p.t0 > 0.2 && p.t0 < t - got.start + 0.3).pop();
        const r = { id: store.uid(), wsId: VB.app.ws().id, at: Date.now(), num, secs: Math.round(got.secs * 100) / 100, hit: Math.round((hard ? hard.t0 : Math.max(0, t - got.start - 0.6)) * 1000) / 1000, paths: here, size: got.blob.size, poster: pic.toDataURL('image/jpeg', 0.72) };
        await store.setKV(FILM + r.id, got.blob);
        await saveReps([...all(), r]);
        count++;
        say(`Saved${num ? ` for ${nameOf(num)}` : ''}${hard ? `, ${Math.round(hard.mph)} mph` : ''}`);
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      } catch (e) { say(e.name === 'QuotaExceededError' ? 'No room left in this browser. Delete some reps first.' : `Not saved. ${e.message}`); } finally { busy = false; paint(); }
    }

    /* ---------- the bar, which goes away when nobody touches the mouse ---------- */
    let cams = [];
    const b = (label, fn, o = {}) => h('button', { type: 'button', class: 'btn dark ' + (o.cls || ''), 'aria-pressed': o.on == null ? null : String(o.on), title: o.title || null, 'aria-label': o.name || null, onclick: (e) => { fn(); if (e.detail) e.currentTarget.blur(); } }, label);
    function paint() {
      stage.classList.toggle('mirrored', !!P.mirror);
      const custom = h('input', { type: 'number', min: SHORT, max: LONG, value: String(delay), 'aria-label': 'Seconds late', onchange: (e) => { setDelay(+e.target.value || delay); } });
      ui.swap(bar, h('span', { class: 'mini-label' }, 'Late by'), ui.segmented(PRESETS.map((n) => ({ value: n, label: String(n) })), delay, setDelay, 'Seconds late'), custom, h('span', { class: 'mini-label' }, 'seconds'),
        h('span', { class: 'grow' }),
        counter.counting ? counter.bar(b) : b('Count sets', () => (counter.panel ? counter.shut() : counter.open()), { on: counter.panel, title: 'Count makes and misses while they set' }),
        cams.length > 1 && !from && !counter.counting ? ui.select(cams.map((c, i) => ({ value: c.deviceId, label: c.label || `Camera ${i + 1}` })), P.camera || (stream && stream.getVideoTracks()[0].getSettings().deviceId) || '', (v) => { P.camera = v; setPrefs({ camera: v }); start(); }, { class: 'dark', 'aria-label': 'Camera' }) : null,
        b('Mirror', () => { P.mirror = !P.mirror; setPrefs({ mirror: P.mirror }); paint(); }, { on: !!P.mirror }),
        b('Ball path', () => { P.path = !P.path; setPrefs({ path: P.path }); paint(); }, { on: !!P.path }),
        counter.counting ? null : b(lined() ? 'Court lines' : 'Set up speed', lines, { title: 'Click the court lines once so the app can work out speeds and count sets' }),
        b(ui.icon('full'), full, { cls: 'icon-only', name: 'Full screen (F)', title: 'Full screen (F)' }),
        b(['Save this rep ', h('kbd', {}, 'S')], keep, { cls: 'primary' }),
        b(ui.icon('x'), () => close(), { cls: 'icon-only', name: 'Stop the camera', title: 'Stop the camera' }));
      ui.swap(badge, h('span', {}, `${from ? 'A film, ' : ''}${secs(delay)} late`), typed ? h('strong', {}, nameOf(typed)) : null, count ? h('span', {}, `${count} saved`) : null);
    }
    const full = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen().catch(() => {}));
    function stir() { root.classList.remove('quiet'); clearTimeout(quiet); quiet = setTimeout(() => { if (!counter.panel) if (!bar.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') root.classList.add('quiet'); }, 4000); }
    function key(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || e.metaKey || e.ctrlKey || e.altKey || floor.editing || /^(INPUT|SELECT)$/.test(e.target.tagName)) return;
      if (/^\d$/.test(e.key)) { typed = (typed + e.key).slice(-2); clearTimeout(key.t); e.preventDefault(); return paint(); }
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const f = { s: keep, ' ': keep, ArrowRight: () => setDelay(delay + 1), ArrowLeft: () => setDelay(delay - 1), f: full, m: () => { P.mirror = !P.mirror; setPrefs({ mirror: P.mirror }); paint(); }, p: () => { P.path = !P.path; setPrefs({ path: P.path }); paint(); }, Backspace: () => { typed = ''; paint(); } }[k] || counter.key(k);
      if (!f || (k === ' ' && e.target.tagName === 'BUTTON') || (e.repeat && !k.startsWith('Arrow'))) return;
      e.preventDefault();
      f();
    }

    /* ---------- the camera ---------- */
    let clock = 0;
    function count_() {
      const w = late ? late.wait : delay;
      big.hidden = !late || w <= 0.05;
      root.classList.toggle('waiting', !big.hidden);
      if (!big.hidden) ui.swap(big, h('strong', {}, String(Math.ceil(w))), h('span', {}, 'seconds until the replay starts. This is the live picture, to aim the camera.'));
    }
    const drop = () => { if (late) late.stop(); if (finder) finder.stop(); late = finder = null; if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; paths = []; };
    let turn = 0;
    async function start() {
      const mine = ++turn;
      if (counter.counting) counter.finish(); // another camera, another count
      drop();
      big.hidden = false;
      ui.swap(big, h('span', {}, from ? 'Opening the film.' : 'Waiting for the camera. The browser may ask first.'));
      try {
        const want = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
        let got;
        if (from) {
          cam.src = from.url;
          await new Promise((yes, no) => { cam.onloadeddata = yes; cam.onerror = () => no(new Error('This browser cannot play that film.')); });
          await cam.play();
          got = cam.captureStream();
        } else try { got = await navigator.mediaDevices.getUserMedia({ audio: false, video: P.camera ? { ...want, deviceId: { exact: P.camera } } : { ...want, facingMode: { ideal: 'environment' } } }); } catch (e) {
          if (!P.camera || e.name === 'NotAllowedError') throw e;
          P.camera = null; // that one is not plugged in today
          got = await navigator.mediaDevices.getUserMedia({ audio: false, video: want });
        }
        if (mine !== turn || !root.isConnected) return got.getTracks().forEach((t) => t.stop());
        stream = got;
        stream.getVideoTracks()[0].addEventListener('ended', () => { if (stream === got) lost('The camera went away. Plug it in and start again.'); });
        if (!from) { cam.srcObject = stream; await cam.play().catch(() => {}); }
        finder = VB.trail.finder({ keep: LONG + 20, onpaths: (list) => { paths = list; } });
        late = VB.late.open({ stream, video: cam, canvas, delay, onframe: (f, t) => finder && finder.see(f, t), onsize: () => { tell(); paint(); counter.aimed(); }, ondraw: (g, w, k, t) => { if (P.path) VB.trail.draw(g, w, k, counter.counting ? paths.map((p) => ({ ...p, mph: null })) : paths, t, { flip: !!P.mirror }); counter.drawn(t); }, onerror: (e) => lost(e.message) });
        cams = from ? [] : (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        paint(); stir();
        if (first) { first = false; counter.open(); }
      } catch (e) {
        lost({ NotAllowedError: 'The browser was not allowed to use the camera. Allow it in the address bar, then start again.', NotFoundError: 'No camera found on this computer.', NotReadableError: 'Another program is using the camera. Close it there, then start again.' }[e.name] || e.message);
      }
    }
    function lost(text) {
      if (counter.counting) counter.finish();
      drop();
      root.classList.remove('waiting');
      big.hidden = false;
      ui.swap(big, h('span', {}, text), h('button', { type: 'button', class: 'btn primary', onclick: start }, 'Try again'));
    }
    const awake = async () => { try { if (navigator.wakeLock && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch (e) { /* the screen may go dark by itself */ } };
    function close() {
      turn++;
      if (counter.counting) counter.finish({ ask: false }).then((c) => { if (c) ui.toast('The count is saved in the set tracker.'); done(); });
      still.disconnect();
      clearInterval(clock); clearTimeout(quiet); clearTimeout(say.t);
      document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', awake);
      floor.destroy();
      drop();
      cam.srcObject = null;
      if (from) { cam.removeAttribute('src'); cam.load(); }
      if (lock) lock.release().catch(() => {});
      if (document.fullscreenElement) document.exitFullscreen();
      if (root.open) root.close();
      root.remove();
      done();
    }
    root.addEventListener('cancel', (e) => { e.preventDefault(); if (floor.editing) floor.cancel(); else if (counter.panel) counter.shut(); else close(); });
    const still = new ResizeObserver(() => counter.place());
    still.observe(stage);
    root.addEventListener('pointermove', stir);
    document.addEventListener('keydown', key);
    document.addEventListener('visibilitychange', awake);
    addEventListener('hashchange', () => { if (root.isConnected) close(); }, { once: true });
    document.body.append(root);
    paint();
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    clock = setInterval(count_, 200);
    awake();
    await start();
    VB.views.practice.now = { get late() { return late; }, get paths() { return paths; }, close, setDelay, keep, counter };
  }
})();
