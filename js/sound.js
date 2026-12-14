// Machine sounds, all synthesised (nothing to download):
// a low CRT hum while idle, a soft tick per typed letter, a dry shutter click.
// Browsers keep audio muted until a key is pressed, unless Chrome is launched with
// --autoplay-policy=no-user-gesture-required (see README).

export function createSound() {
  let ac = null;
  let hum = null;

  const ctx = () => {
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; }
    }
    return ac;
  };

  function startHum() {
    const a = ctx();
    if (!a || hum) return;
    const out = a.createGain();
    out.gain.value = 0;
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 260;   // a bit brighter so small speakers (iMac) can carry it
    const o1 = a.createOscillator();
    o1.type = "sawtooth";
    o1.frequency.value = 50;
    const o2 = a.createOscillator();
    o2.type = "sine";
    o2.frequency.value = 100;
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(out);
    out.connect(a.destination);
    o1.start();
    o2.start();
    out.gain.setTargetAtTime(0.09, a.currentTime, 1.2);   // 3x louder (Kai, 14 Dec; was 0.03)
    hum = { out, o1, o2 };
  }

  function stopHum() {
    if (!hum || !ac) return;
    const h = hum;
    hum = null;
    h.out.gain.setTargetAtTime(0, ac.currentTime, 0.35);
    setTimeout(() => { try { h.o1.stop(); h.o2.stop(); } catch { /* already stopped */ } }, 2500);
  }

  // a short burst of filtered noise: the building block of the tick and the shutter
  function burst(dur, freq, gain, when = 0) {
    const a = ctx();
    if (!a || a.state !== "running") return;
    const n = Math.floor(a.sampleRate * dur);
    const buf = a.createBuffer(1, n, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    const src = a.createBufferSource();
    src.buffer = buf;
    const f = a.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    f.Q.value = 0.9;
    const g = a.createGain();
    g.gain.value = gain;
    src.connect(f);
    f.connect(g);
    g.connect(a.destination);
    src.start(a.currentTime + when);
  }

  // a plain electronic tone (square wave, short attack and release)
  function tone(freq, dur, gain, when = 0) {
    const a = ctx();
    if (!a || a.state !== "running") return;
    const t = a.currentTime + when;
    const o = a.createOscillator();
    o.type = "square";
    o.frequency.value = freq;
    const lp = a.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1400;
    const g = a.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.setValueAtTime(gain, t + dur - 0.02);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(lp);
    lp.connect(g);
    g.connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  return {
    // verdicts: two short low tones, the second lower
    deny() { tone(220, 0.14, 0.06); tone(165, 0.22, 0.06, 0.18); },
    // something registered (a blink): one short high blip
    blip() { tone(1320, 0.05, 0.035); },
    resume() {
      const a = ctx();
      if (a && a.state !== "running") a.resume().catch(() => {});
      startHum();
    },
    stopHum,
    tick() { burst(0.012, 3000 + Math.random() * 800, 0.09); },
    shutter() {
      burst(0.025, 2200, 0.55);
      burst(0.05, 900, 0.4, 0.075);
    },
  };
}
