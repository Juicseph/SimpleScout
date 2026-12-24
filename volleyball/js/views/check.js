/*
 * Stats file check: one question at a time about touches that cannot be right, with the clip beside it.
 * The rules are in core/check.js. A fix changes the touch and the attack it belongs to, so every report follows.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const C = VB.check;
  const session = new Map(); // match id -> answers given while the app is open, newest last

  const lanes = () => Object.fromEntries(store.settings().setTypes.map((t) => [t.id, t.lane]));
  const can = (m) => { const p = store.ralliesOf(m.id); return !!p && !p.byHand; };
  const open = (m) => (can(m) ? C.flags(store.ralliesOf(m.id), store.attacksOf(m.id), { lanes: lanes() }) : []);
  VB.views.toCheck = open;
  VB.views.canCheck = can;

  VB.views.statcheck = function statcheck(root, [id]) {
    const match = store.data.matches.get(id);
    if (!match || !can(match)) {
      return root.append(h('div', { class: 'blank-state' }, h('h2', {}, 'Nothing to check here'), h('p', {}, match ? 'The check reads every touch, so it needs a match imported from a .dvw file. Rallies you charted yourself are fixed in the film room.' : 'That match is not here any more.'), h('a', { class: 'btn', href: '#/film' }, 'Back to matches')));
    }
    const team = { A: store.data.teams.get(match.teamA), B: store.data.teams.get(match.teamB) };
    const tone = { A: VB.replay.colorsOf(match, 'A').main, B: VB.replay.colorsOf(match, 'B').main };
    const past = session.get(id) || [];
    session.set(id, past);
    let list = open(match);
    let now = list[0] || null;
    let picked = null; // the touch being changed by hand
    let own = false; // the by-hand panel is open
    const pack = () => store.ralliesOf(id);
    const hitsOf = (f) => pack().rallies[f.ri].hits;

    const player = VB.Player({ scope: 'clip', bare: true, onprev: () => move(-1), onnext: () => move(1), modes: [{ value: 'loop', label: 'Loop clip' }, { value: 'stop', label: 'Stop after clip' }] });
    const strip = h('div', { class: 'ck-strip', role: 'group', 'aria-label': 'Touches in this rally' });
    const card = h('div', { class: 'ck-card' });
    const panel = h('div');
    const side = h('ol', { class: 'ck-list' });
    const count = h('p', { class: 'ck-count', 'aria-live': 'polite' });
    const tally = h('div', { class: 'ck-done' });
    root.append(
      h('div', { class: 'page-head' }, h('h1', {}, 'Stats file check'), h('span', { class: 'muted' }, match.title), h('span', { class: 'grow' }), h('a', { class: 'btn', href: '#/room/' + id }, 'Open film room'), h('a', { class: 'btn', href: '#/film' }, 'Done')),
      h('div', { class: 'ck' }, h('section', { class: 'ck-main' }, card, player.el, strip, panel), h('aside', { class: 'ck-side' }, count, side, tally)));

    /* ---------- the clip ---------- */
    const rowsOf = (ri) => VB.touches.list(match, pack(), store.attacksOf(id)).filter((r) => r.ri === ri);
    let rows = [];
    function cue(auto = true) {
      if (!now) return player.video.pause();
      rows = rowsOf(now.ri);
      const [r, a, z] = [rows[now.hi], rows[0], rows[rows.length - 1]];
      if (!r) return;
      const video = match.videos.find((v) => v.id === r.a.videoId) || { id: 'missing', name: 'the video for this rally' };
      const from = Math.max(0, a.a.t - 1, r.a.t - 4);
      player.cue({ match, video, start: from, end: Math.max(r.a.t + 3, Math.min(z.a.t + 2, r.a.t + 6)) }, auto).then((good) => good && player.paintTicks(rows.map((x) => ({ t: x.a.t }))));
    }
    const jump = (hi) => { const r = rows[hi]; if (r && player.ready) { player.video.pause(); player.seek(r.a.t); } };

    /* ---------- answering ---------- */
    const short = (x) => `${C.WORD[x.skill]} by #${x.num}`;
    const label = (x) => (C.GRADES[x.skill].find(([g]) => g === x.grade) || [0, ''])[1];
    async function change(f, edits, { won, say } = {}) {
      const p = pack();
      const before = { rally: JSON.stringify(p.rallies[f.ri]), attacks: JSON.stringify(store.attacksOf(id).filter((a) => a.rally && a.rally[0] === f.ri)), reels: null };
      const old = JSON.parse(before.rally);
      const got = C.apply(p, store.attacksOf(id), f.ri, edits, { won });
      if (got.map) before.reels = await shift(f.ri, got.map);
      if (got.put.length) await store.put('attacks', ...got.put);
      if (got.del.length) await store.del('attacks', ...got.del);
      await store.saveRallies(id, p);
      const R = p.rallies[f.ri];
      const said = say || edits.flatMap((e) => (e.drop ? [e.drop.length === 1 ? `${short(old.hits[e.drop[0]])} taken out` : `${e.drop.length} touches taken out`] : [told(old.hits[e.hi], R.hits[got.map ? got.map[e.hi] : e.hi])])).filter(Boolean).slice(0, 2).join(', ');
      past.push({ ...before, ri: f.ri, key: f.key, where: where(f), text: said || (won ? `Point to ${team[won].name}` : '') });
      onward(f);
    }
    // One change in words: "#12's attack: kill to in play".
    function told(was, is) {
      if (!is) return '';
      const it = C.WORD[is.skill];
      if (was.num !== is.num || was.team !== is.team) return `${it}, from #${was.num} to ${was.team !== is.team ? team[is.team].name + ' ' : ''}#${is.num}`;
      if (was.grade !== is.grade) return `#${is.num}'s ${it}, from ${label(was).toLowerCase() || 'no grade'} to ${label(is).toLowerCase()}`;
      return is.t !== was.t ? `#${is.num}'s ${it} moved in time` : `#${is.num}'s ${it}: mark moved`;
    }
    // Clips in reels point at a touch by its place in the rally.
    async function shift(ri, map) {
      const reels = store.kv.reels || [];
      const mine = reels.filter((r) => r.items.some((x) => x.matchId === id && x.rally && x.rally[0] === ri));
      if (!mine.length) return null;
      const was = JSON.stringify(reels);
      for (const r of mine) for (const x of r.items) if (x.matchId === id && x.rally && x.rally[0] === ri) { const to = map[x.rally[1]]; x.rally = to >= 0 ? [ri, to] : [ri, Math.max(0, ...map)]; }
      await store.setKV('reels', reels);
      return was;
    }
    async function fine(f) {
      const p = pack();
      const before = { rally: JSON.stringify(p.rallies[f.ri]), attacks: null };
      C.accept(p, f);
      await store.saveRallies(id, p);
      past.push({ ...before, ri: f.ri, key: f.key, where: where(f), text: '', kept: true });
      onward(f);
    }
    async function undo() {
      const u = past.pop();
      if (!u) return ui.toast('Nothing to undo.');
      const p = pack();
      p.rallies[u.ri] = JSON.parse(u.rally);
      if (u.attacks) {
        const back = JSON.parse(u.attacks);
        const gone = store.attacksOf(id).filter((a) => a.rally && a.rally[0] === u.ri && !back.some((b) => b.id === a.id)).map((a) => a.id);
        if (gone.length) await store.del('attacks', ...gone);
        if (back.length) await store.put('attacks', ...back);
      }
      if (u.reels) await store.setKV('reels', JSON.parse(u.reels));
      await store.saveRallies(id, p);
      list = open(match);
      go(list.find((f) => f.key === u.key) || list.find((f) => f.ri === u.ri) || list[0] || null);
    }
    // The next question in match order. One fix can answer two, or bring up another in the same rally.
    function onward(f) {
      list = open(match);
      const same = own && list.find((x) => x.key === f.key); // still working on this rally by hand
      if (same) { now = same; picked = same.hi; paint(); return cue(); }
      go(list.find((x) => x.ri > f.ri || (x.ri === f.ri && x.key !== f.key)) || list[0] || null);
    }
    function go(f, auto) { now = f; picked = null; own = false; paint(); cue(auto); }
    function move(d) { if (!list.length) return false; const i = Math.max(0, list.indexOf(now)); go(list[(i + d + list.length) % list.length]); return true; }

    /* ---------- drawing ---------- */
    const where = (f) => { const R = pack().rallies[f.ri]; return `Set ${R.set}, ${R.a}–${R.b}`; };
    const NAMES = { on: 'Play goes on', end: 'No ending', won: 'Wrong side won', pair: 'Does not match', open: 'No winner', twice: 'Same player twice', back: 'Back-row block', side: 'Wrong team', spot: 'Mark and set differ', time: 'Out of order', four: 'Four touches', court: 'Not on court' };
    const blur = (fn) => (e) => { fn(); if (e.detail && e.currentTarget) e.currentTarget.blur(); };
    const chip = (t) => h('i', { class: 'ck-dot', style: { background: tone[t] } });

    function paint() {
      ui.swap(count, list.length ? h('strong', {}, String(list.length)) : h('strong', {}, 'All clear'), list.length ? ` ${list.length === 1 ? 'touch' : 'touches'} to look at` : '', past.length ? h('span', { class: 'muted' }, ` · ${past.length} answered`) : null);
      side.replaceChildren(...list.map((f) => h('li', {}, h('button', { type: 'button', class: f === now ? 'on' : '', 'aria-current': f === now ? 'true' : null, onclick: blur(() => go(f)) }, h('b', {}, NAMES[f.rule]), h('span', {}, where(f)), h('small', {}, (() => { const x = hitsOf(f)[f.hi]; return x ? short(x)[0].toUpperCase() + short(x).slice(1) : ''; })())))));
      const said = past.filter((u) => !u.kept);
      tally.replaceChildren(...(past.length ? [h('h2', {}, 'Your answers'), h('ul', {}, ...said.map((u) => h('li', {}, h('b', {}, u.where), ' ', u.text)), past.length > said.length ? h('li', {}, `${past.length - said.length} left as the file has ${past.length - said.length === 1 ? 'it' : 'them'}`) : null), h('button', { type: 'button', class: 'btn small', onclick: blur(undo) }, 'Undo the last one ', h('kbd', {}, 'Z'))] : []));
      strip.hidden = !now;
      player.el.hidden = !now;
      ui.swap(panel, now && own ? hand(now, hitsOf(now)) : null);
      if (!now) return card.replaceChildren(empty());
      const H = hitsOf(now);
      strip.replaceChildren(...H.map((x, i) => {
        const b = h('button', { type: 'button', class: `ck-touch${i === now.hi ? ' ask' : ''}${own && picked === i ? ' on' : ''}`, 'aria-pressed': String(own && picked === i), title: `${team[x.team].name} #${x.num}`, onclick: blur(() => { if (own) { picked = i; paint(); } jump(i); }) },
          h('b', { style: { background: tone[x.team], color: VB.tone.inkOn(tone[x.team]) } }, x.num || '?'), h('span', {}, C.WORD[x.skill]), h('small', {}, label(x)));
        return b;
      }));
      const f = now;
      const x = H[f.hi];
      const keys = [];
      const act = (text, fn, cls = '') => { keys.push(fn); return h('button', { type: 'button', class: 'btn ' + cls, onclick: blur(fn) }, h('kbd', {}, String(keys.length)), text); };
      const nameOf = (t, n) => { const p = team[t].roster.find((r) => r.num === n); return p && p.name ? `#${n} ${p.name}` : `#${n}`; };
      const answers = [
        ...f.fixes.map((q) => act(q.won ? `${team[q.won].name} won it` : q.label, () => change(f, q.edits, q.won ? { won: q.won, say: `Point to ${team[q.won].name}` } : {}))),
        ...(f.cut || []).map((i) => act(`Take out #${H[i].num}'s ${C.WORD[H[i].skill]}`, () => change(f, [{ drop: [i] }]))),
      ];
      card.replaceChildren(...[
        h('div', { class: 'ck-q' }, h('p', { class: 'ck-where' }, chip(x.team), `${team[x.team].name} · ${where(f)}`), h('h2', {}, f.ask), h('p', {}, f.why)),
        h('div', { class: 'ck-a' }, ...answers,
          f.who ? h('div', { class: 'ck-who' }, h('span', {}, 'It was'), ...f.who.nums.map((n) => h('button', { type: 'button', class: 'chip num', title: nameOf(f.who.team, n), 'aria-label': nameOf(f.who.team, n), onclick: blur(() => change(f, [{ hi: f.who.hi, set: { num: n, ...(f.who.to ? { team: f.who.to } : {}) } }])) }, n))) : null,
          h('button', { type: 'button', class: 'btn', onclick: blur(() => fine(f)) }, h('kbd', {}, '0'), 'The file is right'),
          h('button', { type: 'button', class: 'btn quiet', 'aria-expanded': String(own), onclick: blur(() => { own = !own; picked = own ? f.hi : null; paint(); }) }, h('kbd', {}, 'E'), own ? 'Close' : 'Something else')),
      ]);
      acts = keys;
    }
    let acts = [];
    /* Any touch of the rally, changed by hand. */
    function hand(f, H) {
      const x = H[picked];
      if (!x) return null;
      const p = pack();
      const six = ((p.rallies[f.ri].six || {})[x.team] || []).filter(Boolean);
      const lib = Object.entries(p.teams[x.team].players).filter(([, q]) => q.libero).map(([n]) => n);
      const nums = [...new Set([...(six.length ? [...six, ...lib] : team[x.team].roster.map((r) => r.num)), x.num])].filter(Boolean).sort((a, b) => a - b);
      const attack = x.skill === 'A' && store.attacksOf(id).find((a) => a.rally && a.rally[0] === f.ri && a.rally[1] === picked);
      return h('div', { class: 'ck-hand' }, h('p', { class: 'small muted' }, 'Pick a touch above, then what it should be.'),
        h('div', { class: 'ck-row' }, h('span', {}, 'Who'), h('div', { class: 'chips' }, nums.map((n) => h('button', { type: 'button', class: `chip num${n === x.num ? ' on' : ''}`, 'aria-pressed': String(n === x.num), onclick: () => n !== x.num && change(f, [{ hi: picked, set: { num: n } }]) }, n)))),
        h('div', { class: 'ck-row' }, h('span', {}, 'Result'), h('div', { class: 'chips' }, C.GRADES[x.skill].map(([g, t]) => h('button', { type: 'button', class: `chip${g === x.grade ? ' on' : ''}`, 'aria-pressed': String(g === x.grade), onclick: () => g !== x.grade && change(f, [{ hi: picked, set: { grade: g } }]) }, t)))),
        x.skill === 'A' && attack ? h('div', { class: 'ck-row' }, h('span', {}, 'Set'), h('div', { class: 'chips' }, store.settings().setTypes.map((t) => h('button', { type: 'button', class: `chip${t.id === attack.type ? ' on' : ''}`, 'aria-pressed': String(t.id === attack.type), title: t.name, onclick: () => t.id !== attack.type && change(f, [{ hi: picked, set: { type: t.id } }], { say: `#${x.num}'s set, from ${attack.type} to ${t.id}` }) }, t.id)))) : null,
        x.skill === 'S' ? null : h('button', { type: 'button', class: 'btn small', onclick: () => change(f, [{ drop: [picked] }]) }, `Take this ${C.WORD[x.skill]} out`));
    }
    function empty() {
      return h('div', { class: 'blank-state' }, h('h2', {}, past.length ? 'Every question is answered' : 'Nothing looks wrong'), h('p', {}, `${pack().rallies.length} rallies checked. ${past.length ? 'The reports use your answers now, and importing this file again keeps them.' : 'Results, winners, players and line-ups fit together all the way through.'} The check reads the codes, not the film, so a mistake that still makes sense gets past it.`),
        h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/film' }, 'Back to matches'), past.length ? h('button', { type: 'button', class: 'btn', onclick: undo }, 'Undo the last one') : null));
    }

    function key(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, dialog, .menu')) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); return undo(); }
      if (!now) return;
      const run = { ' ': () => player.toggle(), ',': () => player.step(-1), '.': () => player.step(1), arrowleft: () => player.skip(-1), arrowright: () => player.skip(1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1), n: () => move(1), p: () => move(-1), 0: () => fine(now), e: () => { own = !own; picked = own ? now.hi : null; paint(); } }[k] || (/^[1-9]$/.test(k) && acts[k - 1]);
      if (run) { if (e.target.closest('button') && k === ' ') return; e.preventDefault(); run(); }
    }
    document.addEventListener('keydown', key);
    paint();
    cue(false);
    return () => { document.removeEventListener('keydown', key); player.destroy(); };
  };
})();
