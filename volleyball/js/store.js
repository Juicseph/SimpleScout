/* Local storage. Everything stays in this browser's IndexedDB; nothing is uploaded. */
(function () {
  const VB = window.VB;
  const KINDS = ['workspaces', 'teams', 'matches', 'attacks'];
  let db = null;

  const data = { workspaces: new Map(), teams: new Map(), matches: new Map(), attacks: new Map() };
  const kv = {};
  const RALLIES = 'rallies:'; // and the match: its touch-by-touch rallies
  // What a coach made, besides the four kinds above. The rest (the page that is open, what was offered) is not worth a backup.
  const MADE = /^(settings|defenses|reels|plays|receive|cards|goals|matchup|aim|importTypes|importPass|notes:.+|rallies:.+)$/;
  let heard = null;
  const told = (x) => { if (heard) heard(); return x; };
  // Counts changes, for anything worked out from many matches: rev for all of them, revOf(id) for one.
  let rev = 0;
  const revs = new Map();
  const touch = (id) => { rev++; if (id) revs.set(id, rev); };

  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

  async function open() {
    try {
      const o = indexedDB.open('side-out-volleyball', 1);
      o.onupgradeneeded = () => {
        for (const k of KINDS) o.result.createObjectStore(k, { keyPath: 'id' });
        o.result.createObjectStore('handles');
        o.result.createObjectStore('kv');
      };
      db = await req(o);
      for (const k of KINDS) for (const x of await req(db.transaction(k).objectStore(k).getAll())) data[k].set(x.id, x);
      const s = db.transaction('kv').objectStore('kv');
      const [keys, vals] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
      keys.forEach((k, i) => { kv[k] = vals[i]; });
    } catch (e) {
      console.error(e);
      db = null; // the app still runs, but the shell warns that nothing is saved
    }
    VB.store.born = !kv.seeded;
    if (!kv.seeded) {
      await addSample();
      await setKV('seeded', true);
    } else await topUpSample();
  }

  function write(store, fn) {
    if (!db) return Promise.resolve();
    return new Promise((ok, no) => {
      const tx = db.transaction(store, 'readwrite');
      fn(tx.objectStore(store));
      tx.oncomplete = () => ok();
      tx.onerror = tx.onabort = () => { VB.ui && VB.ui.toast('Could not save. Export a backup now: ' + (tx.error || 'storage error')); no(tx.error); };
    });
  }

  function put(kind, ...objs) {
    if (kind === 'attacks') byMatch = null;
    for (const o of objs) { data[kind].set(o.id, o); touch(kind === 'attacks' ? o.matchId : o.id); }
    return write(kind, (s) => objs.forEach((o) => s.put(o))).then(told);
  }
  function del(kind, ...ids) {
    if (kind === 'attacks') byMatch = null;
    for (const id of ids) { touch(kind === 'attacks' ? (data.attacks.get(id) || {}).matchId : id); data[kind].delete(id); }
    return write(kind, (s) => ids.forEach((id) => s.delete(id))).then(told);
  }
  function setKV(k, v) {
    kv[k] = v;
    if (k.startsWith(RALLIES)) touch(k.slice(RALLIES.length)); else if (k === 'settings') touch();
    const done = write('kv', (s) => s.put(v, k));
    return MADE.test(k) ? done.then(told) : done;
  }

  function dropKV(k) {
    delete kv[k];
    return write('kv', (s) => s.delete(k));
  }

  // Touch-by-touch rallies from a stats file. Kept beside the match, since only the 3D view reads them.
  const ralliesOf = (matchId) => kv[RALLIES + matchId] || null;
  function saveRallies(matchId, pack) {
    if (pack) return setKV(RALLIES + matchId, pack);
    delete kv[RALLIES + matchId];
    touch(matchId);
    return write('kv', (s) => s.delete(RALLIES + matchId));
  }

  const putHandle = (id, h) => write('handles', (s) => s.put(h, id));
  const getHandle = async (id) => (db ? req(db.transaction('handles').objectStore('handles').get(id)) : null);
  const delHandle = (id) => write('handles', (s) => s.delete(id));

  const settings = () => ({ ...VB.DEFAULT_SETTINGS, ...(kv.settings || {}) });
  const saveSettings = (patch) => setKV('settings', { ...(kv.settings || {}), ...patch });

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  // Attacks by match, so a page about one match does not go through every match of a season. Made again after a change.
  let byMatch = null;
  function attacksOf(matchId) {
    if (!byMatch) { byMatch = new Map(); for (const a of data.attacks.values()) { if (!byMatch.has(a.matchId)) byMatch.set(a.matchId, []); byMatch.get(a.matchId).push(a); } }
    return (byMatch.get(matchId) || []).slice().sort(VB.stats.order);
  }
  const matchesOf = (wsId) => [...data.matches.values()].filter((m) => m.wsId === wsId).sort((a, b) => (a.date < b.date ? 1 : -1));
  const teamsOf = (wsId) => [...data.teams.values()].filter((t) => t.wsId === wsId);

  async function deleteMatch(id) {
    const m = data.matches.get(id);
    await del('attacks', ...attacksOf(id).map((a) => a.id));
    for (const v of [...m.videos, ...(m.angles || [])]) await delHandle(v.id);
    if (ralliesOf(id)) await saveRallies(id, null);
    await del('matches', id);
  }

  async function deleteWorkspace(id) {
    for (const m of matchesOf(id)) await deleteMatch(m.id);
    await forgetTeams(...teamsOf(id).map((t) => t.id));
    await del('workspaces', id);
    if (kv.plays) await setKV('plays', kv.plays.filter((p) => p.wsId !== id));
    if (kv.aim) { for (const c of kv.aim.clips) if (c.wsId === id) for (const f of VB.aimbook.films(c)) { await delHandle(f.video.id); if (f.video.kept) await dropKV('setfilm:' + f.video.id); } await setKV('aim', { ...kv.aim, clips: kv.aim.clips.filter((c) => c.wsId !== id) }); }
  }

  // Teams, and what was drawn up for them. Their matches are not touched, so only for teams without any.
  async function forgetTeams(...gone) {
    await del('teams', ...gone);
    if (kv.plays) await setKV('plays', kv.plays.filter((p) => !gone.includes(p.teamId)));
    if (kv.receive) await setKV('receive', Object.fromEntries(Object.entries(kv.receive).filter(([t]) => !gone.includes(t))));
    if (kv.goals && gone.some((t) => kv.goals[t])) await setKV('goals', Object.fromEntries(Object.entries(kv.goals).filter(([t]) => !gone.includes(t))));
    if (kv.cards && kv.cards.pairs) await setKV('cards', { ...kv.cards, pairs: Object.fromEntries(Object.entries(kv.cards.pairs).filter(([k]) => !k.split('|').some((t) => gone.includes(t)))) });
  }

  // Takes away only what the sample brought, so film a coach added beside it and reps saved in practice stay.
  async function removeSample() {
    const s = VB.SAMPLE;
    for (const m of s.matches) if (data.matches.has(m.id)) await deleteMatch(m.id);
    const left = matchesOf(s.workspace.id);
    const brought = (c) => VB.SAMPLE_SETS.clips.some((x) => x.id === c.id);
    const own = kv.aim && kv.aim.clips.some((c) => c.wsId === s.workspace.id && !brought(c));
    if (left.length || own) await setKV('aim', { targets: {}, ...(kv.aim || {}), clips: kv.aim ? kv.aim.clips.filter((c) => !brought(c)) : [], gone: VB.SAMPLE_SETS.clips.map((x) => x.id) });
    if (!left.length && !own && !(kv.reps || []).some((r) => r.wsId === s.workspace.id)) return deleteWorkspace(s.workspace.id);
    await forgetTeams(...s.teams.map((t) => t.id).filter((id) => !left.some((m) => m.teamA === id || m.teamB === id)));
  }

  async function addSample() {
    const s = VB.SAMPLE;
    if (!s) return;
    const copy = JSON.parse(JSON.stringify(s));
    await put('workspaces', copy.workspace);
    await put('teams', ...copy.teams);
    await put('matches', ...copy.matches);
    await put('attacks', ...copy.attacks);
    for (const [id, pack] of Object.entries(copy.rallies || {})) await saveRallies(id, pack);
    await sampleGoals();
    if (kv.aim && kv.aim.gone) await setKV('aim', { ...kv.aim, gone: [] });
  }

  // A few goals for the sample team, unless there are some already.
  async function sampleGoals() {
    const mine = Object.entries(VB.SAMPLE.goals || {}).filter(([t]) => data.teams.has(t) && !(kv.goals && kv.goals[t]));
    if (mine.length) await setKV('goals', { ...(kv.goals || {}), ...JSON.parse(JSON.stringify(Object.fromEntries(mine))) });
  }
  /*
   * An older sample without the middles' routes, substitutions and serve times gets them. Only touches that are still the ones
   * it came with are filled in, so a correction made on film stays.
   */
  async function newerSample(id) {
    const [mine, fresh] = [ralliesOf(id), VB.SAMPLE.rallies[id]];
    if (!mine || !data.matches.has(id) || mine.rallies.length !== fresh.rallies.length || (mine.v || 0) >= (fresh.v || 0)) return;
    const now = JSON.parse(JSON.stringify(fresh));
    const core = (r) => r.hits.filter((x) => x.skill !== 'B' || x.grade !== '+'); // older ones left out blocks that were kept up
    const same = (r, f) => { const [p, q] = [core(r), core(f)]; return p.length === q.length && p.every((x, j) => x.skill === q[j].skill && x.team === q[j].team && x.grade === q[j].grade); };
    const took = new Set();
    mine.rallies.forEach((r, i) => {
      const f = now.rallies[i];
      if (r.first || !same(r, f)) return; // corrected in the stats file check
      if (r.fix && r.fix.length && r.hits.length !== f.hits.length) return; // moved in 3D, and those count the touches
      r.six = f.six;
      r.hits = f.hits;
      took.add(i);
    });
    for (const t of ['A', 'B']) mine.teams[t].players = { ...now.teams[t].players, ...mine.teams[t].players };
    mine.v = fresh.v;
    await saveRallies(id, mine);
    // the block marks and the place in the rally go with the film, which is new too
    const marks = VB.SAMPLE.attacks.filter((a) => a.matchId === id && data.attacks.has(a.id)).map((a) => ({ ...data.attacks.get(a.id), ...(a.blockAt ? { blockAt: JSON.parse(JSON.stringify(a.blockAt)) } : {}), ...(a.rally && took.has(a.rally[0]) ? { rally: [...a.rally] } : {}) }));
    if (marks.length) await put('attacks', ...marks);
    const teams = VB.SAMPLE.teams.filter((t) => data.teams.has(t.id)).map((t) => { const have = data.teams.get(t.id); return { ...have, roster: [...have.roster, ...t.roster.filter((p) => !have.roster.some((x) => x.num === p.num))] }; });
    if (teams.length) await put('teams', ...teams);
    await sampleGoals();
  }

  // A sample added by an earlier version of the app has no rallies yet.
  async function topUpSample() {
    const s = VB.SAMPLE;
    for (const m of (s && s.matches) || []) { // or no court lines on its film, or no second angle
      const mine = data.matches.get(m.id);
      const add = mine ? mine.videos.filter((v) => !v.court && v.src && (m.videos.find((x) => x.id === v.id) || {}).court) : [];
      add.forEach((v) => { v.court = m.videos.find((x) => x.id === v.id).court; });
      const angle = mine && m.angles && !mine.angles && mine.videos.some((v) => v.id === m.angles[0].of && v.src);
      if (angle) {
        mine.angles = JSON.parse(JSON.stringify(m.angles));
        const runs = s.attacks.filter((a) => a.steps && data.attacks.has(a.id)).map((a) => ({ steps: a.steps, ...data.attacks.get(a.id) }));
        if (runs.length) await put('attacks', ...runs);
      }
      const calls = mine && ['stops', 'challenges'].filter((k) => m[k] && !mine[k]); // nothing written down there yet
      for (const k of calls || []) mine[k] = JSON.parse(JSON.stringify(m[k]));
      if (add.length || angle || (calls && calls.length)) await put('matches', mine);
    }
    for (const [id, pack] of Object.entries((s && s.rallies) || {})) {
      if (ralliesOf(id)) await newerSample(id);
      if (!data.matches.has(id) || ralliesOf(id)) continue;
      await put('attacks', ...s.attacks.filter((a) => a.matchId === id && a.rally && data.attacks.has(a.id)).map((a) => ({ ...data.attacks.get(a.id), rally: a.rally })));
      await saveRallies(id, pack);
      await put('teams', ...s.teams.filter((t) => data.teams.has(t.id) && !data.teams.get(t.id).colors).map((t) => ({ ...data.teams.get(t.id), colors: t.colors })));
    }
  }

  // As it is on disk right now. Another tab may have saved things this one has not seen.
  async function fresh() {
    if (!db) return backup();
    const all = {};
    for (const k of KINDS) all[k] = new Map((await req(db.transaction(k).objectStore(k).getAll())).map((x) => [x.id, x]));
    const s = db.transaction('kv').objectStore('kv');
    const [keys, vals] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
    return backup(null, all, Object.fromEntries(keys.map((k, i) => [k, vals[i]])));
  }

  function backup(matchId, data = VB.store.data, kv = VB.store.kv) {
    const pick = (kind, f) => [...data[kind].values()].filter(f || (() => true));
    const ralliesOf = (id) => kv[RALLIES + id] || null;
    const out = { app: 'side-out-volleyball', version: 1, exportedAt: new Date().toISOString() };
    if (matchId) {
      const m = data.matches.get(matchId);
      out.workspaces = pick('workspaces', (w) => w.id === m.wsId);
      out.teams = pick('teams', (t) => t.id === m.teamA || t.id === m.teamB);
      out.matches = [m];
      out.attacks = attacksOf(matchId);
    } else {
      for (const k of KINDS) out[k] = pick(k);
      out.settings = kv.settings || null;
      out.defenses = kv.defenses || [];
      out.reels = kv.reels || [];
      out.plays = kv.plays || [];
      out.receive = kv.receive || {};
      out.cards = kv.cards || {};
      out.goals = kv.goals || {};
      out.matchup = kv.matchup || {};
      out.aim = kv.aim || null;
      out.notes = Object.fromEntries(Object.entries(kv).filter(([k]) => k.startsWith('notes:')).map(([k, v]) => [k.slice(6), v]));
      out.importTypes = kv.importTypes || {};
      out.importPass = kv.importPass || {};
    }
    out.rallies = Object.fromEntries(out.matches.filter((m) => ralliesOf(m.id)).map((m) => [m.id, ralliesOf(m.id)]));
    return out;
  }

  /*
   * Adds to what is here. The same team under another id (the browser was cleared, or it comes from another computer) is taken as
   * one team. A record that is in both becomes the file's copy, unless mine is set: then only what is missing comes in.
   */
  async function restore(json, { mine: keep = false } = {}) {
    if (!json || json.app !== 'side-out-volleyball' || !KINDS.every((k) => Array.isArray(json[k]))) {
      throw new Error('That file is not a Side Out backup.');
    }
    for (const k of KINDS) if (json[k].some((x) => !x || typeof x.id !== 'string')) throw new Error('That backup is damaged.');
    json = VB.backup.rename(json, { workspaces: [...data.workspaces.values()], teams: [...data.teams.values()] }, VB.SAMPLE.workspace.id);
    // Only the bundled sample film has a path. Anything else must be a file the coach picks.
    const sample = VB.SAMPLE.matches.flatMap((m) => m.videos.map((v) => v.src));
    for (const m of json.matches) for (const v of m.videos || []) if (v.src && !sample.includes(v.src)) delete v.src;
    // Teams that were here keep their name and what the coach gave them; the file fills in the rest.
    const teams = json.teams.map((t) => {
      const here = data.teams.get(t.id);
      if (!here || !keep) return t;
      const roster = here.roster || [];
      return { ...t, ...here, roster: [...roster, ...(t.roster || []).filter((p) => p && !roster.some((x) => x.num === p.num))] };
    });
    await put('workspaces', ...json.workspaces.filter((w) => !data.workspaces.has(w.id) || !keep));
    await put('teams', ...teams);
    for (const k of ['matches', 'attacks']) if (json[k].length) await put(k, ...json[k]);
    for (const m of json.matches) {
      const pack = json.rallies && json.rallies[m.id];
      if (pack && Array.isArray(pack.rallies) && pack.teams && pack.teams.A && pack.teams.B) await saveRallies(m.id, pack);
    }
    // yours and theirs: the winner's go in last.
    const both = (a, b) => (keep ? { ...b, ...a } : { ...a, ...b });
    const plain = (x) => x && typeof x === 'object' && !Array.isArray(x);
    const lists = (key, valid) => {
      if (!Array.isArray(json[key]) || !json[key].length) return null;
      const good = json[key].filter(valid);
      const here = kv[key] || [];
      const has = (l, x) => l.some((y) => y && y.id === x.id);
      return setKV(key, keep ? [...here, ...good.filter((x) => !has(here, x))] : [...here.filter((x) => !has(json[key], x)), ...good]);
    };
    if (plain(json.settings)) await setKV('settings', both(kv.settings || {}, json.settings));
    await lists('defenses', VB.defense.valid);
    await lists('reels', VB.reels.valid);
    await lists('plays', VB.plays.valid);
    if (json.receive && typeof json.receive === 'object') {
      const mine = { ...(kv.receive || {}) };
      for (const [team, byRot] of Object.entries(json.receive)) mine[team] = both(mine[team] || {}, Object.fromEntries(Object.entries(byRot || {}).filter(([rot, f]) => /^[1-6]$/.test(rot) && VB.receive.valid(f))));
      await setKV('receive', mine);
    }
    if (json.cards && json.cards.pairs && typeof json.cards.pairs === 'object') {
      const mine = kv.cards || {};
      await setKV('cards', { ...mine, pairs: both(mine.pairs || {}, Object.fromEntries(Object.entries(json.cards.pairs).filter(([, d]) => VB.cards.valid(d)))) });
    }
    if (plain(json.aim)) { // practice sets and their targets
      const mine = { targets: {}, clips: [], ...(kv.aim || {}) };
      const good = (Array.isArray(json.aim.clips) ? json.aim.clips : []).filter((c) => VB.aim.okClip(c) && data.workspaces.has(c.wsId)).map((c) => { const known = VB.SAMPLE_SETS.clips.flatMap((x) => VB.aimbook.films(x).map((f) => f.video.src)); const bare = (f) => { const v = { ...f.video }; if (!known.includes(v.src)) delete v.src; return { ...f, video: v }; }; return { ...bare(c), ...(c.second ? { second: bare(c.second) } : {}) }; });
      const targets = Object.fromEntries(Object.entries(plain(json.aim.targets) ? json.aim.targets : {}).filter(([, t]) => VB.aim.okTarget(t)));
      const has = (l, c) => l.some((x) => x.id === c.id);
      await setKV('aim', { ...mine, targets: both(mine.targets, targets), clips: keep ? [...mine.clips, ...good.filter((c) => !has(mine.clips, c))] : [...mine.clips.filter((c) => !has(good, c)), ...good] });
    }
    if (plain(json.goals)) await setKV('goals', keep ? VB.goals.join(json.goals, kv.goals) : VB.goals.join(kv.goals, json.goals));
    if (plain(json.matchup)) {
      const mine = kv.matchup || {};
      const six = (x) => plain(x) && x.rot >= 1 && x.rot <= 6 && Array.isArray(x.six) && x.six.length === 6 && x.six.every((n) => typeof n === 'string');
      const id = (x) => x == null || typeof x === 'string';
      const picks = Object.fromEntries(Object.entries(json.matchup).filter(([ws, x]) => data.workspaces.has(ws) && plain(x) && id(x.us) && id(x.them)));
      const pairs = Object.fromEntries(Object.entries(plain(json.matchup.pairs) ? json.matchup.pairs : {}).filter(([k, x]) => plain(x) && k.split('|').every((t) => data.teams.has(t))));
      const lines = Object.fromEntries(Object.entries(plain(json.matchup.lines) ? json.matchup.lines : {}).filter(([, x]) => six(x)));
      await setKV('matchup', { ...both(mine, picks), pairs: both(mine.pairs || {}, pairs), lines: both(mine.lines || {}, lines) });
    }
    if (plain(json.notes)) for (const [team, text] of Object.entries(json.notes)) if (typeof text === 'string' && data.teams.has(team) && !(keep && kv['notes:' + team])) await setKV('notes:' + team, text);
    for (const [key, ok] of [['importTypes', (v) => typeof v === 'string'], ['importPass', (v) => v === null || typeof v === 'number']]) {
      if (plain(json[key]) && Object.keys(json[key]).length) await setKV(key, both(kv[key] || {}, Object.fromEntries(Object.entries(json[key]).filter(([, v]) => ok(v)))));
    }
    return { matches: json.matches.length, attacks: json.attacks.length };
  }

  VB.store = {
    open, data, kv, put, del, setKV, dropKV, putHandle, getHandle, settings, saveSettings, uid,
    delHandle, attacksOf, matchesOf, teamsOf, ralliesOf, saveRallies, deleteMatch, deleteWorkspace, forgetTeams, addSample, removeSample, backup, fresh, restore, listen: (fn) => { heard = fn; },
    get saving() { return !!db; }, get rev() { return rev; }, revOf: (id) => revs.get(id) || 0,
  };
})();
