// Opening sequence: a clinical line-drawn eye in old-TV noise that watches the room.
//
//   1 idle      nobody there          the eye wanders, blinks now and then
//   2 watch     someone visible       the pupil follows them
//   3 near      someone close         eye shrinks into a 3x3 grid of averaged faces, "PLEASE TAKE A SEAT."
//   4 seated    face large + centred  faces leave, "PRESS ANY KEY TO BEGIN_"
//   -- any key (or click) --
//   5 boot lines type out fast
//   6 the eye closes, "SO, WHAT DO YOU FEEL?"
//   7 text goes, noise clears, the eye opens and looks straight at you
//   8 one blink with a shutter click, then the test starts
//
import { runDump, dumpLines } from "./dump.js";

// Drawn in the palette of the current look. Tune the distance thresholds on site with ?debug=1.

const PAL = {
  light:  { bg: "#ffffff", ink: [11, 11, 11], faces: "ink", glow: 0 },
  dark:   { bg: "#000000", ink: [150, 255, 150], faces: "glow", glow: 7 },
  green:  { bg: "rgb(120,250,120)", ink: [6, 43, 10], faces: "ink", glow: 0 },
  system: { bg: "#d4d0c8", ink: [0, 0, 0], faces: "ink", glow: 0 },
  // V2: drawn on a real 320 x 240 screen, then every pixel is either ink or black (ordered dither)
  v2:     { bg: "#000000", ink: [150, 255, 150], faces: "glow", glow: 0, pixel: true },
};
// V3: white line drawing on crash-screen blue, full resolution, faint noise; the boot is a memory dump
// feedback 4 Dec: one shade lighter, and the pixel eye of V2 (1-bit, white on blue)
PAL.v3 = { bg: "#0100d5", bgRgb: [1, 0, 213], ink: [242, 242, 242], faces: "glow", glow: 0, noise: 0.05, inPlace: true, dump: true, pixel: true };
// the pixel screen is 320 wide; its height follows the window (240 on 4:3, 180 on the iMac's 16:9) so the eye never stretches
const PIX_W = 320;
let PIX_H = 240;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((b) => ((b + 0.5) / 16) * 255);

// how big the face is in the camera frame (share of the frame height)
const NEAR = 0.17;      // standing in front of the screen
const SEATED = 0.3;     // sitting at the desk
const HOLD_MS = 700;    // a new stage must hold this long before it shows
const LOSE_MS = 1500;   // how long nobody must be seen before going back to idle

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// film: "wander" (the pixel eye looks around and blinks, nobody needed) or "blink" (it slowly closes and opens), for the filming page
export function createIntro({ host, look, getFace, sound, ensureCamera, subjectNo, onFile, debug, onDone, visitors = [], film = null }) {
  const P = PAL[look] || PAL.light;
  { const r = host.getBoundingClientRect(); if (r.width) PIX_H = Math.round((PIX_W * r.height) / r.width); }
  const ink = (a = 1) => `rgba(${P.ink.join(",")},${a})`;

  host.dataset.intro = "seq";
  host.querySelector(".art")?.replaceChildren();
  host.insertAdjacentHTML("beforeend",
    `<canvas class="seq-cv"></canvas><pre class="seq-boot"></pre><p class="seq-text"></p>${debug ? '<p class="seq-debug"></p>' : ""}`);
  const cv = host.querySelector(".seq-cv");
  const g = cv.getContext("2d");
  const bootEl = host.querySelector(".seq-boot");
  const textEl = host.querySelector(".seq-text");
  const dbgEl = host.querySelector(".seq-debug");

  let W = 0, H = 0, dpr = 1;
  function fit() {
    if (P.pixel) { dpr = 1; W = cv.width = PIX_W; H = cv.height = PIX_H; return; }
    dpr = window.devicePixelRatio || 1;
    const r = host.getBoundingClientRect();
    W = cv.width = Math.max(1, Math.round(r.width * dpr));
    H = cv.height = Math.max(1, Math.round(r.height * dpr));
  }
  window.addEventListener("resize", fit);
  fit();

  // ---------- old-TV noise, in the ink colour ----------
  const tiles = Array.from({ length: 4 }, () => {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const x = c.getContext("2d");
    const im = x.createImageData(160, 160);
    for (let i = 0; i < im.data.length; i += 4) {
      im.data[i] = P.ink[0]; im.data[i + 1] = P.ink[1]; im.data[i + 2] = P.ink[2];
      im.data[i + 3] = Math.random() < 0.45 ? Math.random() * 255 : 0;
    }
    x.putImageData(im, 0, 0);
    return c;
  });

  // ---------- the 8 faces: the people who sat here before (V2), filled up with the averaged faces ----------
  const srcs = [...visitors.map((v) => ({ src: v, photo: true })), ...[1, 2, 3, 4, 6, 7, 8, 9].map((n) => ({ src: `assets/faces/f${n}.png` }))].slice(0, 8);
  const faces = srcs.map(({ src, photo }) => {
    const o = { c: null };
    const img = new Image();
    img.onload = () => { o.c = P.pixel ? pixelFace(img, photo) : tint(img); };
    img.src = src;
    return o;
  });
  // V2: the face cropped to its grid cell, at screen resolution, dithered to ink dots (an ID photo on an old monitor)
  function pixelFace(img, photo) {
    const ch = Math.round(PIX_H * 0.25), cw = Math.round(ch * (260 / 330));
    const c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    const x = c.getContext("2d");
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const sc = Math.max(cw / iw, ch / ih);
    x.drawImage(img, (cw - iw * sc) / 2, (ch - ih * sc) / 2, iw * sc, ih * sc);
    const im = x.getImageData(0, 0, cw, ch), d = im.data;
    const lum = new Float32Array(cw * ch);
    let lo = 255, hi = 0;
    for (let i = 0; i < cw * ch; i++) { lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114; lo = Math.min(lo, lum[i]); hi = Math.max(hi, lum[i]); }
    const bgMask = new Uint8Array(cw * ch);
    for (let i = 0; i < cw * ch; i++) {
      if (!photo && lum[i] > 238) bgMask[i] = 1;                  // the averaged faces sit on white: drop it
      lum[i] = ((lum[i] - lo) / Math.max(1, hi - lo)) * 255;      // stretch the contrast
    }
    const add = (px, py, e) => { if (px >= 0 && px < cw && py < ch) lum[py * cw + px] += e; };
    for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {   // Atkinson, like the receipt photo
      const i = py * cw + px, old = lum[i], nv = old < 128 ? 0 : 255, e = (old - nv) / 8;
      lum[i] = nv;
      add(px + 1, py, e); add(px + 2, py, e); add(px - 1, py + 1, e); add(px, py + 1, e); add(px + 1, py + 1, e); add(px, py + 2, e);
    }
    for (let i = 0; i < cw * ch; i++) {
      const on = lum[i] > 127 && !bgMask[i];
      d[i * 4] = P.ink[0]; d[i * 4 + 1] = P.ink[1]; d[i * 4 + 2] = P.ink[2]; d[i * 4 + 3] = on ? 255 : 0;
    }
    x.putImageData(im, 0, 0);
    return c;
  }
  function tint(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext("2d");
    x.drawImage(img, 0, 0);
    const im = x.getImageData(0, 0, c.width, c.height);
    const d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      // white background disappears; on dark screens the face glows, on light ones it prints in ink
      const a = l > 238 ? 0 : P.faces === "glow" ? l * 0.55 : (255 - l) * 1.1;
      d[i] = P.ink[0]; d[i + 1] = P.ink[1]; d[i + 2] = P.ink[2]; d[i + 3] = clamp(a, 0, 255);
    }
    x.putImageData(im, 0, 0);
    return c;
  }

  // ---------- state ----------
  const st = { open: 1, gx: 0, gy: 0, size: 1, facesA: 0, noise: 1 };
  let tgx = 0, tgy = 0;
  let stage = "idle", want = "idle", wantSince = 0, lastSeen = 0;
  let running = false, alive = true;
  let blinkAt = -1, nextBlink = performance.now() + 2500, nextSaccade = 0;

  // ---------- typing ----------
  let typeToken = 0;
  async function typeText(str, caret) {
    const tok = ++typeToken;
    textEl.textContent = "";
    textEl.classList.toggle("cur", !!caret);
    if (P.pixel || P.inPlace) {   // V2/V3: the line is laid out first, the letters appear in place
      const chars = [...str];
      const shown = document.createElement("span"), car = document.createElement("i"), ghost = document.createElement("span");
      car.className = "caret"; ghost.className = "ghost"; ghost.textContent = str;
      textEl.classList.add("typing");
      textEl.append(shown, car, ghost);
      for (let i = 0; i < chars.length; i++) {
        if (tok !== typeToken) return;
        shown.textContent += chars[i];
        ghost.textContent = chars.slice(i + 1).join("");
        if (chars[i] !== " ") sound.tick();
        await sleep(14);
      }
      textEl.classList.remove("typing");
      textEl.textContent = str;
      return;
    }
    for (const ch of str) {
      if (tok !== typeToken) return;
      textEl.textContent += ch;
      if (ch !== " ") sound.tick();
      await sleep(14);   // same rhythm as the boot lines
    }
  }
  function clearText() { ++typeToken; textEl.textContent = ""; textEl.classList.remove("cur"); }

  let stageAt = 0;
  function setStage(s) {
    if (s === stage) return;
    if (performance.now() - stageAt < 3500) return;   // give every line time to be read
    stageAt = performance.now();
    stage = s;
    host.dataset.stage = s;
    if (s === "near") typeText("PLEASE TAKE A SEAT.", false);
    else if (s === "seated") typeText("PRESS ANY KEY TO BEGIN", true);
    else clearText();
  }

  // ---------- reading the camera ----------
  function readFace(now) {
    const f = getFace();
    if (!f) return null;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (const p of f) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    lastSeen = now;
    return { h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  }

  function update(now) {
    if (film) {
      if (film === "wander") {
        if (now > nextSaccade) {
          const still = Math.random() < 0.25;
          tgx = still ? 0 : Math.random() * 2 - 1;
          tgy = still ? 0 : (Math.random() * 2 - 1) * 0.6;
          nextSaccade = now + 1100 + Math.random() * 2600;
        }
        if (now > nextBlink) { blinkAt = now; nextBlink = now + 3500 + Math.random() * 5000; }
      } else {                                  // a slow close and open every 4.2 s, looking straight out
        tgx = 0; tgy = 0;
        const c = now % 4200;
        st.open = c < 1200 ? 1 : c < 1900 ? 1 - (c - 1200) / 700 : c < 2500 ? 0 : c < 3300 ? (c - 2500) / 800 : 1;
      }
      st.gx += (tgx - st.gx) * 0.2;
      st.gy += (tgy - st.gy) * 0.2;
      return;
    }
    const f = readFace(now);
    if (!running) {
      let w = stage;
      if (f) w = f.h >= SEATED && Math.abs(f.cx - 0.5) < 0.22 ? "seated" : f.h >= NEAR ? "near" : "watch";
      else if (now - lastSeen > LOSE_MS) w = "idle";
      if (w !== want) { want = w; wantSince = now; }
      if (now - wantSince > HOLD_MS) setStage(want);

      // gaze: follow the person (mirrored, so it looks at them), or wander in saccades
      if (f) { tgx = clamp(-(f.cx - 0.5) * 2.4, -1, 1); tgy = clamp((f.cy - 0.42) * 2.2, -0.8, 0.8); }
      else if (now > nextSaccade) {
        const still = Math.random() < 0.25;
        tgx = still ? 0 : Math.random() * 2 - 1;
        tgy = still ? 0 : (Math.random() * 2 - 1) * 0.6;
        nextSaccade = now + 1100 + Math.random() * 2600;
      }
      st.facesA += ((stage === "near" ? 1 : 0) - st.facesA) * 0.04;
      st.size += ((stage === "near" ? 0 : 1) - st.size) * 0.06;
      if (now > nextBlink) { blinkAt = now; nextBlink = now + 3500 + Math.random() * 5000; }
    } else {
      // after the key press it keeps looking at the person
      if (f) { tgx = clamp(-(f.cx - 0.5) * 2.4, -1, 1); tgy = clamp((f.cy - 0.42) * 2.2, -0.8, 0.8); }
      else { tgx = 0; tgy = 0; }
      st.facesA += (0 - st.facesA) * 0.08;
      st.size += (1 - st.size) * 0.08;
    }
    st.gx += (tgx - st.gx) * 0.2;
    st.gy += (tgy - st.gy) * 0.2;
    if (dbgEl) dbgEl.textContent = f ? `face ${f.h.toFixed(2)}  x ${f.cx.toFixed(2)}  ${stage}  (near ${NEAR}, seated ${SEATED})` : `no face  ${stage}`;
  }

  function blinkFactor(now) {
    if (blinkAt < 0) return 1;
    const t = now - blinkAt;
    if (t < 100) return 1 - t / 100;
    if (t < 260) return (t - 100) / 160;
    return 1;
  }

  // ---------- drawing ----------
  function grid() {
    const ch = H * 0.25, cw = ch * (260 / 330);
    const gx = cw * 0.3, gy = ch * 0.07;
    const cx = W / 2, cy = H * 0.44;
    const cells = [];
    for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) cells.push({ x: cx + c * (cw + gx), y: cy + r * (ch + gy), w: cw, h: ch, mid: r === 0 && c === 0 });
    return cells;
  }

  function drawEye(cx, cy, ew, open) {
    const eh = ew * 0.42;
    const L = cx - ew / 2, R = cx + ew / 2;
    const up = eh * 0.55 * open, lo = eh * 0.42 * open, sag = eh * 0.16 * (1 - open);
    const lw = Math.max(1.4 * dpr, ew * 0.012);
    const almond = () => {
      g.beginPath();
      g.moveTo(L, cy);
      g.quadraticCurveTo(cx, cy - 2 * up + 2 * sag, R, cy);
      g.quadraticCurveTo(cx, cy + 2 * lo + 2 * sag, L, cy);
      g.closePath();
    };
    g.lineWidth = lw;
    g.strokeStyle = ink(1);
    g.fillStyle = ink(1);

    // iris: fine rings, radial strokes, solid pupil, one highlight
    if (open > 0.04) {
      g.save();
      almond();
      g.clip();
      const r = eh * 0.5;
      const ix = cx + st.gx * ew * 0.22, iy = cy + st.gy * eh * 0.28 + sag;
      g.beginPath(); g.arc(ix, iy, r, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(ix, iy, r * 0.34, 0, Math.PI * 2); g.fill();
      g.fillStyle = P.bg;
      g.beginPath(); g.arc(ix - r * 0.14, iy - r * 0.16, r * 0.07, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    almond();
    g.stroke();

    // lashes appear as the eye closes (like the closed-eye sketch)
    if (open < 0.35) {
      g.globalAlpha = 1 - open / 0.35;
      g.beginPath();
      for (let i = 0; i < 7; i++) {
        const t = 0.2 + i * 0.1;
        const x = (1 - t) * (1 - t) * L + 2 * (1 - t) * t * cx + t * t * R;
        const y = cy + 2 * (1 - t) * t * (2 * lo + 2 * sag);
        g.moveTo(x, y);
        g.lineTo(x + (t - 0.5) * eh * 0.3, y + eh * 0.24);
      }
      g.stroke();
      g.globalAlpha = 1;
    }

  }

  function drawNoise(now) {
    const n = st.noise;
    if (n <= 0.01) return;
    g.save();
    g.globalAlpha = (P.pixel ? 0.1 : P.noise ?? 0.28) * n;   // V2: after the 1-bit pass, this is a sparse speckle
    const tile = tiles[(now / 40 | 0) % tiles.length];
    const s = 160 * Math.max(1, dpr * 1.2);
    const ox = Math.random() * s, oy = Math.random() * s;
    for (let y = -oy; y < H; y += s) for (let x = -ox; x < W; x += s) g.drawImage(tile, x, y, s, s);
    // slow rolling bright bar
    const barH = H * 0.14, by = ((now * 0.05 * dpr) % (H + barH * 2)) - barH;
    const grad = g.createLinearGradient(0, by, 0, by + barH);
    grad.addColorStop(0, ink(0)); grad.addColorStop(0.5, ink(0.07 * n)); grad.addColorStop(1, ink(0));
    g.globalAlpha = 1;
    g.fillStyle = grad;
    g.fillRect(0, by, W, barH);
    g.restore();
    // horizontal tearing: shift a couple of thin strips sideways now and then
    if (Math.random() < 0.12 * n) {
      for (let i = 0; i < 2; i++) {
        const sh = Math.max(2, H * 0.006), sy = Math.random() * (H - sh), off = (Math.random() * 2 - 1) * W * 0.012 * n;
        g.drawImage(cv, 0, sy, W, sh, off, sy, W, sh);
      }
    }
  }

  // every pixel becomes ink or black, with a 4 x 4 ordered dither for the in-between values
  function quantize() {
    const im = g.getImageData(0, 0, W, H), d = im.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const on = d[i + 1] > BAYER[(x & 3) + (y & 3) * 4];   // green channel = ink strength
      const off = P.bgRgb || [0, 0, 0];
      d[i] = on ? P.ink[0] : off[0]; d[i + 1] = on ? P.ink[1] : off[1]; d[i + 2] = on ? P.ink[2] : off[2]; d[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }

  function frame(now) {
    if (!alive) return;
    update(now);
    g.fillStyle = P.bg;
    g.fillRect(0, 0, W, H);
    if (P.glow) { g.shadowColor = ink(0.6); g.shadowBlur = P.glow * dpr; }

    const cells = grid();
    const mid = cells[4];
    if (st.facesA > 0.01) {
      let k = 0;
      cells.forEach((c) => {
        if (c.mid) return;
        const fc = faces[k];
        const a = clamp(st.facesA * 1.7 - k * 0.09, 0, 1);
        k++;
        if (fc.c && a > 0) { g.globalAlpha = a; g.imageSmoothingEnabled = !P.pixel; g.drawImage(fc.c, c.x - c.w / 2, c.y - c.h / 2, c.w, c.h); }
      });
      g.globalAlpha = 1;
    }
    const big = W * (P.pixel ? 0.2 : 0.17), small = mid.w * 0.95;
    const ew = small + (big - small) * st.size;
    const cy = mid.y + (H * 0.44 - mid.y) * st.size;
    drawEye(W / 2, cy, ew, st.open * blinkFactor(now));
    g.shadowBlur = 0;
    if (P.pixel) quantize();          // V2: the noise is the soft grain layer above, like the other looks
    else drawNoise(now);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- tweening for the sequence ----------
  function tween(key, to, ms) {
    return new Promise((res) => {
      const from = st[key], t0 = performance.now();
      const step = (now) => {
        const t = clamp((now - t0) / ms, 0, 1);
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        st[key] = from + (to - from) * e;
        t < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
  }

  async function typeBoot(lines) {
    bootEl.textContent = "";
    bootEl.style.opacity = 1;
    for (const line of lines) {
      for (const ch of line) { bootEl.textContent += ch; if (ch !== " " && ch !== ".") sound.tick(); await sleep(14); }
      bootEl.textContent += "\n";
      await sleep(120);
    }
  }

  // ---------- any key / click ----------
  async function press() {
    if (running) return;
    running = true;
    host.dataset.stage = "run";
    sound.resume();
    const camOk = await ensureCamera();   // first thing awaited: the key press still counts as the gesture
    if (!camOk) {
      running = false;
      typeText("CAMERA UNAVAILABLE. PRESS ANY KEY TO RETRY.", true);
      return;
    }
    clearText();
    blinkAt = -1;
    // 5 boot (V3: a memory dump over the whole screen, ending on PLEASE STAND BY)
    if (P.dump) {
      await runDump(bootEl, dumpLines({
        head: ["*** VERIFICATION UNIT v3.0  0x00000001 (0x00000000,0xC00E0FF0,0xFFFFEFD4,0xC0000000)", "HUMANITY_MODEL_LOAD", "",
          `CAMERA: OK   SUBJECTS ON FILE: ${onFile.toLocaleString("en-US")}   SUBJECT ASSIGNED: ${subjectNo}`],
        tail: ["Loading every known human trait.", "Remain seated and look at the screen."],
      }), { ms: 4200, hold: 900, sound, standby: "PLEASE STAND BY" });
    } else await typeBoot([
      "VERIFICATION UNIT v1.0",
      "CAMERA ............... OK",
      `SUBJECTS ON FILE ..... ${onFile.toLocaleString("en-US")}`,
      "HUMANITY MODEL ....... LOADED",
      `SUBJECT ASSIGNED ..... ${subjectNo}`,
    ]);
    // V3 is slower here: every step finishes and is held before the next one starts
    const T = P.dump
      ? { boot: 0, eye: 1100, close: 1400, ask: 3400, gap: 500, open: 1700, look: 1700, after: 1000 }
      : { boot: 600, eye: 0, close: 1000, ask: 2400, gap: 0, open: 1300, look: 1100, after: 300 };
    await sleep(T.boot);
    bootEl.style.opacity = 0;
    await sleep(T.eye);                    // V3: the eye alone on the blue for a beat, after the dump
    // 6 the eye closes: the question
    await tween("open", 0, T.close);
    await typeText("SO, WHAT DO YOU FEEL?", true);
    await sleep(T.ask);
    // 7 the text goes, the noise clears, the eye opens and looks at you
    clearText();
    await sleep(T.gap);
    await tween("open", 1, T.open);
    await sleep(T.look);
    // 8 shutter
    sound.shutter();
    await tween("open", 0, 90);
    await tween("open", 1, 150);
    await sleep(T.after);
    alive = false;
    window.removeEventListener("resize", fit);
    onDone();
  }

  if (!film) host.addEventListener("click", press);
  return { press, stop() { alive = false; window.removeEventListener("resize", fit); } };
}
