import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getDb } from '@/lib/db'
import { getEffectivePermissions, getRoleDefinitions } from '@/lib/roleAccess'
import { appRoleLabel, canAccessSection } from '@/lib/userRoles'

export async function GET() {
  try {
    const token = (await cookies()).get('studioflow_session')?.value
    if (!token) return NextResponse.json({ message: 'Login required' }, { status: 401 })
    const db = await getDb()
    const session = await db.collection('sessions').findOne({ token, expiresAt: { $gt: new Date() } })
    if (!session) return NextResponse.json({ message: 'Login required' }, { status: 401 })
    const user = await db.collection('users').findOne({ _id: session.userId })
    if (!user) return NextResponse.json({ message: 'Login required' }, { status: 401 })
    const [roles, permissions] = await Promise.all([getRoleDefinitions(db), getEffectivePermissions(db, user.role)])
    if (!canAccessSection(user.role, permissions, 'guests')) {
      return NextResponse.json({ message: 'Guest list access required' }, { status: 403 })
    }
    const records = await db.collection('bookings')
      .find({ recordType: { $ne: 'maintenance' } })
      .sort({ date: -1, createdAt: -1 })
      .limit(500)
      .toArray()
    const guests = records
      .filter((booking) => booking.guestKnown || (booking.guest && booking.guest !== 'Unknown') || booking.guestCount !== undefined)
      .map(({ _id, ...booking }) => ({
        id: String(_id),
        title: booking.title ?? '',
        department: booking.department ?? '',
        language: booking.language ?? '',
        date: booking.date ?? '',
        startTime: booking.startTime ?? '',
        endTime: booking.endTime ?? '',
        studio: booking.studio ?? '',
        status: booking.status ?? '',
        guest: booking.guest ?? (booking.guestKnown === false ? 'Unknown' : ''),
        guestCount: booking.guestCount,
        presenterName: booking.presenterName ?? '',
        presenterPhone: booking.presenterPhone ?? '',
        responsiblePerson: booking.responsiblePerson ?? '',
        phoneNumber: booking.phoneNumber ?? '',
        requesterName: booking.requesterName ?? booking.requestedBy ?? '',
        requesterRoleLabel: appRoleLabel(booking.requesterRole ?? '', roles),
      }))
    return NextResponse.json({ guests })
  } catch (error) {
    console.error('[v0] Guest list request failed', error)
    return NextResponse.json({ message: 'Unable to load the guest list.' }, { status: 500 })
  }
}
