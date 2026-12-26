/*
 * The block's shadow on the real film. The coach stops on contact and clicks the ball, the blockers' hands and the diggers' feet.
 * The sums are in js/core/shadow.js. The film overlay (VB.floor) draws saved ones as the film plays past them.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, lens } = VB;
  const X = VB.shadow;
  const FRAME = 1 / 30;
  const SAY = { open: 'in the open', edge: 'on the edge', shadow: 'in the shadow' };
  const SHORT = { open: 'open', edge: 'edge', shadow: 'shadow' };
  const contact = (a) => a.t + (a.contactFix || 0);
  const f1 = (v) => Math.round(v * 10) / 10;

  /* The shade, the hands, the ball and the diggers of one swing, as SVG over the film. F: the fitted court. trail and px: from VB.floor. */
  function draw(F, a, { trail, px }) {
    const S = a.shadow;
    if (!S) return [];
    const seen = (p) => lens.fromAttack(a.from, p);
    const put = (p, z = 0) => { const q = F.toPicture(seen(p), z); return q && px(q); };
    const out = [];
    if (X.whole(a)) {
      const d = X.outlines(S).map((pts) => trail(F, pts.map((p) => [seen(p), 0])) + 'Z');
      out.push(s('g', { class: 'fl-shade' }, d.map((x) => s('path', { d: x }))));
      // From the ball past the outer hands down to the floor.
      const ends = [Math.min(...S.hands.map((k) => k[0])) - X.HALF, Math.max(...S.hands.map((k) => k[0])) + X.HALF];
      for (const x of ends) {
        const z = S.hands.slice().sort((p, q) => Math.abs(p[0] - x) - Math.abs(q[0] - x))[0][1] + X.TOP;
        const to = X.past(S.ball, x, X.OVER, z);
        out.push(s('path', { class: 'fl-sight', d: trail(F, Array.from({ length: 17 }, (_, i) => [seen([S.ball[0] + ((to[0] - S.ball[0]) * i) / 16, S.ball[1] + ((to[1] - S.ball[1]) * i) / 16]), Math.max(0.01, S.ball[2] * (1 - i / 16))])) }));
      }
    }
    for (const [x, z] of S.hands || []) out.push(s('path', { class: 'fl-hands', d: trail(F, [[seen([x - 0.3, X.OVER]), z], [seen([x + 0.3, X.OVER]), z]]) }));
    if (S.ball) { const b = put([S.ball[0], S.ball[1]], S.ball[2]); if (b) out.push(s('circle', { class: 'fl-ball', cx: f1(b[0]), cy: f1(b[1]), r: 9 })); }
    for (const q of S.dig || []) {
      const how = X.whole(a) ? X.digger(S, q) : null;
      const c = put(q);
      if (!c) continue;
      out.push(s('path', { class: 'fl-dig ' + (how || ''), d: trail(F, Array.from({ length: 25 }, (_, i) => [seen([q[0] + 0.45 * Math.cos((i / 24) * 6.2832), q[1] + 0.45 * Math.sin((i / 24) * 6.2832)]), 0])) }));
      if (how) out.push(s('text', { class: 'fl-word ' + how, x: f1(c[0]), y: f1(c[1] + 24), 'text-anchor': 'middle' }, SHORT[how]));
    }
    if (X.whole(a) && a.land && a.land[1] > 0) { const c = put(a.land); if (c) out.push(s('g', { class: 'fl-spot' }, s('circle', { cx: f1(c[0]), cy: f1(c[1]), r: 9, class: 'fl-back' }), VB.court.landMark(c, a.result === 'kill' ? 'lost' : a.result, 5))); }
    return out;
  }

  const pct = (v) => Math.round(v * 100) + '%';
  const people = (n, how) => `${n} digger${n === 1 ? '' : 's'} ${SAY[how]}`;
  /* What one marked swing says, in a sentence or three. */
  function words(a, netH) {
    const r = X.read(a, netH);
    if (!r) return null;
    const who = ['open', 'edge', 'shadow'].filter((k) => r[k]).map((k) => people(r[k], k));
    return [`The block takes away ${pct(r.taken)} of the floor a hard ball can reach.`, who.length ? ` ${who.join(', ')}.` : '',
      r.near != null && r.land !== 'net' ? ` It came down ${r.land === 'shadow' ? 'behind the block' : 'in the open floor'}, ${r.near.toFixed(1)} m from the nearest digger.` : ''];
  }

  /* rows: attack rows. from: the one to start on. closed: when the screen shuts. */
  function film(rows, { title, from, closed } = {}) {
    let i = Math.max(0, from ? rows.indexOf(from) : rows.findIndex((r) => !X.whole(r.a)));
    let step = 'ball';
    let wait = null; // hands clicked, now waiting for the floor under that blocker
    const a = () => rows[i].a;
    const player = VB.Player({ scope: 'file', bare: true, modes: [{ value: 'on', label: 'On' }], onprev() {}, onnext() {}, floor: { on: { lines: true }, shade: () => a(), onset: () => begin(), ondone: () => paint() } });
    const { video: v, floor } = player;
    v.muted = true;
    const view = h('div', { class: 'cmp-view shade-view' }, player.screens);
    const zoom = VB.zoomer(view, player.screens, { tap: (e) => click(e) });

    const says = h('div', { class: 'cmp-facts' });
    const marks = h('div', { class: 'marks', role: 'group', 'aria-label': 'What to click' });
    const result = h('p', { class: 'marks-say', 'aria-live': 'polite' });
    const off = h('span', { class: 'shade-off' });
    const count = h('span', { class: 'muted' });
    const clock = h('span', { class: 'time' });
    const scrub = h('input', { type: 'range', class: 'scrub', min: -1, max: 1, step: 0.005, 'aria-label': 'Seconds from contact' });
    const playBtn = h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Play or pause (Space)' }, ui.icon('play'));
    const blur = (fn) => (e) => { fn(); if (e.detail) e.currentTarget.blur(); };
    const go = h('button', { type: 'button', class: 'btn primary', onclick: blur(() => onward()) });
    const wipe = h('button', { type: 'button', class: 'btn dark', onclick: blur(() => { delete a().shadow; keep(); begin(); }) }, 'Clear marks');

    const keep = () => { if (store.data.attacks.get(a().id) === a()) store.put('attacks', a()); };
    const netH = () => { const c = floor.court; return c ? c.netH : undefined; };
    const S = () => a().shadow || {};
    const seek = (t) => { v.pause(); v.currentTime = Math.max(0, t); };
    const mid = () => (S().t != null ? S().t : contact(a()));
    const hop = (n) => seek(v.currentTime + n * FRAME);
    function toggle() { if (!player.ready) return; if (!v.paused) return v.pause(); if (v.currentTime > mid() + 0.95) v.currentTime = mid() - 1; v.playbackRate = 0.25; v.play().catch(() => {}); }
    const ready = () => floor.ready && floor.tall;

    function begin() { wait = null; step = !S().ball ? 'ball' : !(S().hands || []).length ? 'hands' : 'dig'; paint(); }
    function change(patch) { a().shadow = { t: Math.round(v.currentTime * 1000) / 1000, hands: [], dig: [], ...S(), ...patch }; keep(); paint(); }
    // The mark under the mouse, to take it away.
    function under(uv) {
      const F = floor.fit();
      const b = player.box();
      const hit = (p, z, far) => { const q = F.toPicture(lens.fromAttack(a().from, p), z); return q && Math.hypot((q[0] - uv[0]) * b.w, (q[1] - uv[1]) * b.h) < far / zoom.k; };
      if (step === 'hands') return (S().hands || []).findIndex((k) => hit([k[0], X.OVER], k[1], 5)); // from the side, two blockers' hands are close together
      if (step === 'dig') return (S().dig || []).findIndex((q) => hit(q, 0, 13));
      return -1;
    }
    function click(e) {
      if (!player.ready || floor.editing || e.target.closest('.cover')) return;
      if (!ready()) return ui.toast('Set up the court lines first.');
      const uv = floor.at(e);
      if (uv[0] < 0 || uv[1] < 0 || uv[0] > 1 || uv[1] > 1) return;
      v.pause();
      const ray = floor.sight(a().from)(uv);
      const spot = VB.geo.contactOf(a()) || [4.5, -0.8];
      const old = wait ? -1 : under(uv);
      if (old >= 0) { const list = step === 'hands' ? 'hands' : 'dig'; return change({ [list]: S()[list].filter((_, k) => k !== old) }); }
      if (step === 'ball') {
        const ball = X.ballAt(ray, spot);
        if (!ball) return ui.toast('That is not where a ball is hit. Click the ball in the hitter’s hand, or fix the court lines.');
        step = (S().hands || []).length ? 'dig' : 'hands';
        // Stopped on another moment than before, the old marks no longer fit the picture.
        const moved = S().t != null && Math.abs(S().t - v.currentTime) > FRAME * 0.6;
        return change({ ball, see: uv.map((n) => Math.round(n * 1e4) / 1e4), t: Math.round(v.currentTime * 1000) / 1000, ...(moved ? { hands: [], dig: [] } : {}) });
      }
      const floorAt = () => { const p = floor.fit().toFloor(uv); return p && lens.toAttack(a().from, p); };
      if (step === 'hands') {
        if (!wait && (S().hands || []).length >= 3) return ui.toast('Three blockers are marked. Click a mark to take it away.');
        if (!wait && X.along(ray)) { wait = ray; return paint(); }
        const foot = wait && floorAt();
        if (wait && (!foot || foot[1] < -0.8 || foot[1] > 2.5)) return ui.toast('That is not right behind the net. Click the floor straight under that blocker.');
        const hand = X.handAt(wait || ray, foot);
        wait = null;
        if (!hand) { paint(); return ui.toast('Those hands are not at the net. Click between the hands of a blocker, or fix the court lines.'); }
        return change({ hands: [...(S().hands || []), hand].sort((p, q) => p[0] - q[0]) });
      }
      const q = floorAt();
      if (!q || q[1] < X.OVER || q[1] > 13 || Math.abs(q[0] - 4.5) > 7.5) return ui.toast('That is not on the defenders’ side. Click the floor at a digger’s feet.');
      if ((S().dig || []).length >= 6) return ui.toast('Six are marked. Click a mark to take it away.');
      return change({ dig: [...(S().dig || []), q.map((n) => Math.round(n * 100) / 100)] });
    }
    function undo() {
      if (wait) { wait = null; return paint(); }
      const list = step === 'dig' && (S().dig || []).length ? 'dig' : (S().hands || []).length ? 'hands' : null;
      if (list) { step = list; change({ [list]: S()[list].slice(0, -1) }); }
    }
    // The ball's distance from the net is the one thing an end camera cannot see.
    function shift(d) {
      const y = Math.max(-4, Math.min(-0.1, Math.round((S().ball[1] - d) * 10) / 10));
      const ball = X.ballAt(floor.sight(a().from)(S().see), [S().ball[0], y]);
      if (ball) change({ ball });
    }

    const STEPS = [['ball', '1', 'Ball', () => (S().ball ? `${S().ball[2].toFixed(2)} m high` : '–')], ['hands', '2', 'Blockers’ hands', () => ((S().hands || []).length ? S().hands.map((k) => k[1].toFixed(2)).join(', ') + ' m high' : '–')],
      ['dig', '3', 'Diggers’ feet', () => ((S().dig || []).length ? `${S().dig.length} marked` : '–')]];
    const TELL = {
      ball: ['Stop on the moment of the hit and click the ball. ', 'Step with ', h('kbd', {}, ','), ' and ', h('kbd', {}, '.'), '. Turn the wheel to zoom in.'],
      hands: ['Click between the hands of each blocker. ', 'Then press ', h('kbd', {}, '↵'), '. ', h('kbd', {}, '⌫'), ' takes the last mark away.'],
      foot: ['Now click the floor straight under that blocker. ', 'This camera looks along the net, so it cannot see how far along the hands are.'],
      dig: ['Click the floor at each digger’s feet. ', 'Leave the blockers out.'],
    };
    function paint() {
      const r = rows[i];
      const on = ready();
      ui.swap(says, h('strong', {}, VB.court.describe(r)), h('span', {}, `${r.m.title}, set ${r.set}, ${r.own}–${r.opp}`));
      marks.replaceChildren(...STEPS.map(([id, key, label, has]) => {
        const text = has();
        return h('div', { class: `mark${step === id ? ' next' : ''}${text !== '–' ? ' has' : ''}` }, h('button', { type: 'button', class: 'mark-set', 'aria-pressed': String(step === id), disabled: !on || (id !== 'ball' && !S().ball), onclick: blur(() => pick(id)) },
          h('kbd', {}, key), h('b', {}, label), h('small', {}, text)));
      }));
      const [lead, ...rest] = TELL[wait ? 'foot' : step];
      const got = !wait && step === 'dig' && words(a(), netH());
      if (!player.ready) result.replaceChildren();
      else if (!on) {
        result.replaceChildren(h('b', {}, floor.ready ? 'The top of the net is missing. ' : 'This film has no court lines yet. '), 'They tell the app where the floor and the net are. ',
          h('button', { type: 'button', class: 'btn small dark', onclick: () => floor.setup({ net: floor.ready }) }, floor.ready ? 'Add the net' : 'Set up court lines'));
      } else if (got) result.replaceChildren(h('b', {}, got[0]), ...got.slice(1), ...((S().dig || []).length ? [] : [' ', ...TELL.dig]));
      else result.replaceChildren(h('b', {}, lead), ...rest);
      const move = on && S().ball && S().see && !X.along(floor.sight(a().from)(S().see));
      ui.swap(off, move ? [h('span', {}, 'Ball off the net'), h('button', { type: 'button', class: 'btn small dark', 'aria-label': 'Closer to the net', onclick: blur(() => shift(-0.1)) }, '−'), h('b', {}, `${Math.abs(S().ball[1]).toFixed(1)} m`),
        h('button', { type: 'button', class: 'btn small dark', 'aria-label': 'Farther from the net', onclick: blur(() => shift(0.1)) }, '+')] : null);
      wipe.hidden = !a().shadow;
      count.textContent = rows.length > 1 ? `${rows.filter((x) => X.whole(x.a)).length} of ${rows.length} marked` : '';
      go.replaceChildren(...(step === 'hands' && (S().hands || []).length ? ['Diggers ', h('kbd', {}, '↵')] : rows.length > 1 ? ['Next swing ', h('kbd', {}, '↵')] : ['Done ', h('kbd', {}, '↵')]));
      floor.paint();
      tick();
    }
    const pick = (id) => { wait = null; step = id; if (id !== 'ball' && S().t != null) seek(S().t); paint(); };
    function tick() {
      const pos = v.currentTime - mid();
      if (!scrub.matches(':active')) scrub.value = pos;
      scrub.style.setProperty('--p', Math.max(0, Math.min(100, ((pos + 1) / 2) * 100)) + '%');
      clock.textContent = Math.abs(pos) < FRAME / 2 ? 'Contact' : `${pos > 0 ? '+' : '−'}${Math.abs(pos).toFixed(2)} s`;
      playBtn.replaceChildren(ui.icon(v.paused ? 'play' : 'pause'));
      if (!v.paused && pos > 1) v.pause();
    }
    async function open(n) {
      i = (n + rows.length) % rows.length;
      zoom.to(1);
      begin();
      const c = VB.clipOf(rows[i]);
      if (await player.load(c.match, c.video)) { seek(mid()); begin(); }
    }
    function onward() {
      if (step === 'hands' && (S().hands || []).length) return pick('dig');
      if (rows.length < 2) return close();
      const n = rows.findIndex((r, k) => k > i && !X.whole(r.a));
      const m = n < 0 ? rows.findIndex((r) => !X.whole(r.a)) : n;
      if (m < 0) ui.toast('Every swing here is marked.');
      return open(m < 0 ? i + 1 : m);
    }

    const btn = (icon, label, fn) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: blur(fn) }, ui.icon(icon));
    scrub.addEventListener('input', () => seek(mid() + +scrub.value));
    scrub.addEventListener('change', () => scrub.blur());
    playBtn.addEventListener('click', blur(toggle));
    let raf = 0;
    const spin = () => { tick(); raf = v.paused ? 0 : requestAnimationFrame(spin); };
    for (const k of ['play', 'pause', 'seeked']) v.addEventListener(k, () => { cancelAnimationFrame(raf); spin(); });

    player.bar.hidden = true; // the court lines' own bar goes in front of it
    const root = h('dialog', { class: 'watch marking shading', 'aria-label': 'Block shadow' },
      h('div', { class: 'watch-head' }, h('h2', {}, `Block shadow${title ? ', ' + title : ''}`), count, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      view, player.bar,
      h('div', { class: 'marks-bar' }, h('div', { class: 'marks-top' }, says, h('span', { class: 'grow' }), off, wipe, go), marks, result),
      h('div', { class: 'playbar' }, rows.length > 1 ? btn('prev', 'Previous swing', () => open(i - 1)) : null, btn('back1', 'Back one frame (,)', () => hop(-1)), playBtn, btn('fwd1', 'Forward one frame (.)', () => hop(1)), rows.length > 1 ? btn('next', 'Next swing', () => open(i + 1)) : null,
        h('div', { class: 'scrubwrap' }, scrub), clock));
    function onKey(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || floor.editing) return;
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter'))) return;
      const m = STEPS.find((x) => x[1] === e.key);
      const f = m ? () => { if (ready() && (m[0] === 'ball' || S().ball)) pick(m[0]); } : { ' ': toggle, ',': () => hop(-1), '.': () => hop(1), ArrowLeft: () => hop(-1), ArrowRight: () => hop(1), ArrowUp: () => open(i - 1), ArrowDown: () => open(i + 1), Enter: onward, Backspace: undo }[e.key];
      if (f) { e.preventDefault(); f(); }
    }
    const size = new ResizeObserver(() => zoom.place());
    function close() { cancelAnimationFrame(raf); size.disconnect(); document.removeEventListener('keydown', onKey); player.destroy(); root.close(); root.remove(); if (closed) closed(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); if (floor.editing) floor.cancel(); else close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(root);
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    size.observe(view);
    open(i);
  }

  Object.assign(X, { draw, words, film, SAY });
})();
