import { createHash, randomBytes } from 'crypto'
import type { NextResponse } from 'next/server'
import type { Db } from '@/lib/roleAccess'
import { getEffectiveBookingColumns, getEffectiveFunctionalities, getEffectiveManagementPermissions, getEffectivePermissions, getRoleDefinitions } from '@/lib/roleAccess'
import { appRoleLabel, normalizeAppRole } from '@/lib/userRoles'

export function hashPassword(value: string, salt: string) {
  return createHash('sha256').update(`${salt}:${value}`).digest('hex')
}

export function hashResetToken(token: string) {
  return createHash('sha256').update(`password-reset:${token}`).digest('hex')
}

export function newToken() {
  return randomBytes(32).toString('hex')
}

export async function createSession(db: Db, userId: unknown) {
  const token = newToken()
  await db.collection('sessions').insertOne({ token, userId, expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7) })
  return token
}

export function setSessionCookie(response: NextResponse, token: string, request: Request) {
  const secure = new URL(request.url).protocol === 'https:'
  response.cookies.set('studioflow_session', token, { httpOnly: true, sameSite: 'lax', secure, maxAge: 60 * 60 * 24 * 7, path: '/' })
}

export async function rolePayload(db: Db, role: unknown) {
  const normalizedRole = normalizeAppRole(role)
  const [roles, permissions, functionalities, bookingColumns, managementPermissions] = await Promise.all([
    getRoleDefinitions(db),
    getEffectivePermissions(db, normalizedRole),
    getEffectiveFunctionalities(db, normalizedRole),
    getEffectiveBookingColumns(db, normalizedRole),
    getEffectiveManagementPermissions(db, normalizedRole),
  ])
  return {
    role: normalizedRole,
    roleLabel: appRoleLabel(role, roles),
    permissions,
    functionalities,
    bookingColumns,
    managementPermissions,
  }
}
