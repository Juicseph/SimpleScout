/* Saves a rally as an MP4, one frame at a time, so it comes out smooth even on a slow computer. Nothing leaves the computer. */
/*!
 * mp4-muxer 5.2.2
 * MIT License
 *
 * Copyright (c) 2023 Vanilagy
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

const FPS = 30;
/* H.264 plays everywhere, phones included. VP9 is what is left on a browser without it. */
const CODECS = [
  ['avc', 'avc1.640028'],
  ['avc', 'avc1.4d0028'],
  ['avc', 'avc1.42e01f'],
  ['vp9', 'vp09.00.31.08'],
];

export async function pickCodec(width, height, more = {}) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const [kind, codec] of CODECS) {
    const config = { codec, width, height, framerate: FPS, bitrate: Math.round(width * height * FPS * 0.19), latencyMode: 'quality', ...(kind === 'avc' ? { avc: { format: 'avc' } } : {}), ...more };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return { kind, config };
    } catch {
      /* not known here: try the next */
    }
  }
  return null;
}

/* Lets the page breathe between frames. Unlike a timer, this is not slowed down in a tab nobody is looking at. */
const pause = () =>
  new Promise((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      ok();
    };
    c.port2.postMessage(0);
  });

/* shots: [{ from, to, rate, stops: [{ t, secs }] }]. Gives back every frame: { shot, t, stop, step }. */
export function frames(shots) {
  const out = [];
  for (const shot of shots) {
    const stops = [...(shot.stops || [])].sort((a, b) => a.t - b.t);
    const step = shot.rate / FPS;
    let t = shot.from;
    for (;;) {
      while (stops.length && stops[0].t <= t + 1e-6) {
        const stop = stops.shift();
        for (let k = 0; k < stop.secs * FPS; k++) out.push({ shot, t: stop.t, stop, step: 0 });
      }
      if (t > shot.to) break;
      out.push({ shot, t, stop: null, step });
      t += step;
    }
  }
  return out;
}

/* Writes whatever is on the canvas into an MP4, one add() at a time, on a steady 30 a second. */
export async function recorder(canvas) {
  const got = await pickCodec(canvas.width, canvas.height);
  if (!got) throw new Error('This browser cannot save video. Open Side Out in Chrome or Edge and try again.');
  const target = new ArrayBufferTarget();
  const mux = new Muxer({ target, video: { codec: got.kind, width: canvas.width, height: canvas.height, frameRate: FPS }, fastStart: 'in-memory' });
  let bad = null;
  let last = -1;
  let key = -Infinity;
  const enc = new VideoEncoder({
    output: (chunk, meta) => mux.addVideoChunk(chunk, meta),
    error: (e) => {
      bad = e;
    },
  });
  enc.configure(got.config);
  return {
    kind: got.kind,
    FPS,
    /* t: seconds into the video. A second picture for the same thirtieth is dropped. */
    add(t) {
      if (bad) throw bad;
      const n = Math.round(t * FPS);
      if (n <= last) return;
      last = n;
      const f = new VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      enc.encode(f, { keyFrame: n - key >= FPS * 2 });
      if (n - key >= FPS * 2) key = n;
      f.close();
    },
    get full() {
      return enc.encodeQueueSize > 6;
    },
    /* wait until the encoder can take more */
    async room() {
      do await pause();
      while (enc.encodeQueueSize > 6 && !bad);
      if (bad) throw bad;
    },
    async done() {
      await enc.flush();
      if (bad) throw bad;
      mux.finalize();
      return { blob: new Blob([target.buffer], { type: 'video/mp4' }), kind: got.kind };
    },
    close() {
      if (enc.state !== 'closed') enc.close();
    },
  };
}

/* Puts pictures that are encoded already into an MP4 as they are. pieces: [{ data, type, ts, dur }], times in microseconds, starting at a key picture. */
export function pack(pieces, { kind, width, height, config }) {
  const target = new ArrayBufferTarget();
  const mux = new Muxer({ target, video: { codec: kind, width, height }, fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
  pieces.forEach((c, i) => mux.addVideoChunkRaw(c.data, c.type, c.ts, c.dur, i ? undefined : { decoderConfig: config }));
  mux.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}

/* draw(frame) paints one frame on canvas. Resolves with { blob, kind }, or null if `on` says stop. */
export async function film({ canvas, list, draw, on }) {
  const rec = await recorder(canvas);
  try {
    for (let i = 0; i < list.length; i++) {
      draw(list[i]);
      rec.add(i / FPS);
      await rec.room();
      if (on((i + 1) / list.length) === false) return null;
    }
    return await rec.done();
  } finally {
    rec.close();
  }
}
