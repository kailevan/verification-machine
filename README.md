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
- Test: REMAIN STILL (a wall of your own eye) → SMILE LIKE YOU MEAN IT (twice) → DISPLAY SADNESS (receipt photo) → SAY SOMETHING ONLY A HUMAN WOULD SAY (microphone, live transcript, then "similar responses" stats against 40 made-up answers + every earlier visitor) → CLOSE YOUR EYES, THINK OF SOMEONE YOU MISS (one huge close-up of your eye, tone after 8 s) → closing screen. The receipt prints but never shows on screen; the page restarts itself for the next person 14 s later.
- Options: `&font=silk` or `&font=vt` (other pixel fonts), `&lang=fr` (French speech), `&speech=0` (type the answer instead of speaking), `&loop=0` (no restart).
- Speech uses Chrome's speech recognition, which sends the audio to Google. Allow the microphone once before the show (it is asked at the speech question).
- Visitors' photos and answers stay in this browser only (localStorage). R restarts.

## Receipt printer

- **Buy:** Star TSP143IV UE (USB + LAN, auto-cutter), **80 mm** paper. It is the only major brand whose current Mac driver names macOS 26 (this Mac). Second choice: Epson TM-m30III, but check its macOS 26 driver first. Avoid cheap unbranded printers (no reliable Mac driver).
- The receipt is laid out for it: 72 mm printable width, 42 characters per line, the photo exactly 576 dots wide (one pixel per printer dot), and the printed page is exactly as long as the receipt so no blank paper feeds. For 58 mm paper add `&paper=58` (48 mm, 32 characters, 384 dots).
- **Once, before the show:** print one receipt by hand from Chrome (press P at the end) with Margins **None**, Scale **100 %**, **Headers and footers off**. Kiosk printing reuses these settings.
- Full research: `../visuals/receipt_printer_research.md`.

## Installation night (kiosk)

1. Make the receipt printer the Mac's default printer (80 mm roll; add `&paper=58` for 58 mm).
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
