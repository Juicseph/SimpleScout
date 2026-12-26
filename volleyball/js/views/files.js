/*
 * The files of each match: which it has, which it is missing and what that costs, and adding or replacing one. What a file does to
 * a match is in core/statfiles.js, and reading it in is in views/import.js.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store, importer } = VB;
  const SF = VB.statfiles;

  const DOES = { dvw: 'Every touch, exact spots and the tempo of each set.', xml: 'The clip list, with times to a fraction of a second.' };
  const COST = { dvw: 'Without it there is no 3D and no set tempo, and spots are rounded to about 1.5 m.', xml: 'Without it there is no set speed and no serve speed, and a clip can start up to a second off.' };
  const LACKS = { dvw: 'No .dvw', xml: 'No .xml', both: 'No stats file', film: 'No video' };

  const film = (m) => m.videos.some((v) => !v.pending);
  const missing = (m) => SF.missing(m, store.ralliesOf(m.id));
  // A match the coach tagged by hand never had a stats file, so none is missing. It can still take one.
  const wants = (m) => !sample(m) && (!!m.source || (!store.attacksOf(m.id).length && !store.ralliesOf(m.id)));
  /* Every sort of thing a match can be missing, in the words of the filter on the matches page. */
  const lacks = (m) => { const l = wants(m) ? missing(m) : []; return [...(l.length === 2 ? ['both'] : l), ...(film(m) ? [] : ['film'])]; };
  const sample = (m) => m.wsId === VB.SAMPLE.workspace.id; // made up, so it never had any files
  const touchesByHand = (m) => { const p = store.ralliesOf(m.id); return !!p && !!p.byHand; };

  /* ---------- whose file is it ---------- */
  const day = (d) => (d ? new Date(d + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
  const nameOf = (m) => `${VB.views.trimName(m.teams.A.name)} vs ${VB.views.trimName(m.teams.B.name)}${m.date ? `, ${day(m.date)}` : ''}`;
  function isTeam(name, id) {
    const t = store.data.teams.get(id);
    if (!t) return false;
    const s = VB.conf.school(name);
    if ((t.fileNames || []).includes(name) || (s && VB.conf.schoolOf(t) === s)) return true;
    return !(s && VB.conf.schoolOf(t)) && VB.pairing.mentions(VB.pairing.words(name), t.name) === 2;
  }
  const sameTeams = (m, x) => isTeam(m.teams.A.name, x.teamA) && isTeam(m.teams.B.name, x.teamB);
  const otherWay = (m, x) => isTeam(m.teams.A.name, x.teamB) && isTeam(m.teams.B.name, x.teamA);
  const sameDay = (m, x) => !m.date || !x.date || Math.abs(Date.parse(m.date) - Date.parse(x.date)) <= 864e5;
  const samePlays = (m, x) => SF.alike(store.attacksOf(x.id), m.attacks) >= 0.5;
  // A match number, or a date with the two teams, says which match a file is. An undated .xml only says who played, and the same two
  // teams meet more than once in a season, so for those the plays decide.
  const sure = (key) => /^(no:|\d)/.test(key || '');
  const known = (key, x) => sure(key) && !!x.source && (x.source.key === key || (x.source.also || []).includes(key));

  // Matches that came from a file and could be this one, by teams and date. The plays have the last word.
  const near = (m) => [...store.data.matches.values()].filter((x) => x.source && sameDay(m, x) && sameTeams(m, x));
  const find = (m) => [...store.data.matches.values()].find((x) => known(m.key, x)) || near(m).find((x) => samePlays(m, x)) || null;
  // One the coach tagged on the same day with the same teams.
  const byHand = (m) => [...store.data.matches.values()].find((x) => !x.source && !sample(x) && m.date && x.date === m.date && (sameTeams(m, x) || otherWay(m, x))) || null;

  // Why this file cannot go into this match, or null.
  function wrong(match, m) {
    const ours = match.source ? known(m.key, match) || samePlays(m, match) : samePlays(m, match) || (sameDay(m, match) && (sameTeams(m, match) || otherWay(m, match)));
    if (!ours) {
      const here = match.source && sameDay(m, match) && sameTeams(m, match) ? 'The teams and the date are the same, but the plays are not.' : 'That is a different match.';
      return `${Object.values(m.files).map((f) => f.name).join(' and ')} is ${nameOf(m)}. ${here} Nothing was changed.`;
    }
    if (m.kind === 'xml' && match.source && match.source.kind === 'dvw' && !store.ralliesOf(match.id)) return 'This match came in before the app kept every touch. Replace its .dvw first, then add the .xml.';
    if (m.kind === 'xml' && touchesByHand(match)) return 'You tagged the touches of this match yourself, and the .xml would take their place with less. Add the .dvw instead.';
    if (!match.source && match.videos.length > 1 && match.videos.length !== m.sets) return `This match is ${match.videos.length} separate clips, and a file cannot tell which attack is on which. Bring it in as a match of its own with Add match.`;
    return null;
  }

  /* ---------- putting it in ---------- */
  // Everything about a match as it is now, and a way back to it.
  function before(match) {
    const [m, attacks, pack] = [JSON.stringify(match), JSON.stringify(store.attacksOf(match.id)), store.ralliesOf(match.id)];
    return async () => {
      const old = JSON.parse(attacks);
      const ids = new Set(old.map((a) => a.id));
      await store.del('attacks', ...store.attacksOf(match.id).filter((a) => !ids.has(a.id)).map((a) => a.id));
      await store.put('attacks', ...old);
      await store.saveRallies(match.id, pack);
      for (const k of Object.keys(match)) delete match[k];
      await store.put('matches', Object.assign(match, JSON.parse(m)));
    };
  }

  /* -> { text, undo }. m: what importer.parse made of the file, or of both. Check wrong() first. */
  async function take(match, m) {
    const undo = before(match);
    const names = Object.values(m.files).map((f) => f.name).join(' and ');
    const lined = film(match) && !(match.lineup || []).length;
    const again = lined ? ' The film was lined up by whole seconds, so the film room asks you to check it once more.' : '';
    if (m.kind === 'xml' && match.source && match.source.kind === 'dvw') {
      const was = store.ralliesOf(match.id);
      const got = SF.addTimes(was, store.attacksOf(match.id), m);
      if (!got) throw new Error(`${names} does not have the plays of this match.`);
      const s = match.source;
      s.files = { ...(s.files || {}), xml: { ...m.files.xml, at: Date.now() } };
      if (s.key !== m.key) s.also = [...new Set([...(s.also || []), m.key])];
      const first = !SF.sharp(was);
      if (first) SF.lookAgain(match);
      if (got.put.length) await store.put('attacks', ...got.put);
      await store.saveRallies(match.id, got.pack);
      await store.put('matches', match);
      return { undo, text: `${names} is in. ${got.n} of ${got.of} attacks now have their exact time${first ? ', and set speed and serve speed work for this match' : ''}.${first ? again : ''}` };
    }
    let mine = store.attacksOf(match.id);
    // The coach's team 2 is the file's team 1: turn what the coach tagged around, and the match with it.
    if (!match.source && !sameTeams(m, match) && otherWay(m, match)) {
      mine = mine.map(SF.swapped);
      await store.put('attacks', ...mine);
      [match.teamA, match.teamB] = [match.teamB, match.teamA];
    }
    const side = SF.sideOf(mine, match.bestOf) || (match.camera === 'side' ? 'left' : 'near');
    const sharp = SF.sharp(store.ralliesOf(match.id));
    await VB.views.importInto(m, match, side);
    return { undo, text: `${names} is in, with ${ui.count(m.attacks.length, 'attack')}.${!sharp && SF.sharp(store.ralliesOf(match.id)) ? again : ''}` };
  }

  // Of these kinds, the ones this match is missing and can take on its own.
  function brings(match, kinds) {
    if (!match.source) return [];
    const l = missing(match).filter((k) => kinds.includes(k));
    return l.includes('xml') && match.source.kind === 'dvw' && !store.ralliesOf(match.id) && !kinds.includes('dvw') ? [] : l;
  }

  // What replacing does, said before it is done. Null when nothing the coach has is at stake.
  function stakes(match, m) {
    if (m.kind === 'xml' && match.source && match.source.kind === 'dvw') return null;
    const all = store.attacksOf(match.id);
    if (!all.length && !touchesByHand(match)) return null;
    const own = all.filter((a) => !a.src).length;
    const hand = match.source ? null : `You tagged ${ui.count(own, 'attack')} here yourself. The ones the file has too take its details and keep the runs you traced. The rest stay as they are.`;
    return [
      hand || `${Object.values(m.files)[0].name} brings ${ui.count(m.attacks.length, 'attack')}, in place of the ${all.length - own} here.`,
      hand ? null : 'Kept: film you lined up, runs you traced, attacks you tagged yourself, and your answers in the stats file check.',
      hand ? null : 'Not kept: other changes you made to imported attacks, like the type of set.',
      touchesByHand(match) ? 'The serves, passes and other touches you tagged by hand make way for the file’s.' : null,
    ].filter(Boolean);
  }

  /* ---------- the dialog ---------- */
  // waiting: a file already chosen for this match, as when it was dropped on the page.
  // then: what to do when something changed, instead of drawing the page again.
  function open(match, waiting, then) {
    const list = h('div', { class: 'files' });
    const say = h('div', { class: 'files-say', role: 'status' });
    let changed = false;
    let asking = null;
    const paint = () => {
      const f = SF.of(match, store.ralliesOf(match.id));
      const line = (id, label, have, about, button) => h('section', { class: `file-line${have ? '' : id !== 'film' && !wants(match) ? ' none' : ' out'}` },
        h('b', { class: 'file-is' }, have ? 'In' : id !== 'film' && !wants(match) ? 'None' : 'Missing'), h('div', {}, h('h3', {}, label), about.filter(Boolean).map((t) => h('p', {}, t))), button);
      const added = (x) => (x.at ? `Added ${new Date(x.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}. ` : '');
      const stats = (k) => line(k, `.${k}`, !!f[k], f[k] ? [f[k].name || 'Came in before the app kept file names.', added(f[k]) + DOES[k]] : [wants(match) ? `${DOES[k]} ${COST[k]}` : `${DOES[k]} You tagged this match yourself, so it does not need one.`],
        h('button', { type: 'button', class: `btn${f[k] || !wants(match) ? '' : ' primary'}`, 'aria-label': `${f[k] ? 'Replace' : 'Add'} the .${k}`, onclick: () => pick(k) }, f[k] ? 'Replace' : 'Add'));
      const films = match.videos.filter((v) => !v.pending);
      ui.swap(list, ...SF.KINDS.map(stats),
        line('film', 'Video', films.length > 0, films.length ? [films.length > 3 ? ui.count(films.length, 'file') : films.map((v) => v.name).join(', ')] : ['Clips have nothing to play until you add it.'],
          films.length ? null : h('button', { type: 'button', class: 'btn primary', onclick: async () => { const got = await VB.media.pick(); if (!got.length) return; await VB.media.addTo(match, got); changed = true; tell(`${got.map((g) => g.file.name).join(', ')} is in.`); paint(); } }, 'Add video')));
    };
    const tell = (text, bad, undo) => ui.swap(say, text ? h('p', { class: bad ? 'form-err' : 'files-ok' }, text, undo ? [' ', h('button', { type: 'button', class: 'linkbtn', onclick: async () => { await undo(); tell('Undone. The match is as it was.'); paint(); } }, 'Undo')] : null) : null);
    async function pick(kind) {
      const [file] = await ui.pickFile('.' + kind, false);
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.' + kind)) return tell(`${file.name} is not a .${kind} file.`, true);
      tell(`Reading ${file.name}…`);
      let m;
      try { m = importer.parse([{ name: file.name, text: importer.decode(await file.arrayBuffer()) }]); } catch (e) { console.warn(e); return tell(`${file.name} could not be read. ${e.message}`, true); }
      offer(m);
    }
    function offer(m) {
      const [[k, x]] = Object.entries(m.files);
      const have = SF.of(match, store.ralliesOf(match.id))[k];
      if (have && have.sum === x.sum) return tell(`${x.name} is the .${k} this match already has. Nothing was changed.`);
      const no = wrong(match, m);
      if (no) return tell(no, true);
      const ask = stakes(match, m);
      if (!ask) return go(m);
      asking = h('div', { class: 'files-ask' }, ...ask.map((t) => h('p', {}, t)), h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn primary', onclick: () => go(m) }, have ? `Replace the .${k}` : `Add the .${k}`), h('button', { type: 'button', class: 'btn', onclick: () => tell('') }, 'Cancel')));
      ui.swap(say, asking);
      asking.querySelector('.primary').focus();
    }
    async function go(m) {
      if (asking) asking.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      try {
        const got = await take(match, m);
        changed = true;
        paint();
        tell(got.text, false, got.undo);
      } catch (e) { console.warn(e); tell(e.message, true); }
      asking = null;
    }
    paint();
    ui.modal('Files for this match', h('div', { class: 'form' }, h('p', { class: 'muted' }, `${match.title}${match.date ? `, ${day(match.date)}` : ''}`), list, say,
      h('p', { class: 'muted small' }, 'Many at once: drop the files on the Matches page. The app finds the match each one belongs to.')),
    [{ label: 'Done', run() {} }], { class: 'files-dlg', onclose: () => { if (changed) (then || VB.app.render)(); } });
    if (waiting) offer(waiting);
  }

  /* ---------- on the matches page ---------- */
  // What is missing, next to a match. The video has a button of its own there.
  function label(match, then) {
    const l = wants(match) ? missing(match) : [];
    if (!l.length) return null;
    const k = l.length === 2 ? 'both' : l[0];
    const el = h('button', { type: 'button', class: 'lacks', 'aria-label': `${LACKS[k]} for ${match.title}. Add it`, onclick: () => open(match, null, then) }, ui.icon('plus', 12), LACKS[k]);
    return ui.tip(el, k === 'both' ? 'No .dvw or .xml. Click to add one.' : `${COST[k]} Click to add it.`);
  }

  // The matches that are missing something, to work through one by one or to hand to whoever has the files.
  function sheet(matches) {
    const cell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const rows = [['Date', 'Team 1', 'Team 2', 'Match number', 'Missing']];
    for (const m of matches) {
      const [a, b] = [m.teamA, m.teamB].map((id) => (store.data.teams.get(id) || {}).name || '');
      const no = [m.source && m.source.key, ...((m.source && m.source.also) || [])].map((k) => /^no:(.+)$/.exec(k || '')).find(Boolean);
      rows.push([m.date || '', a, b, no ? no[1] : '', [...(wants(m) ? missing(m) : []).map((k) => '.' + k), ...(film(m) ? [] : ['video'])].join(' ')]);
    }
    return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  /* ---------- find all missing ---------- */
  const wanting = (wsId) => store.matchesOf(wsId).filter((m) => wants(m) && missing(m).length);

  // A letter to whoever has the files, for all of them at once.
  function letter(matches) {
    const names = (m) => [m.teamA, m.teamB].map((id) => (store.data.teams.get(id) || {}).name || '').join(' vs ');
    const no = (m) => { const k = [m.source && m.source.key, ...((m.source && m.source.also) || [])].map((x) => /^no:(.+)$/.exec(x || '')).find(Boolean); return k ? `, match ${k[1]}` : ''; };
    return ['Hello,', '', `Could you send us the stats files we are missing for ${ui.count(matches.length, 'match', 'matches')}? One export of all of them at once would be ideal. If you allow automated downloads with a team login, please let us know that in writing.`, '',
      ...matches.map((m) => `${m.date || 'No date'}, ${names(m)}${no(m)}: ${missing(m).map((k) => (k === 'xml' ? '.xml (clip list with video times)' : '.dvw (scout file)')).join(' and ')}`), '', 'Thank you.'].join('\n');
  }
  function write(matches) {
    const text = h('textarea', { class: 'files-letter', rows: 14, 'aria-label': 'The request', value: letter(matches) });
    ui.modal('Ask for all of them at once', h('div', { class: 'form' }, h('p', {}, 'Send this to your VolleyMetrics contact or their support. Change anything you like first.'), text),
      [{ label: 'Close', run() {} }, { label: 'Copy', kind: 'primary', run: async () => {
        try { await navigator.clipboard.writeText(text.value); } catch (e) { text.select(); document.execCommand('copy'); }
        ui.toast('Copied. Paste it into an email.');
        return false;
      } }], { class: 'wide' });
  }

  /* Every match with a file missing: look for the files, attach what fits, and see what is left. */
  async function hunt(wsId) {
    const folder = await VB.folder.kept();
    let from = null; // the folder last looked in, to look again when the coach comes back with more files
    let got = null;
    let name = '';
    let busy = false;
    let changed = false;
    let all = false;
    const body = h('div', { class: 'form hunt' });
    const say = h('p', { role: 'status', class: 'hunt-say' });
    const ours = () => (got ? got.adds.filter((x) => x.match.wsId === wsId) : []);
    const films = () => (got ? got.links.filter((x) => x.match.wsId === wsId) : []);
    async function look(how) {
      if (busy) return;
      busy = true; paint();
      say.textContent = 'Looking…';
      try {
        const found = await VB.folder.seek(how, (i, n) => { say.textContent = `Reading file ${i} of ${n}…`; });
        if (found) { got = found.got; name = found.name; from = found.handle; }
        const n = ours().length + films().length;
        say.textContent = !found ? '' : !got ? `${name} could not be read.` : n ? '' : `${name}: ${got.total ? 'nothing in there fits a match that is missing a file.' : 'no .dvw or .xml files in there.'}${got.bad.length ? ` Could not read ${got.bad.join(', ')}.` : ''}`;
      } catch (e) { console.warn(e); say.textContent = `That could not be read. ${e.message}`; }
      busy = false; paint();
    }
    async function attach() {
      busy = true; paint();
      const list = films();
      const { n, failed } = await VB.folder.addAll(ours(), (i, of) => { say.textContent = `Attaching ${i} of ${of}…`; });
      for (const x of list) await VB.folder.link(x.match, x.films);
      changed = true; got = null; busy = false;
      say.textContent = `Attached files for ${ui.count(n, 'match', 'matches')}${list.length ? `, and film for ${list.length}` : ''}.${failed.length ? ` Not attached: ${failed.join(' ')}` : ''}`;
      paint();
    }
    function paint() {
      const left = wanting(wsId);
      const n = (k) => left.filter((m) => missing(m).includes(k)).length;
      const [adds, links] = [ours(), films()];
      // While files are waiting to go in, only what was not found is listed under them.
      const rest = left.filter((m) => { const x = adds.find((y) => y.match === m); return !x || missing(m).some((k) => !x.brings.includes(k)); });
      const show = all ? rest : rest.slice(0, 8);
      const btn = (label, fn, cls = '') => h('button', { type: 'button', class: `btn ${cls}`, disabled: busy, onclick: fn }, label);
      ui.swap(body,
        left.length ? h('div', { class: 'hunt-sum' }, ...['xml', 'dvw'].filter(n).map((k) => h('div', {}, h('strong', {}, String(n(k))), h('span', {}, `${n(k) === 1 ? 'match is' : 'matches are'} missing the .${k}`)))) : h('p', {}, 'Every match has its .dvw and its .xml.'),
        !left.length ? null : h('section', {}, h('h3', {}, 'Look for them'),
          h('p', { class: 'muted' }, 'The app reads the plays in every .dvw and .xml it finds and works out which match each one belongs to, so what the files are called does not matter.'),
          h('div', { class: 'row' }, folder ? btn(`Look in ${folder.name}`, () => look('kept'), 'primary') : null, btn(folder ? 'Look in another folder' : 'Look in a folder', () => look('folder'), folder ? '' : 'primary'), btn('Choose files', () => look('files')))),
        !left.length || adds.length ? null : h('section', { class: 'hunt-help' }, h('h3', {}, 'Download them from VolleyMetrics, faster'),
          h('p', { class: 'muted' }, 'A small window stays on top of the site and says which match is next. You click download. Each file goes into its match by itself.'),
          h('div', { class: 'row' }, btn('Open the download helper', () => VB.helper.open(wsId, () => { changed = true; if (!body.isConnected) VB.app.render(); else if (!busy) paint(); })))),
        say,
        adds.length || links.length ? h('section', { class: 'hunt-found' }, adds.length ? VB.folder.filler(adds, null, `Found files for ${ui.count(adds.length, 'match', 'matches')}`) : null, links.length ? h('p', {}, `Film for ${ui.count(links.length, 'match', 'matches')} is there too.`) : null,
          h('div', { class: 'row' }, btn(`Attach ${adds.length ? `files to ${ui.count(adds.length, 'match', 'matches')}` : 'the film'}`, attach, 'primary'))) : null,
        !rest.length ? null : h('section', {}, h('h3', {}, adds.length ? `Not found for ${ui.count(rest.length, 'match', 'matches')}` : 'Still missing'),
          h('ul', { class: 'hunt-left' }, show.map((m) => h('li', {}, h('span', { class: 'when' }, day(m.date)), h('b', {}, m.title), label(m, () => { changed = true; paint(); })))),
          h('div', { class: 'row' }, rest.length > 8 ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { all = !all; paint(); } }, all ? 'Show fewer' : `Show all ${rest.length}`) : null,
            h('button', { type: 'button', class: 'linkbtn', onclick: () => ui.download(`Missing files, ${(store.data.workspaces.get(wsId) || {}).name || 'matches'}.csv`, '\ufeff' + sheet(rest), 'text/csv') }, 'Save as a list'),
            h('button', { type: 'button', class: 'linkbtn', onclick: () => write(rest) }, 'Write a request for all of them')),
          h('p', { class: 'muted small' }, 'Or ask VolleyMetrics to send all of them at once. Hudl, which runs it, does not let bots or AI tools collect files without its written permission, so the downloads themselves are yours to click.')));
    }
    paint();
    const back = () => { if (from && !busy && !ours().length && !films().length) look(from); };
    window.addEventListener('focus', back);
    ui.modal('Find all missing', body, [{ label: 'Done', run() {} }], { class: 'wide', onclose: () => { window.removeEventListener('focus', back); if (changed) VB.app.render(); } });
  }

  VB.files = { hunt, wanting, letter, missing, lacks, LACKS, sample, find, near, byHand, wrong, take, brings, open, label, sheet, sure, known, samePlays };
})();
