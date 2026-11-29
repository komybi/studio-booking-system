import { getDb } from '@/lib/db'
import {
  allBookingColumns,
  appRoleLabel,
  appRoles,
  defaultBookingColumnsForRole,
  defaultFunctionalitiesForRole,
  defaultManagementPermissionsForRole,
  defaultPermissionsForRole,
  hasManagementAccess,
  isSuperAdmin,
  normalizeAppRole,
  normalizeBookingColumns,
  normalizeFunctionalities,
  normalizeManagementPermissions,
  normalizePermissions,
  roleKey,
  type AccessPermission,
  type BookingColumn,
  type FunctionalityPermission,
  type ManagementPermission,
  type RoleDefinition,
} from '@/lib/userRoles'

export type Db = Awaited<ReturnType<typeof getDb>>

export async function getRoleDefinitions(db: Db): Promise<RoleDefinition[]> {
  const defaults: RoleDefinition[] = appRoles.map((role) => ({
    key: role.value,
    name: role.label,
    permissions: [...role.permissions] as AccessPermission[],
    functionalities: [...role.functionalities] as FunctionalityPermission[],
    bookingColumns: [...role.bookingColumns] as BookingColumn[],
    managementPermissions: [...role.managementPermissions] as ManagementPermission[],
    builtIn: true,
  }))
  const [customRoles, overrides] = await Promise.all([
    db.collection('roles').find({}).sort({ name: 1 }).toArray(),
    db.collection('role_settings').find({}).toArray(),
  ])
  const overrideMap = new Map(overrides.map((item) => [roleKey(item.key), item]))
  const customs: RoleDefinition[] = customRoles.map((role) => {
    const key = roleKey(role.key)
    const override = overrideMap.get(key)
    return {
      key,
      name: String(role.name ?? ''),
      permissions: override?.permissions !== undefined ? normalizePermissions(override.permissions) : normalizePermissions(role.permissions),
      functionalities: override?.functionalities !== undefined ? normalizeFunctionalities(override.functionalities) : normalizeFunctionalities(role.functionalities),
      bookingColumns: override?.bookingColumns !== undefined ? normalizeBookingColumns(override.bookingColumns) : normalizeBookingColumns(role.bookingColumns),
      managementPermissions: override?.managementPermissions !== undefined ? normalizeManagementPermissions(override.managementPermissions) : normalizeManagementPermissions(role.managementPermissions),
      builtIn: false,
    }
  })
  return [...defaults, ...customs].map((role) => {
    // Super Admin always keeps full workspace and management access.
    if (isSuperAdmin(role.key)) return { ...role, permissions: defaultPermissionsForRole(role.key), functionalities: defaultFunctionalitiesForRole(role.key), bookingColumns: defaultBookingColumnsForRole(role.key), managementPermissions: defaultManagementPermissionsForRole(role.key) }
    const override = overrideMap.get(role.key)
    if (!override) return role
    return {
      ...role,
      permissions: override.permissions !== undefined ? normalizePermissions(override.permissions) : role.permissions,
      functionalities: override.functionalities !== undefined ? normalizeFunctionalities(override.functionalities) : role.functionalities,
      bookingColumns: override.bookingColumns !== undefined ? normalizeBookingColumns(override.bookingColumns) : role.bookingColumns,
    }
  })
}

export async function getEffectivePermissions(db: Db, role: unknown): Promise<AccessPermission[]> {
  const key = normalizeAppRole(role)
  const roles = await getRoleDefinitions(db)
  return roles.find((item) => item.key === key)?.permissions ?? []
}

export async function getEffectiveFunctionalities(db: Db, role: unknown): Promise<FunctionalityPermission[]> {
  const key = normalizeAppRole(role)
  const roles = await getRoleDefinitions(db)
  return roles.find((item) => item.key === key)?.functionalities ?? defaultFunctionalitiesForRole(key)
}

export async function getEffectiveBookingColumns(db: Db, role: unknown): Promise<BookingColumn[]> {
  const key = normalizeAppRole(role)
  const roles = await getRoleDefinitions(db)
  return roles.find((item) => item.key === key)?.bookingColumns ?? (key === 'viewer' ? [...allBookingColumns] : defaultBookingColumnsForRole(key))
}

export async function getEffectiveManagementPermissions(db: Db, role: unknown): Promise<ManagementPermission[]> {
  const key = normalizeAppRole(role)
  const roles = await getRoleDefinitions(db)
  return roles.find((item) => item.key === key)?.managementPermissions ?? []
}

export async function userHasManagementAccess(db: Db, user: unknown): Promise<boolean> {
  if (!user || typeof user !== 'object') return false
  const role = (user as { role?: unknown }).role
  return hasManagementAccess(role, await getEffectiveManagementPermissions(db, role))
}

export async function isKnownRole(db: Db, role: unknown): Promise<boolean> {
  const key = normalizeAppRole(role)
  if (!key) return false
  return (await getRoleDefinitions(db)).some((item) => item.key === key)
}

export async function roleDisplayLabel(db: Db, role: unknown): Promise<string> {
  return appRoleLabel(role, await getRoleDefinitions(db))
}
