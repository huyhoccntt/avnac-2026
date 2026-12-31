import sharp from 'sharp';
import { removeSolidBackgroundFromImageData } from '../../src/utils/spriteCutout';
import type { Motion } from './motion';
import { at, group } from './paint';

export const mainNuSource = 'src/assets/images/main_nu_glam_chibi_1798401403226.jpg';

let sourcePromise: Promise<Buffer> | undefined;

function cleanJpegEdge(pixels: Uint8ClampedArray, width: number, height: number) {
  // White pockets enclosed by the outer hair silhouette cannot be reached by
  // an edge flood fill. The pale costume stays inside the central band.
  for (let y = 0; y < 630; y++) for (let x = 0; x < width; x++) {
    if (y >= 220 && x >= 380 && x <= 640) continue;
    const k = (y * width + x) * 4;
    const r = pixels[k], g = pixels[k + 1], b = pixels[k + 2];
    if (Math.min(r, g, b) > 230 && Math.max(r, g, b) - Math.min(r, g, b) < 15) pixels[k + 3] = 0;
  }
  const alpha = new Uint8Array(width * height);
  for (let p = 0; p < alpha.length; p++) alpha[p] = pixels[p * 4 + 3];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const p = y * width + x, k = p * 4;
    if (!alpha[p]) continue;
    const edge = [p - 1, p + 1, p - width, p + width,
      p - width - 1, p - width + 1, p + width - 1, p + width + 1]
      .some(q => alpha[q] === 0);
    if (!edge) continue;
    const lightest = Math.min(pixels[k], pixels[k + 1], pixels[k + 2]);
    if (lightest > 185) pixels[k + 3] = Math.round(alpha[p] * Math.max(0, (245 - lightest) / 60));
  }
  // JPEG compression can leave tiny pale islands detached from the figure.
  const seen = new Uint8Array(alpha.length), queue = new Int32Array(alpha.length);
  for (let start = 0; start < alpha.length; start++) {
    if (seen[start] || pixels[start * 4 + 3] < 32) continue;
    let first = 0, last = 1;
    seen[start] = 1; queue[0] = start;
    while (first < last) {
      const p = queue[first++], x = p % width;
      for (const q of [x ? p - 1 : p, x < width - 1 ? p + 1 : p,
        p >= width ? p - width : p, p + width < alpha.length ? p + width : p]) {
        if (seen[q] || pixels[q * 4 + 3] < 32) continue;
        seen[q] = 1; queue[last++] = q;
      }
    }
    if (last < 64) for (let i = 0; i < last; i++) pixels[queue[i] * 4 + 3] = 0;
  }
}

/** Original approved artwork with only its edge-connected white backdrop removed. */
export function originalCutout(): Promise<Buffer> {
  sourcePromise ??= (async () => {
    const { data, info } = await sharp(mainNuSource).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== 1024 || info.height !== 1024 || info.channels !== 4) {
      throw new Error('The approved Main Nữ source must be 1024×1024 RGBA after decoding');
    }
    const pixels = new Uint8ClampedArray(data);
    if (!removeSolidBackgroundFromImageData(pixels, info.width, info.height)) {
      throw new Error('Main Nữ source backdrop could not be removed');
    }
    cleanJpegEdge(pixels, info.width, info.height);
    return Buffer.from(pixels);
  })();
  return sourcePromise;
}

/** Preserve the actual portrait, outfit, pearl chains and Mary Jane shoes for idle. */
export async function originalIdleWebp(): Promise<Buffer> {
  const raw = await originalCutout();
  return sharp(raw, { raw: { width: 1024, height: 1024, channels: 4 } })
    .resize(460, 460, { kernel: 'lanczos3' })
    .extend({ left: 26, right: 26, top: 26, bottom: 26,
      background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 96, alphaQuality: 100, effort: 6 })
    .toBuffer();
}

/** Alternate angry idle rebuilt from the same approved clothes and face. */
export async function originalAngryWebp(): Promise<Buffer> {
  const idle = await originalIdleWebp();
  const mark = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">
    <g fill="none" stroke="#8e3a37" stroke-width="3.3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M319 113 l8 -8 6 7 7 -7 M321 113 l8 8 5 -7 8 7"/>
    </g>
    <path d="M320 113 l8 -8 5 7 7 -7" fill="none" stroke="#e68a7a" stroke-width="1.2" stroke-linecap="round"/>
  </svg>`);
  return sharp(idle).composite([{ input: mark, left: 0, top: 0 }])
    .webp({ quality: 96, alphaQuality: 100, effort: 6 }).toBuffer();
}

let outfitPromise: Promise<string> | undefined;

export type ShoeArtwork = { data: string; pixels: [number, number][] };
let shoePromise: Promise<ShoeArtwork> | undefined;

/** Side view of the ivory pump, including its actual heel and ankle strap. */
export function originalShoeImage(): Promise<ShoeArtwork> {
  shoePromise ??= (async () => {
    const raw = await originalCutout();
    const crop = sharp(raw, { raw: { width: 1024, height: 1024, channels: 4 } })
      .extract({ left: 524, top: 880, width: 112, height: 108 });
    const image = await crop.clone().png().toBuffer();
    const rgba = await crop.clone().raw().toBuffer();
    const pixels: [number, number][] = [];
    for (let y = 0; y < 108; y++) for (let x = 0; x < 112; x++) {
      if (rgba[(y * 112 + x) * 4 + 3] > 64) pixels.push([(x + 524 - 535) * .195, (y + 880 - 984) * .195]);
    }
    return { data: image.toString('base64'), pixels };
  })();
  return shoePromise;
}

export function originalOutfitImage(): Promise<string> {
  outfitPromise ??= (async () => {
    const raw = await originalCutout();
    const image = await sharp(raw, { raw: { width: 1024, height: 1024, channels: 4 } })
      .png().toBuffer();
    return `<image x="0" y="0" width="1024" height="1024" href="data:image/png;base64,${image.toString('base64')}"/>`;
  })();
  return outfitPromise;
}

// Trace clothing boundaries in the approved still. Arms and legs remain
// separately articulated; this keeps fabric colors, pearls and belt exact.
export const outfitDefs = `<defs>
  <clipPath id="originalBodice" clipPathUnits="userSpaceOnUse"><path d="
    M461 375 Q512 382 556 375 L589 405 Q617 426 626 454
    Q644 461 647 485 Q638 506 618 519 L607 558
    Q602 579 581 581 L440 581 Q420 566 419 543
    L401 516 Q379 507 375 482 Q379 459 402 454
    Q410 417 461 375Z"/></clipPath>
  <clipPath id="originalSkirt" clipPathUnits="userSpaceOnUse"><path d="
    M427 565 Q515 560 607 565 Q638 591 652 625
    Q667 659 677 688 Q665 706 627 713
    L622 702 Q610 707 601 715 Q582 721 566 716
    L565 712 Q551 708 537 711 Q528 712 529 717
    L529 723 Q522 726 514 725 Q482 725 458 709
    Q452 705 450 707 L443 719 Q416 716 383 691
    Q381 689 383 685 Q392 653 405 617Z"/></clipPath>
</defs>`;

function outfitSpace(m: Motion, image: string, clip: string, fabricMotion?: string) {
  const fabric = `<g clip-path="url(#${clip})">${image}</g>`;
  return at(m.nx, m.ny,
    group('scale(.23) translate(-502 -415)', fabricMotion ? group(fabricMotion, fabric) : fabric),
    -1.4 * m.turn);
}

export function originalBodice(m: Motion, image: string) {
  return outfitSpace(m, image, 'originalBodice');
}

export function originalSkirt(m: Motion, image: string) {
  // The waist stays attached to the bodice. Lift the hem at the widest
  // contact poses and let it settle as the legs pass each other.
  const sway = 5.5 * m.lag;
  const shear = -2.5 * m.lag;
  const lift = 1 - .075 * m.strideLift;
  const fabricMotion = `translate(520 565) rotate(${sway}) skewX(${shear}) scale(1 ${lift}) translate(-520 -565)`;
  return outfitSpace(m, image, 'originalSkirt', fabricMotion);
}
