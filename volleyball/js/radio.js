/*
 * The radio call over film and 3D: a voice reads what js/core/radio.js wrote, or the words show on the picture, or both.
 * The voice is the app's own (js/voice.js) or one that is kept on this computer. Others would send the players' names over the internet.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const R = VB.radio;
  const SPEEDS = [{ value: 1.1, label: 'Calm' }, { value: 1.3, label: 'Quick' }, { value: 1.5, label: 'Very quick' }];
  const synth = window.speechSynthesis || null;

  const cfg = () => ({ voice: false, words: false, name: '', speed: 1.3, ...(store.kv.radio || {}) });
  const heard = new Set(); // told when a setting changes
  async function save(patch) { const was = store.setKV('radio', { ...cfg(), ...patch }); heard.forEach((fn) => fn()); await was; }
  const on = () => { const c = cfg(); return c.voice || c.words; };

  /* ---------- the voice ---------- */
  const V = VB.voice;
  const voices = () => (synth ? synth.getVoices().filter((v) => v.localService && /^en\b/i.test(v.lang)) : []);
  const own = () => (V.has() && !V.broken ? V.VOICES.map((v) => ({ voiceURI: 'own:' + v.id, name: v.name, own: true })) : []);
  function chosen() {
    const [mine, all] = [own(), voices()];
    const name = cfg().name;
    return [...mine, ...all].find((v) => v.voiceURI === name) || mine[0] || all.find((v) => v.default) || all.find((v) => /^en[-_]US/i.test(v.lang)) || all[0] || null;
  }
  if (synth) synth.addEventListener?.('voiceschanged', () => heard.forEach((fn) => fn()));

  let learned = {}; // characters a second at speed 1, by voice, from what it has said so far
  const pace = () => { const c = cfg(); const v = c.voice && chosen(); return v && !v.own ? (learned[v.voiceURI] || R.PACE / 1.3) * c.speed : R.PACE; };
  /* What the planner needs to know about the voice: how long it takes for a line. */
  const timing = () => { const c = cfg(); const v = c.voice && chosen(); return v && v.own ? { takes: V.secs } : { pace: pace() }; };
  let mouth = null; // { owner, text, kind, started, stop } while something is being said
  let next = null; // one line that waits for the mouth to be free
  const line = (x) => ({ text: x.text, kind: x.kind });
  let hushed = -1e9; // when it was last cut short
  const quiet = (owner) => { if (owner && mouth && mouth.owner !== owner) return; next = null; if (mouth) { const m = mouth; mouth = null; m.done(); m.stop(); hushed = performance.now(); } };
  /* Says a line, or lets it wait for the one before. False when it will not be heard: the app's own voice has not made it yet. */
  function speak(text, { owner, kind, duck }) {
    const v = chosen();
    if (!v || (v.own && !V.ready({ text, kind }))) return false;
    if (mouth) {
      // The end of a rally is worth cutting in for. Anything else waits a moment or is dropped.
      if (kind === 'end' && mouth.kind !== 'end') quiet(); else { next = { text, o: { owner, kind, duck }, by: performance.now() + 700 }; return true; }
    }
    const m = { owner, text, kind, started: 0, stop() {}, done() { clearTimeout(m.late); if (duck) duck(false); } };
    const finish = () => {
      if (mouth !== m) return;
      mouth = null; m.done();
      const w = next; next = null;
      if (w && performance.now() < w.by) speak(w.text, w.o);
    };
    mouth = m;
    if (duck) duck(true);
    if (v.own) { m.stop = V.play({ text, kind }, finish); return true; }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v; u.lang = v.lang; u.rate = cfg().speed;
    m.stop = () => synth.cancel();
    u.onstart = () => { m.started = performance.now(); };
    u.onend = () => {
      const took = (performance.now() - m.started) / 1000;
      if (mouth === m && m.started && took > 0.2 && text.length > 7) { const now = text.length / took / u.rate; const was = learned[v.voiceURI]; learned[v.voiceURI] = Math.max(6, Math.min(22, was ? was * 0.8 + now * 0.2 : (now + R.PACE / 1.3) / 2)); }
      finish();
    };
    u.onerror = finish;
    m.late = setTimeout(finish, (R.secs(text, pace()) * 2 + 1.5) * 1000); // some voices never say that they are done
    // Some browsers lose a line that comes right after one was cut short.
    const gap = 50 - (performance.now() - hushed);
    if (gap > 0) setTimeout(() => { if (mouth === m) synth.speak(u); }, gap); else synth.speak(u);
    return true;
  }

  /*
   * One picture that is being called. show(text): puts words on it, '' takes them away. duck(on): turns its own sound down while the voice speaks.
   * Call `at` on every frame: list() gives the rallies (see core/radio.js track), key changes when they do, t and rate are the clock.
   * later(): plans of what is probably watched after this, so that the app's own voice can make those lines in good time.
   */
  function channel({ show, duck, later = () => [] }) {
    const me = {};
    let plan = [];
    let key = null;
    let was = null;
    let off = null; // when the words go away
    const clear = () => { if (off != null) { off = null; show(''); } };
    function at({ key: k, list, t, playing, rate, until = Infinity }) {
      const c0 = cfg();
      if (!on()) { if (key != null) { key = null; quiet(me); clear(); V.want(me, null); } return; }
      if (!playing) { if (was != null) { was = null; if (!mouth || !['end', 'score'].includes(mouth.kind)) quiet(me); } return; } // the words stay while the picture stands still, and a rally's ending is said to its end
      const v = c0.voice ? chosen() : null;
      const now = `${k}|${rate}|${until}|${v ? v.voiceURI + c0.speed : ''}`;
      const jumped = was == null || t < was - 0.02 || t - was > 0.6 * Math.max(1, rate);
      if (now !== key || jumped) {
        if (jumped && was != null && !(mouth && mouth.kind === 'end')) quiet(me);
        if (jumped) clear();
        key = now;
        plan = R.track(list(), { rate, ...timing(), from: t, until });
        was = t - 1e-3;
        if (v && v.own) V.want(me, [...plan.slice(0, 80), ...later()].map(line)); else V.want(me, null);
      }
      for (const x of plan) {
        if (x.at <= was || x.at > t) continue;
        // A line the voice has not made in time shows as words instead.
        const said = v && speak(x.text, { owner: me, kind: x.kind, duck });
        if (c0.words || !said) { show(x.text[0].toUpperCase() + x.text.slice(1)); off = Math.max(x.end + 0.5 * rate, x.at + 1.6 * rate); }
      }
      if (off != null && t > off) clear();
      was = t;
    }
    return { at, stop() { was = null; key = null; quiet(me); clear(); V.want(me, null); }, get plan() { return plan; } };
  }

  /* ---------- what is on a film ---------- */
  const teamsOf = (m) => [store.data.teams.get(m.teamA), store.data.teams.get(m.teamB)];
  const who = (m) => R.cast(...teamsOf(m));
  function scripts(match) {
    const types = store.settings().setTypes;
    const attacks = store.attacksOf(match.id);
    const found = new Map(attacks.filter((a) => a.rally).map((a) => [a.rally.join(':'), a]));
    const names = who(match);
    const { rallies } = store.ralliesOf(match.id) || { rallies: [] };
    const target = (set) => VB.rally.setTarget(set, match.bestOf);
    return { names, types, attacks, of(rally, ri) {
      const at = (hi) => found.get(`${ri}:${hi}`) || {};
      return R.script(rally, names, { types, typeOf: (hi) => at(hi).type, shotOf: (hi) => at(hi).shot, ...R.around(rallies, ri, { target, bestOf: match.bestOf || 5 }) });
    } };
  }
  /* The rallies of one film, or its swings when only those are tagged. */
  function onFilm(match, videoId) {
    const S = scripts(match);
    const pack = store.ralliesOf(match.id);
    if (!pack || !pack.rallies.length) return S.attacks.filter((a) => a.videoId === videoId).sort((p, q) => p.t - q.t).map((a) => ({ key: a.id, times: [a.t], lines: R.swing(a, S.names, S.types) }));
    const out = [];
    for (const r of VB.touches.list(match, pack, S.attacks)) {
      if (r.a.videoId !== videoId) continue;
      let now = out[out.length - 1];
      if (!now || now.key !== r.ri) out.push((now = { key: r.ri, times: [], lines: S.of(r.R, r.ri) }));
      now.times[r.hi] = r.a.t;
    }
    out.forEach((r) => { for (let i = 0; i < r.times.length; i++) if (r.times[i] === undefined) r.times[i] = null; });
    return out.sort((p, q) => p.times[0] - q.times[0]);
  }

  /* The call on one player: its button, and the words over its picture. */
  function forPlayer(player) {
    const line = h('div', { class: 'radio-line', hidden: true, 'aria-hidden': 'true' });
    player.stage.append(line);
    const button = h('button', { type: 'button', class: 'btn dark icon-only radio-btn', 'aria-haspopup': 'menu', 'aria-label': 'Radio call', title: 'Radio call', onclick: (e) => { if (player.at) menu(e.currentTarget, player.at.match); else ui.toast('Open the film first.'); if (e.detail) button.blur(); } }, ui.icon('radio'));
    // The app's own voice makes the lines of the next clips, and then those of the whole film while it is open.
    const later = () => {
      const o = { rate: player.video.playbackRate, ...timing() };
      V.want(line, R.track(got.list, o).map((x) => ({ text: x.text, kind: x.kind })), 2);
      return (player.coming ? player.coming() : []).flatMap((c) => R.track(c.match === got.match && c.video.id === got.id ? got.list : onFilm(c.match, c.video.id), { ...o, from: c.start, until: c.end + 0.15 }));
    };
    const ch = channel({ show(text) { line.textContent = text; line.hidden = !text; }, duck(quieter) { player.video.volume = quieter ? 0.3 : 1; }, later });
    let got = null; // { match, id, list }, read again each time the film starts
    const list = () => got.list;
    const tick = () => {
      const pane = player.angle && player.angle.view === 'second' ? player.screens.querySelector('.pane2 .stage') : null;
      if (line.parentNode !== (pane || player.stage)) (pane || player.stage).append(line);
      const now = player.at;
      if (!now || !player.ready) return;
      const v = player.video;
      const playing = !v.paused && !v.seeking;
      if (on() && playing && (!got || got.match !== now.match || got.id !== now.video.id)) got = { match: now.match, id: now.video.id, list: onFilm(now.match, now.video.id) };
      if (got || !on()) ch.at({ key: `${now.match.id}|${now.video.id}`, list, t: v.currentTime, playing, rate: v.playbackRate, until: player.clip ? player.clip.end + 0.15 : Infinity });
    };
    const fresh = () => { got = null; if (!on()) V.want(line, null); };
    player.video.addEventListener('play', fresh);
    player.video.addEventListener('pause', tick);
    player.watch(tick);
    const paint = () => { button.setAttribute('aria-pressed', String(on())); if (!on()) ch.stop(); };
    heard.add(paint);
    paint();
    return { button, line, stop: () => ch.stop(), destroy() { heard.delete(paint); ch.stop(); V.want(line, null); player.video.volume = 1; }, get plan() { return ch.plan; } };
  }

  /* The call in the 3D view, which sends its clock and the time of each touch. places: the rally in the pack behind each one it has. */
  function for3d(match, places, post) {
    const ch = channel({ show: (text) => post({ say: text }) });
    const pack = store.ralliesOf(match.id);
    let S = null;
    let now = null;
    const mode = () => { const c = cfg(); return c.voice && c.words ? 'both' : c.voice ? 'voice' : c.words ? 'words' : 'off'; };
    const tell = () => { S = null; if (!on()) ch.stop(); post({ radio: mode() }); };
    heard.add(tell);
    return { mode, destroy() { heard.delete(tell); ch.stop(); }, hear(d) {
      if (d.do === 'touches') { const times = []; for (const [i, t] of d.times) times[i] = t; now = { index: d.index, ri: places[d.index], times: Array.from(times, (t) => (t === undefined ? null : t)), to: d.to }; }
      if (d.do === 'clock' && now && d.index === now.index) {
        const at = now;
        ch.at({ key: at.index, list: () => { S = S || scripts(match); return [{ key: at.ri, times: at.times, lines: S.of(pack.rallies[at.ri], at.ri) }]; }, t: d.t, playing: d.playing, rate: d.rate, until: at.to + 1.2 });
      }
      if (d.do === 'radio') { if (d.want === 'setup') dialog(match); else turn({ voice: ['both', 'voice'].includes(d.want), words: ['both', 'words'].includes(d.want) }); }
    } };
  }

  /* ---------- choices ---------- */
  const NONE = 'This browser has no English voice stored on this computer. The words on screen still work.';
  function turn(patch, match) {
    if (patch.voice && !chosen()) { ui.toast(NONE, match && !V.has() ? { label: 'Get a voice', run: () => dialog(match) } : null); patch = { ...patch, voice: false }; }
    else if (patch.voice && !V.has() && !V.getting && match) ui.toast('This is a voice of your computer. The app has a better one.', { label: 'See it', run: () => dialog(match) });
    save(patch);
  }
  function menu(anchor, match) {
    const c = cfg();
    ui.menu(anchor, [{ heading: 'Radio call, from the tags' }, { label: 'Say it out loud', checked: c.voice, run: () => turn({ voice: !c.voice }, match) }, { label: 'Show the words', checked: c.words, run: () => turn({ words: !c.words }) }, '-', { label: 'Voice and names', run: () => dialog(match) }]);
  }

  /* The app's own voice: getting it, and what to do when the internet says no. */
  const WHY = { size: 'That is not the right file, or only a part of it arrived.', sum: 'The file arrived damaged.' };
  function offer(changed) {
    const root = h('div', { class: 'radio-own' });
    let error = '';
    const got = async (work) => {
      error = '';
      try { await work(); await save({ name: 'own:' + V.VOICES[0].id, voice: true }); if (root.isConnected) changed(); else ui.toast('The radio voice is ready.'); }
      catch (e) { if (e.name !== 'AbortError') error = WHY[e.message] || 'The download did not work.'; if (root.isConnected) paint(); else if (error) ui.toast(`${error} The radio voice is not here yet.`); }
    };
    const get = () => { got(() => V.fetch((part) => { const b = root.querySelector('progress'); if (b) { b.value = part; root.querySelector('.radio-part').textContent = `${Math.round(part * 100)}%`; } })); paint(); };
    const file = async () => { const [f] = await ui.pickFile('.onnx', false); if (f) got(() => V.take(f)); };
    function paint() {
      ui.swap(root, h('h3', {}, 'A better voice'),
        V.getting ? [h('p', {}, 'Getting the voice. You can close this and carry on.'), h('div', { class: 'radio-get' }, h('progress', { max: 1, value: V.getting.part, 'aria-label': 'Download' }), h('b', { class: 'radio-part' }, `${Math.round(V.getting.part * 100)}%`), h('button', { type: 'button', class: 'btn quiet', onclick: () => V.stop() }, 'Stop'))]
          : [h('p', {}, 'The app can speak with its own voice, built from recorded speech by a voice model. It is 92 MB, comes once from huggingface.co, where its makers keep it, and then works without the internet. No line and no name is sent anywhere.'),
            h('button', { type: 'button', class: 'btn primary', onclick: get }, error ? 'Try again' : 'Get the voice (92 MB)'),
            error ? h('p', { class: 'radio-none', role: 'alert' }, `${error} You can also `, h('a', { href: V.MODEL.url, target: '_blank', rel: 'noopener noreferrer' }, 'download the file yourself'), ' and ', h('button', { type: 'button', class: 'linkish', onclick: file }, 'choose it here'), '.') : null]);
    }
    paint();
    return root;
  }
  /* How much of this match the voice has made, and a button to make the rest now. */
  function ahead(match) {
    const root = h('div', {});
    const lines = match.videos.flatMap((v) => R.track(onFilm(match, v.id), timing()).map(line));
    const paint = () => {
      const p = V.progress(lines);
      const going = making === match.id && p.done < p.all;
      const mins = going ? Math.ceil(V.left(p.all - p.done) / 60) : 0;
      ui.swap(root, h('span', {}, p.done >= p.all ? `All ${p.all} lines are ready` : `${p.done} of ${p.all} lines are ready${mins ? `, about ${mins === 1 ? 'a minute' : `${mins} minutes`} left` : ''}`), p.done >= p.all ? null
        : h('button', { type: 'button', class: 'btn', onclick: () => { making = going ? null : match.id; V.want('match', going ? null : lines, 2); paint(); } }, going ? 'Stop' : 'Make them all now'));
    };
    V.look(lines).then(paint);
    paint();
    V.heard.add(paint);
    return { root, lines: lines.length, end: () => V.heard.delete(paint) };
  }
  let making = null; // the match whose lines are being made in the background

  function dialog(match) {
    quiet();
    const teams = teamsOf(match);
    let open = null;
    let made = null;
    // The app's own voice makes a line first, which takes a moment.
    async function say(text, kind = 'name', b = null) {
      const v = chosen();
      if (!v) return ui.toast(NONE);
      quiet();
      const l = { text, kind };
      if (v.own && !V.ready(l)) {
        if (b) b.classList.add('making');
        V.want('try', [l], 0);
        await new Promise((ok) => { const look = () => { if (V.ready(l) || V.failed(l) || !open.dlg.isConnected) { V.heard.delete(look); ok(); } }; V.heard.add(look); });
        if (b) b.classList.remove('making');
        if (!open.dlg.isConnected) return null;
      }
      return setTimeout(() => speak(text, { owner: 'try', kind }), 60);
    }
    const again = () => { open.close(); dialog(match); };
    const row = (label, ...kids) => h('div', { class: 'radio-set' }, h('span', {}, label), h('div', {}, kids));
    const speed = h('div', {});
    const paintSpeed = () => ui.swap(speed, ui.segmented(SPEEDS, cfg().speed, (v) => { save({ speed: v }); paintSpeed(); }, 'How fast'));
    paintSpeed();
    const names = (team) => {
      const input = (x, was, label, put) => h('input', { type: 'text', value: x.say || '', placeholder: was, 'aria-label': label, maxlength: 40, autocomplete: 'off', onchange: (e) => { put(e.target.value.trim()); store.put('teams', team); } });
      const keep = (x) => (v) => { if (v) x.say = v; else delete x.say; };
      const hear = (label, text) => h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `Hear ${label}`, title: 'Hear it', onclick: (e) => say(text(), 'name', e.currentTarget) }, ui.icon('play', 14));
      const roster = team.roster.slice().sort((a, b) => a.num - b.num);
      return h('div', {}, h('h3', {}, team.name), h('div', { class: 'radio-names' },
        [h('b', {}, 'Team'), input(team, team.name, `How ${team.name} sounds`, keep(team)), hear(team.name, () => team.say || team.name)],
        roster.map((p) => [h('b', {}, `#${p.num}`), input(p, R.spoken({ ...p, say: '' }, p.num), `How #${p.num} ${p.name || ''} sounds`, keep(p)), hear(`#${p.num}`, () => R.spoken(p, p.num))])));
    };
    const [mine, theirs] = [own(), voices()];
    const all = [...mine, ...theirs];
    const opt = (v) => ({ value: v.voiceURI, label: v.name });
    const list = mine.length && theirs.length ? [{ label: 'The app’s own', options: mine.map(opt) }, { label: 'Of this computer', options: theirs.map(opt) }] : all.map(opt);
    const t = who(match).name;
    const pick = (v) => { save({ name: v }); paintMade(); };
    const madeRow = h('div', {});
    const paintMade = () => { if (made) made.end(); const v = chosen(); made = v && v.own ? ahead(match) : null; ui.swap(madeRow, made && made.lines ? row('This match', made.root) : null); };
    open = ui.modal('Radio call: voice and names', [
      h('p', {}, 'A computer voice reads what is tagged: who served, passed, set, hit and dug, how the rally ended, and the score. It does not watch the picture, so a wrong tag is called wrong too.'),
      V.has() ? (V.broken ? h('p', { class: 'radio-none' }, 'The app’s own voice does not run in this browser. A voice of this computer is used instead.') : null) : offer(again),
      all.length ? row('Voice', ui.select(list, (chosen() || {}).voiceURI, pick, { 'aria-label': 'Voice' }), h('button', { type: 'button', class: 'btn', onclick: (e) => say(`Set point, ${t.A}! Cross-court, for the kill!`, 'end', e.currentTarget) }, 'Hear it')) : h('p', { class: 'radio-none' }, V.has() ? NONE : 'Without it there are only the words on screen: this browser has no English voice stored on this computer.'),
      all.length ? row('How fast', speed) : null,
      madeRow,
      mine.length ? h('p', { class: 'muted small' }, 'The voice makes its lines while you watch, and keeps them. A line that is not ready in time shows as words instead.') : null,
      h('p', { class: 'muted small' }, 'If a name comes out wrong, write it the way it sounds, with the strong part in capitals: leh-GO. Only the voice uses it. Voices that would send the names over the internet are not offered.'),
      h('div', { class: 'radio-teams' }, teams.filter(Boolean).map(names)),
      V.has() ? h('button', { type: 'button', class: 'linkish small', onclick: async () => { await V.forget(); save({ name: '' }); again(); } }, 'Remove the app’s voice from this computer (92 MB)') : null,
    ], [{ label: 'Done', kind: 'primary', run() {} }], { class: 'radio-dialog', onclose: () => { quiet(); V.want('try', null); if (made) made.end(); heard.forEach((fn) => fn()); } });
    paintMade();
  }

  VB.call = { channel, forPlayer, for3d, scripts, onFilm, cfg, on, turn, voices, dialog, heard, NONE };
})();
