export const productionTypes = [
  'Program and News',
  'Interview',
  'Live',
  'Talk show',
  'Spot',
  'Panel discussion',
  'Reels',
  'Zoom Meeting',
  'Anchor Training',
  'Other',
] as const

export function normalizeProductionType(value?: string) {
  return value === 'Live broadcast' ? 'Live' : value ?? ''
}
