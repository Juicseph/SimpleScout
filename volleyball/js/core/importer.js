/*
 * Reads match files made by other scouting tools:
 *   .dvw  DataVolley scout file (VolleyMetrics exports these)
 *   .xml  VolleyMetrics clip list (Sportscode layout)
 *
 * Both come out in one shape, with attacks in the app's own court frame. The
 * .dvw knows more: set codes, click-precise contact and landing, line-ups. The
 * .xml knows contact time to a fraction of a second. Given both, the .dvw is
 * used and only its times are sharpened.
 *
 * Neither file says how an attacker approached, so no run is ever made up.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const { geo, rally } = VB;

  const round = (n) => Math.round(n * 100) / 100;
  const other = rally.other;
  const GRADE = { Perfect: '#', Positive: '+', Average: '!', Poor: '-', Incomplete: '/', Fail: '=' };
  const RESULT = { '#': 'kill', '=': 'error', '/': 'blocked' };

  // How the file's six pass grades become 0 to 3. The import screen can change it.
  const PASS_GRADES = [
    { id: '#', label: 'Perfect', pass: 3 }, { id: '+', label: 'Positive', pass: 2 }, { id: '!', label: 'OK, no quick', pass: 2 },
    { id: '-', label: 'Poor', pass: 1 }, { id: '/', label: 'Overpass', pass: 0 }, { id: '=', label: 'Error', pass: 0 },
  ];

  // Sets these files tell apart that the starting list does not.
  const EXTRA_TYPES = [
    { id: 'X', key: 'x', name: 'Fast right side', lane: 'right' },
    { id: 'Back 1', key: '2', name: 'Quick behind setter', lane: 'middle' },
    { id: 'Left', key: 'l', name: 'Left side, tempo unknown', lane: 'left' },
    { id: 'Right', key: 'r', name: 'Right side, tempo unknown', lane: 'right' },
  ];
  const TYPE_OF_CODE = {
    V5: '4', X5: 'Go', V6: '5', X6: 'X', X1: '1', XM: '1', XC: '1', XD: '1', XL: '1', X2: 'Back 1', X7: '31', XG: '31',
    CB: 'Slide', CF: 'Slide', CS: 'Slide', XS: 'Slide', VP: 'Pipe', XP: 'Pipe', V8: 'D', X8: 'D', PP: 'Dump',
  };
  function guessType(code, def) {
    if (TYPE_OF_CODE[code]) return TYPE_OF_CODE[code];
    if (!def) return 'Other';
    if (def.tempo === 'N') return 'Slide';
    if (def.pos === 'S') return 'Dump';
    if (def.pos === 'C') return def.side === 'L' ? 'Back 1' : '1';
    const fast = def.tempo === 'T';
    return { 4: fast ? 'Go' : '4', 2: fast ? 'X' : '5', 8: 'Pipe', 9: 'D' }[def.zone] || 'Other';
  }

  /* ---------- court ---------- */
  // DataVolley's 100 x 100 grid, always drawn with the ball travelling up.
  function gridPoint(code) {
    if (!/^\d{4}$/.test(code || '')) return null;
    const n = (Number(code) || 10000) - 1;
    return [round(((n % 100) - 9.5) * (9 / 80)), round((Math.floor(n / 100) - 49.5) * (9 / 40))];
  }
  // Middle of a zone, or of its quarter: A right back, B right front, C left front, D left back.
  function zoneMiddle(zone, sub, ownSide) {
    const row = geo.GRID9.findIndex((r) => r.includes(Number(zone)));
    if (row < 0) return null;
    const col = geo.GRID9[row].indexOf(Number(zone));
    const [dx, dy] = { A: [-0.75, 0.75], B: [-0.75, -0.75], C: [0.75, -0.75], D: [0.75, 0.75] }[sub] || [0, 0];
    const [x, y] = [col * 3 + 1.5 + dx, row * 3 + 1.5 + dy];
    return ownSide ? [9 - x, -y] : [x, y];
  }

  /*
   * Line or cross, for a hard ball from either pin: within about 15 degrees of
   * straight ahead is line. Balls from the middle get neither, because the
   * words mean nothing firm there.
   */
  function lineOrCross(contact, aim) {
    if (!contact || !aim || (contact[0] > 3 && contact[0] < 6)) return null;
    const dy = aim[1] - contact[1];
    if (dy < 0.5) return null;
    const inward = (aim[0] - contact[0]) * (contact[0] <= 3 ? 1 : -1);
    return inward / dy < 0.27 ? 'line' : 'cross';
  }

  /* ---------- .dvw ---------- */
  function shortName(first, last, num) {
    if (!last || last === num || /^player$/i.test(first)) return '';
    return first ? `${first[0]}. ${last}` : last;
  }
  const blankPlayer = (name = '') => ({ name, libero: false, role: null, played: false, S: 0, R: 0, E: 0, A: 0, B: 0, D: 0, F: 0 });

  function dateOf(text, name, usStyle) {
    const iso = /(\d{4})-(\d\d)-(\d\d)/.exec(name || '');
    if (iso) return iso[0];
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text || '');
    if (!m) return null;
    let [d, mo] = usStyle ? [m[2], m[1]] : [m[1], m[2]];
    if (+mo > 12) [d, mo] = [mo, d];
    return `${m[3]}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // Files coded by zone, not by clicks: the middle of the zone, marked as rough.
  function zoned(hit, code) {
    const [from, to, sub] = [code[9], code[10], code[11]];
    if ('EB'.includes(hit.skill)) hit.at = zoneMiddle(to, sub, true) || zoneMiddle(from, null, true);
    else if (hit.skill === 'S') { const x = { 1: 7.8, 9: 6.2, 6: 4.5, 7: 2.8, 5: 1.2 }[from]; hit.at = x ? [x, -9.4] : null; hit.to = zoneMiddle(to, sub); }
    else { if (hit.skill === 'A') hit.at = zoneMiddle(from, null, true); hit.to = zoneMiddle(to, sub); }
    if (hit.at || hit.to) hit.rough = true;
  }

  function parseDvw(text, fileName) {
    const sec = {};
    let at = null;
    for (const line of text.split(/\r?\n/)) {
      const m = /^\[3(.+)\]$/.exec(line.trim());
      if (m) sec[(at = m[1])] = [];
      else if (at && line) sec[at].push(line.split(';'));
    }
    if (!sec.SCOUT || !sec.TEAMS || sec.TEAMS.length < 2) throw new Error(`${fileName} is not a complete DataVolley file.`);

    const teams = { A: { name: sec.TEAMS[0][1], players: {} }, B: { name: sec.TEAMS[1][1], players: {} } };
    for (const [key, list] of [['A', sec['PLAYERS-H']], ['B', sec['PLAYERS-V']]]) {
      for (const f of list || []) {
        const num = String(Number(f[1]));
        const p = (teams[key].players[num] = blankPlayer(shortName(f[10] || '', f[9] || '', num)));
        p.libero = /L/.test(f[12] || '') || f[13] === '1';
        p.role = { 1: 'DS', 2: 'OH', 3: 'OPP', 4: 'MB', 5: 'S' }[f[13]] || null;
      }
    }
    const defs = new Map((sec.ATTACKCOMBINATION || []).map((f) => [f[0], { zone: f[1], side: f[2], tempo: f[3], name: f[4], pos: f[8] }]));

    const attacks = [];
    let score = [0, 0];
    let final = score;
    let serve = null;
    let touches = []; // this rally so far
    let clock0 = null;
    let timed = true;
    const rallies = []; // every touch, for the 3D view
    let now = null;
    const vm = /GENERATOR-NAM: *VolleyMetrics/i.test(text);
    const player = (t, num) => (teams[t].players[num] = teams[t].players[num] || blankPlayer());
    for (const f of sec.SCOUT) {
      const code = f[0];
      if (/^\*\*\dset/.test(code)) { score = [0, 0]; touches = []; now = null; continue; }
      const pt = /^[*a]p(\d+):(\d+)/.exec(code);
      if (pt) { score = final = [+pt[1], +pt[2]]; touches = []; if (now) now.won = code[0] === '*' ? 'A' : 'B'; now = null; continue; }
      const m = /^([*a])(\d\d)([SREABDF])(.)(.)/.exec(code);
      if (!m) continue;
      const team = m[1] === '*' ? 'A' : 'B';
      const num = String(Number(m[2]));
      const [skill, tempo, grade] = [m[3], m[4], m[5]];
      if (skill === 'S') {
        serve = team;
        touches = [];
        const six = (from) => f.slice(from, from + 6).map((n) => String(Number(n)));
        rallies.push(now = { set: Number(f[8]), a: score[0], b: score[1], serve, rotA: Number(f[9]) || null, rotB: Number(f[10]) || null, six: { A: six(14), B: six(20) }, won: null, hits: [] });
      }
      const p = player(team, num);
      p[skill]++;
      p.played = true;
      const prev = touches[touches.length - 1];
      if (skill === 'B' && prev && prev.attack && prev.team !== team) prev.attack.block = grade;
      const touch = { team, num, skill, grade };
      if (now) {
        const hit = { team, num, skill, tempo, grade, t: f[12] ? Number(f[12]) : null, at: gridPoint(f[4]), mid: gridPoint(f[5]), to: gridPoint(f[6]) };
        if (!hit.at && !hit.to) zoned(hit, code);
        if (skill === 'S' && tempo === 'T' && !vm) hit.kind = 'Topspin'; // VolleyMetrics uses T for a float from near the line
        if (skill === 'A' || skill === 'E') { const c = code.slice(6, 8); if (/^\w\w$/.test(c)) hit.code = c; }
        if (skill === 'A') { if (/[HPT]/.test(code[12])) hit.style = code[12]; if (/\d/.test(code[13])) hit.blockers = Number(code[13]); }
        now.hits.push(hit);
      }
      if (skill === 'A') {
        const clean = (c) => (c && c !== '~' ? c : null);
        const lastTheirs = touches.map((x) => x.team).lastIndexOf(other(team));
        const received = touches.slice(lastTheirs + 1).filter((x) => 'RDF'.includes(x.skill)).pop();
        const [y, mo, s] = (f[7] || '').split('.').map(Number);
        const wall = f[7] ? y * 3600 + mo * 60 + s : null;
        if (clock0 == null) clock0 = wall;
        if (!f[12]) timed = false;
        const a = {
          team, num, set: Number(f[8]), scoreA: score[0], scoreB: score[1], rotA: Number(f[9]) || null, rotB: Number(f[10]) || null, serve,
          video: Number(f[11]) || 1, t: f[12] ? Number(f[12]) : wall != null ? wall - clock0 : attacks.length * 10,
          phase: team !== serve && touches.every((x) => x.skill === 'S' || (x.team === team && x.skill !== 'A')) ? 'first' : 'trans',
          grade: received ? received.grade : null,
          setterNo: prev && prev.team === team && prev.skill === 'E' ? prev.num : null,
          code: defs.has(code.slice(6, 8)) ? code.slice(6, 8) : '~~', tempo,
          style: clean(code[12]), result: RESULT[grade] || 'dug',
          contact: gridPoint(f[4]) || zoneMiddle(code[9], null, true), touch: gridPoint(f[5]), land: gridPoint(f[6]) || zoneMiddle(code[10], code[11]),
          lineup: (team === 'A' ? f.slice(14, 20) : f.slice(20, 26)).map((n) => String(Number(n))),
        };
        a.lineup.forEach((n) => { if (teams[team].players[n]) teams[team].players[n].played = true; });
        if (now) a.rally = [rallies.length - 1, now.hits.length - 1];
        attacks.push(a);
        touch.attack = a;
      }
      touches.push(touch);
    }
    if (!attacks.length) throw new Error(`${fileName} has no attacks in it.`);
    const info = (sec.MATCH && sec.MATCH[0]) || [];
    const codes = codeList(attacks, (c) => (defs.get(c) || {}).name, (c) => guessType(c, defs.get(c)));
    return finish({ kind: 'dvw', teams, attacks, rallies, codes, timed, date: dateOf(info[0], fileName, vm), number: info[7] || null, final });
  }

  /* ---------- .xml ---------- */
  const unescape = (t) => t.replace(/&(#x?[0-9a-f]+|lt|gt|quot|apos|amp);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()]));

  function parseXml(text, fileName) {
    const pick = (chunk, tag) => { const m = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(chunk); return m ? unescape(m[1]).trim() : ''; };
    const all = [];
    for (const [, body] of text.matchAll(/<instance>([\s\S]*?)<\/instance>/g)) {
      const label = {};
      for (const [, l] of body.matchAll(/<label>([\s\S]*?)<\/label>/g)) { const g = pick(l, 'group'); if (!(g in label)) label[g] = pick(l, 'text'); }
      all.push({ code: pick(body, 'code'), start: Number(pick(body, 'start')), t: round(Number(pick(body, 'end')) - 3), label });
    }
    const swings = all.filter((x) => / Attack$/.test(x.code) && 'Attack Grade' in x.label);
    const prefixes = [...new Set(swings.map((x) => x.code.slice(0, -7)))];
    if (prefixes.length !== 2) throw new Error(`${fileName} is not a VolleyMetrics clip list. Side Out reads their XML export and .dvw files.`);
    const home = prefixes.find((p) => swings.some((x) => x.code === p + ' Attack' && x.label.Team === 'Home')) || prefixes[0];
    const pre = { A: home, B: prefixes.find((p) => p !== home) };
    const teams = { A: { name: pre.A, players: {} }, B: { name: pre.B, players: {} } };
    const jersey = { A: {}, B: {} };
    const acts = { A: [], B: [] }; // every touch by a team, in time order
    const SKILL = { Serve: 'S', Receive: 'R', Set: 'E', Attack: 'A', Block: 'B', Dig: 'D', Freeball: 'F' };
    for (const x of all) {
      const key = ['A', 'B'].find((k) => x.code.startsWith(pre[k] + ' '));
      const skill = key && SKILL[x.code.slice(pre[key].length + 1)];
      if (!skill) continue;
      if (x.label['Team Name']) teams[key].name = x.label['Team Name'];
      const num = String(Number(x.label[pre[key] + ' Player Jersey']));
      if (num === 'NaN') continue;
      const full = x.label[pre[key] + ' Player Name'] || '';
      const [last, first = ''] = full.split(/,\s*/);
      const p = (teams[key].players[num] = teams[key].players[num] || blankPlayer(shortName(first, last, num)));
      p[skill]++;
      p.played = true;
      if (full) jersey[key][full] = num;
      // Every clip ends 3 s after its touch, except digs: those end with the attack they answer.
      acts[key].push({ skill, num, start: x.start, t: skill === 'D' ? x.t + 0.9 : x.t, label: x.label });
    }
    for (const k of ['A', 'B']) acts[k].sort((p, q) => p.t - q.t);

    // The list never states the score, but it does say who won every rally.
    const rallies = [];
    let [set, a, b] = [0, 0, 0];
    const firsts = all.filter((x) => / Offense First Ball$/.test(x.code) && x.label['Rally Won']).sort((p, q) => p.start - q.start);
    for (const x of firsts) {
      if (Number(x.label.Set) !== set) { set = Number(x.label.Set); a = 0; b = 0; }
      const receiver = x.code.startsWith(pre.A + ' ') ? 'A' : 'B';
      rallies.push({ start: x.start, a, b, serve: other(receiver) });
      if ((x.label['Rally Won'] === 'Won' ? receiver : other(receiver)) === 'A') a++; else b++;
    }

    const ORDER = [1, 6, 5, 4, 3, 2]; // the list numbers rotations in serving order; the app uses the setter's zone
    const attacks = swings.sort((p, q) => p.t - q.t).map((x) => {
      const team = x.code.startsWith(pre.A + ' ') ? 'A' : 'B';
      const L = x.label;
      const r = rallies.filter((q) => q.start <= x.t).pop() || { start: 0, a: 0, b: 0, serve: null };
      const before = (list, skills) => list.filter((q) => skills.includes(q.skill) && q.t < x.t - 0.05 && q.t >= r.start).pop();
      const theirs = before(acts[other(team)], 'A');
      const mine = before(acts[team], 'RDF');
      const got = mine && (!theirs || mine.t >= theirs.t) ? mine.label[{ R: 'Receive Grade', D: 'Dig Grade', F: 'Freeball Grade' }[mine.skill]] : null;
      const block = acts[other(team)].find((q) => q.skill === 'B' && q.start === x.start); // cut to the same start
      const spot = L['To Zone'] ? zoneMiddle(L['To Zone'][0], L['To Zone'][1]) : null;
      const route = L['Middle Route'] || '';
      const where = L['Attack Location'] || '';
      return {
        team, num: String(Number(L[pre[team] + ' Player Jersey'])), set: Number(L.Set), scoreA: r.a, scoreB: r.b,
        rotA: ORDER[L[pre.A + ' Rotation'] - 1] || null, rotB: ORDER[L[pre.B + ' Rotation'] - 1] || null, serve: r.serve,
        video: 1, t: x.t, phase: L.Phase === 'First Ball' ? 'first' : L.Phase ? 'trans' : null, grade: GRADE[got] || null,
        setterNo: jersey[team][L.Assist] || null, code: where === 'Middle' ? `Middle, ${route.toLowerCase()}` : where || '~~',
        tempo: where === 'Middle' ? 'Q' : '', style: { Hit: 'H', Tip: 'T', Shot: 'P' }[L['Attack Style']] || null, result: RESULT[GRADE[L['Attack Grade']]] || 'dug',
        contact: L.Zone ? zoneMiddle(L.Zone[0], L.Zone[1], true) : null,
        // When a block touched it, the list gives the touch and not the landing.
        touch: block ? spot : null, land: block ? null : spot, block: block ? GRADE[block.label['Block Grade']] || '+' : null, lineup: null,
      };
    });
    const guess = (c) => (/slide/.test(c) ? 'Slide' : /back quick/.test(c) ? 'Back 1' : /quick far/.test(c) ? '31' : /^Middle/.test(c) ? '1'
      : { 'Left Side': 'Left', 'Right Side': 'Right', Pipe: 'Pipe', 'Right Side Back': 'D' }[c] || 'Other');
    return finish({ kind: 'xml', teams, attacks, acts, codes: codeList(attacks, (c) => c, guess), timed: true, date: dateOf('', fileName), number: null, final: [a, b] });
  }

  /* ---------- shared ---------- */
  function codeList(attacks, name, guess) {
    const n = new Map();
    for (const a of attacks) n.set(a.code, (n.get(a.code) || 0) + 1);
    return [...n].sort((p, q) => q[1] - p[1]).map(([code, count]) => ({ code: code === '~~' ? '' : code, key: code, name: (code !== '~~' && name(code)) || 'No set code', n: count, type: guess(code) }));
  }

  // Positions and setters are read from what each player did, since the files leave them out.
  function finish(m) {
    for (const key of ['A', 'B']) {
      const mine = m.attacks.filter((a) => a.team === key);
      for (const [num, p] of Object.entries(m.teams[key].players)) {
        const setter = p.role === 'S' || (!p.libero && p.E >= 5 && p.E > p.A && p.R < 5);
        const hits = mine.filter((a) => a.num === num && a.contact);
        const quick = hits.filter((a) => a.tempo === 'Q' || a.tempo === 'N').length;
        const right = hits.filter((a) => a.contact[0] > 6).length;
        p.pos = p.role || (p.libero ? 'DS' : setter ? 'S' : hits.length >= 3 ? (quick > hits.length / 2 ? 'MB' : right > hits.length / 2 ? 'OPP' : 'OH') : p.R + p.D >= 5 && !hits.length ? 'DS' : null);
      }
      const setters = Object.entries(m.teams[key].players).filter(([, p]) => p.pos === 'S').sort((x, y) => y[1].E - x[1].E).map(([n]) => n);
      m.teams[key].setters = setters;
      for (const a of mine) {
        const rot = key === 'A' ? a.rotA : a.rotB;
        // The file's rotation follows one spot in the line-up. When someone else sets
        // (a 6-2, or a sub), the row comes from where that setter is standing.
        const on = a.lineup ? setters.map((n) => [n, a.lineup.indexOf(n) + 1]).filter(([, z]) => z) : [];
        const who = on.find(([n]) => n === a.setterNo) || on.find(([, z]) => rally.setterRow(z) === 'B') || on[0];
        a.setter = who ? rally.setterRow(who[1]) : setters.length > 1 || !rot ? null : rally.setterRow(rot);
      }
      m.teams[key].offense = offenseOf(mine, key, setters);
    }
    const sets = Math.max(...m.attacks.map((a) => a.set));
    const third = m.attacks.filter((a) => a.set === 3).map((a) => Math.max(a.scoreA, a.scoreB));
    m.sets = sets;
    m.bestOf = sets === 3 && Math.max(...third) < 20 ? 3 : 5;
    return m;
  }

  // Two setters who mostly set from the back row while the tracked spot is front row: a 6-2.
  function offenseOf(attacks, key, setters) {
    const front = attacks.filter((a) => a.setter && rally.setterRow(key === 'A' ? a.rotA : a.rotB) === 'F');
    const back = attacks.filter((a) => rally.setterRow(key === 'A' ? a.rotA : a.rotB) === 'B');
    if (setters.length < 2 || front.length < 10 || front.filter((a) => a.setter === 'B').length / front.length < 0.6) return { sys: '51', s: setters };
    const lead = setters.map((n) => [n, back.filter((a) => a.setterNo === n).length]).sort((p, q) => q[1] - p[1])[0][0];
    return { sys: '62', s: [lead, ...setters.filter((n) => n !== lead)] };
  }

  const decode = (bytes) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('windows-1252').decode(bytes); } };
  const isStats = (name) => /\.(dvw|xml)$/i.test(name);
  const numberIn = (name) => (/^\d{4}-\d\d-\d\d_(\d+)_/.exec(name) || [])[1] || null;

  // files: [{ name, text }] for one match, a .dvw, an .xml or both.
  function parse(files) {
    const one = (re, fn) => { const hit = files.filter((f) => re.test(f.name)); if (hit.length > 1) throw new Error('Import one match at a time: one .dvw, one .xml, or both for the same match.'); return hit[0] ? fn(hit[0].text, hit[0].name) : null; };
    const dvw = one(/\.dvw$/i, parseDvw);
    const xml = one(/\.xml$/i, parseXml);
    const m = dvw || xml;
    if (!m) throw new Error('Choose a .dvw or .xml match file.');
    m.number = m.number || numberIn(files[0].name);
    m.files = Object.fromEntries([['dvw', dvw], ['xml', xml]].filter(([, x]) => x).map(([k]) => { const f = files.find((x) => x.name.toLowerCase().endsWith('.' + k)); return [k, { name: f.name, sum: sum(f.text) }]; }));
    if (dvw && xml) {
      m.gap = sameClock(dvw.attacks, xml);
      m.sharpened = sharpen(dvw.attacks, xml.attacks);
      for (const team of ['A', 'B']) sharpenHits(dvw.rallies, team, xml.acts[team]);
      if (m.sharpened < dvw.attacks.length / 2) throw new Error('The .dvw and .xml look like different matches. Import one match at a time.');
    }
    m.key = m.number ? 'no:' + m.number : `${m.date}|${m.teams.A.name}|${m.teams.B.name}`;
    return m;
  }
  // A short mark of what is in a file, to tell when the same one is chosen twice.
  function sum(text) {
    let n = 5381;
    for (let i = 0; i < text.length; i++) n = ((n * 33) ^ text.charCodeAt(i)) >>> 0;
    return n.toString(36) + text.length.toString(36);
  }

  /*
   * Seconds between the clocks of two lists of the same attacks, which differ when the files were made from other copies of
   * the film. Every pair of swings by one player votes, and the true gap is the one most of them agree on. Null when none is.
   */
  function clockGap(one, two) {
    const by = new Map();
    for (const x of two) { const k = x.team + x.num; if (!by.has(k)) by.set(k, []); by.get(k).push(x.t); }
    const votes = new Map();
    const all = [];
    for (const a of one) for (const t of by.get(a.team + a.num) || []) { const d = t - a.t; all.push(d); const n = Math.round(d); votes.set(n, (votes.get(n) || 0) + 1); }
    const near = (n) => (votes.get(n - 1) || 0) + (votes.get(n) || 0) + (votes.get(n + 1) || 0);
    // No gap at all is what to expect, so it wins a tie.
    const top = [...votes.keys()].reduce((best, n) => (near(n) > near(best) || (near(n) === near(best) && Math.abs(n) < Math.abs(best)) ? n : best), 0);
    if (near(top) < Math.max(3, Math.min(one.length, two.length) / 2)) return null;
    const d = all.filter((x) => Math.abs(x - top) <= 1.5).sort((a, b) => a - b);
    const mid = d[Math.floor(d.length / 2)];
    return Math.abs(mid) <= 1 ? 0 : mid;
  }
  // The clip list's times, moved onto the clock of these attacks.
  function sameClock(attacks, xml) {
    const gap = clockGap(attacks, xml.attacks);
    if (gap) for (const x of new Set([...xml.attacks, ...xml.acts.A, ...xml.acts.B])) x.t -= gap;
    return gap;
  }

  function sharpen(attacks, exact) {
    const left = new Set(exact);
    let n = 0;
    for (const a of attacks) {
      let best = null;
      for (const x of left) if (x.team === a.team && x.num === a.num && x.set === a.set && Math.abs(x.t - a.t) <= 1.5 && (!best || Math.abs(x.t - a.t) < Math.abs(best.t - a.t))) best = x;
      if (best) { a.t = best.t; left.delete(best); n++; }
    }
    return n;
  }

  // The clip list also knows when each serve, pass, set and attack was played, to a fraction of a second.
  function sharpenHits(rallies, team, acts) {
    const left = new Set(acts);
    for (const r of rallies) for (const h of r.hits) {
      if (h.team !== team || h.t == null || !'SREA'.includes(h.skill) || (h.mend && h.mend.t != null)) continue; // a time the coach set stays
      let best = null;
      for (const x of left) if (x.skill === h.skill && x.num === h.num && Math.abs(x.t - h.t) <= 1.5 && (!best || Math.abs(x.t - h.t) < Math.abs(best.t - h.t))) best = x;
      if (best) { h.t = best.t; h.exact = true; left.delete(best); }
    }
  }

  /*
   * Turn a parsed file into the app's attacks.
   * types: file code -> set type id; pass: grade -> 0..3; side: where team A
   * attacks from in set 1; videos: the match's videos, in file order.
   */
  function build(m, { match, types, pass, side, lanes }) {
    const nums = [...new Set(m.attacks.map((a) => a.video))].sort((a, b) => a - b);
    return m.attacks.map((x, i) => {
      const a = {
        id: `${match.id}-i${String(i + 1).padStart(4, '0')}`, matchId: match.id, src: m.kind,
        fileIx: nums.indexOf(x.video), videoId: match.videos[nums.indexOf(x.video)].id, t: x.t,
        team: x.team, set: x.set, scoreA: x.scoreA, scoreB: x.scoreB, rotA: x.rotA, rotB: x.rotB, rot: x.team === 'A' ? x.rotA : x.rotB, serve: x.serve,
        num: x.num, pos: (m.teams[x.team].players[x.num] || {}).pos || null, pass: x.grade ? pass[x.grade] : null, phase: x.phase,
        setter: x.setter, setterNo: x.setterNo, setterSet: true, type: types[x.code], shot: null, result: x.result,
        path: [], contact: x.contact, touch: x.touch, land: x.land,
      };
      if (x.rally) a.rally = x.rally;
      // Sides change every set, and at 8 in the deciding set.
      const swapped = (x.set - 1 + (x.set === m.bestOf && Math.max(x.scoreA, x.scoreB) >= 8 ? 1 : 0)) % 2;
      const aSide = swapped ? rally.flipSide(side) : side;
      a.from = x.team === 'A' ? aSide : rally.flipSide(aSide);
      // Blocked straight back: the file marks the block, not where the ball came down.
      if (x.result === 'blocked') { a.touch = x.touch || x.land; a.land = null; }
      // An error marked at the net never got over it.
      if (x.result === 'error' && x.land && x.land[1] < 0.6) a.land = [x.land[0], -0.1];
      const lane = lanes[a.type];
      a.shot = x.style === 'T' ? 'tip' : x.style === 'P' ? 'roll' : x.result === 'kill' && x.block === '=' ? 'tool'
        : x.style === 'H' ? (lane !== 'middle' && lineOrCross(x.contact, x.land)) || 'hard' : null;
      return a;
    });
  }

  // Every touch of a match, for the 3D view. Null when the file does not have them.
  function rallyPack(m) {
    const rallies = (m.rallies || []).map((r) => ({ ...r, hits: r.hits.slice() }));
    if (!rallies.some((r) => r.hits.length > 2)) return null;
    const side = (t) => ({ setters: t.setters, players: Object.fromEntries(Object.entries(t.players).filter(([, p]) => p.played || p.libero).map(([n, p]) => [n, { pos: p.pos || null, libero: !!p.libero }])) });
    return { teams: { A: side(m.teams.A), B: side(m.teams.B) }, rallies };
  }

  /*
   * A coach's 3D spots and drawings, moved onto the rallies of a newer copy of the file. They hang on a
   * touch, so they only move across when that rally still has the same touch in the same place.
   */
  function carry(pack, old) {
    if (!pack || !old) return pack;
    const id = (r) => `${r.set}:${r.a}:${r.b}`;
    const now = new Map(pack.rallies.map((r) => [id(r), r]));
    for (const r of old.rallies) {
      const to = (r.fix || r.ink) && now.get(id(r));
      if (!to) continue;
      const same = (x) => { const [a, b] = [r.hits[x.i], to.hits[x.i]]; return a && b && a.skill === b.skill && a.team === b.team && a.num === b.num; };
      for (const k of ['fix', 'ink']) { const kept = (r[k] || []).filter(same); if (kept.length) to[k] = kept; }
    }
    return pack;
  }

  VB.importer = { parse, build, rallyPack, carry, sharpen, sharpenHits, clockGap, decode, isStats, gridPoint, zoneMiddle, lineOrCross, PASS_GRADES, EXTRA_TYPES };
})(typeof window !== 'undefined' ? window : globalThis);
