// typing.html: the typing test on its own (7 Dec), in the look of the main V3 screens.
// While you type, the readings at the bottom count your keys, speed, pauses and corrections.
// After ENTER the machine goes through what it saw, one screen at a time, and reads every human sign
// as a sign of AI (pause = copying, deletion = revising generated text, neither = too fluent),
// the way students' work gets judged. Then the text score, "assessed by: automated system", the verdict.
// The receipt (not shown on screen) prints what you wrote and, struck through, what you deleted.
//
// Keys: type, ENTER confirm · at the end: P print again, R again.

import { renderReceipt, printCanvas, ditherPhoto } from "./receipt.js?v=3";
import { createSound } from "./sound.js";
import { createGrain } from "./grain.js";

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ta = $("ta"), typed = $("typed"), entry = $("entry"), hint = $("hint");
const sound = createSound();
createGrain($("grain"), [242, 242, 242], 0.26, false, false).show();
createGrain($("grain2"), [1, 0, 213], 0.3, false, false).show();   // blue speckles: the grain also shows on the white text

const fit = () => document.documentElement.style.setProperty("--k", Math.min(innerWidth / 1920, innerHeight / 1080));
addEventListener("resize", fit); fit();

const subject = String(4800 + Math.floor(Math.random() * 200));
$("subj").textContent = `SUBJECT ${subject}`;

// ---------- recording ----------
let events = [];          // { t, kind: "ins" | "del", ch? }
let frags = [];           // deleted fragments, in order
let t0 = 0, lastDel = -1e9, lastKind = "", pasted = false, done = false, idleTimer = 0;
const now = () => performance.now();

ta.addEventListener("beforeinput", (e) => {
  if (done) return e.preventDefault();
  const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, type = e.inputType || "";
  if (!t0) { t0 = now(); sound.resume(); }
  let del = "", backward = true;
  if (a !== b) del = v.slice(a, b);
  else if (type === "deleteContentBackward") del = v.slice(Math.max(0, a - 1), a);
  else if (type === "deleteContentForward") { del = v.slice(a, a + 1); backward = false; }
  else if (type === "deleteWordBackward") del = v.slice(0, a).match(/\S*\s*$/)[0];
  else if (type.startsWith("delete") && type.includes("Line")) del = v.slice(0, a);
  if (del) {
    const t = now() - t0;
    events.push({ t, kind: "del" });
    if (lastKind === "del" && t - lastDel < 1500 && frags.length) {   // one run of deleting = one fragment
      frags[frags.length - 1] = backward ? del + frags[frags.length - 1] : frags[frags.length - 1] + del;
    } else frags.push(del);
    lastDel = t; lastKind = "del";
  }
  if (type === "insertFromPaste" || type === "insertFromDrop") pasted = true;
});

ta.addEventListener("input", (e) => {
  if (done) return;
  if (e.inputType?.startsWith("insert") && e.data) {
    for (const ch of e.data) events.push({ t: now() - t0, kind: "ins", ch });
    lastKind = "ins";
    if (e.data !== " ") sound.tick();
  }
  typed.textContent = ta.value.toUpperCase();
  entry.classList.toggle("short", typed.offsetWidth < 800);
  hint.classList.remove("on");
  clearTimeout(idleTimer);
  if (ta.value.trim()) idleTimer = setTimeout(() => hint.classList.add("on"), 4000);
  readings();
});

addEventListener("keydown", (e) => {
  if (done) {
    if (e.key === "p" || e.key === "P") print();
    if (e.key === "r" || e.key === "R") location.reload();
    return;
  }
  ta.focus();
  if (e.key === "Enter") { e.preventDefault(); if (ta.value.trim()) submit(); }
});
addEventListener("pointerdown", () => ta.focus());
ta.focus();

// ---------- measures ----------
function stats() {
  const ins = events.filter((e) => e.kind === "ins");
  const end = events.length ? events[events.length - 1].t : 0;
  const gaps = events.slice(1).map((e, i) => ({ d: e.t - events[i].t, i: i + 1 }));
  const pauses = gaps.filter((g) => g.d > 1000);
  const longest = gaps.reduce((m, g) => (g.d > m.d ? g : m), { d: 0, i: -1 });
  const flow = gaps.filter((g) => g.d < 1000 && events[g.i].kind === "ins").map((g) => g.d);
  const mean = flow.length ? flow.reduce((a, b) => a + b, 0) / flow.length : 0;
  const sd = flow.length ? Math.sqrt(flow.reduce((a, b) => a + (b - mean) ** 2, 0) / flow.length) : 0;
  const words = ta.value.trim().split(/\s+/).filter(Boolean).length;
  const wpm = end > 1500 ? Math.round(words / (end / 60000)) : 0;
  return { ins, end, pauses, longest, mean, sd, wpm, corrections: frags.length };
}

// the word typed right after the longest pause
function wordAfter(i) {
  let w = "";
  for (let k = i; k < events.length; k++) {
    const e = events[k];
    if (e.kind !== "ins" || (k > i && e.t - events[k - 1].t > 1000)) break;
    if (/\s/.test(e.ch)) { if (w) break; else continue; }
    w += e.ch;
  }
  return w.replace(/[^\p{L}\p{N}'’-]/gu, "");
}

const sec = (ms) => (ms / 1000).toFixed(1);
function readings() {
  const s = stats();
  $("r-keys").textContent = s.ins.length;
  $("r-wpm").textContent = s.wpm ? `${s.wpm} WPM` : "- WPM";
  $("r-pauses").textContent = s.pauses.length;
  $("r-corr").textContent = s.corrections;
}
(function tick() {
  const t = t0 && !done ? now() - t0 : 0;
  if (!done) $("clock").textContent = `${String(Math.floor(t / 60000)).padStart(2, "0")}:${(t / 1000 % 60).toFixed(1).padStart(4, "0")}`;
  requestAnimationFrame(tick);
})();

// ---------- the text detector: reads the words only ----------
// words detectors (and people) now call "AI-sounding"; most are just what humans say when they mean it
const FLAG = new Set(("love miss feel feeling heart moments moment memories memory truly deeply journey connection meaningful " +
  "cherish grateful human humans emotions emotion life beautiful together hope simply really always never everything world " +
  "soul dream dreams sorry alone lonely mother mum mom father dad home time real someone forever still").split(" "));
function detect(text) {
  const flagged = [...new Set(text.toLowerCase().match(/[\p{L}'’]+/gu) || [])].filter((w) => FLAG.has(w));
  const tidy = /^[A-Z]/.test(text.trim()) && /[.!?]$/.test(text.trim());
  const len = text.trim().split(/\s+/).length;
  const score = Math.max(61, Math.min(96, 58 + flagged.length * 7 + (tidy ? 9 : 0) + Math.min(len, 12) + (pasted ? 20 : 0)));
  return { score, flagged };
}

// ---------- the screens after ENTER ----------
// every human sign is read as a sign of AI: a pause = copying, a deletion = revising generated text,
// neither = too fluent. The machine never ignores the evidence, it explains it wrong.
// a line is a string, or an array of segments [text, struck?]
async function show(a, b = "", hold = 2600) {
  const say = $("say");
  say.classList.add("out");
  await sleep(450);
  $("s1").textContent = ""; $("s2").textContent = "";
  say.classList.remove("out");
  await typeLine($("s1"), a);
  if (b) { await sleep(250); await typeLine($("s2"), b); }
  await sleep(hold);
}
async function typeLine(el, line) {
  const segs = typeof line === "string" ? [[line, false]] : line;
  for (const [t, strike] of segs) await typeInPlace(el, t, strike);
}

// the whole segment is laid out first (invisible), the letters appear where they will stay; a steady pace, no glitch
async function typeInPlace(el, text, strike = false) {
  const wrap = strike ? document.createElement("s") : document.createElement("span");
  el.append(wrap);
  const shown = document.createElement("span"), ghost = document.createElement("span");
  ghost.className = "ghost"; ghost.textContent = text;
  wrap.append(shown, ghost);
  const chars = [...text];
  for (let i = 0; i < chars.length; i++) {
    shown.textContent += chars[i];
    ghost.textContent = chars.slice(i + 1).join("");
    if (chars[i] !== " " && chars[i] !== ".") sound.tick();
    await sleep(38);
  }
  ghost.remove();
}

async function submit() {
  done = true;
  clearTimeout(idleTimer);
  hint.classList.remove("on");
  const text = ta.value.trim();
  const s = stats(), d = detect(text);
  const after = s.longest.i > 0 ? wordAfter(s.longest.i) : "";

  $("ask").classList.add("out");
  $("readout").classList.add("off");
  await sleep(450);

  await show("KEYSTROKE ANALYSIS.", "", 1600);
  const paused = s.longest.d > 1000;
  if (paused) await show(`PAUSE: ${sec(s.longest.d)} S${after ? ` BEFORE "${after.toUpperCase()}"` : ""}.`, "CONSISTENT WITH COPYING FROM ANOTHER SOURCE.", 3000);
  if (frags.length) await show([["DELETED: ", false], [`"${frags[0].trim().toUpperCase() || "·"}"`, true], [".", false]], "CONSISTENT WITH REVISING GENERATED TEXT.", 3200);
  if (!paused && !frags.length) await show("NO HESITATION. NO CORRECTIONS.", "CONSISTENT WITH GENERATED TEXT.", 3000);
  await show(`TEXT: ${d.score}% LIKELY AI-GENERATED.`, "", 2800);
  await show("ASSESSED BY: AUTOMATED SYSTEM.", "", 2400);
  sound.deny?.();
  await show("HUMAN AUTHORSHIP NOT ESTABLISHED.", "", 2600);

  await makeReceipt(text, s, d, paused);
  print();
  await show("PLEASE COLLECT YOUR RECEIPT.", "", 0);
}

// ---------- receipt (printed, not shown) ----------
let paper = null;
async function makeReceipt(text, s, d, paused) {
  const notes = ["you wrote:", `"${text.toLowerCase()}"`];
  if (frags.length) { notes.push("", "you deleted:"); for (const f of frags.slice(0, 4)) notes.push({ t: `"${f.trim().toLowerCase() || "·"}"`, strike: true }); }
  notes.push("", "assessed by: automated system.");
  paper = await renderReceipt({
    subject, score: 100 - d.score, photo: await samplePhoto(),
    items: [
      ["stability", "pass"], ["smile", "not genuine"], ["sadness", "0.31"],
      ...(paused ? [["pause", "copying suspected"]] : []),
      ...(frags.length ? [["deletions", "revising suspected"]] : []),
      ...(!paused && !frags.length ? [["typing", "too fluent"]] : []),
      ["text", `${d.score}% ai-generated`],
      ["someone you miss", "not found"],
    ],
    notes,
  });
}

// this page has no camera: the photo slot uses a sample face (the main flow uses the visitor's sad photo)
async function samplePhoto() {
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = "assets/faces/f1.png"; });
    const side = Math.min(img.width, img.height);
    return ditherPhoto(img, (img.width - side) / 2, (img.height - side) / 2, side, false);
  } catch { return null; }
}

async function print() {
  if (!paper) return;
  try { await printCanvas(paper); } catch { /* no printer: the page carries on */ }
  window.__receipt = paper.toDataURL("image/png");   // for checking without a printer
}
