import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getDb } from '@/lib/db'
import { getRoleDefinitions, userHasManagementAccess } from '@/lib/roleAccess'
import { allBookingColumns, appRoles, isSuperAdmin, normalizeAppRole, normalizeBookingColumns, normalizeFunctionalities, normalizeManagementPermissions, permissionsWithManagementOverview, roleKey } from '@/lib/userRoles'

const json = (message: string, status = 400) => NextResponse.json({ message }, { status })

async function requireAdmin() {
  const token = (await cookies()).get('studioflow_session')?.value
  if (!token) return { error: json('Login required', 401) }
  const db = await getDb()
  const session = await db.collection('sessions').findOne({ token, expiresAt: { $gt: new Date() } })
  if (!session) return { error: json('Login required', 401) }
  const user = await db.collection('users').findOne({ _id: session.userId })
  if (!user || !(await userHasManagementAccess(db, user))) return { error: json('Super Admin or Admin access required', 403) }
  return { db, user }
}

export async function GET() {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    return NextResponse.json({ roles: await getRoleDefinitions(auth.db!) })
  } catch (error) {
    console.error('[v0] Role list request failed', error)
    return json('Unable to load roles.', 500)
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    const db = auth.db!
    const body = await request.json().catch(() => ({}))
    const name = String(body.name ?? '').trim()
    const requestedKey = roleKey(name)
    const key = requestedKey === 'admin' ? 'admin_management' : requestedKey
    const managementPermissions = normalizeManagementPermissions(body.managementPermissions)
    const permissions = permissionsWithManagementOverview(body.permissions, managementPermissions)
    const functionalities = normalizeFunctionalities(body.functionalities)
    const bookingColumns = body.bookingColumns === undefined ? [...allBookingColumns] : normalizeBookingColumns(body.bookingColumns)
    if (key.length < 2 || key.length > 40) return json('Enter a role name with 2–40 characters.')
    if (appRoles.some((role) => role.value === key)) return json('That role already exists.')
    if (normalizeAppRole(key) !== key) return json('That role name is reserved.')
    if (await db.collection('roles').findOne({ key })) return json('That role already exists.')
    await db.collection('roles').insertOne({ key, name, permissions, managementPermissions, functionalities, bookingColumns, createdAt: new Date() })
    const roles = await getRoleDefinitions(db)
    return NextResponse.json({ ok: true, role: roles.find((role) => role.key === key) })
  } catch (error) {
    console.error('[v0] Role creation failed', error)
    return json('Unable to create role.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    const db = auth.db!
    const body = await request.json().catch(() => ({}))
    const key = roleKey(body.key)
    const managementPermissions = normalizeManagementPermissions(body.managementPermissions)
    const permissions = permissionsWithManagementOverview(body.permissions, managementPermissions)
    const functionalities = normalizeFunctionalities(body.functionalities)
    const bookingColumns = body.bookingColumns === undefined ? [...allBookingColumns] : normalizeBookingColumns(body.bookingColumns)
    if (!key) return json('A role is required.')
    if (!isSuperAdmin(auth.user?.role) && (key === 'admin' || key === 'operations_admin' || key === 'admin_management')) return json('Only a Super Admin can change Super Admin or Admin access.', 403)
    const roles = await getRoleDefinitions(db)
    const role = roles.find((item) => item.key === key)
    if (!role) return json('Role not found.', 404)
    await db.collection('role_settings').updateOne({ key }, { $set: { key, permissions, managementPermissions, functionalities, bookingColumns } }, { upsert: true })
    const updated = (await getRoleDefinitions(db)).find((item) => item.key === key)
    return NextResponse.json({ ok: true, role: updated })
  } catch (error) {
    console.error('[v0] Role update failed', error)
    return json('Unable to update role.', 500)
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAdmin()
    if (auth.error) return auth.error
    const db = auth.db!
    const body = await request.json().catch(() => ({}))
    const key = roleKey(body.key)
    if (!key) return json('A role is required.')
    if (appRoles.some((role) => role.value === key)) return json('Built-in roles cannot be deleted.')
    const inUse = await db.collection('users').countDocuments({ role: key })
    if (inUse > 0) return json('This role is assigned to one or more users.', 409)
    await db.collection('roles').deleteOne({ key })
    await db.collection('role_settings').deleteOne({ key })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[v0] Role deletion failed', error)
    return json('Unable to delete role.', 500)
  }
}
