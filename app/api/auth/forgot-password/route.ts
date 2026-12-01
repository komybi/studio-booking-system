import { NextResponse } from 'next/server'
import nodemailer from 'nodemailer'
import { getAppUrl } from '@/lib/appUrl'
import { hashResetToken, newToken } from '@/lib/authSession'
import { getDb } from '@/lib/db'
import { getMailFrom } from '@/lib/mail'
import { verifyTurnstile } from '@/lib/turnstile'

const smtpConfigured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD && process.env.MAIL_FROM)
const json = (message: string, status = 400) => NextResponse.json({ message }, { status })

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const captcha = await verifyTurnstile(body.captchaToken, request)
    if (!captcha.ok) return json(captcha.error ?? 'Verification failed.', captcha.status ?? 403)
    if (!smtpConfigured()) return json('Email service is not configured. Contact your administrator.', 503)

    const email = String(body.email ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json('Enter a valid email address.')

    const db = await getDb()
    const user = await db.collection('users').findOne({ email })
    if (!user) {
      return NextResponse.json({ ok: true, message: 'If an account exists for that email, a reset link has been sent.' })
    }

    const token = newToken()
    const resets = db.collection('password_resets')
    await resets.deleteMany({ userId: user._id })
    await resets.insertOne({
      userId: user._id,
      email,
      tokenHash: hashResetToken(token),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      createdAt: new Date(),
    })

    const resetUrl = getAppUrl('/reset-password', request.url)
    resetUrl.searchParams.set('token', token)
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD },
    })
    await transporter.sendMail({
      from: getMailFrom(),
      to: email,
      subject: 'Reset your Studio Booking System password',
      text: `Hello ${String(user.name ?? '')},\n\nUse this link to reset your password. It expires in 30 minutes.\n\n${resetUrl.toString()}\n\nIf you did not request this, ignore this email.`,
      html: `<p>Hello ${String(user.name ?? '')},</p><p>Use the link below to reset your password. It expires in 30 minutes.</p><p><a href="${resetUrl.toString()}">Reset password</a></p><p>If you did not request this, ignore this email.</p>`,
    })
    return NextResponse.json({ ok: true, message: 'If an account exists for that email, a reset link has been sent.' })
  } catch (error) {
    console.error('[v0] Forgot password request failed', error)
    return json('Unable to send the reset email. Please try again.', 500)
  }
}
