/* Set speed: seconds from the setter's hands to the hitter, by set, hitter and setter. */
(function () {
  const VB = window.VB;
  const { h, s, ui, store, court } = VB;
  const S = VB.stats;
  const T = VB.touches;
  const { setName } = VB;

  VB.views.tempo = function tempo(root) {
    const cfg = store.settings();
    const team = VB.app.team();
    const all = VB.app.rows();
    // A setter's own attack is not a set to anyone.
    const sets = all.filter((r) => r.type !== 'Dump');
    const times = new Map();
    for (const m of VB.app.scopeMatches()) for (const [id, t] of T.setTimes(store.ralliesOf(m.id), store.attacksOf(m.id))) times.set(id, t);
    const timed = sets.filter((r) => times.has(r.id)).map((r) => ({ ...r, sec: times.get(r.id) }));
    const setters = S.setters(timed, 5).main;
    const who = setters.some((m) => m.id === VB.views.oneSetter) ? VB.views.oneSetter : '';
    root.append(VB.app.scopeHead('Setter', setters.length > 1 ? ui.select([{ value: '', label: 'Every setter' }, ...setters.map((m) => ({ value: m.id, label: VB.app.who(m.id) }))], who, (v) => { VB.views.oneSetter = v; VB.app.render(); }, { 'aria-label': 'Setter' }) : null), VB.views.setterTabs('tempo'));
    if (!all.length) return root.append(VB.app.noData());
    if (!timed.length) {
      return root.append(h('div', { class: 'blank-state' }, h('h2', {}, 'No set times in this film'),
        h('p', {}, 'Set speed needs times to a fraction of a second. They are in the .xml: a .dvw alone only has whole seconds. Find all missing on the Matches page adds the .xml to matches you already have.')));
    }
    const rows = who ? timed.filter((r) => r.setNo === who) : timed;
    const subject = who ? VB.app.who(who) : team.name;
    const play = (rs, t) => VB.watch(rs, `${subject}: ${t}`);
    const avg = (rs) => T.mean(rs.map((r) => r.sec));
    const { secs } = VB.views;
    const laneOf = (m) => VB.views.laneOf(m.rows) || '';
    const byType = S.mix(rows, (r) => r.type || null).map((m) => ({ ...m, avg: avg(m.rows) }));
    const untimed = (who ? sets.filter((r) => r.setNo === who) : sets).length - rows.length;

    root.append(h('p', { class: 'lede' }, `Seconds from the setter's hands to the hitter, for ${rows.length} of ${subject}'s sets.${untimed ? ` ${untimed} have no exact time.` : ''} Click anything to watch it.`),
      VB.views.numbers(byType.slice(0, 5).map((m) => [setName(m.id), secs(m.avg), ui.count(m.n, 'set'), m.rows, m.n, 'lane:' + laneOf(m)]), play, cfg.minN), VB.views.laneKey());

    root.append(h('section', {}, h('div', { class: 'sec-head' }, h('h2', {}, 'Every set')), VB.views.strip(byType.slice().sort((a, b) => a.avg - b.avg).map((m) => ({ ...m, label: setName(m.id), name: setName(m.id) })), {
      title: 'Every set by time', value: (r) => r.sec, step: 0.2, tick: (v) => v.toFixed(1), unit: ' s', text: (v) => `${v.toFixed(2)} s`, color: (t) => VB.laneColor(laneOf(t)), mark: (r) => r.result, play,
      tip: (r) => [court.describe(r), `Set ${r.set}, ${r.own}–${r.opp}${r.setNo ? `, set by #${r.setNo}` : ''}`],
    }), court.resultLegend(rows.map((r) => ({ a: { path: [] } })))));

    root.append(VB.views.beatTheBlock(rows, { subject, play, minN: cfg.minN }) || '');

    const compare = byType.filter((m) => m.n >= 4).map((m) => {
      const { mid, quick, slow } = T.halves(m.rows);
      const [q, w] = [S.summary(quick), S.summary(slow)];
      const gap = q.killPct == null || w.killPct == null ? null : Math.round((q.killPct - w.killPct) * 100);
      const part = (rs, x, say) => ({ text: `${S.pct(x.killPct)} (${x.k} of ${x.ta})`, rows: rs, say });
      return { label: setName(m.id), dot: VB.laneColor(laneOf(m)), n: Math.min(q.ta, w.ta), rows: m.rows, cells: [String(m.n), secs(m.avg), secs(mid), part(quick, q, 'quicker half'), part(slow, w, 'slower half'), gap == null ? '–' : { text: gap > 0 ? `+${gap} for quicker` : gap < 0 ? `+${-gap} for slower` : 'even', tone: VB.views.hitTone.kill(quick, slow) }] };
    });
    root.append(h('section', {}, h('h2', {}, 'Does quicker help?'),
      VB.views.sheet('Set', ['Sets', 'Average', 'Middle time', 'Kill %, quicker half', 'Kill %, slower half', 'Points apart'], compare, play, cfg.minN),
      h('p', { class: 'muted small' }, `Each kind of set is split at its own middle time, so quicks are never compared with high balls. Blue: quicker was better by more than a coin flip would explain. Red: slower was. Faded rows have fewer than ${cfg.minN} swings in a half.`)));

    const hitters = [];
    for (const { id: num, rows: rs } of S.mix(rows, (r) => r.num || null)) {
      for (const m of S.mix(rs, (r) => r.type || null)) {
        if (m.n < 3) continue;
        const q = S.summary(m.rows);
        const x = m.rows.map((r) => r.sec);
        const usual = byType.find((b) => b.id === m.id).avg;
        const d = avg(m.rows) - usual;
        hitters.push({ label: VB.app.who(num), hint: setName(m.id), n: m.n, rows: m.rows, cells: [String(m.n), secs(avg(m.rows)), `${T.quantile(x, 0.1).toFixed(2)} to ${T.quantile(x, 0.9).toFixed(2)}`, Math.abs(d) < 0.005 ? 'same' : `${Math.abs(d).toFixed(2)} s ${d < 0 ? 'quicker' : 'slower'}`, { text: S.pct(q.killPct), tone: VB.views.hitTone.kill(m.rows, rows) }, { text: S.eff(q.eff), tone: VB.views.hitTone.eff(m.rows, rows) }] });
      }
    }
    if (hitters.length) root.append(h('section', {}, h('h2', {}, 'By hitter'), VB.views.sheet('Hitter and set', ['Sets', 'Average', 'Most fall between', 'Against team average', 'Kill %', 'Eff'], hitters, play, cfg.minN), VB.views.toneKey('the average of all their sets')));

    if (!who && setters.length > 1) {
      const cols = byType.slice(0, 7);
      root.append(h('section', {}, h('h2', {}, 'By setter'), VB.views.sheet('Setter', cols.map((c) => setName(c.id)), setters.map((m) => ({
        label: VB.app.who(m.id), n: m.n, rows: m.rows,
        cells: cols.map((c) => { const rs = m.rows.filter((r) => r.type === c.id); return rs.length ? { text: `${avg(rs).toFixed(2)} s (${rs.length})`, rows: rs, say: setName(c.id) } : '·'; }),
      })), play, cfg.minN, 'matrixish')));
    }
    root.append(h('p', { class: 'muted small' }, 'Worked out from the times in the stats file, not measured by radar. It is only as exact as those times, so do not read much into gaps under a tenth of a second.'));
  };


  /*
   * One line per group, one mark per ball, on a shared scale. lines: { label, name, rows, avg }. zone: a stretch of the scale to shade. value: what a ball is worth on the
   * scale. mark: how its result is drawn. tip: more lines for the tooltip.
   */
  VB.views.strip = function strip(lines, { title, value, step, tick, unit, text, color, mark, tip, play, zone, zoneName, short = text }) {
    const W = 1000;
    const [L, R, ROW, TOP] = [104, 82, 50, 24];
    const flat = lines.flatMap((t) => t.rows.map(value));
    const lo = Math.floor(Math.min(...flat) / step + 1e-9) * step;
    const hi = Math.max(lo + step, Math.ceil(Math.max(...flat) / step - 1e-9) * step);
    const x = (v) => L + ((v - lo) / (hi - lo)) * (W - L - R);
    const H = TOP + lines.length * ROW + 6;
    const svg = s('svg', { viewBox: `0 0 ${W} ${H + (zone ? 14 : 0)}`, class: 'strip', role: 'group', 'aria-label': title });
    for (let v = lo; v <= hi + 1e-6; v += step) {
      svg.append(s('line', { x1: x(v), x2: x(v), y1: TOP - 4, y2: H - 6, class: 'st-grid' }), s('text', { x: x(v), y: 12, class: 'st-tick' }, tick(v) + (v === lo ? unit : '')));
    }
    if (zone) {
      const [a, b] = zone.map((v) => Math.max(lo, Math.min(hi, v)));
      if (b > a) svg.append(s('rect', { x: x(a), y: TOP - 4, width: x(b) - x(a), height: H - TOP - 2, class: 'st-zone' }), s('text', { x: (x(a) + x(b)) / 2, y: H + 8, class: 'st-tick' }, zoneName));
    }
    lines.forEach((t, i) => {
      const y0 = TOP + i * ROW + ROW / 2;
      const fill = { style: `fill: ${color(t)}` };
      const [a, b] = [Math.min(...t.rows.map(value)), Math.max(...t.rows.map(value))].map(x);
      svg.append(s('rect', { x: 0, y: y0 - 15, width: 5, height: 30, rx: 2, ...fill }), s('rect', { x: a - 9, y: y0 - 20, width: b - a + 18, height: 40, rx: 8, ...fill, class: 'st-band' }));
      const label = s('text', { x: 13, y: y0 + 5, class: 'st-name' }, t.label);
      svg.append(s('line', { x1: 0, x2: W, y1: y0 + ROW / 2, y2: y0 + ROW / 2, class: 'st-rule' }), ui.clickable(label, `${t.name}, ${t.rows.length}. Watch.`, () => play(t.rows, t.name)));
      svg.append(s('line', { x1: x(t.avg), x2: x(t.avg), y1: y0 - 19, y2: y0 + 19, class: 'st-avg' }), s('text', { x: W - R + 12, y: y0 + 5, class: 'st-val' }, short(t.avg)));
      const taken = [];
      for (const r of t.rows.slice().sort((p, q) => value(p) - value(q))) {
        const cx = x(value(r));
        const lanes = [0, -9, 9, -17, 17];
        const cy = y0 + (lanes.find((d) => !taken.some((p) => p[1] === d && Math.abs(p[0] - cx) < 9)) || 0);
        taken.push([cx, cy - y0]);
        const g = s('g', { class: 'spot' }, s('circle', { cx, cy, r: 8, fill: 'transparent' }), court.landMark([cx, cy], mark(r), 4.2));
        const [head, ...more] = tip(r);
        ui.tip(g, () => [h('strong', {}, `${text(value(r))}, ${t.name}`), h('div', {}, head), more.map((m) => h('div', {}, m)), h('div', { class: 'tip-dim' }, 'Click to watch')]);
        svg.append(ui.clickable(g, `${text(value(r))}, ${t.name}, ${head}. Watch.`, () => play([r], `${t.name}, ${text(value(r))}`)));
      }
    });
    return h('div', { class: 'tablewrap' }, svg);
  };
})();
