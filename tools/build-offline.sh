#!/bin/bash
# Builds the offline folder for another Mac (AirDrop it, double-click, works without internet and without installing anything):
#   carte blanche/Verification Machine/
#     Start Machine.command    the real machine, full screen, prints the receipt
#     Start Filming.command    the filming page (ENTER = menu)
#     Print Test.command       one task, then a receipt prints
#     Stop.command             stops the local server
#     READ ME.txt
#     machine/                 the site, the face-tracking files, the fonts and the Perl server
# Run again after every change:  bash tools/build-offline.sh
set -e
SRC="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$(dirname "$SRC")/Verification Machine"
rm -rf "$OUT"
mkdir -p "$OUT/machine"
rsync -a --exclude '.git' --exclude '.DS_Store' --exclude 'app' --exclude 'prints' --exclude 'tools' --exclude '__pycache__' \
  "$SRC/" "$OUT/machine/"

# one launcher, three pages
launcher() {   # $1 file name, $2 page (path + query), $3 what it is
cat > "$OUT/$1" <<EOF
#!/bin/bash
# $3
# Starts the local server (Perl, already on every Mac) if it is not running, then opens the page:
# in its own full-screen Chrome window if Chrome is installed, otherwise in Safari.
cd "\$(dirname "\$0")/machine" || exit 1
URL="http://localhost:8123/$2"
if ! curl -s -o /dev/null http://localhost:8123/; then
  nohup /usr/bin/perl serve.pl > "\${TMPDIR:-/tmp}/verification-machine.log" 2>&1 &
  for i in \$(seq 1 50); do curl -s -o /dev/null http://localhost:8123/ && break; sleep 0.2; done
fi
if open -Ra "Google Chrome" 2>/dev/null; then
  open -na "Google Chrome" --args \\
    --user-data-dir="\$HOME/Library/Application Support/VerificationMachine/chrome" \\
    --kiosk --use-fake-ui-for-media-stream --autoplay-policy=no-user-gesture-required \\
    --no-first-run --no-default-browser-check --disable-translate --disable-features=Translate "\$URL"
  echo "Opened in Chrome, full screen. Quit with Cmd+Q."
else
  open -a Safari "\$URL"
  echo "Opened in Safari. Full screen: Ctrl+Cmd+F. Allow the camera when Safari asks."
fi
echo "You can close this window. The machine keeps running until you double-click Stop.command."
EOF
chmod +x "$OUT/$1"
}
launcher "Start Machine.command" "?look=v3&print=1" "The Verification Machine, full screen, receipt printing on."
launcher "Start Filming.command" "?look=v3&film" "The filming page. ENTER opens the shot menu."
launcher "Print Test.command" "test.html" "Printer test: SPACE = look sad, photo, print. S = print with a sample photo."

cat > "$OUT/Stop.command" <<'EOF'
#!/bin/bash
# Stops the machine's local server (close the browser window with Cmd+Q).
pkill -f "perl serve.pl" && echo "Stopped." || echo "It was not running."
EOF
chmod +x "$OUT/Stop.command"

cat > "$OUT/READ ME.txt" <<'EOF'
VERIFICATION MACHINE (offline)

Works without internet and without installing anything.

1. Plug in the receipt printer (USB) and turn it on. The Mac adds it by itself.
2. Double-click "Start Machine.command".
   - With Google Chrome on the Mac: it opens full screen and the camera is allowed automatically.
   - Without Chrome: it opens in Safari. Press Ctrl+Cmd+F for full screen and allow the camera.
3. To stop: Cmd+Q, then double-click "Stop.command".

Filming: double-click "Start Filming.command". ENTER opens and closes the shot menu.
  1-9, Q, W choose a shot · C camera colour · T hide text · SPACE replay · 0 full run
Printer check: double-click "Print Test.command", press S.

THE FIRST TIME ONLY: macOS may say the file "cannot be opened" (it came over AirDrop).
  Open System Settings > Privacy & Security, scroll down, click "Open Anyway" next to the file's name.
  Or: right-click the file > Open > Open.
  If neither works: open Terminal, type   bash   and a space, drag the .command file into the window, press Enter.

If nothing prints: check the printer is on and has paper. Each receipt is also saved in machine/prints/last.bin.
EOF
echo "Built: $OUT"
du -sh "$OUT"
