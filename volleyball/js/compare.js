/*
 * Two clips side by side, lined up at contact and played as one.
 * Contact is the time each swing was tagged at. The coach can move it frame by frame, and that is remembered.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const [PRE, POST, FRAME] = [2.5, 1.5, 1 / 30];
  const RATES = [0.1, 0.25, 0.5, 1];
  const canCompare = (r) => !r.point && r.a && Number.isFinite(r.a.t);

  /* A clip worth putting beside this one: the same kind of set by the same hitter that ended the other way. */
  function partner(row, pool) {
    const good = (r) => r.result === 'kill';
    const score = (r) => (r.a.num === row.a.num && r.a.team === row.a.team && r.m === row.m ? 4 : 0) + (r.a.type && r.a.type === row.a.type ? 2 : 0) + (good(r) !== good(row) ? 1 : 0);
    return pool.filter((r) => r !== row).sort((a, b) => score(b) - score(a))[0] || null;
  }

  VB.compare = function compare(row, pool) {
    pool = pool.filter(canCompare);
    const mate = partner(row, pool);
    if (!canCompare(row) || !mate) return ui.toast('Two clips are needed to compare.');
    let rate = 0.25;
    let playing = false;
    let pos = -1; // seconds from contact, the same for both
    let raf = 0;
    let turn = 0; // the newest request wins

    const speeds = new Map(); // how long each set hung, for matches that have exact times
    const hang = (r) => {
      if (r.touch || !r.a.rally) return null;
      if (!speeds.has(r.m)) { const pack = store.ralliesOf(r.m.id); speeds.set(r.m, pack ? VB.touches.setTimes(pack, store.attacksOf(r.m.id)) : new Map()); }
      return speeds.get(r.m).get(r.a.id) || null;
    };
    const facts = (r) => {
      if (r.say) return r.say;
      const sec = hang(r);
      return [r.touch ? VB.touches.say(r) : VB.court.describe(r), `${r.m.title}, set ${r.set}, ${r.own}–${r.opp}`, sec ? `Set to hit ${sec.toFixed(2)} s` : ''].filter(Boolean);
    };

    function pane(first, name) {
      let r = first;
      const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'on', label: 'On' }], onprev() {}, onnext() {} });
      player.video.muted = true;
      const at = () => r.a.t + (r.a.contactFix || 0);
      const view = h('div', { class: 'cmp-view' }, player.screens);
      const says = h('div', { class: 'cmp-facts' });
      if (pool.some((x) => x.paths)) VB.trail.layer(player, () => r.paths);
      const groups = new Map();
      pool.forEach((x, i) => { const g = x.group || `${VB.store.data.teams.get(x.a.team === 'A' ? x.m.teamA : x.m.teamB).name} #${x.a.num || '?'}`; groups.set(g, [...(groups.get(g) || []), h('option', { value: String(i) }, x.label || `${x.touch ? VB.touches.say(x) : VB.court.describe(x).replace(/^#\S+ · /, '')} (set ${x.set}, ${x.own}–${x.opp}${groups.size > 1 || pool.some((y) => y.m !== x.m) ? ', ' + x.m.title : ''})`)]); });
      const pick = h('select', { class: 'dark', 'aria-label': name, onchange: () => { r = pool[+pick.value]; pick.blur(); zoomTo(1); open(); } }, [...groups].map(([label, os]) => h('optgroup', { label }, os)));
      const move = (d) => {
        r.a.contactFix = Math.round(((r.a.contactFix || 0) + d * FRAME) * 1000) / 1000 || 0;
        if (r.moved) r.moved(); else if (!r.touch && store.data.attacks.get(r.a.id) === r.a) store.put('attacks', r.a);
        paintFacts(); hold();
      };
      const zoom = VB.zoomer(view, player.screens, { tap: () => toggle(), changed: (k) => { out.disabled = k <= 1; } });
      const { place, to: zoomTo } = zoom;
      const btn = (label, text, fn, cls = '') => h('button', { type: 'button', class: `btn dark small ${cls}`, 'aria-label': `${name}: ${label}`, title: label, onclick: (e) => { fn(e); if (e.detail) e.currentTarget.blur(); } }, text);
      const out = btn('zoom out', '−', () => zoomTo(zoom.k / 1.4));
      const flip = btn('mirror', 'Mirror', () => flip.setAttribute('aria-pressed', zoom.mirror()));
      flip.setAttribute('aria-pressed', 'false');
      const early = h('span', { class: 'cmp-fix' });
      function paintFacts() {
        const [big, ...rest] = facts(r);
        ui.swap(says, h('strong', {}, big), h('span', {}, rest.join(' · ')));
        const n = Math.round((r.a.contactFix || 0) / FRAME);
        early.textContent = n ? `${n > 0 ? '+' : '−'}${Math.abs(n)}` : 'as tagged';
      }
      async function open() {
        pick.value = String(pool.indexOf(r));
        paintFacts();
        const c = VB.clipOf(r);
        const ok = await player.load(c.match, c.video);
        if (ok) await hold();
        return ok;
      }
      const el = h('section', { class: 'cmp-pane', 'aria-label': name }, h('div', { class: 'cmp-top' }, pick), view,
        h('div', { class: 'cmp-tools' }, says, h('span', { class: 'grow' }), out, btn('zoom in', '+', () => zoomTo(zoom.k * 1.4)), flip,
          h('span', { class: 'cmp-nudge' }, h('span', { class: 'mini-label' }, 'Contact'), btn('contact is one frame earlier', '‹', () => move(-1)), early, btn('contact is one frame later', '›', () => move(1)))));
      return { el, player, open, at, video: player.video, place, get row() { return r; } };
    }

    const [A, B] = [pane(row, 'Left clip'), pane(mate, 'Right clip')];
    const both = [A, B];
    const scrub = h('input', { type: 'range', class: 'scrub', min: -PRE, max: POST, step: 0.005, value: pos, 'aria-label': 'Seconds from contact' });
    const clock = h('span', { class: 'time' });
    const playBtn = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause (Space)' }, ui.icon('play'));
    const speedBox = h('span');
    const paintSpeeds = () => ui.swap(speedBox, ui.segmented(RATES.map((r) => ({ value: r, label: r + 'x' })), rate, (r) => { rate = r; both.forEach((p) => { p.video.playbackRate = r; }); paintSpeeds(); }, 'Speed'));
    function paint() {
      scrub.value = pos;
      scrub.style.setProperty('--p', ((pos + PRE) / (PRE + POST)) * 100 + '%');
      clock.textContent = Math.abs(pos) < FRAME / 2 ? 'Contact' : `${pos > 0 ? '+' : '−'}${Math.abs(pos).toFixed(2)} s`;
      playBtn.replaceChildren(ui.icon(playing ? 'pause' : 'play'));
    }
    const settled = (v) => (v.seeking ? new Promise((ok) => { const go = () => { v.removeEventListener('seeked', go); clearTimeout(w); ok(); }; const w = setTimeout(go, 1500); v.addEventListener('seeked', go); }) : Promise.resolve());
    // Put both on the same moment, and wait until the pictures are there.
    async function hold(t = pos) {
      pos = Math.max(-PRE, Math.min(POST, t));
      for (const p of both) if (p.player.ready) p.video.currentTime = Math.max(0, p.at() + pos);
      paint();
      await Promise.all(both.map((p) => settled(p.video)));
    }
    function stop() { playing = false; turn++; cancelAnimationFrame(raf); both.forEach((p) => p.video.pause()); paint(); }
    async function play() {
      if (!both.every((p) => p.player.ready)) return;
      const mine = ++turn;
      playing = true;
      await hold(pos >= POST - FRAME ? -PRE : pos);
      if (mine !== turn) return;
      both.forEach((p) => { p.video.playbackRate = rate; });
      await Promise.all(both.map((p) => p.video.play().catch(() => {})));
      if (mine === turn) raf = requestAnimationFrame(tick);
    }
    const toggle = () => (playing ? stop() : play());
    const step = (n) => { if (playing) stop(); hold(Math.round(pos / FRAME + n) * FRAME); };
    // The left clip leads and the right one is held to it: a touch faster or slower, or a jump if it is far off.
    function tick() {
      if (!playing) return;
      pos = A.video.currentTime - A.at();
      const off = B.video.currentTime - B.at() - pos;
      if (Math.abs(off) > 0.3) B.video.currentTime = B.at() + pos;
      else B.video.playbackRate = Math.max(0.0625, rate * (Math.abs(off) > 0.008 ? 1 - Math.max(-0.4, Math.min(0.4, off * 4)) : 1));
      if (pos >= POST || A.video.ended || B.video.ended) { pos = -PRE; both.forEach((p) => p.video.pause()); play(); return; }
      paint();
      raf = requestAnimationFrame(tick);
    }
    scrub.addEventListener('input', () => { if (playing) stop(); hold(+scrub.value); });
    scrub.addEventListener('change', () => scrub.blur());
    playBtn.addEventListener('click', (e) => { toggle(); if (e.detail) playBtn.blur(); });
    const jump = (label, icon, fn) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: (e) => { fn(); if (e.detail) e.currentTarget.blur(); } }, ui.icon(icon));

    const root = h('dialog', { class: 'watch compare', 'aria-label': 'Compare two clips' },
      h('div', { class: 'watch-head' }, h('h2', {}, 'Compare'), h('span', { class: 'muted' }, 'Lined up at contact'), h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      h('div', { class: 'cmp-body' }, A.el, B.el),
      h('div', { class: 'playbar' }, jump('Back one frame (,)', 'back1', () => step(-1)), playBtn, jump('Forward one frame (.)', 'fwd1', () => step(1)),
        h('button', { type: 'button', class: 'btn dark', onclick: (e) => { stop(); hold(0); if (e.detail) e.currentTarget.blur(); } }, 'Contact ', h('kbd', {}, 'C')),
        h('div', { class: 'scrubwrap' }, h('div', { class: 'ticks', 'aria-hidden': 'true' }, h('i', { style: { left: (PRE / (PRE + POST)) * 100 + '%' } })), scrub), clock, speedBox));
    function onKey(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root) return;
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'))) return;
      const go = { ' ': toggle, ',': () => step(-1), '.': () => step(1), ArrowLeft: () => step(-1), ArrowRight: () => step(1), c: () => { stop(); hold(0); }, '[': () => next(-1), ']': () => next(1) }[e.key];
      if (go) { e.preventDefault(); go(); }
    }
    const next = (d) => { rate = RATES[Math.max(0, Math.min(RATES.length - 1, RATES.indexOf(rate) + d))]; both.forEach((p) => { p.video.playbackRate = rate; }); paintSpeeds(); };
    const size = new ResizeObserver(() => both.forEach((p) => p.place()));
    function close() { stop(); size.disconnect(); document.removeEventListener('keydown', onKey); both.forEach((p) => p.player.destroy()); root.close(); root.remove(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(root);
    paintSpeeds(); paint();
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    size.observe(A.el);
    Promise.all(both.map((p) => p.open())).then((ok) => { if (root.isConnected && ok.every(Boolean)) { pos = -1; play(); } });
    return { both, hold, get pos() { return pos; }, close };
  };
  VB.compare.can = canCompare;
})();
