/*
 * Charting every touch in the film room: one key at each contact, and the app works out what comes next.
 * Works on the rules in core/chart.js. The film room owns the player, the score line and the teams.
 * Quick tagging is the same thing with two keys a rally: the serve, and who won it.
 */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, chart, rally, lens } = VB;
  const WHO = { S: 'Who served?', R: 'Who passed it?', E: 'Who set it?', A: 'Who hit it?', B: 'Who blocked it?', D: 'Who dug it?', F: 'Who played it?' };
  const NAME = Object.fromEntries(chart.SKILLS.map((x) => [x.id, x.label.toLowerCase()]));
  const KEY = { p: 'R', s: 'E', h: 'A', b: 'B', d: 'D', f: 'F' };

  VB.views.charter = function charter(room) {
    const { match, teams, player } = room;
    const cfg = () => store.settings();
    const saved = () => store.ralliesOf(match.id);
    let pack = (saved() && saved().byHand && saved()) || chart.emptyPack();
    let R = null; // the rally that is open
    let live = false; // it is the newest one, so its result moves the score on
    let cur = null; // the touch being described
    let step = null; // the question the keyboard is answering
    let buf = '';
    let resume = false;
    let aim = 'spot'; // which end of an attack a click on the court moves
    let left = null; // where the film was when an earlier rally was opened
    let waiting = null; // quick: a serve marked before anyone said who won the rally ahead of it
    const skipped = new Set();
    const past = [];

    const off = (t) => room.offense(t);
    const lib = (t) => (match.liberos || {})[t] || null;
    const side = (t) => rally.sideOf(R, t);
    const last = () => R && R.hits[R.hits.length - 1];
    const seed = () => ({ set: R.set, a: R.a, b: R.b, serve: R.serve, rotA: R.rotA, rotB: R.rotB, six: { A: R.six.A.slice(), B: R.six.B.slice() }, aSide: R.aSide });

    /* ---------- saving and undo ---------- */
    async function save() {
      chart.sort(pack);
      chart.people(pack, { teams, offOf: off, liberos: match.liberos });
      if (pack.rallies.length) store.saveRallies(match.id, pack); else if (saved()) store.saveRallies(match.id, null);
      const { put, del } = chart.sync(pack, match, store.attacksOf(match.id), { teams, offOf: off });
      if (put.length) store.put('attacks', ...put);
      if (del.length) store.del('attacks', ...del);
      room.saveMatch();
      room.reload();
      player.floor.refresh();
    }
    function mark() {
      // Who won a quick rally moves the serve and the rotations after it as well as the score.
      const kept = (r) => ({ a: r.a, b: r.b, ...(r.quick && r.hits.length === 1 ? { serve: r.serve, rotA: r.rotA, rotB: r.rotB, six: r.six, by: [r.hits[0].team, r.hits[0].num] } : {}) });
      past.push({ id: R && R.id, copy: R && pack.rallies.includes(R) ? JSON.stringify(R) : null, ctx: JSON.stringify(match.ctx), scores: pack.rallies.map((r) => [r.id, kept(r)]), open: !!R, cur: cur && cur.id, live, waiting });
      if (past.length > 60) past.shift();
    }
    function undo() {
      const u = past.pop();
      if (!u) return ui.toast('Nothing to undo.');
      const id = u.id || (R && R.id) || u.made;
      pack.rallies = pack.rallies.filter((r) => r.id !== id);
      let back = null;
      if (u.copy) pack.rallies.push(back = JSON.parse(u.copy));
      for (const [k, { by, ...was }] of u.scores) { const r = pack.rallies.find((x) => x.id === k); if (!r) continue; Object.assign(r, was); if (by) [r.hits[0].team, r.hits[0].num] = by; }
      match.ctx = JSON.parse(u.ctx);
      R = u.open ? back : null;
      live = u.live;
      waiting = u.waiting;
      cur = R ? R.hits.find((x) => x.id === u.cur) || last() : null;
      step = null; buf = ''; resume = false;
      if (!quick()) { player.video.pause(); if (cur) player.seek(cur.t); } // quick: the right key follows at once, so the film stays where it is
      save(); room.paint();
    }

    /* ---------- opening and closing a rally ---------- */
    const placeOf = (r) => [r.fileIx, r.hits[0] ? r.hits[0].t : 0];
    const after = (r, ix, t) => { const [i, x] = placeOf(r); return i > ix || (i === ix && x > t); };
    // The score, serve and line-ups for a rally that starts here. Going back to fill a gap carries on from the one before it.
    function ctxAt(ix, t) {
      const prev = pack.rallies.filter((r) => !after(r, ix, t)).pop();
      if (!pack.rallies.some((r) => after(r, ix, t))) return { ctx: match.ctx, newest: true };
      if (!prev) return { ctx: match.ctx, newest: false };
      const { set, a, b, serve, rotA, rotB, six, aSide } = prev;
      const c = { ...match.ctx, set, a, b, serve, rotA, rotB, six, aSide };
      return { ctx: prev.won ? rally.point(c, prev.won, cfg().autoRotate) : c, newest: false };
    }
    function begin(t) {
      const { ctx, newest } = ctxAt(room.videoIx(), t);
      R = chart.open(ctx, { id: room.vid().id, ix: room.videoIx() }, store.uid());
      live = newest;
      pack.rallies.push(R);
      past[past.length - 1].made = R.id;
      if (live && !R.a && !R.b) match.ctx.first = { six: { A: R.six.A.slice(), B: R.six.B.slice() }, rotA: R.rotA, rotB: R.rotB, serve: R.serve };
    }
    function finish() {
      const [r, go] = [R, resume];
      if (live) {
        const { first } = match.ctx;
        match.ctx = { ...rally.point({ ...match.ctx, ...seed() }, r.won, cfg().autoRotate), ...(first ? { first } : {}) };
      }
      const c = match.ctx;
      R = null; cur = null; step = null; live = false; resume = false;
      save(); room.paint();
      ui.toast(`${r.quick ? '' : `${VB.points.ending(r).t}. `}Point ${teams[r.won].name}${c.set === r.set ? `, ${c.a}–${c.b}` : ''}`, { label: 'Undo (Z)', run: undo });
      if (go) player.play();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    }
    function shut() {
      if (!R) return;
      const open = !R.won;
      waiting = null;
      R = null; cur = null; step = null; live = false; resume = false;
      player.clearClip(); // or it would go on playing that rally over and over
      if (quick() && left) room.jump(left.id, left.t);
      left = null;
      save(); room.paint();
      if (open) ui.toast('That rally has no result yet. It is in the list below.');
    }
    function openRally(r, touch) {
      if (!R && room.vid()) left = { id: room.vid().id, t: room.nowT() };
      R = r;
      live = !r.won && pack.rallies[pack.rallies.length - 1] === r && match.ctx.set === r.set && match.ctx.a === r.a && match.ctx.b === r.b;
      cur = touch || null; step = null; resume = false; aim = 'spot';
      room.paint();
      const v = match.videos.find((x) => x.id === r.videoId);
      if (!v || !r.hits.length) return;
      if (touch) room.jump(r.videoId, touch.t);
      else room.cue({ match, video: v, start: Math.max(0, r.hits[0].t - 1.5), end: Math.max(last().t, r.till || 0) + 2 });
    }
    function removeRally(r) {
      R = r; mark();
      waiting = null;
      if (r.quick) { const was = r.won; r.won = null; chart.follow(pack, r, was, match.ctx, rules()); } // its point goes with it
      pack.rallies = pack.rallies.filter((x) => x !== r);
      R = null; cur = null; step = null; live = false;
      save(); room.paint();
      ui.toast('Rally deleted', { label: 'Undo (Z)', run: undo });
    }

    /* ---------- quick: the serve, and who won ---------- */
    const quick = () => room.quick();
    const rules = () => ({ turns: cfg().autoRotate, server: (r) => chart.usual(r, 'S', r.serve, off(r.serve)) });
    const film = () => (!room.vid() || !player.ready ? ui.toast('Open a video first.') || null : Math.round(room.nowT() * 1000) / 1000);
    const endOf = (r) => Math.max(r.till || 0, ...r.hits.map((x) => x.t));
    const before = (t) => pack.rallies.filter((r) => r !== R && r.won && r.videoId === (room.vid() || {}).id && r.hits[0] && r.hits[0].t < t).pop();
    function serve(at, guess) {
      const t = at == null ? film() : at;
      if (t == null) return false;
      const prev = before(t);
      if (prev && t < endOf(prev)) { ui.toast('That is still the rally before. Press N at the next serve.'); return false; }
      mark();
      begin(t);
      R.hits.push({ id: store.uid(), skill: 'S', team: R.serve, t, num: chart.usual(R, 'S', R.serve, off(R.serve)), at: null, to: null, mid: null, tempo: null, grade: '', ...(guess ? { guess: true } : {}) });
      cur = R.hits[0];
      save(); room.paint();
      return true;
    }
    function winner(team) {
      if (R && R.won) { // an earlier one, corrected
        if (R.won === team) return;
        mark();
        const was = R.won;
        R.won = team;
        chart.follow(pack, R, was, match.ctx, rules());
        save(); room.paint();
        return;
      }
      const t = film();
      if (t == null) return;
      if (!R) { // the serve was missed: it is taken to be a few seconds back, and the list says so
        const prev = before(t);
        if (prev && t < endOf(prev) + 3) return ui.toast('That is right after the last point. Z takes a wrong one back, N is the next serve.');
        if (!serve(Math.max(0, prev ? endOf(prev) + 1 : 0, t - 8), true)) return;
      }
      const next = waiting;
      if (next == null && t <= R.hits[0].t) return ui.toast('That is before the serve of this rally.');
      mark();
      waiting = null;
      Object.assign(R, { quick: true, won: team, till: next == null ? t : Math.max(R.hits[0].t + 1, next - 2) });
      if (!live) chart.follow(pack, R, null, match.ctx, rules());
      finish();
      if (next != null) serve(next);
    }
    // A second serve while a rally is open: the coach missed the end of the first.
    function again() {
      const t = film();
      if (t == null) return;
      if (t < R.hits[0].t + 2) return ui.toast('The serve is marked. Press Q or W when the rally ends.');
      mark();
      waiting = t;
      room.paint();
    }
    function timed(what) {
      const t = film();
      if (t == null) return;
      const s = R.hits[0];
      if (R.videoId !== room.vid().id || (what === 'serve' ? t >= (R.till || Infinity) : t <= s.t)) return ui.toast(what === 'serve' ? 'The serve has to come before the end of the rally.' : 'The end has to come after the serve.');
      mark();
      if (what === 'serve') { s.t = t; delete s.guess; } else R.till = t;
      save(); room.paint();
      ui.toast(what === 'serve' ? 'Serve moved here.' : 'End moved here.');
    }
    const plain = (r) => !!r && r.hits.length === 1 && (r.quick || !r.won); // one that quick tagging can change
    function quickKey(k, e) {
      const point = { q: 'A', w: 'B' }[k];
      const held = e && (e.repeat || e.shiftKey);
      if (point && held) return !!e.repeat; // with shift it takes a point back
      if (R && !plain(R)) { if (k === 'Escape') shut(); else if (k === 'ArrowUp' || k === 'ArrowDown') stepRally(k === 'ArrowUp' ? -1 : 1); else if (k === 'z') undo(); return true; }
      if (point && !R && !match.ctx.serve) { room.setCtx({ serve: point }); return true; }
      const go = point ? () => winner(point) : {
        n: () => (R && R.won ? null : R ? again() : serve()), Enter: () => (R && R.won ? null : R ? again() : serve()), z: undo, Backspace: undo, l: R ? null : lineups,
        t: R && (() => timed('serve')), e: R && R.won && (() => timed('end')), Escape: R && (R.won ? shut : () => removeRally(R)), Delete: R && (() => removeRally(R)),
        ArrowUp: () => stepRally(-1), ArrowDown: () => stepRally(1),
      }[k];
      if (go && !held) go();
      return !!go || (!!R && /^[wrsaef]$/.test(k));
    }
    function quickStatus() {
      const line = (big, small, cls, btns, ...more) => h('div', {}, h('div', { class: 'status ' + cls }, h('div', {}, h('strong', {}, big), small ? h('span', {}, small) : null), h('div', { class: 'status-btns' }, btns)), more);
      const pick = (fn, now) => h('div', { class: 'quick-won', role: 'group', 'aria-label': 'Which team' }, ['A', 'B'].map((t) => h('button', { type: 'button', class: `btn team-${t}${now === t ? ' on' : ''}`, 'aria-pressed': now === undefined ? null : String(now === t), onclick: blur(() => fn(t)) }, h('i', { class: 'servedot' }), teams[t].name, h('kbd', {}, t === 'A' ? 'Q' : 'W'))));
      const n = R ? pack.rallies.indexOf(R) + 1 : 0;
      if (R && !plain(R)) return line(`Rally ${n}`, `${R.won ? `${VB.points.ending(R).t}. ` : ''}This one has its touches. Change it under Every touch.`, '', [btn('Close', 'Esc', shut, 'primary')]);
      if (R && R.won) return line(`Rally ${n}: who won it?`, `Served at ${ui.clock(R.hits[0].t)}${R.hits[0].guess ? ', a guess' : ''}, over at ${ui.clock(R.till)}.`, '', [btn('Close', 'Esc', shut, 'primary')], pick(winner, R.won),
        h('div', { class: 'chips quick-fix' }, btn('Serve is here', 'T', () => timed('serve')), btn('Ended here', 'E', () => timed('end')), btn('Delete', null, () => removeRally(R))));
      if (R) return line(waiting != null ? 'Who won the rally before that serve?' : 'Who won it?', waiting != null ? 'The new serve is marked already.' : 'Press it as the rally ends. The film plays on.', 'live', [btn('Undo', 'Z', undo)], pick(winner));
      const c = match.ctx;
      if (c.set < match.bestOf && rally.setIsOver(c, match.bestOf)) return line(`Set ${c.set} is over`, `${teams.A.name} ${c.a}, ${teams.B.name} ${c.b}`, 'idle', [btn(`Start set ${c.set + 1}`, 'S', room.nextSet, 'primary')]);
      if (!c.serve) return line('Who serves first?', 'Set both rotations above too, for points by rotation. After that the app keeps track.', 'idle', [], pick((t) => room.setCtx({ serve: t })));
      const who = c.six && c.six[c.serve] && c.six[c.serve][0];
      return line('Press N at the serve', `${teams[c.serve].name} serves${who ? `, #${who}` : ''}. Wrong? Click the other team’s name above.`, 'idle', [btn('Serve', 'N', () => serve(), 'primary')]);
    }
    // Attacks tagged first leave the score at the end of the match. Quick tagging starts at the top of the film again.
    const fresh = () => !pack.rallies.length && (match.ctx.a || match.ctx.b || match.ctx.set > 1);
    const startOver = () => h('p', { class: 'muted small' }, `The score is where the last tagging left it: set ${match.ctx.set}, ${match.ctx.a}–${match.ctx.b}. `, h('button', { type: 'button', class: 'linkbtn', onclick: blur(() => { match.ctx = rally.freshCtx(match.camera); room.saveMatch(); room.paint(); }) }, 'Start from set 1, 0–0'));

    /* ---------- touches ---------- */
    function teamFor(skill, before, g) {
      const l = before[before.length - 1];
      if (!l || skill === g.skill) return g.team;
      if (skill === 'B') return rally.other(l.team);
      if (skill === 'E' || skill === 'A') return l.team;
      return l.skill === 'B' ? l.team : rally.other(l.team);
    }
    function contact(want) {
      if (!room.vid() || !player.ready) return ui.toast('Open a video first.');
      const t = Math.round(room.nowT() * 1000) / 1000;
      const still = player.video.paused;
      if (R && (R.videoId !== room.vid().id || (last() && last().end && t > last().t))) return ui.toast('This rally is finished. Press Esc to close it, then N at the next serve.');
      if (R && R.hits.some((x) => Math.abs(x.t - t) < 0.04)) return ui.toast('There is a touch here already. Play on to the next one.');
      if (R && R.hits.length && t < R.hits[0].t) return ui.toast('That is before the serve of this rally.');
      mark();
      if (!R) begin(t);
      const before = R.hits.filter((x) => x.t <= t);
      const g = chart.guess(R, before);
      const skill = before.length ? want || g.skill : 'S';
      const team = teamFor(skill, before, g);
      const touch = { id: store.uid(), skill, team, t, num: chart.usual(R, skill, team, off(team)) };
      if (still) touch.exact = true;
      if (skill === 'S') setServe(touch);
      chart.add(R, touch);
      cur = R.hits.find((x) => x.id === touch.id); aim = 'spot';
      if (!still) { resume = true; if (needs(touch).length && cfg().pauseOnTag) player.video.pause(); }
      room.showTag();
      ask();
      save();
    }
    // A server usually serves the same way all match.
    function setServe(x) {
      const was = pack.rallies.flatMap((r) => r.hits.slice(0, 1)).filter((y) => y !== x && y.team === x.team && y.num === x.num && y.tempo).pop();
      if (was) x.tempo = was.tempo;
    }

    const spots = () => cfg().chartSpots !== false;
    function needs(x) {
      const all = { S: ['num'], R: ['num', 'grade', 'spot'], E: ['num'], A: ['num', 'type', 'spot', 'shot'], B: ['num'], D: ['num', 'grade', 'spot'], F: ['num', 'grade', 'spot'] }[x.skill].slice();
      if (x.end && (x.skill === 'A' || (x.skill === 'S' && x.end === 'win'))) all.push('land');
      const has = { num: x.num, grade: x.q != null || x.end === 'lose', spot: chart.spotOf(x) || !spots(), type: x.type, shot: x.shot, land: chart.spotOf(x, true) || !spots() };
      return all.filter((k) => !has[k] && !skipped.has(x.id + k));
    }
    function ask() {
      step = (cur && needs(cur)[0]) || null;
      buf = '';
      if (!step && R && last() && last().end && R.won) { if (live || resume) return finish(); }
      room.paint();
      if (!step && resume) { resume = false; player.play(); }
    }
    function skip() { if (cur && step) skipped.add(cur.id + step); ask(); }
    function edit(fn) {
      if (!cur) return;
      mark();
      const was = R.won;
      fn(cur);
      chart.settle(R);
      if (!live && R.won !== was) chart.ripple(pack, R, was, match.ctx);
      ask();
      save();
    }
    const pickNum = async (n) => { await room.onRoster(cur.team, n, cur.skill === 'E' ? 'S' : null); edit((x) => { x.num = n; if (x.skill === 'S') setServe(x); }); };
    function flipTeam() {
      if (!cur) return;
      edit((x) => {
        x.team = rally.other(x.team);
        x.num = null;
        for (const k of ['at', 'to']) x[k] = null;
        if (x.skill === 'S') { R.serve = x.team; if (match.ctx.first && live && !R.a && !R.b) match.ctx.first.serve = x.team; }
        x.num = chart.usual(R, x.skill, x.team, off(x.team));
      });
    }
    function setSkill(k) { edit((x) => { x.skill = k; x.num = x.num || chart.usual(R, k, x.team, off(x.team)); for (const f of ['at', 'to', 'q', 'type', 'shot']) delete x[f]; x.at = x.to = null; }); }
    function removeTouch() {
      if (!cur) return;
      if (R.hits.length === 1) return removeRally(R);
      if (cur === R.hits[0]) return ui.toast('A rally starts with its serve. Delete the rally instead.');
      mark();
      R.hits = R.hits.filter((x) => x !== cur);
      chart.settle(R);
      cur = last(); step = null;
      save(); room.paint();
    }
    function retime() {
      if (!cur) return;
      const i = R.hits.indexOf(cur);
      const t = Math.round(room.nowT() * 1000) / 1000;
      if ((R.hits[i - 1] && t <= R.hits[i - 1].t) || (R.hits[i + 1] && t >= R.hits[i + 1].t)) return ui.toast('That is past the next touch.');
      const still = player.video.paused;
      edit((x) => { x.t = t; if (still) x.exact = true; else delete x.exact; });
      ui.toast(still ? 'Timed to this frame.' : 'Moved. Stop the film on the touch for an exact time.');
    }
    function end(kind) {
      const l = last();
      if (!l || !chart.endings(R)[kind]) return;
      mark();
      const was = R.won;
      cur = l;
      l.end = kind;
      if (kind === 'lose' && 'RD'.includes(l.skill)) delete l.q;
      chart.settle(R);
      if (!live && R.won !== was) chart.ripple(pack, R, was, match.ctx);
      if (!player.video.paused) { resume = true; if (needs(l).length && cfg().pauseOnTag) player.video.pause(); }
      ask();
      save();
    }

    /* ---------- spots, from the film or the court ---------- */
    const landing = () => step === 'land' || (step !== 'spot' && !!cur && 'SA'.includes(cur.skill) && !!cur.end && (cur.skill === 'S' || aim === 'land'));
    function place(seen) { // as seen on screen
      if (!cur) return;
      const p = lens.toAttack(side(cur.team), seen);
      const land = landing();
      edit((x) => chart.setSpot(x, p, land));
    }
    const wantsSpot = () => !!cur && spots() && needs(cur).some((k) => k === 'spot' || k === 'land');

    /* ---------- line-ups ---------- */
    const ctx = () => (R ? { ...seed(), team: R.serve } : null);
    const now = () => (R ? R : match.ctx);
    function setCtx(patch) {
      if (!R) return false;
      mark();
      const { set, a, b, serve, rotA, rotB, six, aSide } = { ...seed(), ...patch };
      if (serve !== R.serve && R.hits[0]) {
        const x = R.hits[0];
        Object.assign(x, { team: serve, num: null });
        R.serve = serve;
        x.num = chart.usual({ ...R, six }, 'S', serve, off(serve));
        if (R.hits.length > 1) ui.toast('Server changed. Check who touched the ball after it.');
      }
      Object.assign(R, { set, a, b, serve, rotA, rotB, six, aSide });
      chart.settle(R);
      save(); room.paint();
      return true;
    }
    // Turning the rotation by hand turns the line-up with it.
    function turned(t, rot) {
      const c = now();
      const k = t === 'A' ? 'rotA' : 'rotB';
      const six = c.six && chart.full(c.six[t]) ? c.six[t] : null;
      const n = (((c[k] - rot) % 6) + 6) % 6; // 2 to 1 is one turn, 1 to 6 as well
      return { [k]: rot, ...(six ? { six: { ...c.six, [t]: chart.turn(six, n) } } : {}) };
    }
    const setSix = (t, six) => {
      const c = now();
      const lead = off(t).s[0];
      const z = chart.zoneOf(six, lead);
      const patch = { six: { A: [], B: [], ...(c.six || {}), [t]: six }, ...(z ? { [t === 'A' ? 'rotA' : 'rotB']: z } : {}) };
      if (!setCtx(patch)) room.setCtx(patch);
    };
    function lineups() {
      const c = now();
      const form = {};
      const col = (t) => {
        const six = (c.six && c.six[t]) || [];
        const box = (z) => (form[t + z] = h('input', { inputmode: 'numeric', maxlength: 2, value: six[z - 1] || '', 'aria-label': `${teams[t].name}, position ${z}` }));
        const cell = (z) => h('label', { class: 'pos' }, h('span', {}, z === 1 ? '1, serves' : String(z)), box(z));
        form['L' + t] = h('input', { inputmode: 'numeric', maxlength: 2, value: lib(t) || '', 'aria-label': `${teams[t].name}, libero` });
        return h('section', { class: 'lineup-form' }, h('h3', {}, teams[t].name), h('div', { class: 'netline' }, 'net'), h('div', { class: 'sixgrid' }, [4, 3, 2, 5, 6, 1].map(cell)), h('label', { class: 'pos libero' }, h('span', {}, 'Libero'), form['L' + t]));
      };
      const { dlg } = ui.modal('Line-ups', h('div', {}, h('p', { class: 'muted' }, 'Who is in each position right now, before the next serve. The app turns them on every side-out. Leave a team blank if you do not know it.'), h('div', { class: 'lineup-cols' }, col('A'), col('B')), h('p', { class: 'form-error', role: 'alert' })), [
        { label: 'Cancel', run() {} },
        { label: 'Save', kind: 'primary', run: async () => {
          const got = {};
          for (const t of ['A', 'B']) {
            const six = [1, 2, 3, 4, 5, 6].map((z) => form[t + z].value.trim().replace(/^0+(?=\d)/, ''));
            const L = form['L' + t].value.trim();
            const bad = six.some(Boolean) && (!chart.full(six) || six.some((n) => !/^\d{1,2}$/.test(n)));
            const why = bad ? `${teams[t].name} needs six different numbers, or none.` : L && (!/^\d{1,2}$/.test(L) || six.includes(L)) ? `The libero of ${teams[t].name} is entered beside the six, not among them.` : '';
            if (why) { dlg.querySelector('.form-error').textContent = why; return false; }
            got[t] = { six: six.some(Boolean) ? six : [], L: L || null };
          }
          for (const t of ['A', 'B']) for (const n of [...got[t].six, got[t].L].filter(Boolean)) await room.onRoster(t, n, n === got[t].L ? 'DS' : null, true);
          match.liberos = { A: got.A.L, B: got.B.L };
          for (const t of ['A', 'B']) setSix(t, got[t].six);
          const f = match.ctx.first;
          if (f && !match.ctx.a && !match.ctx.b) Object.assign(f, { six: JSON.parse(JSON.stringify(match.ctx.six)), rotA: match.ctx.rotA, rotB: match.ctx.rotB });
          save(); room.paint();
          return true;
        } },
      ], { class: 'wide' });
    }
    function sub(e, t, z) {
      const c = now();
      const six = c.six[t];
      const bench = teams[t].roster.filter((p) => !six.includes(p.num) && p.num !== lib(t));
      ui.menu(e.currentTarget, [{ heading: `In for #${six[z - 1]}` }, ...bench.map((p) => ({ label: ['#' + p.num, p.name, p.pos].filter(Boolean).join(' '), run: () => setSix(t, six.map((n, i) => (i === z - 1 ? p.num : n))) })), '-', { label: 'Change the whole line-up', run: lineups }]);
    }

    /* ---------- the panel ---------- */
    const blur = (fn) => (e) => { if (e.detail) e.currentTarget.blur(); fn(e); };
    const btn = (label, key, fn, cls = 'dark') => h('button', { type: 'button', class: 'btn small ' + cls, onclick: blur(fn) }, label, key ? h('kbd', {}, key) : null);
    const chip = (o, on, fn, extra = '') => h('button', { type: 'button', class: `chip ${on ? 'on' : ''} ${extra}`, title: o.name || null, 'aria-pressed': String(!!on), onclick: blur(() => fn(o.id)) }, o.label || o.id, o.key ? h('kbd', {}, o.key.toUpperCase()) : null);
    const group = (id, label, kids) => h('div', { class: `field inline ${step === id ? 'active' : ''}`, role: 'group', 'aria-label': label }, h('span', { class: 'field-label' }, label), h('div', { class: 'chips' }, kids));

    function sides() {
      const c = now();
      return h('div', { class: 'sixes' }, ['A', 'B'].map((t) => {
        const six = (c.six && c.six[t]) || [];
        const rot = t === 'A' ? c.rotA : c.rotB;
        const lead = off(t).s;
        return h('div', { class: 'six team-' + t }, h('div', { class: 'six-head' }, h('span', {}, `${teams[t].name}${rot ? ` · rotation ${rot}` : ''}`), h('button', { type: 'button', class: 'linkbtn', title: 'Turn one position', onclick: blur(() => { const p = turned(t, rally.NEXT_ROT[rot]); if (!setCtx(p)) room.setCtx(p); }) }, 'Turn')),
          chart.full(six) ? h('div', { class: 'sixgrid' }, [4, 3, 2, 5, 6, 1].map((z) => h('button', { type: 'button', class: (lead.includes(six[z - 1]) ? 'setter ' : '') + (z === 1 && c.serve === t ? 'serves' : ''), title: `Position ${z}. Click to sub`, onclick: (e) => sub(e, t, z) }, six[z - 1])))
            : h('button', { type: 'button', class: 'btn dark small', onclick: lineups }, 'Set line-up'));
      }));
    }

    function status() {
      const line = (big, small, cls, ...btns) => h('div', { class: 'status ' + cls }, h('div', {}, h('strong', {}, big), small ? h('span', {}, small) : null), h('div', { class: 'status-btns' }, btns));
      const where = player.floor.ready ? 'on the film or the court below' : 'on the court below';
      if (!R) {
        const c = match.ctx;
        const t = c.serve || 'A';
        const who = c.six && c.six[t] && c.six[t][0];
        const over = c.set < match.bestOf && rally.setIsOver(c, match.bestOf);
        return line('Press N at the serve', over ? `Set ${c.set} is over.` : c.serve ? `${teams[t].name} serves${who ? `, #${who}` : ''}.` : 'Then one key at every touch.', 'idle', over ? btn(`Start set ${c.set + 1}`, 'S', room.nextSet, 'primary') : btn('Serve', 'N', () => contact(), 'primary'));
      }
      if (step) {
        const q = step === 'num' ? WHO[cur.skill] : step === 'grade' ? `How good was the ${NAME[cur.skill]}? 3 is perfect` : step === 'type' ? 'What was the set?' : step === 'shot' ? 'What was the shot?' : step === 'land' ? 'Where did it land?' : cur.skill === 'A' ? 'Where was the hitter?' : 'Where was it played?';
        const hint = step === 'num' ? 'Click a number or type it.' : step === 'land' ? `Click ${where}.` : step === 'spot' ? `Click ${cur.skill === 'A' ? 'the floor under them, ' : ''}${where}.` : `${teams[cur.team].name}${cur.num ? ` #${cur.num}` : ''}`;
        return line(q, hint, 'live', btn('Skip', 'Enter', skip), btn('Undo', 'Z', undo));
      }
      if (R.won && !live && !R.quick) return line(`Rally ${pack.rallies.indexOf(R) + 1}`, `${VB.points.ending(R).t}. Click a touch to change it.`, '', btn('Delete', null, () => removeRally(R)), btn('Close', 'Esc', shut, 'primary'));
      const g = chart.guess(R);
      const E = chart.endings(R);
      const l = last();
      const more = l.skill === 'A' ? [btn('Block touch', 'B', () => contact('B'))] : l.skill === 'E' || l.skill === 'B' ? [] : [btn('Hit', 'H', () => contact('A'))];
      return h('div', {}, line(`Next: ${NAME[g.skill]} by ${teams[g.team].name}`, R.quick ? `Point ${teams[R.won].name}, tagged quickly. Add each touch with N, then say how it ended.` : 'Press N when it happens, or say how the rally ended.', 'live', btn('Touch', 'N', () => contact(), 'primary'), more),
        h('div', { class: 'chips endings' }, E.win ? btn(E.win, 'K', () => end('win')) : null, E.lose ? btn(E.lose, 'E', () => end('lose')) : null, btn('Undo', 'Z', undo)));
    }

    const strip = () => (R ? h('ol', { class: 'touches' }, R.hits.map((x) => h('li', {}, h('button', { type: 'button', class: `team-${x.team} ${x === cur ? 'on' : ''}`, 'aria-pressed': String(x === cur), title: `${teams[x.team].name}, ${ui.clock(x.t)}${x.exact ? ', timed to the frame' : ''}`, onclick: blur(() => { step = null; aim = 'spot'; if (x === cur && !R.won) return room.paint(); cur = x; room.paint(); room.jump(R.videoId, x.t); }) },
      h('span', {}, chart.SKILLS.find((k) => k.id === x.skill).label), h('b', {}, x.num ? '#' + x.num : '–'), x.q != null ? h('i', {}, String(x.q)) : x.type ? h('i', {}, x.type) : null)))) : null);

    function fields() {
      if (!R || !cur) return null;
      const x = cur;
      const order = chart.choices(R, x.skill, x.team, { roster: teams[x.team].roster, libero: lib(x.team), off: off(x.team) });
      const nums = x.num && !order.includes(x.num) ? [x.num, ...order] : order;
      const nm = (n) => { const p = teams[x.team].roster.find((y) => y.num === n) || {}; return [p.name, p.pos].filter(Boolean).join(', ') || null; };
      return h('div', { class: 'fields' },
        group('', 'Touch', [...chart.SKILLS.filter((k) => (k.id === 'S') === (x === R.hits[0])).map((k) => chip(k, x.skill === k.id, (v) => v !== x.skill && setSkill(v))), h('span', { class: 'gap' }), chip({ id: '', label: teams[x.team].name, key: 'A', name: 'Switch to the other team' }, false, flipTeam, 'team-' + x.team)]),
        group('num', 'Who', [step === 'num' ? h('span', { class: 'numbuf' }, '#' + (buf || ' ')) : null, ...nums.map((n) => chip({ id: n, label: n, name: nm(n) }, x.num === n, pickNum, 'num'))]),
        h('div', { class: match.camera === 'side' ? '' : 'chartgrid' }, courtBox(), h('div', { class: 'tags' }, details(x))));
    }
    function details(x) {
      return [
        x.skill === 'S' ? group('', 'Serve', chart.SERVES.map((k) => chip({ id: k.id, label: k.label }, x.tempo === k.id, (v) => edit((y) => { y.tempo = y.tempo === v ? null : v; })))) : null,
        'RDF'.includes(x.skill) && x.end !== 'lose' ? group('grade', 'How good', VB.PASSES.slice().reverse().map((q) => chip({ ...q, key: null }, x.q === q.id, (v) => edit((y) => { y.q = v; })))) : null,
        x.skill === 'E' ? group('', 'Middle ran', VB.middle.ROUTES.map((k) => chip({ id: k.id, label: k.tag, name: k.label }, x.code === k.id, (v) => edit((y) => { if (y.code === v) delete y.code; else y.code = v; })))) : null,
        x.skill === 'A' ? group('type', 'Set', cfg().setTypes.map((k) => chip(k, x.type === k.id, (v) => edit((y) => { y.type = v; })))) : null,
        x.skill === 'A' ? group('shot', 'Shot', VB.SHOTS.filter((k) => !k.fromFile).map((k) => chip(k, x.shot === k.id, (v) => edit((y) => { y.shot = v; })))) : null,
        h('div', { class: 'touch-time' }, h('span', { class: 'muted small' }, `${ui.clock(x.t)}${x.exact ? ', timed to the frame' : ''}`), h('div', { class: 'chips' }, btn('Time it here', 'T', retime), x === R.hits[0] ? null : btn('Delete touch', null, removeTouch)))];
    }

    function courtBox() {
      const flat = match.camera === 'side';
      const ref = flat ? 'left' : 'near';
      const ct = VB.court.make({ dir: VB.geo.DIR[ref], px: flat ? 350 : 168, view: { x0: -1.6, x1: 10.6, y0: -10.6, y1: 10.6 }, label: 'Where each touch was' });
      ct.svg.classList.add('trace');
      const put = (t, p) => ct.at(lens.toAttack(ref, lens.fromAttack(side(t), p)));
      const pts = R.hits.flatMap((x) => { const p = chart.spotOf(x); const q = x === last() && chart.spotOf(x, true); return [p && { x, at: put(x.team, p) }, q && { x, at: put(x.team, q), end: true }]; }).filter(Boolean);
      pts.forEach((p, i) => { if (i) ct.svg.append(s('path', { d: `M${pts[i - 1].at.join(' ')}L${p.at.join(' ')}`, class: 'rt-run' })); });
      for (const p of pts) ct.svg.append(p.end ? VB.court.landMark(p.at, p.x.end === 'win' ? 'kill' : 'error', 5) : s('g', { class: `tch team-${p.x.team} ${p.x === cur ? 'on' : ''}` }, s('circle', { cx: p.at[0], cy: p.at[1], r: 8.5 }), s('text', { x: p.at[0], y: p.at[1] + 3.6 }, p.x.num || '?')));
      const canClick = cur.skill !== 'S' || cur.end;
      if (canClick) ct.svg.addEventListener('pointerdown', (e) => { e.preventDefault(); if (document.activeElement) document.activeElement.blur(); place(lens.fromAttack(ref, ct.toCourt(e))); });
      const both = cur.skill === 'A' && cur.end && step !== 'spot' && step !== 'land';
      return h('div', { class: 'courtbox' + (step === 'spot' || step === 'land' ? ' active' : '') }, ct.svg, h('div', { class: 'court-hint' },
        h('span', {}, !canClick ? 'A serve comes down where it is passed.' : landing() ? 'Click where it landed.' : cur.skill === 'A' ? 'Click the floor under the hitter.' : 'Click where it was played.'),
        both ? h('span', {}, chip({ id: 'spot', label: 'Hitter' }, aim === 'spot', (v) => { aim = v; room.paint(); }), chip({ id: 'land', label: 'Landing' }, aim === 'land', (v) => { aim = v; room.paint(); })) : null));
    }

    const options = () => h('label', { class: 'switchline' }, h('input', { type: 'checkbox', checked: spots(), onchange: async (e) => { await store.saveSettings({ chartSpots: e.target.checked }); e.target.blur(); if (step) ask(); else room.paint(); } }), 'Ask where each touch was (heatmaps and 3D use it)');

    function panel() {
      if (quick()) {
        player.floor.want(null);
        return [room.scoreRow(), sides(), quickStatus(), !R && fresh() ? startOver() : null, !R && !pack.rallies.length && VB.scan.can(match) ? h('p', { class: 'muted small' }, 'Broadcast film with the score on screen? ', h('button', { type: 'button', class: 'linkbtn', onclick: () => { player.video.pause(); VB.scan.open(match, { video: room.vid() }); } }, 'Read the scoreboard'), '.') : null,
          !R && !pack.rallies.length ? h('p', { class: 'muted small' }, 'Two keys a rally: N as the ball is served, then Q or W for the team that won it. That fills in film without dead time, points by rotation, scoring runs and what decided the match. You can add the touches of any rally later, under Every touch.') : null];
      }
      player.floor.want(wantsSpot() ? place : null);
      return [room.scoreRow(), sides(), status(), strip(), fields(), !R ? options() : null,
        !R && !pack.rallies.length ? h('p', { class: 'muted small' }, 'Every touch you chart fills the rotation, serve, pass, block and dig pages, and the 3D view. Set the line-ups first and the app fills in the server and the setter for you.') : null];
    }

    /* ---------- the list of rallies ---------- */
    const COLS = ['#', 'Time', 'Set', 'Score', 'Serve', 'Touches', 'How it ended', 'Point'];
    const QUICK = ['#', 'Time', 'Length', 'Set', 'Score', 'Serve', 'Rotations', 'Point'];
    function table() {
      const short = quick();
      const words = (r) => r.hits.map((x) => h('span', { class: 'team-' + x.team }, `${NAME[x.skill][0].toUpperCase()}${NAME[x.skill].slice(1)} ${x.num ? '#' + x.num : '–'}`));
      // Whoever wins a rally serves the next one, so a mismatch means one of the two is wrong.
      const odd = (r, i) => { const n = pack.rallies[i + 1]; return !!r.won && !!n && n.set === r.set && n.serve !== r.won; };
      const rows = pack.rallies.map((r, i) => h('tr', { class: r === R ? 'on' : '', tabindex: 0, 'data-rally': r.id, onclick: () => openRally(r), onkeydown: (e) => { if (e.key === 'Enter') { e.stopPropagation(); openRally(r); } } },
        [i + 1, h('span', { title: r.hits[0] && r.hits[0].guess ? 'The serve was not marked, so this is a guess' : null }, ui.clock(r.hits[0] ? r.hits[0].t : 0), r.hits[0] && r.hits[0].guess ? ' ?' : ''), short ? (r.won ? `${Math.round(endOf(r) - r.hits[0].t)} s` : '·') : null, r.set, `${r.a}–${r.b}`, h('span', { class: 'team-' + r.serve }, teams[r.serve].name),
          ...(short ? [h('span', {}, h('span', { class: 'team-A' }, r.rotA || '–'), ' · ', h('span', { class: 'team-B' }, r.rotB || '–'))] : [h('span', { class: 'rally-words' }, r.quick && r.hits.length === 1 ? 'Not tagged' : words(r)), r.won ? VB.points.ending(r).t : 'Not finished']), r.won ? h('span', { class: 'team-' + r.won, title: odd(r, i) ? 'The other team serves the next rally. Check who won this one.' : null }, teams[r.won].name, odd(r, i) ? h('b', { class: 'check' }, ' check') : null) : short ? 'Not finished' : '·'].filter((c) => c != null).map((c) => h('td', {}, c))));
      return { cols: short ? QUICK : COLS, title: `${pack.rallies.length} ${pack.rallies.length === 1 ? 'rally' : 'rallies'}`, rows, empty: 'No rallies yet. Play the film and press N when the ball is served.' };
    }
    function stepRally(d) {
      const L = pack.rallies;
      if (!L.length) return false;
      const i = R ? L.indexOf(R) + d : d > 0 ? L.findIndex((r) => after(r, room.videoIx(), room.nowT())) : L.filter((r) => !after(r, room.videoIx(), room.nowT())).length - 1;
      if (!L[i]) return false;
      openRally(L[i]);
      return true;
    }

    /* ---------- keys. True when the key meant something here ---------- */
    function key(k, e) {
      if (quick()) return quickKey(k, e);
      if (step) {
        if (k === 'Enter') { if (step === 'num' && buf) pickNum(buf); else skip(); return true; }
        if (k === 'Backspace') { if (buf) { buf = buf.slice(0, -1); room.paint(); } else undo(); return true; }
        if (k === 'Escape') { needs(cur).forEach((x) => skipped.add(cur.id + x)); ask(); return true; }
        if (step === 'num' && /^\d$/.test(k)) {
          buf = (buf + k).slice(0, 2);
          const all = chart.choices(R, cur.skill, cur.team, { roster: teams[cur.team].roster, libero: lib(cur.team), off: off(cur.team) });
          if (buf.length === 2 || (all.includes(buf) && !all.some((n) => n !== buf && n.startsWith(buf)))) pickNum(buf); else room.paint();
          return true;
        }
        const list = { grade: VB.PASSES, type: cfg().setTypes, shot: VB.SHOTS }[step];
        const hit = list && list.find((o) => o.key === k);
        if (hit) { const f = { grade: 'q', type: 'type', shot: 'shot' }[step]; edit((x) => { x[f] = hit.id; }); return true; }
        if (step === 'type' && !'knez'.includes(k)) return false;
      }
      if (R) {
        const go = { n: () => contact(), k: () => end('win'), e: () => end('lose'), z: undo, a: flipTeam, t: retime, Escape: shut, Backspace: undo, Delete: removeTouch, ArrowUp: () => stepRally(-1), ArrowDown: () => stepRally(1) }[k]
          || (k === 'Enter' && !R.won ? () => contact() : KEY[k] && (() => contact(KEY[k])));
        if (go) go();
        return !!go || /^[qwrs]$/.test(k);
      }
      const go = { n: () => contact(), Enter: () => contact(), z: undo, ArrowUp: () => stepRally(-1), ArrowDown: () => stepRally(1), l: lineups }[k];
      if (go && !(e && e.repeat)) go();
      return !!go;
    }

    /* The coach changed a charted attack in the list of attacks: an approach, or what kind of set or shot it was. */
    function fromAttack(a, patch) {
      const r = pack.rallies[a.rally[0]];
      const x = r && r.hits[a.rally[1]];
      if (!x) return;
      for (const k of ['type', 'shot']) if (k in patch) x[k] = a[k];
      const c = VB.geo.contactOf(a);
      if (c) x.at = c.slice();
      if (a.land && x.end) x.to = a.land.slice();
      chart.settle(r);
      save();
    }
    // Film and tags were lined up again: whole rallies on this film move, from the one that holds this moment on.
    const from = (videoId, t) => pack.rallies.filter((r) => r.videoId === videoId && r.hits.length && r.hits[r.hits.length - 1].t >= t);
    function shift(rallies, by) {
      for (const r of rallies) { for (const x of r.hits) x.t = Math.round((x.t + by) * 1000) / 1000; if (r.till) r.till = Math.round((r.till + by) * 1000) / 1000; }
      save();
    }
    const ticks = () => pack.rallies.flatMap((r) => (r.videoId === (room.vid() || {}).id ? [...r.hits.map((x) => ({ t: x.t, cls: x.team === 'A' ? 'a' : 'b' })), ...(r.quick ? [{ t: r.till, cls: r.won === 'A' ? 'a' : 'b' }] : [])] : []));

    return {
      panel, table, key, contact, stepRally, ctx, setCtx, turned, lineups, fromAttack, from, shift, ticks, undo,
      openAttack: (a) => { const r = pack.rallies[a.rally[0]]; if (r) openRally(r, r.hits[a.rally[1]]); },
      leave: () => { player.floor.want(null); waiting = null; if (R) { R = null; cur = null; step = null; live = false; resume = false; save(); } },
      get rally() { return R; },
      get asking() { return !!step; },
      get count() { return pack.rallies.length; },
    };
  };
})();
