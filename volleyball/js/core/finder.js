/*
 * Finds rallies by what happened in them. A search is a list of terms, typed as words or taken from a clip, and every term has
 * to be true of the rally. Pure functions over the rows of `VB.points.list`, seen from one team's side.
 *
 * A term is { k, v, num, text }. num ties it to a player: "#23 2 pass" is a 2 pass by 23 once 23 is a passer. Words nobody knows come back in
 * `lost`, so the page can say so instead of quietly finding the wrong thing.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const T = () => VB.touches;

  const ours = (r) => r.R.hits.filter((h) => h.team === r.team);
  const theirs = (r) => r.R.hits.filter((h) => h.team !== r.team);
  const passIn = (r) => { const h = r.R.hits.find((x, i) => i < 3 && x.skill === 'R'); return h ? { h, p: T().PASS[h.grade] } : null; };

  /* What each kind of term asks of a rally. ctx: { swings: attack rows by rally id, types }. */
  const TESTS = {
    num: (r, v) => ours(r).some((h) => h.num === v),
    them: (r, v) => theirs(r).some((h) => h.num === v),
    did: (r, v) => ours(r).some((h) => h.num === v[0] && h.skill === v[1]),
    ended: (r, v) => r.num === v,
    rot: (r, v) => r.rot === v,
    side: (r, v) => r.serving === (v === 'serve'),
    won: (r, v) => r.won === v,
    set: (r, v) => r.set === v,
    stage: (r, v) => r.stage === v,
    close: (r, v) => Math.abs(r.margin) <= v,
    end: (r, v) => r.end.endsWith('-' + v),
    how: (r, v) => r.end === v,
    by: (r, v) => r.end === v[0] && r.num === v[1],
    first: (r, v) => r.first === v,
    pass: (r, v) => { const p = passIn(r); return !!p && !r.serving && v.includes(p.p); },
    allowed: (r, v) => { const p = passIn(r); return !!p && r.serving && v.includes(p.p); },
    passer: (r, v) => { const p = passIn(r); return !!p && !r.serving && p.h.num === v; },
    long: (r, v) => !r.R.quick && r.R.hits.length >= v,
    short: (r, v) => !r.R.quick && r.R.hits.length <= v,
    type: (r, v, c) => (c.swings.get(r.id) || []).some((a) => a.teamId === r.teamId && a.type === v),
    hit: (r, v, c) => (c.swings.get(r.id) || []).some((a) => a.teamId === r.teamId && a.num === v.num && (!v.type || a.type === v.type) && (!v.lane || a.lane === v.lane) && (!v.shot || a.shotGroup === v.shot) && (!v.result || a.result === v.result)),
    lane: (r, v, c) => (c.swings.get(r.id) || []).some((a) => a.teamId === r.teamId && a.lane === v),
    shot: (r, v, c) => (c.swings.get(r.id) || []).some((a) => a.teamId === r.teamId && (a.shot === v || a.shotGroup === v)),
  };
  // Things a rally has only one of. Two of them in a search mean either: "rotation 1, rotation 2".
  const EITHER = ['rot', 'set', 'stage', 'won', 'side', 'end', 'how', 'pass', 'allowed'];
  const kindOf = (t) => (t.k === 'end' ? 'how' : t.k);
  function find(points, terms, ctx) {
    const groups = [];
    for (const t of terms) { const g = EITHER.includes(t.k) && groups.find((x) => kindOf(x[0]) === kindOf(t)); if (g) g.push(t); else groups.push([t]); }
    return points.filter((r) => groups.every((g) => g.some((t) => TESTS[t.k](r, t.v, ctx))));
  }

  /* Attack rows by the rally they are in, to look up set types and shots. */
  function context(attackRows, types) {
    const swings = new Map();
    for (const a of attackRows) { if (!a.a.rally) continue; const id = `${a.m.id}:${a.a.rally[0]}`; if (!swings.has(id)) swings.set(id, []); swings.get(id).push(a); }
    return { swings, types };
  }

  const SKILL = { S: 'serves', R: 'passes', E: 'sets', A: 'attacks', B: 'blocks', D: 'digs' };
  const WORDS = [
    [/^(?:rotation|rot|r)\s?([1-6])\b/, (m) => ({ k: 'rot', v: +m[1], text: `Rotation ${m[1]}` })],
    [/^(?:([0-3])\s?(?:-|–|or|to)\s?([0-3]))\s?pass(?:es)?\b/, (m) => { const [a, b] = [+m[1], +m[2]].sort(); return { k: 'pass', v: [0, 1, 2, 3].filter((x) => x >= a && x <= b), text: `${a}–${b} pass` }; }],
    [/^([0-3])\s?pass(?:es)?\b/, (m) => ({ k: 'pass', v: [+m[1]], text: `${m[1]} pass` })],
    [/^perfect pass(?:es)?\b/, () => ({ k: 'pass', v: [3], text: '3 pass' })],
    [/^(?:good pass(?:es)?|in[ -]system)\b/, () => ({ k: 'pass', v: [2, 3], text: 'In system' })],
    [/^(?:(?:bad|poor) pass(?:es)?|out[ -]of[ -]system)\b/, () => ({ k: 'pass', v: [0, 1], text: 'Out of system' })],
    [/^set\s?([1-5])\b/, (m) => ({ k: 'set', v: +m[1], text: `Set ${m[1]}` })],
    [/^(?:lost(?: the)?(?: point| rally)?|losing|lose)\b/, () => ({ k: 'won', v: false, text: 'Lost' })],
    [/^(?:won(?: the)?(?: point| rally)?|winning|win)\b/, () => ({ k: 'won', v: true, text: 'Won' })],
    [/^(?:got aced|aced)\b/, () => ({ k: 'how', v: 'lost-ace', text: 'Got aced' })],
    [/^(?:got blocked|blocked|stuffed)\b/, () => ({ k: 'how', v: 'lost-block', text: 'Got blocked' })],
    [/^(?:their|opponent) (?:hitting |serving |serve )?errors?\b/, () => ({ k: 'how', v: 'won-error', text: 'Their error' })],
    [/^(?:our|own) errors?\b/, () => ({ k: 'how', v: 'lost-error', text: 'Own error' })],
    [/^their kills?\b/, () => ({ k: 'how', v: 'lost-kill', text: 'Their kill' })],
    [/^(?:first[ -]?ball|first swing) kills?\b/, () => ({ k: 'first', v: true, text: 'First-ball kill' })],
    [/^kills?\b/, () => ({ k: 'how', v: 'won-kill', text: 'Kill' })],
    [/^aces?\b/, () => ({ k: 'how', v: 'won-ace', text: 'Ace' })],
    [/^(?:stuff )?blocks?\b/, () => ({ k: 'how', v: 'won-block', text: 'Stuff block' })],
    [/^errors?\b/, () => ({ k: 'end', v: 'error', text: 'Error' })],
    [/^(?:allow(?:ed|ing)?|forc(?:ed|ing)) (?:an? )?([0-3]) pass(?:es)?\b/, (m) => ({ k: 'allowed', v: [+m[1]], text: `Forced a ${m[1]} pass` })],
    [/^(?:serving|on serve|our serve)\b/, () => ({ k: 'side', v: 'serve', text: 'Serving' })],
    [/^(?:receiving|serve receive|side[ -]?out|receive)\b/, () => ({ k: 'side', v: 'receive', text: 'Receiving' })],
    [/^(?:early|middle of the set|late)\b/, (m) => { const id = m[0][0] === 'm' ? 'middle' : m[0]; return { k: 'stage', v: id, text: { early: 'Early in the set', middle: 'Middle of the set', late: 'Late in the set' }[id] }; }],
    [/^(?:close|tight)(?: score| game)?\b/, () => ({ k: 'close', v: 2, text: 'Within 2 points' })],
    [/^long(?: rall(?:y|ies))?\b/, () => ({ k: 'long', v: 10, text: 'Long rally' })],
    [/^short(?: rall(?:y|ies))?\b/, () => ({ k: 'short', v: 4, text: 'Short rally' })],
    [/^(?:to )?(?:the )?(left|middle|right)(?: side| pin| attacks?)?\b/, (m) => ({ k: 'lane', v: m[1], text: `Attack from the ${m[1]}` })],
    [/^(?:the )?back[ -]row(?: attacks?)?\b/, () => ({ k: 'lane', v: 'back', text: 'Back-row attack' })],
    [/^(line|cross)(?: shots?)?\b/, (m) => ({ k: 'shot', v: m[1], text: m[1] === 'line' ? 'Line shot' : 'Cross shot' })],
    [/^(tip|roll|tool)s?(?: shots?)?\b/, (m) => ({ k: 'shot', v: m[1], text: { tip: 'Tip', roll: 'Roll shot', tool: 'Tool' }[m[1]] })],
    [/^(?:off[ -]?speed)(?: shots?)?\b/, () => ({ k: 'shot', v: 'off', text: 'Off-speed' })],
  ];
  const DOES = [[/^(?:serv(?:es?|ed|ing))\b/, 'S'], [/^(?:pass(?:es|ed|ing)?)\b/, 'R'], [/^(?:sets?|setting)\b/, 'E'], [/^(?:attack(?:s|ed|ing)?|hits?|hitting|swings?|swinging)\b/, 'A'], [/^(?:block(?:s|ing))\b/, 'B'], [/^(?:digs?|dug|digging)\b/, 'D']];
  const FILLER = /^(?:and|the|a|an|in|on|with|when|where|who|that|of|by|from|for|rall(?:y|ies)|points?|we|they|all|every|our|is|was|to|after|during|show me|show|find|clips?|plays?)\b/;

  /*
   * Typed words to terms. who: { roster: [{ num, name }], types }. "vs #7" or "their #7" is a player on the other side.
   * A number and then what they did, such as "#23 passes", is one term.
   */
  function parse(text, { roster = [], types = [] } = {}) {
    let s = String(text || '').toLowerCase().replace(/[’']/g, '').trim();
    const terms = [];
    const lost = [];
    const names = roster.filter((p) => p.name).flatMap((p) => { const full = p.name.toLowerCase().replace(/[’'.]/g, '').replace(/\s+/g, ' ').trim(); const last = full.split(' ').pop(); return last.length > 2 ? [[full, p], [last, p]] : [[full, p]]; }).sort((a, b) => b[0].length - a[0].length);
    const setNames = types.filter((t) => t.id !== 'Other' && !/^\d$/.test(t.id)).map((t) => [t.id.toLowerCase(), t]);
    const add = (t) => { if (!terms.some((x) => x.k === t.k && JSON.stringify(x.v) === JSON.stringify(t.v))) terms.push(t); };
    const eat = (n) => { s = s.slice(n).replace(/^[\s,;.]+/, ''); };
    const player = (num, p, them) => {
      if (them) return add({ k: 'them', v: num, text: `Their #${num}` });
      const d = DOES.find(([re]) => re.test(s));
      // "#23 2 pass" already says pass; the pass term below picks up who it was
      const name = `#${num}`;
      if (d) { eat(s.match(d[0])[0].length); return add({ k: 'did', v: [num, d[1]], text: `${name} ${SKILL[d[1]]}` }); }
      return add({ k: 'num', v: num, text: `${name} plays the ball` });
    };
    eat(0);
    while (s) {
      let m = s.match(/^(?:(their|vs\.?|against|opponent|opposing)\s+)?(?:#|no\.? ?|number )(\d{1,2})\b/);
      if (m) { eat(m[0].length); player(m[2], null, !!m[1]); continue; }
      const nm = names.find(([n]) => s.startsWith(n) && !/^[a-z0-9]/.test(s.slice(n.length)));
      if (nm) { eat(nm[0].length); player(nm[1].num, nm[1]); continue; }
      const st = setNames.find(([n]) => s.startsWith(n) && !/^[a-z0-9]/.test(s.slice(n.length).replace(/^s(?![a-z0-9])/, '')));
      if (st) { eat(st[0].length + (/^s(?![a-z0-9])/.test(s.slice(st[0].length)) ? 1 : 0)); eat((s.match(/^(?:sets?|balls?)\b(?!\s?\d)/) || [''])[0].length); add({ k: 'type', v: st[1].id, text: `${st[1].id} set` }); continue; }
      const w = WORDS.map(([re, f]) => [s.match(re), f]).find(([x]) => x);
      if (w) { eat(w[0][0].length); add(w[1](w[0])); continue; }
      m = s.match(FILLER);
      if (m) { eat(m[0].length); continue; }
      m = s.match(/^\S+/);
      lost.push(m[0].replace(/[,;.]+$/, ''));
      eat(m[0].length);
    }
    return { terms: settle(terms), lost };
  }

  // One player and one swing: "#23 line lost" means their line shot, not anyone's. The same for a pass.
  function settle(terms) {
    const who = terms.filter((t) => t.k === 'num' || (t.k === 'did' && t.v[1] === 'A'));
    // "#23 kill" is a kill by 23, and "their #11 kill" is one against us.
    const named = terms.filter((t) => t.k === 'num' || t.k === 'them');
    const how = terms.filter((t) => t.k === 'how' || t.k === 'end');
    if (named.length === 1 && how.length === 1) {
      const them = named[0].k === 'them';
      const end = { 'won-kill': 'kill', 'won-ace': 'ace', 'won-block': 'block', error: 'error' }[how[0].v];
      if (end) {
        const v = `${(end === 'error') !== them ? 'lost' : 'won'}-${end}`;
        return terms.filter((t) => t !== how[0]).map((t) => (t === named[0] ? { k: 'by', v: [v, t.v], text: `${{ kill: 'Kill', ace: 'Ace', block: 'Stuff block', error: 'Error' }[end]} by ${them ? 'their ' : ''}#${t.v}` } : t));
      }
    }
    const asPasser = terms.filter((t) => t.k === 'did' && t.v[1] === 'R');
    if (asPasser.length === 1 && terms.some((t) => t.k === 'pass')) return terms.map((t) => (t === asPasser[0] ? { k: 'passer', v: t.v[0], text: `Pass by #${t.v[0]}` } : t));
    const bits = terms.filter((t) => ['type', 'lane', 'shot'].includes(t.k));
    if (who.length !== 1 || !bits.length) return terms;
    const num = who[0].k === 'num' ? who[0].v : who[0].v[0];
    const v = { num };
    for (const b of bits) v[b.k] = b.k === 'shot' && b.v !== 'line' && b.v !== 'cross' && b.v !== 'tool' ? 'off' : b.v;
    return terms.filter((t) => t !== who[0] && !bits.includes(t)).concat({ k: 'hit', v, text: `#${num}: ${bits.map((b) => b.text.toLowerCase()).join(', ')}` });
  }

  /*
   * Terms for "more like this", most telling first. row: an attack, a touch or a whole rally. The page drops them from the end
   * until enough rallies are left.
   */
  function like(row, point) {
    const out = [];
    const add = (k, v, text) => out.push({ k, v, text });
    const p = point && passIn(point);
    if (row.point) {
      if (row.quick) add('won', row.won, row.won ? 'Won' : 'Lost'); else add('how', row.end, `${VB.points.ENDS.find((e) => e.id === row.end)?.label || 'Same ending'}`);
      if (p && !row.serving && p.p != null) add('pass', p.p >= 2 ? [2, 3] : [0, 1], p.p >= 2 ? 'In system' : 'Out of system');
      add('rot', row.rot, `Rotation ${row.rot}`);
      add('side', row.serving ? 'serve' : 'receive', row.serving ? 'Serving' : 'Receiving');
      if (row.stage === 'late') add('stage', 'late', 'Late in the set');
    } else if (row.touch) {
      const n = row.num;
      if (n) add('did', [n, row.kind], `#${n} ${SKILL[row.kind] || 'plays the ball'}`);
      if (row.kind === 'R' && p) add('pass', p.p >= 2 ? [2, 3] : [0, 1], p.p >= 2 ? 'In system' : 'Out of system');
      if (row.won != null) add('won', row.won, row.won ? 'Won' : 'Lost');
      add('rot', row.rot, `Rotation ${row.rot}`);
    } else {
      if (row.num) add('hit', { num: row.num, ...(row.type && row.type !== 'Other' ? { type: row.type } : {}), ...(row.shotGroup && row.shotGroup !== 'hard' ? { shot: row.shotGroup } : {}) }, `#${row.num}: ${[row.type && row.type !== 'Other' ? `${row.type} set` : '', { line: 'line', cross: 'cross', off: 'off-speed', tool: 'tool' }[row.shotGroup] || ''].filter(Boolean).join(', ') || 'attacks'}`);
      if (row.result) add('won', row.result === 'kill' ? true : point ? point.won : row.result === 'dug' ? null : false, '');
      const w = out[out.length - 1];
      if (w.k === 'won') { if (w.v == null) out.pop(); else w.text = w.v ? 'Won' : 'Lost'; }
      if (p && !(point && point.serving) && p.p != null) add('pass', p.p >= 2 ? [2, 3] : [0, 1], p.p >= 2 ? 'In system' : 'Out of system');
      if (row.rot) add('rot', row.rot, `Rotation ${row.rot}`);
    }
    return out;
  }
  /* Drops the least telling terms until at least `least` rallies match, keeping the first. */
  function widen(points, terms, ctx, least = 4) {
    let now = terms.slice();
    while (now.length > 1 && find(points, now, ctx).length < least) now = now.slice(0, -1);
    return now;
  }

  // Whether two of a kind mean either of them, like two rotations, and not both, like two players.
  const widens = (a, b) => EITHER.includes(a.k) && kindOf(a) === kindOf(b);

  VB.finder = { widens, parse, find, context, like, widen, TESTS };
})(typeof window !== 'undefined' ? window : globalThis);
