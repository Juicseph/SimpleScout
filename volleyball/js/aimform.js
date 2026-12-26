/*
 * The parts the clip screen and the live count of the set tracker share: who sets and who hits, the kinds of set, the challenge, the target
 * and its editor, the target and the arc over a picture, and the scoreboard.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  const A = VB.aim;
  const B = VB.aimbook;
  const FT = A.FT;

  /* ---------- the target, from above: drag it, or drag its corner ---------- */
  function board(first, onmove, ondone) {
    const [W, K] = [320, 32];
    const x = (v) => 16 + v * K;
    const y = (d) => 20 + d * K;
    const H = y(4.4);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'aim-board', role: 'img', 'aria-label': 'The target from above. The net is at the top.' });
    let T = first;
    let drag = null;
    const snap = (v) => Math.round(v / (FT / 4)) * (FT / 4);
    function paint() {
      const [l, r, t, b] = [T.x - T.w / 2, T.x + T.w / 2, T.d - T.l / 2, T.d + T.l / 2];
      svg.replaceChildren(s('rect', { x: x(0), y: y(0), width: 9 * K, height: H - y(0), class: 'aim-floor' }), s('line', { x1: x(0), x2: x(9), y1: y(3), y2: y(3), class: 'aim-line' }),
        s('line', { x1: x(-0.3), x2: x(9.3), y1: y(0), y2: y(0), class: 'aim-net' }), ...[0, 9].map((v) => s('circle', { cx: x(v), cy: y(0), r: 4, class: 'aim-ant' })),
        s('text', { x: x(4.5), y: 12, class: 'aim-tick' }, 'Net'), s('text', { x: x(8.95), y: y(3) - 5, class: 'aim-tick end' }, '3-meter line'),
        s('rect', { x: x(l - T.near), y: Math.max(y(0), y(t - T.near)), width: (T.w + 2 * T.near) * K, height: y(b + T.near) - Math.max(y(0), y(t - T.near)), rx: 5, class: 'aim-near' }),
        s('rect', { x: x(l), y: y(t), width: T.w * K, height: T.l * K, rx: 3, class: 'aim-box' }), s('rect', { x: x(r) - 1, y: y(b) - 1, width: 11, height: 11, rx: 2, class: 'aim-grip' }));
    }
    const at = (e) => { const b = svg.getBoundingClientRect(); return [((e.clientX - b.left) * (W / b.width) - 16) / K, ((e.clientY - b.top) * (H / b.height) - 20) / K]; };
    svg.addEventListener('pointerdown', (e) => {
      const [u, v] = at(e);
      const [gu, gv] = [u - T.x - T.w / 2, v - T.d - T.l / 2]; // from the corner, where the grip hangs on the outside
      const size = gu > -0.08 && gv > -0.08 && Math.max(gu, gv) < 0.45;
      drag = { size, off: [T.x - u, T.d - v], grip: [gu, gv], from: [T.x - T.w / 2, T.d - T.l / 2] };
      if (!size && (Math.abs(u - T.x) > T.w / 2 + 0.3 || Math.abs(v - T.d) > T.l / 2 + 0.3)) drag.off = [0, 0]; // a click elsewhere brings it there
      svg.setPointerCapture(e.pointerId); e.preventDefault(); move(e);
    });
    function move(e) {
      if (!drag) return;
      const [u, v] = at(e);
      if (drag.size) {
        const [w, l] = [A.clamp(snap(u - drag.grip[0] - drag.from[0]), FT, 3), A.clamp(snap(v - drag.grip[1] - drag.from[1]), FT, 3)];
        T = { ...T, w, l, x: drag.from[0] + w / 2, d: drag.from[1] + l / 2 };
      } else T = { ...T, x: A.clamp(snap(u + drag.off[0]), 0, 9), d: A.clamp(snap(v + drag.off[1]), T.l / 2, 4) };
      paint(); onmove(T);
    }
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerup', () => { if (drag) { drag = null; ondone(T); } });
    paint();
    return { el: svg, set(t) { T = t; paint(); } };
  }

  /* ---------- small parts ---------- */
  const btn = (label, fn, cls = 'dark', o = {}) => h('button', { type: 'button', class: 'btn ' + cls, onclick: fn, ...o }, label);
  const roster = (test = () => true) => { const t = VB.app.home(); return ((t && t.roster) || []).filter(test).sort((a, b) => a.num - b.num); };
  const person = (p) => ({ value: p.num, label: `#${p.num}${p.name ? ' ' + p.name : ''}${p.pos ? `, ${p.pos}` : ''}` });
  // Everybody, the likely ones first, and whoever is picked already even if they left the roster.
  function people(likely, picked = []) {
    const all = roster();
    const list = [...all.filter(likely), ...all.filter((p) => !likely(p))].map(person);
    return [...list, ...picked.filter((n) => n && !all.some((p) => p.num === n)).map((n) => ({ value: n, label: '#' + n }))];
  }
  const setters = (picked) => people((p) => p.pos === 'S', picked);
  const hitters = (picked) => people((p) => !['S', 'L', 'DS'].includes(p.pos), picked);
  const typeList = (clip) => [...B.types(), ...(clip.type === B.MIX || B.types().some((t) => t.id === clip.type) ? [] : [B.typeOf(clip.type)])].map((t) => ({ value: t.id, label: `${VB.setName(t.id)}${t.name && t.name !== t.id ? ', ' + t.name.toLowerCase() : ''}` })).concat({ value: B.MIX, label: 'Mixed, by where they land' });
  /* A line of people in the order they go: each one's number to take out, and a list to add from. */
  function lineOf(list, options, { label, none, more, change }) {
    const add = ui.select([{ value: '', label: list.length ? more : none }, ...options.filter((o) => !list.includes(o.value))], '', (x) => { if (x) change([...list, x]); }, { class: 'dark', 'aria-label': label });
    return h('div', { class: 'aim-crew' }, list.map((n, i) => h('button', { type: 'button', class: 'aim-one', title: 'Take out', 'aria-label': `Take ${B.nameOf(n)} out`, onclick: () => change(list.filter((_, j) => j !== i)) }, list.length > 1 ? h('i', {}, String(i + 1)) : null, B.nameOf(n), ui.icon('x', 12))), add);
  }

  /* ---------- the drill ---------- */
  /*
   * clip: the record, changed in place. loose: nothing is kept. on: what the screen does about a change:
   *   who()     people, turns or the challenge changed: count again
   *   kind()    other kinds of set are looked for now
   *   plan()    the target moved on the screen, not yet let go
   *   aim()     the target changed
   *   again()   draw the whole panel again
   * told(): what this camera can tell about the target, as something to show. flip(): the setter is on the other side of the net, or null.
   */
  function drill(clip, { loose = false, on, told = () => null, flip = () => null }) {
    let shown = B.kinds(clip)[0]; // whose target is on the screen to change
    let whose = '';
    let T;
    const fresh = () => { T = B.targetOf(shown, whose); };
    fresh();
    const kindTo = (x) => { shown = x; const l = B.line(clip, x); whose = l.length === 1 && B.ownTarget(x, l[0]) ? l[0] : ''; fresh(); };

    function who() {
      const crew = B.crew(clip);
      const setCrew = (l) => { clip.num = l[0] || null; if (l.length > 1) clip.setters = l; else { delete clip.setters; delete clip.every; } on.who(); on.again(); };
      const turns = crew.length > 1 && !B.timed(clip) ? h('label', { class: 'aim-field' }, h('span', {}, 'The next setter comes in'), ui.select([...[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20].map((n) => ({ value: String(n), label: n === 1 ? 'after every ball' : `after ${n} balls` })), { value: '0', label: 'when I say so' }], String(B.every(clip)), (x) => { clip.every = +x; on.who(); on.again(); }, { class: 'dark' })) : null;
      return h('div', {}, h('div', { class: 'aim-field' }, h('span', {}, crew.length > 1 ? 'Setters, in the order they go' : 'Setter'), lineOf(crew, setters(crew), { label: crew.length ? 'Add a setter' : 'Setter', none: 'No name', more: 'Add another', change: setCrew })), turns,
        crew.length > 1 && !B.every(clip) && !B.timed(clip) ? h('p', { class: 'small muted' }, 'Open the first set of each turn in the list and pick who set it. The ones after it follow. In a live count, press N.') : null,
        h('label', { class: 'aim-field' }, h('span', {}, 'Set'), ui.select(typeList(clip), clip.type, (x) => { clip.type = x; kindTo(B.kinds(clip)[0]); on.kind(); on.again(); }, { class: 'dark' })), clip.type === B.MIX ? kinds() : null, plan(), hits(), game());
    }
    // The drill in one line, for a panel that has more to show than the form.
    const told_ = () => [B.crew(clip).map((n) => '#' + n).join(', ') || 'No setter named', clip.plan ? 'planned drill' : '', clip.type === B.MIX ? 'mixed sets' : VB.setName(clip.type), clip.game ? B.gameName(clip.game) : ''].filter(Boolean).join(' · ');
    let shut = true;
    const folded = () => h('details', { class: 'aim-more aim-drill', open: !shut, ontoggle: (e) => { if (e.target === e.currentTarget) shut = !e.currentTarget.open; } }, h('summary', {}, 'The drill', h('span', {}, told_())), who());
    // Which kinds the drill has: the fewer there are, the surer it is which one a set was.
    function kinds() {
      const has = B.kinds(clip);
      return h('div', { class: 'aim-kinds', role: 'group', 'aria-label': 'Kinds of set in this drill' }, h('span', { class: 'small muted' }, 'In this drill:'), B.types().map((t) => h('button', { type: 'button', class: 'aim-tab' + (has.includes(t.id) ? ' on' : ''), 'aria-pressed': String(has.includes(t.id)), title: t.name, onclick: () => {
        const next = B.types().map((q) => q.id).filter((id) => (id === t.id ? !has.includes(id) : has.includes(id)));
        if (!next.length) return;
        clip.kinds = next; if (!next.includes(shown)) kindTo(next[0]);
        on.kind(); on.again();
      } }, t.id)));
    }
    // Who hits which set. Two or more take turns, one ball each.
    let open = !!clip.hitters;
    function hits() {
      const list = B.kinds(clip);
      const names = list.filter((k) => B.line(clip, k).length);
      const box = h('details', { class: 'aim-more', open, ontoggle: (e) => { open = e.currentTarget.open; } }, h('summary', {}, 'Hitters', h('span', {}, names.length ? names.map((k) => `${list.length > 1 ? k + ' ' : ''}${B.line(clip, k).map((n) => '#' + n).join(', ')}`).join(' · ') : 'Anyone')),
        list.map((k) => h('div', { class: 'aim-field' }, h('span', {}, list.length > 1 ? VB.setName(k) : B.line(clip, k).length > 1 ? 'They take turns, one ball each' : 'Who hits it'), lineOf(B.line(clip, k), hitters(B.line(clip, k)), { label: `Hitter for ${VB.setName(k)}`, none: 'Anyone', more: 'Add another', change: (l) => {
          const all = { ...(clip.hitters || {}), [k]: l };
          if (!l.length) delete all[k];
          if (Object.keys(all).length) clip.hitters = all; else delete clip.hitters;
          open = true; kindTo(shown); on.who(); on.again();
        } }))), h('p', { class: 'small muted' }, 'With a hitter picked you can give them a target of their own below.'));
      return box;
    }
    // What a drill made from the misses is made of.
    function plan() {
      const list = Object.entries(clip.plan || {}).filter(([n, l]) => l.length && (B.crew(clip).includes(n) || n === ''));
      if (!list.length) return null;
      return h('div', { class: 'aim-field aim-plan' }, h('span', {}, 'The plan'), list.map(([n, l]) => h('p', {}, list.length > 1 ? h('b', {}, `${B.nameOf(n)}: `) : null, l.map((b) => `${b.n} ${VB.setName(b.type)}s, make ${b.goal}`).join('. ') + '.')), h('div', {}, btn('Drop the plan', () => { delete clip.plan; on.who(); on.again(); }, 'dark small')));
    }
    function game() {
      const g = clip.game;
      const put = (x) => { if (x) clip.game = x; else delete clip.game; on.who(); };
      const [least, most] = g ? A.limits(g.kind) : [];
      const count = g ? h('input', { type: 'number', min: least, max: most, step: g.kind === 'clock' ? 5 : 1, value: String(g.n), 'aria-label': `How many ${B.GAME[g.kind][1]}`, onchange: (e) => { if (!clip.game || clip.game.kind !== g.kind) return; const n = Math.round(+e.target.value); if (n >= least && n <= most) put({ ...g, n }); else e.target.value = g.n; } }) : null;
      const crew = B.crew(clip);
      const how = g && {
        shrink: 'Every make takes an eighth off the target, down to a foot.',
        clock: `The clock starts when the first set leaves the hands. A set let go before the time is up counts.${crew.length > 1 ? ' Then the next setter’s clock starts with their first set.' : ''}`,
        duel: crew.length > 1 ? 'Most makes wins. If they are level, it goes on until one is ahead after the same number of balls.' : null,
      }[g.kind];
      return h('div', { class: 'aim-field' }, h('span', {}, 'Challenge'), h('span', { class: 'aim-two' }, ui.select([{ value: '', label: 'None, just count' }, ...Object.entries(B.GAME).map(([value, [label]]) => ({ value, label }))], g ? g.kind : '', (x) => { if (x === 'duel') clip.every = 1; else if (g && g.kind === 'duel') delete clip.every; put(x ? { kind: x, n: A.GAMES[x] } : null); on.again(); }, { class: 'dark', 'aria-label': 'Challenge' }), g ? [count, B.GAME[g.kind][1]] : null),
        how ? h('small', {}, how) : null, g && g.kind === 'duel' && crew.length < 2 ? h('small', { class: 'aim-warn' }, 'This needs two setters. Add the second one at the top.') : null);
    }

    /* the target */
    const opt = (from, to, step, text) => { const out = []; for (let k = from; k <= to + 1e-6; k += step) out.push({ value: String(Math.round(k * 1000) / 1000), label: text(k) }); return out; };
    const near = (list, v) => list.reduce((a, b) => (Math.abs(+b.value - v) < Math.abs(+a.value - v) ? b : a)).value;
    const pick = (label, list, value, fn) => h('label', { class: 'aim-field' }, h('span', {}, label), ui.select(list, near(list, value), (x) => fn(+x), { class: 'dark' }));
    const two = (label, unit, value, step, fn) => {
      const box = (i) => h('input', { type: 'number', step, min: 0, value: value ? String(value[i]) : '', placeholder: 'any', 'aria-label': `${label}, ${i ? 'most' : 'least'}`, onchange: () => { const x = [a, b].map((q) => (q.value === '' ? null : +q.value)); fn(x.every((q) => q != null && q > 0) && x[0] < x[1] ? x : null, x.every((q) => q == null)); } });
      const [a, b] = [box(0), box(1)];
      return h('div', { class: 'aim-field' }, h('span', {}, label), h('span', { class: 'aim-two' }, a, 'to', b, unit));
    };
    function editor() {
      const say = h('p', { class: 'small' });
      const news = h('div');
      const mine = h('p', { class: 'small aim-own', hidden: !whose });
      const tell = () => { const right = T.x > 4.5; ui.swap(say, `Middle of the target: ${A.feet(right ? 9 - T.x : T.x)} in from the ${right ? 'right' : 'left'} antenna, ${A.feet(T.d)} off the net.`); if (whose) ui.swap(mine, B.ownTarget(shown, whose) ? ['Only for ', h('strong', {}, B.nameOf(whose)), '.'] : ['Move it to give ', h('strong', {}, B.nameOf(whose)), ' a target of their own. For now it is the one for everyone.']); };
      let late = 0;
      const change = async (t, back) => { T = t; plan.set(t); on.plan(); clearTimeout(late); late = setTimeout(() => news.isConnected && ui.swap(news, told()), 60); const had = whose && own(whose); if (!loose) await B.setTarget(shown, whose, back ? null : t); tell(); on.aim(); if (whose && !had && own(whose)) on.again(); };
      const plan = board(T, (t) => { T = t; tell(); on.plan(); }, change);
      tell(); ui.swap(news, told());
      const list = B.line(clip, shown);
      const mates = hitters(list);
      const own = (n) => B.ownTarget(shown, n);
      const names = [...mates.filter((o) => list.includes(o.value)), ...mates.filter((o) => !list.includes(o.value))].map((o) => ({ value: o.value, label: o.label + (own(o.value) ? ', own target' : '') }));
      const which = h('div', { class: 'aim-fields' }, B.kinds(clip).length > 1 ? h('label', { class: 'aim-field' }, h('span', {}, 'Target for'), ui.select(typeList(clip).filter((t) => B.kinds(clip).includes(t.value)), shown, (x) => { kindTo(x); on.again(); on.plan(); }, { class: 'dark' })) : null,
        names.length ? h('label', { class: 'aim-field' }, h('span', {}, 'Hitter'), ui.select([{ value: '', label: 'Everyone' }, ...names], whose, (x) => { whose = x; fresh(); on.again(); on.plan(); }, { class: 'dark', 'aria-label': 'Target for which hitter' })) : null);
      const turn = flip();
      return [which, mine, h('p', { class: 'small muted' }, 'Left and right are as the setter’s team faces the net. Drag the box, or its corner to size it.'), plan.el, say,
        h('div', { class: 'aim-fields' },
          pick('Along the net', opt(FT, 3, FT / 2, (k) => A.feet(k)), T.w, (w) => change({ ...T, w })), pick('Off the net', opt(FT, 3, FT / 2, (k) => A.feet(k)), T.l, (l) => change({ ...T, l, d: Math.max(T.d, l / 2) })),
          pick('Height', opt(7 * FT, 11 * FT, FT / 4, (k) => A.feet(k)), T.h, (z) => change({ ...T, h: z })), pick('Close is within', opt(FT / 2, 3 * FT, FT / 2, (k) => A.inches(k)), T.near, (n) => change({ ...T, near: n })),
          two('Time from the hands', 's', T.sec, 0.05, (x, none) => { if (x || none) change({ ...T, sec: x }); }), two('Top of the arc', 'ft', T.peak && T.peak.map((k) => Math.round((k / FT) * 10) / 10), 0.5, (x, none) => { if (x || none) change({ ...T, peak: x && x.map((k) => k * FT) }); })),
        h('p', { class: 'small muted' }, 'A make is a ball that comes down through the box. Time and height of the arc are scored on their own. Leave them empty for no goal.'),
        news, h('div', { class: 'aim-row' }, turn ? btn('Other side of the net', () => { turn(); ui.swap(news, told()); }, 'dark small') : null, whose ? (own(whose) ? btn('Same as everyone', () => change(B.targetOf(shown), true).then(() => { fresh(); on.again(); on.plan(); }), 'dark small') : null) : btn('Usual target', () => change(A.usual(B.typeOf(shown))), 'dark small'))];
    }
    return { who, folded, editor, fresh, get T() { return T; }, get shown() { return shown; } };
  }
  /* How well a camera places a set at a target, in words. q: from VB.aim.sight, or null. many: two cameras. */
  function reach(q, T, many) {
    if (!q) return h('p', { class: 'aim-warn' }, 'This camera cannot see a set go to this target. Move the target, fix the court lines, or film from farther back.');
    const [a, b] = [q.sx, q.sd].map((x) => x * 1.64);
    const rough = [a > T.w * 0.45 ? 'wider along the net' : '', b > T.l * 0.45 ? 'deeper off the net' : ''].filter(Boolean);
    return h('p', { class: rough.length ? 'aim-warn' : 'small muted' }, `From ${many ? 'these two cameras' : 'this camera'} a set here should be placed to within about ${A.inches(a)} along the net and ${A.inches(b)} off it.${rough.length ? ` That is rough for this target. Make it ${rough.join(' and ')}, or expect many calls to check.` : ''}`);
  }

  /* ---------- over the picture ---------- */
  const path = (pts, shut) => { const l = pts.filter(Boolean); return l.length > 1 && (!shut || l.length === pts.length) ? 'M' + l.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + (shut ? 'Z' : '') : ''; };
  const slab = (X, D, w, l, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [X + (a * w) / 2, D + (b * l) / 2, z]);
  /* The target in the air and the arc of a set. to: a spot in the setter's frame to the picture. now: the row in the air or just down, at time t. */
  function scene(to, { aim, now = null, t = 0 }) {
    const parts = [];
    const top = slab(aim.x, aim.d, aim.w, aim.l, aim.h).map(to);
    const low = slab(aim.x, aim.d, aim.w, aim.l, 0).map(to);
    const done = now && t >= now.t;
    // A net hangs under the rim, so the target also shows to a camera at its own height.
    const [N, D] = [4, 0.42];
    const at = (i, k) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; const e = Math.floor(i / N) % 4; const f = (i % N) / N; const [a, b] = [0, 1].map((j) => c[e][j] + (c[(e + 1) % 4][j] - c[e][j]) * f); const n = 1 - 0.34 * k; return to([aim.x + (a * n * aim.w) / 2, aim.d + (b * n * aim.l) / 2, aim.h - D * k]); };
    const mesh = [];
    for (let i = 0; i < 4 * N; i++) mesh.push(path([at(i, 0), at(i + 1, 0.5), at(i, 1)]), path([at(i + 1, 0), at(i, 0.5), at(i + 1, 1)]));
    parts.push(s('path', { d: path(low, true), class: 'aim-shade' }), s('path', { d: mesh.join(''), class: `aim-mesh${done ? ' ' + now.call : ''}` }), ...top.map((p, i) => (p && low[i] ? s('line', { x1: p[0], y1: p[1], x2: low[i][0], y2: low[i][1], class: 'aim-post' }) : null)),
      s('path', { d: path(slab(aim.x, aim.d, aim.w + 2 * aim.near, aim.l + 2 * aim.near, aim.h).map(([a, b, c]) => to([a, Math.max(0, b), c])), true), class: 'aim-ring' }),
      s('path', { d: path(top, true), class: `aim-hoop${done ? ' ' + now.call : ''}` }));
    if (now) {
      const upto = now.set.p.filter((q) => q[0] <= Math.min(t, now.t));
      const next = now.set.p[upto.length];
      if (upto.length && next && t < now.t) { const a = upto[upto.length - 1]; const k = (t - a[0]) / (next[0] - a[0]); upto.push(a.map((x, j) => x + (next[j] - x) * k)); }
      if (done && now.r) upto.push([now.t, now.r.x, now.r.d, now.r.low ? now.r.peak : now.T.h]);
      const spots = (l) => path(l.map((q) => to([q[1], q[2], q[3]])));
      // What was seen, and dotted from where a hitter took it: that part is worked out.
      const cut = now.r && now.r.early ? now.set.t1 : Infinity;
      const [real, rest] = [upto.filter((q) => q[0] <= cut), upto.filter((q) => q[0] > cut)];
      if (rest.length && real.length) rest.unshift(real[real.length - 1]);
      const tone = done ? ' ' + now.call : '';
      parts.push(s('path', { d: spots(real), class: 'aim-arc back' }), s('path', { d: spots(real), class: `aim-arc${tone}` }), s('path', { d: spots(rest), class: `aim-arc rest${tone}` }));
      const e = upto.length && to(upto[upto.length - 1].slice(1, 4));
      if (done && e) { const g = s('g', { class: `aim-mark ${now.call}`, transform: `translate(${e[0].toFixed(1)} ${e[1].toFixed(1)}) scale(1.5)` }); g.append(B.shape(now.call)); parts.push(g); }
    }
    return parts.filter(Boolean);
  }

  /* ---------- the scoreboard ---------- */
  /*
   * rows: the sets so far, as gameOf() gives them. rounds: of the challenge. up: whose turn it is. left: seconds on their clock, null before it
   * starts. grew: the last one was a make, just now. With several setters the big number is for the one whose turn it is, and the others stand
   * under it.
   */
  function score(clip, rows, rounds, { up = '', grew = false, left = null } = {}) {
    const g = clip.game;
    if (g && g.kind === 'duel' && B.crew(clip).length > 1) return versus(clip, rounds, g, up);
    const many = B.crew(clip).length > 1;
    const clock = B.timed(clip);
    const round = !g ? null : clock ? (left == null ? null : rounds[rounds.length - 1]) : [...rounds].reverse().find((o) => o.num === up) || null;
    const mine = clock ? (round ? rows.filter((r) => r.clock && !r.clock.late && r.clock.from === round.t0) : []) : many ? rows.filter((r) => r.num === up) : rows;
    const n = A.tally(mine);
    const best = (num) => rounds.filter((o) => o.done && o.num === num).reduce((a, b) => (!a || A.better(g, b, a) ? b : a), null);
    const others = clock ? B.crew(clip).concat(many ? [] : ['']).slice(0, many ? undefined : 1).map((x) => { const o = best(x); return o ? h('span', {}, many ? h('b', {}, '#' + x) : 'Best', ` ${B.standing(g, o)}`) : null; }).filter(Boolean)
      : many ? B.crew(clip).filter((x) => x !== up).map((x) => { const q = A.tally(rows.filter((r) => r.num === x)); return h('span', {}, h('b', {}, '#' + x), ` ${q.make} / ${q.n}`); }) : [];
    const plan = B.planOf(clip, many ? up : B.crew(clip)[0] || '', rows);
    return [many && up ? h('div', { class: 'aim-up' }, B.nameOf(up)) : null,
      clock ? h('div', { class: 'aim-clock' + (left != null && left <= 10 ? ' low' : '') }, B.clockFace(left == null ? g.n : left), left == null ? h('small', {}, 'Starts with the first set') : null) : null,
      h('div', { class: 'aim-big' }, h('strong', { class: grew ? 'pop' : null }, String(n.make)), h('span', {}, `/ ${n.n}`)), h('div', { class: 'aim-small' }, h('b', {}, n.n ? VB.stats.pct(n.pct) : '–'), h('span', {}, `Streak ${n.streak}`), h('span', {}, `Best ${n.best}`)),
      g && !clock ? h('div', { class: 'aim-game' + (round && round.done ? ' won' : '') }, h('span', {}, B.gameName(g) + (round && round.no > 1 ? `, round ${round.no}` : '')), h('b', {}, round ? (round.done ? (g.kind === 'shrink' ? `Over: ${B.ending(g, round)}` : `Done in ${ui.count(round.n, 'set')}`) : B.standing(g, round)) : 'Not started')) : null,
      plan ? h('div', { class: 'aim-game aim-blocks' }, plan.list.map((b) => h('span', { class: b === plan.now ? 'now' : '' }, h('i', {}, VB.setName(b.type)), h('i', {}, `${b.had} / ${b.n}`), h('i', { class: b.met ? 'met' : '' }, `${b.made} of ${b.goal} makes`))), plan.now ? null : h('b', {}, plan.list.every((b) => b.met) ? 'Every goal met' : 'All balls done')) : null,
      others.length ? h('div', { class: 'aim-others' }, others) : null];
  }
  // Two or more against each other: everybody's makes and a mark for each ball.
  function versus(clip, rounds, g, up) {
    const crew = B.crew(clip);
    const m = rounds.length ? rounds[rounds.length - 1].match : null;
    const side = (num, i) => { const calls = m ? m.calls[i] : []; return h('div', { class: 'aim-vs' + (num === up && !(m && m.win) ? ' up' : '') + (m && m.win === num ? ' won' : '') }, h('span', {}, B.nameOf(num) || 'No name'), h('strong', {}, String(calls.filter((c) => c === 'make').length)), h('i', {}, calls.slice(-12).map((c) => B.mark(c, 13)))); };
    const each = m ? Math.min(...m.calls.map((l) => l.length)) : 0;
    const won = rounds.filter((o) => o.match && o.match.win === o.num);
    return [h('div', { class: 'aim-game first' }, h('span', {}, B.gameName(g) + (m && m.no > 1 ? `, match ${m.no}` : ''))), h('div', { class: 'aim-sides' }, crew.map(side)),
      h('div', { class: 'aim-game' + (m && m.win ? ' won' : '') }, h('b', {}, m && m.win ? `${B.nameOf(m.win)} wins` : each >= g.n ? 'Level, so it goes on' : `Ball ${Math.min(g.n, each + 1)} of ${g.n}`), up && !(m && m.win) ? h('span', {}, `${B.nameOf(up)} to set`) : null),
      m && m.no > 1 ? h('div', { class: 'aim-others' }, crew.map((x) => h('span', {}, h('b', {}, '#' + x), ` won ${won.filter((o) => o.num === x).length}`))) : null];
  }

  VB.aimform = { board, drill, reach, scene, score, setters, hitters, typeList, btn };
})();
