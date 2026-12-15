import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PRESETS,
  createDefaultFrameConfig,
  serializePreset,
  validatePresetJson,
} from '../../src/presets'

describe('Built-in Presets & Schema Validator', () => {
  it('creates fresh default FrameConfig with expected templates and 15 field overrides', () => {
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
    expect(Object.keys(a.fieldOverrides)).toHaveLength(15)
  })

  it('defines all 6 curated built-in presets passing schema round-trip validation', () => {
    expect(BUILTIN_PRESETS.map((p) => p.id)).toEqual([
      'classic-blur',
      'darkroom-matte',
      'gallery-white',
      'master-split-white',
      'master-split-dark',
      'cinema-landscape',
    ])

    for (const preset of BUILTIN_PRESETS) {
      expect(preset.schemaVersion).toBe(1)
      expect(preset.isBuiltin).toBe(true)
      const json = serializePreset(preset)
      const validated = validatePresetJson(json)
      expect(validated.ok).toBe(true)
      if (validated.ok) {
        expect(validated.preset.id).toBe(preset.id)
        expect(validated.preset.config.layoutMode).toBe(preset.config.layoutMode)
      }
    }
  })

  it('rejects malformed JSON, unsupported schemaVersion, missing strings, and out-of-range numeric bounds', () => {
    expect(validatePresetJson('{not json').ok).toBe(false)
    expect(validatePresetJson('[]').ok).toBe(false)

    const validObj = JSON.parse(serializePreset(BUILTIN_PRESETS[0]))

    const wrongVersion = { ...validObj, schemaVersion: 2 }
    expect(validatePresetJson(JSON.stringify(wrongVersion)).ok).toBe(false)

    const emptyId = { ...validObj, id: '   ' }
    expect(validatePresetJson(JSON.stringify(emptyId)).ok).toBe(false)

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
  })
})
