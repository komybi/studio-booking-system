export const bookingColumns = [
  { value: 'date', label: 'Reserved day / studio' },
  { value: 'time', label: 'Reserved time' },
  { value: 'title', label: 'Program' },
  { value: 'requester', label: 'Requester' },
  { value: 'department', label: 'Department' },
  { value: 'priority', label: 'Priority' },
  { value: 'urgencyReason', label: 'Urgency reason' },
  { value: 'guests', label: 'Guest details' },
  { value: 'presenter', label: 'Interviewer / contact' },
  { value: 'broadcastType', label: 'Production type' },
  { value: 'createdAt', label: 'Request created' },
  { value: 'status', label: 'Status' },
] as const

export const allBookingColumns = bookingColumns.map((column) => column.value)

export const functionalityPermissions = [
  { value: 'create_bookings', label: 'New booking' },
] as const

export const managementPermissions = [
  { value: 'user_management', label: 'User Management' },
  { value: 'roles', label: 'Roles' },
  { value: 'departments', label: 'Departments' },
  { value: 'system_log', label: 'System Log' },
] as const

const allManagementPermissions = managementPermissions.map((permission) => permission.value)

export const appRoles = [
  { value: 'admin', label: 'Super Admin', permissions: ['overview', 'bookings', 'guests', 'calendar', 'reports'], functionalities: ['create_bookings'], bookingColumns: [...allBookingColumns], managementPermissions: [...allManagementPermissions] },
  { value: 'studio_admin', label: 'Studio Admin', permissions: ['overview', 'bookings', 'guests', 'calendar', 'reports'], functionalities: ['create_bookings'], bookingColumns: [...allBookingColumns], managementPermissions: [] },
  { value: 'department_head', label: 'Department Head', permissions: ['overview', 'bookings', 'calendar'], functionalities: ['create_bookings'], bookingColumns: [...allBookingColumns], managementPermissions: [] },
  { value: 'principal', label: 'Principal', permissions: ['overview', 'bookings', 'calendar'], functionalities: [], bookingColumns: [...allBookingColumns], managementPermissions: [] },
  { value: 'viewer', label: 'Studio User (Viewer)', permissions: ['bookings'], functionalities: [], bookingColumns: [...allBookingColumns], managementPermissions: [] },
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
export type FunctionalityPermission = (typeof functionalityPermissions)[number]['value']
export type ManagementPermission = (typeof managementPermissions)[number]['value']
export type BookingColumn = (typeof bookingColumns)[number]['value']

export type RoleDefinition = {
  key: string
  name: string
  permissions: AccessPermission[]
  functionalities: FunctionalityPermission[]
  bookingColumns: BookingColumn[]
  managementPermissions: ManagementPermission[]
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
  if (normalized === 'admin' || normalized === 'super_admin' || normalized === 'superadmin') return 'admin'
  if (normalized === 'operations_admin' || normalized === 'operationsadmin' || normalized === 'operation_admin') return 'operations_admin'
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
  if (normalized === 'operations_admin') return 'Admin'
  const raw = String(role ?? '').trim()
  return raw || 'Studio User (Viewer)'
}

export function normalizePermissions(value: unknown): AccessPermission[] {
  if (!Array.isArray(value)) return []
  return dashboardPermissions
    .filter((permission) => value.includes(permission.value))
    .map((permission) => permission.value)
}

export function normalizeFunctionalities(value: unknown): FunctionalityPermission[] {
  if (!Array.isArray(value)) return []
  return functionalityPermissions
    .filter((permission) => value.includes(permission.value))
    .map((permission) => permission.value)
}

export function normalizeManagementPermissions(value: unknown): ManagementPermission[] {
  if (!Array.isArray(value)) return []
  return managementPermissions
    .filter((permission) => value.includes(permission.value))
    .map((permission) => permission.value)
}

export function normalizeBookingColumns(value: unknown, fallback: BookingColumn[] = [...allBookingColumns]): BookingColumn[] {
  if (value === undefined || value === null) return [...fallback]
  if (!Array.isArray(value)) return [...fallback]
  return bookingColumns
    .filter((column) => value.includes(column.value))
    .map((column) => column.value)
}

export function defaultPermissionsForRole(role: unknown): AccessPermission[] {
  const normalized = normalizeAppRole(role)
  const builtIn = appRoles.find((item) => item.value === normalized)
  if (builtIn) return [...builtIn.permissions] as AccessPermission[]
  return []
}

export function defaultFunctionalitiesForRole(role: unknown): FunctionalityPermission[] {
  const normalized = normalizeAppRole(role)
  const builtIn = appRoles.find((item) => item.value === normalized)
  return builtIn ? [...builtIn.functionalities] as FunctionalityPermission[] : []
}

export function defaultManagementPermissionsForRole(role: unknown): ManagementPermission[] {
  const normalized = normalizeAppRole(role)
  const builtIn = appRoles.find((item) => item.value === normalized)
  return builtIn ? [...builtIn.managementPermissions] as ManagementPermission[] : []
}

export function defaultBookingColumnsForRole(role: unknown): BookingColumn[] {
  const normalized = normalizeAppRole(role)
  const builtIn = appRoles.find((item) => item.value === normalized)
  return builtIn ? [...builtIn.bookingColumns] as BookingColumn[] : [...allBookingColumns]
}

export function isSuperAdmin(role: unknown): boolean {
  return normalizeAppRole(role) === 'admin'
}

export function isOperationsAdmin(role: unknown): boolean {
  return normalizeAppRole(role) === 'operations_admin'
}

export function isManagementAdmin(role: unknown): boolean {
  return isSuperAdmin(role) || isOperationsAdmin(role)
}

export function hasFullManagementAccess(managementPermissionsValue?: unknown): boolean {
  if (managementPermissionsValue === undefined) return false
  const permissions = normalizeManagementPermissions(managementPermissionsValue)
  return allManagementPermissions.every((permission) => permissions.includes(permission))
}

/** A custom role gets management access when all four management boxes are checked. */
export function hasManagementAccess(role: unknown, managementPermissionsValue?: unknown): boolean {
  return isManagementAdmin(role) || hasFullManagementAccess(managementPermissionsValue)
}

/** Management roles always include the dashboard Overview page. */
export function permissionsWithManagementOverview(permissions: unknown, managementPermissionsValue?: unknown): AccessPermission[] {
  const normalized = normalizePermissions(permissions)
  return hasFullManagementAccess(managementPermissionsValue) && !normalized.includes('overview') ? ['overview', ...normalized] : normalized
}

/** Kept for existing callers: the original Admin role is now the Super Admin role. */
export function isSystemAdmin(role: unknown): boolean {
  return isSuperAdmin(role)
}

export function isStudioAdmin(role: unknown): boolean {
  return normalizeAppRole(role) === 'studio_admin'
}

export function canCreateBookingRequest(role: unknown, functionalities?: unknown): boolean {
  if (isOperationsAdmin(role)) return false
  if (functionalities !== undefined) return normalizeFunctionalities(functionalities).includes('create_bookings')
  const normalized = normalizeAppRole(role)
  return normalized === 'admin' || normalized === 'studio_admin' || normalized === 'department_head'
}

export function canViewAllBookings(role: unknown, permissions?: unknown): boolean {
  if (isOperationsAdmin(role)) return false
  if (isSystemAdmin(role)) return true
  return normalizePermissions(permissions).includes('bookings')
}

export function canViewCalendar(role: unknown, permissions?: unknown): boolean {
  return canAccessSection(role, permissions, 'calendar')
}

export function canAccessSection(role: unknown, permissions: unknown, section: AccessPermission): boolean {
  if (isOperationsAdmin(role)) return false
  if (isSystemAdmin(role) || isStudioAdmin(role)) return true
  return normalizePermissions(permissions).includes(section)
}
