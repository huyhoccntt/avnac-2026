import { describe, expect, it } from 'vitest'
import { TRENDING_PALETTES } from '../data/trending-palettes'

const HEX6_RE = /^#[0-9A-Fa-f]{6}$/

describe('TRENDING_PALETTES', () => {
  it('contains all 6 curated 2026 trend palettes with complete metadata', () => {
    expect(TRENDING_PALETTES).toHaveLength(6)

    expect(TRENDING_PALETTES.map(palette => palette.id)).toEqual([
      'frutiger-aero',
      'neon-noir',
      'digi-cute-y2k',
      'minimaximalism',
      'tactile-craft',
      'hyper-bloom',
    ])

    for (const palette of TRENDING_PALETTES) {
      expect(palette.name.trim().length).toBeGreaterThan(0)
      expect(palette.trendTag.trim().length).toBeGreaterThan(0)
      expect(palette.accentHex).toMatch(HEX6_RE)
      expect(palette.textHex).toMatch(HEX6_RE)
      expect(palette.swatches.length).toBeGreaterThanOrEqual(3)
      for (const hex of palette.swatches) {
        expect(hex).toMatch(HEX6_RE)
      }
    }
  })

  it.each(TRENDING_PALETTES)('has a valid BgValue for "$name"', palette => {
    const { bg } = palette
    if (bg.type === 'solid') {
      expect(bg.color).toMatch(HEX6_RE)
      return
    }

    expect(bg.type).toBe('gradient')
    expect(Number.isFinite(bg.angle)).toBe(true)
    expect(bg.angle).toBeGreaterThanOrEqual(0)
    expect(bg.angle).toBeLessThanOrEqual(360)
    expect(bg.stops.length).toBeGreaterThanOrEqual(2)
    expect(bg.css).toMatch(/^linear-gradient\(\d+deg, .+\)$/)

    for (const stop of bg.stops) {
      expect(stop.color).toMatch(HEX6_RE)
      expect(stop.offset).toBeGreaterThanOrEqual(0)
      expect(stop.offset).toBeLessThanOrEqual(1)
    }
  })
})
