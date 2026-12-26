/*
 * The download helper: a small window that stays on top while the coach saves files from VolleyMetrics. It says which match is next,
 * sees each file land in the browser's download folder, reads the plays in it, and puts it in its match. The coach does every
 * download with their own click: nothing here opens, reads or collects anything on that site.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store, importer } = VB;
  const LOOK = 1500; // how often the folder is looked at, in ms
  let now = null; // the one that is open

  const floats = () => 'documentPictureInPicture' in window;
  const day = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'No date');
  const teamName = (id) => (store.data.teams.get(id) || {}).name || '';
  const keysOf = (m) => [m.source && m.source.key, ...((m.source && m.source.also) || [])].map((x) => /^no:(.+)$/.exec(x || '')).filter(Boolean).map((x) => x[1]);
  const skipped = () => new Set(store.kv.helperGone || []); // matches whose file the site does not have

  /* ---------- the address of a match's page ---------- */
  // The coach pastes one address. If a match's own number is in it, the other matches' pages are the same with theirs.
  function pattern(address, matches) {
    let url;
    try { url = new URL(address.trim()); } catch (e) { return null; }
    if (url.protocol !== 'https:') return null;
    const s = url.href;
    const nos = [...new Set(matches.flatMap(keysOf))].filter((n) => n.length >= 3).sort((a, b) => b.length - a.length);
    for (const n of nos) {
      const all = new RegExp(`(?<![0-9A-Za-z])${n.replace(/[^\w]/g, '\\$&')}(?![0-9A-Za-z])`, 'g');
      const path = s.slice(url.origin.length);
      if (path.search(all) > 0) return url.origin + path.replace(all, '{match}');
    }
    return null;
  }
  const pageOf = (m) => { const p = store.kv.helperPage; const n = keysOf(m)[0]; return p && n ? p.replaceAll('{match}', encodeURIComponent(n)) : null; };

  /* ---------- setting it up ---------- */
  /* wsId: whose matches. changed: called after files went in. */
  async function open(wsId, changed = () => {}) {
    let folder = await store.getHandle('downloads').catch(() => null);
    let may = folder ? await folder.queryPermission({ mode: 'read' }).catch(() => 'denied') : null;
    let who = '';
    const all = VB.files.wanting(wsId);
    const body = h('div', { class: 'form helper-set' });
    const say = h('p', { role: 'status', class: 'form-err', hidden: true });
    const tell = (t) => { say.textContent = t || ''; say.hidden = !t; };
    async function choose() {
      try {
        const got = await window.showDirectoryPicker({ id: 'downloads', mode: 'read' });
        folder = got; may = 'granted'; tell('');
        await store.putHandle('downloads', got).catch((e) => console.warn(e));
      } catch (e) { if (e.name !== 'AbortError') { console.warn(e); tell(`That folder could not be opened. ${e.message}`); } }
      paint();
    }
    function paint() {
      const can = !!window.showDirectoryPicker;
      const groups = groupsOf(all);
      const link = h('input', { type: 'url', placeholder: 'https://', 'aria-label': 'The address of one match’s page', value: '' });
      const page = store.kv.helperPage;
      ui.swap(body,
        h('p', {}, 'You click download on VolleyMetrics. This does the rest: a small window stays on top, tells you which match is next, and puts each file in its match the moment it is saved. No renaming, no picking files.'),
        h('section', {}, h('h3', {}, '1. Where your browser saves files'), can ? [
          folder ? h('p', {}, h('b', {}, folder.name), may === 'granted' ? '. New files that land there go straight in.' : '. The browser asks once more before the app may read it.') : h('p', { class: 'muted' }, 'Chrome will not share the Downloads folder itself. Make a folder inside it, set it under Settings, Downloads, Location, and choose it here.'),
          h('div', { class: 'row' }, folder && may !== 'granted' ? h('button', { type: 'button', class: 'btn primary', onclick: async () => { may = await folder.requestPermission({ mode: 'read' }).catch(() => 'denied'); paint(); } }, `Allow ${folder.name}`) : null,
            h('button', { type: 'button', class: `btn ${folder ? '' : 'primary'}`, onclick: choose }, folder ? 'Choose another folder' : 'Choose the folder')),
          folder ? null : h('p', { class: 'muted small' }, 'Or skip this, and drag each file from the browser’s download list onto the small window.')]
          : h('p', { class: 'muted' }, 'This browser cannot watch a folder. Drag each file onto the small window instead, or use Chrome or Edge.')),
        h('section', {}, h('h3', {}, '2. Which matches first'), ui.select(groups.map((g) => ({ value: g.id, label: `${g.label} (${g.list.length})` })), who, (v) => { who = v; }, { 'aria-label': 'Which matches first' })),
        h('section', {}, h('h3', {}, '3. Jump to each match (optional)'), page ? h('p', {}, 'Set up: the small window has a button that opens the next match’s page. ', h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await store.setKV('helperPage', null); paint(); } }, 'Remove'))
          : [h('p', { class: 'muted' }, 'Open any one of these matches on VolleyMetrics and paste its address. If the match’s number is in it, the app can open the others’ pages for you, one each time you click.'),
            h('div', { class: 'row' }, link, h('button', { type: 'button', class: 'btn', onclick: async () => {
              const got = pattern(link.value, [...store.data.matches.values()]);
              if (!got) return tell(link.value.trim() ? 'None of your match numbers are in that address, so it cannot lead to the others. The rest works without it.' : 'Paste an address first.');
              await store.setKV('helperPage', got); tell(''); paint();
            } }, 'Use it'))]),
        say);
    }
    paint();
    const box = ui.modal('Download helper', body, [{ label: 'Cancel', run() {} }, { label: 'Open the small window', kind: 'primary', run: async () => {
      try { await start({ wsId, who, folder: may === 'granted' ? folder : null, changed }); } catch (e) { console.warn(e); tell(`The window could not open. ${e.message}`); return false; }
    } }], { class: 'wide' });
    return box;
  }

  // Every match that misses a file, by whose it is: all, the team on view, then each conference.
  function groupsOf(matches) {
    const out = [{ id: '', label: 'All of them', list: matches }];
    const team = VB.app.team();
    const mine = team ? matches.filter((m) => m.teamA === team.id || m.teamB === team.id) : [];
    if (mine.length && mine.length < matches.length) out.push({ id: 'team', label: team.name, list: mine });
    const by = new Map();
    for (const m of matches) for (const c of new Set([m.teamA, m.teamB].map(VB.library.confOf).filter(Boolean))) by.set(c, [...(by.get(c) || []), m]);
    if (by.size > 1) out.push(...[...by].map(([id, list]) => ({ id: 'conf:' + id, label: VB.conf.label(id), list })).sort((a, b) => a.label.localeCompare(b.label)));
    return out;
  }

  /* ---------- the small window ---------- */
  async function start({ wsId, who, folder, changed }) {
    if (now) now.close();
    const size = { width: 380, height: 430 };
    const win = floats() ? await window.documentPictureInPicture.requestWindow(size) : window.open('', 'side-out-helper', `popup,width=${size.width},height=${size.height}`);
    if (!win) throw new Error('Allow pop-ups for this page and try again.');
    const doc = win.document;
    doc.title = 'Download helper';
    doc.head.append(h('link', { rel: 'stylesheet', href: new URL('css/app.css', document.baseURI).href }));
    doc.body.className = 'helper';
    const box = h('div', { class: 'helper-box' });
    ui.swap(doc.body, box);

    const total = VB.files.wanting(wsId).length;
    const later = new Set(); // skipped for now
    const fresh = []; // files of matches that are not here yet
    const known = new Map(); // what was in the folder before
    const queue = [];
    let done = 0;
    let line = null; // { text, bad }
    let busy = false;
    let closed = false;
    let looking = false;

    // The matches still to do, the chosen ones first, then the latest.
    function todo() {
      const gone = skipped();
      const all = VB.files.wanting(wsId).filter((m) => !gone.has(m.id));
      const first = new Set(((groupsOf(all).find((g) => g.id === who) || {}).list || all).map((m) => m.id));
      const rank = (m) => (later.has(m.id) ? 2 : first.has(m.id) ? 0 : 1);
      return all.sort((a, b) => rank(a) - rank(b) || ((a.date || '') < (b.date || '') ? 1 : (a.date || '') > (b.date || '') ? -1 : 0));
    }
    const copy = async (text, b) => {
      try { await win.navigator.clipboard.writeText(text); } catch (e) { const t = h('textarea', { value: text }); doc.body.append(t); t.select(); doc.execCommand('copy'); t.remove(); }
      const was = b.textContent; b.textContent = 'Copied'; win.setTimeout(() => { b.textContent = was; }, 1200);
    };
    function paint() {
      if (closed) return;
      const list = todo();
      const m = list[0];
      const left = VB.files.wanting(wsId).length;
      const no = m && keysOf(m)[0];
      const page = m && pageOf(m);
      const needs = m ? VB.files.missing(m) : [];
      ui.swap(box,
        h('div', { class: 'helper-top' }, h('b', {}, `${total - left} of ${total} done`), h('i', { 'aria-hidden': 'true' }, h('u', { style: { width: `${total ? ((total - left) / total) * 100 : 100}%` } }))),
        m ? h('div', { class: 'helper-next' }, h('small', {}, `Next: save the ${needs.map((k) => '.' + k).join(' and the ')}`), h('h1', {}, teamName(m.teamA), h('span', {}, ' vs '), teamName(m.teamB)), h('p', {}, day(m.date), no ? `, match ${no}` : ''),
          h('div', { class: 'row' }, page ? h('button', { type: 'button', class: 'btn primary', onclick: () => win.open(page, 'side-out-match') }, 'Open its page') : null,
            h('button', { type: 'button', class: 'btn', onclick: (e) => copy(no || teamName(m.teamA), e.target) }, no ? 'Copy number' : 'Copy team'),
            h('button', { type: 'button', class: 'btn', onclick: () => { later.delete(m.id); later.add(m.id); line = null; paint(); } }, 'Skip'),
            h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await store.setKV('helperGone', [...skipped(), m.id]); line = { text: `${teamName(m.teamA)} vs ${teamName(m.teamB)} is off the list.`, undo: m.id }; paint(); } }, 'They don’t have it')))
          : h('div', { class: 'helper-next' }, h('h1', {}, left ? 'That is all they have' : 'Every match has its files'), left ? h('p', {}, `${ui.count(left, 'match', 'matches')} you marked as not there. `, h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await store.setKV('helperGone', []); paint(); } }, 'Put them back')) : null),
        h('p', { class: `helper-line${line && line.bad ? ' bad' : ''}`, role: 'status' }, busy ? 'Reading…' : line ? [line.text, line.undo ? [' ', h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await store.setKV('helperGone', [...skipped()].filter((x) => x !== line.undo)); line = null; paint(); } }, 'Undo')] : null] : ''),
        h('p', { class: 'helper-how' }, folder ? [h('span', { class: 'helper-dot', 'aria-hidden': 'true' }), `Watching ${folder.name}. Any order is fine: the app reads which match a file is from.`] : 'Drag each file here from the browser’s download list. Any order is fine.'));
    }

    /* Files the coach saved or dropped: each goes to the match its plays are from. */
    async function take(files) {
      queue.push(...files.filter((f) => importer.isStats(f.name)));
      if (busy) return;
      busy = true; paint();
      while (queue.length && !closed) {
        const some = queue.splice(0);
        try {
          const got = await VB.folder.fit(some);
          const { n, failed } = got.adds.length ? await VB.folder.addAll(got.adds) : { n: 0, failed: [] };
          done += n;
          for (const x of got.adds) later.delete(x.match.id);
          for (const g of got.news) if (!VB.files.sure(g.info.key) || !fresh.some((x) => x.key === g.info.key)) fresh.push({ key: g.info.key, files: g.stats.map((s) => s.file) });
          const names = got.adds.map((x) => x.match.title);
          const has = [...got.old, ...got.links].filter((g) => g.match && !got.adds.some((x) => x.match === g.match));
          line = failed.length ? { bad: true, text: failed.join(' ') }
            : n ? { text: n === 1 ? `In: ${names[0]}` : `In: files for ${n} matches` }
              : got.news.length ? { text: `${VB.views.trimName(got.news[0].info.a)} vs ${VB.views.trimName(got.news[0].info.b)} is not in the app yet. It waits until you close this window.` }
                : has.length ? { text: `${has[0].match.title} already had that file.` }
                  : { bad: true, text: `Could not read ${got.bad.join(', ') || some[0].name}.` };
          if (n) changed();
        } catch (e) { console.warn(e); line = { bad: true, text: `That file could not be read. ${e.message}` }; }
      }
      busy = false; paint();
    }

    /* The folder: what is new in it since the last look. A file still being saved has another name until it is whole. */
    async function look(first) {
      if (looking || closed) return;
      looking = true;
      const got = [];
      try {
        for await (const e of folder.values()) {
          if (e.kind !== 'file' || !importer.isStats(e.name)) continue;
          if (known.has(e.name) && !first) {
            const f = await e.getFile();
            const id = `${f.size}|${f.lastModified}`;
            if (known.get(e.name) !== id) { known.set(e.name, id); got.push(f); }
          } else {
            const f = await e.getFile();
            known.set(e.name, `${f.size}|${f.lastModified}`);
            got.push(f);
          }
        }
      } catch (e) { console.warn(e); line = { bad: true, text: `${folder.name} could not be read. Drag files here instead.` }; folder = null; paint(); }
      looking = false;
      if (got.length) await take(got);
    }

    // A dropped file belongs to the small window and cannot be read once that is closed, so the app keeps one of its own.
    const drop = async (files) => take(await Promise.all(files.filter((f) => importer.isStats(f.name)).map(async (f) => new File([await f.arrayBuffer()], f.name, { lastModified: f.lastModified }))));

    const stop = () => {
      if (closed) return;
      closed = true; now = null;
      if (done) { ui.toast(`Files for ${ui.count(done, 'match', 'matches')} went in.`); changed(); }
      if (fresh.length) VB.views.importStats(fresh.flatMap((x) => x.files));
    };
    win.addEventListener('pagehide', stop);
    doc.addEventListener('dragover', (e) => { e.preventDefault(); doc.body.classList.add('over'); });
    doc.addEventListener('dragleave', () => doc.body.classList.remove('over'));
    doc.addEventListener('drop', (e) => { e.preventDefault(); doc.body.classList.remove('over'); drop([...e.dataTransfer.files]); });
    now = { win, close: () => { win.close(); stop(); }, take };
    paint();
    // Its own clock: the browser slows down the clock of a page that is behind others, but not of this window.
    if (folder) {
      look(true);
      const tick = win.setInterval(() => (folder ? look(false) : win.clearInterval(tick)), LOOK);
    }
    return now;
  }

  VB.helper = { open, start, pattern, now: () => now };
})();
