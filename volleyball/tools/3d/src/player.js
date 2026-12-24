/* One player: a skinned body in a kit. Bones are a flat list; the animation writes world transforms straight into them. */
import * as THREE from 'three';

let BODY = null;
export function loadBody(json) {
  const bin = Uint8Array.from(atob(json.data), (c) => c.charCodeAt(0)).buffer;
  const { meta } = json;
  const geos = {};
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
  }
  geos.jersey.forEach((g, i) => sleeveSeam(g, meta.joints[i], meta.bones));
  BODY = { meta, geos, bone: Object.fromEntries(meta.bones.map((b, i) => [b, i])) };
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
// Normals averaged across UV seams, so no lines show where the texture splits.
function weldNormals(g) {
  g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const at = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 8000)},${Math.round(p.getY(i) * 8000)},${Math.round(p.getZ(i) * 8000)}`;
    if (at.has(k)) at.get(k).push(i);
    else at.set(k, [i]);
  }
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
  put(num, F / 2, 296, 140, 1.15);
  put(num, F * 1.5, 252, 236, 1.15);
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

const hemOf = (g) => {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox.min.y;
};
export const TAIL = 7;
export function makePlayer({ num, kit, build, scale = 1, skin, hair, seed = 1, stripes = true }) {
  const { meta, geos } = BODY;
  const S = scale;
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
    let g = geos[part][build];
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
    c.lerp(lip, T[i * 4] / 255);
    c.lerp(nail, T[i * 4 + 3] / 255);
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
  add('skin', sm, col);
  const cloth = {
    uSwing: { value: new THREE.Vector4() },
    uHem: { value: new THREE.Vector2(hemOf(geos.jersey[build]), 0.24) },
    uShirt: { value: new THREE.Color(kit.shirt) },
    uSleeve: { value: new THREE.Color(kit.panel) },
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
      .replace('#include <common>', '#include <common>\nuniform vec4 uSwing; uniform vec2 uHem; varying float vHem; attribute vec2 seam; varying vec2 vSeam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = seam;')
      .replace(
        '#include <project_vertex>',
        'float hk = smoothstep(uHem.x + uHem.y, uHem.x, position.y) * step(abs(position.x), 0.26); vHem = hk; { vec3 nw = normalize(objectNormal); transformed += nw * hk * (max(0.0, dot(nw, uSwing.xyz)) + 0.35 * max(0.0, uSwing.y)) + uSwing.xyz * vec3(0.12, 0.45, 0.12) * hk; transformed += nw * hk * 0.0045 * uSwing.w * sin(position.x * 38.0 + position.z * 31.0 + uSwing.w * 6.0); }\n#include <project_vertex>',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uShirt, uSleeve; varying vec2 vSeam;')
      .replace(
        '#include <map_fragment>',
        '#include <map_fragment>\n{ float sw = max(fwidth(vSeam.x), 0.0006); float sk = smoothstep(-sw, sw, vSeam.x); diffuseColor.rgb = vMapUv.x > 0.845 ? mix(uShirt, diffuseColor.rgb, sk) : mix(mix(diffuseColor.rgb, uShirt, smoothstep(0.0, 0.004, vSeam.y)), uSleeve, sk); diffuseColor.rgb *= 1.0 - 0.35 * smoothstep(0.0035, 0.0, abs(vSeam.x)); }',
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
    roughness: 0.48,
    sheen: 0.5,
    sheenColor: hairCol.clone().lerp(new THREE.Color('#fff'), 0.35),
    sheenRoughness: 0.35,
    side: THREE.DoubleSide,
  });
  const cap = hm.clone();
  cap.onBeforeCompile = (sh) => {
    // strands thin out at the hairline instead of stopping at a hard edge
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hairline; varying float vHl;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHl = hairline;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHl;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (vHl + (diffuseColor.r / max(diffuse.r, .001) - .62) * .09 < 0.) discard;');
  };
  const headParts = [add('hair', cap)];
  headParts.push(add('brows', std({ color: hairCol.clone().multiplyScalar(0.7), roughness: 0.9, side: THREE.DoubleSide })));
  // Eyes: colour by angle from straight ahead.
  const eg = geos.eyes[build];
  const ep = eg.attributes.position;
  const ec = new Float32Array(ep.count * 3);
  const ec0 = [meta.extra['joint-l-eye'][build], meta.extra['joint-r-eye'][build]];
  for (let i = 0; i < ep.count; i++) {
    const e = ec0[ep.getX(i) > 0 ? 0 : 1];
    const d = Math.hypot(ep.getX(i) - e[0], ep.getY(i) - e[1]);
    const f = ep.getZ(i) > e[2];
    const v = f && d < 0.0035 ? [0.01, 0.01, 0.01] : f && d < 0.0068 ? [0.07, 0.04, 0.025] : [0.78, 0.75, 0.72];
    ec.set(v, i * 3);
  }
  headParts.push(add('eyes', std({ vertexColors: true, roughness: 0.15 }), ec));
  // Ponytail: a tapered bundle on its own little chain.
  const tail = makeTail(hm, kit.tie, seed);
  root.add(tail.mesh);
  root.add(tail.band);
  headParts.push(tail.mesh, tail.band);
  return {
    cloth,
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
function makeTail(mat, tieColor, seed) {
  const r = rng(seed * 31 + 5);
  const strandsN = 13;
  const seg = TAIL;
  const ring = 6;
  const pos = [];
  const uv = [];
  const idx = [];
  const si = [];
  const sw = [];
  for (let s = 0; s < strandsN; s++) {
    const a0 = (s / strandsN) * 6.283;
    const spread = s < 4 ? 0.005 : 0.0125 + 0.004 * r();
    const len = 0.86 + r() * 0.2;
    for (let i = 0; i <= seg * 2; i++) {
      const t = i / (seg * 2);
      const T = t * len * (seg - 1);
      const k = Math.min(seg - 2, Math.floor(T));
      const f = T - k;
      const bulge = Math.sin(Math.min(1, t * 1.25 + 0.12) * Math.PI) * 0.75 + 0.3;
      const rad = 0.0135 * bulge * (1 - t ** 4 * 0.9);
      const ox = Math.cos(a0 + t * 1.3) * spread * (0.55 + bulge);
      const oy = Math.sin(a0 + t * 1.3) * spread * (0.55 + bulge);
      for (let j = 0; j < ring; j++) {
        const a = (j / ring) * 6.283;
        pos.push(ox + Math.cos(a) * rad, oy + Math.sin(a) * rad, 0);
        uv.push((s + j / ring) * 0.13, t * 2);
        si.push(k, k + 1, 0, 0);
        sw.push(1 - f, f, 0, 0);
        if (i < seg * 2) {
          const b = s * (seg * 2 + 1) * ring;
          const p = b + i * ring + j;
          const q = b + i * ring + ((j + 1) % ring);
          idx.push(p, q, p + ring, q, q + ring, p + ring);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx);
  // normals in the cross-section plane; the bones turn them
  const n = [];
  for (let s = 0; s < strandsN; s++)
    for (let i = 0; i <= seg * 2; i++)
      for (let j = 0; j < ring; j++) {
        const a = (j / ring) * 6.283;
        n.push(Math.cos(a), Math.sin(a), 0);
      }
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
