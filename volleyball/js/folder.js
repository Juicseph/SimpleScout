/*
 * One folder for a season: drop each match's film and stats files in it, and the app pairs them up and offers to import them.
 * Chrome and Edge remember the folder and look again each time the app opens. Other browsers have to be shown it each time.
 * Files stay where they are; nothing is moved, copied or uploaded. The pairing rules are in core/pairing.js.
 * Several stats files picked or dropped at once go through the same list, without a folder.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store, importer } = VB;
  const P = VB.pairing;
  const DEEP = 4;
  const MOST = 3000;
  const state = { on: null, name: '', busy: false, found: null }; // on: 'ready' | 'locked' | 'lost' | null
  const seen = new Set(); // banners on the page
  const memo = {}; // what each file is, for as long as the app is open
  const tell = () => seen.forEach((fn) => fn());

  /* ---------- reading the folder ---------- */
  async function walk(dir, path = '', out = [], deep = 0) {
    for await (const e of dir.values()) {
      if (out.length >= MOST || e.name.startsWith('.')) continue;
      if (e.kind === 'directory') { if (deep < DEEP) await walk(e, `${path}${e.name}/`, out, deep + 1); } else if (importer.isStats(e.name) || VB.media.isVideo({ name: e.name, type: '' })) out.push({ path: path + e.name, name: e.name, handle: e, get: () => e.getFile() });
    }
    return out;
  }
  const local = (ms) => { const d = new Date(ms); return new Date(ms - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

  // How much of an .xml is the same match as a .dvw, going by the plays in them.
  async function agree(...files) {
    try {
      const m = importer.parse(await Promise.all(files.map(async (f) => ({ name: f.name, text: importer.decode(await f.file.arrayBuffer()) }))));
      return m.sharpened / m.attacks.length - (m.gap ? 0.2 : 0); // the same clock is the better match of two
    } catch (e) { return 0; }
  }
  // What to remember a match by that the coach does not want offered again.
  const idOf = (g) => (VB.files.sure(g.info.key) ? g.info.key : `${g.info.key}|${g.stats[0].size}`);
  /* The match a stats file belongs with. A match's .dvw and .xml go together, and two copies of one file are one match. */
  async function mate(f, groups) {
    const stem = (n) => n.replace(/\.[^.]+$/, '').toLowerCase();
    const sure = groups.find((g) => g.info.key === f.info.key && (VB.files.sure(f.info.key) || g.stats.some((x) => x.size === f.size))) || groups.find((g) => g.stats.some((x) => stem(x.path) === stem(f.path)));
    if (sure) return sure;
    // By teams and date, for names that say nothing. The same two teams can meet twice in a day, so then the plays decide.
    const like = groups.filter((g) => g.stats.every((x) => x.info.kind !== f.info.kind) && (!g.info.date || !f.info.date || g.info.date === f.info.date) && P.mentions(P.words(f.info.a), g.info.a) && P.mentions(P.words(f.info.b), g.info.b));
    if (like.length === 1 && like[0].info.date && f.info.date) return like[0];
    let best = null;
    for (const g of like) { const n = await agree(g.stats[0], f); if (n >= 0.5 && (!best || n > best.n)) best = { g, n }; }
    return best && best.g;
  }

  /*
   * -> { news: [{ stats: [file], info, films, sets, why }], links: [{ match, films, ... }], adds: [{ match, stats, brings: ['xml'] }],
   *      old: [{ match }], films: [all free film], bad: [name] }
   * adds: stats files that a match here is missing.
   * picked: files the coach chose just now, so ones they once asked not to be offered are back in.
   */
  async function sort(list, picked = false, onstep = () => {}) {
    const many = list.filter((f) => importer.isStats(f.name)).length;
    let at = 0;
    const read = { ...(store.kv.folderSeen || {}), ...memo };
    const now = {};
    const groups = [];
    const films = [];
    const bad = [];
    for (const f of list) {
      const file = await f.get().catch(() => null);
      if (!file) continue;
      Object.assign(f, { file, size: file.size, day: local(file.lastModified) });
      if (!importer.isStats(f.name)) { films.push(f); continue; }
      onstep(++at, many);
      const id = [f.path, file.size, file.lastModified].join('|');
      let info = read[id];
      if (!info) {
        try {
          const m = importer.parse([{ name: f.name, text: importer.decode(await file.arrayBuffer()) }]);
          info = { key: m.key, kind: m.kind, number: m.number, date: m.date, a: m.teams.A.name, b: m.teams.B.name, sets: m.sets, n: m.attacks.length };
        } catch (e) { info = { bad: e.message }; }
      }
      now[id] = info;
      if (info.bad) { bad.push(f.name); continue; }
      f.info = info;
    }
    // Every .dvw first, so that each .xml has its match to go to. Two copies of one file: the newer.
    for (const f of list.filter((x) => x.info).sort((x, y) => (x.info.kind < y.info.kind ? -1 : x.info.kind > y.info.kind ? 1 : 0))) {
      const { info } = f;
      const twin = await mate(f, groups);
      if (!twin) { groups.push({ stats: [f], info, path: f.path, name: f.name }); continue; }
      const same = twin.stats.findIndex((x) => x.info.kind === info.kind);
      if (same < 0) twin.stats.push(f); else if (f.file.lastModified > twin.stats[same].file.lastModified) twin.stats[same] = f;
      const main = twin.stats.find((x) => x.info.kind === 'dvw') || twin.stats[0];
      Object.assign(twin, { info: main.info, path: main.path, name: main.name });
    }
    Object.assign(memo, now);
    if (!picked) await store.setKV('folderSeen', now);

    const ms = [...store.data.matches.values()];
    // Film a match knows by name and size but has lost the way to, as after a backup came back.
    for (const v of ms.flatMap((m) => [...m.videos, ...(m.angles || [])]).filter((x) => !x.pending && !x.src && x.size && !VB.media.picked(x))) {
      const f = films.find((x) => x.name === v.name && x.size === v.size);
      if (f && !(await store.getHandle(v.id).catch(() => null))) await VB.media.attach(v.id, { file: f.file, handle: f.handle });
    }
    // The match here that a group of files is of: by its number or name, or else by teams, date and then the plays.
    const here = new Map();
    for (const g of groups) {
      let match = ms.find((m) => g.stats.some((x) => VB.files.known(x.info.key, m)));
      const like = match ? [] : VB.files.near({ date: g.info.date, teams: { A: { name: g.info.a }, B: { name: g.info.b } } });
      if (like.length) try { const m = await open(g.stats); match = like.find((x) => VB.files.samePlays(m, x)); } catch (e) { console.warn(e); }
      here.set(g, match || null);
    }
    const has = (g) => here.get(g);
    const used = new Set(ms.flatMap((m) => [...m.videos, ...(m.angles || [])]).filter((v) => !v.pending).map((v) => `${v.name}|${v.size || ''}`));
    const free = films.filter((f) => !used.has(`${f.name}|${f.size}`));
    const skip = new Set((!picked && store.kv.folderSkip) || []);
    // Film that goes with a match already here is not offered to the new ones, so every stats file takes part.
    const cards = groups.map((g) => ({ g, path: g.path, name: g.name, number: g.info.number, date: g.info.date, a: g.info.a, b: g.info.b }));
    const { pairs } = P.pair(cards, free);
    const news = [];
    const links = [];
    const adds = [];
    const old = [];
    for (const { stats: { g }, films: mine, sets, why } of pairs) {
      const match = has(g);
      const item = { ...g, films: mine, sets, why };
      if (!match) { if (!skip.has(idOf(g))) news.push(item); } else if (mine.length && match.videos.every((v) => v.pending) && (match.videos.length === 1 ? mine.length === 1 : mine.length === match.videos.length)) links.push({ ...item, match }); else if (!VB.files.brings(match, g.stats.map((x) => x.info.kind)).length) old.push(item);
      if (match) item.match = match;
      const brings = match ? VB.files.brings(match, g.stats.map((x) => x.info.kind)) : [];
      if (brings.length && !adds.some((x) => x.match === match)) adds.push({ ...item, match, brings });
    }
    news.sort((x, y) => ((x.info.date || '') < (y.info.date || '') ? 1 : -1));
    adds.sort((x, y) => ((x.match.date || '') < (y.match.date || '') ? 1 : -1));
    return { news, links, adds, old, films: free, bad, total: groups.length };
  }
  const open = async (stats) => importer.parse(await Promise.all(stats.map(async (f) => ({ name: f.name, text: importer.decode(await f.file.arrayBuffer()) }))));
  // Adds what each match was missing. -> { n: how many matches, failed: [what went wrong] }
  async function addAll(adds, onstep = () => {}) {
    const failed = [];
    let n = 0;
    for (const [i, x] of adds.entries()) {
      onstep(i + 1, adds.length);
      try {
        // An .xml goes into a match that has its .dvw on its own. Otherwise everything there is for the match goes in together.
        const only = x.brings.length === 1 && x.brings[0] === 'xml' && store.ralliesOf(x.match.id);
        const m = await open(only ? x.stats.filter((f) => f.info.kind === 'xml') : x.stats);
        const no = VB.files.wrong(x.match, m);
        if (no) throw new Error(no);
        await VB.files.take(x.match, m);
        n++;
      } catch (e) { console.warn(e); failed.push(`${x.match.title}: ${e.message}`); }
    }
    return { n, failed };
  }

  const listed = (files) => files.map((g) => ({ path: g.file.name, name: g.file.name, handle: g.handle || null, get: async () => g.file }));
  // Says how far along the reading is, once it takes long enough to wonder.
  function reading() {
    const p = h('p', { role: 'status' }, 'Reading your files…');
    let box = null;
    const wait = setTimeout(() => { box = ui.modal('Reading your files', p); }, 600);
    return { step: (i, n) => { p.textContent = `Reading ${i} of ${n}…`; }, end: () => { clearTimeout(wait); if (box) box.close(); } };
  }
  /* Stats files, and film if there is some, picked or dropped all at once. files, film: [{ file, handle }]. */
  async function several(files, film = []) {
    const say = reading();
    let got;
    try { got = await sort(listed([...files, ...film]), true, say.step); } finally { say.end(); }
    // One match has a form of its own, with more to choose.
    if (got.total === 1 && !got.bad.length) return { one: [...got.news, ...got.links, ...got.adds, ...got.old][0].stats.map((f) => f.file) };
    if (!got.total) return { none: got.bad };
    const n = got.news.length + got.links.length;
    if (n || got.adds.length) review(got, n ? `${ui.count(n, 'match', 'matches')} in these files` : `Files for ${ui.count(got.adds.length, 'match', 'matches')}`);
    else ui.modal('Already imported', h('div', {}, h('p', {}, 'All of these are in the app:'), h('ul', { class: 'notes' }, got.old.map((g) => h('li', {}, g.match.title))), h('p', { class: 'muted small' }, AGAIN), unread(got)), [{ label: 'Close', kind: 'primary', run() {} }]);
    return {};
  }
  const AGAIN = 'To replace a file, open the menu of its match and choose Files for this match.';
  const unread = (got) => (got.bad.length ? h('p', { class: 'muted small' }, `Could not read ${got.bad.join(', ')}.`) : null);

  async function read(handle, onstep) {
    state.busy = true; tell();
    try {
      state.found = await sort(await walk(handle), false, onstep);
      Object.assign(state, { on: 'ready', name: handle.name });
    } catch (e) {
      console.warn('Could not read the folder', e);
      Object.assign(state, { on: 'lost', name: handle.name, found: null });
    }
    state.busy = false; tell();
    return state.found;
  }

  /* ---------- the folder itself ---------- */
  const kept = () => store.getHandle('folder').catch(() => null);
  // When the app opens. Reading may need a click first: that is the browser's rule, not ours.
  async function look() {
    const handle = await kept();
    if (!handle) return;
    state.name = handle.name;
    const may = await handle.queryPermission({ mode: 'read' }).catch(() => 'denied');
    if (may === 'granted') return read(handle);
    state.on = 'locked'; tell();
  }
  async function use(handle, show = true) {
    try { await store.putHandle('folder', handle); } catch (e) { console.warn('Could not remember this folder', e); }
    const got = await read(handle);
    if (show) after(got);
  }
  function after(got) {
    if (!got) return ui.toast(`${state.name} could not be read.`);
    if (got.news.length || got.links.length || got.adds.length) return review();
    ui.modal('Nothing new in the folder', h('p', {}, got.total ? `Every match in ${state.name} is in the app already.` : `There are no .dvw or .xml files in ${state.name} yet. Put each match's film and its stats file in it. They can be loose, or in a folder for each match.`), [{ label: 'Close', kind: 'primary', run() {} }]);
  }
  // save: the backup of the tags goes in there too.
  async function choose(save = false) {
    if (!window.showDirectoryPicker) return once();
    let handle;
    try { handle = await window.showDirectoryPicker({ id: 'matches', mode: save ? 'readwrite' : 'read' }); } catch (e) { if (e.name !== 'AbortError') { console.warn(e); return once(); } return; }
    if (save) { await store.putHandle('folder', handle).catch(() => {}); await VB.backups.use(handle); }
    return use(handle);
  }
  // Firefox and Safari: the browser hands over the files this once.
  const whole = () => new Promise((ok) => {
    const i = h('input', { type: 'file', multiple: true, style: { display: 'none' } });
    i.webkitdirectory = true;
    i.addEventListener('change', () => { ok([...i.files]); i.remove(); });
    i.addEventListener('cancel', () => { ok([]); i.remove(); });
    document.body.append(i);
    i.click();
  });
  const inside = (f) => (f.webkitRelativePath || f.name).split('/').slice(f.webkitRelativePath ? 1 : 0).join('/');
  const loose = (files) => files.filter((f) => importer.isStats(f.name) || VB.media.isVideo(f)).map((f) => ({ path: inside(f), name: f.name, handle: null, get: async () => f }));
  async function once() {
    const files = await whole();
    if (!files.length) return;
    state.name = (files[0].webkitRelativePath || 'the folder').split('/')[0];
    state.found = await sort(loose(files));
    after(state.found);
  }
  /*
   * Looks for files without showing a list of its own. how: 'kept' the folder for matches, 'folder' another one, just this once,
   * 'files' some files, or a folder handle from before. -> { got, name, handle } or null when the coach backed out.
   */
  async function seek(how, onstep) {
    if (how === 'files') {
      const files = await ui.pickFile('.dvw,.xml', true);
      return files.length ? { got: await sort(loose(files), true, onstep), name: ui.count(files.length, 'file'), handle: null } : null;
    }
    if (how === 'folder' && !window.showDirectoryPicker) {
      const files = await whole();
      return files.length ? { got: await sort(loose(files), true, onstep), name: (files[0].webkitRelativePath || 'the folder').split('/')[0], handle: null } : null;
    }
    const mine = how === 'kept' ? await kept() : null;
    if (how === 'kept' && !mine) return null;
    let handle = mine || how;
    if (how === 'folder') { try { handle = await window.showDirectoryPicker({ id: 'missing', mode: 'read' }); } catch (e) { if (e.name !== 'AbortError') throw e; return null; } }
    if (mine) {
      if ((await handle.requestPermission({ mode: VB.backups.state.shares ? 'readwrite' : 'read' }).catch(() => 'denied')) !== 'granted') return null;
      return { got: await read(handle, onstep), name: handle.name, handle: 'kept' };
    }
    return { got: await sort(await walk(handle), true, onstep), name: handle.name, handle };
  }
  // What some files are and where they belong, with nothing shown and nothing changed yet.
  const fit = (files) => sort(loose(files), true);
  async function again() {
    const handle = await kept();
    if (!handle) return choose();
    if ((await handle.requestPermission({ mode: VB.backups.state.shares ? 'readwrite' : 'read' }).catch(() => 'denied')) !== 'granted') return;
    if (VB.backups.state.shares) VB.backups.resume();
    after(await read(handle));
  }
  async function forget() {
    await store.delHandle('folder');
    Object.assign(state, { on: null, found: null, name: '' });
    tell();
  }

  // Its part of the Add match menu.
  async function items() {
    if (!(await kept())) return [{ label: 'Use a folder for all matches', run: intro }];
    return [{ heading: `Folder: ${state.name}` }, { label: 'Look for new files', run: again }, { label: 'Choose another folder', run: () => choose() }, { label: 'Stop using this folder', run: forget }];
  }
  function intro() {
    let save = VB.backups.can() && !VB.backups.state.on;
    const ask = save;
    ui.modal('One folder for your matches', h('div', { class: 'form' },
      h('p', {}, 'Pick a folder on this computer and keep every match in it: the film, and the .dvw and .xml that go with it. The app works out which files belong together from their names, dates and folders, and offers to import them.'),
      h('p', { class: 'muted' }, window.showDirectoryPicker ? 'It looks again each time you open the app. The files stay where they are.' : 'This browser cannot remember a folder, so you will show it again when you add matches. Chrome and Edge can. The files stay where they are.'),
      ask ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { save = e.target.checked; } }), 'Keep a backup of my tags in it too') : null),
    [{ label: 'Cancel', run() {} }, { label: 'Choose the folder', kind: 'primary', run: () => { choose(save); } }]);
  }

  /* A line on the matches page when there is something to do. */
  function banner() {
    const el = h('div', { class: 'folder-line', role: 'status', hidden: true });
    const paint = () => {
      if (!el.isConnected && el.dataset.on) return seen.delete(paint);
      el.dataset.on = '1';
      const { news = [], links = [], adds = [] } = state.found || {};
      const n = news.length + links.length + adds.length;
      const line = state.busy ? [`Looking in ${state.name}…`]
        : state.on === 'locked' ? [VB.backups.state.shares ? `Look in ${state.name} for new matches, and keep backing up to it?` : `Look in ${state.name} for new matches?`, h('button', { type: 'button', class: 'btn', onclick: again }, 'Look now')]
          : state.on === 'lost' ? [`${state.name} is not where it was.`, h('button', { type: 'button', class: 'btn', onclick: () => choose() }, 'Choose the folder again')]
            : n ? [h('strong', {}, [news.length ? `${ui.count(news.length, 'new match', 'new matches')}` : '', links.length ? `film for ${ui.count(links.length, 'match', 'matches')}` : '', adds.length ? `missing files for ${ui.count(adds.length, 'match', 'matches')}` : ''].filter(Boolean).join(', and ')), ` in ${state.name}`, h('button', { type: 'button', class: 'btn primary', onclick: review }, 'See what is there')] : null;
      el.hidden = !line;
      if (line) ui.swap(el, ...line);
    };
    seen.add(paint);
    requestAnimationFrame(paint);
    return el;
  }

  /* ---------- what was found ---------- */
  // picked: what several() found, with its heading. Otherwise it is about the folder.
  function review(picked, title) {
    const got = title ? picked : state.found;
    const own = [...store.data.workspaces.values()].filter((w) => w.id !== VB.SAMPLE.workspace.id);
    const last = store.kv.folderLast || {};
    let wsId = (own.find((w) => w.id === VB.app.ws().id) || own[0] || {}).id || '';
    // With no team of the coach's own yet, the one in most of these files is theirs.
    const tally = {};
    for (const g of got.news) for (const t of [g.info.a, g.info.b]) tally[t] = (tally[t] || 0) + 1;
    const mine = h('input', { value: own.length ? '' : VB.views.trimName((Object.entries(tally).sort((x, y) => y[1] - x[1])[0] || [''])[0]), 'aria-label': 'Your team' });
    const items = [...got.news.map((g) => ({ g, on: true, camera: last.camera || 'end', side: last.side || 'near', film: g.sets ? 'sets' : g.films[0] ? got.films.indexOf(g.films[0]) : -1 })), ...got.links.map((g) => ({ g, link: true, on: true }))];
    const name = (g) => `${VB.views.trimName(g.info.a)} vs ${VB.views.trimName(g.info.b)}`;
    const day = (g) => (g.info.date ? new Date(g.info.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date in the file');
    const list = h('div', { class: 'folder-list' });
    let go = null;
    const adds = got.adds || [];
    let filling = adds.length > 0; // the files that matches here were missing go in too
    const count = () => {
      if (!go) return;
      const n = items.filter((x) => x.on).length;
      go.textContent = `Add ${[n || !filling ? ui.count(n, 'match', 'matches') : '', filling ? `files for ${ui.count(adds.length, 'match', 'matches')}` : ''].filter(Boolean).join(' and ')}`;
      go.disabled = !n && !filling;
    };
    const paint = () => {
      ui.swap(list, ...items.map((x) => {
        const { g } = x;
        const sides = x.camera === 'side' ? [['left', 'left'], ['right', 'right']] : [['near', 'near side'], ['far', 'far side']];
        if (!sides.some(([s]) => s === x.side)) x.side = sides[0][0];
        const first = items.find((y) => !y.link && y.on) === x && items.filter((y) => !y.link && y.on).length > 2;
        const why = g.why.length ? `Paired by ${g.why.length > 1 ? `${g.why.slice(0, -1).join(', ')} and ${g.why[g.why.length - 1]}` : g.why[0]}` : '';
        return h('section', { class: `folder-item${x.on ? '' : ' off'}` },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: x.on, onchange: (e) => { x.on = e.target.checked; paint(); } }), h('strong', {}, x.link ? x.g.match.title : name(g))),
          h('p', { class: 'muted small' }, x.link ? 'Already here, without its film' : `${day(g)} · ${g.info.n} attacks in ${ui.count(g.info.sets, 'set')} · ${g.stats.map((s) => s.name).join(' and ')}`),
          x.link ? h('p', { class: 'small' }, `Film: ${g.films.map((f) => f.name).join(', ')}. ${why}.`)
            : title && !got.films.length ? null : h('div', { class: 'folder-film' }, h('span', {}, 'Film'),
              ui.select([...(g.sets ? [{ value: 'sets', label: `${g.films.length} films, one for each set` }] : []), ...got.films.map((f, i) => ({ value: String(i), label: f.path })), { value: '-1', label: 'No film yet' }], String(x.film), (v) => { x.film = v === 'sets' ? v : +v; }, { 'aria-label': `Film for ${name(g)}` }),
              h('small', { class: 'muted' }, why || 'No film here looks like this match')),
          x.link || !x.on ? null : h('div', { class: 'folder-cam' }, h('span', {}, 'Camera'), ui.segmented([{ value: 'end', label: 'End line' }, { value: 'side', label: 'Side' }], x.camera, (v) => { x.camera = v; paint(); }, 'Camera'),
            h('span', {}, `${VB.views.trimName(g.info.a)} starts on the`), ui.segmented(sides.map(([value, label]) => ({ value, label })), x.side, (v) => { x.side = v; paint(); }, 'Side of the first team in set 1'),
            first ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { for (const y of items) Object.assign(y, { camera: x.camera, side: x.side }); paint(); ui.toast('Every match has the same camera now.'); } }, 'Same for every match') : null),
          x.link || title ? null : h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await store.setKV('folderSkip', [...(store.kv.folderSkip || []), idOf(g)]); got.news = got.news.filter((y) => y !== g); items.splice(items.indexOf(x), 1); tell(); paint(); } }, 'Do not offer this one again'));
      }));
      count();
    };
    paint();
    const err = h('p', { class: 'form-err', role: 'alert' });
    const box = ui.modal(title || `In ${state.name}`, h('div', { class: 'form' }, adds.length ? filler(adds, (v) => { filling = v; count(); }) : null, items.length ? list : null,
      !got.news.length ? null : own.length > 1 ? h('label', { class: 'form-row' }, h('span', {}, 'Save under'), ui.select(own.map((w) => ({ value: w.id, label: w.name })), wsId, (v) => { wsId = v; })) : own.length ? null : h('label', { class: 'form-row' }, h('span', {}, 'Your team'), mine, h('small', {}, 'Keeps these apart from the sample data.')),
      title && got.old.length ? h('p', { class: 'muted small' }, `Already in the app: ${got.old.map((g) => g.match.title).join(', ')}. ${AGAIN}`) : null,
      got.news.length > 1 ? h('p', { class: 'muted small' }, 'Set codes and pass grades come in the way you last chose them. To go over them first, import one match on its own.') : null,
      title && got.news.length && !got.films.length ? h('p', { class: 'muted small' }, 'Add the film to each match later, or drop film and stats files on the Matches page together.') : null,
      unread(got), err),
    [{ label: 'Not now', run() {} }, { label: 'Add', kind: 'primary', run: async () => {
      if (got.news.length && !wsId && !mine.value.trim()) { err.textContent = 'Enter your team.'; return false; }
      go.disabled = true;
      const doing = items.filter((y) => y.on);
      let [n, films, odd, match] = [0, 0, 0, null];
      const filled = filling ? await addAll(adds, (i, of) => { go.textContent = `Adding files, ${i} of ${of}…`; }) : { n: 0, failed: [] };
      const failed = [...filled.failed];
      for (const [i, x] of doing.entries()) {
        go.textContent = doing.length > 1 ? `Adding ${i + 1} of ${doing.length}…` : 'Adding…';
        try {
          if (x.link) { await link(x.g.match, x.g.films); films++; match = x.g.match; continue; }
          const m = importer.parse(await Promise.all(x.g.stats.map(async (f) => ({ name: f.name, text: importer.decode(await f.file.arrayBuffer()) }))));
          const list = x.film === 'sets' ? x.g.films : x.film >= 0 ? [got.films[x.film]] : [];
          match = await VB.views.quickImport(m, { camera: x.camera, side: x.side, wsId, wsName: mine.value.trim(), got: list.map((f) => ({ file: f.file, handle: f.handle })) });
          wsId = match.wsId;
          odd += VB.views.toCheck(match).length;
          n++;
          await store.setKV('folderLast', { camera: x.camera, side: x.side });
        } catch (e) { console.warn(e); failed.push(`${x.link ? x.g.match.title : name(x.g)}: ${e.message}`); }
      }
      const done = [n ? `Added ${ui.count(n, 'match', 'matches')}` : '', films ? `film for ${ui.count(films, 'match', 'matches')}` : '', filled.n ? `the missing files of ${ui.count(filled.n, 'match', 'matches')}` : ''].filter(Boolean).join(' and ').replace(/^(film|the)/, 'Added $1');
      if (n) await VB.schools.tidy();
      if (match) VB.app.setScope({ wsId: match.wsId, teamId: null, matchIds: null });
      const handle = await kept();
      if (handle && state.on === 'ready') await read(handle); else if (!title) state.found = null;
      VB.app.go('#/film');
      if (failed.length) return void setTimeout(() => ui.modal('Some files could not be added', h('ul', { class: 'notes' }, failed.map((t) => h('li', {}, t))), [{ label: 'Close', kind: 'primary', run() {} }]));
      if (!done) return;
      ui.toast(`${done[0].toUpperCase()}${done.slice(1)}${odd ? `. ${ui.count(odd, 'touch', 'touches')} in the stats cannot be right` : ''}`, n === 1 ? (odd ? { label: 'Check them', run: () => VB.app.go(`#/statcheck/${match.id}`) } : { label: 'Open film', run: () => VB.app.go(`#/room/${match.id}`) }) : undefined);
    } }], { class: 'wide' });
    go = box.dlg.querySelector('.dialog-foot .primary');
    count();
  }
  const tally = (adds) => ['xml', 'dvw'].map((k) => [k, adds.filter((x) => x.brings.includes(k)).length]).filter(([, n]) => n).map(([k, n]) => `${n} .${k}`).join(' and ');
  /* What matches here were missing, as one thing to say yes to. */
  function filler(adds, onchange, title = `Missing files for ${ui.count(adds.length, 'match', 'matches')} already here`) {
    return h('section', { class: 'folder-item' },
      h('label', { class: 'check' }, onchange ? h('input', { type: 'checkbox', checked: true, onchange: (e) => onchange(e.target.checked) }) : null, h('strong', {}, title)),
      h('p', { class: 'muted small' }, `${tally(adds)}. Film you lined up, runs you traced and attacks you tagged yourself stay.`),
      h('details', {}, h('summary', {}, 'Which ones'), h('ul', { class: 'notes files-which' }, adds.map((x) => h('li', {}, `${x.match.title}${x.match.date ? `, ${x.match.date}` : ''}: ${x.stats.filter((f) => x.brings.includes(f.info.kind)).map((f) => f.name).join(' and ')}`)))));
  }
  async function link(match, films) {
    for (const [i, f] of films.entries()) {
      const v = match.videos[i];
      await VB.media.attach(v.id, { file: f.file, handle: f.handle });
      Object.assign(v, { name: f.name, size: f.size });
      delete v.pending;
    }
    match.lineup = [...new Set([...(match.lineup || []), ...match.videos.map((v) => v.id)])];
    await store.put('matches', match);
  }

  VB.folder = { items, banner, look, use, choose, review, several, seek, fit, addAll, link, filler, kept, state };
})();
