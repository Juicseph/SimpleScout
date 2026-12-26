/*
 * Reads the score off broadcast film and turns it into tagged rallies. The coach boxes both scores once and types what they say. The
 * film is then looked at every few seconds, and more often around each change (js/core/board.js does the reading, in a worker).
 * Nothing is saved until the coach has seen how the sets ended and pressed save.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const T = VB.board;
  const STEP = 4; // seconds between looks at first
  const FINE = 0.6; // and around a change
  const TALL = 44; // pixels a box is looked at
  const EYES = 3; // copies of the film looked at side by side

  // Rallies the reader made itself can be read again. Anything tagged by hand or from a stats file stays as it is.
  const can = (m) => { const p = store.ralliesOf(m.id); return m.videos.some((v) => !v.pending) && (!p || (!!p.byHand && p.rallies.every((r) => r.read && r.hits.length === 1))); };

  /* ---------- digits to start from, drawn in many typefaces ---------- */
  const FACES = [['800', 'Fira Sans Extra Condensed'], ['700', 'Inter'], ['700', 'Arial, Liberation Sans, Helvetica'], ['400', 'Arial, Liberation Sans, Helvetica'], ['900', 'Arial Black, Inter'], ['400', 'Impact, Fira Sans Extra Condensed'], ['700', 'Verdana, DejaVu Sans'],
    ['700', 'Trebuchet MS, Tahoma'], ['600', 'Segoe UI, SF Pro Display, Roboto'], ['700', 'Bahnschrift, DIN Alternate, Roboto Condensed'], ['700', 'Times New Roman, Liberation Serif'], ['700', 'Courier New, Liberation Mono'], ['led', '']];
  const BARS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg'];
  function led(g, d, x, y, H) {
    const [W, t, k] = [H * 0.55, H * 0.13, H * 0.02];
    const at = { a: [k, 0, W - 2 * k, t], g: [k, (H - t) / 2, W - 2 * k, t], d: [k, H - t, W - 2 * k, t], f: [0, k, t, H / 2 - 2 * k], b: [W - t, k, t, H / 2 - 2 * k], e: [0, H / 2 + k, t, H / 2 - 2 * k], c: [W - t, H / 2 + k, t, H / 2 - 2 * k] };
    for (const q of BARS[d]) { const [a, b, w, z] = at[q]; g.fillRect(x - W / 2 + a, y - H / 2 + b, w, z); }
  }
  let book = null;
  async function makeBook() {
    if (book) return book;
    await Promise.all(FACES.filter(([w]) => w !== 'led').map(([w, f]) => document.fonts.load(`${w} 60px ${f.split(', ').map((x) => `"${x}"`).join(', ')}`).catch(() => null)));
    const c = document.createElement('canvas');
    [c.width, c.height] = [100, 90];
    const g = c.getContext('2d', { willReadFrequently: true });
    book = FACES.flatMap(([w, f]) => (w === 'led' ? [0] : [0, -0.18]).flatMap((lean) => Array.from({ length: 10 }, (_, d) => {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = '#000'; g.fillRect(0, 0, 100, 90); g.fillStyle = '#fff';
      if (w === 'led') led(g, d, 50, 45, 50);
      else { g.font = `${w} 60px ${f.split(', ').map((x) => `"${x}"`).join(', ')}, sans-serif`; g.textAlign = 'center'; g.setTransform(1, 0, lean, 1, 50 + lean * 21, 66); g.fillText(String(d), 0, 0); }
      const q = T.digits({ w: 100, h: 90, rgba: g.getImageData(0, 0, 100, 90).data });
      return q.list.length === 1 ? { d, g: q.list[0].g, r: q.list[0].r } : null;
    }).filter(Boolean)));
    return book;
  }

  // One box cut out of the film as it stands. box: [x, y, w, h] in shares of the picture. more: also the film beside it, for wider numbers.
  const pad = document.createElement('canvas');
  function cut(video, box, more) {
    const [W, H] = [video.videoWidth, video.videoHeight];
    const z = box[3] * H;
    const [l, r] = more ? [Math.min(box[0] * W, z * 0.7), Math.min((1 - box[0] - box[2]) * W, z * 0.7)] : [0, 0];
    const [x, y, w] = [box[0] * W - l, box[1] * H, box[2] * W + l + r];
    const wide = Math.max(8, Math.round((w * TALL) / z));
    [pad.width, pad.height] = [wide, TALL];
    const g = pad.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high';
    g.drawImage(video, x, y, w, z, 0, 0, wide, TALL);
    return { w: wide, h: TALL, rgba: g.getImageData(0, 0, wide, TALL).data, in: [Math.round((l / w) * wide), Math.round(((w - r) / w) * wide)] };
  }

  /* ---------- the worker ---------- */
  function inside() {
    const B = self.VB.board;
    let [looks, R, bk, fit] = [[], null, null, null];
    const trim = (l) => ({ t: l.t, A: B.cols(l.A, ...fit.A), B: B.cols(l.B, ...fit.B) });
    self.onmessage = ({ data }) => {
      if (data.book) bk = data.book;
      if (data.look) { looks.push(fit ? trim(data.look) : data.look); return; }
      if (!data.known) return;
      looks.sort((a, b) => a.t - b.t);
      if (!fit) { fit = B.room(looks, data.known[0], bk); looks = looks.map(trim); } // once every part of the film has been looked at
      R = B.read(looks, data.known, bk, data.on ? R : null);
      const { points, notes, strays, number } = B.points(looks, R, data.known, data.bestOf);
      const set0 = data.known[0].set - R.P[R.at].sets;
      self.postMessage({ points, notes, strays, more: B.where(looks, R, data.fine), line: R.P.map((p, i) => [looks[i].t, number(set0 + p.sets), p.a, p.b]), seen: R.reads.filter(Boolean).length / looks.length });
    };
  }
  function reader(bk, bestOf) {
    const w = new Worker(URL.createObjectURL(new Blob([`${T.code};(${inside})()`], { type: 'text/javascript' })));
    w.postMessage({ book: bk });
    return {
      add(look) { w.postMessage({ look }, [look.A.rgba.buffer, look.B.rgba.buffer]); },
      read: (known, on) => new Promise((ok, no) => { w.onmessage = ({ data }) => ok(data); w.onerror = (e) => no(new Error(e.message)); w.postMessage({ known, on, bestOf, fine: FINE }); }),
      stop: () => w.terminate(),
    };
  }

  // Several copies of the film, each seeking through its own stretch.
  async function eyes(url, n) {
    const make = () => new Promise((ok, no) => {
      const v = document.createElement('video');
      Object.assign(v, { muted: true, preload: 'auto', playsInline: true });
      v.addEventListener('loadeddata', () => ok(v), { once: true });
      v.addEventListener('error', () => no(new Error('The film could not be opened a second time.')), { once: true });
      v.src = url;
    });
    const all = await Promise.all(Array.from({ length: n }, make));
    const go = (v, t) => new Promise((ok) => {
      const done = () => { clearTimeout(late); v.removeEventListener('seeked', done); ok(); };
      const late = setTimeout(done, 6000); // a stretch the browser cannot read should not stop the rest
      v.addEventListener('seeked', done);
      v.currentTime = t;
    });
    return {
      async see(times, fn, going) {
        const list = [...times].sort((a, b) => a - b);
        const each = Math.ceil(list.length / all.length);
        await Promise.all(all.map(async (v, i) => { for (const t of list.slice(i * each, (i + 1) * each)) { if (!going()) return; await go(v, t); if (going()) fn(v, t); } }));
      },
      stop() { for (const v of all) { v.removeAttribute('src'); v.load(); } },
    };
  }

  const WHY = { order: 'Two points came while the score was away. Which one was first is a guess.', unread: 'The new score was never seen clearly.', time: 'The score was away for a while, so the end of the rally is a guess.', end: 'Added by you. When the rally ended is a guess.' };

  /* ---------- the screen ---------- */
  function open(match, { video: film0, closed } = {}) {
    const teams = { A: store.data.teams.get(match.teamA), B: store.data.teams.get(match.teamB) };
    const film = film0 || match.videos.find((v) => !v.pending);
    const box = { A: null, B: null };
    const typed = { A: '', B: '' };
    let [set, now, team, drag] = [1, null, 'A', null]; // now: what the app makes of the picture on screen
    let state = 'box'; // box, read, check
    let run = null; // a reading in progress or done
    let got = null; // what it found
    let known = [];
    let first = {};
    let rots = {};

    const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'on', label: 'On' }], onprev() {}, onnext() {}, onloaded: () => look() });
    const { video: v, stage } = player;
    v.muted = true;
    const svg = s('svg', { class: 'scan-over', 'aria-hidden': 'true' });
    const badge = h('div', { class: 'scan-badge', hidden: true });
    stage.append(svg, badge);
    const side = h('div', { class: 'watch-side scan-side' });
    const root = h('dialog', { class: 'watch scanning', 'aria-label': 'Read the scoreboard' },
      h('div', { class: 'watch-head' }, h('h2', {}, 'Read the scoreboard'), h('span', { class: 'muted' }, match.title), h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      h('div', { class: 'watch-body' }, player.el, side));

    /* the boxes on the picture */
    function draw() {
      const b = player.box();
      Object.assign(svg.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
      svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
      const live = drag ? { ...box, [team]: drag.box } : box;
      svg.replaceChildren(...['A', 'B'].filter((k) => live[k]).map((k) => { const [x, y, w, z] = live[k]; return s('rect', { x: x * b.w, y: y * b.h, width: w * b.w, height: z * b.h, class: `scan-box ${k === team && state === 'box' ? 'on' : ''}` }); }));
      svg.classList.toggle('draws', state === 'box' && player.ready);
      const p = got && at(v.currentTime);
      badge.hidden = state !== 'check' || !p;
      if (p) badge.textContent = p[1] == null ? 'Read here: no score' : `Read here: set ${p[1]}, ${p[2]}–${p[3]}`;
      Object.assign(badge.style, { left: b.x + 12 + 'px', top: b.y + 12 + 'px' });
    }
    const at = (t) => { let r = got.line[0]; for (const x of got.line) if (x[0] <= t + 0.05) r = x; return r; };
    const spot = (e) => { const r = svg.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
    svg.addEventListener('pointerdown', (e) => { if (state !== 'box' || e.button) return; e.preventDefault(); v.pause(); svg.setPointerCapture(e.pointerId); drag = { from: spot(e), box: null }; });
    svg.addEventListener('pointermove', (e) => { if (!drag) return; const [a, b] = [drag.from, spot(e)]; drag.box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; draw(); });
    svg.addEventListener('pointerup', () => {
      const d = drag;
      drag = null;
      if (!d) return;
      if (d.box && d.box[2] * v.videoWidth > 8 && d.box[3] * v.videoHeight > 8) { box[team] = d.box; if (!box[team === 'A' ? 'B' : 'A']) team = team === 'A' ? 'B' : 'A'; look(); } else draw();
    });

    /* what the app sees in the boxes, right away */
    let barred = false;
    function look() {
      now = null;
      if (state === 'box' && player.ready && v.readyState > 1) {
        now = { t: v.currentTime };
        try {
          for (const k of ['A', 'B']) if (box[k]) {
            const c = cut(v, box[k]);
            const d = T.digits(c);
            const cost = book && T.costs(d, book, 0.1);
            const n = cost ? cost.indexOf(Math.min(...cost)) : null;
            now[k] = { ...c, n, may: [d.list.length, d.or ? d.or.length : 0] };
            typed[k] = n == null ? '' : String(n);
          }
        } catch (e) { if (e.name !== 'SecurityError') throw e; barred = true; }
      }
      draw();
      if (state === 'box') paint();
    }
    v.addEventListener('seeked', () => (state === 'box' ? look() : draw()));
    v.addEventListener('timeupdate', () => state === 'check' && draw());
    v.addEventListener('pause', () => state === 'box' && look());
    v.addEventListener('loadeddata', () => look());

    const num = (k) => (/^\d{1,2}$/.test(typed[k]) && +typed[k] < 46 ? +typed[k] : null);
    const wrong = (k) => {
      if (!box[k]) return 'Drag a box around the number on the film.';
      if (!now || !now[k]) return '';
      if (!now[k].may[0]) return 'No number found in the box. Draw it again, just around the number, or go to a moment where the score shows.';
      const n = num(k);
      return n == null ? 'Type the score it says.' : !now[k].may.includes(String(n).length) ? `The app sees ${now[k].may[0] === 1 ? 'one digit' : 'two digits'} there. Draw the box again, or pick a clearer moment.` : '';
    };
    const ready = () => ['A', 'B'].every((k) => box[k] && now && now[k] && !wrong(k));

    function boxCard(k) {
      const pic = h('canvas', { class: 'scan-pic', height: TALL, width: 90, 'aria-hidden': 'true' });
      const c = now && now[k];
      if (c) { pic.width = c.w; pic.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(c.rgba), c.w, c.h), 0, 0); }
      const say = h('small', { class: 'scan-wrong' }, wrong(k));
      const input = h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, value: typed[k], disabled: !c, 'aria-label': `Score of ${teams[k].name} on screen`, oninput: (e) => { typed[k] = e.target.value.trim(); say.textContent = wrong(k); go.disabled = !ready(); } });
      return h('div', { class: `scan-team${team === k ? ' on' : ''}` },
        h('button', { type: 'button', class: 'scan-who', 'aria-pressed': String(team === k), onclick: () => { team = k; draw(); paint(); } }, VB.teams.badge(teams[k]), h('b', {}, teams[k].name), h('span', {}, box[k] ? 'Draw again' : 'Draw the box')),
        c ? h('div', { class: 'scan-now' }, pic, h('label', {}, h('span', {}, 'It says'), input)) : null, say);
    }
    const go = h('button', { type: 'button', class: 'btn primary', onclick: () => begin() }, 'Read the whole film');

    function paintBox() {
      go.disabled = !ready();
      if (barred) return [h('h3', {}, 'Choose the film file'), h('p', {}, 'The browser does not let the app look at a film opened by its path. Choose the file itself and it works.'), h('button', { type: 'button', class: 'btn primary', onclick: async () => { const g = (await VB.media.pick(false))[0]; if (!g) return; barred = false; await VB.media.attach(film.id, g); player.destroy(); shut(); open(match, { video: film, closed }); } }, 'Choose the file')];
      return [h('p', {}, 'For broadcast film with a score graphic that stays in one place. Go to a moment where it shows, then drag a tight box around each team’s points.'),
        boxCard('A'), boxCard('B'),
        h('label', { class: 'scan-set' }, h('span', {}, 'This is set'), ui.segmented([1, 2, 3, 4, 5].slice(0, match.bestOf || 5).map((n) => ({ value: n, label: String(n) })), set, (n) => { set = n; paint(); }, 'Set')),
        go, h('p', { class: 'muted small' }, 'Check that both numbers are right: everything else is read from there. Leave this window open while it reads.')];
    }

    /* ---------- reading ---------- */
    async function begin() {
      if (!ready()) return;
      v.pause();
      state = 'read';
      known = [{ t: now.t, a: num('A'), b: num('B'), set }];
      const me = (run = { on: true, done: 0, all: 1, text: 'Opening the film' });
      const going = () => me.on;
      paint(); draw();
      try {
        me.read = reader(book, match.bestOf || 5);
        const pics = (vid, t) => { me.read.add({ t, A: cut(vid, box.A, true), B: cut(vid, box.B, true) }); me.done++; tick(); };
        me.pics = pics;
        pics(v, now.t);
        me.eyes = await eyes(v.src, EYES);
        if (!going()) { me.eyes.stop(); return; }
        const times = Array.from({ length: Math.floor(v.duration / STEP) }, (_, i) => i * STEP);
        me.base = times.length;
        me.all = times.length * 1.6; // the second part is about that much more
        me.since = performance.now();
        me.text = 'Looking at the score all through the film';
        await me.eyes.see(times, pics, going);
        for (let turn = 0; turn < 7 && going(); turn++) {
          got = await me.read.read(known, turn > 0);
          if (!going() || !got.more.length) break;
          me.text = `Closing in on each change, ${got.points.length} points so far`;
          me.all = Math.max(me.all, me.done + got.more.length);
          await me.eyes.see(got.more, pics, going);
        }
        if (!going()) return;
        me.text = 'Putting it together'; tick();
        got = await me.read.read(known, false);
        me.eyes.stop();
        if (!going()) return;
        state = 'check';
        paint(); draw();
      } catch (e) {
        if (!me.on) return;
        console.error(e);
        stop();
        state = 'box'; paint(); draw();
        ui.toast('The film could not be read. ' + (e.message || ''));
      }
    }
    function stop() { if (!run) return; run.on = false; if (run.eyes) run.eyes.stop(); if (run.read) run.read.stop(); run = null; }
    let line = null;
    function tick() {
      if (state !== 'read' || !line || !run) return;
      const k = Math.min(0.99, run.done / run.all);
      line.bar.style.width = `${(k * 100).toFixed(1)}%`;
      const gone = run.since ? (performance.now() - run.since) / 1000 : 0;
      const left = gone > 8 ? (gone / k) * (1 - k) : null;
      line.text.textContent = run.text + (left == null ? '' : left < 50 ? '. Less than a minute left' : `. About ${Math.round(left / 60) || 1} min left`);
    }
    function paintRead() {
      line = { bar: h('i', { style: { width: '0%' } }), text: h('p', { 'aria-live': 'polite' }, run.text) };
      return [h('h3', {}, 'Reading the film'), h('div', { class: 'scan-bar' }, line.bar), line.text, h('button', { type: 'button', class: 'btn dark', onclick: () => { stop(); state = 'box'; look(); } }, 'Stop')];
    }

    /* ---------- checking ---------- */
    const show = (t) => { v.pause(); v.currentTime = Math.max(0, t); };
    // Sets 2 to 4 start with the other team serving. The first one, and the last, are for the coach to say.
    const served = (n) => first[n] || (n > 1 && n < (match.bestOf || 5) && served(n - 1) ? VB.rally.other(served(n - 1)) : null);
    async function again(btn) {
      const [a, b] = ['A', 'B'].map((k) => fix[k].value.trim());
      if (![a, b].every((x) => /^\d{1,2}$/.test(x) && +x < 46)) return ui.toast('Type both scores.');
      const t = v.currentTime;
      known = [...known.filter((k, i) => !i || Math.abs(k.t - t) > 0.05), { t, a: +a, b: +b, set: at(t)[1] }];
      btn.disabled = true;
      run.pics(v, t);
      got = await run.read.read(known, false);
      paint(); draw();
      ui.toast('Read again with that score.');
    }
    // The graphic is often gone by the time the match is over. One point short of the end, the leader's last point can be added.
    function last(e) {
      const p = got.points[got.points.length - 1];
      const won = e.a > e.b ? 'A' : 'B';
      if (e.over || !p || p.set !== e.set || !T.ends([...got.points, { set: e.set, a: e.a, b: e.b, won }], match.bestOf || 5).pop().over) return null;
      const t = Math.min(v.duration, p.t + 30);
      return { set: e.set, a: e.a, b: e.b, won, t, from: p.t, wait: 0, sure: false, why: 'end' };
    }
    // Sets that no match has: numbered below 1 or past the last. It happens when the set picked at the start was the wrong one.
    const odd = (ends) => ends.some((e) => e.set < 1 || e.set > (match.bestOf || 5));
    function renumber(ends) {
      const by = 1 - ends[0].set;
      const on = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [+k + by, v]));
      got.points.forEach((p) => { p.set += by; });
      got.line.forEach((l) => { if (l[1] != null) l[1] += by; });
      known.forEach((k) => { if (k.set != null) k.set += by; });
      [first, rots] = [on(first), on(rots)];
      paint(); draw();
    }
    let fix = {};
    function paintCheck() {
      const ends = T.ends(got.points, match.bestOf || 5);
      const doubt = got.points.filter((p) => !p.sure);
      const save = h('button', { type: 'button', class: 'btn primary', onclick: () => keep() }, `Save ${got.points.length} rallies`);
      const ask = ends.some((e) => !served(e.set));
      const wrong = odd(ends);
      const short = ends.slice(0, -1).filter((e) => !e.over);
      save.disabled = !got.points.length || ask || wrong;
      const rotPick = (n, k) => ui.select([{ value: '', label: `${VB.teams.initials(teams[k].name)} –` }, ...[1, 6, 5, 4, 3, 2].map((r) => ({ value: String(r), label: `${VB.teams.initials(teams[k].name)} ${r}` }))], String((rots[n] || {})[k] || ''), (x) => { rots[n] = { ...rots[n], [k]: +x || null }; }, { class: 'dark', 'aria-label': `${teams[k].name} rotation at the start of set ${n}` });
      fix = Object.fromEntries(['A', 'B'].map((k) => [k, h('input', { type: 'text', inputmode: 'numeric', maxlength: 2, 'aria-label': `Score of ${teams[k].name} here` })]));
      return [h('h3', {}, 'Are these the set scores?'),
        h('div', { class: 'scan-sets' }, ends.map((e) => h('div', { class: 'scan-setrow' },
          h('div', { class: 'scan-end' }, h('span', {}, `Set ${e.set}`), h('b', {}, `${e.a}–${e.b}`), h('small', { class: e.over && e.whole ? '' : 'odd' }, !e.whole ? `Film starts at ${e.first.a}–${e.first.b}` : e.over ? 'A full set' : 'Not a finished set'),
            h('button', { type: 'button', class: 'btn dark small', onclick: () => { const l = got.points.filter((p) => p.set === e.set).pop(); show(l.t + 0.3); } }, 'Show the end')),
          last(e) ? h('div', { class: 'scan-serve' }, h('span', {}, 'The last point is often not shown.'), h('button', { type: 'button', class: 'btn dark small', onclick: () => { got.points.push(last(e)); paint(); } }, `Add the point for ${teams[last(e).won].name}`)) : null,
          h('div', { class: 'scan-serve' }, h('span', {}, e.whole ? 'Served first' : `Served at ${e.first.a}–${e.first.b}`), ui.segmented(['A', 'B'].map((k) => ({ value: k, label: teams[k].name })), served(e.set), (k) => { first[e.set] = k; paint(); }, `Who served first in set ${e.set}`)),
          h('div', { class: 'scan-serve' }, h('span', {}, 'Rotations, if you know them'), rotPick(e.set, 'A'), rotPick(e.set, 'B'))))),
        wrong ? h('p', { class: 'scan-ask' }, `A best of ${match.bestOf || 5} has no set ${ends.find((e) => e.set < 1 || e.set > (match.bestOf || 5)).set}. `, ends.length <= (match.bestOf || 5) ? h('button', { type: 'button', class: 'linkbtn', onclick: () => renumber(ends) }, 'Number them from set 1') : 'Close this and set the number of sets under Match details.') : null,
        short.length ? h('p', { class: 'scan-ask' }, `Set ${short.map((e) => e.set).join(' and ')} stopped at a score no set ends on. Look at the film there before you save.`) : null,
        got.strays && got.strays.length ? h('p', { class: 'muted small' }, 'Left out, because no set stops there: ', got.strays.map((x, i) => [i ? ', ' : '', h('button', { type: 'button', class: 'linkbtn', onclick: () => show(x.t + 0.2) }, `${x.a}–${x.b} at ${ui.clock(x.t)}`)])) : null,
        ask ? h('p', { class: 'scan-ask' }, 'Say who served first where it is open. The app works out every other serve from the points.') : null,
        doubt.length ? h('details', { class: 'scan-doubt', open: doubt.length < 7 }, h('summary', {}, `${ui.count(doubt.length, 'point')} to look at`), h('ul', {}, doubt.map((p) => h('li', {}, h('button', { type: 'button', class: 'linkbtn', onclick: () => show(p.t + 0.2) }, `Set ${p.set}, ${p.a}–${p.b}, point ${teams[p.won].name}, ${ui.clock(p.t)}`), h('small', {}, WHY[p.why]))))) : h('p', { class: 'muted' }, 'Every point was seen clearly on both sides of the change.'),
        h('details', { class: 'scan-fix' }, h('summary', {}, 'A score is wrong'), h('p', {}, 'Play the film and compare the graphic with what the app read, shown at the top left. Stop where they differ and type what the graphic says.'),
          h('div', { class: 'scan-fixrow' }, fix.A, '–', fix.B, h('button', { type: 'button', class: 'btn dark', onclick: (e) => again(e.currentTarget) }, 'Read again from here'))),
        save, h('p', { class: 'muted small' }, 'This saves who won each rally and when. When the ball was served is a guess, 14 seconds before the score changed, and you can move any of them in Quick tagging. How a point was won is not on the scoreboard.')];
    }
    async function keep() {
      const ends = T.ends(got.points, match.bestOf || 5);
      const ix = match.videos.indexOf(film);
      const { list, next } = T.rallies(got.points, { first: Object.fromEntries(ends.map((e) => [e.set, served(e.set)])), rots, video: { id: film.id, ix }, side: VB.rally.freshCtx(match.camera).aSide, uid: store.uid });
      const old = store.ralliesOf(match.id);
      const pack = old || VB.chart.emptyPack();
      pack.rallies = [...pack.rallies.filter((r) => r.videoId !== film.id), ...list];
      VB.chart.sort(pack);
      match.tagging = 'quick';
      match.ctx = { ...VB.rally.freshCtx(match.camera), ...(match.ctx || {}), ...next };
      match.scoreBox = { videoId: film.id, ...box };
      await store.saveRallies(match.id, pack);
      await store.put('matches', match);
      close();
      ui.toast(`${ui.count(list.length, 'rally', 'rallies')} saved. Press T on one to move its serve.`);
      if (location.hash === `#/room/${match.id}`) VB.app.render(); else VB.app.go(`#/room/${match.id}`);
    }

    function paint() { ui.swap(side, state === 'box' ? paintBox() : state === 'read' ? paintRead() : paintCheck()); }
    const size = new ResizeObserver(draw);
    function shut() { stop(); size.disconnect(); root.close(); root.remove(); }
    function close() { player.destroy(); shut(); if (closed) closed(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.append(root);
    root.showModal();
    size.observe(stage);
    if (match.scoreBox && match.scoreBox.videoId === film.id) { box.A = match.scoreBox.A; box.B = match.scoreBox.B; }
    paint();
    makeBook().then(() => player.load(match, film)).then(() => look());
    VB.scan.now = { get state() { return state; }, get got() { return got; } };
  }

  VB.scan = { can, open, now: null };
})();
