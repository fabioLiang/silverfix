import type { Locale } from '../types/studio'
import { enUS, type TranslationKey } from './en-US'
import { zhCN } from './zh-CN'

const DICTIONARIES: Record<Locale, Record<TranslationKey, string>> = {
  'zh-CN': zhCN,
  'en-US': enUS,
}

export type { TranslationKey }

export function t(
  locale: Locale,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = DICTIONARIES[locale] ?? DICTIONARIES['zh-CN']
  let template = dict[key] ?? enUS[key] ?? key

  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      template = template.replaceAll(`{${paramKey}}`, String(paramValue))
    }
  }

  return template
}
