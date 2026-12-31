/** Registered, transparent frames prepared with Agent Sprite Forge. */
export const OWL_BLACK_CAT_WALK_FRAMES = [
  new URL('../assets/animations/owl-black-cat/walk-0.webp', import.meta.url).href,
  new URL('../assets/animations/owl-black-cat/walk-1.webp', import.meta.url).href,
  new URL('../assets/animations/owl-black-cat/walk-2.webp', import.meta.url).href,
  new URL('../assets/animations/owl-black-cat/walk-3.webp', import.meta.url).href,
  new URL('../assets/animations/owl-black-cat/walk-4.webp', import.meta.url).href,
  new URL('../assets/animations/owl-black-cat/walk-5.webp', import.meta.url).href,
] as const;

export const OWL_BLACK_CAT_WALK_FRAME_MS = 100;

let preloaded = false;

export function preloadOwlBlackCatWalk(): void {
  if (preloaded || typeof Image === 'undefined') return;
  preloaded = true;
  for (const url of OWL_BLACK_CAT_WALK_FRAMES) {
    const image = new Image();
    image.src = url;
  }
}
