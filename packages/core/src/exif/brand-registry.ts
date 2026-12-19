import type { BrandInfo } from '../types'

function createBrandInfo(key: string, displayName: string, aliases: string[]): BrandInfo {
  return {
    key,
    displayName,
    darkLogoPath: `logos/${key}-dark.svg`,
    lightLogoPath: `logos/${key}-light.svg`,
    aliases,
  }
}

export const BRAND_REGISTRY: Record<string, BrandInfo> = {
  canon: createBrandInfo('canon', 'Canon', [
    'canon',
    'canon inc',
    'eos',
    'powershot',
    'ixus',
  ]),
  sony: createBrandInfo('sony', 'Sony', [
    'sony',
    'sony corporation',
    'ilce-',
    'ilce',
    'dsc-',
    'zv-',
    'nex-',
    'slt-',
    'alpha',
  ]),
  nikon: createBrandInfo('nikon', 'Nikon', [
    'nikon',
    'nikon corporation',
    'nikkor',
    'coolpix',
  ]),
  fujifilm: createBrandInfo('fujifilm', 'Fujifilm', [
    'fujifilm',
    'fuji photo film',
    'fuji',
    'fujinon',
    'finepix',
    'gfx',
    'x100',
    'x-pro',
    'x-t',
    'x-h',
    'x-s',
    'x-e',
  ]),
  leica: createBrandInfo('leica', 'Leica', [
    'leica',
    'leica camera ag',
    'leica camera',
    'leitz',
  ]),
  hasselblad: createBrandInfo('hasselblad', 'Hasselblad', [
    'hasselblad',
    'victor hasselblad',
    'x1d',
    'x2d',
    'h6d',
    '907x',
  ]),
  dji: createBrandInfo('dji', 'DJI', [
    'dji',
    'sz dji',
    'mavic',
    'osmo',
    'zenmuse',
    'inspire',
    'phantom',
    'avata',
  ]),
  panasonic: createBrandInfo('panasonic', 'Panasonic', [
    'panasonic',
    'lumix',
    'matsushita',
    'dmc-',
    'dc-s',
    'dc-g',
    'dc-lx',
    'dc-fz',
    'dc-tz',
    'dc-zs',
  ]),
  olympus: createBrandInfo('olympus', 'Olympus', [
    'olympus',
    'om digital solutions',
    'om digital',
    'om-1',
    'om-5',
    'e-m1',
    'e-m5',
    'e-m10',
    'pen-f',
  ]),
  pentax: createBrandInfo('pentax', 'Pentax', [
    'pentax',
    'pentax ricoh',
    'asahi optical',
    '645z',
    '645d',
  ]),
  ricoh: createBrandInfo('ricoh', 'Ricoh', [
    'ricoh',
    'ricoh imaging',
    'gr iii',
    'gr ii',
    'theta',
  ]),
  sigma: createBrandInfo('sigma', 'Sigma', [
    'sigma',
    'sigma corporation',
    'sigma fp',
    'sd quattro',
    'dp quattro',
  ]),
  apple: createBrandInfo('apple', 'Apple', [
    'apple',
    'apple inc',
    'iphone',
    'ipad',
  ]),
  xiaomi: createBrandInfo('xiaomi', 'Xiaomi', [
    'xiaomi',
    'redmi',
    'poco',
  ]),
  vivo: createBrandInfo('vivo', 'vivo', [
    'vivo',
    'iqoo',
  ]),
  oppo: createBrandInfo('oppo', 'OPPO', [
    'oppo',
    'oneplus',
    'realme',
  ]),
  huawei: createBrandInfo('huawei', 'HUAWEI', [
    'huawei',
    'xmage',
    'honor',
  ]),
  insta360: createBrandInfo('insta360', 'Insta360', [
    'insta360',
    'arashi vision',
  ]),
  zeiss: createBrandInfo('zeiss', 'ZEISS', [
    'zeiss',
    'carl zeiss',
  ]),
  samsung: createBrandInfo('samsung', 'SAMSUNG', [
    'samsung',
    'sm-',
    'galaxy',
  ]),
  gopro: createBrandInfo('gopro', 'GoPro', [
    'gopro',
    'hero',
  ]),
  kodak: createBrandInfo('kodak', 'Kodak', [
    'kodak',
    'eastman kodak',
  ]),
}

const BRAND_LIST: BrandInfo[] = Object.values(BRAND_REGISTRY)

function matchBrandInText(text: string): BrandInfo | null {
  if (!text) {
    return null
  }
  const normalized = text.trim().toLowerCase()
  if (!normalized) {
    return null
  }

  for (const brand of BRAND_LIST) {
    if (normalized.includes(brand.key)) {
      return brand
    }
    for (const alias of brand.aliases) {
      if (normalized.includes(alias.toLowerCase())) {
        return brand
      }
    }
  }
  return null
}

export function resolveBrandInfo(make?: string, model?: string): BrandInfo | null {
  const fromMake = make ? matchBrandInText(make) : null
  if (fromMake) {
    // Handle modern Pentax bodies whose Make tag reports "RICOH IMAGING COMPANY, LTD."
    if (fromMake.key === 'ricoh' && model && model.toLowerCase().includes('pentax')) {
      return BRAND_REGISTRY.pentax
    }
    return fromMake
  }

  if (model) {
    return matchBrandInText(model)
  }

  return null
}
