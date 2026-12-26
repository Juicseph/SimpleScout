/* Import a match from a .dvw or .xml stats file, and line its times up with the film. */
(function () {
  const VB = window.VB;
  const { h, ui, store, rally, importer } = VB;
  const SF = VB.statfiles;

  const field = (label, control, hint) => h('label', { class: 'form-row' }, h('span', {}, label), control, hint ? h('small', {}, hint) : null);
  const sorry = (text) => ui.modal('Could not import that', h('p', {}, text), [{ label: 'Close', kind: 'primary', run() {} }]);

  // School names as the files write them, trimmed to what a coach would call the team.
  // A school the app knows goes by its short name. Others lose the words every school has.
  const trimName = (n) => (VB.conf.school(n) || {}).name || n.replace(/^California State University,?\s+/i, 'Cal State ').replace(/^(The )?University of /i, '').replace(/ University$/i, '').trim();

  VB.views.pickStats = async () => { const files = await ui.pickFile('.dvw,.xml', true); if (files.length) VB.views.importStats(files); };

  /* files: one match's .dvw, .xml or both, or as many matches as the coach likes. Several come up as a list to add in one go. */
  VB.views.importStats = async function importStats(files, got = []) {
    let m;
    if (files.length > 1) {
      const { one, none } = await VB.folder.several([...files].map((file) => ({ file })), got);
      if (none) return sorry(`None of these could be read as a .dvw or .xml match file: ${none.join(', ')}.`);
      if (!one) return;
      files = one;
    }
    try {
      m = importer.parse(await Promise.all([...files].map(async (f) => ({ name: f.name, text: importer.decode(await f.arrayBuffer()) }))));
    } catch (e) {
      console.warn(e);
      return sorry(e.message);
    }
    const old = VB.files.find(m);
    const openIt = { label: 'Open match', run: () => VB.app.go(`#/room/${old.id}`) };
    if (!old) {
      const own = VB.files.byHand(m);
      if (!own) return form(m, null, got);
      return ui.modal('You tagged this match yourself', h('p', {}, `${own.title} is here already, tagged by hand. Add ${Object.values(m.files)[0].name} to it, or bring it in as a match of its own?`),
        [{ label: 'Its own match', run: () => { setTimeout(() => form(m, null, got)); } }, { label: 'Add to that match', kind: 'primary', run: () => { setTimeout(() => VB.files.open(own, m)); } }]);
    }
    // A file for a match that is here goes to that match's list of files, and film that came with it to the match. Both files of a
    // match that has both start over.
    const lack = VB.files.brings(old, Object.keys(m.files));
    if (Object.keys(m.files).length === 1 || lack.length) {
      if (got.length && old.videos.every((v) => v.pending)) await VB.media.addTo(old, got);
      // Its .dvw is in: only the .xml is news.
      if (m.kind === 'dvw' && lack.join() === 'xml') { const f = [...files].find((x) => /\.xml$/i.test(x.name)); m = importer.parse([{ name: f.name, text: importer.decode(await f.arrayBuffer()) }]); }
      return VB.files.open(old, m);
    }
    const n = store.attacksOf(old.id).filter((a) => a.src).length;
    ui.modal('Already imported', h('p', {}, `${old.title} is already here. Importing again replaces its ${n} imported attacks. Film you lined up, runs you traced, attacks you tagged yourself and your answers in the stats file check are kept. Other edits to the imported ones are not.`),
      [{ label: 'Cancel', run() {} }, openIt, { label: 'Import again', kind: 'primary', run: () => { setTimeout(() => form(m, old, got)); } }]);
  };

  // How this file's set codes and pass grades come in, before the coach changes anything.
  function defaults(m) {
    const types = [...store.settings().setTypes];
    for (const t of importer.EXTRA_TYPES) if (!types.some((x) => x.id === t.id)) types.push(t);
    const saved = store.kv.importTypes || {};
    const chosen = Object.fromEntries(m.codes.map((c) => [c.key, types.some((t) => t.id === saved[c.key]) ? saved[c.key] : types.some((t) => t.id === c.type) ? c.type : 'Other']));
    const pass = { ...Object.fromEntries(importer.PASS_GRADES.map((g) => [g.id, g.pass])), ...(store.kv.importPass || {}) };
    return { types, chosen, pass };
  }

  // A match packed with this copy of the app by tools/make-starter.cjs. It opens first, and is added only once: deleting it sticks.
  VB.views.addStarter = async () => {
    const s = VB.STARTER;
    if (!s) return;
    let match = [...store.data.matches.values()].find((x) => x.source && x.source.key === s.match.key);
    const seen = store.kv.starter === s.match.key;
    if (seen && !match) return;
    if (match && !store.ralliesOf(match.id)) await addRallies(match, s.match);
    if (match) { await paintTeams(match, s.colors); await listTeams(match.wsId, s); }
    if (seen) return;
    if (!match) {
      const own = [...store.data.workspaces.values()].find((w) => w.id !== VB.SAMPLE.workspace.id && w.name.toLowerCase() === s.home.toLowerCase());
      match = await save(s.match, null, { an: s.home, bn: s.away, date: s.match.date, camera: s.camera, side: s.side, wsId: own && own.id, wsName: s.home, got: [], perSet: false, ...defaults(s.match) });
    }
    await paintTeams(match, s.colors);
    await listTeams(match.wsId, s);
    await store.setKV('starter', s.match.key);
    VB.app.setScope({ wsId: match.wsId, teamId: match.teamA, matchIds: null });
  };

  // Kit colors for the 3D view, unless the coach has picked some.
  async function paintTeams(match, colors) {
    for (const [k, t] of [['A', match.teamA], ['B', match.teamB]]) {
      const team = store.data.teams.get(t);
      if (colors && colors[k] && !team.colors) { team.colors = colors[k]; await store.put('teams', team); }
    }
  }

  // Teams packed with this copy: their logos, colors and the line under the name. Once for each list, and never over the coach's own.
  async function listTeams(wsId, { teams, teamsKey }) {
    if (!teams || store.kv.starterTeams === teamsKey) return;
    for (const x of teams) {
      const t = await VB.views.teamNamed(x.name, wsId);
      const { was, ...more } = x;
      const kept = { ...t };
      // Colors an earlier copy came with, untouched since, make way for the new ones.
      if (was && kept.colors && kept.colors.main === was.main && kept.colors.second === was.second) delete kept.colors;
      await store.put('teams', { ...more, ...kept, listed: true });
    }
    await store.setKV('starterTeams', teamsKey);
  }

  VB.views.trimName = trimName;
  // A file for a match that is here, once it is known to belong to it. Teams, date and camera stay the match's own.
  VB.views.importInto = (m, match, side) => save(m, match, { an: store.data.teams.get(match.teamA).name, bn: store.data.teams.get(match.teamB).name, date: match.date || m.date, camera: match.camera, side, wsId: match.wsId, got: [], perSet: false, ...defaults(m) });
  /* Straight in, for files the coach has already looked over in a list. Set codes and pass grades come in as they did last time. */
  VB.views.quickImport = (m, o) => {
    const known = (name) => VB.schools.called(name, (t) => t.wsId === o.wsId);
    const [an, bn] = ['A', 'B'].map((k) => (known(m.teams[k].name) || { name: trimName(m.teams[k].name) }).name);
    if (!m.date) throw new Error('The stats file has no date. Import it on its own to set one.');
    if (an.toLowerCase() === bn.toLowerCase()) throw new Error('Both teams have the same name in the stats file.');
    return save(m, null, { an, bn, date: m.date, perSet: o.got.length > 1 && o.got.length === m.sets, ...o, ...defaults(m) });
  };

  // Touches for a match that was imported before the app kept them. The coach's attacks stay as they are.
  async function addRallies(match, m) {
    const at = new Map(m.attacks.map((x, i) => [`${match.id}-i${String(i + 1).padStart(4, '0')}`, x]));
    const mine = store.attacksOf(match.id).filter((a) => { const x = at.get(a.id); return x && x.rally && x.set === a.set && x.team === a.team; });
    for (const a of mine) a.rally = at.get(a.id).rally;
    if (mine.length) await store.put('attacks', ...mine);
    await store.saveRallies(match.id, importer.rallyPack(m));
  }

  function form(m, old, got) {
    const sample = VB.SAMPLE.workspace.id;
    const own = [...store.data.workspaces.values()].filter((w) => w.id !== sample);
    const known = (name) => VB.schools.called(name, (t) => t.wsId !== sample);
    const nameOf = (k) => (old ? store.data.teams.get(old['team' + k]).name : (known(m.teams[k].name) || { name: trimName(m.teams[k].name) }).name);
    const inputs = { a: h('input', { value: nameOf('A') }), b: h('input', { value: nameOf('B') }), date: h('input', { type: 'date', value: (old && old.date) || m.date || '' }) };
    const v = { camera: old ? old.camera : 'end', side: old ? SF.sideOf(store.attacksOf(old.id), old.bestOf) : null };
    let wsId = old ? old.wsId : (own.find((w) => w.id === VB.app.ws().id) || own[0] || {}).id || '';
    const wsName = h('input', { value: nameOf('A'), 'aria-label': 'Your team', oninput: () => { wsTyped = true; } });
    let wsTyped = false;
    inputs.a.addEventListener('input', () => { if (!wsTyped) wsName.value = inputs.a.value; });
    const err = h('p', { class: 'form-err', role: 'alert' });

    const { types, chosen, pass } = defaults(m);

    const cam = h('div');
    const paintCam = () => {
      const sides = v.camera === 'side' ? [['left', 'Left'], ['right', 'Right']] : [['near', 'Near side'], ['far', 'Far side']];
      if (!sides.some(([x]) => x === v.side)) v.side = sides[0][0];
      ui.swap(cam, h('div', { class: 'form-2' },
        h('div', { class: 'form-row' }, h('span', {}, 'Camera'), ui.segmented([{ value: 'end', label: 'End line' }, { value: 'side', label: 'Side' }], v.camera, (x) => { v.camera = x; paintCam(); }, 'Camera')),
        h('div', { class: 'form-row' }, h('span', {}, 'Team 1 starts set 1 on the'), ui.segmented(sides.map(([value, label]) => ({ value, label })), v.side, (x) => { v.side = x; paintCam(); }, 'Side of team 1 in set 1'))));
    };
    paintCam();
    const vids = h('div', { class: 'filelist' });
    const paintVids = () => ui.swap(vids, h('button', { type: 'button', class: 'btn', onclick: async () => { got = await VB.media.pick(); paintVids(); } }, got.length ? 'Change' : 'Choose video'),
      h('span', { class: 'muted small' }, got.length ? got.map((g) => g.file.name).join(', ') : `The full match, or one file per set (${m.sets}). You can add it later.`));
    paintVids();

    const from = m.kind === 'dvw' ? (m.sharpened ? 'the .dvw, with clip times from the .xml' : 'the .dvw') : 'the .xml';
    const notes = [
      'Line or cross is worked out from contact and landing, for hard balls from the left and right. Hard balls from the middle come in as Hard, with no direction.',
      'Positions are worked out from what each player did. Check them under Rosters in the film room.',
      m.kind === 'xml' ? 'The .xml rounds locations to about 1.5 m, does not say how fast a set was, and has no landing or direction for balls that hit the block. The .dvw has more detail if you can get it.' : null,
      m.kind === 'xml' ? 'Rallies in 3D need the .dvw too, because the .xml does not have every touch.' : null,
      m.timed ? null : 'This file has no video times, so you will need to line up the film before clips play.',
    ].filter(Boolean);

    ui.modal(old ? 'Import again' : 'Import match', h('div', { class: 'form' },
      h('p', {}, h('strong', {}, `${m.attacks.length} attacks in ${ui.count(m.sets, 'set')}`), ` from ${from}. It has no approach runs, so route maps show contact and landing until you trace the runs you want.`),
      h('div', { class: 'form-2' }, field('Team 1', inputs.a), field('Team 2', inputs.b)),
      h('div', { class: 'form-2' }, field('Date', inputs.date),
        old ? null : own.length ? field('Save under', ui.select(own.map((w) => ({ value: w.id, label: w.name })), wsId, (x) => { wsId = x; })) : field('Your team', wsName, 'Keeps this apart from the sample data.')),
      cam, old ? null : h('div', { class: 'form-row' }, h('span', {}, 'Video'), vids),
      h('div', {}, h('h3', {}, 'Sets in this file'), h('p', { class: 'muted small' }, 'How each set code comes in. Your choices are remembered.'),
        h('div', { class: 'codes' }, m.codes.map((c) => h('div', { class: 'code-row' }, h('b', {}, c.code || '–'), h('span', {}, c.name === c.code ? '' : c.name), h('span', { class: 'n' }, String(c.n)),
          ui.select(types.map((t) => ({ value: t.id, label: `${t.id}: ${t.name}` })), chosen[c.key], (x) => { chosen[c.key] = x; }, { 'aria-label': `${c.code || c.name} comes in as` }))))),
      h('details', {}, h('summary', {}, 'Pass grades, 0 to 3'), h('p', { class: 'muted small' }, 'Transition attacks use the dig or free ball grade.'),
        h('div', { class: 'grades' }, importer.PASS_GRADES.map((g) => h('label', {}, h('span', {}, `${g.id} ${g.label}`), ui.select([3, 2, 1, 0].map((n) => ({ value: String(n), label: String(n) })), String(pass[g.id]), (x) => { pass[g.id] = Number(x); }))))),
      h('ul', { class: 'notes' }, notes.map((t) => h('li', {}, t))), err),
    [{ label: 'Cancel', run() {} }, { label: 'Import', kind: 'primary', run: async () => {
      const [an, bn] = [inputs.a.value.trim(), inputs.b.value.trim()];
      if (!an || !bn) { err.textContent = 'Enter both teams.'; return false; }
      if (an.toLowerCase() === bn.toLowerCase()) { err.textContent = 'The two teams need different names.'; return false; }
      if (!inputs.date.value) { err.textContent = 'Pick a date.'; return false; }
      if (!wsId && !wsName.value.trim()) { err.textContent = 'Enter your team.'; return false; }
      const perSet = got.length > 1 && got.length === m.sets;
      const parts = new Set(m.attacks.map((a) => a.video)).size;
      if (got.length > 1 && !perSet && got.length !== parts) { err.textContent = `Choose one video, or one per set (${m.sets}).`; return false; }
      const match = await save(m, old, { an, bn, date: inputs.date.value, ...v, wsId, wsName: wsName.value.trim(), got, perSet, types, chosen, pass });
      await VB.schools.tidy();
      VB.app.setScope({ wsId: match.wsId, teamId: null, matchIds: null });
      const odd = VB.views.toCheck(match).length;
      ui.toast(`Imported ${m.attacks.length} attacks${odd ? `. ${ui.count(odd, 'touch', 'touches')} cannot be right` : ''}`, odd ? { label: 'Check them', run: () => VB.app.go(`#/statcheck/${match.id}`) } : undefined);
      VB.app.go(`#/room/${match.id}`);
    } }], { class: 'wide' });
  }

  async function save(m, old, o) {
    // Only the set types this match uses join the coach's list, on a free key.
    const used = new Set(Object.values(o.chosen));
    const list = [...store.settings().setTypes];
    for (const t of o.types) {
      if (list.some((x) => x.id === t.id) || !used.has(t.id)) continue;
      const taken = new Set(list.map((x) => x.key));
      list.push({ ...t, key: [t.key, ...'zxcvqwerty67890'].find((k) => !taken.has(k)) });
    }
    if (list.length > store.settings().setTypes.length) await store.saveSettings({ setTypes: list });
    await store.setKV('importTypes', { ...(store.kv.importTypes || {}), ...o.chosen });
    await store.setKV('importPass', o.pass);

    let wsId = o.wsId;
    if (!wsId) { wsId = store.uid(); await store.put('workspaces', { id: wsId, name: o.wsName }); }
    const ids = {};
    for (const [k, name] of [['A', o.an], ['B', o.bn]]) {
      const team = await VB.views.teamNamed(name, wsId);
      ids[k] = team.id;
      const src = m.teams[k];
      team.fileNames = [...new Set([...(team.fileNames || []), src.name])];
      for (const [num, p] of Object.entries(src.players)) {
        if (!p.played) continue;
        const mine = team.roster.find((x) => x.num === num);
        if (mine) { mine.name = mine.name || p.name; mine.pos = mine.pos || p.pos; } else team.roster.push({ num, name: p.name, pos: p.pos });
      }
      team.roster.sort((x, y) => x.num - y.num);
      await store.put('teams', team);
    }

    const match = old || { id: store.uid(), wsId, videos: [], createdAt: Date.now() };
    const mine = old ? store.attacksOf(old.id) : [];
    const [was, had] = [old ? store.ralliesOf(old.id) : null, old && old.source];
    const files = old ? SF.of(old, was) : {};
    SF.keepTimes(m, match, was); // before anything reads the file's times
    const file = m.attacks.map((a) => a.t);
    // Film of a match the coach tagged by hand: one for each set, or one for all of it.
    const films = old && !had ? old.videos.length : 0;
    const perSet = o.perSet || (old && old.perSet) || (films > 1 && films === m.sets);
    if (films === 1) for (const a of m.attacks) a.video = 1;
    Object.assign(match, { teamA: ids.A, teamB: ids.B, title: `${o.an} vs ${o.bn}`, date: o.date, camera: o.camera, focus: 'both', bestOf: m.bestOf, source: { key: m.key, kind: m.kind } });
    match.offense = { A: m.teams.A.offense, B: m.teams.B.offense };
    const last = m.attacks[m.attacks.length - 1];
    match.ctx = { ...rally.freshCtx(o.camera), set: last.set, a: m.final[0], b: m.final[1], rotA: last.rotA || 1, rotB: last.rotB || 1, serve: last.serve };
    const parts = perSet ? m.sets : new Set(m.attacks.map((a) => a.video)).size;
    while (match.videos.length < parts) {
      const g = o.got[match.videos.length];
      const vid = g ? VB.media.toVideo(g) : { id: store.uid(), name: parts > 1 ? `Match video ${match.videos.length + 1}` : 'Match video', pending: true };
      match.videos.push(vid);
      if (g) await VB.media.attach(vid.id, g);
    }
    // One file per set: each starts again near zero, and is lined up on its own.
    if (perSet) {
      match.perSet = true;
      const start = {};
      for (const a of m.attacks) { if (!(a.set in start)) start[a.set] = a.t - 10; a.t = Math.round((a.t - start[a.set]) * 100) / 100; a.video = a.set; }
    }
    const attacks = importer.build(m, { match, types: o.chosen, pass: o.pass, side: o.side, lanes: Object.fromEntries(list.map((t) => [t.id, t.lane])) });
    const kept = old ? SF.takeOver(attacks, file, mine, { matchId: match.id, pack: was, kind: (had || {}).kind || null, m }) : { gone: [], film: false };
    const pack = importer.carry(importer.rallyPack(m), was);
    const { del: out } = VB.check.again(pack, was, attacks); // changes `attacks` in place
    match.source.files = Object.fromEntries(Object.entries(m.files || {}).map(([k, x]) => [k, { ...x, at: Date.now() }]));
    if (!match.source.files.xml && SF.sharp(pack)) match.source.files.xml = files.xml || {};
    if (m.kind === 'xml') match.source.times = SF.timesOf(m); // for the .dvw, should it come later
    const also = had ? [had.key, ...(had.also || [])].filter((k) => k !== m.key) : [];
    if (also.length) match.source.also = [...new Set(also)];
    // Film whose times nobody has checked yet. What was lined up stays so, but exact times are worth another look.
    if (!kept.film || !match.lineup) match.lineup = match.videos.map((x) => x.id);
    else if (SF.sharp(pack) && !SF.sharp(was)) SF.lookAgain(match);
    await store.del('attacks', ...kept.gone, ...out.filter((id) => mine.some((a) => a.id === id)));
    await store.put('attacks', ...attacks.filter((a) => !out.includes(a.id)));
    await store.saveRallies(match.id, pack);
    await store.put('matches', match);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    return match;
  }
})();
