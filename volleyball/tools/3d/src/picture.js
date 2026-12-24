/*
 * The picture. Order: blurred stands, a mirrored view for the floor, the court, corner shading from depth,
 * how fast every player is moving on screen, then lens (focus and shutter blur), glow and film tone.
 */
import * as THREE from 'three';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/* quality steps: pixel ratio, mirror size, second shadow, corner shading, shutter blur, focus blur */
export const QL = [
  [2, 0.6, 1, 1, 1, 1],
  [1.5, 0.5, 1, 1, 1, 0],
  [1, 0.4, 1, 1, 0, 0],
  [0.8, 0, 0, 0, 0, 0],
];
const VS = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.9999,1.0); }';

export function makePicture(r, scene, arena, cam) {
  const rt = (o) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, ...o });
  const mip = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
  const bgRT = rt(mip);
  const refRT = rt(mip);
  const mainRT = rt({ samples: 4, ...mip });
  mainRT.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const aoRT = rt({ depthBuffer: false });
  const velRT = rt();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const qs = new THREE.Scene();
  qs.add(quad);
  const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const back = new THREE.Mesh(
    quad.geometry,
    new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { t: { value: bgRT.texture }, b: { value: 1.6 } },
      vertexShader: VS,
      fragmentShader:
        'varying vec2 u; uniform sampler2D t; uniform float b; void main(){ vec2 p=exp2(b)/vec2(textureSize(t,0))*0.75; vec3 c=vec3(0.0); float w=0.0; for(int i=0;i<13;i++){ float a=float(i)*2.39996; float r=sqrt(float(i)/12.0); vec3 s=textureLod(t,u+vec2(cos(a),sin(a))*r*p*1.7,b).rgb; float k=1.0+min(3.0,dot(s,vec3(0.33))); c+=s*k; w+=k; } gl_FragColor=vec4(c/w,1.0); }',
    }),
  );
  back.frustumCulled = false;
  back.renderOrder = -10;
  scene.add(back);

  /* corner shading: how closed in is each point by what stands near it? */
  const ao = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: { d: { value: mainRT.depthTexture }, ip: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, k: { value: 1 } },
    vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform sampler2D d; uniform mat4 ip; uniform vec2 res; uniform float k;
    vec3 P(vec2 q){ vec4 p=ip*vec4(vec3(q,textureLod(d,q,0.0).r)*2.0-1.0,1.0); return p.xyz/p.w; }
    void main(){ float z=textureLod(d,u,0.0).r; if(z>=0.99999){ gl_FragColor=vec4(1.0,200.0,0.0,1.0); return; } vec3 p=P(u); vec2 e=1.0/res; vec3 a=P(u+vec2(e.x,0.0))-p, b=p-P(u-vec2(e.x,0.0)), c=P(u+vec2(0.0,e.y))-p, f=p-P(u-vec2(0.0,e.y));
      vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b, abs(c.z)<abs(f.z)?c:f)); vec2 tq=mod(floor(gl_FragCoord.xy),4.0); float g=fract((tq.x*5.0+tq.y*7.0+4.0*mod(tq.x*tq.y,4.0))/16.0+tq.x*0.25); float R=0.42; float s=min(0.22,R*k/-p.z); float o=0.0;
      for(int i=0;i<14;i++){ float h=(float(i)+0.5)/14.0; float t=(float(i)+g)*2.39996; vec2 q=u+vec2(cos(t),sin(t)*res.x/res.y)*s*h*h; vec3 v=P(q)-p; float l=dot(v,v); float w=max(0.0,1.0-l/(R*R)); o+=w*w*max(0.0,dot(v,n)-0.012+p.z*0.0016)/(sqrt(l)+0.02); }
      gl_FragColor=vec4(clamp(1.0-o/14.0*2.5,0.0,1.0),-p.z,0.0,1.0); }`,
  });

  /* screen speed of every player and the ball, half a frame's worth */
  const vel = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { prev: { value: null }, pm: { value: new THREE.Matrix4() }, pvp: { value: new THREE.Matrix4() } },
    vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    uniform highp sampler2D prev; uniform mat4 pm, pvp; varying vec4 a, b;
    mat4 pb(const in float i){ int size=textureSize(prev,0).x; int j=int(i)*4; int x=j%size; int y=j/size; return mat4(texelFetch(prev,ivec2(x,y),0),texelFetch(prev,ivec2(x+1,y),0),texelFetch(prev,ivec2(x+2,y),0),texelFetch(prev,ivec2(x+3,y),0)); }
    void main(){ vec4 p=vec4(position,1.0); vec4 q=p;
    #ifdef USE_SKINNING
      vec4 s=vec4(0.0), t=vec4(0.0); s+=getBoneMatrix(skinIndex.x)*p*skinWeight.x; s+=getBoneMatrix(skinIndex.y)*p*skinWeight.y; s+=getBoneMatrix(skinIndex.z)*p*skinWeight.z; s+=getBoneMatrix(skinIndex.w)*p*skinWeight.w; t+=pb(skinIndex.x)*p*skinWeight.x; t+=pb(skinIndex.y)*p*skinWeight.y; t+=pb(skinIndex.z)*p*skinWeight.z; t+=pb(skinIndex.w)*p*skinWeight.w; p=vec4(s.xyz,1.0); q=vec4(t.xyz,1.0);
    #else
      p=modelMatrix*p; q=pm*q;
    #endif
      a=projectionMatrix*viewMatrix*p; b=pvp*q; gl_Position=a; }`,
    fragmentShader: 'varying vec4 a, b; void main(){ gl_FragColor=vec4((a.xy/a.w-b.xy/b.w)*0.5,0.0,1.0); }',
  });
  vel.onBeforeRender = (_r, _s, _c, _g, o) => {
    const sk = o.skeleton;
    vel.uniforms.prev.value = sk ? sk.prevTexture : null;
    if (!sk) vel.uniforms.pm.value.copy(o.userData.prevMatrix || o.matrixWorld);
    vel.uniformsNeedUpdate = true;
  };
  const LAYER = 3;
  const pvp = new THREE.Matrix4();
  const saveSk = (sk) => {
    if (!sk.prevTexture) {
      const n = Math.max(4, Math.ceil(Math.sqrt(sk.bones.length * 4) / 4) * 4);
      sk.prevTexture = new THREE.DataTexture(new Float32Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.FloatType);
    }
    sk.prevTexture.image.data.set(sk.boneMatrices.subarray(0, Math.min(sk.boneMatrices.length, sk.prevTexture.image.data.length)));
    sk.prevTexture.needsUpdate = true;
  };

  const post = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: {
      t: { value: mainRT.texture },
      tA: { value: aoRT.texture },
      tV: { value: velRT.texture },
      tD: { value: mainRT.depthTexture },
      n: { value: 0 },
      uA: { value: 0 },
      uM: { value: 0 },
      uF: { value: 0 },
      foc: { value: 8 },
      ivp: { value: new THREE.Matrix4() },
      pvp: { value: pvp },
      nf: { value: new THREE.Vector2() },
      res: { value: new THREE.Vector2(1, 1) },
      uX: { value: 1 },
    },
    vertexShader: VS,
    fragmentShader: `varying vec2 u; uniform sampler2D t,tA,tV,tD; uniform float n,uA,uM,uF,foc,uX; uniform mat4 ivp,pvp; uniform vec2 nf,res;
    float lin(vec2 q){ float z=textureLod(tD,q,0.0).r*2.0-1.0; return 2.0*nf.x*nf.y/(nf.y+nf.x-z*(nf.y-nf.x)); }
    float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    vec2 V(vec2 q){ vec4 v=textureLod(tV,q,0.0); if(v.a>0.5) return v.xy; vec4 w=ivp*vec4(q*2.0-1.0,textureLod(tD,q,0.0).r*2.0-1.0,1.0); vec4 p=pvp*vec4(w.xyz/w.w,1.0); return (q*2.0-1.0-p.xy/p.w)*0.5; }
    float coc(float z){ return clamp((abs(1.0/z-1.0/foc)-0.13)*uF,0.0,0.012); }
    void main(){ vec3 c=textureLod(t,u,0.0).rgb; float g0=hash(gl_FragCoord.xy+n); float g1=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); float asp=res.x/res.y;
      if(uF>0.0){ float z=lin(u); float m=coc(z); if(m>0.0007){ vec3 s=c; float w=1.0; float ld=clamp(log2(m*res.y*0.36),0.0,3.5); for(int i=0;i<20;i++){ float a=(float(i)+g1)*2.39996; float r=sqrt((float(i)+0.5)/20.0)*m; vec2 q=u+vec2(cos(a),sin(a)*asp)*r; float zq=lin(q); float k=zq>z-0.35?1.0:clamp(coc(zq)/m,0.0,1.0); s+=textureLod(t,q,ld).rgb*k; w+=k; } c=mix(c,s/w,smoothstep(0.0007,0.0016,m)); } }
      if(uM>0.0){ vec2 v=V(u); float l=dot(v*vec2(asp,1.0),v*vec2(asp,1.0)); for(int i=0;i<8;i++){ float a=(float(i)+g0)*0.7854; vec2 q=V(u+vec2(cos(a)/asp,sin(a))*(i<4?0.006:0.014)); float k=dot(q*vec2(asp,1.0),q*vec2(asp,1.0)); if(k>l*1.3+1e-6){ l=k; v=q; } } v*=uM; float mv=length(v*res); if(mv>1.0){ float soft=uF>0.0?coc(lin(u)):0.0; float ld=clamp(log2(max(soft*res.y*0.9,1.0)),0.0,4.0); vec3 s=vec3(0.0); for(int i=0;i<9;i++) s+=textureLod(t,u+v*((float(i)+g0)/9.0-0.5),ld).rgb; c=mix(c,s/9.0,0.95*smoothstep(1.0,3.0+soft*res.y*2.0,mv)); } }
      if(uA>0.0){ float z=lin(u); vec2 e=1.0/vec2(textureSize(tA,0)); float o=0.0,w=0.0; for(int y=-2;y<=1;y++) for(int x=-2;x<=1;x++){ vec2 s=textureLod(tA,u+(vec2(x,y)+0.5)*e,0.0).rg; float k=exp(-abs(s.g-z)/(0.05+z*0.01)); o+=s.r*k; w+=k; } if(w>0.001){ o=mix(1.0,o/w,uA); c*=mix(vec3(o*o*0.25+o*0.75),vec3(1.0),vec3(o)+vec3(0.10,0.04,0.0)*(1.0-o)); } }
      vec3 g=vec3(0.0); g+=max(textureLod(t,u,3.0).rgb-1.0,0.0)*0.35; g+=max(textureLod(t,u,4.5).rgb-0.9,0.0)*0.35; g+=max(textureLod(t,u,6.0).rgb-0.8,0.0)*0.3; c+=g*0.55; vec2 q=u-0.5; c*=1.0-dot(q,q)*0.6; c*=1.0+(g0-0.5)*0.03; gl_FragColor=vec4(c,1.0);
      #include <tonemapping_fragment>
      float lu=dot(gl_FragColor.rgb,vec3(0.2126,0.7152,0.0722)); gl_FragColor.rgb=max(mix(vec3(lu),gl_FragColor.rgb,1.24),0.0); gl_FragColor.rgb=pow(gl_FragColor.rgb,vec3(1.17))*1.07; gl_FragColor.rgb*=mix(vec3(0.97,0.99,1.04),vec3(1.02,1.0,0.97),smoothstep(0.05,0.7,lu));
      #include <colorspace_fragment>
    }`,
  });

  const mcam = new THREE.PerspectiveCamera();
  const plane = new THREE.Plane();
  const cp = new THREE.Vector4();
  const qv = new THREE.Vector4();
  const mirror = () => {
    mcam.position.set(cam.position.x, -cam.position.y, cam.position.z);
    const l = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).add(cam.position);
    l.y *= -1;
    mcam.up
      .set(0, 1, 0)
      .applyQuaternion(cam.quaternion)
      .reflect(new THREE.Vector3(0, 1, 0));
    mcam.lookAt(l);
    mcam.near = cam.near;
    mcam.far = cam.far;
    mcam.updateMatrixWorld();
    mcam.projectionMatrix.copy(cam.projectionMatrix);
    mcam.projectionMatrix.elements[8] *= -1; // a shifted lens shifts the other way in the mirror
    plane.set(new THREE.Vector3(0, 1, 0), 0.002).applyMatrix4(mcam.matrixWorldInverse.copy(mcam.matrixWorld).invert());
    cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const P = mcam.projectionMatrix;
    const e = P.elements;
    qv.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cp.multiplyScalar(2 / cp.dot(qv));
    e[2] = cp.x;
    e[6] = cp.y;
    e[10] = cp.z + 1;
    e[14] = cp.w;
    mcam.projectionMatrixInverse.copy(P).invert();
  };

  let q = 0;
  const out = { q: () => q, info: r.info };
  out.size = (W, H, quality, ratio) => {
    q = quality;
    const pr = ratio || Math.min(window.devicePixelRatio || 1, QL[q][0]);
    r.setPixelRatio(pr);
    r.setSize(W, H, false);
    const [w, h] = [Math.max(2, Math.round(W * pr)), Math.max(2, Math.round(H * pr))];
    mainRT.setSize(w, h);
    bgRT.setSize(Math.ceil(w / 2.5), Math.ceil(h / 2.5));
    const k = QL[q][1] || 0.1;
    refRT.setSize(Math.ceil(w * k), Math.ceil(h * k));
    aoRT.setSize(w >> 1 || 1, h >> 1 || 1);
    velRT.setSize(w >> 1 || 1, h >> 1 || 1);
    arena.uniforms.uRes.value.set(w, h);
    arena.uniforms.uRefl.value = QL[q][1] ? 1 : 0;
    post.uniforms.res.value.set(w, h);
    ao.uniforms.res.value.set(w >> 1, h >> 1);
    back.material.uniforms.b.value = clamp(Math.log2(w / 2.5 / 420), 0.2, 2.2);
    arena.fill.castShadow = !!QL[q][2];
  };
  /* bodies: what moves. before(): put everyone where they were a moment ago. now(): and where they are. shutter is the share of a frame the lens stays open. */
  out.draw = ({ bodies, ball, before, now, prevCam, shutter = 0, focus = 0, focusK = 0, hide = [], overlays = [], noise = 0 }) => {
    const mb = QL[q][4] && shutter > 0 && before;
    if (mb) {
      before();
      for (const b of bodies) {
        saveSk(b.skeleton);
        saveSk(b.tail.skeleton);
        b.tail.band.userData.prevMatrix = b.tail.band.matrixWorld.clone();
      }
      ball.updateMatrixWorld();
      ball.userData.prevMatrix = ball.matrixWorld.clone();
    }
    now();
    for (const m of hide) m.visible = false;
    const over = overlays.map((m) => m.visible);
    const vis = (on) =>
      overlays.forEach((m, i) => {
        m.visible = on && over[i];
      });
    r.info.reset();
    back.visible = false;
    r.setRenderTarget(bgRT);
    r.clear();
    r.render(arena.back, cam);
    r.shadowMap.needsUpdate = true;
    if (QL[q][1]) {
      mirror();
      arena.floor.visible = false;
      vis(false);
      r.setRenderTarget(refRT);
      r.clear();
      arena.people.count = (arena.seats * 0.4) | 0;
      r.render(arena.back, mcam);
      arena.people.count = arena.seats;
      r.autoClear = false;
      r.render(scene, mcam);
      r.autoClear = true;
      arena.floor.visible = true;
      vis(true);
      arena.uniforms.tRefl.value = refRT.texture;
    }
    back.visible = true;
    r.setRenderTarget(mainRT);
    r.clear();
    r.render(scene, cam);
    back.visible = false;
    const full = (m, target) => {
      quad.material = m;
      r.setRenderTarget(target);
      r.render(qs, qc);
    };
    if (QL[q][3]) {
      ao.uniforms.ip.value.copy(cam.projectionMatrixInverse);
      ao.uniforms.k.value = cam.projectionMatrix.elements[0] * 0.5;
      full(ao, aoRT);
    }
    if (mb) {
      const pc = prevCam || cam;
      pvp.copy(pc.projectionMatrix).multiply(pc.matrixWorldInverse);
      vel.uniforms.pvp.value.copy(pvp);
      post.uniforms.ivp.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
      const m = cam.layers.mask;
      cam.layers.set(LAYER);
      scene.overrideMaterial = vel;
      const env = scene.environment;
      scene.environment = null;
      const cc = r.getClearAlpha();
      r.setClearAlpha(0);
      r.setRenderTarget(velRT);
      r.clear();
      const su = r.shadowMap.enabled;
      r.shadowMap.enabled = false;
      r.render(scene, cam);
      r.shadowMap.enabled = su;
      r.setClearAlpha(cc);
      scene.overrideMaterial = null;
      scene.environment = env;
      cam.layers.mask = m;
    }
    const U = post.uniforms;
    U.n.value = noise;
    U.uA.value = QL[q][3] ? 0.95 : 0;
    U.uM.value = mb ? shutter : 0;
    U.uF.value = QL[q][5] ? focusK : 0;
    U.foc.value = Math.max(0.5, focus);
    U.nf.value.set(cam.near, cam.far);
    full(post, null);
    for (const m of hide) m.visible = true;
  };
  /*
   * Photo mode: one moment, drawn hundreds of times and averaged. Every pass moves the lens a little, the lamps a little
   * and lights the scene from one more direction, so shadows, the shade between bodies, the blur behind and the edges come
   * out of the light itself rather than out of tricks. pose(k): put everyone where they are, k from -0.5 to 0.5 of the time
   * the shutter is open. on(done): false to stop there. Leaves the result on the canvas.
   */
  out.photo = async ({ w, h, n, focus, lens, pose, hide = [], away = [], on }) => {
    const acc = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    const mean = new THREE.ShaderMaterial({
      depthWrite: false,
      depthTest: false,
      uniforms: { a: { value: null }, b: { value: mainRT.texture }, k: { value: 1 } },
      vertexShader: VS,
      // one very bright dot must not leave a speck in the average
      fragmentShader: 'varying vec2 u; uniform sampler2D a, b; uniform float k; void main(){ vec3 c=min(textureLod(b,u,0.0).rgb,vec3(14.0)); gl_FragColor=vec4(k>=1.0?c:mix(textureLod(a,u,0.0).rgb,c,k),1.0); }',
    });
    const copy = new THREE.ShaderMaterial({ depthWrite: false, depthTest: false, uniforms: { a: { value: null } }, vertexShader: VS, fragmentShader: 'varying vec2 u; uniform sampler2D a; void main(){ gl_FragColor=vec4(textureLod(a,u,0.0).rgb,1.0); }' });
    const full = (m, target) => {
      quad.material = m;
      r.setRenderTarget(target);
      r.render(qs, qc);
    };
    const { key, fill } = arena;
    const was = {
      q,
      samples: mainRT.samples,
      env: scene.environmentIntensity,
      key: [key.position.clone(), key.intensity, key.shadow.radius],
      fill: [fill.position.clone(), fill.intensity, fill.shadow.radius, fill.color.clone(), fill.shadow.camera.near, fill.shadow.camera.far],
      cam: [cam.position.clone(), cam.projectionMatrix.clone()],
      seen: away.map((m) => m.visible),
      blur: back.material.uniforms.b.value,
    };
    // evenly spread numbers that never line up with each other (Halton)
    const spot = (i, base) => {
      let [f, v] = [1, 0];
      for (let k = i; k > 0; k = Math.floor(k / base)) v += (f /= base) * (k % base);
      return v;
    };
    const size = (map, l) => {
      if (l.shadow.mapSize.x === map) return;
      l.shadow.mapSize.set(map, map);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    };
    const house = arena.back.children.filter((l) => l.isLight);
    const maps = [key.shadow.mapSize.x, fill.shadow.mapSize.x];
    const big = Math.min(4096, r.capabilities.maxTextureSize);
    const right = new THREE.Vector3();
    const up = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const bit = new Uint16Array(4);
    let done = 0;
    let at = 0;
    try {
      mainRT.samples = 0; // the averaging smooths every edge
      mainRT.dispose();
      out.size(w, h, 0, 1);
      bgRT.setSize(w, h);
      refRT.setSize(w, h);
      back.material.uniforms.b.value = -6;
      [size(big, key), size(2048, fill)];
      key.shadow.radius = fill.shadow.radius = 1;
      fill.castShadow = true;
      Object.assign(fill.shadow.camera, { near: 1, far: 40 });
      fill.shadow.camera.updateProjectionMatrix();
      scene.environmentIntensity = was.env * 0.36;
      key.intensity = was.key[1] * 1.22;
      arena.uniforms.uRefl.value = 1.55;
      house.forEach((l) => (l.intensity *= 0.62)); // the lamps are over the court, not the stands
      away.forEach((m) => (m.visible = false));
      hide.forEach((m) => (m.visible = false));
      right.setFromMatrixColumn(cam.matrixWorld, 0);
      up.setFromMatrixColumn(cam.matrixWorld, 1);
      for (let i = 1; i <= n; i++) {
        pose(spot(i, 5) - 0.5);
        // the lens: a point on its disc, still looking at the same spot at the focus distance
        const a = spot(i, 3) * Math.PI * 2;
        const d = Math.sqrt(spot(i, 2)) * lens;
        const [lx, ly] = [Math.cos(a) * d, Math.sin(a) * d];
        cam.position.copy(was.cam[0]).addScaledVector(right, lx).addScaledVector(up, ly);
        cam.projectionMatrix.copy(was.cam[1]);
        const e = cam.projectionMatrix.elements;
        e[8] += (-e[0] * lx) / focus + ((spot(i, 7) - 0.5) * 2) / w;
        e[9] += (-e[5] * ly) / focus + ((spot(i, 11) - 0.5) * 2) / h;
        cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
        cam.updateMatrixWorld();
        // the lamps overhead are metres long, not points
        key.position.copy(was.key[0]).add(dir.set((spot(i, 13) - 0.5) * 2.4, 0, (spot(i, 17) - 0.5) * 2.4));
        // and light comes off everything else: three times in four from somewhere above, else back up off the floor
        const [p, z] = [spot(i, 19) * Math.PI * 2, spot(i, 23)];
        const low = i % 4 === 0;
        const y = low ? -(0.25 + 0.7 * z) : 0.12 + 0.88 * Math.sqrt(z);
        const s = Math.sqrt(1 - y * y);
        fill.position.set(Math.cos(p) * s, y, Math.sin(p) * s).multiplyScalar(19);
        fill.color.set(low ? '#e2b98a' : '#f4f6ff');
        fill.intensity = low ? 0.95 : 1.75;
        r.info.reset();
        back.visible = false;
        r.setRenderTarget(bgRT);
        r.clear();
        r.render(arena.back, cam);
        r.shadowMap.needsUpdate = true;
        mirror();
        arena.floor.visible = false;
        r.setRenderTarget(refRT);
        r.clear();
        r.render(arena.back, mcam);
        r.autoClear = false;
        r.render(scene, mcam);
        r.autoClear = true;
        arena.floor.visible = true;
        arena.uniforms.tRefl.value = refRT.texture;
        back.visible = true;
        r.setRenderTarget(mainRT);
        r.clear();
        r.render(scene, cam);
        back.visible = false;
        mean.uniforms.a.value = acc[at].texture;
        mean.uniforms.k.value = 1 / i;
        at = 1 - at;
        full(mean, acc[at]);
        done = i;
        // wait for the graphics card, so the time left is right and the page stays alive
        r.readRenderTargetPixels(mainRT, 0, 0, 1, 1, bit);
        if ((await on(i, () => show(acc[at]))) === false) break;
      }
      show(acc[at]);
    } finally {
      cam.position.copy(was.cam[0]);
      cam.projectionMatrix.copy(was.cam[1]);
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      cam.updateMatrixWorld();
      scene.environmentIntensity = was.env;
      key.position.copy(was.key[0]);
      [key.intensity, key.shadow.radius] = was.key.slice(1);
      fill.position.copy(was.fill[0]);
      [fill.intensity, fill.shadow.radius] = was.fill.slice(1, 3);
      fill.color.copy(was.fill[3]);
      Object.assign(fill.shadow.camera, { near: was.fill[4], far: was.fill[5] });
      fill.shadow.camera.updateProjectionMatrix();
      [size(maps[0], key), size(maps[1], fill)];
      arena.uniforms.uRefl.value = 1;
      house.forEach((l) => (l.intensity /= 0.62));
      away.forEach((m, i) => (m.visible = was.seen[i]));
      hide.forEach((m) => (m.visible = true));
      mainRT.samples = was.samples;
      mainRT.dispose();
      for (const x of [...acc, mean, copy]) x.dispose();
      r.setRenderTarget(null);
    }
    return done;
    // through the lens glass and onto film, as the live picture does it
    function show(from) {
      copy.uniforms.a.value = from.texture;
      full(copy, mainRT);
      const U = post.uniforms;
      U.n.value = 0;
      U.uA.value = U.uM.value = U.uF.value = 0;
      full(post, null);
    }
  };
  out.track = (o) =>
    o.traverse((m) => {
      if (m.isMesh) m.layers.enable(LAYER);
    });
  return out;
}
