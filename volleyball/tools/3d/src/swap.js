/*
 * The change-the-set mode of the viewer: a real rally up to the setter's hands, then the ball goes to someone else, or gets
 * there sooner or later. The blockers move by the rule in core/reach.js. It stops at the swing, because nobody knows the rest.
 */
import * as THREE from 'three';
import { world } from './anim.js';
import { onCourt } from './director.js';
import '../../../js/core/reach.js';
import '../../../js/core/plays.js';

const VB = globalThis.VB;
const { reach: RC, plays: PL } = VB;
const other = (t) => (t === 'A' ? 'B' : 'A');
const flip = (p) => [9 - p[0], -p[1]];
const JOB = { L: 'left front', M: 'middle front', R: 'right front' };
const SIDE = { L: 'left side', M: 'middle', R: 'right side', back: 'back row' };
const SHAPE = { L: PL.SHAPES[4], M: PL.SHAPES[1], R: PL.SHAPES[5], back: PL.SHAPES.Pipe };
const NET = 2.43;

/* Everyone who could have been set, and the balls they could get. si: the set in R.hits. */
export function options(R, si, all, teams) {
  const E = R.hits[si];
  const A = R.hits[si + 1];
  const real = all.find((s) => s.ri === R.ri && s.i === si + 1);
  const cut = { ...R, hits: R.hits.slice(0, si + 2) };
  const six = onCourt(cut, E.team, teams[E.team]);
  const list = [];
  for (const p of six) {
    if (p.num === E.num || p.lib || (p.S && p.num !== A.num)) continue;
    const back = !p.front;
    if (p.num !== A.num && back && (p.pos === 'MB' || p.pos === 'DS' || p.pos === 'S')) continue; // they do not attack from there
    const lane = back ? 'back' : p.job;
    let balls = RC.balls(all, { team: E.team, num: p.num, back, lane, shape: { at: SHAPE[lane].at, secs: SHAPE[lane].sec } });
    if (p.num === A.num && real) {
      // what really happened comes first, exactly as it was
      const kind = real.label;
      const same = balls.find((b) => b.how === 'own' && b.label === kind);
      balls = [{ label: kind, how: 'real', n: same ? same.n : 1, timed: same ? same.timed : 0, at: [real.x, real.y], secs: real.secs || (same || balls[0]).secs, slide: real.tempo === 'N', exact: !!real.secs }, ...balls.filter((b) => b !== same && b.how === 'own')];
    }
    list.push({ num: p.num, pos: p.pos, lane, back: real && p.num === A.num ? real.back : back, real: p.num === A.num, balls });
  }
  const order = { L: 0, M: 1, R: 2, back: 3 };
  return list.sort((a, b) => order[a.lane] - order[b.lane]);
}

/* The rally with that ball in it. ev: the touches as the viewer timed them, so the first part plays exactly as it did. */
export function changed(R, si, ev, pick, wall, wallNums) {
  const E = R.hits[si];
  const t0 = R.hits[0].t || 0;
  const hits = R.hits.slice(0, si + 1).map((h, i) => {
    const e = ev.find((x) => x.i === i);
    return e ? { ...h, t: t0 + e.t, exact: true } : { ...h };
  });
  hits.push({
    team: E.team, num: pick.num, skill: 'A', grade: '+', style: 'H', code: '', t: hits[si].t + pick.secs, exact: true, at: pick.at, to: null, mid: null, blockers: 2, label: pick.label,
    tempo: pick.slide ? 'N' : pick.secs < 0.7 ? 'Q' : pick.secs > 1.25 ? 'H' : 'T',
    wall: wall.list.map((b) => ({ num: wallNums[b.job], at: b.at })),
  });
  // spots a coach fixed still count up to the set
  const fix = (R.fix || []).filter((f) => f.i < si || (f.i === si && f.dt <= 0.2));
  return { ...R, hits, fix, ink: null, won: E.team, swap: { si, pick, wall } };
}

export function makeSwap({ M, scene, el, tag, nameOf, reopen, leave }) {
  const all = RC.swings(M.rallies);
  M.rallies.forEach((R, i) => { R.ri = i; });
  const box = el('aside', { id: 'dt', class: 'swap', 'aria-label': 'Change the set' });
  const group = new THREE.Group();
  scene.add(group);
  const paint = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const OPEN = paint('#ff5a1f', 0.55);
  const SHUT = paint('#3aa0ff', 0.4);
  let S = null; // what is being changed: { real, i, si, ev, list, from, nums, team, num, ball, secs }

  const hitter = () => S.list.find((o) => o.num === S.num);
  const wallFor = (at, secs) => RC.block(9 - at[0], secs, S.from);
  const pick = () => { const b = hitter().balls[S.ball]; return { ...b, num: S.num, secs: S.secs, real: b.secs }; };

  /* the stretch of net the hitter sees, above the tape: orange is open, blue has a blocker in front of it */
  function shade(p, wall) {
    group.clear();
    if (!p) return;
    const own = (x) => (S.team === 'A' ? x : 9 - x);
    const [l, r] = [Math.max(0, p.at[0] - 1.1), Math.min(9, p.at[0] + 1.1)];
    const hands = wall.list.map((b) => [9 - b.at - 0.42, 9 - b.at + 0.42]).sort((a, b) => a[0] - b[0]);
    const add = (a, b, mat) => {
      if (b - a < 0.03) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(b - a, 0.62), mat);
      m.position.copy(world(own((a + b) / 2), 0, NET + 0.36));
      m.renderOrder = 6;
      group.add(m);
    };
    let x = l;
    for (const [a, b] of hands) {
      const [u, v] = [Math.max(x, a), Math.min(r, b)];
      if (v <= u) continue;
      add(x, u, OPEN);
      add(u, v, SHUT);
      x = v;
    }
    add(x, r, OPEN);
  }

  const no = (num) => (tag(num) === '?' ? 'someone' : `#${tag(num)}`);
  const words = (w) => (w.there === 2 ? 'two there' : w.there === 1 ? 'one there' : 'nobody there');
  const ball = (b) => b.label || (b.how === 'team' ? 'the usual set there' : 'a common set there');
  const third = (s) => (s.back ? 'back' : s.x < 3 ? 'L' : s.x > 6 ? 'R' : 'M');

  function facts() {
    const p = pick();
    const w = wallFor(p.at, p.secs);
    const o = hitter();
    const line = (b) => {
      const n = b.there ? `there, ${Math.max(0, b.spare).toFixed(1)} s to spare` : `${b.short.toFixed(1)} m short`;
      return el('p', { class: b.there ? 'there' : 'late' }, el('i', { class: 'sw ' + (b.there ? 'near' : 'open'), 'aria-hidden': 'true' }), el('b', {}, no(S.nums[b.job])), el('span', {}, `${JOB[b.job]}: ${n}`));
    };
    const like = RC.like(all, { x: p.at[0], back: o.back, secs: p.secs });
    const here = all.filter((s) => third(s) === (o.back ? 'back' : p.at[0] < 3 ? 'L' : p.at[0] > 6 ? 'R' : 'M'));
    const q = RC.sure(here);
    return el('div', { class: 'facts' },
      el('p', { class: 'big' }, el('b', {}, w.there === 2 ? 'The block gets there' : w.there === 1 ? 'One blocker gets there' : 'Nobody gets there'), el('span', {}, `An estimate, with ${p.secs.toFixed(2)} s from the setter’s hands.`)),
      el('div', { class: 'keys' }, ...w.list.map(line)),
      el('h3', {}, 'In this match'),
      like.n >= 4
        ? el('p', {}, `The block was open on ${like.open} of ${like.n} real sets that went about there and took about as long, by either team.`)
        : el('p', {}, `Only ${like.n} real ${like.n === 1 ? 'set' : 'sets'} went about there in about that time, too few to say.`),
      q.n < 20 ? el('p', { class: 'small' }, q.n ? `Too few sets to that side have both a time and a block count (${q.n}) to check this estimate.` : 'This match has no set times with block counts, so the estimate cannot be checked.')
        : el('p', { class: 'small' }, `The estimate, checked on ${q.n} real sets to that side: right about open or closed on ${q.right} (${Math.round((q.right / q.n) * 100)}%). ${q.right > q.guess ? `Always saying ${q.says} would be right on ${Math.round((q.guess / q.n) * 100)}%.` : `Always saying ${q.says} would be right on ${Math.round((q.guess / q.n) * 100)}%, so go by the real sets more than the picture.`}`),
    );
  }

  function draw() {
    const top = box.scrollTop;
    const o = hitter();
    const b = o.balls[S.ball];
    const back = S.real.hits[S.si + 1];
    const slide = el('input', { type: 'range', min: '0.3', max: '2.2', step: '0.05', value: String(S.secs), 'aria-label': 'Set time in seconds', 'aria-valuetext': `${S.secs.toFixed(2)} seconds` });
    const usual = b.how === 'real' ? (b.exact ? `${b.secs.toFixed(2)} s in the match` : 'no exact time in this file, so a common one') : b.how === 'own' && b.timed ? `usually ${b.secs.toFixed(2)} s, from ${b.timed} real ${b.timed === 1 ? 'one' : 'ones'}` : b.how === 'team' && b.timed ? `${b.secs.toFixed(2)} s is this team’s usual there` : 'a common time, not from this match';
    const out = el('output', {}, `${S.secs.toFixed(2)} s`);
    slide.oninput = () => {
      S.secs = +slide.value;
      out.textContent = `${S.secs.toFixed(2)} s`;
      slide.setAttribute('aria-valuetext', `${S.secs.toFixed(2)} seconds`);
      box.querySelector('.facts').replaceWith(facts());
      shade(pick(), wallFor(b.at, S.secs));
    };
    slide.onchange = () => again(true);
    slide.onkeydown = (e) => e.stopPropagation(); // arrows move the slider, not the rally
    const kinds = o.balls.length > 1 ? el('div', { class: 'seg', role: 'group', 'aria-label': 'Kind of set' }, ...o.balls.map((x, i) => el('button', { type: 'button', 'aria-pressed': String(i === S.ball), onclick: () => i !== S.ball && choose(S.num, i) }, `${x.how === 'real' ? `${x.label || 'Set'} (real)` : x.label || 'Set'}`))) : null;
    const quit = el('button', { type: 'button', class: 'back', onclick: () => leave() }, 'Back to the real rally');
    box.replaceChildren(
      el('h2', {}, 'Change the set'),
      el('p', { class: 'small' }, `In the match, ${nameOf(S.team)}’s ${no(S.real.hits[S.si].num)} set ${no(back.num)}${back.label ? ` (${back.label})` : ''}${back.blockers != null ? ` against ${({ 0: 'no block', 1: 'one blocker', 2: 'two blockers', 3: 'three blockers', 4: 'two blockers with a gap' })[back.blockers]}` : ''}.`),
      quit,
      el('h3', {}, 'Who gets it'),
      el('div', { class: 'who' }, ...S.list.map((x) => {
        const u = x.balls[0];
        const w = wallFor(u.at, u.secs);
        const l = RC.like(all, { x: u.at[0], back: x.back, secs: u.secs });
        return el('button', { type: 'button', 'aria-pressed': String(x.num === S.num), onclick: () => x.num !== S.num && choose(x.num, 0) }, el('b', {}, no(x.num)), el('span', {}, `${SIDE[x.lane]}, ${ball(u)}`, x.real ? el('em', {}, 'real') : null, el('small', {}, l.n >= 4 ? `open on ${l.open} of ${l.n} real sets like it` : 'too few real sets like it')), el('span', { class: 'n' + (w.open ? ' yes' : '') }, words(w)));
      })),
      el('h3', {}, 'How fast the set is'),
      ...(kinds ? [kinds] : []),
      el('div', { class: 'slide' }, slide, out),
      el('p', { class: 'small' }, `${no(S.num)}, ${ball(b)}: ${usual}.`),
      facts(),
      el('p', { class: 'small' }, 'Everything up to the set is the real rally. From there it is made up: the two closest blockers start at base, read the set and slide, all at the same common speed. On the net, blue has a blocker in front of it and orange is open. So this shows who might have been open, not who would have scored.'),
    );
    box.scrollTop = top;
  }
  const build = () => {
    const p = pick();
    const w = wallFor(p.at, p.secs);
    shade(p, w);
    M.rallies[S.i] = changed(S.real, S.si, S.ev, p, w, S.nums);
  };
  const again = async (hold) => {
    draw();
    build();
    await reopen(S.i, hold);
  };
  const choose = (num, ball) => {
    Object.assign(S, { num, ball });
    S.secs = hitter().balls[ball].secs;
    return again(false);
  };

  return {
    box,
    group,
    get on() { return !!S; },
    get state() { return S; },
    get side() { return S && S.team === 'A' ? -1 : 1; }, // seen from behind the block
    /* Sets that can be changed: someone swung at it, and it was not the setter's own dump. */
    can: (D) => D.ev.filter((e, k) => { const n = D.ev[k + 1]; return e.skill === 'E' && n && n.skill === 'A' && n.team === e.team && e.p && n.p; }),
    start(i, D, e) {
      const R = M.rallies[i];
      const team = e.team;
      const O = other(team);
      const nums = Object.fromEntries(D.P[O].filter((p) => p.front).map((p) => [p.job, p.num]));
      const from = { ...RC.BASE };
      // a blocker the coach put somewhere around the set starts there
      for (const f of R.fix || []) {
        const near = D.ev.find((x) => x.i === f.i);
        const job = Object.keys(nums).find((k) => O + nums[k] === f.who);
        if (near && job && Math.abs(near.t + f.dt - e.t) < 0.5) from[job] = (O === 'A' ? [f.x, f.y] : flip([f.x, f.y]))[0];
      }
      const list = options(R, e.i, all, M.teams);
      S = { real: R, i, si: e.i, ev: D.ev.map((x) => ({ i: x.i, t: x.t })), list, from, nums, team, num: R.hits[e.i + 1].num, ball: 0 };
      if (!hitter()) S.num = list[0].num;
      S.secs = hitter().balls[0].secs;
      return again(false);
    },
    stop() {
      if (!S) return;
      M.rallies[S.i] = S.real;
      S = null;
      group.clear();
    },
    say: () => (pick().how === 'real' && S.secs === pick().real ? 'the real set, with an estimated block' : `${no(S.num)} gets it instead`),
  };
}
