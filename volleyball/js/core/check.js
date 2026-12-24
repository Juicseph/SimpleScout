/*
 * Stats file check: finds touches in a .dvw that cannot be right together, says why, and applies the coach's answer.
 * It reads the codes only. It never looks at the film, so every finding is a question for the coach, not a correction.
 * Pure functions, on the rallies importer.rallyPack makes.
 *
 * A finding: { id, rule, ri, hi, ask, why, fixes: [{ label, edits, won }], who: { team, nums } | null }
 *   edits  [{ hi, set: { grade, num, ... } } or { drop: [hi, ...] }]
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const { rally: RL, importer } = VB;
  const other = RL.other;

  const RESULT = { '#': 'kill', '=': 'error', '/': 'blocked' };
  const GRADE_OF = { kill: '#', error: '=', blocked: '/', dug: '-' };
  const WORD = { S: 'serve', R: 'pass', E: 'set', A: 'attack', B: 'block', D: 'dig', F: 'free ball' };
  const BIG = { S: 'an ace', A: 'a kill', B: 'a stuff' };
  // What the coach can say about a touch, in words, and the grade the file uses for it.
  const GRADES = {
    S: [['#', 'Ace'], ['/', 'Overpass'], ['+', 'Poor pass'], ['!', 'OK pass'], ['-', 'Good pass'], ['=', 'Error']],
    R: [['#', 'Perfect'], ['+', 'Positive'], ['!', 'OK'], ['-', 'Poor'], ['/', 'Overpass'], ['=', 'Error']],
    E: [['#', 'Good'], ['+', 'OK'], ['-', 'Poor'], ['=', 'Error']],
    A: [['#', 'Kill'], ['-', 'In play'], ['!', 'Blocked, covered'], ['/', 'Blocked'], ['=', 'Error']],
    B: [['#', 'Stuff'], ['+', 'Slowed it'], ['-', 'Touched'], ['=', 'Tooled']],
    D: [['#', 'Perfect'], ['+', 'Good'], ['-', 'Kept up'], ['/', 'Over the net'], ['=', 'Error']],
    F: [['#', 'Perfect'], ['+', 'Good'], ['-', 'Poor'], ['=', 'Error']],
  };
  const name = (h) => (h.num == null || h.num === '' ? 'the player' : '#' + h.num);
  const Cap = (t) => t[0].toUpperCase() + t.slice(1);
  const its = (h) => `${name(h)}'s ${WORD[h.skill]}`;

  /* The touches as the coach has them now. A result or number changed in the film room counts here too. */
  function read(pack, attacks) {
    const at = new Map(attacks.filter((a) => a.rally).map((a) => [a.rally.join(), a]));
    return pack.rallies.map((R, ri) => ({
      ...R,
      hits: R.hits.map((x, hi) => {
        const a = x.skill === 'A' && at.get(`${ri},${hi}`);
        const out = { ...x };
        if (a && a.result && a.result !== (RESULT[x.grade] || 'dug')) out.grade = GRADE_OF[a.result];
        if (a && a.num && a.num !== x.num) out.num = a.num;
        if (a) Object.assign(out, { type: a.type, attack: a });
        return out;
      }),
    }));
  }

  /* ---------- does the rally end where the codes say it does? ---------- */
  const wins = (x) => 'SAB'.includes(x.skill) && x.grade === '#';
  const loses = (x) => x.grade === '=' || (x.skill === 'A' && x.grade === '/');
  // Touches that can still follow the one that ends a rally: the losing side reaching for the ball, or the block that did it.
  function tail(H, i) {
    const x = H[i];
    const side = wins(x) ? other(x.team) : x.team;
    let j = i + 1;
    if (x.skill === 'A' && x.grade !== '#' && H[j] && H[j].team !== x.team && H[j].skill === 'B') j++;
    while (H[j] && H[j].team === side && 'BDRF'.includes(H[j].skill)) j++;
    return j;
  }
  const over = (H, i) => (wins(H[i]) || loses(H[i])) && tail(H, i) === H.length;
  const winnerOf = (x) => (wins(x) ? x.team : other(x.team));

  /* Everyone who can be on the court: the six and the liberos. Null when the file has no line-up. */
  function onCourt(pack, R, team) {
    const six = (R.six && R.six[team]) || [];
    if (six.filter((n) => n && n !== 'NaN' && n !== '0').length < 6) return null;
    const lib = Object.entries((pack.teams[team] || {}).players || {}).filter(([, p]) => p.libero).map(([n]) => n);
    return { six, lib, has: (n) => six.includes(n) || lib.includes(n), front: (n) => [1, 2, 3].includes(six.indexOf(n)) };
  }

  /* lanes: set type -> left, middle, right or back, from the coach's list. */
  function flags(pack, attacks, { lanes = {} } = {}) {
    if (!pack || pack.byHand) return [];
    const all = read(pack, attacks);
    const out = [];
    const known = { A: (pack.teams.A || {}).players || {}, B: (pack.teams.B || {}).players || {} };

    all.forEach((R, ri) => {
      const H = R.hits;
      const ok = new Set(R.ok || []);
      const done = new Set();
      const say = (rule, hi, f) => {
        const o = H[hi] && H[hi].o != null ? H[hi].o : hi;
        const id = `${rule}:${o}`;
        if (done.has(hi)) return;
        done.add(hi);
        if (!ok.has(id)) out.push({ id, key: `${ri}/${id}`, rule, ri, hi, fixes: [], who: null, ...f });
      };
      const fix = (label, ...edits) => ({ label, edits });
      const set = (hi, v) => ({ hi, set: v });
      const drop = (from) => ({ drop: H.map((_, i) => i).slice(from) });
      const court = { A: onCourt(pack, R, 'A'), B: onCourt(pack, R, 'B') };
      const people = (x, only) => {
        const c = court[x.team];
        const nums = c ? [...c.six, ...c.lib] : Object.keys(known[x.team]);
        return [...new Set(nums)].filter((n) => n !== x.num && (!only || only(n))).sort((a, b) => a - b);
      };

      /* The rally goes on after a touch that ends it. */
      let end = -1;
      H.forEach((x, i) => {
        if (!wins(x) && !loses(x)) return;
        const j = tail(H, i);
        if (j === H.length) { if (end < 0) end = i; return; }
        // Everything it takes back: the defender's error or the stuff that went with it.
        const undo = H.slice(i + 1, j).flatMap((y, k) => (y.grade === '=' ? [set(i + 1 + k, { grade: '-' })] : wins(y) ? [set(i + 1 + k, { grade: '+' })] : []));
        for (let k = i + 1; k < j; k++) done.add(k);
        const more = H.length - j;
        const why = `The file marks it ${wins(x) ? BIG[x.skill] : x.skill === 'A' && x.grade === '/' ? 'blocked for a point' : 'an error'}, and then has ${more === 1 ? 'one more touch' : `${more} more touches`} in the same rally.`;
        const stop = winnerOf(x) === R.won ? [fix('The rally ended there', drop(j))] : [];
        const next = H[i + 1];
        if (x.skill === 'S' || (x.skill === 'R' && H[i - 1] && H[i - 1].skill === 'S')) {
          const [s, r] = x.skill === 'S' ? [i, next && next.skill === 'R' ? i + 1 : -1] : [i - 1, i];
          const both = (a, b) => [set(s, { grade: a }), ...(r > 0 ? [set(r, { grade: b })] : [])];
          // The pass has a grade of its own: when that one says it was playable, only the serve is wrong.
          const said = r > 0 && H[r].grade !== '=' && GRADES.R.find(([g]) => g === H[r].grade);
          const no = said ? [fix(`No, ${/^o/i.test(said[1]) ? 'an' : 'a'} ${said[1].toLowerCase()}${said[0] === '/' ? '' : ' pass'}`, set(s, { grade: { '#': '-', '+': '-', '-': '+' }[said[0]] || said[0] }))]
            : [fix('No, a poor pass', ...both('+', '-')), fix('No, an OK pass', ...both('!', '!')), fix('No, a good pass', ...both('-', '+'))];
          say('on', i, { ask: `Did the rally end on ${its(x)}?`, why, fixes: [...no, ...stop] });
        } else if (x.skill === 'A') {
          const cover = x.grade === '/' || (next && next.skill === 'B' && H[j] && H[j].team === x.team);
          say('on', i, { ask: `Did ${its(x)} end the rally?`, why, fixes: [...(cover ? [fix('No, blocked and covered', set(i, { grade: '!' }), ...undo)] : []), fix(cover ? 'No, dug' : 'No, it was kept up', set(i, { grade: '-' }), ...undo), ...stop] });
        } else if (x.skill === 'B' && x.grade === '#') {
          const a = i - 1;
          say('on', i, { ask: `Did ${its(x)} end the rally?`, why, fixes: [fix('No, play went on', set(i, { grade: '+' }), ...(H[a] && H[a].skill === 'A' && H[a].grade === '/' ? [set(a, { grade: H[j].team === H[a].team ? '!' : '-' })] : []), ...undo), ...stop] });
        } else say('on', i, { ask: `Did ${its(x)} end the rally?`, why, fixes: [fix('No, kept in play', set(i, { grade: x.skill === 'B' ? '+' : '-' })), ...stop] });
      });

      const l = H.length - 1;
      const L = H[l];
      const W = R.won;
      const team = (t) => ({ team: t });
      if (!W && L) {
        const next = all[ri + 1];
        const to = next && next.set === R.set ? (next.a > R.a && next.b === R.b ? 'A' : next.b > R.b && next.a === R.a ? 'B' : null) : null;
        say('open', l, { ask: 'Who won this rally?', why: to ? 'The file has no point here, but the score goes up before the next serve.' : 'The file has no point here.', won: true, fixes: (to ? [to] : ['A', 'B']).map((t) => ({ label: t, won: t, edits: [] })) });
      } else if (W && L && end >= 0) {
        const x = H[end];
        const lead = H.slice(0, end).map((y, k) => [y, k]).filter(([y]) => y.team !== x.team).pop();
        if (winnerOf(x) !== W) {
          const undo = H.slice(end + 1).flatMap((y, k) => (y.grade === '=' ? [set(end + 1 + k, { grade: '-' })] : []));
          const was = { ask: `Who won the point on ${its(x)}?`, why: `The file marks it ${wins(x) ? BIG[x.skill] : x.skill === 'A' && x.grade === '/' ? 'blocked' : 'an error'}, but the score gives the point to the other side.` };
          const block = H[end + 1] && H[end + 1].skill === 'B' && H[end + 1].team !== x.team ? end + 1 : -1;
          const turn = x.skill === 'A' && x.grade === '#' ? [fix('It was an error', set(end, { grade: '=' }), ...undo), fix('It was blocked', set(end, { grade: '/' }), ...undo, ...(block > 0 ? [set(block, { grade: '#' })] : []))]
            : x.skill === 'A' ? [fix('It was a kill', set(end, { grade: '#' }), ...(block > 0 ? [set(block, { grade: '=' })] : []))]
              : x.skill === 'S' ? [fix(x.grade === '#' ? 'It was a serve error' : 'It was an ace', set(end, { grade: x.grade === '#' ? '=' : '#' }), ...undo)]
                : x.skill === 'B' && x.grade === '#' && H[end - 1] && H[end - 1].skill === 'A' ? [fix('It was tooled for a kill', set(end, { grade: '=' }), set(end - 1, { grade: '#' }))] : [];
          say('won', end, { ...was, fixes: turn });
        } else if (x.grade === '=' && 'RDB'.includes(x.skill) && lead) {
          // The defender's error is there, but the ball that beat them is not marked as the point.
          const [y, k] = lead;
          if (y.skill === 'A' && y.grade !== '#' && y.grade !== '/') say('pair', k, { ask: `Was ${its(y)} a kill?`, why: `The file has it kept in play, but the rally ends on ${its(x)}, marked an error.`, fixes: [fix('Yes, a kill', set(k, { grade: '#' }))] });
          if (y.skill === 'S' && y.grade !== '#' && x.skill === 'R') say('pair', k, { ask: `Was ${its(y)} an ace?`, why: `The pass is marked an error, but the serve is not marked an ace.`, fixes: [fix('Yes, an ace', set(k, { grade: '#' }))] });
        } else if (x.skill === 'B' && x.grade === '#' && H[end - 1] && H[end - 1].skill === 'A' && H[end - 1].grade !== '/') {
          say('pair', end - 1, { ask: `Was ${its(H[end - 1])} blocked?`, why: `The block is marked a stuff, but the attack is not marked blocked.`, fixes: [fix('Yes, blocked', set(end - 1, { grade: '/' }))] });
        }
      } else if (W && L) {
        /* Nothing in the rally is marked as the end of it. */
        const from = (skill) => H.map((y) => y.team === W && y.skill === skill).lastIndexOf(true);
        const [ia, ib] = [from('A'), from('B')];
        const since = (i) => i >= 0 && H.slice(i + 1).every((y) => y.team !== W && y.skill !== 'E' && y.skill !== 'A');
        const fixes = [];
        const lost = L.team !== W;
        const err = lost && 'RDFB'.includes(L.skill) ? [set(l, { grade: '=' })] : [];
        if (lost && since(ib) && ib > ia && H[ib - 1] && H[ib - 1].skill === 'A') fixes.push(fix(`Stuffed by ${name(H[ib])}`, set(ib - 1, { grade: '/' }), set(ib, { grade: '#' }), ...err));
        if (lost && since(ia)) fixes.push(fix(`A kill for ${name(H[ia])}`, set(ia, { grade: '#' }), ...err));
        if (!lost && L.skill === 'A') fixes.push(fix('A kill', set(l, { grade: '#' })));
        if (!lost && L.skill === 'S') fixes.push(fix('An ace', set(l, { grade: '#' })));
        if (!lost && L.skill === 'B') fixes.push(fix('A stuff', set(l, { grade: '#' }), ...(H[l - 1] && H[l - 1].skill === 'A' ? [set(l - 1, { grade: '/' })] : [])));
        if (lost && 'SEAF'.includes(L.skill)) fixes.push(fix(L.skill === 'A' ? 'A hitting error' : L.skill === 'E' ? 'A setting error' : L.skill === 'S' ? 'A serve error' : 'A ball-handling error', set(l, { grade: '=' })));
        if (lost && L.skill === 'A') fixes.push(fix('It was blocked', set(l, { grade: '/' })));
        if (lost && 'DR'.includes(L.skill) && !fixes.length) fixes.push(fix(`${Cap(name(L))} lost it`, set(l, { grade: '=' })));
        say('end', l, { ask: 'How did this rally end?', why: lost ? `The last touch is ${its(L)}, marked as in play, but the point went to the other side.` : `The last touch is ${its(L)}, marked as in play. What came after it is not in the file.`, fixes });
      }

      /* Who touched it, and where. */
      H.forEach((x, i) => {
        const p = H[i - 1];
        const c = court[x.team];
        if (p && p.team === x.team && p.num === x.num && x.num && p.skill !== 'B' && !(p.skill === 'E' && x.skill === 'A')) {
          say('twice', i, { ask: `Who really played this ${WORD[x.skill]}?`, why: `${name(x)} has the ${WORD[p.skill]} and then the ${WORD[x.skill]}, two touches in a row.`, who: { hi: i, team: x.team, nums: people(x) } });
        }
        if (x.skill === 'B' && c && c.has(x.num) && !c.front(x.num)) {
          say('back', i, { ask: 'Who blocked this ball?', why: `${name(x)} is ${c.six.includes(x.num) ? 'in the back row' : 'the libero'} here, so cannot block.`, who: { hi: i, team: x.team, nums: people(x, c.front) } });
        }
        const n = H[i + 1];
        if (n && x.skill === 'E' && n.skill === 'A' && n.team !== x.team && '#+!'.includes(x.grade || '#')) { // a poor set can float over the net and be hit
          const back = known[x.team][n.num];
          say('side', i + 1, { ask: 'Which team hit this ball?', why: `One team sets it and the other team attacks it straight after.`, fixes: back ? [{ ...fix(`${name(n)} of the other team`, set(i + 1, team(x.team))), team: x.team }] : [], who: { hi: i + 1, team: x.team, nums: court[x.team] ? [...court[x.team].six] : Object.keys(known[x.team]), to: x.team } });
        }
        const a = x.attack;
        if (a && a.contact && !a.path.length && !x.rough && x.at) {
          const lane = lanes[a.type];
          const [low, high] = { left: [0, 6], right: [3, 9] }[lane] || [-9, 99];
          if (a.contact[0] < low - 0.01 && lane === 'right') spot(x, i, a, 'left', lane);
          else if (a.contact[0] > high + 0.01 && lane === 'left') spot(x, i, a, 'right', lane);
        }
        if (n && x.t != null && n.t != null && n.t < x.t - 1.2) say('time', i + 1, { ask: 'Is this touch in the right place?', why: `The file puts ${its(n)} ${(x.t - n.t).toFixed(1)} seconds before the touch ahead of it, so its clip starts in the wrong place.`, fixes: [fix('Put it after the touch ahead', set(i + 1, { t: Math.round((x.t + 0.8) * 100) / 100 }))] });
      });
      function spot(x, i, a, at, lane) {
        say('spot', i, { ask: `Where did ${name(x)} hit this ball from?`, why: `It is coded as ${a.type}, a ${lane}-side set, but marked on the ${at} side of the court.`, fixes: [fix(`The ${lane} side: move the mark`, set(i, { at: [Math.round((9 - x.at[0]) * 100) / 100, x.at[1]] }))], lane: at, hit: i });
      }
      // Four touches on one side. A setter who dumps the ball is coded twice for it.
      let run = 0;
      H.forEach((x, i) => {
        const p = H[i - 1];
        run = x.skill === 'B' || x.skill === 'S' ? 0 : p && p.team === x.team && p.skill !== 'B' && p.skill !== 'S' ? run + (p.skill === 'E' && x.skill === 'A' && p.num === x.num ? 0 : 1) : 1;
        if (run === 4) say('four', i, { ask: 'Which of these touches is not real?', why: 'One side has four touches in a row, with no block in between.', cut: [i - 3, i - 2, i - 1, i] });
      });
    });

    absent(pack, all, out);
    return out.sort((a, b) => a.ri - b.ri || a.hi - b.hi);
  }

  /* Players the line-up says are not on the court. A long run of them is a missed substitution, so it is one question. */
  function absent(pack, all, out) {
    const open = new Map();
    const runs = [];
    all.forEach((R, ri) => {
      for (const team of ['A', 'B']) {
        const c = onCourt(pack, R, team);
        const here = new Map();
        if (c) R.hits.forEach((x, hi) => { if (x.team === team && x.num && !c.has(x.num)) { if (!here.has(x.num)) here.set(x.num, []); here.get(x.num).push(hi); } });
        for (const [k, run] of [...open]) if (k[0] === team && (!here.has(k.slice(1)) && R.hits.length > 2 && ri - run.last > 3)) open.delete(k);
        for (const [num, his] of here) {
          const k = team + num;
          let run = open.get(k);
          if (!run || run.set !== R.set) { run = { team, num, set: R.set, first: [ri, his[0]], n: 0, rallies: 0, nums: c.six }; open.set(k, run); runs.push(run); }
          run.n += his.length; run.rallies++; run.last = ri;
        }
      }
    });
    for (const { team, num, first: [ri, hi], n, rallies, nums } of runs) {
      const x = all[ri].hits[hi];
      const id = `court:${x.o != null ? x.o : hi}`;
      if ((all[ri].ok || []).includes(id) || out.some((f) => f.ri === ri && f.hi === hi)) continue;
      out.push({ id, key: `${ri}/${id}`, rule: 'court', ri, hi, fixes: [], who: rallies > 2 ? null : { hi, team, nums: nums.filter((m) => m !== num).sort((a, b) => a - b) },
        ask: rallies > 2 ? `Did #${num} come on here?` : `Who really played this ${WORD[x.skill]}?`,
        why: rallies > 2 ? `#${num} is not in the line-up, but has ${n} touches over the next ${rallies} rallies. The file probably missed a substitution. Nothing in the reports needs that except On court.` : `#${num} is not on the court in this rally, going by the line-up in the file.` });
    }
  }

  /* ---------- the coach's answer ---------- */
  const codes = (H) => H.map((x) => `${x.team}${x.num}${x.skill}${x.grade}`).join(' ');

  // Which attack a pass or dig counts for: the next one by that team, before the ball crosses.
  function swingAfter(H, i) {
    for (let k = i + 1; k < H.length && H[k].team === H[i].team; k++) if (H[k].skill === 'A') return k;
    return -1;
  }

  /*
   * Changes the touches, and the attacks the rest of the app counts. Returns { put, del, map }: attacks to save, attack ids to
   * delete, and where each old touch went (map[old] = new or -1) when some were taken out.
   */
  function apply(pack, attacks, ri, edits, { won } = {}) {
    const R = pack.rallies[ri];
    const H = R.hits;
    if (!R.first) { R.first = codes(H); H.forEach((x, i) => { x.o = i; }); }
    const mine = new Map(attacks.filter((a) => a.rally && a.rally[0] === ri).map((a) => [a.rally[1], a]));
    const seen = H.map((x) => x); // the touch objects, before any come out
    const put = new Set();
    const del = [];
    // A result changed in the film room is the coach's word. It goes into the touches first, so both agree.
    for (const [hi, a] of mine) if (H[hi] && a.result && a.result !== (RESULT[H[hi].grade] || 'dug')) mend(H[hi], { grade: GRADE_OF[a.result] });
    if (won) { R.won = won; R.wonFix = won; }
    for (const e of edits) if (e.set) {
      const x = H[e.hi];
      const was = { ...x };
      mend(x, e.set);
      const a = mine.get(e.hi);
      if (a) { follow(a, x, was, pack); put.add(a); }
      if ('RDF'.includes(x.skill) && x.grade !== was.grade) {
        const k = swingAfter(H, e.hi);
        const b = k > 0 && !H.slice(e.hi + 1, k).some((y) => 'RDF'.includes(y.skill)) && mine.get(k);
        if (b) { b.pass = passOf(pack, attacks, x.grade); put.add(b); }
      }
      if (x.skill === 'E' && x.num !== was.num && mine.get(e.hi + 1) && H[e.hi + 1].team === x.team) { const b = mine.get(e.hi + 1); b.setterNo = x.num; put.add(b); }
    }
    const gone = new Set(edits.flatMap((e) => e.drop || []));
    let map = null;
    if (gone.size) {
      R.hits = H.filter((_, i) => !gone.has(i));
      map = seen.map((x, i) => (gone.has(i) ? -1 : R.hits.indexOf(x)));
      for (const [hi, a] of mine) {
        if (map[hi] < 0) { del.push(a.id); put.delete(a); } else if (map[hi] !== hi) { a.rally = [ri, map[hi]]; put.add(a); }
      }
      for (const k of ['fix', 'ink']) if (R[k]) R[k] = R[k].filter((f) => map[f.i] >= 0).map((f) => ({ ...f, i: map[f.i] }));
    }
    return { put: [...put], del, map };
  }
  function mend(x, set) {
    Object.assign(x, set);
    x.mend = { ...(x.mend || {}), ...set };
  }
  function passOf(pack, attacks, grade) {
    // The coach may have changed what each grade is worth when importing: copy a swing that already has this one.
    for (const a of attacks) {
      if (!a.rally || a.pass == null) continue;
      const H = (pack.rallies[a.rally[0]] || { hits: [] }).hits;
      for (let k = a.rally[1] - 1; k >= 0 && H[k].team === a.team; k--) if ('RDF'.includes(H[k].skill)) { if (H[k].grade === grade && !H[k].mend) return a.pass; break; }
    }
    return (importer.PASS_GRADES.find((g) => g.id === grade) || { pass: null }).pass;
  }
  function follow(a, x, was, pack) {
    const result = RESULT[x.grade] || 'dug';
    if (result !== a.result) {
      a.result = result;
      if (result !== 'kill' && a.shot === 'tool') a.shot = 'hard';
      if (result === 'blocked') { a.touch = a.touch || a.land; a.land = null; }
    }
    if (x.num !== was.num || x.team !== was.team) {
      a.num = x.num;
      a.pos = ((pack.teams[x.team].players || {})[x.num] || {}).pos || null;
    }
    if (x.team !== was.team) {
      a.team = x.team;
      a.from = RL.flipSide(a.from);
      a.rot = x.team === 'A' ? a.rotA : a.rotB;
      a.setterNo = null; a.setter = null;
    }
    if (x.type) a.type = x.type;
    if (x.at !== was.at && !a.path.length) a.contact = x.at;
    if (x.t !== was.t && was.t != null) a.t = Math.round((a.t + x.t - was.t) * 100) / 100;
  }

  /* The coach is happy with this touch as it is. */
  function accept(pack, f) {
    const R = pack.rallies[f.ri];
    if (!R.first) { R.first = codes(R.hits); R.hits.forEach((x, i) => { x.o = i; }); }
    R.ok = [...new Set([...(R.ok || []), f.id])];
  }

  /* Answers given on an older copy of the file, put onto a new import of it. Only where the file still says the same. */
  function again(pack, old, attacks) {
    const done = { put: new Set(), del: new Set() };
    if (!pack || !old || pack.byHand || old.byHand) return { put: [], del: [] };
    const id = (r) => `${r.set}:${r.a}:${r.b}`;
    const now = new Map(pack.rallies.map((r, ri) => [id(r), ri]));
    for (const r of old.rallies) {
      const ri = now.get(id(r));
      if (!r.first || ri == null || codes(pack.rallies[ri].hits) !== r.first) continue;
      const kept = new Map(r.hits.map((x) => [x.o, x]));
      const edits = pack.rallies[ri].hits.flatMap((_, i) => (!kept.has(i) ? [{ drop: [i] }] : kept.get(i).mend ? [{ hi: i, set: kept.get(i).mend }] : []));
      if (edits.length || r.wonFix) { const got = apply(pack, attacks, ri, edits, { won: r.wonFix }); got.put.forEach((a) => done.put.add(a)); got.del.forEach((x) => done.del.add(x)); }
      if (r.ok) { const R = pack.rallies[ri]; if (!R.first) { R.first = r.first; R.hits.forEach((x, i) => { x.o = i; }); } R.ok = r.ok.slice(); }
    }
    return { put: [...done.put], del: [...done.del] };
  }

  VB.check = { flags, apply, accept, again, GRADES, WORD, RESULT };
})(typeof window !== 'undefined' ? window : globalThis);
