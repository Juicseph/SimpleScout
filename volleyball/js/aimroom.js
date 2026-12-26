/*
 * One clip of setting practice: court lines, the target, reading the film, then the count over the film like a shot tracker, with every
 * call open to correction. The maths is in js/core/aim.js, the reading in js/sees.js, the page in js/views/aim.js.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const A = VB.aim;
  const FT = A.FT;
  const NAMES = { make: 'Make', close: 'Close', miss: 'Miss' };
  const seen = new Map(); // clip id -> what read() gave, so lines and targets can change without reading again
  const LEAD = 0.9; // seconds of film before a set
  const TAIL = 1.1; // and after it came down

  /* ---------- the records ---------- */
  const book = () => store.kv.aim || {};
  const save = (patch) => store.setKV('aim', { targets: {}, clips: [], ...book(), ...patch });
  const samples = () => (VB.SAMPLE_SETS ? VB.SAMPLE_SETS.clips : []);
  const isSample = (id) => samples().some((x) => x.id === id);
  const stored = () => book().clips || [];
  // The sample clips are there in the sample workspace until they are deleted. Once something on one is changed, the copy with the change counts.
  function clips(wsId = VB.app.ws().id) {
    const mine = stored().filter((c) => c.wsId === wsId);
    return [...mine, ...samples().filter((x) => x.wsId === wsId && !mine.some((c) => c.id === x.id) && !(book().gone || []).includes(x.id)).map((x) => structuredClone(x))].sort((a, b) => b.at - a.at);
  }
  const keep = (clip) => save({ clips: stored().some((c) => c.id === clip.id) ? stored().map((c) => (c.id === clip.id ? clip : c)) : [...stored(), clip] });
  async function drop(clip) {
    await save({ clips: stored().filter((c) => c.id !== clip.id), ...(isSample(clip.id) ? { gone: [...(book().gone || []), clip.id] } : {}) });
    await store.delHandle(clip.video.id);
    seen.delete(clip.id);
  }
  const types = () => VB.plays.callable(store.settings().setTypes);
  const MIX = 'mix'; // a clip with more than one kind of set: each one's kind is worked out
  const typeOf = (id) => types().find((t) => t.id === id) || { id, name: id, lane: 'left' };
  const targetOf = (id) => A.target(typeOf(id), book().targets);
  const setTarget = (id, t) => save({ targets: { ...(book().targets || {}), [id]: t } });
  const kindsOf = (clip) => { const l = types().filter((t) => !clip.kinds || clip.kinds.includes(t.id)); return l.length ? l : types(); };
  const goalsOf = (clip) => Object.fromEntries(kindsOf(clip).map((t) => [t.id, targetOf(t.id)]));
  const nameOf = (num) => { const t = VB.app.own(); const p = num && t && t.roster.find((x) => x.num === num); return num ? `#${num}${p && p.name ? ' ' + p.name : ''}` : ''; };

  /*
   * Every set of a clip that counts, in order: { clip, set, r (what read() makes of it), call, t (when it came down), type, num, by, why }.
   * A call by the coach stands whatever the target does.
   */
  function rowsOf(clip) {
    const goals = clip.type === MIX ? goalsOf(clip) : null;
    return (clip.sets || []).filter((x) => !x.out).map((set) => {
      const type = set.type || (goals ? A.guess(set, goals) || kindsOf(clip)[0].id : clip.type);
      const T = targetOf(type);
      const r = A.read(set, T);
      return { clip, set, r, T, call: set.call || (r ? r.call : 'miss'), t: r ? r.t : set.t0, type, num: set.num || clip.num || '', by: !!set.call, check: !set.call && !!r && r.sure < A.SURE, why: r ? A.why(r, T, typeOf(type).lane, set.p[0][1]) : [] };
    }).sort((a, b) => a.t - b.t);
  }
  const mph = (row) => (row.set.sp ? Math.round(row.set.sp * 2.23694) : null);
  const secs = (v) => (v == null ? '–' : `${v.toFixed(2)} s`);
  const say = (row) => (row.call === 'make' ? 'In the target' : row.why.length ? A.words(row.why) : row.r ? '' : 'Added by you');
  const facts = (row) => [row.r && row.r.sec != null ? `${secs(row.r.sec)}${row.r.time === 'fast' ? ' (fast)' : row.r.time === 'slow' ? ' (slow)' : ''}` : '', row.r ? `peak ${A.feet(row.r.peak)}${row.r.arc === 'low' ? ' (low)' : row.r.arc === 'high' ? ' (high)' : ''}` : '', mph(row) ? `${mph(row)} mph` : ''].filter(Boolean);
  // A call is a shape as well as a color.
  function mark(call, size = 16) {
    const g = s('svg', { viewBox: '-10 -10 20 20', width: size, height: size, class: `aim-mark ${call}`, 'aria-hidden': 'true' });
    g.append(shape(call));
    return g;
  }
  function shape(call, r = 7) {
    if (call === 'make') return s('circle', { r });
    if (call === 'close') return s('circle', { r: r - 1.2, class: 'ring' });
    return s('path', { d: `M${-r * 0.8} ${-r * 0.8}L${r * 0.8} ${r * 0.8}M${r * 0.8} ${-r * 0.8}L${-r * 0.8} ${r * 0.8}`, class: 'cross' });
  }

  /* ---------- the target, from above: drag it, or drag its corner ---------- */
  function board(type, onmove, ondone) {
    const [W, K] = [320, 32];
    const x = (v) => 16 + v * K;
    const y = (d) => 20 + d * K;
    const H = y(4.4);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'aim-board', role: 'img', 'aria-label': 'The target from above. The net is at the top.' });
    let T = targetOf(type);
    let drag = null;
    const snap = (v) => Math.round(v / (FT / 4)) * (FT / 4);
    function paint() {
      const [l, r, t, b] = [T.x - T.w / 2, T.x + T.w / 2, T.d - T.l / 2, T.d + T.l / 2];
      svg.replaceChildren(s('rect', { x: x(0), y: y(0), width: 9 * K, height: H - y(0), class: 'aim-floor' }), s('line', { x1: x(0), x2: x(9), y1: y(3), y2: y(3), class: 'aim-line' }),
        s('line', { x1: x(-0.3), x2: x(9.3), y1: y(0), y2: y(0), class: 'aim-net' }), ...[0, 9].map((v) => s('circle', { cx: x(v), cy: y(0), r: 4, class: 'aim-ant' })),
        s('text', { x: x(4.5), y: 12, class: 'aim-tick' }, 'Net'), s('text', { x: x(8.95), y: y(3) - 5, class: 'aim-tick end' }, '3-meter line'),
        s('rect', { x: x(l - T.near), y: Math.max(y(0), y(t - T.near)), width: (T.w + 2 * T.near) * K, height: y(b + T.near) - Math.max(y(0), y(t - T.near)), rx: 5, class: 'aim-near' }),
        s('rect', { x: x(l), y: y(t), width: T.w * K, height: T.l * K, rx: 3, class: 'aim-box' }), s('rect', { x: x(r) - 1, y: y(b) - 1, width: 11, height: 11, rx: 2, class: 'aim-grip' }));
    }
    const at = (e) => { const b = svg.getBoundingClientRect(); return [((e.clientX - b.left) * (W / b.width) - 16) / K, ((e.clientY - b.top) * (H / b.height) - 20) / K]; };
    svg.addEventListener('pointerdown', (e) => {
      const [u, v] = at(e);
      const [gu, gv] = [u - T.x - T.w / 2, v - T.d - T.l / 2]; // from the corner, where the grip hangs on the outside
      const size = gu > -0.08 && gv > -0.08 && Math.max(gu, gv) < 0.45;
      drag = { size, off: [T.x - u, T.d - v], grip: [gu, gv], from: [T.x - T.w / 2, T.d - T.l / 2] };
      if (!size && (Math.abs(u - T.x) > T.w / 2 + 0.3 || Math.abs(v - T.d) > T.l / 2 + 0.3)) drag.off = [0, 0]; // a click elsewhere brings it there
      svg.setPointerCapture(e.pointerId); e.preventDefault(); move(e);
    });
    function move(e) {
      if (!drag) return;
      const [u, v] = at(e);
      if (drag.size) {
        const [w, l] = [A.clamp(snap(u - drag.grip[0] - drag.from[0]), FT, 3), A.clamp(snap(v - drag.grip[1] - drag.from[1]), FT, 3)];
        T = { ...T, w, l, x: drag.from[0] + w / 2, d: drag.from[1] + l / 2 };
      } else T = { ...T, x: A.clamp(snap(u + drag.off[0]), 0, 9), d: A.clamp(snap(v + drag.off[1]), T.l / 2, 4) };
      paint(); onmove(T);
    }
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', () => { if (drag) { drag = null; ondone(T); } });
    paint();
    return { el: svg, set(t) { T = t; paint(); } };
  }

  /* ---------- the screen ---------- */
  function open(clip, { closed, at = null } = {}) {
    clip = structuredClone(clip);
    const loose = isSample(clip.id) && VB.app.ws().id !== clip.wsId; // looked at from a workspace it does not belong to: nothing is kept
    const holder = { id: 'aim', title: 'Set tracker', videos: [clip.video], camera: clip.camera };
    let state = clip.read ? 'count' : 'setup'; // setup, read, count
    let edit = !clip.read; // the target editor is open
    let shown = clip.type === MIX ? kindsOf(clip)[0].id : clip.type; // whose target is on the screen to change
    let T = targetOf(shown);
    let job = null;
    let share = 0;
    let error = '';
    let rows = [];
    let on = null; // the set picked in the list
    let only = 'all';
    let clean = true; // skip the time between sets

    const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'sets', label: 'Only the sets' }, { value: 'on', label: 'The whole film' }], onprev: () => hop(-1), onnext: () => hop(1), onloaded: () => { place(); paint(); },
      floor: { on: { lines: false }, first: () => ['cl', 'cr', 'tl', 'tr', ...(holder.camera === 'side' ? ['n3l', 'n3r', 'f3l', 'f3r'] : ['n3l', 'n3r', 'nl', 'nr'])], save: () => { clip.camera = holder.camera; lined(); }, ondone: () => { root.classList.remove('lining'); paint(); } } });
    const { video: v, stage } = player;
    v.muted = true;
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

    const put = async () => { if (!loose) await keep(clip); };
    const aspect = () => (v.videoWidth || 16) / (v.videoHeight || 9);
    const court = () => (clip.video.court || [])[0] || null;
    const ofSide = () => clip.camera === 'side';

    /* the camera, for drawing over the film */
    let lensed = { key: '' };
    function lens() {
      const c = court();
      const key = JSON.stringify([c && c.marks, c && c.netH, clip.camera, Math.round(aspect() * 1e3)]);
      if (lensed.key !== key) { const q = c && VB.lens.pose(c.marks, clip.camera, c.netH, aspect()); lensed = { key, q, P: q && VB.lens.matrix(q, 1000 * aspect(), 1000) }; }
      return lensed;
    }
    function cam() {
      const { P } = lens();
      if (!P) return null;
      const k = player.box().h / 1000;
      return (o) => { const [X, Y, Z] = VB.track.place(P, ...A.back(o, ofSide(), half())); return Z > 0.3 ? [X * k, Y * k] : null; };
    }
    // The half the setter is on: found while reading, or picked, or for now the one the camera stands nearer to.
    const half = () => clip.half || (ofSide() && lens().q && lens().q.p[0] < 0 ? -1 : 1);

    function place() {
      const b = player.box();
      Object.assign(svg.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
      svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
      Object.assign(score.style, { left: b.x + 14 + 'px', top: b.y + 14 + 'px' });
      Object.assign(shout.style, { left: b.x + b.w / 2 + 'px', top: b.y + b.h * 0.13 + 'px' });
    }
    const path = (pts, shut) => { const l = pts.filter(Boolean); return l.length > 1 && (!shut || l.length === pts.length) ? 'M' + l.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (shut ? 'Z' : '') : ''; };
    const slab = (X, D, w, l, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [X + (a * w) / 2, D + (b * l) / 2, z]);

    /* target, arc and count over the film as it stands */
    let last = '';
    function paint() {
      if (!root.isConnected) return;
      place();
      const t = v.currentTime;
      const to = !player.ready || player.floor.editing || state === 'read' ? null : cam();
      const now = state === 'count' ? rows.filter((r) => r.r && t >= r.set.p[0][0] - 0.02 && t <= r.t + 1.3).pop() : null;
      const aim = now && !edit ? now.T : T;
      const parts = [];
      if (to) {
        const top = slab(aim.x, aim.d, aim.w, aim.l, aim.h).map(to);
        const low = slab(aim.x, aim.d, aim.w, aim.l, 0).map(to);
        const done = now && t >= now.t;
        // A net hangs under the rim, so the target also shows to a camera at its own height.
        const [N, D] = [4, 0.42];
        const at = (i, k) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; const e = Math.floor(i / N) % 4; const f = (i % N) / N; const [a, b] = [0, 1].map((j) => c[e][j] + (c[(e + 1) % 4][j] - c[e][j]) * f); const n = 1 - 0.34 * k; return to([aim.x + (a * n * aim.w) / 2, aim.d + (b * n * aim.l) / 2, aim.h - D * k]); };
        const mesh = [];
        for (let i = 0; i < 4 * N; i++) mesh.push(path([at(i, 0), at(i + 1, 0.5), at(i, 1)]), path([at(i + 1, 0), at(i, 0.5), at(i + 1, 1)]));
        parts.push(s('path', { d: path(low, true), class: 'aim-shade' }), s('path', { d: mesh.join(''), class: `aim-mesh${done ? ' ' + now.call : ''}` }), ...top.map((p, i) => (p && low[i] ? s('line', { x1: p[0], y1: p[1], x2: low[i][0], y2: low[i][1], class: 'aim-post' }) : null)),
          s('path', { d: path(slab(aim.x, aim.d, aim.w + 2 * aim.near, aim.l + 2 * aim.near, aim.h).map(([a, b, c]) => to([a, Math.max(0, b), c])), true), class: 'aim-ring' }),
          s('path', { d: path(top, true), class: `aim-hoop${done ? ' ' + now.call : ''}` }));
        if (now) {
          const upto = now.set.p.filter((q) => q[0] <= Math.min(t, now.t));
          const next = now.set.p[upto.length];
          if (upto.length && next && t < now.t) { const a = upto[upto.length - 1]; const k = (t - a[0]) / (next[0] - a[0]); upto.push(a.map((x, j) => x + (next[j] - x) * k)); }
          if (done && now.r) upto.push([now.t, now.r.x, now.r.d, now.r.low ? now.r.peak : now.T.h]);
          const pts = upto.map((q) => to([q[1], q[2], q[3]]));
          parts.push(s('path', { d: path(pts), class: 'aim-arc back' }), s('path', { d: path(pts), class: `aim-arc${done ? ' ' + now.call : ''}` }));
          const e = pts[pts.length - 1];
          if (done && e) { const g = s('g', { class: `aim-mark ${now.call}`, transform: `translate(${e[0].toFixed(1)} ${e[1].toFixed(1)}) scale(1.5)` }); g.append(shape(now.call)); parts.push(g); }
        }
      }
      svg.replaceChildren(...parts.filter(Boolean));
      const count = state === 'count' && player.ready;
      score.hidden = !count;
      if (count) {
        const n = A.until(rows, t + 0.01);
        const key = [n.n, n.make, n.streak, rows.length, n.best].join();
        if (key !== last) {
          const grew = last && n.make > +last.split(',')[1];
          last = key;
          ui.swap(score, h('div', { class: 'aim-big' }, h('strong', { class: grew ? 'pop' : null }, String(n.make)), h('span', {}, `/ ${n.n}`)), h('div', { class: 'aim-small' }, h('b', {}, n.n ? VB.stats.pct(n.pct) : '–'), h('span', {}, `Streak ${n.streak}`), h('span', {}, `Best ${n.best}`)));
        }
      }
      const hot = now && t >= now.t && t < now.t + 1.2 ? now : null;
      shout.hidden = !hot;
      if (hot && shout.dataset.id !== hot.set.id + hot.call) { shout.dataset.id = hot.set.id + hot.call; shout.className = `aim-shout ${hot.call}`; ui.swap(shout, h('strong', {}, NAMES[hot.call]), h('span', {}, [hot.call === 'make' ? '' : say(hot), ...facts(hot)].filter(Boolean).join(' · '))); }
      if (state === 'count' && !v.paused && now && now !== on) pick(now, false);
      // Between sets there is nothing to see: go to just before the next one.
      if (state === 'count' && clean && !v.paused && !v.seeking && rows.length) {
        const in_ = rows.find((r) => t < r.t + TAIL);
        const start = in_ ? Math.max(0, in_.set.t0 - LEAD) : null;
        if (start != null && t < start - 0.4 && !rows.some((r) => t < r.t + TAIL && t >= r.set.t0 - LEAD)) player.seek(start);
        else if (!in_ && t > rows[rows.length - 1].t + TAIL) v.pause();
      }
    }
    player.watch(paint);
    new ResizeObserver(() => paint()).observe(stage);

    /* ---------- the panel ---------- */
    const btn = (label, fn, cls = 'dark', o = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick: fn, ...o }, label);
    function lined() {
      put(); lensed = { key: '' };
      if (seen.has(clip.id) && clip.read) fit(); else { if (clip.read) error = 'The court lines changed. Read the film again to place the sets with the new ones.'; panel(); paint(); }
    }
    function lines(camera) {
      holder.camera = camera;
      if (camera !== clip.camera) { clip.video.court = []; clip.camera = camera; }
      root.classList.add('lining');
      player.floor.setup();
    }
    const others = () => clips().filter((c) => c.id !== clip.id && (c.video.court || []).length);
    function stepLines() {
      const c = court();
      const near = others()[0];
      return h('section', { class: 'aim-step' + (c ? ' done' : '') }, h('h3', {}, '1. Court lines'),
        c ? h('p', {}, 'Set. The camera has to stay where it is for the whole clip.') : h('p', {}, 'Click a few points of the court and the top of the net, so the app knows where the ball is in the gym. Where did the camera stand?'),
        h('div', { class: 'aim-row' }, c ? btn('Fix the lines', () => lines(clip.camera), 'dark small') : [btn('Beside the net', () => lines('side'), 'primary'), btn('Behind the end line', () => lines('end'))]),
        !c && near ? h('div', { class: 'aim-row' }, btn(`Same spot as ${near.name}`, () => { clip.camera = holder.camera = near.camera; clip.video.court = structuredClone(near.video.court); lined(); })) : null,
        !c ? h('p', { class: 'small muted' }, 'Beside the net is best for tight or off. Behind the end line is best for inside or outside. The camera has to see the net, the lines and the top of the arc.') : null);
    }
    const opt = (from, to, step, text) => { const out = []; for (let k = from; k <= to + 1e-6; k += step) out.push({ value: String(Math.round(k * 1000) / 1000), label: text(k) }); return out; };
    const near = (list, v) => list.reduce((a, b) => (Math.abs(+b.value - v) < Math.abs(+a.value - v) ? b : a)).value;
    const drop_ = (label, list, value, fn) => h('label', { class: 'aim-field' }, h('span', {}, label), ui.select(list, near(list, value), (x) => fn(+x), { class: 'dark' }));
    const two = (label, unit, value, step, fn, tip) => {
      const box = (i) => h('input', { type: 'number', step, min: 0, value: value ? String(value[i]) : '', placeholder: 'any', 'aria-label': `${label}, ${i ? 'most' : 'least'}`, onchange: () => { const x = [a, b].map((q) => (q.value === '' ? null : +q.value)); fn(x.every((q) => q != null && q > 0) && x[0] < x[1] ? x : null, x.every((q) => q == null)); } });
      const [a, b] = [box(0), box(1)];
      return h('div', { class: 'aim-field' }, h('span', { title: tip || null }, label), h('span', { class: 'aim-two' }, a, 'to', b, unit));
    };
    let known = { key: '' };
    function sight() {
      const c = court();
      if (!c || !player.ready) return null;
      const key = JSON.stringify([c.marks, c.netH, clip.camera, half(), T]);
      if (known.key !== key) {
        const [w, k] = [Math.round(Math.sqrt(768 * 432 * aspect())), Math.round(Math.sqrt((768 * 432) / aspect()))];
        const cams = A.cameras(c, clip.camera, w, k);
        known = { key, q: cams && A.sight(cams, ofSide(), half(), T) };
      }
      return known.q;
    }
    function reach() {
      const q = sight();
      if (!q) return court() ? h('p', { class: 'aim-warn' }, 'This camera cannot see a set go to this target. Move the target, fix the court lines, or film from farther back.') : null;
      const [a, b] = [q.sx, q.sd].map((x) => x * 1.64);
      const rough = [a > T.w * 0.45 ? 'wider along the net' : '', b > T.l * 0.45 ? 'deeper off the net' : ''].filter(Boolean);
      return h('p', { class: rough.length ? 'aim-warn' : 'small muted' }, `From this camera a set here should be placed to within about ${A.inches(a)} along the net and ${A.inches(b)} off it.${rough.length ? ` That is rough for this target. Make it ${rough.join(' and ')}, or expect many calls to check.` : ''}`);
    }
    function editor() {
      const say_ = h('p', { class: 'small' });
      const told = h('div');
      const tell = () => { const right = T.x > 4.5; ui.swap(say_, `Middle of the target: ${A.feet(right ? 9 - T.x : T.x)} in from the ${right ? 'right' : 'left'} antenna, ${A.feet(T.d)} off the net.`); };
      let late = 0;
      const change = async (t) => { T = t; plan.set(t); tell(); paint(); clearTimeout(late); late = setTimeout(() => root.isConnected && ui.swap(told, reach()), 60); if (!loose) await setTarget(shown, t); recount(); };
      const plan = board(shown, (t) => { T = t; tell(); paint(); }, change);
      tell(); ui.swap(told, reach());
      const which = clip.type === MIX ? h('label', { class: 'aim-field' }, h('span', {}, 'Target for'), ui.select(typeList().filter((t) => kindsOf(clip).some((q) => q.id === t.value)), shown, (x) => { shown = x; T = targetOf(x); panel(); paint(); }, { class: 'dark' })) : null;
      return [which, h('p', { class: 'small muted' }, 'Left and right are as the setter’s team faces the net. Drag the box, or its corner to size it.'), plan.el, say_,
        h('div', { class: 'aim-fields' },
          drop_('Along the net', opt(FT, 3, FT / 2, (k) => A.feet(k)), T.w, (w) => change({ ...T, w })), drop_('Off the net', opt(FT, 3, FT / 2, (k) => A.feet(k)), T.l, (l) => change({ ...T, l, d: Math.max(T.d, l / 2) })),
          drop_('Height', opt(7 * FT, 11 * FT, FT / 4, (k) => A.feet(k)), T.h, (z) => change({ ...T, h: z })), drop_('Close is within', opt(FT / 2, 3 * FT, FT / 2, (k) => A.inches(k)), T.near, (n) => change({ ...T, near: n })),
          two('Time from the hands', 's', T.sec, 0.05, (x, none) => { if (x || none) change({ ...T, sec: x }); }), two('Top of the arc', 'ft', T.peak && T.peak.map((k) => Math.round((k / FT) * 10) / 10), 0.5, (x, none) => { if (x || none) change({ ...T, peak: x && x.map((k) => k * FT) }); })),
        h('p', { class: 'small muted' }, 'A make is a ball that comes down through the box. Time and height of the arc are scored on their own. Leave them empty for no goal.'),
        told, h('div', { class: 'aim-row' }, clip.half || court() ? btn('Other side of the net', () => { clip.half = -half(); put(); paint(); ui.swap(told, reach()); if (clip.read && seen.has(clip.id)) fit(); }, 'dark small') : null, btn('Usual target', () => change(A.usual(typeOf(shown))), 'dark small'))];
    }
    const setters = () => { const t = VB.app.own(); const list = ((t && t.roster) || []).slice().sort((a, b) => (b.pos === 'S') - (a.pos === 'S') || a.num - b.num); return [{ value: '', label: 'No name' }, ...list.map((p) => ({ value: p.num, label: `#${p.num}${p.name ? ' ' + p.name : ''}${p.pos === 'S' ? ', setter' : ''}` })), ...(clip.num && !list.some((p) => p.num === clip.num) ? [{ value: clip.num, label: '#' + clip.num }] : [])]; };
    const typeList = () => [...types(), ...(clip.type === MIX || types().some((t) => t.id === clip.type) ? [] : [typeOf(clip.type)])].map((t) => ({ value: t.id, label: `${VB.setName(t.id)}${t.name && t.name !== t.id ? ', ' + t.name.toLowerCase() : ''}` })).concat({ value: MIX, label: 'Mixed, by where they land' });
    // Which kinds the drill has: the fewer there are, the surer it is which one a set was.
    function kinds() {
      const on = kindsOf(clip).map((t) => t.id);
      return h('div', { class: 'aim-kinds', role: 'group', 'aria-label': 'Kinds of set in this drill' }, h('span', { class: 'small muted' }, 'In this drill:'), types().map((t) => h('button', { type: 'button', class: 'aim-tab' + (on.includes(t.id) ? ' on' : ''), 'aria-pressed': String(on.includes(t.id)), title: t.name, onclick: () => {
        const next = types().map((q) => q.id).filter((id) => (id === t.id ? !on.includes(id) : on.includes(id)));
        if (!next.length) return;
        clip.kinds = next; if (!next.includes(shown)) { shown = next[0]; T = targetOf(shown); }
        put(); if (seen.has(clip.id) && clip.read) fit(); else { recount(); panel(); }
      } }, t.id)));
    }
    function who() {
      return h('div', {}, h('div', { class: 'aim-fields' }, h('label', { class: 'aim-field' }, h('span', {}, 'Setter'), ui.select(setters(), clip.num || '', (x) => { clip.num = x || null; put(); recount(); }, { class: 'dark' })),
        h('label', { class: 'aim-field' }, h('span', {}, 'Set'), ui.select(typeList(), clip.type, (x) => { clip.type = x; shown = x === MIX ? kindsOf(clip)[0].id : x; T = targetOf(shown); put(); if (seen.has(clip.id) && clip.read) fit(); else { recount(); panel(); } }, { class: 'dark' }))), clip.type === MIX ? kinds() : null);
    }
    function panel() {
      line.textContent = clip.name + (isSample(clip.id) ? ' · Computer-made sample, not real film' : '');
      if (state === 'read') {
        const bar = h('i', { style: { width: Math.round(share * 100) + '%' } });
        return ui.swap(side, h('section', { class: 'aim-step' }, h('h3', {}, 'Looking for sets'), h('div', { class: 'scan-bar' }, bar), h('p', { role: 'status' }, `${Math.round(share * 100)}%`), h('p', { class: 'small muted' }, 'The film is read on this computer. Keep this open.'), h('div', { class: 'aim-row' }, btn('Stop', () => { if (job) job.stop(); }))));
      }
      const c = court();
      if (state === 'setup') {
        return ui.swap(side, error ? h('p', { class: 'aim-warn', role: 'alert' }, error) : null, stepLines(), h('section', { class: 'aim-step' }, h('h3', {}, '2. The target'), who(), c ? editor() : null),
          h('section', { class: 'aim-step' }, h('h3', {}, '3. Find the sets'), h('div', { class: 'aim-row' }, btn('Read the clip', read, 'primary', { disabled: !c || !player.ready })), h('p', { class: 'small muted' }, c ? 'Works for film at normal speed, not slow motion.' : 'Set the court lines first.')));
      }
      const foot = h('div', { class: 'aim-foot' });
      ui.swap(side, error ? h('p', { class: 'aim-warn', role: 'alert' }, error) : null,
        h('section', { class: 'aim-step' }, who(), h('div', { class: 'aim-row' }, btn(edit ? 'Close the target' : 'Change the target', () => { edit = !edit; T = targetOf(shown); panel(); paint(); }, 'dark small', { 'aria-expanded': String(edit) }), btn('Fix the lines', () => lines(clip.camera), 'dark small'), btn('Read again', () => read(), 'dark small')), edit ? editor() : null), foot);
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
      ui.swap(foot, rows.length ? h('div', { class: 'aim-tabs', role: 'group', 'aria-label': 'Which sets to list' }, tab('all', 'All', n.n), tab('make', 'Makes', n.make), tab('close', 'Close', n.close), tab('miss', 'Misses', n.miss), check.length ? tab('check', 'To check', check.length) : null)
        : h('p', { class: 'aim-warn' }, 'No sets found. Check that the court lines sit on the court, that the target is where the sets went, and that the film is not in slow motion. The ball also has to stand out from what is behind it. You can still count by hand below.'),
      only === 'check' ? h('p', { class: 'small muted' }, 'The ball came down too near an edge to be sure. Watch these and say what they were.') : null,
      h('ol', { class: 'aim-list' }, shown.map(item)),
      h('section', { class: 'aim-step' }, h('h3', {}, 'Missed one?'), h('p', { class: 'small muted' }, 'Stop the film where the ball comes down and add it.'), h('div', { class: 'aim-row' }, A.CALLS.map((k) => btn([mark(k, 14), NAMES[k]], () => add(k), 'dark small', { 'aria-label': `Add a ${NAMES[k].toLowerCase()} here` })))),
      h('p', { class: 'small muted' }, 'Tested on computer-made film, not yet in real gyms. Watch a few sets against their calls before you trust the count.'));
      if (!edit) show(); // while the target is being moved, the panel stays where it is
    }
    function item(r) {
      const i = rows.indexOf(r) + 1;
      const me = on && on.set.id === r.set.id;
      const li = h('li', { class: 'aim-item' + (me ? ' on' : ''), 'data-id': r.set.id },
        h('button', { type: 'button', class: 'aim-go', onclick: () => { pick(r, true); } }, h('span', { class: 'aim-n' }, String(i)), mark(r.call), h('span', { class: 'aim-what' }, h('strong', {}, NAMES[r.call], r.by && r.r ? h('small', {}, ' your call') : r.check ? h('small', { class: 'ask' }, ' check') : null), h('span', {}, r.call === 'make' ? facts(r).join(' · ') : [say(r), ...facts(r)].filter(Boolean).join(' · ')))),
        me ? h('div', { class: 'aim-fix' }, h('div', { class: 'aim-calls', role: 'group', 'aria-label': 'What was it?' }, A.CALLS.map((k, j) => h('button', { type: 'button', class: 'aim-call' + (r.call === k ? ' on' : ''), 'aria-pressed': String(r.call === k), title: `${NAMES[k]} (${j + 1})`, onclick: () => fix(r, k) }, mark(k, 13), NAMES[k]))),
          h('div', { class: 'aim-row' }, ui.select(typeList().slice(0, -1), r.type, (x) => retype(r, x), { class: 'dark', 'aria-label': 'Kind of set' }), ui.select(setters(), r.num || '', (x) => rename(r, x), { class: 'dark', 'aria-label': 'Setter' }),
            btn(r.set.p ? 'Not a set' : 'Delete', () => out(r), 'dark small'))) : null);
      return li;
    }
    const show = () => { const li = side.querySelector('.aim-item.on'); if (li) li.scrollIntoView({ block: 'nearest' }); };
    function recount() {
      rows = state === 'count' ? rowsOf(clip) : [];
      if (on) on = rows.find((r) => r.set.id === on.set.id) || null;
      last = '';
      player.paintTicks(rows.map((r) => ({ t: r.t, cls: 'aim-t ' + r.call })));
      lower(); paint();
    }
    function pick(r, go) {
      const was = on;
      on = r;
      for (const x of [was, r]) if (x) { const li = side.querySelector(`.aim-item[data-id="${x.set.id}"]`); const now = rows.find((q) => q.set.id === x.set.id); if (li && now) li.replaceWith(item(now)); }
      show();
      if (go) { player.seek(Math.max(0, r.set.t0 - LEAD)); player.play(); }
    }
    function hop(d) {
      if (state !== 'count' || !rows.length) return false;
      const i = on ? rows.findIndex((r) => r.set.id === on.set.id) : rows.findIndex((r) => r.t > v.currentTime) - (d > 0 ? 1 : 0);
      const r = rows[Math.max(0, Math.min(rows.length - 1, i + d))];
      if (r) pick(r, true);
      return !!r;
    }
    const setOf = (r) => clip.sets.find((x) => x.id === r.set.id);
    async function fix(r, call) { const x = setOf(r); if (x.p && r.r && r.r.call === call) delete x.call; else x.call = call; await put(); recount(); }
    async function retype(r, type) { const x = setOf(r); if (type === clip.type) delete x.type; else x.type = type; await put(); recount(); if (clip.type !== MIX) later(r, 'type', x.type, `The rest are ${VB.setName(type)} too`); }
    async function rename(r, num) { const x = setOf(r); if (num === (clip.num || '')) delete x.num; else x.num = num; await put(); recount(); later(r, 'num', x.num, num ? `The rest are ${nameOf(num)} too` : 'The rest too'); }
    // One change offered for every set after it, since setters rotate and drills change.
    function later(r, key, value, label) {
      const rest = clip.sets.filter((x) => x.t0 > r.set.t0 && !x.out);
      if (rest.length) ui.toast('Changed this set.', { label, run: async () => { for (const x of rest) if (value == null) delete x[key]; else x[key] = value; await put(); recount(); } });
    }
    async function out(r) {
      const x = setOf(r);
      if (x.p) x.out = true; else clip.sets = clip.sets.filter((q) => q !== x);
      on = null;
      await put(); recount();
      ui.toast(x.p ? 'Taken out of the count.' : 'Deleted.', { label: 'Undo', run: async () => { if (x.p) delete x.out; else clip.sets.push(x); await put(); recount(); } });
    }
    async function add(call) {
      v.pause();
      const set = { id: store.uid(), t0: Math.round(v.currentTime * 1000) / 1000, call };
      clip.sets = [...(clip.sets || []), set].sort((a, b) => a.t0 - b.t0);
      await put(); recount();
      const r = rows.find((q) => q.set.id === set.id);
      if (r) pick(r, false);
    }

    /* ---------- reading ---------- */
    async function read() {
      if (!court()) return;
      v.pause(); error = '';
      const src = await VB.media.source(clip.video);
      const file = await VB.media.file(clip.video);
      if (!src.url) return;
      if (!file && location.protocol === 'file:') return ui.modal('Choose the film file', h('p', {}, `The browser does not let the app look into a film opened by its path. Choose ${clip.video.name} itself and it works.`), [{ label: 'Cancel', run() {} }, { label: 'Choose the file', kind: 'primary', run: async () => { const [g] = await VB.media.pick(false); if (!g) return; await VB.media.attach(clip.video.id, g); await player.load(holder, clip.video); read(); } }]);
      const before = state;
      state = 'read'; share = 0; panel(); paint();
      let told = -1;
      job = VB.sees.read(file, src.url, { onprogress: (x) => { share = Math.min(0.97, x * 0.97); const p = Math.round(share * 100); if (p !== told && root.isConnected) { told = p; const i = side.querySelector('.scan-bar i'); if (i) { i.style.width = p + '%'; side.querySelector('[role=status]').textContent = p + '%'; } } } });
      try {
        const got = await job.done;
        if (!root.isConnected) return;
        seen.set(clip.id, got);
        await fit();
      } catch (e) {
        if (!root.isConnected) return;
        state = before;
        error = e.stopped ? '' : `The clip could not be read. ${e.message}`;
        panel(); paint();
      } finally { job = null; }
    }
    // Sets out of what was seen, with the court lines and the target as they are now.
    let turn = 0;
    async function fit() {
      const mine = ++turn;
      const got = seen.get(clip.id);
      const cams = A.cameras(court(), clip.camera, got.w, got.h);
      if (!cams) throw new Error('The court lines do not fit. Fix them and read again.');
      const list = await VB.sees.flights(got, cams, ofSide());
      if (mine !== turn || !root.isConnected) return;
      const goal = clip.type === MIX ? Object.values(goalsOf(clip)) : targetOf(clip.type);
      const best = A.pickSets(list, ofSide(), goal, 0);
      const many = best.list.length >= 1 ? best : { half: half(), list: [] };
      clip.half = many.half;
      clip.sets = A.carry(many.list.map((f) => A.record(f, ofSide(), many.half, f.others, store.uid())), clip.sets || []);
      const first = !clip.read;
      clip.read = Date.now();
      await put();
      state = 'count'; edit = false; error = '';
      if (first) { on = null; only = 'all'; }
      T = targetOf(shown);
      rows = rowsOf(clip);
      panel(); recount();
      if (first && rows.length) player.seek(Math.max(0, rows[0].set.t0 - LEAD));
    }

    function key(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT)$/.test(e.target.tagName) || player.floor.editing) return;
      const call = on && { 1: 'make', 2: 'close', 3: 'miss' }[e.key];
      const f = call ? () => fix(on, call) : { ' ': player.toggle, ',': () => player.step(-1), '.': () => player.step(1), ArrowLeft: () => player.skip(-2), ArrowRight: () => player.skip(2), ArrowUp: () => hop(-1), ArrowDown: () => hop(1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1) }[e.key];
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
    if (state === 'count') rows = rowsOf(clip);
    panel();
    player.load(holder, clip.video).then((ok) => {
      if (!ok || !root.isConnected) return;
      recount(); if (state === 'setup') panel();
      const r = at && rows.find((x) => x.set.id === at);
      if (r) pick(r, true); else if (state === 'count' && rows.length) player.seek(Math.max(0, rows[0].set.t0 - LEAD));
    });
    return { root, player };
  }

  /* Films become clips, each with the setter, set and camera of the last one. */
  async function make(got) {
    const was = clips()[0];
    const out = [];
    for (const g of got) {
      const video = VB.media.toVideo(g);
      await VB.media.attach(video.id, g);
      const date = g.file.lastModified || Date.now();
      out.push({ id: store.uid(), wsId: VB.app.ws().id, at: date, name: g.file.name.replace(/\.[^.]+$/, ''), video, camera: was ? was.camera : 'side', num: was ? was.num : null, type: was ? was.type : (types()[0] || { id: '4' }).id, ...(was && was.kinds ? { kinds: was.kinds } : {}), sets: [] });
    }
    if (out.length) await save({ clips: [...stored(), ...out] });
    return out;
  }

  VB.aimroom = { open, make, clips, keep, drop, samples, isSample, rowsOf, targetOf, MIX, typeOf, nameOf, mark, shape, facts, say, mph, secs, NAMES };
})();
