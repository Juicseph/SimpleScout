/* Wristbands: the calls, a card that fits the window of a wrist coach, and the coach's own sheet to call from. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const C = VB.cards;
  const M = VB.matchup;
  const S = VB.stats;
  const T = VB.touches;
  const KEEP = 'cards';
  const NAME = { serve: 'Serve', play: 'Play', other: 'Other' };

  // How wide a line of the card's type is, in ems.
  let pen = null;
  function wide(text) {
    if (!pen) pen = document.createElement('canvas').getContext('2d');
    pen.font = `700 100px ${getComputedStyle(document.documentElement).getPropertyValue('--head')}`;
    return pen.measureText(text).width / 100;
  }
  // Their half as the server sees it, net at the bottom.
  const court = (at) => s('svg', { viewBox: '-0.6 -0.6 10.2 10.2', class: 'wc-art', 'aria-hidden': 'true' }, s('path', { d: 'M0 9V0H9V9', class: 'wc-line' }), s('path', { d: 'M-.6 9H9.6', class: 'wc-net' }), s('circle', { cx: Math.max(1, Math.min(8, at[0])), cy: 9 - Math.max(1.2, Math.min(8, at[1])), r: 1.75, class: 'wc-dot' }));

  // One window of the band. Sizes hang on --u, an inch: bigger on screen, real on paper.
  function windowOf(cells, L, size, title) {
    return h('div', { class: 'wc', style: `--w:${size.w};--h:${size.h};--pt:${L.pt};--rows:${L.rows};--cols:${L.cols}` },
      h('div', { class: 'wc-top' }, h('b', {}, title), h('span', {}, 'Side Out')),
      h('ol', { class: 'wc-calls' }, cells.map((c) => h('li', { class: c.kind }, h('b', {}, String(c.n)), c.at ? court(c.at) : null, h('span', {}, c.say)))));
  }

  VB.views.cards = function cards(root) {
    const P = VB.views.plan;
    const ws = VB.app.ws().id;
    const teams = P.teams();
    if (!teams.length) return root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Wristbands')), h('div', { class: 'blank-state' }, h('h2', {}, 'Add a match first'), h('p', {}, 'The cards are filled from your film and your playbook, and a team comes with its first match.')));
    const pair = (store.kv.matchup || {})[ws] || {};
    const us = P.home(teams);
    const them = teams.find((t) => t.id === pair.them && t !== us) || P.met(us, teams) || null;
    const pick = async (patch) => { await store.setKV('matchup', { ...(store.kv.matchup || {}), [ws]: { us: us.id, them: them && them.id, ...patch } }); VB.app.render(); };
    const picker = (label, value, no, on) => VB.teams.choose(teams.filter((t) => t !== no), value.id, on, { 'aria-label': label });
    VB.app.wear(root, us, them);
    root.append(h('div', { class: 'page-head' }, VB.teams.watermark(us), h('div', {}, VB.teams.tile(us), h('h1', {}, 'Wristbands'), picker('Your team', us, null, (id) => pick({ us: id, them: them && id === them.id ? us.id : them && them.id }))),
      them ? h('div', {}, VB.teams.tile(them), h('span', {}, 'against'), picker('Their team', them, us, (id) => pick({ them: id }))) : null));

    /* ---------- what the film and the playbook have ---------- */
    const passes = them ? T.passes(VB.app.touchesOf(them.id).filter((r) => r.teamId === them.id)) : [];
    const passers = passes.length ? M.passers(passes) : null;
    const theirRows = them ? VB.app.rowsOf(them.id) : [];
    const plays = (store.kv.plays || []).filter((p) => VB.plays.valid(p) && p.teamId === us.id);
    const sets = M.plays(VB.app.rowsOf(us.id)).list.filter((p) => p.n >= 2 && p.type !== 'Other' && p.type !== 'Dump');
    const key = `${us.id}|${them ? them.id : ''}`;
    const all = store.kv[KEEP] || {};
    const saved = (all.pairs || {})[key];
    const fresh = () => ({ calls: C.suggest({ passers, plays, sets }) });
    let deck = C.valid(saved) ? JSON.parse(JSON.stringify(saved)) : fresh();
    let look = { size: 'm', w: 4.25, h: 2.5, windows: 1, copies: 8, ...(all.look || {}) };
    let undo = null;
    const size = () => (look.size === 'own' ? { w: look.w, h: look.h } : C.SIZES.find((x) => x.id === look.size) || C.SIZES[1]);
    const write = () => store.setKV(KEEP, { ...(store.kv[KEEP] || {}), pairs: { ...((store.kv[KEEP] || {}).pairs || {}), [key]: deck }, look });
    const change = (calls, said) => { const was = deck.calls; undo = () => { deck = { ...deck, calls: was }; write(); VB.stay.during(paint); }; deck = { ...deck, calls }; write(); VB.stay.during(paint); if (said) ui.toast(said, { label: 'Undo', run: () => undo && undo() }); };
    const restyle = (patch) => { look = { ...look, ...patch }; write(); VB.stay.during(paint); };
    const title = them ? `${us.name} v ${them.name}` : us.name;
    const same = (c, x) => c.src === x.src;
    const toggle = (x) => { const on = deck.calls.find((c) => same(c, x)); if (!on && deck.calls.length >= C.MOST) return ui.toast(`A card takes ${C.MOST} calls at most.`); change(on ? deck.calls.filter((c) => c !== on) : C.add(deck.calls, { ...x, id: store.uid() })); };
    const passed = (num) => passers && passers.list.find((p) => p.num === num);

    const band = h('div', { class: 'wb-band' });
    const note = h('p', { class: 'wb-note' });
    const list = h('div', { class: 'wb-list' });
    const adds = h('div', { class: 'wb-adds' });
    const tools = h('div', { class: 'wb-tools' });
    const paper = h('div', { class: 'wb-paper', 'aria-hidden': 'true' });

    function paint() {
      const keep = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.k : null;
      const z = size();
      const L = C.layout(deck.calls, { ...z, windows: look.windows }, wide);
      const cards = () => L.cells.map((cells, i) => windowOf(cells, L, z, title + (L.cells.length > 1 ? `, ${i + 1} of ${L.cells.length}` : '')));
      band.replaceChildren(...(deck.calls.length ? cards() : [h('p', {}, 'Nothing on the card yet. Add calls below.')]));
      note.className = 'wb-note' + (L.small ? ' bad' : '');
      note.textContent = !deck.calls.length ? '' : `${ui.count(deck.calls.length, 'call')}, ${z.w} by ${z.h} inches, letters ${L.pt} points high.${L.small ? ' That is hard to read on a wrist. Take some calls off, use more windows, or a bigger card.' : ''}`;

      ui.swap(tools,
        h('div', { class: 'wb-row' }, h('span', { class: 'mu-q' }, 'Card size'), ui.segmented(C.SIZES.map((x) => ({ value: x.id, label: x.name })), look.size, (v) => restyle({ size: v }), 'Card size'),
          look.size === 'own' ? h('span', { class: 'wb-own' }, inches('Width', 'w', 2, 8), h('span', {}, 'by'), inches('Height', 'h', 1, 5), h('span', {}, 'inches')) : null),
        h('div', { class: 'wb-row' }, h('span', { class: 'mu-q' }, 'Windows'), ui.segmented([1, 2, 3].map((n) => ({ value: n, label: String(n) })), look.windows, (v) => restyle({ windows: +v }), 'Windows on the band'),
          h('span', { class: 'mu-q' }, 'Copies'), h('input', { type: 'number', min: 1, max: 30, value: look.copies, 'aria-label': 'Copies', 'data-k': 'copies', onchange: (e) => restyle({ copies: Math.max(1, Math.min(30, Math.round(+e.target.value) || 1)) }) })));

      const row = (c) => {
        const [from, a, b] = c.src.split('|');
        const p = from === 'pass' ? passed(a) : null;
        const play = from === 'play' && plays.find((x) => x.id === a);
        const mine = from === 'set' && sets.find((x) => x.num === a && x.type === b);
        return h('tr', { class: c.kind },
          h('td', {}, h('input', { class: 'wb-n', inputmode: 'numeric', maxlength: 2, value: String(c.n), 'aria-label': `Number for ${c.say}`, 'data-k': 'n' + c.id, onfocus: (e) => e.target.select(), onchange: (e) => { const n = +e.target.value; const next = C.renumber(deck.calls, c.id, n); if (next === deck.calls) return paint(); change(next); } })),
          h('td', {}, h('input', { class: 'wb-say', maxlength: C.LONG, value: c.say, 'aria-label': `Words for ${c.n}`, 'data-k': 's' + c.id, onchange: (e) => { const say = e.target.value.trim(); if (!say) return paint(); change(deck.calls.map((x) => (x === c ? { ...x, say } : x))); } })),
          h('td', { class: 'wb-why' }, p ? ui.clickable(h('span', { class: 'mu-link' }, `passes ${p.raw.toFixed(2)} on ${p.n}`), null, () => VB.watch(p.rows, `${them.name} #${a} passing`))
            : play ? h('button', { type: 'button', class: 'linkbtn', onclick: () => P.watch(play, P.facts(us)) }, 'See it in 3D')
              : mine ? ui.clickable(h('span', { class: 'mu-link' }, `${ui.count(mine.kills, 'kill')} on ${mine.n}`), null, () => VB.watch(mine.rows, `${us.name} #${a}, ${VB.plays.setName(b)}`)) : NAME[c.kind]),
          h('td', {}, h('button', { type: 'button', class: 'btn quiet icon-only small', 'aria-label': `Take ${c.say} off`, onclick: () => change(deck.calls.filter((x) => x !== c), `${c.say} is off the card`) }, ui.icon('x', 14))));
      };
      list.replaceChildren(h('div', { class: 'sec-head' }, h('h2', {}, 'On the card'), h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn small', onclick: () => change(C.mixed(deck.calls), 'New numbers. Print the cards again.') }, 'Mix up the numbers'),
        h('button', { type: 'button', class: 'btn small', onclick: () => change(C.inOrder(deck.calls), 'Numbered in order') }, 'Number in order')),
      h('table', { class: 'plain' }, h('thead', {}, h('tr', {}, ['Number', 'What it says', 'Behind it', ''].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, deck.calls.slice().sort((a, b) => a.n - b.n).map(row))),
      h('p', { class: 'muted small' }, 'Type over a number or the words to change them. Mix the numbers up between matches, or between sets, and the other bench cannot learn them.'),
      h('button', { type: 'button', class: 'linkbtn', onclick: () => change(fresh().calls, 'Filled again from your film and playbook') }, 'Start over from film and playbook'));

      const chip = (x, label, sub) => { const on = deck.calls.some((c) => same(c, x)); return h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), 'data-k': x.src, onclick: () => toggle(x) }, label, sub ? h('small', {}, sub) : null); };
      const targets = passers ? [...new Map(M.ORDER.map((r) => C.target(passers, r)).filter(Boolean).map((t) => [t.say, t])).values()] : [];
      const others = passers ? passers.list.filter((p) => p.n >= 5 && !targets.some((t) => t.src.split('|')[1] === p.num)).map((p) => C.passer(p.num)) : [];
      const zone = (q) => { const x = C.zone(q.z); const on = deck.calls.some((c) => same(c, x)); return h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), 'aria-label': q.say, 'data-k': 'z' + q.z, onclick: () => toggle(x) }, String(q.z)); };
      const word = h('input', { maxlength: C.LONG, placeholder: 'Double the left side', 'aria-label': 'Your own call', 'data-k': 'own' });
      const kind = ui.select(C.KINDS.map((k) => ({ value: k, label: NAME[k] })), 'other', () => {}, { 'aria-label': 'Kind of call' });
      ui.swap(adds, h('h2', {}, 'Add calls'),
        h('section', {}, h('h3', {}, 'Serve targets'), h('div', { class: 'wb-serves' },
          h('div', { class: 'wb-zones', role: 'group', 'aria-label': 'Zones as your server sees them' }, C.ZONES.map(zone), h('i', {}, 'net')),
          h('div', {}, targets.length || others.length ? [h('p', { class: 'muted small' }, `The passers of ${them.name}, the weakest in each rotation first`), h('div', { class: 'chips' }, [...targets, ...others].map((x) => { const p = passed(x.src.split('|')[1]); return chip(x, x.say, p.raw.toFixed(2)); }))]
            : h('p', { class: 'muted small' }, 'Passers come up here with a match of theirs that has a .dvw file or was charted touch by touch.')))),
        h('section', {}, h('h3', {}, 'Plays'), plays.length ? h('div', { class: 'chips' }, plays.map((p) => chip(C.play(p), p.name))) : h('p', { class: 'muted small' }, 'Nothing in your playbook yet. ', h('a', { href: '#/playbook' }, 'Draw up a play')),
          sets.length ? [h('p', { class: 'muted small' }, 'Sets your hitters get most on the first ball'), h('div', { class: 'chips' }, sets.slice(0, 10).map((p) => chip(C.set(p), C.set(p).say, String(p.n))))] : null),
        h('section', {}, h('h3', {}, 'Your own'), h('form', { class: 'wb-form', onsubmit: (e) => { e.preventDefault(); const say = word.value.trim(); if (!say) return; const x = C.own(kind.value, say); if (deck.calls.some((c) => same(c, x))) return ui.toast('That call is on the card already.'); toggle(x); root.querySelector('[data-k=own]').focus(); } }, word, kind, h('button', { type: 'submit', class: 'btn' }, 'Add'))));

      paper.replaceChildren(h('div', { class: 'wb-cards' }, deck.calls.length ? Array.from({ length: look.copies }, () => h('div', { class: 'wb-cut' }, cards())) : []), sheet());
      if (keep) { const el = root.querySelector(`[data-k="${CSS.escape(keep)}"]`); if (el) el.focus({ preventScroll: true }); }
    }
    const inches = (label, k, a, b) => h('input', { type: 'number', min: a, max: b, step: 0.05, value: look[k], 'aria-label': `${label} in inches`, 'data-k': k, onchange: (e) => restyle({ [k]: Math.max(a, Math.min(b, Math.round((+e.target.value || look[k]) * 100) / 100)) }) });

    // For the bench: looked up by what is wanted, and by their rotation.
    function sheet() {
      const group = (k, name) => { const cs = deck.calls.filter((c) => c.kind === k).sort((a, b) => a.say.localeCompare(b.say, 'en', { numeric: true })); return cs.length ? h('section', {}, h('h3', {}, name), h('ul', {}, cs.map((c) => h('li', {}, h('b', {}, String(c.n)), h('span', {}, c.say))))) : null; };
      const turns = passers ? M.ORDER.map((rot) => {
        const t = C.target(passers, rot);
        const c = t && (deck.calls.find((x) => same(x, t)) || deck.calls.find((x) => x.src.startsWith(`pass|${t.src.split('|')[1]}|`)));
        const p = t && passed(t.src.split('|')[1]);
        const [first] = M.plays(theirRows, { rot }).list;
        return h('tr', {}, h('th', { scope: 'row' }, `Rotation ${rot}`), h('td', {}, c ? h('b', {}, String(c.n)) : ''), h('td', {}, t ? `${t.say}, passes ${p.raw.toFixed(2)} on ${p.n}` : ''), h('td', {}, first ? `#${first.num} ${VB.plays.setName(first.type)}, ${first.n} times` : ''));
      }) : null;
      return h('div', { class: 'wb-sheet' }, h('h1', {}, 'Call sheet'), h('p', {}, title), h('div', { class: 'wb-groups' }, group('serve', 'Serves'), group('play', 'Plays'), group('other', 'Other')),
        turns ? h('table', {}, h('caption', {}, `When you serve, by the rotation ${them.name} is in`), h('thead', {}, h('tr', {}, ['', 'Call', 'Weakest passer there', 'What they run first'].map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, turns)) : null,
        turns ? h('p', { class: 'wb-fine' }, 'Passes are out of 3 and come from your film. With few passes, or two passers close together, treat this as a place to look.') : null);
    }
    // What is printed is kept, so a new match of film cannot change what a number means on cards already cut.
    const print = async (what) => { await write(); paper.dataset.print = what; window.print(); };

    root.append(h('p', { class: 'lede' }, 'Number your serve targets and plays, print the cards, and slide them into the wristbands. You call the number.'),
      h('section', { class: 'wb-top' }, band, note, h('div', { class: 'wb-under' }, tools, h('div', { class: 'wb-print' }, h('button', { type: 'button', class: 'btn primary', onclick: () => print('cards') }, 'Print the cards'), h('button', { type: 'button', class: 'btn', onclick: () => print('sheet') }, 'Print your call sheet'))),
        h('p', { class: 'muted small' }, 'Measure the clear window of your wristband before printing, because makers differ. Print at 100% size, not “fit to page”.')),
      h('div', { class: 'wb-main' }, list, adds), paper);
    paint();
    if (document.fonts) document.fonts.ready.then(() => root.isConnected && paint());
  };
})();
