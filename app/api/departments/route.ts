import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getDb } from '@/lib/db'
import { defaultDepartments, departmentKey, normalizeDepartmentName } from '@/lib/departments'
import { userHasManagementAccess } from '@/lib/roleAccess'

async function getCurrentUser() {
  const token = (await cookies()).get('studioflow_session')?.value
  if (!token) return null

  const db = await getDb()
  const session = await db.collection('sessions').findOne({ token, expiresAt: { $gt: new Date() } })
  if (!session) return null
  return db.collection('users').findOne({ _id: session.userId })
}

export async function GET() {
  try {
    const user = await getCurrentUser()
    if (!user) return NextResponse.json({ message: 'Please log in first' }, { status: 401 })

    const db = await getDb()
    const [savedDepartments, bookings, users, deletedDepartments] = await Promise.all([
      db.collection('departments').find({}, { projection: { name: 1 } }).sort({ name: 1 }).toArray(),
      db.collection('bookings').find({}, { projection: { department: 1 } }).toArray(),
      db.collection('users').find({}, { projection: { department: 1 } }).toArray(),
      db.collection('department_deletions').find({}, { projection: { key: 1 } }).toArray(),
    ])
    const deletedKeys = new Set(deletedDepartments.map((item) => item.key))
    const departments = new Map<string, string>()
    const departmentNames = [
      ...defaultDepartments,
      ...savedDepartments.map((item) => item.name),
      ...bookings.map((item) => item.department),
      ...users.map((item) => item.department),
    ]
    for (const name of departmentNames) {
      const normalized = normalizeDepartmentName(name)
      const key = departmentKey(normalized)
      if (key && !deletedKeys.has(key) && !departments.has(key)) departments.set(key, normalized)
    }
    return NextResponse.json({ departments: [...departments.values()].sort((left, right) => left.localeCompare(right)) })
  } catch (error) {
    console.error('[departments] Unable to load departments', error)
    return NextResponse.json({ message: 'Unable to load departments.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    const db = await getDb()
    if (!user || !(await userHasManagementAccess(db, user))) {
      return NextResponse.json({ message: 'Super Admin or Admin access required' }, { status: user ? 403 : 401 })
    }

    const body = await request.json().catch(() => null)
    const name = normalizeDepartmentName(body?.name)
    if (!name || name.length > 80) {
      return NextResponse.json({ message: 'Enter a department name between 1 and 80 characters.' }, { status: 400 })
    }

    const departments = db.collection('departments')
    const deletions = db.collection('department_deletions')
    await departments.createIndex({ key: 1 }, { unique: true })
    await deletions.createIndex({ key: 1 }, { unique: true })
    const key = departmentKey(name)
    const existing = await departments.findOne({ key })
    if (existing) return NextResponse.json({ message: 'That department already exists.' }, { status: 409 })

    try {
      await deletions.deleteOne({ key })
      await departments.insertOne({ name, key, createdBy: user.username, createdAt: new Date() })
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        return NextResponse.json({ message: 'That department already exists.' }, { status: 409 })
      }
      throw error
    }
    return NextResponse.json({ ok: true, department: name }, { status: 201 })
  } catch (error) {
    console.error('[departments] Unable to add department', error)
    return NextResponse.json({ message: 'Unable to add department.' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getCurrentUser()
    const db = await getDb()
    if (!user || !(await userHasManagementAccess(db, user))) {
      return NextResponse.json({ message: 'Super Admin or Admin access required' }, { status: user ? 403 : 401 })
    }

    const body = await request.json().catch(() => null)
    const name = normalizeDepartmentName(body?.name)
    if (!name) return NextResponse.json({ message: 'Enter a department name.' }, { status: 400 })

    const key = departmentKey(name)

    const departments = db.collection('departments')
    const deletions = db.collection('department_deletions')
    await deletions.createIndex({ key: 1 }, { unique: true })

    if (await deletions.findOne({ key })) {
      return NextResponse.json({ message: 'Department not found.' }, { status: 404 })
    }

    const [savedDepartment, bookings, users] = await Promise.all([
      departments.findOne({ key }),
      db.collection('bookings').find({}, { projection: { department: 1 } }).toArray(),
      db.collection('users').find({}, { projection: { department: 1 } }).toArray(),
    ])
    const exists = Boolean(savedDepartment)
      || defaultDepartments.some((item) => departmentKey(item) === key)
      || [...bookings, ...users].some((item) => departmentKey(normalizeDepartmentName(item.department)) === key)
    if (!exists) return NextResponse.json({ message: 'Department not found.' }, { status: 404 })

    const inUse = [...bookings, ...users].some((item) => departmentKey(normalizeDepartmentName(item.department)) === key)
    if (inUse) {
      return NextResponse.json({ message: 'This department is used by bookings or users and cannot be deleted.' }, { status: 409 })
    }

    await Promise.all([
      departments.deleteOne({ key }),
      deletions.updateOne(
        { key },
        { $set: { key, name, deletedBy: user.username, deletedAt: new Date() } },
        { upsert: true },
      ),
    ])
    return NextResponse.json({ ok: true, department: name })
  } catch (error) {
    console.error('[departments] Unable to delete department', error)
    return NextResponse.json({ message: 'Unable to delete department.' }, { status: 500 })
  }
}
