/* Server habits and Passer habits: two tabs of the Serve and pass page. The numbers come from core/habits.js. */
(function () {
  const VB = window.VB;
  const { h, s, ui, court } = VB;
  const S = VB.stats;
  const T = VB.touches;
  const H = VB.habits;
  const COLOR = { left: '#00806b', right: '#8a6200' }; // serves from farther left, and from farther right
  const LANE = { l: 'left', m: 'middle', r: 'right' };
  let shown = ''; // the server in the picture
  let passer = ''; // the passer in the big picture

  const pct = (k, n) => (n ? S.pct(k / n) : '–');
  const ft = (m) => Math.round(m * 3.281);
  const flag = (z) => (Math.abs(z) < H.LUCK ? h('em', { class: 'flag' }, 'could be luck') : null);
  // One finding as a card that plays its clips.
  const tell = (play, { head, say, k, n, small, z, rows }) => ui.clickable(h('div', { class: 'tell' }, h('b', {}, head), h('span', {}, ` ${say} `), h('span', { class: 'tell-n' }, `${k} of ${n}`), h('small', {}, small, z == null ? null : flag(z))),
    `${head} ${say} ${k} of ${n}. Watch.`, () => rows.length && play(rows, `${head} ${say}`.toLowerCase()));
  const block = (cards, none) => h('section', {}, h('h2', {}, 'What stands out'), cards.length ? h('div', { class: 'tells' }, cards) : h('p', { class: 'blank-line' }, none));

  /* After a poor pass, is the next serve passed by the same player? Used by both tabs, from either side of the net. */
  const backCards = (list, play, who) => list.filter((a) => a.n).map((a) => tell(play, {
    head: a.after === 'poor' ? 'After a poor pass,' : 'After a good pass,', say: `the next serve found the same ${who}`, k: a.k, n: a.n, small: `${pct(a.k, a.n)}, usual ${S.pct(a.due / a.n)}`, z: Math.abs(a.z) >= H.SURE ? a.z : null, rows: a.rows,
  }));
  // Whether it is the bad pass that does it, or they serve the same passer again either way.
  function whyBack(list) {
    const z = H.because(list);
    if (list.some((a) => a.n < 10)) return null;
    return h('p', {}, z >= H.SURE ? 'More than after a good pass, so the bad pass does seem to bring them back.' : z <= -H.SURE ? 'Less than after a good pass.' : 'No clear difference between the two, so the bad pass is not what brings them back.');
  }
  function backTable(passes, play, minN, other) {
    const rows = S.mix(passes.filter((r) => r.num), (r) => r.num).map((m) => ({ id: m.id, poor: H.again(passes, { from: m.id })[0] })).filter((x) => x.poor.n);
    return VB.views.sheet('Passer', ['Poor passes', 'Next serve at them again', 'Usual'], rows.map((x) => ({ label: other ? `#${x.id}` : VB.app.who(x.id), other, n: x.poor.n, rows: x.poor.rows, cells: [String(x.poor.n), `${x.poor.k} (${pct(x.poor.k, x.poor.n)})`, S.pct(x.poor.due / x.poor.n)] })), play, Math.min(minN, 5));
  }

  /* ---------- servers ---------- */
  // all: every serve in the film, both teams'. passes: the passes of this team's serves.
  VB.views.serverHabits = function serverHabits(root, { serves, all, passes, points, team, play, minN }) {
    const F = H.feet(serves).sort((a, b) => b.n - a.n);
    const G = H.turns(all).filter((r) => r.teamId === team.id);
    const f = H.firsts(G);
    const back = H.again(passes);
    const tellsOf = (l) => { const c = H.clearest(l); return tell(play, { head: `${VB.app.who(l.num)} from farther ${c.half.side}:`, say: `the serve goes to the ${c.side.label}`, k: c.k, n: c.n, small: `From farther ${c.half.side === 'left' ? 'right' : 'left'} ${c.other.k} of ${c.other.n}`, z: l.z, rows: c.rows }); };
    const feet = F.filter((l) => l.halves && Math.abs(l.z) >= H.SURE).sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    const SAY = { err: ['is missed', 'missed'], poor: ['forces a poor pass', 'a poor pass'], won: ['wins the point', 'won'] };
    const turn = Object.keys(SAY).filter((k) => Math.abs(f[k].z) >= H.SURE && f[k].first.n >= minN && f[k].rest.n >= minN).map((k) => tell(play, { head: 'The first serve of a turn', say: SAY[k][0], k: f[k].first.k, n: f[k].first.n, small: `${pct(f[k].first.k, f[k].first.n)}, later serves ${pct(f[k].rest.k, f[k].rest.n)}, each server against themselves`, z: f[k].z, rows: f[k].first.rows }));
    const again = backCards(back.filter((a) => Math.abs(a.z) >= H.SURE), play, 'passer');
    const waited = H.waits(points);
    const C = H.clock(G, waited.at);
    const hurry = Object.keys(SAY).filter((k) => Math.abs(C[k].z) >= H.SURE && C[k].quick.n >= minN && C[k].slow.n >= minN).map((k) => tell(play, { head: 'A serve hit quicker than usual', say: SAY[k][0], k: C[k].quick.k, n: C[k].quick.n, small: `${pct(C[k].quick.k, C[k].quick.n)}, slower ones ${pct(C[k].slow.k, C[k].slow.n)}, each server against themselves`, z: C[k].z, rows: C[k].quick.rows }));
    root.append(h('p', { class: 'lede' }, `Small habits of ${team.name}’s servers: where they stand, how a turn starts, how long they wait, and who they serve after a bad pass. Click anything to watch it.`),
      block([...feet.map(tellsOf), ...turn, ...hurry, ...again], 'Nothing yet. What differs below is about what luck does by itself. More film makes this surer.'));

    /* where they stand */
    let spots = h('p', { class: 'blank-line' }, 'Where servers stand is not in this film’s stats. A .dvw file has it.');
    let table = null;
    if (F.length) {
      const pick = F.find((l) => l.num === shown) || feet[0] || F.find((l) => l.halves) || F[0];
      const mean = (l) => (l.at > 4.5 ? [9 - l.to, 9 - l.from, 'right'] : [l.from, l.to, 'left']);
      const stands = (l) => { const [a, b, side] = mean(l); return ft(a) === ft(b) ? `${ft(a)} ft from the ${side}` : `${ft(a)} to ${ft(b)} ft from the ${side}`; };
      const goes = (x, l) => VB.views.laneMix(x.rows, (r) => LANE[H.third(r.spot[0])], `${VB.app.who(l.num)} from farther ${x.side}`, play);
      const why = pick.halves ? `Each server’s own spots are cut in the middle, so farther left and right mean compared with where ${VB.app.who(pick.num)} usually stands.`
        : pick.n < H.FEW ? `${VB.app.who(pick.num)} has fewer than ${H.FEW}, too few to compare.` : `${VB.app.who(pick.num)} always stands within ${Math.ceil(H.SPOT * 3.281)} feet of the same spot, so there is nothing to read.`;
      spots = [h('div', { class: 'sec-head' }, h('h2', {}, 'Where they stand'), ui.select(F.map((l) => ({ value: l.num, label: VB.app.who(l.num) })), pick.num, (v) => { shown = v; VB.app.render(); }, { 'aria-label': 'Server in the picture' })),
        serveMap(pick, play),
        pick.halves ? h('div', { class: 'legend' }, ['left', 'right'].map((x) => h('span', {}, h('i', { class: 'sw', style: { background: COLOR[x] } }), `From farther ${x}`))) : null,
        h('p', { class: 'muted small' }, `Seen from behind the server, serves in play only. ${why}`)];
      table = [h('h2', {}, 'Server by server'),
        VB.views.sheet('Server', ['In play', 'Stands', 'From farther left', 'From farther right', 'Gives it away?'], F.map((l) => ({
          label: VB.app.who(l.num), n: l.n, rows: l.rows,
          cells: [String(l.n), stands(l), ...(l.halves ? l.halves.map((x) => goes(x, l)) : ['–', '–']), !l.halves ? (l.n < H.FEW ? 'Too few' : 'Same spot') : Math.abs(l.z) >= H.LUCK ? 'Yes' : Math.abs(l.z) >= H.SURE ? 'Maybe' : 'No'],
        })), play, H.FEW, 'feet'),
        h('div', { class: 'legend' }, H.SIDES.map((x) => h('span', {}, h('i', { class: 'sw', style: { background: VB.laneColor(LANE[x.id]) } }), `To the ${x.label}`))),
        h('p', { class: 'muted small' }, 'Left and right are the server’s own. Their left is the receivers’ zone 1. The spots are where the person tagging clicked, so good to about a foot.')];
    }

    /* the first serve of a turn */
    const groups = [['First serve', (r) => r.go === 1], ['Second', (r) => r.go === 2], ['Third or later', (r) => r.go > 2]];
    const live = (rs) => rs.filter((r) => r.pass != null);
    const line = (label, rs, others) => {
      const vs = (k, low) => VB.tone.versus(rs.filter(k).length, rs.length, others.filter(k).length, others.length, low);
      const missed = rs.filter((r) => r.err);
      return { label, plain: true, n: rs.length, rows: rs, cells: [String(rs.length), { text: `${pct(missed.length, rs.length)} (${missed.length})`, rows: missed, say: 'missed', tone: vs((r) => r.err, true) }, String(rs.filter((r) => r.ace).length),
        { text: VB.views.avg(T.passAvg(rs)), tone: VB.tone.mean(live(rs).map((r) => r.pass), live(others).map((r) => r.pass), true) }, { text: pct(rs.filter((r) => r.won).length, rs.length), rows: rs.filter((r) => r.won), say: 'points won', tone: vs((r) => r.won) }] };
    };
    const servers = S.mix(G, (r) => r.num).filter((m) => m.rows.some((r) => r.go > 1)).map((m) => {
      const [a, b] = [m.rows.filter((r) => r.go === 1), m.rows.filter((r) => r.go > 1)];
      const cell = (rs, k, say) => ({ text: rs.length ? `${rs.filter(k).length} of ${rs.length}` : '–', rows: rs.filter(k), say });
      return { label: VB.app.who(m.id), n: Math.min(a.length, b.length), rows: m.rows, cells: [cell(a, (r) => r.err, 'first serves missed'), cell(b, (r) => r.err, 'later serves missed'), cell(a, (r) => r.won, 'won on the first serve'), cell(b, (r) => r.won, 'won on later serves')] };
    });
    const start = !G.length ? null : [h('h2', { class: table ? 'top-gap' : null }, 'How a turn starts'),
      VB.views.sheet('Serve of the turn', ['Serves', 'Missed', 'Aces', 'Pass allowed', 'Points won'], groups.map(([label, is]) => line(label, G.filter(is), G.filter((r) => !is(r)))).filter((l) => l.n), play, minN), VB.views.toneKey('the other serves'),
      h('p', { class: 'muted small' }, 'A turn is one server’s serves in a row.')];
    root.append(h('div', { class: 'maps habit-row' }, h('section', {}, spots), h('section', {}, table, start)));

    /* server by server, and after a bad pass */
    root.append(h('div', { class: 'maps' },
      servers.length ? h('section', {}, h('h2', {}, 'First serve against the rest of the turn'), VB.views.sheet('Server', ['Missed, first', 'Missed, later', 'Won, first', 'Won, later'], servers, play, 4),
        h('p', { class: 'muted small' }, 'Good servers get more later serves, so compare each server with themselves.')) : null,
      passes.length ? h('section', {}, h('h2', {}, 'After a bad pass'), h('div', { class: 'tells one' }, backCards(back, play, 'passer')), whyBack(back), backTable(passes, play, minN, true),
        h('p', { class: 'muted small' }, `Whether ${team.name} went back at a passer who had just struggled. Poor is a 0 or 1 pass. Usual is that passer’s share of the other serves in the same rotation.`)) : null));
    root.append(waitBlock(C, waited, team, play));
  };

  /* ---------- the wait before the serve ---------- */
  const secs = (v) => (v == null ? '–' : `${v.toFixed(1)} s`);
  const EDGE = 6; // seconds: the picture ends here, and what is farther out sits on its edge
  function waitBlock(C, { at, cut }, team, play) {
    const title = h('h2', {}, 'The wait before the serve');
    if (!C.rows.length) return h('section', {}, title, h('p', { class: 'blank-line' }, cut ? 'The film here has the waiting between rallies cut out, so there is nothing to time. It takes film of the whole match with a .dvw file.'
      : at.size ? `No server has ${H.CLOCKED} timed serves yet.` : 'It takes film of the whole match and the times of every touch, as a .dvw file has them.'));
    const judged = C.lines.filter((l) => l.judged);
    const mark = (r) => (r.err ? 'error' : r.won ? 'kill' : 'dug');
    const say = (r) => { const d = Math.abs(r.off); return d < 0.5 ? 'about their usual' : `${Math.round(d * 10) / 10} s ${r.off < 0 ? 'quicker' : 'slower'} than their usual`; };
    const dot = (r) => {
      const x = 50 + (Math.max(-EDGE, Math.min(EDGE, r.off)) / EDGE) * 48;
      const el = h('button', { type: 'button', class: 'wait-dot', style: { left: `${x}%` }, 'aria-label': `Watch: ${court.describe(r)}, ${say(r)}`, onclick: () => play([r], court.describe(r)) }, s('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': 'true' }, court.landMark([8, 8], mark(r), 5)));
      ui.tip(el, () => [h('strong', {}, court.describe(r)), h('div', {}, `${r.wait.toFixed(1)} s after the last touch, ${say(r)}`), h('div', {}, `${r.go === 1 ? 'First serve of the turn' : `Serve ${r.go} of the turn`}, set ${r.set}, ${r.own}–${r.opp}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      return el;
    };
    const cell = (rs, is, what, than, low) => ({ text: rs.length ? `${rs.filter(is).length} of ${rs.length}` : '–', rows: rs.filter(is), say: what, tone: than && Math.abs(rs.filter(is).length - than.filter(is).length) > 1 && VB.tone.versus(rs.filter(is).length, rs.length, than.filter(is).length, than.length, low) }); // one serve is no difference
    const E = C.err;
    const clear = Object.values({ err: E, won: C.won }).some((x) => Math.abs(x.z) >= H.SURE);
    return h('section', {}, title,
      h('p', {}, `${team.name} missed ${E.quick.k} of ${E.quick.n} serves hit quicker than that server’s usual, and ${E.slow.k} of ${E.slow.n} hit slower. They won ${C.won.quick.k} of ${C.won.quick.n} quicker ones and ${C.won.slow.k} of ${C.won.slow.n} slower ones. `,
        clear ? null : 'That is too close to call, so nothing here says that hurrying costs them.'),
      h('div', { class: 'waits' }, h('div', { class: 'wait-row wait-head', 'aria-hidden': 'true' }, h('span', {}), h('div', {}, h('span', {}, 'Quicker'), h('span', {}, 'Their usual'), h('span', {}, 'Slower'))),
          judged.map((l) => h('div', { class: 'wait-row' }, h('b', {}, VB.app.who(l.num)), h('div', { class: 'wait-track' }, l.rows.slice().sort((a, b) => Math.abs(b.off) - Math.abs(a.off)).map(dot))))),
      h('div', { class: 'legend' }, VB.views.markKey([['kill', 'Won the point'], ['dug', 'Lost it'], ['error', 'Missed the serve']]), h('span', { class: 'muted' }, `Each mark is a serve. The ends are ${EDGE} seconds or more from usual.`)),
      h('div', { class: 'top-gap' }, VB.views.sheet('Server', ['Timed', 'Usual, first of a turn', 'Usual, later', 'Missed, quicker', 'Missed, slower', 'Won, quicker', 'Won, slower'], C.lines.map((l) => ({
          label: VB.app.who(l.num), n: l.n, rows: l.rows,
          cells: [String(l.n), secs(l.first), secs(l.later), ...(l.judged ? [cell(l.quick, (r) => r.err, 'quicker serves missed', l.slow, true), cell(l.slow, (r) => r.err, 'slower serves missed'), cell(l.quick, (r) => r.won, 'quicker serves won', l.slow), cell(l.slow, (r) => r.won, 'slower serves won')] : ['–', '–', '–', '–'])],
        })), play, H.CLOCKED, 'waitlines'), VB.views.toneKey('their slower serves'),
        h('p', { class: 'muted small' }, `The clock runs from the last touch of a rally to the next serve, so the whistle and getting the ball back are in it. The first serve of a turn is held against that server’s other first serves. Timeouts and the first serve of a set are left out${cut ? `, and so ${cut === 1 ? 'is a match' : `are ${cut} matches`} with the waiting cut out of the film` : ''}.`)));
  }

  // Every serve of one server, from where it was hit to where it was passed or landed.
  function serveMap(line, play) {
    const ct = court.make({ dir: 'up', px: 290, view: { x0: -0.9, x1: 9.9, y0: -11.6, y1: 9.9 }, label: `Where ${VB.app.who(line.num)} served from and to` });
    const g = s('g', { class: 'serves' });
    const side = (r) => (line.halves ? line.halves.find((x) => x.rows.includes(r)).side : 'left');
    for (const r of line.rows) {
      const [a, b] = [ct.at(r.hit.at), ct.at([Math.max(-0.6, Math.min(9.6, r.spot[0])), Math.max(-0.3, Math.min(9.6, r.spot[1]))])];
      const color = COLOR[side(r)];
      const el = s('g', { class: 'serve' }, s('path', { d: `M${a.join(' ')}L${b.join(' ')}`, class: 'serve-hit' }), s('path', { d: `M${a.join(' ')}L${b.join(' ')}`, class: 'serve-line', style: { stroke: color } }), s('circle', { cx: a[0], cy: a[1], r: 3.4, style: { fill: color } }), s('circle', { cx: b[0], cy: b[1], r: 4.4, class: 'serve-end', style: { fill: color } }));
      ui.tip(el, () => [h('strong', {}, court.describe(r)), h('div', {}, `Set ${r.set}, ${r.own}–${r.opp}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      g.append(ui.clickable(el, `Watch: ${court.describe(r)}`, () => play([r], court.describe(r))));
    }
    ct.svg.append(g);
    return ct.svg;
  }

  /* ---------- passers ---------- */
  VB.views.passerHabits = function passerHabits(root, { passes, team, play, minN }) {
    const D = H.drags(passes);
    const by = S.mix(D.rows, (r) => r.num).map((m) => ({ num: m.id, ...(D.aim ? H.drag(m.rows, D.aim) : { rows: m.rows, n: m.n, set: [] }) }));
    const big = by.filter((m) => m.set.length >= 8);
    const back = H.again(passes);
    const R = H.recover(passes);
    const PULLS = [['near', 'leaves the setter within 6½ feet of the net', (r) => VB.spot.depthOf(r.from) === 'near'], ['deep', 'drags the setter behind the 10-foot line', (r) => VB.spot.depthOf(r.from) === 'deep'], ['left', 'pulls the setter left', (r) => r.from[0] < D.aim[0] - H.PULL], ['right', 'pulls the setter right', (r) => r.from[0] > D.aim[0] + H.PULL]];
    const cards = [];
    for (const m of big) {
      const rest = D.rows.filter((r) => r.from && r.num !== m.num);
      for (const [, say, is] of PULLS) { const t = S.apart(m.set, rest, is, { least: H.SURE }); if (t) cards.push({ z: t.z, el: tell(play, { head: `${VB.app.who(m.num)}’s pass`, say, k: t.k, n: t.n, small: `${S.pct(t.share)}, teammates ${S.pct(t.base)}`, z: t.z, rows: t.rows }) }); }
    }
    if (Math.abs(R.z) >= H.SURE && R.after.n >= minN) { const better = R.z < 0; cards.push({ z: R.z, el: tell(play, { head: 'After a poor pass,', say: better ? 'the same passer’s next one is poor less often:' : 'the same passer’s next one is poor again:', k: R.after.poor.length, n: R.after.n, small: `${pct(R.after.poor.length, R.after.n)}, usual ${S.pct(R.due / R.after.n)}`, z: R.z, rows: better ? R.after.rows : R.after.poor }) }); }
    back.filter((a) => Math.abs(a.z) >= H.SURE).forEach((a) => cards.push({ z: a.z, el: backCards([a], play, 'passer')[0] }));
    root.append(h('p', { class: 'lede' }, `Where each passer’s ball makes ${team.name}’s setter go, and what happens after a bad one. Click anything to watch it.`),
      block(cards.sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).slice(0, 6).map((c) => c.el), 'Nothing yet. The passers here differ by about what luck does by itself. More film makes this surer.'));

    /* where the setter goes */
    if (D.aim && big.length) {
      const now = big.find((m) => m.num === passer);
      const rest = (m, is) => D.rows.filter((r) => r.from && r.num !== m.num).filter(is);
      const cell = (m, key, is, low) => { const o = D.rows.filter((r) => r.from && r.num !== m.num); return { text: m.set.length ? `${pct(m[key].length, m.set.length)} (${m[key].length})` : '–', rows: m[key], say: PULLS.find((p) => p[0] === key)[1], tone: low == null ? '' : VB.tone.versus(m[key].length, m.set.length, rest(m, is).length, o.length, low) }; };
      root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Where each passer’s ball goes'), now ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { passer = ''; VB.app.render(); } }, 'Show all passers') : null),
        now ? h('div', { class: 'maps' }, dragMap(now, D.aim, play, 420), fromWhere(now, D.aim, play))
          : h('div', { class: 'drags' }, big.slice(0, 6).map((m) => h('figure', {}, h('figcaption', {}, h('button', { type: 'button', class: 'linkbtn', onclick: () => { passer = m.num; VB.app.render(); } }, VB.app.who(m.num)), h('small', { class: 'muted' }, ` ${ui.count(m.set.length, 'pass', 'passes')}`)), dragMap(m, D.aim, play, 330)))),
        h('div', { class: 'legend' }, h('span', {}, key('ring'), 'Where they set from off a 3 pass'), h('span', {}, key('arrow'), 'This passer’s average'), VB.views.markKey([['kill', '3 pass'], ['dug', '2 pass'], ['blocked', '0 or 1 pass']])),
        h('p', { class: 'muted small' }, 'Their own court with the net at the top. Each mark is where the ball was set from after that passer’s ball. Passes nobody could set are not on it.')),
      h('section', {}, h('h2', {}, 'Passer by passer'), VB.views.sheet('Passer', ['Passes', 'Set', 'Setter at the net', 'Behind the 10-foot line', 'Pulled left', 'Pulled right', 'Average'], by.map((m) => ({
        label: VB.app.who(m.num), n: m.set.length, rows: m.rows,
        cells: [String(m.n), String(m.set.length), cell(m, 'near', PULLS[0][2], false), cell(m, 'deep', PULLS[1][2], true), cell(m, 'left', PULLS[2][2]), cell(m, 'right', PULLS[3][2]), VB.views.avg(T.passAvg(m.rows))],
      })), play, minN, 'draglines'), VB.views.toneKey('their teammates'),
      h('p', { class: 'muted small' }, 'At the net is within 6½ feet of it. Pulled left or right is 5 feet or more to the side of where they set from off a 3 pass, facing the net. ', h('a', { href: '#/setter/spot' }, 'Who gets the ball from each spot'))));
    } else root.append(h('p', { class: 'blank-line' }, D.aim ? 'No passer has eight passes that were set yet.' : 'Where the ball was set from is not in this film’s stats. A .dvw file has it.'));

    /* after a bad pass */
    const part = (p) => [String(p.n), VB.views.avg(p.avg), p.n ? { text: pct(p.poor.length, p.n), rows: p.poor, say: 'poor passes' } : '–'];
    root.append(h('div', { class: 'maps' },
      h('section', {}, h('h2', {}, 'The next pass after a poor one'), VB.views.sheet('Passer', ['After a poor pass', 'Average', 'Poor', 'Otherwise', 'Average', 'Poor'], [{ ...R, who: `All of ${team.name}`, plain: true }, ...R.who.map((w) => ({ ...w, who: VB.app.who(w.num) }))].map((w) => ({ label: w.who, plain: w.plain, n: w.after.n, rows: w.after.rows, cells: [...part(w.after), ...part(w.usual)] })), play, 5, 'recover'),
        h('p', { class: 'muted small' }, 'The same passer’s next pass in the match, against all their others. The first pass of a match counts for neither.')),
      h('section', {}, h('h2', {}, 'Do servers go back at them?'), h('div', { class: 'tells one' }, backCards(back, play, 'passer')), whyBack(back), backTable(passes, play, minN),
        h('p', { class: 'muted small' }, 'Usual is that passer’s share of the other serves in the same rotation.'))));
  };

  const key = (k) => s('svg', { width: 26, height: 14, 'aria-hidden': 'true' }, k === 'ring' ? s('circle', { cx: 13, cy: 7, r: 5, class: 'aim' }) : s('path', { d: 'M2 7H18M14 3l5 4-5 4', class: 'pull' }));
  // One passer: a mark for every ball that was set, the spot the team wants, and an arrow to where this passer's balls end up on average.
  function dragMap(m, aim, play, px) {
    const own = (p) => T.flip(p);
    const ct = court.make({ dir: 'down', half: true, px, view: { x0: -0.6, x1: 9.6, y0: -0.5, y1: 7.4 }, label: `Where the ball was set from after ${VB.app.who(m.num)} passed` });
    const g = s('g', { class: 'spots' });
    for (const r of m.set) {
      const p = own(r.from);
      const at = ct.at([Math.max(-0.4, Math.min(9.4, p[0])), Math.max(0.15, Math.min(7.2, p[1]))]);
      const dot = s('g', { class: 'spot' }, s('circle', { cx: at[0], cy: at[1], r: 9, fill: 'transparent' }), court.landMark(at, r.pass === 3 ? 'kill' : r.pass <= 1 ? 'blocked' : 'dug', 3.8));
      ui.tip(dot, () => [h('strong', {}, court.describe(r)), h('div', {}, `Set ${r.set}, ${r.own}–${r.opp}`), h('div', { class: 'tip-dim' }, 'Click to watch')]);
      g.append(ui.clickable(dot, `Watch: ${court.describe(r)}`, () => play([r], court.describe(r))));
    }
    const [a, b] = [ct.at(own(aim)), ct.at(own(m.at))];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u = len ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [0, 1];
    const wing = (k) => `${(b[0] - u[0] * 9 + k * u[1] * 6).toFixed(1)} ${(b[1] - u[1] * 9 - k * u[0] * 6).toFixed(1)}`;
    ct.svg.append(g, s('circle', { cx: a[0], cy: a[1], r: 8, class: 'aim' }), len > 12 ? s('path', { d: `M${(a[0] + u[0] * 8).toFixed(1)} ${(a[1] + u[1] * 8).toFixed(1)}L${b.join(' ')}M${wing(1)}L${b.join(' ')}L${wing(-1)}`, class: 'pull' }) : null);
    return ct.svg;
  }
  // One passer's balls by where they were passed from.
  function fromWhere(m, aim, play) {
    const parts = [['Passed on their left', (r) => r.spot && r.spot[0] < 3], ['Passed in the middle', (r) => r.spot && r.spot[0] >= 3 && r.spot[0] <= 6], ['Passed on their right', (r) => r.spot && r.spot[0] > 6]];
    const lines = parts.map(([label, is]) => [label, H.drag(m.rows.filter(is), aim)]).filter(([, x]) => x.n);
    return h('div', {}, h('h3', {}, `${VB.app.who(m.num)}, by where they passed it`), VB.views.sheet('Spot', ['Passes', 'Behind 10 feet', 'Pulled left', 'Pulled right', 'Average'], lines.map(([label, x]) => ({ label, plain: true, n: x.set.length, rows: x.rows,
      cells: [String(x.n), ...['deep', 'left', 'right'].map((k) => ({ text: `${pct(x[k].length, x.set.length)} (${x[k].length})`, rows: x[k], say: k === 'deep' ? 'set from behind the 10-foot line' : `setter pulled ${k}` })), VB.views.avg(T.passAvg(x.rows))] })), play, 4));
  }
})();
