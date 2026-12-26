/* Watch a match's rallies in 3D. The viewer is its own page, rally3d.html, shown full screen and sent the touches from the stats file. */
(function () {
  const VB = window.VB;
  const { h, store } = VB;
  const COLORS = { A: { main: '#b8112b', second: '#13264f' }, B: { main: '#1f5c4a', second: '#c8a85a' } };

  // Quick rallies have no touches to show. kept: the place in the pack of each rally the viewer gets.
  const kept = (match) => VB.chart.told(store.ralliesOf(match.id));
  const at = (match, ri) => kept(match).indexOf(ri); // where the viewer has it
  const has = (match) => { const p = store.ralliesOf(match.id); return !!p && (!p.byHand || kept(match).length > 0); };
  const teamOf = (match, t) => store.data.teams.get(t === 'A' ? match.teamA : match.teamB);
  const colorsOf = (match, t) => ({ ...COLORS[t], ...(teamOf(match, t).colors || {}) });

  // What the viewer needs. Positions a coach has fixed under Rosters win over the ones worked out from the file.
  function pack(match, whole) { // whole: with the quick rallies, so places are the same as in the saved pack
    const saved = store.ralliesOf(match.id);
    const { teams, rallies } = saved.byHand ? VB.chart.for3d(saved, store.settings().setTypes) : saved;
    const out = { ...(saved.byHand ? { byHand: true } : {}), teams: {}, rallies: rallies.map((r) => ({ ...r, hits: r.hits.map((x) => ({ ...x })) })) };
    for (const t of ['A', 'B']) {
      const team = teamOf(match, t);
      const players = {};
      for (const [num, p] of Object.entries(teams[t].players)) players[num] = { ...p, pos: (team.roster.find((x) => x.num === num) || {}).pos || p.pos };
      const setters = [...new Set([...teams[t].setters.filter((n) => !players[n] || players[n].pos === 'S'), ...Object.keys(players).filter((n) => players[n].pos === 'S')])];
      out.teams[t] = { name: team.name, colors: colorsOf(match, t), players, setters: setters.length ? setters : teams[t].setters };
    }
    // Sets go by the coach's own names.
    for (const a of store.attacksOf(match.id)) {
      const hit = a.rally && out.rallies[a.rally[0]] && out.rallies[a.rally[0]].hits[a.rally[1]];
      if (hit && hit.skill === 'A' && a.type && a.type !== 'Other') hit.label = VB.setName(a.type);
    }
    if (!whole) out.rallies = out.rallies.filter((r) => !r.quick); // last, since the attacks above look rallies up by place
    return out;
  }

  // Spots and drawings a coach added to a rally in the viewer. They live with the rally, so backups carry them.
  function keep(match, { index, fix, ink }) {
    const saved = store.ralliesOf(match.id);
    const r = saved && saved.rallies[kept(match)[index]];
    if (!r) return;
    for (const [k, v] of [['fix', fix], ['ink', ink]]) { if (Array.isArray(v) && v.length) r[k] = v; else delete r[k]; }
    store.saveRallies(match.id, saved);
  }

  /* opts.start: rally to open. opts.at: touch in it to start from. opts.only: { title, list: [[rally, touch]] }, the clips behind a stat. */
  function open(match, opts = {}) {
    const all = kept(match);
    const o = { ...opts };
    if (all.length < store.ralliesOf(match.id).rallies.length) {
      const there = (list) => list.filter(([ri]) => all.includes(ri)).map(([ri, hi]) => [all.indexOf(ri), hi]);
      if (o.start != null) o.start = Math.max(0, all.indexOf(o.start));
      if (o.only) o.only = { ...o.only, list: there(o.only.list) };
      if (o.test) o.test = { ...o.test, swings: o.test.swings.map((s) => ({ ...s, rally: s.rally ? there([s.rally])[0] || null : null })) };
    }
    return stage(match.title, () => ({ ...pack(match), ...o }), (d) => keep(match, d), { match });
  }

  // A play from the playbook, once for each hitter. onkeep gets the spots and drawings added to one of them.
  function openDrawn(play, team, other, onkeep) {
    const players = (nums, posOf, libero) => Object.fromEntries(nums.map((n) => [n, { pos: posOf(n) || null, libero: n === libero }]));
    const list = VB.plays.rallies(play, other.six);
    const data = {
      drawn: { name: play.name }, rallies: list, start: Math.max(0, play.runs.findIndex((r) => r.num === play.to)),
      teams: {
        A: { name: team.name, colors: { ...COLORS.A, ...(team.colors || {}) }, players: players(play.six, team.posOf, team.libero), setters: [play.setter] },
        B: { name: other.name, colors: other.colors || { main: '#5b6470', second: '#d9dde2' }, players: players(other.six, other.posOf), setters: [other.setter] },
      },
    };
    return stage(play.name, () => data, (d) => list[d.index] && onkeep(list[d.index].plan.num, d));
  }

  /* Real serves at a formation from the serve receive planner. The serve is from the file; what happens after it is made up. */
  function openReceive(name, rallies, team, other) {
    const players = (nums, posOf, libero) => Object.fromEntries(nums.map((n) => [n, { pos: posOf(n) || null, libero: n === libero }]));
    const nums = [...new Set(rallies.flatMap((r) => r.six.B))];
    const data = {
      drawn: { name, serves: true }, rallies, start: 0,
      teams: {
        A: { name: team.name, colors: { ...COLORS.A, ...(team.colors || {}) }, players: players(team.six, team.posOf, team.libero), setters: [team.setter] },
        B: { name: other.name, colors: other.colors || { main: '#5b6470', second: '#d9dde2' }, players: players(nums, other.posOf), setters: [] },
      },
    };
    return stage(name, () => data, () => VB.ui.toast('Changes in this view are not kept. Move the players on the planner\'s court.'));
  }

  // The viewer over the app. data: what it asks for once it is up. onkeep: spots and drawings to save. match: a real one, for the radio call.
  function stage(title, data, onkeep, { over = null, match = null } = {}) {
    const last = document.activeElement;
    const frame = h('iframe', { src: 'rally3d.html', title: `${title} in 3D`, allow: 'fullscreen' });
    const post = (o) => frame.contentWindow && frame.contentWindow.postMessage({ type: 'side-out-3d', ...o }, '*');
    const call = match && VB.call.for3d(match, kept(match), post);
    const root = h('dialog', { class: 'replay', 'aria-label': `${title} in 3D` }, frame, over || null);
    const hear = (e) => {
      if (e.source !== frame.contentWindow || !e.data || e.data.type !== 'side-out-3d') return;
      if (e.data.do === 'ready') { post({ match: { ...data(), ...(call ? { radio: call.mode() } : {}) } }); frame.focus(); }
      if (e.data.do === 'close') close();
      if (call) call.hear(e.data);
      if (over && e.data.do === 'film') { const b = e.data.box; Object.assign(over.style, { opacity: e.data.show, left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' }); }
      if (e.data.do === 'keep') onkeep(e.data);
      if (e.data.do === 'setups' && Array.isArray(e.data.setups)) store.setKV('defenses', e.data.setups);
    };
    function close() {
      window.removeEventListener('message', hear);
      window.removeEventListener('hashchange', close);
      if (call) call.destroy();
      root.close(); root.remove();
      if (last && last.isConnected) last.focus({ preventScroll: true });
    }
    root.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    root.addEventListener('keydown', (e) => e.stopPropagation());
    window.addEventListener('message', hear);
    window.addEventListener('hashchange', close);
    document.body.append(root);
    root.showModal();
    return { close, frame };
  }

  /*
   * From the paused film into 3D: the same moment, seen from where the camera stood. It takes a rally from a stats file, court
   * lines on the film, and a camera that stayed put. The film's picture is laid over the 3D by this page and fades there.
   */
  function fly(player) {
    const { match, video } = player.at || {};
    const v = player.video;
    if (!player.ready || !video) return VB.ui.toast('Open the film first.');
    if (!has(match)) return VB.ui.toast('This takes a match with a .dvw file, or one charted touch by touch.');
    v.pause();
    if (player.angle) player.angle.home();
    const asp = (v.videoWidth || 16) / (v.videoHeight || 9);
    const c = VB.lens.courtOf(match, video, v.currentTime);
    const P = c && VB.lens.pose(c.marks, match.camera, c.netH, asp);
    if (!c) { player.floor.setup(); return VB.ui.toast('To fly from the film, the app has to know where the camera stood. Click the points of the court it asks for, then try again.'); }
    if (!P || P.off > 0.05) { player.floor.setup(); return VB.ui.toast('These court lines do not give one clear camera spot. Drag the points until the lines sit on the court, then try again.'); }
    const q = player.floor.rallyNow();
    if (!q) return VB.ui.toast('No rally from the stats file at this moment. Pause during a rally.');
    const side = player.floor.sideOfA(q);
    if (!side) return VB.ui.toast('The app cannot tell which side each team is on here.');
    // from how the camera sees the court to how the 3D has it, with team A on the near side
    const turn = ([x, y, up]) => [...VB.lens.toAttack(side, [x, y]), up];
    const p = turn(P.p);
    const way = (d) => turn(P.p.map((n, i) => n + d[i])).map((n, i) => n - p[i]);
    const still = h('canvas', { class: 'fly-film', width: v.videoWidth || 16, height: v.videoHeight || 9, 'aria-hidden': 'true' });
    still.getContext('2d').drawImage(v, 0, 0, still.width, still.height);
    return stage(match.title, () => ({ ...pack(match), start: at(match, q.ri), view: { p, dir: way(P.dir), up: way(P.up), fov: P.fov, asp, at: q.file } }), (d) => keep(match, d), { over: still, match });
  }

  // The clips behind a stat, starting with the one on screen. The viewer shows one match at a time.
  function openClips(rows, i, title) {
    const { m, a } = rows[i];
    const list = rows.filter((r) => r.m === m && r.a.rally).map((r) => r.a.rally);
    return open(m, { start: a.rally[0], at: a.rally[1], only: list.length > 1 ? { title, list } : null });
  }

  // One play over and over, seen by the side defending it. rows: attack rows by one team, from one match.
  function openPlay(rows, title) {
    const { m, a } = rows[0];
    const pack = store.ralliesOf(m.id);
    const list = rows.filter((r) => r.m === m && r.a.rally).map((r) => { const [ri, hi] = r.a.rally; const p = pack.rallies[ri].hits.slice(0, hi).map((x) => x.skill).lastIndexOf('R'); return [ri, p < 0 ? hi : p]; });
    return open(m, { start: list[0][0], at: list[0][1], only: { title, list }, eyes: a.team === 'A' ? 'B' : 'A' });
  }

  /*
   * Real swings against a defense the coach sets up. rows: attack rows by one side. The 3D view holds one
   * match, so swings from other film are counted and drawn there but cannot be played.
   */
  function testDefense(rows, title) {
    const { list, left } = VB.defense.swings(rows, store.ralliesOf);
    const n = new Map();
    for (const s of list) if (s.rally) n.set(s.matchId, (n.get(s.matchId) || 0) + 1);
    const [top] = [...n].sort((a, b) => b[1] - a[1]);
    if (!top) return VB.ui.toast('None of these swings can be tested. It takes attacks from a .dvw file that were on target and not touched by the block.');
    const match = store.data.matches.get(top[0]);
    const team = rows.find((r) => r.m === match).a.team;
    const out = [left.missed && `${left.missed} errors and stuffs`, left.touched && `${left.touched} touched by the block`, left.noSpot && `${left.noSpot} with no spot`].filter(Boolean);
    const away = list.length - top[1];
    const about = (out.length ? `Left out: ${out.join(', ')}.` : '') + (away ? ` ${away} from other film are counted but cannot play here.` : '');
    return open(match, { test: { title, team, about, swings: list.map((s) => ({ ...s, rally: s.matchId === match.id ? s.rally : null })), saved: (store.kv.defenses || []).filter(VB.defense.valid) } });
  }
  const testButton = (rows, title, cls = 'btn') => (VB.defense.swings(rows, store.ralliesOf).list.some((x) => x.rally) ? h('button', { type: 'button', class: cls, onclick: () => testDefense(rows, title) }, 'Test a defense in 3D') : null);

  const button = (run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: run }, 'Watch in 3D');

  VB.replay = { has, pack, open, fly, openClips, openPlay, openDrawn, openReceive, button, testDefense, testButton, colorsOf, at, ready: (row) => !!(row && row.a.rally && has(row.m) && !store.ralliesOf(row.m.id).rallies[row.a.rally[0]].quick) };
})();
