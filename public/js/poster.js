const DIMS = {
  '16:9': [2560, 1440],
  '9:16': [1440, 2560],
  '1:1': [2048, 2048]
};

const BG_MAP = {
  'deep-cosmos': ['#02040a', '#060d24', '#0b163a'],
  'midnight-abyss': ['#010205', '#03060f', '#060b1c'],
  'astral-violet': ['#05020d', '#100826', '#190d3a']
};

export async function renderPosterCanvas({
  snapshotUrl,
  ratio = '16:9',
  title = 'My Friendship Galaxy',
  subtitle = '',
  groups = [],
  people = [],
  bgTheme = 'deep-cosmos',
  showNames = true,
  showLegend = true,
  targetCanvas = null,
  previewScale = 1
}) {
  const [fullW, fullH] = DIMS[ratio] || DIMS['16:9'];
  const W = Math.round(fullW * previewScale);
  const H = Math.round(fullH * previewScale);
  const S = W / fullW;

  const cv = targetCanvas || document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d');

  // Deep cosmic backdrop
  const [c1, c2, c3] = BG_MAP[bgTheme] || BG_MAP['deep-cosmos'];
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, c1);
  bgGrad.addColorStop(0.55, c2);
  bgGrad.addColorStop(1, c3);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Draw live 3D camera snapshot smoothly blended
  if (snapshotUrl) {
    await new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const imgRatio = img.width / Math.max(1, img.height);
        const boxRatio = W / H;
        let dw, dh, dx, dy;
        if (imgRatio > boxRatio) {
          dh = H;
          dw = H * imgRatio;
          dx = (W - dw) / 2;
          dy = 0;
        } else {
          dw = W;
          dh = W / imgRatio;
          dx = 0;
          dy = (H - dh) / 2;
        }
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.restore();
        resolve();
      };
      img.onerror = resolve;
      img.src = snapshotUrl;
    });
  }

  // Soft outer radial vignette + bottom dedication scrim
  const vig = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
  vig.addColorStop(0, 'rgba(2, 4, 12, 0)');
  vig.addColorStop(1, 'rgba(2, 4, 12, 0.72)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  const botGrad = ctx.createLinearGradient(0, H - 360 * S, 0, H);
  botGrad.addColorStop(0, 'rgba(2, 4, 12, 0)');
  botGrad.addColorStop(1, 'rgba(2, 4, 12, 0.92)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, H - 360 * S, W, 360 * S);

  // Subtle observatory frame hairline
  const pad = Math.round(44 * S);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = Math.max(1, 1.5 * S);
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  // Top-left observatory watermark & constellation pills
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.font = `600 ${Math.round(18 * S)}px "JetBrains Mono", monospace`;
  ctx.fillText('FRIENDSHIP GALAXY  ·  COSMIC ARCHIVE', pad + 32 * S, pad + 46 * S);

  if (showNames && groups.length) {
    let lx = pad + 32 * S;
    let ly = pad + 88 * S;
    ctx.font = `500 ${Math.round(20 * S)}px "Plus Jakarta Sans", sans-serif`;
    for (const g of groups.slice(0, 8)) {
      const label = `${g.name} (${g.stars})`;
      const tw = ctx.measureText(label).width + 44 * S;
      if (lx + tw > W - pad - 32 * S) {
        lx = pad + 32 * S;
        ly += 44 * S;
      }
      ctx.fillStyle = 'rgba(8, 14, 34, 0.72)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.beginPath();
      ctx.roundRect(lx, ly - 22 * S, tw, 34 * S, 17 * S);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = g.color || '#6ea8ff';
      ctx.beginPath();
      ctx.arc(lx + 18 * S, ly - 5 * S, 5.5 * S, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#edf2ff';
      ctx.fillText(label, lx + 32 * S, ly + 2 * S);
      lx += tw + 10 * S;
    }
  }

  // Dedication Title & Stats Footer
  const textX = pad + 34 * S;
  const baseY = H - pad - 42 * S;
  const bridgesCount = people.filter(p => p.bridge).length;
  const brightCount = people.filter(p => p.health === 'Bright').length;

  ctx.fillStyle = '#ffffff';
  ctx.font = `italic ${Math.round(64 * S)}px "Instrument Serif", Georgia, serif`;
  ctx.fillText(`✦  ${title || 'My Friendship Galaxy'}`, textX, baseY - (subtitle ? 74 * S : 42 * S));

  if (subtitle) {
    ctx.fillStyle = '#c9d7f8';
    ctx.font = `400 ${Math.round(24 * S)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(subtitle, textX, baseY - 38 * S);
  }

  if (showLegend) {
    ctx.fillStyle = '#9eb1db';
    ctx.font = `500 ${Math.round(21 * S)}px "JetBrains Mono", monospace`;
    const meta = `${people.length} stars  ·  ${groups.length} constellations  ·  ${bridgesCount} bridges  ·  ${brightCount} bright  •  ${new Date().toLocaleDateString()}`;
    ctx.fillText(meta, textX, baseY);
  }

  return cv;
}
