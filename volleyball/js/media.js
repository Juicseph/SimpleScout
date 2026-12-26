/*
 * Video files stay where they are on disk. In Chrome and Edge the app keeps a
 * file handle so a match reopens with one click; other browsers have to be
 * shown the file again each time the app is opened.
 */
(function () {
  const VB = window.VB;
  const live = new Map(); // videoId -> object URL for this session
  const files = new Map(); // videoId -> the File behind it, for cutting
  const ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv';

  async function pick(multiple = true) {
    if (window.showOpenFilePicker) {
      try {
        const hs = await window.showOpenFilePicker({ multiple, types: [{ description: 'Video', accept: { 'video/*': ['.mp4', '.mov', '.m4v', '.webm', '.mkv'] } }] });
        return Promise.all(hs.map(async (handle) => ({ file: await handle.getFile(), handle })));
      } catch (e) {
        if (e.name === 'AbortError') return [];
        console.warn('File picker unavailable, using the basic one', e);
      }
    }
    return (await VB.ui.pickFile(ACCEPT, multiple)).map((file) => ({ file }));
  }

  // Files from a drop, with handles where the browser offers them.
  const isVideo = (f) => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name);
  const fromDrop = async (dt) => (await allFromDrop(dt)).filter((g) => isVideo(g.file));
  async function allFromDrop(dt) {
    const items = [...dt.items].filter((i) => i.kind === 'file');
    const got = await Promise.all(items.map(async (i) => {
      const file = i.getAsFile();
      const hp = i.getAsFileSystemHandle ? i.getAsFileSystemHandle() : null;
      let handle = null;
      try { handle = await hp; } catch (e) { /* the file still works for this session */ }
      return { file, handle };
    }));
    return got.filter((g) => g.file);
  }

  async function attach(videoId, { file, handle }) {
    if (live.has(videoId)) URL.revokeObjectURL(live.get(videoId));
    live.set(videoId, URL.createObjectURL(file));
    files.set(videoId, file);
    if (handle) {
      try { await VB.store.putHandle(videoId, handle); } catch (e) { console.warn('Could not remember this file', e); }
    }
  }

  const toVideo = (g) => ({ id: VB.store.uid(), name: g.file.name, size: g.file.size });

  // -> { url } when playable now, or { need: 'permission' | 'file' }
  async function source(video) {
    if (live.has(video.id)) return { url: live.get(video.id) };
    if (video.src) return { url: video.src };
    if (video.kept) { // film of a live count, kept in the browser itself
      const file = VB.store.kv['setfilm:' + video.id];
      if (!file) return { need: 'gone' };
      await attach(video.id, { file });
      return { url: live.get(video.id) };
    }
    const handle = await VB.store.getHandle(video.id).catch(() => null);
    if (!handle) return { need: 'file' };
    try {
      if ((await handle.queryPermission({ mode: 'read' })) !== 'granted') return { need: 'permission' };
      await attach(video.id, { file: await handle.getFile() });
      return { url: live.get(video.id) };
    } catch (e) {
      return { need: 'file' }; // moved, renamed or deleted
    }
  }

  // The file itself, or null while the app has not been shown it. A sample film opened by its path has none.
  async function file(video) { if (!files.has(video.id)) await source(video); return files.get(video.id) || null; }

  // Must run inside a click. Reopens every video of the match it can.
  async function allowed(video) {
    const handle = await VB.store.getHandle(video.id).catch(() => null);
    if (!handle) return false;
    try {
      if ((await handle.requestPermission({ mode: 'read' })) !== 'granted') return false;
      await attach(video.id, { file: await handle.getFile() });
      return true;
    } catch (e) { return false; } // pick it by hand
  }
  // Films for a match: the ones a stats file is waiting for first, then new ones. The same file is never added twice.
  async function addTo(match, got) {
    for (const g of got) {
      const waiting = match.videos.find((v) => v.pending);
      const known = !waiting && match.videos.find((v) => v.name === g.file.name && v.size === g.file.size);
      const v = waiting || known || toVideo(g);
      if (waiting) { Object.assign(v, { name: g.file.name, size: g.file.size }); delete v.pending; } else if (!known) match.videos.push(v);
      await attach(v.id, g);
    }
    await VB.store.put('matches', match);
  }
  // One film on its own, like a second angle. The caller saves the new name.
  async function again(video) {
    if (await allowed(video)) return true;
    const [g] = await pick(false);
    if (!g) return false;
    await attach(video.id, g);
    video.name = g.file.name;
    return true;
  }
  async function reopen(match, video) {
    if (await allowed(video)) return true;
    const got = await pick(match.videos.length > 1);
    if (!got.length) return false;
    let hit = false;
    for (const g of got) {
      const v = match.videos.find((x) => x.name === g.file.name) || (got.length === 1 ? video : null);
      if (!v) continue;
      await attach(v.id, g);
      v.name = g.file.name;
      v.size = g.file.size;
      delete v.pending;
      hit = hit || v.id === video.id;
    }
    await VB.store.put('matches', match);
    return hit;
  }

  VB.media = { pick, fromDrop, allFromDrop, isVideo, attach, toVideo, source, file, addTo, reopen, again, picked: (v) => live.has(v.id), isLive: (v) => !!v.src || live.has(v.id) };
})();
