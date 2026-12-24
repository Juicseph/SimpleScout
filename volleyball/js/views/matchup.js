/* Matchup: which rotation to start in, who to serve in each one, and the plays they run first. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, chart, court } = VB;
  const S = VB.stats;
  const T = VB.touches;
  const M = VB.matchup;
  const { setName } = VB;
  const SPOTS = [[7.5, -6.4], [7.5, -1.6], [4.5, -1.6], [1.5, -1.6], [1.5, -6.4], [4.5, -6.4]]; // position 1 to 6
  const KEEP = 'matchup';
  let good = false; // plays off good passes only

  VB.views.matchup = function matchup(root) {
    const ws = VB.app.ws().id;
    const film = store.matchesOf(ws);
    const teams = [...new Set(film.flatMap((m) => [m.teamA, m.teamB]))].map((id) => store.data.teams.get(id));
    const head = (you, they, A, B) => h('div', { class: 'page-head' }, h('div', {}, A ? VB.teams.watermark(A) : null, A ? VB.teams.tile(A) : null, h('h1', {}, 'Matchup'), you), h('div', {}, B ? VB.teams.watermark(B) : null, B ? VB.teams.tile(B) : null, they));
    if (teams.length < 2) return root.append(head(), h('div', { class: 'blank-state' }, h('h2', {}, 'Two teams are needed'), h('p', {}, 'Add a match, then come back to plan your rotations against theirs.')));

    /* What the coach chose, kept for each pair of teams. */
    const all = store.kv[KEEP] || {};
    const seen = (id) => film.filter((m) => m.teamA === id || m.teamB === id).length;
    const mostSeen = teams.slice().sort((a, b) => seen(b.id) - seen(a.id) || (VB.app.ws().name.includes(b.name) ? 1 : 0) - (VB.app.ws().name.includes(a.name) ? 1 : 0));
    const home = teams.find((t) => VB.app.ws().name.includes(t.name)) || mostSeen[0];
    const pair = all[ws] || {};
    const us = teams.find((t) => t.id === pair.us) || home;
    const them = teams.find((t) => t.id === pair.them && t !== us) || mostSeen.find((t) => t !== us);
    const key = `${us.id}|${them.id}`;
    const my = (all.pairs || {})[key] || {};
    const saved = all.lines || {};
    const write = (patch) => { store.setKV(KEEP, { ...all, ...patch }); VB.app.render(); };
    const keep = (patch) => write({ pairs: { ...(all.pairs || {}), [key]: { ...my, ...patch } } });
    const picker = (label, value, no, on) => ui.select(teams.filter((t) => t !== no).map((t) => ({ value: t.id, label: t.name })), value.id, on, { 'aria-label': label });
    VB.app.wear(root, us, them);
    root.append(head(picker('Your team', us, null, (id) => write({ [ws]: { us: id, them: id === them.id ? us.id : them.id } })), [h('span', {}, 'against'), picker('Their team', them, us, (id) => write({ [ws]: { us: us.id, them: id } }))], us, them));

    /* The film of both teams, wherever they played. */
    const side = (team) => {
      const touches = VB.app.touchesOf(team.id);
      const points = VB.points.list(touches, team.id);
      const typed = saved[team.id];
      const film6 = M.usual(points);
      const line = typed ? { by: M.fill({ [typed.rot]: typed.six }) } : film6;
      const packs = film.map((m) => [m, store.ralliesOf(m.id)]).filter(([m, p]) => p && (m.teamA === team.id || m.teamB === team.id));
      const posOf = (n) => (team.roster.find((p) => p.num === n) || {}).pos || packs.map(([m, p]) => ((p.teams[m.teamA === team.id ? 'A' : 'B'].players || {})[n] || {}).pos).find(Boolean) || null;
      return { team, touches, points, film: film6, line, on: line ? [...new Set(M.ORDER.flatMap((r) => line.by[r]))] : [], typed: !!typed, posOf, rows: VB.app.rowsOf(team.id), ...VB.points.summary(points) };
    };
    const [U, X] = [side(us), side(them)];
    const name = (x, n) => { const p = x.team.roster.find((q) => q.num === n); return `#${n}${p && p.name ? ' ' + p.name : ''}`; };
    const tagOf = (x, n) => `#${n}${x.posOf(n) ? ' ' + x.posOf(n) : ''}`;
    const chipOf = (x, n) => [h('span', { class: 'shirt' + (x === X ? ' b' : '') }, n), VB.views.pos(x.posOf(n))];

    root.append(h('p', { class: 'lede' }, `Lines your six rotations up against theirs, from ${ui.count(U.points.length, 'rally', 'rallies')} of ${us.name} and ${X.points.length} of ${them.name} in your film.`));

    /* ---------- line-ups ---------- */
    const lineCard = (x, who, rot) => {
      const L = x.line;
      const note = !L ? 'No line-up in this film yet. Type it in to plan the match-up.'
        : x.typed ? 'Typed in by you. It turns as it is, without subs.' : L.n[rot] ? `The six they used in ${L.n[rot]} of ${ui.count(L.of[rot], 'rally', 'rallies')} in this rotation.` : 'Worked out from the rotation next to it.';
      return h('figure', { class: 'heatfig mu-line' + (x === X ? ' b' : '') }, h('figcaption', {}, h('b', {}, who), rot ? h('span', { class: 'muted small' }, `starting in ${rot}`) : null, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'linkbtn', onclick: () => editLine(x) }, L ? 'Change' : 'Type it in'), x.typed && x.film ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { const lines = { ...saved }; delete lines[x.team.id]; write({ lines }); } }, 'Use the film') : null),
        L ? sixCourt(L.by[rot], x, rot) : null, h('p', { class: 'muted small' }, who === us.name ? note.replace('they used', 'you used') : note));
    };
    function editLine(x) {
      const six = x.line ? x.line.by[1] : [];
      const box = (z) => h('input', { inputmode: 'numeric', maxlength: 2, value: six[z - 1] || '', 'aria-label': `Position ${z}`, 'data-z': z });
      const form = h('div', { class: 'lineup-form' }, h('p', { class: 'muted' }, 'With the setter in position 1, back right.'), h('div', { class: 'netline' }, 'net'), h('div', { class: 'sixgrid' }, [4, 3, 2, 5, 6, 1].map((z) => h('label', { class: 'pos' }, h('span', {}, z === 1 ? '1, setter' : String(z)), box(z)))), h('p', { class: 'form-error', role: 'alert' }));
      ui.modal(`Line-up of ${x.team.name}`, form, [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: () => {
        const got = [1, 2, 3, 4, 5, 6].map((z) => form.querySelector(`[data-z="${z}"]`).value.trim());
        if (!chart.full(got) || got.some((n) => !/^\d{1,2}$/.test(n))) { form.querySelector('.form-error').textContent = 'It takes six different numbers.'; return false; }
        write({ lines: { ...saved, [x.team.id]: { six: got, rot: 1 } } });
        return true;
      } }]);
    }
    const lines = (a, b) => h('div', { class: 'mu-lines' }, lineCard(U, us.name, a), lineCard(X, them.name, b));
    if (!U.line || !X.line) { root.append(h('section', {}, h('h2', {}, 'Line-ups'), lines(1, 1))); return plays(); }

    /* ---------- the choices ---------- */
    const net = (x) => S.mix(x.rows, (r) => r.num || null).map((m) => { const q = S.summary(m.rows); return { num: m.id, q, net: q.k - q.errs, rows: m.rows }; }).sort((a, b) => b.net - a.net);
    // Someone the film shows never attacking, or never up at the net, is not offered. A player with no film at all still is.
    const unseen = (x, had) => { const rest = x.on.filter((n) => !had.some((p) => p.num === n)); const fresh = rest.filter((n) => !x.touches.some((r) => r.teamId === x.team.id && r.num === n)); return had.length ? fresh : rest; };
    const hits = (x) => { const on = net(x).filter((p) => x.on.includes(p.num)); return [...on, ...unseen(x, on).filter((n) => x.posOf(n) !== 'S').map((num) => ({ num, q: null }))]; };
    const [theirHitters, ourHitters] = [hits(X), hits(U)];
    const blocksOf = (x, other) => { const b = M.blockers(x.touches, x.team.id).filter((q) => x.on.includes(q.num)); return [...b, ...unseen(x, b).map((num) => ({ num, faced: 0, stuffs: 0, touches: 0, rows: [], rate: 0 }))]; };
    const [ourBlock, theirBlock] = [blocksOf(U), blocksOf(X)];
    const inSix = (x, n) => x.on.includes(n);
    const sideOf = (x) => ({ by: x.line.by, posOf: x.posOf });
    const target = inSix(X, my.target) ? my.target : theirHitters[0].num;
    const picks = (my.picks || []).filter((n) => inSix(U, n)).length ? my.picks.filter((n) => inSix(U, n)) : M.suggest(sideOf(U), target, sideOf(X), ourBlock);
    const avoid = { hitter: inSix(U, my.hitter) ? my.hitter : ourHitters[0].num, blocker: inSix(X, my.blocker) ? my.blocker : theirBlock[0].num };
    const themStart = my.themStart || (X.film && X.film.start) || 1;
    const weServe = !!my.weServe;
    // Side-out rates only set how long each rotation lasts. Few rallies: lean on 60%.
    const rate = (x) => (x.receive.filter((r) => r.won).length + 36) / (x.receive.length + 60);
    const ranked = M.rank({ us: sideOf(U), them: sideOf(X), themStart, weServe, so: { soUs: rate(U), soThem: rate(X) }, target, picks, avoid });
    const chosen = ranked.find((e) => e.start === my.start) || ranked[0];
    const list = (ns) => ns.map((n) => '#' + n).join(ns.length > 2 ? ', ' : ' or ');
    const hitOpt = (x) => (p) => ({ value: p.num, label: tagOf(x, p.num) + (p.q ? `, ${p.q.k} kills, ${S.eff(p.q.eff)}` : '') });
    const blockOpt = (x) => (b) => ({ value: b.num, label: tagOf(x, b.num) + (b.faced ? `, ${ui.count(b.stuffs, 'stuff')}, ${ui.count(b.touches - b.stuffs, 'touch', 'touches')} on ${b.faced}` : '') });

    root.append(h('section', { class: 'mu-top' }, lines(chosen.start, themStart), h('div', { class: 'mu-ask' },
      h('label', {}, h('span', {}, 'Their hitter to stop'), ui.select(theirHitters.map(hitOpt(X)), target, (v) => keep({ target: v }), { 'aria-label': 'Their hitter to stop' })),
      h('div', { role: 'group', 'aria-label': `Your blockers to put in front of #${target}` }, h('span', { class: 'mu-q' }, `Your blockers to put in front of #${target}`), h('div', { class: 'chips' }, ourBlock.map((b) => { const on = picks.includes(b.num); const el = h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => { const next = on ? picks.filter((n) => n !== b.num) : [...picks, b.num]; if (next.length) keep({ picks: next }); } }, chipOf(U, b.num)); return ui.tip(el, () => [h('strong', {}, name(U, b.num)), h('div', {}, b.faced ? `${ui.count(b.stuffs, 'stuff block')} and ${ui.count(b.touches - b.stuffs, 'other touch', 'other touches')} on ${b.faced} attacks while up front` : 'No blocks in your film')]) || el; }))),
      h('label', {}, h('span', {}, 'Your hitter to free up'), ui.select(ourHitters.map(hitOpt(U)), avoid.hitter, (v) => keep({ hitter: v }), { 'aria-label': 'Your hitter to free up' })),
      h('label', {}, h('span', {}, 'Their blocker to stay away from'), ui.select(theirBlock.map(blockOpt(X)), avoid.blocker, (v) => keep({ blocker: v }), { 'aria-label': 'Their blocker to stay away from' })),
      h('label', {}, h('span', {}, 'They start with the setter in'), ui.select(M.ORDER.map((n) => ({ value: String(n), label: `Rotation ${n}` })), String(themStart), (v) => keep({ themStart: +v }), { 'aria-label': 'Their starting rotation' }), X.film && X.film.sets ? h('small', { class: 'muted' }, `Rotation ${X.film.start} in ${X.film.startN} of ${ui.count(X.film.sets, 'set')} here`) : null),
      h('div', { role: 'group', 'aria-label': 'First serve' }, h('span', { class: 'mu-q' }, 'First serve'), ui.segmented([{ value: 'us', label: us.name }, { value: 'them', label: them.name }], weServe ? 'us' : 'them', (v) => keep({ weServe: v === 'us' }), 'Who serves first')))));

    /* ---------- where to start ---------- */
    const pct = (v) => (v == null ? '–' : S.pct(v));
    const [top, low] = [ranked[0], ranked[ranked.length - 1]];
    const byTrouble = ranked.filter((e) => e.trouble != null).sort((a, b) => a.trouble - b.trouble);
    const [calm, rough] = [byTrouble[0], byTrouble[byTrouble.length - 1]];
    const swing = calm ? rough.trouble - calm.trouble : 0;
    const flat = top.share - low.share < 0.12;
    const bar = (v, cls) => h('td', { class: 'rb' }, h('div', { class: 'rb-in' }, h('span', { class: 'rb-track' }, h('i', { class: cls, style: { width: (v || 0) * 100 + '%' } })), h('span', { class: 'rb-num' }, pct(v))));
    const dots = (e) => h('td', { class: 'mu-dots' }, ['us', 'them'].map((srv) => h('span', {}, e.rows.filter((r) => r.serve === srv).map((r) => {
      const i = h('i', { class: !r.lane ? 'back' : r.good > 1 ? 'two' : r.good ? 'one' : 'none' });
      ui.tip(i, () => [h('strong', {}, `You in rotation ${r.us}, them in ${r.them}`), h('div', {}, `${srv === 'us' ? 'You serve' : 'They serve'}, about ${r.weight.toFixed(1)} rallies a set`), h('div', {}, r.lane ? `#${target} hits on their ${r.lane}, facing ${r.inFront.map((n) => tagOf(U, n)).join(' and ')}` : `#${target} is in the back row`)]);
      return i;
    }))));
    root.append(h('section', {}, h('h2', {}, 'Where to start'),
      h('p', { class: 'mu-say' }, flat ? `Where you start hardly changes who is in front of #${target}: it is ${list(picks)} for ${pct(low.share) === pct(top.share) ? pct(top.share) : `${pct(low.share)} to ${pct(top.share)}`} of those rallies.`
        : `Start with your setter in rotation ${top.start}. ${list(picks)} is then in front of #${target} for ${pct(top.share)} of the rallies #${target} is up front. From rotation ${low.start} it is ${pct(low.share)}.`),
      swing > 0.12 ? h('p', { class: 'mu-also' }, `Their #${avoid.blocker} is in front of your #${avoid.hitter} least when you start in rotation ${calm.start} (${pct(calm.trouble)}), and most in rotation ${rough.start} (${pct(rough.trouble)}).`) : null,
      h('div', { class: 'tablewrap' }, h('table', { class: 'plain rots mu-starts' }, h('thead', {}, h('tr', {}, h('th', {}, 'Start in'), h('th', { class: 'rb' }, `${list(picks)} in front of #${target}`), h('th', { class: 'rb' }, `#${avoid.blocker} in front of your #${avoid.hitter}`), h('th', { class: 'rb' }, 'You serve, then they serve'))),
        h('tbody', {}, ranked.map((e) => h('tr', { class: e === chosen ? 'on' : '' }, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'linkbtn', 'aria-pressed': String(e === chosen), onclick: () => keep({ start: e.start }) }, `Rotation ${e.start}`), e === top && !flat ? h('small', {}, 'best') : null), bar(e.share, 'good2'), bar(e.trouble, 'bad2'), dots(e)))))),
      h('div', { class: 'mu-key' }, h('span', {}, h('i', { class: 'two' }), 'two of your picks in front'), h('span', {}, h('i', { class: 'one' }), 'one'), h('span', {}, h('i', { class: 'none' }), 'none'), h('span', {}, h('i', { class: 'back' }), `#${target} in the back row`)),
      h('p', { class: 'muted small' }, `Counted over the rallies a 25-point set is expected to have in each rotation, with both teams switching to their usual spots and using the line-ups they usually do. No start can win every rotation, because the two teams turn at different moments. If they start one rotation later than you planned, start one later too and the match-ups stay the same.`)));

    /* ---------- rotation by rotation ---------- */
    const P = M.passers(T.passes(X.touches.filter((r) => r.teamId === them.id)));
    const zone = (p) => VB.geo.landingZone(T.flip(p), 9);
    const watch = (rows, t) => VB.watch(rows, t);
    const cellRows = (label, rows, t) => { const el = h('span', { class: 'mu-link' }, label); return rows.length ? ui.clickable(el, `${t}. Watch ${rows.length}.`, () => watch(rows, t)) : el; };
    const threeLane = (spots, x, mark = []) => h('span', { class: 'mu-front' }, ['left', 'middle', 'right'].map((k) => h('b', { class: mark.includes(spots[k]) ? 'mark' : '' }, chipOf(x, spots[k]))));
    const serveRow = (r) => {
      const v = M.serveAt(P, r.them);
      const F = M.plays(X.rows, { rot: r.them });
      const [p] = F.list;
      const who = U.line.by[r.us][0];
      return h('tr', {}, h('th', { scope: 'row' }, `${r.us} against ${r.them}`), h('td', {}, chipOf(U, who)),
        h('td', { class: 'wrap' }, v.best ? [cellRows(h('span', { class: 'shirt b' }, v.best.num), v.best.rows, `${them.name} #${v.best.num} passing`), ` ${v.best.raw.toFixed(2)} on ${v.best.n}`, v.clear ? h('span', { class: 'mu-clear' }, 'Weakest there') : null, h('small', {}, [v.spot ? `passes near zone ${zone(v.spot)}` : '', v.clear ? `next is #${v.next.num} (${v.next.raw.toFixed(2)} on ${v.next.n})` : v.next ? `about even with #${v.next.num} (${v.next.raw.toFixed(2)} on ${v.next.n})` : 'the only one who passed there'].filter(Boolean).join(', '))] : h('span', { class: 'muted' }, 'No passes in your film')),
        h('td', { class: 'wrap' }, r.lane ? [threeLane({ left: null, middle: null, right: null, ...r.mine }, U, r.inFront.filter((n) => picks.includes(n))), h('small', {}, `#${target} hits on their ${r.lane}`)] : h('span', { class: 'muted' }, `#${target} is in the back row`)),
        h('td', { class: 'wrap' }, p ? [cellRows([h('span', { class: 'shirt b' }, p.num), h('span', {}, setName(p.type))], p.rows, `${them.name} rotation ${r.them}, #${p.num} ${setName(p.type)}`), ` ${p.n} of ${F.of}`] : h('span', { class: 'muted' }, 'None in your film')));
    };
    const turns = (srv) => chosen.rows.filter((r) => r.serve === srv);
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, `Rotation by rotation, starting in ${chosen.start}`)),
      h('h3', {}, 'When you serve'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'plain mu-turns' }, h('thead', {}, h('tr', {}, ['Rotations', 'Your server', 'Serve at', `Your front row, left to right`, 'Their usual first ball'].map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, turns('us').map(serveRow)))),
      h('h3', {}, 'When they serve'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'plain mu-turns' }, h('thead', {}, h('tr', {}, ['Rotations', 'Their server', 'Your front row, left to right', 'Their front row, left to right', `In front of your #${avoid.hitter}`].map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, turns('them').map((r) => h('tr', {}, h('th', { scope: 'row' }, `${r.us} against ${r.them}`), h('td', {}, chipOf(X, X.line.by[r.them][0])), h('td', { class: 'wrap' }, threeLane(r.mine, U, [avoid.hitter])), h('td', { class: 'wrap' }, threeLane(r.theirs, X, r.bad ? [avoid.blocker] : [])), h('td', { class: 'wrap' }, r.own ? h('span', { class: 'mu-front' }, r.against.map((n) => h('b', { class: n === avoid.blocker ? 'mark' : '' }, chipOf(X, n)))) : h('span', { class: 'muted' }, 'Back row'))))))),
      h('p', { class: 'muted small' }, `Passes are out of 3 and count all of a player’s passes in your film, not only that rotation. “Weakest there” means the gap to the next passer is bigger than luck usually makes it. With few passes, treat these as a place to look, not an answer.`)));
    plays();

    /* ---------- the plays they run first ---------- */
    function plays() {
      const order = M.ORDER.map((rot) => ({ rot, F: M.plays(X.rows, { rot, good }) })).filter((x) => x.F.of);
      const times = new Map();
      for (const m of new Set(X.rows.map((r) => r.m))) if (store.ralliesOf(m.id)) for (const [id, sec] of T.setTimes(store.ralliesOf(m.id), store.attacksOf(m.id))) times.set(id, sec);
      const card = ({ rot, F }) => h('section', { class: 'mu-card' }, h('header', {}, h('h3', {}, `Rotation ${rot}`), h('span', { class: 'muted small' }, ui.count(F.of, 'first ball'))),
        F.list.slice(0, 3).map((p) => {
          const secs = p.rows.map((r) => times.get(r.id)).filter(Boolean);
          const t = `${them.name} rotation ${rot}, #${p.num} ${setName(p.type)}`;
          // The 3D holds one match: the one this play was run most in.
          const best = S.mix(p.rows.filter((r) => VB.replay.ready(r)), (r) => r.m.id)[0];
          return h('div', { class: 'mu-play' }, ui.clickable(h('div', { class: 'mu-go' }, h('strong', {}, h('span', { class: 'shirt b' }, p.num), h('span', {}, setName(p.type))), h('div', { class: 'sharebar' }, h('i', { style: { width: (p.n / F.of) * 70 + '%', background: VB.laneColor(VB.views.laneOf(p.rows)) } }), h('span', {}, `${p.n} of ${F.of}`)), h('small', { class: 'muted' }, [ui.count(p.kills, 'kill'), secs.length ? `${T.quantile(secs, 0.5).toFixed(2)} s set` : ''].filter(Boolean).join(', '))), `${t}. Watch ${p.n}.`, () => watch(p.rows, t)),
            best ? h('button', { type: 'button', class: 'btn small', onclick: () => VB.replay.openPlay(best.rows, t) }, 'Face it in 3D') : null);
        }));
      root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'What they run first'), ui.segmented([{ value: '', label: 'Every pass' }, { value: 'good', label: 'Good passes only' }], good ? 'good' : '', (v) => { good = !!v; VB.app.render(); }, 'Which passes')),
        VB.views.laneKey(), order.length ? h('div', { class: 'mu-cards' }, order.map(card)) : h('p', { class: 'muted' }, `No first-ball attacks by ${them.name} with a set type in your film.`),
        h('p', { class: 'muted small' }, 'Their first attack after passing a serve, by hitter and set. “Face it in 3D” plays every time they ran it, over and over, through the eyes of the player defending middle back. Pick another player in the 3D view. It is a reconstruction from the stats, not video.')));
    }
  };

  function sixCourt(six, x, rot) {
    const ct = court.make({ px: 230, view: { x0: -0.4, x1: 9.4, y0: -9.2, y1: 0.3 }, label: `Rotation ${rot}: ${six.map((n, i) => `#${n} in ${i + 1}`).join(', ')}` });
    six.forEach((num, i) => {
      const [X, Y] = ct.at(SPOTS[i]);
      ct.svg.append(s('g', { class: 'who' + (x.posOf(num) === 'S' ? ' setter' : '') }, s('circle', { cx: X, cy: Y, r: 15 }), s('text', { x: X, y: Y + 5, class: 'who-num' }, num), s('text', { x: X, y: Y + 27, class: 'who-pos' }, [x.posOf(num), i === 0 ? 'serves' : ''].filter(Boolean).join(', '))));
    });
    return ct.svg;
  }
})();
