/*
 * Serve receive planner: put six players where they stand to pass in each rotation, and run the other team's real serves at it. It says
 * how far each ball is from a passer and whether the six are legal. It does not guess how good the pass would be.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, court } = VB;
  const R = VB.receive;
  const T = VB.touches;
  const KEEP = 'receive';
  const IN_3D = 40;
  const BAND = {
    near: ['At a passer', 'Within a step'], move: ['A move away', 'One passer has to move'], seam: ['In a seam', 'Two passers are about as close'], open: ['Nobody close', `More than ${R.SEAM} m from any passer`],
  };
  const view = { rot: 1, server: '', kind: '' }; // stays while the app is open

  const mark = (band, r = 4.5) => (band === 'open' ? s('path', { d: `M${-r} ${-r}L${r} ${r}M${-r} ${r}L${r} ${-r}`, class: 'rcv-open' })
    : band === 'seam' ? s('path', { d: `M0 ${-r - 1}L${r + 1} 0L0 ${r + 1}L${-r - 1} 0Z`, class: 'rcv-seam' }) : s('circle', { r: band === 'near' ? r - 0.5 : r - 1, class: 'rcv-' + band }));

  VB.views.receive = function receive(root) {
    const P = VB.views.plan;
    const ws = VB.app.ws().id;
    const teams = P.teams();
    const title = h('h1', {}, 'Serve receive');
    if (!teams.length) return root.append(h('div', { class: 'page-head' }, title), h('div', { class: 'blank-state' }, h('h2', {}, 'No team yet'), h('p', {}, 'Add a match first. Serves need every touch, so a .dvw file or a match charted touch by touch.')));

    // The same two teams as on the Matchup page.
    const plan = store.kv.matchup || {};
    const pair = plan[ws] || {};
    const us = P.home(teams);
    const them = teams.find((t) => t.id === pair.them && t !== us) || P.met(us, teams);
    const pick = async (patch) => { await store.setKV('matchup', { ...(store.kv.matchup || {}), [ws]: { us: us.id, them: them && them.id, ...patch } }); view.server = ''; view.kind = ''; VB.app.render(); };
    const picker = (label, value, no, on) => ui.select(teams.filter((t) => t !== no).map((t) => ({ value: t.id, label: t.name })), value.id, on, { 'aria-label': label });
    VB.app.wear(root, us, them);
    root.append(h('div', { class: 'page-head' }, VB.teams.watermark(us), h('div', {}, VB.teams.tile(us), title, picker('Your team', us, null, (id) => pick({ us: id, them: them && id === them.id ? us.id : them && them.id }))),
      them ? h('div', {}, VB.teams.tile(them), h('span', {}, 'against serves by'), picker('Their team', them, us, (id) => pick({ them: id }))) : null));

    const F = P.facts(us);
    const mine = () => (store.kv[KEEP] || {})[us.id] || {};
    const serves = them ? T.serves(VB.app.touchesOf(them.id)).filter((r) => r.teamId === them.id) : [];
    const balls = R.balls(serves);
    const passes = T.passes(VB.app.touchesOf(us.id)).filter((r) => r.teamId === us.id && r.pass != null);
    const nameOf = (team, n) => { const p = team.roster.find((q) => q.num === n); return `#${n}${p && p.name ? ' ' + p.name : ''}`; };

    // Six by position, with the libero in for a back-row middle.
    const sixIn = (rot) => {
      const line = F.line && F.line[rot];
      if (!line) return null;
      const six = [...line];
      if (F.libero && !six.includes(F.libero)) { const i = [4, 5, 0].find((k) => F.posOf(six[k]) === 'MB'); if (i != null) six[i] = F.libero; }
      return six;
    };
    let six = null;
    let form = null;
    const who = (z) => (six ? '#' + six[z - 1] : `position ${z}`);
    const load = () => { six = sixIn(view.rot); const f = mine()[view.rot]; form = R.valid(f) ? JSON.parse(JSON.stringify(f)) : R.fresh(view.rot); };
    const keep = () => store.setKV(KEEP, { ...(store.kv[KEEP] || {}), [us.id]: { ...mine(), [view.rot]: form } });
    const reset = async () => { const { [view.rot]: gone, ...rest } = mine(); await store.setKV(KEEP, { ...(store.kv[KEEP] || {}), [us.id]: rest }); load(); paint(); };
    const shown = () => balls.filter((b) => (!view.server || b.r.num === view.server) && (!view.kind || T.serveKind(b.r.hit) === view.kind));

    /* ---------- the court ---------- */
    const ct = court.make({ px: 520, view: { x0: -1.1, x1: 10.1, y0: -10, y1: 0.7 }, label: 'Where your six stand to receive', half: false });
    const [shade, dots, lines, men] = ['shade', 'dots', 'lines', 'men'].map((c) => s('g', { class: 'rcv-' + c }));
    // Under the lines of the court, but over its floor.
    ct.svg.classList.add('rcv');
    ct.svg.querySelector('.ct-floor').after(shade);
    ct.svg.append(dots, lines, men);
    const clip = s('clipPath', { id: 'rcv-floor' }, ct.rect(0, -9, 9, 0));
    ct.svg.prepend(clip);
    shade.setAttribute('clip-path', 'url(#rcv-floor)');
    // Rings around the passers: a step away, and as far as a passer gets.
    const rings = () => [ct.rect(0, -9, 9, 0, 'far'), ...[[R.SEAM, 'some'], [R.REACH, 'none']].flatMap(([m, cls]) => form.pass.map((z) => { const [cx, cy] = ct.at(form.spots[z]); return s('circle', { cx, cy, r: m * ct.u, class: cls }); })), ct.rect(0, -2, 9, 0, 'none')];

    let held = null;
    function paintCourt() {
      const list = shown();
      const got = R.test(list, form.spots, form.pass);
      shade.replaceChildren(...rings());
      dots.replaceChildren(...got.all.map((x) => { const [a, b] = ct.at(x.ball.at); return ui.clickable(s('g', { transform: `translate(${a} ${b})`, class: 'rcv-ball' }, s('circle', { r: 9, class: 'rcv-tap' }), mark(x.band)), `Serve by #${x.ball.r.num}, ${BAND[x.band][0].toLowerCase()}. Watch.`, () => VB.watch([x.ball.r], `Serve by #${x.ball.r.num}`)); }));
      const out = R.overlaps(form.spots);
      lines.replaceChildren(...out.map((o) => { const [a, b] = [ct.at(form.spots[o.a]), ct.at(form.spots[o.b])]; return s('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: o.close ? 'close' : 'bad' }); }));
      men.replaceChildren(...[1, 2, 3, 4, 5, 6].map((z) => {
        const [x, y] = ct.at(form.spots[z]);
        const wrong = out.some((o) => !o.close && (o.a === z || o.b === z));
        return s('g', { transform: `translate(${x} ${y})`, class: `rcv-man${form.pass.includes(z) ? ' pass' : ''}${wrong ? ' wrong' : ''}`, 'data-z': z, tabindex: 0, role: 'button', 'aria-label': `${who(z)}, ${R.NAMES[z]}${form.pass.includes(z) ? ', passing' : ''}. Arrow keys move.` },
          s('circle', { r: 17 }), s('text', { y: 5 }, six ? six[z - 1] : String(z)));
      }));
      return { got, out };
    }
    const put = (z, p) => { form.spots[z] = [Math.round(Math.max(0.2, Math.min(8.8, p[0])) * 100) / 100, Math.round(Math.max(-9.4, Math.min(-0.3, p[1])) * 100) / 100]; };
    const zOf = (e) => { const g = e.target.closest('.rcv-man'); return g ? +g.dataset.z : null; };
    ct.svg.addEventListener('pointerdown', (e) => { const z = zOf(e); if (!z || e.button) return; e.preventDefault(); held = z; ct.svg.setPointerCapture(e.pointerId); });
    ct.svg.addEventListener('pointermove', (e) => { if (held) { put(held, ct.toCourt(e)); paint(); } });
    const drop = () => { if (held) { held = null; keep(); paint(); } };
    ct.svg.addEventListener('pointerup', drop); ct.svg.addEventListener('pointercancel', drop);
    ct.svg.addEventListener('keydown', (e) => {
      const z = zOf(e);
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!z || !d) return;
      e.preventDefault();
      const f = e.shiftKey ? 0.5 : 0.1;
      put(z, [form.spots[z][0] + d[0] * f, form.spots[z][1] + d[1] * f]);
      keep(); paint();
      men.querySelector(`[data-z="${z}"]`).focus();
    });

    /* ---------- what it says ---------- */
    const side = h('div', { class: 'rcv-side' });
    function rules(out) {
      const bad = out.filter((o) => !o.close);
      const say = (o) => (o.kind === 'depth' ? `${who(o.b)} has to be behind ${who(o.a)}` : `${who(o.a)} has to be left of ${who(o.b)}`);
      if (bad.length) return h('div', { class: 'rcv-rule bad' }, h('b', {}, 'Overlap'), h('ul', {}, bad.map((o) => h('li', {}, `${say(o)}. Now ${o.by.toFixed(1)} m the wrong way.`))));
      if (out.length) return h('div', { class: 'rcv-rule close' }, h('b', {}, 'Legal, but only just'), h('ul', {}, out.map((o) => h('li', {}, `${say(o)}, by feet.`))));
      return h('div', { class: 'rcv-rule' }, h('b', {}, 'Legal'), ' in this rotation.');
    }
    function paint() {
      const { got, out } = paintCourt();
      const pct = (n) => (got.n ? Math.round((n / got.n) * 100) : 0);
      const play = (rows, name) => VB.watch(rows.map((x) => x.ball.r), name);
      const base = R.test(shown(), R.START[view.rot].spots, R.START[view.rot].pass);
      const moved = mine()[view.rot] && JSON.stringify([form.spots, form.pass]) !== JSON.stringify([R.START[view.rot].spots, R.START[view.rot].pass]);
      ui.swap(side, rules(out),
        h('div', { class: 'rcv-pass', role: 'group', 'aria-label': 'Who passes' }, h('b', {}, 'Who passes'), h('div', { class: 'chips' }, [5, 6, 1, 4, 3, 2].map((z) => h('button', { type: 'button', class: 'chip' + (form.pass.includes(z) ? ' on' : ''), 'aria-pressed': String(form.pass.includes(z)), title: R.NAMES[z], onclick: () => {
          if (form.pass.includes(z) && form.pass.length <= 2) return ui.toast('At least two have to pass.');
          form.pass = form.pass.includes(z) ? form.pass.filter((q) => q !== z) : [...form.pass, z];
          keep(); paint();
        } }, six ? six[z - 1] : String(z))))),
        !got.n ? h('p', { class: 'muted' }, balls.length ? 'No serves match this filter.' : them ? `There are no serves by ${them.name} with a landing spot in your film yet. You can still set up and check your rotations.` : 'Add a match with another team to run serves at this.')
          : [h('div', { class: 'rcv-bar', 'aria-hidden': 'true' }, R.BANDS.filter((k) => got[k].length).map((k) => h('i', { class: 'b-' + k, style: { 'flex-grow': got[k].length } }))),
            h('table', { class: 'plain rcv-bands' }, h('tbody', {}, R.BANDS.map((k) => { const row = h('tr', {}, h('th', { scope: 'row' }, s('svg', { width: 14, height: 14, viewBox: '-7 -7 14 14', 'aria-hidden': 'true' }, mark(k)), h('span', {}, BAND[k][0], h('small', {}, BAND[k][1]))), h('td', {}, String(got[k].length)), h('td', {}, pct(got[k].length) + '%')); return got[k].length ? ui.clickable(row, `${BAND[k][0]}, ${got[k].length} serves. Watch.`, () => play(got[k], BAND[k][0])) : row; }))),
            moved ? h('p', { class: 'muted small' }, `The usual layout: ${base.near.length} at a passer, ${base.open.length} with nobody close.`) : null,
            h('table', { class: 'plain rcv-who' }, h('thead', {}, h('tr', {}, ['Passer', 'Closest to', 'Has to move', 'Passes in film'].map((c) => h('th', { scope: 'col' }, c)))),
              h('tbody', {}, form.pass.slice().sort((a, b) => form.spots[a][0] - form.spots[b][0]).map((z) => { const rs = got.by[z]; const p = six ? passes.filter((r) => r.num === six[z - 1]) : []; return ui.clickable(h('tr', {}, h('th', { scope: 'row' }, six ? VB.views.named(nameOf(us, six[z - 1])) : R.NAMES[z]), h('td', {}, String(rs.length)), h('td', {}, String(rs.filter((x) => x.band !== 'near').length)), h('td', {}, p.length ? `${T.passAvg(p).toFixed(2)} on ${p.length}` : '–')), `Serves closest to ${who(z)}, ${rs.length}. Watch.`, () => rs.length && play(rs, `Closest to ${who(z)}`)); })))],
        h('div', { class: 'rcv-do' },
          h('button', { type: 'button', class: 'btn primary', disabled: !got.n, onclick: () => in3d(got) }, 'Run them in 3D'),
          h('button', { type: 'button', class: 'btn', disabled: got.n < 6, onclick: fitted, title: 'Moves the passers closer to where these serves come down, and stays legal' }, 'Fit to these serves'),
          moved ? h('button', { type: 'button', class: 'btn', onclick: reset }, 'Back to the usual') : null));
    }
    function fitted() {
      if (!R.legal(form.spots)) return ui.toast('Fix the overlap first.');
      const was = JSON.stringify(form.spots);
      const old = JSON.parse(was);
      const next = R.fit(shown(), form.spots, form.pass);
      if (JSON.stringify(next) === was) return ui.toast('The passers already stand where these serves come down.');
      form.spots = next;
      keep(); paint();
      ui.toast('Passers moved', { label: 'Undo', run: () => { form.spots = old; keep(); paint(); } });
    }
    function in3d(got) {
      if (!six) return ui.toast('Type in your line-up first.');
      if (!R.legal(form.spots)) return ui.toast('This is an overlap. Fix it, then run the serves.');
      const X = P.facts(them);
      const their = { name: them.name, colors: them.colors, posOf: X.posOf, six: (X.line && X.line[1]) || P.STAND_IN.six };
      // The hard ones first.
      const list = ['open', 'seam', 'move', 'near'].flatMap((k) => got[k]).slice(0, IN_3D);
      const rallies = R.rallies(list, { spots: form.spots, pass: form.pass, six, setter: six[view.rot - 1], rot: view.rot }, their);
      VB.replay.openReceive(`Serve receive, rotation ${view.rot}`, rallies, { name: us.name, colors: us.colors, posOf: F.posOf, libero: F.libero, six, setter: six[view.rot - 1] }, their);
    }

    /* ---------- the page ---------- */
    const count = (k) => VB.stats.mix(balls, k);
    const servers = count((b) => b.r.num);
    const kinds = count((b) => T.serveKind(b.r.hit)).filter((m) => m.id);
    const filters = h('div', { class: 'rcv-filters' },
      ui.segmented(R.ORDER.map((n) => ({ value: n, label: String(n) })), view.rot, (n) => { view.rot = n; VB.app.render(); }, 'Rotation, by where the setter is'),
      servers.length ? ui.select([{ value: '', label: `Every server (${balls.length})` }, ...servers.map((m) => ({ value: m.id, label: `${nameOf(them, m.id)} (${m.n})` }))], view.server, (v) => { view.server = v; paint(); }, { 'aria-label': 'Server' }) : null,
      kinds.length > 1 ? ui.select([{ value: '', label: 'Every kind of serve' }, ...kinds.map((m) => ({ value: m.id, label: `${m.id} (${m.n})` }))], view.kind, (v) => { view.kind = v; paint(); }, { 'aria-label': 'Kind of serve' }) : null);
    load();
    const typed = () => P.askSix(`${us.name} line-up`, six, view.rot, async (got) => { const m = store.kv.matchup || {}; await store.setKV('matchup', { ...m, lines: { ...(m.lines || {}), [us.id]: { rot: view.rot, six: got } } }); VB.app.render(); });
    root.append(h('p', { class: 'lede' }, them && balls.length ? `Drag your six to where they stand. The marks are ${balls.length} real serves by ${them.name} that came in, where they came down.` : 'Drag your six to where they stand and check each rotation for overlaps.'),
      filters,
      h('div', { class: 'rcv-page' }, h('figure', { class: 'heatfig' }, ct.svg, h('p', { class: 'muted small' }, 'Rotation ', h('b', {}, String(view.rot)), six ? '. ' : '. Your line-up is not in this film. ', h('button', { type: 'button', class: 'linkbtn', onclick: typed }, six ? 'Change line-up' : 'Type it in'), ' Darker floor is further from a passer.')), side),
      h('p', { class: 'muted small' }, `A serve counts as at a passer within ${R.REACH} m, and as nobody close beyond ${R.SEAM} m. It does not say how good the pass would be. Serves that missed are left out.`));
    paint();
  };
})();
