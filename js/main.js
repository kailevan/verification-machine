// Verification Machine: look-and-feel prototype.
// Webcam -> MediaPipe Face Landmarker (478 points + 52 face movements) -> drawn as data on a 4:3 "CRT".
// Key: R = restart.

// face tracking (MediaPipe 0.10.14), its wasm and the face model are kept in vendor/ so the machine runs without internet
import { FaceLandmarker, FilesetResolver } from "../vendor/mediapipe/vision_bundle.mjs";
import { createIntro } from "./intro.js";
import { createSound } from "./sound.js";
import { createGrain } from "./grain.js";
import { runDump, dumpLines } from "./dump.js";
import { renderReceipt, printCanvas, PHOTO, connectPrinter, printerPaired } from "./receipt.js";
import { recordKeys } from "./keystrokes.js";

const WASM = new URL("../vendor/mediapipe/wasm", import.meta.url).href;
const MODEL = new URL("../vendor/mediapipe/face_landmarker.task", import.meta.url).href;

const $ = (id) => document.getElementById(id);
const screenEl = $("screen");
const video = $("cam");
const canvas = $("stage");
const ctx = canvas.getContext("2d");
const line1 = $("line1"), line2 = $("line2"), typedEl = $("typed");
const readout = $("readout");
const nameInput = $("nameInput");

const INK = "230,236,228";

// ---------- looks: ?look=current | dark | light | green  (key L cycles) ----------
const LOOK_ORDER = ["current", "dark", "light", "green", "system"];
const PARAMS = new URLSearchParams(location.search);
// the blue V3 is THE machine: the plain link opens it (Kai 8 Dec, GitHub link as a backup)
if (!PARAMS.has("look")) { PARAMS.set("look", "v3"); history.replaceState(null, "", "?" + PARAMS.toString().replace(/=(?=&|$)/g, "")); }
// full screen on the first key press or click (a browser only allows it after one); ESC leaves it
// 14 Dec: the page's own fullscreen ends at every reload (each round reloads), so when the window is already full
// screen (Ctrl+Cmd+F in the Chrome app, which survives reloads) the page leaves it alone
const windowFull = () => innerWidth >= screen.width - 1 && innerHeight >= screen.height - 1;
// in the frame (index.html holds machine.html), the OUTER page goes fullscreen, so restarting a round never ends it
const TOPDOC = (() => { try { return window.top !== window ? window.top.document : document; } catch { return document; } })();
const goFull = () => { if (!TOPDOC.fullscreenElement && !windowFull() && TOPDOC.documentElement.requestFullscreen) TOPDOC.documentElement.requestFullscreen().catch(() => {}); };
addEventListener("keydown", goFull, true);
addEventListener("pointerdown", goFull, true);
// V2 (group feedback, 30 Nov): the LIGHT layout in green phosphor, one big pixel font (40 columns), centred text,
// emotional questions instead of physical tests, eye close-ups, previous visitors in the faces grid, a closing screen.
// V3 (4 Dec, the screen is now an iMac): 16:9 full screen, crash-screen blue (#030284, sampled from the moodboard),
// clean mono type, memory-dump loading screens, and a cinematic push into one eye that multiplies over the screen.
// It runs the V2 test script, so V2 below means "V2 or V3" for the script; the looks are kept apart.
const V3 = PARAMS.get("look") === "v3";
const V2 = PARAMS.get("look") === "v2" || V3;
// ?grid=1 (V3): show the 30 px squares and the four columns, for tuning
if (V2 && PARAMS.get("grid") === "1") {
  const ov = document.createElement("div");
  ov.className = "gridov";
  ov.innerHTML = [0, 1, 2, 3].map((i) => `<i style="left:calc(var(--x0) + ${i} * (var(--col) + var(--gap)))"></i>`).join("");
  screenEl.append(ov);
}
// filming page (?look=v3&film): no test, every shot on its own key, see the bottom of this file
const FILM = V3 && PARAMS.has("film");
const wantedLook = PARAMS.get("look") === "japan" ? "system" : V2 ? "light" : PARAMS.get("look");   // old links keep working
const LOOK = LOOK_ORDER.includes(wantedLook) ? wantedLook : "light";   // only DARK and LIGHT are offered now (the others still open by URL)
const FONTS = { c64: '"Press Start 2P"', silk: '"Silkscreen"', vt: '"VT323"' };   // V2 type: ?font=c64 (default) | silk | vt
const FONT = FONTS[PARAMS.get("font")] ? PARAMS.get("font") : "c64";

// start screens (built from the Codex sketches in visuals/start_screens), one default per look
const INTROS = ["seq", "head", "oval", "faces", "boot", "eye", "splash"];
const INTRO_DEFAULT = { light: "seq", dark: "seq", green: "seq", system: "seq" };   // seq = the watching-eye opening sequence
const DEBUG = PARAMS.get("debug") === "1";
const INTRO = INTROS.includes(PARAMS.get("intro")) ? PARAMS.get("intro") : INTRO_DEFAULT[LOOK] || "head";

// receipt printer: 80 mm roll by default (?paper=58 for 58 mm), prints by itself at the end (?print=0 to stop).
// Printing goes through the local server (_serve.py, POST /print), which sends raw ESC/POS to the printer.
const PAPER = PARAMS.get("paper") === "58" ? 58 : 80;
const RCOLS = 48, RK = 16;   // 48 characters a line (tested on the POS80, 2026-12-06), label column 16
// auto-print only on the installation Mac (localhost); on the public link the receipt just shows on screen
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname) && PARAMS.get("usb") !== "1";
let AUTO_PRINT = PARAMS.get("print") === "1" || (LOCAL && PARAMS.get("print") !== "0");
// on the GitHub link (Chrome app on the installation iMac): prints by itself once a USB printer was picked with U
if (!LOCAL && PARAMS.get("print") !== "0") printerPaired().then((y) => { if (y) AUTO_PRINT = true; });
function toast(t) {
  const el = document.createElement("div");
  el.textContent = t;
  el.style.cssText = "position:fixed;left:50%;bottom:40px;transform:translateX(-50%);z-index:999;background:#fff;color:#000;font:16px 'IBM Plex Mono',monospace;padding:8px 14px;letter-spacing:.05em";
  document.body.appendChild(el); setTimeout(() => el.remove(), 3000);
}
document.documentElement.style.setProperty("--paper", PAPER === 58 ? "48mm" : "72mm");
if (LOOK !== "current") document.body.dataset.look = LOOK;   // the old demo stays untouched
if (V3) {
  document.body.dataset.look = "v3";
  document.querySelector(".top span").textContent = "HUMANITY ASSESSMENT UNIT";
} else if (V2) {
  document.body.dataset.look = "v2"; document.body.dataset.font = FONT;
  document.querySelector(".top span").textContent = "VERIFICATION UNIT";
}
// feedback 4 Dec: V2 (green) is laid out exactly like V3, full bleed; both use the Swiss system in v3.css
if (V2) document.body.dataset.swiss = "";
if (V2 && PARAMS.get("bands") === "1") document.body.dataset.bands = "";   // the old solid bands on the face screen, to compare
document.querySelector(`#switch [data-l="${V3 ? "v3" : V2 ? "v2" : LOOK}"]`)?.classList.add("on");
document.querySelectorAll("#switch [data-i]").forEach((a) => {
  a.href = `?look=${LOOK === "current" ? "light" : LOOK}&intro=${a.dataset.i}`;
  if (LOOK !== "current" && a.dataset.i === INTRO) a.classList.add("on");
});

const LOOKS = {
  // green phosphor: camera turned green monochrome, glowing numbered points
  dark: {
    bg: "#000",
    ink: "150,255,150",
    numInk: "#031a06",
    cam: "grayscale(1) contrast(1.3) brightness(0.8)",
    tint: "rgb(150,255,150)",
    dim: 0.3,
    grain: 0.12,
    glow: true,
    split: false,
  },
  // black & white photo, white numbered points, text in black bands
  light: {
    bg: "#0b0b0b",
    ink: "11,11,11",
    numInk: "#0b0b0b",
    cam: "grayscale(1) contrast(1.4) brightness(1.04)",
    tint: null,
    dim: 0,
    grain: 0.05,
    glow: false,
    split: false,
  },
  // green room: the whole screen is lit green and lights the room, dark text and points
  green: {
    bg: "rgb(120,250,120)",
    ink: "6,40,10",
    numInk: "rgb(120,250,120)",
    cam: "grayscale(1) contrast(1.15) brightness(1.2)",
    tint: "rgb(120,250,120)",
    lift: "rgb(24,84,30)",
    dim: 0,
    grain: 0.08,
    glow: false,
    split: false,
  },
  // 2000s office face-matching software: colour low-res webcam, red/blue boxes, X on the eyes
  // V3: blue duotone camera (shadows crash-screen blue, highlights near white), white numbered points
  v3: { bg: "#0100d5", ink: "242,242,242", numInk: "#0100d5", cam: "grayscale(1) contrast(1.5) brightness(1.05)", eyeCam: "grayscale(1) contrast(2.1) brightness(1.1)", duo: true, tint: null, dim: 0, grain: 0.07, glow: false, split: false },
  system: { bg: "#d4d0c8", ink: "0,0,0", numInk: "#000", cam: "none", tint: null, dim: 0, grain: 0, glow: false, split: false },
};
const L = V3 ? LOOKS.v3 : V2 ? { ...LOOKS.dark, glow: false } : LOOKS[LOOK] || null;   // V2 draws the camera like DARK (green phosphor)
const LT = LOOK === "light" && !V2;   // the light look's own drawing (white dots, grotesque numbers)
// machine sounds for the new looks, the whole way through (hum, typing, verdict tones, shutter)
const sound = L ? createSound() : null;
// TV grain on every text-only screen, in the look's ink colour
const GRAIN_INK = { dark: [150, 255, 150], light: [11, 11, 11], green: [6, 43, 10], system: [0, 0, 0] };
const grain = L ? createGrain($("grain"), V3 ? [242, 242, 242] : V2 ? GRAIN_INK.dark : GRAIN_INK[LOOK], LOOK === "system" && !V2 ? 0.14 : 0.26, false, true) : null;
grain?.show();   // the noise stays on the whole time, over the full screen
// V3: a second layer of blue speckles, invisible on the blue but visible on everything white (text, receipt), so the grain sits over all of it
const grain2 = V3 ? createGrain($("grain2"), [1, 0, 213], 0.3, false, false) : null;
grain2?.show();

// 16 points, numbered 0-15 like the moodboard (forehead, brows, eyes, cheeks, nose, mouth, jaw, chin)
const DOTS = [10, 109, 338, 105, 55, 285, 334, 33, 263, 234, 454, 1, 132, 361, 13, 152];
const HL = { eyes: [7, 8], mouth: [14], sad: [4, 5, 14] };
const subjectNo = String(Math.floor(1000 + Math.random() * 9000));
$("subject").textContent = `SUBJECT ${subjectNo}`;

let landmarker = null;
let face = null;          // latest landmarks (normalized)
let shapes = {};          // latest blendshape scores by name
let highlight = null;     // "eyes" | "mouth" | null: which label to emphasise
let frame = 0;
let view = null;          // smoothed lock-on transform

// ---------- tiny async helpers for the test script ----------
const waiters = [];
const until = (pred) => new Promise((resolve) => waiters.push({ pred, resolve }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// every text types at the same speed as the boot lines of the opening sequence
const TYPE_MS = 14, LINE_MS = 120;
// time to read and to understand: how long text screens stay, and the shortest any round may last
// V2 is about a third faster (feedback: "the time between texts is sometimes a little too long")
// V3 (feedback 4 Dec: "it changes before the other thing has even finished"): back to a calmer pace
const readTime = V3
  ? (...t) => Math.max(2800, 1500 + t.join(" ").length * 55)
  : V2
  ? (...t) => Math.max(2000, 1100 + t.join(" ").length * 45)
  : (...t) => Math.max(2800, 1600 + t.join(" ").length * 60);   // ms to read a text screen
// V3 still: the eye wall reaches 8 x 8 at 3.4 s, then holds it ~5 s
const MIN_ROUND = V3 ? { still: 8500, blink: 6000, smile: 5000 } : V2 ? { still: 4500, blink: 4500, smile: 4000 } : { still: 6000, blink: 6000, smile: 5000 };
const atLeast = (ms, ...waits) => Promise.all([sleep(ms), ...waits]);
let sayToken = 0;
function caretOn(el) {
  document.querySelectorAll(".cur").forEach((e) => e.classList.remove("cur"));
  if (el) el.classList.add("cur");
}
async function typeTo(el, text, token, ms) {
  if (V2 || V3) return typeInPlace(el, text, token, ms);   // letters appear where they stay
  for (const ch of text) {
    if (token !== sayToken) return false;
    el.textContent += ch;
    if (ch !== " " && ch !== ".") sound?.tick();
    await sleep(ms);
  }
  return true;
}

// V2: the whole line is laid out first (invisible), then the letters appear where they will stay,
// so centred text never slides or re-wraps while it types
async function typeInPlace(el, text, token, ms) {
  const chars = [...text];
  el.classList.add("typing");
  el.textContent = "";
  const shown = document.createElement("span"), caret = document.createElement("i"), ghost = document.createElement("span");
  caret.className = "caret"; ghost.className = "ghost";
  ghost.textContent = text;
  el.append(shown, caret, ghost);
  for (let i = 0; i < chars.length; i++) {
    if (token !== sayToken) { el.classList.remove("typing"); return false; }
    shown.textContent += chars[i];
    ghost.textContent = chars.slice(i + 1).join("");
    if (chars[i] !== " " && chars[i] !== ".") sound?.tick();
    await sleep(ms);
  }
  el.classList.remove("typing");
  el.textContent = text;
  return true;
}

async function say(a, b = "") {
  const token = ++sayToken;
  line1.textContent = "";
  line2.textContent = "";
  if (L) {
    if ((V2 || V3) && b) { const gh = document.createElement("span"); gh.className = "ghost"; gh.textContent = b; line2.append(gh); }
    caretOn(line1);
    if (!(await typeTo(line1, a, token, TYPE_MS))) return;
    if (b) { await sleep(LINE_MS); caretOn(line2); await typeTo(line2, b, token, TYPE_MS); }
    return;
  }
  for (const ch of a) {
    if (token !== sayToken) return;
    line1.textContent += ch;
    await sleep(28);
  }
  line2.textContent = b;
}

// verdicts: in the minimal looks they take over the whole screen (moodboard 2, inverted)
// text-only screens: the camera disappears, the line types out alone
// append = keep the previous lines above (dimmed) and continue under them, like a terminal log
// opts.entry: the typing field and its hint are laid out (invisible) before the question types, so nothing moves
async function terminal(a, b = "", append = false, opts = {}) {
  const token = ++sayToken;
  const f1 = $("flash1"), f2 = $("flash2"), prev = $("flashPrev");
  if (append && $("flash").classList.contains("on") && LOOK !== "system" && !V2 && !V3) {   // V2/V3: one screen at a time, no log above
    for (const el of [f1, f2]) {
      if (!el.textContent) continue;
      const p = document.createElement("p");
      p.className = el === f1 ? "pl1" : "pl2";
      p.textContent = el.textContent;
      prev.append(p);
    }
    prev.append(Object.assign(document.createElement("p"), { className: "gap", innerHTML: "&nbsp;" }));
    while (prev.children.length > (V2 ? 3 : 6)) prev.firstChild.remove();   // keep the last two blocks (V2, centred: one)
  } else prev.replaceChildren();
  line1.textContent = "";
  line2.textContent = "";
  const wasOn = $("flash").classList.contains("on");
  if (V3 && wasOn && (f1.textContent || f2.textContent)) {   // V3: the old text goes, a beat of empty blue, then the new one
    f1.textContent = ""; f2.textContent = ""; caretOn(null);
    await sleep(550);
    if (token !== sayToken) return;
  }
  f1.textContent = "";
  f2.textContent = "";
  if (!wasOn) glitch();
  $("flash").classList.add("on");
  grain?.show();
  if ((V2 || V3) && b) { f2.innerHTML = ""; const gh = document.createElement("span"); gh.className = "ghost"; gh.textContent = b; f2.append(gh); }
  let pending = [];
  if (opts.entry) {
    $("flash").querySelectorAll(".enter-hint").forEach((h) => h.remove());
    const hint = Object.assign(document.createElement("p"), { className: "enter-hint pending", textContent: "PRESS ENTER TO CONFIRM" });
    f2.classList.add("entry", "pending");
    f2.after(hint);
    pending = [f2, hint];
  }
  caretOn(f1);
  if (!(await typeTo(f1, a, token, TYPE_MS))) return;
  pending.forEach((el) => el.classList.remove("pending"));
  if (b) { await sleep(LINE_MS); caretOn(f2); await typeTo(f2, b, token, TYPE_MS); }
}
function terminalOff() {
  if ($("flash").classList.contains("on")) glitch();
  $("flash").classList.remove("on");
  $("flashPrev").replaceChildren();
  caretOn(null);
}
// instructions: first alone on a text screen, then cut to the face with the line kept small at the top
async function instruct(a, b = "") {
  if (!L) return say(a, b);
  await terminal(a, b, true);
  await sleep(readTime(a, b));
  terminalOff();
  ++sayToken;
  line1.textContent = a;
  line2.textContent = b;
  caretOn(b ? line2 : line1);
}
// positive feedback: a text screen like the verdicts, with a soft blip instead of the low tones
async function notice(a, b = "") {
  if (!L) return say(a, b);
  sound?.blip();
  await terminal(a, b, true);
  await sleep(readTime(a, b));   // stays on: the next instruction continues on the same screen
}
async function verdict(a, b = "") {
  sound?.deny();
  if (!L) return say(a, b);
  await terminal(a, b, true);
  await sleep(readTime(a, b));   // stays on: what comes next continues on the same screen
}

// ---------- measurements ----------
const dist = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function eyeOpen(up, low, a, b) {
  return clamp01((dist(face[up], face[low]) / dist(face[a], face[b])) * 2.6);
}

const noseHist = [];
function stability() {
  if (!face) return 0;
  const n = face[1];
  noseHist.push({ x: n.x, y: n.y });
  if (noseHist.length > 20) noseHist.shift();
  let move = 0;
  for (let i = 1; i < noseHist.length; i++) move += dist(noseHist[i], noseHist[i - 1]);
  move /= Math.max(1, noseHist.length - 1);
  const w = dist(face[234], face[454]) || 0.3;
  return clamp01(1 - (move / w) * 40);
}

const s = (k) => shapes[k] || 0;
const blink = () => (s("eyeBlinkLeft") + s("eyeBlinkRight")) / 2;
const smile = () => (s("mouthSmileLeft") + s("mouthSmileRight")) / 2;
const frown = () => (s("mouthFrownLeft") + s("mouthFrownRight")) / 2;
const sadness = () => clamp01(frown() * 1.6 + s("browInnerUp") * 0.9 + s("mouthPressLeft") * 0.3);

let stab = 0;

// ---------- drawing: normal camera, slightly grainy and washed out ----------
const CAM_FILTER = "saturate(0.22) contrast(1.08) brightness(0.92)";
const GRAIN = 0.16;        // 0 = clean, 0.3 = heavy

let W = 0, H = 0, u = 1;   // canvas size in device pixels, u = one design unit
function fit() {
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  W = canvas.width = Math.round(r.width * dpr);
  H = canvas.height = Math.round(r.height * dpr);
  u = (screenEl.getBoundingClientRect().height * dpr) / 600;   // one unit = 1/600 of the screen, not of the canvas
}
window.addEventListener("resize", fit);

// a few frames of random noise, re-used with random offsets = moving film grain
const grainTiles = Array.from({ length: 4 }, () => {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const img = g.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
});

// camera framing: gently zooms in and follows the face, shared by video and dots
function updateView() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const RW = L && L.split ? W / 2 : W;   // width of the camera area
  const cover = Math.max(RW / vw, H / vh);
  let target = { sc: cover, cx: vw / 2, cy: vh / 2, tx: RW / 2, ty: H / 2 };
  if (face && LOOK !== "system") {
    let y0 = Infinity, y1 = -Infinity, x0 = Infinity, x1 = -Infinity;
    for (const p of face) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    target = {
      sc: Math.max(cover, (H * (L ? 0.46 : 0.5)) / Math.max(1, (y1 - y0) * vh)),
      cx: ((x0 + x1) / 2) * vw,
      cy: ((y0 + y1) / 2) * vh,
      tx: L ? RW * 0.5 : W * 0.42,
      ty: V3 ? H * (555 / 1080) : H * 0.5,   // V3: the middle of the camera area between the bands (150 to 960)
    };
  }
  // keep the camera image covering the whole screen (no black edges when zoomed)
  const sc = target.sc;
  target.cx = Math.min(Math.max(target.cx, (RW - target.tx) / sc), vw - target.tx / sc);
  target.cy = Math.min(Math.max(target.cy, target.ty / sc), vh - (H - target.ty) / sc);
  if (!view) view = { ...target };
  for (const k in target) view[k] += (target[k] - view[k]) * 0.08;
}

// landmark (normalised) -> screen pixel, mirrored like a mirror
function proj(p) {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  return { x: view.tx - (p.x * vw - view.cx) * view.sc, y: view.ty + (p.y * vh - view.cy) * view.sc };
}

function drawCamera() {
  ctx.save();
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  ctx.filter = CAM_FILTER;
  ctx.setTransform(-view.sc, 0, 0, view.sc, view.tx + view.cx * view.sc, view.ty - view.cy * view.sc);
  ctx.drawImage(video, 0, 0);
  ctx.restore();

  // grain
  const tile = grainTiles[frame % grainTiles.length];
  ctx.save();
  ctx.globalAlpha = GRAIN;
  ctx.globalCompositeOperation = "overlay";
  const ox = Math.random() * 256, oy = Math.random() * 256;
  const sz = 256 * Math.max(1, u * 0.8);
  for (let y = -oy; y < H; y += sz) for (let x = -ox; x < W; x += sz) ctx.drawImage(tile, x, y, sz, sz);
  ctx.restore();

  // slight darkening so the dots read on top
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.fillRect(0, 0, W, H);
}

function drawConnections(P, conns, alpha, width) {
  ctx.strokeStyle = `rgba(${INK},${alpha})`;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const c of conns) {
    const a = P[c.start], b = P[c.end];
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();
}

// small text on a black tag so it reads over the camera image
function label(text, x, y, align, strong) {
  ctx.font = `500 ${10.5 * u}px "IBM Plex Mono", monospace`;
  const w = ctx.measureText(text).width;
  const left = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
  const padX = 4 * u, h = 15 * u;
  ctx.fillStyle = strong ? `rgb(${INK})` : "rgba(0,0,0,0.85)";
  ctx.fillRect(left - padX, y - h + 4 * u, w + padX * 2, h);
  ctx.fillStyle = strong ? "#000" : `rgb(${INK})`;
  ctx.textAlign = "left";
  ctx.fillText(text, left, y);
}

// ---------- minimal looks: camera + 16 numbered points ----------
function drawCameraLook() {
  const RW = L.split ? W / 2 : W;
  ctx.save();
  ctx.fillStyle = L.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.beginPath();
  ctx.rect(0, 0, RW, H);
  ctx.clip();
  ctx.filter = V3 ? "none" : L.cam;
  ctx.setTransform(-view.sc, 0, 0, view.sc, view.tx + view.cx * view.sc, view.ty - view.cy * view.sc);
  ctx.drawImage(video, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = "none";
  if (V3) grade(ctx, RW, H);
  if (L.duo) duotone(ctx, RW, H);
  camFx(RW);
  if (silhouette) drawSilhouette();
  ctx.restore();
}

// the stillness test: a head-and-shoulders outline over the camera. Dashed while the head moves, solid once it is still.
let silhouette = false;
function drawSilhouette() {
  const lw = Math.max(2, H / 540), cx = W / 2, cy = H * 0.42, ry = H * 0.24, rx = ry * 0.76;
  const still = face && stab > 0.8;
  ctx.save();
  ctx.strokeStyle = "rgba(242,242,242,0.95)";
  ctx.lineWidth = lw;
  ctx.setLineDash(still ? [] : [lw * 6, lw * 6]);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  const neck = cy + ry * 0.93, sh = cy + ry * 1.45;
  for (const d of [-1, 1]) {
    ctx.moveTo(cx + d * rx * 0.42, neck);
    ctx.quadraticCurveTo(cx + d * rx * 0.46, sh - ry * 0.12, cx + d * rx * 1.25, sh);
    ctx.quadraticCurveTo(cx + d * rx * 2.25, sh + ry * 0.12, cx + d * rx * 2.4, H + lw);
  }
  ctx.stroke();
  ctx.restore();
}

// V3 camera colour, to compare (7 Dec): ?cam=blue (duotone, the default) · faded (black and white, a faint blue in the shadows)
// · bw (plain black and white) · hard (black and white, high contrast). On the filming page: C switches.
const CAM_TINTS = ["blue", "faded", "bw", "hard"];
let camTint = CAM_TINTS.includes(PARAMS.get("cam")) ? PARAMS.get("cam") : "blue";
// Safari ignores ctx.filter, so V3 makes its grey and contrast with blend modes instead (same result in Chrome and Safari)
const gradeTmp = document.createElement("canvas");
function grade(g, w, h) {
  g.save();
  g.globalCompositeOperation = "saturation"; g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);   // all colour out
  const passes = camTint === "hard" ? 3 : 1, alpha = camTint === "hard" ? 1 : camTint === "blue" ? 0.7 : 0.4;
  if (gradeTmp.width !== g.canvas.width || gradeTmp.height !== g.canvas.height) { gradeTmp.width = g.canvas.width; gradeTmp.height = g.canvas.height; }
  const t = gradeTmp.getContext("2d");
  g.globalCompositeOperation = "overlay"; g.globalAlpha = alpha;
  for (let i = 0; i < passes; i++) {                                                           // contrast: the picture over itself
    t.clearRect(0, 0, w, h); t.drawImage(g.canvas, 0, 0, w, h, 0, 0, w, h);
    g.drawImage(gradeTmp, 0, 0, w, h, 0, 0, w, h);
  }
  if (camTint === "hard") { g.globalCompositeOperation = "screen"; g.globalAlpha = 0.12; g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); }
  g.restore();
}
// the dark grain layer is blue speckles; with a black and white camera it turns grey, or it would tint the picture blue (css)
const markTint = () => { document.body.dataset.cam = camTint; };
markTint();
// grey camera -> the chosen tint. "blue": black becomes the screen blue, white stays near white (like the wall of eyes)
function duotone(g, w, h) {
  if (camTint === "bw" || camTint === "hard") return;
  g.save();
  if (camTint === "faded") {
    g.globalCompositeOperation = "screen"; g.globalAlpha = 0.22; g.fillStyle = "rgb(1,0,213)"; g.fillRect(0, 0, w, h);
  } else {
    g.globalCompositeOperation = "multiply"; g.fillStyle = "rgb(205,234,255)"; g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = "screen"; g.fillStyle = "rgb(1,0,213)"; g.fillRect(0, 0, w, h);
  }
  g.restore();
}

// V3: a short horizontal tear on every cut (canvas strips shifted sideways; the text layer jitters in CSS)
let tearUntil = 0;
function glitch(ms = 220, force = false) {
  if (!V3 || !force) return;   // feedback 4 Dec ("jumpy"): ordinary cuts fade now; only the crash still tears
  tearUntil = performance.now() + ms;
  screenEl.classList.remove("glitch");
  void screenEl.offsetWidth;
  screenEl.classList.add("glitch");
  setTimeout(() => screenEl.classList.remove("glitch"), ms);
}
function tear() {
  if (performance.now() > tearUntil) return;
  for (let i = 0; i < 6; i++) {
    const sh = H * (0.01 + Math.random() * 0.05), sy = Math.random() * (H - sh), off = (Math.random() * 2 - 1) * W * 0.04;
    ctx.drawImage(canvas, 0, sy, W, sh, off, sy, W, sh);
  }
}

// tint, lift, dim and grain over the camera area (shared by the face view and the eye views)
function camFx(RW) {
  ctx.save();
  if (L.tint) {
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = L.tint;
    ctx.fillRect(0, 0, RW, H);
    ctx.globalCompositeOperation = "source-over";
  }
  if (L.lift) {                 // lift the blacks so the screen stays green and bright
    ctx.globalCompositeOperation = "lighten";
    ctx.fillStyle = L.lift;
    ctx.fillRect(0, 0, RW, H);
    ctx.globalCompositeOperation = "source-over";
  }
  if (L.dim) {
    ctx.fillStyle = `rgba(0,0,0,${L.dim})`;
    ctx.fillRect(0, 0, RW, H);
  }
  const tile = grainTiles[frame % grainTiles.length];
  ctx.globalAlpha = L.grain;
  ctx.globalCompositeOperation = "overlay";
  const ox = Math.random() * 256, oy = Math.random() * 256;
  const sz = 256 * Math.max(1, u * 0.8);
  for (let y = -oy; y < H; y += sz) for (let x = -ox; x < RW; x += sz) ctx.drawImage(tile, x, y, sz, sz);
  ctx.restore();
}

// ---------- V2 eye views: one huge close-up of the visitor's own eye, or a wall of the same eye ----------
let viewMode = "face";    // "face" | "eye" | "eyes" | V3: "dive" (push into one eye, then it multiplies)
let viewT0 = 0;
function setView(m) {
  if (m !== viewMode) { viewT0 = performance.now(); eyeCrop = null; glitch(); }
  viewMode = m;
  document.body.dataset.mode = m;   // V3: the blue bands slide away for the eye shots
}
let eyeCrop = null;       // smoothed crop in video pixels
const eyePx = document.createElement("canvas");   // the eye is drawn at 320 px wide, then blown up with hard pixels
function drawEyeView() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const grid = viewMode === "eyes" ? { c: 4, r: 3 } : { c: 1, r: 1 };
  const cw = W / grid.c, chh = H / grid.r;
  const a = face[33], b = face[133], c = face[468];   // corners and iris of one eye
  const ew = Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh);
  const sw = ew * (viewMode === "eye" ? 2.4 : 2.3), sh = sw * (chh / cw);
  const t = { x: c.x * vw - sw / 2, y: c.y * vh - sh / 2, w: sw, h: sh };
  if (!eyeCrop || eyeCrop.mode !== viewMode) eyeCrop = { ...t, mode: viewMode };
  for (const k of ["x", "y", "w", "h"]) eyeCrop[k] += (t[k] - eyeCrop[k]) * 0.2;
  const pw = 320, ph = Math.round((320 * H) / W);
  if (eyePx.width !== pw || eyePx.height !== ph) { eyePx.width = pw; eyePx.height = ph; }
  const e = eyePx.getContext("2d");
  const pcw = pw / grid.c, pch = ph / grid.r;
  e.save();
  e.fillStyle = L.bg;
  e.fillRect(0, 0, pw, ph);
  e.filter = "grayscale(1) contrast(1.9) brightness(0.95)";
  for (let r = 0; r < grid.r; r++) for (let q = 0; q < grid.c; q++) {
    e.save();
    e.translate(q * pcw + pcw, r * pch);
    e.scale(-1, 1);                                     // mirrored, like the face view
    e.drawImage(video, eyeCrop.x, eyeCrop.y, eyeCrop.w, eyeCrop.h, 0, 0, pcw, pch);
    e.restore();
  }
  e.restore();
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(eyePx, 0, 0, W, H);
  ctx.restore();
  camFx(W);
  if (grid.c > 1) {                                    // black gutters between the cells, 2 virtual px
    const gw = Math.max(1, (W / 640) * 2);
    ctx.fillStyle = L.bg;
    for (let q = 1; q < grid.c; q++) ctx.fillRect(q * cw - gw / 2, 0, gw, H);
    for (let r = 1; r < grid.r; r++) ctx.fillRect(0, r * chh - gw / 2, W, gw);
  }
}

// ---------- V3 eye cinema ----------
// "dive": the camera pushes from the face into one eye (1.9 s), holds, then the eye multiplies 2 x 2 -> 4 x 4 -> 8 x 8.
//         Every cell shows the eye a few frames later than its neighbour, so a blink ripples across the wall.
// "eye":  the same push-in, then one huge eye that keeps creeping closer.
const RING = 40, ring = [];   // the last frames of the eye, small and grey
let ringAt = 0, lastGrid = 1;
let wallNow = false;   // filming page: the grid is there at once, no build-up
let wallMax = 8;              // how far the eye multiplies: 8 (2 -> 4 -> 8) or 3 (one step, like the 3 x 3 monitor wall)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function drawEyeV3() {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const t = performance.now() - viewT0, asp = W / H;
  const a = face[33], b = face[133], c = face[468];
  const ew = Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh);
  // Kai, 4 Dec: the zoom is never seen. The shot is already one eye, full screen, when it appears;
  // the clock (viewT0) restarts when the text screen in front of it goes, so the multiplying starts on the cut
  const to = { x: c.x * vw, y: c.y * vh, w: ew * 2.6 };
  if (!eyeCrop) eyeCrop = { ...to };
  for (const k of ["x", "y", "w"]) eyeCrop[k] += (to[k] - eyeCrop[k]) * 0.25;   // the eye itself is followed smoothly
  const creep = 1 + t / (viewMode === "eye" ? 40000 : 60000);                   // then it keeps creeping closer
  const w = eyeCrop.w / creep;
  const crop = { x: eyeCrop.x - w / 2, y: eyeCrop.y - w / asp / 2, w, h: w / asp };
  const covered = $("flash").classList.contains("on") || !$("dump").hidden;
  if (covered) viewT0 = performance.now();                                    // nothing starts while a text screen hides it

  // Kai 4 Dec: get to the big wall quicker, then stay on it longer (1 eye 1.6 s, 2x2 0.9 s, 4x4 0.9 s, then 8x8)
  const grid = viewMode === "eye" ? 1 : wallNow ? wallMax : t < 1600 ? 1 : wallMax === 3 ? 3 : t < 2500 ? 2 : t < 3400 ? 4 : 8;
  if (grid !== lastGrid) { lastGrid = grid; if (grid > 1) { sound?.shutter(); glitch(160); } }

  // keep the recent frames of the eye (for the delayed cells)
  if (grid > 1 || t > 800) {
    let f = ring[ringAt % RING];
    if (!f) { f = document.createElement("canvas"); f.width = 480; f.height = Math.round(480 / asp); ring[ringAt % RING] = f; }
    const g = f.getContext("2d");
    g.save(); g.filter = V3 ? "none" : L.eyeCam; g.translate(f.width, 0); g.scale(-1, 1);
    g.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, f.width, f.height);
    g.restore();
    ringAt++;
  }

  ctx.save();
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  if (grid === 1) {
    ctx.filter = V3 ? "none" : L.eyeCam;
    ctx.translate(W, 0); ctx.scale(-1, 1);
    ctx.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, W, H);
  } else {
    const cw = W / grid, ch = H / grid, step = grid === 2 ? 5 : grid <= 4 ? 4 : 2;
    for (let r = 0; r < grid; r++) for (let q = 0; q < grid; q++) {
      const back = Math.min(RING - 1, ringAt - 1, (r + q) * step);
      const f = ring[(ringAt - 1 - back + RING * 4) % RING];
      if (f) ctx.drawImage(f, q * cw, r * ch, cw, ch);
    }
  }
  ctx.restore();
  grade(ctx, W, H);
  duotone(ctx, W, H);
  camFx(W);
  if (grid > 1) {                                   // blue gutters, like the frames of a monitor wall
    const gw = Math.max(2, H / 540);   // the system's 2 px line
    ctx.fillStyle = L.bg;
    for (let i = 1; i < grid; i++) { ctx.fillRect((i * W) / grid - gw / 2, 0, gw, H); ctx.fillRect(0, (i * H) / grid - gw / 2, W, gw); }
  }
}

let smooth = null;   // smoothed screen positions of the 16 points
// V3 sizes in px of the 1920 x 1080 grid (one canvas unit u = 1/600 of the screen height)
const gu = (px) => (px * u * 600) / 1080;
function numberedDot(x, y, n, hot) {
  if (V2) {   // feedback 4 Dec, smaller: 18 across (was a whole line), number 10, hot = a 2 px ring
    const r = gu(9);
    ctx.fillStyle = `rgb(${L.ink})`;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    if (hot) { ctx.lineWidth = gu(2); ctx.strokeStyle = `rgb(${L.ink})`; ctx.beginPath(); ctx.arc(x, y, r + gu(6), 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = V3 ? L.numInk : "#000";
    ctx.font = V3 ? `500 ${gu(10)}px "IBM Plex Mono", monospace` : `${gu(7)}px ${FONTS[FONT]}, monospace`;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(n), x, y + gu(1));
    return;
  }
  const r = (hot ? 6 : 4.5) * u;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (LT) {                            // light: white disc, black number (moodboard 5)
    ctx.fillStyle = hot ? "#0b0b0b" : "#fff";
    ctx.fill();
    ctx.fillStyle = hot ? "#fff" : L.numInk;
  } else {                             // dark: phosphor disc, dark number
    ctx.fillStyle = `rgb(${L.ink})`;
    ctx.fill();
    if (hot) { ctx.lineWidth = 1 * u; ctx.strokeStyle = `rgb(${L.ink})`; ctx.beginPath(); ctx.arc(x, y, r + 4 * u, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = L.numInk;
  }
  ctx.shadowBlur = 0;
  const lt = LT;
  ctx.font = `${lt ? 600 : 500} ${(lt ? 5 : 5.5) * u}px ${lt ? '"Helvetica Neue", Helvetica, Arial, sans-serif' : '"IBM Plex Mono", monospace'}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), x, y + 0.5 * u);
}

function hotValue() {
  if (highlight === "eyes") return (eyeOpen(159, 145, 33, 133) + eyeOpen(386, 374, 362, 263)) / 2;
  if (highlight === "mouth") return smile();
  if (highlight === "sad") return sadness();
  return null;
}

// ---------- SYSTEM: soft colour webcam + red head box, navy eye box, green/yellow X ----------
const lowres = document.createElement("canvas");
let jbox = null;
function drawSystem() {
  const lw = 240, lh = Math.max(1, Math.round((240 * H) / W));
  if (lowres.width !== lw || lowres.height !== lh) { lowres.width = lw; lowres.height = lh; }
  const g = lowres.getContext("2d");
  const k = lw / W;
  g.save();
  g.filter = "saturate(0.72) contrast(0.92) brightness(1.06)";
  g.setTransform(-view.sc * k, 0, 0, view.sc * k, (view.tx + view.cx * view.sc) * k, (view.ty - view.cy * view.sc) * k);
  g.drawImage(video, 0, 0);
  g.restore();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(lowres, 0, 0, W, H);
  ctx.fillStyle = "rgba(40,95,110,0.07)";       // cool office fluorescent cast
  ctx.fillRect(0, 0, W, H);
  if (!face) { jbox = null; return; }

  const P = (i) => proj(face[i]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of face) { const p = proj(q); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const fw = x1 - x0, fh = y1 - y0;
  const e1 = P(33), e2 = P(263);
  const ex0 = Math.min(e1.x, e2.x), ex1 = Math.max(e1.x, e2.x), ed = ex1 - ex0;
  const t = {
    ox0: x0 - fw * 0.1, ox1: x1 + fw * 0.1, oy0: y0 - fh * 0.16, oy1: y1 + fh * 0.02,
    ix0: ex0 - ed * 0.2, ix1: ex1 + ed * 0.2, iy0: Math.min(P(105).y, P(334).y) - ed * 0.14, iy1: P(17).y + ed * 0.12,
  };
  if (!jbox) jbox = { ...t };
  for (const key in t) jbox[key] += (t[key] - jbox[key]) * 0.35;

  const lw2 = Math.max(2, 2.2 * u);
  ctx.lineWidth = lw2;
  ctx.strokeStyle = "#b5161c";
  ctx.strokeRect(jbox.ox0, jbox.oy0, jbox.ox1 - jbox.ox0, jbox.oy1 - jbox.oy0);
  ctx.strokeStyle = "#1a2580";
  ctx.strokeRect(jbox.ix0, jbox.iy0, jbox.ix1 - jbox.ix0, jbox.iy1 - jbox.iy0);

  // X on each eye: thick green on the left one, thin yellow on the right one
  const eyes = [P(468), P(473)].sort((a, b) => a.x - b.x);
  const big = highlight === "eyes" ? 1.5 : 1;
  const cross = (p, r, w, col) => {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(p.x - r, p.y - r); ctx.lineTo(p.x + r, p.y + r);
    ctx.moveTo(p.x + r, p.y - r); ctx.lineTo(p.x - r, p.y + r);
    ctx.stroke();
  };
  cross(eyes[0], ed * 0.09 * big, Math.max(3, ed * 0.05), "#1f9a2c");
  cross(eyes[1], ed * 0.09 * big, Math.max(2, ed * 0.022), "#f2d21b");
  ctx.lineCap = "butt";

  // during the mouth tests: a small navy bracket box on the mouth
  if (highlight === "mouth" || highlight === "sad") {
    const a = P(61), b = P(291), m0 = P(0), m1 = P(17);
    const mx0 = Math.min(a.x, b.x) - ed * 0.08, mx1 = Math.max(a.x, b.x) + ed * 0.08;
    ctx.strokeStyle = "#1a2580"; ctx.lineWidth = Math.max(1.5, 1.4 * u);
    ctx.setLineDash([4 * u, 3 * u]);
    ctx.strokeRect(mx0, m0.y - ed * 0.06, mx1 - mx0, m1.y - m0.y + ed * 0.1);
    ctx.setLineDash([]);
  }
}

// ---------- past subjects: the "match results" are the people who sat here before ----------
const STORE = "vm_subjects";
function loadSubjects() {
  try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch { return []; }
}
function saveSubject() {
  try {
    if (!face || !video.videoWidth) return;
    const vw = video.videoWidth, vh = video.videoHeight;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (const p of face) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const fw = (x1 - x0) * vw, fh = (y1 - y0) * vh;
    const cw = fw * 2.9, ch = cw * 0.8;                       // landscape bust, like an ID photo
    const sx = ((x0 + x1) / 2) * vw - cw / 2, sy = y0 * vh - fh * 0.45;
    const c = document.createElement("canvas");
    c.width = 200; c.height = 160;
    const g = c.getContext("2d");
    g.translate(200, 0); g.scale(-1, 1);
    g.filter = "saturate(0.75)";
    g.drawImage(video, sx, sy, cw, ch, 0, 0, 200, 160);
    const list = loadSubjects();
    list.unshift({ id: subjectNo, img: c.toDataURL("image/jpeg", 0.7) });
    localStorage.setItem(STORE, JSON.stringify(list.slice(0, 9)));
  } catch { /* storage full or blocked: skip */ }
}
function fillMatches(list) {
  for (let i = 0; i < 3; i++) {
    const m = list[i], img = $(`mimg${i}`);
    if (!img) return;
    $(`mid${i}`).textContent = m ? m.id.padStart(8, "0") : "";
    if (m) { img.src = m.img; img.hidden = false; } else img.hidden = true;
  }
}
const shuffled = (a) => a.map((v) => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
async function searchMatches() {
  const all = loadSubjects();
  if (!all.length) { fillMatches([]); return; }
  const t0 = performance.now();
  while (performance.now() - t0 < 1800) { fillMatches(shuffled(all)); await sleep(110); }
  fillMatches(shuffled(all));
}

function drawLook() {
  if (LOOK === "system") return drawSystem();
  if (V3 && viewMode !== "face" && face) { smooth = null; drawEyeV3(); return tear(); }
  if (V2 && viewMode !== "face" && face) { smooth = null; return drawEyeView(); }
  drawCameraLook();
  if (!face) { smooth = null; return tear(); }
  const pts = DOTS.map((i) => proj(face[i]));
  if (!smooth) smooth = pts.map((p) => ({ ...p }));
  else smooth.forEach((s, i) => { s.x += (pts[i].x - s.x) * 0.45; s.y += (pts[i].y - s.y) * 0.45; });

  const hot = HL[highlight] || [];
  const RW = L.split ? W / 2 : W;

  ctx.save();
  if (L.glow) { ctx.shadowColor = `rgba(${L.ink},0.7)`; }
  // points on the face
  smooth.forEach((p, n) => {
    if (L.glow) ctx.shadowBlur = 10 * u;
    numberedDot(p.x, p.y, n, hot.includes(n));
  });

  // light: the same points, without the face, on the right half
  if (L.split) {
    ctx.fillStyle = `rgb(${L.ink})`;
    smooth.forEach((p, n) => {
      ctx.beginPath();
      ctx.arc(p.x + RW, p.y, (hot.includes(n) ? 11 : 8) * u, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // one value next to the points being tested
  const v = hotValue();
  if (v !== null && hot.length && !V2) {
    const p = hot.map((i) => smooth[i]).reduce((a, b) => (b.x > a.x ? b : a));   // rightmost tested point
    const x = (L.split ? p.x + RW : p.x) + (V3 ? gu(60) : 18 * u);   // V3: two lines out, clear of the ring
    ctx.shadowBlur = L.glow ? 8 * u : 0;
    ctx.fillStyle = `rgb(${L.ink})`;
    ctx.font = LT ? `500 ${12 * u}px "Helvetica Neue", Helvetica, Arial, sans-serif` : V3 ? `400 ${gu(20)}px "IBM Plex Mono", monospace` : V2 ? `${20 * u}px ${FONTS[FONT]}, monospace` : `${20 * u}px "VT323", monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(v.toFixed(2), x, p.y);
  }
  ctx.restore();
  tear();
}

function draw() {
  if (!W) fit();
  updateView();
  if (L) return drawLook();
  drawCamera();
  if (!face) return;
  const P = face.map(proj);

  // mesh + contours
  drawConnections(P, FaceLandmarker.FACE_LANDMARKS_TESSELATION, 0.12, 0.6 * u);
  for (const set of [
    FaceLandmarker.FACE_LANDMARKS_FACE_OVAL,
    FaceLandmarker.FACE_LANDMARKS_LIPS,
    FaceLandmarker.FACE_LANDMARKS_LEFT_EYE,
    FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE,
    FaceLandmarker.FACE_LANDMARKS_LEFT_EYEBROW,
    FaceLandmarker.FACE_LANDMARKS_RIGHT_EYEBROW,
  ]) drawConnections(P, set, 0.5, 0.8 * u);

  // the 478 points
  ctx.fillStyle = `rgba(${INK},0.95)`;
  const r = 1.4 * u;
  for (const p of P) ctx.fillRect(p.x - r / 2, p.y - r / 2, r, r);

  ctx.lineWidth = 1 * u;
  ctx.strokeStyle = `rgba(${INK},0.9)`;

  // bounding frame with corner ticks
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of P) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const pad = 18 * u, t = 14 * u;
  x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) {
    ctx.moveTo(cx + dx * t, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * t);
  }
  ctx.stroke();
  label(`SUBJECT ${subjectNo}`, x0, y0 - 8 * u, "left");
  label(`STABILITY ${stab.toFixed(2)}`, x1, y0 - 8 * u, "right");

  // eye reticles
  const eyes = [
    { c: P[468], open: eyeOpen(159, 145, 33, 133) },
    { c: P[473], open: eyeOpen(386, 374, 362, 263) },
  ].sort((a, b) => a.c.x - b.c.x);
  eyes.forEach((e, i) => {
    const side = i === 0 ? -1 : 1;
    const rr = 11 * u;
    ctx.beginPath();
    ctx.arc(e.c.x, e.c.y, rr, 0, Math.PI * 2);
    const lx = e.c.x + side * 60 * u;
    ctx.moveTo(e.c.x + side * rr, e.c.y);
    ctx.lineTo(lx, e.c.y - 24 * u);
    ctx.stroke();
    label(`${side < 0 ? "R" : "L"}.EYE ${e.open.toFixed(2)}`, lx + side * 5 * u, e.c.y - 22 * u, side < 0 ? "right" : "left", highlight === "eyes");
  });

  // mouth brackets
  const a = P[61], b = P[291], mid = P[14];
  const [lm, rm] = a.x < b.x ? [a, b] : [b, a];
  const bh = 9 * u;
  ctx.beginPath();
  ctx.moveTo(lm.x - 4 * u, lm.y - bh); ctx.lineTo(lm.x - 10 * u, lm.y - bh); ctx.lineTo(lm.x - 10 * u, lm.y + bh); ctx.lineTo(lm.x - 4 * u, lm.y + bh);
  ctx.moveTo(rm.x + 4 * u, rm.y - bh); ctx.lineTo(rm.x + 10 * u, rm.y - bh); ctx.lineTo(rm.x + 10 * u, rm.y + bh); ctx.lineTo(rm.x + 4 * u, rm.y + bh);
  ctx.moveTo(mid.x, mid.y + 6 * u); ctx.lineTo(mid.x, y1 - 4 * u);
  ctx.stroke();
  const mouthText = highlight === "sad"
    ? `SADNESS ${sadness().toFixed(2)}`
    : `SMILE ${smile().toFixed(2)}  FROWN ${frown().toFixed(2)}`;
  label(mouthText, mid.x, y1 + 18 * u, "center", highlight === "mouth" || highlight === "sad");
}

// readings for the new looks: block-character bars (terminal), thin lines (light), progress bars (system)
const READINGS = [
  ["STABILITY", "Stabilité / Stability", () => stab],
  ["BLINK", "Clignement / Blink", () => blink()],
  ["SMILE", "Sourire / Smile", () => smile()],
  ["SADNESS", "Tristesse / Sadness", () => sadness()],
];
let barEls = null;
function updateReadout() {
  if (LOOK === "dark" || LOOK === "green") {
    // every bar character sits in exactly one column cell of the 80 x 24 grid
    const cells = (n) => Array.from({ length: 10 }, (_, i) => `<i>${i < n ? "█" : "░"}</i>`).join("");
    readout.innerHTML = face
      ? READINGS.map(([k, , f]) => { const v = f(); return `<div>${k}</div><div>${cells(Math.round(v * 10))}<i></i>${v.toFixed(2)}</div><div>&nbsp;</div>`; }).join("")
      : "<div>NO FACE</div><div>DETECTED</div>";
    return;
  }
  if (LOOK === "light" || LOOK === "system") {
    const host = LOOK === "system" ? $("jbars") : readout;
    if (!barEls) {
      host.innerHTML = READINGS.map(([k, kj]) => `<div class="rd"><span>${LOOK === "system" ? kj : k}</span><b>0.00</b><i><s></s></i></div>`).join("");
      barEls = [...host.querySelectorAll(".rd")].map((r) => ({ val: r.querySelector("b"), fill: r.querySelector("s") }));
    }
    READINGS.forEach(([, , f], i) => {
      const v = face ? f() : 0;
      barEls[i].val.textContent = face ? v.toFixed(2) : "—";
      barEls[i].fill.style.width = `${(v * 100).toFixed(1)}%`;
    });
    return;
  }
  const rows = [
    ["STABILITY", stab],
    ["BLINK", blink()],
    ["SMILE", smile()],
    ["FROWN", frown()],
    ["BROW.INNER", s("browInnerUp")],
    ["JAW.OPEN", s("jawOpen")],
    ["SADNESS", sadness()],
  ];
  readout.innerHTML = face
    ? rows.map(([k, v]) => `<div class="row"><span><b>${k}</b><b>${v.toFixed(2)}</b></span><div class="bar"><i style="width:${(v * 100).toFixed(0)}%"></i></div></div>`).join("")
    : `<div class="row"><span>NO FACE DETECTED</span></div>`;
}

// ---------- main loop ----------
let lastT = -1;
function loop() {
  if (landmarker && video.readyState >= 2 && video.currentTime !== lastT) {
    lastT = video.currentTime;
    const res = landmarker.detectForVideo(video, performance.now());
    face = res.faceLandmarks?.[0] || null;
    shapes = {};
    res.faceBlendshapes?.[0]?.categories.forEach((c) => (shapes[c.categoryName] = c.score));
    stab = face ? stability() : 0;
  }
  if (video.readyState >= 2) draw();
  if (frame++ % 3 === 0) updateReadout();
  for (let i = waiters.length - 1; i >= 0; i--) {
    if (waiters[i].pred()) { waiters[i].resolve(); waiters.splice(i, 1); }
  }
  requestAnimationFrame(loop);
}

setInterval(() => {
  const d = new Date();
  $("clock").textContent = d.toTimeString().slice(0, 8);
}, 500);

// ---------- the test script ----------
function holdFor(pred, ms) {
  let since = null;
  return () => {
    if (pred()) { since ??= performance.now(); return performance.now() - since >= ms; }
    since = null;
    return false;
  };
}

async function runTests() {
  if (V2) return runTestsV2();
  if (L) {
    await terminal("HUMANITY ASSESSMENT REQUIRED.", "Please be seated facing the camera.");
    await atLeast(readTime("HUMANITY ASSESSMENT REQUIRED.", "Please be seated facing the camera."), until(() => !!face));
    if (LOOK === "system") searchMatches();
  } else {
    await say("HUMANITY ASSESSMENT REQUIRED.", "Please be seated facing the camera.");
    await until(() => !!face);
  }
  await sleep(800);

  await instruct("PLEASE REMAIN STILL.");
  await atLeast(MIN_ROUND.still, until(holdFor(() => face && stab > 0.8, 3000)));
  await notice("STABILITY CONFIRMED.", "Subject is sufficiently still.");
  await sleep(L ? 300 : 1400);

  highlight = "eyes";
  await instruct("BLINK TWICE.");
  let blinks = 0, closed = false;
  await atLeast(MIN_ROUND.blink, until(() => {
    const b = blink();
    if (!closed && b > 0.55) closed = true;
    if (closed && b < 0.3) { closed = false; blinks++; sound?.blip(); line2.textContent = `${blinks} of 2 registered.`; }
    return blinks >= 2;
  }));
  await notice("BLINKS REGISTERED.", "Interval: regular. Noted.");
  await sleep(L ? 300 : 1600);

  highlight = "mouth";
  await instruct("SMILE.");
  await atLeast(MIN_ROUND.smile, until(holdFor(() => smile() > 0.5, 1200)));
  await verdict("SMILE NOT RECOGNISED AS GENUINE.", "Please attempt again.");
  await sleep(L ? 400 : 1800);
  await instruct("SMILE.");
  await atLeast(MIN_ROUND.smile, until(holdFor(() => smile() > 0.5, 1200)));
  await notice("SMILE ACCEPTED.", "Accepted on a provisional basis.");
  await sleep(L ? 300 : 1600);

  highlight = "sad";
  await instruct("DISPLAY SADNESS.", "Duration: 5 seconds.");
  for (let i = 5; i > 0; i--) {
    line2.textContent = String(i);
    if (i === 2) { sadShot = capturePortrait(); sound?.shutter(); }   // the receipt photo: taken while they try to look sad
    await sleep(1000);
  }
  const peak = (0.18 + Math.random() * 0.2).toFixed(2);
  sadPeak = peak;
  await verdict("SADNESS INSUFFICIENT.", `Measured ${peak}. Required 0.80.`);
  await sleep(L ? 400 : 2200);

  highlight = null;
  if (L) { await terminal("FINAL VERIFICATION.", "", true); await sleep(readTime("FINAL VERIFICATION.")); }
  else { await say("FINAL VERIFICATION."); await sleep(1200); }
  let name;
  if (L) {
    // no face here: just the question and the typing field
    await terminal("NAME SOMEONE YOU MISS.", "", true);
    name = await askName($("flash2"));
    await terminal("VERIFYING", "", true);
    for (let i = 0; i < 6; i++) { $("flash1").textContent += " ."; await sleep(500); }
    if ($("jv-res")) $("jv-res").textContent = "ÉCHEC / FAILED";
    await terminal("RESPONSE CANNOT BE VERIFIED.", "No matching record exists.", true);
    await sleep(readTime("RESPONSE CANNOT BE VERIFIED.", "No matching record exists."));
    terminalOff();
    await sleep(400);
  } else {
    await say("NAME SOMEONE YOU MISS.", "Type the name, then press ENTER.");
    name = await askName();
    await say("VERIFYING");
    for (let i = 0; i < 6; i++) { line1.textContent += " ."; await sleep(500); }
    await verdict("RESPONSE CANNOT BE VERIFIED.", "No matching record exists.");
    await sleep(2600);
  }
  saveSubject();

  typedEl.textContent = "";
  line1.textContent = "";
  line2.textContent = "";
  showReceipt(name);
}

// ---------- V2: fewer physical tests, more psyche ----------
async function runTestsV2() {
  // storyboard 8 Dec: one short line per screen, no second lines
  await terminal("HI!");
  await sleep(readTime("HI!") + 600);
  await terminal("HUMANITY ASSESSMENT REQUIRED.");
  await atLeast(readTime("HUMANITY ASSESSMENT REQUIRED."), until(() => !!face));
  await sleep(300);

  // stillness: first the plain camera (Kai 8 Dec: no outline) until still,
  // then the machine watches it as a wall of the visitor's own eye
  setView("face");
  await instruct("PLEASE REMAIN STILL.");
  await atLeast(3000, until(holdFor(() => face && stab > 0.8, 2500)));
  silhouette = false;
  setView(V3 ? "dive" : "eyes");
  await sleep(MIN_ROUND.still);
  await notice("STABILITY CONFIRMED.", "Subject is sufficiently still.");
  setView("face");
  await sleep(200);

  highlight = "mouth";
  await instruct("SMILE.");
  await atLeast(MIN_ROUND.smile, until(holdFor(() => smile() > 0.5, 1000)));
  await verdict("INSINCERITY DETECTED.", "Please attempt again.");
  await sleep(250);
  await instruct("SMILE.");
  await atLeast(MIN_ROUND.smile, until(holdFor(() => smile() > 0.5, 1000)));
  await notice("SMILE ACCEPTED.", "Accepted on a provisional basis.");
  await sleep(200);

  highlight = "sad";
  await instruct("DISPLAY SADNESS.");
  await sleep(3000);
  sadShot = capturePortrait(); sound?.shutter();
  await sleep(2000);
  sadPeak = (0.18 + Math.random() * 0.2).toFixed(2);
  await verdict("SADNESS INSUFFICIENT.", `Measured ${sadPeak}. Required 0.80.`);
  await sleep(250);
  highlight = null;

  // something only a human would say, compared with everyone before
  const said = await speakTest();
  const an = analyse(said);
  if (!said) {
    await verdict("NO RESPONSE DETECTED.", "Silence logged as hesitation.");
  } else {
    saveAnswer(said);
    await keystrokeScreens(said, an);
  }
  await sleep(250);

  // the last question, typed; while it "verifies", the machine stares at one huge close-up of your eye
  await terminal("TYPE SOMEONE YOU MISS.", "", true, { entry: true });
  const missed = await askName($("flash2"));
  setView("face");   // Kai 7 Dec: the face while it verifies, not the eye
  terminalOff();
  ++sayToken;
  line2.textContent = "";
  for (let i = 0; i < 6; i++) { line1.textContent = "VERIFYING" + ".".repeat(i % 3 + 1); await sleep(V3 ? 900 : 600); }
  if ($("jv-res")) $("jv-res").textContent = "ÉCHEC / FAILED";
  const v = verdict("NO MATCHING RECORD EXISTS.", "Response cannot be verified.");
  await sleep(500); setView("face");
  await v;
  saveSubject();

  // the receipt only prints; the screen says goodbye and resets for the next person
  const wrap = (str, n) => { const out = []; let ln = ""; for (const w of str.split(" ")) { if ((ln + " " + w).trim().length > n) { out.push(ln); ln = w; } else ln = (ln + " " + w).trim(); } if (ln) out.push(ln); return out; };
  const COLS = RCOLS, K = RK;
  const pad = (x, n) => (x + " ".repeat(n)).slice(0, n);
  showReceipt("", [
    `${pad("STABILITY", K)}PASS`,
    `${pad("SMILE", K)}INSINCERE`,
    `${pad("", K)}PROVISIONAL PASS`,
    `${pad("SADNESS", K)}${sadPeak} / 0.80`,
    `${pad("", K)}INSUFFICIENT`,
    "-".repeat(COLS),
    "STATEMENT",
    ...(said ? wrap(`"${said.toUpperCase()}"`, COLS).slice(0, 4) : ["(NO RESPONSE)"]),
    `${pad("SIMILAR TO", K)}${said ? an.pct + "% OF SUBJECTS" : "-"}`,
    ...(typing?.paused ? [`${pad("PAUSE", K)}COPYING SUSPECTED`] : []),
    ...(typing?.deleted.length ? [`${pad("DELETIONS", K)}REVISING SUSPECTED`] : []),
    ...(typing && !typing.paused && !typing.deleted.length ? [`${pad("TYPING", K)}TOO FLUENT`] : []),
    `${pad("AI-GENERATED", K)}${typing ? typing.ai + "%" : "-"}`,
    "-".repeat(COLS),
    `${pad("PERSON MISSED", K)}${missed.slice(0, COLS - K)}`,
    `${pad("", K)}UNVERIFIABLE`,
  ]);
  await terminal("VERIFICATION FAILED.");
  await sleep(9000);
  await terminal("THANK YOU FOR YOUR COMPLIANCE.");
  await sleep(5000);
  if (PARAMS.get("loop") !== "0") location.reload();   // back to the watching eye
}

const clip = (t, n) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);

// typed on the keyboard (no microphone), on a text screen
// every key is recorded, the deleted ones too (js/keystrokes.js)
let typing = null, saidRaw = "";
async function speakTest() {
  const krd = $("krd");
  krd.hidden = false;                                  // what is measured, live, while they type
  const show = (id, v) => { $(id).textContent = v; };
  show("k-keys", "0"); show("k-wpm", "- WPM"); show("k-pauses", "0"); show("k-corr", "0");
  await terminal("TYPE SOMETHING ONLY A HUMAN WOULD SAY.", "", true, { entry: true });
  const rec = recordKeys(nameInput, (m) => {
    show("k-keys", m.keys); show("k-wpm", m.wpm ? `${m.wpm} WPM` : "- WPM"); show("k-pauses", m.pauses); show("k-corr", m.corrections);
  });
  const said = await askName($("flash2"));
  saidRaw = nameInput.value.trim();
  typing = rec.stop(saidRaw);
  krd.hidden = true;
  return said.toLowerCase();
}

// the answer, analysed: every human sign is read as a sign of AI, one text screen at a time
async function keystrokeScreens(said, an) {
  const t = typing;
  const screen = async (a, b = "", hold) => { await terminal(a, b); await sleep(hold ?? readTime(a, b)); };
  await screen("YOUR TYPING HAS BEEN ANALYSED.", "Every key was recorded, even the deleted ones.");
  if (t.paused) await screen(`YOU STOPPED TYPING FOR ${t.pauseS} SECONDS${t.after ? ` BEFORE "${t.after}"` : ""}.`, "Pauses like this are common when text is copied.");
  if (t.deleted.length) {
    const frag = `"${clip(t.deleted[0], 40)}"`, a = `YOU WROTE ${frag} AND DELETED IT.`, b = "This is common when AI text is being edited.";
    await terminal(a, b);
    const f1 = $("flash1"), i = f1.textContent.indexOf(frag);
    if (i >= 0) {                                   // the deleted words, struck through
      const st = document.createElement("s");
      st.textContent = frag;
      f1.replaceChildren(f1.textContent.slice(0, i), st, f1.textContent.slice(i + frag.length));
    }
    await sleep(readTime(a, b));
  }
  if (!t.paused && !t.deleted.length) await screen("YOU TYPED WITHOUT PAUSING OR CORRECTING.", "Fluent typing is common when text is generated.");
  const q = `"${clip(said.toUpperCase(), 64)}"`;
  await screen(q, `Similar to ${an.pct}% of ${an.onFile.toLocaleString("en-US")} responses on file.`);
  await screen(`YOUR ANSWER IS ${t.ai}% LIKELY TO BE AI-GENERATED.`, "This result is based on the words you used.");
  await screen("THIS ASSESSMENT WAS MADE BY AN AUTOMATED SYSTEM.", "It cannot explain its result.");
  await verdict("HUMAN AUTHORSHIP NOT ESTABLISHED.", "Your answer cannot be confirmed as your own.");
}

// ---------- V2: the answers on file (made-up seed + everyone who sat here before) ----------
const SEED = [
  "I love you", "I miss my mum", "I'm scared of dying", "I don't know what to say", "I'm tired", "I'm hungry",
  "I want to go home", "my grandmother made the best soup", "I cried at a film last week", "I am not a robot",
  "I feel lonely sometimes", "I love my dog", "sorry", "I forgot my badge", "I need a coffee", "I'm late again",
  "I believe in God", "I'm afraid of the dark", "I hope it rains tomorrow", "I love you mum", "I miss my dad",
  "I'm nervous", "this is weird", "I'm human", "I have feelings", "I dream every night", "I'm in love",
  "I hate Mondays", "I just want to be happy", "I miss my friends", "life is short", "I'm sorry for everything",
  "I don't want to die", "I wish I had called her", "I'm happy today", "please let me pass", "I laughed until I cried",
  "I'm tired of proving things", "my heart hurts", "I love the smell of rain",
];
const ANSWERS = "vm_answers";
const loadAnswers = () => { try { return JSON.parse(localStorage.getItem(ANSWERS) || "[]"); } catch { return []; } };
function saveAnswer(t) {
  try { const a = loadAnswers(); a.unshift(t); localStorage.setItem(ANSWERS, JSON.stringify(a.slice(0, 300))); } catch { /* storage blocked */ }
}
const STOP = new Set("i im i'm me my mine a an the and or but to of in on at is am are was were be been it its it's this that you your we our so just very really do don't not no yes have has had for with what all".split(" "));
const words = (t) => t.toLowerCase().replace(/[^a-zà-ÿ' ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
function analyse(t) {
  const corpus = [...SEED, ...loadAnswers()];
  const sets = corpus.map((c) => new Set(words(c)));
  const mine = [...new Set(words(t || ""))];
  const similar = sets.filter((st) => mine.some((w) => st.has(w))).length;
  let top = null, topN = 0;
  for (const w of mine) { const n = sets.filter((st) => st.has(w)).length; if (n > topN) { top = w; topN = n; } }
  const pct = Math.round((similar / corpus.length) * 100);
  return {
    pct,
    top: top ? top.toUpperCase() : null,
    topPct: Math.round((topN / corpus.length) * 100),
    orig: Math.max(0.03, 1 - similar / corpus.length * 1.6).toFixed(2),
    onFile: 4812 + corpus.length,
  };
}

function askName(target = typedEl) {
  const classic = target === typedEl;
  return new Promise((resolve) => {
    nameInput.value = "";
    target.textContent = "";
    if (classic) typedEl.classList.add("armed");
    else { caretOn(target); target.classList.add("entry"); }
    // under the field: how to finish. If they typed and then stop for 4 s without ENTER, the line blinks
    let hint = null, nudge = 0;
    if (!classic) {
      hint = target.nextElementSibling?.classList.contains("enter-hint") ? target.nextElementSibling : null;
      if (!hint) {
        hint = document.createElement("p");
        hint.className = "enter-hint";
        hint.textContent = "PRESS ENTER TO CONFIRM";
        target.after(hint);
      }
    }
    const reNudge = () => {
      if (!hint) return;
      hint.classList.remove("nudge");
      clearTimeout(nudge);
      if (nameInput.value.trim()) nudge = setTimeout(() => hint.classList.add("nudge"), 4000);
    };
    nameInput.focus();
    const onInput = () => { target.textContent = nameInput.value.toUpperCase(); target.scrollLeft = target.scrollWidth; reNudge(); };
    const onKey = (e) => {
      if (e.key === "Enter" && nameInput.value.trim()) {
        nameInput.removeEventListener("input", onInput);
        nameInput.removeEventListener("keydown", onKey);
        clearTimeout(nudge);
        hint?.remove();
        if (classic) typedEl.classList.remove("armed");
        else { target.classList.remove("entry"); caretOn(null); }
        nameInput.blur();
        resolve(nameInput.value.trim().toUpperCase());
      }
    };
    nameInput.addEventListener("input", onInput);
    nameInput.addEventListener("keydown", onKey);
    screenEl.addEventListener("click", () => nameInput.focus());
  });
}

// ---------- receipt: on screen, and printed on the thermal printer ----------
let sadShot = null, sadPeak = "0.00";

// head-and-shoulders crop of the live camera, dithered to black dots so it prints sharp on thermal paper
function capturePortrait() {
  try {
    if (!face || !video.videoWidth) return null;
    const vw = video.videoWidth, vh = video.videoHeight;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (const p of face) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
    const fw = (x1 - x0) * vw, fh = (y1 - y0) * vh;
    // square, head and shoulders with room above the hair; never bigger than the frame and never past
    // its edges (Kai 8 Dec: the print was cropped top and bottom)
    const side = Math.min(Math.max(fw, fh) * 2.4, vh, vw);
    const clamp = (v, max) => Math.max(0, Math.min(v, max));
    const sx = clamp(((x0 + x1) / 2) * vw - side / 2, vw - side), sy = clamp(((y0 + y1) / 2) * vh - side * 0.45, vh - side);
    const px = PAPER === 58 ? 384 : PHOTO;                     // printer dots across (PHOTO = 65% of the 576-dot receipt)
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, px, px);
    g.filter = "grayscale(1) contrast(1.3) brightness(1.08)";
    g.translate(px, 0); g.scale(-1, 1);
    g.drawImage(video, sx, sy, side, side, 0, 0, px, px);
    dither(c);
    return c.toDataURL("image/png");
  } catch { return null; }
}

// Atkinson dithering (the early Macintosh look): every pixel becomes pure black or white
function dither(c) {
  const g = c.getContext("2d"), w = c.width, h = c.height;
  const img = g.getImageData(0, 0, w, h), d = img.data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  const add = (x, y, e) => { if (x >= 0 && x < w && y < h) lum[y * w + x] += e; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, old = lum[i], nv = old < 128 ? 0 : 255, e = (old - nv) / 8;
    lum[i] = nv;
    add(x + 1, y, e); add(x + 2, y, e); add(x - 1, y + 1, e); add(x, y + 1, e); add(x + 1, y + 1, e); add(x, y + 2, e);
  }
  for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = lum[i]; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
}

function showReceipt(name, restV2 = null) {
  const d = new Date();
  const COLS = RCOLS, K = RK;
  const pad = (s, n) => (s + " ".repeat(n)).slice(0, n);
  const rule = "-".repeat(COLS);
  const score = 54 + Math.floor(Math.random() * 18);
  const top = [
    "HUMANITY ASSESSMENT UNIT",
    rule,
    `${pad("SUBJECT", K)}${subjectNo}`,
    `${pad("DATE", K)}${d.toLocaleDateString("en-GB")}`,
    `${pad("TIME", K)}${d.toTimeString().slice(0, 8)}`,
    rule,
  ];
  const caption = [`FIG. 1  SUBJECT ${subjectNo},`, "ATTEMPTING SADNESS.", rule];
  const rest = restV2 ? [
    ...restV2,
    "-".repeat(COLS),
    `${pad("HUMANITY SCORE", K)}${score}%`,
    `${pad("REQUIRED", K)}80%`,
    "",
    "VERIFICATION FAILED.",
    "This result is final.",
    "",
    "Please retain this receipt as proof of attempt.",
    "Thank you for your compliance.",
  ] : [
    `${pad("STABILITY", K)}PASS`,
    `${pad("BLINK", K)}PASS`,
    `${pad("SMILE", K)}NOT GENUINE`,
    `${pad("SADNESS", K)}${sadPeak} / 0.80`,
    `${pad("", K)}INSUFFICIENT`,
    `${pad("PERSON MISSED", K)}${name.slice(0, COLS - K)}`,
    `${pad("", K)}UNVERIFIABLE`,
    rule,
    `${pad("HUMANITY SCORE", K)}${score}%`,
    `${pad("REQUIRED", K)}80%`,
    "",
    "VERIFICATION FAILED.",
    "This result is final.",
    "",
    "Please retain this receipt as proof of attempt.",
    "Thank you for your compliance.",
  ];
  const el = $("receipt");
  el.replaceChildren();
  const pre = (lines) => { const p = document.createElement("pre"); p.textContent = lines.join("\n"); return p; };
  el.append(pre(top));
  if (sadShot) {
    const img = new Image();
    img.src = sadShot;
    img.alt = "";
    el.append(img, pre(caption));
  }
  el.append(pre(rest));
  el.hidden = false;
  // printed = the design handoff layout (js/receipt.js), not these screen lines
  lastPrint = {
    subject: subjectNo, date: d, score, photo: sadShot,
    items: [["stability", "pass"], ["blink", "pass"], ["smile", "not genuine"], ["sadness", sadPeak],
      ...(typing?.paused ? [["pause", "copying suspected"]] : []),
      ...(typing?.deleted.length ? [["deletions", "revising suspected"]] : []),
      ...(typing && !typing.paused && !typing.deleted.length ? [["typing", "too fluent"]] : []),
      ...(typing ? [["text", `${typing.ai}% ai-generated`]] : []),
      ["someone you miss", "not found"]],
    notes: typing ? [
      "you wrote:", `"${saidRaw.toLowerCase()}"`,
      ...(typing.deleted.length ? ["", "you deleted:", ...typing.deleted.slice(0, 3).map((f) => ({ t: `"${f.toLowerCase()}"`, strike: true }))] : []),
      "", "assessed by: automated system.",
    ] : [],
  };
  if (AUTO_PRINT) setTimeout(printReceipt, 800);
}

// sends the receipt to the thermal printer: local server on localhost, WebUSB on the GitHub link (see receipt.js)
let lastPrint = null;
async function printReceipt() {
  if (!lastPrint) return;
  try { await printCanvas(await renderReceipt(lastPrint)); }
  catch (e) { console.warn("[print] failed", e); }
}


// ---------- camera + tracking (shared by the start button and the opening sequence) ----------
const CAM = { video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false };
let camPromise = null, camError = "";
let loopStarted = false;

// 14 Dec (Kai: no lag): the face model (~13 MB wasm + model + GPU set-up) starts loading the moment the page opens,
// not after the camera, so it is ready long before the first key press
async function loadLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  landmarker = await FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
  });
  console.log("[preload] face model ready");
}
let landmarkerPromise = loadLandmarker().catch((e) => { console.warn("[preload] face model", e); landmarkerPromise = null; });
// fonts and the sample faces too, so nothing pops in during the opening
document.fonts?.load?.("400 20px 'IBM Plex Mono'"); document.fonts?.load?.("500 20px 'IBM Plex Mono'");
for (const n of [1, 2, 3, 4, 6, 7, 8, 9]) { const i = new Image(); i.src = `assets/faces/f${n}.png`; }
// keep every file of the site on this computer (sw.js): instant start in the installed app, works if the wifi drops
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

async function initTracking(stream) {
  video.srcObject = stream;
  await video.play();
  fit();
  if (!landmarker) {
    if (landmarkerPromise) await landmarkerPromise;
    if (!landmarker) await loadLandmarker();   // the preload failed: one more try
  }
  if (!loopStarted) { loopStarted = true; requestAnimationFrame(loop); }
}

// the camera request is the first thing that happens, so a key press or click still counts as the gesture
function ensureCamera() {
  if (!camPromise) {
    camPromise = (async () => {
      try {
        const stream = await Promise.race([
          navigator.mediaDevices.getUserMedia(CAM),
          sleep(15000).then(() => { throw { name: "Timeout" }; }),
        ]);
        await initTracking(stream);
        return true;
      } catch (err) {
        camError = err?.name || "Error";
        return false;
      }
    })().then((ok) => { if (!ok) camPromise = null; return ok; });
  }
  return camPromise;
}

// ---------- start button (the other start screens and the old demo) ----------
$("start").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  if (btn.dataset.busy) return;
  btn.dataset.busy = "1";
  const asking = ensureCamera();
  btn.textContent = "WAITING FOR CAMERA. ALLOW ACCESS ABOVE.";
  const ok = await asking;
  if (!ok) {
    delete btn.dataset.busy;
    btn.textContent = camError === "NotAllowedError"
      ? "CAMERA BLOCKED. ALLOW IT IN THE ADDRESS BAR, THEN CLICK."
      : camError === "NotFoundError" || camError === "NotReadableError"
        ? "NO CAMERA FOUND, OR ANOTHER APP IS USING IT. CLICK TO RETRY."
        : `CAMERA UNAVAILABLE (${camError}). CLICK TO RETRY.`;
    return;
  }
  btn.remove();
  $("intro")?.remove();
  runTests();
});

window.addEventListener("keydown", (e) => {
  if (document.activeElement === nameInput) return;
  if (e.key === "r" || e.key === "R") location.reload();
  if ((e.key === "p" || e.key === "P") && !$("receipt").hidden) printReceipt();
  if (e.key === "u" || e.key === "U") {   // pick the USB receipt printer (once per computer, Chrome remembers)
    connectPrinter().then(() => { AUTO_PRINT = PARAMS.get("print") !== "0"; toast("PRINTER CONNECTED"); },
      (err) => toast("PRINTER: " + (err.message || err).toString().toUpperCase().slice(0, 60)));
    return;
  }
  if ($("intro") && L && !["h", "H", "r", "R", "p", "P"].includes(e.key)) {
    e.preventDefault();
    if (seq) seq.press(); else $("start").click();
    return;
  }
  if (e.key === "h" || e.key === "H") $("switch").classList.toggle("off");
  if ((e.key === "l" || e.key === "L") && PARAMS.has("keys")) {   // look cycling only with &keys (a visitor's L must not switch the look)
    location.search = `?look=${V3 ? "light" : V2 ? "v3" : LOOK === "dark" ? "v2" : "dark"}`;   // light -> dark -> v2 -> v3 -> light
  }
});

// ---------- start screens ----------
const CROSSES = '<i class="cross tl"></i><i class="cross tr"></i><i class="cross bl"></i><i class="cross br"></i>';
const HEAD_SVG = `<svg class="head" viewBox="0 0 200 220" aria-hidden="true">
  <path class="skull" d="M58 214 L60 170 C38 154 26 124 28 92 C31 46 66 14 110 14 C152 14 174 44 176 78 L177 98 L190 124 L179 129 L182 137 L176 142 L180 150 C179 163 168 167 152 166 L150 214 Z"/>
  <ellipse class="cut" cx="152" cy="90" rx="5.5" ry="9"/>
  <path class="cut-line" d="M104 104 C88 100 84 126 90 136 C95 144 104 142 106 138"/></svg>`;
const DOT_FACE = [[50,8],[38,20],[62,20],[34,30],[66,30],[26,42],[74,42],[50,46],[42,62],[50,63],[58,62],[30,70],[70,70],[50,86]];
const no3 = subjectNo.slice(-3);

function renderIntro() {
  const intro = $("intro"), art = $("introArt"), btn = $("start");
  if (!intro || !L || INTRO === "seq") return;
  intro.dataset.intro = INTRO;
  btn.textContent = "BEGIN VERIFICATION";
  const onFile = 4812 + loadSubjects().length;
  const T = {
    head: `${CROSSES}
      <div class="ihead"><span>HUMANITY ASSESSMENT UNIT</span><span>SUBJECT ${subjectNo}</span><span class="iclock">00:00:00</span></div>
      ${HEAD_SVG}<span class="intro-no"><b>${no3}</b> &nbsp;&mdash;&middot;&mdash;</span>`,
    oval: `${CROSSES}
      <svg class="oval" viewBox="0 0 240 300" aria-hidden="true">
        <ellipse cx="120" cy="150" rx="78" ry="112"/>
        <path d="M30 128 H42 M198 128 H210 M120 262 V274"/>
        <text x="27" y="124" text-anchor="end">EYE LINE</text><text x="120" y="290" text-anchor="middle">CHIN</text></svg>
      <p class="cap">ALIGN YOUR FACE WITHIN THE OVAL.</p><span class="intro-no">SUBJECT ${subjectNo}</span>`,
    faces: `<div class="fgrid">${[1,2,3,4,0,6,7,8,9].map((n) => n
        ? `<img src="assets/faces/f${n}.png" alt="">`
        : `<div class="you"><span>YOU</span></div>`).join("")}</div>
      <p class="cap">PLEASE TAKE A SEAT.</p>`,
    boot: `<pre class="bootlog">VERIFICATION UNIT v1.0
CAMERA ............... OK
SUBJECTS ON FILE ..... ${onFile.toLocaleString("en-US")}
HUMANITY MODEL ....... LOADED</pre>
      <svg class="dots" viewBox="0 0 100 100" aria-hidden="true">${DOT_FACE.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6"/>`).join("")}</svg>`,
    eye: `<svg class="eye" viewBox="0 0 120 40" aria-hidden="true">
        <path d="M14 12 Q60 40 106 12"/><path d="M28 21 L23 30 M44 26 L41 36 M60 28 V38 M76 26 L79 36 M92 21 L97 30"/></svg>
      <p class="cap">SO, WHAT DO YOU FEEL?</p>`,
    splash: `<div class="sw">
        <div class="sw-title">Vérification d’identité 2.1</div>
        <fieldset class="sw-grp"><legend>Identification</legend>
          <div class="sw-photo"><svg viewBox="0 0 60 72" aria-hidden="true"><rect width="60" height="72" fill="#b9bec4"/>
            <path d="M8 72 C10 56 20 52 30 52 C40 52 50 56 52 72 Z" fill="#5d6268"/><ellipse cx="30" cy="30" rx="12" ry="15" fill="#8a8f95"/>
            <rect x="15" y="12" width="30" height="38" fill="none" stroke="#b5161c" stroke-width="1.4"/>
            <rect x="19" y="23" width="22" height="9" fill="none" stroke="#1a2580" stroke-width="1.2"/>
            <path d="M23 25 l4 4 m0 -4 l-4 4" stroke="#1f9a2c" stroke-width="1.6"/><path d="M33 25 l4 4 m0 -4 l-4 4" stroke="#f2d21b" stroke-width="1"/></svg></div>
          <label class="sw-id">ID :<b>00000000</b></label>
          <label class="sw-prog">Initialisation / Loading…<i><s></s></i></label>
        </fieldset></div>`,
  };
  art.innerHTML = T[INTRO];
  if (INTRO === "boot") btn.textContent = "PRESS ANY KEY TO BEGIN";
  if (INTRO === "splash") btn.textContent = "Commencer / Begin verification";
  if (INTRO === "splash") art.querySelector(".sw-grp").after(btn);   // the button lives inside the window
}
setInterval(() => document.querySelectorAll(".iclock").forEach((el) => (el.textContent = new Date().toTimeString().slice(0, 8))), 500);
renderIntro();

sound?.resume();   // plays only if Chrome allows audio before a key press (kiosk flag), otherwise from the first key or click
window.addEventListener("keydown", () => sound?.resume(), { once: true });
window.addEventListener("pointerdown", () => sound?.resume(), { once: true });

// the opening sequence: the camera starts straight away (no key needed) so the eye can watch the room
let seq = null;
if (L && INTRO === "seq" && !FILM) {
  seq = createIntro({
    host: $("intro"),
    look: V3 ? "v3" : V2 ? "v2" : LOOK,
    visitors: V2 ? loadSubjects().map((x) => x.img) : [],
    getFace: () => face,
    sound,
    ensureCamera,
    subjectNo,
    onFile: 4812 + loadSubjects().length,
    debug: DEBUG,
    onDone: () => { $("intro")?.remove(); runTests(); },
  });
  ensureCamera();
}
// ---------- filming page: ?look=v3&film ----------
// Every composition on its own key, held until the next key. SPACE replays the shot, T hides the text,
// C switches the camera colour, H hides the menu. The camera colour can also be set with &cam=blue|faded|bw|hard.
if (FILM) {
  $("intro")?.remove();
  $("switch").classList.add("off");
  ensureCamera();
  const dumpEl = $("dump");
  let filmEye = null;
  const stopEye = () => { filmEye?.stop(); filmEye = null; $("filmEye")?.remove(); };
  const stopDump = () => { dumpEl._run = (dumpEl._run || 0) + 1; dumpEl.hidden = true; dumpEl.classList.remove("standby"); dumpEl.textContent = ""; };
  const reset = (noUi = false) => { wallNow = false; stopEye(); stopDump(); terminalOff(); ++sayToken; document.body.classList.toggle("noui", noUi); };
  const camShot = (mode, a, b = "", noUi = false) => { reset(noUi); setView("face"); setView(mode); line1.textContent = a; line2.textContent = b; caretOn(null); };
  const pixelEye = (mode) => {                       // the opening's 1-bit eye, on its own
    reset();
    const host = Object.assign(document.createElement("section"), { className: "intro", id: "filmEye" });
    screenEl.append(host);
    filmEye = createIntro({ host, look: "v3", getFace: () => face, sound, ensureCamera, subjectNo, onFile: 0, debug: false, onDone() {}, film: mode });
  };
  const dump = (clean) => { reset(); runDump(dumpEl, dumpLines({
    head: ["*** VERIFICATION UNIT v3.0  0x00000001 (0x00000000,0xC00E0FF0,0xFFFFEFD4,0xC0000000)", "HUMANITY_MODEL_LOAD", "",
      `CAMERA: OK   SUBJECTS ON FILE: 4,812   SUBJECT ASSIGNED: ${subjectNo}`],
    tail: ["Loading every known human trait.", "Remain seated and look at the screen."],
  }), { ms: 4200, hold: 900, sound, standby: "PLEASE STAND BY", stay: true, clean }); };
  const SHOTS = {
    1: ["PIXEL EYE · WANDERING", () => pixelEye("wander")],
    2: ["PIXEL EYE · OPEN / CLOSE", () => pixelEye("blink")],
    3: ["ONE BIG EYE", () => camShot("eye", "VERIFYING...")],
    4: ["EYES · GRID 8 x 8", () => { wallMax = 8; camShot("dive", "PLEASE REMAIN STILL."); wallNow = true; }],
    5: ["EYES · GRID 3 x 3", () => { wallMax = 3; camShot("dive", "PLEASE REMAIN STILL."); wallNow = true; }],
    6: ["LOADING CODE · GLITCH", () => dump(false)],
    7: ["LOADING CODE · CLEAN", () => dump(true)],
    8: ["FACE SCAN · WITH UI", () => { camShot("face", "SMILE."); highlight = "mouth"; }],
    9: ["FACE SCAN · NO UI", () => camShot("face", "", "", true)],
    q: ["PLEASE STAND BY", () => { reset(); dumpEl.hidden = false; dumpEl.classList.add("standby"); dumpEl.textContent = "PLEASE STAND BY"; }],
    w: ["SO, WHAT DO YOU FEEL?", () => { reset(); terminal("SO, WHAT DO YOU FEEL?"); }],
  };
  const menu = document.createElement("nav");
  menu.className = "film off";                       // hidden while filming: ENTER (or H) opens and closes it
  const tintRow = () => `<p class="film-label">CAMERA COLOUR · C</p><div class="film-cam">${CAM_TINTS.map((t) => `<a data-cam="${t}" class="${t === camTint ? "on" : ""}">${t === "bw" ? "B&amp;W" : t.toUpperCase()}</a>`).join("")}</div><p class="film-label">SHOTS</p>`;
  const drawMenu = () => {
    menu.innerHTML = tintRow() + Object.entries(SHOTS).map(([k, [name]]) => `<a data-k="${k}" class="${k === cur ? "on" : ""}"><b>${k.toUpperCase()}</b>${name}</a>`).join("")
      + `<a data-full><b>0</b>FULL RUN</a><span>ENTER menu · SPACE replay · T text</span>`;
  };
  document.body.append(menu);
  let cur = "8";
  const play = (k) => { cur = k; highlight = null; SHOTS[k][1](); drawMenu(); };
  const setTint = (t) => { camTint = t; markTint(); drawMenu(); };
  const fullRun = () => { location.search = `?look=v3${camTint !== "blue" ? `&cam=${camTint}` : ""}`; };
  menu.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    if (a.dataset.k) play(a.dataset.k);
    else if (a.dataset.cam) setTint(a.dataset.cam);
    else if ("full" in a.dataset) fullRun();
  });
  window.addEventListener("keydown", (e) => {
    sound?.resume();
    const k = e.key.toLowerCase();
    if (SHOTS[k]) play(k);
    else if (k === "0") fullRun();
    else if (k === " ") { e.preventDefault(); play(cur); }
    else if (k === "t") document.body.toggleAttribute("data-clean");
    else if (k === "c") setTint(CAM_TINTS[(CAM_TINTS.indexOf(camTint) + 1) % CAM_TINTS.length]);
    else if (k === "h" || k === "enter") { menu.classList.toggle("off"); document.body.classList.toggle("film-rec", menu.classList.contains("off")); }
  });
  document.body.classList.add("film-rec");
  play(cur);
}

window.__vm = {   // used by the test script only
  showReceipt, capturePortrait, set sad(v) { sadShot = v; },
  async ask(q) { await terminal(q); return askName($("flash2")); },
  camScreen(a, b = "", mode = "face") { terminalOff(); ++sayToken; setView(mode); line1.textContent = a; line2.textContent = b; },
};

fit();
