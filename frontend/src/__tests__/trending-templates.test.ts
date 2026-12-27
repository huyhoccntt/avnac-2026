import { describe, expect, it } from 'vitest'
import { TRENDING_TEMPLATES } from '../data/trending-templates'
import { AVNAC_DOC_VERSION, parseAvnacDocument } from '../lib/avnac-scene'

describe('TRENDING_TEMPLATES', () => {
  it('contains all 6 curated 2026 trending templates with complete metadata', () => {
    expect(TRENDING_TEMPLATES).toHaveLength(6)

    const ids = TRENDING_TEMPLATES.map(template => template.id)
    expect(ids).toEqual([
      'frutiger-aero-revival',
      'neon-noir-poster',
      'digi-cute-y2k',
      'minimaximalism',
      'tactile-craft-zine',
      'hyper-bloom-gradient',
    ])

    for (const template of TRENDING_TEMPLATES) {
      expect(template.name.trim().length).toBeGreaterThan(0)
      expect(template.trendTag.trim().length).toBeGreaterThan(0)
      expect(template.description.trim().length).toBeGreaterThan(0)
      expect(template.width).toBeGreaterThanOrEqual(100)
      expect(template.height).toBeGreaterThanOrEqual(100)
      expect(template.previewColors).toHaveLength(3)
    }
  })

  it.each(TRENDING_TEMPLATES)(
    'builds a valid AvnacDocument for "$name" that passes parseAvnacDocument',
    template => {
      const doc = template.buildDocument()

      expect(doc.v).toBe(AVNAC_DOC_VERSION)
      expect(doc.artboard).toEqual({ width: template.width, height: template.height })
      expect(doc.objects.length).toBeGreaterThan(0)
      expect(doc.pages).toHaveLength(1)
      expect(doc.activePageId).toBe(doc.pages[0]?.id)

      const parsed = parseAvnacDocument(doc)
      expect(parsed).not.toBeNull()
      expect(parsed?.v).toBe(AVNAC_DOC_VERSION)
      expect(parsed?.artboard).toEqual({ width: template.width, height: template.height })
      expect(parsed?.bg.type).toBe(doc.bg.type)
      expect(parsed?.objects).toHaveLength(doc.objects.length)
      expect(parsed?.objects.map(obj => obj.id)).toEqual(doc.objects.map(obj => obj.id))
      expect(parsed?.objects.map(obj => obj.type)).toEqual(doc.objects.map(obj => obj.type))
    },
  )
})
