/*
 * The set tracker while it happens: counts sets on the practice replay screen (js/views/practice.js) from the camera that is running. The ball
 * is looked for as in a film, a few seconds at a time and off to the side, so a call comes about a second after the ball came down.
 * What was counted becomes a clip like any other, with film of just the sets.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const A = VB.aim;
  const B = VB.aimbook;
  const F = VB.aimform;
  const btn = F.btn;
  const LOOK = 9; // seconds of pictures looked at each time
  const EACH = 0.6; // and how often
  const [LEAD, TAIL] = [1.1, 1.2]; // film kept around a set
  const MOST = 600e6; // bytes of film one count may keep

  /*
   * stage: where the picture is. root: the dialog. box(): the picture's place in the stage. late(): the late picture (js/late.js). finder(): who
   * sees the ball (js/trail.js). court(): { c, camera } of the court lines. lines(): set them. mirrored(). say(text). changed(): the bar needs
   * another look. closed(clip): the count is over and kept; the coach wants to see it.
   */
  VB.aimlive = function aimlive(on) {
    let clip = null;
    let phase = 'off'; // off, setup, on, pause
    let panel = false; // the drill's panel is open
    let drill = null;
    let rows = [];
    let rounds = [];
    let frames = [];
    let size = null;
    let since = 0; // pictures before this belong to no count
    let asked = -9;
    let judge = null;
    let cams = null;
    let turn = null; // the setter whose turn was called, until their first ball
    let film = []; // packed pictures of the sets
    let bytes = 0;
    let cuts = []; // stretches still to be taken: [from, to]
    let shown = null; // time of the picture on the screen
    let saving = Promise.resolve();
    let slow = false; // too few pictures a second to see every ball
    let time = 0; // the newest picture
    let face = null; // what the clock on the screen says
    let rang = null; // the clock the buzzer went for, and the one whose end was shown
    let told = null;
    let sound = null;

    const svg = s('svg', { class: 'aim-over', 'aria-hidden': 'true', hidden: true });
    const score = h('div', { class: 'aim-score live', role: 'status', hidden: true });
    const shout = h('div', { class: 'aim-shout live', role: 'status', hidden: true });
    const strip = h('div', { class: 'aim-strip', role: 'group', 'aria-label': 'The last sets. Click one to put it right.', hidden: true });
    const side = h('div', { class: 'watch-side aim-side late-side', hidden: true });
    on.stage.append(svg, score, shout, strip);
    on.root.append(side);

    const when = () => (store.kv.practice || {}).call || 'now';
    const ofSide = () => clip.camera === 'side';
    const counting = () => phase === 'on' || phase === 'pause';

    /* the camera, for the target over the picture */
    let lensed = { key: '' };
    function lens() {
      const { c, camera } = on.court();
      const z = on.size();
      const key = JSON.stringify([c && c.marks, c && c.netH, camera, z]);
      if (lensed.key !== key) { const k = z ? z[0] / z[1] : 16 / 9; const q = c && VB.lens.pose(c.marks, camera, c.netH, k); lensed = { key, q, P: q && VB.lens.matrix(q, 1000 * k, 1000) }; }
      return lensed;
    }
    const half = () => clip.half || (ofSide() && lens().q && lens().q.p[0] < 0 ? -1 : 1);
    function sight() {
      const { c, camera } = on.court();
      const z = on.size();
      if (!c || !z) return null;
      const k = Math.sqrt((768 * 432) / (z[0] * z[1]));
      const all = A.cameras(c, camera, Math.round(z[0] * k), Math.round(z[1] * k));
      return F.reach(all && A.sight(all, camera === 'side', half(), drill.T), drill.T);
    }
    // The lines moved, or the camera is another one: work out again how it stands.
    function aimed() {
      cams = null; frames = [];
      const { c, camera } = on.court();
      if (clip) { if (clip.camera !== camera) delete clip.half; clip.camera = camera; }
      if (panel) draw();
      place();
      return !!c;
    }
    const goals = () => B.allGoals(clip);

    const named = () => `Live count, ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    /* ---------- the panel ---------- */
    function open() {
      if (!clip) {
        const was = B.clips()[0];
        clip = { id: store.uid(), wsId: VB.app.ws().id, at: Date.now(), name: named(), live: true, video: { id: store.uid(), name: 'Live count', kept: true }, camera: on.court().camera, ...VB.aimroom.same(was), sets: [] };
        if (on.drill) { delete clip.game; delete clip.setters; delete clip.kinds; Object.assign(clip, on.drill); } // a drill made from the misses
        if (was && was.camera === clip.camera && was.half && was.live) clip.half = was.half;
        drill = F.drill(clip, { told: sight, flip: () => (on.court().c ? () => { clip.half = -half(); place(); } : null), on: { who: () => again(), kind: () => again(), plan: () => place(), aim: () => again(), again: () => { draw(); place(); } } });
      }
      if (phase === 'off') phase = 'setup';
      panel = true;
      side.hidden = false;
      on.root.classList.add('drilling');
      draw(); place(); on.changed();
    }
    function shut() {
      panel = false;
      side.hidden = true;
      on.root.classList.remove('drilling');
      if (phase === 'setup') phase = 'off';
      place(); on.changed();
    }
    function draw() {
      const { c } = on.court();
      const top = side.scrollTop;
      ui.swap(side, h('div', { class: 'late-side-head' }, h('h2', {}, 'Count sets'), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close the drill', onclick: shut }, ui.icon('x'))),
        h('section', { class: 'aim-step' + (c ? ' done' : '') }, h('h3', {}, '1. Court lines'), h('p', {}, c ? 'Set. The camera has to stay where it is.' : 'Click a few points of the court and the top of the net once, so the app knows where the ball is in the gym.'), h('div', { class: 'aim-row' }, btn(c ? 'Fix the lines' : 'Set the lines', on.lines, c ? 'dark small' : 'primary'))),
        h('section', { class: 'aim-step' }, h('h3', {}, '2. The drill and the target'), drill.who(), c ? drill.editor() : null),
        h('section', { class: 'aim-step' }, h('h3', {}, '3. Count'), h('div', { class: 'aim-field' }, h('span', {}, 'Show each call'), ui.segmented([{ value: 'now', label: 'Right away' }, { value: 'late', label: 'With the replay' }], when(), (v) => { store.setKV('practice', { ...(store.kv.practice || {}), call: v }).then(() => { draw(); tell(); }); }, 'When to show the call')),
          h('p', { class: 'small muted' }, when() === 'now' ? 'The score changes about a second after the ball comes down. The picture stays late, with the call of the set it is showing.' : `The score ${B.timed(clip) ? 'and the clock follow' : 'follows'} the late picture.${B.timed(clip) ? ' The buzzer still sounds on time.' : ''}`),
          B.timed(clip) ? h('label', { class: 'aim-check' }, h('input', { type: 'checkbox', checked: buzzes(), onchange: (e) => store.setKV('practice', { ...(store.kv.practice || {}), buzz: e.target.checked }).then(horn) }), 'Sound a buzzer when the time is up') : null,
          h('div', { class: 'aim-row' }, counting() ? btn('Back to the count', shut, 'primary') : btn('Start counting', start, 'primary', { disabled: !c })),
          h('p', { class: 'small muted' }, 'Tested on computer-made film, not yet in real gyms. Watch a few calls before you trust the count.')));
      side.scrollTop = top;
    }

    /* ---------- counting ---------- */
    function start() {
      if (!on.court().c) return;
      if (!on.finder()) return on.say('Wait for the camera');
      since = 0; frames = []; rang = told = null;
      horn();
      phase = 'on';
      Object.assign(clip, { at: Date.now(), read: Date.now(), name: named() });
      clip.video.court = [structuredClone({ ...on.court().c, from: 0 })];
      again();
      on.finder().tap(see);
      shut();
      tell();
    }
    function pause() {
      if (!counting()) return;
      phase = phase === 'on' ? 'pause' : 'on';
      if (phase === 'on') { since = frames.length ? frames[frames.length - 1].t : 0; frames = []; }
      tell(); on.changed();
    }
    // Every picture the finder looked at: what moved in it.
    function see({ t, blobs, w, h: tall }) {
      if (!clip) return;
      size = [w, tall];
      time = t;
      if (B.timed(clip) && counting()) tick();
      if (phase === 'on') frames.push({ t, blobs });
      while (frames.length && frames[0].t < t - LOOK) frames.shift();
      while (cuts.length && t > cuts[0][1] + 0.15) take(cuts.shift());
      if (phase === 'on' && !judge?.busy && t - asked > EACH && frames.length > 20) { asked = t; const was = slow; slow = t - frames[0].t > 5 && rate() < 23; if (slow !== was) tell(); ask().catch((e) => on.say(`The count stopped. ${e.message}`)); }
    }
    async function ask() {
      const mine = clip;
      const { c, camera } = on.court();
      cams = cams || A.cameras(c, camera, ...size);
      if (!cams) { phase = 'pause'; on.changed(); throw new Error('The court lines do not fit this camera. Set them again.'); }
      judge = judge || VB.sees.judge();
      const some = frames.filter((f) => f.t >= since);
      const got = await judge.ask({ frames: some, w: size[0], h: size[1] }, cams, ofSide());
      if (clip !== mine || !counting() || !got) return;
      const list = A.whole(got, some[0].t); // neither one from before the count began, nor half of one that the last seconds cut through
      if (!clip.half) { const q = A.pickSets(list, ofSide(), goals()); if (q.list.length) clip.half = q.half; } // the first set says which side of the net they are on
      const was = clip.sets;
      const now = some[some.length - 1].t;
      const next = A.feed(was, list, { side: ofSide(), half: half(), goals: goals(), now, id: store.uid });
      if (next === was) return;
      const fresh = next.filter((x) => !was.some((o) => o.id === x.id));
      if (turn != null && fresh.length) { fresh[0].turn = turn; turn = null; }
      clip.sets = next;
      for (const x of fresh) { const e = A.fall(x.p, 1.2); cuts.push([x.t0 - LEAD, Math.max(x.t1, e ? e.t : 0) + TAIL]); }
      again();
      if (fresh.length && when() === 'now') call(rows.find((r) => r.set.id === fresh[fresh.length - 1].id));
      keep();
    }
    const keep = () => { const mine = clip; saving = saving.then(() => clip === mine && B.keep(structuredClone(mine))).catch(() => {}); return saving; };
    function take([a, b]) {
      const last = film.length ? film[film.length - 1].ts : -Infinity;
      if (bytes > MOST || !on.late()) return;
      const got = on.late().take(a, b, last);
      film.push(...got);
      bytes += got.reduce((n, c) => n + c.data.length, 0);
    }

    /* ---------- what is on the screen ---------- */
    function again() {
      if (!clip) return;
      ({ rows, rounds } = B.gameOf(clip, undefined, time));
      tell(); place();
    }
    // Who sets next, to whom, and at which target.
    function next() {
      const sets = clip.sets.filter((x) => !x.out);
      const { num } = B.upNext(clip, rows, { turn, now: time });
      const plan = B.planOf(clip, num, rows);
      if (clip.type === B.MIX) return { num, T: plan && plan.now ? B.targetOf(plan.now.type) : null };
      const line = B.line(clip, clip.type);
      const hit = line.length ? A.turns([...sets, {}], line, 1, 'line').pop() : '';
      const T = B.targetOf(clip.type, hit);
      const o = clip.game && clip.game.kind === 'shrink' ? [...rounds].reverse().find((x) => x.num === num) : null;
      return { num, hit, T: o && !o.done ? A.shrunk(T, o.level) : T };
    }

    /* against the clock */
    const buzzes = () => (store.kv.practice || {}).buzz !== false;
    // The moment the screen is at: now, or that of the late picture.
    const moment = () => (when() === 'now' ? time : shown == null ? -1 : shown);
    function tick() {
      const last = rows.length ? rows[rows.length - 1].clock : null;
      const end = last ? last.from + clip.game.n : null;
      if (last && turn == null && time >= end && rang !== last.from) { rang = last.from; if (time - end < 4) buzz(); }
      const at = moment();
      const seen = past().filter((r) => r.clock).pop();
      // A ball let go before the buzzer is still coming down, so the number is said a moment later.
      if (seen && told !== seen.clock.from && at >= seen.clock.from + clip.game.n + 2.6) {
        told = seen.clock.from;
        const o = B.roundsOf(clip, past(), at).find((x) => x.t0 === told);
        const up = B.upNext(clip, past(), { turn, now: at }).num;
        if (o && at - o.t1 < 6) announce('make', 'Time', B.ending(clip.game, o), B.crew(clip).length > 1 ? `${B.nameOf(up)} is next` : null);
      }
      const left = B.upNext(clip, past(), { turn, now: at }).left;
      const says = left == null ? null : Math.ceil(left);
      if (says !== face) { face = says; tell(); }
    }
    // The browser only lets a click start a sound, so it is made ready in one.
    function horn() { if (!sound && B.timed(clip) && buzzes()) try { sound = new AudioContext(); } catch (e) { sound = null; } }
    function buzz() {
      if (!sound || !buzzes()) return;
      sound.resume();
      const [t, out] = [sound.currentTime, sound.createGain()];
      out.gain.setValueAtTime(0.0001, t); out.gain.exponentialRampToValueAtTime(0.35, t + 0.02); out.gain.setValueAtTime(0.35, t + 0.8); out.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
      out.connect(sound.destination);
      for (const f of [196, 247]) { const o = sound.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(out); o.start(t); o.stop(t + 1); }
    }
    const past = () => (when() === 'now' ? rows : rows.filter((r) => shown != null && r.t <= shown + 0.01));
    let said = 0;
    function tell() {
      score.hidden = strip.hidden = !counting();
      if (!counting()) return;
      const l = past();
      const { num, hit } = next();
      const clock = B.timed(clip) ? B.upNext(clip, l, { turn, now: moment() }) : null;
      const up = clock ? clock.num : when() === 'now' ? num : (rows.find((r) => shown == null || r.t > shown + 0.01) || { num }).num;
      const n = A.tally(l).make;
      ui.swap(score, F.score(clip, l, B.roundsOf(clip, l, moment()), { up, grew: n > said, left: clock ? clock.left : null }), hit && when() === 'now' ? h('div', { class: 'aim-game' }, h('span', {}, 'Next hitter'), h('b', {}, B.nameOf(hit))) : null, phase === 'pause' ? h('div', { class: 'aim-game' }, h('b', {}, 'Paused')) : null, slow ? h('div', { class: 'aim-slow' }, 'This computer is too busy to see every ball. Close other programs.') : null);
      said = n;
      ui.swap(strip, l.slice(-10).map((r) => h('button', { type: 'button', class: r.check ? 'unsure' : '', title: `${B.NAMES[r.call]}${r.check ? ', could go either way' : ''}. ${B.say(r)}`, 'aria-label': `${B.NAMES[r.call]}${r.check ? ', could go either way' : ''}, ${B.say(r)}. Put it right.`, onclick: (e) => mend(e.currentTarget, r) }, B.mark(r.call, 24))));
    }
    function call(r) {
      if (!r) return;
      const over = clip.game ? B.closing(clip.game, r) : null;
      const end = over ? h('b', {}, over) : null;
      show(r.call, [h('strong', {}, B.NAMES[r.call]), h('span', {}, [B.crew(clip).length > 1 ? B.nameOf(r.num) : '', r.call === 'make' ? '' : B.say(r), B.facts(r)[0]].filter(Boolean).join(' · ')), r.check ? h('em', {}, 'Could go either way') : null, end], end ? 6000 : 2600);
    }
    const announce = (tone, big, line, more) => show(tone, [h('strong', {}, big), h('span', {}, line), more ? h('b', {}, more) : null], 5000);
    function show(tone, parts, ms) {
      shout.className = `aim-shout live ${tone}`;
      ui.swap(shout, ...parts);
      shout.hidden = false;
      clearTimeout(show.t);
      show.t = setTimeout(() => { shout.hidden = true; }, ms);
    }
    function place() {
      const b = on.box();
      Object.assign(svg.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
      svg.setAttribute('viewBox', `0 0 ${b.w} ${b.h}`);
      const { P } = clip && phase !== 'off' ? lens() : {};
      svg.toggleAttribute('hidden', !P);
      if (!P) return;
      const k = b.h / 1000;
      const to = (o) => { const [X, Y, Z] = VB.track.place(P, ...A.back(o, ofSide(), half())); return Z > 0.3 ? [X * k, Y * k] : null; };
      const t = shown == null ? -1 : shown;
      const now = rows.filter((r) => r.r && t >= r.set.p[0][0] - 0.02 && t <= r.t + 1.3).pop();
      const ahead = rows.find((r) => r.t > t);
      svg.replaceChildren(...F.scene(to, { aim: panel ? drill.T : (now || ahead || next()).T || drill.T, now, t }));
    }
    let done = null; // the last set the late picture has come past
    function drawn(t) {
      shown = t;
      if (!clip || phase === 'off') return;
      place();
      if (when() !== 'late') return;
      const r = rows.filter((x) => x.t <= t + 0.01).pop();
      if (r && r.set.id !== done) { done = r.set.id; tell(); if (t - r.t < 0.5) call(r); }
    }
    // One of the last sets, put right without stopping.
    function mend(anchor, r) {
      const x = clip.sets.find((o) => o.id === r.set.id);
      if (!x) return;
      const to = (fn) => async () => { fn(); again(); await keep(); };
      const crew = B.crew(clip);
      ui.menu(anchor, [...A.CALLS.map((k) => ({ label: B.NAMES[k], checked: r.call === k, run: to(() => { x.call = k; }) })), '-', { label: 'Not a set', run: to(() => { x.out = true; }) },
        ...(crew.length > 1 ? ['-', { heading: 'Who set it' }, ...crew.map((n) => ({ label: B.nameOf(n), checked: r.num === n, run: to(() => { x.turn = n; }) }))] : [])]);
    }
    function undo() {
      const r = past().slice(-1)[0];
      const x = r && clip.sets.find((o) => o.id === r.set.id);
      if (!x) return on.say('No set to take back');
      x.out = true;
      again(); keep();
      on.say('Last set taken out');
    }
    function pass() {
      const crew = B.crew(clip);
      if (crew.length < 2 && !B.timed(clip)) return;
      const running = !B.timed(clip) || B.upNext(clip, rows, { turn, now: time }).left != null || turn != null;
      turn = crew.length < 2 ? crew[0] || '' : running ? crew[(crew.indexOf(next().num) + 1) % crew.length] : next().num;
      face = null;
      tell(); place(); on.changed();
      on.say(B.timed(clip) ? `${B.nameOf(turn) || 'A new clock'}: the clock starts with the first set` : `${B.nameOf(turn)} is up`);
    }

    /* ---------- the end ---------- */
    async function finish({ ask: show = true } = {}) {
      if (!clip) return;
      const mine = clip;
      const live = counting();
      const L = on.late();
      while (cuts.length) take(cuts.shift());
      phase = 'off'; panel = false; side.hidden = true; on.root.classList.remove('drilling');
      if (on.finder()) on.finder().tap(null);
      if (judge) judge.stop();
      judge = null;
      const got = rows;
      mine.until = r3(time);
      const ends = B.results(B.gameOf(mine).rounds);
      if (sound) { sound.close().catch(() => {}); sound = null; }
      const packed = film;
      const full = bytes > MOST;
      [clip, rows, rounds, frames, film, bytes, cuts, turn, done, said] = [null, [], [], [], [], 0, [], null, null, 0];
      score.hidden = shout.hidden = strip.hidden = true;
      svg.toggleAttribute('hidden', true);
      on.changed();
      await saving;
      if (!live || !mine.sets.length) { if (live) on.say('No sets were counted'); return; }
      let note = full ? 'The film stops before the end, to save room. The count is whole.' : '';
      try {
        const cut = L && join(packed);
        if (cut) {
          const blob = L.pack(cut.pieces);
          await store.setKV(B.FILM + mine.video.id, blob);
          mine.video.size = blob.size;
          for (const x of mine.sets) { x.real = r3(x.t0); const by = cut.at(x.t0) - x.t0; x.t0 = r3(x.t0 + by); if (x.t1) x.t1 = r3(x.t1 + by); if (x.p) x.p = x.p.map(([t, ...o]) => [r3(t + by), ...o]); }
          if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
        } else note = 'There is no film of this count. The count is kept.';
      } catch (e) { note = e.name === 'QuotaExceededError' ? 'There was no room in this browser for the film. The count is kept.' : `The film could not be kept: ${e.message} The count is kept.`; }
      mine.half = mine.half || 1;
      mine.read = Date.now();
      await B.keep(mine);
      if (!show) return mine;
      const n = A.tally(got);
      ui.modal('Count saved', h('div', { class: 'aim-end' }, h('div', { class: 'aim-big' }, h('strong', {}, String(n.make)), h('span', {}, `/ ${n.n}`)), h('p', {}, `${VB.stats.pct(n.pct)} in the target. Best streak ${n.best}.`), ends.length ? h('ul', {}, ends.map((o) => h('li', {}, [o.match ? '' : B.nameOf(o.num), o.done ? B.ending(mine.game, o) : `not finished, ${B.standing(mine.game, o)}`].filter(Boolean).join(': ')))) : null, note ? h('p', { class: 'aim-warn' }, note) : null),
        [{ label: 'Throw it away', run: () => { B.drop(mine); } }, { label: 'Back to the replay', run() {} }, { label: 'See every set', kind: 'primary', run: () => { on.closed(mine); } }]);
      return mine;
    }
    const r3 = (v) => Math.round(v * 1000) / 1000;
    // The stretches one after another, without the time between them, and where a moment of the practice is on that film.
    function join(list) {
      if (!list.length) return null;
      let by = -list[0].ts;
      const marks = [[list[0].ts / 1e6, by / 1e6]];
      const pieces = list.map((c, i) => {
        const was = list[i - 1];
        if (was && c.ts - was.ts > 250000) { by -= c.ts - was.ts - 33333; marks.push([c.ts / 1e6, by / 1e6]); }
        const on_ = list[i + 1];
        return { data: c.data, type: c.key ? 'key' : 'delta', ts: c.ts + by, dur: on_ && on_.ts - c.ts <= 250000 ? on_.ts - c.ts : 33333 };
      });
      return { pieces, at: (t) => { let k = marks[0][1]; for (const [from, o] of marks) if (t >= from - 0.02) k = o; return t + k; } };
    }

    // Pictures a second the ball is looked for in. Under about 20, sets get lost.
    const rate = () => { const f = frames.filter((x) => x.t > frames[frames.length - 1].t - 4); return f.length > 9 ? (f.length - 1) / (f[f.length - 1].t - f[0].t) : null; };
    const keys = { n: pass, c: pause, u: undo };
    /* The buttons for the bar while counting. b: how the bar makes one. */
    const bar = (b) => [b('Drill', () => (panel ? shut() : open()), { on: panel }), b(phase === 'pause' ? 'Count again' : 'Pause the count', pause, { title: 'C' }), B.crew(clip).length > 1 || B.timed(clip) ? b(B.crew(clip).length > 1 ? 'Next setter' : 'New clock', pass, { title: 'N' }) : null, b('Take back', undo, { title: 'Not a set after all (U)' }), b('Finish the count', () => finish(), { cls: 'finish' })];
    return { open, shut, finish, drawn, place, aimed, bar, key: (k) => (counting() && keys[k]) || null, get counting() { return counting(); }, get panel() { return panel; }, get clip() { return clip; }, get rate() { return rate(); }, get rows() { return rows; }, get rounds() { return rounds; } };
  };
})();
