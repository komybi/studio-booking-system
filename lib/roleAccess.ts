import { getDb } from '@/lib/db'
import { appRoleLabel, appRoles, normalizeAppRole, normalizePermissions, roleKey, type AccessPermission, type RoleDefinition } from '@/lib/userRoles'

type Db = Awaited<ReturnType<typeof getDb>>

export async function getRoleDefinitions(db: Db): Promise<RoleDefinition[]> {
  const defaults: RoleDefinition[] = appRoles.map((role) => ({
    key: role.value,
    name: role.label,
    permissions: [...role.permissions] as AccessPermission[],
    builtIn: true,
  }))
  const [customRoles, overrides] = await Promise.all([
    db.collection('roles').find({}).sort({ name: 1 }).toArray(),
    db.collection('role_settings').find({}).toArray(),
  ])
  const overrideMap = new Map(overrides.map((item) => [roleKey(item.key), normalizePermissions(item.permissions)]))
  const customs: RoleDefinition[] = customRoles.map((role) => ({
    key: roleKey(role.key),
    name: String(role.name ?? ''),
    permissions: overrideMap.get(roleKey(role.key)) ?? normalizePermissions(role.permissions),
    builtIn: false,
  }))
  return [...defaults, ...customs].map((role) => ({
    ...role,
    permissions: overrideMap.get(role.key) ?? role.permissions,
  }))
}

export async function getEffectivePermissions(db: Db, role: unknown): Promise<AccessPermission[]> {
  const key = normalizeAppRole(role)
  const roles = await getRoleDefinitions(db)
  return roles.find((item) => item.key === key)?.permissions ?? []
}

export async function isKnownRole(db: Db, role: unknown): Promise<boolean> {
  const key = normalizeAppRole(role)
  if (!key) return false
  return (await getRoleDefinitions(db)).some((item) => item.key === key)
}

export async function roleDisplayLabel(db: Db, role: unknown): Promise<string> {
  return appRoleLabel(role, await getRoleDefinitions(db))
}
