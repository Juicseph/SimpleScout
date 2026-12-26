/*
 * The matches as a scoreboard: one line each, the coach's own team on top and everyone else under it by week. The columns line up, so
 * scores, sets, hitting and passing can be read straight down.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const L = VB.league;

  const PAGE = 40; // lines put up at once
  const MINE = 5; // the newest matches of the coach's own team, before "Show all"
  const CALM = 8; // so many matches need no weeks
  const see = {}; // what is being looked for, for each workspace, while the app is open

  const noon = (d) => new Date(d + 'T12:00');
  const say = (d, how) => d.toLocaleDateString(undefined, how);
  const monday = (d) => { const x = noon(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  function week(d) {
    const from = monday(d), to = new Date(from);
    to.setDate(to.getDate() + 6);
    return `${say(from, { month: 'short', day: 'numeric' })} – ${say(to, from.getMonth() === to.getMonth() ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}, ${to.getFullYear()}`;
  }

  /* The list, and what sifts it when there are many: { tools, list }. */
  VB.views.matchList = function matchList(ws, matches) {
    const list = h('div', { class: 'matches' });
    const tools = h('div', { class: 'matches-sift' });
    const teams = [...new Set(matches.flatMap((m) => [m.teamA, m.teamB]))].map((id) => store.data.teams.get(id)).filter(Boolean);
    const now = (see[ws.id] = see[ws.id] || { conf: 'all', typed: '', n: PAGE, lacks: '', all: false });
    const more = h('div', { class: 'row matches-more' });
    const count = h('span', { class: 'muted', role: 'status' });
    const home = VB.app.home();
    const groups = VB.conf.group(teams, home && VB.conf.of(home));
    if (now.conf !== 'all' && !groups.some((g) => g.id === now.conf)) now.conf = 'all';
    const inConf = () => (now.conf === 'all' ? teams : groups.find((g) => g.id === now.conf).teams);
    // What each match is missing, looked up once for this page.
    const holes = new Map(ws.id === VB.SAMPLE.workspace.id ? [] : matches.map((m) => [m, VB.files.lacks(m)]));
    const lacking = (k) => [...holes].filter(([, l]) => l.includes(k)).map(([m]) => m);
    if (now.lacks && !lacking(now.lacks).length) now.lacks = '';
    const get = h('span', { class: 'matches-get' });
    list.classList.toggle('whole', ![...holes.keys()].some((m) => VB.files.label(m))); // nothing is missing: no column for it
    const isMine = (m) => !!home && (m.teamA === home.id || m.teamB === home.id);
    const newest = matches[0] && matches[0].date ? noon(matches[0].date).getFullYear() : null;

    function paint() {
      const ids = new Set((now.typed.trim() ? VB.conf.find(inConf(), now.typed) : inConf()).map((t) => t.id));
      const hits = matches.filter((m) => (ids.has(m.teamA) || ids.has(m.teamB)) && (!now.lacks || holes.get(m).includes(now.lacks)));
      const mine = hits.filter(isMine);
      const rest = hits.filter((m) => !isMine(m));
      const kept = now.all || now.typed.trim() || mine.length <= MINE + 1 ? mine : mine.slice(0, MINE);
      const day = (m, weeks) => (!m.date ? 'No date' : weeks ? `${say(noon(m.date), { weekday: 'short' })} ${noon(m.date).getDate()}` : say(noon(m.date), noon(m.date).getFullYear() === newest ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: '2-digit' }));
      const out = [];
      if (mine.length) {
        out.push(h('section', { class: 'my-matches', 'aria-label': home.name }, band(home, matches.filter(isMine)), kept.map((m) => row(m, day(m), home)),
          kept.length < mine.length ? h('button', { type: 'button', class: 'linkbtn mine-all', onclick: () => { now.all = true; paint(); const next = list.querySelectorAll('.my-matches .match-main')[MINE]; if (next) next.focus({ preventScroll: true }); } }, `Show all ${mine.length}`) : null));
      }
      const weeks = rest.length > CALM;
      const shown = rest.slice(0, now.n);
      const each = new Map(); // week -> how many matches it has in all
      if (weeks) for (const m of rest) { const w = m.date ? week(m.date) : 'No date'; each.set(w, (each.get(w) || 0) + 1); }
      let at = null;
      for (const m of shown) {
        const w = weeks && (m.date ? week(m.date) : 'No date');
        if (weeks && w !== at) { at = w; out.push(h('h2', { class: 'week' }, w, h('span', {}, ui.count(each.get(w), 'match', 'matches')))); }
        out.push(row(m, day(m, weeks)));
      }
      if (hits.length) out.unshift(columns());
      else out.push(h('p', { class: 'muted matches-none' }, now.lacks ? 'None of these matches is missing that.' : `No matches of “${now.typed.trim()}”${now.conf === 'all' ? '' : ` in the ${VB.conf.label(now.conf)}. Choose all conferences to look further`}.`));
      ui.swap(list, ...out);
      ui.swap(more, ...(rest.length > now.n ? [h('button', { type: 'button', class: 'btn', onclick: () => { const from = now.n; now.n += PAGE; paint(); const next = list.querySelectorAll('.match:not(.of-mine) .match-main')[from]; if (next) next.focus({ preventScroll: true }); } }, `Show ${Math.min(PAGE, rest.length - now.n)} more`), h('span', { class: 'muted small' }, `${now.n} of ${rest.length}`)] : []));
      count.textContent = `${ui.count(hits.length, 'match', 'matches')}${hits.length < matches.length ? ` of ${matches.length}` : ''}`;
      ui.swap(get, ...(now.lacks && hits.length ? [
        h('button', { type: 'button', class: 'linkbtn', title: 'Date, teams, match number and what is missing, as a spreadsheet', onclick: () => ui.download(`Missing files, ${ws.name}.csv`, '\ufeff' + VB.files.sheet(hits), 'text/csv') }, 'Save as a list')] : []));
    }
    paint();
    if (matches.length <= VB.teams.FEW) return { list: [list] };
    const again = () => { now.n = PAGE; paint(); };
    tools.append(...[
      groups.length > 1 ? ui.select([{ value: 'all', label: `All conferences (${matches.length})` }, ...groups.map((g) => ({ value: g.id, label: `${g.name} (${VB.teams.matchesIn(g.teams).length})` }))], now.conf, (v) => { now.conf = v; again(); }, { 'aria-label': 'Conference' }) : null,
      h('input', { type: 'search', value: now.typed, placeholder: 'Find a team', 'aria-label': 'Find the matches of a team', oninput: (e) => { now.typed = e.target.value; again(); } }),
      [...holes.values()].some((l) => l.length) ? ui.select([{ value: '', label: 'With or without files' }, ...['xml', 'dvw', 'both', 'film'].map((k) => ({ value: k, label: `${VB.files.LACKS[k]} (${lacking(k).length})` })).filter((o) => !o.label.endsWith('(0)'))], now.lacks, (v) => { now.lacks = v; again(); }, { 'aria-label': 'Matches that are missing a file' }) : null, count, get,
      home ? null : h('button', { type: 'button', class: 'linkbtn', onclick: () => VB.teams.mine() }, 'Choose my team')].filter(Boolean));
    return { tools, list: [list, more] };
  };

  const columns = () => h('div', { class: 'match-cols', 'aria-hidden': 'true' }, h('span', {}, 'Sets'), h('span', {}, 'Hitting'), h('span', {}, 'Passing'));

  /* The coach's own team: its band, with how it is doing. */
  function band(team, ms) {
    const went = ms.map((m) => result(m, m.teamA === team.id ? 'a' : 'b').won);
    const [won, lost] = [true, false].map((x) => went.filter((w) => w === x).length);
    const c = VB.tone.team(team.colors);
    return h('header', { class: 'mine-band', style: { background: c.band, color: c.ink, '--stripe': c.stripe } }, h('span', { class: 'mine-logo' }, VB.teams.badge(team)), h('h2', {}, team.name),
      won + lost > 1 ? h('span', {}, `${won} won, ${lost} lost`) : null, h('span', { class: 'grow' }),
      h('button', { type: 'button', class: 'linkbtn', onclick: () => VB.teams.mine() }, 'Change my team'));
  }

  const setsOf = (m) => VB.points.sets(store.ralliesOf(m.id), m.bestOf);
  const result = (m, side) => VB.season.result(setsOf(m), m.bestOf, side);

  /*
   * One match. mine: the coach's own team, whose numbers then come first; its name is on the band already, so only the other one is
   * written. Without it: both teams, the first one of the match first.
   */
  function row(m, day, mine) {
    const atts = store.attacksOf(m.id);
    const pack = store.ralliesOf(m.id);
    const some = atts.length || (pack && pack.rallies.length); // anything tagged at all
    const order = mine && m.teamB === mine.id ? ['B', 'A'] : ['A', 'B']; // whose numbers come first
    const T = { A: store.data.teams.get(m.teamA), B: store.data.teams.get(m.teamB) };
    const [one, two] = order.map((t) => T[t]);
    const sets = setsOf(m);
    const { us, them, won } = result(m, order[0].toLowerCase());
    const score = sets.some((x) => x.over) ? `${us}–${them}` : '';
    const face = (t, i) => {
      const team = T[t];
      const colors = VB.replay.has(m) ? VB.replay.colorsOf(m, t) : team.colors;
      const beat = won != null && won === (i === 0);
      return h('span', { class: `match-team${beat ? ' won' : won != null ? ' lost' : ''}`, title: team.name }, h('i', { style: { background: VB.tone.team(colors).band } }, VB.teams.badge({ ...team, colors })), h('b', {}, team.name));
    };
    const film = `#/room/${m.id}`;
    return h('article', { class: 'match' + (mine ? ' of-mine' : '') },
      h('a', { class: 'match-main', href: film },
        h('h3', { class: 'sr' }, m.title), h('time', { datetime: m.date, title: m.date ? say(noon(m.date), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : null }, day),
        ...(mine ? [face(order[1], 1), h('span', { class: 'match-score' }, won == null ? null : h('b', { class: `res ${won ? 'won' : 'lost'}` }, won ? 'Won' : 'Lost'), h('strong', {}, score))]
          : [face('A', 0), h('strong', { class: 'match-score' }, score), face('B', 1)])),
      numbers(m, { sets, order, one, two, some, atts, pack }),
      actions(m, { atts, pack, some, film }));
  }

  /* Every set, and what both teams hit and passed. Each number plays what it is made of. */
  function numbers(m, { sets, order, one, two, some, atts, pack }) {
    if (!some) return h('p', { class: 'match-none muted' }, 'Nothing tagged yet');
    const flip = order[0] === 'B';
    const whole = (x) => VB.watch(VB.points.list(VB.touches.list(m, pack, atts), one.id).filter((r) => r.set === x.set), `${m.title}: set ${x.set}`);
    const { team } = VB.library.read(m);
    const pair = (key, label, rowsOf) => {
      const vs = order.map((t) => L.mean(team[t].x[key]));
      if (vs.every((v) => v == null)) return h('div', { class: 'match-pair', 'data-label': label }, h('span', { class: 'none', title: key === 'pass' ? 'Passes are in the .dvw file' : null }, '–'));
      const best = vs[0] == null || vs[1] == null || vs[0] === vs[1] ? -1 : vs[0] > vs[1] ? 0 : 1;
      return h('div', { class: 'match-pair', 'data-label': label }, order.map((t, i) => (vs[i] == null ? h('span', { class: 'none' }, '–')
        : h('button', { type: 'button', class: i === best ? 'best' : '', title: `${T(t).name}: ${label.toLowerCase()} ${L.metric(key).fmt(vs[i])} on ${team[t].x[key][0]}. Click to watch`, onclick: () => VB.watch(rowsOf(t), `${T(t).name}: ${label.toLowerCase()}, ${m.title}`) }, L.metric(key).fmt(vs[i])))));
    };
    const T = (t) => (t === order[0] ? one : two);
    return h('div', { class: 'match-nums' },
      h('ol', { class: 'match-sets', 'aria-label': `Sets, ${one.name} first` }, sets.map((x) => {
        const [p, q] = flip ? [x.b, x.a] : [x.a, x.b];
        const part = (n, more) => (x.over && more ? h('b', {}, String(n)) : String(n)); // who won it is the higher number, in bold
        return h('li', {}, h('button', { type: 'button', class: x.over ? '' : 'open', title: `Set ${x.set}${x.over ? '' : ', not finished in this film'}. Click to watch`, onclick: () => whole(x) }, part(p, p > q), '–', part(q, q > p)));
      })),
      pair('hit', 'Hitting', (t) => VB.stats.enrichAll(atts, m, store.settings().setTypes).filter((r) => r.a.team === t)),
      pair('pass', 'Passing', (t) => VB.touches.passes(VB.touches.list(m, pack, atts)).filter((r) => r.team === t && r.pass != null)));
  }

  /* Film and 3D, what is missing, and a menu for the rest. All quiet: who played and how it went is what the page is for. */
  function actions(m, { atts, pack, some, film }) {
    const odd = VB.views.toCheck(m).length;
    const bare = !m.videos.length || m.videos.every((v) => v.pending);
    const addVideo = async () => {
      const got = await VB.media.pick();
      if (got.length) { await VB.media.addTo(m, got); VB.app.go(film); }
    };
    return h('div', { class: 'match-act' },
      h('span', {}, VB.replay.has(m) ? h('button', { type: 'button', class: 'btn small', 'aria-label': 'Watch in 3D', title: 'Watch in 3D', onclick: () => VB.replay.open(m) }, '3D') : null),
      h('span', {}, bare && some ? h('button', { type: 'button', class: 'btn small', 'aria-label': 'Add video', title: 'Add the video of this match', onclick: addVideo }, ui.icon('plus', 12), 'Video')
        : h('a', { class: 'btn small has-film', href: film, 'aria-label': some ? 'Open film' : 'Start tagging', title: some ? 'Open film' : null }, ui.icon(some ? 'play' : 'pen', 12), some ? 'Film' : 'Tag')),
      h('span', {}, VB.files.label(m)),
      h('button', { type: 'button', class: 'btn small quiet icon-only', 'aria-haspopup': 'menu', 'aria-label': `More for ${m.title}${odd ? `, ${ui.count(odd, 'touch', 'touches')} to check` : ''}`, title: odd ? `${ui.count(odd, 'touch', 'touches')} in the stats file to check` : null, onclick: (e) => ui.menu(e.currentTarget, [
        pack ? { label: 'Rallies only', run: () => VB.views.ralliesOnly(m) } : null,
        VB.views.canCheck(m) ? { label: odd ? ['Check stats', h('b', { class: 'badge' }, String(odd))] : 'Check stats', run: () => VB.app.go(`#/statcheck/${m.id}`) } : null,
        VB.scan.can(m) ? { label: 'Read the scoreboard', run: () => VB.scan.open(m) } : null,
        bare && some ? { label: 'Open without film', run: () => VB.app.go(film) } : null,
        m.source && !VB.replay.has(m) ? { label: 'Watch in 3D', run: () => ui.modal('No rallies here yet', h('p', {}, 'The 3D view needs every touch, which is in the .dvw file. Runs you traced and attacks you tagged yourself are kept when you add it.'), [{ label: 'Files for this match', kind: 'primary', run: () => { setTimeout(() => VB.files.open(m)); } }]) } : null,
        VB.files.sample(m) ? null : { label: 'Files for this match', run: () => VB.files.open(m) },
        { label: 'Match details', run: () => VB.views.matchDialog(m, () => VB.app.render()) },
        { label: 'Export this match', run: () => ui.download(`${m.title}.sideout.json`, JSON.stringify(store.backup(m.id))) },
        '-',
        { label: 'Delete match', run: () => ui.confirm(`Delete ${m.title}?`, `This removes ${atts.length || !pack ? `${atts.length} tagged attacks` : ui.count(pack.rallies.length, 'tagged rally', 'tagged rallies')} from the app. The video file on your computer is not touched. This cannot be undone.`, 'Delete match', async () => { await store.deleteMatch(m.id); VB.app.render(); }) },
      ]) }, ui.icon('more'), odd ? h('i', { class: 'match-dot' }) : null));
  }
})();
