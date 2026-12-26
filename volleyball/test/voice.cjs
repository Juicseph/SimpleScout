/*
 * A stand-in for the computer's voices, for the browser tests: it takes as long as a real voice does and writes down what it was asked to say
 * in window.SAID. Use with page.addInitScript(voice, kind). kind: 'local', or 'cloud' for a browser that only has voices on the internet.
 */
module.exports = function voice(kind) {
  if (window.parent !== window) return; // the 3D page must not speak by itself
  window.SAID = [];
  let cur = null;
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; this.rate = 1; } };
  const local = [{ name: 'Test voice', lang: 'en-US', localService: true, default: true, voiceURI: 'test' }, { name: 'Voix', lang: 'fr-FR', localService: true, voiceURI: 'fr' }];
  const cloud = { name: 'Cloud voice', lang: 'en-US', localService: false, default: false, voiceURI: 'cloud' };
  const synth = new EventTarget();
  synth.getVoices = () => (kind === 'cloud' ? [cloud] : [cloud, ...local]);
  synth.speak = (u) => {
    const x = { text: u.text, voice: u.voice.name, over: !!cur };
    window.SAID.push(x);
    if (cur) return;
    cur = { u, x };
    setTimeout(() => u.onstart && u.onstart(), 30);
    cur.wait = setTimeout(() => { cur = null; x.done = true; u.onend(); }, 30 + (u.text.length / (10.7 * u.rate)) * 1000);
  };
  synth.cancel = () => { if (!cur) return; const { u, x, wait } = cur; clearTimeout(wait); x.cut = true; cur = null; setTimeout(() => u.onerror({ error: 'canceled' })); };
  Object.defineProperty(window, 'speechSynthesis', { value: synth });
};
