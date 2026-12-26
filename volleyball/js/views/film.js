/* Film list, match details, rosters and settings. */
(function () {
  const VB = window.VB;
  const { h, ui, store, rally } = VB;

  VB.views.film = function film(root) {
    const ws = VB.app.ws();
    const matches = store.matchesOf(ws.id);
    const add = async (got) => matchDialog(null, (m) => VB.app.go(`#/room/${m.id}`), got);

    // Every way to bring a match in, behind one button.
    const addButton = () => h('button', { type: 'button', class: 'btn primary', 'aria-haspopup': 'menu', onclick: async (e) => {
      const at = e.currentTarget;
      const folder = await VB.folder.items();
      ui.menu(at, [{ label: 'Import stats files (.dvw, .xml)', run: () => VB.views.pickStats() }, { label: 'Tag film yourself', run: () => add() }, '-', ...folder]);
    } }, ui.icon('plus', 16), 'Add match');
    const short = VB.files.wanting(ws.id).length;
    root.append(h('div', { class: 'page-head' }, h('h1', {}, 'Matches'), h('span', { class: 'grow' }), short ? h('button', { type: 'button', class: 'btn', onclick: () => VB.files.hunt(ws.id) }, 'Find all missing', h('b', { class: 'badge', 'aria-label': `${ui.count(short, 'match', 'matches')} without a .dvw or .xml` }, String(short))) : null, matches.length ? addButton() : null), VB.folder.banner());

    if (!matches.length) {
      root.append(h('div', { class: 'blank-state' }, h('h2', {}, `No matches for ${ws.name} yet`),
        h('p', {}, 'Import .dvw and .xml stats files, one match or many at once, or add film and tag it yourself. You can also drop files anywhere on this page, or keep every match in one folder.'),
        h('div', { class: 'row' }, addButton())));
    } else root.append(...library(ws, matches));
    root.append(VB.backups.line());
    root.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); root.classList.add('dropping'); } });
    root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('dropping'); });
    root.addEventListener('drop', async (e) => { e.preventDefault(); root.classList.remove('dropping');
      const all = await VB.media.allFromDrop(e.dataTransfer);
      const dir = all.find((g) => g.handle && g.handle.kind === 'directory');
      if (dir) return VB.folder.use(dir.handle);
      const stats = all.filter((g) => VB.importer.isStats(g.file.name));
      const film = all.filter((g) => VB.media.isVideo(g.file));
      if (stats.length) VB.views.importStats(stats.map((g) => g.file), film);
      else if (film.length) add(film);
    });
  };

  const PAGE = 40; // rows put up at once
  const see = {}; // what is being looked for, for each workspace, while the app is open
  /* The matches, newest first. With many of them: one conference at a time, or the ones of a team. */
  function library(ws, matches) {
    const list = h('div', { class: 'matches' });
    const teams = [...new Set(matches.flatMap((m) => [m.teamA, m.teamB]))].map((id) => store.data.teams.get(id)).filter(Boolean);
    const now = (see[ws.id] = see[ws.id] || { conf: 'all', typed: '', n: PAGE, lacks: '' });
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
    function paint() {
      const ids = new Set((now.typed.trim() ? VB.conf.find(inConf(), now.typed) : inConf()).map((t) => t.id));
      const hits = matches.filter((m) => (ids.has(m.teamA) || ids.has(m.teamB)) && (!now.lacks || holes.get(m).includes(now.lacks)));
      ui.swap(list, ...(hits.length ? hits.slice(0, now.n).map(row) : [h('p', { class: 'muted matches-none' }, now.lacks ? 'None of these matches is missing that.' : `No matches of “${now.typed.trim()}”${now.conf === 'all' ? '' : ` in the ${VB.conf.label(now.conf)}. Choose all conferences to look further`}.`)]));
      ui.swap(more, ...(hits.length > now.n ? [h('button', { type: 'button', class: 'btn', onclick: () => { const at = now.n; now.n += PAGE; paint(); const next = list.children[at]; if (next) next.querySelector('a').focus({ preventScroll: true }); } }, `Show ${Math.min(PAGE, hits.length - now.n)} more`), h('span', { class: 'muted small' }, `${now.n} of ${hits.length}`)] : []));
      count.textContent = `${ui.count(hits.length, 'match', 'matches')}${hits.length < matches.length ? ` of ${matches.length}` : ''}`;
      ui.swap(get, ...(now.lacks && hits.length ? [
        h('button', { type: 'button', class: 'linkbtn', title: 'Date, teams, match number and what is missing, as a spreadsheet', onclick: () => ui.download(`Missing files, ${ws.name}.csv`, '\ufeff' + VB.files.sheet(hits), 'text/csv') }, 'Save as a list')] : []).filter(Boolean));
    }
    paint();
    if (matches.length <= VB.teams.FEW) return [list];
    const again = () => { now.n = PAGE; paint(); };
    return [h('div', { class: 'matches-sift' },
      groups.length > 1 ? ui.select([{ value: 'all', label: `All conferences (${matches.length})` }, ...groups.map((g) => ({ value: g.id, label: `${g.name} (${VB.teams.matchesIn(g.teams).length})` }))], now.conf, (v) => { now.conf = v; again(); }, { 'aria-label': 'Conference' }) : null,
      h('input', { type: 'search', value: now.typed, placeholder: 'Find a team', 'aria-label': 'Find the matches of a team', oninput: (e) => { now.typed = e.target.value; again(); } }),
      [...holes.values()].some((l) => l.length) ? ui.select([{ value: '', label: 'With or without files' }, ...['xml', 'dvw', 'both', 'film'].map((k) => ({ value: k, label: `${VB.files.LACKS[k]} (${lacking(k).length})` })).filter((o) => !o.label.endsWith('(0)'))], now.lacks, (v) => { now.lacks = v; again(); }, { 'aria-label': 'Matches that are missing a file' }) : null, count, get), list, more];
  }

  /* One match: who, when and how it went, then the two things to do with it. Everything else is in its menu. */
  function row(m) {
    const atts = store.attacksOf(m.id);
    const [A, B] = [store.data.teams.get(m.teamA), store.data.teams.get(m.teamB)];
    const tagged = [A, B].filter((t, i) => atts.some((a) => a.team === 'AB'[i]));
    const sets = VB.points.sets(store.ralliesOf(m.id), m.bestOf);
    const done = sets.filter((x) => x.over);
    const odd = VB.views.toCheck(m).length;
    const pack = store.ralliesOf(m.id);
    const some = atts.length || (pack && pack.rallies.length); // anything tagged at all
    const bare = !m.videos.length || m.videos.every((v) => v.pending);
    const film = `#/room/${m.id}`;
    const addVideo = async () => {
      const got = await VB.media.pick();
      if (got.length) { await VB.media.addTo(m, got); VB.app.go(film); }
    };
    const kit = (t, team) => { const colors = VB.replay.has(m) ? VB.replay.colorsOf(m, t) : team.colors; return h('i', { style: { background: VB.tone.team(colors).band } }, VB.teams.badge({ ...team, colors })); };
    return h('article', { class: 'match' },
      h('span', { class: 'match-logos', 'aria-hidden': 'true' }, kit('A', A), kit('B', B)),
      h('a', { class: 'match-main', href: film }, h('h2', {}, m.title),
        h('p', {}, [new Date(m.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
          !some ? 'Nothing tagged yet' : !atts.length ? ui.count(pack.rallies.length, 'rally', 'rallies') : tagged.length === 1 ? `${ui.count(atts.length, `${tagged[0].name} attack`)}` : ui.count(atts.length, 'attack')].join(' · '))),
      sets.length ? h('div', { class: 'match-sets', 'aria-label': `Sets, ${A.name} first` },
        done.length ? h('strong', {}, `${done.filter((x) => x.a > x.b).length}–${done.filter((x) => x.b > x.a).length}`) : null,
        h('ol', {}, sets.map((x) => h('li', { class: x.over ? '' : 'open', title: x.over ? null : 'Not finished in this film' }, `${x.a}–${x.b}`)))) : null,
      VB.files.label(m),
      h('div', { class: 'match-act' },
        VB.replay.has(m) ? VB.replay.button(() => VB.replay.open(m)) : null,
        bare && some ? h('button', { type: 'button', class: 'btn primary', onclick: addVideo }, 'Add video') : h('a', { class: 'btn primary', href: film }, some ? 'Open film' : 'Start tagging'),
        h('button', { type: 'button', class: 'btn icon-only', 'aria-haspopup': 'menu', 'aria-label': `More for ${m.title}${odd ? `, ${ui.count(odd, 'touch', 'touches')} to check` : ''}`, title: odd ? `${ui.count(odd, 'touch', 'touches')} in the stats file to check` : null, onclick: (e) => ui.menu(e.currentTarget, [
          store.ralliesOf(m.id) ? { label: 'Rallies only', run: () => VB.views.ralliesOnly(m) } : null,
          VB.views.canCheck(m) ? { label: odd ? ['Check stats', h('b', { class: 'badge' }, String(odd))] : 'Check stats', run: () => VB.app.go(`#/statcheck/${m.id}`) } : null,
          VB.scan.can(m) ? { label: 'Read the scoreboard', run: () => VB.scan.open(m) } : null,
          bare && some ? { label: 'Open without film', run: () => VB.app.go(film) } : null,
          m.source && !VB.replay.has(m) ? { label: 'Watch in 3D', run: () => ui.modal('No rallies here yet', h('p', {}, 'The 3D view needs every touch, which is in the .dvw file. Runs you traced and attacks you tagged yourself are kept when you add it.'), [{ label: 'Files for this match', kind: 'primary', run: () => { setTimeout(() => VB.files.open(m)); } }]) } : null,
          VB.files.sample(m) ? null : { label: 'Files for this match', run: () => VB.files.open(m) },
          { label: 'Match details', run: () => matchDialog(m, () => VB.app.render()) },
          { label: 'Export this match', run: () => ui.download(`${m.title}.sideout.json`, JSON.stringify(store.backup(m.id))) },
          '-',
          { label: 'Delete match', run: () => ui.confirm(`Delete ${m.title}?`, `This removes ${atts.length || !pack ? `${atts.length} tagged attacks` : ui.count(pack.rallies.length, 'tagged rally', 'tagged rallies')} from the app. The video file on your computer is not touched. This cannot be undone.`, 'Delete match', async () => { await store.deleteMatch(m.id); VB.app.render(); }) },
        ]) }, ui.icon('more'), odd ? h('b', { class: 'badge', 'aria-hidden': 'true' }, String(odd)) : null)));
  }

  function field(label, control, hint) {
    return h('label', { class: 'form-row' }, h('span', {}, label), control, hint ? h('small', {}, hint) : null);
  }

  async function teamNamed(name, wsId) {
    const hit = store.teamsOf(wsId).find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (hit) return hit;
    const t = { id: store.uid(), wsId, name, roster: [] };
    await store.put('teams', t);
    return t;
  }

  VB.views.teamNamed = teamNamed;

  function matchDialog(match, done, dropped) {
    const ws = VB.app.ws();
    const teamName = (id) => (store.data.teams.get(id) || {}).name || '';
    let got = dropped || [];
    const listId = 'teams-' + store.uid();
    const inputs = {
      a: h('input', { value: match ? teamName(match.teamA) : ws.name, list: listId, required: true }),
      b: h('input', { value: match ? teamName(match.teamB) : '', list: listId, placeholder: 'Opponent' }),
      date: h('input', { type: 'date', value: match ? match.date : new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }),
    };
    const v = { camera: match ? match.camera : 'end', focus: match ? match.focus : 'both', bestOf: match ? match.bestOf : 5 };
    const files = h('div', { class: 'filelist' });
    const paintFiles = () => ui.swap(files,
      h('button', { type: 'button', class: 'btn', onclick: async () => { got = got.concat(await VB.media.pick()); paintFiles(); } }, got.length ? 'Add more' : 'Choose video'),
      h('span', { class: 'muted small' }, got.length ? got.map((g) => g.file.name).join(', ') : 'A full match, or many clips at once.'));
    paintFiles();
    const seg = (key, opts, label) => { const box = h('div'); const paint = () => ui.swap(box, ui.segmented(opts, v[key], (x) => { v[key] = x; paint(); }, label)); paint(); return box; };
    const err = h('p', { class: 'form-err', role: 'alert' });
    const kits = match && VB.replay.has(match) ? Object.fromEntries(['A', 'B'].map((t) => [t, VB.replay.colorsOf(match, t)])) : null;
    const swatch = (t, k, label) => h('input', { type: 'color', value: kits[t][k], 'aria-label': label, oninput: (e) => { kits[t][k] = e.target.value; kits[t].picked = true; } });

    ui.modal(match ? 'Match details' : 'New match', h('div', { class: 'form' },
      h('datalist', { id: listId }, store.teamsOf(ws.id).map((t) => h('option', { value: t.name }))),
      h('div', { class: 'form-2' }, field('Team 1', inputs.a), field('Team 2', inputs.b)),
      match ? null : h('p', { class: 'form-note' }, 'Scouting an opponent against someone else? Enter both of those teams.'),
      h('div', { class: 'form-2' }, field('Date', inputs.date), h('div', { class: 'form-row' }, h('span', {}, 'Sets'), seg('bestOf', [{ value: 3, label: 'Best of 3' }, { value: 5, label: 'Best of 5' }], 'Sets'))),
      h('div', { class: 'form-row' }, h('span', {}, 'Camera'), seg('camera', [{ value: 'end', label: 'Behind the end line' }, { value: 'side', label: 'From the side' }], 'Camera'), h('small', {}, 'Turns the tagging court to match what you see.')),
      h('div', { class: 'form-row' }, h('span', {}, 'Tag attacks by'), seg('focus', [{ value: 'both', label: 'Both teams' }, { value: 'A', label: 'Team 1 only' }, { value: 'B', label: 'Team 2 only' }], 'Teams to tag')),
      kits ? h('div', { class: 'form-row' }, h('span', {}, 'Colors in 3D'),
        h('div', { class: 'swatches' }, ...['A', 'B'].map((t) => h('span', {}, teamName(match['team' + t]), swatch(t, 'main', `Main color, team ${t === 'A' ? 1 : 2}`), swatch(t, 'second', `Second color, team ${t === 'A' ? 1 : 2}`))))) : null,
      match ? null : h('div', { class: 'form-row' }, h('span', {}, 'Video'), files), err),
    [{ label: 'Cancel', run() {} }, { label: match ? 'Save' : 'Create match', kind: 'primary', run: async () => {
      const [an, bn] = [inputs.a.value.trim(), inputs.b.value.trim()];
      if (!an || !bn) { err.textContent = 'Enter both teams.'; return false; }
      if (an.toLowerCase() === bn.toLowerCase()) { err.textContent = 'The two teams need different names.'; return false; }
      if (!inputs.date.value) { err.textContent = 'Pick a date.'; return false; }
      const m = match || { id: store.uid(), wsId: ws.id, videos: [], createdAt: Date.now() };
      const cam = m.camera;
      if (match) {
        for (const [key, name] of [['teamA', an], ['teamB', bn]]) {
          const t = store.data.teams.get(m[key]);
          if (t.name === name) continue;
          const shared = store.matchesOf(ws.id).some((x) => x.id !== m.id && (x.teamA === t.id || x.teamB === t.id));
          const exists = store.teamsOf(ws.id).some((x) => x.id !== t.id && x.name.toLowerCase() === name.toLowerCase());
          // A team with other film keeps its name there; this match moves to the team typed here.
          if (shared || exists) m[key] = (await teamNamed(name, ws.id)).id;
          else { t.name = name; await store.put('teams', t); }
        }
      } else {
        m.teamA = (await teamNamed(an, ws.id)).id;
        m.teamB = (await teamNamed(bn, ws.id)).id;
      }
      Object.assign(m, v, { date: inputs.date.value, title: `${an} vs ${bn}` });
      if (!match || cam !== v.camera) m.ctx = { ...(m.ctx || {}), ...(m.ctx ? { aSide: rally.freshCtx(v.camera).aSide } : rally.freshCtx(v.camera)) };
      if (v.focus !== 'both') m.ctx.team = v.focus;
      for (const g of got) { const x = VB.media.toVideo(g); m.videos.push(x); await VB.media.attach(x.id, g); }
      if (kits) for (const t of ['A', 'B']) {
        const { picked, ...colors } = kits[t];
        if (picked) { const team = store.data.teams.get(m['team' + t]); team.colors = colors; await store.put('teams', team); }
      }
      await store.put('matches', m);
      await VB.schools.tidy();
      done(m);
    } }]);
  }
  VB.views.matchDialog = matchDialog;

  VB.views.rosterEditor = function rosterEditor(team, onchange) {
    const box = h('section', { class: 'roster' });
    const save = () => { store.put('teams', team); onchange(); };
    const sort = () => team.roster.sort((a, b) => a.num - b.num);
    function paint() {
      const num = h('input', { inputmode: 'numeric', maxlength: 2, placeholder: '#', 'aria-label': 'New number' });
      const name = h('input', { placeholder: 'Name', 'aria-label': 'New name' });
      const pos = ui.select(VB.POSITIONS.map((p) => ({ value: p.id, label: p.label })), 'OH', () => {}, { 'aria-label': 'New position' });
      const add = () => {
        const n = num.value.trim();
        if (!/^\d{1,2}$/.test(n)) return num.focus();
        if (team.roster.some((p) => p.num === n)) return ui.toast(`#${n} is already on the roster.`);
        team.roster.push({ num: n, name: name.value.trim(), pos: pos.value });
        sort(); save(); paint();
        box.querySelector('.roster-new input').focus();
      };
      const enter = (e) => { if (e.key === 'Enter') add(); };
      num.addEventListener('keydown', enter); name.addEventListener('keydown', enter);
      ui.swap(box, h('h3', {}, team.name),
        h('div', { class: 'roster-rows' }, team.roster.map((p) => h('div', { class: 'roster-row' }, h('span', { class: 'rn' }, '#' + p.num),
          h('input', { value: p.name || '', placeholder: 'Name', 'aria-label': `Name of ${p.num}`, onchange: (e) => { p.name = e.target.value.trim(); save(); } }),
          ui.select([{ value: '', label: '–' }, ...VB.POSITIONS.map((x) => ({ value: x.id, label: x.label }))], p.pos || '', (v) => { p.pos = v || null; save(); }, { 'aria-label': `Position of ${p.num}` }),
          h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `Remove ${p.num}`, onclick: () => { team.roster = team.roster.filter((x) => x !== p); save(); paint(); } }, ui.icon('x', 14))))),
        h('div', { class: 'roster-row roster-new' }, num, name, pos, h('button', { type: 'button', class: 'btn small', onclick: add }, 'Add')),
        h('details', {}, h('summary', {}, 'Paste a roster'),
          (() => {
            const ta = h('textarea', { rows: 5, placeholder: '7 Maya Reyes OH\n12 Tess Lang MB', 'aria-label': 'Roster to paste' });
            return h('div', {}, ta, h('button', { type: 'button', class: 'btn small', onclick: () => {
              let n = 0;
              for (const line of ta.value.split('\n')) {
                const m = line.trim().match(/^#?(\d{1,2})[\s,.\t-]+(.*)$/);
                if (!m) continue;
                const words = m[2].split(/[\s,\t]+/).filter(Boolean);
                const map = { OH: 'OH', LS: 'OH', MB: 'MB', MH: 'MB', M: 'MB', OPP: 'OPP', RS: 'OPP', OP: 'OPP', S: 'S', DS: 'DS', L: 'DS', LIB: 'DS', 'DS/L': 'DS', 'L/DS': 'DS' };
                const at = words.findIndex((w) => map[w.toUpperCase()] && w === w.toUpperCase());
                const p = at >= 0 ? map[words.splice(at, 1)[0]] : null;
                const old = team.roster.find((x) => x.num === m[1]);
                if (old) Object.assign(old, { name: words.join(' ') || old.name, pos: p || old.pos });
                else team.roster.push({ num: m[1], name: words.join(' '), pos: p });
                n++;
              }
              sort(); save(); paint();
              ui.toast(n ? `Added ${n} players` : 'No lines started with a jersey number.');
            } }, 'Add players'));
          })()));
    }
    paint();
    return box;
  };

  VB.views.settingsDialog = function settingsDialog() {
    const cfg = store.settings();
    const types = cfg.setTypes.map((t) => ({ ...t }));
    const num = (v, min, max, step) => h('input', { type: 'number', value: v, min, max, step });
    const f = { minN: num(cfg.minN, 1, 100, 1), pre: num(cfg.pre, 0, 20, 0.5), post: num(cfg.post, 0.5, 20, 0.5) };
    const pause = h('input', { type: 'checkbox', checked: cfg.pauseOnTag });
    const rot = h('input', { type: 'checkbox', checked: cfg.autoRotate });
    const err = h('p', { class: 'form-err', role: 'alert' });
    const box = h('div', { class: 'typerows' });
    const paint = () => ui.swap(box,
      h('div', { class: 'typerow head' }, h('span', {}, 'Set'), h('span', {}, 'Key'), h('span', {}, 'What it is'), h('span', {}, 'Hit from')),
      ...types.map((t, i) => h('div', { class: 'typerow' },
        t.isNew ? h('input', { value: t.id, 'aria-label': 'Set name', oninput: (e) => { t.id = e.target.value.trim(); } }) : h('strong', {}, t.id),
        h('input', { value: t.key, maxlength: 1, 'aria-label': 'Key', oninput: (e) => { t.key = e.target.value.toLowerCase(); } }),
        h('input', { value: t.name, 'aria-label': 'Description', oninput: (e) => { t.name = e.target.value; } }),
        ui.select([...VB.LANES.map((l) => ({ value: l.id, label: l.label })), { value: '', label: 'By contact point' }], t.lane, (v) => { t.lane = v; }, { 'aria-label': 'Hit from' }),
        h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `Remove ${t.id}`, onclick: () => { types.splice(i, 1); paint(); } }, ui.icon('x', 14)))),
      h('button', { type: 'button', class: 'btn small', onclick: () => { types.push({ id: '', key: '', name: '', lane: 'left', isNew: true }); paint(); } }, 'Add a set type'));
    paint();
    ui.modal('Settings', h('div', { class: 'form' },
      h('div', { class: 'form-3' }, field('Small sample under', f.minN, 'attacks'), field('Clip starts', f.pre, 'seconds before contact'), field('Clip ends', f.post, 'seconds after contact')),
      h('label', { class: 'check' }, pause, 'Pause the video when I start a new attack'),
      h('label', { class: 'check' }, rot, 'Rotate a team when it sides out'),
      h('h3', {}, 'Set types'), box, err),
    [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: async () => {
      const ids = types.map((t) => t.id.toLowerCase());
      const keys = types.map((t) => t.key);
      if (types.some((t) => !t.id || !t.key) || new Set(ids).size < ids.length) { err.textContent = 'Every set type needs its own name and a key.'; return false; }
      if (new Set(keys).size < keys.length) { err.textContent = `Two set types share the key ${keys.find((k, i) => keys.indexOf(k) !== i).toUpperCase()}.`; return false; }
      if (keys.some((k) => ' ,.[]?'.includes(k))) { err.textContent = 'Space , . [ ] and ? already control the video.'; return false; }
      const n = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, Number(el.value)]));
      if (!(n.minN >= 1) || !(n.pre >= 0) || !(n.post > 0)) { err.textContent = 'Check the three numbers at the top.'; return false; }
      await store.saveSettings({ ...n, pauseOnTag: pause.checked, autoRotate: rot.checked, setTypes: types.map(({ isNew, ...t }) => t) });
      VB.app.render();
    } }], { class: 'wide' });
  };
})();
