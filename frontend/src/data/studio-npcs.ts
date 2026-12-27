const BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/'

export type StudioNpc = {
  id: string
  name: string
  role: string
  styleTag: string
  accentColor: string
  avatarEmoji: string
  avatarSrc: string
  tagline: string
  greeting: string
}

export type NpcCritiqueContext = {
  objectCount: number
  imageCount: number
  textCount: number
  hasGradientBg: boolean
  width: number
  height: number
  targetObjectName?: string
}

export const STUDIO_NPCS: StudioNpc[] = [
  {
    id: 'aria-director',
    name: 'Aria',
    role: 'Creative Director — Frutiger & Glass',
    styleTag: 'Frutiger Aero',
    accentColor: '#06b6d4',
    avatarEmoji: '🫧',
    avatarSrc: `${BASE_URL}npcs/npc-aria.jpg`,
    tagline: 'Luminous glass, airy spacing, and effortless visual hierarchy.',
    greeting: "Hey! I'm Aria. Let's give your layout some breathing room and crystal-clear focus.",
  },
  {
    id: 'kaito-noir',
    name: 'Kaito',
    role: 'Neon-Noir Typographer',
    styleTag: 'Neon-Noir',
    accentColor: '#ff3366',
    avatarEmoji: '⚡',
    avatarSrc: `${BASE_URL}npcs/npc-kaito.jpg`,
    tagline: 'Razor-sharp contrast, kinetic headlines, and moody atmosphere.',
    greeting: 'Yo, Kaito here. Ready to crank up the contrast and make that type hit harder?',
  },
  {
    id: 'mika-craft',
    name: 'Mika',
    role: 'Tactile Craft Illustrator',
    styleTag: 'Tactile Craft',
    accentColor: '#c85a32',
    avatarEmoji: '🧶',
    avatarSrc: `${BASE_URL}npcs/npc-mika.jpg`,
    tagline: 'Warm paper textures, organic balance, and human-centered storytelling.',
    greeting: "Hi friend! I'm Mika—let's make sure your piece feels warm, grounded, and inviting.",
  },
  {
    id: 'yuna-y2k',
    name: 'Yuna',
    role: 'Digi-Cute Y2K Stylist',
    styleTag: 'Digi-Cute Y2K',
    accentColor: '#a3e635',
    avatarEmoji: '✨',
    avatarSrc: `${BASE_URL}npcs/npc-yuna.jpg`,
    tagline: 'Playful stickers, chrome pops, and nostalgic 2000s energy.',
    greeting: "Hii~ Yuna in the studio! Let's sprinkle some Y2K sparkle and playful charm on this!",
  },
]

function describeFormat(width: number, height: number): string {
  if (width === height) return 'square'
  return width > height ? 'landscape' : 'portrait'
}

export function generateNpcCritique(npc: StudioNpc, context: NpcCritiqueContext): string {
  const { objectCount, imageCount, textCount, hasGradientBg, width, height, targetObjectName } =
    context

  const format = describeFormat(width, height)
  const target = targetObjectName?.trim()

  if (target) {
    switch (npc.id) {
      case 'aria-director':
        return hasGradientBg
          ? `Looking at "${target}"—it sits nicely over that gradient backdrop. Try giving it generous outer margins so the glass-like flow of your ${format} canvas stays airy and unobstructed.`
          : `Looking at "${target}"—it anchors the ${format} frame well. Adding a subtle translucent card or soft gradient behind it could elevate the depth without cluttering.`
      case 'kaito-noir':
        return `Zeroing in on "${target}": make sure its edges pop cleanly against the ${hasGradientBg ? 'gradient' : 'solid'} background. If you pair it with a bold, high-contrast headline, the eye will lock right onto it.`
      case 'mika-craft':
        return `"${target}" brings great character to this ${format} layout! Double-check that it has comfortable breathing room around nearby elements so the composition feels intentional and handmade.`
      default:
        return `Ooh, "${target}" is super cute! Try tilting a tiny sticker or accent badge near its corner—on this ${format} canvas, a little layered playfulness will make it shine.`
    }
  }

  if (objectCount === 0) {
    switch (npc.id) {
      case 'aria-director':
        return `Your ${width}×${height} ${format} canvas is a fresh, open slate. Start with one hero visual or a clean headline near the upper-third, and let generous whitespace do the heavy lifting.`
      case 'kaito-noir':
        return `Clean ${width}×${height} slate—love the potential. Drop in a punchy display headline first to set the rhythm, then build your contrast around it.`
      case 'mika-craft':
        return `A blank ${width}×${height} ${format} page is always exciting! Try placing a warm focal shape or centerpiece image first so everything else has something cozy to orbit.`
      default:
        return `Fresh ${width}×${height} canvas ready for magic! Drop in a centerpiece sticker, photo, or bubbly title first so we can style the whole vibe around it.`
    }
  }

  if (imageCount > 0 && textCount === 0) {
    switch (npc.id) {
      case 'aria-director':
        return `You have ${imageCount} visual${imageCount > 1 ? 's' : ''} on the ${format} canvas with no text yet. Adding a crisp, minimal title will give viewers an immediate anchor.`
      case 'kaito-noir':
        return `Strong visual start (${imageCount} image${imageCount > 1 ? 's' : ''}), but the frame is quiet without type. Drop in a tight headline to create tension and hierarchy.`
      case 'mika-craft':
        return `Lovely imagery! Even a short, handwritten-style caption or subtitle will help tell the story behind ${imageCount > 1 ? 'these visuals' : 'this piece'}.`
      default:
        return `Love the visuals so far! Add a playful title or micro-label so your ${format} post reads like a complete Y2K magazine spread.`
    }
  }

  if (textCount > 0 && imageCount === 0) {
    switch (npc.id) {
      case 'aria-director':
        return `Your typography (${textCount} text layer${textCount > 1 ? 's' : ''}) sets a clear tone. Consider adding a soft focal image or glass-inspired shape to balance the ${format} layout.`
      case 'kaito-noir':
        return `Type-driven layouts are bold—${textCount} text layer${textCount > 1 ? 's' : ''} gives you real editorial punch. Just make sure scale contrast between heading and body is unmistakable.`
      case 'mika-craft':
        return `Great start with the copy! Pairing your ${textCount} text block${textCount > 1 ? 's' : ''} with an organic illustration or photo cutout will add tactile warmth.`
      default:
        return `Cute type setup! Toss in a sparkly sticker, frame, or hero pic to break up the ${textCount} text layer${textCount > 1 ? 's' : ''} and boost the charm.`
    }
  }

  if (objectCount >= 6) {
    switch (npc.id) {
      case 'aria-director':
        return `Rich composition with ${objectCount} layers (${imageCount} image${imageCount > 1 ? 's' : ''}, ${textCount} text)! Check that your primary focal point still stands out clearly against the ${hasGradientBg ? 'gradient' : 'background'} and trim any redundant accents.`
      case 'kaito-noir':
        return `Lots of energy here—${objectCount} objects in the ${format} frame. Tighten alignment on your ${textCount} text layer${textCount > 1 ? 's' : ''} and let one hero element dominate so nothing fights for attention.`
      case 'mika-craft':
        return `What a lively ${objectCount}-layer collage! Make sure each of your ${imageCount} visual${imageCount > 1 ? 's' : ''} and ${textCount} text piece${textCount > 1 ? 's' : ''} has a little breathing room around the edges.`
      default:
        return `Maximalist perfection—${objectCount} layers is super fun! Just check that your main text stays super readable over the ${hasGradientBg ? 'gradient' : 'backdrop'} before you export.`
    }
  }

  switch (npc.id) {
    case 'aria-director':
      return `Balanced ${format} layout with ${objectCount} elements (${imageCount} image${imageCount > 1 ? 's' : ''}, ${textCount} text). ${hasGradientBg ? 'The gradient backdrop adds nice atmosphere—just keep text contrast crisp.' : 'A subtle gradient or soft shadow could add extra depth.'}`
    case 'kaito-noir':
      return `Clean ${objectCount}-element setup on a ${width}×${height} canvas. Push the size difference between your headline and supporting details, and ${hasGradientBg ? 'ensure text stays razor-sharp over the gradient.' : 'lean into bold contrast against the solid backdrop.'}`
    case 'mika-craft':
      return `This ${format} piece feels really cohesive with ${imageCount} visual${imageCount > 1 ? 's' : ''} and ${textCount} text layer${textCount > 1 ? 's' : ''}. ${hasGradientBg ? 'The warm gradient ties the layers together nicely.' : 'Try nudging margins to feel even across all four sides.'}`
    default:
      return `Super clean ${objectCount}-layer vibe! ${hasGradientBg ? 'That gradient background is already serving Y2K realness.' : 'You could totally try a pastel gradient or a tiny accent sticker to level up the fun!'}`
  }
}
