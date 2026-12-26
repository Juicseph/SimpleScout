/* The gym: floor, net, lights, stands and crowd. Everything is drawn here; there are no image files. */
import * as THREE from 'three';
const cv = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const rng = (s) => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const FONT = '"Fira Sans Extra Condensed", "Arial Narrow", sans-serif';

function woodTex() {
  // 2.4 m square of maple strips
  const n = 1024;
  const c = cv(n, n);
  const g = c.getContext('2d');
  const r = rng(7);
  const strips = 32;
  const w = n / strips;
  const rough = cv(n, n);
  const q = rough.getContext('2d');
  q.fillStyle = '#6a6a6a';
  q.fillRect(0, 0, n, n);
  for (let i = 0; i < strips; i++) {
    let y = -r() * 400;
    while (y < n) {
      const L = 260 + r() * 420;
      const v = r();
      const [R, G, B] = [214 + v * 20 - 10, 171 + v * 22 - 11, 118 + v * 24 - 12];
      g.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
      g.fillRect(i * w, y, w, L);
      g.save();
      g.beginPath();
      g.rect(i * w, y, w, L);
      g.clip();
      for (let k = 0; k < 9; k++) {
        g.strokeStyle = `rgba(${(120 + r() * 40) | 0},${(78 + r() * 30) | 0},40,${0.05 + r() * 0.09})`;
        g.lineWidth = 0.6 + r() * 1.6;
        g.beginPath();
        const x = i * w + r() * w;
        g.moveTo(x, y);
        g.bezierCurveTo(x + r() * 8 - 4, y + L * 0.3, x + r() * 8 - 4, y + L * 0.6, x + r() * 6 - 3, y + L);
        g.stroke();
      }
      g.restore();
      q.fillStyle = `rgba(${(90 + r() * 50) | 0},${(90 + r() * 50) | 0},100,.35)`;
      q.fillRect(i * w, y, w, L);
      g.fillStyle = 'rgba(70,40,18,.45)';
      g.fillRect(i * w, y, w, 1.2);
      y += L;
    }
    g.fillStyle = 'rgba(80,46,20,.34)';
    g.fillRect(i * w, 0, 1.1, n);
  }
  const mk = (k, s) => {
    const t = new THREE.CanvasTexture(k);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 16;
    if (s) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return [mk(c, true), mk(rough)];
}
const PW = 17;
const PL = 26; // painted area, metres
const fit = (g, text, w, px) => {
  g.font = `800 ${px}px ${FONT}`;
  const m = g.measureText(text).width;
  if (m > w) g.font = `800 ${(px * w) / m}px ${FONT}`;
};
function paintTex(home, C) {
  const k = 120;
  const c = cv(PW * k, PL * k);
  const g = c.getContext('2d');
  g.scale(k, k);
  g.translate(PW / 2, PL / 2);
  g.globalAlpha = 0.97;
  g.fillStyle = C.floor;
  g.fillRect(-PW / 2, -PL / 2, PW, PL);
  g.globalAlpha = 1;
  g.clearRect(-4.5, -9, 9, 18);
  g.strokeStyle = '#fff';
  g.lineWidth = 0.05;
  g.strokeRect(-4.475, -8.975, 8.95, 17.95);
  g.fillStyle = '#fff';
  for (const y of [-3, 3]) g.fillRect(-4.5, y - 0.025, 9, 0.05);
  g.fillRect(-4.5, -0.025, 9, 0.05);
  for (const y of [-3, 3]) for (const s of [-1, 1]) for (let i = 0; i < 5; i++) g.fillRect(s > 0 ? 4.7 + i * 0.35 : -4.85 - i * 0.35, y - 0.025, 0.15, 0.05);
  g.strokeStyle = C.main;
  g.lineWidth = 0.16;
  g.strokeRect(-PW / 2 + 0.2, -PL / 2 + 0.2, PW - 0.4, PL - 0.4);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `800 1.75px ${FONT}`;
  for (const s of [0, Math.PI]) {
    g.save();
    g.rotate(s);
    g.translate(0, 11.1);
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.save();
    g.scale(1.16, 1);
    fit(g, home, 12, 1.75);
    g.fillText(home, 0, 0);
    g.restore();
    g.restore();
  }
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * 6.75, 0);
    g.rotate(-Math.PI / 2);
    fit(g, home, 8, 0.95);
    g.fillStyle = 'rgba(255,255,255,.88)';
    g.fillText(home, -5.2, 0);
    g.fillText(home, 5.2, 0);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  t.premultiplyAlpha = true;
  return t;
}

export function buildArena(scene, renderer, { home, colors }) {
  const C = { main: '#b8112b', second: '#13264f', ...colors };
  C.floor = C.floor || C.second;
  const out = { uniforms: { tRefl: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uRefl: { value: 1 } }, crowd: { uT: { value: 0 }, uCheer: { value: 0 } } };
  const back = (out.back = new THREE.Scene());
  const bg = (o) => {
    back.add(o);
    return o;
  };
  {
    const h = new THREE.HemisphereLight('#dfe6f5', '#8a6a4a', 1.5);
    const d = new THREE.DirectionalLight('#fff6ea', 1.6);
    d.position.set(2, 10, 3);
    back.add(h, d);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(66, 74), new THREE.MeshLambertMaterial({ color: '#1a1d24' }));
    f.rotation.x = -Math.PI / 2;
    f.position.y = -0.02;
    bg(f);
  }
  /* light */
  {
    const env = new THREE.Scene();
    const box = new THREE.Mesh(new THREE.BoxGeometry(40, 16, 50), new THREE.MeshBasicMaterial({ color: '#141922', side: THREE.BackSide }));
    box.position.y = 7;
    env.add(box);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(16, 25), new THREE.MeshBasicMaterial({ color: new THREE.Color('#6d5a45').multiplyScalar(1.2) }));
    fl.rotation.x = -Math.PI / 2;
    fl.position.y = -0.9;
    env.add(fl);
    const lm = new THREE.MeshBasicMaterial({ color: new THREE.Color(17, 17.3, 18) });
    for (const x of [-9, -3, 3, 9])
      for (const z of [-15, -7.5, 0, 7.5, 15]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.1, 1.1), lm);
        m.position.set(x, 13, z);
        env.add(m);
      }
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.02).texture;
    scene.environmentIntensity = 0.78;
    pm.dispose();
  }
  const sun = (x, y, z, i, map, r) => {
    const l = new THREE.DirectionalLight('#fffaf2', i);
    l.position.set(x, y, z);
    l.castShadow = true;
    l.shadow.mapSize.set(map, map);
    l.shadow.normalBias = 0.028;
    l.shadow.bias = -0.0002;
    l.shadow.radius = r;
    Object.assign(l.shadow.camera, { left: -9, right: 9, top: 13.5, bottom: -13.5, near: 4, far: 28 });
    scene.add(l, l.target);
    return l;
  };
  out.key = sun(-6.5, 15, 7, 2.75, 3072, 3.4);
  out.fill = sun(7.5, 14, -6, 1.15, 2048, 5.0);

  /* floor */
  {
    const [wood, rough] = woodTex();
    const paint = paintTex(home, C);
    const m = new THREE.MeshStandardMaterial({ map: wood, roughnessMap: rough, roughness: 0.85, metalness: 0, envMapIntensity: 0.5 });
    wood.repeat.set(20.7 / 2.4, 30.7 / 2.4);
    rough.repeat.copy(wood.repeat);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, out.uniforms, { tPaint: { value: paint } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D tPaint, tRefl; uniform vec2 uRes; uniform float uRefl;')
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec2 pu = vec2(vW.x / ${PW.toFixed(1)} + 0.5, 0.5 - vW.z / ${PL.toFixed(1)}); vec4 pt = vec4(0.0);
          if (pu.x > 0.0 && pu.x < 1.0 && pu.y > 0.0 && pu.y < 1.0) pt = texture2D(tPaint, pu);
          float grain = dot(diffuseColor.rgb, vec3(0.333)) / 0.44; diffuseColor.rgb = diffuseColor.rgb * (1.0 - pt.a) + pt.rgb * mix(1.0, grain, 0.22);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `
          vec2 ru = gl_FragCoord.xy / uRes; ru.x = 1.0 - ru.x; /* the mirrored camera hangs upside down, so its left is our right */ float nv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); float fr = 0.045 + 0.955 * pow(1.0 - nv, 5.0);
          float rl = 1.0 + texture2D(roughnessMap, vRoughnessMapUv).g * 1.7; vec2 px = vec2(2.4) / uRes; vec3 rc = vec3(0.0);
          rc += textureLod(tRefl, ru, rl).rgb * 0.4; rc += textureLod(tRefl, ru + vec2(px.x, px.y * 2.0), rl).rgb * 0.15; rc += textureLod(tRefl, ru - vec2(px.x, px.y * 2.0), rl).rgb * 0.15; rc += textureLod(tRefl, ru + vec2(-px.x, px.y * 3.0), rl + 0.6).rgb * 0.15; rc += textureLod(tRefl, ru + vec2(px.x, -px.y * 3.0), rl + 0.6).rgb * 0.15;
          outgoingLight = mix(outgoingLight, outgoingLight * (1.0 - fr * 0.6) + rc * (fr * 1.1 + 0.055), uRefl);
          #include <opaque_fragment>`,
        );
    };
    const f = new THREE.Mesh(new THREE.PlaneGeometry(20.7, 30.7), m);
    f.rotation.x = -Math.PI / 2;
    f.receiveShadow = true;
    scene.add(f);
    out.floor = f;
  }
  /* net, posts, antennas */
  {
    const g = new THREE.Group();
    const W = 9.5;
    const c = cv(128, 128);
    const x = c.getContext('2d');
    x.strokeStyle = '#fff';
    x.lineWidth = 7;
    x.strokeRect(0, 0, 128, 128);
    const nt = new THREE.CanvasTexture(c);
    nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
    nt.repeat.set(W * 10, 9);
    nt.anisotropy = 16;
    out.netU = { uHit: { value: new THREE.Vector4(0, 2, 99, 0) } };
    const give = (m) => {
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, out.netU);
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nuniform vec4 uHit;')
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>\n{ vec3 w = (modelMatrix * vec4(position, 1.0)).xyz; float e = clamp(1.0 - pow(abs(w.x) / 4.75, 4.0), 0.0, 1.0); vec2 d = (w.xy - uHit.xy) * vec2(0.55, 1.3); float q = max(0.0, uHit.z); transformed.z += e * uHit.w * exp(-dot(d, d)) * exp(-3.2 * q) * cos(8.5 * q) * step(0.0, uHit.z) + e * 0.006 * sin(w.x * 1.7 + uHit.z * 1.3); }`,
          );
      };
      return m;
    };
    const net = new THREE.Mesh(
      new THREE.PlaneGeometry(W, 0.9, 60, 8),
      give(new THREE.MeshStandardMaterial({ color: '#0d0f12', alphaMap: nt, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false })),
    );
    net.position.y = 1.72;
    net.renderOrder = 3;
    g.add(net);
    const white = give(new THREE.MeshStandardMaterial({ color: '#f1f1ee', roughness: 0.75 }));
    const box = (w, h, d, mt, px, py, pz) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, w > 5 ? 60 : 1, 1, 1), mt);
      m.position.set(px, py, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    box(W, 0.07, 0.014, white, 0, 2.205, 0);
    box(W, 0.05, 0.012, white, 0, 1.27, 0);
    for (const s of [-1, 1]) box(0.05, 0.97, 0.013, white, s * 4.475, 1.735, 0);
    const ac = cv(8, 256);
    const a = ac.getContext('2d');
    for (let i = 0; i < 18; i++) {
      a.fillStyle = i % 2 ? '#f5f5f5' : '#d3202f';
      a.fillRect(0, (i * 256) / 18, 8, 256 / 18);
    }
    const at = new THREE.CanvasTexture(ac);
    at.colorSpace = THREE.SRGBColorSpace;
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.8, 8), new THREE.MeshStandardMaterial({ map: at, roughness: 0.4 }));
      m.position.set(s * 4.5, 2.14, 0.012);
      m.castShadow = true;
      g.add(m);
    }
    const metal = new THREE.MeshStandardMaterial({ color: '#aeb4bb', metalness: 0.85, roughness: 0.32 });
    const cable = new THREE.MeshStandardMaterial({ color: '#c8ccd0', metalness: 0.6, roughness: 0.4 });
    const pc = cv(256, 1024);
    const p = pc.getContext('2d');
    p.fillStyle = C.second;
    p.fillRect(0, 0, 256, 1024);
    p.fillStyle = C.main;
    p.fillRect(0, 0, 256, 26);
    p.fillRect(0, 998, 256, 26);
    p.save();
    p.translate(128, 512);
    p.rotate(-Math.PI / 2);
    fit(p, home, 860, 128);
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    p.fillStyle = '#fff';
    p.fillText(home, 0, 6);
    p.restore();
    const pt = new THREE.CanvasTexture(pc);
    pt.colorSpace = THREE.SRGBColorSpace;
    pt.wrapS = THREE.RepeatWrapping;
    pt.repeat.x = 3;
    pt.anisotropy = 8;
    for (const s of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.42, 20), metal);
      post.position.set(s * 5.5, 1.21, 0);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.85, 28), new THREE.MeshStandardMaterial({ map: pt, roughness: 0.55 }));
      pad.position.set(s * 5.5, 0.95, 0);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.03, 28), metal);
      base.position.set(s * 5.5, 0.015, 0);
      for (const m of [post, pad, base]) {
        m.castShadow = m.receiveShadow = true;
        g.add(m);
      }
      for (const [y, y2] of [
        [2.225, 2.3],
        [1.27, 1.22],
      ]) {
        const A = new THREE.Vector3(s * 4.75, y, 0);
        const B = new THREE.Vector3(s * 5.5, y2, 0);
        const L = A.distanceTo(B);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, L, 6), cable);
        m.position.copy(A).lerp(B, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize());
        g.add(m);
      }
    }
    // referee stand, on the bench side
    const st = new THREE.MeshStandardMaterial({ color: C.second, roughness: 0.5 });
    const X = -6.35;
    for (const [dx, dz] of [
      [-0.35, -0.35],
      [0.35, -0.35],
      [-0.35, 0.35],
      [0.35, 0.35],
    ])
      box(0.05, dx > 0 ? 1.15 : 2.0, 0.05, metal, X + dx, dx > 0 ? 0.575 : 1.0, dz);
    box(0.8, 0.05, 0.8, st, X, 1.12, 0);
    box(0.05, 0.08, 0.78, st, X - 0.35, 1.95, 0);
    for (const y of [0.35, 0.7]) box(0.05, 0.05, 0.7, metal, X + 0.35, y, 0);
    box(0.03, 0.8, 0.8, st, X - 0.37, 0.7, 0);
    scene.add(g);
    out.net = g;
  }
  /* boards round the floor */
  {
    const c = cv(2048, 128);
    const g = c.getContext('2d');
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    const mt = new THREE.MeshBasicMaterial({ map: t, color: new THREE.Color(0.85, 0.85, 0.85) });
    const side = new THREE.MeshLambertMaterial({ color: '#0b0d12' });
    const board = (L, x, z, ry) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(L, 0.85, 0.12), [side, side, side, side, mt, side]);
      const u = m.geometry.attributes.uv;
      for (let i = 0; i < u.count; i++) u.setX(i, (u.getX(i) * L) / 13.6);
      m.position.set(x, 0.43, z);
      m.rotation.y = ry;
      bg(m);
      return m;
    };
    board(20.4, -10.4, 0, Math.PI / 2);
    board(20.4, 10.4, 0, -Math.PI / 2);
    board(13.6, 0, -15.4, 0);
    board(13.6, 0, 15.4, Math.PI);
    out.board = t;
    out.say = (text) => {
      const gr = g.createLinearGradient(0, 0, 2048, 0);
      gr.addColorStop(0, C.second);
      gr.addColorStop(0.5, C.main);
      gr.addColorStop(1, C.second);
      g.fillStyle = gr;
      g.fillRect(0, 0, 2048, 128);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      fit(g, home, 900, 92);
      g.fillText(home, 512, 68);
      fit(g, text, 900, 92);
      g.fillText(text, 1536, 68);
      t.needsUpdate = true;
    };
    out.say('');
  }
  /* stands and crowd */
  {
    const seats = [];
    const r = rng(42);
    const stepM = new THREE.MeshLambertMaterial({ color: '#10131a' });
    const step = (w, d, x, y, z, ry) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.42, d), stepM);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      bg(m);
    };
    const row = (n, len, dist, ry) => {
      for (let i = 0; i < n; i++) {
        const d = dist + i * 0.86;
        const y = 0.25 + i * 0.42 + (i > 9 ? 1.1 : 0);
        const D = d + (i > 9 ? 2.0 : 0);
        const L = len + i * 0.7;
        const cx = -Math.sin(ry) * D;
        const cz = -Math.cos(ry) * D;
        step(L, 0.86, cx, y - 0.21, cz, ry);
        const k = Math.floor(L / 0.56);
        for (let j = 0; j < k; j++) {
          if (r() < 0.1 || Math.abs(((j / k) % 0.25) - 0.125) < 0.008) continue;
          const u = ((j + 0.5) / k) * L - L / 2 + (r() - 0.5) * 0.12;
          seats.push([cx + Math.cos(ry) * u, y, cz - Math.sin(ry) * u, ry]);
        }
      }
    };
    row(19, 25, 11.4, Math.PI / 2);
    row(19, 25, 11.4, -Math.PI / 2);
    row(15, 17, 17.2, 0);
    row(15, 17, 17.2, Math.PI);
    for (let i = seats.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      [seats[i], seats[j]] = [seats[j], seats[i]];
    }
    out.seats = seats.length;
    // one simple person: legs, torso, head, hair, two arms
    const parts = [];
    const add = (g, id, m) => {
      g = g.toNonIndexed();
      if (m) g.applyMatrix4(m);
      parts.push([g, id]);
    };
    const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
    add(new THREE.CylinderGeometry(0.13, 0.1, 0.85, 5, 1, true), 4, T(0, 0.42, 0));
    add(new THREE.CylinderGeometry(0.21, 0.15, 0.58, 6, 1, true), 0, new THREE.Matrix4().makeScale(1, 1, 0.68).setPosition(0, 1.12, 0));
    add(new THREE.SphereGeometry(0.21, 6, 2, 0, 6.3, 0, 1.6), 0, new THREE.Matrix4().makeScale(1, 0.35, 0.68).setPosition(0, 1.41, 0));
    add(new THREE.SphereGeometry(0.105, 6, 4), 1, new THREE.Matrix4().makeScale(0.85, 1.12, 0.95).setPosition(0, 1.62, 0));
    add(new THREE.SphereGeometry(0.115, 6, 3, 0, 6.3, 0, 1.9), 2, new THREE.Matrix4().makeScale(0.92, 1.05, 0.95).setPosition(0, 1.655, -0.025));
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.045, 0.036, 0.62, 4, 1, true), s > 0 ? 3 : 5, T(s * 0.22, 1.1, 0));
    const N = parts.reduce((a, [g]) => a + g.attributes.position.count, 0);
    const P = new Float32Array(N * 3);
    const No = new Float32Array(N * 3);
    const Id = new Float32Array(N);
    let o = 0;
    for (const [g, id] of parts) {
      P.set(g.attributes.position.array, o * 3);
      No.set(g.attributes.normal.array, o * 3);
      Id.fill(id, o, o + g.attributes.position.count);
      o += g.attributes.position.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(No, 3));
    geo.setAttribute('part', new THREE.BufferAttribute(Id, 1));
    const shirts = [C.main, C.main, C.main, C.main, C.second, C.second, '#dfe2e6', '#c9ccd2', '#5b6470', '#2b2f38', '#7d2230', '#3f6a8a', '#8d8a86'];
    const skins = ['#e3b594', '#d09a74', '#a86f4c', '#7a4c33', '#eec7a8', '#5c3826'];
    const hairs = ['#1c1410', '#3a2417', '#6b4627', '#a88350', '#14110f', '#8a8a88'];
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), seats.length);
    const a1 = new Float32Array(seats.length * 3);
    const a2 = new Float32Array(seats.length * 3);
    const a3 = new Float32Array(seats.length * 4);
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const col = new THREE.Color();
    seats.forEach(([x, y, z, ry], i) => {
      const s = 0.92 + r() * 0.16;
      Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry + (r() - 0.5) * 0.5);
      M.compose(new THREE.Vector3(x, y, z), Q, new THREE.Vector3(s, s, s));
      im.setMatrixAt(i, M);
      im.setColorAt(i, col.set(shirts[(r() * shirts.length) | 0]));
      col.set(skins[(r() * skins.length) | 0]).toArray(a1, i * 3);
      col.set(hairs[(r() * hairs.length) | 0]).toArray(a2, i * 3);
      a3.set([r() * 6.28, 0.7 + r() * 0.7, r(), r()], i * 4);
    });
    geo.setAttribute('iSkin', new THREE.InstancedBufferAttribute(a1, 3));
    geo.setAttribute('iHair', new THREE.InstancedBufferAttribute(a2, 3));
    geo.setAttribute('iR', new THREE.InstancedBufferAttribute(a3, 4));
    im.material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, out.crowd);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float part; attribute vec3 iSkin, iHair; attribute vec4 iR; uniform float uT, uCheer; varying vec3 vP;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = position; float ch = clamp(uCheer * 1.6 - iR.z * 0.6, 0.0, 1.0); float up = step(iR.w, 0.72) * ch; 
          if (part > 2.5 && part < 3.5 || part > 4.5) { float sd = part < 3.5 ? 1.0 : -1.0; vec3 q = transformed - vec3(sd * 0.21, 1.38, 0.0); float a = mix(0.10 + 0.9 * iR.w * step(0.5, iR.z), 2.75 + 0.25 * sin(uT * 9.0 * iR.y + iR.x), up); float b = sd * 0.18; float c1 = cos(a), s1 = sin(a); q.yz = vec2(c1 * q.y + s1 * q.z, -s1 * q.y + c1 * q.z); q.x += sd * abs(q.y) * 0.22; q.z = abs(q.z) * (a < 1.8 ? 1.0 : 0.6); transformed = q + vec3(sd * 0.21, 1.38, 0.0); }
          float hop = abs(sin(uT * 7.0 * iR.y + iR.x)) * 0.16 * up; transformed.y += hop; transformed.x += sin(uT * 0.9 * iR.y + iR.x) * 0.025 * smoothstep(0.4, 1.4, position.y);
          vP = part < 0.5 ? vec3(1.0) : part < 1.5 ? iSkin : part < 2.5 ? iHair : part < 3.5 ? iSkin : part < 4.5 ? vec3(0.05, 0.06, 0.09) : iSkin; vP = part > 0.5 ? vP / max(instanceColor, vec3(0.02)) : vP;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vP * 0.42;');
    };
    im.frustumCulled = false;
    bg(im);
    out.people = im;
    // walls, roof, lamps
    const wall = new THREE.MeshLambertMaterial({ color: '#0d1016', side: THREE.BackSide });
    const hall = new THREE.Mesh(new THREE.BoxGeometry(66, 22, 74), wall);
    hall.position.y = 10.9;
    bg(hall);
    const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 7.1, 7.4) });
    const truss = new THREE.MeshLambertMaterial({ color: '#1d222b' });
    out.roof = []; // out of the way when the camera looks straight down
    const roof = (m) => {
      bg(m);
      out.roof.push(m);
    };
    for (const x of [-9, -3, 3, 9]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.35, 44), truss);
      b.position.set(x, 14.6, 0);
      roof(b);
      for (const z of [-15, -7.5, 0, 7.5, 15]) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.9), lamp);
        m.position.set(x, 14.2, z);
        roof(m);
      }
    }
    for (const z of [-18, -9, 0, 9, 18]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(44, 0.3, 0.2), truss);
      b.position.set(0, 15, z);
      roof(b);
    }
  }
  return out;
}

/* A ball with real panels: each of six faces is three strips, turned a quarter from its neighbours. */
export function makeBall() {
  const face = (cols) => {
    const c = cv(384, 384);
    const g = c.getContext('2d');
    const b = cv(384, 384);
    const h = b.getContext('2d');
    h.fillStyle = '#fff';
    h.fillRect(0, 0, 384, 384);
    cols.forEach((k, i) => {
      g.fillStyle = k;
      g.fillRect(0, i * 128, 384, 128);
    });
    g.strokeStyle = 'rgba(20,20,26,.5)';
    g.lineWidth = 4;
    h.strokeStyle = '#000';
    h.lineWidth = 8;
    for (const x of [g, h]) for (let i = 0; i < 3; i++) x.strokeRect(0, i * 128, 384, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return new THREE.MeshPhysicalMaterial({ map: t, bumpMap: new THREE.CanvasTexture(b), bumpScale: 1.2, roughness: 0.52, clearcoat: 0.15, clearcoatRoughness: 0.5 });
  };
  const W = '#f4f3ee';
  const R = '#c91f30';
  const N = '#1c3a86';
  const g = new THREE.BoxGeometry(1, 1, 1, 14, 14, 14);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(2);
    const { x, y, z } = v;
    v.set(
      x * Math.sqrt(1 - (y * y) / 2 - (z * z) / 2 + (y * y * z * z) / 3),
      y * Math.sqrt(1 - (z * z) / 2 - (x * x) / 2 + (z * z * x * x) / 3),
      z * Math.sqrt(1 - (x * x) / 2 - (y * y) / 2 + (x * x * y * y) / 3),
    )
      .normalize()
      .multiplyScalar(0.105);
    p.setXYZ(i, v.x, v.y, v.z);
    g.attributes.normal.setXYZ(i, v.x / 0.105, v.y / 0.105, v.z / 0.105);
  }
  const per = p.count / 6;
  for (let f = 2; f < 4; f++)
    for (let i = 0; i < per; i++) {
      const k = Math.round(f * per + i);
      const a = uv.getX(k);
      uv.setXY(k, uv.getY(k), a);
    }
  for (let f = 0; f < 2; f++)
    for (let i = 0; i < per; i++) {
      const k = Math.round(f * per + i);
      const a = uv.getX(k);
      uv.setXY(k, uv.getY(k), a);
    }
  for (let f = 2; f < 4; f++)
    for (let i = 0; i < per; i++) {
      const k = Math.round(f * per + i);
      const a = uv.getX(k);
      uv.setXY(k, uv.getY(k), a);
    }
  const m = new THREE.Mesh(g, [face([W, R, W]), face([W, R, W]), face([W, N, W]), face([W, N, W]), face([R, W, N]), face([N, W, R])]);
  m.castShadow = true;
  return m;
}
