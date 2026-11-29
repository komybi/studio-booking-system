import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { normalizeStudioName } from '@/lib/bookingAvailability'
import { rolePayload } from '@/lib/authSession'
import { getDb } from '@/lib/db'
import { getTodayIso } from '@/lib/ethiopicCalendar'
import { canAccessSection, canViewAllBookings } from '@/lib/userRoles'

type ReportPeriod = 'daily' | 'weekly' | 'monthly'

function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

function toIso(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function reportRange(period: ReportPeriod, dateIso: string, monthKey: string) {
  if (period === 'daily') return { start: dateIso, end: dateIso }
  if (period === 'weekly') {
    const base = parseIsoDate(dateIso)!
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay())
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)
    return { start: toIso(start), end: toIso(end) }
  }
  const [year, month] = monthKey.split('-').map(Number)
  return { start: `${monthKey}-01`, end: toIso(new Date(year, month, 0)) }
}

export async function GET(request: Request) {
  const token = (await cookies()).get('studioflow_session')?.value
  if (!token) return NextResponse.json({ message: 'Login required' }, { status: 401 })

  const db = await getDb()
  const session = await db.collection('sessions').findOne({ token, expiresAt: { $gt: new Date() } })
  if (!session) return NextResponse.json({ message: 'Login required' }, { status: 401 })
  const user = await db.collection('users').findOne({ _id: session.userId })
  if (!user) return NextResponse.json({ message: 'Login required' }, { status: 401 })

  const payload = await rolePayload(db, user.role)
  if (!canAccessSection(payload.role, payload.permissions, 'reports')) {
    return NextResponse.json({ message: 'Your role does not allow report access' }, { status: 403 })
  }

  const url = new URL(request.url)
  const requestedPeriod = url.searchParams.get('period') ?? 'monthly'
  const period: ReportPeriod = requestedPeriod === 'daily' || requestedPeriod === 'weekly' || requestedPeriod === 'monthly'
    ? requestedPeriod
    : 'monthly'
  const todayIso = getTodayIso()
  const dateParam = url.searchParams.get('date') ?? ''
  const dateIso = parseIsoDate(dateParam) ? dateParam : todayIso
  const monthParam = url.searchParams.get('month') ?? ''
  const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam) ? monthParam : todayIso.slice(0, 7)
  const { start, end } = reportRange(period, dateIso, monthKey)

  const scope = canViewAllBookings(payload.role, payload.permissions) ? {} : { requestedBy: String(user.username ?? '') }
  const records = await db.collection('bookings').find({
    ...scope,
    recordType: { $ne: 'maintenance' },
    date: { $gte: start, $lte: end },
  }).sort({ date: 1, startTime: 1, createdAt: -1 }).limit(1000).toArray()

  const bookings: Record<string, any>[] = records.map(({ _id, ...record }) => ({
    id: String(_id),
    ...record,
    ...(typeof record.studio === 'string' ? { studio: normalizeStudioName(record.studio) } : {}),
  }))

  return NextResponse.json({
    period,
    start,
    end,
    total: bookings.length,
    counts: {
      approved: bookings.filter((booking) => booking.status === 'Approved').length,
      pending: bookings.filter((booking) => booking.status === 'Pending').length,
      rejected: bookings.filter((booking) => booking.status === 'Rejected').length,
    },
    bookings,
  })
}
