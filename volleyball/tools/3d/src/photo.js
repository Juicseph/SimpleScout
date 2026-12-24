/*
 * Photo mode: the dialog. The picture itself is made by `photo` in picture.js: the same moment drawn a few hundred times,
 * each with the lens, the lamps and the light from the room moved a little, and averaged.
 */
import * as THREE from 'three';
const SIZE = { wide: [1920, 1080], tall: [1080, 1920], square: [1350, 1350] };
const ENOUGH = 320; // passes
const FEW = 72; // the least, on a slow computer
const LONG = 80; // seconds, after which FEW will do

export function photoMode({ $, gl, pic, cam, canvas, out, still, subject, people, ball, name, begin }) {
  const box = $('#photo');
  const show = $('#pshow');
  const opt = { shape: 'wide', blur: 1.8, size: 1 };
  const page = (id) => ['#popts', '#pbusy', '#pdone'].forEach((x) => ($(x).hidden = x !== id));
  let at = null; // the spot that is sharp
  let busy = false;
  let stop = false;
  let url = null;
  let blob = null;
  const drop = () => {
    if (url) URL.revokeObjectURL(url);
    url = blob = null;
  };
  const far = () => Math.max(0.6, at.clone().sub(cam.position).dot(new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion)));
  const put = (w, h) => {
    if (show.width !== w || show.height !== h) [show.width, show.height] = [w, h];
    show.getContext('2d', { alpha: false }).drawImage(canvas, 0, 0, w, h);
  };
  const dot = () => {
    const p = at.clone().project(cam);
    const [b, w] = [show.getBoundingClientRect(), $('#pwrap').getBoundingClientRect()];
    const on = p.z < 1 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
    $('#pdot').hidden = !on;
    $('#pdot').style.left = b.left - w.left + ((p.x + 1) / 2) * b.width + 'px';
    $('#pdot').style.top = b.top - w.top + ((1 - p.y) / 2) * b.height + 'px';
  };
  /*
   * Between two passes: wait until the graphics card has done what it was given, then let the page draw and hear a click. Without
   * this a slow computer has many passes queued up, and "stop here" is not heard for half a minute.
   */
  const rest = async () => {
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (done && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED && !gl.isContextLost()) await new Promise((ok) => setTimeout(ok, 4));
    if (done) gl.deleteSync(done);
    await new Promise((ok) => {
      const late = setTimeout(ok, 60); // a tab in the background draws no frames
      requestAnimationFrame(() => (clearTimeout(late), setTimeout(ok)));
    });
  };
  /* a rough look first, in a second or less */
  let again = false;
  const look = async () => {
    if (busy) return void (again = true);
    busy = true;
    const [w, h] = SIZE[opt.shape].map((x) => Math.round(x / 2));
    $('#pgo').disabled = true;
    try {
      await still(w, h, async (o) => {
        await pic.photo({ ...o, w, h, n: 5, focus: far(), lens: far() * 0.0036 * opt.blur, on: rest });
        put(w, h);
        dot();
      });
    } finally {
      busy = false;
      $('#pgo').disabled = false;
    }
    if (again && box.open) {
      again = false;
      look();
    }
  };
  show.onclick = (e) => {
    if (busy || $('#popts').hidden) return;
    const b = show.getBoundingClientRect();
    const asp = cam.aspect;
    cam.aspect = b.width / b.height;
    cam.updateProjectionMatrix();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), cam);
    cam.aspect = asp;
    cam.updateProjectionMatrix();
    // the nearest player under the click, else the ball, else that spot on the floor
    const near = (p, r) => (ray.ray.distanceToPoint(p) < r ? p.distanceTo(cam.position) : Infinity);
    const hits = people().map((ps) => ({ p: ps[1], d: Math.min(...ps.map((p) => near(p, 0.26))) }));
    hits.push({ p: ball().clone(), d: near(ball(), 0.2) });
    const best = hits.sort((a, b) => a.d - b.d)[0];
    const floor = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (best.d < Infinity) at = best.p.clone();
    else if (floor && floor.distanceTo(cam.position) < 40) at = floor;
    else return;
    look();
  };
  for (const k of ['shape', 'blur', 'size'])
    box.querySelectorAll(`[data-p${k}]`).forEach((b) => {
      b.onclick = () => {
        opt[k] = k === 'shape' ? b.dataset.pshape : +b.dataset['p' + k];
        box.querySelectorAll(`[data-p${k}]`).forEach((x) => x.setAttribute('aria-pressed', x === b));
        if (k !== 'size') look();
      };
    });
  $('#ophoto').onclick = $('#pagain').onclick = () => {
    if (!box.open) {
      begin();
      at = subject();
      box.showModal();
    }
    drop();
    page('#popts');
    look();
  };
  $('#pstop').onclick = () => (stop = true);
  box.querySelectorAll('[data-shut]').forEach((b) => (b.onclick = () => box.close()));
  box.oncancel = (e) => {
    if (!busy || $('#pbusy').hidden) return;
    e.preventDefault();
    stop = true;
  };
  box.onclose = drop;
  $('#pgo').onclick = async () => {
    if (busy) return;
    busy = true;
    stop = false;
    page('#pbusy');
    $('#pdot').hidden = true;
    const [w, h] = SIZE[opt.shape].map((x) => x * opt.size);
    const bar = box.querySelector('.bar i');
    const from = performance.now();
    let seen = from;
    try {
      let n = 0;
      await still(w, h, async (o) => {
        n = await pic.photo({
          ...o,
          w,
          h,
          n: ENOUGH,
          focus: far(),
          lens: far() * 0.0036 * opt.blur,
          on: async (i, paint) => {
            const now = performance.now();
            const secs = (now - from) / 1000;
            // on a slow computer fewer passes have to do
            const all = Math.max(Math.min(ENOUGH, Math.round((LONG * i) / secs)), FEW);
            const k = Math.min(1, i / all);
            bar.style.width = k * 100 + '%';
            const left = (secs / i) * (all - i);
            $('#ppct').textContent = `${Math.round(k * 100)}%${secs > 2 && left > 1 ? `, about ${left > 90 ? Math.round(left / 60) + ' min' : Math.ceil(left / 5) * 5 + ' s'} left` : ''}`;
            if (i < 3 || now - seen > 900 || i >= all) {
              paint();
              put(w, h);
              seen = now;
            }
            await rest();
            return !(stop || i >= all);
          },
        });
        put(w, h);
      });
      out(show.getContext('2d', { alpha: false }), w, h, $('#pscore').checked);
      blob = await new Promise((ok) => show.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('the picture was too big for this browser');
      url = URL.createObjectURL(blob);
      $('#psave').href = url;
      $('#psave').download = name();
      $('#psize').textContent = `${w} by ${h}, from ${n} passes. It says on the picture that it is a reconstruction, not a photograph of the match.`;
      const file = new File([blob], name(), { type: 'image/png' });
      $('#pshare').hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
      $('#pshare').onclick = () => navigator.share({ files: [file] }).catch(() => {});
      page('#pdone');
      $('#psave').focus();
    } catch (e) {
      page('#popts');
      $('#pnote').textContent = `The photo could not be made: ${e.message}. Try the screen size.`;
    } finally {
      busy = false;
    }
  };
  /* for tests and stills: n passes, 0 for the live picture */
  return async (n, w, h, sharp, lens) => {
    at = new THREE.Vector3(...sharp);
    await still(w, h, async (o) => {
      if (n) await pic.photo({ ...o, w, h, n, focus: far(), lens: far() * lens, on: rest });
      put(w, h);
    });
    return show.toDataURL('image/png');
  };
}
