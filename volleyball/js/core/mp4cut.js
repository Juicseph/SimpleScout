/*
 * Cuts pieces out of an MP4 or MOV and joins them, without touching the picture or the sound: the frames are copied as they are, so
 * it takes seconds and loses nothing. A piece can only begin on a full frame of the film (a keyframe), so it may start a little early.
 *
 * The file is read in place. The result is a Blob made of slices of it, which the browser writes out without loading it all.
 */
(function (root) {
  const VB = (root.VB = root.VB || {});
  const no = (why) => Object.assign(new Error(why), { cannot: true });
  const text = (v, o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  const u64 = (v, o) => v.getUint32(o) * 4294967296 + v.getUint32(o + 4);

  /* ---- reading ---- */
  async function top(file) {
    const out = [];
    for (let at = 0; at + 8 <= file.size;) {
      const v = new DataView(await file.slice(at, at + 16).arrayBuffer());
      let [size, head] = [v.getUint32(0), 8];
      if (size === 1 && v.byteLength >= 16) [size, head] = [u64(v, 8), 16];
      if (size === 0) size = file.size - at;
      if (size < head) break;
      out.push({ type: text(v, 4), at, size, head });
      at += size;
    }
    return out;
  }
  // Boxes inside a box already in memory: { type, at, size, head } with places counted from the start of the view.
  function inside(v, from, to) {
    const out = [];
    for (let at = from; at + 8 <= to;) {
      let [size, head] = [v.getUint32(at), 8];
      if (size === 1) [size, head] = [u64(v, at + 8), 16];
      if (size === 0) size = to - at;
      if (size < head || at + size > to) break;
      out.push({ type: text(v, at + 4), at, size, head });
      at += size;
    }
    return out;
  }

  function track(v, trak, movie) {
    const kids = (b) => inside(v, b.at + b.head, b.at + b.size);
    const one = (list, type) => list.find((b) => b.type === type);
    const T = kids(trak);
    const mdia = one(T, 'mdia');
    const D = mdia ? kids(mdia) : [];
    const [mdhd, hdlr, minf, tkhd] = [one(D, 'mdhd'), one(D, 'hdlr'), one(D, 'minf'), one(T, 'tkhd')];
    if (!mdhd || !hdlr || !minf || !tkhd) return null;
    const kind = text(v, hdlr.at + hdlr.head + 8);
    if (kind !== 'vide' && kind !== 'soun') return null;
    const M = kids(minf);
    const stbl = one(M, 'stbl');
    const B = kids(stbl);
    const scale = v.getUint8(mdhd.at + mdhd.head) === 1 ? v.getUint32(mdhd.at + mdhd.head + 20) : v.getUint32(mdhd.at + mdhd.head + 12);
    const box = (type) => { const b = one(B, type); return b && { o: b.at + b.head + 4, v: v.getUint8(b.at + b.head) }; }; // past version and flags
    const [stts, ctts, stss, stsc, stsz, stco, co64] = ['stts', 'ctts', 'stss', 'stsc', 'stsz', 'stco', 'co64'].map(box);
    if (!stts || !stsc || !stsz || !(stco || co64)) throw no('This film keeps its frames in a way the app cannot read.');
    const n = v.getUint32(stsz.o + 4);
    const each = v.getUint32(stsz.o);
    if (n > 3e6) return { kind, raw: true }; // sound stored wave by wave
    const t = { kind, scale, n, trak, tkhd, mdhd, hdlr, minf, M, stbl, stsd: one(B, 'stsd'), size: new Uint32Array(n), at: new Float64Array(n), dts: new Float64Array(n + 1), late: new Int32Array(n), key: new Uint8Array(n), signed: !!ctts && ctts.v === 1 };
    for (let i = 0; i < n; i++) t.size[i] = each || v.getUint32(stsz.o + 8 + i * 4);
    for (let k = 0, i = 0, d = 0, m = v.getUint32(stts.o); k < m; k++) {
      const [c, step] = [v.getUint32(stts.o + 4 + k * 8), v.getUint32(stts.o + 8 + k * 8)];
      for (let j = 0; j < c && i < n; j++) { t.dts[i++] = d; d += step; t.dts[i] = d; }
    }
    if (ctts) for (let k = 0, i = 0, m = v.getUint32(ctts.o); k < m; k++) { const c = v.getUint32(ctts.o + 4 + k * 8); const off = v.getInt32(ctts.o + 8 + k * 8); for (let j = 0; j < c && i < n; j++) t.late[i++] = off; }
    if (stss) for (let k = 0, m = v.getUint32(stss.o); k < m; k++) { const i = v.getUint32(stss.o + 4 + k * 4) - 1; if (i < n) t.key[i] = 1; } else t.key.fill(1);
    // where each frame is in the file: chunks of so many frames, back to back
    const chunks = v.getUint32((stco || co64).o);
    const runs = v.getUint32(stsc.o);
    for (let k = 0, i = 0; k < runs; k++) {
      const [first, per] = [v.getUint32(stsc.o + 4 + k * 12) - 1, v.getUint32(stsc.o + 8 + k * 12)];
      const next = k + 1 < runs ? v.getUint32(stsc.o + 16 + k * 12) - 1 : chunks;
      for (let c = first; c < next && i < n; c++) {
        let at = stco ? v.getUint32(stco.o + 4 + c * 4) : u64(v, co64.o + 4 + c * 8);
        for (let j = 0; j < per && i < n; j++) { t.at[i] = at; at += t.size[i++]; }
      }
    }
    // An edit list says where on the film's clock the track starts.
    const edts = one(T, 'edts');
    const elst = edts && one(kids(edts), 'elst');
    let [wait, skip, real] = [0, 0, 0];
    if (elst) {
      const [o, long] = [elst.at + elst.head, v.getUint8(elst.at + elst.head) === 1];
      for (let k = 0, m = v.getUint32(o + 4); k < m; k++) {
        const e = o + 8 + k * (long ? 20 : 12);
        const [len, media] = long ? [u64(v, e), v.getInt32(e + 8) < 0 ? -1 : u64(v, e + 8)] : [v.getUint32(e), v.getInt32(e + 4)];
        if (media < 0) { if (!real) wait += len / movie; } else if (len || m === 1) { if (!real++) skip = media; }
      }
      if (real > 1) throw no('This film was put together from trimmed pieces, which the app cannot cut without re-making it.');
    }
    t.shift = wait - skip / scale; // film clock = frame time in seconds + shift
    t.sees = (i) => (t.dts[i] + t.late[i]) / scale + t.shift;
    return t;
  }

  async function open(file) {
    const boxes = await top(file);
    const moov = boxes.find((b) => b.type === 'moov');
    if (!moov) throw no(boxes.some((b) => b.type === 'moof' || b.type === 'ftyp') ? 'This MP4 has no index, so it cannot be cut.' : 'Only MP4 and MOV films can be cut without re-making them.');
    if (boxes.some((b) => b.type === 'moof')) throw no('This MP4 is in streaming pieces, which the app cannot cut without re-making it.');
    if (moov.size > 4e8) throw no('This film is too long to index here.');
    const buf = await file.slice(moov.at, moov.at + moov.size).arrayBuffer();
    const v = new DataView(buf);
    const kids = inside(v, moov.head, moov.size);
    const mvhd = kids.find((b) => b.type === 'mvhd');
    if (!mvhd) throw no('This film has a damaged index.');
    const movie = v.getUint8(mvhd.at + mvhd.head) === 1 ? v.getUint32(mvhd.at + mvhd.head + 20) : v.getUint32(mvhd.at + mvhd.head + 12);
    const tracks = kids.filter((b) => b.type === 'trak').map((b) => track(v, b, movie)).filter(Boolean);
    const video = tracks.find((t) => t.kind === 'vide' && !t.raw && t.n > 1);
    if (!video) throw no('No picture was found in this film.');
    const sound = tracks.find((t) => t.kind === 'soun') || null;
    const ftyp = boxes.find((b) => b.type === 'ftyp');
    return { file, buf, v, mvhd, movie, video, sound: sound && !sound.raw && sound.n ? sound : null, mute: !!sound && (sound.raw || !sound.n), ftyp: ftyp ? new Uint8Array(await file.slice(ftyp.at, ftyp.at + ftyp.size).arrayBuffer()) : null, seconds: video.sees(video.n - 1) };
  }

  /* ---- choosing ---- */
  /*
   * Does the picture truly start over at this keyframe? Some films mark frames that still lean on earlier ones, and a cut there shows
   * garbage. H.264 and HEVC say so in the frame itself; other kinds of picture have no such frames.
   */
  async function clean(film, i) {
    const { video: t, v } = film;
    const entry = t.stsd.at + t.stsd.head + 8;
    const kind = text(v, entry + 4);
    const [avc, hevc] = [/^avc/.test(kind), /^(hvc|hev)/.test(kind)];
    if (!avc && !hevc) return true;
    if (!film.known) film.known = new Map();
    if (film.known.has(i)) return film.known.get(i);
    const conf = inside(v, entry + 86, entry + v.getUint32(entry)).find((b) => b.type === (avc ? 'avcC' : 'hvcC'));
    const wide = conf ? (v.getUint8(conf.at + conf.head + (avc ? 4 : 21)) & 3) + 1 : 4; // bytes that hold a unit's length
    let ok = false;
    for (let at = t.at[i], end = at + t.size[i]; at + wide < end;) {
      const b = new DataView(await film.file.slice(at, at + wide + 1).arrayBuffer());
      let n = 0;
      for (let k = 0; k < wide; k++) n = n * 256 + b.getUint8(k);
      const unit = avc ? b.getUint8(wide) & 31 : (b.getUint8(wide) >> 1) & 63;
      if (avc ? unit >= 1 && unit <= 5 : unit < 32) { ok = avc ? unit === 5 : unit >= 16 && unit <= 20; break; }
      at += wide + n;
      if (!n) break;
    }
    film.known.set(i, ok);
    return ok;
  }
  const BACK = 12; // seconds a piece may start early before cutting is not worth it

  // The frames for [from, to] seconds of film: from the keyframe at or before it, to a place where no later frame is shown sooner.
  async function frames(film, from, to) {
    const t = film.video;
    const keys = [];
    for (let i = 0; i < t.n; i++) if (t.key[i]) { if (keys.length && t.sees(i) > from + 1e-4) break; keys.push(i); }
    let a = -1;
    while (keys.length && a < 0) { const i = keys.pop(); if (from - t.sees(i) > BACK) break; if (await clean(film, i)) a = i; }
    if (a < 0) throw no('This film has too few places where the picture starts over, so it cannot be cut without re-making it.');
    let b = a;
    let most = t.sees(a);
    for (let i = a; i < t.n; i++) {
      const s = t.sees(i);
      if (s >= to && s > most) break;
      b = i;
      most = Math.max(most, s);
    }
    const list = [];
    for (let i = a; i <= b; i++) if (i === a || t.sees(i) >= t.sees(a)) list.push(i); // frames shown before the keyframe lean on ones that are gone
    return list;
  }

  /* spans: [[from, to]] in seconds of film. Returns pieces that no longer overlap, as lists of frames. */
  async function choose(film, spans) {
    const out = [];
    for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
      const f = await frames(film, Math.max(0, from), to);
      const last = out[out.length - 1];
      if (last && f[0] <= last[last.length - 1]) { const end = last[last.length - 1]; last.push(...f.filter((i) => i > end)); } else if (f.length) out.push(f);
    }
    return out;
  }

  /* ---- writing ---- */
  const u32 = (...n) => { const b = new Uint8Array(n.length * 4); const v = new DataView(b.buffer); n.forEach((x, i) => v.setUint32(i * 4, x >>> 0)); return b; };
  const join = (parts) => { const b = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { b.set(p, o); o += p.length; } return b; };
  const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), Uint8Array.from([...type].map((c) => c.charCodeAt(0))), body]); };
  // [count, value] runs of a list
  function runs(list) { const out = []; for (const x of list) { const l = out[out.length - 1]; if (l && l[1] === x) l[0]++; else out.push([1, x]); } return out; }

  /*
   * Returns { blob, seconds, pieces: [[from, to]], sound }. Pieces are what was really kept. spans that touch are joined.
   */
  async function cut(film, spans) {
    const V = film.video;
    const S = film.sound;
    const segs = await choose(film, spans);
    if (!segs.length) throw no('There is nothing to keep.');
    const len = (t, list, k) => (k + 1 < list.length ? t.dts[list[k + 1]] : t.dts[list[k] + 1]) - t.dts[list[k]];
    const tracks = [{ t: V, idx: [], step: [], chunks: [] }, ...(S ? [{ t: S, idx: [], step: [], chunks: [] }] : [])];
    const pieces = [];
    let shown = 0; // seconds of picture so far
    let heard = 0;
    for (const f of segs) {
      const [vt, st] = tracks;
      const start = V.sees(f[0]);
      const steps = f.map((_, k) => len(V, f, k));
      const secs = steps.reduce((a, b) => a + b, 0) / V.scale;
      let sound = [];
      if (S) {
        // the sound that belongs under this piece, allowing for what the last one ran over
        const from = start + heard - shown;
        let lo = 0;
        let hi = S.n;
        while (lo < hi) { const m = (lo + hi) >> 1; if (S.sees(m) + (S.dts[m + 1] - S.dts[m]) / S.scale / 2 < from) lo = m + 1; else hi = m; }
        for (let i = lo, a = heard; i < S.n && a < shown + secs - 1e-6; i++) { sound.push(i); a += (S.dts[i + 1] - S.dts[i]) / S.scale; }
      }
      // half a second of picture, then the sound for it, as players like it
      for (let k = 0, q = 0, at = shown; k < f.length;) {
        const part = { track: vt, from: vt.idx.length, n: 0 };
        const stop = at + 0.5;
        while (k < f.length && at < stop) { vt.idx.push(f[k]); vt.step.push(steps[k]); at += steps[k] / V.scale; part.n++; k++; }
        vt.chunks.push(part);
        if (!st) continue;
        const bit = { track: st, from: st.idx.length, n: 0 };
        while (q < sound.length && (heard < at || k >= f.length)) { const i = sound[q++]; st.idx.push(i); st.step.push(S.dts[i + 1] - S.dts[i]); heard += (S.dts[i + 1] - S.dts[i]) / S.scale; bit.n++; }
        if (bit.n) st.chunks.push(bit);
        vt.chunks[vt.chunks.length - 1].then = bit.n ? bit : null;
      }
      pieces.push([start, start + secs]);
      shown += secs;
    }

    const src = new Uint8Array(film.buf);
    const copy = (b) => src.slice(b.at, b.at + b.size);
    // A header with its length changed. Long and short forms keep it in different places.
    const timed = (b, short, long, value) => { const c = copy(b); const v = new DataView(c.buffer); if (c[b.head] === 1) { v.setUint32(b.head + long, Math.floor(value / 4294967296)); v.setUint32(b.head + long + 4, value >>> 0); } else v.setUint32(b.head + short, value >>> 0); return c; };
    const all = Math.round(shown * film.movie);
    const lay = (tr, places) => {
      const { t, idx, step, chunks } = tr;
      const raw = step.reduce((a, b) => a + b, 0);
      const late = idx.map((i) => t.late[i]);
      const keys = idx.map((i, k) => (t.key[i] ? k + 1 : 0)).filter(Boolean);
      const [stts, ctts] = [runs(step), runs(late)];
      const per = runs(chunks.map((c) => c.n));
      let first = 1;
      const stsc = per.flatMap(([n, size]) => { const row = [first, size, 1]; first += n; return row; });
      const table = box('stbl', copy(t.stsd), box('stts', u32(0, stts.length, ...stts.flat())),
        ...(ctts.length > 1 || ctts[0][1] ? [box('ctts', u32(t.signed ? 0x01000000 : 0, ctts.length, ...ctts.flat()))] : []),
        ...(keys.length < idx.length ? [box('stss', u32(0, keys.length), numbers(keys))] : []),
        box('stsc', u32(0, per.length, ...stsc)), box('stsz', u32(0, 0, idx.length), numbers(idx.map((i) => t.size[i]))),
        box('co64', u32(0, chunks.length), numbers(places.flatMap((p) => [Math.floor(p / 4294967296), p % 4294967296]))));
      return box('trak', timed(t.tkhd, 20, 28, all), box('edts', box('elst', u32(0, 1, all, late[0], 0x00010000))),
        box('mdia', timed(t.mdhd, 16, 24, raw), copy(t.hdlr), box('minf', ...t.M.filter((b) => b.type !== 'stbl').map(copy), table)));
    };
    const index = (where) => box('moov', timed(film.mvhd, 16, 24, all), ...tracks.map((tr, i) => lay(tr, where[i])));

    // The chunks in file order: picture, its sound, picture. First laid out from zero to learn how long the index is.
    const order = tracks[0].chunks.flatMap((c) => (c.then ? [c, c.then] : [c]));
    let at = 0;
    for (const c of order) { c.at = at; for (let k = c.from; k < c.from + c.n; k++) at += c.track.t.size[c.track.idx[k]]; }
    const ftyp = film.ftyp || box('ftyp', Uint8Array.from([...'isom'].map((c) => c.charCodeAt(0))), u32(512), Uint8Array.from([...'isommp41'].map((c) => c.charCodeAt(0))));
    const base = ftyp.length + index(tracks.map((tr) => tr.chunks.map(() => 0))).length + 16;
    const head = join([ftyp, index(tracks.map((tr) => tr.chunks.map((c) => base + c.at))), u32(1), Uint8Array.from([...'mdat'].map((c) => c.charCodeAt(0))), u32(Math.floor((at + 16) / 4294967296), (at + 16) % 4294967296)]);
    // Neighbours in the old file are copied as one slice.
    const parts = [head];
    let [from, to] = [-1, -1];
    const flush = () => { if (to > from) parts.push(film.file.slice(from, to)); };
    for (const c of order) for (let k = c.from; k < c.from + c.n; k++) {
      const { t, idx } = c.track;
      const [p, n] = [t.at[idx[k]], t.size[idx[k]]];
      if (p !== to) { flush(); [from, to] = [p, p]; }
      to = p + n;
    }
    flush();
    return { blob: new Blob(parts, { type: 'video/mp4' }), seconds: shown, pieces, sound: !!S, mute: film.mute };
  }
  // Long lists, without spreading them into a call.
  const numbers = (list) => { const b = new Uint8Array(list.length * 4); const v = new DataView(b.buffer); for (let i = 0; i < list.length; i++) v.setUint32(i * 4, list[i]); return b; };

  /* ---- what a decoder needs to know ---- */
  const hex = (n, w = 2) => n.toString(16).padStart(w, '0');
  /*
   * { codec, description, codedWidth, codedHeight, turn } for the film's picture, as VideoDecoder wants it, or null for a kind of film
   * not handled here. turn: how far the picture is to be turned to stand upright, in quarter turns clockwise. Phones write it down instead
   * of turning the picture.
   */
  function config(film) {
    const { video: t, v } = film;
    const at = t.stsd.at + t.stsd.head + 8;
    const kind = text(v, at + 4);
    const [codedWidth, codedHeight] = [v.getUint16(at + 32), v.getUint16(at + 34)];
    const boxes = inside(v, at + 86, at + v.getUint32(at));
    const conf = (type) => { const b = boxes.find((x) => x.type === type); return b && new Uint8Array(film.buf.slice(b.at + b.head, b.at + b.size)); };
    let [codec, description] = [null, null];
    if (/^avc/.test(kind)) {
      const c = conf('avcC');
      if (c) [codec, description] = [`${kind}.${hex(c[1])}${hex(c[2])}${hex(c[3])}`, c];
    } else if (/^(hvc|hev)/.test(kind)) {
      const c = conf('hvcC');
      if (c) {
        let fits = 0; // the list of things it is compatible with is spelled backwards in the name
        for (let i = 0; i < 32; i++) if (c[2 + (i >> 3)] & (128 >> (i & 7))) fits += 2 ** i;
        const more = [...c.slice(6, 12)];
        while (more.length && !more[more.length - 1]) more.pop();
        [codec, description] = [[kind, `${['', 'A', 'B', 'C'][c[1] >> 6]}${c[1] & 31}`, fits.toString(16), `${c[1] & 32 ? 'H' : 'L'}${c[12]}`, ...more.map((x) => x.toString(16))].join('.'), c];
      }
    } else if (kind === 'vp09') {
      const c = conf('vpcC');
      if (c) codec = `vp09.${[c[4], c[5], c[6] >> 4].map((x) => String(x).padStart(2, '0')).join('.')}`;
    } else if (kind === 'av01') {
      const c = conf('av1C');
      if (c) codec = `av01.${c[1] >> 5}.${String(c[1] & 31).padStart(2, '0')}${c[2] & 128 ? 'H' : 'M'}.${c[2] & 64 ? '10' : '08'}`;
    }
    if (!codec) return null;
    const m = t.tkhd.at + t.tkhd.head + (v.getUint8(t.tkhd.at + t.tkhd.head) === 1 ? 52 : 40);
    const turn = (Math.round(Math.atan2(v.getInt32(m + 4), v.getInt32(m)) / (Math.PI / 2)) + 4) % 4;
    return { codec, ...(description ? { description } : {}), codedWidth, codedHeight, turn };
  }

  VB.mp4cut = { open, cut, choose, config };
})(typeof window !== 'undefined' ? window : globalThis);
