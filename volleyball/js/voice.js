/*
 * The app's own radio voice. Kokoro-82M, an open voice model, runs inside the browser on this computer: no line and no name is sent anywhere.
 * The model is too big to come with the app, so the browser fetches it once (92 MB), checks it, and keeps it. Making a line takes about as long
 * as saying it, or longer on a slow computer, so lines are made ahead of time and kept too.
 *   VB.voice.has()                       the model is here
 *   VB.voice.fetch(told), .take(file)    get it, from the internet or from a file
 *   VB.voice.want(who, lines, level)     make these, in this order. A line is { text, kind }. level: 0 somebody waits, 1 soon, 2 in the background
 *   VB.voice.play(line, done)            say it now. Gives a stop function, or null when the line is not made yet
 *   VB.voice.secs(text)                  how long it is, or will be about
 */
(function () {
  const VB = window.VB;
  const MODEL = {
    url: 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/onnx/model_quantized.onnx',
    size: 92361116, sha: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478', name: 'model_quantized.onnx',
  };
  const VOICES = [['am_michael', 'Michael (man)'], ['am_onyx', 'Onyx (man, deep)'], ['am_fenrir', 'Fenrir (man, lively)'], ['af_heart', 'Heart (woman)'], ['af_bella', 'Bella (woman)']].map(([id, name]) => ({ id, name }));
  const HZ = 24000;
  const KEEP = 4000; // lines kept on this computer, about 60 KB each
  const heard = new Set();
  const tell = () => heard.forEach((fn) => fn());

  /* ---------- what is kept, apart from the matches so that no backup carries it ---------- */
  let db = null;
  const req = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const opened = (async () => {
    try {
      const o = indexedDB.open('side-out-voice', 1);
      o.onupgradeneeded = () => { o.result.createObjectStore('model'); o.result.createObjectStore('lines').createIndex('at', 'at'); };
      db = await req(o);
      here = !!(await req(db.transaction('model').objectStore('model').count(MODEL.sha)));
    } catch (e) { db = null; }
    tell();
  })();
  const box = (name, mode) => db.transaction(name, mode).objectStore(name);

  let here = false;
  let getting = null; // { part } while it is being fetched
  let model = null; // the bytes, when they could not be kept
  const has = () => here;

  async function check(bytes) {
    if (bytes.byteLength !== MODEL.size) throw new Error('size');
    if (window.crypto && crypto.subtle) {
      const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((x) => x.toString(16).padStart(2, '0')).join('');
      if (sum !== MODEL.sha) throw new Error('sum');
    }
  }
  async function settle(bytes) {
    await check(bytes);
    try { await req(box('model', 'readwrite').put(new Blob([bytes]), MODEL.sha)); } catch (e) { model = bytes; } // no room: it works until the page is closed
    here = true;
    broken = '';
    tell();
    pump();
  }
  let stopGetting = null;
  async function fetchModel(told) {
    if (getting) return;
    const ctl = new AbortController();
    stopGetting = () => ctl.abort();
    getting = { part: 0 };
    tell();
    try {
      const r = await fetch(MODEL.url, { signal: ctl.signal, referrerPolicy: 'no-referrer', credentials: 'omit' });
      if (!r.ok || !r.body) throw new Error('refused');
      const into = new Uint8Array(MODEL.size);
      let n = 0;
      for (const from = r.body.getReader(); ;) {
        const { done, value } = await from.read();
        if (done) break;
        if (n + value.length > MODEL.size) throw new Error('size');
        into.set(value, n);
        n += value.length;
        getting.part = n / MODEL.size;
        if (told) told(getting.part);
      }
      if (n !== MODEL.size) throw new Error('size');
      await settle(into.buffer);
    } finally { getting = null; stopGetting = null; tell(); }
  }
  const take = async (file) => { if (file.size !== MODEL.size) throw new Error('size'); await settle(await file.arrayBuffer()); };
  async function forget() {
    rest(); model = null; here = false; made.clear(); kept.clear(); bad.clear();
    if (db) { await req(box('model', 'readwrite').clear()); await req(box('lines', 'readwrite').clear()); }
    tell();
  }

  /* ---------- the parts that come with the app, read only when the voice is used ---------- */
  let parts = null;
  const script = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.append(s); });
  async function unpack(b64) {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
  }
  function wide(h) { // half precision to a plain number
    const e = (h >> 10) & 31;
    const f = h & 1023;
    return (h & 32768 ? -1 : 1) * (e === 0 ? f * 2 ** -24 : e === 31 ? NaN : (1 + f / 1024) * 2 ** (e - 15));
  }
  const load = () => (parts = parts || (async () => {
    await Promise.all(['words', 'styles', 'engine'].map((x) => script(`js/voice/${x}.js`)));
    const V = window.VB_VOICE;
    const text = async (b) => new TextDecoder().decode(await unpack(b));
    const [words, rules, wasm] = await Promise.all([text(V.words), text(V.rules), unpack(V.wasm)]);
    const styles = {};
    for (const [k, b] of Object.entries(V.styles)) { const raw = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); styles[k] = Float32Array.from(new Uint16Array(raw.buffer), wide); }
    const out = { speech: VB.speech.open(words, rules), wasm, styles, letters: V.letters, long: V.long, code: V.ort, glue: V.glue };
    window.VB_VOICE = null; // the packed copies are not needed again
    return out;
  })().catch((e) => { parts = null; throw e; }));

  /* ---------- making lines ---------- */
  const WORK = `
;let s;
onmessage = async ({ data: d }) => {
  try {
    if (d.model) {
      ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = d.wasm;
      ort.env.wasm.wasmPaths = { mjs: URL.createObjectURL(new Blob([d.glue], { type: 'text/javascript' })) };
      s = await ort.InferenceSession.create(d.model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      postMessage({ up: true });
      return;
    }
    const r = await s.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(d.ids, BigInt), [1, d.ids.length]), style: new ort.Tensor('float32', d.style, [1, 256]), speed: new ort.Tensor('float32', Float32Array.of(d.speed), [1]) });
    const x = Float32Array.from(r[s.outputNames[0]].data);
    postMessage({ x }, [x.buffer]);
  } catch (e) { postMessage({ bad: String((e && e.message) || e) }); }
};`;
  const cfg = () => { const c = (VB.store.kv && VB.store.kv.radio) || {}; const id = String(c.name || '').replace(/^own:/, ''); return { voice: VOICES.some((v) => v.id === id) ? id : VOICES[0].id, speed: { 1.1: 1, 1.3: 1.12, 1.5: 1.25 }[c.speed] || 1.12 }; };
  // The stop at the end gives a line its tune: up for a call in the middle of a rally, strong for its ending, down for the score.
  const written = ({ text, kind }) => { const t = text.trim().replace(/[\s,.;:]+$/, ''); return /[!?]$/.test(t) ? t : t + (kind === 'end' ? '!' : ['score', 'serve', 'name'].includes(kind) ? '.' : ','); };
  /* A line is made sentence by sentence, and a score apart from the team that leads: those come back all the time, in every match. */
  const pieces = (line) => written(line).split(/(?<=[.!?])(?<!\bSt\.)(?<!\b[A-Z]\.) (?=[A-Z0-9])/).flatMap((x) => { const m = x.match(/^(\d+–\d+), (.+)$/); return m ? [m[1] + ',', m[2]] : [x]; });
  const keyOf = (piece, c = cfg()) => `${MODEL.sha.slice(0, 6)}|${c.voice}|${c.speed}|${piece}`;
  const keysOf = (line, c = cfg()) => pieces(line).map((x) => keyOf(x, c));
  const made = new Map(); // key -> { x: Int16Array, secs, buf }
  const asked = new Map(); // key -> what is being made or looked up
  const bad = new Set(); // what cannot be made
  const kept = new Set(); // what is known to be on this computer, though maybe not in memory
  const lists = new Map(); // who -> { lines, level }
  let crew = [];
  let idle = 0;
  let broken = '';
  let cost = 0; // seconds to make one line here, lately

  const remember = (key, x) => { made.delete(key); made.set(key, { x, secs: x.length / HZ }); kept.add(key); if (made.size > 600) made.delete(made.keys().next().value); };
  /* Cut the silence before and after, and bring every line to the same loudness. */
  function tidy(x) {
    const step = 240;
    const loud = [];
    for (let i = 0; i + step <= x.length; i += step) { let e = 0; for (let j = i; j < i + step; j++) e += x[j] * x[j]; loud.push(Math.sqrt(e / step)); }
    const top = Math.max(...loud, 1e-6);
    const on = loud.map((v) => v > top * 0.025);
    const a = Math.max(0, on.indexOf(true) - 3) * step;
    const b = Math.min(x.length, (on.lastIndexOf(true) + 7) * step);
    const talk = loud.filter((v) => v > top * 0.2);
    let peak = 1e-6;
    for (let i = a; i < b; i++) peak = Math.max(peak, Math.abs(x[i]));
    const gain = Math.min(0.13 / Math.sqrt(talk.reduce((s, v) => s + v * v, 0) / Math.max(1, talk.length)), 0.95 / peak);
    const out = new Int16Array(Math.max(1, b - a));
    for (let i = a; i < b; i++) out[i - a] = Math.round(x[i] * gain * Math.min(1, (i - a) / 120, (b - i) / 480) * 32767);
    return out;
  }
  async function hire() {
    const P = await load();
    const bytes = model ? model.slice(0) : await (await req(box('model').get(MODEL.sha))).arrayBuffer();
    const url = URL.createObjectURL(new Blob([P.code, WORK], { type: 'text/javascript' }));
    const w = new Worker(url);
    const me = { ask: (m, move) => new Promise((ok, no) => { w.onmessage = ({ data }) => (data.bad ? no(new Error(data.bad)) : ok(data)); w.onerror = (e) => no(new Error(e.message || 'worker')); w.postMessage(m, move || []); }), end: () => { w.terminate(); URL.revokeObjectURL(url); }, busy: false };
    await me.ask({ model: bytes, wasm: P.wasm.slice(0), glue: P.glue }, [bytes]);
    return me;
  }
  // Each worker keeps one core busy and holds the model in memory (some 300 MB), so a small computer gets one.
  const hands = () => { const n = (navigator.deviceMemory || 8) >= 8 ? navigator.hardwareConcurrency || 2 : 1; return n >= 12 ? 3 : n >= 6 ? 2 : 1; };
  let hiring = 0;
  let epoch = 0;
  function rest() { epoch++; clearTimeout(idle); crew.forEach((w) => w.end()); crew = []; asked.clear(); }

  /* The next line somebody waits for: those who want it now first, then what is made in the background. */
  function nextLine() {
    const c = cfg();
    for (const level of [0, 1, 2]) for (const l of lists.values()) {
      if (l.level !== level) continue;
      // In the background it is enough that a line is kept. For somebody who waits it has to be in memory.
      for (const line of l.lines) for (const piece of pieces(line)) { const key = keyOf(piece, c); if (!made.has(key) && !asked.has(key) && !bad.has(key) && !(level === 2 && kept.has(key))) return { piece, key, c }; }
    }
    return null;
  }
  async function make(w, { piece, key, c }) {
    const P = await load();
    if (db) {
      const old = await req(box('lines').get(key)).catch(() => null);
      if (old) {
        if (Date.now() - old.at > 7 * 864e5) box('lines', 'readwrite').put({ ...old, at: Date.now() }, key); // still in use, so not the next to go
        learn(piece, (old.x.length / HZ) * c.speed);
        return remember(key, old.x);
      }
    }
    const said = P.speech.sounds(piece);
    const ids = [...said].map((ch) => P.letters[ch]).filter((n) => n !== undefined).slice(0, 500);
    if (ids.length < 2) { bad.add(key); return; }
    const row = Math.min(ids.length, P.long - 1) * 256;
    const t0 = performance.now();
    const { x } = await w.ask({ ids: [0, ...ids, 0], style: P.styles[c.voice].slice(row, row + 256), speed: c.speed });
    const took = (performance.now() - t0) / 1000;
    cost = cost ? cost * 0.8 + took * 0.2 : took;
    const out = tidy(x);
    learn(piece, (out.length / HZ) * c.speed);
    remember(key, out);
    if (db) box('lines', 'readwrite').put({ x: out, at: Date.now() }, key);
  }
  async function trim() { // the oldest lines go when there are too many
    if (!db) return;
    const s = box('lines', 'readwrite');
    let over = (await req(s.count())) - KEEP;
    if (over > 0) s.index('at').openCursor().onsuccess = (e) => { const at = e.target.result; if (at && over-- > 0) { at.delete(); at.continue(); } };
  }
  async function run(w) {
    const mine = epoch;
    w.busy = true;
    for (let job; mine === epoch && (job = nextLine());) {
      asked.set(job.key, true);
      try { await make(w, job); } catch (e) { if (mine === epoch) { bad.add(job.key); console.error('voice', e); } }
      if (mine !== epoch) return;
      asked.delete(job.key);
      tell();
    }
    w.busy = false;
    clearTimeout(idle);
    idle = setTimeout(() => { if (crew.every((x) => !x.busy)) { rest(); trim(); } }, 90000); // give the memory back
  }
  function pump() {
    if (!here || broken || !nextLine()) return;
    crew.filter((w) => !w.busy).forEach(run);
    if (crew.length + hiring >= hands()) return;
    const mine = epoch;
    hiring++;
    hire().then((w) => { hiring--; if (mine !== epoch) { w.end(); return pump(); } crew.push(w); run(w); pump(); }, (e) => { hiring--; if (!crew.length) { broken = String(e.message || e); console.error('voice', e); tell(); } });
  }
  opened.then(pump);
  function want(who, lines, level = 1) {
    if (lines && lines.length) lists.set(who, { lines, level }); else lists.delete(who);
    pump();
  }
  /* How much of a list is made: { done, all }. */
  function progress(lines) { const c = cfg(); const keys = new Set(lines.flatMap((l) => keysOf(l, c))); return { done: [...keys].filter((k) => made.has(k) || bad.has(k) || kept.has(k)).length, all: keys.size }; }
  const left = (n) => (cost * n) / Math.max(1, crew.length); // seconds, 0 when nothing was made yet
  async function look(lines) { await opened; if (!db) return; const c = cfg(); const s = box('lines'); await Promise.all([...new Set(lines.flatMap((l) => keysOf(l, c)))].map(async (k) => { if (await req(s.count(k))) kept.add(k); })); }

  /* ---------- how long a line takes ---------- */
  let per = 0.068; // seconds a letter at speed 1, learned as lines are made
  const GAP = 0.14; // between two sentences
  const sizes = new Map(); // words -> seconds at speed 1
  const bare = (piece) => piece.replace(/[,.!?]$/, '');
  const weight = (text) => 4 + text.replace(/\d/g, 'nnnn').replace(/[^\p{L}]/gu, '').length;
  function learn(piece, secs) { sizes.set(bare(piece), secs); per = per * 0.95 + (secs / weight(piece)) * 0.05; }
  const pause = (piece) => (/,$/.test(piece) ? 0 : GAP);
  const secs = (text) => { const { speed } = cfg(); return pieces({ text }).reduce((n, x, i, all) => n + (sizes.get(bare(x)) || per * weight(x)) / speed + (i < all.length - 1 ? pause(x) : 0), 0); };

  /* ---------- saying them ---------- */
  let ctx = null;
  let desk = null;
  /* A booth microphone: no rumble, a little nearness, held at one level so that it sits over the crowd. Gives the way in. */
  function booth(c) {
    const node = (type, f, gain, q) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; if (gain != null) n.gain.value = gain; if (q) n.Q.value = q; return n; };
    const press = c.createDynamicsCompressor();
    press.threshold.value = -20; press.knee.value = 8; press.ratio.value = 3.5; press.attack.value = 0.004; press.release.value = 0.14;
    const out = c.createGain();
    out.gain.value = 1;
    const way = [node('highpass', 85), node('peaking', 3200, 3, 0.9), press, out, c.destination];
    way.reduce((a, b) => a.connect(b));
    return way[0];
  }
  const LIFT = 1.05; // the ending of a rally: a touch higher and faster
  /* Lays a line down from a moment on. Gives its pieces and when it is over, or null when one is not made yet. */
  function lay(c, into, line, at) {
    const all = pieces(line).map((x) => ({ x, m: made.get(keyOf(x)) }));
    if (!all.every((p) => p.m)) return null;
    const rate = line.kind === 'end' ? LIFT : 1;
    let t = at;
    const srcs = all.map(({ x, m }) => {
      if (!m.buf) { m.buf = c.createBuffer(1, m.x.length, HZ); const ch = m.buf.getChannelData(0); for (let i = 0; i < m.x.length; i++) ch[i] = m.x[i] / 32768; }
      const src = c.createBufferSource();
      src.buffer = m.buf;
      src.playbackRate.value = rate;
      src.connect(into);
      src.start(t);
      t += m.secs / rate + pause(x);
      return src;
    });
    return { srcs, end: t };
  }
  const level = (c, line, into) => { const g = c.createGain(); g.gain.value = line.kind === 'end' ? 1.2 : 1; g.connect(into); return g; };
  /* Lines at their times as one piece of sound, the way they are heard: for checking. lines: [{ text, kind, at }], all of them made. */
  async function record(lines, long) {
    const c = new OfflineAudioContext(1, Math.ceil(long * HZ), HZ);
    const into = booth(c);
    for (const l of lines) lay(c, level(c, l, into), l, l.at);
    return (await c.startRendering()).getChannelData(0);
  }
  const ready = (line) => keysOf(line).every((k) => made.has(k));
  const failed = (line) => !!broken || keysOf(line).some((k) => bad.has(k));
  function play(line, done) {
    if (!ready(line)) return null;
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); desk = booth(ctx); }
    if (ctx.state === 'suspended') ctx.resume();
    const g = level(ctx, line, desk);
    const now = ctx.currentTime;
    const { srcs, end } = lay(ctx, g, line, now);
    let over = false;
    const finish = () => { if (over) return; over = true; clearTimeout(late); done(); };
    const late = setTimeout(finish, (end - now + 1.5) * 1000); // a browser that keeps sound switched off never says that it is done
    srcs[srcs.length - 1].onended = finish;
    return () => { if (over) return; g.gain.setTargetAtTime(0, ctx.currentTime, 0.015); srcs.forEach((x) => x.stop(ctx.currentTime + 0.08)); };
  }

  VB.voice = { MODEL, VOICES, opened, has, get getting() { return getting; }, get broken() { return broken; }, fetch: fetchModel, stop: () => stopGetting && stopGetting(), take, forget, want, look, progress, left, ready, failed, play, record, secs, heard, written, pieces, rest };
})();
