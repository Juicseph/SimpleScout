/* One player: a skinned body in a kit. Bones are a flat list; the animation writes world transforms straight into them. */
import * as THREE from 'three';

let BODY = null;
export function loadBody(json) {
  const bin = Uint8Array.from(atob(json.data), (c) => c.charCodeAt(0)).buffer;
  const { meta } = json;
  const geos = {};
  const faces = {};
  for (const [name, m] of Object.entries(meta.parts)) {
    geos[name] = m.pos.map((off) => {
      const g = new THREE.BufferGeometry();
      const q = new Int16Array(bin, off, m.nv * 3);
      const p = new Float32Array(m.nv * 3);
      for (let i = 0; i < p.length; i++) p[i] = q[i] / 16000;
      const uq = new Uint16Array(bin, m.uv, m.nv * 2);
      const uv = new Float32Array(m.nv * 2);
      for (let i = 0; i < uv.length; i++) uv[i] = m.uv0[i % 2] + (uq[i] / 65535) * m.uv1[i % 2];
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(bin, m.si, m.nv * 4), 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(bin, m.sw, m.nv * 4), 4, true));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, m.idx, m.ni), 1));
      if (m.line !== undefined) {
        const l = new Int16Array(bin, m.line, m.nv);
        g.setAttribute(
          'hairline',
          new THREE.BufferAttribute(
            Float32Array.from(l, (v) => v / 20000),
            1,
          ),
        );
      }
      if (m.tint !== undefined) g.userData.tint = new Uint8Array(bin, m.tint, m.nv * 4);
      weldNormals(g);
      return g;
    });
    if (m.face)
      faces[name] = {
        idx: new Uint16Array(bin, m.face.idx, m.face.n),
        bend: (m.face.bend || []).map(([, s, off]) => ({ s, d: new Int8Array(bin, off, m.face.n * 3) })),
        shape: Object.fromEntries(m.face.shapes.map(([k, s, off]) => [k, s ? { s, d: new Int8Array(bin, off, m.face.n * 3) } : null])),
      };
  }
  geos.jersey.forEach((g, i) => sleeveSeam(g, meta.joints[i], meta.bones));
  BODY = { meta, geos, faces, bone: Object.fromEntries(meta.bones.map((b, i) => [b, i])) };
  return BODY;
}
// How far each jersey point is past the shoulder seam. The mesh changes from body to sleeve in steps; the shader cuts a clean line with this.
function sleeveSeam(g, joints, bones) {
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const out = new Float32Array(p.count * 2);
  const arm = {};
  for (const s of ['l', 'r']) {
    const S = new THREE.Vector3(...joints[bones.indexOf('upperarm_' + s)]);
    const dir = new THREE.Vector3(...joints[bones.indexOf('lowerarm_' + s)]).sub(S).normalize();
    const cut = dir
      .clone()
      .add(new THREE.Vector3(Math.sign(S.x) * 0.55, 0, 0))
      .normalize();
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
    arm[s] = { S, dir, cut, up };
  }
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const { S, dir, cut, up } = arm[p.getX(i) > 0 ? 'l' : 'r'];
    v.fromBufferAttribute(p, i).sub(S);
    const past = v.dot(cut) - SEAM;
    const round = Math.sqrt(Math.max(0, v.lengthSq() - v.dot(dir) ** 2));
    out[i * 2 + 1] = Math.min(v.dot(up) + 0.01, past + 0.075, 0.16 - round); // top of the shoulder: plain shirt, no side panel
    out[i * 2] = uv.getX(i) > 0.845 ? Math.max(past, -v.dot(up) - 0.012) : Math.min(past, 0.13 - round, v.dot(up) + 0.012);
  }
  g.setAttribute('seam', new THREE.BufferAttribute(out, 2));
}
const SEAM = 0.004;
/* metres outside the neck of the shirt: scooped in front, high at the back */
const COLLAR = 'float collar(vec3 p, float n){ float a = (length(vec2(p.x / 0.086, (p.z - 0.014) / 0.09)) - 1.0) * 0.088; float b = n - mix(0.032, 0.16, smoothstep(-0.03, 0.05, p.z)) - p.y; return 0.5 * (a + b + sqrt((a - b) * (a - b) + 0.0007)) - 0.004; }';
// Normals averaged across UV seams, so no lines show where the texture splits.
function weldNormals(g) {
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const at = g.userData.weld || new Map();
  if (!g.userData.weld)
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 8000)},${Math.round(p.getY(i) * 8000)},${Math.round(p.getZ(i) * 8000)}`;
    if (at.has(k)) at.get(k).push(i);
    else at.set(k, [i]);
  }
  g.userData.weld = at;
  for (const l of at.values()) {
    if (l.length < 2) continue;
    let [x, y, z] = [0, 0, 0];
    for (const i of l) {
      x += n.getX(i);
      y += n.getY(i);
      z += n.getZ(i);
    }
    const d = Math.hypot(x, y, z) || 1;
    for (const i of l) n.setXYZ(i, x / d, y / d, z / d);
  }
}

const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Cloth folds as a normal map: long soft creases, mostly running from the armpits and round the waist. */
let foldMap = null;
function folds() {
  if (foldMap) return foldMap;
  const [w, h] = [512, 512];
  const H = new Float32Array(w * h);
  const r = rng(7);
  for (let k = 0; k < 150; k++) {
    const cx = r() * w;
    const cy = r() * h;
    const low = 1 - cy / h; // canvas y runs down; low part of the shirt creases most
    const a = (r() - 0.5) * 0.9 + (low < 0.45 ? 0 : cx % 256 < 128 ? 0.7 : -0.7);
    const L = 30 + r() * 95;
    const W = 4 + r() * 9;
    const A = (0.35 + r() * 0.65) * (r() < 0.5 ? -1 : 1);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const R = Math.ceil(L + W * 3);
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const u = (x * c + y * s) / L;
        const v = (-x * s + y * c + Math.sin(u * 3) * 4) / W;
        const e = u * u + v * v;
        if (e > 9) continue;
        H[(((((cy | 0) + y) % h) + h) % h) * w + (((((cx | 0) + x) % w) + w) % w)] += A * Math.exp(-e * 1.4);
      }
  }
  const c = canvas(w, h);
  const g = c.getContext('2d');
  const im = g.createImageData(w, h);
  const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      im.data[i] = 127.5 - (dx / l) * 127;
      im.data[i + 1] = 127.5 + (dy / l) * 127;
      im.data[i + 2] = 127.5 + 127 / l;
      im.data[i + 3] = 255;
    }
  g.putImageData(im, 0, 0);
  foldMap = new THREE.CanvasTexture(c);
  foldMap.wrapS = foldMap.wrapT = THREE.RepeatWrapping;
  return foldMap;
}

function jerseyTex(kit, num) {
  const [w, h] = [1200, 640];
  const F = 504;
  const c = canvas(w, h);
  const g = c.getContext('2d');
  g.fillStyle = kit.shirt;
  g.fillRect(0, 0, w, h);
  for (const ox of [0, F]) {
    const edge = (x0, x1, x2) => {
      g.beginPath();
      g.moveTo(ox + x0, 0);
      g.bezierCurveTo(ox + x0, 200, ox + x1, 300, ox + x2, h);
    };
    g.fillStyle = kit.panel;
    edge(26, 84, 62);
    g.lineTo(ox, h);
    g.lineTo(ox, 0);
    g.fill();
    edge(F - 26, F - 84, F - 62);
    g.lineTo(ox + F, h);
    g.lineTo(ox + F, 0);
    g.fill();
    g.strokeStyle = kit.trim;
    g.lineWidth = 7;
    edge(26, 84, 62);
    g.stroke();
    edge(F - 26, F - 84, F - 62);
    g.stroke();
  }
  g.fillStyle = kit.panel;
  g.fillRect(F * 2, 0, w - F * 2, h);
  g.fillStyle = kit.trim;
  g.fillRect(F * 2, h - 70, w - F * 2, 26);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const put = (t, x, y, size, squeeze = 1) => {
    g.save();
    g.font = `800 ${size}px "Fira Sans Extra Condensed", "Arial Narrow", sans-serif`;
    const wide = g.measureText(t).width * squeeze;
    if (wide > 330) size *= 330 / wide;
    g.translate(x, y);
    g.scale(squeeze, 1);
    g.font = `800 ${size}px "Fira Sans Extra Condensed", "Arial Narrow", sans-serif`;
    g.lineWidth = size * 0.09;
    g.lineJoin = 'round';
    g.strokeStyle = kit.outline;
    g.strokeText(t, 0, 0);
    g.fillStyle = kit.ink;
    g.fillText(t, 0, 0);
    g.restore();
  };
  put(kit.word, F / 2, 190, 38, 0.95);
  if (Number(num) < 900) { // from 900 up: a player nobody wrote down, in a shirt without a number
    put(num, F / 2, 296, 140, 1.15);
    put(num, F * 1.5, 252, 236, 1.15);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
let strand = null;
function strands() {
  if (strand) return strand;
  const c = canvas(512, 64);
  const g = c.getContext('2d');
  const r = rng(3);
  g.fillStyle = '#b8b8b8';
  g.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 60; i++) {
    const v = 60 + r() * 170; // locks, so it still reads as hair from the stands
    g.fillStyle = `rgba(${v},${v},${v},.34)`;
    g.fillRect(r() * 512, 0, 5 + r() * 16, 64);
  }
  for (let i = 0; i < 900; i++) {
    const v = 90 + r() * 165;
    g.fillStyle = `rgba(${v},${v},${v},.5)`;
    g.fillRect(r() * 512, 0, 0.6 + r() * 1.8, 64);
  }
  strand = new THREE.CanvasTexture(c);
  strand.wrapS = strand.wrapT = THREE.RepeatWrapping;
  strand.repeat.set(3, 1);
  strand.colorSpace = THREE.SRGBColorSpace;
  strand.anisotropy = 8;
  return strand;
}

/* ---- faces: made up from a number, so everyone on court looks different and like nobody in particular ---- */
export const EXPR = ['blink', 'smile', 'open', 'strain'];
function faceWeights(seed) {
  const r = rng(seed * 7919 + 13);
  const size = { long: 0.6, soft: 0.6, jaw: 0.6, full: 0.4, nosewide: 0.42, noselong: 0.4, nosetip: 0.4, chinlong: 0.35, chin: 0.45, cheek: 0.5, browset: 0.45 };
  return Object.fromEntries(BODY.meta.modes.map((k) => [k, (r() + r() + r() - 1.5) * 1.15 * (size[k] ?? 0.7)]));
}
function faced(part, build, w) {
  const g0 = BODY.geos[part][build];
  const f = BODY.faces[part];
  const g = g0.clone();
  g.userData = { ...g0.userData };
  const p = g.attributes.position;
  let moved = false;
  for (const k in w) {
    const m = f.shape[k];
    if (!m || !w[k]) continue;
    moved = true;
    for (let i = 0; i < f.idx.length; i++) {
      const o = f.idx[i] * 3;
      for (let j = 0; j < 3; j++) p.array[o + j] += m.d[i * 3 + j] * m.s * w[k];
    }
  }
  if (moved && part !== 'eyes') weldNormals(g);
  // expressions are the same nudge for everyone, so they are shared
  if (!f.expr) {
    const fill = (m) => {
      const a = new Float32Array(p.count * 3);
      if (m) for (let i = 0; i < f.idx.length; i++) for (let j = 0; j < 3; j++) a[f.idx[i] * 3 + j] = m.d[i * 3 + j] * m.s;
      return new THREE.BufferAttribute(a, 3);
    };
    f.expr = EXPR.map((k) => fill(f.shape[k]));
    f.turn = f.bend.map(fill);
  }
  if (part !== 'eyes' && part !== 'hair' && part !== 'teeth') {
    f.expr.forEach((a, i) => g.setAttribute('x' + i, a));
    f.turn.forEach((a, i) => g.setAttribute('n' + i, a));
  }
  return g;
}
/* lets a material show expressions */
const lively = (mat, uFace, also, bends) => {
  const own = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    own.call(mat, sh, r);
    sh.uniforms.uFace = uFace;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 x0, x1, x2, x3; uniform vec4 uFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += x0 * uFace.x + x1 * uFace.y + x2 * uFace.z + x3 * uFace.w;');
    if (bends)
      sh.vertexShader = sh.vertexShader
        .replace('attribute vec3 x0,', 'attribute vec3 n0, n1, n2, n3; attribute vec3 x0,')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(objectNormal + n0 * uFace.x + n1 * uFace.y + n2 * uFace.z + n3 * uFace.w);');
    if (also) also(sh);
  };
  mat.customProgramCacheKey = () => 'face' + (also ? also.toString().length : 0) + !!bends + own.toString().length;
  return mat;
};
const IRIS = [['#5a3417', '#2c1709'], ['#6b4420', '#3a220f'], ['#3d2412', '#1d0f07'], ['#6d6a35', '#4a3c1c'], ['#5b7f97', '#2f4a60'], ['#58755a', '#33472f']];
const strokes = (sh) => {
  // brow hairs: short strokes that lean outwards and end at different heights
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = uv;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vB;')
    .replace(
      '#include <map_fragment>',
      '{ float s = vB.x * 34.0 - vB.y * 2.4; float k = floor(s); float h = fract(sin(k * 91.7) * 4375.5); float d = abs(fract(s) - 0.5); float far = smoothstep(0.35, 0.9, fwidth(s)); if (vB.y < 0.04 + 0.2 * h || vB.y > 0.8 + 0.2 * fract(h * 7.3)) discard; diffuseColor.rgb *= mix(0.75 + 0.5 * h + 0.5 * smoothstep(0.25, 0.5, d), 1.0, far); }',
    );
};
const lipsAndPores = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float gloss; varying float vGloss; varying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = gloss; vObj = position;');
  sh.fragmentShader = sh.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
varying float vGloss; varying vec3 vObj; uniform float uNeck;
${COLLAR}
float hs(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hs(i), hs(i + vec3(1,0,0)), f.x), mix(hs(i + vec3(0,1,0)), hs(i + vec3(1,1,0)), f.x), f.y), mix(mix(hs(i + vec3(0,0,1)), hs(i + vec3(1,0,1)), f.x), mix(hs(i + vec3(0,1,1)), hs(i + vec3(1,1,1)), f.x), f.y), f.z); }`,
    )
    .replace('#include <map_fragment>', '#include <map_fragment>\nif (abs(vObj.x) < 0.175 && vObj.y < uNeck && vObj.y > uNeck - 0.3 && collar(vObj, uNeck) > 0.03) discard;') // under the shirt
    .replace('#include <color_fragment>', '#include <color_fragment>\n{ float m = vn(vObj * 90.0) * 0.6 + vn(vObj * 260.0) * 0.4 - 0.5; diffuseColor.rgb *= 1.0 + m * vec3(0.07, 0.10, 0.11); }')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, vGloss * 0.8);')
    .replace(
      '#include <normal_fragment_maps>',
      '#include <normal_fragment_maps>\n{ float near = clamp(1.5 - length(fwidth(vObj)) * 2200.0, 0.0, 1.0); if (near > 0.0) { vec3 q = vObj * 1500.0; float c0 = vn(q); vec3 gr = vec3(vn(q + vec3(0.6,0,0)) - c0, vn(q + vec3(0,0.6,0)) - c0, vn(q + vec3(0,0,0.6)) - c0); normal = normalize(normal - gr * 0.055 * near); } }',
    );
};
const gloss = [];
function glossOf(b) {
  if (!gloss[b]) {
    const T = BODY.geos.skin[b].userData.tint;
    gloss[b] = new THREE.BufferAttribute(Float32Array.from({ length: T.length / 4 }, (_, i) => T[i * 4] / 255), 1);
  }
  return gloss[b];
}
const hemOf = (g) => {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox.min.y;
};
export const TAIL = 7;
export function makePlayer({ num, kit, build, scale = 1, skin, hair, seed = 1, face = seed }) {
  const { meta, geos } = BODY;
  const S = scale;
  const looks = faceWeights(face);
  const uFace = { value: new THREE.Vector4() };
  const uGaze = { value: new THREE.Vector2() };
  const root = new THREE.Group();
  const nb = meta.bones.length;
  const bones = [];
  const inv = [];
  for (let i = 0; i < nb; i++) {
    const b = new THREE.Bone();
    b.matrixAutoUpdate = false;
    b.matrixWorldAutoUpdate = false;
    bones.push(b);
  }
  const J = meta.joints[build].map((j) => new THREE.Vector3(...j));
  // twist helpers sit on the bone they follow
  const tw = { uparm_tw_l: 'upperarm_l', uparm_tw_r: 'upperarm_r', loarm_tw_l: 'lowerarm_l', loarm_tw_r: 'lowerarm_r', thigh_tw_l: 'thigh_l', thigh_tw_r: 'thigh_r' };
  for (const [a, b] of Object.entries(tw)) J[BODY.bone[a]].copy(J[BODY.bone[b]]);
  for (let i = 0; i < nb; i++) inv.push(new THREE.Matrix4().makeScale(S, S, S).multiply(new THREE.Matrix4().makeTranslation(-J[i].x, -J[i].y, -J[i].z)));
  const skeleton = new THREE.Skeleton(bones, inv);
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, ...o });
  const add = (part, mat, colors) => {
    let g = BODY.faces[part] ? faced(part, build, looks) : geos[part][build];
    if (colors) {
      g = g.clone();
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    const m = new THREE.SkinnedMesh(g, mat);
    m.bindMode = THREE.DetachedBindMode;
    m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  };
  // Skin colour per vertex: lips, ears, lids, nails and a little natural variation.
  const base = new THREE.Color(skin);
  const lip = base.clone().lerp(new THREE.Color('#9c3f3f'), 0.42);
  const red = base.clone().lerp(new THREE.Color('#c4523e'), 0.22);
  const shade = base.clone().multiplyScalar(0.5).lerp(new THREE.Color('#5a2f28'), 0.3);
  const inside = new THREE.Color('#2a0a0b');
  const nail = base.clone().lerp(new THREE.Color('#f3cfc4'), 0.4);
  const T = geos.skin[build].userData.tint;
  const P = geos.skin[build].attributes.position;
  const col = new Float32Array(P.count * 3);
  const c = new THREE.Color();
  const eye = meta.extra['joint-l-eye'][build];
  for (let i = 0; i < P.count; i++) {
    c.copy(base);
    const [x, y, z] = [P.getX(i), P.getY(i), P.getZ(i)];
    const cheek = Math.exp(-(((Math.abs(x) - 0.042) / 0.02) ** 2 + ((y - eye[1] + 0.042) / 0.02) ** 2)) * (z > 0.05 ? 1 : 0);
    c.lerp(red, Math.min(1, cheek * 0.7 + (T[i * 4 + 1] / 255) * 0.5));
    c.lerp(shade, (T[i * 4 + 2] / 255) * 0.3);
    c.lerp(lip, T[i * 4] / 255);
    c.lerp(nail, T[i * 4 + 3] / 255);
    if (T[i * 4] > 250 && T[i * 4 + 2] > 250) c.copy(inside); // behind the lips
    const n = 1 + 0.025 * Math.sin(x * 61 + seed) * Math.sin(y * 47 + z * 53);
    col[i * 3] = c.r * n;
    col[i * 3 + 1] = c.g * n;
    col[i * 3 + 2] = c.b * n;
  }
  const sm = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.5,
    sheen: 0.3,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color('#ff9d7a'),
    specularIntensity: 0.6,
    clearcoat: 0.16,
    clearcoatRoughness: 0.38,
  });
  sm.onBeforeCompile = (sh) => {
    // light bleeds a little past the edge of shade, reddest last, the way it does through skin
    const soft = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance *',
      'float ndl = dot( geometryNormal, directLight.direction ); reflectedLight.directDiffuse += saturate( ( vec3( ndl ) + vec3( 0.34, 0.14, 0.08 ) ) / vec3( 1.34, 1.14, 1.08 ) ) * directLight.color *',
    );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', soft)
      .replace(
        '#include <roughnessmap_fragment>',
        '#include <roughnessmap_fragment>\n{ vec3 sp = vViewPosition * 900.0; roughnessFactor *= 0.94 + 0.12 * fract(sin(dot(floor(sp.xy), vec2(12.98, 78.23))) * 43758.5); }',
      );
  };
  const neckAt = { value: meta.joints[build][BODY.bone.neck_01][1] };
  const own = sm.onBeforeCompile;
  sm.onBeforeCompile = (sh) => {
    own(sh);
    sh.uniforms.uNeck = neckAt;
  };
  const skin_ = add('skin', lively(sm, uFace, lipsAndPores, true), col);
  skin_.geometry.setAttribute('gloss', glossOf(build));
  const cloth = {
    uSwing: { value: new THREE.Vector4() },
    uHem: { value: new THREE.Vector2(hemOf(geos.jersey[build]), 0.24) },
    uShirt: { value: new THREE.Color(kit.shirt) },
    uSleeve: { value: new THREE.Color(kit.panel) },
    uTrim: { value: new THREE.Color(kit.collar || kit.panel) },
    uNeck: neckAt,
  };
  const js = new THREE.MeshPhysicalMaterial({
    map: jerseyTex(kit, num),
    normalMap: folds(),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.66,
    sheen: 0.45,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color(kit.shirt).lerp(new THREE.Color('#ffffff'), 0.35),
    specularIntensity: 0.45,
    side: THREE.DoubleSide,
  });
  js.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cloth);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uSwing; uniform vec2 uHem; varying float vHem; attribute vec2 seam; varying vec2 vSeam; varying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = seam; vRest = position;')
      .replace(
        '#include <project_vertex>',
        'float hk = smoothstep(uHem.x + uHem.y, uHem.x, position.y) * step(abs(position.x), 0.26); vHem = hk; { vec3 nw = normalize(objectNormal); transformed += nw * hk * (max(0.0, dot(nw, uSwing.xyz)) + 0.35 * max(0.0, uSwing.y)) + uSwing.xyz * vec3(0.12, 0.45, 0.12) * hk; transformed += nw * hk * 0.0045 * uSwing.w * sin(position.x * 38.0 + position.z * 31.0 + uSwing.w * 6.0); }\n#include <project_vertex>',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uShirt, uSleeve, uTrim; uniform float uNeck; varying vec2 vSeam; varying vec3 vRest;\n' + COLLAR)
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n{ float sw = max(fwidth(vSeam.x), 0.0006); float sk = smoothstep(-sw, sw, vSeam.x); diffuseColor.rgb = vMapUv.x > 0.845 ? mix(uShirt, diffuseColor.rgb, sk) : mix(mix(diffuseColor.rgb, uShirt, smoothstep(0.0, 0.004, vSeam.y)), uSleeve, sk); diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.0035, 0.0, abs(vSeam.x)); if (vMapUv.x < 0.845) diffuseColor.rgb = mix(diffuseColor.rgb, uShirt, (1.0 - sk) * smoothstep(uNeck - 0.1, uNeck - 0.085, vRest.y)); if (abs(vRest.x) < 0.16) { float nk = collar(vRest, uNeck); if (nk < 0.0) discard; diffuseColor.rgb = mix(uTrim, diffuseColor.rgb, smoothstep(0.0115, 0.0135, nk)); diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.0022, 0.0, abs(nk - 0.0125)); } }',
      )
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n{ vec2 kq = vNormalMapUv * vec2(420.0, 360.0); vec2 kf = fwidth(kq); float ks = clamp(1.0 - max(kf.x, kf.y) * 0.9, 0.0, 1.0); normal = normalize(normal + tbn[0] * sin(kq.x * 6.2832) * 0.10 * ks + tbn[1] * sin(kq.y * 6.2832 + step(0.5, fract(kq.x * 0.5)) * 3.14) * 0.10 * ks); }',
      );
  };
  add('jersey', js);
  add('shorts', std({ color: kit.shorts, roughness: 0.5 }));
  add('pads', std({ color: kit.pads, roughness: 0.85 }));
  add('socks', std({ color: kit.socks, roughness: 0.9 }));
  const shoeC = geos.shoes[build];
  const sp = shoeC.attributes.position;
  const sc = new Float32Array(sp.count * 3);
  const [sole, up, acc] = [new THREE.Color('#f1f1ee'), new THREE.Color(kit.shoe), new THREE.Color(kit.shoeAccent)];
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i);
    const k = y < 0.027 ? sole : shoeC.attributes.uv.getX(i) < 0.2 ? acc : up;
    sc.set([k.r, k.g, k.b], i * 3);
  }
  add('shoes', std({ vertexColors: true, roughness: 0.55 }), sc);
  const hairCol = new THREE.Color(hair);
  const hm = new THREE.MeshPhysicalMaterial({
    color: hairCol,
    map: strands(),
    bumpMap: strands(),
    bumpScale: 2.2,
    roughness: 0.56,
    specularIntensity: 0.7,
    sheen: 0.35,
    sheenColor: hairCol.clone().lerp(new THREE.Color('#fff'), 0.22),
    sheenRoughness: 0.4,
    side: THREE.DoubleSide,
  });
  const style = ['pony', 'braid', 'pony', 'bun', 'pony', 'braid', 'pony'][face % 7];
  const band = face % 3 === 1;
  const cap = hm.clone();
  cap.onBeforeCompile = (sh) => {
    // strands thin out at the hairline instead of stopping at a hard edge
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hairline; varying float vHl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHl = hairline;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHl;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (vHl + (diffuseColor.r / max(diffuse.r, .001) - .62) * .09 < 0.) discard;' + (band ? '\nif (abs(vHl - .11) < .045) diffuseColor.rgb = uBandC * (1.0 - 5.0 * abs(vHl - .11));' : ''));
    sh.uniforms.uBandC = { value: new THREE.Color(kit.band) };
    if (band) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uBandC;');
  };
  cap.customProgramCacheKey = () => 'cap' + band;
  const headParts = [add('hair', cap)];
  headParts.push(add('brows', lively(std({ color: hairCol.clone().multiplyScalar(0.62).lerp(base, 0.24), roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -60 }), uFace, strokes)));
  headParts.push(add('lashes', lively(std({ color: '#0d0907', roughness: 0.8, side: THREE.DoubleSide }), uFace)));
  headParts.push(add('teeth', std({ color: '#e9e2d6', roughness: 0.25 })));
  for (const m of headParts.slice(1)) m.castShadow = false;
  // Eyes: drawn by angle from where they look, so they can turn.
  const [ir, rim] = IRIS[/^#([0-9a-c]|d[0-4])/.test(skin) ? face % 3 : (face * 7) % IRIS.length].map((h) => new THREE.Color(h));
  const em = std({ color: '#ffffff', roughness: 0.08, envMapIntensity: 1.4 });
  em.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uGaze, uEye: { value: new THREE.Vector3(...meta.extra['joint-l-eye'][build]) }, uIris: { value: ir }, uRim: { value: rim } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uEye; varying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = position - uEye * vec3(sign(position.x), 1.0, 1.0);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uGaze; uniform vec3 uIris, uRim; varying vec3 vEye;')
      .replace(
        '#include <map_fragment>',
        `{ vec3 e = normalize(vEye); vec3 g = normalize(vec3(uGaze, 1.0)); vec3 sx = normalize(cross(vec3(0.0, 1.0, 0.0), g)); vec3 sy = cross(g, sx);
          float a = acos(clamp(dot(e, g), -1.0, 1.0)); float th = atan(dot(e, sy), dot(e, sx)); float w = fwidth(a) + 0.008;
          vec3 white = mix(vec3(0.60, 0.565, 0.54), vec3(0.58, 0.42, 0.39), smoothstep(0.55, 1.15, abs(e.x)) * 0.5) * (1.0 - 0.45 * smoothstep(0.12, 0.5, e.y));
          float fib = 0.78 + 0.22 * sin(th * 37.0) * sin(th * 23.0 + 1.7) + 0.14 * sin(th * 61.0);
          vec3 iris = mix(uIris * 1.5, uRim, smoothstep(0.2, 0.47, a)) * fib * (1.0 - 0.35 * smoothstep(0.0, 0.4, dot(e, sy)));
          vec3 col = mix(iris, white, smoothstep(0.47 - w, 0.49 + w, a)); col *= 1.0 - 0.55 * exp(-pow((a - 0.475) / 0.045, 2.0));
          col = mix(vec3(0.004), col, smoothstep(0.185 - w, 0.2 + w, a));
          col += 0.85 * smoothstep(0.085, 0.05, distance(vec2(dot(e, sx), dot(e, sy)), vec2(0.17, 0.2)));
          diffuseColor.rgb = col; }`,
      );
  };
  headParts.push(add('eyes', em));
  const tail = makeTail(hm, kit.tie, seed, style);
  root.add(tail.mesh);
  root.add(tail.band);
  headParts.push(tail.mesh, tail.band);
  return {
    cloth,
    uFace,
    uGaze,
    headParts,
    root,
    bones,
    skeleton,
    J,
    S,
    tail,
    meta,
    idx: BODY.bone,
    tie: new THREE.Vector3(...meta.tie[build]),
    extra: Object.fromEntries(Object.entries(meta.extra).map(([k, v]) => [k, new THREE.Vector3(...v[build])])),
    height: meta.heights[build] * S,
  };
}
/* Hair tied at the back: a ponytail, a braid or a bun. Everything is a tube that runs along the tail's little chain of bones. */
function tubesOf(style, r) {
  const tubes = [];
  const turn = (a) => [Math.cos(a), Math.sin(a)];
  if (style === 'braid') {
    for (let s = 0; s < 3; s++) {
      const a0 = (s / 3) * 6.283;
      tubes.push({ ring: 8, steps: 44, len: 0.8, at: (t) => [0.0125 * (1 - 0.35 * t) * Math.sin(t * 24 + a0), 0.0065 * Math.sin(2 * (t * 24 + a0))], rad: (t) => 0.0118 * (1 - 0.42 * t) * Math.min(1, (1 - t) * 12 + 0.55) });
    }
    for (let s = 0; s < 9; s++) {
      const [x, y] = turn((s / 9) * 6.283);
      tubes.push({ ring: 4, steps: 6, from: 0.78, len: 0.93 + r() * 0.07, at: (t) => [x * 0.011 * t ** 0.6, y * 0.011 * t ** 0.6], rad: (t) => 0.0042 * (1 - t ** 3 * 0.9) });
    }
    return tubes;
  }
  if (style === 'bun') {
    // coils wound round one centre, all of it held by the first bone
    for (let s = 0; s < 3; s++)
      tubes.push({
        ring: 7,
        steps: 40,
        len: 0,
        at: (t) => {
          const [x, y] = turn(t * 6.283 + s * 2.1);
          const R = [0.027, 0.02, 0.008][s];
          return [x * R, y * R, [0.014, 0.027, 0.034][s] + 0.004 * Math.sin(t * 12.566 + s)];
        },
        rad: () => [0.0165, 0.0155, 0.016][s],
        coil: true,
      });
    return tubes;
  }
  const body = (t) => Math.sin(Math.min(1, t * 1.2 + 0.14) * Math.PI) * 0.75 + 0.32;
  tubes.push({ ring: 10, steps: 14, len: 0.93, at: () => [0, 0], rad: (t) => 0.0185 * body(t) * (1 - t ** 5 * 0.85) });
  for (let s = 0; s < 26; s++) {
    const a0 = s * 2.39996 + r() * 0.4;
    const out = 0.0085 + 0.0095 * r();
    const wind = 0.7 + r() * 1.1;
    tubes.push({
      ring: 5,
      steps: 14,
      len: 0.84 + r() * 0.18,
      at: (t) => turn(a0 + t * wind).map((v) => v * out * (0.45 + body(t))),
      rad: (t) => 0.0068 * (0.55 + 0.6 * body(t)) * (1 - t ** 3 * 0.88),
    });
  }
  return tubes;
}
function makeTail(mat, tieColor, seed, style) {
  const r = rng(seed * 31 + 5);
  const seg = TAIL;
  const pos = [];
  const uv = [];
  const n = [];
  const idx = [];
  const si = [];
  const sw = [];
  tubesOf(style, r).forEach(({ ring, steps, from = 0, len, at, rad, coil }, s) => {
    const base = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const T = (from + (len - from) * t) * (seg - 1);
      const k = Math.min(seg - 2, Math.floor(T));
      const f = T - k;
      const [ox, oy, oz = 0] = at(t);
      const R = rad(t);
      const o = Math.hypot(ox, oy) || 1;
      for (let j = 0; j < ring; j++) {
        const a = (j / ring) * 6.283;
        // a coil's tube turns round the centre; the rest lie along the chain
        const [x, y, z] = coil ? [(Math.cos(a) * ox) / o, (Math.cos(a) * oy) / o, Math.sin(a)] : [Math.cos(a), Math.sin(a), 0];
        pos.push(ox + x * R, oy + y * R, oz + z * R);
        n.push(x, y, z);
        uv.push(s * 0.137 + (j / ring) * (0.1 + R * 9), t * 2);
        si.push(k, k + 1, 0, 0);
        sw.push(1 - f, f, 0, 0);
        if (i < steps) {
          const p = base + i * ring + j;
          const q = base + i * ring + ((j + 1) % ring);
          idx.push(p, q, p + ring, q, q + ring, p + ring);
        }
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  const bones = [];
  for (let i = 0; i < seg; i++) {
    const b = new THREE.Bone();
    b.matrixAutoUpdate = false;
    b.matrixWorldAutoUpdate = false;
    bones.push(b);
  }
  const sk = new THREE.Skeleton(
    bones,
    bones.map(() => new THREE.Matrix4()),
  );
  const m = new THREE.SkinnedMesh(g, mat);
  m.bindMode = THREE.DetachedBindMode;
  m.bind(sk, new THREE.Matrix4());
  m.frustumCulled = false;
  m.castShadow = true;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.0075, 8, 16), new THREE.MeshStandardMaterial({ color: tieColor, roughness: 0.8 }));
  band.matrixAutoUpdate = false;
  band.castShadow = true;
  return { mesh: m, bones, skeleton: sk, band };
}
