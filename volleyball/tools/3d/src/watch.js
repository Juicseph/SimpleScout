/* The 3D viewer: any rally of a match, from the touches in its stats file. It gets the match from window.MATCH or from the page that opened it. */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadMotion } from './motion.js';
import { loadBody, makePlayer } from './player.js';
import { direct } from './director.js';
import { castOf } from './cast.js';
import { kitsOf, COLORS } from './kits.js';
import { buildArena, makeBall } from './arena.js';
import { makePeople } from './people.js';
import { photoMode } from './photo.js';
import { makePicture, QL } from './picture.js';
import { env, smooth, world } from './anim.js';
import { film, frames, pickCodec } from './film.js';
import '../../../js/core/points.js';
import { makeDefend } from './defend.js';
import { makeSwap } from './swap.js';
import '../../../js/ink.js';
const tag = (num) => globalThis.VB.points.named(num) || '?'; // a player nobody wrote down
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
let FPSS = 1 / 60; // how long one drawn frame lasts, for shutter blur

/* ---- words for what happened ---- */
const KIND = { S: 'Serve', R: 'Pass', E: 'Set', A: 'Attack', B: 'Block', D: 'Dig', F: 'Free ball', O: 'Over' };
const { ending } = globalThis.VB.points; // shared with the app's own reports
const { PACE, pace, rallyTime } = globalThis.VB.flight; // shared with the set speed drawn on film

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
  const air = inside && !!M.radio && !M.drawn && !M.test && !M.sync; // the radio call: the app around this page does the talking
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
  const body = loadBody(window.BODY_JSON);
  loadMotion(window.MOTION, body);
  await wait();
  const cam = new THREE.PerspectiveCamera(40, 1, 0.06, 120);
  const pcam = new THREE.PerspectiveCamera(40, 1, 0.06, 120);
  const pic = makePicture(r, scene, arena, cam);
  const ball = makeBall();
  scene.add(ball);
  pic.track(ball);
  const kits = kitsOf(M.teams);
  const people = makePeople(scene, body, { kits, colors: col, home: (M.teams.A.word || M.teams.A.name).toUpperCase(), font: '"Fira Sans Extra Condensed","Arial Narrow",sans-serif' });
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
        const z = test ? test.side : swap && swap.on ? swap.side : 1; // behind the defense being tested, or the block
        return { p: V3(b.x * 0.12, 5.0 - k * 1.2, (15.6 - k * 3 * w) * z), at: V3(b.x * 0.22, 1.05, -1.2 * z).lerp(party(), k * 0.7), fov: 42 * wide() };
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
        // With the ball behind them, as when their own team serves, players watch the other side.
        const far = world(4.5, a.p.team === 'A' ? 5 : -5, 1.4);
        const own = -Math.sign(far.z);
        const behind = smooth((own * (b.z - h.z) + 0.8) / 2);
        const at = b.lerp(net, 0.35).lerp(far, behind).lerp(party().setY(1.5), over(tt) * 0.6);
        const d = at.clone().sub(h).setY(0).normalize();
        return { p: h.addScaledVector(d, 0.13).add(V3(0, 0.07, 0)), at, fov: 74, self: a };
      },
    },
    top: {
      name: 'From above',
      f: () => {
        if (test) return { p: V3(0, 36, 4.3 * test.side), at: V3(0, 0, 4.3 * test.side), fov: (Math.atan(Math.max(6.6, 5.6 / cam.aspect) / 36) * 360) / Math.PI, up: V3(0, 0, -test.side) };
        const tall = cam.aspect < 1;
        const need = tall ? Math.max(10.6, 6.2 / cam.aspect) : Math.max(6.2, 10.9 / cam.aspect);
        return { p: V3(0, 36, 0), at: V3(0, 0, 0), fov: (Math.atan(need / 36) * 360) / Math.PI, up: tall ? V3(0, 0, -1) : V3(-1, 0, 0) };
      },
    },
    free: { name: 'Free', f: null },
  };
  /* The camera that filmed the match, worked out in the app from the court lines the coach clicked. */
  const V = M.view || null;
  if (V) {
    const dir = world(...V.p.map((v, i) => v + V.dir[i])).sub(world(...V.p));
    const up = world(...V.p.map((v, i) => v + V.up[i])).sub(world(...V.p));
    SHOTS.film = {
      name: 'Film camera',
      // the film is shown whole, so a narrower window sees it smaller
      f: () => ({ p: world(...V.p), at: world(...V.p).addScaledVector(dir, 12), up, fov: (Math.atan(Math.tan((V.fov * Math.PI) / 360) * Math.max(1, V.asp / cam.aspect)) * 360) / Math.PI, as: true }),
    };
    SHOTS.fly = { hidden: true, f: () => flight.at };
  }
  let flight = null; // on the way from the film camera to a free look: { at, ... }
  const orbit = new OrbitControls(cam, canvas);
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.12;
  orbit.minDistance = 1.2;
  orbit.rotateSpeed = 0.55;
  orbit.maxDistance = 22;
  orbit.maxPolarAngle = Math.PI / 2 - 0.02;
  let shot = 'tv';
  let filming = null; // set while a video is being made
  const lastAt = V3();
  const setShot = (k) => {
    shot = k;
    document.querySelectorAll('[data-cam]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.cam === k));
    $('#eyes').hidden = k !== 'eye';
    dirty = true;
  };
  const toFree = () => {
    cam.up.copy(UP);
    if (cam.position.y > 14) cam.position.set(11, 9, 0.5); // coming down from above
    orbit.target.copy(cam.position).add(
      lastAt
        .clone()
        .sub(cam.position)
        .setLength(Math.min(9, cam.position.distanceTo(lastAt))),
    );
  };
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
    if (filming) return;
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
  const UP = V3(0, 1, 0);
  const place = (c, tt) => {
    const s = SHOTS[shot].f(tt);
    c.position.copy(s.p);
    c.up.copy(s.up || UP);
    c.fov = s.as ? s.fov : clamp(s.fov, 14, 95);
    c.aspect = cam.aspect;
    c.lookAt(s.at);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    return s;
  };

  let follow = null; // running next to the film: { index, at, playing, rate }, at in the file's own seconds
  let test = null; // the test-a-defense mode, when the app asks for it
  let swap = null; // the change-the-set mode
  let live = null; // the set whose speed is on screen
  /* a drawing made on a wider picture is shown smaller here, so none of it is cut off */
  const squeeze = () => (held && held.src.cam.asp ? Math.max(1, held.src.cam.asp / cam.aspect) : 1);
  // a drawing belongs to the view it was made in
  const asDrawn = (k) => {
    const c = held.src.cam;
    const s = { at: V3(...c.at), self: c.eye && D.actors.find((a) => a.id === c.eye) };
    k.position.set(...c.p);
    k.up.set(...c.up);
    k.aspect = cam.aspect;
    k.fov = (Math.atan(Math.tan((c.fov * Math.PI) / 360) * squeeze()) * 360) / Math.PI;
    k.lookAt(s.at);
    k.updateProjectionMatrix();
    k.updateMatrixWorld();
    return s;
  };
  /* the floor, for marks that lie on it: court metres to and from the picture */
  const kcam = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  const sheet = () => {
    let k = cam;
    if (held) asDrawn((k = kcam));
    const z = squeeze() / 2;
    const ray = new THREE.Raycaster();
    const floor = new THREE.Plane(V3(0, 1, 0), 0);
    return {
      to: ([x, y]) => {
        const p = world(x, y, 0.01).project(k);
        return p.z < 1 ? [p.x * k.aspect * z, -p.y * z] : null;
      },
      from: ([x, y]) => {
        ray.setFromCamera(new THREE.Vector2(x / k.aspect / z, -y / z), k);
        const p = ray.ray.intersectPlane(floor, V3());
        return p && p.distanceTo(k.position) < 60 ? [p.x + 4.5, -p.z] : null;
      },
    };
  };
  /* where a set's label goes: over the top of its arc, or next to it when there is no room */
  const beside = (S, w, h, top) => {
    const p = S.mid.clone();
    p.y += 0.25;
    p.project(cam);
    let x = ((p.x + 1) / 2) * W - w / 2;
    const y = ((1 - p.y) / 2) * H - h;
    if (y < top) {
      const ends = [S.t0, S.mid, S.t1].map((v) => (v.isVector3 ? v.clone() : D.fl.at(v)).project(cam)).map((v) => ((v.x + 1) / 2) * W);
      const right = Math.max(...ends) + 22;
      x = right + w < W - 8 ? right : Math.min(...ends) - w - 22;
    }
    return { x: clamp(x, 8, Math.max(8, W - w - 8)), y: clamp(y, top, Math.max(top, H - h - 60)), on: p.z < 1 };
  };

  /* eyes that follow the ball, blinks, effort at the ball, and how they take the end of it */
  const eyeV = V3();
  const headM = new THREE.Matrix4();
  function faces(tt) {
    for (const a of D.actors) {
      const b = a.body;
      if (!b.uFace) continue;
      const m = b.bones[b.idx.head].matrixWorld;
      eyeV.copy(D.look(a, tt)).applyMatrix4(headM.copy(m).invert()).sub(eyeV2.copy(b.extra['joint-l-eye']).setX(0).sub(b.J[b.idx.head]).multiplyScalar(b.S));
      const far = Math.max(0.3, Math.abs(eyeV.z));
      b.uGaze.value.set(clamp((eyeV.x / far) * 0.7, -0.34, 0.34), clamp((eyeV.y / far) * 0.7, -0.26, 0.26));
      const s = a.seed;
      // a blink every few seconds, never while the ball is on them
      const mine = D.ev.filter((e) => e.p && e.p.a === a);
      const busy = mine.some((e) => tt > e.t - 0.5 && tt < e.t + 0.12);
      const every = 2.3 + (s % 5) * 0.5;
      const c = (((tt + 50 + s * 1.37) % every) + every) % every;
      const blink = busy ? 0 : c < 0.07 ? smooth(c / 0.07) : c < 0.2 ? 1 - smooth((c - 0.07) / 0.13) : 0;
      const push = Math.max(0, ...mine.map((e) => env(tt, e.t - 0.22, e.t - 0.04, e.t + 0.06, e.t + 0.35) * ('AS'.includes(e.skill) ? 0.9 : 'BD'.includes(e.skill) ? 0.7 : 0.25)));
      const after = smooth((tt - D.dead - 0.15 - (s % 4) * 0.06) / 0.5);
      const won = a.p.team === D.win;
      const shout = won ? after * (0.35 + 0.35 * Math.sin(tt * 3.1 + s * 1.9) ** 2) : 0;
      b.uFace.value.set(Math.max(blink, won ? after * 0.12 : after * 0.16), won ? after * (0.75 + (s % 3) * 0.12) : 0, Math.max(shout, push * 0.3, 0.05), Math.max(push, won ? 0 : after * 0.4));
    }
  }
  const eyeV2 = V3();

  function draw(tt) {
    if (!D) return;
    let s = null;
    let pc = null;
    const step = filming ? filming.step : playing && !held ? FPSS * rate : 0;
    if (held) {
      s = asDrawn(cam);
    } else if (shot !== 'free') {
      s = place(cam, tt);
      lastAt.copy(s.at);
      if (step) {
        place(pcam, tt - step);
        pc = pcam;
      }
    } else {
      cam.up.copy(UP);
      cam.fov = 45;
      orbit.update();
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
    for (const m of arena.roof) m.visible = cam.position.y < 14;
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
    const S = (opt.speed && !moving && D.sets.find((x) => tt >= x.t0 && tt < x.t1 + 1.1)) || null;
    live = S;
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
          el('span', {}, S.sec === null ? 'No exact time in this file' : `${S.name}, hands to hitter · ${M.drawn ? 'your tempo' : M.rallies[ix].swap ? 'changed by you' : 'calculated'}`),
        );
      }
      const { x, y, on } = beside(S, chip.offsetWidth, chip.offsetHeight, 64);
      chip.style.opacity = on ? f : 0;
      S.fade = on ? f : 0;
      chip.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    arena.crowd.uT.value = tt + 10;
    const home = D.win === 'A';
    arena.crowd.uCheer.value = clamp((tt - D.dead - 0.05) / 0.8) * (home ? 1 : 0.22);
    people.at(tt, tt - D.dead, D.win);
    faces(tt);
    arena.board.offset.x = (tt * 0.012) % 1;
    const hit = [...D.netHits].reverse().find((x) => tt >= x.t);
    arena.netU.uHit.value.set(hit ? hit.x : 0, hit ? hit.y : 2, hit ? tt - hit.t : 99, hit ? hit.a : 0);
    const foc = held ? cam.position.distanceTo(s.at) : shot === 'free' ? cam.position.distanceTo(orbit.target) : s.foc ? cam.position.distanceTo(s.foc) : cam.position.distanceTo(b);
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
      focusK: !held && !moving && SHOTS[shot].near ? 0.05 : 0,
      hide: self ? self.body.headParts || [] : [],
      overlays: [trail, arc, ...[test, swap].filter(Boolean).map((x) => x.group)],
      noise: (tt * 60) % 97,
    });
    if (moving) chips();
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
  async function open(i, at, back) {
    i = clamp(i, 0, M.rallies.length - 1);
    if (swap && swap.on && i !== swap.state.i) calm();
    ink.finish(true);
    const me = ++token;
    play(false);
    if (i !== ix) {
      past.length = 0;
      yours = true;
    }
    const R = M.rallies[i];
    const bar = $('#busy');
    bar.hidden = false;
    const fill = bar.firstElementChild;
    fill.style.width = '4%';
    await wait();
    if (me !== token) return;
    const old = D ? D.actors.map((a) => a.body.root) : [];
    const N = direct(yours ? R : { ...R, fix: null }, { info: M.teams, kits, scene, look: castOf, body: bodyFor });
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
    if (test) {
      const hit = D.ev.find((e) => e.i === R.test.hi);
      const last = D.ev[D.ev.length - 1];
      D.hitAt = hit.t;
      D.from = Math.max(D.T0, hit.t - 2.6);
      D.T1 = R.test.end === 'dig' ? last.t + 0.05 : D.dead + 0.9; // what comes after is not part of the test
    }
    if (R.swap) {
      const hit = D.ev[D.ev.length - 1];
      const first = D.ev[D.ev.length - 3] || D.ev[0];
      D.hitAt = hit.t;
      D.from = Math.max(D.T0, first.t - 0.7);
      D.T1 = hit.t + 0.05; // nobody knows what would have come next
    }
    D.attacks = D.ev.filter((e) => e.skill === 'A' && e.p);
    D.sets = [];
    delete $('#speed').dataset.k; // the same place in a rally can hold another set now
    D.ev.forEach((e, k) => {
      const n = D.ev[k + 1];
      if (e.skill === 'E' && n && n.skill === 'A' && n.team === e.team) D.sets.push({ ...pace(e, n), t0: e.t, t1: n.t, k: i + ':' + k, mid: D.fl.at((e.t + n.t) / 2) });
    });
    const when = (n) => (D.ev.find((e) => e.i === n.i) || [...D.ev].reverse().find((e) => e.i <= n.i) || D.ev[0]).t + n.dt;
    D.notes = (R.ink || []).map((n) => ({ src: n, t: clamp(when(n), D.from, D.T1) })).sort((a, b) => a.t - b.t);
    D.netHits = D.ev.filter((e) => e.skill === 'B').map((e) => ({ t: e.t, x: e.c[0] - 4.5, y: 2.2, a: 0.03 * (e.team === 'A' ? 1 : -1) }));
    if (D.ev.net !== undefined) {
      const p = D.fl.at(D.ev.net);
      D.netHits.push({ t: D.ev.net, x: p.x, y: p.y, a: 0.16 * (D.ev[D.ev.length - 1].team === 'A' ? -1 : 1) });
      D.netHits.sort((a, b) => a.t - b.t);
    }
    const lib = D.P.A.find((p) => p.lib) || D.P.A[0];
    const keep = D.eyeId && D.actors.find((a) => a.id === D.eyeId);
    D.eye = keep || (eyeWant && D.actors.find((a) => a.id === eyeWant)) || (M.eyes && (D.P[M.eyes].find((p) => p.zone === 6) || D.P[M.eyes][0]).a) || lib.a;
    $('#eyes').replaceChildren(
      ...['A', 'B'].map((tm) =>
        el(
          'optgroup',
          { label: nameOf(tm) },
          ...[...D.P[tm]]
            .sort((a, b) => a.num - b.num)
            .map((p) => {
              const o = el('option', { value: p.a.id }, `${tag(p.num)}${p.lib ? ' libero' : ''}`);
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
    D.tags = D.actors.map((a) => el('i', { class: a.side_ || a.p.team }, tag(a.p.num)));
    tags.replaceChildren(...D.tags);
    const E = test ? { k: '', t: test.say(R), by: R.hits[R.test.hi] } : R.swap ? { k: '', t: swap.say(), by: R.hits[R.hits.length - 1] } : ending(R);
    D.end = E;
    people.officials(D);
    arena.say(M.drawn ? (M.drawn.serves ? 'SERVE RECEIVE' : 'PLAYBOOK') : `SET ${R.set}  •  ${R.a}–${R.b}`);
    $('#title').textContent = M.drawn ? `${M.drawn.name}: ${R.plan.title.toLowerCase()}` : `Set ${R.set}, ${R.a}–${R.b}`;
    $('#sub').textContent = M.drawn ? R.plan.say : test ? `Swing ${i + 1} of ${M.rallies.length} · ${E.t}` : `${nameOf(R.serve)} serving · ${E.t}${F.end === 'only' ? ` · ${M.only.title}` : ''}`;
    if (test) test.shown(R);
    $('#sa').textContent = R.a;
    $('#sb').textContent = R.b;
    label();
    marks();
    rows();
    nav();
    bar.hidden = true;
    const hitAt = at !== undefined && D.ev.find((e) => e.i === at);
    seek(back !== undefined ? back : hitAt ? Math.max(D.from, hitAt.t - 2.2) : D.from);
    last = -2;
    hud();
    if (moving) lay();
    if (inside && back === undefined) parent.postMessage({ type: 'side-out-3d', do: 'rally', index: i }, '*');
    if (air) parent.postMessage({ type: 'side-out-3d', do: 'touches', index: i, times: D.ev.map((e) => [e.i, e.t]), to: D.T1 }, '*');
  }
  let eyeWant = null;

  /* ---- what the coach adds: spots and drawings, kept with the rally ---- */
  const stage = $('#stage');
  const ink = window.VB.ink.layer(
    stage,
    () => {
      const h = H / squeeze();
      return { x: 0, y: (H - h) / 2, w: W, h };
    },
    { floor: () => (D ? sheet() : null), nofloor: () => {}, above: () => {} },
  );
  let held = null; // the drawing on screen
  let stay = 0; // seconds it still stays up during play
  let yours = true; // show the coach's spots, or the estimate they replaced
  let moving = false;
  const past = []; // for undo
  const r2 = (v) => Math.round(v * 100) / 100;
  const save = () => {
    const R = M.rallies[ix];
    for (const k of ['fix', 'ink']) if (R[k] && !R[k].length) delete R[k];
    if (inside && !test && !R.swap) parent.postMessage({ type: 'side-out-3d', do: 'keep', index: ix, fix: R.fix || [], ink: R.ink || [] }, '*');
    label();
    rows();
  };
  const label = () => {
    if (test) return void ($('#rec').textContent = 'What if: defenders placed by you. Not video');
    if (M.rallies[ix].swap) return void ($('#rec').textContent = 'What if: the set is changed by you. Not video');
    if (M.drawn) return void ($('#rec').textContent = M.drawn.serves ? 'Real serves at a planned formation, not video' : 'A play drawn up by the coach, not video');
    const n = yours ? (M.rallies[ix].fix || []).length : 0;
    $('#rec').textContent = `Reconstruction from match stats, not video${n ? ` · ${n} ${n === 1 ? 'spot' : 'spots'} set by coach` : ''}`;
  };
  const anchor = () => {
    const e = D.ev.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a));
    return { i: e.i, dt: Math.round((t - e.t) * 1000) / 1000 };
  };
  const show = (n, secs = 0) => {
    held = n;
    stay = secs;
    ink.show(n ? n.src.marks : []);
    dirty = true;
  };
  async function sketch() {
    if (swap && swap.on) return;
    if (ink.busy) return ink.finish(true);
    play(false);
    if (moving) move(false);
    const R = M.rallies[ix];
    const old = held;
    const was = old ? old.src : null;
    if (!old) draw(t);
    const at = shot === 'free' ? orbit.target : lastAt;
    const view = was ? was.cam : { p: cam.position.toArray().map(r2), at: at.toArray().map(r2), up: cam.up.toArray(), fov: r2(cam.fov), asp: r2(cam.aspect), eye: shot === 'eye' ? D.eye.id : null };
    const src = { id: was ? was.id : Date.now().toString(36), ...(was ? { i: was.i, dt: was.dt } : anchor()), cam: view };
    const here = { src: { ...src, marks: [] }, t: old ? old.t : t };
    const mine = token;
    held = here; // keeps the view still
    stage.classList.add('tool');
    const got = await ink.edit(was ? was.marks : []);
    stage.classList.remove('tool');
    if (got) R.ink = [...(R.ink || []).filter((n) => n !== was), ...(got.length ? [{ ...src, marks: got }] : [])];
    if (mine !== token) return void (held === here && show(null));
    if (got) {
      save();
      D.notes = [...D.notes.filter((n) => n !== old), ...(got.length ? [{ src: R.ink[R.ink.length - 1], t: here.t }] : [])].sort((a, b) => a.t - b.t);
      marks();
    }
    if (held === here) show(got ? D.notes.find((n) => n.src.id === src.id) || null : old);
  }
  $('#oink').onclick = sketch;

  /* Move players: a number at everyone's feet that can be dragged across the floor. */
  const chipBox = $('#moves');
  const say = el('p', { 'aria-live': 'polite' });
  const undo = el('button', { type: 'button' }, 'Undo');
  const reset = el('button', { type: 'button' }, 'Clear rally');
  const both = [
    [false, 'Estimated'],
    [true, 'Yours'],
  ].map(([v, n]) => el('button', { type: 'button', onclick: () => v !== yours && ((yours = v), redo()) }, n));
  const mbar = el('div', { class: 'ink-bar', id: 'mbar', role: 'toolbar', 'aria-label': 'Move players', hidden: true }, say, el('div', { class: 'cmp' }, ...both), el('div', {}, undo, reset, el('button', { type: 'button', class: 'go', onclick: () => move(false) }, 'Done')));
  stage.append(mbar);
  const HELP = 'Drag a number to where they were, or should have been.';
  const redo = () => open(ix, undefined, t);
  const change = async (fix, text) => {
    const R = M.rallies[ix];
    past.push(R.fix || []);
    R.fix = fix;
    yours = true;
    save();
    await redo();
    say.textContent = text || HELP;
  };
  undo.onclick = async () => {
    if (test) return test.undo();
    if (!past.length) return;
    M.rallies[ix].fix = past.pop();
    save();
    await redo();
    say.textContent = HELP;
  };
  reset.onclick = () => change([], 'Back to the estimate. Undo brings your spots back.');
  const locked = (a) => a.p.locks.some((l) => t > l[0] && t < l[1]);
  const foot = (a) => a.at(t, 'pelvis').setY(0);
  const mineAt = (a) => yours && D.fixes.some((f) => f.who === a.id && !f.stuck && Math.abs(f.t - t) < 0.3);
  const ray = new THREE.Raycaster();
  const floorAt = (x, y) => {
    const b = stage.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / W) * 2 - 1, 1 - ((y - b.top) / H) * 2), cam);
    const { origin: o, direction: d } = ray.ray;
    return d.y > -0.02 ? null : o.clone().addScaledVector(d, -o.y / d.y);
  };
  const chips = () => {
    for (const { a, b } of D.chips) {
      const p = foot(a).project(cam);
      b.hidden = !(p.z < 1 && Math.abs(p.x) < 1.02 && Math.abs(p.y) < 1.05);
      b.style.transform = `translate(${(((p.x + 1) / 2) * W - 19).toFixed(1)}px,${(((1 - p.y) / 2) * H - 19).toFixed(1)}px)`;
      b.classList.toggle('lock', locked(a));
      b.classList.toggle('mine', (!test && mineAt(a)) || !!a.shift);
    }
  };
  const busyText = (a) => `${tag(a.p.num)} is playing the ball here, so that spot comes from the file. Pause a bit earlier or later.`;
  /* keeps someone on their own side and on the floor; sets how far they are being dragged */
  const drag = (a, p) => {
    const s = a.side === 'A' ? 1 : -1;
    const was = foot(a).sub(V3(a.shift ? a.shift.x : 0, 0, a.shift ? a.shift.z : 0));
    a.shift = { x: clamp(p.x, -7.4, 7.4) - was.x, z: s * clamp(p.z * s, 0.42, 13) - was.z };
    dirty = true;
    if (test) test.live(a.p.num, foot(a));
  };
  const drop = async (a) => {
    if (!a.shift) return;
    const p = foot(a);
    const far = Math.hypot(a.shift.x, a.shift.z);
    if (test && far >= 0.06) return void test.drop(a.p.num, p);
    if (far < 0.06) {
      a.shift = null;
      dirty = true;
      return;
    }
    const f = { who: a.id, ...anchor(), x: r2(p.x + 4.5), y: r2(-p.z) };
    const near = D.fixes.filter((g) => g.who === a.id && Math.abs(g.t - t) < 0.3).map((g) => g.i + ':' + g.dt);
    await change([...(M.rallies[ix].fix || []).filter((g) => !(g.who === a.id && near.includes(g.i + ':' + g.dt))), f]);
    const got = D.fixes.find((g) => g.who === f.who && g.i === f.i && g.dt === f.dt);
    const m = D.actors.find((x) => x.id === f.who);
    const off = m ? Math.hypot(foot(m).x + 4.5 - f.x, -foot(m).z - f.y) : 0;
    if (got && got.stuck) say.textContent = busyText(a);
    else if (off > 0.45) say.textContent = `${tag(a.p.num)} could not get that far and still make the next touch in the file, so this is as close as it goes.`;
    else say.textContent = `${tag(a.p.num)} moved. Play it to see them get there.`;
  };
  const lay = () => {
    const had = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.who : null;
    D.chips = D.actors.filter((a) => !test || (a.side === test.O && test.slotOf(a.p.num))).map((a) => {
      const slot = test ? test.slotName(test.slotOf(a.p.num)) : null;
      const b = el('button', { type: 'button', class: a.side, 'data-who': a.id, ...(slot && !test.blocking(test.slotOf(a.p.num)) ? { 'data-slot': slot } : {}), 'aria-label': `${slot || nameOf(a.side)} ${tag(a.p.num)}. Arrow keys move.` }, a.p.num);
      b.onpointerdown = (e) => {
        if (e.button) return;
        e.preventDefault();
        b.focus({ preventScroll: true });
        if (!yours) return void (say.textContent = 'This is the estimate. Switch to Yours to move people.');
        if (locked(a)) return void (say.textContent = busyText(a));
        const g = floorAt(e.clientX, e.clientY);
        if (!g) return;
        const grab = foot(a).sub(g);
        b.setPointerCapture(e.pointerId);
        b.classList.add('go');
        b.onpointermove = (m) => {
          const q = floorAt(m.clientX, m.clientY);
          if (q) drag(a, q.add(grab));
        };
        b.onpointerup = b.onpointercancel = () => {
          b.onpointermove = b.onpointerup = b.onpointercancel = null;
          b.classList.remove('go');
          drop(a);
        };
      };
      let timer = 0;
      b.onkeydown = (e) => {
        const d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
        if (!d) return;
        e.preventDefault();
        e.stopPropagation();
        if (!yours) return;
        if (locked(a)) return void (say.textContent = busyText(a));
        const [r, u] = [V3().setFromMatrixColumn(cam.matrixWorld, 0), V3().setFromMatrixColumn(cam.matrixWorld, 1)];
        if (Math.hypot(u.x, u.z) < 0.3) u.copy(cam.getWorldDirection(V3()));
        const s = e.shiftKey ? 0.5 : 0.1;
        drag(a, foot(a).add(r.setY(0).normalize().multiplyScalar(d[0] * s)).add(u.setY(0).normalize().multiplyScalar(d[1] * s)));
        clearTimeout(timer);
        timer = setTimeout(() => drop(a), 700);
      };
      return { a, b };
    });
    chipBox.replaceChildren(...D.chips.map((c) => c.b));
    if (had) D.chips.find((c) => c.a.id === had)?.b.focus({ preventScroll: true });
    const n = (M.rallies[ix].fix || []).length;
    undo.disabled = test ? !test.canUndo : !past.length;
    reset.disabled = !n;
    reset.hidden = !!test;
    both.forEach((b, k) => b.setAttribute('aria-pressed', String(!!k === yours)));
    mbar.querySelector('.cmp').hidden = !n || !!test;
    dirty = true;
  };
  let camWas = null;
  const move = (on) => {
    if (on === moving || (on && swap && swap.on)) return;
    if (on) {
      ink.finish(true);
      play(false);
      show(null);
      camWas = shot;
      setShot('top');
      if (test && D) seek(D.hitAt - 0.2);
    }
    moving = on;
    if (test) test.arcs.visible = on;
    chipBox.hidden = mbar.hidden = !on;
    stage.classList.toggle('tool', on);
    $('#omove').setAttribute('aria-pressed', on);
    if (on) {
      say.textContent = test ? 'Drag your defenders. Front-row players at the net block, and slide with the hitter.' : HELP;
      lay();
    } else {
      if (shot === 'top' && camWas) setShot(camWas);
      if (!yours) {
        yours = true;
        redo();
      }
    }
  };
  $('#omove').onclick = () => move(!moving);

  /* ---- change the set ---- */
  const HIDE = ['#open', '#omove', '#oink'];
  let before = null; // the camera to go back to
  const calm = () => {
    swap.stop();
    swap.box.remove();
    document.body.classList.remove('test');
    for (const id of HIDE) $(id).hidden = false;
    $('#oswap').setAttribute('aria-pressed', 'false');
    if (before) setShot(before);
    before = null;
  };
  const real = async () => {
    const { i, si } = swap.state;
    calm();
    await open(i, si + 1);
  };
  const changeSet = async () => {
    if (swap && swap.on) return real();
    if (!D) return;
    swap = swap || makeSwap({
      M,
      scene,
      el,
      tag,
      nameOf,
      // hold: a new time for the same ball, so stay at the swing. Otherwise watch it from the pass.
      reopen: async (i, hold) => {
        await open(i);
        seek(hold ? D.T1 : D.from);
        play(!hold);
      },
      leave: real,
    });
    const sets = swap.can(D);
    if (!sets.length) return;
    if (moving) move(false);
    ink.finish(true);
    show(null);
    play(false);
    if (!$('#list').hidden) panel(false);
    const e = [...sets].reverse().find((x) => x.t <= t + 0.4) || sets[0];
    before = shot;
    document.body.classList.add('test');
    $('#stage').after(swap.box);
    for (const id of HIDE) $(id).hidden = true;
    $('#oswap').setAttribute('aria-pressed', 'true');
    $('#swapp').hidden = false;
    const ready = swap.start(ix, D, e);
    setShot('end');
    await ready;
  };
  $('#oswap').onclick = changeSet;

  /* ---- controls ---- */
  const camBox = $('#cams');
  Object.entries(SHOTS).filter(([, s]) => !s.hidden).forEach(([k, s], i) =>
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
  /* ---- save as a video ---- */
  const F_ = $('#film');
  const pageOf = (id) => ['#fopts', '#fbusy', '#fdone'].forEach((x) => ($(x).hidden = x !== id));
  let shape = 'wide';
  let frate = 1;
  let url = null;
  const SIZES = { wide: [1280, 720], tall: [720, 1280] };
  const HEAD = (px) => `800 ${px}px "Fira Sans Extra Condensed","Arial Narrow",sans-serif`;
  const BODY = (px, w = 600) => `${w} ${px}px system-ui,-apple-system,"Segoe UI",sans-serif`;
  /* everything on screen that is not 3D, painted onto the frame at k times its usual size */
  function dress(g, w, h, k, fr, bare) {
    const css = getComputedStyle(document.documentElement);
    const v = (n) => css.getPropertyValue(n).trim();
    const box = (x, y, bw, bh, c, r = 7 * k) => {
      g.fillStyle = c;
      g.beginPath();
      g.roundRect(x, y, bw, bh, r);
      g.fill();
    };
    const text = (s, x, y, c, font, a = 'left') => {
      g.font = font;
      g.fillStyle = c;
      g.textAlign = a;
      g.textBaseline = 'middle';
      g.fillText(s, x, y);
    };
    const R = M.rallies[ix];
    const pad = 16 * k;
    // score
    let x = pad;
    const cells = M.drawn ? [
      [$('#na').textContent, v('--h'), v('--hi')],
      [M.drawn.name, '#fff', '#14161b'],
      [R.plan.title, '#14161b', '#fff'],
    ] : [
      [$('#na').textContent, v('--h'), v('--hi')],
      [$('#sa').textContent, '#fff', '#14161b'],
      [$('#nb').textContent, v('--v'), v('--vi')],
      [$('#sb').textContent, '#fff', '#14161b'],
      [`Set ${R.set}`, '#14161b', '#fff'],
    ];
    g.save();
    g.font = HEAD(20 * k);
    const ws = cells.map(([s]) => g.measureText(s).width + 22 * k);
    g.beginPath();
    g.roundRect(pad, pad, ws.reduce((a, b) => a + b, 0), 38 * k, 7 * k);
    g.clip();
    cells.forEach(([s, bg, fg], i) => {
      g.fillStyle = bg;
      g.fillRect(x, pad, ws[i] + 1, 38 * k);
      text(s, x + ws[i] / 2, pad + 20 * k, fg, HEAD(20 * k), 'center');
      x += ws[i];
    });
    g.restore();
    // what this is, on every frame
    const say = $('#rec').textContent;
    g.font = BODY(13.5 * k);
    const rw = g.measureText(say).width + 22 * k;
    const low = x + rw + pad * 2 > w;
    const [rx, ry] = low ? [pad, pad + 46 * k] : [w - pad - rw, pad];
    box(rx, ry, rw, 32 * k, 'rgba(11,11,12,.82)');
    text(say, rx + 11 * k, ry + 16.5 * k, '#fff', BODY(13.5 * k));
    if (fr.shot.tag) {
      g.font = HEAD(20 * k);
      const tw = g.measureText(fr.shot.tag).width + 22 * k;
      box(w - pad - tw, h - pad - 36 * k, tw, 36 * k, '#e4572e');
      text(fr.shot.tag, w - pad - tw / 2, h - pad - 17 * k, '#fff', HEAD(20 * k), 'center');
    }
    // the touch
    const b = now.querySelector('b');
    if (b && !bare) {
      g.font = HEAD(24 * k);
      const bw = Math.max(40 * k, g.measureText(b.textContent).width + 14 * k);
      const y = h - pad - 36 * k;
      const A = b.className === 'A';
      box(pad, y, bw, 36 * k, A ? v('--h') : '#f4efe6');
      text(b.textContent, pad + bw / 2, y + 19 * k, A ? v('--hi') : v('--vd'), HEAD(24 * k), 'center');
      g.shadowColor = 'rgba(0,0,0,.75)';
      g.shadowBlur = 8 * k;
      text(now.textContent.slice(b.textContent.length), pad + bw + 10 * k, y + 19 * k, '#fff', HEAD(28 * k));
      g.shadowBlur = 0;
    }
    // set speed
    if (live && live.fade > 0.02) {
      const S = live;
      const [a, c] = S.sec === null ? [S.name, 'No exact time in this file'] : [`${S.sec.toFixed(2)} s · ${Math.round(S.mph)} mph`, `${S.name}, hands to hitter · ${M.drawn ? 'your tempo' : M.rallies[ix].swap ? 'changed by you' : 'calculated'}`];
      g.font = HEAD(24 * k);
      const aw = g.measureText(a).width;
      g.font = BODY(13.5 * k, 500);
      const cw = Math.max(aw, g.measureText(c).width) + 28 * k;
      const at = beside(S, cw, 54 * k, low ? pad + 90 * k : 64 * k);
      g.globalAlpha = S.fade;
      box(at.x, at.y, cw, 54 * k, 'rgba(14,15,18,.88)', 8 * k);
      g.fillStyle = S.color;
      g.fillRect(at.x, at.y + 4 * k, 5 * k, 46 * k);
      text(a, at.x + 16 * k, at.y + 19 * k, '#fff', HEAD(24 * k));
      text(c, at.x + 16 * k, at.y + 40 * k, '#d8d3ca', BODY(13.5 * k, 500));
      g.globalAlpha = 1;
    }
    if (fr.stop) window.VB.ink.paint(g, fr.stop.note.src.marks, { x: 0, y: (h - h / squeeze()) / 2, w, h: h / squeeze() }, sheet());
  }
  async function makeFilm({ w, h, shots, on, view, bare, into = film }) {
    const list = frames(shots);
    const cv = view || document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const g = cv.getContext('2d', { alpha: false });
    const was = { t, shot, asp: cam.aspect, pos: cam.position.clone(), quat: cam.quaternion.clone(), up: cam.up.clone(), tags: opt.tags, FPSS };
    filming = { step: 0 };
    FPSS = 1 / 30;
    W = w;
    H = h;
    cam.aspect = w / h;
    opt.tags = false;
    pic.size(w, h, 0, 1);
    orbit.enabled = false;
    try {
      return await into({
        canvas: cv,
        list,
        on,
        draw: (fr) => {
          if (shot !== fr.shot.cam) shot = fr.shot.cam;
          held = fr.stop ? fr.stop.note : null;
          filming.step = fr.step;
          t = clamp(fr.t, T0(), T1());
          hud();
          draw(t);
          g.drawImage(canvas, 0, 0, w, h);
          dress(g, w, h, Math.min(w, h) / 720, fr, bare);
        },
      });
    } finally {
      filming = null;
      held = null;
      FPSS = was.FPSS;
      opt.tags = was.tags;
      orbit.enabled = true;
      cam.position.copy(was.pos);
      cam.quaternion.copy(was.quat);
      cam.up.copy(was.up);
      setShot(was.shot);
      size();
      seek(was.t);
    }
  }
  const view = () => (shape === 'tall' && shot === 'tv' ? 'end' : shot); // the court is long, so down the court fits a tall picture
  const plan = () => {
    const end = Math.min(T1(), D.dead + 2.2, window.APP.cut ? T0() + window.APP.cut : Infinity); // #cut=1 makes a one-second video, for tests
    const stops = $('#fink').checked ? D.notes.map((note) => ({ t: note.t, secs: window.VB.ink.HOLD, note })) : [];
    const shots = [{ from: T0(), to: end, rate: frate, cam: view(), stops }];
    const a = D.attacks[D.attacks.length - 1];
    if (a && $('#fslow').checked) shots.push({ from: Math.max(T0(), a.t - 0.9), to: Math.min(T1(), a.t + 0.75), rate: 0.25, cam: shot === 'hit' ? 'blk' : 'hit', tag: 'Replay' });
    return shots;
  };
  const about = async () => {
    const secs = frames(plan()).length / 30;
    $('#fslowl').hidden = !D.attacks.length;
    $('#finkl').hidden = !D.notes.length;
    const c = await pickCodec(...SIZES[shape]);
    $('#fgo').disabled = !c;
    $('#fnote').textContent = c
      ? `About ${Math.round(secs)} seconds, from the ${SHOTS[view()].name.toLowerCase()} camera${view() !== shot ? ', which fits a tall picture better' : ''}. It says on the video that it is a ${M.drawn ? (M.drawn.serves ? 'planned formation, not film' : 'play drawn up, not film') : 'reconstruction'}.${c.kind === 'avc' ? '' : ' This browser can only write a kind of MP4 that iPhones may not play. Chrome or Edge on a Mac or Windows computer writes the usual kind.'}`
      : 'This browser cannot save video. Open Side Out in Chrome or Edge and try again.';
  };
  const picks = (attr, set) =>
    F_.querySelectorAll(`[data-${attr}]`).forEach((b) => {
      b.onclick = () => {
        set(b.dataset[attr]);
        F_.querySelectorAll(`[data-${attr}]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
        about();
      };
    });
  picks('shape', (v) => (shape = v));
  picks('frate', (v) => (frate = +v));
  $('#fslow').onchange = $('#fink').onchange = about;
  const drop_ = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
    $('#fout').removeAttribute('src');
  };
  $('#ofilm').onclick = () => {
    play(false);
    ink.finish(true);
    if (moving) move(false);
    show(null);
    F_.querySelector(`[data-frate="${rate}"]`).click();
    pageOf('#fopts');
    F_.showModal();
  };
  let stop = false;
  $('#fstop').onclick = () => (stop = true);
  F_.querySelectorAll('[data-shut]').forEach((b) => (b.onclick = () => F_.close()));
  F_.oncancel = (e) => {
    if (!filming) return;
    e.preventDefault();
    stop = true;
  };
  F_.onclose = drop_;
  $('#fgo').onclick = async () => {
    stop = false;
    pageOf('#fbusy');
    const [w, h] = SIZES[shape];
    const bar_ = F_.querySelector('.bar i');
    const from = performance.now();
    try {
      const got = await makeFilm({
        w,
        h,
        shots: plan(),
        view: $('#fprev'),
        on: (k) => {
          bar_.style.width = k * 100 + '%';
          const left = ((performance.now() - from) / k) * (1 - k);
          $('#fpct').textContent = `${Math.round(k * 100)}%${performance.now() - from > 3000 && left > 1500 ? `, about ${left > 90000 ? Math.round(left / 60000) + ' min' : Math.ceil(left / 5000) * 5 + ' s'} left` : ''}`;
          return !stop;
        },
      });
      if (!got) return pageOf('#fopts');
      const R = M.rallies[ix];
      const name = M.drawn ? `${M.drawn.name} ${R.plan.title.toLowerCase()}.mp4`.replace(/[^\w .-]+/g, '') : `${nameOf('A')} ${nameOf('B')} set ${R.set} ${R.a}-${R.b}.mp4`.replace(/[^\w .-]+/g, '');
      drop_();
      url = URL.createObjectURL(got.blob);
      $('#fout').src = url;
      $('#fsave').href = url;
      $('#fsave').download = name;
      $('#fsize').textContent = `${(got.blob.size / 1e6).toFixed(1)} MB. Save it, then text it or post it like any other video.`;
      const file = new File([got.blob], name, { type: 'video/mp4' });
      $('#fshare').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      $('#fshare').onclick = () => navigator.share({ files: [file] }).catch(() => {});
      pageOf('#fdone');
      $('#fsave').focus();
    } catch (e) {
      pageOf('#fopts');
      $('#fnote').textContent = `The video could not be made: ${e.message}`;
    }
  };

  const photo = photoMode({
    $,
    gl: r.getContext(),
    pic,
    cam,
    canvas,
    out: (g, w, h, score) => {
      const k = Math.min(w, h) / 1080;
      if (score) dress(g, w, h, Math.min(w, h) / 900, { shot: {} }, true);
      else {
        const say = $('#rec').textContent;
        g.font = BODY(15 * k);
        const tw = g.measureText(say).width + 24 * k;
        g.fillStyle = 'rgba(11,11,12,.62)';
        g.beginPath();
        g.roundRect(w - tw - 18 * k, h - 50 * k, tw, 32 * k, 7 * k);
        g.fill();
        g.fillStyle = '#fff';
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(say, w - tw - 6 * k, h - 33 * k);
      }
    },
    // hold everything still at this moment, in a picture this big, until the function is done
    still: async (w, h, fn) => {
      const was = { asp: cam.aspect, W, H };
      filming = { step: 0 };
      cam.aspect = w / h;
      [W, H] = [w, h];
      try {
        pic.size(w, h, 1, 1);
        draw(t);
        const at = t;
        const self = shot !== 'free' && !held && place(cam, t).self;
        return await fn({
          hide: self ? self.body.headParts || [] : [],
          away: [trail, arc, ...blobs, ballBlob],
          pose: (k) => {
            const x = at + k / 640; // open for a 640th of a second
            D.actors.forEach((a) => a.show(x));
            setBallAt(x);
          },
        });
      } finally {
        filming = null;
        [W, H] = [was.W, was.H];
        cam.aspect = was.asp;
        cam.updateProjectionMatrix();
        size();
        draw(t);
      }
    },
    // what is sharp unless someone picks: whoever is playing the ball
    subject: () => {
      const e = [...D.ev].filter((x) => x.p).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
      return e && Math.abs(e.t - t) < 0.6 ? e.p.a.at(t, 'spine_03') : D.fl.at(t).clone();
    },
    people: () => D.actors.map((a) => ['head', 'spine_03', 'pelvis', 'calf_l', 'calf_r', 'hand_l', 'hand_r'].map((b) => a.at(t, b))),
    ball: () => D.fl.at(t),
    name: () => {
      const R = M.rallies[ix];
      return (M.drawn ? `${M.drawn.name} ${R.plan.title.toLowerCase()}` : `${nameOf('A')} ${nameOf('B')} set ${R.set} ${R.a}-${R.b}`).replace(/[^\w .-]+/g, '') + ` ${t.toFixed(1)}s.png`;
    },
    begin: () => {
      play(false);
      ink.finish(true);
      if (moving) move(false);
      show(null);
    },
  });

  const pct = (x) => ((x - T0()) / (T1() - T0())) * 100;
  const bar = $('#seek');
  bar.step = 0.01;
  const now = $('#now');
  let last = -2;
  const nameEv = (e, i) =>
    i === D.ev.length - 1 || (i === D.ev.length - 2 && D.end.by && e.i === M.rallies[ix].hits.indexOf(D.end.by))
      ? e.skill === 'A' && D.end.k === 'kill' && e.team === D.win
        ? M.drawn ? 'Swing' : 'Kill'
        : e.skill === 'S' && D.end.k === 'ace'
          ? M.drawn ? 'Serve, nobody close' : 'Ace'
          : KIND[e.skill]
      : KIND[e.skill];
  const marks = () => {
    const box = $('#marks');
    const w = box.parentElement.clientWidth || 600;
    let free = -99;
    const order = D.ev.map((e, i) => ({ e, i, x: (pct(e.t) / 100) * w })).filter((o) => o.x >= 0 && o.x <= w);
    const names = new Set();
    for (const pr of ['SA', 'EB', 'RDFO']) for (const o of order) if (pr.includes(o.e.skill) && !order.some((z) => names.has(z.i) && Math.abs(z.x - o.x) < 44)) names.add(o.i);
    void free;
    box.replaceChildren(
      ...order.map(({ e, i }) => {
        const n = nameEv(e, i);
        return el(
          'button',
          {
            type: 'button',
            class: e.team,
            'data-i': i,
            style: `left:${pct(e.t)}%`,
            title: `${tag(e.num)} ${nameOf(e.team)}: ${n}`,
            'aria-label': `${tag(e.num)} ${nameOf(e.team)}: ${n}`,
            onclick: () => {
              seek(e.t - 0.55);
              play(true);
            },
          },
          el('span', {}, names.has(i) ? n : '\u00a0'),
        );
      }),
      ...D.notes.map((n) =>
        el('button', {
          type: 'button',
          class: 'pin',
          style: `left:${pct(n.t)}%`,
          title: 'Your drawing',
          'aria-label': `Drawing at ${n.t.toFixed(1)} seconds`,
          onclick: () => {
            play(false);
            seek(n.t);
            show(n);
          },
        }),
      ),
    );
    bar.min = T0();
    bar.max = T1();
  };
  const play = (on) => {
    if (on) {
      ink.finish(true);
      if (moving) move(false);
      if (held) show(null);
    }
    if (on && D && t >= T1() - 0.02) t = T0();
    playing = on && !!D;
    $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    $('#play').classList.toggle('on', playing);
    dirty = true;
  };
  const seek = (x) => {
    if (ink.busy) ink.finish(true);
    if (held) show(null);
    t = clamp(x, T0(), T1());
    dirty = true;
    hud();
  };
  const hud = () => {
    bar.value = t;
    bar.style.setProperty('--p', pct(t) + '%');
    const clock = test || M.rallies[ix].swap ? t - T0() : t;
    $('#time').textContent = (clock < 0 ? '-' : '') + Math.abs(clock).toFixed(1) + 's';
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
        ? [el('b', { class: D.end.by.team }, tag(D.end.by.num)), D.end.t.replace(/ by \S+$/, '')]
        : e
          ? [el('b', { class: e.team }, tag(e.num)), nameEv(e, k)]
          : [el('b', { class: R.serve }, tag(D.ev[0].num)), 'Ready to serve']),
    );
    document.querySelectorAll('#marks button:not(.pin)').forEach((b) => b.classList.toggle('done', +b.dataset.i <= k));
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
  if (air) {
    $('#radiop').hidden = false;
    const pick = $('#oradio');
    let had = M.radio;
    pick.hidden = false;
    pick.value = had;
    pick.onchange = () => {
      const want = pick.value;
      pick.blur();
      if (want !== 'setup') had = want;
      else {
        pick.value = had;
        play(false);
        if (document.fullscreenElement) document.exitFullscreen(); // the names are asked for by the page around this one
      }
      parent.postMessage({ type: 'side-out-3d', do: 'radio', want }, '*');
    };
    addEventListener('message', (e) => {
      if (e.source !== window.parent || !e.data || e.data.type !== 'side-out-3d') return;
      if (e.data.say !== undefined) {
        $('#say').textContent = e.data.say;
        $('#say').hidden = !e.data.say;
      }
      if (e.data.radio) pick.value = had = e.data.radio;
    });
  }
  if (M.only) $('#oon').click();
  if (M.drawn && M.drawn.serves) $('#ospeed').click(); // there are no real sets here
  const go = async (d) => {
    const list = shown();
    const p = list.indexOf(ix);
    const n = p < 0 ? ix + d : d > 0 && M.eyes && p === list.length - 1 ? list[0] : list[p + d]; // a play keeps coming until they have seen enough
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
  if (M.drawn) {
    document.body.classList.add('drawn');
    $('#open').textContent = 'Each option';
    $('#list h2').textContent = 'Who gets the ball';
    $('#filmh').textContent = 'Save this play as a video';
    $('#filep').innerHTML = '<b>Drawn up by you:</b> the pass, the runs, the set times and where each swing goes.';
    // the parts about match files do not apply to a drawing
    for (const q of document.querySelectorAll('#about p')) if (/^(Worked out|Estimated|The officials)/.test(q.textContent)) q.hidden = true;
    for (const q of document.querySelectorAll('#about p')) if (/^Yours/.test(q.textContent)) q.innerHTML = '<b>Yours too:</b> any spot you set with Move players, and anything you draw. They are kept with the play.';
    $('#clockp').after(el('p', {}, el('b', {}, 'Worked out: '), 'how the ball flies on your set times, jump heights, footwork, and where everyone without a run goes.'));
    $('#clockp').innerHTML = '<b>Made up:</b> the serve, the other side and how they block and dig. They follow the ball and do not fall for fakes, so this shows what the play looks like, not whether it would work.';
    if (M.drawn.serves) {
      $('#open').textContent = 'Each serve';
      $('#list h2').textContent = 'Hardest first';
      $('#filmh').textContent = 'Save this serve as a video';
      $('#filep').innerHTML = '<b>From your film:</b> who served, where from, where the ball came down, and how long it took when the file has exact times. <b>Planned by you:</b> where your six stand and who passes.';
      $('#clockp').innerHTML = '<b>Made up:</b> everything after the serve. The passer closest to the ball takes it and every pass is a good one, so this shows how far they have to go, not how well they would pass. A ball more than 2.3 m from any passer drops.';
      for (const q of document.querySelectorAll('#about p')) if (/^(Yours too|Worked out)/.test(q.textContent)) q.innerHTML = /^Yours/.test(q.textContent) ? '<b>Not kept:</b> anything you move or draw in this view. Change the formation on the planner.' : '<b>Worked out:</b> how the ball flies, footwork, and serve times the file does not have.';
    }
  } else if (M.byHand)
    $('#filep').innerHTML = '<b>From your charting:</b> who touched the ball, what kind of touch it was, where on the court, and how good it was. The score and line-ups come from it too. A touch without a spot is put where that kind of ball is usually played, and a player nobody named wears a shirt without a number.';
  if (!M.drawn) $('#clockp').innerHTML = M.byHand
    ? '<b>Times:</b> a touch charted with the film stopped is good to a frame. One charted while the film ran is only as exact as the key press, so no set speed is shown for it.'
    : M.rallies.some((x) => x.hits.some((h) => h.exact))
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
          (!F.end || (F.end === 'only' && M.only.list.some((c) => c[0] === i)) || F.end === ends[i].k || F.end === 'won' + x.won || (F.end === 'long' && x.hits.length >= 10) || (F.end === 'mine' && (x.fix || x.ink)))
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
    ['mine', 'Moved or drawn on'],
    ['wonA', `Won by ${nameOf('A')}`],
    ['wonB', `Won by ${nameOf('B')}`],
  ]);
  {
    const s = $('#fnum');
    s.append(el('option', { value: '' }, 'Any player'));
    for (const tm of ['A', 'B']) {
      const ns = [...new Set(M.rallies.flatMap((x) => x.hits.filter((h) => h.team === tm).map((h) => h.num)))].filter((n) => tag(n) !== '?').sort((a, b) => a - b);
      s.append(el('optgroup', { label: nameOf(tm) }, ...ns.map((n) => el('option', { value: tm + n }, `${n}`))));
    }
    s.onchange = (e) => {
      F.num = e.target.value;
      rows();
      nav();
    };
  }
  const nav = () => {
    $('#oswap').hidden = !!(test || M.drawn || M.sync || V);
    $('#oswap').disabled = !M.rallies[ix].swap && !D.sets.length;
    const l = shown();
    const p = l.indexOf(ix);
    $('#prev').disabled = p < 0 ? ix <= 0 : p === 0;
    $('#next').disabled = p < 0 ? ix >= M.rallies.length - 1 : p === l.length - 1;
  };
  const rows = () => {
    if (test) return; // it has its own list
    const list = shown();
    const box = $('#rows');
    let set = 0;
    const kids = [];
    for (const i of list) {
      const x = M.rallies[i];
      if (x.set !== set && !M.drawn) {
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
          M.drawn ? null : el('span', { class: 'sc' }, `${x.a}–${x.b}`),
          el('span', { class: 'ds' }, el('i', { class: ends[i].by.team }), M.drawn ? x.plan.title : ends[i].t),
          el('span', { class: 'nt' }, M.drawn ? x.plan.say : x.hits.length === 1 ? '1 touch' : `${x.hits.length} touches`, x.fix || x.ink ? el('b', {}, x.fix && x.ink ? ' · moved, drawn' : x.fix ? ' · moved' : ' · drawn') : ''),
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
    if (M.sync) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('select')) return;
      if (e.target.closest?.('button') && 'Enter '.includes(e.key)) return;
      e.preventDefault();
      return void parent.postMessage({ type: 'side-out-3d', do: 'key', key: e.key, shift: e.shiftKey }, '*');
    }
    if ($('#about').open || $('#photo').open || F_.open || e.ctrlKey || e.metaKey || e.altKey || !D) return;
    const k = e.key;
    const cams = Object.keys(SHOTS).filter((k) => !SHOTS[k].hidden);
    if (ink.busy) {
      if (k === 'Escape') {
        e.preventDefault();
        ink.finish(false);
      }
      return;
    }
    if (e.target.closest?.('select')) return;
    if (k === 'Escape') {
      if (!$('#list').hidden) panel(false);
      else if (moving) move(false);
      else if (swap && swap.on) real();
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
    else if (k === 'd') sketch();
    else if (k === 'm') move(!moving);
    else if (k === 'c' && !$('#oswap').hidden) changeSet();
    else if (k === 'n') go(1);
    else if (k === 'p') go(-1);
  });
  if (M.sync) {
    document.body.classList.add('sync');
    document.body.classList.toggle('bare', !!M.bare);
    addEventListener('message', (e) => {
      if (!inside || e.source !== window.parent || !e.data || e.data.type !== 'side-out-3d') return;
      if (e.data.sync) follow = { ...e.data.sync };
      if (e.data.grab) grab(e.data.grab);
      if (e.data.took !== undefined && took) took(e.data.took);
    });
    opt.speed = true;
  }
  addEventListener('resize', () => D && marks());
  addEventListener('message', (e) => {
    if (inside && e.source === window.parent && e.data && e.data.type === 'side-out-3d' && e.data.go !== undefined) open(e.data.go, e.data.at).then(() => play(true));
  });

  // A game controller, read by the app around this page (js/pad.js) and passed on.
  let squeezed = null;
  function pad({ x, y, rx, ry, lt, rt, dt, hit }) {
    if (!D || $('#photo').open || ink.busy) return;
    const cams = Object.keys(SHOTS).filter((k) => !SHOTS[k].hidden);
    const swing = Math.abs(x) >= Math.abs(y) ? x : 0;
    if (swing) {
      play(false);
      seek(t + swing * Math.abs(swing) * 2.4 * dt);
    }
    if (rx || ry || (!swing && y)) {
      if (shot !== 'free') {
        toFree();
        setShot('free');
      }
      const off = cam.position.clone().sub(orbit.target);
      const s = new THREE.Spherical().setFromVector3(off);
      s.theta -= rx * 2.1 * dt;
      s.phi = clamp(s.phi + ry * 1.3 * dt, 0.12, orbit.maxPolarAngle);
      if (!swing) s.radius = clamp(s.radius * (1 + y * 1.4 * dt), orbit.minDistance, orbit.maxDistance);
      cam.position.copy(orbit.target).add(off.setFromSpherical(s));
      dirty = true;
    }
    if (lt || rt) {
      if (!squeezed) {
        squeezed = { rate, playing };
        play(true);
      }
      rate = lt >= rt ? Math.max(0.1, 1 - 0.9 * lt) : 1 + 2 * rt;
    } else if (squeezed) {
      rate = squeezed.rate;
      if (!squeezed.playing) play(false);
      squeezed = null;
    }
    for (const k of hit) {
      if (k === 'a' || k === 'x') play(!playing);
      if (k === 'lb') $('#prev').click();
      if (k === 'rb') $('#next').click();
      if (k === 'left' || k === 'right') {
        play(false);
        seek(t + (k === 'right' ? 1 : -1) / 30);
      }
      if (k === 'up' || k === 'down') {
        const i = cams.indexOf(shot);
        document.querySelector(`[data-cam="${cams[(i + (k === 'down' ? 1 : -1) + cams.length) % cams.length]}"]`).click();
      }
      if (k === 'b') {
        if ($('#about').open) $('#about').close();
        else if (!$('#list').hidden) panel(false);
        else if (moving) move(false);
        else $('#close').click();
      }
    }
  }
  addEventListener('message', (e) => {
    if (inside && e.source === window.parent && e.data && e.data.type === 'side-out-3d' && e.data.pad) pad(e.data.pad);
  });

  setShot(SHOTS[HASH.cam] ? HASH.cam : M.drawn && M.drawn.serves ? 'end' : 'tv');
  if (M.test) {
    test = makeDefend({
      M,
      scene,
      el,
      nameOf,
      post: (o) => inside && parent.postMessage({ type: 'side-out-3d', ...o }, '*'),
      // keep: the same swing with the defenders moved, so stay where we are looking
      reopen: async (i, keep) => {
        const back = keep ? (moving ? D.hitAt - 0.2 : t) : undefined;
        await open(i, undefined, back);
        if (!keep && !moving) move(true);
        else if (moving) seek(D.hitAt - 0.2);
      },
      playSwing: async (i) => {
        await open(i);
        play(true);
      },
    });
    document.body.classList.add('test');
    $('#stage').after(test.box);
    $('#omove').textContent = 'Move defenders';
    for (const id of ['#open', '#oink']) $(id).hidden = true;
    $('#prev').setAttribute('aria-label', 'Previous swing');
    $('#next').setAttribute('aria-label', 'Next swing');
    $('#testp').hidden = false;
    test.arcs.visible = false;
    if (opt.speed) $('#ospeed').click(); // one thing at a time
    setShot('end');
  }
  if (M.eyes) setShot('eye'); // from the floor, as the side defending it: starts with whoever is middle back
  await open(HASH.r !== undefined ? +HASH.r : test ? 0 : M.start || 0, HASH.r !== undefined ? undefined : M.at);
  if (V) {
    $('#viewp').hidden = false;
    V.t = clamp(rallyTime(D.ev, V.at), T0(), T1());
    seek(V.t);
  }
  if (test) move(true);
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
    cut: +HASH.cut || 0,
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
    get shown() {
      return onScreen;
    },
    get rallies() {
      return M.rallies;
    },
    info: () => ({ ...r.info.render, q, W, H }),
    cam,
    orbit,
    panel,
    opt,
    shot: (k) => (k ? setShot(k) : shot),
    get flight() {
      return flight;
    },
    move,
    changeSet,
    get swap() {
      return swap;
    },
    sketch,
    makeFilm,
    photo,
    people,
    sizes: SIZES,
    get t() {
      return t;
    },
    get held() {
      return held;
    },
    rate: (v) => {
      rate = v;
    },
  };
  let opening = false;
  /* For a highlight reel: one clip of a rally, frame by frame, to the page that writes the video. It asks for the next when it has room. */
  let took = null;
  async function grab(q) {
    follow = null;
    if (ix !== q.index) await open(q.index);
    const hit = D.ev.find((e) => e.i === q.hi) || D.ev[0];
    const [from, to] = [clamp(hit.t + q.from, T0(), T1()), clamp(hit.t + q.to, T0(), T1())];
    const send = async ({ canvas: cv, list, draw: paint }) => {
      for (let i = 0; i < list.length; i++) {
        paint(list[i]);
        const pic_ = await createImageBitmap(cv);
        const next = new Promise((ok) => (took = ok));
        parent.postMessage({ type: 'side-out-3d', do: 'frame', id: q.id, i, n: list.length, pic: pic_ }, '*', [pic_]);
        if ((await next) === false) return 0;
      }
      return list.length;
    };
    try {
      const n = await makeFilm({ w: q.w, h: q.h, shots: [{ from, to, rate: q.rate, cam: SHOTS[q.cam] ? q.cam : 'tv', stops: q.ink ? D.notes.filter((n) => n.t >= from && n.t < to).map((note) => ({ t: note.t, secs: q.ink, note })) : [] }], bare: true, into: send });
      parent.postMessage({ type: 'side-out-3d', do: 'grabbed', id: q.id, n }, '*');
    } catch (e) {
      parent.postMessage({ type: 'side-out-3d', do: 'grabbed', id: q.id, error: e.message }, '*');
    }
  }
  /*
   * Out of the film and into 3D. The app lays the paused picture over the scene, seen from the same spot; it fades, and
   * the camera lifts off and swings round to the other side of the ball.
   */
  let laid = '';
  const overlay = (a) => {
    if (!V || !inside) return;
    const on = Math.abs(t - V.t) < 0.03 && (shot === 'film' || (flight && shot === 'fly' && !flight.left));
    const h = Math.min(H, W / V.asp);
    const top = $('#stage').getBoundingClientRect();
    const o = { show: on ? a : 0, box: { x: top.left + (W - h * V.asp) / 2, y: top.top + (H - h) / 2, w: h * V.asp, h } };
    const key = JSON.stringify(o);
    if (key === laid) return;
    laid = key;
    parent.postMessage({ type: 'side-out-3d', do: 'film', ...o }, '*');
  };
  const slide = $('#oview input');
  slide.oninput = () => overlay(1 - slide.value / 100);
  function liftOff() {
    const from = SHOTS.film.f();
    const ball = inCourt(t);
    const hit = D.attacks.filter((a) => Math.abs(a.t - t) < 2.2).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    const eye = V3(ball.x, 1.35, ball.z);
    const round = (p) => ({ a: Math.atan2(p.x - eye.x, p.z - eye.z), r: Math.hypot(p.x - eye.x, p.z - eye.z), y: p.y });
    const a = round(from.p);
    // behind the block when someone is about to hit, else a third of the way round
    const b = hit ? round(V3(clamp(hit.c[0] - 4.5, -3, 3) * 0.6, 2.3, -5.2 * (hit.team === 'A' ? 1 : -1))) : { a: a.a + 1.2, r: 6.5, y: 2.6 };
    let turn = ((b.a - a.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    if (Math.abs(turn) < 0.5 && !hit) turn = 1.2;
    const quick = matchMedia('(prefers-reduced-motion: reduce)').matches;
    flight = { t0: performance.now(), wait: 350, fade: 1100, long: quick ? 0 : 2900, from, a, b, turn, eye, at: from, left: false };
    setShot('fly');
    slide.value = 100;
    overlay(1);
  }
  const flyOn = () => {
    const f = flight;
    if (V) $('#oview').hidden = shot !== 'film' || Math.abs(t - V.t) >= 0.03;
    if (!f) return void (V && overlay(shot === 'film' ? 1 - slide.value / 100 : 0));
    if (shot !== 'fly') return void (flight = null); // another camera, or a hand on the picture
    dirty = true;
    const ms = performance.now() - f.t0;
    if (ms < f.wait + f.fade) return overlay(1 - smooth((ms - f.wait) / f.fade));
    if (!f.left) {
      f.left = true;
      overlay(0);
    }
    const u = f.long ? clamp((ms - f.wait - f.fade) / f.long) : 1;
    const k = u * u * u * (u * (u * 6 - 15) + 10);
    const ang = f.a.a + f.turn * k;
    const far = mix(f.a.r, f.b.r, k);
    f.at = {
      p: V3(f.eye.x + Math.sin(ang) * far, mix(f.a.y, f.b.y, k) + Math.sin(Math.PI * k) * 0.8, f.eye.z + Math.cos(ang) * far),
      at: f.from.at.clone().lerp(f.eye, smooth(k * 1.6)),
      up: f.from.up.clone().lerp(UP, k).normalize(),
      fov: mix(f.from.fov, 45, k),
      as: true,
    };
    if (u >= 1) {
      orbit.target.copy(f.eye);
      cam.position.copy(f.at.p); // a slow computer may not have drawn the last bit of the way
      flight = null;
      setShot('free');
    }
  };
  const wall = () => performance.timeOrigin + performance.now();
  let onScreen = null; // which film time is on screen, and since when
  const keepUp = () => {
    if (!follow) return;
    if (follow.index !== ix) {
      if (opening) return;
      opening = true;
      canvas.style.opacity = 0.25; // still the last rally, so do not pass it off as this one
      open(follow.index).finally(() => {
        opening = false;
        canvas.style.opacity = '';
      });
      return;
    }
    if (opening) return;
    // The message is a frame old or more by now. If the film stalls, do not run off without it.
    const since = follow.playing ? clamp((wall() - follow.wall) / 1000, 0, 0.6) * follow.rate : 0;
    // A reel says where it is from one touch; the film view, in the file's own seconds.
    const hit = follow.hi === undefined ? null : D.ev.find((e) => e.i === follow.hi) || D.ev[0];
    const to = clamp(hit ? hit.t + follow.at + since : rallyTime(D.ev, follow.at + since), T0(), T1());
    if (follow.cam && follow.cam !== shot && SHOTS[follow.cam]) setShot(follow.cam);
    const note = (follow.note && D.notes.find((n) => n.src.id === follow.note)) || null;
    if (note !== held) show(note);
    playing = follow.playing && to < T1();
    rate = follow.rate;
    const off = to - t;
    if (Math.abs(off) < 0.0005) return;
    t = !follow.playing || Math.abs(off) > 0.12 ? to : t + off * 0.6;
    hud();
    dirty = true;
  };
  let aired = false;
  const onAir = (now) => {
    if (air && (now || aired)) parent.postMessage({ type: 'side-out-3d', do: 'clock', index: ix, t, playing: now, rate }, '*');
    aired = now;
  };
  const loop = (ms) => {
    requestAnimationFrame(loop);
    const real = (ms - prev) / 1000;
    const dt = Math.min(0.1, real);
    prev = ms;
    // With no room for a picture, drawing one piles up work that never ends.
    if (document.hidden || !D || filming || W < 16 || H < 16) return onAir(false);
    flyOn();
    if (M.sync) {
      keepUp();
      if (dirty) {
        dirty = false;
        const at = wall();
        draw(t);
        onScreen = { t, wall: at };
      }
      return;
    }
    if (playing && held) {
      stay -= dt;
      if (stay <= 0) show(null);
      n = sum = 0;
    } else if (playing) {
      const t1 = t + dt * rate;
      const note = D.notes.find((x) => x.t > t && x.t <= t1);
      t = note ? note.t : t1;
      if (note) show(note, window.VB.ink.HOLD);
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
    onAir(playing && !held && !(swap && swap.on));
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
    if (HASH.t === undefined && !test && !M.sync && !V) play(true);
    if (V) liftOff();
    if (M.sync) parent.postMessage({ type: 'side-out-3d', do: 'synced' }, '*');
  }
  window.READY = 1;
}
main().catch((e) => {
  console.error(e);
  const l = $('#load');
  if (l) l.innerHTML = `<b>Something went wrong while building the scene.</b><span></span>`;
  if (l) l.lastChild.textContent = e.message;
});
