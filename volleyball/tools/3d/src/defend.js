/*
 * The test-a-defense mode of the viewer: a panel of setups, every swing drawn on the court, and
 * defenders that can be dragged. Each swing plays as a rally with the defenders where they were put.
 */
import * as THREE from 'three';
import { world } from './anim.js';
import { whatIf, arcOf } from './whatif.js';

const { defense: DF } = globalThis.VB;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BAND = {
  open: ['Open floor', `more than ${DF.FAR} m from anyone`, '#ff5a1f'],
  step: ['A quick move away', `${DF.NEAR} to ${DF.FAR} m`, '#ffd23f'],
  near: ['On a defender', `within ${DF.NEAR} m`, '#3aa0ff'],
};
const ORDER = ['open', 'step', 'near'];

export function makeDefend({ M, scene, el, nameOf, post, reopen, playSwing }) {
  const T = M.test;
  const real = M.rallies;
  const O = T.team === 'A' ? 'B' : 'A'; // who defends
  const side = O === 'A' ? 1 : -1;
  const lanesOf = (id) => DF.copy([...DF.SETUPS, ...T.saved].find((s) => s.id === id).lanes);
  const can = (s) => s.rally;
  const cur = { lane: null, kind: 'all', id: 'perimeter', lanes: lanesOf('perimeter'), edited: false };
  const past = [];
  const inLane = (l) => T.swings.filter((s) => s.lane === l);
  const ofKind = (s) => cur.kind === 'all' || (cur.kind === 'soft') === s.soft;
  const list = () => inLane(cur.lane).filter(ofKind);
  cur.lane = DF.LANES.map(([l]) => l).sort((a, b) => inLane(b).filter(can).length - inLane(a).filter(can).length)[0];
  let result = null;
  const rebuild = () => {
    result = DF.test(list(), cur.lanes);
    M.rallies = list().filter(can).map((s) => whatIf(real[s.rally[0]], s, cur.lanes, M.teams));
  };

  /* ---- on the court ---- */
  const group = new THREE.Group();
  const arcs = new THREE.Group();
  group.add(arcs);
  scene.add(group);
  const paint = Object.fromEntries(ORDER.map((b) => [b, new THREE.MeshBasicMaterial({ color: BAND[b][2], transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })]));
  const thin = Object.fromEntries(ORDER.map((b) => [b, new THREE.MeshBasicMaterial({ color: BAND[b][2], transparent: true, opacity: b === 'open' ? 0.75 : 0.4, depthWrite: false, toneMapped: false })]));
  const flat = (g) => g.rotateX(-Math.PI / 2);
  const cross = (() => {
    const s = new THREE.Shape();
    const [a, b] = [0.05, 0.2];
    [[a, b], [a, a], [b, a], [b, -a], [a, -a], [a, -b], [-a, -b], [-a, -a], [-b, -a], [-b, a], [-a, a], [-a, b]].forEach(([x, y], i) => s[i ? 'lineTo' : 'moveTo'](x, y));
    return flat(new THREE.ShapeGeometry(s)).rotateY(Math.PI / 4);
  })();
  const SHAPE = { open: cross, step: flat(new THREE.RingGeometry(0.09, 0.15, 24)), near: flat(new THREE.CircleGeometry(0.13, 24)) };
  const under = new THREE.MeshBasicMaterial({ color: '#101319', transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false });
  const base = flat(new THREE.CircleGeometry(0.24, 28));
  const reach = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false });
  const ringG = flat(new THREE.RingGeometry(DF.NEAR - 0.035, DF.NEAR, 72));
  const discG = flat(new THREE.CircleGeometry(DF.NEAR, 72));
  const disc = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, depthWrite: false, toneMapped: false });
  const shade = new THREE.MeshBasicMaterial({ color: '#05070c', transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const put = (g, m, [x, y], h, order, box = group) => {
    const o = new THREE.Mesh(g, m);
    o.position.copy(world(...(O === 'A' ? [x, y] : DF.flip([x, y])), h));
    if (O === 'B') o.rotation.y = Math.PI;
    o.renderOrder = order;
    box.add(o);
    return o;
  };
  const at = (x, y, h) => world(...(O === 'A' ? [x, y] : DF.flip([x, y])), h);
  let marks = new Map();
  let zones = null;
  const tube = new Map(); // the arcs never change, only their colors do
  function drawSwings() {
    group.clear();
    group.add(arcs);
    arcs.clear();
    marks = new Map();
    for (const { s } of result.all) {
      put(base, under, s.to, 0.008, 2);
      marks.set(s.id, put(SHAPE.near, paint.near, s.to, 0.011, 3));
      if (!tube.has(s.id)) {
        const f = arcOf(s, at, V3);
        tube.set(s.id, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => f(i / 12))), 26, 0.022, 5));
      }
      const a = new THREE.Mesh(tube.get(s.id), thin.near);
      a.renderOrder = 4;
      a.userData.id = s.id;
      arcs.add(a);
    }
    zones = new THREE.Group();
    group.add(zones);
  }
  function color(res, now) {
    for (const { s, band } of res.all) {
      const m = marks.get(s.id);
      m.geometry = SHAPE[band];
      m.material = paint[band];
      m.scale.setScalar(now && s.id === now.id ? 1.7 : 1);
    }
    for (const a of arcs.children) a.material = thin[res.all.find((x) => x.s.id === a.userData.id).band];
    zones.clear();
    if (!now) return;
    const spots = DF.spotsFor(now, res.lanes || cur.lanes);
    const wall = [];
    for (const p of Object.values(spots)) {
      if (p[1] > DF.NET) wall.push([p[0] - DF.HANDS, p[0] + DF.HANDS]);
      else {
        put(ringG, reach, p, 0.007, 1, zones);
        put(discG, disc, p, 0.006, 1, zones);
      }
    }
    // what the block takes away, as a shadow on the floor from this hitter
    wall.sort((a, b) => a[0] - b[0]);
    const joined = [];
    for (const w of wall) {
      const l = joined[joined.length - 1];
      if (l && w[0] <= l[1]) l[1] = Math.max(l[1], w[1]);
      else joined.push([...w]);
    }
    const far = (x) => now.from[0] + ((x - now.from[0]) * (now.from[1] + 9)) / now.from[1];
    for (const [l, r] of joined) {
      const g = new THREE.BufferGeometry().setFromPoints([at(l, 0, 0.005), at(r, 0, 0.005), at(far(r), -9, 0.005), at(far(l), -9, 0.005)]);
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const m = new THREE.Mesh(g, shade);
      m.renderOrder = 1;
      zones.add(m);
    }
  }

  /* ---- the panel ---- */
  const box = el('aside', { id: 'dt', 'aria-label': 'Test a defense' });
  const seg = (name, items, on, pick) =>
    el('div', { class: 'seg', role: 'group', 'aria-label': name }, ...items.map(([v, n, off]) => el('button', { type: 'button', 'aria-pressed': String(v === on), ...(off ? { disabled: '' } : {}), onclick: () => v !== on && pick(v) }, n)));
  const swatch = (b) => el('i', { class: 'sw ' + b, 'aria-hidden': 'true' });
  const stack = (r) =>
    el('span', { class: 'stack' }, ...ORDER.filter((b) => r[b].length).map((b) => el('i', { class: b, style: `flex:${r[b].length} 0 0`, title: `${BAND[b][0]}: ${r[b].length} of ${r.n}` })));
  let now = null;
  const m1 = (d) => (d < Infinity ? `${d.toFixed(1)} m` : '–');
  const slotName = (k) => DF.SLOTS.find((s) => s[0] === k)[1].toLowerCase();
  const words = (s) => [`#${s.num}`, s.type && /^\d/.test(s.type) ? s.type + ' set' : s.type, { tip: 'tip', roll: 'roll', line: 'line', cross: 'cross', tool: 'tool', hard: 'hard' }[s.shot], s.kill ? 'kill' : 'kept up'].filter(Boolean).join(' · ');
  const isMine = () => T.saved.some((s) => s.id === cur.id);
  function side_() {
    const saved = [...DF.SETUPS, ...T.saved].map((s) => ({ ...s, on: !cur.edited && s.id === cur.id }));
    if (cur.edited) saved.push({ id: '', name: 'Yours, not saved', lanes: cur.lanes, on: true });
    const L = list();
    const top = box.querySelector('.dl') ? box.scrollTop : 0;
    const sorted = [...result.all].sort((a, b) => b.d - a.d);
    box.replaceChildren(
      el('h2', {}, T.title),
      el('p', { class: 'small' }, `${T.swings.length} swings on target. ${T.about}`),
      seg('Where they hit from', DF.LANES.map(([l, n]) => [l, `${n} ${inLane(l).length}`, !inLane(l).some(can)]), cur.lane, (v) => { cur.lane = v; cur.kind = 'all'; fresh(); }),
      seg('Shots', [['all', 'All'], ['hard', 'Hard', !inLane(cur.lane).some((s) => !s.soft && can(s))], ['soft', 'Tips and rolls', !inLane(cur.lane).some((s) => s.soft && can(s))]], cur.kind, (v) => { cur.kind = v; fresh(); }),
      el('h3', {}, 'Setups'),
      el('div', { class: 'sets' }, ...saved.map((s) => {
        const r = DF.test(L, s.lanes);
        return el('button', { type: 'button', 'aria-pressed': String(s.on), onclick: () => !s.on && choose(s.id) }, el('b', {}, s.name), stack(r), el('span', { class: 'n' }, `${r.open.length} open`));
      })),
      counts(result),
      saver(),
      el('h3', {}, `Swings, farthest from a defender first`),
      el('div', { class: 'dl' }, ...sorted.map((x) =>
        el('button', { type: 'button', 'aria-current': now && x.s.id === now.id ? 'true' : undefined, ...(can(x.s) ? {} : { disabled: '', title: 'From another match, so it cannot play here' }), onclick: () => playSwing(M.rallies.findIndex((r) => r.test.swing.id === x.s.id)) },
          swatch(x.band), el('span', {}, words(x.s)), el('span', { class: 'n' }, m1(x.d))))),
      el('p', { class: 'small' }, 'Every swing is from the match file. The arcs and the distances are worked out from its two spots. This shows where the ball came down, not who would have dug it: distance says little about that, and nothing for tips. These swings all got past a block in the match, so yours is drawn as a shadow and does not stop any.'),
    );
    box.scrollTop = top;
  }
  function counts(r) {
    const kills = r.open.filter((x) => x.s.kill).length;
    return el('div', { class: 'keys' },
      ...ORDER.map((b) => el('p', {}, swatch(b), el('b', {}, String(r[b].length)), el('span', {}, `${BAND[b][0]}, ${BAND[b][1]}${b === 'open' && r.open.length ? `. ${kills === 1 ? '1 was a kill' : `${kills} were kills`}` : ''}`))),
      el('p', { class: 'avg' }, r.avg == null ? '' : `On average ${m1(r.avg)} from the nearest defender.`));
  }
  function saver() {
    if (!cur.edited) return isMine() ? el('div', { class: 'save' }, el('button', { type: 'button', onclick: () => { T.saved = T.saved.filter((s) => s.id !== cur.id); keep(); choose('perimeter'); } }, 'Delete this setup')) : el('p', { class: 'small' }, 'Drag a defender to make your own setup.');
    const name = el('input', { maxlength: '30', placeholder: 'Name this setup', 'aria-label': 'Setup name' });
    const go = () => {
      const s = { id: Date.now().toString(36), name: name.value.trim() || `Setup ${T.saved.length + 1}`, lanes: DF.copy(cur.lanes) };
      T.saved = [...T.saved, s];
      Object.assign(cur, { id: s.id, edited: false });
      keep();
      side_();
    };
    name.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); };
    return el('div', { class: 'save' }, name, el('button', { type: 'button', onclick: go }, 'Save setup'));
  }
  const keep = () => post({ do: 'setups', setups: T.saved });
  const fresh = () => {
    rebuild();
    drawSwings();
    now = null;
    reopen(0);
  };
  const again = () => {
    const id = now && now.id;
    rebuild();
    reopen(Math.max(0, M.rallies.findIndex((r) => r.test.swing.id === id)), true);
  };
  const choose = (id) => {
    past.push({ ...cur, lanes: DF.copy(cur.lanes) });
    Object.assign(cur, { id, lanes: lanesOf(id), edited: false });
    again();
  };
  const own = (p) => (O === 'A' ? [p.x + 4.5, -p.z] : DF.flip([p.x + 4.5, -p.z]));
  const slotOf = (num) => Object.entries(M.rallies.find((r) => r.test.swing.id === now.id).test.who).find(([, n]) => n === num)?.[0];
  const moved = (num, p) => {
    const lanes = DF.copy(cur.lanes);
    lanes[now.lane][slotOf(num)] = DF.drawn(now, own(p)).map((v) => Math.round(v * 100) / 100);
    return lanes;
  };

  rebuild();
  drawSwings();
  return {
    O,
    side,
    box,
    group,
    arcs,
    slotOf,
    slotName,
    blocking: (k) => cur.lanes[now.lane][k][1] > DF.NET,
    get canUndo() {
      return past.length > 0;
    },
    /* a rally has been put on the floor */
    shown(R) {
      now = R.test.swing;
      color({ ...result, lanes: cur.lanes }, now);
      side_();
    },
    /* while a defender is being dragged: recolor, without rebuilding anything */
    live(num, p) {
      const lanes = moved(num, p);
      const r = DF.test(list(), lanes);
      color({ ...r, lanes }, now);
      box.querySelector('.keys').replaceWith(counts(r));
    },
    drop(num, p) {
      past.push({ ...cur, lanes: DF.copy(cur.lanes) });
      cur.lanes = moved(num, p);
      cur.edited = true;
      again();
    },
    undo() {
      const was = past.pop();
      if (!was) return;
      const [lane, kind] = [cur.lane, cur.kind];
      Object.assign(cur, was, { lane, kind });
      if (cur.id && !cur.edited && ![...DF.SETUPS, ...T.saved].some((s) => s.id === cur.id)) cur.edited = true;
      again();
    },
    /* what to say about the swing on screen */
    say(R) {
      const { got, swing } = R.test;
      const who = got.slot ? slotName(got.slot) : 'anyone';
      return `comes down ${m1(got.d)} from ${who}${swing.kill ? '. In the match it was a kill' : '. In the match it was kept up'}`;
    },
  };
}
