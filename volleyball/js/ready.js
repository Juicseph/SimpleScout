/*
 * Which pages have nothing to show yet, and what they are waiting for. The menu grays those out.
 *   VB.ready.why(id)   '' when the page has something on it, or else the reason, in a few words
 * It runs each time a page opens, so a match is counted once and again only after it changed.
 */
(function () {
  const VB = window.VB;
  const { store } = VB;
  const NEED = { sets: 10, teams: 6, swings: 40, people: 6 }; // the same as on the League pages
  const SMALL = 12; // up to so many matches, players are counted one by one

  const kept = new Map(); // match id -> { rev, ... }
  function count(m) {
    const [old, rev] = [kept.get(m.id), store.revOf(m.id)];
    if (old && old.rev === rev && old.m === m) return old;
    const [pack, raw] = [store.ralliesOf(m.id), store.attacksOf(m.id)];
    const rallies = (pack && pack.rallies) || [];
    const told = !!pack && VB.chart.told(pack).length > 0;
    const c = {
      m, rev, told, rallies: rallies.length, swings: { A: 0, B: 0 },
      six: { A: rallies.some((R) => R.six && (R.six.A || []).length === 6), B: rallies.some((R) => R.six && (R.six.B || []).length === 6) },
      rot: { A: rallies.some((R) => R.rotA), B: rallies.some((R) => R.rotB) }, spots: VB.spot.spots(pack, raw).size > 0,
      sets: told ? VB.points.sets(pack, m.bestOf).filter((s) => s.over) : [],
    };
    for (const a of raw) c.swings[a.team === 'A' ? 'A' : 'B']++;
    let stops = null; // takes longer, and only the Team pages ask
    c.stops = () => { if (stops == null) stops = rallies.length ? VB.stops.find(VB.points.list(VB.touches.list(m, pack, raw), m.teamA), m.stops || []).list.length : 0; return stops; };
    kept.set(m.id, c);
    return c;
  }

  const add = 'Add a match first';
  const touches = 'Needs every touch, from a .dvw file or tagged in the film room';
  const plays = 'Needs the rallies, from a .dvw file or tagged under Quick';

  function facts() {
    const { ws, team, scopeMatches, matchesWith } = VB.app;
    const t = team();
    const all = store.matchesOf(ws().id).filter((m) => m.teamA && m.teamB);
    const film = scopeMatches().map((m) => ({ ...count(m), us: m.teamA === t.id ? 'A' : 'B' }));
    return { t, all, film, none: !all.length ? add : !matchesWith(t.id).length ? `No film of ${t.name} yet` : '' };
  }
  const some = (F, test, say) => (F.film.some(test) ? '' : say);
  // Teams with enough swings to say how they play.
  function teamsKnown(F) {
    const n = new Map();
    for (const m of F.all) { const c = count(m); for (const [side, id] of [['A', m.teamA], ['B', m.teamB]]) n.set(id, (n.get(id) || 0) + c.swings[side]); }
    return { n: [...n.values()].filter((x) => x >= NEED.swings).length, mine: n.get(F.t.id) || 0 };
  }
  const there = (n) => `There ${n === 1 ? 'is' : 'are'} ${n}.`;

  const RULES = {
    rallies: (F) => F.none || some(F, (c) => c.rallies, plays),
    attackers: (F) => F.none || some(F, (c) => c.swings[c.us], `No attacks of ${F.t.name} tagged yet`),
    'setter/spot': (F) => F.none || some(F, (c) => c.spots, 'Needs the spot of each set, from a .dvw file'),
    serve: (F) => F.none || some(F, (c) => c.told, touches),
    season: (F) => F.none || some(F, (c) => c.rallies || c.swings[c.us], `Nothing of ${F.t.name} tagged yet`),
    rotations: (F) => F.none || some(F, (c) => c.rot[c.us], 'Needs rotations, from a .dvw file or tagged in the film room'),
    oncourt: (F) => F.none || some(F, (c) => c.six[c.us], 'Needs line-ups, from a .dvw file or tagged in the film room'),
    story: (F) => F.none || some(F, (c) => c.rallies, plays),
    beaten: (F) => F.none || some(F, (c) => c.told, touches) || some(F, (c) => c.sets.some((s) => (c.us === 'A' ? s.a < s.b : s.b < s.a)), `${F.t.name} lost no set in this film`),
    timeouts: (F) => F.none || some(F, (c) => c.rallies, plays) || some(F, (c) => c.stops(), 'No long wait between rallies in this film. You can add stops by hand.'),
    stops: (F) => (F.film.some((c) => (c.m.challenges || []).length) ? '' : RULES.timeouts(F)),
    matchup: (F) => (F.all.length ? '' : 'Needs two teams: add a match first'),
    receive: (F) => (F.all.length ? '' : add),
    averages: (F) => (F.all.length ? '' : add),
    wins: (F) => {
      if (!F.all.length) return add;
      const n = F.all.reduce((k, m) => k + count(m).sets.length, 0);
      return n < NEED.sets ? `Needs ${NEED.sets} finished sets with every touch. ${there(n)}` : '';
    },
    teamslike: (F) => {
      if (F.none) return F.none;
      const { n, mine } = teamsKnown(F);
      return n < NEED.teams ? `Needs ${NEED.teams} teams with ${NEED.swings} swings each. ${there(n)}` : mine < NEED.swings ? `Needs ${NEED.swings} swings of ${F.t.name}` : '';
    },
    playerslike: (F) => {
      if (F.none) return F.none;
      if (F.all.length > SMALL) return ''; // with this much film there are always some
      return VB.views.alikeKnown(VB.library.league(), F.t.id).length ? '' : `Needs ${NEED.people} players at one position with enough film`;
    },
    // One page with two halves: nothing on it only when both are empty.
    alike: (F) => RULES.teamslike(F) && RULES.playerslike(F) && RULES.teamslike(F),
  };
  const SAME = { tendencies: 'attackers', setter: 'attackers', report: 'attackers', defense: 'serve', playbook: 'receive', cards: 'receive' };

  let now = { key: '' };
  function why(id) {
    const { ws, team, scopeMatches } = VB.app;
    if (!ws()) return '';
    const key = [store.rev, ws().id, team() && team().id, scopeMatches().map((m) => m.id).join()].join('|');
    if (now.key !== key) now = { key, said: new Map(), F: team() ? facts() : null };
    const rule = SAME[id] || id;
    if (!RULES[rule]) return '';
    if (!now.F) return add;
    if (!now.said.has(rule)) now.said.set(rule, RULES[rule](now.F));
    return now.said.get(rule);
  }

  VB.ready = { why, NEED };
})();
