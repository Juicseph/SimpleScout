/* Court drawings: route maps, hit charts and the tagging court. */
(function () {
  const VB = window.VB;
  const { h, s, ui, geo } = VB;

  // Blue for a kill, gray for a ball that stays up, red for a point given away. The same words as everywhere else: blue good, red bad.
  const COLORS = { kill: 'var(--kill)', dug: 'var(--inplay)', error: 'var(--miss)', blocked: 'var(--miss)' };
  const f1 = (n) => Math.round(n * 10) / 10;

  /*
   * An empty court. `view` is what to show in the attack frame (metres);
   * `px` is the drawing width, and one SVG unit is one CSS pixel at that width.
   */
  function make({ dir = 'up', view, px, label, half = false }) {
    const v = { x0: -1.6, x1: 10.6, y0: -8.6, y1: 10.6, ...view };
    const a = geo.toScreen(dir, [v.x0, v.y0]);
    const b = geo.toScreen(dir, [v.x1, v.y1]);
    const [L, T] = [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
    const [W, H] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
    const u = px / W;
    const at = (p) => { const [x, y] = geo.toScreen(dir, p); return [f1((x - L) * u), f1((y - T) * u)]; };
    const line = (p, q, cls) => { const [A, B] = [at(p), at(q)]; return s('line', { x1: A[0], y1: A[1], x2: B[0], y2: B[1], class: cls }); };
    const rect = (x0, y0, x1, y1, cls) => {
      const [A, B] = [at([x0, y0]), at([x1, y1])];
      return s('rect', { x: Math.min(A[0], B[0]), y: Math.min(A[1], B[1]), width: Math.abs(A[0] - B[0]), height: Math.abs(A[1] - B[1]), class: cls });
    };
    const yb = half ? 0 : Math.max(-9, v.y0);
    const yt = Math.min(9, v.y1);
    const svg = s('svg', { viewBox: `0 0 ${f1(W * u)} ${f1(H * u)}`, class: 'court' + (half ? ' half' : ''), role: 'img', 'aria-label': label || 'Court', style: { 'max-width': px + 'px' } },
      rect(0, yb, 9, yt, 'ct-floor'),
      yb < -3 ? line([0, -3], [9, -3], 'ct-line') : null,
      v.y1 > 3 ? line([0, 3], [9, 3], 'ct-line') : null,
      line([0, yb], [0, yt], 'ct-line'), line([9, yb], [9, yt], 'ct-line'),
      v.y1 >= 9 ? line([0, 9], [9, 9], 'ct-line') : null,
      v.y0 <= -9 ? line([0, -9], [9, -9], 'ct-line') : null,
      v.y0 < 0 && v.y1 > 0 ? line([-0.5, 0], [9.5, 0], 'ct-net') : null);
    const toCourt = (e) => {
      const m = svg.getScreenCTM().inverse();
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
      const q = geo.fromScreen(dir, [p.x / u + L, p.y / u + T]);
      return [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100];
    };
    return { svg, at, rect, line, toCourt, u, dir, view: v };
  }

  // Catmull-Rom through the points, so an approach reads as a run, not a polyline.
  function smooth(pts) {
    if (pts.length < 2) return '';
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const [p0, p1, p2, p3] = [pts[i - 1] || pts[i], pts[i], pts[i + 1], pts[i + 2] || pts[i + 1]];
      d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]} ${p2[1]}`;
    }
    return d;
  }

  // Result is carried by shape as well as colour: dot, ring or cross. Three marks for pages about something else than hitting:
  // 'lost', a point that went to the other side, 'near', almost as good as a kill, and 'back', neither good nor bad.
  const DOTS = { kill: 'mk-kill', lost: 'mk-lost', near: 'mk-near' };
  const CROSSES = { error: 'mk-miss', blocked: 'mk-miss', back: 'mk-back' };
  function landMark(p, result, r) {
    if (DOTS[result]) return s('circle', { cx: p[0], cy: p[1], r, class: DOTS[result] });
    if (CROSSES[result]) return s('path', { d: `M${p[0] - r} ${p[1] - r}l${2 * r} ${2 * r}M${p[0] + r} ${p[1] - r}l${-2 * r} ${2 * r}`, class: CROSSES[result] });
    return s('circle', { cx: p[0], cy: p[1], r: r - 0.5, class: 'mk-dug' });
  }

  function describe(r) {
    if (r.point) return r.quick ? (r.won ? 'Won' : 'Lost') : `${r.won ? 'Won' : 'Lost'} · ${r.how}`;
    if (r.touch) return VB.touches.say(r);
    const a = r.a;
    const bits = [a.num ? '#' + a.num : 'Unknown attacker', a.type && VB.setName(a.type), VB.label(VB.SHOTS, a.shot).toLowerCase(), VB.label(VB.RESULTS, a.result).toLowerCase()].filter(Boolean);
    return bits.join(' · ');
  }
  function routeTip(r) {
    const a = r.a;
    return [h('strong', {}, describe(r)),
      h('div', {}, `Set ${a.set}, ${r.own}–${r.opp} · rotation ${a.rot || '?'} · ${[VB.label(VB.PHASES, r.phase).toLowerCase(), a.pass == null ? 'pass not tagged' : a.pass + ' pass'].filter(Boolean).join(', ')}`),
      h('div', { class: 'tip-dim' }, 'Click to watch')];
  }

  /*
   * Draws attacks onto a court. The thin run is the approach, the coloured line
   * is the ball.
   */
  function drawRoutes(ct, rows, { onplay, approach = true, ball = true, r = 4, still = false } = {}) {
    const g = s('g', { class: 'routes' });
    for (const row of rows) {
      const a = row.a;
      const c = geo.contactOf(a);
      if (!c) continue;
      const run = a.path.length > 1;
      const pts = run ? a.path.map(ct.at) : [];
      const C = ct.at(c);
      const end = a.land || (a.result === 'blocked' ? a.touch : null);
      const { x0, x1, y1 } = ct.view;
      const E = end ? ct.at([Math.max(x0 + 0.3, Math.min(end[0], x1 - 0.3)), Math.min(end[1], y1 - 0.3)]) : null; // far out still shows, at the edge
      const ballD = E ? `M${C[0]} ${C[1]}L${E[0]} ${E[1]}` : '';
      const item = s('g', { class: 'route' },
        still ? null : s('path', { d: smooth(pts) + ballD, class: 'rt-hit' }),
        approach && run ? s('path', { d: smooth(pts), class: 'rt-run' }) : null,
        ball && E ? s('path', { d: ballD, class: 'rt-ball', style: { stroke: COLORS[a.result] || 'var(--inplay)' } }) : null,
        s('circle', { cx: C[0], cy: C[1], r: Math.max(1.6, r * 0.55), class: 'rt-contact' }),
        ball && E ? landMark(E, a.result, r) : null);
      if (!still && onplay) {
        ui.tip(item, () => routeTip(row));
        ui.clickable(item, 'Watch: ' + describe(row), () => onplay([row], describe(row)));
        item.addEventListener('pointerenter', () => { g.append(item); });
      }
      g.append(item);
    }
    ct.svg.append(g);
    return g;
  }

  // The average approach on each kind of set, over whatever else is drawn.
  function drawTypical(ct, rows, r) {
    const top = s('g', { class: 'typical' });
    for (const [, rs] of VB.stats.groupBy(rows, (x) => x.type || 'other')) {
      const traced = rs.filter((x) => x.a.path && x.a.path.length > 1);
      if (traced.length < 2) continue;
      const mean = geo.meanPath(traced.map((x) => x.a.path)).map(ct.at);
      const end = mean[mean.length - 1];
      top.append(s('path', { d: smooth(mean), class: 'rt-typical-halo' }), s('path', { d: smooth(mean), class: 'rt-typical' }), s('circle', { cx: end[0], cy: end[1], r: r * 0.9, class: 'rt-typical-dot' }));
    }
    ct.svg.append(top);
  }

  /*
   * The same attacks as bands: the wider, the more swings went that way, with the kills in blue inside. A click plays the band.
   * Ways only a swing or two went stay thin lines, and errors are their crosses alone. labels: how many bands say their numbers.
   */
  function drawBands(ct, rows, { onplay, labels = 0, r = 4, typical = false } = {}) {
    const { bands, singles, misses } = VB.bands.bundle(rows);
    const thin = drawRoutes(ct, singles, { onplay, approach: false, r: r * (bands.length ? 0.7 : 1), still: !onplay });
    if (bands.length) thin.classList.add('lone');
    const g = s('g', { class: 'bands' });
    const top = bands.length ? bands[0].n : 1;
    const ends = [];
    for (const b of bands) {
      const [A, B] = [ct.at(b.a), ct.at(b.b)];
      const far = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      const [dx, dy] = [(B[0] - A[0]) / far, (B[1] - A[1]) / far];
      const ribbon = (w, cls) => {
        const [p, q] = [w * 0.24, w / 2];
        return s('path', { d: `M${f1(A[0] - dy * p)} ${f1(A[1] + dx * p)}L${f1(B[0] - dy * q)} ${f1(B[1] + dx * q)}A${f1(q)} ${f1(q)} 0 0 0 ${f1(B[0] + dy * q)} ${f1(B[1] - dx * q)}L${f1(A[0] + dy * p)} ${f1(A[1] - dx * p)}Z`, class: cls });
      };
      const w = Math.max(2, VB.bands.width(b.n, top) * ct.u);
      const el = s('g', { class: 'band' }, ribbon(w, 'bd-all'), b.k ? ribbon(Math.max(1.4, (w * b.k) / b.n), 'bd-kill') : null);
      if (onplay) {
        const [say, q] = [VB.bands.say(b), VB.stats.summary(b.rows)];
        ui.tip(el, () => [h('strong', {}, say), h('div', {}, `${ui.count(b.n, 'swing')}: ${ui.count(b.k, 'kill')}, ${q.d} dug`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
        ui.clickable(el, `${say}, ${ui.count(b.n, 'swing')}, ${ui.count(b.k, 'kill')}. Watch.`, () => onplay(b.rows, say.toLowerCase()));
      }
      g.append(el);
      ends.push({ b, at: [B[0] + dx * (w / 2 + 13), B[1] + dy * (w / 2 + 13) + 4] });
    }
    const x = s('g', { class: 'spots misses' });
    const { x0, x1, y0, y1 } = ct.view;
    for (const row of misses) {
      const end = row.a.land || row.a.touch;
      const at = ct.at([Math.max(x0 + 0.3, Math.min(end[0], x1 - 0.3)), Math.max(y0 + 0.3, Math.min(end[1], y1 - 0.3))]);
      const mark = s('g', { class: 'spot' }, onplay ? s('circle', { cx: at[0], cy: at[1], r: 9, fill: 'transparent' }) : null, landMark(at, row.a.result, r * 0.85));
      if (onplay) { ui.tip(mark, () => routeTip(row)); ui.clickable(mark, 'Watch: ' + describe(row), () => onplay([row], describe(row))); }
      x.append(mark);
    }
    const words = s('g', { class: 'bd-words' });
    const put = [];
    for (const { b, at } of ends) {
      if (put.length >= labels) break;
      if (put.some((p) => Math.abs(p[0] - at[0]) < 48 && Math.abs(p[1] - at[1]) < 17)) continue;
      put.push(at);
      words.append(s('text', { x: f1(at[0]), y: f1(at[1]) }, `${b.k} of ${b.n}`));
    }
    ct.svg.append(g, thin, x);
    if (typical) drawTypical(ct, rows, r);
    ct.svg.append(words);
    return bands;
  }

  // Cards and the scouting report: too small for single lines.
  function mini(rows, { px = 180, onplay, view } = {}) {
    const ct = make({ px, view, label: `Where ${rows.length} attacks went` });
    drawBands(ct, rows, { typical: hasRuns(rows), r: 2.6, onplay });
    return ct.svg;
  }

  const hasRuns = (rows) => rows.some((r) => r.a.path.length > 1);

  /*
   * Shades: 'share', how often, is navy for every team, 'kill', how well, is the blue of better, and a lane has its own color.
   * 'film' is for a floor on video, where navy would sink into a dark court.
   */
  const HUES = { kill: '#1a5fa8', film: '#d0390f' };
  const made = new Map();
  function heat(name, t) {
    if (name === 'share') return VB.tone.often(t);
    const hue = HUES[name] || VB.laneColor(name);
    const k = hue + Math.round(Math.max(0, Math.min(1, t)) * 100);
    if (!made.has(k)) made.set(k, VB.tone.shade(hue, t));
    return made.get(k);
  }
  const { inkOn } = VB.tone; // white or near-black, whichever reads better on the fill

  /*
   * Where the ball lands, by zone, drawn from the attacker's end. Zone numbers
   * are the defenders'. Zones with fewer than `minN` attacks show a count
   * instead of a percentage, because the percentage would not mean much.
   */
  function hitChart(rows, { zones = 9, metric = 'share', px = 330, minN = 10, onplay, compact = false } = {}) {
    const ct = make({ px, half: true, view: { x0: -0.35, x1: 9.35, y0: -1.5, y1: 10.4 }, label: 'Hit chart by landing zone' });
    const key = zones === 6 ? 'zone6' : 'zone9';
    const landed = rows.filter((r) => r[key] != null);
    const by = VB.stats.groupBy(landed, (r) => r[key]);
    const grid = zones === 6 ? geo.GRID6 : geo.GRID9;
    const depth = zones === 6 ? [[0, 3], [3, 9]] : [[0, 3], [3, 6], [6, 9]];
    const top = Math.max(0.3, ...grid.flat().map((z) => (by.get(z) || []).length / (landed.length || 1)));
    const fs = compact ? 11 : 20;
    grid.forEach((line, ri) => line.forEach((z, ci) => {
      const rs = by.get(z) || [];
      const sum = VB.stats.summary(rs);
      const share = landed.length ? rs.length / landed.length : 0;
      const t = metric === 'kill' ? (sum.ta >= minN ? Math.min(1, sum.killPct / 0.7) : sum.ta ? 0.12 : 0) : share / top;
      const bg = heat(metric === 'kill' ? 'kill' : 'share', t);
      const ink = inkOn(bg);
      const box = ct.rect(ci * 3, depth[ri][0], ci * 3 + 3, depth[ri][1], 'hz');
      box.setAttribute('fill', bg);
      const [cx, cy] = ct.at([ci * 3 + 1.5, (depth[ri][0] + depth[ri][1]) / 2]);
      const big = metric === 'kill'
        ? (sum.ta >= minN ? VB.stats.pct(sum.killPct) : sum.ta ? `${sum.k}/${sum.ta}` : '–')
        : !rs.length ? '·' : (landed.length >= minN ? VB.stats.pct(share) : String(rs.length));
      const [zx, zy] = [cx - 1.5 * ct.u + 8, cy - ((depth[ri][1] - depth[ri][0]) / 2) * ct.u + 15];
      const cell = s('g', { class: 'hz-cell' }, box,
        s('text', { x: cx, y: cy + fs * 0.35, 'font-size': fs, fill: ink, class: 'hz-num' }, big),
        compact || !rs.length ? null : s('text', { x: cx, y: cy + fs * 0.35 + 16, fill: ink, class: 'hz-sub' }, metric === 'kill' ? (sum.ta >= minN ? `${sum.k} of ${sum.ta}` : 'kills') : `${sum.k} kill${sum.k === 1 ? '' : 's'}`),
        compact ? null : s('text', { x: zx, y: zy, fill: ink, class: 'hz-zone' }, String(z)));
      if (rs.length && onplay) {
        ui.tip(cell, () => [h('strong', {}, `Zone ${z}: ${rs.length} of ${landed.length} (${VB.stats.pct(share)})`),
          h('div', {}, `${sum.k} kills, ${sum.errs} errors, ${sum.d} dug`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
        ui.clickable(cell, `Zone ${z}, ${rs.length} attacks. Watch.`, () => onplay(rs, `Zone ${z}`));
      }
      ct.svg.append(cell);
    }));
    ct.svg.append(ct.line([-0.35, 0], [9.35, 0], 'ct-net'));
    for (const [id, text, y] of [['out', 'Out', 9.7], ['net', 'Net or blocked back', -0.9]]) {
      const rs = by.get(id) || [];
      const [x, yy] = ct.at([4.5, y]);
      const t = s('text', { x, y: yy + 4, class: 'hz-edge' + (compact ? ' compact' : '') }, `${compact && id === 'net' ? 'Net' : text} ${rs.length}`);
      if (rs.length && onplay) ui.clickable(t, `${text}, ${rs.length} attacks. Watch.`, () => onplay(rs, text));
      ct.svg.append(t);
    }
    return ct.svg;
  }

  /*
   * Nine zones of one half, for anything but attacks. `own` turns it round, so a
   * passer or digger sees their own court with the net at the top. `cell(rs, z)`
   * says what a zone shows: { big, sub, t: 0..1 for the shade, ramp, tip }.
   */
  function zones(rows, { own = false, px = 330, label, cell, onplay, zoneOf = (r) => r.zone, edge = 'Out' }) {
    const ct = make({ dir: own ? 'down' : 'up', px, half: true, view: { x0: -0.35, x1: 9.35, y0: -0.5, y1: 10.4 }, label });
    const by = VB.stats.groupBy(rows, zoneOf);
    geo.GRID9.forEach((line, ri) => line.forEach((z, ci) => {
      const rs = by.get(z) || [];
      const q = rs.length ? cell(rs, z) : { big: '·', t: 0 };
      const bg = heat(q.ramp || 'share', q.t);
      const ink = inkOn(bg);
      const box = ct.rect(ci * 3, ri * 3, ci * 3 + 3, ri * 3 + 3, 'hz');
      box.setAttribute('fill', bg);
      const [cx, cy] = ct.at([ci * 3 + 1.5, ri * 3 + 1.5]);
      const g = s('g', { class: 'hz-cell' }, box,
        s('text', { x: cx, y: cy + 6, 'font-size': 20, fill: ink, class: 'hz-num' }, q.big),
        q.sub ? s('text', { x: cx, y: cy + 22, fill: ink, class: 'hz-sub' }, q.sub) : null,
        s('text', { x: cx - 1.5 * ct.u + 8, y: cy - 1.5 * ct.u + 15, fill: ink, class: 'hz-zone' }, String(z)));
      if (rs.length && onplay) {
        ui.tip(g, () => [h('strong', {}, `Zone ${z}`), ...(q.tip || []).map((x) => h('div', {}, x)), h('div', { class: 'tip-dim' }, 'Click to watch')]);
        ui.clickable(g, `Zone ${z}, ${rs.length}. Watch.`, () => onplay(rs, `zone ${z}`));
      }
      ct.svg.append(g);
    }));
    ct.svg.append(ct.line([-0.35, 0], [9.35, 0], 'ct-net'));
    const out = by.get('out') || [];
    if (out.length) {
      const [x, y] = ct.at([4.5, 9.75]);
      const t = s('text', { x, y: y + 4, class: 'hz-edge' }, `${edge} ${out.length}`);
      if (onplay) ui.clickable(t, `${edge}, ${out.length}. Watch.`, () => onplay(out, edge.toLowerCase()));
      ct.svg.append(t);
    }
    return ct.svg;
  }

  /* Every ball as its own mark on one half. point(r): where, in the frame `own` asks for. mark(r): kill, dug or error. */
  function spots(rows, { own = false, px = 330, label, point, mark, onplay }) {
    const ct = make({ dir: own ? 'down' : 'up', px, half: true, view: { x0: -1.6, x1: 10.6, y0: -0.5, y1: 10.9 }, label });
    const g = s('g', { class: 'spots' });
    for (const r of rows) {
      const p = point(r);
      if (!p) continue;
      const at = ct.at([Math.max(-1.3, Math.min(10.3, p[0])), Math.max(0.15, Math.min(10.6, p[1]))]);
      const dot = s('g', { class: 'spot' }, s('circle', { cx: at[0], cy: at[1], r: 9, fill: 'transparent' }), landMark(at, mark(r), 4.4));
      ui.tip(dot, () => [h('strong', {}, describe(r)), h('div', {}, `Set ${r.set}, ${r.own}–${r.opp}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      g.append(ui.clickable(dot, 'Watch: ' + describe(r), () => onplay([r], describe(r))));
    }
    ct.svg.append(g);
    return ct.svg;
  }

  /*
   * A heatmap of where balls land, with every ball marked on top. Shade is how close together they land, on this
   * map's own scale, so it says where the usual spot is and never how many there were.
   */
  const HEAT = 1; // metres a ball spreads its heat
  function heatmap(rows, { px = 330, label, onplay }) {
    const v = { x0: -1.6, x1: 10.6, y0: -0.5, y1: 10.9 };
    const ct = make({ px, half: true, view: v, label });
    const inView = (r) => [Math.max(-1.3, Math.min(10.3, r.a.land[0])), Math.max(0.15, Math.min(10.6, r.a.land[1]))];
    const over = rows.filter((r) => r.a.land && r.a.land[1] > 0);
    const pts = over.map(inView);
    const [nx, ny] = [61, 57];
    const cells = new Float32Array(nx * ny);
    let top = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const [x, y] = [v.x0 + ((i + 0.5) / nx) * (v.x1 - v.x0), v.y1 - ((j + 0.5) / ny) * (v.y1 - v.y0)];
      let n = 0;
      if (y > 0) for (const p of pts) n += Math.exp(-((p[0] - x) ** 2 + (p[1] - y) ** 2) / (2 * HEAT * HEAT));
      cells[j * nx + i] = n;
      top = Math.max(top, n);
    }
    if (top) {
      const c = document.createElement('canvas');
      [c.width, c.height] = [nx, ny];
      const g = c.getContext('2d');
      const img = g.createImageData(nx, ny);
      cells.forEach((n, i) => {
        const t = n / top;
        const hex = heat('share', t * 0.8); // the marks have to stand out on the darkest spot
        for (let k = 0; k < 3; k++) img.data[i * 4 + k] = parseInt(hex.slice(1 + k * 2, 3 + k * 2), 16);
        img.data[i * 4 + 3] = 255 * Math.max(0, Math.min(1, (t - 0.08) / 0.3));
      });
      g.putImageData(img, 0, 0);
      const [A, B] = [ct.at([v.x0, v.y1]), ct.at([v.x1, v.y0])];
      const pic = s('image', { href: c.toDataURL(), x: A[0], y: A[1], width: B[0] - A[0], height: B[1] - A[1], preserveAspectRatio: 'none', class: 'heat-img' });
      ct.svg.querySelector('.ct-floor').after(pic);
    }
    const g = s('g', { class: 'spots on-heat' });
    over.forEach((r, i) => {
      const at = ct.at(pts[i]);
      const miss = r.result === 'error' || r.result === 'blocked';
      const mark = landMark(at, r.result, 4.4);
      const halo = miss ? mark.cloneNode() : null;
      if (halo) halo.setAttribute('class', 'mk-halo');
      const dot = s('g', { class: 'spot' }, s('circle', { cx: at[0], cy: at[1], r: 10, fill: 'transparent' }), halo, mark);
      ui.tip(dot, () => routeTip(r));
      g.append(ui.clickable(dot, 'Watch: ' + describe(r), () => onplay([r], describe(r))));
    });
    ct.svg.append(g);
    return ct.svg;
  }
  // What the shade and the marks of a heatmap mean.
  const heatLegend = () => h('div', { class: 'legend on-heat' },
    h('span', {}, 'Fewer', h('i', { class: 'heat-bar', style: { background: `linear-gradient(90deg, ${heat('share', 0)}, ${heat('share', 0.4)}, ${heat('share', 0.8)})` } }), 'More'),
    [['kill', 'Kill'], ['dug', 'Dug'], ['error', 'Error or blocked']].map(([id, text]) => h('span', {}, s('svg', { width: 12, height: 12, 'aria-hidden': 'true' }, landMark([6, 6], id, 4)), text)));

  const resultLegend = (rows) => h('div', { class: 'legend' }, [['kill', 'Kill'], ['dug', 'Dug'], ['error', 'Error or blocked']].map(([id, text]) => {
    const g = s('svg', { width: 26, height: 12, 'aria-hidden': 'true' }, s('path', { d: 'M1 6H20', class: 'rt-ball', style: { stroke: COLORS[id] } }), landMark([20, 6], id, 3.6));
    return h('span', {}, g, text);
  }), rows && !hasRuns(rows) ? null : h('span', {}, s('svg', { width: 22, height: 12, 'aria-hidden': 'true' }, s('path', { d: 'M1 6H21', class: 'rt-run' })), 'Approach'));

  const ribbonKey = (cls, w) => s('svg', { width: 24, height: 12, 'aria-hidden': 'true' }, s('path', { d: `M1 ${6 - w / 2}H22a${w / 2} ${w / 2} 0 0 1 0 ${w}H1Z`, class: cls }));
  const bandLegend = (rows) => h('div', { class: 'legend' }, h('span', {}, ribbonKey('bd-all', 11), 'Swings'), h('span', {}, ribbonKey('bd-kill', 6), 'Kills'),
    h('span', {}, s('svg', { width: 12, height: 12, 'aria-hidden': 'true' }, landMark([6, 6], 'error', 3.6)), 'Error or blocked'), hasRuns(rows) ? h('span', {}, s('svg', { width: 22, height: 12, 'aria-hidden': 'true' }, s('path', { d: 'M1 6H21', class: 'rt-typical' })), 'Average approach on each set') : null);

  VB.court = { hasRuns, make, smooth, drawRoutes, drawBands, bandLegend, landMark, mini, hitChart, zones, spots, heatmap, heatLegend, resultLegend, describe, routeTip, heat, inkOn, COLORS };
})();
