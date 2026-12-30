export type EthiopianDate = { year: number; month: number; day: number }
export type CalendarLanguage = 'en' | 'am'

export const ETHIOPIAN_MONTH_NAMES = [
  'Meskerem',
  'Tikimt',
  'Hidar',
  'Tahsas',
  'Tir',
  'Yekatit',
  'Megabit',
  'Miaza',
  'Ginbot',
  'Sene',
  'Hamle',
  'Nehasse',
  'Pagume',
] as const

export const ETHIOPIAN_MONTH_NAMES_AMHARIC = [
  'መስከረም',
  'ትክምት',
  'ህዳር',
  'ታህሳስ',
  'ጥር',
  'የካቲት',
  'መጋቢት',
  'ሚያዝያ',
  'ግንቦት',
  'ሰኔ',
  'ሃምሌ',
  'ነሐሴ',
  'ጳጉሜን',
] as const

const ETHIOPIAN_EPOCH_JDN = 1724221
export const APP_TIME_ZONE = 'Africa/Addis_Ababa'
const TIME_ZONE = APP_TIME_ZONE

function gregorianToJdn(year: number, month: number, day: number) {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045
}

function jdnToGregorian(jdn: number) {
  const a = jdn + 32044
  const b = Math.floor((4 * a + 3) / 146097)
  const c = a - Math.floor((146097 * b) / 4)
  const d = Math.floor((4 * c + 3) / 1461)
  const e = c - Math.floor((1461 * d) / 4)
  const m = Math.floor((5 * e + 2) / 153)
  return {
    year: 100 * b + d - 4800 + Math.floor(m / 10),
    month: m + 3 - 12 * Math.floor(m / 10),
    day: e - Math.floor((153 * m + 2) / 5) + 1,
  }
}

function ethiopianToJdn(year: number, month: number, day: number) {
  return ETHIOPIAN_EPOCH_JDN + 365 * (year - 1) + Math.floor(year / 4) + 30 * (month - 1) + day - 1
}

export function isEthiopianLeapYear(year: number) {
  return (year + 1) % 4 === 0
}

export function ethiopianMonthLength(year: number, month: number) {
  if (month < 1 || month > 13) return 0
  if (month === 13) return isEthiopianLeapYear(year) ? 6 : 5
  return 30
}

export function gregorianIsoToEthiopian(iso: string): EthiopianDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const jdn = gregorianToJdn(Number(match[1]), Number(match[2]), Number(match[3]))
  let year = Math.floor((jdn - ETHIOPIAN_EPOCH_JDN) / 365.2425) + 1
  while (ethiopianToJdn(year, 1, 1) > jdn) year -= 1
  while (ethiopianToJdn(year + 1, 1, 1) <= jdn) year += 1
  const dayOfYear = jdn - ethiopianToJdn(year, 1, 1)
  return {
    year,
    month: Math.floor(dayOfYear / 30) + 1,
    day: dayOfYear % 30 + 1,
  }
}

export function ethiopianToGregorianIso(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || year < 1 || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (month < 1 || month > 13 || day < 1 || day > ethiopianMonthLength(year, month)) return null
  const { year: gy, month: gm, day: gd } = jdnToGregorian(ethiopianToJdn(year, month, day))
  return `${gy}-${String(gm).padStart(2, '0')}-${String(gd).padStart(2, '0')}`
}

export function formatEthiopianDate(iso: string, options: { withYear?: boolean; language?: CalendarLanguage } = {}) {
  const ethiopian = gregorianIsoToEthiopian(iso)
  if (!ethiopian) return iso
  const names = options.language === 'am' ? ETHIOPIAN_MONTH_NAMES_AMHARIC : ETHIOPIAN_MONTH_NAMES
  const month = names[ethiopian.month - 1] ?? names[12]
  return options.withYear === false
    ? `${ethiopian.day} ${month}`
    : `${ethiopian.day} ${month} ${ethiopian.year}`
}

export function getTodayIso(timeZone: string = TIME_ZONE) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date())
    const year = parts.find((part) => part.type === 'year')?.value
    const month = parts.find((part) => part.type === 'month')?.value
    const day = parts.find((part) => part.type === 'day')?.value
    if (year && month && day) return `${year}-${month}-${day}`
  } catch {
    // Fall back to the host's local date if the time zone is unavailable.
  }
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
