import type { BgValue, GradientStop } from '../components/background-popover'

export type TrendPalette = {
  id: string
  name: string
  trendTag: string
  bg: BgValue
  accentHex: string
  textHex: string
  swatches: string[]
}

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

export const TRENDING_PALETTES: TrendPalette[] = [
  {
    id: 'frutiger-aero',
    name: 'Frutiger Aero',
    trendTag: '2026 Revival',
    bg: gradient(135, [
      { color: '#7dd3fc', offset: 0 },
      { color: '#a7f3d0', offset: 0.55 },
      { color: '#ecfeff', offset: 1 },
    ]),
    accentHex: '#06b6d4',
    textHex: '#0f2942',
    swatches: ['#7dd3fc', '#a7f3d0', '#ffffff', '#06b6d4', '#0f2942'],
  },
  {
    id: 'neon-noir',
    name: 'Neon-Noir',
    trendTag: '2026 Dark Mode',
    bg: solid('#0b0c10'),
    accentHex: '#ff3366',
    textHex: '#f8fafc',
    swatches: ['#0b0c10', '#1c1f2b', '#ff3366', '#ff6b6b', '#f8fafc'],
  },
  {
    id: 'digi-cute-y2k',
    name: 'Digi-Cute Y2K',
    trendTag: '2026 Playful',
    bg: gradient(140, [
      { color: '#e9d5ff', offset: 0 },
      { color: '#fdf4ff', offset: 0.5 },
      { color: '#fef9c3', offset: 1 },
    ]),
    accentHex: '#a3e635',
    textHex: '#27272a',
    swatches: ['#e9d5ff', '#fef9c3', '#a3e635', '#c084fc', '#27272a'],
  },
  {
    id: 'minimaximalism',
    name: 'Minimaximalism',
    trendTag: '2026 Editorial',
    bg: solid('#f7f6f2'),
    accentHex: '#1d4ed8',
    textHex: '#111111',
    swatches: ['#f7f6f2', '#e5e3dc', '#1d4ed8', '#3b82f6', '#111111'],
  },
  {
    id: 'tactile-craft',
    name: 'Tactile Craft',
    trendTag: '2026 Organic',
    bg: solid('#e7dcc8'),
    accentHex: '#c85a32',
    textHex: '#2f1e14',
    swatches: ['#e7dcc8', '#c85a32', '#7a8f6e', '#d6b992', '#2f1e14'],
  },
  {
    id: 'hyper-bloom',
    name: 'Hyper-Bloom',
    trendTag: '2026 Chromatic',
    bg: gradient(125, [
      { color: '#ff7b54', offset: 0 },
      { color: '#ff4d94', offset: 0.5 },
      { color: '#ffd166', offset: 1 },
    ]),
    accentHex: '#d946ef',
    textHex: '#2b0938',
    swatches: ['#ff7b54', '#ff4d94', '#ffd166', '#d946ef', '#2b0938'],
  },
]
