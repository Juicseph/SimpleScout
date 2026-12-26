/* Lineups: how the team does with a player on the floor and without them, alone or together. */
(function () {
  const VB = window.VB;
  const { h, ui, store } = VB;
  const S = VB.stats;
  let picked = [];
  let tab = 'with';
  let of = null;

  const gapText = (d) => (d == null ? '–' : `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(Math.round(d * 100))}`);

  VB.views.oncourt = function oncourt(root) {
    const team = VB.app.team();
    const cfg = store.settings();
    root.append(VB.app.scopeHead('Lineups'));
    const got = VB.app.touches();
    const points = team ? VB.points.list(got.all, team.id).filter((r) => r.six.length === 6) : [];
    if (!points.length) return root.append(VB.app.noTouches('line-ups'));
    root.append(h('div', { class: 'picks' }, ui.segmented([{ value: 'with', label: 'With and without' }, { value: 'subs', label: 'Substitutions' }], tab, (v) => { tab = v; VB.app.render(); }, 'With and without a player, or substitutions')));
    if (tab === 'subs') return VB.views.subs(root, { points, team, play: (rs, t) => VB.watch(rs, `${team.name}: ${t}`), minN: cfg.minN });
    const file = (n) => got.matches.map((m) => ((store.ralliesOf(m.id).teams[m.teamA === team.id ? 'A' : 'B'].players || {})[n])).find(Boolean) || {};
    const posOf = (n) => (team.roster.find((p) => p.num === n) || {}).pos || file(n).pos || null;
    const libero = got.matches.some((m) => Object.values(store.ralliesOf(m.id).teams[m.teamA === team.id ? 'A' : 'B'].players || {}).some((p) => p.libero));
    const ctx = { middle: (n) => posOf(n) === 'MB', libero };
    const nums = VB.onoff.players(points, ctx);
    if (of !== team.id) { of = team.id; picked = []; }
    picked = picked.filter((n) => nums.includes(n));
    const play = (rs, t) => VB.watch(rs, `${team.name}: ${t}`);
    const names = (ns) => ns.map((n) => '#' + n).join(' and ');
    const label = (x) => (x.nums.length > 1 ? names(x.nums) : VB.app.who(x.nums[0]));
    const singles = VB.onoff.merged(nums.map((n) => VB.onoff.split(points, [n], ctx)));
    const enough = (x) => x.gap && x.on.rows.length >= cfg.minN && x.off.rows.length >= cfg.minN;
    const tone = (g, x) => (x && !enough(x) ? '' : VB.tone.grade(g.z));
    const rate = (p) => (p.n ? S.pct(p.k / p.n) : '–');

    root.append(h('p', { class: 'lede' }, `${ui.count(points.length, 'rally', 'rallies')} with a line-up in the file.${VB.views.leftOut(got.without)} Click any number to watch those rallies.`));

    /* ---- pick a player or a group ---- */
    const pickBox = h('section', { class: 'oo-pick' }, h('div', { class: 'sec-head' }, h('h2', {}, picked.length ? `With ${names(picked)} on the floor` : 'Pick a player, or two or three together')),
      h('div', { class: 'chips' }, nums.map((n) => { const on = picked.includes(n); return h('button', { type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), disabled: !on && picked.length >= 3, onclick: () => { picked = on ? picked.filter((x) => x !== n) : [...picked, n]; VB.app.render(); } }, VB.app.who(n)); }),
        picked.length ? h('button', { type: 'button', class: 'linkbtn', onclick: () => { picked = []; VB.app.render(); } }, 'Clear') : null));
    root.append(pickBox);
    if (picked.length) {
      const x = VB.onoff.split(points, picked, ctx);
      const who = names(picked);
      const side = (title, p, cls) => h('div', { class: 'oo-side ' + cls }, h('h3', {}, title), h('p', { class: 'muted small' }, ui.count(p.rows.length, 'rally', 'rallies')),
        p.rows.length ? h('dl', {}, ...[['Side-out', p.receive, 'receiving'], ['Points on serve', p.serve, 'serving']].flatMap(([label, q, t]) => [h('dt', {}, label), h('dd', {}, ui.clickable(h('b', {}, rate(q)), `${label} ${rate(q)}. Watch.`, () => q.rows.length && play(q.rows, `${title.toLowerCase()}, ${t}`)), h('small', {}, ` ${q.k} of ${q.n}`))])) : null);
      pickBox.append(h('div', { class: 'oo-two' }, side(`${who} on`, x.on, 'on'), side(picked.length > 1 ? 'Not all of them on' : `${who} off`, x.off, 'off'),
        h('div', { class: 'oo-gap ' + tone(x.gap || { z: 0 }, x) }, h('strong', {}, x.gap ? gapText(x.gap.d) : '–'), h('span', {}, x.gap ? 'points of every 100 rallies, half of them serving' : 'Too few rallies on one side to compare'),
          x.fair.d != null && x.fair.n >= 20 ? h('span', {}, `${gapText(x.fair.d)} in the same rotations only (${x.fair.n} rallies)`) : x.gap ? h('span', {}, 'They were never on and off in the same rotation, so this gap could be the rotation, not the player') : null)));
    }

    /* ---- everyone ---- */
    const row = (x, label) => {
      const few = !enough(x);
      const c = (p, say) => ({ text: rate(p), rows: p.rows, say });
      return { label, n: x.on.rows.length, rows: x.on.rows, cells: [String(x.on.rows.length), c(x.on.receive, 'on, receiving'), c(x.off.receive, 'off, receiving'), c(x.on.serve, 'on, serving'), c(x.off.serve, 'off, serving'),
        x.off.rows.length < cfg.minN ? 'Always on' : few ? '–' : { text: gapText(x.gap.d), tone: tone(x.gap) }, x.fair.n >= 20 ? { text: gapText(x.fair.d), tone: VB.tone.grade(x.fair.z) } : '–'] };
    };
    const COLS = ['Rallies on', 'Side-out on', 'off', 'Serving on', 'off', 'Gap', 'Same rotation'];
    root.append(h('section', {}, h('h2', {}, 'Player by player'), VB.views.sheet('Player', COLS, singles.map((x) => ({ ...row(x, label(x)), hint: x.nums.length > 1 ? 'always on together' : null })), play, cfg.minN, 'oo'), VB.views.toneKey('without them'),
      h('p', { class: 'muted small' }, `The gap is points won in 100 rallies, serving and receiving counted alike. “Same rotation” compares only rallies where the player was on and off in one rotation, which is the fairer number: some rotations are stronger whoever plays.${libero ? ' The file does not list the libero in the six, so a middle counts as off in the back row unless serving, and the libero cannot be judged.' : ''}`)));
    const least = Math.max(20, cfg.minN);
    const pairs = VB.onoff.merged(VB.onoff.pairs(points, ctx, least).filter((x) => x.fair.n >= 20), singles);
    if (pairs.length) {
      const top = pairs.length > 10 ? [...pairs.slice(0, 5), ...pairs.slice(-5)] : pairs;
      root.append(h('section', {}, h('h2', {}, pairs.length > 10 ? 'Pairs: the five best and five worst gaps' : 'Pairs'), VB.views.sheet('Together', COLS, top.map((x) => row(x, names(x.nums))), play, cfg.minN, 'oo')));
    }
    const ms = got.matches.length;
    root.append(h('p', { class: 'muted small' }, ms < 4 ? `This is ${ms === 1 ? 'one match' : `${ms} matches`}. Most of these gaps would move a lot with more film, so treat them as questions to look into, not answers.` : 'Gaps with no color are too small to tell from luck.'));
  };
})();
