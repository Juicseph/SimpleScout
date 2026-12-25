/*
 * The radio call over film and 3D: a voice of this computer reads what js/core/radio.js wrote, or the words show on the picture, or both.
 * Only voices kept on this computer are used. Others would send the players' names over the internet to be spoken.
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
  const voices = () => (synth ? synth.getVoices().filter((v) => v.localService && /^en\b/i.test(v.lang)) : []);
  function chosen() {
    const all = voices();
    return all.find((v) => v.voiceURI === cfg().name) || all.find((v) => v.default) || all.find((v) => /^en[-_]US/i.test(v.lang)) || all[0] || null;
  }
  if (synth) synth.addEventListener?.('voiceschanged', () => heard.forEach((fn) => fn()));

  let learned = {}; // characters a second at speed 1, by voice, from what it has said so far
  const pace = () => { const c = cfg(); const v = c.voice && chosen(); return v ? (learned[v.voiceURI] || R.PACE / 1.3) * c.speed : R.PACE; };
  let mouth = null; // { u, owner, text, kind, started } while something is being said
  let next = null; // one line that waits for the mouth to be free
  let hushed = -1e9; // when it was last cut short
  const quiet = (owner) => { if (owner && mouth && mouth.owner !== owner) return; next = null; if (mouth) { const m = mouth; mouth = null; m.done(); synth.cancel(); hushed = performance.now(); } };
  function speak(text, { owner, kind, duck }) {
    const v = chosen();
    if (!v) return;
    if (mouth) {
      // The end of a rally is worth cutting in for. Anything else waits a moment or is dropped.
      if (kind === 'end' && mouth.kind !== 'end') quiet(); else { next = { text, o: { owner, kind, duck }, by: performance.now() + 700 }; return; }
    }
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v; u.lang = v.lang; u.rate = cfg().speed;
    const m = { u, owner, text, kind, started: 0, done() { clearTimeout(m.late); if (duck) duck(false); } };
    const finish = () => {
      if (mouth !== m) return;
      mouth = null; m.done();
      const w = next; next = null;
      if (w && performance.now() < w.by) speak(w.text, w.o);
    };
    u.onstart = () => { m.started = performance.now(); };
    u.onend = () => {
      const took = (performance.now() - m.started) / 1000;
      if (mouth === m && m.started && took > 0.2 && text.length > 7) { const now = text.length / took / u.rate; const was = learned[v.voiceURI]; learned[v.voiceURI] = Math.max(6, Math.min(22, was ? was * 0.8 + now * 0.2 : (now + R.PACE / 1.3) / 2)); }
      finish();
    };
    u.onerror = finish;
    m.late = setTimeout(finish, (R.secs(text, pace()) * 2 + 1.5) * 1000); // some voices never say that they are done
    mouth = m;
    if (duck) duck(true);
    // Some browsers lose a line that comes right after one was cut short.
    const gap = 50 - (performance.now() - hushed);
    if (gap > 0) setTimeout(() => { if (mouth === m) synth.speak(u); }, gap); else synth.speak(u);
  }

  /*
   * One picture that is being called. show(text): puts words on it, '' takes them away. duck(on): turns its own sound down while the voice speaks.
   * Call `at` on every frame: list() gives the rallies (see core/radio.js track), key changes when they do, t and rate are the clock.
   */
  function channel({ show, duck }) {
    const me = {};
    let plan = [];
    let key = null;
    let was = null;
    let off = null; // when the words go away
    const clear = () => { if (off != null) { off = null; show(''); } };
    function at({ key: k, list, t, playing, rate, until = Infinity }) {
      if (!on()) { if (key != null) { key = null; quiet(me); clear(); } return; }
      if (!playing) { if (was != null) { was = null; if (!mouth || !['end', 'score'].includes(mouth.kind)) quiet(me); } return; } // the words stay while the picture stands still, and a rally's ending is said to its end
      const now = `${k}|${rate}|${until}`;
      const jumped = was == null || t < was - 0.02 || t - was > 0.6 * Math.max(1, rate);
      if (now !== key || jumped) {
        if (jumped && was != null && !(mouth && mouth.kind === 'end')) quiet(me);
        if (jumped) clear();
        key = now;
        plan = R.track(list(), { rate, pace: pace(), from: t, until });
        was = t - 1e-3;
      }
      const c = cfg();
      for (const x of plan) {
        if (x.at <= was || x.at > t) continue;
        if (c.voice) speak(x.text, { owner: me, kind: x.kind, duck });
        if (c.words) { show(x.text[0].toUpperCase() + x.text.slice(1)); off = Math.max(x.end + 0.5 * rate, x.at + 1.6 * rate); }
      }
      if (off != null && t > off) clear();
      was = t;
    }
    return { at, stop() { was = null; key = null; quiet(me); clear(); }, get plan() { return plan; } };
  }

  /* ---------- what is on a film ---------- */
  const teamsOf = (m) => [store.data.teams.get(m.teamA), store.data.teams.get(m.teamB)];
  const who = (m) => R.cast(...teamsOf(m));
  function scripts(match) {
    const types = store.settings().setTypes;
    const attacks = store.attacksOf(match.id);
    const kind = new Map(attacks.filter((a) => a.rally).map((a) => [a.rally.join(':'), a.type]));
    const names = who(match);
    return { names, types, attacks, of(rally, ri) {
      const [a, b] = [rally.a + (rally.won === 'A' ? 1 : 0), rally.b + (rally.won === 'B' ? 1 : 0)];
      const over = !!rally.won && Math.max(a, b) >= VB.rally.setTarget(rally.set, match.bestOf) && Math.abs(a - b) >= 2;
      return R.script(rally, names, { types, typeOf: (hi) => kind.get(`${ri}:${hi}`), over, opens: rally.a + rally.b === 0 });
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
    const ch = channel({ show(text) { line.textContent = text; line.hidden = !text; }, duck(quieter) { player.video.volume = quieter ? 0.3 : 1; } });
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
    const fresh = () => { got = null; };
    player.video.addEventListener('play', fresh);
    player.video.addEventListener('pause', tick);
    player.watch(tick);
    const paint = () => { button.setAttribute('aria-pressed', String(on())); if (!on()) ch.stop(); };
    heard.add(paint);
    paint();
    return { button, line, stop: () => ch.stop(), destroy() { heard.delete(paint); ch.stop(); player.video.volume = 1; }, get plan() { return ch.plan; } };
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
  function turn(patch) {
    if (patch.voice && !chosen()) { ui.toast(NONE); patch = { ...patch, voice: false }; }
    save(patch);
  }
  function menu(anchor, match) {
    const c = cfg();
    ui.menu(anchor, [{ heading: 'Radio call, from the tags' }, { label: 'Say it out loud', checked: c.voice, run: () => turn({ voice: !c.voice }) }, { label: 'Show the words', checked: c.words, run: () => turn({ words: !c.words }) }, '-', { label: 'Voice and names', run: () => dialog(match) }]);
  }

  function dialog(match) {
    quiet();
    const teams = teamsOf(match);
    const say = (text) => { if (!chosen()) return ui.toast(NONE); quiet(); setTimeout(() => speak(text, { owner: 'try', kind: 'end' }), 60); };
    const all = voices();
    const row = (label, ...kids) => h('div', { class: 'radio-set' }, h('span', {}, label), h('div', {}, kids));
    const speed = h('div', {});
    const paintSpeed = () => ui.swap(speed, ui.segmented(SPEEDS, cfg().speed, (v) => { save({ speed: v }); paintSpeed(); }, 'How fast'));
    paintSpeed();
    const names = (team) => {
      const input = (x, was, label, put) => h('input', { type: 'text', value: x.say || '', placeholder: was, 'aria-label': label, maxlength: 40, autocomplete: 'off', onchange: (e) => { put(e.target.value.trim()); store.put('teams', team); } });
      const keep = (x) => (v) => { if (v) x.say = v; else delete x.say; };
      const hear = (label, text) => h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `Hear ${label}`, title: 'Hear it', onclick: () => say(text()) }, ui.icon('play', 14));
      const roster = team.roster.slice().sort((a, b) => a.num - b.num);
      return h('div', {}, h('h3', {}, team.name), h('div', { class: 'radio-names' },
        [h('b', {}, 'Team'), input(team, team.name, `How ${team.name} sounds`, keep(team)), hear(team.name, () => team.say || team.name)],
        roster.map((p) => [h('b', {}, `#${p.num}`), input(p, R.spoken({ ...p, say: '' }, p.num), `How #${p.num} ${p.name || ''} sounds`, keep(p)), hear(`#${p.num}`, () => R.spoken(p, p.num))])));
    };
    ui.modal('Radio call: voice and names', [
      h('p', {}, 'A computer voice reads what is tagged: who served, passed, set, hit and dug, how the rally ended, and the score. It does not watch the picture, so a wrong tag is called wrong too.'),
      all.length ? row('Voice', ui.select(all.map((v) => ({ value: v.voiceURI, label: v.name })), (chosen() || {}).voiceURI, (v) => save({ name: v }), { 'aria-label': 'Voice' }), h('button', { type: 'button', class: 'btn', onclick: () => { const t = who(match).name; say(`${t.A} 12, 10. Quick set in the middle. Kill!`); } }, 'Hear it')) : h('p', { class: 'radio-none' }, NONE),
      all.length ? row('How fast', speed) : null,
      h('p', { class: 'muted small' }, 'If a name comes out wrong, write it the way it sounds. Only the voice uses it. Voices that would send the names over the internet are not offered.'),
      h('div', { class: 'radio-teams' }, teams.filter(Boolean).map(names)),
    ], [{ label: 'Done', kind: 'primary', run() {} }], { class: 'radio-dialog', onclose: () => { quiet(); heard.forEach((fn) => fn()); } });
  }

  VB.call = { channel, forPlayer, for3d, scripts, onFilm, cfg, on, turn, voices, dialog, heard, NONE };
})();
