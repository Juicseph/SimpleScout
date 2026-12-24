/*
 * Writes the sample match out as a .dvw and an .xml, in the layouts the importer
 * reads, so tests can check that what comes back in is what went out. Every team,
 * player and result is invented.
 */
const NEXT = { 3: '#', 2: '+', 1: '-', 0: '/' };
const CODE = { 4: 'V5', Go: 'X5', 1: 'X1', 31: 'X7', Slide: 'CF', Pipe: 'VP', D: 'X8', 5: 'V6', Dump: 'PP', Other: '~~' };
const GRADE = { kill: '#', error: '=', blocked: '/', dug: '-' };
const WORD = { '#': 'Perfect', '+': 'Positive', '-': 'Poor', '/': 'Incomplete', '=': 'Fail' };
const COMBOS = ['V5;4;R;H;Hut;;255;4912;F;;', 'X5;4;R;T;Go;;16711680;4912;F;;', 'V6;2;L;H;Red;;255;4988;B;;', 'X1;3;R;Q;Quick;;65280;4956;C;;', 'X7;4;R;Q;Gap;;65280;4932;C;;', 'CF;2;L;N;Slide;;32768;4970;C;;', 'VP;8;C;H;Pipe;;255;4150;P;1;', 'X8;9;C;T;D;;255;4186;B;1;', 'PP;3;L;O;Setter Dump;;32896;4964;S;;'];
const ORDER = [1, 6, 5, 4, 3, 2];

// The format's grid is 100 x 100, so a ball that lands further out is marked at its edge.
const edge = (v) => Math.max(0, Math.min(99, Math.round(v)));
const grid = ([x, y]) => String(edge(y / (9 / 40) + 49.5) * 100 + edge(x / (9 / 80) + 9.5) + 1).padStart(4, '0');
const onGrid = ([x, y]) => [Math.max(-1.07, Math.min(10.07, x)), Math.min(11.14, y)];
const pad = (n) => String(n).padStart(2, '0');
const cell = ([x, y], own) => {
  const [dx, dy] = own ? [9 - x, -y] : [x, y];
  const c = (v) => Math.max(0, Math.min(8.99, v));
  const zone = [[2, 3, 4], [9, 8, 7], [1, 6, 5]][Math.floor(c(dy) / 3)][Math.floor(c(dx) / 3)];
  const [right, deep] = [c(dx) % 3 < 1.5, c(dy) % 3 >= 1.5];
  return zone + (right ? (deep ? 'A' : 'B') : deep ? 'D' : 'C');
};

/* opts.shift: seconds added to every time. opts.sixTwo: give team B a second setter, #16. */
function plan(VB, matchId, opts = {}) {
  const S = VB.SAMPLE;
  const match = S.matches.find((m) => m.id === matchId);
  const teams = { A: S.teams.find((t) => t.id === match.teamA), B: S.teams.find((t) => t.id === match.teamB) };
  const roster = { A: teams.A.roster.slice(), B: teams.B.roster.slice() };
  if (opts.sixTwo) roster.B.push({ num: '16', name: 'Y. Bell', pos: 'S' });
  const attacks = S.attacks.filter((a) => a.matchId === matchId).map((a) => {
    const second = opts.sixTwo && a.team === 'B' && [2, 3, 4].includes(a.rot);
    return { ...a, t: a.t + (opts.shift || 0), setterNo: second ? '16' : a.setterNo, setter: opts.sixTwo && a.team === 'B' ? 'B' : a.setter };
  });
  const rallies = [];
  for (const a of attacks) {
    const r = rallies[rallies.length - 1];
    if (r && r.set === a.set && r.a === a.scoreA && r.b === a.scoreB) r.list.push(a);
    else rallies.push({ set: a.set, a: a.scoreA, b: a.scoreB, serve: a.serve, list: [a] });
  }
  return { match, teams, roster, attacks, rallies };
}
/* The points after the last attack, up to the sample's final score. */
function closing(match, rallies) {
  const r = rallies[rallies.length - 1];
  const w0 = winnerOf(r);
  let [a, b] = [r.a + (w0 === 'A' ? 1 : 0), r.b + (w0 === 'B' ? 1 : 0)];
  const out = [];
  while (a < match.ctx.a || b < match.ctx.b) {
    const w = b < match.ctx.b ? 'B' : 'A';
    if (w === 'A') a++; else b++;
    out.push({ w, a, b });
  }
  // The side that ends the match takes the last point.
  if (out.length && out[out.length - 1].w !== (match.ctx.a > match.ctx.b ? 'A' : 'B')) out.reverse().forEach((x, i, l) => {
    const prev = i ? l[i - 1] : { a: r.a + (w0 === 'A' ? 1 : 0), b: r.b + (w0 === 'B' ? 1 : 0) };
    x.a = prev.a + (x.w === 'A' ? 1 : 0); x.b = prev.b + (x.w === 'B' ? 1 : 0);
  });
  return out;
}
const winnerOf = (r) => { const l = r.list[r.list.length - 1]; return l.result === 'kill' ? l.team : l.team === 'A' ? 'B' : 'A'; };

function dvw(VB, matchId, opts) {
  const { match, teams, roster, rallies } = plan(VB, matchId, opts);
  const players = (k, start) => roster[k].map((p, i) => { const [f, l] = p.name.split('. '); return `${k === 'A' ? 0 : 1};${p.num};${start + i};;;;;;id;${l};${f};${l};${p.pos === 'DS' ? 'L;1' : ';'};False;;;`; });
  const lineup = (k, rot) => {
    const zones = Array(6).fill(null);
    const put = (n, z) => { zones[(z - 1 + 6) % 6] = n; };
    put(teams[k].roster.find((p) => p.pos === 'S').num, rot);
    if (opts && opts.sixTwo && k === 'B') put('16', rot + 3);
    const rest = roster[k].filter((p) => p.pos !== 'S').map((p) => p.num);
    return zones.map((n) => n || rest.shift());
  };
  const out = [];
  let set = 1;
  const ch = (t) => (t === 'A' ? '*' : 'a');
  for (const r of rallies) {
    if (r.set !== set) { out.push(`**${set}set${';'.repeat(26)}`); set = r.set; }
    const f0 = r.list[0];
    const line = (code, a, xy = ['', '', ''], dt = 0) => [code, '', '', '', ...xy, '', r.set, f0.rotA, f0.rotB, 1, Math.floor(a.t + dt), '', ...lineup('A', f0.rotA), ...lineup('B', f0.rotB), ''].join(';');
    if (r.a || r.b) out.push(line(`${ch(r.serve)}p${pad(r.a)}:${pad(r.b)}`, f0, undefined, -4));
    const R = r.serve === 'A' ? 'B' : 'A';
    out.push(line(`${ch(r.serve)}01SM-~~~61C~~~00`, f0, undefined, -3));
    r.list.forEach((a, i) => {
      const libero = roster[a.team].find((p) => p.pos === 'DS').num;
      if (i === 0 && a.team !== R) out.push(line(`${ch(R)}01FH-~~~61C~~~00`, a, undefined, -2)); // sent straight over
      out.push(line(`${ch(a.team)}${pad(libero)}${i === 0 && a.team === R ? 'R' : 'D'}M${NEXT[a.pass]}~~~61C~~~00`, a, undefined, -2));
      if (a.type !== 'Dump') out.push(line(`${ch(a.team)}${pad(a.setterNo)}EH#~~~~3A~~~00`, a, undefined, -1));
      const contact = a.path[a.path.length - 1];
      const tempo = COMBOS.map((c) => c.split(';')).find((c) => c[0] === CODE[a.type]);
      const stuffed = a.result === 'blocked';
      const touch = stuffed || a.shot === 'tool';
      const land = stuffed ? [contact[0], 5] : a.land;
      out.push(line(`${ch(a.team)}${pad(a.num)}A${tempo ? tempo[3] : 'H'}${GRADE[a.result]}${CODE[a.type]}~41C${{ tip: 'T', roll: 'P' }[a.shot] || 'H'}2~00F`, a, [grid(contact), touch ? grid([contact[0], 0.8]) : '-1-1', grid(land)]));
      if (touch) out.push(line(`${ch(a.team === 'A' ? 'B' : 'A')}01B${tempo ? tempo[3] : 'H'}${stuffed ? '#' : '='}~~~~3C~~~00`, a));
    });
    const w = winnerOf(r);
    const [na, nb] = [r.a + (w === 'A' ? 1 : 0), r.b + (w === 'B' ? 1 : 0)];
    out.push(line(`${ch(w)}p${pad(na)}:${pad(nb)}`, r.list[r.list.length - 1]));
    if (r === rallies[rallies.length - 1]) closing(match, rallies).forEach((c, i) => out.push(line(`${ch(c.w)}p${pad(c.a)}:${pad(c.b)}`, r.list[r.list.length - 1], undefined, 10 * (i + 1))));
  }
  const [y, m, d] = match.date.split('-');
  return ['[3DATAVOLLEYSCOUT]', 'FILEFORMAT: 2.0', 'GENERATOR-NAM: VolleyMetrics Portal', '[3MATCH]', `${m}/${d}/${y};;;;;;;900001;;1;;Z;`, '[3TEAMS]', `1;${teams.A.name} University;2;;;;`, `2;${teams.B.name} University;1;;;;`,
    '[3PLAYERS-H]', ...players('A', 1), '[3PLAYERS-V]', ...players('B', 20), '[3ATTACKCOMBINATION]', ...COMBOS, '[3SCOUT]', ...out, ''].join('\r\n');
}

function xml(VB, matchId, opts) {
  const { match, teams, roster, rallies } = plan(VB, matchId, opts);
  const pre = { A: 'HOME', B: 'AWAY' };
  const out = [];
  const name = (k, n) => { const [f, l] = roster[k].find((p) => p.num === n).name.split('. '); return `${l}, ${f}`; };
  const add = (code, start, end, labels) => out.push(`<instance><id>${out.length + 1}</id><start>${start.toFixed(3)}</start><end>${end.toFixed(3)}</end><code>${code}</code>${Object.entries(labels).map(([g, t]) => `<label><group>${g}</group><text>${t}</text></label>`).join('')}</instance>`);
  const who = (k, n) => ({ Team: k === 'A' ? 'Home' : 'Away', 'Team Name': `${teams[k].name} &amp; Co`, [`${pre[k]} Player Name`]: name(k, n), [`${pre[k]} Player Jersey`]: pad(n) });
  const first = (set, serve, winner, start) => { const k = serve === 'A' ? 'B' : 'A'; add(`${pre[k]} Offense First Ball`, start, start + 9, { Set: set, 'Rally Won': winner === k ? 'Won' : 'Lost' }); };
  rallies.forEach((r, ri) => {
    const f0 = r.list[0];
    const rot = { 'HOME Rotation': ORDER.indexOf(f0.rotA) + 1, 'AWAY Rotation': ORDER.indexOf(f0.rotB) + 1, Set: r.set };
    // Points won without an attack still appear in the list as rallies.
    const last = rallies[ri - 1];
    let [a, b, serve] = last && last.set === r.set ? [last.a + (winnerOf(last) === 'A' ? 1 : 0), last.b + (winnerOf(last) === 'B' ? 1 : 0), winnerOf(last)] : [0, 0, 'A'];
    for (let i = 0; a < r.a || b < r.b; i++) {
      const w = a < r.a && (b >= r.b || r.serve === 'B') ? 'A' : 'B';
      first(r.set, serve, w, f0.t - 9 + i * 0.5);
      if (w === 'A') a++; else b++;
      serve = w;
    }
    first(r.set, r.serve, winnerOf(r), f0.t - 5);
    r.list.forEach((q, i) => {
      const libero = roster[q.team].find((p) => p.pos === 'DS').num;
      const foe = q.team === 'A' ? 'B' : 'A';
      const phase = q === f0 && q.team !== r.serve ? 'First Ball' : 'Transition';
      if (phase === 'First Ball') add(`${pre[q.team]} Receive`, q.t - 5, q.t - 2 + 3, { ...who(q.team, libero), ...rot, 'Receive Grade': WORD[NEXT[q.pass]] });
      else add(`${pre[q.team]} Dig`, q.t - 4, q === f0 ? q.t - 2 + 2.1 : r.list[i - 1].t + 3, // ends with the attack it answers
        { ...who(q.team, libero), ...rot, 'Dig Grade': WORD[NEXT[q.pass]] });
      if (q.type !== 'Dump') add(`${pre[q.team]} Set`, q.t - 4, q.t - 1 + 3, { ...who(q.team, q.setterNo), ...rot });
      const contact = q.path[q.path.length - 1];
      const touch = q.result === 'blocked' || q.shot === 'tool';
      const where = { 4: 'Left Side', Go: 'Left Side', 1: 'Middle', 31: 'Middle', Slide: 'Middle', 5: 'Right Side', Pipe: 'Pipe', D: 'Right Side Back' }[q.type];
      add(`${pre[q.team]} Attack`, q.t - 4, q.t + 3, { ...who(q.team, q.num), ...rot, Phase: phase, 'Attack Grade': WORD[GRADE[q.result]], 'Attack Style': { tip: 'Tip', roll: 'Shot' }[q.shot] || 'Hit',
        Zone: cell(contact, true), 'To Zone': cell(touch ? [contact[0], 0.8] : q.land), ...(where ? { 'Attack Location': where } : {}), 'Middle Route': { 31: 'Front Quick Far', Slide: 'Slide Near' }[q.type] || 'Front Quick', ...(q.type !== 'Dump' ? { Assist: name(q.team, q.setterNo) } : {}) });
      if (touch) add(`${pre[foe]} Block`, q.t - 4, q.t + 3.5, { ...who(foe, roster[foe].find((p) => p.pos === 'MB').num), ...rot, 'Block Grade': q.result === 'blocked' ? 'Perfect' : 'Fail' });
    });
  });
  const end = rallies[rallies.length - 1];
  let server = winnerOf(end);
  closing(match, rallies).forEach((c, i) => { first(end.set, server, c.w, end.list[end.list.length - 1].t + 10 * (i + 1)); server = c.w; });
  return `<file><SORT_INFO><sort_type>sort order</sort_type></SORT_INFO><ALL_INSTANCES>${out.join('')}</ALL_INSTANCES></file>`;
}

module.exports = { dvw, xml, plan, onGrid };
