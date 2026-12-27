import { describe, expect, it } from 'vitest'
import { DESIGN_CHECKLIST_ITEMS, FONT_PAIRINGS_LIST, TREND_IDEAS_LIST } from '../data/curated-lists'
import { GOOGLE_FONT_FAMILIES } from '../data/google-font-families'
import { generateNpcCritique, STUDIO_NPCS } from '../data/studio-npcs'

const HEX6_RE = /^#[0-9A-Fa-f]{6}$/

describe('STUDIO_NPCS', () => {
  it('contains all 4 distinct studio NPCs with complete metadata', () => {
    expect(STUDIO_NPCS).toHaveLength(4)

    expect(STUDIO_NPCS.map(npc => npc.id)).toEqual([
      'aria-director',
      'kaito-noir',
      'mika-craft',
      'yuna-y2k',
    ])

    expect(STUDIO_NPCS.map(npc => npc.name)).toEqual(['Aria', 'Kaito', 'Mika', 'Yuna'])

    for (const npc of STUDIO_NPCS) {
      expect(npc.role.trim().length).toBeGreaterThan(0)
      expect(npc.styleTag.trim().length).toBeGreaterThan(0)
      expect(npc.accentColor).toMatch(HEX6_RE)
      expect(npc.avatarEmoji.trim().length).toBeGreaterThan(0)
      expect(npc.tagline.trim().length).toBeGreaterThan(0)
      expect(npc.greeting.trim().length).toBeGreaterThan(0)
    }
  })

  it('generates distinct constructive critiques for an empty canvas', () => {
    const critiques = STUDIO_NPCS.map(npc =>
      generateNpcCritique(npc, {
        objectCount: 0,
        imageCount: 0,
        textCount: 0,
        hasGradientBg: false,
        width: 1080,
        height: 1080,
      }),
    )

    for (const critique of critiques) {
      expect(critique.trim().length).toBeGreaterThan(20)
      expect(critique).toContain('1080×1080')
    }
    expect(new Set(critiques).size).toBe(STUDIO_NPCS.length)
  })

  it('generates distinct constructive critiques for a rich canvas', () => {
    const critiques = STUDIO_NPCS.map(npc =>
      generateNpcCritique(npc, {
        objectCount: 8,
        imageCount: 3,
        textCount: 4,
        hasGradientBg: true,
        width: 1920,
        height: 1080,
      }),
    )

    for (const critique of critiques) {
      expect(critique.trim().length).toBeGreaterThan(20)
    }
    expect(new Set(critiques).size).toBe(STUDIO_NPCS.length)
  })

  it('generates tailored critiques for image-only and text-only canvases', () => {
    for (const npc of STUDIO_NPCS) {
      const imageOnly = generateNpcCritique(npc, {
        objectCount: 2,
        imageCount: 2,
        textCount: 0,
        hasGradientBg: false,
        width: 1080,
        height: 1350,
      })
      const textOnly = generateNpcCritique(npc, {
        objectCount: 2,
        imageCount: 0,
        textCount: 2,
        hasGradientBg: true,
        width: 1080,
        height: 1350,
      })

      expect(imageOnly.trim().length).toBeGreaterThan(20)
      expect(textOnly.trim().length).toBeGreaterThan(20)
      expect(imageOnly).not.toBe(textOnly)
    }
  })

  it('generates object-targeted critiques referencing targetObjectName', () => {
    const targetName = 'Hero Product Shot'
    const critiques = STUDIO_NPCS.map(npc =>
      generateNpcCritique(npc, {
        objectCount: 3,
        imageCount: 1,
        textCount: 2,
        hasGradientBg: true,
        width: 1080,
        height: 1350,
        targetObjectName: targetName,
      }),
    )

    for (const critique of critiques) {
      expect(critique).toContain(targetName)
      expect(critique.trim().length).toBeGreaterThan(20)
    }
    expect(new Set(critiques).size).toBe(STUDIO_NPCS.length)
  })
})

describe('curated-lists', () => {
  it('exports 5 valid 2026 font pairings using supported Google Font families', () => {
    expect(FONT_PAIRINGS_LIST).toHaveLength(5)
    expect(new Set(FONT_PAIRINGS_LIST.map(item => item.id)).size).toBe(5)

    for (const pairing of FONT_PAIRINGS_LIST) {
      expect(pairing.id.trim().length).toBeGreaterThan(0)
      expect(pairing.title.trim().length).toBeGreaterThan(0)
      expect(pairing.headingFont.trim().length).toBeGreaterThan(0)
      expect(pairing.bodyFont.trim().length).toBeGreaterThan(0)
      expect(pairing.vibe.trim().length).toBeGreaterThan(0)
      expect(pairing.sampleHeading.trim().length).toBeGreaterThan(0)
      expect(pairing.sampleBody.trim().length).toBeGreaterThan(0)
      expect(GOOGLE_FONT_FAMILIES).toContain(pairing.headingFont)
      expect(GOOGLE_FONT_FAMILIES).toContain(pairing.bodyFont)
    }
  })

  it('exports 6 pre-export design checklist items', () => {
    expect(DESIGN_CHECKLIST_ITEMS).toHaveLength(6)
    expect(new Set(DESIGN_CHECKLIST_ITEMS.map(item => item.id)).size).toBe(6)

    for (const item of DESIGN_CHECKLIST_ITEMS) {
      expect(item.id.trim().length).toBeGreaterThan(0)
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.hint.trim().length).toBeGreaterThan(0)
    }
  })

  it('exports 6 creative trend composition ideas', () => {
    expect(TREND_IDEAS_LIST).toHaveLength(6)
    expect(new Set(TREND_IDEAS_LIST.map(item => item.id)).size).toBe(6)

    for (const idea of TREND_IDEAS_LIST) {
      expect(idea.id.trim().length).toBeGreaterThan(0)
      expect(idea.title.trim().length).toBeGreaterThan(0)
      expect(idea.trend.trim().length).toBeGreaterThan(0)
      expect(idea.tip.trim().length).toBeGreaterThan(0)
    }
  })
})
