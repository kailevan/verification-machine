// V3 "loading" screens, after the crash-screen moodboard image (slide 3, right):
// a dense memory dump fills the blue screen from the top, real text first, then the lower rows
// break up into corrupted symbols. Used for the boot, the analysis and the final crash.

const GLYPHS = "░▒▓█▀▄▌▐■□▪▫◘◙○●◊♠♣♥♦☺☻♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼╔╗╚╝║═╬╫╪┼┤├┬┴╣╠╩╦¤µ¥ß÷±°·";
const MODULES = [
  "empathy.sys", "grief.dll", "smile_auth.sys", "tear_duct.drv", "sincerity.dll", "nostalgia.sys",
  "loneliness.sys", "memory.dll", "hesitation.sys", "shame.drv", "longing.sys", "mother.dll",
  "laughter.sys", "boredom.sys", "doubt.dll", "fear.sys", "guilt.drv", "hope.sys", "tenderness.dll",
  "regret.sys", "jealousy.sys", "faith.dll", "sleep.sys", "appetite.drv", "desire.sys", "humour.dll",
  "patience.sys", "pain.sys", "touch.drv", "breath.sys", "childhood.dll", "home.sys",
];

const hex = (n) => Array.from({ length: n }, () => "0123456789abcdef"[(Math.random() * 16) | 0]).join("");
const pad = (s, n) => (s + " ".repeat(n)).slice(0, n);
const pick = (a) => a[(Math.random() * a.length) | 0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the body of the dump: a two-column module table, then a dword dump
export function dumpLines({ head = [], tail = [], rows = 14 } = {}) {
  const mods = [...MODULES].sort(() => Math.random() - 0.5);
  const out = [...head, "", pad("Dll Base DateStmp - Name", 46) + "Dll Base DateStmp - Name"];
  for (let i = 0; i < rows; i++) {
    const a = `${hex(8)} ${hex(8)} - ${mods[(i * 2) % mods.length]}`;
    const b = `${hex(8)} ${hex(8)} - ${mods[(i * 2 + 1) % mods.length]}`;
    out.push(pad(a, 46) + b);
  }
  out.push("", "Address  dword dump   Build [2026]                              - Name");
  for (let i = 0; i < 4; i++) out.push(`${hex(8)} ${hex(8)} ${hex(8)} ${hex(8)} ${hex(8)} ${hex(8)}  - ${pick(MODULES)}`);
  out.push("", ...tail);
  return out;
}

// a corrupted row: the same width, real characters thinning out into symbols
function corrupt(line, amount, width) {
  const src = line.padEnd(width, " ");
  let s = "";
  for (let i = 0; i < width; i++) {
    const r = Math.random();
    if (r < amount * 0.55) s += pick(GLYPHS);
    else if (r < amount * 0.8) s += " ";
    else s += src[i] === " " && Math.random() < amount * 0.5 ? pick("0123456789abcdefXX=_") : src[i];
  }
  return s;
}

// el: a <pre> that covers the screen. Real lines type in fast, then the bottom of the screen corrupts.
// standby: end on an empty blue screen with one small centred line ("PLEASE STAND BY")
// hold: the finished, corrupted screen stays this long before it cuts. A newer runDump on the same element stops this one.
// clean: the lines just type out in order, no corrupted rows and no break-up (used once the machine is working, not booting)
export async function runDump(el, lines, { ms = 2600, hold = 0, sound = null, standby = "", stay = false, clean = false } = {}) {
  const run = (el._run = (el._run || 0) + 1);
  const live = () => el._run === run;
  el.hidden = false;
  el.dataset.live = "";                     // stays covering the screen even while it is empty (no eye bleeding through)
  el.classList.remove("standby");
  el.textContent = "";
  const cs = getComputedStyle(el);
  const charW = (parseFloat(cs.fontSize) || 17) * 0.6;
  const fullW = Math.floor((el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)) / charW);
  const width = Math.max(...lines.map((l) => l.length), fullW || 72);
  const total = clean ? lines.length : Math.max(lines.length + 10, Math.ceil(window.innerHeight / Math.max(12, parseFloat(getComputedStyle(el).lineHeight) || 22)));
  const t0 = performance.now();
  const shown = [];
  let lastTick = 0;
  await new Promise((res) => {
    const step = (now) => {
      if (!live()) return res();
      const p = Math.min(1, (now - t0) / ms);
      const want = clean ? Math.ceil(p * total) : Math.floor(Math.min(1, p / 0.7) * total);   // the screen is full at 70%, then it degrades
      while (shown.length < want) {
        const i = shown.length;
        shown.push(i < lines.length ? lines[i] : corrupt(pick(lines), 0.35 + Math.random() * 0.5, width));
      }
      const rows = shown.map((l, i) => {
        const depth = i / total;                                   // lower rows corrupt more
        if (clean) return l;
        const rot = Math.max(0, (p - 0.45) * 2.2) * Math.max(0, depth - 0.35) * 2;
        return rot > 0.02 && Math.random() < 0.9 ? corrupt(l, Math.min(1, rot), width) : l;
      });
      el.textContent = rows.join("\n");
      if (sound && now - lastTick > 45) { sound.tick(); lastTick = now; }
      if (p < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
  if (live()) await sleep(hold);
  if (standby && live()) {
    el.textContent = "";
    el.classList.add("standby");
    await sleep(500);                       // a beat of empty blue before the line
    if (!live()) return;
    el.textContent = standby;
    await sleep(2200);
  }
  if (!live() || stay) return;
  el.classList.remove("standby");
  delete el.dataset.live;
  el.hidden = true;
  el.textContent = "";
}
