/* Find rallies: search every rally of the film by what happened in it, watch them back to back, or save them as one video. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const S = VB.stats;
  const F = VB.finder;
  const SHOW = 60;
  // The search is kept while the app is open. spare: terms a "more like this" search had to drop to find enough.
  const q = { terms: [], spare: [], like: '', text: '' };

  const pointsOf = (matches, teamId) => matches.filter((m) => store.ralliesOf(m.id)).flatMap((m) => VB.points.list(VB.touches.list(m, store.ralliesOf(m.id), store.attacksOf(m.id)), teamId));
  const context = (matches) => { const types = store.settings().setTypes; return F.context(matches.flatMap((m) => S.enrichAll(store.attacksOf(m.id), m, types)), types); };
  const seconds = (rs) => rs.reduce((n, r) => { const c = VB.clipOf(r); return n + c.end - c.start; }, 0);
  const long = (s) => (s < 90 ? `${Math.round(s)} seconds` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);
  const passOf = (r) => { const p = r.R.hits.find((x, i) => i < 3 && x.skill === 'R'); return p ? VB.touches.PASS[p.grade] : null; };

  /* A whole match with the time between rallies cut out. */
  VB.views.ralliesOnly = function ralliesOnly(m) {
    const team = VB.app.team();
    const id = team && [m.teamA, m.teamB].includes(team.id) ? team.id : m.teamA;
    VB.watch(pointsOf([m], id), `${m.title}: rallies only`);
  };

  VB.views.canFind = (r) => !!store.ralliesOf(r.m.id) && !!r.a.rally;
  /* Opens the page on rallies like this clip's, from the side of the team it belongs to. */
  VB.views.findLike = function findLike(r) {
    VB.app.visit({ wsId: r.m.wsId, teamId: r.teamId, matchIds: null });
    const ms = VB.app.scopeMatches();
    const points = pointsOf(ms, r.teamId);
    const ctx = context(ms);
    const terms = F.like(r, points.find((p) => p.id === `${r.m.id}:${r.a.rally[0]}`));
    const kept = F.widen(points, terms, ctx);
    Object.assign(q, { terms: kept, spare: terms.filter((t) => !kept.includes(t)), like: `${VB.court.describe(r)}, set ${r.set}, ${r.own}–${r.opp}`, text: '' });
    VB.app.go('#/rallies');
  };

  const t = (k, v, text) => ({ k, v, text });
  const PICKS = (nums) => [
    ['Won or lost', [t('won', true, 'Won'), t('won', false, 'Lost')]],
    ['Serve or receive', [t('side', 'serve', 'Serving'), t('side', 'receive', 'Receiving')]],
    ['Rotation', [1, 6, 5, 4, 3, 2].map((n) => t('rot', n, `Rotation ${n}`))],
    ['Pass', [t('pass', [3], '3 pass'), t('pass', [2], '2 pass'), t('pass', [1], '1 pass'), t('pass', [0], '0 pass'), t('pass', [2, 3], 'In system'), t('pass', [0, 1], 'Out of system')]],
    ['How it ended', VB.points.ENDS.map((e) => t('how', e.id, e.label))],
    ['Score', [...S.STAGES.map((x) => t('stage', x.id, `${x.label} in the set`)), t('close', 2, 'Within 2 points')]],
    ['Player', nums.map((n) => t('num', n, `#${n} plays the ball`))],
    ['Rally', [t('long', 10, 'Long rally'), t('short', 4, 'Short rally')]],
  ];

  VB.views.rallies = function rallies(root) {
    const team = VB.app.team();
    root.append(VB.app.scopeHead('Find rallies'));
    const ms = VB.app.scopeMatches();
    const points = pointsOf(ms, team ? team.id : null);
    if (!points.length) return root.append(VB.app.noTouches('rallies'));
    const ctx = context(ms);
    const who = { roster: team.roster, types: ctx.types };
    const without = ms.filter((m) => !store.ralliesOf(m.id)).length;
    const nums = S.mix(points.flatMap((p) => p.R.hits.filter((x) => x.team === p.team)), (x) => x.num || null).map((m) => m.id).sort((a, b) => a - b);

    const input = h('input', { type: 'search', class: 'find-box', value: q.text, 'aria-label': 'Search rallies', placeholder: `#${nums[0]}, rotation 1, 2 pass, lost`, autocomplete: 'off', spellcheck: 'false' });
    const chips = h('div');
    const note = h('p', { class: 'form-err', role: 'status' });
    const out = h('div');
    const has = (x) => q.terms.some((y) => y.k === x.k && JSON.stringify(y.v) === JSON.stringify(x.v));
    const put = (list) => { for (const x of list) if (!has(x)) q.terms.push(x); };
    input.addEventListener('input', () => { q.text = input.value; paint(); });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const got = F.parse(q.text, who);
      put(got.terms);
      q.text = got.lost.join(' ');
      input.value = q.text;
      paint();
    });
    root.append(h('div', { class: 'find' }, input, chips, note), out);
    const same = (x) => (y) => y.k === x.k && JSON.stringify(y.v) === JSON.stringify(x.v);
    const again = () => VB.stay.during(paint);
    const clear = () => { Object.assign(q, { terms: [], spare: [], like: '', text: '' }); input.value = ''; again(); };

    function paint() {
      const typed = F.parse(q.text, who);
      const terms = [...q.terms, ...typed.terms.filter((x) => !has(x))];
      const got = F.find(points, terms, ctx);
      const tags = [q.like && q.terms.length ? h('span', { class: 'muted small' }, `Like ${q.like}:`) : null,
        q.terms.map((x) => h('button', { type: 'button', class: 'chip on', 'aria-label': `Take out ${x.text}`, onclick: () => { q.terms = q.terms.filter((y) => y !== x); if (!q.terms.length) q.like = ''; again(); } }, x.text, ui.icon('x', 11))),
        typed.terms.filter((x) => !has(x)).map((x) => h('span', { class: 'chip on typed' }, x.text)),
        q.spare.filter((x) => !has(x)).map((x) => h('button', { type: 'button', class: 'chip', 'aria-label': `Add ${x.text}`, onclick: () => { put([x]); again(); } }, `+ ${x.text}`)),
        terms.length ? h('button', { type: 'button', class: 'linkbtn', onclick: clear }, 'Clear') : null].flat().filter(Boolean);
      ui.swap(chips, VB.views.filters({
        id: 'rallies', tags, n: terms.length, clear, count: `${terms.length ? `${got.length} of ` : ''}${ui.count(points.length, 'rally', 'rallies')}`,
        // Two rotations find either, two players find both, as when they are typed.
        groups: () => PICKS(nums).map(([label, list]) => ({ label, options: list.map((x) => ({
          label: x.k === 'num' ? VB.app.who(x.v) : x.text, n: F.find(points, [...terms.filter((y) => !F.widens(x, y)), x], ctx).length, on: q.terms.some(same(x)),
          toggle: () => { if (q.terms.some(same(x))) q.terms = q.terms.filter((y) => !same(x)(y)); else put([x]); if (!q.terms.length) q.like = ''; again(); },
        })) })),
      }));
      note.textContent = typed.lost.length ? `Not understood, so not used: ${typed.lost.join(', ')}. Try words like “#${nums[0]} kill”, “rotation 4”, “out of system”, “their ace” or “long rally”.` : '';

      const won = got.filter((r) => r.won).length;
      const usual = points.filter((r) => r.won).length / points.length;
      const title = terms.length ? terms.map((x) => x.text).join(', ') : 'Every rally';
      const play = (r) => VB.watch(got, `${team.name}: ${terms.length ? title.toLowerCase() : 'every rally'}`, r);
      const many = ms.length > 1;
      if (!got.length) return ui.swap(out, h('p', { class: 'blank-line' }, 'No rally in this film has all of that. Take something out.'));
      const b = (label, icon, run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: run }, icon ? ui.icon(icon, 14) : null, label);
      const rows = got.map((r) => { const p = passOf(r); return h('tr', {}, h('th', { scope: 'row' }, `${r.own}–${r.opp}`, h('small', {}, `Set ${r.set}${many ? `, ${r.m.title}` : ''}`)), h('td', {}, String(r.rot || '–')),
        h('td', {}, `${r.serving ? 'Served' : 'Received'}${r.server ? `${r.serving ? ' by' : ''} #${r.server}` : ''}`), h('td', {}, p == null || r.R.hits[0].grade === '=' ? '–' : String(p)), h('td', {}, r.quick ? '–' : String(r.R.hits.length)), h('td', { class: 'find-how' }, h('b', { class: r.won ? 'good2' : 'bad2' }, r.won ? 'Won' : 'Lost'), r.quick ? '' : ` ${r.say}`)); });
      rows.forEach((tr, n) => ui.clickable(tr, `Set ${got[n].set}, ${got[n].own}–${got[n].opp}, ${got[n].how}. Watch from here.`, () => play(got[n])));
      const more = rows.length > SHOW ? b(`Show all ${rows.length}`, null, () => { body.replaceChildren(...rows); more.remove(); }) : null;
      const body = h('tbody', {}, rows.slice(0, SHOW));
      ui.swap(out, h('div', { class: 'sec-head find-head' }, h('h2', {}, terms.length ? `${ui.count(got.length, 'rally', 'rallies')} of ${points.length}` : `All ${points.length} rallies`),
        b(terms.length ? 'Play them' : 'Play rallies only', 'play', () => play(), 'btn primary'), b('Save as video', null, () => VB.saveRallies(got, terms.length ? title : 'Rallies only')),
        b('Add to reel', null, async () => { const id = await VB.reels.add(got.slice().sort(S.order), null, got[0].m.wsId); ui.toast(`${ui.count(got.length, 'rally', 'rallies')} in a new reel`, { label: 'Open reel', run: () => VB.app.go('#/reels/' + id) }); })),
      h('p', { class: 'muted' }, `Won ${won} (${S.pct(won / got.length)}${terms.length ? `, ${S.pct(usual)} of all rallies` : ''}). ${long(seconds(got))} of film with the time between rallies cut out.${VB.views.leftOut(without, 'rallies')}`),
      h('div', { class: 'tablewrap' }, h('table', { class: 'plain found' }, h('thead', {}, h('tr', {}, ['Score', 'Rotation', 'Serve', 'Pass', 'Touches', 'How it ended'].map((x) => h('th', { scope: 'col' }, x)))), body)), more);
    }
    paint();
    if (!q.like && matchMedia('(hover: hover)').matches) input.focus({ preventScroll: true });
  };

  /*
   * Saves rallies as video. MP4 and MOV films are cut as they are, picture and sound untouched, which takes seconds. Other films have
   * to be played through and written again, the way reels are. A match filmed in several files gives a video for each.
   */
  VB.saveRallies = async function saveRallies(rows, title) {
    const jobs = [...S.groupBy(rows.slice().sort(S.order), (r) => r.a.videoId || '')].map(([, rs]) => ({ rows: rs, match: rs[0].m, video: VB.clipOf(rs[0]).video, secs: seconds(rs) }));
    const body = h('div', { class: 'reel-save cut' });
    const urls = [];
    let open = true;
    const dlg = ui.modal(title.length > 60 ? 'Save rallies' : `Save: ${title}`, body, [], { class: 'wide', onclose: () => { open = false; urls.forEach((u) => URL.revokeObjectURL(u)); } });
    const b = (label, run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: run }, label);
    const size = (n) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
    async function next() {
      if (!open) return;
      for (const j of jobs) {
        if (j.done || j.slow) continue;
        const file = j.video.id === 'missing' ? null : await VB.media.file(j.video);
        if (!open) return;
        if (!file) return ask(j);
        body.replaceChildren(h('p', { role: 'status' }, `Reading ${file.name}`));
        try {
          const film = await VB.mp4cut.open(file);
          j.done = await VB.mp4cut.cut(film, j.rows.map((r) => { const c = VB.clipOf(r); return [c.start, c.end]; }));
        } catch (e) {
          if (!e.cannot) console.warn(e);
          j.slow = e.cannot ? e.message : 'The film could not be read.';
        }
      }
      if (open) finish();
    }
    function ask({ match, video }) {
      if (video.id === 'missing') return body.replaceChildren(h('p', {}, 'These rallies have no film.'));
      body.replaceChildren(h('p', {}, video.pending ? `Show the app where the film of ${match.title} is.` : `To cut the film, the app needs to be shown ${video.name} (${match.title}).`, ' It stays on this computer.'),
        h('div', { class: 'row' }, b('Choose video', async () => { if (await VB.media.reopen(match, video)) next(); }, 'btn primary'), b('Cancel', () => dlg.close())));
    }
    function finish() {
      const clean = (s) => s.replace(/[^\w .#,-]+/g, '').trim();
      ui.swap(body, jobs.map((j, n) => {
        const part = jobs.length > 1 ? ` ${j.match.title}${jobs.filter((x) => x.match === j.match).length > 1 ? `, ${j.video.name}` : ''}` : '';
        const name = `${clean(`${title}, ${j.match.title}`).slice(0, 90)}${jobs.length > 1 ? ` ${n + 1}` : ''}.mp4`;
        if (j.done) {
          const url = URL.createObjectURL(j.done.blob);
          urls.push(url);
          return h('section', { class: 'cut-job' }, part ? h('h3', {}, part.trim()) : null, h('video', { src: url, controls: true, playsinline: true, preload: 'metadata' }),
            h('p', { class: 'muted' }, `${ui.count(j.rows.length, 'rally', 'rallies')}, ${long(j.done.seconds)}, ${size(j.done.blob.size)}. Cut straight from the film, so it looks ${j.done.sound ? 'and sounds ' : ''}the same.${j.done.mute ? ' Its sound is a kind that cannot be cut, so this has none.' : ''} A rally can start a few seconds early, because a film can only be cut at certain frames.`),
            h('div', { class: 'row' }, h('a', { class: 'btn primary', href: url, download: name }, 'Save to this computer')));
        }
        return h('section', { class: 'cut-job' }, part ? h('h3', {}, part.trim()) : null, h('p', {}, j.slow, ` It can be played through and written again instead. That takes about ${long(j.secs)} and has no sound.`),
          h('div', { class: 'row' }, b('Make it that way', () => { dlg.close(); slow(j, name); }, 'btn primary')));
      }), h('div', { class: 'row' }, b('Close', () => dlg.close())));
    }
    function slow(j, name) {
      const src = VB.reels.sources();
      const reel = { id: store.uid(), name: name.replace(/\.mp4$/, ''), title: false, items: j.rows.map((r) => ({ ...VB.reels.itemOf(r), as: 'film', text: '', sub: '' })) };
      return VB.views.saveReel(reel, { src, closed: () => src.close() });
    }
    next();
  };
})();
