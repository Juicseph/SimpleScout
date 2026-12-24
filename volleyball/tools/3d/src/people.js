/*
 * Everyone round the court who is not playing: two referees, two line judges, the scorers' table, and both benches.
 * Generic people, the same body as the players with far fewer corners. Each one is worked out in three poses at the start,
 * and the graphics card blends between them, so a full bench costs one draw.
 */
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const X = V(1, 0, 0);
const Y = V(0, 1, 0);
const SKIN = ['#e2b594', '#cb9471', '#96633f', '#dcab8b', '#7d4f35', '#c58d68', '#b67a56', '#6f4630'];
const HAIR = ['#3a2417', '#17110d', '#8b6238', '#241812', '#6c4526', '#0f0c0a', '#a47a48', '#2c1c13'];
const PARTS = ['skin', 'jersey', 'shorts', 'pads', 'socks', 'shoes', 'hair'];
const BUN = PARTS.length;

/* ---- fewer corners: everything in the same small box becomes one point ---- */
function lighten({ meta, geos, bone }, b, rough) {
  const J = meta.joints[b];
  const hands = new Set(meta.bones.map((n, i) => (/^(hand|index|middle|ring|pinky|thumb)/.test(n) ? i : -1)));
  const neck = J[bone.neck_01][1] - 0.02;
  const out = { pos: [], nor: [], si: [], sw: [], part: [], idx: [] };
  PARTS.forEach((name, part) => {
    const g = geos[name][b];
    const [p, n, si, sw] = ['position', 'normal', 'skinIndex', 'skinWeight'].map((k) => g.attributes[k]);
    const at = new Map();
    const to = new Uint32Array(p.count);
    const cells = [];
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const hand = part === 0 && hands.has(si.getX(i));
      const c = rough * (hand ? 0.02 : y > neck ? (part === 0 && z > 0.06 ? 0.014 : 0.022) : part === 5 ? 0.035 : 0.046);
      const facing = n.getZ(i) > 0 ? 1 : 0; // keeps the front and back of thin parts apart
      const k = `${c},${Math.round(x / c)},${Math.round(y / c)},${Math.round(z / c)},${hand ? 0 : facing}`;
      let o = at.get(k);
      if (o === undefined) {
        o = cells.length;
        at.set(k, o);
        cells.push({ s: [0, 0, 0, 0, 0, 0], k: 0, i });
      }
      const e = cells[o];
      [x, y, z, n.getX(i), n.getY(i), n.getZ(i)].forEach((v, j) => (e.s[j] += v));
      e.k++;
      to[i] = o;
    }
    const base = out.pos.length / 3;
    for (const { s, k, i } of cells) {
      const l = Math.hypot(s[3], s[4], s[5]) || 1;
      out.pos.push(s[0] / k, s[1] / k, s[2] / k);
      out.nor.push(s[3] / l, s[4] / l, s[5] / l);
      out.si.push(si.getX(i), si.getY(i), si.getZ(i), si.getW(i));
      out.sw.push(sw.getX(i), sw.getY(i), sw.getZ(i), sw.getW(i));
      out.part.push(part);
    }
    const ix = g.index;
    for (let i = 0; i < ix.count; i += 3) {
      const [a, c, d] = [to[ix.getX(i)], to[ix.getX(i + 1)], to[ix.getX(i + 2)]];
      if (a !== c && c !== d && a !== d) out.idx.push(base + a, base + c, base + d);
    }
  });
  // hair tied up at the back
  const bun = new THREE.SphereGeometry(0.042, 7, 5);
  const tie = meta.tie[b];
  const base = out.pos.length / 3;
  for (let i = 0; i < bun.attributes.position.count; i++) {
    const [x, y, z] = [0, 1, 2].map((k) => bun.attributes.position.array[i * 3 + k]);
    out.pos.push(tie[0] + x, tie[1] + y * 1.1, tie[2] - 0.012 + z);
    out.nor.push(x / 0.042, y / 0.042, z / 0.042);
    out.si.push(bone.head, 0, 0, 0);
    out.sw.push(1, 0, 0, 0);
    out.part.push(BUN);
  }
  for (const i of bun.index.array) out.idx.push(base + i);
  // twist helpers sit on the bone they follow
  return { ...out, J: J.map((j, i) => V(...(FOLLOW[meta.bones[i]] ? J[bone[FOLLOW[meta.bones[i]]]] : j))), b };
}

/* ---- poses: which way each limb points, in the person's own frame (x is their left, z is ahead) ---- */
const arms = (u, l) => ({ ul: u, ll: l, ur: [-u[0], u[1], u[2]], lr: [-l[0], l[1], l[2]] });
const STAND = { y: 0, lean: 0.03, tl: [0.1, -1, 0.02], cl: [0.05, -1, -0.03], tr: [-0.1, -1, 0.02], cr: [-0.05, -1, -0.03] };
const SIT = { y: -0.44, z: 0, lean: 0.12, tl: [0.2, -0.05, 1], cl: [0.05, -1, 0.12], tr: [-0.2, -0.05, 1], cr: [-0.05, -1, 0.12] };
const POSES = {
  // on a chair
  knees: { ...SIT, lean: 0.2, ...arms([0.16, -0.86, 0.48], [0.02, -0.55, 0.83]) },
  elbows: { ...SIT, lean: 0.62, head: -0.35, ...arms([0.1, -0.78, 0.62], [-0.32, 0.12, 0.94]) },
  folded: { ...SIT, lean: -0.02, ...arms([0.22, -0.92, 0.3], [-0.86, 0.1, 0.5]) },
  lap: { ...SIT, lean: 0.1, head: 0.12, ...arms([0.14, -0.95, 0.27], [-0.28, -0.35, 0.89]) },
  clap: { ...SIT, lean: 0.12, ...arms([0.2, -0.75, 0.62], [-0.42, 0.5, 0.75]) },
  write: { ...SIT, lean: 0.34, head: 0.25, ...arms([0.2, -0.7, 0.68], [-0.25, 0.02, 0.97]) },
  board: { ...SIT, lean: 0.24, head: 0.3, ul: [0.18, -0.85, 0.5], ll: [-0.35, 0.25, 0.9], ur: [-0.22, -0.8, 0.55], lr: [0.2, 0.1, 0.97] },
  // on their feet
  sides: { ...STAND, ...arms([0.16, -0.98, 0.02], [0.05, -0.98, 0.18]) },
  back: { ...STAND, ...arms([0.3, -0.9, -0.3], [-0.55, -0.72, -0.42]) },
  cross: { ...STAND, lean: 0.02, ...arms([0.2, -0.93, 0.32], [-0.88, 0.18, 0.44]) },
  hips: { ...STAND, ...arms([0.62, -0.76, -0.2], [-0.62, -0.62, 0.48]) },
  ready: { ...STAND, y: -0.1, lean: 0.42, tl: [0.2, -0.9, 0.4], cl: [0.05, -0.93, -0.36], tr: [-0.2, -0.9, 0.4], cr: [-0.05, -0.93, -0.36], ...arms([0.16, -0.9, 0.42], [-0.02, -0.72, 0.7]) },
  shout: { ...STAND, lean: 0.14, ...arms([0.34, -0.72, 0.6], [-0.42, 0.66, 0.62]) },
  yes: { ...STAND, y: 0.05, lean: -0.06, head: -0.14, ...arms([0.36, 0.88, 0.32], [0.12, 0.98, 0.16]) },
  fist: { ...STAND, lean: 0.06, ul: [0.42, 0.3, 0.86], ll: [0.1, 0.96, 0.25], ur: [-0.24, -0.84, 0.48], lr: [0.12, 0.5, 0.86] },
  jump: { ...STAND, y: 0.1, lean: -0.05, head: -0.1, ul: [0.32, 0.92, 0.22], ll: [0.08, 0.99, 0.1], ur: [-0.5, 0.6, 0.6], lr: [0.1, 0.97, 0.2] },
  // officials
  pointL: { ...STAND, ul: [1, 0.02, 0.1], ll: [1, 0.04, 0.12], ur: [-0.16, -0.98, 0.05], lr: [-0.02, -0.97, 0.2] },
  pointR: { ...STAND, ul: [0.16, -0.98, 0.05], ll: [0.02, -0.97, 0.2], ur: [-1, 0.02, 0.1], lr: [-1, 0.04, 0.12] },
  in: { ...STAND, lean: 0.12, ...arms([0.1, -0.78, 0.62], [-0.02, -0.74, 0.67]) },
  out: { ...STAND, ...arms([0.24, -0.45, 0.86], [0.05, 0.99, 0.05]) },
  touch: { ...STAND, ul: [0.2, -0.35, 0.92], ll: [-0.1, 0.99, 0.1], ur: [-0.35, 0.05, 0.94], lr: [0.62, 0.62, 0.48] },
};
const LIMB = { thigh_l: ['calf_l', 'tl'], calf_l: ['foot_l', 'cl'], thigh_r: ['calf_r', 'tr'], calf_r: ['foot_r', 'cr'], upperarm_l: ['lowerarm_l', 'ul'], lowerarm_l: ['hand_l', 'll'], upperarm_r: ['lowerarm_r', 'ur'], lowerarm_r: ['hand_r', 'lr'] };
const FOLLOW = { uparm_tw_l: 'upperarm_l', uparm_tw_r: 'upperarm_r', loarm_tw_l: 'lowerarm_l', loarm_tw_r: 'lowerarm_r', thigh_tw_l: 'thigh_l', thigh_tw_r: 'thigh_r' };

function bend(meta, bone, J, P) {
  const R = [];
  const T = [];
  const turn = (ax, a) => new THREE.Quaternion().setFromAxisAngle(ax, a);
  meta.bones.forEach((name, i) => {
    if (FOLLOW[name]) {
      const k = bone[FOLLOW[name]];
      R[i] = R[k];
      T[i] = T[k];
      return;
    }
    const up = bone[meta.parents[name]];
    if (up === undefined) {
      R[i] = turn(X, P.lean * 0.35);
      T[i] = J[i].clone().add(V(0, P.y, P.z || 0));
      return;
    }
    T[i] = J[i].clone().sub(J[up]).applyQuaternion(R[up]).add(T[up]);
    if (LIMB[name]) {
      const [kid, key] = LIMB[name];
      const now = J[bone[kid]].clone().sub(J[i]).normalize().applyQuaternion(R[up]);
      const want = V(...P[key]).normalize();
      if (key[0] === 'u' || key[0] === 'l') want.applyQuaternion(turn(X, P.lean * 0.4));
      R[i] = new THREE.Quaternion().setFromUnitVectors(now, want).multiply(R[up]);
    } else if (/^foot/.test(name)) R[i] = new THREE.Quaternion();
    else if (/^spine/.test(name)) R[i] = turn(X, P.lean * 0.3).multiply(R[up]);
    else if (name === 'neck_01') R[i] = turn(X, (P.head || 0) * 0.5 - P.lean * 0.4).multiply(R[up]);
    else if (name === 'head') R[i] = turn(X, (P.head || 0) * 0.5 - P.lean * 0.35).multiply(R[up]);
    else R[i] = R[up];
  });
  return { R, T };
}

const FIT = {
  /* what covers what: [shirt, sleeves to the wrist?, legs, long legs?, shoes] */
  player: (k) => ({ top: k.shirt, long: false, legs: k.shorts, pants: false, shoe: k.shoe }),
  warm: (k) => ({ top: k.shorts, long: true, legs: k.shorts, pants: false, shoe: k.shoe }),
  coach: (k) => ({ top: k.polo, long: false, legs: '#23252b', pants: true, shoe: '#e9e9e6' }),
  ref: () => ({ top: '#eef0f2', long: false, legs: '#161a26', pants: true, shoe: '#f2f2f0' }),
  table: () => ({ top: '#30343d', long: true, legs: '#1d1f26', pants: true, shoe: '#22242a' }),
};

/* list: [{ x, y, z, ry, poses: [a, b, c], fit, kit, side, n }] into one mesh */
function crowdOf(list, lib, uniforms) {
  const form = (p) => (p.near ? lib.fine : lib.light)[p.b];
  const N = list.reduce((a, p) => a + form(p).part.length, 0);
  const I = list.reduce((a, p) => a + form(p).idx.length, 0);
  const A = { position: 3, normal: 3, pB: 3, pC: 3, nC: 3, color: 3, who: 3 };
  for (const k in A) A[k] = [new Float32Array(N * A[k]), A[k]];
  const idx = new Uint32Array(I);
  let [o, w] = [0, 0];
  const c = new THREE.Color();
  const v = V();
  const n = V();
  const s = V();
  const { bone, meta } = lib;
  for (const p of list) {
    const L = form(p);
    const f = FIT[p.fit](p.kit || {});
    const col = {};
    const kin = SKIN[(p.n * 5 + 2) % SKIN.length];
    for (const [k, h] of Object.entries({ skin: kin, hair: p.grey ? '#8d8b88' : HAIR[(p.n * 3 + 1) % HAIR.length], top: f.top, legs: f.legs, shoe: f.shoe, pad: '#17181b', sock: '#efefec', dark: '#101114' })) col[k] = new THREE.Color(h);
    const size = p.size || 1;
    const wide = p.wide || 1;
    const hip = L.J[bone.thigh_l].y;
    const face = new THREE.Quaternion().setFromAxisAngle(Y, p.ry);
    const three = p.poses.map((k, q) => bend(meta, bone, L.J, { ...POSES[k], ...(q === 2 && p.up ? { z: 0.5 } : {}) }));
    const knot = V(...meta.tie[p.b]);
    const arm = new Set(['lowerarm_l', 'lowerarm_r', 'loarm_tw_l', 'loarm_tw_r', 'upperarm_l', 'upperarm_r', 'uparm_tw_l', 'uparm_tw_r'].map((k) => bone[k]));
    for (let i = 0; i < L.part.length; i++) {
      const part = L.part[i];
      const b0 = L.si[i * 4];
      const y0 = L.pos[i * 3 + 1];
      const leg = y0 < hip + 0.02 && !arm.has(b0) && part === 0;
      const sleeve = f.long && part === 0 && arm.has(b0);
      const fat = (leg && f.pants ? 0.02 : 0) + (sleeve ? 0.008 : 0) + (part === 1 ? 0.004 : 0) + (f.pants && (part === 3 || part === 4) ? 0.012 : 0);
      three.forEach(({ R, T }, q) => {
        v.set(0, 0, 0);
        n.set(0, 0, 0);
        for (let j = 0; j < 4; j++) {
          const k = L.sw[i * 4 + j];
          if (!k) continue;
          const b = L.si[i * 4 + j];
          s.set(L.pos[i * 3] + L.nor[i * 3] * fat, y0 + L.nor[i * 3 + 1] * fat, L.pos[i * 3 + 2] + L.nor[i * 3 + 2] * fat);
          if (part === BUN && p.short) s.lerp(knot, 0.9).setZ(s.z + 0.03); // short hair: tuck it inside the head
          v.addScaledVector(s.sub(L.J[b]).applyQuaternion(R[b]).add(T[b]), k);
          n.addScaledVector(s.set(L.nor[i * 3], L.nor[i * 3 + 1], L.nor[i * 3 + 2]).applyQuaternion(R[b]), k);
        }
        v.set(v.x * wide * size, v.y * size, v.z * wide * size).applyQuaternion(face);
        A[['position', 'pB', 'pC'][q]][0].set([v.x + p.x, v.y + p.y, v.z + p.z], (o + i) * 3);
        if (q === 1) return;
        n.normalize().applyQuaternion(face);
        A[q ? 'nC' : 'normal'][0].set([n.x, n.y, n.z], (o + i) * 3);
      });
      c.copy(part === 0 ? (leg && f.pants ? col.legs : sleeve ? col.top : col.skin) : part === 1 ? col.top : part === 2 ? col.legs : part === 3 ? (f.pants ? col.legs : col.pad) : part === 4 ? (f.pants ? col.legs : col.sock) : part === 5 ? col.shoe : col.hair);
      if (part === 0 && y0 > L.J[bone.head].y && L.pos[i * 3 + 2] > 0.085) c.lerp(col.dark, 0.12); // a hint of a face
      A.color[0].set([c.r, c.g, c.b], (o + i) * 3);
      A.who[0].set([p.n * 2.399, p.side === undefined ? 2 : p.side, p.late || 0], (o + i) * 3);
    }
    for (let i = 0; i < L.idx.length; i++) idx[w + i] = o + L.idx[i];
    w += L.idx.length;
    o += L.part.length;
  }
  const g = new THREE.BufferGeometry();
  for (const k in A) g.setAttribute(k, new THREE.BufferAttribute(...A[k]));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const move = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec3 pB, pC, nC, who; uniform vec4 uGo; float gK, gC;
void sway(){ float s = sin(uGo.x * (0.35 + 0.2 * fract(who.x)) + who.x * 3.0); gK = smoothstep(-0.35, 0.35, s); float a = uGo.y - 0.12 - 0.5 * fract(who.x * 1.7) * step(who.y, 1.5) - who.z; float on = who.y > 1.5 ? 1.0 : who.y > 0.5 ? uGo.w : uGo.z; gC = on * smoothstep(0.0, 0.34, a) * (1.0 - smoothstep(3.4, 4.2, a)); }`,
      )
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nsway(); objectNormal = normalize(mix(objectNormal, nC, gC));')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${sh.isDepth ? 'sway();' : ''} transformed = mix(mix(position, pB, gK), pC, gC); transformed.y += gC * step(who.y, 1.5) * 0.07 * abs(sin(uGo.x * 7.0 + who.x * 2.0));`);
  };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide });
  mat.onBeforeCompile = move;
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => move(Object.assign(sh, { isDepth: true }));
  const m = new THREE.Mesh(g, mat);
  m.customDepthMaterial = depth;
  m.castShadow = m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

/* boxes and tubes as one mesh, coloured by corner */
function kitOf(items) {
  const P = [];
  const No = [];
  const C = [];
  const c = new THREE.Color();
  for (const [g0, hex, x, y, z, ry = 0] of items) {
    const g = g0.toNonIndexed().rotateY(ry).translate(x, y, z);
    P.push(...g.attributes.position.array);
    No.push(...g.attributes.normal.array);
    c.set(hex);
    for (let i = 0; i < g.attributes.position.count; i++) C.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  [['position', P], ['normal', No], ['color', C]].forEach(([k, a]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

export const BENCH = 9.25; // metres from the middle of the court to the chairs
export function makePeople(scene, body, { kits, colors, home, font }) {
  const lib = { fine: [0, 1, 2].map((b) => lighten(body, b, 1)), light: [0, 1, 2].map((b) => lighten(body, b, 1.4)), bone: body.bone, meta: body.meta };
  const uniforms = { uGo: { value: new THREE.Vector4() } }; // time, seconds since the whistle, does A cheer, does B
  const out = { uniforms };
  const kit = (t) => ({ ...kits[t], polo: t === 'A' ? colors.A.second : '#f0efeb' });
  const list = [];
  const things = [];
  const chair = (x, z, c) => {
    things.push([new THREE.BoxGeometry(0.46, 0.05, 0.46), c, x, 0.45, z], [new THREE.BoxGeometry(0.05, 0.36, 0.44), c, x + 0.24, 0.76, z]);
    for (const s of [-0.2, 0.2]) things.push([new THREE.BoxGeometry(0.42, 0.025, 0.025), '#8b9098', x, 0.02, z + s], [new THREE.BoxGeometry(0.025, 0.44, 0.025), '#8b9098', x - 0.18, 0.23, z + s], [new THREE.BoxGeometry(0.025, 0.92, 0.025), '#8b9098', x + 0.22, 0.46, z + s]);
  };
  const quiet = ['knees', 'elbows', 'folded', 'lap', 'knees', 'elbows'];
  ['A', 'B'].forEach((t, side) => {
    const s = side ? -1 : 1;
    const at = (i) => s * (2.75 + i * 0.62);
    for (let i = 0; i < 11; i++) {
      const n = i * 7 + side * 5 + 3;
      const staff = i < 2;
      chair(BENCH, at(i), t === 'A' ? colors.A.second : '#3b3f47');
      if (i === 10) continue; // one seat stays free
      list.push({
        b: n % 3, x: BENCH + 0.02, y: 0.0, z: at(i), ry: -Math.PI / 2 + ((n % 5) - 2) * 0.09, side, n,
        size: staff ? 0.93 : 0.95 + (n % 4) * 0.02, wide: staff ? 1.1 : 1,
        up: !staff, short: staff && n % 2 === 0,
        fit: staff ? 'coach' : (n >> 1) % 3 ? 'player' : 'warm', kit: kit(t),
        poses: staff ? [i ? 'board' : 'folded', i ? 'write' : 'elbows', 'clap'] : [quiet[n % 6], quiet[(n + 2 + (n % 3)) % 6], ['yes', 'jump', 'fist', 'yes'][n % 4]],
      });
    }
    // the head coach, on their feet in front of the bench
    list.push({ b: side ? 0 : 1, x: 8.1, y: 0, z: s * 5.1, ry: -Math.PI / 2 + s * 0.35, side, n: 11 + side * 6, size: side ? 0.94 : 0.9, wide: 1.1, near: true, short: !side, fit: 'coach', kit: kit(t), poses: [side ? 'hips' : 'cross', side ? 'cross' : 'shout', 'fist'] });
  });
  // scorers' table
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = colors.A.second;
  g.fillRect(0, 0, 1024, 192);
  g.fillStyle = colors.A.main;
  g.fillRect(0, 164, 1024, 28);
  let px = 120;
  g.font = `800 ${px}px ${font}`;
  px = Math.min(px, (px * 900) / g.measureText(home).width);
  g.font = `800 ${px}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(home, 512, 88);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.7), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
  front.rotation.y = -Math.PI / 2;
  front.position.set(8.89, 0.37, 0);
  front.receiveShadow = true;
  scene.add(front);
  things.push([new THREE.BoxGeometry(0.62, 0.03, 3.64), '#23262d', 9.2, 0.745, 0], [new THREE.BoxGeometry(0.03, 0.7, 3.6), '#1a1c22', 8.91, 0.37, 0]);
  for (const s of [-1, 1]) things.push([new THREE.BoxGeometry(0.55, 0.7, 0.03), '#1a1c22', 9.2, 0.37, s * 1.8]);
  [-1.2, -0.4, 0.4, 1.2].forEach((z, i) => {
    things.push([new THREE.BoxGeometry(0.015, 0.2, 0.32), '#2d3138', 9.12, 0.86, z], [new THREE.BoxGeometry(0.22, 0.015, 0.32), '#3a3f48', 9.24, 0.768, z]);
    chair(9.72, z, '#3b3f47');
    list.push({ b: i % 3, x: 9.7, y: 0, z, ry: -Math.PI / 2, n: 4 + i * 3, size: 0.93, wide: 1.06, short: i % 2 === 0, fit: 'table', late: 99, poses: ['write', i % 2 ? 'folded' : 'write', 'write'] });
  });
  // water bottles by the benches
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) things.push([new THREE.CylinderGeometry(0.035, 0.035, 0.2, 8), ['#d9dde2', '#b9c6d2', '#e3e0da'][i % 3], 8.92 + (i % 2) * 0.06, 0.1, s * (3.1 + i * 1.27)]);
  out.bench = crowdOf(list, lib, uniforms);
  out.things = kitOf(things);
  scene.add(out.bench, out.things);

  /* the four officials stand differently every rally: who receives, who won, where the ball came down */
  out.officials = (D) => {
    if (out.refs) {
      scene.remove(out.refs);
      out.refs.geometry.dispose();
    }
    const won = D.win === 'A'; // A plays on the +z side
    const last = D.ev[D.ev.length - 1];
    const b = D.fl.at(D.dead);
    const inside = Math.abs(b.x) < 4.55 && Math.abs(b.z) < 9.05;
    const receives = D.rally.serve === 'A' ? -1 : 1;
    const flag = inside ? 'in' : ['A', 'S'].includes(last.skill) ? 'out' : 'touch';
    const low = b.y < 0.6;
    const judge = (x, z, n) => {
      const near = low && Math.hypot(b.x - x, b.z - z) < 11.5;
      return { b: n % 3, x, y: 0, z, ry: Math.atan2(-x * 0.55, -z), n, near: true, size: 0.94, wide: 1.04, fit: 'ref', late: near ? 0 : 99, poses: ['ready', 'ready', flag] };
    };
    out.refs = crowdOf(
      [
        { b: 2, x: -6.32, y: 1.145, z: 0, ry: Math.PI / 2, n: 21, near: true, short: true, size: 0.96, wide: 1.05, fit: 'ref', late: 0.25, poses: ['sides', 'back', won ? 'pointR' : 'pointL'] },
        { b: 0, x: 6.5, y: 0, z: receives * 1.15, ry: -Math.PI / 2, n: 34, near: true, size: 0.92, wide: 1.06, fit: 'ref', late: 0.45, poses: ['back', 'hips', won ? 'pointL' : 'pointR'] },
        judge(-5.75, 10.25, 27),
        judge(5.75, -10.25, 41),
      ],
      lib,
      uniforms,
    );
    out.downRef = V(6.5, 1, receives * 1.15);
    scene.add(out.refs);
  };
  out.size = () => [out.bench, out.refs].map((m) => [m.geometry.attributes.position.count, m.geometry.index.count / 3]);
  out.at = (t, since, win) => uniforms.uGo.value.set(t + 20, since, win === 'A' ? 1 : 0, win === 'B' ? 1 : 0);
  return out;
}
