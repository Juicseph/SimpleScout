/*
 * Drawn over the film: court lines, landing spots, serve speed, set speed and the ball's arc, each with its own switch.
 *
 * The coach clicks points of the court once per camera position. Nothing here looks at the picture. The speeds and
 * the arc come from the touch times and spots, with the same calculation as the 3D view (VB.flight).
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, lens, flight } = VB;
  const SWITCHES = [['lines', 'Court lines'], ['spots', 'Landing spots'], ['serve', 'Serve speed'], ['speed', 'Set speed'], ['arc', 'Ball arc'], ['block', 'Block shadow']];
  const NETS = [{ value: '2.24', label: "Women, 2.24 m" }, { value: '2.43', label: "Men, 2.43 m" }, { value: '2.13', label: "Lower, 2.13 m" }];

  const chosen = () => store.settings().film || {};

  /*
   * opts.spots(): attack rows to mark on the floor. opts.from(): where on screen the attackers of those rows are.
   * opts.swing(): the attack row on screen, to mark its block shadow. opts.shade(): an attack whose shadow is always drawn.
   * opts.on: fixed switches, and opts.save(match, video): somewhere else to keep the lines, for a camera that is no match.
   * opts.first(): ids of the points to ask for first, for a camera that sees only part of the court.
   */
  VB.floor = function floor(player, opts = {}) {
    const { stage, video } = player;
    const heat = h('canvas', { class: 'floor-heat' });
    const svg = s('svg', { class: 'floor-svg', 'aria-hidden': 'true' });
    const card = h('div', { class: 'floor-speed', hidden: true });
    const tag = h('div', { class: 'floor-tag', hidden: true }, 'Arc worked out from touch times and spots. An estimate');
    const [gLines, gShade, gSpots, gArc, gEdit] = [0, 1, 2, 3, 4].map(() => s('g'));
    svg.append(gLines, gShade, gSpots, gArc, gEdit);
    stage.append(heat, svg, card, tag);
    let want = null; // the click being waited for
    let edit = null; // court lines being set up
    let box = { x: 0, y: 0, w: 16, h: 9 };

    /* ---------- the court on this picture ---------- */
    const match = () => player.at && player.at.match;
    const film = () => player.at && player.at.video;
    const setNow = () => { const v = film(); return v && (lens.setAt(v, video.currentTime) || match().courtAll || null); };
    let memo = {};
    let sighted = {};
    function fit(c = edit ? edit.c : setNow()) {
      if (!c) return null;
      const key = JSON.stringify([c.marks, c.netH, match().camera]);
      if (memo.key !== key) memo = { key, F: lens.fit(c.marks, match().camera, c.netH, box.w / box.h) };
      return memo.F;
    }
    const px = (q) => [q[0] * box.w, q[1] * box.h];
    const n1 = (v) => Math.round(v * 10) / 10;
    // A path through court points, broken where a point is behind the camera.
    function trail(F, pts) {
      let d = '';
      let pen = false;
      for (const [p, up] of pts) {
        const q = F.toPicture(p, up || 0);
        if (!q || Math.abs(q[0]) > 6 || Math.abs(q[1]) > 6) { pen = false; continue; }
        const [x, y] = px(q);
        d += `${pen ? 'L' : 'M'}${n1(x)} ${n1(y)}`;
        pen = true;
      }
      return d;
    }
    const seg = (F, a, b, up = 0) => trail(F, Array.from({ length: 25 }, (_, i) => [[a[0] + ((b[0] - a[0]) * i) / 24, a[1] + ((b[1] - a[1]) * i) / 24], up]));

    function place() {
      box = player.box();
      for (const el of [svg, heat]) Object.assign(el.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
      svg.setAttribute('viewBox', `0 0 ${n1(box.w)} ${n1(box.h)}`);
      Object.assign(card.style, { top: box.y + 12 + 'px', left: box.x + 12 + 'px' });
      Object.assign(tag.style, { top: box.y + 12 + 'px', right: stage.clientWidth - box.x - box.w + 12 + 'px' });
      memo = {};
      last = {};
    }
    new ResizeObserver(() => { place(); paint(); }).observe(stage);

    // Everything in team A's own frame, turned to how the camera sees it.
    const L = (a, b) => [a, b];
    const LINES = [L([0, -9], [9, -9]), L([0, 9], [9, 9]), L([0, -9], [0, 9]), L([9, -9], [9, 9]), L([0, 0], [9, 0]), L([0, -3], [9, -3]), L([0, 3], [9, 3])];
    const seen = (p) => lens.fromAttack(lens.camOf(match().camera) === 'side' ? 'left' : 'near', p);
    function drawLines(F) {
      const bits = LINES.map(([a, b]) => s('path', { d: seg(F, seen(a), seen(b)), class: 'fl-line' }));
      if (F.tall) {
        const H = (edit ? edit.c : setNow()).netH || flight.NETH;
        const [a, b] = [seen([0, 0]), seen([9, 0])];
        bits.push(s('path', { d: seg(F, a, b, H), class: 'fl-net' }), ...[a, b].map((p) => s('path', { d: trail(F, [[p, 0], [p, H]]), class: 'fl-net thin' })));
      }
      return bits;
    }

    /* ---------- landing spots ---------- */
    const SPREAD = 0.9; // metres a ball spreads its heat
    function drawSpots(F, rows, from) {
      const pts = rows.filter((r) => r.a.land && r.a.land[1] > 0).map((r) => ({ r, p: lens.fromAttack(from, r.a.land) }));
      const g = heat.getContext('2d');
      const k = Math.min(1, 720 / box.w);
      heat.width = Math.max(1, Math.round(box.w * k)); heat.height = Math.max(1, Math.round(box.h * k));
      if (!pts.length) return [];
      const step = 0.3;
      const cells = [];
      let top = 0;
      for (let x = -1.5; x < 10.5; x += step) for (let y = 0; y < 10.5; y += step) {
        const c = [x + step / 2, y + step / 2];
        const n = rows.reduce((q, r) => (r.a.land && r.a.land[1] > 0 ? q + Math.exp(-((r.a.land[0] - c[0]) ** 2 + (r.a.land[1] - c[1]) ** 2) / (2 * SPREAD * SPREAD)) : q), 0);
        cells.push([x, y, n]);
        top = Math.max(top, n);
      }
      for (const [x, y, n] of cells) {
        const t = n / top;
        if (t < 0.1) continue;
        const q = [[x, y], [x + step, y], [x + step, y + step], [x, y + step]].map((p) => F.toPicture(lens.fromAttack(from, p)));
        if (q.some((p) => !p)) continue;
        g.beginPath();
        q.forEach((p, i) => { const [a, b] = px(p); g[i ? 'lineTo' : 'moveTo'](a * k, b * k); });
        g.closePath();
        g.fillStyle = VB.court.heat('film', t);
        g.globalAlpha = 0.62 * Math.min(1, (t - 0.08) / 0.35);
        g.fill();
      }
      return pts.map(({ r, p }) => {
        const q = F.toPicture(p);
        if (!q) return null;
        const at = px(q);
        const now = opts.now && opts.now() === r.a.id;
        const mark = VB.court.landMark(at, r.result, now ? 8 : 5);
        return s('g', { class: 'fl-spot' + (now ? ' now' : '') }, s('circle', { cx: at[0], cy: at[1], r: now ? 13 : 8, class: 'fl-back' }), mark);
      });
    }

    /* ---------- the ball: serve speed, set speed and arc ---------- */
    let data = null; // { match, times, pack, flown }
    const refresh = () => { data = null; shaded = null; last = {}; paint(); };
    function ball() {
      const m = match();
      if (!m) return null;
      if (!data || data.match !== m) {
        const pack = store.ralliesOf(m.id);
        data = { match: m, flown: new Map(), attacks: pack ? store.attacksOf(m.id) : [], times: [] };
        if (pack) { data.times = VB.touches.clock(m, pack, data.attacks); data.rallies = VB.replay.pack(m, true).rallies; }
      }
      return data;
    }
    function rallyNow() {
      const D = ball();
      const v = film();
      if (!D || !v) return null;
      const t = video.currentTime;
      let r = null;
      for (const x of D.times) if (x.videoId === v.id && x.on <= t) r = x;
      if (!r || t > r.to + 4) return null;
      if (!D.flown.has(r.ri)) D.flown.set(r.ri, D.rallies[r.ri].hits.length ? flight.rally(D.rallies[r.ri]) : null);
      const f = D.flown.get(r.ri);
      const file = t - r.shift + (D.match.nudge3d || 0); // in the stats file's own seconds
      return f && { ...f, ri: r.ri, R: D.rallies[r.ri], file, t: flight.rallyTime(f.ev, file) };
    }
    // Which side of the picture team A is on. Imported attacks know it; a charted rally says so itself.
    function sideOfA(q) {
      if (q.R.aSide) return q.R.aSide;
      const D = data;
      const near = D.attacks.filter((a) => a.from && a.set === q.R.set).sort((x, y) => Math.abs((x.rally || [0])[0] - q.ri) - Math.abs((y.rally || [0])[0] - q.ri))[0];
      return near ? (near.team === 'A' ? near.from : VB.rally.flipSide(near.from)) : null;
    }
    const serveTimed = () => { const D = ball(); return !!D && !!D.rallies && D.rallies.some((R) => VB.pace.between(R.hits[0], R.hits[1])); };
    const timed = () => { const D = ball(); return !!D && !!D.rallies && D.rallies.some((R) => R.hits.some((x, i) => x.skill === 'E' && R.hits[i + 1] && flight.setTime({ ...x, file: x.t }, { ...R.hits[i + 1], file: R.hits[i + 1].t }))); };

    function drawArc(F, q) {
      const side = sideOfA(q);
      const i = q.legs.findIndex((l) => q.t < l.t1);
      const l = q.legs[i];
      if (!side || !l || q.t < q.legs[0].t0 || l.kind === 'roll' || l.kind === 'bounce') return [];
      const at = (leg, t) => { const p = flight.on(leg, t); return [lens.fromAttack(side, p), Math.max(0.01, p[2])]; };
      const path = (leg, a, b) => trail(F, Array.from({ length: 31 }, (_, k) => at(leg, a + ((b - a) * k) / 30)));
      const e = q.ev[i];
      const pace = e && e.skill === 'E' && q.ev[i + 1] && q.ev[i + 1].skill === 'A' ? flight.pace(e, q.ev[i + 1]).color : '#ffffff';
      const out = [];
      if (i) out.push(s('path', { d: path(q.legs[i - 1], q.legs[i - 1].t0, q.legs[i - 1].t1), class: 'fl-arc past' }));
      out.push(s('path', { d: path(l, l.t0, l.t1), class: 'fl-arc rest' }), s('path', { d: path(l, l.t0, q.t), class: 'fl-arc edge' }), s('path', { d: path(l, l.t0, q.t), class: 'fl-arc', style: { stroke: pace } }));
      const b = at(l, q.t);
      const [c, r] = [F.toPicture(b[0], b[1]), F.toPicture(b[0], b[1] + 0.105)];
      if (c && r) { const [x, y] = px(c); out.push(s('circle', { cx: x, cy: y, r: Math.max(5, Math.hypot(px(r)[0] - x, px(r)[1] - y) + 4), class: 'fl-ball' })); }
      return out;
    }
    let said = '';
    const SERVE = '#7cc4ff'; // a cool color, as the sets run from white to orange
    /* The serve, from the server's hand until a second after the pass. */
    function serveNow(q) {
      const [e, n] = [q.ev[0], q.ev[1]];
      if (!e || !n || e.skill !== 'S' || n.skill !== 'R' || q.t < e.t || q.t >= n.t + 1.1) return null;
      const p = VB.pace.between(q.R.hits[0], q.R.hits[1]);
      const who = e.num ? `#${e.num}’s serve` : 'Serve';
      return [p ? `${p.mph == null ? '' : Math.round(p.mph) + ' mph · '}${p.sec.toFixed(2)} s` : who, p ? `${who}, hand to pass · calculated` : 'No exact time for this serve', SERVE];
    }
    function setNowSpeed(q) {
      const i = q.ev.findIndex((e, k) => e.skill === 'E' && q.ev[k + 1] && q.ev[k + 1].skill === 'A' && q.ev[k + 1].team === e.team && q.t >= e.t && q.t < q.ev[k + 1].t + 1.1);
      const p = i < 0 ? null : flight.pace(q.ev[i], q.ev[i + 1]);
      return p && [p.sec === null ? p.name : `${p.sec.toFixed(2)} s · ${Math.round(p.mph)} mph`, p.sec === null ? 'No exact time for this set' : `${p.name}, hands to hitter · calculated`, p.color];
    }
    // One card for both. Once the setter has the ball, the set is what counts.
    function drawSpeed(q, on) {
      const now = q && ((on.speed && setNowSpeed(q)) || (on.serve && serveNow(q)));
      card.hidden = !now;
      if (!now) { said = ''; return; }
      if (now.join() === said) return;
      said = now.join();
      card.style.borderLeftColor = now[2];
      ui.swap(card, h('strong', {}, now[0]), h('span', {}, now[1]));
    }

    /* ---------- the block's shadow, for swings a coach marked ---------- */
    let shaded = null; // { match, list }
    function shades() {
      const m = match();
      if (!m) return [];
      if (!shaded || shaded.match !== m) shaded = { match: m, list: store.attacksOf(m.id).filter((a) => VB.shadow.whole(a)) };
      return shaded.list;
    }
    function shadeNow(on) {
      if (opts.shade) return opts.shade();
      const v = film();
      return on.block && v ? shades().find((a) => a.videoId === v.id && video.currentTime > a.shadow.t - 0.12 && video.currentTime < a.shadow.t + 0.9) : null;
    }

    /* ---------- drawing ---------- */
    let last = {};
    const once = (key, val, fn) => { if (last[key] !== val) { last[key] = val; fn(); } };
    function paint() {
      const ready = player.ready && !!film() && box.w > 2;
      const on = opts.on || chosen();
      const c = ready && (edit ? edit.c : setNow());
      const F = c ? fit(c) : null;
      const sig = F ? memo.key : '';
      once('lines', sig + (on.lines || edit || want), () => gLines.replaceChildren(...(F && (on.lines || edit || want) ? drawLines(F) : [])));
      const shade = F && F.tall && !edit ? shadeNow(on) : null;
      once('shade', shade ? sig + shade.id + shade.result + JSON.stringify(shade.shadow) : '', () => gShade.replaceChildren(...(shade ? VB.shadow.draw(F, shade, { trail, px }) : [])));
      const rows = F && on.spots && !edit && opts.spots ? opts.spots() : [];
      const from = rows.length ? opts.from() : null;
      once('spots', `${sig}|${from}|${opts.now && opts.now()}|${rows.map((r) => r.a.id + r.a.land + r.result).join()}`, () => {
        heat.width = heat.width || 1;
        gSpots.replaceChildren(...(from ? drawSpots(F, rows, from).filter(Boolean) : []));
        if (!from) heat.getContext('2d').clearRect(0, 0, heat.width, heat.height);
      });
      const q = ready && !edit && (on.arc || on.speed || on.serve) ? rallyNow() : null;
      const arc = q && on.arc && F && F.tall ? drawArc(F, q) : [];
      gArc.replaceChildren(...arc);
      tag.hidden = !arc.length;
      drawSpeed(q, on);
      svg.classList.toggle('grab', !!(want && F) || !!edit);
      svg.classList.toggle('want', !!(want && F));
      if (panel) paintPanel();
    }
    player.watch(paint);
    for (const k of ['seeked', 'loadedmetadata', 'pause']) video.addEventListener(k, () => { if (k === 'loadedmetadata') { data = null; shaded = null; place(); } paint(); });

    /* ---------- clicks on the floor ---------- */
    const at = (e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
    const ring = s('path', { class: 'fl-ring' });
    svg.addEventListener('pointermove', (e) => {
      if (edit) return editMove(e);
      const F = want && fit();
      if (!F) return;
      const p = F.toFloor(at(e));
      ring.setAttribute('d', p ? trail(F, Array.from({ length: 25 }, (_, i) => [[p[0] + 0.35 * Math.cos((i / 24) * 6.2832), p[1] + 0.35 * Math.sin((i / 24) * 6.2832)], 0])) : '');
      if (!ring.isConnected) gEdit.append(ring);
    });
    svg.addEventListener('pointerleave', () => ring.remove());
    svg.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      if (edit) return editDown(e);
      const F = want && fit();
      if (!F) return;
      e.preventDefault();
      const p = F.toFloor(at(e));
      ring.remove();
      if (!p || Math.abs(p[0] - 4.5) > 16 || Math.abs(p[1]) > 18) return ui.toast('That is above the floor. Click where the feet or the ball touch it.');
      want(p);
    });
    svg.addEventListener('pointerup', (e) => { if (edit) editUp(e); });

    /* ---------- setting up the lines ---------- */
    const loupe = h('canvas', { class: 'floor-loupe', width: 150, height: 150, hidden: true });
    const bar = h('div', { class: 'floor-bar' });
    const steps = () => {
      const cam = lens.camOf(match().camera);
      const all = [...lens.SPOTS[cam], ...lens.NET[cam].map((x) => ({ ...x, net: true }))];
      const first = opts.first ? opts.first() : [];
      return first.length ? [...first.map((id) => all.find((x) => x.id === id)).filter(Boolean), ...all.filter((x) => !first.includes(x.id))] : all;
    };
    function setup(o = {}) {
      if (edit) return;
      if (!player.ready || !film()) return ui.toast('Open the film first.');
      video.pause();
      closePanel();
      const old = setNow();
      const from = o.fresh ? Math.round(video.currentTime * 100) / 100 : old && old.from != null ? old.from : 0;
      const c = o.fresh || !old ? { from, marks: {}, netH: old ? old.netH : flight.NETH } : JSON.parse(JSON.stringify(old));
      edit = { c, fresh: !!o.fresh, skip: new Set(), at: null, drag: null, all: !!match().courtAll && !lens.setAt(film(), video.currentTime) };
      edit.at = o.net ? steps().find((x) => x.net && !c.marks[x.id]) || null : fit(c) ? null : next();
      stage.append(loupe);
      player.bar.before(bar); // under the picture, so it never covers a corner
      stage.classList.add('setting');
      paintEdit();
    }
    const next = () => steps().find((x) => !edit.c.marks[x.id] && !edit.skip.has(x.id)) || null;
    const near = (q) => {
      const hit = steps().filter((x) => edit.c.marks[x.id]).map((x) => { const m = edit.c.marks[x.id]; return [x, Math.hypot((m[0] - q[0]) * box.w, (m[1] - q[1]) * box.h)]; }).sort((a, b) => a[1] - b[1])[0];
      return hit && hit[1] < 16 ? hit[0] : null;
    };
    const zoom = (q) => {
      const g = loupe.getContext('2d');
      const Z = 4;
      const [sw, sh] = [(150 / Z) * (video.videoWidth / box.w), (150 / Z) * (video.videoHeight / box.h)];
      g.fillStyle = '#111'; g.fillRect(0, 0, 150, 150);
      try { g.drawImage(video, q[0] * video.videoWidth - sw / 2, q[1] * video.videoHeight - sh / 2, sw, sh, 0, 0, 150, 150); } catch (e) { return; }
      g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(75, 55); g.lineTo(75, 95); g.moveTo(55, 75); g.lineTo(95, 75); g.stroke();
      const [x] = px(q);
      loupe.hidden = false;
      Object.assign(loupe.style, { left: box.x + (x > box.w / 2 ? 12 : box.w - 162) + 'px', top: box.y + 12 + 'px' });
    };
    function editDown(e) {
      e.preventDefault();
      const q = at(e);
      const hit = near(q);
      if (!hit && !edit.at) return;
      svg.setPointerCapture(e.pointerId);
      edit.drag = hit || edit.at;
      edit.c.marks[edit.drag.id] = q;
      zoom(q);
      paintEdit();
    }
    function editMove(e) {
      const q = at(e);
      zoom(q);
      if (!edit.drag) return;
      edit.c.marks[edit.drag.id] = q;
      paintEdit();
    }
    function editUp() {
      if (!edit.drag) return;
      if (edit.at && edit.drag.id === edit.at.id) edit.at = next();
      edit.drag = null;
      paintEdit();
    }
    function paintEdit() {
      const { c } = edit;
      const F = fit(c);
      const all = steps();
      const floorN = all.filter((x) => !x.net && c.marks[x.id]).length;
      paint();
      gEdit.replaceChildren(...all.filter((x) => c.marks[x.id]).map((x) => { const [a, b] = px(c.marks[x.id]); return s('g', { class: 'fl-pin' + (edit.drag && edit.drag.id === x.id ? ' on' : '') + (x.net ? ' net' : '') }, s('circle', { cx: a, cy: b, r: 14, fill: 'transparent' }), s('circle', { cx: a, cy: b, r: 5 })); }));
      const A = edit.at;
      const far = F && Math.max(...[[0, 0], [9, 0]].map((p) => F.blur(seen([p[0], lens.camOf(match().camera) === 'side' ? 0 : 9])) || 0));
      const wrong = floorN >= 4 && !F;
      const note = wrong ? 'These points do not make a court yet. Two on each sideline are needed, or one sideline and both tops of the net. Left and right must not be swapped.'
        : !F ? `${floorN} clicked. It takes at least four, with two on each sideline, or three on one sideline and both tops of the net.`
        : F.off != null && F.off > 0.35 ? `One point is off by about ${Math.round(F.off * 100)} cm. Drag the points until the lines sit on the court.`
        : `The lines fit. A click at the far end can still be off by about ${Math.max(5, Math.round((far * 100) / 5) * 5)} cm.${floorN < 6 ? ' More points make it more exact.' : ''}`;
      const btn = (label, fn, cls = 'dark', dis = false) => h('button', { type: 'button', class: 'btn small ' + cls, disabled: dis, onclick: (e) => { e.currentTarget.blur(); fn(); } }, label);
      ui.swap(bar, h('div', { class: 'floor-say' }, h('strong', {}, A ? `Click the ${A.label}` : 'Check the lines. Drag any point to move it.'), h('span', { class: wrong ? 'bad' : '' }, note)),
        A && A.net ? ui.select(NETS, String(c.netH || flight.NETH), (v) => { c.netH = +v; paintEdit(); }, { class: 'dark', 'aria-label': 'Net height' }) : null,
        match().videos.length > 1 ? h('label', { class: 'floor-all' }, h('input', { type: 'checkbox', checked: edit.all, onchange: (e) => { edit.all = e.target.checked; } }), 'Same camera in every file') : null,
        A ? btn('Not in the picture', () => { edit.skip.add(A.id); edit.at = next(); paintEdit(); }) : next() ? btn('Add another point', () => { edit.at = next(); paintEdit(); }) : null,
        Object.keys(c.marks).length ? btn('Start over', () => { c.marks = {}; edit.skip.clear(); edit.at = next(); paintEdit(); }) : null,
        btn('Cancel', () => finish(false)), btn('Done', () => finish(true), 'primary', !F));
    }
    function finish(keep) {
      const { c, all, fresh } = edit;
      const [m, v] = [match(), film()];
      const F = fit(c);
      edit = null;
      if (keep && F) {
        if (all) { m.courtAll = { ...c, from: 0 }; for (const x of m.videos) delete x.court; } else v.court = [...(v.court || []).filter((x) => x.from !== c.from), c].sort((a, b) => a.from - b.from);
        if (opts.save) opts.save(m, v); else { store.put('matches', m); store.saveSettings({ film: { ...chosen(), lines: true } }); }
        ui.toast(fresh ? 'New court lines from here on.' : 'Court lines saved for this film.');
        if (opts.onset) opts.onset();
      }
      bar.remove(); loupe.remove(); loupe.hidden = true;
      stage.classList.remove('setting');
      gEdit.replaceChildren();
      last = {};
      paint();
      if (opts.ondone) opts.ondone();
    }

    /* ---------- the switches ---------- */
    let panel = null;
    const button = h('button', { type: 'button', class: 'btn dark icon-only floor-btn', 'aria-label': 'Court lines, serve and set speed, ball arc', title: 'Court lines, serve and set speed, ball arc', 'aria-expanded': 'false', onclick: (e) => { if (e.detail) button.blur(); if (panel) closePanel(); else openPanel(); } }, ui.icon('layers'));
    let shown = '';
    function why(id) {
      if (!player.ready) return 'Open the film first.';
      const c = setNow();
      const F = c && fit(c);
      if (id === 'speed') return !store.ralliesOf(match().id) ? 'Needs the touches: a .dvw file, or rallies you chart.' : !timed() ? 'Needs exact times: the .dvw with its .xml, or touches charted with the film stopped on them.' : '';
      if (id === 'serve') return !store.ralliesOf(match().id) ? 'Needs the touches: a .dvw file, or rallies you chart.' : !serveTimed() ? 'Needs exact times: the .dvw with its .xml, or a serve and pass charted with the film stopped on them.' : '';
      if (!F) return 'Set up the court lines first.';
      if (id === 'spots') return opts.spots ? '' : 'Not for these clips.';
      if (id === 'block') return !F.tall ? 'Needs two clicks on the top of the net.' : shades().length ? '' : 'Mark a swing first.';
      if (id === 'arc') return !store.ralliesOf(match().id) ? 'Needs the touches: a .dvw file, or rallies you chart.' : F.tall ? '' : 'Needs two clicks on the top of the net.';
      return '';
    }
    function paintPanel(force) {
      const on = chosen();
      const c = player.ready ? setNow() : null;
      const key = JSON.stringify([on, SWITCHES.map(([id]) => why(id)), !!c]);
      if (!force && key === shown) return;
      shown = key;
      const link = (label, fn) => h('button', { type: 'button', class: 'btn dark small', onclick: fn }, label);
      ui.swap(panel, h('strong', {}, 'On the film'), SWITCHES.map(([id, label]) => {
        const no = why(id);
        return h('div', { class: 'floor-row' }, h('label', { class: 'switch' + (no ? ' off' : '') }, h('input', { type: 'checkbox', role: 'switch', checked: !!on[id] && !no, disabled: !!no, onchange: async (e) => { await store.saveSettings({ film: { ...chosen(), [id]: e.target.checked } }); last = {}; paint(); } }), h('i'), h('span', {}, label)), no ? h('span', { class: 'muted small' }, no) : null);
      }), h('div', { class: 'floor-links' }, player.ready ? link(c ? 'Fix the court lines' : 'Set up court lines', () => setup()) : null,
        c && fit(c) && !fit(c).tall ? link('Add the net', () => setup({ net: true })) : null,
        c ? link('Camera moved: new lines from here', () => setup({ fresh: true })) : null,
        player.ready && opts.swing && opts.swing() ? link(VB.shadow.whole(opts.swing().a) ? 'Change this swing’s block shadow' : 'Mark this swing’s block shadow', () => {
          const r = opts.swing();
          closePanel(); video.pause();
          VB.shadow.film([r], { closed: () => { refresh(); if (VB.shadow.whole(r.a)) store.saveSettings({ film: { ...chosen(), block: true } }).then(paint); } });
        }) : null),
      h('p', { class: 'muted small' }, 'The camera has to stay still. Speeds and arc are worked out from touch times and spots, not measured on the picture.'));
    }
    const away = (e) => { if (panel && !panel.contains(e.target) && !button.contains(e.target)) closePanel(); };
    function openPanel() {
      panel = h('div', { class: 'floor-panel', role: 'group', 'aria-label': 'On the film', onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closePanel(); button.focus(); } } });
      shown = '';
      button.after(panel);
      button.setAttribute('aria-expanded', 'true');
      paintPanel(true);
      setTimeout(() => addEventListener('pointerdown', away, true));
    }
    function closePanel() {
      if (!panel) return;
      panel.remove(); panel = null;
      button.setAttribute('aria-expanded', 'false');
      removeEventListener('pointerdown', away, true);
    }

    return {
      button, setup, refresh, paint, rallyNow, sideOfA,
      /* Wait for clicks on the floor. fn gets the spot as seen on screen, in court metres. null stops waiting. */
      want(fn) { want = fn; if (!fn) ring.remove(); last = {}; paint(); },
      get ready() { return player.ready && !!fit(setNow()); },
      // For the block shadow: the fitted court, whether it knows the net, a click as a share of the picture, and that click as a line through the gym.
      fit: () => fit(), at,
      get court() { return setNow(); },
      get tall() { const F = player.ready && fit(setNow()); return !!F && F.tall; },
      sight(from) { const c = setNow(); const k = memo.key + from; if (sighted.key !== k) sighted = { key: k, see: VB.shadow.sight(lens.pose(c.marks, match().camera, c.netH, box.w / box.h), box.w / box.h, from) }; return sighted.see; },
      get editing() { return !!edit; },
      cancel() { if (edit) finish(false); },
      destroy() { closePanel(); if (edit) finish(false); },
    };
  };
})();
