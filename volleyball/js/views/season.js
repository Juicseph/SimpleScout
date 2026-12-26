/* Season: the same numbers match by match, for the team and for each player, with what luck alone explains. And goals for players, on those numbers. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store } = VB;
  const Q = VB.season;
  let who = '';
  let ofTeam = null;
  let sheet = 'hit';
  let tab = 'all';
  const form = { num: '', key: 'hit' };

  const day = (m) => new Date(m.date + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  VB.views.season = function season(root) {
    const cfg = store.settings();
    const team = VB.app.team();
    root.append(VB.app.scopeHead('Season'));
    const ms = VB.app.scopeMatches().slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const data = ms.map((m) => { const raw = store.attacksOf(m.id); return Q.read(m, VB.stats.enrichAll(raw, m, cfg.setTypes), store.ralliesOf(m.id), raw, team.id); }).filter((d) => d.own.length || d.points.length);
    if (!data.length) return root.append(VB.app.noData());
    if (ofTeam !== team.id) { who = ''; ofTeam = team.id; }
    const versus = (m) => store.data.teams.get(m.teamA === team.id ? m.teamB : m.teamA).name;
    const score = (d) => (d.sets && (d.sets[0] || d.sets[1]) ? `${d.sets[0] > d.sets[1] ? 'Won' : d.sets[0] < d.sets[1] ? 'Lost' : 'Even at'} ${d.sets.join('–')}` : '');
    const nums = [...new Set(data.flatMap((d) => [...d.own, ...d.passes, ...d.serves].map((r) => r.num)))].filter(Boolean).sort((a, b) => a - b);
    if (who && !nums.includes(who)) who = '';
    const name = () => (who ? VB.app.who(who) : team.name);
    const play = (rows, t) => VB.watch(rows, t);
    const without = data.filter((d) => !d.points.length).length;
    const quick = data.filter((d) => !d.own.length && d.points.length && d.points.every((r) => r.quick)).length;
    const kinds = Q.METRICS.filter((k) => (who ? k.player : k.team));
    const tracks = kinds.map((k) => Q.track(k, data, who || null, cfg.minN)).filter(Boolean);
    // One line a match, latest first: measures that belong to one night move together.
    const moved = data.map((d) => ({ d, hits: tracks.flatMap((t) => t.list.filter((x) => x.out && x.m === d.m).map((x) => ({ t, x }))) })).filter((q) => q.hits.length).reverse();
    const many = data.length > 2;
    root.append(h('div', { class: 'picks' }, ui.segmented([{ value: 'all', label: 'Match by match' }, { value: 'goals', label: 'Player goals' }], tab, (v) => { tab = v; VB.app.render(); }, 'Match by match, or player goals')));
    const goals = (store.kv.goals || {})[team.id] || {};
    const goalOf = (num, key) => (goals[num] || {})[key];
    if (tab === 'goals') return goalPage();

    root.append(h('p', { class: 'lede' }, `${data.length > 1 ? `${data.length} matches, oldest first.` : 'One match so far.'}${without ? ` ${without} without every touch tagged ${without > 1 ? 'have' : 'has'} hitting numbers only.` : ''}${quick ? ` ${data.length > 1 ? `${quick} tagged by who won ${quick > 1 ? 'have' : 'has'}` : 'It is tagged by who won, so it has'} side-out and points on serve only.` : ''} Click any number to watch those clips.`),
      many ? '' : h('p', { class: 'muted' }, data.length === 1 ? 'Charts start with the second match, and the ranges for what luck explains with the third.' : 'The gray ranges, for what luck alone explains, start with the third match.'),
      h('div', { class: 'sec-head' }, h('h2', {}, name()), h('span', { class: 'grow' }),
        !nums.length ? null : ui.select([{ value: '', label: 'Whole team' }, ...nums.map((n) => ({ value: n, label: VB.app.who(n) }))], who, (v) => { who = v; VB.app.render(); }, { 'aria-label': 'Whole team or one player' })));

    if (many) {
      root.append(h('div', { class: 'moved' }, h('strong', {}, moved.length ? 'More than luck explains' : 'Nothing here moved more than luck explains.'),
        moved.length ? h('ul', {}, moved.map(({ d, hits }) => h('li', {}, h('b', {}, `${versus(d.m)}, ${day(d.m)}`), h('span', { class: 'moved-hits' }, hits.map(({ t, x }) => h('span', {}, h('button', { type: 'button', class: 'linkbtn', onclick: () => play(x.rows, `${name()}: ${t.metric.label.toLowerCase()}, ${versus(x.m)}`) },
          `${t.metric.label} ${t.metric.fmt(x.v)}`), ` ${x.good ? 'better' : 'worse'} than the usual ${t.metric.fmt(t.mean)}`)))))) : '',
        h('p', { class: 'muted' }, 'Marked when a number falls outside its gray range. If nothing had changed, that would still happen about 1 time in 100, so over a season expect a mark or two from luck. A mark does not say why: a strong opponent counts the same as a bad night.')));
    }

    if (data.length > 1) root.append(h('div', { class: 'trends' }, tracks.map((t) => chart(t))));

    function tipFor(t, x) {
      return [h('strong', {}, `${t.metric.fmt(x.v)} against ${versus(x.m)}`), h('div', {}, `${day(x.m)}, over ${x.n} ${t.metric.of}`),
        t.ranges ? h('div', {}, `Luck alone: ${t.metric.fmt(x.lo)} to ${t.metric.fmt(x.hi)}`) : null, x.few ? h('div', {}, 'Small sample') : null,
        x.out ? h('div', {}, x.good ? 'Better than usual' : 'Worse than usual') : null, h('div', { class: 'tip-dim' }, 'Click to watch')];
    }

    /* One measure. Gray bars: the range for each match. The thin line is the average of all of them. */
    function chart(t, whose = who, bare = false) {
      const k = t.metric;
      const goal = whose ? goalOf(whose, k.key) : null;
      const [W, H, L, R, T, B] = [340, 168, 42, 8, 16, 38];
      const seen = t.list.flatMap((x) => (t.ranges && !x.few ? [x.v, x.lo, x.hi] : [x.v]));
      if (goal != null) seen.push(goal);
      let [lo, hi] = [Math.min(...seen, t.mean), Math.max(...seen, t.mean)];
      const pad = Math.max((hi - lo) * 0.1, (k.least - hi + lo) / 2);
      [lo, hi] = [Math.max(lo - pad, k.ends[0]), Math.min(hi + pad, k.ends[1])];
      const y = (v) => T + (1 - (Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - T - B);
      const gap = (W - L - R) / data.length;
      const x = (i) => L + gap * (i + 0.5);
      const step = [0.02, 0.05, 0.1, 0.2, 0.25, 0.5, 1].find((q) => (hi - lo) / q <= 4.2) || 1;
      const ticks = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) ticks.push(Math.abs(v) < 1e-9 ? 0 : v);
      const wide = Math.min(26, gap * 0.7);
      const el = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'trend', role: 'group', 'aria-label': `${k.label}, match by match` });
      for (const v of ticks) el.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'tr-grid' }), s('text', { x: L - 7, y: y(v) + 4, class: 'tr-tick end' }, k.fmt(v)));
      if (t.ranges) for (const p of t.list) if (!p.few) el.append(s('rect', { x: x(p.i) - wide / 2, width: wide, y: y(p.hi), height: Math.max(1, y(p.lo) - y(p.hi)), rx: 3, class: 'tr-range' }));
      el.append(s('line', { x1: L, x2: W - R, y1: y(t.mean), y2: y(t.mean), class: 'tr-mean' }));
      if (goal != null) el.append(s('line', { x1: L, x2: W - R, y1: y(goal), y2: y(goal), class: 'tr-goal' }), s('text', { x: W - R, y: y(goal) - 5, class: 'tr-tick end tr-goal-t' }, `Goal ${k.fmt(goal)}`));
      t.list.forEach((p, j) => { const q = t.list[j - 1]; if (q && q.i === p.i - 1) el.append(s('line', { x1: x(q.i), y1: y(q.v), x2: x(p.i), y2: y(p.v), class: 'tr-line' })); });
      const every = Math.ceil(46 / gap);
      data.forEach((d, i) => { if (i % every === 0) el.append(s('text', { x: x(i), y: H - 7, class: 'tr-tick mid' }, day(d.m))); });
      for (const p of t.list) {
        const g = s('g', { class: 'tr-dot' + (p.out ? ' out' + (p.good ? ' up' : '') : '') + (p.few ? ' few' : '') + (goal != null && VB.goals.meets(p.v, goal, k) ? ' met' : '') }, s('rect', { x: x(p.i) - gap / 2, width: gap, y: 0, height: H, class: 'tr-hit' }), s('circle', { cx: x(p.i), cy: y(p.v), r: p.out ? 5.5 : 4.5 }));
        if (p.out) g.append(s('text', { x: x(p.i), y: y(p.v) + (p.out > 0 ? -10 : 18), class: 'tr-val' }, k.fmt(p.v)));
        ui.tip(g, () => tipFor(t, p));
        el.append(ui.clickable(g, `${k.label} ${k.fmt(p.v)} against ${versus(p.m)}, ${p.n} ${k.of}. Watch.`, () => play(p.rows, `${whose ? VB.app.who(whose) : team.name}: ${k.label.toLowerCase()}, ${versus(p.m)}`)));
      }
      if (bare) return el;
      return h('section', { class: 'trend-box' }, h('div', { class: 'trend-head' }, h('h3', {}, k.label), h('strong', {}, k.fmt(t.mean))), h('p', { class: 'muted' }, `${t.n} ${k.of}${k.up ? '' : ', lower is better'}`), el);
    }

    /* ---------- goals ---------- */
    function save(num, key, v) {
      const mine = JSON.parse(JSON.stringify(goals));
      if (v == null) { delete mine[num][key]; if (!Object.keys(mine[num]).length) delete mine[num]; } else mine[num] = { ...(mine[num] || {}), [key]: v };
      return store.setKV('goals', { ...(store.kv.goals || {}), [team.id]: mine }).then(() => VB.app.render());
    }
    // Whoever swings most is the likeliest one to have a goal.
    function busiest(of) {
      const k = Q.METRICS.find((x) => x.key === 'hit');
      const swings = (n) => (Q.track(k, data, n, cfg.minN) || { n: 0 }).n;
      return of.length ? of.reduce((a, n) => (swings(n) > swings(a) ? n : a)) : undefined;
    }
    function goalPage() {
      const list = Q.METRICS.filter((k) => k.player);
      // Everyone on the roster can have a goal, before the first match too.
      const everyone = [...new Set([...nums, ...team.roster.map((p) => p.num)])].filter(Boolean).sort((a, b) => a - b);
      if (!everyone.length) return root.append(h('p', { class: 'blank-line' }, 'No players yet. Add them under Rosters in the film room first.'));
      if (!everyone.includes(form.num)) form.num = who || busiest(everyone);
      const k = list.find((x) => x.key === form.key);
      const now = Q.track(k, data, form.num, cfg.minN);
      const set = goalOf(form.num, k.key);
      const box = h('input', { type: 'text', inputmode: 'decimal', class: 'goal-in', 'aria-label': 'Target', placeholder: { hit: '.250', pass: '2.20', opass: '1.80', ace: '8', miss: '10' }[k.key] || '35', value: set != null ? VB.goals.typed(set, k) : '', autocomplete: 'off' });
      const err = h('p', { class: 'form-err', role: 'status' });
      const share = k.ends[0] === 0 && k.ends[1] === 1;
      const add = (e) => {
        e.preventDefault();
        const v = VB.goals.parse(box.value, k);
        if (v == null) { err.textContent = share ? 'Type a percentage, like 35.' : k.key === 'hit' ? 'Type a hitting efficiency, like .250.' : 'Type a pass average from 0 to 3, like 2.2.'; return box.focus(); }
        save(form.num, k.key, v).then(() => ui.toast(`Goal for ${VB.app.who(form.num)}: ${k.label.toLowerCase()}, ${k.fmt(v)}${k.up ? '' : ' or less'}`));
      };
      root.append(h('p', { class: 'lede' }, 'Pick a player, a number and a target. Every match you add is held against it. Goals stay on this computer and are part of your backups.'),
        h('form', { class: 'goal-form no-print', onsubmit: add },
          ui.select(everyone.map((n) => ({ value: n, label: VB.app.who(n) })), form.num, (v) => { form.num = v; VB.app.render(); }, { 'aria-label': 'Player' }),
          ui.select(list.map((x) => ({ value: x.key, label: x.label })), form.key, (v) => { form.key = v; VB.app.render(); }, { 'aria-label': 'What to improve' }),
          h('label', { class: 'goal-box' }, h('span', {}, k.up ? 'At least' : 'At most'), box, share ? h('span', {}, '%') : null),
          h('button', { type: 'submit', class: 'btn primary' }, set != null ? 'Change goal' : 'Set goal'),
          h('span', { class: 'muted' }, now ? `So far ${k.fmt(now.mean)} on ${now.n} ${k.of}` : `No ${k.of} yet`)), err);

      const who_ = everyone.filter((n) => goals[n] && Object.keys(goals[n]).length);
      if (!who_.length) return root.append(h('p', { class: 'blank-line' }, `No goals for ${team.name} yet.`));
      for (const n of who_) {
        root.append(h('section', { class: 'goal-player' }, h('h2', {}, VB.views.named(VB.app.who(n)), VB.views.pos((team.roster.find((p) => p.num === n) || {}).pos)), h('div', { class: 'trends' }, list.filter((x) => goalOf(n, x.key) != null).map((x) => {
          const goal = goalOf(n, x.key);
          const t = Q.track(x, data, n, cfg.minN);
          const tools = h('button', { type: 'button', class: 'btn small icon-only no-print', 'aria-haspopup': 'menu', 'aria-label': `More for this goal: ${VB.app.who(n)}, ${x.label.toLowerCase()}`, onclick: (e) => ui.menu(e.currentTarget, [
            { label: 'Change goal', run: () => { form.num = n; form.key = x.key; VB.app.render(); const el = document.querySelector('.goal-in'); el.focus(); el.select(); } }, { label: 'Remove goal', run: () => save(n, x.key, null).then(() => ui.toast('Goal removed', { label: 'Undo', run: () => save(n, x.key, goal) })) }]) }, ui.icon('more'));
          const head = h('div', { class: 'trend-head' }, h('h3', {}, `${x.label} `, h('span', { class: 'goal-to' }, `${x.fmt(goal)}${x.up ? '' : ' or less'}`)), tools);
          if (!t) return h('section', { class: 'trend-box goal' }, head, h('p', { class: 'muted' }, `No ${x.of} in this film yet.`));
          const g = VB.goals.status(t, goal);
          const small = g.n < cfg.minN;
          return h('section', { class: 'trend-box goal' }, head,
            h('p', { class: 'goal-now' }, ui.clickable(h('b', { class: small ? '' : g.met ? 'met' : 'not' }, x.fmt(g.now)), `${x.label} ${x.fmt(g.now)} over all of them. Watch.`, () => play(t.rows, `${VB.app.who(n)}: ${x.label.toLowerCase()}`)), ` on ${g.n} ${x.of}. `, small ? 'Small sample.' : g.met ? 'There.' : 'Not there yet.'),
            chart(t, n, true),
            h('p', { class: 'muted' }, g.list.length > 1 ? `Reached in ${g.times} of ${g.list.length} matches. ` : '', g.need ? `Last match, ${versus(g.last.m)}: ${g.need} would have got there.` : `Reached in the last match, ${versus(g.last.m)}.`));
        }))));
      }
      root.append(h('p', { class: 'muted small goal-note' }, 'One match is a small sample: over 25 swings, hitting .100 above or below usual is ordinary luck. Judge a goal over several matches.'));
    }

    /* Tables: the same numbers, for reading across. */
    const heads = () => data.map((d) => h('span', { class: 'mhead' }, day(d.m), h('small', {}, versus(d.m)), h('small', {}, score(d))));
    const cell = (t, d, label) => {
      const x = t && t.list.find((p) => p.m === d.m);
      if (!x) return h('td', {}, '–');
      const tone = t.ranges && !x.few ? VB.tone.grade(((x.v - t.mean) / (x.hi - x.lo)) * 5.15, !t.metric.up) : ''; // the range is 99% wide
      const td = h('td', { class: 'own' + (x.few ? ' few' : '') + (x.out ? ' out' + (x.good ? ' up' : '') : '') + (tone ? ' tone ' + tone : '') }, h('span', {}, t.metric.fmt(x.v)), h('small', {}, x.out ? (x.good ? 'better' : 'worse') : String(x.n)));
      ui.tip(td, () => tipFor(t, x));
      return ui.clickable(td, `${label}, ${t.metric.label} ${t.metric.fmt(x.v)} against ${versus(d.m)}. Watch.`, () => play(x.rows, `${label}: ${t.metric.label.toLowerCase()}, ${versus(d.m)}`));
    };
    // With one match the total is that match, and one column says it.
    const whole = (t, label) => (data.length < 2 ? null : ui.clickable(h('td', { class: 'own all' + (t.n < cfg.minN ? ' few' : '') }, t.metric.fmt(t.mean), h('small', {}, String(t.n))), `${label}, ${t.metric.label} ${t.metric.fmt(t.mean)} over all of them. Watch.`, () => play(t.rows, `${label}: ${t.metric.label.toLowerCase()}`)));
    const table = (first, lines) => h('div', { class: 'tablewrap' }, h('table', { class: `plain season${data.length < 2 ? ' solo' : ''}` },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, first), data.length > 1 ? h('th', { scope: 'col' }, 'All') : null, heads().map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, lines)));
    root.append(h('section', {}, h('h2', {}, 'Every match'), table(name(), tracks.map((t) => h('tr', {}, h('th', { scope: 'row' }, t.metric.label), whole(t, name()), data.map((d) => cell(t, d, name()))))), many ? VB.views.toneKey('their own average') : ''));

    const forPlayers = Q.METRICS.filter((k) => k.player && data.some((d) => k.rows(d, null).length));
    if (!forPlayers.length) return; // rallies tagged by who won say nothing about a player's touches
    if (!forPlayers.some((k) => k.key === sheet)) sheet = forPlayers[0].key;
    const k = forPlayers.find((q) => q.key === sheet);
    const lines = nums.map((n) => ({ n, t: Q.track(k, data, n, cfg.minN) })).filter((x) => x.t).sort((a, b) => b.t.n - a.t.n);
    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Every player'), h('span', { class: 'grow' }),
      ui.segmented(forPlayers.map((q) => ({ value: q.key, label: q.label.replace(', 0 to 3', '') })), sheet, (v) => { sheet = v; VB.app.render(); }, 'What to compare')),
      h('p', { class: 'muted' }, `The small number is how many ${k.of}. Gray means fewer than ${cfg.minN}.`),
      table('Player', lines.map(({ n, t }) => h('tr', { class: n === who ? 'on' : '' }, h('th', { scope: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => { who = n; VB.app.render(); scrollTo(0, 0); } }, VB.views.named(VB.app.who(n)))), whole(t, VB.app.who(n)), data.map((d) => cell(t, d, VB.app.who(n))))))));
  };
})();
