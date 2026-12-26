/*
 * An Xbox, PlayStation or similar controller, for film and tagging from the couch. The browser hands the buttons over once one has been
 * pressed on the page.
 *
 * On film the left stick scrubs, the left trigger slows and the right trigger speeds up. Everywhere the d-pad moves a highlight over
 * the buttons on screen and A presses the one it is on, so every page and every step of tagging works without its own code here. The
 * right stick is a pointer, for courts and drawings. The 3D viewer gets the sticks and buttons as messages.
 */
(function () {
  const VB = window.VB;
  const { h, ui } = VB;
  const B = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 };
  const NAMES = {
    xbox: { a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', view: 'View', menu: 'Menu' },
    ps: { a: '✕', b: '○', x: '□', y: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', view: 'Create', menu: 'Options' },
    switch: { a: 'B', b: 'A', x: 'Y', y: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', view: '−', menu: '+' },
  };
  const ID = 990; // the pointer this file makes
  const FRAME = 1 / 30;
  const SEL = 'button:not([disabled]):not([tabindex="-1"]), a[href], select:not([disabled]), input:not([disabled]):not([type=hidden]):not([type=file]), summary, [role=button][tabindex="0"], tr[tabindex="0"]';

  let raf = 0;
  let last = 0;
  let was = {}; // buttons down at the last look
  let kind = NAMES.xbox;
  let slide = null; // the left stick on film
  let hold = null; // a trigger on film
  let shut = false; // a trigger let go of by another button: waits until it is released
  let again = 0; // when a held d-pad moves on
  let quiet = true; // the 3D viewer has been told everything is at rest
  const dot = { x: 0, y: 0, el: null, until: 0, down: null, held: null };

  /* ---------- what is in front ---------- */
  const front = () => [...document.querySelectorAll('dialog[open]')].pop() || document.body;
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  function film() {
    const v = [...front().querySelectorAll('video')].find((x) => x.readyState > 0 && shown(x));
    return v ? { v, api: [...VB.players].find((p) => p.video === v) || null } : null;
  }
  const in3d = () => { const f = front(); return f.classList && f.classList.contains('replay') ? f.querySelector('iframe') : null; };
  const page = () => location.hash.replace(/^#\/?/, '').split('/')[0] || 'film';
  const key = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const seek = (f, t) => (f.api ? f.api.seek(t) : (f.v.currentTime = Math.max(0, Math.min(t, (f.v.duration || t + 1) - 0.01))));
  const play = (v) => v.play().catch(() => {});

  /* ---------- film ---------- */
  const dead = (x, by = 0.16) => (Math.abs(x) < by ? 0 : (x - Math.sign(x) * by) / (1 - by));
  function scrub(f, x, dt, now) {
    if (!x) {
      if (!slide) return;
      const s = slide;
      slide = null;
      f.v.playbackRate = s.rate;
      if (s.play) play(f.v); else { f.v.pause(); if (f.api) f.api.paint(); }
      return;
    }
    if (!slide || slide.v !== f.v) slide = { v: f.v, play: !f.v.paused, rate: f.v.playbackRate, at: f.v.currentTime, next: 0 };
    const s = slide;
    const push = Math.abs(x);
    if (x > 0 && push > 0.35) { // forward: let the film run, so it stays smooth
      f.v.playbackRate = 0.5 + ((push - 0.35) / 0.65) ** 2 * 7.5;
      if (f.v.paused) play(f.v);
      s.at = f.v.currentTime;
      return;
    }
    if (!f.v.paused) { f.v.pause(); s.at = f.v.currentTime; }
    if (push <= 0.35) { if (now < s.next) return; s.next = now + 150; s.at += Math.sign(x) * FRAME; } else s.at -= (0.6 + ((push - 0.35) / 0.65) ** 2 * 11) * dt;
    s.at = Math.max(0, Math.min(s.at, f.v.duration || s.at));
    if (!f.v.seeking) seek(f, s.at);
  }
  function squeeze(f, lt, rt) {
    const p = Math.max(lt, rt);
    if (p < 0.06) { shut = false; return letGo(f); }
    if (shut) return;
    if (!hold || hold.v !== f.v) { hold = { v: f.v, play: !f.v.paused, rate: f.v.playbackRate }; if (f.v.paused) play(f.v); }
    f.v.playbackRate = lt >= rt ? Math.max(0.1, 1 - 0.9 * lt) : 1 + 3 * rt;
  }
  function letGo(f, stay) {
    if (!hold) return;
    const s = hold;
    hold = null;
    s.v.playbackRate = s.rate;
    if (stay) shut = true; else if (!s.play && f && f.v === s.v) s.v.pause();
  }

  /* ---------- the highlight ---------- */
  const scope = () => document.querySelector('.menu') || front();
  const list = () => [...scope().querySelectorAll(SEL)].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden'; });
  function put(el) {
    if (!el) return;
    document.documentElement.classList.add('pad');
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const at = () => { const a = document.activeElement; return a && a !== document.body && a !== front() && scope().contains(a) && a.matches(SEL) ? a : null; };
  // Where to start: the question being asked, then the main button of what is in front, then the page itself.
  function start() {
    const s = scope();
    const q = s.querySelector('.field.active .chip.on:not([disabled])') || s.querySelector('.field.active .chips button:not([disabled])') || s.querySelector('.room-side .status .primary:not([disabled])') || s.querySelector('.ck-a button') || s.querySelector('.dialog-foot .primary') || s.querySelector('.dialog-body button, .dialog-body select');
    return q || list().find((el) => el.closest('main') && shown(el)) || list()[0];
  }
  function move(dx, dy) {
    dot.until = 0; paintDot();
    const cur = at();
    if (!cur) return put(start());
    const c = cur.getBoundingClientRect();
    let best = null;
    for (const el of list()) {
      if (el === cur || el.contains(cur) || cur.contains(el)) continue;
      const r = el.getBoundingClientRect();
      const [far, side] = dx ? [dx > 0 ? r.left - c.right : c.left - r.right, Math.max(0, r.top - c.bottom, c.top - r.bottom)] : [dy > 0 ? r.top - c.bottom : c.top - r.bottom, Math.max(0, r.left - c.right, c.left - r.right)];
      if (far < -Math.min(dx ? r.width : r.height, dx ? c.width : c.height) * 0.4) continue;
      const off = dx ? Math.abs((r.top + r.bottom - c.top - c.bottom) / 2) : Math.abs((r.left + r.right - c.left - c.right) / 2);
      const cost = Math.max(0, far) + side * (dx ? 5 : 2) + off * 0.25;
      if (!best || cost < best.cost) best = { el, cost };
    }
    if (best) return put(best.el);
    if (dy) scrollBy({ top: dy * 160, behavior: 'smooth' });
  }
  function press() {
    const el = at();
    if (!el) return put(start());
    if (el.tagName === 'SELECT') {
      return ui.menu(el, [...el.options].map((o) => ({ label: o.textContent, checked: o.selected, run: () => { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })); settle(); } })));
    }
    if (el.type === 'range') return;
    el.click();
    settle();
  }
  // The panel is drawn again after most presses. Go to the next question, or stay on the same spot.
  function settle() {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (aim()) return;
      const cur = at();
      const q = document.querySelector('.field.active .chips');
      if (cur && (!q || q.contains(cur) || scope() !== document.body)) return;
      const el = start();
      if (el) put(el);
    }));
  }
  // The question is a spot on the court: bring the pointer there.
  function aim() {
    const c = scope() === document.body && document.querySelector('.courtbox.active svg');
    if (!c) return false;
    if (at()) at().blur();
    if (!pointing()) {
      const r = c.getBoundingClientRect();
      make();
      Object.assign(dot, { x: r.left + r.width / 2, y: r.top + r.height * 0.7 });
    }
    dot.until = performance.now() + 60000;
    paintDot();
    return true;
  }
  function back() {
    const menu = document.querySelector('.menu');
    if (menu) { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); menu.remove(); return settle(); }
    const dlg = front();
    if (dlg !== document.body) { const x = dlg.querySelector('[aria-label="Close"]'); if (x) x.click(); return; }
    if (document.querySelector('.ink-bar, .floor-bar') || (page() === 'room' && document.querySelector('.field.active, .courtbox.active, .touches'))) return key('Escape');
    if (at()) return at().blur();
    if (page() === 'room' || page() === 'statcheck') location.hash = '#/film';
  }

  /* ---------- the pointer ---------- */
  function paintDot() {
    if (!dot.el) return;
    if (dot.el.parentNode !== front()) front().append(dot.el);
    dot.el.hidden = performance.now() > dot.until;
    dot.el.style.transform = `translate(${dot.x}px, ${dot.y}px)`;
  }
  const under = () => dot.held || document.elementFromPoint(dot.x, dot.y) || document.body;
  const fire = (el, type, buttons) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: dot.x, clientY: dot.y, pointerId: ID, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons }));
  function make() {
    if (!dot.el) {
      dot.el = h('div', { class: 'pad-dot', 'aria-hidden': 'true' });
      Object.assign(dot, { x: innerWidth / 2, y: innerHeight / 2 });
      // Courts and drawings hold on to the pointer while it is down. For this one that is kept here.
      const { setPointerCapture } = Element.prototype;
      Element.prototype.setPointerCapture = function hold(id) { if (id === ID) dot.held = this; else setPointerCapture.call(this, id); };
    }
  }
  function point(x, y, dt, now) {
    if (!x && !y) return;
    if (!pointing()) aim();
    make();
    const v = 260 + 900 * Math.hypot(x, y) ** 2;
    dot.x = Math.max(2, Math.min(innerWidth - 2, dot.x + x * v * dt));
    dot.y = Math.max(2, Math.min(innerHeight - 2, dot.y + y * v * dt));
    dot.until = Math.max(dot.until, now + 4000);
    paintDot();
    fire(under(), 'pointermove', dot.down ? 1 : 0);
  }
  const pointing = () => dot.el && performance.now() < dot.until;
  function dotDown() { dot.down = under(); dot.until = performance.now() + 60000; fire(dot.down, 'pointerdown', 1); }
  function dotUp() {
    const el = under();
    fire(el, 'pointerup', 0);
    if (el === dot.down || dot.held) (dot.held || el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: dot.x, clientY: dot.y, detail: 1 }));
    Object.assign(dot, { down: null, held: null, until: performance.now() + 4000 });
    requestAnimationFrame(() => { if (!aim() && document.querySelector('.field.active')) { dot.until = 0; paintDot(); settle(); } });
  }

  /* ---------- every frame ---------- */
  function step(now) {
    raf = 0;
    const gp = [...navigator.getGamepads()].find((g) => g && g.connected && g.buttons.length > 9);
    if (!gp) { was = {}; return; }
    raf = requestAnimationFrame(step);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    const is = Object.fromEntries(Object.entries(B).map(([k, i]) => [k, !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5)]));
    const hit = Object.keys(B).filter((k) => is[k] && !was[k]);
    const up = Object.keys(B).filter((k) => !is[k] && was[k]);
    was = is;
    const [x, y, rx, ry] = [0, 1, 2, 3].map((i) => dead(gp.axes[i] || 0));
    const [lt, rt] = [gp.buttons[6], gp.buttons[7]].map((b) => (b ? b.value : 0));
    if (hit.length) hint();

    const view = in3d();
    if (view) {
      const rest = !hit.length && !x && !y && !rx && !ry && lt < 0.06 && rt < 0.06;
      if (hit.includes('menu')) guide();
      else if (!rest || !quiet) view.contentWindow.postMessage({ type: 'side-out-3d', pad: { x, y, rx, ry, lt: lt < 0.06 ? 0 : lt, rt: rt < 0.06 ? 0 : rt, dt, hit } }, '*');
      quiet = rest;
      return;
    }
    const f = film();
    if (f) { if (!hold) scrub(f, Math.abs(x) >= Math.abs(y) ? x : 0, dt, now); if (!slide) squeeze(f, lt, rt); } else { slide = null; hold = null; if (Math.abs(y) > Math.abs(x)) scrollBy(0, y * 1400 * dt); }
    point(rx, ry, dt, now);
    if (dot.el && !dot.el.hidden && now > dot.until) paintDot();

    for (const [k, dx, dy] of [['left', -1, 0], ['right', 1, 0], ['up', 0, -1], ['down', 0, 1]]) {
      if (hit.includes(k)) { move(dx, dy); again = now + 380; } else if (is[k] && now > again) { move(dx, dy); again = now + 110; }
    }
    if (up.includes('a') && dot.down) dotUp();
    for (const k of hit) {
      if (k === 'a') { letGo(f, true); if (pointing()) dotDown(); else press(); }
      if (k === 'b') back();
      if (k === 'x' && f) { letGo(f, true); if (f.api) f.api.toggle(); else if (f.v.paused) play(f.v); else f.v.pause(); }
      if (k === 'y') main(f, gp);
      if (k === 'lb' || k === 'rb') turn(k === 'lb' ? -1 : 1);
      if (k === 'view') key('z');
      if (k === 'menu') guide();
    }
  }
  // Y does the main thing of the screen: a contact in the film room, a clip into a reel in the viewer.
  function main(f, gp) {
    letGo(f, true);
    if (front() !== document.body) { const b = [...front().querySelectorAll('button')].find((x) => /^Add to reel/.test(x.textContent) && !x.hidden); if (b) b.click(); return; }
    if (page() !== 'room') return;
    key('n');
    if (gp.vibrationActuator && gp.vibrationActuator.playEffect) gp.vibrationActuator.playEffect('dual-rumble', { duration: 40, strongMagnitude: 0, weakMagnitude: 0.5 }).catch(() => {});
    settle();
  }
  // Clip by clip where there is film, page by page where there is not.
  function turn(d) {
    const b = front().querySelector(`[aria-label="${d < 0 ? 'Previous' : 'Next'} clip"]`);
    if (b && shown(b)) return b.click();
    const tabs = [...document.querySelectorAll('.subbar a')];
    const i = tabs.findIndex((a) => a.classList.contains('on'));
    if (front() === document.body && tabs.length) tabs[(i + d + tabs.length) % tabs.length].click();
  }

  /* ---------- what the buttons do ---------- */
  const TINT = { ps: { a: 'x', x: 'p', y: 'a' }, switch: { a: 0, b: 0, x: 0, y: 0 } };
  const cap = (k) => { const c = (TINT[kind === NAMES.ps ? 'ps' : kind === NAMES.switch ? 'switch' : ''] || {})[k]; return h('b', { class: `pad-cap pad-${c === undefined ? k : c}` }, kind[k] || k); };
  let bar = null;
  let hide = 0;
  function hint(first) {
    const room = page() === 'room' && front() === document.body;
    const items = in3d() ? [['x', 'Play'], ['b', 'Close'], ['menu', 'All buttons']]
      : [['a', 'Choose'], ...(film() ? [['x', 'Play'], ['lt', 'Slow']] : []), ...(room ? [['y', document.querySelector('.field.active') ? '' : 'Tag this contact']] : []), ['b', 'Back'], ['menu', 'All buttons']].filter((q) => q[1]);
    if (!bar) bar = h('div', { class: 'pad-bar', role: 'status' });
    ui.swap(bar, first ? h('strong', {}, 'Controller on') : null, ...items.map(([k, t]) => h('span', {}, cap(k), t)));
    if (bar.parentNode !== front()) front().append(bar);
    clearTimeout(hide);
    hide = setTimeout(() => bar.remove(), first ? 7000 : 3500);
  }
  function guide() {
    const open = document.querySelector('dialog.pad-guide');
    if (open) return void open.querySelector('[aria-label="Close"]').click();
    const stick = (t) => h('b', { class: 'pad-cap' }, t);
    const sect = (title, rows) => h('section', {}, h('h3', {}, title), h('dl', {}, ...rows.flatMap(([k, t]) => [h('dt', {}, ...[].concat(k)), h('dd', {}, t)])));
    ui.modal('Controller', h('div', { class: 'pad-cols' },
      h('div', {}, sect('Film', [[stick('Left stick'), 'Scrub. A light push goes frame by frame'], [cap('lt'), 'Slow motion while you hold it, slower the harder you squeeze'], [cap('rt'), 'Fast forward while you hold it'], [cap('x'), 'Play or pause'], [[cap('lb'), cap('rb')], 'Clip before, clip after']]),
        sect('Tagging, in the film room', [[cap('y'), 'Ball contact: starts an attack, or marks the next touch'], [stick('D-pad'), 'Move over the answers'], [cap('a'), 'Choose it. The next question comes up'], [stick('Right stick'), `Point at the court, then ${kind.a} to mark the spot, or hold ${kind.a} and draw`], [cap('view'), 'Undo'], [cap('b'), 'Leave it']])),
      h('div', {}, sect('Everywhere', [[stick('D-pad'), 'Move the highlight'], [cap('a'), 'Press what it is on'], [cap('b'), 'Back, or close'], [cap('menu'), 'This list']]),
        sect('In 3D', [[stick('Left stick'), 'Scrub, or up and down to come closer'], [stick('Right stick'), 'Fly around the court'], [[cap('lt'), cap('rt')], 'Slow, fast'], [stick('D-pad'), 'Left and right by frame, up and down through the cameras'], [[cap('lb'), cap('rb')], 'Rally before, rally after'], [cap('x'), 'Play or pause'], [cap('b'), 'Close']]))),
    [{ label: 'Close', kind: 'primary', run() {} }], { class: 'wide pad-guide' });
  }

  function join(e) {
    const { id = '', mapping } = e.gamepad;
    kind = /dualsense|dualshock|054c|sony|playstation|wireless controller/i.test(id) && !/xbox/i.test(id) ? NAMES.ps : /pro controller|057e|joy-con|nintendo/i.test(id) ? NAMES.switch : NAMES.xbox;
    if (mapping !== 'standard') ui.toast('This browser does not know this controller, so its buttons may be mixed up. Chrome or Edge usually sorts that out.');
    last = performance.now();
    if (!raf) raf = requestAnimationFrame(step);
    hint(true);
  }
  addEventListener('gamepadconnected', join);
  // Back to the mouse or keyboard: the highlight goes.
  addEventListener('pointermove', (e) => { if (e.pointerId !== ID && (e.movementX || e.movementY)) document.documentElement.classList.remove('pad'); }, true);

  VB.pad = { guide };
})();
