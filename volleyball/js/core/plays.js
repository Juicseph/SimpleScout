/*
 * The playbook: plays a coach draws up. A play is six players, a pass, a setter, and a run for each hitter. Pure functions.
 *
 * Own court: x 0 to 9 left to right facing the net, y below 0 on our side and above 0 on theirs. Metres and seconds.
 * A run is { num, type, from, at, sec, shot, style }: where they wait, where they meet the ball, seconds from the setter's
 * hands to theirs, and where the swing goes. Every hitter runs each time. The 3D view plays it once for each of them getting the ball.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const ORDER = [1, 6, 5, 4, 3, 2];
  const JOBS = { 1: 'S', 2: 'OH', 3: 'MB', 4: 'OPP', 5: 'OH', 6: 'MB' }; // a 5-1 with the setter in 1
  const SEC = [0.3, 2.2];
  const SET_H = 1.94; // where the ball leaves the setter and meets the hitter, as in the 3D view
  const HIT_H = 2.74;
  const SET_AT = 2.8; // seconds after the serve that the setter touches it: a pass with enough air for them to get there from the back row
  const LINE = -2.65; // meeting the ball here, a back-row hitter leaves the floor behind the 3 metre line
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const r2 = (v) => Math.round(v * 100) / 100;

  const SHAPES = {
    4: { from: [-0.9, -4.3], at: [0.7, -1.1], sec: 1.35, shot: [7.4, 6.6] },
    Go: { from: [-0.8, -4.2], at: [0.6, -1.0], sec: 0.95, shot: [7.4, 6.6] },
    1: { from: [3.9, -4.1], at: [4.7, -0.85], sec: 0.45, shot: [2.2, 5.8] },
    31: { from: [2.6, -4.1], at: [3.0, -0.85], sec: 0.6, shot: [6.6, 6.2] },
    Slide: { from: [4.4, -2.1], at: [8.2, -0.9], sec: 0.8, shot: [1.6, 6.0] },
    5: { from: [9.8, -4.2], at: [8.4, -1.1], sec: 1.25, shot: [1.6, 6.6] },
    Pipe: { from: [4.4, -6.2], at: [4.6, -2.7], sec: 0.95, shot: [2.4, 7.2] },
    D: { from: [7.8, -6.2], at: [7.7, -2.7], sec: 1.1, shot: [2.0, 7.0] },
  };
  const BY_LANE = { left: SHAPES.Go, middle: SHAPES[1], right: SHAPES[5], back: SHAPES.Pipe };

  const isBack = (six, num) => [1, 5, 6].includes(six.indexOf(num) + 1);
  /* The job a zone has when the setter is in `rot`, for a player nobody has given a position. */
  const jobAt = (zone, rot) => JOBS[ORDER[(ORDER.indexOf(zone) - ORDER.indexOf(rot) + 6) % 6]];

  /* The sets a coach can call for a player: not the ones that only describe broken play. */
  const callable = (types) => types.filter((t) => t.lane && t.id !== 'Dump' && t.id !== 'Other');

  /* Where and how fast this team really hits each set. swings: [{ type, at, sec }]. Fewer than five say too little. */
  function learn(swings, least = 5) {
    const out = {};
    const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length;
    for (const type of new Set(swings.map((w) => w.type))) {
      const mine = swings.filter((w) => w.type === type);
      const timed = mine.filter((w) => w.sec != null);
      const spots = mine.filter((w) => w.at);
      const x = {};
      if (timed.length >= least) { x.sec = r2(mean(timed.map((w) => w.sec))); x.n = timed.length; }
      if (spots.length >= least) x.at = [r2(mean(spots.map((w) => w.at[0]))), r2(mean(spots.map((w) => w.at[1])))];
      if (x.sec || x.at) out[type] = x;
    }
    return out;
  }

  /* A run for one set, from the usual shape of it, moved to where and how fast this team hits it. */
  function run(num, type, types, known = {}, back = false) {
    const t = types.find((x) => x.id === type) || {};
    const s = SHAPES[type] || BY_LANE[t.lane] || SHAPES.Go;
    const k = known[type] || {};
    const at = k.at || s.at;
    const from = [s.from[0] + at[0] - s.at[0], s.from[1] + at[1] - s.at[1]];
    return fix({ num, type, from, at: [...at], sec: k.sec || s.sec, shot: [...s.shot], style: 'H' }, back);
  }

  /* Keeps a run possible: on their own side, far enough back to run, and behind the line from the back row. */
  function fix(r, back) {
    const at = [clamp(r.at[0], -0.2, 9.2), clamp(r.at[1], back ? -4.5 : -2.4, back ? LINE : -0.75)];
    let from = [clamp(r.from[0], -2.4, 11.4), clamp(r.from[1], -8.8, -0.9)];
    const d = [from[0] - at[0], from[1] - at[1]];
    const l = Math.hypot(...d);
    const slide = /slide/i.test(r.type);
    if (!slide && d[1] > -1.2) from = [from[0], Math.max(-8.8, at[1] - 1.2)];
    if (Math.hypot(from[0] - at[0], from[1] - at[1]) < 2) { const k = 2 / (l || 1); from = l ? [clamp(at[0] + d[0] * k, -2.4, 11.4), Math.min(at[1] + d[1] * k, slide ? -0.9 : at[1] - 1.2)] : [at[0], at[1] - 2]; }
    return { ...r, at: at.map(r2), from: from.map(r2), sec: r2(clamp(r.sec, ...SEC)), shot: [r2(clamp(r.shot[0], 0.2, 8.8)), r2(clamp(r.shot[1], 0.6, 8.8))] };
  }

  /*
   * Two hitters who would run into each other, or null. Each waits, runs in over the last second and a bit, hangs, and lands a
   * step past the ball. Closer than a body's width at any moment is a clash.
   */
  function clash(play) {
    const where = (r, t) => {
      const u = t - r.sec; // seconds from their own contact
      const k = u < -0.35 ? clamp((u + 1.55) / 1.2, 0, 1) * 0.86 : u < 0.35 ? 0.86 + (u + 0.35) * 0.35 : 1.105;
      return [0, 1].map((i) => r.from[i] + (r.at[i] - r.from[i]) * k);
    };
    for (let i = 0; i < play.runs.length; i++)
      for (let j = i + 1; j < play.runs.length; j++)
        for (let t = -1.4; t < 2.4; t += 0.05) {
          const [a, b] = [where(play.runs[i], t), where(play.runs[j], t)];
          if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.55) return [play.runs[i].num, play.runs[j].num];
        }
    return null;
  }

  /* Top of the set's arc in metres, from its time alone. Null when it is still rising at the hitter. */
  function peak(sec) {
    const v = (HIT_H - SET_H) / sec + (VB.flight.G * sec) / 2;
    return v / VB.flight.G < sec ? SET_H + (v * v) / (2 * VB.flight.G) : null;
  }

  /*
   * A first version of a play. six by position with the setter in `rot`; posOf(num) may not know. libero: comes in for the
   * middle in the back row. liked(num, back): the set they get most, or null.
   */
  function start({ id, name, teamId, wsId, six, rot, posOf = () => null, libero = null, types, known, liked = () => null }) {
    const jobs = Object.fromEntries(six.map((n, i) => [n, posOf(n) || jobAt(i + 1, rot)]));
    const floor = [...six];
    const setter = six[rot - 1];
    if (libero && !floor.includes(libero)) {
      const i = [5, 6, 1].map((z) => z - 1).find((k) => jobs[floor[k]] === 'MB' && floor[k] !== setter);
      if (i !== undefined) { floor[i] = libero; jobs[libero] = 'DS'; }
    }
    const can = callable(types);
    const pick = (lane, ...ids) => (can.find((t) => ids.includes(t.id)) || can.find((t) => t.lane === lane) || {}).id;
    const runs = [];
    const taken = new Set(); // lanes in the front row: two hitters do not start out on top of each other
    const front = { OH: 1, OPP: 2, MB: 3 };
    for (const num of [...floor].sort((a, b) => (front[jobs[a]] || 4) - (front[jobs[b]] || 4))) {
      if (num === setter || jobs[num] === 'DS' || jobs[num] === 'L') continue;
      const back = isBack(floor, num);
      const job = jobs[num];
      if (back && job === 'MB') continue;
      const mine = liked(num, back);
      const lane = (can.find((t) => t.id === mine) || {}).lane;
      const type = lane && (lane === 'back') === back && !taken.has(lane) ? mine
        : back ? (job === 'OPP' ? pick('back', 'D') : pick('back', 'Pipe')) : job === 'MB' ? pick('middle', '1') : job === 'OPP' ? pick('right', '5') : pick('left', 'Go', '4');
      if (type) { runs.push(run(num, type, types, known, back)); taken.add(can.find((t) => t.id === type).lane); }
    }
    const behind = floor.filter((n) => isBack(floor, n) && n !== setter);
    const passer = behind.find((n) => n === libero) || behind.find((n) => ['DS', 'L'].includes(jobs[n])) || behind.find((n) => jobs[n] === 'OH') || behind[0];
    return { id, name, teamId, wsId, rot, base: [...six], six: floor, setter, passer, pass: [2.4, -6.4], set: [5.7, -1.3], runs, to: runs.length ? runs[0].num : null, blockers: 2, vs: '' };
  }

  /* The same play with other players, or from another rotation. Whoever keeps their row keeps their run. */
  function reseat(play, o) {
    const fresh = start({ ...o, id: play.id, name: play.name, teamId: play.teamId, wsId: play.wsId });
    const same = (n) => play.six.includes(n) && n !== play.setter && isBack(play.six, n) === isBack(fresh.six, n);
    const kept = play.runs.filter((r) => same(r.num) && fresh.six.includes(r.num) && r.num !== fresh.setter);
    const runs = [...kept, ...fresh.runs.filter((r) => !same(r.num))];
    const passer = fresh.six.includes(play.passer) && play.passer !== fresh.setter && isBack(fresh.six, play.passer) ? play.passer : fresh.passer;
    return { ...play, ...fresh, runs, passer, pass: play.pass, set: play.set, blockers: play.blockers, vs: play.vs, to: runs.some((r) => r.num === play.to) ? play.to : runs.length ? runs[0].num : null };
  }

  const spot = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  /* From a backup, or an older copy of the app: only a play that can be drawn and run. */
  function valid(p) {
    return !!p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.six) && p.six.length === 6 && new Set(p.six).size === 6 && p.six.every((n) => typeof n === 'string')
      && Array.isArray(p.base) && p.base.length === 6
      && p.six.includes(p.setter) && p.six.includes(p.passer) && p.setter !== p.passer && ORDER.includes(p.rot) && spot(p.pass) && spot(p.set) && Array.isArray(p.runs)
      && new Set(p.runs.map((r) => r && r.num)).size === p.runs.length && p.runs.every((r) => r && p.six.includes(r.num) && r.num !== p.setter && spot(r.from) && spot(r.at) && spot(r.shot) && Number.isFinite(r.sec) && typeof r.type === 'string');
  }

  const tempoOf = (r) => (/slide/i.test(r.type) ? 'N' : r.sec < 0.7 ? 'Q' : r.sec > 1.25 ? 'H' : 'T');
  const setName = (id) => (/^(\d+|Go|X|D|Left|Right|Back 1)$/.test(id) ? `${id} set` : id);

  /* Made-up rallies for the 3D view, one for each hitter getting the ball. them: the other side's six by position. */
  function rallies(play, them) {
    const serve = 'B';
    const flip = (p) => [9 - p[0], -p[1]];
    const runs = play.runs.map((r) => ({ ...r, tempo: tempoOf(r), code: '' }));
    return runs.map((r) => ({
      set: 1, a: 0, b: 0, serve, rotA: play.rot, rotB: 1, won: 'A', six: { A: [...play.six], B: [...them] },
      plan: { title: `Ball to #${r.num}`, say: `${setName(r.type)}, ${r.sec.toFixed(2)} s`, num: r.num, runs },
      ...((play.marks || {})[r.num] || {}),
      hits: [
        { team: 'B', num: them[0], skill: 'S', tempo: 'H', grade: '-', t: 0, exact: true, at: [7.4, -9.6], to: flip(play.pass) },
        { team: 'A', num: play.passer, skill: 'R', grade: '#', to: play.pass },
        { team: 'A', num: play.setter, skill: 'E', grade: '#', t: SET_AT, exact: true, at: play.set },
        { team: 'A', num: r.num, skill: 'A', grade: '#', t: r2(SET_AT + r.sec), exact: true, at: r.at, to: r.shot, tempo: r.tempo, code: '', style: r.style, blockers: play.blockers, label: setName(r.type) },
      ],
    }));
  }

  VB.plays = { ORDER, SEC, LINE, isBack, jobAt, callable, learn, run, fix, clash, peak, start, reseat, valid, rallies, setName };
})(typeof window !== 'undefined' ? window : globalThis);
