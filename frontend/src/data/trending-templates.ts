import type { BgValue, GradientStop } from '../components/background-popover'
import {
  type AvnacDocument,
  createEmptyAvnacDocument,
  type SceneEllipse,
  type SceneLine,
  type SceneObject,
  type ScenePolygon,
  type SceneRect,
  type SceneShadow,
  type SceneStar,
  type SceneText,
  syncActivePage,
} from '../lib/avnac-scene'

export type TrendingTemplate = {
  id: string
  name: string
  trendTag: string
  description: string
  width: number
  height: number
  previewColors: [string, string, string]
  buildDocument: () => AvnacDocument
}

const TRANSPARENT: BgValue = { type: 'solid', color: 'transparent' }

function solid(color: string): BgValue {
  return { type: 'solid', color }
}

function gradient(angle: number, stops: GradientStop[]): BgValue {
  const stopCss = stops
    .map(stop => `${stop.color} ${Math.round(stop.offset * 100)}%`)
    .join(', ')
  return {
    type: 'gradient',
    angle,
    stops,
    css: `linear-gradient(${angle}deg, ${stopCss})`,
  }
}

function baseProps(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts?: {
    rotation?: number
    opacity?: number
    name?: string
    blurPct?: number
    shadow?: SceneShadow | null
  },
) {
  return {
    id,
    x,
    y,
    width,
    height,
    rotation: opts?.rotation ?? 0,
    opacity: opts?.opacity ?? 1,
    visible: true,
    locked: false,
    name: opts?.name,
    blurPct: opts?.blurPct ?? 0,
    shadow: opts?.shadow ?? null,
  }
}

function makeRect(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts: {
    fill: BgValue
    stroke?: BgValue
    strokeWidth?: number
    cornerRadius?: number
    rotation?: number
    opacity?: number
    name?: string
    shadow?: SceneShadow | null
  },
): SceneRect {
  return {
    ...baseProps(id, x, y, width, height, opts),
    type: 'rect',
    fill: opts.fill,
    stroke: opts.stroke ?? TRANSPARENT,
    strokeWidth: opts.strokeWidth ?? 0,
    cornerRadius: opts.cornerRadius ?? 0,
  }
}

function makeEllipse(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts: {
    fill: BgValue
    stroke?: BgValue
    strokeWidth?: number
    rotation?: number
    opacity?: number
    name?: string
    blurPct?: number
    shadow?: SceneShadow | null
  },
): SceneEllipse {
  return {
    ...baseProps(id, x, y, width, height, opts),
    type: 'ellipse',
    fill: opts.fill,
    stroke: opts.stroke ?? TRANSPARENT,
    strokeWidth: opts.strokeWidth ?? 0,
  }
}

function makePolygon(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  sides: number,
  opts: {
    fill: BgValue
    stroke?: BgValue
    strokeWidth?: number
    rotation?: number
    opacity?: number
    name?: string
  },
): ScenePolygon {
  return {
    ...baseProps(id, x, y, width, height, opts),
    type: 'polygon',
    sides,
    fill: opts.fill,
    stroke: opts.stroke ?? TRANSPARENT,
    strokeWidth: opts.strokeWidth ?? 0,
  }
}

function makeStar(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  points: number,
  opts: {
    fill: BgValue
    stroke?: BgValue
    strokeWidth?: number
    rotation?: number
    opacity?: number
    name?: string
  },
): SceneStar {
  return {
    ...baseProps(id, x, y, width, height, opts),
    type: 'star',
    points,
    fill: opts.fill,
    stroke: opts.stroke ?? TRANSPARENT,
    strokeWidth: opts.strokeWidth ?? 0,
  }
}

function makeLine(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  opts: {
    stroke: BgValue
    strokeWidth: number
    lineStyle?: 'solid' | 'dashed' | 'dotted'
    roundedEnds?: boolean
    rotation?: number
    opacity?: number
    name?: string
  },
): SceneLine {
  return {
    ...baseProps(id, x, y, width, height, opts),
    type: 'line',
    stroke: opts.stroke,
    strokeWidth: opts.strokeWidth,
    lineStyle: opts.lineStyle ?? 'solid',
    roundedEnds: opts.roundedEnds ?? true,
  }
}

function makeText(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  text: string,
  opts: {
    fill: BgValue
    fontFamily: string
    fontSize: number
    fontWeight?: number | 'normal' | 'bold'
    fontStyle?: 'normal' | 'italic'
    letterSpacing?: number
    lineHeight?: number
    textAlign?: 'left' | 'center' | 'right' | 'justify'
    rotation?: number
    opacity?: number
    name?: string
    shadow?: SceneShadow | null
  },
): SceneText {
  return {
    ...baseProps(id, x, y, width, height, opts),
    type: 'text',
    text,
    fill: opts.fill,
    stroke: TRANSPARENT,
    strokeWidth: 0,
    fontFamily: opts.fontFamily,
    fontSize: opts.fontSize,
    letterSpacing: opts.letterSpacing ?? 0,
    lineHeight: opts.lineHeight ?? 1.15,
    fontWeight: opts.fontWeight ?? 700,
    fontStyle: opts.fontStyle ?? 'normal',
    underline: false,
    textAlign: opts.textAlign ?? 'left',
  }
}

function buildFromSpec(
  width: number,
  height: number,
  bg: BgValue,
  objects: SceneObject[],
): AvnacDocument {
  const base = createEmptyAvnacDocument(width, height)
  return syncActivePage({
    ...base,
    bg,
    objects,
  })
}

export const TRENDING_TEMPLATES: readonly TrendingTemplate[] = [
  {
    id: 'frutiger-aero-revival',
    name: 'Frutiger Aero Revival',
    trendTag: '2026 Revival',
    description:
      'Utopian sky-blue & mint gradient with glossy translucent spheres and bubbly rounded typography.',
    width: 1080,
    height: 1080,
    previewColors: ['#0EA5E9', '#34D399', '#E0F7FA'],
    buildDocument: () =>
      buildFromSpec(
        1080,
        1080,
        gradient(135, [
          { color: '#0284C7', offset: 0 },
          { color: '#38BDF8', offset: 0.42 },
          { color: '#34D399', offset: 0.82 },
          { color: '#A7F3D0', offset: 1 },
        ]),
        [
          makeEllipse('aero-orb-back', 580, -80, 580, 580, {
            name: 'Sky Orb Back',
            fill: gradient(180, [
              { color: '#FFFFFF', offset: 0 },
              { color: '#7DD3FC', offset: 1 },
            ]),
            stroke: solid('#FFFFFF'),
            strokeWidth: 3,
            opacity: 0.35,
          }),
          makeEllipse('aero-orb-mint', -110, 520, 540, 540, {
            name: 'Mint Orb',
            fill: gradient(145, [
              { color: '#ECFDF5', offset: 0 },
              { color: '#6EE7B7', offset: 1 },
            ]),
            stroke: solid('#FFFFFF'),
            strokeWidth: 3,
            opacity: 0.4,
          }),
          makeEllipse('aero-orb-gloss', 660, 590, 340, 340, {
            name: 'Glossy Bubble',
            fill: gradient(160, [
              { color: '#FFFFFF', offset: 0 },
              { color: '#BAE6FD', offset: 1 },
            ]),
            stroke: solid('#FFFFFF'),
            strokeWidth: 4,
            opacity: 0.48,
          }),
          makeRect('aero-glass-card', 96, 220, 888, 640, {
            name: 'Translucent Glass Card',
            fill: gradient(160, [
              { color: '#FFFFFF', offset: 0 },
              { color: '#E0F2FE', offset: 1 },
            ]),
            stroke: solid('#FFFFFF'),
            strokeWidth: 4,
            cornerRadius: 64,
            opacity: 0.38,
          }),
          makeRect('aero-pill', 156, 286, 310, 62, {
            name: 'Glossy Pill Badge',
            fill: solid('#FFFFFF'),
            stroke: solid('#BAE6FD'),
            strokeWidth: 2,
            cornerRadius: 999,
            opacity: 0.9,
          }),
          makeText('aero-pill-text', 156, 298, 310, 40, 'ECO-FUTURE 2026', {
            name: 'Badge Label',
            fill: solid('#0369A1'),
            fontFamily: 'Fredoka',
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: 14,
            textAlign: 'center',
          }),
          makeText('aero-headline', 156, 390, 768, 250, 'Crystal\nHorizon', {
            name: 'Headline',
            fill: solid('#FFFFFF'),
            fontFamily: 'Fredoka',
            fontSize: 112,
            fontWeight: 700,
            lineHeight: 1.02,
            shadow: { blur: 20, offsetX: 0, offsetY: 8, colorHex: '#000000', opacityPct: 35 },
          }),
          makeText(
            'aero-sub',
            156,
            664,
            740,
            110,
            'Optimistic interfaces, luminous glass, and calm digital nature.',
            {
              name: 'Subtitle',
              fill: solid('#F0FDF4'),
              fontFamily: 'Nunito',
              fontSize: 30,
              fontWeight: 600,
              lineHeight: 1.35,
            },
          ),
        ],
      ),
  },
  {
    id: 'neon-noir-poster',
    name: 'Neon-Noir Poster',
    trendTag: 'Editorial Dark',
    description:
      'Deep obsidian & crimson noir palette with oversized high-contrast headline and sharp geometric bars.',
    width: 1080,
    height: 1350,
    previewColors: ['#09090B', '#E11D48', '#FAFAFA'],
    buildDocument: () =>
      buildFromSpec(
        1080,
        1350,
        gradient(160, [
          { color: '#070709', offset: 0 },
          { color: '#14060C', offset: 0.65 },
          { color: '#3B0718', offset: 1 },
        ]),
        [
          makeEllipse('noir-glow', 440, 260, 680, 680, {
            name: 'Crimson Ambient Glow',
            fill: solid('#E11D48'),
            opacity: 0.22,
            blurPct: 48,
          }),
          makeRect('noir-top-bar', 84, 92, 912, 14, {
            name: 'Top Accent Bar',
            fill: solid('#E11D48'),
          }),
          makeText('noir-kicker', 84, 132, 600, 44, 'MIDNIGHT PREMIERE // VOL. 04', {
            name: 'Kicker',
            fill: solid('#FB7185'),
            fontFamily: 'Space Grotesk',
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: 18,
          }),
          makeText('noir-title', 80, 260, 920, 420, 'AFTER\nDARK\nSIGNAL', {
            name: 'Oversized Headline',
            fill: solid('#FAFAFA'),
            fontFamily: 'Syne',
            fontSize: 138,
            fontWeight: 800,
            lineHeight: 0.94,
            letterSpacing: -20,
          }),
          makeRect('noir-mid-bar', 84, 720, 420, 22, {
            name: 'Mid Crimson Bar',
            fill: solid('#E11D48'),
          }),
          makeRect('noir-side-block', 880, 720, 116, 410, {
            name: 'Vertical Accent Block',
            fill: gradient(180, [
              { color: '#E11D48', offset: 0 },
              { color: '#881337', offset: 1 },
            ]),
          }),
          makeText(
            'noir-body',
            84,
            786,
            740,
            180,
            'High-contrast brutalist typography meets cinema-grade noir lighting.',
            {
              name: 'Editorial Copy',
              fill: solid('#D4D4D8'),
              fontFamily: 'Space Grotesk',
              fontSize: 34,
              fontWeight: 500,
              lineHeight: 1.35,
            },
          ),
          makeLine('noir-footer-rule', 84, 1190, 912, 4, {
            name: 'Footer Rule',
            stroke: solid('#3F3F46'),
            strokeWidth: 3,
          }),
          makeText('noir-footer', 84, 1222, 912, 44, 'TOKYO  •  BERLIN  •  NEW YORK  •  2026', {
            name: 'Footer Metadata',
            fill: solid('#A1A1AA'),
            fontFamily: 'Space Grotesk',
            fontSize: 22,
            fontWeight: 600,
            letterSpacing: 16,
          }),
        ],
      ),
  },
  {
    id: 'digi-cute-y2k',
    name: 'Digi-Cute Y2K',
    trendTag: 'Y2K Pop',
    description:
      'Pastel cream, lavender & electric lime palette with star and polygon badges and playful clean type.',
    width: 1080,
    height: 1080,
    previewColors: ['#FFFDF5', '#C4B5FD', '#BEF264'],
    buildDocument: () =>
      buildFromSpec(1080, 1080, solid('#FFFDF5'), [
        makeRect('y2k-card', 84, 112, 912, 856, {
          name: 'Lavender Frame',
          fill: solid('#EDE9FE'),
          stroke: solid('#18181B'),
          strokeWidth: 4,
          cornerRadius: 48,
        }),
        makeRect('y2k-lime-banner', 140, 180, 420, 74, {
          name: 'Lime Pill Badge',
          fill: solid('#BEF264'),
          stroke: solid('#18181B'),
          strokeWidth: 3,
          cornerRadius: 999,
        }),
        makeText('y2k-badge-text', 140, 198, 420, 40, 'NEW DROP // 2026', {
          name: 'Badge Text',
          fill: solid('#18181B'),
          fontFamily: 'Plus Jakarta Sans',
          fontSize: 24,
          fontWeight: 800,
          letterSpacing: 10,
          textAlign: 'center',
        }),
        makeStar('y2k-star-lg', 760, 150, 168, 168, 8, {
          name: 'Y2K Star Badge',
          fill: solid('#BEF264'),
          stroke: solid('#18181B'),
          strokeWidth: 4,
          rotation: 12,
        }),
        makePolygon('y2k-poly-accent', 780, 740, 148, 148, 6, {
          name: 'Hexagon Badge',
          fill: solid('#C4B5FD'),
          stroke: solid('#18181B'),
          strokeWidth: 4,
          rotation: -14,
        }),
        makeStar('y2k-star-sm', 136, 760, 96, 96, 4, {
          name: 'Sparkle Star',
          fill: solid('#F9A8D4'),
          stroke: solid('#18181B'),
          strokeWidth: 3,
        }),
        makeText('y2k-headline', 140, 340, 800, 260, 'PIXEL\nDREAM\nCLUB', {
          name: 'Headline',
          fill: solid('#18181B'),
          fontFamily: 'Fredoka',
          fontSize: 108,
          fontWeight: 700,
          lineHeight: 0.98,
        }),
        makeText(
          'y2k-sub',
          260,
          778,
          490,
          84,
          'Playful stickers, crisp outlines & hyper-sweet color contrast.',
          {
            name: 'Subcopy',
            fill: solid('#3F3F46'),
            fontFamily: 'Plus Jakarta Sans',
            fontSize: 26,
            fontWeight: 600,
            lineHeight: 1.35,
          },
        ),
      ]),
  },
  {
    id: 'minimaximalism',
    name: 'Minimaximalism',
    trendTag: 'Story / Reels',
    description:
      'Clean off-white canvas anchored by one saturated electric accent block and an oversized editorial title.',
    width: 1080,
    height: 1920,
    previewColors: ['#F7F6F2', '#2563EB', '#111111'],
    buildDocument: () =>
      buildFromSpec(1080, 1920, solid('#F7F6F2'), [
        makeText('mini-index', 88, 120, 400, 48, '01 / ARCHIVE 2026', {
          name: 'Index Tag',
          fill: solid('#111111'),
          fontFamily: 'Space Grotesk',
          fontSize: 24,
          fontWeight: 700,
          letterSpacing: 16,
        }),
        makeLine('mini-top-rule', 88, 188, 904, 4, {
          name: 'Top Rule',
          stroke: solid('#111111'),
          strokeWidth: 2,
        }),
        makeText('mini-headline', 84, 280, 912, 460, 'LESS\nNOISE.\nMORE\nIMPACT.', {
          name: 'Oversized Editorial Title',
          fill: solid('#111111'),
          fontFamily: 'Space Grotesk',
          fontSize: 132,
          fontWeight: 700,
          lineHeight: 0.94,
          letterSpacing: -24,
        }),
        makeRect('mini-electric-block', 88, 860, 904, 720, {
          name: 'Electric Cobalt Block',
          fill: solid('#2563EB'),
          cornerRadius: 32,
        }),
        makeText('mini-block-title', 148, 950, 784, 220, 'THE NEW\nMINIMAL', {
          name: 'Accent Block Heading',
          fill: solid('#FFFFFF'),
          fontFamily: 'Space Grotesk',
          fontSize: 88,
          fontWeight: 700,
          lineHeight: 1.02,
        }),
        makeText(
          'mini-block-copy',
          148,
          1220,
          760,
          220,
          'Generous negative space paired with a single unapologetic hit of saturated color.',
          {
            name: 'Accent Block Copy',
            fill: solid('#DBEAFE'),
            fontFamily: 'Inter',
            fontSize: 34,
            fontWeight: 500,
            lineHeight: 1.4,
          },
        ),
        makeText('mini-footer', 88, 1740, 904, 48, 'SWIPE FOR DETAILS  →', {
          name: 'Footer CTA',
          fill: solid('#111111'),
          fontFamily: 'Space Grotesk',
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: 14,
        }),
      ]),
  },
  {
    id: 'tactile-craft-zine',
    name: 'Tactile Craft Zine',
    trendTag: 'Tactile Print',
    description:
      'Warm paper tones, layered tactile cards with soft shadows, and an earthy terracotta & sage palette.',
    width: 1080,
    height: 1350,
    previewColors: ['#F4EFE6', '#C2593F', '#3F4E3C'],
    buildDocument: () =>
      buildFromSpec(1080, 1350, solid('#F4EFE6'), [
        makeRect('zine-card-sage', 110, 130, 860, 1080, {
          name: 'Sage Backing Card',
          fill: solid('#3F4E3C'),
          cornerRadius: 20,
          rotation: -2,
          shadow: { blur: 24, offsetX: 6, offsetY: 12, colorHex: '#000000', opacityPct: 35 },
        }),
        makeRect('zine-card-paper', 96, 150, 888, 1040, {
          name: 'Warm Paper Card',
          fill: solid('#FAF7F2'),
          stroke: solid('#D6CCBE'),
          strokeWidth: 2,
          cornerRadius: 16,
          rotation: 1,
          shadow: { blur: 20, offsetX: 4, offsetY: 10, colorHex: '#000000', opacityPct: 35 },
        }),
        makeRect('zine-terra-swatch', 160, 220, 760, 320, {
          name: 'Terracotta Print Block',
          fill: solid('#C2593F'),
          cornerRadius: 12,
        }),
        makeText('zine-issue', 196, 252, 420, 40, 'ISSUE NO. 12 — AUTUMN ZINE', {
          name: 'Issue Tag',
          fill: solid('#FDF3EE'),
          fontFamily: 'DM Sans',
          fontSize: 20,
          fontWeight: 700,
          letterSpacing: 14,
        }),
        makeText('zine-title', 160, 590, 760, 250, 'Tactile\nCraft &\nPaper', {
          name: 'Editorial Title',
          fill: solid('#292524'),
          fontFamily: 'Playfair Display',
          fontSize: 96,
          fontWeight: 700,
          lineHeight: 1.04,
        }),
        makeLine('zine-divider', 160, 910, 760, 4, {
          name: 'Divider Line',
          stroke: solid('#D6CCBE'),
          strokeWidth: 2,
        }),
        makeText(
          'zine-notes',
          160,
          950,
          720,
          140,
          'Warm analog textures, layered print cards, and human-scale storytelling.',
          {
            name: 'Zine Notes',
            fill: solid('#57534E'),
            fontFamily: 'DM Sans',
            fontSize: 30,
            fontWeight: 500,
            lineHeight: 1.4,
          },
        ),
      ]),
  },
  {
    id: 'hyper-bloom-gradient',
    name: 'Hyper-Bloom Gradient',
    trendTag: 'YouTube Thumb',
    description:
      'Dreamy multi-stop warm sunset gradient with bold display title and a high-contrast pill badge.',
    width: 1280,
    height: 720,
    previewColors: ['#FF5E62', '#FF9966', '#A855F7'],
    buildDocument: () =>
      buildFromSpec(
        1280,
        720,
        gradient(125, [
          { color: '#4C1D95', offset: 0 },
          { color: '#DB2777', offset: 0.36 },
          { color: '#FB7185', offset: 0.68 },
          { color: '#FBBF24', offset: 1 },
        ]),
        [
          makeEllipse('bloom-orb-warm', 740, -120, 620, 620, {
            name: 'Solar Bloom',
            fill: solid('#FDE047'),
            opacity: 0.28,
            blurPct: 45,
          }),
          makeEllipse('bloom-orb-violet', -120, 240, 560, 560, {
            name: 'Violet Bloom',
            fill: solid('#A855F7'),
            opacity: 0.32,
            blurPct: 45,
          }),
          makeRect('bloom-badge', 88, 96, 330, 64, {
            name: 'High-Contrast Badge',
            fill: solid('#09090B'),
            cornerRadius: 999,
            shadow: { blur: 16, offsetX: 0, offsetY: 6, colorHex: '#000000', opacityPct: 35 },
          }),
          makeText('bloom-badge-text', 88, 111, 330, 36, '2026 BREAKDOWN', {
            name: 'Badge Text',
            fill: solid('#FDE047'),
            fontFamily: 'Space Grotesk',
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: 14,
            textAlign: 'center',
          }),
          makeText('bloom-title', 88, 210, 1080, 280, 'HYPER-BLOOM\nCOLOR SYSTEMS', {
            name: 'Display Title',
            fill: solid('#FFFFFF'),
            fontFamily: 'Space Grotesk',
            fontSize: 104,
            fontWeight: 800,
            lineHeight: 1.04,
            shadow: { blur: 24, offsetX: 0, offsetY: 10, colorHex: '#000000', opacityPct: 35 },
          }),
          makeText(
            'bloom-sub',
            88,
            536,
            960,
            72,
            'How radiant multi-stop gradients command attention in 2026.',
            {
              name: 'Subtitle',
              fill: solid('#FFFBEB'),
              fontFamily: 'Inter',
              fontSize: 32,
              fontWeight: 600,
              lineHeight: 1.3,
            },
          ),
        ],
      ),
  },
] as const
