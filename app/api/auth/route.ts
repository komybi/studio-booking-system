import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createHash, randomBytes, randomUUID } from 'crypto'
import nodemailer from 'nodemailer'
import { getDb } from '@/lib/db'
import { defaultDepartments, departmentKey, normalizeDepartmentName } from '@/lib/departments'
import { getMailFrom } from '@/lib/mail'
import { createSession, rolePayload, setSessionCookie } from '@/lib/authSession'
import { normalizeEthiopianPhone } from '@/lib/phone'
import { getRoleDefinitions, isKnownRole, userHasManagementAccess } from '@/lib/roleAccess'
import { verifyTurnstile } from '@/lib/turnstile'
import { appRoleLabel, isSuperAdmin, normalizeAppRole } from '@/lib/userRoles'

const hash = (value: string, salt: string) => createHash('sha256').update(`${salt}:${value}`).digest('hex')
const json = (message: string, status = 400) => NextResponse.json({ message }, { status })
const smtpConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD && process.env.MAIL_FROM)

async function isKnownDepartment(db: Awaited<ReturnType<typeof getDb>>, value: string) {
  const department = normalizeDepartmentName(value)
  const key = departmentKey(department)
  if (!key) return false
  if (await db.collection('department_deletions').findOne({ key })) return false
  if (defaultDepartments.some((item) => departmentKey(item) === key)) return true
  if (await db.collection('departments').findOne({ key })) return true
  const [bookings, users] = await Promise.all([
    db.collection('bookings').find({}, { projection: { department: 1 } }).toArray(),
    db.collection('users').find({}, { projection: { department: 1 } }).toArray(),
  ])
  return [...bookings, ...users].some((item) => departmentKey(normalizeDepartmentName(item.department)) === key)
}

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies()
    const db = await getDb()
    const sessions = db.collection('sessions')
    const users = db.collection('users')
    if (new URL(request.url).searchParams.get('resource') === 'bootstrap') {
      return NextResponse.json({ canInitialize: await users.countDocuments() === 0 })
    }
    if (new URL(request.url).searchParams.get('resource') === 'me') {
      const token = cookieStore.get('studioflow_session')?.value
      const session = token ? await sessions.findOne({ token, expiresAt: { $gt: new Date() } }) : null
      const me = session ? await users.findOne({ _id: session.userId }) : null
      if (!me) return NextResponse.json({ user: null })
      const payload = await rolePayload(db, me.role)
      return NextResponse.json({ user: { username: me.username, name: me.name, email: me.email ?? '', department: me.department ?? '', phoneNumber: me.phoneNumber ?? '', ...payload } })
    }
    const token = cookieStore.get('studioflow_session')?.value
    const session = token ? await sessions.findOne({ token, expiresAt: { $gt: new Date() } }) : null
    const currentUser = session ? await users.findOne({ _id: session.userId }) : null
    if (!currentUser || !(await userHasManagementAccess(db, currentUser))) return json('Super Admin or Admin access required', 403)
    const roles = await getRoleDefinitions(db)
    const userFilter = isSuperAdmin(currentUser.role) ? {} : { role: { $nin: ['admin', 'super_admin', 'superadmin'] } }
    const registeredUsers = await users.find(userFilter, { projection: { username: 1, email: 1, name: 1, role: 1, department: 1, phoneNumber: 1, createdAt: 1 } }).sort({ createdAt: -1 }).toArray()
    return NextResponse.json({ users: registeredUsers.map((item) => ({ username: item.username, email: item.email ?? '', name: item.name, role: item.role, roleLabel: appRoleLabel(item.role, roles), department: item.department ?? '', phoneNumber: item.phoneNumber ?? '', status: 'Active' })) })
  } catch (error) {
    console.error('[v0] User list request failed', error)
    return json('Unable to load registered users.', 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const body = await request.json()
    const db = await getDb()
    const token = (await cookies()).get('studioflow_session')?.value
    const session = token ? await db.collection('sessions').findOne({ token, expiresAt: { $gt: new Date() } }) : null
    const currentUser = session ? await db.collection('users').findOne({ _id: session.userId }) : null
    if (!currentUser || !(await userHasManagementAccess(db, currentUser))) return json('Super Admin or Admin access required', 403)
    const username = String(body.username ?? '').trim().toLowerCase()
    const name = String(body.name ?? '').trim()
    const email = String(body.email ?? '').trim().toLowerCase()
    const role = String(body.role ?? '')
    const department = normalizeDepartmentName(body.department)
    const phoneNumber = normalizeEthiopianPhone(String(body.phoneNumber ?? '').trim())
    const roleKey = normalizeAppRole(role)
    if (!username || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !(await isKnownRole(db, roleKey))) {
      return json('Enter a valid name, email, and account role.')
    }
    if (!phoneNumber) return json('Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678.')
    if (roleKey === 'department_head' && !department) return json('Select the department for this Department Head.')
    if (isSuperAdmin(currentUser.role)) {
      if (roleKey !== 'admin' && username === currentUser.username) return json('You cannot remove your own Super Admin access.', 400)
    } else {
      if (roleKey === 'admin' || (username === currentUser.username && roleKey !== normalizeAppRole(currentUser.role))) {
        return json('Only a Super Admin can manage Super Admin accounts or change an Admin role.', 403)
      }
      const target = await db.collection('users').findOne({ username })
      if (!target) return json('User not found.', 404)
      if (isSuperAdmin(target.role)) return json('Only a Super Admin can manage Super Admin accounts.', 403)
    }
    const result = await db.collection('users').updateOne({ username }, { $set: { name, email, role: roleKey, department, phoneNumber } })
    if (!result.matchedCount) return json('User not found.', 404)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[v0] User update failed', error)
    return json('Unable to update user.', 500)
  }
}

export async function DELETE(request: Request) {
  try {
    const body = await request.json()
    const db = await getDb()
    const token = (await cookies()).get('studioflow_session')?.value
    const session = token ? await db.collection('sessions').findOne({ token, expiresAt: { $gt: new Date() } }) : null
    const currentUser = session ? await db.collection('users').findOne({ _id: session.userId }) : null
    if (!currentUser || !(await userHasManagementAccess(db, currentUser))) return json('Super Admin or Admin access required', 403)
    const username = String(body.username ?? '').trim().toLowerCase()
    if (!username) return json('A username is required.')
    if (username === currentUser.username) return json('You cannot delete your own account.', 400)
    if (!isSuperAdmin(currentUser.role)) {
      const target = await db.collection('users').findOne({ username })
      if (!target) return json('User not found.', 404)
      if (isSuperAdmin(target.role)) return json('Only a Super Admin can delete a Super Admin account.', 403)
    }
    await db.collection('users').deleteOne({ username })
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('[v0] User deletion failed', error)
    return json('Unable to delete user.', 500)
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json()
  const action = body.action as string
  const db = await getDb()
  const users = db.collection('users')
  const sessions = db.collection('sessions')

  if (action === 'login') {
    const captcha = await verifyTurnstile(body.captchaToken, request)
    if (!captcha.ok) return json(captcha.error ?? 'Verification failed.', captcha.status ?? 403)
    const identifier = String(body.username ?? '').trim().toLowerCase()
    const password = String(body.password ?? '')
    const user = await users.findOne({ $or: [{ username: identifier }, { email: identifier }] })
    if (!user || user.passwordHash !== hash(password, user.salt)) return json('Invalid username/email or password', 401)
    const token = await createSession(db, user._id)
    const payload = await rolePayload(db, user.role)
    const response = NextResponse.json({ user: { username: user.username, name: user.name, email: user.email ?? '', department: user.department ?? '', phoneNumber: user.phoneNumber ?? '', ...payload } })
    setSessionCookie(response, token, request)
    return response
  }

  if (action === 'logout') {
    const cookieStore = await cookies()
    const token = cookieStore.get('studioflow_session')?.value
    if (token) await sessions.deleteOne({ token })
    const response = NextResponse.json({ ok: true })
    response.cookies.delete('studioflow_session')
    return response
  }

  if (action === 'register') {
    const username = String(body.username ?? '').trim().toLowerCase()
    const email = String(body.email ?? '').trim().toLowerCase()
    const name = String(body.name ?? username).trim()
    const requestedRole = normalizeAppRole(body.role)
    if (!(await isKnownRole(db, requestedRole))) return json('Choose a role from the list.')
    const department = normalizeDepartmentName(body.department)
    const phoneNumber = normalizeEthiopianPhone(String(body.phoneNumber ?? '').trim())
    const cookieStore = await cookies()
    const token = cookieStore.get('studioflow_session')?.value
    const session = token ? await sessions.findOne({ token, expiresAt: { $gt: new Date() } }) : null
    const sessionUser = session ? await users.findOne({ _id: session.userId }) : null
    const managementAdmin = Boolean(sessionUser && await userHasManagementAccess(db, sessionUser))
    const isFirstSuperAdmin = !sessionUser && requestedRole === 'admin' && await users.countDocuments() === 0
    if (!managementAdmin && !isFirstSuperAdmin) return json('Only a Super Admin or Admin can create accounts. Initial Super Admin setup is only available before the first account is created.', 403)
    if (sessionUser && !isSuperAdmin(sessionUser.role) && requestedRole === 'admin') return json('Only a Super Admin can create a Super Admin account.', 403)
    const captcha = await verifyTurnstile(body.captchaToken, request)
    if (!captcha.ok) return json(captcha.error ?? 'Verification failed.', captcha.status ?? 403)
    if (username.length < 3) return json('Username must be 3+ characters')
    if (!email.includes('@')) return json('A valid email is required')
    if (!phoneNumber) return json('Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678.')
    if (requestedRole === 'department_head') {
      if (!department) return json('Select the department for this Department Head.')
      if (!await isKnownDepartment(db, department)) return json('Choose a department from the list.')
    }
    if (await users.findOne({ username })) return json('Username already exists', 409)
    if (await users.findOne({ email })) return json('Email already exists', 409)
const suppliedPassword = String(body.password ?? '')
  const temporaryPassword = suppliedPassword.length >= 8 ? suppliedPassword : `Studio-${randomBytes(4).toString('hex')}`
  const salt = randomUUID()
  await users.insertOne({ username, email, name, role: requestedRole, department, phoneNumber, salt, passwordHash: hash(temporaryPassword, salt), mustChangePassword: suppliedPassword.length < 8, createdAt: new Date() })
    let emailSent = false
    let emailError = ''
    if (smtpConfigured()) {
      const transporter = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } })
      try {
        await transporter.sendMail({
          from: getMailFrom(),
          to: email,
          subject: 'Your Studio Booking System account',
          text: `Hello ${name},\n\nAn administrator created your Studio Booking System account.\n\nUsername: ${username}\nPassword: ${temporaryPassword}\n\nPlease sign in and change your password after your first login.`,
          html: `<p>Hello ${name},</p><p>An administrator created your Studio Booking System account.</p><p><strong>Username:</strong> ${username}<br><strong>Password:</strong> ${temporaryPassword}</p><p>Please sign in and change your password after your first login.</p>`,
        })
        emailSent = true
      } catch (error) {
        console.error('[v0] New user email failed', error)
        emailError = error instanceof Error ? error.message : 'SMTP delivery failed'
      }
    }
    return NextResponse.json({ ok: true, emailSent, ...(emailError ? { emailError } : {}), ...(!emailSent && suppliedPassword.length < 8 ? { temporaryPassword } : {}) })
  }

  if (action === 'admin-reset-password') {
    const cookieStore = await cookies()
    const token = cookieStore.get('studioflow_session')?.value
    const session = token ? await sessions.findOne({ token, expiresAt: { $gt: new Date() } }) : null
    const admin = session ? await users.findOne({ _id: session.userId }) : null
    if (!admin || !(await userHasManagementAccess(db, admin))) return json('Super Admin or Admin access required', 403)
    const username = String(body.username ?? '').trim().toLowerCase()
    if (!username) return json('A username is required.')
    if (username === admin.username) return json('Use the profile password option to change your own password.', 400)
    const target = await users.findOne({ username })
    if (!target) return json('User not found.', 404)
    if (!isSuperAdmin(admin.role) && isSuperAdmin(target.role)) return json('Only a Super Admin can reset a Super Admin password.', 403)
    const suppliedPassword = String(body.password ?? '')
    if (suppliedPassword && suppliedPassword.length < 8) return json('Temporary password must be 8+ characters')
    const temporaryPassword = suppliedPassword || `Studio-${randomBytes(6).toString('hex')}`
    const salt = randomUUID()
    await users.updateOne({ _id: target._id }, { $set: { salt, passwordHash: hash(temporaryPassword, salt), mustChangePassword: true } })
    const targetSessions = await sessions.find({ userId: target._id }, { projection: { token: 1 } }).toArray()
    await Promise.all(targetSessions.map((item) => sessions.deleteOne({ token: item.token })))
    let emailSent = false
    let emailError = ''
    if (smtpConfigured() && typeof target.email === 'string') {
      const transporter = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: Number(process.env.SMTP_PORT) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } })
      try {
        await transporter.sendMail({
          from: getMailFrom(),
          to: target.email,
          subject: 'Your Studio Booking System password was reset',
          text: `Hello ${target.name},\n\nAn administrator reset your Studio Booking System password.\n\nUsername: ${username}\nTemporary password: ${temporaryPassword}\n\nPlease sign in and change your password.`,
          html: `<p>Hello ${target.name},</p><p>An administrator reset your Studio Booking System password.</p><p><strong>Username:</strong> ${username}<br><strong>Temporary password:</strong> ${temporaryPassword}</p><p>Please sign in and change your password.</p>`,
        })
        emailSent = true
      } catch (error) {
        console.error('[v0] Password reset email failed', error)
        emailError = error instanceof Error ? error.message : 'SMTP delivery failed'
      }
    }
    return NextResponse.json({ ok: true, emailSent, ...(emailError ? { emailError } : {}), ...(!emailSent ? { temporaryPassword } : {}) })
  }

  if (action === 'change-password') {
    const cookieStore = await cookies()
    const token = cookieStore.get('studioflow_session')?.value
    const session = token ? await sessions.findOne({ token, expiresAt: { $gt: new Date() } }) : null
    if (!session) return json('Login required', 401)
    const password = String(body.password ?? '')
    if (password.length < 8) return json('Password must be 8+ characters')
    const salt = randomUUID()
    await users.updateOne({ _id: session.userId }, { $set: { salt, passwordHash: hash(password, salt), mustChangePassword: false } })
    return NextResponse.json({ ok: true })
  }
    return json('Unknown action')
  } catch (error) {
    console.error('[v0] Auth request failed', error)
    return json('Unable to complete the request. Check the database connection and try again.', 500)
  }
}
