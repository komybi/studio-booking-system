import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getDb } from '@/lib/db'
import { defaultLanguages, languageKey, normalizeLanguageName } from '@/lib/languages'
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
    const [savedLanguages, bookings, deletedLanguages] = await Promise.all([
      db.collection('languages').find({}, { projection: { name: 1 } }).sort({ name: 1 }).toArray(),
      db.collection('bookings').find({}, { projection: { language: 1 } }).toArray(),
      db.collection('language_deletions').find({}, { projection: { key: 1 } }).toArray(),
    ])
    const deletedKeys = new Set(deletedLanguages.map((item) => item.key))
    const languages = new Map<string, string>()
    const languageNames = [
      ...defaultLanguages,
      ...savedLanguages.map((item) => item.name),
      ...bookings.map((item) => item.language),
    ]
    for (const name of languageNames) {
      const normalized = normalizeLanguageName(name)
      const key = languageKey(normalized)
      if (key && !deletedKeys.has(key) && !languages.has(key)) languages.set(key, normalized)
    }
    return NextResponse.json({ languages: [...languages.values()].sort((left, right) => left.localeCompare(right)) })
  } catch (error) {
    console.error('[languages] Unable to load languages', error)
    return NextResponse.json({ message: 'Unable to load languages.' }, { status: 500 })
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
    const name = normalizeLanguageName(body?.name)
    if (!name || name.length > 80) {
      return NextResponse.json({ message: 'Enter a language name between 1 and 80 characters.' }, { status: 400 })
    }

    const languages = db.collection('languages')
    const deletions = db.collection('language_deletions')
    await languages.createIndex({ key: 1 }, { unique: true })
    await deletions.createIndex({ key: 1 }, { unique: true })
    const key = languageKey(name)
    const existing = await languages.findOne({ key })
    if (existing) return NextResponse.json({ message: 'That language already exists.' }, { status: 409 })

    try {
      await deletions.deleteOne({ key })
      await languages.insertOne({ name, key, createdBy: user.username, createdAt: new Date() })
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        return NextResponse.json({ message: 'That language already exists.' }, { status: 409 })
      }
      throw error
    }
    return NextResponse.json({ ok: true, language: name }, { status: 201 })
  } catch (error) {
    console.error('[languages] Unable to add language', error)
    return NextResponse.json({ message: 'Unable to add language.' }, { status: 500 })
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
    const name = normalizeLanguageName(body?.name)
    if (!name) return NextResponse.json({ message: 'Enter a language name.' }, { status: 400 })

    const key = languageKey(name)

    const languages = db.collection('languages')
    const deletions = db.collection('language_deletions')
    await deletions.createIndex({ key: 1 }, { unique: true })

    if (await deletions.findOne({ key })) {
      return NextResponse.json({ message: 'Language not found.' }, { status: 404 })
    }

    const [savedLanguage, bookings] = await Promise.all([
      languages.findOne({ key }),
      db.collection('bookings').find({}, { projection: { language: 1 } }).toArray(),
    ])
    const exists = Boolean(savedLanguage)
      || defaultLanguages.some((item) => languageKey(item) === key)
      || bookings.some((item) => languageKey(normalizeLanguageName(item.language)) === key)
    if (!exists) return NextResponse.json({ message: 'Language not found.' }, { status: 404 })

    const inUse = bookings.some((item) => languageKey(normalizeLanguageName(item.language)) === key)
    if (inUse) {
      return NextResponse.json({ message: 'This language is used by bookings and cannot be deleted.' }, { status: 409 })
    }

    await Promise.all([
      languages.deleteOne({ key }),
      deletions.updateOne(
        { key },
        { $set: { key, name, deletedBy: user.username, deletedAt: new Date() } },
        { upsert: true },
      ),
    ])
    return NextResponse.json({ ok: true, language: name })
  } catch (error) {
    console.error('[languages] Unable to delete language', error)
    return NextResponse.json({ message: 'Unable to delete language.' }, { status: 500 })
  }
}
