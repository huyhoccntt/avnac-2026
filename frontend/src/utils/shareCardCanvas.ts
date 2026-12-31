/**
 * High-resolution HTML5 Canvas generators for viral social sharing:
 * 1. Chibi ID Card (1080x1920 — 9:16 for Threads, Instagram/FB Story, TikTok)
 * 2. Polaroid Coordinate Memory (1080x1280 — for 2027 Signature Wall & Room check-ins)
 */

export interface ChibiIdCardOptions {
  displayName: string;
  characterName: string;
  characterTitle: string;
  slogan: string;
  roomId: string;
  x: number;
  y: number;
  accentColor: string;
  secondaryColor: string;
  avatarUrl: string;
  inviteUrl: string;
}

export interface PolaroidMemoryOptions {
  displayName: string;
  characterName: string;
  caption: string;
  roomId: string;
  x: number;
  y: number;
  accentColor: string;
  avatarUrl: string;
  dateLabel?: string;
}

export function formatCoordinateTag(x: number, y: number): string {
  return `(${Math.round(x)}, ${Math.round(y)})`;
}

export function buildRoomInviteUrl(roomId: string): string {
  if (typeof window === 'undefined') {
    return `https://huyhoccntt.github.io/avnac-2026/?room=${encodeURIComponent(roomId)}`;
  }
  const url = new URL(window.location.href);
  url.searchParams.set('room', roomId);
  return url.toString();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

export async function renderChibiIdCardPng(opts: ChibiIdCardOptions): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d')!;

  // Rich pastel-to-deep gradient background
  const bg = ctx.createLinearGradient(0, 0, 1080, 1920);
  bg.addColorStop(0, '#0F172A');
  bg.addColorStop(0.55, '#1E293B');
  bg.addColorStop(1, opts.accentColor || '#2563EB');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1920);

  // Decorative dot grid
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let gx = 48; gx < 1080; gx += 54) {
    for (let gy = 48; gy < 1920; gy += 54) {
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Main ID Card body
  drawRoundedRect(ctx, 76, 120, 928, 1680, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Top accent ribbon
  ctx.save();
  drawRoundedRect(ctx, 76, 120, 928, 220, 48);
  ctx.clip();
  const ribbon = ctx.createLinearGradient(76, 120, 1004, 340);
  ribbon.addColorStop(0, opts.accentColor || '#2563EB');
  ribbon.addColorStop(1, opts.secondaryColor || '#EC4899');
  ctx.fillStyle = ribbon;
  ctx.fillRect(76, 120, 928, 240);
  ctx.restore();

  // Header text
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '700 28px monospace';
  ctx.fillText('ANCAV WORLD // CITIZEN PASS', 136, 198);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 54px sans-serif';
  ctx.fillText('THẺ CƯ DÂN CHIBI', 136, 272);

  // Chibi portrait frame
  drawRoundedRect(ctx, 170, 390, 740, 740, 42);
  ctx.fillStyle = '#F8FAFC';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = opts.accentColor || '#2563EB';
  ctx.stroke();

  const img = await loadImage(opts.avatarUrl);
  if (img) {
    const scale = Math.min(640 / img.width, 640 / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, 170 + (740 - dw) / 2, 390 + (740 - dh) / 2, dw, dh);
  }

  // Name & Character tag
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F172A';
  ctx.font = '800 68px sans-serif';
  ctx.fillText(opts.displayName.slice(0, 20), 540, 1228);

  ctx.fillStyle = opts.accentColor || '#2563EB';
  ctx.font = '700 34px sans-serif';
  ctx.fillText(`${opts.characterName} · ${opts.characterTitle}`, 540, 1288);

  // Slogan box
  drawRoundedRect(ctx, 136, 1335, 808, 150, 24);
  ctx.fillStyle = '#F1F5F9';
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.font = '600 32px sans-serif';
  const sloganLines = wrapLines(ctx, `"${opts.slogan || 'Vào phòng vẽ chung với mình nhé!'}"`, 730, 2);
  sloganLines.forEach((line, idx) => {
    ctx.fillText(line, 540, 1400 + idx * 44);
  });

  // Room & Coordinates pill
  drawRoundedRect(ctx, 136, 1520, 808, 120, 24);
  ctx.fillStyle = '#0F172A';
  ctx.fill();
  ctx.fillStyle = '#FACC15';
  ctx.font = '700 28px monospace';
  ctx.fillText(`PHÒNG: ${opts.roomId}   ·   TỌA ĐỘ: ${formatCoordinateTag(opts.x, opts.y)}`, 540, 1592);

  // Footer link
  ctx.fillStyle = '#64748B';
  ctx.font = '600 24px monospace';
  ctx.fillText(opts.inviteUrl.replace(/^https?:\/\//, '').slice(0, 52), 540, 1720);

  ctx.textAlign = 'left';
  return canvas.toDataURL('image/png');
}

export async function renderPolaroidMemoryPng(opts: PolaroidMemoryOptions): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1280;
  const ctx = canvas.getContext('2d')!;

  // Soft studio backdrop
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, 0, 1080, 1280);

  // Polaroid white paper
  drawRoundedRect(ctx, 64, 64, 952, 1152, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Inner photo frame
  const photoGrad = ctx.createLinearGradient(112, 112, 968, 920);
  photoGrad.addColorStop(0, '#EFF6FF');
  photoGrad.addColorStop(1, '#FDF2F8');
  ctx.fillStyle = photoGrad;
  ctx.fillRect(112, 112, 856, 808);

  // Subtle whiteboard grid inside photo
  ctx.strokeStyle = 'rgba(148,163,184,0.22)';
  ctx.lineWidth = 2;
  for (let gx = 112; gx <= 968; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 112);
    ctx.lineTo(gx, 920);
    ctx.stroke();
  }
  for (let gy = 112; gy <= 920; gy += 48) {
    ctx.beginPath();
    ctx.moveTo(112, gy);
    ctx.lineTo(968, gy);
    ctx.stroke();
  }

  // Coordinate stamp top-left of photo
  drawRoundedRect(ctx, 140, 140, 390, 58, 14);
  ctx.fillStyle = 'rgba(15,23,42,0.88)';
  ctx.fill();
  ctx.fillStyle = '#FACC15';
  ctx.font = '700 24px monospace';
  ctx.fillText(`ANCAV ${formatCoordinateTag(opts.x, opts.y)}`, 164, 178);

  // Chibi artwork centered in Polaroid
  const img = await loadImage(opts.avatarUrl);
  if (img) {
    const scale = Math.min(560 / img.width, 560 / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, 112 + (856 - dw) / 2, 210 + (620 - dh) / 2, dw, dh);
  }

  // Signature caption on Polaroid bottom margin
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 40px sans-serif';
  const captionLines = wrapLines(
    ctx,
    opts.caption || `Lưu bút 2027 · ${opts.displayName} đã ghé qua đây!`,
    840,
    2
  );
  captionLines.forEach((line, idx) => {
    ctx.fillText(line, 116, 1004 + idx * 52);
  });

  ctx.fillStyle = '#64748B';
  ctx.font = '600 26px monospace';
  const dateText = opts.dateLabel || new Date().toLocaleDateString('vi-VN');
  ctx.fillText(
    `${opts.displayName} (${opts.characterName}) · Phòng ${opts.roomId} · ${dateText}`,
    116,
    1148
  );

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
