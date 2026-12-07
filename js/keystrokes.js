// Keystroke recording for the "type something only a human would say" step (7 Dec).
// Records every key and every deletion on a text input, then reads every human sign as a sign of AI:
// a pause = copying from another source, a deletion = revising generated text, neither = too fluent.
// The text score only reads the words ("AI-sounding" = what people say when they mean it), so you can't win.

// onChange(m): called after every key with the live measures { keys, wpm, pauses, corrections }
export function recordKeys(input, onChange = null) {
  const events = [];   // { t, kind: "ins" | "del", ch? }
  const frags = [];    // deleted fragments, one per run of deleting
  let t0 = 0, lastDel = -1e9, lastKind = "";
  const now = () => performance.now();

  const before = (e) => {
    const v = input.value, a = input.selectionStart ?? v.length, b = input.selectionEnd ?? a, type = e.inputType || "";
    if (!t0) t0 = now();
    let del = "", backward = true;
    if (a !== b) del = v.slice(a, b);
    else if (type === "deleteContentBackward") del = v.slice(Math.max(0, a - 1), a);
    else if (type === "deleteContentForward") { del = v.slice(a, a + 1); backward = false; }
    else if (type === "deleteWordBackward") del = v.slice(0, a).match(/\S*\s*$/)[0];
    else if (type.startsWith("delete") && type.includes("Line")) del = v.slice(0, a);
    if (!del) return;
    const t = now() - t0;
    events.push({ t, kind: "del" });
    if (lastKind === "del" && t - lastDel < 1500 && frags.length) {
      frags[frags.length - 1] = backward ? del + frags[frags.length - 1] : frags[frags.length - 1] + del;
    } else frags.push(del);
    lastDel = t; lastKind = "del";
  };
  const typed = (e) => {
    if (!e.inputType?.startsWith("insert") || !e.data) return;
    if (!t0) t0 = now();
    for (const ch of e.data) events.push({ t: now() - t0, kind: "ins", ch });
    lastKind = "ins";
  };
  const live = () => {
    if (!onChange) return;
    const ins = events.filter((e) => e.kind === "ins").length;
    const pauses = events.slice(1).filter((e, i) => e.t - events[i].t > 1000).length;
    const el = events.length ? events[events.length - 1].t : 0;
    const words = input.value.trim().split(/\s+/).filter(Boolean).length;
    onChange({ keys: ins, wpm: el > 1500 ? Math.round(words / (el / 60000)) : 0, pauses, corrections: frags.length });
  };
  const after = () => setTimeout(live, 0);
  input.addEventListener("beforeinput", before);
  input.addEventListener("input", after);
  input.addEventListener("input", typed);

  return {
    // stop listening and return what the machine makes of it
    stop(text) {
      input.removeEventListener("beforeinput", before);
      input.removeEventListener("input", after);
      input.removeEventListener("input", typed);
      const gaps = events.slice(1).map((e, i) => ({ d: e.t - events[i].t, i: i + 1 }));
      const longest = gaps.reduce((m, g) => (g.d > m.d ? g : m), { d: 0, i: -1 });
      const paused = longest.d > 1000;
      return {
        paused,
        pauseS: (longest.d / 1000).toFixed(1),
        after: paused ? wordAfter(events, longest.i).toUpperCase() : "",
        pauses: gaps.filter((g) => g.d > 1000).length,
        deleted: frags.map((f) => f.trim().toUpperCase()).filter(Boolean),
        ai: aiScore(text),
      };
    },
  };
}

// the word typed right after the longest pause
function wordAfter(events, i) {
  let w = "";
  for (let k = i; k < events.length; k++) {
    const e = events[k];
    if (e.kind !== "ins" || (k > i && e.t - events[k - 1].t > 1000)) break;
    if (/\s/.test(e.ch)) { if (w) break; else continue; }
    w += e.ch;
  }
  return w.replace(/[^\p{L}\p{N}'’-]/gu, "");
}

// words detectors (and people) now call "AI-sounding"
const FLAG = new Set(("love miss feel feeling heart moments moment memories memory truly deeply journey connection meaningful " +
  "cherish grateful human humans emotions emotion life beautiful together hope simply really always never everything world " +
  "soul dream dreams sorry alone lonely mother mum mom father dad home time real someone forever still").split(" "));
export function aiScore(text) {
  const t = text.trim();
  const flagged = new Set(t.toLowerCase().match(/[\p{L}'’]+/gu) || []);
  let n = 0; for (const w of flagged) if (FLAG.has(w)) n++;
  const tidy = /^[A-Z]/.test(t) && /[.!?]$/.test(t);
  return Math.max(61, Math.min(96, 58 + n * 7 + (tidy ? 9 : 0) + Math.min(t.split(/\s+/).length, 12)));
}
