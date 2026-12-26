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

  const FEW = 12; // teams that fit in one row, so nobody has to choose a conference first
  const { conf } = VB;
  const crest = (id) => { const src = VB.schools.pack().conferences[id]; return PICTURE.test(src || '') ? h('img', { class: 'crest', src, alt: '', draggable: 'false' }) : null; };

  // Matches with at least one of these teams in them.
  const matchesIn = (teams) => { const ids = new Set(teams.map((t) => t.id)); return VB.app.ws() ? store.matchesOf(VB.app.ws().id).filter((m) => ids.has(m.teamA) || ids.has(m.teamB)) : []; };

  /*
   * The row: always in the same order, so a team stays where the eye expects it. With many teams it holds one conference at a time.
   * The coach's own team always comes first. open: { mine, conf, show(id) }: that team, the conference on view, and how to change it.
   */
  function row(list, on, pick, open = {}) {
    const film = new Set(matchesIn(list).flatMap((m) => [m.teamA, m.teamB]));
    const edit = h('button', { type: 'button', class: 'btn quiet teams-edit', onclick: () => dialog(many ? seen.id : null) }, ui.icon('pen', 14), 'Edit teams');
    const mine = open.mine && list.includes(open.mine) ? open.mine : null;
    const tiles = (teams) => teams.filter((t) => t !== mine).sort(byName).map((t) => {
      const name = t.name + (film.has(t.id) ? '' : ', no film yet');
      return h('button', { type: 'button', class: 'team-pick' + (t.id === on ? ' on' : ''), 'aria-current': t.id === on ? 'true' : null, 'aria-label': name, title: name, onclick: () => pick(t.id) }, badge(t), t.logo ? null : h('span', {}, t.name));
    });
    const first = mine ? [h('button', { type: 'button', class: 'team-pick mine' + (mine.id === on ? ' on' : ''), 'aria-current': mine.id === on ? 'true' : null, 'aria-label': `My team: ${mine.name}`, title: mine.name, onclick: () => pick(mine.id) }, badge(mine), h('span', {}, 'My team'))]
      : list.length > 2 ? [h('button', { type: 'button', class: 'team-pick mine', onclick: () => chooseMine() }, 'Choose my team')] : [];
    const many = list.length > FEW;
    if (!many) return h('nav', { class: 'teams', 'aria-label': 'Teams' }, h('div', { class: 'teams-row' }, first, tiles(list), edit));
    const home = mine && conf.of(mine);
    const groups = conf.group(list, home);
    const here = list.find((t) => t.id === on);
    const want = open.conf != null ? open.conf : here ? conf.of(here) : home;
    const seen = groups.find((g) => g.id === want) || groups[0];
    return h('nav', { class: 'teams', 'aria-label': 'Teams' },
      h('div', { class: 'teams-bar' },
        groups.length > 1 ? h('div', { class: 'conf-pick' }, crest(seen.id), ui.select(groups.map((g) => ({ value: g.id, label: `${g.name} (${g.teams.length})` })), seen.id, open.show, { 'aria-label': 'Conference' })) : null,
        finder(list, pick),
        h('span', { class: 'teams-count' }, `${ui.count(seen.teams.length, 'team')}, ${ui.count(matchesIn(seen.teams).length, 'match', 'matches')}`), edit),
      h('div', { class: 'teams-row' }, first, tiles(seen.teams)));
  }

  /* Which team is mine: chosen once, kept with the workspace. */
  function chooseMine() {
    const list = store.teamsOf(VB.app.ws().id).slice().sort(byName);
    let id = (VB.app.home() || list[0]).id;
    ui.modal('My team', h('div', { class: 'form' },
      h('p', {}, 'Every stats page is about this team until you pick another one in the row of teams. The next time you open the app it is back to yours.'),
      choose(list, id, (v) => { id = v; }, { 'aria-label': 'My team' })),
    [{ label: 'Cancel', run() {} }, { label: 'Save', kind: 'primary', run: () => VB.app.setHome(id) }]);
  }

  /* Type a few letters, pick a team from any conference. */
  function finder(list, pick) {
    const id = 'hits-' + store.uid();
    let hits = [], at = 0;
    const out = h('ul', { class: 'team-hits', role: 'listbox', id, 'aria-label': 'Teams found', hidden: true });
    const take = (t) => { close(); input.value = ''; pick(t.id); };
    const close = () => { out.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    function paint() {
      const typed = input.value.trim();
      if (!typed) return close();
      hits = conf.find(list, typed).slice(0, 8);
      at = Math.min(at, Math.max(0, hits.length - 1));
      ui.swap(out, hits.length ? hits.map((t, i) => h('li', { role: 'option', id: `${id}-${i}`, class: i === at ? 'on' : '', 'aria-selected': String(i === at), onmousedown: (e) => e.preventDefault(), onclick: () => take(t) },
        badge(t), h('span', {}, h('b', {}, t.name), h('small', {}, [conf.of(t) && conf.label(conf.of(t)), ui.count(matchesIn([t]).length, 'match', 'matches')].filter(Boolean).join(' · '))))) : h('li', { class: 'none' }, `No team here goes by “${typed}”`));
      out.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      if (hits.length) input.setAttribute('aria-activedescendant', `${id}-${at}`); else input.removeAttribute('aria-activedescendant');
    }
    const input = h('input', { type: 'search', placeholder: 'Find a team', 'aria-label': 'Find a team', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id, autocomplete: 'off', oninput: () => { at = 0; paint(); }, onfocus: paint, onblur: close,
      onkeydown: (e) => {
        if (e.key === 'Escape' && !out.hidden) { e.preventDefault(); e.stopPropagation(); input.value = ''; close(); }
        if (out.hidden || !hits.length) return;
        if (e.key === 'Enter') { e.preventDefault(); take(hits[at]); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; paint(); }
      } });
    return h('div', { class: 'team-find' }, input, out);
  }

  /* A menu of teams, under the names of their conferences when there are many. */
  function choose(list, value, on, props = {}, ahead = null) {
    const one = (t) => ({ value: t.id, label: t.name });
    const home = VB.app.home();
    const groups = list.length > FEW ? conf.group(list, home && conf.of(home)) : [];
    return ui.select([...(ahead ? [ahead] : []), ...(groups.length > 1 ? groups.map((g) => ({ label: g.name, options: g.teams.map(one) })) : list.map(one))], value, on, props);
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

  // The conference, unless the coach's own line already says it.
  const league = (team) => { const id = conf.of(team); return id && !(team.note || '').toLowerCase().includes(conf.label(id).toLowerCase()) ? conf.label(id) : null; };
  const heading = (title, team, ms, ...rest) => h('div', { class: 'page-head of-team' }, watermark(team), tile(team),
    h('div', { class: 'head-text' }, h('h1', {}, team.name, h('span', { class: 'sr' }, `: ${title}`)), h('p', {}, [league(team), team.note, story(team, ms)].filter(Boolean).join(' · '))), h('span', { class: 'grow' }), ...rest);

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

  /* Every team of this workspace that has film or was put on the list. Nothing changes until Save. first: the conference to open on. */
  function dialog(first = null) {
    const ws = VB.app.ws();
    const film = new Map();
    for (const m of store.matchesOf(ws.id)) for (const id of [m.teamA, m.teamB]) film.set(id, (film.get(id) || 0) + 1);
    const list = store.teamsOf(ws.id).filter((t) => t.listed || film.has(t.id)).sort(byName).map((t) => ({ t, name: t.name, note: t.note || '', colors: t.colors || null, logo: t.logo || '', conf: t.conf, fileNames: t.fileNames, mixed: t.mixed }));
    const many = list.length > FEW;
    const ALL = 'all';
    const see = { conf: first == null ? ALL : first, typed: '' };
    const shown = () => {
      const now = list.filter((d) => d.fresh || see.conf === ALL || conf.of(d) === see.conf);
      return see.typed ? [...conf.find(now.filter((d) => !d.fresh), see.typed), ...now.filter((d) => d.fresh)] : now;
    };
    const pickConf = h('span');
    const paintPick = () => ui.swap(pickConf, ui.select([{ value: ALL, label: `All conferences (${list.length})` }, ...conf.group(list).map((g) => ({ value: g.id, label: `${g.name} (${g.teams.length})` }))], see.conf, (v) => { see.conf = v; paint(); }, { 'aria-label': 'Conference on view' }));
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
      const now = shown();
      ui.swap(box, now.map((d) => {
        const has = d.t && film.has(d.t.id);
        const league = h('span');
        const paintLeague = () => ui.swap(league, ui.select([{ value: '', label: conf.NONE }, ...conf.CONFERENCES.map((c) => ({ value: c.id, label: c.name }))], conf.of(d), (v) => { d.conf = v; if (conf.of({ ...d, conf: null }) === v) delete d.conf; if (many) paintPick(); }, { 'aria-label': `Conference of ${d.name || 'the new team'}` }));
        paintLeague();
        const who = d.name || 'the new team';
        return h('div', { class: 'team-line' },
          h('button', { type: 'button', class: 'team-face', 'aria-label': `${d.logo ? 'Change' : 'Add'} the logo of ${who}`, title: d.logo ? 'Change logo' : 'Add logo', onclick: () => choose(d) }, d.logo || d.name ? badge(d) : h('span', { class: 'logo initials empty' }, ui.icon('plus', 18))),
          h('div', { class: 'team-words' },
            h('input', { value: d.name, maxlength: 60, placeholder: 'Team name', 'aria-label': 'Team name', oninput: (e) => { d.name = e.target.value; paintLeague(); } }),
            h('div', { class: 'team-more' }, league, h('input', { value: d.note, maxlength: 80, placeholder: 'Record or ranking', 'aria-label': `Line under ${who}`, oninput: (e) => { d.note = e.target.value; } })),
            d.mixed ? h('p', { class: 'muted small' }, `Some of its matches may be ${d.mixed.join(' or ')}: an earlier version took both for one team. To split them, delete those matches and import their files again.`) : null),
          h('div', { class: 'swatches' }, h('span', {}, swatch(d, 'main', 'Main'), swatch(d, 'second', 'Second'))),
          h('button', { type: 'button', class: 'btn quiet icon-only', 'aria-label': `More for ${who}`, 'aria-haspopup': 'menu', onclick: (e) => ui.menu(e.currentTarget, [
            { label: d.logo ? 'Change logo' : 'Add logo', run: () => choose(d) },
            d.logo ? { label: 'Use the logo’s colors', run: async () => { d.colors = (await read(await (await fetch(d.logo)).blob())).colors || d.colors; paint(); } } : null,
            d.logo ? { label: 'Take logo off', run: () => { d.logo = ''; paint(); } } : null,
            has ? null : { label: 'Remove team', run: () => { list.splice(list.indexOf(d), 1); if (d.t) gone.push(d.t.id); paint(); } },
          ]) }, ui.icon('more')));
      }), now.length ? null : h('p', { class: 'muted' }, list.length ? 'No team here goes by that name.' : 'No teams yet. They come with their first match, or you can add them here.'));
    }
    if (many) paintPick();
    paint();
    const add = () => { list.push({ t: null, name: '', note: '', colors: null, logo: '', fresh: true }); paint(); box.lastElementChild.querySelector('input').focus(); box.lastElementChild.scrollIntoView({ block: 'nearest' }); };
    ui.modal('Teams and logos', h('div', { class: 'form' }, h('p', { class: 'form-note' }, `Teams you play or scout. Logos stay on this computer and in your backups. Conferences are those of the ${conf.SEASON} NCAA Division 1 season: change any that are wrong. Records and rankings are yours to type.`),
      many ? h('div', { class: 'team-sift' }, pickConf, h('input', { type: 'search', placeholder: 'Find a team', 'aria-label': 'Find a team in this list', oninput: (e) => { see.typed = e.target.value; paint(); } })) : null, box,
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
        if (d.conf != null) t.conf = d.conf; else delete t.conf;
        return t;
      });
      if (save.length) await store.put('teams', ...save);
      // A match is named after its two teams, so it follows a new name.
      const moved = store.matchesOf(ws.id).filter((m) => m.title === old.get(m.id) && titleOf(m) !== m.title);
      moved.forEach((m) => { m.title = titleOf(m); });
      if (moved.length) await store.put('matches', ...moved);
      await VB.schools.tidy();
      VB.app.render();
    } }], { class: 'wide' });
  }
  const titleOf = (m) => [m.teamA, m.teamB].map((id) => (store.data.teams.get(id) || {}).name).join(' vs ');

  VB.teams = { FEW, mine: chooseMine, badge, tile, watermark, row, settle, heading, dialog, read, story, initials, choose, titleOf, matchesIn };
})();
