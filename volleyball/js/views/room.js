/* Film room: video, tagging panel and the attack list for one match. */
(function () {
  const VB = window.VB;
  const { h, s, ui, geo, rally, store, court, lens } = VB;
  const FIELDS = ['pass', 'num', 'pos', 'type', 'trace', 'shot', 'result'];
  const HINTS = {
    pass: 'Pass quality: 0 to 3. S changes who set, T the phase.',
    setno: 'Jersey number of whoever set it, then Enter.',
    num: 'Type the jersey number, then Enter.',
    pos: 'Position for this attacker.',
    type: 'What was the set?',
    shot: 'What was the shot?',
    result: 'How did it end? This saves the attack.',
  };

  const LOCKED = 'This attack is part of a rally you charted. Change it under Every touch.';
  const OPEN = ['type', 'shot', 'path', 'land', 'contact']; // what can be changed on it here

  VB.views.room = function room(root, [matchId, attackId]) {
    const match = store.data.matches.get(matchId);
    if (!match) return VB.app.go('#/film');
    const teams = { A: store.data.teams.get(match.teamA), B: store.data.teams.get(match.teamB) };
    match.ctx = match.ctx || rally.freshCtx(match.camera);

    let attacks = store.attacksOf(matchId);
    let videoIx = 0;
    let sel = null; // saved attack being reviewed or edited
    let draft = null; // attack being tagged
    let draftCtx = null;
    let step = null; // field the keyboard is answering
    let buf = ''; // jersey digits typed so far
    let resume = false;
    let undo = null;
    let tab = 'tag';
    const filter = { team: '', num: '', set: '', result: '' };

    const cfg = () => store.settings();
    const cur = () => draft || sel;
    const vid = () => match.videos[videoIx];
    let phaseMap = new Map();
    const readPhases = () => { phaseMap = VB.stats.phases(draft ? [...attacks, draft].sort(VB.stats.order) : attacks); };
    const phaseOf = (a) => phaseMap.get(a.id) || null;
    const row = (a) => VB.stats.enrich(a, match, cfg().setTypes, phaseOf(a));
    // How each team sets: 5-1 or 6-2, and who. Starts from the setters on the roster.
    const offense = (t) => (match.offense && match.offense[t]) || { sys: '51', s: teams[t].roster.filter((p) => p.pos === 'S').map((p) => p.num) };
    const setOffense = (t, off) => { match.offense = { ...(match.offense || {}), [t]: off }; saveMatch(); };
    const saveMatch = () => store.put('matches', match);
    const nowT = () => player.video.currentTime;
    // Every touch, or attacks only. A match with rallies from a stats file has every touch already.
    const canChart = () => { const p = store.ralliesOf(matchId); return !p || !!p.byHand; };
    const charting = () => ['touches', 'quick'].includes(match.tagging) && canChart();
    const quick = () => match.tagging === 'quick';

    /* ---------- player ---------- */
    const player = VB.Player({
      scope: 'file',
      onprev: () => step1(-1),
      onnext: () => step1(1),
      onloaded: () => { paintTicks(); paintLine(); if (lining() && !sel && !draft && !charting()) checkFirst(); },
      modes: [{ value: 'loop', label: 'Loop clip' }, { value: 'on', label: 'Keep playing' }, { value: 'next', label: 'Next clip' }],
      instead: () => (VB.replay.has(match) ? VB.replay.button(in3d) : null),
      three: () => (VB.replay.has(match) ? [{ label: 'Watch in 3D', run: in3d }, player.ready ? { label: two.on ? 'Film only' : 'Film and 3D side by side', run: () => { player.angle.show('first'); two.toggle(); } } : null] : []),
      angles: true, onangle: () => two.set(false),
      floor: {
        // Where the selected hitter's attacks landed, in the matches shown in the list.
        spots: () => { const who = sel ? [sel.team, sel.num] : filter.num ? [filter.num[0], filter.num.slice(1)] : null; return who ? attacks.filter((a) => a.team === who[0] && a.num === who[1]).map(row) : []; },
        from: () => (sel || attacks.find((a) => a.team === filter.num[0])).from,
        now: () => sel && sel.id,
        swing: () => (sel && sel.from ? row(sel) : null),
        onset: () => paintPanel(),
      },
    });
    const step1 = (d) => (charting() ? charter.stepRally(d) : stepAttack(d));
    // The selected attack's rally, or the whole match from the top.
    const in3d = () => { player.video.pause(); VB.replay.open(match, sel && sel.rally ? { start: sel.rally[0], at: sel.rally[1] } : {}); };
    const two = VB.beside(player);
    const charter = VB.views.charter({
      match, teams, player, offense, saveMatch, vid, nowT, quick, videoIx: () => videoIx,
      onRoster: (t, n, pos, quiet) => onRoster(t, n, pos, quiet),
      setCtx: (patch) => setCtx(patch), nextSet: () => nextSet(), scoreRow: () => scoreRow(),
      reload: () => { attacks = store.attacksOf(matchId); if (sel) sel = attacks.find((a) => a.id === sel.id) || null; },
      paint: () => paintAll(), showTag: () => { tab = 'tag'; },
      jump: (videoId, t) => showAt(videoId, () => { player.clearClip(); player.video.pause(); player.seek(t); }),
      cue: (clip) => showAt(clip.video.id, () => player.cue(clip, true)),
    });
    async function showAt(videoId, then) {
      const ix = match.videos.findIndex((v) => v.id === videoId);
      if (ix < 0) return;
      if (ix !== videoIx) { videoIx = ix; paintHead(); }
      if (await player.load(match, vid())) then();
      paintTicks();
    }
    const paintTicks = () => vid() && player.paintTicks(charting() ? charter.ticks() : attacks.filter((a) => a.videoId === vid().id).map((a) => ({ t: a.t, cls: a.team === 'A' ? 'a' : 'b' })));

    async function openVideo(ix) {
      videoIx = ix;
      player.clearClip();
      paintHead();
      if (vid()) await player.load(match, vid());
      else player.showCover('No video yet', 'Add a full match or a batch of clips. Files stay on this computer.', null);
      paintTicks();
    }

    async function addVideos(got) {
      if (!got.length) return;
      const first = match.videos.length;
      await VB.media.addTo(match, got);
      openVideo(Math.min(first, match.videos.length - 1));
    }

    /* ---------- lining up a stats file with the film ---------- */
    // Tags that came from a file carry someone else's clock until the coach has checked them.
    const lineBar = h('div', { class: 'linebar', role: 'status' });
    let lineOpen = false; // opened by hand from the menu
    const lining = () => !!vid() && !vid().pending && player.ready && (lineOpen || (match.lineup || []).includes(vid().id));
    const here = () => attacks.filter((a) => a.videoId === vid().id);
    function checkFirst() { const [a] = here(); if (a) open(a); }
    function paintLine() {
      const on = lining() && here().length > 0 && !draft;
      lineBar.hidden = !on;
      root.classList.toggle('lining', on);
      if (!on) return;
      const a = sel && sel.videoId === vid().id ? sel : null;
      const btn = (label, fn, cls = 'dark') => h('button', { type: 'button', class: 'btn small ' + cls, disabled: !a, onclick: (e) => { e.currentTarget.blur(); fn(); } }, label);
      ui.swap(lineBar, h('div', {}, h('strong', {}, 'Line up the film'),
        h('span', {}, a ? `The picture should show ${teams[a.team].name} #${a.num} at contact, set ${a.set}, ${a.scoreA}–${a.scoreB}. If not, move the video to that contact and press Move.` : 'Click an attack in the list to check it.')),
      btn('Move all tags here', () => shift(a, false)), btn('Move this and later', () => shift(a, true)), btn('It lines up', () => {
        match.lineup = (match.lineup || []).filter((id) => id !== vid().id);
        lineOpen = false;
        saveMatch(); paintLine();
        ui.toast('Film lined up. You can redo this from the menu at the top right.');
      }, 'primary'));
    }
    function shift(a, later) {
      const d = Math.round((nowT() - a.t) * 100) / 100;
      if (!d) return ui.toast('Already there.');
      const list = here().slice(later ? here().indexOf(a) : 0);
      const whole = charter.from(vid().id, later ? a.t : -Infinity); // charted rallies move in one piece
      const move = async (by) => {
        for (const x of list) x.t = Math.round((x.t + by) * 100) / 100;
        await store.put('attacks', ...list);
        if (whole.length) charter.shift(whole, by);
        attacks = store.attacksOf(matchId);
        paintAll(); paintLine();
      };
      move(d);
      ui.toast(`Moved ${ui.count(list.length, 'attack')} by ${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)} s. Check one late in the match too.`, { label: 'Undo', run: () => move(-d) });
    }

    /* ---------- header ---------- */
    const head = h('header', { class: 'room-head' });
    function paintHead() {
      ui.swap(head,
        h('button', { type: 'button', class: 'btn dark quiet icon-only', 'aria-label': 'Back to film', onclick: () => VB.app.go('#/film') }, ui.icon('left')),
        h('h1', {}, match.title),
        match.videos.length > 1 ? h('span', { class: 'filepick' },
          h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'Previous file (Page Up)', disabled: videoIx === 0, onclick: () => openVideo(videoIx - 1) }, ui.icon('left', 16)),
          ui.select(match.videos.map((v, i) => ({ value: String(i), label: `${i + 1}. ${v.name}` })), String(videoIx), (v) => openVideo(+v), { class: 'dark', 'aria-label': 'Video file' }),
          h('button', { type: 'button', class: 'btn dark icon-only flip', 'aria-label': 'Next file (Page Down)', disabled: videoIx === match.videos.length - 1, onclick: () => openVideo(videoIx + 1) }, ui.icon('left', 16))) : null,
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn dark quiet', onclick: () => shortcuts() }, 'Shortcuts'),
        h('button', { type: 'button', class: 'btn dark quiet', onclick: () => {
          // My team when it was tagged here, else the team this match was tagged for.
          const mine = VB.app.home();
          const told = match.focus === 'both' ? [match.teamB, match.teamA] : [match['team' + match.focus]];
          if (mine && told.includes(mine.id)) VB.app.setScope({ matchIds: [match.id], teamId: mine.id }); else VB.app.visit({ matchIds: [match.id], teamId: told[0] });
          VB.app.go('#/attackers');
        } }, 'Reports'),
        h('button', { type: 'button', class: 'btn dark', onclick: async () => addVideos(await VB.media.pick()) }, 'Add video'),
        h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': 'More', onclick: (e) => ui.menu(e.currentTarget, [
          { label: 'Match details', run: () => VB.views.matchDialog(match, () => VB.app.render()) },
          vid() && !player.angle.has ? { label: 'Add a second angle', run: () => player.angle.add() } : null,
          attacks.length ? { label: 'Line up film and tags', run: () => { lineOpen = true; if (!lining()) { lineOpen = false; return ui.toast('Open the video first.'); } if (!sel) checkFirst(); else open(sel); } } : null,
          vid() ? { label: 'Log a challenge here', run: () => logChallenge() } : null,
          { label: 'Export this match', run: () => ui.download(`${match.title}.sideout.json`, JSON.stringify(store.backup(match.id))) },
        ]) }, ui.icon('more')));
    }

    // The rally on screen, or the last one before it: a challenge comes after the whistle.
    function logChallenge() {
      player.video.pause();
      const t = nowT();
      const points = store.ralliesOf(match.id) ? VB.points.list(VB.touches.list(match, store.ralliesOf(match.id), attacks), match.teamA) : [];
      const p = points.filter((x) => x.a.videoId === vid().id && x.span[0] <= t).pop();
      const c = ctx();
      VB.views.challengeDialog(match, { at: { ...(p ? { set: p.set, a: p.R.a, b: p.R.b } : { set: c.set, a: c.a, b: c.b }), videoId: vid().id, t }, team: match.focus === 'B' ? 'B' : 'A', done: () => ui.toast('Challenge logged.', { label: 'See them all', run: () => VB.app.go('#/stops/challenges') }) });
    }

    /* ---------- context: set, score, serve, rotation, side ---------- */
    // The context shown is the draft's, the selected attack's, or the live one.
    function ctx() {
      if (draft) return draftCtx;
      if (charting()) return charter.ctx() || match.ctx;
      if (sel) return { set: sel.set, a: sel.scoreA, b: sel.scoreB, rotA: sel.rotA, rotB: sel.rotB, serve: sel.serve, team: sel.team, aSide: sel.team === 'A' ? sel.from : rally.flipSide(sel.from) };
      return match.ctx;
    }
    function stamp(a, c) {
      const teamChanged = a.team !== c.team;
      Object.assign(a, { set: c.set, scoreA: c.a, scoreB: c.b, rotA: c.rotA, rotB: c.rotB, serve: c.serve, team: c.team, from: rally.sideOf(c, c.team) });
      const rot = c.team === 'A' ? c.rotA : c.rotB;
      a.rot = rot;
      if (teamChanged) { a.num = null; a.pos = null; a.setterSet = false; a.setNoSet = false; }
      const w = rally.setterFor(offense(a.team), rot);
      if (!a.setterSet) a.setter = w.row;
      if (!a.setNoSet && !a.src) a.setterNo = w.num;
    }
    function setCtx(patch) {
      const c = { ...ctx(), ...patch };
      if (charting()) { if (charter.setCtx(patch)) return; match.ctx = c; saveMatch(); return paintPanel(); }
      if (sel && sel.charted) return ui.toast(LOCKED);
      if (draft) { draftCtx = c; stamp(draft, c); }
      else if (sel) { stamp(sel, c); store.put('attacks', sel); paintTable(); }
      else { match.ctx = c; saveMatch(); }
      paintPanel();
    }
    function awardPoint(team, d) {
      const c = ctx();
      if (d > 0 && !sel && !charter.rally) return setCtx(rally.point(c, team, cfg().autoRotate));
      setCtx(team === 'A' ? { a: Math.max(0, c.a + d) } : { b: Math.max(0, c.b + d) });
    }
    function toggleTeam() { setCtx({ team: rally.other(ctx().team) }); if (draft && FIELDS.indexOf(step) > 1) goStep('num'); }
    const flip = () => setCtx({ aSide: rally.flipSide(ctx().aSide) });
    const rotate = () => { const c = ctx(); const k = c.team === 'A' ? 'rotA' : 'rotB'; setCtx({ [k]: rally.NEXT_ROT[c[k]] }); };
    function nextSet() { if (!cur() && !charter.rally && match.ctx.set < match.bestOf) { match.ctx = rally.nextSet(match.ctx); saveMatch(); paintPanel(); ui.toast(`Set ${match.ctx.set}. Sides switched. Check both rotations.`); } }

    /* ---------- tagging ---------- */
    function begin() {
      if (!vid() || !player.ready) return ui.toast('Open a video first.');
      if (draft) return;
      const t = nowT();
      const earlier = attacks.filter((a) => a.fileIx < videoIx || (a.fileIx === videoIx && a.t <= t));
      const filling = earlier.length < attacks.length;
      // Going back to add a missed swing: carry on from the attack before it.
      draftCtx = filling && earlier.length
        ? rally.ctxFromAttack(earlier[earlier.length - 1], match.ctx, match.focus, cfg().autoRotate) : { ...match.ctx };
      if (match.focus !== 'both') draftCtx.team = match.focus;
      sel = null;
      player.clearClip();
      resume = !player.video.paused;
      if (cfg().pauseOnTag) player.video.pause();
      draft = { id: store.uid(), matchId, videoId: vid().id, fileIx: videoIx, t: Math.round(t * 100) / 100, num: null, pos: null, pass: null, setter: null, type: null, shot: null, result: null, path: [], land: null, filling };
      stamp(draft, draftCtx);
      tab = 'tag';
      goStep('pass');
      paintTable();
    }

    function pickPhase(v) { change({ phase: v }); paintPanel(); }
    const otherPhase = () => pickPhase(phaseOf(cur()) === 'first' ? 'trans' : 'first');
    async function pickSetNo(num) {
      const a = cur();
      if (a.charted) return ui.toast(LOCKED);
      await onRoster(a.team, num, 'S');
      change({ setterNo: num, setNoSet: true });
      const off = offense(a.team);
      const p = teams[a.team].roster.find((x) => x.num === num);
      // A new setter in a 5-1 stays until changed. A libero stepping in is one ball.
      if (draft && off.sys === '51' && p.pos === 'S') setOffense(a.team, { sys: '51', s: [num, ...off.s.filter((n) => n !== num)] });
      if (step !== 'setno') return paintPanel();
      if (draft) goStep('pass'); else { step = null; buf = ''; paintPanel(); }
    }

    function goStep(name) {
      step = name;
      buf = '';
      paintPanel();
    }
    function nextStep() {
      let i = FIELDS.indexOf(step) + 1;
      const a = cur();
      if (FIELDS[i] === 'pos' && (a.pos || !a.num)) i++;
      if (i >= FIELDS.length) return finish();
      goStep(FIELDS[i]);
    }
    function backStep() {
      if (typing() && buf) { buf = buf.slice(0, -1); return paintPanel(); }
      if (step === 'setno') return goStep('pass');
      const a = cur();
      if (step === 'trace' && (a.land || a.path.length)) return undoPoint();
      let i = FIELDS.indexOf(step) - 1;
      if (FIELDS[i] === 'pos') i--;
      if (i >= 0) goStep(FIELDS[i]);
    }

    function change(patch) {
      const a = cur();
      if (a.charted && Object.keys(patch).some((k) => !OPEN.includes(k))) return ui.toast(LOCKED);
      Object.assign(a, patch);
      if (a.charted) { if (a.path.length !== 1) charter.fromAttack(a, patch); return paintTable(); }
      if (a === sel) { store.put('attacks', a); paintTable(); }
    }
    function pick(field, value) {
      const a = cur();
      if (!a) return;
      change({ [field]: value });
      if (draft && field === 'result' && ['pass', 'num', 'type', 'shot'].every((k) => draft[k] != null)) return finish();
      if (step === field) nextStep();
      else paintPanel();
    }
    function pickSetter(v) { change({ setter: v, setterSet: true }); paintPanel(); }
    const typing = () => step === 'num' || step === 'setno';
    const enterNum = (n) => (step === 'setno' ? pickSetNo(n) : pickNum(n));
    async function onRoster(t, num, pos = null, quiet = false) {
      const team = teams[t];
      let p = team.roster.find((x) => x.num === num);
      if (!p) {
        p = { num, name: '', pos };
        team.roster.push(p);
        team.roster.sort((x, y) => x.num - y.num);
        await store.put('teams', team);
        if (!quiet) ui.toast(`Added #${num} to the ${team.name} roster`);
      }
      return p;
    }
    async function pickNum(num) {
      const a = cur();
      if (a.charted) return ui.toast(LOCKED);
      const p = await onRoster(a.team, num);
      change({ num, pos: p.pos });
      buf = '';
      if (step === 'num') nextStep(); else if (!p.pos) goStep('pos'); else paintPanel();
    }
    function pickPos(pos) {
      const a = cur();
      const p = teams[a.team].roster.find((x) => x.num === a.num);
      if (p && !p.pos) { p.pos = pos; store.put('teams', teams[a.team]); }
      pick('pos', pos);
    }

    function finish() {
      if (!draft) { step = null; return paintPanel(); }
      const a = draft;
      if (!a.num && !a.type && !a.result && !a.path.length) return cancel();
      const { filling } = a;
      delete a.filling;
      const before = { ...match.ctx };
      if (!filling) { match.ctx = rally.afterAttack(draftCtx, a, match.focus, cfg().autoRotate); saveMatch(); }
      store.put('attacks', a);
      attacks = store.attacksOf(matchId);
      undo = () => { store.del('attacks', a.id); match.ctx = before; saveMatch(); attacks = store.attacksOf(matchId); undo = null; if (sel === a) sel = null; paintAll(); ui.toast('Attack removed'); };
      draft = null; step = null;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
      ui.toast(`Saved ${court.describe(row(a))}`, { label: 'Undo (Z)', run: () => undo && undo() });
      paintAll();
      const tr = tableBody.querySelector(`[data-id="${a.id}"]`);
      if (tr) tr.scrollIntoView({ block: 'nearest' });
      if (resume) player.play();
    }
    function cancel() { draft = null; step = null; paintAll(); if (resume) player.play(); }

    function remove(a) {
      if (a.charted) return ui.toast(LOCKED);
      store.del('attacks', a.id);
      attacks = store.attacksOf(matchId);
      sel = null; step = null;
      player.clearClip();
      undo = () => { store.put('attacks', a); attacks = store.attacksOf(matchId); undo = null; paintAll(); };
      ui.toast('Attack deleted', { label: 'Undo (Z)', run: () => undo && undo() });
      paintAll();
    }

    async function open(a, autoplay = true) {
      if (draft) return ui.toast('Finish or cancel (Esc) the attack you are tagging first.');
      sel = a; step = null;
      paintPanel();
      paintTable();
      const ix = match.videos.findIndex((v) => v.id === a.videoId);
      if (ix >= 0 && ix !== videoIx) { videoIx = ix; paintHead(); }
      if (lining()) { // hold on the tagged moment instead of playing the clip
        player.clearClip();
        if (await player.load(match, vid())) { player.video.pause(); player.seek(a.t); }
        paintLine();
        return paintTicks();
      }
      await player.cue(VB.clipOf(row(a)), autoplay);
      paintTicks();
    }
    function shown() {
      return attacks.filter((a) => (!filter.team || a.team === filter.team) && (!filter.num || a.team + a.num === filter.num) && (!filter.set || String(a.set) === filter.set) && (!filter.result || (filter.result === 'todo' ? incomplete(a) : filter.result === 'norun' ? a.path.length < 2 : a.result === filter.result)));
    }
    const incomplete = (a) => !a.num || !a.type || !a.shot || !a.result || a.pass == null || !geo.contactOf(a) || !(a.land || a.touch);
    function stepAttack(d) {
      const list = shown();
      if (!list.length || draft) return false;
      let i = sel ? list.indexOf(sel) + d : -1;
      if (!sel) {
        const later = list.findIndex((a) => a.fileIx > videoIx || (a.fileIx === videoIx && a.t > nowT()));
        i = d > 0 ? later : (later < 0 ? list.length : later) - 1;
      }
      if (i < 0 || i >= list.length) return false;
      open(list[i]);
      return true;
    }
    function setTagging(v) {
      if (draft) return ui.toast('Finish or cancel (Esc) the attack you are tagging first.');
      charter.leave();
      match.tagging = v;
      sel = null; step = null;
      player.clearClip();
      saveMatch(); paintAll();
    }
    function deselect() { sel = null; step = null; player.clearClip(); paintPanel(); paintTable(); paintLine(); }

    /* ---------- court tracing ---------- */
    function undoPoint() {
      const a = cur();
      if (a.land) change({ land: null });
      else if (a.path.length > 1) change({ path: a.path.slice(0, 1) });
      else change({ path: [] });
      paintPanel();
    }
    // One click on the court or on the film: the start of the approach, then the contact, then the landing.
    function tracePoint(a, p) {
      if (!a.path.length) { if (a.contact) change({ path: [p, a.contact], contact: null }); else change({ path: [p] }); } else if (a.path.length === 1) change({ path: [a.path[0], p] });
      else if (!a.land) change({ land: p });
      else return;
      if (step === 'trace' && a.land) nextStep(); else paintPanel();
    }
    function courtPanel(a) {
      const from = rally.sideOf(ctx(), ctx().team);
      const wide = from === 'left' || from === 'right';
      const ct = court.make({ dir: geo.DIR[from], px: wide ? 336 : innerHeight < 900 ? 184 : 212, view: { x0: -1.8, x1: 10.8, y0: -9.2, y1: 10.7 }, label: 'Court for tracing the attack' });
      ct.svg.classList.add('trace');
      const layer = s('g');
      ct.svg.append(layer);
      const ends = [[4.5, -8.4, 'attacks from here'], [4.5, 9.9, 'lands here']];
      for (const [x, y, text] of ends) {
        const p = ct.at([x, y]);
        ct.svg.append(s('text', { x: p[0], y: p[1] + 4, class: 'ct-note', transform: wide ? `rotate(-90 ${p[0]} ${p[1]})` : null }, text));
      }

      let drag = null; // points of a freehand approach in progress
      let grab = null; // which existing point is being moved
      function paint(ghost) {
        layer.replaceChildren();
        const path = drag ? [...geo.simplify(drag), ...(a.contact && !a.path.length ? [a.contact] : [])] : !a ? [] : a.path.length ? a.path : a.contact ? [a.contact] : [];
        if (!path.length) return;
        const known = !!a.contact && !a.path.length; // contact from a stats file, run not traced
        const pts = path.map(ct.at);
        const end = a.land || (a.result === 'blocked' ? a.touch : null);
        const land = end && ct.at(end);
        const C = pts[pts.length - 1];
        if (pts.length > 1) layer.append(s('path', { d: court.smooth(pts), class: 'rt-run' }));
        if (land && (pts.length > 1 || known)) layer.append(s('path', { d: `M${C[0]} ${C[1]}L${land[0]} ${land[1]}`, class: 'rt-ball', style: { stroke: court.COLORS[a.result] || 'var(--inplay)' } }));
        if (ghost && !drag && !land) {
          const g = ct.at(ghost);
          layer.append(s('path', { d: `M${C[0]} ${C[1]}L${g[0]} ${g[1]}`, class: 'rt-ghost' }));
        }
        if (!known || drag) layer.append(s('circle', { cx: pts[0][0], cy: pts[0][1], r: 4, class: 'pt-start' }));
        if (pts.length > 1 || known) layer.append(s('circle', { cx: C[0], cy: C[1], r: 4.5, class: 'pt-contact' }));
        if (land) layer.append(court.landMark(land, a.result, 5));
      }
      const near = (p) => {
        const pts = [['start', a.path[0]], ['contact', a.path.length > 1 ? a.path[a.path.length - 1] : a.path.length ? null : a.contact], ['land', a.land]].filter((x) => x[1]);
        const hit = pts.map(([k, q]) => [k, geo.dist(p, q)]).sort((x, y) => x[1] - y[1])[0];
        return hit && hit[1] < 0.7 ? hit[0] : null;
      };
      const move = (k, p) => {
        if (k === 'land') a.land = p;
        else if (!a.path.length) a.contact = p;
        else { const path = a.path.slice(); path[k === 'start' ? 0 : path.length - 1] = p; a.path = path; }
      };
      if (a) {
        ct.svg.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (document.activeElement) document.activeElement.blur();
          ct.svg.setPointerCapture(e.pointerId);
          const p = ct.toCourt(e);
          if (a.path.length > 1 && a.land) { grab = near(p); return; }
          if (!a.path.length && a.contact && (grab = near(p))) return;
          if (!a.path.length) drag = [p];
        });
        ct.svg.addEventListener('pointermove', (e) => {
          const p = ct.toCourt(e);
          if (grab) { move(grab, p); paint(); }
          else if (drag) { drag.push(p); paint(); }
          else paint(p);
        });
        ct.svg.addEventListener('pointerup', (e) => {
          const p = ct.toCourt(e);
          if (grab) { grab = null; change({}); paintPanel(); return; }
          if (drag) {
            // A drag draws the whole run; a plain click only sets its start.
            const line = geo.simplify(drag);
            const dragged = geo.dist(drag[0], p) > 0.6;
            drag = null;
            if (a.contact) { // the file already knows where the run ends
              const run = dragged ? line : [p];
              while (run.length > 1 && geo.dist(run[run.length - 1], a.contact) < 0.8) run.pop();
              change({ path: [...run, a.contact], contact: null });
            } else change({ path: dragged ? line : [p] });
          } else if (a.path.length === 1) change({ path: [a.path[0], p] });
          else if (!a.land && a.path.length > 1) change({ land: p });
          else return;
          if (step === 'trace' && a.land) nextStep();
          else paintPanel();
        });
        ct.svg.addEventListener('pointerleave', () => { if (!drag && !grab) paint(); });
      }
      paint();
      const say = !a ? '' : a.contact && !a.path.length ? 'From the file. Click or drag the approach to add it.' : !a.path.length ? 'Click where the approach starts, or drag the whole run.' : a.path.length === 1 ? 'Click the contact point.' : !a.land ? 'Click where the ball lands.' : 'Drag a point to adjust it.';
      return h('div', { class: 'courtbox' + (step === 'trace' ? ' active' : '') }, ct.svg,
        h('div', { class: 'court-hint' }, h('span', {}, say), a && (a.path.length || a.contact) ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { change({ path: [], land: null, contact: null }); if (draft) goStep('trace'); else paintPanel(); } }, 'Clear') : null));
    }

    /* ---------- tag panel ---------- */
    const panel = h('aside', { class: 'room-side' });
    const chip = (o, on, fn, extra = '') => h('button', {
      type: 'button', class: `chip ${on ? 'on' : ''} ${extra}`, title: o.name || null, 'aria-pressed': String(!!on), disabled: !cur(),
      onclick: (e) => { if (e.detail) e.currentTarget.blur(); fn(o.id); },
    }, o.label || o.id, o.key ? h('kbd', {}, o.key.toUpperCase()) : null);
    const group = (field, label, kids, cls = '', onlabel = () => goStep(field)) => h('div', { class: `field ${step === field ? 'active' : ''} ${cls}`, role: 'group', 'aria-label': label },
      h('button', { type: 'button', class: 'field-label', disabled: !cur(), onclick: (e) => { e.currentTarget.blur(); onlabel(); } }, label), h('div', { class: 'chips' }, kids));

    // Set, score and serve, the same in both ways of tagging.
    function scoreRow() {
      const c = ctx();
      const score = (t) => h('div', { class: 'score' + (c.serve === t ? ' serving' : '') },
        h('button', { type: 'button', class: 'score-name', title: c.serve === t ? 'Serving' : 'Set as serving', onclick: (e) => { e.currentTarget.blur(); setCtx({ serve: t }); } }, h('i', { class: 'servedot' }), teams[t].name),
        h('button', { type: 'button', class: 'pm', 'aria-label': `Take a point from ${teams[t].name}`, onclick: (e) => { e.currentTarget.blur(); awardPoint(t, -1); } }, '−'),
        h('output', {}, String(t === 'A' ? c.a : c.b)),
        h('button', { type: 'button', class: 'pm', 'aria-label': `Point ${teams[t].name}`, title: `Point (${t === 'A' ? 'Q' : 'W'})`, onclick: (e) => { e.currentTarget.blur(); awardPoint(t, 1); } }, '+'));
      const sides = match.camera === 'side' ? [['left', 'Left'], ['right', 'Right']] : [['near', 'Near'], ['far', 'Far']];
      const from = rally.sideOf(c, charting() ? 'A' : c.team);
      const sidePick = [h('span', { class: 'mini-label' }, charting() ? `${teams.A.name} is on the` : 'Side', h('kbd', {}, 'F')),
        ui.segmented(sides.map(([value, label]) => ({ value, label })), from, (v) => { if (v !== from) flip(); }, 'Side of the net on screen')];
      const row = h('div', { class: 'ctx-row' },
        h('div', { class: 'setpick' }, h('span', {}, 'Set'), ui.select([1, 2, 3, 4, 5].slice(0, match.bestOf).map((n) => ({ value: String(n), label: String(n) })), String(c.set), (v) => setCtx({ set: +v }), { class: 'dark', 'aria-label': 'Set number' })),
        score('A'), score('B'));
      return charting() ? h('div', { class: 'ctx' }, row, h('div', { class: 'ctx-row' }, sidePick)) : { row, sidePick };
    }
    function ctxBlock() {
      const c = ctx();
      const { row, sidePick } = scoreRow();
      const rotKey = c.team === 'A' ? 'rotA' : 'rotB';
      const over = !cur() && c.set < match.bestOf && rally.setIsOver(c, match.bestOf);
      return h('div', { class: 'ctx' }, row,
        over ? h('button', { type: 'button', class: 'btn primary small', onclick: nextSet }, `Set ${c.set} is over. Start set ${c.set + 1} (S)`) : null,
        h('div', { class: 'ctx-row' },
          h('span', { class: 'mini-label' }, 'Attacking', h('kbd', {}, 'A')),
          ui.segmented(['A', 'B'].map((t) => ({ value: t, label: teams[t].name })), c.team, (t) => { if (t !== c.team) toggleTeam(); }, 'Attacking team')),
        h('div', { class: 'ctx-row' },
          h('span', { class: 'mini-label', title: 'The zone the setter is in' }, 'Rotation', h('kbd', {}, 'R')),
          ui.segmented([1, 6, 5, 4, 3, 2].map((n) => ({ value: n, label: String(n) })), c[rotKey], (v) => setCtx({ [rotKey]: v }), 'Rotation, by setter zone'),
          h('span', { class: 'grow' }),
          sidePick));
    }
    const modePick = () => (canChart() ? h('div', { class: 'tagmode' }, h('span', { class: 'mini-label' }, 'Tag'), ui.segmented([{ value: 'attacks', label: 'Attacks only' }, { value: 'touches', label: 'Every touch' }, { value: 'quick', label: 'Quick' }], charting() ? match.tagging : 'attacks', setTagging, 'What to tag')) : null);

    function setterChips(a) {
      const t = ctx().team;
      const off = offense(t);
      const nums = [...new Set([...off.s, ...teams[t].roster.filter((p) => p.pos === 'S').map((p) => p.num)])].slice(0, 3);
      if (a && a.setterNo && !nums.includes(a.setterNo)) nums.push(a.setterNo);
      const name = (n) => (teams[t].roster.find((p) => p.num === n) || {}).name || null;
      return [step === 'setno' ? h('span', { class: 'numbuf' }, '#' + (buf || ' ')) : null,
        ...nums.map((n) => chip({ id: n, label: '#' + n, name: name(n) }, a && a.setterNo === n, pickSetNo, 'num')),
        chip({ id: '', label: nums.length ? 'Other' : 'Who set', key: 'S', name: 'Type any jersey number' }, false, () => goStep('setno')),
        h('span', { class: 'gap' }),
        ...VB.SETTER_ROWS.map((p) => chip({ ...p, name: `Setter ${p.label.toLowerCase()} row` }, a && a.setter === p.id, pickSetter))];
    }

    function tagTab() {
      if (charting()) return [modePick(), ...charter.panel()];
      const a = cur();
      const roster = teams[ctx().team].roster;
      const side = rally.sideOf(ctx(), ctx().team);
      const tall = side === 'near' || side === 'far';
      const act = (label, key, fn, cls = 'dark') => h('button', { type: 'button', class: 'btn small ' + cls, onclick: (e) => { e.currentTarget.blur(); fn(); } }, label, key ? h('kbd', {}, key) : null);
      const line = (big, small, cls, ...btns) => h('div', { class: 'status ' + cls }, h('div', {}, h('strong', {}, big), h('span', {}, small)), btns);
      player.floor.want(a && step === 'trace' && !(a.land && a.path.length > 1) ? (p) => tracePoint(a, lens.toAttack(a.from, p)) : null);
      const status = draft ? line(`New attack at ${ui.clock(draft.t)}`, step === 'trace' ? `Trace it on the court${player.floor.ready ? ' or on the film' : ''}. Enter skips.` : HINTS[step], 'live', act('Cancel', 'Esc', cancel), act('Save', '⇧↵', finish, 'primary'))
        : sel ? line(`Attack ${attacks.indexOf(sel) + 1}`, step && step !== 'trace' ? HINTS[step] : 'Click a tag to edit it.', '', act('Delete', null, () => remove(sel)), act('Retag', 'E', () => goStep('pass')), act('New', 'N', begin, 'primary'))
        : line('Press N at contact', 'Q or W for points without an attack.', 'idle', act('New attack', 'N', begin, 'primary'));
      const numRow = group('num', 'Attacker', [
        step === 'num' ? h('span', { class: 'numbuf' }, '#' + (buf || ' ')) : null,
        ...roster.filter((p) => p.pos !== 'DS' || (a && a.num === p.num)).map((p) => chip({ id: p.num, label: p.num, name: [p.name, p.pos].filter(Boolean).join(', ') }, a && a.num === p.num, pickNum, 'num')),
        roster.length ? null : h('span', { class: 'muted small' }, 'Type any number. New ones join the roster.')], 'inline');
      const types = group('type', 'Set type', cfg().setTypes.map((t) => chip(t, a && a.type === t.id, (v) => pick('type', v))), 'types');
      const shots = group('shot', 'Shot', VB.SHOTS.filter((t) => !t.fromFile || (a && a.shot === t.id)).map((t) => chip(t, a && a.shot === t.id, (v) => pick('shot', v))));
      const results = group('result', 'Result', VB.RESULTS.map((t) => chip(t, a && a.result === t.id, (v) => pick('result', v))));
      return [modePick(), ctxBlock(), status,
        h('div', { class: 'fields' + (a ? '' : ' off') },
          h('div', { class: 'two' },
            group('pass', 'Pass', VB.PASSES.slice().reverse().map((p) => chip({ ...p, key: null }, a && a.pass === p.id, (v) => pick('pass', v))), 'inline'),
            group('phase', 'Phase', VB.PHASES.map((p) => chip(p, a && phaseOf(a) === p.id, pickPhase)), 'inline', otherPhase)),
          group('setno', 'Setter', setterChips(a), 'inline'),
          numRow,
          step === 'pos' || (a && a.num && !a.pos) ? group('pos', 'Position', VB.POSITIONS.map((p) => chip(p, a && a.pos === p.id, pickPos)), 'inline') : null,
          h('div', { class: 'tracegrid ' + (tall ? 'tall' : 'wide') }, courtPanel(a), h('div', { class: 'tags' }, types, shots, results)))];
    }

    function boxTab() {
      const rows = attacks.map(row);
      return ['A', 'B'].map((t) => {
        const mine = rows.filter((r) => r.a.team === t);
        const by = [...VB.stats.groupBy(mine, (r) => r.num)].sort((x, y) => y[1].length - x[1].length);
        const line = (label, rs, cls) => {
          const q = VB.stats.summary(rs);
          const tr = h('tr', { class: cls }, h('th', { scope: 'row' }, label), ...[q.k, q.errs, q.ta, VB.stats.pct(q.killPct), VB.stats.eff(q.eff)].map((x) => h('td', {}, String(x))));
          return rs.length ? ui.clickable(tr, null, () => VB.watch(rs, `${teams[t].name} ${label}`)) : tr;
        };
        return h('section', { class: 'box' }, h('h3', {}, teams[t].name),
          h('table', {}, h('thead', {}, h('tr', {}, ['', 'K', 'E', 'Att', 'Kill %', 'Eff'].map((x) => h('th', { scope: 'col' }, x)))),
            h('tbody', {}, by.map(([num, rs]) => line(`#${num} ${rs[0].pos || ''}`, rs)), line('Team', mine, 'total'))));
      }).concat(h('p', { class: 'muted small' }, 'E counts errors and blocks. Eff = (kills − E) / attempts.'));
    }

    function rosterTab() {
      return ['A', 'B'].map((t) => {
        const off = offense(t);
        const nums = [...new Set([...off.s, ...teams[t].roster.map((p) => p.num)])];
        const save = (patch) => { setOffense(t, { ...offense(t), ...patch }); paintPanel(); };
        const pickS = (i, label) => ui.select([{ value: '', label: '–' }, ...nums.map((n) => ({ value: n, label: '#' + n }))], off.s[i] || '', (n) => { const s = [off.s[0], off.s[1]]; s[i] = n || null; if (n && s[1 - i] === n) s[1 - i] = null; save({ s: off.sys === '62' ? s : s.filter(Boolean) }); }, { class: 'dark', 'aria-label': label });
        return h('div', {}, VB.views.rosterEditor(teams[t], () => {}),
          h('div', { class: 'offense' }, h('span', { class: 'mini-label' }, 'Offense'),
            ui.segmented([{ value: '51', label: '5-1' }, { value: '62', label: '6-2' }], off.sys, (sys) => save({ sys }), 'Offense'),
            h('span', { class: 'mini-label' }, off.sys === '62' ? 'Setters' : 'Setter'), pickS(0, 'First setter'), off.sys === '62' ? pickS(1, 'Second setter') : null),
          off.sys === '62' ? h('p', { class: 'muted small' }, `Rotation follows ${off.s[0] ? '#' + off.s[0] : 'the first setter'}. Whichever setter is back row is filled in.`) : null);
      });
    }

    function paintPanel() {
      readPhases();
      const tabs = [['tag', 'Tag'], ['box', 'Box score'], ['roster', 'Rosters']];
      const keep = panel.querySelector('.side-body');
      const y = keep ? keep.scrollTop : 0;
      ui.swap(panel,
        h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === id), class: tab === id ? 'on' : '', onclick: () => { tab = id; paintPanel(); } }, label))),
        h('div', { class: 'side-body' }, tab === 'tag' ? tagTab() : tab === 'box' ? boxTab() : rosterTab()));
      panel.querySelector('.side-body').scrollTop = y;
    }

    /* ---------- attack list ---------- */
    const tableTools = h('div', { class: 'table-tools' });
    const tableBody = h('tbody');
    const tableHead = h('thead');
    const heads = (cols) => ui.swap(tableHead, h('tr', {}, cols.map((c) => h('th', { scope: 'col' }, c))));
    function paintRallies() {
      const t = charter.table();
      heads(t.cols);
      ui.swap(tableTools, h('strong', {}, t.title), h('span', { class: 'grow' }), attacks.length ? h('button', { type: 'button', class: 'btn dark small', onclick: () => VB.watch(attacks.map(row), match.title) }, 'Watch the attacks') : null);
      tableBody.replaceChildren(...t.rows);
      if (!t.rows.length) tableBody.append(h('tr', { class: 'empty' }, h('td', { colspan: t.cols.length }, t.empty)));
      const on = tableBody.querySelector('.on') || (t.rows.length ? t.rows[t.rows.length - 1] : null);
      if (on) on.scrollIntoView({ block: 'nearest' });
    }
    const COLS = ['#', 'Time', 'Set', 'Score', 'Rot', 'Team', 'Phase', 'Pass', 'Setter', 'Att', 'Pos', 'Set type', 'Shot', 'Zone', 'Result'];
    function paintTable() {
      if (charting()) return paintRallies();
      heads(COLS);
      readPhases();
      const list = shown();
      const f = (key, label, opts) => ui.select([{ value: '', label }, ...opts], filter[key], (v) => { filter[key] = v; if (key === 'team') filter.num = ''; paintTable(); }, { class: 'dark' + (filter[key] ? ' set' : ''), 'aria-label': label });
      const nums = [...new Set(attacks.filter((a) => a.num && (!filter.team || a.team === filter.team)).map((a) => a.team + a.num))].sort((x, y) => (x[0] === y[0] ? x.slice(1) - y.slice(1) : x < y ? -1 : 1));
      ui.swap(tableTools, h('strong', {}, list.length === attacks.length ? `${attacks.length} attacks` : `${list.length} of ${attacks.length} attacks`),
        f('team', 'Both teams', ['A', 'B'].map((t) => ({ value: t, label: teams[t].name }))),
        f('num', 'Every attacker', nums.map((n) => ({ value: n, label: `#${n.slice(1)} ${teams[n[0]].name}` }))),
        f('set', 'Every set', [...new Set(attacks.map((a) => a.set))].sort().map((n) => ({ value: String(n), label: 'Set ' + n }))),
        f('result', 'Every result', [...VB.RESULTS.map((r) => ({ value: r.id, label: r.label })), { value: 'todo', label: 'Missing a tag' }, { value: 'norun', label: 'No approach traced' }]),
        h('span', { class: 'grow' }),
        list.length ? h('button', { type: 'button', class: 'btn dark small', onclick: () => VB.watch(list.map(row), match.title) }, 'Watch these') : null);
      const cells = (a, i) => {
        const r = row(a);
        const v = [i + 1, ui.clock(a.t), a.set, `${a.scoreA}–${a.scoreB}`, a.rot, teams[a.team].name, (VB.byId(VB.PHASES, r.phase) || {}).short, a.pass, [a.setterNo ? '#' + a.setterNo : '', a.setter || ''].filter(Boolean).join(' '), a.num, a.pos, a.type, VB.label(VB.SHOTS, a.shot), r.zone9 === 'net' ? 'Net' : r.zone9 === 'out' ? 'Out' : r.zone9, VB.label(VB.RESULTS, a.result)];
        return v.map((x, j) => h('td', { class: (j === 5 ? 'team-' + a.team : j === 14 ? 'res-' + a.result : '') + (x == null || x === '' ? ' blank' : '') }, x == null || x === '' ? '·' : String(x)));
      };
      tableBody.replaceChildren(...list.map((a) => {
        const tr = h('tr', { 'data-id': a.id, class: a === sel ? 'on' : '', tabindex: 0, onclick: () => open(a), onkeydown: (e) => { if (e.key === 'Enter') { e.stopPropagation(); open(a); } } }, cells(a, attacks.indexOf(a)));
        return tr;
      }));
      if (!list.length) tableBody.append(h('tr', { class: 'empty' }, h('td', { colspan: COLS.length }, attacks.length ? 'No attacks match these filters.' : 'No attacks yet. Play the film and press N at the first contact.')));
      const on = tableBody.querySelector('.on');
      if (on) on.scrollIntoView({ block: 'nearest' });
    }

    function paintAll() { paintPanel(); paintTable(); paintTicks(); paintLine(); }

    /* ---------- keyboard ---------- */
    function onKey(e) {
      if (document.querySelector('dialog[open], .menu')) return;
      const tag = e.target.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && e.target.type !== 'range')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (tag === 'BUTTON' && (k === ' ' || k === 'Enter') && !(draft && k === 'Enter' && e.shiftKey)) return;
      const did = (fn) => { e.preventDefault(); fn(); };

      // Video keys work at every moment.
      const film = {
        ' ': () => (typing() && buf ? enterNum(buf) : player.toggle()),
        ArrowLeft: () => player.skip(e.shiftKey ? -10 : -1), ArrowRight: () => player.skip(e.shiftKey ? 10 : 1),
        ',': () => player.step(-1), '.': () => player.step(1), '[': () => player.nudgeSpeed(-1), ']': () => player.nudgeSpeed(1), '?': shortcuts,
      }[k];
      if (k === 'Escape' && player.drawing) return did(() => player.stopDrawing(false));
      if (film) return did(film);

      if (charting()) {
        if (charter.key(k, e)) return e.preventDefault();
        if (charter.rally || 'aer'.includes(k) || k === 'Delete' || k === 'Backspace') return;
      }
      if (cur() && step && tab === 'tag') {
        if (k === 'Enter') return did(() => (e.shiftKey ? finish() : typing() && buf ? enterNum(buf) : nextStep()));
        if (k === 'Backspace') return did(backStep);
        if (k === 'Escape') return did(draft ? cancel : () => { step = null; paintPanel(); });
        if (typing() && /^\d$/.test(k)) {
          return did(() => {
            buf = (buf + k).slice(0, 2);
            const roster = teams[cur().team].roster.map((p) => p.num);
            if (buf.length === 2 || (roster.includes(buf) && !roster.some((n) => n !== buf && n.startsWith(buf)))) enterNum(buf);
            else paintPanel();
          });
        }
        const list = { pass: VB.PASSES, pos: VB.POSITIONS, type: cfg().setTypes, shot: VB.SHOTS, result: VB.RESULTS }[step];
        const hit = list && list.find((o) => o.key === k);
        if (hit) return did(() => (step === 'pos' ? pickPos(hit.id) : pick(step, hit.id)));
        if (step === 'pass' && (k === 'f' || k === 'b')) return did(() => pickSetter(k.toUpperCase()));
        if (step === 'pass' && k === 's') return did(() => goStep('setno'));
        if (step === 'pass' && k === 't') return did(otherPhase);
        if (step !== 'type' && k === 'a') return did(toggleTeam);
        if (step === 'trace' && k === 'f') return did(flip);
        return;
      }
      const idle = {
        n: begin, a: toggleTeam, f: flip, r: rotate, s: nextSet,
        q: () => awardPoint('A', e.shiftKey ? -1 : 1), w: () => awardPoint('B', e.shiftKey ? -1 : 1),
        v: () => player.angle.next(), e: () => sel && goStep('pass'), z: () => undo && undo(),
        ArrowUp: () => stepAttack(-1), ArrowDown: () => stepAttack(1),
        PageUp: () => videoIx > 0 && openVideo(videoIx - 1), PageDown: () => videoIx < match.videos.length - 1 && openVideo(videoIx + 1),
        Escape: () => sel && deselect(), Delete: () => sel && remove(sel), Backspace: () => sel && remove(sel),
      }[k];
      if (idle) did(idle);
    }
    document.addEventListener('keydown', onKey);

    function shortcuts() {
      const every = () => h('div', {}, list('Every touch', [['N', 'Next touch, at contact'], ['P S H', 'It is a pass, set or hit'], ['B D F', 'Block, dig or free ball'], ['7', 'Jersey number, Enter if needed'], ['0 1 2 3', 'How good the pass or dig was'], [cfg().setTypes.map((t) => t.key.toUpperCase()).join(' '), 'Set: ' + cfg().setTypes.map((t) => t.id).join(', ')], ['L C T R O', 'Line, cross, tip, roll, tool'], ['K', 'Point for whoever touched it last'], ['E', 'Point against them'], ['Mouse', 'Where it was, on the film or the court'], ['A', 'Switch the touch to the other team'], ['T', 'Set its time to this frame'], ['Enter', 'Skip a question'], ['Z', 'Undo'], ['Esc', 'Close the rally'], ['L', 'Between rallies: line-ups']]));
      const list = (title, rows) => h('section', {}, h('h3', {}, title), h('dl', { class: 'keys' }, rows.flatMap(([k, v]) => [h('dt', {}, k.split(' ').map((x) => h('kbd', {}, x))), h('dd', {}, v)])));
      ui.modal('Shortcuts', h('div', { class: 'keycols' },
        h('div', {}, list('Video, any time', [['Space', 'Play or pause'], ['← →', 'One second'], ['⇧← ⇧→', 'Ten seconds'], [', .', 'One frame'], ['[ ]', 'Slower, faster'], ['↑ ↓', 'Previous or next attack'], ['PgUp PgDn', 'Previous or next file'], ['V', 'Next camera angle, between attacks']]),
          charting() ? list('Between rallies', [quick() ? ['⇧Q ⇧W', `Take a point from ${teams.A.name}, ${teams.B.name}`] : ['Q W', `Point ${teams.A.name}, ${teams.B.name} (⇧ takes one back)`], ['F', 'Switch side of the net'], ['S', 'Next set']]) : list('Between attacks', [['N', 'New attack at contact'], ['Q W', `Point ${teams.A.name}, ${teams.B.name} (⇧ takes one back)`], ['A', 'Switch attacking team'], ['R', 'Rotate the attacking team'], ['F', 'Switch side of the net'], ['S', 'Next set'], ['Z', 'Undo last save or delete'], ['E', 'Retag selected attack'], ['Del', 'Delete selected attack']])),
        quick() && charting() ? list('Quick: two keys a rally', [['N', 'The ball is served'], ['Q W', `Won by ${teams.A.name}, ${teams.B.name}`], ['Z', 'Undo'], ['T E', 'In an earlier rally: the serve is here, it ended here'], ['Esc', 'Close an earlier rally'], ['Del', 'Delete it'], ['L', 'Between rallies: line-ups']]) : charting() ? every() : h('div', {}, list('While tagging, in order', [['0 1 2 3', 'Pass quality'], ['S', 'Then a number: who set it'], ['F B', 'Setter front or back row'], ['T', 'First ball or transition'], ['7', 'Jersey number, Enter if needed'], [cfg().setTypes.map((t) => t.key.toUpperCase()).join(' '), 'Set: ' + cfg().setTypes.map((t) => t.id).join(', ')], ['Mouse', 'Approach start, contact, landing'], ['L C T R O', 'Line, cross, tip, roll, tool'], ['K E B D', 'Kill, error, blocked, dug: saves'], ['Enter', 'Skip a tag'], ['⌫', 'Go back one'], ['⇧Enter', 'Save now'], ['Esc', 'Cancel']]))), [{ label: 'Game controller', run: () => VB.pad.guide() }], { class: 'wide' });
    }

    /* ---------- mount ---------- */
    root.className = 'room';
    root.append(head,
      h('div', { class: 'room-main' }, h('div', { class: 'room-film' }, lineBar, player.el),
        h('div', { class: 'room-table' }, tableTools, h('div', { class: 'table-scroll' }, h('table', {}, tableHead, tableBody)))),
      panel);
    root.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
    root.addEventListener('drop', async (e) => { e.preventDefault(); addVideos(await VB.media.fromDrop(e.dataTransfer)); });
    lineBar.hidden = true;
    paintHead();
    paintAll();
    const start = attackId && attacks.find((a) => a.id === attackId);
    if (start && start.charted && charting()) { videoIx = Math.max(0, match.videos.findIndex((v) => v.id === start.videoId)); paintHead(); charter.openAttack(start); }
    else if (start) { videoIx = Math.max(0, match.videos.findIndex((v) => v.id === start.videoId)); paintHead(); open(start); }
    else openVideo((match.lineup || []).length ? Math.max(0, match.videos.findIndex((v) => match.lineup.includes(v.id))) : attacks.length ? attacks[attacks.length - 1].fileIx || 0 : 0).then(() => {
      // Pick up where tagging stopped.
      const last = attacks[attacks.length - 1];
      const t = charting() ? charter.ticks().reduce((q, x) => Math.max(q, x.t), 0) : last && last.t;
      if (t && player.ready && !lining()) player.seek(t + 1);
    });

    return () => { document.removeEventListener('keydown', onKey); charter.leave(); two.set(false); player.destroy(); };
  };
})();
