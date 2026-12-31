import sharp from 'sharp';
import { movement, type Guide } from './motion';
import { originalHead, portrait, backHair } from './portrait';
import { defs } from './paint';
import { leg, arm } from './limbs';
import { originalOutfitImage, originalShoeImage, originalBodice, originalSkirt, outfitDefs } from './source';

export async function illustrator(guide: Guide) {
  const head = await originalHead();
  const outfit = await originalOutfitImage();
  const shoeImage = await originalShoeImage();
  return (frame: number) => {
    const m = movement(guide,frame);
    const drawing = backHair(m) + leg(m,false,shoeImage) + leg(m,true,shoeImage) + arm(m,false) +
      originalSkirt(m,outfit) + originalBodice(m,outfit) + arm(m,true) + portrait(m,head);
    return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"
      viewBox="0 0 256 256" stroke-linejoin="round" stroke-linecap="round">${defs}${outfitDefs}${drawing}</svg>`));
  };
}
