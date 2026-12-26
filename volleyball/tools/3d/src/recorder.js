/* The video writer, for the app itself. Built into js/recorder.js, so the app needs no build of its own. */
import { recorder, pickCodec, pack } from './film.js';

window.VB.recorder = { open: recorder, can: async (w, h) => !!(await pickCodec(w, h)), kind: async (w, h) => ((await pickCodec(w, h)) || {}).kind || null, pick: pickCodec, pack };
