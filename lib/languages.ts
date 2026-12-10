export const defaultLanguages = ['English', 'Arabic', 'Amharic', 'French', 'Somali']

export function normalizeLanguageName(value: unknown) {
  return String(value ?? '').trim().replace(/\s+/g, ' ')
}

export function languageKey(value: string) {
  return normalizeLanguageName(value).toLocaleLowerCase('en-US')
}
