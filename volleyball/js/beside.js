/*
 * Film and 3D side by side. The film is in charge: the 3D pane is told which rally is on and what time it
 * is, and keeps up. The two are tied by the touch times in the stats file, so they are as close as those are.
 */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;

  VB.beside = function beside(player) {
    let on = false;
    let frame = null;
    let match = null;
    let times = [];
    let ready = false;
    let sent = '';
    const note = h('p', { class: 'pane-note', hidden: true });
    const nudge = h('span', { class: 'pane-off' });
    const step = (d) => { match.nudge3d = Math.round(((match.nudge3d || 0) + d) * 10) / 10 || 0; store.put('matches', match); paint(); };
    const btn = (text, label, d) => h('button', { type: 'button', class: 'btn dark icon-only', 'aria-label': label, title: label, onclick: () => step(d) }, text);
    const box = h('div', { class: 'pane-view' });
    const pane = h('div', { class: 'pane3d', 'aria-label': 'The same rally in 3D' }, box, note,
      h('div', { class: 'pane-bar' }, h('span', { class: 'muted' }, 'If the 3D runs early or late'), btn('−', '3D a tenth of a second earlier', 0.1), nudge, btn('+', '3D a tenth of a second later', -0.1)));

    const say = (text) => { note.textContent = text || ''; note.hidden = !text; box.style.visibility = text ? 'hidden' : ''; };
    const post = (o) => frame && frame.contentWindow.postMessage({ type: 'side-out-3d', ...o }, '*');
    function hear(e) {
      if (!frame || e.source !== frame.contentWindow || !e.data || e.data.type !== 'side-out-3d') return;
      if (e.data.do === 'ready') post({ match: { ...VB.replay.pack(match), sync: true, start: Math.max(0, now() ? VB.replay.at(match, now().ri) : 0) } });
      if (e.data.do === 'synced') { ready = true; sent = ''; tick(); }
      // Keys pressed in the 3D pane work the film.
      if (e.data.do === 'key') document.dispatchEvent(new KeyboardEvent('keydown', { key: e.data.key, shiftKey: !!e.data.shift, bubbles: true, cancelable: true }));
    }
    const now = () => {
      const { video } = player.at || {};
      const t = player.video.currentTime;
      let got = null;
      for (const r of times) if (video && r.videoId === video.id && r.on <= t) got = r;
      return got;
    };
    function build(m) {
      match = m;
      ready = false;
      times = VB.touches.clock(m, store.ralliesOf(m.id), store.attacksOf(m.id));
      frame = null;
      box.replaceChildren();
      if (!times.length) return;
      frame = h('iframe', { src: 'rally3d.html', title: 'The same rally in 3D' });
      box.append(frame);
      paint();
    }
    const paint = () => { const n = -((match && match.nudge3d) || 0); nudge.textContent = `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)} s`; sent = ''; tick(); };
    function tick() {
      if (!on || !player.at) return;
      if (player.at.match !== match) return build(player.at.match);
      if (!frame) return say('No 3D for this match. It takes a .dvw file.');
      const r = now();
      if (!r) return say('The first rally has not started yet.');
      say('');
      if (!ready) return;
      const v = player.video;
      const o = { index: VB.replay.at(match, r.ri), at: v.currentTime - r.shift + (match.nudge3d || 0), playing: !v.paused && !v.seeking, rate: v.playbackRate };
      const key = `${o.index}|${o.at.toFixed(3)}|${o.playing}|${o.rate}`;
      if (key !== sent) { sent = key; post({ sync: { ...o, wall: performance.timeOrigin + performance.now() } }); }
    }
    function set(v) {
      if (v === on) return on;
      if (v && !player.ready) { ui.toast('Open the film for this match first. Then the 3D runs next to it.'); return on; }
      on = v;
      player.screens.classList.toggle('beside', on);
      if (on) {
        window.addEventListener('message', hear);
        player.screens.append(pane);
        player.onpaint = tick;
        match = null;
        tick();
      } else {
        window.removeEventListener('message', hear);
        player.onpaint = null;
        pane.remove();
        box.replaceChildren();
        frame = null;
      }
      return on;
    }
    for (const k of ['play', 'pause', 'seeked', 'ratechange', 'loadedmetadata']) player.video.addEventListener(k, () => on && tick());
    return { set, toggle: () => set(!on), get on() { return on; } };
  };
})();
