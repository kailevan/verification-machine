// Old-TV grain for the text-only screens (the same noise as the opening sequence):
// moving speckles in the look's ink colour and a slow rolling bright bar.

export function createGrain(canvas, rgb, strength = 0.26) {
  const g = canvas.getContext("2d");
  const ink = (a) => `rgba(${rgb.join(",")},${a})`;
  const tiles = Array.from({ length: 4 }, () => {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const x = c.getContext("2d");
    const im = x.createImageData(160, 160);
    for (let i = 0; i < im.data.length; i += 4) {
      im.data[i] = rgb[0]; im.data[i + 1] = rgb[1]; im.data[i + 2] = rgb[2];
      im.data[i + 3] = Math.random() < 0.45 ? Math.random() * 255 : 0;
    }
    x.putImageData(im, 0, 0);
    return c;
  });

  let on = false;
  function frame(now) {
    if (!on) return;
    const dpr = window.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    const W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    g.clearRect(0, 0, W, H);
    g.globalAlpha = strength;
    const tile = tiles[(now / 40 | 0) % tiles.length];
    const s = 160 * Math.max(1, dpr * 1.2);
    const ox = Math.random() * s, oy = Math.random() * s;
    for (let y = -oy; y < H; y += s) for (let x = -ox; x < W; x += s) g.drawImage(tile, x, y, s, s);
    g.globalAlpha = 1;
    const barH = H * 0.14, by = ((now * 0.05 * dpr) % (H + barH * 2)) - barH;
    const grad = g.createLinearGradient(0, by, 0, by + barH);
    grad.addColorStop(0, ink(0)); grad.addColorStop(0.5, ink(0.06)); grad.addColorStop(1, ink(0));
    g.fillStyle = grad;
    g.fillRect(0, by, W, barH);
    requestAnimationFrame(frame);
  }

  return {
    show() { if (on) return; on = true; canvas.hidden = false; requestAnimationFrame(frame); },
    hide() { on = false; canvas.hidden = true; g.clearRect(0, 0, canvas.width, canvas.height); },
  };
}
