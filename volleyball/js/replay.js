/* Watch a match's rallies in 3D. The viewer is its own page, rally3d.html, shown full screen and sent the touches from the stats file. */
(function () {
  const VB = window.VB;
  const { h, store } = VB;
  const COLORS = { A: { main: '#b8112b', second: '#13264f' }, B: { main: '#1f5c4a', second: '#c8a85a' } };

  const has = (match) => !!store.ralliesOf(match.id);
  const teamOf = (match, t) => store.data.teams.get(t === 'A' ? match.teamA : match.teamB);
  const colorsOf = (match, t) => ({ ...COLORS[t], ...(teamOf(match, t).colors || {}) });

  // What the viewer needs. Positions a coach has fixed under Rosters win over the ones worked out from the file.
  function pack(match) {
    const { teams, rallies } = store.ralliesOf(match.id);
    const out = { teams: {}, rallies: rallies.map((r) => ({ ...r, hits: r.hits.map((x) => ({ ...x })) })) };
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
      if (hit && hit.skill === 'A' && a.type && a.type !== 'Other') hit.label = /^(\d+|Go|X|D|Left|Right|Back 1)$/.test(a.type) ? `${a.type} set` : a.type;
    }
    return out;
  }

  // Spots and drawings a coach added to a rally in the viewer. They live with the rally, so backups carry them.
  function keep(match, { index, fix, ink }) {
    const saved = store.ralliesOf(match.id);
    const r = saved && saved.rallies[index];
    if (!r) return;
    for (const [k, v] of [['fix', fix], ['ink', ink]]) { if (Array.isArray(v) && v.length) r[k] = v; else delete r[k]; }
    store.saveRallies(match.id, saved);
  }

  /* opts.start: rally to open. opts.at: touch in it to start from. opts.only: { title, list: [[rally, touch]] }, the clips behind a stat. */
  function open(match, opts = {}) {
    const last = document.activeElement;
    const frame = h('iframe', { src: 'rally3d.html', title: `${match.title} in 3D`, allow: 'fullscreen' });
    const root = h('dialog', { class: 'replay', 'aria-label': `${match.title} in 3D` }, frame);
    const hear = (e) => {
      if (e.source !== frame.contentWindow || !e.data || e.data.type !== 'side-out-3d') return;
      if (e.data.do === 'ready') { frame.contentWindow.postMessage({ type: 'side-out-3d', match: { ...pack(match), ...opts } }, '*'); frame.focus(); }
      if (e.data.do === 'close') close();
      if (e.data.do === 'keep') keep(match, e.data);
    };
    function close() {
      window.removeEventListener('message', hear);
      window.removeEventListener('hashchange', close);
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

  // The clips behind a stat, starting with the one on screen. The viewer shows one match at a time.
  function openClips(rows, i, title) {
    const { m, a } = rows[i];
    const list = rows.filter((r) => r.m === m && r.a.rally).map((r) => r.a.rally);
    return open(m, { start: a.rally[0], at: a.rally[1], only: list.length > 1 ? { title, list } : null });
  }

  const button = (run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: run }, 'Watch in 3D');

  VB.replay = { has, pack, open, openClips, button, colorsOf, ready: (row) => !!(row && row.a.rally && has(row.m)) };
})();
