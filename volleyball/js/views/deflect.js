/* Where block touches go: a section of the Block tab of Block and dig, and the screen for marking on film where one came down. */
(function () {
  const VB = window.VB;
  const { h, s, ui, court, store } = VB;
  const S = VB.stats;
  const D = VB.deflect;
  const T = VB.touches;
  const MARK = { kept: 'dug', beaten: 'kill', covered: 'blocked' };
  const pct = (a, b) => (b.length ? S.pct(a.length / b.length) : '–');
  let front = '';

  // blocks: every block touch of this team, from `VB.touches.blocks`. again: draws the page once more, after new marks.
  VB.views.blockTouches = function blockTouches({ blocks, team, play, again, minN }) {
    const saved = new Map(); // attacks by match and place in the rally
    for (const m of new Set(blocks.map((r) => r.m))) for (const a of store.attacksOf(m.id)) if (a.rally) saved.set(`${m.id}:${a.rally.join(':')}`, a);
    const all = D.list(blocks, (r) => saved.get(`${r.m.id}:${r.ri}:${r.hi - 1}`));
    if (all.length < 3) return null;
    const rows = all.filter((r) => !front || r.front === front);
    const by = (rs, fate) => rs.filter((r) => r.fate === fate);
    const known = rows.filter((r) => r.spot);
    const lost = by(all, 'beaten');
    const blind = lost.filter((r) => !r.spot);
    const can = lost.filter((r) => r.attack && r.a.videoId && (!r.spot || r.how === 'film'));
    const off = all.filter((r) => r.off != null && r.fate === 'kept').map((r) => r.off);

    const own = known.filter((r) => r.zone);
    const zones = D.ZONES.map((z) => ({ ...z, rows: own.filter((r) => r.zone === z.id) })).filter((z) => z.rows.length);
    const upIn = (rs) => by(rs, 'kept');
    const wall = D.FRONTS.map((f) => ({ ...f, touches: blocks.filter((r) => D.frontOf(r.hit.at) === f.id) })).filter((f) => f.touches.length);
    const fateCell = (rs, fate, say) => { const hit = by(rs, fate); return { text: `${hit.length} (${pct(hit, rs)})`, rows: hit, say }; };
    const lostCell = (f) => { const rest = blocks.filter((r) => D.frontOf(r.hit.at) && D.frontOf(r.hit.at) !== f.id); return { ...fateCell(f.touches, 'beaten', 'lost'), tone: VB.tone.versus(by(f.touches, 'beaten').length, f.touches.length, by(rest, 'beaten').length, rest.length, true) }; };
    return h('section', { class: 'offblock' },
      h('div', { class: 'sec-head' }, h('h2', {}, 'Where block touches go'), ui.segmented([{ value: '', label: 'All' }, ...D.FRONTS.map((f) => ({ value: f.id, label: f.label }))], front, (v) => { front = v; again(); }, 'Where the block was'),
        can.length ? h('button', { type: 'button', class: 'btn small no-print', onclick: () => VB.markSpots(can, { title: team.name, closed: again }) }, blind.length ? 'Mark the rest on film' : 'Change the marks') : null),
      h('div', { class: 'maps' },
        h('div', {}, known.length ? map(known, play) : h('p', { class: 'blank-line' }, 'No block touches from there with a spot.'),
          VB.views.markKey([['dug', 'Kept up'], ['kill', 'Lost the point'], ['blocked', 'Back to the hitters']]),
          h('p', { class: 'muted small' }, 'Their own court with the net near the top. Each line runs from the block to where the ball was played or came down. Stuffs are left out.')),
        h('div', {},
          h('p', {}, `${ui.count(all.length, 'touch', 'touches')} that were not a stuff: ${by(all, 'kept').length} kept up, ${lost.length} lost, ${by(all, 'covered').length} back to the hitters.`,
            off.length >= 5 ? ` The ones kept up were dug about ${Math.round(T.quantile(off, 0.5) * 3.281)} feet from where the swing was headed.` : ''),
          blind.length ? h('p', { class: 'note-line' }, h('b', {}, `${blind.length} of the ${lost.length} lost ones are not on the map. `), 'Nobody touched them after the block, and the stats file only says where the swing was headed. Mark them on film, one click each, to see where a digger was missing.') : null,
          zones.length ? VB.views.sheet('Where it came down', ['Touches', 'Kept up', 'Lost'], zones.map((z) => ({ label: z.label, plain: true, n: z.rows.length, rows: z.rows, cells: [String(z.rows.length), { text: blind.length ? String(upIn(z.rows).length) : `${upIn(z.rows).length} (${pct(upIn(z.rows), z.rows)})`, rows: upIn(z.rows), say: 'kept up' }, { text: String(by(z.rows, 'beaten').length), rows: by(z.rows, 'beaten'), say: 'lost' }] })), play, 4) : null,
          VB.views.sheet('Where the block was', ['Touches', 'Stuffs', 'Kept up', 'Back', 'Lost'], wall.map((f) => ({ label: f.label, plain: true, n: f.touches.length, rows: f.touches, cells: [String(f.touches.length), fateCell(f.touches, 'stuff', 'stuffs'), fateCell(f.touches, 'kept', 'kept up'), fateCell(f.touches, 'covered', 'back to the hitters'), lostCell(f)] })), play, minN), VB.views.toneKey('the other two spots'),
          h('p', { class: 'muted small' }, 'Left and right are the blockers’ own, facing the net.'))));
  };

  function map(rows, play) {
    const ct = court.make({ dir: 'down', px: 420, view: { x0: -2.6, x1: 11.6, y0: -4.4, y1: 11.4 }, label: 'Where the ball went off the block' });
    const g = s('g', { class: 'serves' });
    const at = (p) => ct.at([Math.max(-2.3, Math.min(11.3, p[0])), Math.max(-4.1, Math.min(11.1, p[1]))]);
    for (const r of rows) {
      const [a, b] = [at(T.flip(r.hit.at || [r.spot[0], -0.5])), at(T.flip(r.spot))];
      const el = s('g', { class: 'serve off-' + r.fate }, s('path', { d: `M${a.join(' ')}L${b.join(' ')}`, class: 'serve-hit' }), s('path', { d: `M${a.join(' ')}L${b.join(' ')}`, class: 'serve-line' }), s('circle', { cx: b[0], cy: b[1], r: 9, fill: 'transparent' }), court.landMark(b, MARK[r.fate], 4.6));
      const say = `${r.num ? `#${r.num}` : 'Block'}, ${D.FATES.find((f) => f.id === r.fate).label.toLowerCase()}`;
      ui.tip(el, () => [h('strong', {}, say), h('div', {}, `Set ${r.set}, ${r.own}–${r.opp}${r.how === 'film' ? ', marked on film' : ''}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      g.append(ui.clickable(el, `Watch: ${say}`, () => play([r], say)));
    }
    ct.svg.append(g);
    return ct.svg;
  }

  /*
   * One click for each ball: the clip loops slowly beside a court turned the way the film looks at it, and a click on the court says
   * where the ball came down. rows: from `deflect.list`, with their attacks.
   */
  VB.markSpots = function markSpots(rows, { title, closed }) {
    let i = Math.max(0, rows.findIndex((r) => !r.attack.offBlock));
    let changed = false;
    const player = VB.Player({ scope: 'clip', bare: true, modes: [{ value: 'loop', label: 'Loop' }], onprev: () => open(i - 1), onnext: () => open(i + 1) });
    const side = h('div', { class: 'spot-side' });
    const count = h('span', { class: 'muted' });
    const done = () => rows.filter((r) => r.attack.offBlock).length;
    const keep = (p) => {
      const a = rows[i].attack;
      if (p) a.offBlock = p; else delete a.offBlock;
      changed = true;
      if (store.data.attacks.get(a.id) === a) store.put('attacks', a);
    };
    function paint() {
      const r = rows[i];
      const a = r.attack;
      const ct = court.make({ dir: VB.geo.DIR[a.from] || 'up', px: 340, view: { x0: -3.6, x1: 12.6, y0: -4.6, y1: 13 }, label: 'Click where the ball came down' });
      const m = r.prev.hit.mid || (r.hit.at && T.flip(r.hit.at));
      if (m) { const q = ct.at(m); ct.svg.append(s('circle', { cx: q[0], cy: q[1], r: 5, class: 'block-at' })); }
      if (a.offBlock) ct.svg.append(court.landMark(ct.at(a.offBlock), 'kill', 5.5));
      ct.svg.classList.add('to-click');
      ct.svg.addEventListener('click', (e) => { keep(ct.toCourt(e).map((v) => Math.round(v * 100) / 100)); const n = rows.findIndex((x, k) => k > i && !x.attack.offBlock); if (n >= 0) open(n); else { paint(); ui.toast(done() === rows.length ? 'All of them are marked.' : 'That was the last one after this. Some before it are not marked.'); } });
      count.textContent = `${done()} of ${rows.length} marked`;
      ui.swap(side, h('strong', {}, `Off #${r.num || '?'}, set ${r.set}, ${r.own}–${r.opp}`), h('p', { class: 'muted' }, 'Click the court where the ball came down, off the court too. The dot at the net is the block. The court is turned the way the film looks at it.'), ct.svg,
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn dark', onclick: () => open(i + 1) }, 'Skip'), a.offBlock ? h('button', { type: 'button', class: 'btn dark', onclick: () => { keep(null); paint(); } }, 'Clear this one') : null));
    }
    function open(n) {
      i = (n + rows.length) % rows.length;
      paint();
      const { attack: a, m } = rows[i];
      const t = a.t + (a.contactFix || 0);
      const c = VB.clipOf({ a, m });
      player.cue({ match: c.match, video: c.video, start: Math.max(0, t - 1), end: t + 2.2 });
      return true;
    }
    const root = h('dialog', { class: 'watch spotting', 'aria-label': 'Where block touches came down' },
      h('div', { class: 'watch-head' }, h('h2', {}, `Where block touches came down, ${title}`), count, h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Close', onclick: () => close() }, ui.icon('x'))),
      h('div', { class: 'watch-body' }, player.el, side));
    function onKey(e) {
      if ([...document.querySelectorAll('dialog[open]')].pop() !== root || e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(INPUT|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range') return;
      if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
      const f = { ' ': () => player.toggle(), ',': () => player.step(-1), '.': () => player.step(1), ArrowLeft: () => player.skip(-0.5), ArrowRight: () => player.skip(0.5), ArrowUp: () => open(i - 1), ArrowDown: () => open(i + 1), Enter: () => open(i + 1) }[e.key];
      if (f) { e.preventDefault(); f(); }
    }
    function close() { document.removeEventListener('keydown', onKey); player.destroy(); root.close(); root.remove(); if (closed && changed) closed(); }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.addEventListener('keydown', onKey);
    document.body.append(root);
    root.showModal();
    if (document.activeElement) document.activeElement.blur();
    player.video.muted = true;
    player.nudgeSpeed(-1);
    open(i);
  };
})();
