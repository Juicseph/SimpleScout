/*
 * A second camera on the same match. The first film stays in charge: the tags, the clips and the drawings are timed on it, and the second
 * one is held to the same moment. The two are tied by moments the coach matched by eye (js/core/angles.js).
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const FRAME = 1 / 30;

  // offer: this is a place where a coach can add a second film, not only watch one.
  VB.angle = function angle(player, { offer = false, before, changed } = {}) {
    let view = 'first'; // or 'second', or 'both'
    let lining = false;
    let open = null; // id of the second film in the element
    let failed = false;
    let raf = 0;
    const A = VB.angles;
    const video = h('video', { playsinline: true, muted: true, preload: 'auto' });
    video.muted = true;
    const note = h('div', { class: 'cover', hidden: true });
    const stage = h('div', { class: 'stage' }, video, note);
    const foot = h('div', { class: 'angle-foot' });
    const pane = h('div', { class: 'pane2', 'aria-label': 'The second film' }, stage, foot);
    const button = h('button', { type: 'button', class: 'btn dark angle-btn', 'aria-haspopup': 'menu', hidden: true, onclick: (e) => { menu(e.currentTarget); if (e.detail) button.blur(); } }, 'Angle');

    const match = () => player.at && player.at.match;
    const mine = () => (player.at ? A.of(player.at.match, player.at.video.id) : null);
    const fit = () => { const a = mine(); return a && A.fit(a.pairs); };
    const save = () => store.put('matches', match());
    const nameOf = (a) => a.label || 'Second film';
    const goal = () => { const f = fit(); return f ? A.there(f, player.video.currentTime) : null; };

    function cover(title, text, action) {
      note.hidden = !title;
      note.replaceChildren(...(title ? [h('h3', {}, title), h('p', {}, text), action] : []).filter(Boolean));
    }
    async function load() {
      const a = mine();
      if (!a || open === a.id) return;
      open = a.id;
      failed = false;
      cover('Opening the second film', '');
      const s = await VB.media.source(a);
      if (open !== a.id) return;
      if (!s.url) {
        failed = true;
        return cover('Open the second film', `${a.name}. The browser needs your OK to open it again. The file stays on this computer.`,
          h('button', { type: 'button', class: 'btn primary', onclick: async () => { if (await VB.media.again(a)) { await save(); open = null; load(); } } }, 'Open film'));
      }
      video.src = s.url;
      video.load();
      cover('');
    }
    video.addEventListener('error', () => { if (!video.getAttribute('src')) return; failed = true; cover('This browser cannot play the second film', 'Some phone and camera files are HEVC. Convert it to MP4 (H.264) and add it again.'); });

    /* The second film is held to the first: a jump when it is far off, else a touch faster or slower. */
    function keep() {
      cancelAnimationFrame(raf);
      if (view === 'first' || lining || !mine()) return;
      load();
      const t = goal();
      if (t == null || failed || video.readyState < 1) return;
      if (t < 0 || t > video.duration) {
        video.pause();
        return cover(t < 0 ? 'Not filming yet' : 'This film has ended', t < 0 ? `The second film starts in ${ui.clock(-t)}.` : 'The first film goes on longer.');
      }
      cover('');
      const lead = player.video;
      const run = !lead.paused && !lead.seeking;
      const off = video.currentTime - t;
      if (!run) {
        if (!video.paused) video.pause();
        if (Math.abs(off) > FRAME / 3 && !video.seeking) video.currentTime = t;
        return;
      }
      if (Math.abs(off) > 0.35) { if (!video.seeking) video.currentTime = t; } else video.playbackRate = Math.max(0.0625, lead.playbackRate * (Math.abs(off) > 0.01 ? 1 - Math.max(-0.4, Math.min(0.4, off * 3)) : 1));
      if (video.paused) video.play().catch(() => {});
      raf = requestAnimationFrame(keep);
    }
    video.addEventListener('seeked', keep);
    video.addEventListener('loadedmetadata', () => { keep(); if (lining) lineUp(); });

    function paint() {
      const a = mine();
      button.hidden = !player.at || (!a && !offer);
      button.setAttribute('aria-pressed', String(view !== 'first'));
      const text = !a || view === 'first' ? 'Angle' : view === 'both' ? 'Both angles' : nameOf(a);
      button.classList.toggle('icon-only', offer); // the film room has less space
      button.title = a ? 'Camera angle (V)' : 'Add a second camera angle';
      if (offer) button.setAttribute('aria-label', a ? `Camera angle: ${view === 'first' ? 'first film' : text}` : button.title);
      button.replaceChildren(offer ? ui.icon('camera') : text);
      foot.replaceChildren(...(lining ? [] : [h('b', {}, a ? nameOf(a) : '')]));
    }
    function show(v) {
      const a = mine();
      if (v !== 'first' && (!a || !fit())) { if (a) lineUp(); return; }
      if (v !== 'first' && before) before();
      lining = false;
      view = v;
      player.el.classList.toggle('on-second', view === 'second');
      player.screens.classList.toggle('angled', view !== 'first');
      if (view === 'first') { cancelAnimationFrame(raf); video.pause(); pane.remove(); } else if (!pane.isConnected) player.screens.append(pane);
      paint();
      keep();
      if (changed) changed(view);
    }
    const next = () => { if (!mine() || !fit()) return false; show({ first: 'second', second: 'both', both: 'first' }[view]); return true; };

    /* ---- lining up ---- */
    let bar = null;
    function lineUp() {
      const a = mine();
      if (!a) return;
      if (before) before();
      if (!lining) {
        const t = goal(); // where the second film was, if it was lined up before
        view = 'both';
        lining = true;
        player.el.classList.remove('on-second');
        player.screens.classList.add('angled');
        if (!pane.isConnected) player.screens.append(pane);
        cancelAnimationFrame(raf);
        player.video.pause();
        video.pause();
        video.playbackRate = 1;
        load();
        if (t != null && video.readyState) video.currentTime = Math.max(0, t);
      }
      paint();
      const b = (text, label, fn, cls = 'btn dark icon-only') => h('button', { type: 'button', class: cls, 'aria-label': label, title: label, onclick: (e) => { fn(); if (e.detail) e.currentTarget.blur(); } }, text);
      const move = (s) => { video.pause(); video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + s)); };
      const range = h('input', { type: 'range', class: 'scrub', min: 0, max: video.duration || 1, step: 0.01, value: video.currentTime, 'aria-label': 'Position in the second film', oninput: (e) => { video.pause(); video.currentTime = +e.target.value; } });
      const clock = h('span', { class: 'time' }, ui.clock(video.currentTime));
      video.ontimeupdate = () => { clock.textContent = ui.clock(video.currentTime); if (!range.matches(':active')) range.value = video.currentTime; range.style.setProperty('--p', (video.currentTime / (video.duration || 1)) * 100 + '%'); };
      const f = fit();
      const n = (a.pairs || []).length;
      foot.replaceChildren(
        h('div', { class: 'angle-tools' }, b('−1 s', 'Back one second', () => move(-1), 'btn dark small'), b(ui.icon('back1'), 'Back one frame', () => move(-FRAME)), b(ui.icon('play'), 'Play or pause the second film', () => (video.paused ? video.play().catch(() => {}) : video.pause())),
          b(ui.icon('fwd1'), 'Forward one frame', () => move(FRAME)), b('+1 s', 'Forward one second', () => move(1), 'btn dark small'), range, clock));
      bar = h('div', { class: 'angle-line', role: 'group', 'aria-label': 'Line up the two films' },
        h('p', {}, h('b', {}, n ? 'Match another moment. ' : 'Stop both films on the same moment. '),
          n === 0 ? 'A server\'s contact or a ball hitting the floor works well. Then press Same moment.'
            : f.off ? 'The last two moments do not agree, so one of them is wrong. Match one of them again.'
              : n === 1 ? 'The films are lined up. For a long match, match a second moment near the end too, in case one camera\'s clock runs a little fast.' : 'Lined up from two moments.'),
        h('span', { class: 'grow' }),
        n ? h('button', { type: 'button', class: 'btn dark', onclick: () => { a.pairs = []; save(); lineUp(); } }, 'Start over') : null,
        h('button', { type: 'button', class: 'btn primary', onclick: async () => {
          if (video.readyState < 1) return ui.toast('Open the second film first.');
          a.pairs = A.add(a.pairs, round(player.video.currentTime), round(video.currentTime));
          await save();
          if (A.fit(a.pairs).off) return lineUp();
          stopLining();
          ui.toast('Films lined up. Play to check.');
        } }, 'Same moment'),
        h('button', { type: 'button', class: 'btn dark', onclick: stopLining }, n ? 'Done' : 'Cancel'));
      player.el.querySelectorAll('.angle-line').forEach((x) => x.remove());
      player.screens.before(bar);
    }
    const round = (t) => Math.round(t * 1000) / 1000;
    function stopLining() {
      if (bar) bar.remove();
      bar = null;
      video.ontimeupdate = null;
      video.pause();
      lining = false;
      view = 'first'; // so that show() starts from a clean slate
      show(fit() ? 'both' : 'first');
    }

    async function add() {
      if (!player.at) return ui.toast('Open the first film, then add the second one.');
      const { video: main } = player.at;
      const m = match();
      const [g] = await VB.media.pick(false);
      if (!g) return;
      if (main.name === g.file.name && main.size === g.file.size) return ui.toast('That is the film that is already open. Pick the one from the other camera.');
      const old = mine();
      const id = store.uid();
      const a = { id, of: main.id, name: g.file.name, label: m.camera === 'side' ? 'End line' : 'Sideline', pairs: [] };
      await VB.media.attach(id, g);
      if (old) await store.delHandle(old.id);
      m.angles = [...(m.angles || []).filter((x) => x !== old), a];
      await store.put('matches', m);
      open = null;
      lining = false;
      lineUp();
    }
    async function remove() {
      const a = mine();
      ui.confirm('Take off the second film?', 'The file stays on this computer. Tags and drawings are not touched.', 'Take off', async () => {
        const m = match();
        if (lining) stopLining();
        show('first');
        m.angles = m.angles.filter((x) => x !== a);
        await store.delHandle(a.id);
        await store.put('matches', m);
        open = null;
        paint();
      });
    }
    function menu(at) {
      const a = mine();
      if (!a) return add();
      const f = fit();
      const pick = (v, label) => ({ label, checked: view === v, run: () => show(v) });
      ui.menu(at, [...(f ? [pick('first', 'First film'), pick('second', nameOf(a)), pick('both', 'Both, in step')] : []),
        ...(offer ? [f ? '-' : null, { label: f ? 'Line up again' : 'Line up the two films', run: lineUp }, ...['Sideline', 'End line'].filter((x) => x !== a.label).map((x) => ({ label: `It was filmed from the ${x.toLowerCase()}`, run: async () => { a.label = x; await save(); paint(); } })), { label: 'Take off the second film', run: remove }] : [])].filter(Boolean));
    }

    stage.addEventListener('click', (e) => { if (e.target === video && !lining) player.toggle(); });
    player.watch(() => { paintIf(); keep(); });
    let last = null;
    // Another first film on screen: its own second film, or none.
    function paintIf() {
      const key = player.at && player.at.video.id;
      if (key === last) return;
      last = key;
      if (lining) stopLining();
      open = null;
      video.removeAttribute('src');
      if (view !== 'first' && !fit()) show('first'); else paint();
    }
    for (const k of ['play', 'pause', 'seeked', 'ratechange', 'loadedmetadata']) player.video.addEventListener(k, () => { paintIf(); keep(); });
    paint();
    return {
      button, add, next, show, home: () => { if (view === 'second') show('first'); }, video,
      get view() { return view; }, get has() { return !!mine(); }, get lining() { return lining; },
      destroy() { cancelAnimationFrame(raf); video.pause(); video.removeAttribute('src'); video.load(); pane.remove(); if (bar) bar.remove(); view = 'first'; },
    };
  };
})();
