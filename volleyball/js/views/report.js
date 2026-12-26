/* One-page scouting report, laid out for US Letter or A4. */
(function () {
  const VB = window.VB;
  const { h, ui, store, court } = VB;
  const S = VB.stats;

  VB.views.report = function report(root) {
    const cfg = store.settings();
    const team = VB.app.team();
    const all = VB.app.rows();
    root.append(VB.app.scopeHead('Scouting report', all.length ? h('button', { type: 'button', class: 'btn primary', onclick: () => window.print() }, 'Print or save PDF') : null));
    if (!all.length) return root.append(VB.app.noData());
    const matches = VB.app.scopeMatches();
    const runs = court.hasRuns(all);
    const play = (rs, t) => VB.watch(rs, `${team.name}: ${t}`);
    const q = S.summary(all);
    const nums = [...S.groupBy(all, (r) => r.num)].sort((a, b) => b[1].length - a[1].length);
    const posOf = (n) => { const p = team.roster.find((x) => x.num === n); return (p && p.pos) || ''; };
    const watchable = (el, rs, t) => (rs.length ? ui.clickable(el, null, () => play(rs, t)) : el);

    const words = { line: 'line', cross: 'cross', off: 'off-speed', tool: 'tool', hard: 'hard' };
    function facts(num, rows) {
      const shots = S.mix(rows, (r) => r.shotGroup).slice(0, 3).map((m) => `${words[m.id]} (${m.n})`).join(', ');
      const sets = S.mix(rows, (r) => r.type || null).slice(0, 3).map((m) => `${VB.setName(m.id)} (${m.n})`).join(', ');
      const zones = S.mix(rows.filter((r) => typeof r.zone9 === 'number'), (r) => r.zone9);
      const best = num && S.attackerTells(all, num, '').filter((t) => t.z >= 1.3 && t.family !== 'overall' && t.n >= cfg.minN)[0];
      return [['Sets', sets], ['Shots', shots], zones.length ? ['Lands', zones.slice(0, 2).map((m) => `zone ${m.id} (${m.n})`).join(', ')] : null,
        best ? ['Tell', `${best.cond} ${best.outcome}, ${best.k} of ${best.n}`] : null].filter((x) => x && x[1]);
    }
    const card = (title, tag, rs, lines) => {
      const x = S.summary(rs);
      const small = x.ta < cfg.minN;
      return h('article', { class: 'sheet-card' },
        h('header', {}, h('h3', {}, VB.views.named(title)), VB.views.pos(tag)),
        h('p', { class: 'sheet-line' + (small ? ' dim' : '') }, h('b', {}, String(x.ta)), ' att ', h('b', { class: small || rs === all ? '' : VB.views.hitTone.kill(rs, all) }, S.pct(x.killPct)), ' kill ', h('b', { class: small || rs === all ? '' : VB.views.hitTone.eff(rs, all) }, S.eff(x.eff)), ' eff', small ? h('em', { class: 'flag' }, 'small sample') : null),
        h('div', { class: 'sheet-art' }, watchable(h('div', {}, court.mini(rs, { px: 106, still: true, view: { x0: -1.6, x1: 10.6, y0: runs ? -7.6 : -4.8, y1: 10.4 } })), rs, title), h('div', {}, court.hitChart(rs, { px: 112, compact: true, minN: cfg.minN, onplay: play }))),
        h('dl', {}, lines.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])));
    };
    // Too few swings to say anything about: named in one line instead of a card.
    const main = nums.filter(([, rs]) => rs.length >= 5).slice(0, 6);
    const others = nums.filter((x) => !main.includes(x));
    const cards = main.map(([n, rs]) => card(VB.app.who(n), posOf(n), rs, facts(n, rs)));
    if (cards.length < 6) cards.push(card('Whole team', '', all, facts(null, all)));

    const sets = all.filter((r) => r.type !== 'Dump');
    const setBy = S.setters(sets, cfg.minN).main.filter((m) => posOf(m.id) === 'S').slice(0, 2);
    const filed = all.filter((r) => r.a.src).length;
    const origin = !filed ? 'tagged by hand' : filed === all.length ? 'from an imported stats file' : `${filed} imported, ${all.length - filed} tagged by hand`;
    const top = (rs, key, name) => S.mix(rs, key).slice(0, 3).map((m) => `${name(m.id)} ${rs.length >= cfg.minN ? S.pct(m.share) : `${m.n}/${rs.length}`}`).join(', ');
    const lines = [
      ...[1, 6, 5, 4, 3, 2].map((n) => [`Rotation ${n}`, sets.filter((r) => r.rot === n)]),
      ...VB.PHASES.map((p) => [p.label, sets.filter((r) => r.phase === p.id)]),
      ...(setBy.length > 1 ? setBy.map((m) => [`#${m.id} sets`, m.rows]) : []),
      ['3 pass', sets.filter((r) => r.pass === 3)], ['0–1 pass', sets.filter((r) => r.pass != null && r.pass < 2)], ['Late in sets', sets.filter((r) => r.stage === 'late')],
    ].filter(([, rs]) => rs.length);
    const laneBar = (rs) => h('span', { class: 'mix' }, VB.LANES.map((l) => { const n = rs.filter((r) => r.lane === l.id).length; return n ? h('i', { style: { flex: `${n} 0 0`, background: l.color }, title: `${l.label} ${S.pct(n / rs.length)}` }) : null; }));
    const tells = S.teamTells(all, VB.app.who, { limit: 5, least: cfg.minN });

    const key = 'notes:' + team.id;
    const notes = h('div', { class: 'sheet-notes', contenteditable: 'plaintext-only', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Game plan notes', 'data-placeholder': 'Click to write the game plan: who to front, where to dig, who to serve.' });
    notes.textContent = store.kv[key] || '';
    notes.addEventListener('input', () => store.setKV(key, notes.innerText.trimEnd()));

    const base = VB.app.against();
    const kpi = (label, big, sub, tone) => h('div', { class: tone || null }, h('span', {}, label), h('strong', {}, big), h('small', {}, sub));
    const [qi, qo, qf, qt] = [(r) => r.pass >= 2, (r) => r.pass != null && r.pass < 2, (r) => r.phase === 'first', (r) => r.phase === 'trans'].map((f) => S.summary(all.filter(f)));
    const T = VB.views.hitTone;
    const by = (f) => (all.filter(f).length < cfg.minN ? '' : T.kill(all.filter(f), base.filter(f)));
    const off = all.filter((r) => r.shotGroup === 'off').length;
    const known = all.filter((r) => r.shotGroup).length;
    root.append(h('div', { class: 'sheet-wrap' }, h('article', { class: 'sheet' },
      h('header', { class: 'sheet-head' }, VB.teams.watermark(team), team.logo ? VB.teams.tile(team) : null, h('div', {}, h('h1', {}, team.name), h('p', {}, 'Attack scouting report')),
        h('p', {}, matches.map((m) => m.title).join('; '), h('br'), `${ui.count(q.ta, 'attack')}, ${origin}`)),
      h('div', { class: 'sheet-kpis' }, kpi('Kill %', S.pct(q.killPct), `${q.k} of ${q.ta}`, T.kill(all, base)), kpi('Efficiency', S.eff(q.eff), `${q.errs} errors`, T.eff(all, base)), kpi('First ball kill %', S.pct(qf.killPct), `${qf.k} of ${qf.ta}`, by((r) => r.phase === 'first')), kpi('Transition kill %', S.pct(qt.killPct), `${qt.k} of ${qt.ta}`, by((r) => r.phase === 'trans')), kpi('2–3 pass kill %', S.pct(qi.killPct), `${qi.k} of ${qi.ta}`, by((r) => r.pass >= 2)), kpi('0–1 pass kill %', S.pct(qo.killPct), `${qo.k} of ${qo.ta}`, by((r) => r.pass != null && r.pass < 2)), kpi('Tips and rolls', S.pct(known ? off / known : null), `${off} of ${known}`)),
      h('div', { class: 'sheet-cards' }, cards),
      others.length ? h('p', { class: 'sheet-also' }, 'Also attacked: ' + others.map(([n, rs]) => `${VB.app.who(n)} (${rs.length})`).join(', ')) : null,
      h('div', { class: 'sheet-cols' },
        h('section', {}, h('h2', {}, 'Who gets the ball'), h('table', {}, h('thead', {}, h('tr', {}, ['', 'Sets', 'Where', 'Top targets', 'Top sets'].map((x) => h('th', { scope: 'col' }, x)))),
          h('tbody', {}, lines.map(([label, rs]) => watchable(h('tr', { class: rs.length < cfg.minN ? 'small-n' : '' }, h('th', { scope: 'row' }, label), h('td', {}, String(rs.length)), h('td', { class: 'sheet-lanes' }, laneBar(rs)), h('td', {}, top(rs, (r) => r.num || null, (n) => '#' + n)), h('td', {}, top(rs, (r) => r.type || null, VB.setName))), rs, label.toLowerCase()))))),
        h('section', {}, h('h2', {}, 'Strongest tells'), h('ul', {}, tells.map((t) => watchable(h('li', {}, h('b', {}, t.who === 'Setter' ? t.cond[0].toUpperCase() + t.cond.slice(1) : `${t.who}${t.cond === 'overall' ? '' : ' ' + t.cond}`), ` ${t.outcome}, ${t.k} of ${t.n}`), t.rows, t.cond)), tells.length ? null : h('li', {}, 'Nothing lopsided enough yet.')),
          h('h2', {}, 'Game plan'), notes)),
      h('footer', {}, `${runs ? 'Maps show the approach (thin line), average run (thick) and ball' : 'Maps show the ball from contact to landing'}: orange dot kill, ring dug, cross error. Zones are the defense's. Rotation is the setter's zone. Efficiency is (kills − errors − blocked) / attempts. Faded or counted: under ${cfg.minN}. Blue: better than the teams they faced, or for a hitter, than the team. Red: worse. Where: `, VB.LANES.map((l) => h('span', { class: 'sheet-key' }, h('i', { style: { background: l.color } }), l.label.toLowerCase()))))));
  };
})();
