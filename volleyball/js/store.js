/* Local storage. Everything stays in this browser's IndexedDB; nothing is uploaded. */
(function () {
  const VB = window.VB;
  const KINDS = ['workspaces', 'teams', 'matches', 'attacks'];
  let db = null;

  const data = { workspaces: new Map(), teams: new Map(), matches: new Map(), attacks: new Map() };
  const kv = {};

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
    for (const o of objs) data[kind].set(o.id, o);
    return write(kind, (s) => objs.forEach((o) => s.put(o)));
  }
  function del(kind, ...ids) {
    for (const id of ids) data[kind].delete(id);
    return write(kind, (s) => ids.forEach((id) => s.delete(id)));
  }
  function setKV(k, v) {
    kv[k] = v;
    return write('kv', (s) => s.put(v, k));
  }

  // Touch-by-touch rallies from a stats file. Kept beside the match, since only the 3D view reads them.
  const RALLIES = 'rallies:';
  const ralliesOf = (matchId) => kv[RALLIES + matchId] || null;
  function saveRallies(matchId, pack) {
    if (pack) return setKV(RALLIES + matchId, pack);
    delete kv[RALLIES + matchId];
    return write('kv', (s) => s.delete(RALLIES + matchId));
  }

  const putHandle = (id, h) => write('handles', (s) => s.put(h, id));
  const getHandle = async (id) => (db ? req(db.transaction('handles').objectStore('handles').get(id)) : null);
  const delHandle = (id) => write('handles', (s) => s.delete(id));

  const settings = () => ({ ...VB.DEFAULT_SETTINGS, ...(kv.settings || {}) });
  const saveSettings = (patch) => setKV('settings', { ...(kv.settings || {}), ...patch });

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const attacksOf = (matchId) => [...data.attacks.values()].filter((a) => a.matchId === matchId).sort(VB.stats.order);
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
  }

  // Teams, and what was drawn up for them. Their matches are not touched, so only for teams without any.
  async function forgetTeams(...gone) {
    await del('teams', ...gone);
    if (kv.plays) await setKV('plays', kv.plays.filter((p) => !gone.includes(p.teamId)));
    if (kv.receive) await setKV('receive', Object.fromEntries(Object.entries(kv.receive).filter(([t]) => !gone.includes(t))));
    if (kv.cards && kv.cards.pairs) await setKV('cards', { ...kv.cards, pairs: Object.fromEntries(Object.entries(kv.cards.pairs).filter(([k]) => !k.split('|').some((t) => gone.includes(t)))) });
  }

  // Takes away only what the sample brought, so film a coach added beside it stays.
  async function removeSample() {
    const s = VB.SAMPLE;
    for (const m of s.matches) if (data.matches.has(m.id)) await deleteMatch(m.id);
    const left = matchesOf(s.workspace.id);
    if (!left.length) return deleteWorkspace(s.workspace.id);
    await del('teams', ...s.teams.map((t) => t.id).filter((id) => !left.some((m) => m.teamA === id || m.teamB === id)));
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
      if (add.length || angle) await put('matches', mine);
    }
    for (const [id, pack] of Object.entries((s && s.rallies) || {})) {
      if (!data.matches.has(id) || ralliesOf(id)) continue;
      await put('attacks', ...s.attacks.filter((a) => a.matchId === id && a.rally && data.attacks.has(a.id)).map((a) => ({ ...data.attacks.get(a.id), rally: a.rally })));
      await saveRallies(id, pack);
      await put('teams', ...s.teams.filter((t) => data.teams.has(t.id) && !data.teams.get(t.id).colors).map((t) => ({ ...data.teams.get(t.id), colors: t.colors })));
    }
  }

  function backup(matchId) {
    const pick = (kind, f) => [...data[kind].values()].filter(f || (() => true));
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
    }
    out.rallies = Object.fromEntries(out.matches.filter((m) => ralliesOf(m.id)).map((m) => [m.id, ralliesOf(m.id)]));
    return out;
  }

  // Adds to what is here; a record with the same id is replaced by the file's copy.
  async function restore(json) {
    if (!json || json.app !== 'side-out-volleyball' || !KINDS.every((k) => Array.isArray(json[k]))) {
      throw new Error('That file is not a Side Out backup.');
    }
    for (const k of KINDS) if (json[k].some((x) => !x || typeof x.id !== 'string')) throw new Error('That backup is damaged.');
    // Only the bundled sample film has a path. Anything else must be a file the coach picks.
    const sample = VB.SAMPLE.matches.flatMap((m) => m.videos.map((v) => v.src));
    for (const m of json.matches) for (const v of m.videos || []) if (v.src && !sample.includes(v.src)) delete v.src;
    for (const k of KINDS) if (json[k].length) await put(k, ...json[k]);
    for (const m of json.matches) {
      const pack = json.rallies && json.rallies[m.id];
      if (pack && Array.isArray(pack.rallies) && pack.teams && pack.teams.A && pack.teams.B) await saveRallies(m.id, pack);
    }
    if (json.settings) await saveSettings(json.settings);
    if (Array.isArray(json.defenses) && json.defenses.length) {
      const mine = (kv.defenses || []).filter((d) => !json.defenses.some((x) => x && x.id === d.id));
      await setKV('defenses', [...mine, ...json.defenses.filter(VB.defense.valid)]);
    }
    if (Array.isArray(json.reels) && json.reels.length) {
      const mine = (kv.reels || []).filter((r) => !json.reels.some((x) => x && x.id === r.id));
      await setKV('reels', [...mine, ...json.reels.filter(VB.reels.valid)]);
    }
    if (Array.isArray(json.plays) && json.plays.length) {
      const mine = (kv.plays || []).filter((p) => !json.plays.some((x) => x && x.id === p.id));
      await setKV('plays', [...mine, ...json.plays.filter(VB.plays.valid)]);
    }
    if (json.receive && typeof json.receive === 'object') {
      const mine = { ...(kv.receive || {}) };
      for (const [team, byRot] of Object.entries(json.receive)) mine[team] = { ...(mine[team] || {}), ...Object.fromEntries(Object.entries(byRot || {}).filter(([rot, f]) => /^[1-6]$/.test(rot) && VB.receive.valid(f))) };
      await setKV('receive', mine);
    }
    if (json.cards && json.cards.pairs && typeof json.cards.pairs === 'object') {
      const mine = kv.cards || {};
      await setKV('cards', { ...mine, pairs: { ...(mine.pairs || {}), ...Object.fromEntries(Object.entries(json.cards.pairs).filter(([, d]) => VB.cards.valid(d))) } });
    }
    return { matches: json.matches.length, attacks: json.attacks.length };
  }

  VB.store = {
    open, data, kv, put, del, setKV, putHandle, getHandle, settings, saveSettings, uid,
    delHandle, attacksOf, matchesOf, teamsOf, ralliesOf, saveRallies, deleteMatch, deleteWorkspace, forgetTeams, addSample, removeSample, backup, restore,
    get saving() { return !!db; },
  };
})();
