export const appRoles = [
  { value: 'admin', label: 'Admin', permissions: ['overview', 'bookings', 'guests', 'calendar', 'reports'] },
  { value: 'studio_admin', label: 'Studio Admin', permissions: ['overview', 'bookings', 'guests', 'calendar', 'reports'] },
  { value: 'department_head', label: 'Department Head', permissions: ['overview', 'bookings', 'calendar'] },
  { value: 'principal', label: 'Principal', permissions: ['overview', 'bookings', 'calendar'] },
  { value: 'viewer', label: 'Studio User (Viewer)', permissions: ['bookings'] },
] as const

export type BuiltInRole = (typeof appRoles)[number]['value']
export type AppRole = BuiltInRole | (string & {})

export const dashboardPermissions = [
  { value: 'overview', label: 'View overview' },
  { value: 'bookings', label: 'View bookings' },
  { value: 'guests', label: 'View guest list' },
  { value: 'calendar', label: 'View calendar' },
  { value: 'reports', label: 'View reports' },
] as const

export type AccessPermission = (typeof dashboardPermissions)[number]['value']

export type RoleDefinition = {
  key: string
  name: string
  permissions: AccessPermission[]
  builtIn: boolean
}

export function roleKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
}

export function normalizeAppRole(role: unknown): AppRole {
  const normalized = roleKey(role)
  if (!normalized) return 'viewer'
  if (normalized === 'admin') return 'admin'
  if (normalized === 'studio_admin' || normalized === 'studios_admin') return 'studio_admin'
  if (normalized === 'department_head' || normalized === 'department_team_leaders_and_supervisors') return 'department_head'
  if (normalized === 'principal' || normalized === 'principals') return 'principal'
  if (normalized === 'viewer' || normalized === 'user' || normalized === 'guest_viewer' || normalized === 'guest_list_viewer') return 'viewer'
  return normalized
}

export function appRoleLabel(role: unknown, roles: RoleDefinition[] = []): string {
  const normalized = normalizeAppRole(role)
  const custom = roles.find((item) => item.key === normalized)
  if (custom) return custom.name
  const canonical = appRoles.find((item) => item.value === normalized)
  if (canonical) return canonical.label
  const raw = String(role ?? '').trim()
  return raw || 'Studio User (Viewer)'
}

export function normalizePermissions(value: unknown): AccessPermission[] {
  if (!Array.isArray(value)) return []
  return dashboardPermissions
    .filter((permission) => value.includes(permission.value))
    .map((permission) => permission.value)
}

export function defaultPermissionsForRole(role: unknown): AccessPermission[] {
  const normalized = normalizeAppRole(role)
  const builtIn = appRoles.find((item) => item.value === normalized)
  if (builtIn) return [...builtIn.permissions] as AccessPermission[]
  return []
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
  if (isSystemAdmin(role)) return true
  return normalizePermissions(permissions).includes('bookings')
}

export function canViewCalendar(role: unknown, permissions?: unknown): boolean {
  return canAccessSection(role, permissions, 'calendar')
}

export function canAccessSection(role: unknown, permissions: unknown, section: AccessPermission): boolean {
  if (isSystemAdmin(role) || isStudioAdmin(role)) return true
  return normalizePermissions(permissions).includes(section)
}
