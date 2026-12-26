/*
 * The set tracker's other pages: the next drill out of the misses, whether every kind of set leaves the hands from the same spot, the first 20
 * sets against the last 20, and the record board. The maths is in js/core/aimlog.js.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui } = VB;
  const A = VB.aim;
  const L = VB.aimlog;
  const S = VB.stats;
  const day = (t) => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  const FT = A.FT;
  const MPH = 2.23694;
  const upper = (t) => t[0].toUpperCase() + t.slice(1);
  const list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
  const table = (heads, lines, cls = '') => h('div', { class: 'tablewrap' }, h('table', { class: 'plain ' + cls }, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, lines)));
  const bySetter = (rows) => [...S.groupBy(rows, (r) => r.num)].sort((a, b) => b[1].length - a[1].length);
  const who = (num) => VB.aimbook.nameOf(num) || 'No name';
  // A yes or no with its own shape, so it does not hang on the color.
  const verdict = (yes, good, text) => h('span', { class: 'aim-sure ' + (yes ? (good ? 'up' : 'down') : '') }, h('i', { 'aria-hidden': 'true' }, yes ? (good ? '▲' : '▼') : '='), text);

  /* ---------- the next drill ---------- */
  const SIZES = [20, 30, 40, 50];
  let balls = 30;
  // on: { again, lean(rows), film(drill): pick a film for it, live(drill) }
  function next(rows, clips, on) {
    const B = VB.aimbook;
    const people = bySetter(rows).map(([num, rs]) => ({ num, plan: L.next(rs, balls) }));
    const ready = people.filter((p) => p.plan.blocks.length);
    const start = (plans) => { const d = B.drillOf(plans); return h('div', { class: 'aim-row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => on.live(d) }, ui.icon('camera'), 'Count it live'), h('button', { type: 'button', class: 'btn', onclick: () => on.film(d) }, 'Use it with a film')); };
    const blocksOf = (l) => Object.fromEntries(l.map((p) => [p.num, p.plan.blocks]));
    const one = ({ num, plan }) => h('section', { class: 'aim-next' }, h('h2', {}, who(num)),
      plan.blocks.length ? [
        h('p', { class: 'aim-say' }, plan.blocks.length > 1 ? `${upper(list(plan.blocks.map((b) => VB.setName(b.type))))} are the ones to work on right now, the weakest first.` : `The ${VB.setName(plan.blocks[0].type)} is the one to work on right now.`),
        table(['Set', 'Balls', 'Make at least', `Last ${plan.n} sets`, 'Usual miss'], plan.blocks.map((b) => h('tr', {}, h('th', { scope: 'row' }, VB.setName(b.type)), h('td', {}, h('strong', { class: 'aim-n-big' }, String(b.n))), h('td', {}, h('strong', { class: 'aim-n-big' }, String(b.goal))), h('td', {}, `${b.made} of ${b.had}, ${S.pct(b.made / b.had)}`), h('td', { class: 'aim-lean' }, on.lean(b.rows) || '–')))),
        start(blocksOf([{ num, plan }]))]
        : h('p', { class: 'muted' }, `At least ${A.FEW} sets of one kind are needed to plan a drill.`),
      plan.blocks.length && plan.few.length ? h('p', { class: 'muted small' }, `Too few to judge: ${plan.few.map((k) => `${VB.setName(k.type)} (${k.n})`).join(', ')}. Set ${A.FEW} or more of a kind and it can go into the plan.`) : null);
    const made = clips.filter((c) => c.plan && c.read).sort((a, b) => b.at - a.at).slice(0, 12);
    return h('div', {}, h('div', { class: 'aim-row aim-size' }, h('span', { class: 'mini-label' }, 'Balls each'), ui.segmented(SIZES.map((n) => ({ value: n, label: String(n) })), balls, (n) => { balls = n; on.again(); }, 'Balls each')),
      people.map(one),
      ready.length > 1 ? h('section', { class: 'aim-next' }, h('h2', {}, 'All of them in one drill'), h('p', { class: 'aim-say' }, `They take turns, ${B.EVERY} balls at a time, and the scoreboard shows what is left for whoever is up.`), start(blocksOf(ready))) : null,
      made.length ? h('section', {}, h('h2', {}, 'Drills done'), table(['Setter', 'When', 'Goals', ''], made.flatMap((c) => { const rs = B.rowsOf(c); return Object.entries(c.plan).map(([num, l]) => { const mine = rs.filter((r) => r.num === num); return h('tr', {}, h('th', { scope: 'row' }, who(num)), h('td', {}, day(c.at)), h('td', { class: 'aim-lean' }, L.progress(mine, l).list.map((b) => h('span', { class: 'aim-goal' }, verdict(b.over || b.met, b.met, `${VB.setName(b.type)}: ${b.made} of ${b.had}, goal ${b.goal} of ${b.n}`)))), h('td', {}, h('button', { type: 'button', class: 'btn small', onclick: () => on.open(c) }, 'Watch'))); }); }))) : null,
      h('p', { class: 'muted small aim-foot-note' }, `It looks at the last ${L.LATEST} sets of each setter. Kinds with few sets are pulled toward the setter’s overall share, so a bad start with one kind does not take over the plan. The goal is one step up from where they are, about 10 points.`));
  }

  /* ---------- same release ---------- */
  const SIDES = { x: { less: 'further left', more: 'further right', title: 'Along the net', lo: 'Left', hi: 'Right' }, d: { less: 'closer to the net', more: 'further off the net', title: 'Off the net', lo: 'Closer to the net', hi: 'Further off' } };
  function release(rows, go) {
    const people = bySetter(rows.filter((r) => r.set.p));
    if (!people.length) return h('p', { class: 'muted' }, 'No sets with a path yet.');
    return h('div', {}, people.map(([num, rs]) => hands(num, rs, go)),
      h('p', { class: 'muted small aim-foot-note' }, 'This goes by where the ball is as it leaves the hands. It does not see the body or the arms, so look at those side by side. It also leaves out how high the ball is let go, because pictures are too far apart in time to tell. Give every kind of set the same toss or pass, or the difference may be the pass.'));
  }
  function hands(num, rows, go) {
    const { spots, axes } = L.release(rows);
    const enough = [...S.groupBy(spots, (o) => o.type).values()].filter((l) => l.length >= A.FEW).length > 1;
    const known = ['d', 'x'].filter((k) => axes[k] && axes[k].see != null);
    const tells = known.flatMap((k) => axes[k].tells.map((t) => ({ ...t, k })));
    const say = (t) => `The ${VB.setName(t.type)} leaves the hands ${A.inches(t.by)} ${SIDES[t.k][t.by < 0 ? 'less' : 'more']} than the ${t.vs.length > 1 ? 'others' : VB.setName(t.vs[0])}.`;
    const kinds = [...new Set(spots.map((o) => o.type))];
    const far = known.length === 1 ? (known[0] === 'd' ? 'This film is from beside the net, so left or right along the net cannot be judged from it. Film from the end line too for that.' : 'This film is from the end line, so closer to the net or further off cannot be judged from it. Film from beside the net too for that.') : '';
    return h('section', { class: 'aim-hands' }, h('h2', {}, who(num)),
      !enough ? h('p', { class: 'aim-say' }, `Two kinds of set are needed, with ${A.FEW} or more of each in the same clip.`)
        : !known.length ? h('p', { class: 'aim-say' }, 'The two kinds were never in the same clip, so there is nothing fair to compare.')
          : h('div', { class: 'aim-tell' + (tells.length ? ' yes' : '') }, h('strong', {}, tells.length ? 'There is a tell' : 'No tell found'), h('p', {}, tells.length ? tells.map(say).join(' ') + ' A blocker can learn that.' : `Every kind leaves the hands from the same spot, as far as this film can show. A gap of ${A.inches(Math.max(...known.map((k) => axes[k].see)))} or more would have stood out.`), far ? h('p', { class: 'small' }, far) : null),
      kinds.length > 1 ? h('div', { class: 'aim-row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => VB.aimhands(rows) }, ui.icon('play'), 'See the releases side by side')) : null,
      enough ? known.map((k) => strips(spots, axes[k], k, go)) : null);
  }
  // One line per kind of set with a dot for each ball, as far off the usual spot of its clip as it was.
  function strips(spots, axis, k, go) {
    const good = spots.filter((o) => o.clear[k]);
    const off = new Map();
    for (const l of S.groupBy(good, (o) => o.clip).values()) { const m = [...S.groupBy(l, (o) => o.type).values()].map((q) => q.reduce((n, o) => n + o[k], 0) / q.length); const usual = m.reduce((a, b) => a + b, 0) / m.length; for (const o of l) off.set(o, o[k] - usual); }
    const reach = Math.max(1, Math.ceil(Math.max(...[...off.values()].map(Math.abs)) / FT)) * FT;
    const x = (v) => ((v / reach + 1) / 2) * 100 + '%';
    const S_ = SIDES[k];
    const marks = []; for (let f = -reach / FT; f <= reach / FT; f++) marks.push(f);
    return h('div', { class: 'aim-strips' }, h('h3', {}, S_.title),
      axis.kinds.map(({ type, n }) => {
        const mine = good.filter((o) => o.type === type);
        const t = axis.tells.find((q) => q.type === type);
        const mean = mine.reduce((q, o) => q + off.get(o), 0) / mine.length;
        return h('div', { class: 'aim-srow' + (t ? ' stands' : '') }, h('span', { class: 'aim-sname' }, h('b', {}, VB.setName(type)), h('small', {}, t ? `${A.inches(t.by)} ${S_[t.by < 0 ? 'less' : 'more']}` : n < A.FEW ? `${ui.count(n, 'set')}, too few` : ui.count(n, 'set'))),
          h('div', { class: 'aim-track' }, marks.map((f) => h('i', { class: 'aim-tickline' + (f ? '' : ' mid'), style: { left: x(f * FT) } })), h('u', { style: { left: x(mean) } }),
            mine.map((o, i) => { const el = h('span', { class: 'aim-spotdot', style: { left: x(off.get(o)), top: 50 + ((i % 3) - 1) * 21 + '%' } }); ui.tip(el, () => [h('strong', {}, VB.setName(type)), h('div', {}, Math.abs(off.get(o)) < 0.013 ? 'On the usual spot' : `${A.inches(off.get(o))} ${S_[off.get(o) < 0 ? 'less' : 'more']} than their usual spot`), h('div', { class: 'tip-dim' }, 'Click to watch')]); return ui.clickable(el, `${VB.setName(type)}, watch`, () => go(o.row)); })));
      }),
      h('div', { class: 'aim-srow' }, h('span'), h('div', { class: 'aim-scale' }, h('span', {}, `← ${S_.lo}`), h('span', {}, `Lines are 1 ft apart`), h('span', {}, `${S_.hi} →`))));
  }

  /* ---------- the start against the end ---------- */
  const signed = (v, a, b) => (Math.abs(v) < 0.013 ? 'even' : `${A.inches(v)} ${v > 0 ? a : b}`);
  function ends(rows, go) {
    const people = bySetter(rows);
    return h('div', {}, people.map(([num, rs]) => tired(num, L.sessions(rs), go)),
      h('p', { class: 'muted small aim-foot-note' }, 'Sets of one setter on one day are one session. The first 20 are compared with the last 20, or the two halves when there are fewer than 40. Each kind of set is only compared with its own kind, so another mix of sets does not look like tired arms. A change can also come from other passes or from warming up.'));
  }
  function tired(num, sessions, go) {
    const f = L.fade(sessions);
    if (!f) { const most = Math.max(...sessions.map((x) => x.rows.length)); return h('section', { class: 'aim-tired' }, h('h2', {}, who(num)), h('p', { class: 'muted' }, `A session needs ${L.MOST} sets or more in a day. The longest so far has ${most}.`)); }
    const { make, off, reach, peak, speed } = f.changes;
    const one = f.parts.length === 1;
    const k = one ? f.k : null;
    const luck = L.luck(f.k, (f.make[0].pct + f.make[1].pct) / 2);
    const gap = f.make[1].make - f.make[0].make;
    const says = [];
    if (peak && peak.real) says.push(`the arc is ${A.inches(peak.by)} ${peak.by < 0 ? 'lower' : 'higher'}`);
    if (speed && speed.real) says.push(`the ball is ${Math.abs(speed.by * MPH).toFixed(1)} mph ${speed.by < 0 ? 'slower' : 'faster'}`);
    if (reach && reach.real) says.push(`sets go ${A.inches(reach.by)} ${reach.by < 0 ? 'shorter' : 'longer'}`);
    if (off && off.real) says.push(`they land ${A.inches(off.by)} ${off.by < 0 ? 'closer to' : 'further from'} the middle of the target`);
    const total = `${f.make[0].make} of ${f.k} in the target at the start, ${f.make[1].make} of ${f.k} at the end.`;
    const row = (label, was, is, change, c, good, note) => h('tr', {}, h('th', { scope: 'row' }, label), h('td', {}, was), h('td', {}, is), h('td', {}, change), h('td', {}, c ? verdict(c.real, good, c.real ? 'More than luck' : note || 'Could be luck') : '–'));
    const [a, b] = one ? [`First ${k}`, `Last ${k}`] : ['Start', 'End'];
    return h('section', { class: 'aim-tired' }, h('h2', {}, who(num)),
      h('p', { class: 'aim-say' }, h('strong', {}, says.length ? `By the end ${list(says)}. ` : 'No sign of tiring. '), total, make && !make.real && gap ? ` That gap could be luck: with this many balls it takes about ${luck} makes to be sure.` : '', one ? '' : ` That is ${ui.count(f.parts.length, 'session')} together.`),
      table(['', a, b, 'Change', 'Is it real?'], [
        row('In the target', S.pct(f.make[0].pct), S.pct(f.make[1].pct), gap ? `${Math.abs(gap)} ${gap < 0 ? 'fewer' : 'more'}` : 'the same', make, make && make.by > 0),
        off ? row('From the middle of the target', A.inches(off.was), A.inches(off.is), signed(off.by, 'further', 'closer'), off, off.by < 0) : null,
        reach ? row('Short or long', signed(reach.was, 'long', 'short'), signed(reach.is, 'long', 'short'), signed(reach.by, 'longer', 'shorter'), reach, reach.by > 0) : null,
        peak ? row('Top of the arc', A.feet(peak.was), A.feet(peak.is), signed(peak.by, 'higher', 'lower'), peak, peak.by > 0) : null,
        speed ? row('Speed off the hands', `${(speed.was * MPH).toFixed(1)} mph`, `${(speed.is * MPH).toFixed(1)} mph`, `${Math.abs(speed.by * MPH).toFixed(1)} mph ${speed.by < 0 ? 'slower' : 'faster'}`, speed, speed.by > 0) : null].filter(Boolean)),
      [...f.parts].reverse().slice(0, 4).map((x) => session(x, go)), h('p', { class: 'muted small' }, `The line is the share of the last ${RUN} in the target. Each bar below is a set: tall is a make, half is close, short is a miss.`));
  }
  const RUN = 10;
  // Ball by ball through one session: the share of the last 10 as a line, and a bar for each set to click on.
  function session(x, go) {
    const { rows, k } = x;
    const n = rows.length;
    const share = rows.map((_, i) => (i + 1 < RUN ? null : A.tally(rows.slice(i + 1 - RUN, i + 1)).pct));
    const pts = share.map((v, i) => (v == null ? null : `${(((i + 0.5) / n) * 100).toFixed(2)} ${((1 - v) * 100).toFixed(2)}`)).filter(Boolean);
    const cols = rows.map((r, i) => { const el = h('span', { class: 'aim-col ' + r.call }, h('i')); ui.tip(el, () => [h('strong', {}, `Set ${i + 1}: ${VB.aimbook.NAMES[r.call]}`), h('div', {}, [VB.setName(r.type), r.call === 'make' ? '' : VB.aimbook.say(r)].filter(Boolean).join(', ')), share[i] == null ? null : h('div', {}, `${Math.round(share[i] * RUN)} of the last ${RUN} in the target`), h('div', { class: 'tip-dim' }, 'Click to watch')]); return ui.clickable(el, `Set ${i + 1}, ${VB.aimbook.NAMES[r.call]}. Watch.`, () => go(r)); });
    return h('div', { class: 'aim-session' }, h('h3', {}, `${day(x.at)}, ${ui.count(n, 'set')}`), h('div', { class: 'aim-run' }, h('div', { class: 'aim-axis', 'aria-hidden': 'true' }, ['100%', '50%', '0%'].map((t) => h('span', {}, t))),
      h('div', { class: 'aim-plot' }, h('div', { class: 'aim-part', style: { left: 0, width: (k / n) * 100 + '%' } }, h('small', {}, `First ${k}`)), h('div', { class: 'aim-part last', style: { right: 0, width: (k / n) * 100 + '%' } }, h('small', {}, `Last ${k}`)),
        s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [0, 50, 100].map((y) => s('line', { x1: 0, x2: 100, y1: y, y2: y, class: 'aim-grid' })), pts.length ? s('path', { d: 'M' + pts.join('L'), class: 'aim-runline' }) : null),
        h('div', { class: 'aim-cols' }, cols))));
  }

  /* ---------- records ---------- */
  // Every round of the challenges in these clips: { clip, g, o, row }.
  const gamesOf = (clips) => clips.filter((c) => c.game).flatMap((c) => { const g = VB.aimbook.gameOf(c); return g.rounds.map((o) => ({ clip: c, g: c.game, o, row: g.rows.find((r) => r.play && r.play.round === o) || g.rows.find((r) => r.play && o.match && r.play.round && r.play.round.match === o.match) })); });
  function records(rows, clips, go, { type, team }) {
    const all = type === 'all';
    const people = L.records(rows, all ? gamesOf(clips) : []);
    const B = VB.aimbook;
    const keys = [...new Map(people.flatMap((p) => [...p.games]).map(([k, x]) => [k, x.g]))].sort((a, b) => Object.keys(A.GAMES).indexOf(a[1].kind) - Object.keys(A.GAMES).indexOf(b[1].kind) || a[1].n - b[1].n);
    const lines = [
      ['Best streak', 'makes in a row', (p) => p.streak, (r) => String(r.value), (r) => r.value],
      [`Best ${L.MOST} in a row`, `makes out of ${L.MOST}`, (p) => p.twenty, (r) => String(r.value), (r) => r.value],
      ['Best session', `${L.TEN} sets or more`, (p) => p.share, (r) => S.pct(r.value), (r) => r.value, (r) => `${A.tally(r.rows).make} of ${r.of}`],
      ['Most makes in a day', '', (p) => p.most, (r) => String(r.value), (r) => r.value, (r) => `of ${ui.count(r.of, 'set')}`],
      ...keys.map(([key, g]) => [B.gameName(g), g.kind === 'shrink' ? 'makes' : g.kind === 'clock' ? 'makes' : 'sets it took, fewest is best', (p) => { const x = p.games.get(key); return x ? { value: g.kind === 'shrink' || g.kind === 'clock' ? x.o.make : x.o.n, at: x.clip.at, rows: [x.row], check: 0 } : null; }, (r) => String(r.value), (r) => (g.kind === 'shrink' || g.kind === 'clock' ? r.value : -r.value)]),
      people.some((p) => p.played) ? ['Head to head', 'matches won', (p) => (p.played ? { value: p.wins, played: p.played } : null), (r) => `${r.value} of ${r.played}`, (r) => r.value / r.played] : null,
    ].filter(Boolean);
    const many = people.length > 1;
    const cell = (r, show, more, first) => {
      if (!r) return h('td', { class: 'none' }, '–');
      const says = [r.at ? day(r.at) : '', more ? more(r) : ''].filter(Boolean).join(', ');
      const inner = [h('strong', {}, show(r), r.check ? h('sup', { title: `${r.check} of these could go either way` }, '?') : null), h('small', {}, says), first ? h('em', {}, 'Record') : null];
      return h('td', { class: first ? 'top' : '' }, r.rows ? h('button', { type: 'button', onclick: () => go(r.rows[0]) }, inner) : h('div', {}, inner));
    };
    const doubt = people.some((p) => [p.streak, p.twenty, p.share, p.most].some((r) => r && r.check));
    return h('section', { class: 'rec-board' }, h('div', { class: 'rec-head' }, team ? h('span', { class: 'rec-logo' }, VB.teams.badge(team)) : null, h('div', {}, h('h2', {}, 'Setting records'), h('p', {}, [team ? team.name : '', all ? 'All sets' : `${VB.setName(type)} only`, new Date().toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' })].filter(Boolean).join(' · '))), h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn no-print', onclick: () => print() }, 'Print the board')),
      h('div', { class: 'tablewrap' }, h('table', { class: 'rec' }, h('thead', {}, h('tr', {}, h('th', {}), people.map((p) => h('th', { scope: 'col' }, h('strong', {}, who(p.num)), h('small', {}, ui.count(p.n, 'set')))))),
        h('tbody', {}, lines.map(([label, sub, of, show, worth, more]) => { const got = people.map(of); const best = Math.max(...got.map((r) => (r ? worth(r) : -Infinity))); return h('tr', {}, h('th', { scope: 'row' }, label, sub ? h('small', {}, sub) : null), got.map((r) => cell(r, show, more, many && r && worth(r) === best && best !== 0))); })))),
      h('p', { class: 'muted small' }, 'Scored at the targets as they are now.', all ? '' : ' Challenges are left out while one kind of set is picked.', doubt ? ' A ? means at least one of those sets came down too near an edge to be sure. Watch them before it goes on the wall.' : '', h('span', { class: 'no-print' }, ' Click a record to watch it.')));
  }

  VB.aimpages = { next, release, ends, records, gamesOf, day };
})();
