export type FontPairingItem = {
  id: string
  title: string
  headingFont: string
  bodyFont: string
  vibe: string
  sampleHeading: string
  sampleBody: string
}

export type DesignChecklistItem = {
  id: string
  label: string
  hint: string
}

export type TrendIdeaItem = {
  id: string
  title: string
  trend: string
  tip: string
}

export const FONT_PAIRINGS_LIST: FontPairingItem[] = [
  {
    id: 'frutiger-glass',
    title: 'Luminous Glass',
    headingFont: 'Outfit',
    bodyFont: 'Plus Jakarta Sans',
    vibe: 'Frutiger Aero · Clean & Airy',
    sampleHeading: 'Crystal Horizon',
    sampleBody: 'Soft translucency paired with friendly geometric clarity.',
  },
  {
    id: 'editorial-contrast',
    title: 'Modern Editorial',
    headingFont: 'Instrument Serif',
    bodyFont: 'Inter',
    vibe: 'Minimaximalism · Sharp & Refined',
    sampleHeading: 'Quiet Luxury',
    sampleBody: 'High-contrast serif headlines anchored by crisp UI sans.',
  },
  {
    id: 'neon-cyber',
    title: 'Kinetic Noir',
    headingFont: 'Syne',
    bodyFont: 'JetBrains Mono',
    vibe: 'Neon-Noir · Bold & Technical',
    sampleHeading: 'NIGHT SHIFT',
    sampleBody: 'Wide display energy balanced with monospaced precision.',
  },
  {
    id: 'tactile-zine',
    title: 'Warm Zine',
    headingFont: 'Fraunces',
    bodyFont: 'DM Sans',
    vibe: 'Tactile Craft · Organic & Inviting',
    sampleHeading: 'Sunday Press',
    sampleBody: 'Soft curves and expressive ink traps for human stories.',
  },
  {
    id: 'digi-y2k',
    title: 'Hyper Pop 2000',
    headingFont: 'Unbounded',
    bodyFont: 'Manrope',
    vibe: 'Digi-Cute Y2K · Playful & Punchy',
    sampleHeading: 'PIXEL BLOOM',
    sampleBody: 'Futuristic wide titles grounded by effortless legibility.',
  },
]

export const DESIGN_CHECKLIST_ITEMS: DesignChecklistItem[] = [
  {
    id: 'contrast-check',
    label: 'Verify text contrast',
    hint: 'Ensure headlines and captions remain legible against gradients or busy photos.',
  },
  {
    id: 'safe-margins',
    label: 'Check outer margins',
    hint: 'Keep key logos, text, and faces away from canvas edges so nothing feels cramped.',
  },
  {
    id: 'visual-hierarchy',
    label: 'Confirm clear focal point',
    hint: 'One hero element or headline should immediately draw the eye first.',
  },
  {
    id: 'alignment-balance',
    label: 'Review layer alignment',
    hint: 'Line up cards, badges, and text blocks along consistent grid edges.',
  },
  {
    id: 'typo-consistency',
    label: 'Limit font variety',
    hint: 'Stick to 1–2 complementary font families and consistent weight steps.',
  },
  {
    id: 'export-resolution',
    label: 'Inspect artboard dimensions',
    hint: 'Double-check width, height, and aspect ratio for your target platform before exporting.',
  },
]

export const TREND_IDEAS_LIST: TrendIdeaItem[] = [
  {
    id: 'aero-frosted-card',
    title: 'Frosted Glass Hero Card',
    trend: 'Frutiger Aero',
    tip: 'Layer a soft translucent card over a sky-to-mint gradient with generous whitespace.',
  },
  {
    id: 'noir-split-headline',
    title: 'High-Contrast Split Type',
    trend: 'Neon-Noir',
    tip: 'Anchor a dark canvas with oversized uppercase type and a single electric accent badge.',
  },
  {
    id: 'y2k-sticker-cluster',
    title: 'Playful Sticker Cluster',
    trend: 'Digi-Cute Y2K',
    tip: 'Tilt 2–3 mini stickers around a centered portrait or product shot for instant energy.',
  },
  {
    id: 'minimax-asymmetric',
    title: 'Asymmetric Editorial Grid',
    trend: 'Minimaximalism',
    tip: 'Pair one massive display word on the left with a compact caption column on the right.',
  },
  {
    id: 'craft-paper-collage',
    title: 'Tactile Cutout Collage',
    trend: 'Tactile Craft',
    tip: 'Combine warm earth tones with overlapping frames and subtle organic rotation.',
  },
  {
    id: 'bloom-chromatic-glow',
    title: 'Chromatic Sunset Wash',
    trend: 'Hyper-Bloom',
    tip: 'Use a warm coral-to-gold gradient backdrop and keep foreground typography dark and crisp.',
  },
]
