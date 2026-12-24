/* The 3D viewer: any rally of a match, from the touches in its stats file. It gets the match from window.MATCH or from the page that opened it. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadMotion } from './motion.js';
import { loadBody, makePlayer } from './player.js';
import { direct } from './director.js';
import { castOf } from './cast.js';
import { kitsOf, COLORS } from './kits.js';
import { buildArena, makeBall } from './arena.js';
import { makePicture, QL } from './picture.js';
import { smooth, world } from './anim.js';
const $ = (s) => document.querySelector(s);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, k) => a + (b - a) * k;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const HASH = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const wait = () => new Promise((f) => setTimeout(f, 0));
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props))
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e[k] = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v);
  e.append(...kids.filter((x) => x !== null && x !== undefined));
  return e;
};
const FPSS = 1 / 60;

/* ---- words for what happened ---- */
const KIND = { S: 'Serve', R: 'Pass', E: 'Set', A: 'Attack', B: 'Block', D: 'Dig', F: 'Free ball', O: 'Over' };
const TEMPO = { Q: 'Quick', N: 'Slide', T: 'Fast set', U: 'Super', M: 'Medium', H: 'High ball', O: 'Set' };
export function ending(R) {
  const H = R.hits;
  const l = H[H.length - 1];
  const w = R.won;
  const p = H[H.length - 2];
  const lastBy = (team, skills) => [...H].reverse().find((h) => h.team === team && skills.includes(h.skill));
  if (l.skill === 'S') return l.team === w ? { k: 'ace', t: `Ace by #${l.num}`, by: l } : { k: 'error', t: `Serve error by #${l.num}`, by: l };
  if (l.skill === 'R' && l.team !== w) {
    const s = H[0];
    return { k: 'ace', t: `Ace by #${s.num}`, by: s };
  }
  if (l.skill === 'A') return l.team === w ? { k: 'kill', t: `Kill by #${l.num}`, by: l } : { k: 'error', t: `Hitting error by #${l.num}`, by: l };
  if (l.skill === 'B' && l.team === w) return { k: 'block', t: `Block by #${l.num}`, by: l };
  const a = lastBy(w, 'A');
  const b = lastBy(w, 'B');
  const ia = H.lastIndexOf(a);
  const ib = H.lastIndexOf(b);
  const since = (i) => i >= 0 && H.slice(i + 1).every((h) => h.team !== w);
  if (since(ib) && ib > ia) return { k: 'block', t: `Block by #${b.num}`, by: b };
  if (since(ia)) return { k: 'kill', t: `Kill by #${a.num}`, by: a };
  void p;
  return { k: 'error', t: `${{ E: 'Setting', B: 'Blocking', D: 'Digging', F: 'Ball-handling', R: 'Passing' }[l.skill] || 'Ball-handling'} error by #${l.num}`, by: l };
}
/* Time from hands to hitter and average speed along the ball's path. Raw file times only; nothing is claimed without them. */
const PACE = [
  [0.7, '#ff5a1f', 'Under 0.7 s'],
  [1.0, '#ff9a3d', '0.7 to 1.0'],
  [1.35, '#ffd08a', '1.0 to 1.35'],
  [9, '#fff3dc', 'Over 1.35'],
];
export function pace(e, n) {
  const T = e.exact && n.exact && e.file != null && n.file != null ? n.file - e.file : null;
  const good = T !== null && T > 0.15 && T < 3.2;
  const name = n.label || TEMPO[n.tempo] || 'Set';
  const sim = n.t - e.t;
  const c = PACE.find((x) => (good ? T : sim) < x[0])[1];
  if (!good) return { name, color: c, sec: null };
  const [dx, dy, dh] = [n.c[0] - e.c[0], n.c[1] - e.c[1], n.h - e.h];
  const vy = dh / T + 4.905 * T;
  let L = 0;
  let q = null;
  for (let k = 0; k <= 60; k++) {
    const t = (k / 60) * T;
    const p = [(dx * k) / 60, (dy * k) / 60, vy * t - 4.905 * t * t];
    if (q) L += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    q = p;
  }
  return { name, color: c, sec: T, mph: (L / T) * 2.23694, m: L };
}

async function main() {
  await Promise.all(['800 40px "Fira Sans Extra Condensed"'].map((f) => document.fonts.load(f).catch(() => 0)));
  const inside = window.parent !== window;
  if (inside) {
    $('#close').hidden = false;
    $('#close').onclick = () => parent.postMessage({ type: 'side-out-3d', do: 'close' }, '*');
  }
  const M =
    window.MATCH ||
    (await new Promise((ok) => {
      addEventListener('message', (e) => {
        if (e.source === window.parent && e.data && e.data.type === 'side-out-3d' && e.data.match) ok(e.data.match);
      });
      if (inside) parent.postMessage({ type: 'side-out-3d', do: 'ready' }, '*');
      else $('#load').innerHTML = '<b>No match here yet</b><span>Open this from a match in Side Out.</span>';
    }));
  const canvas = $('#gl');
  let r;
  try {
    r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!HASH.keep });
  } catch {
    $('#load').innerHTML = '<b>This browser could not start 3D.</b><span>Turn on hardware acceleration in the browser settings, or use Chrome or Edge.</span>';
    return;
  }
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.shadowMap.autoUpdate = false;
  r.toneMapping = THREE.AgXToneMapping;
  r.toneMappingExposure = 1.5;
  r.info.autoReset = false;
  const col = { A: { ...COLORS.A, ...(M.teams.A.colors || {}) }, B: { ...COLORS.B, ...(M.teams.B.colors || {}) } };
  {
    const L = (c) => {
      const k = new THREE.Color(c);
      return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b;
    };
    const st = document.documentElement.style;
    const deep = (c) => (L(c) > 0.22 ? '#' + new THREE.Color(c).multiplyScalar(0.22 / L(c)).getHexString() : c);
    st.setProperty('--h', col.A.main);
    st.setProperty('--hi', L(col.A.main) > 0.4 ? '#14161b' : '#fff');
    st.setProperty('--hd', deep(col.A.main));
    st.setProperty('--v', col.B.main);
    st.setProperty('--vi', L(col.B.main) > 0.4 ? '#14161b' : '#fff');
    st.setProperty('--vd', deep(col.B.main));
  }
  const nameOf = (t) => M.teams[t].short || M.teams[t].name;
  $('#na').textContent = nameOf('A');
  $('#nb').textContent = nameOf('B');
  const scene = new THREE.Scene();
  const arena = buildArena(scene, r, { home: (M.teams.A.word || M.teams.A.name).toUpperCase(), colors: col.A });
  loadMotion(window.MOTION, loadBody(window.BODY_JSON));
  await wait();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.06, 120);
  const pcam = new THREE.PerspectiveCamera(40, 1, 0.06, 120);
  const pic = makePicture(r, scene, arena, cam);
  const ball = makeBall();
  scene.add(ball);
  pic.track(ball);
  const kits = kitsOf(M.teams);
  const bodies = new Map();
  const bodyFor = (team, p, look) => {
    const k = team + p.num + (p.lib ? 'L' : '');
    if (!bodies.has(k)) {
      const b = makePlayer({ num: p.num, kit: kits[team + (p.lib ? 'L' : '')], ...look });
      pic.track(b.root);
      bodies.set(k, b);
    }
    return bodies.get(k);
  };

  /* contact shadows, ball trail, set arc */
  const blobT = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const q = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    q.addColorStop(0, 'rgba(0,0,0,.75)');
    q.addColorStop(0.45, 'rgba(0,0,0,.38)');
    q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const bg_ = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const blob = () => {
    const m = new THREE.Mesh(bg_, new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.y = 0.004;
    m.renderOrder = 1;
    scene.add(m);
    return m;
  };
  const blobs = Array.from({ length: 24 }, blob);
  const ballBlob = blob();
  const ribbon = (n, frag) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    const al = new Float32Array(n * 2);
    const sd = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      al[i * 2] = al[i * 2 + 1] = i / (n - 1);
      sd[i * 2] = -1;
      sd[i * 2 + 1] = 1;
    }
    g.setAttribute('a', new THREE.BufferAttribute(al, 1));
    g.setAttribute('s', new THREE.BufferAttribute(sd, 1));
    const ix = [];
    for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(ix);
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: { k: { value: 0.3 }, c: { value: new THREE.Color() }, h: { value: 1 } },
        vertexShader: 'attribute float a, s; varying float v, w; void main(){ v=a; w=s; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `varying float v, w; uniform float k, h; uniform vec3 c; void main(){ ${frag} }`,
      }),
    );
    m.frustumCulled = false;
    m.renderOrder = 4;
    m.visible = false;
    scene.add(m);
    return m;
  };
  const TN = 26;
  const trail = ribbon(TN, 'gl_FragColor=vec4(1.0,0.93,0.82,(1.0-v)*(1.0-v)*k);');
  const AN = 48;
  const arc = ribbon(AN, 'if(v>h) discard; float e=1.0-w*w; gl_FragColor=vec4(c*1.5,k*(0.35+0.65*e));');
  const strip = (m, n, f, width) => {
    const p = m.geometry.attributes.position;
    const a = V3();
    for (let i = 0; i < n; i++) {
      const c = f(i);
      const d = f(Math.min(n - 1, i + 1)).sub(f(Math.max(0, i - 1)));
      const s = d.cross(a.copy(cam.position).sub(c)).normalize().multiplyScalar(width(i));
      p.setXYZ(i * 2, c.x + s.x, c.y + s.y, c.z + s.z);
      p.setXYZ(i * 2 + 1, c.x - s.x, c.y - s.y, c.z - s.z);
    }
    p.needsUpdate = true;
  };

  /* ---- the rally on the floor ---- */
  let D = null;
  let ix = -1;
  let q = clamp(+(HASH.q || 0), 0, QL.length - 1);
  const lock = HASH.q !== undefined;
  let W = 2;
  let H = 2;
  let dirty = true;
  let t = 0;
  let playing = false;
  let rate = 1;
  const opt = { trail: true, tags: false, speed: true, on: false };
  let token = 0;
  const by = (e) => e.p.a;
  const T0 = () => D.from;
  const T1 = () => D.T1;
  const avg = (f, tt, w, n = 9) => {
    const o = V3();
    let k = 0;
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1;
      const g = Math.exp(-3 * u * u);
      o.addScaledVector(f(clamp(tt + u * w, D.T0, D.T1)), g);
      k += g;
    }
    return o.divideScalar(k);
  };
  const inCourt = (tt) => {
    const b = D.fl.at(tt);
    b.x = clamp(b.x, -4, 4);
    b.z = clamp(b.z, -8.5, 8.5);
    b.y = clamp(b.y, 0.6, 3.6);
    return b;
  };
  const over = (tt) => smooth((tt - D.dead - 0.5) / 1.3);
  const party = () => world(...(D.win === 'A' ? [4.5, -3.6] : [4.5, 3.6]), 1.15);
  const wide = () => clamp(1.55 / cam.aspect, 0.82, 1.9);
  /* which attack matters now: it changes hands smoothly as the next set goes up */
  const focusOn = (tt) => {
    const A = D.attacks;
    if (!A.length) return null;
    let i = A.findIndex((a) => tt < a.t + 0.75);
    if (i < 0) i = A.length - 1;
    const k = i > 0 ? smooth((tt - A[i - 1].t - 0.75) / 0.9) : 1;
    return { a: A[i], b: A[Math.max(0, i - 1)], k };
  };
  const lerpV = (f, fn) => (f.k >= 1 ? fn(f.a) : fn(f.b).lerp(fn(f.a), f.k));
  const SHOTS = {
    tv: {
      name: 'Broadcast',
      f: (tt) => {
        const b = avg(inCourt, tt, 0.9);
        const k = over(tt);
        const s = 1 - smooth((tt + 0.1) / 1.5);
        const pz = party().z;
        const at = V3(-0.6, 1.25, b.z * (0.42 + 0.14 * s)).lerp(V3(0, 1.1, pz), k * 0.85);
        return { p: V3(13.6, 6.1, at.z * (0.72 - 0.35 * s) + 0.5 * (1 - s) * Math.sign(-b.z || 1) * 0.6), at, fov: (38 - 10 * k + 9 * s) * wide() };
      },
    },
    end: {
      name: 'End line',
      f: (tt) => {
        const b = avg(inCourt, tt, 1.0);
        const k = over(tt);
        const w = D.win === 'A' ? 1 : 0.25;
        return { p: V3(b.x * 0.12, 5.0 - k * 1.2, 15.6 - k * 3 * w), at: V3(b.x * 0.22, 1.05, -1.2).lerp(party(), k * 0.7), fov: 42 * wide() };
      },
    },
    hit: {
      name: 'Hitter',
      near: true,
      f: (tt) => {
        const f = focusOn(tt);
        if (!f) return SHOTS.tv.f(tt);
        const side = (e) => (e.team === 'A' ? 1 : -1);
        const h = lerpV(f, (e) => avg((u) => by(e).at(u, 'pelvis'), tt, 0.4));
        h.y = 1.0 + (h.y - 1.0) * 0.5;
        const b = avg(inCourt, tt, 0.5);
        const at = lerpV(f, (e) => V3(0.75 * (e.c[0] < 4.5 ? 1 : -1), 0.85, -2.6 * side(e)))
          .add(h)
          .lerp(b, 0.22);
        const off = lerpV(f, (e) => V3(-1.15 * (e.c[0] < 4.5 ? 1 : -1), 1.2, 3.3 * side(e)));
        return { p: h.clone().add(off), at, fov: 50 * Math.min(1.5, wide()), foc: h };
      },
    },
    blk: {
      name: 'Block',
      near: true,
      f: (tt) => {
        const f = focusOn(tt);
        if (!f) return SHOTS.tv.f(tt);
        const side = (e) => (e.team === 'A' ? 1 : -1);
        const c = lerpV(f, (e) => world(e.c[0], e.c[1], 2.0));
        const b = avg(inCourt, tt, 0.45);
        const p = lerpV(f, (e) => V3(clamp((e.c[0] - 4.5) * 0.62 + (e.c[0] < 4.5 ? 1.0 : -1.0), -3.2, 3.2), 2.25, -3.9 * side(e)));
        return { p, at: c.clone().lerp(b, 0.22), fov: 47 * Math.min(1.5, wide()), foc: c };
      },
    },
    eye: {
      name: 'Player’s eyes',
      f: (tt) => {
        const a = D.eye;
        const h = avg((u) => a.at(u, 'head'), tt, 0.12, 5);
        const b = avg(D.fl.at, tt, 0.2, 7);
        const net = V3(0, 1.7, 0);
        const at = b.lerp(net, 0.35).lerp(party().setY(1.5), over(tt) * 0.6);
        const d = at.clone().sub(h).setY(0).normalize();
        return { p: h.addScaledVector(d, 0.13).add(V3(0, 0.07, 0)), at, fov: 74, self: a };
      },
    },
    free: { name: 'Free', f: null },
  };
  const orbit = new OrbitControls(cam, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.12;
  orbit.minDistance = 1.2;
  orbit.rotateSpeed = 0.55;
  orbit.maxDistance = 22;
  orbit.maxPolarAngle = Math.PI / 2 - 0.02;
  let shot = 'tv';
  const lastAt = V3();
  const setShot = (k) => {
    shot = k;
    document.querySelectorAll('[data-cam]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cam === k));
    $('#eyes').hidden = k !== 'eye';
    dirty = true;
  };
  const toFree = () =>
    orbit.target.copy(cam.position).add(
      lastAt
        .clone()
        .sub(cam.position)
        .setLength(Math.min(9, cam.position.distanceTo(lastAt))),
    );
  orbit.addEventListener('start', () => {
    if (shot !== 'free') {
      toFree();
      setShot('free');
    }
  });
  orbit.addEventListener('change', () => {
    dirty = true;
  });
  const size = () => {
    const b = $('#stage').getBoundingClientRect();
    W = Math.max(2, Math.round(b.width));
    H = Math.max(2, Math.round(b.height));
    cam.aspect = W / H;
    pic.size(W, H, q);
    dirty = true;
  };
  new ResizeObserver(size).observe($('#stage'));
  size();

  /* spin: none on a float serve, topspin on swings, a slow tumble otherwise */
  const spinOf = (l, ax) => (({ S: D.fl.float ? 0.5 : 34, toss: 0, A: 40, B: 12, R: 4, D: 9, F: 5, E: 1.5, O: 2, drop: 6, bounce: 8, roll: 2 })[l.kind] ?? 3) * (ax || 1);
  const spin = (tt) => {
    const Q = new THREE.Quaternion();
    const s = new THREE.Quaternion();
    for (const l of D.fl.legs) {
      if (tt < l.t0) break;
      const ax = V3(l.v.z, 0, -l.v.x);
      if (ax.lengthSq() < 1e-4) ax.set(1, 0, 0);
      Q.premultiply(s.setFromAxisAngle(ax.normalize(), (Math.min(tt, l.t1) - l.t0) * spinOf(l)));
    }
    return Q;
  };
  const setBallAt = (tt) => {
    ball.position.copy(D.fl.at(tt));
    ball.quaternion.copy(spin(tt));
  };
  const place = (c, tt) => {
    const s = SHOTS[shot].f(tt);
    c.position.copy(s.p);
    c.fov = clamp(s.fov, 16, 95);
    c.aspect = cam.aspect;
    c.lookAt(s.at);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return s;
  };

  function draw(tt) {
    if (!D) return;
    let s = null;
    let pc = null;
    const step = playing ? FPSS * rate : 0;
    if (shot !== 'free') {
      s = place(cam, tt);
      lastAt.copy(s.at);
      if (step) {
        place(pcam, tt - step);
        pc = pcam;
      }
    } else {
      cam.fov = 45;
      orbit.update();
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
    const cast = D.actors;
    const b = D.fl.at(tt);
    const self = s && s.self;
    cast.forEach((a, i) =>
      ['l', 'r'].forEach((f, k) => {
        const m = blobs[i * 2 + k];
        const p = a.at(tt, 'ball_' + f);
        const h = a.at(tt, 'foot_' + f);
        const y = Math.max(0, p.y - 0.015);
        const o = clamp(1 - y / 0.28);
        m.visible = o > 0.02;
        if (!m.visible) return;
        m.position.x = p.x * 0.55 + h.x * 0.45;
        m.position.z = p.z * 0.55 + h.z * 0.45;
        m.rotation.y = Math.atan2(p.x - h.x, p.z - h.z);
        m.scale.set(0.24 + y, 1, 0.44 + y);
        m.material.opacity = o * 0.7;
      }),
    );
    ballBlob.position.set(b.x, 0.004, b.z);
    ballBlob.scale.setScalar(0.24 + b.y * 0.12);
    ballBlob.material.opacity = clamp(0.8 - b.y * 0.35, 0, 0.8);
    const sp = D.fl.at(tt).distanceTo(D.fl.at(tt - 0.02)) / 0.02;
    const toss = D.fl.legs[0].t0;
    trail.visible = opt.trail && tt > toss + 0.06 && sp > 1;
    if (trail.visible) {
      strip(
        trail,
        TN,
        (i) => D.fl.at(Math.max(toss, tt - i * 0.011)),
        (i) => 0.07 * (1 - i / TN) ** 1.3 + 0.004,
      );
      trail.material.uniforms.k.value = clamp(sp / 40, 0.1, 0.26);
    }
    const S = opt.speed && D.sets.find((x) => tt >= x.t0 && tt < x.t1 + 1.1);
    arc.visible = !!S;
    const chip = $('#speed');
    chip.hidden = !S;
    if (S) {
      const f = 1 - smooth((tt - S.t1 - 0.7) / 0.4);
      strip(
        arc,
        AN,
        (i) => D.fl.at(mix(S.t0 + 0.001, S.t1 - 0.001, i / (AN - 1))),
        () => 0.012 + cam.position.distanceTo(S.mid) * 0.0016,
      );
      const u = arc.material.uniforms;
      u.c.value.set(S.color);
      u.h.value = clamp((tt - S.t0) / (S.t1 - S.t0));
      u.k.value = 0.9 * f;
      if (chip.dataset.k !== S.k) {
        chip.dataset.k = S.k;
        chip.style.setProperty('--c', S.color);
        chip.replaceChildren(
          el('b', {}, S.sec === null ? S.name : `${S.sec.toFixed(2)} s · ${Math.round(S.mph)} mph`),
          el('span', {}, S.sec === null ? 'No exact time in this file' : `${S.name}, hands to hitter · calculated`),
        );
      }
      const p = S.mid.clone();
      p.y += 0.25;
      p.project(cam);
      const w = chip.offsetWidth;
      const h = chip.offsetHeight;
      const on = p.z < 1;
      chip.style.opacity = on ? f : 0;
      let x = ((p.x + 1) / 2) * W - w / 2;
      const y = ((1 - p.y) / 2) * H - h;
      if (y < 64) {
        // no room above the arc: stand beside it instead of on it
        const ends = [S.t0, S.mid, S.t1].map((v) => (v.isVector3 ? v.clone() : D.fl.at(v)).project(cam)).map((v) => ((v.x + 1) / 2) * W);
        const right = Math.max(...ends) + 22;
        x = right + w < W - 8 ? right : Math.min(...ends) - w - 22;
      }
      chip.style.transform = `translate(${clamp(x, 8, W - w - 8).toFixed(1)}px,${clamp(y, 64, H - h - 60).toFixed(1)}px)`;
    }
    arena.crowd.uT.value = tt + 10;
    const home = D.win === 'A';
    arena.crowd.uCheer.value = clamp((tt - D.dead - 0.05) / 0.8) * (home ? 1 : 0.22);
    arena.board.offset.x = (tt * 0.012) % 1;
    const hit = [...D.netHits].reverse().find((x) => tt >= x.t);
    arena.netU.uHit.value.set(hit ? hit.x : 0, hit ? hit.y : 2, hit ? tt - hit.t : 99, hit ? hit.a : 0);
    const foc = shot === 'free' ? cam.position.distanceTo(orbit.target) : s.foc ? cam.position.distanceTo(s.foc) : cam.position.distanceTo(b);
    pic.draw({
      bodies: cast.map((a) => a.body),
      ball,
      before: step
        ? () => {
            cast.forEach((a) => a.show(tt - step));
            setBallAt(tt - step);
          }
        : null,
      now: () => {
        cast.forEach((a) => a.show(tt));
        setBallAt(tt);
      },
      prevCam: pc,
      shutter: step ? 0.5 : 0,
      focus: foc,
      focusK: SHOTS[shot].near ? 0.05 : 0,
      hide: self ? self.body.headParts || [] : [],
      overlays: [trail, arc],
      noise: (tt * 60) % 97,
    });
    if (opt.tags)
      cast.forEach((a, i) => {
        const p = a.at(tt, 'head');
        p.y += 0.34;
        p.project(cam);
        const on = p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.1 && a !== self;
        const e = D.tags[i];
        e.style.display = on ? '' : 'none';
        e.style.transform = `translate(${(((p.x + 1) / 2) * W).toFixed(1)}px,${(((1 - p.y) / 2) * H).toFixed(1)}px) translate(-50%,-100%)`;
      });
  }

  /* ---- load a rally ---- */
  async function open(i, at) {
    i = clamp(i, 0, M.rallies.length - 1);
    const me = ++token;
    play(false);
    const R = M.rallies[i];
    const bar = $('#busy');
    bar.hidden = false;
    const fill = bar.firstElementChild;
    fill.style.width = '4%';
    await wait();
    if (me !== token) return;
    const old = D ? D.actors.map((a) => a.body.root) : [];
    const N = direct(R, { info: M.teams, kits, scene, look: castOf, body: bodyFor });
    const fresh = N.actors.map((a) => a.body.root);
    for (const x of fresh) if (!old.includes(x)) x.visible = false;
    for (let k = 0; k < N.jobs.length; k++) {
      N.jobs[k]();
      fill.style.width = `${8 + (92 * (k + 1)) / N.jobs.length}%`;
      await wait();
      if (me !== token) {
        for (const x of fresh) if (!old.includes(x)) scene.remove(x);
        return;
      }
    }
    for (const x of old) if (!fresh.includes(x)) scene.remove(x);
    for (const x of fresh) {
      x.visible = true;
      if (!x.parent) scene.add(x);
    }
    D = N;
    ix = i;
    D.from = Math.max(D.T0, -2.1);
    D.attacks = D.ev.filter((e) => e.skill === 'A' && e.p);
    D.sets = [];
    D.ev.forEach((e, k) => {
      const n = D.ev[k + 1];
      if (e.skill === 'E' && n && n.skill === 'A' && n.team === e.team) D.sets.push({ ...pace(e, n), t0: e.t, t1: n.t, k: i + ':' + k, mid: D.fl.at((e.t + n.t) / 2) });
    });
    D.netHits = D.ev.filter((e) => e.skill === 'B').map((e) => ({ t: e.t, x: e.c[0] - 4.5, y: 2.2, a: 0.03 * (e.team === 'A' ? 1 : -1) }));
    if (D.ev.net !== undefined) {
      const p = D.fl.at(D.ev.net);
      D.netHits.push({ t: D.ev.net, x: p.x, y: p.y, a: 0.16 * (D.ev[D.ev.length - 1].team === 'A' ? -1 : 1) });
      D.netHits.sort((a, b) => a.t - b.t);
    }
    const lib = D.P.A.find((p) => p.lib) || D.P.A[0];
    const keep = D.eyeId && D.actors.find((a) => a.id === D.eyeId);
    D.eye = keep || (eyeWant && D.actors.find((a) => a.id === eyeWant)) || lib.a;
    $('#eyes').replaceChildren(
      ...['A', 'B'].map((tm) =>
        el(
          'optgroup',
          { label: nameOf(tm) },
          ...[...D.P[tm]]
            .sort((a, b) => a.num - b.num)
            .map((p) => {
              const o = el('option', { value: p.a.id }, `${p.num}${p.lib ? ' libero' : ''}`);
              if (p.a === D.eye) o.selected = true;
              return o;
            }),
        ),
      ),
    );
    $('#eyes').onchange = (e) => {
      eyeWant = e.target.value;
      D.eye = D.actors.find((a) => a.id === eyeWant);
      dirty = true;
    };
    const tags = $('#tags');
    D.tags = D.actors.map((a) => el('i', { class: a.side_ || a.p.team }, a.p.num));
    tags.replaceChildren(...D.tags);
    const E = ending(R);
    D.end = E;
    arena.say(`SET ${R.set}  •  ${R.a}–${R.b}`);
    $('#title').textContent = `Set ${R.set}, ${R.a}–${R.b}`;
    $('#sub').textContent = `${nameOf(R.serve)} serving · ${E.t}${F.end === 'only' ? ` · ${M.only.title}` : ''}`;
    $('#sa').textContent = R.a;
    $('#sb').textContent = R.b;
    marks();
    rows();
    nav();
    bar.hidden = true;
    const hitAt = at !== undefined && D.ev.find((e) => e.i === at);
    seek(hitAt ? Math.max(D.from, hitAt.t - 2.2) : D.from);
    last = -2;
    hud();
    if (inside) parent.postMessage({ type: 'side-out-3d', do: 'rally', index: i }, '*');
  }
  let eyeWant = null;

  /* ---- controls ---- */
  const camBox = $('#cams');
  Object.entries(SHOTS).forEach(([k, s], i) =>
    camBox.append(
      el(
        'button',
        {
          type: 'button',
          'data-cam': k,
          onclick: () => {
            if (k === 'free' && shot !== 'free') toFree();
            setShot(k);
          },
        },
        s.name,
        el('kbd', {}, String(i + 1)),
      ),
    ),
  );
  const pct = (x) => ((x - T0()) / (T1() - T0())) * 100;
  const bar = $('#seek');
  bar.step = 0.01;
  const now = $('#now');
  let last = -2;
  const nameEv = (e, i) =>
    i === D.ev.length - 1 || (i === D.ev.length - 2 && D.end.by && e.i === M.rallies[ix].hits.indexOf(D.end.by))
      ? e.skill === 'A' && D.end.k === 'kill' && e.team === D.win
        ? 'Kill'
        : e.skill === 'S' && D.end.k === 'ace'
          ? 'Ace'
          : KIND[e.skill]
      : KIND[e.skill];
  const marks = () => {
    const box = $('#marks');
    const w = box.parentElement.clientWidth || 600;
    let free = -99;
    const order = D.ev.map((e, i) => ({ e, i, x: (pct(e.t) / 100) * w }));
    const show = new Set();
    for (const pr of ['SA', 'EB', 'RDFO']) for (const o of order) if (pr.includes(o.e.skill) && !order.some((z) => show.has(z.i) && Math.abs(z.x - o.x) < 44)) show.add(o.i);
    void free;
    box.replaceChildren(
      ...order.map(({ e, i }) => {
        const n = nameEv(e, i);
        return el(
          'button',
          {
            type: 'button',
            class: e.team,
            style: `left:${pct(e.t)}%`,
            title: `${e.num} ${nameOf(e.team)}: ${n}`,
            'aria-label': `${e.num} ${nameOf(e.team)}: ${n}`,
            onclick: () => {
              seek(e.t - 0.55);
              play(true);
            },
          },
          el('span', {}, show.has(i) ? n : '\u00a0'),
        );
      }),
    );
    bar.min = T0();
    bar.max = T1();
  };
  const play = (on) => {
    if (on && D && t >= T1() - 0.02) t = T0();
    playing = on && !!D;
    $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    $('#play').classList.toggle('on', playing);
    dirty = true;
  };
  const seek = (x) => {
    t = clamp(x, T0(), T1());
    dirty = true;
    hud();
  };
  const hud = () => {
    bar.value = t;
    bar.style.setProperty('--p', pct(t) + '%');
    $('#time').textContent = (t < 0 ? '-' : '') + Math.abs(t).toFixed(1) + 's';
    let k = -1;
    D.ev.forEach((e, i) => {
      if (t >= e.t - 0.06) k = i;
    });
    const done = t >= D.dead;
    const key = k + (done ? 100 : 0);
    if (key === last) return;
    last = key;
    const R = M.rallies[ix];
    const e = D.ev[k];
    now.replaceChildren(
      ...(done
        ? [el('b', { class: D.end.by.team }, D.end.by.num), D.end.t.replace(/ by \S+$/, '')]
        : e
          ? [el('b', { class: e.team }, e.num), nameEv(e, k)]
          : [el('b', { class: R.serve }, D.ev[0].num), 'Ready to serve']),
    );
    document.querySelectorAll('#marks button').forEach((b, i) => b.classList.toggle('done', i <= k));
    $('#sa').textContent = R.a + (done && D.win === 'A' ? 1 : 0);
    $('#sb').textContent = R.b + (done && D.win === 'B' ? 1 : 0);
  };
  $('#play').onclick = () => play(!playing);
  bar.oninput = () => {
    play(false);
    seek(+bar.value);
  };
  document.querySelectorAll('[data-rate]').forEach((b) => {
    b.onclick = () => {
      rate = +b.dataset.rate;
      document.querySelectorAll('[data-rate]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    };
  });
  const tog = (id, k, f) => {
    const b = $(id);
    b.onclick = () => {
      opt[k] = !opt[k];
      b.setAttribute('aria-pressed', opt[k]);
      if (f) f();
      dirty = true;
    };
  };
  const key = () => {
    $('#key').hidden = !opt.speed;
  };
  $('#key').append(
    'Hands to hitter',
    ...PACE.map(([, c, n]) => {
      const s = el('span', {});
      s.append(el('i', { style: `background:${c}` }), n);
      return s;
    }),
  );
  key();
  tog('#ospeed', 'speed', key);
  tog('#otrail', 'trail');
  tog('#otags', 'tags', () => {
    $('#tags').hidden = !opt.tags;
  });
  tog('#oon', 'on');
  if (M.only) $('#oon').click();
  const go = async (d) => {
    const list = shown();
    const p = list.indexOf(ix);
    const n = p < 0 ? ix + d : list[p + d];
    if (n === undefined || n < 0 || n >= M.rallies.length) return;
    await open(n, hitOf(n));
    play(true);
  };
  $('#prev').onclick = () => go(-1);
  $('#next').onclick = () => go(1);
  $('#full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
  $('#how').onclick = () => {
    play(false);
    $('#about').showModal();
  };
  $('#about').onclick = (e) => {
    if (e.target.id === 'about') e.target.close();
  };
  $('#clockp').innerHTML = M.rallies.some((x) => x.hits.some((h) => h.exact))
    ? '<b>Times:</b> serves, passes, sets and attacks are timed to the split second from the .xml file. Digs and blocks are fitted between them.'
    : '<b>Times:</b> this match came from a .dvw alone, which only has whole seconds, so timing between touches is fitted and set speeds are not shown. Import it again with its .xml to get them.';

  if (M.rallies.some((x) => x.hits.some((h) => h.rough)))
    $('#clockp').after(el('p', {}, el('b', {}, 'Places: '), 'this file marks court zones and not exact spots, so touches sit in the middle of their zone.'));

  /* ---- the list ---- */
  const ends = M.rallies.map(ending);
  const F = { set: '', num: '', end: M.only ? 'only' : '' };
  const hitOf = (i) => {
    const c = F.end === 'only' && M.only.list.find((x) => x[0] === i);
    return c ? c[1] : undefined;
  };
  const shown = () =>
    M.rallies
      .map((_, i) => i)
      .filter((i) => {
        const x = M.rallies[i];
        return (
          (!F.set || x.set === +F.set) &&
          (!F.num || x.hits.some((h) => h.team + h.num === F.num)) &&
          (!F.end || (F.end === 'only' && M.only.list.some((c) => c[0] === i)) || F.end === ends[i].k || F.end === 'won' + x.won || (F.end === 'long' && x.hits.length >= 10))
        );
      });
  const fill = (id, opts) => {
    $(id).append(...opts.map(([v, n]) => el('option', { value: v }, n)));
    $(id).onchange = (e) => {
      F[{ '#fset': 'set', '#fnum': 'num', '#fend': 'end' }[id]] = e.target.value;
      rows();
      nav();
    };
  };
  fill('#fset', [['', 'All sets'], ...[...new Set(M.rallies.map((x) => x.set))].map((n) => [n, `Set ${n}`])]);
  fill('#fend', [
    ...(M.only ? [['only', M.only.title]] : []),
    ['', 'Any ending'],
    ['kill', 'Kills'],
    ['block', 'Blocks'],
    ['ace', 'Aces'],
    ['error', 'Errors'],
    ['long', '10+ touches'],
    ['wonA', `Won by ${nameOf('A')}`],
    ['wonB', `Won by ${nameOf('B')}`],
  ]);
  {
    const s = $('#fnum');
    s.append(el('option', { value: '' }, 'Any player'));
    for (const tm of ['A', 'B']) {
      const ns = [...new Set(M.rallies.flatMap((x) => x.hits.filter((h) => h.team === tm).map((h) => h.num)))].sort((a, b) => a - b);
      s.append(el('optgroup', { label: nameOf(tm) }, ...ns.map((n) => el('option', { value: tm + n }, `${n}`))));
    }
    s.onchange = (e) => {
      F.num = e.target.value;
      rows();
      nav();
    };
  }
  const nav = () => {
    const l = shown();
    const p = l.indexOf(ix);
    $('#prev').disabled = p < 0 ? ix <= 0 : p === 0;
    $('#next').disabled = p < 0 ? ix >= M.rallies.length - 1 : p === l.length - 1;
  };
  const rows = () => {
    const list = shown();
    const box = $('#rows');
    let set = 0;
    const kids = [];
    for (const i of list) {
      const x = M.rallies[i];
      if (x.set !== set) {
        set = x.set;
        kids.push(el('h3', {}, `Set ${set}`));
      }
      kids.push(
        el(
          'button',
          {
            type: 'button',
            'aria-current': i === ix ? 'true' : undefined,
            onclick: async () => {
              if (innerWidth < 900) panel(false);
              await open(i, hitOf(i));
              play(true);
            },
          },
          el('span', { class: 'sc' }, `${x.a}–${x.b}`),
          el('span', { class: 'ds' }, el('i', { class: ends[i].by.team }), ends[i].t),
          el('span', { class: 'nt' }, x.hits.length === 1 ? '1 touch' : `${x.hits.length} touches`),
        ),
      );
    }
    if (!kids.length) kids.push(el('p', {}, 'No rallies match. Change a filter.'));
    const top = box.scrollTop;
    box.replaceChildren(...kids);
    box.scrollTop = top;
  };
  const panel = (on) => {
    $('#list').hidden = !on;
    $('#open').setAttribute('aria-expanded', on);
    if (on) {
      rows();
      $('#rows [aria-current]')?.scrollIntoView({ block: 'center' });
    }
  };
  $('#open').onclick = () => panel($('#list').hidden);
  $('#shut').onclick = () => {
    panel(false);
    $('#open').focus();
  };

  addEventListener('keydown', (e) => {
    if ($('#about').open || e.ctrlKey || e.metaKey || e.altKey || !D) return;
    const k = e.key;
    const cams = Object.keys(SHOTS);
    if (e.target.closest?.('select')) return;
    if (k === 'Escape') {
      if (!$('#list').hidden) panel(false);
      else if (inside && !document.fullscreenElement) $('#close').click();
    } else if (k === ' ') {
      if (e.target.closest?.('#rows,header')) return;
      if (e.target.closest?.('button')) e.target.blur();
      e.preventDefault();
      play(!playing);
    } else if (k === 'ArrowRight' || k === 'ArrowLeft') {
      e.preventDefault();
      play(false);
      seek(t + (k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 0.5 : 1 / 30));
    } else if (+k >= 1 && +k <= cams.length) document.querySelector(`[data-cam="${cams[k - 1]}"]`).click();
    else if (k === 'f') $('#full').click();
    else if (k === 'n') go(1);
    else if (k === 'p') go(-1);
  });
  addEventListener('resize', () => D && marks());
  addEventListener('message', (e) => {
    if (inside && e.source === window.parent && e.data && e.data.type === 'side-out-3d' && e.data.go !== undefined) open(e.data.go, e.data.at).then(() => play(true));
  });

  setShot(SHOTS[HASH.cam] ? HASH.cam : 'tv');
  await open(HASH.r !== undefined ? +HASH.r : M.start || 0, HASH.r !== undefined ? undefined : M.at);
  if (HASH.t !== undefined) seek(+HASH.t);
  draw(t);
  draw(t);
  $('#load').remove();
  document.body.classList.add('ready');
  let prev = 0;
  let slow = 0;
  let n = 0;
  let sum = 0;
  window.APP = {
    open,
    draw: (x, c, step) => {
      if (c) setShot(c);
      t = x;
      hud();
      if (step) playing = true;
      draw(x);
      if (step) playing = false;
      return true;
    },
    get D() {
      return D;
    },
    info: () => ({ ...r.info.render, q, W, H }),
    cam,
    orbit,
    panel,
    opt,
    rate: (v) => {
      rate = v;
    },
  };
  const loop = (ms) => {
    requestAnimationFrame(loop);
    const real = (ms - prev) / 1000;
    const dt = Math.min(0.1, real);
    prev = ms;
    if (document.hidden || !D) return;
    if (playing) {
      t += dt * rate;
      if (t >= T1()) {
        t = T1();
        play(false);
        if (opt.on) go(1);
      }
      hud();
      dirty = true;
      if (real < 3) {
        sum += real;
        n++;
      }
      if (n >= 40 || (sum > 1.2 && n > 2)) {
        const f = sum / n;
        n = 0;
        sum = 0;
        if (!lock && f > 0.0225 && q < QL.length - 1) {
          slow++;
          if (slow >= 2 || f > 0.05) {
            q = Math.min(QL.length - 1, q + (f > 0.08 ? 2 : 1));
            slow = 0;
            size();
          }
        } else slow = 0;
      }
    } else if (shot === 'free') orbit.update();
    if (dirty) {
      dirty = false;
      draw(t);
    }
  };
  if (!HASH.still) {
    requestAnimationFrame((x) => {
      prev = x;
      loop(x);
    });
    if (HASH.t === undefined) play(true);
  }
  window.READY = 1;
}
main().catch((e) => {
  console.error(e);
  const l = $('#load');
  if (l) l.innerHTML = `<b>Something went wrong while building the scene.</b><span></span>`;
  if (l) l.lastChild.textContent = e.message;
});
