/*
 * Marking a hitter's run-up frame by frame. The coach stops the film on each moment and presses its number; nothing is found
 * automatically. The marks stay on the attack, in seconds of its film.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const P = VB.approach;
  const [PRE, POST, FRAME] = [2.4, 0.6, 1 / 30];
  const RATES = [0.1, 0.25, 0.5, 1];

  // rows: one hitter's attacks. from: the one to start on. closed: when the screen shuts.
  VB.markSteps = function markSteps(rows, { title, from, closed }) {
    let i = Math.max(0, from ? rows.indexOf(from) : rows.findIndex((r) => !P.whole(r.a)));
    let rate = 0.25;
    const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'on', label: 'On' }], onprev() {}, onnext() {} });
    const v = player.video;
    v.muted = true;
    const view = h('div', { class: 'cmp-view' }, player.screens);
    const zoom = VB.zoomer(view, player.screens, { tap: () => toggle() });
    const a = () => rows[i].a;
    const tagged = () => a().t + (a().contactFix || 0);
    const next = () => P.MARKS.find((m) => !(a().steps && Number.isFinite(a().steps[m.id]))) || null;

    // Exact set times from a stats file put the film on the set to start with.
    const packs = new Map();
    const hang = (r) => { if (!packs.has(r.m)) { const p = store.ralliesOf(r.m.id); packs.set(r.m, p ? VB.touches.setTimes(p, store.attacksOf(r.m.id)) : new Map()); } return packs.get(r.m).get(r.a.id); };
    const near = (id) => { const s = a().steps || {}; if (Number.isFinite(s[id])) return s[id]; const c = P.contact(a()); return id === 'set' && hang(rows[i]) ? c - hang(rows[i]) : Math.max(c + P.GUESS[id], id === 'plant' && s.start ? s.start + 0.2 : 0, id === 'jump' && s.plant ? s.plant + 0.1 : 0); };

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
    const wipe = h('button', { type: 'button', class: 'btn dark', onclick: blur(() => { delete a().steps; keep(); paint(); seek(near('set')); }) }, 'Clear marks');

    const keep = () => { if (store.data.attacks.get(a().id) === a()) store.put('attacks', a()); };
    const seek = (t) => { v.pause(); v.currentTime = Math.max(0, t); };
    const step = (n) => seek(v.currentTime + n * FRAME);
    function toggle() { if (!player.ready) return; if (!v.paused) return v.pause(); if (v.currentTime > P.contact(a()) + POST - 0.05) v.currentTime = P.contact(a()) - 1.6; v.playbackRate = rate; v.play().catch(() => {}); }
    const paintSpeeds = () => ui.swap(speedBox, ui.segmented(RATES.map((r) => ({ value: r, label: r + 'x' })), rate, (r) => { rate = r; v.playbackRate = r; paintSpeeds(); }, 'Speed'));
    const slower = (d) => { rate = RATES[Math.max(0, Math.min(RATES.length - 1, RATES.indexOf(rate) + d))]; v.playbackRate = rate; paintSpeeds(); };

    function mark(id) {
      if (!player.ready || v.seeking) return;
      v.pause();
      if (Math.abs(v.currentTime - tagged()) > PRE + 3) return ui.toast('The film is not at this swing. If its tags and film are out of step, line them up in the film room first.');
      const t = Math.round(v.currentTime * 1000) / 1000;
      const s = { ...(a().steps || {}), [id]: t };
      const run = ['start', 'plant', 'jump', 'hit'];
      const said = (k) => VB.byId(P.MARKS, k).label.toLowerCase();
      const bad = run.map((k, n) => [k, run[n + 1]]).find(([x, y]) => y && s[x] != null && s[y] != null && s[x] >= s[y]) || (s.set != null && s.hit != null && s.set >= s.hit ? ['set', 'hit'] : null);
      if (bad) return ui.toast(`The ${said(bad[1])} has to come after the ${said(bad[0])}. Move the film, or mark the ${said(bad[0] === id ? bad[1] : bad[0])} again.`);
      if (id !== 'hit' && s.hit == null && t >= tagged()) return ui.toast('That is after contact. Mark contact first if its time is off.');
      // With the run marked, contact stays where it was tagged unless the coach moves it.
      if (s.hit == null && ['set', ...run.slice(0, 3)].every((k) => s[k] != null)) s.hit = Math.round(tagged() * 1000) / 1000;
      a().steps = s;
      keep();
      paint();
      const n = next();
      if (n) seek(near(n.id));
    }

    function paint() {
      const r = rows[i];
      const s = a().steps || {};
      const n = next();
      ui.swap(says, h('strong', {}, VB.court.describe(r)), h('span', {}, `${r.m.title}, set ${r.set}, ${r.own}–${r.opp}${r.a.pass == null ? '' : `, ${r.a.pass} pass`}`));
      marks.replaceChildren(...P.MARKS.map((m) => {
        const has = Number.isFinite(s[m.id]);
        const asTagged = m.id === 'hit' && has && Math.abs(s.hit - tagged()) < 0.002;
        const text = !has ? (m === n ? 'Mark this next' : '–') : m.id === 'set' || s.set == null ? (asTagged ? 'As tagged' : 'Marked') : `${s[m.id] < s.set ? '−' : '+'}${Math.abs(s[m.id] - s.set).toFixed(2)} s${asTagged ? ', as tagged' : ''}`;
        return h('div', { class: `mark${m === n ? ' next' : ''}${has ? ' has' : ''}` },
          h('button', { type: 'button', class: 'mark-set', title: m.long, onclick: blur(() => mark(m.id)) }, h('kbd', {}, m.key), h('b', {}, m.label), h('small', {}, text)),
          has ? h('button', { type: 'button', class: 'linkbtn', 'aria-label': `Show the ${m.label.toLowerCase()} on film`, onclick: blur(() => seek(s[m.id])) }, 'Show') : null);
      }));
      const k = P.measure(a());
      result.replaceChildren(...(k ? [h('b', {}, `Left ${Math.abs(k.leave).toFixed(2)} s ${k.leave < 0 ? 'before' : 'after'} the set. `), `First step to takeoff ${k.run.toFixed(2)} s, plant to takeoff ${k.gather.toFixed(2)} s, takeoff to contact ${k.air.toFixed(2)} s.`]
        : [n ? h('b', {}, `${n.long}. `) : null, ...(n ? ['Go frame by frame with ', h('kbd', {}, ','), ' ', h('kbd', {}, '.'), ' and press ', h('kbd', {}, n.key), ' when you see it.'] : ['The order of these marks cannot be right. Mark them again.'])].filter(Boolean)));
      wipe.hidden = !a().steps;
      const done = rows.filter((x) => P.whole(x.a)).length;
      count.textContent = `${done} of ${rows.length} marked`;
      go.hidden = rows.length < 2;
      ticks.replaceChildren(...P.MARKS.filter((m) => s[m.id] != null).map((m) => h('i', { class: 'ink', style: { left: ((s[m.id] - P.contact(a()) + PRE) / (PRE + POST)) * 100 + '%' } })));
      tick();
    }
    function tick() {
      const pos = v.currentTime - P.contact(a());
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
      if (await player.load(c.match, c.video)) { const m = next(); seek(m ? near(m.id) : a().steps.set); paint(); }
    }
    // The next one that has no marks yet.
    function onward() { const n = rows.findIndex((r, k) => k > i && !P.whole(r.a)); const m = n < 0 ? rows.findIndex((r) => !P.whole(r.a)) : n; if (m < 0) ui.toast('Every swing here is marked.'); open(m < 0 ? i + 1 : m); }

    const count = h('span', { class: 'muted' });
    const btn = (icon, label, fn) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: blur(fn) }, ui.icon(icon));
    scrub.addEventListener('input', () => seek(P.contact(a()) + +scrub.value));
    scrub.addEventListener('change', () => scrub.blur());
    playBtn.addEventListener('click', blur(toggle));
    let raf = 0;
    const spin = () => { tick(); raf = v.paused ? 0 : requestAnimationFrame(spin); };
    for (const k of ['play', 'pause', 'seeked']) v.addEventListener(k, () => { cancelAnimationFrame(raf); spin(); });

    const root = h('dialog', { class: 'watch marking', 'aria-label': 'Approach timing' },
      h('div', { class: 'watch-head' }, h('h2', {}, `Approach timing, ${title}`), count, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      view,
      h('div', { class: 'marks-bar' }, h('div', { class: 'marks-top' }, says, h('span', { class: 'grow' }), wipe, go), marks, result),
      h('div', { class: 'playbar' }, btn('prev', 'Previous swing', () => open(i - 1)), btn('back1', 'Back one frame (,)', () => step(-1)), playBtn, btn('fwd1', 'Forward one frame (.)', () => step(1)), btn('next', 'Next swing', () => open(i + 1)),
        h('div', { class: 'scrubwrap' }, ticks, scrub), clock, speedBox));
    function onKey(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root) return;
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'))) return;
      const m = P.MARKS.find((x) => x.key === e.key);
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
  };
})();
