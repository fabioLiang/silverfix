import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PRESETS,
  createDefaultFrameConfig,
  serializePreset,
  validatePresetJson,
} from '../../src/presets'
import type { PresetCategory } from '../../src/types'

describe('Built-in Presets & Schema Validator', () => {
  it('creates fresh default FrameConfig with expected templates and 16 field overrides', () => {
    const a = createDefaultFrameConfig()
    const b = createDefaultFrameConfig()

    expect(a).not.toBe(b)
    expect(a.templates).toHaveLength(3)
    expect(a.templates[0].enabled).toBe(true)
    expect(a.templates[0].template).toBe('{Make} {Model}')
    expect(a.templates[1].enabled).toBe(true)
    expect(a.templates[1].template).toBe(
      '{FocalLengthIn35mmFormat}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
    )
    expect(a.templates[2].enabled).toBe(false)
    expect(a.templates[2].template).toBe(
      '{FocalLength}mm f/{FNumber} {ExposureTime}s ISO{ISO}',
    )
    expect(Object.keys(a.fieldOverrides)).toHaveLength(16)
    expect(a.fieldOverrides.Location).toBeDefined()
  })

  it('defines all 22 curated built-in presets across all 5 categories passing schema round-trip validation', () => {
    expect(BUILTIN_PRESETS).toHaveLength(22)

    const classicIds = [
      'classic-blur',
      'darkroom-matte',
      'gallery-white',
      'master-split-white',
      'master-split-dark',
      'cinema-landscape',
    ]
    const v3Ids = ['freeform-editorial', 'freeform-minimal-chop']
    expect(BUILTIN_PRESETS.slice(0, 6).map((p) => p.id)).toEqual(classicIds)

    const categoryCounts = new Map<PresetCategory, number>()
    const seenIds = new Set<string>()

    for (const preset of BUILTIN_PRESETS) {
      expect(seenIds.has(preset.id)).toBe(false)
      seenIds.add(preset.id)
      expect(preset.isBuiltin).toBe(true)
      expect(preset.category).toBeDefined()
      if (preset.category) {
        categoryCounts.set(preset.category, (categoryCounts.get(preset.category) ?? 0) + 1)
      }

      if (classicIds.includes(preset.id)) {
        expect(preset.schemaVersion).toBe(1)
        expect(preset.category).toBe('classic')
      } else if (v3Ids.includes(preset.id)) {
        expect(preset.schemaVersion).toBe(3)
        expect(preset.category).toBe('editorial')
        expect(preset.config.layoutMode).toBe('freeform')
      } else {
        expect(preset.schemaVersion).toBe(2)
      }

      const json = serializePreset(preset)
      const validated = validatePresetJson(json)
      expect(validated.ok).toBe(true)
      if (validated.ok) {
        expect(validated.preset.id).toBe(preset.id)
        expect(validated.preset.config.layoutMode).toBe(preset.config.layoutMode)
        expect(validated.preset.category).toBe(preset.category)
      }
    }

    const expectedCategories: PresetCategory[] = [
      'classic',
      'palette',
      'editorial',
      'glass',
      'minimal',
    ]
    for (const cat of expectedCategories) {
      expect(categoryCounts.get(cat) ?? 0).toBeGreaterThan(0)
    }
    expect(categoryCounts.get('classic')).toBe(6)
    expect(categoryCounts.get('palette')).toBe(4)
    expect(categoryCounts.get('editorial')).toBe(7)
    expect(categoryCounts.get('glass')).toBe(3)
    expect(categoryCounts.get('minimal')).toBe(2)
  })

  it('rejects malformed JSON, unsupported schemaVersion, missing strings, and out-of-range numeric bounds', () => {
    expect(validatePresetJson('{not json').ok).toBe(false)
    expect(validatePresetJson('[]').ok).toBe(false)

    const validObj = JSON.parse(serializePreset(BUILTIN_PRESETS[0]))

    const wrongVersion = { ...validObj, schemaVersion: 4 }
    expect(validatePresetJson(JSON.stringify(wrongVersion)).ok).toBe(false)

    const zeroVersion = { ...validObj, schemaVersion: 0 }
    expect(validatePresetJson(JSON.stringify(zeroVersion)).ok).toBe(false)

    const emptyId = { ...validObj, id: '   ' }
    expect(validatePresetJson(JSON.stringify(emptyId)).ok).toBe(false)

    const badCategory = { ...validObj, category: 'unknown-cat' }
    expect(validatePresetJson(JSON.stringify(badCategory)).ok).toBe(false)

    const badLayout = {
      ...validObj,
      config: { ...validObj.config, layoutMode: 'invalid-layout' },
    }
    expect(validatePresetJson(JSON.stringify(badLayout)).ok).toBe(false)

    const badBgMode = {
      ...validObj,
      config: { ...validObj.config, backgroundMode: 'neon-plasma' },
    }
    expect(validatePresetJson(JSON.stringify(badBgMode)).ok).toBe(false)

    const badWidthRate = {
      ...validObj,
      config: { ...validObj.config, mainImageWidthRate: 40 },
    }
    expect(validatePresetJson(JSON.stringify(badWidthRate)).ok).toBe(false)

    const badBlur = {
      ...validObj,
      config: { ...validObj.config, bgBlur: 120 },
    }
    expect(validatePresetJson(JSON.stringify(badBlur)).ok).toBe(false)

    const badGrain = {
      ...validObj,
      config: { ...validObj.config, grainAmount: 150 },
    }
    expect(validatePresetJson(JSON.stringify(badGrain)).ok).toBe(false)

    const badHqResize = {
      ...validObj,
      config: { ...validObj.config, highQualityResize: 'yes' },
    }
    expect(validatePresetJson(JSON.stringify(badHqResize)).ok).toBe(false)

    const badRadius = {
      ...validObj,
      config: { ...validObj.config, radius: -1 },
    }
    expect(validatePresetJson(JSON.stringify(badRadius)).ok).toBe(false)

    const badShadow = {
      ...validObj,
      config: { ...validObj.config, shadow: 150 },
    }
    expect(validatePresetJson(JSON.stringify(badShadow)).ok).toBe(false)

    const badTemplates = {
      ...validObj,
      config: { ...validObj.config, templates: 'invalid' },
    }
    expect(validatePresetJson(JSON.stringify(badTemplates)).ok).toBe(false)

    const badDefaultCjkFont = {
      ...validObj,
      schemaVersion: 2,
      config: { ...validObj.config, defaultCjkFont: 123 },
    }
    expect(validatePresetJson(JSON.stringify(badDefaultCjkFont)).ok).toBe(false)

    const badLineCjkFont = {
      ...validObj,
      schemaVersion: 2,
      config: {
        ...validObj.config,
        templates: [
          {
            ...validObj.config.templates[0],
            font: { ...validObj.config.templates[0].font, cjkFontFamily: 42 },
          },
        ],
      },
    }
    expect(validatePresetJson(JSON.stringify(badLineCjkFont)).ok).toBe(false)

    const badPaletteBar = {
      ...validObj,
      schemaVersion: 2,
      config: {
        ...validObj.config,
        layoutMode: 'palette-bar',
        paletteBar: { swatchCount: 99, swatchShape: 'circle' },
      },
    }
    expect(validatePresetJson(JSON.stringify(badPaletteBar)).ok).toBe(false)

    const badLiquidGlass = {
      ...validObj,
      schemaVersion: 2,
      config: {
        ...validObj.config,
        layoutMode: 'liquid-glass',
        liquidGlass: {
          blurRadius: 20,
          tintOpacity: 2.5,
          borderOpacity: 0.4,
          position: 'bottom',
          cardWidthPercent: 70,
          showBrandLogo: true,
          primaryTemplate: '{Model}',
          secondaryTemplate: '',
        },
      },
    }
    expect(validatePresetJson(JSON.stringify(badLiquidGlass)).ok).toBe(false)
  })

  it('supports schemaVersion 2 with defaultCjkFont and per-line cjkFontFamily while keeping v1 compatibility', () => {
    const base = BUILTIN_PRESETS[0]

    // v1 without CJK font stays schemaVersion 1 (and passes without category or v2 sub-options)
    const v1Json = serializePreset(base)
    const v1Parsed = JSON.parse(v1Json)
    expect(v1Parsed.schemaVersion).toBe(1)
    delete v1Parsed.category
    expect(validatePresetJson(JSON.stringify(v1Parsed)).ok).toBe(true)

    // Preset with defaultCjkFont or line cjkFontFamily emits schemaVersion 2 automatically
    const withDefaultCjk = {
      ...base,
      config: {
        ...base.config,
        defaultCjkFont: 'Noto Serif SC',
      },
    }
    const v2FromDefaultJson = serializePreset(withDefaultCjk)
    expect(JSON.parse(v2FromDefaultJson).schemaVersion).toBe(2)
    const v2Validated = validatePresetJson(v2FromDefaultJson)
    expect(v2Validated.ok).toBe(true)
    if (v2Validated.ok) {
      expect(v2Validated.preset.schemaVersion).toBe(2)
      expect(v2Validated.preset.config.defaultCjkFont).toBe('Noto Serif SC')
    }

    // Preset with per-line cjkFontFamily emits schemaVersion 2
    const withLineCjk = {
      ...base,
      config: {
        ...base.config,
        templates: base.config.templates.map((line, i) =>
          i === 0 ? { ...line, font: { ...line.font, cjkFontFamily: 'Source Han Sans SC' } } : line,
        ),
      },
    }
    const v2FromLineJson = serializePreset(withLineCjk)
    expect(JSON.parse(v2FromLineJson).schemaVersion).toBe(2)
    const v2LineValidated = validatePresetJson(v2FromLineJson)
    expect(v2LineValidated.ok).toBe(true)
    if (v2LineValidated.ok) {
      expect(v2LineValidated.preset.config.templates[0].font.cjkFontFamily).toBe('Source Han Sans SC')
    }
  })

  it('validates schemaVersion 3 optional freeform, lut, and seal fields safely', () => {
    const base = BUILTIN_PRESETS[0]
    const v3Preset = {
      ...base,
      schemaVersion: 3 as const,
      config: {
        ...base.config,
        lut: { enabled: true, presetId: 'portra-400', intensity: 65 },
        seal: {
          enabled: true,
          text: '银盐',
          style: 'zhuwen' as const,
          position: 'bottom-right' as const,
          sizePercent: 6,
          opacity: 0.9,
        },
      },
    }

    const json = serializePreset(v3Preset)
    expect(JSON.parse(json).schemaVersion).toBe(3)
    expect(validatePresetJson(json).ok).toBe(true)

    const badLut = {
      ...v3Preset,
      config: { ...v3Preset.config, lut: { enabled: true, presetId: 'portra-400', intensity: 140 } },
    }
    expect(validatePresetJson(JSON.stringify(badLut)).ok).toBe(false)

    const badSeal = {
      ...v3Preset,
      config: { ...v3Preset.config, seal: { ...v3Preset.config.seal, style: 'invalid' } },
    }
    expect(validatePresetJson(JSON.stringify(badSeal)).ok).toBe(false)

    const badFreeform = {
      ...v3Preset,
      config: {
        ...v3Preset.config,
        layoutMode: 'freeform',
        freeform: { backgroundPaddingPercent: 99, layers: [] },
      },
    }
    expect(validatePresetJson(JSON.stringify(badFreeform)).ok).toBe(false)
  })
})

