/*
 * The automatic backup. A little after the last change, and when the app is put away, everything a coach made goes into a file in
 * a folder they picked: tags, rosters, plays, reels, notes and settings, but no film. One file a day, about two weeks of them.
 * Chrome and Edge only; other browsers cannot write to a folder. The rules are in core/backup.js.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const B = VB.backup;
  const WAIT = 12e3; // after the last change
  const MOST = 9e4; // after the first one, while more keep coming
  const state = { on: null, name: '', wrong: '', shares: false }; // on: 'ready' | 'locked' | 'lost' | null
  const seen = new Set(); // lines on the page
  const tell = () => seen.forEach((fn) => fn());
  let [folder, first, timer, busy, edits, asked] = [null, 0, 0, null, 0, false];

  const can = () => !!window.showDirectoryPicker && store.saving;
  const info = () => store.kv.autosave || {}; // { mark, mine, due, no, last: { day, n, matches, attacks, at } }
  const note = (patch) => store.setKV('autosave', { ...info(), ...patch });
  const local = (ms) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  function when(ms) {
    const d = new Date(ms);
    const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const day = local(ms);
    return `${day === local(Date.now()) ? 'today' : day === local(Date.now() - 864e5) ? 'yesterday' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at ${time}`;
  }
  const place = (create = false) => (folder.name === B.DIR ? folder : folder.getDirectoryHandle(B.DIR, { create })); // the backups folder itself may be the one picked

  /* ---------- saving ---------- */
  function changed() {
    edits++;
    if (!info().mine) note({ mine: true });
    if (!folder) return tell();
    if (!info().due) note({ due: true });
    if (state.on === 'ready') return soon();
    if (asked || state.on !== 'locked') return;
    asked = true;
    ui.toast(`Backups to ${state.name} are waiting for your OK.`, { label: 'Turn back on', run: resume });
  }
  function soon() {
    if (!first) first = Date.now();
    clearTimeout(timer);
    timer = setTimeout(save, Math.max(0, Math.min(WAIT, first + MOST - Date.now())));
  }
  // An app nobody has worked in yet is not worth a backup, and must not look like one.
  async function save() {
    clearTimeout(timer);
    if (busy) return busy.then(() => (info().due ? save() : null));
    if (!folder || state.on !== 'ready' || !info().mine) return null;
    first = 0;
    busy = write().catch((e) => {
      console.warn('Could not save the backup', e);
      if (e.name === 'NotAllowedError') state.on = 'locked'; else if (e.name === 'NotFoundError') state.on = 'lost';
      else state.wrong = e.name === 'QuotaExceededError' ? 'The disk is full.' : e.message;
    });
    await busy;
    busy = null;
    tell();
    return null;
  }
  async function write() {
    const at = edits;
    const json = await store.fresh();
    const sample = VB.SAMPLE.matches.map((m) => m.id);
    const now = { matches: json.matches.filter((m) => !sample.includes(m.id)).length, attacks: json.attacks.filter((a) => !sample.includes(a.matchId)).length };
    const day = local(Date.now());
    const n = B.turn(info().last, day, now);
    const dir = await place(true);
    const f = await dir.getFileHandle(B.name(day, info().mark, n), { create: true });
    const w = await f.createWritable(); // goes to the side first, so a file cut short never takes the place of a whole one
    const blob = new Blob([JSON.stringify(json)], { type: 'application/json' });
    await w.write(blob);
    await w.close();
    if ((await f.getFile()).size !== blob.size) throw new Error('The file was cut short.');
    state.wrong = '';
    await note({ last: { ...now, day, n, at: Date.now() }, due: edits !== at });
    if (edits !== at) soon();
    const names = [];
    for await (const x of dir.keys()) names.push(x);
    for (const x of B.old(names, info().mark)) await dir.removeEntry(x);
  }

  /* ---------- the folder ---------- */
  async function start() {
    if (!info().mark) await note({ mark: Math.random().toString(36).slice(2, 6).padEnd(4, '0'), mine: !store.born });
    store.listen(changed);
    folder = await store.getHandle('backup').catch(() => null);
    if (!folder) return tell();
    state.name = folder.name;
    state.on = (await folder.queryPermission({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted' ? 'ready' : 'locked';
    state.shares = await shares();
    tell();
    if (info().due) save();
  }
  const shares = async (other) => { const o = other || await store.getHandle('folder').catch(() => null); return !!(folder && o && await folder.isSameEntry(o)); };
  // Inside a click.
  async function resume() {
    if (!folder || (await folder.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) !== 'granted') return;
    state.on = 'ready';
    tell();
    if (state.shares && VB.folder.state.on === 'locked') VB.folder.look();
    if (info().due) await save();
  }
  async function choose() {
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'backups', mode: 'readwrite' }); } catch (e) { if (e.name !== 'AbortError') { console.warn(e); ui.toast('That folder cannot be used. Pick another one.'); } return false; }
    return use(dir);
  }
  async function use(dir) {
    if ((await dir.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) !== 'granted') { ui.toast(`Backups need your OK to save in ${dir.name}.`); return false; }
    folder = dir;
    try { await store.putHandle('backup', dir); } catch (e) { console.warn('Could not remember this folder', e); }
    Object.assign(state, { on: 'ready', name: dir.name, wrong: '', shares: await shares() });
    await note({ no: false, last: null });
    await offer();
    await save();
    tell();
    return true;
  }
  async function stop() {
    await save();
    clearTimeout(timer);
    await store.delHandle('backup');
    folder = null;
    Object.assign(state, { on: null, name: '', wrong: '', shares: false });
    await note({ no: true, due: false });
    tell();
  }

  /* ---------- bringing one back ---------- */
  async function files() {
    const dir = await place().catch(() => null);
    if (!dir) return [];
    const out = [];
    for await (const x of dir.values()) { const n = x.kind === 'file' && B.read(x.name); if (n) out.push({ ...n, f: await x.getFile() }); }
    return out.sort((a, b) => b.f.lastModified - a.f.lastModified);
  }
  const have = () => ({ workspaces: [...store.data.workspaces.values()], teams: [...store.data.teams.values()], matches: [...store.data.matches.values()], attacks: [...store.data.attacks.values()], rallies: store.ralliesOf });
  const parse = async (f) => { const j = JSON.parse(await f.text()); if (!j || j.app !== 'side-out-volleyball' || !['workspaces', 'teams', 'matches', 'attacks'].every((k) => Array.isArray(j[k]))) throw new Error('That file is not a Side Out backup.'); return j; };

  // When a folder is picked: does it hold work, from before the browser was cleared or from another computer, that is not here?
  async function offer() {
    const other = (await files()).find((x) => x.mark !== info().mark);
    if (!other) return;
    let json;
    try { json = await parse(other.f); } catch (e) { return console.warn(other.file, e); }
    if (B.compare(json, have()).some((r) => (r.kind === 'new' && !sampled(r.m)) || (r.kind === 'twin' && !info().mine))) await bring(json, other.f.lastModified);
  }
  const sampled = (m) => VB.SAMPLE.matches.some((x) => x.id === m.id);

  // Match by match, so nothing here is replaced without the coach seeing it. sure: they picked this very file.
  function bring(raw, at, sure = false) {
    const rows = B.compare(raw, have()).filter((r) => r.kind !== 'same' && !(r.kind === 'new' && sampled(r.m))).map((r) => ({ ...r, on: r.kind === 'new' || sure || (r.kind === 'twin' && !info().mine) }));
    const same = raw.matches.filter((m) => !sampled(m)).length - rows.filter((r) => !sampled(r.m)).length;
    const say = { new: () => 'Not in the app', changed: (r) => `In the app with ${ui.count(r.mine, 'attack')}. The backup’s copy would replace it`, twin: (r) => (r.here.videos.every((v) => v.pending) ? 'In the app from the same stats file, without film. The backup’s copy would replace it' : 'In the app from the same stats file. The backup’s copy would replace it') };
    const day = (m) => (m.date ? new Date(m.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
    const list = h('div', { class: 'folder-list' }, rows.map((r) => h('section', { class: 'folder-item' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: r.on, onchange: (e) => { r.on = e.target.checked; } }), h('strong', {}, r.m.title)),
      h('p', { class: 'muted small' }, `${[day(r.m), ui.count(r.n, 'attack')].filter(Boolean).join(' · ')}. ${say[r.kind](r)}.`))));
    return new Promise((done) => ui.modal('Bring back your tags', h('div', { class: 'form' },
      h('p', {}, `${at ? `This backup is from ${when(at)}. ` : ''}${rows.length ? 'Pick the matches to bring back.' : 'Every match in it is in the app already.'}${same && rows.length ? ` ${ui.count(same, 'more match', 'more matches')} in it ${same > 1 ? 'are' : 'is'} the same here.` : ''}`),
      rows.length ? list : null,
      h('p', { class: 'muted small' }, 'Plays, reels, line-ups and notes that are missing here come back too. Film is not in a backup: it is found again by itself if it is in your match folder.')),
    [{ label: 'Not now', run() {} }, { label: 'Bring back', kind: 'primary', run: async () => {
      const got = rows.filter((r) => r.on);
      for (const r of got) if (r.kind === 'twin' || r.kind === 'changed') await clear(r.here);
      let json = B.only(raw, got.map((r) => r.m.id));
      // The sample comes back from its own menu item, not from here.
      const ws = VB.SAMPLE.workspace.id;
      if (!store.data.workspaces.has(ws) && !json.matches.some((m) => m.wsId === ws)) json = { ...json, workspaces: json.workspaces.filter((w) => w.id !== ws), teams: json.teams.filter((t) => t.wsId !== ws) };
      try { await store.restore(json, { mine: true }); } catch (e) { return void ui.toast(e.message); }
      const to = got.length && store.data.matches.get(got[0].m.id);
      if (to) VB.app.setScope({ wsId: to.wsId, teamId: null, matchIds: null });
      await VB.schools.tidy();
      if (VB.folder.state.on === 'ready') await VB.folder.look();
      ui.toast(got.length ? `Brought back ${ui.count(got.length, 'match', 'matches')} and ${ui.count(got.reduce((n, r) => n + r.n, 0), 'attack')}` : 'Anything that was missing is back');
      VB.app.render();
    } }], { onclose: done }));
  }
  // The match goes, but the way to its film stays when the backup's copy has the same one.
  async function clear(m) {
    const ways = await Promise.all([...m.videos, ...(m.angles || [])].map(async (v) => [v.id, await store.getHandle(v.id).catch(() => null)]));
    await store.deleteMatch(m.id);
    for (const [id, way] of ways) if (way) await store.putHandle(id, way);
  }
  // A backup or a shared match picked by hand. Straight in when it touches nothing that is here.
  async function open(f) {
    const json = await parse(f);
    if (B.compare(json, have()).some((r) => r.kind === 'changed' || r.kind === 'twin')) return bring(json, 0, true);
    const n = await store.restore(json);
    ui.toast(`Imported ${ui.count(n.matches, 'match', 'matches')} and ${ui.count(n.attacks, 'attack')}`);
    return VB.app.render();
  }

  /* ---------- on the page ---------- */
  async function dialog() {
    const body = h('div', { class: 'form backups' });
    const btn = (label, run, kind = '') => h('button', { type: 'button', class: 'btn ' + kind, onclick: async (e) => { e.currentTarget.disabled = true; await run(); await paint(); } }, label);
    const paint = async () => {
      const own = await store.getHandle('folder').catch(() => null);
      const { last } = info();
      const about = h('p', {}, 'Your tags, rosters, plays, reels and notes live in this browser. Clearing its data deletes them. With a backup folder, the app saves a copy there by itself, a few seconds after you change something. Film is not copied.');
      if (!can()) {
        return ui.swap(body, h('p', {}, 'Your tags, rosters, plays, reels and notes live in this browser. Clearing its data deletes them.'), h('p', {}, 'This browser does not let an app save to a folder by itself. Chrome and Edge do. Here, save one now and then instead.'),
          h('div', { class: 'row' }, btn('Back up everything', async () => VB.app.saveAll(), 'primary')));
      }
      if (!folder) {
        return ui.swap(body, about, h('div', { class: 'row' }, own ? btn(`Use ${own.name}, your match folder`, () => use(own), 'primary') : null, btn(own ? 'Choose another folder' : 'Choose a folder', choose, own ? '' : 'primary')));
      }
      const list = state.on === 'ready' ? await files().catch(() => []) : [];
      return ui.swap(body, about,
        h('p', { class: 'backup-now' }, h('b', {}, state.on === 'ready' ? (state.wrong ? 'Not saving.' : 'On.') : 'Paused.'), state.on === 'locked' ? ` The browser needs your OK to save in ${state.name} again.` : state.on === 'lost' ? ` ${state.name} is not where it was.` : state.wrong ? ` ${state.wrong}` : last ? ` Saved ${when(last.at)} in ${state.name}, in the folder “${B.DIR}”.` : ` Saves in ${state.name} once you change something.`),
        h('div', { class: 'row' }, state.on === 'locked' ? btn('Turn back on', resume, 'primary') : state.on === 'ready' ? btn('Save now', async () => { await note({ mine: true }); await save(); }) : null, btn('Choose another folder', choose, state.on === 'lost' ? 'primary' : ''), btn('Turn off', stop)),
        list.length ? h('section', {}, h('h3', {}, 'Backups there'), h('ul', { class: 'backup-list' }, list.slice(0, 30).map((x) => h('li', {}, h('span', {}, h('b', {}, when(x.f.lastModified).replace(/^./, (c) => c.toUpperCase())), h('small', {}, `${x.f.size > 1e6 ? `${(x.f.size / 1e6).toFixed(1)} MB` : `${Math.ceil(x.f.size / 1e3)} KB`}${x.mark === info().mark ? '' : ', from another browser or before this one was cleared'}`)),
          h('button', { type: 'button', class: 'btn', onclick: async () => { try { const json = await parse(await x.f); box.close(); await bring(json, x.f.lastModified); } catch (e) { ui.toast(e instanceof SyntaxError ? 'That file is damaged.' : e.message); } } }, 'Bring back'))))) : null);
    };
    const box = ui.modal('Automatic backup', body, [{ label: 'Close', run() {} }]);
    await paint();
  }

  /* On the matches page: a line that asks for something, or a quiet one that says all is well. */
  function line() {
    const el = h('div', { class: 'backup-line', hidden: true });
    const paint = () => {
      if (!el.isConnected && el.dataset.on) return seen.delete(paint);
      el.dataset.on = '1';
      const { mine, no, last } = info();
      const ask = (label, run, kind = '') => h('button', { type: 'button', class: 'btn ' + kind, onclick: run }, label);
      const work = [...store.data.matches.values()].some((m) => !sampled(m));
      const quiet = (text, label, run) => { el.className = 'backup-line quiet'; return [text, ' ', h('button', { type: 'button', class: 'linkbtn', onclick: run }, label)]; };
      el.className = 'backup-line asks';
      const got = state.on === 'lost' ? [`Your backup folder, ${state.name}, is not where it was.`, ask('Choose the folder again', choose)]
        : state.wrong ? [`The last backup to ${state.name} did not work. ${state.wrong}`, ask('Try again', save)]
          : state.on === 'locked' ? (state.shares && VB.folder.state.on === 'locked' ? null : [`Keep backing up to ${state.name}?`, ask('Turn back on', resume)])
            : state.on === 'ready' ? (last ? quiet(`Tags backed up to ${state.name} ${when(last.at)}.`, 'Backups', dialog) : null)
              : !mine ? quiet('Had tags in another browser, or cleared this one?', 'Bring back a backup', back)
                : can() && !no && work ? ['Your tags are only in this browser. Clearing its data deletes them.', ask('Not now', async () => { await note({ no: true }); tell(); }), ask('Back them up to a folder', dialog, 'primary')] : null;
      el.hidden = !got;
      return ui.swap(el, ...(got || []));
    };
    seen.add(paint);
    requestAnimationFrame(paint);
    return el;
  }
  async function back() {
    if (!can()) return VB.app.openFile();
    let dir;
    try { dir = await window.showDirectoryPicker({ id: 'backups', mode: 'readwrite' }); } catch (e) { return undefined; }
    const was = folder;
    folder = dir;
    const some = (await files()).length;
    folder = was;
    if (!some) return ui.modal('No backups there', h('p', {}, `There is no folder called “${B.DIR}” in ${dir.name}. Pick the folder that has it inside, or open a backup file you saved yourself.`), [{ label: 'Open a file', run: () => { VB.app.openFile(); } }, { label: 'Choose another folder', kind: 'primary', run: () => { back(); } }]);
    return use(dir);
  }

  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && info().due) save(); });
  addEventListener('pagehide', () => { if (info().due) save(); });

  VB.backups = { start, save, resume, use, choose, stop, shares, bring, open, dialog, line, state, can };
})();
