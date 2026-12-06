# Verification Machine

Plain HTML/CSS/JS. Webcam + MediaPipe face tracking, an opening sequence, a test, and a printed receipt.

## Run

```
cd machine
python3 _serve.py          # then open http://localhost:8123
```

`_serve.py` stops the browser from keeping old copies of the files. Allow the camera "on every visit".

## Looks and start screens

- Looks: `?look=light` (default) or `?look=dark`. Key **L** switches, **H** hides the switch. (`green`, `system` and the OLD demo `?look=current` still open by URL.)
- Start screens: `?intro=seq` (default: the watching eye) or `head | oval | faces | boot | eye | splash`.
- `?debug=1` shows how big the face is in the camera, to tune the distances in `js/intro.js` (`NEAR`, `SEATED`).

## V2 (`?look=v2`, group feedback 30 Nov)

The LIGHT layout in green phosphor, one big pixel font in 40-column mode, centred text, a third faster.
- Start: the eye is drawn on a real 320 x 240 screen (hard pixels). The faces grid shows the last visitors' photos (dithered), filled up with the averaged faces.
- Test: REMAIN STILL (a wall of your own eye) → SMILE LIKE YOU MEAN IT (twice) → DISPLAY SADNESS (receipt photo) → TYPE SOMETHING ONLY A HUMAN WOULD SAY (typed on the keyboard, then "similar responses" stats against 40 made-up answers + every earlier visitor) → TYPE THE NAME OF SOMEONE YOU MISS (then one huge close-up of your eye while it "verifies": no matching record) → closing screen. The receipt prints but never shows on screen; the page restarts itself for the next person 14 s later.
- Text types out in place: each line is laid out first, then its letters appear, so centred text never slides. The noise is the same soft grain as the other looks; only the eye is pixelated.
- Options: `&font=silk` or `&font=vt` (other pixel fonts), `&loop=0` (no restart).
- Visitors' photos and answers stay in this browser only (localStorage). R restarts.

## V3 (`?look=v3`, iMac, 4 Dec)

The screen is now an iMac (16:9, whole window). Moodboard: Canva "STORYBOARD", slide 3.
- Colour: crash-screen blue **#030284** (sampled from the right-hand image), white text, IBM Plex Mono. No CRT vignette, no rolling bar.
- Camera: full screen under two blue bands, blue duotone (shadows blue, highlights near white), white numbered points.
- Loading screens = a memory dump (`js/dump.js`): real lines (the "modules" are empathy.sys, grief.dll, mother.dll…), then the bottom rows corrupt into symbols, ending on PLEASE STAND BY. Used for the boot, the analysis of the typed answer, and the final crash (STOP: SUBJECT_NOT_HUMAN) before VERIFICATION FAILED.
- REMAIN STILL: one eye, already full screen (the zoom is never seen: Kai, 4 Dec), holds, then multiplies 2x2 → 4x4 → 8x8 with a shutter click each time. Its clock starts only when the text screen in front of it goes. Each cell is a few frames behind its neighbour, so a blink ripples across the wall. The bands slide away and the instruction becomes a subtitle.
- VERIFYING (person missed): one huge eye, already zoomed in, that keeps creeping closer.
- Typing screens show PRESS ENTER TO CONFIRM under the field; it blinks if someone typed and waits 4 s without pressing ENTER.
- Every cut tears for a fifth of a second.
- Pace (feedback 4 Dec): every step finishes and is held before the next starts. The dump holds on its corrupted screen, then a beat of empty blue, then PLEASE STAND BY; a beat of empty blue between two text screens; slower reading time.
- **Filming page:** http://localhost:8123/?look=v3&film : no test, every shot on its own key, held until the next key. 1 eye wall 8x8 · 2 eye wall 3x3 · 3 one eye · 4 face + points · 5 loading dump · 6 crash · 7 PLEASE STAND BY · 8 SO, WHAT DO YOU FEEL? · 0 full run. SPACE replays, T hides the text (clean shots), H hides the menu.
- **Swiss pass (4 Dec):** one system for every screen. Unit = one line of 30 px on a 1920 x 1080 screen (64 x 36 squares). One family, two sizes: S 20 on 1 line (header, readings, dumps, subtitles), L 40 on 2 lines (everything the machine says). 4 columns of 13 squares, gaps of 2, sides 3 (column block centred). Head margin 1 line, foot 2. Top band 5 lines, bottom band 4, camera 27. Every line, bar, underline and gutter is 2 px. Points are one line across. `&grid=1` shows the squares and columns.
- Same test script as V2. Serve with `python3 _serve.py`, open http://localhost:8123/?look=v3 (`&print=0&loop=0` for rehearsal).

## Group feedback, 4 Dec (applies to V2 and V3)

- V2 green is now full screen on the iMac and laid out exactly like V3 (same grid, bands, the four readings in one row). Every layout rule is `body[data-swiss]` in `css/v3.css`; `css/v2.css` only holds the green skin (pixel font, vignette, grain).
- V3 blue: one shade lighter (**#08079f**), the green one's pixel eye in the opening and its grain; opening text at the small size (S).
- Face points smaller (18 px across on 1080, was 30). The floating number next to the face is gone (the readings below already show it); all four readings stay.
- Calmer: text screens fade in and out (0.45 s) instead of snapping; no glitch tear on cuts; the eye wall: 1 eye 1.6 s, 2x2 0.9 s, 4x4 0.9 s, then 8x8 held ~5 s; the face no longer flashes between VERIFYING and the verdict.
- The typing field is a fixed one-line box: nothing moves when typing starts, long answers scroll inside it.
- "Thank you for your compliance" (screen + receipt).

## Receipt printer
- **The printer:** 80 mm USB thermal printer (arrived 2026-12-05). macOS calls it `STMicroelectronics_POS80_Printer_USB` and installs it as "Generic PostScript", which prints wrongly, so **Chrome's normal printing is not used.**
- **How it prints:** at the end of the test the page draws the whole receipt as ONE 576-dot-wide black/white image (`js/receipt.js`) and sends it to `_serve.py` (`POST /print`). The server sends it as raw ESC/POS raster (in 240-row strips), feeds past the blade and cuts, through `lp -d STMicroelectronics_POS80_Printer_USB -o raw`. No driver needed. A different printer name: start the server with `VM_PRINTER=<name> python3 _serve.py`.
- Every receipt is also saved to `prints/last.bin` (not in git), so it can be checked without the printer. The server says on start whether the printer is connected.
- **Layout = the group's design handoff ("receipt a", 2026-12-06):** SUBJECT + date on one line, dithered photo (376 dots, 65% of the width; the live sad photo), score in Helvetica Neue 110 px, "human", one dashed rule, five lowercase "label · result" lines in Plex Mono 22 px. Extra white space around the photo and at the top/bottom (`TOP`, `GAP`, `BOTTOM` in `js/receipt.js`). Tested on the real printer: 48 columns and 512 dots fit.
- **Print tester:** `test.html` (Dock app **Print Test**): SPACE = look sad → photo → prints; S = print with a sample photo; P = reprint. Score and sadness are random there.
- Auto-print runs only on localhost (or with `&print=1`); `&print=0` turns it off. **P** at the end prints again.
- Full research: `../visuals/receipt_printer_research.md`.

## Installation night (kiosk)

1. Plug in the receipt printer (USB); start `python3 _serve.py` (or the Dock app).
2. Start Chrome full screen, printing without a dialog and sound allowed before the first key:

```
open -na "Google Chrome" --args --kiosk --kiosk-printing --autoplay-policy=no-user-gesture-required "http://localhost:8123/?look=light"
```

Keys during the show: any key starts, **R** restarts, **P** prints the receipt again. `&print=0` turns printing off for rehearsals.

## Files

- `js/main.js` the test, the looks, the receipt
- `js/intro.js` the opening sequence (eye, faces, noise, stages)
- `js/sound.js` hum, typing ticks, shutter (synthesised)
- `css/style.css` all looks, built on a 640 x 480 grid (`--v` = one virtual pixel)
- `assets/faces/` the 8 averaged faces (from the Codex sketch in `../visuals/start_screens/`)

## The app (Dock)

`~/Applications/Verification Machine.app` (in the Dock; a copy lives in `app/`). One click: starts the local server if needed and opens the machine full screen in its own Chrome window (own profile, so it works even while normal Chrome is open; camera allowed automatically). **Cmd+Q** quits.
Settings at the top of `Contents/MacOS/launch`: `LOOK="v3"` (or `v2`), `PRINT="1"` = print the receipt at the end (through `_serve.py`), `0` = off.
