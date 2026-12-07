// The printed receipt (design handoff 2026-12-06, "receipt a"): drawn as ONE 576-dot-wide, pure black/white
// image, then sent to the thermal printer as raster data through _serve.py (POST /print).
//
//   SUBJECT 1714                06/12/26 14:32
//              [ photo, 65% wide ]
//                    62%                (Helvetica Neue, big)
//                   human
//   - - - - - - - - - - - - - - - - - - - -
//              stability · pass  ...    (lowercase results, centred)

export const W = 576;                     // printable dots across an 80 mm roll
export const PHOTO = 376;                 // ~65% of the width, a multiple of 8
const MONO = '"IBM Plex Mono", ui-monospace, monospace';
const HELV = '"Helvetica Neue", Helvetica, Arial, sans-serif';

const two = (n) => String(n).padStart(2, "0");
export const stamp = (d = new Date()) =>
  `${two(d.getDate())}/${two(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${two(d.getHours())}:${two(d.getMinutes())}`;

// data = { subject, score, items: [[label, result], ...], photo: dataURL|null,
//          notes: optional block under a second rule, each entry a string or { t, strike } (struck through = deleted text) }
export async function renderReceipt(data) {
  await Promise.all([document.fonts.load(`400 22px ${MONO}`), document.fonts.load(`400 110px ${HELV}`)]).catch(() => {});
  const photo = data.photo ? await loadImg(data.photo) : null;

  const M = 20;                                           // side margin
  const notes = wrapNotes(data.notes || [], W - 2 * M);
  const TOP = 60, GAP = 64, BOTTOM = 90;                  // paper above the header, white space around the photo, paper after the last line
  const H = TOP + 18 + GAP + (photo ? PHOTO + GAP : 0) + 84 + 14 + 22 + 30 + 2 + 30 + data.items.length * 35 + (notes.length ? 30 + 2 + 30 + notes.length * 30 : 0) + BOTTOM;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#000"; g.textBaseline = "alphabetic";

  let y = TOP + 14;                                       // header baseline
  g.font = `400 18px ${MONO}`;
  g.textAlign = "left"; g.fillText(`SUBJECT ${data.subject}`, M, y);
  g.textAlign = "right"; g.fillText(stamp(data.date), W - M, y);
  y += 4 + GAP;

  if (photo) {                                            // already 1-bit: never smooth it
    g.imageSmoothingEnabled = false;
    g.drawImage(photo, (W - PHOTO) / 2, y, PHOTO, PHOTO);
    y += PHOTO + GAP;
  }

  g.textAlign = "center";
  g.font = `400 110px ${HELV}`;
  if ("letterSpacing" in g) g.letterSpacing = "-3px";    // -0.03em
  y += 80; g.fillText(`${data.score}%`, W / 2, y);       // cap height of 110px Helvetica ≈ 80
  if ("letterSpacing" in g) g.letterSpacing = "0px";
  g.font = `400 18px ${MONO}`;
  y += 14 + 22; g.fillText("human", W / 2, y);
  y += 30;

  for (let x = M; x < W - M; x += 12) g.fillRect(x, y, 6, 2);   // one dashed rule, solid black
  y += 2 + 30;

  g.font = `400 22px ${MONO}`;
  for (const [k, v] of data.items) { y += 24; g.fillText(`${k} · ${v}`, W / 2, y); y += 11; }

  if (notes.length) {                                     // the typing record: what was said, what was deleted
    y += 30;
    for (let x = M; x < W - M; x += 12) g.fillRect(x, y, 6, 2);
    y += 2 + 30;
    g.font = `400 20px ${MONO}`;
    for (const n of notes) {
      y += 22; g.fillText(n.t, W / 2, y);
      if (n.strike) { const w = g.measureText(n.t).width; g.fillRect(W / 2 - w / 2, y - 7, w, 2); }
      y += 8;
    }
  }

  threshold(c);                                           // thermal paper has no grey
  return c;
}

// sends a rendered receipt to the printer; resolves with the server's answer
export async function printCanvas(c) {
  const g = c.getContext("2d"), w = c.width, h = c.height;
  const d = g.getImageData(0, 0, w, h).data, rb = w / 8, out = new Uint8Array(rb * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (d[(y * w + x) * 4] < 128) out[y * rb + (x >> 3)] |= 0x80 >> (x & 7);
  let s = ""; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
  const r = await fetch("/print", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ blocks: [{ img: { w, h, bits: btoa(s) } }] }) });
  const j = await r.json().catch(() => ({}));
  console.log("[print]", r.status, j);
  return { status: r.status, ...j };
}

// a camera (or any image) -> square, greyscale, contrast, Atkinson-dithered dataURL at PHOTO dots
export function ditherPhoto(src, sx, sy, side, mirror = true) {
  const c = document.createElement("canvas");
  c.width = c.height = PHOTO;
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, PHOTO, PHOTO);
  g.filter = "grayscale(1) contrast(1.3) brightness(1.08)";
  if (mirror) { g.translate(PHOTO, 0); g.scale(-1, 1); }
  g.drawImage(src, sx, sy, side, side, 0, 0, PHOTO, PHOTO);
  atkinson(c);
  return c.toDataURL("image/png");
}

function atkinson(c) {
  const g = c.getContext("2d"), w = c.width, h = c.height;
  const img = g.getImageData(0, 0, w, h), d = img.data, lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  const add = (x, y, e) => { if (x >= 0 && x < w && y < h) lum[y * w + x] += e; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, nv = lum[i] < 128 ? 0 : 255, e = (lum[i] - nv) / 8;
    lum[i] = nv;
    add(x + 1, y, e); add(x + 2, y, e); add(x - 1, y + 1, e); add(x, y + 1, e); add(x + 1, y + 1, e); add(x, y + 2, e);
  }
  for (let i = 0; i < w * h; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = lum[i]; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
}

function threshold(c) {
  const g = c.getContext("2d"), img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = d[i] < 170 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  g.putImageData(img, 0, 0);
}

// splits each note into lines that fit the paper (20px mono), keeping the strike flag
function wrapNotes(notes, max) {
  const g = document.createElement("canvas").getContext("2d");
  g.font = `400 20px ${MONO}`;
  const out = [];
  for (const raw of notes) {
    const n = typeof raw === "string" ? { t: raw } : raw;
    if (!n.t) { out.push({ t: "" }); continue; }
    let ln = "";
    for (const w of n.t.split(" ")) {
      const next = ln ? ln + " " + w : w;
      if (ln && g.measureText(next).width > max) { out.push({ t: ln, strike: n.strike }); ln = w; } else ln = next;
    }
    out.push({ t: ln, strike: n.strike });
  }
  return out;
}

const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
