/*
 * One clip of setting practice: court lines, the target, reading the film, then the count over the film like a shot tracker, with every
 * call open to correction. A clip can have a second film from another spot; both are read and each set is placed from the two together.
 * The maths is in js/core/aim.js, the reading in js/sees.js, what is kept in js/aimbook.js, the shared parts in js/aimform.js.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const A = VB.aim;
  const B = VB.aimbook;
  const F = VB.aimform;
  const { NAMES, MIX, mark, say, facts, nameOf } = B;
  const btn = F.btn;
  const seen = new Map(); // film id -> what read() gave, so lines and targets can change without reading again
  const LEAD = 0.9; // seconds of film before a set
  const TAIL = 1.1; // and after it came down
  const SPOT = { side: 'Beside the net', end: 'End line' };

  function open(clip, { closed, at = null } = {}) {
    clip = structuredClone(clip);
    const loose = B.isSample(clip.id) && VB.app.ws().id !== clip.wsId; // looked at from a workspace it does not belong to: nothing is kept
    const holder = { id: 'aim', title: 'Set tracker', videos: B.films(clip).map((f) => f.video), camera: clip.camera };
    let eye = 0; // which film is on the screen
    let state = clip.read ? 'count' : 'setup'; // setup, read, count
    let edit = !clip.read; // the target editor is open
    let job = null;
    let share = 0;
    let error = '';
    let rows = [];
    let rounds = [];
    let on = null; // the set picked in the list
    let only = 'all';
    let clean = true; // skip the time between sets
    let pin = null; // lining two films up by hand: { one: the moment on the first film }

    const film = () => (eye ? clip.second : clip);
    const sync = () => (clip.second && clip.second.sync) || null;
    const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'sets', label: 'Only the sets' }, { value: 'on', label: 'The whole film' }], onprev: () => hop(-1), onnext: () => hop(1), onloaded: () => { place(); paint(); },
      floor: { on: { lines: false }, first: () => ['cl', 'cr', 'tl', 'tr', ...(holder.camera === 'side' ? ['n3l', 'n3r', 'f3l', 'f3r'] : ['n3l', 'n3r', 'nl', 'nr'])], save: () => { film().camera = holder.camera; lined(); }, ondone: () => { root.classList.remove('lining'); paint(); } } });
    const { video: v, stage } = player;
    v.muted = true;
    // Times are on the first film's clock, whichever film is on the screen.
    const clock = () => (eye && sync() ? A.first(v.currentTime, sync()) : v.currentTime);
    const goTo = (t) => player.seek(Math.max(0, eye && sync() ? A.second(t, sync()) : t));
    const mode = player.bar.querySelector('select');
    mode.addEventListener('change', () => { clean = mode.value === 'sets'; });
    const svg = s('svg', { class: 'aim-over', 'aria-hidden': 'true' });
    const score = h('div', { class: 'aim-score', role: 'status', hidden: true });
    const shout = h('div', { class: 'aim-shout', hidden: true });
    stage.append(svg, score, shout);
    const side = h('div', { class: 'watch-side aim-side' });
    const line = h('span', { class: 'muted' });
    const root = h('dialog', { class: 'watch aiming', 'aria-label': 'Set tracker' },
      h('div', { class: 'watch-head' }, h('h2', {}, 'Set tracker'), line, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      h('div', { class: 'watch-body' }, player.el, side));

    const put = async () => { if (!loose) await B.keep(clip); };
    const aspect = () => (v.videoWidth || 16) / (v.videoHeight || 9);
    const courtOf = (f) => (f.video.court || [])[0] || null;
    const court = () => courtOf(film());
    const ofSide = (f = film()) => f.camera === 'side';
    const ready = () => B.films(clip).every((f) => seen.has(f.video.id));

    /* the camera, for drawing over the film */
    let lensed = { key: '' };
    function lens() {
      const c = court();
      const key = JSON.stringify([eye, c && c.marks, c && c.netH, film().camera, Math.round(aspect() * 1e3)]);
      if (lensed.key !== key) { const q = c && VB.lens.pose(c.marks, film().camera, c.netH, aspect()); lensed = { key, q, P: q && VB.lens.matrix(q, 1000 * aspect(), 1000) }; }
      return lensed;
    }
    function cam() {
      const { P } = lens();
      if (!P) return null;
      const k = player.box().h / 1000;
      return (o) => { const [X, Y, Z] = VB.track.place(P, ...A.back(o, ofSide(), half())); return Z > 0.3 ? [X * k, Y * k] : null; };
    }
    // The half the setter is on: found while reading, or picked, or for now the one the camera stands nearer to.
    const half = () => film().half || (ofSide() && lens().q && lens().q.p[0] < 0 ? -1 : 1);

    const drill = F.drill(clip, { loose, told: reach, flip: () => (film().half || court() ? () => { film().half = -half(); put(); paint(); if (clip.read && ready()) fit(true); } : null),
      on: { who: () => { put(); recount(); }, kind: () => { put(); if (ready() && clip.read) fit(); else recount(); }, plan: () => paint(), aim: () => recount(), again: () => { panel(); paint(); } } });

    function place() {
      const b = player.box();
      Object.assign(svg.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
      svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
      Object.assign(score.style, { left: b.x + 14 + 'px', top: b.y + 14 + 'px' });
      Object.assign(shout.style, { left: b.x + b.w / 2 + 'px', top: b.y + b.h * 0.13 + 'px' });
    }

    /* target, arc and count over the film as it stands */
    let last = '';
    function paint() {
      if (!root.isConnected) return;
      place();
      const t = clock();
      const apart = eye && !sync(); // two films that are not lined up: nothing of the first belongs on the second
      const to = !player.ready || player.floor.editing || state === 'read' ? null : cam();
      const now = state === 'count' && !apart ? rows.filter((r) => r.r && t >= r.set.p[0][0] - 0.02 && t <= r.t + 1.3).pop() : null;
      const ahead = state === 'count' ? rows.find((r) => r.t > t) : null;
      const aim = edit ? drill.T : (now || ahead || rows[rows.length - 1] || drill).T;
      svg.replaceChildren(...(to ? F.scene(to, { aim, now, t }) : []));
      const count = state === 'count' && player.ready;
      score.hidden = !count;
      if (count) {
        const past = rows.filter((r) => r.t <= t + 0.01);
        const soon = ahead && (!past.length || ahead.set.t0 - t < 2.5) ? ahead : past[past.length - 1];
        const up = soon ? soon.num : '';
        const { left, real } = clocked(t, past, soon);
        const n = A.tally(past);
        const key = [n.n, n.make, n.close, up, rows.length, left == null ? '' : Math.ceil(left)].join();
        if (key !== last) {
          const grew = last && n.make > +last.split(',')[1];
          last = key;
          ui.swap(score, F.score(clip, past, B.roundsOf(clip, past, real), { up, grew, left }));
        }
      }
      const hot = now && t >= now.t && t < now.t + 1.2 ? now : null;
      shout.hidden = !hot;
      if (hot && shout.dataset.id !== hot.set.id + hot.call) { shout.dataset.id = hot.set.id + hot.call; shout.className = `aim-shout ${hot.call}`; ui.swap(shout, h('strong', {}, NAMES[hot.call]), h('span', {}, [hot.call === 'make' ? '' : say(hot), ...facts(hot)].filter(Boolean).join(' · ')), clip.game && B.closing(clip.game, hot) ? h('b', {}, B.closing(clip.game, hot)) : null); }
      if (state === 'count' && !v.paused && now && now !== on) pick(now, false);
      // Between sets there is nothing to see: go to just before the next one.
      if (state === 'count' && clean && !apart && !v.paused && !v.seeking && rows.length) {
        const in_ = rows.find((r) => t < r.t + TAIL);
        const start = in_ ? Math.max(0, in_.set.t0 - LEAD) : null;
        if (start != null && t < start - 0.4 && !rows.some((r) => t < r.t + TAIL && t >= r.set.t0 - LEAD)) goTo(start);
        else if (!in_ && t > rows[rows.length - 1].t + TAIL) v.pause();
      }
    }
    // Where the drill's clock stood at this moment of the film. A live count's film is cut, so it goes by the set that is on.
    function clocked(t, past, soon) {
      if (!B.timed(clip) || !soon) return { left: null, real: null };
      const real = t + soon.real - soon.set.t0;
      const c = [...rows].reverse().find((r) => r.clock.from <= real);
      const left = c ? c.clock.from + clip.game.n - real : 0;
      return { left: c && (left > 0 || soon.clock.from === c.clock.from) ? Math.max(0, left) : null, real };
    }
    player.watch(paint);
    new ResizeObserver(() => paint()).observe(stage);

    /* ---------- the panel ---------- */
    function lined() {
      put(); lensed = { key: '' };
      if (ready() && clip.read) fit(); else { if (clip.read && state === 'count') error = 'The court lines changed. Read the film again to place the sets with the new ones.'; panel(); paint(); }
    }
    function lines(camera) {
      const f = film();
      holder.camera = camera;
      if (camera !== f.camera) { f.video.court = []; f.camera = camera; delete f.half; }
      root.classList.add('lining');
      player.floor.setup();
    }
    // Court lines of another clip can be used again when the camera stood on the same spot.
    const others = () => B.clips().filter((c) => c.id !== clip.id).flatMap((c) => B.films(c).filter(courtOf).map((f) => ({ name: c.name, f }))).filter((o) => !clip.second || o.f.camera === film().camera);

    /* two films */
    const eyes = () => (clip.second ? h('div', { class: 'segmented aim-eyes', role: 'group', 'aria-label': 'Which camera' }, [clip, clip.second].map((f, i) => h('button', { type: 'button', class: eye === i ? 'on' : '', 'aria-pressed': String(eye === i), title: `${f.video.name || ''} (C)`, onclick: () => look(i) }, `Camera ${i + 1}`, h('small', {}, SPOT[f.camera])))) : null);
    async function look(i) {
      if (!clip.second || i === eye || state === 'read' || player.floor.editing) return;
      const t = clock();
      const going = !v.paused;
      eye = i;
      holder.camera = film().camera;
      lensed = { key: '' };
      const ok = await player.load(holder, film().video);
      if (!root.isConnected) return;
      if (ok && (sync() || !i)) goTo(t);
      recount(); panel(); paint();
      if (ok && going) player.play();
    }
    async function addSecond() {
      v.pause();
      const [g] = await VB.media.pick(false);
      if (!g || !root.isConnected) return;
      const video = VB.media.toVideo(g);
      if (video.name === clip.video.name && video.size === clip.video.size) return ui.toast('That is the film this clip has already. Choose the one from the other camera.');
      await VB.media.attach(video.id, g);
      clip.second = { video, camera: clip.camera === 'side' ? 'end' : 'side' };
      holder.videos = B.films(clip).map((f) => f.video);
      const near = others()[0];
      state = 'setup'; error = '';
      await put();
      await look(1);
      if (near && !court()) panel();
    }
    async function takeOut() {
      const gone = clip.second;
      await look(0);
      delete clip.second;
      holder.videos = [clip.video];
      await put();
      await store.delHandle(gone.video.id);
      if (seen.has(clip.video.id) && clip.read) await fit(); else { state = clip.read ? 'count' : 'setup'; recount(); panel(); }
    }
    function twoFilms() {
      const c = clip.second;
      if (!c) return null;
      const q = c.sync;
      const doubt = !q || (!q.hand && (q.pairs < 3 || q.pairs < q.rival + 2));
      if (pin) return h('section', { class: 'aim-step' }, h('h3', {}, 'Line the films up'), h('p', {}, pin.one == null ? 'On camera 1, stop where a ball leaves the setter’s hands. Step picture by picture with , and .' : 'Now find the same moment of the same set on camera 2.'), h('div', { class: 'aim-row' }, btn('This is the moment', async () => {
        if (pin.one == null) { pin.one = v.currentTime; await look(1); panel(); return; }
        const near = v.currentTime - pin.one;
        pin = null; c.near = near;
        if (ready()) await fit(); else { c.sync = { off: near, rate: 0, pairs: 0, rival: 0, hand: true }; await put(); recount(); panel(); }
      }, 'primary'), btn('Cancel', () => { pin = null; panel(); })));
      const both = (clip.sets || []).filter((x) => x.eyes === 2 && !x.out).length;
      return h('section', { class: 'aim-step' }, h('h3', {}, 'Two cameras'),
        h('p', { class: doubt ? 'aim-warn' : 'small muted' }, !q ? 'The two films could not be lined up, so this is camera 1 alone. Point at the same moment in both.' : doubt ? `Only ${ui.count(q.pairs, 'set')} line up between the films. Switch cameras during a set to check that they show the same moment.` : `The films were lined up from ${ui.count(q.pairs, 'set')} both cameras saw. ${both ? `${ui.count(both, 'set')} ${both === 1 ? 'is' : 'are'} placed from the two together.` : ''}`),
        h('div', { class: 'aim-row' }, btn('Line up by hand', async () => { v.pause(); await look(0); pin = {}; panel(); }, 'dark small'), btn('Take camera 2 out', takeOut, 'dark small')));
    }

    function stepLines() {
      const c = court();
      const near = others()[0];
      const f = film();
      return h('section', { class: 'aim-step' + (c ? ' done' : '') }, h('h3', {}, clip.second ? `1. Court lines, camera ${eye + 1}` : '1. Court lines'),
        c ? h('p', {}, 'Set. The camera has to stay where it is for the whole clip.') : h('p', {}, 'Click a few points of the court and the top of the net, so the app knows where the ball is in the gym. Where did the camera stand?'),
        h('div', { class: 'aim-row' }, c ? btn('Fix the lines', () => lines(f.camera), 'dark small') : [btn('Beside the net', () => lines('side'), eye && f.camera !== 'side' ? 'dark' : 'primary'), btn('Behind the end line', () => lines('end'), eye && f.camera === 'end' ? 'primary' : 'dark')]),
        !c && near ? h('div', { class: 'aim-row' }, btn(`Same spot as ${near.name}`, () => { f.camera = holder.camera = near.f.camera; f.video.court = structuredClone(near.f.video.court); if (near.f.half) f.half = near.f.half; lined(); })) : null,
        !c ? h('p', { class: 'small muted' }, 'Beside the net is best for tight or off. Behind the end line is best for inside or outside. The camera has to see the net, the lines and the top of the arc.') : null,
        c && !clip.second ? h('div', { class: 'aim-row' }, btn([ui.icon('plus', 14), 'Add a second camera'], addSecond, 'dark small')) : null,
        clip.second ? h('div', { class: 'aim-row' }, [clip, clip.second].some((x) => !courtOf(x)) && c ? btn(`Now camera ${eye ? 1 : 2}`, () => look(eye ? 0 : 1), 'primary') : null, btn('Take camera 2 out', takeOut, 'dark small')) : c ? h('p', { class: 'small muted' }, 'A film of the same drill from the other spot makes the calls surer, most of all for quick sets.') : null);
    }
    let known = { key: '' };
    function sight() {
      if (!player.ready) return null;
      const T = drill.T;
      const list = B.films(clip).filter(courtOf);
      if (!list.length) return null;
      const key = JSON.stringify([list.map((f) => [courtOf(f).marks, courtOf(f).netH, f.camera, f.half]), half(), T]);
      if (known.key !== key) {
        const [w, k] = [Math.round(Math.sqrt(768 * 432 * aspect())), Math.round(Math.sqrt((768 * 432) / aspect()))];
        const all = list.map((f) => { const cams = A.cameras(courtOf(f), f.camera, w, k); return cams && A.sight(cams, ofSide(f), f === film() ? half() : f.half || 1, T); }).filter(Boolean);
        const join = (q) => 1 / Math.sqrt(all.reduce((n, x) => n + 1 / x[q] ** 2, 0));
        known = { key, q: all.length ? { sx: join('sx'), sd: join('sd') } : null, many: all.length > 1 };
      }
      return known;
    }
    function reach() { const k = court() ? sight() : null; return k ? F.reach(k.q, drill.T, k.many) : null; }

    function panel() {
      line.textContent = clip.name + (B.isSample(clip.id) ? ' · Computer-made sample, not real film' : '');
      if (state === 'read') {
        const bar = h('i', { style: { width: Math.round(share * 100) + '%' } });
        return ui.swap(side, h('section', { class: 'aim-step' }, h('h3', {}, 'Looking for sets'), h('div', { class: 'scan-bar' }, bar), h('p', { role: 'status' }, `${Math.round(share * 100)}%`), h('p', { class: 'small muted' }, `The ${clip.second ? 'films are' : 'film is'} read on this computer. Keep this open.`), h('div', { class: 'aim-row' }, btn('Stop', () => { if (job) job.stop(); }))));
      }
      const c = court();
      const missing = B.films(clip).findIndex((f) => !courtOf(f));
      if (state === 'setup') {
        return ui.swap(side, error ? h('p', { class: 'aim-warn', role: 'alert' }, error) : null, eyes(), stepLines(), h('section', { class: 'aim-step' }, h('h3', {}, '2. The drill and the target'), drill.who(), c ? drill.editor() : null),
          h('section', { class: 'aim-step' }, h('h3', {}, '3. Find the sets'), h('div', { class: 'aim-row' }, btn(clip.second ? 'Read both films' : 'Read the clip', () => read(), 'primary', { disabled: missing >= 0 || !player.ready })), h('p', { class: 'small muted' }, missing < 0 ? 'Works for film at normal speed, not slow motion.' : clip.second ? `Set the court lines of camera ${missing + 1} first.` : 'Set the court lines first.')));
      }
      const foot = h('div', { class: 'aim-foot' });
      ui.swap(side, error ? h('p', { class: 'aim-warn', role: 'alert' }, error) : null, eyes(), twoFilms(),
        h('section', { class: 'aim-step' }, drill.folded(), h('div', { class: 'aim-row' }, btn(edit ? 'Close the target' : 'Change the target', () => { edit = !edit; drill.fresh(); panel(); paint(); }, 'dark small', { 'aria-expanded': String(edit) }), btn('Fix the lines', () => lines(film().camera), 'dark small'), btn('Read again', () => read(), 'dark small'), clip.second ? null : btn('Add a second camera', addSecond, 'dark small')), edit ? drill.editor() : null), foot);
      lower();
    }
    // The count and the list, apart from what is above them, so moving the target is not cut off by its own effect.
    function lower() {
      const foot = side.querySelector('.aim-foot');
      if (!foot) return;
      const n = A.tally(rows);
      const check = rows.filter((r) => r.check);
      if (only === 'check' && !check.length) only = 'all';
      const shown = only === 'check' ? check : only === 'all' ? rows : rows.filter((r) => r.call === only);
      const tab = (id, label, k) => h('button', { type: 'button', class: 'aim-tab' + (only === id ? ' on' : ''), 'aria-pressed': String(only === id), onclick: () => { only = id; lower(); } }, id !== 'all' && id !== 'check' ? mark(id, 13) : null, label, h('b', {}, String(k)));
      ui.swap(foot, clip.game && rounds.length ? h('section', { class: 'aim-step' }, h('h3', {}, B.gameName(clip.game)), h('ol', { class: 'aim-rounds' }, B.results(rounds).map((o) => h('li', { class: o.done ? 'won' : '' }, h('button', { type: 'button', onclick: () => { const r = rows.find((x) => x.play && x.play.round === o); if (r) pick(r, true); } }, h('b', {}, [o.match ? '' : nameOf(o.num), rounds.some((q) => q.no > 1) ? (o.match ? `Match ${o.match.no}` : `Round ${o.no}`) : o.match ? 'The match' : ''].filter(Boolean).join(', ') || 'This setter'), h('span', {}, o.done ? B.ending(clip.game, o) : `Not finished: ${B.standing(clip.game, o)}`)))))) : null,
      rows.length ? h('div', { class: 'aim-tabs', role: 'group', 'aria-label': 'Which sets to list' }, tab('all', 'All', n.n), tab('make', 'Makes', n.make), tab('close', 'Close', n.close), tab('miss', 'Misses', n.miss), check.length ? tab('check', 'To check', check.length) : null)
        : h('p', { class: 'aim-warn' }, 'No sets found. Check that the court lines sit on the court, that the target is where the sets went, and that the film is not in slow motion. The ball also has to stand out from what is behind it. You can still count by hand below.'),
      only === 'check' ? h('p', { class: 'small muted' }, 'The ball came down too near an edge to be sure, or was taken out of the air early. Watch these and say what they were.') : null,
      h('ol', { class: 'aim-list' }, shown.map(item)),
      h('section', { class: 'aim-step' }, h('h3', {}, 'Missed one?'), h('p', { class: 'small muted' }, 'Stop the film where the ball comes down and add it.'), h('div', { class: 'aim-row' }, A.CALLS.map((k) => btn([mark(k, 14), NAMES[k]], () => add(k), 'dark small', { 'aria-label': `Add a ${NAMES[k].toLowerCase()} here` })))),
      h('p', { class: 'small muted' }, 'Tested on computer-made film, not yet in real gyms. Watch a few sets against their calls before you trust the count.'));
      if (!edit) show(); // while the target is being moved, the panel stays where it is
    }
    const many = () => B.crew(clip).length > 1;
    const mixed = () => B.kinds(clip).length > 1 || Object.values(clip.hitters || {}).some((l) => l.length > 1);
    function item(r) {
      const i = rows.indexOf(r) + 1;
      const me = on && on.set.id === r.set.id;
      const who = [many() ? '#' + r.num : '', mixed() ? VB.setName(r.type) + (r.hit ? ` to #${r.hit}` : '') : '', r.r && r.r.early ? `taken ${r.r.early.toFixed(1)} s early` : '', clip.second && r.set.eyes === 1 ? 'one camera' : ''].filter(Boolean);
      const li = h('li', { class: 'aim-item' + (me ? ' on' : ''), 'data-id': r.set.id },
        h('button', { type: 'button', class: 'aim-go', onclick: () => { pick(r, true); } }, h('span', { class: 'aim-n' }, String(i)), mark(r.call), h('span', { class: 'aim-what' }, h('strong', {}, NAMES[r.call], r.by && r.r ? h('small', {}, ' your call') : r.check ? h('small', { class: 'ask' }, ' check') : null), h('span', {}, [...(r.call === 'make' ? [] : [say(r)]), ...facts(r)].filter(Boolean).join(' · ')), who.length ? h('span', {}, who.join(' · ')) : null)),
        me ? h('div', { class: 'aim-fix' }, h('div', { class: 'aim-calls', role: 'group', 'aria-label': 'What was it?' }, A.CALLS.map((k, j) => h('button', { type: 'button', class: 'aim-call' + (r.call === k ? ' on' : ''), 'aria-pressed': String(r.call === k), title: `${NAMES[k]} (${j + 1})`, onclick: () => fix(r, k) }, mark(k, 13), NAMES[k]))),
          h('div', { class: 'aim-row' }, ui.select(F.typeList(clip).slice(0, -1), r.type, (x) => retype(r, x), { class: 'dark', 'aria-label': 'Kind of set' }), ui.select([{ value: '', label: 'No name' }, ...F.setters([r.num, ...B.crew(clip)])], r.num || '', (x) => person(r, 'num', x), { class: 'dark', 'aria-label': 'Setter' }), ui.select([{ value: '', label: 'Any hitter' }, ...F.hitters([r.hit, ...B.line(clip, r.type)])], r.hit || '', (x) => person(r, 'hit', x), { class: 'dark', 'aria-label': 'Hitter' }),
            btn(r.set.p ? 'Not a set' : 'Delete', () => out(r), 'dark small'))) : null);
      return li;
    }
    const show = () => { const li = side.querySelector('.aim-item.on'); if (li) li.scrollIntoView({ block: 'nearest' }); };
    function count() { if (state === 'count') ({ rows, rounds } = B.gameOf(clip)); else [rows, rounds] = [[], []]; }
    function recount() {
      count();
      if (on) on = rows.find((r) => r.set.id === on.set.id) || null;
      last = '';
      player.paintTicks(eye && !sync() ? [] : rows.map((r) => ({ t: eye ? A.second(r.t, sync()) : r.t, cls: 'aim-t ' + r.call })));
      lower(); paint();
    }
    function pick(r, go) {
      const was = on;
      on = r;
      for (const x of [was, r]) if (x) { const li = side.querySelector(`.aim-item[data-id="${x.set.id}"]`); const now = rows.find((q) => q.set.id === x.set.id); if (li && now) li.replaceWith(item(now)); }
      show();
      if (go) { goTo(r.set.t0 - LEAD); player.play(); }
    }
    function hop(d) {
      if (state !== 'count' || !rows.length) return false;
      const i = on ? rows.findIndex((r) => r.set.id === on.set.id) : rows.findIndex((r) => r.t > clock()) - (d > 0 ? 1 : 0);
      const r = rows[Math.max(0, Math.min(rows.length - 1, i + d))];
      if (r) pick(r, true);
      return !!r;
    }
    const setOf = (r) => clip.sets.find((x) => x.id === r.set.id);
    const done = async () => { await put(); recount(); };
    async function fix(r, call) { const x = setOf(r); if (x.p && r.r && r.r.call === call) delete x.call; else x.call = call; await done(); }
    async function retype(r, type) { const x = setOf(r); if (type === clip.type) delete x.type; else x.type = type; await done(); if (clip.type !== MIX) later(r, 'type', x.type, `The rest are ${VB.setName(type)} too`); }
    /* Somebody else set it, or hit it. Where people take turns, the turns go on from there; that also puts right a count that slipped by a ball. */
    async function person(r, key, num) {
      const x = setOf(r);
      const [line_, anchor] = key === 'num' ? [B.crew(clip), 'turn'] : [B.line(clip, r.type), 'line'];
      delete x[key]; delete x[anchor];
      if (line_.length > 1 && line_.includes(num)) {
        x[anchor] = num;
        await done();
        return ui.toast('The turns go on from here.', { label: 'Only this one', run: async () => { delete x[anchor]; x[key] = num; await done(); } });
      }
      if (num !== (line_[0] || '')) x[key] = num;
      await done();
      if (line_.length < 2) later(r, key, x[key], num ? `The rest are ${nameOf(num)} too` : 'The rest too');
    }
    // One change offered for every set after it, since setters rotate and drills change.
    function later(r, key, value, label) {
      const rest = clip.sets.filter((x) => x.t0 > r.set.t0 && !x.out);
      if (rest.length) ui.toast('Changed this set.', { label, run: async () => { for (const x of rest) if (value == null) delete x[key]; else x[key] = value; await done(); } });
    }
    async function out(r) {
      const x = setOf(r);
      if (x.p) x.out = true; else clip.sets = clip.sets.filter((q) => q !== x);
      on = null;
      await done();
      ui.toast(x.p ? 'Taken out of the count.' : 'Deleted.', { label: 'Undo', run: async () => { if (x.p) delete x.out; else clip.sets.push(x); await done(); } });
    }
    async function add(call) {
      if (eye && !sync()) return ui.toast('Line the two films up first, or go back to camera 1.');
      v.pause();
      const set = { id: store.uid(), t0: Math.round(clock() * 1000) / 1000, call };
      clip.sets = [...(clip.sets || []), set].sort((a, b) => a.t0 - b.t0);
      await done();
      const r = rows.find((q) => q.set.id === set.id);
      if (r) pick(r, false);
    }

    /* ---------- reading ---------- */
    async function read() {
      const films = B.films(clip);
      if (films.some((f) => !courtOf(f))) return;
      v.pause(); error = '';
      const files = [];
      for (const f of films) {
        const src = await VB.media.source(f.video);
        const file = await VB.media.file(f.video);
        if (!src.url && f !== film()) { await look(films.indexOf(f)); return ui.toast('Open this film first, then read them both.'); }
        if (!src.url) return;
        if (!file && location.protocol === 'file:') return ui.modal('Choose the film file', h('p', {}, `The browser does not let the app look into a film opened by its path. Choose ${f.video.name} itself and it works.`), [{ label: 'Cancel', run() {} }, { label: 'Choose the file', kind: 'primary', run: async () => { const [g] = await VB.media.pick(false); if (!g) return; await VB.media.attach(f.video.id, g); if (f === film()) await player.load(holder, f.video); read(); } }]);
        files.push([f, file, src.url]);
      }
      const before = state;
      state = 'read'; share = 0; panel(); paint();
      let told = -1;
      const part = (k) => (x) => { share = Math.min(0.97, ((k + x) / files.length) * 0.97); const p = Math.round(share * 100); if (p !== told && root.isConnected) { told = p; const i = side.querySelector('.scan-bar i'); if (i) { i.style.width = p + '%'; side.querySelector('[role=status]').textContent = p + '%'; } } };
      try {
        for (const [k, [f, file, url]] of files.entries()) {
          job = VB.sees.read(file, url, { onprogress: part(k) });
          const got = await job.done;
          if (!root.isConnected) return;
          seen.set(f.video.id, got);
        }
        await fit();
      } catch (e) {
        if (!root.isConnected) return;
        state = before;
        error = e.stopped ? '' : `The clip could not be read. ${e.message}`;
        panel(); paint();
      } finally { job = null; }
    }
    // Sets out of what was seen, with the court lines and the targets as they are now. told: the coach said which side of the net.
    let turn = 0;
    async function fit(told = false) {
      const mine = ++turn;
      const goals = B.allGoals(clip);
      const views = [];
      for (const [k, f] of B.films(clip).entries()) {
        const got = seen.get(f.video.id);
        const cams = A.cameras(courtOf(f), f.camera, got.w, got.h);
        if (!cams) throw new Error(`The court lines${clip.second ? ` of camera ${k + 1}` : ''} do not fit. Fix them and read again.`);
        const list = await VB.sees.flights(got, cams, ofSide(f));
        if (mine !== turn || !root.isConnected) return;
        const best = A.pickSets(list, ofSide(f), goals, told ? f.half || 0 : 0);
        if (best.list.length || !f.half) f.half = best.list.length ? best.half : f === film() ? half() : f.half;
        const all = list.map((x) => A.record(x, ofSide(f), f.half || 1, x.others, store.uid()));
        views.push({ all, picks: best.list.map((x) => all[list.indexOf(x)]) });
      }
      let sets = views[0].picks;
      if (clip.second) {
        const near = clip.second.near == null ? null : clip.second.near;
        let q = A.lineUp(views[0].picks, views[1].picks, near);
        if (!q && near != null) q = { off: near, rate: 0, pairs: 0, rival: 0 };
        if (q && near != null) q.hand = true;
        if (q) { clip.second.sync = q; sets = A.merge(views[0], views[1], q); } else delete clip.second.sync;
      }
      clip.sets = A.carry(sets, clip.sets || []);
      const first = !clip.read || state === 'read';
      clip.read = Date.now();
      await put();
      state = 'count'; edit = false; error = '';
      if (first) { on = null; only = 'all'; }
      drill.fresh();
      count();
      panel(); recount();
      if (first && rows.length) goTo(rows[0].set.t0 - LEAD);
    }

    function key(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT)$/.test(e.target.tagName) || player.floor.editing) return;
      const call = on && { 1: 'make', 2: 'close', 3: 'miss' }[e.key];
      const f = call ? () => fix(on, call) : { ' ': player.toggle, ',': () => player.step(-1), '.': () => player.step(1), ArrowLeft: () => player.skip(-2), ArrowRight: () => player.skip(2), ArrowUp: () => hop(-1), ArrowDown: () => hop(1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1), c: () => look(eye ? 0 : 1) }[e.key];
      if (f && !(e.target.tagName === 'BUTTON' && e.key === ' ')) { e.preventDefault(); f(); }
    }
    function close() {
      if (job) job.stop();
      document.removeEventListener('keydown', key);
      removeEventListener('hashchange', close);
      player.destroy();
      if (root.open) root.close();
      root.remove();
      if (closed) closed();
    }
    root.addEventListener('cancel', (e) => { e.preventDefault(); if (player.floor.editing) player.floor.cancel(); else close(); });
    document.addEventListener('keydown', key);
    addEventListener('hashchange', close);
    document.body.append(root);
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    count();
    panel();
    player.load(holder, clip.video).then((ok) => {
      if (!ok || !root.isConnected) return;
      recount(); if (state === 'setup') panel();
      const r = at && rows.find((x) => x.set.id === at);
      if (r) pick(r, true); else if (state === 'count' && rows.length) goTo(rows[0].set.t0 - LEAD);
    });
    return { root, player };
  }

  /* Films become clips, each with the people, sets, challenge and camera of the last one. */
  const same = (was) => (was ? { num: was.num || null, type: was.type, ...Object.fromEntries(['setters', 'every', 'kinds', 'hitters', 'game'].filter((k) => was[k] != null).map((k) => [k, structuredClone(was[k])])) } : { num: null, type: (B.types()[0] || { id: '4' }).id });
  async function make(got) {
    const was = B.clips()[0];
    const out = [];
    for (const g of got) {
      const video = VB.media.toVideo(g);
      await VB.media.attach(video.id, g);
      const date = g.file.lastModified || Date.now();
      out.push({ id: store.uid(), wsId: VB.app.ws().id, at: date, name: g.file.name.replace(/\.[^.]+$/, ''), video, camera: was ? was.camera : 'side', ...same(was), sets: [] });
    }
    if (out.length) await B.save({ clips: [...B.stored(), ...out] });
    return out;
  }

  VB.aimroom = { ...B, open, make, same };
})();
