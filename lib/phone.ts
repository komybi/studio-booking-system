export const ETHIOPIAN_PHONE_CODE = '+251'

/**
 * Accepts Ethiopian mobile numbers written as +2519XXXXXXXX, 2519XXXXXXXX,
 * 09XXXXXXXX, 9XXXXXXXX (or the 07/7 equivalents) and returns the canonical
 * +2519XXXXXXXX form. Returns an empty string when the number is not valid.
 */
export function normalizeEthiopianPhone(value: string): string {
  const digits = String(value ?? '').replace(/\D/g, '')
  if (!digits) return ''
  let national = digits
  if (national.startsWith('251')) national = national.slice(3)
  else if (national.startsWith('0')) national = national.slice(1)
  if (!/^[79]\d{8}$/.test(national)) return ''
  return `${ETHIOPIAN_PHONE_CODE}${national}`
}

export function isValidEthiopianPhone(value: string): boolean {
  return normalizeEthiopianPhone(value) !== ''
}

/** HTML pattern for Ethiopian mobile phone inputs; spaces and dashes are tolerated and normalized on blur. */
export const ETHIOPIAN_PHONE_PATTERN = '(\\+?251|0)?[\\s\\-]*[79](?:[\\s\\-]*[0-9]){8}'
