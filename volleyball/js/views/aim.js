/* The set tracker's page: makes out of attempts like a shot tracker, where the misses go, the arcs, and how it moves from clip to clip. Its other tabs are in js/views/aimpages.js. */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  const A = VB.aim;
  const S = VB.stats;
  const pick = { num: 'all', type: 'all', clip: 'all', hit: 'all' };
  const mid = (v) => { const l = v.filter((x) => x != null).sort((a, b) => a - b); return l.length ? (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2 : null; };
  const day = (c) => VB.aimpages.day(c.at);
  const TABS = [['count', '#/settracker', 'Count'], ['next', '#/settracker/next', 'Next drill'], ['release', '#/settracker/release', 'Same release'], ['ends', '#/settracker/ends', 'Start and finish'], ['records', '#/settracker/records', 'Records']];
  // What can be picked at the top of each tab.
  const FILTERS = { count: ['num', 'type', 'hit', 'clip'], next: ['num'], release: ['num', 'clip'], ends: ['num', 'type'], records: ['type'] };
  const NAMES = () => VB.aimroom.NAMES;

  VB.views.settracker = function settracker(root, args = []) {
    const R = VB.aimroom;
    const P = VB.aimpages;
    const at = TABS.some(([id]) => id === args[0]) ? args[0] : 'count';
    const again = () => VB.app.render();
    const clips = R.clips();
    const all = clips.flatMap((c) => R.rowsOf(c));
    const go = (row) => R.open(row.clip, { closed: again, at: row.set.id });
    // drill: what the clips were made for, from the next drill's page.
    async function add(got, drill) {
      if (!got.length) return;
      const made = await R.make(got);
      if (drill) for (const c of made) { delete c.game; delete c.setters; delete c.kinds; Object.assign(c, structuredClone(drill)); await R.keep(c); }
      if (made.length > 1) ui.toast(`${ui.count(made.length, 'clip')} added. Set up the first one, and the others can use the same court lines.`);
      again();
      R.open(made[0], { closed: again });
    }
    const adder = h('button', { type: 'button', class: 'btn primary', onclick: async () => add(await VB.media.pick(true)) }, ui.icon('plus'), 'Add a clip');
    const counter = () => h('button', { type: 'button', class: 'btn', onclick: () => live() }, ui.icon('camera'), 'Count live');
    const live = (drill = null) => { VB.views.practice.next = 'count'; VB.views.practice.drill = drill; VB.app.go('practice'); };
    root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Set tracker'), clips.length ? [adder, counter()] : null, clips.length ? h('button', { type: 'button', class: 'btn', onclick: () => ui.modal('How to film it', filming(), [{ label: 'Close', run() {} }], { wide: true }) }, 'How to film it') : null));
    if (!clips.length) return root.append(empty(adder, counter(), again));
    root.append(h('nav', { class: 'tabs', 'aria-label': 'Set tracker' }, TABS.map(([id, href, label]) => h('a', { href, class: at === id ? 'on' : '', 'aria-current': at === id ? 'page' : null }, label))));

    const fresh = clips.find((c) => c.id === VB.views.settracker.at); // just counted live
    VB.views.settracker.at = null;
    if (fresh) setTimeout(() => R.open(fresh, { closed: again }));

    const nums = [...new Set(all.map((r) => r.num))].sort((a, b) => a - b);
    const kinds = [...new Set(all.map((r) => r.type))];
    const hits = [...new Set(all.map((r) => r.hit).filter(Boolean))].sort((a, b) => a - b);
    if (pick.hit !== 'all' && !hits.includes(pick.hit)) pick.hit = 'all';
    if (pick.num !== 'all' && !nums.includes(pick.num)) pick.num = 'all';
    if (pick.type !== 'all' && !kinds.includes(pick.type)) pick.type = 'all';
    if (pick.clip !== 'all' && !clips.some((c) => c.id === pick.clip)) pick.clip = 'all';
    const has = (k) => FILTERS[at].includes(k);
    const val = (k) => (has(k) ? pick[k] : 'all');
    const fits = (r) => ['num', 'type', 'hit'].every((k) => val(k) === 'all' || r[k] === pick[k]);
    const rows = all.filter((r) => fits(r) && (val('clip') === 'all' || r.clip.id === pick.clip)).sort((a, b) => a.clip.at - b.clip.at || a.t - b.t);
    const set = (k) => (v) => { pick[k] = v; again(); };
    if (all.length) {
      root.append(h('div', { class: 'aim-pick' },
        has('num') && nums.length > 1 ? ui.select([{ value: 'all', label: 'All setters' }, ...nums.map((n) => ({ value: n, label: R.nameOf(n) || 'No name' }))], pick.num, set('num'), { 'aria-label': 'Setter' }) : null,
        has('type') && kinds.length > 1 ? ui.segmented([{ value: 'all', label: 'All sets' }, ...kinds.map((k) => ({ value: k, label: VB.setName(k) }))], pick.type, set('type'), 'Kind of set') : null,
        has('hit') && hits.length ? ui.select([{ value: 'all', label: 'All hitters' }, ...hits.map((n) => ({ value: n, label: R.nameOf(n) }))], pick.hit, set('hit'), { 'aria-label': 'Hitter' }) : null,
        has('clip') && clips.length > 1 ? ui.select([{ value: 'all', label: 'All clips' }, ...clips.map((c) => ({ value: c.id, label: `${day(c)}, ${c.name}` }))], pick.clip, set('clip'), { 'aria-label': 'Clip' }) : null));
      if (at === 'count' && rows.length) root.append(count(rows), body(rows, go));
    }
    if (at !== 'count') {
      if (!rows.length) return root.append(h('p', { class: 'lede' }, 'Read a clip or count a drill live first.'));
      return root.append(at === 'next' ? P.next(rows, clips.filter((c) => pick.num === 'all' || !c.plan || pick.num in c.plan), { again, lean: (rs) => lean(rs, true), live, film: async (d) => add(await VB.media.pick(false), d), open: (c) => R.open(c, { closed: again }) })
        : at === 'release' ? P.release(rows, go) : at === 'ends' ? P.ends(rows, go) : P.records(rows, clips, go, { type: pick.type, team: VB.app.home() || VB.app.team() }));
    }
    root.append(challenges(clips.filter((c) => c.game && (pick.clip === 'all' || c.id === pick.clip)), go), progress(all.filter(fits), clips), shelf(clips, again));
  };

  // The samples belong to the sample team, where they fill every page.
  function toSample() {
    const back = VB.app.ws();
    VB.app.setScope({ wsId: VB.SAMPLE.workspace.id, teamId: null, matchIds: null });
    pick.clip = 'sample-sets-long';
    VB.app.go('#/settracker/next');
    ui.toast('This is the sample team.', { label: `Back to ${back.name}`, run: () => { VB.app.setScope({ wsId: back.id, teamId: null, matchIds: null }); VB.app.go('#/settracker'); } });
  }
  function empty(adder, counter, again) {
    const R = VB.aimroom;
    return h('section', { class: 'aim-start' }, h('p', { class: 'lede' }, 'Film setters from beside the net or behind the end line. The app finds each set, draws its arc, and counts makes, close ones and misses at a target you place.'),
      h('div', { class: 'aim-row' }, adder, counter, R.samples().map((x) => h('button', { type: 'button', class: 'btn', onclick: () => R.open(x, { closed: again }) }, `See a sample: ${x.sets.length} sets from ${x.second ? 'two cameras' : x.camera === 'side' ? 'beside the net' : 'the end line'}`))),
      VB.store.data.workspaces.has(VB.SAMPLE.workspace.id) ? h('p', { class: 'aim-more' }, 'Next drill, Same release, Start and finish and Records fill in once you have clips. ', h('button', { type: 'button', class: 'linkbtn', onclick: toSample }, 'See those pages with the samples')) : null,
      h('h2', {}, 'How to film it'), filming());
  }
  // The two places a camera can stand, drawn from above. The setter's half is the bottom one.
  function spot(where) {
    const cam = where === 'side' ? [147, 60, 180] : [60, 176, -90];
    const [cx, cy, turn] = cam;
    return s('svg', { viewBox: '0 0 176 196', class: 'aim-where', 'aria-hidden': 'true' }, s('rect', { x: 24, y: 4, width: 72, height: 144, class: 'aim-floor' }), ...[4, 52, 100, 148].map((y) => s('line', { x1: 24, x2: 96, y1: y, y2: y, class: 'aim-line' })), ...[24, 96].map((x) => s('line', { x1: x, x2: x, y1: 4, y2: 148, class: 'aim-line' })),
      s('line', { x1: 18, x2: 102, y1: 76, y2: 76, class: 'aim-net' }), s('path', { d: where === 'side' ? `M${cx - 8} ${cy + 16}L20 40M${cx - 8} ${cy + 16}L20 118` : `M${cx} ${cy - 8}L18 40M${cx} ${cy - 8}L102 40`, class: 'aim-see' }),
      s('path', { d: 'M70 80Q48 56 31 80', class: 'aim-toss' }), s('circle', { cx: 70, cy: 83, r: 4.5, class: 'aim-me' }), s('rect', { x: 25, y: 78, width: 13, height: 9, rx: 2, class: 'aim-box' }),
      s('g', { transform: `translate(${where === 'side' ? cx : cx} ${where === 'side' ? cy + 16 : cy}) rotate(${turn})` }, s('rect', { x: -9, y: -7, width: 14, height: 14, rx: 2.5, class: 'aim-cam' }), s('path', { d: 'M5 -3L11 -7V7L5 3Z', class: 'aim-cam' })));
  }
  function filming() {
    const way = (where, title, best, text) => h('div', { class: 'aim-way-to' }, spot(where), h('div', {}, h('h3', {}, title), h('p', {}, h('strong', {}, best)), h('p', {}, text)));
    return h('div', {}, h('div', { class: 'aim-ways-to' },
      way('side', 'Beside the net', 'Best for tight or off the net.', 'Stand in line with the net, 10 to 20 feet back from the sideline, about chest high.'),
      way('end', 'Behind the end line', 'Best for inside or outside, and for watching the arc.', 'Stand on the setter’s side, in the middle, 10 to 20 feet behind the line. Higher up is better, such as from the bleachers. Tight or off is a rougher call from here, most of all for quick sets to the middle, so make the target deeper.')),
    h('ul', { class: 'aim-how' }, h('li', {}, h('strong', {}, 'Use a tripod. '), 'The camera must not move or zoom during the clip.'), h('li', {}, h('strong', {}, 'Turn the phone sideways. '), 'The whole net and the top of the arc have to be in the picture. If they are not, use the wide lens.'),
      h('li', {}, h('strong', {}, 'One ball at a time, at normal speed. '), 'Let sets drop when you can. A set a hitter takes out of the air is carried on along its curve, so its call is rougher, most of all for quick sets.'), h('li', {}, h('strong', {}, 'Two phones are better than one. '), 'Film from both spots at the same time and add the second film to the clip. Each camera covers what the other cannot tell.')));
  }

  /* ---------- the count ---------- */
  function count(rows) {
    const n = A.tally(rows);
    const of = (k) => rows.filter((r) => r.r && r.r[k]);
    const time = of('time');
    const good = time.filter((r) => r.r.time === 'ok').length;
    const cell = (label, value, sub, cls = '') => h('div', { class: 'kpi ' + cls }, h('span', { class: 'kpi-label' }, label), h('strong', {}, value), h('span', { class: 'kpi-sub' }, sub));
    const share = h('div', { class: 'aim-share', role: 'img', 'aria-label': `${n.make} makes, ${n.close} close, ${n.miss} misses` }, A.CALLS.map((k) => (n[k] ? h('i', { class: k, style: { flex: `${n[k]} 0 0` } }) : null)));
    return h('section', { class: 'aim-count' },
      h('div', { class: 'aim-total' }, h('div', { class: 'aim-big' }, h('strong', {}, String(n.make)), h('span', {}, `/ ${n.n}`)), h('div', { class: 'aim-pct' }, h('strong', {}, S.pct(n.pct)), h('span', {}, 'in the target'))),
      h('div', { class: 'aim-rest' }, share, h('div', { class: 'aim-key' }, A.CALLS.map((k) => h('span', {}, VB.aimroom.mark(k, 14), `${{ make: 'Makes', close: 'Close', miss: 'Misses' }[k]} `, h('b', {}, String(n[k]))))),
        h('div', { class: 'kpis n5' }, cell('Best streak', String(n.best), 'makes in a row'), cell('Streak now', String(n.streak), 'at the end'), cell('On time', time.length ? S.pct(good / time.length) : '–', time.length ? `${good} of ${time.length}` : 'no goal set'),
          cell('Time in the air', VB.aimroom.secs(mid(rows.map((r) => r.r && r.r.sec))), `about ${Math.round(mid(rows.map((r) => VB.aimroom.mph(r))) || 0)} mph`), cell('Top of the arc', (() => { const p = mid(rows.map((r) => r.r && r.r.peak)); return p == null ? '–' : A.feet(p); })(), 'usual set'))));
  }

  /* ---------- where they went ---------- */
  function body(rows, go) {
    const R = VB.aimroom;
    const box = h('div');
    const kinds = [...S.groupBy(rows, (r) => r.type)].sort((a, b) => b[1].length - a[1].length);
    const nums = [...S.groupBy(rows, (r) => r.num)];
    const line = (label, rs) => { const n = A.tally(rs); return h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, `${n.make} / ${n.n}`), h('td', {}, S.pct(n.pct)), h('td', {}, String(n.close)), h('td', {}, String(n.miss)), h('td', {}, String(n.best)), h('td', { class: 'aim-lean' }, lean(rs, true) || '–')); };
    const table = (first, lines) => h('div', { class: 'tablewrap' }, h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, [first, 'Makes', 'In the target', 'Close', 'Misses', 'Best streak', 'Usual miss'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, lines)));
    if (nums.length > 1) box.append(h('h2', {}, 'By setter'), table('Setter', nums.sort((a, b) => b[1].length - a[1].length).map(([n, rs]) => line(R.nameOf(n) || 'No name', rs))));
    if (kinds.length > 1) box.append(h('h2', {}, 'By kind of set'), table('Set', kinds.map(([k, rs]) => line(VB.setName(k), rs))));
    const hit = [...S.groupBy(rows.filter((r) => r.hit), (r) => r.hit)].sort((a, b) => b[1].length - a[1].length);
    if (hit.length) box.append(h('h2', {}, 'By hitter'), table('Hitter', [...hit, ...(rows.some((r) => !r.hit) ? [['', rows.filter((r) => !r.hit)]] : [])].map(([n, rs]) => line(n ? [R.nameOf(n), rs.some((r) => R.ownTarget(r.type, n)) ? h('small', { class: 'aim-tag' }, 'own target') : null] : 'No hitter named', rs))));
    const few = []; // one or two sets make no picture. They are drawn when only that kind is picked
    // One picture, one target: a hitter with a target of their own gets a picture of their own.
    const own = (r) => (r.hit && R.ownTarget(r.type, r.hit) ? r.hit : 'all');
    const views = kinds.flatMap(([type, rs]) => [...S.groupBy(rs, own)].sort((a, b) => b[1].length - a[1].length).map(([who, l]) => [type, l, who === 'all' ? '' : who]));
    for (const [type, rs, who] of views) {
      const name = who ? `${VB.setName(type)} to ${R.nameOf(who)}` : VB.setName(type);
      const at = rs.filter((r) => r.r);
      if (!at.length) continue;
      if (at.length < 3 && views.length > 1) { few.push(name); continue; }
      const w = ways(rs);
      box.append(h('section', { class: 'aim-spot' }, h('h2', {}, name),
        h('div', { class: 'maps' }, h('div', {}, h('h3', {}, 'Where they came down'), chart(at, go), h('p', { class: 'muted small' }, 'From above, as the setter’s team faces the net. Click one to watch it.')),
          h('div', {}, h('h3', {}, 'The arcs'), arcs(at, go), lean(rs) ? h('p', { class: 'aim-say' }, lean(rs)) : null,
            w.length ? h('div', { class: 'aim-ways' }, h('h3', {}, 'How they miss'), w.map(([id, k]) => h('div', { class: 'aim-way' }, h('span', {}, A.WAYS[id][0].toUpperCase() + A.WAYS[id].slice(1)), h('i', {}, h('u', { style: { width: (k / w[0][1]) * 100 + '%' } })), h('b', {}, String(k)))), h('p', { class: 'muted small' }, 'Close ones and misses. One ball can miss in two ways.')) : null))));
    }
    if (few.length) box.append(h('p', { class: 'muted small aim-few' }, `Too few to draw yet: ${few.join(', ')}. Pick one at the top to see it anyway.`));
    return box;
  }
  function ways(rows) {
    const n = new Map();
    for (const r of rows) if (r.call !== 'make') for (const w of r.why) n.set(w.id, (n.get(w.id) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]);
  }
  /* Off the same way each time, or scattered. short: for a table. */
  function lean(rows, short) {
    const at = rows.filter((r) => r.r && !r.r.low);
    const g = A.group(at.map((r) => r.r));
    if (!g) return short ? null : `${A.FEW} sets with a path are needed to say how they miss.`;
    const T = at[0].T;
    const lane = VB.aimroom.typeOf(at[0].type).lane;
    const says = [];
    const word = (k, v) => { const o = A.why({ dx: 0, dd: 0, [k]: v < 0 ? -99 : 99 }, T, lane, mid(at.map((r) => r.set.p[0][1])))[0]; return o ? A.WAYS[o.id] : ''; };
    if (g.d.steady) says.push(`${A.inches(g.d.mid)} ${word('dd', g.d.mid)}`);
    if (g.x.steady) says.push(`${A.inches(g.x.mid)} ${word('dx', g.x.mid)}`);
    if (short) return says.length ? says.join(', ') : 'No pattern';
    const wide = `Half of them land within ${A.inches(g.x.spread * 0.67)} of their usual spot along the net, and within ${A.inches(g.d.spread * 0.67)} of it going off the net.`;
    return says.length ? `On average ${says.join(' and ')}. That is the same miss again and again, so aim a little the other way. ${wide}` : `No one-sided miss: they fall on all sides of the middle. ${wide}`;
  }

  function dot(r, x, y, go) {
    const g = s('g', { class: `aim-dot aim-mark ${r.call}`, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` }, s('circle', { r: 12, class: 'hit' }), VB.aimroom.shape(r.call, 6.5));
    ui.tip(g, () => [h('strong', {}, NAMES()[r.call]), h('div', {}, VB.aimroom.say(r)), h('div', {}, VB.aimroom.facts(r).join(', ')), h('div', { class: 'tip-dim' }, 'Click to watch')]);
    return ui.clickable(g, `${NAMES()[r.call]}, ${VB.aimroom.say(r)}. Watch.`, () => go(r));
  }
  // From above, net at the top, as much of it as the balls need.
  function chart(rows, go) {
    const T = rows[0].T;
    const [xs, ds] = [rows.map((r) => r.r.x), rows.map((r) => r.r.d)];
    const span = Math.max(3.2, 2 * Math.max(...xs.map((x) => Math.abs(x - T.x)), T.w / 2 + T.near) + 0.7);
    const deep = Math.max(2.4, Math.max(...ds) + 0.35, T.d + T.l / 2 + T.near + 0.3);
    const high = Math.min(-0.25, Math.min(...ds) - 0.3);
    const [W, K] = [520, 520 / span];
    const x = (v) => (v - T.x) * K + W / 2;
    const y = (d) => (d - high) * K;
    const H = y(deep);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, class: 'aim-chart', role: 'group', 'aria-label': 'Where each set came down' });
    svg.append(s('rect', { x: 0, y: y(0), width: W, height: H - y(0), class: 'aim-floor' }));
    for (const v of [0, 9]) if (x(v) > 0 && x(v) < W) svg.append(s('line', { x1: x(v), x2: x(v), y1: y(0), y2: H, class: 'aim-line' }), s('text', { x: x(v) + (v ? 6 : -6), y: H - 8, class: 'aim-tick ' + (v ? 'start' : 'end') }, 'Antenna'));
    const top = Math.max(0, T.d - T.l / 2 - T.near);
    svg.append(s('rect', { x: x(T.x - T.w / 2 - T.near), y: y(top), width: (T.w + 2 * T.near) * K, height: y(T.d + T.l / 2 + T.near) - y(top), rx: T.near * K * 0.6, class: 'aim-near' }), s('rect', { x: x(T.x - T.w / 2), y: y(T.d - T.l / 2), width: T.w * K, height: T.l * K, rx: 4, class: 'aim-box' }),
      s('line', { x1: 0, x2: W, y1: y(0), y2: y(0), class: 'aim-net' }), s('text', { x: 8, y: y(0) + 15, class: 'aim-tick start' }, 'Net'));
    const order = { miss: 0, close: 1, make: 2 };
    [...rows].sort((a, b) => order[a.call] - order[b.call]).forEach((r) => svg.append(dot(r, x(r.r.x), y(r.r.d), go)));
    return svg;
  }
  // From the side: along the net and up, from the hands to where each came down.
  function arcs(rows, go) {
    const T = rows[0].T;
    const from = mid(rows.map((r) => r.set.p[0][1]));
    const [lo, hi] = [Math.min(T.x - T.w / 2 - 0.6, from - 0.8, ...rows.map((r) => r.r.x - 0.3)), Math.max(T.x + T.w / 2 + 0.6, from + 0.8, ...rows.map((r) => r.r.x + 0.3))];
    const top = Math.max(4, ...rows.map((r) => r.r.peak)) + 0.35;
    const [W, K] = [520, Math.min(520 / (hi - lo), 90)];
    const x = (v) => (v - (lo + hi) / 2) * K + W / 2;
    const base = 1.6;
    const y = (z) => (top - z) * K;
    const H = y(base);
    const svg = s('svg', { viewBox: `0 0 ${W} ${H.toFixed(0)}`, class: 'aim-chart aim-arcs', role: 'group', 'aria-label': 'The arc of each set from the side' });
    svg.append(s('rect', { x: 0, y: 0, width: W, height: H, class: 'aim-floor' }));
    for (let f = 8; f * A.FT < top - 0.3; f += 2) svg.append(s('line', { x1: 0, x2: W, y1: y(f * A.FT), y2: y(f * A.FT), class: 'aim-grid' }), s('text', { x: 6, y: y(f * A.FT) - 4, class: 'aim-tick start' }, `${f} ft`));
    if (T.peak) svg.append(s('rect', { x: 0, y: y(T.peak[1]), width: W, height: y(T.peak[0]) - y(T.peak[1]), class: 'aim-band' }));
    for (const r of rows) {
      const pts = [...r.set.p.filter((q) => q[0] < r.t), ...(r.r.low ? [] : [[r.t, r.r.x, r.r.d, T.h]])].filter((q) => q[3] >= base);
      if (pts.length < 2) continue;
      const g = s('g', { class: 'aim-line-of ' + r.call }, s('path', { d: 'M' + pts.map((q) => `${x(q[1]).toFixed(1)} ${y(q[3]).toFixed(1)}`).join('L'), class: 'hit' }), s('path', { d: 'M' + pts.map((q) => `${x(q[1]).toFixed(1)} ${y(q[3]).toFixed(1)}`).join('L') }));
      ui.tip(g, () => [h('strong', {}, NAMES()[r.call]), h('div', {}, VB.aimroom.facts(r).join(', ')), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      g.addEventListener('click', () => go(r));
      svg.append(g);
    }
    svg.append(s('line', { x1: x(T.x - T.w / 2), x2: x(T.x + T.w / 2), y1: y(T.h), y2: y(T.h), class: 'aim-rim' }));
    svg.append(s('text', { x: x(from), y: H - 8, class: 'aim-tick' }, 'Setter'));
    return svg;
  }

  /* ---------- challenges ---------- */
  function challenges(clips, go) {
    const R = VB.aimroom;
    const all = VB.aimpages.gamesOf(clips).filter((x) => pick.num === 'all' || (x.o.match ? x.o.match.sides.some((o) => o.num === pick.num) : x.o.num === pick.num));
    if (!all.length) return '';
    const kinds = [...S.groupBy(all, (x) => `${x.g.kind}/${x.g.n}`)];
    const most = (g) => g.kind === 'shrink' || g.kind === 'clock'; // the one with the most makes wins
    const watch = (x) => h('td', {}, h('button', { type: 'button', class: 'btn small', onclick: () => go(x.row) }, 'Watch'));
    const table = (heads, lines) => h('div', { class: 'tablewrap' }, h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, lines)));
    const where = (x) => h('td', {}, `${day(x.clip)}, ${x.clip.name}`);
    function matches(l) {
      const g = l[0].g;
      const one = l.filter((x) => R.results([...new Set(x.o.match.sides)]).includes(x.o));
      return table(['Match', 'Clip', 'Score', 'Won by', ''], one.map((x) => { const m = x.o.match; return h('tr', { class: m.win ? '' : 'muted' }, h('th', { scope: 'row' }, m.sides.map((o) => R.nameOf(o.num)).join(' against ')), where(x), h('td', {}, m.win ? m.sides.map((o) => o.make).join(' – ') + (m.sides[0].n > g.n ? `, after ${m.sides[0].n} balls` : '') : m.sides.map((o) => `${o.make} of ${o.n}`).join(' – ')), h('td', {}, m.win ? R.nameOf(m.win) : 'Not finished'), watch(x)); }));
    }
    return h('section', { class: 'aim-challenges' }, h('h2', {}, 'Challenges'), kinds.map(([, l]) => {
      const { g } = l[0];
      if (g.kind === 'duel') return h('div', {}, h('h3', {}, R.gameName(g)), matches(l));
      const over = l.filter((x) => x.o.done);
      const best = over.reduce((a, b) => (!a || A.better(g, b.o, a.o) ? b : a), null);
      return h('div', {}, h('h3', {}, R.gameName(g)), table(['Setter', 'Clip', 'Round', most(g) ? 'Makes' : 'Sets it took', most(g) ? 'Sets' : 'In the target', g.kind === 'clock' ? null : 'Time', ''].filter((x) => x != null),
        [...over.sort((a, b) => (A.better(g, a.o, b.o) ? -1 : 1)), ...l.filter((x) => !x.o.done)].map((x) => h('tr', { class: x.o.done ? '' : 'muted' }, h('th', { scope: 'row' }, R.nameOf(x.o.num) || 'No name', x === best && over.length > 1 ? h('small', { class: 'aim-tag' }, 'best') : null), where(x), h('td', {}, String(x.o.no)),
          x.o.done ? [h('td', {}, String(most(g) ? x.o.make : x.o.n)), h('td', {}, most(g) ? String(x.o.n) : S.pct(x.o.make / x.o.n))] : h('td', { colspan: 2 }, `Not finished: ${R.standing(g, x.o)}`), g.kind === 'clock' ? null : h('td', {}, R.long(x.o.t1 - x.o.t0)), watch(x)))));
    }), clips.some((c) => c.game.kind === 'shrink') ? h('p', { class: 'muted small' }, 'A shrinking target only counts for the challenge. Everywhere else on this page those sets are scored at the full target.') : null);
  }

  /* ---------- from clip to clip ---------- */
  function progress(rows, clips) {
    const by = clips.map((c) => [c, rows.filter((r) => r.clip.id === c.id)]).filter(([, rs]) => rs.length).sort((a, b) => a[0].at - b[0].at);
    if (by.length < 2) return '';
    const line = by.slice(-14).map(([c, rs]) => { const n = A.tally(rs); const el = h('div', { class: 'aim-day' }, h('span', { class: 'aim-day-n' }, S.pct(n.pct)), h('i', {}, h('u', { style: { height: Math.max(2, n.pct * 100) + '%' } })), h('span', {}, day(c)), h('small', {}, `${n.make} / ${n.n}`)); ui.tip(el, () => [h('strong', {}, c.name), h('div', {}, `${n.make} of ${n.n} in the target, best streak ${n.best}`)]); return el; });
    return h('section', { class: 'aim-progress' }, h('h2', {}, 'Clip by clip'), h('div', { class: 'aim-days' }, line), h('p', { class: 'muted small' }, 'Every clip is scored at the targets as they are now, so a change in the target does not look like a change in the setter. Calls you made yourself stay.'));
  }

  function shelf(clips, again) {
    const R = VB.aimroom;
    return h('section', {}, h('h2', {}, 'Clips'), h('div', { class: 'aim-clips' }, clips.map((c) => {
      const n = A.tally(R.rowsOf(c));
      const check = R.rowsOf(c).filter((r) => r.check).length;
      const open = () => R.open(c, { closed: again });
      return h('article', { class: 'aim-clip' }, h('div', { class: 'aim-clip-n' }, c.read ? [h('strong', {}, `${n.make} / ${n.n}`), h('span', {}, S.pct(n.pct))] : h('span', {}, 'Not read yet')),
        h('div', { class: 'aim-clip-who' }, h('strong', {}, c.name), h('span', { class: 'muted small' }, [day(c), R.crew(c).map(R.nameOf).join(', '), c.type === R.MIX ? 'Mixed sets' : VB.setName(c.type), c.second ? '2 cameras' : '', c.live ? 'Counted live' : '', c.game ? R.gameName(c.game) : '', check ? `${check} to check` : '', R.isSample(c.id) ? 'Computer-made sample, not real film' : ''].filter(Boolean).join(' · '))),
        h('button', { type: 'button', class: 'btn' + (c.read ? '' : ' primary'), onclick: open }, c.read ? 'Watch the count' : 'Set it up'),
        h('button', { type: 'button', class: 'btn icon-only', 'aria-label': `More for ${c.name}`, 'aria-haspopup': 'menu', onclick: (e) => ui.menu(e.currentTarget, [
          { label: 'Rename', run: () => { const input = h('input', { value: c.name, maxlength: 60, 'aria-label': 'Name of the clip' }); ui.modal('Rename the clip', h('div', { class: 'form' }, input), [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: async () => { c.name = input.value.trim() || c.name; await R.keep(c); again(); } }]); } },
          c.video.kept ? { label: 'Save the film', run: () => { const b = VB.store.kv[R.FILM + c.video.id]; if (b) ui.download(`${c.name.replace(/[^\w .-]+/g, '')}.mp4`, b); else ui.toast('The film of this count is gone from this browser.'); } } : null,
          { label: 'Delete', run: () => ui.confirm(`Delete ${c.name}?`, c.video.kept ? 'Its sets leave the count, and the film kept in this browser goes too.' : 'Its sets leave the count. The film itself stays where it is on this computer.', 'Delete', async () => { await R.drop(c); again(); }) }]) }, ui.icon('more')));
    })));
  }
})();
