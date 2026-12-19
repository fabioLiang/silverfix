import { describe, expect, it } from 'vitest'
import {
  BUILTIN_PRESETS,
  createDefaultFrameConfig,
  decodePresetShareHash,
  encodePresetShareHash,
} from '../../src/presets'
import type { FrameConfig } from '../../src/types'

function mergePatch(patch: Partial<FrameConfig>): FrameConfig {
  const base = createDefaultFrameConfig()
  return {
    ...base,
    ...patch,
    aspectRatio: {
      ...base.aspectRatio,
      ...(patch.aspectRatio ?? {}),
    },
    templates:
      Array.isArray(patch.templates) && patch.templates.length > 0
        ? patch.templates
        : base.templates,
    fieldOverrides: {
      ...base.fieldOverrides,
      ...(patch.fieldOverrides ?? {}),
    },
    customFields: Array.isArray(patch.customFields) ? patch.customFields : base.customFields,
    splitBar: {
      ...base.splitBar,
      ...(patch.splitBar ?? {}),
    },
  }
}

describe('Preset Share Codec (lz-string)', () => {
  it('round-trips a v3 FrameConfig with layout, lut, seal, and freeform layers cleanly', () => {
    const freeformPreset = BUILTIN_PRESETS.find((p) => p.id === 'freeform-editorial')!
    const cfg: FrameConfig = {
      ...freeformPreset.config,
      lut: {
        enabled: true,
        presetId: 'cinestill-800t',
        intensity: 75,
      },
      seal: {
        enabled: true,
        text: '银盐手作',
        style: 'zhuwen',
        position: 'bottom-right',
        sizePercent: 6,
        opacity: 0.9,
      },
    }

    const encoded = encodePresetShareHash(cfg, 'Night Cinema Editorial')
    expect(encoded.hash.startsWith('#preset=')).toBe(true)
    expect(encoded.token.length).toBeGreaterThan(10)
    expect(encoded.token.length).toBeLessThan(1200)
    expect(encoded.omittedCustomData).toBe(false)

    // Decode from full hash
    const decoded = decodePresetShareHash(encoded.hash)
    expect(decoded).not.toBeNull()
    expect(decoded!.name).toBe('Night Cinema Editorial')
    expect(decoded!.configPatch.layoutMode).toBe('freeform')
    expect(decoded!.configPatch.lut?.presetId).toBe('cinestill-800t')
    expect(decoded!.configPatch.lut?.intensity).toBe(75)
    expect(decoded!.configPatch.seal?.text).toBe('银盐手作')
    expect(decoded!.configPatch.freeform?.layers).toHaveLength(3)
    expect(decoded!.configPatch.templates).toBeUndefined()
    expect(decoded!.configPatch.splitBar).toBeUndefined()
    expect(decoded!.configPatch.fieldOverrides).toBeUndefined()
    expect(decoded!.configPatch.customFields).toBeUndefined()

    // Decode from bare token as well
    const decodedFromToken = decodePresetShareHash(encoded.token)
    expect(decodedFromToken).not.toBeNull()
    expect(decodedFromToken!.configPatch.layoutMode).toBe('freeform')
  })

  it('keeps every built-in preset token well under 1200 chars for QR scanning', () => {
    const defEncoded = encodePresetShareHash(createDefaultFrameConfig())
    expect(defEncoded.token.length).toBeLessThan(1200)
    const defDecoded = decodePresetShareHash(defEncoded.hash)
    expect(defDecoded).not.toBeNull()
    expect(defDecoded!.configPatch).toEqual({ layoutMode: 'centered' })

    for (const preset of BUILTIN_PRESETS) {
      const encoded = encodePresetShareHash(preset.config, preset.name)
      expect(
        encoded.token.length,
        `preset "${preset.id}" token length ${encoded.token.length} exceeds 1200`,
      ).toBeLessThan(1200)
      const decoded = decodePresetShareHash(encoded.hash)
      expect(decoded, `preset "${preset.id}" failed to decode`).not.toBeNull()
      expect(decoded!.configPatch.layoutMode).toBe(preset.config.layoutMode)
    }
  })

  it('round-trips default, centered, split-bar, palette-bar, freeform, lut, and seal faithfully', () => {
    // Default config
    const defaultCfg = createDefaultFrameConfig()
    const defaultDecoded = decodePresetShareHash(encodePresetShareHash(defaultCfg).hash)!
    expect(mergePatch(defaultDecoded.configPatch)).toEqual(defaultCfg)

    // Centered (darkroom-matte with sparse template diff hydration)
    const darkroom = BUILTIN_PRESETS.find((p) => p.id === 'darkroom-matte')!
    const darkroomEncoded = encodePresetShareHash(darkroom.config, darkroom.name)
    expect(darkroomEncoded.token.length).toBeLessThan(1200)
    const darkroomDecoded = decodePresetShareHash(darkroomEncoded.hash)!
    const darkroomMerged = mergePatch(darkroomDecoded.configPatch)
    expect(darkroomMerged.layoutMode).toBe('centered')
    expect(darkroomMerged.backgroundMode).toBe('solid')
    expect(darkroomMerged.solidColor).toBe('#121214')
    expect(darkroomMerged.templates).toEqual(darkroom.config.templates)

    // Centered with modified fieldOverride and custom field
    const customCentered = createDefaultFrameConfig()
    customCentered.fieldOverrides.Make = {
      ...customCentered.fieldOverrides.Make,
      value: 'CustomCam',
      forceOverride: true,
    }
    customCentered.customFields = [
      {
        key: 'Photographer',
        label: '摄影师',
        visible: true,
        enabled: true,
        forceOverride: true,
        type: 'text',
        value: 'SilverFix',
      },
    ]
    const customDecoded = decodePresetShareHash(encodePresetShareHash(customCentered).hash)!
    expect(Object.keys(customDecoded.configPatch.fieldOverrides ?? {})).toEqual(['Make'])
    expect(customDecoded.configPatch.customFields).toHaveLength(1)
    expect(mergePatch(customDecoded.configPatch).fieldOverrides.Make.value).toBe('CustomCam')
    expect(mergePatch(customDecoded.configPatch).fieldOverrides.Model).toEqual(
      defaultCfg.fieldOverrides.Model,
    )

    // Split-bar (custom splitBar options)
    const splitPreset = BUILTIN_PRESETS.find((p) => p.id === 'master-split-white')!
    const splitCfg: FrameConfig = {
      ...splitPreset.config,
      splitBar: {
        ...splitPreset.config.splitBar,
        showDivider: false,
        barHeightPercent: 15,
      },
      // Disabled lut/seal and inactive layout sub-objects should be omitted
      paletteBar: {
        swatchCount: 5,
        swatchShape: 'circle',
        showHex: true,
        sortBy: 'area',
        barHeightPercent: 18,
        borderWidthPercent: 2.5,
        showCaption: true,
        captionTemplate: '{Model}',
      },
      lut: { enabled: false, presetId: 'kodak-2383', intensity: 50 },
      seal: {
        enabled: false,
        text: '印',
        style: 'zhuwen',
        position: 'bottom-right',
        sizePercent: 5,
        opacity: 0.9,
      },
    }
    const splitDecoded = decodePresetShareHash(encodePresetShareHash(splitCfg).hash)!
    expect(splitDecoded.configPatch.paletteBar).toBeUndefined()
    expect(splitDecoded.configPatch.lut).toBeUndefined()
    expect(splitDecoded.configPatch.seal).toBeUndefined()
    const splitMerged = mergePatch(splitDecoded.configPatch)
    expect(splitMerged.layoutMode).toBe('split-bar')
    expect(splitMerged.splitBar).toEqual(splitCfg.splitBar)

    // Palette-bar
    const palettePreset = BUILTIN_PRESETS.find((p) => p.id === 'palette-circles-white')!
    const paletteDecoded = decodePresetShareHash(encodePresetShareHash(palettePreset.config).hash)!
    const paletteMerged = mergePatch(paletteDecoded.configPatch)
    expect(paletteMerged.layoutMode).toBe('palette-bar')
    expect(paletteMerged.paletteBar).toEqual(palettePreset.config.paletteBar)
    expect(paletteDecoded.configPatch.templates).toBeUndefined()

    // Freeform
    const freeformPreset = BUILTIN_PRESETS.find((p) => p.id === 'freeform-editorial')!
    const freeformDecoded = decodePresetShareHash(encodePresetShareHash(freeformPreset.config).hash)!
    const freeformMerged = mergePatch(freeformDecoded.configPatch)
    expect(freeformMerged.layoutMode).toBe('freeform')
    expect(freeformMerged.freeform).toEqual(freeformPreset.config.freeform)
  })

  it('strips custom .cube text and data: URLs while flagging omittedCustomData=true', () => {
    const cfg = createDefaultFrameConfig()
    cfg.lut = {
      enabled: true,
      presetId: 'custom',
      customName: 'My Film.cube',
      customCubeText: 'LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1',
      intensity: 60,
    }
    cfg.seal = {
      enabled: true,
      text: '印',
      style: 'baiwen',
      position: 'bottom-left',
      sizePercent: 5,
      opacity: 0.95,
      imageUrl: 'data:image/png;base64,AAAA',
    }
    cfg.fieldOverrides.Make = {
      ...cfg.fieldOverrides.Make,
      enabled: true,
      type: 'image',
      darkImageUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    }

    const encoded = encodePresetShareHash(cfg)
    expect(encoded.omittedCustomData).toBe(true)

    const decoded = decodePresetShareHash(encoded.hash)
    expect(decoded).not.toBeNull()
    expect(decoded!.configPatch.lut?.customCubeText).toBeUndefined()
    expect(decoded!.configPatch.lut?.customName).toBe('My Film.cube')
    expect(decoded!.configPatch.seal?.imageUrl).toBeUndefined()
    expect(decoded!.configPatch.fieldOverrides?.Make?.darkImageUrl).toBeUndefined()
  })

  it('returns null safely without throwing on malformed, truncated, or out-of-range hashes', () => {
    expect(decodePresetShareHash('')).toBeNull()
    expect(decodePresetShareHash('#preset=')).toBeNull()
    expect(decodePresetShareHash('#preset=!!!not-valid-lz!!!')).toBeNull()
    expect(decodePresetShareHash('preset=abc')).toBeNull()
    expect(decodePresetShareHash('not-a-valid-token-at-all')).toBeNull()

    const freeform = BUILTIN_PRESETS.find((p) => p.id === 'freeform-editorial')!
    const encoded = encodePresetShareHash(freeform.config)
    const truncated = encoded.hash.slice(0, Math.floor(encoded.hash.length / 2))
    expect(decodePresetShareHash(truncated)).toBeNull()
  })
})
