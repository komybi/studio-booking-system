import { NextResponse, type NextRequest } from 'next/server'
import { randomBytes } from 'crypto'
import { getAppUrl } from '@/lib/appUrl'
import { getDb } from '@/lib/db'
import { googleAuthUrl, googleConfigured } from '@/lib/googleAuth'

export async function GET(request: NextRequest) {
  if (!googleConfigured()) {
    return NextResponse.redirect(getAppUrl('/?authError=Google%20sign-in%20is%20not%20configured.', request.url))
  }
  await getDb()
  const state = randomBytes(24).toString('hex')
  const redirectUri = getAppUrl('/api/auth/google/callback', request.url).toString()
  const response = NextResponse.redirect(googleAuthUrl(redirectUri, state))
  response.cookies.set('studioflow_google_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: getAppUrl('/', request.url).protocol === 'https:',
    maxAge: 10 * 60,
    path: '/',
  })
  return response
}
