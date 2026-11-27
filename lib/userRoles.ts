export const appRoles = [
  { value: 'admin', label: 'Admin' },
  { value: 'studio_admin', label: 'Studio Admin' },
  { value: 'department_head', label: 'Department Head' },
  { value: 'principal', label: 'Principal' },
  { value: 'guest_viewer', label: 'Guest List Viewer' },
  { value: 'viewer', label: 'Studio User (Viewer)' },
] as const

export type AppRole = (typeof appRoles)[number]['value']

export const accessPermissions = [
  { value: 'bookings', label: 'View bookings' },
  { value: 'guests', label: 'View guest list' },
  { value: 'calendar', label: 'View calendar' },
  { value: 'reports', label: 'View reports' },
] as const

export type AccessPermission = (typeof accessPermissions)[number]['value']

export function normalizeAppRole(role: unknown): AppRole {
  const normalized = String(role ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (normalized === 'admin' || (normalized.startsWith('admin') && normalized !== 'admin')) return 'admin'
  if (normalized === 'studio_admin') return 'studio_admin'
  if (normalized === 'department_head' || normalized === 'department_team_leaders_and_supervisors') return 'department_head'
  if (normalized === 'principal' || normalized === 'principals') return 'principal'
  if (normalized === 'guest_viewer' || normalized === 'guest_list_viewer' || normalized === 'guest') return 'guest_viewer'
  return 'viewer'
}

export function appRoleLabel(role: unknown): string {
  const raw = String(role ?? '').trim()
  const canonical = appRoles.find((item) => item.value === raw)
  if (canonical) return canonical.label
  if (raw.toLowerCase() === 'user') return 'Studio User (Viewer)'
  if (raw.toLowerCase().replace(/[\s-]+/g, '_') === 'department_team_leaders_and_supervisors') return 'Department Head'
  return raw || 'Studio User (Viewer)'
}

export function normalizePermissions(value: unknown): AccessPermission[] {
  if (!Array.isArray(value)) return []
  return accessPermissions
    .filter((permission) => value.includes(permission.value))
    .map((permission) => permission.value)
}

export function defaultPermissionsForRole(role: unknown): AccessPermission[] {
  const normalized = normalizeAppRole(role)
  if (normalized === 'admin' || normalized === 'studio_admin') return accessPermissions.map((permission) => permission.value)
  if (normalized === 'guest_viewer') return ['guests']
  if (normalized === 'principal') return ['bookings', 'calendar']
  if (normalized === 'department_head') return ['bookings', 'calendar']
  return ['bookings']
}

export function isSystemAdmin(role: unknown): boolean {
  return normalizeAppRole(role) === 'admin'
}

export function isStudioAdmin(role: unknown): boolean {
  return normalizeAppRole(role) === 'studio_admin'
}

export function canCreateBookingRequest(role: unknown): boolean {
  const normalized = normalizeAppRole(role)
  return normalized === 'studio_admin' || normalized === 'department_head'
}

export function canViewAllBookings(role: unknown, permissions?: unknown): boolean {
  const normalized = normalizeAppRole(role)
  if (normalized === 'admin' || normalized === 'studio_admin') return true
  const granted = normalizePermissions(permissions)
  return granted.includes('bookings') || granted.includes('calendar') || granted.includes('reports')
}

export function canViewCalendar(role: unknown, permissions?: unknown): boolean {
  const normalized = normalizeAppRole(role)
  if (normalized === 'studio_admin' || normalized === 'department_head' || normalized === 'principal') return true
  return normalizePermissions(permissions).includes('calendar')
}

export function canAccessSection(role: unknown, permissions: unknown, section: AccessPermission): boolean {
  const normalized = normalizeAppRole(role)
  if (normalized === 'admin' || normalized === 'studio_admin') return true
  if (normalizePermissions(permissions).includes(section)) return true
  if (normalized === 'guest_viewer') return section === 'guests'
  if (normalized === 'principal' || normalized === 'department_head') return section === 'bookings' || section === 'calendar'
  return section === 'bookings'
}
