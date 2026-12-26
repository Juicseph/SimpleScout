/*
 * Marking moments frame by frame: a hitter's run-up, or when each blocker leaves the floor. The coach stops the film on each
 * moment and presses its number; nothing is found automatically. The marks stay on the attack, in seconds of its film.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const FRAME = 1 / 30;
  const RATES = [0.1, 0.25, 0.5, 1];

  /*
   * rows: attacks. from: the one to start on. closed: when the screen shuts. spec says what is marked:
   *   name, pre and post (seconds of film around contact), marks(row): [{ id, key, label, long }], at(attack, id), contact(attack),
   *   done(attack), any(attack), clear(attack), put(row, id, t, tagged): what is wrong, or nothing, near(row, id, hang), first(row),
   *   text(row, mark, tagged), says(row, next mark), next(row).
   */
  function markFilm(rows, spec, { title, from, closed }) {
    const { pre: PRE, post: POST } = spec;
    let i = Math.max(0, from ? rows.indexOf(from) : rows.findIndex((r) => !spec.done(r.a)));
    let rate = 0.25;
    const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'on', label: 'On' }], onprev() {}, onnext() {} });
    const v = player.video;
    v.muted = true;
    const view = h('div', { class: 'cmp-view' }, player.screens);
    const zoom = VB.zoomer(view, player.screens, { tap: () => toggle() });
    const a = () => rows[i].a;
    const tagged = () => a().t + (a().contactFix || 0);
    const next = () => spec.next(rows[i]);

    // Exact set times from a stats file put the film on the set to start with.
    const packs = new Map();
    const hang = (r) => { if (!packs.has(r.m)) { const p = store.ralliesOf(r.m.id); packs.set(r.m, p ? VB.touches.setTimes(p, store.attacksOf(r.m.id)) : new Map()); } return packs.get(r.m).get(r.a.id); };
    const near = (id) => (Number.isFinite(spec.at(a(), id)) ? spec.at(a(), id) : spec.near(rows[i], id, hang));

    const says = h('div', { class: 'cmp-facts' });
    const marks = h('div', { class: 'marks', role: 'group', 'aria-label': 'Moments' });
    const result = h('p', { class: 'marks-say', 'aria-live': 'polite' });
    const scrub = h('input', { type: 'range', class: 'scrub', min: -PRE, max: POST, step: 0.005, 'aria-label': 'Seconds from contact' });
    const ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' });
    const clock = h('span', { class: 'time' });
    const playBtn = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause (Space)' }, ui.icon('play'));
    const speedBox = h('span');
    const blur = (fn) => (e) => { fn(); if (e.detail) e.currentTarget.blur(); };
    const go = h('button', { type: 'button', class: 'btn primary', onclick: blur(() => onward()) }, 'Next swing ', h('kbd', {}, '↵'));
    const wipe = h('button', { type: 'button', class: 'btn dark', onclick: blur(() => { spec.clear(a()); keep(); paint(); seek(near(spec.marks(rows[i])[0].id)); }) }, 'Clear marks');

    const keep = () => { if (store.data.attacks.get(a().id) === a()) store.put('attacks', a()); };
    const seek = (t) => { v.pause(); v.currentTime = Math.max(0, t); };
    const step = (n) => seek(v.currentTime + n * FRAME);
    function toggle() { if (!player.ready) return; if (!v.paused) return v.pause(); if (v.currentTime > spec.contact(a()) + POST - 0.05) v.currentTime = spec.contact(a()) - 1.6; v.playbackRate = rate; v.play().catch(() => {}); }
    const paintSpeeds = () => ui.swap(speedBox, ui.segmented(RATES.map((r) => ({ value: r, label: r + 'x' })), rate, (r) => { rate = r; v.playbackRate = r; paintSpeeds(); }, 'Speed'));
    const slower = (d) => { rate = RATES[Math.max(0, Math.min(RATES.length - 1, RATES.indexOf(rate) + d))]; v.playbackRate = rate; paintSpeeds(); };

    function mark(id) {
      if (!player.ready || v.seeking) return;
      v.pause();
      if (Math.abs(v.currentTime - tagged()) > PRE + 3) return ui.toast('The film is not at this swing. If its tags and film are out of step, line them up in the film room first.');
      const wrong = spec.put(rows[i], id, Math.round(v.currentTime * 1000) / 1000, Math.round(tagged() * 1000) / 1000);
      if (wrong) return ui.toast(wrong);
      keep();
      paint();
      const n = next();
      if (n) seek(near(n.id));
    }

    function paint() {
      const r = rows[i];
      const n = next();
      const all = spec.marks(r);
      ui.swap(says, h('strong', {}, VB.court.describe(r)), h('span', {}, `${r.m.title}, set ${r.set}, ${r.own}–${r.opp}${r.a.pass == null ? '' : `, ${r.a.pass} pass`}`));
      marks.replaceChildren(...all.map((m) => {
        const t = spec.at(a(), m.id);
        const has = Number.isFinite(t);
        const now = !!n && m.id === n.id;
        return h('div', { class: `mark${now ? ' next' : ''}${has ? ' has' : ''}` },
          h('button', { type: 'button', class: 'mark-set', title: m.long, onclick: blur(() => mark(m.id)) }, h('kbd', {}, m.key), h('b', {}, m.label), h('small', {}, has ? spec.text(r, m, tagged()) : now ? 'Mark this next' : '–')),
          has ? h('button', { type: 'button', class: 'linkbtn', 'aria-label': `Show the ${m.label.toLowerCase()} on film`, onclick: blur(() => seek(t)) }, 'Show') : null);
      }));
      result.replaceChildren(...spec.says(r, n).filter(Boolean));
      wipe.hidden = !spec.any(a());
      const done = rows.filter((x) => spec.done(x.a)).length;
      count.textContent = `${done} of ${rows.length} marked`;
      go.hidden = rows.length < 2;
      ticks.replaceChildren(...all.map((m) => spec.at(a(), m.id)).filter(Number.isFinite).map((t) => h('i', { class: 'ink', style: { left: ((t - spec.contact(a()) + PRE) / (PRE + POST)) * 100 + '%' } })));
      tick();
    }
    function tick() {
      const pos = v.currentTime - spec.contact(a());
      if (!scrub.matches(':active')) scrub.value = pos;
      scrub.style.setProperty('--p', Math.max(0, Math.min(100, ((pos + PRE) / (PRE + POST)) * 100)) + '%');
      clock.textContent = Math.abs(pos) < FRAME / 2 ? 'Contact' : `${pos > 0 ? '+' : '−'}${Math.abs(pos).toFixed(2)} s`;
      playBtn.replaceChildren(ui.icon(v.paused ? 'play' : 'pause'));
      if (!v.paused && pos > POST) v.pause();
    }
    async function open(n) {
      i = (n + rows.length) % rows.length;
      paint();
      const c = VB.clipOf(rows[i]);
      if (await player.load(c.match, c.video)) { const m = next(); seek(m ? near(m.id) : spec.first(rows[i])); paint(); }
    }
    // The next one that has no marks yet.
    function onward() { const n = rows.findIndex((r, k) => k > i && !spec.done(r.a)); const m = n < 0 ? rows.findIndex((r) => !spec.done(r.a)) : n; if (m < 0) ui.toast('Every swing here is marked.'); open(m < 0 ? i + 1 : m); }

    const count = h('span', { class: 'muted' });
    const btn = (icon, label, fn) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: blur(fn) }, ui.icon(icon));
    scrub.addEventListener('input', () => seek(spec.contact(a()) + +scrub.value));
    scrub.addEventListener('change', () => scrub.blur());
    playBtn.addEventListener('click', blur(toggle));
    let raf = 0;
    const spin = () => { tick(); raf = v.paused ? 0 : requestAnimationFrame(spin); };
    for (const k of ['play', 'pause', 'seeked']) v.addEventListener(k, () => { cancelAnimationFrame(raf); spin(); });

    const root = h('dialog', { class: 'watch marking', 'aria-label': spec.name },
      h('div', { class: 'watch-head' }, h('h2', {}, `${spec.name}, ${title}`), count, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      view,
      h('div', { class: 'marks-bar' }, h('div', { class: 'marks-top' }, says, h('span', { class: 'grow' }), wipe, go), marks, result),
      h('div', { class: 'playbar' }, btn('prev', 'Previous swing', () => open(i - 1)), btn('back1', 'Back one frame (,)', () => step(-1)), playBtn, btn('fwd1', 'Forward one frame (.)', () => step(1)), btn('next', 'Next swing', () => open(i + 1)),
        h('div', { class: 'scrubwrap' }, ticks, scrub), clock, speedBox));
    function onKey(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root) return;
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'))) return;
      const m = spec.marks(rows[i]).find((x) => x.key === e.key);
      const f = m ? () => mark(m.id) : { ' ': toggle, ',': () => step(-1), '.': () => step(1), ArrowLeft: () => step(-1), ArrowRight: () => step(1), ArrowUp: () => open(i - 1), ArrowDown: () => open(i + 1), Enter: onward, '[': () => slower(-1), ']': () => slower(1) }[e.key];
      if (f) { e.preventDefault(); f(); }
    }
    const size = new ResizeObserver(() => zoom.place());
    function close() { cancelAnimationFrame(raf); size.disconnect(); document.removeEventListener('keydown', onKey); player.destroy(); root.close(); root.remove(); if (closed) closed(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(root);
    paintSpeeds();
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    size.observe(view);
    open(i);
  }

  /* ---------- a hitter's run-up ---------- */
  const P = VB.approach;
  const said = (k) => VB.byId(P.MARKS, k).label.toLowerCase();
  const RUN = {
    name: 'Approach timing', pre: 2.4, post: 0.6,
    marks: () => P.MARKS, at: (a, id) => (a.steps || {})[id], contact: P.contact, done: P.whole, any: (a) => !!a.steps, clear: (a) => { delete a.steps; }, first: (r) => r.a.steps.set,
    next: (r) => P.MARKS.find((m) => !(r.a.steps && Number.isFinite(r.a.steps[m.id]))) || null,
    near(r, id, hang) {
      const [s, c] = [r.a.steps || {}, P.contact(r.a)];
      return id === 'set' && hang(r) ? c - hang(r) : Math.max(c + P.GUESS[id], id === 'plant' && s.start ? s.start + 0.2 : 0, id === 'jump' && s.plant ? s.plant + 0.1 : 0);
    },
    put({ a }, id, t, tagged) {
      const s = { ...(a.steps || {}), [id]: t };
      const run = ['start', 'plant', 'jump', 'hit'];
      const bad = run.map((k, n) => [k, run[n + 1]]).find(([x, y]) => y && s[x] != null && s[y] != null && s[x] >= s[y]) || (s.set != null && s.hit != null && s.set >= s.hit ? ['set', 'hit'] : null);
      if (bad) return `The ${said(bad[1])} has to come after the ${said(bad[0])}. Move the film, or mark the ${said(bad[0] === id ? bad[1] : bad[0])} again.`;
      if (id !== 'hit' && s.hit == null && t >= tagged) return 'That is after contact. Mark contact first if its time is off.';
      // With the run marked, contact stays where it was tagged unless the coach moves it.
      if (s.hit == null && ['set', ...run.slice(0, 3)].every((k) => s[k] != null)) s.hit = tagged;
      a.steps = s;
      return null;
    },
    text({ a }, m, tagged) {
      const s = a.steps;
      const same = m.id === 'hit' && Math.abs(s.hit - tagged) < 0.002;
      return m.id === 'set' || s.set == null ? (same ? 'As tagged' : 'Marked') : `${s[m.id] < s.set ? '−' : '+'}${Math.abs(s[m.id] - s.set).toFixed(2)} s${same ? ', as tagged' : ''}`;
    },
    says({ a }, n) {
      const k = P.measure(a);
      if (k) return [h('b', {}, `Left ${Math.abs(k.leave).toFixed(2)} s ${k.leave < 0 ? 'before' : 'after'} the set. `), `First step to takeoff ${k.run.toFixed(2)} s, plant to takeoff ${k.gather.toFixed(2)} s, takeoff to contact ${k.air.toFixed(2)} s.`];
      return n ? [h('b', {}, `${n.long}. `), 'Go frame by frame with ', h('kbd', {}, ','), ' ', h('kbd', {}, '.'), ' and press ', h('kbd', {}, n.key), ' when you see it.'] : ['The order of these marks cannot be right. Mark them again.'];
    },
  };
  VB.markSteps = (rows, o) => markFilm(rows, RUN, o); // rows: one hitter's attacks

  /* ---------- the block ---------- */
  const B = VB.blockTime;
  // Their front row from left to right, as they face the net, with 1, 2 and 3. Then the hitter's contact.
  const BLOCK = {
    name: 'Block timing', pre: 1.4, post: 0.6,
    marks: (r) => [...B.front(r).map((num, k) => ({ id: num, key: String(k + 1), label: `#${num} jumps`, long: `The feet of #${num} leave the floor` })), { id: 'hit', key: '4', label: 'Contact', long: 'The hitter’s hand meets the ball' }],
    at: B.at, contact: B.contact, done: B.any, any: (a) => !!a.blockAt, clear: (a) => { delete a.blockAt; }, first: (r) => B.contact(r.a) - 0.5,
    next: () => null, // any of the three may have jumped, so nothing comes next by itself
    near: (r, id) => B.contact(r.a) - (id === 'hit' ? 0 : 0.5),
    put({ a }, id, t, tagged) {
      const was = a.blockAt || { by: {} };
      const hit = id === 'hit' ? t : was.hit != null ? was.hit : a.steps && a.steps.hit != null ? a.steps.hit : tagged;
      const by = id === 'hit' ? was.by : { ...was.by, [id]: t };
      if (Object.values(by).some((x) => Math.abs(x - hit) > 1.2)) return 'That is more than a second from the hitter’s contact. Move the film closer, or mark contact again.';
      a.blockAt = { hit, by };
      return null;
    },
    text({ a }, m, tagged) {
      if (m.id === 'hit') return Math.abs(a.blockAt.hit - tagged) < 0.002 ? 'As tagged' : 'Marked';
      const k = B.gap(a, m.id);
      return `${Math.abs(k).toFixed(2)} s ${k < 0 ? 'after' : 'before'}, ${B.SAY[B.when(k)]}`;
    },
    says(r) {
      const got = B.front(r).filter((n) => Number.isFinite(B.at(r.a, n)));
      if (!got.length) return [h('b', {}, 'Which blockers jumped? '), 'Go frame by frame with ', h('kbd', {}, ','), ' ', h('kbd', {}, '.'), ' and press their number as the feet leave the floor. Leave out anyone who stayed down.'];
      return [h('b', {}, got.map((n) => `#${n} ${B.SAY[B.when(B.gap(r.a, n))]}`).join(', ') + '. '), 'Mark the others who jumped, or go on with ', h('kbd', {}, '↵'), '.'];
    },
  };
  VB.markBlocks = (rows, o) => markFilm(rows, BLOCK, o); // rows: attacks against the blockers' team, with a line-up
})();
