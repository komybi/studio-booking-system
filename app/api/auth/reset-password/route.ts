import { randomUUID } from 'crypto'
import { NextResponse } from 'next/server'
import { hashPassword, hashResetToken } from '@/lib/authSession'
import { getDb } from '@/lib/db'
import { verifyTurnstile } from '@/lib/turnstile'

const json = (message: string, status = 400) => NextResponse.json({ message }, { status })

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const captcha = await verifyTurnstile(body.captchaToken, request)
    if (!captcha.ok) return json(captcha.error ?? 'Verification failed.', captcha.status ?? 403)
    const token = String(body.token ?? '').trim()
    const password = String(body.password ?? '')
    if (!token) return json('The reset link is invalid.')
    if (password.length < 8) return json('Password must be 8+ characters.')

    const db = await getDb()
    const resets = db.collection('password_resets')
    const reset = await resets.findOne({ tokenHash: hashResetToken(token), expiresAt: { $gt: new Date() } })
    if (!reset) return json('The reset link is invalid or has expired.', 410)

    const salt = randomUUID()
    await db.collection('users').updateOne(
      { _id: reset.userId },
      { $set: { salt, passwordHash: hashPassword(password, salt), mustChangePassword: false } },
    )
    const sessions = await db.collection('sessions').find({ userId: reset.userId }, { projection: { token: 1 } }).toArray()
    await Promise.all(sessions.map((session) => db.collection('sessions').deleteOne({ token: session.token })))
    await resets.deleteMany({ userId: reset.userId })
    return NextResponse.json({ ok: true, message: 'Password reset successfully. You can sign in now.' })
  } catch (error) {
    console.error('[v0] Reset password request failed', error)
    return json('Unable to reset the password. Please try again.', 500)
  }
}
