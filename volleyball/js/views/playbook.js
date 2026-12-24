/* Playbook: draw up a play on the court, set the tempo of each run, and watch it in 3D with each hitter getting the ball. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, court } = VB;
  const P = VB.plays;
  const M = VB.matchup;
  const S = VB.stats;
  const KEEP = 'plays';
  const STAND_IN = { name: 'Other side', six: ['1', '2', '3', '4', '5', '6'], setter: '1', posOf: (n) => P.jobAt(+n, 1) };
  const real = (n) => /^\d{1,2}$/.test(n);

  const all = () => store.kv[KEEP] || [];
  const save = (play) => { const list = all(); const i = list.findIndex((p) => p.id === play.id); return store.setKV(KEEP, i < 0 ? [...list, play] : list.map((p, k) => (k === i ? play : p))); };
  const drop = (id) => store.setKV(KEEP, all().filter((p) => p.id !== id));
  const feet = (m) => { const i = Math.round(m / 0.0254); return `${Math.floor(i / 12)} ft ${i % 12} in`; };
  const teams = () => { const film = store.matchesOf(VB.app.ws().id); return [...new Set(film.flatMap((m) => [m.teamA, m.teamB]))].map((id) => store.data.teams.get(id)).filter(Boolean); };
  // Their own team first: the one chosen on the Matchup page, or the one the workspace is named after.
  function home(list) {
    const ws = VB.app.ws();
    const said = ((store.kv.matchup || {})[ws.id] || {}).us;
    return list.find((t) => t.id === said) || list.find((t) => ws.name.includes(t.name)) || list.find((t) => t === VB.app.team()) || list[0];
  }

  /* Who a team has, how it lines up, and how it really sets, from all its film. */
  function facts(team) {
    const packs = store.matchesOf(VB.app.ws().id).filter((m) => m.teamA === team.id || m.teamB === team.id).map((m) => [m, store.ralliesOf(m.id), m.teamA === team.id ? 'A' : 'B']).filter((x) => x[1]);
    const inFile = (n) => packs.map(([, p, t]) => (p.teams[t].players || {})[n]).find(Boolean) || {};
    const posOf = (n) => (team.roster.find((p) => p.num === n) || {}).pos || inFile(n).pos || null;
    const nums = [...new Set([...team.roster.map((p) => p.num), ...packs.flatMap(([, p, t]) => Object.keys(p.teams[t].players || {}))])].filter(real).sort((a, b) => a - b);
    const typed = ((store.kv.matchup || {}).lines || {})[team.id];
    const film = M.usual(VB.points.list(VB.app.touchesOf(team.id), team.id));
    let line = typed ? M.fill({ [typed.rot]: typed.six }) : film && film.by;
    if (!line) {
      // no line-up in the film: one of each job from the roster, in the usual order
      const left = [...nums];
      const six = [1, 2, 3, 4, 5, 6].map((z) => { const i = left.findIndex((n) => posOf(n) === P.jobAt(z, 1)); return i < 0 ? null : left.splice(i, 1)[0]; });
      if (six.every(Boolean)) line = M.fill({ 1: six });
    }
    const rows = VB.app.rowsOf(team.id);
    const times = new Map();
    for (const [m, pack] of packs) for (const [id, t] of VB.touches.setTimes(pack, store.attacksOf(m.id))) times.set(id, t);
    const known = P.learn(rows.map((r) => ({ type: r.type, sec: times.get(r.id), at: VB.geo.contactOf(r.a) })));
    const liked = (num, back) => { const [top] = S.mix(rows.filter((r) => r.num === num && r.lane && (r.lane === 'back') === back && r.type !== 'Other' && r.type !== 'Dump'), (r) => r.type || null); return top && top.n >= 3 ? top.id : null; };
    const libero = nums.find((n) => inFile(n).libero) || nums.find((n) => posOf(n) === 'DS') || null;
    const name = (n) => { const p = team.roster.find((q) => q.num === n); return `#${n}${p && p.name ? ' ' + p.name : ''}`; };
    return { team, posOf, nums, line, known, liked, libero, name };
  }
  const about = (F) => ({ posOf: F.posOf, libero: F.libero, types: store.settings().setTypes, known: F.known, liked: F.liked });

  /* The play seen from above. on: { drag(part, num, at), done() } makes the marks movable. */
  function drawing(play, { px, on, still }) {
    const ct = court.make({ px, view: { x0: -2.6, x1: 11.6, y0: -9.2, y1: 9.2 }, label: `${play.name} from above` });
    const layer = s('g', { class: 'pb' });
    ct.svg.append(layer);
    const types = store.settings().setTypes;
    const hue = (r) => VB.laneColor((types.find((t) => t.id === r.type) || {}).lane);
    const k = still ? 0.62 : 1;
    let held = null;
    const put = (p, cls, num, part, label, ...kids) => {
      const [x, y] = ct.at(p);
      const g = s('g', { class: 'pb-mark ' + cls, transform: `translate(${x} ${y})` }, on ? s('circle', { r: 19, class: 'pb-grab' }) : null, kids);
      if (on) {
        g.setAttribute('tabindex', '0'); g.setAttribute('role', 'button'); g.setAttribute('aria-label', `${label}. Arrow keys move it.`); g.dataset.part = part; g.dataset.num = num || '';
        g.addEventListener('pointerdown', (e) => { e.preventDefault(); held = [part, num]; g.focus({ preventScroll: true }); });
        g.addEventListener('keydown', (e) => {
          const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          if (!d) return;
          e.preventDefault();
          const f = e.shiftKey ? 0.5 : 0.1;
          on.drag(part, num, [p[0] + d[0] * f, p[1] + d[1] * f]); on.done();
          const again = layer.querySelector(`[data-part="${part}"][data-num="${num || ''}"]`);
          if (again) again.focus();
        });
      }
      return g;
    };
    const line = (a, b, cls, color) => { const [A, B] = [ct.at(a), ct.at(b)]; return s('line', { x1: A[0], y1: A[1], x2: B[0], y2: B[1], class: cls, style: color ? { stroke: color } : null }); };
    const shirt = (num, cls) => [s('circle', { r: 13 * k, class: cls }), s('text', { y: 4.6 * k, 'font-size': 13.5 * k, class: 'pb-num' }, num)];
    function draw(p) {
      const kids = [];
      const main = p.runs.find((r) => r.num === p.to);
      const order = [...p.runs.filter((r) => r !== main), ...(main ? [main] : [])];
      kids.push(line(p.pass, p.set, 'pb-pass'));
      for (const r of order) kids.push(line(p.set, r.at, 'pb-set' + (r === main ? ' on' : ''), hue(r)));
      if (main) kids.push(line(main.at, main.shot, 'pb-shot'));
      for (const r of order) kids.push(line(r.from, r.at, 'pb-run' + (r === main ? ' on' : ''), hue(r)));
      // names of the sets just over the net, on a second line where two are close
      let [last, row] = [-9, 0];
      for (const r of [...p.runs].sort((a, b) => a.at[0] - b.at[0])) {
        row = r.at[0] - last < 2.4 ? 1 - row : 0;
        last = r.at[0];
        const [x, y] = ct.at([r.at[0], 0]);
        if (!still) kids.push(s('text', { x, y: y - 9 - row * 16, class: 'pb-name' + (r === main ? ' on' : '') }, `${P.setName(r.type)}, ${r.sec.toFixed(2)} s`));
      }
      if (main) kids.push(put(main.shot, 'shot', main.num, 'shot', `Where #${main.num} hits it`, s('circle', { r: 9 * k, class: 'pb-target' }), s('circle', { r: 2.5 * k, class: 'pb-dot' })));
      for (const r of order) {
        kids.push(put(r.at, 'at', r.num, 'at', `Where #${r.num} meets the ball`, s('circle', { r: 7 * k, class: 'pb-contact', style: { fill: hue(r) } })));
        kids.push(put(r.from, 'from', r.num, 'from', `Where #${r.num} starts the run`, shirt(r.num, 'pb-shirt' + (r === main ? ' on' : ''))));
      }
      if (!p.runs.some((r) => r.num === p.passer)) kids.push(put(p.pass, 'pass', p.passer, 'pass', `Where #${p.passer} passes`, shirt(p.passer, 'pb-shirt')));
      else kids.push(put(p.pass, 'pass', p.passer, 'pass', `Where #${p.passer} passes`, s('rect', { x: -6 * k, y: -6 * k, width: 12 * k, height: 12 * k, class: 'pb-passspot' })));
      kids.push(put(p.set, 'set', p.setter, 'set', `Where #${p.setter} sets`, shirt(p.setter, 'pb-shirt setter')));
      layer.replaceChildren(...kids);
    }
    draw(play);
    if (!on) return { svg: ct.svg, draw };
    const move = (e) => { if (held) on.drag(...held, ct.toCourt(e)); };
    const up = () => { if (held) { held = null; on.done(); } };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    return { svg: ct.svg, draw, off: () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); } };
  }

  /* Six numbers for a team whose line-up is not known yet, or to change the ones in a play. */
  function askSix(title, six, rot, use) {
    const box = (z) => h('input', { inputmode: 'numeric', maxlength: 2, value: (six || [])[z - 1] || '', 'aria-label': `Position ${z}`, 'data-z': z });
    const form = h('div', { class: 'lineup-form' }, h('p', { class: 'muted' }, `Shirt numbers in rotation ${rot}, with the setter in position ${rot}. The libero comes in for the back-row middle.`), h('div', { class: 'netline' }, 'net'),
      h('div', { class: 'sixgrid' }, [4, 3, 2, 5, 6, 1].map((z) => h('label', {}, h('span', {}, String(z)), box(z)))), h('p', { class: 'form-error', role: 'alert' }));
    ui.modal(title, form, [{ label: 'Cancel', run() {} }, { label: 'Use these', kind: 'primary', run: () => {
      const got = [1, 2, 3, 4, 5, 6].map((z) => form.querySelector(`[data-z="${z}"]`).value.trim());
      if (!got.every(real) || new Set(got).size < 6) { form.querySelector('.form-error').textContent = 'It takes six different numbers.'; return false; }
      use(got);
      return true;
    } }]);
  }

  function watch(play, F) {
    const rival = play.vs && play.vs !== F.team.id && store.data.teams.get(play.vs);
    const X = rival && facts(rival);
    const other = X && X.line ? { name: rival.name, colors: rival.colors, six: X.line[1], setter: X.line[1][0], posOf: X.posOf } : STAND_IN;
    VB.replay.openDrawn(play, { name: F.team.name, colors: F.team.colors, posOf: F.posOf, libero: F.libero }, other, (num, { fix, ink }) => {
      const now = all().find((p) => p.id === play.id) || play;
      const mine = { ...(fix && fix.length ? { fix } : {}), ...(ink && ink.length ? { ink } : {}) };
      const marks = { ...(now.marks || {}), [num]: mine };
      if (!Object.keys(mine).length) delete marks[num];
      play.marks = marks;
      save({ ...now, marks });
    });
  }

  VB.views.playbook = function playbook(root, [id]) {
    const list = teams();
    if (!list.length) return root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Playbook')), h('div', { class: 'blank-state' }, h('h2', {}, 'Add a match first'), h('p', {}, 'Plays are drawn up with a team’s own players, and a team comes with its first match.'), h('a', { class: 'btn primary', href: '#/film' }, 'Go to matches')));
    const found = id && all().find((p) => p.id === id && P.valid(p) && store.data.teams.has(p.teamId));
    return found ? editor(root, JSON.parse(JSON.stringify(found))) : shelf(root, list);
  };

  let chosen = null; // the team whose plays are listed
  function shelf(root, list) {
    const team = list.find((t) => t.id === chosen) || home(list);
    const F = facts(team);
    VB.app.wear(root, team);
    const mine = all().filter((p) => P.valid(p) && p.teamId === team.id);
    const add = (six) => {
      const n = [1, 2, 3, 4, 5, 6, 7, 8, 9].concat(mine.length + 10).find((k) => !mine.some((p) => p.name === `Play ${k}`));
      const rot = 1;
      const play = P.start({ id: store.uid(), name: `Play ${n}`, teamId: team.id, wsId: VB.app.ws().id, six, rot, ...about(F) });
      save(play);
      VB.app.go('#/playbook/' + play.id);
    };
    const make = () => (F.line ? add(F.line[1]) : askSix(`Line-up of ${team.name}`, null, 1, add));
    root.append(h('div', { class: 'page-head' }, VB.teams.watermark(team), VB.teams.tile(team), h('h1', {}, 'Playbook'), h('div', { class: 'row' }, ui.select(list.map((t) => ({ value: t.id, label: t.name })), team.id, (v) => { chosen = v; VB.app.render(); }, { 'aria-label': 'Team' }), h('button', { type: 'button', class: 'btn', onclick: make }, ui.icon('plus', 15), 'New play'))),
      h('p', { class: 'lede' }, 'Draw up a play with your own players, set how fast each set is, and watch it in 3D from any angle.'));
    if (!mine.length) return root.append(h('div', { class: 'blank-state' }, h('h2', {}, `No plays for ${team.name} yet`), h('p', {}, Object.keys(F.known).length ? 'A new play starts with the sets each hitter gets most in your film, at the speed your setters really run them.' : 'A new play starts with a run for every hitter. Move them, then watch it.'), h('button', { type: 'button', class: 'btn primary', onclick: make }, 'New play')));
    root.append(h('div', { class: 'pb-cards' }, mine.map((p) => h('a', { class: 'pb-card', href: '#/playbook/' + p.id }, drawing(p, { px: 250, still: true }).svg, h('b', {}, p.name), h('span', { class: 'muted small' }, `Rotation ${p.rot}: ${p.runs.map((r) => `#${r.num} ${r.type}`).join(', ') || 'no runs'}`)))));
  }

  function editor(root, play) {
    const team = store.data.teams.get(play.teamId);
    const F = facts(team);
    const types = store.settings().setTypes;
    VB.app.wear(root, team);
    const run = (num) => play.runs.find((r) => r.num === num);
    const back = (num) => P.isBack(play.six, num);
    const keep = (redo = true) => { save(play); pic.draw(play); if (redo) side(); };
    const reseat = (six, rot) => { play = P.reseat(play, { six, rot, ...about(F) }); keep(); };

    const pic = drawing(play, { px: Math.min(540, innerWidth - 32), on: {
      drag(part, num, at) {
        const box = { pass: [[0.4, 8.6], [-8.8, -3.6]], set: [[1.5, 8.6], [-4, -0.8]] }[part];
        if (box) play[part] = at.map((v, i) => Math.round(Math.max(box[i][0], Math.min(box[i][1], v)) * 100) / 100);
        else { const i = play.runs.findIndex((r) => r.num === num); if (part === 'from' && play.to !== num) { play.to = num; side(); } play.runs[i] = P.fix({ ...play.runs[i], [part]: at }, back(num)); }
        pic.draw(play);
      },
      done: () => { save(play); warn(); },
    } });
    const bump = h('p', { class: 'pb-bump', role: 'status', hidden: true });
    const warn = () => { const c = P.clash(play); bump.hidden = !c; bump.textContent = c ? `#${c[0]} and #${c[1]} would run into each other. Move one of the runs, or change its timing.` : ''; };

    const name = h('input', { value: play.name, maxlength: 40, 'aria-label': 'Name of the play', class: 'pb-title', onchange: () => { play.name = name.value.trim() || play.name; name.value = play.name; save(play); } });
    root.append(h('div', { class: 'page-head' }, VB.teams.watermark(team), VB.teams.tile(team), h('h1', {}, 'Playbook'), h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/playbook' }, ui.icon('left', 15), 'All plays'), h('button', { type: 'button', class: 'btn primary', onclick: () => watch(play, F) }, ui.icon('play', 14), 'Watch in 3D'))));
    const panel = h('div', { class: 'pb-side' });
    root.append(h('div', { class: 'pb-edit' }, h('div', { class: 'pb-court' }, pic.svg, bump, h('p', { class: 'muted small' }, 'Drag a shirt to where the run starts, a colored dot to where they meet the ball, and the orange ring to where the swing goes. The setter and the pass move too.')), panel));

    function side() {
      warn();
      const main = run(play.to);
      const sets = P.callable(types);
      const row = (num) => {
        const r = run(num);
        const isB = back(num);
        const say = h('span', { class: 'pb-sec' });
        const tell = (v) => { const top = P.peak(v); say.replaceChildren(h('b', {}, `${v.toFixed(2)} s`), ` ${top ? `peaks at ${feet(top)}` : 'still rising'}`); };
        const slide = r && h('input', { type: 'range', min: P.SEC[0], max: P.SEC[1], step: 0.05, value: r.sec, 'aria-label': `Set time to #${num}, in seconds`, oninput: () => { r.sec = Math.round(slide.value * 100) / 100; tell(r.sec); pic.draw(play); }, onchange: () => { save(play); warn(); } });
        if (r) tell(r.sec);
        const film = r && F.known[r.type] && F.known[r.type].sec;
        const pick = ui.select([{ value: '', label: 'No run' }, ...sets.filter((t) => (t.lane === 'back') === isB).map((t) => ({ value: t.id, label: t.id }))], r ? r.type : '', (v) => {
          const i = play.runs.findIndex((x) => x.num === num);
          if (i >= 0) play.runs.splice(i, 1);
          if (v) play.runs.push(P.run(num, v, types, F.known, isB));
          if (!run(play.to)) play.to = play.runs.length ? play.runs[0].num : null;
          keep();
        }, { 'aria-label': `Set for #${num}` });
        const lane = r && VB.laneColor((types.find((t) => t.id === r.type) || {}).lane);
        return h('div', { class: 'pb-row' + (r && r === main ? ' on' : ''), style: { '--lane': lane || 'transparent' } },
          h('div', { class: 'pb-who' }, VB.views.named(F.name(num)), VB.views.pos(F.posOf(num)), isB ? h('span', { class: 'muted small' }, 'back row') : null), pick,
          r ? h('button', { type: 'button', class: 'btn small' + (r === main ? ' primary' : ''), 'aria-pressed': String(r === main), onclick: () => { play.to = num; keep(); } }, r === main ? 'Gets the ball' : 'Give the ball') : h('span', { class: 'muted small' }, num === play.passer ? 'Passes and covers' : 'Covers'),
          r ? h('div', { class: 'pb-speed' }, slide, say, film ? h('span', { class: 'muted small' }, `Your film: ${film.toFixed(2)} s on ${F.known[r.type].n}`) : null) : null);
      };
      const hitters = play.six.filter((n) => n !== play.setter && !['DS', 'L'].includes(F.posOf(n)) && n !== F.libero);
      const passers = play.six.filter((n) => n !== play.setter);
      const pair = (label, el) => h('label', { class: 'pb-pair' }, h('span', {}, label), el);
      const group = (label, el) => h('div', { class: 'pb-pair' }, h('span', {}, label), el);
      ui.swap(panel, name,
        group('Rotation', ui.segmented([1, 6, 5, 4, 3, 2].map((n) => ({ value: n, label: String(n) })), play.rot, (rot) => reseat(!play.typed && F.line ? F.line[rot] : M.turnTo(play.base, play.rot, rot), rot), 'Rotation')),
        h('div', { class: 'pb-runs' }, hitters.sort((a, b) => back(a) - back(b) || ((run(a) || { at: [9] }).at[0] - (run(b) || { at: [9] }).at[0])).map(row)),
        main ? group(`#${main.num} hits it`, ui.segmented([{ value: 'H', label: 'Hard' }, { value: 'P', label: 'Roll' }, { value: 'T', label: 'Tip' }], main.style, (v) => { main.style = v; keep(); }, 'Kind of swing')) : null,
        pair('Passer', ui.select(passers.map((n) => ({ value: n, label: F.name(n) })), play.passer, (v) => { play.passer = v; keep(); })),
        group('Setter', h('div', { class: 'row' }, h('span', {}, VB.views.named(F.name(play.setter))), h('button', { type: 'button', class: 'btn small', onclick: () => askSix('Players in this play', play.base, play.rot, (six) => { play.typed = true; reseat(six, play.rot); }) }, 'Change the six'))),
        group('Their block', ui.segmented([0, 1, 2, 3].map((n) => ({ value: n, label: n ? String(n) : 'None' })), play.blockers, (v) => { play.blockers = v; keep(); }, 'Blockers')),
        pair('Other side', ui.select([{ value: '', label: 'A stand-in team' }, ...teams().filter((t) => t.id !== team.id).map((t) => ({ value: t.id, label: t.name }))], play.vs || '', (v) => { play.vs = v; keep(); })),
        h('p', { class: 'muted small' }, 'In 3D you can give the ball to each hitter in turn, and save it as a video. The other side is made up: it follows the ball and never falls for a fake, so this shows what the play looks like, not whether it works.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: () => { const copy = { ...JSON.parse(JSON.stringify(play)), id: store.uid(), name: `${play.name} copy`.slice(0, 40) }; save(copy); VB.app.go('#/playbook/' + copy.id); } }, 'Make a copy'),
          h('button', { type: 'button', class: 'btn small', onclick: () => ui.confirm(`Delete ${play.name}?`, 'It cannot be brought back.', 'Delete play', () => { drop(play.id); VB.app.go('#/playbook'); }) }, 'Delete')));
    }
    side();
    return () => pic.off();
  }

  // The planner for serve receive picks teams and line-ups the same way.
  // The other team they met most in the film.
  const met = (us, list) => { const n = (t) => store.matchesOf(VB.app.ws().id).filter((m) => [m.teamA, m.teamB].includes(us.id) && [m.teamA, m.teamB].includes(t.id)).length; return list.filter((t) => t !== us).sort((a, b) => n(b) - n(a))[0] || null; };
  VB.views.plan = { teams, home, met, facts, askSix, watch, STAND_IN };
})();
