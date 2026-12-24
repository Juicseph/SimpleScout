/* Teams by sight: the row of logos above a report, the heading under it, and the dialog where logos, names and colors are kept. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const PICTURE = /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/=]+$/i; // only pictures held in the data itself, so a shared file cannot load one from the web
  const MAX = 320; // longest side kept, sharp in the heading and on paper
  const byName = (a, b) => a.name.localeCompare(b.name);
  const initials = (name) => (name.match(/[\p{L}\p{N}]+/gu) || ['?']).map((w) => w[0]).slice(0, 3).join('').toUpperCase();

  const EDGE = 0.045; // of the longest side
  const cut = new Map(); // logo -> the same with a white edge that follows its shape, like a sticker
  async function outline(src) {
    const img = new Image();
    img.src = src;
    await img.decode();
    const e = Math.ceil(Math.max(img.naturalWidth, img.naturalHeight) * EDGE);
    const c = h('canvas', { width: img.naturalWidth + 2 * e, height: img.naturalHeight + 2 * e });
    const g = c.getContext('2d');
    for (let k = 0; k < 40; k++) g.drawImage(img, e + e * 0.96 * Math.cos((k * Math.PI) / 20), e + e * 0.96 * Math.sin((k * Math.PI) / 20));
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(img, e, e);
    return c.toDataURL('image/png');
  }

  // The logo with its edge, or the team's initials in its own colors.
  function badge(team) {
    const src = team.logo || '';
    if (PICTURE.test(src)) {
      const img = h('img', { class: 'logo', src: typeof cut.get(src) === 'string' ? cut.get(src) : src, alt: '', draggable: 'false' });
      if (!cut.has(src)) cut.set(src, outline(src).then((x) => { cut.set(src, x); return x; }, () => { cut.set(src, src); return src; }));
      if (typeof cut.get(src) !== 'string') cut.get(src).then((x) => { img.src = x; });
      return img;
    }
    const c = VB.tone.team(team.colors);
    return h('span', { class: 'logo initials', 'aria-hidden': 'true', style: { background: c.band, color: c.ink } }, initials(team.name));
  }
  const tile = (team) => h('span', { class: 'head-logo' }, badge(team));
  // The logo large and faint, only where no numbers stand on it.
  const watermark = (team) => (PICTURE.test(team.logo || '') ? h('span', { class: 'watermark', 'aria-hidden': 'true' }, h('img', { src: team.logo, alt: '', draggable: 'false' })) : null);

  const filmOf = (team) => store.matchesOf(team.wsId).filter((m) => m.teamA === team.id || m.teamB === team.id);

  /* The row: always in the same order, so a team stays where the eye expects it. */
  function row(list, on, pick) {
    return h('nav', { class: 'teams', 'aria-label': 'Teams' }, h('div', { class: 'teams-row' }, list.slice().sort(byName).map((t) => {
      const bare = !filmOf(t).length;
      const name = t.name + (bare ? ', no film yet' : '');
      return h('button', { type: 'button', class: 'team-pick' + (t.id === on ? ' on' : ''), 'aria-current': t.id === on ? 'true' : null, 'aria-label': name, title: name, onclick: () => pick(t.id) }, badge(t), t.logo ? null : h('span', {}, t.name));
    }), h('button', { type: 'button', class: 'btn quiet teams-edit', onclick: dialog }, ui.icon('pen', 14), 'Edit teams')));
  }
  // Brings the chosen team into view where the row is wider than the window, without moving the page.
  function settle(root) {
    const el = root.querySelector('.teams-row');
    const on = el && el.querySelector('.on');
    if (on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }

  // How the chosen film went, from its scores.
  function story(team, ms) {
    if (!ms.length) return 'No film yet';
    const went = ms.map((m) => ({ m, r: VB.season.result(VB.points.sets(store.ralliesOf(m.id), m.bestOf), m.bestOf, m.teamA === team.id ? 'a' : 'b') }));
    if (ms.length > 1) {
      const n = (won) => went.filter((x) => x.r.won === won).length;
      return `${ms.length} matches on film${n(true) + n(false) ? `, ${n(true)} won and ${n(false)} lost` : ''}`;
    }
    const [{ m, r }] = went;
    const them = (store.data.teams.get(m.teamA === team.id ? m.teamB : m.teamA) || {}).name;
    const day = new Date(m.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    return `${r.won == null ? `${r.us + r.them ? `${r.us}–${r.them} in sets against` : 'Against'} ${them}` : r.won ? `Beat ${them} ${r.us}–${r.them}` : `Lost to ${them} ${r.them}–${r.us}`}, ${day}`;
  }

  const heading = (title, team, ms, ...rest) => h('div', { class: 'page-head of-team' }, watermark(team), tile(team),
    h('div', { class: 'head-text' }, h('h1', {}, team.name, h('span', { class: 'sr' }, `: ${title}`)), h('p', {}, [team.note, story(team, ms)].filter(Boolean).join(' · '))), h('span', { class: 'grow' }), ...rest);

  /* A picture file as a small PNG: clear edges trimmed off, and the colors in it. */
  async function read(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const [w0, h0] = [img.naturalWidth || 600, img.naturalHeight || 600];
      const k = Math.min(1, 900 / Math.max(w0, h0));
      const c = h('canvas', { width: Math.max(1, Math.round(w0 * k)), height: Math.max(1, Math.round(h0 * k)) });
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height);
      let [x0, y0, x1, y1] = [c.width, c.height, -1, -1];
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (px.data[(y * c.width + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (x1 < 0) throw new Error('empty');
      const [w, t] = [x1 - x0 + 1, y1 - y0 + 1];
      const s = Math.min(1, MAX / Math.max(w, t));
      const out = h('canvas', { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(t * s)) });
      const o = out.getContext('2d');
      o.imageSmoothingQuality = 'high';
      o.drawImage(c, x0, y0, w, t, 0, 0, out.width, out.height);
      return { logo: out.toDataURL('image/png'), colors: VB.tone.fromLogo(px.data) };
    } finally { URL.revokeObjectURL(url); }
  }

  /* Every team of this workspace that has film or was put on the list. Nothing changes until Save. */
  function dialog() {
    const ws = VB.app.ws();
    const list = store.teamsOf(ws.id).filter((t) => t.listed || filmOf(t).length).sort(byName).map((t) => ({ t, name: t.name, note: t.note || '', colors: t.colors || null, logo: t.logo || '' }));
    const gone = [];
    const err = h('p', { class: 'form-err', role: 'alert' });
    const box = h('div', { class: 'team-list' });
    const choose = async (d) => {
      const [file] = await ui.pickFile('image/*');
      if (!file) return;
      try {
        const got = await read(file);
        d.logo = got.logo;
        if (!d.colors) d.colors = got.colors;
        err.textContent = '';
      } catch (e) { err.textContent = `${file.name} could not be read as a picture. Use a PNG, JPG or SVG.`; }
      paint();
    };
    const swatch = (d, k, label) => h('input', { type: 'color', value: (d.colors || VB.tone.PLAIN)[k], 'aria-label': `${label} color of ${d.name || 'the new team'}`, onchange: (e) => { d.colors = { ...(d.colors || VB.tone.PLAIN), [k]: e.target.value }; paint(); } });
    function paint() {
      ui.swap(box, list.map((d) => {
        const film = d.t && filmOf(d.t).length;
        const who = d.name || 'the new team';
        return h('div', { class: 'team-line' },
          h('button', { type: 'button', class: 'team-face', 'aria-label': `${d.logo ? 'Change' : 'Add'} the logo of ${who}`, title: d.logo ? 'Change logo' : 'Add logo', onclick: () => choose(d) }, d.logo || d.name ? badge(d) : h('span', { class: 'logo initials empty' }, ui.icon('plus', 18))),
          h('div', { class: 'team-words' },
            h('input', { value: d.name, maxlength: 60, placeholder: 'Team name', 'aria-label': 'Team name', oninput: (e) => { d.name = e.target.value; } }),
            h('input', { value: d.note, maxlength: 80, placeholder: 'Conference, record or ranking', 'aria-label': `Line under ${who}`, oninput: (e) => { d.note = e.target.value; } })),
          h('div', { class: 'swatches' }, h('span', {}, swatch(d, 'main', 'Main'), swatch(d, 'second', 'Second'))),
          h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `More for ${who}`, 'aria-haspopup': 'menu', onclick: (e) => ui.menu(e.currentTarget, [
            { label: d.logo ? 'Change logo' : 'Add logo', run: () => choose(d) },
            d.logo ? { label: 'Use the logo’s colors', run: async () => { d.colors = (await read(await (await fetch(d.logo)).blob())).colors || d.colors; paint(); } } : null,
            d.logo ? { label: 'Take logo off', run: () => { d.logo = ''; paint(); } } : null,
            film ? null : { label: 'Remove team', run: () => { list.splice(list.indexOf(d), 1); if (d.t) gone.push(d.t.id); paint(); } },
          ]) }, ui.icon('more')));
      }), list.length ? null : h('p', { class: 'muted' }, 'No teams yet. They come with their first match, or you can add them here.'));
    }
    paint();
    const add = () => { list.push({ t: null, name: '', note: '', colors: null, logo: '' }); paint(); box.lastElementChild.querySelector('input').focus(); box.lastElementChild.scrollIntoView({ block: 'nearest' }); };
    ui.modal('Teams and logos', h('div', { class: 'form' }, h('p', { class: 'form-note' }, 'Teams you play or scout. Logos stay on this computer and in your backups. The line under a name is yours to type: the app does not look up records or rankings.'), box,
      h('div', {}, h('button', { type: 'button', class: 'btn', onclick: add }, ui.icon('plus', 15), 'Add a team')), err),
    [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: async () => {
      const names = list.map((d) => d.name.trim());
      if (names.some((n) => !n)) { err.textContent = 'Every team needs a name.'; return false; }
      const twice = names.find((n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) !== i);
      if (twice) { err.textContent = `${twice} is on the list twice.`; return false; }
      if (gone.length) await store.forgetTeams(...gone);
      const old = new Map(store.matchesOf(ws.id).map((m) => [m.id, titleOf(m)]));
      const save = list.map((d, i) => {
        const t = d.t || { id: store.uid(), wsId: ws.id, roster: [] };
        Object.assign(t, { name: names[i], note: d.note.trim(), listed: true });
        if (d.colors) t.colors = { main: d.colors.main, second: d.colors.second };
        if (d.logo) t.logo = d.logo; else delete t.logo;
        return t;
      });
      if (save.length) await store.put('teams', ...save);
      // A match is named after its two teams, so it follows a new name.
      const moved = store.matchesOf(ws.id).filter((m) => m.title === old.get(m.id) && titleOf(m) !== m.title);
      moved.forEach((m) => { m.title = titleOf(m); });
      if (moved.length) await store.put('matches', ...moved);
      VB.app.render();
    } }], { class: 'wide' });
  }
  const titleOf = (m) => [m.teamA, m.teamB].map((id) => (store.data.teams.get(id) || {}).name).join(' vs ');

  VB.teams = { badge, tile, watermark, row, settle, heading, dialog, read, story, initials };
})();
