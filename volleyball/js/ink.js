/*
 * Drawing over a picture: arrows, lines, circles, words. Used on film by the app and on 3D by rally3d.html,
 * which builds this file in, so it depends on nothing else here.
 *
 * A drawing is a list of marks { k, c, p, s }. Points are measured from the middle of the picture in picture
 * heights, so a drawing sits on the same spot at any size, and on a wider or narrower screen.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const COLORS = [['#ffd23f', 'Yellow'], ['#ff6a2b', 'Orange'], ['#45c8ff', 'Blue'], ['#ffffff', 'White']];
  const TOOLS = [['arrow', 'Arrow'], ['pen', 'Line'], ['ring', 'Circle'], ['text', 'Words'], ['rub', 'Erase']];
  const FONT = '"Fira Sans Extra Condensed","Arial Narrow",sans-serif';
  const U = 1000; // drawing units in one picture height
  const LINE = 7;
  const SIZE = 46;
  const CSS = `
.ink{position:absolute;overflow:visible;pointer-events:none;z-index:4}.ink.on{pointer-events:auto;cursor:crosshair;touch-action:none}.ink text{font:800 ${SIZE}px ${FONT}}.ink.rub .mk{cursor:pointer}.ink.rub .mk:hover{opacity:.45}
.ink-words{position:absolute;z-index:6;font:800 22px/1 ${FONT};color:#fff;background:rgba(14,15,18,.86);border:2px solid #fff;border-radius:7px;padding:7px 10px;width:230px}
.ink-bar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);z-index:6;display:flex;flex-wrap:wrap;justify-content:center;gap:6px 12px;max-width:calc(100% - 20px);width:max-content;background:rgba(14,15,18,.93);color:#fff;border-radius:11px;padding:8px;font-size:14px}
.ink-bar div{display:flex;gap:3px}.ink-bar button{font:600 14px/1 inherit;font-family:inherit;color:inherit;background:none;border:0;border-radius:7px;min-height:36px;padding:0 11px;cursor:pointer}.ink-bar button:hover{background:#34363c}.ink-bar button[aria-pressed=true]{background:#fff;color:#14161b}.ink-bar button:disabled{opacity:.4;cursor:default;background:none}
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
  let ruler = null;
  function words(m) {
    ruler = ruler || document.createElement('canvas').getContext('2d');
    ruler.font = `800 ${SIZE}px ${FONT}`;
    const w = ruler.measureText(m.s).width + 28;
    return { x: m.p[0][0] * U - w / 2, y: m.p[0][1] * U - 32, w, h: 64 };
  }
  const EDGE = 'rgba(10,11,14,.62)';

  function markEl(m) {
    const g = el('g', { class: 'mk' });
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

  /* The same drawing on a canvas, for a saved video. box: where the picture is, in canvas pixels. */
  function paint(ctx, marks, box) {
    ctx.save();
    ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
    ctx.scale(box.h / U, box.h / U);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const m of marks) {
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
   */
  function layer(host, box = () => ({ x: 0, y: 0, w: host.clientWidth, h: host.clientHeight })) {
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
    const draw = () => svg.replaceChildren(...marks.map((m) => { const g = markEl(m); g.addEventListener('pointerdown', (e) => { if (busy && tool === 'rub') { e.stopPropagation(); marks = marks.filter((x) => x !== m); draw(); busy.sync(); } }); return g; }));
    const show = (list) => { if (busy) return; marks = (list || []).slice(); place(); draw(); };
    const at = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left - r.width / 2) / r.height, (e.clientY - r.top - r.height / 2) / r.height].map((v) => Math.round(v * 1e4) / 1e4); };

    svg.addEventListener('pointerdown', (e) => {
      if (!busy || e.button) return;
      e.preventDefault();
      busy.words();
      const p = at(e);
      if (tool === 'rub') return;
      if (tool === 'text') return busy.ask(p, e);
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

    function edit(start) {
      if (busy) return Promise.resolve(null);
      marks = (start || []).slice();
      return new Promise((ok) => {
        let input = null;
        const press = (b, on) => b.setAttribute('aria-pressed', String(on));
        const tools = TOOLS.map(([k, label]) => el('button', { type: 'button', onclick: () => { words(); tool = k; sync(); } }, label));
        const hues = COLORS.map(([c, label]) => el('button', { type: 'button', class: 'hue', 'aria-label': label, title: label, style: `--c:${c}`, onclick: () => { color = c; if (tool === 'rub') tool = 'arrow'; if (input) input.style.color = c; sync(); } }, el('i')));
        const undo = el('button', { type: 'button', onclick: () => { words(); marks.pop(); draw(); sync(); } }, 'Undo');
        const clear = el('button', { type: 'button', onclick: () => { words(true); marks = []; draw(); sync(); } }, 'Clear');
        const bar = el('div', { class: 'ink-bar', role: 'toolbar', 'aria-label': 'Drawing tools' }, el('div', {}, ...tools), el('div', {}, ...hues), el('div', {}, undo, clear, el('button', { type: 'button', class: 'go', onclick: () => finish(true) }, 'Done')));
        bar.addEventListener('click', (e) => { if (e.detail) document.activeElement.blur(); });
        const sync = () => {
          tools.forEach((b, i) => press(b, TOOLS[i][0] === tool)); hues.forEach((b, i) => press(b, COLORS[i][0] === color));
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

  VB.ink = { layer, paint, HOLD: 3 };
})(typeof window !== 'undefined' ? window : globalThis);
