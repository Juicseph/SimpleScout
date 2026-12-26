/* Small DOM toolkit: elements, tooltips, dialogs, menus, toasts. */
(function () {
  const VB = window.VB;
  const SVG = 'http://www.w3.org/2000/svg';

  function fill(el, props, kids) {
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
    return el;
  }
  const h = (tag, props, ...kids) => fill(document.createElement(tag), props, kids);
  const s = (tag, props, ...kids) => fill(document.createElementNS(SVG, tag), props, kids);

  // Replace an element's children; skips null and flattens lists, unlike replaceChildren.
  const swap = (el, ...kids) => { el.replaceChildren(); return fill(el, null, kids); };

  const ICONS = {
    radio: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11h2a4.500 4.500 0 0 0 9 0h2a6.500 6.500 0 0 1-5.500 6.400V21h-2v-3.600A6.500 6.500 0 0 1 5.500 11z',
    cube: 'M12 2l9 5v10l-9 5-9-5V7zM12 4.300L6 7.600l6 3.300 6-3.300zM5 9.300v6.600l6 3.300v-6.600zM19 9.300l-6 3.300v6.600l6-3.300z', pen: 'M4 20l1.200-4.800L16 4.400l3.600 3.600L8.800 18.800zM17.200 3.200l1.300-1.300 3.600 3.600-1.300 1.300z', play: 'M8 5v14l11-7z', pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
    prev: 'M6 5h2.5v14H6zM19 5v14L9 12z', next: 'M15.500 5H18v14h-2.500zM5 5v14l10-7z',
    back1: 'M16 6v12l-8-6z', fwd1: 'M8 6v12l8-6z',
    camera: 'M3 7h11a1 1 0 0 1 1 1v2.600l5-3v8.800l-5-3V16a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z',
    full: 'M4 9V4h5v2H6v3zM15 4h5v5h-2V6h-3zM4 15h2v3h3v2H4zM18 15h2v5h-5v-2h3z',
    left: 'M15 5l-7 7 7 7', more: 'M5 12h.01M12 12h.01M19 12h.01', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18',
    down: 'M6 9l6 6 6-6', up: 'M12 19V5M6 11l6-6 6 6', filter: 'M4 5h16l-6.200 7.600v5.400l-3.600 1.800v-7.200z', layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  };
  const STROKED = new Set(['left', 'more', 'plus', 'x', 'down', 'up', 'layers', 'filter']);
  function icon(name, size = 18) {
    const st = STROKED.has(name);
    return s('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'icon' },
      s('path', { d: ICONS[name], fill: st ? 'none' : 'currentColor', stroke: st ? 'currentColor' : 'none', 'stroke-width': name === 'more' ? 3 : 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
  }

  /* Tooltip: one shared box, shown on hover and on keyboard focus. */
  let tipBox;
  function showTip(content, x, y) {
    if (!tipBox) document.body.append((tipBox = h('div', { class: 'tip', role: 'tooltip' })));
    if (tipBox.parentNode !== document.body) document.body.append(tipBox);
    tipBox.replaceChildren(...[content].flat());
    tipBox.style.display = 'block';
    const r = tipBox.getBoundingClientRect();
    tipBox.style.left = Math.max(6, Math.min(x + 14, innerWidth - r.width - 6)) + 'px';
    tipBox.style.top = (y + 18 + r.height > innerHeight ? Math.max(6, y - r.height - 12) : y + 18) + 'px';
  }
  const hideTip = () => { if (tipBox) tipBox.style.display = 'none'; };
  function tip(el, content) {
    const get = () => (typeof content === 'function' ? content() : content);
    el.addEventListener('pointermove', (e) => showTip(get(), e.clientX, e.clientY));
    el.addEventListener('pointerleave', hideTip);
    el.addEventListener('focus', () => {
      if (!el.matches(':focus-visible')) return;
      const r = el.getBoundingClientRect();
      showTip(get(), r.left, r.bottom - 10);
    });
    el.addEventListener('blur', hideTip);
    el.addEventListener('click', hideTip);
    return el;
  }

  // Makes any element, HTML or SVG, act as a button for mouse and keyboard.
  function clickable(el, label, fn) {
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    if (label) el.setAttribute('aria-label', label);
    el.classList.add('clickable');
    el.addEventListener('click', (e) => { e.stopPropagation(); fn(e); });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fn(e); }
    });
    return el;
  }

  function modal(title, body, actions = [], opts = {}) {
    const last = document.activeElement;
    const dlg = h('dialog', { class: 'dialog ' + (opts.class || '') },
      h('div', { class: 'dialog-head' }, h('h2', {}, title), h('button', { class: 'btn quiet icon-only', 'aria-label': 'Close', type: 'button', onclick: () => close() }, icon('x'))),
      h('div', { class: 'dialog-body' }, body),
      actions.length ? h('div', { class: 'dialog-foot' }, actions.map((a) => h('button', {
        type: 'button', class: 'btn ' + (a.kind || ''),
        onclick: async () => { if ((await a.run()) !== false) close(); },
      }, a.label))) : null);
    function close() {
      if (!dlg.isConnected) return;
      dlg.close(); dlg.remove();
      keepToast();
      if (last && last.isConnected) last.focus({ preventScroll: true });
      if (opts.onclose) opts.onclose();
    }
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    dlg.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.append(dlg);
    dlg.showModal();
    const first = dlg.querySelector('.dialog-body input, .dialog-body select, .dialog-body textarea');
    if (first) first.focus();
    return { close, dlg };
  }
  const confirm = (title, text, label, run) => modal(title, h('p', {}, text), [{ label: 'Cancel', run() {} }, { label, kind: 'primary', run }]);

  // An open dialog covers everything outside it, so menus and messages go inside the front one.
  // What is on top: the last dialog, or inside it whatever fills the screen.
  const front = () => {
    const top = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
    const full = document.fullscreenElement;
    return full && full !== top && top.contains(full) ? full : top;
  };
  let toastBox;
  let said = 0;
  // A message made just before its dialog closed, or before the page changed, moves on with the coach.
  const keepToast = () => { if (toastBox && toastBox.firstChild && performance.now() - said < 1500) front().append(toastBox); };
  function toast(text, action) {
    said = performance.now();
    if (!toastBox) toastBox = h('div', { class: 'toasts', role: 'status' });
    if (toastBox.parentNode !== front()) front().append(toastBox);
    const t = h('div', { class: 'toast' }, h('span', {}, text),
      action ? h('button', { type: 'button', onclick: () => { t.remove(); action.run(); } }, action.label) : null);
    toastBox.replaceChildren(t);
    setTimeout(() => t.remove(), 5000);
  }

  function menu(anchor, items) {
    document.querySelectorAll('.menu').forEach((m) => m.remove());
    const box = h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map((it) => (it === '-' ? h('hr')
      : it.heading ? h('div', { class: 'menu-heading' }, it.heading)
      : h('button', { type: 'button', role: it.checked == null ? 'menuitem' : 'menuitemcheckbox', 'aria-checked': it.checked == null ? null : String(it.checked), class: it.checked ? 'on' : '', onclick: () => { if (!it.keep) close(); it.run(box); } }, it.label))));
    front().append(box);
    const r = anchor.getBoundingClientRect();
    const w = box.getBoundingClientRect();
    // Below its button, or above when there is no room, as for the buttons under a film.
    const low = r.bottom + 4 + w.height > innerHeight - 8;
    box.style.top = (low && r.top - w.height - 4 >= 8 ? r.top - w.height - 4 : Math.max(8, Math.min(r.bottom + 4, innerHeight - w.height - 8))) + 'px';
    box.style.left = Math.max(8, Math.min(r.left, innerWidth - w.width - 8, r.right - (r.left > innerWidth / 2 ? w.width : 0))) + 'px';
    const away = (e) => { if (!box.contains(e.target)) close(); };
    const esc = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); anchor.focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        const all = [...box.querySelectorAll('button')];
        all[(all.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
      }
    };
    function close() { box.remove(); removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc, true); }
    setTimeout(() => addEventListener('pointerdown', away, true));
    addEventListener('keydown', esc, true);
    const first = box.querySelector('button');
    if (first) first.focus({ preventScroll: true });
    return close;
  }

  // An option with `options` of its own is a heading over them.
  function select(options, value, onchange, props = {}) {
    const one = (o) => (o.options ? h('optgroup', { label: o.label }, o.options.map(one)) : h('option', { value: o.value }, o.label));
    const el = h('select', { ...props, onchange: () => onchange(el.value) }, options.map(one));
    el.value = value == null ? '' : value;
    return el;
  }

  // One-of-many toggle.
  function segmented(options, value, onpick, label) {
    return h('div', { class: 'segmented', role: 'group', 'aria-label': label }, options.map((o) => h('button', {
      type: 'button', class: o.value === value ? 'on' : '', 'aria-pressed': String(o.value === value), onclick: () => onpick(o.value),
    }, o.label)));
  }

  // A link to a page with nothing on it yet: gray, with what it is waiting for. It still opens, and the page says what to do about it.
  function idle(a, why) {
    if (!why) return a;
    a.classList.add('idle');
    a.setAttribute('aria-description', why);
    return tip(a, () => why);
  }

  // The tabs of a page. list: [id, address, label, why it is empty].
  const tabs = (name, list, on) => h('nav', { class: 'tabs', 'aria-label': name }, list.map(([id, href, label, why]) => idle(h('a', { href, class: id === on ? 'on' : '', 'aria-current': id === on ? 'page' : null }, label), why)));

  function download(name, text, type = 'application/json') {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  function pickFile(accept, multiple) {
    return new Promise((ok) => {
      const i = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
      i.addEventListener('change', () => { ok([...i.files]); i.remove(); });
      i.addEventListener('cancel', () => { ok([]); i.remove(); });
      document.body.append(i);
      i.click();
    });
  }

  const count = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;

  const clock = (t) => {
    if (!isFinite(t)) return '0:00';
    const m = Math.floor(t / 60);
    const hr = Math.floor(m / 60);
    const sec = String(Math.floor(t % 60)).padStart(2, '0');
    return hr ? `${hr}:${String(m % 60).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };

  VB.h = h;
  VB.s = s;
  VB.ui = { keepToast, swap, icon, tip, showTip, hideTip, clickable, modal, confirm, toast, menu, select, segmented, idle, tabs, download, pickFile, clock, count };
})();
