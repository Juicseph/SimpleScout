/*
 * A made-up library of many matches, for the pages that read all of them. Every team has its own habits and strengths, drawn
 * from a seed, so a test knows what the pages should find. All teams, players and results are invented.
 * make({ teams: names, matches, seed, twin, defense }) -> { backup, truth }: a backup file the app can open, and what it was made
 * from. twin: the second team plays just like the first. defense: how much teams differ in what they let others hit.
 */
const ROLES = ['S', 'OH', 'MB', 'OPP', 'OH', 'MB', 'DS']; // by order of rotation, the libero last
const NUMS = ['3', '7', '12', '15', '9', '18', '2'];
const LANES = { OH: 'left', MB: 'middle', OPP: 'right' };
const LAST = ['Adler', 'Birch', 'Castell', 'Dunmore', 'Ekholm', 'Farrow', 'Gantry', 'Holt', 'Ibarra', 'Juno', 'Kessler', 'Lark', 'Marlow', 'Nyberg', 'Orton', 'Pell', 'Quist', 'Rowan', 'Sable', 'Thorne'];

function random(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const pick = (weights) => { const e = Object.entries(weights); let x = u() * e.reduce((s, [, w]) => s + w, 0); for (const [k, w] of e) { x -= w; if (x <= 0) return k; } return e[e.length - 1][0]; };
  return { u, n, pick };
}

function make({ teams: names, matches: count = 40, seed = 1, twin = false, bestOf = 5, date = '2026-09-01', pairs = null, defense = 0.05 }) {
  const R = random(seed);
  const within = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const wsId = 'lib';
  const truth = names.map((name, i) => {
    const t = {
      id: `lib-t${i}`, name, hit: 0.045 * R.n(), defend: defense * R.n(), pass: 0.16 * R.n(), serve: 0.12 * R.n(),
      go: within(0.6 + 0.2 * R.n(), 0.05, 0.95), middle: within(0.28 + 0.07 * R.n(), 0.08, 0.5), right: within(0.24 + 0.06 * R.n(), 0.06, 0.45), back: within(0.08 + 0.04 * R.n(), 0.01, 0.2), slide: within(0.25 + 0.25 * R.n(), 0, 0.9),
      top: within(0.2 + 0.2 * R.n(), 0, 0.7), short: within(0.12 + 0.07 * R.n(), 0.01, 0.4), fault: within(0.1 + 0.03 * R.n(), 0.03, 0.2),
      people: ROLES.map((pos, k) => ({ num: NUMS[k], pos, name: `${'ABCDEFGHJKLM'[Math.floor(R.u() * 12)]}. ${LAST[Math.floor(R.u() * LAST.length)]}`, hit: 0.06 * R.n(), pass: 0.18 * R.n(), soft: within(0.24 + 0.09 * R.n(), 0.04, 0.6), line: within(0.38 + 0.13 * R.n(), 0.05, 0.85) })),
    };
    return t;
  });
  if (twin) { const [a, b] = truth; for (const k of ['go', 'middle', 'right', 'back', 'slide', 'top', 'short', 'fault', 'hit', 'pass', 'serve', 'defend']) b[k] = a[k]; b.people = a.people.map((p, i) => ({ ...p, name: b.people[i].name })); }

  const out = { app: 'side-out-volleyball', version: 1, workspaces: [{ id: wsId, name: names[0] }], teams: truth.map((t) => ({ id: t.id, wsId, name: t.name, roster: t.people.map(({ num, name, pos }) => ({ num, name, pos })) })), matches: [], attacks: [], rallies: {} };
  for (let i = 0; i < count; i++) {
    let [a, b] = pairs ? pairs[i] : i < names.length ? [i, (i + 1 + Math.floor(R.u() * (names.length - 1))) % names.length] : [Math.floor(R.u() * names.length), 0];
    while (!pairs && i >= names.length && b === a) b = Math.floor(R.u() * names.length);
    if (!pairs && i >= names.length && b === a) b = (a + 1) % names.length;
    const day = new Date(Date.parse(date) + Math.floor((i * 85) / count) * 864e5).toISOString().slice(0, 10);
    play(out, truth, a, b, { id: `lib-m${String(i).padStart(3, '0')}`, day, bestOf, wsId, R });
  }
  return { backup: out, truth };
}

/* One match, rally by rally: serve, pass, set, swing, and round again until somebody wins the point. */
function play(out, truth, ia, ib, { id, day, bestOf, wsId, R }) {
  const side = { A: truth[ia], B: truth[ib] };
  const other = (t) => (t === 'A' ? 'B' : 'A');
  const m = { id, wsId, teamA: side.A.id, teamB: side.B.id, title: `${side.A.name} vs ${side.B.name}`, date: day, bestOf, camera: 'end', from: 'near', videos: [{ id: `${id}-v`, name: 'film.mp4', pending: true }], source: { key: `no:${id}`, kind: 'dvw', files: { dvw: { name: `${id}.dvw`, sum: id } } } };
  const pack = { teams: {}, rallies: [] };
  for (const t of ['A', 'B']) pack.teams[t] = { setters: ['3'], players: Object.fromEntries(side[t].people.map((p) => [p.num, { pos: p.pos, libero: p.pos === 'DS' }])) };
  const person = (t, num) => side[t].people.find((p) => p.num === num);
  const won = { A: 0, B: 0 };
  let clock = 60;
  let n = 0;
  for (let set = 1; Math.max(won.A, won.B) < Math.ceil(bestOf / 2); set++) {
    const goal = set === bestOf ? 15 : 25;
    const score = { A: 0, B: 0 };
    const turn = { A: 0, B: 0 };
    let serve = set % 2 ? 'A' : 'B';
    while (Math.max(score.A, score.B) < goal || Math.abs(score.A - score.B) < 2) {
      const ri = pack.rallies.length;
      const six = (t) => ROLES.slice(0, 6).map((_, z) => side[t].people[(z + turn[t]) % 6].num);
      const rot = (t) => ((6 - turn[t]) % 6) + 1;
      const rally = { set, a: score.A, b: score.B, serve, rotA: rot('A'), rotB: rot('B'), six: { A: six('A'), B: six('B') }, won: null, hits: [] };
      clock += 22;
      let t = clock;
      const hit = (team, num, skill, grade, more = {}) => { const x = { team, num, skill, grade, t: Math.round(t), at: null, mid: null, to: null, ...more }; rally.hits.push(x); t += { S: 1.4, R: 1.3, E: 1.1, A: 0.8, D: 1.4, B: 0.3 }[skill]; return x; };
      const [s, r] = [serve, other(serve)];
      const server = six(s)[0];
      const top = R.u() < side[s].top;
      const short = R.u() < side[s].short;
      const spot = [0.8 + 7.4 * R.u(), short ? 1.6 + R.u() : 5 + 3.5 * R.u()];
      const tempo = top ? 'Q' : 'M';
      let point = null;
      if (R.u() < side[s].fault) { hit(s, server, 'S', '=', { tempo, at: [6, -9.5], to: [spot[0], 9.6] }); point = r; }
      let ball = null; // who plays it next: { team, pass }
      if (!point) {
        const p = side[r].people[[1, 4, 6][Math.floor(R.u() * 3)]];
        const q = 1.95 + side[r].pass + p.pass - side[s].serve - (top ? 0.12 : 0) + 0.85 * R.n();
        const g = q < 0.15 ? 0 : q < 1.45 ? 1 : q < 2.45 ? 2 : 3;
        const ace = g === 0 && R.u() < 0.65;
        hit(s, server, 'S', ace ? '#' : ['+', '+', '-', '-'][g], { tempo, at: [6, -9.5], to: spot });
        hit(r, p.num, 'R', ace ? '=' : ['/', '-', '+', '#'][g], { tempo, at: [6, -9.5], to: spot });
        if (ace) point = s; else ball = { team: g === 0 ? s : r, pass: g === 0 ? 2 : g };
      }
      let first = true;
      while (!point) {
        const { team, pass } = ball;
        const foe = other(team);
        const T = side[team];
        hit(team, '3', 'E', '#', { tempo: 'H', at: [6, -1.4] });
        const w = pass >= 2 ? T.middle : T.middle * 0.15;
        const role = R.pick({ MB: w, OPP: T.right, BACK: T.back, OH: Math.max(0.1, 1 - T.middle - T.right - T.back) });
        const back = role === 'BACK';
        const pool = T.people.filter((p) => p.pos === (back ? 'OH' : role));
        const who = pool[Math.floor(R.u() * pool.length)];
        const type = back ? 'Pipe' : role === 'MB' ? (R.u() < T.slide ? 'Slide' : R.u() < 0.3 ? '31' : '1') : role === 'OPP' ? (R.u() < T.go ? 'X' : '5') : pass >= 2 && R.u() < T.go ? 'Go' : '4';
        const x = back ? 4.5 : type === 'Slide' ? 7.8 : { left: 0.9, middle: 4.4, right: 8.1 }[LANES[role]] + 0.3 * R.n();
        const soft = R.u() < who.soft;
        const line = R.u() < who.line;
        const e = 0.2 + (role === 'MB' ? 0.1 : 0) + T.hit + who.hit + side[foe].defend + (pass >= 2 ? 0.05 : -0.12) - (soft ? 0.04 : 0);
        const [pk, pe] = [within2(0.17 + e * 0.8), within2(0.17 - e * 0.2)];
        const z = R.u();
        const result = z < pk ? 'kill' : z < pk + pe * 0.55 ? 'error' : z < pk + pe ? 'blocked' : 'dug';
        const far = line === (x < 4.5) ? 0.4 + 2.2 * R.u() : 4.6 + 3.6 * R.u();
        const land = result === 'blocked' ? [x, 5] : result === 'error' ? [far, 9.6] : [far, soft ? 1.5 + 2.5 * R.u() : 4.5 + 4 * R.u()];
        const at = [x, back ? -3.6 : -0.9];
        const a = hit(team, who.num, 'A', { kill: '#', error: '=', blocked: '/', dug: '-' }[result], { tempo: role === 'MB' ? 'Q' : 'H', at, to: land, style: soft ? 'T' : 'H', blockers: 2 });
        const hi = rally.hits.length - 1;
        out.attacks.push({ id: `${id}-i${String(++n).padStart(4, '0')}`, matchId: id, src: 'dvw', fileIx: 0, videoId: `${id}-v`, t: a.t, team, set, scoreA: score.A, scoreB: score.B, rotA: rally.rotA, rotB: rally.rotB, rot: team === 'A' ? rally.rotA : rally.rotB, serve, num: who.num, pos: who.pos, pass, phase: first && team === r ? 'first' : 'trans', setter: turn[team] === 0 || turn[team] > 3 ? 'B' : 'F', setterNo: '3', type, shot: soft ? 'tip' : line ? 'line' : 'cross', result, path: [], contact: at, land, rally: [ri, hi], from: 'near' });
        first = false;
        if (result === 'kill' || result === 'error') { if (result === 'kill' && R.u() < 0.6) hit(foe, side[foe].people[[0, 1, 4, 6, 6][Math.floor(R.u() * 5)]].num, 'D', '=', { to: land }); point = result === 'kill' ? team : foe; } else if (result === 'blocked') { hit(foe, side[foe].people[2 + 3 * Math.floor(R.u() * 2)].num, 'B', '#', { at: [9 - x, -0.5] }); point = foe; } else {
          const d = side[foe].people[[0, 1, 4, 6, 6][Math.floor(R.u() * 5)]];
          const good = R.u() < 0.6;
          hit(foe, d.num, 'D', good ? '#' : '-', { to: land });
          ball = { team: foe, pass: good ? 2 : 1 };
        }
      }
      rally.won = point;
      pack.rallies.push(rally);
      clock = t;
      score[point]++;
      if (point !== serve) { serve = point; turn[point] = (turn[point] + 1) % 6; }
    }
    won[score.A > score.B ? 'A' : 'B']++;
  }
  out.matches.push(m);
  out.rallies[id] = pack;
}
const within2 = (v) => Math.max(0.03, Math.min(0.8, v));

module.exports = { make, random };
