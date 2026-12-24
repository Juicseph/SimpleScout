/*
 * Drawing over a picture: arrows, lines, circles, words. Used on film by the app and on 3D by rally3d.html,
 * which builds this file in, so it depends on nothing else here.
 *
 * A drawing is a list of marks { k, c, p, s }. Points are measured from the middle of the picture in picture
 * heights, so a drawing sits on the same spot at any size, and on a wider or narrower screen.
 *
 * Three kinds lie on the floor instead: zone, run and spot. Their points are court metres, and they need a sheet to be
 * drawn: { to([x, y]) => picture point or null, from(picture point) => [x, y] or null }. Without one they are left out.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const COLORS = [['#ffd23f', 'Yellow'], ['#ff6a2b', 'Orange'], ['#45c8ff', 'Blue'], ['#ffffff', 'White']];
  const TOOLS = [['arrow', 'Arrow'], ['pen', 'Line'], ['ring', 'Circle'], ['text', 'Words'], ['rub', 'Erase']];
  const FLOOR = [['zone', 'Zone'], ['run', 'Path'], ['spot', 'Player ring']];
  const lies = (m) => FLOOR.some(([k]) => k === m.k);
  const FONT = '"Fira Sans Extra Condensed","Arial Narrow",sans-serif';
  const U = 1000; // drawing units in one picture height
  const LINE = 7;
  const SIZE = 46;
  const CSS = `
.ink{position:absolute;overflow:visible;pointer-events:none;z-index:4}.ink.on{pointer-events:auto;cursor:crosshair;touch-action:none}.ink text{font:800 ${SIZE}px ${FONT}}.ink.rub .mk{cursor:pointer}.ink.rub .mk:hover{opacity:.45}
.ink-words{position:absolute;z-index:6;font:800 22px/1 ${FONT};color:#fff;background:rgba(14,15,18,.86);border:2px solid #fff;border-radius:7px;padding:7px 10px;width:230px}
.ink-bar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:6;display:flex;flex-wrap:wrap;justify-content:center;gap:6px 12px;max-width:calc(100% - 20px);width:max-content;background:rgba(14,15,18,.93);color:#fff;border-radius:11px;padding:8px;font-size:14px}
.ink-bar div{display:flex;gap:3px}.ink-bar button{font:600 14px/1 inherit;font-family:inherit;color:inherit;background:none;border:0;border-radius:7px;min-height:36px;padding:0 11px;cursor:pointer}.ink-bar button:hover{background:#34363c}.ink-bar button[aria-pressed=true]{background:#fff;color:#14161b}.ink-bar button:disabled{opacity:.4;cursor:default;background:none}
.ink-bar .low{align-items:center}.ink-bar .low span{font-size:13px;color:#cfc8bd;padding:0 5px 0 8px}
.ink-bar .hue{width:36px;padding:0;display:grid;place-items:center}.ink-bar .hue i{width:18px;height:18px;border-radius:50%;background:var(--c)}.ink-bar .hue[aria-pressed=true]{background:none;box-shadow:inset 0 0 0 2px #fff}.ink-bar .go{background:#e4572e}.ink-bar .go:hover{background:#c94a24}.ink-bar button:focus-visible{outline:3px solid #ff9a3d;outline-offset:1px}`;

  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, at = {}, ...kids) => {
    const e = /^(svg|g|path|text|rect)$/.test(tag) ? document.createElementNS(NS, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(at)) if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null) e.setAttribute(k, v);
    e.append(...kids);
    return e;
  };
  const n1 = (v) => Math.round(v * 10) / 10;
  const xy = (p) => `${n1(p[0] * U)} ${n1(p[1] * U)}`;
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // A hand-drawn arrow that is nearly straight was meant to be straight.
  function tidy(p) {
    const [a, b] = [p[0], p[p.length - 1]];
    const len = gap(a, b);
    if (p.length < 3 || !len) return p;
    const off = Math.max(...p.map((q) => Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / len));
    return off < 0.06 * len + 0.004 ? [a, b] : p;
  }
  const curve = (p) => {
    if (p.length < 3) return `M${xy(p[0])}L${xy(p[p.length - 1])}`;
    let d = `M${xy(p[0])}`;
    for (let i = 1; i < p.length - 1; i++) d += `Q${xy(p[i])} ${xy([(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2])}`;
    return d + `L${xy(p[p.length - 1])}`;
  };
  // What to stroke and what to fill, as path strings that both SVG and canvas understand.
  function shape(m) {
    if (m.k === 'ring') {
      const [a, b] = m.p;
      const [cx, cy, rx, ry] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(0.012, Math.abs(a[0] - b[0]) / 2), Math.max(0.012, Math.abs(a[1] - b[1]) / 2)];
      return { stroke: `M${xy([cx - rx, cy])}A${n1(rx * U)} ${n1(ry * U)} 0 1 1 ${xy([cx + rx, cy])}A${n1(rx * U)} ${n1(ry * U)} 0 1 1 ${xy([cx - rx, cy])}Z` };
    }
    if (m.k !== 'arrow') return { stroke: curve(m.p) };
    const p = tidy(m.p);
    const end = p[p.length - 1];
    const long = 0.036;
    let i = p.length - 2;
    while (i > 0 && gap(p[i], end) < long) i--;
    const d = gap(p[i], end) || 1;
    const dir = [(end[0] - p[i][0]) / d, (end[1] - p[i][1]) / d];
    const back = [end[0] - dir[0] * long, end[1] - dir[1] * long];
    const side = [-dir[1] * long * 0.56, dir[0] * long * 0.56];
    return { stroke: curve([...p.slice(0, i + 1), back]), fill: `M${xy(end)}L${xy([back[0] + side[0], back[1] + side[1]])}L${xy([back[0] - side[0], back[1] - side[1]])}Z` };
  }
  /* ---------- on the floor: every width below is in metres, so it narrows with distance as paint would ---------- */
  const RING = 0.62;
  const ground = (sheet, pts) => { const q = pts.map((p) => sheet.to(p)); return q.some((v) => !v || Math.abs(v[0]) > 8 || Math.abs(v[1]) > 8) ? null : `M${q.map(xy).join('L')}Z`; };
  const round = (c, rad) => Array.from({ length: 48 }, (_, i) => [c[0] + rad * Math.cos((i / 48) * 2 * Math.PI), c[1] + rad * Math.sin((i / 48) * 2 * Math.PI)]);
  // [path, how solid]. The first is the area someone can grab with the eraser.
  function lying(m, sheet) {
    if (!sheet) return [];
    const [a, b] = [m.p[0], m.p[m.p.length - 1]];
    const out = (list) => (list.some(([d]) => !d) ? [] : list);
    if (m.k === 'zone') {
      const [x0, x1, y0, y1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
      const rect = (k) => [[x0 + k, y0 + k], [x1 - k, y0 + k], [x1 - k, y1 - k], [x0 + k, y1 - k]];
      const [o, i] = [ground(sheet, rect(0)), ground(sheet, rect(Math.min(0.11, (x1 - x0) / 4, (y1 - y0) / 4)))];
      return out([[o, 0.36], [o && i && o + i, 1]]);
    }
    if (m.k === 'spot') {
      const rad = m.p.length > 1 ? Math.max(0.3, gap(a, b)) : RING;
      const [o, i] = [ground(sheet, round(a, rad)), ground(sheet, round(a, rad - 0.1))];
      return out([[o, 0.3], [o && i && o + i, 1]]);
    }
    // a path: a flat ribbon with a head
    const p = smooth(m.p);
    const long = Math.min(0.62, total(p) * 0.45);
    let i = p.length - 2;
    while (i > 0 && gap(p[i], b) < long) i--;
    const d = gap(p[i], b) || 1;
    const dir = [(b[0] - p[i][0]) / d, (b[1] - p[i][1]) / d];
    const back = [b[0] - dir[0] * long, b[1] - dir[1] * long];
    const body = [...p.slice(0, i + 1), back];
    const edge = (w) => body.map((q, k) => { const [u, v] = [body[Math.max(0, k - 1)], body[Math.min(body.length - 1, k + 1)]]; const l = gap(u, v) || 1; return [q[0] - ((v[1] - u[1]) / l) * w, q[1] + ((v[0] - u[0]) / l) * w]; });
    return out([[ground(sheet, [...edge(0.1), [back[0] - dir[1] * 0.3, back[1] + dir[0] * 0.3], b, [back[0] + dir[1] * 0.3, back[1] - dir[0] * 0.3], ...edge(-0.1).reverse()]), 0.95]]);
  }
  const total = (p) => p.reduce((n, q, i) => (i ? n + gap(q, p[i - 1]) : 0), 0);
  function smooth(p) {
    if (p.length < 3) return p;
    let q = p;
    for (let n = 0; n < 2; n++) q = [q[0], ...q.slice(0, -1).flatMap((u, i) => { const v = q[i + 1]; return [[u[0] * 0.75 + v[0] * 0.25, u[1] * 0.75 + v[1] * 0.25], [u[0] * 0.25 + v[0] * 0.75, u[1] * 0.25 + v[1] * 0.75]]; }), q[q.length - 1]];
    return q;
  }
  let ruler = null;
  function words(m) {
    ruler = ruler || document.createElement('canvas').getContext('2d');
    ruler.font = `800 ${SIZE}px ${FONT}`;
    const w = ruler.measureText(m.s).width + 28;
    return { x: m.p[0][0] * U - w / 2, y: m.p[0][1] * U - 32, w, h: 64 };
  }
  const EDGE = 'rgba(10,11,14,.62)';

  function markEl(m, sheet) {
    const g = el('g', { class: 'mk' });
    if (lies(m)) {
      const bits = lying(m, sheet);
      bits.forEach(([d, solid], i) => {
        if (i === bits.length - 1) g.append(el('path', { d, fill: 'none', stroke: EDGE, 'stroke-width': 3, 'stroke-linejoin': 'round' }));
        g.append(el('path', { d, fill: m.c, 'fill-opacity': solid, 'fill-rule': 'evenodd' }));
      });
      return g;
    }
    if (m.k === 'text') {
      const b = words(m);
      const t = el('text', { x: b.x + 14, y: b.y + 47, fill: m.c });
      t.textContent = m.s;
      g.append(el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 12, fill: 'rgba(14,15,18,.82)' }), t);
      return g;
    }
    const q = shape(m);
    const line = (at) => el('path', { d: q.stroke, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...at });
    g.append(line({ stroke: 'transparent', 'stroke-width': 40 }), line({ stroke: EDGE, 'stroke-width': LINE + 6 }));
    if (q.fill) g.append(el('path', { d: q.fill, fill: EDGE, stroke: EDGE, 'stroke-width': 7, 'stroke-linejoin': 'round' }));
    g.append(line({ stroke: m.c, 'stroke-width': LINE }));
    if (q.fill) g.append(el('path', { d: q.fill, fill: m.c }));
    return g;
  }

  /* The same drawing on a canvas, for a saved video. box: where the picture is, in canvas pixels. strength: 0 to 1. */
  function paint(ctx, marks, box, sheet, strength = 1) {
    ctx.save();
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
    ctx.scale(box.h / U, box.h / U);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.globalAlpha = strength;
    // what lies on the floor goes under what floats over it
    for (const m of [...marks.filter(lies), ...marks.filter((x) => !lies(x))]) {
      if (lies(m)) {
        const bits = lying(m, sheet).map(([d, solid]) => [new Path2D(d), solid]);
        bits.forEach(([d, solid], i) => {
          if (i === bits.length - 1) { ctx.globalAlpha = strength; ctx.strokeStyle = EDGE; ctx.lineWidth = 3; ctx.stroke(d); }
          ctx.globalAlpha = strength * solid; ctx.fillStyle = m.c; ctx.fill(d, 'evenodd');
        });
        ctx.globalAlpha = strength;
        continue;
      }
      if (m.k === 'text') {
        const b = words(m);
        ctx.fillStyle = 'rgba(14,15,18,.82)';
        ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 12); ctx.fill();
        ctx.fillStyle = m.c; ctx.font = `800 ${SIZE}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(m.s, b.x + 14, b.y + 47);
        continue;
      }
      const q = shape(m);
      const [line, head] = [new Path2D(q.stroke), q.fill && new Path2D(q.fill)];
      ctx.strokeStyle = ctx.fillStyle = EDGE; ctx.lineWidth = LINE + 6; ctx.stroke(line);
      if (head) { ctx.lineWidth = 7; ctx.stroke(head); ctx.fill(head); }
      ctx.strokeStyle = ctx.fillStyle = m.c; ctx.lineWidth = LINE; ctx.stroke(line);
      if (head) ctx.fill(head);
    }
    ctx.restore();
  }

  let styled = false;
  /*
   * A see-through sheet over `host`. box(): where the picture is inside it, in pixels.
   * show(marks) puts a drawing up. edit(marks) opens the tools and resolves with the
   * new marks, or null if the drawing was dropped.
   * opts.floor(): the sheet for marks that lie on the floor, or null when nobody has said where the floor is; then
   * opts.nofloor() is asked to sort that out. Without opts.floor those tools are not offered.
   */
  function layer(host, box = () => ({ x: 0, y: 0, w: host.clientWidth, h: host.clientHeight }), opts = {}) {
    const sheet = () => (opts.floor ? opts.floor() : null);
    if (!styled) { styled = true; document.head.append(el('style', {}, CSS)); }
    const svg = el('svg', { class: 'ink', 'aria-hidden': 'true' });
    host.append(svg);
    let marks = [];
    let busy = null; // { finish }
    let [tool, color] = ['arrow', COLORS[0][0]];

    function place() {
      const b = box();
      if (!b || b.w < 2 || b.h < 2) return;
      Object.assign(svg.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
      const w = (b.w / b.h) * U;
      svg.setAttribute('viewBox', `${-w / 2} ${-U / 2} ${w} ${U}`);
    }
    new ResizeObserver(place).observe(host);
    const draw = () => svg.replaceChildren(...[...marks.filter(lies), ...marks.filter((m) => !lies(m))].map((m) => { const g = markEl(m, sheet()); g.addEventListener('pointerdown', (e) => { if (busy && tool === 'rub') { e.stopPropagation(); marks = marks.filter((x) => x !== m); draw(); busy.sync(); } }); return g; }));
    const show = (list, strength = 1) => { if (busy) return; marks = (list || []).slice(); svg.style.opacity = strength; place(); draw(); };
    const at = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / r.height, (e.clientY - r.top - r.height / 2) / r.height].map((v) => Math.round(v * 1e4) / 1e4); };

    svg.addEventListener('pointerdown', (e) => {
      if (!busy || e.button) return;
      e.preventDefault();
      busy.words();
      const p = at(e);
      if (tool === 'rub') return;
      if (tool === 'text') return busy.ask(p, e);
      if (lies({ k: tool })) return onFloor(p, e);
      const m = { k: tool, c: color, p: [p, p] };
      let live = markEl(m);
      svg.append(live);
      const redo = () => { const n = markEl(m); live.replaceWith(n); live = n; };
      const move = (v) => {
        const q = at(v);
        if (tool === 'ring') m.p = [p, q];
        else if (gap(m.p[m.p.length - 1], q) > 0.008) { if (m.p.length === 2 && m.p[0] === m.p[1]) m.p = [p, q]; else m.p.push(q); }
        redo();
      };
      const up = () => {
        svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up);
        const far = Math.max(...m.p.map((q) => gap(q, p)));
        if (far > 0.02) { if (m.k === 'arrow') m.p = tidy(m.p); marks.push(m); }
        draw(); busy && busy.sync();
      };
      svg.setPointerCapture(e.pointerId);
      svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    });

    // A mark on the floor: the same drag, but followed in court metres.
    function onFloor(from, e) {
      const F = sheet();
      const a = F && F.from(from);
      if (!a) return opts.above && opts.above();
      const cm = (q) => q.map((v) => Math.round(v * 100) / 100);
      const m = { k: tool, c: color, p: tool === 'spot' ? [cm(a)] : [cm(a), cm(a)] };
      let live = markEl(m, F);
      svg.append(live);
      const move = (v) => {
        const q = F.from(at(v));
        if (!q || gap(q, a) > 40) return;
        if (tool === 'spot') m.p = gap(q, a) > 0.45 ? [cm(a), cm(q)] : [cm(a)];
        else if (tool === 'zone') m.p = [m.p[0], cm(q)];
        else if (gap(m.p[m.p.length - 1], q) > 0.18) { if (m.p.length === 2 && gap(m.p[0], m.p[1]) < 0.01) m.p = [m.p[0], cm(q)]; else m.p.push(cm(q)); }
        const n = markEl(m, F);
        live.replaceWith(n);
        live = n;
      };
      const up = () => {
        svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up);
        const b = m.p[m.p.length - 1];
        const big = tool === 'spot' || (tool === 'zone' ? Math.abs(b[0] - a[0]) > 0.3 && Math.abs(b[1] - a[1]) > 0.3 : total(m.p) > 0.5);
        if (big) {
          if (tool === 'run') { const off = Math.max(0, ...m.p.map((q) => Math.abs((b[0] - a[0]) * (a[1] - q[1]) - (a[0] - q[0]) * (b[1] - a[1])) / (gap(a, b) || 1))); if (off < 0.09 * gap(a, b)) m.p = [m.p[0], b]; }
          marks.push(m);
        }
        draw(); busy && busy.sync();
      };
      svg.setPointerCapture(e.pointerId);
      svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    }

    function edit(start) {
      if (busy) return Promise.resolve(null);
      svg.style.opacity = 1;
      marks = (start || []).slice();
      return new Promise((ok) => {
        let input = null;
        const press = (b, on) => b.setAttribute('aria-pressed', String(on));
        const pick = ([k, label]) => el('button', { type: 'button', onclick: () => { words(); if (lies({ k }) && !sheet()) return opts.nofloor && opts.nofloor(); tool = k; sync(); } }, label);
        const tools = TOOLS.map(pick);
        const low = opts.floor ? FLOOR.map(pick) : [];
        const hues = COLORS.map(([c, label]) => el('button', { type: 'button', class: 'hue', 'aria-label': label, title: label, style: `--c:${c}`, onclick: () => { color = c; if (tool === 'rub') tool = 'arrow'; if (input) input.style.color = c; sync(); } }, el('i')));
        const undo = el('button', { type: 'button', onclick: () => { words(); marks.pop(); draw(); sync(); } }, 'Undo');
        const clear = el('button', { type: 'button', onclick: () => { words(true); marks = []; draw(); sync(); } }, 'Clear');
        const bar = el('div', { class: 'ink-bar', role: 'toolbar', 'aria-label': 'Drawing tools' }, el('div', {}, ...tools), low.length ? el('div', { class: 'low', role: 'group', 'aria-label': 'On the floor' }, el('span', {}, 'On the floor'), ...low) : '', el('div', {}, ...hues), el('div', {}, undo, clear, el('button', { type: 'button', class: 'go', onclick: () => finish(true) }, 'Done')));
        bar.addEventListener('click', (e) => { if (e.detail) document.activeElement.blur(); });
        const sync = () => {
          tools.forEach((b, i) => press(b, TOOLS[i][0] === tool)); low.forEach((b, i) => press(b, FLOOR[i][0] === tool)); hues.forEach((b, i) => press(b, COLORS[i][0] === color));
          undo.disabled = clear.disabled = !marks.length;
          svg.classList.toggle('rub', tool === 'rub');
        };
        function words(drop) {
          if (!input) return;
          const i = input;
          input = null;
          const text = i.value.trim().slice(0, 60);
          if (text && !drop) marks.push({ k: 'text', c: i.dataset.c || color, p: [JSON.parse(i.dataset.p)], s: text });
          i.remove(); draw(); sync();
        }
        function ask(p, e) {
          const r = host.getBoundingClientRect();
          input = el('input', { class: 'ink-words', maxlength: 60, 'aria-label': 'Words to put on the picture', placeholder: 'Type, then Enter', 'data-p': JSON.stringify(p) });
          input.style.color = color;
          input.style.left = Math.max(6, Math.min(e.clientX - r.left - 115, r.width - 240)) + 'px';
          input.style.top = Math.max(6, Math.min(e.clientY - r.top - 20, r.height - 50)) + 'px';
          input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter' || k.key === 'Escape') { k.preventDefault(); words(k.key === 'Escape'); } });
          input.addEventListener('blur', () => words());
          host.append(input);
          input.focus();
        }
        function finish(keep) {
          words(!keep);
          busy = null;
          bar.remove();
          svg.classList.remove('on', 'rub');
          const out = keep ? marks : null;
          marks = [];
          draw();
          ok(out);
        }
        busy = { finish, words, ask, sync };
        if (tool === 'rub') tool = 'arrow';
        host.append(bar);
        svg.classList.add('on');
        place(); draw(); sync();
      });
    }
    return { show, edit, place, get busy() { return !!busy; }, finish: (keep) => { if (busy) busy.finish(keep); } };
  }

  VB.ink = { layer, paint, lies, HOLD: 3, STAY: 2.5 }; // seconds the film stops on a drawing, and that marks on the floor stay after
})(typeof window !== 'undefined' ? window : globalThis);
