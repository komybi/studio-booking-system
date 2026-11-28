import { NextResponse, type NextRequest } from 'next/server'
import { randomBytes } from 'crypto'
import { getDb } from '@/lib/db'
import { googleAuthUrl, googleConfigured } from '@/lib/googleAuth'

export async function GET(request: NextRequest) {
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL('/?authError=Google%20sign-in%20is%20not%20configured.', request.url))
  }
  await getDb()
  const state = randomBytes(24).toString('hex')
  const redirectUri = new URL('/api/auth/google/callback', request.url).toString()
  const response = NextResponse.redirect(googleAuthUrl(redirectUri, state))
  response.cookies.set('studioflow_google_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: new URL(request.url).protocol === 'https:',
    maxAge: 10 * 60,
    path: '/',
  })
  return response
}
